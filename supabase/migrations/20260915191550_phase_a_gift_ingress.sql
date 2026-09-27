BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION famo_private.assert_gift_ingress(p_sender uuid,p_receiver uuid,p_gift_id bigint,p_room_id uuid DEFAULT NULL,p_paid boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE g public.gift_catalog;
BEGIN
  IF auth.uid() IS NULL OR p_sender IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF p_receiver IS NULL OR p_receiver=p_sender THEN RAISE EXCEPTION 'invalid_gift_recipient'; END IF;
  PERFORM 1 FROM auth.users WHERE id=p_receiver FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'gift_recipient_unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.blocks WHERE (blocker=p_sender AND blocked=p_receiver) OR (blocker=p_receiver AND blocked=p_sender)) THEN
    RAISE EXCEPTION 'gift_access_denied' USING ERRCODE='42501';
  END IF;
  IF p_room_id IS NOT NULL AND NOT coalesce(public.room_voice_access(p_room_id),false) THEN RAISE EXCEPTION 'room_access_denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO g FROM public.gift_catalog WHERE id=p_gift_id FOR SHARE;
  IF NOT FOUND OR (p_paid AND g.is_active IS DISTINCT FROM true) OR g.cost IS NULL OR g.cost<0 OR coalesce(g.gems_awarded,0)<0 THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;
  IF p_paid AND (coalesce(g.bag_only,false) OR (g.cost=0 AND coalesce(g.gems_awarded,0)>0)) THEN
    RAISE EXCEPTION 'gift_requires_bag_item';
  END IF;
  IF p_paid AND coalesce(g.is_exclusive,false) AND (g.exclusive_user_id IS DISTINCT FROM p_sender
    OR g.exclusive_valid_until IS NULL OR g.exclusive_valid_until<=now()) THEN RAISE EXCEPTION 'gift_not_available'; END IF;
  IF p_paid AND coalesce(g.is_vip_only,false) AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_sender AND is_vip=true AND vip_until>now()) THEN
    RAISE EXCEPTION 'gift_requires_vip';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION famo_private.assert_gift_ingress(uuid,uuid,bigint,uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_coins_spent         integer;
  v_gems_awarded        integer;
  v_sender_wallet       record;
  v_new_xp              integer;
  v_new_level           integer;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_recipient_id,p_gift_id,NULL,true);
  -- 1) Get gift details
  select cost, gems_awarded
  into v_coins_spent, v_gems_awarded
  from public.gift_catalog
  where id = p_gift_id;

  if not found then
    raise exception 'Gift not found';
  end if;

  -- 2) Lock sender wallet
  select *
  into v_sender_wallet
  from public.wallets
  where user_id = p_sender_id
  for update;

  if v_sender_wallet is null then
    raise exception 'Sender wallet not found';
  end if;

  if v_sender_wallet.coins < v_coins_spent then
    raise exception 'Insufficient coins';
  end if;

  -- 3) Update coins + xp/level
  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_coins_spent;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  update public.wallets
  set
    coins = coins - v_coins_spent,
    xp = v_new_xp,
    level = v_new_level,
    updated_at = now()
  where user_id = p_sender_id;

  -- 4) Insert sent_gifts (this will trigger recipient gems + agent commission)
  insert into public.sent_gifts (
    sender_id,
    recipient_id,
    gift_id,
    coins_spent,
    gems_awarded,
    cost,
    exp_added,
    created_at
  ) values (
    p_sender_id,
    p_recipient_id,
    p_gift_id,
    v_coins_spent,
    v_gems_awarded,
    v_coins_spent,
    v_coins_spent,
    now()
  );

  -- 5) Return
  return jsonb_build_object(
    'success', true,
    'coins_spent', v_coins_spent,
    'gems_awarded', v_gems_awarded
  );
end;
$function$
;
REVOKE ALL ON FUNCTION public.send_gift_secure(bigint,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_gift_secure(bigint,uuid,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.send_profile_gift(p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift record;
  v_wallet record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(),p_receiver_id,p_gift_id,NULL,true);
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  -- خصم من المرسل
  UPDATE wallets SET coins = coins - v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- إضافة gems للمستقبل
  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- XP للمرسل
  UPDATE wallets SET xp = xp + v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- تسجيل الهدية
  INSERT INTO sent_gifts (sender_id, recipient_id, gift_id, coins_spent, gems_awarded, message)
  VALUES (v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gift.gems_awarded, p_message);

  -- إشعار للمستقبل
  INSERT INTO notifications (user_id, actor_id, type, entity_type)
  VALUES (p_receiver_id, v_sender_id, 'gift_received', 'gift');

  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.send_profile_gift(uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_profile_gift(uuid,bigint,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_post record;
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- نجيب بيانات المنشور
  SELECT * INTO v_post FROM posts WHERE id = p_post_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  -- مش ينفع تبعت هدية لنفسك
  IF v_post.user_id = v_sender_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_own_post');
  END IF;

  PERFORM famo_private.assert_gift_ingress(v_sender_id,v_post.user_id,p_gift_id,NULL,true);
  -- نجيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  -- نتحقق من الرصيد
  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  -- نخصم من المرسل
  UPDATE wallets
  SET coins = coins - v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- نضيف gems للمستقبل
  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(v_post.user_id);
    UPDATE wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = v_post.user_id;
  END IF;

  -- نسجّل الهدية
  INSERT INTO post_gifts (post_id, sender_id, gift_id, gems_awarded, coins_spent)
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost);

  -- نضيف XP للمرسل
  UPDATE wallets
  SET xp = xp + v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.send_post_gift(bigint,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_post_gift(bigint,bigint) TO authenticated;
CREATE OR REPLACE FUNCTION public.send_live_room_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift gift_catalog%rowtype;
  v_sender_wallet wallets%rowtype;
  v_event_id bigint;
  v_sent_gift_id bigint;
  v_gems_awarded int;
  v_effect_level text;
  v_animation_type text;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(),p_receiver_id,p_gift_id,p_room_id,true);
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;


  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND OR NOT v_gift.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  IF NOT v_gift.is_room_gift_enabled THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_available_in_room');
  END IF;

  -- ✅ نستخدم الـ settings من الـ DB مباشرة
  v_effect_level   := COALESCE(v_gift.effect_level, 'small');
  v_animation_type := COALESCE(v_gift.animation_type, 'floating');
  v_gems_awarded   := COALESCE(v_gift.gems_awarded, 0);

  IF v_gift.cost > 0 THEN
    SELECT * INTO v_sender_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
    IF NOT FOUND OR v_sender_wallet.coins < v_gift.cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
    END IF;
    UPDATE wallets
    SET coins = coins - v_gift.cost, updated_at = now()
    WHERE user_id = v_sender_id;
  END IF;

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- ✅ بدون room_id
  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gems_awarded,
    p_message, now()
  )
  RETURNING id INTO v_sent_gift_id;

  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id, sent_gift_id,
    coins_spent, gems_awarded, created_at
  )
  VALUES (
    p_room_id, v_sender_id, p_receiver_id, p_gift_id, v_sent_gift_id,
    v_gift.cost, v_gems_awarded, now()
  )
  RETURNING id INTO v_event_id;

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'sent_gift_id', v_sent_gift_id,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gems_awarded,
    'effect_level', v_effect_level,
    'animation_type', v_animation_type
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.send_live_room_gift(uuid,uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_live_room_gift(uuid,uuid,bigint,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_quantity integer;
  v_gift record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id,p_receiver_id,p_gift_id,p_room_id,false);

  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;
  -- تحقق من وجود الهدية في الـ Bag
  SELECT quantity INTO v_quantity
  FROM user_bag_items
  WHERE user_id = p_user_id AND gift_id = p_gift_id
  FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  -- قلل الكمية
  UPDATE user_bag_items
  SET quantity = quantity - 1
  WHERE user_id = p_user_id AND gift_id = p_gift_id;

  -- جيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;

  -- سجل حدث الإرسال (زي هدية عادية)
  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  ) VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, v_gift.gems_awarded, 1
  );

  RETURN jsonb_build_object(
    'success', true,
    'remaining_quantity', v_quantity - 1
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.use_bag_gift(uuid,bigint,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.use_bag_gift(uuid,bigint,uuid,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.send_gift(p_sender uuid, p_receiver uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_gift record;
  v_sender_wallet record;
  v_receiver_wallet record;
  v_gift_cost integer;
  v_gems_awarded integer;
  v_new_xp integer;
  v_new_level integer;
  v_sent_gift record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_sender,p_receiver,p_gift_id,NULL,true);
  if p_sender is null or p_receiver is null or p_gift_id is null then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'INVALID_PARAMS',
      'error_message', 'Missing required parameters'
    );
  end if;

  if p_sender = p_receiver then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'SELF_GIFT',
      'error_message', 'Cannot send gift to yourself'
    );
  end if;

  select id, cost, gems_awarded, reward_level
  into v_gift
  from public.gift_catalog
  where id = p_gift_id
    and is_active = true;

  if v_gift is null then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'GIFT_NOT_FOUND',
      'error_message', 'Gift not found or inactive'
    );
  end if;

  v_gift_cost := v_gift.cost;
  v_gems_awarded := coalesce(v_gift.gems_awarded, 0);

  select user_id, coins, gems, level, xp
  into v_sender_wallet
  from public.wallets
  where user_id = p_sender
  for update;

  if v_sender_wallet is null then
    insert into public.wallets (user_id, coins, gems, level, xp, created_at, updated_at)
    values (p_sender, 0, 0, 1, 0, now(), now())
    returning user_id, coins, gems, level, xp
    into v_sender_wallet;
  end if;

  if coalesce(v_sender_wallet.coins, 0) < v_gift_cost then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'INSUFFICIENT_FUNDS',
      'error_message', 'Not enough coins to send this gift'
    );
  end if;

  select user_id, coins, gems, level, xp
  into v_receiver_wallet
  from public.wallets
  where user_id = p_receiver
  for update;

  if v_receiver_wallet is null then
    insert into public.wallets (user_id, coins, gems, level, xp, created_at, updated_at)
    values (p_receiver, 0, 0, 1, 0, now(), now())
    returning user_id, coins, gems, level, xp
    into v_receiver_wallet;
  end if;

  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_gift_cost;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  update public.wallets
  set
    coins = coins - v_gift_cost,
    xp = v_new_xp,
    level = v_new_level,
    updated_at = now()
  where user_id = p_sender;

  update public.wallets
  set
    gems = coalesce(gems, 0) + v_gems_awarded,
    updated_at = now()
  where user_id = p_receiver;

  insert into public.sent_gifts (
    sender_id,
    recipient_id,
    gift_id,
    message,
    coins_spent,
    gems_awarded,
    created_at,
    cost,
    exp_added
  )
  values (
    p_sender,
    p_receiver,
    p_gift_id,
    p_message,
    v_gift_cost,
    v_gems_awarded,
    now(),
    v_gift_cost,
    v_gift_cost
  )
  returning *
  into v_sent_gift;

  return jsonb_build_object(
    'status', 'ok',
    'gift', jsonb_build_object(
      'id', v_sent_gift.id,
      'sender_id', v_sent_gift.sender_id,
      'recipient_id', v_sent_gift.recipient_id,
      'gift_id', v_sent_gift.gift_id,
      'message', v_sent_gift.message,
      'coins_spent', v_sent_gift.coins_spent,
      'cost', v_sent_gift.cost,
      'gems_awarded', v_sent_gift.gems_awarded,
      'exp_added', v_sent_gift.exp_added,
      'created_at', v_sent_gift.created_at
    ),
    'price', v_gift_cost,
    'gems_awarded', v_gems_awarded,
    'reward_level', v_new_level,
    'new_xp', v_new_xp
  );

exception when others then
  return jsonb_build_object(
    'status', 'error',
    'error_code', 'DATABASE_ERROR',
    'error_message', sqlerrm
  );
end;
$function$
;
REVOKE ALL ON FUNCTION public.send_gift(uuid,uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_gift(uuid,uuid,bigint,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.send_gift(p_sender_id uuid, p_receiver_id uuid, p_gift_type text, p_coins_spent integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_catalog_id bigint;
  v_catalog_count integer;
  sender_coins integer;
BEGIN
  SELECT count(*),min(id) INTO v_catalog_count,v_catalog_id FROM public.gift_catalog
  WHERE is_active=true AND cost=p_coins_spent AND (code=p_gift_type OR name_en=p_gift_type OR name_ar=p_gift_type);
  IF v_catalog_count<>1 OR p_coins_spent IS NULL OR p_coins_spent<=0 THEN RAISE EXCEPTION 'invalid_gift_selection'; END IF;
  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_receiver_id,v_catalog_id,NULL,true);
  IF NOT EXISTS(SELECT 1 FROM public.gift_catalog WHERE id=v_catalog_id AND cost=p_coins_spent) THEN RAISE EXCEPTION 'gift_price_changed'; END IF;
  -- Lock the sender's wallet row to prevent race conditions
  SELECT coins INTO sender_coins FROM wallets WHERE user_id = p_sender_id FOR UPDATE;

  -- Check if sender has enough coins
  IF sender_coins IS NULL OR sender_coins < p_coins_spent THEN
    RAISE EXCEPTION 'Insufficient coins';
  END IF;

  -- Deduct coins from sender
  UPDATE wallets SET coins = coins - p_coins_spent WHERE user_id = p_sender_id;

  -- Record the gift transaction
  INSERT INTO gifts (sender_id, receiver_id, gift_type, coins_spent)
  VALUES (p_sender_id, p_receiver_id, p_gift_type, p_coins_spent);
END;
$function$
;
REVOKE ALL ON FUNCTION public.send_gift(uuid,uuid,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_gift(uuid,uuid,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.frontend_send_live_room_gift(p_room_id uuid,p_receiver_id uuid,p_gift_id bigint,p_message text DEFAULT NULL,p_quantity integer DEFAULT 1)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE r jsonb; i integer;
BEGIN
  IF p_quantity IS NULL OR p_quantity<1 OR p_quantity>9999 THEN RAISE EXCEPTION 'invalid_gift_quantity'; END IF;
  FOR i IN 1..p_quantity LOOP
    r:=public.send_live_room_gift(p_room_id,p_receiver_id,p_gift_id,p_message);
    IF NOT coalesce((r->>'success')::boolean,false) THEN RAISE EXCEPTION '%',coalesce(r->>'error','gift_failed'); END IF;
  END LOOP;
  RETURN r;
EXCEPTION WHEN OTHERS THEN
  -- The exception block rolls back every earlier gift in this same batch.
  RETURN jsonb_build_object('success',false,'error',SQLERRM);
END;
$function$;
REVOKE ALL ON FUNCTION public.frontend_send_live_room_gift(uuid,uuid,bigint,text,integer),public.frontend_send_live_room_gift(uuid,uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.frontend_send_live_room_gift(uuid,uuid,bigint,text,integer),public.frontend_send_live_room_gift(uuid,uuid,bigint,text) TO authenticated;

-- Server-produced ledgers and earned inventory cannot be manufactured by clients.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.sent_gifts,public.gifts,public.post_gifts,public.live_room_gift_events,public.user_bag_items FROM PUBLIC,anon,authenticated;
DO $block$ DECLARE t text;c record; BEGIN
 FOREACH t IN ARRAY ARRAY['sent_gifts','gifts','post_gifts','live_room_gift_events','user_bag_items'] LOOP
  FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=t LOOP
   EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,t);
  END LOOP;
 END LOOP;
END $block$;
ALTER TABLE public.gift_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_gift_catalog_read ON public.gift_catalog FOR SELECT TO anon,authenticated USING(true);
CREATE POLICY phase_a_gift_catalog_admin ON public.gift_catalog FOR ALL TO authenticated
USING(public.is_admin(auth.uid()) OR EXISTS(SELECT 1 FROM public.v_staff_users WHERE id=auth.uid() AND can_manage_gifts=true))
WITH CHECK(public.is_admin(auth.uid()) OR EXISTS(SELECT 1 FROM public.v_staff_users WHERE id=auth.uid() AND can_manage_gifts=true));
REVOKE TRUNCATE,TRIGGER,REFERENCES ON public.gift_catalog FROM PUBLIC,anon,authenticated;
COMMIT;

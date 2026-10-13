CREATE OR REPLACE FUNCTION famo_private.legacy_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=auth.uid();v_previous famo_private.gift_requests%rowtype;v_result jsonb;
 v_receiver uuid;v_wallet_count integer;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('chat','profile','post','room','bag','legacy','legacy_id') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_gift_request';END IF;
 IF p_payload ? 'p_sender_id' AND (p_payload->>'p_sender_id')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_sender' AND (p_payload->>'p_sender')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_user_id' AND (p_payload->>'p_user_id')::uuid IS DISTINCT FROM v_actor THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
 END IF;
 -- This durable actor lock serializes same-key retries before any financial work.
 PERFORM 1 FROM public.profiles WHERE id=v_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 SELECT * INTO v_previous FROM famo_private.gift_requests WHERE actor_id=v_actor AND request_id=p_request_id;
 IF FOUND THEN
  IF v_previous.operation<>p_operation OR v_previous.payload<>p_payload THEN RAISE EXCEPTION 'gift_request_conflict';END IF;
  RETURN jsonb_build_object('result',v_previous.result,'replayed',true);
 END IF;
 IF p_operation='post' THEN
  SELECT user_id INTO v_receiver FROM public.posts WHERE id=(p_payload->>'p_post_id')::bigint;
 ELSE v_receiver:=coalesce(p_payload->>'p_recipient_id',p_payload->>'p_receiver_id',p_payload->>'p_receiver')::uuid;
 END IF;
 IF v_receiver IS NULL OR v_receiver=v_actor THEN RAISE EXCEPTION 'invalid_gift_recipient';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_receiver) THEN RAISE EXCEPTION 'gift_recipient_unavailable';END IF;
 -- Avoid cross-gift A->B / B->A wallet lock inversions; existing guards still check access.
 PERFORM 1 FROM public.wallets WHERE user_id IN (v_actor,v_receiver) ORDER BY user_id FOR UPDATE;
 GET DIAGNOSTICS v_wallet_count=ROW_COUNT;
 IF v_wallet_count<>2 THEN RAISE EXCEPTION 'gift_wallet_missing';END IF;
 CASE p_operation
 WHEN 'chat' THEN v_result:=public.send_gift_secure((p_payload->>'p_gift_id')::bigint,v_receiver,v_actor);
 WHEN 'profile' THEN v_result:=public.send_profile_gift(v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 WHEN 'post' THEN v_result:=public.send_post_gift((p_payload->>'p_post_id')::bigint,(p_payload->>'p_gift_id')::bigint);
 WHEN 'room' THEN v_result:=public.frontend_send_live_room_gift((p_payload->>'p_room_id')::uuid,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',coalesce((p_payload->>'p_quantity')::integer,1));
 WHEN 'bag' THEN v_result:=public.use_bag_gift(v_actor,(p_payload->>'p_gift_id')::bigint,v_receiver,(p_payload->>'p_room_id')::uuid);
 WHEN 'legacy' THEN
  PERFORM public.send_gift(v_actor,v_receiver,p_payload->>'p_gift_type',(p_payload->>'p_coins_spent')::integer);
  v_result:=jsonb_build_object('success',true);
 WHEN 'legacy_id' THEN v_result:=public.send_gift(v_actor,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 END CASE;
 IF v_result IS NULL OR (CASE WHEN p_operation='legacy_id' THEN v_result->>'status' IS DISTINCT FROM 'ok' ELSE v_result->>'success' IS DISTINCT FROM 'true' END) THEN RAISE EXCEPTION '%',coalesce(v_result->>'error',v_result->>'error_message','gift_delivery_failed');END IF;
 INSERT INTO famo_private.gift_requests(actor_id,request_id,operation,payload,result) VALUES(v_actor,p_request_id,p_operation,p_payload,v_result);
 RETURN jsonb_build_object('result',v_result,'replayed',false);
END $function$

CREATE OR REPLACE FUNCTION famo_private.settle_stage_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text, p_broadcast_id uuid DEFAULT NULL::uuid, p_channel_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
    message, created_at, broadcast_id, channel_id
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gems_awarded,
    p_message, now(), p_broadcast_id, p_channel_id
  )
  RETURNING id INTO v_sent_gift_id;

  IF p_broadcast_id IS NULL THEN INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id, sent_gift_id,
    coins_spent, gems_awarded, created_at
  )
  VALUES (
    p_room_id, v_sender_id, p_receiver_id, p_gift_id, v_sent_gift_id,
    v_gift.cost, v_gems_awarded, now()
  )
  RETURNING id INTO v_event_id;
 ELSE
 INSERT INTO famo_private.broadcast_gift_events(broadcast_id,channel_id,sender_id,recipient_id,sent_gift_id)
 VALUES(p_broadcast_id,p_channel_id,v_sender_id,p_receiver_id,v_sent_gift_id) RETURNING id INTO v_event_id;
 END IF;

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_sent_gift_id,p_gift_id,v_sender_id,p_receiver_id);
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

CREATE OR REPLACE FUNCTION public.send_gift(p_sender_id uuid, p_receiver_id uuid, p_gift_type text, p_coins_spent integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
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
  VALUES (p_sender_id, p_receiver_id, p_gift_type, p_coins_spent) RETURNING id INTO v_competition_source;
  PERFORM famo_gift_acceptance.capture_unit('legacy_gifts',v_competition_source,v_catalog_id,p_sender_id,p_receiver_id);
END;
$function$

CREATE OR REPLACE FUNCTION public.send_gift(p_sender uuid, p_receiver uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_sent_gift.id,p_gift_id,p_sender,p_receiver);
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

CREATE OR REPLACE FUNCTION public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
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

  -- Recipient credit is part of this same transaction; receipt replay stays upstream.
  IF coalesce(v_gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_recipient_id);
    UPDATE public.wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_recipient_id;
  END IF;

  -- 4) Insert sent_gifts (preserves Gift message and agency commission triggers)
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
  ) RETURNING id INTO v_competition_source;

  -- 5) Return
  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_competition_source,p_gift_id,p_sender_id,p_recipient_id);
  return jsonb_build_object(
    'success', true,
    'coins_spent', v_coins_spent,
    'gems_awarded', v_gems_awarded
  );
end;
$function$

CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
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
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost) RETURNING id INTO v_competition_source;

  -- نضيف XP للمرسل
  UPDATE wallets
  SET xp = xp + v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  PERFORM famo_gift_acceptance.capture_unit('post_gifts',v_competition_source,p_gift_id,v_sender_id,v_post.user_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$

CREATE OR REPLACE FUNCTION public.send_profile_gift(p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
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
  VALUES (v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gift.gems_awarded, p_message) RETURNING id INTO v_competition_source;

  -- إشعار للمستقبل
  INSERT INTO notifications (user_id, actor_id, type, entity_type)
  VALUES (p_receiver_id, v_sender_id, 'gift_received', 'gift');

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_competition_source,p_gift_id,v_sender_id,p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$

CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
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

  -- Bag changes acquisition/payment, not the recipient's catalog Gems value.
  IF coalesce(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- سجل حدث الإرسال (زي هدية عادية)
  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  ) VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, v_gift.gems_awarded, 1
  ) RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('bag_event',v_competition_source,p_gift_id,p_user_id,p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'remaining_quantity', v_quantity - 1
  );
END;
$function$

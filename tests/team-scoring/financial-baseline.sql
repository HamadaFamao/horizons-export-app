-- Current approved financial baseline: public.ensure_wallet
CREATE OR REPLACE FUNCTION public.ensure_wallet(p_user_id uuid)
 RETURNS wallets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_wallet public.wallets%rowtype;
begin
  select * into v_wallet
  from public.wallets
  where user_id = p_user_id;

  if not found then
    insert into public.wallets (
      user_id,
      coins,
      gems,
      gems_on_hold,
      level,
      xp,
      created_at,
      updated_at
    )
    values (
      p_user_id,
      0,
      0,
      0, -- Initialize gems_on_hold
      1,
      0,
      now(),
      now()
    )
    returning * into v_wallet;
  end if;

  return v_wallet;
end;
$function$
;

-- Current approved financial baseline: famo_private.assert_gift_ingress
CREATE OR REPLACE FUNCTION famo_private.assert_gift_ingress(p_sender uuid, p_receiver uuid, p_gift_id bigint, p_room_id uuid DEFAULT NULL::uuid, p_paid boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

-- Current approved financial baseline: famo_private.capture_agency_cycle_funding
CREATE OR REPLACE FUNCTION famo_private.capture_agency_cycle_funding(p_cycle_id bigint, p_allow_legacy boolean DEFAULT false)
 RETURNS famo_private.agency_cycle_funding
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.agency_withdrawal_cycles%rowtype;f famo_private.agency_cycle_funding%rowtype;
 s public.agency_earnings_snapshots%rowtype;v_count integer;v_sources jsonb:='[]';v_source text:='empty';
BEGIN
 SELECT * INTO c FROM public.agency_withdrawal_cycles WHERE id=p_cycle_id FOR UPDATE;
 IF NOT FOUND OR c.locked_gems<0 THEN RAISE EXCEPTION 'cycle_funding_invalid';END IF;
 SELECT * INTO f FROM famo_private.agency_cycle_funding WHERE cycle_id=p_cycle_id;
 IF FOUND THEN RETURN f;END IF;
 IF c.locked_gems>0 THEN
  SELECT count(*) INTO v_count FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month;
  IF (SELECT count(*) FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month AND created_at=c.opened_at AND created_by=c.opened_by)>1 THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
  SELECT * INTO s FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month AND created_at=c.opened_at AND created_by=c.opened_by;
  IF s.id IS NULL AND p_allow_legacy AND v_count=0 THEN
   -- Preserve the actual existing Cycle balance. No wallet credit or guessed historical hold.
   v_source:='legacy_cycle';
  ELSE
   IF s.id IS NULL OR jsonb_typeof(s.snapshot_json->'by_user') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
   IF s.snapshot_json->'totals' ? 'locked_total_gems' THEN
    v_sources:=jsonb_build_array(jsonb_build_object('user_id',c.agency_user_id,'amount',(s.snapshot_json#>>'{totals,locked_total_gems}')::integer));
   ELSE
    SELECT jsonb_agg(jsonb_build_object('user_id',e->>'user_id','amount',coalesce(e->>'withdrawable_gems',e->>'locked_gems')::integer)) INTO v_sources FROM jsonb_array_elements(s.snapshot_json->'by_user') e;
   END IF;
   IF v_sources IS NULL OR EXISTS(SELECT 1 FROM jsonb_to_recordset(v_sources) AS h(user_id uuid,amount integer) WHERE user_id IS NULL OR amount IS NULL OR amount<0)
    OR (SELECT sum(amount) FROM jsonb_to_recordset(v_sources) AS h(user_id uuid,amount integer))<>c.locked_gems THEN RAISE EXCEPTION 'cycle_snapshot_amount_mismatch';END IF;
   v_source:='wallet_hold';
  END IF;
 END IF;
 INSERT INTO famo_private.agency_cycle_funding(cycle_id,baseline_gems,source,hold_sources,snapshot_id)
 VALUES(c.id,c.locked_gems,v_source,v_sources,CASE WHEN v_source='wallet_hold' THEN s.id END) RETURNING * INTO f;
 RETURN f;
END $function$
;

-- Current approved financial baseline: public.trg_record_agency_gift_event
CREATE OR REPLACE FUNCTION public.trg_record_agency_gift_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_owner uuid;v_method text;v_share integer:=round(coalesce(NEW.gems_awarded,0)*0.20);v_cycle bigint;
BEGIN
 IF coalesce(NEW.gems_awarded,0)<=0 THEN RETURN NEW;END IF;
 IF EXISTS(SELECT 1 FROM famo_private.agency_gift_commissions WHERE sent_gift_id=NEW.id) THEN RETURN NEW;END IF;
 SELECT a.owner_user_id,m.withdrawal_method INTO v_owner,v_method
 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id
 WHERE m.user_id=NEW.recipient_id AND m.left_at IS NULL AND m.joined_at<=NEW.created_at LIMIT 1;
 IF v_owner IS NULL OR v_owner=NEW.recipient_id THEN RETURN NEW;END IF;
 INSERT INTO public.agency_withdrawal_cycles(agency_user_id,cycle_month,locked_gems,locked_usd,agent_earned_gems,agent_earned_usd,members_gems,opened_by,opened_at,status)
 VALUES(v_owner,date_trunc('month',NEW.created_at)::date,0,0,0,0,0,v_owner,now(),'open')
 ON CONFLICT(agency_user_id,cycle_month) WHERE status='open' DO NOTHING RETURNING id INTO v_cycle;
 IF v_cycle IS NULL THEN
  SELECT id INTO v_cycle FROM public.agency_withdrawal_cycles WHERE agency_user_id=v_owner AND cycle_month=date_trunc('month',NEW.created_at)::date AND status='open' FOR UPDATE;
 END IF;
 IF v_cycle IS NULL THEN RAISE EXCEPTION 'agency_cycle_unavailable';END IF;
 PERFORM famo_private.capture_agency_cycle_funding(v_cycle);
 INSERT INTO famo_private.agency_gift_commissions(sent_gift_id,cycle_id,agency_user_id,gems) VALUES(NEW.id,v_cycle,v_owner,v_share) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NEW;END IF;
 UPDATE public.agency_withdrawal_cycles SET
  agent_earned_gems=coalesce(agent_earned_gems,0)+v_share,
  agent_earned_usd=coalesce(agent_earned_usd,0)+v_share*0.0005,
  locked_gems=locked_gems+v_share,locked_usd=coalesce(locked_usd,0)+v_share*0.0005,
  members_gems=coalesce(members_gems,0)+CASE WHEN v_method='agent' OR v_method IS NULL THEN NEW.gems_awarded ELSE 0 END
 WHERE id=v_cycle;
 RETURN NEW;
END $function$
;

-- Current approved financial baseline: famo_private.settle_stage_gift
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

-- Current approved financial baseline: famo_private.legacy_gift_request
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
 IF v_result IS NULL OR v_result->>'success'='false' THEN RAISE EXCEPTION '%',coalesce(v_result->>'error','gift_delivery_failed');END IF;
 INSERT INTO famo_private.gift_requests(actor_id,request_id,operation,payload,result) VALUES(v_actor,p_request_id,p_operation,p_payload,v_result);
 RETURN jsonb_build_object('result',v_result,'replayed',false);
END $function$
;

-- Current approved financial baseline: famo_private.pre_live_pk_gift_request
CREATE OR REPLACE FUNCTION famo_private.pre_live_pk_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid(); b famo_private.broadcasts; m famo_private.broadcast_members;
 previous famo_private.gift_requests; recipient uuid; result jsonb; wallet_count int; quantity int; unit int;
begin
 if p_operation is distinct from 'broadcast' then return famo_private.legacy_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null then raise exception 'not_authorized' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_payload->>'p_broadcast_id' is null or p_payload->>'p_receiver_id' is null or p_payload->>'p_gift_id' is null
  or p_payload-array['p_broadcast_id','p_receiver_id','p_gift_id','p_message','p_quantity']<>'{}'::jsonb
  or length(coalesce(p_payload->>'p_message',''))>500 then raise exception 'invalid_gift_request';end if;
 if p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$') then raise exception 'invalid_gift_request';end if;
 quantity=coalesce((p_payload->>'p_quantity')::int,1);
 if quantity<1 or quantity>9999 then raise exception 'invalid_gift_request';end if;
 -- Same lock used by End, Guest remove/leave, ban and all protected Live actions.
 select * into b from famo_private.broadcasts where id=(p_payload->>'p_broadcast_id')::uuid for update;
 if not found then raise exception 'broadcast_unavailable';end if;
 perform 1 from public.profiles where id=a for update;
 if not found then raise exception 'profile_not_found';end if;
 select * into previous from famo_private.gift_requests where actor_id=a and request_id=p_request_id;
 if found then
  if previous.operation<>p_operation or previous.payload<>p_payload then raise exception 'gift_request_conflict';end if;
  -- A receipt may be retrieved after End/removal; it cannot settle again.
  return jsonb_build_object('result',previous.result,'replayed',true);
 end if;
 if not b.qa_test or not famo_private.broadcast_qa_allowed(a) or not coalesce(famo_private.broadcast_allowed(a,b),false) then raise exception 'broadcast_unavailable';end if;
 if b.channel_id is null or b.state not in ('live','reconnecting') or (b.host_away and b.away_deadline<=clock_timestamp())
  or (b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp() and not coalesce(b.host_navigation_until>clock_timestamp(),false)) then raise exception 'broadcast_not_started';end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=a;
 if not coalesce(m.admitted,false) or (a<>b.host_id and m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 recipient=(p_payload->>'p_receiver_id')::uuid;
 if not coalesce(famo_private.broadcast_allowed(recipient,b),false) then raise exception 'gift_recipient_unavailable';end if;
 if recipient<>b.host_id and not exists(
  select 1 from famo_private.broadcast_members gm join famo_private.broadcast_presence pr using(broadcast_id,user_id)
  where gm.broadcast_id=b.id and gm.user_id=recipient and gm.admitted and gm.role='guest' and gm.seat is not null and pr.connected and b.observed_at>clock_timestamp()-interval '30 seconds'
 ) then raise exception 'gift_recipient_unavailable';end if;
 perform 1 from public.wallets where user_id in(a,recipient) order by user_id for update;
 get diagnostics wallet_count=row_count;
 if wallet_count<>2 then raise exception 'gift_wallet_missing';end if;
 -- The extracted settlement retains catalog validation, VIP/exclusive checks,
 -- blocks, real recipient checks, Coins/Gems and the original audit triggers.
 for unit in 1..quantity loop
 result=famo_private.settle_stage_gift(null,recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
 if result is null or result->>'success' is distinct from 'true' then raise exception '%',coalesce(result->>'error','gift_delivery_failed');end if;
 end loop;
 result=result||jsonb_build_object('quantity',quantity,'broadcast_id',b.id,'channel_id',b.channel_id,'sender_id',a,'recipient_id',recipient);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,result);
 return jsonb_build_object('result',result,'replayed',false);
end $function$
;

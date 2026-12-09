-- 1. Fix Team PK 5,000-point (and 20k/50k/100k...) gift wall:
--    Allow live_pk_team_record_gift to update per-side 2x boost columns
--    (boost_a_until, boost_a_step, boost_b_until, boost_b_step) on active
--    live_pk_team_battles rows without tripping live_pk_team_battle_guard.
-- 2. Support Bag, VIP, Lucky & Exclusive gifts in Broadcast & PK (1v1 + Team 2v2):
--    - Allow any user to send active Exclusive gifts within exclusive_valid_until
--      (preserving recipient-specific custom asset design without locking sender).
--    - Add famo_private.settle_stage_bag_gift so Bag gifts can be sent free of
--      coin cost in Broadcast & PK (deducting user_bag_items, awarding gems,
--      scoring PK points at gift value * multiplier, keeping opponent-only rule).
--    - Accept optional p_use_bag boolean in Broadcast, 1v1 PK, and Team PK gift requests.
-- 3. Clear stale pk_penalty on new rounds (gather_next & Team battle start) and
--    scope pk_penalty to battle_id for clean Round 2+ Penalty setup.

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_battle_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s famo_private.live_pk_sessions;
begin
 if tg_op='DELETE' then raise exception 'pk_battle_immutable';end if;
 if tg_op='UPDATE' then
  -- Permit monotonic 2x boost updates while the battle remains active.
  if old.state='active' and new.state='active' and old.result is null and new.result is null
   and (to_jsonb(new)-array['boost_a_until','boost_a_step','boost_b_until','boost_b_step'])
      =(to_jsonb(old)-array['boost_a_until','boost_a_step','boost_b_until','boost_b_step'])
   and coalesce(new.boost_a_step,0)>=coalesce(old.boost_a_step,0)
   and coalesce(new.boost_b_step,0)>=coalesce(old.boost_b_step,0) then
   return new;
  end if;
  -- Permit finishing the battle with an immutable result/cancelled payload.
  if old.state='active' and new.state in('result','cancelled') and new.result is not null
   and (to_jsonb(new)-array['state','result'])=(to_jsonb(old)-array['state','result']) then
   return new;
  end if;
  raise exception 'pk_battle_immutable';
 end if;
 perform pg_advisory_xact_lock(7220922,1);
 select * into s from famo_private.live_pk_sessions where id=new.pk_id for update;
 -- Currently unreachable for Team: existing live_pk_mode_state still disallows
 -- battle. Future media-approved activation must supply this authority atomically.
 if s.id is null or s.mode<>'team2v2' or not ((new.battle_revision=1 and s.state='battle' and s.result is null) or
 (new.battle_revision>1 and s.state='result' and s.result is not null and exists(
 select 1 from famo_private.live_pk_team_replays rr join famo_private.live_pk_team_runtime rt on rt.pk_id=rr.pk_id
 where rr.pk_id=s.id and rr.state='countdown' and rr.countdown_until<=clock_timestamp()
 and rr.round_revision=new.battle_revision and rr.battle_id=new.battle_id and rr.starts_at=new.starts_at and rr.ends_at=new.ends_at
 and rr.ends_at=rr.starts_at+make_interval(secs=>rr.duration_seconds) and rr.roster=new.roster and rr.config_revision=new.config_revision
 and rt.gathering and rt.room_state='READY' and rt.verified_at>clock_timestamp()-interval '5 seconds'
 and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=s.id)
 and (select count(*)=4 and bool_and(coalesce(rr.consents->q.host_id::text=jsonb_build_object('identity',q.host_identity,'hostSid',q.host_sid,'generation',q.context_generation),false)) from famo_private.live_pk_team_slots q where q.pk_id=s.id and q.status='accepted'))))
 or new.state<>'active' or new.result is not null
 or new.roster_revision<>s.revision or new.config_revision<>s.team_config_revision
 or (new.battle_revision=1 and (new.starts_at is distinct from s.starts_at or new.ends_at is distinct from s.ends_at))
 or new.roster is distinct from famo_private.live_pk_team_competitive_roster(s.id)
 or (select count(*)<>4 or count(distinct host_id)<>4 or count(distinct broadcast_id)<>4
      or count(*) filter(where left(slot,1)='A')<>2 or count(*) filter(where left(slot,1)='B')<>2
     from famo_private.live_pk_team_slots where pk_id=s.id and status='accepted')
 or exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=s.id and
 (not coalesce(famo_private.live_pk_team_eligible(q.host_id,q.broadcast_id),false)
 or q.host_id is distinct from (select host_id from famo_private.broadcasts where id=q.broadcast_id)
 or exists(select 1 from famo_private.live_pk_team_slots z join famo_private.broadcasts b on b.id=z.broadcast_id
 where z.pk_id=s.id and not coalesce(famo_private.broadcast_allowed(q.host_id,b),false))
 or not exists(select 1 from famo_private.live_pk_reservations r where r.pk_id=s.id and r.broadcast_id=q.broadcast_id)))
 then raise exception 'pk_battle_authority_invalid' using errcode='42501';end if;
 return new;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.assert_gift_ingress(p_sender uuid, p_receiver uuid, p_gift_id bigint, p_room_id uuid DEFAULT NULL::uuid, p_paid boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  g public.gift_catalog;
BEGIN
  IF auth.uid() IS NULL OR p_sender IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_receiver IS NULL OR p_receiver = p_sender THEN
    RAISE EXCEPTION 'invalid_gift_recipient';
  END IF;

  IF EXISTS (SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p_receiver)
     OR famo_private.is_demo_visitor_account(p_receiver) THEN
    RAISE EXCEPTION 'cannot_gift_demo_visitor' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_recipient_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks
     WHERE (blocker = p_sender AND blocked = p_receiver)
        OR (blocker = p_receiver AND blocked = p_sender)
  ) THEN
    RAISE EXCEPTION 'gift_access_denied' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NOT NULL THEN
    IF NOT COALESCE(public.room_admission_access(p_room_id), false)
       OR NOT COALESCE(public.room_voice_access(p_room_id), false) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM public.live_room_participants lrp
       WHERE lrp.room_id = p_room_id
         AND lrp.user_id = p_receiver
         AND lrp.left_at IS NULL
         AND COALESCE(lrp.is_banned, false) = false
         AND (lrp.banned_until IS NULL OR lrp.banned_until <= clock_timestamp())
         AND lrp.admitted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'receiver_not_in_room' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO g FROM public.gift_catalog WHERE id = p_gift_id FOR SHARE;
  IF NOT FOUND
     OR (p_paid AND g.is_active IS DISTINCT FROM true)
     OR g.cost IS NULL
     OR g.cost < 0
     OR COALESCE(g.gems_awarded, 0) < 0 THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND (COALESCE(g.bag_only, false) OR (g.cost = 0 AND COALESCE(g.gems_awarded, 0) > 0)) THEN
    RAISE EXCEPTION 'gift_requires_bag_item';
  END IF;

  IF p_paid AND COALESCE(g.is_seasonal, false)
     AND NOT public.is_seasonal_window_open(g.is_seasonal, g.season_starts_at, g.season_ends_at, g.season_manual_active) THEN
    RAISE EXCEPTION 'gift_season_closed' USING ERRCODE = '22023';
  END IF;

  -- Exclusive gifts are custom-themed paid gifts sendable & receivable by any user while valid.
  IF p_paid AND COALESCE(g.is_exclusive, false)
     AND g.exclusive_valid_until IS NOT NULL
     AND g.exclusive_valid_until <= now() THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND COALESCE(g.is_vip_only, false) AND NOT (
    staff_fairness_lab.staff_tool_access(p_sender, 'vip_gift_catalog')
    OR EXISTS (
      SELECT 1 FROM public.profiles
       WHERE id = p_sender AND is_vip = true AND vip_until > now()
    )
  ) THEN
    RAISE EXCEPTION 'gift_requires_vip';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.settle_stage_bag_gift(
  p_receiver_id uuid,
  p_gift_id bigint,
  p_message text DEFAULT NULL::text,
  p_broadcast_id uuid DEFAULT NULL::uuid,
  p_channel_id uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift public.gift_catalog%rowtype;
  v_quantity integer;
  v_expires_at timestamptz;
  v_gems_awarded int;
  v_sent_gift_id bigint;
  v_event_id bigint;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(), p_receiver_id, p_gift_id, NULL, false);

  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  IF p_broadcast_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_unavailable');
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable'
    );
  END IF;

  SELECT quantity, expires_at
    INTO v_quantity, v_expires_at
    FROM public.user_bag_items
   WHERE user_id = v_sender_id AND gift_id = p_gift_id
   FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  IF v_expires_at IS NOT NULL AND v_expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'bag_gift_expired');
  END IF;

  UPDATE public.user_bag_items
     SET quantity = quantity - 1
   WHERE user_id = v_sender_id AND gift_id = p_gift_id;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  v_gems_awarded := COALESCE(v_gift.gems_awarded, 0);

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
       SET gems = gems + v_gems_awarded, updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at, broadcast_id, channel_id
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, 0, v_gems_awarded,
    p_message, now(), p_broadcast_id, p_channel_id
  )
  RETURNING id INTO v_sent_gift_id;

  INSERT INTO famo_private.broadcast_gift_events(
    broadcast_id, channel_id, sender_id, recipient_id, sent_gift_id
  )
  VALUES (
    p_broadcast_id, p_channel_id, v_sender_id, p_receiver_id, v_sent_gift_id
  )
  RETURNING id INTO v_event_id;

  PERFORM famo_gift_acceptance.capture_unit(
    'sent_gifts', v_sent_gift_id, p_gift_id, v_sender_id, p_receiver_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'sent_gift_id', v_sent_gift_id,
    'coins_spent', 0,
    'gems_awarded', v_gems_awarded,
    'effect_level', COALESCE(v_gift.effect_level, 'small'),
    'animation_type', COALESCE(v_gift.animation_type, 'floating'),
    'remaining_quantity', v_quantity - 1,
    'is_bag_gift', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.settle_stage_bag_gift(uuid, bigint, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.live_pk_record_broadcast_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare candidate uuid;s famo_private.live_pk_sessions;side_name text;accepted timestamptz;
 v_boost_until timestamptz;v_boost_step int;v_mult smallint;v_base_points bigint;v_points bigint;v_total bigint;v_crossed int;v_base timestamptz;
begin
 if new.broadcast_id is null or new.coins_spent<0
 or not coalesce((select enabled from famo_private.live_pk_config where singleton),false) then return new;end if;
 if famo_private.is_demo_visitor_account(new.sender_id)
 or famo_private.is_demo_visitor_account(new.recipient_id) then return new;end if;
 select q.pk_id,q.side into candidate,side_name
 from famo_private.live_pk_sides q join famo_private.live_pk_reservations r on r.pk_id=q.pk_id and r.broadcast_id=q.broadcast_id
 join famo_private.live_pk_sessions m on m.id=q.pk_id and m.mode='1v1'
 where q.broadcast_id=new.broadcast_id and q.host_id=new.recipient_id;
 if candidate is null then perform famo_private.live_pk_team_record_gift(new.id);return new;end if;
 select * into s from famo_private.live_pk_sessions where id=candidate for update;
 accepted=clock_timestamp();
 -- Round participation includes Staff; rewarded standings and leaderboards retain their separate fairness policy.
 if s.state in('countdown','battle') and s.result is null and accepted>=s.starts_at and accepted<s.ends_at then
  v_boost_until=case when side_name='A' then s.boost_a_until else s.boost_b_until end;
  v_boost_step=coalesce(case when side_name='A' then s.boost_a_step else s.boost_b_step end,0);
  v_mult=case when v_boost_until is not null and accepted<v_boost_until then 2 else 1 end;
  v_base_points=case
   when new.coins_spent>0 then new.coins_spent
   else greatest(coalesce((select gc.cost from public.gift_catalog gc where gc.id=new.gift_id),0),coalesce(new.gems_awarded,0))
  end;
  if v_base_points<=0 then return new;end if;
  v_points=v_base_points*v_mult;
  insert into famo_private.live_pk_gifts(pk_id,sent_gift_id,side,sender_id,coins_spent,pk_points,multiplier,accepted_at)
  values(candidate,new.id,side_name,new.sender_id,new.coins_spent,v_points,v_mult,accepted)
  on conflict(pk_id,sent_gift_id) do nothing;
  if found then
   select coalesce(sum(coalesce(pk_points,coins_spent)),0) into v_total from famo_private.live_pk_gifts where pk_id=candidate and side=side_name;
   v_crossed=0;
   while v_total>=famo_private.pk_boost_milestone(v_boost_step) loop
    v_boost_step=v_boost_step+1;
    v_crossed=v_crossed+1;
   end loop;
   if v_crossed>0 then
    v_base=case when v_boost_until is not null and v_boost_until>accepted then v_boost_until else accepted end;
    v_boost_until=v_base+make_interval(secs=>v_crossed*20);
    if side_name='A' then
     update famo_private.live_pk_sessions set boost_a_until=v_boost_until,boost_a_step=v_boost_step where id=candidate;
    else
     update famo_private.live_pk_sessions set boost_b_until=v_boost_until,boost_b_step=v_boost_step where id=candidate;
    end if;
   end if;
  end if;
 end if;
 return new;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_record_gift(gift bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.sent_gifts;s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;
 p uuid;q famo_private.live_pk_team_slots;t timestamptz;
 v_side text;v_boost_until timestamptz;v_boost_step int;v_mult smallint;v_base_points bigint;v_points bigint;v_total bigint;v_crossed int;v_base timestamptz;
begin
 -- Never retroactively score an old financial row through a repair/retry call.
 if pg_trigger_depth()=0 then raise exception 'pk_scoring_trigger_required';end if;
 select * into g from public.sent_gifts where id=gift;
 if g.id is null or g.broadcast_id is null or g.coins_spent<0 then return;end if;
 select r.pk_id into p from famo_private.live_pk_reservations r
 join famo_private.live_pk_team_slots x on x.pk_id=r.pk_id and x.broadcast_id=r.broadcast_id
 join famo_private.live_pk_sessions z on z.id=r.pk_id and z.mode='team2v2'
 where r.broadcast_id=g.broadcast_id and x.host_id=g.recipient_id and x.status='accepted';
 if p is null then return;end if;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 select * into c from famo_private.live_pk_team_battles where pk_id=p and state='active' order by battle_revision desc limit 1 for update;
 t=clock_timestamp();
 -- Round participation includes Staff; rewarded standings retain their separate fairness policy.
 if c.pk_id is null or c.state<>'active' or not ((s.state='battle' and s.result is null) or (s.state='result' and s.result is not null and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=p and gathering)))
 or not coalesce((select enabled from famo_private.live_pk_config where singleton),false)
 or not(t>=c.starts_at and t<c.ends_at)
 or c.config_revision<>s.team_config_revision
 or c.roster is distinct from famo_private.live_pk_team_competitive_roster(p)
 or exists(select 1 from famo_private.live_pk_team_slots x join famo_private.broadcasts b on b.id=x.broadcast_id
 where x.pk_id=p and (b.host_id<>x.host_id or not famo_private.live_pk_team_enabled(x.host_id)
 or not famo_private.live_pk_eligible(x.host_id,b,false)
 or exists(select 1 from famo_private.live_pk_team_slots z join famo_private.broadcasts other on other.id=z.broadcast_id
 where z.pk_id=p and not coalesce(famo_private.broadcast_allowed(x.host_id,other),false))
 or not exists(select 1 from famo_private.live_pk_reservations r where r.pk_id=p and r.broadcast_id=x.broadcast_id)))
 then return;end if;
 select * into q from famo_private.live_pk_team_slots where pk_id=p and broadcast_id=g.broadcast_id and host_id=g.recipient_id and status='accepted';
 v_side=left(q.slot,1);
 v_boost_until=case when v_side='A' then c.boost_a_until else c.boost_b_until end;
 v_boost_step=coalesce(case when v_side='A' then c.boost_a_step else c.boost_b_step end,0);
 v_mult=case when v_boost_until is not null and t<v_boost_until then 2 else 1 end;
 v_base_points=case
  when g.coins_spent>0 then g.coins_spent
  else greatest(coalesce((select gc.cost from public.gift_catalog gc where gc.id=g.gift_id),0),coalesce(g.gems_awarded,0))
 end;
 if v_base_points<=0 then return;end if;
 v_points=v_base_points*v_mult;
 insert into famo_private.live_pk_team_gifts(sent_gift_id,pk_id,battle_id,recipient_id,broadcast_id,slot,side,sender_id,coins_spent,pk_points,multiplier,accepted_at)
 values(g.id,p,c.battle_id,g.recipient_id,g.broadcast_id,q.slot,v_side,g.sender_id,g.coins_spent,v_points,v_mult,t)
 on conflict(sent_gift_id) do nothing;
 if found then
  select coalesce(sum(coalesce(pk_points,coins_spent)),0) into v_total from famo_private.live_pk_team_gifts where pk_id=p and battle_id=c.battle_id and side=v_side;
  v_crossed=0;
  while v_total>=famo_private.pk_boost_milestone(v_boost_step) loop
   v_boost_step=v_boost_step+1;
   v_crossed=v_crossed+1;
  end loop;
  if v_crossed>0 then
   v_base=case when v_boost_until is not null and v_boost_until>t then v_boost_until else t end;
   v_boost_until=v_base+make_interval(secs=>v_crossed*20);
   if v_side='A' then
    update famo_private.live_pk_team_battles set boost_a_until=v_boost_until,boost_a_step=v_boost_step where pk_id=p and battle_id=c.battle_id;
   else
    update famo_private.live_pk_team_battles set boost_b_until=v_boost_until,boost_b_step=v_boost_step where pk_id=p and battle_id=c.battle_id;
   end if;
  end if;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.pre_live_pk_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid(); b famo_private.broadcasts; m famo_private.broadcast_members;
 previous famo_private.gift_requests; recipient uuid; result jsonb; wallet_count int; quantity int; unit int; use_bag boolean;
begin
 if p_operation is distinct from 'broadcast' then return famo_private.legacy_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null then raise exception 'not_authorized' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_payload->>'p_broadcast_id' is null or p_payload->>'p_receiver_id' is null or p_payload->>'p_gift_id' is null
  or p_payload-array['p_broadcast_id','p_receiver_id','p_gift_id','p_message','p_quantity','p_use_bag']<>'{}'::jsonb
  or (p_payload ? 'p_use_bag' and jsonb_typeof(p_payload->'p_use_bag')<>'boolean')
  or length(coalesce(p_payload->>'p_message',''))>500 then raise exception 'invalid_gift_request';end if;
 if p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$') then raise exception 'invalid_gift_request';end if;
 quantity=coalesce((p_payload->>'p_quantity')::int,1);
 use_bag=coalesce((p_payload->>'p_use_bag')::boolean,false);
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
 if not famo_private.broadcast_classic_scope(b) or not famo_private.broadcast_classic_allowed(a) or not coalesce(famo_private.broadcast_allowed(a,b),false) then raise exception 'broadcast_unavailable';end if;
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
 for unit in 1..quantity loop
  if use_bag then
   result=famo_private.settle_stage_bag_gift(recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
  else
   result=famo_private.settle_stage_gift(null,recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
  end if;
  if result is null or result->>'success' is distinct from 'true' then raise exception '%',coalesce(result->>'error','gift_delivery_failed');end if;
 end loop;
 result=result||jsonb_build_object('quantity',quantity,'broadcast_id',b.id,'channel_id',b.channel_id,'sender_id',a,'recipient_id',recipient);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,result);
 return jsonb_build_object('result',result,'replayed',false);
end $function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_1v1_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;quantity int;unit int;gid bigint;use_bag boolean;
 s famo_private.live_pk_sessions;b famo_private.broadcasts;r famo_private.broadcasts;side_name text;
 prior famo_private.gift_requests;receipt jsonb;answer jsonb;receipts jsonb='[]';g public.sent_gifts;accepted timestamptz;scored bigint=0;
begin
 -- Broadcast gifts from old clients share PK lock ordering BEFORE any wallet or
 -- broadcast lock. Voice Room and other gift operations remain untouched.
 if p_operation='broadcast' then perform pg_advisory_xact_lock(7220922,1);end if;
 if p_operation is distinct from 'live_pk' then return famo_private.pre_live_pk_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null or not famo_private.live_pk_enabled(a) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
 or p_payload-array['p_pk_id','p_broadcast_id','p_receiver_id','p_gift_id','p_quantity','p_message','p_use_bag']<>'{}'::jsonb
 or (p_payload ? 'p_use_bag' and jsonb_typeof(p_payload->'p_use_bag')<>'boolean')
 or length(coalesce(p_payload->>'p_message',''))>500
 or (p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$')) then raise exception 'invalid_gift_request';end if;
 p=(p_payload->>'p_pk_id')::uuid;bid=(p_payload->>'p_broadcast_id')::uuid;recipient=(p_payload->>'p_receiver_id')::uuid;gid=(p_payload->>'p_gift_id')::bigint;
 quantity=coalesce((p_payload->>'p_quantity')::int,1);
 use_bag=coalesce((p_payload->>'p_use_bag')::boolean,false);
 if p is null or bid is null or recipient is null or gid is null or quantity not between 1 and 9999 or recipient=a then raise exception 'invalid_gift_request';end if;
 perform pg_advisory_xact_lock(7220922,1);
 -- Deterministic broadcast ordering also serializes against ordinary End/ban.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found then raise exception 'pk_unavailable';end if;
 perform 1 from public.profiles where id=a for update;
 select * into prior from famo_private.gift_requests where actor_id=a and request_id=p_request_id;
 if found then
 if prior.operation<>p_operation or prior.payload<>p_payload then raise exception 'gift_request_conflict';end if;
 return jsonb_build_object('result',prior.result,'replayed',true);end if;
 if s.state not in('countdown','battle') or s.starts_at>clock_timestamp() or s.ends_at<=clock_timestamp() or not famo_private.live_pk_access(a,p,false) then raise exception 'pk_scoring_closed';end if;
 select x.* into b from famo_private.broadcasts x join famo_private.live_pk_sides q on q.broadcast_id=x.id where q.pk_id=p and x.id=bid;
 if not found or not exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=bid and m.user_id=a and m.admitted and (a=b.host_id or m.joined_at is not null)) then raise exception 'broadcast_join_required';end if;
 select x.* into r from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and q.host_id=recipient;
 select side into side_name from famo_private.live_pk_sides where pk_id=p and host_id=recipient;
 if r.id is null or not famo_private.live_pk_eligible(recipient,r,false) then raise exception 'gift_recipient_unavailable';end if;
 if exists(select 1 from famo_private.live_pk_sides where pk_id=p and unavailable_since+interval '30 seconds'<=clock_timestamp()) then raise exception 'pk_unavailable';end if;
 perform 1 from public.wallets where user_id in(a,recipient) order by user_id for update;
 if (select count(*) from public.wallets where user_id in(a,recipient))<>2 then raise exception 'gift_wallet_missing';end if;
 for unit in 1..quantity loop
  if use_bag then
   receipt=famo_private.settle_stage_bag_gift(recipient,gid,p_payload->>'p_message',r.id,r.channel_id);
  else
   receipt=famo_private.settle_stage_gift(null,recipient,gid,p_payload->>'p_message',r.id,r.channel_id);
  end if;
  if receipt is null or receipt->>'success' is distinct from 'true' then raise exception '%',coalesce(receipt->>'error','gift_delivery_failed');end if;
  select * into strict g from public.sent_gifts where id=(receipt->>'sent_gift_id')::bigint;
  if g.sender_id<>a or g.recipient_id<>recipient or g.broadcast_id<>r.id then raise exception 'gift_provenance_invalid';end if;
  scored=scored+coalesce((select coalesce(pk_points,coins_spent) from famo_private.live_pk_gifts where pk_id=p and sent_gift_id=g.id),0);
  receipts=receipts||jsonb_build_array(receipt);
 end loop;
 answer=receipt||jsonb_build_object('pk_id',p,'side',side_name,'recipient_id',recipient,'broadcast_id',r.id,'quantity',quantity,'score_applied',scored,'receipts',receipts);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,answer);
 return jsonb_build_object('result',answer,'replayed',false);
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_gift_request(req uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;gid bigint;quantity int;unit int;use_bag boolean;
 s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;b famo_private.broadcasts;r famo_private.broadcasts;
 prior famo_private.gift_requests;g public.sent_gifts;receipt jsonb;receipts jsonb='[]';answer jsonb;scored bigint=0;
 v_sender_side text;v_recipient_side text;
begin
 if a is null or not famo_private.live_pk_enabled(a) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if req is null or jsonb_typeof(payload) is distinct from 'object'
 or payload-array['p_pk_id','p_broadcast_id','p_receiver_id','p_gift_id','p_quantity','p_message','p_use_bag']<>'{}'::jsonb
 or (payload ? 'p_use_bag' and jsonb_typeof(payload->'p_use_bag')<>'boolean')
 or length(coalesce(payload->>'p_message',''))>500
 or (payload ? 'p_quantity' and (jsonb_typeof(payload->'p_quantity')<>'number' or (payload->>'p_quantity')!~'^[0-9]{1,4}$')) then raise exception 'invalid_gift_request';end if;
 p=(payload->>'p_pk_id')::uuid;bid=(payload->>'p_broadcast_id')::uuid;recipient=(payload->>'p_receiver_id')::uuid;
 gid=(payload->>'p_gift_id')::bigint;quantity=coalesce((payload->>'p_quantity')::int,1);
 use_bag=coalesce((payload->>'p_use_bag')::boolean,false);
 if p is null or bid is null or recipient is null or gid is null or quantity not between 1 and 9999 or recipient=a then raise exception 'invalid_gift_request';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=p) order by id for update;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 perform 1 from public.profiles where id=a for update;
 select * into prior from famo_private.gift_requests where actor_id=a and request_id=req;
 if found then
  if prior.operation<>'live_pk' or prior.payload<>payload then raise exception 'gift_request_conflict';end if;
  return jsonb_build_object('result',prior.result,'replayed',true);
 end if;
 select * into c from famo_private.live_pk_team_battles where pk_id=p and state='active' order by battle_revision desc limit 1 for update;
 if s.id is null or s.mode<>'team2v2' or not ((s.state='battle' and s.result is null) or (s.state='result' and s.result is not null and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=p and gathering)))
 or c.pk_id is null or c.state<>'active' or not(clock_timestamp()>=c.starts_at and clock_timestamp()<c.ends_at)
 or c.config_revision<>s.team_config_revision or c.roster is distinct from famo_private.live_pk_team_competitive_roster(p)
 or exists(select 1 from famo_private.live_pk_team_slots x cross join famo_private.live_pk_team_slots y
 join famo_private.broadcasts z on z.id=y.broadcast_id
 where x.pk_id=p and y.pk_id=p and not coalesce(famo_private.broadcast_allowed(x.host_id,z),false))
 or (select count(*)<>4 or not bool_and(famo_private.live_pk_eligible(a,x,false) and famo_private.live_pk_team_enabled(q.host_id)
 and x.host_id=q.host_id and exists(select 1 from famo_private.live_pk_reservations z where z.pk_id=p and z.broadcast_id=x.id))
 from famo_private.live_pk_team_slots q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and q.status='accepted')
 then raise exception 'pk_scoring_closed' using errcode='42501';end if;

 -- Hosts in a PK round may only send gifts to opponents, never to teammates (viewers may gift anyone).
 select left(slot,1) into v_sender_side from famo_private.live_pk_team_slots where pk_id=p and host_id=a and status='accepted';
 select left(slot,1) into v_recipient_side from famo_private.live_pk_team_slots where pk_id=p and host_id=recipient and status='accepted';
 if v_sender_side is not null and v_recipient_side is not null and v_sender_side=v_recipient_side then
  raise exception 'pk_teammate_gift_blocked' using errcode='42501';
 end if;

 select x.* into b from famo_private.broadcasts x join famo_private.live_pk_team_slots q on q.broadcast_id=x.id where q.pk_id=p and x.id=bid;
 if b.id is null or not exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=bid and m.user_id=a and m.admitted and (a=b.host_id or m.joined_at is not null)) then raise exception 'broadcast_join_required';end if;
 select x.* into r from famo_private.broadcasts x join famo_private.live_pk_team_slots q on q.broadcast_id=x.id where q.pk_id=p and q.host_id=recipient and q.status='accepted';
 if r.id is null or not famo_private.live_pk_eligible(recipient,r,false) then raise exception 'gift_recipient_unavailable';end if;
 perform 1 from public.wallets where user_id in(a,recipient) order by user_id for update;
 if (select count(*) from public.wallets where user_id in(a,recipient))<>2 then raise exception 'gift_wallet_missing';end if;
 for unit in 1..quantity loop
  if use_bag then
   receipt=famo_private.settle_stage_bag_gift(recipient,gid,payload->>'p_message',r.id,r.channel_id);
  else
   receipt=famo_private.settle_stage_gift(null,recipient,gid,payload->>'p_message',r.id,r.channel_id);
  end if;
  if receipt is null or receipt->>'success' is distinct from 'true' then raise exception '%',coalesce(receipt->>'error','gift_delivery_failed');end if;
  select * into strict g from public.sent_gifts where id=(receipt->>'sent_gift_id')::bigint;
  if g.sender_id<>a or g.recipient_id<>recipient or g.broadcast_id<>r.id then raise exception 'gift_provenance_invalid';end if;
  scored=scored+coalesce((select coalesce(pk_points,coins_spent) from famo_private.live_pk_team_gifts where pk_id=p and battle_id=c.battle_id and sent_gift_id=g.id),0);
  receipts=receipts||jsonb_build_array(receipt);
 end loop;
 answer=receipt||jsonb_build_object('pk_id',p,'battle_id',c.battle_id,'side',(select left(slot,1) from famo_private.live_pk_team_slots where pk_id=p and host_id=recipient),
 'recipient_id',recipient,'broadcast_id',r.id,'quantity',quantity,'score_applied',scored,'receipts',receipts);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,req,'live_pk',payload,answer);
 return jsonb_build_object('result',answer,'replayed',false);
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_penalty_sync(p_actor uuid, p_broadcast_id uuid, p_body jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 b famo_private.broadcasts;
 v_pk_raw text;
 v_pk_id uuid;
 v_targets uuid[];
 v_action text;
 v_pen_title text;
 v_next_title text;
 v_prev_title text;
 v_pen_dur int;
 v_losers jsonb := '[]'::jsonb;
 v_rejected jsonb := '[]'::jsonb;
 v_next jsonb;
begin
 select * into b from famo_private.broadcasts where id=p_broadcast_id for update;
 if b.id is null or b.host_id<>p_actor then raise exception 'broadcast_host_required';end if;

 v_pk_raw=nullif(left(btrim(coalesce(p_body->>'pkId',coalesce(b.pk_penalty->>'pk_id',''),'')),64),'');
 if v_pk_raw is not null and v_pk_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
  v_pk_id=v_pk_raw::uuid;
 end if;

 select coalesce(array_agg(distinct bid),array[b.id]) into v_targets
 from (
  select b.id as bid
  union all
  select broadcast_id from famo_private.live_pk_sides where v_pk_id is not null and pk_id=v_pk_id
  union all
  select broadcast_id from famo_private.live_pk_team_slots where v_pk_id is not null and pk_id=v_pk_id and status='accepted' and broadcast_id is not null
 ) t;

 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set pk_penalty=null where id=any(v_targets);
  return;
 end if;

 v_action=coalesce(nullif(btrim(p_body->>'penaltyAction'),''),'propose');

 if v_action='accept' then
  if b.pk_penalty is null then raise exception 'broadcast_invalid';end if;
  v_pen_dur=greatest(30,least(600,coalesce((b.pk_penalty->>'duration_seconds')::int,120)));
  v_next=b.pk_penalty||jsonb_build_object(
   'status','accepted',
   'accepted_by',p_actor,
   'started_at',clock_timestamp(),
   'ends_at',clock_timestamp()+make_interval(secs=>v_pen_dur)
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 elsif v_action='reject' then
  if b.pk_penalty is null then raise exception 'broadcast_invalid';end if;
  v_next_title=left(btrim(coalesce(p_body->>'nextTitle',p_body->>'title','')),100);
  if char_length(v_next_title)<1 then raise exception 'broadcast_invalid';end if;
  v_prev_title=coalesce(b.pk_penalty->>'title','');
  v_rejected=coalesce(b.pk_penalty->'rejected_titles','[]'::jsonb)||case when v_prev_title<>'' then jsonb_build_array(v_prev_title) else '[]'::jsonb end;
  if jsonb_array_length(v_rejected)>10 then
   select coalesce(jsonb_agg(val),'[]'::jsonb) into v_rejected
   from (select val from jsonb_array_elements(v_rejected) with ordinality t(val,ord) order by ord desc limit 10) sub;
  end if;
  v_next=b.pk_penalty||jsonb_build_object(
   'status','proposed',
   'title',v_next_title,
   'preset_index',coalesce((p_body->>'nextPresetIndex')::int,-1),
   'rejected_titles',v_rejected,
   'rejected_count',coalesce((b.pk_penalty->>'rejected_count')::int,0)+1,
   'proposal_expires_at',clock_timestamp()+interval '3 minutes',
   'started_at',null,
   'ends_at',null
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 else
  v_pen_title=left(btrim(coalesce(p_body->>'title','')),100);
  if char_length(v_pen_title)<1 then raise exception 'broadcast_invalid';end if;
  v_pen_dur=greatest(30,least(600,coalesce((p_body->>'durationSeconds')::int,120)));
  if jsonb_typeof(p_body->'loserHostIds')='array' then
   select coalesce(jsonb_agg(val),'[]'::jsonb) into v_losers
   from (
    select distinct v as val
    from jsonb_array_elements_text(p_body->'loserHostIds') v
    where v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    limit 4
   ) l;
  end if;
  v_next=jsonb_build_object(
   'pk_id',coalesce(v_pk_id::text,''),
   'battle_id',left(btrim(coalesce(p_body->>'battleId','')),64),
   'status','proposed',
   'title',v_pen_title,
   'duration_seconds',v_pen_dur,
   'winner_name',left(btrim(coalesce(p_body->>'winnerName','')),60),
   'loser_name',left(btrim(coalesce(p_body->>'loserName','')),60),
   'proposed_by',p_actor,
   'loser_host_ids',v_losers,
   'preset_index',coalesce((p_body->>'presetIndex')::int,-1),
   'rejected_titles','[]'::jsonb,
   'rejected_count',0,
   'proposal_expires_at',clock_timestamp()+interval '3 minutes',
   'started_at',null,
   'ends_at',null
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_gathering_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gid uuid=(body->>'gatheringId')::uuid;bid uuid=(body->>'broadcastId')::uuid;
 g famo_private.live_pk_gatherings;s famo_private.live_pk_sessions;child uuid;x record;y record;idx int=0;target uuid;
begin
 perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 select * into g from famo_private.live_pk_gatherings where id=gid for update;
 if g.id is null or g.closed or not exists(select 1 from famo_private.live_pk_gathering_members where gathering_id=gid and actor_id=a and broadcast_id=bid and present)
  or famo_private.live_pk_gathering_view(a,bid) is null then raise exception 'pk_unavailable';end if;
 if g.revision is distinct from (body->>'gatheringRevision')::bigint then raise exception 'pk_changed';end if;
 select * into s from famo_private.live_pk_sessions where id=g.current_pk for update;
 if action in('gather_configure','gather_remove') and not famo_private.live_pk_gathering_manager(a,s.id) then raise exception 'pk_manager_required';end if;
 if action='gather_configure' then
  if s.state not in('assembling','assembled','setup','result') or exists(select 1 from famo_private.live_pk_team_battles where pk_id=s.id and state='active') then raise exception 'pk_changed';end if;
  if body->>'duration' is null or (body->>'duration')::int not in(60,180,300) or body->>'mode' not in('1v1','team2v2') or body->>'mode' is null then raise exception 'pk_invalid';end if;
  if body->>'mode'='1v1' and (select count(*) from famo_private.live_pk_gathering_members where gathering_id=gid and present)>2 then raise exception 'pk_lineup_incomplete';end if;
  update famo_private.live_pk_gatherings set duration_seconds=(body->>'duration')::int,desired_mode=body->>'mode',revision=revision+1 where id=gid returning * into g;
  if s.result is null then
   update famo_private.live_pk_sessions set duration_seconds=g.duration_seconds,team_config_revision=team_config_revision+1,revision=revision+1,
    mode=case when g.desired_mode='team2v2' then 'team2v2' else mode end,
    state=case when mode='team2v2' or g.desired_mode='team2v2' then 'assembling' else 'setup' end,lobby_phase='forming',lobby_expanded=g.desired_mode='team2v2' where id=s.id;
   update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null where pk_id=s.id;
   update famo_private.live_pk_sides set ready=false where pk_id=s.id;
  end if;
  insert into famo_private.live_pk_gathering_events(gathering_id,revision,kind,payload) values(gid,g.revision,'settings_changed',jsonb_build_object('mode',g.desired_mode,'duration',g.duration_seconds));
 elsif action in('gather_leave','gather_remove') then
  target=case when action='gather_leave' then a else (body->>'targetId')::uuid end;
  if action='gather_remove' and (target=a or s.state not in('assembling','assembled','setup','result') or exists(select 1 from famo_private.live_pk_team_battles where pk_id=s.id and state='active')) then raise exception 'pk_changed';end if;
  select * into x from famo_private.live_pk_gathering_members where gathering_id=gid and actor_id=target and present;
  if not found then raise exception 'pk_member_missing';end if;
  if s.mode='team2v2' and s.result is not null then
   perform famo_private.live_pk_team_gathering_command(target,'leave_gathering',jsonb_build_object('pkId',s.id,'primaryId',x.broadcast_id));
  elsif s.mode='team2v2' and s.state in('assembling','assembled','team_countdown','media_pending') then
   perform famo_private.live_pk_lobby_vacate(s.id,x.broadcast_id);
  elsif s.mode='1v1' and s.state='setup' and s.result is null then
   update famo_private.live_pk_sessions set mode='team2v2',state='assembling',lobby_phase='forming',revision=revision+1 where id=s.id;
   update famo_private.live_pk_sides set ready=false where pk_id=s.id;
   update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null where pk_id=s.id;
   perform famo_private.live_pk_lobby_vacate(s.id,x.broadcast_id);
  elsif s.mode='1v1' and s.result is not null then
   delete from famo_private.live_pk_reservations where pk_id=s.id and broadcast_id=x.broadcast_id;
   update famo_private.live_pk_observers set state='REVOKED',reason='gathering_departure' where pk_id=s.id and state in('ACTIVE','PENDING') and (actor_id=target or target_id=x.broadcast_id or primary_id=x.broadcast_id);
  else raise exception 'pk_changed';end if;
  perform famo_private.live_pk_gathering_depart(s.id,target);
 elsif action='gather_next' then
  if s.result is null then return jsonb_build_object('replacementId',s.id,'gathering',famo_private.live_pk_gathering_view(a,bid));end if;
  if s.state<>'result' or exists(select 1 from famo_private.live_pk_team_battles where pk_id=s.id and state='active') then raise exception 'pk_changed';end if;
  for x in select * from famo_private.live_pk_gathering_members where gathering_id=gid and present order by joined_order loop
   perform famo_private.broadcast_require_solo(x.broadcast_id);
   for y in select actor_id from famo_private.live_pk_gathering_members where gathering_id=gid and present loop
    if not coalesce(famo_private.live_pk_team_eligible(y.actor_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
   end loop;
   if exists(select 1 from famo_private.live_pk_reservations r where r.broadcast_id=x.broadcast_id and not exists(select 1 from famo_private.live_pk_gathering_sessions m where m.pk_id=r.pk_id and m.gathering_id=gid)) then raise exception 'pk_reserved';end if;
  end loop;
  insert into famo_private.live_pk_sessions(state,mode,invited_by,duration_seconds,setup_until,unified_lobby,lobby_expanded,lobby_phase)
   values('assembling','team2v2',coalesce(g.manager_id,a),g.duration_seconds,clock_timestamp()+interval '5 minutes',true,g.desired_mode='team2v2','forming') returning id into child;
  insert into famo_private.live_pk_team_slots(pk_id,slot) values(child,'A1'),(child,'B1'),(child,'A2'),(child,'B2');
  for x in select * from famo_private.live_pk_gathering_members where gathering_id=gid and present order by joined_order loop
   idx=idx+1;
   update famo_private.live_pk_team_slots set host_id=x.actor_id,broadcast_id=x.broadcast_id,status='accepted',accepted_at=clock_timestamp()
    where pk_id=child and slot=(array['A1','B1','A2','B2'])[idx];
   if idx<=2 then insert into famo_private.live_pk_sides(pk_id,side,broadcast_id,host_id,ready) values(child,case idx when 1 then 'A' else 'B' end,x.broadcast_id,x.actor_id,false);end if;
   delete from famo_private.live_pk_reservations where broadcast_id=x.broadcast_id;
   insert into famo_private.live_pk_reservations values(x.broadcast_id,child);
  end loop;
  -- Clear any lingering penalty from the prior round so Round 2+ starts clean.
  update famo_private.broadcasts set pk_penalty=null
   where id in(select broadcast_id from famo_private.live_pk_gathering_members where gathering_id=gid and present)
     and pk_penalty is not null;
  insert into famo_private.live_pk_team_successors(pk_id,successor_id) values(s.id,child) on conflict(pk_id) do update set successor_id=excluded.successor_id;
  perform famo_private.live_pk_gathering_link(s.id,child);
  return jsonb_build_object('replacementId',child,'gathering',famo_private.live_pk_gathering_view(a,bid));
 else raise exception 'pk_invalid';end if;
 return jsonb_build_object('gathering',famo_private.live_pk_gathering_view(a,bid));
end $function$;

CREATE OR REPLACE FUNCTION public.live_pk_team_media_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid=(p_body->>'pkId')::uuid; w uuid=(p_body->>'owner')::uuid;
 r famo_private.live_pk_team_runtime;e famo_private.pk_shared_exports;s famo_private.live_pk_sessions;
 l famo_private.pk_shared_observers;c famo_private.broadcast_contexts;
 scope jsonb;answer jsonb;v jsonb;bid uuid=(p_body->>'primaryId')::uuid;stamp timestamptz;starts timestamptz;hosts_allowed boolean;
 v_started boolean=false;v_depart_actor uuid;v_kept boolean;
begin
 if p_action='claim' then
  if p_actor is not null or w is null or p is null then raise exception 'pk_auth_required';end if;
  if not pg_try_advisory_xact_lock(7271028,hashtext(p::text)) then raise exception 'pk_worker_busy';end if;
  if exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p
    and rt.owner is not null and rt.owner<>w and rt.owner_until>clock_timestamp()) then raise exception 'pk_worker_busy';end if;
  declare previous_lock_timeout text=current_setting('lock_timeout');
  begin
   perform set_config('lock_timeout','750ms',true);
   perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
   perform set_config('lock_timeout',previous_lock_timeout,true);
  exception when lock_not_available then raise exception 'pk_worker_busy';
  end;
 elsif p_action is distinct from 'read' then
  perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 end if;
 if p_action='close_gathering' then raise exception 'pk_action_unavailable';end if;
 if p_action in('round_request','round_ready','leave_gathering','replace_player','switch_duel') then return famo_private.live_pk_team_gathering_command(p_actor,p_action,p_body);end if;
 if p_action in('start_claim','start_release') then
  if p_actor is not null then raise exception 'pk_auth_required';end if;
  return famo_private.live_pk_team_start_claim(p,w,p_action='start_release');
 end if;
 if p_action='discover' then
  if p_actor is null or bid is null or not famo_private.live_pk_enabled(p_actor) then raise exception 'pk_unavailable';end if;
  select z.* into s from famo_private.live_pk_reservations rr join famo_private.live_pk_sessions z on z.id=rr.pk_id
   where rr.broadcast_id=bid and z.mode='team2v2' and ((z.state in('media_pending','battle') and z.result is null) or (z.state='result' and exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=z.id and rt.gathering)));
  if s.id is null then
   select z.* into s from famo_private.live_pk_sessions z join famo_private.live_pk_team_runtime t on t.pk_id=z.id
   where z.mode='team2v2' and z.result is not null and z.closed_at>clock_timestamp()-interval '2 minutes'
    and exists(select 1 from famo_private.pk_shared_observers o join famo_private.broadcast_contexts ctx on ctx.actor_id=o.actor_id
      where o.export_id=t.export_id and o.actor_id=p_actor and ctx.broadcast_id=bid and ctx.phase='active' and ctx.generation=o.context_generation)
   order by z.closed_at desc limit 1;
  end if;
  if s.id is null then return jsonb_build_object('pkId',null);end if;
  if not exists(select 1 from famo_private.broadcast_contexts ctx join famo_private.broadcast_members m on m.broadcast_id=ctx.broadcast_id and m.user_id=ctx.actor_id
    where ctx.actor_id=p_actor and ctx.broadcast_id=bid and ctx.phase='active' and m.admitted and not m.media_suspended and m.role in('host','viewer'))
   or exists(select 1 from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id where q.pk_id=s.id and not famo_private.broadcast_allowed(p_actor,b)) then raise exception 'pk_unavailable';end if;
  return jsonb_build_object('pkId',s.id,'state',s.state);
 end if;
 if p_action='candidates' then
  if p_actor is not null then raise exception 'pk_auth_required';end if;
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
   select z.id as "pkId",z.invited_by as "actorId",q.broadcast_id as "broadcastId",z.revision,z.team_config_revision as "configRevision",
    case when t.pk_id is not null then i.export_id end as "exportId",z.state,
    coalesce((select jsonb_agg(old.pk_id order by old.pk_id)
     from famo_private.live_pk_gathering_sessions current_group
     join famo_private.live_pk_gathering_sessions prior_group on prior_group.gathering_id=current_group.gathering_id
     join famo_private.live_pk_team_runtime old on old.pk_id=prior_group.pk_id
     join famo_private.live_pk_sessions prior on prior.id=old.pk_id
     where current_group.pk_id=z.id and old.pk_id<>z.id and not old.gathering
      and prior.result is not null and old.room_state<>'CLOSED'
      and not exists(select 1 from famo_private.live_pk_team_battles active_round where active_round.pk_id=old.pk_id and active_round.state='active')),'[]'::jsonb) as "cleanupPkIds"
   from famo_private.live_pk_sessions z join famo_private.live_pk_team_slots q on q.pk_id=z.id and q.host_id=z.invited_by
   left join famo_private.live_pk_media_preparations i on i.pk_id=z.id
   left join famo_private.live_pk_team_runtime t on t.pk_id=z.id
   where z.mode='team2v2' and (
    z.result is null and (z.state in('media_pending','battle') or
     z.unified_lobby and z.state in('assembled','team_countdown')
     and (select count(*)=4 and bool_and(q.status='accepted' and q.ready_contract is not null)
       from famo_private.live_pk_team_slots q where q.pk_id=z.id))
    or t.room_state<>'CLOSED')
   order by coalesce(t.last_attempt_at,z.created_at) limit 24)t),'[]'::jsonb);
 end if;
 if p_action='read' then select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2';
 else select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;end if;
 if s.id is null then raise exception 'pk_unavailable';end if;
 if p_action='claim' then
  if p_actor is not null or w is null then raise exception 'pk_auth_required';end if;
  insert into famo_private.live_pk_team_runtime(pk_id,export_id)
  select i.pk_id,i.export_id from famo_private.live_pk_media_preparations i
  where i.pk_id=p and i.state='PREPARED' and i.expires_at>clock_timestamp()
   and s.state='media_pending' and s.result is null on conflict(pk_id) do nothing;
  update famo_private.live_pk_team_runtime set owner=w,owner_until=clock_timestamp()+interval '30 seconds',last_attempt_at=clock_timestamp()
   where pk_id=p and (owner is null or owner=w or owner_until<=clock_timestamp());
  if not found then raise exception 'pk_worker_busy';end if;
 end if;
 if p_action='read' then select * into r from famo_private.live_pk_team_runtime where pk_id=p;
 else select * into r from famo_private.live_pk_team_runtime where pk_id=p for update;end if;
 if r.pk_id is null then raise exception 'pk_media_pending';end if;
 if p_action='read' then select * into e from famo_private.pk_shared_exports where id=r.export_id;
 else select * into e from famo_private.pk_shared_exports where id=r.export_id for update;end if;
 scope=jsonb_build_object('pkId',p,'exportId',e.id,'generation',e.generation,'rosterRevision',e.roster_revision);
 if p_action='close_gathering' then
  if p_actor is null or not famo_private.live_pk_enabled(p_actor) or not exists(select 1 from famo_private.live_pk_team_slots q join famo_private.broadcast_contexts ctx on ctx.actor_id=q.host_id and ctx.broadcast_id=q.broadcast_id join famo_private.broadcast_members m on m.user_id=q.host_id and m.broadcast_id=q.broadcast_id where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted' and ctx.phase='active' and ctx.generation=q.context_generation and m.identity=q.host_identity and m.admitted and not m.media_suspended and m.role='host') then raise exception 'pk_unavailable';end if;
  if s.state<>'result' or s.result is null then raise exception 'pk_changed';end if;
  update famo_private.live_pk_team_runtime set gathering=false where pk_id=p;
  delete from famo_private.live_pk_reservations where pk_id=p;
  return jsonb_build_object('closed',true);
 end if;
 if p_action in('read','admit','commit','heartbeat','detach') then
  if p_actor is null then raise exception 'pk_auth_required';end if;
  if p_action in('commit','heartbeat','detach') then
   select * into l from famo_private.pk_shared_observers where id=(p_body->>'observerId')::uuid and actor_id=p_actor and export_id=e.id for update;
   if not found then raise exception 'pk_stale_lease';end if;
   select * into c from famo_private.broadcast_contexts where actor_id=p_actor;
   bid=c.broadcast_id;
   if p_action='detach' then
    if l.state not in('RETIRING','CLOSED') then
     update famo_private.pk_shared_observers set state='RETIRING',retirement_id=gen_random_uuid(),team_valid_until=null where id=l.id;
    end if;return '{}';
   end if;
   if c.generation is distinct from l.context_generation or l.state not in('RESERVED','ACTIVE') then raise exception 'pk_stale_lease';end if;
  else select * into c from famo_private.broadcast_contexts where actor_id=p_actor and broadcast_id=bid;end if;
  if p_action='read' and s.result is not null and not r.gathering then
   if s.closed_at<clock_timestamp()-interval '2 minutes' or not famo_private.live_pk_enabled(p_actor)
    or not exists(select 1 from famo_private.pk_shared_observers o where o.export_id=e.id and o.actor_id=p_actor and o.context_generation=c.generation)
    or c.phase is distinct from 'active' or not exists(select 1 from famo_private.broadcast_members m join famo_private.pk_shared_sources src on src.broadcast_id=m.broadcast_id and src.export_id=e.id
      where m.broadcast_id=bid and m.user_id=p_actor and m.admitted and not m.media_suspended and m.role in('host','viewer'))
    or exists(select 1 from famo_private.pk_shared_sources src join famo_private.broadcasts b on b.id=src.broadcast_id where src.export_id=e.id and not famo_private.broadcast_allowed(p_actor,b)) then raise exception 'pk_unavailable';end if;
  elsif not famo_private.team_runtime_access(p_actor,p,bid) then raise exception 'pk_unavailable';end if;
  if p_action='read' then
   return famo_private.live_pk_team_round_view(p,p_actor,jsonb_build_object('pkId',p,'state',s.state,'revision',s.revision,'serverTime',clock_timestamp(),'startsAt',s.starts_at,'endsAt',s.ends_at,
    'canCancel',s.result is null and exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted'),
    'hosts',famo_private.team_runtime_hosts(p),'result',s.result,'gathering',r.gathering,'canCloseGathering',r.gathering and exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted'),'mediaReady',((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) and r.room_state='READY' and r.verified_at>clock_timestamp()-interval '45 seconds',
    'scores',(select coalesce(b.result,famo_private.live_pk_team_score_snapshot(p,b.battle_id)) from famo_private.live_pk_team_battles b where b.pk_id=p order by battle_revision desc limit 1)));
  end if;
  if r.room_state<>'READY' or r.verified_at is null or r.verified_at<clock_timestamp()-interval '45 seconds'
   or not ((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) then raise exception 'pk_media_pending';end if;
  if p_action='admit' then
   v=famo_private.pk_shared_preparation_base('reserve',scope||jsonb_build_object('actorId',p_actor,'contextGeneration',c.generation));
   select * into l from famo_private.pk_shared_observers where id=(v->>'id')::uuid;
   if l.team_valid_until is not null and l.team_valid_until<=clock_timestamp() then raise exception 'pk_observer_cleanup_required';end if;
  end if;
  update famo_private.pk_shared_observers set team_valid_until=clock_timestamp()+interval '10 seconds',
   state=case when p_action='admit' then state else 'ACTIVE' end where id=l.id;
  return jsonb_build_object('pkId',p,'primaryId',bid,'observerId',l.id,'identity',l.identity,'room',e.room_name,
   'generation',e.generation,'validForMs',10000,
   'wakeRequired',(
    (p_action='commit' and l.state='RESERVED')
    or (p_action='heartbeat' and s.state='media_pending')
    or (p_action='heartbeat' and s.state='result' and r.gathering and exists(
      select 1 from famo_private.live_pk_team_replays rr
      where rr.pk_id=p and rr.state='countdown' and rr.countdown_until<=clock_timestamp()
    ))
   ) and (
    select count(distinct o.actor_id)=4
    from famo_private.pk_shared_observers o
    where o.export_id=e.id and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp()
   ),
   'hosts',famo_private.team_runtime_hosts(p));
 end if;
 if p_actor is not null or r.owner is distinct from w or r.owner_until<=clock_timestamp() then raise exception 'pk_stale_owner';end if;
 if p_action='release' then update famo_private.live_pk_team_runtime set owner=null,owner_until=null where pk_id=p;return '{}';end if;
 update famo_private.live_pk_team_runtime set owner_until=clock_timestamp()+interval '30 seconds' where pk_id=p;
 if p_action='guard' then
  if p_body->>'kind' not in('CreateRoom','ForwardParticipant','GetParticipant','ListParticipants','RemoveParticipant','DeleteRoom') then raise exception 'pk_invalid';end if;
  if p_body->>'kind' in('CreateRoom','ForwardParticipant','GetParticipant','ListParticipants') and
    (not ((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) or e.state<>'OPEN'
     or not famo_private.pk_shared_team_allowed(e.id,null,true)) then
   raise exception 'pk_source_changed';
  end if;
  return '{}';
 end if;
 if p_action in('claim','fence') then
  perform famo_private.live_pk_team_advance(p);
  select * into r from famo_private.live_pk_team_runtime where pk_id=p;
  select * into s from famo_private.live_pk_sessions where id=p;
  hosts_allowed=famo_private.pk_shared_team_allowed(e.id,null,true);
  return jsonb_build_object('runtime',to_jsonb(r),'export',to_jsonb(e),
   'active',((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) and e.state='OPEN'
    and hosts_allowed,
   'sources',(select jsonb_agg(to_jsonb(x)||jsonb_build_object('departed',exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=x.host_id)) order by slot) from famo_private.pk_shared_sources x where x.export_id=e.id),
   'observers',coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('allowed',
     (o.team_valid_until>clock_timestamp() or o.team_valid_until is null and o.role='HOST' and o.state='RESERVED')
     and hosts_allowed and famo_private.live_pk_enabled(o.actor_id) and famo_private.pk_shared_allowed(o.actor_id,e.id)
     and ctx.phase='active' and exists(select 1 from famo_private.broadcast_members m
       join famo_private.pk_shared_sources src on src.broadcast_id=m.broadcast_id and src.export_id=e.id
       where m.broadcast_id=ctx.broadcast_id and m.user_id=o.actor_id and m.admitted and not m.media_suspended and m.role in('host','viewer'))
     and ctx.generation=o.context_generation)) from famo_private.pk_shared_observers o
     left join famo_private.broadcast_contexts ctx on ctx.actor_id=o.actor_id where o.export_id=e.id and o.state<>'CLOSED'),'[]'));
 elsif p_action='depart_source' then
  v_depart_actor=(p_body->>'actorId')::uuid;
  if v_depart_actor is null then raise exception 'pk_invalid';end if;
  v_kept=famo_private.live_pk_team_depart_single(p,v_depart_actor,'participant_left');
  return jsonb_build_object('departed',true,'gatheringKept',v_kept);
 elsif p_action='room_dispatch' then
  if r.room_state<>'NEW' or s.state<>'media_pending' or not famo_private.pk_shared_allowed(s.invited_by,e.id) then raise exception 'pk_source_changed';end if;
  update famo_private.live_pk_team_runtime set room_state='DISPATCHED' where pk_id=p;return '{}';
 elsif p_action='room_ack' then
  if r.room_state<>'DISPATCHED' or p_body->>'room' is distinct from e.room_name then raise exception 'pk_export_unverified';end if;
  update famo_private.live_pk_team_runtime set room_state='READY' where pk_id=p;return '{}';
 elsif p_action='room_unknown' then
  update famo_private.live_pk_team_runtime set room_state='UNKNOWN',verified_at=null where pk_id=p and room_state='DISPATCHED';return '{}';
 elsif p_action='control' then
  if p_body->>'operation' not in('authorize_source','prepare','abort_unsent','dispatch','validate_dispatch','unknown','result','snapshot','closing','closed','retire_observer','observer_closed') then raise exception 'pk_invalid';end if;
  if p_body->>'operation' in('authorize_source','prepare','dispatch','validate_dispatch') and p_body#>>'{payload,kind}' is distinct from 'REMOVE'
    and (r.room_state<>'READY' or not famo_private.pk_shared_allowed(s.invited_by,e.id)) then raise exception 'pk_source_changed';end if;
  answer=famo_private.pk_shared_preparation_base(p_body->>'operation',coalesce(p_body->'payload','{}')||scope);
  if p_body->>'operation'='closed' then
   update famo_private.live_pk_team_runtime set room_state='CLOSED',verified_at=null,gathering=false where pk_id=p;
   delete from famo_private.live_pk_reservations where pk_id=p and s.result is not null;
   perform famo_private.live_pk_lobby_release_preparation(p);
  end if;
  return answer;
 elsif p_action='verify' then
  stamp=(p_body->>'at')::timestamptz;
  if jsonb_typeof(p_body->'sources')='array' and exists(
   select 1 from famo_private.pk_shared_sources src
   join famo_private.live_pk_team_departures d on d.pk_id=p and d.actor_id=src.host_id
   join jsonb_array_elements(p_body->'sources') x on x->>'broadcastId'=src.broadcast_id::text
    and x->>'identity'=src.host_identity and x->>'hostSid'=src.host_sid
   where src.export_id=e.id) then
   if r.room_state<>'READY' or stamp is null or stamp>clock_timestamp()+interval '1 second'
    or not famo_private.pk_shared_team_allowed(e.id,s.invited_by,true) then raise exception 'pk_export_unverified';end if;
   if stamp<clock_timestamp()-interval '5 seconds' then raise exception 'pk_observation_expired';end if;
   raise exception 'pk_roster_changed';
  end if;
  if r.room_state<>'READY' or stamp is null or stamp>clock_timestamp()+interval '1 second'
    or not famo_private.pk_shared_team_allowed(e.id,s.invited_by,true)
    or jsonb_typeof(p_body->'sources') is distinct from 'array' or jsonb_array_length(p_body->'sources')<>(select count(*) from famo_private.pk_shared_sources src where src.export_id=e.id and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=src.host_id))
    or (select count(distinct x->>'broadcastId') from jsonb_array_elements(p_body->'sources') x)<>jsonb_array_length(p_body->'sources')
    or exists(select 1 from famo_private.pk_shared_sources src where src.export_id=e.id and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=src.host_id) and
      (src.state<>'READY' or src.operation_id is not null
       or not exists(select 1 from jsonb_array_elements(p_body->'sources') x where x->>'broadcastId'=src.broadcast_id::text
        and x->>'identity'=src.host_identity and x->>'hostSid'=src.host_sid and jsonb_typeof(x->'publications')='array')))
    then raise exception 'pk_export_unverified';end if;
  if stamp<clock_timestamp()-interval '5 seconds' then raise exception 'pk_observation_expired';end if;
  update famo_private.live_pk_team_runtime set verified_at=stamp where pk_id=p;
  update famo_private.pk_shared_sources src set publications=x.value->'publications'
   from jsonb_array_elements(p_body->'sources') x where src.export_id=e.id and src.broadcast_id=(x.value->>'broadcastId')::uuid;
  if s.state='media_pending' and (select count(*)=4 from famo_private.pk_shared_observers o where o.export_id=e.id
     and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp()
     and (p_body->'connectedObservers') ? o.identity) then
   starts=clock_timestamp();
   update famo_private.live_pk_sessions set state='battle',starts_at=starts,ends_at=starts+make_interval(secs=>duration_seconds) where id=p;
   insert into famo_private.live_pk_team_battles(pk_id,battle_id,battle_revision,roster_revision,config_revision,roster,starts_at,ends_at,state)
   values(p,gen_random_uuid(),1,s.revision,s.team_config_revision,famo_private.live_pk_team_competitive_roster(p),starts,starts+make_interval(secs=>s.duration_seconds),'active');
   v_started=true;
  end if;
  if s.state='result' and r.gathering then
   perform famo_private.live_pk_team_replay_tick(p);
   if exists(select 1 from famo_private.live_pk_team_replays rr where rr.pk_id=p and rr.state='countdown' and rr.countdown_until<=clock_timestamp()
    and rr.config_revision=s.team_config_revision and rr.roster=famo_private.live_pk_team_competitive_roster(p)
    and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p)
    and (select count(*)=4 and bool_and(coalesce(rr.consents->q.host_id::text=jsonb_build_object('identity',q.host_identity,'hostSid',q.host_sid,'generation',q.context_generation),false)) from famo_private.live_pk_team_slots q where q.pk_id=p and q.status='accepted')
    and (select count(*)=4 from famo_private.pk_shared_observers o where o.export_id=e.id and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp() and (p_body->'connectedObservers')?o.identity)) then
    starts=clock_timestamp();
    update famo_private.live_pk_team_replays set battle_id=gen_random_uuid(),starts_at=starts,ends_at=starts+make_interval(secs=>duration_seconds) where pk_id=p;
    insert into famo_private.live_pk_team_battles(pk_id,battle_id,battle_revision,roster_revision,config_revision,roster,starts_at,ends_at,state)
    select p,rr.battle_id,rr.round_revision,s.revision,s.team_config_revision,rr.roster,rr.starts_at,rr.ends_at,'active' from famo_private.live_pk_team_replays rr where rr.pk_id=p;
    update famo_private.live_pk_team_replays set state='active',battle_id=(select battle_id from famo_private.live_pk_team_battles where pk_id=p and state='active') where pk_id=p;
    v_started=true;
   end if;
  end if;
  if v_started then
   update famo_private.broadcasts set pk_penalty=null
    where id in(select q.broadcast_id from famo_private.live_pk_team_slots q where q.pk_id=p and q.status='accepted' and q.broadcast_id is not null)
      and pk_penalty is not null;
  end if;
  if exists(select 1 from famo_private.live_pk_sessions where id=p and state='battle' and result is null) then
   update famo_private.live_pk_team_runtime old set gathering=false
    from famo_private.live_pk_team_successors link where link.successor_id=p and old.pk_id=link.pk_id;
  end if;
  return jsonb_build_object(
   'verified',true,
   'state',(select state from famo_private.live_pk_sessions where id=p),
   'started',v_started
  );
 elsif p_action='invalidate' then
  if s.state='result' and exists(select 1 from famo_private.live_pk_team_replays rr where rr.pk_id=p and rr.state='active') then
   perform famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'cancelled','media_unavailable') from famo_private.live_pk_team_battles b where b.pk_id=p and b.state='active';
   update famo_private.live_pk_team_replays set state='complete',consents='{}',countdown_until=null where pk_id=p;
  end if;
  update famo_private.live_pk_team_runtime set verified_at=null,gathering=false where pk_id=p;
  if s.result is not null then delete from famo_private.live_pk_reservations where pk_id=p;end if;
  if s.unified_lobby and s.starts_at is null and s.result is null and s.state in('assembling','assembled','team_countdown') then
   perform famo_private.live_pk_media_preparation_retire(p,'lobby_departure');
  else perform famo_private.live_pk_team_cancel(p,'media_unavailable');end if;return '{}';
 end if;
 raise exception 'pk_invalid';
end$function$;

-- 1. Enforce opponent-only PK gifting for PK hosts (viewers can still gift all hosts)
--    and accurately reflect 2x pk_points in PK gift receipts.
-- 2. Resilient multi-round Team PK gathering: allow brief network flickers, extend
--    verification grace to 45s, and depart a single dropped host cleanly while keeping
--    the remaining 3 friends connected in their shared gathering room.

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_depart_single(
 p uuid,
 departed_actor uuid,
 stop_reason text DEFAULT 'participant_left'
)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 s famo_private.live_pk_sessions;
 rt famo_private.live_pk_team_runtime;
 q famo_private.live_pk_team_slots;
 b famo_private.live_pk_team_battles;
 v_res jsonb;
 v_remaining int;
begin
 perform pg_advisory_xact_lock(7220922,1);
 perform pg_advisory_xact_lock(7270927,1);
 select * into s from famo_private.live_pk_sessions where id=p for update;
 select * into rt from famo_private.live_pk_team_runtime where pk_id=p for update;
 select * into q from famo_private.live_pk_team_slots
  where pk_id=p and host_id=departed_actor and status='accepted';
 if s.id is null or rt.pk_id is null or q.host_id is null then return false;end if;

 select count(*) into v_remaining
 from famo_private.live_pk_team_slots x
 where x.pk_id=p and x.status='accepted' and x.host_id<>departed_actor
  and not exists(select 1 from famo_private.live_pk_team_departures d where d.pk_id=p and d.actor_id=x.host_id);

 if exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=departed_actor) then
  return v_remaining>=2;
 end if;

 if s.state='battle' and s.result is null then
  select * into b from famo_private.live_pk_team_battles where pk_id=p and state='active' order by battle_revision desc limit 1 for update;
  if v_remaining>=2 and rt.room_state='READY' then
   if b.battle_id is not null then
    v_res=famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'cancelled',stop_reason);
   else
    v_res=jsonb_build_object('version',1,'pk_id',p,'outcome','cancelled','reason',stop_reason,'winner',null,'finished_at',clock_timestamp());
   end if;
   update famo_private.live_pk_sessions set state='result',result=v_res,reason=stop_reason,closed_at=clock_timestamp(),revision=revision+1 where id=p;
   update famo_private.live_pk_team_runtime set gathering=true where pk_id=p and room_state='READY';
  else
   perform famo_private.live_pk_team_cancel(p,stop_reason);
   update famo_private.live_pk_team_runtime set gathering=false where pk_id=p;
  end if;
 elsif s.state='result' and exists(select 1 from famo_private.live_pk_team_replays rr where rr.pk_id=p and rr.state='active') then
  for b in select * from famo_private.live_pk_team_battles where pk_id=p and state='active' loop
   perform famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'cancelled',stop_reason);
  end loop;
  update famo_private.live_pk_team_replays set state='complete',consents='{}',countdown_until=null where pk_id=p;
 end if;

 insert into famo_private.live_pk_team_departures(pk_id,actor_id,primary_id,context_generation)
 values(p,departed_actor,q.broadcast_id,q.context_generation)
 on conflict do nothing;

 update famo_private.pk_shared_observers
 set state='RETIRING',retirement_id=gen_random_uuid(),team_valid_until=null
 where export_id=rt.export_id and actor_id=departed_actor and state<>'CLOSED';

 delete from famo_private.live_pk_reservations where pk_id=p and broadcast_id=q.broadcast_id;
 perform famo_private.live_pk_gathering_depart(p,departed_actor);

 if v_remaining<2 then
  update famo_private.live_pk_team_runtime set gathering=false,verified_at=null where pk_id=p;
  delete from famo_private.live_pk_reservations where pk_id=p;
 end if;

 return v_remaining>=2;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_gift_request(req uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;gid bigint;quantity int;unit int;
 s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;b famo_private.broadcasts;r famo_private.broadcasts;
 prior famo_private.gift_requests;g public.sent_gifts;receipt jsonb;receipts jsonb='[]';answer jsonb;scored bigint=0;
 v_sender_side text;v_recipient_side text;
begin
 if a is null or not famo_private.live_pk_enabled(a) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if req is null or jsonb_typeof(payload) is distinct from 'object'
 or payload-array['p_pk_id','p_broadcast_id','p_receiver_id','p_gift_id','p_quantity','p_message']<>'{}'::jsonb
 or length(coalesce(payload->>'p_message',''))>500
 or (payload ? 'p_quantity' and (jsonb_typeof(payload->'p_quantity')<>'number' or (payload->>'p_quantity')!~'^[0-9]{1,4}$')) then raise exception 'invalid_gift_request';end if;
 p=(payload->>'p_pk_id')::uuid;bid=(payload->>'p_broadcast_id')::uuid;recipient=(payload->>'p_receiver_id')::uuid;
 gid=(payload->>'p_gift_id')::bigint;quantity=coalesce((payload->>'p_quantity')::int,1);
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
  receipt=famo_private.settle_stage_gift(null,recipient,gid,payload->>'p_message',r.id,r.channel_id);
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

CREATE OR REPLACE FUNCTION famo_private.live_pk_1v1_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;quantity int;unit int;gid bigint;
 s famo_private.live_pk_sessions;b famo_private.broadcasts;r famo_private.broadcasts;side_name text;
 prior famo_private.gift_requests;receipt jsonb;answer jsonb;receipts jsonb='[]';g public.sent_gifts;accepted timestamptz;scored bigint=0;
begin
 -- Broadcast gifts from old clients share PK lock ordering BEFORE any wallet or
 -- broadcast lock. Voice Room and other gift operations remain untouched.
 if p_operation='broadcast' then perform pg_advisory_xact_lock(7220922,1);end if;
 if p_operation is distinct from 'live_pk' then return famo_private.pre_live_pk_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null or not famo_private.live_pk_enabled(a) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
 or p_payload-array['p_pk_id','p_broadcast_id','p_receiver_id','p_gift_id','p_quantity','p_message']<>'{}'::jsonb
 or length(coalesce(p_payload->>'p_message',''))>500
 or (p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$')) then raise exception 'invalid_gift_request';end if;
 p=(p_payload->>'p_pk_id')::uuid;bid=(p_payload->>'p_broadcast_id')::uuid;recipient=(p_payload->>'p_receiver_id')::uuid;gid=(p_payload->>'p_gift_id')::bigint;quantity=coalesce((p_payload->>'p_quantity')::int,1);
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
 receipt=famo_private.settle_stage_gift(null,recipient,gid,p_payload->>'p_message',r.id,r.channel_id);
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

CREATE OR REPLACE FUNCTION famo_private.pk_shared_team_allowed(e uuid, a uuid, include_hosts boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with export_session as materialized (
  select x.*,p.state as session_state,p.result as session_result,p.setup_until as session_setup_until,
   p.revision as session_revision,p.team_config_revision as session_config_revision,
   exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p.id and rt.gathering) as has_gathering
  from famo_private.pk_shared_exports x
  join famo_private.live_pk_sessions p on p.id=x.pk_id
  where x.id=e and x.expected_source_count=4 and x.state='OPEN' and p.mode='team2v2'
 ),
 sources as materialized (
  select s.*,b as broadcast,
   coalesce(famo_private.live_pk_enabled(s.host_id)
    and b.visibility in ('public','unlisted')
    and b.host_id=s.host_id
    and case
     when es.session_state='result' then
      b.state in('live','reconnecting') and b.observed_at>clock_timestamp()-interval '180 seconds'
     when es.session_state='battle' then
      b.state in('live','reconnecting')
      and (b.host_connected or b.disconnect_deadline>clock_timestamp())
      and (not b.host_away or b.away_started_at is null or b.away_started_at>clock_timestamp()-interval '45 seconds')
      and b.observed_at>clock_timestamp()-interval '120 seconds'
     else
      b.state='live' and b.host_connected and not b.host_away
      and b.observed_at>clock_timestamp()-interval '60 seconds'
    end
    and exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=s.host_id
      and m.role='host' and m.admitted and not m.media_suspended and m.identity=s.host_identity)
    and exists(select 1 from famo_private.broadcast_contexts c
      cross join lateral jsonb_array_elements(es.team_authority->'roster') r
      where c.actor_id=s.host_id and c.broadcast_id=b.id and c.phase='active'
      and r->>'hostId'=s.host_id::text and r->>'broadcastId'=b.id::text and r->>'identity'=s.host_identity
      and (r->>'contextGeneration')::bigint=c.generation)
    and not exists(select 1 from famo_private.broadcast_members g where g.broadcast_id=b.id and g.admitted and (g.role='guest' or g.seat is not null))
    and b.main_stage_user_id is null,false) as valid
  from famo_private.pk_shared_sources s
  join famo_private.broadcasts b on b.id=s.broadcast_id
  join export_session es on es.id=s.export_id
  where s.export_id=e
   and not exists(select 1 from famo_private.live_pk_team_departures d where d.pk_id=es.pk_id and d.actor_id=s.host_id)
 ), actors as materialized (
  select a as actor where a is not null
  union select host_id from sources where include_hosts
 )
 select coalesce(
  (include_hosts or a is not null)
  and exists(select 1 from export_session es
    where ((es.session_state in('media_pending','battle') and es.session_result is null) or (es.session_state='result' and es.session_result is not null and es.has_gathering))
    and (es.session_state in('battle','result') or es.session_setup_until>clock_timestamp())
    and es.roster_revision=es.session_revision
    and (es.team_authority->>'configRevision')::bigint=es.session_config_revision)
  and (select count(*) between 1 and 4 and count(distinct host_id)=count(*) and count(distinct broadcast_id)=count(*)
   and ((select session_state='result' and session_result is not null from export_session) or count(*)=4)
   and bool_and(valid) from sources)
  and not exists(select 1 from actors where not coalesce(famo_private.live_pk_enabled(actor),false))
  -- Self-access is required even for a viewer-only check.
  and not exists(select 1 from sources where not coalesce(famo_private.broadcast_allowed(host_id,broadcast),false))
  and not exists(select 1 from actors cross join sources where actor<>host_id
    and not coalesce(famo_private.broadcast_allowed(actor,broadcast),false)),false);
$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_advance(p uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s famo_private.live_pk_sessions;x record;y record;invalid boolean=false;authority_changed boolean=false;begin
 perform pg_advisory_xact_lock(7220922,1);
 -- Lock original authority rows before final validation, without mutating them.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=p) order by id for update;
 perform 1 from famo_private.broadcast_members where (broadcast_id,user_id) in(select broadcast_id,host_id from famo_private.live_pk_team_slots where pk_id=p) order by broadcast_id,user_id for update;
 perform 1 from famo_private.broadcast_contexts where actor_id in(select host_id from famo_private.live_pk_team_slots where pk_id=p) order by actor_id for update;
 select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
 if not found then return;end if;

 -- A gathering is an ongoing meeting; its lobby wait deadline is not a round deadline.
 update famo_private.live_pk_sessions z set setup_until=clock_timestamp()+interval '5 minutes'
 where z.id=p and z.unified_lobby and z.result is null
  and z.state in('assembling','assembled','setup') and z.setup_until<clock_timestamp()+interval '60 seconds'
  and exists(select 1 from famo_private.live_pk_gatherings g
   where g.current_pk=p and not g.closed
    and (select count(*) from famo_private.live_pk_gathering_members gm where gm.gathering_id=g.id and gm.present)>=2
    and not exists(select 1 from famo_private.live_pk_gathering_members gm
     left join famo_private.broadcasts b on b.id=gm.broadcast_id
     left join famo_private.broadcast_contexts c on c.actor_id=gm.actor_id and c.broadcast_id=gm.broadcast_id
     left join famo_private.broadcast_members m on m.broadcast_id=gm.broadcast_id and m.user_id=gm.actor_id
     where gm.gathering_id=g.id and gm.present and not coalesce(
      b.state='live' and b.visibility in ('public','unlisted') and b.host_id=gm.actor_id and b.host_connected and not b.host_away
      and b.observed_at>clock_timestamp()-interval '60 seconds'
      and c.phase='active' and m.role='host' and m.admitted and not m.media_suspended
      and famo_private.live_pk_enabled(gm.actor_id)
      and not exists(select 1 from famo_private.live_pk_gathering_members other
       join famo_private.broadcasts ob on ob.id=other.broadcast_id
       where other.gathering_id=g.id and other.present and not famo_private.broadcast_allowed(gm.actor_id,ob)),false)));

 select * into s from famo_private.live_pk_sessions where id=p;
 if s.result is not null then
  for x in select q.host_id from famo_private.live_pk_team_slots q
   join famo_private.broadcasts b on b.id=q.broadcast_id
   left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=q.broadcast_id
   left join famo_private.broadcast_members m on m.broadcast_id=q.broadcast_id and m.user_id=q.host_id
   where q.pk_id=p and q.status='accepted'
    and not exists(select 1 from famo_private.live_pk_team_departures d where d.pk_id=p and d.actor_id=q.host_id)
    and (b.state='ended' or c.phase is distinct from 'active' or coalesce(m.media_suspended,false) or not coalesce(m.admitted,false)
     or b.observed_at<clock_timestamp()-interval '180 seconds')
  loop
   perform famo_private.live_pk_team_depart_single(p,x.host_id,'participant_left');
  end loop;
  perform famo_private.live_pk_team_replay_tick(p);
  return;
 end if;

 -- A definitive departure during preparation removes one slot.
 if s.unified_lobby and s.state='media_pending' then
  for x in select q.broadcast_id from famo_private.live_pk_team_slots q
   join famo_private.broadcasts b on b.id=q.broadcast_id
   where q.pk_id=p and q.status='accepted' and (b.state='ended' or not exists(
    select 1 from famo_private.broadcast_contexts c join famo_private.broadcast_members m
     on m.broadcast_id=c.broadcast_id and m.user_id=c.actor_id
    where c.actor_id=q.host_id and c.broadcast_id=q.broadcast_id and c.phase='active'
     and m.role='host' and m.admitted and not m.media_suspended))
  loop perform famo_private.live_pk_lobby_vacate(p,x.broadcast_id);end loop;
  select * into s from famo_private.live_pk_sessions where id=p;
  if s.state<>'media_pending' or s.result is not null then return;end if;
 end if;
 if s.state='media_pending' and exists(select 1 from famo_private.live_pk_team_runtime rt
   join famo_private.live_pk_media_preparations i on i.pk_id=rt.pk_id and i.export_id=rt.export_id
   where rt.pk_id=p and i.state<>'PREPARED') then
  return;
 end if;
 if s.state='media_pending' and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=p) then
  if s.setup_until<=clock_timestamp() or not exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p
    and famo_private.pk_shared_team_allowed(rt.export_id,null,true)) then
   perform famo_private.live_pk_team_cancel(p,'media_unavailable');
  end if;return;
 end if;

 if s.state='battle' then
  for x in select q.host_id from famo_private.live_pk_team_slots q
   join famo_private.broadcasts b on b.id=q.broadcast_id
   left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=q.broadcast_id
   left join famo_private.broadcast_members m on m.broadcast_id=q.broadcast_id and m.user_id=q.host_id
   where q.pk_id=p and q.status='accepted'
    and not exists(select 1 from famo_private.live_pk_team_departures d where d.pk_id=p and d.actor_id=q.host_id)
    and (b.state='ended' or c.phase is distinct from 'active' or coalesce(m.media_suspended,false) or not coalesce(m.admitted,false)
     or (not b.host_connected and (b.disconnect_deadline is null or b.disconnect_deadline<=clock_timestamp()))
     or b.observed_at<clock_timestamp()-interval '120 seconds')
  loop
   perform famo_private.live_pk_team_depart_single(p,x.host_id,'participant_left');
  end loop;
  select * into s from famo_private.live_pk_sessions where id=p;
  if s.state<>'battle' or s.result is not null then return;end if;

  if not exists(select 1 from famo_private.live_pk_team_runtime r where r.pk_id=p and r.room_state='READY'
    and famo_private.pk_shared_team_allowed(r.export_id,null,true)) then
   perform famo_private.live_pk_team_cancel(p,'media_unavailable');return;
  end if;
  if s.ends_at<=clock_timestamp() then
   update famo_private.live_pk_sessions set result=(select famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'result','duration_complete') from famo_private.live_pk_team_battles b where b.pk_id=p),
    state='result',closed_at=clock_timestamp() where id=p;
   -- Scoring is final; transport continues under its original authority checks.
   update famo_private.live_pk_team_runtime set gathering=true where pk_id=p and room_state='READY';
  end if;return;
 end if;

 if s.setup_until<=clock_timestamp() or not famo_private.live_pk_team_enabled(s.invited_by) then perform famo_private.live_pk_team_cancel(p,'setup_expired');return;end if;
 for x in select q.*,b.state,b.visibility,m.identity current_identity,c.generation current_generation from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id
 left join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=q.host_id
 left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=b.id and c.phase='active' where q.pk_id=p and q.status='accepted' loop
  if x.state='ended' or x.visibility not in ('public','unlisted') or not famo_private.live_pk_team_enabled(x.host_id) or not coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=x.host_id),false) then
   if s.unified_lobby and s.state in('assembling','assembled','team_countdown') then perform famo_private.live_pk_lobby_vacate(p,x.broadcast_id);
   else perform famo_private.live_pk_team_cancel(p,'participant_unavailable');end if;return;
  end if;
  for y in select broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
   if not coalesce(famo_private.broadcast_allowed(x.host_id,(select b from famo_private.broadcasts b where id=y.broadcast_id)),false) then perform famo_private.live_pk_team_cancel(p,'access_revoked');return;end if;
  end loop;
  if not exists(select 1 from famo_private.live_pk_reservations where pk_id=p and broadcast_id=x.broadcast_id) then perform famo_private.live_pk_team_cancel(p,'reservation_lost');return;end if;
  if not coalesce(famo_private.live_pk_team_eligible(x.host_id,x.broadcast_id),false) or x.host_identity is distinct from x.current_identity or x.context_generation is distinct from x.current_generation
   or x.host_sid is null or s.state in('team_countdown','media_pending') and x.ready_contract is null then
   invalid=true;authority_changed=true;
   update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null,waiting_reason='host_waiting' where pk_id=p and slot=x.slot and (ready_contract is not null or ready_at is not null or waiting_reason is distinct from 'host_waiting');
  elsif x.source_observed_at is null or x.source_observed_at<clock_timestamp()-interval '5 seconds' then
   invalid=true;
   update famo_private.live_pk_team_slots set waiting_reason='host_waiting' where pk_id=p and slot=x.slot and waiting_reason is distinct from 'host_waiting';
  end if;
 end loop;
 update famo_private.live_pk_team_slots set status='expired' where pk_id=p and status='pending' and expires_at<=clock_timestamp();
 if found then perform famo_private.live_pk_team_revise(p);end if;
 if s.state in('team_countdown','media_pending') and invalid then
  if authority_changed then
  update famo_private.live_pk_sessions set state='assembled',team_countdown_id=null,team_countdown_until=null,revision=revision+1 where id=p;
  update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null where pk_id=p;
  else
   if s.state='team_countdown' then
    return;
   end if;
   if s.state='media_pending' then
    update famo_private.live_pk_team_slots set ready_contract=jsonb_set(ready_contract,'{revision}',to_jsonb(s.revision))
    where pk_id=p and status='accepted' and ready_contract is not null
     and (ready_contract->>'revision')::bigint=s.revision-1
     and (ready_contract->>'configRevision')::bigint=s.team_config_revision
     and ready_contract->>'hostSid'=host_sid
     and ready_contract->>'identity'=host_identity
     and (ready_contract->>'contextGeneration')::bigint=context_generation;
   end if;
   update famo_private.live_pk_sessions set state='assembled',team_countdown_id=null,team_countdown_until=null where id=p;
  end if;
 elsif s.state='assembled' and not invalid and
  (select count(*)=4 and bool_and(ready_contract is not null and waiting_reason is null
   and (ready_contract->>'revision')::bigint=s.revision and (ready_contract->>'configRevision')::bigint=s.team_config_revision
   and ready_contract->>'hostSid'=host_sid and ready_contract->>'identity'=host_identity
   and (ready_contract->>'contextGeneration')::bigint=context_generation)
   from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
  update famo_private.live_pk_sessions set state='media_pending',team_countdown_id=gen_random_uuid(),team_countdown_until=clock_timestamp(),revision=revision+1 where id=p;
 elsif s.state='team_countdown' and s.team_countdown_until<=clock_timestamp() then
  if (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4 and bool_and(ready_contract is not null) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='media_pending',revision=revision+1 where id=p;
  end if;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_expire()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid;n int=0;g record;begin
 if not pg_try_advisory_xact_lock(7220922,1) then return 0;end if;
 delete from famo_private.live_pk_queue where expires_at<=clock_timestamp();
 for p in select id from famo_private.live_pk_sessions where result is null order by created_at limit 100 loop
  perform famo_private.live_pk_advance(p);
  n=n+1;
 end loop;
 -- Keep completed gathering sessions clean if a host disconnected while resting.
 for p in select rt.pk_id from famo_private.live_pk_team_runtime rt
   join famo_private.live_pk_sessions s on s.id=rt.pk_id
   where rt.gathering and s.result is not null
   order by coalesce(rt.last_attempt_at, rt.created_at) limit 50 loop
  perform famo_private.live_pk_team_advance(p);
 end loop;
 for g in select z.current_pk,m.actor_id,s.mode from famo_private.live_pk_gatherings z
  join famo_private.live_pk_gathering_members m on m.gathering_id=z.id
  join famo_private.broadcasts b on b.id=m.broadcast_id
  left join famo_private.live_pk_sessions s on s.id=z.current_pk
  where not z.closed and m.present and b.state='ended' and b.ended_at is not null
   and not b.host_connected order by z.id,m.joined_order limit 100
 loop
  if g.mode='team2v2' and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=g.current_pk) then
   perform famo_private.live_pk_team_depart_single(g.current_pk,g.actor_id,'participant_left');
  else
   perform famo_private.live_pk_gathering_depart(g.current_pk,g.actor_id);
  end if;
 end loop;
 return n;
end$function$;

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

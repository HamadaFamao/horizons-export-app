-- Stage C: sealed competitive projection. No activation command, state-constraint
-- widening, financial settlement replacement, grants or media changes.
begin;
set local lock_timeout='5s';

create table famo_private.live_pk_team_battles(
 pk_id uuid primary key references famo_private.live_pk_sessions(id),
 battle_id uuid not null unique, battle_revision bigint not null check(battle_revision>0),
 roster_revision bigint not null check(roster_revision>0), config_revision bigint not null check(config_revision>0),
 roster jsonb not null check(jsonb_typeof(roster)='array' and jsonb_array_length(roster)=4),
 starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at),
 state text not null check(state in('active','result','cancelled')),result jsonb,
 check((state='active')=(result is null)),unique(pk_id,battle_id)
);
create table famo_private.live_pk_team_gifts(
 sent_gift_id bigint primary key references public.sent_gifts(id),
 pk_id uuid not null,battle_id uuid not null,
 recipient_id uuid not null references public.profiles(id),broadcast_id uuid not null references famo_private.broadcasts(id),
 slot text not null check(slot in('A1','A2','B1','B2')),side text not null check(side in('A','B')),
 sender_id uuid not null references public.profiles(id),coins_spent bigint not null check(coins_spent>=0),
 accepted_at timestamptz not null,
 foreign key(pk_id,battle_id) references famo_private.live_pk_team_battles(pk_id,battle_id)
);
create index live_pk_team_gifts_supporters on famo_private.live_pk_team_gifts(pk_id,side,recipient_id,sender_id);
alter table famo_private.live_pk_team_battles enable row level security;
alter table famo_private.live_pk_team_gifts enable row level security;
revoke all on famo_private.live_pk_team_battles,famo_private.live_pk_team_gifts from public,anon,authenticated,service_role;

-- Canonical competitive identity excludes all transport/session SID fields.
create function famo_private.live_pk_team_competitive_roster(p uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('slot',q.slot,'side',left(q.slot,1),
 'actor_id',q.host_id,'broadcast_id',q.broadcast_id) order by q.slot),'[]'::jsonb)
 from famo_private.live_pk_team_slots q where q.pk_id=p and q.status='accepted';
$$;
create function famo_private.live_pk_team_battle_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;begin
 if tg_op='DELETE' then raise exception 'pk_battle_immutable';end if;
 if tg_op='UPDATE' then
  if old.state<>'active' or new.state not in('result','cancelled') or new.result is null
  or (to_jsonb(new)-array['state','result'])<>(to_jsonb(old)-array['state','result']) then raise exception 'pk_battle_immutable';end if;
  return new;
 end if;
 perform pg_advisory_xact_lock(7220922,1);
 select * into s from famo_private.live_pk_sessions where id=new.pk_id for update;
 -- Currently unreachable for Team: existing live_pk_mode_state still disallows
 -- battle. Future media-approved activation must supply this authority atomically.
 if s.id is null or s.mode<>'team2v2' or s.state<>'battle' or s.result is not null
 or new.state<>'active' or new.result is not null
 or new.roster_revision<>s.revision or new.config_revision<>s.team_config_revision
 or new.starts_at is distinct from s.starts_at or new.ends_at is distinct from s.ends_at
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
end$$;
create trigger live_pk_team_battle_guard before insert or update or delete on famo_private.live_pk_team_battles
for each row execute function famo_private.live_pk_team_battle_guard();
create function famo_private.live_pk_team_gift_immutable() returns trigger
language plpgsql set search_path='' as $$begin raise exception 'pk_gift_immutable';end$$;
create trigger live_pk_team_gift_immutable before update or delete on famo_private.live_pk_team_gifts
for each row execute function famo_private.live_pk_team_gift_immutable();

-- One acceptance timestamp inside the financial transaction, after acquiring
-- the same session lock used by terminalization. Missing authority means no score.
create function famo_private.live_pk_team_record_gift(gift bigint) returns void
language plpgsql security definer set search_path='' as $$
declare g public.sent_gifts;s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;
 p uuid;q famo_private.live_pk_team_slots;t timestamptz;begin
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
 select * into c from famo_private.live_pk_team_battles where pk_id=p for update;
 t=clock_timestamp();
 if c.pk_id is null or c.state<>'active' or s.state<>'battle' or s.result is not null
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
 insert into famo_private.live_pk_team_gifts(sent_gift_id,pk_id,battle_id,recipient_id,broadcast_id,slot,side,sender_id,coins_spent,accepted_at)
 values(g.id,p,c.battle_id,g.recipient_id,g.broadcast_id,q.slot,left(q.slot,1),g.sender_id,g.coins_spent,t)
 on conflict(sent_gift_id) do nothing;
end$$;

create function famo_private.live_pk_team_score_snapshot(p uuid,battle uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pk_id',c.pk_id,'battle_id',c.battle_id,'battle_revision',c.battle_revision,
 'roster_revision',c.roster_revision,'config_revision',c.config_revision,'starts_at',c.starts_at,'ends_at',c.ends_at,
 'team_a',coalesce((select sum(g.coins_spent) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.side='A'),0),
 'team_b',coalesce((select sum(g.coins_spent) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.side='B'),0),
 'hosts',(select jsonb_agg(x||jsonb_build_object('contribution',coalesce((select sum(g.coins_spent) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.recipient_id=(x->>'actor_id')::uuid),0),
 'supporters',coalesce((select jsonb_agg(to_jsonb(v) order by v.contribution desc,v.sender_id) from (select sender_id,sum(coins_spent) contribution from famo_private.live_pk_team_gifts where pk_id=p and recipient_id=(x->>'actor_id')::uuid group by sender_id)v),'[]'::jsonb)) order by x->>'slot') from jsonb_array_elements(c.roster)x),
 'team_supporters',coalesce((select jsonb_agg(to_jsonb(v) order by v.side,v.contribution desc,v.sender_id) from (select side,sender_id,sum(coins_spent) contribution from famo_private.live_pk_team_gifts where pk_id=p group by side,sender_id)v),'[]'::jsonb),
 'recent_gifts',coalesce((select jsonb_agg(to_jsonb(v) order by v.accepted_at desc,v.sent_gift_id desc) from (select g.*,f.gift_id from famo_private.live_pk_team_gifts g join public.sent_gifts f on f.id=g.sent_gift_id where g.pk_id=p order by g.accepted_at desc,g.sent_gift_id desc limit 10)v),'[]'::jsonb))
 from famo_private.live_pk_team_battles c where c.pk_id=p and c.battle_id=battle;
$$;
create function famo_private.live_pk_team_score_finish(p uuid,battle uuid,revision bigint,outcome text,why text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_private.live_pk_team_battles;s famo_private.live_pk_sessions;r jsonb;begin
 perform pg_advisory_xact_lock(7220922,1);
 select * into s from famo_private.live_pk_sessions where id=p for update;
 select * into c from famo_private.live_pk_team_battles where pk_id=p for update;
 if c.pk_id is null or c.battle_id<>battle or c.battle_revision<>revision then raise exception 'pk_battle_changed';end if;
 if c.result is not null then return c.result;end if;
 if outcome='result' and (s.mode<>'team2v2' or s.state<>'battle' or s.result is not null
 or c.config_revision<>s.team_config_revision or c.roster is distinct from famo_private.live_pk_team_competitive_roster(p)) then raise exception 'pk_battle_changed';end if;
 if outcome not in('result','cancelled') or (outcome='result' and clock_timestamp()<c.ends_at) then raise exception 'pk_not_finished';end if;
 r=famo_private.live_pk_team_score_snapshot(p,battle);
 r=r||jsonb_build_object('outcome',outcome,'reason',why,'finished_at',clock_timestamp(),
 'winner',case when outcome='cancelled' then null when (r->>'team_a')::bigint=(r->>'team_b')::bigint then 'tie' when (r->>'team_a')::bigint>(r->>'team_b')::bigint then 'A' else 'B' end);
 update famo_private.live_pk_team_battles set state=outcome,result=r where pk_id=p;
 return r;
end$$;

-- The original 1v1 body is retained; explicit mode dispatch is the only change.
create or replace function famo_private.live_pk_record_broadcast_gift() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate uuid;s famo_private.live_pk_sessions;side_name text;accepted timestamptz;
begin
 if new.broadcast_id is null or new.coins_spent<0
 or not coalesce((select enabled from famo_private.live_pk_config where singleton),false) then return new;end if;
 select q.pk_id,q.side into candidate,side_name
 from famo_private.live_pk_sides q join famo_private.live_pk_reservations r on r.pk_id=q.pk_id and r.broadcast_id=q.broadcast_id
 join famo_private.live_pk_sessions m on m.id=q.pk_id and m.mode='1v1'
 where q.broadcast_id=new.broadcast_id and q.host_id=new.recipient_id;
 if candidate is null then perform famo_private.live_pk_team_record_gift(new.id);return new;end if;
 select * into s from famo_private.live_pk_sessions where id=candidate for update;
 accepted=clock_timestamp();
 if s.state in('countdown','battle') and s.result is null and accepted>=s.starts_at and accepted<s.ends_at then
 insert into famo_private.live_pk_gifts(pk_id,sent_gift_id,side,sender_id,coins_spent,accepted_at)
 values(candidate,new.id,side_name,new.sender_id,new.coins_spent,accepted)
 on conflict(pk_id,sent_gift_id) do nothing;
 end if;
 return new;
end$$;

-- New private helpers are sealed even when default privileges grant EXECUTE.
revoke all on function famo_private.live_pk_team_competitive_roster(uuid),famo_private.live_pk_team_battle_guard(),
 famo_private.live_pk_team_gift_immutable(),famo_private.live_pk_team_record_gift(bigint),
 famo_private.live_pk_team_score_snapshot(uuid,uuid),famo_private.live_pk_team_score_finish(uuid,uuid,bigint,text,text)
 from public,anon,authenticated,service_role;
create function famo_private.live_pk_team_gift_request(req uuid,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;gid bigint;quantity int;unit int;
 s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;b famo_private.broadcasts;r famo_private.broadcasts;
 prior famo_private.gift_requests;g public.sent_gifts;receipt jsonb;receipts jsonb='[]';answer jsonb;scored bigint=0;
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
 select * into c from famo_private.live_pk_team_battles where pk_id=p for update;
 if s.id is null or s.mode<>'team2v2' or s.state<>'battle' or s.result is not null
 or c.pk_id is null or c.state<>'active' or not(clock_timestamp()>=c.starts_at and clock_timestamp()<c.ends_at)
 or c.config_revision<>s.team_config_revision or c.roster is distinct from famo_private.live_pk_team_competitive_roster(p)
 or exists(select 1 from famo_private.live_pk_team_slots x cross join famo_private.live_pk_team_slots y
 join famo_private.broadcasts z on z.id=y.broadcast_id
 where x.pk_id=p and y.pk_id=p and not coalesce(famo_private.broadcast_allowed(x.host_id,z),false))
 or (select count(*)<>4 or not bool_and(famo_private.live_pk_eligible(a,x,false) and famo_private.live_pk_team_enabled(q.host_id)
 and x.host_id=q.host_id and exists(select 1 from famo_private.live_pk_reservations z where z.pk_id=p and z.broadcast_id=x.id))
 from famo_private.live_pk_team_slots q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and q.status='accepted')
 then raise exception 'pk_scoring_closed' using errcode='42501';end if;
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
  scored=scored+coalesce((select coins_spent from famo_private.live_pk_team_gifts where pk_id=p and battle_id=c.battle_id and sent_gift_id=g.id),0);
  receipts=receipts||jsonb_build_array(receipt);
 end loop;
 answer=receipt||jsonb_build_object('pk_id',p,'battle_id',c.battle_id,'side',(select left(slot,1) from famo_private.live_pk_team_slots where pk_id=p and host_id=recipient),
 'recipient_id',recipient,'broadcast_id',r.id,'quantity',quantity,'score_applied',scored,'receipts',receipts);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,req,'live_pk',payload,answer);
 return jsonb_build_object('result',answer,'replayed',false);
end$$;
revoke all on function famo_private.live_pk_team_gift_request(uuid,jsonb) from public,anon,authenticated,service_role;

create function famo_private.live_pk_1v1_gift_request(p_request_id uuid,p_operation text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 -- The shared per-settlement trigger is the sole score writer. Its timestamp
 -- (not a later receipt timestamp) decides whether this unit made the cutoff.
 scored=scored+coalesce((select coins_spent from famo_private.live_pk_gifts where pk_id=p and sent_gift_id=g.id),0);
 receipts=receipts||jsonb_build_array(receipt);
 end loop;
 answer=receipt||jsonb_build_object('pk_id',p,'side',side_name,'recipient_id',recipient,'broadcast_id',r.id,'quantity',quantity,'score_applied',scored,'receipts',receipts);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,answer);
 return jsonb_build_object('result',answer,'replayed',false);
end$$;


revoke all on function famo_private.live_pk_1v1_gift_request(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- The unchanged former public ingress body is copied below as a sealed helper.
-- CREATE OR REPLACE on the public signature retains its existing ACL exactly.
create or replace function public.send_gift_request(p_request_id uuid,p_operation text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$begin
 if p_operation='live_pk' and exists(select 1 from famo_private.live_pk_sessions
 where id=(p_payload->>'p_pk_id')::uuid and mode='team2v2') then
  return famo_private.live_pk_team_gift_request(p_request_id,p_payload);
 end if;
 return famo_private.live_pk_1v1_gift_request(p_request_id,p_operation,p_payload);
end$$;

create function famo_private.live_pk_team_score_cancel() returns trigger
language plpgsql security definer set search_path='' as $$
declare c famo_private.live_pk_team_battles;begin
 if new.mode='team2v2' and new.state='cancelled' then
  select * into c from famo_private.live_pk_team_battles where pk_id=new.id and state='active';
  if found then perform famo_private.live_pk_team_score_finish(new.id,c.battle_id,c.battle_revision,'cancelled',new.reason);end if;
 end if;
 return new;
end$$;
revoke all on function famo_private.live_pk_team_score_cancel() from public,anon,authenticated,service_role;
create trigger live_pk_team_score_cancel after update of state on famo_private.live_pk_sessions
for each row execute function famo_private.live_pk_team_score_cancel();
commit;

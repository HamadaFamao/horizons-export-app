-- Shared-media control primitives only. No Team battle/assembly/economy entrypoint.
-- An export name is never reused, even after closure. Tombstones are permanent.
begin;
set local lock_timeout='5s';
create table famo_private.pk_shared_exports(
 id uuid primary key default gen_random_uuid(),pk_id uuid not null unique,
 roster_revision bigint not null check(roster_revision>0),generation bigint generated always as identity unique,
 room_name text not null unique,state text not null default 'OPEN' check(state in('OPEN','CLOSING','CLOSED')),
 created_at timestamptz not null default clock_timestamp(),closed_at timestamptz
);
create unique index pk_shared_one_qa on famo_private.pk_shared_exports((true)) where state<>'CLOSED';
create table famo_private.pk_shared_sources(
 export_id uuid references famo_private.pk_shared_exports(id),slot smallint check(slot between 1 and 4),
 broadcast_id uuid not null references famo_private.broadcasts(id),host_id uuid not null references public.profiles(id),
 source_epoch bigint not null default 1,host_identity text not null,host_sid text,publications jsonb not null default '[]',
 state text not null default 'EMPTY' check(state in('EMPTY','READY','BUSY','QUARANTINED','RETIRED')),
 operation_id uuid,primary key(export_id,slot),unique(export_id,broadcast_id),unique(export_id,host_id)
);
create table famo_private.pk_shared_operations(
 id uuid primary key,export_id uuid not null,slot smallint not null,
 chain jsonb not null,kind text not null check(kind in('FORWARD','REMOVE')),
 state text not null check(state in('RESERVED','DISPATCHED','UNKNOWN','SUCCEEDED','ABORTED','RETIRED')),
 dispatch_key uuid not null default gen_random_uuid(),result jsonb,
 created_at timestamptz not null default clock_timestamp(),dispatched_at timestamptz,finished_at timestamptz,
 foreign key(export_id,slot) references famo_private.pk_shared_sources(export_id,slot)
);
create unique index pk_shared_pending_slot on famo_private.pk_shared_operations(export_id,slot) where state in('RESERVED','DISPATCHED','UNKNOWN');
create table famo_private.pk_shared_observers(
 id uuid primary key default gen_random_uuid(),export_id uuid not null references famo_private.pk_shared_exports(id),
 actor_id uuid not null references public.profiles(id),context_generation bigint not null,
 role text not null check(role in('HOST','VIEWER')),identity text not null unique,
 state text not null check(state in('RESERVED','ACTIVE','RETIRING','CLOSED')),
 retirement_id uuid,created_at timestamptz not null default clock_timestamp(),closed_at timestamptz
);
create unique index pk_shared_one_actor on famo_private.pk_shared_observers(export_id,actor_id) where state<>'CLOSED';
do $$declare t text;begin foreach t in array array['pk_shared_exports','pk_shared_sources','pk_shared_operations','pk_shared_observers'] loop
 execute format('alter table famo_private.%I enable row level security',t);
 execute format('revoke all on famo_private.%I from public,anon,authenticated,service_role',t);
end loop;end$$;

create function famo_private.pk_shared_allowed(a uuid,e uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(famo_private.broadcast_qa_allowed(a) and exists(select 1 from famo_private.pk_shared_exports where id=e and state='OPEN')
 and (select count(*)=4 and bool_and(coalesce(b.qa_test and b.visibility='public' and b.state='live' and b.host_connected and not b.host_away
 and b.observed_at>clock_timestamp()-interval '30 seconds' and b.host_id=s.host_id
 and famo_private.broadcast_allowed(a,b) and famo_private.broadcast_allowed(s.host_id,b)
 and famo_private.broadcast_qa_allowed(s.host_id)
 and exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=s.host_id and m.role='host' and m.admitted and not m.media_suspended and m.identity=s.host_identity)
 and not exists(select 1 from famo_private.broadcast_members g where g.broadcast_id=b.id and g.admitted and g.role='guest'),false))
 from famo_private.pk_shared_sources s join famo_private.broadcasts b on b.id=s.broadcast_id where s.export_id=e),false);
$$;
revoke all on function famo_private.pk_shared_allowed(uuid,uuid) from public,anon,authenticated,service_role;

-- Only trusted backend can call this gateway. No actor-supplied ownership registry.
-- register is an internal control-plane roster registration, not a Team invitation.
create function public.pk_shared_control(p_action text,p_body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e famo_private.pk_shared_exports;s famo_private.pk_shared_sources;o famo_private.pk_shared_operations;
 l famo_private.pk_shared_observers;c famo_private.broadcast_contexts;b famo_private.broadcasts;m famo_private.broadcast_members;
 eid uuid=(p_body->>'exportId')::uuid;actor uuid=(p_body->>'actorId')::uuid; op uuid=(p_body->>'operationId')::uuid;
 item jsonb;chain jsonb;slots int=0;role_name text;room text;
begin
 -- Global QA serialization bounds admission and the single open export; no Live locks are mutated.
 perform pg_advisory_xact_lock(7270927,1);
 if p_action='register' then
  if jsonb_array_length(p_body->'broadcasts')<>4 or (p_body->>'rosterRevision')::bigint<1 or (p_body->>'pkId')::uuid is null then raise exception 'shared_invalid';end if;
  if exists(select 1 from famo_private.live_pk_sessions where id=(p_body->>'pkId')::uuid) then raise exception 'shared_existing_1v1';end if;
  eid=gen_random_uuid();room='famo-team-export-'||eid::text;
  insert into famo_private.pk_shared_exports(id,pk_id,roster_revision,room_name) values(eid,(p_body->>'pkId')::uuid,(p_body->>'rosterRevision')::bigint,room) returning * into e;
  for item in select value from jsonb_array_elements(p_body->'broadcasts') loop
   slots=slots+1;select * into b from famo_private.broadcasts where id=(item#>>'{}')::uuid;
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=b.host_id and role='host' and admitted;
   if b.id is null or m.identity is null then raise exception 'shared_source_unavailable';end if;
   insert into famo_private.pk_shared_sources(export_id,slot,broadcast_id,host_id,host_identity) values(eid,slots,b.id,b.host_id,m.identity);
  end loop;
  if exists(select 1 from famo_private.pk_shared_sources where export_id=eid and not famo_private.pk_shared_allowed(host_id,eid)) then raise exception 'shared_access_denied';end if;
  return to_jsonb(e);
 end if;
 select * into e from famo_private.pk_shared_exports where id=eid for update;
 if not found or e.pk_id is distinct from (p_body->>'pkId')::uuid or e.generation is distinct from (p_body->>'generation')::bigint or e.roster_revision is distinct from (p_body->>'rosterRevision')::bigint then raise exception 'shared_stale_export';end if;
 if p_action='snapshot' then return to_jsonb(e)||jsonb_build_object('sources',(select jsonb_agg(to_jsonb(x) order by slot) from famo_private.pk_shared_sources x where export_id=e.id),'observers',coalesce((select jsonb_agg(to_jsonb(x)) from famo_private.pk_shared_observers x where export_id=e.id and state<>'CLOSED'),'[]'));end if;
 if p_action='closing' then
  if exists(select 1 from famo_private.pk_shared_operations where export_id=e.id and kind='FORWARD' and state in('DISPATCHED','UNKNOWN')) then raise exception 'shared_forward_outcome_unknown';end if;
  update famo_private.pk_shared_exports set state='CLOSING' where id=e.id and state='OPEN';return '{}';end if;
 if p_action='closed' then
  if e.state<>'CLOSING' or p_body->>'confirmedRoom' is distinct from e.room_name or p_body->>'terminal' is distinct from 'delete_ack' then raise exception 'shared_cleanup_unverified';end if;
  if exists(select 1 from famo_private.pk_shared_operations where export_id=e.id and kind='FORWARD' and state in('DISPATCHED','UNKNOWN')) then raise exception 'shared_forward_outcome_unknown';end if;
  -- Exact export deletion retires resources, but does NOT claim an unknown request succeeded.
  -- Keep immutable operation/room tombstones; never reuse any retired identity/room.
  update famo_private.pk_shared_operations set state='RETIRED',finished_at=clock_timestamp(),result=jsonb_build_object('retiredBy','export_deleted','originalOutcome',state) where export_id=e.id and state in('RESERVED','DISPATCHED','UNKNOWN');
  update famo_private.pk_shared_sources set state='RETIRED',operation_id=null where export_id=e.id;
  update famo_private.pk_shared_observers set state='CLOSED',closed_at=clock_timestamp() where export_id=e.id and state<>'CLOSED';
  update famo_private.pk_shared_exports set state='CLOSED',closed_at=clock_timestamp() where id=e.id;return '{}';
 end if;
 if p_action in('reserve','activate','retire_observer','observer_closed') then
  if p_action='reserve' then
   if not famo_private.pk_shared_allowed(actor,e.id) then raise exception 'shared_access_denied';end if;
   select * into c from famo_private.broadcast_contexts where actor_id=actor;
   select * into m from famo_private.broadcast_members where broadcast_id=c.broadcast_id and user_id=actor and admitted;
   if c.actor_id is null or m.user_id is null or c.phase is distinct from 'active' or c.generation is distinct from (p_body->>'contextGeneration')::bigint or m.role not in('host','viewer') or m.media_suspended or not exists(select 1 from famo_private.pk_shared_sources where export_id=e.id and broadcast_id=c.broadcast_id) then raise exception 'shared_context_invalid';end if;
   role_name=case when exists(select 1 from famo_private.pk_shared_sources where export_id=e.id and host_id=actor) then 'HOST' else 'VIEWER' end;
   if (role_name='HOST') is distinct from (m.role='host') then raise exception 'shared_context_invalid';end if;
   select * into l from famo_private.pk_shared_observers where export_id=e.id and actor_id=actor and state<>'CLOSED';
   if found then if l.context_generation<>c.generation or l.state='RETIRING' then raise exception 'shared_retirement_pending';end if;return to_jsonb(l);end if;
   if (select count(*) from famo_private.pk_shared_observers where export_id=e.id and state<>'CLOSED')>=6 or (role_name='HOST' and (select count(*) from famo_private.pk_shared_observers where export_id=e.id and role='HOST' and state<>'CLOSED')>=4) or (role_name='VIEWER' and (select count(*) from famo_private.pk_shared_observers where export_id=e.id and role='VIEWER' and state<>'CLOSED')>=2) then raise exception 'shared_capacity';end if;
   insert into famo_private.pk_shared_observers(export_id,actor_id,context_generation,role,identity,state) values(e.id,actor,c.generation,role_name,'team-observer-'||gen_random_uuid()::text,'RESERVED') returning * into l;return to_jsonb(l);
  end if;
  select * into l from famo_private.pk_shared_observers where id=(p_body->>'leaseId')::uuid and export_id=e.id and actor_id=actor for update;
  if not found then raise exception 'shared_stale_lease';end if;
  if p_action='activate' then
   if l.state not in('RESERVED','ACTIVE') or not famo_private.pk_shared_allowed(actor,e.id) or not exists(select 1 from famo_private.broadcast_contexts where actor_id=actor and generation=l.context_generation and phase='active') then raise exception 'shared_access_denied';end if;
   update famo_private.pk_shared_observers set state='ACTIVE' where id=l.id;
  elsif p_action='retire_observer' then
   if op is null then raise exception 'shared_invalid';end if;
   if l.state='RETIRING' and l.retirement_id<>op then raise exception 'shared_stale_operation';end if;
   update famo_private.pk_shared_observers set state='RETIRING',retirement_id=op where id=l.id and state<>'CLOSED';
  else
   if l.state<>'RETIRING' or l.retirement_id is distinct from op or p_body->>'terminal' is distinct from 'remove_ack' then raise exception 'shared_cleanup_unverified';end if;
   update famo_private.pk_shared_observers set state='CLOSED',closed_at=clock_timestamp() where id=l.id;
  end if;return to_jsonb(l);
 end if;
 select * into s from famo_private.pk_shared_sources where export_id=e.id and slot=(p_body->>'slot')::smallint for update;
 if not found then raise exception 'shared_invalid_slot';end if;
 if p_action='authorize_source' then
  if s.state not in('EMPTY','READY') or s.operation_id is not null or not famo_private.pk_shared_allowed(s.host_id,e.id) then raise exception 'shared_source_unavailable';end if;
  return to_jsonb(s)||jsonb_build_object('room',e.room_name,'sourceRoom','famo-live-'||s.broadcast_id::text);
 end if;
 if p_action='prepare' then
  if op is null or p_body->>'kind' not in('FORWARD','REMOVE') then raise exception 'shared_invalid';end if;
  chain=jsonb_build_object('pkId',e.pk_id,'rosterRevision',e.roster_revision,'exportId',e.id,'generation',e.generation,'room',e.room_name,'slot',s.slot,'epoch',(p_body->>'epoch')::bigint,'broadcastId',s.broadcast_id,'hostId',s.host_id,'identity',s.host_identity,'hostSid',p_body->>'hostSid','publications',p_body->'publications');
  if chain is distinct from p_body->'chain' then raise exception 'shared_chain_mismatch';end if;
  select * into o from famo_private.pk_shared_operations where id=op;
  if found then if o.chain<>chain or o.kind<>p_body->>'kind' then raise exception 'shared_operation_conflict';end if;return to_jsonb(o);end if;
  if e.state<>'OPEN' or s.source_epoch is distinct from (p_body->>'epoch')::bigint or s.operation_id is not null or s.state in('BUSY','QUARANTINED','RETIRED') then raise exception 'shared_source_fenced';end if;
  if p_body->>'kind'='FORWARD' then
   if s.state<>'EMPTY' or not famo_private.pk_shared_allowed(s.host_id,e.id) or nullif(p_body->>'hostSid','') is null or jsonb_typeof(p_body->'publications') is distinct from 'array' then raise exception 'shared_source_unavailable';end if;
  elsif s.state<>'READY' or s.host_sid is distinct from p_body->>'hostSid' or s.publications is distinct from p_body->'publications' then raise exception 'shared_source_changed';end if;
  insert into famo_private.pk_shared_operations(id,export_id,slot,chain,kind,state) values(op,e.id,s.slot,chain,p_body->>'kind','RESERVED') returning * into o;
  update famo_private.pk_shared_sources set state='BUSY',operation_id=op where export_id=e.id and slot=s.slot;return to_jsonb(o);
 end if;
 select * into o from famo_private.pk_shared_operations where id=op and export_id=e.id and slot=s.slot for update;
 if not found or o.chain is distinct from p_body->'chain' then raise exception 'shared_stale_operation';end if;
 if p_action='dispatch' then
  if o.state<>'RESERVED' or e.state<>'OPEN' or s.operation_id is distinct from op or (o.kind='FORWARD' and not famo_private.pk_shared_allowed(s.host_id,e.id)) then raise exception 'shared_not_dispatchable';end if;
  update famo_private.pk_shared_operations set state='DISPATCHED',dispatched_at=clock_timestamp() where id=op;
  -- Fence is durable before network dispatch; no TTL or lease expiry releases it.
  update famo_private.pk_shared_sources set state='QUARANTINED' where export_id=e.id and slot=s.slot;
  return to_jsonb(o)||jsonb_build_object('dispatchKey',o.dispatch_key);
 elsif p_action='validate_dispatch' then
  if o.state<>'DISPATCHED' or o.dispatch_key is distinct from (p_body->>'dispatchKey')::uuid or s.operation_id is distinct from op or e.state<>'OPEN' or (o.kind='FORWARD' and not famo_private.pk_shared_allowed(s.host_id,e.id)) then raise exception 'shared_not_dispatchable';end if;
  return '{}';
 elsif p_action='unknown' then
  if o.dispatch_key is distinct from (p_body->>'dispatchKey')::uuid then raise exception 'shared_stale_operation';end if;
  update famo_private.pk_shared_operations set state='UNKNOWN' where id=op and state='DISPATCHED';return '{}';
 elsif p_action='result' then
  if o.dispatch_key is distinct from (p_body->>'dispatchKey')::uuid or p_body->>'terminal' is distinct from 'provider_ack' then raise exception 'shared_unverified_result';end if;
  if o.state='SUCCEEDED' then return to_jsonb(o);end if;
  if o.state not in('DISPATCHED','UNKNOWN') or s.operation_id is distinct from op or e.state<>'OPEN' then raise exception 'shared_stale_operation';end if;
  -- Record exact completion even if access was lost; this grants no observer access.
  -- Controller revalidates and retires the known replica when access is no longer valid.
  update famo_private.pk_shared_operations set state='SUCCEEDED',finished_at=clock_timestamp(),result=p_body->'result' where id=op;
  update famo_private.pk_shared_sources set state=case when o.kind='REMOVE' then 'EMPTY' else 'READY' end,source_epoch=source_epoch+1,operation_id=null,
   host_sid=case when o.kind='REMOVE' then null else o.chain->>'hostSid' end,publications=case when o.kind='REMOVE' then '[]'::jsonb else o.chain->'publications' end where export_id=e.id and slot=s.slot;
  return '{}';
 end if;
 raise exception 'shared_invalid_action';
end$$;
revoke all on function public.pk_shared_control(text,jsonb) from public,anon,authenticated;
grant execute on function public.pk_shared_control(text,jsonb) to service_role;
comment on function public.pk_shared_control(text,jsonb) is 'QA-only shared media ownership/capacity. Trusted backend only; no Team product endpoint. Provider acknowledgements must originate from exact dispatched operation, never absence polling.';
commit;

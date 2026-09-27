-- QA-only context ownership. Provider retirement remains an acknowledged outbox,
-- never an assumption that a database transaction also commits at LiveKit.
begin;
set local lock_timeout='5s';
create table famo_private.broadcast_contexts(
 actor_id uuid primary key references public.profiles(id),
 broadcast_id uuid references famo_private.broadcasts(id),
 generation bigint not null default 0,
 phase text not null default 'idle' check(phase in('idle','active','reserved','switching')),
 operation_id uuid,
 updated_at timestamptz not null default clock_timestamp()
);
create table famo_private.broadcast_context_operations(
 actor_id uuid references public.profiles(id), operation_id uuid,
 source_id uuid references famo_private.broadcasts(id), destination_id uuid references famo_private.broadcasts(id),
 generation bigint not null, source_identity text, source_host boolean not null,
 phase text not null check(phase in('retiring','complete','destination_unavailable')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,operation_id)
);
alter table famo_private.broadcast_contexts enable row level security;
alter table famo_private.broadcast_context_operations enable row level security;
revoke all on famo_private.broadcast_contexts,famo_private.broadcast_context_operations from public,anon,authenticated,service_role;

-- Never choose a winner or terminate an existing Live as migration cleanup.
do $$ begin
 if exists(select actor from (
 select host_id actor,id from famo_private.broadcasts where state<>'ended' and qa_test
 union select m.user_id,b.id from famo_private.broadcast_members m join famo_private.broadcasts b on b.id=m.broadcast_id where m.admitted and b.state<>'ended' and b.qa_test
 ) x group by actor having count(*)>1)
 then raise exception 'live_context_existing_conflicts_require_review';end if;
 if exists(select 1 from famo_private.live_pk_sides s join famo_private.live_pk_sessions p on p.id=s.pk_id join famo_private.broadcasts b on b.id=s.broadcast_id
 where p.state in('setup','countdown','battle') and p.result is null and (b.main_stage_user_id is not null or exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.admitted and (m.role='guest' or m.seat is not null))))
 then raise exception 'live_context_existing_pk_topology_requires_review';end if;
end $$;
insert into famo_private.broadcast_contexts(actor_id,broadcast_id,phase)
select host_id,id,'active' from famo_private.broadcasts where qa_test and state<>'ended';
insert into famo_private.broadcast_contexts(actor_id,broadcast_id,phase)
select m.user_id,b.id,'active' from famo_private.broadcast_members m join famo_private.broadcasts b on b.id=m.broadcast_id
where m.admitted and b.qa_test and b.state<>'ended' on conflict(actor_id) do nothing;

-- Acknowledged provider retirement, including the actor's internal PK observer.
-- Pending provider work never becomes permission for a second context.
create function famo_private.broadcast_context_retired(a uuid,bid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from famo_private.broadcast_members where broadcast_id=bid and user_id=a and admitted)
 and not exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=bid and done_at is null)
 and not exists(select 1 from famo_private.live_pk_observers where actor_id=a and primary_id=bid and state<>'CLOSED')
 and not exists(select 1 from famo_private.broadcasts b join famo_private.live_pk_exports e on e.broadcast_id=b.id where b.id=bid and b.host_id=a and e.state<>'CLOSED');
$$;

create function famo_private.broadcast_context(a uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_private.broadcast_contexts;b famo_private.broadcasts;h uuid;n integer;r text;begin
 -- Existing PK lock first; no actor lock is acquired while holding a broadcast row.
 perform pg_advisory_xact_lock(7220922,1);
 insert into famo_private.broadcast_contexts(actor_id) values(a) on conflict do nothing;
 select * into c from famo_private.broadcast_contexts where actor_id=a for update;
 if c.phase<>'switching' then
  select id into h from famo_private.broadcasts where host_id=a and state<>'ended' order by created_at limit 1;
  if h is not null then
   if c.broadcast_id is distinct from h then update famo_private.broadcast_contexts set broadcast_id=h,phase='active',generation=generation+1,updated_at=clock_timestamp() where actor_id=a returning * into c;end if;
  elsif c.phase<>'reserved' and c.broadcast_id is not null and famo_private.broadcast_context_retired(a,c.broadcast_id) then
   update famo_private.broadcast_contexts set broadcast_id=null,phase='idle',generation=generation+1,updated_at=clock_timestamp() where actor_id=a returning * into c;
  end if;
 end if;
 select count(distinct m.broadcast_id) into n from famo_private.broadcast_members m join famo_private.broadcasts x on x.id=m.broadcast_id where m.user_id=a and m.admitted and x.state<>'ended' and (c.broadcast_id is null or m.broadcast_id<>c.broadcast_id);
 if n>0 then raise exception 'broadcast_context_conflict';end if;
 select * into b from famo_private.broadcasts where id=c.broadcast_id;
 select role into r from famo_private.broadcast_members where user_id=a and broadcast_id=c.broadcast_id and admitted;
 return jsonb_build_object('broadcastId',c.broadcast_id,'generation',c.generation,'phase',c.phase,'operationId',c.operation_id,'destinationId',(select destination_id from famo_private.broadcast_context_operations where actor_id=a and operation_id=c.operation_id),'role',case when b.host_id=a then 'host' else coalesce(r,'viewer') end,
 'state',b.state,'sleeping',coalesce(b.host_navigation_until>clock_timestamp(),false),'hostAway',b.host_away,'host',(select jsonb_build_object('name',name,'avatar_url',avatar_url) from public.profiles where id=b.host_id));
end $$;

create function famo_private.broadcast_pk_guests_restricted(bid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.live_pk_reservations r join famo_private.live_pk_sessions p on p.id=r.pk_id where r.broadcast_id=bid and p.state in('setup','countdown','battle') and p.result is null);
$$;
create function famo_private.broadcast_require_solo(bid uuid) returns void
language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_private.broadcast_members where broadcast_id=bid and admitted and (role='guest' or seat is not null)) or exists(select 1 from famo_private.broadcasts where id=bid and main_stage_user_id is not null)
 then raise exception 'pk_host_only_required';end if;
end $$;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_context_base_api;
revoke all on function famo_private.broadcast_context_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c jsonb;r jsonb;b famo_private.broadcasts;d famo_private.broadcasts;target uuid;bid uuid;op uuid;existing famo_private.broadcast_context_operations;mid text;host boolean;gen bigint;begin
 if not famo_private.broadcast_qa_allowed(p_actor) then
  if p_action='context_read' then return jsonb_build_object('context',null);end if;
  if p_action like 'context_%' then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_context_base_api(p_actor,p_action,p_body);
 end if;
 if not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform pg_advisory_xact_lock(7220922,1);
 c=famo_private.broadcast_context(p_actor);bid=nullif(p_body->>'broadcastId','')::uuid;
 if p_action='context_read' then return jsonb_build_object('context',c);end if;
 if p_action in('context_switch','context_finish') then
  op=(p_body->>'operationId')::uuid;if op is null then raise exception 'broadcast_invalid';end if;
  select * into existing from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=op;
  if found then
   if existing.destination_id is distinct from bid then raise exception 'broadcast_switch_conflict';end if;
   if (c->>'generation')::bigint<>existing.generation or (c->>'operationId')::uuid is distinct from op then raise exception 'broadcast_context_changed';end if;
   if existing.phase<>'retiring' then return jsonb_build_object('context',c,'switchState',existing.phase);end if;
  else
   if p_action<>'context_switch' or c->>'phase'='switching' or (p_body->>'generation')::bigint is distinct from (c->>'generation')::bigint then raise exception 'broadcast_context_changed';end if;
   select * into b from famo_private.broadcasts where id=(c->>'broadcastId')::uuid;
   if b.id is null or b.id=bid then raise exception 'broadcast_context_changed';end if;
   perform 1 from famo_private.broadcasts where id in(b.id,bid) order by id for update;
   select * into d from famo_private.broadcasts where id=bid;
   if d.id is null or d.state not in('live','reconnecting') or not famo_private.broadcast_allowed(p_actor,d) then raise exception 'broadcast_unavailable';end if;
   host=b.host_id=p_actor;
   select identity into mid from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   gen=(c->>'generation')::bigint+1;
   insert into famo_private.broadcast_context_operations values(p_actor,op,b.id,bid,gen,mid,host,'retiring',clock_timestamp());
   update famo_private.broadcast_contexts set phase='switching',operation_id=op,generation=gen,updated_at=clock_timestamp() where actor_id=p_actor;
   -- Use existing lifecycle; no new broad provider revocation.
   if host then perform famo_private.broadcast_context_base_api(p_actor,'end',jsonb_build_object('broadcastId',b.id));
   else
    if exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and role='guest') then perform famo_private.broadcast_context_base_api(p_actor,'guest_leave',jsonb_build_object('broadcastId',b.id));end if;
    select identity into mid from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
    perform famo_private.broadcast_context_base_api(p_actor,'leave',jsonb_build_object('broadcastId',b.id,'identity',mid));
   end if;
   update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
   update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=b.id and state in('PENDING','ACTIVE');
   select * into existing from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=op;
  end if;
  if not famo_private.broadcast_context_retired(p_actor,existing.source_id)
   or (existing.source_host and exists(select 1 from famo_private.broadcasts where id=existing.source_id and state<>'ended'))
  then return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','retiring');end if;
  -- Retired original membership is a prerequisite; destination access is checked again.
  select * into d from famo_private.broadcasts where id=existing.destination_id for update;
  if d.state not in('live','reconnecting') or not famo_private.broadcast_allowed(p_actor,d) then
   update famo_private.broadcast_context_operations set phase='destination_unavailable' where actor_id=p_actor and operation_id=op;
   update famo_private.broadcast_contexts set broadcast_id=null,phase='idle' where actor_id=p_actor;
   return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','destination_unavailable');
  end if;
  update famo_private.broadcast_context_operations set phase='complete' where actor_id=p_actor and operation_id=op;
  update famo_private.broadcast_contexts set broadcast_id=d.id,phase='reserved',updated_at=clock_timestamp() where actor_id=p_actor;
  return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','complete');
 end if;
 if p_action in('create','join','enter','preview_join','join_audience','guest_request','guest_accept','moderator_guest_join','guest_resume','host_return') then
  if c->>'phase'='switching' then raise exception 'broadcast_switch_pending';end if;
  if c->>'broadcastId' is not null and (c->>'broadcastId')::uuid is distinct from bid then
   if p_action<>'create' then raise exception 'broadcast_context_conflict';end if;
   if not exists(select 1 from famo_private.broadcasts where id=(c->>'broadcastId')::uuid and host_id=p_actor and state<>'ended') then raise exception 'broadcast_context_conflict';end if;
  end if;
  if p_action in('join','enter','preview_join') and (p_body->>'contextGeneration')::bigint is distinct from (c->>'generation')::bigint then raise exception 'broadcast_context_changed';end if;
 end if;
 if p_action in('guest_invite','guest_request','guest_accept','moderator_guest_join','stage_delegate') then
  if famo_private.broadcast_pk_guests_restricted(bid) then raise exception 'broadcast_pk_guests_unavailable';end if;
  target=case when p_action='guest_invite' then (p_body->>'userId')::uuid when p_action='guest_accept' then (select user_id from famo_private.broadcast_guest_requests where id=(p_body->>'invitationId')::uuid and broadcast_id=bid) else p_actor end;
  if target is not null and p_action<>'stage_delegate' then
   r=famo_private.broadcast_context(target);
   if r->>'phase'='switching' or (r->>'broadcastId' is not null and (r->>'broadcastId')::uuid<>bid) then raise exception 'broadcast_context_conflict';end if;
  end if;
 end if;
 r=famo_private.broadcast_context_base_api(p_actor,p_action,p_body);
 if p_action in('create','join','enter','preview_join','join_audience','moderator_guest_join','guest_request') and r ? 'broadcast' then
  update famo_private.broadcast_contexts set broadcast_id=(r#>>'{broadcast,id}')::uuid,phase='active',updated_at=clock_timestamp() where actor_id=p_actor;
 elsif p_action='guest_accept' and target is not null then
  update famo_private.broadcast_contexts set broadcast_id=bid,phase='active',updated_at=clock_timestamp() where actor_id=target;
 elsif p_action='leave' and not exists(select 1 from famo_private.broadcast_members where broadcast_id=bid and user_id=p_actor and admitted) then
  update famo_private.broadcast_contexts set phase='active' where actor_id=p_actor and broadcast_id=bid and phase='reserved';
  update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=bid and state in('PENDING','ACTIVE');
  update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=bid and user_id=p_actor and status='pending';
 end if;
 if p_action='end' then update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=bid and state in('PENDING','ACTIVE');end if;
 if r ? 'broadcast' then r=r||jsonb_build_object('context',famo_private.broadcast_context(p_actor),'guestManagementRestricted',famo_private.broadcast_pk_guests_restricted((r#>>'{broadcast,id}')::uuid));end if;
 return r;
end $$;
revoke all on function famo_private.broadcast_context_retired(uuid,uuid),famo_private.broadcast_context(uuid),famo_private.broadcast_pk_guests_restricted(uuid),famo_private.broadcast_require_solo(uuid),famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;

-- Wrap the existing commands, preserving scoring, timing, idempotency and media.
alter function public.live_pk_gateway(uuid,text,jsonb) rename to live_pk_topology_base_gateway;
alter function public.live_pk_topology_base_gateway(uuid,text,jsonb) set schema famo_private;
revoke all on function famo_private.live_pk_topology_base_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.live_pk_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;bid uuid;pid uuid;begin
 perform pg_advisory_xact_lock(7220922,1);
 bid=(p_body->>'broadcastId')::uuid;pid=(p_body->>'pkId')::uuid;
 if p_action in('invite','quick','accept','ready') then
  perform 1 from famo_private.broadcasts where id=bid or id=(p_body->>'rivalId')::uuid or id in(select broadcast_id from famo_private.live_pk_sides where pk_id=pid) order by id for update;
  perform famo_private.broadcast_require_solo(bid);
  if p_body->>'rivalId' is not null then perform famo_private.broadcast_require_solo((p_body->>'rivalId')::uuid);end if;
  perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=pid;
 end if;
 r=famo_private.live_pk_topology_base_gateway(p_actor,p_action,p_body);
 if r#>>'{session,state}' in('setup','countdown','battle') then
  pid=(r#>>'{session,id}')::uuid;
  perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=pid;
  update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where status='pending' and broadcast_id in(select broadcast_id from famo_private.live_pk_sides where pk_id=pid);
 end if;
 return r;
end $$;
revoke all on function public.live_pk_gateway(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.live_pk_gateway(uuid,text,jsonb) to service_role;

-- Autonomous countdown advancement also revalidates Host-only topology.
alter function famo_private.live_pk_advance(uuid) rename to live_pk_topology_base_advance;
revoke all on function famo_private.live_pk_topology_base_advance(uuid) from public,anon,authenticated,service_role;
create function famo_private.live_pk_advance(p uuid) returns void
language plpgsql security definer set search_path='' as $$ begin
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 if exists(select 1 from famo_private.live_pk_sessions where id=p and state in('setup','countdown') and result is null) then
  perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=p;
 end if;
 perform famo_private.live_pk_topology_base_advance(p);
end $$;
revoke all on function famo_private.live_pk_advance(uuid) from public,anon,authenticated,service_role;

-- Only the primary context owns its internal PK observer. This admission fence
-- does not alter dual-broadcast access, media grants, recovery or its budget.
create function famo_private.broadcast_context_pk_allowed(a uuid,p uuid,bid uuid default null) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_contexts c
 join famo_private.live_pk_sides s on s.broadcast_id=c.broadcast_id and s.pk_id=p
 join famo_private.broadcast_members m on m.broadcast_id=c.broadcast_id and m.user_id=a and m.admitted
 where c.actor_id=a and c.phase='active' and (bid is null or c.broadcast_id=bid));
$$;
revoke all on function famo_private.broadcast_context_pk_allowed(uuid,uuid,uuid) from public,anon,authenticated,service_role;
alter function public.live_pk_media_gateway(uuid,text,jsonb) rename to live_pk_context_base_media_gateway;
alter function public.live_pk_context_base_media_gateway(uuid,text,jsonb) set schema famo_private;
revoke all on function famo_private.live_pk_context_base_media_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.live_pk_media_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;p uuid=(p_body->>'pkId')::uuid;bid uuid;begin
 perform pg_advisory_xact_lock(7220922,1);
 if p_actor is not null and p_action not in('detach','recovery_removed') then
  bid=(p_body->>'primaryId')::uuid;
  if p_body->>'observerId' is not null then
   select primary_id into bid from famo_private.live_pk_observers where id=(p_body->>'observerId')::uuid and actor_id=p_actor and pk_id=p;
   if not found then raise exception 'pk_observer_unavailable';end if;
  end if;
  if not famo_private.broadcast_context_pk_allowed(p_actor,p,bid) then raise exception 'pk_unavailable';end if;
 end if;
 r=famo_private.live_pk_context_base_media_gateway(p_actor,p_action,p_body);
 if p_action='claim' then
  r=jsonb_set(r,'{observers}',coalesce((select jsonb_agg(v||jsonb_build_object('allowed',coalesce((v->>'allowed')::boolean,false) and famo_private.broadcast_context_pk_allowed((v->>'actor_id')::uuid,p,(v->>'primary_id')::uuid))) from jsonb_array_elements(r->'observers') v),'[]'::jsonb));
 end if;
 return r;
end $$;
revoke all on function public.live_pk_media_gateway(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.live_pk_media_gateway(uuid,text,jsonb) to service_role;
commit;

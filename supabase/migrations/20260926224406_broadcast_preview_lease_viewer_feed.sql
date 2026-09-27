begin;
set local lock_timeout='5s';

-- Private transport leases, never audience membership or application context.
create table famo_private.broadcast_preview_leases(
 actor_id uuid primary key references public.profiles(id),
 broadcast_id uuid not null references famo_private.broadcasts(id),
 generation uuid not null unique,
 request_id uuid not null,
 identity text not null unique,
 expires_at timestamptz not null,
 state text not null check(state in('active','retiring','closed')),
 retirement_job uuid references famo_private.broadcast_media_jobs(id)
);
alter table famo_private.broadcast_preview_leases enable row level security;
revoke all on famo_private.broadcast_preview_leases from public,anon,authenticated,service_role;

create function famo_private.broadcast_preview_valid(a uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_preview_leases p join famo_private.broadcasts b on b.id=p.broadcast_id
 where p.actor_id=a and p.state='active' and p.expires_at>clock_timestamp()
 and b.qa_test and b.visibility='public' and b.state='live' and b.host_id<>a
 and famo_private.broadcast_qa_allowed(a) and famo_private.broadcast_allowed(a,b)
 and not exists(select 1 from public.profiles where id=a and coalesce(is_blocked,false))
 and not exists(select 1 from famo_private.broadcast_contexts where actor_id=a and (broadcast_id is not null or phase<>'idle'))
 and not exists(select 1 from famo_private.broadcasts where host_id=a and state<>'ended')
 and not exists(select 1 from famo_private.broadcast_members m join famo_private.broadcasts x on x.id=m.broadcast_id where m.user_id=a and m.admitted and x.state<>'ended'));
$$;

-- Caller holds the common context/PK lock. An outbox ACK, not elapsed time or
-- client disconnect, proves retirement. Unique random identities fence old jobs.
create function famo_private.broadcast_preview_retire(a uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare p famo_private.broadcast_preview_leases;j uuid;begin
 select * into p from famo_private.broadcast_preview_leases where actor_id=a for update;
 if not found or p.state='closed' then return true;end if;
 if p.state='active' then
  insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(p.broadcast_id,'remove',jsonb_build_array(p.identity)) returning id into j;
  update famo_private.broadcast_preview_leases set state='retiring',retirement_job=j where actor_id=a;
  return false;
 end if;
 if exists(select 1 from famo_private.broadcast_media_jobs where id=p.retirement_job and done_at is not null) then
  update famo_private.broadcast_preview_leases set state='closed' where actor_id=a;return true;
 end if;
 return false;
end $$;

-- Extend the existing transactional switch, including durable intent fencing.
alter table famo_private.broadcast_context_operations add column intent text not null default 'manual' check(intent in('manual','viewer_feed'));
do $$ declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_api(uuid,text,jsonb)'::regprocedure);
 if position('insert into famo_private.broadcast_context_operations values' in d)=0 then raise exception 'unexpected_context_switch_definition';end if;
 d=replace(d,'if existing.destination_id is distinct from bid then',
  'if existing.intent is distinct from coalesce(p_body->>''intent'',''manual'') then raise exception ''broadcast_switch_conflict'';end if;
   if existing.destination_id is distinct from bid then');
 d=replace(d,'host=b.host_id=p_actor;',
  'host=b.host_id=p_actor;
   if coalesce(p_body->>''intent'',''manual'') not in(''manual'',''viewer_feed'') then raise exception ''broadcast_invalid'';end if;
   if p_body->>''intent''=''viewer_feed'' and (host or not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and joined_at is not null and role=''viewer'')
    or exists(select 1 from famo_private.live_pk_sides s join famo_private.live_pk_sessions p on p.id=s.pk_id join famo_private.broadcasts x on x.id=s.broadcast_id where x.host_id=p_actor and p.state in(''setup'',''countdown'',''battle'') and p.result is null))
   then raise exception ''broadcast_viewer_required'';end if;');
 d=replace(d,'insert into famo_private.broadcast_context_operations values(p_actor,op,b.id,bid,gen,mid,host,''retiring'',clock_timestamp());',
 'insert into famo_private.broadcast_context_operations values(p_actor,op,b.id,bid,gen,mid,host,''retiring'',clock_timestamp(),coalesce(p_body->>''intent'',''manual''));');
 execute d;
end $$;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_preview_base_api;
revoke all on function famo_private.broadcast_preview_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare p famo_private.broadcast_preview_leases;b famo_private.broadcasts;c jsonb;r jsonb;target uuid;g uuid;begin
 if not famo_private.broadcast_qa_allowed(p_actor) and p_action<>'preview_leave' then
  if p_action in('preview_join','preview_read') then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
 end if;
 perform pg_advisory_xact_lock(7220922,1);
 if p_action='context_finish' and p_body->>'intent'='viewer_feed' and p_body->>'abandonReservation'='true' then
  if not famo_private.broadcast_qa_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  c=famo_private.broadcast_context(p_actor);
  if c->>'phase'<>'reserved' or (c->>'broadcastId')::uuid is distinct from (p_body->>'broadcastId')::uuid or (c->>'operationId')::uuid is distinct from (p_body->>'operationId')::uuid
   or not exists(select 1 from famo_private.broadcast_context_operations o where o.actor_id=p_actor and o.operation_id=(p_body->>'operationId')::uuid and o.intent='viewer_feed' and o.phase='complete' and o.generation=(c->>'generation')::bigint)
   or exists(select 1 from famo_private.broadcast_members where user_id=p_actor and broadcast_id=(c->>'broadcastId')::uuid and admitted)
  then raise exception 'broadcast_context_changed';end if;
  update famo_private.broadcast_context_operations set phase='destination_unavailable' where actor_id=p_actor and operation_id=(p_body->>'operationId')::uuid;
  update famo_private.broadcast_contexts set broadcast_id=null,phase='idle',generation=generation+1,operation_id=null where actor_id=p_actor;
  return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','destination_unavailable');
 end if;
 if p_action in('preview_join','preview_read','preview_leave') then
  -- Retirement remains available after eligibility expires. It is owner+epoch scoped.
  if p_action='preview_leave' then
   select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor;
   if p.broadcast_id is distinct from (p_body->>'broadcastId')::uuid or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' then return jsonb_build_object('previewState','stale');end if;
   return jsonb_build_object('previewState',case when famo_private.broadcast_preview_retire(p_actor) then 'closed' else 'retiring' end);
  end if;
  if not famo_private.broadcast_qa_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  c=famo_private.broadcast_context(p_actor);
  if c->>'broadcastId' is not null or c->>'phase'<>'idle' then raise exception 'broadcast_context_conflict';end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if b.id is null or not b.qa_test or b.state<>'live' or b.visibility<>'public' or b.host_id=p_actor or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_preview_unavailable';end if;
  select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor for update;
  if p_action='preview_join' then
   if (p_body->>'requestId')::uuid is null then raise exception 'broadcast_invalid';end if;
   if p.state='active' and p.broadcast_id=b.id and p.request_id=(p_body->>'requestId')::uuid and famo_private.broadcast_preview_valid(p_actor) then null;
   else
    if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
    g=gen_random_uuid();
    insert into famo_private.broadcast_preview_leases values(p_actor,b.id,g,(p_body->>'requestId')::uuid,'preview-'||g::text,clock_timestamp()+interval '45 seconds','active',null)
    on conflict(actor_id) do update set broadcast_id=excluded.broadcast_id,generation=excluded.generation,request_id=excluded.request_id,identity=excluded.identity,expires_at=excluded.expires_at,state='active',retirement_job=null;
   end if;
  else
   if p.broadcast_id is distinct from b.id or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' or not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  if not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  update famo_private.broadcast_preview_leases set expires_at=clock_timestamp()+interval '45 seconds' where actor_id=p_actor returning * into p;
  r=famo_private.broadcast_state(p_actor,b.id);
  return (r-'self'-'context')||jsonb_build_object('preview',jsonb_build_object('identity',p.identity,'generation',p.generation,'expiresAt',p.expires_at),'previewState','active');
 end if;
 -- Every real admission is barred by any unacknowledged preview retirement,
 -- including admission initiated by a Host accepting another actor's request.
 if p_action in('create','join','enter','join_audience','guest_request','guest_accept','moderator_guest_join','guest_resume','host_return') then
  if not famo_private.broadcast_qa_allowed(p_actor) then return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);end if;
  target=p_actor;
  if p_action='guest_accept' then
   -- Invalid/stale invitations retain the existing rejection, before retirement.
   if famo_private.broadcast_pk_guests_restricted((p_body->>'broadcastId')::uuid) then raise exception 'broadcast_pk_guests_unavailable';end if;
   select q.user_id into target from famo_private.broadcast_guest_requests q join famo_private.broadcasts x on x.id=q.broadcast_id
   where q.id=(p_body->>'invitationId')::uuid and q.broadcast_id=(p_body->>'broadcastId')::uuid and q.status='pending' and q.expires_at>clock_timestamp()
   and famo_private.broadcast_allowed(p_actor,x)
   and ((q.kind='invite' and q.user_id=p_actor) or (q.kind='request' and (x.host_id=p_actor or exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=x.id and m.user_id=p_actor and m.admitted and m.joined_at is not null and m.moderator))));
   if target is null then return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);end if;
  end if;
  if target is not null and not famo_private.broadcast_preview_retire(target) then return jsonb_build_object('previewState','retiring');end if;
 end if;
 return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
end $$;
revoke all on function famo_private.broadcast_preview_valid(uuid),famo_private.broadcast_preview_retire(uuid),famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;

-- Existing worker remains the sole reconciler. Preview participants are removed
-- from business-presence input, then receive only the existing Viewer media grant.
alter function famo_private.broadcast_worker(text,jsonb) rename to broadcast_preview_base_worker;
revoke all on function famo_private.broadcast_preview_base_worker(text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_worker(p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;valid jsonb;a uuid;begin
 perform pg_advisory_xact_lock(7220922,1);
 if p_action in('heartbeat','jobs','sync') then
  for a in select actor_id from famo_private.broadcast_preview_leases where state<>'closed' loop
   if not famo_private.broadcast_preview_valid(a) then perform famo_private.broadcast_preview_retire(a);end if;
  end loop;
 end if;
 if p_action='sync' then
  select coalesce(jsonb_agg(jsonb_build_object('identity',p.identity,'role','viewer','micBlocked',true,'mediaSuspended',false,'musicAllowed',false)),'[]') into valid
  from famo_private.broadcast_preview_leases p where p.broadcast_id=(p_body->>'broadcastId')::uuid and famo_private.broadcast_preview_valid(p.actor_id);
  p_body=jsonb_set(p_body,'{participants}',(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(coalesce(p_body->'participants','[]')) x where not exists(select 1 from jsonb_array_elements(valid) v where v->>'identity'=x->>'identity')));
 end if;
 r=famo_private.broadcast_preview_base_worker(p_action,p_body);
 if p_action='sync' and not coalesce((r->>'stale')::boolean,false) and not coalesce((r->>'ended')::boolean,false) then
  r=r||jsonb_build_object('permissions',coalesce(r->'permissions','[]')||valid);
 elsif p_action='ack' then
  update famo_private.broadcast_preview_leases set state='closed' where state='retiring' and retirement_job=(p_body->>'jobId')::uuid and exists(select 1 from famo_private.broadcast_media_jobs where id=retirement_job and done_at is not null);
 end if;
 return r;
end $$;
revoke all on function famo_private.broadcast_worker(text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_worker(text,jsonb) to service_role;
commit;

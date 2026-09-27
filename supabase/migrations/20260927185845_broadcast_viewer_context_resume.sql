begin;
set local lock_timeout='5s';
-- Existing gateway/grants unchanged. QA-only same-identity Viewer resume.
create or replace function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare p famo_private.broadcast_preview_leases;b famo_private.broadcasts;c jsonb;r jsonb;target uuid;g uuid;begin
 if not famo_private.broadcast_qa_allowed(p_actor) and p_action<>'preview_leave' then
  if p_action in('preview_check','preview_join','preview_read','viewer_resume') then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
 end if;
 perform pg_advisory_xact_lock(7220922,1);
 -- Resume is credential renewal for an existing Viewer, never admission.
 if p_action='viewer_resume' then
  if not famo_private.broadcast_qa_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  if not exists(select 1 from famo_private.broadcast_contexts x where x.actor_id=p_actor
   and x.phase='active' and x.broadcast_id=(p_body->>'broadcastId')::uuid
   and x.generation=(p_body->>'contextGeneration')::bigint) then raise exception 'broadcast_context_changed';end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if b.id is null or not b.qa_test or b.state<>'live' or not b.host_connected or b.host_away
   or b.host_navigation_until>clock_timestamp() or not famo_private.broadcast_allowed(p_actor,b)
   then raise exception 'broadcast_unavailable';end if;
  if not exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=p_actor
   and m.admitted and m.joined_at is not null and m.role='viewer' and not m.media_suspended
   and m.identity=p_body->>'identity') then raise exception 'broadcast_context_changed';end if;
  if exists(select 1 from famo_private.broadcast_context_operations where actor_id=p_actor and phase='retiring')
   or exists(select 1 from famo_private.broadcasts where host_id=p_actor and state<>'ended')
   or exists(select 1 from famo_private.broadcast_members m join famo_private.broadcasts x on x.id=m.broadcast_id
    where m.user_id=p_actor and m.admitted and x.state<>'ended' and (m.broadcast_id<>b.id or m.role<>'viewer'))
   or exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=b.id and done_at is null)
   then raise exception 'broadcast_context_conflict';end if;
  -- Validate ownership BEFORE retiring this actor's old document Preview.
  if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
  return famo_private.broadcast_state(p_actor,b.id)||jsonb_build_object('context',famo_private.broadcast_context(p_actor));
 end if;

 if p_action in('context_switch','context_finish') and not (p_action='context_finish' and coalesce(p_body->>'abandonReservation','false')='true') then
  -- Validate old/replayed operations BEFORE touching a newer Preview lease.
  c=famo_private.broadcast_context(p_actor);
  if p_action='context_switch' then
   if exists(select 1 from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=(p_body->>'operationId')::uuid) then
    return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
   end if;
   if (p_body->>'generation')::bigint is distinct from (c->>'generation')::bigint or c->>'phase'<>'active' then raise exception 'broadcast_context_changed';end if;
  elsif c->>'phase'<>'switching' or c->>'operationId' is distinct from p_body->>'operationId' then
   return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
  end if;
  if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
 end if;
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
 if p_action in('preview_check','preview_join','preview_read','preview_leave') then
  -- Retirement remains available after eligibility expires. It is owner+epoch scoped.
  if p_action='preview_leave' then
   select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor;
   if p.broadcast_id is distinct from (p_body->>'broadcastId')::uuid or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' then return jsonb_build_object('previewState','stale');end if;
   return jsonb_build_object('previewState',case when famo_private.broadcast_preview_retire(p_actor) then 'closed' else 'retiring' end);
  end if;
  if not famo_private.broadcast_qa_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  c=famo_private.broadcast_context(p_actor);
  if p_action in('preview_check','preview_join') then
   if c->>'broadcastId' is not null and (p_body->>'surface' is distinct from 'home' or p_body->>'sourceBroadcastId' is distinct from c->>'broadcastId'
    or (p_body->>'sourceGeneration')::bigint is distinct from (c->>'generation')::bigint) then raise exception 'broadcast_context_conflict';end if;
   if not famo_private.broadcast_preview_source_valid(p_actor,(c->>'broadcastId')::uuid,(c->>'generation')::bigint,p_body->>'sourceIdentity') then raise exception 'broadcast_context_conflict';end if;
  end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if b.id is null or not b.qa_test or b.state<>'live' or b.visibility<>'public' or b.host_id=p_actor or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_preview_unavailable';end if;
  if b.id=(c->>'broadcastId')::uuid then raise exception 'broadcast_preview_unavailable';end if;
  if p_action='preview_check' then return jsonb_build_object('sourceBroadcastId',c->'broadcastId');end if;
  select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor for update;
  if p_action='preview_join' then
   if (p_body->>'requestId')::uuid is null then raise exception 'broadcast_invalid';end if;
   if p.state='active' and p.broadcast_id=b.id and p.request_id=(p_body->>'requestId')::uuid and famo_private.broadcast_preview_valid(p_actor) then null;
   else
    if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
    g=gen_random_uuid();
    insert into famo_private.broadcast_preview_leases(actor_id,broadcast_id,generation,request_id,identity,expires_at,state,retirement_job,source_broadcast_id,source_generation,source_identity)
    values(p_actor,b.id,g,(p_body->>'requestId')::uuid,'preview-'||g::text,clock_timestamp()+interval '45 seconds','active',null,(c->>'broadcastId')::uuid,(c->>'generation')::bigint,case when c->>'broadcastId' is not null then p_body->>'sourceIdentity' end)
    on conflict(actor_id) do update set broadcast_id=excluded.broadcast_id,generation=excluded.generation,request_id=excluded.request_id,identity=excluded.identity,expires_at=excluded.expires_at,state='active',retirement_job=null,source_broadcast_id=excluded.source_broadcast_id,source_generation=excluded.source_generation,source_identity=excluded.source_identity;
   end if;
  else
   if p.broadcast_id is distinct from b.id or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' or not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  if not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  update famo_private.broadcast_preview_leases set expires_at=clock_timestamp()+interval '45 seconds' where actor_id=p_actor returning * into p;
  r=famo_private.broadcast_state(p_actor,b.id);
  return (r-'self'-'context')||jsonb_build_object('preview',jsonb_build_object('identity',p.identity,'generation',p.generation,'expiresAt',p.expires_at,'silent',p.source_broadcast_id is not null,'sourceBroadcastId',p.source_broadcast_id,'sourceGeneration',p.source_generation,'sourceIdentity',p.source_identity),'previewState','active');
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
commit;

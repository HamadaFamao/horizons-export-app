-- D2 LOCAL ONLY: reserve existing Stage 1A resources; no provider dispatch/token/Battle.
begin;
set local lock_timeout='5s';
create table famo_private.live_pk_media_preparations(
 pk_id uuid primary key references famo_private.live_pk_sessions(id),
 id uuid not null unique default gen_random_uuid(),request_id uuid not null unique,
 actor_id uuid not null references public.profiles(id),export_id uuid not null unique references famo_private.pk_shared_exports(id),
 authority jsonb not null,source_observations jsonb not null,
 state text not null check(state in('PREPARED','INVALIDATED','CANCELLED','RETIREMENT_REQUIRED')),
 expires_at timestamptz not null,created_at timestamptz not null default clock_timestamp(),reason text
);
alter table famo_private.live_pk_media_preparations enable row level security;
revoke all on famo_private.live_pk_media_preparations from public,anon,authenticated,service_role;

-- Preserve the complete accepted control engine. Only D2-linked inert scopes are restricted.
alter function public.pk_shared_control(text,jsonb) rename to pk_shared_preparation_base;
alter function public.pk_shared_preparation_base(text,jsonb) set schema famo_private;
revoke all on function famo_private.pk_shared_preparation_base(text,jsonb) from public,anon,authenticated,service_role;
create function public.pk_shared_control(p_action text,p_body jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 -- Same ordering as authoritative registration. Serialize guard with D2 reservation/cleanup.
 perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 if exists(select 1 from famo_private.live_pk_media_preparations where export_id=(p_body->>'exportId')::uuid) then
  if p_action='activate' or p_action='prepare' and p_body->>'kind' is distinct from 'REMOVE'
   or p_action in('dispatch','validate_dispatch') and not exists(select 1 from famo_private.pk_shared_operations
    where id=(p_body->>'operationId')::uuid and export_id=(p_body->>'exportId')::uuid and kind='REMOVE')
  then raise exception 'shared_preparation_inert';end if;
  -- Original terminal acknowledgements and targeted retirement remain usable.
  -- Inert D2 has no provider caller; a future publication stage needs separate approval.
  if p_action='reserve' and not exists(select 1 from famo_private.live_pk_media_preparations i
   join famo_private.live_pk_team_slots q on q.pk_id=i.pk_id
   where i.export_id=(p_body->>'exportId')::uuid and i.state='PREPARED' and i.expires_at>clock_timestamp()
   and q.host_id=(p_body->>'actorId')::uuid and q.context_generation=(p_body->>'contextGeneration')::bigint
   and q.status='accepted') then raise exception 'shared_preparation_inert';end if;
 end if;
 return famo_private.pk_shared_preparation_base(p_action,p_body);
end$$;
revoke all on function public.pk_shared_control(text,jsonb) from public,anon,authenticated;
grant execute on function public.pk_shared_control(text,jsonb) to service_role;

-- Retirement is valid only for a scope that has never dispatched or admitted media.
-- No fake delete/remove ACK, timeout, absence read or lease expiry releases a provider fence.
create function famo_private.live_pk_media_preparation_retire(p uuid,why text) returns void
language plpgsql security definer set search_path='' as $$
declare i famo_private.live_pk_media_preparations;
begin
 perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 select * into i from famo_private.live_pk_media_preparations where pk_id=p for update;
 if not found or i.state in('INVALIDATED','CANCELLED') then return;end if;
 if exists(select 1 from famo_private.pk_shared_exports where id=i.export_id and state='CLOSED') then
  update famo_private.live_pk_media_preparations set state=case when why='cancelled' then 'CANCELLED' else 'INVALIDATED' end,reason=why where pk_id=p;
  return;
 end if;
 if exists(select 1 from famo_private.pk_shared_operations where export_id=i.export_id)
  or exists(select 1 from famo_private.pk_shared_sources where export_id=i.export_id and (state<>'EMPTY' or operation_id is not null))
  or exists(select 1 from famo_private.pk_shared_observers where export_id=i.export_id and state not in('RESERVED','CLOSED')) then
  update famo_private.live_pk_media_preparations set state='RETIREMENT_REQUIRED',reason=why where pk_id=p;
  return;
 end if;
 update famo_private.pk_shared_sources set state='RETIRED' where export_id=i.export_id;
 update famo_private.pk_shared_observers set state='CLOSED',closed_at=clock_timestamp() where export_id=i.export_id and state='RESERVED';
 update famo_private.pk_shared_exports set state='CLOSED',closed_at=clock_timestamp() where id=i.export_id;
 update famo_private.live_pk_media_preparations set state=case when why='cancelled' then 'CANCELLED' else 'INVALIDATED' end,reason=why where pk_id=p;
end$$;
revoke all on function famo_private.live_pk_media_preparation_retire(uuid,text) from public,anon,authenticated,service_role;

create function public.live_pk_media_preparation(p_actor uuid,p_action text,p_body jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;i famo_private.live_pk_media_preparations;
 e famo_private.pk_shared_exports;q record;o jsonb;obs jsonb;roster jsonb;contract jsonb;bids jsonb;registration jsonb;scope jsonb;
 at_time timestamptz;invalid boolean=false;prepared boolean=false;eligible boolean;prior famo_private.live_pk_commands;command_name text;answer jsonb;
begin
 if p_action not in('prepare','read','cancel') or jsonb_typeof(p_body) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(p_body) k where k not in('pkId','broadcastId','requestId','authority','expectedRevision','expectedConfigRevision','expectedPreparationId'))
  or p_body->>'pkId' is null or p_body->>'broadcastId' is null then raise exception 'pk_invalid';end if;
 eligible=coalesce(famo_private.live_pk_team_enabled(p_actor),false);
 if p_action='prepare' and not eligible then raise exception 'pk_unavailable';end if;
 perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 select * into s from famo_private.live_pk_sessions where id=(p_body->>'pkId')::uuid;
 if not found or s.mode is distinct from 'team2v2' or not exists(select 1 from famo_private.live_pk_team_slots
  where pk_id=s.id and host_id=p_actor and broadcast_id=(p_body->>'broadcastId')::uuid and status='accepted') then raise exception 'pk_unavailable';end if;
 if p_action in('prepare','cancel') and s.invited_by is distinct from p_actor then raise exception 'pk_controller_required';end if;
 if p_action in('prepare','cancel') and (p_body->>'requestId')::uuid is null then raise exception 'pk_invalid';end if;
 command_name=case when p_action='prepare' then 'team_media_prepare' else 'team_media_preparation_cancel' end;
 if p_action<>'read' then
  select * into prior from famo_private.live_pk_commands where actor_id=p_actor and request_id=(p_body->>'requestId')::uuid;
  if found and (prior.command is distinct from command_name or prior.payload is distinct from p_body-'authority') then raise exception 'pk_request_conflict';end if;
 end if;
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=s.id) order by id for update;
 perform 1 from famo_private.broadcast_members where (broadcast_id,user_id) in(select broadcast_id,host_id from famo_private.live_pk_team_slots where pk_id=s.id) order by broadcast_id,user_id for update;
 perform 1 from famo_private.broadcast_contexts where actor_id in(select host_id from famo_private.live_pk_team_slots where pk_id=s.id) order by actor_id for update;
 select * into s from famo_private.live_pk_sessions where id=s.id for update;
 perform 1 from famo_private.live_pk_team_slots where pk_id=s.id order by slot for update;
 select * into i from famo_private.live_pk_media_preparations where pk_id=s.id for update;
 if p_action='prepare' and ((p_body->>'expectedRevision')::bigint is distinct from s.revision
  or (p_body->>'expectedConfigRevision')::bigint is distinct from s.team_config_revision) then raise exception 'pk_changed';end if;
 if p_action='cancel' and i.pk_id is not null and i.id is distinct from (p_body->>'expectedPreparationId')::uuid then raise exception 'pk_changed';end if;
 if p_action='cancel' then
  if i.pk_id is not null then perform famo_private.live_pk_media_preparation_retire(s.id,'cancelled');end if;
 else
  at_time=(p_body->'authority'->>'at')::timestamptz;obs=p_body->'authority'->'sources';
  invalid=not eligible or s.state is distinct from 'media_pending' or s.result is not null or s.closed_at is not null or s.starts_at is not null or s.ends_at is not null
   or s.setup_until is null or s.setup_until<=clock_timestamp() or s.team_countdown_id is null or s.team_countdown_until is null
   or s.team_countdown_until>clock_timestamp() or s.unified_lobby and s.lobby_phase is distinct from 'ready'
   or at_time is null or at_time<clock_timestamp()-interval '5 seconds' or at_time>clock_timestamp()+interval '1 second'
   or jsonb_typeof(obs) is distinct from 'array';
  if not invalid then
   invalid=jsonb_array_length(obs)<>4 or (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4
    and count(*) filter(where team_side='A')=2 and count(*) filter(where team_side='B')=2 and bool_and(status='accepted')
    from famo_private.live_pk_team_slots where pk_id=s.id) is distinct from true;
  end if;
  select jsonb_agg(broadcast_id order by slot),jsonb_agg(jsonb_build_object('slot',slot,'side',team_side,'hostId',host_id,
   'broadcastId',broadcast_id,'hostSid',host_sid,'identity',host_identity,'contextGeneration',context_generation) order by slot)
   into bids,roster from famo_private.live_pk_team_slots where pk_id=s.id;
  contract=jsonb_build_object('pkId',s.id,'mode',s.mode,'revision',s.revision,'configRevision',s.team_config_revision,
   'readyRevision',s.revision-1,'countdownId',s.team_countdown_id,'roster',roster);
  if not invalid then
   for q in select z.*,m.identity current_identity,c.generation current_generation,c.phase current_phase,
    m.admitted current_admitted,m.media_suspended current_suspended,m.role current_role
    from famo_private.live_pk_team_slots z left join famo_private.broadcast_members m on m.broadcast_id=z.broadcast_id and m.user_id=z.host_id
    left join famo_private.broadcast_contexts c on c.actor_id=z.host_id and c.broadcast_id=z.broadcast_id where z.pk_id=s.id order by z.slot loop
    select value into o from jsonb_array_elements(obs) where value->>'broadcastId'=q.broadcast_id::text;
    if o is null or (select count(*) from jsonb_array_elements(obs) where value->>'broadcastId'=q.broadcast_id::text)<>1
     or o->>'hostSid' is distinct from q.host_sid or o->>'identity' is distinct from q.host_identity
     or q.host_identity is distinct from q.current_identity or q.context_generation is distinct from q.current_generation
     or q.current_phase is distinct from 'active' or q.current_role is distinct from 'host' or q.current_admitted is distinct from true
     or q.current_suspended is distinct from false or q.waiting_reason is not null or q.ready_at is null
     or q.source_observed_at is null or q.source_observed_at<clock_timestamp()-interval '5 seconds'
     or q.ready_contract is distinct from jsonb_build_object('revision',s.revision-1,'configRevision',s.team_config_revision,
      'hostSid',q.host_sid,'identity',q.host_identity,'contextGeneration',q.context_generation)
     or not coalesce(famo_private.live_pk_team_eligible(q.host_id,q.broadcast_id),false)
     or exists(select 1 from famo_private.live_pk_team_slots z where z.pk_id=s.id and not coalesce(famo_private.live_pk_team_eligible(q.host_id,z.broadcast_id),false))
     or not exists(select 1 from famo_private.live_pk_reservations where pk_id=s.id and broadcast_id=q.broadcast_id)
     or exists(select 1 from famo_private.live_pk_reservations where pk_id<>s.id and broadcast_id=q.broadcast_id)
     or jsonb_typeof(o->'publications') is distinct from 'array' then invalid=true;exit;end if;
    if jsonb_array_length(o->'publications')<1 or jsonb_array_length(o->'publications')>3
     or exists(select 1 from jsonb_array_elements(o->'publications') t where t->>'sid' is null or t->>'sid' !~ '^TR_[A-Za-z0-9_-]{1,128}$')
     or (select count(distinct t->>'sid') from jsonb_array_elements(o->'publications') t)<>jsonb_array_length(o->'publications') then invalid=true;exit;end if;
   end loop;
  end if;
  if i.pk_id is not null then
   select * into e from famo_private.pk_shared_exports where id=i.export_id for update;
   invalid=invalid or i.state<>'PREPARED' or i.expires_at<=clock_timestamp() or i.authority is distinct from contract
    or i.source_observations is distinct from obs or e.state is distinct from 'OPEN' or e.team_authority is distinct from contract
    or exists(select 1 from famo_private.pk_shared_sources where export_id=e.id and (state<>'EMPTY' or source_epoch<>1 or operation_id is not null))
    or (select count(*) from famo_private.pk_shared_observers where export_id=e.id and state='RESERVED' and role='HOST')<>4
    or exists(select 1 from famo_private.pk_shared_operations where export_id=e.id);
   if invalid then perform famo_private.live_pk_media_preparation_retire(s.id,'authority_changed');
   else prepared=true;end if;
  elsif not invalid and p_action='prepare' then
   if exists(select 1 from famo_private.live_pk_media_preparations where request_id=(p_body->>'requestId')::uuid) then raise exception 'pk_request_conflict';end if;
   registration=famo_private.pk_shared_team_registration_authority(jsonb_build_object('pkId',s.id,'rosterRevision',s.revision,'configRevision',s.team_config_revision,'broadcasts',bids));
   select * into e from jsonb_populate_record(null::famo_private.pk_shared_exports,public.pk_shared_control('register',registration-'teamAuthority'));
   scope=jsonb_build_object('exportId',e.id,'pkId',s.id,'generation',e.generation,'rosterRevision',s.revision);
   insert into famo_private.live_pk_media_preparations(pk_id,request_id,actor_id,export_id,authority,source_observations,state,expires_at)
    values(s.id,(p_body->>'requestId')::uuid,p_actor,e.id,contract,obs,'PREPARED',s.setup_until) returning * into i;
   for q in select * from famo_private.live_pk_team_slots where pk_id=s.id order by slot loop
    perform public.pk_shared_control('reserve',scope||jsonb_build_object('actorId',q.host_id,'contextGeneration',q.context_generation));
   end loop;
   prepared=true;
  elsif invalid and p_action='prepare' then raise exception 'pk_preparation_unavailable';end if;
 end if;
 select * into i from famo_private.live_pk_media_preparations where pk_id=s.id;
 -- No SID/publication/room/export/observer identities are returned to clients.
 answer=jsonb_build_object('version',1,'pkId',s.id,'preparationId',i.id,'state',coalesce(i.state,'UNPREPARED'),'prepared',prepared,
  'canPrepare',i.pk_id is null and not invalid and p_actor=s.invited_by,'canCancel',coalesce(i.state='PREPARED' and p_actor=s.invited_by,false),
  'validForMs',case when prepared then greatest(0,least(3000,extract(epoch from(i.expires_at-clock_timestamp()))*1000)) else 0 end,
  'rosterRevision',s.revision,'configRevision',s.team_config_revision,'media','disabled','battle','not_started','scoring','inactive');
 if p_action<>'read' and prior.request_id is null then
  insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response)
   values(p_actor,(p_body->>'requestId')::uuid,command_name,p_body-'authority',jsonb_build_object('pkId',s.id,'preparationId',i.id));
 end if;
 -- Replays revalidate current authority; never replay an old PREPARED response.
 return answer;
end$$;
revoke all on function public.live_pk_media_preparation(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.live_pk_media_preparation(uuid,text,jsonb) to service_role;
comment on table famo_private.live_pk_media_preparations is 'D2 inert intent referencing Stage 1A resources. No provider/publication permission. Expired reservations require targeted read/cancel; no timeout releases ambiguous fences.';
-- Existing lifecycle decisions invalidate only the linked D2 reservation plan.
create function famo_private.live_pk_media_preparation_session_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.mode='team2v2' and exists(select 1 from famo_private.live_pk_media_preparations where pk_id=new.id)
  and (new.state is distinct from 'media_pending' or new.result is not null or new.closed_at is not null
   or new.revision is distinct from old.revision or new.team_config_revision is distinct from old.team_config_revision
   or new.setup_until<=clock_timestamp()) then
  perform famo_private.live_pk_media_preparation_retire(new.id,'authority_changed');
 end if;
 return new;
end$$;
revoke all on function famo_private.live_pk_media_preparation_session_changed() from public,anon,authenticated,service_role;
create trigger live_pk_media_preparation_invalidation after update of state,revision,team_config_revision,result,closed_at,setup_until
 on famo_private.live_pk_sessions for each row execute function famo_private.live_pk_media_preparation_session_changed();
commit;

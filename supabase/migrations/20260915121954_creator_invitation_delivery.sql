-- Only a per-user invalidation signal is exposed; invitation details remain private.
create table public.creator_invitation_signals (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 revision uuid not null default gen_random_uuid(), updated_at timestamptz not null default now()
);
alter table public.creator_invitation_signals enable row level security;
revoke all on public.creator_invitation_signals from public,anon,authenticated;
grant select on public.creator_invitation_signals to authenticated;
create policy creator_invitation_signals_self on public.creator_invitation_signals for select to authenticated using ((select auth.uid())=user_id);
alter publication supabase_realtime add table public.creator_invitation_signals;

create function famo_private.signal_creator_invitation() returns trigger language plpgsql security definer set search_path='' as $$
declare v_session uuid; v_host uuid; v_recipient uuid;
begin
 if tg_table_name='collaboration_sessions' then v_session:=new.id;
 else v_session:=new.session_id; end if;
 select host_id into v_host from famo_private.collaboration_sessions where id=v_session;
 -- All relevant devices refresh the authoritative API snapshot, never trust event content.
 for v_recipient in select v_host union select recipient_id from famo_private.collaboration_invitations where session_id=v_session union select user_id from famo_private.collaboration_members where session_id=v_session order by 1 loop
  insert into public.creator_invitation_signals(user_id) values(v_recipient)
   on conflict(user_id) do update set revision=gen_random_uuid(),updated_at=now();
 end loop;
 return new;
end; $$;
revoke all on function famo_private.signal_creator_invitation() from public,anon,authenticated;
create trigger collaboration_invitation_signal after insert or update on famo_private.collaboration_invitations for each row execute function famo_private.signal_creator_invitation();
create trigger collaboration_member_signal after insert or update on famo_private.collaboration_members for each row execute function famo_private.signal_creator_invitation();
create trigger collaboration_session_signal after update on famo_private.collaboration_sessions for each row execute function famo_private.signal_creator_invitation();

create or replace function famo_private.collaboration_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare s famo_private.collaboration_sessions; m famo_private.collaboration_members; v_id uuid; v_target uuid;
 v_inv famo_private.collaboration_invitations; v_seat int; v_result jsonb; v_count int; v_query text; v_filter text; v_offset int;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'collaboration_auth_required'; end if;
 if p_action<>'ack' then
  insert into famo_private.collaboration_limits values(p_actor,now(),1)
  on conflict(actor) do update set count=case when collaboration_limits.window_at<now()-interval '1 minute' then 1 else collaboration_limits.count+1 end,
   window_at=case when collaboration_limits.window_at<now()-interval '1 minute' then now() else collaboration_limits.window_at end returning count into v_count;
  if v_count>120 then raise exception 'collaboration_rate_limit'; end if;
 end if;
 if p_action='creator' then
  insert into famo_private.creator_profiles(user_id) values(p_actor) on conflict do nothing;
  return jsonb_build_object('creator',true);
 end if;
 if p_action='search' then
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required'; end if;
  v_query:=left(btrim(coalesce(p_body->>'query','')),80); v_filter:=coalesce(p_body->>'filter','all');
  v_offset:=greatest(0,least(1000,coalesce((p_body->>'offset')::int,0)));
  if length(v_query)<2 then return jsonb_build_object('users','[]'::jsonb); end if;
  if v_filter not in ('all','online','recent','verified','creators') then raise exception 'collaboration_invalid_action'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
   select p.id,p.profile_id,p.name,p.avatar_url,p.verified,
    coalesce(p.last_seen_at,p.last_seen)>now()-interval '2 minutes' as online,
    coalesce(p.last_seen_at,p.last_seen)>now()-interval '7 days' as recently_active,
    exists(select 1 from famo_private.creator_profiles c where c.user_id=p.id) as creator
   from public.profiles p where p.id<>p_actor and famo_private.collaboration_allowed(p_actor,p.id) and famo_private.quality_complete(p.id)
   and (strpos(lower(p.name),lower(v_query))>0 or p.profile_id::text=replace(v_query,'#',''))
   and (v_filter<>'verified' or p.verified is true)
   and (v_filter<>'online' or coalesce(p.last_seen_at,p.last_seen)>now()-interval '2 minutes')
   and (v_filter<>'recent' or coalesce(p.last_seen_at,p.last_seen)>now()-interval '7 days')
   and (v_filter<>'creators' or exists(select 1 from famo_private.creator_profiles c where c.user_id=p.id))
   order by p.profile_id limit 20 offset v_offset
  ) x;
  return jsonb_build_object('users',v_result);
 end if;
 if p_action='discover' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
   select c.id,c.title,c.kind,c.started_at,p.name,p.avatar_url,
    (select count(*) from famo_private.collaboration_members cm where cm.session_id=c.id and cm.status='joined' and cm.seat>0) as guests
   from famo_private.collaboration_sessions c join public.profiles p on p.id=c.host_id
   where c.visibility='public' and c.status='started' and c.expires_at>now()
   and famo_private.collaboration_allowed(p_actor,c.host_id)
   order by c.started_at desc,c.id limit 30
  ) x; return jsonb_build_object('sessions',v_result);
 end if;
 if p_action='invitations' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
   select i.id,i.session_id,c.title,p.name,p.avatar_url,i.created_at,i.expires_at, least(i.expires_at,c.expires_at) as valid_until,
    case when i.status='revoked' then 'cancelled' when i.status<>'pending' then i.status when c.status='ended' then 'cancelled' when least(i.expires_at,c.expires_at)<=now() then 'expired' else 'pending' end as status from famo_private.collaboration_invitations i
   join famo_private.collaboration_sessions c on c.id=i.session_id join public.profiles p on p.id=c.host_id
   where i.recipient_id=p_actor and (p_body->>'history'='true' or (i.status='pending' and i.expires_at>now() and c.expires_at>now() and c.status<>'ended'))
   and famo_private.collaboration_allowed(p_actor,c.host_id) order by i.created_at desc limit 100
  ) x;return jsonb_build_object('invitations',v_result);
 end if;
 if p_action='mine' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
   select id,title,status,outcome,visibility from famo_private.collaboration_sessions where host_id=p_actor and outcome is distinct from 'discarded' order by created_at desc limit 20
  ) x; return jsonb_build_object('sessions',v_result);
 end if;
 if p_action='create' then
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required'; end if;
  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'collaboration_creator_required'; end if;
  -- Serializes concurrent creates for this host without changing profiles.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,718));
  select * into s from famo_private.collaboration_sessions where host_id=p_actor and request_id=(p_body->>'requestId')::uuid;
  if not found then
   if exists(select 1 from famo_private.collaboration_sessions where host_id=p_actor and status<>'ended') then raise exception 'collaboration_already_active'; end if;
   insert into famo_private.collaboration_sessions(host_id,title,visibility,request_id) values(p_actor,p_body->>'title',p_body->>'visibility',(p_body->>'requestId')::uuid) returning * into s;
   insert into famo_private.collaboration_members(session_id,user_id,seat) values(s.id,p_actor,0);
  end if;
 else
  v_id:=(p_body->>'sessionId')::uuid;
  select * into s from famo_private.collaboration_sessions where id=v_id for update;
  if not found then raise exception 'collaboration_unavailable'; end if;
 end if;
 if not famo_private.collaboration_allowed(p_actor,s.host_id) then raise exception 'collaboration_unavailable'; end if;
 select * into m from famo_private.collaboration_members where session_id=s.id and user_id=p_actor;
 select * into v_inv from famo_private.collaboration_invitations where session_id=s.id and recipient_id=p_actor;
 if s.host_id<>p_actor and (m.status='removed' or
  (s.visibility='private' and coalesce(m.status,'')<>'joined' and not (p_action='decline' and v_inv.status='declined') and not(coalesce(v_inv.status,'')='pending' and v_inv.expires_at>now()))) then raise exception 'collaboration_unavailable'; end if;
 if s.expires_at<=now() and s.status<>'ended' then
  update famo_private.collaboration_sessions set status='ended',ended_at=now() where id=s.id returning * into s;
  insert into famo_private.collaboration_media_jobs(session_id,action,identities) select s.id,'end',coalesce(array_agg(identity::text),'{}') from famo_private.collaboration_members where session_id=s.id;
 end if;
 if p_action in ('start','invite','cancel','mute','remove','end','outcome') and s.host_id<>p_actor then raise exception 'collaboration_host_required'; end if;
 if s.status='ended' and p_action not in ('read','ack','end','outcome','leave') then raise exception 'collaboration_ended'; end if;
 if p_action='start' then update famo_private.collaboration_sessions set status='started',started_at=coalesce(started_at,now()) where id=s.id returning * into s;
 elsif p_action='invite' then
  v_target:=(p_body->>'target')::uuid;
  if v_target=p_actor or not famo_private.collaboration_allowed(p_actor,v_target) or not famo_private.quality_complete(v_target) then raise exception 'collaboration_target_invalid'; end if;
  if exists(select 1 from famo_private.collaboration_members where session_id=s.id and user_id=v_target and status='removed') then raise exception 'collaboration_target_invalid'; end if;
  if (select count(*) from famo_private.collaboration_invitations where session_id=s.id)>=40 and not exists(select 1 from famo_private.collaboration_invitations where session_id=s.id and recipient_id=v_target) then raise exception 'collaboration_rate_limit'; end if;
  if exists(select 1 from famo_private.collaboration_invitations where session_id=s.id and recipient_id=v_target and status<>'pending' and expires_at>now()) then raise exception 'collaboration_invitation_answered'; end if;
  insert into famo_private.collaboration_invitations(session_id,recipient_id) values(s.id,v_target) on conflict(session_id,recipient_id) do update set id=gen_random_uuid(),status='pending',created_at=now(),expires_at=now()+interval '30 minutes' where collaboration_invitations.expires_at<=now();
 elsif p_action='cancel' then
  update famo_private.collaboration_invitations set status='revoked' where session_id=s.id and id=(p_body->>'invitationId')::uuid and status='pending';
  if not found and not exists(select 1 from famo_private.collaboration_invitations where session_id=s.id and id=(p_body->>'invitationId')::uuid and status='revoked') then raise exception 'collaboration_invitation_answered'; end if;
 elsif p_action='decline' then
  if v_inv.id is null or v_inv.id<>(p_body->>'invitationId')::uuid or v_inv.expires_at<=now() or v_inv.status not in ('pending','declined') then raise exception 'collaboration_invitation_expired'; end if;
  update famo_private.collaboration_invitations set status='declined' where id=v_inv.id;
 elsif p_action in ('accept','join') then
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required'; end if;
  if p_action='accept' and (v_inv.id is null or v_inv.id is distinct from (p_body->>'invitationId')::uuid or v_inv.expires_at<=now() or v_inv.status not in ('pending','accepted')) then raise exception 'collaboration_invitation_expired'; end if;
  if s.visibility='private' and s.host_id<>p_actor and coalesce(m.status,'')<>'joined' and p_action<>'accept' then raise exception 'collaboration_invitation_required'; end if;
  if exists(select 1 from famo_private.collaboration_members a where a.session_id=s.id and a.status='joined' and not famo_private.collaboration_allowed(p_actor,a.user_id)) then raise exception 'collaboration_unavailable'; end if;
  if coalesce(m.status,'')<>'joined' then
   select seat into v_seat from generate_series(1,4) seat where not exists(select 1 from famo_private.collaboration_members a where a.session_id=s.id and a.status='joined' and a.seat=seat.seat) order by seat limit 1;
   if v_seat is null then raise exception 'collaboration_full'; end if;
   insert into famo_private.collaboration_members(session_id,user_id,seat) values(s.id,p_actor,v_seat)
   on conflict(session_id,user_id) do update set seat=excluded.seat,status='joined',identity=gen_random_uuid(),joined_at=now();
  end if;
  if p_action='accept' then update famo_private.collaboration_invitations set status='accepted' where id=v_inv.id; end if;
 elsif p_action in ('mute','remove','leave') then
  v_target:=case when p_action='leave' then p_actor else (p_body->>'target')::uuid end;
  if v_target=s.host_id then raise exception 'collaboration_host_must_end'; end if;
  select * into m from famo_private.collaboration_members where session_id=s.id and user_id=v_target;
  if not found or m.status<>'joined' then raise exception 'collaboration_target_invalid'; end if;
  if p_action='mute' then
   update famo_private.collaboration_members set muted=true,identity=gen_random_uuid() where session_id=s.id and user_id=v_target;
  else
   update famo_private.collaboration_members set status=case when p_action='remove' then 'removed' else 'left' end where session_id=s.id and user_id=v_target;
  end if;
  insert into famo_private.collaboration_media_jobs(session_id,action,identities) values(s.id,case when p_action='mute' then 'mute' else 'remove' end,array[m.identity::text]);
 elsif p_action='end' then
  if s.status<>'ended' then
   update famo_private.collaboration_sessions set status='ended',ended_at=now() where id=s.id returning * into s;
   update famo_private.collaboration_invitations set status='revoked' where session_id=s.id and status='pending';
   insert into famo_private.collaboration_media_jobs(session_id,action,identities) select s.id,'end',coalesce(array_agg(identity::text),'{}') from famo_private.collaboration_members where session_id=s.id;
  end if;
 elsif p_action='outcome' then
  if s.status<>'ended' then raise exception 'collaboration_not_ended'; end if;
  if p_body->>'outcome' not in ('draft','discarded') then raise exception 'collaboration_invalid_action'; end if;
  update famo_private.collaboration_sessions set outcome=p_body->>'outcome' where id=s.id returning * into s;
 elsif p_action='ack' then
  update famo_private.collaboration_media_jobs set delivered_at=now() where session_id=s.id and id=(p_body->>'jobId')::uuid;
 elsif p_action not in ('create','read') then raise exception 'collaboration_invalid_action';
 end if;
 select * into m from famo_private.collaboration_members where session_id=s.id and user_id=p_actor;
 return jsonb_build_object('session',to_jsonb(s)-'request_id','self',to_jsonb(m),
  'members',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'identity',a.identity,'seat',a.seat,'muted',a.muted,'name',p.name,'avatar_url',p.avatar_url) order by a.seat),'[]') from famo_private.collaboration_members a join public.profiles p on p.id=a.user_id where a.session_id=s.id and a.status='joined' and famo_private.collaboration_allowed(s.host_id,a.user_id)),
  'invitations',case when s.host_id=p_actor then (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'recipient_id',i.recipient_id,'name',p.name,'created_at',i.created_at,'expires_at',i.expires_at,'valid_until',least(i.expires_at,s.expires_at),
   'status',case when i.status='revoked' then 'cancelled' when i.status<>'pending' then i.status when s.status='ended' then 'cancelled' when least(i.expires_at,s.expires_at)<=now() then 'expired' else 'pending' end) order by i.created_at desc),'[]') from famo_private.collaboration_invitations i join public.profiles p on p.id=i.recipient_id where i.session_id=s.id) else '[]'::jsonb end,
  'jobs',(select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at),'[]') from famo_private.collaboration_media_jobs j where j.session_id=s.id and j.delivered_at is null));
end;
$$;

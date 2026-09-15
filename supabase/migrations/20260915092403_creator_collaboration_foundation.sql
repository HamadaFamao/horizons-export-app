-- Creator Collaboration Phase 1. Additive; no Rooms/Family/publishing changes.
create table famo_private.creator_profiles (
 user_id uuid primary key references public.profiles(id), created_at timestamptz not null default now()
);
create table famo_private.collaboration_sessions (
 id uuid primary key default gen_random_uuid(), host_id uuid not null references public.profiles(id),
 kind text not null default 'podcast' check(kind in ('podcast')), title text not null check(length(btrim(title)) between 1 and 120),
 visibility text not null check(visibility in ('public','private','unlisted')),
 status text not null default 'preparing' check(status in ('preparing','started','ended')),
 outcome text check(outcome in ('draft','discarded')), request_id uuid not null,
 created_at timestamptz not null default now(), started_at timestamptz, ended_at timestamptz,
 expires_at timestamptz not null default (now()+interval '4 hours'), unique(host_id,request_id)
);
create unique index collaboration_host_active on famo_private.collaboration_sessions(host_id) where status<>'ended';
create index collaboration_discovery on famo_private.collaboration_sessions(started_at desc,id) where visibility='public' and status='started';
create table famo_private.collaboration_members (
 session_id uuid not null references famo_private.collaboration_sessions(id), user_id uuid not null references public.profiles(id),
 identity uuid not null default gen_random_uuid(), seat smallint not null check(seat between 0 and 4),
 status text not null default 'joined' check(status in ('joined','left','removed')), muted boolean not null default false,
 joined_at timestamptz not null default now(), primary key(session_id,user_id), unique(identity)
);
create unique index collaboration_occupied_seat on famo_private.collaboration_members(session_id,seat) where status='joined';
create index collaboration_member_user on famo_private.collaboration_members(user_id,session_id);
create table famo_private.collaboration_invitations (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references famo_private.collaboration_sessions(id),
 recipient_id uuid not null references public.profiles(id), status text not null default 'pending' check(status in ('pending','accepted','declined','revoked')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default(now()+interval '30 minutes'),
 unique(session_id,recipient_id)
);
create index collaboration_invitation_recipient on famo_private.collaboration_invitations(recipient_id,status,expires_at);
create table famo_private.collaboration_media_jobs (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references famo_private.collaboration_sessions(id),
 action text not null check(action in ('mute','remove','end')), identities text[] not null,
 created_at timestamptz not null default now(), delivered_at timestamptz
);
create index collaboration_pending_jobs on famo_private.collaboration_media_jobs(session_id,created_at) where delivered_at is null;
create table famo_private.collaboration_limits (
 actor uuid primary key references public.profiles(id), window_at timestamptz not null, count integer not null
);
alter table famo_private.creator_profiles enable row level security;
alter table famo_private.collaboration_sessions enable row level security;
alter table famo_private.collaboration_members enable row level security;
alter table famo_private.collaboration_invitations enable row level security;
alter table famo_private.collaboration_media_jobs enable row level security;
alter table famo_private.collaboration_limits enable row level security;
revoke all on famo_private.creator_profiles,famo_private.collaboration_sessions,famo_private.collaboration_members,famo_private.collaboration_invitations,famo_private.collaboration_media_jobs,famo_private.collaboration_limits from public,anon,authenticated;

create function famo_private.collaboration_allowed(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from public.blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a))
 and exists(select 1 from public.profiles where id=b and not coalesce(is_blocked,false));
$$;
revoke all on function famo_private.collaboration_allowed(uuid,uuid) from public,anon,authenticated;

-- Trusted actor must be derived by Edge getUser, never forwarded from browser JSON.
create function famo_private.collaboration_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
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
   select i.id,i.session_id,c.title,p.name,p.avatar_url,i.expires_at from famo_private.collaboration_invitations i
   join famo_private.collaboration_sessions c on c.id=i.session_id join public.profiles p on p.id=c.host_id
   where i.recipient_id=p_actor and i.status='pending' and i.expires_at>now() and c.expires_at>now() and c.status<>'ended'
   and famo_private.collaboration_allowed(p_actor,c.host_id) order by i.created_at desc limit 30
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
 if p_action in ('start','invite','mute','remove','end','outcome') and s.host_id<>p_actor then raise exception 'collaboration_host_required'; end if;
 if s.status='ended' and p_action not in ('read','ack','end','outcome','leave') then raise exception 'collaboration_ended'; end if;
 if p_action='start' then update famo_private.collaboration_sessions set status='started',started_at=coalesce(started_at,now()) where id=s.id returning * into s;
 elsif p_action='invite' then
  v_target:=(p_body->>'target')::uuid;
  if v_target=p_actor or not famo_private.collaboration_allowed(p_actor,v_target) or not famo_private.quality_complete(v_target) then raise exception 'collaboration_target_invalid'; end if;
  if exists(select 1 from famo_private.collaboration_members where session_id=s.id and user_id=v_target and status='removed') then raise exception 'collaboration_target_invalid'; end if;
  if (select count(*) from famo_private.collaboration_invitations where session_id=s.id)>=40 and not exists(select 1 from famo_private.collaboration_invitations where session_id=s.id and recipient_id=v_target) then raise exception 'collaboration_rate_limit'; end if;
  if exists(select 1 from famo_private.collaboration_invitations where session_id=s.id and recipient_id=v_target and status<>'pending' and expires_at>now()) then raise exception 'collaboration_invitation_answered'; end if;
  insert into famo_private.collaboration_invitations(session_id,recipient_id) values(s.id,v_target) on conflict(session_id,recipient_id) do update set id=gen_random_uuid(),status='pending',created_at=now(),expires_at=now()+interval '30 minutes' where collaboration_invitations.expires_at<=now();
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
  'jobs',(select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at),'[]') from famo_private.collaboration_media_jobs j where j.session_id=s.id and j.delivered_at is null));
end;
$$;
revoke all on function famo_private.collaboration_api(uuid,text,jsonb) from public,anon,authenticated;
grant usage on schema famo_private to service_role;
grant execute on function famo_private.collaboration_api(uuid,text,jsonb) to service_role;
create function public.creator_collaboration_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select famo_private.collaboration_api(p_actor,p_action,p_body);$$;
revoke all on function public.creator_collaboration_gateway(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.creator_collaboration_gateway(uuid,text,jsonb) to service_role;
comment on function public.creator_collaboration_gateway(uuid,text,jsonb) is 'Service-only Creator Collaboration gateway. Edge must derive p_actor from verified getUser. No browser execution.';

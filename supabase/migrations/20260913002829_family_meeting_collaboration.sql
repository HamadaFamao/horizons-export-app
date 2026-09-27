-- Meeting-only host authority. Presence comes exclusively from the verified LiveKit roster.
create function famo_private.family_meeting_can_host(p_actor uuid,p_family_id uuid,p_connected uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(famo_private.family_role(p_family_id,p_actor)='leader' or
    (famo_private.family_role(p_family_id,p_actor)='moderator' and p_connected is not null
     and (p_actor=any(p_connected) or not exists(select 1 from famo_private.family_meetings where family_id=p_family_id and ended_at is null))
     and not exists(select 1 from famo_private.family_meeting_participants p join famo_private.family_meetings m on m.id=p.meeting_id where m.family_id=p_family_id and m.ended_at is null and p.user_id=p_actor and p.removed_at is not null)
     and not exists(select 1 from public.agencies where id=p_family_id and owner_user_id=any(p_connected))),false);
$$;
revoke all on function famo_private.family_meeting_can_host(uuid,uuid,uuid[]) from public,anon,authenticated;

create function famo_private.family_meeting_host_state(p_family_id uuid, p_action text default 'read', p_meeting_id uuid default null, p_target_user_id uuid default null, p_host boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_role text; v_family_name text;
  v_meeting famo_private.family_meetings%rowtype;
  v_self famo_private.family_meeting_participants%rowtype;
  v_participants jsonb; v_join boolean := false;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_action is null or p_action not in ('read','start','join','leave','end','mute','remove','heartbeat') then raise exception 'meeting_action_invalid'; end if;
  -- Serializes start/end/join/moderation with ownership changes on this Family.
  if p_action <> 'read' then perform 1 from public.agencies where id=p_family_id for update; end if;
  v_role := famo_private.family_role(p_family_id,v_user);
  if v_role is null then raise exception 'family_membership_required'; end if;
  select name into v_family_name from public.agencies where id=p_family_id;
  if p_action in ('start','end','mute','remove') and not (v_role='leader' or (v_role='moderator' and p_host)) then raise exception 'family_leader_required'; end if;
  select * into v_meeting from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
  if p_action = 'start' then
    if v_meeting.id is null then
      insert into famo_private.family_meetings(family_id,started_by) values(p_family_id,v_user) returning * into v_meeting;
    end if;
    v_join := true;
  elsif p_action <> 'read' then
    if v_meeting.id is null or p_meeting_id is distinct from v_meeting.id then raise exception 'meeting_changed'; end if;
    if p_action = 'join' then v_join := true;
    elsif p_action = 'leave' then
      update famo_private.family_meeting_participants set left_at=now() where meeting_id=v_meeting.id and user_id=v_user;
    elsif p_action = 'heartbeat' then
      update famo_private.family_meeting_participants set last_seen_at=now()
      where meeting_id=v_meeting.id and user_id=v_user and left_at is null and removed_at is null and last_seen_at > now()-interval '90 seconds';
    elsif p_action = 'end' then
      update famo_private.family_meetings set ended_at=now() where id=v_meeting.id;
      update famo_private.family_meeting_participants set left_at=coalesce(left_at,now()) where meeting_id=v_meeting.id;
      v_meeting := null;
    elsif p_action in ('mute','remove') then
      if p_target_user_id is null or p_target_user_id=v_user or (v_role='moderator' and famo_private.family_role(p_family_id,p_target_user_id)='leader') then raise exception 'meeting_target_invalid'; end if;
      if famo_private.family_role(p_family_id,p_target_user_id) is null then raise exception 'meeting_target_invalid'; end if;
      update famo_private.family_meeting_participants
        set muted_by_leader=case when p_action='mute' then true else muted_by_leader end,
            removed_at=case when p_action='remove' then now() else removed_at end,
            left_at=case when p_action='remove' then now() else left_at end
      where meeting_id=v_meeting.id and user_id=p_target_user_id and removed_at is null and left_at is null and last_seen_at > now()-interval '90 seconds';
      if not found then raise exception 'meeting_target_invalid'; end if;
    end if;
  end if;
  if v_join then
    if exists(select 1 from famo_private.family_meeting_participants where meeting_id=v_meeting.id and user_id=v_user and removed_at is not null) then raise exception 'meeting_removed'; end if;
    insert into famo_private.family_meeting_participants(meeting_id,user_id) values(v_meeting.id,v_user)
    on conflict(meeting_id,user_id) do update set left_at=null,last_seen_at=now();
  end if;
  select * into v_self from famo_private.family_meeting_participants where meeting_id=v_meeting.id and user_id=v_user;
  select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'profile_id',u.profile_id,'name',u.name,'avatar_url',u.avatar_url,
    'role',famo_private.family_role(p_family_id,p.user_id),'muted_by_leader',p.muted_by_leader)
    order by (famo_private.family_role(p_family_id,p.user_id)='leader') desc,p.joined_at,p.user_id),'[]'::jsonb)
  into v_participants from famo_private.family_meeting_participants p join public.profiles u on u.id=p.user_id
  where p.meeting_id=v_meeting.id and p.left_at is null and p.removed_at is null and p.last_seen_at > now()-interval '90 seconds'
    and famo_private.family_role(p_family_id,p.user_id) is not null;
  return jsonb_build_object('family_id',p_family_id,'family_name',v_family_name,'role',v_role,'can_manage',(v_role='leader' or (v_role='moderator' and p_host)),
    'meeting',case when v_meeting.id is null then null else jsonb_build_object('id',v_meeting.id,'title',v_meeting.title,'started_at',v_meeting.started_at) end,
    'participants',v_participants,'self',jsonb_build_object('joined',coalesce(v_self.user_id is not null and v_self.left_at is null and v_self.removed_at is null and v_self.last_seen_at > now()-interval '90 seconds',false),
    'removed',v_self.removed_at is not null));
end;
$$;
revoke all on function famo_private.family_meeting_host_state(uuid,text,uuid,uuid,boolean) from public,anon,authenticated;

create or replace function famo_private.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_claims text := current_setting('request.jwt.claims',true); v_state jsonb; v_jobs jsonb; v_targets uuid[]; v_host boolean;
begin
  if coalesce(v_claims::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'role','authenticated')::text,true);
  if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
  -- All mutations share the same Family lock as ownership changes.
  perform 1 from public.agencies where id=p_family_id for update;
  v_host := famo_private.family_meeting_can_host(p_actor,p_family_id,p_connected);
  delete from famo_private.family_meeting_media_actions where family_id=p_family_id and id=any(p_ack);
  if p_action='sync' then
    update famo_private.family_meeting_participants p set last_seen_at=now()
    from famo_private.family_meetings m where p.meeting_id=m.id and m.id=p_meeting_id and m.family_id=p_family_id and m.ended_at is null
      and p.user_id=any(p_connected) and p.left_at is null and p.removed_at is null and famo_private.family_role(p_family_id,p.user_id) is not null;
  end if;
  v_state := famo_private.family_meeting_host_state(p_family_id,case when p_action='sync' then 'read' else p_action end,p_meeting_id,p_target_user_id,v_host);
  if p_action in ('mute','remove','end') then
    if p_action='end' then
      select coalesce(array_agg(user_id),'{}') into v_targets from famo_private.family_meeting_participants where meeting_id=p_meeting_id;
    else v_targets := array[p_target_user_id]; end if;
    insert into famo_private.family_meeting_media_actions(family_id,meeting_id,action,targets) values(p_family_id,p_meeting_id,p_action,v_targets);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'meeting_id',meeting_id,'action',action,'targets',targets) order by created_at,id),'[]')
    into v_jobs from famo_private.family_meeting_media_actions where family_id=p_family_id;
  perform set_config('request.jwt.claims',coalesce(v_claims,''),true);
  return jsonb_build_object('state',v_state,'jobs',v_jobs);
end;
$$;

create or replace function public.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_gateway(p_actor,p_family_id,p_action,p_meeting_id,p_target_user_id,p_ack,p_connected);
$$;

alter table famo_private.family_meeting_screen_grants alter column invited_by drop not null;
alter table famo_private.family_meeting_screen_grants drop constraint family_meeting_screen_grants_status_check;
alter table famo_private.family_meeting_screen_grants add constraint family_meeting_screen_grants_status_check check(status in ('requested','pending','accepted','stopped'));
create unique index family_screen_one_request_per_member on famo_private.family_meeting_screen_grants(meeting_id,user_id) where status='requested';

create table famo_private.family_meeting_files (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.agencies(id) on delete cascade,
  meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
  uploaded_by uuid references public.profiles(id) on delete set null,
  name text not null check(length(name) between 1 and 180),
  size bigint not null check(size between 1 and 26214400),
  storage_key text not null unique,
  created_at timestamptz not null default clock_timestamp(),
  ready_at timestamptz
);
create index on famo_private.family_meeting_files(family_id,meeting_id,created_at);
create index on famo_private.family_meeting_files(meeting_id);
create index on famo_private.family_meeting_files(uploaded_by);
alter table famo_private.family_meeting_files enable row level security;
revoke all on famo_private.family_meeting_files from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit) values('family-meeting-files','family-meeting-files',false,26214400) on conflict(id) do nothing;
create function famo_private.family_meeting_upload_allowed(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from famo_private.family_meeting_files f
    join famo_private.family_meetings m on m.id=f.meeting_id
    join famo_private.family_meeting_participants p on p.meeting_id=m.id and p.user_id=(select auth.uid())
    where f.storage_key=p_key and f.uploaded_by=(select auth.uid()) and f.ready_at is null
      and f.created_at>now()-interval '15 minutes' and m.ended_at is null
      and p.left_at is null and p.removed_at is null and p.last_seen_at>now()-interval '90 seconds'
      and famo_private.family_role(f.family_id,(select auth.uid())) is not null);
$$;
revoke all on function famo_private.family_meeting_upload_allowed(text) from public,anon;
grant execute on function famo_private.family_meeting_upload_allowed(text) to authenticated;
create policy family_meeting_upload on storage.objects for insert to authenticated
with check(bucket_id='family-meeting-files' and famo_private.family_meeting_upload_allowed(name));

create function famo_private.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_meeting famo_private.family_meetings; v_file famo_private.family_meeting_files; v_result jsonb;
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform 1 from public.agencies where id=p_family_id for update;
  if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
  -- Recover a completed upload if the browser closed before its finalize request.
  update famo_private.family_meeting_files f set ready_at=o.created_at
    from storage.objects o where f.family_id=p_family_id and f.ready_at is null
      and o.bucket_id='family-meeting-files' and o.name=f.storage_key and (o.metadata->>'size')::bigint=f.size;
  if p_action='archive' then
    select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'started_at',m.started_at,'ended_at',m.ended_at,
      'files',(select count(*) from famo_private.family_meeting_files f where f.meeting_id=m.id and f.ready_at is not null)) order by m.ended_at desc),'[]') into v_result
    from (select * from famo_private.family_meetings m where m.family_id=p_family_id and m.ended_at is not null and (p_before is null or m.ended_at<p_before)
      and not exists(select 1 from famo_private.family_meeting_participants p where p.meeting_id=m.id and p.user_id=p_actor and p.removed_at is not null)
      order by m.ended_at desc limit 30) m;
    return jsonb_build_object('meetings',v_result);
  end if;
  select * into v_meeting from famo_private.family_meetings where id=p_meeting_id and family_id=p_family_id;
  if not found then raise exception 'meeting_changed'; end if;
  if exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is not null) then raise exception 'meeting_removed'; end if;
  if p_action='reserve' then
    if v_meeting.ended_at is not null or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and left_at is null and removed_at is null and last_seen_at>now()-interval '90 seconds') then raise exception 'meeting_join_required'; end if;
    if p_size is null or p_size<1 or p_size>26214400 or p_name is null or length(btrim(p_name)) not between 1 and 180 or p_name ~ '[[:cntrl:]/\\]' then raise exception 'meeting_file_invalid'; end if;
    if (select count(*) from famo_private.family_meeting_files where meeting_id=p_meeting_id and (ready_at is not null or created_at>now()-interval '15 minutes'))>=100 then raise exception 'meeting_files_full'; end if;
    v_file.id:=gen_random_uuid();
    insert into famo_private.family_meeting_files(id,family_id,meeting_id,uploaded_by,name,size,storage_key)
      values(v_file.id,p_family_id,p_meeting_id,p_actor,btrim(p_name),p_size,p_family_id||'/'||p_meeting_id||'/'||v_file.id) returning * into v_file;
    return jsonb_build_object('id',v_file.id,'path',v_file.storage_key);
  elsif p_action in ('finalize','download') then
    select * into v_file from famo_private.family_meeting_files where id=p_file_id and meeting_id=p_meeting_id and family_id=p_family_id;
    if not found then raise exception 'meeting_file_changed'; end if;
    if p_action='finalize' then
      if v_file.uploaded_by is distinct from p_actor then raise exception 'meeting_file_changed'; end if;
      if not exists(select 1 from storage.objects o where o.bucket_id='family-meeting-files' and o.name=v_file.storage_key and (o.metadata->>'size')::bigint=v_file.size) then raise exception 'meeting_file_incomplete'; end if;
      update famo_private.family_meeting_files set ready_at=coalesce(ready_at,clock_timestamp()) where id=p_file_id;
    else
      if v_file.ready_at is null then raise exception 'meeting_file_incomplete'; end if;
      return jsonb_build_object('path',v_file.storage_key,'name',v_file.name);
    end if;
  elsif p_action<>'list' then raise exception 'meeting_action_invalid'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'size',f.size,'uploaded_by',p.name,'created_at',f.ready_at) order by f.created_at desc),'[]') into v_result
    from famo_private.family_meeting_files f left join public.profiles p on p.id=f.uploaded_by where f.meeting_id=p_meeting_id and f.ready_at is not null;
  return jsonb_build_object('files',v_result,'meeting',jsonb_build_object('id',v_meeting.id,'title',v_meeting.title,'started_at',v_meeting.started_at,'ended_at',v_meeting.ended_at));
end;
$$;
revoke all on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) to service_role;
create function public.family_meeting_files_api(p_actor uuid,p_family_id uuid,p_action text default 'list',p_meeting_id uuid default null,p_file_id uuid default null,p_name text default null,p_size bigint default null,p_before timestamptz default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_files_api(p_actor,p_family_id,p_action,p_meeting_id,p_file_id,p_name,p_size,p_before);
$$;
revoke all on function public.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function public.family_meeting_files_api(uuid,uuid,text,uuid,uuid,text,bigint,timestamptz) to service_role;

create or replace function famo_private.family_meeting_screen(
  p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,
  p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',
  p_connected uuid[] default null,p_screens uuid[] default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_role text; v_host boolean; v_meeting uuid; v_grant famo_private.family_meeting_screen_grants;
  v_active jsonb; v_invitation jsonb; v_requests jsonb; v_event jsonb; v_jobs jsonb; v_now timestamptz := clock_timestamp();
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform 1 from public.agencies where id=p_family_id for update;
  v_role := famo_private.family_role(p_family_id,p_actor);
  if v_role is null then raise exception 'family_membership_required'; end if;
  v_host := famo_private.family_meeting_can_host(p_actor,p_family_id,p_connected);
  if p_action is null or p_action not in ('read','invite','accept','decline','stop','request','withdraw','approve','start_self') then raise exception 'meeting_action_invalid'; end if;
  select id into v_meeting from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
  update famo_private.family_meeting_screen_grants set revoked_at=v_now where family_id=p_family_id and status='stopped' and id=any(p_ack);
  -- Consent survives a host's departure, but never a loss of their canonical role.
  update famo_private.family_meeting_screen_grants g set status='stopped',stopped_at=v_now,
    reason=case when g.meeting_id is distinct from v_meeting then 'meeting_ended'
      when g.status<>'requested' and coalesce(famo_private.family_role(p_family_id,g.invited_by),'') not in ('leader','moderator') then 'leader_changed'
      when g.status in ('pending','requested') and g.expires_at<=v_now then 'expired' else 'presenter_disconnected' end
    where g.family_id=p_family_id and g.status in ('requested','pending','accepted') and (
      g.meeting_id is distinct from v_meeting
      or (g.status<>'requested' and coalesce(famo_private.family_role(p_family_id,g.invited_by),'') not in ('leader','moderator'))
      or famo_private.family_role(p_family_id,g.user_id) is null
      or not exists(select 1 from famo_private.family_meeting_participants p where p.meeting_id=g.meeting_id and p.user_id=g.user_id and p.left_at is null and p.removed_at is null)
      or (p_connected is not null and not(g.user_id=any(p_connected)))
      or (g.status in ('pending','requested') and g.expires_at<=v_now));
  update famo_private.family_meeting_screen_grants set seen_at=v_now where family_id=p_family_id and status='accepted' and id=any(p_screens);
  update famo_private.family_meeting_screen_grants set status='stopped',reason='presenter_disconnected',stopped_at=v_now
    where family_id=p_family_id and status='accepted' and p_screens is not null and not(id=any(p_screens))
      and coalesce(seen_at+interval '15 seconds',accepted_at+interval '45 seconds')<v_now;

  if p_action <> 'read' then
    if v_meeting is null or p_meeting_id is distinct from v_meeting then raise exception 'meeting_changed'; end if;
    if p_action in ('invite','approve','start_self') and not v_host then raise exception 'family_leader_required'; end if;
    if p_action in ('request','start_self') then p_target:=p_actor; end if;
    if p_action in ('invite','request','start_self') then
      if p_target is null or famo_private.family_role(p_family_id,p_target) is null
        or p_connected is null or not(p_target=any(p_connected))
        or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=v_meeting and user_id=p_target and left_at is null and removed_at is null)
        then raise exception 'meeting_target_invalid'; end if;
      if exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_target and status='accepted') then
        if p_action<>'start_self' or not exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_actor and id=p_grant_id and status='accepted') then raise exception 'screen_already_sharing'; end if;
      elsif p_action='request' then
        if not exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_actor and status in ('pending','requested')) then
          insert into famo_private.family_meeting_screen_grants(family_id,meeting_id,user_id,status,expires_at) values(p_family_id,v_meeting,p_actor,'requested',v_now+interval '5 minutes');
        end if;
      else
        update famo_private.family_meeting_screen_grants set status='stopped',reason='replaced',stopped_at=v_now where meeting_id=v_meeting and (status='pending' or (status='requested' and user_id=p_target));
        if p_action='start_self' then
          if p_grant_id is null or exists(select 1 from famo_private.family_meeting_screen_grants where id=p_grant_id) then raise exception 'screen_invitation_changed'; end if;
          update famo_private.family_meeting_screen_grants set status='stopped',reason='switched',stopped_at=v_now where meeting_id=v_meeting and status='accepted';
          insert into famo_private.family_meeting_screen_grants(id,family_id,meeting_id,user_id,invited_by,status,accepted_at) values(p_grant_id,p_family_id,v_meeting,p_actor,p_actor,'accepted',v_now);
        else
          insert into famo_private.family_meeting_screen_grants(family_id,meeting_id,user_id,invited_by) values(p_family_id,v_meeting,p_target,p_actor);
        end if;
      end if;
    else
      select * into v_grant from famo_private.family_meeting_screen_grants where id=p_grant_id and meeting_id=v_meeting;
      if not found or v_grant.status='stopped' then raise exception 'screen_invitation_changed'; end if;
      if p_action='approve' then
        if v_grant.status<>'requested' then raise exception 'screen_invitation_changed'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason='replaced',stopped_at=v_now where meeting_id=v_meeting and status='pending';
        update famo_private.family_meeting_screen_grants set status='pending',invited_by=p_actor,expires_at=v_now+interval '2 minutes' where id=p_grant_id;
      elsif p_action='accept' then
        if v_grant.status not in ('pending','accepted') or v_grant.user_id<>p_actor or p_connected is null or not(p_actor=any(p_connected)) then raise exception 'screen_invitation_required'; end if;
        if v_grant.status='pending' then
          update famo_private.family_meeting_screen_grants set status='stopped',reason='switched',stopped_at=v_now where meeting_id=v_meeting and status='accepted';
          update famo_private.family_meeting_screen_grants set status='accepted',accepted_at=v_now where id=p_grant_id;
        end if;
      elsif p_action in ('decline','withdraw') then
        if v_grant.status not in ('requested','pending') or (v_grant.user_id<>p_actor and not v_host)
          or (p_action='withdraw' and (v_grant.user_id<>p_actor or v_grant.status<>'requested')) then raise exception 'screen_invitation_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when p_action='withdraw' then 'cancelled' else 'declined' end,stopped_at=v_now where id=p_grant_id;
      elsif p_action='stop' then
        if v_grant.user_id<>p_actor and not v_host then raise exception 'family_leader_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when v_grant.user_id=p_actor then 'stopped' else 'leader_stopped' end,stopped_at=v_now where id=p_grant_id;
      end if;
    end if;
  end if;
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'identity','family-screen:'||g.id,'status',case when g.seen_at is null then 'connecting' else 'sharing' end)
    into v_active from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='accepted';
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'invited_by',g.invited_by,'inviter_name',host.name,'expires_at',g.expires_at)
    into v_invitation from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id join public.profiles host on host.id=g.invited_by where g.meeting_id=v_meeting and g.status='pending';
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'expires_at',g.expires_at) order by g.created_at),'[]')
    into v_requests from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='requested' and (v_host or g.user_id=p_actor);
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'reason',g.reason,'at',g.stopped_at)
    into v_event from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='stopped' order by g.stopped_at desc,g.id desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'meeting_id',meeting_id,'identity','family-screen:'||id)),'[]') into v_jobs
    from famo_private.family_meeting_screen_grants where family_id=p_family_id and status='stopped' and accepted_at is not null and revoked_at is null;
  return jsonb_build_object('active',v_active,'invitation',v_invitation,'requests',v_requests,'event',v_event,'jobs',v_jobs,'checked_at',clock_timestamp());
end;
$$;
-- Private recording state; media stays in the configured private S3-compatible bucket.
create table famo_private.family_meeting_recordings (
 id uuid primary key,
 family_id uuid not null references public.agencies(id) on delete cascade,
 meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
 started_by uuid references public.profiles(id) on delete set null,
 status text not null default 'starting' check(status in ('starting','active','stopping','ready','failed')),
 egress_id text unique,
 storage_key text not null unique,
 created_at timestamptz not null default clock_timestamp(),
 stop_requested_at timestamptz,
 finished_at timestamptz,
 event_at numeric not null default 0,
 size bigint,
 duration_seconds numeric
);
create unique index family_meeting_one_recording on famo_private.family_meeting_recordings(meeting_id) where status in ('starting','active','stopping');
create index on famo_private.family_meeting_recordings(family_id,meeting_id);
create index on famo_private.family_meeting_recordings(meeting_id);
create index on famo_private.family_meeting_recordings(started_by);
alter table famo_private.family_meeting_recordings enable row level security;
revoke all on famo_private.family_meeting_recordings from public,anon,authenticated;

create function famo_private.family_meeting_recordings_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text default 'read',p_recording_id uuid default null,p_connected uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_meeting famo_private.family_meetings; v_started boolean:=false; v_rows jsonb; v_record famo_private.family_meeting_recordings;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
 perform 1 from public.agencies where id=p_family_id for update;
 if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
 select * into v_meeting from famo_private.family_meetings where id=p_meeting_id and family_id=p_family_id;
 if not found then raise exception 'meeting_changed'; end if;
 if exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and removed_at is not null) then raise exception 'meeting_removed'; end if;
 if p_action in ('start','stop') then
   if not famo_private.family_meeting_can_host(p_actor,p_family_id,p_connected) then raise exception 'family_leader_required'; end if;
   if p_action='start' then
     if v_meeting.ended_at is not null then raise exception 'meeting_changed'; end if;
     if p_recording_id is null or p_connected is null or not(p_actor=any(p_connected)) or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=p_meeting_id and user_id=p_actor and left_at is null and removed_at is null) then raise exception 'meeting_join_required'; end if;
     if not exists(select 1 from famo_private.family_meeting_recordings where meeting_id=p_meeting_id and status in ('starting','active','stopping')) then
       if exists(select 1 from famo_private.family_meeting_recordings where id=p_recording_id) then raise exception 'recording_changed'; end if;
       insert into famo_private.family_meeting_recordings(id,family_id,meeting_id,started_by,storage_key)
         values(p_recording_id,p_family_id,p_meeting_id,p_actor,p_family_id||'/'||p_meeting_id||'/'||p_recording_id||'.mp4');
       v_started:=true;
     end if;
   else
     update famo_private.family_meeting_recordings set stop_requested_at=coalesce(stop_requested_at,clock_timestamp()),status='stopping'
       where id=p_recording_id and meeting_id=p_meeting_id and status in ('starting','active','stopping');
     if not found then raise exception 'recording_changed'; end if;
   end if;
 elsif p_action='download' then
   select * into v_record from famo_private.family_meeting_recordings where id=p_recording_id and meeting_id=p_meeting_id;
   if not found or v_record.status<>'ready' or v_meeting.ended_at is null then raise exception 'recording_not_ready'; end if;
   return jsonb_build_object('path',v_record.storage_key,'name','Famo-meeting-'||v_record.id||'.mp4');
 elsif p_action<>'read' then raise exception 'meeting_action_invalid'; end if;
 if v_meeting.ended_at is not null then
   update famo_private.family_meeting_recordings set stop_requested_at=coalesce(stop_requested_at,clock_timestamp()),status='stopping' where meeting_id=p_meeting_id and status in ('starting','active');
 end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]') into v_rows from famo_private.family_meeting_recordings r where r.meeting_id=p_meeting_id;
 return jsonb_build_object('recordings',v_rows,'started',v_started,'ended',v_meeting.ended_at is not null);
end;
$$;
revoke all on function famo_private.family_meeting_recordings_api(uuid,uuid,uuid,text,uuid,uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_recordings_api(uuid,uuid,uuid,text,uuid,uuid[]) to service_role;
create function public.family_meeting_recordings_api(p_actor uuid,p_family_id uuid,p_meeting_id uuid,p_action text default 'read',p_recording_id uuid default null,p_connected uuid[] default null)
returns jsonb language sql security invoker set search_path = '' as $$select famo_private.family_meeting_recordings_api(p_actor,p_family_id,p_meeting_id,p_action,p_recording_id,p_connected);$$;
revoke all on function public.family_meeting_recordings_api(uuid,uuid,uuid,text,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.family_meeting_recordings_api(uuid,uuid,uuid,text,uuid,uuid[]) to service_role;

create function famo_private.family_meeting_recording_update(p_recording_id uuid,p_egress_id text,p_status text,p_event_at numeric,p_size bigint default null,p_duration numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' then raise exception 'authentication_required'; end if;
 if p_status not in ('starting','active','stopping','ready','failed') or p_event_at is null then raise exception 'meeting_action_invalid'; end if;
 update famo_private.family_meeting_recordings set egress_id=coalesce(egress_id,p_egress_id),event_at=p_event_at,
   status=case when stop_requested_at is not null and p_status in ('starting','active') then 'stopping' else p_status end,
   finished_at=case when p_status in ('ready','failed') then coalesce(finished_at,clock_timestamp()) else finished_at end,
   size=coalesce(p_size,size),duration_seconds=coalesce(p_duration,duration_seconds)
   where id=p_recording_id and (egress_id is null or egress_id=p_egress_id) and event_at<=p_event_at
     and (status not in ('ready','failed') or p_status in ('ready','failed'));
end;
$$;
revoke all on function famo_private.family_meeting_recording_update(uuid,text,text,numeric,bigint,numeric) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_recording_update(uuid,text,text,numeric,bigint,numeric) to service_role;
create function public.family_meeting_recording_update(p_recording_id uuid,p_egress_id text,p_status text,p_event_at numeric,p_size bigint default null,p_duration numeric default null)
returns void language sql security invoker set search_path = '' as $$select famo_private.family_meeting_recording_update(p_recording_id,p_egress_id,p_status,p_event_at,p_size,p_duration);$$;
revoke all on function public.family_meeting_recording_update(uuid,text,text,numeric,bigint,numeric) from public,anon,authenticated;
grant execute on function public.family_meeting_recording_update(uuid,text,text,numeric,bigint,numeric) to service_role;

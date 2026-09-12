-- Meeting coordination only. No media, credentials, recordings or file storage.
-- Private tables are reachable only through the bounded, authenticated RPC.
create table famo_private.family_meetings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.agencies(id) on delete cascade,
  started_by uuid references public.profiles(id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  title text not null default 'Family Meeting'
);
create unique index family_meetings_one_active on famo_private.family_meetings(family_id) where ended_at is null;
create index family_meetings_family on famo_private.family_meetings(family_id);
create index family_meetings_starter on famo_private.family_meetings(started_by);
create table famo_private.family_meeting_participants (
  meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  removed_at timestamptz,
  muted_by_leader boolean not null default false,
  primary key(meeting_id,user_id)
);
create index family_meeting_participants_user on famo_private.family_meeting_participants(user_id);
alter table famo_private.family_meetings enable row level security;
alter table famo_private.family_meeting_participants enable row level security;
revoke all on famo_private.family_meetings, famo_private.family_meeting_participants from public,anon,authenticated;

create function famo_private.family_meeting_state(p_family_id uuid, p_action text default 'read', p_meeting_id uuid default null, p_target_user_id uuid default null)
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
  if p_action in ('start','end','mute','remove') and v_role <> 'leader' then raise exception 'family_leader_required'; end if;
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
      if p_target_user_id is null or p_target_user_id=v_user then raise exception 'meeting_target_invalid'; end if;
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
  return jsonb_build_object('family_id',p_family_id,'family_name',v_family_name,'role',v_role,
    'meeting',case when v_meeting.id is null then null else jsonb_build_object('id',v_meeting.id,'title',v_meeting.title,'started_at',v_meeting.started_at) end,
    'participants',v_participants,'self',jsonb_build_object('joined',coalesce(v_self.user_id is not null and v_self.left_at is null and v_self.removed_at is null and v_self.last_seen_at > now()-interval '90 seconds',false),
    'removed',v_self.removed_at is not null));
end;
$$;
revoke all on function famo_private.family_meeting_state(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_state(uuid,text,uuid,uuid) to authenticated;

-- Invoker wrapper exposes no table privileges and cannot accept a caller identity.
create function public.family_meeting_state(p_family_id uuid, p_action text default 'read', p_meeting_id uuid default null, p_target_user_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_state(p_family_id,p_action,p_meeting_id,p_target_user_id);
$$;
revoke all on function public.family_meeting_state(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_meeting_state(uuid,text,uuid,uuid) to authenticated;

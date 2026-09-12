-- Screen permission is a single-use invitation, separate from microphone/camera.
-- Terminal grants remain a durable revocation queue until LiveKit confirms removal.
create table famo_private.family_meeting_screen_grants (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.agencies(id) on delete cascade,
  meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','stopped')),
  reason text,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '2 minutes'),
  accepted_at timestamptz,
  seen_at timestamptz,
  stopped_at timestamptz,
  revoked_at timestamptz
);
create unique index family_screen_one_presenter on famo_private.family_meeting_screen_grants(meeting_id) where status='accepted';
create unique index family_screen_one_invitation on famo_private.family_meeting_screen_grants(meeting_id) where status='pending';
create index on famo_private.family_meeting_screen_grants(family_id);
create index on famo_private.family_meeting_screen_grants(user_id);
create index on famo_private.family_meeting_screen_grants(invited_by);
alter table famo_private.family_meeting_screen_grants enable row level security;
revoke all on famo_private.family_meeting_screen_grants from public,anon,authenticated;

create function famo_private.family_meeting_screen(
  p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,
  p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',
  p_connected uuid[] default null,p_screens uuid[] default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_role text; v_meeting uuid; v_grant famo_private.family_meeting_screen_grants;
  v_active jsonb; v_invitation jsonb; v_event jsonb; v_jobs jsonb; v_now timestamptz := clock_timestamp();
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  -- Same lock as ownership transfer and meeting mutations; recheck roles after locking.
  perform 1 from public.agencies where id=p_family_id for update;
  v_role := famo_private.family_role(p_family_id,p_actor);
  if v_role is null then raise exception 'family_membership_required'; end if;
  if p_action not in ('read','invite','accept','decline','stop') then raise exception 'meeting_action_invalid'; end if;
  select id into v_meeting from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
  update famo_private.family_meeting_screen_grants set revoked_at=v_now
    where family_id=p_family_id and status='stopped' and id=any(p_ack);

  -- A departed presenter or a changed leader invalidates the original consent.
  update famo_private.family_meeting_screen_grants g set status='stopped',stopped_at=v_now,
    reason=case when g.meeting_id is distinct from v_meeting then 'meeting_ended'
      when famo_private.family_role(p_family_id,g.invited_by) is distinct from 'leader' then 'leader_changed'
      when g.status='pending' and g.expires_at<=v_now then 'expired' else 'presenter_disconnected' end
    where g.family_id=p_family_id and g.status in ('pending','accepted') and (
      g.meeting_id is distinct from v_meeting or famo_private.family_role(p_family_id,g.invited_by) is distinct from 'leader'
      or famo_private.family_role(p_family_id,g.user_id) is null
      or not exists(select 1 from famo_private.family_meeting_participants p where p.meeting_id=g.meeting_id and p.user_id=g.user_id and p.left_at is null and p.removed_at is null)
      or (p_connected is not null and not(g.user_id=any(p_connected)))
      or (g.status='pending' and g.expires_at<=v_now));
  update famo_private.family_meeting_screen_grants set seen_at=v_now
    where family_id=p_family_id and status='accepted' and id=any(p_screens);
  update famo_private.family_meeting_screen_grants set status='stopped',reason='presenter_disconnected',stopped_at=v_now
    where family_id=p_family_id and status='accepted' and p_screens is not null
      and not(id=any(p_screens)) and coalesce(seen_at+interval '15 seconds',accepted_at+interval '45 seconds')<v_now;

  if p_action <> 'read' then
    if v_meeting is null or p_meeting_id is distinct from v_meeting then raise exception 'meeting_changed'; end if;
    if p_action='invite' then
      if v_role<>'leader' then raise exception 'family_leader_required'; end if;
      if p_target is null or famo_private.family_role(p_family_id,p_target) is null
        or p_connected is null or not(p_target=any(p_connected))
        or not exists(select 1 from famo_private.family_meeting_participants where meeting_id=v_meeting and user_id=p_target and left_at is null and removed_at is null)
        then raise exception 'meeting_target_invalid'; end if;
      if exists(select 1 from famo_private.family_meeting_screen_grants where meeting_id=v_meeting and user_id=p_target and status='accepted') then raise exception 'screen_already_sharing'; end if;
      update famo_private.family_meeting_screen_grants set status='stopped',reason='replaced',stopped_at=v_now where meeting_id=v_meeting and status='pending';
      insert into famo_private.family_meeting_screen_grants(family_id,meeting_id,user_id,invited_by) values(p_family_id,v_meeting,p_target,p_actor);
    else
      select * into v_grant from famo_private.family_meeting_screen_grants where id=p_grant_id and meeting_id=v_meeting;
      if not found or v_grant.status='stopped' then raise exception 'screen_invitation_changed'; end if;
      if p_action='accept' then
        if v_grant.user_id<>p_actor or p_connected is null or not(p_actor=any(p_connected)) then raise exception 'screen_invitation_required'; end if;
        if v_grant.status='pending' then
          -- Keep the old presenter until the invitation is accepted, then revoke before issuing any new token.
          update famo_private.family_meeting_screen_grants set status='stopped',reason='switched',stopped_at=v_now where meeting_id=v_meeting and status='accepted';
          update famo_private.family_meeting_screen_grants set status='accepted',accepted_at=v_now where id=p_grant_id;
        end if;
      elsif p_action='decline' then
        if v_grant.status<>'pending' or (v_grant.user_id<>p_actor and v_role<>'leader') then raise exception 'screen_invitation_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when v_grant.user_id=p_actor then 'declined' else 'cancelled' end,stopped_at=v_now where id=p_grant_id;
      elsif p_action='stop' then
        if v_grant.user_id<>p_actor and v_role<>'leader' then raise exception 'family_leader_required'; end if;
        update famo_private.family_meeting_screen_grants set status='stopped',reason=case when v_grant.user_id=p_actor then 'stopped' else 'leader_stopped' end,stopped_at=v_now where id=p_grant_id;
      end if;
    end if;
  end if;

  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'identity','family-screen:'||g.id,'status',case when g.seen_at is null then 'connecting' else 'sharing' end)
    into v_active from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='accepted';
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'invited_by',g.invited_by,'inviter_name',leader.name,'expires_at',g.expires_at)
    into v_invitation from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id join public.profiles leader on leader.id=g.invited_by where g.meeting_id=v_meeting and g.status='pending';
  select jsonb_build_object('id',g.id,'user_id',g.user_id,'name',p.name,'reason',g.reason,'at',g.stopped_at)
    into v_event from famo_private.family_meeting_screen_grants g join public.profiles p on p.id=g.user_id where g.meeting_id=v_meeting and g.status='stopped' order by g.stopped_at desc,g.id desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'meeting_id',meeting_id,'identity','family-screen:'||id)),'[]') into v_jobs
    from famo_private.family_meeting_screen_grants where family_id=p_family_id and status='stopped' and accepted_at is not null and revoked_at is null;
  return jsonb_build_object('active',v_active,'invitation',v_invitation,'event',v_event,'jobs',v_jobs,'checked_at',clock_timestamp());
end;
$$;
revoke all on function famo_private.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) to service_role;
create function public.family_meeting_screen(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target uuid default null,p_grant_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default null,p_screens uuid[] default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_screen(p_actor,p_family_id,p_action,p_meeting_id,p_target,p_grant_id,p_ack,p_connected,p_screens);
$$;
revoke all on function public.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.family_meeting_screen(uuid,uuid,text,uuid,uuid,uuid,uuid[],uuid[],uuid[]) to service_role;

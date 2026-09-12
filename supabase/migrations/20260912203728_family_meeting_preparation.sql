-- Preparation is separate from an active media room. Time passing never starts it.
create table famo_private.family_meeting_plans (
  id uuid primary key,
  family_id uuid not null references public.agencies(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  starts_at timestamptz not null,
  time_zone text not null,
  mode text not null check (mode in ('now','scheduled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  cancelled_at timestamptz,
  meeting_id uuid unique references famo_private.family_meetings(id) on delete cascade
);
create index on famo_private.family_meeting_plans(family_id,starts_at);
create index on famo_private.family_meeting_plans(created_by);
alter table famo_private.family_meeting_plans enable row level security;
revoke all on famo_private.family_meeting_plans from public,anon,authenticated;

create function famo_private.family_meeting_preparation(
  p_family_id uuid,p_action text default 'read',p_plan_id uuid default null,
  p_title text default null,p_starts_at timestamptz default null,p_time_zone text default null,
  p_mode text default 'scheduled',p_revision timestamptz default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_role text; v_plan famo_private.family_meeting_plans;
  v_plans jsonb; v_title text := btrim(p_title);
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if p_action is null or p_action not in ('read','create','update','cancel') then raise exception 'meeting_action_invalid'; end if;
  -- Serialize with start/end and ownership changes, then resolve current membership.
  if p_action <> 'read' then perform 1 from public.agencies where id=p_family_id for update; end if;
  v_role := famo_private.family_role(p_family_id,v_user);
  if v_role is null then raise exception 'family_membership_required'; end if;
  if p_action <> 'read' then
    if v_role <> 'leader' then raise exception 'family_leader_required'; end if;
    if p_plan_id is null then raise exception 'meeting_plan_invalid'; end if;
    select * into v_plan from famo_private.family_meeting_plans where id=p_plan_id and family_id=p_family_id;
    if p_action in ('update','cancel') then
      if v_plan.id is null or v_plan.cancelled_at is not null or v_plan.meeting_id is not null
        or p_revision is distinct from v_plan.updated_at then raise exception 'meeting_plan_changed'; end if;
    end if;
    if p_action in ('create','update') then
      if v_title is null or char_length(v_title) not between 1 and 120
        or p_mode is null or p_mode not in ('now','scheduled')
        or p_time_zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_time_zone)
        then raise exception 'meeting_plan_invalid'; end if;
      if p_mode='scheduled' and (p_starts_at is null or not isfinite(p_starts_at)) then raise exception 'meeting_plan_invalid'; end if;
      if p_action='create' and v_plan.id is not null then
        -- Retries cannot duplicate invitations or overwrite an existing plan.
        if v_plan.cancelled_at is not null or v_plan.title is distinct from v_title
          or v_plan.time_zone is distinct from p_time_zone or v_plan.mode is distinct from p_mode
          or (p_mode='scheduled' and v_plan.starts_at is distinct from p_starts_at)
          then raise exception 'meeting_plan_changed'; end if;
      else
        if p_mode='scheduled' and p_starts_at <= now() then raise exception 'meeting_schedule_past'; end if;
        if p_action='create' then
          if (select count(*) from famo_private.family_meeting_plans where family_id=p_family_id and cancelled_at is null and meeting_id is null) >= 20
            then raise exception 'meeting_plan_limit'; end if;
          if exists(select 1 from famo_private.family_meeting_plans where id=p_plan_id) then raise exception 'meeting_plan_changed'; end if;
          insert into famo_private.family_meeting_plans(id,family_id,title,starts_at,time_zone,mode,created_by)
            values(p_plan_id,p_family_id,v_title,case when p_mode='now' then now() else p_starts_at end,p_time_zone,p_mode,v_user);
        else
          update famo_private.family_meeting_plans set title=v_title,starts_at=case when p_mode='now' then now() else p_starts_at end,
            time_zone=p_time_zone,mode=p_mode,updated_at=clock_timestamp() where id=p_plan_id;
        end if;
      end if;
    elsif p_action='cancel' then
      update famo_private.family_meeting_plans set cancelled_at=now(),updated_at=clock_timestamp() where id=p_plan_id;
    end if;
  end if;
  -- Include all upcoming plans, the active room (including older rooms), and one
  -- recent finished meeting. This is a preparation feed, not an archive.
  with entries as (
    select p.id,p.id as plan_id,p.title,p.starts_at,p.time_zone,p.mode,p.updated_at,p.meeting_id,
      case when m.id is null then 'upcoming' when m.ended_at is null then 'live' else 'finished' end as status,
      m.started_at,m.ended_at
    from famo_private.family_meeting_plans p left join famo_private.family_meetings m on m.id=p.meeting_id
    where p.family_id=p_family_id and p.cancelled_at is null
    union all
    select m.id,null,m.title,m.started_at,'UTC','now',m.started_at,m.id,
      case when m.ended_at is null then 'live' else 'finished' end,m.started_at,m.ended_at
    from famo_private.family_meetings m where m.family_id=p_family_id
      and not exists(select 1 from famo_private.family_meeting_plans p where p.meeting_id=m.id)
  ), visible as (
    select * from entries where status <> 'finished'
    union all
    (select * from entries where status='finished' and ended_at > now()-interval '1 day' order by ended_at desc limit 1)
  )
  select coalesce(jsonb_agg(to_jsonb(visible) order by case status when 'live' then 0 when 'upcoming' then 1 else 2 end,starts_at),'[]') into v_plans from visible;
  return jsonb_build_object('family_id',p_family_id,'role',v_role,'plans',v_plans,'server_now',clock_timestamp());
end;
$$;
revoke all on function famo_private.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) to authenticated;
create function public.family_meeting_preparation(
  p_family_id uuid,p_action text default 'read',p_plan_id uuid default null,
  p_title text default null,p_starts_at timestamptz default null,p_time_zone text default null,
  p_mode text default 'scheduled',p_revision timestamptz default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_preparation(p_family_id,p_action,p_plan_id,p_title,p_starts_at,p_time_zone,p_mode,p_revision);
$$;
revoke all on function public.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.family_meeting_preparation(uuid,text,uuid,text,timestamptz,text,text,timestamptz) to authenticated;

-- Reuse the approved media gateway. Linking a plan and setting the room title
-- occur inside its start transaction; stale invitations cannot rename a live room.
create function famo_private.family_meeting_prepared_start(p_actor uuid,p_family_id uuid,p_plan_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_plan famo_private.family_meeting_plans; v_active uuid; v_result jsonb; v_meeting uuid;
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform 1 from public.agencies where id=p_family_id for update;
  if famo_private.family_role(p_family_id,p_actor) is distinct from 'leader' then raise exception 'family_leader_required'; end if;
  select * into v_plan from famo_private.family_meeting_plans where id=p_plan_id and family_id=p_family_id and cancelled_at is null;
  if v_plan.id is null then raise exception 'meeting_plan_changed'; end if;
  select id into v_active from famo_private.family_meetings where family_id=p_family_id and ended_at is null;
  if v_plan.meeting_id is not null and v_plan.meeting_id is distinct from v_active then raise exception 'meeting_plan_changed'; end if;
  if v_active is not null and v_active is distinct from v_plan.meeting_id then raise exception 'meeting_already_active'; end if;
  v_result := famo_private.family_meeting_gateway(p_actor,p_family_id,'start');
  v_meeting := (v_result->'state'->'meeting'->>'id')::uuid;
  update famo_private.family_meetings set title=v_plan.title where id=v_meeting;
  update famo_private.family_meeting_plans set meeting_id=v_meeting,updated_at=clock_timestamp() where id=p_plan_id and meeting_id is null;
  return jsonb_set(v_result,'{state,meeting,title}',to_jsonb(v_plan.title));
end;
$$;
revoke all on function famo_private.family_meeting_prepared_start(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_prepared_start(uuid,uuid,uuid) to service_role;
create function public.family_meeting_prepared_start(p_actor uuid,p_family_id uuid,p_plan_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_prepared_start(p_actor,p_family_id,p_plan_id);
$$;
revoke all on function public.family_meeting_prepared_start(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_meeting_prepared_start(uuid,uuid,uuid) to service_role;

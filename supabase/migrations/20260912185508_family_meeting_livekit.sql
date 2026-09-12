-- Durable delivery of leader actions to LiveKit. Clients have no table access.
create table famo_private.family_meeting_media_actions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.agencies(id) on delete cascade,
  meeting_id uuid not null references famo_private.family_meetings(id) on delete cascade,
  action text not null check (action in ('mute','remove','end')),
  targets uuid[] not null,
  created_at timestamptz not null default now()
);
create index on famo_private.family_meeting_media_actions(family_id);
create index on famo_private.family_meeting_media_actions(meeting_id);
alter table famo_private.family_meeting_media_actions enable row level security;
revoke all on famo_private.family_meeting_media_actions from public,anon,authenticated;

-- The authenticated HTTP gateway supplies an identity verified by Auth.getUser.
-- Never expose this function to the browser or accept a browser-supplied actor.
create function famo_private.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_claims text := current_setting('request.jwt.claims',true); v_state jsonb; v_jobs jsonb; v_targets uuid[];
begin
  if coalesce(v_claims::jsonb->>'role','') <> 'service_role' or p_actor is null then raise exception 'authentication_required'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'role','authenticated')::text,true);
  if famo_private.family_role(p_family_id,p_actor) is null then raise exception 'family_membership_required'; end if;
  -- All mutations share the same Family lock as ownership changes.
  perform 1 from public.agencies where id=p_family_id for update;
  delete from famo_private.family_meeting_media_actions where family_id=p_family_id and id=any(p_ack);
  if p_action='sync' then
    update famo_private.family_meeting_participants p set last_seen_at=now()
    from famo_private.family_meetings m where p.meeting_id=m.id and m.id=p_meeting_id and m.family_id=p_family_id and m.ended_at is null
      and p.user_id=any(p_connected) and p.left_at is null and p.removed_at is null and famo_private.family_role(p_family_id,p.user_id) is not null;
  end if;
  v_state := famo_private.family_meeting_state(p_family_id,case when p_action='sync' then 'read' else p_action end,p_meeting_id,p_target_user_id);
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
revoke all on function famo_private.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) to service_role;
grant usage on schema famo_private to service_role;
create function public.family_meeting_gateway(p_actor uuid,p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null,p_ack uuid[] default '{}',p_connected uuid[] default '{}')
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_meeting_gateway(p_actor,p_family_id,p_action,p_meeting_id,p_target_user_id,p_ack,p_connected);
$$;
revoke all on function public.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.family_meeting_gateway(uuid,uuid,text,uuid,uuid,uuid[],uuid[]) to service_role;

-- Older clients may still read, but cannot bypass media enforcement with a raw RPC.
revoke execute on function famo_private.family_meeting_state(uuid,text,uuid,uuid) from authenticated;
create function famo_private.family_meeting_read(p_family_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select famo_private.family_meeting_state(p_family_id,'read',null,null);
$$;
revoke all on function famo_private.family_meeting_read(uuid) from public,anon,authenticated;
grant execute on function famo_private.family_meeting_read(uuid) to authenticated;
create or replace function public.family_meeting_state(p_family_id uuid,p_action text default 'read',p_meeting_id uuid default null,p_target_user_id uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_action is distinct from 'read' then raise exception 'meeting_client_refresh_required'; end if;
  return famo_private.family_meeting_read(p_family_id);
end;
$$;

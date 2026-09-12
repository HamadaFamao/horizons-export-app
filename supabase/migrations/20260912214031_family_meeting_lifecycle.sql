-- A plan is the durable system announcement and Event. Never copy its title,
-- date or lifecycle into chat messages/events tables. Pinning follows that row.
create table famo_private.family_activity_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_key text not null,
  version text not null,
  primary key(user_id,activity_key)
);
alter table famo_private.family_activity_reads enable row level security;
revoke all on famo_private.family_activity_reads from public,anon,authenticated;

create function famo_private.family_activity(p_family_id uuid default null,p_seen jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_feed jsonb; v_plans jsonb := '[]'; v_items jsonb;
  v_chat uuid; v_profile bigint; v_last_read timestamptz;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
  if jsonb_typeof(p_seen) is distinct from 'array' or jsonb_array_length(p_seen)>1000 then raise exception 'activity_invalid'; end if;
  if p_family_id is not null then
    -- Reuse canonical ownership/membership checks and exactly the Studio feed.
    v_feed := famo_private.family_meeting_preparation(p_family_id);
    select coalesce(jsonb_agg(e.value || jsonb_build_object(
      'creator_name',coalesce(nullif(btrim(pr.name),''),'Family Leader'),
      'pinned',e.value->>'status' in ('upcoming','live'),
      'activity_key','meeting:'||(e.value->>'id'),
      'activity_version',(e.value->>'updated_at')||':'||case
        when e.value->>'status'='live' then 'live'
        when e.value->>'status'='finished' then 'finished'
        when (e.value->>'starts_at')::timestamptz<=now() then 'ready'
        when (e.value->>'starts_at')::timestamptz<=now()+interval '5 minutes' then 'soon5'
        when (e.value->>'starts_at')::timestamptz<=now()+interval '30 minutes' then 'soon30'
        else 'scheduled' end) order by e.ordinality),'[]') into v_plans
    from jsonb_array_elements(v_feed->'plans') with ordinality e
    left join famo_private.family_meeting_plans p on p.id=(e.value->>'plan_id')::uuid
    left join famo_private.family_meetings m on m.id=(e.value->>'meeting_id')::uuid
    left join public.profiles pr on pr.id=coalesce(p.created_by,m.started_by);
    select id into v_chat from public.agency_chats where agency_id=p_family_id limit 1;
  end if;
  select profile_id,last_read_agency_at into v_profile,v_last_read from public.profiles where id=v_user;
  with activities as (
    select 'meeting:'||(p->>'id') as key,p->>'activity_version' as version,'meeting' as kind,
      p->>'id' as reference_id,p->>'title' as title,
      case when p->>'status'='live' then 'live'
        when (p->>'starts_at')::timestamptz<=now() then 'ready'
        when (p->>'starts_at')::timestamptz<=now()+interval '5 minutes' then 'soon5'
        when (p->>'starts_at')::timestamptz<=now()+interval '30 minutes' then 'soon30'
        else 'scheduled' end as stage
    from jsonb_array_elements(v_plans) p where p->>'status'<>'finished'
    union all
    (select 'message:'||m.id,'1','message',m.id::text,null,'message'
      from public.agency_messages m where m.chat_id=v_chat and m.deleted_at is null
      and m.sender_profile_id is distinct from v_profile
      and m.created_at>coalesce(v_last_read,'2000-01-01'::timestamptz)
      order by m.created_at desc,m.id desc limit 500)
    union all
    select 'invitation:'||i.id,coalesce(i.updated_at::text,'1'),'invitation',i.id::text,a.name,'invitation'
      from public.agency_invites i join public.agencies a on a.id=i.agency_id
      where p_family_id is null and i.invited_user_id=v_user and i.status='pending'
      and (i.expires_at is null or i.expires_at>now()) and a.is_active and a.banned_at is null
  )
  select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('unread',r.version is distinct from a.version)),'[]') into v_items
    from activities a left join famo_private.family_activity_reads r on r.user_id=v_user and r.activity_key=a.key;
  -- Acknowledge only exact versions the caller actually received. A stale tab
  -- cannot read a newer message, edited invitation or newly-live meeting.
  insert into famo_private.family_activity_reads(user_id,activity_key,version)
    select distinct v_user,a->>'key',a->>'version' from jsonb_array_elements(v_items) a
    where exists(select 1 from jsonb_array_elements(p_seen) s where s->>'key'=a->>'key' and s->>'version'=a->>'version')
    on conflict(user_id,activity_key) do update set version=excluded.version;
  select coalesce(jsonb_agg(a||jsonb_build_object('unread',r.version is distinct from a->>'version')),'[]') into v_items
    from jsonb_array_elements(v_items) a left join famo_private.family_activity_reads r on r.user_id=v_user and r.activity_key=a->>'key';
  return jsonb_build_object('family_id',p_family_id,'chat_id',v_chat,'plans',v_plans,'items',v_items,'server_now',clock_timestamp());
end;
$$;
revoke all on function famo_private.family_activity(uuid,jsonb) from public,anon,authenticated;
grant execute on function famo_private.family_activity(uuid,jsonb) to authenticated;
create function public.family_activity(p_family_id uuid default null,p_seen jsonb default '[]')
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.family_activity(p_family_id,p_seen);
$$;
revoke all on function public.family_activity(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.family_activity(uuid,jsonb) to authenticated;

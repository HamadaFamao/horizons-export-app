begin;
set local lock_timeout = '5s';

do $$
declare
  r record;
begin
  for r in
    select conname, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where conrelid = 'famo_private.live_invitation_batches'::regclass
      and contype = 'c'
  loop
    if position('''followers''::text' in r.definition) > 0
       and position('''direct''::text' in r.definition) = 0 then
      execute format('alter table famo_private.live_invitation_batches drop constraint %I', r.conname);
      execute 'alter table famo_private.live_invitation_batches add constraint live_invitation_batches_audience_check check (audience in (''friends'', ''followers'', ''direct''))';
    end if;
  end loop;
end
$$;

create or replace function public.invite_user_to_watch_broadcast(
  p_broadcast_id uuid,
  p_target_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_b famo_private.broadcasts;
  v_c famo_private.broadcast_channels;
  v_batch_id uuid;
  v_delivery_id bigint;
  v_private_granted boolean := false;
begin
  if v_actor is null then
    raise exception 'auth_required';
  end if;

  if p_broadcast_id is null or p_target_user_id is null or p_target_user_id = v_actor then
    raise exception 'broadcast_invalid';
  end if;

  select * into v_b
  from famo_private.broadcasts
  where id = p_broadcast_id;

  if v_b.id is null or v_b.state = 'ended' then
    raise exception 'broadcast_unavailable';
  end if;

  if not famo_private.broadcast_allowed(v_actor, v_b) then
    raise exception 'broadcast_unavailable';
  end if;

  select * into v_c
  from famo_private.broadcast_channels
  where id = v_b.channel_id;

  if v_c.id is null then
    raise exception 'broadcast_unavailable';
  end if;

  if not exists (
    select 1
    from auth.users u
    where u.id = p_target_user_id
      and u.deleted_at is null
      and not coalesce(u.is_anonymous, false)
      and (u.banned_until is null or u.banned_until <= now())
  ) or not exists (
    select 1
    from public.profiles p
    where p.id = p_target_user_id
      and not coalesce(p.is_blocked, false)
      and not coalesce(p.do_not_disturb, false)
  ) or not famo_private.connections_allowed(v_actor, p_target_user_id) then
    raise exception 'broadcast_invite_target_unavailable';
  end if;

  if v_b.visibility = 'private' then
    if v_actor <> v_b.host_id
       and not (v_actor = any(coalesce(v_c.moderator_ids, '{}'))) then
      raise exception 'broadcast_host_required';
    end if;

    insert into famo_private.broadcast_access(broadcast_id, user_id)
    values (v_b.id, p_target_user_id)
    on conflict (broadcast_id, user_id)
    do update set revoked_at = null, granted_at = clock_timestamp();

    v_private_granted := true;
  end if;

  if not famo_private.broadcast_allowed(p_target_user_id, v_b) then
    raise exception 'broadcast_invite_target_unavailable';
  end if;

  insert into famo_private.live_invitation_batches(
    id,
    sender_id,
    broadcast_id,
    audience,
    recipients,
    unavailable,
    sent_at,
    delivered
  )
  values (
    gen_random_uuid(),
    v_actor,
    v_b.id,
    'direct',
    array[p_target_user_id],
    0,
    clock_timestamp(),
    1
  )
  returning id into v_batch_id;

  insert into famo_private.live_invitation_deliveries(
    batch_id,
    broadcast_id,
    channel_id,
    sender_id,
    recipient_id
  )
  values (
    v_batch_id,
    v_b.id,
    v_c.id,
    v_actor,
    p_target_user_id
  )
  on conflict (broadcast_id, recipient_id)
  do update set
    batch_id = excluded.batch_id,
    sender_id = excluded.sender_id,
    created_at = clock_timestamp()
  returning id into v_delivery_id;

  insert into public.notifications(
    user_id,
    actor_id,
    type,
    entity_type,
    entity_id
  )
  values (
    p_target_user_id,
    v_actor,
    'live_invitation',
    'live_invitation',
    v_delivery_id
  );

  return jsonb_build_object(
    'ok', true,
    'delivery_id', v_delivery_id,
    'target_user_id', p_target_user_id,
    'private_access_granted', v_private_granted
  );
end;
$$;

revoke all on function public.invite_user_to_watch_broadcast(uuid, uuid) from public, anon;
grant execute on function public.invite_user_to_watch_broadcast(uuid, uuid) to authenticated;

commit;

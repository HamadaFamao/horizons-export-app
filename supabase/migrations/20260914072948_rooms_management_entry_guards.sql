-- Apply atomically AFTER rooms_management_foundation; no UI changes.
set local lock_timeout = '3s';
create function famo_private.room_can_read(p_room_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.live_rooms r where r.id=p_room_id and
 ((r.status='active' and r.visibility='public') or r.owner_user_id=auth.uid() or famo_private.can_manage_rooms()));
$$;
create function famo_private.room_can_enter(p_room_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.live_rooms r where r.id=p_room_id and r.status='active'
 and (r.visibility='public' or r.owner_user_id=auth.uid() or famo_private.can_manage_rooms()));
$$;
revoke all on function famo_private.room_can_read(uuid),famo_private.room_can_enter(uuid) from public,anon;
grant execute on function famo_private.room_can_read(uuid),famo_private.room_can_enter(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.can_access_live_room_safe(p_room_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select famo_private.room_can_enter(p_room_id) and exists (
    select 1
    from public.live_rooms r
    where r.id = p_room_id
      and coalesce(r.is_active, true) = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_access_live_room(p_room_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return false;
  end if;

  if not famo_private.room_can_enter(p_room_id) then return false; end if;
  if not exists (
    select 1
    from public.live_rooms
    where id = p_room_id
      and is_active = true
  ) then
    return false;
  end if;

  return exists (
    select 1
    from public.live_room_participants
    where room_id = p_room_id
      and user_id = v_user
      and coalesce(is_banned, false) = false
      and (banned_until is null or banned_until <= now())
      and left_at is null
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.join_live_room(p_room_id uuid, p_pin text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_room live_rooms%ROWTYPE;
  v_user_id uuid;
  v_ban_record live_room_bans%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT famo_private.room_can_enter(p_room_id) THEN
    RETURN json_build_object('success',false,'error','Room is unavailable');
  END IF;
  SELECT * INTO v_room FROM live_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Room not found');
  END IF;

  SELECT * INTO v_ban_record
  FROM live_room_bans
  WHERE room_id = p_room_id
    AND user_id = v_user_id
    AND is_active = true
    AND revoked_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF v_ban_record.banned_until IS NULL THEN
      RETURN json_build_object('success', false, 'error', '⛔ You are permanently banned from this room.');
    END IF;
    IF v_ban_record.banned_until > now() THEN
      RETURN json_build_object(
        'success', false,
        'error', '👢 You were kicked. Try again in ' ||
          GREATEST(1, EXTRACT(EPOCH FROM (v_ban_record.banned_until - now()))::int / 60) ||
          ' minute(s).'
      );
    ELSE
      UPDATE live_room_bans
      SET is_active = false, revoked_at = now()
      WHERE room_id = p_room_id AND user_id = v_user_id;
    END IF;
  END IF;

  IF v_room.is_locked AND v_room.lock_expires_at > now() THEN
    IF v_room.owner_user_id = v_user_id THEN
      NULL;
    ELSIF EXISTS (
      SELECT 1 FROM live_room_roles 
      WHERE room_id = p_room_id AND user_id = v_user_id 
      AND role = 'mod' AND is_active = true AND revoked_at IS NULL
    ) THEN
      NULL;
    ELSIF p_pin IS NULL OR p_pin = '' THEN
      RETURN json_build_object('success', false, 'error', 'Room is locked. Please enter PIN.');
    ELSIF v_room.lock_pin IS DISTINCT FROM p_pin THEN
      RETURN json_build_object('success', false, 'error', 'Incorrect PIN ❌');
    END IF;
  END IF;

  INSERT INTO live_room_participants (room_id, user_id, joined_at, last_seen_at)
  VALUES (p_room_id, v_user_id, now(), now())
  ON CONFLICT DO NOTHING;
  
  UPDATE live_room_participants 
  SET left_at = NULL, last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = v_user_id;

  INSERT INTO live_room_presence (room_id, user_id, last_seen)
  VALUES (p_room_id, v_user_id, now())
  ON CONFLICT DO NOTHING;
  
  UPDATE live_room_presence 
  SET last_seen = now()
  WHERE room_id = p_room_id AND user_id = v_user_id;

  RETURN json_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_active_room(p_profile_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid;
  v_own_room record;
  v_current_room record;
BEGIN
  SELECT id INTO v_user_id FROM profiles WHERE profile_id = p_profile_id;
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  SELECT r.id, r.title, r.avatar_url, r.public_room_id
  INTO v_own_room
  FROM live_rooms r
  WHERE r.owner_user_id = v_user_id
    AND r.is_active = true
    AND famo_private.room_can_read(r.id)
  LIMIT 1;

  SELECT r.id, r.title, r.avatar_url, r.public_room_id,
         (r.owner_user_id = v_user_id) AS is_owner
  INTO v_current_room
  FROM live_room_participants lrp
  JOIN live_rooms r ON r.id = lrp.room_id
  WHERE lrp.user_id = v_user_id
    AND r.is_active = true
    AND famo_private.room_can_read(r.id)
    AND lrp.left_at IS NULL
    AND lrp.last_seen_at > now() - interval '1 minute'
  ORDER BY (r.owner_user_id = v_user_id) DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', v_current_room IS NOT NULL,
    'room_id', v_current_room.id,
    'room_title', v_current_room.title,
    'room_avatar', v_current_room.avatar_url,
    'public_room_id', v_current_room.public_room_id,
    'is_owner', COALESCE(v_current_room.is_owner, false),
    'own_room_id', v_own_room.id
  );
END;
$function$;


-- Preserve each view's existing columns, grants and aggregation, adding one filter.
-- Fail closed on source drift rather than replacing an unknown definition.
do $$
declare v text; original text; changed text;
begin
 foreach v in array array['v_rooms_by_gift_activity_24h','v_live_rooms_rank_1h','v_live_rooms_rank_24h'] loop
   original := pg_get_viewdef(('public.'||v)::regclass,true);
   changed := replace(original,'WHERE r.is_active = true','WHERE r.is_active = true AND r.visibility = ''public''');
   if changed = original then
     changed := replace(original,'WHERE (r.is_active = true)','WHERE (r.is_active = true AND r.visibility = ''public'')');
   end if;
   if changed = original then raise exception 'room_view_definition_changed: % %',v,original; end if;
   execute format('create or replace view public.%I as %s',v,changed);
 end loop;
end $$;

do $$
declare t text;
begin
 foreach t in array array['live_room_mic_seats','live_room_roles','live_room_mic_requests','live_room_presence','live_room_messages','live_room_participants','live_room_follows'] loop
   execute format('create policy rooms_management_read on public.%I as restrictive for select to authenticated using (famo_private.room_can_read(room_id))',t);
 end loop;
end $$;

create function famo_private.guard_room_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then return new; end if;
 if tg_table_name='live_room_participants' then
   if new.left_at is not null then return new; end if;
 end if;
 if not famo_private.room_can_enter(new.room_id) then
   raise exception 'room_unavailable' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function famo_private.guard_room_entry() from public,anon,authenticated;
create trigger rooms_management_entry before insert or update on public.live_room_participants
 for each row execute function famo_private.guard_room_entry();
create trigger rooms_management_entry before insert or update on public.live_room_presence
 for each row execute function famo_private.guard_room_entry();

-- Existing client starts voice BEFORE join_live_room. Preserve that timing.
-- PIN/participant-bound audio admission needs a coordinated client milestone.
create function public.room_voice_access(p_room_id uuid) returns boolean
language sql security invoker set search_path = '' as $$
 select famo_private.room_can_enter(p_room_id) and not public.is_room_banned(p_room_id);
$$;
revoke all on function public.room_voice_access(uuid) from public,anon;
grant execute on function public.room_voice_access(uuid) to authenticated;





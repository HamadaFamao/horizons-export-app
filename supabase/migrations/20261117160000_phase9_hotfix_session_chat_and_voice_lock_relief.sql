-- Phase 9.1 Hotfix Migration:
-- 1. Preserve active admitted_at/joined_at on in-room join_live_room re-checks while advancing both on fresh entry / re-entry
--    and returning server timestamps (joined_at, admitted_at, server_now) for strictly ephemeral session-only chat.
-- 2. Return joined_at, admitted_at, server_now from touch_live_room_presence.
-- 3. Skip room FOR UPDATE lock inside famo_private.invalidate_voice_media() on pure last_seen_at participant heartbeats.

BEGIN;

CREATE OR REPLACE FUNCTION public.join_live_room(
  p_room_id uuid,
  p_pin text DEFAULT '',
  p_invite_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.live_rooms%ROWTYPE;
  v_user_id uuid := auth.uid();
  v_ban_record public.live_room_bans%ROWTYPE;
  v_budget famo_private.voice_pin_attempt%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_generation uuid;
  v_failures integer;
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_clean_token text := pg_catalog.btrim(coalesce(p_invite_token, ''));
  v_pin_matches boolean := false;
  v_invite_valid boolean := false;
  v_joined_at timestamptz;
  v_admitted_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND
     OR NOT COALESCE(v_room.is_active, false)
     OR v_room.status IS DISTINCT FROM 'active'
     OR (
       COALESCE(v_room.visibility, 'public') NOT IN ('public', 'hidden')
       AND v_room.owner_user_id IS DISTINCT FROM v_user_id
       AND NOT COALESCE(famo_private.can_manage_rooms(), false)
     ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  -- Auto-expire elapsed timed locks atomically inside lock.
  IF v_room.is_locked AND v_room.lock_expires_at IS NOT NULL AND v_room.lock_expires_at <= v_now THEN
    PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);
    UPDATE public.live_rooms
       SET is_locked = false,
           pin_hash = NULL,
           lock_pin = NULL,
           lock_expires_at = NULL,
           updated_at = now()
     WHERE id = p_room_id;
    v_room.is_locked := false;
    v_room.pin_hash := NULL;
    v_room.lock_pin := NULL;
    v_room.lock_expires_at := NULL;
  END IF;

  DELETE FROM famo_private.voice_pin_attempt a
  USING (
    SELECT room_id, actor_id
      FROM famo_private.voice_pin_attempt
     WHERE window_started_at <= v_now - interval '30 minutes'
     ORDER BY window_started_at, room_id, actor_id
     LIMIT 100
     FOR UPDATE SKIP LOCKED
  ) stale
  WHERE a.room_id = stale.room_id AND a.actor_id = stale.actor_id;

  IF EXISTS (
    SELECT 1
      FROM public.live_room_participants p
     WHERE p.room_id = p_room_id
       AND p.user_id = v_user_id
       AND (COALESCE(p.is_banned, false) OR p.banned_until > v_now)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_banned');
  END IF;

  SELECT *
    INTO v_ban_record
    FROM public.live_room_bans
   WHERE room_id = p_room_id
     AND user_id = v_user_id
     AND is_active = true
     AND revoked_at IS NULL
   LIMIT 1;

  IF FOUND THEN
    IF v_ban_record.banned_until IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'room_banned');
    END IF;
    IF v_ban_record.banned_until > v_now THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'room_kicked',
        'retry_after_minutes', GREATEST(1, EXTRACT(EPOCH FROM (v_ban_record.banned_until - v_now))::int / 60)
      );
    ELSE
      UPDATE public.live_room_bans
         SET is_active = false, revoked_at = v_now
       WHERE room_id = p_room_id AND user_id = v_user_id;
    END IF;
  END IF;

  -- Enforce PIN or Direct Invite Token when locked.
  -- Automatic bypass is ONLY for room owner or platform staff (NO role='mod' bypass!).
  IF v_room.is_locked AND (v_room.lock_expires_at IS NULL OR v_room.lock_expires_at > v_now) THEN
    IF v_room.owner_user_id = v_user_id
       OR COALESCE(famo_private.can_manage_rooms(), false) THEN
      NULL;
    ELSE
      IF v_clean_token <> '' THEN
        SELECT EXISTS (
          SELECT 1
            FROM public.live_room_invite_tokens t
           WHERE t.room_id = p_room_id
             AND t.token = v_clean_token
             AND t.revoked_at IS NULL
             AND t.expires_at > v_now
        ) INTO v_invite_valid;
      END IF;

      IF v_invite_valid THEN
        DELETE FROM famo_private.voice_pin_attempt
         WHERE room_id = p_room_id AND actor_id = v_user_id;
      ELSIF v_clean_token <> '' AND v_clean_pin = '' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_invite_token');
      ELSIF v_clean_pin = '' THEN
        RETURN jsonb_build_object('success', false, 'error', 'room_locked_pin_required');
      ELSE
        INSERT INTO famo_private.voice_pin_generation (room_id)
        VALUES (p_room_id)
        ON CONFLICT DO NOTHING;

        SELECT generation
          INTO v_generation
          FROM famo_private.voice_pin_generation
         WHERE room_id = p_room_id;

        SELECT *
          INTO v_budget
          FROM famo_private.voice_pin_attempt
         WHERE room_id = p_room_id AND actor_id = v_user_id
         FOR UPDATE;

        IF FOUND
           AND v_budget.generation = v_generation
           AND v_budget.window_started_at > v_now - interval '30 minutes'
           AND v_budget.retry_at > v_now THEN
          RETURN jsonb_build_object(
            'success', false,
            'error', 'pin_retry_later',
            'retry_after', ceil(extract(epoch FROM v_budget.retry_at - v_now))::integer
          );
        END IF;

        IF v_clean_pin !~ '^\d{4}$' THEN
          v_pin_matches := false;
        ELSE
          v_pin_matches := (
            (v_room.pin_hash IS NOT NULL AND lower(pg_catalog.btrim(v_room.pin_hash)) = public.hash_room_pin(v_clean_pin))
            OR (v_room.pin_hash IS NULL AND v_room.lock_pin IS NOT NULL AND v_room.lock_pin = v_clean_pin)
          );
        END IF;

        IF NOT v_pin_matches THEN
          v_failures := CASE
            WHEN FOUND AND v_budget.generation = v_generation AND v_budget.window_started_at > v_now - interval '30 minutes'
              THEN least(v_budget.failures + 1, 32)
            ELSE 1
          END;

          INSERT INTO famo_private.voice_pin_attempt (
            room_id, actor_id, generation, failures, window_started_at, retry_at
          )
          VALUES (
            p_room_id,
            v_user_id,
            v_generation,
            v_failures,
            CASE WHEN v_failures = 1 THEN v_now ELSE v_budget.window_started_at END,
            v_now + make_interval(secs => least(900, power(2, least(v_failures, 10))::integer))
          )
          ON CONFLICT (room_id, actor_id) DO UPDATE
            SET generation = EXCLUDED.generation,
                failures = EXCLUDED.failures,
                window_started_at = EXCLUDED.window_started_at,
                retry_at = EXCLUDED.retry_at;

          RETURN jsonb_build_object(
            'success', false,
            'error', CASE WHEN v_clean_pin !~ '^\d{4}$' THEN 'invalid_pin' ELSE 'incorrect_pin' END
          );
        END IF;

        DELETE FROM famo_private.voice_pin_attempt
         WHERE room_id = p_room_id AND actor_id = v_user_id;
      END IF;
    END IF;
  END IF;

  -- Single-Active-Room Enforcement: evict user from ALL other rooms first!
  PERFORM famo_private.evict_user_other_rooms(v_user_id, p_room_id);

  PERFORM pg_catalog.set_config('app.allow_hidden_room_entry', 'on', true);
  INSERT INTO public.live_room_participants (
    room_id,
    user_id,
    joined_at,
    last_seen_at,
    admitted_at,
    left_at
  )
  VALUES (
    p_room_id,
    v_user_id,
    v_now,
    v_now,
    v_now,
    NULL
  )
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET joined_at = CASE
          WHEN public.live_room_participants.left_at IS NOT NULL
            OR public.live_room_participants.admitted_at IS NULL
            THEN v_now
          ELSE COALESCE(public.live_room_participants.joined_at, v_now)
        END,
        admitted_at = CASE
          WHEN public.live_room_participants.left_at IS NOT NULL
            OR public.live_room_participants.admitted_at IS NULL
            THEN v_now
          ELSE public.live_room_participants.admitted_at
        END,
        left_at = NULL,
        last_seen_at = v_now
  RETURNING joined_at, admitted_at INTO v_joined_at, v_admitted_at;
  PERFORM pg_catalog.set_config('app.allow_hidden_room_entry', '', true);

  INSERT INTO public.live_room_presence (
    room_id,
    user_id,
    last_seen,
    joined_at
  )
  VALUES (
    p_room_id,
    v_user_id,
    v_now,
    COALESCE(v_joined_at, v_now)
  )
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = v_now,
        joined_at = COALESCE(v_joined_at, EXCLUDED.joined_at, v_now);

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'joined_at', v_joined_at,
    'admitted_at', v_admitted_at,
    'server_now', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_live_room(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_live_room(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.touch_live_room_presence(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_joined_at timestamptz;
  v_admitted_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF COALESCE(famo_private.voice_room_admitted(p_room_id), false) IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  UPDATE public.live_room_participants
     SET last_seen_at = v_now
   WHERE room_id = p_room_id
     AND user_id = v_uid
     AND left_at IS NULL
     AND admitted_at IS NOT NULL
  RETURNING joined_at, admitted_at INTO v_joined_at, v_admitted_at;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  INSERT INTO public.live_room_presence (user_id, room_id, last_seen, joined_at)
  VALUES (v_uid, p_room_id, v_now, COALESCE(v_joined_at, v_now))
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'joined_at', v_joined_at,
    'admitted_at', v_admitted_at,
    'server_now', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.touch_live_room_presence(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_live_room_presence(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.invalidate_voice_media()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE r uuid;
BEGIN
  IF TG_TABLE_NAME = 'live_room_participants' AND TG_OP = 'UPDATE'
     AND OLD.room_id IS NOT DISTINCT FROM NEW.room_id
     AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id
     AND OLD.admitted_at IS NOT DISTINCT FROM NEW.admitted_at
     AND OLD.left_at IS NOT DISTINCT FROM NEW.left_at
     AND OLD.is_banned IS NOT DISTINCT FROM NEW.is_banned
     AND OLD.banned_until IS NOT DISTINCT FROM NEW.banned_until THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'live_rooms' THEN
    r := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSE
    r := CASE WHEN TG_OP = 'DELETE' THEN OLD.room_id ELSE NEW.room_id END;
  END IF;
  PERFORM famo_private.reconcile_voice_media(r);
  IF TG_TABLE_NAME <> 'live_rooms' AND TG_OP = 'UPDATE' THEN
    IF OLD.room_id IS DISTINCT FROM NEW.room_id THEN
      PERFORM famo_private.reconcile_voice_media(OLD.room_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

COMMIT;

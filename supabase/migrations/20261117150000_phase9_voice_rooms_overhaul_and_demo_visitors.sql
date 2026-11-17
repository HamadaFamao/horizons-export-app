-- Phase 9: Voice Rooms Overhaul, Strict 4-Digit PIN & Direct Invite Links,
-- Single-Active-Room Enforcement, Role/RLS/Realtime/View Hardening,
-- Absent/Demo Gift Blocking, and Admin-Controlled Demo Visitors Engine.

BEGIN;
SET LOCAL lock_timeout = '8s';

-- ============================================================================
-- 0. ONE-TIME HISTORICAL GHOST / STUCK PARTICIPANT & PRESENCE CLEANUP
-- ============================================================================
-- Close any stuck participant rows older than 120s so users no longer appear
-- trapped across old rooms or receive gifts while absent.
UPDATE public.live_room_participants
   SET left_at = COALESCE(left_at, now()),
       admitted_at = NULL
 WHERE left_at IS NULL
   AND COALESCE(last_seen_at, joined_at, now() - interval '1 day') < now() - interval '120 seconds';

-- Deduplicate any user still active in more than 1 room (keep only newest row).
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY user_id
           ORDER BY COALESCE(last_seen_at, joined_at) DESC NULLS LAST,
                    joined_at DESC NULLS LAST,
                    id DESC
         ) AS rn
    FROM public.live_room_participants
   WHERE left_at IS NULL
)
UPDATE public.live_room_participants p
   SET left_at = now(),
       admitted_at = NULL
  FROM ranked r
 WHERE p.id = r.id
   AND r.rn > 1;

-- Vacate stale mic seats whose holder is no longer an active admitted participant.
UPDATE public.live_room_mic_seats s
   SET user_id = NULL,
       occupied_at = NULL,
       updated_at = now()
 WHERE s.user_id IS NOT NULL
   AND NOT EXISTS (
     SELECT 1
       FROM public.live_room_participants p
      WHERE p.room_id = s.room_id
        AND p.user_id = s.user_id
        AND p.left_at IS NULL
        AND COALESCE(p.is_banned, false) = false
   );

-- Close orphaned active mic sessions.
UPDATE public.live_room_mic_sessions ms
   SET ended_at = now()
 WHERE ms.ended_at IS NULL
   AND NOT EXISTS (
     SELECT 1
       FROM public.live_room_mic_seats s
      WHERE s.room_id = ms.room_id
        AND s.user_id = ms.user_id
   );

-- Remove orphaned / stale presence rows.
DELETE FROM public.live_room_presence pr
 WHERE NOT EXISTS (
   SELECT 1
     FROM public.live_room_participants p
    WHERE p.room_id = pr.room_id
      AND p.user_id = pr.user_id
      AND p.left_at IS NULL
      AND COALESCE(p.is_banned, false) = false
 );

-- Flush deferred constraint triggers on live_room_participants before creating the partial unique index.
SET CONSTRAINTS ALL IMMEDIATE;

-- Enforce at DB level that a user can be active in at most ONE room at a time.
CREATE UNIQUE INDEX IF NOT EXISTS ux_live_room_participants_one_active_per_user
  ON public.live_room_participants (user_id)
  WHERE (left_at IS NULL);


-- ============================================================================
-- 1. DEMO VISITORS TABLES & SAFE CANDIDATE DETECTION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.demo_visitor_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  apply_to_voice_rooms boolean NOT NULL DEFAULT true,
  apply_to_broadcasts boolean NOT NULL DEFAULT true,
  min_visitors_per_surface integer NOT NULL DEFAULT 2
    CHECK (min_visitors_per_surface >= 0 AND min_visitors_per_surface <= 50),
  max_visitors_per_surface integer NOT NULL DEFAULT 6
    CHECK (max_visitors_per_surface >= 1 AND max_visitors_per_surface <= 50),
  min_stay_seconds integer NOT NULL DEFAULT 45
    CHECK (min_stay_seconds >= 10 AND min_stay_seconds <= 3600),
  max_stay_seconds integer NOT NULL DEFAULT 420
    CHECK (max_stay_seconds >= 15 AND max_stay_seconds <= 7200),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT demo_visitor_settings_min_le_max CHECK (min_visitors_per_surface <= max_visitors_per_surface),
  CONSTRAINT demo_visitor_settings_stay_le_max CHECK (min_stay_seconds <= max_stay_seconds)
);

INSERT INTO public.demo_visitor_settings (
  id,
  enabled,
  apply_to_voice_rooms,
  apply_to_broadcasts,
  min_visitors_per_surface,
  max_visitors_per_surface,
  min_stay_seconds,
  max_stay_seconds
)
VALUES (1, false, true, true, 2, 6, 45, 420)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.demo_visitor_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_visitor_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.demo_visitor_settings TO authenticated;
GRANT ALL ON TABLE public.demo_visitor_settings TO service_role;

DROP POLICY IF EXISTS demo_visitor_settings_select_authenticated ON public.demo_visitor_settings;
CREATE POLICY demo_visitor_settings_select_authenticated
  ON public.demo_visitor_settings
  FOR SELECT
  TO authenticated
  USING (true);

CREATE TABLE IF NOT EXISTS public.demo_visitor_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  surface text NOT NULL CHECK (surface IN ('voice_room', 'broadcast')),
  context_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entered_at timestamptz NOT NULL DEFAULT now(),
  leave_after timestamptz NOT NULL,
  CONSTRAINT demo_visitor_sessions_user_unique UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_demo_visitor_sessions_surface_ctx
  ON public.demo_visitor_sessions (surface, context_id, leave_after);

ALTER TABLE public.demo_visitor_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_visitor_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.demo_visitor_sessions TO authenticated;
GRANT ALL ON TABLE public.demo_visitor_sessions TO service_role;

DROP POLICY IF EXISTS demo_visitor_sessions_select_authenticated ON public.demo_visitor_sessions;
CREATE POLICY demo_visitor_sessions_select_authenticated
  ON public.demo_visitor_sessions
  FOR SELECT
  TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION famo_private.is_demo_visitor_account(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.profiles p
      LEFT JOIN auth.users u ON u.id = p.id
     WHERE p.id = p_user_id
       AND COALESCE(p.isadmin, false) = false
       AND p.staff_role IS NULL
       AND p.admin_role IS NULL
       AND COALESCE(p.is_agent, false) = false
       AND NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.owner_user_id = p.id)
       AND NOT EXISTS (SELECT 1 FROM public.business_pages bp WHERE bp.owner_user_id = p.id)
       AND (
         EXISTS (
           SELECT 1
             FROM famo_private.dating_profiles dp
            WHERE dp.user_id = p.id
              AND dp.is_demo = true
         )
         OR u.id IS NULL
         OR u.email IS NULL
         OR u.email ILIKE '%@demo%'
         OR u.email ILIKE '%demo.%'
       )
  );
$$;

REVOKE ALL ON FUNCTION famo_private.is_demo_visitor_account(uuid) FROM PUBLIC, anon, authenticated;


-- ============================================================================
-- 2. ROLE HELPERS, HIERARCHY & DIRECT INVITE TOKENS TABLE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_live_room_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.live_rooms r
     WHERE r.id = p_room_id
       AND r.owner_user_id = auth.uid()
  );
$$;

-- Strict settings-admin gate: Room Owner, active Room Admin ('admin'), or Platform Staff ONLY.
-- Explicitly excludes Room Moderators ('mod').
CREATE OR REPLACE FUNCTION public.is_live_room_settings_admin(
  p_room_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_user_id IS NOT NULL AND (
    (p_user_id = auth.uid() AND (COALESCE(famo_private.can_manage_rooms(), false) OR COALESCE(public.is_staff_member(), false) OR COALESCE(public.is_admin(p_user_id), false)))
    OR EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.owner_user_id = p_user_id
    )
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = p_user_id
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
         AND lower(rr.role) = 'admin'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_live_room_admin_or_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    COALESCE(famo_private.can_manage_rooms(), false)
    OR EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = auth.uid()
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
         AND lower(rr.role) IN ('admin', 'mod', 'moderator')
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_live_room_mod_or_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_admin_or_owner(p_room_id);
$$;

-- Fix: previously checked ONLY 'moderator' instead of 'mod' / 'admin'.
CREATE OR REPLACE FUNCTION public.is_live_room_moderator_or_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_admin_or_owner(p_room_id);
$$;

CREATE OR REPLACE FUNCTION public.can_manage_live_room(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_room_id IS NULL THEN
    RETURN false;
  END IF;

  IF p_user_id = auth.uid() AND (COALESCE(famo_private.can_manage_rooms(), false) OR COALESCE(public.is_staff_member(), false)) THEN
    RETURN true;
  END IF;

  SELECT r.owner_user_id
    INTO v_owner_id
    FROM public.live_rooms r
   WHERE r.id = p_room_id;

  IF v_owner_id IS NULL THEN
    RETURN false;
  END IF;

  IF v_owner_id = p_user_id THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM public.live_room_roles rr
     WHERE rr.room_id = p_room_id
       AND rr.user_id = p_user_id
       AND COALESCE(rr.is_active, true) = true
       AND rr.revoked_at IS NULL
       AND lower(rr.role) IN ('admin', 'mod', 'moderator')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_room_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_owner(p_room_id);
$$;

CREATE OR REPLACE FUNCTION public.is_room_mod_or_admin(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_admin_or_owner(p_room_id);
$$;

CREATE OR REPLACE FUNCTION public.is_room_admin(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_settings_admin(p_room_id, auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.is_room_admin_or_owner(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_live_room_settings_admin(p_room_id, auth.uid());
$$;

-- Moderation rank: 4 = platform staff, 3 = room owner, 2 = room admin, 1 = room mod, 0 = ordinary participant.
CREATE OR REPLACE FUNCTION public.room_moderation_rank(p_room_id uuid, p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_user_id IS NULL THEN -1
    WHEN EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND (
           COALESCE(p.isadmin, false) = true
           OR p.staff_role IN ('moderator', 'manager', 'admin', 'finance', 'support', 'super_admin')
           OR COALESCE(p.admin_role, '') IN ('admin', 'manager')
         )
    ) THEN 4
    WHEN p_room_id IS NOT NULL AND EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.owner_user_id = p_user_id
    ) THEN 3
    WHEN p_room_id IS NOT NULL AND EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = p_user_id
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
         AND lower(rr.role) = 'admin'
    ) THEN 2
    WHEN p_room_id IS NOT NULL AND EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = p_user_id
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
         AND lower(rr.role) IN ('mod', 'moderator')
    ) THEN 1
    ELSE 0
  END;
$$;

-- Strict moderation hierarchy: actor must be >= mod (1) AND strictly outrank target (actor_rank > target_rank).
CREATE OR REPLACE FUNCTION public.can_moderate_room_target(
  p_room_id uuid,
  p_actor_id uuid,
  p_target_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_room_id IS NOT NULL
    AND p_actor_id IS NOT NULL
    AND p_target_id IS NOT NULL
    AND p_actor_id <> p_target_id
    AND public.room_moderation_rank(p_room_id, p_actor_id) >= 1
    AND public.room_moderation_rank(p_room_id, p_actor_id) > public.room_moderation_rank(p_room_id, p_target_id);
$$;

-- Fix obsolete room_admins / 'moderator' functions to target live_room_roles cleanly.
CREATE OR REPLACE FUNCTION public.set_live_room_role(
  p_room_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_owner uuid;
  v_role text := lower(pg_catalog.btrim(coalesce(p_role, 'mod')));
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT owner_user_id INTO v_owner FROM public.live_rooms WHERE id = p_room_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  IF v_owner <> v_user AND NOT COALESCE(famo_private.can_manage_rooms(), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = v_owner THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target');
  END IF;

  IF famo_private.is_demo_visitor_account(p_target_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_assign_demo_visitor');
  END IF;

  IF v_role NOT IN ('admin', 'mod') THEN
    v_role := 'mod';
  END IF;

  INSERT INTO public.live_room_roles (room_id, user_id, role, is_active, created_at, revoked_at, created_by)
  VALUES (p_room_id, p_target_user_id, v_role, true, now(), null, v_user)
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET role = EXCLUDED.role,
        is_active = true,
        revoked_at = null,
        created_by = v_user;

  RETURN jsonb_build_object('success', true, 'role', v_role);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_live_room_role(
  p_room_id uuid,
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_owner uuid;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT owner_user_id INTO v_owner FROM public.live_rooms WHERE id = p_room_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  IF v_owner <> v_user AND NOT COALESCE(famo_private.can_manage_rooms(), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  UPDATE public.live_room_roles
     SET is_active = false,
         revoked_at = now()
   WHERE room_id = p_room_id
     AND user_id = p_target_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_room_moderator(
  p_room_id uuid,
  p_user_id uuid,
  p_make_moderator boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(p_make_moderator, false) THEN
    RETURN public.set_live_room_role(p_room_id, p_user_id, 'mod');
  ELSE
    RETURN public.revoke_live_room_role(p_room_id, p_user_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_room_admin(
  p_room_id uuid,
  p_target_profile_id bigint,
  p_role text DEFAULT 'mod'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_user uuid;
BEGIN
  SELECT p.id INTO v_target_user
    FROM public.profiles p
   WHERE p.profile_id = p_target_profile_id
   LIMIT 1;

  IF v_target_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  RETURN public.set_live_room_role(p_room_id, v_target_user, p_role);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_room_admin(
  p_room_id uuid,
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.revoke_live_room_role(p_room_id, p_target_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_room_admins(p_room_id uuid)
RETURNS TABLE (
  id bigint,
  user_id uuid,
  profile_id bigint,
  name text,
  avatar_url text,
  role text,
  is_active boolean,
  created_at timestamptz,
  revoked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_user) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (ORDER BY rr.is_active DESC, rr.created_at DESC)::bigint AS id,
    rr.user_id,
    p.profile_id,
    p.name,
    p.avatar_url,
    rr.role,
    rr.is_active,
    rr.created_at,
    rr.revoked_at
  FROM public.live_room_roles rr
  JOIN public.profiles p ON p.id = rr.user_id
  WHERE rr.room_id = p_room_id
    AND lower(rr.role) IN ('admin', 'mod')
  ORDER BY rr.is_active DESC, rr.created_at DESC;
END;
$$;

-- Direct invite links table for PIN-locked rooms
CREATE TABLE IF NOT EXISTS public.live_room_invite_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_room_invite_tokens_room_active
  ON public.live_room_invite_tokens (room_id, revoked_at, expires_at);

ALTER TABLE public.live_room_invite_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.live_room_invite_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.live_room_invite_tokens TO authenticated;
GRANT ALL ON TABLE public.live_room_invite_tokens TO service_role;

DROP POLICY IF EXISTS live_room_invite_tokens_select_admin ON public.live_room_invite_tokens;
CREATE POLICY live_room_invite_tokens_select_admin
  ON public.live_room_invite_tokens
  FOR SELECT
  TO authenticated
  USING (public.is_live_room_settings_admin(room_id, auth.uid()));

DROP POLICY IF EXISTS live_room_invite_tokens_manage_admin ON public.live_room_invite_tokens;
CREATE POLICY live_room_invite_tokens_manage_admin
  ON public.live_room_invite_tokens
  FOR ALL
  TO authenticated
  USING (public.is_live_room_settings_admin(room_id, auth.uid()))
  WITH CHECK (public.is_live_room_settings_admin(room_id, auth.uid()));


-- ============================================================================
-- 3. EVICTION, PRESENCE, LOCK TRIGGER & ROOM CREATION / JOIN / LEAVE
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.evict_user_other_rooms(
  p_user_id uuid,
  p_keep_room_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL,
         occupied_at = NULL,
         updated_at = clock_timestamp()
   WHERE user_id = p_user_id
     AND (p_keep_room_id IS NULL OR room_id <> p_keep_room_id);

  UPDATE public.live_room_mic_sessions
     SET ended_at = clock_timestamp()
   WHERE user_id = p_user_id
     AND ended_at IS NULL
     AND (p_keep_room_id IS NULL OR room_id <> p_keep_room_id);

  UPDATE public.live_room_mic_requests
     SET status = 'canceled',
         decided_at = clock_timestamp(),
         decided_by = NULL
   WHERE user_id = p_user_id
     AND lower(COALESCE(status, '')) = 'pending'
     AND (p_keep_room_id IS NULL OR room_id <> p_keep_room_id);

  UPDATE public.live_room_participants
     SET left_at = clock_timestamp(),
         last_seen_at = clock_timestamp(),
         admitted_at = NULL
   WHERE user_id = p_user_id
     AND left_at IS NULL
     AND (p_keep_room_id IS NULL OR room_id <> p_keep_room_id);

  DELETE FROM public.live_room_presence
   WHERE user_id = p_user_id
     AND (p_keep_room_id IS NULL OR room_id <> p_keep_room_id);
END;
$$;

REVOKE ALL ON FUNCTION famo_private.evict_user_other_rooms(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Fix room seats trigger to honor NEW.max_mics (1..max_mics) instead of hardcoding 6.
CREATE OR REPLACE FUNCTION public.trg_create_seats_after_room_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.ensure_room_seats(NEW.id);
  RETURN NEW;
END;
$$;

-- Harden phase_a_room_lock_guard so client INSERT/UPDATE cannot bypass 4-digit PIN rules.
CREATE OR REPLACE FUNCTION famo_private.guard_room_lock_purchase()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF current_user NOT IN ('anon', 'authenticated')
     AND pg_catalog.current_setting('app.allow_room_lock_mutation', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_locked, false)
       OR NEW.pin_hash IS NOT NULL
       OR NEW.lock_pin IS NOT NULL
       OR NEW.lock_expires_at IS NOT NULL THEN
      RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.pin_hash IS DISTINCT FROM OLD.pin_hash
     OR NEW.is_locked IS DISTINCT FROM OLD.is_locked
     OR NEW.lock_pin IS DISTINCT FROM OLD.lock_pin
     OR NEW.lock_expires_at IS DISTINCT FROM OLD.lock_expires_at THEN
    RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_live_room_secure(
  p_title text,
  p_topic text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_category text DEFAULT 'general',
  p_visibility text DEFAULT 'public',
  p_max_mics integer DEFAULT 6,
  p_mic_mode text DEFAULT 'requests',
  p_avatar_url text DEFAULT NULL,
  p_is_locked boolean DEFAULT false,
  p_pin text DEFAULT NULL,
  p_business_page_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_title text := pg_catalog.btrim(coalesce(p_title, ''));
  v_topic text := NULLIF(pg_catalog.btrim(coalesce(p_topic, '')), '');
  v_desc text := left(pg_catalog.btrim(coalesce(p_description, '')), 2000);
  v_category text := lower(pg_catalog.btrim(coalesce(nullif(p_category, ''), 'general')));
  v_visibility text := lower(pg_catalog.btrim(coalesce(nullif(p_visibility, ''), 'public')));
  v_mic_mode text := lower(pg_catalog.btrim(coalesce(nullif(p_mic_mode, ''), 'requests')));
  v_avatar text := NULLIF(pg_catalog.btrim(coalesce(p_avatar_url, '')), '');
  v_locked boolean := COALESCE(p_is_locked, false);
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_pin_hash text := NULL;
  v_room public.live_rooms%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_title = '' THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_title) > 120 THEN
    v_title := left(v_title, 120);
  END IF;

  IF p_max_mics IS NULL OR p_max_mics < 2 OR p_max_mics > 12 THEN
    RAISE EXCEPTION 'invalid_max_mics' USING ERRCODE = '22023';
  END IF;

  IF v_mic_mode NOT IN ('open', 'requests') THEN
    RAISE EXCEPTION 'invalid_mic_mode' USING ERRCODE = '22023';
  END IF;

  IF v_visibility NOT IN ('public', 'hidden') THEN
    RAISE EXCEPTION 'invalid_visibility' USING ERRCODE = '22023';
  END IF;

  IF v_category !~ '^[a-z][a-z0-9_-]{0,63}$' THEN
    v_category := 'general';
  END IF;

  IF COALESCE(famo_private.quality_enabled(), false) THEN
    IF NOT COALESCE(famo_private.quality_complete(v_user), false) THEN
      RAISE EXCEPTION 'profile_quality_required' USING ERRCODE = '23514';
    END IF;
    IF v_avatar IS NULL THEN
      RAISE EXCEPTION 'room_cover_required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.live_rooms r
     WHERE r.owner_user_id = v_user
       AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'active_room_exists' USING ERRCODE = '23505';
  END IF;

  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
      FROM public.business_pages bp
     WHERE bp.id = p_business_page_id
       AND bp.owner_user_id = v_user
       AND bp.is_active = true
  ) THEN
    RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
  END IF;

  IF v_locked THEN
    IF v_clean_pin !~ '^\d{4}$' THEN
      RAISE EXCEPTION 'invalid_lock_pin' USING ERRCODE = '22023';
    END IF;
    v_pin_hash := public.hash_room_pin(v_clean_pin);
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  -- Evict owner from any other room before admitting into newly created room.
  PERFORM famo_private.evict_user_other_rooms(v_user, NULL);

  INSERT INTO public.live_rooms (
    owner_user_id,
    business_page_id,
    title,
    topic,
    description,
    category,
    visibility,
    max_mics,
    mic_mode,
    avatar_url,
    is_locked,
    pin_hash,
    lock_pin,
    lock_expires_at,
    is_active,
    status
  )
  VALUES (
    v_user,
    p_business_page_id,
    v_title,
    v_topic,
    v_desc,
    v_category,
    v_visibility,
    p_max_mics,
    v_mic_mode,
    v_avatar,
    v_locked,
    v_pin_hash,
    NULL,
    NULL,
    true,
    'active'
  )
  RETURNING * INTO v_room;

  PERFORM public.ensure_room_seats(v_room.id);

  INSERT INTO public.live_room_participants (
    room_id,
    user_id,
    joined_at,
    last_seen_at,
    admitted_at,
    left_at
  )
  VALUES (
    v_room.id,
    v_user,
    now(),
    now(),
    clock_timestamp(),
    NULL
  )
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET left_at = NULL,
        last_seen_at = now(),
        admitted_at = clock_timestamp();

  INSERT INTO public.live_room_presence (
    user_id,
    room_id,
    last_seen,
    joined_at
  )
  VALUES (
    v_user,
    v_room.id,
    now(),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = now(),
        joined_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'room_id', v_room.id,
    'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_live_room_secure(text, text, text, text, text, integer, text, text, boolean, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_live_room_secure(text, text, text, text, text, integer, text, text, boolean, text, uuid) TO authenticated;

-- Update legacy create_live_room wrapper to enforce 4-digit PIN & evict/admit owner safely
CREATE OR REPLACE FUNCTION public.create_live_room(
  p_title text,
  p_avatar_url text DEFAULT NULL,
  p_locked boolean DEFAULT false,
  p_pin text DEFAULT NULL,
  p_business_page_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN public.create_live_room_secure(
    p_title := p_title,
    p_topic := NULL,
    p_description := NULL,
    p_category := 'general',
    p_visibility := 'public',
    p_max_mics := 6,
    p_mic_mode := 'requests',
    p_avatar_url := p_avatar_url,
    p_is_locked := p_locked,
    p_pin := p_pin,
    p_business_page_id := p_business_page_id
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- Strict 4-digit PIN set/change/unlock for Owner, active Room Admin ('admin'), or Platform Staff ONLY
CREATE OR REPLACE FUNCTION public.set_room_pin_secure(
  p_room_id uuid,
  p_pin text DEFAULT NULL,
  p_is_locked boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_lock boolean := COALESCE(p_is_locked, false);
  v_hash text := NULL;
  v_expiry timestamptz := NULL;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  IF v_lock THEN
    IF v_clean_pin !~ '^\d{4}$' THEN
      RAISE EXCEPTION 'invalid_lock_pin' USING ERRCODE = '22023';
    END IF;
    v_hash := public.hash_room_pin(v_clean_pin);

    IF v_room.lock_expires_at IS NOT NULL AND v_room.lock_expires_at > clock_timestamp() THEN
      v_expiry := v_room.lock_expires_at;
    ELSE
      v_expiry := NULL;
    END IF;

    UPDATE public.live_rooms
       SET is_locked = true,
           pin_hash = v_hash,
           lock_pin = NULL,
           lock_expires_at = v_expiry,
           updated_at = now()
     WHERE id = p_room_id;
  ELSE
    UPDATE public.live_rooms
       SET is_locked = false,
           pin_hash = NULL,
           lock_pin = NULL,
           lock_expires_at = NULL,
           updated_at = now()
     WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'is_locked', v_lock,
    'has_pin', v_lock,
    'lock_expires_at', CASE WHEN v_lock THEN v_expiry ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_room_pin_secure(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_room_pin_secure(uuid, text, boolean) TO authenticated;

-- Dedicated free unlock RPC for Owner, active Room Admin ('admin'), or Platform Staff (handles lock_expires_at IS NULL)
CREATE OR REPLACE FUNCTION public.unlock_live_room_secure(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  UPDATE public.live_rooms
     SET is_locked = false,
         pin_hash = NULL,
         lock_pin = NULL,
         lock_expires_at = NULL,
         updated_at = now()
   WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'is_locked', false,
    'has_pin', false,
    'lock_expires_at', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_live_room_secure(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unlock_live_room_secure(uuid) TO authenticated;

-- Update admin_unlock_live_room & set_room_lock_secure & expire_room_lock
CREATE OR REPLACE FUNCTION public.admin_unlock_live_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_audit_target uuid;
BEGIN
  IF v_actor IS NULL OR NOT (COALESCE(public.is_staff_member(), false) OR COALESCE(famo_private.p4_is_staff(), false) OR COALESCE(famo_private.can_manage_rooms(), false)) THEN
    RAISE EXCEPTION 'staff_required' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NULL THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  UPDATE public.live_rooms
     SET is_locked = false,
         pin_hash = NULL,
         lock_pin = NULL,
         lock_expires_at = NULL,
         updated_at = now()
   WHERE id = p_room_id;

  v_audit_target := CASE
    WHEN v_room.owner_user_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.profiles WHERE id = v_room.owner_user_id)
      THEN v_room.owner_user_id
    ELSE v_actor
  END;

  PERFORM famo_private.p4_audit(
    'admin_unlock_live_room',
    v_audit_target,
    jsonb_build_object(
      'room_id', p_room_id,
      'was_locked', COALESCE(v_room.is_locked, false)
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'is_locked', false,
    'has_pin', false,
    'lock_expires_at', NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_room_lock(p_room_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  UPDATE public.live_rooms
     SET is_locked = false,
         pin_hash = NULL,
         lock_pin = NULL,
         lock_expires_at = NULL,
         updated_at = now()
   WHERE id = p_room_id
     AND lock_expires_at IS NOT NULL
     AND lock_expires_at <= clock_timestamp();

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_room_lock_secure(
  p_room_id uuid,
  p_locked boolean,
  p_duration_hours integer,
  p_pin text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_old famo_private.room_lock_requests%ROWTYPE;
  v_cost integer := 0;
  v_coins integer;
  v_expiry timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL OR p_locked IS NULL OR p_duration_hours IS NULL THEN
    RAISE EXCEPTION 'invalid_lock_request';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_actor FOR UPDATE;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id FOR UPDATE;
  -- Enforce Owner / active Room Admin ('admin') / Staff ONLY (keep 'mod' out).
  IF NOT FOUND OR NOT COALESCE(public.is_live_room_settings_admin(p_room_id, v_actor), false) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
    FROM famo_private.room_lock_requests
   WHERE actor_id = v_actor AND request_id = p_request_id;

  IF FOUND THEN
    IF v_old.room_id IS DISTINCT FROM p_room_id
       OR v_old.locked IS DISTINCT FROM p_locked
       OR v_old.duration_hours IS DISTINCT FROM p_duration_hours
       OR v_old.pin_digest IS DISTINCT FROM pg_catalog.md5(p_pin) THEN
      RAISE EXCEPTION 'request_conflict';
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'coins_spent', v_old.coins_spent,
      'is_locked', v_room.is_locked,
      'lock_expires_at', v_room.lock_expires_at
    );
  END IF;

  v_expiry := v_room.lock_expires_at;

  IF p_locked THEN
    IF p_pin IS NULL OR pg_catalog.btrim(p_pin) !~ '^[0-9]{4}$' THEN
      RAISE EXCEPTION 'invalid_lock_pin';
    END IF;

    CASE p_duration_hours
      WHEN 0 THEN
        IF v_expiry IS NOT NULL AND v_expiry <= clock_timestamp() THEN
          RAISE EXCEPTION 'active_lock_plan_required';
        END IF;
      WHEN 24 THEN v_cost := 500;
      WHEN 168 THEN v_cost := 3000;
      WHEN 720 THEN v_cost := 10000;
      ELSE RAISE EXCEPTION 'invalid_lock_plan';
    END CASE;

    IF v_cost > 0 THEN
      SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_actor FOR UPDATE;
      IF NOT FOUND OR COALESCE(v_coins, 0) < v_cost THEN
        RAISE EXCEPTION 'insufficient_coins';
      END IF;
      UPDATE public.wallets SET coins = coins - v_cost, updated_at = now() WHERE user_id = v_actor;
      -- Stack purchased hours onto remaining active lock duration instead of discarding paid time.
      v_expiry := greatest(coalesce(v_expiry, clock_timestamp()), clock_timestamp()) + make_interval(hours => p_duration_hours);
    END IF;
  ELSE
    IF p_duration_hours <> 0 OR p_pin IS NOT NULL THEN
      RAISE EXCEPTION 'invalid_unlock_request';
    END IF;
    v_expiry := NULL;
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  UPDATE public.live_rooms
     SET is_locked = p_locked,
         lock_expires_at = v_expiry,
         pin_hash = CASE WHEN p_locked THEN public.hash_room_pin(pg_catalog.btrim(p_pin)) ELSE NULL END,
         lock_pin = NULL,
         updated_at = now()
   WHERE id = p_room_id;

  INSERT INTO famo_private.room_lock_requests (
    actor_id, request_id, room_id, locked, duration_hours, pin_digest, coins_spent
  )
  VALUES (
    v_actor, p_request_id, p_room_id, p_locked, p_duration_hours, pg_catalog.md5(p_pin), v_cost
  );

  IF v_cost > 0 THEN
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'room_lock_purchase',
      -v_cost,
      'Room lock package',
      jsonb_build_object('room_id', p_room_id, 'request_id', p_request_id, 'duration_hours', p_duration_hours)
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'coins_spent', v_cost,
    'is_locked', p_locked,
    'lock_expires_at', v_expiry
  );
END;
$$;

-- Direct Invite Links RPCs (Owner, active Room Admin 'admin', or Platform Staff ONLY)
CREATE OR REPLACE FUNCTION public.create_room_direct_invite(
  p_room_id uuid,
  p_valid_hours integer DEFAULT 24
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_hours integer := GREATEST(1, LEAST(COALESCE(p_valid_hours, 24), 720));
  v_token text;
  v_row public.live_room_invite_tokens%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = p_room_id AND r.is_active = true) THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  v_token := pg_catalog.replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  INSERT INTO public.live_room_invite_tokens (
    room_id,
    token,
    created_by,
    expires_at
  )
  VALUES (
    p_room_id,
    v_token,
    v_actor,
    clock_timestamp() + make_interval(hours => v_hours)
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_row.id,
    'room_id', v_row.room_id,
    'token', v_row.token,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_room_direct_invite(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_room_direct_invite(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_room_direct_invites(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = p_room_id) THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.live_room_invite_tokens
     SET revoked_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND revoked_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'revoked_count', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_room_direct_invites(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_room_direct_invites(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_room_direct_invites(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'token', t.token,
      'expires_at', t.expires_at,
      'created_at', t.created_at
    )
    ORDER BY t.created_at DESC
  ), '[]'::jsonb)
    INTO v_rows
    FROM public.live_room_invite_tokens t
   WHERE t.room_id = p_room_id
     AND t.revoked_at IS NULL
     AND t.expires_at > clock_timestamp();

  RETURN jsonb_build_object('success', true, 'invites', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.list_room_direct_invites(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_room_direct_invites(uuid) TO authenticated;

-- Allow authorized entry into active public or hidden (link/invite) rooms while keeping un-admitted hidden room access tight
CREATE OR REPLACE FUNCTION famo_private.room_can_enter(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.status = 'active'
         AND COALESCE(r.is_active, true) = true
         AND (
           r.visibility = 'public'
           OR r.owner_user_id = auth.uid()
           OR COALESCE(famo_private.can_manage_rooms(), false)
           OR (
             r.visibility = 'hidden'
             AND (
               pg_catalog.current_setting('app.allow_hidden_room_entry', true) = 'on'
               OR EXISTS (
                 SELECT 1
                   FROM public.live_room_participants lrp
                  WHERE lrp.room_id = r.id
                    AND lrp.user_id = auth.uid()
                    AND lrp.left_at IS NULL
                    AND lrp.admitted_at IS NOT NULL
               )
               OR EXISTS (
                 SELECT 1
                   FROM public.live_room_roles rr
                  WHERE rr.room_id = r.id
                    AND rr.user_id = auth.uid()
                    AND rr.revoked_at IS NULL
                    AND lower(rr.role) IN ('admin', 'mod')
               )
             )
           )
         )
    );
$$;

REVOKE ALL ON FUNCTION famo_private.room_can_enter(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION famo_private.room_can_enter(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.room_can_read(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND (
           (r.status = 'active' AND r.visibility = 'public')
           OR r.owner_user_id = auth.uid()
           OR COALESCE(famo_private.can_manage_rooms(), false)
           OR (
             r.status = 'active'
             AND r.visibility = 'hidden'
             AND (
               EXISTS (
                 SELECT 1
                   FROM public.live_room_participants lrp
                  WHERE lrp.room_id = r.id
                    AND lrp.user_id = auth.uid()
                    AND lrp.left_at IS NULL
                    AND lrp.admitted_at IS NOT NULL
               )
               OR EXISTS (
                 SELECT 1
                   FROM public.live_room_roles rr
                  WHERE rr.room_id = r.id
                    AND rr.user_id = auth.uid()
                    AND rr.revoked_at IS NULL
                    AND lower(rr.role) IN ('admin', 'mod')
               )
             )
           )
         )
    );
$$;

REVOKE ALL ON FUNCTION famo_private.room_can_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION famo_private.room_can_read(uuid) TO authenticated;

-- Drop old 2-arg join_live_room and replace with unified 3-arg join_live_room(p_room_id, p_pin, p_invite_token)
-- Removes role='mod' PIN bypass; enforces 4-digit PIN or direct invite token; evicts other rooms.
DROP FUNCTION IF EXISTS public.join_live_room(uuid, text);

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
    SET left_at = NULL,
        last_seen_at = v_now,
        admitted_at = v_now;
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
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = v_now,
        joined_at = CASE
          WHEN public.live_room_presence.room_id = EXCLUDED.room_id
            THEN public.live_room_presence.joined_at
          ELSE v_now
        END;

  RETURN jsonb_build_object('success', true, 'room_id', p_room_id);
END;
$$;

REVOKE ALL ON FUNCTION public.join_live_room(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_live_room(uuid, text, text) TO authenticated;

-- Harden enter_live_room: require auth + admission + evict other rooms (never bypass PIN)
CREATE OR REPLACE FUNCTION public.enter_live_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(famo_private.room_can_enter(p_room_id), false)
     OR COALESCE(public.is_room_banned(p_room_id), false)
     OR COALESCE(public.room_admission_access(p_room_id), false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_admission_required' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.evict_user_other_rooms(v_uid, p_room_id);

  UPDATE public.live_room_participants
     SET last_seen_at = v_now,
         left_at = NULL,
         admitted_at = COALESCE(admitted_at, v_now)
   WHERE room_id = p_room_id
     AND user_id = v_uid;

  INSERT INTO public.live_room_presence (user_id, room_id, last_seen, joined_at)
  VALUES (v_uid, p_room_id, v_now, v_now)
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = v_now,
        joined_at = CASE
          WHEN public.live_room_presence.room_id = EXCLUDED.room_id
            THEN public.live_room_presence.joined_at
          ELSE v_now
        END;
END;
$$;

REVOKE ALL ON FUNCTION public.enter_live_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enter_live_room(uuid) TO authenticated;

-- Unify leave_live_room into a single signature: leave_live_room(p_room_id uuid DEFAULT NULL)
DROP FUNCTION IF EXISTS public.leave_live_room();
DROP FUNCTION IF EXISTS public.leave_live_room(uuid);

CREATE OR REPLACE FUNCTION public.leave_live_room(p_room_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    PERFORM famo_private.evict_user_other_rooms(v_user, NULL);
  ELSE
    UPDATE public.live_room_mic_seats
       SET user_id = NULL,
           occupied_at = NULL,
           updated_at = v_now
     WHERE room_id = p_room_id
       AND user_id = v_user;

    UPDATE public.live_room_mic_sessions
       SET ended_at = v_now
     WHERE room_id = p_room_id
       AND user_id = v_user
       AND ended_at IS NULL;

    UPDATE public.live_room_mic_requests
       SET status = 'canceled',
           decided_at = v_now,
           decided_by = v_user
     WHERE room_id = p_room_id
       AND user_id = v_user
       AND lower(COALESCE(status, '')) = 'pending';

    UPDATE public.live_room_participants
       SET left_at = v_now,
           last_seen_at = v_now,
           admitted_at = NULL
     WHERE room_id = p_room_id
       AND user_id = v_user
       AND left_at IS NULL;

    DELETE FROM public.live_room_presence
     WHERE user_id = v_user
       AND room_id = p_room_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'room_id', p_room_id);
END;
$$;

REVOKE ALL ON FUNCTION public.leave_live_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_live_room(uuid) TO authenticated;

-- Sync touch_live_room_presence & heartbeat_live_room to keep both participants & presence fresh
CREATE OR REPLACE FUNCTION public.touch_live_room_presence(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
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
     AND admitted_at IS NOT NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  INSERT INTO public.live_room_presence (user_id, room_id, last_seen, joined_at)
  VALUES (v_uid, p_room_id, v_now, v_now)
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = v_now;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.heartbeat_live_room()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT room_id INTO v_room_id
    FROM public.live_room_presence
   WHERE user_id = v_uid;

  IF v_room_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.live_room_presence
     SET last_seen = v_now
   WHERE user_id = v_uid;

  UPDATE public.live_room_participants
     SET last_seen_at = v_now
   WHERE room_id = v_room_id
     AND user_id = v_uid
     AND left_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.heartbeat_live_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heartbeat_live_room() TO authenticated;

-- Fix cleanup_stale_live_room_participants: supports p_room_id NULL, nullable last_seen_at,
-- cleans orphaned presence, stale mic seats, stale mic sessions, and expired demo sessions.
DROP FUNCTION IF EXISTS public.cleanup_stale_live_room_participants(uuid, integer);

CREATE OR REPLACE FUNCTION public.cleanup_stale_live_room_participants(
  p_room_id uuid DEFAULT NULL,
  p_idle_seconds integer DEFAULT 90
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_idle integer := GREATEST(30, LEAST(COALESCE(p_idle_seconds, 90), 86400));
  v_cutoff timestamptz := clock_timestamp() - make_interval(secs => v_idle);
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  WITH closed AS (
    UPDATE public.live_room_participants p
       SET left_at = clock_timestamp(),
           admitted_at = NULL
     WHERE (p_room_id IS NULL OR p.room_id = p_room_id)
       AND p.left_at IS NULL
       AND COALESCE(p.last_seen_at, p.joined_at, clock_timestamp() - interval '1 day') < v_cutoff
     RETURNING p.room_id, p.user_id
  )
  SELECT count(*)::integer INTO v_count FROM closed;

  UPDATE public.live_room_mic_seats s
     SET user_id = NULL,
         occupied_at = NULL,
         updated_at = clock_timestamp()
   WHERE (p_room_id IS NULL OR s.room_id = p_room_id)
     AND s.user_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.live_room_participants p
        WHERE p.room_id = s.room_id
          AND p.user_id = s.user_id
          AND p.left_at IS NULL
          AND COALESCE(p.is_banned, false) = false
     );

  UPDATE public.live_room_mic_sessions ms
     SET ended_at = clock_timestamp()
   WHERE (p_room_id IS NULL OR ms.room_id = p_room_id)
     AND ms.ended_at IS NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.live_room_mic_seats s
        WHERE s.room_id = ms.room_id
          AND s.user_id = ms.user_id
     );

  DELETE FROM public.live_room_presence pr
   WHERE (p_room_id IS NULL OR pr.room_id = p_room_id)
     AND (
       COALESCE(pr.last_seen, pr.joined_at, clock_timestamp() - interval '1 day') < v_cutoff
       OR NOT EXISTS (
         SELECT 1
           FROM public.live_room_participants p
          WHERE p.room_id = pr.room_id
            AND p.user_id = pr.user_id
            AND p.left_at IS NULL
            AND COALESCE(p.is_banned, false) = false
       )
     );

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= clock_timestamp();

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_stale_live_room_participants(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_live_room_participants(uuid, integer) TO authenticated;


-- ============================================================================
-- 4. MISSING MIC / SETTINGS / CHAT / MODERATION RPCS
-- ============================================================================
-- Create take_mic_seat matching LiveRoomPage.jsx ({ p_room_id, p_user_id, p_seat_no } or { p_room_id, p_seat_no })
CREATE OR REPLACE FUNCTION public.take_mic_seat(
  p_room_id uuid,
  p_seat_no integer DEFAULT NULL,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_seat_no integer := p_seat_no;
  v_existing_seat integer;
  v_allowed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF COALESCE(public.room_admission_access(p_room_id), false) IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id;
  IF NOT FOUND OR NOT COALESCE(v_room.is_active, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  IF public.is_live_room_admin_or_owner(p_room_id) OR v_room.mic_mode = 'open' THEN
    v_allowed := true;
  ELSIF EXISTS (
    SELECT 1
      FROM famo_private.bauth1_mic_invites i
     WHERE i.room_id = p_room_id
       AND i.actor_id = v_uid
       AND (v_seat_no IS NULL OR i.seat_no = v_seat_no)
       AND famo_private.bauth1_valid_invite(i.request_id, p_room_id, v_uid, i.seat_no)
  ) THEN
    v_allowed := true;
  ELSIF EXISTS (
    SELECT 1
      FROM public.live_room_mic_requests r
     WHERE r.room_id = p_room_id
       AND r.user_id = v_uid
       AND lower(r.status) = 'approved'
  ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'mic_mode_requests_only');
  END IF;

  SELECT seat_no INTO v_existing_seat
    FROM public.live_room_mic_seats
   WHERE room_id = p_room_id AND user_id = v_uid
   FOR UPDATE;

  IF v_seat_no IS NULL THEN
    IF v_existing_seat IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'seat_no', v_existing_seat, 'seat_index', v_existing_seat, 'user_id', v_uid, 'already_on_seat', true);
    END IF;
    SELECT seat_no INTO v_seat_no
      FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND user_id IS NULL
       AND COALESCE(locked, false) = false
     ORDER BY seat_no
     LIMIT 1
     FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
    END IF;
  ELSE
    IF v_existing_seat = v_seat_no THEN
      RETURN jsonb_build_object('success', true, 'seat_no', v_seat_no, 'seat_index', v_seat_no, 'user_id', v_uid, 'already_on_seat', true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = v_seat_no) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_found');
    END IF;
    IF EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = v_seat_no AND COALESCE(locked, false) = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_locked');
    END IF;
    IF EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = v_seat_no AND user_id IS NOT NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_occupied');
    END IF;
  END IF;

  IF v_existing_seat IS NOT NULL THEN
    INSERT INTO famo_private.bauth1_mic_transition (room_id, actor_id, transaction_id)
    VALUES (p_room_id, v_uid, txid_current())
    ON CONFLICT (room_id, actor_id) DO UPDATE SET transaction_id = EXCLUDED.transaction_id;

    UPDATE public.live_room_mic_seats
       SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
     WHERE room_id = p_room_id AND seat_no = v_existing_seat AND user_id = v_uid;

    UPDATE public.live_room_mic_sessions
       SET ended_at = clock_timestamp()
     WHERE room_id = p_room_id AND user_id = v_uid AND ended_at IS NULL;
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = v_uid,
         occupied_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND seat_no = v_seat_no
     AND user_id IS NULL
     AND COALESCE(locked, false) = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
  END IF;

  INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
  SELECT p_room_id, v_seat_no, v_uid, clock_timestamp()
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_mic_sessions
      WHERE room_id = p_room_id AND user_id = v_uid AND ended_at IS NULL
   );

  DELETE FROM famo_private.bauth1_mic_transition
   WHERE room_id = p_room_id AND actor_id = v_uid;

  RETURN jsonb_build_object('success', true, 'seat_no', v_seat_no, 'seat_index', v_seat_no, 'user_id', v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.take_mic_seat(uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_mic_seat(uuid, integer, uuid) TO authenticated;

-- Replace 2-arg take_mic_seat_mod_or_owner with unified 3-arg (p_target_user_id DEFAULT NULL)
DROP FUNCTION IF EXISTS public.take_mic_seat_mod_or_owner(uuid, integer);

CREATE OR REPLACE FUNCTION public.take_mic_seat_mod_or_owner(
  p_room_id uuid,
  p_seat_no integer,
  p_target_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_target uuid := COALESCE(p_target_user_id, v_actor);
  v_existing_seat integer;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (public.is_live_room_admin_or_owner(p_room_id) OR COALESCE(famo_private.can_manage_rooms(), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF v_target IS NULL OR famo_private.is_demo_visitor_account(v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF NOT famo_private.bauth1_admitted(p_room_id, v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = p_seat_no) THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_found');
  END IF;

  SELECT seat_no INTO v_existing_seat
    FROM public.live_room_mic_seats
   WHERE room_id = p_room_id AND user_id = v_target
   FOR UPDATE;

  IF v_existing_seat = p_seat_no THEN
    RETURN jsonb_build_object('success', true, 'seat_no', p_seat_no, 'seat_index', p_seat_no, 'user_id', v_target, 'already_on_seat', true);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.live_room_mic_seats
     WHERE room_id = p_room_id AND seat_no = p_seat_no AND (user_id IS NOT NULL OR COALESCE(locked, false) = true)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
  END IF;

  IF v_existing_seat IS NOT NULL THEN
    UPDATE public.live_room_mic_seats
       SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
     WHERE room_id = p_room_id AND seat_no = v_existing_seat AND user_id = v_target;

    UPDATE public.live_room_mic_sessions
       SET ended_at = clock_timestamp()
     WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL;
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = v_target,
         occupied_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND seat_no = p_seat_no
     AND user_id IS NULL
     AND COALESCE(locked, false) = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
  END IF;

  INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
  SELECT p_room_id, p_seat_no, v_target, clock_timestamp()
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_mic_sessions
      WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL
   );

  RETURN jsonb_build_object('success', true, 'seat_no', p_seat_no, 'seat_index', p_seat_no, 'user_id', v_target);
END;
$$;

REVOKE ALL ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) TO authenticated;

-- Create set_live_room_mic_mode (Owner, active Room Admin 'admin', or Staff ONLY — NOT 'mod')
CREATE OR REPLACE FUNCTION public.set_live_room_mic_mode(
  p_room_id uuid,
  p_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_mode text := lower(pg_catalog.btrim(coalesce(p_mode, '')));
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_management_required');
  END IF;

  IF v_mode NOT IN ('open', 'requests') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_mic_mode');
  END IF;

  UPDATE public.live_rooms
     SET mic_mode = v_mode,
         updated_at = now()
   WHERE id = p_room_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'room_id', p_room_id, 'mic_mode', v_mode);
END;
$$;

REVOKE ALL ON FUNCTION public.set_live_room_mic_mode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_live_room_mic_mode(uuid, text) TO authenticated;

-- Create update_live_room_settings_secure (Owner, active Room Admin 'admin', or Staff ONLY — excludes 'mod')
CREATE OR REPLACE FUNCTION public.update_live_room_settings_secure(
  p_room_id uuid,
  p_patch jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_title text;
  v_topic text;
  v_description text;
  v_category text;
  v_visibility text;
  v_max_mics integer;
  v_mic_mode text;
  v_welcome text;
  v_avatar_url text;
  v_bg_url text;
  v_business_page_id uuid;
  v_chat_disabled boolean;
  v_old_max_mics integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_settings_patch' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_settings_admin_required' USING ERRCODE = '42501';
  END IF;

  v_old_max_mics := v_room.max_mics;
  v_title := v_room.title;
  v_topic := v_room.topic;
  v_description := v_room.description;
  v_category := v_room.category;
  v_visibility := v_room.visibility;
  v_max_mics := v_room.max_mics;
  v_mic_mode := v_room.mic_mode;
  v_welcome := v_room.welcome_message;
  v_avatar_url := v_room.avatar_url;
  v_bg_url := v_room.background_url;
  v_business_page_id := v_room.business_page_id;
  v_chat_disabled := COALESCE(v_room.chat_disabled, false);

  IF p_patch ? 'title' THEN
    v_title := pg_catalog.btrim(coalesce(p_patch->>'title', ''));
    IF v_title = '' THEN
      RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
    END IF;
    v_title := left(v_title, 120);
  END IF;

  IF p_patch ? 'topic' THEN
    v_topic := NULLIF(left(pg_catalog.btrim(coalesce(p_patch->>'topic', '')), 200), '');
  END IF;

  IF p_patch ? 'description' THEN
    v_description := left(pg_catalog.btrim(coalesce(p_patch->>'description', '')), 2000);
  END IF;

  IF p_patch ? 'category' THEN
    v_category := NULLIF(lower(pg_catalog.btrim(coalesce(p_patch->>'category', ''))), '');
    IF v_category IS NOT NULL AND v_category !~ '^[a-z][a-z0-9_-]{0,63}$' THEN
      RAISE EXCEPTION 'invalid_category' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'visibility' THEN
    v_visibility := lower(pg_catalog.btrim(coalesce(p_patch->>'visibility', '')));
    IF v_visibility NOT IN ('public', 'hidden') THEN
      RAISE EXCEPTION 'invalid_visibility' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'max_mics' THEN
    v_max_mics := (p_patch->>'max_mics')::integer;
    IF v_max_mics IS NULL OR v_max_mics < 2 OR v_max_mics > 12 THEN
      RAISE EXCEPTION 'invalid_max_mics' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'mic_mode' THEN
    v_mic_mode := lower(pg_catalog.btrim(coalesce(p_patch->>'mic_mode', '')));
    IF v_mic_mode NOT IN ('open', 'requests') THEN
      RAISE EXCEPTION 'invalid_mic_mode' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'welcome_message' THEN
    v_welcome := left(pg_catalog.btrim(coalesce(p_patch->>'welcome_message', '')), 500);
  END IF;

  IF p_patch ? 'avatar_url' THEN
    v_avatar_url := NULLIF(pg_catalog.btrim(coalesce(p_patch->>'avatar_url', '')), '');
    IF COALESCE(famo_private.quality_enabled(), false) AND v_avatar_url IS NULL THEN
      RAISE EXCEPTION 'room_cover_required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_patch ? 'background_url' THEN
    v_bg_url := NULLIF(pg_catalog.btrim(coalesce(p_patch->>'background_url', '')), '');
  END IF;

  IF p_patch ? 'business_page_id' THEN
    IF NULLIF(pg_catalog.btrim(coalesce(p_patch->>'business_page_id', '')), '') IS NULL THEN
      v_business_page_id := NULL;
    ELSE
      v_business_page_id := (p_patch->>'business_page_id')::uuid;
      IF NOT EXISTS (
        SELECT 1
          FROM public.business_pages bp
         WHERE bp.id = v_business_page_id
           AND bp.owner_user_id = v_room.owner_user_id
           AND bp.is_active = true
      ) THEN
        RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF p_patch ? 'chat_disabled' THEN
    v_chat_disabled := COALESCE((p_patch->>'chat_disabled')::boolean, false);
  END IF;

  UPDATE public.live_rooms
     SET title = v_title,
         topic = v_topic,
         description = v_description,
         category = v_category,
         visibility = v_visibility,
         max_mics = v_max_mics,
         mic_mode = v_mic_mode,
         welcome_message = v_welcome,
         avatar_url = v_avatar_url,
         background_url = v_bg_url,
         business_page_id = v_business_page_id,
         chat_disabled = v_chat_disabled,
         updated_at = now()
   WHERE id = p_room_id
   RETURNING * INTO v_room;

  IF v_max_mics > v_old_max_mics THEN
    PERFORM public.ensure_room_seats(p_room_id);
  ELSIF v_max_mics < v_old_max_mics THEN
    UPDATE public.live_room_mic_sessions ms
       SET ended_at = clock_timestamp()
      WHERE ms.room_id = p_room_id
        AND ms.ended_at IS NULL
        AND ms.seat_no > v_max_mics;

    DELETE FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND seat_no > v_max_mics;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_live_room_settings_secure(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_live_room_settings_secure(uuid, jsonb) TO authenticated;

-- Create toggle_live_room_chat_disabled (Owner, Room Admin, Room Mod, or Platform Staff)
CREATE OR REPLACE FUNCTION public.toggle_live_room_chat_disabled(
  p_room_id uuid,
  p_disabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_disabled boolean := COALESCE(p_disabled, false);
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = p_room_id) THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_live_room_owner(p_room_id)
    OR COALESCE(famo_private.can_manage_rooms(), false)
    OR COALESCE(public.is_staff_member(), false)
    OR (public.is_live_room_admin_or_owner(p_room_id) AND COALESCE(public.room_admission_access(p_room_id), false))
  ) THEN
    RAISE EXCEPTION 'room_moderation_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.live_rooms
     SET chat_disabled = v_disabled,
         updated_at = now()
   WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'chat_disabled', v_disabled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_live_room_chat_disabled(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_live_room_chat_disabled(uuid, boolean) TO authenticated;

-- Fix send_live_room_message to enforce mutes, chat_disabled/chat_locked, and max length
CREATE OR REPLACE FUNCTION public.send_live_room_message(
  p_room_id uuid,
  p_content_type text,
  p_content text DEFAULT NULL,
  p_attachment_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_mid bigint;
  v_ct text := lower(pg_catalog.btrim(coalesce(p_content_type, '')));
  v_content text := p_content;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF COALESCE(public.room_admission_access(p_room_id), false) IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.live_room_mutes m
     WHERE m.room_id = p_room_id
       AND m.user_id = v_user
       AND m.is_active = true
       AND m.revoked_at IS NULL
       AND (m.muted_until IS NULL OR m.muted_until > now())
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_muted');
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.live_rooms r
     WHERE r.id = p_room_id
       AND (COALESCE(r.chat_disabled, false) = true OR COALESCE(r.chat_locked, false) = true)
  )
  AND COALESCE(public.is_live_room_admin_or_owner(p_room_id), false) IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'chat_disabled');
  END IF;

  IF v_ct NOT IN ('text', 'image', 'voice') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_content_type');
  END IF;

  IF v_ct = 'text' THEN
    v_content := pg_catalog.btrim(coalesce(p_content, ''));
    IF v_content = '' THEN
      RETURN jsonb_build_object('success', false, 'error', 'empty_message');
    END IF;
    IF char_length(v_content) > 500 THEN
      RETURN jsonb_build_object('success', false, 'error', 'message_too_long');
    END IF;
  END IF;

  INSERT INTO public.live_room_messages (room_id, sender_user_id, content_type, content, attachment_url)
  VALUES (p_room_id, v_user, v_ct, v_content, p_attachment_url)
  RETURNING id INTO v_mid;

  RETURN jsonb_build_object('success', true, 'message_id', v_mid);
END;
$$;

-- Fix send_mic_invite so existing pending request/invite doesn't throw 23505
CREATE OR REPLACE FUNCTION public.send_mic_invite(
  p_room_id uuid,
  p_target_user_id uuid,
  p_seat_no integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sender uuid := auth.uid();
  v_req_id bigint;
BEGIN
  IF v_sender IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.is_live_room_admin_or_owner(p_room_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF p_target_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_target');
  END IF;

  IF p_seat_no IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_seat_no');
  END IF;

  IF famo_private.is_demo_visitor_account(p_target_user_id)
     OR NOT famo_private.bauth1_admitted(p_room_id, p_target_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND seat_no = p_seat_no
       AND COALESCE(locked, false) = false
       AND user_id IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available', 'seat_no', p_seat_no);
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.live_room_mic_requests
     WHERE room_id = p_room_id
       AND user_id = p_target_user_id
       AND lower(status) = 'pending'
       AND COALESCE(note, '') LIKE ('invite|seat:' || p_seat_no::text || '|%')
  ) THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'seat_no', p_seat_no, 'user_id', p_target_user_id);
  END IF;

  -- Cancel any older pending request/invite for this user in this room so unique index does not collide
  UPDATE public.live_room_mic_requests
     SET status = 'canceled',
         decided_at = clock_timestamp(),
         decided_by = v_sender
   WHERE room_id = p_room_id
     AND user_id = p_target_user_id
     AND lower(status) = 'pending';

  INSERT INTO public.live_room_mic_requests (room_id, user_id, status, note)
  VALUES (
    p_room_id,
    p_target_user_id,
    'pending',
    'invite|seat:' || p_seat_no::text || '|by:' || v_sender::text || '|ts:' || extract(epoch FROM now())::bigint::text
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'seat_no', p_seat_no, 'user_id', p_target_user_id);
END;
$$;

-- Fix moderation RPCs to enforce role hierarchy (mods cannot target owner, admin, or peer mods)
CREATE OR REPLACE FUNCTION public.remove_user_from_mic(p_room_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := auth.uid();
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_admin <> p_user_id AND NOT public.can_moderate_room_target(p_room_id, v_admin, p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL,
         occupied_at = NULL,
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = p_user_id;

  UPDATE public.live_room_mic_sessions
     SET ended_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = p_user_id
     AND ended_at IS NULL;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.kick_user_from_room(p_room_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.can_moderate_room_target(p_room_id, v_actor, p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
   WHERE room_id = p_room_id AND user_id = p_user_id;

  UPDATE public.live_room_mic_sessions
     SET ended_at = clock_timestamp()
   WHERE room_id = p_room_id AND user_id = p_user_id AND ended_at IS NULL;

  UPDATE public.live_room_participants
     SET left_at = clock_timestamp(),
         last_seen_at = clock_timestamp(),
         admitted_at = NULL
   WHERE room_id = p_room_id AND user_id = p_user_id AND left_at IS NULL;

  DELETE FROM public.live_room_presence
   WHERE room_id = p_room_id AND user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.kick_user(p_room_id uuid, p_target_user uuid, p_hours integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_until timestamptz := clock_timestamp() + make_interval(hours => GREATEST(1, COALESCE(p_hours, 1)));
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(famo_private.room_can_enter(p_room_id), false) OR NOT public.can_moderate_room_target(p_room_id, v_actor, p_target_user) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  INSERT INTO public.live_room_bans (room_id, user_id, banned_by, banned_until, is_active, revoked_at)
  VALUES (p_room_id, p_target_user, v_actor, v_until, true, NULL)
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET banned_by = v_actor,
        banned_until = v_until,
        is_active = true,
        revoked_at = NULL;

  UPDATE public.live_room_participants
     SET banned_until = v_until,
         left_at = COALESCE(left_at, clock_timestamp()),
         admitted_at = NULL
   WHERE room_id = p_room_id AND user_id = p_target_user;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
   WHERE room_id = p_room_id AND user_id = p_target_user;

  DELETE FROM public.live_room_presence
   WHERE room_id = p_room_id AND user_id = p_target_user;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.ban_user(p_room_id uuid, p_target_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(famo_private.room_can_enter(p_room_id), false) OR NOT public.can_moderate_room_target(p_room_id, v_actor, p_target_user) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  INSERT INTO public.live_room_bans (room_id, user_id, banned_by, banned_until, is_active, revoked_at)
  VALUES (p_room_id, p_target_user, v_actor, NULL, true, NULL)
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET banned_by = v_actor,
        banned_until = NULL,
        is_active = true,
        revoked_at = NULL;

  UPDATE public.live_room_participants
     SET is_banned = true,
         left_at = COALESCE(left_at, clock_timestamp()),
         admitted_at = NULL
   WHERE room_id = p_room_id AND user_id = p_target_user;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
   WHERE room_id = p_room_id AND user_id = p_target_user;

  DELETE FROM public.live_room_presence
   WHERE room_id = p_room_id AND user_id = p_target_user;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.unban_user(p_room_id uuid, p_target_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(famo_private.room_can_enter(p_room_id), false) OR NOT public.can_moderate_room_target(p_room_id, v_actor, p_target_user) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  UPDATE public.live_room_bans
     SET is_active = false,
         revoked_at = clock_timestamp()
   WHERE room_id = p_room_id AND user_id = p_target_user;

  UPDATE public.live_room_participants
     SET is_banned = false,
         banned_until = NULL
   WHERE room_id = p_room_id AND user_id = p_target_user;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.mute_room_user(
  p_room_id uuid,
  p_user_id uuid,
  p_minutes integer DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_until timestamptz := CASE
    WHEN p_minutes IS NOT NULL AND p_minutes > 0 THEN clock_timestamp() + make_interval(mins => LEAST(p_minutes, 43200))
    ELSE NULL
  END;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.can_moderate_room_target(p_room_id, v_actor, p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  INSERT INTO public.live_room_mutes (room_id, user_id, muted_by, muted_until, reason, is_active, revoked_at, updated_at)
  VALUES (p_room_id, p_user_id, v_actor, v_until, NULLIF(pg_catalog.btrim(coalesce(p_reason, '')), ''), true, NULL, clock_timestamp())
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET muted_by = v_actor,
        muted_until = v_until,
        reason = COALESCE(EXCLUDED.reason, public.live_room_mutes.reason),
        is_active = true,
        revoked_at = NULL,
        updated_at = clock_timestamp();

  RETURN jsonb_build_object('success', true, 'muted_until', v_until);
END;
$$;

REVOKE ALL ON FUNCTION public.mute_room_user(uuid, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mute_room_user(uuid, uuid, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unmute_room_user(
  p_room_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.can_moderate_room_target(p_room_id, v_actor, p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  UPDATE public.live_room_mutes
     SET is_active = false,
         revoked_at = clock_timestamp(),
         muted_by = v_actor,
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.unmute_room_user(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unmute_room_user(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reset_live_room_gift_counters(p_room_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = p_room_id) THEN
    RETURN json_build_object('success', false, 'error', 'Room not found');
  END IF;

  IF NOT public.is_live_room_admin_or_owner(p_room_id) THEN
    RETURN json_build_object('success', false, 'error', 'Not allowed');
  END IF;

  UPDATE public.live_rooms
     SET gift_counters_reset_at = NOW()
   WHERE id = p_room_id;

  RETURN json_build_object('success', true, 'reset_at', NOW());
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_live_room_messages(p_room_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR (NOT public.is_live_room_owner(p_room_id) AND NOT COALESCE(famo_private.can_manage_rooms(), false) AND public.room_admission_access(p_room_id) IS DISTINCT FROM true)
     OR public.is_live_room_admin_or_owner(p_room_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_moderation_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.live_room_messages
     SET deleted_at = NOW()
   WHERE room_id = p_room_id
     AND deleted_at IS NULL;

  RETURN json_build_object('success', true);
END;
$$;


-- ============================================================================
-- 5. REALTIME PUBLICATION + RLS HARDENING + STORAGE + VIEWS + LEADERBOARD RPC
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'live_room_roles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_room_roles;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'room_songs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.room_songs;
  END IF;
END
$$;

-- Tighten live_room_gift_events RLS
DROP POLICY IF EXISTS "Allow realtime for live_room_gift_events" ON public.live_room_gift_events;
DROP POLICY IF EXISTS "read live room gift events" ON public.live_room_gift_events;
DROP POLICY IF EXISTS "live_room_gift_events_select_joined" ON public.live_room_gift_events;
DROP POLICY IF EXISTS "live_room_gift_events_select_authorized" ON public.live_room_gift_events;
DROP POLICY IF EXISTS "rooms_management_read" ON public.live_room_gift_events;

CREATE POLICY "live_room_gift_events_select_authorized"
  ON public.live_room_gift_events
  FOR SELECT
  TO authenticated
  USING (
    public.can_access_live_room(room_id)
    OR public.is_live_room_owner(room_id)
    OR famo_private.can_manage_rooms()
  );

CREATE POLICY "rooms_management_read"
  ON public.live_room_gift_events
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (famo_private.room_can_read(room_id));

-- Tighten live_room_mic_requests RLS
DROP POLICY IF EXISTS "lrr_select" ON public.live_room_mic_requests;

-- Tighten live_room_mic_seats RLS (remove permissive 'true' and un-PIN-checked 'select_any_joined')
DROP POLICY IF EXISTS "lrms_select" ON public.live_room_mic_seats;
DROP POLICY IF EXISTS "live_room_mic_seats_select_any_joined" ON public.live_room_mic_seats;

-- Tighten live_room_roles RLS
DROP POLICY IF EXISTS "lrr_select_in_room" ON public.live_room_roles;
DROP POLICY IF EXISTS "live_room_roles_select_scoped" ON public.live_room_roles;
CREATE POLICY "live_room_roles_select_scoped"
  ON public.live_room_roles
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL AND (
      user_id = auth.uid()
      OR public.is_live_room_owner(room_id)
      OR famo_private.can_manage_rooms()
      OR public.can_access_live_room(room_id)
      OR EXISTS (
        SELECT 1
          FROM public.live_rooms r
         WHERE r.id = room_id
           AND r.is_active = true
           AND r.visibility = 'public'
           AND (r.is_locked = false OR (r.lock_expires_at IS NOT NULL AND r.lock_expires_at <= now()))
      )
    )
  );

-- Tighten live_room_presence RLS (block banned/unadmitted writes and locked-room snooping)
DROP POLICY IF EXISTS "lrp_upsert_self" ON public.live_room_presence;
DROP POLICY IF EXISTS "presence_upsert_own" ON public.live_room_presence;
DROP POLICY IF EXISTS "lrp_update_self" ON public.live_room_presence;
DROP POLICY IF EXISTS "lrp_insert_not_banned" ON public.live_room_presence;
DROP POLICY IF EXISTS "lrp_update_not_banned" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_insert_not_banned" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_update_not_banned" ON public.live_room_presence;
DROP POLICY IF EXISTS "lrp_select" ON public.live_room_presence;
DROP POLICY IF EXISTS "presence_select" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_select_scoped" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_write_admitted" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_insert_admitted" ON public.live_room_presence;
DROP POLICY IF EXISTS "live_room_presence_update_admitted" ON public.live_room_presence;

CREATE POLICY "live_room_presence_select_scoped"
  ON public.live_room_presence
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL AND (
      user_id = auth.uid()
      OR famo_private.can_manage_rooms()
      OR public.can_access_live_room(room_id)
      OR EXISTS (
        SELECT 1
          FROM public.live_rooms r
         WHERE r.id = room_id
           AND r.is_active = true
           AND r.visibility = 'public'
           AND (r.is_locked = false OR (r.lock_expires_at IS NOT NULL AND r.lock_expires_at <= now()))
      )
    )
  );

CREATE POLICY "live_room_presence_insert_admitted"
  ON public.live_room_presence
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND NOT public.is_room_banned(room_id)
    AND public.room_admission_access(room_id)
  );

CREATE POLICY "live_room_presence_update_admitted"
  ON public.live_room_presence
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND NOT public.is_room_banned(room_id)
    AND public.room_admission_access(room_id)
  )
  WITH CHECK (
    auth.uid() = user_id
    AND NOT public.is_room_banned(room_id)
    AND public.room_admission_access(room_id)
  );

-- Enforce moderation hierarchy on live_room_bans / live_room_mutes / live_room_kicks RLS
DROP POLICY IF EXISTS "lrb_insert_admin" ON public.live_room_bans;
DROP POLICY IF EXISTS "lrb_update_admin" ON public.live_room_bans;
DROP POLICY IF EXISTS "lrb_delete_admin" ON public.live_room_bans;

CREATE POLICY "lrb_insert_admin"
  ON public.live_room_bans
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_moderate_room_target(room_id, auth.uid(), user_id));

CREATE POLICY "lrb_update_admin"
  ON public.live_room_bans
  FOR UPDATE
  TO authenticated
  USING (public.can_moderate_room_target(room_id, auth.uid(), user_id))
  WITH CHECK (public.can_moderate_room_target(room_id, auth.uid(), user_id));

CREATE POLICY "lrb_delete_admin"
  ON public.live_room_bans
  FOR DELETE
  TO authenticated
  USING (public.can_moderate_room_target(room_id, auth.uid(), user_id));

DROP POLICY IF EXISTS "lrm_insert_mod_or_owner" ON public.live_room_mutes;
DROP POLICY IF EXISTS "lrm_update_mod_or_owner" ON public.live_room_mutes;
DROP POLICY IF EXISTS "lrm_delete_mod_or_owner" ON public.live_room_mutes;

CREATE POLICY "lrm_insert_mod_or_owner"
  ON public.live_room_mutes
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_moderate_room_target(room_id, auth.uid(), user_id));

CREATE POLICY "lrm_update_mod_or_owner"
  ON public.live_room_mutes
  FOR UPDATE
  TO authenticated
  USING (public.can_moderate_room_target(room_id, auth.uid(), user_id))
  WITH CHECK (public.can_moderate_room_target(room_id, auth.uid(), user_id));

CREATE POLICY "lrm_delete_mod_or_owner"
  ON public.live_room_mutes
  FOR DELETE
  TO authenticated
  USING (public.can_moderate_room_target(room_id, auth.uid(), user_id));

DROP POLICY IF EXISTS "lrk_insert_mod_or_owner" ON public.live_room_kicks;
CREATE POLICY "lrk_insert_mod_or_owner"
  ON public.live_room_kicks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND kicked_by = auth.uid()
    AND public.can_moderate_room_target(room_id, auth.uid(), user_id)
  );

-- Fix storage.objects room_avatars_* and room_backgrounds_* policies so users
-- cannot overwrite or delete another user's room avatars or backgrounds.
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "room_avatars_insert" ON storage.objects;
    DROP POLICY IF EXISTS "room_avatars_update" ON storage.objects;
    DROP POLICY IF EXISTS "room_avatars_delete" ON storage.objects;

    CREATE POLICY "room_avatars_insert"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'room_avatars'
        AND auth.uid() IS NOT NULL
        AND strpos(name, '..') = 0
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
          )
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      );

    CREATE POLICY "room_avatars_update"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'room_avatars'
        AND auth.uid() IS NOT NULL
        AND (
          owner = auth.uid()
          OR owner_id = (auth.uid())::text
          OR famo_private.can_manage_rooms()
          OR public.is_staff_member()
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      )
      WITH CHECK (
        bucket_id = 'room_avatars'
        AND auth.uid() IS NOT NULL
        AND strpos(name, '..') = 0
      );

    CREATE POLICY "room_avatars_delete"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'room_avatars'
        AND auth.uid() IS NOT NULL
        AND (
          owner = auth.uid()
          OR owner_id = (auth.uid())::text
          OR famo_private.can_manage_rooms()
          OR public.is_staff_member()
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      );

    DROP POLICY IF EXISTS "room_backgrounds_insert" ON storage.objects;
    DROP POLICY IF EXISTS "room_backgrounds_update" ON storage.objects;
    DROP POLICY IF EXISTS "room_backgrounds_delete" ON storage.objects;

    CREATE POLICY "room_backgrounds_insert"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'room_backgrounds'
        AND auth.uid() IS NOT NULL
        AND strpos(name, '..') = 0
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
          )
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      );

    CREATE POLICY "room_backgrounds_update"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'room_backgrounds'
        AND auth.uid() IS NOT NULL
        AND (
          owner = auth.uid()
          OR owner_id = (auth.uid())::text
          OR famo_private.can_manage_rooms()
          OR public.is_staff_member()
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      )
      WITH CHECK (
        bucket_id = 'room_backgrounds'
        AND auth.uid() IS NOT NULL
        AND strpos(name, '..') = 0
      );

    CREATE POLICY "room_backgrounds_delete"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'room_backgrounds'
        AND auth.uid() IS NOT NULL
        AND (
          owner = auth.uid()
          OR owner_id = (auth.uid())::text
          OR famo_private.can_manage_rooms()
          OR public.is_staff_member()
          OR EXISTS (
            SELECT 1 FROM public.live_rooms r
             WHERE r.id::text = (storage.foldername(name))[1]
               AND (r.owner_user_id = auth.uid() OR public.is_live_room_settings_admin(r.id, auth.uid()))
          )
        )
      );
  END IF;
END
$$;

-- Harden views: security_invoker=true on public-only views, security_barrier=true + room access checks on staff-fairness views
ALTER VIEW IF EXISTS public.v_live_room_gift_events_full SET (security_invoker = true, security_barrier = true);
ALTER VIEW IF EXISTS public.v_live_room_mic_requests SET (security_invoker = true, security_barrier = true);
ALTER VIEW IF EXISTS public.v_live_room_mic_seat_earnings SET (security_invoker = true, security_barrier = true);
ALTER VIEW IF EXISTS public.v_live_room_participants SET (security_invoker = true, security_barrier = true);

CREATE OR REPLACE VIEW public.v_room_top_senders_24h
WITH (security_barrier = true)
AS
SELECT room_id,
       sender_id AS user_id,
       sum(COALESCE(coins_spent, 0)) AS coins_sent_24h,
       sum(COALESCE(gems_awarded, 0)) AS gems_generated_24h,
       max(created_at) AS last_at
  FROM public.live_room_gift_events e
 WHERE auth.uid() IS NOT NULL
   AND (public.can_access_live_room(e.room_id) OR public.is_live_room_owner(e.room_id) OR famo_private.can_manage_rooms())
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.sender_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.receiver_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND e.created_at >= (now() - interval '24 hours')
 GROUP BY room_id, sender_id;

CREATE OR REPLACE VIEW public.v_room_top_senders_alltime
WITH (security_barrier = true)
AS
SELECT room_id,
       sender_id,
       COALESCE(sum(coins_spent), 0::bigint) AS total_coins,
       count(*) AS gifts_count,
       max(created_at) AS last_at
  FROM public.live_room_gift_events e
 WHERE auth.uid() IS NOT NULL
   AND (public.can_access_live_room(e.room_id) OR public.is_live_room_owner(e.room_id) OR famo_private.can_manage_rooms())
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.sender_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.receiver_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
 GROUP BY room_id, sender_id;

CREATE OR REPLACE VIEW public.v_room_top_receivers_24h
WITH (security_barrier = true)
AS
SELECT room_id,
       receiver_id AS user_id,
       sum(COALESCE(gems_awarded, 0)) AS gems_received_24h,
       sum(COALESCE(coins_spent, 0)) AS coins_caused_24h,
       max(created_at) AS last_at
  FROM public.live_room_gift_events e
 WHERE auth.uid() IS NOT NULL
   AND (public.can_access_live_room(e.room_id) OR public.is_live_room_owner(e.room_id) OR famo_private.can_manage_rooms())
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.sender_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.receiver_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND e.created_at >= (now() - interval '24 hours')
 GROUP BY room_id, receiver_id;

CREATE OR REPLACE VIEW public.v_room_top_receivers_alltime
WITH (security_barrier = true)
AS
SELECT room_id,
       receiver_id,
       COALESCE(sum(gems_awarded), 0::bigint) AS total_gems,
       count(*) AS gifts_count,
       max(created_at) AS last_at
  FROM public.live_room_gift_events e
 WHERE auth.uid() IS NOT NULL
   AND (public.can_access_live_room(e.room_id) OR public.is_live_room_owner(e.room_id) OR famo_private.can_manage_rooms())
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.sender_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
   AND EXISTS (
     SELECT 1 FROM public.profiles p
      WHERE p.id = e.receiver_id
        AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
        AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
   )
 GROUP BY room_id, receiver_id;

-- Revoke excessive write/anon grants on voice room views
DO $$
DECLARE
  v text;
BEGIN
  FOREACH v IN ARRAY ARRAY[
    'v_live_room_gift_events_full',
    'v_live_room_messages',
    'v_live_room_mic_requests',
    'v_live_room_mic_seat_earnings',
    'v_live_room_participants',
    'v_live_rooms_rank_1h',
    'v_live_rooms_rank_24h',
    'v_room_top_receivers_24h',
    'v_room_top_receivers_alltime',
    'v_room_top_senders_24h',
    'v_room_top_senders_alltime',
    'v_rooms_by_gift_activity_24h',
    'voice_rooms_public'
  ] LOOP
    IF to_regclass('public.' || v) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v);
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v);
    END IF;
  END LOOP;
END
$$;

-- Create get_live_room_leaderboard RPC supporting Senders/Receivers, 24h/7d/all, and reset timestamp
CREATE OR REPLACE FUNCTION public.get_live_room_leaderboard(
  p_room_id uuid,
  p_direction text DEFAULT 'senders',
  p_period text DEFAULT '24h',
  p_respect_reset boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_dir text := lower(pg_catalog.btrim(coalesce(p_direction, 'senders')));
  v_period text := lower(pg_catalog.btrim(coalesce(p_period, '24h')));
  v_since timestamptz := NULL;
  v_is_locked boolean := false;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_is_locked := COALESCE(v_room.is_locked, false) AND (v_room.lock_expires_at IS NULL OR v_room.lock_expires_at > clock_timestamp());

  IF v_room.visibility = 'hidden' OR v_is_locked OR NOT COALESCE(v_room.is_active, false) THEN
    IF NOT (
      COALESCE(public.can_access_live_room(p_room_id), false)
      OR v_room.owner_user_id = v_uid
      OR COALESCE(famo_private.can_manage_rooms(), false)
    ) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT COALESCE(public.can_access_live_room_safe(p_room_id), false) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_dir NOT IN ('senders', 'receivers') THEN
    v_dir := 'senders';
  END IF;

  IF v_period IN ('weekly', '7d') THEN
    v_since := clock_timestamp() - interval '7 days';
  ELSIF v_period IN ('all', 'alltime') THEN
    v_since := NULL;
  ELSE
    v_since := clock_timestamp() - interval '24 hours';
  END IF;

  IF COALESCE(p_respect_reset, true) AND v_room.gift_counters_reset_at IS NOT NULL THEN
    v_since := CASE
      WHEN v_since IS NULL THEN v_room.gift_counters_reset_at
      ELSE greatest(v_since, v_room.gift_counters_reset_at)
    END;
  END IF;

  WITH agg AS (
    SELECT
      CASE WHEN v_dir = 'receivers' THEN e.receiver_id ELSE e.sender_id END AS target_user_id,
      COALESCE(sum(e.coins_spent), 0)::bigint AS total_coins,
      COALESCE(sum(e.gems_awarded), 0)::bigint AS total_gems,
      count(*)::bigint AS gifts_count
    FROM public.live_room_gift_events e
    WHERE e.room_id = p_room_id
      AND (v_since IS NULL OR e.created_at >= v_since)
      AND EXISTS (
        SELECT 1 FROM public.profiles p
         WHERE p.id = e.sender_id
           AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
           AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
           AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
      )
      AND EXISTS (
        SELECT 1 FROM public.profiles p
         WHERE p.id = e.receiver_id
           AND NOT (COALESCE(p.staff_role = ANY (ARRAY['manager','admin','moderator']), false) OR COALESCE(p.admin_role = ANY (ARRAY['manager','admin']), false) OR COALESCE(p.isadmin, false))
           AND e.created_at >= COALESCE((SELECT max(h.ended_at) FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id), '-infinity'::timestamptz)
           AND NOT EXISTS (SELECT 1 FROM staff_fairness_lab.staff_periods h WHERE h.user_id = p.id AND h.started_at <= e.created_at AND (h.ended_at IS NULL OR e.created_at < h.ended_at))
      )
    GROUP BY target_user_id
    ORDER BY
      CASE WHEN v_dir = 'receivers' AND COALESCE(sum(e.gems_awarded), 0) > 0 THEN COALESCE(sum(e.gems_awarded), 0) ELSE COALESCE(sum(e.coins_spent), 0) END DESC,
      count(*) DESC
    LIMIT 50
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', a.target_user_id,
      'name', COALESCE(NULLIF(pr.name, ''), 'User'),
      'avatar_url', pr.avatar_url,
      'vip_number', CASE WHEN COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > clock_timestamp()) THEN pr.vip_number ELSE NULL END,
      'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > clock_timestamp())),
      'total_coins', a.total_coins,
      'total_gems', a.total_gems,
      'gifts_count', a.gifts_count
    )
    ORDER BY
      CASE WHEN v_dir = 'receivers' AND a.total_gems > 0 THEN a.total_gems ELSE a.total_coins END DESC,
      a.gifts_count DESC
  ), '[]'::jsonb)
    INTO v_rows
    FROM agg a
    LEFT JOIN public.profiles pr ON pr.id = a.target_user_id;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_live_room_leaderboard(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_room_leaderboard(uuid, text, text, boolean) TO authenticated;


-- ============================================================================
-- 6. GIFT INGRESS VALIDATION (BLOCK ABSENT & DEMO RECIPIENTS) + QUANTITY/BAG FIX
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.assert_gift_ingress(
  p_sender uuid,
  p_receiver uuid,
  p_gift_id bigint,
  p_room_id uuid DEFAULT NULL,
  p_paid boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  g public.gift_catalog;
BEGIN
  IF auth.uid() IS NULL OR p_sender IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_receiver IS NULL OR p_receiver = p_sender THEN
    RAISE EXCEPTION 'invalid_gift_recipient';
  END IF;

  -- Block gifting demo visitors everywhere (in active sessions or demo pool).
  IF EXISTS (SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p_receiver)
     OR famo_private.is_demo_visitor_account(p_receiver) THEN
    RAISE EXCEPTION 'cannot_gift_demo_visitor' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_recipient_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks
     WHERE (blocker = p_sender AND blocked = p_receiver)
        OR (blocker = p_receiver AND blocked = p_sender)
  ) THEN
    RAISE EXCEPTION 'gift_access_denied' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NOT NULL THEN
    IF NOT COALESCE(public.room_admission_access(p_room_id), false)
       OR NOT COALESCE(public.room_voice_access(p_room_id), false) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;

    -- Receiver MUST currently be an active, admitted, non-banned participant inside this exact room.
    IF NOT EXISTS (
      SELECT 1
        FROM public.live_room_participants lrp
       WHERE lrp.room_id = p_room_id
         AND lrp.user_id = p_receiver
         AND lrp.left_at IS NULL
         AND COALESCE(lrp.is_banned, false) = false
         AND (lrp.banned_until IS NULL OR lrp.banned_until <= clock_timestamp())
         AND lrp.admitted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'receiver_not_in_room' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO g FROM public.gift_catalog WHERE id = p_gift_id FOR SHARE;
  IF NOT FOUND
     OR (p_paid AND g.is_active IS DISTINCT FROM true)
     OR g.cost IS NULL
     OR g.cost < 0
     OR COALESCE(g.gems_awarded, 0) < 0 THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND (COALESCE(g.bag_only, false) OR (g.cost = 0 AND COALESCE(g.gems_awarded, 0) > 0)) THEN
    RAISE EXCEPTION 'gift_requires_bag_item';
  END IF;

  IF p_paid AND COALESCE(g.is_exclusive, false) AND (
    g.exclusive_user_id IS DISTINCT FROM p_sender
    OR g.exclusive_valid_until IS NULL
    OR g.exclusive_valid_until <= now()
  ) THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND COALESCE(g.is_vip_only, false) AND NOT (
    staff_fairness_lab.staff_tool_access(p_sender, 'vip_gift_catalog')
    OR EXISTS (
      SELECT 1 FROM public.profiles
       WHERE id = p_sender AND is_vip = true AND vip_until > now()
    )
  ) THEN
    RAISE EXCEPTION 'gift_requires_vip';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION famo_private.assert_gift_ingress(uuid, uuid, bigint, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Drop legacy 4-arg overload so 4-arg & 5-arg callers unambiguously hit the p_quantity DEFAULT 1 implementation
-- Return all event_ids + totals in frontend_send_live_room_gift so client never 2N-1 inflates
DROP FUNCTION IF EXISTS public.frontend_send_live_room_gift(uuid, uuid, bigint, text);

CREATE OR REPLACE FUNCTION public.frontend_send_live_room_gift(
  p_room_id uuid,
  p_receiver_id uuid,
  p_gift_id bigint,
  p_message text DEFAULT NULL,
  p_quantity integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r jsonb;
  i integer;
  v_event_ids bigint[] := ARRAY[]::bigint[];
  v_total_coins bigint := 0;
  v_total_gems bigint := 0;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 9999 THEN
    RAISE EXCEPTION 'invalid_gift_quantity';
  END IF;

  FOR i IN 1..p_quantity LOOP
    r := public.send_live_room_gift(p_room_id, p_receiver_id, p_gift_id, p_message);
    IF NOT COALESCE((r->>'success')::boolean, false) THEN
      RAISE EXCEPTION '%', COALESCE(r->>'error', 'gift_failed');
    END IF;
    IF (r->>'event_id') IS NOT NULL THEN
      v_event_ids := array_append(v_event_ids, (r->>'event_id')::bigint);
    END IF;
    v_total_coins := v_total_coins + COALESCE((r->>'coins_spent')::bigint, 0);
    v_total_gems := v_total_gems + COALESCE((r->>'gems_awarded')::bigint, 0);
  END LOOP;

  RETURN r || jsonb_build_object(
    'event_ids', to_jsonb(v_event_ids),
    'quantity', p_quantity,
    'total_coins_spent', v_total_coins,
    'total_gems_awarded', v_total_gems
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- Include event_id and metadata in use_bag_gift response
CREATE OR REPLACE FUNCTION public.use_bag_gift(
  p_user_id uuid,
  p_gift_id bigint,
  p_receiver_id uuid,
  p_room_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_competition_source bigint;
  v_quantity integer;
  v_gift public.gift_catalog%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id, p_receiver_id, p_gift_id, p_room_id, false);

  SELECT quantity INTO v_quantity
    FROM public.user_bag_items
   WHERE user_id = p_user_id AND gift_id = p_gift_id
   FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  UPDATE public.user_bag_items
     SET quantity = quantity - 1
   WHERE user_id = p_user_id AND gift_id = p_gift_id;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;

  IF COALESCE(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
       SET gems = gems + v_gift.gems_awarded, updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO public.live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  )
  VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, COALESCE(v_gift.gems_awarded, 0), 1
  )
  RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('bag_event', v_competition_source, p_gift_id, p_user_id, p_receiver_id);

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_competition_source,
    'coins_spent', 0,
    'gems_awarded', COALESCE(v_gift.gems_awarded, 0),
    'effect_level', COALESCE(v_gift.effect_level, 'small'),
    'animation_type', COALESCE(v_gift.animation_type, 'floating'),
    'remaining_quantity', v_quantity - 1
  );
END;
$$;


-- ============================================================================
-- 7. ADMIN-CONTROLLED DEMO VISITORS ENGINE RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_demo_visitor_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_pool_count integer := 0;
  v_active_total integer := 0;
  v_active_rooms integer := 0;
  v_active_broadcasts integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= clock_timestamp();

  INSERT INTO public.demo_visitor_settings (id, enabled)
  VALUES (1, false)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;

  SELECT count(*)::integer
    INTO v_pool_count
    FROM public.profiles p
   WHERE famo_private.is_demo_visitor_account(p.id)
     AND COALESCE(p.is_blocked, false) = false
     AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
     AND p.name NOT ILIKE '%QA%'
     AND p.name NOT ILIKE '%test%'
     AND p.name !~ '[()]';

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE surface = 'voice_room')::integer,
    count(*) FILTER (WHERE surface = 'broadcast')::integer
    INTO v_active_total, v_active_rooms, v_active_broadcasts
    FROM public.demo_visitor_sessions
   WHERE leave_after > clock_timestamp();

  RETURN jsonb_build_object(
    'enabled', v_cfg.enabled,
    'apply_to_voice_rooms', v_cfg.apply_to_voice_rooms,
    'apply_to_broadcasts', v_cfg.apply_to_broadcasts,
    'min_visitors_per_surface', v_cfg.min_visitors_per_surface,
    'max_visitors_per_surface', v_cfg.max_visitors_per_surface,
    'min_stay_seconds', v_cfg.min_stay_seconds,
    'max_stay_seconds', v_cfg.max_stay_seconds,
    'pool_count', v_pool_count,
    'active_sessions_count', v_active_total,
    'voice_room_sessions_count', v_active_rooms,
    'broadcast_sessions_count', v_active_broadcasts,
    'updated_by', v_cfg.updated_by,
    'updated_at', v_cfg.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_demo_visitor_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_demo_visitor_config() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_demo_visitor_config(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_enabled boolean;
  v_voice boolean;
  v_broadcast boolean;
  v_min_v integer;
  v_max_v integer;
  v_min_stay integer;
  v_max_stay integer;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.demo_visitor_settings (id, enabled)
  VALUES (1, false)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1 FOR UPDATE;

  v_enabled := CASE WHEN p_patch ? 'enabled' THEN COALESCE((p_patch->>'enabled')::boolean, false) ELSE v_cfg.enabled END;
  v_voice := CASE WHEN p_patch ? 'apply_to_voice_rooms' THEN COALESCE((p_patch->>'apply_to_voice_rooms')::boolean, true) ELSE v_cfg.apply_to_voice_rooms END;
  v_broadcast := CASE WHEN p_patch ? 'apply_to_broadcasts' THEN COALESCE((p_patch->>'apply_to_broadcasts')::boolean, true) ELSE v_cfg.apply_to_broadcasts END;

  v_min_v := CASE WHEN p_patch ? 'min_visitors_per_surface' THEN COALESCE((p_patch->>'min_visitors_per_surface')::integer, v_cfg.min_visitors_per_surface) ELSE v_cfg.min_visitors_per_surface END;
  v_max_v := CASE WHEN p_patch ? 'max_visitors_per_surface' THEN COALESCE((p_patch->>'max_visitors_per_surface')::integer, v_cfg.max_visitors_per_surface) ELSE v_cfg.max_visitors_per_surface END;
  v_min_v := GREATEST(0, LEAST(v_min_v, 50));
  v_max_v := GREATEST(GREATEST(1, v_min_v), LEAST(v_max_v, 50));

  v_min_stay := CASE WHEN p_patch ? 'min_stay_seconds' THEN COALESCE((p_patch->>'min_stay_seconds')::integer, v_cfg.min_stay_seconds) ELSE v_cfg.min_stay_seconds END;
  v_max_stay := CASE WHEN p_patch ? 'max_stay_seconds' THEN COALESCE((p_patch->>'max_stay_seconds')::integer, v_cfg.max_stay_seconds) ELSE v_cfg.max_stay_seconds END;
  v_min_stay := GREATEST(10, LEAST(v_min_stay, 3600));
  v_max_stay := GREATEST(GREATEST(15, v_min_stay), LEAST(v_max_stay, 7200));

  UPDATE public.demo_visitor_settings
     SET enabled = v_enabled,
         apply_to_voice_rooms = v_voice,
         apply_to_broadcasts = v_broadcast,
         min_visitors_per_surface = v_min_v,
         max_visitors_per_surface = v_max_v,
         min_stay_seconds = v_min_stay,
         max_stay_seconds = v_max_stay,
         updated_by = v_uid,
         updated_at = clock_timestamp()
   WHERE id = 1;

  IF NOT v_enabled THEN
    DELETE FROM public.demo_visitor_sessions;
  ELSE
    IF NOT v_voice THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'voice_room';
    END IF;
    IF NOT v_broadcast THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'broadcast';
    END IF;
  END IF;

  RETURN public.get_demo_visitor_config();
END;
$$;

REVOKE ALL ON FUNCTION public.update_demo_visitor_config(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_demo_visitor_config(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.evacuate_demo_visitors(p_surface text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := NULLIF(lower(pg_catalog.btrim(coalesce(p_surface, ''))), '');
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF v_surface IS NOT NULL AND v_surface NOT IN ('voice_room', 'broadcast') THEN
    RAISE EXCEPTION 'invalid_surface' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.demo_visitor_sessions
   WHERE v_surface IS NULL OR surface = v_surface;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'evacuated_count', v_count,
    'surface', v_surface
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evacuate_demo_visitors(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evacuate_demo_visitors(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.tick_surface_demo_visitors(
  p_surface text,
  p_context_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(pg_catalog.btrim(coalesce(p_surface, '')));
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_current integer := 0;
  v_target integer := 0;
  v_need integer := 0;
  v_excess integer := 0;
  v_now timestamptz := clock_timestamp();
  v_visitors jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_surface NOT IN ('voice_room', 'broadcast') OR p_context_id IS NULL THEN
    RAISE EXCEPTION 'invalid_surface_context' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    hashtextextended(v_surface || ':' || p_context_id::text, 909)
  );

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= v_now;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;

  IF NOT FOUND
     OR NOT COALESCE(v_cfg.enabled, false)
     OR (v_surface = 'voice_room' AND NOT COALESCE(v_cfg.apply_to_voice_rooms, false))
     OR (v_surface = 'broadcast' AND NOT COALESCE(v_cfg.apply_to_broadcasts, false)) THEN
    DELETE FROM public.demo_visitor_sessions
     WHERE surface = v_surface AND context_id = p_context_id;
    RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
  END IF;

  IF v_surface = 'voice_room' THEN
    IF NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = p_context_id AND r.is_active = true) THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'voice_room' AND context_id = p_context_id;
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
    IF NOT (
      COALESCE(public.room_admission_access(p_context_id), false)
      OR public.is_live_room_owner(p_context_id)
      OR COALESCE(famo_private.can_manage_rooms(), false)
    ) THEN
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM famo_private.broadcasts b
       WHERE b.id = p_context_id AND b.state IN ('preparing', 'live')
    ) THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'broadcast' AND context_id = p_context_id;
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
  END IF;

  SELECT count(*)::integer
    INTO v_current
    FROM public.demo_visitor_sessions s
   WHERE s.surface = v_surface
     AND s.context_id = p_context_id
     AND s.leave_after > v_now;

  IF v_current > v_cfg.max_visitors_per_surface THEN
    v_excess := v_current - v_cfg.max_visitors_per_surface;
    DELETE FROM public.demo_visitor_sessions d
     WHERE d.id IN (
       SELECT s.id
         FROM public.demo_visitor_sessions s
        WHERE s.surface = v_surface
          AND s.context_id = p_context_id
        ORDER BY s.entered_at ASC
        LIMIT v_excess
     );
    v_current := v_cfg.max_visitors_per_surface;
  END IF;

  v_target := v_cfg.min_visitors_per_surface
    + floor(random() * (v_cfg.max_visitors_per_surface - v_cfg.min_visitors_per_surface + 1))::integer;

  IF v_current < v_cfg.min_visitors_per_surface THEN
    v_need := GREATEST(v_cfg.min_visitors_per_surface - v_current, v_target - v_current);
  ELSIF v_current < v_target AND random() < 0.75 THEN
    v_need := LEAST(2, v_target - v_current);
  END IF;

  IF v_need > 0 THEN
    INSERT INTO public.demo_visitor_sessions (surface, context_id, user_id, entered_at, leave_after)
    SELECT
      v_surface,
      p_context_id,
      c.id,
      v_now,
      v_now + make_interval(
        secs => (
          v_cfg.min_stay_seconds
          + floor(random() * (v_cfg.max_stay_seconds - v_cfg.min_stay_seconds + 1))::integer
        )
      )
    FROM (
      SELECT p.id
        FROM public.profiles p
       WHERE famo_private.is_demo_visitor_account(p.id)
         AND COALESCE(p.is_blocked, false) = false
         AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
         AND p.name NOT ILIKE '%QA%'
         AND p.name NOT ILIKE '%test%'
         AND p.name !~ '[()]'
         AND NOT EXISTS (
           SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.live_room_participants lrp WHERE lrp.user_id = p.id AND lrp.left_at IS NULL
         )
         AND NOT EXISTS (
           SELECT 1 FROM famo_private.broadcasts b WHERE b.host_id = p.id AND b.state IN ('preparing', 'live')
         )
         AND (
           v_surface <> 'voice_room'
           OR NOT EXISTS (
             SELECT 1 FROM public.live_room_bans lrb
              WHERE lrb.room_id = p_context_id
                AND lrb.user_id = p.id
                AND lrb.is_active = true
                AND lrb.revoked_at IS NULL
           )
         )
       ORDER BY (NULLIF(pg_catalog.btrim(coalesce(p.avatar_url, '')), '') IS NOT NULL) DESC, random()
       LIMIT v_need
    ) c
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', s.user_id,
      'id', s.user_id,
      'name', COALESCE(NULLIF(p.name, ''), 'Guest'),
      'display_name', COALESCE(NULLIF(p.name, ''), 'Guest'),
      'avatar_url', p.avatar_url,
      'country', p.country,
      'vip_number', CASE WHEN COALESCE(p.is_vip, false) AND (p.vip_until IS NULL OR p.vip_until > v_now) THEN p.vip_number ELSE NULL END,
      'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > v_now)),
      'is_demo_visitor', true,
      'entered_at', s.entered_at,
      'leave_after', s.leave_after
    )
    ORDER BY s.entered_at ASC
  ), '[]'::jsonb)
    INTO v_visitors
    FROM public.demo_visitor_sessions s
    JOIN public.profiles p ON p.id = s.user_id
   WHERE s.surface = v_surface
     AND s.context_id = p_context_id
     AND s.leave_after > v_now;

  RETURN jsonb_build_object(
    'enabled', true,
    'visitors', v_visitors
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tick_surface_demo_visitors(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tick_surface_demo_visitors(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_active_demo_visitor_counts(p_surface text DEFAULT 'voice_room')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(pg_catalog.btrim(coalesce(p_surface, 'voice_room')));
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_counts jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN '{}'::jsonb;
  END IF;

  IF v_surface NOT IN ('voice_room', 'broadcast') THEN
    RETURN '{}'::jsonb;
  END IF;

  DELETE FROM public.demo_visitor_sessions WHERE leave_after <= clock_timestamp();

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;
  IF NOT FOUND
     OR NOT COALESCE(v_cfg.enabled, false)
     OR (v_surface = 'voice_room' AND NOT COALESCE(v_cfg.apply_to_voice_rooms, false))
     OR (v_surface = 'broadcast' AND NOT COALESCE(v_cfg.apply_to_broadcasts, false)) THEN
    RETURN '{}'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_object_agg(context_id::text, cnt), '{}'::jsonb)
    INTO v_counts
    FROM (
      SELECT s.context_id, count(*)::integer AS cnt
        FROM public.demo_visitor_sessions s
       WHERE s.surface = v_surface
         AND s.leave_after > clock_timestamp()
       GROUP BY s.context_id
    ) t;

  RETURN v_counts;
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_demo_visitor_counts(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_demo_visitor_counts(text) TO authenticated;

COMMIT;

-- Fix 1: Tiered room_moderation_rank + Room Owner authority over non-admin guests
CREATE OR REPLACE FUNCTION public.room_moderation_rank(p_room_id uuid, p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN p_user_id IS NULL THEN -1
    WHEN EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND (
           COALESCE(p.isadmin, false) = true
           OR p.staff_role = 'super_admin'
         )
    ) THEN 8
    WHEN EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND (
           p.staff_role = 'admin'
           OR COALESCE(p.admin_role, '') = 'admin'
         )
    ) THEN 7
    WHEN p_room_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.live_rooms r
        WHERE r.id = p_room_id
          AND r.owner_user_id = p_user_id
     )
     AND EXISTS (
       SELECT 1
         FROM public.profiles p
        WHERE p.id = p_user_id
          AND (
            p.staff_role = 'manager'
            OR COALESCE(p.admin_role, '') = 'manager'
          )
     ) THEN 6
    WHEN EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND (
           p.staff_role = 'manager'
           OR COALESCE(p.admin_role, '') = 'manager'
         )
    ) THEN 5
    WHEN p_room_id IS NOT NULL AND EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.owner_user_id = p_user_id
    ) THEN 4
    WHEN EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = p_user_id
         AND p.staff_role IN ('moderator', 'finance', 'support')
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
$function$;

-- Fix 2: Allow Room Owner to remove any non-platform-admin guest from a mic seat in their own room
CREATE OR REPLACE FUNCTION public.remove_user_from_mic(p_room_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_is_room_owner boolean := false;
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_admin <> p_user_id THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.live_rooms r
       WHERE r.id = p_room_id
         AND r.owner_user_id = v_admin
    ) INTO v_is_room_owner;

    IF NOT (
      public.can_moderate_room_target(p_room_id, v_admin, p_user_id)
      OR (v_is_room_owner AND public.room_moderation_rank(p_room_id, p_user_id) < 7)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
    END IF;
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
$function$;

-- Fix 3: Add missing partial indexes on famo_private voice tables
CREATE INDEX IF NOT EXISTS idx_voice_media_contexts_non_retired
  ON famo_private.voice_media_contexts (room_id, state)
  WHERE state <> 'RETIRED';

CREATE INDEX IF NOT EXISTS idx_voice_media_contexts_current_room
  ON famo_private.voice_media_contexts (room_id, generation)
  WHERE current_context;

CREATE INDEX IF NOT EXISTS idx_voice_media_operations_active
  ON famo_private.voice_media_operations (context_id, kind, state)
  WHERE state IN ('PENDING', 'DISPATCHED', 'UNKNOWN');

-- Fix 4: Avoid steady-state exclusive FOR UPDATE lock in reconcile_voice_media when no drift exists
CREATE OR REPLACE FUNCTION famo_private.reconcile_voice_media(p_room uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE c famo_private.voice_media_contexts;
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM famo_private.voice_media_contexts c1
     WHERE c1.room_id = p_room
       AND c1.current_context
       AND (
         NOT famo_private.voice_admitted_actor(c1.room_id, c1.actor_id)
         OR c1.admitted_at IS DISTINCT FROM (
           SELECT p.admitted_at
             FROM public.live_room_participants p
            WHERE p.room_id = c1.room_id
              AND p.user_id = c1.actor_id
         )
         OR c1.wants_publish IS DISTINCT FROM famo_private.voice_publish_actor(c1.room_id, c1.actor_id)
       )
  ) THEN
    RETURN;
  END IF;

  -- Lock order is room then context then operation. Failed/deadlocked transactions dispatch nothing.
  PERFORM 1 FROM public.live_rooms WHERE id = p_room FOR UPDATE;
  FOR c IN
    SELECT *
      FROM famo_private.voice_media_contexts
     WHERE room_id = p_room
       AND current_context
     ORDER BY generation
     FOR UPDATE
  LOOP
    IF NOT famo_private.voice_admitted_actor(c.room_id, c.actor_id)
       OR c.admitted_at IS DISTINCT FROM (
         SELECT p.admitted_at
           FROM public.live_room_participants p
          WHERE p.room_id = c.room_id
            AND p.user_id = c.actor_id
       )
       OR c.wants_publish IS DISTINCT FROM famo_private.voice_publish_actor(c.room_id, c.actor_id)
    THEN
      PERFORM famo_private.retire_voice_context(c.id);
    END IF;
  END LOOP;
END;
$function$;

-- Fix 5: Throttle last_seen_at writes in voice_media_snapshot to >= 10s intervals (slashes WAL churn)
CREATE OR REPLACE FUNCTION public.voice_media_snapshot(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.room_admission_access(p_room_id) THEN
    RAISE EXCEPTION 'room_admission_required' USING ERRCODE = '42501';
  END IF;
  PERFORM famo_private.voice_enforce_safety();
  PERFORM famo_private.reconcile_voice_media(p_room_id);
  UPDATE famo_private.voice_media_contexts
     SET last_seen_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND actor_id = auth.uid()
     AND current_context
     AND (last_seen_at IS NULL OR last_seen_at < clock_timestamp() - interval '10 seconds');
  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'context_id', id,
          'generation', generation,
          'identity', provider_identity,
          'actor_id', actor_id,
          'state', state,
          'wants_publish', wants_publish
        )
      )
      FROM famo_private.voice_media_contexts
      WHERE room_id = p_room_id
        AND current_context
    ),
    '[]'::jsonb
  );
END;
$function$;

-- Fix 6: Widen voice_safety_status heartbeat grace from 20s to 45s to avoid false-positive mass retirements
CREATE OR REPLACE FUNCTION famo_private.voice_safety_status(p_new boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE c famo_private.voice_worker_control; used integer; reserve integer; contexts integer;
BEGIN
  IF p_new THEN
    SELECT * INTO c FROM famo_private.voice_worker_control WHERE singleton FOR UPDATE;
  ELSE
    SELECT * INTO c FROM famo_private.voice_worker_control WHERE singleton;
  END IF;
  IF NOT c.enabled OR NOT c.accepting_sessions THEN RETURN 'voice_paused'; END IF;
  IF c.last_healthy_at IS NULL OR c.last_healthy_at < clock_timestamp() - interval '45 seconds' THEN
    RETURN 'voice_worker_unavailable';
  END IF;
  SELECT COALESCE(sum(greatest(0, 3 - COALESCE((
    SELECT max(o.attempt)
      FROM famo_private.voice_media_operations o
     WHERE o.context_id = x.id
       AND o.kind = 'REMOVE'
       AND o.state NOT IN ('PENDING', 'DISPATCHED')
  ), 0))), 0), count(*)
    INTO reserve, contexts
    FROM famo_private.voice_media_contexts x
   WHERE x.state <> 'RETIRED';
  SELECT COALESCE((SELECT requests FROM famo_private.voice_worker_usage WHERE day = (clock_timestamp() AT TIME ZONE 'UTC')::date), 0) INTO used;
  IF c.daily_limit - used <= reserve + 20 + (CASE WHEN p_new THEN 4 ELSE 0 END) THEN RETURN 'voice_capacity_hold'; END IF;
  IF p_new AND contexts >= c.max_contexts THEN RETURN 'voice_capacity_hold'; END IF;
  RETURN 'ready';
END;
$function$;

DO $$
DECLARE v_job_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'voice-media-worker' LIMIT 1;
    IF v_job_id IS NOT NULL THEN
      PERFORM cron.alter_job(
        job_id := v_job_id,
        command := 'SET statement_timeout=''8s''; SELECT famo_private.voice_worker_tick()'
      );
    END IF;
  END IF;
EXCEPTION WHEN insufficient_privilege OR undefined_function THEN
  NULL;
END $$;

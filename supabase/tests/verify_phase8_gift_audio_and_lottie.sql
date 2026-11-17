BEGIN;

DO $verify_gift_audio$
DECLARE
  v_host uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_room_id uuid := gen_random_uuid();
  v_broadcast_id uuid := gen_random_uuid();
  v_exp bigint := extract(epoch FROM (now() + interval '1 hour'))::bigint;
  v_res jsonb;
  v_row_muted boolean;
  v_sqlstate text;
  v_sqlerrm text;
  v_rls_enabled boolean;
  v_in_realtime boolean;
BEGIN
  -- 1. Schema, RLS & Realtime publication assertions
  SELECT c.relrowsecurity
  INTO v_rls_enabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'surface_gift_audio_settings';

  IF v_rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected RLS enabled on public.surface_gift_audio_settings, got %', v_rls_enabled;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'surface_gift_audio_settings'
  ) INTO v_in_realtime;

  IF NOT v_in_realtime THEN
    RAISE EXCEPTION 'Expected public.surface_gift_audio_settings in supabase_realtime publication';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_surface_gift_audio_muted(text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Expected anon EXECUTE privilege on get_surface_gift_audio_muted';
  END IF;

  IF has_function_privilege('anon', 'public.set_surface_gift_audio_muted(text, uuid, boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must NOT have EXECUTE privilege on set_surface_gift_audio_muted';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.set_surface_gift_audio_muted(text, uuid, boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Expected authenticated EXECUTE privilege on set_surface_gift_audio_muted';
  END IF;

  -- 2. Seed temporary users, live room, and broadcast (rolled back at end)
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_host, 'p8_audio_host_' || v_host::text || '@test.famo', false, false),
    (v_viewer, 'p8_audio_viewer_' || v_viewer::text || '@test.famo', false, false);

  INSERT INTO public.profiles (id, name, avatar_url, is_blocked)
  VALUES
    (v_host, 'Phase8 Audio Host', '/default-avatar.svg', false),
    (v_viewer, 'Phase8 Audio Viewer', '/default-avatar.svg', false)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, is_blocked = false;

  INSERT INTO public.live_rooms (id, owner_user_id, title, avatar_url, status, is_active)
  VALUES (v_room_id, v_host, 'Phase8 Audio Verify Room', '/default-avatar.svg', 'active', true);

  INSERT INTO famo_private.broadcasts (id, host_id, request_id, title, visibility)
  VALUES (v_broadcast_id, v_host, gen_random_uuid(), 'Phase8 Audio Verify Broadcast', 'public');

  -- 3. Invalid surface check & unconfigured defaults (anon)
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  SET LOCAL ROLE anon;

  v_sqlstate := NULL;
  BEGIN
    PERFORM public.get_surface_gift_audio_muted('story', v_room_id);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF v_sqlstate IS DISTINCT FROM '22023' THEN
    RAISE EXCEPTION 'Expected SQLSTATE 22023 for invalid surface, got %', v_sqlstate;
  END IF;

  v_res := public.get_surface_gift_audio_muted('room', v_room_id);
  IF COALESCE((v_res->>'host_muted')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected default room host_muted=false, got %', v_res;
  END IF;

  v_res := public.get_surface_gift_audio_muted('broadcast', v_broadcast_id);
  IF COALESCE((v_res->>'host_muted')::boolean, true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected default broadcast host_muted=false, got %', v_res;
  END IF;

  -- 4. Authorization checks as authenticated non-owner (must fail with 42501)
  RESET ROLE;
  SET LOCAL ROLE authenticated;

  -- 4a. Missing auth.uid()
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  v_sqlstate := NULL;
  BEGIN
    PERFORM public.set_surface_gift_audio_muted('room', v_room_id, true);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_sqlerrm = MESSAGE_TEXT;
  END;
  IF v_sqlstate IS DISTINCT FROM '42501' THEN
    RAISE EXCEPTION 'Expected 42501 when auth.uid() is null, got % (%)', v_sqlstate, v_sqlerrm;
  END IF;

  -- 4b. Non-owner on room
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_viewer::text, 'role', 'authenticated', 'exp', v_exp)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_viewer::text, true);

  v_sqlstate := NULL;
  BEGIN
    PERFORM public.set_surface_gift_audio_muted('room', v_room_id, true);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_sqlerrm = MESSAGE_TEXT;
  END;
  IF v_sqlstate IS DISTINCT FROM '42501' OR v_sqlerrm <> 'only_host_can_toggle_gift_audio' THEN
    RAISE EXCEPTION 'Expected 42501 only_host_can_toggle_gift_audio for non-owner room, got % (%)', v_sqlstate, v_sqlerrm;
  END IF;

  -- 4c. Non-owner on broadcast
  v_sqlstate := NULL;
  BEGIN
    PERFORM public.set_surface_gift_audio_muted('broadcast', v_broadcast_id, true);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_sqlerrm = MESSAGE_TEXT;
  END;
  IF v_sqlstate IS DISTINCT FROM '42501' OR v_sqlerrm <> 'only_host_can_toggle_gift_audio' THEN
    RAISE EXCEPTION 'Expected 42501 only_host_can_toggle_gift_audio for non-owner broadcast, got % (%)', v_sqlstate, v_sqlerrm;
  END IF;

  -- 4d. Direct client write must be blocked by table privileges / RLS
  v_sqlstate := NULL;
  BEGIN
    INSERT INTO public.surface_gift_audio_settings (surface, context_id, host_muted)
    VALUES ('room', v_room_id, true);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE;
  END;
  IF v_sqlstate IS DISTINCT FROM '42501' THEN
    RAISE EXCEPTION 'Expected 42501 on direct client insert into surface_gift_audio_settings, got %', v_sqlstate;
  END IF;

  -- 5. Host round-trip true/false toggle for BOTH room and broadcast
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_host::text, 'role', 'authenticated', 'exp', v_exp)::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_host::text, true);

  -- Room: false -> true -> false
  v_res := public.set_surface_gift_audio_muted('room', v_room_id, true);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR (v_res->>'surface') <> 'room'
     OR (v_res->>'context_id')::uuid <> v_room_id
     OR COALESCE((v_res->>'host_muted')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Unexpected room mute=true response: %', v_res;
  END IF;

  v_res := public.get_surface_gift_audio_muted('room', v_room_id);
  IF COALESCE((v_res->>'host_muted')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected room get=true after toggle, got %', v_res;
  END IF;

  -- Verify authenticated RLS SELECT sees the row
  SELECT s.host_muted INTO v_row_muted
  FROM public.surface_gift_audio_settings s
  WHERE s.surface = 'room' AND s.context_id = v_room_id;
  IF v_row_muted IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected RLS SELECT host_muted=true for room, got %', v_row_muted;
  END IF;

  v_res := public.set_surface_gift_audio_muted('room', v_room_id, false);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR COALESCE((v_res->>'host_muted')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Unexpected room mute=false response: %', v_res;
  END IF;

  v_res := public.get_surface_gift_audio_muted('room', v_room_id);
  IF COALESCE((v_res->>'host_muted')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Expected room get=false after toggle, got %', v_res;
  END IF;

  -- Broadcast: false -> true -> false
  v_res := public.set_surface_gift_audio_muted('broadcast', v_broadcast_id, true);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR (v_res->>'surface') <> 'broadcast'
     OR (v_res->>'context_id')::uuid <> v_broadcast_id
     OR COALESCE((v_res->>'host_muted')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Unexpected broadcast mute=true response: %', v_res;
  END IF;

  v_res := public.get_surface_gift_audio_muted('broadcast', v_broadcast_id);
  IF COALESCE((v_res->>'host_muted')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected broadcast get=true after toggle, got %', v_res;
  END IF;

  v_res := public.set_surface_gift_audio_muted('broadcast', v_broadcast_id, false);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR COALESCE((v_res->>'host_muted')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Unexpected broadcast mute=false response: %', v_res;
  END IF;

  v_res := public.get_surface_gift_audio_muted('broadcast', v_broadcast_id);
  IF COALESCE((v_res->>'host_muted')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'Expected broadcast get=false after toggle, got %', v_res;
  END IF;

  RESET ROLE;
END $verify_gift_audio$;

ROLLBACK;

SELECT
  EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'surface_gift_audio_settings'
  ) AS in_realtime_pub,
  (SELECT count(*) FROM public.surface_gift_audio_settings) AS persisted_rows_after_rollback,
  'PHASE8_GIFT_AUDIO_AND_LOTTIE_ALL_PASSED' AS verdict;

-- Phase 9 Voice Rooms Overhaul & Demo Visitors Verification Suite
-- Run against linked DB:
--   npx supabase db query --linked -f supabase/tests/verify_phase9_voice_rooms.sql
-- Static schema/hygiene checks execute read-only first; all behavioral mutations run inside BEGIN .. ROLLBACK.

-- ============================================================================
-- 1. STATIC & HYGIENE ASSERTIONS (Read-Only against Live DB)
-- ============================================================================
DO $$
DECLARE
  v_stuck_participants integer;
  v_dup_active_users integer;
  v_orphan_presence integer;
  v_unique_idx_exists boolean;
  v_rt_roles boolean;
  v_rt_songs boolean;
  v_leave_overloads integer;
  v_join_overloads integer;
  v_take_seat_overloads integer;
  v_mod_seat_overloads integer;
  v_mic_mode_overloads integer;
  v_send_gift_overloads integer;
  v_invoker_views integer;
  v_demo_cfg record;
  v_storage_loose integer;
  v_rt_pk boolean;
  v_view_has_xp boolean;
BEGIN
  -- 1a. Historical stuck participants (>120s idle) = 0
  SELECT count(*) INTO v_stuck_participants
    FROM public.live_room_participants
   WHERE left_at IS NULL
     AND coalesce(last_seen_at, joined_at, now() - interval '1 day') < now() - interval '120 seconds';
  IF v_stuck_participants <> 0 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: stuck active participants (>120s) = %, expected 0', v_stuck_participants;
  END IF;

  -- 1b. Duplicate active rooms per user = 0
  SELECT count(*) INTO v_dup_active_users
    FROM (
      SELECT user_id
        FROM public.live_room_participants
       WHERE left_at IS NULL
       GROUP BY user_id
      HAVING count(*) > 1
    ) d;
  IF v_dup_active_users <> 0 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: users active in >1 room = %, expected 0', v_dup_active_users;
  END IF;

  -- 1c. Orphan live_room_presence rows (no active participant and no active demo session) = 0
  SELECT count(*) INTO v_orphan_presence
    FROM public.live_room_presence pr
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_participants lrp
      WHERE lrp.room_id = pr.room_id
        AND lrp.user_id = pr.user_id
        AND lrp.left_at IS NULL
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.demo_visitor_sessions dvs
      WHERE dvs.surface = 'voice_room'
        AND dvs.context_id = pr.room_id
        AND dvs.user_id = pr.user_id
        AND dvs.leave_after > now()
   );
  IF v_orphan_presence <> 0 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: orphan live_room_presence rows = %, expected 0', v_orphan_presence;
  END IF;

  -- 1d. Partial unique index enforcing single active room per user
  SELECT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'live_room_participants'
       AND indexname = 'ux_live_room_participants_one_active_per_user'
  ) INTO v_unique_idx_exists;
  IF NOT v_unique_idx_exists THEN
    RAISE EXCEPTION 'ASSERTION FAILED: missing unique index ux_live_room_participants_one_active_per_user';
  END IF;

  -- 1e. Realtime publication includes live_room_roles & room_songs
  SELECT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'live_room_roles'
  ) INTO v_rt_roles;
  SELECT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'room_songs'
  ) INTO v_rt_songs;
  IF NOT v_rt_roles OR NOT v_rt_songs THEN
    RAISE EXCEPTION 'ASSERTION FAILED: supabase_realtime missing tables (live_room_roles=%, room_songs=%)', v_rt_roles, v_rt_songs;
  END IF;

  -- 1f. Single unambiguous RPC signatures
  SELECT count(*) INTO v_leave_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'leave_live_room';
  SELECT count(*) INTO v_join_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'join_live_room';
  SELECT count(*) INTO v_take_seat_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'take_mic_seat';
  SELECT count(*) INTO v_mod_seat_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'take_mic_seat_mod_or_owner';
  SELECT count(*) INTO v_mic_mode_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'set_live_room_mic_mode';
  SELECT count(*) INTO v_send_gift_overloads FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'frontend_send_live_room_gift';
  IF v_leave_overloads <> 1 OR v_join_overloads <> 1 OR v_take_seat_overloads <> 1 OR v_mod_seat_overloads <> 1 OR v_mic_mode_overloads <> 1 OR v_send_gift_overloads <> 1 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: unexpected RPC overloads (leave=%, join=%, take_seat=%, mod_seat=%, mic_mode=%, send_gift=%)',
      v_leave_overloads, v_join_overloads, v_take_seat_overloads, v_mod_seat_overloads, v_mic_mode_overloads, v_send_gift_overloads;
  END IF;

  -- 1g. Views converted to security_invoker = true
  SELECT count(*) INTO v_invoker_views
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind = 'v'
     AND c.relname IN ('v_live_room_gift_events_full', 'v_live_room_mic_requests', 'v_live_room_mic_seat_earnings', 'v_live_room_participants')
     AND 'security_invoker=true' = ANY (COALESCE(c.reloptions, ARRAY[]::text[]));
  IF v_invoker_views <> 4 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: expected 4 v_live_room_* views with security_invoker=true, found %', v_invoker_views;
  END IF;

  -- 1h. Demo visitor settings singleton row exists and bounds are valid
  SELECT * INTO v_demo_cfg FROM public.demo_visitor_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ASSERTION FAILED: missing public.demo_visitor_settings row id=1';
  END IF;
  IF v_demo_cfg.enabled IS NULL
     OR v_demo_cfg.min_visitors_per_surface > v_demo_cfg.max_visitors_per_surface
     OR v_demo_cfg.min_stay_seconds > v_demo_cfg.max_stay_seconds THEN
    RAISE EXCEPTION 'ASSERTION FAILED: demo_visitor_settings row id=1 has invalid bounds (%)', v_demo_cfg;
  END IF;

  -- 1i. Tightened room storage UPDATE/DELETE policies include owner check
  SELECT count(*) INTO v_storage_loose
    FROM pg_policies
   WHERE schemaname = 'storage'
     AND tablename = 'objects'
     AND policyname IN ('room_avatars_update', 'room_avatars_delete', 'room_backgrounds_update', 'room_backgrounds_delete')
     AND COALESCE(qual, '') NOT ILIKE '%owner%';
  IF v_storage_loose <> 0 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: found % room storage policies missing owner ownership check', v_storage_loose;
  END IF;

  -- 1j. Phase 9.3: PK realtime publication, room XP level math, voice_rooms_public.room_xp, and staff policy invariant
  SELECT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'live_room_pk_sessions'
  ) INTO v_rt_pk;
  IF NOT v_rt_pk THEN
    RAISE EXCEPTION 'ASSERTION FAILED: live_room_pk_sessions missing from supabase_realtime';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'voice_rooms_public' AND column_name = 'room_xp'
  ) INTO v_view_has_xp;
  IF NOT v_view_has_xp THEN
    RAISE EXCEPTION 'ASSERTION FAILED: voice_rooms_public missing room_xp column';
  END IF;

  IF public.calculate_room_level_from_xp(0) <> 1
     OR public.calculate_room_level_from_xp(999) <> 1
     OR public.calculate_room_level_from_xp(1000) <> 2
     OR public.calculate_room_level_from_xp(2999) <> 2
     OR public.calculate_room_level_from_xp(3000) <> 3 THEN
    RAISE EXCEPTION 'ASSERTION FAILED: calculate_room_level_from_xp thresholds invalid';
  END IF;

  PERFORM famo_competitions.require_staff_policy();

  RAISE NOTICE 'PASS [1/1]: Static & hygiene checks succeeded (0 stuck participants, 0 duplicate active users, 0 orphan presence, realtime + views + policies + Phase 9.3 XP verified)';
END $$;

-- ============================================================================
-- 2. BEHAVIORAL END-TO-END SIMULATION (Fully Rolled Back!)
-- ============================================================================
BEGIN;

DO $$
DECLARE
  v_owner_a uuid;
  v_owner_b uuid;
  v_admin_user uuid;
  v_mod_user uuid;
  v_guest_user uuid;
  v_platform_admin uuid;
  v_demo_pool_user uuid;
  v_gift_id bigint;

  v_room_a uuid;
  v_room_b uuid;
  v_res jsonb;
  v_token text;
  v_err text;
  v_count integer;
  v_lb jsonb;
  v_demo_res jsonb;
  v_demo_visitor_id uuid;
  v_seats_count integer;
  v_admitted_t1 timestamptz;
  v_admitted_t2 timestamptz;
  v_joined_t1 timestamptz;
  v_joined_t2 timestamptz;
  v_req_id bigint;
  v_paid_gift_id bigint;
  v_paid_gift_cost bigint;
  v_pk_id uuid;
  v_xp_before bigint;
  v_xp_after bigint;
  v_lvl_after integer;
  v_staff_sender uuid;
  v_staff_receiver uuid;
BEGIN
  -- Select 5 clean QA real user accounts (with auth.users rows & profile quality) not currently owning active rooms
  SELECT u.id INTO v_owner_a
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
   WHERE u.email LIKE 'famo-%@example.com'
     AND NULLIF(btrim(COALESCE(p.avatar_url, '')), '') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.owner_user_id = u.id AND r.is_active = true)
   ORDER BY u.created_at ASC LIMIT 1;

  SELECT u.id INTO v_owner_b
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
   WHERE u.email LIKE 'famo-%@example.com'
     AND u.id <> v_owner_a
     AND NULLIF(btrim(COALESCE(p.avatar_url, '')), '') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.owner_user_id = u.id AND r.is_active = true)
   ORDER BY u.created_at ASC LIMIT 1;

  SELECT u.id INTO v_admin_user
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
   WHERE u.email LIKE 'famo-%@example.com'
     AND u.id NOT IN (v_owner_a, v_owner_b)
     AND NULLIF(btrim(COALESCE(p.avatar_url, '')), '') IS NOT NULL
   ORDER BY u.created_at ASC LIMIT 1;

  SELECT u.id INTO v_mod_user
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
   WHERE u.email LIKE 'famo-%@example.com'
     AND u.id NOT IN (v_owner_a, v_owner_b, v_admin_user)
     AND NULLIF(btrim(COALESCE(p.avatar_url, '')), '') IS NOT NULL
   ORDER BY u.created_at ASC LIMIT 1;

  SELECT u.id INTO v_guest_user
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
   WHERE u.email LIKE 'famo-%@example.com'
     AND u.id NOT IN (v_owner_a, v_owner_b, v_admin_user, v_mod_user)
     AND NULLIF(btrim(COALESCE(p.avatar_url, '')), '') IS NOT NULL
   ORDER BY u.created_at ASC LIMIT 1;

  SELECT p.id INTO v_platform_admin
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE COALESCE(p.isadmin, false) = true
      OR p.admin_role IN ('admin', 'manager')
      OR p.staff_role IN ('admin', 'manager')
   ORDER BY (p.staff_role = 'manager') DESC
   LIMIT 1;

  SELECT g.id INTO v_gift_id
    FROM public.gift_catalog g
   WHERE g.is_active = true
     AND NOT COALESCE(g.bag_only, false)
     AND NOT COALESCE(g.is_exclusive, false)
     AND NOT COALESCE(g.is_vip_only, false)
     AND g.cost >= 0
   ORDER BY g.cost ASC
   LIMIT 1;

  IF v_owner_a IS NULL OR v_owner_b IS NULL OR v_admin_user IS NULL OR v_mod_user IS NULL OR v_guest_user IS NULL OR v_platform_admin IS NULL THEN
    RAISE EXCEPTION 'TEST SETUP FAILED: missing test accounts (oa=%, ob=%, adm=%, mod=%, gst=%, padm=%)',
      v_owner_a, v_owner_b, v_admin_user, v_mod_user, v_guest_user, v_platform_admin;
  END IF;

  -- Unblock selected QA accounts inside rolled-back tx only (zero impact on live DB)
  UPDATE public.profiles
     SET is_blocked = false
   WHERE id IN (v_owner_a, v_owner_b, v_admin_user, v_mod_user, v_guest_user)
     AND COALESCE(is_blocked, false) = true;

  -- Helper macro pattern: set JWT sub + role 'authenticated'
  -- Ensure clean start for test users in this rolled-back tx
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- --------------------------------------------------------------------------
  -- Test A: create_live_room_secure (4-digit PIN validation + creation lock + guard bypass)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Reject non-4-digit PINs ('123' and 'abcd')
  BEGIN
    PERFORM public.create_live_room_secure(
      p_title => 'Phase9 Invalid PIN Room',
      p_avatar_url => 'https://example.com/cover.png',
      p_is_locked => true,
      p_pin => '123'
    );
    RAISE EXCEPTION 'FAIL A1: create_live_room_secure accepted 3-digit PIN';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%invalid_lock_pin%' THEN
      RAISE EXCEPTION 'FAIL A1: unexpected error for invalid PIN: %', SQLERRM;
    END IF;
  END;

  BEGIN
    PERFORM public.create_live_room_secure(
      p_title => 'Phase9 Alpha PIN Room',
      p_avatar_url => 'https://example.com/cover.png',
      p_is_locked => true,
      p_pin => 'abcd'
    );
    RAISE EXCEPTION 'FAIL A2: create_live_room_secure accepted alpha PIN';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%invalid_lock_pin%' THEN
      RAISE EXCEPTION 'FAIL A2: unexpected error for alpha PIN: %', SQLERRM;
    END IF;
  END;

  -- Direct client INSERT with is_locked=true must fail guard_room_lock_purchase
  BEGIN
    INSERT INTO public.live_rooms (title, owner_user_id, visibility, is_active, is_locked, avatar_url)
    VALUES ('Direct Lock Bypass Attempt', v_owner_a, 'public', true, true, 'https://example.com/cover.png');
    RAISE EXCEPTION 'FAIL A3: direct INSERT with is_locked=true succeeded!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%use_authorized_room_lock%' THEN
      RAISE EXCEPTION 'FAIL A3: unexpected error for direct locked insert: %', SQLERRM;
    END IF;
  END;

  -- Create locked Room A with valid 4-digit PIN '2468'
  v_res := public.create_live_room_secure(
    p_title => 'Phase9 Locked Room A',
    p_topic => 'Testing Phase 9',
    p_description => 'Strict 4-digit PIN room',
    p_category => 'music',
    p_visibility => 'public',
    p_max_mics => 6,
    p_mic_mode => 'requests',
    p_avatar_url => 'https://example.com/cover-a.png',
    p_is_locked => true,
    p_pin => '2468'
  );
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL A4: create_live_room_secure failed: %', v_res;
  END IF;
  v_room_a := (v_res->>'room_id')::uuid;

  RESET ROLE;
  SELECT count(*) INTO v_seats_count FROM public.live_room_mic_seats WHERE room_id = v_room_a;
  IF v_seats_count <> 6 THEN
    RAISE EXCEPTION 'FAIL A5: expected 6 mic seats, found %', v_seats_count;
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_rooms WHERE id = v_room_a AND (is_locked IS NOT TRUE OR lock_expires_at IS NOT NULL OR pin_hash IS NULL)) THEN
    RAISE EXCEPTION 'FAIL A6: Room A lock/pin_hash/lock_expires_at state mismatch';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.live_room_participants WHERE room_id = v_room_a AND user_id = v_owner_a AND left_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL A7: owner not admitted as active participant on creation';
  END IF;

  -- Owner B creates unlocked Room B (8 mics, open mic mode)
  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.create_live_room_secure(
    p_title => 'Phase9 Open Room B',
    p_category => 'general',
    p_visibility => 'public',
    p_max_mics => 8,
    p_mic_mode => 'open',
    p_avatar_url => 'https://example.com/cover-b.png',
    p_is_locked => false
  );
  v_room_b := (v_res->>'room_id')::uuid;

  -- --------------------------------------------------------------------------
  -- Test B: Role Assignment, Admin vs Moderator Gates, & PIN Bypass Removal
  -- --------------------------------------------------------------------------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Owner promotes v_admin_user ('admin') and v_mod_user ('mod')
  v_res := public.set_live_room_role(v_room_a, v_admin_user, 'admin');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL B1: set_live_room_role(admin) failed: %', v_res;
  END IF;
  v_res := public.set_live_room_role(v_room_a, v_mod_user, 'mod');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL B2: set_live_room_role(mod) failed: %', v_res;
  END IF;

  -- Switch to v_mod_user: MUST NOT bypass PIN when joining locked Room A!
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_mod_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_mod_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_a, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT FALSE OR v_res->>'error' <> 'room_locked_pin_required' THEN
    RAISE EXCEPTION 'FAIL B3: mod bypassed PIN lock on Room A! response=%', v_res;
  END IF;

  -- Mod joins with valid PIN '2468'
  v_res := public.join_live_room(v_room_a, '2468');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL B4: mod failed join with valid PIN: %', v_res;
  END IF;

  -- Mod MUST be blocked from update_live_room_settings_secure, set_live_room_mic_mode, set_room_pin_secure, unlock_live_room_secure, create_room_direct_invite
  BEGIN
    PERFORM public.update_live_room_settings_secure(v_room_a, '{"title":"Mod Hacked Title"}'::jsonb);
    RAISE EXCEPTION 'FAIL B5: mod was allowed to edit room settings!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%room_settings_admin_required%' THEN
      RAISE EXCEPTION 'FAIL B5: unexpected error for mod settings edit: %', SQLERRM;
    END IF;
  END;

  v_res := public.set_live_room_mic_mode(v_room_a, 'open');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'room_management_required' THEN
    RAISE EXCEPTION 'FAIL B6: mod changed mic mode: %', v_res;
  END IF;

  BEGIN
    PERFORM public.set_room_pin_secure(v_room_a, '9999', true);
    RAISE EXCEPTION 'FAIL B7: mod changed room PIN!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%room_management_required%' THEN
      RAISE EXCEPTION 'FAIL B7: unexpected error: %', SQLERRM;
    END IF;
  END;

  BEGIN
    PERFORM public.unlock_live_room_secure(v_room_a);
    RAISE EXCEPTION 'FAIL B8: mod unlocked room!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%room_management_required%' THEN
      RAISE EXCEPTION 'FAIL B8: unexpected error: %', SQLERRM;
    END IF;
  END;

  BEGIN
    PERFORM public.create_room_direct_invite(v_room_a, 24);
    RAISE EXCEPTION 'FAIL B9: mod created direct invite!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%room_management_required%' THEN
      RAISE EXCEPTION 'FAIL B9: unexpected error: %', SQLERRM;
    END IF;
  END;

  -- Mod CAN toggle chat_disabled
  v_res := public.toggle_live_room_chat_disabled(v_room_a, true);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR (v_res->>'chat_disabled')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL B10: mod failed to toggle chat_disabled=true: %', v_res;
  END IF;

  -- Mod CANNOT mute/kick/ban owner or room admin
  v_res := public.mute_room_user(v_room_a, v_owner_a, 10, 'test');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'not_allowed' THEN
    RAISE EXCEPTION 'FAIL B11: mod muted room owner! %', v_res;
  END IF;
  v_res := public.mute_room_user(v_room_a, v_admin_user, 10, 'test');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'not_allowed' THEN
    RAISE EXCEPTION 'FAIL B12: mod muted room admin! %', v_res;
  END IF;
  v_res := public.kick_user(v_room_a, v_owner_a, 1);
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'not_allowed' THEN
    RAISE EXCEPTION 'FAIL B13: mod kicked room owner! %', v_res;
  END IF;

  -- Re-enable chat via mod so subsequent chat tests work
  v_res := public.toggle_live_room_chat_disabled(v_room_a, false);

  -- Switch to v_admin_user: CAN update settings, generate direct invite, change PIN, unlock freely (lock_expires_at IS NULL)
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_admin_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.update_live_room_settings_secure(v_room_a, '{"title":"Phase9 Updated By Admin","max_mics":4,"visibility":"hidden"}'::jsonb);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL B14: room admin failed update_live_room_settings_secure: %', v_res;
  END IF;
  RESET ROLE;
  SELECT count(*) INTO v_seats_count FROM public.live_room_mic_seats WHERE room_id = v_room_a;
  IF v_seats_count <> 4 THEN
    RAISE EXCEPTION 'FAIL B15: max_mics update to 4 resulted in % seats', v_seats_count;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_admin_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.create_room_direct_invite(v_room_a, 12);
  v_token := v_res->>'token';
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR v_token IS NULL THEN
    RAISE EXCEPTION 'FAIL B16: admin failed create_room_direct_invite: %', v_res;
  END IF;

  -- --------------------------------------------------------------------------
  -- Test C: Guest PIN Errors, Direct Invite Bypass & Revocation
  -- --------------------------------------------------------------------------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_a, '12'); -- non-4-digit triggers invalid_pin + backoff
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'invalid_pin' THEN
    RAISE EXCEPTION 'FAIL C1: expected invalid_pin for 12, got %', v_res;
  END IF;

  -- Immediate retry must hit PIN rate limiter
  v_res := public.join_live_room(v_room_a, '0000');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'pin_retry_later' OR COALESCE((v_res->>'retry_after')::integer, 0) <= 0 THEN
    RAISE EXCEPTION 'FAIL C2a: expected pin_retry_later with retry_after>0, got %', v_res;
  END IF;

  -- Advance past retry_at inside rolled-back test tx, then test wrong 4-digit PIN
  RESET ROLE;
  UPDATE famo_private.voice_pin_attempt
     SET retry_at = clock_timestamp() - interval '1 second'
   WHERE room_id = v_room_a AND actor_id = v_guest_user;

  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_a, '0000'); -- wrong 4-digit
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'incorrect_pin' THEN
    RAISE EXCEPTION 'FAIL C2b: expected incorrect_pin for 0000, got %', v_res;
  END IF;

  -- Join locked Room A using Direct Invite token (no PIN needed; also resets pin attempt limit)
  v_res := public.join_live_room(v_room_a, '', v_token);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL C3: guest failed join via direct invite token: %', v_res;
  END IF;

  -- Switch to admin to test revoke + free unlock + re-lock with new PIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_admin_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.revoke_room_direct_invites(v_room_a);
  IF COALESCE((v_res->>'revoked_count')::integer, 0) < 1 THEN
    RAISE EXCEPTION 'FAIL C4: expected >=1 revoked direct invite, got %', v_res;
  END IF;

  -- Guest tries revoked invite token after leaving
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  PERFORM public.leave_live_room(v_room_a);
  v_res := public.join_live_room(v_room_a, '', v_token);
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'invalid_invite_token' THEN
    RAISE EXCEPTION 'FAIL C5: revoked invite token still worked! %', v_res;
  END IF;

  -- Admin tests unlock_live_room_secure (on lock_expires_at IS NULL) then re-locks with PIN '1357'
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_admin_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.unlock_live_room_secure(v_room_a);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR (v_res->>'is_locked')::boolean IS NOT FALSE THEN
    RAISE EXCEPTION 'FAIL C6: unlock_live_room_secure failed on creation-locked room: %', v_res;
  END IF;
  v_res := public.set_room_pin_secure(v_room_a, '1357', true);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL C7: set_room_pin_secure failed: %', v_res;
  END IF;

  -- --------------------------------------------------------------------------
  -- Test D: Single-Active-Room Eviction, Mic Seats, Mute Enforcement, & Safe Exit
  -- --------------------------------------------------------------------------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Guest joins Room A with new PIN '1357'
  v_res := public.join_live_room(v_room_a, '1357');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D1: guest failed join with updated PIN 1357: %', v_res;
  END IF;

  -- Mod places guest on seat 2 in Room A (also tests take_mic_seat_mod_or_owner 3-arg and mod's mic authority)
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_mod_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_mod_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Test 2-arg take_mic_seat_mod_or_owner (mod takes seat 1 for self)
  v_res := public.take_mic_seat_mod_or_owner(v_room_a, 1);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D2: 2-arg take_mic_seat_mod_or_owner failed: %', v_res;
  END IF;
  -- Test 3-arg take_mic_seat_mod_or_owner (mod puts guest on seat 2)
  v_res := public.take_mic_seat_mod_or_owner(v_room_a, 2, v_guest_user);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D3: 3-arg take_mic_seat_mod_or_owner failed: %', v_res;
  END IF;

  -- Mod mutes guest; guest send_live_room_message MUST return user_muted (verifying is_live_room_moderator_or_owner fixed!)
  v_res := public.mute_room_user(v_room_a, v_guest_user, 15, 'spam');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D4: mod failed mute_room_user (RLS/role check): %', v_res;
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.send_live_room_message(v_room_a, 'text', 'should be blocked by mute');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'user_muted' THEN
    RAISE EXCEPTION 'FAIL D5: muted guest sent chat message! %', v_res;
  END IF;

  -- Unmute guest and test normal message + chat_disabled block
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_mod_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_mod_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.unmute_room_user(v_room_a, v_guest_user);
  PERFORM public.toggle_live_room_chat_disabled(v_room_a, true);

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.send_live_room_message(v_room_a, 'text', 'blocked by chat_disabled');
  IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR v_res->>'error' <> 'chat_disabled' THEN
    RAISE EXCEPTION 'FAIL D6: guest sent message while chat_disabled=true! %', v_res;
  END IF;

  -- Guest now joins Room B WITHOUT leaving Room A -> MUST auto-evict from Room A!
  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D7: guest failed joining Room B: %', v_res;
  END IF;

  -- Guest takes open mic seat 3 in Room B via take_mic_seat
  v_res := public.take_mic_seat(v_room_b, 3, v_guest_user);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D8: take_mic_seat in open Room B failed: %', v_res;
  END IF;

  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.live_room_participants WHERE room_id = v_room_a AND user_id = v_guest_user AND left_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL D9: guest still active in Room A after joining Room B!';
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = v_room_a AND user_id = v_guest_user) THEN
    RAISE EXCEPTION 'FAIL D10: guest still holds mic seat in Room A after joining Room B!';
  END IF;
  SELECT count(*) INTO v_count FROM public.live_room_presence WHERE user_id = v_guest_user;
  IF v_count <> 1 OR NOT EXISTS (SELECT 1 FROM public.live_room_presence WHERE user_id = v_guest_user AND room_id = v_room_b) THEN
    RAISE EXCEPTION 'FAIL D11: guest presence mismatch after room switch (count=%)', v_count;
  END IF;

  -- Guest runs leave_live_room(v_room_b) -> vacates seat, marks left_at, clears presence
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.leave_live_room(v_room_b);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL D12: leave_live_room(room_b) failed: %', v_res;
  END IF;

  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.live_room_participants WHERE user_id = v_guest_user AND left_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL D13: guest still has active participant after leave_live_room!';
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_room_presence WHERE user_id = v_guest_user) THEN
    RAISE EXCEPTION 'FAIL D14: guest still has live_room_presence after leave_live_room!';
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = v_room_b AND user_id = v_guest_user) THEN
    RAISE EXCEPTION 'FAIL D15: guest still holds mic seat after leave_live_room!';
  END IF;

  -- --------------------------------------------------------------------------
  -- Test E: Gift Validation (receiver_not_in_room & cannot_gift_demo_visitor) + Demo Visitors
  -- --------------------------------------------------------------------------
  -- Re-admit v_guest_user into Room B so we can test absent vs present
  IF v_gift_id IS NOT NULL THEN
    -- Test 1: v_owner_b tries gifting v_guest_user who is NOT in Room B -> receiver_not_in_room
    PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);

    BEGIN
      PERFORM famo_private.assert_gift_ingress(v_owner_b, v_guest_user, v_gift_id, v_room_b, true);
      RAISE EXCEPTION 'FAIL E1: assert_gift_ingress allowed gifting absent receiver!';
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM NOT ILIKE '%receiver_not_in_room%' THEN
        RAISE EXCEPTION 'FAIL E1: expected receiver_not_in_room, got %', SQLERRM;
      END IF;
    END;

    -- Also verify authenticated RPC wrapper frontend_send_live_room_gift returns clean error
    SET LOCAL ROLE authenticated;
    v_res := public.frontend_send_live_room_gift(v_room_b, v_guest_user, v_gift_id, 'hi');
    IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR COALESCE(v_res->>'error', '') NOT ILIKE '%receiver_not_in_room%' THEN
      RAISE EXCEPTION 'FAIL E2: frontend_send_live_room_gift expected receiver_not_in_room, got %', v_res;
    END IF;
    RESET ROLE;
  END IF;

  -- Test Demo Visitors Engine (Platform Admin enables, ticks, reads count, blocks gift to demo visitor, disables)
  PERFORM set_config('request.jwt.claim.sub', v_platform_admin::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_platform_admin::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_demo_res := public.update_demo_visitor_config(jsonb_build_object(
    'enabled', true,
    'apply_to_voice_rooms', true,
    'apply_to_broadcasts', true,
    'min_visitors_per_surface', 2,
    'max_visitors_per_surface', 3,
    'min_stay_seconds', 45,
    'max_stay_seconds', 120
  ));
  IF COALESCE((v_demo_res->>'enabled')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL E3: update_demo_visitor_config failed: %', v_demo_res;
  END IF;

  v_demo_res := public.tick_surface_demo_visitors('voice_room', v_room_b);
  IF COALESCE((v_demo_res->>'enabled')::boolean, false) IS NOT TRUE
     OR jsonb_array_length(v_demo_res->'visitors') < 2 THEN
    RAISE EXCEPTION 'FAIL E4: tick_surface_demo_visitors expected >=2 visitors when enabled, got %', v_demo_res;
  END IF;
  v_demo_visitor_id := (v_demo_res->'visitors'->0->>'user_id')::uuid;

  -- Verify no demo visitor is an owner/admin/QA account
  IF NOT COALESCE((v_demo_res->'visitors'->0->>'is_demo_visitor')::boolean, false) THEN
    RAISE EXCEPTION 'FAIL E5: demo visitor missing is_demo_visitor=true flag';
  END IF;

  -- Attempt gifting active demo visitor -> MUST block with cannot_gift_demo_visitor
  IF v_gift_id IS NOT NULL THEN
    RESET ROLE;
    PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);

    BEGIN
      PERFORM famo_private.assert_gift_ingress(v_owner_b, v_demo_visitor_id, v_gift_id, v_room_b, true);
      RAISE EXCEPTION 'FAIL E6: assert_gift_ingress allowed gifting demo visitor!';
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM NOT ILIKE '%cannot_gift_demo_visitor%' THEN
        RAISE EXCEPTION 'FAIL E6: expected cannot_gift_demo_visitor, got %', SQLERRM;
      END IF;
    END;

    SET LOCAL ROLE authenticated;
    v_res := public.frontend_send_live_room_gift(v_room_b, v_demo_visitor_id, v_gift_id, 'hi');
    IF COALESCE((v_res->>'success')::boolean, true) IS TRUE OR COALESCE(v_res->>'error', '') NOT ILIKE '%cannot_gift_demo_visitor%' THEN
      RAISE EXCEPTION 'FAIL E7: frontend_send_live_room_gift expected cannot_gift_demo_visitor, got %', v_res;
    END IF;
  END IF;

  -- Platform admin turns demo visitors OFF -> must immediately evacuate all demo sessions
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_platform_admin::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_platform_admin::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  PERFORM public.update_demo_visitor_config('{"enabled": false}'::jsonb);
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.demo_visitor_sessions;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL E8: expected 0 demo_visitor_sessions after disabling config, found %', v_count;
  END IF;

  -- --------------------------------------------------------------------------
  -- Test F: Leaderboard RPC Security & Access Gate on Locked Room A
  -- --------------------------------------------------------------------------
  -- Guest (non-member outsider of locked/hidden Room A) MUST be denied leaderboard
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    PERFORM public.get_live_room_leaderboard(v_room_a, 'senders', '24h', true);
    RAISE EXCEPTION 'FAIL F1: outsider read leaderboard of locked/hidden Room A!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%room_access_denied%' THEN
      RAISE EXCEPTION 'FAIL F1: unexpected error on unauthorized leaderboard: %', SQLERRM;
    END IF;
  END;

  -- Owner reads leaderboard cleanly (returns jsonb array)
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_lb := public.get_live_room_leaderboard(v_room_a, 'receivers', '7d', true);
  IF jsonb_typeof(v_lb) <> 'array' THEN
    RAISE EXCEPTION 'FAIL F2: get_live_room_leaderboard did not return jsonb array: %', v_lb;
  END IF;

  -- Test F3: gift_counters_reset_at + cleanup_stale_live_room_participants stale idle timeout
  RESET ROLE;
  INSERT INTO public.live_room_gift_events (room_id, sender_id, receiver_id, gift_id, coins_spent, gems_awarded, created_at)
  VALUES
    (v_room_a, v_mod_user, v_admin_user, COALESCE(v_gift_id, 1), 50, 25, clock_timestamp() - interval '2 minutes'),
    (v_room_a, v_mod_user, v_admin_user, COALESCE(v_gift_id, 1), 100, 50, clock_timestamp());

  UPDATE public.live_rooms
     SET gift_counters_reset_at = clock_timestamp() - interval '30 seconds'
   WHERE id = v_room_a;

  PERFORM set_config('request.jwt.claim.sub', v_owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_lb := public.get_live_room_leaderboard(v_room_a, 'senders', '24h', true);
  IF jsonb_array_length(v_lb) <> 1 OR (v_lb->0->>'total_coins')::bigint <> 100 THEN
    RAISE EXCEPTION 'FAIL F3: gift_counters_reset_at not respected in leaderboard: %', v_lb;
  END IF;

  -- Simulate mod stale idle (>180s) -> cleanup_stale_live_room_participants must mark left_at & vacate seat 1
  RESET ROLE;
  UPDATE public.live_room_participants
     SET last_seen_at = now() - interval '180 seconds'
   WHERE room_id = v_room_a AND user_id = v_mod_user AND left_at IS NULL;

  PERFORM set_config('request.jwt.claim.sub', v_owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_a::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_count := public.cleanup_stale_live_room_participants(v_room_a, 90);
  RESET ROLE;
  IF v_count < 1 OR EXISTS (SELECT 1 FROM public.live_room_participants WHERE room_id = v_room_a AND user_id = v_mod_user AND left_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL F4: cleanup_stale_live_room_participants did not evict stale mod (count=%)', v_count;
  END IF;
  IF EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = v_room_a AND user_id = v_mod_user) THEN
    RAISE EXCEPTION 'FAIL F5: stale mod still holds mic seat after cleanup_stale_live_room_participants!';
  END IF;

  -- --------------------------------------------------------------------------
  -- Test G: Phase 9.1 Session Timestamp Semantics (preserve active vs advance on re-entry)
  -- --------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR v_res->>'joined_at' IS NULL
     OR v_res->>'admitted_at' IS NULL
     OR v_res->>'server_now' IS NULL THEN
    RAISE EXCEPTION 'FAIL G1: join_live_room missing server timestamps: %', v_res;
  END IF;
  v_joined_t1 := (v_res->>'joined_at')::timestamptz;
  v_admitted_t1 := (v_res->>'admitted_at')::timestamptz;

  -- Re-calling join_live_room while continuously active MUST preserve joined_at & admitted_at
  v_res := public.join_live_room(v_room_b, '');
  v_joined_t2 := (v_res->>'joined_at')::timestamptz;
  v_admitted_t2 := (v_res->>'admitted_at')::timestamptz;
  IF v_joined_t2 <> v_joined_t1 OR v_admitted_t2 <> v_admitted_t1 THEN
    RAISE EXCEPTION 'FAIL G2: active join_live_room overwrote joined_at/admitted_at (% != % or % != %)',
      v_joined_t2, v_joined_t1, v_admitted_t2, v_admitted_t1;
  END IF;

  -- touch_live_room_presence returns matching timestamps
  v_res := public.touch_live_room_presence(v_room_b);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR v_res->>'joined_at' IS NULL
     OR v_res->>'admitted_at' IS NULL
     OR v_res->>'server_now' IS NULL THEN
    RAISE EXCEPTION 'FAIL G3: touch_live_room_presence missing server timestamps: %', v_res;
  END IF;

  -- Exiting via leave_live_room then re-joining MUST advance joined_at & admitted_at
  PERFORM public.leave_live_room(v_room_b);
  v_res := public.join_live_room(v_room_b, '');
  v_joined_t2 := (v_res->>'joined_at')::timestamptz;
  v_admitted_t2 := (v_res->>'admitted_at')::timestamptz;
  IF v_joined_t2 <= v_joined_t1 OR v_admitted_t2 <= v_admitted_t1 THEN
    RAISE EXCEPTION 'FAIL G4: re-entry after leave_live_room did not advance joined_at/admitted_at (% <= % or % <= %)',
      v_joined_t2, v_joined_t1, v_admitted_t2, v_admitted_t1;
  END IF;
  RESET ROLE;

  -- --------------------------------------------------------------------------
  -- Test H: Phase 9.2 Mic Seats, Request Approvals, Invites & Deferred Trigger Commit
  -- --------------------------------------------------------------------------
  -- Force deferred constraint triggers (fix_b_media_seat / fix_b_media_admission / fix_b_media_room)
  -- to fire immediately inside the rolled-back tx just as they do on real COMMIT!
  SET CONSTRAINTS ALL IMMEDIATE;

  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H0: owner B join_live_room failed: %', v_res;
  END IF;

  v_res := public.set_live_room_mic_mode(v_room_b, 'requests');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H0b: set_live_room_mic_mode(requests) failed: %', v_res;
  END IF;

  -- 1) Owner takes seat with p_seat_no = NULL via take_mic_seat_mod_or_owner
  v_res := public.take_mic_seat_mod_or_owner(v_room_b, NULL, NULL);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR COALESCE((v_res->>'seat_no')::integer, 0) <> 1 THEN
    RAISE EXCEPTION 'FAIL H1: take_mic_seat_mod_or_owner(NULL) failed: %', v_res;
  END IF;

  -- Assign v_mod_user as 'mod' in Room B (v_mod_user joins Room B below)
  v_res := public.set_live_room_role(v_room_b, v_mod_user, 'mod');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H1b: set_live_room_role(mod) failed: %', v_res;
  END IF;

  -- 2) Guest requests mic in 'requests' mode; Owner approves -> Seat 2 + open mic session
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.request_live_room_mic(v_room_b, NULL);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H2a: guest request_live_room_mic failed: %', v_res;
  END IF;
  v_req_id := (v_res->>'request_id')::bigint;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.approve_mic_request(v_room_b, v_req_id, NULL);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR COALESCE((v_res->>'seat_no')::integer, 0) <> 2 THEN
    RAISE EXCEPTION 'FAIL H2b: owner approve_mic_request failed: %', v_res;
  END IF;

  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = v_room_b AND seat_no = 2 AND user_id = v_guest_user) THEN
    RAISE EXCEPTION 'FAIL H2c: guest not seated on seat 2 after owner approve_mic_request';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_sessions WHERE room_id = v_room_b AND seat_no = 2 AND user_id = v_guest_user AND ended_at IS NULL) THEN
    RAISE EXCEPTION 'FAIL H2d: missing active live_room_mic_sessions row after approve_mic_request';
  END IF;

  -- 3) Guest leaves seat, requests again; Moderator joins Room B and approves request -> Seat 2
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.leave_mic_seat(v_room_b);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H3a: leave_mic_seat failed: %', v_res;
  END IF;

  v_res := public.request_live_room_mic(v_room_b, NULL);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H3b: second request_live_room_mic failed: %', v_res;
  END IF;
  v_req_id := (v_res->>'request_id')::bigint;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_mod_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_mod_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H3c: mod join_live_room failed: %', v_res;
  END IF;

  v_res := public.approve_mic_request(v_room_b, v_req_id, NULL);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR COALESCE((v_res->>'seat_no')::integer, 0) <> 2 THEN
    RAISE EXCEPTION 'FAIL H3d: mod approve_mic_request failed: %', v_res;
  END IF;

  -- 4) Guest leaves seat; Mod sends invite to seat 3; Guest accepts via frontend_accept_mic_invite -> Seat 3
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  PERFORM public.leave_mic_seat(v_room_b);

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_mod_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_mod_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.send_mic_invite(v_room_b, v_guest_user, 3);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H4a: send_mic_invite failed: %', v_res;
  END IF;
  v_req_id := (v_res->>'request_id')::bigint;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.frontend_accept_mic_invite(v_room_b, v_req_id);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR COALESCE((v_res->>'seat_no')::integer, 0) <> 3 THEN
    RAISE EXCEPTION 'FAIL H4b: frontend_accept_mic_invite failed: %', v_res;
  END IF;

  -- 5) Owner switches to 'open' mode; Guest leaves seat and takes seat 4 directly via take_mic_seat
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.set_live_room_mic_mode(v_room_b, 'open');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL H5a: set_live_room_mic_mode(open) failed: %', v_res;
  END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_guest_user::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_guest_user::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  PERFORM public.leave_mic_seat(v_room_b);
  v_res := public.take_mic_seat(v_room_b, 4, v_guest_user);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE OR COALESCE((v_res->>'seat_no')::integer, 0) <> 4 THEN
    RAISE EXCEPTION 'FAIL H5b: open-mode take_mic_seat(4) failed: %', v_res;
  END IF;

  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = v_room_b AND seat_no = 4 AND user_id = v_guest_user) THEN
    RAISE EXCEPTION 'FAIL H5c: guest not seated on seat 4 after take_mic_seat';
  END IF;

  -- --------------------------------------------------------------------------
  -- Test I (Phase 9.3): PK Scoring Including Staff, Room Leaderboard,
  --                     Room XP/Level Progression & Staff Policy Integrity
  -- --------------------------------------------------------------------------
  SELECT g.id, g.cost
    INTO v_paid_gift_id, v_paid_gift_cost
    FROM public.gift_catalog g
   WHERE g.is_active = true
     AND NOT COALESCE(g.bag_only, false)
     AND NOT COALESCE(g.is_exclusive, false)
     AND NOT COALESCE(g.is_vip_only, false)
     AND g.cost > 0
   ORDER BY g.cost ASC
   LIMIT 1;

  IF v_paid_gift_id IS NULL THEN
    RAISE EXCEPTION 'FAIL I0: no paid gift found in gift_catalog';
  END IF;

  -- Pick two real staff accounts (manager/admin/moderator) dynamically without altering staff_role
  SELECT p.id INTO v_staff_sender
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE (p.staff_role IN ('manager', 'admin', 'moderator') OR p.admin_role IN ('manager', 'admin') OR COALESCE(p.isadmin, false) = true)
     AND p.id NOT IN (v_owner_a, v_owner_b, v_admin_user, v_mod_user, v_guest_user)
     AND NOT EXISTS (SELECT 1 FROM public.live_room_participants lrp WHERE lrp.user_id = p.id AND lrp.left_at IS NULL)
   ORDER BY (p.staff_role = 'manager') DESC, p.created_at ASC
   LIMIT 1;

  IF v_staff_sender IS NULL THEN
    v_staff_sender := v_platform_admin;
  END IF;

  SELECT p.id INTO v_staff_receiver
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE (p.staff_role IN ('moderator', 'admin', 'manager') OR p.admin_role IN ('manager', 'admin') OR COALESCE(p.isadmin, false) = true)
     AND p.id NOT IN (v_owner_a, v_owner_b, v_admin_user, v_mod_user, v_guest_user, v_staff_sender)
     AND NOT EXISTS (SELECT 1 FROM public.live_room_participants lrp WHERE lrp.user_id = p.id AND lrp.left_at IS NULL)
   ORDER BY (p.staff_role = 'moderator') DESC, p.created_at ASC
   LIMIT 1;

  IF v_staff_receiver IS NULL THEN
    SELECT p.id INTO v_staff_receiver
      FROM public.profiles p
      JOIN auth.users u ON u.id = p.id
     WHERE (p.staff_role IN ('moderator', 'admin', 'manager') OR p.admin_role IN ('manager', 'admin') OR COALESCE(p.isadmin, false) = true)
       AND p.id <> v_staff_sender
     ORDER BY (p.staff_role = 'moderator') DESC
     LIMIT 1;
  END IF;

  -- Ensure v_staff_sender & v_staff_receiver can join v_room_b cleanly inside this rolled-back txn
  DELETE FROM public.live_room_mic_seats WHERE user_id IN (v_staff_sender, v_staff_receiver);
  UPDATE public.live_room_participants SET left_at = clock_timestamp() WHERE user_id IN (v_staff_sender, v_staff_receiver) AND left_at IS NULL;

  -- Seat v_staff_receiver on seat 3 and fund v_staff_sender wallet
  PERFORM set_config('request.jwt.claim.sub', v_staff_receiver::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_staff_receiver::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I1a: staff receiver join_live_room failed: %', v_res;
  END IF;
  v_res := public.take_mic_seat(v_room_b, 3, v_staff_receiver);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I1b: staff receiver take_mic_seat(3) failed: %', v_res;
  END IF;

  RESET ROLE;
  PERFORM public.ensure_wallet(v_staff_sender);
  UPDATE public.wallets SET coins = COALESCE(coins, 0) + (v_paid_gift_cost * 2 + 5000) WHERE user_id = v_staff_sender;

  SELECT COALESCE(room_xp, 0) INTO v_xp_before FROM public.live_rooms WHERE id = v_room_b;

  -- Owner B joins & starts 1v1 PK (Side A = v_staff_receiver [moderator], Side B = v_guest_user)
  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I2a: owner B join_live_room failed: %', v_res;
  END IF;

  v_res := public.create_and_start_live_room_pk(
    v_room_b,
    '1v1',
    60,
    jsonb_build_array(
      jsonb_build_object('user_id', v_staff_receiver, 'side', 'A', 'seat_no', 3),
      jsonb_build_object('user_id', v_guest_user, 'side', 'B', 'seat_no', 4)
    )
  );
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I2b: create_and_start_live_room_pk failed: %', v_res;
  END IF;
  v_pk_id := (v_res->>'pk_session_id')::uuid;

  -- Switch to v_staff_sender (manager): joins room B and sends paid gift x2 to v_staff_receiver (moderator)!
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', v_staff_sender::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_staff_sender::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.join_live_room(v_room_b, '');
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I2d: staff sender join_live_room failed: %', v_res;
  END IF;

  -- Switch back to DEFERRED before send_gift_request (famo_gift_acceptance uses DEFERRABLE commit-time constraint triggers)
  SET CONSTRAINTS ALL DEFERRED;

  v_res := public.send_gift_request(
    gen_random_uuid(),
    'room',
    jsonb_build_object(
      'p_room_id', v_room_b,
      'p_receiver_id', v_staff_receiver,
      'p_gift_id', v_paid_gift_id,
      'p_message', NULL,
      'p_quantity', 2
    )
  );
  IF COALESCE((v_res->'result'->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I3a: send_gift_request(room) failed: %', v_res;
  END IF;

  SET CONSTRAINTS ALL IMMEDIATE;

  v_res := public.get_live_room_pk_score(v_pk_id);
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR COALESCE((v_res->>'score_a')::bigint, 0) < (v_paid_gift_cost * 2) THEN
    RAISE EXCEPTION 'FAIL I3b: PK score_a did not increment for staff gift! expected>=% got=%', (v_paid_gift_cost * 2), v_res;
  END IF;

  -- Leaderboard must include both staff sender and staff receiver!
  v_lb := public.get_live_room_leaderboard(v_room_b, 'senders', '24h', true);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_lb) elem
     WHERE elem->>'user_id' = v_staff_sender::text AND (elem->>'total_coins')::bigint >= (v_paid_gift_cost * 2)
  ) THEN
    RAISE EXCEPTION 'FAIL I4a: Room senders leaderboard missing staff sender! lb=%', v_lb;
  END IF;

  v_lb := public.get_live_room_leaderboard(v_room_b, 'receivers', '24h', true);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_lb) elem
     WHERE elem->>'user_id' = v_staff_receiver::text AND (elem->>'total_coins')::bigint >= (v_paid_gift_cost * 2)
  ) THEN
    RAISE EXCEPTION 'FAIL I4b: Room receivers leaderboard missing staff receiver! lb=%', v_lb;
  END IF;

  -- Finalize PK once expired -> Side A (v_staff_receiver, moderator) must win cleanly without pk_participant_missing
  RESET ROLE;
  UPDATE public.live_room_pk_sessions SET ends_at = clock_timestamp() - interval '1 second' WHERE id = v_pk_id;

  PERFORM set_config('request.jwt.claim.sub', v_owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res := public.finish_live_room_pk_session(v_pk_id, 'A', NULL)::jsonb;
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE
     OR v_res->>'winner_side' <> 'A'
     OR v_res->>'winner_user_id' <> v_staff_receiver::text THEN
    RAISE EXCEPTION 'FAIL I5: finish_live_room_pk_session failed for staff winner: %', v_res;
  END IF;

  -- Verify Room message + gift triggered room_xp & leveling works + require_staff_policy intact
  v_res := public.send_live_room_message(v_room_b, 'text', 'Phase 9.3 XP chat test', NULL)::jsonb;
  IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL I6: send_live_room_message failed: %', v_res;
  END IF;

  -- Authenticated user must be able to SELECT * FROM public.voice_rooms_public (including room_xp)
  SELECT row_to_json(v)::jsonb INTO v_res FROM public.voice_rooms_public v WHERE v.id = v_room_b;
  IF v_res IS NULL OR NOT (v_res ? 'room_xp') THEN
    RAISE EXCEPTION 'FAIL I6c: authenticated SELECT * FROM voice_rooms_public failed or missing room_xp: %', v_res;
  END IF;

  RESET ROLE;
  IF EXISTS (
    SELECT 1 FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'live_rooms'
      AND a.attname IN ('pin_hash', 'lock_pin', 'metadata')
      AND a.attacl IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'FAIL I6d: secret columns on live_rooms must remain ungranted!';
  END IF;

  SELECT room_xp INTO v_xp_after FROM public.live_rooms WHERE id = v_room_b;
  IF v_xp_after < v_xp_before + (v_paid_gift_cost * 2) + 5 THEN
    RAISE EXCEPTION 'FAIL I6a: room_xp did not increment from gift + message (before=%, after=%)', v_xp_before, v_xp_after;
  END IF;

  PERFORM famo_private.award_live_room_xp(v_room_b, 1000);
  SELECT room_level INTO v_lvl_after FROM public.live_rooms WHERE id = v_room_b;
  IF COALESCE(v_lvl_after, 1) < 2 THEN
    RAISE EXCEPTION 'FAIL I6b: room_level did not rise to >=2 after 1000 XP (lvl=%)', v_lvl_after;
  END IF;

  PERFORM famo_competitions.require_staff_policy();

  RAISE NOTICE 'PASS [2/2]: Behavioral verification suite passed all assertions cleanly (rolling back test mutations)';
END $$;

ROLLBACK;

SELECT
  'PASS_PHASE9_VOICE_ROOMS_VERIFIED' AS status,
  (SELECT count(*)::integer FROM public.live_room_participants WHERE left_at IS NULL) AS active_participants,
  (SELECT count(*)::integer FROM public.live_room_presence) AS active_presence,
  (SELECT count(*)::integer FROM public.demo_visitor_sessions) AS active_demo_sessions;


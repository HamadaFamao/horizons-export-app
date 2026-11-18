-- Phase 10.2: In-Room Spin Wheel reliability + Unified Standalone /games Arcade
-- Fixes:
--   1. Cancel orphaned 0-player room spin sessions & harden get_room_spin_snapshot (authoritative staff flag + SKIP LOCKED)
--   2. Unify standalone /games arcade_spin_sessions across all accounts (preserving staff leaderboard exclusion)
--   3. Fix broken RLS self-joins on arcade_spin_sessions_read & enable Realtime on arcade_spin_invites
--   4. Support direct join by invite code & immediate auto-start when Public table reaches max_players
--   5. Quick Match never creates a new session when no waiting Public round matches
--   6. Fix list_invitable_arcade_friends (user_friends + user_follows + fallback, searchable across all real/staff accounts)

BEGIN;

-- ============================================================================
-- 1. IN-ROOM SPIN WHEEL SNAPSHOT HARDENING & STALE CLEANUP
-- ============================================================================
UPDATE public.room_spin_sessions s
SET status = 'cancelled',
    cancelled_at = clock_timestamp()
WHERE s.status = 'waiting'
  AND (
    s.id IN (
      'dcdce53f-24d3-4ffd-82d3-491718d98f6f'::uuid,
      '5d647eab-24ba-4c29-80cc-cdf81910b384'::uuid
    )
    OR (
      s.created_at < clock_timestamp() - interval '5 minutes'
      AND NOT EXISTS (
        SELECT 1
        FROM public.room_spin_players sp
        WHERE sp.session_id = s.id
          AND sp.refunded_at IS NULL
      )
    )
  );

CREATE OR REPLACE FUNCTION public.get_room_spin_snapshot(
  p_room_id uuid,
  p_staff_practice boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_practice boolean;
  v_stale record;
  v_pl record;
  v_winner_seat integer;
  v_total integer;
  v_fee integer;
  v_prize integer;
  v_count integer;
  v_session jsonb;
  v_players jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('session', NULL, 'players', '[]'::jsonb);
  END IF;

  IF public.room_voice_access(p_room_id) IS DISTINCT FROM true
     AND public.can_manage_live_room(p_room_id, v_actor) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  -- Server-authoritative staff practice mode so initial client hydration races never return session: null
  v_practice := COALESCE(staff_fairness_lab.current_staff(v_actor), false);

  FOR v_stale IN
    SELECT *
    FROM public.room_spin_sessions s
    WHERE s.room_id = p_room_id
      AND s.is_staff_practice = v_practice
      AND (
        (s.status = 'spinning' AND COALESCE(s.started_at, s.created_at) < clock_timestamp() - interval '90 seconds')
        OR (s.status = 'waiting' AND s.created_at < clock_timestamp() - interval '90 minutes')
      )
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_stale.status = 'spinning' AND COALESCE(v_stale.selected_winner_id, v_stale.winner_id) IS NOT NULL THEN
      SELECT seat_number INTO v_winner_seat
      FROM public.room_spin_players
      WHERE session_id = v_stale.id
        AND user_id = COALESCE(v_stale.selected_winner_id, v_stale.winner_id)
        AND refunded_at IS NULL
      LIMIT 1;

      IF v_winner_seat IS NOT NULL THEN
        SELECT COUNT(*) INTO v_count
        FROM public.room_spin_players
        WHERE session_id = v_stale.id
          AND refunded_at IS NULL;

        v_total := COALESCE(v_stale.entry_cost, 0) * COALESCE(v_count, 0);
        v_fee := (v_total * COALESCE(v_stale.platform_fee_percent, 10)) / 100;
        v_prize := CASE WHEN v_stale.is_staff_practice THEN 0 ELSE GREATEST(0, v_total - v_fee) END;

        IF v_prize > 0 THEN
          UPDATE public.wallets
          SET coins = coins + v_prize,
              updated_at = clock_timestamp()
          WHERE user_id = COALESCE(v_stale.selected_winner_id, v_stale.winner_id);

          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            COALESCE(v_stale.selected_winner_id, v_stale.winner_id),
            'spin_winnings',
            v_prize,
            'Spin winnings (auto-settled)',
            jsonb_build_object('session_id', v_stale.id, 'total_coins', v_total, 'platform_fee', v_fee)
          );
        END IF;

        UPDATE public.room_spin_sessions
        SET status = 'finished',
            winner_id = COALESCE(v_stale.selected_winner_id, v_stale.winner_id),
            winner_coins = v_prize,
            finished_at = clock_timestamp()
        WHERE id = v_stale.id;
        CONTINUE;
      END IF;
    END IF;

    FOR v_pl IN
      SELECT user_id
      FROM public.room_spin_players
      WHERE session_id = v_stale.id
        AND refunded_at IS NULL
      ORDER BY user_id
      FOR UPDATE
    LOOP
      IF COALESCE(v_stale.entry_cost, 0) > 0 AND NOT v_stale.is_staff_practice THEN
        UPDATE public.wallets
        SET coins = coins + v_stale.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_pl.user_id;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_pl.user_id,
          'spin_refund',
          v_stale.entry_cost,
          'Spin auto-cancelled due to inactivity',
          jsonb_build_object('session_id', v_stale.id)
        );
      END IF;

      UPDATE public.room_spin_players
      SET refunded_at = clock_timestamp()
      WHERE session_id = v_stale.id
        AND user_id = v_pl.user_id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_spin_sessions
    SET status = 'cancelled',
        cancelled_at = clock_timestamp()
    WHERE id = v_stale.id;
  END LOOP;

  SELECT to_jsonb(s)
  INTO v_session
  FROM public.room_spin_sessions s
  WHERE s.room_id = p_room_id
    AND s.is_staff_practice = v_practice
    AND s.status IN ('waiting', 'spinning')
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_session IS NULL THEN
    RETURN jsonb_build_object('session', NULL, 'players', '[]'::jsonb);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sp.id,
        'session_id', sp.session_id,
        'user_id', sp.user_id,
        'seat_number', sp.seat_number,
        'joined_at', sp.joined_at,
        'name', COALESCE(pr.name, 'User'),
        'avatar_url', pr.avatar_url
      )
      ORDER BY sp.seat_number ASC
    ),
    '[]'::jsonb
  )
  INTO v_players
  FROM public.room_spin_players sp
  LEFT JOIN public.profiles pr ON pr.id = sp.user_id
  WHERE sp.session_id = (v_session->>'id')::uuid
    AND sp.refunded_at IS NULL;

  RETURN jsonb_build_object(
    'session', v_session,
    'players', COALESCE(v_players, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_room_spin_snapshot(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_spin_snapshot(uuid, boolean) TO authenticated;

-- ============================================================================
-- 2. UNIFY STANDALONE /games (public.arcade_spin_sessions) ACROSS ALL ACCOUNTS
--    Note: Staff remain excluded from Honor Podium & Leaderboard via
--          staff_fairness_lab.non_level_competitive_eligible in leaderboard RPC.
-- ============================================================================
DROP TRIGGER IF EXISTS staff_practice_session ON public.arcade_spin_sessions;

UPDATE public.arcade_spin_sessions
SET status = 'cancelled',
    auto_start_at = NULL,
    player_count = 0,
    cancelled_at = clock_timestamp()
WHERE status IN ('waiting', 'spinning')
  AND is_staff_practice = true;

DROP POLICY IF EXISTS arcade_spin_sessions_read ON public.arcade_spin_sessions;
DROP FUNCTION IF EXISTS famo_private.is_arcade_spin_player_or_invitee(uuid, uuid);

-- Security-definer membership helper to break RLS recursion between arcade_spin_sessions & arcade_spin_players
CREATE OR REPLACE FUNCTION public.is_arcade_spin_member(p_session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.arcade_spin_players ap
      WHERE ap.session_id = p_session_id AND ap.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.arcade_spin_invites ai
      WHERE ai.session_id = p_session_id AND ai.invitee_id = auth.uid()
    )
  );
$function$;

REVOKE ALL ON FUNCTION public.is_arcade_spin_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_arcade_spin_member(uuid) TO anon, authenticated;

CREATE POLICY arcade_spin_sessions_read ON public.arcade_spin_sessions
FOR SELECT TO anon, authenticated
USING (
  mode = 'public'
  OR status IN ('waiting', 'spinning')
  OR created_by = auth.uid()
  OR public.is_arcade_spin_member(id)
);

DO $rt_arcade_invites$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'arcade_spin_invites'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.arcade_spin_invites';
  END IF;
END $rt_arcade_invites$;

-- Shared internal helper returning enriched session JSON with creator & players
CREATE OR REPLACE FUNCTION famo_private.arcade_spin_session_json(p_session_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT to_jsonb(s) || jsonb_build_object(
    'creator_name', COALESCE(cp.name, 'Player'),
    'creator_avatar', cp.avatar_url,
    'players', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', ap.user_id,
        'seat_number', ap.seat_number,
        'name', COALESCE(pp.name, 'Player'),
        'avatar_url', pp.avatar_url
      ) ORDER BY ap.seat_number ASC)
      FROM public.arcade_spin_players ap
      LEFT JOIN public.profiles pp ON pp.id = ap.user_id
      WHERE ap.session_id = s.id AND ap.refunded_at IS NULL
    ), '[]'::jsonb)
  )
  FROM public.arcade_spin_sessions s
  LEFT JOIN public.profiles cp ON cp.id = s.created_by
  WHERE s.id = p_session_id;
$function$;

REVOKE ALL ON FUNCTION famo_private.arcade_spin_session_json(uuid) FROM PUBLIC, anon, authenticated;

-- Create real-coin Public or Friends table uniformly for all accounts
CREATE OR REPLACE FUNCTION public.create_arcade_spin_session(
  p_mode text DEFAULT 'public',
  p_max_players integer DEFAULT 4,
  p_entry_cost integer DEFAULT 100,
  p_auto_join boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_mode text := CASE WHEN lower(btrim(COALESCE(p_mode, 'public'))) = 'friends' THEN 'friends' ELSE 'public' END;
  v_cost integer := COALESCE(p_entry_cost, 100);
  v_code text;
  v_wallet_coins integer;
  v_session public.arcade_spin_sessions%rowtype;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_max_players NOT IN (2, 4, 6, 8, 10) THEN
    RAISE EXCEPTION 'invalid_max_players' USING ERRCODE = '22023';
  END IF;

  IF v_cost NOT IN (100, 200, 500, 1000, 5000, 10000) THEN
    RAISE EXCEPTION 'invalid_entry_cost' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_auto_join, true) THEN
    SELECT coins INTO v_wallet_coins
    FROM public.wallets
    WHERE user_id = v_actor
    FOR UPDATE;

    IF v_wallet_coins IS NULL OR v_wallet_coins < v_cost THEN
      RAISE EXCEPTION 'not_enough_coins' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_code := CASE WHEN v_mode = 'friends' THEN upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)) ELSE NULL END;

  INSERT INTO public.arcade_spin_sessions (
    mode, invite_code, created_by, max_players, entry_cost, status, is_staff_practice, player_count, auto_start_at
  )
  VALUES (
    v_mode, v_code, v_actor, p_max_players, v_cost, 'waiting', false, 0, NULL
  )
  RETURNING * INTO v_session;

  IF COALESCE(p_auto_join, true) THEN
    UPDATE public.wallets
    SET coins = coins - v_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'arcade_spin_stake',
      -v_cost,
      'Arcade Spin Wheel stake',
      jsonb_build_object('session_id', v_session.id)
    );

    INSERT INTO public.arcade_spin_players (session_id, user_id, seat_number)
    VALUES (v_session.id, v_actor, 1);

    UPDATE public.arcade_spin_sessions
    SET player_count = 1
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN famo_private.arcade_spin_session_json(v_session.id);
END;
$function$;

-- Direct join by session ID OR 6-character Friends invite code + immediate auto-start on full table
DROP FUNCTION IF EXISTS public.join_arcade_spin_session(uuid, text);
CREATE FUNCTION public.join_arcade_spin_session(
  p_session_id uuid DEFAULT NULL,
  p_invite_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
  v_clean_code text := NULLIF(upper(btrim(COALESCE(p_invite_code, ''))), '');
  v_count integer;
  v_seat integer := 1;
  v_wallet_coins integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_session_id IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_spin_sessions
    WHERE id = p_session_id
    FOR UPDATE;
  ELSIF v_clean_code IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_spin_sessions
    WHERE mode = 'friends'
      AND status = 'waiting'
      AND upper(invite_code) = v_clean_code
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF v_s.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', CASE WHEN p_session_id IS NULL THEN 'code_not_found' ELSE 'session_not_found' END
    );
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_already_started');
  END IF;

  IF v_s.mode = 'friends'
     AND v_s.created_by <> v_actor
     AND NOT EXISTS (SELECT 1 FROM public.arcade_spin_invites ai WHERE ai.session_id = v_s.id AND ai.invitee_id = v_actor)
     AND COALESCE(v_clean_code, '') IS DISTINCT FROM upper(COALESCE(v_s.invite_code, '')) THEN
    RAISE EXCEPTION 'friends_invite_required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.arcade_spin_players
    WHERE session_id = v_s.id AND user_id = v_actor AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_joined', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  IF v_count >= v_s.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_full');
  END IF;

  IF NOT v_s.is_staff_practice AND v_s.entry_cost > 0 THEN
    SELECT coins INTO v_wallet_coins
    FROM public.wallets
    WHERE user_id = v_actor
    FOR UPDATE;

    IF v_wallet_coins IS NULL OR v_wallet_coins < v_s.entry_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_s.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'arcade_spin_stake',
      -v_s.entry_cost,
      'Arcade Spin Wheel stake',
      jsonb_build_object('session_id', v_s.id)
    );
  END IF;

  SELECT s_num INTO v_seat
  FROM generate_series(1, v_s.max_players) s_num
  WHERE NOT EXISTS (
    SELECT 1 FROM public.arcade_spin_players ap
    WHERE ap.session_id = v_s.id AND ap.seat_number = s_num AND ap.refunded_at IS NULL
  )
  ORDER BY s_num ASC
  LIMIT 1;

  INSERT INTO public.arcade_spin_players (session_id, user_id, seat_number)
  VALUES (v_s.id, v_actor, v_seat);

  v_count := v_count + 1;

  UPDATE public.arcade_spin_sessions
  SET player_count = v_count,
      auto_start_at = NULL
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  -- Automatically spin immediately the instant max_players seats are filled
  IF v_count >= v_s.max_players THEN
    v_s := famo_private.start_arcade_spin_internal(v_s.id);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat,
    'player_count', v_count,
    'session', famo_private.arcade_spin_session_json(v_s.id)
  );
END;
$function$;

-- Quick Match: ONLY join an existing waiting Public round in range (NEVER create a new round)
CREATE OR REPLACE FUNCTION public.quick_join_arcade_spin(
  p_min_cost integer DEFAULT 100,
  p_max_cost integer DEFAULT 500
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_min integer := LEAST(COALESCE(p_min_cost, 100), COALESCE(p_max_cost, 500));
  v_max integer := GREATEST(COALESCE(p_min_cost, 100), COALESCE(p_max_cost, 500));
  v_cand uuid;
  v_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT s.id INTO v_cand
  FROM public.arcade_spin_sessions s
  WHERE s.mode = 'public'
    AND s.status = 'waiting'
    AND NOT s.is_staff_practice
    AND s.player_count < s.max_players
    AND s.entry_cost BETWEEN v_min AND v_max
    AND NOT EXISTS (
      SELECT 1 FROM public.arcade_spin_players ap
      WHERE ap.session_id = s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
    )
  ORDER BY s.player_count DESC, s.created_at ASC
  LIMIT 1
  FOR UPDATE OF s SKIP LOCKED;

  IF v_cand IS NOT NULL THEN
    v_res := public.join_arcade_spin_session(v_cand, NULL);
    RETURN jsonb_build_object(
      'success', COALESCE((v_res->>'success')::boolean, false),
      'matched', 'joined',
      'session_id', v_cand,
      'session', v_res->'session',
      'error', v_res->>'error'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', false,
    'matched', 'none',
    'error', 'no_matching_public_round'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_arcade_spin_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
  v_rem integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_leave_after_start');
  END IF;

  UPDATE public.arcade_spin_players
  SET refunded_at = clock_timestamp()
  WHERE session_id = v_s.id
    AND user_id = v_actor
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
  END IF;

  IF NOT v_s.is_staff_practice AND v_s.entry_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins + v_s.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'arcade_spin_refund',
      v_s.entry_cost,
      'Left Arcade Spin Wheel before spin',
      jsonb_build_object('session_id', v_s.id)
    );
  END IF;

  SELECT COUNT(*) INTO v_rem
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  UPDATE public.arcade_spin_sessions
  SET player_count = v_rem,
      auto_start_at = NULL,
      status = CASE WHEN v_rem = 0 THEN 'cancelled' ELSE status END,
      cancelled_at = CASE WHEN v_rem = 0 THEN clock_timestamp() ELSE cancelled_at END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.trigger_arcade_spin_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
  v_cnt integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status = 'spinning' THEN
    RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_already_finished');
  END IF;

  SELECT COUNT(*) INTO v_cnt
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  IF v_cnt < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'need_two_players');
  END IF;

  IF v_s.mode = 'friends' AND v_s.created_by <> v_actor THEN
    RAISE EXCEPTION 'only_host_can_spin_friends_round' USING ERRCODE = '42501';
  END IF;

  IF v_s.mode = 'public' AND v_cnt < v_s.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'waiting_for_full_table');
  END IF;

  v_s := famo_private.start_arcade_spin_internal(v_s.id);
  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.finish_arcade_spin_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_s := famo_private.settle_arcade_spin_internal(p_session_id, false);
  IF v_s.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
END;
$function$;

-- Unified Public + Friends + Invites lobby listing
CREATE OR REPLACE FUNCTION public.list_arcade_spin_lobby(
  p_focus_session_id uuid DEFAULT NULL,
  p_invite_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_clean_code text := NULLIF(upper(btrim(COALESCE(p_invite_code, ''))), '');
  v_rec record;
  v_pl record;
  v_public jsonb;
  v_friends jsonb;
  v_invites jsonb;
  v_focused jsonb;
BEGIN
  -- Auto-start full waiting Public rounds & auto-settle completed spins
  FOR v_rec IN
    SELECT id, mode, status, max_players, started_at, player_count, created_at
    FROM public.arcade_spin_sessions
    WHERE NOT is_staff_practice
      AND status IN ('waiting', 'spinning')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_rec.status = 'spinning' AND clock_timestamp() >= COALESCE(v_rec.started_at, v_rec.created_at) + interval '5 seconds' THEN
      PERFORM famo_private.settle_arcade_spin_internal(v_rec.id, true);
    ELSIF v_rec.status = 'waiting' AND v_rec.mode = 'public' AND v_rec.player_count >= v_rec.max_players THEN
      PERFORM famo_private.start_arcade_spin_internal(v_rec.id);
    ELSIF v_rec.status = 'waiting' AND v_rec.created_at < clock_timestamp() - interval '6 hours' THEN
      FOR v_pl IN
        SELECT ap.user_id, s.entry_cost, s.is_staff_practice
        FROM public.arcade_spin_players ap
        JOIN public.arcade_spin_sessions s ON s.id = ap.session_id
        WHERE ap.session_id = v_rec.id AND ap.refunded_at IS NULL
      LOOP
        IF NOT v_pl.is_staff_practice AND v_pl.entry_cost > 0 THEN
          UPDATE public.wallets SET coins = coins + v_pl.entry_cost, updated_at = clock_timestamp() WHERE user_id = v_pl.user_id;
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_pl.user_id, 'arcade_spin_refund', v_pl.entry_cost, 'Arcade spin expired', jsonb_build_object('session_id', v_rec.id));
        END IF;
        UPDATE public.arcade_spin_players SET refunded_at = clock_timestamp() WHERE session_id = v_rec.id AND user_id = v_pl.user_id AND refunded_at IS NULL;
      END LOOP;
      UPDATE public.arcade_spin_sessions SET status = 'cancelled', cancelled_at = clock_timestamp(), player_count = 0, auto_start_at = NULL WHERE id = v_rec.id;
    END IF;
  END LOOP;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_status DESC, sort_players DESC, sort_ts DESC), '[]'::jsonb)
  INTO v_public
  FROM (
    SELECT
      (s.status = 'waiting') AS sort_status,
      s.player_count AS sort_players,
      s.created_at AS sort_ts,
      famo_private.arcade_spin_session_json(s.id) AS row_json
    FROM public.arcade_spin_sessions s
    WHERE NOT s.is_staff_practice
      AND s.mode = 'public'
      AND (s.status IN ('waiting', 'spinning') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '15 seconds'))
    ORDER BY (s.status = 'waiting') DESC, s.player_count DESC, s.created_at DESC
    LIMIT 30
  ) pq;

  IF v_actor IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_ts DESC), '[]'::jsonb)
    INTO v_friends
    FROM (
      SELECT
        s.created_at AS sort_ts,
        famo_private.arcade_spin_session_json(s.id) AS row_json
      FROM public.arcade_spin_sessions s
      WHERE NOT s.is_staff_practice
        AND s.mode = 'friends'
        AND (s.status IN ('waiting', 'spinning') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '15 seconds'))
        AND (
          s.created_by = v_actor
          OR EXISTS (SELECT 1 FROM public.arcade_spin_players ap WHERE ap.session_id = s.id AND ap.user_id = v_actor)
          OR EXISTS (SELECT 1 FROM public.arcade_spin_invites ai WHERE ai.session_id = s.id AND ai.invitee_id = v_actor)
        )
      ORDER BY s.created_at DESC
      LIMIT 20
    ) fq;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'invite_id', ai.id,
      'session_id', s.id,
      'invite_code', s.invite_code,
      'entry_cost', s.entry_cost,
      'max_players', s.max_players,
      'player_count', s.player_count,
      'inviter_id', ai.inviter_id,
      'inviter_name', COALESCE(ip.name, 'Player'),
      'inviter_avatar', ip.avatar_url,
      'created_at', ai.created_at
    ) ORDER BY ai.created_at DESC), '[]'::jsonb)
    INTO v_invites
    FROM public.arcade_spin_invites ai
    JOIN public.arcade_spin_sessions s ON s.id = ai.session_id
    LEFT JOIN public.profiles ip ON ip.id = ai.inviter_id
    WHERE ai.invitee_id = v_actor
      AND s.status = 'waiting'
      AND NOT s.is_staff_practice;
  ELSE
    v_friends := '[]'::jsonb;
    v_invites := '[]'::jsonb;
  END IF;

  IF p_focus_session_id IS NOT NULL OR v_clean_code IS NOT NULL THEN
    SELECT famo_private.arcade_spin_session_json(s.id)
    INTO v_focused
    FROM public.arcade_spin_sessions s
    WHERE NOT s.is_staff_practice
      AND (
        (p_focus_session_id IS NOT NULL AND s.id = p_focus_session_id)
        OR (v_clean_code IS NOT NULL AND s.status IN ('waiting', 'spinning') AND upper(s.invite_code) = v_clean_code)
      )
    ORDER BY s.created_at DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'public_sessions', COALESCE(v_public, '[]'::jsonb),
    'friends_sessions', COALESCE(v_friends, '[]'::jsonb),
    'my_invites', COALESCE(v_invites, '[]'::jsonb),
    'focused_session', v_focused,
    'staff_practice', false,
    'server_time', clock_timestamp()
  );
END;
$function$;

-- Fix Friends search & list (uses real public.user_friends + public.user_follows + recent non-demo fallback)
CREATE OR REPLACE FUNCTION public.list_invitable_arcade_friends(p_search text DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  profile_id bigint,
  name text,
  avatar_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_q_digits text := NULLIF(ltrim(COALESCE(v_q, ''), '#'), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT cand.id, cand.profile_id, cand.name, cand.avatar_url
  FROM (
    SELECT
      p.id,
      p.profile_id,
      p.name,
      p.avatar_url,
      (
        EXISTS (
          SELECT 1 FROM public.user_friends uf
          WHERE uf.status = 'accepted'
            AND ((uf.requester_id = v_actor AND uf.addressee_id = p.id)
              OR (uf.addressee_id = v_actor AND uf.requester_id = p.id))
        )
        OR EXISTS (
          SELECT 1 FROM public.user_follows f
          WHERE (f.follower_id = v_actor AND f.following_id = p.id)
             OR (f.following_id = v_actor AND f.follower_id = p.id)
        )
      ) AS is_connected,
      p.last_seen_at,
      p.created_at
    FROM public.profiles p
    WHERE p.id <> v_actor
      AND NOT famo_private.is_demo_visitor_account(p.id)
      AND COALESCE(p.is_blocked, false) = false
      AND (
        v_q IS NULL
        OR p.name ILIKE '%' || v_q || '%'
        OR (v_q_digits ~ '^[0-9]+$' AND p.profile_id::text = v_q_digits)
      )
  ) cand
  ORDER BY cand.is_connected DESC, cand.last_seen_at DESC NULLS LAST, cand.created_at DESC
  LIMIT 25;
END;
$function$;

CREATE OR REPLACE FUNCTION public.invite_friend_to_arcade_spin(
  p_session_id uuid,
  p_friend_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
  v_actor_name text;
BEGIN
  IF v_actor IS NULL OR p_friend_id IS NULL OR p_friend_id = v_actor THEN
    RAISE EXCEPTION 'invalid_invite_target' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_spin_sessions
  WHERE id = p_session_id;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_unavailable');
  END IF;

  IF v_s.created_by <> v_actor AND NOT EXISTS (
    SELECT 1 FROM public.arcade_spin_players ap
    WHERE ap.session_id = v_s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.arcade_spin_invites (session_id, inviter_id, invitee_id)
  VALUES (v_s.id, v_actor, p_friend_id)
  ON CONFLICT (session_id, invitee_id) DO NOTHING;

  SELECT COALESCE(name, 'Friend') INTO v_actor_name
  FROM public.profiles WHERE id = v_actor;

  -- public.notifications.entity_id is bigint, so keep it NULL and embed #CODE for direct navigation
  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
  VALUES (
    p_friend_id,
    v_actor,
    'system_notice',
    'arcade_spin',
    NULL,
    v_actor_name || ' invited you to Spin Wheel (' || v_s.entry_cost || ' Coins)' ||
      CASE WHEN v_s.invite_code IS NOT NULL THEN ' · #' || v_s.invite_code ELSE '' END
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_arcade_spin_session(text, integer, integer, boolean),
  public.join_arcade_spin_session(uuid, text),
  public.quick_join_arcade_spin(integer, integer),
  public.leave_arcade_spin_session(uuid),
  public.trigger_arcade_spin_session(uuid),
  public.finish_arcade_spin_session(uuid),
  public.list_arcade_spin_lobby(uuid, text),
  public.list_invitable_arcade_friends(text),
  public.invite_friend_to_arcade_spin(uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_arcade_spin_session(text, integer, integer, boolean),
  public.join_arcade_spin_session(uuid, text),
  public.quick_join_arcade_spin(integer, integer),
  public.leave_arcade_spin_session(uuid),
  public.trigger_arcade_spin_session(uuid),
  public.finish_arcade_spin_session(uuid),
  public.list_invitable_arcade_friends(text),
  public.invite_friend_to_arcade_spin(uuid, uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.list_arcade_spin_lobby(uuid, text) TO anon, authenticated;

COMMIT;

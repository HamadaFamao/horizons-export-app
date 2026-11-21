-- Phase 10.17: Authoritative Classic & Flash Ludo (Solo & Team 2v2 with Teammate Help,
-- Capture-Gate Locked Home Lane, 15s Turn Timer, Same-Group Rematch, Unified Room Snapshot,
-- and Standalone Arcade Ludo with Public/Friends/Quick Match/Leaderboard).

BEGIN;

-- ============================================================================
-- 1. PURE SHARED LUDO RULES HELPERS (CLASSIC + FLASH + CAPTURE-GATE)
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.ludo_compute_next_pos(
  p_pos integer,
  p_roll integer,
  p_variant text DEFAULT 'classic',
  p_has_captured boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_variant text := CASE WHEN lower(COALESCE(p_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_dest integer;
BEGIN
  IF p_pos IS NULL OR p_roll IS NULL OR p_roll NOT BETWEEN 1 AND 6 THEN
    RETURN NULL;
  END IF;

  -- Finished (57) or retired (-2) pieces can never move
  IF p_pos = 57 OR p_pos = -2 THEN
    RETURN NULL;
  END IF;

  -- Base (-1) requires a 6 to exit onto start square 0
  IF p_pos = -1 THEN
    IF p_roll = 6 THEN
      RETURN 0;
    END IF;
    RETURN NULL;
  END IF;

  -- Flash locked home lane: outer track 0..51 wraps mod 52 until player captures an opponent
  IF v_variant = 'flash' AND NOT COALESCE(p_has_captured, false) THEN
    IF p_pos BETWEEN 0 AND 51 THEN
      RETURN mod(p_pos + p_roll, 52);
    ELSIF p_pos BETWEEN 52 AND 56 THEN
      IF p_pos + p_roll <= 57 THEN
        RETURN p_pos + p_roll;
      END IF;
      RETURN NULL;
    END IF;
    RETURN NULL;
  END IF;

  -- Classic OR unlocked Flash
  IF p_pos BETWEEN 0 AND 50 THEN
    IF p_pos + p_roll <= 50 THEN
      RETURN p_pos + p_roll;
    ELSE
      v_dest := 51 + (p_pos + p_roll - 50);
      IF v_dest <= 57 THEN
        RETURN v_dest;
      END IF;
      RETURN NULL;
    END IF;
  ELSIF p_pos = 51 THEN
    -- Piece sitting on 51 when lane unlocked continues loop cleanly onto 0..5
    RETURN mod(51 + p_roll, 52);
  ELSIF p_pos BETWEEN 52 AND 56 THEN
    IF p_pos + p_roll <= 57 THEN
      RETURN p_pos + p_roll;
    END IF;
    RETURN NULL;
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_compute_next_pos(integer, integer, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.ludo_movable_pieces(
  p_p1 integer,
  p_p2 integer,
  p_p3 integer,
  p_p4 integer,
  p_roll integer,
  p_variant text DEFAULT 'classic',
  p_has_captured boolean DEFAULT false
)
RETURNS integer[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_res integer[] := ARRAY[]::integer[];
BEGIN
  IF famo_private.ludo_compute_next_pos(p_p1, p_roll, p_variant, p_has_captured) IS NOT NULL THEN
    v_res := array_append(v_res, 1);
  END IF;
  IF famo_private.ludo_compute_next_pos(p_p2, p_roll, p_variant, p_has_captured) IS NOT NULL THEN
    v_res := array_append(v_res, 2);
  END IF;
  IF famo_private.ludo_compute_next_pos(p_p3, p_roll, p_variant, p_has_captured) IS NOT NULL THEN
    v_res := array_append(v_res, 3);
  END IF;
  IF famo_private.ludo_compute_next_pos(p_p4, p_roll, p_variant, p_has_captured) IS NOT NULL THEN
    v_res := array_append(v_res, 4);
  END IF;
  RETURN v_res;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_movable_pieces(integer, integer, integer, integer, integer, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.ludo_seat_color(
  p_seat_number integer,
  p_max_players integer DEFAULT 4
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_colors text[] := ARRAY['#ef4444', '#3b82f6', '#f59e0b', '#22c55e'];
  v_idx integer;
BEGIN
  IF COALESCE(p_max_players, 4) = 2 THEN
    v_idx := CASE p_seat_number WHEN 1 THEN 1 WHEN 2 THEN 3 ELSE 1 END;
  ELSE
    v_idx := LEAST(GREATEST(COALESCE(p_seat_number, 1), 1), 4);
  END IF;
  RETURN v_colors[v_idx];
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_seat_color(integer, integer) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. IN-ROOM LUDO SCHEMA UPGRADES, TRIGGER CLEANUP & PARTIAL UNIQUE INDEXES
-- ============================================================================

ALTER TABLE public.room_ludo_sessions
  ADD COLUMN IF NOT EXISTS game_variant text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS turn_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS parent_session_id uuid REFERENCES public.room_ludo_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rematch_session_id uuid REFERENCES public.room_ludo_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_move jsonb;

ALTER TABLE public.room_ludo_sessions
  DROP CONSTRAINT IF EXISTS room_ludo_sessions_game_variant_check;
ALTER TABLE public.room_ludo_sessions
  ADD CONSTRAINT room_ludo_sessions_game_variant_check
  CHECK (game_variant IN ('classic', 'flash'));

-- Allow friendly 0-coin room Ludo AND all 6 paid stakes across all accounts while keeping staff_practice_zero_economy intact
ALTER TABLE public.room_ludo_sessions
  DROP CONSTRAINT IF EXISTS room_ludo_sessions_entry_cost_check;
ALTER TABLE public.room_ludo_sessions
  ADD CONSTRAINT room_ludo_sessions_entry_cost_check
  CHECK (
    (is_staff_practice AND entry_cost = 0)
    OR ((NOT is_staff_practice) AND entry_cost = ANY (ARRAY[0, 100, 200, 500, 1000, 5000, 10000]))
  );

CREATE INDEX IF NOT EXISTS idx_room_ludo_sessions_room_status
  ON public.room_ludo_sessions (room_id, status, created_at DESC);

ALTER TABLE public.room_ludo_players
  ADD COLUMN IF NOT EXISTS has_captured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS captures_count integer NOT NULL DEFAULT 0;

-- Scope room_ludo_players uniqueness to active (refunded_at IS NULL) rows so players can rejoin cleanly
ALTER TABLE public.room_ludo_players
  DROP CONSTRAINT IF EXISTS room_ludo_players_session_id_user_id_key,
  DROP CONSTRAINT IF EXISTS room_ludo_players_session_id_seat_number_key;

DROP INDEX IF EXISTS public.room_ludo_players_session_id_user_id_key;
DROP INDEX IF EXISTS public.room_ludo_players_session_id_seat_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS room_ludo_players_session_id_user_id_active_key
  ON public.room_ludo_players (session_id, user_id)
  WHERE refunded_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS room_ludo_players_session_id_seat_number_active_key
  ON public.room_ludo_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

-- Unify in-room Ludo across all accounts (matching Spin Phase 10.5 & Race Phase 10.7)
DROP TRIGGER IF EXISTS staff_practice_session ON public.room_ludo_sessions;
DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public.room_ludo_players;

-- Keep turn_started_at fresh whenever a playing session starts, switches turns, or completes a roll/extra-turn cycle
CREATE OR REPLACE FUNCTION famo_private.trg_set_room_ludo_turn_started_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'playing' AND (
    OLD.status IS DISTINCT FROM 'playing'
    OR NEW.current_turn_user_id IS DISTINCT FROM OLD.current_turn_user_id
    OR NEW.last_roll IS DISTINCT FROM OLD.last_roll
    OR NEW.turn_started_at IS NULL
  ) THEN
    NEW.turn_started_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.trg_set_room_ludo_turn_started_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_room_ludo_turn_started_at ON public.room_ludo_sessions;
CREATE TRIGGER trg_room_ludo_turn_started_at
  BEFORE UPDATE ON public.room_ludo_sessions
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_set_room_ludo_turn_started_at();

UPDATE public.room_ludo_sessions
SET turn_started_at = COALESCE(turn_started_at, started_at, clock_timestamp())
WHERE status = 'playing' AND turn_started_at IS NULL;

-- Ensure new columns also cannot be directly mutated by clients
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.room_ludo_sessions, public.room_ludo_players
  FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. IN-ROOM LUDO: CREATE / START / JOIN / LEAVE / CANCEL / TEAM / ROLL / MOVE
-- ============================================================================

DROP FUNCTION IF EXISTS public.create_board_game_session(text, uuid, integer, integer, boolean);
DROP FUNCTION IF EXISTS public.create_board_game_session(text, uuid, integer, integer, boolean, text);

CREATE FUNCTION public.create_board_game_session(
  p_game text,
  p_room_id uuid,
  p_max_players integer,
  p_entry_cost integer,
  p_team_mode boolean DEFAULT false,
  p_game_variant text DEFAULT 'classic'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $fn$
DECLARE
  v_actor uuid := auth.uid();
  v_variant text := CASE WHEN lower(btrim(COALESCE(p_game_variant, 'classic'))) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_wallet_coins integer;
  v_session public.room_ludo_sessions%rowtype;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL
     OR NOT COALESCE(public.can_manage_live_room(p_room_id, v_actor), false)
     OR NOT COALESCE(public.room_voice_access(p_room_id), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_game IS NULL OR p_game NOT IN ('ludo', 'race')
     OR p_team_mode IS NULL OR p_entry_cost IS NULL OR p_max_players IS NULL THEN
    RAISE EXCEPTION 'invalid_game_configuration';
  END IF;

  IF p_team_mode AND p_max_players <> 4 THEN
    RAISE EXCEPTION 'invalid_team_configuration';
  END IF;

  IF p_game = 'ludo' THEN
    IF p_max_players NOT IN (2, 3, 4) THEN
      RAISE EXCEPTION 'invalid_seat_count';
    END IF;
    IF p_entry_cost NOT IN (0, 100, 200, 500, 1000, 5000, 10000) THEN
      RAISE EXCEPTION 'invalid_game_configuration';
    END IF;

    IF p_entry_cost > 0 THEN
      SELECT coins INTO v_wallet_coins
      FROM public.wallets
      WHERE user_id = v_actor
      FOR UPDATE;

      IF v_wallet_coins IS NULL OR v_wallet_coins < p_entry_cost THEN
        RAISE EXCEPTION 'not_enough_coins' USING ERRCODE = 'P0001';
      END IF;
    END IF;

    INSERT INTO public.room_ludo_sessions (
      room_id, created_by, max_players, entry_cost, team_mode,
      game_variant, game_mode, status, platform_fee_percent, is_staff_practice
    )
    VALUES (
      p_room_id, v_actor, p_max_players, p_entry_cost, p_team_mode,
      v_variant, v_variant, 'waiting', 10, false
    )
    RETURNING * INTO v_session;

    IF p_entry_cost > 0 THEN
      UPDATE public.wallets
      SET coins = coins - p_entry_cost,
          updated_at = clock_timestamp()
      WHERE user_id = v_actor;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_actor,
        'ludo_join',
        -p_entry_cost,
        'Joined Ludo session',
        jsonb_build_object('session_id', v_session.id, 'room_id', p_room_id, 'auto_join', true)
      );
    END IF;

    INSERT INTO public.room_ludo_players (
      session_id, user_id, seat_number, color, team_key,
      piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
    )
    VALUES (
      v_session.id,
      v_actor,
      1,
      famo_private.ludo_seat_color(1, p_max_players),
      CASE WHEN p_team_mode THEN 'A' ELSE NULL END,
      -1, -1, -1, -1, 0, false, 0
    );

    RETURN to_jsonb(v_session);
  ELSE
    IF p_max_players NOT IN (2, 4, 6, 8) THEN
      RAISE EXCEPTION 'invalid_seat_count';
    END IF;
    IF p_entry_cost NOT IN (100, 200, 500, 1000, 5000, 10000) THEN
      RAISE EXCEPTION 'invalid_game_configuration';
    END IF;
    INSERT INTO public.room_race_sessions (
      room_id, created_by, max_players, entry_cost, team_mode, status, platform_fee_percent, track_length, is_staff_practice
    )
    VALUES (
      p_room_id, v_actor, p_max_players, p_entry_cost, p_team_mode, 'waiting', 10, 100, false
    )
    RETURNING to_jsonb(room_race_sessions.*) INTO v_result;
    RETURN v_result;
  END IF;
END;
$fn$;

REVOKE ALL ON FUNCTION public.create_board_game_session(text, uuid, integer, integer, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_board_game_session(text, uuid, integer, integer, boolean, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_board_game_session(p_game text, p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $fn$
DECLARE
  v_actor uuid := auth.uid();
  v_session jsonb;
  v_first uuid;
  v_count integer;
  v_variant text;
  v_p1_init integer;
BEGIN
  IF p_game IS NULL OR p_game NOT IN ('ludo', 'race') THEN
    RAISE EXCEPTION 'invalid_game';
  END IF;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE', 'room_' || p_game || '_sessions')
    INTO v_session USING p_session_id;

  IF v_session IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.room_voice_access((v_session->>'room_id')::uuid), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.can_manage_live_room((v_session->>'room_id')::uuid, v_actor), false)
     AND (v_session->>'created_by')::uuid IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_session->>'status' = 'playing' THEN
    RETURN v_session;
  END IF;

  IF v_session->>'status' <> 'waiting' THEN
    RAISE EXCEPTION 'session_financially_final';
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL AND left_at IS NULL', 'room_' || p_game || '_players')
    INTO v_count USING p_session_id;

  IF v_count < 2 THEN
    RAISE EXCEPTION 'not_enough_players';
  END IF;

  IF p_game = 'ludo' AND COALESCE((v_session->>'team_mode')::boolean, false) AND v_count <> 4 THEN
    RAISE EXCEPTION 'team_requires_four_players';
  END IF;

  EXECUTE format('SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL AND left_at IS NULL ORDER BY seat_number LIMIT 1', 'room_' || p_game || '_players')
    INTO v_first USING p_session_id;

  IF p_game = 'ludo' THEN
    v_variant := CASE WHEN lower(COALESCE(v_session->>'game_variant', 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
    v_p1_init := CASE WHEN v_variant = 'flash' THEN 0 ELSE -1 END;

    UPDATE public.room_ludo_players
    SET piece1 = v_p1_init,
        piece2 = -1,
        piece3 = -1,
        piece4 = -1,
        pieces_finished = 0,
        has_captured = false,
        captures_count = 0,
        team_key = CASE
          WHEN COALESCE((v_session->>'team_mode')::boolean, false) THEN
            CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END
          ELSE NULL
        END
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND left_at IS NULL;

    UPDATE public.room_ludo_sessions
    SET status = 'playing',
        started_at = clock_timestamp(),
        turn_started_at = clock_timestamp(),
        current_turn_user_id = v_first,
        last_roll = 0,
        display_roll = 0,
        display_roll_user_id = NULL,
        consecutive_sixes = 0,
        extra_turns = 0,
        last_move = NULL
    WHERE id = p_session_id
    RETURNING to_jsonb(room_ludo_sessions.*) INTO v_session;
  ELSE
    UPDATE public.room_race_sessions
    SET status = 'playing',
        started_at = clock_timestamp(),
        turn_started_at = clock_timestamp(),
        current_turn_user_id = v_first
    WHERE id = p_session_id
    RETURNING to_jsonb(room_race_sessions.*) INTO v_session;
  END IF;

  RETURN v_session;
END;
$fn$;

REVOKE ALL ON FUNCTION public.start_board_game_session(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_board_game_session(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_board_game_teams(p_game text, p_session_id uuid, p_assignments jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $fn$
DECLARE
  v_actor uuid := auth.uid();
  v_session jsonb;
  v_count integer;
  v_match integer;
  v_item jsonb;
BEGIN
  IF p_game IS NULL OR p_game NOT IN ('ludo', 'race') THEN
    RAISE EXCEPTION 'invalid_game';
  END IF;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE', 'room_' || p_game || '_sessions')
    INTO v_session USING p_session_id;

  IF v_session IS NULL OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.can_manage_live_room((v_session->>'room_id')::uuid, v_actor), false)
     AND (v_session->>'created_by')::uuid IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_session->>'status' <> 'waiting' OR NOT COALESCE((v_session->>'team_mode')::boolean, false) THEN
    RAISE EXCEPTION 'teams_cannot_change_now';
  END IF;

  IF p_assignments IS NULL OR jsonb_typeof(p_assignments) <> 'array' THEN
    RAISE EXCEPTION 'invalid_team_assignments';
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL', 'room_' || p_game || '_players')
    INTO v_count USING p_session_id;

  IF jsonb_array_length(p_assignments) <> v_count
     OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_assignments) x) <> v_count THEN
    RAISE EXCEPTION 'team_roster_changed';
  END IF;

  IF p_game = 'ludo' AND (
    (SELECT count(DISTINCT (x->>'seat')::int) FROM jsonb_array_elements(p_assignments) x) <> v_count
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'seat' IS NULL OR (x->>'seat')::int NOT BETWEEN 1 AND 4)
  ) THEN
    RAISE EXCEPTION 'invalid_seats';
  END IF;

  IF p_game = 'race' AND (
    EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'team' IS NOT NULL AND x->>'team' NOT IN ('A', 'B'))
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'team' IS NOT NULL GROUP BY x->>'team' HAVING count(*) > 2)
  ) THEN
    RAISE EXCEPTION 'invalid_teams';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE id=$1 AND session_id=$2 AND refunded_at IS NULL', 'room_' || p_game || '_players')
      INTO v_match USING (v_item->>'id')::uuid, p_session_id;
    IF v_match <> 1 THEN
      RAISE EXCEPTION 'team_roster_changed';
    END IF;
  END LOOP;

  IF p_game = 'ludo' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
      UPDATE public.room_ludo_players
      SET seat_number = 100 + (v_item->>'seat')::int
      WHERE id = (v_item->>'id')::uuid AND refunded_at IS NULL;
    END LOOP;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
    IF p_game = 'ludo' THEN
      UPDATE public.room_ludo_players
      SET seat_number = (v_item->>'seat')::int,
          color = famo_private.ludo_seat_color((v_item->>'seat')::int, 4),
          team_key = CASE WHEN (v_item->>'seat')::int IN (1, 3) THEN 'A' ELSE 'B' END
      WHERE id = (v_item->>'id')::uuid AND refunded_at IS NULL;
    ELSE
      UPDATE public.room_race_players
      SET team_key = v_item->>'team'
      WHERE id = (v_item->>'id')::uuid AND refunded_at IS NULL;
    END IF;
  END LOOP;
END;
$fn$;

REVOKE ALL ON FUNCTION public.set_board_game_teams(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_board_game_teams(text, uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.join_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_wallet_coins integer;
  v_player_count integer;
  v_seat_number integer;
  v_color text;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game already started');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND user_id = p_user_id
      AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already joined');
  END IF;

  SELECT COUNT(*) INTO v_player_count
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL;

  IF v_player_count >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  SELECT s_num INTO v_seat_number
  FROM generate_series(1, v_session.max_players) s_num
  WHERE NOT EXISTS (
    SELECT 1 FROM public.room_ludo_players p
    WHERE p.session_id = p_session_id
      AND p.refunded_at IS NULL
      AND p.seat_number = s_num
  )
  ORDER BY s_num ASC
  LIMIT 1;

  IF v_seat_number IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  IF COALESCE(v_session.entry_cost, 0) > 0 THEN
    SELECT coins INTO v_wallet_coins
    FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;

    IF v_wallet_coins IS NULL OR v_wallet_coins < v_session.entry_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_session.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = p_user_id;
  END IF;

  v_color := famo_private.ludo_seat_color(v_seat_number, v_session.max_players);

  INSERT INTO public.room_ludo_players (
    session_id, user_id, seat_number, color, team_key,
    piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
  )
  VALUES (
    p_session_id,
    p_user_id,
    v_seat_number,
    v_color,
    CASE WHEN COALESCE(v_session.team_mode, false) THEN
      CASE WHEN v_seat_number IN (1, 3) THEN 'A' ELSE 'B' END
    ELSE NULL END,
    -1, -1, -1, -1, 0, false, 0
  );

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat_number,
    'color', v_color
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.join_ludo_session(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.finish_ludo_team_game(p_session_id uuid, p_winning_team text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_total_players integer := 0;
  v_total_coins integer := 0;
  v_total_prize integer := 0;
  v_winning_player_count integer := 0;
  v_each_winner_coins integer := 0;
  v_winner_id uuid := NULL;
  v_winner_ids jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id
    AND status = 'playing'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not active or already finished');
  END IF;

  IF COALESCE(v_session.team_mode, false) IS DISTINCT FROM true OR v_session.max_players <> 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is not in team mode');
  END IF;

  IF p_winning_team NOT IN ('A', 'B') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid winning team');
  END IF;

  SELECT COUNT(*) INTO v_total_players
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL;

  SELECT COUNT(*) INTO v_winning_player_count
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team;

  IF v_winning_player_count <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No active players found in winning team');
  END IF;

  v_total_coins := COALESCE(v_session.entry_cost, 0) * v_total_players;
  v_total_prize := CASE
    WHEN COALESCE(v_session.is_staff_practice, false) OR v_total_coins <= 0 THEN 0
    ELSE floor((v_total_coins::numeric * (100 - COALESCE(v_session.platform_fee_percent, 10))) / 100)::integer
  END;
  v_each_winner_coins := floor(v_total_prize::numeric / v_winning_player_count)::integer;

  SELECT user_id INTO v_winner_id
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team
  ORDER BY seat_number ASC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(user_id::text ORDER BY seat_number ASC), '[]'::jsonb) INTO v_winner_ids
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team;

  IF v_each_winner_coins > 0 THEN
    UPDATE public.wallets
    SET coins = coins + v_each_winner_coins,
        updated_at = clock_timestamp()
    WHERE user_id IN (
      SELECT user_id
      FROM public.room_ludo_players
      WHERE session_id = p_session_id
        AND refunded_at IS NULL
        AND left_at IS NULL
        AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team
    );
  END IF;

  UPDATE public.room_ludo_sessions
  SET status = 'finished',
      winner_team = p_winning_team,
      winner_id = v_winner_id,
      winner_coins = v_each_winner_coins,
      finished_at = COALESCE(finished_at, clock_timestamp()),
      current_turn_user_id = NULL,
      last_roll = 0,
      extra_turns = 0
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'game_ended', true,
    'winner', true,
    'winner_team', p_winning_team,
    'winner_id', v_winner_id::text,
    'winner_ids', v_winner_ids,
    'total_prize', v_total_prize,
    'per_player_prize', v_each_winner_coins,
    'winner_coins', v_each_winner_coins
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.finish_ludo_team_game(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.leave_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND user_id = p_user_id
      AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not in session');
  END IF;

  IF v_session.status = 'waiting' THEN
    IF COALESCE(v_session.entry_cost, 0) > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_session.entry_cost,
          updated_at = clock_timestamp()
      WHERE user_id = p_user_id;
    END IF;

    UPDATE public.room_ludo_players
    SET refunded_at = clock_timestamp()
    WHERE session_id = p_session_id
      AND user_id = p_user_id
      AND refunded_at IS NULL;

    RETURN jsonb_build_object('success', true, 'mode', 'refund');
  END IF;

  IF v_session.status = 'playing' THEN
    RETURN famo_private.resign_ludo_game(p_session_id, p_user_id);
  END IF;

  RETURN jsonb_build_object('success', false, 'error', 'Cannot leave now');
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.leave_ludo_session(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.cancel_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_player record;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status NOT IN ('waiting', 'playing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot cancel');
  END IF;

  IF v_session.status = 'waiting' THEN
    FOR v_player IN
      SELECT id, user_id
      FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL
      ORDER BY user_id
    LOOP
      IF COALESCE(v_session.entry_cost, 0) > 0 THEN
        UPDATE public.wallets
        SET coins = coins + v_session.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_player.user_id;
      END IF;

      UPDATE public.room_ludo_players
      SET refunded_at = clock_timestamp()
      WHERE id = v_player.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_ludo_sessions
    SET status = 'cancelled',
        cancelled_at = clock_timestamp()
    WHERE id = p_session_id;

    RETURN jsonb_build_object('success', true, 'mode', 'refund_all');
  END IF;

  -- Playing session cancelled by a player counts as resign/forfeit
  RETURN famo_private.resign_ludo_game(p_session_id, p_user_id);
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.cancel_ludo_session(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.resign_ludo_game(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_player public.room_ludo_players%rowtype;
  v_active_count integer := 0;
  v_winner_id uuid := NULL;
  v_next_turn_user_id uuid := NULL;
  v_total_players integer := 0;
  v_total_prize integer := 0;
  v_team_a_count integer := 0;
  v_team_b_count integer := 0;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id AND status = 'playing'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not active');
  END IF;

  SELECT * INTO v_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND user_id = p_user_id
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  UPDATE public.room_ludo_players
  SET left_at = COALESCE(left_at, clock_timestamp())
  WHERE id = v_player.id;

  IF COALESCE(v_session.team_mode, false) = true AND v_session.max_players = 4 THEN
    SELECT COUNT(*) INTO v_team_a_count
    FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND left_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = 'A';

    SELECT COUNT(*) INTO v_team_b_count
    FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND left_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = 'B';

    IF v_team_a_count = 0 AND v_team_b_count > 0 THEN
      RETURN famo_private.finish_ludo_team_game(p_session_id, 'B');
    END IF;
    IF v_team_b_count = 0 AND v_team_a_count > 0 THEN
      RETURN famo_private.finish_ludo_team_game(p_session_id, 'A');
    END IF;
    IF v_team_a_count = 0 AND v_team_b_count = 0 THEN
      UPDATE public.room_ludo_sessions
      SET status = 'finished', current_turn_user_id = NULL, finished_at = clock_timestamp(), last_roll = 0, extra_turns = 0
      WHERE id = p_session_id;
      RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', NULL, 'winner_coins', 0);
    END IF;
  ELSE
    SELECT COUNT(*) INTO v_active_count
    FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL;

    IF v_active_count = 1 THEN
      SELECT user_id INTO v_winner_id
      FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
      ORDER BY seat_number ASC
      LIMIT 1;

      SELECT COUNT(*) INTO v_total_players
      FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL;

      IF COALESCE(v_session.entry_cost, 0) > 0 AND NOT COALESCE(v_session.is_staff_practice, false) THEN
        v_total_prize := floor(((v_session.entry_cost * v_total_players)::numeric * (100 - COALESCE(v_session.platform_fee_percent, 10))) / 100)::integer;
        IF v_total_prize > 0 THEN
          UPDATE public.wallets
          SET coins = coins + v_total_prize,
              updated_at = clock_timestamp()
          WHERE user_id = v_winner_id;
        END IF;
      END IF;

      UPDATE public.room_ludo_sessions
      SET status = 'finished',
          winner_id = v_winner_id,
          winner_coins = v_total_prize,
          current_turn_user_id = NULL,
          finished_at = clock_timestamp(),
          last_roll = 0,
          extra_turns = 0
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'resigned', true, 'game_ended', true,
        'winner_id', v_winner_id::text, 'winner_coins', v_total_prize
      );
    END IF;

    IF v_active_count = 0 THEN
      UPDATE public.room_ludo_sessions
      SET status = 'finished', current_turn_user_id = NULL, finished_at = clock_timestamp(), last_roll = 0, extra_turns = 0
      WHERE id = p_session_id;
      RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', NULL, 'winner_coins', 0);
    END IF;
  END IF;

  IF v_session.current_turn_user_id = p_user_id THEN
    v_next_turn_user_id := public._ludo_next_player_clockwise(
      p_session_id, v_player.seat_number,
      COALESCE(v_session.max_players, 4),
      COALESCE(v_session.team_mode, false)
    );
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_turn_user_id,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        consecutive_sixes = 0,
        extra_turns = 0,
        display_roll = 0,
        display_roll_user_id = NULL
    WHERE id = p_session_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', false);
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.resign_ludo_game(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Helper: resolve effective controlled player (2v2 teammate help) for room Ludo
CREATE OR REPLACE FUNCTION famo_private.ludo_resolve_room_control_player(
  p_session public.room_ludo_sessions,
  p_turn_player public.room_ludo_players
)
RETURNS public.room_ludo_players
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_variant text := CASE WHEN lower(COALESCE(p_session.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_personal_target integer := CASE WHEN v_variant = 'flash' THEN 2 ELSE 4 END;
  v_team text;
  v_teammate public.room_ludo_players%rowtype;
BEGIN
  IF COALESCE(p_session.team_mode, false) AND COALESCE(p_turn_player.pieces_finished, 0) >= v_personal_target THEN
    v_team := COALESCE(NULLIF(p_turn_player.team_key, ''), CASE WHEN p_turn_player.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);
    SELECT * INTO v_teammate
    FROM public.room_ludo_players lp
    WHERE lp.session_id = p_session.id
      AND lp.refunded_at IS NULL
      AND lp.user_id <> p_turn_player.user_id
      AND COALESCE(NULLIF(lp.team_key, ''), CASE WHEN lp.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_team
      AND COALESCE(lp.pieces_finished, 0) < v_personal_target
    ORDER BY (lp.left_at IS NULL) DESC, lp.seat_number ASC
    LIMIT 1;

    IF FOUND THEN
      RETURN v_teammate;
    END IF;
  END IF;

  RETURN p_turn_player;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_resolve_room_control_player(public.room_ludo_sessions, public.room_ludo_players) FROM PUBLIC, anon, authenticated;

-- Helper: smart auto-piece selector for room Ludo timeout auto-advance
CREATE OR REPLACE FUNCTION famo_private.ludo_pick_auto_piece_room(
  p_session_id uuid,
  p_turn_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_turn_player public.room_ludo_players%rowtype;
  v_ctrl public.room_ludo_players%rowtype;
  v_variant text;
  v_roll integer;
  v_max_players integer;
  v_seat_to_color integer[];
  v_start_positions integer[] := ARRAY[39, 26, 13, 0];
  v_safe_squares integer[] := ARRAY[0, 8, 13, 21, 26, 34, 39, 47];
  v_ctrl_team text;
  v_ctrl_color_idx integer;
  v_piece_num integer;
  v_pos integer;
  v_new_pos integer;
  v_abs_pos integer;
  v_can_bump boolean;
  v_score integer;
  v_best_piece integer := NULL;
  v_best_score integer := -999999;
  v_opp record;
  v_opp_color_idx integer;
  v_opp_stack integer;
BEGIN
  SELECT * INTO v_session FROM public.room_ludo_sessions WHERE id = p_session_id;
  IF NOT FOUND OR v_session.status <> 'playing' THEN RETURN NULL; END IF;

  v_roll := COALESCE(v_session.last_roll, 0);
  IF v_roll NOT BETWEEN 1 AND 6 THEN RETURN NULL; END IF;

  SELECT * INTO v_turn_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_turn_user_id AND refunded_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_ctrl := famo_private.ludo_resolve_room_control_player(v_session, v_turn_player);
  v_variant := CASE WHEN lower(COALESCE(v_session.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_max_players := COALESCE(v_session.max_players, 4);
  IF v_max_players = 2 THEN v_seat_to_color := ARRAY[0, 2, -1, -1];
  ELSIF v_max_players = 3 THEN v_seat_to_color := ARRAY[0, 1, 2, -1];
  ELSE v_seat_to_color := ARRAY[0, 1, 2, 3];
  END IF;
  v_ctrl_color_idx := v_seat_to_color[LEAST(GREATEST(v_ctrl.seat_number, 1), 4)];
  v_ctrl_team := COALESCE(NULLIF(v_ctrl.team_key, ''), CASE WHEN v_ctrl.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);

  FOR v_piece_num IN 1..4 LOOP
    v_pos := CASE v_piece_num
      WHEN 1 THEN COALESCE(v_ctrl.piece1, -1)
      WHEN 2 THEN COALESCE(v_ctrl.piece2, -1)
      WHEN 3 THEN COALESCE(v_ctrl.piece3, -1)
      ELSE COALESCE(v_ctrl.piece4, -1)
    END;
    v_new_pos := famo_private.ludo_compute_next_pos(v_pos, v_roll, v_variant, COALESCE(v_ctrl.has_captured, false));
    IF v_new_pos IS NULL THEN CONTINUE; END IF;

    v_can_bump := false;
    IF v_new_pos BETWEEN 0 AND 51 AND v_ctrl_color_idx >= 0 THEN
      v_abs_pos := mod(v_new_pos + v_start_positions[v_ctrl_color_idx + 1], 52);
      IF NOT (v_abs_pos = ANY(v_safe_squares)) THEN
        FOR v_opp IN
          SELECT * FROM public.room_ludo_players
          WHERE session_id = p_session_id
            AND user_id <> v_ctrl.user_id
            AND refunded_at IS NULL
            AND (COALESCE(v_session.team_mode, false) = true OR left_at IS NULL)
            AND (
              NOT COALESCE(v_session.team_mode, false)
              OR COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) <> v_ctrl_team
            )
        LOOP
          v_opp_color_idx := v_seat_to_color[LEAST(GREATEST(v_opp.seat_number, 1), 4)];
          IF v_opp_color_idx < 0 THEN CONTINUE; END IF;
          SELECT COUNT(*) INTO v_opp_stack
          FROM unnest(ARRAY[v_opp.piece1, v_opp.piece2, v_opp.piece3, v_opp.piece4]) op
          WHERE op BETWEEN 0 AND 51
            AND mod(op + v_start_positions[v_opp_color_idx + 1], 52) = v_abs_pos;
          IF v_opp_stack = 1 THEN
            v_can_bump := true;
            EXIT;
          END IF;
        END LOOP;
      END IF;
    END IF;

    v_score := 0;
    IF v_new_pos = 57 THEN v_score := v_score + 10000; END IF;
    IF v_can_bump THEN v_score := v_score + CASE WHEN v_variant = 'flash' AND NOT COALESCE(v_ctrl.has_captured, false) THEN 9000 ELSE 5000 END; END IF;
    IF v_pos = -1 AND v_new_pos = 0 THEN v_score := v_score + 2000; END IF;
    IF v_new_pos BETWEEN 52 AND 56 THEN v_score := v_score + 1500 + v_new_pos; END IF;
    IF v_new_pos BETWEEN 0 AND 51 AND v_ctrl_color_idx >= 0
       AND mod(v_new_pos + v_start_positions[v_ctrl_color_idx + 1], 52) = ANY(v_safe_squares) THEN
      v_score := v_score + 500;
    END IF;
    v_score := v_score + GREATEST(v_pos, 0) * 5 - v_piece_num;

    IF v_score > v_best_score THEN
      v_best_score := v_score;
      v_best_piece := v_piece_num;
    END IF;
  END LOOP;

  RETURN v_best_piece;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_pick_auto_piece_room(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Upgrade famo_private.get_ludo_roll with Classic/Flash, Capture-Gate, 2v2 Teammate-Help & last_move
DROP FUNCTION IF EXISTS famo_private.get_ludo_roll(uuid, uuid);
DROP FUNCTION IF EXISTS famo_private.get_ludo_roll(uuid, uuid, boolean, uuid);

CREATE FUNCTION famo_private.get_ludo_roll(
  p_session_id uuid,
  p_user_id uuid,
  p_timeout_auto boolean DEFAULT false,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_turn_player public.room_ludo_players%rowtype;
  v_ctrl public.room_ludo_players%rowtype;
  v_variant text;
  v_roll integer;
  v_consecutive_sixes integer;
  v_next_player_id uuid;
  v_movable integer[];
  v_seq integer;
  v_last_move jsonb;
  v_actor_uid uuid;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND OR v_session.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not active');
  END IF;

  IF v_session.current_turn_user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not your turn');
  END IF;

  SELECT * INTO v_turn_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND user_id = p_user_id
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  IF NOT COALESCE(v_session.team_mode, false) AND v_turn_player.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player resigned');
  END IF;

  v_variant := CASE WHEN lower(COALESCE(v_session.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_ctrl := famo_private.ludo_resolve_room_control_player(v_session, v_turn_player);
  v_actor_uid := CASE WHEN COALESCE(p_timeout_auto, false) THEN p_user_id ELSE COALESCE(p_actor_id, p_user_id) END;
  v_seq := COALESCE((v_session.last_move->>'seq')::integer, 0) + 1;

  v_roll := floor(random() * 6 + 1)::integer;
  v_consecutive_sixes := COALESCE(v_session.consecutive_sixes, 0);

  IF v_roll = 6 THEN
    v_consecutive_sixes := v_consecutive_sixes + 1;
  ELSE
    v_consecutive_sixes := 0;
  END IF;

  v_movable := famo_private.ludo_movable_pieces(
    COALESCE(v_ctrl.piece1, -1),
    COALESCE(v_ctrl.piece2, -1),
    COALESCE(v_ctrl.piece3, -1),
    COALESCE(v_ctrl.piece4, -1),
    v_roll,
    v_variant,
    COALESCE(v_ctrl.has_captured, false)
  );

  v_next_player_id := public._ludo_next_player_clockwise(
    p_session_id,
    v_turn_player.seat_number,
    COALESCE(v_session.max_players, 4),
    COALESCE(v_session.team_mode, false)
  );

  -- 3 consecutive sixes forfeits turn
  IF v_roll = 6 AND v_consecutive_sixes >= 3 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'triple_six',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', NULL,
      'roll', v_roll,
      'from_pos', NULL,
      'new_pos', NULL,
      'bumped', false,
      'bumped_details', '[]'::jsonb,
      'lane_unlocked', false,
      'piece_finished', false,
      'extra_turn', false,
      'triple_six', true,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        consecutive_sixes = 0,
        last_roll = 0,
        extra_turns = 0,
        display_roll = v_roll,
        display_roll_user_id = p_user_id,
        last_move = v_last_move
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'triple_six', true,
      'extra_turn', false,
      'all_in_home', false,
      'turn_passed', true,
      'movable_pieces', '[]'::jsonb,
      'controlled_user_id', v_ctrl.user_id,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move
    );
  END IF;

  -- No legal piece to move
  IF COALESCE(array_length(v_movable, 1), 0) = 0 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'pass',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', NULL,
      'roll', v_roll,
      'from_pos', NULL,
      'new_pos', NULL,
      'bumped', false,
      'bumped_details', '[]'::jsonb,
      'lane_unlocked', false,
      'piece_finished', false,
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        consecutive_sixes = 0,
        last_roll = 0,
        extra_turns = 0,
        display_roll = v_roll,
        display_roll_user_id = p_user_id,
        last_move = v_last_move
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'triple_six', false,
      'extra_turn', false,
      'all_in_home', true,
      'turn_passed', true,
      'movable_pieces', '[]'::jsonb,
      'controlled_user_id', v_ctrl.user_id,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move
    );
  END IF;

  v_last_move := jsonb_build_object(
    'seq', v_seq,
    'action', 'roll',
    'actor_user_id', v_actor_uid,
    'piece_owner_id', v_ctrl.user_id,
    'piece_number', NULL,
    'roll', v_roll,
    'from_pos', NULL,
    'new_pos', NULL,
    'bumped', false,
    'bumped_details', '[]'::jsonb,
    'lane_unlocked', false,
    'piece_finished', false,
    'extra_turn', (v_roll = 6),
    'triple_six', false,
    'turn_passed', false,
    'auto_played', COALESCE(p_timeout_auto, false),
    'ts', clock_timestamp()
  );

  UPDATE public.room_ludo_sessions
  SET consecutive_sixes = v_consecutive_sixes,
      last_roll = v_roll,
      display_roll = v_roll,
      display_roll_user_id = p_user_id,
      turn_started_at = clock_timestamp(),
      last_move = v_last_move
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'roll', v_roll,
    'triple_six', false,
    'extra_turn', (v_roll = 6),
    'all_in_home', false,
    'turn_passed', false,
    'movable_pieces', to_jsonb(v_movable),
    'controlled_user_id', v_ctrl.user_id,
    'auto_played', COALESCE(p_timeout_auto, false),
    'last_move', v_last_move
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.get_ludo_roll(uuid, uuid, boolean, uuid) FROM PUBLIC, anon, authenticated;

-- Upgrade famo_private.move_ludo_piece with Classic/Flash, Capture-Gate, 2v2 Teammate-Help, Shared Win & last_move
DROP FUNCTION IF EXISTS famo_private.move_ludo_piece(uuid, uuid, integer);
DROP FUNCTION IF EXISTS famo_private.move_ludo_piece(uuid, uuid, integer, boolean, uuid);

CREATE FUNCTION famo_private.move_ludo_piece(
  p_session_id uuid,
  p_user_id uuid,
  p_piece_number integer,
  p_timeout_auto boolean DEFAULT false,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_turn_player public.room_ludo_players%rowtype;
  v_ctrl public.room_ludo_players%rowtype;
  v_variant text;
  v_personal_target integer;
  v_team_target integer;
  v_roll integer;
  v_piece_pos integer;
  v_new_pos integer;
  v_next_player_id uuid;
  v_total_players integer;
  v_total_coins integer;
  v_winner_coins integer;
  v_pieces_finished integer;
  v_team_finished integer;
  v_ctrl_team text;
  v_bumped_player record;
  v_safe_squares integer[] := ARRAY[0, 8, 13, 21, 26, 34, 39, 47];
  v_bumped boolean := false;
  v_bumps_count integer := 0;
  v_bumped_details jsonb := '[]'::jsonb;
  v_prev_has_captured boolean;
  v_lane_unlocked boolean := false;
  v_player_color_idx integer;
  v_player_abs_track_pos integer;
  v_other_color_idx integer;
  v_start_positions integer[] := ARRAY[39, 26, 13, 0];
  v_max_players integer;
  v_seat_to_color integer[];
  v_extra_turn_count integer := 0;
  v_opp_stack integer;
  v_seq integer;
  v_last_move jsonb;
  v_actor_uid uuid;
  v_team_win_res jsonb;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND OR v_session.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not active');
  END IF;

  IF v_session.current_turn_user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not your turn');
  END IF;

  v_variant := CASE WHEN lower(COALESCE(v_session.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_personal_target := CASE WHEN v_variant = 'flash' THEN 2 ELSE 4 END;
  v_team_target := CASE WHEN v_variant = 'flash' THEN 4 ELSE 8 END;

  v_max_players := COALESCE(v_session.max_players, 4);
  IF v_max_players = 2 THEN v_seat_to_color := ARRAY[0, 2, -1, -1];
  ELSIF v_max_players = 3 THEN v_seat_to_color := ARRAY[0, 1, 2, -1];
  ELSE v_seat_to_color := ARRAY[0, 1, 2, 3];
  END IF;

  SELECT * INTO v_turn_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  IF NOT COALESCE(v_session.team_mode, false) AND v_turn_player.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player resigned');
  END IF;

  v_roll := COALESCE(v_session.last_roll, 0);
  IF v_roll NOT BETWEEN 1 AND 6 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Roll first');
  END IF;

  IF p_piece_number IS NULL OR p_piece_number NOT BETWEEN 1 AND 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid piece');
  END IF;

  -- Resolve controlled player (2v2 teammate help when turn player finished their personal quota)
  v_ctrl := famo_private.ludo_resolve_room_control_player(v_session, v_turn_player);
  v_ctrl_team := COALESCE(NULLIF(v_ctrl.team_key, ''), CASE WHEN v_ctrl.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);
  v_prev_has_captured := COALESCE(v_ctrl.has_captured, false);
  v_actor_uid := CASE WHEN COALESCE(p_timeout_auto, false) THEN p_user_id ELSE COALESCE(p_actor_id, p_user_id) END;
  v_seq := COALESCE((v_session.last_move->>'seq')::integer, 0) + 1;

  v_piece_pos := CASE p_piece_number
    WHEN 1 THEN COALESCE(v_ctrl.piece1, -1)
    WHEN 2 THEN COALESCE(v_ctrl.piece2, -1)
    WHEN 3 THEN COALESCE(v_ctrl.piece3, -1)
    WHEN 4 THEN COALESCE(v_ctrl.piece4, -1)
    ELSE -999
  END;

  IF v_piece_pos = 57 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already finished');
  END IF;
  IF v_piece_pos = -2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Piece retired');
  END IF;
  IF v_piece_pos = -1 AND v_roll <> 6 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Need 6');
  END IF;

  v_new_pos := famo_private.ludo_compute_next_pos(v_piece_pos, v_roll, v_variant, v_prev_has_captured);
  IF v_new_pos IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Overshoot');
  END IF;

  -- Apply piece move on controlled player
  EXECUTE format('UPDATE public.room_ludo_players SET piece%s = $1, last_roll = $2 WHERE id = $3', p_piece_number)
    USING v_new_pos, v_roll, v_ctrl.id;

  IF v_turn_player.id <> v_ctrl.id THEN
    UPDATE public.room_ludo_players SET last_roll = v_roll WHERE id = v_turn_player.id;
  END IF;

  SELECT
    (CASE WHEN piece1 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece2 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece3 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece4 = 57 THEN 1 ELSE 0 END)
  INTO v_pieces_finished
  FROM public.room_ludo_players
  WHERE id = v_ctrl.id;

  -- In Flash mode, once a player finishes their personal quota (2), retire remaining unfinished pieces (-2)
  IF v_variant = 'flash' AND v_pieces_finished >= v_personal_target THEN
    UPDATE public.room_ludo_players
    SET pieces_finished = v_pieces_finished,
        piece1 = CASE WHEN piece1 = 57 THEN 57 ELSE -2 END,
        piece2 = CASE WHEN piece2 = 57 THEN 57 ELSE -2 END,
        piece3 = CASE WHEN piece3 = 57 THEN 57 ELSE -2 END,
        piece4 = CASE WHEN piece4 = 57 THEN 57 ELSE -2 END
    WHERE id = v_ctrl.id;
  ELSE
    UPDATE public.room_ludo_players
    SET pieces_finished = v_pieces_finished
    WHERE id = v_ctrl.id;
  END IF;

  -- Bump detection across entire 52-cell outer track (0..51)
  v_player_color_idx := v_seat_to_color[LEAST(GREATEST(v_ctrl.seat_number, 1), 4)];
  IF v_new_pos BETWEEN 0 AND 51 AND v_player_color_idx >= 0 THEN
    v_player_abs_track_pos := mod(v_new_pos + v_start_positions[v_player_color_idx + 1], 52);

    IF NOT (v_player_abs_track_pos = ANY(v_safe_squares)) THEN
      FOR v_bumped_player IN
        SELECT * FROM public.room_ludo_players
        WHERE session_id = p_session_id
          AND user_id <> v_ctrl.user_id
          AND refunded_at IS NULL
          AND (COALESCE(v_session.team_mode, false) = true OR left_at IS NULL)
          AND (
            NOT COALESCE(v_session.team_mode, false)
            OR COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) <> v_ctrl_team
          )
        ORDER BY seat_number ASC
      LOOP
        v_other_color_idx := v_seat_to_color[LEAST(GREATEST(v_bumped_player.seat_number, 1), 4)];
        IF v_other_color_idx < 0 THEN CONTINUE; END IF;

        SELECT COUNT(*) INTO v_opp_stack
        FROM unnest(ARRAY[
          CASE WHEN v_bumped_player.piece1 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece2 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece3 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece4 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END
        ]) AS val WHERE val IS NOT NULL;

        -- Opponent stack of 2+ is safe
        IF v_opp_stack >= 2 THEN CONTINUE; END IF;

        IF v_bumped_player.piece1 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece1 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 1, 'from_pos', v_bumped_player.piece1
          ));
        END IF;
        IF v_bumped_player.piece2 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece2 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 2, 'from_pos', v_bumped_player.piece2
          ));
        END IF;
        IF v_bumped_player.piece3 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece3 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 3, 'from_pos', v_bumped_player.piece3
          ));
        END IF;
        IF v_bumped_player.piece4 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece4 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 4, 'from_pos', v_bumped_player.piece4
          ));
        END IF;
      END LOOP;
    END IF;
  END IF;

  IF v_bumped THEN
    UPDATE public.room_ludo_players
    SET has_captured = true,
        captures_count = COALESCE(captures_count, 0) + v_bumps_count
    WHERE id = v_ctrl.id;

    IF v_variant = 'flash' AND NOT v_prev_has_captured THEN
      v_lane_unlocked := true;
    END IF;
  END IF;

  -- Win check: Team 2v2 vs Solo
  IF COALESCE(v_session.team_mode, false) = true AND v_max_players = 4 THEN
    SELECT COALESCE(SUM(LEAST(COALESCE(pieces_finished, 0), v_personal_target)), 0)
    INTO v_team_finished
    FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_ctrl_team;

    IF v_team_finished >= v_team_target THEN
      v_last_move := jsonb_build_object(
        'seq', v_seq,
        'action', 'move',
        'actor_user_id', v_actor_uid,
        'piece_owner_id', v_ctrl.user_id,
        'piece_number', p_piece_number,
        'roll', v_roll,
        'from_pos', v_piece_pos,
        'new_pos', v_new_pos,
        'bumped', v_bumped,
        'bumped_details', v_bumped_details,
        'lane_unlocked', v_lane_unlocked,
        'piece_finished', (v_new_pos = 57),
        'extra_turn', false,
        'triple_six', false,
        'turn_passed', false,
        'auto_played', COALESCE(p_timeout_auto, false),
        'ts', clock_timestamp()
      );

      UPDATE public.room_ludo_sessions SET last_move = v_last_move WHERE id = p_session_id;
      v_team_win_res := famo_private.finish_ludo_team_game(p_session_id, v_ctrl_team);
      RETURN v_team_win_res || jsonb_build_object(
        'roll', v_roll,
        'from_pos', v_piece_pos,
        'new_pos', v_new_pos,
        'piece_number', p_piece_number,
        'piece_owner_id', v_ctrl.user_id,
        'bumped', v_bumped,
        'bumped_details', v_bumped_details,
        'lane_unlocked', v_lane_unlocked,
        'piece_finished', (v_new_pos = 57),
        'auto_played', COALESCE(p_timeout_auto, false),
        'last_move', v_last_move
      );
    END IF;
  ELSIF v_pieces_finished >= v_personal_target THEN
    SELECT COUNT(*) INTO v_total_players
    FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL;

    v_total_coins := COALESCE(v_session.entry_cost, 0) * v_total_players;
    v_winner_coins := CASE
      WHEN COALESCE(v_session.is_staff_practice, false) OR v_total_coins <= 0 THEN 0
      ELSE floor((v_total_coins::numeric * (100 - COALESCE(v_session.platform_fee_percent, 10))) / 100)::integer
    END;

    IF v_winner_coins > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_winner_coins,
          updated_at = clock_timestamp()
      WHERE user_id = v_ctrl.user_id;
    END IF;

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', p_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.room_ludo_sessions
    SET status = 'finished',
        winner_id = v_ctrl.user_id,
        winner_coins = v_winner_coins,
        finished_at = clock_timestamp(),
        current_turn_user_id = NULL,
        last_roll = 0,
        extra_turns = 0,
        last_move = v_last_move
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', p_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'winner', true,
      'winner_id', v_ctrl.user_id::text,
      'winner_coins', v_winner_coins,
      'extra_turn', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move
    );
  END IF;

  -- Extra turn calculation (6, piece reached 57, capture)
  IF v_roll = 6 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  IF v_new_pos = 57 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  IF v_bumped THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  v_extra_turn_count := v_extra_turn_count + COALESCE(v_session.extra_turns, 0);

  IF v_extra_turn_count > 0 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', p_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', true,
      'triple_six', false,
      'turn_passed', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = p_user_id,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        extra_turns = v_extra_turn_count - 1,
        last_move = v_last_move
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', p_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'winner', false,
      'extra_turn', true,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turns_remaining', v_extra_turn_count - 1,
      'next_turn_user_id', p_user_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move
    );
  ELSE
    v_next_player_id := public._ludo_next_player_clockwise(
      p_session_id,
      v_turn_player.seat_number,
      v_max_players,
      COALESCE(v_session.team_mode, false)
    );

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', p_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        consecutive_sixes = 0,
        extra_turns = 0,
        last_move = v_last_move
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', p_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'winner', false,
      'extra_turn', false,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turns_remaining', 0,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move
    );
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.move_ludo_piece(uuid, uuid, integer, boolean, uuid) FROM PUBLIC, anon, authenticated;

-- Upgrade famo_private.board_game_action to support p_timeout_auto while preserving all Phase A/3 security invariants
DROP FUNCTION IF EXISTS famo_private.board_game_action(text, text, uuid, uuid, integer, text);
DROP FUNCTION IF EXISTS famo_private.board_game_action(text, text, uuid, uuid, integer, text, boolean);
DROP FUNCTION IF EXISTS famo_private.board_game_action(text, text, uuid, uuid, integer, text, boolean, boolean);

CREATE FUNCTION famo_private.board_game_action(
  p_game text,
  p_action text,
  p_session uuid,
  p_user uuid,
  p_piece integer DEFAULT NULL,
  p_team text DEFAULT NULL,
  p_timeout_auto boolean DEFAULT false,
  p_skip_timer_check boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_session jsonb;
  v_player jsonb;
  v_result jsonb;
  v_users uuid[];
  v_user uuid;
  v_before jsonb := '{}';
  v_coins integer;
  v_manager boolean;
  v_peer_count integer;
  v_name text;
  v_target_team text;
  v_turn_ts timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_game IS NULL OR p_game NOT IN ('ludo', 'race')
     OR p_action IS NULL OR p_action NOT IN ('join', 'leave', 'cancel', 'resign', 'roll', 'move', 'finish_team') THEN
    RAISE EXCEPTION 'invalid_game_action';
  END IF;

  IF p_game = 'race' AND p_action IN ('move', 'finish_team') THEN
    RAISE EXCEPTION 'invalid_game_action';
  END IF;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE', 'room_' || p_game || '_sessions')
     INTO v_session USING p_session;

  IF v_session IS NULL THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  IF NOT COALESCE(public.room_voice_access((v_session->>'room_id')::uuid), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  v_manager := COALESCE(public.can_manage_live_room((v_session->>'room_id')::uuid, v_actor), false);

  EXECUTE format('SELECT to_jsonb(p) FROM public.%I p WHERE session_id=$1 AND user_id=$2 AND refunded_at IS NULL', 'room_' || p_game || '_players')
     INTO v_player USING p_session, p_user;

  IF p_action IN ('join', 'leave', 'cancel') AND p_user IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'cancel' AND NOT v_manager AND (v_session->>'created_by')::uuid IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_action IN ('resign', 'roll', 'move') THEN
    IF v_player IS NULL THEN
      RAISE EXCEPTION 'player_not_active';
    END IF;

    IF p_user IS DISTINCT FROM v_actor THEN
      IF p_action = 'resign' THEN
        IF EXISTS (
          SELECT 1
          FROM public.live_room_participants
          WHERE room_id = (v_session->>'room_id')::uuid
            AND user_id = p_user
            AND left_at IS NULL
            AND last_seen_at > clock_timestamp() - interval '45 seconds'
        ) THEN
          RAISE EXCEPTION 'player_still_connected' USING ERRCODE = '42501';
        END IF;
      ELSIF p_game = 'ludo' AND COALESCE(p_timeout_auto, false) AND p_action IN ('roll', 'move') THEN
        -- Allow any active session player or room manager to trigger auto-advance once 14s elapsed
        IF NOT v_manager AND NOT EXISTS (
          SELECT 1 FROM public.room_ludo_players lp
          WHERE lp.session_id = p_session
            AND lp.user_id = v_actor
            AND lp.refunded_at IS NULL
            AND lp.left_at IS NULL
        ) THEN
          RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
        END IF;
        IF NOT COALESCE(p_skip_timer_check, false) THEN
          v_turn_ts := COALESCE(
            NULLIF(v_session->>'turn_started_at', '')::timestamptz,
            NULLIF(v_session->>'started_at', '')::timestamptz,
            NULLIF(v_session->>'created_at', '')::timestamptz
          );
          IF v_turn_ts IS NOT NULL AND clock_timestamp() < v_turn_ts + interval '14 seconds' THEN
            RETURN jsonb_build_object('success', false, 'error', 'turn_timer_not_expired');
          END IF;
        END IF;
      ELSIF p_game <> 'ludo'
         OR NOT COALESCE((v_session->>'team_mode')::boolean, false)
         OR v_player->>'left_at' IS NULL THEN
        RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
      ELSE
        -- Require caller to be the active teammate on the same team (or room manager)
        v_target_team := COALESCE(
          NULLIF(v_player->>'team_key', ''),
          CASE WHEN (v_player->>'seat_number')::int IN (1, 3) THEN 'A' ELSE 'B' END
        );

        IF NOT EXISTS (
          SELECT 1
          FROM public.room_ludo_players lp
          WHERE lp.session_id = p_session
            AND lp.user_id = v_actor
            AND lp.refunded_at IS NULL
            AND lp.left_at IS NULL
            AND COALESCE(NULLIF(lp.team_key, ''), CASE WHEN lp.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_target_team
        ) AND NOT v_manager THEN
          RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;

  IF p_action = 'finish_team' THEN
    IF p_team IS NULL OR p_team NOT IN ('A', 'B') OR NOT COALESCE((v_session->>'team_mode')::boolean, false) THEN
      RAISE EXCEPTION 'invalid_team';
    END IF;
    SELECT count(*) INTO v_peer_count
    FROM public.room_ludo_players
    WHERE session_id = p_session
      AND refunded_at IS NULL
      AND left_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = (CASE WHEN p_team = 'A' THEN 'B' ELSE 'A' END);
    IF v_peer_count <> 0 THEN
      RAISE EXCEPTION 'opposing_team_still_active';
    END IF;
  END IF;

  IF v_session->>'status' NOT IN ('waiting', 'playing')
     OR EXISTS (SELECT 1 FROM famo_private.board_game_finality WHERE game = p_game AND session_id = p_session) THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_financially_final');
  END IF;

  IF (v_session->>'entry_cost')::integer < 0
     OR (v_session->>'platform_fee_percent')::integer NOT BETWEEN 0 AND 100 THEN
    RAISE EXCEPTION 'invalid_game_configuration';
  END IF;

  IF p_action IN ('roll', 'move') THEN
    IF v_session->>'status' <> 'playing' OR (v_session->>'current_turn_user_id')::uuid IS DISTINCT FROM p_user THEN
      RAISE EXCEPTION 'not_your_turn';
    END IF;
    IF v_player->>'left_at' IS NOT NULL AND (p_game <> 'ludo' OR NOT COALESCE((v_session->>'team_mode')::boolean, false)) THEN
      RAISE EXCEPTION 'player_resigned';
    END IF;
    IF p_game = 'ludo' AND p_action = 'roll' AND NOT COALESCE(p_timeout_auto, false) AND COALESCE((v_session->>'last_roll')::int, 0) > 0 THEN
      RETURN jsonb_build_object('success', true, 'replayed', true, 'roll', (v_session->>'last_roll')::int, 'turn_passed', false);
    END IF;
  END IF;

  IF p_action = 'cancel' AND p_game = 'ludo' AND v_session->>'status' = 'playing' AND v_player IS NULL THEN
    RAISE EXCEPTION 'forfeit_requires_player';
  END IF;

  -- Lock all involved wallets in deterministic user_id order
  EXECUTE format(
    'SELECT array_agg(DISTINCT user_id ORDER BY user_id) FROM (SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL UNION SELECT $2::uuid) q',
    'room_' || p_game || '_players'
  ) INTO v_users USING p_session, CASE WHEN p_action = 'join' THEN p_user END;

  FOREACH v_user IN ARRAY COALESCE(v_users, '{}'::uuid[]) LOOP
    IF v_user IS NULL THEN CONTINUE; END IF;
    SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'game_wallet_missing'; END IF;
    v_before := v_before || jsonb_build_object(v_user::text, v_coins);
  END LOOP;

  v_name := CASE p_action
    WHEN 'join' THEN 'join_' || p_game || '_session'
    WHEN 'leave' THEN 'leave_' || p_game || '_session'
    WHEN 'cancel' THEN 'cancel_' || p_game || '_session'
    WHEN 'resign' THEN 'resign_' || p_game || '_game'
    WHEN 'roll' THEN CASE WHEN p_game = 'ludo' THEN 'get_ludo_roll' ELSE 'roll_race_dice' END
    WHEN 'move' THEN 'move_ludo_piece'
    WHEN 'finish_team' THEN 'finish_ludo_team_game'
  END;

  IF p_game = 'ludo' AND p_action = 'move' THEN
    v_result := famo_private.move_ludo_piece(p_session, p_user, p_piece, COALESCE(p_timeout_auto, false), v_actor);
  ELSIF p_game = 'ludo' AND p_action = 'roll' THEN
    v_result := famo_private.get_ludo_roll(p_session, p_user, COALESCE(p_timeout_auto, false), v_actor);
  ELSIF p_action = 'finish_team' THEN
    EXECUTE format('SELECT famo_private.%I($1,$2)', v_name) INTO v_result USING p_session, p_team;
  ELSE
    EXECUTE format('SELECT famo_private.%I($1,$2)', v_name) INTO v_result USING p_session, p_user;
  END IF;

  IF NOT COALESCE((v_result->>'success')::boolean, false) THEN
    RAISE EXCEPTION '%', COALESCE(v_result->>'error', 'game_action_failed');
  END IF;

  FOREACH v_user IN ARRAY COALESCE(v_users, '{}'::uuid[]) LOOP
    IF v_user IS NULL THEN CONTINUE; END IF;
    SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user;
    IF v_coins IS DISTINCT FROM (v_before->>v_user::text)::integer THEN
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_user,
        p_game || '_' || p_action,
        v_coins - (v_before->>v_user::text)::integer,
        'Board game financial action',
        jsonb_build_object('session_id', p_session, 'actor_id', v_actor)
      );
    END IF;
  END LOOP;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1', 'room_' || p_game || '_sessions')
     INTO v_session USING p_session;

  IF v_session->>'status' IN ('finished', 'cancelled') THEN
    INSERT INTO famo_private.board_game_finality (game, session_id, actor_id, result)
    VALUES (p_game, p_session, v_actor, v_result)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.board_game_action(text, text, uuid, uuid, integer, text, boolean, boolean) FROM PUBLIC, anon, authenticated;

-- Keep public wrappers wired cleanly to updated 8-arg board_game_action
CREATE OR REPLACE FUNCTION public.join_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','join',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.leave_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','leave',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.cancel_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','cancel',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.resign_ludo_game(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','resign',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.get_ludo_roll(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','roll',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.move_ludo_piece(p_session_id uuid, p_user_id uuid, p_piece_number integer)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','move',p_session_id,p_user_id,p_piece_number,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.finish_ludo_team_game(p_session_id uuid, p_winning_team text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('ludo','finish_team',p_session_id,auth.uid(),NULL,p_winning_team,false,false) $$;

CREATE OR REPLACE FUNCTION public.join_race_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('race','join',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.leave_race_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('race','leave',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.cancel_race_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('race','cancel',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.resign_race_game(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('race','resign',p_session_id,p_user_id,NULL,NULL,false,false) $$;

CREATE OR REPLACE FUNCTION public.roll_race_dice(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $$ SELECT famo_private.board_game_action('race','roll',p_session_id,p_user_id,NULL,NULL,false,false) $$;

REVOKE ALL ON FUNCTION
  public.join_ludo_session(uuid, uuid),
  public.leave_ludo_session(uuid, uuid),
  public.cancel_ludo_session(uuid, uuid),
  public.resign_ludo_game(uuid, uuid),
  public.get_ludo_roll(uuid, uuid),
  public.move_ludo_piece(uuid, uuid, integer),
  public.finish_ludo_team_game(uuid, text),
  public.join_race_session(uuid, uuid),
  public.leave_race_session(uuid, uuid),
  public.cancel_race_session(uuid, uuid),
  public.resign_race_game(uuid, uuid),
  public.roll_race_dice(uuid, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.join_ludo_session(uuid, uuid),
  public.leave_ludo_session(uuid, uuid),
  public.cancel_ludo_session(uuid, uuid),
  public.resign_ludo_game(uuid, uuid),
  public.get_ludo_roll(uuid, uuid),
  public.move_ludo_piece(uuid, uuid, integer),
  public.finish_ludo_team_game(uuid, text),
  public.join_race_session(uuid, uuid),
  public.leave_race_session(uuid, uuid),
  public.cancel_race_session(uuid, uuid),
  public.resign_race_game(uuid, uuid),
  public.roll_race_dice(uuid, uuid)
TO authenticated;

-- Update advance_resigned_ludo_turn to use unified Classic/Flash move legality
CREATE OR REPLACE FUNCTION public.advance_resigned_ludo_turn(p_session_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $fn$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_player public.room_ludo_players%rowtype;
  v_ctrl public.room_ludo_players%rowtype;
  v_movable integer[];
  v_next uuid;
BEGIN
  SELECT * INTO v_session FROM public.room_ludo_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT COALESCE(public.room_voice_access(v_session.room_id), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_session.status <> 'playing' OR v_session.current_turn_user_id IS DISTINCT FROM p_user_id THEN
    RETURN false;
  END IF;
  SELECT * INTO v_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND left_at IS NOT NULL AND refunded_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'player_has_not_resigned'; END IF;
  IF COALESCE(v_session.last_roll, 0) <= 0 THEN RAISE EXCEPTION 'left_turn_requires_roll'; END IF;

  v_ctrl := famo_private.ludo_resolve_room_control_player(v_session, v_player);
  v_movable := famo_private.ludo_movable_pieces(
    v_ctrl.piece1, v_ctrl.piece2, v_ctrl.piece3, v_ctrl.piece4,
    v_session.last_roll, v_session.game_variant, v_ctrl.has_captured
  );
  IF COALESCE(array_length(v_movable, 1), 0) > 0 THEN
    RAISE EXCEPTION 'left_turn_has_legal_move';
  END IF;

  v_next := public._ludo_next_player_clockwise(p_session_id, v_player.seat_number, v_session.max_players, v_session.team_mode);
  UPDATE public.room_ludo_sessions
  SET current_turn_user_id = v_next,
      turn_started_at = clock_timestamp(),
      last_roll = 0,
      consecutive_sixes = 0,
      extra_turns = 0,
      display_roll = NULL,
      display_roll_user_id = NULL
  WHERE id = p_session_id;
  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.advance_resigned_ludo_turn(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_resigned_ludo_turn(uuid, uuid) TO authenticated;

-- ============================================================================
-- 4. IN-ROOM LUDO: TIMEOUT AUTO-ADVANCE, CLEANUP, SNAPSHOT & SAME-GROUP REMATCH
-- ============================================================================

CREATE OR REPLACE FUNCTION public.auto_advance_room_ludo_turn(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_session public.room_ludo_sessions%rowtype;
  v_turn_uid uuid;
  v_roll_res jsonb;
  v_move_res jsonb;
  v_best_piece integer;
  v_turn_player public.room_ludo_players%rowtype;
  v_next uuid;
  v_seq integer;
  v_last_move jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF NOT COALESCE(public.room_voice_access(v_session.room_id), false)
     AND NOT COALESCE(public.can_manage_live_room(v_session.room_id, v_actor), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(public.can_manage_live_room(v_session.room_id, v_actor), false)
     AND NOT EXISTS (
       SELECT 1 FROM public.room_ludo_players lp
       WHERE lp.session_id = p_session_id
         AND lp.user_id = v_actor
         AND lp.refunded_at IS NULL
         AND lp.left_at IS NULL
     ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_session.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'game_not_active');
  END IF;

  IF clock_timestamp() < COALESCE(v_session.turn_started_at, v_session.started_at, v_session.created_at) + interval '14 seconds' THEN
    RETURN jsonb_build_object('success', false, 'error', 'turn_timer_not_expired');
  END IF;

  v_turn_uid := v_session.current_turn_user_id;
  IF v_turn_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_current_turn');
  END IF;

  IF COALESCE(v_session.last_roll, 0) = 0 THEN
    v_roll_res := famo_private.board_game_action('ludo', 'roll', p_session_id, v_turn_uid, NULL, NULL, true, false);
    IF NOT COALESCE((v_roll_res->>'success')::boolean, false) THEN
      RETURN v_roll_res;
    END IF;
    IF COALESCE((v_roll_res->>'turn_passed')::boolean, false) THEN
      RETURN v_roll_res || jsonb_build_object('auto_advanced', true, 'step', 'roll_passed');
    END IF;

    v_best_piece := famo_private.ludo_pick_auto_piece_room(p_session_id, v_turn_uid);
    IF v_best_piece IS NOT NULL THEN
      v_move_res := famo_private.board_game_action('ludo', 'move', p_session_id, v_turn_uid, v_best_piece, NULL, true, true);
      RETURN v_move_res || jsonb_build_object('auto_advanced', true, 'step', 'roll_and_move');
    END IF;

    RETURN v_roll_res || jsonb_build_object('auto_advanced', true, 'step', 'roll_only');
  ELSE
    v_best_piece := famo_private.ludo_pick_auto_piece_room(p_session_id, v_turn_uid);
    IF v_best_piece IS NULL THEN
      SELECT * INTO v_turn_player
      FROM public.room_ludo_players
      WHERE session_id = p_session_id AND user_id = v_turn_uid AND refunded_at IS NULL;

      v_next := public._ludo_next_player_clockwise(
        p_session_id,
        COALESCE(v_turn_player.seat_number, 1),
        COALESCE(v_session.max_players, 4),
        COALESCE(v_session.team_mode, false)
      );
      v_seq := COALESCE((v_session.last_move->>'seq')::integer, 0) + 1;
      v_last_move := jsonb_build_object(
        'seq', v_seq,
        'action', 'pass',
        'actor_user_id', v_turn_uid,
        'piece_owner_id', v_turn_uid,
        'piece_number', NULL,
        'roll', v_session.last_roll,
        'from_pos', NULL,
        'new_pos', NULL,
        'bumped', false,
        'bumped_details', '[]'::jsonb,
        'lane_unlocked', false,
        'piece_finished', false,
        'extra_turn', false,
        'triple_six', false,
        'turn_passed', true,
        'auto_played', true,
        'ts', clock_timestamp()
      );
      UPDATE public.room_ludo_sessions
      SET current_turn_user_id = v_next,
          turn_started_at = clock_timestamp(),
          last_roll = 0,
          consecutive_sixes = 0,
          extra_turns = 0,
          last_move = v_last_move
      WHERE id = p_session_id;
      RETURN jsonb_build_object(
        'success', true,
        'auto_advanced', true,
        'step', 'pass_stuck',
        'turn_passed', true,
        'next_turn_user_id', v_next,
        'last_move', v_last_move
      );
    END IF;

    v_move_res := famo_private.board_game_action('ludo', 'move', p_session_id, v_turn_uid, v_best_piece, NULL, true, false);
    RETURN v_move_res || jsonb_build_object('auto_advanced', true, 'step', 'move');
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.auto_advance_room_ludo_turn(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_advance_room_ludo_turn(uuid) TO authenticated;

-- Extend famo_private.cleanup_room_games_on_departure to also refund departed non-creator waiting Ludo players
CREATE OR REPLACE FUNCTION famo_private.cleanup_room_games_on_departure(
  p_room_id uuid DEFAULT NULL::uuid,
  p_departed_user_id uuid DEFAULT NULL::uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_s record;
  v_p record;
  v_actor uuid;
  v_offset integer;
BEGIN
  -- 3a. Cancel & refund orphaned waiting Spin sessions
  FOR v_s IN
    SELECT s.*
    FROM public.room_spin_sessions s
    WHERE s.status = 'waiting'
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND (
        (
          p_departed_user_id IS NOT NULL
          AND s.created_by = p_departed_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
              AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
          )
        )
        OR s.created_at < v_now - interval '25 minutes'
        OR NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        OR (
          s.created_at < v_now - interval '15 seconds'
          AND (
            NOT EXISTS (
              SELECT 1 FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id AND lp.user_id = s.created_by
                AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
            OR NOT EXISTS (
              SELECT 1 FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
          )
        )
      )
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_p IN
      SELECT id, user_id FROM public.room_spin_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = v_p.user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_p.user_id, 'spin_refund', v_s.entry_cost, 'Spin auto-cancelled after room exit or inactivity', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;
      UPDATE public.room_spin_players SET refunded_at = v_now WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;
    UPDATE public.room_spin_sessions SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, v_now) WHERE id = v_s.id;
  END LOOP;

  -- 3b. Refund & release seat when a non-creator player leaves a waiting Spin round
  IF p_departed_user_id IS NOT NULL THEN
    FOR v_s IN
      SELECT s.*
      FROM public.room_spin_sessions s
      WHERE s.status = 'waiting'
        AND (p_room_id IS NULL OR s.room_id = p_room_id)
        AND NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1 FROM public.room_spin_players sp
          WHERE sp.session_id = s.id AND sp.user_id = p_departed_user_id AND sp.refunded_at IS NULL
        )
      FOR UPDATE SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = p_departed_user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (p_departed_user_id, 'spin_refund', v_s.entry_cost, 'Spin seat refunded after leaving room', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;

      DELETE FROM public.room_spin_players
      WHERE session_id = v_s.id AND user_id = p_departed_user_id AND refunded_at IS NULL;

      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100) INTO v_offset
      FROM public.room_spin_players WHERE session_id = v_s.id;

      UPDATE public.room_spin_players SET seat_number = seat_number + v_offset WHERE session_id = v_s.id;

      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC)::integer AS rn
        FROM public.room_spin_players WHERE session_id = v_s.id AND refunded_at IS NULL
      )
      UPDATE public.room_spin_players sp SET seat_number = ordered.rn
      FROM ordered WHERE sp.id = ordered.id AND sp.seat_number IS DISTINCT FROM ordered.rn;
    END LOOP;
  END IF;

  -- 3c-1. Cancel & refund orphaned waiting Race sessions
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_race_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.status = 'waiting'
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND NOT EXISTS (SELECT 1 FROM famo_private.board_game_finality bf WHERE bf.game = 'race' AND bf.session_id = s.id)
      AND (
        (
          p_departed_user_id IS NOT NULL
          AND s.created_by = p_departed_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
              AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
          )
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        OR (
          s.created_at < v_now - interval '15 seconds'
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
          )
        )
      )
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    FOR v_p IN
      SELECT id, user_id FROM public.room_race_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = v_p.user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_p.user_id, 'race_refund', v_s.entry_cost, 'Race auto-cancelled on room exit', jsonb_build_object('session_id', v_s.id));
        END IF;
      END IF;
      UPDATE public.room_race_players SET refunded_at = v_now WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_race_sessions SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, v_now) WHERE id = v_s.id;
    v_actor := COALESCE(p_departed_user_id, v_s.created_by, v_s.room_owner_id);
    IF v_actor IS NOT NULL THEN
      INSERT INTO famo_private.board_game_finality (game, session_id, actor_id, result)
      VALUES ('race', v_s.id, v_actor, jsonb_build_object('success', true, 'reason', 'room_exit_cleanup'))
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  -- 3c-1b. Refund & release seat when a non-creator player leaves a waiting Race round
  IF p_departed_user_id IS NOT NULL THEN
    FOR v_s IN
      SELECT s.*
      FROM public.room_race_sessions s
      WHERE s.status = 'waiting'
        AND (p_room_id IS NULL OR s.room_id = p_room_id)
        AND NOT EXISTS (SELECT 1 FROM famo_private.board_game_finality bf WHERE bf.game = 'race' AND bf.session_id = s.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1 FROM public.room_race_players rp
          WHERE rp.session_id = s.id AND rp.user_id = p_departed_user_id AND rp.refunded_at IS NULL
        )
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = p_departed_user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (p_departed_user_id, 'race_refund', v_s.entry_cost, 'Race seat refunded after leaving room', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;

      DELETE FROM public.room_race_players
      WHERE session_id = v_s.id AND user_id = p_departed_user_id AND refunded_at IS NULL;

      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100) INTO v_offset
      FROM public.room_race_players WHERE session_id = v_s.id;

      UPDATE public.room_race_players SET seat_number = seat_number + v_offset WHERE session_id = v_s.id;

      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC)::integer AS rn
        FROM public.room_race_players WHERE session_id = v_s.id AND refunded_at IS NULL
      )
      UPDATE public.room_race_players rp SET seat_number = ordered.rn
      FROM ordered WHERE rp.id = ordered.id AND rp.seat_number IS DISTINCT FROM ordered.rn;
    END LOOP;
  END IF;

  -- 3c-2. Cancel & refund orphaned waiting Ludo sessions
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_ludo_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.status = 'waiting'
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND NOT EXISTS (SELECT 1 FROM famo_private.board_game_finality bf WHERE bf.game = 'ludo' AND bf.session_id = s.id)
      AND (
        (
          p_departed_user_id IS NOT NULL
          AND s.created_by = p_departed_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
              AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
          )
        )
        OR s.created_at < v_now - interval '25 minutes'
        OR NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        OR (
          s.created_at < v_now - interval '15 seconds'
          AND (
            NOT EXISTS (
              SELECT 1 FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id AND lp.user_id = s.created_by
                AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
            OR NOT EXISTS (
              SELECT 1 FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
          )
        )
      )
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    FOR v_p IN
      SELECT id, user_id FROM public.room_ludo_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = v_p.user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_p.user_id, 'ludo_refund', v_s.entry_cost, 'Ludo auto-cancelled on room exit', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;
      UPDATE public.room_ludo_players SET refunded_at = v_now WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_ludo_sessions SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, v_now) WHERE id = v_s.id;
    v_actor := COALESCE(p_departed_user_id, v_s.created_by, v_s.room_owner_id);
    IF v_actor IS NOT NULL THEN
      INSERT INTO famo_private.board_game_finality (game, session_id, actor_id, result)
      VALUES ('ludo', v_s.id, v_actor, jsonb_build_object('success', true, 'reason', 'room_exit_cleanup'))
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  -- 3c-2b. Refund & release seat when a non-creator player leaves a waiting Ludo round
  IF p_departed_user_id IS NOT NULL THEN
    FOR v_s IN
      SELECT s.*
      FROM public.room_ludo_sessions s
      WHERE s.status = 'waiting'
        AND (p_room_id IS NULL OR s.room_id = p_room_id)
        AND NOT EXISTS (SELECT 1 FROM famo_private.board_game_finality bf WHERE bf.game = 'ludo' AND bf.session_id = s.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1 FROM public.room_ludo_players rp
          WHERE rp.session_id = s.id AND rp.user_id = p_departed_user_id AND rp.refunded_at IS NULL
        )
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = p_departed_user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (p_departed_user_id, 'ludo_refund', v_s.entry_cost, 'Ludo seat refunded after leaving room', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;

      UPDATE public.room_ludo_players
      SET refunded_at = v_now
      WHERE session_id = v_s.id AND user_id = p_departed_user_id AND refunded_at IS NULL;

      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100) INTO v_offset
      FROM public.room_ludo_players WHERE session_id = v_s.id AND refunded_at IS NULL;

      UPDATE public.room_ludo_players
      SET seat_number = seat_number + v_offset
      WHERE session_id = v_s.id AND refunded_at IS NULL;

      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC)::integer AS rn
        FROM public.room_ludo_players WHERE session_id = v_s.id AND refunded_at IS NULL
      )
      UPDATE public.room_ludo_players rp
      SET seat_number = ordered.rn,
          color = famo_private.ludo_seat_color(ordered.rn, v_s.max_players),
          team_key = CASE WHEN COALESCE(v_s.team_mode, false) THEN
            CASE WHEN ordered.rn IN (1, 3) THEN 'A' ELSE 'B' END
          ELSE NULL END
      FROM ordered
      WHERE rp.id = ordered.id;
    END LOOP;
  END IF;

  -- 3c-3. Cancel & refund orphaned waiting Trivia sessions
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_trivia_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.status = 'waiting'
      AND s.finished_at IS NULL
      AND s.winner_id IS NULL
      AND COALESCE(s.winner_coins, 0) = 0
      AND COALESCE(s.entry_cost, 0) >= 0
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND NOT EXISTS (SELECT 1 FROM famo_private.trivia_financial_finality ff WHERE ff.session_id = s.id)
      AND (
        (
          p_departed_user_id IS NOT NULL
          AND s.created_by = p_departed_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
              AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
          )
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        OR (
          s.created_at < v_now - interval '15 seconds'
          AND NOT EXISTS (
            SELECT 1 FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
          )
        )
      )
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    FOR v_p IN
      SELECT id, user_id FROM public.room_trivia_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = v_p.user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_p.user_id, 'trivia_refund', v_s.entry_cost, 'Trivia auto-cancelled on room exit', jsonb_build_object('session_id', v_s.id));
        END IF;
      END IF;
      UPDATE public.room_trivia_players SET refunded_at = v_now WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_trivia_sessions SET status = 'finished', finished_at = COALESCE(finished_at, v_now) WHERE id = v_s.id;
    v_actor := COALESCE(p_departed_user_id, v_s.created_by, v_s.room_owner_id);
    IF v_actor IS NOT NULL THEN
      INSERT INTO famo_private.trivia_financial_finality (session_id, outcome, actor_id, result)
      VALUES (v_s.id, 'refunded', v_actor, jsonb_build_object('success', true, 'outcome', 'refunded', 'session_id', v_s.id))
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.cleanup_room_games_on_departure(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Single-roundtrip room Ludo snapshot RPC
CREATE OR REPLACE FUNCTION public.get_room_ludo_snapshot(
  p_room_id uuid,
  p_last_finished_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_session jsonb;
  v_players jsonb;
  v_rematch jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object(
      'session', NULL,
      'players', '[]'::jsonb,
      'rematch_session', NULL,
      'server_time', clock_timestamp()
    );
  END IF;

  IF public.room_voice_access(p_room_id) IS DISTINCT FROM true
     AND public.can_manage_live_room(p_room_id, v_actor) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, NULL);

  SELECT jsonb_build_object(
    'id', rs.id,
    'status', rs.status,
    'entry_cost', rs.entry_cost,
    'max_players', rs.max_players,
    'team_mode', rs.team_mode,
    'game_variant', rs.game_variant,
    'player_count', (
      SELECT COUNT(*)::integer
      FROM public.room_ludo_players rp2
      WHERE rp2.session_id = rs.id AND rp2.refunded_at IS NULL
    ),
    'player_ids', COALESCE((
      SELECT jsonb_agg(rp2.user_id ORDER BY rp2.seat_number ASC)
      FROM public.room_ludo_players rp2
      WHERE rp2.session_id = rs.id AND rp2.refunded_at IS NULL
    ), '[]'::jsonb)
  )
  INTO v_rematch
  FROM public.room_ludo_sessions f
  JOIN public.room_ludo_sessions rs ON rs.id = f.rematch_session_id
  WHERE f.room_id = p_room_id
    AND f.status = 'finished'
    AND rs.room_id = p_room_id
    AND rs.status = 'waiting'
    AND (
      (p_last_finished_id IS NOT NULL AND f.id = p_last_finished_id)
      OR (p_last_finished_id IS NULL AND COALESCE(f.finished_at, f.created_at) >= clock_timestamp() - interval '10 minutes')
    )
  ORDER BY f.finished_at DESC NULLS LAST, f.created_at DESC
  LIMIT 1;

  SELECT to_jsonb(s)
  INTO v_session
  FROM public.room_ludo_sessions s
  WHERE s.room_id = p_room_id
    AND s.status IN ('waiting', 'playing')
  ORDER BY (NOT COALESCE(s.is_staff_practice, false)) DESC, s.created_at DESC
  LIMIT 1;

  IF v_session IS NULL THEN
    RETURN jsonb_build_object(
      'session', NULL,
      'players', '[]'::jsonb,
      'rematch_session', v_rematch,
      'server_time', clock_timestamp()
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rp.id,
        'session_id', rp.session_id,
        'user_id', rp.user_id,
        'seat_number', rp.seat_number,
        'color', rp.color,
        'team_key', rp.team_key,
        'piece1', rp.piece1,
        'piece2', rp.piece2,
        'piece3', rp.piece3,
        'piece4', rp.piece4,
        'pieces_finished', rp.pieces_finished,
        'has_captured', rp.has_captured,
        'captures_count', rp.captures_count,
        'last_roll', rp.last_roll,
        'left_at', rp.left_at,
        'joined_at', rp.joined_at,
        'name', COALESCE(pr.name, 'User'),
        'avatar_url', pr.avatar_url
      )
      ORDER BY rp.seat_number ASC
    ),
    '[]'::jsonb
  )
  INTO v_players
  FROM public.room_ludo_players rp
  LEFT JOIN public.profiles pr ON pr.id = rp.user_id
  WHERE rp.session_id = (v_session->>'id')::uuid
    AND rp.refunded_at IS NULL;

  RETURN jsonb_build_object(
    'session', v_session,
    'players', COALESCE(v_players, '[]'::jsonb),
    'rematch_session', v_rematch,
    'server_time', clock_timestamp()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_room_ludo_snapshot(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_ludo_snapshot(uuid, uuid) TO authenticated;

-- Same-group in-room Ludo Rematch RPC
CREATE OR REPLACE FUNCTION public.request_room_ludo_rematch(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old public.room_ludo_sessions%rowtype;
  v_existing public.room_ludo_sessions%rowtype;
  v_next public.room_ludo_sessions%rowtype;
  v_wallet_coins integer;
  v_count integer;
  v_seat integer;
  v_cost integer;
  v_variant text;
  v_players jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
  FROM public.room_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF public.room_voice_access(v_old.room_id) IS DISTINCT FROM true
     AND public.can_manage_live_room(v_old.room_id, v_actor) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  IF v_old.status <> 'finished' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_finished');
  END IF;

  IF v_old.rematch_session_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.room_ludo_sessions
    WHERE id = v_old.rematch_session_id
    FOR UPDATE;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'waiting' THEN
      IF EXISTS (
        SELECT 1 FROM public.room_ludo_players
        WHERE session_id = v_existing.id AND user_id = v_actor AND refunded_at IS NULL
      ) THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', rp.id, 'session_id', rp.session_id, 'user_id', rp.user_id, 'seat_number', rp.seat_number,
          'color', rp.color, 'team_key', rp.team_key, 'piece1', rp.piece1, 'piece2', rp.piece2,
          'piece3', rp.piece3, 'piece4', rp.piece4, 'pieces_finished', rp.pieces_finished,
          'has_captured', rp.has_captured, 'captures_count', rp.captures_count,
          'last_roll', rp.last_roll, 'left_at', rp.left_at, 'joined_at', rp.joined_at,
          'name', COALESCE(pr.name, 'User'), 'avatar_url', pr.avatar_url
        ) ORDER BY rp.seat_number ASC), '[]'::jsonb)
        INTO v_players
        FROM public.room_ludo_players rp
        LEFT JOIN public.profiles pr ON pr.id = rp.user_id
        WHERE rp.session_id = v_existing.id AND rp.refunded_at IS NULL;

        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', to_jsonb(v_existing),
          'players', COALESCE(v_players, '[]'::jsonb)
        );
      END IF;

      SELECT COUNT(*) INTO v_count
      FROM public.room_ludo_players
      WHERE session_id = v_existing.id AND refunded_at IS NULL;

      IF v_count >= v_existing.max_players THEN
        RETURN jsonb_build_object('success', false, 'error', 'session_full');
      END IF;

      IF COALESCE(v_existing.entry_cost, 0) > 0 AND NOT COALESCE(v_existing.is_staff_practice, false) THEN
        SELECT coins INTO v_wallet_coins
        FROM public.wallets WHERE user_id = v_actor FOR UPDATE;

        IF v_wallet_coins IS NULL OR v_wallet_coins < v_existing.entry_cost THEN
          RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
        END IF;

        UPDATE public.wallets
        SET coins = coins - v_existing.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_actor;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_actor, 'ludo_join', -v_existing.entry_cost, 'Joined Ludo rematch',
          jsonb_build_object('session_id', v_existing.id, 'parent_session_id', v_old.id, 'room_id', v_existing.room_id)
        );
      END IF;

      SELECT s_num INTO v_seat
      FROM generate_series(1, v_existing.max_players) s_num
      WHERE NOT EXISTS (
        SELECT 1 FROM public.room_ludo_players rp
        WHERE rp.session_id = v_existing.id AND rp.seat_number = s_num AND rp.refunded_at IS NULL
      )
      ORDER BY s_num ASC LIMIT 1;

      IF v_seat IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'session_full');
      END IF;

      INSERT INTO public.room_ludo_players (
        session_id, user_id, seat_number, color, team_key,
        piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
      )
      VALUES (
        v_existing.id,
        v_actor,
        v_seat,
        famo_private.ludo_seat_color(v_seat, v_existing.max_players),
        CASE WHEN COALESCE(v_existing.team_mode, false) THEN
          CASE WHEN v_seat IN (1, 3) THEN 'A' ELSE 'B' END
        ELSE NULL END,
        -1, -1, -1, -1, 0, false, 0
      );

      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', rp.id, 'session_id', rp.session_id, 'user_id', rp.user_id, 'seat_number', rp.seat_number,
        'color', rp.color, 'team_key', rp.team_key, 'piece1', rp.piece1, 'piece2', rp.piece2,
        'piece3', rp.piece3, 'piece4', rp.piece4, 'pieces_finished', rp.pieces_finished,
        'has_captured', rp.has_captured, 'captures_count', rp.captures_count,
        'last_roll', rp.last_roll, 'left_at', rp.left_at, 'joined_at', rp.joined_at,
        'name', COALESCE(pr.name, 'User'), 'avatar_url', pr.avatar_url
      ) ORDER BY rp.seat_number ASC), '[]'::jsonb)
      INTO v_players
      FROM public.room_ludo_players rp
      LEFT JOIN public.profiles pr ON pr.id = rp.user_id
      WHERE rp.session_id = v_existing.id AND rp.refunded_at IS NULL;

      RETURN jsonb_build_object(
        'success', true,
        'created_rematch', false,
        'session', to_jsonb(v_existing),
        'players', COALESCE(v_players, '[]'::jsonb)
      );
    ELSIF v_existing.id IS NOT NULL AND v_existing.status = 'playing' THEN
      IF EXISTS (
        SELECT 1 FROM public.room_ludo_players
        WHERE session_id = v_existing.id AND user_id = v_actor AND refunded_at IS NULL
      ) THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', rp.id, 'session_id', rp.session_id, 'user_id', rp.user_id, 'seat_number', rp.seat_number,
          'color', rp.color, 'team_key', rp.team_key, 'piece1', rp.piece1, 'piece2', rp.piece2,
          'piece3', rp.piece3, 'piece4', rp.piece4, 'pieces_finished', rp.pieces_finished,
          'has_captured', rp.has_captured, 'captures_count', rp.captures_count,
          'last_roll', rp.last_roll, 'left_at', rp.left_at, 'joined_at', rp.joined_at,
          'name', COALESCE(pr.name, 'User'), 'avatar_url', pr.avatar_url
        ) ORDER BY rp.seat_number ASC), '[]'::jsonb)
        INTO v_players
        FROM public.room_ludo_players rp
        LEFT JOIN public.profiles pr ON pr.id = rp.user_id
        WHERE rp.session_id = v_existing.id AND rp.refunded_at IS NULL;

        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', to_jsonb(v_existing),
          'players', COALESCE(v_players, '[]'::jsonb)
        );
      END IF;
      RETURN jsonb_build_object('success', false, 'error', 'session_already_started');
    END IF;
  END IF;

  v_cost := CASE
    WHEN v_old.entry_cost IN (0, 100, 200, 500, 1000, 5000, 10000) THEN v_old.entry_cost
    ELSE 100
  END;
  v_variant := CASE WHEN lower(COALESCE(v_old.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;

  IF v_cost > 0 THEN
    SELECT coins INTO v_wallet_coins
    FROM public.wallets WHERE user_id = v_actor FOR UPDATE;

    IF v_wallet_coins IS NULL OR v_wallet_coins < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
    END IF;
  END IF;

  INSERT INTO public.room_ludo_sessions (
    room_id, created_by, max_players, entry_cost, team_mode,
    game_variant, game_mode, platform_fee_percent, status, is_staff_practice, parent_session_id
  )
  VALUES (
    v_old.room_id, v_actor, v_old.max_players, v_cost, COALESCE(v_old.team_mode, false),
    v_variant, v_variant, COALESCE(v_old.platform_fee_percent, 10), 'waiting', false, v_old.id
  )
  RETURNING * INTO v_next;

  UPDATE public.room_ludo_sessions
  SET rematch_session_id = v_next.id
  WHERE id = v_old.id;

  IF v_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins - v_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor, 'ludo_rematch_stake', -v_cost, 'Ludo rematch stake',
      jsonb_build_object('session_id', v_next.id, 'parent_session_id', v_old.id, 'room_id', v_old.room_id)
    );
  END IF;

  INSERT INTO public.room_ludo_players (
    session_id, user_id, seat_number, color, team_key,
    piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
  )
  VALUES (
    v_next.id,
    v_actor,
    1,
    famo_private.ludo_seat_color(1, v_next.max_players),
    CASE WHEN COALESCE(v_next.team_mode, false) THEN 'A' ELSE NULL END,
    -1, -1, -1, -1, 0, false, 0
  );

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', rp.id, 'session_id', rp.session_id, 'user_id', rp.user_id, 'seat_number', rp.seat_number,
    'color', rp.color, 'team_key', rp.team_key, 'piece1', rp.piece1, 'piece2', rp.piece2,
    'piece3', rp.piece3, 'piece4', rp.piece4, 'pieces_finished', rp.pieces_finished,
    'has_captured', rp.has_captured, 'captures_count', rp.captures_count,
    'last_roll', rp.last_roll, 'left_at', rp.left_at, 'joined_at', rp.joined_at,
    'name', COALESCE(pr.name, 'User'), 'avatar_url', pr.avatar_url
  ) ORDER BY rp.seat_number ASC), '[]'::jsonb)
  INTO v_players
  FROM public.room_ludo_players rp
  LEFT JOIN public.profiles pr ON pr.id = rp.user_id
  WHERE rp.session_id = v_next.id AND rp.refunded_at IS NULL;

  RETURN jsonb_build_object(
    'success', true,
    'created_rematch', true,
    'session', to_jsonb(v_next),
    'players', COALESCE(v_players, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.request_room_ludo_rematch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_room_ludo_rematch(uuid) TO authenticated;

-- ============================================================================
-- 5. STANDALONE ARCADE LUDO TABLES, RLS, TRIGGERS & REALTIME
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.arcade_ludo_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('public', 'friends')),
  invite_code text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_players integer NOT NULL CHECK (max_players IN (2, 3, 4)),
  entry_cost integer NOT NULL CHECK (entry_cost IN (100, 200, 500, 1000, 5000, 10000)),
  platform_fee_percent integer NOT NULL DEFAULT 10 CHECK (platform_fee_percent BETWEEN 0 AND 30),
  team_mode boolean NOT NULL DEFAULT false,
  game_variant text NOT NULL DEFAULT 'classic' CHECK (game_variant IN ('classic', 'flash')),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished', 'cancelled')),
  is_staff_practice boolean NOT NULL DEFAULT false,
  player_count integer NOT NULL DEFAULT 0,
  current_turn_user_id uuid REFERENCES public.profiles(id),
  turn_started_at timestamptz,
  last_roll integer NOT NULL DEFAULT 0,
  display_roll integer NOT NULL DEFAULT 0,
  display_roll_user_id uuid REFERENCES public.profiles(id),
  consecutive_sixes integer NOT NULL DEFAULT 0,
  extra_turns integer NOT NULL DEFAULT 0,
  last_move jsonb,
  auto_start_at timestamptz,
  winner_id uuid REFERENCES public.profiles(id),
  winner_team text CHECK (winner_team IS NULL OR winner_team IN ('A', 'B')),
  winner_coins integer NOT NULL DEFAULT 0,
  parent_session_id uuid REFERENCES public.arcade_ludo_sessions(id) ON DELETE SET NULL,
  rematch_session_id uuid REFERENCES public.arcade_ludo_sessions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  CONSTRAINT arcade_ludo_team_requires_4 CHECK ((NOT team_mode) OR max_players = 4)
);

CREATE TABLE IF NOT EXISTS public.arcade_ludo_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_ludo_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seat_number integer NOT NULL CHECK (seat_number BETWEEN 1 AND 104),
  color text NOT NULL DEFAULT '#ef4444',
  team_key text CHECK (team_key IS NULL OR team_key IN ('A', 'B')),
  piece1 integer NOT NULL DEFAULT -1,
  piece2 integer NOT NULL DEFAULT -1,
  piece3 integer NOT NULL DEFAULT -1,
  piece4 integer NOT NULL DEFAULT -1,
  pieces_finished integer NOT NULL DEFAULT 0,
  has_captured boolean NOT NULL DEFAULT false,
  captures_count integer NOT NULL DEFAULT 0,
  last_roll integer,
  left_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_ludo_players_active_user
  ON public.arcade_ludo_players (session_id, user_id)
  WHERE refunded_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_ludo_players_active_seat
  ON public.arcade_ludo_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_arcade_ludo_sessions_lobby
  ON public.arcade_ludo_sessions (mode, status, game_variant, entry_cost, created_at DESC);

CREATE TABLE IF NOT EXISTS public.arcade_ludo_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_ludo_sessions(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, invitee_id)
);

ALTER TABLE public.arcade_ludo_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_ludo_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_ludo_invites ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.arcade_ludo_sessions, public.arcade_ludo_players, public.arcade_ludo_invites
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.arcade_ludo_sessions, public.arcade_ludo_players TO anon, authenticated;
GRANT SELECT ON public.arcade_ludo_invites TO authenticated;

DROP POLICY IF EXISTS arcade_ludo_sessions_read ON public.arcade_ludo_sessions;
CREATE POLICY arcade_ludo_sessions_read ON public.arcade_ludo_sessions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS arcade_ludo_players_read ON public.arcade_ludo_players;
CREATE POLICY arcade_ludo_players_read ON public.arcade_ludo_players
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS arcade_ludo_invites_read ON public.arcade_ludo_invites;
CREATE POLICY arcade_ludo_invites_read ON public.arcade_ludo_invites
  FOR SELECT TO authenticated
  USING (auth.uid() IN (inviter_id, invitee_id));

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.arcade_ludo_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.arcade_ludo_sessions
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.arcade_ludo_players;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.arcade_ludo_players
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DO $rt_arcade_ludo$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['arcade_ludo_sessions', 'arcade_ludo_players', 'arcade_ludo_invites'] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $rt_arcade_ludo$;

-- ============================================================================
-- 6. INTERNAL HELPERS FOR STANDALONE ARCADE LUDO
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.arcade_ludo_session_json(p_session_id uuid)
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
        'id', ap.id,
        'session_id', ap.session_id,
        'user_id', ap.user_id,
        'seat_number', ap.seat_number,
        'color', ap.color,
        'team_key', ap.team_key,
        'piece1', ap.piece1,
        'piece2', ap.piece2,
        'piece3', ap.piece3,
        'piece4', ap.piece4,
        'pieces_finished', ap.pieces_finished,
        'has_captured', ap.has_captured,
        'captures_count', ap.captures_count,
        'last_roll', ap.last_roll,
        'left_at', ap.left_at,
        'joined_at', ap.joined_at,
        'name', COALESCE(pp.name, 'Player'),
        'avatar_url', pp.avatar_url
      ) ORDER BY ap.seat_number ASC)
      FROM public.arcade_ludo_players ap
      LEFT JOIN public.profiles pp ON pp.id = ap.user_id
      WHERE ap.session_id = s.id AND ap.refunded_at IS NULL
    ), '[]'::jsonb),
    'rematch_session', CASE WHEN rs.id IS NOT NULL THEN jsonb_build_object(
      'id', rs.id,
      'mode', rs.mode,
      'status', rs.status,
      'invite_code', rs.invite_code,
      'entry_cost', rs.entry_cost,
      'max_players', rs.max_players,
      'team_mode', rs.team_mode,
      'game_variant', rs.game_variant,
      'player_count', rs.player_count,
      'auto_start_at', rs.auto_start_at,
      'player_ids', COALESCE((
        SELECT jsonb_agg(ap2.user_id ORDER BY ap2.seat_number ASC)
        FROM public.arcade_ludo_players ap2
        WHERE ap2.session_id = rs.id AND ap2.refunded_at IS NULL
      ), '[]'::jsonb)
    ) ELSE NULL END
  )
  FROM public.arcade_ludo_sessions s
  LEFT JOIN public.profiles cp ON cp.id = s.created_by
  LEFT JOIN public.arcade_ludo_sessions rs ON rs.id = s.rematch_session_id
  WHERE s.id = p_session_id;
$function$;

REVOKE ALL ON FUNCTION famo_private.arcade_ludo_session_json(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.arcade_ludo_next_player_clockwise(
  p_session_id uuid,
  p_current_seat integer,
  p_team_mode boolean
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_all_seats integer[];
  v_clockwise_order integer[] := ARRAY[1, 4, 3, 2];
  v_current_idx integer;
  v_next_seat integer;
  v_next_player_id uuid;
  v_i integer;
  v_len integer;
BEGIN
  SELECT ARRAY_AGG(seat_number ORDER BY seat_number)
  INTO v_all_seats
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND (COALESCE(p_team_mode, false) = true OR left_at IS NULL);

  IF v_all_seats IS NULL OR array_length(v_all_seats, 1) = 0 THEN
    RETURN NULL;
  END IF;

  v_clockwise_order := ARRAY(
    SELECT s FROM unnest(v_clockwise_order) AS s
    WHERE s = ANY(v_all_seats)
  );

  v_len := array_length(v_clockwise_order, 1);
  IF v_len IS NULL OR v_len = 0 THEN RETURN NULL; END IF;

  v_current_idx := array_position(v_clockwise_order, p_current_seat);
  IF v_current_idx IS NULL THEN v_current_idx := 1; END IF;

  FOR v_i IN 1..v_len LOOP
    v_next_seat := v_clockwise_order[((v_current_idx - 1 + v_i) % v_len) + 1];
    SELECT user_id INTO v_next_player_id
    FROM public.arcade_ludo_players
    WHERE session_id = p_session_id
      AND seat_number = v_next_seat
      AND refunded_at IS NULL
      AND (COALESCE(p_team_mode, false) = true OR left_at IS NULL);
    IF v_next_player_id IS NOT NULL THEN
      RETURN v_next_player_id;
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.arcade_ludo_next_player_clockwise(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.ludo_resolve_arcade_control_player(
  p_session public.arcade_ludo_sessions,
  p_turn_player public.arcade_ludo_players
)
RETURNS public.arcade_ludo_players
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_variant text := CASE WHEN lower(COALESCE(p_session.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_personal_target integer := CASE WHEN v_variant = 'flash' THEN 2 ELSE 4 END;
  v_team text;
  v_teammate public.arcade_ludo_players%rowtype;
BEGIN
  IF COALESCE(p_session.team_mode, false) AND COALESCE(p_turn_player.pieces_finished, 0) >= v_personal_target THEN
    v_team := COALESCE(NULLIF(p_turn_player.team_key, ''), CASE WHEN p_turn_player.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);
    SELECT * INTO v_teammate
    FROM public.arcade_ludo_players ap
    WHERE ap.session_id = p_session.id
      AND ap.refunded_at IS NULL
      AND ap.user_id <> p_turn_player.user_id
      AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_team
      AND COALESCE(ap.pieces_finished, 0) < v_personal_target
    ORDER BY (ap.left_at IS NULL) DESC, ap.seat_number ASC
    LIMIT 1;

    IF FOUND THEN
      RETURN v_teammate;
    END IF;
  END IF;

  RETURN p_turn_player;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_resolve_arcade_control_player(public.arcade_ludo_sessions, public.arcade_ludo_players) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.ludo_pick_auto_piece_arcade(
  p_session_id uuid,
  p_turn_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_ludo_sessions%rowtype;
  v_turn_player public.arcade_ludo_players%rowtype;
  v_ctrl public.arcade_ludo_players%rowtype;
  v_variant text;
  v_roll integer;
  v_max_players integer;
  v_seat_to_color integer[];
  v_start_positions integer[] := ARRAY[39, 26, 13, 0];
  v_safe_squares integer[] := ARRAY[0, 8, 13, 21, 26, 34, 39, 47];
  v_ctrl_team text;
  v_ctrl_color_idx integer;
  v_piece_num integer;
  v_pos integer;
  v_new_pos integer;
  v_abs_pos integer;
  v_can_bump boolean;
  v_score integer;
  v_best_piece integer := NULL;
  v_best_score integer := -999999;
  v_opp record;
  v_opp_color_idx integer;
  v_opp_stack integer;
BEGIN
  SELECT * INTO v_s FROM public.arcade_ludo_sessions WHERE id = p_session_id;
  IF NOT FOUND OR v_s.status <> 'playing' THEN RETURN NULL; END IF;

  v_roll := COALESCE(v_s.last_roll, 0);
  IF v_roll NOT BETWEEN 1 AND 6 THEN RETURN NULL; END IF;

  SELECT * INTO v_turn_player
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id AND user_id = p_turn_user_id AND refunded_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_ctrl := famo_private.ludo_resolve_arcade_control_player(v_s, v_turn_player);
  v_variant := CASE WHEN lower(COALESCE(v_s.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_max_players := COALESCE(v_s.max_players, 4);
  IF v_max_players = 2 THEN v_seat_to_color := ARRAY[0, 2, -1, -1];
  ELSIF v_max_players = 3 THEN v_seat_to_color := ARRAY[0, 1, 2, -1];
  ELSE v_seat_to_color := ARRAY[0, 1, 2, 3];
  END IF;
  v_ctrl_color_idx := v_seat_to_color[LEAST(GREATEST(v_ctrl.seat_number, 1), 4)];
  v_ctrl_team := COALESCE(NULLIF(v_ctrl.team_key, ''), CASE WHEN v_ctrl.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);

  FOR v_piece_num IN 1..4 LOOP
    v_pos := CASE v_piece_num
      WHEN 1 THEN COALESCE(v_ctrl.piece1, -1)
      WHEN 2 THEN COALESCE(v_ctrl.piece2, -1)
      WHEN 3 THEN COALESCE(v_ctrl.piece3, -1)
      ELSE COALESCE(v_ctrl.piece4, -1)
    END;
    v_new_pos := famo_private.ludo_compute_next_pos(v_pos, v_roll, v_variant, COALESCE(v_ctrl.has_captured, false));
    IF v_new_pos IS NULL THEN CONTINUE; END IF;

    v_can_bump := false;
    IF v_new_pos BETWEEN 0 AND 51 AND v_ctrl_color_idx >= 0 THEN
      v_abs_pos := mod(v_new_pos + v_start_positions[v_ctrl_color_idx + 1], 52);
      IF NOT (v_abs_pos = ANY(v_safe_squares)) THEN
        FOR v_opp IN
          SELECT * FROM public.arcade_ludo_players
          WHERE session_id = p_session_id
            AND user_id <> v_ctrl.user_id
            AND refunded_at IS NULL
            AND (COALESCE(v_s.team_mode, false) = true OR left_at IS NULL)
            AND (
              NOT COALESCE(v_s.team_mode, false)
              OR COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) <> v_ctrl_team
            )
        LOOP
          v_opp_color_idx := v_seat_to_color[LEAST(GREATEST(v_opp.seat_number, 1), 4)];
          IF v_opp_color_idx < 0 THEN CONTINUE; END IF;
          SELECT COUNT(*) INTO v_opp_stack
          FROM unnest(ARRAY[v_opp.piece1, v_opp.piece2, v_opp.piece3, v_opp.piece4]) op
          WHERE op BETWEEN 0 AND 51
            AND mod(op + v_start_positions[v_opp_color_idx + 1], 52) = v_abs_pos;
          IF v_opp_stack = 1 THEN
            v_can_bump := true;
            EXIT;
          END IF;
        END LOOP;
      END IF;
    END IF;

    v_score := 0;
    IF v_new_pos = 57 THEN v_score := v_score + 10000; END IF;
    IF v_can_bump THEN v_score := v_score + CASE WHEN v_variant = 'flash' AND NOT COALESCE(v_ctrl.has_captured, false) THEN 9000 ELSE 5000 END; END IF;
    IF v_pos = -1 AND v_new_pos = 0 THEN v_score := v_score + 2000; END IF;
    IF v_new_pos BETWEEN 52 AND 56 THEN v_score := v_score + 1500 + v_new_pos; END IF;
    IF v_new_pos BETWEEN 0 AND 51 AND v_ctrl_color_idx >= 0
       AND mod(v_new_pos + v_start_positions[v_ctrl_color_idx + 1], 52) = ANY(v_safe_squares) THEN
      v_score := v_score + 500;
    END IF;
    v_score := v_score + GREATEST(v_pos, 0) * 5 - v_piece_num;

    IF v_score > v_best_score THEN
      v_best_score := v_score;
      v_best_piece := v_piece_num;
    END IF;
  END LOOP;

  RETURN v_best_piece;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.ludo_pick_auto_piece_arcade(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.finish_arcade_ludo_team_internal(
  p_session_id uuid,
  p_winning_team text,
  p_last_move jsonb DEFAULT NULL,
  p_reason text DEFAULT 'completed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_ludo_sessions%rowtype;
  v_total_players integer := 0;
  v_total_coins integer := 0;
  v_fee integer := 0;
  v_total_prize integer := 0;
  v_active_winners integer := 0;
  v_per_player_prize integer := 0;
  v_winner_id uuid := NULL;
  v_winner_ids jsonb := '[]'::jsonb;
  v_w record;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_active');
  END IF;

  SELECT COUNT(*) INTO v_total_players
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id AND refunded_at IS NULL;

  SELECT COUNT(*) INTO v_active_winners
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team;

  IF v_active_winners <= 0 THEN
    UPDATE public.arcade_ludo_sessions
    SET status = 'finished',
        winner_team = NULL,
        winner_id = NULL,
        winner_coins = 0,
        finished_at = clock_timestamp(),
        current_turn_user_id = NULL,
        last_roll = 0,
        extra_turns = 0,
        last_move = COALESCE(p_last_move, last_move)
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'game_ended', true,
      'winner', true,
      'winner_team', NULL,
      'winner_id', NULL,
      'winner_ids', '[]'::jsonb,
      'winner_coins', 0,
      'session', famo_private.arcade_ludo_session_json(p_session_id)
    );
  END IF;

  v_total_coins := COALESCE(v_s.entry_cost, 0) * COALESCE(v_total_players, 0);
  v_fee := (v_total_coins * COALESCE(v_s.platform_fee_percent, 10)) / 100;
  v_total_prize := CASE
    WHEN v_s.is_staff_practice OR v_total_coins <= 0 THEN 0
    ELSE floor((v_total_coins::numeric * (100 - COALESCE(v_s.platform_fee_percent, 10))) / 100)::integer
  END;
  v_per_player_prize := floor(v_total_prize::numeric / v_active_winners)::integer;

  SELECT user_id INTO v_winner_id
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team
  ORDER BY seat_number ASC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(user_id::text ORDER BY seat_number ASC), '[]'::jsonb)
  INTO v_winner_ids
  FROM public.arcade_ludo_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team;

  IF v_per_player_prize > 0 THEN
    FOR v_w IN
      SELECT user_id
      FROM public.arcade_ludo_players
      WHERE session_id = p_session_id
        AND refunded_at IS NULL
        AND left_at IS NULL
        AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = p_winning_team
      ORDER BY user_id ASC
    LOOP
      UPDATE public.wallets
      SET coins = coins + v_per_player_prize,
          updated_at = clock_timestamp()
      WHERE user_id = v_w.user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'winner_wallet_missing';
      END IF;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_w.user_id,
        'arcade_ludo_winnings',
        v_per_player_prize,
        'Arcade Ludo 2v2 team winnings',
        jsonb_build_object(
          'session_id', p_session_id,
          'winner_team', p_winning_team,
          'total_coins', v_total_coins,
          'platform_fee', v_fee,
          'per_player_prize', v_per_player_prize,
          'reason', p_reason
        )
      );
    END LOOP;
  END IF;

  UPDATE public.arcade_ludo_sessions
  SET status = 'finished',
      winner_team = p_winning_team,
      winner_id = v_winner_id,
      winner_coins = v_per_player_prize,
      finished_at = clock_timestamp(),
      current_turn_user_id = NULL,
      last_roll = 0,
      extra_turns = 0,
      last_move = COALESCE(p_last_move, last_move)
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'game_ended', true,
    'winner', true,
    'winner_team', p_winning_team,
    'winner_id', v_winner_id,
    'winner_ids', v_winner_ids,
    'total_prize', v_total_prize,
    'per_player_prize', v_per_player_prize,
    'winner_coins', v_per_player_prize,
    'session', famo_private.arcade_ludo_session_json(p_session_id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.finish_arcade_ludo_team_internal(uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.start_arcade_ludo_internal(p_session_id uuid)
RETURNS public.arcade_ludo_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_ludo_sessions%rowtype;
  v_cnt integer;
  v_first_user uuid;
  v_p1_init integer;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN v_s;
  END IF;

  SELECT COUNT(*) INTO v_cnt
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF v_cnt < 2 THEN
    RETURN v_s;
  END IF;

  IF COALESCE(v_s.team_mode, false) AND v_cnt <> 4 THEN
    RETURN v_s;
  END IF;

  v_p1_init := CASE WHEN lower(COALESCE(v_s.game_variant, 'classic')) = 'flash' THEN 0 ELSE -1 END;

  UPDATE public.arcade_ludo_players
  SET piece1 = v_p1_init,
      piece2 = -1,
      piece3 = -1,
      piece4 = -1,
      pieces_finished = 0,
      has_captured = false,
      captures_count = 0,
      team_key = CASE
        WHEN COALESCE(v_s.team_mode, false) THEN
          CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END
        ELSE NULL
      END
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL;

  SELECT user_id INTO v_first_user
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL
  ORDER BY seat_number ASC
  LIMIT 1;

  IF v_first_user IS NULL THEN
    RETURN v_s;
  END IF;

  UPDATE public.arcade_ludo_sessions
  SET status = 'playing',
      started_at = clock_timestamp(),
      turn_started_at = clock_timestamp(),
      auto_start_at = NULL,
      current_turn_user_id = v_first_user,
      player_count = v_cnt,
      last_roll = 0,
      display_roll = 0,
      display_roll_user_id = NULL,
      consecutive_sixes = 0,
      extra_turns = 0,
      last_move = NULL
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN v_s;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.start_arcade_ludo_internal(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.move_arcade_ludo_internal(
  p_session_id uuid,
  p_actor_id uuid DEFAULT NULL,
  p_piece_number integer DEFAULT NULL,
  p_timeout_auto boolean DEFAULT false,
  p_skip_timer_check boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_ludo_sessions%rowtype;
  v_turn_player public.arcade_ludo_players%rowtype;
  v_ctrl public.arcade_ludo_players%rowtype;
  v_turn_uid uuid;
  v_actor_uid uuid;
  v_turn_team text;
  v_is_active_teammate boolean := false;
  v_variant text;
  v_personal_target integer;
  v_team_target integer;
  v_roll integer;
  v_piece_number integer;
  v_piece_pos integer;
  v_new_pos integer;
  v_pieces_finished integer;
  v_team_finished integer;
  v_ctrl_team text;
  v_max_players integer;
  v_seat_to_color integer[];
  v_start_positions integer[] := ARRAY[39, 26, 13, 0];
  v_safe_squares integer[] := ARRAY[0, 8, 13, 21, 26, 34, 39, 47];
  v_player_color_idx integer;
  v_player_abs_track_pos integer;
  v_other_color_idx integer;
  v_opp_stack integer;
  v_bumped_player record;
  v_bumped boolean := false;
  v_bumps_count integer := 0;
  v_bumped_details jsonb := '[]'::jsonb;
  v_prev_has_captured boolean;
  v_lane_unlocked boolean := false;
  v_extra_turn_count integer := 0;
  v_next_player_id uuid;
  v_total_players integer;
  v_total_coins integer;
  v_fee integer;
  v_winner_coins integer;
  v_seq integer;
  v_last_move jsonb;
  v_team_res jsonb;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'playing' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'game_not_active',
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  v_turn_uid := v_s.current_turn_user_id;
  SELECT * INTO v_turn_player
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND user_id = v_turn_uid
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'player_not_found');
  END IF;

  v_turn_team := COALESCE(NULLIF(v_turn_player.team_key, ''), CASE WHEN v_turn_player.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);

  IF p_actor_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.arcade_ludo_players ap
      WHERE ap.session_id = v_s.id AND ap.user_id = p_actor_id AND ap.refunded_at IS NULL AND ap.left_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
    END IF;

    IF COALESCE(v_s.team_mode, false) AND v_turn_player.left_at IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.arcade_ludo_players ap
        WHERE ap.session_id = v_s.id
          AND ap.user_id = p_actor_id
          AND ap.refunded_at IS NULL
          AND ap.left_at IS NULL
          AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_turn_team
      ) INTO v_is_active_teammate;
    END IF;

    IF NOT COALESCE(p_timeout_auto, false) AND v_turn_uid IS DISTINCT FROM p_actor_id AND NOT v_is_active_teammate THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_your_turn');
    END IF;

    IF COALESCE(p_timeout_auto, false)
       AND NOT COALESCE(p_skip_timer_check, false)
       AND v_turn_uid IS DISTINCT FROM p_actor_id
       AND NOT v_is_active_teammate
       AND clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '14 seconds' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'turn_timer_not_expired',
        'session', famo_private.arcade_ludo_session_json(v_s.id)
      );
    END IF;
  ELSE
    IF NOT COALESCE(p_timeout_auto, false)
       OR (
         NOT COALESCE(p_skip_timer_check, false)
         AND clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '14 seconds'
       ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'turn_timer_not_expired');
    END IF;
  END IF;

  v_roll := COALESCE(v_s.last_roll, 0);
  IF v_roll NOT BETWEEN 1 AND 6 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'roll_first',
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  v_variant := CASE WHEN lower(COALESCE(v_s.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_personal_target := CASE WHEN v_variant = 'flash' THEN 2 ELSE 4 END;
  v_team_target := CASE WHEN v_variant = 'flash' THEN 4 ELSE 8 END;
  v_max_players := COALESCE(v_s.max_players, 4);
  IF v_max_players = 2 THEN v_seat_to_color := ARRAY[0, 2, -1, -1];
  ELSIF v_max_players = 3 THEN v_seat_to_color := ARRAY[0, 1, 2, -1];
  ELSE v_seat_to_color := ARRAY[0, 1, 2, 3];
  END IF;

  v_ctrl := famo_private.ludo_resolve_arcade_control_player(v_s, v_turn_player);
  v_ctrl_team := COALESCE(NULLIF(v_ctrl.team_key, ''), CASE WHEN v_ctrl.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);
  v_prev_has_captured := COALESCE(v_ctrl.has_captured, false);
  v_actor_uid := CASE WHEN COALESCE(p_timeout_auto, false) THEN v_turn_uid ELSE COALESCE(p_actor_id, v_turn_uid) END;
  v_seq := COALESCE((v_s.last_move->>'seq')::integer, 0) + 1;

  v_piece_number := p_piece_number;
  IF COALESCE(p_timeout_auto, false) AND (v_piece_number IS NULL OR v_piece_number NOT BETWEEN 1 AND 4) THEN
    v_piece_number := famo_private.ludo_pick_auto_piece_arcade(v_s.id, v_turn_uid);
  END IF;

  IF v_piece_number IS NULL OR v_piece_number NOT BETWEEN 1 AND 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_piece');
  END IF;

  v_piece_pos := CASE v_piece_number
    WHEN 1 THEN COALESCE(v_ctrl.piece1, -1)
    WHEN 2 THEN COALESCE(v_ctrl.piece2, -1)
    WHEN 3 THEN COALESCE(v_ctrl.piece3, -1)
    ELSE COALESCE(v_ctrl.piece4, -1)
  END;

  v_new_pos := famo_private.ludo_compute_next_pos(v_piece_pos, v_roll, v_variant, v_prev_has_captured);
  IF v_new_pos IS NULL AND COALESCE(p_timeout_auto, false) THEN
    v_piece_number := famo_private.ludo_pick_auto_piece_arcade(v_s.id, v_turn_uid);
    IF v_piece_number IS NOT NULL THEN
      v_piece_pos := CASE v_piece_number
        WHEN 1 THEN COALESCE(v_ctrl.piece1, -1)
        WHEN 2 THEN COALESCE(v_ctrl.piece2, -1)
        WHEN 3 THEN COALESCE(v_ctrl.piece3, -1)
        ELSE COALESCE(v_ctrl.piece4, -1)
      END;
      v_new_pos := famo_private.ludo_compute_next_pos(v_piece_pos, v_roll, v_variant, v_prev_has_captured);
    END IF;
  END IF;

  IF v_new_pos IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', CASE
        WHEN v_piece_pos = 57 THEN 'already_finished'
        WHEN v_piece_pos = -2 THEN 'piece_retired'
        WHEN v_piece_pos = -1 AND v_roll <> 6 THEN 'need_six'
        ELSE 'overshoot'
      END,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  EXECUTE format('UPDATE public.arcade_ludo_players SET piece%s = $1, last_roll = $2 WHERE id = $3', v_piece_number)
    USING v_new_pos, v_roll, v_ctrl.id;

  IF v_turn_player.id <> v_ctrl.id THEN
    UPDATE public.arcade_ludo_players SET last_roll = v_roll WHERE id = v_turn_player.id;
  END IF;

  SELECT
    (CASE WHEN piece1 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece2 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece3 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece4 = 57 THEN 1 ELSE 0 END)
  INTO v_pieces_finished
  FROM public.arcade_ludo_players
  WHERE id = v_ctrl.id;

  IF v_variant = 'flash' AND v_pieces_finished >= v_personal_target THEN
    UPDATE public.arcade_ludo_players
    SET pieces_finished = v_pieces_finished,
        piece1 = CASE WHEN piece1 = 57 THEN 57 ELSE -2 END,
        piece2 = CASE WHEN piece2 = 57 THEN 57 ELSE -2 END,
        piece3 = CASE WHEN piece3 = 57 THEN 57 ELSE -2 END,
        piece4 = CASE WHEN piece4 = 57 THEN 57 ELSE -2 END
    WHERE id = v_ctrl.id;
  ELSE
    UPDATE public.arcade_ludo_players
    SET pieces_finished = v_pieces_finished
    WHERE id = v_ctrl.id;
  END IF;

  -- Bump detection across entire 52-cell outer track (0..51)
  v_player_color_idx := v_seat_to_color[LEAST(GREATEST(v_ctrl.seat_number, 1), 4)];
  IF v_new_pos BETWEEN 0 AND 51 AND v_player_color_idx >= 0 THEN
    v_player_abs_track_pos := mod(v_new_pos + v_start_positions[v_player_color_idx + 1], 52);

    IF NOT (v_player_abs_track_pos = ANY(v_safe_squares)) THEN
      FOR v_bumped_player IN
        SELECT * FROM public.arcade_ludo_players
        WHERE session_id = v_s.id
          AND user_id <> v_ctrl.user_id
          AND refunded_at IS NULL
          AND (COALESCE(v_s.team_mode, false) = true OR left_at IS NULL)
          AND (
            NOT COALESCE(v_s.team_mode, false)
            OR COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) <> v_ctrl_team
          )
        ORDER BY seat_number ASC
      LOOP
        v_other_color_idx := v_seat_to_color[LEAST(GREATEST(v_bumped_player.seat_number, 1), 4)];
        IF v_other_color_idx < 0 THEN CONTINUE; END IF;

        SELECT COUNT(*) INTO v_opp_stack
        FROM unnest(ARRAY[
          CASE WHEN v_bumped_player.piece1 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece2 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece3 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END,
          CASE WHEN v_bumped_player.piece4 BETWEEN 0 AND 51
               AND mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN 1 END
        ]) AS val WHERE val IS NOT NULL;

        IF v_opp_stack >= 2 THEN CONTINUE; END IF;

        IF v_bumped_player.piece1 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.arcade_ludo_players SET piece1 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 1, 'from_pos', v_bumped_player.piece1
          ));
        END IF;
        IF v_bumped_player.piece2 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.arcade_ludo_players SET piece2 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 2, 'from_pos', v_bumped_player.piece2
          ));
        END IF;
        IF v_bumped_player.piece3 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.arcade_ludo_players SET piece3 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 3, 'from_pos', v_bumped_player.piece3
          ));
        END IF;
        IF v_bumped_player.piece4 BETWEEN 0 AND 51
           AND mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.arcade_ludo_players SET piece4 = -1 WHERE id = v_bumped_player.id;
          v_bumped := true;
          v_bumps_count := v_bumps_count + 1;
          v_bumped_details := v_bumped_details || jsonb_build_array(jsonb_build_object(
            'user_id', v_bumped_player.user_id, 'piece_number', 4, 'from_pos', v_bumped_player.piece4
          ));
        END IF;
      END LOOP;
    END IF;
  END IF;

  IF v_bumped THEN
    UPDATE public.arcade_ludo_players
    SET has_captured = true,
        captures_count = COALESCE(captures_count, 0) + v_bumps_count
    WHERE id = v_ctrl.id;

    IF v_variant = 'flash' AND NOT v_prev_has_captured THEN
      v_lane_unlocked := true;
    END IF;
  END IF;

  -- Win check: Team 2v2 vs Solo
  IF COALESCE(v_s.team_mode, false) = true AND v_max_players = 4 THEN
    SELECT COALESCE(SUM(LEAST(COALESCE(pieces_finished, 0), v_personal_target)), 0)
    INTO v_team_finished
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_ctrl_team;

    IF v_team_finished >= v_team_target THEN
      v_last_move := jsonb_build_object(
        'seq', v_seq,
        'action', 'move',
        'actor_user_id', v_actor_uid,
        'piece_owner_id', v_ctrl.user_id,
        'piece_number', v_piece_number,
        'roll', v_roll,
        'from_pos', v_piece_pos,
        'new_pos', v_new_pos,
        'bumped', v_bumped,
        'bumped_details', v_bumped_details,
        'lane_unlocked', v_lane_unlocked,
        'piece_finished', (v_new_pos = 57),
        'extra_turn', false,
        'triple_six', false,
        'turn_passed', false,
        'auto_played', COALESCE(p_timeout_auto, false),
        'ts', clock_timestamp()
      );
      v_team_res := famo_private.finish_arcade_ludo_team_internal(v_s.id, v_ctrl_team, v_last_move, 'team_completed');
      RETURN v_team_res || jsonb_build_object(
        'roll', v_roll,
        'from_pos', v_piece_pos,
        'new_pos', v_new_pos,
        'piece_number', v_piece_number,
        'piece_owner_id', v_ctrl.user_id,
        'bumped', v_bumped,
        'bumped_details', v_bumped_details,
        'lane_unlocked', v_lane_unlocked,
        'piece_finished', (v_new_pos = 57),
        'auto_played', COALESCE(p_timeout_auto, false),
        'last_move', v_last_move
      );
    END IF;
  ELSIF v_pieces_finished >= v_personal_target THEN
    SELECT COUNT(*) INTO v_total_players
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL;

    v_total_coins := COALESCE(v_s.entry_cost, 0) * COALESCE(v_total_players, 0);
    v_fee := (v_total_coins * COALESCE(v_s.platform_fee_percent, 10)) / 100;
    v_winner_coins := CASE
      WHEN v_s.is_staff_practice OR v_total_coins <= 0 THEN 0
      ELSE floor((v_total_coins::numeric * (100 - COALESCE(v_s.platform_fee_percent, 10))) / 100)::integer
    END;

    IF v_winner_coins > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_winner_coins,
          updated_at = clock_timestamp()
      WHERE user_id = v_ctrl.user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'winner_wallet_missing';
      END IF;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_ctrl.user_id,
        'arcade_ludo_winnings',
        v_winner_coins,
        'Arcade Ludo winnings',
        jsonb_build_object('session_id', v_s.id, 'total_coins', v_total_coins, 'platform_fee', v_fee)
      );
    END IF;

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', v_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_ludo_sessions
    SET status = 'finished',
        winner_id = v_ctrl.user_id,
        winner_coins = v_winner_coins,
        finished_at = clock_timestamp(),
        current_turn_user_id = NULL,
        last_roll = 0,
        extra_turns = 0,
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', v_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'winner', true,
      'winner_id', v_ctrl.user_id,
      'winner_coins', v_winner_coins,
      'extra_turn', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  -- Extra turn calculation
  IF v_roll = 6 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  IF v_new_pos = 57 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  IF v_bumped THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  v_extra_turn_count := v_extra_turn_count + COALESCE(v_s.extra_turns, 0);

  IF v_extra_turn_count > 0 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', v_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', true,
      'triple_six', false,
      'turn_passed', false,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_ludo_sessions
    SET current_turn_user_id = v_turn_uid,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        extra_turns = v_extra_turn_count - 1,
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', v_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'winner', false,
      'extra_turn', true,
      'extra_turns_remaining', v_extra_turn_count - 1,
      'next_turn_user_id', v_turn_uid,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  ELSE
    v_next_player_id := famo_private.arcade_ludo_next_player_clockwise(
      v_s.id,
      v_turn_player.seat_number,
      COALESCE(v_s.team_mode, false)
    );

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'move',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', v_piece_number,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        consecutive_sixes = 0,
        extra_turns = 0,
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_piece_pos,
      'new_pos', v_new_pos,
      'piece_number', v_piece_number,
      'piece_owner_id', v_ctrl.user_id,
      'bumped', v_bumped,
      'bumped_details', v_bumped_details,
      'lane_unlocked', v_lane_unlocked,
      'piece_finished', (v_new_pos = 57),
      'winner', false,
      'extra_turn', false,
      'extra_turns_remaining', 0,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.move_arcade_ludo_internal(uuid, uuid, integer, boolean, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.roll_arcade_ludo_internal(
  p_session_id uuid,
  p_actor_id uuid DEFAULT NULL,
  p_timeout_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_ludo_sessions%rowtype;
  v_turn_player public.arcade_ludo_players%rowtype;
  v_ctrl public.arcade_ludo_players%rowtype;
  v_turn_uid uuid;
  v_actor_uid uuid;
  v_turn_team text;
  v_is_active_teammate boolean := false;
  v_variant text;
  v_roll integer;
  v_consecutive_sixes integer;
  v_movable integer[];
  v_next_player_id uuid;
  v_seq integer;
  v_last_move jsonb;
  v_best_piece integer;
  v_move_res jsonb;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'playing' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'game_not_active',
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  v_turn_uid := v_s.current_turn_user_id;
  SELECT * INTO v_turn_player
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND user_id = v_turn_uid
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    SELECT * INTO v_turn_player
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL
    ORDER BY seat_number ASC LIMIT 1;

    IF NOT FOUND THEN
      UPDATE public.arcade_ludo_sessions SET status = 'finished', finished_at = clock_timestamp() WHERE id = v_s.id;
      RETURN jsonb_build_object('success', false, 'error', 'no_active_players', 'session', famo_private.arcade_ludo_session_json(v_s.id));
    END IF;
    v_turn_uid := v_turn_player.user_id;
    UPDATE public.arcade_ludo_sessions SET current_turn_user_id = v_turn_uid WHERE id = v_s.id;
  END IF;

  v_turn_team := COALESCE(NULLIF(v_turn_player.team_key, ''), CASE WHEN v_turn_player.seat_number IN (1, 3) THEN 'A' ELSE 'B' END);

  IF p_actor_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.arcade_ludo_players ap
      WHERE ap.session_id = v_s.id AND ap.user_id = p_actor_id AND ap.refunded_at IS NULL AND ap.left_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
    END IF;

    IF COALESCE(v_s.team_mode, false) AND v_turn_player.left_at IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.arcade_ludo_players ap
        WHERE ap.session_id = v_s.id
          AND ap.user_id = p_actor_id
          AND ap.refunded_at IS NULL
          AND ap.left_at IS NULL
          AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_turn_team
      ) INTO v_is_active_teammate;
    END IF;

    IF NOT COALESCE(p_timeout_auto, false) AND v_turn_uid IS DISTINCT FROM p_actor_id AND NOT v_is_active_teammate THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_your_turn');
    END IF;

    IF COALESCE(p_timeout_auto, false)
       AND v_turn_uid IS DISTINCT FROM p_actor_id
       AND NOT v_is_active_teammate
       AND clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '14 seconds' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'turn_timer_not_expired',
        'session', famo_private.arcade_ludo_session_json(v_s.id)
      );
    END IF;
  ELSE
    IF NOT COALESCE(p_timeout_auto, false)
       OR clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '14 seconds' THEN
      RETURN jsonb_build_object('success', false, 'error', 'turn_timer_not_expired');
    END IF;
  END IF;

  v_variant := CASE WHEN lower(COALESCE(v_s.game_variant, 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_ctrl := famo_private.ludo_resolve_arcade_control_player(v_s, v_turn_player);
  v_actor_uid := CASE WHEN COALESCE(p_timeout_auto, false) THEN v_turn_uid ELSE COALESCE(p_actor_id, v_turn_uid) END;

  -- If already rolled
  IF COALESCE(v_s.last_roll, 0) BETWEEN 1 AND 6 THEN
    IF COALESCE(p_timeout_auto, false) THEN
      -- Timeout auto-advance when dice already rolled: auto-move best legal piece!
      v_best_piece := famo_private.ludo_pick_auto_piece_arcade(v_s.id, v_turn_uid);
      IF v_best_piece IS NOT NULL THEN
        RETURN famo_private.move_arcade_ludo_internal(v_s.id, NULL, v_best_piece, true, true);
      END IF;
      -- Defensive pass if somehow no movable piece
      v_next_player_id := famo_private.arcade_ludo_next_player_clockwise(v_s.id, v_turn_player.seat_number, COALESCE(v_s.team_mode, false));
      v_seq := COALESCE((v_s.last_move->>'seq')::integer, 0) + 1;
      v_last_move := jsonb_build_object(
        'seq', v_seq, 'action', 'pass', 'actor_user_id', v_turn_uid, 'piece_owner_id', v_ctrl.user_id,
        'piece_number', NULL, 'roll', v_s.last_roll, 'from_pos', NULL, 'new_pos', NULL,
        'bumped', false, 'bumped_details', '[]'::jsonb, 'lane_unlocked', false, 'piece_finished', false,
        'extra_turn', false, 'triple_six', false, 'turn_passed', true, 'auto_played', true, 'ts', clock_timestamp()
      );
      UPDATE public.arcade_ludo_sessions
      SET current_turn_user_id = v_next_player_id, turn_started_at = clock_timestamp(),
          last_roll = 0, consecutive_sixes = 0, extra_turns = 0, last_move = v_last_move
      WHERE id = v_s.id;
      RETURN jsonb_build_object(
        'success', true, 'roll', v_s.last_roll, 'turn_passed', true, 'next_turn_user_id', v_next_player_id,
        'auto_played', true, 'last_move', v_last_move, 'session', famo_private.arcade_ludo_session_json(v_s.id)
      );
    END IF;

    v_movable := famo_private.ludo_movable_pieces(
      v_ctrl.piece1, v_ctrl.piece2, v_ctrl.piece3, v_ctrl.piece4,
      v_s.last_roll, v_variant, COALESCE(v_ctrl.has_captured, false)
    );
    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'roll', v_s.last_roll,
      'turn_passed', false,
      'movable_pieces', to_jsonb(v_movable),
      'controlled_user_id', v_ctrl.user_id,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  v_roll := floor(random() * 6 + 1)::integer;
  v_consecutive_sixes := COALESCE(v_s.consecutive_sixes, 0);
  IF v_roll = 6 THEN
    v_consecutive_sixes := v_consecutive_sixes + 1;
  ELSE
    v_consecutive_sixes := 0;
  END IF;

  v_movable := famo_private.ludo_movable_pieces(
    v_ctrl.piece1, v_ctrl.piece2, v_ctrl.piece3, v_ctrl.piece4,
    v_roll, v_variant, COALESCE(v_ctrl.has_captured, false)
  );
  v_next_player_id := famo_private.arcade_ludo_next_player_clockwise(
    v_s.id, v_turn_player.seat_number, COALESCE(v_s.team_mode, false)
  );
  v_seq := COALESCE((v_s.last_move->>'seq')::integer, 0) + 1;

  IF v_roll = 6 AND v_consecutive_sixes >= 3 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'triple_six',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', NULL,
      'roll', v_roll,
      'from_pos', NULL,
      'new_pos', NULL,
      'bumped', false,
      'bumped_details', '[]'::jsonb,
      'lane_unlocked', false,
      'piece_finished', false,
      'extra_turn', false,
      'triple_six', true,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        consecutive_sixes = 0,
        last_roll = 0,
        extra_turns = 0,
        display_roll = v_roll,
        display_roll_user_id = v_turn_uid,
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'triple_six', true,
      'extra_turn', false,
      'all_in_home', false,
      'turn_passed', true,
      'movable_pieces', '[]'::jsonb,
      'controlled_user_id', v_ctrl.user_id,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  IF COALESCE(array_length(v_movable, 1), 0) = 0 THEN
    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'action', 'pass',
      'actor_user_id', v_actor_uid,
      'piece_owner_id', v_ctrl.user_id,
      'piece_number', NULL,
      'roll', v_roll,
      'from_pos', NULL,
      'new_pos', NULL,
      'bumped', false,
      'bumped_details', '[]'::jsonb,
      'lane_unlocked', false,
      'piece_finished', false,
      'extra_turn', false,
      'triple_six', false,
      'turn_passed', true,
      'auto_played', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        consecutive_sixes = 0,
        last_roll = 0,
        extra_turns = 0,
        display_roll = v_roll,
        display_roll_user_id = v_turn_uid,
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'triple_six', false,
      'extra_turn', false,
      'all_in_home', true,
      'turn_passed', true,
      'movable_pieces', '[]'::jsonb,
      'controlled_user_id', v_ctrl.user_id,
      'next_turn_user_id', v_next_player_id,
      'auto_played', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  v_last_move := jsonb_build_object(
    'seq', v_seq,
    'action', 'roll',
    'actor_user_id', v_actor_uid,
    'piece_owner_id', v_ctrl.user_id,
    'piece_number', NULL,
    'roll', v_roll,
    'from_pos', NULL,
    'new_pos', NULL,
    'bumped', false,
    'bumped_details', '[]'::jsonb,
    'lane_unlocked', false,
    'piece_finished', false,
    'extra_turn', (v_roll = 6),
    'triple_six', false,
    'turn_passed', false,
    'auto_played', COALESCE(p_timeout_auto, false),
    'ts', clock_timestamp()
  );

  UPDATE public.arcade_ludo_sessions
  SET consecutive_sixes = v_consecutive_sixes,
      last_roll = v_roll,
      display_roll = v_roll,
      display_roll_user_id = v_turn_uid,
      turn_started_at = clock_timestamp(),
      last_move = v_last_move
  WHERE id = v_s.id;

  -- If timeout auto-roll produced movable piece(s), immediately execute best legal move so AFK turn completes smoothly
  IF COALESCE(p_timeout_auto, false) THEN
    v_best_piece := famo_private.ludo_pick_auto_piece_arcade(v_s.id, v_turn_uid);
    IF v_best_piece IS NOT NULL THEN
      v_move_res := famo_private.move_arcade_ludo_internal(v_s.id, NULL, v_best_piece, true, true);
      RETURN v_move_res || jsonb_build_object('auto_advanced', true);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'roll', v_roll,
    'triple_six', false,
    'extra_turn', (v_roll = 6),
    'all_in_home', false,
    'turn_passed', false,
    'movable_pieces', to_jsonb(v_movable),
    'controlled_user_id', v_ctrl.user_id,
    'auto_played', COALESCE(p_timeout_auto, false),
    'last_move', v_last_move,
    'session', famo_private.arcade_ludo_session_json(v_s.id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.roll_arcade_ludo_internal(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 7. PUBLIC RPCs FOR STANDALONE ARCADE LUDO
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_arcade_ludo_session(
  p_mode text DEFAULT 'public',
  p_max_players integer DEFAULT 4,
  p_entry_cost integer DEFAULT 100,
  p_team_mode boolean DEFAULT false,
  p_game_variant text DEFAULT 'classic',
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
  v_team_mode boolean := COALESCE(p_team_mode, false) AND COALESCE(p_max_players, 4) = 4;
  v_variant text := CASE WHEN lower(btrim(COALESCE(p_game_variant, 'classic'))) = 'flash' THEN 'flash' ELSE 'classic' END;
  v_code text;
  v_wallet_coins integer;
  v_session public.arcade_ludo_sessions%rowtype;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_max_players NOT IN (2, 3, 4) THEN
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

  INSERT INTO public.arcade_ludo_sessions (
    mode, invite_code, created_by, max_players, entry_cost,
    team_mode, game_variant, status, is_staff_practice, player_count, auto_start_at
  )
  VALUES (
    v_mode, v_code, v_actor, p_max_players, v_cost,
    v_team_mode, v_variant, 'waiting', false, 0, NULL
  )
  RETURNING * INTO v_session;

  IF COALESCE(p_auto_join, true) THEN
    UPDATE public.wallets
    SET coins = coins - v_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor, 'arcade_ludo_stake', -v_cost, 'Arcade Ludo stake',
      jsonb_build_object('session_id', v_session.id, 'game_variant', v_variant)
    );

    INSERT INTO public.arcade_ludo_players (
      session_id, user_id, seat_number, color, team_key,
      piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
    )
    VALUES (
      v_session.id,
      v_actor,
      1,
      famo_private.ludo_seat_color(1, p_max_players),
      CASE WHEN v_team_mode THEN 'A' ELSE NULL END,
      -1, -1, -1, -1, 0, false, 0
    );

    UPDATE public.arcade_ludo_sessions
    SET player_count = 1
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN famo_private.arcade_ludo_session_json(v_session.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_arcade_ludo_session(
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
  v_s public.arcade_ludo_sessions%rowtype;
  v_clean_code text := NULLIF(upper(btrim(COALESCE(p_invite_code, ''))), '');
  v_count integer;
  v_seat integer := 1;
  v_wallet_coins integer;
  v_team_key text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_session_id IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_ludo_sessions
    WHERE id = p_session_id
    FOR UPDATE;
  ELSIF v_clean_code IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_ludo_sessions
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
     AND NOT EXISTS (SELECT 1 FROM public.arcade_ludo_invites ai WHERE ai.session_id = v_s.id AND ai.invitee_id = v_actor)
     AND COALESCE(v_clean_code, '') IS DISTINCT FROM upper(COALESCE(v_s.invite_code, '')) THEN
    RAISE EXCEPTION 'friends_invite_required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND user_id = v_actor AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_joined', true,
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.arcade_ludo_players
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
      v_actor, 'arcade_ludo_stake', -v_s.entry_cost, 'Arcade Ludo stake',
      jsonb_build_object('session_id', v_s.id, 'game_variant', v_s.game_variant)
    );
  END IF;

  SELECT s_num INTO v_seat
  FROM generate_series(1, v_s.max_players) s_num
  WHERE NOT EXISTS (
    SELECT 1 FROM public.arcade_ludo_players ap
    WHERE ap.session_id = v_s.id AND ap.seat_number = s_num AND ap.refunded_at IS NULL
  )
  ORDER BY s_num ASC
  LIMIT 1;

  v_team_key := CASE
    WHEN COALESCE(v_s.team_mode, false) THEN
      CASE WHEN v_seat IN (1, 3) THEN 'A' ELSE 'B' END
    ELSE NULL
  END;

  INSERT INTO public.arcade_ludo_players (
    session_id, user_id, seat_number, color, team_key,
    piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
  )
  VALUES (
    v_s.id,
    v_actor,
    v_seat,
    famo_private.ludo_seat_color(v_seat, v_s.max_players),
    v_team_key,
    -1, -1, -1, -1, 0, false, 0
  );

  v_count := v_count + 1;

  UPDATE public.arcade_ludo_sessions
  SET player_count = v_count,
      auto_start_at = CASE
        WHEN v_count >= v_s.max_players THEN clock_timestamp() + interval '4 seconds'
        ELSE NULL
      END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat,
    'player_count', v_count,
    'session', famo_private.arcade_ludo_session_json(v_s.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.quick_join_arcade_ludo(
  p_min_cost integer DEFAULT 100,
  p_max_cost integer DEFAULT 500,
  p_game_variant text DEFAULT NULL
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
  v_variant text := CASE
    WHEN lower(btrim(COALESCE(p_game_variant, ''))) IN ('classic', 'flash') THEN lower(btrim(p_game_variant))
    ELSE NULL
  END;
  v_cand uuid;
  v_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT s.id INTO v_cand
  FROM public.arcade_ludo_sessions s
  WHERE s.mode = 'public'
    AND s.status = 'waiting'
    AND NOT s.is_staff_practice
    AND s.player_count < s.max_players
    AND s.entry_cost BETWEEN v_min AND v_max
    AND (v_variant IS NULL OR s.game_variant = v_variant)
    AND NOT EXISTS (
      SELECT 1 FROM public.arcade_ludo_players ap
      WHERE ap.session_id = s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
    )
  ORDER BY s.player_count DESC, s.created_at ASC
  LIMIT 1
  FOR UPDATE OF s SKIP LOCKED;

  IF v_cand IS NOT NULL THEN
    v_res := public.join_arcade_ludo_session(v_cand, NULL);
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

CREATE OR REPLACE FUNCTION public.leave_arcade_ludo_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_ludo_sessions%rowtype;
  v_rem integer;
  v_next_host uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_leave_after_start');
  END IF;

  UPDATE public.arcade_ludo_players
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
      v_actor, 'arcade_ludo_refund', v_s.entry_cost, 'Left Arcade Ludo before start',
      jsonb_build_object('session_id', v_s.id)
    );
  END IF;

  SELECT COUNT(*) INTO v_rem
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  SELECT ap.user_id INTO v_next_host
  FROM public.arcade_ludo_players ap
  WHERE ap.session_id = v_s.id AND ap.refunded_at IS NULL
  ORDER BY ap.seat_number ASC
  LIMIT 1;

  UPDATE public.arcade_ludo_sessions
  SET player_count = v_rem,
      auto_start_at = NULL,
      created_by = CASE WHEN v_rem > 0 AND created_by = v_actor AND v_next_host IS NOT NULL THEN v_next_host ELSE created_by END,
      status = CASE WHEN v_rem = 0 THEN 'cancelled' ELSE status END,
      cancelled_at = CASE WHEN v_rem = 0 THEN clock_timestamp() ELSE cancelled_at END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_ludo_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_arcade_ludo_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_ludo_sessions%rowtype;
  v_pl record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.created_by <> v_actor AND NOT public.has_staff_permission(v_actor, 'can_manage_rewards') THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_s.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'replayed', true);
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_cancel_after_start');
  END IF;

  FOR v_pl IN
    SELECT user_id
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL
    ORDER BY user_id
    FOR UPDATE
  LOOP
    IF NOT v_s.is_staff_practice AND v_s.entry_cost > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_s.entry_cost,
          updated_at = clock_timestamp()
      WHERE user_id = v_pl.user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_pl.user_id, 'arcade_ludo_refund', v_s.entry_cost, 'Arcade Ludo cancelled',
        jsonb_build_object('session_id', v_s.id, 'actor_id', v_actor)
      );
    END IF;

    UPDATE public.arcade_ludo_players
    SET refunded_at = clock_timestamp()
    WHERE session_id = v_s.id AND user_id = v_pl.user_id AND refunded_at IS NULL;
  END LOOP;

  UPDATE public.arcade_ludo_sessions
  SET status = 'cancelled',
      player_count = 0,
      auto_start_at = NULL,
      cancelled_at = clock_timestamp()
  WHERE id = v_s.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_arcade_ludo_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_ludo_sessions%rowtype;
  v_cnt integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status = 'playing' THEN
    RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_ludo_session_json(v_s.id));
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_already_finished');
  END IF;

  SELECT COUNT(*) INTO v_cnt
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL;

  IF v_cnt < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'need_two_players');
  END IF;

  IF COALESCE(v_s.team_mode, false) AND v_cnt <> 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'team_requires_four_players');
  END IF;

  IF v_s.mode = 'friends' THEN
    IF v_s.created_by <> v_actor
       AND NOT (
         v_cnt >= v_s.max_players
         AND v_s.auto_start_at IS NOT NULL
         AND clock_timestamp() >= v_s.auto_start_at - interval '400 milliseconds'
       ) THEN
      RAISE EXCEPTION 'only_host_can_start_friends_round' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_s.mode = 'public' THEN
    IF v_cnt < v_s.max_players THEN
      RETURN jsonb_build_object('success', false, 'error', 'waiting_for_full_table');
    END IF;
    IF v_s.auto_start_at IS NOT NULL AND clock_timestamp() < v_s.auto_start_at - interval '400 milliseconds' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'countdown_in_progress',
        'session', famo_private.arcade_ludo_session_json(v_s.id)
      );
    END IF;
  END IF;

  v_s := famo_private.start_arcade_ludo_internal(v_s.id);
  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_ludo_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_arcade_ludo_teams(
  p_session_id uuid,
  p_assignments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_ludo_sessions%rowtype;
  v_count integer;
  v_item jsonb;
  v_pid uuid;
  v_seat integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.created_by <> v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_s.status <> 'waiting' OR NOT COALESCE(v_s.team_mode, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'teams_cannot_change_now');
  END IF;

  IF p_assignments IS NULL OR jsonb_typeof(p_assignments) <> 'array' THEN
    RAISE EXCEPTION 'invalid_team_assignments';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  IF jsonb_array_length(p_assignments) <> v_count
     OR (
       SELECT COUNT(DISTINCT COALESCE(NULLIF(x->>'id', ''), NULLIF(x->>'user_id', '')))
       FROM jsonb_array_elements(p_assignments) x
     ) <> v_count THEN
    RETURN jsonb_build_object('success', false, 'error', 'team_roster_changed');
  END IF;

  IF (SELECT COUNT(DISTINCT (x->>'seat')::int) FROM jsonb_array_elements(p_assignments) x) <> v_count
     OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_assignments) x
       WHERE x->>'seat' IS NULL OR (x->>'seat')::int NOT BETWEEN 1 AND 4
     ) THEN
    RAISE EXCEPTION 'invalid_seats';
  END IF;

  -- Validate every item resolves to a distinct active player in this session
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
    IF NULLIF(v_item->>'id', '') IS NOT NULL THEN
      SELECT id INTO v_pid
      FROM public.arcade_ludo_players
      WHERE id = (v_item->>'id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    ELSIF NULLIF(v_item->>'user_id', '') IS NOT NULL THEN
      SELECT id INTO v_pid
      FROM public.arcade_ludo_players
      WHERE user_id = (v_item->>'user_id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    ELSE
      v_pid := NULL;
    END IF;

    IF v_pid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_roster_changed');
    END IF;
  END LOOP;

  -- Pass 1: move seats to temporary 101..104 slots to preserve unique index cleanly
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
    v_seat := (v_item->>'seat')::int;
    IF NULLIF(v_item->>'id', '') IS NOT NULL THEN
      UPDATE public.arcade_ludo_players
      SET seat_number = 100 + v_seat
      WHERE id = (v_item->>'id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    ELSE
      UPDATE public.arcade_ludo_players
      SET seat_number = 100 + v_seat
      WHERE user_id = (v_item->>'user_id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    END IF;
  END LOOP;

  -- Pass 2: assign final seats, colors, and A/B teams
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
    v_seat := (v_item->>'seat')::int;
    IF NULLIF(v_item->>'id', '') IS NOT NULL THEN
      UPDATE public.arcade_ludo_players
      SET seat_number = v_seat,
          color = famo_private.ludo_seat_color(v_seat, 4),
          team_key = CASE WHEN v_seat IN (1, 3) THEN 'A' ELSE 'B' END
      WHERE id = (v_item->>'id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    ELSE
      UPDATE public.arcade_ludo_players
      SET seat_number = v_seat,
          color = famo_private.ludo_seat_color(v_seat, 4),
          team_key = CASE WHEN v_seat IN (1, 3) THEN 'A' ELSE 'B' END
      WHERE user_id = (v_item->>'user_id')::uuid AND session_id = v_s.id AND refunded_at IS NULL;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'session', famo_private.arcade_ludo_session_json(v_s.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.roll_arcade_ludo_dice(
  p_session_id uuid,
  p_timeout_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN famo_private.roll_arcade_ludo_internal(p_session_id, v_actor, COALESCE(p_timeout_auto, false));
END;
$function$;

CREATE OR REPLACE FUNCTION public.move_arcade_ludo_piece(
  p_session_id uuid,
  p_piece_number integer,
  p_timeout_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN famo_private.move_arcade_ludo_internal(p_session_id, v_actor, p_piece_number, COALESCE(p_timeout_auto, false), false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.resign_arcade_ludo_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_ludo_sessions%rowtype;
  v_player public.arcade_ludo_players%rowtype;
  v_active_count integer;
  v_team_a_count integer;
  v_team_b_count integer;
  v_winner_id uuid;
  v_total_players integer;
  v_total_coins integer;
  v_fee integer;
  v_winner_coins integer;
  v_next_turn uuid;
  v_team_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'playing' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'session_not_active',
      'session', famo_private.arcade_ludo_session_json(v_s.id)
    );
  END IF;

  SELECT * INTO v_player
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND user_id = v_actor
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
  END IF;

  UPDATE public.arcade_ludo_players
  SET left_at = clock_timestamp()
  WHERE id = v_player.id;

  IF COALESCE(v_s.team_mode, false) AND v_s.max_players = 4 THEN
    SELECT COUNT(*) INTO v_team_a_count
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = 'A';

    SELECT COUNT(*) INTO v_team_b_count
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL
      AND COALESCE(NULLIF(team_key, ''), CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = 'B';

    IF v_team_a_count = 0 AND v_team_b_count > 0 THEN
      v_team_res := famo_private.finish_arcade_ludo_team_internal(v_s.id, 'B', NULL, 'opponent_team_resigned');
      RETURN v_team_res || jsonb_build_object('resigned', true);
    END IF;
    IF v_team_b_count = 0 AND v_team_a_count > 0 THEN
      v_team_res := famo_private.finish_arcade_ludo_team_internal(v_s.id, 'A', NULL, 'opponent_team_resigned');
      RETURN v_team_res || jsonb_build_object('resigned', true);
    END IF;
    IF v_team_a_count = 0 AND v_team_b_count = 0 THEN
      UPDATE public.arcade_ludo_sessions
      SET status = 'finished', finished_at = clock_timestamp(), current_turn_user_id = NULL, last_roll = 0, extra_turns = 0
      WHERE id = v_s.id;
      RETURN jsonb_build_object(
        'success', true, 'resigned', true, 'game_ended', true,
        'winner_id', NULL, 'winner_team', NULL, 'winner_coins', 0,
        'session', famo_private.arcade_ludo_session_json(v_s.id)
      );
    END IF;
  ELSE
    SELECT COUNT(*) INTO v_active_count
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL;

    IF v_active_count <= 1 THEN
      IF v_active_count = 1 THEN
        SELECT user_id INTO v_winner_id
        FROM public.arcade_ludo_players
        WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL
        ORDER BY seat_number ASC LIMIT 1;

        SELECT COUNT(*) INTO v_total_players
        FROM public.arcade_ludo_players
        WHERE session_id = v_s.id AND refunded_at IS NULL;

        v_total_coins := COALESCE(v_s.entry_cost, 0) * COALESCE(v_total_players, 0);
        v_fee := (v_total_coins * COALESCE(v_s.platform_fee_percent, 10)) / 100;
        v_winner_coins := CASE
          WHEN v_s.is_staff_practice OR v_total_coins <= 0 THEN 0
          ELSE floor((v_total_coins::numeric * (100 - COALESCE(v_s.platform_fee_percent, 10))) / 100)::integer
        END;

        IF v_winner_coins > 0 AND v_winner_id IS NOT NULL THEN
          UPDATE public.wallets
          SET coins = coins + v_winner_coins,
              updated_at = clock_timestamp()
          WHERE user_id = v_winner_id;

          IF NOT FOUND THEN RAISE EXCEPTION 'winner_wallet_missing'; END IF;

          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_winner_id, 'arcade_ludo_winnings', v_winner_coins,
            'Arcade Ludo forfeit winnings',
            jsonb_build_object('session_id', v_s.id, 'total_coins', v_total_coins, 'platform_fee', v_fee, 'reason', 'opponent_resigned')
          );
        END IF;

        UPDATE public.arcade_ludo_sessions
        SET status = 'finished',
            winner_id = v_winner_id,
            winner_coins = v_winner_coins,
            finished_at = clock_timestamp(),
            current_turn_user_id = NULL,
            last_roll = 0,
            extra_turns = 0
        WHERE id = v_s.id;

        RETURN jsonb_build_object(
          'success', true, 'resigned', true, 'game_ended', true,
          'winner_id', v_winner_id, 'winner_coins', v_winner_coins,
          'session', famo_private.arcade_ludo_session_json(v_s.id)
        );
      ELSE
        UPDATE public.arcade_ludo_sessions
        SET status = 'finished', finished_at = clock_timestamp(), current_turn_user_id = NULL, last_roll = 0, extra_turns = 0
        WHERE id = v_s.id;
        RETURN jsonb_build_object(
          'success', true, 'resigned', true, 'game_ended', true,
          'winner_id', NULL, 'winner_coins', 0,
          'session', famo_private.arcade_ludo_session_json(v_s.id)
        );
      END IF;
    END IF;
  END IF;

  IF v_s.current_turn_user_id = v_actor THEN
    v_next_turn := famo_private.arcade_ludo_next_player_clockwise(
      v_s.id, v_player.seat_number, COALESCE(v_s.team_mode, false)
    );
    UPDATE public.arcade_ludo_sessions
    SET current_turn_user_id = v_next_turn,
        turn_started_at = clock_timestamp(),
        last_roll = 0,
        consecutive_sixes = 0,
        extra_turns = 0
    WHERE id = v_s.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'resigned', true,
    'game_ended', false,
    'session', famo_private.arcade_ludo_session_json(v_s.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_arcade_ludo_rematch(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old public.arcade_ludo_sessions%rowtype;
  v_existing public.arcade_ludo_sessions%rowtype;
  v_next public.arcade_ludo_sessions%rowtype;
  v_wallet_coins integer;
  v_code text;
  v_join_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_old.status <> 'finished' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_finished');
  END IF;

  IF v_old.mode = 'friends'
     AND v_old.created_by <> v_actor
     AND NOT EXISTS (SELECT 1 FROM public.arcade_ludo_players WHERE session_id = v_old.id AND user_id = v_actor)
     AND NOT EXISTS (SELECT 1 FROM public.arcade_ludo_invites WHERE session_id = v_old.id AND invitee_id = v_actor) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_old.rematch_session_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.arcade_ludo_sessions
    WHERE id = v_old.rematch_session_id;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'waiting' THEN
      IF v_existing.mode = 'friends' THEN
        INSERT INTO public.arcade_ludo_invites (session_id, inviter_id, invitee_id)
        VALUES (v_existing.id, v_existing.created_by, v_actor)
        ON CONFLICT (session_id, invitee_id) DO NOTHING;
      END IF;
      v_join_res := public.join_arcade_ludo_session(v_existing.id, v_existing.invite_code);
      RETURN v_join_res || jsonb_build_object('created_rematch', false);
    ELSIF v_existing.id IS NOT NULL AND v_existing.status = 'playing' THEN
      IF EXISTS (
        SELECT 1 FROM public.arcade_ludo_players
        WHERE session_id = v_existing.id AND user_id = v_actor AND refunded_at IS NULL
      ) THEN
        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', famo_private.arcade_ludo_session_json(v_existing.id)
        );
      END IF;
      RETURN jsonb_build_object('success', false, 'error', 'session_already_started');
    END IF;
  END IF;

  SELECT coins INTO v_wallet_coins
  FROM public.wallets
  WHERE user_id = v_actor
  FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < COALESCE(v_old.entry_cost, 100) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
  END IF;

  v_code := CASE
    WHEN v_old.mode = 'friends' THEN upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
    ELSE NULL
  END;

  INSERT INTO public.arcade_ludo_sessions (
    mode, invite_code, created_by, max_players, entry_cost, platform_fee_percent,
    team_mode, game_variant, status, is_staff_practice, player_count, auto_start_at, parent_session_id
  )
  VALUES (
    v_old.mode, v_code, v_actor, v_old.max_players, v_old.entry_cost, v_old.platform_fee_percent,
    COALESCE(v_old.team_mode, false), COALESCE(v_old.game_variant, 'classic'),
    'waiting', false, 1, NULL, v_old.id
  )
  RETURNING * INTO v_next;

  UPDATE public.wallets
  SET coins = coins - v_old.entry_cost,
      updated_at = clock_timestamp()
  WHERE user_id = v_actor;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_actor, 'arcade_ludo_stake', -v_old.entry_cost, 'Arcade Ludo rematch stake',
    jsonb_build_object('session_id', v_next.id, 'parent_session_id', v_old.id, 'game_variant', v_next.game_variant)
  );

  INSERT INTO public.arcade_ludo_players (
    session_id, user_id, seat_number, color, team_key,
    piece1, piece2, piece3, piece4, pieces_finished, has_captured, captures_count
  )
  VALUES (
    v_next.id,
    v_actor,
    1,
    famo_private.ludo_seat_color(1, v_next.max_players),
    CASE WHEN COALESCE(v_old.team_mode, false) THEN 'A' ELSE NULL END,
    -1, -1, -1, -1, 0, false, 0
  );

  UPDATE public.arcade_ludo_sessions
  SET rematch_session_id = v_next.id
  WHERE id = v_old.id;

  INSERT INTO public.arcade_ludo_invites (session_id, inviter_id, invitee_id)
  SELECT DISTINCT v_next.id, v_actor, ap.user_id
  FROM public.arcade_ludo_players ap
  WHERE ap.session_id = v_old.id
    AND ap.refunded_at IS NULL
    AND ap.user_id <> v_actor
  ON CONFLICT (session_id, invitee_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'created_rematch', true,
    'session', famo_private.arcade_ludo_session_json(v_next.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.invite_friend_to_arcade_ludo(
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
  v_s public.arcade_ludo_sessions%rowtype;
  v_actor_name text;
  v_variant_label text;
BEGIN
  IF v_actor IS NULL OR p_friend_id IS NULL OR p_friend_id = v_actor THEN
    RAISE EXCEPTION 'invalid_invite_target' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_ludo_sessions
  WHERE id = p_session_id;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_unavailable');
  END IF;

  IF v_s.created_by <> v_actor AND NOT EXISTS (
    SELECT 1 FROM public.arcade_ludo_players ap
    WHERE ap.session_id = v_s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.arcade_ludo_invites (session_id, inviter_id, invitee_id)
  VALUES (v_s.id, v_actor, p_friend_id)
  ON CONFLICT (session_id, invitee_id) DO NOTHING;

  SELECT COALESCE(name, 'Friend') INTO v_actor_name
  FROM public.profiles WHERE id = v_actor;

  v_variant_label := CASE WHEN v_s.game_variant = 'flash' THEN 'Ludo Flash' ELSE 'Ludo' END;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
  VALUES (
    p_friend_id,
    v_actor,
    'system_notice',
    'arcade_ludo',
    NULL,
    v_actor_name || ' invited you to ' || v_variant_label || ' (' || v_s.entry_cost || ' Coins)' ||
      CASE WHEN v_s.invite_code IS NOT NULL THEN ' · #' || v_s.invite_code ELSE '' END
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_arcade_ludo_lobby(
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
  FOR v_rec IN
    SELECT id, mode, status, max_players, started_at, turn_started_at, auto_start_at, player_count, created_at
    FROM public.arcade_ludo_sessions
    WHERE NOT is_staff_practice
      AND status IN ('waiting', 'playing')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_rec.status = 'playing'
       AND clock_timestamp() >= COALESCE(v_rec.turn_started_at, v_rec.started_at, v_rec.created_at) + interval '16 seconds' THEN
      PERFORM famo_private.roll_arcade_ludo_internal(v_rec.id, NULL, true);
    ELSIF v_rec.status = 'waiting' AND v_rec.player_count >= v_rec.max_players THEN
      IF v_rec.auto_start_at IS NOT NULL AND clock_timestamp() >= v_rec.auto_start_at THEN
        PERFORM famo_private.start_arcade_ludo_internal(v_rec.id);
      ELSIF v_rec.mode = 'public' AND v_rec.auto_start_at IS NULL THEN
        UPDATE public.arcade_ludo_sessions
        SET auto_start_at = clock_timestamp() + interval '4 seconds'
        WHERE id = v_rec.id;
      END IF;
    ELSIF v_rec.status = 'waiting' AND v_rec.created_at < clock_timestamp() - interval '6 hours' THEN
      FOR v_pl IN
        SELECT ap.user_id, s.entry_cost, s.is_staff_practice
        FROM public.arcade_ludo_players ap
        JOIN public.arcade_ludo_sessions s ON s.id = ap.session_id
        WHERE ap.session_id = v_rec.id AND ap.refunded_at IS NULL
      LOOP
        IF NOT v_pl.is_staff_practice AND v_pl.entry_cost > 0 THEN
          UPDATE public.wallets
          SET coins = coins + v_pl.entry_cost,
              updated_at = clock_timestamp()
          WHERE user_id = v_pl.user_id;

          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_pl.user_id, 'arcade_ludo_refund', v_pl.entry_cost, 'Arcade Ludo expired',
            jsonb_build_object('session_id', v_rec.id)
          );
        END IF;

        UPDATE public.arcade_ludo_players
        SET refunded_at = clock_timestamp()
        WHERE session_id = v_rec.id
          AND user_id = v_pl.user_id
          AND refunded_at IS NULL;
      END LOOP;

      UPDATE public.arcade_ludo_sessions
      SET status = 'cancelled',
          cancelled_at = clock_timestamp(),
          player_count = 0,
          auto_start_at = NULL
      WHERE id = v_rec.id;
    END IF;
  END LOOP;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_status DESC, sort_players DESC, sort_ts DESC), '[]'::jsonb)
  INTO v_public
  FROM (
    SELECT
      (s.status = 'waiting') AS sort_status,
      s.player_count AS sort_players,
      s.created_at AS sort_ts,
      famo_private.arcade_ludo_session_json(s.id) AS row_json
    FROM public.arcade_ludo_sessions s
    WHERE NOT s.is_staff_practice
      AND s.mode = 'public'
      AND (s.status IN ('waiting', 'playing') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '30 seconds'))
    ORDER BY (s.status = 'waiting') DESC, s.player_count DESC, s.created_at DESC
    LIMIT 30
  ) pq;

  IF v_actor IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_ts DESC), '[]'::jsonb)
    INTO v_friends
    FROM (
      SELECT
        s.created_at AS sort_ts,
        famo_private.arcade_ludo_session_json(s.id) AS row_json
      FROM public.arcade_ludo_sessions s
      WHERE NOT s.is_staff_practice
        AND s.mode = 'friends'
        AND (s.status IN ('waiting', 'playing') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '30 seconds'))
        AND (
          s.created_by = v_actor
          OR EXISTS (SELECT 1 FROM public.arcade_ludo_players ap WHERE ap.session_id = s.id AND ap.user_id = v_actor)
          OR EXISTS (SELECT 1 FROM public.arcade_ludo_invites ai WHERE ai.session_id = s.id AND ai.invitee_id = v_actor)
        )
      ORDER BY s.created_at DESC
      LIMIT 20
    ) fq;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'invite_id', ai.id,
      'session_id', s.id,
      'invite_code', s.invite_code,
      'mode', s.mode,
      'is_rematch', (s.parent_session_id IS NOT NULL),
      'team_mode', s.team_mode,
      'game_variant', s.game_variant,
      'entry_cost', s.entry_cost,
      'max_players', s.max_players,
      'player_count', s.player_count,
      'inviter_id', ai.inviter_id,
      'inviter_name', COALESCE(ip.name, 'Player'),
      'inviter_avatar', ip.avatar_url,
      'created_at', ai.created_at
    ) ORDER BY ai.created_at DESC), '[]'::jsonb)
    INTO v_invites
    FROM public.arcade_ludo_invites ai
    JOIN public.arcade_ludo_sessions s ON s.id = ai.session_id
    LEFT JOIN public.profiles ip ON ip.id = ai.inviter_id
    WHERE ai.invitee_id = v_actor
      AND s.status = 'waiting'
      AND NOT s.is_staff_practice;
  ELSE
    v_friends := '[]'::jsonb;
    v_invites := '[]'::jsonb;
  END IF;

  IF p_focus_session_id IS NOT NULL OR v_clean_code IS NOT NULL THEN
    SELECT famo_private.arcade_ludo_session_json(s.id)
    INTO v_focused
    FROM public.arcade_ludo_sessions s
    WHERE NOT s.is_staff_practice
      AND (
        (p_focus_session_id IS NOT NULL AND s.id = p_focus_session_id)
        OR (v_clean_code IS NOT NULL AND s.status IN ('waiting', 'playing') AND upper(s.invite_code) = v_clean_code)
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

REVOKE ALL ON FUNCTION
  public.create_arcade_ludo_session(text, integer, integer, boolean, text, boolean),
  public.join_arcade_ludo_session(uuid, text),
  public.quick_join_arcade_ludo(integer, integer, text),
  public.leave_arcade_ludo_session(uuid),
  public.cancel_arcade_ludo_session(uuid),
  public.start_arcade_ludo_session(uuid),
  public.set_arcade_ludo_teams(uuid, jsonb),
  public.roll_arcade_ludo_dice(uuid, boolean),
  public.move_arcade_ludo_piece(uuid, integer, boolean),
  public.resign_arcade_ludo_session(uuid),
  public.request_arcade_ludo_rematch(uuid),
  public.invite_friend_to_arcade_ludo(uuid, uuid),
  public.list_arcade_ludo_lobby(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_arcade_ludo_session(text, integer, integer, boolean, text, boolean),
  public.join_arcade_ludo_session(uuid, text),
  public.quick_join_arcade_ludo(integer, integer, text),
  public.leave_arcade_ludo_session(uuid),
  public.cancel_arcade_ludo_session(uuid),
  public.start_arcade_ludo_session(uuid),
  public.set_arcade_ludo_teams(uuid, jsonb),
  public.roll_arcade_ludo_dice(uuid, boolean),
  public.move_arcade_ludo_piece(uuid, integer, boolean),
  public.resign_arcade_ludo_session(uuid),
  public.request_arcade_ludo_rematch(uuid),
  public.invite_friend_to_arcade_ludo(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.list_arcade_ludo_lobby(uuid, text) TO anon, authenticated;

-- ============================================================================
-- 8. GLOBAL LEADERBOARD: INCLUDE STANDALONE ARCADE LUDO + 2v2 TEAMMATE CREDITS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_games_arcade_leaderboard(
  p_period text DEFAULT '7d',
  p_limit integer DEFAULT 25
)
RETURNS TABLE (
  rank integer,
  user_id uuid,
  profile_id bigint,
  name text,
  avatar_url text,
  wins_count bigint,
  rounds_played bigint,
  coins_won bigint,
  arcade_points bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH cutoff AS (
    SELECT CASE lower(COALESCE(p_period, '7d'))
      WHEN '24h' THEN clock_timestamp() - interval '24 hours'
      WHEN 'all' THEN '-infinity'::timestamptz
      ELSE clock_timestamp() - interval '7 days'
    END AS since_ts
  ),
  events AS (
    -- Arcade Spin winners
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_spin_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Spin non-winner participants
    SELECT ap.user_id AS uid, COALESCE(s.started_at, s.finished_at, s.created_at) AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_spin_players ap
    JOIN public.arcade_spin_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND ap.refunded_at IS NULL
      AND ap.user_id IS DISTINCT FROM s.winner_id AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Race winners
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_race_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Race non-winner participants
    SELECT ap.user_id AS uid, COALESCE(s.started_at, s.finished_at, s.created_at) AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_race_players ap
    JOIN public.arcade_race_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND ap.refunded_at IS NULL
      AND ap.user_id IS DISTINCT FROM s.winner_id AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Ludo solo winners
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_ludo_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice
      AND (NOT COALESCE(s.team_mode, false) OR s.winner_team IS NULL)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Ludo 2v2 team winners (credits every active winning teammate!)
    SELECT ap.user_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_ludo_players ap
    JOIN public.arcade_ludo_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice
      AND COALESCE(s.team_mode, false) = true AND s.winner_team IS NOT NULL
      AND ap.refunded_at IS NULL AND ap.left_at IS NULL
      AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = s.winner_team
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Arcade Ludo non-winner participants
    SELECT ap.user_id AS uid, COALESCE(s.started_at, s.finished_at, s.created_at) AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_ludo_players ap
    JOIN public.arcade_ludo_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND ap.refunded_at IS NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
      AND NOT (
        (COALESCE(s.team_mode, false) = true AND s.winner_team IS NOT NULL AND ap.left_at IS NULL
          AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = s.winner_team)
        OR ((NOT COALESCE(s.team_mode, false) OR s.winner_team IS NULL) AND ap.user_id = s.winner_id)
      )
    UNION ALL
    -- Room Spin winners
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_spin_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Room Race winners
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_race_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Room Ludo solo winners
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_ludo_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false)
      AND (NOT COALESCE(s.team_mode, false) OR s.winner_team IS NULL)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Room Ludo 2v2 team winners (credits every active winning teammate!)
    SELECT lp.user_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_ludo_players lp
    JOIN public.room_ludo_sessions s ON s.id = lp.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false)
      AND COALESCE(s.team_mode, false) = true AND s.winner_team IS NOT NULL
      AND lp.refunded_at IS NULL AND lp.left_at IS NULL
      AND COALESCE(NULLIF(lp.team_key, ''), CASE WHEN lp.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = s.winner_team
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    -- Room Trivia winners
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_trivia_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
  ),
  eligible AS (
    SELECT e.*
    FROM events e
    JOIN public.profiles p ON p.id = e.uid
    WHERE NOT famo_private.is_demo_visitor_account(p.id)
      AND COALESCE(p.is_blocked, false) = false
      AND staff_fairness_lab.non_level_competitive_eligible(p.id, e.ev_at)
  ),
  agg AS (
    SELECT
      uid,
      SUM(wins)::bigint AS wins_count,
      SUM(plays)::bigint AS rounds_played,
      SUM(coins)::bigint AS coins_won,
      SUM(pts)::bigint AS arcade_points
    FROM eligible
    GROUP BY uid
    HAVING SUM(pts) > 0
  )
  SELECT
    (row_number() OVER (ORDER BY a.arcade_points DESC, a.coins_won DESC, a.wins_count DESC, a.uid))::integer AS rank,
    a.uid AS user_id,
    pr.profile_id,
    COALESCE(pr.name, 'Player') AS name,
    pr.avatar_url,
    a.wins_count,
    a.rounds_played,
    a.coins_won,
    a.arcade_points
  FROM agg a
  JOIN public.profiles pr ON pr.id = a.uid
  ORDER BY rank ASC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 25)));
$function$;

REVOKE ALL ON FUNCTION public.get_games_arcade_leaderboard(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_games_arcade_leaderboard(text, integer) TO anon, authenticated;

-- Verify staff fairness policy invariants remain 100% intact
SELECT famo_competitions.require_staff_policy();

NOTIFY pgrst, 'reload schema';

COMMIT;

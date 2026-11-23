-- Phase 10.25: Ludo non-team seat compaction on waiting leave & early start
-- Guarantees that starting with 2 players (including 2/4 or 2/3 tables) compacts
-- seats to 1..N, updates max_players = v_effective_max, and refreshes colors cleanly
-- so opponents always occupy diagonally opposite corners (Red #ef4444 vs Amber #f59e0b).

BEGIN;
SET LOCAL lock_timeout = '5s';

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
  v_is_team boolean;
  v_effective_max integer;
  v_offset integer;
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

  IF p_game = 'ludo' THEN
    v_is_team := COALESCE((v_session->>'team_mode')::boolean, false);
    v_effective_max := CASE WHEN v_is_team THEN 4 ELSE LEAST(GREATEST(v_count, 2), 4) END;
    v_variant := CASE WHEN lower(COALESCE(v_session->>'game_variant', 'classic')) = 'flash' THEN 'flash' ELSE 'classic' END;
    v_p1_init := CASE WHEN v_variant = 'flash' THEN 0 ELSE -1 END;

    IF NOT v_is_team THEN
      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
      INTO v_offset
      FROM public.room_ludo_players
      WHERE session_id = p_session_id
        AND refunded_at IS NULL;

      UPDATE public.room_ludo_players
      SET seat_number = seat_number + v_offset
      WHERE session_id = p_session_id
        AND refunded_at IS NULL;

      WITH ordered AS (
        SELECT
          id,
          (row_number() OVER (ORDER BY (left_at IS NOT NULL) ASC, seat_number ASC, joined_at ASC, id ASC))::integer AS rn
        FROM public.room_ludo_players
        WHERE session_id = p_session_id
          AND refunded_at IS NULL
      )
      UPDATE public.room_ludo_players rp
      SET seat_number = ordered.rn,
          color = famo_private.ludo_seat_color(ordered.rn, v_effective_max)
      FROM ordered
      WHERE rp.id = ordered.id;
    END IF;

    SELECT user_id INTO v_first
    FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND left_at IS NULL
    ORDER BY seat_number ASC
    LIMIT 1;

    UPDATE public.room_ludo_players
    SET piece1 = v_p1_init,
        piece2 = -1,
        piece3 = -1,
        piece4 = -1,
        pieces_finished = 0,
        has_captured = false,
        captures_count = 0,
        team_key = CASE
          WHEN v_is_team THEN
            CASE WHEN seat_number IN (1, 3) THEN 'A' ELSE 'B' END
          ELSE NULL
        END
    WHERE session_id = p_session_id
      AND refunded_at IS NULL
      AND left_at IS NULL;

    UPDATE public.room_ludo_sessions
    SET status = 'playing',
        max_players = v_effective_max,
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
    EXECUTE format('SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL AND left_at IS NULL ORDER BY seat_number LIMIT 1', 'room_' || p_game || '_players')
      INTO v_first USING p_session_id;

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
  v_is_team boolean;
  v_effective_max integer;
  v_offset integer;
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

  v_is_team := COALESCE(v_s.team_mode, false);
  v_effective_max := CASE WHEN v_is_team THEN 4 ELSE LEAST(GREATEST(v_cnt, 2), 4) END;
  v_p1_init := CASE WHEN lower(COALESCE(v_s.game_variant, 'classic')) = 'flash' THEN 0 ELSE -1 END;

  IF NOT v_is_team THEN
    SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
    INTO v_offset
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL;

    UPDATE public.arcade_ludo_players
    SET seat_number = seat_number + v_offset
    WHERE session_id = v_s.id
      AND refunded_at IS NULL;

    WITH ordered AS (
      SELECT
        id,
        (row_number() OVER (ORDER BY (left_at IS NOT NULL) ASC, seat_number ASC, joined_at ASC, id ASC))::integer AS rn
      FROM public.arcade_ludo_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
    )
    UPDATE public.arcade_ludo_players ap
    SET seat_number = ordered.rn,
        color = famo_private.ludo_seat_color(ordered.rn, v_effective_max)
    FROM ordered
    WHERE ap.id = ordered.id;
  END IF;

  UPDATE public.arcade_ludo_players
  SET piece1 = v_p1_init,
      piece2 = -1,
      piece3 = -1,
      piece4 = -1,
      pieces_finished = 0,
      has_captured = false,
      captures_count = 0,
      team_key = CASE
        WHEN v_is_team THEN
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
      max_players = v_effective_max,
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


CREATE OR REPLACE FUNCTION famo_private.leave_ludo_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_session public.room_ludo_sessions%rowtype;
  v_offset integer;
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

    SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
    INTO v_offset
    FROM public.room_ludo_players
    WHERE session_id = p_session_id
      AND refunded_at IS NULL;

    UPDATE public.room_ludo_players
    SET seat_number = seat_number + v_offset
    WHERE session_id = p_session_id
      AND refunded_at IS NULL;

    WITH ordered AS (
      SELECT
        id,
        (row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC))::integer AS rn
      FROM public.room_ludo_players
      WHERE session_id = p_session_id
        AND refunded_at IS NULL
    )
    UPDATE public.room_ludo_players rp
    SET seat_number = ordered.rn,
        color = famo_private.ludo_seat_color(ordered.rn, v_session.max_players),
        team_key = CASE
          WHEN COALESCE(v_session.team_mode, false) THEN
            CASE WHEN ordered.rn IN (1, 3) THEN 'A' ELSE 'B' END
          ELSE NULL
        END
    FROM ordered
    WHERE rp.id = ordered.id;

    RETURN jsonb_build_object('success', true, 'mode', 'refund');
  END IF;

  IF v_session.status = 'playing' THEN
    RETURN famo_private.resign_ludo_game(p_session_id, p_user_id);
  END IF;

  RETURN jsonb_build_object('success', false, 'error', 'Cannot leave now');
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.leave_ludo_session(uuid, uuid) FROM PUBLIC, anon, authenticated;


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
  v_offset integer;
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

  SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
  INTO v_offset
  FROM public.arcade_ludo_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL;

  UPDATE public.arcade_ludo_players
  SET seat_number = seat_number + v_offset
  WHERE session_id = v_s.id
    AND refunded_at IS NULL;

  WITH ordered AS (
    SELECT
      id,
      (row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC))::integer AS rn
    FROM public.arcade_ludo_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
  )
  UPDATE public.arcade_ludo_players ap
  SET seat_number = ordered.rn,
      color = famo_private.ludo_seat_color(ordered.rn, v_s.max_players),
      team_key = CASE
        WHEN COALESCE(v_s.team_mode, false) THEN
          CASE WHEN ordered.rn IN (1, 3) THEN 'A' ELSE 'B' END
        ELSE NULL
      END
  FROM ordered
  WHERE ap.id = ordered.id;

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

REVOKE ALL ON FUNCTION public.leave_arcade_ludo_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_arcade_ludo_session(uuid) TO authenticated;

DO $policy$
BEGIN
  IF to_regprocedure('famo_competitions.require_staff_policy()') IS NOT NULL THEN
    PERFORM famo_competitions.require_staff_policy();
  END IF;
END $policy$;

NOTIFY pgrst, 'reload schema';

COMMIT;

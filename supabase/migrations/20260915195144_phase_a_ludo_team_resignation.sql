-- Approved Phase A correction: keep playing while both teams still have players.
-- Existing payout formulas and historical sessions are unchanged.
-- This review unit does not replace the pending full Ludo authority hardening.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.resign_ludo_game(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_session record;
  v_player record;
  v_active_count integer := 0;
  v_winner_id uuid := null;
  v_next_turn_user_id uuid := null;
  v_total_players integer := 0;
  v_total_prize integer := 0;
  v_team_a_count integer := 0;
  v_team_b_count integer := 0;
BEGIN
  SELECT * INTO v_session FROM public.room_ludo_sessions
  WHERE id = p_session_id AND status = 'playing' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not active');
  END IF;

  SELECT * INTO v_player FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  UPDATE public.room_ludo_players SET left_at = now()
  WHERE session_id = p_session_id AND user_id = p_user_id;

  -- Team mode
  IF COALESCE(v_session.team_mode, false) = true AND v_session.max_players = 4 THEN
    SELECT COUNT(*) INTO v_team_a_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL AND seat_number IN (1,3);
    SELECT COUNT(*) INTO v_team_b_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL AND seat_number IN (2,4);

    IF v_team_a_count = 0 AND v_team_b_count > 0 THEN
      RETURN public.finish_ludo_team_game(p_session_id, 'B');
    END IF;
    IF v_team_b_count = 0 AND v_team_a_count > 0 THEN
      RETURN public.finish_ludo_team_game(p_session_id, 'A');
    END IF;
    -- Only terminate without a winner when both teams are empty.
    IF v_team_a_count = 0 AND v_team_b_count = 0 THEN
    UPDATE public.room_ludo_sessions
    SET status = 'finished', current_turn_user_id = null, finished_at = now()
    WHERE id = p_session_id;
    RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', null, 'winner_coins', 0);
    END IF;

  ELSE
    -- Classic mode
    SELECT COUNT(*) INTO v_active_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL;

    -- 1 player left = they win
    IF v_active_count = 1 THEN
      SELECT user_id INTO v_winner_id FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL LIMIT 1;

      SELECT COUNT(*) INTO v_total_players FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL;

      IF COALESCE(v_session.entry_cost, 0) > 0 THEN
        v_total_prize := floor((v_session.entry_cost * v_total_players)::numeric * 0.9);
        UPDATE public.wallets SET coins = coins + v_total_prize WHERE user_id = v_winner_id;
      END IF;

      UPDATE public.room_ludo_sessions
      SET status = 'finished', winner_id = v_winner_id,
          winner_coins = v_total_prize, current_turn_user_id = null, finished_at = now()
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'resigned', true, 'game_ended', true,
        'winner_id', v_winner_id::text, 'winner_coins', v_total_prize
      );
    END IF;

    -- 0 players left = no winner, just close
    IF v_active_count = 0 THEN
      UPDATE public.room_ludo_sessions
      SET status = 'finished', current_turn_user_id = null, finished_at = now()
      WHERE id = p_session_id;
      RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', null, 'winner_coins', 0);
    END IF;
  END IF;

  -- Game continues — pass turn if this player had it
  IF v_session.current_turn_user_id = p_user_id THEN
    v_next_turn_user_id := _ludo_next_player_clockwise(
      p_session_id, v_player.seat_number,
      COALESCE(v_session.max_players, 4),
      COALESCE(v_session.team_mode, false)
    );
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_turn_user_id, last_roll = 0,
        display_roll = 0, display_roll_user_id = null
    WHERE id = p_session_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', false);
END;
$function$
;
COMMIT;

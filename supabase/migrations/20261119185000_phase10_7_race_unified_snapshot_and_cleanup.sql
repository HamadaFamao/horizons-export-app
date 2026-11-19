-- Phase 10.7: Unified in-room Snakes & Ladders (RaceGame) play across all accounts,
-- departed non-creator seat release/refund, and single-roundtrip get_room_race_snapshot RPC.

BEGIN;

-- 1. Unify in-room Snakes & Ladders across all accounts (matching Spin Wheel Phase 10.5).
--    Preserves phase_a_legacy_race_review, trg_guard_game_payout_spoofing, staff_fairness_lab.*, and profiles.staff_fairness_history.
DROP TRIGGER IF EXISTS staff_practice_session ON public.room_race_sessions;
DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public.room_race_players;

-- 2. Extend famo_private.cleanup_room_games_on_departure to also refund/release left non-creator players from waiting Race rounds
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
            SELECT 1
            FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id
              AND lp.user_id = p_departed_user_id
              AND lp.left_at IS NULL
              AND COALESCE(lp.is_banned, false) = false
          )
        )
        OR s.created_at < v_now - interval '25 minutes'
        OR NOT EXISTS (
          SELECT 1
          FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id
            AND lp.left_at IS NULL
            AND COALESCE(lp.is_banned, false) = false
        )
        OR (
          s.created_at < v_now - interval '15 seconds'
          AND (
            NOT EXISTS (
              SELECT 1
              FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id
                AND lp.user_id = s.created_by
                AND lp.left_at IS NULL
                AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
            OR NOT EXISTS (
              SELECT 1
              FROM public.live_room_participants lp
              WHERE lp.room_id = s.room_id
                AND lp.left_at IS NULL
                AND COALESCE(lp.is_banned, false) = false
                AND COALESCE(lp.last_seen_at, lp.joined_at) > v_now - interval '3 minutes'
            )
          )
        )
      )
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_p IN
      SELECT id, user_id
      FROM public.room_spin_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
      ORDER BY user_id
      FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets
        SET coins = coins + v_s.entry_cost,
            updated_at = v_now
        WHERE user_id = v_p.user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_p.user_id,
            'spin_refund',
            v_s.entry_cost,
            'Spin auto-cancelled after room exit or inactivity',
            jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id)
          );
        END IF;
      END IF;

      UPDATE public.room_spin_players
      SET refunded_at = v_now
      WHERE id = v_p.id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_spin_sessions
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, v_now)
    WHERE id = v_s.id;
  END LOOP;

  -- 3b. Refund & release seat when a non-creator player leaves a waiting Spin round
  IF p_departed_user_id IS NOT NULL THEN
    FOR v_s IN
      SELECT s.*
      FROM public.room_spin_sessions s
      WHERE s.status = 'waiting'
        AND (p_room_id IS NULL OR s.room_id = p_room_id)
        AND NOT EXISTS (
          SELECT 1
          FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id
            AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL
            AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1
          FROM public.room_spin_players sp
          WHERE sp.session_id = s.id
            AND sp.user_id = p_departed_user_id
            AND sp.refunded_at IS NULL
        )
      FOR UPDATE SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets
        SET coins = coins + v_s.entry_cost,
            updated_at = v_now
        WHERE user_id = p_departed_user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            p_departed_user_id,
            'spin_refund',
            v_s.entry_cost,
            'Spin seat refunded after leaving room',
            jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id)
          );
        END IF;
      END IF;

      DELETE FROM public.room_spin_players
      WHERE session_id = v_s.id
        AND user_id = p_departed_user_id
        AND refunded_at IS NULL;

      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
      INTO v_offset
      FROM public.room_spin_players
      WHERE session_id = v_s.id;

      UPDATE public.room_spin_players
      SET seat_number = seat_number + v_offset
      WHERE session_id = v_s.id;

      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC)::integer AS rn
        FROM public.room_spin_players
        WHERE session_id = v_s.id
          AND refunded_at IS NULL
      )
      UPDATE public.room_spin_players sp
      SET seat_number = ordered.rn
      FROM ordered
      WHERE sp.id = ordered.id
        AND sp.seat_number IS DISTINCT FROM ordered.rn;
    END LOOP;
  END IF;

  -- 3c-1. Cancel & refund orphaned waiting Race sessions (never touching legacy_manual_review)
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_race_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.status = 'waiting'
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.board_game_finality bf
        WHERE bf.game = 'race' AND bf.session_id = s.id
      )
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
      SELECT id, user_id
      FROM public.room_race_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id
      FOR UPDATE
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

    UPDATE public.room_race_sessions
    SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, v_now)
    WHERE id = v_s.id;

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
        AND NOT EXISTS (
          SELECT 1 FROM famo_private.board_game_finality bf
          WHERE bf.game = 'race' AND bf.session_id = s.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id
            AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL
            AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1 FROM public.room_race_players rp
          WHERE rp.session_id = s.id
            AND rp.user_id = p_departed_user_id
            AND rp.refunded_at IS NULL
        )
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets
        SET coins = coins + v_s.entry_cost,
            updated_at = v_now
        WHERE user_id = p_departed_user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            p_departed_user_id,
            'race_refund',
            v_s.entry_cost,
            'Race seat refunded after leaving room',
            jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id)
          );
        END IF;
      END IF;

      DELETE FROM public.room_race_players
      WHERE session_id = v_s.id
        AND user_id = p_departed_user_id
        AND refunded_at IS NULL;

      SELECT GREATEST(1000, COALESCE(MAX(seat_number), 0) + 100)
      INTO v_offset
      FROM public.room_race_players
      WHERE session_id = v_s.id;

      UPDATE public.room_race_players
      SET seat_number = seat_number + v_offset
      WHERE session_id = v_s.id;

      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY seat_number ASC, joined_at ASC, id ASC)::integer AS rn
        FROM public.room_race_players
        WHERE session_id = v_s.id
          AND refunded_at IS NULL
      )
      UPDATE public.room_race_players rp
      SET seat_number = ordered.rn
      FROM ordered
      WHERE rp.id = ordered.id
        AND rp.seat_number IS DISTINCT FROM ordered.rn;
    END LOOP;
  END IF;

  -- 3c-2. Cancel & refund orphaned waiting Ludo sessions
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_ludo_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.status = 'waiting'
      AND (p_room_id IS NULL OR s.room_id = p_room_id)
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.board_game_finality bf
        WHERE bf.game = 'ludo' AND bf.session_id = s.id
      )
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
      SELECT id, user_id
      FROM public.room_ludo_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id
      FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = v_p.user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (v_p.user_id, 'ludo_refund', v_s.entry_cost, 'Ludo auto-cancelled on room exit', jsonb_build_object('session_id', v_s.id));
        END IF;
      END IF;
      UPDATE public.room_ludo_players SET refunded_at = v_now WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_ludo_sessions
    SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, v_now)
    WHERE id = v_s.id;

    v_actor := COALESCE(p_departed_user_id, v_s.created_by, v_s.room_owner_id);
    IF v_actor IS NOT NULL THEN
      INSERT INTO famo_private.board_game_finality (game, session_id, actor_id, result)
      VALUES ('ludo', v_s.id, v_actor, jsonb_build_object('success', true, 'reason', 'room_exit_cleanup'))
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  -- 3c-3. Cancel & refund orphaned waiting Trivia sessions (room_trivia_sessions allows waiting|active|finished)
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
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.trivia_financial_finality ff
        WHERE ff.session_id = s.id
      )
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
      SELECT id, user_id
      FROM public.room_trivia_players
      WHERE session_id = v_s.id AND refunded_at IS NULL
      ORDER BY user_id
      FOR UPDATE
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

    UPDATE public.room_trivia_sessions
    SET status = 'finished', finished_at = COALESCE(finished_at, v_now)
    WHERE id = v_s.id;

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

-- 3. Single-roundtrip snapshot RPC for Snakes & Ladders inside LiveRoom
CREATE OR REPLACE FUNCTION public.get_room_race_snapshot(
  p_room_id uuid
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

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, NULL);

  SELECT to_jsonb(s)
  INTO v_session
  FROM public.room_race_sessions s
  WHERE s.room_id = p_room_id
    AND s.status IN ('waiting', 'playing')
  ORDER BY (NOT COALESCE(s.is_staff_practice, false)) DESC, s.created_at DESC
  LIMIT 1;

  IF v_session IS NULL THEN
    RETURN jsonb_build_object('session', NULL, 'players', '[]'::jsonb);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', rp.id,
        'session_id', rp.session_id,
        'user_id', rp.user_id,
        'seat_number', rp.seat_number,
        'position', rp.position,
        'color', rp.color,
        'last_roll', rp.last_roll,
        'team_key', rp.team_key,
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
  FROM public.room_race_players rp
  LEFT JOIN public.profiles pr ON pr.id = rp.user_id
  WHERE rp.session_id = (v_session->>'id')::uuid
    AND rp.refunded_at IS NULL;

  RETURN jsonb_build_object(
    'session', v_session,
    'players', COALESCE(v_players, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_room_race_snapshot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_race_snapshot(uuid) TO authenticated;

COMMIT;

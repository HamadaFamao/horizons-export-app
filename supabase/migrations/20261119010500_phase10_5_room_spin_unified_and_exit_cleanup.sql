-- Phase 10.5: Unified in-room Spin Wheel play, room exit auto-cleanup,
-- and live room active game summary hardening.

BEGIN;

-- 1. Cancel and refund all currently stuck open room_spin_sessions (including bb5806b4-ad16-48a4-9ed6-001f49803069)
DO $$
DECLARE
  v_s record;
  v_p record;
BEGIN
  FOR v_s IN
    SELECT *
    FROM public.room_spin_sessions
    WHERE status IN ('waiting', 'spinning')
    ORDER BY created_at ASC
    FOR UPDATE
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
            updated_at = clock_timestamp()
        WHERE user_id = v_p.user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_p.user_id,
            'spin_refund',
            v_s.entry_cost,
            'Spin cancelled during Phase 10.5 cleanup',
            jsonb_build_object('session_id', v_s.id, 'reason', 'phase10_5_cleanup')
          );
        END IF;
      END IF;

      UPDATE public.room_spin_players
      SET refunded_at = clock_timestamp()
      WHERE id = v_p.id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_spin_sessions
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, clock_timestamp())
    WHERE id = v_s.id;
  END LOOP;
END $$;

-- 2. Unify in-room Spin Wheel across all accounts (matching standalone /games Phase 10.2).
--    Staff wins remain excluded from all leaderboards and rewards via staff_fairness_lab.non_level_competitive_eligible.
DROP TRIGGER IF EXISTS staff_practice_session ON public.room_spin_sessions;
DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public.room_spin_players;

-- 3. Internal helper to cancel/refund orphaned waiting room games and release seats of departed players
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

-- 4a. Wire cleanup into famo_private.evict_user_other_rooms
CREATE OR REPLACE FUNCTION famo_private.evict_user_other_rooms(
  p_user_id uuid,
  p_keep_room_id uuid DEFAULT NULL::uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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

  PERFORM famo_private.cleanup_room_games_on_departure(NULL, p_user_id);
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.evict_user_other_rooms(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 4b. Wire cleanup into public.leave_live_room
CREATE OR REPLACE FUNCTION public.leave_live_room(p_room_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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

    PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, v_user);
  END IF;

  RETURN jsonb_build_object('success', true, 'room_id', p_room_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.leave_live_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_live_room(uuid) TO authenticated;

-- 4c. Wire cleanup into public.live_room_leave
CREATE OR REPLACE FUNCTION public.live_room_leave(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_user IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.live_room_participants
     SET left_at = v_now,
         last_seen_at = v_now
   WHERE room_id = p_room_id
     AND user_id = v_user
     AND left_at IS NULL;

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, v_user);
END;
$function$;

REVOKE ALL ON FUNCTION public.live_room_leave(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_room_leave(uuid) TO authenticated;

-- 4d. Wire cleanup into public.cleanup_stale_live_room_participants
CREATE OR REPLACE FUNCTION public.cleanup_stale_live_room_participants(
  p_room_id uuid DEFAULT NULL::uuid,
  p_idle_seconds integer DEFAULT 90
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, NULL);

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.cleanup_stale_live_room_participants(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_live_room_participants(uuid, integer) TO authenticated;

-- 4e. Update public.get_room_spin_snapshot for unified play & immediate orphan sweep
CREATE OR REPLACE FUNCTION public.get_room_spin_snapshot(
  p_room_id uuid,
  p_staff_practice boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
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

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, NULL);

  FOR v_stale IN
    SELECT *
    FROM public.room_spin_sessions s
    WHERE s.room_id = p_room_id
      AND s.status = 'spinning'
      AND COALESCE(s.started_at, s.created_at) < clock_timestamp() - interval '45 seconds'
    FOR UPDATE SKIP LOCKED
  LOOP
    IF COALESCE(v_stale.selected_winner_id, v_stale.winner_id) IS NOT NULL THEN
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
        v_prize := CASE WHEN COALESCE(v_stale.is_staff_practice, false) THEN 0 ELSE GREATEST(0, v_total - v_fee) END;

        IF v_prize > 0 AND NOT COALESCE(v_stale.is_staff_practice, false) THEN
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
      IF COALESCE(v_stale.entry_cost, 0) > 0 AND NOT COALESCE(v_stale.is_staff_practice, false) THEN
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

  -- Unified real-coin session across all accounts (preferring non-practice rows)
  SELECT to_jsonb(s)
  INTO v_session
  FROM public.room_spin_sessions s
  WHERE s.room_id = p_room_id
    AND s.status IN ('waiting', 'spinning')
  ORDER BY (NOT COALESCE(s.is_staff_practice, false)) DESC, s.created_at DESC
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

-- 5. Harden public.get_active_room_games_summary so empty rooms or rooms whose creator departed never show stale games
CREATE OR REPLACE FUNCTION public.get_active_room_games_summary(
  p_room_ids uuid[] DEFAULT NULL::uuid[]
)
RETURNS TABLE(room_id uuid, active_games text[], primary_game text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH target_rooms AS (
    SELECT r.id AS room_id
    FROM public.live_rooms r
    WHERE r.is_active = true
      AND (p_room_ids IS NULL OR cardinality(p_room_ids) = 0 OR r.id = ANY(p_room_ids))
      AND EXISTS (
        SELECT 1
        FROM public.live_room_participants lp
        WHERE lp.room_id = r.id
          AND lp.left_at IS NULL
          AND COALESCE(lp.is_banned, false) = false
          AND COALESCE(lp.last_seen_at, lp.joined_at) > clock_timestamp() - interval '2 minutes'
      )
  ),
  raw_games AS (
    SELECT s.room_id, 'spin'::text AS game_key, 1 AS prio, s.created_at
    FROM public.room_spin_sessions s
    JOIN target_rooms tr ON tr.room_id = s.room_id
    WHERE COALESCE(s.is_staff_practice, false) = false
      AND (
        (
          s.status = 'spinning'
          AND COALESCE(s.started_at, s.created_at) > clock_timestamp() - interval '45 seconds'
        )
        OR (
          s.status = 'waiting'
          AND s.created_at > clock_timestamp() - interval '25 minutes'
          AND EXISTS (
            SELECT 1
            FROM public.live_room_participants lp
            WHERE lp.room_id = s.room_id
              AND lp.user_id = s.created_by
              AND lp.left_at IS NULL
              AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > clock_timestamp() - interval '2 minutes'
          )
        )
      )
    UNION ALL
    SELECT r.room_id, 'race'::text AS game_key, 2 AS prio, r.created_at
    FROM public.room_race_sessions r
    JOIN target_rooms tr ON tr.room_id = r.room_id
    WHERE COALESCE(r.is_staff_practice, false) = false
      AND (
        (
          r.status = 'playing'
          AND r.created_at > clock_timestamp() - interval '45 minutes'
        )
        OR (
          r.status = 'waiting'
          AND r.created_at > clock_timestamp() - interval '25 minutes'
          AND EXISTS (
            SELECT 1
            FROM public.live_room_participants lp
            WHERE lp.room_id = r.room_id
              AND lp.user_id = r.created_by
              AND lp.left_at IS NULL
              AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > clock_timestamp() - interval '2 minutes'
          )
        )
      )
    UNION ALL
    SELECT l.room_id, 'ludo'::text AS game_key, 3 AS prio, l.created_at
    FROM public.room_ludo_sessions l
    JOIN target_rooms tr ON tr.room_id = l.room_id
    WHERE COALESCE(l.is_staff_practice, false) = false
      AND (
        (
          l.status = 'playing'
          AND l.created_at > clock_timestamp() - interval '45 minutes'
        )
        OR (
          l.status = 'waiting'
          AND l.created_at > clock_timestamp() - interval '25 minutes'
          AND EXISTS (
            SELECT 1
            FROM public.live_room_participants lp
            WHERE lp.room_id = l.room_id
              AND lp.user_id = l.created_by
              AND lp.left_at IS NULL
              AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > clock_timestamp() - interval '2 minutes'
          )
        )
      )
    UNION ALL
    SELECT t.room_id, 'trivia'::text AS game_key, 4 AS prio, t.created_at
    FROM public.room_trivia_sessions t
    JOIN target_rooms tr ON tr.room_id = t.room_id
    WHERE COALESCE(t.is_staff_practice, false) = false
      AND (
        (
          t.status IN ('playing', 'active')
          AND t.created_at > clock_timestamp() - interval '45 minutes'
        )
        OR (
          t.status = 'waiting'
          AND t.created_at > clock_timestamp() - interval '25 minutes'
          AND EXISTS (
            SELECT 1
            FROM public.live_room_participants lp
            WHERE lp.room_id = t.room_id
              AND lp.user_id = t.created_by
              AND lp.left_at IS NULL
              AND COALESCE(lp.is_banned, false) = false
              AND COALESCE(lp.last_seen_at, lp.joined_at) > clock_timestamp() - interval '2 minutes'
          )
        )
      )
    UNION ALL
    SELECT pk.room_id, 'pk'::text AS game_key, 5 AS prio, pk.created_at
    FROM public.live_room_pk_sessions pk
    JOIN target_rooms tr ON tr.room_id = pk.room_id
    WHERE pk.status IN ('pending', 'active')
      AND (pk.ends_at IS NULL OR pk.ends_at > clock_timestamp())
  ),
  dedup AS (
    SELECT room_id, game_key, MIN(prio) AS prio, MAX(created_at) AS last_at
    FROM raw_games
    GROUP BY room_id, game_key
  )
  SELECT
    d.room_id,
    array_agg(d.game_key ORDER BY d.prio ASC, d.last_at DESC) AS active_games,
    (array_agg(d.game_key ORDER BY d.prio ASC, d.last_at DESC))[1] AS primary_game
  FROM dedup d
  GROUP BY d.room_id;
$function$;

REVOKE ALL ON FUNCTION public.get_active_room_games_summary(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_room_games_summary(uuid[]) TO anon, authenticated;

COMMIT;

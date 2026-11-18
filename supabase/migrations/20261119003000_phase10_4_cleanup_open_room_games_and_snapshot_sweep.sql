-- Phase 10.4: Clean up and refund all open/stale room game sessions across Spin, Race, and Ludo,
-- and make get_room_spin_snapshot sweep stale sessions reliably with shorter TTLs.

DO $$
DECLARE
  v_s record;
  v_p record;
BEGIN
  -- 1. Cancel and refund all open room_spin_sessions ('waiting', 'spinning')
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
            'Spin session cleanup refund',
            jsonb_build_object('session_id', v_s.id, 'reason', 'phase10_4_cleanup')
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

  -- 2. Cancel and refund all open room_race_sessions ('waiting', 'playing'; preserve 'legacy_manual_review')
  FOR v_s IN
    SELECT *
    FROM public.room_race_sessions
    WHERE status IN ('waiting', 'playing')
    ORDER BY created_at ASC
    FOR UPDATE
  LOOP
    FOR v_p IN
      SELECT id, user_id
      FROM public.room_race_players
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
            'race_refund',
            v_s.entry_cost,
            'Race session cleanup refund',
            jsonb_build_object('session_id', v_s.id, 'reason', 'phase10_4_cleanup')
          );
        END IF;
      END IF;

      UPDATE public.room_race_players
      SET refunded_at = clock_timestamp()
      WHERE id = v_p.id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_race_sessions
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, clock_timestamp())
    WHERE id = v_s.id;
  END LOOP;

  -- 3. Cancel and refund all open room_ludo_sessions ('waiting', 'playing')
  FOR v_s IN
    SELECT *
    FROM public.room_ludo_sessions
    WHERE status IN ('waiting', 'playing')
    ORDER BY created_at ASC
    FOR UPDATE
  LOOP
    FOR v_p IN
      SELECT id, user_id
      FROM public.room_ludo_players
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
            'ludo_refund',
            v_s.entry_cost,
            'Ludo session cleanup refund',
            jsonb_build_object('session_id', v_s.id, 'reason', 'phase10_4_cleanup')
          );
        END IF;
      END IF;

      UPDATE public.room_ludo_players
      SET refunded_at = clock_timestamp()
      WHERE id = v_p.id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_ludo_sessions
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, clock_timestamp())
    WHERE id = v_s.id;
  END LOOP;
END $$;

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

  v_practice := COALESCE(staff_fairness_lab.current_staff(v_actor), false);

  FOR v_stale IN
    SELECT *
    FROM public.room_spin_sessions s
    WHERE s.room_id = p_room_id
      AND (NOT COALESCE(s.is_staff_practice, false) OR v_practice)
      AND (
        (s.status = 'spinning' AND COALESCE(s.started_at, s.created_at) < clock_timestamp() - interval '45 seconds')
        OR (s.status = 'waiting' AND s.created_at < clock_timestamp() - interval '25 minutes')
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

  -- Non-staff users only see real-coin sessions; staff visitors can observe a live public room round too.
  SELECT to_jsonb(s)
  INTO v_session
  FROM public.room_spin_sessions s
  WHERE s.room_id = p_room_id
    AND s.status IN ('waiting', 'spinning')
    AND (NOT s.is_staff_practice OR v_practice)
  ORDER BY (s.is_staff_practice = v_practice) DESC, s.created_at DESC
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

GRANT EXECUTE ON FUNCTION public.get_room_spin_snapshot(uuid, boolean) TO authenticated;

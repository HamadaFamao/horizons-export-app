-- Phase 10.3: Arcade Pre-Spin Countdown, Rematch Same Group, 8.5s Deceleration & In-Room Visitor Role/Snapshot Fix

BEGIN;

-- ============================================================================
-- 1. CANCEL STUCK WAITING ROOM SPIN SESSION & FIX VISITOR SNAPSHOT VISIBILITY
-- ============================================================================
DO $cleanup_stuck$
DECLARE
  v_s public.room_spin_sessions%rowtype;
  v_pl record;
BEGIN
  SELECT * INTO v_s
  FROM public.room_spin_sessions
  WHERE id = '70315cee-d535-4c54-9f40-7313fbe78482'::uuid
  FOR UPDATE;

  IF FOUND AND v_s.status = 'waiting' THEN
    FOR v_pl IN
      SELECT user_id
      FROM public.room_spin_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
      FOR UPDATE
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT v_s.is_staff_practice THEN
        UPDATE public.wallets
        SET coins = coins + v_s.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_pl.user_id;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_pl.user_id,
          'spin_refund',
          v_s.entry_cost,
          'Spin cancelled & refunded',
          jsonb_build_object('session_id', v_s.id)
        );
      END IF;

      UPDATE public.room_spin_players
      SET refunded_at = clock_timestamp()
      WHERE session_id = v_s.id
        AND user_id = v_pl.user_id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_spin_sessions
    SET status = 'cancelled',
        cancelled_at = clock_timestamp()
    WHERE id = v_s.id;
  END IF;
END $cleanup_stuck$;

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

REVOKE ALL ON FUNCTION public.get_room_spin_snapshot(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_spin_snapshot(uuid, boolean) TO authenticated;

-- ============================================================================
-- 2. ARCADE SPIN REMATCH LINKAGE + PRE-SPIN COUNTDOWN + LONGER DECELERATION
-- ============================================================================
ALTER TABLE public.arcade_spin_sessions
  ADD COLUMN IF NOT EXISTS parent_session_id uuid REFERENCES public.arcade_spin_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rematch_session_id uuid REFERENCES public.arcade_spin_sessions(id) ON DELETE SET NULL;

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
    ), '[]'::jsonb),
    'rematch_session', CASE WHEN rs.id IS NOT NULL THEN jsonb_build_object(
      'id', rs.id,
      'mode', rs.mode,
      'status', rs.status,
      'invite_code', rs.invite_code,
      'entry_cost', rs.entry_cost,
      'max_players', rs.max_players,
      'player_count', rs.player_count,
      'auto_start_at', rs.auto_start_at,
      'player_ids', COALESCE((
        SELECT jsonb_agg(ap2.user_id ORDER BY ap2.seat_number ASC)
        FROM public.arcade_spin_players ap2
        WHERE ap2.session_id = rs.id AND ap2.refunded_at IS NULL
      ), '[]'::jsonb)
    ) ELSE NULL END
  )
  FROM public.arcade_spin_sessions s
  LEFT JOIN public.profiles cp ON cp.id = s.created_by
  LEFT JOIN public.arcade_spin_sessions rs ON rs.id = s.rematch_session_id
  WHERE s.id = p_session_id;
$function$;

REVOKE ALL ON FUNCTION famo_private.arcade_spin_session_json(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.start_arcade_spin_internal(p_session_id uuid)
RETURNS public.arcade_spin_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_spin_sessions%rowtype;
  v_winner record;
  v_angle_per_slice numeric;
  v_winner_mid numeric;
  v_target_angle numeric;
  v_target_rot double precision;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN v_s;
  END IF;

  SELECT user_id, seat_number INTO v_winner
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
  ORDER BY random()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN v_s;
  END IF;

  v_angle_per_slice := (2.0 * pi())::numeric / GREATEST(2, v_s.max_players);
  v_winner_mid := (v_winner.seat_number - 1)::numeric * v_angle_per_slice + (v_angle_per_slice / 2.0);
  v_target_angle := mod(mod(((-pi() / 2.0)::numeric - v_winner_mid), (2.0 * pi())::numeric) + (2.0 * pi())::numeric, (2.0 * pi())::numeric);
  v_target_rot := (((14 + floor(random() * 4))::numeric * (2.0 * pi())::numeric) + v_target_angle)::double precision;

  UPDATE public.arcade_spin_sessions
  SET status = 'spinning',
      started_at = clock_timestamp(),
      auto_start_at = NULL,
      selected_winner_id = v_winner.user_id,
      winner_seat = v_winner.seat_number,
      target_rotation = v_target_rot
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN v_s;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.start_arcade_spin_internal(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.settle_arcade_spin_internal(
  p_session_id uuid,
  p_force boolean DEFAULT false
)
RETURNS public.arcade_spin_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_spin_sessions%rowtype;
  v_count integer;
  v_total integer;
  v_fee integer;
  v_prize integer;
  v_seat integer;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_s.status <> 'spinning' OR v_s.selected_winner_id IS NULL THEN
    RETURN v_s;
  END IF;

  IF NOT p_force AND clock_timestamp() < v_s.started_at + interval '8 seconds' THEN
    RETURN v_s;
  END IF;

  SELECT seat_number INTO v_seat
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id
    AND user_id = v_s.selected_winner_id
    AND refunded_at IS NULL
  LIMIT 1;

  SELECT COUNT(*) INTO v_count
  FROM public.arcade_spin_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL;

  v_total := COALESCE(v_s.entry_cost, 0) * COALESCE(v_count, 0);
  v_fee := (v_total * COALESCE(v_s.platform_fee_percent, 10)) / 100;
  v_prize := CASE WHEN v_s.is_staff_practice THEN 0 ELSE GREATEST(0, v_total - v_fee) END;

  IF v_prize > 0 THEN
    UPDATE public.wallets
    SET coins = coins + v_prize,
        updated_at = clock_timestamp()
    WHERE user_id = v_s.selected_winner_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'winner_wallet_missing';
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_s.selected_winner_id,
      'arcade_spin_winnings',
      v_prize,
      'Arcade Spin Wheel winnings',
      jsonb_build_object('session_id', v_s.id, 'total_coins', v_total, 'platform_fee', v_fee)
    );
  END IF;

  UPDATE public.arcade_spin_sessions
  SET status = 'finished',
      winner_id = v_s.selected_winner_id,
      winner_seat = COALESCE(v_seat, v_s.winner_seat),
      winner_coins = v_prize,
      finished_at = clock_timestamp()
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN v_s;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.settle_arcade_spin_internal(uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Join Arcade Spin: full table arms a 4-second countdown instead of immediate spin
CREATE OR REPLACE FUNCTION public.join_arcade_spin_session(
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
    'session', famo_private.arcade_spin_session_json(v_s.id)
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
  v_next_host uuid;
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

  SELECT ap.user_id INTO v_next_host
  FROM public.arcade_spin_players ap
  WHERE ap.session_id = v_s.id AND ap.refunded_at IS NULL
  ORDER BY ap.seat_number ASC
  LIMIT 1;

  UPDATE public.arcade_spin_sessions
  SET player_count = v_rem,
      auto_start_at = NULL,
      created_by = CASE WHEN v_rem > 0 AND created_by = v_actor AND v_next_host IS NOT NULL THEN v_next_host ELSE created_by END,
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

  IF v_s.mode = 'friends' THEN
    IF v_s.created_by <> v_actor
       AND NOT (
         v_cnt >= v_s.max_players
         AND v_s.auto_start_at IS NOT NULL
         AND clock_timestamp() >= v_s.auto_start_at - interval '400 milliseconds'
       ) THEN
      RAISE EXCEPTION 'only_host_can_spin_friends_round' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_s.mode = 'public' THEN
    IF v_cnt < v_s.max_players THEN
      RETURN jsonb_build_object('success', false, 'error', 'waiting_for_full_table');
    END IF;
    IF v_s.auto_start_at IS NOT NULL AND clock_timestamp() < v_s.auto_start_at - interval '400 milliseconds' THEN
      RETURN jsonb_build_object('success', false, 'error', 'countdown_in_progress', 'session', famo_private.arcade_spin_session_json(v_s.id));
    END IF;
  END IF;

  v_s := famo_private.start_arcade_spin_internal(v_s.id);
  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_spin_session_json(v_s.id));
END;
$function$;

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
  FOR v_rec IN
    SELECT id, mode, status, max_players, started_at, auto_start_at, player_count, created_at
    FROM public.arcade_spin_sessions
    WHERE NOT is_staff_practice
      AND status IN ('waiting', 'spinning')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_rec.status = 'spinning' AND clock_timestamp() >= COALESCE(v_rec.started_at, v_rec.created_at) + interval '10 seconds' THEN
      PERFORM famo_private.settle_arcade_spin_internal(v_rec.id, true);
    ELSIF v_rec.status = 'waiting' AND v_rec.player_count >= v_rec.max_players THEN
      IF v_rec.auto_start_at IS NOT NULL AND clock_timestamp() >= v_rec.auto_start_at THEN
        PERFORM famo_private.start_arcade_spin_internal(v_rec.id);
      ELSIF v_rec.mode = 'public' AND v_rec.auto_start_at IS NULL THEN
        UPDATE public.arcade_spin_sessions
        SET auto_start_at = clock_timestamp() + interval '4 seconds'
        WHERE id = v_rec.id;
      END IF;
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
      AND (s.status IN ('waiting', 'spinning') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '30 seconds'))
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
        AND (s.status IN ('waiting', 'spinning') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '30 seconds'))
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
      'mode', s.mode,
      'is_rematch', (s.parent_session_id IS NOT NULL),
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

CREATE OR REPLACE FUNCTION public.request_arcade_spin_rematch(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old public.arcade_spin_sessions%rowtype;
  v_existing public.arcade_spin_sessions%rowtype;
  v_next public.arcade_spin_sessions%rowtype;
  v_wallet_coins integer;
  v_code text;
  v_join_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
  FROM public.arcade_spin_sessions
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
     AND NOT EXISTS (SELECT 1 FROM public.arcade_spin_players WHERE session_id = v_old.id AND user_id = v_actor)
     AND NOT EXISTS (SELECT 1 FROM public.arcade_spin_invites WHERE session_id = v_old.id AND invitee_id = v_actor) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_old.rematch_session_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.arcade_spin_sessions
    WHERE id = v_old.rematch_session_id;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'waiting' THEN
      IF v_existing.mode = 'friends' THEN
        INSERT INTO public.arcade_spin_invites (session_id, inviter_id, invitee_id)
        VALUES (v_existing.id, v_existing.created_by, v_actor)
        ON CONFLICT (session_id, invitee_id) DO NOTHING;
      END IF;
      v_join_res := public.join_arcade_spin_session(v_existing.id, v_existing.invite_code);
      RETURN v_join_res || jsonb_build_object('created_rematch', false);
    ELSIF v_existing.id IS NOT NULL AND v_existing.status = 'spinning' THEN
      IF EXISTS (
        SELECT 1 FROM public.arcade_spin_players
        WHERE session_id = v_existing.id AND user_id = v_actor AND refunded_at IS NULL
      ) THEN
        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', famo_private.arcade_spin_session_json(v_existing.id)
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

  INSERT INTO public.arcade_spin_sessions (
    mode,
    invite_code,
    created_by,
    max_players,
    entry_cost,
    platform_fee_percent,
    status,
    is_staff_practice,
    player_count,
    auto_start_at,
    parent_session_id
  )
  VALUES (
    v_old.mode,
    v_code,
    v_actor,
    v_old.max_players,
    v_old.entry_cost,
    v_old.platform_fee_percent,
    'waiting',
    false,
    1,
    NULL,
    v_old.id
  )
  RETURNING * INTO v_next;

  UPDATE public.wallets
  SET coins = coins - v_old.entry_cost,
      updated_at = clock_timestamp()
  WHERE user_id = v_actor;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_actor,
    'arcade_spin_stake',
    -v_old.entry_cost,
    'Arcade Spin Wheel rematch stake',
    jsonb_build_object('session_id', v_next.id, 'parent_session_id', v_old.id)
  );

  INSERT INTO public.arcade_spin_players (session_id, user_id, seat_number)
  VALUES (v_next.id, v_actor, 1);

  UPDATE public.arcade_spin_sessions
  SET rematch_session_id = v_next.id
  WHERE id = v_old.id;

  INSERT INTO public.arcade_spin_invites (session_id, inviter_id, invitee_id)
  SELECT DISTINCT v_next.id, v_actor, ap.user_id
  FROM public.arcade_spin_players ap
  WHERE ap.session_id = v_old.id
    AND ap.refunded_at IS NULL
    AND ap.user_id <> v_actor
  ON CONFLICT (session_id, invitee_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'created_rematch', true,
    'session', famo_private.arcade_spin_session_json(v_next.id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.request_arcade_spin_rematch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_arcade_spin_rematch(uuid) TO authenticated;

COMMIT;

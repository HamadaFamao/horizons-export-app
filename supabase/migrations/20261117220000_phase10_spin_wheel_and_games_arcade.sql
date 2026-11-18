-- Phase 10 (Part 1): Spin Wheel Overhaul (Room + Lobby Indicator + Fast Snapshot RPC)
-- and Standalone Games Arcade (/games) with Public & Friends Modes, Global Leaderboard,
-- Honor Podium, Temporary Badges + Bag Rewards, Visual Content Integration, and Staff Isolation.

BEGIN;

-- ============================================================================
-- 1. INDEXES & STALE SESSION CLEANUP FOR IN-ROOM SPIN WHEEL
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_room_spin_sessions_room_status
  ON public.room_spin_sessions (room_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_room_spin_players_session_active
  ON public.room_spin_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

-- Clean any orphaned/stale waiting or spinning room_spin_sessions before Phase 10 launch
DO $cleanup_stale_spin$
DECLARE
  v_sess record;
  v_pl record;
BEGIN
  FOR v_sess IN
    SELECT *
    FROM public.room_spin_sessions s
    WHERE (
      s.status = 'waiting'
      AND (s.created_at < now() - interval '2 hours' OR s.id IN ('cb09ebd5-7ca3-4cf5-ab2e-ddf254414cdb'::uuid, '063ef334-1221-48e1-830d-ade20d7560b1'::uuid))
    ) OR (
      s.status = 'spinning'
      AND COALESCE(s.started_at, s.created_at) < now() - interval '5 minutes'
    )
    FOR UPDATE
  LOOP
    FOR v_pl IN
      SELECT p.user_id
      FROM public.room_spin_players p
      WHERE p.session_id = v_sess.id
        AND p.refunded_at IS NULL
      ORDER BY p.user_id
      FOR UPDATE
    LOOP
      IF COALESCE(v_sess.entry_cost, 0) > 0 AND NOT COALESCE(v_sess.is_staff_practice, false) THEN
        UPDATE public.wallets
        SET coins = coins + v_sess.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_pl.user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_pl.user_id,
            'spin_refund',
            v_sess.entry_cost,
            'Stale spin session refunded during Phase 10 cleanup',
            jsonb_build_object('session_id', v_sess.id, 'source', 'phase10_cleanup')
          );
        END IF;
      END IF;

      UPDATE public.room_spin_players
      SET refunded_at = clock_timestamp()
      WHERE session_id = v_sess.id
        AND user_id = v_pl.user_id
        AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_spin_sessions
    SET status = 'cancelled',
        cancelled_at = clock_timestamp()
    WHERE id = v_sess.id;
  END LOOP;
END $cleanup_stale_spin$;

-- Allow room owners / managers (not only creator) to cancel stuck waiting room spin sessions
CREATE OR REPLACE FUNCTION public.cancel_spin_session(p_session_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_spin_sessions%rowtype;
  p record;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s
  FROM public.room_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF s.created_by IS DISTINCT FROM auth.uid()
     AND public.can_manage_live_room(s.room_id, auth.uid()) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF s.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'replayed', true);
  END IF;

  IF s.status IS DISTINCT FROM 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot cancel after start');
  END IF;

  FOR p IN
    SELECT user_id
    FROM public.room_spin_players
    WHERE session_id = s.id
      AND refunded_at IS NULL
    ORDER BY user_id
    FOR UPDATE
  LOOP
    IF COALESCE(s.entry_cost, 0) > 0 AND NOT COALESCE(s.is_staff_practice, false) THEN
      UPDATE public.wallets
      SET coins = coins + s.entry_cost,
          updated_at = clock_timestamp()
      WHERE user_id = p.user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'refund_wallet_missing';
      END IF;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        p.user_id,
        'spin_refund',
        s.entry_cost,
        'Spin cancelled before start',
        jsonb_build_object('session_id', s.id, 'actor_id', auth.uid())
      );
    END IF;

    UPDATE public.room_spin_players
    SET refunded_at = clock_timestamp()
    WHERE session_id = s.id
      AND user_id = p.user_id
      AND refunded_at IS NULL;
  END LOOP;

  UPDATE public.room_spin_sessions
  SET status = 'cancelled',
      cancelled_at = clock_timestamp()
  WHERE id = s.id;

  RETURN jsonb_build_object('success', true, 'replayed', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_spin_session(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_spin_session(uuid, uuid) TO authenticated;

-- Single-round-trip snapshot + automatic stale sweep for SpinGame modal/stage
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
  v_practice boolean := COALESCE(p_staff_practice, false);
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

  IF v_practice AND NOT staff_fairness_lab.current_staff(v_actor) THEN
    v_practice := false;
  END IF;

  -- Sweep any expired spinning or abandoned waiting sessions in this room
  FOR v_stale IN
    SELECT *
    FROM public.room_spin_sessions s
    WHERE s.room_id = p_room_id
      AND s.is_staff_practice = v_practice
      AND (
        (s.status = 'spinning' AND COALESCE(s.started_at, s.created_at) < clock_timestamp() - interval '90 seconds')
        OR (s.status = 'waiting' AND s.created_at < clock_timestamp() - interval '90 minutes')
      )
    FOR UPDATE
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

    -- Cancel and refund any remaining unclaimed/abandoned session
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
-- 2. ROOMS LOBBY AUTOMATIC ACTIVE GAME SUMMARY (NEVER MUTATES live_rooms.topic)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_active_room_games_summary(
  p_room_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  room_id uuid,
  active_games text[],
  primary_game text
)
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
  ),
  raw_games AS (
    SELECT s.room_id, 'spin'::text AS game_key, 1 AS prio, s.created_at
    FROM public.room_spin_sessions s
    JOIN target_rooms tr ON tr.room_id = s.room_id
    WHERE COALESCE(s.is_staff_practice, false) = false
      AND s.status IN ('waiting', 'spinning')
      AND s.created_at > clock_timestamp() - interval '2 hours'
    UNION ALL
    SELECT r.room_id, 'race'::text AS game_key, 2 AS prio, r.created_at
    FROM public.room_race_sessions r
    JOIN target_rooms tr ON tr.room_id = r.room_id
    WHERE COALESCE(r.is_staff_practice, false) = false
      AND r.status IN ('waiting', 'playing')
      AND r.created_at > clock_timestamp() - interval '2 hours'
    UNION ALL
    SELECT l.room_id, 'ludo'::text AS game_key, 3 AS prio, l.created_at
    FROM public.room_ludo_sessions l
    JOIN target_rooms tr ON tr.room_id = l.room_id
    WHERE COALESCE(l.is_staff_practice, false) = false
      AND l.status IN ('waiting', 'playing')
      AND l.created_at > clock_timestamp() - interval '2 hours'
    UNION ALL
    SELECT t.room_id, 'trivia'::text AS game_key, 4 AS prio, t.created_at
    FROM public.room_trivia_sessions t
    JOIN target_rooms tr ON tr.room_id = t.room_id
    WHERE COALESCE(t.is_staff_practice, false) = false
      AND t.status IN ('waiting', 'playing', 'active')
      AND t.created_at > clock_timestamp() - interval '2 hours'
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

-- Ensure game session tables emit postgres_changes for automatic RoomsLobby indicator removal
DO $rt_pub$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['room_spin_sessions', 'room_race_sessions', 'room_ludo_sessions', 'room_trivia_sessions', 'live_room_pk_sessions'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $rt_pub$;

-- ============================================================================
-- 3. STANDALONE GAMES ARCADE (/games) — SPIN WHEEL (PUBLIC + FRIENDS MODES)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.arcade_spin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('public', 'friends')),
  invite_code text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_players integer NOT NULL CHECK (max_players IN (2, 4, 6, 8, 10)),
  entry_cost integer NOT NULL,
  platform_fee_percent integer NOT NULL DEFAULT 10 CHECK (platform_fee_percent BETWEEN 0 AND 30),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'spinning', 'finished', 'cancelled')),
  is_staff_practice boolean NOT NULL DEFAULT false,
  player_count integer NOT NULL DEFAULT 0,
  auto_start_at timestamptz,
  selected_winner_id uuid REFERENCES public.profiles(id),
  winner_id uuid REFERENCES public.profiles(id),
  winner_seat integer,
  winner_coins integer,
  target_rotation double precision,
  started_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT arcade_spin_entry_cost_check CHECK (
    (is_staff_practice AND entry_cost = 0 AND COALESCE(winner_coins, 0) = 0)
    OR (NOT is_staff_practice AND entry_cost IN (100, 200, 500, 1000, 5000, 10000))
  )
);

CREATE TABLE IF NOT EXISTS public.arcade_spin_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_spin_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seat_number integer NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_spin_players_active_user
  ON public.arcade_spin_players (session_id, user_id)
  WHERE refunded_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_spin_players_active_seat
  ON public.arcade_spin_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_arcade_spin_sessions_lobby
  ON public.arcade_spin_sessions (mode, status, entry_cost, created_at DESC);

CREATE TABLE IF NOT EXISTS public.arcade_spin_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_spin_sessions(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, invitee_id)
);

-- RLS & strict RPC-only mutation security
ALTER TABLE public.arcade_spin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_spin_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_spin_invites ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.arcade_spin_sessions, public.arcade_spin_players, public.arcade_spin_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.arcade_spin_sessions, public.arcade_spin_players TO anon, authenticated;
GRANT SELECT ON public.arcade_spin_invites TO authenticated;

DROP POLICY IF EXISTS arcade_spin_sessions_read ON public.arcade_spin_sessions;
CREATE POLICY arcade_spin_sessions_read ON public.arcade_spin_sessions
FOR SELECT TO anon, authenticated
USING (
  (NOT is_staff_practice AND (
    mode = 'public'
    OR created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.arcade_spin_players ap WHERE ap.session_id = id AND ap.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.arcade_spin_invites ai WHERE ai.session_id = id AND ai.invitee_id = auth.uid())
  ))
  OR (is_staff_practice AND staff_fairness_lab.current_staff(auth.uid()))
);

DROP POLICY IF EXISTS arcade_spin_players_read ON public.arcade_spin_players;
CREATE POLICY arcade_spin_players_read ON public.arcade_spin_players
FOR SELECT TO anon, authenticated
USING (
  EXISTS (SELECT 1 FROM public.arcade_spin_sessions s WHERE s.id = session_id)
);

DROP POLICY IF EXISTS arcade_spin_invites_read ON public.arcade_spin_invites;
CREATE POLICY arcade_spin_invites_read ON public.arcade_spin_invites
FOR SELECT TO authenticated
USING (auth.uid() IN (inviter_id, invitee_id));

DO $rt_arcade$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['arcade_spin_sessions', 'arcade_spin_players'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $rt_arcade$;

-- Staff practice immutability trigger matching in-room spin sessions
CREATE TRIGGER staff_practice_session
  BEFORE INSERT OR UPDATE ON public.arcade_spin_sessions
  FOR EACH ROW EXECUTE FUNCTION staff_fairness_lab.guard_practice_session();

CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.arcade_spin_sessions
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

-- Internal uniform spin trigger helper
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
  v_target_rot := (((7 + floor(random() * 3))::numeric * (2.0 * pi())::numeric) + v_target_angle)::double precision;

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

-- Internal settlement helper (idempotent)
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

  IF NOT p_force AND clock_timestamp() < v_s.started_at + interval '4.5 seconds' THEN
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

-- Public RPC: Create standalone Spin round (Public or Friends) & optionally auto-join creator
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
  v_is_practice boolean := false;
  v_cost integer;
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

  v_is_practice := COALESCE(staff_fairness_lab.current_staff(v_actor), false);
  v_cost := CASE WHEN v_is_practice THEN 0 ELSE COALESCE(p_entry_cost, 100) END;

  IF NOT v_is_practice AND v_cost NOT IN (100, 200, 500, 1000, 5000, 10000) THEN
    RAISE EXCEPTION 'invalid_entry_cost' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_auto_join, true) AND NOT v_is_practice AND v_cost > 0 THEN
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
    mode, invite_code, created_by, max_players, entry_cost, status, player_count
  )
  VALUES (
    v_mode, v_code, v_actor, p_max_players, v_cost, 'waiting', 0
  )
  RETURNING * INTO v_session;

  IF COALESCE(p_auto_join, true) THEN
    IF NOT v_is_practice AND v_cost > 0 THEN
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
    END IF;

    INSERT INTO public.arcade_spin_players (session_id, user_id, seat_number)
    VALUES (v_session.id, v_actor, 1);

    UPDATE public.arcade_spin_sessions
    SET player_count = 1
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN to_jsonb(v_session);
END;
$function$;

-- Public RPC: Join an open standalone Spin round
CREATE OR REPLACE FUNCTION public.join_arcade_spin_session(
  p_session_id uuid,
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
  v_count integer;
  v_seat integer := 1;
  v_wallet_coins integer;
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

  IF v_s.is_staff_practice AND NOT staff_fairness_lab.current_staff(v_actor) THEN
    RAISE EXCEPTION 'staff_practice_only' USING ERRCODE = '42501';
  END IF;

  IF NOT v_s.is_staff_practice AND staff_fairness_lab.current_staff(v_actor) THEN
    RAISE EXCEPTION 'staff_must_use_practice_mode' USING ERRCODE = '42501';
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_already_started');
  END IF;

  IF v_s.mode = 'friends'
     AND v_s.created_by <> v_actor
     AND NOT EXISTS (SELECT 1 FROM public.arcade_spin_invites ai WHERE ai.session_id = v_s.id AND ai.invitee_id = v_actor)
     AND upper(btrim(COALESCE(p_invite_code, ''))) IS DISTINCT FROM upper(COALESCE(v_s.invite_code, '')) THEN
    RAISE EXCEPTION 'friends_invite_required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.arcade_spin_players
    WHERE session_id = v_s.id AND user_id = v_actor AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_joined', true, 'session', to_jsonb(v_s));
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
        WHEN v_s.mode = 'public' AND v_count >= 2 AND v_count < v_s.max_players
          THEN COALESCE(v_s.auto_start_at, clock_timestamp() + interval '20 seconds')
        ELSE v_s.auto_start_at
      END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  IF v_count >= v_s.max_players THEN
    v_s := famo_private.start_arcade_spin_internal(v_s.id);
  END IF;

  RETURN jsonb_build_object('success', true, 'seat_number', v_seat, 'player_count', v_count, 'session', to_jsonb(v_s));
END;
$function$;

-- Public RPC: Quick random match within [p_min_cost, p_max_cost] in Public mode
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
  v_is_practice boolean;
  v_min integer := LEAST(COALESCE(p_min_cost, 100), COALESCE(p_max_cost, 500));
  v_max integer := GREATEST(COALESCE(p_min_cost, 100), COALESCE(p_max_cost, 500));
  v_cand uuid;
  v_res jsonb;
  v_created jsonb;
  v_pick_cost integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_is_practice := COALESCE(staff_fairness_lab.current_staff(v_actor), false);

  SELECT s.id INTO v_cand
  FROM public.arcade_spin_sessions s
  WHERE s.mode = 'public'
    AND s.status = 'waiting'
    AND s.is_staff_practice = v_is_practice
    AND s.player_count < s.max_players
    AND (v_is_practice OR s.entry_cost BETWEEN v_min AND v_max)
    AND NOT EXISTS (
      SELECT 1 FROM public.arcade_spin_players ap
      WHERE ap.session_id = s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
    )
  ORDER BY s.player_count DESC, s.created_at ASC
  LIMIT 1
  FOR UPDATE OF s SKIP LOCKED;

  IF v_cand IS NOT NULL THEN
    v_res := public.join_arcade_spin_session(v_cand, NULL);
    RETURN jsonb_build_object('success', COALESCE((v_res->>'success')::boolean, false), 'matched', 'joined', 'session', v_res->'session', 'error', v_res->>'error');
  END IF;

  SELECT cost INTO v_pick_cost
  FROM unnest(ARRAY[100, 200, 500, 1000, 5000, 10000]) AS cost
  WHERE cost BETWEEN v_min AND v_max
  ORDER BY cost ASC
  LIMIT 1;

  v_pick_cost := COALESCE(v_pick_cost, 100);
  v_created := public.create_arcade_spin_session('public', 4, v_pick_cost, true);
  RETURN jsonb_build_object('success', true, 'matched', 'created', 'session', v_created);
END;
$function$;

-- Public RPC: Leave waiting round (refunds stake; auto-cancels if empty)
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
      auto_start_at = CASE WHEN v_rem < 2 THEN NULL ELSE auto_start_at END,
      status = CASE WHEN v_rem = 0 THEN 'cancelled' ELSE status END,
      cancelled_at = CASE WHEN v_rem = 0 THEN clock_timestamp() ELSE cancelled_at END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN jsonb_build_object('success', true, 'session', to_jsonb(v_s));
END;
$function$;

-- Public RPC: Cancel standalone waiting round (creator or platform admin)
CREATE OR REPLACE FUNCTION public.cancel_arcade_spin_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_spin_sessions%rowtype;
  v_pl record;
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
    FROM public.arcade_spin_players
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
        v_pl.user_id,
        'arcade_spin_refund',
        v_s.entry_cost,
        'Arcade Spin Wheel cancelled',
        jsonb_build_object('session_id', v_s.id, 'actor_id', v_actor)
      );
    END IF;

    UPDATE public.arcade_spin_players
    SET refunded_at = clock_timestamp()
    WHERE session_id = v_s.id AND user_id = v_pl.user_id AND refunded_at IS NULL;
  END LOOP;

  UPDATE public.arcade_spin_sessions
  SET status = 'cancelled',
      player_count = 0,
      auto_start_at = NULL,
      cancelled_at = clock_timestamp()
  WHERE id = v_s.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- Public RPC: Start Spin when ready (creator in Friends mode, or creator / countdown expiry in Public mode)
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
    RETURN jsonb_build_object('success', true, 'session', to_jsonb(v_s));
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

  IF v_s.mode = 'public'
     AND v_s.created_by <> v_actor
     AND v_cnt < v_s.max_players
     AND (v_s.auto_start_at IS NULL OR clock_timestamp() < v_s.auto_start_at) THEN
    RETURN jsonb_build_object('success', false, 'error', 'countdown_active');
  END IF;

  v_s := famo_private.start_arcade_spin_internal(v_s.id);
  RETURN jsonb_build_object('success', true, 'session', to_jsonb(v_s));
END;
$function$;

-- Public RPC: Settle spinning round once finished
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

  RETURN jsonb_build_object('success', true, 'session', to_jsonb(v_s));
END;
$function$;

-- Public RPC: List public + friends + invited arcade rounds & focused session details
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
  v_practice boolean := COALESCE(staff_fairness_lab.current_staff(v_actor), false);
  v_rec record;
  v_pl record;
  v_public jsonb;
  v_friends jsonb;
  v_invites jsonb;
  v_focused jsonb;
BEGIN
  -- Auto-advance any countdown-expired public rounds & settle finished spins
  FOR v_rec IN
    SELECT id, status, auto_start_at, started_at, player_count, created_at
    FROM public.arcade_spin_sessions
    WHERE is_staff_practice = v_practice
      AND status IN ('waiting', 'spinning')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_rec.status = 'spinning' AND clock_timestamp() >= COALESCE(v_rec.started_at, v_rec.created_at) + interval '5 seconds' THEN
      PERFORM famo_private.settle_arcade_spin_internal(v_rec.id, true);
    ELSIF v_rec.status = 'waiting' AND v_rec.player_count >= 2 AND v_rec.auto_start_at IS NOT NULL AND clock_timestamp() >= v_rec.auto_start_at THEN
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
      UPDATE public.arcade_spin_sessions SET status = 'cancelled', cancelled_at = clock_timestamp(), player_count = 0 WHERE id = v_rec.id;
    END IF;
  END LOOP;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY sort_ts DESC), '[]'::jsonb)
  INTO v_public
  FROM (
    SELECT
      s.created_at AS sort_ts,
      to_jsonb(s) || jsonb_build_object(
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
      ) AS row_json
    FROM public.arcade_spin_sessions s
    LEFT JOIN public.profiles cp ON cp.id = s.created_by
    WHERE s.is_staff_practice = v_practice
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
        to_jsonb(s) || jsonb_build_object(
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
        ) AS row_json
      FROM public.arcade_spin_sessions s
      LEFT JOIN public.profiles cp ON cp.id = s.created_by
      WHERE s.is_staff_practice = v_practice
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
      AND s.is_staff_practice = v_practice;
  ELSE
    v_friends := '[]'::jsonb;
    v_invites := '[]'::jsonb;
  END IF;

  IF p_focus_session_id IS NOT NULL OR NULLIF(btrim(COALESCE(p_invite_code, '')), '') IS NOT NULL THEN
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
    INTO v_focused
    FROM public.arcade_spin_sessions s
    LEFT JOIN public.profiles cp ON cp.id = s.created_by
    WHERE s.is_staff_practice = v_practice
      AND (
        (p_focus_session_id IS NOT NULL AND s.id = p_focus_session_id)
        OR (NULLIF(btrim(COALESCE(p_invite_code, '')), '') IS NOT NULL AND upper(s.invite_code) = upper(btrim(p_invite_code)))
      )
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'public_sessions', COALESCE(v_public, '[]'::jsonb),
    'friends_sessions', COALESCE(v_friends, '[]'::jsonb),
    'my_invites', COALESCE(v_invites, '[]'::jsonb),
    'focused_session', v_focused,
    'staff_practice', v_practice,
    'server_time', clock_timestamp()
  );
END;
$function$;

-- Invite friends list & send invite RPCs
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
  v_is_staff boolean := COALESCE(staff_fairness_lab.current_staff(v_actor), false);
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p.id, p.profile_id, p.name, p.avatar_url
  FROM public.profiles p
  WHERE p.id <> v_actor
    AND NOT famo_private.is_demo_visitor_account(p.id)
    AND COALESCE(p.is_blocked, false) = false
    AND (v_is_staff OR NOT staff_fairness_lab.staff_fields(p.staff_role, p.admin_role, p.isadmin))
    AND (
      (v_q IS NOT NULL AND (p.name ILIKE '%' || v_q || '%' OR p.profile_id::text = ltrim(v_q, '#')))
      OR (
        v_q IS NULL AND (
          EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = v_actor AND f.following_id = p.id)
          OR EXISTS (SELECT 1 FROM public.follows f WHERE f.following_id = v_actor AND f.follower_id = p.id)
        )
      )
    )
  ORDER BY p.last_seen_at DESC NULLS LAST, p.created_at DESC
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

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
  VALUES (
    p_friend_id,
    v_actor,
    'system_notice',
    'arcade_spin',
    v_s.id,
    v_actor_name || ' invited you to Spin Wheel (' || v_s.entry_cost || ' Coins)'
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_arcade_spin_session(text, integer, integer, boolean),
  public.join_arcade_spin_session(uuid, text),
  public.quick_join_arcade_spin(integer, integer),
  public.leave_arcade_spin_session(uuid),
  public.cancel_arcade_spin_session(uuid),
  public.trigger_arcade_spin_session(uuid),
  public.finish_arcade_spin_session(uuid),
  public.list_arcade_spin_lobby(uuid, text),
  public.list_invitable_arcade_friends(text),
  public.invite_friend_to_arcade_spin(uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_arcade_spin_session(text, integer, integer, boolean),
  public.join_arcade_spin_session(uuid, text),
  public.quick_join_arcade_spin(integer, integer),
  public.leave_arcade_spin_session(uuid),
  public.cancel_arcade_spin_session(uuid),
  public.trigger_arcade_spin_session(uuid),
  public.finish_arcade_spin_session(uuid),
  public.list_invitable_arcade_friends(text),
  public.invite_friend_to_arcade_spin(uuid, uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.list_arcade_spin_lobby(uuid, text) TO anon, authenticated;

-- ============================================================================
-- 4. GLOBAL GAMES LEADERBOARD, HONOR PODIUM, TEMPORARY BADGES & BAG REWARDS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.arcade_reward_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  auto_enabled boolean NOT NULL DEFAULT true,
  banner_title_ar text NOT NULL DEFAULT 'جوائز لوحة شرف صالة الألعاب الأسبوعية',
  banner_title_en text NOT NULL DEFAULT 'Weekly Games Arcade Honor Rewards',
  rank_rewards jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.arcade_reward_distributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  distributed_by uuid REFERENCES public.profiles(id),
  period_label text NOT NULL,
  winners jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.arcade_reward_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_reward_distributions ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.arcade_reward_settings, public.arcade_reward_distributions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.arcade_reward_settings, public.arcade_reward_distributions TO anon, authenticated;

DROP POLICY IF EXISTS arcade_reward_settings_read ON public.arcade_reward_settings;
CREATE POLICY arcade_reward_settings_read ON public.arcade_reward_settings FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS arcade_reward_distributions_read ON public.arcade_reward_distributions;
CREATE POLICY arcade_reward_distributions_read ON public.arcade_reward_distributions FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.arcade_reward_settings (id, auto_enabled, banner_title_ar, banner_title_en, rank_rewards)
VALUES (
  1,
  true,
  'جوائز لوحة الشرف المؤقتة لأبطال الألعاب (أسبوعية)',
  'Weekly Games Arcade Honor Podium Rewards',
  '[
    {"rank":1,"badge_item_code":"famo-golden-crest-v1","badge_days":7,"gift_id":106,"gift_qty":3},
    {"rank":2,"badge_item_code":"famo-sapphire-star-v1","badge_days":5,"gift_id":99,"gift_qty":3},
    {"rank":3,"badge_item_code":"famo-emerald-shield-v1","badge_days":3,"gift_id":98,"gift_qty":3}
  ]'::jsonb
)
ON CONFLICT (id) DO NOTHING;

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
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_spin_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT ap.user_id AS uid, s.started_at AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_spin_players ap
    JOIN public.arcade_spin_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND ap.refunded_at IS NULL
      AND ap.user_id IS DISTINCT FROM s.winner_id AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_spin_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_race_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT s.winner_id, COALESCE(s.finished_at, s.created_at), 1::bigint, 1::bigint, COALESCE(s.winner_coins, 0)::bigint,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint
    FROM public.room_ludo_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT COALESCE(s.is_staff_practice, false) AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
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

CREATE OR REPLACE FUNCTION public.get_arcade_honor_and_rewards()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cfg public.arcade_reward_settings%rowtype;
  v_tiers jsonb := '[]'::jsonb;
  v_tier jsonb;
  v_badge record;
  v_gift record;
  v_podium jsonb;
  v_latest_dist jsonb;
BEGIN
  SELECT * INTO v_cfg FROM public.arcade_reward_settings WHERE id = 1;

  FOR v_tier IN SELECT * FROM jsonb_array_elements(COALESCE(v_cfg.rank_rewards, '[]'::jsonb)) LOOP
    SELECT item_code, name_en, name_ar, image_url INTO v_badge
    FROM public.store_catalog_items
    WHERE item_code = v_tier->>'badge_item_code'
    LIMIT 1;

    SELECT id, code, name_en, name_ar, icon_url INTO v_gift
    FROM public.gift_catalog
    WHERE id = NULLIF(v_tier->>'gift_id', '')::bigint
    LIMIT 1;

    v_tiers := v_tiers || jsonb_build_array(
      v_tier || jsonb_build_object(
        'badge_name_en', v_badge.name_en,
        'badge_name_ar', v_badge.name_ar,
        'badge_image_url', v_badge.image_url,
        'gift_code', v_gift.code,
        'gift_name_en', v_gift.name_en,
        'gift_name_ar', v_gift.name_ar,
        'gift_icon_url', v_gift.icon_url
      )
    );
  END LOOP;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.rank ASC), '[]'::jsonb)
  INTO v_podium
  FROM public.get_games_arcade_leaderboard('7d', 3) r;

  SELECT to_jsonb(d) INTO v_latest_dist
  FROM (
    SELECT id, period_label, winners, note, created_at
    FROM public.arcade_reward_distributions
    ORDER BY created_at DESC
    LIMIT 1
  ) d;

  RETURN jsonb_build_object(
    'settings', jsonb_build_object(
      'auto_enabled', COALESCE(v_cfg.auto_enabled, true),
      'banner_title_ar', COALESCE(v_cfg.banner_title_ar, ''),
      'banner_title_en', COALESCE(v_cfg.banner_title_en, ''),
      'rank_rewards', v_tiers
    ),
    'honor_podium', v_podium,
    'latest_distribution', v_latest_dist
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_arcade_reward_settings(
  p_rank_rewards jsonb,
  p_banner_title_ar text DEFAULT NULL,
  p_banner_title_en text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    public.has_staff_permission(v_actor, 'can_manage_rewards')
    OR public.has_staff_permission(v_actor, 'can_manage_store')
  ) THEN
    RAISE EXCEPTION 'arcade_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_rank_rewards IS NULL OR jsonb_typeof(p_rank_rewards) <> 'array' THEN
    RAISE EXCEPTION 'invalid_rank_rewards' USING ERRCODE = '22023';
  END IF;

  UPDATE public.arcade_reward_settings
  SET rank_rewards = p_rank_rewards,
      banner_title_ar = COALESCE(NULLIF(btrim(p_banner_title_ar), ''), banner_title_ar),
      banner_title_en = COALESCE(NULLIF(btrim(p_banner_title_en), ''), banner_title_en),
      updated_at = clock_timestamp(),
      updated_by = v_actor
  WHERE id = 1;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_distribute_arcade_weekly_rewards(p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg public.arcade_reward_settings%rowtype;
  v_winner record;
  v_tier jsonb;
  v_badge public.store_catalog_items%rowtype;
  v_gift public.gift_catalog%rowtype;
  v_ns constant uuid := '00000000-0000-0000-0000-000000000810'::uuid;
  v_ord integer;
  v_days integer;
  v_qty integer;
  v_granted jsonb := '[]'::jsonb;
  v_period text := to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW');
BEGIN
  IF v_actor IS NULL OR NOT (
    public.has_staff_permission(v_actor, 'can_manage_rewards')
    OR public.has_staff_permission(v_actor, 'can_manage_store')
  ) THEN
    RAISE EXCEPTION 'arcade_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.arcade_reward_settings WHERE id = 1;

  FOR v_winner IN SELECT * FROM public.get_games_arcade_leaderboard('7d', 3) LOOP
    SELECT x INTO v_tier
    FROM jsonb_array_elements(COALESCE(v_cfg.rank_rewards, '[]'::jsonb)) x
    WHERE (x->>'rank')::integer = v_winner.rank
    LIMIT 1;

    IF v_tier IS NULL THEN CONTINUE; END IF;

    -- 1) Grant temporary badge if configured
    IF NULLIF(v_tier->>'badge_item_code', '') IS NOT NULL THEN
      SELECT * INTO v_badge FROM public.store_catalog_items WHERE item_code = v_tier->>'badge_item_code' LIMIT 1;
      IF FOUND THEN
        v_days := GREATEST(1, LEAST(30, COALESCE((v_tier->>'badge_days')::integer, 7)));
        SELECT COALESCE(MAX(reward_ordinal), 0) + 1 INTO v_ord
        FROM famo_private.cosmetic_awards
        WHERE competition_id = v_ns AND mode = 'arcade_honor' AND user_id = v_winner.user_id AND rule_id = v_badge.virtual_item_id;

        INSERT INTO famo_private.cosmetic_awards (
          user_id, competition_id, mode, rule_id, reward_ordinal,
          item_id, revision, context, granted_at, expires_at
        )
        VALUES (
          v_winner.user_id, v_ns, 'arcade_honor', v_badge.virtual_item_id, v_ord,
          v_badge.virtual_item_id, v_badge.revision,
          jsonb_build_object('rank', v_winner.rank, 'period', v_period, 'granted_by', v_actor),
          clock_timestamp(), clock_timestamp() + make_interval(days => v_days)
        );
      END IF;
    END IF;

    -- 2) Grant Gift Bag items if configured
    IF NULLIF(v_tier->>'gift_id', '') IS NOT NULL THEN
      SELECT * INTO v_gift FROM public.gift_catalog WHERE id = (v_tier->>'gift_id')::bigint LIMIT 1;
      IF FOUND THEN
        v_qty := GREATEST(1, LEAST(100, COALESCE((v_tier->>'gift_qty')::integer, 1)));
        INSERT INTO public.user_bag_items (user_id, gift_id, quantity, acquired_at, acquired_from)
        VALUES (v_winner.user_id, v_gift.id, v_qty, clock_timestamp(), 'arcade_honor_' || v_period)
        ON CONFLICT (user_id, gift_id) DO UPDATE SET
          quantity = public.user_bag_items.quantity + EXCLUDED.quantity,
          acquired_at = clock_timestamp(),
          acquired_from = EXCLUDED.acquired_from;
      END IF;
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_winner.user_id,
      'admin_system',
      'achievement',
      'Games Arcade Honor Award #' || v_winner.rank,
      'Congratulations! You placed #' || v_winner.rank || ' on the Famo Games Arcade Honor Podium and received your temporary badge and Gift Bag rewards.'
    );

    v_granted := v_granted || jsonb_build_array(
      jsonb_build_object(
        'rank', v_winner.rank,
        'user_id', v_winner.user_id,
        'name', v_winner.name,
        'points', v_winner.arcade_points,
        'badge_item_code', v_tier->>'badge_item_code',
        'gift_id', v_tier->>'gift_id',
        'gift_qty', COALESCE((v_tier->>'gift_qty')::integer, 0)
      )
    );
  END LOOP;

  INSERT INTO public.arcade_reward_distributions (distributed_by, period_label, winners, note)
  VALUES (v_actor, v_period, v_granted, NULLIF(btrim(COALESCE(p_note, '')), ''));

  RETURN jsonb_build_object('success', true, 'period', v_period, 'winners', v_granted);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_games_arcade_leaderboard(text, integer), public.get_arcade_honor_and_rewards() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_games_arcade_leaderboard(text, integer), public.get_arcade_honor_and_rewards() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_save_arcade_reward_settings(jsonb, text, text), public.admin_distribute_arcade_weekly_rewards(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_arcade_reward_settings(jsonb, text, text), public.admin_distribute_arcade_weekly_rewards(text) TO authenticated;

-- ============================================================================
-- 5. VISUAL CONTENT: ADD games.arcade.banner & LINK Explore Famo -> /games
-- ============================================================================
INSERT INTO famo_private.visual_locations (key, label, layout, enabled)
VALUES ('games.arcade.banner', 'Games Arcade banners', 'banner', true)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  layout = EXCLUDED.layout,
  enabled = true;

DO $update_games_visual$
DECLARE
  v_item famo_private.visual_items%rowtype;
  v_new_body jsonb;
  v_new_rev integer;
  v_next_ver_num integer;
  v_ver_id bigint;
  v_draft famo_private.visual_area_drafts%rowtype;
  v_next_entries jsonb := '[]'::jsonb;
  v_entry jsonb;
BEGIN
  SELECT * INTO v_item
  FROM famo_private.visual_items
  WHERE import_key = 'bootstrap:home.explore:games'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_new_body := COALESCE(v_item.draft, '{}'::jsonb) || jsonb_build_object(
    'key', 'games',
    'destination', '/games',
    'cta', 'Play Now',
    'cta_ar', 'العب الآن'
  );

  PERFORM famo_private.validate_visual(v_new_body);

  v_new_rev := COALESCE(v_item.revision, 0) + 1;
  SELECT COALESCE(MAX(number), 0) + 1 INTO v_next_ver_num
  FROM famo_private.visual_versions
  WHERE item_id = v_item.id;

  INSERT INTO famo_private.visual_versions (item_id, number, body)
  VALUES (v_item.id, v_next_ver_num, v_new_body)
  RETURNING id INTO v_ver_id;

  UPDATE famo_private.visual_items
  SET draft = v_new_body,
      revision = v_new_rev,
      published_version = v_ver_id,
      phase = 'Published',
      visible = true,
      archived = false,
      preview_revision = NULL,
      updated_at = clock_timestamp()
  WHERE id = v_item.id;

  INSERT INTO famo_private.visual_audit (item_id, action, revision)
  VALUES (v_item.id, 'phase10_link_games_arcade', v_new_rev);

  -- Sync home area draft so Visual Content admin draft stays 100% conflict-free
  SELECT * INTO v_draft
  FROM famo_private.visual_area_drafts
  WHERE area = 'home'
  FOR UPDATE;

  IF FOUND THEN
    FOR v_entry IN SELECT value FROM jsonb_array_elements(v_draft.entries) LOOP
      IF (v_entry->>'id') = v_item.id::text THEN
        v_next_entries := v_next_entries || jsonb_build_array(
          v_entry || jsonb_build_object(
            'base_revision', v_new_rev,
            'body', v_new_body,
            'visible', true,
            'archived', false,
            'pending', false
          )
        );
      ELSE
        v_next_entries := v_next_entries || jsonb_build_array(v_entry);
      END IF;
    END LOOP;

    UPDATE famo_private.visual_area_drafts
    SET entries = v_next_entries,
        revision = revision + 1,
        preview_revision = NULL,
        last_save_id = NULL,
        updated_at = clock_timestamp()
    WHERE area = 'home';
  END IF;
END $update_games_visual$;

-- Verify staff policy invariants remain 100% intact
SELECT famo_competitions.require_staff_policy();

COMMIT;

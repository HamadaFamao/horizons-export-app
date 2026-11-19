-- Phase 10.8: In-room Race 15s Turn Timer + Same-Group Rematch,
-- and Standalone Arcade Snakes & Ladders (Public + Friends + Leaderboard).

BEGIN;

-- ============================================================================
-- 1. IN-ROOM SNAKES & LADDERS: TURN TIMER + SAME-GROUP REMATCH
-- ============================================================================
ALTER TABLE public.room_race_sessions
  ADD COLUMN IF NOT EXISTS turn_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS parent_session_id uuid REFERENCES public.room_race_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rematch_session_id uuid REFERENCES public.room_race_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_room_race_sessions_room_status
  ON public.room_race_sessions (room_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION famo_private.trg_set_room_race_turn_started_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'playing'
     AND (OLD.status IS DISTINCT FROM 'playing' OR NEW.current_turn_user_id IS DISTINCT FROM OLD.current_turn_user_id) THEN
    NEW.turn_started_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.trg_set_room_race_turn_started_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_room_race_turn_started_at ON public.room_race_sessions;
CREATE TRIGGER trg_room_race_turn_started_at
  BEFORE UPDATE ON public.room_race_sessions
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_set_room_race_turn_started_at();

-- Backfill turn_started_at for any currently active playing session (never touching legacy_manual_review)
UPDATE public.room_race_sessions
SET turn_started_at = COALESCE(turn_started_at, started_at, clock_timestamp())
WHERE status = 'playing'
  AND turn_started_at IS NULL
  AND id <> '1a56cca5-06d5-4ec1-9689-150952ebb112'::uuid;

-- Update get_room_race_snapshot preserving 1-arg compatibility while adding server_time & rematch_session
DROP FUNCTION IF EXISTS public.get_room_race_snapshot(uuid);
DROP FUNCTION IF EXISTS public.get_room_race_snapshot(uuid, uuid);

CREATE FUNCTION public.get_room_race_snapshot(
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
    'player_count', (
      SELECT COUNT(*)::integer
      FROM public.room_race_players rp2
      WHERE rp2.session_id = rs.id
        AND rp2.refunded_at IS NULL
    ),
    'player_ids', COALESCE((
      SELECT jsonb_agg(rp2.user_id ORDER BY rp2.seat_number ASC)
      FROM public.room_race_players rp2
      WHERE rp2.session_id = rs.id
        AND rp2.refunded_at IS NULL
    ), '[]'::jsonb)
  )
  INTO v_rematch
  FROM public.room_race_sessions f
  JOIN public.room_race_sessions rs ON rs.id = f.rematch_session_id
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
  FROM public.room_race_sessions s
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
    'players', COALESCE(v_players, '[]'::jsonb),
    'rematch_session', v_rematch,
    'server_time', clock_timestamp()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_room_race_snapshot(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_room_race_snapshot(uuid, uuid) TO authenticated;

-- In-room Race Same-Group Rematch RPC
CREATE OR REPLACE FUNCTION public.request_room_race_rematch(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old public.room_race_sessions%rowtype;
  v_existing public.room_race_sessions%rowtype;
  v_next public.room_race_sessions%rowtype;
  v_wallet_coins integer;
  v_count integer;
  v_seat integer;
  v_cost integer;
  v_players jsonb;
  v_colors text[] := ARRAY['#f43f5e','#3b82f6','#10b981','#f59e0b','#a855f7','#ec4899','#14b8a6','#f97316'];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
  FROM public.room_race_sessions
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
    FROM public.room_race_sessions
    WHERE id = v_old.rematch_session_id
    FOR UPDATE;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'waiting' THEN
      IF EXISTS (
        SELECT 1
        FROM public.room_race_players
        WHERE session_id = v_existing.id
          AND user_id = v_actor
          AND refunded_at IS NULL
      ) THEN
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
        WHERE rp.session_id = v_existing.id
          AND rp.refunded_at IS NULL;

        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', to_jsonb(v_existing),
          'players', COALESCE(v_players, '[]'::jsonb)
        );
      END IF;

      SELECT COUNT(*) INTO v_count
      FROM public.room_race_players
      WHERE session_id = v_existing.id
        AND refunded_at IS NULL;

      IF v_count >= v_existing.max_players THEN
        RETURN jsonb_build_object('success', false, 'error', 'session_full');
      END IF;

      IF COALESCE(v_existing.entry_cost, 0) > 0 AND NOT COALESCE(v_existing.is_staff_practice, false) THEN
        SELECT coins INTO v_wallet_coins
        FROM public.wallets
        WHERE user_id = v_actor
        FOR UPDATE;

        IF v_wallet_coins IS NULL OR v_wallet_coins < v_existing.entry_cost THEN
          RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
        END IF;

        UPDATE public.wallets
        SET coins = coins - v_existing.entry_cost,
            updated_at = clock_timestamp()
        WHERE user_id = v_actor;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_actor,
          'race_join',
          -v_existing.entry_cost,
          'Joined Snakes & Ladders rematch',
          jsonb_build_object('session_id', v_existing.id, 'parent_session_id', v_old.id, 'room_id', v_existing.room_id)
        );
      END IF;

      -- Clean up any previously refunded row for this user or stale refunded seats before assigning next seat
      DELETE FROM public.room_race_players
      WHERE session_id = v_existing.id
        AND user_id = v_actor
        AND refunded_at IS NOT NULL;

      SELECT s_num INTO v_seat
      FROM generate_series(1, v_existing.max_players) s_num
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.room_race_players rp
        WHERE rp.session_id = v_existing.id
          AND rp.seat_number = s_num
      )
      ORDER BY s_num ASC
      LIMIT 1;

      IF v_seat IS NULL THEN
        DELETE FROM public.room_race_players
        WHERE session_id = v_existing.id
          AND refunded_at IS NOT NULL;

        SELECT s_num INTO v_seat
        FROM generate_series(1, v_existing.max_players) s_num
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.room_race_players rp
          WHERE rp.session_id = v_existing.id
            AND rp.seat_number = s_num
        )
        ORDER BY s_num ASC
        LIMIT 1;
      END IF;

      IF v_seat IS NULL THEN
        RAISE EXCEPTION 'session_full';
      END IF;

      INSERT INTO public.room_race_players (session_id, user_id, seat_number, color, position)
      VALUES (
        v_existing.id,
        v_actor,
        v_seat,
        v_colors[LEAST(GREATEST(v_seat, 1), array_length(v_colors, 1))],
        0
      );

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
      WHERE rp.session_id = v_existing.id
        AND rp.refunded_at IS NULL;

      RETURN jsonb_build_object(
        'success', true,
        'created_rematch', false,
        'session', to_jsonb(v_existing),
        'players', COALESCE(v_players, '[]'::jsonb)
      );
    ELSIF v_existing.id IS NOT NULL AND v_existing.status = 'playing' THEN
      IF EXISTS (
        SELECT 1
        FROM public.room_race_players
        WHERE session_id = v_existing.id
          AND user_id = v_actor
          AND refunded_at IS NULL
      ) THEN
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
        WHERE rp.session_id = v_existing.id
          AND rp.refunded_at IS NULL;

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
    WHEN v_old.entry_cost IN (100, 200, 500, 1000, 5000, 10000) THEN v_old.entry_cost
    ELSE 100
  END;

  IF v_cost > 0 THEN
    SELECT coins INTO v_wallet_coins
    FROM public.wallets
    WHERE user_id = v_actor
    FOR UPDATE;

    IF v_wallet_coins IS NULL OR v_wallet_coins < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_enough_coins');
    END IF;
  END IF;

  INSERT INTO public.room_race_sessions (
    room_id,
    created_by,
    max_players,
    entry_cost,
    team_mode,
    platform_fee_percent,
    track_length,
    status,
    is_staff_practice,
    parent_session_id
  )
  VALUES (
    v_old.room_id,
    v_actor,
    v_old.max_players,
    v_cost,
    COALESCE(v_old.team_mode, false),
    COALESCE(v_old.platform_fee_percent, 10),
    100,
    'waiting',
    false,
    v_old.id
  )
  RETURNING * INTO v_next;

  UPDATE public.room_race_sessions
  SET rematch_session_id = v_next.id
  WHERE id = v_old.id;

  IF v_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins - v_cost,
        updated_at = clock_timestamp()
    WHERE user_id = v_actor;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'race_rematch_stake',
      -v_cost,
      'Snakes & Ladders rematch stake',
      jsonb_build_object('session_id', v_next.id, 'parent_session_id', v_old.id, 'room_id', v_old.room_id)
    );
  END IF;

  INSERT INTO public.room_race_players (session_id, user_id, seat_number, color, position)
  VALUES (v_next.id, v_actor, 1, v_colors[1], 0);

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
  WHERE rp.session_id = v_next.id
    AND rp.refunded_at IS NULL;

  RETURN jsonb_build_object(
    'success', true,
    'created_rematch', true,
    'session', to_jsonb(v_next),
    'players', COALESCE(v_players, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.request_room_race_rematch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_room_race_rematch(uuid) TO authenticated;

-- ============================================================================
-- 2. STANDALONE ARCADE SNAKES & LADDERS TABLES, RLS & REALTIME
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.arcade_race_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL CHECK (mode IN ('public', 'friends')),
  invite_code text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_players integer NOT NULL CHECK (max_players IN (2, 4, 6, 8)),
  entry_cost integer NOT NULL CHECK (entry_cost IN (100, 200, 500, 1000, 5000, 10000)),
  platform_fee_percent integer NOT NULL DEFAULT 10 CHECK (platform_fee_percent BETWEEN 0 AND 30),
  team_mode boolean NOT NULL DEFAULT false,
  track_length integer NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished', 'cancelled')),
  is_staff_practice boolean NOT NULL DEFAULT false,
  player_count integer NOT NULL DEFAULT 0,
  current_turn_user_id uuid REFERENCES public.profiles(id),
  turn_started_at timestamptz,
  last_move jsonb,
  auto_start_at timestamptz,
  winner_id uuid REFERENCES public.profiles(id),
  winner_coins integer NOT NULL DEFAULT 0,
  parent_session_id uuid REFERENCES public.arcade_race_sessions(id) ON DELETE SET NULL,
  rematch_session_id uuid REFERENCES public.arcade_race_sessions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.arcade_race_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_race_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seat_number integer NOT NULL,
  color text NOT NULL DEFAULT '#f43f5e',
  team_key text,
  position integer NOT NULL DEFAULT 0,
  last_roll integer,
  left_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_race_players_active_user
  ON public.arcade_race_players (session_id, user_id)
  WHERE refunded_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_arcade_race_players_active_seat
  ON public.arcade_race_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_arcade_race_sessions_lobby
  ON public.arcade_race_sessions (mode, status, entry_cost, created_at DESC);

CREATE TABLE IF NOT EXISTS public.arcade_race_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.arcade_race_sessions(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, invitee_id)
);

ALTER TABLE public.arcade_race_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_race_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_race_invites ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.arcade_race_sessions, public.arcade_race_players, public.arcade_race_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.arcade_race_sessions, public.arcade_race_players TO anon, authenticated;
GRANT SELECT ON public.arcade_race_invites TO authenticated;

DROP POLICY IF EXISTS arcade_race_sessions_read ON public.arcade_race_sessions;
CREATE POLICY arcade_race_sessions_read ON public.arcade_race_sessions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS arcade_race_players_read ON public.arcade_race_players;
CREATE POLICY arcade_race_players_read ON public.arcade_race_players
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS arcade_race_invites_read ON public.arcade_race_invites;
CREATE POLICY arcade_race_invites_read ON public.arcade_race_invites
  FOR SELECT TO authenticated
  USING (auth.uid() IN (inviter_id, invitee_id));

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.arcade_race_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.arcade_race_sessions
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DO $rt_arcade_race$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['arcade_race_sessions', 'arcade_race_players', 'arcade_race_invites'] LOOP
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
END $rt_arcade_race$;

-- ============================================================================
-- 3. INTERNAL HELPERS FOR STANDALONE ARCADE SNAKES & LADDERS
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.arcade_race_session_json(p_session_id uuid)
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
        'position', ap.position,
        'last_roll', ap.last_roll,
        'left_at', ap.left_at,
        'joined_at', ap.joined_at,
        'name', COALESCE(pp.name, 'Player'),
        'avatar_url', pp.avatar_url
      ) ORDER BY ap.seat_number ASC)
      FROM public.arcade_race_players ap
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
      'player_count', rs.player_count,
      'auto_start_at', rs.auto_start_at,
      'player_ids', COALESCE((
        SELECT jsonb_agg(ap2.user_id ORDER BY ap2.seat_number ASC)
        FROM public.arcade_race_players ap2
        WHERE ap2.session_id = rs.id AND ap2.refunded_at IS NULL
      ), '[]'::jsonb)
    ) ELSE NULL END
  )
  FROM public.arcade_race_sessions s
  LEFT JOIN public.profiles cp ON cp.id = s.created_by
  LEFT JOIN public.arcade_race_sessions rs ON rs.id = s.rematch_session_id
  WHERE s.id = p_session_id;
$function$;

REVOKE ALL ON FUNCTION famo_private.arcade_race_session_json(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.start_arcade_race_internal(p_session_id uuid)
RETURNS public.arcade_race_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_s public.arcade_race_sessions%rowtype;
  v_cnt integer;
  v_first_user uuid;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN v_s;
  END IF;

  SELECT COUNT(*) INTO v_cnt
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF v_cnt < 2 THEN
    RETURN v_s;
  END IF;

  IF v_s.team_mode THEN
    WITH ranked AS (
      SELECT
        id,
        row_number() OVER (ORDER BY seat_number ASC)::integer AS rn
      FROM public.arcade_race_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
        AND left_at IS NULL
    )
    UPDATE public.arcade_race_players ap
    SET team_key = CASE WHEN (ranked.rn % 2) = 1 THEN 'A' ELSE 'B' END
    FROM ranked
    WHERE ap.id = ranked.id
      AND ap.team_key IS NULL;
  END IF;

  SELECT user_id INTO v_first_user
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL
  ORDER BY seat_number ASC
  LIMIT 1;

  IF v_first_user IS NULL THEN
    RETURN v_s;
  END IF;

  UPDATE public.arcade_race_sessions
  SET status = 'playing',
      started_at = clock_timestamp(),
      turn_started_at = clock_timestamp(),
      auto_start_at = NULL,
      current_turn_user_id = v_first_user,
      player_count = v_cnt
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN v_s;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.start_arcade_race_internal(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.roll_arcade_race_internal(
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
  v_s public.arcade_race_sessions%rowtype;
  v_player public.arcade_race_players%rowtype;
  v_turn_uid uuid;
  v_roll integer;
  v_from_pos integer;
  v_new_position integer;
  v_final_position integer;
  v_steps_left integer;
  v_next_player_id uuid;
  v_total_players integer;
  v_total_coins integer;
  v_fee integer;
  v_winner_coins integer;
  v_bumped_player record;
  v_bumped_ids uuid[] := ARRAY[]::uuid[];
  v_special_event text := '';
  v_seq integer;
  v_last_move jsonb;
  v_ladders integer[][] := ARRAY[[4,14],[9,31],[20,38],[28,84],[40,59],[51,67]];
  v_snakes  integer[][] := ARRAY[[17,7],[54,34],[62,19],[64,60],[87,24],[93,73]];
  i integer;
BEGIN
  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'playing' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'game_not_active',
      'session', famo_private.arcade_race_session_json(v_s.id)
    );
  END IF;

  IF p_actor_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.arcade_race_players ap
      WHERE ap.session_id = v_s.id
        AND ap.user_id = p_actor_id
        AND ap.refunded_at IS NULL
        AND ap.left_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
    END IF;

    IF NOT COALESCE(p_timeout_auto, false) AND v_s.current_turn_user_id IS DISTINCT FROM p_actor_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_your_turn');
    END IF;

    IF COALESCE(p_timeout_auto, false)
       AND v_s.current_turn_user_id IS DISTINCT FROM p_actor_id
       AND clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '15 seconds' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'turn_timer_not_expired',
        'session', famo_private.arcade_race_session_json(v_s.id)
      );
    END IF;
  ELSE
    IF NOT COALESCE(p_timeout_auto, false)
       OR clock_timestamp() < COALESCE(v_s.turn_started_at, v_s.started_at, v_s.created_at) + interval '15 seconds' THEN
      RETURN jsonb_build_object('success', false, 'error', 'turn_timer_not_expired');
    END IF;
  END IF;

  v_turn_uid := v_s.current_turn_user_id;

  SELECT * INTO v_player
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND user_id = v_turn_uid
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF NOT FOUND THEN
    SELECT * INTO v_player
    FROM public.arcade_race_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
      AND left_at IS NULL
    ORDER BY seat_number ASC
    LIMIT 1;

    IF NOT FOUND THEN
      UPDATE public.arcade_race_sessions
      SET status = 'finished',
          finished_at = clock_timestamp()
      WHERE id = v_s.id;
      RETURN jsonb_build_object('success', false, 'error', 'no_active_players', 'session', famo_private.arcade_race_session_json(v_s.id));
    END IF;

    v_turn_uid := v_player.user_id;
  END IF;

  v_roll := floor(random() * 6 + 1)::integer;
  v_from_pos := COALESCE(v_player.position, 0);
  v_seq := COALESCE((v_s.last_move->>'seq')::integer, 0) + 1;
  v_steps_left := COALESCE(v_s.track_length, 100) - v_from_pos;

  -- Exact overshoot rule: stay at current position and advance turn
  IF v_roll > v_steps_left THEN
    UPDATE public.arcade_race_players
    SET last_roll = v_roll
    WHERE id = v_player.id;

    SELECT user_id INTO v_next_player_id
    FROM public.arcade_race_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
      AND left_at IS NULL
      AND seat_number > v_player.seat_number
    ORDER BY seat_number ASC
    LIMIT 1;

    IF v_next_player_id IS NULL THEN
      SELECT user_id INTO v_next_player_id
      FROM public.arcade_race_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
        AND left_at IS NULL
      ORDER BY seat_number ASC
      LIMIT 1;
    END IF;

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'user_id', v_turn_uid,
      'roll', v_roll,
      'from_pos', v_from_pos,
      'new_position', v_from_pos,
      'final_position', v_from_pos,
      'special_event', 'overshoot',
      'bumped_user_ids', '[]'::jsonb,
      'auto_rolled', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_race_sessions
    SET current_turn_user_id = v_next_player_id,
        turn_started_at = clock_timestamp(),
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_from_pos,
      'new_position', v_from_pos,
      'final_position', v_from_pos,
      'special_event', 'overshoot',
      'bumped_user_ids', '[]'::jsonb,
      'winner', false,
      'next_turn_user_id', v_next_player_id,
      'auto_rolled', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_race_session_json(v_s.id)
    );
  END IF;

  v_new_position := v_from_pos + v_roll;
  v_final_position := v_new_position;

  FOR i IN 1..array_length(v_ladders, 1) LOOP
    IF v_new_position = v_ladders[i][1] THEN
      v_final_position := v_ladders[i][2];
      v_special_event := 'ladder';
      EXIT;
    END IF;
  END LOOP;

  IF v_special_event = '' THEN
    FOR i IN 1..array_length(v_snakes, 1) LOOP
      IF v_new_position = v_snakes[i][1] THEN
        v_final_position := v_snakes[i][2];
        v_special_event := 'snake';
        EXIT;
      END IF;
    END LOOP;
  END IF;

  -- Bump opponents at final_position (teammates in 2v2 are never bumped)
  FOR v_bumped_player IN
    SELECT ap.id, ap.user_id, ap.team_key
    FROM public.arcade_race_players ap
    WHERE ap.session_id = v_s.id
      AND ap.user_id <> v_turn_uid
      AND ap.refunded_at IS NULL
      AND ap.left_at IS NULL
      AND ap.position = v_final_position
      AND (
        NOT COALESCE(v_s.team_mode, false)
        OR ap.team_key IS NULL
        OR v_player.team_key IS NULL
        OR ap.team_key <> v_player.team_key
      )
    ORDER BY ap.seat_number ASC
  LOOP
    UPDATE public.arcade_race_players
    SET position = 0
    WHERE id = v_bumped_player.id;

    v_bumped_ids := array_append(v_bumped_ids, v_bumped_player.user_id);
    IF v_special_event = '' THEN
      v_special_event := 'bump';
    ELSE
      v_special_event := v_special_event || ',bump';
    END IF;
  END LOOP;

  UPDATE public.arcade_race_players
  SET position = v_final_position,
      last_roll = v_roll
  WHERE id = v_player.id;

  IF v_final_position >= COALESCE(v_s.track_length, 100) THEN
    SELECT COUNT(*) INTO v_total_players
    FROM public.arcade_race_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL;

    v_total_coins := COALESCE(v_s.entry_cost, 0) * COALESCE(v_total_players, 0);
    v_fee := (v_total_coins * COALESCE(v_s.platform_fee_percent, 10)) / 100;
    v_winner_coins := CASE WHEN v_s.is_staff_practice THEN 0 ELSE GREATEST(0, v_total_coins - v_fee) END;

    IF v_winner_coins > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_winner_coins,
          updated_at = clock_timestamp()
      WHERE user_id = v_turn_uid;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'winner_wallet_missing';
      END IF;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_turn_uid,
        'arcade_race_winnings',
        v_winner_coins,
        'Arcade Snakes & Ladders winnings',
        jsonb_build_object('session_id', v_s.id, 'total_coins', v_total_coins, 'platform_fee', v_fee)
      );
    END IF;

    v_last_move := jsonb_build_object(
      'seq', v_seq,
      'user_id', v_turn_uid,
      'roll', v_roll,
      'from_pos', v_from_pos,
      'new_position', v_new_position,
      'final_position', v_final_position,
      'special_event', NULLIF(v_special_event, ''),
      'bumped_user_ids', COALESCE(to_jsonb(v_bumped_ids), '[]'::jsonb),
      'auto_rolled', COALESCE(p_timeout_auto, false),
      'ts', clock_timestamp()
    );

    UPDATE public.arcade_race_sessions
    SET status = 'finished',
        winner_id = v_turn_uid,
        winner_coins = v_winner_coins,
        finished_at = clock_timestamp(),
        last_move = v_last_move
    WHERE id = v_s.id;

    RETURN jsonb_build_object(
      'success', true,
      'roll', v_roll,
      'from_pos', v_from_pos,
      'new_position', v_new_position,
      'final_position', v_final_position,
      'special_event', NULLIF(v_special_event, ''),
      'bumped_user_ids', COALESCE(to_jsonb(v_bumped_ids), '[]'::jsonb),
      'winner', true,
      'winner_coins', v_winner_coins,
      'auto_rolled', COALESCE(p_timeout_auto, false),
      'last_move', v_last_move,
      'session', famo_private.arcade_race_session_json(v_s.id)
    );
  END IF;

  SELECT user_id INTO v_next_player_id
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL
    AND seat_number > v_player.seat_number
  ORDER BY seat_number ASC
  LIMIT 1;

  IF v_next_player_id IS NULL THEN
    SELECT user_id INTO v_next_player_id
    FROM public.arcade_race_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
      AND left_at IS NULL
    ORDER BY seat_number ASC
    LIMIT 1;
  END IF;

  v_last_move := jsonb_build_object(
    'seq', v_seq,
    'user_id', v_turn_uid,
    'roll', v_roll,
    'from_pos', v_from_pos,
    'new_position', v_new_position,
    'final_position', v_final_position,
    'special_event', NULLIF(v_special_event, ''),
    'bumped_user_ids', COALESCE(to_jsonb(v_bumped_ids), '[]'::jsonb),
    'auto_rolled', COALESCE(p_timeout_auto, false),
    'ts', clock_timestamp()
  );

  UPDATE public.arcade_race_sessions
  SET current_turn_user_id = v_next_player_id,
      turn_started_at = clock_timestamp(),
      last_move = v_last_move
  WHERE id = v_s.id;

  RETURN jsonb_build_object(
    'success', true,
    'roll', v_roll,
    'from_pos', v_from_pos,
    'new_position', v_new_position,
    'final_position', v_final_position,
    'special_event', NULLIF(v_special_event, ''),
    'bumped_user_ids', COALESCE(to_jsonb(v_bumped_ids), '[]'::jsonb),
    'winner', false,
    'next_turn_user_id', v_next_player_id,
    'auto_rolled', COALESCE(p_timeout_auto, false),
    'last_move', v_last_move,
    'session', famo_private.arcade_race_session_json(v_s.id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.roll_arcade_race_internal(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. PUBLIC RPCs FOR STANDALONE ARCADE SNAKES & LADDERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.create_arcade_race_session(
  p_mode text DEFAULT 'public',
  p_max_players integer DEFAULT 4,
  p_entry_cost integer DEFAULT 100,
  p_team_mode boolean DEFAULT false,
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
  v_code text;
  v_wallet_coins integer;
  v_session public.arcade_race_sessions%rowtype;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_max_players NOT IN (2, 4, 6, 8) THEN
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

  INSERT INTO public.arcade_race_sessions (
    mode,
    invite_code,
    created_by,
    max_players,
    entry_cost,
    team_mode,
    track_length,
    status,
    is_staff_practice,
    player_count,
    auto_start_at
  )
  VALUES (
    v_mode,
    v_code,
    v_actor,
    p_max_players,
    v_cost,
    v_team_mode,
    100,
    'waiting',
    false,
    0,
    NULL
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
      'arcade_race_stake',
      -v_cost,
      'Arcade Snakes & Ladders stake',
      jsonb_build_object('session_id', v_session.id)
    );

    INSERT INTO public.arcade_race_players (
      session_id,
      user_id,
      seat_number,
      color,
      team_key,
      position
    )
    VALUES (
      v_session.id,
      v_actor,
      1,
      '#f43f5e',
      CASE WHEN v_team_mode THEN 'A' ELSE NULL END,
      0
    );

    UPDATE public.arcade_race_sessions
    SET player_count = 1
    WHERE id = v_session.id
    RETURNING * INTO v_session;
  END IF;

  RETURN famo_private.arcade_race_session_json(v_session.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_arcade_race_session(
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
  v_s public.arcade_race_sessions%rowtype;
  v_clean_code text := NULLIF(upper(btrim(COALESCE(p_invite_code, ''))), '');
  v_count integer;
  v_seat integer := 1;
  v_wallet_coins integer;
  v_team_a_count integer;
  v_team_b_count integer;
  v_team_key text;
  v_colors text[] := ARRAY['#f43f5e','#3b82f6','#10b981','#f59e0b','#a855f7','#ec4899','#14b8a6','#f97316'];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_session_id IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_race_sessions
    WHERE id = p_session_id
    FOR UPDATE;
  ELSIF v_clean_code IS NOT NULL THEN
    SELECT * INTO v_s
    FROM public.arcade_race_sessions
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
     AND NOT EXISTS (SELECT 1 FROM public.arcade_race_invites ai WHERE ai.session_id = v_s.id AND ai.invitee_id = v_actor)
     AND COALESCE(v_clean_code, '') IS DISTINCT FROM upper(COALESCE(v_s.invite_code, '')) THEN
    RAISE EXCEPTION 'friends_invite_required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.arcade_race_players
    WHERE session_id = v_s.id AND user_id = v_actor AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_joined', true,
      'session', famo_private.arcade_race_session_json(v_s.id)
    );
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.arcade_race_players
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
      'arcade_race_stake',
      -v_s.entry_cost,
      'Arcade Snakes & Ladders stake',
      jsonb_build_object('session_id', v_s.id)
    );
  END IF;

  SELECT s_num INTO v_seat
  FROM generate_series(1, v_s.max_players) s_num
  WHERE NOT EXISTS (
    SELECT 1 FROM public.arcade_race_players ap
    WHERE ap.session_id = v_s.id AND ap.seat_number = s_num AND ap.refunded_at IS NULL
  )
  ORDER BY s_num ASC
  LIMIT 1;

  IF v_s.team_mode THEN
    SELECT
      COUNT(*) FILTER (WHERE team_key = 'A'),
      COUNT(*) FILTER (WHERE team_key = 'B')
    INTO v_team_a_count, v_team_b_count
    FROM public.arcade_race_players
    WHERE session_id = v_s.id AND refunded_at IS NULL;

    IF COALESCE(v_team_a_count, 0) < 2 AND ((v_seat % 2) = 1 OR COALESCE(v_team_b_count, 0) >= 2) THEN
      v_team_key := 'A';
    ELSE
      v_team_key := 'B';
    END IF;
  ELSE
    v_team_key := NULL;
  END IF;

  INSERT INTO public.arcade_race_players (
    session_id,
    user_id,
    seat_number,
    color,
    team_key,
    position
  )
  VALUES (
    v_s.id,
    v_actor,
    v_seat,
    v_colors[LEAST(GREATEST(v_seat, 1), array_length(v_colors, 1))],
    v_team_key,
    0
  );

  v_count := v_count + 1;

  UPDATE public.arcade_race_sessions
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
    'session', famo_private.arcade_race_session_json(v_s.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.quick_join_arcade_race(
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
  FROM public.arcade_race_sessions s
  WHERE s.mode = 'public'
    AND s.status = 'waiting'
    AND NOT s.is_staff_practice
    AND s.player_count < s.max_players
    AND s.entry_cost BETWEEN v_min AND v_max
    AND NOT EXISTS (
      SELECT 1 FROM public.arcade_race_players ap
      WHERE ap.session_id = s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
    )
  ORDER BY s.player_count DESC, s.created_at ASC
  LIMIT 1
  FOR UPDATE OF s SKIP LOCKED;

  IF v_cand IS NOT NULL THEN
    v_res := public.join_arcade_race_session(v_cand, NULL);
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

CREATE OR REPLACE FUNCTION public.leave_arcade_race_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_race_sessions%rowtype;
  v_rem integer;
  v_next_host uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_leave_after_start');
  END IF;

  UPDATE public.arcade_race_players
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
      'arcade_race_refund',
      v_s.entry_cost,
      'Left Arcade Snakes & Ladders before start',
      jsonb_build_object('session_id', v_s.id)
    );
  END IF;

  SELECT COUNT(*) INTO v_rem
  FROM public.arcade_race_players
  WHERE session_id = v_s.id AND refunded_at IS NULL;

  SELECT ap.user_id INTO v_next_host
  FROM public.arcade_race_players ap
  WHERE ap.session_id = v_s.id AND ap.refunded_at IS NULL
  ORDER BY ap.seat_number ASC
  LIMIT 1;

  UPDATE public.arcade_race_sessions
  SET player_count = v_rem,
      auto_start_at = NULL,
      created_by = CASE WHEN v_rem > 0 AND created_by = v_actor AND v_next_host IS NOT NULL THEN v_next_host ELSE created_by END,
      status = CASE WHEN v_rem = 0 THEN 'cancelled' ELSE status END,
      cancelled_at = CASE WHEN v_rem = 0 THEN clock_timestamp() ELSE cancelled_at END
  WHERE id = v_s.id
  RETURNING * INTO v_s;

  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_race_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_arcade_race_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_race_sessions%rowtype;
  v_pl record;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_race_sessions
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
    FROM public.arcade_race_players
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
        'arcade_race_refund',
        v_s.entry_cost,
        'Arcade Snakes & Ladders cancelled',
        jsonb_build_object('session_id', v_s.id, 'actor_id', v_actor)
      );
    END IF;

    UPDATE public.arcade_race_players
    SET refunded_at = clock_timestamp()
    WHERE session_id = v_s.id AND user_id = v_pl.user_id AND refunded_at IS NULL;
  END LOOP;

  UPDATE public.arcade_race_sessions
  SET status = 'cancelled',
      player_count = 0,
      auto_start_at = NULL,
      cancelled_at = clock_timestamp()
  WHERE id = v_s.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_arcade_race_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_race_sessions%rowtype;
  v_cnt integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status = 'playing' THEN
    RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_race_session_json(v_s.id));
  END IF;

  IF v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_already_finished');
  END IF;

  SELECT COUNT(*) INTO v_cnt
  FROM public.arcade_race_players
  WHERE session_id = v_s.id AND refunded_at IS NULL AND left_at IS NULL;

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
        'session', famo_private.arcade_race_session_json(v_s.id)
      );
    END IF;
  END IF;

  v_s := famo_private.start_arcade_race_internal(v_s.id);
  RETURN jsonb_build_object('success', true, 'session', famo_private.arcade_race_session_json(v_s.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.roll_arcade_race_dice(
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

  RETURN famo_private.roll_arcade_race_internal(p_session_id, v_actor, COALESCE(p_timeout_auto, false));
END;
$function$;

CREATE OR REPLACE FUNCTION public.resign_arcade_race_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_s public.arcade_race_sessions%rowtype;
  v_player public.arcade_race_players%rowtype;
  v_active_count integer;
  v_winner_id uuid;
  v_total_players integer;
  v_total_coins integer;
  v_fee integer;
  v_winner_coins integer;
  v_next_turn uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
  END IF;

  IF v_s.status <> 'playing' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'session_not_active',
      'session', famo_private.arcade_race_session_json(v_s.id)
    );
  END IF;

  SELECT * INTO v_player
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND user_id = v_actor
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_session');
  END IF;

  UPDATE public.arcade_race_players
  SET left_at = clock_timestamp()
  WHERE id = v_player.id;

  SELECT COUNT(*) INTO v_active_count
  FROM public.arcade_race_players
  WHERE session_id = v_s.id
    AND refunded_at IS NULL
    AND left_at IS NULL;

  IF v_active_count <= 1 THEN
    IF v_active_count = 1 THEN
      SELECT user_id INTO v_winner_id
      FROM public.arcade_race_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
        AND left_at IS NULL
      ORDER BY seat_number ASC
      LIMIT 1;

      SELECT COUNT(*) INTO v_total_players
      FROM public.arcade_race_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL;

      v_total_coins := COALESCE(v_s.entry_cost, 0) * COALESCE(v_total_players, 0);
      v_fee := (v_total_coins * COALESCE(v_s.platform_fee_percent, 10)) / 100;
      v_winner_coins := CASE WHEN v_s.is_staff_practice THEN 0 ELSE GREATEST(0, v_total_coins - v_fee) END;

      IF v_winner_coins > 0 AND v_winner_id IS NOT NULL THEN
        UPDATE public.wallets
        SET coins = coins + v_winner_coins,
            updated_at = clock_timestamp()
        WHERE user_id = v_winner_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'winner_wallet_missing';
        END IF;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_winner_id,
          'arcade_race_winnings',
          v_winner_coins,
          'Arcade Snakes & Ladders forfeit winnings',
          jsonb_build_object('session_id', v_s.id, 'total_coins', v_total_coins, 'platform_fee', v_fee, 'reason', 'opponent_resigned')
        );
      END IF;

      UPDATE public.arcade_race_sessions
      SET status = 'finished',
          winner_id = v_winner_id,
          winner_coins = v_winner_coins,
          finished_at = clock_timestamp()
      WHERE id = v_s.id;

      RETURN jsonb_build_object(
        'success', true,
        'resigned', true,
        'game_ended', true,
        'winner_id', v_winner_id,
        'winner_coins', v_winner_coins,
        'session', famo_private.arcade_race_session_json(v_s.id)
      );
    ELSE
      UPDATE public.arcade_race_sessions
      SET status = 'finished',
          finished_at = clock_timestamp()
      WHERE id = v_s.id;

      RETURN jsonb_build_object(
        'success', true,
        'resigned', true,
        'game_ended', true,
        'winner_id', NULL,
        'winner_coins', 0,
        'session', famo_private.arcade_race_session_json(v_s.id)
      );
    END IF;
  END IF;

  IF v_s.current_turn_user_id = v_actor THEN
    SELECT user_id INTO v_next_turn
    FROM public.arcade_race_players
    WHERE session_id = v_s.id
      AND refunded_at IS NULL
      AND left_at IS NULL
      AND seat_number > v_player.seat_number
    ORDER BY seat_number ASC
    LIMIT 1;

    IF v_next_turn IS NULL THEN
      SELECT user_id INTO v_next_turn
      FROM public.arcade_race_players
      WHERE session_id = v_s.id
        AND refunded_at IS NULL
        AND left_at IS NULL
      ORDER BY seat_number ASC
      LIMIT 1;
    END IF;

    UPDATE public.arcade_race_sessions
    SET current_turn_user_id = v_next_turn,
        turn_started_at = clock_timestamp()
    WHERE id = v_s.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'resigned', true,
    'game_ended', false,
    'session', famo_private.arcade_race_session_json(v_s.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_arcade_race_rematch(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_old public.arcade_race_sessions%rowtype;
  v_existing public.arcade_race_sessions%rowtype;
  v_next public.arcade_race_sessions%rowtype;
  v_wallet_coins integer;
  v_code text;
  v_join_res jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
  FROM public.arcade_race_sessions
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
     AND NOT EXISTS (SELECT 1 FROM public.arcade_race_players WHERE session_id = v_old.id AND user_id = v_actor)
     AND NOT EXISTS (SELECT 1 FROM public.arcade_race_invites WHERE session_id = v_old.id AND invitee_id = v_actor) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_old.rematch_session_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.arcade_race_sessions
    WHERE id = v_old.rematch_session_id;

    IF v_existing.id IS NOT NULL AND v_existing.status = 'waiting' THEN
      IF v_existing.mode = 'friends' THEN
        INSERT INTO public.arcade_race_invites (session_id, inviter_id, invitee_id)
        VALUES (v_existing.id, v_existing.created_by, v_actor)
        ON CONFLICT (session_id, invitee_id) DO NOTHING;
      END IF;
      v_join_res := public.join_arcade_race_session(v_existing.id, v_existing.invite_code);
      RETURN v_join_res || jsonb_build_object('created_rematch', false);
    ELSIF v_existing.id IS NOT NULL AND v_existing.status = 'playing' THEN
      IF EXISTS (
        SELECT 1 FROM public.arcade_race_players
        WHERE session_id = v_existing.id AND user_id = v_actor AND refunded_at IS NULL
      ) THEN
        RETURN jsonb_build_object(
          'success', true,
          'already_joined', true,
          'created_rematch', false,
          'session', famo_private.arcade_race_session_json(v_existing.id)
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

  INSERT INTO public.arcade_race_sessions (
    mode,
    invite_code,
    created_by,
    max_players,
    entry_cost,
    platform_fee_percent,
    team_mode,
    track_length,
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
    COALESCE(v_old.team_mode, false),
    COALESCE(v_old.track_length, 100),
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
    'arcade_race_stake',
    -v_old.entry_cost,
    'Arcade Snakes & Ladders rematch stake',
    jsonb_build_object('session_id', v_next.id, 'parent_session_id', v_old.id)
  );

  INSERT INTO public.arcade_race_players (
    session_id,
    user_id,
    seat_number,
    color,
    team_key,
    position
  )
  VALUES (
    v_next.id,
    v_actor,
    1,
    '#f43f5e',
    CASE WHEN COALESCE(v_old.team_mode, false) THEN 'A' ELSE NULL END,
    0
  );

  UPDATE public.arcade_race_sessions
  SET rematch_session_id = v_next.id
  WHERE id = v_old.id;

  INSERT INTO public.arcade_race_invites (session_id, inviter_id, invitee_id)
  SELECT DISTINCT v_next.id, v_actor, ap.user_id
  FROM public.arcade_race_players ap
  WHERE ap.session_id = v_old.id
    AND ap.refunded_at IS NULL
    AND ap.user_id <> v_actor
  ON CONFLICT (session_id, invitee_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'created_rematch', true,
    'session', famo_private.arcade_race_session_json(v_next.id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.invite_friend_to_arcade_race(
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
  v_s public.arcade_race_sessions%rowtype;
  v_actor_name text;
BEGIN
  IF v_actor IS NULL OR p_friend_id IS NULL OR p_friend_id = v_actor THEN
    RAISE EXCEPTION 'invalid_invite_target' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s
  FROM public.arcade_race_sessions
  WHERE id = p_session_id;

  IF NOT FOUND OR v_s.status <> 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_unavailable');
  END IF;

  IF v_s.created_by <> v_actor AND NOT EXISTS (
    SELECT 1 FROM public.arcade_race_players ap
    WHERE ap.session_id = v_s.id AND ap.user_id = v_actor AND ap.refunded_at IS NULL
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.arcade_race_invites (session_id, inviter_id, invitee_id)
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
    'arcade_race',
    NULL,
    v_actor_name || ' invited you to Snakes & Ladders (' || v_s.entry_cost || ' Coins)' ||
      CASE WHEN v_s.invite_code IS NOT NULL THEN ' · #' || v_s.invite_code ELSE '' END
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_arcade_race_lobby(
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
    FROM public.arcade_race_sessions
    WHERE NOT is_staff_practice
      AND status IN ('waiting', 'playing')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_rec.status = 'playing'
       AND clock_timestamp() >= COALESCE(v_rec.turn_started_at, v_rec.started_at, v_rec.created_at) + interval '16 seconds' THEN
      PERFORM famo_private.roll_arcade_race_internal(v_rec.id, NULL, true);
    ELSIF v_rec.status = 'waiting' AND v_rec.player_count >= v_rec.max_players THEN
      IF v_rec.auto_start_at IS NOT NULL AND clock_timestamp() >= v_rec.auto_start_at THEN
        PERFORM famo_private.start_arcade_race_internal(v_rec.id);
      ELSIF v_rec.mode = 'public' AND v_rec.auto_start_at IS NULL THEN
        UPDATE public.arcade_race_sessions
        SET auto_start_at = clock_timestamp() + interval '4 seconds'
        WHERE id = v_rec.id;
      END IF;
    ELSIF v_rec.status = 'waiting' AND v_rec.created_at < clock_timestamp() - interval '6 hours' THEN
      FOR v_pl IN
        SELECT ap.user_id, s.entry_cost, s.is_staff_practice
        FROM public.arcade_race_players ap
        JOIN public.arcade_race_sessions s ON s.id = ap.session_id
        WHERE ap.session_id = v_rec.id AND ap.refunded_at IS NULL
      LOOP
        IF NOT v_pl.is_staff_practice AND v_pl.entry_cost > 0 THEN
          UPDATE public.wallets
          SET coins = coins + v_pl.entry_cost,
              updated_at = clock_timestamp()
          WHERE user_id = v_pl.user_id;

          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_pl.user_id,
            'arcade_race_refund',
            v_pl.entry_cost,
            'Arcade Snakes & Ladders expired',
            jsonb_build_object('session_id', v_rec.id)
          );
        END IF;

        UPDATE public.arcade_race_players
        SET refunded_at = clock_timestamp()
        WHERE session_id = v_rec.id
          AND user_id = v_pl.user_id
          AND refunded_at IS NULL;
      END LOOP;

      UPDATE public.arcade_race_sessions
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
      famo_private.arcade_race_session_json(s.id) AS row_json
    FROM public.arcade_race_sessions s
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
        famo_private.arcade_race_session_json(s.id) AS row_json
      FROM public.arcade_race_sessions s
      WHERE NOT s.is_staff_practice
        AND s.mode = 'friends'
        AND (s.status IN ('waiting', 'playing') OR (s.status = 'finished' AND s.finished_at > clock_timestamp() - interval '30 seconds'))
        AND (
          s.created_by = v_actor
          OR EXISTS (SELECT 1 FROM public.arcade_race_players ap WHERE ap.session_id = s.id AND ap.user_id = v_actor)
          OR EXISTS (SELECT 1 FROM public.arcade_race_invites ai WHERE ai.session_id = s.id AND ai.invitee_id = v_actor)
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
      'entry_cost', s.entry_cost,
      'max_players', s.max_players,
      'player_count', s.player_count,
      'inviter_id', ai.inviter_id,
      'inviter_name', COALESCE(ip.name, 'Player'),
      'inviter_avatar', ip.avatar_url,
      'created_at', ai.created_at
    ) ORDER BY ai.created_at DESC), '[]'::jsonb)
    INTO v_invites
    FROM public.arcade_race_invites ai
    JOIN public.arcade_race_sessions s ON s.id = ai.session_id
    LEFT JOIN public.profiles ip ON ip.id = ai.inviter_id
    WHERE ai.invitee_id = v_actor
      AND s.status = 'waiting'
      AND NOT s.is_staff_practice;
  ELSE
    v_friends := '[]'::jsonb;
    v_invites := '[]'::jsonb;
  END IF;

  IF p_focus_session_id IS NOT NULL OR v_clean_code IS NOT NULL THEN
    SELECT famo_private.arcade_race_session_json(s.id)
    INTO v_focused
    FROM public.arcade_race_sessions s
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
  public.create_arcade_race_session(text, integer, integer, boolean, boolean),
  public.join_arcade_race_session(uuid, text),
  public.quick_join_arcade_race(integer, integer),
  public.leave_arcade_race_session(uuid),
  public.cancel_arcade_race_session(uuid),
  public.start_arcade_race_session(uuid),
  public.roll_arcade_race_dice(uuid, boolean),
  public.resign_arcade_race_session(uuid),
  public.request_arcade_race_rematch(uuid),
  public.invite_friend_to_arcade_race(uuid, uuid),
  public.list_arcade_race_lobby(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_arcade_race_session(text, integer, integer, boolean, boolean),
  public.join_arcade_race_session(uuid, text),
  public.quick_join_arcade_race(integer, integer),
  public.leave_arcade_race_session(uuid),
  public.cancel_arcade_race_session(uuid),
  public.start_arcade_race_session(uuid),
  public.roll_arcade_race_dice(uuid, boolean),
  public.resign_arcade_race_session(uuid),
  public.request_arcade_race_rematch(uuid),
  public.invite_friend_to_arcade_race(uuid, uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.list_arcade_race_lobby(uuid, text) TO anon, authenticated;

-- ============================================================================
-- 5. GLOBAL LEADERBOARD: INCLUDE STANDALONE ARCADE SNAKES & LADDERS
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
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_spin_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT ap.user_id AS uid, COALESCE(s.started_at, s.finished_at, s.created_at) AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_spin_players ap
    JOIN public.arcade_spin_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND ap.refunded_at IS NULL
      AND ap.user_id IS DISTINCT FROM s.winner_id AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT s.winner_id AS uid, COALESCE(s.finished_at, s.created_at) AS ev_at,
           1::bigint AS wins, 1::bigint AS plays, COALESCE(s.winner_coins, 0)::bigint AS coins,
           (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_race_sessions s, cutoff c
    WHERE s.status = 'finished' AND NOT s.is_staff_practice AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts
    UNION ALL
    SELECT ap.user_id AS uid, COALESCE(s.started_at, s.finished_at, s.created_at) AS ev_at, 0::bigint, 1::bigint, 0::bigint, 20::bigint
    FROM public.arcade_race_players ap
    JOIN public.arcade_race_sessions s ON s.id = ap.session_id, cutoff c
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

REVOKE ALL ON FUNCTION public.get_games_arcade_leaderboard(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_games_arcade_leaderboard(text, integer) TO anon, authenticated;

-- Verify staff fairness policy invariants remain 100% intact
SELECT famo_competitions.require_staff_policy();

COMMIT;

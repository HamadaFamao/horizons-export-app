-- Phase 10.19: Trivia Dash — Dual-Surface (Voice Room + Video Broadcast),
-- Paid-Only Multi-Batch AI Support, +25% Speed Bonus & Streaks, Smart Early Advance,
-- 90/5/5 Host Settlement, Broadcast-End Auto-Refund, and Live Host Directory.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ============================================================================
-- 1. SCHEMA UPDATES ON public.room_trivia_sessions & SECURITY TRIGGER ALIGNMENT
-- ============================================================================

ALTER TABLE public.room_trivia_sessions
  ALTER COLUMN room_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS broadcast_id uuid NULL,
  ADD COLUMN IF NOT EXISTS host_surface text NOT NULL DEFAULT 'room',
  ADD COLUMN IF NOT EXISTS used_ai boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS topic_label text,
  ADD COLUMN IF NOT EXISTS host_user_id uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS is_staff_practice boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_players integer DEFAULT 50;

ALTER TABLE public.room_trivia_sessions
  ALTER COLUMN max_players SET DEFAULT 50;

UPDATE public.room_trivia_sessions
SET max_players = 50
WHERE max_players IS NULL;

ALTER TABLE public.room_trivia_sessions
  DROP CONSTRAINT IF EXISTS room_trivia_sessions_broadcast_id_fkey;

ALTER TABLE public.room_trivia_sessions
  ADD CONSTRAINT room_trivia_sessions_broadcast_id_fkey
  FOREIGN KEY (broadcast_id) REFERENCES famo_private.broadcasts(id) ON DELETE CASCADE;

ALTER TABLE public.room_trivia_sessions
  DROP CONSTRAINT IF EXISTS room_trivia_sessions_context_xor;

ALTER TABLE public.room_trivia_sessions
  ADD CONSTRAINT room_trivia_sessions_context_xor
  CHECK ((room_id IS NOT NULL) <> (broadcast_id IS NOT NULL));

ALTER TABLE public.room_trivia_sessions
  DROP CONSTRAINT IF EXISTS room_trivia_sessions_host_surface_check;

ALTER TABLE public.room_trivia_sessions
  ADD CONSTRAINT room_trivia_sessions_host_surface_check
  CHECK (host_surface IN ('room', 'broadcast'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_room_trivia_open_room
  ON public.room_trivia_sessions (room_id)
  WHERE room_id IS NOT NULL AND status IN ('waiting', 'active');

CREATE UNIQUE INDEX IF NOT EXISTS uq_room_trivia_open_broadcast
  ON public.room_trivia_sessions (broadcast_id)
  WHERE broadcast_id IS NOT NULL AND status IN ('waiting', 'active');

CREATE INDEX IF NOT EXISTS idx_room_trivia_room_status_created
  ON public.room_trivia_sessions (room_id, status, created_at DESC)
  WHERE room_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_room_trivia_broadcast_status_created
  ON public.room_trivia_sessions (broadcast_id, status, created_at DESC)
  WHERE broadcast_id IS NOT NULL;

-- Unify paid/broadcast play across all accounts (matching Spin Phase 10.5, Race Phase 10.7, Ludo Phase 10.17)
-- while keeping staff_practice_zero_economy and famo_competitions.require_staff_policy() 100% intact.
DROP TRIGGER IF EXISTS staff_practice_session ON public.room_trivia_sessions;
DROP TRIGGER IF EXISTS staff_fairness_game_entry ON public.room_trivia_players;

-- ============================================================================
-- 2. PRIVATE DUAL-CONTEXT ACCESS & STREAK HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.trivia_can_manage_context(
  p_room_id uuid,
  p_broadcast_id uuid,
  p_uid uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_b famo_private.broadcasts;
BEGIN
  IF p_uid IS NULL OR ((p_room_id IS NOT NULL) = (p_broadcast_id IS NOT NULL)) THEN
    RETURN false;
  END IF;

  IF p_room_id IS NOT NULL THEN
    RETURN COALESCE(public.can_manage_live_room(p_room_id, p_uid), false)
       AND COALESCE(public.room_voice_access(p_room_id), false);
  END IF;

  SELECT *
  INTO v_b
  FROM famo_private.broadcasts b
  WHERE b.id = p_broadcast_id
    AND b.state IN ('preparing', 'live', 'reconnecting');

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF NOT COALESCE(famo_private.broadcast_allowed(p_uid, v_b), false) THEN
    RETURN false;
  END IF;

  IF p_uid = v_b.host_id THEN
    RETURN true;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM famo_private.broadcast_members m
    WHERE m.broadcast_id = v_b.id
      AND m.user_id = p_uid
      AND m.admitted = true
      AND m.moderator = true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.trivia_can_access_context(
  p_room_id uuid,
  p_broadcast_id uuid,
  p_uid uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_b famo_private.broadcasts;
BEGIN
  IF p_uid IS NULL OR ((p_room_id IS NOT NULL) = (p_broadcast_id IS NOT NULL)) THEN
    RETURN false;
  END IF;

  IF p_room_id IS NOT NULL THEN
    RETURN COALESCE(public.room_voice_access(p_room_id), false);
  END IF;

  SELECT *
  INTO v_b
  FROM famo_private.broadcasts b
  WHERE b.id = p_broadcast_id
    AND b.state IN ('preparing', 'live', 'reconnecting');

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN COALESCE(famo_private.broadcast_allowed(p_uid, v_b), false);
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.trivia_compute_streak(
  p_answers jsonb,
  p_upto_q integer
)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_q integer;
  v_streak integer := 0;
  v_hit boolean;
BEGIN
  IF p_upto_q IS NULL OR p_upto_q < 1 OR p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
    RETURN 0;
  END IF;

  v_q := p_upto_q;
  WHILE v_q >= 1 LOOP
    SELECT (elem->>'correct')::boolean
    INTO v_hit
    FROM jsonb_array_elements(p_answers) elem
    WHERE (elem->>'q')::integer = v_q
    LIMIT 1;

    IF v_hit IS TRUE THEN
      v_streak := v_streak + 1;
      v_q := v_q - 1;
    ELSE
      EXIT;
    END IF;
  END LOOP;

  RETURN v_streak;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.trivia_can_manage_context(uuid, uuid, uuid),
  famo_private.trivia_can_access_context(uuid, uuid, uuid),
  famo_private.trivia_compute_streak(jsonb, integer)
  FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 3. CREATE TRIVIA SESSION (DUAL CONTEXT + PAID-ONLY AI + 50 MAX PLAYERS)
-- ============================================================================

DROP FUNCTION IF EXISTS public.create_trivia_session(uuid, integer, integer, integer, text, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.create_trivia_session(
  p_room_id uuid DEFAULT NULL,
  p_entry_cost integer DEFAULT 0,
  p_time_per_question integer DEFAULT 15,
  p_points_per_question integer DEFAULT 100,
  p_mode text DEFAULT 'solo',
  p_questions jsonb DEFAULT '[]'::jsonb,
  p_teams jsonb DEFAULT '[]'::jsonb,
  p_broadcast_id uuid DEFAULT NULL,
  p_used_ai boolean DEFAULT false,
  p_topic_label text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_broadcast famo_private.broadcasts;
  v_room_id uuid;
  v_host_id uuid;
  v_surface text;
  v_topic_label text;
  v_is_practice boolean;
  v_q_count integer;
  v_ans text;
  s public.room_trivia_sessions;
  q jsonb;
  t jsonb;
  i integer := 0;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF (p_room_id IS NOT NULL) = (p_broadcast_id IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_trivia_context';
  END IF;

  IF NOT famo_private.trivia_can_manage_context(p_room_id, p_broadcast_id, v_actor) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_entry_cost IS NULL OR p_entry_cost < 0
     OR p_time_per_question IS NULL OR p_time_per_question <= 0
     OR p_points_per_question IS NULL OR p_points_per_question <= 0
     OR p_mode IS NULL OR p_mode NOT IN ('solo', 'team')
     OR p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' THEN
    RAISE EXCEPTION 'invalid_trivia_configuration';
  END IF;

  v_q_count := jsonb_array_length(p_questions);
  IF v_q_count < 1 OR v_q_count > 50 THEN
    RAISE EXCEPTION 'invalid_trivia_configuration';
  END IF;

  IF COALESCE(p_used_ai, false) AND COALESCE(p_entry_cost, 0) <= 0 THEN
    RAISE EXCEPTION 'ai_requires_paid_session';
  END IF;

  IF p_broadcast_id IS NOT NULL THEN
    SELECT *
    INTO v_broadcast
    FROM famo_private.broadcasts
    WHERE id = p_broadcast_id
    FOR UPDATE;

    IF NOT FOUND OR v_broadcast.state NOT IN ('preparing', 'live', 'reconnecting') THEN
      RAISE EXCEPTION 'broadcast_unavailable';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.room_trivia_sessions
      WHERE broadcast_id = p_broadcast_id
        AND status IN ('waiting', 'active')
    ) THEN
      RAISE EXCEPTION 'trivia_session_already_open';
    END IF;

    v_host_id := v_broadcast.host_id;
    v_surface := 'broadcast';
  ELSE
    SELECT id
    INTO v_room_id
    FROM public.live_rooms
    WHERE id = p_room_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'room_unavailable';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.room_trivia_sessions
      WHERE room_id = p_room_id
        AND status IN ('waiting', 'active')
    ) THEN
      RAISE EXCEPTION 'trivia_session_already_open';
    END IF;

    v_host_id := v_actor;
    v_surface := 'room';
  END IF;

  v_topic_label := NULLIF(left(btrim(COALESCE(p_topic_label, '')), 100), '');
  v_is_practice := (
    p_broadcast_id IS NULL
    AND COALESCE(p_entry_cost, 0) = 0
    AND COALESCE(public.staff_game_practice_mode(), false)
  );

  INSERT INTO public.wallets(user_id, coins)
  VALUES (v_host_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.room_trivia_sessions(
    room_id,
    broadcast_id,
    host_surface,
    created_by,
    host_user_id,
    entry_cost,
    time_per_question,
    points_per_question,
    total_questions,
    mode,
    status,
    max_players,
    used_ai,
    topic_label,
    is_staff_practice
  )
  VALUES (
    p_room_id,
    p_broadcast_id,
    v_surface,
    v_actor,
    v_host_id,
    p_entry_cost,
    p_time_per_question,
    p_points_per_question,
    v_q_count,
    p_mode,
    'waiting',
    50,
    COALESCE(p_used_ai, false),
    v_topic_label,
    v_is_practice
  )
  RETURNING * INTO s;

  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    i := i + 1;
    v_ans := upper(btrim(COALESCE(q->>'correct_answer', '')));
    IF NULLIF(btrim(q->>'question_text'), '') IS NULL
       OR NULLIF(btrim(q->>'option_a'), '') IS NULL
       OR NULLIF(btrim(q->>'option_b'), '') IS NULL
       OR NULLIF(btrim(q->>'option_c'), '') IS NULL
       OR NULLIF(btrim(q->>'option_d'), '') IS NULL
       OR v_ans NOT IN ('A', 'B', 'C', 'D') THEN
      RAISE EXCEPTION 'invalid_trivia_question';
    END IF;

    INSERT INTO public.room_trivia_questions(
      session_id,
      question_order,
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      correct_answer
    )
    VALUES (
      s.id,
      i,
      btrim(q->>'question_text'),
      btrim(q->>'option_a'),
      btrim(q->>'option_b'),
      btrim(q->>'option_c'),
      btrim(q->>'option_d'),
      v_ans
    );
  END LOOP;

  IF p_mode = 'team' THEN
    IF p_teams IS NULL OR jsonb_typeof(p_teams) <> 'array' OR jsonb_array_length(p_teams) = 0 THEN
      RAISE EXCEPTION 'invalid_trivia_teams';
    END IF;
    FOR t IN SELECT value FROM jsonb_array_elements(p_teams) LOOP
      IF NULLIF(btrim(t->>'name'), '') IS NULL OR COALESCE((t->>'max_members')::integer, 0) <= 0 THEN
        RAISE EXCEPTION 'invalid_trivia_team';
      END IF;
      INSERT INTO public.room_trivia_teams(session_id, name, color, max_members)
      VALUES (
        s.id,
        btrim(t->>'name'),
        COALESCE(NULLIF(btrim(t->>'color'), ''), '#6366f1'),
        (t->>'max_members')::integer
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'session', to_jsonb(s));
END;
$function$;

-- ============================================================================
-- 4. UNIFIED AUTHORITATIVE SNAPSHOT RPC (HIDES CORRECT_ANSWER & ANSWERS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_trivia_snapshot(
  p_room_id uuid DEFAULT NULL,
  p_broadcast_id uuid DEFAULT NULL,
  p_last_finished_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_is_staff boolean := COALESCE(public.staff_game_practice_mode(), false);
  v_session public.room_trivia_sessions;
  v_session_json jsonb;
  v_final famo_private.trivia_financial_finality;
  v_host_name text;
  v_players jsonb := '[]'::jsonb;
  v_teams jsonb := '[]'::jsonb;
  v_q public.room_trivia_questions;
  v_current_question jsonb := NULL;
  v_my_answer jsonb := NULL;
  v_revealed_correct text := NULL;
  v_answered_count integer := 0;
  v_total_players integer := 0;
  v_all_answered boolean := false;
  v_timer_expired boolean := false;
  v_is_revealed boolean := false;
  v_distribution jsonb := NULL;
  v_cnt_a integer := 0;
  v_cnt_b integer := 0;
  v_cnt_c integer := 0;
  v_cnt_d integer := 0;
  v_effective_host uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF (p_room_id IS NOT NULL) = (p_broadcast_id IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_trivia_context';
  END IF;

  IF NOT famo_private.trivia_can_access_context(p_room_id, p_broadcast_id, v_actor) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_session
  FROM public.room_trivia_sessions s
  WHERE s.status IN ('waiting', 'active')
    AND (
      (p_room_id IS NOT NULL AND s.room_id = p_room_id)
      OR (p_broadcast_id IS NOT NULL AND s.broadcast_id = p_broadcast_id)
    )
    AND (NOT COALESCE(s.is_staff_practice, false) OR v_is_staff)
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT *
    INTO v_session
    FROM public.room_trivia_sessions s
    WHERE s.status = 'finished'
      AND (
        (p_room_id IS NOT NULL AND s.room_id = p_room_id)
        OR (p_broadcast_id IS NOT NULL AND s.broadcast_id = p_broadcast_id)
      )
      AND (NOT COALESCE(s.is_staff_practice, false) OR v_is_staff)
      AND (p_last_finished_id IS NULL OR s.id IS DISTINCT FROM p_last_finished_id)
      AND COALESCE(s.finished_at, s.created_at) >= v_now - interval '10 minutes'
      AND NOT EXISTS (
        SELECT 1
        FROM famo_private.trivia_financial_finality ff
        WHERE ff.session_id = s.id
          AND ff.outcome = 'refunded'
      )
      AND (
        s.winner_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM famo_private.trivia_financial_finality ff
          WHERE ff.session_id = s.id
            AND ff.outcome = 'settled'
        )
      )
    ORDER BY s.finished_at DESC NULLS LAST, s.created_at DESC
    LIMIT 1;
  END IF;

  IF v_session.id IS NULL THEN
    RETURN jsonb_build_object(
      'server_time', v_now,
      'session', NULL,
      'players', '[]'::jsonb,
      'teams', '[]'::jsonb,
      'current_question', NULL,
      'my_answer', NULL,
      'revealed_correct_answer', NULL,
      'question_stats', jsonb_build_object(
        'answered_count', 0,
        'total_players', 0,
        'all_answered', false,
        'distribution', NULL
      )
    );
  END IF;

  v_effective_host := COALESCE(v_session.host_user_id, v_session.created_by);
  SELECT COALESCE(pr.name, 'Host')
  INTO v_host_name
  FROM public.profiles pr
  WHERE pr.id = v_effective_host;

  v_session_json := to_jsonb(v_session) || jsonb_build_object('host_name', COALESCE(v_host_name, 'Host'));

  IF v_session.status = 'finished' THEN
    SELECT *
    INTO v_final
    FROM famo_private.trivia_financial_finality ff
    WHERE ff.session_id = v_session.id
      AND ff.outcome = 'settled';

    IF FOUND THEN
      v_session_json := v_session_json || (
        v_final.result - 'success' - 'replayed'
      );
    END IF;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'session_id', p.session_id,
        'user_id', p.user_id,
        'seat_number', p.seat_number,
        'score', COALESCE(p.score, 0),
        'joined_at', p.joined_at,
        'refunded_at', p.refunded_at,
        'total_time_ms', COALESCE(p.total_time_ms, 0),
        'team_id', p.team_id,
        'name', COALESCE(pr.name, 'Player'),
        'avatar_url', pr.avatar_url,
        'answered_current', CASE
          WHEN v_session.status = 'active' AND COALESCE(v_session.current_question, 0) >= 1 THEN
            EXISTS (
              SELECT 1
              FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
              WHERE (elem->>'q')::integer = v_session.current_question
            )
          ELSE false
        END,
        'correct_count', (
          SELECT COUNT(*)::integer
          FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
          WHERE (elem->>'correct')::boolean IS TRUE
        ),
        'wrong_count', (
          SELECT COUNT(*)::integer
          FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
          WHERE (elem->>'correct')::boolean IS FALSE
        ),
        'streak', CASE
          WHEN v_session.status = 'active' AND COALESCE(v_session.current_question, 0) >= 1 THEN
            CASE
              WHEN EXISTS (
                SELECT 1
                FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
                WHERE (elem->>'q')::integer = v_session.current_question
              ) THEN famo_private.trivia_compute_streak(p.answers, v_session.current_question)
              ELSE famo_private.trivia_compute_streak(p.answers, v_session.current_question - 1)
            END
          WHEN v_session.status = 'finished' THEN
            famo_private.trivia_compute_streak(p.answers, COALESCE(v_session.total_questions, 0))
          ELSE 0
        END
      )
      ORDER BY COALESCE(p.score, 0) DESC, COALESCE(p.total_time_ms, 0) ASC, p.seat_number ASC
    ),
    '[]'::jsonb
  )
  INTO v_players
  FROM public.room_trivia_players p
  LEFT JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.session_id = v_session.id
    AND p.refunded_at IS NULL;

  SELECT COUNT(*)::integer
  INTO v_total_players
  FROM public.room_trivia_players p
  WHERE p.session_id = v_session.id
    AND p.refunded_at IS NULL;

  IF v_session.mode = 'team' THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', tm.id,
          'session_id', tm.session_id,
          'name', tm.name,
          'color', tm.color,
          'captain_user_id', tm.captain_user_id,
          'max_members', tm.max_members,
          'total_score', COALESCE(tm.total_score, 0),
          'created_at', tm.created_at,
          'captain_name', COALESCE(cp.name, 'Captain'),
          'captain_avatar', cp.avatar_url
        )
        ORDER BY tm.created_at ASC
      ),
      '[]'::jsonb
    )
    INTO v_teams
    FROM public.room_trivia_teams tm
    LEFT JOIN public.profiles cp ON cp.id = tm.captain_user_id
    WHERE tm.session_id = v_session.id;
  END IF;

  IF v_session.status = 'active' AND COALESCE(v_session.current_question, 0) >= 1 THEN
    SELECT *
    INTO v_q
    FROM public.room_trivia_questions q
    WHERE q.session_id = v_session.id
      AND q.question_order = v_session.current_question
    LIMIT 1;

    IF FOUND THEN
      v_current_question := jsonb_build_object(
        'id', v_q.id,
        'question_order', v_q.question_order,
        'question_text', v_q.question_text,
        'option_a', v_q.option_a,
        'option_b', v_q.option_b,
        'option_c', v_q.option_c,
        'option_d', v_q.option_d
      );

      SELECT elem
      INTO v_my_answer
      FROM public.room_trivia_players p,
           LATERAL jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
      WHERE p.session_id = v_session.id
        AND p.user_id = v_actor
        AND p.refunded_at IS NULL
        AND (elem->>'q')::integer = v_session.current_question
      LIMIT 1;

      SELECT COUNT(*)::integer
      INTO v_answered_count
      FROM public.room_trivia_players p
      WHERE p.session_id = v_session.id
        AND p.refunded_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
          WHERE (elem->>'q')::integer = v_session.current_question
        );

      v_all_answered := (v_total_players > 0 AND v_answered_count >= v_total_players);
      v_timer_expired := (
        v_session.question_started_at IS NOT NULL
        AND v_now >= v_session.question_started_at + make_interval(secs => COALESCE(v_session.time_per_question, 15))
      );
      v_is_revealed := (v_timer_expired OR v_my_answer IS NOT NULL OR v_all_answered);

      IF v_is_revealed THEN
        v_revealed_correct := v_q.correct_answer;

        SELECT
          COUNT(*) FILTER (WHERE upper(elem->>'a') = 'A')::integer,
          COUNT(*) FILTER (WHERE upper(elem->>'a') = 'B')::integer,
          COUNT(*) FILTER (WHERE upper(elem->>'a') = 'C')::integer,
          COUNT(*) FILTER (WHERE upper(elem->>'a') = 'D')::integer
        INTO v_cnt_a, v_cnt_b, v_cnt_c, v_cnt_d
        FROM public.room_trivia_players p,
             LATERAL jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
        WHERE p.session_id = v_session.id
          AND p.refunded_at IS NULL
          AND (elem->>'q')::integer = v_session.current_question;

        v_distribution := jsonb_build_object(
          'A', COALESCE(v_cnt_a, 0),
          'B', COALESCE(v_cnt_b, 0),
          'C', COALESCE(v_cnt_c, 0),
          'D', COALESCE(v_cnt_d, 0)
        );
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'server_time', v_now,
    'session', v_session_json,
    'players', COALESCE(v_players, '[]'::jsonb),
    'teams', COALESCE(v_teams, '[]'::jsonb),
    'current_question', v_current_question,
    'my_answer', v_my_answer,
    'revealed_correct_answer', v_revealed_correct,
    'question_stats', jsonb_build_object(
      'answered_count', COALESCE(v_answered_count, 0),
      'total_players', COALESCE(v_total_players, 0),
      'all_answered', v_all_answered,
      'distribution', v_distribution
    )
  );
END;
$function$;

-- ============================================================================
-- 5. SUBMIT ANSWER (+25% SPEED BONUS + CONSECUTIVE STREAK)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.submit_trivia_answer(
  p_session_id uuid,
  p_user_id uuid,
  p_question_order integer,
  p_answer text,
  p_time_taken_ms integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  p public.room_trivia_players;
  q public.room_trivia_questions;
  prior jsonb;
  correct boolean;
  base_points integer;
  speed_bonus integer;
  points integer;
  streak integer;
  elapsed integer;
  remaining_ratio numeric;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT famo_private.trivia_can_access_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(s.is_staff_practice, false) AND NOT COALESCE(public.staff_game_practice_mode(), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO p
  FROM public.room_trivia_players
  WHERE session_id = s.id AND user_id = auth.uid() AND refunded_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'player_not_joined';
  END IF;

  SELECT value
  INTO prior
  FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb))
  WHERE (value->>'q')::integer = p_question_order
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO q
    FROM public.room_trivia_questions
    WHERE session_id = s.id AND question_order = p_question_order;

    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'is_correct', prior->'correct',
      'correct_answer', COALESCE(q.correct_answer, NULL),
      'base_points', COALESCE((prior->>'base_points')::integer, (prior->>'points')::integer, 0),
      'speed_bonus', COALESCE((prior->>'speed_bonus')::integer, 0),
      'points', prior->'points',
      'streak', COALESCE((prior->>'streak')::integer, 0),
      'time_ms', prior->'time_ms'
    );
  END IF;

  IF s.status IS DISTINCT FROM 'active'
     OR s.finished_at IS NOT NULL
     OR s.current_question IS DISTINCT FROM p_question_order
     OR s.question_started_at IS NULL
     OR clock_timestamp() > s.question_started_at + make_interval(secs => s.time_per_question)
     OR p_answer IS NULL
     OR p_answer NOT IN ('A', 'B', 'C', 'D') THEN
    RAISE EXCEPTION 'answer_not_eligible';
  END IF;

  SELECT * INTO q
  FROM public.room_trivia_questions
  WHERE session_id = s.id AND question_order = p_question_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'question_not_found';
  END IF;

  elapsed := GREATEST(0, floor(extract(epoch FROM (clock_timestamp() - s.question_started_at)) * 1000)::integer);
  correct := (q.correct_answer = p_answer);

  IF correct THEN
    base_points := COALESCE(s.points_per_question, 100);
    remaining_ratio := GREATEST(
      0.0::numeric,
      LEAST(
        1.0::numeric,
        ((COALESCE(s.time_per_question, 15) * 1000.0) - elapsed::numeric)
        / GREATEST(1000.0, COALESCE(s.time_per_question, 15) * 1000.0)
      )
    );
    speed_bonus := ROUND(base_points * 0.25 * remaining_ratio)::integer;
    points := base_points + speed_bonus;
    streak := CASE
      WHEN p_question_order <= 1 THEN 1
      ELSE famo_private.trivia_compute_streak(p.answers, p_question_order - 1) + 1
    END;
  ELSE
    base_points := 0;
    speed_bonus := 0;
    points := 0;
    streak := 0;
  END IF;

  UPDATE public.room_trivia_players
  SET score = COALESCE(score, 0) + points,
      total_time_ms = COALESCE(total_time_ms, 0) + elapsed,
      answers = COALESCE(answers, '[]'::jsonb) || jsonb_build_object(
        'q', p_question_order,
        'a', p_answer,
        'correct', correct,
        'base_points', base_points,
        'speed_bonus', speed_bonus,
        'points', points,
        'streak', streak,
        'time_ms', elapsed
      )
  WHERE id = p.id;

  IF p.team_id IS NOT NULL AND points > 0 THEN
    UPDATE public.room_trivia_teams
    SET total_score = COALESCE(total_score, 0) + points
    WHERE id = p.team_id AND session_id = s.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_correct', correct,
    'correct_answer', q.correct_answer,
    'base_points', base_points,
    'speed_bonus', speed_bonus,
    'points', points,
    'streak', streak,
    'time_ms', elapsed
  );
END;
$function$;

-- ============================================================================
-- 6. ADVANCE, QUESTIONS, JOIN, TEAM JOIN, LEAVE (DUAL CONTEXT)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.advance_trivia_question(
  p_session_id uuid,
  p_question_order integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  v_total_players integer := 0;
  v_answered_count integer := 0;
  v_timer_expired boolean := false;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  IF auth.uid() IS NULL OR NOT famo_private.trivia_can_manage_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF s.status IS NULL OR s.status NOT IN ('waiting', 'active') OR s.finished_at IS NOT NULL THEN
    RAISE EXCEPTION 'session_finished';
  END IF;

  IF s.status = 'active' AND s.current_question = p_question_order THEN
    RETURN jsonb_build_object('success', true, 'replayed', true);
  END IF;

  IF p_question_order IS NULL
     OR p_question_order <> COALESCE(s.current_question, 0) + 1
     OR p_question_order > s.total_questions
     OR NOT EXISTS (
       SELECT 1 FROM public.room_trivia_players
       WHERE session_id = s.id AND refunded_at IS NULL
     ) THEN
    RAISE EXCEPTION 'invalid_question_transition';
  END IF;

  IF s.status = 'active' AND COALESCE(s.current_question, 0) >= 1 THEN
    v_timer_expired := (
      s.question_started_at IS NOT NULL
      AND clock_timestamp() >= s.question_started_at + make_interval(secs => COALESCE(s.time_per_question, 15))
    );

    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(p.answers, '[]'::jsonb)) elem
          WHERE (elem->>'q')::integer = s.current_question
        )
      )::integer
    INTO v_total_players, v_answered_count
    FROM public.room_trivia_players p
    WHERE p.session_id = s.id AND p.refunded_at IS NULL;

    IF NOT (v_timer_expired OR (v_total_players > 0 AND v_answered_count >= v_total_players)) THEN
      RAISE EXCEPTION 'question_still_in_progress';
    END IF;
  END IF;

  UPDATE public.room_trivia_sessions
  SET status = 'active',
      current_question = p_question_order,
      question_started_at = clock_timestamp()
  WHERE id = s.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_trivia_questions(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  result jsonb;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id;
  IF auth.uid() IS NULL OR NOT FOUND OR NOT famo_private.trivia_can_access_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF NOT public.staff_game_session_visible('trivia', s.id) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  -- The client only needs question presentation. Never send the answer key.
  SELECT COALESCE(jsonb_agg(to_jsonb(q) - 'correct_answer' ORDER BY q.question_order), '[]'::jsonb)
  INTO result
  FROM public.room_trivia_questions q
  WHERE q.session_id = s.id;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_trivia_session(
  p_session_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_player room_trivia_players;
  v_seat integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF NOT famo_private.trivia_can_access_context(v_session.room_id, v_session.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_session.is_staff_practice, false) AND NOT COALESCE(public.staff_game_practice_mode(), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_session.entry_cost IS NULL OR v_session.entry_cost < 0 THEN
    RAISE EXCEPTION 'invalid_entry_cost';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_trivia_players
    WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'This entry has already been refunded');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game already started');
  END IF;

  SELECT * INTO v_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND user_id = p_user_id;

  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'already_joined', true);
  END IF;

  IF (
    SELECT COUNT(*) FROM room_trivia_players
    WHERE session_id = p_session_id AND refunded_at IS NULL
  ) >= COALESCE(v_session.max_players, 50) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game is full');
  END IF;

  IF v_session.entry_cost > 0 THEN
    UPDATE wallets
    SET coins = coins - v_session.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = p_user_id AND coins >= v_session.entry_cost;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
    END IF;

    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
    VALUES (
      p_user_id,
      'trivia_stake',
      -v_session.entry_cost,
      'Joined Trivia session',
      jsonb_strip_nulls(jsonb_build_object(
        'session_id', p_session_id,
        'room_id', v_session.room_id,
        'broadcast_id', v_session.broadcast_id
      ))
    );
  END IF;

  SELECT COALESCE(MAX(seat_number), 0) + 1 INTO v_seat
  FROM room_trivia_players
  WHERE session_id = p_session_id;

  INSERT INTO room_trivia_players(session_id, user_id, seat_number)
  VALUES (p_session_id, p_user_id, v_seat);

  RETURN jsonb_build_object('success', true, 'seat_number', v_seat);
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_trivia_team(
  p_session_id uuid,
  p_user_id uuid,
  p_team_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_team room_trivia_teams;
  v_player room_trivia_players;
  v_team_count integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF NOT famo_private.trivia_can_access_context(v_session.room_id, v_session.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_session.is_staff_practice, false) AND NOT COALESCE(public.staff_game_practice_mode(), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_session.entry_cost IS NULL OR v_session.entry_cost < 0 THEN
    RAISE EXCEPTION 'invalid_entry_cost';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_trivia_players
    WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'This entry has already been refunded');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not available');
  END IF;

  SELECT * INTO v_team
  FROM room_trivia_teams
  WHERE id = p_team_id AND session_id = p_session_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Team not found');
  END IF;

  SELECT COUNT(*) INTO v_team_count
  FROM room_trivia_players
  WHERE session_id = p_session_id
    AND team_id = p_team_id
    AND refunded_at IS NULL;

  IF v_team_count >= v_team.max_members THEN
    RETURN jsonb_build_object('success', false, 'error', 'Team is full');
  END IF;

  SELECT * INTO v_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;

  IF FOUND THEN
    UPDATE room_trivia_players
    SET team_id = p_team_id
    WHERE session_id = p_session_id AND user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'updated', true);
  END IF;

  IF (
    SELECT COUNT(*) FROM room_trivia_players
    WHERE session_id = p_session_id AND refunded_at IS NULL
  ) >= COALESCE(v_session.max_players, 50) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game is full');
  END IF;

  IF v_session.entry_cost > 0 THEN
    UPDATE wallets
    SET coins = coins - v_session.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = p_user_id AND coins >= v_session.entry_cost;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
    END IF;

    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
    VALUES (
      p_user_id,
      'trivia_stake',
      -v_session.entry_cost,
      'Joined Trivia session',
      jsonb_strip_nulls(jsonb_build_object(
        'session_id', p_session_id,
        'room_id', v_session.room_id,
        'broadcast_id', v_session.broadcast_id
      ))
    );
  END IF;

  INSERT INTO room_trivia_players(session_id, user_id, team_id, seat_number)
  VALUES (
    p_session_id,
    p_user_id,
    p_team_id,
    (SELECT COALESCE(MAX(seat_number), 0) + 1 FROM room_trivia_players WHERE session_id = p_session_id)
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_trivia_session(
  p_session_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  p public.room_trivia_players;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND
     OR s.status IS DISTINCT FROM 'waiting'
     OR NOT famo_private.trivia_can_access_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot leave now');
  END IF;

  SELECT * INTO p
  FROM public.room_trivia_players
  WHERE session_id = s.id AND user_id = auth.uid()
  FOR UPDATE;

  IF NOT FOUND OR p.refunded_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'replayed', true);
  END IF;

  IF s.entry_cost < 0 OR s.entry_cost IS NULL THEN
    RAISE EXCEPTION 'invalid_entry_cost';
  END IF;

  IF s.entry_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins + s.entry_cost,
        updated_at = clock_timestamp()
    WHERE user_id = auth.uid();

    IF NOT FOUND THEN
      RAISE EXCEPTION 'refund_wallet_missing';
    END IF;

    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
    VALUES (
      auth.uid(),
      'trivia_refund',
      s.entry_cost,
      'Left waiting Trivia session',
      jsonb_strip_nulls(jsonb_build_object(
        'session_id', s.id,
        'room_id', s.room_id,
        'broadcast_id', s.broadcast_id
      ))
    );
  END IF;

  UPDATE public.room_trivia_players
  SET refunded_at = clock_timestamp()
  WHERE id = p.id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- ============================================================================
-- 7. SETTLEMENT (90% WINNER / 5% HOST / 5% PLATFORM) & CANCEL/REFUND CLEANUP
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.finish_trivia_session_v1(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_winner_player room_trivia_players;
  v_winner_team room_trivia_teams;
  v_effective_host uuid;
  v_total_coins integer;
  v_platform_fee integer;
  v_host_fee integer;
  v_winner_coins integer;
  v_team_member_count integer;
  v_per_member_coins integer;
BEGIN
  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  v_effective_host := COALESCE(v_session.host_user_id, v_session.created_by);

  IF COALESCE(v_session.is_staff_practice, false) THEN
    v_total_coins := 0;
  ELSE
    SELECT COUNT(*)::integer * COALESCE(v_session.entry_cost, 0)
    INTO v_total_coins
    FROM room_trivia_players
    WHERE session_id = p_session_id AND refunded_at IS NULL;
  END IF;

  -- 5% platform, 5% host, 90% winner
  v_platform_fee := v_total_coins * 5 / 100;
  v_host_fee := v_total_coins * 5 / 100;
  v_winner_coins := v_total_coins - v_platform_fee - v_host_fee;

  IF v_host_fee > 0 AND v_effective_host IS NOT NULL THEN
    UPDATE wallets
    SET coins = coins + v_host_fee,
        updated_at = clock_timestamp()
    WHERE user_id = v_effective_host;
  END IF;

  IF v_session.mode = 'team' THEN
    SELECT t.* INTO v_winner_team
    FROM room_trivia_teams t
    WHERE t.session_id = p_session_id
    ORDER BY
      t.total_score DESC,
      (
        SELECT COALESCE(SUM(p.total_time_ms), 0)
        FROM room_trivia_players p
        WHERE p.session_id = p_session_id
          AND p.team_id = t.id
          AND p.refunded_at IS NULL
      ) ASC,
      t.created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'No teams found');
    END IF;

    SELECT COUNT(*)::integer INTO v_team_member_count
    FROM room_trivia_players
    WHERE session_id = p_session_id
      AND team_id = v_winner_team.id
      AND refunded_at IS NULL;

    v_per_member_coins := CASE
      WHEN v_team_member_count > 0 THEN v_winner_coins / v_team_member_count
      ELSE 0
    END;

    IF v_per_member_coins > 0 THEN
      UPDATE wallets
      SET coins = coins + v_per_member_coins,
          updated_at = clock_timestamp()
      WHERE user_id IN (
        SELECT user_id
        FROM room_trivia_players
        WHERE session_id = p_session_id
          AND team_id = v_winner_team.id
          AND refunded_at IS NULL
      );
    END IF;

    SELECT * INTO v_winner_player
    FROM room_trivia_players
    WHERE session_id = p_session_id
      AND team_id = v_winner_team.id
      AND user_id = v_winner_team.captain_user_id
      AND refunded_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO v_winner_player
      FROM room_trivia_players
      WHERE session_id = p_session_id
        AND team_id = v_winner_team.id
        AND refunded_at IS NULL
      ORDER BY score DESC, total_time_ms ASC, seat_number ASC
      LIMIT 1;
    END IF;

    UPDATE room_trivia_sessions
    SET status = 'finished',
        host_user_id = COALESCE(host_user_id, v_effective_host),
        winner_id = v_winner_player.user_id,
        winner_coins = v_winner_coins,
        finished_at = clock_timestamp()
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'mode', 'team',
      'winner_id', v_winner_player.user_id,
      'winner_team_id', v_winner_team.id,
      'winner_team_name', v_winner_team.name,
      'winner_team_score', v_winner_team.total_score,
      'winner_coins', v_winner_coins,
      'per_member_coins', v_per_member_coins,
      'member_count', v_team_member_count,
      'host_fee', v_host_fee,
      'host_user_id', v_effective_host,
      'platform_fee', v_platform_fee,
      'total_pool', v_total_coins
    );
  END IF;

  -- SOLO MODE (ties broken by lowest total_time_ms)
  SELECT * INTO v_winner_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND refunded_at IS NULL
  ORDER BY score DESC, total_time_ms ASC, seat_number ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No players');
  END IF;

  IF v_winner_coins > 0 THEN
    UPDATE wallets
    SET coins = coins + v_winner_coins,
        updated_at = clock_timestamp()
    WHERE user_id = v_winner_player.user_id;
  END IF;

  UPDATE room_trivia_sessions
  SET status = 'finished',
      host_user_id = COALESCE(host_user_id, v_effective_host),
      winner_id = v_winner_player.user_id,
      winner_coins = v_winner_coins,
      finished_at = clock_timestamp()
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'mode', 'solo',
    'winner_id', v_winner_player.user_id,
    'winner_coins', v_winner_coins,
    'winner_score', v_winner_player.score,
    'host_fee', v_host_fee,
    'host_user_id', v_effective_host,
    'platform_fee', v_platform_fee,
    'total_pool', v_total_coins
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finish_trivia_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  final famo_private.trivia_financial_finality;
  r jsonb;
  w record;
  before_balances jsonb := '{}'::jsonb;
  delta integer;
  v_effective_host uuid;
  v_host_fee integer := 0;
  v_prize_delta integer := 0;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  IF auth.uid() IS NULL OR NOT famo_private.trivia_can_manage_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO final FROM famo_private.trivia_financial_finality WHERE session_id = s.id;
  IF FOUND THEN
    IF final.outcome = 'settled' THEN
      RETURN final.result || '{"replayed":true}'::jsonb;
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'session_already_refunded');
  END IF;

  IF s.status IS DISTINCT FROM 'active'
     OR s.finished_at IS NOT NULL
     OR s.winner_id IS NOT NULL
     OR COALESCE(s.winner_coins, 0) > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_settleable');
  END IF;

  IF s.entry_cost IS NULL OR s.entry_cost < 0 OR s.current_question < s.total_questions THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_complete');
  END IF;

  v_effective_host := COALESCE(s.host_user_id, s.created_by);
  IF v_effective_host IS NOT NULL THEN
    INSERT INTO public.wallets(user_id, coins)
    VALUES (v_effective_host, 0)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.room_trivia_players p
    LEFT JOIN public.wallets payee ON payee.user_id = p.user_id
    WHERE p.session_id = s.id AND p.refunded_at IS NULL AND payee.user_id IS NULL
  ) THEN
    RAISE EXCEPTION 'settlement_wallet_missing';
  END IF;

  FOR w IN
    SELECT user_id, coins
    FROM public.wallets
    WHERE user_id = v_effective_host
       OR user_id IN (
         SELECT user_id FROM public.room_trivia_players
         WHERE session_id = s.id AND refunded_at IS NULL
       )
    ORDER BY user_id
    FOR UPDATE
  LOOP
    before_balances := before_balances || jsonb_build_object(w.user_id::text, w.coins);
  END LOOP;

  r := famo_private.finish_trivia_session_v1(s.id);
  IF NOT COALESCE((r->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'settlement_incomplete';
  END IF;

  IF r->>'mode' = 'team' AND COALESCE((r->>'member_count')::integer, 0) = 0 THEN
    RAISE EXCEPTION 'settlement_has_no_eligible_winner';
  END IF;

  v_host_fee := COALESCE((r->>'host_fee')::integer, 0);

  IF v_host_fee > 0 AND v_effective_host IS NOT NULL THEN
    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_effective_host,
      'trivia_host_fee',
      v_host_fee,
      'Trivia host fee (5%)',
      jsonb_strip_nulls(jsonb_build_object(
        'session_id', s.id,
        'actor_id', auth.uid(),
        'room_id', s.room_id,
        'broadcast_id', s.broadcast_id
      ))
    );
  END IF;

  FOR w IN
    SELECT user_id, coins
    FROM public.wallets
    WHERE before_balances ? user_id::text
    ORDER BY user_id
  LOOP
    delta := w.coins - (before_balances->>w.user_id::text)::integer;
    v_prize_delta := delta - (CASE WHEN w.user_id = v_effective_host THEN v_host_fee ELSE 0 END);
    IF v_prize_delta <> 0 THEN
      INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
      VALUES (
        w.user_id,
        'trivia_settlement',
        v_prize_delta,
        'Trivia settlement',
        jsonb_strip_nulls(jsonb_build_object(
          'session_id', s.id,
          'actor_id', auth.uid(),
          'room_id', s.room_id,
          'broadcast_id', s.broadcast_id
        ))
      );
    END IF;
  END LOOP;

  INSERT INTO famo_private.trivia_financial_finality(session_id, outcome, actor_id, result)
  VALUES (s.id, 'settled', auth.uid(), r);

  RETURN r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_trivia_session(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.room_trivia_sessions;
  final famo_private.trivia_financial_finality;
  p record;
  r jsonb;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  IF auth.uid() IS NULL OR NOT famo_private.trivia_can_manage_context(s.room_id, s.broadcast_id, auth.uid()) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO final FROM famo_private.trivia_financial_finality WHERE session_id = s.id;
  IF FOUND THEN
    IF final.outcome = 'refunded' THEN
      RETURN final.result || '{"replayed":true}'::jsonb;
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'session_already_settled');
  END IF;

  IF s.status IS NULL
     OR s.status NOT IN ('waiting', 'active')
     OR s.finished_at IS NOT NULL
     OR s.winner_id IS NOT NULL
     OR COALESCE(s.winner_coins, 0) > 0
     OR s.entry_cost IS NULL
     OR s.entry_cost < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_refundable');
  END IF;

  FOR p IN
    SELECT * FROM public.room_trivia_players
    WHERE session_id = s.id AND refunded_at IS NULL
    ORDER BY user_id
    FOR UPDATE
  LOOP
    IF s.entry_cost > 0 AND NOT COALESCE(s.is_staff_practice, false) THEN
      UPDATE public.wallets
      SET coins = coins + s.entry_cost,
          updated_at = clock_timestamp()
      WHERE user_id = p.user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'refund_wallet_missing';
      END IF;

      INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
      VALUES (
        p.user_id,
        'trivia_refund',
        s.entry_cost,
        'Trivia cancellation refund',
        jsonb_strip_nulls(jsonb_build_object(
          'session_id', s.id,
          'actor_id', auth.uid(),
          'room_id', s.room_id,
          'broadcast_id', s.broadcast_id
        ))
      );
    END IF;

    UPDATE public.room_trivia_players
    SET refunded_at = clock_timestamp()
    WHERE id = p.id;
  END LOOP;

  UPDATE public.room_trivia_sessions
  SET status = 'finished',
      finished_at = clock_timestamp()
  WHERE id = s.id;

  r := jsonb_build_object('success', true, 'outcome', 'refunded', 'session_id', s.id);
  INSERT INTO famo_private.trivia_financial_finality(session_id, outcome, actor_id, result)
  VALUES (s.id, 'refunded', auth.uid(), r);

  RETURN r;
END;
$function$;

-- ============================================================================
-- 8. BROADCAST-END TRIVIA AUTO-REFUND & ROOM EXIT CLEANUP PROTECTION
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.cleanup_broadcast_trivia(p_broadcast_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_s public.room_trivia_sessions;
  v_p record;
  v_actor uuid;
BEGIN
  IF p_broadcast_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_s IN
    SELECT s.*
    FROM public.room_trivia_sessions s
    WHERE s.broadcast_id = p_broadcast_id
      AND s.status IN ('waiting', 'active')
      AND s.finished_at IS NULL
      AND s.winner_id IS NULL
      AND COALESCE(s.winner_coins, 0) = 0
      AND COALESCE(s.entry_cost, 0) >= 0
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.trivia_financial_finality ff
        WHERE ff.session_id = s.id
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
        UPDATE public.wallets
        SET coins = coins + v_s.entry_cost,
            updated_at = v_now
        WHERE user_id = v_p.user_id;

        IF FOUND THEN
          INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_p.user_id,
            'trivia_refund',
            v_s.entry_cost,
            'Trivia auto-cancelled on broadcast end',
            jsonb_build_object('session_id', v_s.id, 'broadcast_id', v_s.broadcast_id)
          );
        END IF;
      END IF;

      UPDATE public.room_trivia_players
      SET refunded_at = v_now
      WHERE id = v_p.id AND refunded_at IS NULL;
    END LOOP;

    UPDATE public.room_trivia_sessions
    SET status = 'finished',
        finished_at = COALESCE(finished_at, v_now)
    WHERE id = v_s.id;

    v_actor := COALESCE(v_s.host_user_id, v_s.created_by);
    IF v_actor IS NOT NULL THEN
      INSERT INTO famo_private.trivia_financial_finality(session_id, outcome, actor_id, result)
      VALUES (
        v_s.id,
        'refunded',
        v_actor,
        jsonb_build_object(
          'success', true,
          'outcome', 'refunded',
          'reason', 'broadcast_ended',
          'session_id', v_s.id
        )
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.cleanup_broadcast_trivia(uuid) FROM PUBLIC, anon, authenticated;

-- Preserve 100% of live famo_private.broadcast_end and invoke cleanup_broadcast_trivia(b.id)
CREATE OR REPLACE FUNCTION famo_private.broadcast_end(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;g record;begin
 select * into b from famo_private.broadcasts where id=p_id for update;
 if not found or b.state='ended' then return;end if;
 insert into famo_private.broadcast_channel_audit(channel_id,session_id,action,details)
 select b.channel_id,b.id,'session_ended',jsonb_build_object('reason',p_reason,'away_started_at',b.away_started_at) where b.channel_id is not null;
 update famo_private.broadcasts set host_away=false,state='ended',ended_at=case when p_reason='host_timeout' then disconnect_deadline else clock_timestamp() end,
 end_reason=p_reason,host_navigation_until=null,host_navigation_request=null,viewer_count=0,main_stage_user_id=null,host_connected=false,lease_id=null,lease_until=null where id=b.id;
 update famo_private.broadcast_presence set connected=false where broadcast_id=b.id;
 insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities)
 select b.id,'end',coalesce(jsonb_agg(identity),'[]') from famo_private.broadcast_members where broadcast_id=b.id
 on conflict do nothing;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and status='pending';
 update famo_private.broadcast_members set admitted=false where broadcast_id=b.id;
 PERFORM famo_private.cleanup_broadcast_trivia(b.id);
 -- Definitive source end only; never infer departure from stale heartbeat.
 -- Do not wait for the PK lock while holding a source row lock. Existing
 -- expiry maintenance will reconcile a contended end after commit.
 if exists(select 1 from famo_private.live_pk_gathering_members m
   join famo_private.live_pk_gatherings z on z.id=m.gathering_id
   where m.broadcast_id=b.id and m.present and not z.closed)
  and pg_try_advisory_xact_lock(7220922,1) then
  for g in select z.current_pk,m.actor_id from famo_private.live_pk_gatherings z
   join famo_private.live_pk_gathering_members m on m.gathering_id=z.id
   where m.broadcast_id=b.id and m.present and not z.closed order by z.id,m.joined_order
  loop perform famo_private.live_pk_gathering_depart(g.current_pk,g.actor_id);end loop;
 end if;
end$function$;

REVOKE ALL ON FUNCTION famo_private.broadcast_end(uuid, text) FROM PUBLIC, anon, authenticated;

-- Update cleanup_room_games_on_departure so 3c-3 ONLY targets room Trivia (room_id IS NOT NULL),
-- never broadcast Trivia, and also refunds waiting room Trivia seats when a non-creator departs.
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

  -- 3c-3. Cancel & refund orphaned waiting ROOM Trivia sessions (never broadcast Trivia!)
  FOR v_s IN
    SELECT s.*, r.owner_user_id AS room_owner_id
    FROM public.room_trivia_sessions s
    LEFT JOIN public.live_rooms r ON r.id = s.room_id
    WHERE s.room_id IS NOT NULL
      AND s.status = 'waiting'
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
          VALUES (v_p.user_id, 'trivia_refund', v_s.entry_cost, 'Trivia auto-cancelled on room exit', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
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

  -- 3c-3b. Refund seat when a non-creator player leaves a waiting ROOM Trivia session
  IF p_departed_user_id IS NOT NULL THEN
    FOR v_s IN
      SELECT s.*
      FROM public.room_trivia_sessions s
      WHERE s.room_id IS NOT NULL
        AND s.status = 'waiting'
        AND s.finished_at IS NULL
        AND (p_room_id IS NULL OR s.room_id = p_room_id)
        AND NOT EXISTS (SELECT 1 FROM famo_private.trivia_financial_finality ff WHERE ff.session_id = s.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.live_room_participants lp
          WHERE lp.room_id = s.room_id AND lp.user_id = p_departed_user_id
            AND lp.left_at IS NULL AND COALESCE(lp.is_banned, false) = false
        )
        AND EXISTS (
          SELECT 1 FROM public.room_trivia_players tp
          WHERE tp.session_id = s.id AND tp.user_id = p_departed_user_id AND tp.refunded_at IS NULL
        )
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      IF COALESCE(v_s.entry_cost, 0) > 0 AND NOT COALESCE(v_s.is_staff_practice, false) THEN
        UPDATE public.wallets SET coins = coins + v_s.entry_cost, updated_at = v_now WHERE user_id = p_departed_user_id;
        IF FOUND THEN
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (p_departed_user_id, 'trivia_refund', v_s.entry_cost, 'Trivia seat refunded after leaving room', jsonb_build_object('session_id', v_s.id, 'room_id', v_s.room_id));
        END IF;
      END IF;

      UPDATE public.room_trivia_players
      SET refunded_at = v_now
      WHERE session_id = v_s.id AND user_id = p_departed_user_id AND refunded_at IS NULL;
    END LOOP;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.cleanup_room_games_on_departure(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 9. LIVE TRIVIA HOSTS DIRECTORY RPC (ROOMS + BROADCASTS + MY HOST SURFACES)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.list_live_trivia_hosts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_sessions jsonb := '[]'::jsonb;
  v_my_room jsonb := NULL;
  v_my_broadcast jsonb := NULL;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  WITH raw_hosts AS (
    -- Live Voice Rooms hosting open/active Trivia
    SELECT
      s.id,
      s.id AS session_id,
      'room'::text AS surface,
      s.host_surface,
      s.room_id,
      NULL::uuid AS broadcast_id,
      NULL::uuid AS channel_id,
      r.title AS title,
      r.title AS room_title,
      NULL::text AS broadcast_title,
      s.topic_label,
      s.status,
      s.mode,
      COALESCE(s.entry_cost, 0) AS entry_cost,
      COALESCE(s.current_question, 0) AS current_question,
      COALESCE(s.total_questions, 0) AS total_questions,
      COALESCE(s.used_ai, false) AS used_ai,
      COALESCE(s.max_players, 50) AS max_players,
      (
        SELECT COUNT(*)::integer
        FROM public.room_trivia_players p
        WHERE p.session_id = s.id AND p.refunded_at IS NULL
      ) AS player_count,
      COALESCE(s.host_user_id, s.created_by) AS host_user_id,
      COALESCE(hp.name, 'Host') AS host_name,
      hp.avatar_url AS host_avatar,
      0::integer AS viewer_count,
      s.created_at
    FROM public.room_trivia_sessions s
    JOIN public.live_rooms r ON r.id = s.room_id
    LEFT JOIN public.profiles hp ON hp.id = COALESCE(s.host_user_id, s.created_by)
    WHERE s.room_id IS NOT NULL
      AND s.status IN ('waiting', 'active')
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.created_at > v_now - interval '2 hours'
      AND r.status = 'active'
      AND COALESCE(r.is_active, true) = true
      AND (
        r.visibility = 'public'
        OR r.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1
          FROM public.live_room_participants lp
          WHERE lp.room_id = r.id
            AND lp.user_id = v_actor
            AND lp.left_at IS NULL
            AND lp.admitted_at IS NOT NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.live_room_roles rr
          WHERE rr.room_id = r.id
            AND rr.user_id = v_actor
            AND COALESCE(rr.is_active, true) = true
            AND rr.revoked_at IS NULL
            AND lower(rr.role) IN ('admin', 'mod', 'moderator')
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.live_room_bans lb
        WHERE lb.room_id = r.id
          AND lb.user_id = v_actor
          AND lb.is_active = true
          AND (lb.banned_until IS NULL OR lb.banned_until > v_now)
      )

    UNION ALL

    -- Live / Reconnecting Video Broadcasts hosting open/active Trivia
    SELECT
      s.id,
      s.id AS session_id,
      'broadcast'::text AS surface,
      s.host_surface,
      NULL::uuid AS room_id,
      s.broadcast_id,
      b.channel_id,
      b.title AS title,
      NULL::text AS room_title,
      b.title AS broadcast_title,
      s.topic_label,
      s.status,
      s.mode,
      COALESCE(s.entry_cost, 0) AS entry_cost,
      COALESCE(s.current_question, 0) AS current_question,
      COALESCE(s.total_questions, 0) AS total_questions,
      COALESCE(s.used_ai, false) AS used_ai,
      COALESCE(s.max_players, 50) AS max_players,
      (
        SELECT COUNT(*)::integer
        FROM public.room_trivia_players p
        WHERE p.session_id = s.id AND p.refunded_at IS NULL
      ) AS player_count,
      COALESCE(s.host_user_id, b.host_id) AS host_user_id,
      COALESCE(hp.name, 'Host') AS host_name,
      hp.avatar_url AS host_avatar,
      COALESCE(b.viewer_count, 0) AS viewer_count,
      s.created_at
    FROM public.room_trivia_sessions s
    JOIN famo_private.broadcasts b ON b.id = s.broadcast_id
    LEFT JOIN public.profiles hp ON hp.id = COALESCE(s.host_user_id, b.host_id)
    WHERE s.broadcast_id IS NOT NULL
      AND s.status IN ('waiting', 'active')
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.created_at > v_now - interval '2 hours'
      AND (
        (b.visibility = 'public' AND b.state IN ('live', 'reconnecting'))
        OR (b.host_id = v_actor AND b.state IN ('preparing', 'live', 'reconnecting'))
      )
      AND COALESCE(famo_private.broadcast_allowed(v_actor, b), false)
  )
  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(rh)
      ORDER BY (rh.status = 'active') DESC, rh.player_count DESC, rh.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_sessions
  FROM (
    SELECT * FROM raw_hosts
    ORDER BY (status = 'active') DESC, player_count DESC, created_at DESC
    LIMIT 50
  ) rh;

  SELECT jsonb_build_object(
    'id', r.id,
    'title', r.title,
    'visibility', r.visibility,
    'is_locked', r.is_locked
  )
  INTO v_my_room
  FROM public.live_rooms r
  WHERE r.owner_user_id = v_actor
    AND r.status = 'active'
    AND COALESCE(r.is_active, true) = true
  ORDER BY r.created_at DESC
  LIMIT 1;

  SELECT jsonb_build_object(
    'id', b.id,
    'channel_id', b.channel_id,
    'title', b.title,
    'state', b.state,
    'visibility', b.visibility
  )
  INTO v_my_broadcast
  FROM famo_private.broadcasts b
  WHERE b.host_id = v_actor
    AND b.state IN ('preparing', 'live', 'reconnecting')
  ORDER BY b.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'server_time', v_now,
    'sessions', COALESCE(v_sessions, '[]'::jsonb),
    'my_room', v_my_room,
    'my_broadcast', v_my_broadcast
  );
END;
$function$;

-- ============================================================================
-- 10. GRANTS, COLUMN PRIVACY HARDENING & POLICY VERIFICATION
-- ============================================================================

REVOKE ALL ON FUNCTION
  public.create_trivia_session(uuid, integer, integer, integer, text, jsonb, jsonb, uuid, boolean, text),
  public.get_trivia_snapshot(uuid, uuid, uuid),
  public.advance_trivia_question(uuid, integer),
  public.get_trivia_questions(uuid),
  public.submit_trivia_answer(uuid, uuid, integer, text, integer),
  public.leave_trivia_session(uuid, uuid),
  public.join_trivia_session(uuid, uuid),
  public.join_trivia_team(uuid, uuid, uuid),
  public.finish_trivia_session(uuid),
  public.cancel_trivia_session(uuid),
  public.list_live_trivia_hosts()
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_trivia_session(uuid, integer, integer, integer, text, jsonb, jsonb, uuid, boolean, text),
  public.get_trivia_snapshot(uuid, uuid, uuid),
  public.advance_trivia_question(uuid, integer),
  public.get_trivia_questions(uuid),
  public.submit_trivia_answer(uuid, uuid, integer, text, integer),
  public.leave_trivia_session(uuid, uuid),
  public.join_trivia_session(uuid, uuid),
  public.join_trivia_team(uuid, uuid, uuid),
  public.finish_trivia_session(uuid),
  public.cancel_trivia_session(uuid),
  public.list_live_trivia_hosts()
  TO authenticated;

-- Maintain strict table/column security invariants (never expose questions or answers directly)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.room_trivia_sessions, public.room_trivia_players, public.room_trivia_teams, public.room_trivia_questions
  FROM PUBLIC, anon, authenticated;

REVOKE SELECT ON public.room_trivia_questions FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON public.room_trivia_players FROM PUBLIC, anon, authenticated;
REVOKE SELECT(answers) ON public.room_trivia_players FROM PUBLIC, anon, authenticated;
GRANT SELECT(id, session_id, user_id, seat_number, score, joined_at, refunded_at, total_time_ms, team_id)
  ON public.room_trivia_players TO authenticated;

DO $block$
DECLARE
  t text;
  c record;
BEGIN
  FOREACH t IN ARRAY ARRAY['room_trivia_sessions', 'room_trivia_players', 'room_trivia_teams', 'room_trivia_questions'] LOOP
    FOR c IN
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t
    LOOP
      EXECUTE format('REVOKE INSERT(%I), UPDATE(%I), REFERENCES(%I) ON public.%I FROM PUBLIC, anon, authenticated',
        c.column_name, c.column_name, c.column_name, t);
      IF t = 'room_trivia_questions' THEN
        EXECUTE format('REVOKE SELECT(%I) ON public.%I FROM PUBLIC, anon, authenticated', c.column_name, t);
      END IF;
    END LOOP;
  END LOOP;
END $block$;

-- Verify staff policy invariants remain 100% intact
SELECT famo_competitions.require_staff_policy();

NOTIFY pgrst, 'reload schema';

COMMIT;

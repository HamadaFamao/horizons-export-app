-- Phase 10.20: Trivia Dash — Enforce Allowed Entry Cost Multiples
-- (0, 100, 200, 500, or multiples of 1000 up to 1,000,000) while preserving
-- 100% of Phase 10.19 dual-context, paid-only AI, and security invariants.

BEGIN;
SET LOCAL lock_timeout = '5s';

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

  IF p_entry_cost IS NULL
     OR p_entry_cost < 0
     OR p_entry_cost > 1000000
     OR NOT (p_entry_cost IN (0, 100, 200, 500) OR (p_entry_cost >= 1000 AND (p_entry_cost % 1000) = 0)) THEN
    RAISE EXCEPTION 'invalid_entry_cost_multiple';
  END IF;

  IF p_time_per_question IS NULL OR p_time_per_question <= 0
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

REVOKE ALL ON FUNCTION public.create_trivia_session(
  uuid, integer, integer, integer, text, jsonb, jsonb, uuid, boolean, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_trivia_session(
  uuid, integer, integer, integer, text, jsonb, jsonb, uuid, boolean, text
) TO authenticated;

SELECT famo_competitions.require_staff_policy();

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Unified Comprehensive Engagement System for Voice Rooms & Live Broadcasts
-- Points Rules:
--   1. Taps: 1 pt on 1st tap per user, +1 pt per 100 extra taps.
--   2. Chat: 2 pts per message, capped at 20 messages/user (max 40 pts/user).
--   3. Mic / Guest Voice: 5 pts per active unmuted/stage minute (FLOOR(seconds / 60) * 5).
--   4. ALL Gifts (Regular, Bag, VIP, Lucky, Exclusive, Global Gifts, PK Gifts):
--      1 pt per 1 coin/gem value, with NO distinction and NO extra global-gift bonus.
--   5. Global Messages: 1 pt per 1 coin spent (coins_spent).
--   6. Room Game Wins (Voice Rooms): 1 pt per 50 coins won (Spin, Race, Ludo, Trivia, Slots, Crack).
--   7. PK Rounds: NO flat bonus for opening/completing PK rounds (only PK gifts count 1:1).
-- Daily Cycle & Trending:
--   - Matches daily_voice_rooms / broadcaster_daily cadence (00:00 Europe/Oslo = 23:00 UTC in CET).
--   - Voice rooms reset daily via cycle_date; Lobby trending ranks by daily_engagement_points.
--   - Live broadcasts start at 0 per session, while broadcaster daily cumulative points accumulate
--     across all sessions today to power /live trending sort and broadcaster_daily ranking.

-- ============================================================================
-- 1. Daily Cycle Date Helpers (aligned with Europe/Oslo daily competitions)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.famo_daily_cycle_date(
  p_at timestamptz DEFAULT clock_timestamp()
)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT (COALESCE(p_at, clock_timestamp()) AT TIME ZONE 'Europe/Oslo')::date;
$function$;

CREATE OR REPLACE FUNCTION public.famo_daily_cycle_window(
  p_cycle_date date DEFAULT public.famo_daily_cycle_date()
)
RETURNS TABLE(starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT
    (p_cycle_date::timestamp AT TIME ZONE 'Europe/Oslo') AS starts_at,
    ((p_cycle_date + 1)::timestamp AT TIME ZONE 'Europe/Oslo') AS ends_at;
$function$;

-- ============================================================================
-- 2. Daily Partitioning on public.live_room_engagement_taps
-- ============================================================================
ALTER TABLE public.live_room_engagement_taps
  ADD COLUMN IF NOT EXISTS cycle_date date NOT NULL DEFAULT public.famo_daily_cycle_date();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.table_constraints
     WHERE table_schema = 'public'
       AND table_name = 'live_room_engagement_taps'
       AND constraint_type = 'PRIMARY KEY'
  ) THEN
    ALTER TABLE public.live_room_engagement_taps
      DROP CONSTRAINT IF EXISTS live_room_engagement_taps_pkey;
  END IF;
END $$;

-- Deduplicate safely if needed before creating composite PK
DELETE FROM public.live_room_engagement_taps a
USING public.live_room_engagement_taps b
WHERE a.ctid < b.ctid
  AND a.room_id = b.room_id
  AND a.cycle_date = b.cycle_date
  AND a.user_id = b.user_id;

ALTER TABLE public.live_room_engagement_taps
  ADD CONSTRAINT live_room_engagement_taps_pkey PRIMARY KEY (room_id, cycle_date, user_id);

CREATE INDEX IF NOT EXISTS idx_live_room_engagement_taps_cycle_room
  ON public.live_room_engagement_taps (cycle_date, room_id);

CREATE INDEX IF NOT EXISTS idx_global_messages_room_created
  ON public.global_messages (room_id, created_at DESC)
  WHERE room_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_global_messages_broadcast_created
  ON public.global_messages (broadcast_id, created_at DESC)
  WHERE broadcast_id IS NOT NULL;

-- ============================================================================
-- 3. Comprehensive Voice Room Daily Engagement Computation
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.compute_room_daily_engagement(
  p_room_id uuid,
  p_cycle_date date DEFAULT public.famo_daily_cycle_date()
)
RETURNS TABLE(
  tap_points bigint,
  chat_points bigint,
  mic_points bigint,
  gift_points bigint,
  global_msg_points bigint,
  game_points bigint,
  total_points bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_tap bigint := 0;
  v_chat bigint := 0;
  v_mic bigint := 0;
  v_gift bigint := 0;
  v_global bigint := 0;
  v_game_coins bigint := 0;
  v_game bigint := 0;
BEGIN
  SELECT w.starts_at, w.ends_at
    INTO v_starts_at, v_ends_at
    FROM public.famo_daily_cycle_window(p_cycle_date) w;

  SELECT COALESCE(SUM(t.points_awarded), 0)::bigint
    INTO v_tap
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id
     AND t.cycle_date = p_cycle_date;

  SELECT COALESCE(SUM(per_user.msg_pts), 0)::bigint
    INTO v_chat
    FROM (
      SELECT LEAST(count(*), 20)::bigint * 2 AS msg_pts
        FROM public.live_room_messages m
       WHERE m.room_id = p_room_id
         AND m.deleted_at IS NULL
         AND m.sender_user_id IS NOT NULL
         AND m.created_at >= v_starts_at
         AND m.created_at < v_ends_at
       GROUP BY m.sender_user_id
    ) per_user;

  SELECT COALESCE(SUM(FLOOR(COALESCE(u.unmuted_seconds, 0) / 60.0)::bigint * 5), 0)::bigint
    INTO v_mic
    FROM famo_competitions.room_mic_unmuted_seconds u
   WHERE u.room_id = p_room_id
     AND u.cycle_date = p_cycle_date;

  SELECT COALESCE(SUM(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0)::bigint), 0)::bigint
    INTO v_gift
    FROM public.live_room_gift_events e
    LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
   WHERE e.room_id = p_room_id
     AND e.created_at >= v_starts_at
     AND e.created_at < v_ends_at;

  SELECT COALESCE(SUM(GREATEST(COALESCE(gm.coins_spent, 0), 0)::bigint), 0)::bigint
    INTO v_global
    FROM public.global_messages gm
   WHERE gm.room_id = p_room_id
     AND gm.created_at >= v_starts_at
     AND gm.created_at < v_ends_at;

  SELECT (
    COALESCE((
      SELECT SUM(GREATEST(COALESCE(s.winner_coins, 0), 0)::bigint)
        FROM public.room_spin_sessions s
       WHERE s.room_id = p_room_id AND s.status = 'finished'
         AND COALESCE(s.is_staff_practice, false) = false
         AND COALESCE(s.finished_at, s.created_at) >= v_starts_at
         AND COALESCE(s.finished_at, s.created_at) < v_ends_at
    ), 0)
    + COALESCE((
      SELECT SUM(GREATEST(COALESCE(s.winner_coins, 0), 0)::bigint)
        FROM public.room_race_sessions s
       WHERE s.room_id = p_room_id AND s.status = 'finished'
         AND COALESCE(s.is_staff_practice, false) = false
         AND COALESCE(s.finished_at, s.created_at) >= v_starts_at
         AND COALESCE(s.finished_at, s.created_at) < v_ends_at
    ), 0)
    + COALESCE((
      SELECT SUM(GREATEST(COALESCE(s.winner_coins, 0), 0)::bigint)
        FROM public.room_ludo_sessions s
       WHERE s.room_id = p_room_id AND s.status = 'finished'
         AND COALESCE(s.is_staff_practice, false) = false
         AND COALESCE(s.finished_at, s.created_at) >= v_starts_at
         AND COALESCE(s.finished_at, s.created_at) < v_ends_at
    ), 0)
    + COALESCE((
      SELECT SUM(GREATEST(COALESCE(s.winner_coins, 0), 0)::bigint)
        FROM public.room_trivia_sessions s
       WHERE s.room_id = p_room_id AND s.status = 'finished'
         AND COALESCE(s.is_staff_practice, false) = false
         AND COALESCE(s.finished_at, s.created_at) >= v_starts_at
         AND COALESCE(s.finished_at, s.created_at) < v_ends_at
    ), 0)
    + COALESCE((
      SELECT SUM(GREATEST(COALESCE(sp.coins_won, 0), 0)::bigint)
        FROM public.slot_spins sp
       WHERE sp.room_id = p_room_id AND sp.coins_won > 0
         AND sp.created_at >= v_starts_at AND sp.created_at < v_ends_at
    ), 0)
    + COALESCE((
      SELECT SUM(GREATEST(COALESCE(ca.win_amount, 0), 0)::bigint)
        FROM public.crack_attempts ca
       WHERE ca.room_id = p_room_id AND ca.win_amount > 0
         AND ca.created_at >= v_starts_at AND ca.created_at < v_ends_at
    ), 0)
  )::bigint INTO v_game_coins;

  v_game := FLOOR(COALESCE(v_game_coins, 0) / 50.0)::bigint;

  RETURN QUERY SELECT
    v_tap,
    v_chat,
    v_mic,
    v_gift,
    v_global,
    v_game,
    (v_tap + v_chat + v_mic + v_gift + v_global + v_game)::bigint;
END;
$function$;

-- ============================================================================
-- 4. Batched Lobby Totals RPC (returns total_points ONLY — no source details)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_rooms_daily_engagement_scores(
  p_room_ids uuid[]
)
RETURNS TABLE(room_id uuid, total_points bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    rid.room_id,
    COALESCE(eng.total_points, 0)::bigint AS total_points
  FROM unnest(COALESCE(p_room_ids, '{}'::uuid[])) AS rid(room_id)
  CROSS JOIN LATERAL famo_private.compute_room_daily_engagement(
    rid.room_id,
    public.famo_daily_cycle_date()
  ) eng;
$function$;

GRANT EXECUTE ON FUNCTION public.get_rooms_daily_engagement_scores(uuid[]) TO authenticated, anon;

-- ============================================================================
-- 5. Voice Room Tap Recorder & Engagement Summary RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_live_room_taps(
  p_room_id uuid,
  p_tap_count integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cycle_date date := public.famo_daily_cycle_date();
  v_owner_id uuid;
  v_is_active boolean := false;
  v_allowed boolean := false;
  v_is_host_or_mod boolean := false;
  v_delta integer := GREATEST(1, LEAST(25, COALESCE(p_tap_count, 1)));
  v_old_taps integer := 0;
  v_old_points integer := 0;
  v_new_taps integer := 0;
  v_new_points integer := 0;
  v_total_points bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_required');
  END IF;

  SELECT r.owner_user_id, COALESCE(r.is_active, false)
    INTO v_owner_id, v_is_active
    FROM public.live_rooms r
   WHERE r.id = p_room_id;

  IF NOT FOUND OR NOT v_is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  v_is_host_or_mod := (
    v_uid = v_owner_id
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = v_uid
         AND rr.role IN ('mod', 'moderator', 'owner', 'admin')
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
    )
  );

  v_allowed := v_is_host_or_mod OR COALESCE(public.room_admission_access(p_room_id), false);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  IF v_is_host_or_mod THEN
    SELECT COALESCE(eng.total_points, 0)
      INTO v_total_points
      FROM famo_private.compute_room_daily_engagement(p_room_id, v_cycle_date) eng;

    RETURN jsonb_build_object(
      'success', true,
      'ignored_host', true,
      'user_taps', 0,
      'user_points', 0,
      'point_delta', 0,
      'total_points', COALESCE(v_total_points, 0),
      'like_count', COALESCE(v_total_points, 0),
      'cycle_date', v_cycle_date
    );
  END IF;

  INSERT INTO public.live_room_engagement_taps (room_id, cycle_date, user_id, tap_count, points_awarded, updated_at)
  VALUES (p_room_id, v_cycle_date, v_uid, 0, 0, now())
  ON CONFLICT (room_id, cycle_date, user_id) DO NOTHING;

  SELECT t.tap_count, t.points_awarded
    INTO v_old_taps, v_old_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id
     AND t.cycle_date = v_cycle_date
     AND t.user_id = v_uid
   FOR UPDATE;

  v_new_taps := COALESCE(v_old_taps, 0) + v_delta;
  v_new_points := CASE WHEN v_new_taps >= 1 THEN 1 + ((v_new_taps - 1) / 100) ELSE 0 END;

  UPDATE public.live_room_engagement_taps
     SET tap_count = v_new_taps,
         points_awarded = v_new_points,
         updated_at = now()
   WHERE room_id = p_room_id
     AND cycle_date = v_cycle_date
     AND user_id = v_uid;

  SELECT COALESCE(eng.total_points, 0)
    INTO v_total_points
    FROM famo_private.compute_room_daily_engagement(p_room_id, v_cycle_date) eng;

  UPDATE public.live_rooms
     SET like_count = COALESCE(v_total_points, 0)
   WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'success', true,
    'ignored_host', false,
    'user_taps', v_new_taps,
    'user_points', v_new_points,
    'point_delta', GREATEST(0, v_new_points - COALESCE(v_old_points, 0)),
    'total_points', COALESCE(v_total_points, 0),
    'like_count', COALESCE(v_total_points, 0),
    'cycle_date', v_cycle_date
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_live_room_engagement_summary(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cycle_date date := public.famo_daily_cycle_date();
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_owner_id uuid;
  v_can_view_breakdown boolean := false;
  v_allowed boolean := false;
  v_tap bigint := 0;
  v_chat bigint := 0;
  v_mic bigint := 0;
  v_gift bigint := 0;
  v_global bigint := 0;
  v_game bigint := 0;
  v_total_points bigint := 0;
  v_my_taps integer := 0;
  v_my_points integer := 0;
  v_sources jsonb := NULL;
  v_breakdown jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_required');
  END IF;

  SELECT r.owner_user_id
    INTO v_owner_id
    FROM public.live_rooms r
   WHERE r.id = p_room_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  v_can_view_breakdown := (
    v_uid = v_owner_id
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = v_uid
         AND rr.role IN ('mod', 'moderator', 'owner', 'admin')
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
    )
  );

  v_allowed := v_can_view_breakdown OR COALESCE(public.room_admission_access(p_room_id), false);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  SELECT w.starts_at, w.ends_at INTO v_starts_at, v_ends_at
    FROM public.famo_daily_cycle_window(v_cycle_date) w;

  SELECT eng.tap_points, eng.chat_points, eng.mic_points, eng.gift_points, eng.global_msg_points, eng.game_points, eng.total_points
    INTO v_tap, v_chat, v_mic, v_gift, v_global, v_game, v_total_points
    FROM famo_private.compute_room_daily_engagement(p_room_id, v_cycle_date) eng;

  SELECT COALESCE(t.tap_count, 0), COALESCE(t.points_awarded, 0)
    INTO v_my_taps, v_my_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id
     AND t.cycle_date = v_cycle_date
     AND t.user_id = v_uid;

  IF v_can_view_breakdown THEN
    v_sources := jsonb_build_object(
      'tap_points', COALESCE(v_tap, 0),
      'chat_points', COALESCE(v_chat, 0),
      'mic_points', COALESCE(v_mic, 0),
      'gift_points', COALESCE(v_gift, 0),
      'global_msg_points', COALESCE(v_global, 0),
      'game_points', COALESCE(v_game, 0)
    );

    WITH tap_agg AS (
      SELECT t.user_id, t.tap_count, t.points_awarded
        FROM public.live_room_engagement_taps t
       WHERE t.room_id = p_room_id AND t.cycle_date = v_cycle_date
    ),
    chat_agg AS (
      SELECT m.sender_user_id AS user_id,
             count(*)::integer AS chat_count,
             (LEAST(count(*), 20)::integer * 2) AS chat_points
        FROM public.live_room_messages m
       WHERE m.room_id = p_room_id
         AND m.deleted_at IS NULL
         AND m.sender_user_id IS NOT NULL
         AND m.created_at >= v_starts_at
         AND m.created_at < v_ends_at
       GROUP BY m.sender_user_id
    ),
    mic_agg AS (
      SELECT u.user_id,
             FLOOR(COALESCE(u.unmuted_seconds, 0) / 60.0)::integer AS mic_minutes,
             (FLOOR(COALESCE(u.unmuted_seconds, 0) / 60.0)::integer * 5) AS mic_points
        FROM famo_competitions.room_mic_unmuted_seconds u
       WHERE u.room_id = p_room_id AND u.cycle_date = v_cycle_date
         AND COALESCE(u.unmuted_seconds, 0) >= 60
    ),
    gift_agg AS (
      SELECT e.sender_id AS user_id,
             count(*)::integer AS gift_count,
             COALESCE(SUM(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0)), 0)::bigint AS gift_coins
        FROM public.live_room_gift_events e
        LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
       WHERE e.room_id = p_room_id
         AND e.sender_id IS NOT NULL
         AND e.created_at >= v_starts_at
         AND e.created_at < v_ends_at
       GROUP BY e.sender_id
    ),
    global_agg AS (
      SELECT gm.user_id,
             COALESCE(SUM(GREATEST(COALESCE(gm.coins_spent, 0), 0)), 0)::bigint AS global_msg_coins
        FROM public.global_messages gm
       WHERE gm.room_id = p_room_id
         AND gm.user_id IS NOT NULL
         AND gm.created_at >= v_starts_at
         AND gm.created_at < v_ends_at
       GROUP BY gm.user_id
    ),
    combined AS (
      SELECT
        u.user_id,
        COALESCE(t.tap_count, 0) AS tap_count,
        COALESCE(t.points_awarded, 0) AS tap_points,
        COALESCE(ch.chat_count, 0) AS chat_count,
        COALESCE(ch.chat_points, 0) AS chat_points,
        COALESCE(mc.mic_minutes, 0) AS mic_minutes,
        COALESCE(mc.mic_points, 0) AS mic_points,
        COALESCE(g.gift_count, 0) AS gift_count,
        COALESCE(g.gift_coins, 0) AS gift_coins,
        COALESCE(gm.global_msg_coins, 0) AS global_msg_coins
      FROM (
        SELECT user_id FROM tap_agg
        UNION SELECT user_id FROM chat_agg
        UNION SELECT user_id FROM mic_agg
        UNION SELECT user_id FROM gift_agg
        UNION SELECT user_id FROM global_agg
      ) u
      LEFT JOIN tap_agg t ON t.user_id = u.user_id
      LEFT JOIN chat_agg ch ON ch.user_id = u.user_id
      LEFT JOIN mic_agg mc ON mc.user_id = u.user_id
      LEFT JOIN gift_agg g ON g.user_id = u.user_id
      LEFT JOIN global_agg gm ON gm.user_id = u.user_id
    )
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', c.user_id,
        'name', COALESCE(NULLIF(trim(p.name), ''), 'User'),
        'avatar_url', p.avatar_url,
        'tap_count', c.tap_count,
        'tap_points', c.tap_points,
        'chat_count', c.chat_count,
        'chat_points', c.chat_points,
        'mic_minutes', c.mic_minutes,
        'mic_points', c.mic_points,
        'gift_count', c.gift_count,
        'gift_coins', c.gift_coins,
        'global_msg_coins', c.global_msg_coins,
        'total_user_points', (c.tap_points + c.chat_points + c.mic_points + c.gift_coins + c.global_msg_coins)
      )
      ORDER BY (c.gift_coins + c.global_msg_coins + c.tap_points + c.chat_points + c.mic_points) DESC, c.tap_count DESC
    ), '[]'::jsonb)
      INTO v_breakdown
      FROM combined c
      LEFT JOIN public.profiles p ON p.id = c.user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'total_points', COALESCE(v_total_points, 0),
    'my_taps', COALESCE(v_my_taps, 0),
    'my_points', COALESCE(v_my_points, 0),
    'cycle_date', v_cycle_date,
    'resets_at', v_ends_at,
    'can_view_breakdown', v_can_view_breakdown,
    'sources', v_sources,
    'breakdown', v_breakdown
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.record_live_room_taps(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_room_engagement_summary(uuid) TO authenticated;

-- ============================================================================
-- 6. Live Broadcast Session & Cumulative Daily Host Engagement
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.compute_broadcast_session_engagement(p_broadcast_id uuid)
RETURNS TABLE(
  tap_points bigint,
  chat_points bigint,
  mic_points bigint,
  gift_points bigint,
  global_msg_points bigint,
  total_points bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_tap bigint := 0;
  v_chat bigint := 0;
  v_mic bigint := 0;
  v_gift bigint := 0;
  v_global bigint := 0;
BEGIN
  SELECT COALESCE(SUM(t.points_awarded), 0)::bigint
    INTO v_tap
    FROM public.broadcast_engagement_taps t
   WHERE t.broadcast_id = p_broadcast_id;

  SELECT COALESCE(SUM(per_user.msg_pts), 0)::bigint
    INTO v_chat
    FROM (
      SELECT LEAST(count(*), 20)::bigint * 2 AS msg_pts
        FROM famo_private.broadcast_chat c
       WHERE c.broadcast_id = p_broadcast_id
         AND c.deleted_at IS NULL
         AND c.sender_id IS NOT NULL
       GROUP BY c.sender_id
    ) per_user;

  SELECT COALESCE(SUM(
    FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (
      COALESCE(bp.last_seen_at, bm.joined_at) - GREATEST(bm.joined_at, COALESCE(bp.first_seen_at, bm.joined_at))
    ))) / 60.0)::bigint * 5
  ), 0)::bigint
    INTO v_mic
    FROM famo_private.broadcast_members bm
    LEFT JOIN famo_private.broadcast_presence bp
      ON bp.broadcast_id = bm.broadcast_id AND bp.user_id = bm.user_id
   WHERE bm.broadcast_id = p_broadcast_id
     AND bm.role = 'guest'
     AND bm.joined_at IS NOT NULL;

  SELECT COALESCE(SUM(GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0)::bigint), 0)::bigint
    INTO v_gift
    FROM public.sent_gifts sg
    LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
   WHERE sg.broadcast_id = p_broadcast_id;

  SELECT COALESCE(SUM(GREATEST(COALESCE(gm.coins_spent, 0), 0)::bigint), 0)::bigint
    INTO v_global
    FROM public.global_messages gm
   WHERE gm.broadcast_id = p_broadcast_id;

  RETURN QUERY SELECT
    v_tap,
    v_chat,
    v_mic,
    v_gift,
    v_global,
    (v_tap + v_chat + v_mic + v_gift + v_global)::bigint;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.compute_host_daily_broadcast_engagement(
  p_host_id uuid,
  p_cycle_date date DEFAULT public.famo_daily_cycle_date()
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_total bigint := 0;
BEGIN
  IF p_host_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT w.starts_at, w.ends_at INTO v_starts_at, v_ends_at
    FROM public.famo_daily_cycle_window(p_cycle_date) w;

  SELECT COALESCE(SUM(s.total_points), 0)::bigint
    INTO v_total
    FROM famo_private.broadcasts b
    CROSS JOIN LATERAL famo_private.compute_broadcast_session_engagement(b.id) s
   WHERE b.host_id = p_host_id
     AND COALESCE(b.qa_test, false) = false
     AND COALESCE(b.started_at, b.created_at) < v_ends_at
     AND COALESCE(b.ended_at, clock_timestamp()) >= v_starts_at;

  RETURN COALESCE(v_total, 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_broadcast_engagement_taps(
  p_broadcast_id uuid,
  p_delta integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_host_id uuid;
  v_state text;
  v_is_mod boolean := false;
  v_delta integer := greatest(1, least(25, COALESCE(p_delta, 1)));
  v_max_cap integer;
  v_old_taps integer := 0;
  v_old_points integer := 0;
  v_new_taps integer := 0;
  v_new_points integer := 0;
  v_total_points bigint := 0;
  v_daily_host_points bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_broadcast_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_broadcast_id');
  END IF;

  SELECT host_id, state INTO v_host_id, v_state
    FROM famo_private.broadcasts
   WHERE id = p_broadcast_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_not_found');
  END IF;
  IF v_state = 'ended' THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_ended');
  END IF;

  v_is_mod := (
    v_uid = v_host_id
    OR EXISTS (
      SELECT 1
        FROM famo_private.broadcast_members bm
       WHERE bm.broadcast_id = p_broadcast_id
         AND bm.user_id = v_uid
         AND COALESCE(bm.moderator, false) = true
    )
  );

  IF v_is_mod THEN
    SELECT s.total_points INTO v_total_points
      FROM famo_private.compute_broadcast_session_engagement(p_broadcast_id) s;
    v_daily_host_points := famo_private.compute_host_daily_broadcast_engagement(v_host_id);

    RETURN jsonb_build_object(
      'success', true,
      'ignored_host', true,
      'user_taps', 0,
      'user_points', 0,
      'point_delta', 0,
      'total_points', COALESCE(v_total_points, 0),
      'daily_host_points', COALESCE(v_daily_host_points, 0)
    );
  END IF;

  SELECT max_engagement_taps_per_user INTO v_max_cap
    FROM famo_private.broadcast_config
   LIMIT 1;

  INSERT INTO public.broadcast_engagement_taps (broadcast_id, user_id, tap_count, points_awarded, updated_at)
  VALUES (p_broadcast_id, v_uid, 0, 0, now())
  ON CONFLICT (broadcast_id, user_id) DO NOTHING;

  SELECT tap_count, points_awarded
    INTO v_old_taps, v_old_points
    FROM public.broadcast_engagement_taps
   WHERE broadcast_id = p_broadcast_id AND user_id = v_uid
   FOR UPDATE;

  v_new_taps := COALESCE(v_old_taps, 0) + v_delta;
  IF v_max_cap IS NOT NULL AND v_max_cap > 0 THEN
    v_new_taps := least(v_new_taps, v_max_cap);
  END IF;

  v_new_points := CASE WHEN v_new_taps >= 1 THEN 1 + ((v_new_taps - 1) / 100) ELSE 0 END;

  UPDATE public.broadcast_engagement_taps
     SET tap_count = v_new_taps,
         points_awarded = v_new_points,
         updated_at = now()
   WHERE broadcast_id = p_broadcast_id AND user_id = v_uid;

  SELECT s.total_points INTO v_total_points
    FROM famo_private.compute_broadcast_session_engagement(p_broadcast_id) s;

  UPDATE famo_private.broadcasts
     SET like_count = COALESCE(v_total_points, 0)
   WHERE id = p_broadcast_id;

  v_daily_host_points := famo_private.compute_host_daily_broadcast_engagement(v_host_id);

  RETURN jsonb_build_object(
    'success', true,
    'ignored_host', false,
    'user_taps', v_new_taps,
    'user_points', v_new_points,
    'point_delta', greatest(0, v_new_points - COALESCE(v_old_points, 0)),
    'total_points', COALESCE(v_total_points, 0),
    'daily_host_points', COALESCE(v_daily_host_points, 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_broadcast_engagement_summary(p_broadcast_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_host_id uuid;
  v_can_view_breakdown boolean := false;
  v_tap bigint := 0;
  v_chat bigint := 0;
  v_mic bigint := 0;
  v_gift bigint := 0;
  v_global bigint := 0;
  v_total_points bigint := 0;
  v_daily_host_points bigint := 0;
  v_my_taps integer := 0;
  v_my_points integer := 0;
  v_seat_gifts jsonb := '{}'::jsonb;
  v_public_ranking jsonb := '[]'::jsonb;
  v_sources jsonb := NULL;
  v_host_breakdown jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_broadcast_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_broadcast_id');
  END IF;

  SELECT host_id INTO v_host_id
    FROM famo_private.broadcasts
   WHERE id = p_broadcast_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_not_found');
  END IF;

  v_can_view_breakdown := (
    v_uid = v_host_id
    OR EXISTS (
      SELECT 1
        FROM famo_private.broadcast_members bm
       WHERE bm.broadcast_id = p_broadcast_id
         AND bm.user_id = v_uid
         AND COALESCE(bm.moderator, false) = true
    )
  );

  SELECT s.tap_points, s.chat_points, s.mic_points, s.gift_points, s.global_msg_points, s.total_points
    INTO v_tap, v_chat, v_mic, v_gift, v_global, v_total_points
    FROM famo_private.compute_broadcast_session_engagement(p_broadcast_id) s;

  v_daily_host_points := famo_private.compute_host_daily_broadcast_engagement(v_host_id);

  SELECT COALESCE(tap_count, 0), COALESCE(points_awarded, 0)
    INTO v_my_taps, v_my_points
    FROM public.broadcast_engagement_taps
   WHERE broadcast_id = p_broadcast_id AND user_id = v_uid;

  SELECT COALESCE(jsonb_object_agg(recipient_id::text, total_coins), '{}'::jsonb)
    INTO v_seat_gifts
    FROM (
      SELECT sg.recipient_id,
             COALESCE(SUM(GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0)), 0)::bigint AS total_coins
        FROM public.sent_gifts sg
        LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
       WHERE sg.broadcast_id = p_broadcast_id AND sg.recipient_id IS NOT NULL
       GROUP BY sg.recipient_id
    ) seat_agg;

  WITH tap_agg AS (
    SELECT t.user_id, t.tap_count, t.points_awarded
      FROM public.broadcast_engagement_taps t
     WHERE t.broadcast_id = p_broadcast_id
  ),
  chat_agg AS (
    SELECT c.sender_id AS user_id, count(*)::integer AS chat_count
      FROM famo_private.broadcast_chat c
     WHERE c.broadcast_id = p_broadcast_id AND c.deleted_at IS NULL AND c.sender_id IS NOT NULL
     GROUP BY c.sender_id
  ),
  gift_agg AS (
    SELECT sg.sender_id AS user_id,
           count(*)::integer AS gift_count,
           COALESCE(SUM(GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0)), 0)::bigint AS gift_coins
      FROM public.sent_gifts sg
      LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
     WHERE sg.broadcast_id = p_broadcast_id AND sg.sender_id IS NOT NULL
     GROUP BY sg.sender_id
  ),
  global_agg AS (
    SELECT gm.user_id,
           COALESCE(SUM(GREATEST(COALESCE(gm.coins_spent, 0), 0)), 0)::bigint AS global_msg_coins
      FROM public.global_messages gm
     WHERE gm.broadcast_id = p_broadcast_id AND gm.user_id IS NOT NULL
     GROUP BY gm.user_id
  ),
  combined AS (
    SELECT
      u.user_id,
      COALESCE(t.tap_count, 0) AS tap_count,
      COALESCE(t.points_awarded, 0) AS tap_points,
      COALESCE(ch.chat_count, 0) AS chat_count,
      (LEAST(COALESCE(ch.chat_count, 0), 20) * 2) AS chat_points,
      COALESCE(g.gift_count, 0) AS gift_count,
      COALESCE(g.gift_coins, 0) AS gift_coins,
      COALESCE(gm.global_msg_coins, 0) AS global_msg_coins
    FROM (
      SELECT user_id FROM tap_agg
      UNION SELECT user_id FROM chat_agg
      UNION SELECT user_id FROM gift_agg
      UNION SELECT user_id FROM global_agg
    ) u
    LEFT JOIN tap_agg t ON t.user_id = u.user_id
    LEFT JOIN chat_agg ch ON ch.user_id = u.user_id
    LEFT JOIN gift_agg g ON g.user_id = u.user_id
    LEFT JOIN global_agg gm ON gm.user_id = u.user_id
    WHERE u.user_id IS DISTINCT FROM v_host_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', c.user_id,
      'gift_coins', c.gift_coins,
      'engagement_rank', (c.chat_count * 3 + c.tap_count + c.global_msg_coins)
    )
    ORDER BY (c.gift_coins > 0) DESC, c.gift_coins DESC, (c.chat_count * 3 + c.tap_count + c.global_msg_coins) DESC, c.user_id
  ), '[]'::jsonb)
    INTO v_public_ranking
    FROM combined c;

  IF v_can_view_breakdown THEN
    v_sources := jsonb_build_object(
      'tap_points', COALESCE(v_tap, 0),
      'chat_points', COALESCE(v_chat, 0),
      'mic_points', COALESCE(v_mic, 0),
      'gift_points', COALESCE(v_gift, 0),
      'global_msg_points', COALESCE(v_global, 0)
    );

    WITH tap_agg AS (
      SELECT t.user_id, t.tap_count, t.points_awarded
        FROM public.broadcast_engagement_taps t
       WHERE t.broadcast_id = p_broadcast_id
    ),
    chat_agg AS (
      SELECT c.sender_id AS user_id, count(*)::integer AS chat_count
        FROM famo_private.broadcast_chat c
       WHERE c.broadcast_id = p_broadcast_id AND c.deleted_at IS NULL AND c.sender_id IS NOT NULL
       GROUP BY c.sender_id
    ),
    gift_agg AS (
      SELECT sg.sender_id AS user_id,
             count(*)::integer AS gift_count,
             COALESCE(SUM(GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0)), 0)::bigint AS gift_coins
        FROM public.sent_gifts sg
        LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
       WHERE sg.broadcast_id = p_broadcast_id AND sg.sender_id IS NOT NULL
       GROUP BY sg.sender_id
    ),
    global_agg AS (
      SELECT gm.user_id,
             COALESCE(SUM(GREATEST(COALESCE(gm.coins_spent, 0), 0)), 0)::bigint AS global_msg_coins
        FROM public.global_messages gm
       WHERE gm.broadcast_id = p_broadcast_id AND gm.user_id IS NOT NULL
       GROUP BY gm.user_id
    ),
    combined AS (
      SELECT
        u.user_id,
        COALESCE(t.tap_count, 0) AS tap_count,
        COALESCE(t.points_awarded, 0) AS tap_points,
        COALESCE(ch.chat_count, 0) AS chat_count,
        COALESCE(g.gift_count, 0) AS gift_count,
        COALESCE(g.gift_coins, 0) AS gift_coins,
        COALESCE(gm.global_msg_coins, 0) AS global_msg_coins
      FROM (
        SELECT user_id FROM tap_agg
        UNION SELECT user_id FROM chat_agg
        UNION SELECT user_id FROM gift_agg
        UNION SELECT user_id FROM global_agg
      ) u
      LEFT JOIN tap_agg t ON t.user_id = u.user_id
      LEFT JOIN chat_agg ch ON ch.user_id = u.user_id
      LEFT JOIN gift_agg g ON g.user_id = u.user_id
      LEFT JOIN global_agg gm ON gm.user_id = u.user_id
      WHERE u.user_id IS DISTINCT FROM v_host_id
    )
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', c.user_id,
        'name', COALESCE(NULLIF(trim(p.name), ''), 'User'),
        'avatar_url', p.avatar_url,
        'tap_count', c.tap_count,
        'tap_points', c.tap_points,
        'chat_count', c.chat_count,
        'gift_count', c.gift_count,
        'gift_coins', c.gift_coins,
        'global_msg_coins', c.global_msg_coins
      )
      ORDER BY (c.gift_coins + c.global_msg_coins) DESC, (c.tap_points + c.chat_count + c.gift_count) DESC, c.tap_count DESC
    ), '[]'::jsonb)
      INTO v_host_breakdown
      FROM combined c
      LEFT JOIN public.profiles p ON p.id = c.user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'total_points', COALESCE(v_total_points, 0),
    'daily_host_points', COALESCE(v_daily_host_points, 0),
    'my_taps', COALESCE(v_my_taps, 0),
    'my_points', COALESCE(v_my_points, 0),
    'can_view_breakdown', v_can_view_breakdown,
    'sources', v_sources,
    'seat_gifts', v_seat_gifts,
    'public_ranking', v_public_ranking,
    'host_breakdown', v_host_breakdown
  );
END;
$function$;

-- ============================================================================
-- 7. Enrich broadcast discover with session_engagement_points + daily_engagement_points
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.broadcast_parity_base_api(
  p_actor uuid,
  p_action text,
  p_body jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; c famo_private.broadcast_channels; m famo_private.broadcast_members; result jsonb; cover text; background_value text;
begin
 if p_action in ('enter','preview_join') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not famo_private.broadcast_classic_scope(b) or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  if p_action='preview_join' then
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   if b.visibility<>'public' or b.state<>'live' or b.host_id=p_actor
    or (coalesce(m.admitted,false) and (m.role<>'viewer' or m.joined_at is not null)) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  result=famo_private.broadcast_completion_base_api(p_actor,'join',p_body);
  if p_action='enter' and b.host_id<>p_actor then result=famo_private.broadcast_completion_base_api(p_actor,'join_audience',p_body);end if;
  return result;
 end if;
 if p_action='presentation_save' then
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  if p_body->>'broadcastId' is not null then
   select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
   if not found or b.host_id<>p_actor or b.state='ended' or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_host_required';end if;
  end if;
  select * into c from famo_private.broadcast_channels where id=coalesce(b.channel_id,(p_body->>'channelId')::uuid) and owner_id=p_actor for update;
  if not found then raise exception 'broadcast_host_required';end if;
  cover=nullif(p_body->>'coverUrl','');background_value=coalesce(p_body->>'background',c.background);
  if background_value not in ('none','blur','office','studio','family-room') then raise exception 'broadcast_invalid';end if;
  if cover is not null and (length(cover)>1024 or cover !~ ('^https://wymywyrdahtahkfxxkkt\.supabase\.co/storage/v1/object/public/live-covers/'||p_actor::text||'/[a-zA-Z0-9_-]+\.webp$')) then raise exception 'broadcast_invalid_cover';end if;
  if p_body->>'scope'='session' then
   if b.id is null then raise exception 'broadcast_invalid';end if;
   update famo_private.broadcasts set cover_url=cover where id=b.id;
  else
   update famo_private.broadcast_channels set cover_url=case when p_body ? 'coverUrl' then cover else cover_url end,background=background_value,updated_at=clock_timestamp() where id=c.id;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 result=famo_private.broadcast_completion_base_api(p_actor,p_action,p_body);
 if p_action='discover' then
  result=jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object(
   'host_id',bb.host_id,
   'channel_id',bb.channel_id,
   'category',coalesce(nullif(bb.category,''),cc.category),
   'cover_url',coalesce(bb.cover_url,cc.cover_url),
   'studio_mode',coalesce(bb.stage_presentation->>'mode','classic'),
   'max_guest_seats',coalesce(bb.max_guest_seats,4),
   'guest_count',(select count(*)::int from famo_private.broadcast_members gm where gm.broadcast_id=bb.id and gm.admitted and gm.role='guest' and gm.seat is not null),
   'session_engagement_points',coalesce((select s.total_points from famo_private.compute_broadcast_session_engagement(bb.id) s),0),
   'daily_engagement_points',famo_private.compute_host_daily_broadcast_engagement(bb.host_id),
   'pk_mode',(select case
    when exists(select 1 from famo_private.live_pk_team_slots ts join famo_private.live_pk_sessions ps on ps.id=ts.pk_id where ts.broadcast_id=bb.id and ts.status='accepted' and ps.state in ('battle','team_countdown','media_pending')) then 'team2v2'
    when exists(select 1 from famo_private.live_pk_sides ls join famo_private.live_pk_sessions ps on ps.id=ls.pk_id where ls.broadcast_id=bb.id and ps.state in ('battle','countdown')) then '1v1'
    else null
   end)
  )),'[]')
   from jsonb_array_elements(result->'broadcasts') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if p_action='live_notifications' then
  result=jsonb_set(result,'{items}',(select coalesce(jsonb_agg(x.item||jsonb_build_object('cover_url',coalesce(bb.cover_url,cc.cover_url))),'[]')
   from jsonb_array_elements(result->'items') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'broadcast_id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if result ? 'channel' and result->'channel'<>'null'::jsonb then
  select * into c from famo_private.broadcast_channels where id=(result#>>'{channel,id}')::uuid;
  result=jsonb_set(result,'{channel}',result->'channel'||jsonb_build_object('cover_url',c.cover_url,'background',c.background));
  if result#>>'{channel,session,id}' is not null then
   select * into b from famo_private.broadcasts where id=(result#>>'{channel,session,id}')::uuid;
   result=jsonb_set(result,'{channel,session}',result#>'{channel,session}'||jsonb_build_object('cover_url',coalesce(b.cover_url,c.cover_url)));
  end if;
 end if;
 if result ? 'broadcast' and result->'broadcast'<>'null'::jsonb then
  select * into b from famo_private.broadcasts where id=(result#>>'{broadcast,id}')::uuid;
  select * into c from famo_private.broadcast_channels where id=b.channel_id;
  result=result||jsonb_build_object('channelCover',c.cover_url,'background',c.background);
  if famo_private.broadcast_classic_scope(b) and famo_private.broadcast_allowed(p_actor,b) then
   result=result||jsonb_build_object('giftEvents',(select coalesce(jsonb_agg(x order by x.id),'[]') from (
    select e.id,e.sent_gift_id,e.recipient_id,e.sender_id,e.created_at,sg.gift_id,sg.coins_spent,p.name sender_name,r.name recipient_name,
     g.name_en gift_name,g.icon_url,g.animation_asset_url animation_url,g.effect_level,g.animation_type
    from famo_private.broadcast_gift_events e join public.sent_gifts sg on sg.id=e.sent_gift_id
    join public.gift_catalog g on g.id=sg.gift_id join public.profiles p on p.id=e.sender_id join public.profiles r on r.id=e.recipient_id
    where e.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,e.sender_id) and famo_private.collaboration_allowed(p_actor,e.recipient_id)
    order by e.id desc limit 20)x));
  end if;
 end if;
 return result;
end $function$;

-- ============================================================================
-- 8. Update Daily Competition Rankings (add Taps, Global Messages, Bag Gift value)
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_competitions.room_activity_ranking(p_id uuid)
RETURNS TABLE(
  room_id uuid,
  owner_user_id uuid,
  score bigint,
  rank bigint,
  is_qualified boolean,
  qualified_speakers integer,
  min_qualified_speakers integer,
  gift_coins bigint,
  visitors_count integer,
  speakers_count integer,
  chatters_count integer,
  mvp_user_id uuid,
  mvp_coins bigint,
  room_title text,
  room_avatar_url text,
  public_room_id bigint,
  room_level integer,
  last_activity_at timestamp with time zone,
  rule_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_speakers integer := 6;
  v_min_unmuted integer := 600;
  v_visitor_pts integer := 15;
  v_visitor_cap integer := 40;
  v_speaker_pts integer := 25;
  v_speaker_cap integer := 20;
  v_chatter_pts integer := 5;
  v_chatter_cap integer := 60;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type <> 'daily_voice_rooms' THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'room_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_speakers := GREATEST(1, COALESCE((v_rules->>'min_qualified_speakers')::integer, 6));
  v_min_unmuted := GREATEST(60, COALESCE((v_rules->>'min_unmuted_seconds')::integer, 600));
  v_visitor_pts := GREATEST(0, COALESCE((v_rules->>'visitor_points')::integer, 15));
  v_visitor_cap := GREATEST(0, COALESCE((v_rules->>'visitor_cap')::integer, 40));
  v_speaker_pts := GREATEST(0, COALESCE((v_rules->>'speaker_points')::integer, 25));
  v_speaker_cap := GREATEST(0, COALESCE((v_rules->>'speaker_cap')::integer, 20));
  v_chatter_pts := GREATEST(0, COALESCE((v_rules->>'chatter_points')::integer, 5));
  v_chatter_cap := GREATEST(0, COALESCE((v_rules->>'chatter_cap')::integer, 60));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_rooms AS (
    SELECT
      r.id AS room_id,
      r.owner_user_id,
      r.title AS room_title,
      r.avatar_url AS room_avatar_url,
      r.public_room_id,
      COALESCE(r.room_level, 1) AS room_level
    FROM public.live_rooms r
    WHERE r.is_active = true
      AND r.visibility = 'public'
      AND NOT (coalesce(r.is_locked, false) AND (r.lock_expires_at IS NULL OR r.lock_expires_at > v_eval_at))
      AND staff_fairness_lab.non_level_competitive_eligible(r.owner_user_id, v_eval_at)
  ),
  gift_agg AS (
    SELECT
      e.room_id,
      sum(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0))::bigint AS gift_coins,
      max(e.created_at) AS last_gift_at
    FROM public.live_room_gift_events e
    JOIN eligible_rooms er ON er.room_id = e.room_id
    LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
    WHERE e.created_at >= v_cycle.starts_at
      AND e.created_at < v_cycle.ends_at
      AND GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0) > 0
      AND e.sender_id <> e.receiver_id
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
    GROUP BY e.room_id
  ),
  global_msg_agg AS (
    SELECT
      gm.room_id,
      sum(GREATEST(COALESCE(gm.coins_spent, 0), 0))::bigint AS global_msg_coins,
      max(gm.created_at) AS last_global_at
    FROM public.global_messages gm
    JOIN eligible_rooms er ON er.room_id = gm.room_id
    WHERE gm.created_at >= v_cycle.starts_at
      AND gm.created_at < v_cycle.ends_at
      AND gm.coins_spent > 0
      AND staff_fairness_lab.non_level_competitive_eligible(gm.user_id, gm.created_at)
    GROUP BY gm.room_id
  ),
  tap_agg AS (
    SELECT
      t.room_id,
      sum(t.points_awarded)::bigint AS tap_points,
      max(t.updated_at) AS last_tap_at
    FROM public.live_room_engagement_taps t
    JOIN eligible_rooms er ON er.room_id = t.room_id
    WHERE t.cycle_date = v_cycle.cycle_date
      AND staff_fairness_lab.non_level_competitive_eligible(t.user_id, LEAST(t.updated_at, v_eval_at))
    GROUP BY t.room_id
  ),
  mvp_totals AS (
    SELECT
      e.room_id,
      e.sender_id,
      sum(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0))::bigint AS total_coins,
      max(e.created_at) AS last_at
    FROM public.live_room_gift_events e
    JOIN eligible_rooms er ON er.room_id = e.room_id
    LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
    WHERE e.created_at >= v_cycle.starts_at
      AND e.created_at < v_cycle.ends_at
      AND GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0) > 0
      AND e.sender_id <> e.receiver_id
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
    GROUP BY e.room_id, e.sender_id
  ),
  room_mvp AS (
    SELECT DISTINCT ON (m.room_id)
      m.room_id,
      m.sender_id AS mvp_user_id,
      m.total_coins AS mvp_coins
    FROM mvp_totals m
    ORDER BY m.room_id, m.total_coins DESC, m.last_at ASC, m.sender_id ASC
  ),
  visitor_stays AS (
    SELECT
      p.room_id,
      p.user_id,
      max(LEAST(COALESCE(p.left_at, p.last_seen_at, v_eval_at), v_cycle.ends_at)) AS last_seen_at,
      sum(
        GREATEST(0, extract(epoch FROM (
          LEAST(COALESCE(p.left_at, p.last_seen_at, v_eval_at), v_eval_at)
          - GREATEST(p.joined_at, v_cycle.starts_at)
        )))
      ) AS stay_seconds
    FROM public.live_room_participants p
    JOIN eligible_rooms er ON er.room_id = p.room_id
    WHERE p.joined_at >= v_cycle.starts_at
      AND p.joined_at < v_cycle.ends_at
      AND NOT coalesce(p.is_banned, false)
      AND staff_fairness_lab.non_level_competitive_eligible(p.user_id, p.joined_at)
    GROUP BY p.room_id, p.user_id
  ),
  visitor_agg AS (
    SELECT
      vs.room_id,
      count(*) FILTER (WHERE vs.stay_seconds >= 180)::integer AS visitors_count,
      max(vs.last_seen_at) FILTER (WHERE vs.stay_seconds >= 180) AS last_visit_at
    FROM visitor_stays vs
    GROUP BY vs.room_id
  ),
  speaker_agg AS (
    SELECT
      u.room_id,
      count(*) FILTER (WHERE u.unmuted_seconds >= 180)::integer AS speakers_count,
      count(*) FILTER (WHERE u.unmuted_seconds >= v_min_unmuted)::integer AS qualified_speakers,
      max(u.last_pulse_at) FILTER (WHERE u.unmuted_seconds >= 180) AS last_pulse_at
    FROM famo_competitions.room_mic_unmuted_seconds u
    JOIN eligible_rooms er ON er.room_id = u.room_id
    WHERE u.cycle_date = v_cycle.cycle_date
      AND staff_fairness_lab.non_level_competitive_eligible(u.user_id, LEAST(u.last_pulse_at, v_eval_at))
    GROUP BY u.room_id
  ),
  chatter_agg AS (
    SELECT
      msg.room_id,
      count(DISTINCT msg.sender_user_id)::integer AS chatters_count,
      max(msg.created_at) AS last_msg_at
    FROM public.live_room_messages msg
    JOIN eligible_rooms er ON er.room_id = msg.room_id
    WHERE msg.deleted_at IS NULL
      AND msg.created_at >= v_cycle.starts_at
      AND msg.created_at < v_cycle.ends_at
      AND staff_fairness_lab.non_level_competitive_eligible(msg.sender_user_id, msg.created_at)
    GROUP BY msg.room_id
  ),
  combined AS (
    SELECT
      er.room_id,
      er.owner_user_id,
      er.room_title,
      er.room_avatar_url,
      er.public_room_id,
      er.room_level,
      COALESCE(ga.gift_coins, 0)::bigint AS gift_coins,
      COALESCE(va.visitors_count, 0)::integer AS visitors_count,
      COALESCE(sa.speakers_count, 0)::integer AS speakers_count,
      COALESCE(sa.qualified_speakers, 0)::integer AS qualified_speakers,
      COALESCE(ca.chatters_count, 0)::integer AS chatters_count,
      rm.mvp_user_id,
      COALESCE(rm.mvp_coins, 0)::bigint AS mvp_coins,
      (
        COALESCE(ga.gift_coins, 0)::bigint
        + COALESCE(gma.global_msg_coins, 0)::bigint
        + COALESCE(ta.tap_points, 0)::bigint
        + (LEAST(COALESCE(va.visitors_count, 0), v_visitor_cap)::bigint * v_visitor_pts::bigint)
        + (LEAST(COALESCE(sa.speakers_count, 0), v_speaker_cap)::bigint * v_speaker_pts::bigint)
        + (LEAST(COALESCE(ca.chatters_count, 0), v_chatter_cap)::bigint * v_chatter_pts::bigint)
      )::bigint AS total_score,
      (COALESCE(sa.qualified_speakers, 0) >= v_min_speakers) AS is_qualified,
      NULLIF(GREATEST(
        COALESCE(ga.last_gift_at, '-infinity'::timestamptz),
        COALESCE(gma.last_global_at, '-infinity'::timestamptz),
        COALESCE(ta.last_tap_at, '-infinity'::timestamptz),
        COALESCE(va.last_visit_at, '-infinity'::timestamptz),
        COALESCE(sa.last_pulse_at, '-infinity'::timestamptz),
        COALESCE(ca.last_msg_at, '-infinity'::timestamptz)
      ), '-infinity'::timestamptz) AS last_activity_at
    FROM eligible_rooms er
    LEFT JOIN gift_agg ga ON ga.room_id = er.room_id
    LEFT JOIN global_msg_agg gma ON gma.room_id = er.room_id
    LEFT JOIN tap_agg ta ON ta.room_id = er.room_id
    LEFT JOIN room_mvp rm ON rm.room_id = er.room_id
    LEFT JOIN visitor_agg va ON va.room_id = er.room_id
    LEFT JOIN speaker_agg sa ON sa.room_id = er.room_id
    LEFT JOIN chatter_agg ca ON ca.room_id = er.room_id
  ),
  dedup_owners AS (
    SELECT DISTINCT ON (c0.owner_user_id)
      c0.*
    FROM combined c0
    WHERE c0.total_score > 0
    ORDER BY c0.owner_user_id, c0.is_qualified DESC, c0.total_score DESC, c0.last_activity_at ASC NULLS LAST, c0.room_id ASC
  ),
  ranked AS (
    SELECT
      d0.*,
      row_number() OVER (
        ORDER BY d0.is_qualified DESC, d0.total_score DESC, d0.last_activity_at ASC NULLS LAST, d0.room_id ASC
      ) AS position
    FROM dedup_owners d0
  )
  SELECT
    r0.room_id,
    r0.owner_user_id,
    r0.total_score AS score,
    r0.position AS rank,
    r0.is_qualified,
    r0.qualified_speakers,
    v_min_speakers AS min_qualified_speakers,
    r0.gift_coins,
    r0.visitors_count,
    r0.speakers_count,
    r0.chatters_count,
    r0.mvp_user_id,
    r0.mvp_coins,
    r0.room_title,
    r0.room_avatar_url,
    r0.public_room_id,
    r0.room_level,
    COALESCE(r0.last_activity_at, v_cycle.starts_at) AS last_activity_at,
    t.id AS rule_id
  FROM ranked r0
  LEFT JOIN famo_competitions.reward_tiers t
    ON t.competition_id = p_id
   AND t.mode = 'room'
   AND r0.is_qualified = true
   AND r0.position BETWEEN t.rank_from AND t.rank_to
  ORDER BY r0.position ASC;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.broadcaster_activity_ranking(p_id uuid)
RETURNS TABLE(
  host_id uuid,
  score bigint,
  rank bigint,
  is_qualified boolean,
  broadcast_minutes integer,
  broadcasts_count integer,
  unique_viewers integer,
  verified_viewers integer,
  chatters_count integer,
  emoji_reactors integer,
  new_followers integer,
  pk_wins integer,
  gift_coins bigint,
  gift_points bigint,
  min_broadcast_minutes integer,
  min_unique_viewers integer,
  top_supporter_id uuid,
  top_supporter_coins bigint,
  last_broadcast_id uuid,
  last_channel_id uuid,
  last_broadcast_title text,
  last_activity_at timestamp with time zone,
  rule_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_minutes integer := 15;
  v_min_viewers integer := 5;
  v_min_viewer_seconds integer := 120;
  v_viewer_pts integer := 10;
  v_viewer_cap integer := 40;
  v_chatter_pts integer := 8;
  v_chatter_cap integer := 50;
  v_emoji_pts integer := 3;
  v_emoji_cap integer := 60;
  v_follower_pts integer := 20;
  v_follower_cap integer := 40;
  v_pk_pts integer := 100;
  v_pk_cap integer := 20;
  v_gift_weight integer := 20;
  v_gift_cap integer := 500;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type NOT IN ('broadcaster_daily', 'broadcaster_weekly', 'broadcaster_monthly', 'broadcaster_yearly') THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'broadcast_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_minutes := GREATEST(1, COALESCE((v_rules->>'min_broadcast_minutes')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 15
      WHEN 'broadcaster_weekly' THEN 60
      WHEN 'broadcaster_monthly' THEN 240
      ELSE 1200
    END));
  v_min_viewers := GREATEST(1, COALESCE((v_rules->>'min_unique_viewers')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 5
      WHEN 'broadcaster_weekly' THEN 15
      WHEN 'broadcaster_monthly' THEN 40
      ELSE 120
    END));
  v_min_viewer_seconds := GREATEST(30, COALESCE((v_rules->>'min_viewer_seconds')::integer, 120));
  v_viewer_pts := GREATEST(0, COALESCE((v_rules->>'viewer_points')::integer, 10));
  v_viewer_cap := GREATEST(0, COALESCE((v_rules->>'viewer_cap_per_broadcast')::integer, 40));
  v_chatter_pts := GREATEST(0, COALESCE((v_rules->>'chatter_points')::integer, 8));
  v_chatter_cap := GREATEST(0, COALESCE((v_rules->>'chatter_cap_per_broadcast')::integer, 50));
  v_emoji_pts := GREATEST(0, COALESCE((v_rules->>'emoji_points')::integer, 3));
  v_emoji_cap := GREATEST(0, COALESCE((v_rules->>'emoji_cap_per_broadcast')::integer, 60));
  v_follower_pts := GREATEST(0, COALESCE((v_rules->>'follower_points')::integer, 20));
  v_follower_cap := GREATEST(0, COALESCE((v_rules->>'follower_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 40
      WHEN 'broadcaster_weekly' THEN 150
      WHEN 'broadcaster_monthly' THEN 500
      ELSE 2000
    END));
  v_pk_pts := GREATEST(0, COALESCE((v_rules->>'pk_win_points')::integer, 100));
  v_pk_cap := GREATEST(0, COALESCE((v_rules->>'pk_win_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 20
      WHEN 'broadcaster_weekly' THEN 60
      WHEN 'broadcaster_monthly' THEN 150
      ELSE 500
    END));
  v_gift_weight := LEAST(200, GREATEST(0, COALESCE((v_rules->>'gift_coin_weight_pct')::integer, 20)));
  v_gift_cap := GREATEST(0, COALESCE((v_rules->>'gift_points_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 500
      WHEN 'broadcaster_weekly' THEN 2000
      WHEN 'broadcaster_monthly' THEN 6000
      ELSE 20000
    END));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_broadcasts AS MATERIALIZED (
    SELECT
      b.id AS broadcast_id,
      b.host_id,
      b.channel_id,
      b.title,
      GREATEST(b.started_at, v_cycle.starts_at) AS win_start,
      LEAST(COALESCE(b.ended_at, v_eval_at), v_eval_at) AS win_end,
      GREATEST(0, floor(extract(epoch FROM (LEAST(COALESCE(b.ended_at, v_eval_at), v_eval_at) - GREATEST(b.started_at, v_cycle.starts_at))) / 60.0))::integer AS clip_minutes,
      COALESCE(b.observed_at, b.ended_at, b.started_at) AS act_at
    FROM famo_private.broadcasts b
    WHERE b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND b.started_at IS NOT NULL
      AND b.started_at < v_eval_at
      AND COALESCE(b.ended_at, v_eval_at) > v_cycle.starts_at
      AND staff_fairness_lab.non_level_competitive_eligible(b.host_id, GREATEST(b.started_at, v_cycle.starts_at))
  ),
  host_summary AS MATERIALIZED (
    SELECT
      eb.host_id,
      sum(GREATEST(1, eb.clip_minutes))::integer AS broadcast_minutes,
      count(*)::integer AS broadcasts_count,
      max(eb.act_at) AS last_bcast_at
    FROM eligible_broadcasts eb
    GROUP BY eb.host_id
  ),
  latest_broadcast AS (
    SELECT DISTINCT ON (eb.host_id)
      eb.host_id,
      eb.broadcast_id,
      eb.channel_id,
      eb.title
    FROM eligible_broadcasts eb
    ORDER BY eb.host_id, eb.win_start DESC, eb.broadcast_id DESC
  ),
  presence_stays AS MATERIALIZED (
    SELECT
      bp.broadcast_id,
      eb.host_id,
      bp.user_id,
      max(LEAST(bp.last_seen_at, eb.win_end)) AS last_seen_at,
      sum(
        GREATEST(0, extract(epoch FROM (
          LEAST(bp.last_seen_at, eb.win_end) - GREATEST(bp.first_seen_at, eb.win_start)
        )))
      ) AS stay_seconds
    FROM famo_private.broadcast_presence bp
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bp.broadcast_id
    WHERE bp.user_id <> eb.host_id
      AND bp.last_seen_at >= eb.win_start
      AND bp.first_seen_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(bp.user_id, LEAST(bp.last_seen_at, eb.win_end))
    GROUP BY bp.broadcast_id, eb.host_id, bp.user_id
  ),
  presence_per_bcast AS (
    SELECT
      ps.broadcast_id,
      ps.host_id,
      LEAST(v_viewer_cap, count(*) FILTER (WHERE ps.stay_seconds >= v_min_viewer_seconds)::integer) AS verified_viewers,
      max(ps.last_seen_at) AS last_seen_at
    FROM presence_stays ps
    GROUP BY ps.broadcast_id, ps.host_id
  ),
  presence_host AS (
    SELECT
      ps.host_id,
      count(DISTINCT ps.user_id)::integer AS unique_viewers,
      max(ps.last_seen_at) AS last_visit_at
    FROM presence_stays ps
    GROUP BY ps.host_id
  ),
  verified_host AS (
    SELECT
      pb.host_id,
      coalesce(sum(pb.verified_viewers), 0)::integer AS verified_viewers
    FROM presence_per_bcast pb
    GROUP BY pb.host_id
  ),
  chat_per_bcast AS (
    SELECT
      bc.broadcast_id,
      eb.host_id,
      LEAST(v_chatter_cap, count(DISTINCT bc.sender_id)::integer) AS chatters,
      max(bc.created_at) AS last_chat_at
    FROM famo_private.broadcast_chat bc
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bc.broadcast_id
    WHERE bc.deleted_at IS NULL
      AND bc.sender_id <> eb.host_id
      AND bc.created_at >= eb.win_start
      AND bc.created_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(bc.sender_id, bc.created_at)
    GROUP BY bc.broadcast_id, eb.host_id
  ),
  chat_host AS (
    SELECT
      cpb.host_id,
      coalesce(sum(cpb.chatters), 0)::integer AS chatters_count,
      max(cpb.last_chat_at) AS last_chat_at
    FROM chat_per_bcast cpb
    GROUP BY cpb.host_id
  ),
  emoji_per_bcast AS (
    SELECT
      be.broadcast_id,
      eb.host_id,
      LEAST(v_emoji_cap, count(DISTINCT be.user_id)::integer) AS reactors,
      max(be.created_at) AS last_emoji_at
    FROM famo_private.broadcast_emoji_events be
    JOIN eligible_broadcasts eb ON eb.broadcast_id = be.broadcast_id
    WHERE be.user_id <> eb.host_id
      AND be.created_at >= eb.win_start
      AND be.created_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(be.user_id, be.created_at)
    GROUP BY be.broadcast_id, eb.host_id
  ),
  emoji_host AS (
    SELECT
      epb.host_id,
      coalesce(sum(epb.reactors), 0)::integer AS emoji_reactors,
      max(epb.last_emoji_at) AS last_emoji_at
    FROM emoji_per_bcast epb
    GROUP BY epb.host_id
  ),
  taps_host AS (
    SELECT
      eb.host_id,
      coalesce(sum(t.points_awarded), 0)::bigint AS tap_points,
      max(t.updated_at) AS last_tap_at
    FROM public.broadcast_engagement_taps t
    JOIN eligible_broadcasts eb ON eb.broadcast_id = t.broadcast_id
    WHERE t.user_id <> eb.host_id
      AND t.updated_at >= eb.win_start
      AND t.updated_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(t.user_id, LEAST(t.updated_at, eb.win_end))
    GROUP BY eb.host_id
  ),
  global_msg_host AS (
    SELECT
      eb.host_id,
      coalesce(sum(GREATEST(COALESCE(gm.coins_spent, 0), 0)), 0)::bigint AS global_msg_coins,
      max(gm.created_at) AS last_global_at
    FROM public.global_messages gm
    JOIN eligible_broadcasts eb ON eb.broadcast_id = gm.broadcast_id
    WHERE gm.user_id <> eb.host_id
      AND gm.created_at >= eb.win_start
      AND gm.created_at < eb.win_end
      AND gm.coins_spent > 0
      AND staff_fairness_lab.non_level_competitive_eligible(gm.user_id, gm.created_at)
    GROUP BY eb.host_id
  ),
  follower_host AS (
    SELECT
      ch.owner_id AS host_id,
      LEAST(v_follower_cap, count(DISTINCT bcf.user_id)::integer) AS new_followers,
      max(bcf.created_at) AS last_follow_at
    FROM famo_private.broadcast_channel_follows bcf
    JOIN famo_private.broadcast_channels ch ON ch.id = bcf.channel_id
    JOIN host_summary hs ON hs.host_id = ch.owner_id
    WHERE bcf.user_id <> ch.owner_id
      AND bcf.created_at >= v_cycle.starts_at
      AND bcf.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(bcf.user_id, bcf.created_at)
    GROUP BY ch.owner_id
  ),
  pk_host AS (
    SELECT
      (side_obj->>'host_id')::uuid AS host_id,
      LEAST(v_pk_cap, count(DISTINCT pk.id)::integer) AS pk_wins,
      max(COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at)) AS last_pk_at
    FROM famo_private.live_pk_sessions pk
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pk.result->'sides') = 'array' THEN pk.result->'sides' ELSE '[]'::jsonb END
    ) side_obj
    JOIN host_summary hs ON (side_obj->>'host_id') ~ '^[0-9a-fA-F-]{36}$' AND hs.host_id = (side_obj->>'host_id')::uuid
    WHERE pk.result IS NOT NULL
      AND pk.result->>'outcome' = 'result'
      AND pk.result->>'winner' IS NOT NULL
      AND side_obj->>'side' = pk.result->>'winner'
      AND COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at) >= v_cycle.starts_at
      AND COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at) < v_eval_at
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(pk.result->'sides') = 'array' THEN pk.result->'sides' ELSE '[]'::jsonb END
        ) all_side
        WHERE (all_side->>'host_id') ~ '^[0-9a-fA-F-]{36}$'
          AND NOT staff_fairness_lab.non_level_competitive_eligible(
            (all_side->>'host_id')::uuid,
            COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at)
          )
      )
      AND (
        pk.mode <> '1v1'
        OR (
          SELECT
            COALESCE(sum(pg.coins_spent) FILTER (WHERE pg.side = (pk.result->>'winner')), 0)
            > COALESCE(sum(pg.coins_spent) FILTER (WHERE pg.side <> (pk.result->>'winner')), 0)
          FROM staff_fairness_lab.pk_gifts pg
          WHERE pg.pk_id = pk.id
        )
      )
    GROUP BY (side_obj->>'host_id')::uuid
  ),
  gift_events AS MATERIALIZED (
    SELECT
      eb.host_id,
      bge.sender_id,
      GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0)::bigint AS coins_spent,
      bge.created_at
    FROM famo_private.broadcast_gift_events bge
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
    WHERE bge.sender_id <> eb.host_id
      AND GREATEST(COALESCE(sg.coins_spent, sg.cost, 0), COALESCE(gc.gems_awarded, sg.gems_awarded, 0), 0) > 0
      AND bge.created_at >= eb.win_start
      AND bge.created_at < eb.win_end
      AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, eb.host_id, bge.created_at)
  ),
  gift_host AS (
    SELECT
      ge.host_id,
      sum(ge.coins_spent)::bigint AS gift_coins,
      max(ge.created_at) AS last_gift_at
    FROM gift_events ge
    GROUP BY ge.host_id
  ),
  supporter_totals AS (
    SELECT
      ge.host_id,
      ge.sender_id,
      sum(ge.coins_spent)::bigint AS total_coins,
      max(ge.created_at) AS last_at
    FROM gift_events ge
    GROUP BY ge.host_id, ge.sender_id
  ),
  top_supporter AS (
    SELECT DISTINCT ON (st.host_id)
      st.host_id,
      st.sender_id AS top_supporter_id,
      st.total_coins AS top_supporter_coins
    FROM supporter_totals st
    ORDER BY st.host_id, st.total_coins DESC, st.last_at ASC, st.sender_id ASC
  ),
  combined AS (
    SELECT
      hs.host_id,
      hs.broadcast_minutes,
      hs.broadcasts_count,
      COALESCE(ph.unique_viewers, 0) AS unique_viewers,
      COALESCE(vh.verified_viewers, 0) AS verified_viewers,
      COALESCE(ch.chatters_count, 0) AS chatters_count,
      COALESCE(eh.emoji_reactors, 0) AS emoji_reactors,
      COALESCE(fh.new_followers, 0) AS new_followers,
      COALESCE(pkh.pk_wins, 0) AS pk_wins,
      (COALESCE(gh.gift_coins, 0) + COALESCE(gmh.global_msg_coins, 0))::bigint AS gift_coins,
      LEAST(v_gift_cap::bigint, floor((COALESCE(gh.gift_coins, 0) + COALESCE(gmh.global_msg_coins, 0))::numeric * v_gift_weight / 100.0)::bigint) AS gift_points,
      ts.top_supporter_id,
      COALESCE(ts.top_supporter_coins, 0)::bigint AS top_supporter_coins,
      lb.broadcast_id AS last_broadcast_id,
      lb.channel_id AS last_channel_id,
      lb.title AS last_broadcast_title,
      GREATEST(
        hs.last_bcast_at,
        COALESCE(ph.last_visit_at, hs.last_bcast_at),
        COALESCE(ch.last_chat_at, hs.last_bcast_at),
        COALESCE(eh.last_emoji_at, hs.last_bcast_at),
        COALESCE(th.last_tap_at, hs.last_bcast_at),
        COALESCE(gmh.last_global_at, hs.last_bcast_at),
        COALESCE(fh.last_follow_at, hs.last_bcast_at),
        COALESCE(pkh.last_pk_at, hs.last_bcast_at),
        COALESCE(gh.last_gift_at, hs.last_bcast_at)
      ) AS last_activity_at,
      (hs.broadcast_minutes >= v_min_minutes AND COALESCE(ph.unique_viewers, 0) >= v_min_viewers) AS is_qualified,
      (
        COALESCE(vh.verified_viewers, 0)::bigint * v_viewer_pts
        + COALESCE(ch.chatters_count, 0)::bigint * v_chatter_pts
        + COALESCE(eh.emoji_reactors, 0)::bigint * v_emoji_pts
        + COALESCE(th.tap_points, 0)::bigint
        + COALESCE(fh.new_followers, 0)::bigint * v_follower_pts
        + COALESCE(pkh.pk_wins, 0)::bigint * v_pk_pts
        + LEAST(v_gift_cap::bigint, floor((COALESCE(gh.gift_coins, 0) + COALESCE(gmh.global_msg_coins, 0))::numeric * v_gift_weight / 100.0)::bigint)
        + LEAST(hs.broadcast_minutes, 600)::bigint
      ) AS total_score
    FROM host_summary hs
    LEFT JOIN latest_broadcast lb ON lb.host_id = hs.host_id
    LEFT JOIN presence_host ph ON ph.host_id = hs.host_id
    LEFT JOIN verified_host vh ON vh.host_id = hs.host_id
    LEFT JOIN chat_host ch ON ch.host_id = hs.host_id
    LEFT JOIN emoji_host eh ON eh.host_id = hs.host_id
    LEFT JOIN taps_host th ON th.host_id = hs.host_id
    LEFT JOIN global_msg_host gmh ON gmh.host_id = hs.host_id
    LEFT JOIN follower_host fh ON fh.host_id = hs.host_id
    LEFT JOIN pk_host pkh ON pkh.host_id = hs.host_id
    LEFT JOIN gift_host gh ON gh.host_id = hs.host_id
    LEFT JOIN top_supporter ts ON ts.host_id = hs.host_id
  ),
  ranked AS (
    SELECT
      c.*,
      row_number() OVER (
        ORDER BY c.is_qualified DESC, c.total_score DESC, c.broadcast_minutes DESC, c.last_activity_at ASC, c.host_id ASC
      )::bigint AS rnk
    FROM combined c
    WHERE c.total_score > 0
  )
  SELECT
    rk.host_id,
    rk.total_score AS score,
    rk.rnk AS rank,
    rk.is_qualified,
    rk.broadcast_minutes,
    rk.broadcasts_count,
    rk.unique_viewers,
    rk.verified_viewers,
    rk.chatters_count,
    rk.emoji_reactors,
    rk.new_followers,
    rk.pk_wins,
    rk.gift_coins,
    rk.gift_points,
    v_min_minutes AS min_broadcast_minutes,
    v_min_viewers AS min_unique_viewers,
    rk.top_supporter_id,
    rk.top_supporter_coins,
    rk.last_broadcast_id,
    rk.last_channel_id,
    rk.last_broadcast_title,
    rk.last_activity_at,
    CASE
      WHEN rk.is_qualified THEN (
        SELECT t.id
        FROM famo_competitions.reward_tiers t
        WHERE t.competition_id = p_id
          AND t.mode = 'broadcaster'
          AND rk.rnk BETWEEN t.rank_from AND t.rank_to
        LIMIT 1
      )
      ELSE NULL
    END AS rule_id
  FROM ranked rk
  ORDER BY rk.rnk;
END
$function$;

-- Phase 10.24: Per-Game #1 Champions RPC (get_games_top_champions)
-- Returns strictly the #1 champion per game_key across all 6 arcade/room games
-- ('spin', 'race', 'ludo', 'trivia', 'slots', 'crack') over p_period ('24h', '7d', 'all').

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.get_games_top_champions(text);

CREATE OR REPLACE FUNCTION public.get_games_top_champions(
  p_period text DEFAULT '7d'::text
)
RETURNS TABLE (
  game_key text,
  rank integer,
  user_id uuid,
  profile_id bigint,
  name text,
  avatar_url text,
  wins_count bigint,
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
    -- Arcade Spin winners
    SELECT
      'spin'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_spin_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Room Spin winners
    SELECT
      'spin'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.room_spin_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Arcade Race winners
    SELECT
      'race'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_race_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Room Race winners
    SELECT
      'race'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.room_race_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Arcade Ludo solo winners
    SELECT
      'ludo'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_ludo_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND (NOT COALESCE(s.team_mode, false) OR s.winner_team IS NULL)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Arcade Ludo 2v2 team winners (credits every active winning teammate)
    SELECT
      'ludo'::text AS game_key,
      ap.user_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.arcade_ludo_players ap
    JOIN public.arcade_ludo_sessions s ON s.id = ap.session_id, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND COALESCE(s.team_mode, false) = true
      AND s.winner_team IS NOT NULL
      AND ap.refunded_at IS NULL
      AND ap.left_at IS NULL
      AND COALESCE(NULLIF(ap.team_key, ''), CASE WHEN ap.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = s.winner_team
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Room Ludo solo winners
    SELECT
      'ludo'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.room_ludo_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND (NOT COALESCE(s.team_mode, false) OR s.winner_team IS NULL)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Room Ludo 2v2 team winners (credits every active winning teammate)
    SELECT
      'ludo'::text AS game_key,
      lp.user_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.room_ludo_players lp
    JOIN public.room_ludo_sessions s ON s.id = lp.session_id, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND COALESCE(s.team_mode, false) = true
      AND s.winner_team IS NOT NULL
      AND lp.refunded_at IS NULL
      AND lp.left_at IS NULL
      AND COALESCE(NULLIF(lp.team_key, ''), CASE WHEN lp.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = s.winner_team
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Room Trivia winners
    SELECT
      'trivia'::text AS game_key,
      s.winner_id AS uid,
      COALESCE(s.finished_at, s.created_at) AS ev_at,
      1::bigint AS wins,
      COALESCE(s.winner_coins, 0)::bigint AS coins,
      (100 + GREATEST(0, COALESCE(s.winner_coins, 0) / 10))::bigint AS pts
    FROM public.room_trivia_sessions s, cutoff c
    WHERE s.status = 'finished'
      AND NOT COALESCE(s.is_staff_practice, false)
      AND s.winner_id IS NOT NULL
      AND COALESCE(s.finished_at, s.created_at) >= c.since_ts

    UNION ALL

    -- Lucky Slots winning spins
    SELECT
      'slots'::text AS game_key,
      ss.user_id AS uid,
      ss.created_at AS ev_at,
      1::bigint AS wins,
      ss.coins_won::bigint AS coins,
      (100 + GREATEST(0, ss.coins_won / 10))::bigint AS pts
    FROM public.slot_spins ss, cutoff c
    WHERE ss.coins_won > 0
      AND ss.user_id IS NOT NULL
      AND ss.created_at >= c.since_ts

    UNION ALL

    -- Crack! successful hammer attempts
    SELECT
      'crack'::text AS game_key,
      ca.user_id AS uid,
      ca.created_at AS ev_at,
      1::bigint AS wins,
      ca.win_amount::bigint AS coins,
      (100 + GREATEST(0, ca.win_amount / 10))::bigint AS pts
    FROM public.crack_attempts ca, cutoff c
    WHERE ca.success = true
      AND ca.win_amount > 0
      AND ca.user_id IS NOT NULL
      AND ca.created_at >= c.since_ts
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
      game_key,
      uid,
      SUM(wins)::bigint AS wins_count,
      SUM(coins)::bigint AS coins_won,
      SUM(pts)::bigint AS arcade_points
    FROM eligible
    GROUP BY game_key, uid
    HAVING SUM(pts) > 0
  ),
  ranked AS (
    SELECT
      a.game_key,
      (ROW_NUMBER() OVER (
        PARTITION BY a.game_key
        ORDER BY a.arcade_points DESC, a.coins_won DESC, a.wins_count DESC, a.uid
      ))::integer AS rnk,
      a.uid,
      a.wins_count,
      a.coins_won,
      a.arcade_points
    FROM agg a
  )
  SELECT
    r.game_key,
    r.rnk AS rank,
    r.uid AS user_id,
    pr.profile_id,
    COALESCE(pr.name, 'Player') AS name,
    pr.avatar_url,
    r.wins_count,
    r.coins_won,
    r.arcade_points
  FROM ranked r
  JOIN public.profiles pr ON pr.id = r.uid
  WHERE r.rnk = 1
  ORDER BY CASE r.game_key
    WHEN 'spin' THEN 1
    WHEN 'race' THEN 2
    WHEN 'ludo' THEN 3
    WHEN 'trivia' THEN 4
    WHEN 'slots' THEN 5
    WHEN 'crack' THEN 6
    ELSE 99
  END;
$function$;

REVOKE ALL ON FUNCTION public.get_games_top_champions(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_games_top_champions(text) TO anon, authenticated;

DO $policy$
BEGIN
  IF to_regprocedure('famo_competitions.require_staff_policy()') IS NOT NULL THEN
    PERFORM famo_competitions.require_staff_policy();
  END IF;
END $policy$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Fix competition_public_read timeouts, FOR SHARE row-lock contention, and redundant ranking scans.
-- Zero changes to competition rules, thresholds, prizes, schedules, scoring, tiebreakers, or security/visibility policies.

BEGIN;

-- =====================================================================
-- 1. Snapshot rank indexes for O(1) #1 leader & closed-cycle lookups
-- =====================================================================
CREATE INDEX IF NOT EXISTS idx_creator_cycle_snapshots_comp_rank
  ON famo_competitions.creator_cycle_snapshots (competition_id, rank);

CREATE INDEX IF NOT EXISTS idx_broadcaster_cycle_snapshots_comp_rank
  ON famo_competitions.broadcaster_cycle_snapshots (competition_id, rank);

CREATE INDEX IF NOT EXISTS idx_room_cycle_snapshots_comp_rank
  ON famo_competitions.room_cycle_snapshots (competition_id, rank);

-- =====================================================================
-- 2. Lock-free viewer verification for read-only public competition RPCs
--    Enforces identical JWT/session/ban/block/refresh checks without FOR SHARE locks.
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.require_viewer_readonly()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  sid uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR actor IS NULL
     OR claims->>'session_id' IS NULL
     OR claims->>'exp' IS NULL
     OR to_timestamp((claims->>'exp')::double precision) <= clock_timestamp() THEN
    RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
  END IF;

  sid := (claims->>'session_id')::uuid;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    JOIN auth.users a ON a.id = s.user_id
    JOIN public.profiles p ON p.id = a.id
    WHERE s.id = sid
      AND s.user_id = actor
      AND (s.not_after IS NULL OR s.not_after > clock_timestamp())
      AND a.deleted_at IS NULL
      AND (a.banned_until IS NULL OR a.banned_until <= clock_timestamp())
      AND NOT coalesce(p.is_blocked, false)
      AND EXISTS (SELECT 1 FROM auth.refresh_tokens r WHERE r.session_id = s.id AND NOT r.revoked)
      AND NOT EXISTS (
        SELECT 1
        FROM public.user_bans b
        WHERE b.user_id = actor
          AND b.is_active
          AND (b.banned_until IS NULL OR b.banned_until > clock_timestamp())
      )
  ) THEN
    RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
  END IF;

  RETURN actor;
END
$function$;

REVOKE ALL ON FUNCTION famo_competitions.require_viewer_readonly() FROM PUBLIC, anon, authenticated, service_role;

-- =====================================================================
-- 3. Materialize CTEs & eliminate 7x correlated subqueries in creator_activity_ranking
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.creator_activity_ranking(p_id uuid)
 RETURNS TABLE(creator_id uuid, score bigint, rank bigint, is_qualified boolean, videos_count integer, unique_engagers integer, completed_views integer, unique_views integer, likes_count integer, comments_count integer, saves_count integer, shares_count integer, gift_coins bigint, gift_points bigint, min_videos_count integer, min_unique_engagers integer, top_video_id bigint, top_video_thumb text, top_video_caption text, top_video_views integer, top_supporter_id uuid, top_supporter_coins bigint, last_activity_at timestamp with time zone, rule_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_videos integer := 1;
  v_min_engagers integer := 5;
  v_comp_view_pts integer := 4;
  v_view_pts integer := 1;
  v_like_pts integer := 3;
  v_comment_pts integer := 8;
  v_save_pts integer := 12;
  v_share_pts integer := 15;
  v_gift_weight integer := 20;
  v_gift_cap integer := 500;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type NOT IN ('video_creator_daily', 'video_creator_weekly', 'video_creator_monthly', 'video_creator_yearly') THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'creator_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_videos := GREATEST(1, COALESCE((v_rules->>'min_videos_count')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 1
      WHEN 'video_creator_weekly' THEN 2
      WHEN 'video_creator_monthly' THEN 4
      ELSE 12
    END));
  v_min_engagers := GREATEST(1, COALESCE((v_rules->>'min_unique_engagers')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 5
      WHEN 'video_creator_weekly' THEN 15
      WHEN 'video_creator_monthly' THEN 40
      ELSE 120
    END));
  v_comp_view_pts := GREATEST(0, COALESCE((v_rules->>'completed_view_points')::integer, 4));
  v_view_pts := GREATEST(0, COALESCE((v_rules->>'view_points')::integer, 1));
  v_like_pts := GREATEST(0, COALESCE((v_rules->>'like_points')::integer, 3));
  v_comment_pts := GREATEST(0, COALESCE((v_rules->>'comment_points')::integer, 8));
  v_save_pts := GREATEST(0, COALESCE((v_rules->>'save_points')::integer, 12));
  v_share_pts := GREATEST(0, COALESCE((v_rules->>'share_points')::integer, 15));
  v_gift_weight := LEAST(200, GREATEST(0, COALESCE((v_rules->>'gift_coin_weight_pct')::integer, 20)));
  v_gift_cap := GREATEST(0, COALESCE((v_rules->>'gift_points_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 500
      WHEN 'video_creator_weekly' THEN 2000
      WHEN 'video_creator_monthly' THEN 6000
      ELSE 20000
    END));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_videos AS MATERIALIZED (
    SELECT
      p.id AS post_id,
      p.user_id AS creator_id,
      p.thumbnail_url,
      p.caption,
      COALESCE(p.view_count, 0) AS total_views,
      p.created_at
    FROM public.posts p
    WHERE p.type = 'video'
      AND p.is_public = true
      AND p.is_active = true
      AND COALESCE(p.content_kind, 'moment') <> 'story'
      AND p.repost_of IS NULL
      AND COALESCE(p.moderation_status, 'approved') NOT IN ('removed', 'rejected', 'hidden')
      AND p.hidden_reason IS NULL
      AND p.created_at < v_eval_at
      AND (p.expires_at IS NULL OR p.expires_at > v_cycle.starts_at)
      AND staff_fairness_lab.non_level_competitive_eligible(p.user_id, v_eval_at)
  ),
  published_in_window AS (
    SELECT
      ev.creator_id,
      count(*)::integer AS videos_count,
      max(ev.created_at) AS last_pub_at
    FROM eligible_videos ev
    WHERE ev.created_at >= v_cycle.starts_at
      AND ev.created_at < v_eval_at
    GROUP BY ev.creator_id
  ),
  view_events AS MATERIALIZED (
    SELECT DISTINCT ON (pv.post_id, pv.user_id)
      pv.post_id,
      ev.creator_id,
      pv.user_id AS engager_id,
      (pv.completed = true OR COALESCE(pv.completion_ratio, 0) >= 0.60) AS is_completed,
      COALESCE(pv.last_viewed_at, pv.created_at) AS evt_at
    FROM public.post_views pv
    JOIN eligible_videos ev ON ev.post_id = pv.post_id
    WHERE pv.user_id IS NOT NULL
      AND pv.user_id <> ev.creator_id
      AND COALESCE(pv.last_viewed_at, pv.created_at) >= v_cycle.starts_at
      AND COALESCE(pv.last_viewed_at, pv.created_at) < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pv.user_id, COALESCE(pv.last_viewed_at, pv.created_at))
    ORDER BY pv.post_id, pv.user_id, (pv.completed = true OR COALESCE(pv.completion_ratio, 0) >= 0.60) DESC, COALESCE(pv.last_viewed_at, pv.created_at) DESC
  ),
  like_events AS MATERIALIZED (
    SELECT DISTINCT
      pl.post_id,
      ev.creator_id,
      pl.user_id AS engager_id,
      pl.created_at AS evt_at
    FROM public.post_likes pl
    JOIN eligible_videos ev ON ev.post_id = pl.post_id
    WHERE pl.user_id <> ev.creator_id
      AND pl.created_at >= v_cycle.starts_at
      AND pl.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pl.user_id, pl.created_at)
  ),
  comment_events AS MATERIALIZED (
    SELECT DISTINCT ON (pc.post_id, pc.user_id)
      pc.post_id,
      ev.creator_id,
      pc.user_id AS engager_id,
      pc.created_at AS evt_at
    FROM public.post_comments pc
    JOIN eligible_videos ev ON ev.post_id = pc.post_id
    WHERE COALESCE(pc.is_active, true) = true
      AND pc.user_id <> ev.creator_id
      AND pc.created_at >= v_cycle.starts_at
      AND pc.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pc.user_id, pc.created_at)
    ORDER BY pc.post_id, pc.user_id, pc.created_at DESC
  ),
  save_events AS MATERIALIZED (
    SELECT DISTINCT
      ps.post_id,
      ev.creator_id,
      ps.user_id AS engager_id,
      ps.created_at AS evt_at
    FROM public.post_saves ps
    JOIN eligible_videos ev ON ev.post_id = ps.post_id
    WHERE ps.user_id <> ev.creator_id
      AND ps.created_at >= v_cycle.starts_at
      AND ps.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(ps.user_id, ps.created_at)
  ),
  share_events AS MATERIALIZED (
    SELECT DISTINCT ON (sh.post_id, sh.user_id)
      sh.post_id,
      ev.creator_id,
      sh.user_id AS engager_id,
      sh.created_at AS evt_at
    FROM public.post_shares sh
    JOIN eligible_videos ev ON ev.post_id = sh.post_id
    WHERE sh.user_id <> ev.creator_id
      AND sh.created_at >= v_cycle.starts_at
      AND sh.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(sh.user_id, sh.created_at)
    ORDER BY sh.post_id, sh.user_id, sh.created_at ASC
  ),
  gift_events AS MATERIALIZED (
    SELECT
      pg.post_id,
      ev.creator_id,
      pg.sender_id,
      COALESCE(pg.coins_spent, 0)::bigint AS coins_spent,
      pg.created_at AS evt_at
    FROM public.post_gifts pg
    JOIN eligible_videos ev ON ev.post_id = pg.post_id
    WHERE pg.sender_id <> ev.creator_id
      AND COALESCE(pg.coins_spent, 0) > 0
      AND pg.created_at >= v_cycle.starts_at
      AND pg.created_at < v_eval_at
      AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, ev.creator_id, pg.created_at)
  ),
  view_by_post AS (
    SELECT
      ve.post_id,
      count(*) FILTER (WHERE ve.is_completed) AS completed_cnt,
      count(*) FILTER (WHERE NOT ve.is_completed) AS basic_cnt
    FROM view_events ve
    GROUP BY ve.post_id
  ),
  like_by_post AS (
    SELECT le.post_id, count(*) AS cnt FROM like_events le GROUP BY le.post_id
  ),
  comment_by_post AS (
    SELECT ce.post_id, count(*) AS cnt FROM comment_events ce GROUP BY ce.post_id
  ),
  save_by_post AS (
    SELECT se.post_id, count(*) AS cnt FROM save_events se GROUP BY se.post_id
  ),
  share_by_post AS (
    SELECT she.post_id, count(*) AS cnt FROM share_events she GROUP BY she.post_id
  ),
  gift_by_post AS (
    SELECT ge.post_id, sum(ge.coins_spent)::bigint AS coins FROM gift_events ge GROUP BY ge.post_id
  ),
  video_scores AS (
    SELECT
      ev.post_id,
      ev.creator_id,
      (
        COALESCE(vbp.completed_cnt, 0) * v_comp_view_pts
        + COALESCE(vbp.basic_cnt, 0) * v_view_pts
        + COALESCE(lbp.cnt, 0) * v_like_pts
        + COALESCE(cbp.cnt, 0) * v_comment_pts
        + COALESCE(sbp.cnt, 0) * v_save_pts
        + COALESCE(shbp.cnt, 0) * v_share_pts
        + floor(COALESCE(gbp.coins, 0)::numeric * v_gift_weight / 100.0)::bigint
      )::bigint AS vid_score,
      ev.thumbnail_url,
      ev.caption,
      ev.total_views,
      ev.created_at
    FROM eligible_videos ev
    LEFT JOIN view_by_post vbp ON vbp.post_id = ev.post_id
    LEFT JOIN like_by_post lbp ON lbp.post_id = ev.post_id
    LEFT JOIN comment_by_post cbp ON cbp.post_id = ev.post_id
    LEFT JOIN save_by_post sbp ON sbp.post_id = ev.post_id
    LEFT JOIN share_by_post shbp ON shbp.post_id = ev.post_id
    LEFT JOIN gift_by_post gbp ON gbp.post_id = ev.post_id
  ),
  top_video_per_creator AS (
    SELECT DISTINCT ON (vs.creator_id)
      vs.creator_id,
      vs.post_id AS top_video_id,
      vs.thumbnail_url AS top_video_thumb,
      left(COALESCE(vs.caption, ''), 120) AS top_video_caption,
      vs.total_views AS top_video_views
    FROM video_scores vs
    WHERE vs.vid_score > 0 OR vs.created_at >= v_cycle.starts_at
    ORDER BY vs.creator_id, vs.vid_score DESC, vs.total_views DESC, vs.created_at DESC, vs.post_id DESC
  ),
  view_creator AS (
    SELECT
      ve.creator_id,
      count(*) FILTER (WHERE ve.is_completed)::integer AS completed_views,
      count(*) FILTER (WHERE NOT ve.is_completed)::integer AS basic_views,
      count(*)::integer AS unique_views,
      max(ve.evt_at) AS last_view_at
    FROM view_events ve
    GROUP BY ve.creator_id
  ),
  like_creator AS (
    SELECT creator_id, count(*)::integer AS likes_count, max(evt_at) AS last_like_at
    FROM like_events GROUP BY creator_id
  ),
  comment_creator AS (
    SELECT creator_id, count(*)::integer AS comments_count, max(evt_at) AS last_comment_at
    FROM comment_events GROUP BY creator_id
  ),
  save_creator AS (
    SELECT creator_id, count(*)::integer AS saves_count, max(evt_at) AS last_save_at
    FROM save_events GROUP BY creator_id
  ),
  share_creator AS (
    SELECT creator_id, count(*)::integer AS shares_count, max(evt_at) AS last_share_at
    FROM share_events GROUP BY creator_id
  ),
  gift_creator AS (
    SELECT creator_id, sum(coins_spent)::bigint AS gift_coins, max(evt_at) AS last_gift_at
    FROM gift_events GROUP BY creator_id
  ),
  supporter_totals AS (
    SELECT creator_id, sender_id, sum(coins_spent)::bigint AS total_coins, max(evt_at) AS last_at
    FROM gift_events GROUP BY creator_id, sender_id
  ),
  top_supporter AS (
    SELECT DISTINCT ON (st.creator_id)
      st.creator_id,
      st.sender_id AS top_supporter_id,
      st.total_coins AS top_supporter_coins
    FROM supporter_totals st
    ORDER BY st.creator_id, st.total_coins DESC, st.last_at ASC, st.sender_id ASC
  ),
  engagers_creator AS (
    SELECT u.creator_id, count(DISTINCT u.engager_id)::integer AS unique_engagers
    FROM (
      SELECT creator_id, engager_id FROM view_events
      UNION ALL SELECT creator_id, engager_id FROM like_events
      UNION ALL SELECT creator_id, engager_id FROM comment_events
      UNION ALL SELECT creator_id, engager_id FROM save_events
      UNION ALL SELECT creator_id, engager_id FROM share_events
      UNION ALL SELECT creator_id, sender_id AS engager_id FROM gift_events
    ) u
    GROUP BY u.creator_id
  ),
  all_creators AS (
    SELECT DISTINCT creator_id FROM (
      SELECT creator_id FROM published_in_window
      UNION ALL SELECT creator_id FROM view_creator
      UNION ALL SELECT creator_id FROM like_creator
      UNION ALL SELECT creator_id FROM comment_creator
      UNION ALL SELECT creator_id FROM save_creator
      UNION ALL SELECT creator_id FROM share_creator
      UNION ALL SELECT creator_id FROM gift_creator
    ) s
  ),
  combined AS (
    SELECT
      ac.creator_id,
      COALESCE(pw.videos_count, 0) AS videos_count,
      COALESCE(ec.unique_engagers, 0) AS unique_engagers,
      COALESCE(vc.completed_views, 0) AS completed_views,
      COALESCE(vc.unique_views, 0) AS unique_views,
      COALESCE(vc.basic_views, 0) AS basic_views,
      COALESCE(lc.likes_count, 0) AS likes_count,
      COALESCE(cc.comments_count, 0) AS comments_count,
      COALESCE(svc.saves_count, 0) AS saves_count,
      COALESCE(shc.shares_count, 0) AS shares_count,
      COALESCE(gc.gift_coins, 0)::bigint AS gift_coins,
      LEAST(v_gift_cap::bigint, floor(COALESCE(gc.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint) AS gift_points,
      tvc.top_video_id,
      tvc.top_video_thumb,
      tvc.top_video_caption,
      COALESCE(tvc.top_video_views, 0) AS top_video_views,
      ts.top_supporter_id,
      COALESCE(ts.top_supporter_coins, 0)::bigint AS top_supporter_coins,
      GREATEST(
        COALESCE(pw.last_pub_at, v_cycle.starts_at),
        COALESCE(vc.last_view_at, v_cycle.starts_at),
        COALESCE(lc.last_like_at, v_cycle.starts_at),
        COALESCE(cc.last_comment_at, v_cycle.starts_at),
        COALESCE(svc.last_save_at, v_cycle.starts_at),
        COALESCE(shc.last_share_at, v_cycle.starts_at),
        COALESCE(gc.last_gift_at, v_cycle.starts_at)
      ) AS last_activity_at,
      (COALESCE(pw.videos_count, 0) >= v_min_videos AND COALESCE(ec.unique_engagers, 0) >= v_min_engagers) AS is_qualified,
      (
        COALESCE(vc.completed_views, 0)::bigint * v_comp_view_pts
        + COALESCE(vc.basic_views, 0)::bigint * v_view_pts
        + COALESCE(lc.likes_count, 0)::bigint * v_like_pts
        + COALESCE(cc.comments_count, 0)::bigint * v_comment_pts
        + COALESCE(svc.saves_count, 0)::bigint * v_save_pts
        + COALESCE(shc.shares_count, 0)::bigint * v_share_pts
        + LEAST(v_gift_cap::bigint, floor(COALESCE(gc.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint)
        + LEAST(COALESCE(pw.videos_count, 0), 25)::bigint * 2
      ) AS total_score
    FROM all_creators ac
    LEFT JOIN published_in_window pw ON pw.creator_id = ac.creator_id
    LEFT JOIN engagers_creator ec ON ec.creator_id = ac.creator_id
    LEFT JOIN view_creator vc ON vc.creator_id = ac.creator_id
    LEFT JOIN like_creator lc ON lc.creator_id = ac.creator_id
    LEFT JOIN comment_creator cc ON cc.creator_id = ac.creator_id
    LEFT JOIN save_creator svc ON svc.creator_id = ac.creator_id
    LEFT JOIN share_creator shc ON shc.creator_id = ac.creator_id
    LEFT JOIN gift_creator gc ON gc.creator_id = ac.creator_id
    LEFT JOIN top_video_per_creator tvc ON tvc.creator_id = ac.creator_id
    LEFT JOIN top_supporter ts ON ts.creator_id = ac.creator_id
  ),
  ranked AS (
    SELECT
      c.*,
      row_number() OVER (
        ORDER BY c.is_qualified DESC, c.total_score DESC, c.completed_views DESC, c.last_activity_at ASC, c.creator_id ASC
      )::bigint AS rnk
    FROM combined c
    WHERE c.total_score > 0
  )
  SELECT
    rk.creator_id,
    rk.total_score AS score,
    rk.rnk AS rank,
    rk.is_qualified,
    rk.videos_count,
    rk.unique_engagers,
    rk.completed_views,
    rk.unique_views,
    rk.likes_count,
    rk.comments_count,
    rk.saves_count,
    rk.shares_count,
    rk.gift_coins,
    rk.gift_points,
    v_min_videos AS min_videos_count,
    v_min_engagers AS min_unique_engagers,
    rk.top_video_id,
    rk.top_video_thumb,
    rk.top_video_caption,
    rk.top_video_views,
    rk.top_supporter_id,
    rk.top_supporter_coins,
    rk.last_activity_at,
    CASE
      WHEN rk.is_qualified THEN (
        SELECT t.id
        FROM famo_competitions.reward_tiers t
        WHERE t.competition_id = p_id
          AND t.mode = 'creator'
          AND rk.rnk BETWEEN t.rank_from AND t.rank_to
        LIMIT 1
      )
      ELSE NULL
    END AS rule_id
  FROM ranked rk
  ORDER BY rk.rnk;
END;
$function$;

-- =====================================================================
-- 4. Materialize multi-use CTEs in broadcaster_activity_ranking
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.broadcaster_activity_ranking(p_id uuid)
 RETURNS TABLE(host_id uuid, score bigint, rank bigint, is_qualified boolean, broadcast_minutes integer, broadcasts_count integer, unique_viewers integer, verified_viewers integer, chatters_count integer, emoji_reactors integer, new_followers integer, pk_wins integer, gift_coins bigint, gift_points bigint, min_broadcast_minutes integer, min_unique_viewers integer, top_supporter_id uuid, top_supporter_coins bigint, last_broadcast_id uuid, last_channel_id uuid, last_broadcast_title text, last_activity_at timestamp with time zone, rule_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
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
    GROUP BY (side_obj->>'host_id')::uuid
  ),
  gift_events AS MATERIALIZED (
    SELECT
      eb.host_id,
      bge.sender_id,
      COALESCE(sg.coins_spent, 0)::bigint AS coins_spent,
      bge.created_at
    FROM famo_private.broadcast_gift_events bge
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    WHERE bge.sender_id <> eb.host_id
      AND COALESCE(sg.coins_spent, 0) > 0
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
      COALESCE(gh.gift_coins, 0)::bigint AS gift_coins,
      LEAST(v_gift_cap::bigint, floor(COALESCE(gh.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint) AS gift_points,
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
        COALESCE(fh.last_follow_at, hs.last_bcast_at),
        COALESCE(pkh.last_pk_at, hs.last_bcast_at),
        COALESCE(gh.last_gift_at, hs.last_bcast_at)
      ) AS last_activity_at,
      (hs.broadcast_minutes >= v_min_minutes AND COALESCE(ph.unique_viewers, 0) >= v_min_viewers) AS is_qualified,
      (
        COALESCE(vh.verified_viewers, 0)::bigint * v_viewer_pts
        + COALESCE(ch.chatters_count, 0)::bigint * v_chatter_pts
        + COALESCE(eh.emoji_reactors, 0)::bigint * v_emoji_pts
        + COALESCE(fh.new_followers, 0)::bigint * v_follower_pts
        + COALESCE(pkh.pk_wins, 0)::bigint * v_pk_pts
        + LEAST(v_gift_cap::bigint, floor(COALESCE(gh.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint)
        + LEAST(hs.broadcast_minutes, 600)::bigint
      ) AS total_score
    FROM host_summary hs
    LEFT JOIN latest_broadcast lb ON lb.host_id = hs.host_id
    LEFT JOIN presence_host ph ON ph.host_id = hs.host_id
    LEFT JOIN verified_host vh ON vh.host_id = hs.host_id
    LEFT JOIN chat_host ch ON ch.host_id = hs.host_id
    LEFT JOIN emoji_host eh ON eh.host_id = hs.host_id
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

-- =====================================================================
-- 5. Deduplicate per-row visibility checks in accepted_leaderboard
--    (keeps exact keys when called directly; optional _participants_count helper for RPC reuse)
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.accepted_leaderboard(p_id uuid, p_mode text, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  s famo_competitions.series;
  closed timestamptz;
  v_granted boolean := false;
  v_effective_state text;
  answer jsonb;
BEGIN
  IF p_mode NOT IN ('sender', 'receiver', 'room', 'broadcaster', 'creator') OR p_mode IS NULL THEN
    RAISE EXCEPTION 'competition_mode_invalid';
  END IF;

  SELECT * INTO STRICT c FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = c.series_id;
  SELECT closed_at INTO STRICT closed FROM famo_competitions.acceptance_windows WHERE competition_id = p_id;

  v_effective_state := CASE
    WHEN c.state = 'active' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
    WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() AND c.ends_at > statement_timestamp() THEN 'active'
    WHEN c.state = 'scheduled' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
    ELSE c.state
  END;

  v_granted := (
    c.state IN ('settled', 'archived')
    AND c.cancellation_reason IS NULL
    AND closed IS NOT NULL
    AND (
      EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c.id)
      OR EXISTS (SELECT 1 FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
    )
  );

  IF s.competition_type = 'daily_voice_rooms' AND p_mode = 'room' THEN
    WITH room_rows AS MATERIALIZED (
      SELECT
        r.room_id, r.owner_user_id, r.score, r.rank, r.is_qualified,
        r.qualified_speakers, r.min_qualified_speakers,
        r.gift_coins, r.visitors_count, r.speakers_count, r.chatters_count,
        r.mvp_user_id, r.mvp_coins,
        r.room_title, r.room_avatar_url, r.public_room_id, r.room_level,
        r.last_activity_at, r.rule_id
      FROM famo_competitions.room_activity_ranking(p_id) r
      WHERE closed IS NULL
      UNION ALL
      SELECT
        rs.room_id, rs.owner_user_id, rs.score, rs.rank, rs.is_qualified,
        rs.qualified_speakers, rs.min_qualified_speakers,
        rs.gift_coins, rs.visitors_count, rs.speakers_count, rs.chatters_count,
        rs.mvp_user_id, rs.mvp_coins,
        rs.room_title, rs.room_avatar_url, rs.public_room_id, rs.room_level,
        rs.last_activity_at, rs.rule_id
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = p_id AND closed IS NOT NULL
    ),
    enriched AS (
      SELECT
        rr.owner_user_id::text AS user_id,
        rr.room_id::text AS room_id,
        rr.owner_user_id::text AS owner_user_id,
        rr.rank::text AS rank,
        rr.score::text AS score,
        rr.rule_id,
        rr.last_activity_at AS last_accepted_at,
        rr.is_qualified,
        rr.qualified_speakers,
        rr.min_qualified_speakers,
        rr.gift_coins,
        rr.visitors_count,
        rr.speakers_count,
        rr.chatters_count,
        (rr.is_qualified OR (rr.visitors_count + rr.speakers_count + rr.chatters_count) >= 5) AS is_on_fire,
        rr.room_title,
        rr.room_avatar_url,
        rr.public_room_id,
        rr.room_level,
        (
          SELECT count(DISTINCT lp.user_id)::integer
          FROM public.live_room_participants lp
          WHERE lp.room_id = rr.room_id
            AND lp.left_at IS NULL
            AND NOT coalesce(lp.is_banned, false)
            AND (lp.last_seen_at IS NULL OR lp.last_seen_at > statement_timestamp() - interval '120 seconds')
        ) AS active_viewers,
        CASE WHEN vis.owner_visible THEN op.name ELSE NULL END AS owner_name,
        CASE WHEN vis.owner_visible THEN op.avatar_url ELSE NULL END AS owner_avatar_url,
        CASE WHEN vis.owner_visible THEN '/user/' || rr.owner_user_id::text ELSE NULL END AS owner_profile_path,
        NOT vis.owner_visible AS owner_profile_hidden,
        CASE
          WHEN rr.mvp_user_id IS NOT NULL
               AND famo_competitions.is_public_winner_visible(rr.mvp_user_id, p_viewer)
               AND NOT famo_identity.has_active_alias(rr.mvp_user_id)
            THEN mp.name
          ELSE NULL
        END AS mvp_name,
        rr.mvp_coins
      FROM room_rows rr
      LEFT JOIN public.profiles op ON op.id = rr.owner_user_id
      LEFT JOIN public.profiles mp ON mp.id = rr.mvp_user_id
      CROSS JOIN LATERAL (
        SELECT (
          famo_competitions.is_public_winner_visible(rr.owner_user_id, p_viewer)
          AND NOT famo_identity.has_active_alias(rr.owner_user_id)
        ) AS owner_visible
      ) vis
    )
    SELECT jsonb_build_object(
      'contract_version', 'gift_acceptance_v1',
      'server_time', statement_timestamp(),
      'state', v_effective_state,
      'mode', 'room',
      'final', closed IS NOT NULL,
      'rewards_granted', v_granted,
      'closed_at', closed,
      'leaderboard_display_limit', c.leaderboard_display_limit,
      'winning_positions', coalesce((SELECT sum(rank_to - rank_from + 1) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'room'), 0),
      'last_winning_rank', coalesce((SELECT max(rank_to) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'room'), 0),
      'rows', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY (e.rank)::bigint) FROM enriched e WHERE (e.rank)::bigint <= c.leaderboard_display_limit), '[]'::jsonb),
      'my_entry', (SELECT to_jsonb(e) FROM enriched e WHERE e.owner_user_id = p_viewer::text LIMIT 1),
      'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = 'room'), '[]'::jsonb),
      '_participants_count', (SELECT count(*)::integer FROM room_rows)
    ) INTO answer;

    RETURN answer;
  END IF;

  IF s.competition_type LIKE 'broadcaster_%' AND p_mode = 'broadcaster' THEN
    WITH bcast_rows AS MATERIALIZED (
      SELECT
        r.host_id, r.score, r.rank, r.is_qualified,
        r.broadcast_minutes, r.broadcasts_count, r.unique_viewers, r.verified_viewers,
        r.chatters_count, r.emoji_reactors, r.new_followers, r.pk_wins,
        r.gift_coins, r.gift_points, r.min_broadcast_minutes, r.min_unique_viewers,
        r.top_supporter_id, r.top_supporter_coins,
        r.last_broadcast_id, r.last_channel_id, r.last_broadcast_title,
        r.last_activity_at, r.rule_id
      FROM famo_competitions.broadcaster_activity_ranking(p_id) r
      WHERE closed IS NULL
      UNION ALL
      SELECT
        bs.host_id, bs.score, bs.rank, bs.is_qualified,
        bs.broadcast_minutes, bs.broadcasts_count, bs.unique_viewers, bs.verified_viewers,
        bs.chatters_count, bs.emoji_reactors, bs.new_followers, bs.pk_wins,
        bs.gift_coins, bs.gift_points, bs.min_broadcast_minutes, bs.min_unique_viewers,
        bs.top_supporter_id, bs.top_supporter_coins,
        bs.last_broadcast_id, bs.last_channel_id, bs.last_broadcast_title,
        bs.last_activity_at, bs.rule_id
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = p_id AND closed IS NOT NULL
    ),
    live_now AS (
      SELECT DISTINCT ON (lb.host_id)
        lb.host_id,
        lb.id AS live_broadcast_id,
        lb.channel_id AS live_channel_id,
        lb.viewer_count AS live_viewers
      FROM famo_private.broadcasts lb
      WHERE lb.visibility = 'public'
        AND NOT COALESCE(lb.qa_test, false)
        AND lb.ended_at IS NULL
        AND lb.state <> 'ended'
        AND COALESCE(lb.observed_at, lb.started_at) > statement_timestamp() - interval '3 minutes'
      ORDER BY lb.host_id, lb.started_at DESC
    ),
    enriched AS (
      SELECT
        br.host_id::text AS user_id,
        br.rank::text AS rank,
        br.score::text AS score,
        br.rule_id,
        br.last_activity_at AS last_accepted_at,
        br.is_qualified,
        br.broadcast_minutes,
        br.broadcasts_count,
        br.unique_viewers,
        br.verified_viewers,
        br.chatters_count,
        br.emoji_reactors,
        br.new_followers,
        br.pk_wins,
        br.gift_coins,
        br.gift_points,
        br.min_broadcast_minutes,
        br.min_unique_viewers,
        br.last_broadcast_id::text AS last_broadcast_id,
        br.last_channel_id::text AS last_channel_id,
        br.last_broadcast_title,
        (ln.live_broadcast_id IS NOT NULL) AS is_live_now,
        ln.live_broadcast_id::text AS live_broadcast_id,
        ln.live_channel_id::text AS live_channel_id,
        COALESCE(ln.live_viewers, 0) AS live_viewers,
        COALESCE(h.honor_stars, 0) AS honor_stars,
        COALESCE(h.current_tier, 0) AS honor_tier,
        COALESCE(h.selected_title_tier, h.current_tier, 0) AS equipped_tier,
        GREATEST(COALESCE(h.current_daily_streak, 0), COALESCE(h.current_weekly_streak, 0)) AS win_streak,
        COALESCE(h.eternal_legend, false) AS eternal_legend,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_horizon ELSE NULL END AS active_badge_horizon,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_rank ELSE NULL END AS active_badge_rank,
        CASE WHEN vis.is_visible THEN p.name ELSE NULL END AS display_name,
        CASE WHEN vis.is_visible THEN p.avatar_url ELSE NULL END AS avatar_url,
        CASE WHEN vis.is_visible THEN p.profile_id ELSE NULL END AS profile_id,
        NOT vis.is_visible AS profile_hidden,
        CASE
          WHEN br.top_supporter_id IS NOT NULL
               AND famo_competitions.is_public_winner_visible(br.top_supporter_id, p_viewer)
               AND NOT famo_identity.has_active_alias(br.top_supporter_id)
            THEN sp.name
          ELSE NULL
        END AS mvp_name,
        br.top_supporter_coins AS mvp_coins
      FROM bcast_rows br
      LEFT JOIN public.profiles p ON p.id = br.host_id
      LEFT JOIN public.profiles sp ON sp.id = br.top_supporter_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = br.host_id AND h.track = 'broadcaster'
      LEFT JOIN live_now ln ON ln.host_id = br.host_id
      CROSS JOIN LATERAL (
        SELECT (
          famo_competitions.is_public_winner_visible(br.host_id, p_viewer)
          AND NOT famo_identity.has_active_alias(br.host_id)
        ) AS is_visible
      ) vis
    )
    SELECT jsonb_build_object(
      'contract_version', 'gift_acceptance_v1',
      'server_time', statement_timestamp(),
      'state', v_effective_state,
      'mode', 'broadcaster',
      'final', closed IS NOT NULL,
      'rewards_granted', v_granted,
      'closed_at', closed,
      'leaderboard_display_limit', c.leaderboard_display_limit,
      'winning_positions', coalesce((SELECT sum(rank_to - rank_from + 1) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'broadcaster'), 0),
      'last_winning_rank', coalesce((SELECT max(rank_to) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'broadcaster'), 0),
      'rows', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY (e.rank)::bigint) FROM enriched e WHERE (e.rank)::bigint <= c.leaderboard_display_limit), '[]'::jsonb),
      'my_entry', (SELECT to_jsonb(e) FROM enriched e WHERE e.user_id = p_viewer::text LIMIT 1),
      'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = 'broadcaster'), '[]'::jsonb)
    ) INTO answer;

    RETURN answer;
  END IF;

  IF s.competition_type LIKE 'video_creator_%' AND p_mode = 'creator' THEN
    WITH creator_rows AS MATERIALIZED (
      SELECT
        r.creator_id, r.score, r.rank, r.is_qualified,
        r.videos_count, r.unique_engagers, r.completed_views, r.unique_views,
        r.likes_count, r.comments_count, r.saves_count, r.shares_count,
        r.gift_coins, r.gift_points, r.min_videos_count, r.min_unique_engagers,
        r.top_video_id, r.top_video_thumb, r.top_video_caption, r.top_video_views,
        r.top_supporter_id, r.top_supporter_coins, r.last_activity_at, r.rule_id
      FROM famo_competitions.creator_activity_ranking(p_id) r
      WHERE closed IS NULL
      UNION ALL
      SELECT
        cs.creator_id, cs.score, cs.rank, cs.is_qualified,
        cs.videos_count, cs.unique_engagers, cs.completed_views, cs.unique_views,
        cs.likes_count, cs.comments_count, cs.saves_count, cs.shares_count,
        cs.gift_coins, cs.gift_points, cs.min_videos_count, cs.min_unique_engagers,
        cs.top_video_id, cs.top_video_thumb, cs.top_video_caption, cs.top_video_views,
        cs.top_supporter_id, cs.top_supporter_coins, cs.last_activity_at, cs.rule_id
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = p_id AND closed IS NOT NULL
    ),
    enriched AS (
      SELECT
        cr.creator_id::text AS user_id,
        cr.rank::text AS rank,
        cr.score::text AS score,
        cr.rule_id,
        cr.last_activity_at AS last_accepted_at,
        cr.is_qualified,
        cr.videos_count,
        cr.unique_engagers,
        cr.completed_views,
        cr.unique_views,
        cr.likes_count,
        cr.comments_count,
        cr.saves_count,
        cr.shares_count,
        cr.gift_coins,
        cr.gift_points,
        cr.min_videos_count,
        cr.min_unique_engagers,
        cr.top_video_id::text AS top_video_id,
        cr.top_video_thumb,
        cr.top_video_caption,
        cr.top_video_views,
        COALESCE(h.honor_stars, 0) AS honor_stars,
        COALESCE(h.current_tier, 0) AS honor_tier,
        COALESCE(h.selected_title_tier, h.current_tier, 0) AS equipped_tier,
        GREATEST(COALESCE(h.current_daily_streak, 0), COALESCE(h.current_weekly_streak, 0)) AS win_streak,
        COALESCE(h.eternal_legend, false) AS eternal_legend,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_horizon ELSE NULL END AS active_badge_horizon,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_rank ELSE NULL END AS active_badge_rank,
        CASE WHEN vis.is_visible THEN p.name ELSE NULL END AS display_name,
        CASE WHEN vis.is_visible THEN p.avatar_url ELSE NULL END AS avatar_url,
        CASE WHEN vis.is_visible THEN p.profile_id ELSE NULL END AS profile_id,
        NOT vis.is_visible AS profile_hidden,
        CASE
          WHEN cr.top_supporter_id IS NOT NULL
               AND famo_competitions.is_public_winner_visible(cr.top_supporter_id, p_viewer)
               AND NOT famo_identity.has_active_alias(cr.top_supporter_id)
            THEN sp.name
          ELSE NULL
        END AS mvp_name,
        cr.top_supporter_coins AS mvp_coins
      FROM creator_rows cr
      LEFT JOIN public.profiles p ON p.id = cr.creator_id
      LEFT JOIN public.profiles sp ON sp.id = cr.top_supporter_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = cr.creator_id AND h.track = 'video_creator'
      CROSS JOIN LATERAL (
        SELECT (
          famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer)
          AND NOT famo_identity.has_active_alias(cr.creator_id)
        ) AS is_visible
      ) vis
    )
    SELECT jsonb_build_object(
      'contract_version', 'gift_acceptance_v1',
      'server_time', statement_timestamp(),
      'state', v_effective_state,
      'mode', 'creator',
      'final', closed IS NOT NULL,
      'rewards_granted', v_granted,
      'closed_at', closed,
      'leaderboard_display_limit', c.leaderboard_display_limit,
      'winning_positions', coalesce((SELECT sum(rank_to - rank_from + 1) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'creator'), 0),
      'last_winning_rank', coalesce((SELECT max(rank_to) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'creator'), 0),
      'rows', coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY (e.rank)::bigint) FROM enriched e WHERE (e.rank)::bigint <= c.leaderboard_display_limit), '[]'::jsonb),
      'my_entry', (SELECT to_jsonb(e) FROM enriched e WHERE e.user_id = p_viewer::text LIMIT 1),
      'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = 'creator'), '[]'::jsonb),
      '_participants_count', (SELECT count(*)::integer FROM creator_rows)
    ) INTO answer;

    RETURN answer;
  END IF;

  WITH ranked AS MATERIALIZED (
    SELECT * FROM famo_competitions.accepted_ranking(p_id, p_mode) WHERE closed IS NULL
    UNION ALL
    SELECT user_id, score, rank, last_accepted_at, rule_id
    FROM famo_competitions.accepted_results
    WHERE competition_id = p_id AND mode = p_mode AND closed IS NOT NULL
  )
  SELECT jsonb_build_object(
    'contract_version', 'gift_acceptance_v1',
    'server_time', statement_timestamp(),
    'state', v_effective_state,
    'mode', p_mode,
    'final', closed IS NOT NULL,
    'rewards_granted', v_granted,
    'closed_at', closed,
    'leaderboard_display_limit', c.leaderboard_display_limit,
    'winning_positions', coalesce((SELECT sum(rank_to - rank_from + 1) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = p_mode), 0),
    'last_winning_rank', coalesce((SELECT max(rank_to) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = p_mode), 0),
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY rank) FROM ranked r WHERE rank <= c.leaderboard_display_limit), '[]'::jsonb),
    'my_entry', (SELECT to_jsonb(r) FROM ranked r WHERE user_id = p_viewer),
    'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = p_mode), '[]'::jsonb)
  ) INTO answer;

  RETURN answer;
END
$function$;

-- =====================================================================
-- 6. Single-scan public_cycle_with_counts + backward-compatible public_cycle
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle_with_counts(p_id uuid, p_participants_override integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'series_id', c.series_id,
    'competition_type', s.competition_type,
    'horizon', CASE
      WHEN s.competition_type IN ('broadcaster_daily', 'video_creator_daily') THEN 'daily'
      WHEN s.competition_type IN ('broadcaster_weekly', 'video_creator_weekly') THEN 'weekly'
      WHEN s.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN 'monthly'
      WHEN s.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN 'yearly'
      ELSE NULL
    END,
    'scoring_unit', CASE
      WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins'
      WHEN s.competition_type = 'weekly_gift' THEN 'gifts'
      ELSE 'points'
    END,
    'title', c.title,
    'cycle_date', c.cycle_date,
    'timezone', c.timezone,
    'starts_at', c.starts_at,
    'ends_at', c.ends_at,
    'revision', c.revision,
    'state', CASE
      WHEN c.state = 'active' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
      WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() AND c.ends_at > statement_timestamp() THEN 'active'
      WHEN c.state = 'scheduled' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
      ELSE c.state
    END,
    'featured_gift_id', c.featured_gift_id::text,
    'gift_snapshot', CASE
      WHEN c.featured_gift_id IS NULL THEN COALESCE(c.gift_snapshot, '{}'::jsonb)
      WHEN (c.gift_snapshot ? 'cost') THEN c.gift_snapshot
      ELSE c.gift_snapshot || jsonb_build_object('cost', g.cost)
    END,
    'room_rules', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN COALESCE(
        d.configuration->'room_rules',
        '{"min_qualified_speakers":6,"min_unmuted_seconds":600,"visitor_points":15,"visitor_cap":40,"speaker_points":25,"speaker_cap":20,"chatter_points":5,"chatter_cap":60}'::jsonb
      )
      ELSE NULL
    END,
    'broadcast_rules', CASE
      WHEN s.competition_type LIKE 'broadcaster_%' THEN COALESCE(
        d.configuration->'broadcast_rules',
        jsonb_build_object(
          'min_broadcast_minutes', CASE s.competition_type WHEN 'broadcaster_daily' THEN 15 WHEN 'broadcaster_weekly' THEN 60 WHEN 'broadcaster_monthly' THEN 240 ELSE 1200 END,
          'min_unique_viewers', CASE s.competition_type WHEN 'broadcaster_daily' THEN 5 WHEN 'broadcaster_weekly' THEN 15 WHEN 'broadcaster_monthly' THEN 40 ELSE 120 END,
          'min_viewer_seconds', 120,
          'viewer_points', 10,
          'viewer_cap_per_broadcast', 40,
          'chatter_points', 8,
          'chatter_cap_per_broadcast', 50,
          'emoji_points', 3,
          'emoji_cap_per_broadcast', 60,
          'follower_points', 20,
          'follower_cap_per_cycle', CASE s.competition_type WHEN 'broadcaster_daily' THEN 40 WHEN 'broadcaster_weekly' THEN 150 WHEN 'broadcaster_monthly' THEN 500 ELSE 2000 END,
          'pk_win_points', 100,
          'pk_win_cap_per_cycle', CASE s.competition_type WHEN 'broadcaster_daily' THEN 20 WHEN 'broadcaster_weekly' THEN 60 WHEN 'broadcaster_monthly' THEN 150 ELSE 500 END,
          'gift_coin_weight_pct', 20,
          'gift_points_cap_per_cycle', CASE s.competition_type WHEN 'broadcaster_daily' THEN 500 WHEN 'broadcaster_weekly' THEN 2000 WHEN 'broadcaster_monthly' THEN 6000 ELSE 20000 END
        )
      )
      ELSE NULL
    END,
    'creator_rules', CASE
      WHEN s.competition_type LIKE 'video_creator_%' THEN COALESCE(
        d.configuration->'creator_rules',
        jsonb_build_object(
          'min_videos_count', CASE s.competition_type WHEN 'video_creator_daily' THEN 1 WHEN 'video_creator_weekly' THEN 2 WHEN 'video_creator_monthly' THEN 4 ELSE 12 END,
          'min_unique_engagers', CASE s.competition_type WHEN 'video_creator_daily' THEN 5 WHEN 'video_creator_weekly' THEN 15 WHEN 'video_creator_monthly' THEN 40 ELSE 120 END,
          'completed_view_points', 4,
          'view_points', 1,
          'like_points', 3,
          'comment_points', 8,
          'save_points', 12,
          'share_points', 15,
          'gift_coin_weight_pct', 20,
          'gift_points_cap_per_cycle', CASE s.competition_type WHEN 'video_creator_daily' THEN 500 WHEN 'video_creator_weekly' THEN 2000 WHEN 'video_creator_monthly' THEN 6000 ELSE 20000 END
        )
      )
      ELSE NULL
    END,
    'banner', c.banner,
    'is_trial', c.is_trial,
    'auto_published', COALESCE(op.auto_published, false),
    'auto_settle', COALESCE(op.auto_settle, true),
    'eligibility_text', c.eligibility_text,
    'leaderboard_display_limit', c.leaderboard_display_limit,
    'cancellation_reason', c.cancellation_reason,
    'contract_version', 'gift_acceptance_v1',
    'closed_at', w.closed_at,
    'accepted_gift_quantity', gift_stats.qty::text,
    'accepted_coin_volume', gift_stats.coins::text,
    'participants_count', CASE
      WHEN p_participants_override IS NOT NULL THEN p_participants_override
      WHEN c.state = 'scheduled' AND c.starts_at > statement_timestamp() THEN 0
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        CASE
          WHEN w.closed_at IS NOT NULL THEN
            (SELECT count(*)::integer FROM famo_competitions.room_cycle_snapshots rs WHERE rs.competition_id = c.id)
          ELSE
            (SELECT count(*)::integer FROM famo_competitions.room_activity_ranking(c.id))
        END
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        CASE
          WHEN w.closed_at IS NOT NULL THEN
            (SELECT count(*)::integer FROM famo_competitions.broadcaster_cycle_snapshots bs WHERE bs.competition_id = c.id)
          ELSE
            (SELECT count(DISTINCT b.host_id)::integer
             FROM famo_private.broadcasts b
             WHERE b.visibility = 'public'
               AND NOT COALESCE(b.qa_test, false)
               AND b.started_at IS NOT NULL
               AND b.started_at < c.ends_at
               AND COALESCE(b.ended_at, c.ends_at) > c.starts_at
               AND staff_fairness_lab.non_level_competitive_eligible(b.host_id, GREATEST(b.started_at, c.starts_at)))
        END
      )
      WHEN s.competition_type LIKE 'video_creator_%' THEN (
        CASE
          WHEN w.closed_at IS NOT NULL THEN
            (SELECT count(*)::integer FROM famo_competitions.creator_cycle_snapshots cs WHERE cs.competition_id = c.id)
          ELSE
            (SELECT count(*)::integer FROM famo_competitions.creator_activity_ranking(c.id))
        END
      )
      ELSE (
        SELECT count(DISTINCT participant)
        FROM (
          SELECT e.sender_id AS participant FROM famo_competitions.accepted_gift_entries e
          WHERE e.competition_id = c.id AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.recipient_id, e.accepted_at)
          UNION ALL
          SELECT e.recipient_id AS participant FROM famo_competitions.accepted_gift_entries e
          WHERE e.competition_id = c.id AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.recipient_id, e.accepted_at)
        ) p
      )
    END,
    'rewards_granted', (
      c.state IN ('settled', 'archived')
      AND c.cancellation_reason IS NULL
      AND (
        cs.competition_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
      )
    ),
    'rewards_completed_at', COALESCE(
      cs.settled_at,
      (SELECT (ts.summary->>'completed_at')::timestamptz FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
    ),
    'stop_decision', (SELECT ts.decision FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id),
    'reward_tiers', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'mode', t.mode,
          'rank_from', t.rank_from,
          'rank_to', t.rank_to,
          'rewards', t.rewards
        ) ORDER BY t.mode, t.rank_from
      )
      FROM famo_competitions.reward_tiers t
      WHERE t.competition_id = c.id
    ), '[]'::jsonb)
  )
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  LEFT JOIN famo_competitions.weekly_defaults d ON d.series_id = s.id
  LEFT JOIN public.gift_catalog g ON g.id = c.featured_gift_id
  JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
  LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
  LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
  LEFT JOIN famo_competitions.cycle_settlements cs ON cs.competition_id = c.id
  LEFT JOIN LATERAL (
    SELECT
      0::bigint AS qty,
      0::bigint AS coins
    WHERE c.state = 'scheduled' AND c.starts_at > statement_timestamp()
    UNION ALL
    SELECT
      coalesce(sum(COALESCE(e.quantity, 1)), 0)::bigint AS qty,
      coalesce(sum(e.coins_spent), 0)::bigint AS coins
    FROM public.live_room_gift_events e
    WHERE NOT (c.state = 'scheduled' AND c.starts_at > statement_timestamp())
      AND s.competition_type = 'daily_voice_rooms'
      AND e.created_at >= c.starts_at
      AND e.created_at < c.ends_at
      AND e.coins_spent > 0
      AND e.sender_id <> e.receiver_id
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
    UNION ALL
    SELECT
      count(bge.id)::bigint AS qty,
      coalesce(sum(sg.coins_spent), 0)::bigint AS coins
    FROM famo_private.broadcast_gift_events bge
    JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    WHERE NOT (c.state = 'scheduled' AND c.starts_at > statement_timestamp())
      AND s.competition_type LIKE 'broadcaster_%'
      AND b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND bge.created_at >= c.starts_at
      AND bge.created_at < c.ends_at
      AND sg.coins_spent > 0
      AND bge.sender_id <> bge.recipient_id
      AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at)
    UNION ALL
    SELECT
      count(pg.id)::bigint AS qty,
      coalesce(sum(pg.coins_spent), 0)::bigint AS coins
    FROM public.post_gifts pg
    JOIN public.posts p ON p.id = pg.post_id
    WHERE NOT (c.state = 'scheduled' AND c.starts_at > statement_timestamp())
      AND s.competition_type LIKE 'video_creator_%'
      AND p.type = 'video'
      AND p.is_public = true
      AND p.is_active = true
      AND COALESCE(p.content_kind, 'moment') <> 'story'
      AND p.repost_of IS NULL
      AND pg.created_at >= c.starts_at
      AND pg.created_at < c.ends_at
      AND pg.coins_spent > 0
      AND pg.sender_id <> p.user_id
      AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at)
    UNION ALL
    SELECT
      coalesce(sum(e.quantity), 0)::bigint AS qty,
      coalesce(sum(e.coin_value), 0)::bigint AS coins
    FROM famo_competitions.accepted_gift_entries e
    WHERE NOT (c.state = 'scheduled' AND c.starts_at > statement_timestamp())
      AND s.competition_type NOT IN ('daily_voice_rooms')
      AND s.competition_type NOT LIKE 'broadcaster_%'
      AND s.competition_type NOT LIKE 'video_creator_%'
      AND e.competition_id = c.id
  ) gift_stats ON true
  WHERE c.id = p_id
    AND c.state <> 'draft'
    AND (
      op.competition_id IS NOT NULL
      OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
    )
$function$;

REVOKE ALL ON FUNCTION famo_competitions.public_cycle_with_counts(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION famo_competitions.public_cycle(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT famo_competitions.public_cycle_with_counts(p_id, NULL);
$function$;

-- =====================================================================
-- 7. Single-pass helper for list items: avoids calling room/creator
--    activity ranking twice for active open cycles.
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle_and_leader(p_id uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_type text;
  v_state text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_closed timestamptz;
  v_eff_state text;
  v_part_count integer := NULL;
  v_top_room record;
  v_top_creator record;
  v_top_leader jsonb := NULL;
  v_profile record;
  v_honor public.championship_career_honors;
  v_visible boolean := false;
  v_alias boolean := false;
  v_val jsonb;
BEGIN
  SELECT s.competition_type, c.state, c.starts_at, c.ends_at, aw.closed_at
  INTO v_type, v_state, v_starts_at, v_ends_at, v_closed
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  JOIN famo_competitions.acceptance_windows aw ON aw.competition_id = c.id
  LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
  LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
  WHERE c.id = p_id
    AND c.state <> 'draft'
    AND (
      op.competition_id IS NOT NULL
      OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
    );

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_eff_state := CASE
    WHEN v_state = 'active' AND v_ends_at <= statement_timestamp() THEN 'settlement_pending'
    WHEN v_state = 'scheduled' AND v_starts_at <= statement_timestamp() AND v_ends_at > statement_timestamp() THEN 'active'
    WHEN v_state = 'scheduled' AND v_ends_at <= statement_timestamp() THEN 'settlement_pending'
    ELSE v_state
  END;

  IF v_eff_state NOT IN ('active', 'settlement_pending', 'settled') THEN
    RETURN famo_competitions.public_cycle_with_counts(p_id, NULL);
  END IF;

  IF v_type = 'daily_voice_rooms' AND v_closed IS NULL THEN
    WITH ranked_rooms AS MATERIALIZED (
      SELECT r.room_id, r.owner_user_id, r.score, r.rank, r.is_qualified, r.qualified_speakers,
             r.min_qualified_speakers, r.room_title, r.room_avatar_url, r.public_room_id, r.room_level
      FROM famo_competitions.room_activity_ranking(p_id) r
    )
    SELECT
      (SELECT count(*)::integer FROM ranked_rooms) AS cnt,
      rr.room_id, rr.owner_user_id, rr.score, rr.is_qualified, rr.qualified_speakers,
      rr.min_qualified_speakers, rr.room_title, rr.room_avatar_url, rr.public_room_id, rr.room_level
    INTO v_top_room
    FROM (SELECT 1) dummy
    LEFT JOIN ranked_rooms rr ON rr.rank = 1
    LIMIT 1;

    v_part_count := COALESCE(v_top_room.cnt, 0);
    IF v_top_room.room_id IS NOT NULL THEN
      v_top_leader := jsonb_build_object(
        'room_id', v_top_room.room_id,
        'user_id', NULL,
        'display_name', v_top_room.room_title,
        'avatar_url', v_top_room.room_avatar_url,
        'public_room_id', v_top_room.public_room_id,
        'room_level', v_top_room.room_level,
        'is_qualified', v_top_room.is_qualified,
        'qualified_speakers', v_top_room.qualified_speakers,
        'min_qualified_speakers', v_top_room.min_qualified_speakers,
        'visible', true,
        'profile_hidden', true,
        'rank', 1,
        'score', v_top_room.score::text
      );
    END IF;

    v_val := famo_competitions.public_cycle_with_counts(p_id, v_part_count);
    IF v_val IS NULL THEN RETURN NULL; END IF;
    RETURN v_val || jsonb_build_object('top_leaders', jsonb_build_object('room', v_top_leader));
  END IF;

  IF v_type LIKE 'video_creator_%' AND v_closed IS NULL THEN
    WITH ranked_creators AS MATERIALIZED (
      SELECT r.creator_id, r.score, r.rank, r.is_qualified, r.videos_count,
             r.unique_engagers, r.top_video_id, r.top_video_thumb
      FROM famo_competitions.creator_activity_ranking(p_id) r
    )
    SELECT
      (SELECT count(*)::integer FROM ranked_creators) AS cnt,
      rc.creator_id, rc.score, rc.is_qualified, rc.videos_count,
      rc.unique_engagers, rc.top_video_id, rc.top_video_thumb
    INTO v_top_creator
    FROM (SELECT 1) dummy
    LEFT JOIN ranked_creators rc ON rc.rank = 1
    LIMIT 1;

    v_part_count := COALESCE(v_top_creator.cnt, 0);
    IF v_top_creator.creator_id IS NOT NULL THEN
      SELECT p.id, p.profile_id, p.name, p.avatar_url, coalesce(p.is_blocked, false) AS is_blocked
      INTO v_profile
      FROM public.profiles p
      WHERE p.id = v_top_creator.creator_id;

      IF FOUND AND NOT v_profile.is_blocked THEN
        IF p_viewer IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker = p_viewer AND b.blocked = v_profile.id)
             OR (b.blocker = v_profile.id AND b.blocked = p_viewer)
        ) THEN
          v_top_leader := jsonb_build_object(
            'user_id', NULL, 'display_name', NULL, 'avatar_url', NULL,
            'visible', false, 'profile_hidden', true, 'rank', 1, 'score', v_top_creator.score::text
          );
        ELSE
          SELECT * INTO v_honor FROM public.championship_career_honors WHERE user_id = v_profile.id AND track = 'video_creator';
          v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);
          v_alias := famo_identity.has_active_alias(v_profile.id);
          v_top_leader := jsonb_build_object(
            'user_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.id ELSE NULL END,
            'profile_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.profile_id ELSE NULL END,
            'display_name', CASE WHEN v_visible AND NOT v_alias THEN v_profile.name ELSE NULL END,
            'avatar_url', CASE WHEN v_visible AND NOT v_alias THEN v_profile.avatar_url ELSE NULL END,
            'visible', v_visible AND NOT v_alias,
            'profile_hidden', NOT (v_visible AND NOT v_alias),
            'is_qualified', v_top_creator.is_qualified,
            'videos_count', v_top_creator.videos_count,
            'unique_engagers', v_top_creator.unique_engagers,
            'top_video_id', v_top_creator.top_video_id,
            'top_video_thumb', v_top_creator.top_video_thumb,
            'honor_tier', COALESCE(v_honor.current_tier, 0),
            'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
            'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
            'rank', 1,
            'score', v_top_creator.score::text
          );
        END IF;
      END IF;
    END IF;

    v_val := famo_competitions.public_cycle_with_counts(p_id, v_part_count);
    IF v_val IS NULL THEN RETURN NULL; END IF;
    RETURN v_val || jsonb_build_object('top_leaders', jsonb_build_object('creator', v_top_leader));
  END IF;

  v_val := famo_competitions.public_cycle_with_counts(p_id, NULL);
  IF v_val IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_type = 'daily_voice_rooms' THEN
    RETURN v_val || jsonb_build_object('top_leaders', jsonb_build_object('room', famo_competitions.public_top_leader(p_id, 'room', p_viewer)));
  ELSIF v_type LIKE 'broadcaster_%' THEN
    RETURN v_val || jsonb_build_object('top_leaders', jsonb_build_object('broadcaster', famo_competitions.public_top_leader(p_id, 'broadcaster', p_viewer)));
  ELSIF v_type LIKE 'video_creator_%' THEN
    RETURN v_val || jsonb_build_object('top_leaders', jsonb_build_object('creator', famo_competitions.public_top_leader(p_id, 'creator', p_viewer)));
  ELSE
    RETURN v_val || jsonb_build_object(
      'top_leaders', jsonb_build_object(
        'sender', famo_competitions.public_top_leader(p_id, 'sender', p_viewer),
        'receiver', famo_competitions.public_top_leader(p_id, 'receiver', p_viewer)
      )
    );
  END IF;
END
$function$;

REVOKE ALL ON FUNCTION famo_competitions.public_cycle_and_leader(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- =====================================================================
-- 8. Lock-free, single-pass competition_public_read RPC
-- =====================================================================
CREATE OR REPLACE FUNCTION public.competition_public_read(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
DECLARE
  actor uuid;
  cid uuid;
  mode text;
  cycle jsonb;
  board jsonb;
  result jsonb;
  v_catalog jsonb;
  v_part_override integer := NULL;
BEGIN
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text) > 1024 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF auth.role() = 'authenticated' THEN
    actor := famo_competitions.require_viewer_readonly();
  END IF;

  IF p_op = 'list' THEN
    IF p_input <> '{}' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_catalog := famo_competition_admin.reward_catalog();
    SELECT jsonb_build_object(
      'competitions', coalesce(jsonb_agg(x.enriched_value ORDER BY x.sort_bucket, x.sort_at), '[]'::jsonb),
      'reward_catalog', v_catalog
    )
    INTO result
    FROM (
      SELECT
        famo_competitions.public_cycle_and_leader(base.id, actor) AS enriched_value,
        base.sort_bucket,
        base.sort_at
      FROM (
        SELECT
          c.id,
          CASE
            WHEN c.state = 'active' THEN 0
            WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() THEN 0
            WHEN c.state = 'scheduled' THEN 1
            WHEN c.state = 'settlement_pending' THEN 2
            ELSE 3
          END AS sort_bucket,
          CASE
            WHEN c.state = 'scheduled' THEN extract(epoch FROM c.starts_at)
            ELSE -extract(epoch FROM c.starts_at)
          END AS sort_at
        FROM famo_competitions.cycles c
        LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
        LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
        WHERE c.state <> 'draft'
          AND c.cancellation_reason IS NULL
          AND (
            op.competition_id IS NOT NULL
            OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
          )
        ORDER BY sort_bucket, sort_at
        LIMIT 200
      ) base
    ) x
    WHERE x.enriched_value IS NOT NULL;

  ELSIF p_op = 'hall_of_fame' THEN
    IF p_input <> '{}' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_build_object(
      'cycles', coalesce((
        SELECT jsonb_agg(h.entry ORDER BY h.ends_at DESC)
        FROM (
          SELECT
            c.ends_at,
            jsonb_build_object(
              'id', c.id,
              'competition_type', s.competition_type,
              'scoring_unit', CASE
                WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins'
                WHEN s.competition_type = 'weekly_gift' THEN 'gifts'
                ELSE 'points'
              END,
              'title', c.title,
              'cycle_date', c.cycle_date,
              'starts_at', c.starts_at,
              'ends_at', c.ends_at,
              'gift_snapshot', c.gift_snapshot,
              'settled_at', cs.settled_at,
              'winners_count', cs.winner_count,
              'sender_podium', CASE WHEN s.competition_type IN ('weekly_gift', 'weekly_all_gifts') THEN famo_competitions.public_hof_podium(c.id, 'sender', actor) ELSE '[]'::jsonb END,
              'receiver_podium', CASE WHEN s.competition_type IN ('weekly_gift', 'weekly_all_gifts') THEN famo_competitions.public_hof_podium(c.id, 'receiver', actor) ELSE '[]'::jsonb END,
              'room_podium', CASE WHEN s.competition_type = 'daily_voice_rooms' THEN famo_competitions.public_hof_podium(c.id, 'room', actor) ELSE '[]'::jsonb END,
              'broadcaster_podium', CASE WHEN s.competition_type LIKE 'broadcaster_%' THEN famo_competitions.public_hof_podium(c.id, 'broadcaster', actor) ELSE '[]'::jsonb END,
              'creator_podium', CASE WHEN s.competition_type LIKE 'video_creator_%' THEN famo_competitions.public_hof_podium(c.id, 'creator', actor) ELSE '[]'::jsonb END
            ) AS entry
          FROM famo_competitions.cycles c
          JOIN famo_competitions.series s ON s.id = c.series_id
          JOIN famo_competitions.cycle_settlements cs ON cs.competition_id = c.id
          WHERE c.state IN ('settled', 'archived')
            AND c.cancellation_reason IS NULL
          ORDER BY c.ends_at DESC
          LIMIT 30
        ) h
      ), '[]'::jsonb)
    ) INTO result;

  ELSIF p_op = 'detail' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;
    cycle := famo_competitions.public_cycle_with_counts(cid, NULL);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;
    result := jsonb_build_object('competition', cycle, 'reward_catalog', famo_competition_admin.reward_catalog());

  ELSIF p_op = 'leaderboard' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;

    IF NOT EXISTS (
      SELECT 1
      FROM famo_competitions.cycles c
      JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
      LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
      LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
      WHERE c.id = cid
        AND c.state <> 'draft'
        AND (
          op.competition_id IS NOT NULL
          OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
        )
    ) THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF actor IS NULL THEN
      RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
    END IF;

    mode := p_input->>'mode';
    IF mode IS NULL OR mode NOT IN ('sender', 'receiver', 'room', 'broadcaster', 'creator') THEN
      RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
    END IF;

    IF EXISTS (SELECT 1 FROM famo_competitions.cycles c WHERE c.id = cid AND c.state = 'cancelled') THEN
      RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
    END IF;

    board := famo_competitions.accepted_leaderboard(cid, mode, actor);
    IF mode IN ('room', 'creator') AND (board ? '_participants_count') THEN
      v_part_override := (board->>'_participants_count')::integer;
    END IF;
    board := board - '_participants_count';

    cycle := famo_competitions.public_cycle_with_counts(cid, v_part_override);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF mode IN ('room', 'broadcaster', 'creator') THEN
      result := board || jsonb_build_object(
        'competition', cycle,
        'state', cycle->>'state',
        'rewards_granted', cycle->'rewards_granted',
        'rewards_completed_at', cycle->'rewards_completed_at'
      );
    ELSE
      result := board || jsonb_build_object(
        'competition', cycle,
        'state', cycle->>'state',
        'rewards_granted', cycle->'rewards_granted',
        'rewards_completed_at', cycle->'rewards_completed_at',
        'rows', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'user_id', r->>'user_id',
            'rank', r->>'rank',
            'score', r->>'score',
            'rule_id', r->>'rule_id',
            'last_accepted_at', r->>'last_accepted_at'
          ) ORDER BY (r->>'rank')::bigint)
          FROM jsonb_array_elements(board->'rows') r
        ), '[]'::jsonb),
        'my_entry', CASE
          WHEN board->'my_entry' = 'null'::jsonb OR board->'my_entry' IS NULL THEN NULL
          ELSE jsonb_build_object(
            'user_id', board->'my_entry'->>'user_id',
            'rank', board->'my_entry'->>'rank',
            'score', board->'my_entry'->>'score',
            'rule_id', board->'my_entry'->>'rule_id',
            'last_accepted_at', board->'my_entry'->>'last_accepted_at'
          )
        END
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF actor IS NOT NULL THEN
    PERFORM famo_competitions.require_viewer_readonly();
  END IF;

  RETURN result || jsonb_build_object('available', true, 'user_id', actor, 'server_time', clock_timestamp());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

REVOKE ALL ON FUNCTION public.competition_public_read(text, jsonb) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.competition_public_read(text, jsonb) TO anon, authenticated;

COMMIT;


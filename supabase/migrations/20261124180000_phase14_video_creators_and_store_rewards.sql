-- Phase 14: Video Creators Engagement & Honors Championship
-- 4 automated horizons: video_creator_daily, video_creator_weekly, video_creator_monthly, video_creator_yearly
-- + Storefront Visual Rewards Audit: Attach famo-starkeeper-v1 to Weekly Gift Receiver #3 so 25/25 reward items map cleanly
-- Executed in a single idempotent transaction.

BEGIN;

-- =====================================================================
-- 1. Schema Extensions for video_creator_* & mode = 'creator'
-- =====================================================================
ALTER TABLE famo_competitions.series
  DROP CONSTRAINT IF EXISTS series_competition_type_check;
ALTER TABLE famo_competitions.series
  ADD CONSTRAINT series_competition_type_check
  CHECK (competition_type IN (
    'weekly_gift',
    'weekly_all_gifts',
    'daily_voice_rooms',
    'broadcaster_daily',
    'broadcaster_weekly',
    'broadcaster_monthly',
    'broadcaster_yearly',
    'video_creator_daily',
    'video_creator_weekly',
    'video_creator_monthly',
    'video_creator_yearly'
  ));

ALTER TABLE famo_competitions.reward_tiers
  DROP CONSTRAINT IF EXISTS reward_tiers_mode_check;
ALTER TABLE famo_competitions.reward_tiers
  ADD CONSTRAINT reward_tiers_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

ALTER TABLE famo_competitions.accepted_results
  DROP CONSTRAINT IF EXISTS accepted_results_mode_check;
ALTER TABLE famo_competitions.accepted_results
  ADD CONSTRAINT accepted_results_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

ALTER TABLE famo_competitions.results
  DROP CONSTRAINT IF EXISTS results_mode_check;
ALTER TABLE famo_competitions.results
  ADD CONSTRAINT results_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

ALTER TABLE famo_competitions.official_awards
  DROP CONSTRAINT IF EXISTS official_awards_mode_check;
ALTER TABLE famo_competitions.official_awards
  ADD CONSTRAINT official_awards_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

ALTER TABLE famo_competitions.achievement_awards_log
  DROP CONSTRAINT IF EXISTS achievement_awards_log_mode_check;
ALTER TABLE famo_competitions.achievement_awards_log
  ADD CONSTRAINT achievement_awards_log_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

ALTER TABLE public.user_championship_achievements
  DROP CONSTRAINT IF EXISTS user_championship_achievements_mode_check;
ALTER TABLE public.user_championship_achievements
  ADD CONSTRAINT user_championship_achievements_mode_check
  CHECK (mode IN ('sender', 'receiver', 'room', 'broadcaster', 'creator'));

-- Frozen per-creator engagement snapshot when a creator cycle settles
CREATE TABLE IF NOT EXISTS famo_competitions.creator_cycle_snapshots (
  competition_id uuid NOT NULL REFERENCES famo_competitions.cycles(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL,
  rank bigint NOT NULL CHECK (rank > 0),
  score bigint NOT NULL CHECK (score > 0),
  is_qualified boolean NOT NULL DEFAULT false,
  videos_count integer NOT NULL DEFAULT 0,
  unique_engagers integer NOT NULL DEFAULT 0,
  completed_views integer NOT NULL DEFAULT 0,
  unique_views integer NOT NULL DEFAULT 0,
  likes_count integer NOT NULL DEFAULT 0,
  comments_count integer NOT NULL DEFAULT 0,
  saves_count integer NOT NULL DEFAULT 0,
  shares_count integer NOT NULL DEFAULT 0,
  gift_coins bigint NOT NULL DEFAULT 0,
  gift_points bigint NOT NULL DEFAULT 0,
  min_videos_count integer NOT NULL DEFAULT 1,
  min_unique_engagers integer NOT NULL DEFAULT 5,
  top_video_id bigint,
  top_video_thumb text,
  top_video_caption text,
  top_video_views integer NOT NULL DEFAULT 0,
  top_supporter_id uuid,
  top_supporter_coins bigint NOT NULL DEFAULT 0,
  rule_id uuid,
  last_activity_at timestamptz,
  PRIMARY KEY (competition_id, creator_id)
);

-- Performance indexes for public original video engagement aggregation
CREATE INDEX IF NOT EXISTS idx_posts_public_original_videos
  ON public.posts (user_id, created_at DESC)
  WHERE type = 'video'
    AND is_public = true
    AND is_active = true
    AND COALESCE(content_kind, 'moment') <> 'story'
    AND repost_of IS NULL;

CREATE INDEX IF NOT EXISTS idx_post_views_post_time
  ON public.post_views (post_id, last_viewed_at);

CREATE INDEX IF NOT EXISTS idx_post_likes_post_time
  ON public.post_likes (post_id, created_at);

CREATE INDEX IF NOT EXISTS idx_post_comments_post_time
  ON public.post_comments (post_id, created_at)
  WHERE COALESCE(is_active, true) = true;

CREATE INDEX IF NOT EXISTS idx_post_saves_post_time
  ON public.post_saves (post_id, created_at);

CREATE INDEX IF NOT EXISTS idx_post_shares_post_time
  ON public.post_shares (post_id, created_at);

CREATE INDEX IF NOT EXISTS idx_post_gifts_post_time
  ON public.post_gifts (post_id, created_at);

-- =====================================================================
-- 2. Public Video Creator Career Honors RPC
-- =====================================================================
CREATE OR REPLACE FUNCTION public.get_active_creator_honors(p_creator_ids uuid[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', h.user_id,
      'track', h.track,
      'honor_stars', h.honor_stars,
      'current_tier', h.current_tier,
      'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier),
      'selected_title_tier', h.selected_title_tier,
      'daily_wins', h.daily_wins,
      'weekly_wins', h.weekly_wins,
      'monthly_wins', h.monthly_wins,
      'yearly_wins', h.yearly_wins,
      'current_daily_streak', h.current_daily_streak,
      'current_weekly_streak', h.current_weekly_streak,
      'best_daily_streak', h.best_daily_streak,
      'best_weekly_streak', h.best_weekly_streak,
      'active_badge_horizon', CASE WHEN h.active_badge_expires_at > clock_timestamp() THEN h.active_badge_horizon ELSE NULL END,
      'active_badge_rank', CASE WHEN h.active_badge_expires_at > clock_timestamp() THEN h.active_badge_rank ELSE NULL END,
      'active_badge_expires_at', CASE WHEN h.active_badge_expires_at > clock_timestamp() THEN h.active_badge_expires_at ELSE NULL END,
      'eternal_legend', h.eternal_legend
    )
    ORDER BY h.current_tier DESC, h.honor_stars DESC
  ), '[]'::jsonb)
  FROM public.championship_career_honors h
  WHERE h.track = 'video_creator'
    AND (p_creator_ids IS NULL OR h.user_id = ANY(p_creator_ids))
    AND (h.current_tier > 0 OR h.active_badge_expires_at > clock_timestamp());
$function$;

GRANT EXECUTE ON FUNCTION public.get_active_creator_honors(uuid[]) TO anon, authenticated;

-- =====================================================================
-- 3. Video Creator Activity Ranking Engine
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.creator_activity_ranking(p_id uuid)
RETURNS TABLE(
  creator_id uuid,
  score bigint,
  rank bigint,
  is_qualified boolean,
  videos_count integer,
  unique_engagers integer,
  completed_views integer,
  unique_views integer,
  likes_count integer,
  comments_count integer,
  saves_count integer,
  shares_count integer,
  gift_coins bigint,
  gift_points bigint,
  min_videos_count integer,
  min_unique_engagers integer,
  top_video_id bigint,
  top_video_thumb text,
  top_video_caption text,
  top_video_views integer,
  top_supporter_id uuid,
  top_supporter_coins bigint,
  last_activity_at timestamptz,
  rule_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
  view_events AS (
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
  like_events AS (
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
  comment_events AS (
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
  save_events AS (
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
  share_events AS (
    SELECT DISTINCT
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
  ),
  gift_events AS (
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
  video_scores AS (
    SELECT
      ev.post_id,
      ev.creator_id,
      (
        COALESCE((SELECT count(*) FROM view_events ve WHERE ve.post_id = ev.post_id AND ve.is_completed), 0) * v_comp_view_pts
        + COALESCE((SELECT count(*) FROM view_events ve WHERE ve.post_id = ev.post_id AND NOT ve.is_completed), 0) * v_view_pts
        + COALESCE((SELECT count(*) FROM like_events le WHERE le.post_id = ev.post_id), 0) * v_like_pts
        + COALESCE((SELECT count(*) FROM comment_events ce WHERE ce.post_id = ev.post_id), 0) * v_comment_pts
        + COALESCE((SELECT count(*) FROM save_events se WHERE se.post_id = ev.post_id), 0) * v_save_pts
        + COALESCE((SELECT count(*) FROM share_events she WHERE she.post_id = ev.post_id), 0) * v_share_pts
        + floor(COALESCE((SELECT sum(ge.coins_spent) FROM gift_events ge WHERE ge.post_id = ev.post_id), 0)::numeric * v_gift_weight / 100.0)::bigint
      )::bigint AS vid_score,
      ev.thumbnail_url,
      ev.caption,
      ev.total_views,
      ev.created_at
    FROM eligible_videos ev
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
END
$function$;

-- =====================================================================
-- 4. Calendar Guards, Cycle Lifecycle, Settlement & Automation
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.guard_weekly_calendar()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_auto boolean := false;
  v_type text;
  v_expected_end timestamptz;
BEGIN
  IF new.is_trial THEN
    IF new.timezone <> 'Europe/Oslo'
       OR new.ends_at IS DISTINCT FROM (new.cycle_date + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo'
       OR new.starts_at < (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo' THEN
      RAISE EXCEPTION 'competition_trial_calendar_invalid';
    END IF;
    IF tg_op = 'UPDATE' AND new.defaults_revision IS DISTINCT FROM old.defaults_revision THEN
      RAISE EXCEPTION 'competition_defaults_origin_immutable';
    END IF;
    RETURN new;
  END IF;

  SELECT s.competition_type INTO v_type
  FROM famo_competitions.series s
  WHERE s.id = new.series_id;

  IF EXISTS (SELECT 1 FROM famo_competitions.weekly_defaults WHERE series_id = new.series_id) THEN
    IF v_type IN ('daily_voice_rooms', 'broadcaster_daily', 'video_creator_daily') THEN
      IF new.timezone <> 'Europe/Oslo'
         OR new.starts_at IS DISTINCT FROM (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo'
         OR new.ends_at IS DISTINCT FROM (new.cycle_date + 1 + time '00:00') AT TIME ZONE 'Europe/Oslo' THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSIF v_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN
      v_expected_end := (((new.cycle_date + interval '1 month')::date) + time '00:00') AT TIME ZONE 'Europe/Oslo';
      IF new.timezone <> 'Europe/Oslo'
         OR extract(day FROM new.cycle_date) <> 1
         OR new.starts_at IS DISTINCT FROM (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo'
         OR new.ends_at IS DISTINCT FROM v_expected_end THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSIF v_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN
      v_expected_end := (((new.cycle_date + interval '1 year')::date) + time '00:00') AT TIME ZONE 'Europe/Oslo';
      IF new.timezone <> 'Europe/Oslo'
         OR extract(month FROM new.cycle_date) <> 1
         OR extract(day FROM new.cycle_date) <> 1
         OR new.starts_at IS DISTINCT FROM (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo'
         OR new.ends_at IS DISTINCT FROM v_expected_end THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSE
      IF new.timezone <> 'Europe/Oslo'
         OR extract(isodow FROM new.cycle_date) <> 1
         OR new.starts_at IS DISTINCT FROM (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo'
         OR new.ends_at IS DISTINCT FROM (new.cycle_date + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo' THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    END IF;

    IF tg_op = 'UPDATE' AND old.state = 'draft' AND new.state IN ('scheduled', 'active') THEN
      SELECT COALESCE(op.auto_published, false) INTO v_auto
      FROM famo_competitions.official_publications op
      WHERE op.competition_id = new.id;

      IF v_auto AND NOT COALESCE((SELECT launch_enabled FROM famo_competitions.weekly_defaults WHERE series_id = new.series_id), false) THEN
        RAISE EXCEPTION 'competition_launch_paused';
      END IF;
    END IF;

    IF tg_op = 'UPDATE' AND new.defaults_revision IS DISTINCT FROM old.defaults_revision THEN
      RAISE EXCEPTION 'competition_defaults_origin_immutable';
    END IF;
  END IF;

  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.guard_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_comp_type text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = new.timezone) THEN
    RAISE EXCEPTION 'competition_timezone_invalid';
  END IF;

  SELECT s.competition_type INTO v_comp_type
  FROM famo_competitions.series s
  WHERE s.id = new.series_id;

  IF v_comp_type = 'weekly_gift' AND new.featured_gift_id IS NULL THEN
    RAISE EXCEPTION 'competition_eligible_gift_required';
  END IF;
  IF v_comp_type IN (
    'weekly_all_gifts', 'daily_voice_rooms',
    'broadcaster_daily', 'broadcaster_weekly', 'broadcaster_monthly', 'broadcaster_yearly',
    'video_creator_daily', 'video_creator_weekly', 'video_creator_monthly', 'video_creator_yearly'
  ) AND new.featured_gift_id IS NOT NULL THEN
    RAISE EXCEPTION 'competition_draft_invalid';
  END IF;

  IF tg_op = 'INSERT' THEN
    IF new.state <> 'draft' THEN
      RAISE EXCEPTION 'competition_must_start_draft';
    END IF;
    IF new.cancellation_reason IS NOT NULL THEN
      RAISE EXCEPTION 'competition_cancellation_history_immutable';
    END IF;
  END IF;

  IF tg_op = 'INSERT'
     OR new.starts_at IS DISTINCT FROM old.starts_at
     OR new.ends_at IS DISTINCT FROM old.ends_at
     OR new.series_id IS DISTINCT FROM old.series_id THEN
    PERFORM 1 FROM famo_competitions.series WHERE id = new.series_id FOR UPDATE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM famo_competitions.cycles c
    WHERE c.series_id = new.series_id
      AND c.id <> new.id
      AND c.cancellation_reason IS NULL
      AND new.cancellation_reason IS NULL
      AND NOT (c.is_trial AND c.state = 'settled')
      AND tstzrange(c.starts_at, c.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'competition_cycle_overlap';
  END IF;

  IF tg_op = 'UPDATE' THEN
    IF new.is_trial IS DISTINCT FROM old.is_trial THEN
      RAISE EXCEPTION 'competition_trial_identity_immutable';
    END IF;
    IF new.id <> old.id
       OR new.series_id <> old.series_id
       OR new.cycle_date <> old.cycle_date
       OR new.created_at <> old.created_at THEN
      RAISE EXCEPTION 'competition_identity_immutable';
    END IF;

    IF old.state <> 'draft'
       AND (to_jsonb(new) - ARRAY['state', 'revision', 'updated_at', 'cancellation_reason'])
           IS DISTINCT FROM (to_jsonb(old) - ARRAY['state', 'revision', 'updated_at', 'cancellation_reason']) THEN
      RAISE EXCEPTION 'competition_config_frozen';
    END IF;

    IF new.state <> old.state THEN
      IF NOT (
        (old.state = 'draft' AND new.state IN ('scheduled', 'cancelled'))
        OR (old.state = 'scheduled' AND new.state IN ('active', 'settlement_pending', 'cancelled'))
        OR (old.state = 'active' AND new.state IN ('settlement_pending', 'cancelled'))
        OR (old.state = 'settlement_pending' AND new.state IN ('settled', 'cancelled'))
        OR (old.state IN ('settled', 'cancelled') AND new.state = 'archived')
      ) THEN
        RAISE EXCEPTION 'competition_transition_invalid';
      END IF;

      IF new.state = 'scheduled' THEN
        IF new.is_trial THEN
          PERFORM famo_competitions.require_trial_publication(new.id);
        ELSE
          IF NOT EXISTS (
            SELECT 1
            FROM famo_competitions.official_publications op
            JOIN famo_competitions.acceptance_windows w ON w.competition_id = op.competition_id
            WHERE op.competition_id = new.id AND w.closed_at IS NULL
          ) THEN
            RAISE EXCEPTION 'competition_official_publication_required' USING ERRCODE = '42501';
          END IF;
        END IF;
      END IF;

      IF new.state = 'active' AND NOT (clock_timestamp() >= new.starts_at AND clock_timestamp() < new.ends_at) THEN
        RAISE EXCEPTION 'competition_activation_time_invalid';
      END IF;

      IF new.state = 'settlement_pending'
         AND clock_timestamp() < new.ends_at
         AND NOT (new.is_trial AND famo_competitions.trial_stop_proof(new.id, 'award'))
         AND NOT (NOT new.is_trial AND EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = new.id)) THEN
        RAISE EXCEPTION 'competition_not_ended';
      END IF;

      IF new.state = 'settled' THEN
        IF new.is_trial THEN
          IF NOT famo_competitions.trial_stop_proof(new.id, 'award') THEN
            RAISE EXCEPTION 'competition_stop_decision_required';
          END IF;
        ELSE
          IF NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = new.id) THEN
            RAISE EXCEPTION 'competition_settlement_proof_required';
          END IF;
        END IF;
      END IF;

      IF new.state = 'cancelled' THEN
        IF new.is_trial THEN
          IF current_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
            PERFORM famo_competition_admin.require_settings_access();
          END IF;
          IF NOT famo_competitions.trial_stop_proof(new.id, 'cancel') THEN
            RAISE EXCEPTION 'competition_stop_decision_required';
          END IF;
          IF new.cancellation_reason IS DISTINCT FROM 'trial_cancelled_without_rewards' THEN
            RAISE EXCEPTION 'competition_trial_cancel_required';
          END IF;
        ELSE
          IF old.state NOT IN ('draft', 'scheduled', 'active', 'settlement_pending') THEN
            RAISE EXCEPTION 'competition_cancellation_policy_required';
          END IF;
          IF current_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
            PERFORM famo_competition_admin.require_settings_access();
          END IF;
        END IF;

        IF nullif(btrim(new.cancellation_reason), '') IS NULL THEN
          RAISE EXCEPTION 'competition_cancellation_reason_required';
        END IF;
      END IF;
    ELSIF new.cancellation_reason IS DISTINCT FROM old.cancellation_reason THEN
      RAISE EXCEPTION 'competition_cancellation_history_immutable';
    END IF;

    IF old.state IN ('settled', 'archived', 'cancelled') AND new.state = old.state THEN
      RAISE EXCEPTION 'competition_history_immutable';
    END IF;

    new.revision := old.revision + 1;
    new.updated_at := clock_timestamp();
  END IF;

  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.create_cycle_before_defaults(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  s famo_competitions.series;
  existing famo_competitions.cycles;
  chosen public.gift_catalog;
  previous_gift bigint;
  previous_order integer;
  first_at timestamptz;
  last_at timestamptz;
  cid uuid;
  v_label text;
  v_tier_mode text;
BEGIN
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF p_cycle_date IS NULL THEN
    RAISE EXCEPTION 'competition_week_anchor_invalid';
  END IF;

  IF s.competition_type IN ('weekly_gift', 'weekly_all_gifts', 'broadcaster_weekly', 'video_creator_weekly')
     AND extract(dow FROM p_cycle_date)::integer <> s.week_day THEN
    RAISE EXCEPTION 'competition_week_anchor_invalid';
  ELSIF s.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') AND extract(day FROM p_cycle_date) <> 1 THEN
    RAISE EXCEPTION 'competition_week_anchor_invalid';
  ELSIF s.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') AND (extract(month FROM p_cycle_date) <> 1 OR extract(day FROM p_cycle_date) <> 1) THEN
    RAISE EXCEPTION 'competition_week_anchor_invalid';
  END IF;

  SELECT * INTO existing
  FROM famo_competitions.cycles
  WHERE series_id = p_series AND NOT is_trial AND cycle_date = p_cycle_date;

  IF found THEN
    IF p_override IS NOT NULL AND p_override IS DISTINCT FROM existing.featured_gift_id THEN
      RAISE EXCEPTION 'competition_cycle_request_conflict';
    END IF;
    RETURN existing.id;
  END IF;

  first_at := (p_cycle_date + s.start_local) AT TIME ZONE s.timezone;
  IF s.competition_type IN ('daily_voice_rooms', 'broadcaster_daily', 'video_creator_daily') THEN
    last_at := (p_cycle_date + 1 + s.start_local) AT TIME ZONE s.timezone;
  ELSIF s.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN
    last_at := (((p_cycle_date + interval '1 month')::date) + s.start_local) AT TIME ZONE s.timezone;
  ELSIF s.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN
    last_at := (((p_cycle_date + interval '1 year')::date) + s.start_local) AT TIME ZONE s.timezone;
  ELSE
    last_at := (p_cycle_date + 7 + s.start_local) AT TIME ZONE s.timezone;
  END IF;

  IF s.competition_type IN (
    'daily_voice_rooms',
    'broadcaster_daily', 'broadcaster_weekly', 'broadcaster_monthly', 'broadcaster_yearly',
    'video_creator_daily', 'video_creator_weekly', 'video_creator_monthly', 'video_creator_yearly'
  ) THEN
    v_label := CASE
      WHEN s.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN to_char(p_cycle_date, 'Mon YYYY')
      WHEN s.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN to_char(p_cycle_date, 'YYYY')
      ELSE to_char(p_cycle_date, 'DD Mon YYYY')
    END;

    v_tier_mode := CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN 'room'
      WHEN s.competition_type LIKE 'broadcaster_%' THEN 'broadcaster'
      ELSE 'creator'
    END;

    INSERT INTO famo_competitions.cycles(
      series_id, cycle_date, title, timezone, starts_at, ends_at, featured_gift_id, gift_snapshot
    )
    VALUES (
      s.id,
      p_cycle_date,
      s.title || ' · ' || v_label,
      s.timezone,
      first_at,
      last_at,
      NULL,
      '{}'::jsonb
    )
    RETURNING id INTO cid;

    INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to)
    VALUES (cid, v_tier_mode, 1, 1), (cid, v_tier_mode, 2, 2), (cid, v_tier_mode, 3, 3);

    RETURN cid;
  END IF;

  IF s.competition_type = 'weekly_all_gifts' THEN
    INSERT INTO famo_competitions.cycles(
      series_id, cycle_date, title, timezone, starts_at, ends_at, featured_gift_id, gift_snapshot
    )
    VALUES (
      s.id,
      p_cycle_date,
      s.title || ' · ' || to_char(p_cycle_date, 'DD Mon YYYY'),
      s.timezone,
      first_at,
      last_at,
      NULL,
      '{}'::jsonb
    )
    RETURNING id INTO cid;

    INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to)
    VALUES
      (cid, 'sender', 1, 1), (cid, 'sender', 2, 2), (cid, 'sender', 3, 3),
      (cid, 'receiver', 1, 1), (cid, 'receiver', 2, 2), (cid, 'receiver', 3, 3);

    RETURN cid;
  END IF;

  SELECT featured_gift_id INTO previous_gift
  FROM famo_competitions.cycles
  WHERE series_id = p_series
    AND NOT is_trial
    AND starts_at < first_at
    AND state <> 'cancelled'
  ORDER BY starts_at DESC
  LIMIT 1;

  SELECT rotation_order INTO previous_order
  FROM famo_competitions.gift_pool
  WHERE series_id = p_series AND gift_id = previous_gift;

  SELECT g.* INTO chosen
  FROM famo_competitions.gift_pool p
  JOIN public.gift_catalog g ON g.id = p.gift_id
  WHERE p.series_id = p_series
    AND p.enabled
    AND g.is_active
    AND (p_override IS NULL OR g.id = p_override)
  ORDER BY
    CASE
      WHEN p.gift_id = previous_gift THEN 2
      WHEN previous_order IS NULL OR (p.rotation_order, p.gift_id) > (previous_order, previous_gift) THEN 0
      ELSE 1
    END,
    p.rotation_order,
    p.gift_id
  LIMIT 1;

  IF NOT found THEN
    RAISE EXCEPTION 'competition_eligible_gift_required';
  END IF;

  INSERT INTO famo_competitions.cycles(
    series_id, cycle_date, title, timezone, starts_at, ends_at, featured_gift_id, gift_snapshot
  )
  VALUES (
    s.id,
    p_cycle_date,
    s.title || ' · ' || to_char(p_cycle_date, 'DD Mon YYYY'),
    s.timezone,
    first_at,
    last_at,
    chosen.id,
    jsonb_build_object(
      'id', chosen.id,
      'name_en', chosen.name_en,
      'name_ar', COALESCE(chosen.name_ar, chosen.name_en),
      'icon_url', chosen.icon_url,
      'cost', chosen.cost
    )
  )
  RETURNING id INTO cid;

  INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to)
  VALUES (cid, 'sender', 1, 1), (cid, 'sender', 2, 2), (cid, 'sender', 3, 3), (cid, 'sender', 4, 10);

  RETURN cid;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.create_cycle(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_series famo_competitions.series;
  settings famo_competitions.weekly_defaults;
  cid uuid;
  existed boolean;
  base_title text;
  v_date_suffix text;
BEGIN
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM famo_competitions.weekly_defaults WHERE series_id = p_series)
     AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycles WHERE series_id = p_series) THEN
    UPDATE famo_competitions.series SET timezone = 'Europe/Oslo', week_day = 1, start_local = '00:00' WHERE id = p_series;
    INSERT INTO famo_competitions.weekly_defaults(series_id) VALUES (p_series);
  END IF;

  SELECT * INTO settings FROM famo_competitions.weekly_defaults WHERE series_id = p_series;
  IF found THEN
    IF p_cycle_date IS NULL THEN
      RAISE EXCEPTION 'competition_oslo_week_required';
    END IF;
    IF v_series.competition_type IN ('weekly_gift', 'weekly_all_gifts', 'broadcaster_weekly', 'video_creator_weekly') THEN
      IF extract(isodow FROM p_cycle_date) <> 1
         OR NOT EXISTS (
           SELECT 1 FROM famo_competitions.series
           WHERE id = p_series AND timezone = 'Europe/Oslo' AND week_day = 1 AND start_local = time '00:00'
         ) THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSIF v_series.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN
      IF extract(day FROM p_cycle_date) <> 1
         OR NOT EXISTS (
           SELECT 1 FROM famo_competitions.series
           WHERE id = p_series AND timezone = 'Europe/Oslo' AND start_local = time '00:00'
         ) THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSIF v_series.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN
      IF extract(month FROM p_cycle_date) <> 1
         OR extract(day FROM p_cycle_date) <> 1
         OR NOT EXISTS (
           SELECT 1 FROM famo_competitions.series
           WHERE id = p_series AND timezone = 'Europe/Oslo' AND start_local = time '00:00'
         ) THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM famo_competitions.series
        WHERE id = p_series AND timezone = 'Europe/Oslo' AND start_local = time '00:00'
      ) THEN
        RAISE EXCEPTION 'competition_oslo_week_required';
      END IF;
    END IF;
  END IF;

  existed := EXISTS (
    SELECT 1 FROM famo_competitions.cycles
    WHERE series_id = p_series AND NOT is_trial AND cycle_date = p_cycle_date
  );

  cid := famo_competitions.create_cycle_before_defaults(p_series, p_cycle_date, p_override);

  IF NOT existed AND settings.configuration IS NOT NULL THEN
    base_title := COALESCE(
      nullif(btrim(settings.configuration->>'title'), ''),
      CASE v_series.competition_type
        WHEN 'broadcaster_daily' THEN 'Daily Live Broadcasters'
        WHEN 'broadcaster_weekly' THEN 'Weekly Live Broadcasters'
        WHEN 'broadcaster_monthly' THEN 'Monthly Live Broadcasters'
        WHEN 'broadcaster_yearly' THEN 'Yearly Live Broadcasters'
        WHEN 'video_creator_daily' THEN 'Daily Video Creators'
        WHEN 'video_creator_weekly' THEN 'Weekly Video Creators'
        WHEN 'video_creator_monthly' THEN 'Monthly Video Creators'
        WHEN 'video_creator_yearly' THEN 'Yearly Video Creators'
        WHEN 'daily_voice_rooms' THEN 'Daily Voice Rooms Championship'
        WHEN 'weekly_all_gifts' THEN 'Grand All-Gifts Championship'
        ELSE 'Weekly Gift Championship'
      END
    );
    v_date_suffix := CASE
      WHEN v_series.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN to_char(p_cycle_date, 'Mon YYYY')
      WHEN v_series.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN to_char(p_cycle_date, 'YYYY')
      ELSE to_char(p_cycle_date, 'DD Mon YYYY')
    END;

    UPDATE famo_competitions.cycles
    SET title = base_title || ' · ' || v_date_suffix,
        banner = COALESCE(settings.configuration->'banner', '{"image_url":"","alt":""}'::jsonb),
        eligibility_text = COALESCE(settings.configuration->>'eligibility_text', ''),
        leaderboard_display_limit = LEAST(200, GREATEST(50, COALESCE((settings.configuration->>'leaderboard_display_limit')::integer, 50)))
    WHERE id = cid;

    DELETE FROM famo_competitions.reward_tiers WHERE competition_id = cid;
    INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to, rewards)
    SELECT cid, t.mode, t.rank_from, t.rank_to, t.rewards
    FROM jsonb_to_recordset(settings.configuration->'reward_tiers') t(mode text, rank_from integer, rank_to integer, rewards jsonb)
    ORDER BY mode, rank_from;
  END IF;

  RETURN cid;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.publish_cycle_internal(p_cycle_id uuid, p_actor uuid DEFAULT NULL::uuid, p_auto boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_gift public.gift_catalog;
  v_budget bigint := 0;
  v_tiers jsonb;
  v_pub_ctx jsonb;
  v_now timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
  END IF;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_cycle.is_trial THEN
    RAISE EXCEPTION 'competition_trial_not_official';
  END IF;
  IF v_cycle.state <> 'draft' THEN
    RETURN jsonb_build_object('competition_id', v_cycle.id, 'state', v_cycle.state, 'replayed', true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = v_cycle.id) THEN
    RAISE EXCEPTION 'competition_rewards_incomplete';
  END IF;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_budget
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = v_cycle.id AND x->>'kind' = 'coins';

  SELECT coalesce(jsonb_agg(jsonb_build_object('mode', t.mode, 'rank_from', t.rank_from, 'rank_to', t.rank_to, 'rewards', t.rewards) ORDER BY t.mode, t.rank_from), '[]'::jsonb)
    INTO v_tiers
  FROM famo_competitions.reward_tiers t WHERE t.competition_id = v_cycle.id;

  IF v_series.competition_type <> 'weekly_gift' THEN
    UPDATE famo_competitions.cycles
    SET gift_snapshot = '{}'::jsonb
    WHERE id = v_cycle.id AND gift_snapshot IS DISTINCT FROM '{}'::jsonb;

    v_pub_ctx := jsonb_build_object(
      'tiers', v_tiers,
      'competition_type', v_series.competition_type,
      'scoring_unit', CASE
        WHEN v_series.competition_type = 'weekly_all_gifts' THEN 'coins'
        ELSE 'points'
      END
    );
  ELSE
    SELECT * INTO v_gift FROM public.gift_catalog WHERE id = v_cycle.featured_gift_id AND is_active;
    IF NOT found THEN
      RAISE EXCEPTION 'competition_gift_inactive';
    END IF;

    UPDATE famo_competitions.cycles
    SET gift_snapshot = jsonb_build_object(
      'id', v_gift.id,
      'name_en', v_gift.name_en,
      'name_ar', COALESCE(v_gift.name_ar, v_gift.name_en),
      'icon_url', v_gift.icon_url,
      'cost', v_gift.cost
    )
    WHERE id = v_cycle.id;

    v_pub_ctx := jsonb_build_object(
      'tiers', v_tiers,
      'gift_id', v_gift.id,
      'gift_cost', v_gift.cost
    );
  END IF;

  INSERT INTO famo_competitions.official_publications(
    competition_id, actor_id, coins_budget, auto_published, auto_settle, context
  )
  VALUES (
    v_cycle.id, p_actor, v_budget, COALESCE(p_auto, false), true, v_pub_ctx
  )
  ON CONFLICT (competition_id) DO NOTHING;

  INSERT INTO famo_competitions.acceptance_windows(competition_id)
  VALUES (v_cycle.id)
  ON CONFLICT (competition_id) DO NOTHING;

  UPDATE famo_competitions.cycles SET state = 'scheduled' WHERE id = v_cycle.id;

  IF v_cycle.starts_at <= v_now AND v_cycle.ends_at > v_now THEN
    UPDATE famo_competitions.cycles SET state = 'active' WHERE id = v_cycle.id;
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id;
  RETURN jsonb_build_object('competition_id', v_cycle.id, 'state', v_cycle.state, 'coins_budget', v_budget, 'replayed', false);
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.record_winner_achievement_internal(
  p_competition_id uuid, p_mode text, p_user_id uuid, p_rank integer, p_score bigint, p_rewards jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_inserted uuid;
  v_key text;
  v_title_en text;
  v_title_ar text;
BEGIN
  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_competition_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  INSERT INTO famo_competitions.achievement_awards_log(
    competition_id, mode, user_id, rank, score, rewards, cycle_title, cycle_date, gift_snapshot
  )
  VALUES (
    p_competition_id, p_mode, p_user_id, p_rank, p_score, COALESCE(p_rewards, '[]'::jsonb),
    v_cycle.title, v_cycle.cycle_date, v_cycle.gift_snapshot
  )
  ON CONFLICT (competition_id, mode, user_id) DO NOTHING
  RETURNING competition_id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN false;
  END IF;

  v_key := CASE
    WHEN v_series.competition_type LIKE 'broadcaster_%' THEN 'live_broadcasters:' || p_mode
    WHEN v_series.competition_type LIKE 'video_creator_%' THEN 'video_creators:' || p_mode
    ELSE v_series.code || ':' || p_mode
  END;

  IF v_series.competition_type LIKE 'video_creator_%' THEN
    v_title_en := 'Video Creators Champion · Top Creator';
    v_title_ar := 'بطل صناع الفيديو · نجم المحتوى';
  ELSIF v_series.competition_type LIKE 'broadcaster_%' THEN
    v_title_en := 'Live Broadcasters Champion · Top Star';
    v_title_ar := 'بطل مذيعي البث المباشر · نجم التفاعل';
  ELSIF v_series.competition_type = 'daily_voice_rooms' THEN
    v_title_en := 'Daily Voice Rooms Champion · Room Owner';
    v_title_ar := 'بطل الغرف الصوتية اليومية · مدير الغرفة';
  ELSIF v_series.competition_type = 'weekly_all_gifts' THEN
    IF p_mode = 'sender' THEN
      v_title_en := 'Grand All-Gifts Champion · Top Senders';
      v_title_ar := 'بطل الهدايا الشاملة · المُرسلون';
    ELSE
      v_title_en := 'Grand All-Gifts Champion · Top Receivers';
      v_title_ar := 'بطل الهدايا الشاملة · المُستقبلون';
    END IF;
  ELSE
    IF p_mode = 'sender' THEN
      v_title_en := 'Weekly Gift Champion · Top Senders';
      v_title_ar := 'بطل الهدايا الأسبوعية · المُرسلون';
    ELSE
      v_title_en := 'Weekly Gift Champion · Top Receivers';
      v_title_ar := 'بطل الهدايا الأسبوعية · المُستقبلون';
    END IF;
  END IF;

  INSERT INTO public.user_championship_achievements(
    user_id, series_code, competition_type, mode, achievement_key,
    title_en, title_ar, win_count, best_rank,
    gold_count, silver_count, bronze_count, top10_count,
    last_competition_id, last_cycle_title, last_gift_snapshot,
    last_rank, last_score, first_won_at, last_won_at
  )
  VALUES (
    p_user_id, v_series.code, v_series.competition_type, p_mode, v_key,
    v_title_en, v_title_ar, 1, p_rank,
    CASE WHEN p_rank = 1 THEN 1 ELSE 0 END,
    CASE WHEN p_rank = 2 THEN 1 ELSE 0 END,
    CASE WHEN p_rank = 3 THEN 1 ELSE 0 END,
    CASE WHEN p_rank BETWEEN 4 AND 10 THEN 1 ELSE 0 END,
    p_competition_id, v_cycle.title, v_cycle.gift_snapshot,
    p_rank, p_score, clock_timestamp(), clock_timestamp()
  )
  ON CONFLICT (user_id, achievement_key) DO UPDATE SET
    win_count = public.user_championship_achievements.win_count + 1,
    best_rank = LEAST(public.user_championship_achievements.best_rank, EXCLUDED.best_rank),
    gold_count = public.user_championship_achievements.gold_count + EXCLUDED.gold_count,
    silver_count = public.user_championship_achievements.silver_count + EXCLUDED.silver_count,
    bronze_count = public.user_championship_achievements.bronze_count + EXCLUDED.bronze_count,
    top10_count = public.user_championship_achievements.top10_count + EXCLUDED.top10_count,
    last_competition_id = EXCLUDED.last_competition_id,
    last_cycle_title = EXCLUDED.last_cycle_title,
    last_gift_snapshot = EXCLUDED.last_gift_snapshot,
    last_rank = EXCLUDED.last_rank,
    last_score = EXCLUDED.last_score,
    last_won_at = clock_timestamp();

  RETURN true;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.notify_winner_internal(
  p_competition_id uuid, p_mode text, p_user_id uuid, p_rank integer, p_score bigint, p_rewards jsonb, p_actor_id uuid DEFAULT NULL::uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_summary text;
  v_body text;
BEGIN
  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_competition_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;
  v_summary := famo_competitions.format_rewards_summary(p_rewards);

  IF v_series.competition_type LIKE 'video_creator_%' THEN
    v_body := format(
      'Congratulations! You placed #%s in Video Creators Championship "%s" (%s). Credited: %s + Creator Honor Progression.',
      p_rank,
      v_cycle.title,
      COALESCE(to_char(v_cycle.cycle_date, 'YYYY-MM-DD'), to_char(v_cycle.ends_at, 'YYYY-MM-DD')),
      v_summary
    );
  ELSIF v_series.competition_type LIKE 'broadcaster_%' THEN
    v_body := format(
      'Congratulations! You placed #%s in Live Broadcasters Championship "%s" (%s). Credited: %s + Career Honor Progression.',
      p_rank,
      v_cycle.title,
      COALESCE(to_char(v_cycle.cycle_date, 'YYYY-MM-DD'), to_char(v_cycle.ends_at, 'YYYY-MM-DD')),
      v_summary
    );
  ELSIF v_series.competition_type = 'daily_voice_rooms' THEN
    v_body := format(
      'Congratulations! Your Voice Room placed #%s in "%s" (%s). Rewards credited: %s + 24h Room Winner Badge.',
      p_rank,
      v_cycle.title,
      COALESCE(to_char(v_cycle.cycle_date, 'YYYY-MM-DD'), to_char(v_cycle.ends_at, 'YYYY-MM-DD')),
      v_summary
    );
  ELSE
    v_body := format(
      'Congratulations! You placed #%s (%s) in "%s" (%s). Rewards credited: %s.',
      p_rank,
      p_mode,
      v_cycle.title,
      COALESCE(to_char(v_cycle.cycle_date, 'YYYY-MM-DD'), to_char(v_cycle.ends_at, 'YYYY-MM-DD')),
      v_summary
    );
  END IF;

  PERFORM famo_private.send_official_system_notification(
    p_actor_id,
    p_user_id,
    'achievement',
    'competition',
    'Championship Reward Awarded',
    v_body
  );
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.settle_cycle_internal(p_cycle_id uuid, p_actor uuid DEFAULT NULL::uuid, p_mode text DEFAULT 'auto'::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_prior famo_competitions.cycle_settlements;
  v_window famo_competitions.acceptance_windows;
  v_closed timestamptz;
  v_budget bigint := 0;
  v_spent bigint := 0;
  v_grants_count integer := 0;
  v_winners_count integer := 0;
  v_r record;
  v_w record;
  v_p public.profiles;
  v_after_p public.profiles;
  v_gid uuid;
  v_ctx jsonb;
  v_receipt jsonb;
  v_before_coins integer;
  v_after_coins integer;
  v_amount integer;
  v_effective integer;
  v_days integer;
  v_event_id bigint;
  v_existing_award famo_competitions.official_awards;
  v_ach_inserted boolean;
  v_summary jsonb;
  v_horizon text;
  v_track text;
BEGIN
  IF p_mode NOT IN ('auto', 'manual') THEN
    RAISE EXCEPTION 'competition_settlement_mode_invalid';
  END IF;

  PERFORM pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_cycle_id));

  SELECT * INTO v_prior FROM famo_competitions.cycle_settlements WHERE competition_id = p_cycle_id;
  IF found THEN
    RETURN jsonb_build_object(
      'competition_id', p_cycle_id,
      'settled_at', v_prior.settled_at,
      'winner_count', v_prior.winner_count,
      'grant_count', v_prior.grant_count,
      'coins_granted', v_prior.coins_granted,
      'summary', v_prior.summary,
      'replayed', true
    );
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
  END IF;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_cycle.is_trial THEN
    RAISE EXCEPTION 'competition_use_trial_stop';
  END IF;
  IF v_cycle.state NOT IN ('scheduled', 'active', 'settlement_pending') THEN
    RAISE EXCEPTION 'competition_state_invalid';
  END IF;
  IF p_mode = 'auto' AND clock_timestamp() < v_cycle.ends_at THEN
    RAISE EXCEPTION 'competition_not_ended';
  END IF;

  PERFORM famo_competitions.require_staff_policy();

  INSERT INTO famo_competitions.acceptance_windows(competition_id)
  VALUES (p_cycle_id)
  ON CONFLICT (competition_id) DO NOTHING;

  SELECT * INTO STRICT v_window FROM famo_competitions.acceptance_windows WHERE competition_id = p_cycle_id FOR UPDATE;

  IF v_window.closed_at IS NULL THEN
    IF v_series.competition_type = 'daily_voice_rooms' THEN
      INSERT INTO famo_competitions.room_cycle_snapshots(
        competition_id, room_id, owner_user_id, rank, score, is_qualified,
        qualified_speakers, min_qualified_speakers, gift_coins, visitors_count,
        speakers_count, chatters_count, mvp_user_id, mvp_coins,
        room_title, room_avatar_url, public_room_id, room_level, rule_id, last_activity_at
      )
      SELECT
        p_cycle_id, r.room_id, r.owner_user_id, r.rank, r.score, r.is_qualified,
        r.qualified_speakers, r.min_qualified_speakers, r.gift_coins, r.visitors_count,
        r.speakers_count, r.chatters_count, r.mvp_user_id, r.mvp_coins,
        r.room_title, r.room_avatar_url, r.public_room_id, r.room_level, r.rule_id, r.last_activity_at
      FROM famo_competitions.room_activity_ranking(p_cycle_id) r
      ON CONFLICT (competition_id, room_id) DO NOTHING;

      PERFORM 1 FROM public.profiles p0
      WHERE p0.id IN (
        SELECT owner_user_id FROM famo_competitions.room_cycle_snapshots WHERE competition_id = p_cycle_id
      )
      ORDER BY p0.id
      FOR UPDATE;

      INSERT INTO famo_competitions.accepted_results(
        competition_id, mode, user_id, score, rank, last_accepted_at, rule_id
      )
      SELECT
        p_cycle_id, 'room', rs.owner_user_id, rs.score, rs.rank, COALESCE(rs.last_activity_at, v_cycle.ends_at), rs.rule_id
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = p_cycle_id
      ON CONFLICT (competition_id, mode, user_id) DO NOTHING;

    ELSIF v_series.competition_type LIKE 'broadcaster_%' THEN
      INSERT INTO famo_competitions.broadcaster_cycle_snapshots(
        competition_id, host_id, rank, score, is_qualified,
        broadcast_minutes, broadcasts_count, unique_viewers, verified_viewers,
        chatters_count, emoji_reactors, new_followers, pk_wins,
        gift_coins, gift_points, min_broadcast_minutes, min_unique_viewers,
        top_supporter_id, top_supporter_coins, last_broadcast_id, last_channel_id,
        last_broadcast_title, rule_id, last_activity_at
      )
      SELECT
        p_cycle_id, r.host_id, r.rank, r.score, r.is_qualified,
        r.broadcast_minutes, r.broadcasts_count, r.unique_viewers, r.verified_viewers,
        r.chatters_count, r.emoji_reactors, r.new_followers, r.pk_wins,
        r.gift_coins, r.gift_points, r.min_broadcast_minutes, r.min_unique_viewers,
        r.top_supporter_id, r.top_supporter_coins, r.last_broadcast_id, r.last_channel_id,
        r.last_broadcast_title, r.rule_id, r.last_activity_at
      FROM famo_competitions.broadcaster_activity_ranking(p_cycle_id) r
      ON CONFLICT (competition_id, host_id) DO NOTHING;

      PERFORM 1 FROM public.profiles p0
      WHERE p0.id IN (
        SELECT host_id FROM famo_competitions.broadcaster_cycle_snapshots WHERE competition_id = p_cycle_id
      )
      ORDER BY p0.id
      FOR UPDATE;

      INSERT INTO famo_competitions.accepted_results(
        competition_id, mode, user_id, score, rank, last_accepted_at, rule_id
      )
      SELECT
        p_cycle_id, 'broadcaster', bs.host_id, bs.score, bs.rank, COALESCE(bs.last_activity_at, v_cycle.ends_at), bs.rule_id
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = p_cycle_id
      ON CONFLICT (competition_id, mode, user_id) DO NOTHING;

    ELSIF v_series.competition_type LIKE 'video_creator_%' THEN
      INSERT INTO famo_competitions.creator_cycle_snapshots(
        competition_id, creator_id, rank, score, is_qualified,
        videos_count, unique_engagers, completed_views, unique_views,
        likes_count, comments_count, saves_count, shares_count,
        gift_coins, gift_points, min_videos_count, min_unique_engagers,
        top_video_id, top_video_thumb, top_video_caption, top_video_views,
        top_supporter_id, top_supporter_coins, rule_id, last_activity_at
      )
      SELECT
        p_cycle_id, r.creator_id, r.rank, r.score, r.is_qualified,
        r.videos_count, r.unique_engagers, r.completed_views, r.unique_views,
        r.likes_count, r.comments_count, r.saves_count, r.shares_count,
        r.gift_coins, r.gift_points, r.min_videos_count, r.min_unique_engagers,
        r.top_video_id, r.top_video_thumb, r.top_video_caption, r.top_video_views,
        r.top_supporter_id, r.top_supporter_coins, r.rule_id, r.last_activity_at
      FROM famo_competitions.creator_activity_ranking(p_cycle_id) r
      ON CONFLICT (competition_id, creator_id) DO NOTHING;

      PERFORM 1 FROM public.profiles p0
      WHERE p0.id IN (
        SELECT creator_id FROM famo_competitions.creator_cycle_snapshots WHERE competition_id = p_cycle_id
      )
      ORDER BY p0.id
      FOR UPDATE;

      INSERT INTO famo_competitions.accepted_results(
        competition_id, mode, user_id, score, rank, last_accepted_at, rule_id
      )
      SELECT
        p_cycle_id, 'creator', cs.creator_id, cs.score, cs.rank, COALESCE(cs.last_activity_at, v_cycle.ends_at), cs.rule_id
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = p_cycle_id
      ON CONFLICT (competition_id, mode, user_id) DO NOTHING;
    ELSE
      PERFORM 1 FROM public.profiles p0
      WHERE p0.id IN (
        SELECT sender_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = p_cycle_id
        UNION
        SELECT recipient_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = p_cycle_id
      )
      ORDER BY p0.id
      FOR UPDATE;

      INSERT INTO famo_competitions.accepted_results
      SELECT p_cycle_id, 'sender', x.* FROM famo_competitions.accepted_ranking(p_cycle_id, 'sender') x
      UNION ALL
      SELECT p_cycle_id, 'receiver', x.* FROM famo_competitions.accepted_ranking(p_cycle_id, 'receiver') x
      ON CONFLICT (competition_id, mode, user_id) DO NOTHING;
    END IF;

    v_closed := clock_timestamp();
    UPDATE famo_competitions.acceptance_windows SET closed_at = v_closed WHERE competition_id = p_cycle_id;
  ELSE
    v_closed := v_window.closed_at;
  END IF;

  -- Issue 24h Room Winner Badges for qualified Top 3 Voice Rooms
  IF v_series.competition_type = 'daily_voice_rooms' THEN
    INSERT INTO public.room_daily_winner_badges(
      competition_id, room_id, owner_user_id, rank, score, cycle_date, awarded_at, expires_at
    )
    SELECT
      p_cycle_id,
      rs.room_id,
      rs.owner_user_id,
      rs.rank::smallint,
      rs.score,
      v_cycle.cycle_date,
      v_closed,
      v_closed + interval '24 hours'
    FROM famo_competitions.room_cycle_snapshots rs
    WHERE rs.competition_id = p_cycle_id
      AND rs.is_qualified = true
      AND rs.rule_id IS NOT NULL
      AND rs.rank BETWEEN 1 AND 3
    ON CONFLICT (competition_id, room_id) DO NOTHING;
  END IF;

  SELECT GREATEST(
    COALESCE((SELECT op.coins_budget FROM famo_competitions.official_publications op WHERE op.competition_id = p_cycle_id), 0),
    COALESCE((
      SELECT sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint)
      FROM famo_competitions.reward_tiers t
      CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
      WHERE t.competition_id = p_cycle_id AND x->>'kind' = 'coins'
    ), 0)
  ) INTO v_budget;

  FOR v_r IN
    SELECT a.mode, a.user_id, a.rule_id, a.rank, a.score, a.last_accepted_at, n.ordinal::integer AS ordinal, n.reward
    FROM famo_competitions.accepted_results a
    JOIN famo_competitions.reward_tiers t
      ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
    CROSS JOIN LATERAL jsonb_array_elements(t.rewards) WITH ORDINALITY n(reward, ordinal)
    WHERE a.competition_id = p_cycle_id
      AND a.rule_id IS NOT NULL
    ORDER BY a.user_id, a.mode, n.ordinal
  LOOP
    SELECT * INTO v_existing_award
    FROM famo_competitions.official_awards oa
    WHERE oa.competition_id = p_cycle_id
      AND oa.mode = v_r.mode
      AND oa.user_id = v_r.user_id
      AND oa.rule_id = v_r.rule_id
      AND oa.reward_ordinal = v_r.ordinal;

    IF found THEN
      v_grants_count := v_grants_count + 1;
      IF v_r.reward->>'kind' = 'coins' THEN
        v_spent := v_spent + (v_r.reward->>'amount')::integer;
      END IF;
      CONTINUE;
    END IF;

    IF NOT staff_fairness_lab.non_level_competitive_eligible(v_r.user_id, v_r.last_accepted_at) THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_p FROM public.profiles WHERE id = v_r.user_id FOR UPDATE;
    IF NOT found THEN CONTINUE; END IF;
    PERFORM 1 FROM auth.users WHERE id = v_r.user_id AND deleted_at IS NULL FOR SHARE;
    IF NOT found THEN CONTINUE; END IF;

    v_gid := gen_random_uuid();
    v_ctx := jsonb_build_object(
      'competition_id', p_cycle_id,
      'mode', v_r.mode,
      'user_id', v_r.user_id,
      'rule_id', v_r.rule_id,
      'reward_ordinal', v_r.ordinal,
      'rank', v_r.rank::text,
      'score', v_r.score::text,
      'closed_at', v_closed,
      'reward', v_r.reward,
      'contract_version', 'gift_acceptance_v1'
    );

    IF v_r.reward->>'kind' = 'coins' THEN
      v_amount := (v_r.reward->>'amount')::integer;
      IF v_amount <= 0 OR v_spent + v_amount > v_budget THEN
        RAISE EXCEPTION 'competition_reward_budget_exhausted';
      END IF;
      PERFORM public.ensure_wallet(v_r.user_id);
      SELECT coins INTO STRICT v_before_coins FROM public.wallets WHERE user_id = v_r.user_id FOR UPDATE;
      PERFORM public.add_reward(
        v_r.user_id,
        v_amount,
        0,
        'competition_reward',
        jsonb_build_object(
          'competition_id', p_cycle_id,
          'grant_id', v_gid,
          'coins', v_amount,
          'mode', v_r.mode,
          'rank', v_r.rank,
          'funding', 'system_promotional'
        )
      );
      SELECT coins INTO STRICT v_after_coins FROM public.wallets WHERE user_id = v_r.user_id;
      IF v_after_coins::bigint <> v_before_coins::bigint + v_amount THEN
        RAISE EXCEPTION 'competition_reward_coins_postcondition_failed';
      END IF;

      INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_r.user_id,
        'competition_reward',
        v_amount,
        v_cycle.title || ' reward (#' || v_r.rank || ' ' || v_r.mode || ')',
        jsonb_build_object(
          'competition_id', p_cycle_id,
          'grant_id', v_gid,
          'mode', v_r.mode,
          'rank', v_r.rank,
          'funding', 'system_promotional',
          'actor_id', p_actor,
          'settlement_mode', p_mode
        )
      )
      RETURNING id INTO v_event_id;

      v_spent := v_spent + v_amount;
      v_receipt := jsonb_build_object(
        'kind', 'coins',
        'coins', v_amount,
        'before_coins', v_before_coins,
        'after_coins', v_after_coins,
        'wallet_event_id', v_event_id::text
      );
    ELSIF v_r.reward->>'kind' = 'vip' THEN
      v_days := (v_r.reward->>'days')::integer;
      v_effective := (v_r.reward->>'tier')::integer;
      IF v_p.is_vip AND v_p.vip_until IS NOT NULL AND v_p.vip_until > clock_timestamp() THEN
        v_effective := greatest(coalesce(v_p.vip_number, 1), v_effective);
      END IF;

      UPDATE public.profiles
      SET is_vip = true,
          plan = 'vip',
          vip_number = v_effective,
          vip_until = (CASE WHEN is_vip = true AND vip_until > clock_timestamp() THEN vip_until ELSE clock_timestamp() END)
                      + make_interval(days => v_days)
      WHERE id = v_r.user_id
      RETURNING * INTO STRICT v_after_p;

      IF v_after_p.vip_number <> v_effective OR NOT v_after_p.is_vip OR v_after_p.vip_until IS NULL THEN
        RAISE EXCEPTION 'competition_reward_vip_postcondition_failed';
      END IF;

      v_receipt := jsonb_build_object(
        'kind', 'vip',
        'effective_tier', v_effective,
        'days', v_days,
        'before_expiry', v_p.vip_until,
        'after_expiry', v_after_p.vip_until
      );
    ELSIF v_r.reward->>'kind' = 'honor_stars' THEN
      v_track := COALESCE(
        v_r.reward->>'track',
        CASE WHEN v_series.competition_type LIKE 'video_creator_%' THEN 'video_creator' ELSE 'broadcaster' END
      );
      v_horizon := COALESCE(
        v_r.reward->>'horizon',
        CASE
          WHEN v_series.competition_type IN ('broadcaster_daily', 'video_creator_daily') THEN 'daily'
          WHEN v_series.competition_type IN ('broadcaster_weekly', 'video_creator_weekly') THEN 'weekly'
          WHEN v_series.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN 'monthly'
          ELSE 'yearly'
        END
      );
      v_receipt := famo_competitions.grant_career_honor_stars(
        p_cycle_id,
        v_r.user_id,
        v_track,
        v_horizon,
        v_r.rank::integer,
        (v_r.reward->>'stars')::integer,
        v_cycle.cycle_date
      );
    ELSIF v_r.reward->>'kind' IN ('accessory', 'profile_frame', 'title_badge', 'vehicle') THEN
      v_receipt := famo_private.grant_competition_cosmetic_internal(v_ctx);
    ELSE
      RAISE EXCEPTION 'competition_reward_adapter_unavailable';
    END IF;

    INSERT INTO famo_competitions.official_awards(
      grant_id, competition_id, mode, user_id, rule_id, reward_ordinal,
      rank, score, reward, context, receipt, granted_at
    )
    VALUES (
      v_gid, p_cycle_id, v_r.mode, v_r.user_id, v_r.rule_id, v_r.ordinal,
      v_r.rank, v_r.score, v_r.reward, v_ctx,
      v_receipt || jsonb_build_object('actor_id', p_actor, 'settlement_mode', p_mode),
      clock_timestamp()
    );
    v_grants_count := v_grants_count + 1;
  END LOOP;

  FOR v_w IN
    SELECT a.mode, a.user_id, a.rank::integer AS rank, a.score, t.rewards
    FROM famo_competitions.accepted_results a
    JOIN famo_competitions.reward_tiers t
      ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
    WHERE a.competition_id = p_cycle_id
      AND a.rule_id IS NOT NULL
      AND staff_fairness_lab.non_level_competitive_eligible(a.user_id, a.last_accepted_at)
    ORDER BY a.mode, a.rank
  LOOP
    v_winners_count := v_winners_count + 1;
    v_ach_inserted := famo_competitions.record_winner_achievement_internal(
      p_cycle_id, v_w.mode, v_w.user_id, v_w.rank, v_w.score, v_w.rewards
    );
    IF v_ach_inserted THEN
      PERFORM famo_competitions.notify_winner_internal(
        p_cycle_id, v_w.mode, v_w.user_id, v_w.rank, v_w.score, v_w.rewards, p_actor
      );
    END IF;
  END LOOP;

  v_summary := jsonb_build_object(
    'grant_count', v_grants_count,
    'winner_count', v_winners_count,
    'coins_granted', v_spent::text,
    'coins_budget', v_budget::text,
    'rewards_granted', true,
    'closed_at', v_closed,
    'completed_at', clock_timestamp(),
    'mode', p_mode
  );

  INSERT INTO famo_competitions.cycle_settlements(
    competition_id, settled_at, actor_id, mode, winner_count, grant_count, coins_granted, coins_budget, summary
  )
  VALUES (
    p_cycle_id, clock_timestamp(), p_actor, p_mode, v_winners_count, v_grants_count, v_spent, v_budget, v_summary
  );

  IF v_cycle.state <> 'settlement_pending' THEN
    UPDATE famo_competitions.cycles SET state = 'settlement_pending' WHERE id = p_cycle_id;
  END IF;
  UPDATE famo_competitions.cycles SET state = 'settled' WHERE id = p_cycle_id;

  RETURN jsonb_build_object(
    'competition_id', p_cycle_id,
    'settled_at', clock_timestamp(),
    'winner_count', v_winners_count,
    'grant_count', v_grants_count,
    'coins_granted', v_spent,
    'summary', v_summary,
    'replayed', false
  );
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.automation_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_locked boolean;
  v_now timestamptz := clock_timestamp();
  v_activated integer := 0;
  v_settled integer := 0;
  v_created integer := 0;
  v_published integer := 0;
  v_errors text[] := ARRAY[]::text[];
  v_row record;
  v_series famo_competitions.series;
  v_defaults famo_competitions.weekly_defaults;
  v_monday date;
  v_today date;
  v_month_start date;
  v_year_start date;
  v_target_date date;
  v_end_ts timestamptz;
  v_offset integer;
  v_max_offset integer;
  v_cid uuid;
  v_existing famo_competitions.cycles;
  v_pub jsonb;
BEGIN
  v_locked := pg_try_advisory_xact_lock(hashtextextended('famo_competitions_automation_tick', 918273));
  IF NOT v_locked THEN
    RETURN jsonb_build_object('skipped', true, 'reason', 'lock_busy');
  END IF;

  -- Phase A: Activate due scheduled official cycles whose window is now open
  FOR v_row IN
    SELECT c.id
    FROM famo_competitions.cycles c
    JOIN famo_competitions.official_publications op ON op.competition_id = c.id
    WHERE NOT c.is_trial
      AND c.state = 'scheduled'
      AND c.starts_at <= v_now
      AND c.ends_at > v_now
    ORDER BY c.starts_at ASC
    FOR UPDATE OF c SKIP LOCKED
  LOOP
    UPDATE famo_competitions.cycles SET state = 'active' WHERE id = v_row.id;
    v_activated := v_activated + 1;
  END LOOP;

  -- Phase B: Auto-freeze & auto-settle ended official cycles
  FOR v_row IN
    SELECT c.id
    FROM famo_competitions.cycles c
    JOIN famo_competitions.official_publications op ON op.competition_id = c.id
    WHERE NOT c.is_trial
      AND op.auto_settle = true
      AND c.state IN ('scheduled', 'active', 'settlement_pending')
      AND c.ends_at <= v_now
    ORDER BY c.ends_at ASC
  LOOP
    BEGIN
      PERFORM famo_competitions.settle_cycle_internal(v_row.id, NULL, 'auto');
      v_settled := v_settled + 1;
    EXCEPTION WHEN OTHERS THEN
      v_errors := array_append(v_errors, 'settle(' || v_row.id::text || '): ' || SQLERRM);
    END;
  END LOOP;

  -- Phase C: Auto-create & auto-publish upcoming cycles per series cadence
  v_today := (v_now AT TIME ZONE 'Europe/Oslo')::date;
  v_monday := date_trunc('week', v_now AT TIME ZONE 'Europe/Oslo')::date;
  v_month_start := date_trunc('month', v_now AT TIME ZONE 'Europe/Oslo')::date;
  v_year_start := date_trunc('year', v_now AT TIME ZONE 'Europe/Oslo')::date;

  FOR v_series IN
    SELECT * FROM famo_competitions.series ORDER BY code ASC
  LOOP
    SELECT * INTO v_defaults FROM famo_competitions.weekly_defaults WHERE series_id = v_series.id;
    IF NOT found OR COALESCE(v_defaults.launch_enabled, false) IS NOT TRUE OR v_defaults.configuration IS NULL THEN
      CONTINUE;
    END IF;

    v_max_offset := CASE v_series.competition_type
      WHEN 'daily_voice_rooms' THEN 3
      WHEN 'broadcaster_daily' THEN 2
      WHEN 'broadcaster_weekly' THEN 2
      WHEN 'broadcaster_monthly' THEN 1
      WHEN 'broadcaster_yearly' THEN 0
      WHEN 'video_creator_daily' THEN 2
      WHEN 'video_creator_weekly' THEN 2
      WHEN 'video_creator_monthly' THEN 1
      WHEN 'video_creator_yearly' THEN 0
      ELSE 4
    END;

    FOR v_offset IN 0..v_max_offset LOOP
      IF v_series.competition_type IN ('daily_voice_rooms', 'broadcaster_daily', 'video_creator_daily') THEN
        v_target_date := v_today + v_offset;
        v_end_ts := (v_target_date + 1 + time '00:00') AT TIME ZONE 'Europe/Oslo';
      ELSIF v_series.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN
        v_target_date := (v_month_start + make_interval(months => v_offset))::date;
        v_end_ts := (((v_target_date + interval '1 month')::date) + time '00:00') AT TIME ZONE 'Europe/Oslo';
      ELSIF v_series.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN
        v_target_date := (v_year_start + make_interval(years => v_offset))::date;
        v_end_ts := (((v_target_date + interval '1 year')::date) + time '00:00') AT TIME ZONE 'Europe/Oslo';
      ELSE
        v_target_date := v_monday + (v_offset * 7);
        v_end_ts := (v_target_date + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo';
      END IF;

      IF v_end_ts <= v_now THEN
        CONTINUE;
      END IF;

      SELECT * INTO v_existing
      FROM famo_competitions.cycles c
      WHERE c.series_id = v_series.id
        AND NOT c.is_trial
        AND c.cycle_date = v_target_date;

      IF NOT found THEN
        BEGIN
          v_cid := famo_competitions.create_cycle(v_series.id, v_target_date, NULL);
          v_created := v_created + 1;
          SELECT * INTO v_existing FROM famo_competitions.cycles WHERE id = v_cid;
        EXCEPTION WHEN OTHERS THEN
          v_errors := array_append(v_errors, v_series.code || ':create(' || v_target_date::text || '): ' || SQLERRM);
          CONTINUE;
        END;
      END IF;

      IF v_existing.id IS NOT NULL AND v_existing.state = 'draft' AND v_existing.cancellation_reason IS NULL THEN
        BEGIN
          v_pub := famo_competitions.publish_cycle_internal(v_existing.id, NULL, true);
          IF NOT COALESCE((v_pub->>'replayed')::boolean, false) THEN
            v_published := v_published + 1;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_errors := array_append(v_errors, v_series.code || ':publish(' || v_existing.id::text || '): ' || SQLERRM);
        END;
      END IF;
    END LOOP;
  END LOOP;

  IF v_activated > 0 OR v_settled > 0 OR v_created > 0 OR v_published > 0 OR array_length(v_errors, 1) > 0 THEN
    INSERT INTO famo_competitions.automation_runs(activated_count, settled_count, created_count, published_count, error_text)
    VALUES (v_activated, v_settled, v_created, v_published, nullif(array_to_string(v_errors, ' | '), ''));
  END IF;

  RETURN jsonb_build_object(
    'activated', v_activated,
    'settled', v_settled,
    'created', v_created,
    'published', v_published,
    'errors', to_jsonb(v_errors)
  );
END
$function$;

-- =====================================================================
-- 5. Target Economics v2 for Broadcasters & Video Creators
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.cycle_target(p_cycle uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  s famo_competitions.series;
  price numeric;
  gems numeric;
  family_gems numeric;
  coin_rate numeric;
  wholesale_coin_rate numeric;
  gem_rate numeric;
  prizes numeric;
  prize_usd numeric;
  gross numeric;
  host_reserve numeric;
  agency_reserve numeric;
  reserve numeric;
  net numeric;
  net_standard numeric;
  target numeric;
  target_standard numeric;
  sent_qty bigint := 0;
  circulated_coins bigint := 0;
  circulated_gems numeric := 0;
  circulated_family_gems numeric := 0;
  sent_gross_usd numeric := 0;
  sent_host_usd numeric := 0;
  sent_agency_usd numeric := 0;
  sent_net_usd numeric := 0;
  net_balance_usd numeric := 0;
  v_status text;
  v_profit_status text;
  v_qual_rooms integer := 0;
  v_qual_broadcasters integer := 0;
  v_active_broadcasters integer := 0;
  v_qual_creators integer := 0;
  v_active_creators integer := 0;
BEGIN
  SELECT * INTO c FROM famo_competitions.cycles WHERE id = p_cycle;
  IF NOT found THEN
    RETURN NULL;
  END IF;
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = c.series_id;

  SELECT sum(price_usd) / nullif(sum(base_coins + bonus_coins), 0)
    INTO coin_rate
  FROM public.coin_packages
  WHERE is_active = true;

  wholesale_coin_rate := public.get_usd_per_coin_from_packages();
  IF coin_rate IS NULL OR coin_rate <= 0 THEN
    coin_rate := wholesale_coin_rate;
  END IF;

  SELECT max(payout_usd / min_gems)
    INTO gem_rate
  FROM public.agency_payout_tiers
  WHERE is_active AND min_gems > 0 AND payout_usd >= 0;

  SELECT coalesce(sum((r->>'amount')::numeric * (t.rank_to - t.rank_from + 1)), 0)
    INTO prizes
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) r
  WHERE t.competition_id = c.id AND r->>'kind' = 'coins';

  IF s.competition_type = 'daily_voice_rooms' THEN
    SELECT
      coalesce(sum(COALESCE(e.quantity, 1)), 0)::bigint,
      coalesce(sum(e.coins_spent), 0)::bigint,
      coalesce(sum(COALESCE(e.gems_awarded, 0)), 0),
      coalesce(sum(ceil(COALESCE(e.gems_awarded, 0) * 0.20)), 0)
    INTO sent_qty, circulated_coins, circulated_gems, circulated_family_gems
    FROM public.live_room_gift_events e
    JOIN public.live_rooms lr ON lr.id = e.room_id
    WHERE e.created_at >= c.starts_at
      AND e.created_at < c.ends_at
      AND e.coins_spent > 0
      AND e.sender_id <> e.receiver_id
      AND lr.is_active = true
      AND lr.visibility = 'public'
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.room_cycle_snapshots rs WHERE rs.competition_id = c.id) THEN
      SELECT count(*) FILTER (WHERE rs.is_qualified)::integer
      INTO v_qual_rooms
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = c.id;
    ELSE
      SELECT count(*) FILTER (WHERE r.is_qualified)::integer
      INTO v_qual_rooms
      FROM famo_competitions.room_activity_ranking(c.id) r;
    END IF;
  ELSIF s.competition_type LIKE 'broadcaster_%' THEN
    SELECT
      count(bge.id)::bigint,
      coalesce(sum(sg.coins_spent), 0)::bigint,
      coalesce(sum(COALESCE(sg.gems_awarded, 0)), 0),
      coalesce(sum(ceil(COALESCE(sg.gems_awarded, 0) * 0.20)), 0)
    INTO sent_qty, circulated_coins, circulated_gems, circulated_family_gems
    FROM famo_private.broadcast_gift_events bge
    JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    WHERE b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND bge.created_at >= c.starts_at
      AND bge.created_at < c.ends_at
      AND sg.coins_spent > 0
      AND bge.sender_id <> bge.recipient_id
      AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.broadcaster_cycle_snapshots bs WHERE bs.competition_id = c.id) THEN
      SELECT count(*)::integer, count(*) FILTER (WHERE bs.is_qualified)::integer
      INTO v_active_broadcasters, v_qual_broadcasters
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = c.id;
    ELSE
      SELECT count(*)::integer, count(*) FILTER (WHERE r.is_qualified)::integer
      INTO v_active_broadcasters, v_qual_broadcasters
      FROM famo_competitions.broadcaster_activity_ranking(c.id) r;
    END IF;
  ELSIF s.competition_type LIKE 'video_creator_%' THEN
    SELECT
      count(pg.id)::bigint,
      coalesce(sum(pg.coins_spent), 0)::bigint,
      coalesce(sum(COALESCE(pg.gems_awarded, 0)), 0),
      coalesce(sum(ceil(COALESCE(pg.gems_awarded, 0) * 0.20)), 0)
    INTO sent_qty, circulated_coins, circulated_gems, circulated_family_gems
    FROM public.post_gifts pg
    JOIN public.posts p ON p.id = pg.post_id
    WHERE p.type = 'video'
      AND p.is_public = true
      AND p.is_active = true
      AND COALESCE(p.content_kind, 'moment') <> 'story'
      AND p.repost_of IS NULL
      AND pg.created_at >= c.starts_at
      AND pg.created_at < c.ends_at
      AND pg.coins_spent > 0
      AND pg.sender_id <> p.user_id
      AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.creator_cycle_snapshots cs WHERE cs.competition_id = c.id) THEN
      SELECT count(*)::integer, count(*) FILTER (WHERE cs.is_qualified)::integer
      INTO v_active_creators, v_qual_creators
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = c.id;
    ELSE
      SELECT count(*)::integer, count(*) FILTER (WHERE r.is_qualified)::integer
      INTO v_active_creators, v_qual_creators
      FROM famo_competitions.creator_activity_ranking(c.id) r;
    END IF;
  ELSE
    SELECT
      coalesce(sum(e.quantity), 0)::bigint,
      coalesce(sum(e.coin_value), 0)::bigint,
      coalesce(sum(coalesce(g.gems_awarded, 0) * e.quantity), 0),
      coalesce(sum(ceil(coalesce(g.gems_awarded, 0) * 0.20) * e.quantity), 0)
    INTO sent_qty, circulated_coins, circulated_gems, circulated_family_gems
    FROM famo_competitions.accepted_gift_entries e
    LEFT JOIN public.gift_catalog g ON g.id = e.gift_id
    WHERE e.competition_id = c.id;
  END IF;

  IF coin_rate IS NULL OR coin_rate <= 0 OR gem_rate IS NULL THEN
    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'status', CASE
        WHEN (s.competition_type LIKE 'broadcaster_%' OR s.competition_type LIKE 'video_creator_%') AND prizes = 0 THEN 'honors_only'
        ELSE 'unavailable'
      END,
      'competition_type', s.competition_type,
      'prize_coins', prizes::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text,
      'qualified_rooms_count', v_qual_rooms,
      'qualified_broadcasters_count', v_qual_broadcasters,
      'active_broadcasters_count', v_active_broadcasters,
      'qualified_creators_count', v_qual_creators,
      'active_creators_count', v_active_creators,
      'coins_enabled', (prizes > 0)
    );
  END IF;

  prize_usd := prizes * coin_rate;

  IF s.competition_type <> 'weekly_gift' OR c.featured_gift_id IS NULL THEN
    sent_gross_usd := circulated_coins * coin_rate;
    sent_host_usd := circulated_gems * gem_rate;
    sent_agency_usd := circulated_family_gems * gem_rate;
    sent_net_usd := sent_gross_usd - (sent_host_usd + sent_agency_usd);
    net_balance_usd := sent_net_usd - prize_usd;
    v_profit_status := CASE
      WHEN prizes = 0 THEN 'zero_coin_prizes'
      WHEN net_balance_usd >= 0 THEN 'covered_profit'
      ELSE 'expense_gap'
    END;

    v_status := CASE
      WHEN (s.competition_type LIKE 'broadcaster_%' OR s.competition_type LIKE 'video_creator_%') AND prizes = 0 THEN 'honors_only'
      WHEN prizes = 0 THEN 'no_coin_prizes'
      ELSE 'volume_only'
    END;

    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'competition_type', s.competition_type,
      'status', v_status,
      'profit_status', v_profit_status,
      'gift_id', NULL,
      'prize_coins', prizes::text,
      'prize_value_usd', prize_usd::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text,
      'qualified_rooms_count', v_qual_rooms,
      'qualified_broadcasters_count', v_qual_broadcasters,
      'active_broadcasters_count', v_active_broadcasters,
      'qualified_creators_count', v_qual_creators,
      'active_creators_count', v_active_creators,
      'coins_enabled', (prizes > 0),
      'usd_per_coin', coin_rate::text,
      'wholesale_usd_per_coin', wholesale_coin_rate::text,
      'max_usd_per_gem', gem_rate::text,
      'sent_gross_usd', sent_gross_usd::text,
      'sent_withdrawal_usd', sent_host_usd::text,
      'sent_agency_usd', sent_agency_usd::text,
      'sent_net_profit_usd', sent_net_usd::text,
      'net_balance_usd', net_balance_usd::text,
      'coin_rate_source', 'user_coin_packages',
      'all_family_eligible', true
    );
  END IF;

  price := COALESCE(nullif(c.gift_snapshot->>'cost', '')::numeric, (SELECT g0.cost FROM public.gift_catalog g0 WHERE g0.id = c.featured_gift_id));
  SELECT g.gems_awarded INTO gems FROM public.gift_catalog g WHERE g.id = c.featured_gift_id;

  IF price IS NULL OR price <= 0 OR gems IS NULL OR gems < 0 THEN
    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'status', 'unavailable',
      'competition_type', s.competition_type,
      'gift_id', c.featured_gift_id::text,
      'prize_coins', prizes::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text
    );
  END IF;

  family_gems := ceil(gems * 0.20);
  gross := price * coin_rate;
  host_reserve := gems * gem_rate;
  agency_reserve := family_gems * gem_rate;
  reserve := (gems + family_gems) * gem_rate;
  net := gross - reserve;
  net_standard := gross - host_reserve;

  target := CASE WHEN net > 0 AND prizes > 0 THEN ceil(prize_usd / net) WHEN prizes = 0 THEN 0 ELSE NULL END;
  target_standard := CASE WHEN net_standard > 0 AND prizes > 0 THEN ceil(prize_usd / net_standard) WHEN prizes = 0 THEN 0 ELSE NULL END;

  sent_gross_usd := sent_qty * gross;
  sent_host_usd := sent_qty * host_reserve;
  sent_agency_usd := sent_qty * agency_reserve;
  sent_net_usd := sent_qty * net;
  net_balance_usd := sent_net_usd - prize_usd;

  v_status := CASE
    WHEN prizes = 0 THEN 'no_coin_prizes'
    WHEN net <= 0 THEN 'non_positive_margin'
    ELSE 'ready'
  END;

  v_profit_status := CASE
    WHEN prizes = 0 THEN 'zero_coin_prizes'
    WHEN net <= 0 THEN 'negative_margin_expense'
    WHEN net_balance_usd >= 0 THEN 'covered_profit'
    ELSE 'expense_gap'
  END;

  RETURN jsonb_build_object(
    'version', 'economics-v2',
    'competition_type', s.competition_type,
    'status', v_status,
    'profit_status', v_profit_status,
    'gift_id', c.featured_gift_id::text,
    'gift_price_coins', price::text,
    'prize_coins', prizes::text,
    'prize_value_usd', prize_usd::text,
    'gift_gems', gems::text,
    'family_reserve_gems', family_gems::text,
    'usd_per_coin', coin_rate::text,
    'wholesale_usd_per_coin', wholesale_coin_rate::text,
    'max_usd_per_gem', gem_rate::text,
    'gross_usd_per_gift', gross::text,
    'host_withdrawal_usd_per_gift', host_reserve::text,
    'agency_reserve_usd_per_gift', agency_reserve::text,
    'withdrawal_reserve_usd_per_gift', reserve::text,
    'net_usd_per_gift', net::text,
    'net_usd_standard_per_gift', net_standard::text,
    'target_gifts', target::text,
    'target_gifts_standard', target_standard::text,
    'sent_gifts', sent_qty::text,
    'circulated_coins', circulated_coins::text,
    'sent_gross_usd', sent_gross_usd::text,
    'sent_withdrawal_usd', sent_host_usd::text,
    'sent_agency_usd', sent_agency_usd::text,
    'sent_net_profit_usd', sent_net_usd::text,
    'net_balance_usd', net_balance_usd::text,
    'coin_rate_source', 'user_coin_packages',
    'gem_basis', 'current_catalog',
    'all_family_eligible', true
  );
END
$function$;

-- =====================================================================
-- 6. Public Read APIs & Leaderboard for Video Creators
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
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
    'accepted_gift_quantity', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        SELECT coalesce(sum(COALESCE(e.quantity, 1)), 0)::text
        FROM public.live_room_gift_events e
        WHERE e.created_at >= c.starts_at
          AND e.created_at < c.ends_at
          AND e.coins_spent > 0
          AND e.sender_id <> e.receiver_id
          AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        SELECT count(bge.id)::text
        FROM famo_private.broadcast_gift_events bge
        JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
        JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
        WHERE b.visibility = 'public'
          AND NOT COALESCE(b.qa_test, false)
          AND bge.created_at >= c.starts_at
          AND bge.created_at < c.ends_at
          AND sg.coins_spent > 0
          AND bge.sender_id <> bge.recipient_id
          AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at)
      )
      WHEN s.competition_type LIKE 'video_creator_%' THEN (
        SELECT count(pg.id)::text
        FROM public.post_gifts pg
        JOIN public.posts p ON p.id = pg.post_id
        WHERE p.type = 'video'
          AND p.is_public = true
          AND p.is_active = true
          AND COALESCE(p.content_kind, 'moment') <> 'story'
          AND p.repost_of IS NULL
          AND pg.created_at >= c.starts_at
          AND pg.created_at < c.ends_at
          AND pg.coins_spent > 0
          AND pg.sender_id <> p.user_id
          AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at)
      )
      ELSE (
        SELECT coalesce(sum(e.quantity), 0)::text
        FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id
      )
    END,
    'accepted_coin_volume', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        SELECT coalesce(sum(e.coins_spent), 0)::text
        FROM public.live_room_gift_events e
        WHERE e.created_at >= c.starts_at
          AND e.created_at < c.ends_at
          AND e.coins_spent > 0
          AND e.sender_id <> e.receiver_id
          AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        SELECT coalesce(sum(sg.coins_spent), 0)::text
        FROM famo_private.broadcast_gift_events bge
        JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
        JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
        WHERE b.visibility = 'public'
          AND NOT COALESCE(b.qa_test, false)
          AND bge.created_at >= c.starts_at
          AND bge.created_at < c.ends_at
          AND sg.coins_spent > 0
          AND bge.sender_id <> bge.recipient_id
          AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at)
      )
      WHEN s.competition_type LIKE 'video_creator_%' THEN (
        SELECT coalesce(sum(pg.coins_spent), 0)::text
        FROM public.post_gifts pg
        JOIN public.posts p ON p.id = pg.post_id
        WHERE p.type = 'video'
          AND p.is_public = true
          AND p.is_active = true
          AND COALESCE(p.content_kind, 'moment') <> 'story'
          AND p.repost_of IS NULL
          AND pg.created_at >= c.starts_at
          AND pg.created_at < c.ends_at
          AND pg.coins_spent > 0
          AND pg.sender_id <> p.user_id
          AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at)
      )
      ELSE (
        SELECT coalesce(sum(e.coin_value), 0)::text
        FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id
      )
    END,
    'participants_count', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        CASE
          WHEN EXISTS (SELECT 1 FROM famo_competitions.room_cycle_snapshots rs WHERE rs.competition_id = c.id) THEN
            (SELECT count(*)::integer FROM famo_competitions.room_cycle_snapshots rs WHERE rs.competition_id = c.id)
          ELSE
            (SELECT count(*)::integer FROM famo_competitions.room_activity_ranking(c.id))
        END
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        CASE
          WHEN EXISTS (SELECT 1 FROM famo_competitions.broadcaster_cycle_snapshots bs WHERE bs.competition_id = c.id) THEN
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
          WHEN EXISTS (SELECT 1 FROM famo_competitions.creator_cycle_snapshots cs WHERE cs.competition_id = c.id) THEN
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
  WHERE c.id = p_id
    AND c.state <> 'draft'
    AND (
      op.competition_id IS NOT NULL
      OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
    )
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.public_top_leader(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_closed timestamptz;
  v_user_id uuid;
  v_score bigint;
  v_room record;
  v_bcast record;
  v_creator record;
  v_honor public.championship_career_honors;
  v_profile record;
  v_visible boolean := false;
  v_alias boolean := false;
  v_alias_name text;
  v_alias_asset uuid;
  v_is_live boolean := false;
  v_live_bid uuid;
  v_live_cid uuid;
BEGIN
  IF p_id IS NULL OR p_mode IS NULL OR p_mode NOT IN ('sender', 'receiver', 'room', 'broadcaster', 'creator') THEN
    RETURN NULL;
  END IF;

  SELECT aw.closed_at
  INTO v_closed
  FROM famo_competitions.acceptance_windows aw
  WHERE aw.competition_id = p_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_mode = 'room' THEN
    IF v_closed IS NULL THEN
      SELECT r.room_id, r.owner_user_id, r.score, r.is_qualified, r.qualified_speakers, r.min_qualified_speakers,
             r.room_title, r.room_avatar_url, r.public_room_id, r.room_level
      INTO v_room
      FROM famo_competitions.room_activity_ranking(p_id) r
      WHERE r.rank = 1
      LIMIT 1;
    ELSE
      SELECT rs.room_id, rs.owner_user_id, rs.score, rs.is_qualified, rs.qualified_speakers, rs.min_qualified_speakers,
             rs.room_title, rs.room_avatar_url, rs.public_room_id, rs.room_level
      INTO v_room
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = p_id AND rs.rank = 1
      LIMIT 1;
    END IF;

    IF v_room.room_id IS NULL THEN
      RETURN NULL;
    END IF;

    RETURN jsonb_build_object(
      'room_id', v_room.room_id,
      'user_id', NULL,
      'display_name', v_room.room_title,
      'avatar_url', v_room.room_avatar_url,
      'public_room_id', v_room.public_room_id,
      'room_level', v_room.room_level,
      'is_qualified', v_room.is_qualified,
      'qualified_speakers', v_room.qualified_speakers,
      'min_qualified_speakers', v_room.min_qualified_speakers,
      'visible', true,
      'profile_hidden', true,
      'rank', 1,
      'score', v_room.score::text
    );
  END IF;

  IF p_mode = 'broadcaster' THEN
    IF v_closed IS NULL THEN
      SELECT r.host_id, r.score, r.is_qualified, r.broadcast_minutes, r.min_broadcast_minutes,
             r.unique_viewers, r.min_unique_viewers
      INTO v_bcast
      FROM famo_competitions.broadcaster_activity_ranking(p_id) r
      WHERE r.rank = 1
      LIMIT 1;
    ELSE
      SELECT bs.host_id, bs.score, bs.is_qualified, bs.broadcast_minutes, bs.min_broadcast_minutes,
             bs.unique_viewers, bs.min_unique_viewers
      INTO v_bcast
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = p_id AND bs.rank = 1
      LIMIT 1;
    END IF;

    IF v_bcast.host_id IS NULL THEN
      RETURN NULL;
    END IF;

    SELECT p.id, p.profile_id, p.name, p.avatar_url, coalesce(p.is_blocked, false) AS is_blocked
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_bcast.host_id;

    IF NOT FOUND OR v_profile.is_blocked THEN
      RETURN NULL;
    END IF;

    IF p_viewer IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker = p_viewer AND b.blocked = v_profile.id)
         OR (b.blocker = v_profile.id AND b.blocked = p_viewer)
    ) THEN
      RETURN jsonb_build_object(
        'user_id', NULL, 'display_name', NULL, 'avatar_url', NULL,
        'visible', false, 'profile_hidden', true, 'rank', 1, 'score', v_bcast.score::text
      );
    END IF;

    SELECT * INTO v_honor FROM public.championship_career_honors WHERE user_id = v_profile.id AND track = 'broadcaster';

    SELECT true, b.id, b.channel_id
    INTO v_is_live, v_live_bid, v_live_cid
    FROM famo_private.broadcasts b
    WHERE b.host_id = v_profile.id
      AND b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND b.ended_at IS NULL
      AND b.state <> 'ended'
      AND COALESCE(b.observed_at, b.started_at) > clock_timestamp() - interval '3 minutes'
    ORDER BY b.started_at DESC
    LIMIT 1;

    v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);
    v_alias := famo_identity.has_active_alias(v_profile.id);

    RETURN jsonb_build_object(
      'user_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.id ELSE NULL END,
      'profile_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.profile_id ELSE NULL END,
      'display_name', CASE WHEN v_visible AND NOT v_alias THEN v_profile.name ELSE NULL END,
      'avatar_url', CASE WHEN v_visible AND NOT v_alias THEN v_profile.avatar_url ELSE NULL END,
      'visible', v_visible AND NOT v_alias,
      'profile_hidden', NOT (v_visible AND NOT v_alias),
      'is_qualified', v_bcast.is_qualified,
      'broadcast_minutes', v_bcast.broadcast_minutes,
      'unique_viewers', v_bcast.unique_viewers,
      'honor_tier', COALESCE(v_honor.current_tier, 0),
      'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
      'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
      'is_live_now', COALESCE(v_is_live, false),
      'live_broadcast_id', v_live_bid,
      'live_channel_id', v_live_cid,
      'rank', 1,
      'score', v_bcast.score::text
    );
  END IF;

  IF p_mode = 'creator' THEN
    IF v_closed IS NULL THEN
      SELECT r.creator_id, r.score, r.is_qualified, r.videos_count, r.min_videos_count,
             r.unique_engagers, r.min_unique_engagers, r.top_video_id, r.top_video_thumb
      INTO v_creator
      FROM famo_competitions.creator_activity_ranking(p_id) r
      WHERE r.rank = 1
      LIMIT 1;
    ELSE
      SELECT cs.creator_id, cs.score, cs.is_qualified, cs.videos_count, cs.min_videos_count,
             cs.unique_engagers, cs.min_unique_engagers, cs.top_video_id, cs.top_video_thumb
      INTO v_creator
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = p_id AND cs.rank = 1
      LIMIT 1;
    END IF;

    IF v_creator.creator_id IS NULL THEN
      RETURN NULL;
    END IF;

    SELECT p.id, p.profile_id, p.name, p.avatar_url, coalesce(p.is_blocked, false) AS is_blocked
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_creator.creator_id;

    IF NOT FOUND OR v_profile.is_blocked THEN
      RETURN NULL;
    END IF;

    IF p_viewer IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker = p_viewer AND b.blocked = v_profile.id)
         OR (b.blocker = v_profile.id AND b.blocked = p_viewer)
    ) THEN
      RETURN jsonb_build_object(
        'user_id', NULL, 'display_name', NULL, 'avatar_url', NULL,
        'visible', false, 'profile_hidden', true, 'rank', 1, 'score', v_creator.score::text
      );
    END IF;

    SELECT * INTO v_honor FROM public.championship_career_honors WHERE user_id = v_profile.id AND track = 'video_creator';
    v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);
    v_alias := famo_identity.has_active_alias(v_profile.id);

    RETURN jsonb_build_object(
      'user_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.id ELSE NULL END,
      'profile_id', CASE WHEN v_visible AND NOT v_alias THEN v_profile.profile_id ELSE NULL END,
      'display_name', CASE WHEN v_visible AND NOT v_alias THEN v_profile.name ELSE NULL END,
      'avatar_url', CASE WHEN v_visible AND NOT v_alias THEN v_profile.avatar_url ELSE NULL END,
      'visible', v_visible AND NOT v_alias,
      'profile_hidden', NOT (v_visible AND NOT v_alias),
      'is_qualified', v_creator.is_qualified,
      'videos_count', v_creator.videos_count,
      'unique_engagers', v_creator.unique_engagers,
      'top_video_id', v_creator.top_video_id,
      'top_video_thumb', v_creator.top_video_thumb,
      'honor_tier', COALESCE(v_honor.current_tier, 0),
      'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
      'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
      'rank', 1,
      'score', v_creator.score::text
    );
  END IF;

  IF v_closed IS NULL THEN
    SELECT r.user_id, r.score
    INTO v_user_id, v_score
    FROM famo_competitions.accepted_ranking(p_id, p_mode) r
    WHERE r.rank = 1
    LIMIT 1;
  ELSE
    SELECT a.user_id, a.score
    INTO v_user_id, v_score
    FROM famo_competitions.accepted_results a
    WHERE a.competition_id = p_id
      AND a.mode = p_mode
      AND a.rank = 1
    LIMIT 1;
  END IF;

  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT p.id, p.profile_id, p.name, p.avatar_url, coalesce(p.is_blocked, false) AS is_blocked
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT FOUND OR v_profile.is_blocked THEN
    RETURN NULL;
  END IF;

  IF p_viewer IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker = p_viewer AND b.blocked = v_profile.id)
       OR (b.blocker = v_profile.id AND b.blocked = p_viewer)
  ) THEN
    RETURN jsonb_build_object(
      'user_id', NULL,
      'profile_id', NULL,
      'display_name', NULL,
      'avatar_url', NULL,
      'visible', false,
      'profile_hidden', true,
      'rank', 1,
      'score', v_score::text
    );
  END IF;

  v_alias := famo_identity.has_active_alias(v_profile.id);
  IF v_alias THEN
    SELECT btrim(v.alias_name), a.asset_id
    INTO v_alias_name, v_alias_asset
    FROM famo_identity.visibility v
    JOIN famo_identity.avatars a ON a.user_id = v.user_id
    WHERE v.user_id = v_profile.id;

    RETURN jsonb_build_object(
      'user_id', NULL,
      'profile_id', NULL,
      'display_name', v_alias_name,
      'avatar_url', '/api/competitions/identity/alias-avatar/' || v_alias_asset::text || '.png',
      'visible', true,
      'profile_hidden', true,
      'rank', 1,
      'score', v_score::text
    );
  END IF;

  v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);

  RETURN jsonb_build_object(
    'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
    'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
    'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
    'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
    'visible', v_visible,
    'profile_hidden', false,
    'rank', 1,
    'score', v_score::text
  );
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.public_hof_podium(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN p_mode = 'room' THEN coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'room_id', rs.room_id,
          'user_id', CASE WHEN famo_competitions.is_public_winner_visible(rs.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rs.owner_user_id) THEN rs.owner_user_id ELSE NULL END,
          'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(rs.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rs.owner_user_id) THEN p.profile_id ELSE NULL END,
          'display_name', rs.room_title,
          'owner_name', CASE WHEN famo_competitions.is_public_winner_visible(rs.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rs.owner_user_id) THEN p.name ELSE NULL END,
          'avatar_url', rs.room_avatar_url,
          'public_room_id', rs.public_room_id,
          'visible', true,
          'profile_hidden', NOT (famo_competitions.is_public_winner_visible(rs.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rs.owner_user_id)),
          'rank', rs.rank,
          'score', rs.score::text
        )
        ORDER BY rs.rank
      )
      FROM famo_competitions.room_cycle_snapshots rs
      LEFT JOIN public.profiles p ON p.id = rs.owner_user_id
      WHERE rs.competition_id = p_id
        AND rs.is_qualified = true
        AND rs.rule_id IS NOT NULL
        AND rs.rank <= 3
    ), '[]'::jsonb)
    WHEN p_mode = 'broadcaster' THEN coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id) THEN p.id ELSE NULL END,
          'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id) THEN p.profile_id ELSE NULL END,
          'display_name', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id) THEN p.name ELSE NULL END,
          'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id) THEN p.avatar_url ELSE NULL END,
          'visible', famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id),
          'profile_hidden', NOT (famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) AND NOT famo_identity.has_active_alias(bs.host_id)),
          'honor_tier', COALESCE(h.current_tier, 0),
          'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
          'rank', bs.rank,
          'score', bs.score::text
        )
        ORDER BY bs.rank
      )
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      JOIN public.profiles p ON p.id = bs.host_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = bs.host_id AND h.track = 'broadcaster'
      WHERE bs.competition_id = p_id
        AND bs.is_qualified = true
        AND bs.rule_id IS NOT NULL
        AND bs.rank <= 3
        AND NOT coalesce(p.is_blocked, false)
    ), '[]'::jsonb)
    WHEN p_mode = 'creator' THEN coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id) THEN p.id ELSE NULL END,
          'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id) THEN p.profile_id ELSE NULL END,
          'display_name', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id) THEN p.name ELSE NULL END,
          'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id) THEN p.avatar_url ELSE NULL END,
          'visible', famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id),
          'profile_hidden', NOT (famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cs.creator_id)),
          'honor_tier', COALESCE(h.current_tier, 0),
          'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
          'top_video_id', cs.top_video_id,
          'rank', cs.rank,
          'score', cs.score::text
        )
        ORDER BY cs.rank
      )
      FROM famo_competitions.creator_cycle_snapshots cs
      JOIN public.profiles p ON p.id = cs.creator_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = cs.creator_id AND h.track = 'video_creator'
      WHERE cs.competition_id = p_id
        AND cs.is_qualified = true
        AND cs.rule_id IS NOT NULL
        AND cs.rank <= 3
        AND NOT coalesce(p.is_blocked, false)
    ), '[]'::jsonb)
    ELSE coalesce((
      SELECT jsonb_agg(
        CASE
          WHEN coalesce(p.is_blocked, false) OR (
            p_viewer IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.blocks b
              WHERE (b.blocker = p_viewer AND b.blocked = p.id)
                 OR (b.blocker = p.id AND b.blocked = p_viewer)
            )
          ) THEN jsonb_build_object(
            'user_id', NULL,
            'profile_id', NULL,
            'display_name', NULL,
            'avatar_url', NULL,
            'visible', false,
            'profile_hidden', true,
            'rank', a.rank,
            'score', a.score::text
          )
          WHEN famo_identity.has_active_alias(p.id) THEN jsonb_build_object(
            'user_id', NULL,
            'profile_id', NULL,
            'display_name', btrim(v.alias_name),
            'avatar_url', '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png',
            'visible', true,
            'profile_hidden', true,
            'rank', a.rank,
            'score', a.score::text
          )
          ELSE jsonb_build_object(
            'user_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.id ELSE NULL END,
            'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.profile_id ELSE NULL END,
            'display_name', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.name ELSE NULL END,
            'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.avatar_url ELSE NULL END,
            'visible', famo_competitions.is_public_winner_visible(p.id, p_viewer),
            'profile_hidden', false,
            'rank', a.rank,
            'score', a.score::text
          )
        END
        ORDER BY a.rank
      )
      FROM famo_competitions.accepted_results a
      JOIN public.profiles p ON p.id = a.user_id
      LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
      LEFT JOIN famo_identity.avatars av ON av.user_id = p.id
      WHERE a.competition_id = p_id
        AND a.mode = p_mode
        AND a.rank <= 3
    ), '[]'::jsonb)
  END;
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.accepted_leaderboard(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
        CASE
          WHEN famo_competitions.is_public_winner_visible(rr.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rr.owner_user_id)
            THEN op.name
          ELSE NULL
        END AS owner_name,
        CASE
          WHEN famo_competitions.is_public_winner_visible(rr.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rr.owner_user_id)
            THEN op.avatar_url
          ELSE NULL
        END AS owner_avatar_url,
        CASE
          WHEN famo_competitions.is_public_winner_visible(rr.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rr.owner_user_id)
            THEN '/user/' || rr.owner_user_id::text
          ELSE NULL
        END AS owner_profile_path,
        NOT (famo_competitions.is_public_winner_visible(rr.owner_user_id, p_viewer) AND NOT famo_identity.has_active_alias(rr.owner_user_id)) AS owner_profile_hidden,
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
      'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = 'room'), '[]'::jsonb)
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
        CASE
          WHEN famo_competitions.is_public_winner_visible(br.host_id, p_viewer) AND NOT famo_identity.has_active_alias(br.host_id)
            THEN p.name
          ELSE NULL
        END AS display_name,
        CASE
          WHEN famo_competitions.is_public_winner_visible(br.host_id, p_viewer) AND NOT famo_identity.has_active_alias(br.host_id)
            THEN p.avatar_url
          ELSE NULL
        END AS avatar_url,
        CASE
          WHEN famo_competitions.is_public_winner_visible(br.host_id, p_viewer) AND NOT famo_identity.has_active_alias(br.host_id)
            THEN p.profile_id
          ELSE NULL
        END AS profile_id,
        NOT (famo_competitions.is_public_winner_visible(br.host_id, p_viewer) AND NOT famo_identity.has_active_alias(br.host_id)) AS profile_hidden,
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
        CASE
          WHEN famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cr.creator_id)
            THEN p.name
          ELSE NULL
        END AS display_name,
        CASE
          WHEN famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cr.creator_id)
            THEN p.avatar_url
          ELSE NULL
        END AS avatar_url,
        CASE
          WHEN famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cr.creator_id)
            THEN p.profile_id
          ELSE NULL
        END AS profile_id,
        NOT (famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer) AND NOT famo_identity.has_active_alias(cr.creator_id)) AS profile_hidden,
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
      'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = 'creator'), '[]'::jsonb)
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
BEGIN
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text) > 1024 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF auth.role() = 'authenticated' THEN
    actor := famo_competitions.require_viewer();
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
        CASE
          WHEN base.val IS NOT NULL AND (base.val->>'state') IN ('active', 'settlement_pending', 'settled') THEN
            CASE
              WHEN (base.val->>'competition_type') = 'daily_voice_rooms' THEN
                base.val || jsonb_build_object(
                  'top_leaders', jsonb_build_object(
                    'room', famo_competitions.public_top_leader(base.id, 'room', actor)
                  )
                )
              WHEN (base.val->>'competition_type') LIKE 'broadcaster_%' THEN
                base.val || jsonb_build_object(
                  'top_leaders', jsonb_build_object(
                    'broadcaster', famo_competitions.public_top_leader(base.id, 'broadcaster', actor)
                  )
                )
              WHEN (base.val->>'competition_type') LIKE 'video_creator_%' THEN
                base.val || jsonb_build_object(
                  'top_leaders', jsonb_build_object(
                    'creator', famo_competitions.public_top_leader(base.id, 'creator', actor)
                  )
                )
              ELSE
                base.val || jsonb_build_object(
                  'top_leaders', jsonb_build_object(
                    'sender', famo_competitions.public_top_leader(base.id, 'sender', actor),
                    'receiver', famo_competitions.public_top_leader(base.id, 'receiver', actor)
                  )
                )
            END
          ELSE base.val
        END AS enriched_value,
        base.sort_bucket,
        base.sort_at
      FROM (
        SELECT
          c.id,
          famo_competitions.public_cycle(c.id) AS val,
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
      WHERE base.val IS NOT NULL
    ) x;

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

  ELSIF p_op IN ('detail', 'leaderboard') THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;
    cycle := famo_competitions.public_cycle(cid);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF p_op = 'detail' THEN
      result := jsonb_build_object('competition', cycle, 'reward_catalog', famo_competition_admin.reward_catalog());
    ELSE
      IF actor IS NULL THEN
        RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
      END IF;
      mode := p_input->>'mode';
      IF mode IS NULL OR mode NOT IN ('sender', 'receiver', 'room', 'broadcaster', 'creator') OR cycle->>'state' = 'cancelled' THEN
        RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
      END IF;
      board := famo_competitions.accepted_leaderboard(cid, mode, actor);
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
    END IF;
  ELSE
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF actor IS NOT NULL THEN
    PERFORM famo_competitions.require_viewer();
  END IF;

  RETURN result || jsonb_build_object('available', true, 'user_id', actor, 'server_time', clock_timestamp());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

-- =====================================================================
-- 7. Admin Settings & Operations RPCs for Video Creator Series
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competition_admin.cycle(p_series uuid, p_cycle uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT to_jsonb(c) || jsonb_build_object(
    'competition_type', s.competition_type,
    'scoring_unit', CASE
      WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins'
      WHEN s.competition_type = 'weekly_gift' THEN 'gifts'
      ELSE 'points'
    END,
    'room_rules', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN d.configuration->'room_rules'
      ELSE NULL
    END,
    'broadcast_rules', CASE
      WHEN s.competition_type LIKE 'broadcaster_%' THEN d.configuration->'broadcast_rules'
      ELSE NULL
    END,
    'creator_rules', CASE
      WHEN s.competition_type LIKE 'video_creator_%' THEN d.configuration->'creator_rules'
      ELSE NULL
    END,
    'gift_override_id', NULL,
    'target_economics', famo_withdrawal_pricing.cycle_target(c.id),
    'accepted_gift_quantity', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        SELECT coalesce(sum(COALESCE(e.quantity, 1)), 0)::text
        FROM public.live_room_gift_events e
        WHERE e.created_at >= c.starts_at
          AND e.created_at < c.ends_at
          AND e.coins_spent > 0
          AND e.sender_id <> e.receiver_id
          AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        SELECT count(bge.id)::text
        FROM famo_private.broadcast_gift_events bge
        JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
        JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
        WHERE b.visibility = 'public'
          AND NOT COALESCE(b.qa_test, false)
          AND bge.created_at >= c.starts_at
          AND bge.created_at < c.ends_at
          AND sg.coins_spent > 0
          AND bge.sender_id <> bge.recipient_id
          AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at)
      )
      WHEN s.competition_type LIKE 'video_creator_%' THEN (
        SELECT count(pg.id)::text
        FROM public.post_gifts pg
        JOIN public.posts p ON p.id = pg.post_id
        WHERE p.type = 'video'
          AND p.is_public = true
          AND p.is_active = true
          AND COALESCE(p.content_kind, 'moment') <> 'story'
          AND p.repost_of IS NULL
          AND pg.created_at >= c.starts_at
          AND pg.created_at < c.ends_at
          AND pg.coins_spent > 0
          AND pg.sender_id <> p.user_id
          AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at)
      )
      ELSE (
        SELECT coalesce(sum(e.quantity), 0)::text
        FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id
      )
    END,
    'accepted_coin_volume', CASE
      WHEN s.competition_type = 'daily_voice_rooms' THEN (
        SELECT coalesce(sum(e.coins_spent), 0)::text
        FROM public.live_room_gift_events e
        WHERE e.created_at >= c.starts_at
          AND e.created_at < c.ends_at
          AND e.coins_spent > 0
          AND e.sender_id <> e.receiver_id
          AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at)
      )
      WHEN s.competition_type LIKE 'broadcaster_%' THEN (
        SELECT coalesce(sum(sg.coins_spent), 0)::text
        FROM famo_private.broadcast_gift_events bge
        JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
        JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
        WHERE b.visibility = 'public'
          AND NOT COALESCE(b.qa_test, false)
          AND bge.created_at >= c.starts_at
          AND bge.created_at < c.ends_at
          AND sg.coins_spent > 0
          AND bge.sender_id <> bge.recipient_id
          AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at)
      )
      WHEN s.competition_type LIKE 'video_creator_%' THEN (
        SELECT coalesce(sum(pg.coins_spent), 0)::text
        FROM public.post_gifts pg
        JOIN public.posts p ON p.id = pg.post_id
        WHERE p.type = 'video'
          AND p.is_public = true
          AND p.is_active = true
          AND COALESCE(p.content_kind, 'moment') <> 'story'
          AND p.repost_of IS NULL
          AND pg.created_at >= c.starts_at
          AND pg.created_at < c.ends_at
          AND pg.coins_spent > 0
          AND pg.sender_id <> p.user_id
          AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at)
      )
      ELSE (
        SELECT coalesce(sum(e.coin_value), 0)::text
        FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id
      )
    END,
    'reward_tiers', coalesce((
      SELECT jsonb_agg(to_jsonb(t) - 'competition_id' ORDER BY t.mode, t.rank_from)
      FROM famo_competitions.reward_tiers t
      WHERE t.competition_id = c.id
    ), '[]')
  )
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  LEFT JOIN famo_competitions.weekly_defaults d ON d.series_id = s.id
  WHERE c.id = p_cycle AND c.series_id = p_series
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.save(p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  d jsonb := p_input->'draft';
  v_series famo_competitions.series;
  prior famo_competitions.cycles;
  g public.gift_catalog;
  next_pool jsonb := '[]'::jsonb;
  old_pool jsonb := '[]'::jsonb;
  t jsonb;
  ids uuid[];
  used uuid[] := '{}';
  tier_id uuid;
  tiers jsonb := '[]';
  v_expected_mode text;
BEGIN
  SELECT * INTO v_series FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF NOT found THEN
    RAISE NO_DATA_FOUND;
  END IF;

  IF d->>'state' IS DISTINCT FROM 'draft'
     OR d->>'competition_type' IS DISTINCT FROM v_series.competition_type
     OR jsonb_typeof(d->'title') IS DISTINCT FROM 'string'
     OR length(btrim(d->>'title')) NOT BETWEEN 1 AND 160
     OR jsonb_typeof(d->'eligibility_text') IS DISTINCT FROM 'string'
     OR coalesce(d->>'timezone', '') = ''
     OR coalesce(d->>'starts_at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T.*(Z|[+-][0-9]{2}:[0-9]{2})$'
     OR coalesce(d->>'ends_at', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T.*(Z|[+-][0-9]{2}:[0-9]{2})$'
     OR (d->>'starts_at')::timestamptz >= (d->>'ends_at')::timestamptz
     OR coalesce(d->>'leaderboard_display_limit', '') !~ '^[0-9]+$'
     OR (d->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR jsonb_typeof(d->'banner') IS DISTINCT FROM 'object'
     OR coalesce(d->'banner'->>'image_url', '') ~ '[[:space:]\]'
     OR (coalesce(d->'banner'->>'image_url', '') <> '' AND d->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR jsonb_typeof(d->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(d->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^[0-9]+$'
     OR (p_input->>'expectedRevision')::integer NOT BETWEEN 1 AND 2147483646 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_series.competition_type = 'weekly_gift' THEN
    IF coalesce(d->>'featured_gift_id', '') !~ '^[0-9]+$'
       OR (d->>'featured_gift_id')::bigint < 1
       OR (d->>'gift_override_id' IS NOT NULL AND d->>'gift_override_id' <> d->>'featured_gift_id') THEN
      RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF jsonb_array_length(d->'reward_tiers') > 20000 OR jsonb_array_length(d->'gift_pool') > 10000 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT prior FROM famo_competitions.cycles WHERE series_id = p_series AND id = (d->>'id')::uuid FOR UPDATE;
  IF prior.state <> 'draft' THEN RAISE EXCEPTION 'competition_config_frozen'; END IF;
  IF prior.revision <> (p_input->>'expectedRevision')::integer THEN
    RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
  END IF;
  IF d->>'series_id' IS DISTINCT FROM p_series::text OR d->>'cycle_date' IS DISTINCT FROM prior.cycle_date::text THEN
    RAISE EXCEPTION 'competition_cycle_identity_immutable';
  END IF;

  IF v_series.competition_type = 'weekly_gift' THEN
    FOR t IN SELECT value FROM jsonb_array_elements(d->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
      IF coalesce(t->>'gift_id', '') !~ '^[0-9]+$'
         OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
         OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
         OR coalesce(t->>'rotation_order', '') !~ '^-?[0-9]+$'
         OR (t->>'rotation_order')::bigint NOT BETWEEN -2147483648 AND 2147483647 THEN
        RAISE EXCEPTION 'competition_pool_invalid' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO next_pool FROM jsonb_array_elements(d->'gift_pool') v;
    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO old_pool FROM jsonb_array_elements(p_input->'expectedPool') v;

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(next_pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(old_pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'competition_pool_invalid' USING ERRCODE = '22023';
    END IF;
    IF famo_competition_admin.pool(p_series) <> old_pool THEN
      RAISE EXCEPTION 'competition_pool_conflict' USING ERRCODE = '40001';
    END IF;

    PERFORM 1 FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(next_pool) v) ORDER BY id FOR SHARE;
    IF (SELECT count(*) FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(next_pool) v)) <> jsonb_array_length(next_pool) THEN
      RAISE EXCEPTION 'competition_pool_gift_missing';
    END IF;

    SELECT * INTO g FROM public.gift_catalog WHERE id = (d->>'featured_gift_id')::bigint;
    IF NOT coalesce(g.is_active, false) OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(next_pool) v WHERE (v->>'gift_id')::bigint = g.id AND (v->>'enabled')::boolean
    ) THEN
      RAISE EXCEPTION 'competition_eligible_gift_required';
    END IF;
  END IF;

  v_expected_mode := CASE
    WHEN v_series.competition_type = 'daily_voice_rooms' THEN 'room'
    WHEN v_series.competition_type LIKE 'broadcaster_%' THEN 'broadcaster'
    WHEN v_series.competition_type LIKE 'video_creator_%' THEN 'creator'
    ELSE NULL
  END;

  SELECT array_agg(id) INTO ids FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  FOR t IN SELECT value FROM jsonb_array_elements(d->'reward_tiers') LOOP
    IF (v_expected_mode IS NOT NULL AND coalesce(t->>'mode', '') <> v_expected_mode)
       OR (v_expected_mode IS NULL AND coalesce(t->>'mode', '') NOT IN ('sender', 'receiver'))
       OR coalesce(t->>'rank_from', '') !~ '^[0-9]+$'
       OR coalesce(t->>'rank_to', '') !~ '^[0-9]+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid';
    END IF;
    PERFORM famo_competition_admin.validate_catalog(t->'rewards');
    tier_id := CASE WHEN coalesce(t->>'id', '') ~ '^[0-9a-fA-F-]{36}$' THEN (t->>'id')::uuid ELSE NULL END;
    IF tier_id IS NULL OR NOT coalesce(tier_id = ANY(ids), false) THEN tier_id := gen_random_uuid(); END IF;
    IF tier_id = ANY(used) THEN RAISE EXCEPTION 'competition_rule_identity_conflict'; END IF;
    used := array_append(used, tier_id);
    tiers := tiers || jsonb_build_array(jsonb_build_object(
      'id', tier_id,
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));
  END LOOP;

  UPDATE famo_competitions.cycles
  SET title = btrim(d->>'title'),
      timezone = d->>'timezone',
      starts_at = (d->>'starts_at')::timestamptz,
      ends_at = (d->>'ends_at')::timestamptz,
      featured_gift_id = CASE WHEN v_series.competition_type = 'weekly_gift' THEN g.id ELSE NULL END,
      gift_snapshot = CASE
        WHEN v_series.competition_type = 'weekly_gift' THEN jsonb_build_object(
          'id', g.id,
          'name_en', g.name_en,
          'name_ar', COALESCE(g.name_ar, g.name_en),
          'icon_url', g.icon_url,
          'cost', g.cost
        )
        ELSE '{}'::jsonb
      END,
      banner = jsonb_build_object(
        'image_url', coalesce(d->'banner'->>'image_url', ''),
        'alt', coalesce(d->'banner'->>'alt', '')
      ),
      eligibility_text = d->>'eligibility_text',
      leaderboard_display_limit = (d->>'leaderboard_display_limit')::integer
  WHERE id = prior.id;

  IF v_series.competition_type = 'weekly_gift' THEN
    DELETE FROM famo_competitions.gift_pool WHERE series_id = p_series;
    INSERT INTO famo_competitions.gift_pool
    SELECT p_series, p.gift_id, p.enabled, p.rotation_order
    FROM jsonb_to_recordset(next_pool) p(gift_id bigint, enabled boolean, rotation_order integer);
  END IF;

  DELETE FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
  SELECT t.id, prior.id, t.mode, t.rank_from, t.rank_to, t.rewards
  FROM jsonb_to_recordset(tiers) t(id uuid, mode text, rank_from integer, rank_to integer, rewards jsonb)
  ORDER BY t.mode, t.rank_from;

  RETURN jsonb_build_object('draft', famo_competition_admin.cycle(p_series, prior.id) || jsonb_build_object('gift_pool', next_pool));
END
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.save_defaults(p_actor uuid, p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  cfg jsonb := p_input->'configuration';
  settings famo_competitions.weekly_defaults;
  s famo_competitions.series;
  t jsonb;
  pool jsonb := '[]'::jsonb;
  old_pool jsonb := '[]'::jsonb;
  sync_live boolean := false;
  v_live famo_competitions.cycles;
  v_rules jsonb;
  v_expected_mode text;
BEGIN
  IF p_input ? 'syncLiveCycles' THEN
    IF jsonb_typeof(p_input->'syncLiveCycles') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
    END IF;
    sync_live := (p_input->>'syncLiveCycles')::boolean;
  END IF;

  IF jsonb_typeof(cfg) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(cfg) k WHERE k NOT IN ('title', 'banner', 'eligibility_text', 'leaderboard_display_limit', 'reward_tiers', 'room_rules', 'broadcast_rules', 'creator_rules'))
     OR jsonb_typeof(cfg->'title') IS DISTINCT FROM 'string' OR length(btrim(cfg->>'title')) NOT BETWEEN 1 AND 160
     OR jsonb_typeof(cfg->'eligibility_text') IS DISTINCT FROM 'string'
     OR jsonb_typeof(cfg->'banner') IS DISTINCT FROM 'object'
     OR jsonb_typeof(cfg->'banner'->'image_url') IS DISTINCT FROM 'string'
     OR jsonb_typeof(cfg->'banner'->'alt') IS DISTINCT FROM 'string'
     OR coalesce(cfg->'banner'->>'image_url', '') ~ '[[:space:]\]'
     OR (coalesce(cfg->'banner'->>'image_url', '') <> '' AND cfg->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR coalesce(cfg->>'leaderboard_display_limit', '') !~ '^[0-9]+$'
     OR (cfg->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR jsonb_typeof(cfg->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(cfg->'reward_tiers') > 20000
     OR jsonb_array_length(p_input->'gift_pool') > 10000
     OR jsonb_array_length(p_input->'expectedPool') > 10000 THEN
    RAISE EXCEPTION 'competition_defaults_invalid';
  END IF;

  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

  IF s.competition_type = 'daily_voice_rooms' AND cfg ? 'room_rules' THEN
    v_rules := cfg->'room_rules';
    IF jsonb_typeof(v_rules) IS DISTINCT FROM 'object'
       OR COALESCE(v_rules->>'min_qualified_speakers', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_qualified_speakers')::integer NOT BETWEEN 1 AND 50
       OR COALESCE(v_rules->>'min_unmuted_seconds', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_unmuted_seconds')::integer NOT BETWEEN 60 AND 7200 THEN
      RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF s.competition_type LIKE 'broadcaster_%' AND cfg ? 'broadcast_rules' THEN
    v_rules := cfg->'broadcast_rules';
    IF jsonb_typeof(v_rules) IS DISTINCT FROM 'object'
       OR COALESCE(v_rules->>'min_broadcast_minutes', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_broadcast_minutes')::integer NOT BETWEEN 1 AND 50000
       OR COALESCE(v_rules->>'min_unique_viewers', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_unique_viewers')::integer NOT BETWEEN 1 AND 50000
       OR (v_rules ? 'gift_coin_weight_pct' AND (COALESCE(v_rules->>'gift_coin_weight_pct', '') !~ '^[0-9]+$' OR (v_rules->>'gift_coin_weight_pct')::integer NOT BETWEEN 0 AND 200))
       OR (v_rules ? 'gift_points_cap_per_cycle' AND (COALESCE(v_rules->>'gift_points_cap_per_cycle', '') !~ '^[0-9]+$' OR (v_rules->>'gift_points_cap_per_cycle')::integer NOT BETWEEN 0 AND 1000000)) THEN
      RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF s.competition_type LIKE 'video_creator_%' AND cfg ? 'creator_rules' THEN
    v_rules := cfg->'creator_rules';
    IF jsonb_typeof(v_rules) IS DISTINCT FROM 'object'
       OR COALESCE(v_rules->>'min_videos_count', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_videos_count')::integer NOT BETWEEN 1 AND 1000
       OR COALESCE(v_rules->>'min_unique_engagers', '') !~ '^[0-9]+$'
       OR (v_rules->>'min_unique_engagers')::integer NOT BETWEEN 1 AND 50000
       OR (v_rules ? 'gift_coin_weight_pct' AND (COALESCE(v_rules->>'gift_coin_weight_pct', '') !~ '^[0-9]+$' OR (v_rules->>'gift_coin_weight_pct')::integer NOT BETWEEN 0 AND 200))
       OR (v_rules ? 'gift_points_cap_per_cycle' AND (COALESCE(v_rules->>'gift_points_cap_per_cycle', '') !~ '^[0-9]+$' OR (v_rules->>'gift_points_cap_per_cycle')::integer NOT BETWEEN 0 AND 1000000)) THEN
      RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_expected_mode := CASE
    WHEN s.competition_type = 'daily_voice_rooms' THEN 'room'
    WHEN s.competition_type LIKE 'broadcaster_%' THEN 'broadcaster'
    WHEN s.competition_type LIKE 'video_creator_%' THEN 'creator'
    ELSE NULL
  END;

  FOR t IN SELECT value FROM jsonb_array_elements(cfg->'reward_tiers') LOOP
    IF (v_expected_mode IS NOT NULL AND coalesce(t->>'mode', '') <> v_expected_mode)
       OR (v_expected_mode IS NULL AND coalesce(t->>'mode', '') NOT IN ('sender', 'receiver'))
       OR coalesce(t->>'rank_from', '') !~ '^[0-9]+$'
       OR coalesce(t->>'rank_to', '') !~ '^[0-9]+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid';
    END IF;
    PERFORM famo_competition_admin.validate_catalog(t->'rewards');
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(cfg->'reward_tiers') WITH ORDINALITY a(v, i),
         jsonb_array_elements(cfg->'reward_tiers') WITH ORDINALITY b(v, i)
    WHERE a.i < b.i
      AND a.v->>'mode' = b.v->>'mode'
      AND int4range((a.v->>'rank_from')::integer, (a.v->>'rank_to')::integer, '[]')
          && int4range((b.v->>'rank_from')::integer, (b.v->>'rank_to')::integer, '[]')
  ) THEN
    RAISE EXCEPTION 'competition_reward_overlap';
  END IF;

  IF s.competition_type = 'weekly_gift' THEN
    FOR t IN SELECT value FROM jsonb_array_elements(p_input->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
      IF coalesce(t->>'gift_id', '') !~ '^[0-9]+$'
         OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
         OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
         OR coalesce(t->>'rotation_order', '') !~ '^-?[0-9]+$'
         OR (t->>'rotation_order')::bigint NOT BETWEEN -2147483648 AND 2147483647 THEN
        RAISE EXCEPTION 'competition_pool_invalid';
      END IF;
    END LOOP;

    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO pool FROM jsonb_array_elements(p_input->'gift_pool') v;
    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO old_pool FROM jsonb_array_elements(p_input->'expectedPool') v;

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'competition_pool_invalid';
    END IF;
  END IF;

  SELECT * INTO settings FROM famo_competitions.weekly_defaults WHERE series_id = p_series FOR UPDATE;
  IF NOT found THEN
    IF EXISTS (SELECT 1 FROM famo_competitions.cycles WHERE series_id = p_series) THEN
      RAISE EXCEPTION 'competition_existing_calendar_review_required';
    END IF;
    UPDATE famo_competitions.series SET timezone = 'Europe/Oslo', week_day = 1, start_local = '00:00' WHERE id = p_series;
    INSERT INTO famo_competitions.weekly_defaults(series_id) VALUES (p_series) RETURNING * INTO settings;
  END IF;

  IF NOT sync_live AND settings.revision = (p_input->>'expectedRevision')::integer + 1 AND settings.configuration = cfg AND (s.competition_type <> 'weekly_gift' OR famo_competition_admin.pool(p_series) = pool) THEN
    RETURN to_jsonb(settings) || jsonb_build_object('gift_pool', pool);
  END IF;

  IF settings.revision <> (p_input->>'expectedRevision')::integer OR (s.competition_type = 'weekly_gift' AND famo_competition_admin.pool(p_series) <> old_pool) THEN
    RAISE EXCEPTION 'competition_defaults_conflict' USING ERRCODE = '40001';
  END IF;

  IF s.competition_type = 'weekly_gift' THEN
    PERFORM 1 FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(pool) v) ORDER BY id FOR SHARE;
    IF (SELECT count(*) FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(pool) v)) <> jsonb_array_length(pool) THEN
      RAISE EXCEPTION 'competition_pool_gift_missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pool) v JOIN public.gift_catalog g ON g.id = (v->>'gift_id')::bigint WHERE (v->>'enabled')::boolean AND g.is_active) THEN
      RAISE EXCEPTION 'competition_eligible_gift_required';
    END IF;

    DELETE FROM famo_competitions.gift_pool WHERE series_id = p_series;
    INSERT INTO famo_competitions.gift_pool
    SELECT p_series, p.gift_id, p.enabled, p.rotation_order
    FROM jsonb_to_recordset(pool) p(gift_id bigint, enabled boolean, rotation_order integer);
  END IF;

  UPDATE famo_competitions.weekly_defaults
  SET revision = revision + 1,
      configuration = cfg,
      updated_by = p_actor,
      updated_at = clock_timestamp()
  WHERE series_id = p_series
  RETURNING * INTO settings;

  IF sync_live THEN
    PERFORM set_config('famo.allow_live_reward_edit', '1', true);
    FOR v_live IN
      SELECT *
      FROM famo_competitions.cycles c2
      WHERE c2.series_id = p_series
        AND c2.state IN ('active', 'scheduled')
        AND c2.cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c2.id)
      ORDER BY c2.starts_at ASC
      FOR UPDATE
    LOOP
      DELETE FROM famo_competitions.reward_tiers WHERE competition_id = v_live.id;
      INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
      SELECT gen_random_uuid(), v_live.id, r.mode, r.rank_from, r.rank_to, r.rewards
      FROM jsonb_to_recordset(cfg->'reward_tiers') r(mode text, rank_from integer, rank_to integer, rewards jsonb)
      ORDER BY r.mode, r.rank_from;

      UPDATE famo_competitions.cycles
      SET updated_at = clock_timestamp()
      WHERE id = v_live.id;
    END LOOP;
  END IF;

  RETURN to_jsonb(settings) || jsonb_build_object('gift_pool', pool);
END
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.update_cycle_rewards(p_actor uuid, p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  cid uuid;
  expected_rev integer;
  apply_all boolean := false;
  v_series famo_competitions.series;
  prior famo_competitions.cycles;
  raw_tiers jsonb := p_input->'reward_tiers';
  t jsonb;
  ids uuid[];
  used uuid[] := '{}';
  tier_id uuid;
  clean_tiers jsonb := '[]'::jsonb;
  default_tiers jsonb := '[]'::jsonb;
  v_synced_count integer := 0;
  v_sched famo_competitions.cycles;
  v_expected_mode text;
BEGIN
  IF coalesce(p_input->>'competitionId', '') !~ '^[0-9a-fA-F-]{36}$'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^[0-9]+$'
     OR jsonb_typeof(raw_tiers) IS DISTINCT FROM 'array'
     OR jsonb_array_length(raw_tiers) > 20000 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_input ? 'applyToUpcomingAndDefaults' THEN
    IF jsonb_typeof(p_input->'applyToUpcomingAndDefaults') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    apply_all := (p_input->>'applyToUpcomingAndDefaults')::boolean;
  END IF;

  cid := (p_input->>'competitionId')::uuid;
  expected_rev := (p_input->>'expectedRevision')::integer;

  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

  SELECT * INTO STRICT prior
  FROM famo_competitions.cycles
  WHERE series_id = p_series AND id = cid
  FOR UPDATE;

  IF prior.state NOT IN ('draft', 'scheduled', 'active')
     OR prior.cancellation_reason IS NOT NULL
     OR EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = prior.id) THEN
    RAISE EXCEPTION 'competition_config_frozen';
  END IF;

  IF prior.revision <> expected_rev THEN
    RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
  END IF;

  v_expected_mode := CASE
    WHEN v_series.competition_type = 'daily_voice_rooms' THEN 'room'
    WHEN v_series.competition_type LIKE 'broadcaster_%' THEN 'broadcaster'
    WHEN v_series.competition_type LIKE 'video_creator_%' THEN 'creator'
    ELSE NULL
  END;

  SELECT array_agg(id) INTO ids
  FROM famo_competitions.reward_tiers
  WHERE competition_id = prior.id;

  FOR t IN SELECT value FROM jsonb_array_elements(raw_tiers) LOOP
    IF (v_expected_mode IS NOT NULL AND coalesce(t->>'mode', '') <> v_expected_mode)
       OR (v_expected_mode IS NULL AND coalesce(t->>'mode', '') NOT IN ('sender', 'receiver'))
       OR coalesce(t->>'rank_from', '') !~ '^[0-9]+$'
       OR coalesce(t->>'rank_to', '') !~ '^[0-9]+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid' USING ERRCODE = '22023';
    END IF;

    PERFORM famo_competition_admin.validate_catalog(t->'rewards');

    tier_id := CASE
      WHEN coalesce(t->>'id', '') ~ '^[0-9a-fA-F-]{36}$' THEN (t->>'id')::uuid
      ELSE NULL
    END;
    IF tier_id IS NULL OR NOT coalesce(tier_id = ANY(ids), false) THEN
      tier_id := gen_random_uuid();
    END IF;
    IF tier_id = ANY(used) THEN
      RAISE EXCEPTION 'competition_rule_identity_conflict' USING ERRCODE = '22023';
    END IF;
    used := array_append(used, tier_id);

    clean_tiers := clean_tiers || jsonb_build_array(jsonb_build_object(
      'id', tier_id,
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));

    default_tiers := default_tiers || jsonb_build_array(jsonb_build_object(
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(clean_tiers) WITH ORDINALITY a(v, i),
         jsonb_array_elements(clean_tiers) WITH ORDINALITY b(v, i)
    WHERE a.i < b.i
      AND a.v->>'mode' = b.v->>'mode'
      AND int4range((a.v->>'rank_from')::integer, (a.v->>'rank_to')::integer, '[]')
          && int4range((b.v->>'rank_from')::integer, (b.v->>'rank_to')::integer, '[]')
  ) THEN
    RAISE EXCEPTION 'competition_reward_overlap' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('famo.allow_live_reward_edit', '1', true);

  DELETE FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
  SELECT r.id, prior.id, r.mode, r.rank_from, r.rank_to, r.rewards
  FROM jsonb_to_recordset(clean_tiers) r(id uuid, mode text, rank_from integer, rank_to integer, rewards jsonb)
  ORDER BY r.mode, r.rank_from;

  UPDATE famo_competitions.cycles
  SET updated_at = clock_timestamp()
  WHERE id = prior.id;

  IF apply_all THEN
    UPDATE famo_competitions.weekly_defaults
    SET configuration = jsonb_set(coalesce(configuration, '{}'::jsonb), '{reward_tiers}', default_tiers, true),
        revision = revision + 1,
        updated_by = p_actor,
        updated_at = clock_timestamp()
    WHERE series_id = p_series;

    FOR v_sched IN
      SELECT *
      FROM famo_competitions.cycles c2
      WHERE c2.series_id = p_series
        AND c2.id <> prior.id
        AND c2.state = 'scheduled'
        AND c2.cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c2.id)
      ORDER BY c2.starts_at ASC
      FOR UPDATE
    LOOP
      DELETE FROM famo_competitions.reward_tiers WHERE competition_id = v_sched.id;
      INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
      SELECT gen_random_uuid(), v_sched.id, r.mode, r.rank_from, r.rank_to, r.rewards
      FROM jsonb_to_recordset(default_tiers) r(mode text, rank_from integer, rank_to integer, rewards jsonb)
      ORDER BY r.mode, r.rank_from;

      UPDATE famo_competitions.cycles
      SET updated_at = clock_timestamp()
      WHERE id = v_sched.id;

      v_synced_count := v_synced_count + 1;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'draft', famo_competition_admin.cycle(p_series, prior.id) || jsonb_build_object(
      'contract_version', 'gift_acceptance_v1',
      'gift_pool', CASE WHEN v_series.competition_type = 'weekly_gift' THEN famo_competition_admin.pool(p_series) ELSE '[]'::jsonb END
    ),
    'synced_upcoming', v_synced_count
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.competition_admin_settings(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
AS $function$
DECLARE
  sid uuid;
  v_series famo_competitions.series;
  v_series_code text;
  cid uuid;
  result jsonb;
  v_enabled boolean;
  v_max_cost integer;
  v_admin boolean;
  v_permissions jsonb;
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF p_op IS NULL
     OR p_op NOT IN ('permissions', 'workspace', 'defaults', 'drafts', 'save', 'update_rewards', 'toggle_launch', 'sync_general_pool')
     OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR octet_length(p_input::text) > 256000 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  v_admin := coalesce(public.is_admin(auth.uid()), false);
  v_permissions := jsonb_build_object(
    'can_view_competitions', true,
    'can_manage_competitions', true,
    'can_publish_competitions', true,
    'can_review_competition_results', true
  );

  v_series_code := CASE
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('grand-gifts', 'weekly_all_gifts') THEN 'weekly_all_gifts'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('voice-rooms', 'daily_voice_rooms') THEN 'daily_voice_rooms'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('broadcasters', 'broadcaster-daily', 'broadcaster_daily') THEN 'broadcaster_daily'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('broadcaster-weekly', 'broadcaster_weekly') THEN 'broadcaster_weekly'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('broadcaster-monthly', 'broadcaster_monthly') THEN 'broadcaster_monthly'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('broadcaster-yearly', 'broadcaster_yearly') THEN 'broadcaster_yearly'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('creators', 'video-creators', 'video-creator-daily', 'video_creator_daily') THEN 'video_creator_daily'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('video-creator-weekly', 'video_creator_weekly') THEN 'video_creator_weekly'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('video-creator-monthly', 'video_creator_monthly') THEN 'video_creator_monthly'
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('video-creator-yearly', 'video_creator_yearly') THEN 'video_creator_yearly'
    ELSE 'weekly_gift'
  END;

  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE code = v_series_code;
  sid := v_series.id;

  IF p_op = 'permissions' THEN
    IF p_input <> '{}' THEN RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023'; END IF;
    result := jsonb_build_object(
      'user_id', auth.uid(),
      'session_id', (current_setting('request.jwt.claims')::jsonb)->>'session_id',
      'permissions', v_permissions
    );

  ELSIF p_op = 'workspace' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'user_id', auth.uid(),
      'server_time', clock_timestamp(),
      'can_edit_drafts', true,
      'permissions', v_permissions,
      'series', to_jsonb(s),
      'contract_version', 'gift_acceptance_v1',
      'operations_available', true,
      'settings_only', false,
      'trial_operations_available', (s.competition_type = 'weekly_gift'),
      'trial_awards_available', (v_admin AND s.competition_type = 'weekly_gift'),
      'official_awards_available', v_admin,
      'weekly_settings', (SELECT to_jsonb(d) - 'updated_by' FROM famo_competitions.weekly_defaults d WHERE d.series_id = s.id),
      'gift_pool', CASE WHEN s.competition_type = 'weekly_gift' THEN famo_competition_admin.pool(s.id) ELSE '[]'::jsonb END,
      'reward_catalog', famo_competition_admin.reward_catalog(),
      'gift_catalog', CASE
        WHEN s.competition_type = 'weekly_gift' THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', g.id,
            'name_en', g.name_en,
            'name_ar', COALESCE(g.name_ar, g.name_en),
            'icon_url', g.icon_url,
            'cost', g.cost,
            'category', g.category,
            'is_active', g.is_active,
            'is_vip_only', coalesce(g.is_vip_only, false),
            'is_exclusive', coalesce(g.is_exclusive, false),
            'is_room_gift_enabled', coalesce(g.is_room_gift_enabled, false),
            'is_profile_gift_enabled', coalesce(g.is_profile_gift_enabled, false)
          ) ORDER BY g.cost ASC, g.id ASC)
          FROM public.gift_catalog g
        ), '[]'::jsonb)
        ELSE '[]'::jsonb
      END,
      'competitions', coalesce((
        SELECT jsonb_agg(
          famo_competition_admin.cycle(s.id, c.id) || jsonb_build_object(
            'contract_version', 'gift_acceptance_v1',
            'official_published', EXISTS (SELECT 1 FROM famo_competitions.official_publications op WHERE op.competition_id = c.id),
            'auto_published', COALESCE((SELECT op.auto_published FROM famo_competitions.official_publications op WHERE op.competition_id = c.id), false),
            'settled_summary', (SELECT cs.summary FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c.id)
          )
          ORDER BY c.starts_at DESC, c.id
        )
        FROM famo_competitions.cycles c
        WHERE c.series_id = s.id
      ), '[]'::jsonb),
      'last_automation_run', (
        SELECT to_jsonb(r) FROM famo_competitions.automation_runs r ORDER BY r.id DESC LIMIT 1
      )
    )
    INTO result
    FROM famo_competitions.series s
    WHERE s.id = sid;

  ELSIF p_op = 'defaults' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'configuration', 'gift_pool', 'expectedRevision', 'expectedPool', 'syncLiveCycles')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save_defaults(auth.uid(), sid, p_input - 'seriesCode') - 'updated_by';

  ELSIF p_op = 'update_rewards' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'competitionId', 'expectedRevision', 'reward_tiers', 'applyToUpcomingAndDefaults')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.update_cycle_rewards(auth.uid(), sid, p_input - 'seriesCode');

  ELSIF p_op = 'drafts' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'cycleDate', 'overrideId'))
       OR coalesce(p_input->>'cycleDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := famo_competitions.create_cycle(sid, (p_input->>'cycleDate')::date, CASE WHEN v_series.competition_type = 'weekly_gift' THEN (p_input->>'overrideId')::bigint ELSE NULL END);
    result := jsonb_build_object(
      'draft', famo_competition_admin.cycle(sid, cid) || jsonb_build_object('contract_version', 'gift_acceptance_v1', 'gift_pool', CASE WHEN v_series.competition_type = 'weekly_gift' THEN famo_competition_admin.pool(sid) ELSE '[]'::jsonb END)
    );

  ELSIF p_op = 'toggle_launch' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'enabled'))
       OR jsonb_typeof(p_input->'enabled') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_enabled := (p_input->>'enabled')::boolean;
    UPDATE famo_competitions.weekly_defaults
    SET launch_enabled = v_enabled,
        updated_by = auth.uid(),
        updated_at = clock_timestamp()
    WHERE series_id = sid;

    IF v_enabled THEN
      PERFORM famo_competitions.automation_tick();
    END IF;

    SELECT jsonb_build_object(
      'user_id', auth.uid(),
      'weekly_settings', (SELECT to_jsonb(d) - 'updated_by' FROM famo_competitions.weekly_defaults d WHERE d.series_id = sid)
    ) INTO result;

  ELSIF p_op = 'sync_general_pool' THEN
    IF v_series.competition_type <> 'weekly_gift' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_max_cost := LEAST(100000, GREATEST(1, COALESCE((p_input->>'maxCost')::integer, 999)));
    DELETE FROM famo_competitions.gift_pool WHERE series_id = sid;
    WITH eligible AS (
      SELECT
        g.id,
        row_number() OVER (ORDER BY
          CASE WHEN g.cost BETWEEN 150 AND 499 THEN 0 WHEN g.cost BETWEEN 50 AND 149 THEN 1 WHEN g.cost BETWEEN 500 AND 999 THEN 2 ELSE 3 END,
          g.cost ASC,
          g.id ASC
        ) - 1 AS rot_order
      FROM public.gift_catalog g
      WHERE g.is_active = true
        AND g.cost > 0
        AND g.cost <= v_max_cost
        AND coalesce(g.category, 'general') = 'general'
        AND NOT coalesce(g.is_vip_only, false)
        AND NOT coalesce(g.is_exclusive, false)
        AND NOT coalesce(g.bag_only, false)
        AND NOT coalesce(g.is_lucky, false)
        AND coalesce(g.is_room_gift_enabled, false) = true
        AND coalesce(g.is_profile_gift_enabled, false) = true
        AND nullif(btrim(coalesce(g.name_ar, '')), '') IS NOT NULL
    )
    INSERT INTO famo_competitions.gift_pool(series_id, gift_id, enabled, rotation_order)
    SELECT sid, id, true, rot_order::integer FROM eligible;

    SELECT jsonb_build_object(
      'user_id', auth.uid(),
      'gift_pool', famo_competition_admin.pool(sid)
    ) INTO result;

  ELSE
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'draft', 'expectedRevision', 'expectedPool')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save(sid, p_input - 'seriesCode');
    result := jsonb_set(result, '{draft,contract_version}', '"gift_acceptance_v1"');
  END IF;

  INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
  RETURN result || jsonb_build_object('user_id', auth.uid());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_conflict_reload';
  WHEN lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

CREATE OR REPLACE FUNCTION public.competition_admin_operations(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '3s'
AS $function$
DECLARE
  actor uuid := auth.uid();
  cid uuid;
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_pub famo_competitions.official_publications;
  v_settle famo_competitions.cycle_settlements;
  v_win famo_competitions.acceptance_windows;
  v_admin boolean;
  v_max_coins bigint;
  v_accepted_qty bigint;
  v_accepted_coins bigint;
  v_unique_senders integer;
  v_unique_receivers integer;
  v_awards jsonb;
  v_events jsonb;
  v_res jsonb;
  v_reason text;
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF p_op IS NULL
     OR p_op NOT IN ('status', 'publish', 'settle', 'cancel', 'archive', 'run_automation')
     OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR octet_length(p_input::text) > 8192 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  v_admin := coalesce(public.is_admin(actor), false);

  IF p_op = 'run_automation' THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
    END IF;
    v_res := famo_competitions.automation_tick();
    INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
    RETURN jsonb_build_object('available', true, 'user_id', actor, 'automation', v_res);
  END IF;

  IF p_input->>'competitionId' IS NULL THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;
  cid := (p_input->>'competitionId')::uuid;

  IF p_op = 'publish' THEN
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF p_input ? 'expectedRevision' AND v_cycle.revision <> (p_input->>'expectedRevision')::integer THEN
      RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
    END IF;
    v_res := famo_competitions.publish_cycle_internal(cid, actor, false);

  ELSIF p_op = 'settle' THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
    END IF;
    v_res := famo_competitions.settle_cycle_internal(cid, actor, 'manual');

  ELSIF p_op = 'cancel' THEN
    v_reason := coalesce(nullif(btrim(p_input->>'reason'), ''), 'cancelled_by_admin');
    PERFORM pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(cid));
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.is_trial THEN RAISE EXCEPTION 'competition_use_trial_stop'; END IF;
    IF v_cycle.state NOT IN ('draft', 'scheduled', 'active', 'settlement_pending') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.acceptance_windows SET closed_at = clock_timestamp() WHERE competition_id = cid AND closed_at IS NULL;
    UPDATE famo_competitions.cycles SET state = 'cancelled', cancellation_reason = v_reason WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'cancelled');

  ELSIF p_op = 'archive' THEN
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.state NOT IN ('settled', 'cancelled') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.cycles SET state = 'archived' WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'archived');
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid;
  IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  SELECT * INTO v_pub FROM famo_competitions.official_publications WHERE competition_id = cid;
  SELECT * INTO v_settle FROM famo_competitions.cycle_settlements WHERE competition_id = cid;
  SELECT * INTO v_win FROM famo_competitions.acceptance_windows WHERE competition_id = cid;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_max_coins
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = cid AND x->>'kind' = 'coins';

  IF v_series.competition_type = 'daily_voice_rooms' THEN
    SELECT coalesce(sum(COALESCE(e.quantity, 1)), 0), coalesce(sum(e.coins_spent), 0)
      INTO v_accepted_qty, v_accepted_coins
    FROM public.live_room_gift_events e
    WHERE e.created_at >= v_cycle.starts_at
      AND e.created_at < v_cycle.ends_at
      AND e.coins_spent > 0
      AND e.sender_id <> e.receiver_id
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.receiver_id, e.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.room_cycle_snapshots rs WHERE rs.competition_id = cid) THEN
      SELECT count(*)::integer, count(*) FILTER (WHERE rs.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = cid;
    ELSE
      SELECT count(*)::integer, count(*) FILTER (WHERE r.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.room_activity_ranking(cid) r;
    END IF;
  ELSIF v_series.competition_type LIKE 'broadcaster_%' THEN
    SELECT count(bge.id), coalesce(sum(sg.coins_spent), 0)
      INTO v_accepted_qty, v_accepted_coins
    FROM famo_private.broadcast_gift_events bge
    JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    WHERE b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND bge.created_at >= v_cycle.starts_at
      AND bge.created_at < v_cycle.ends_at
      AND sg.coins_spent > 0
      AND bge.sender_id <> bge.recipient_id
      AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, bge.recipient_id, bge.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.broadcaster_cycle_snapshots bs WHERE bs.competition_id = cid) THEN
      SELECT count(*)::integer, count(*) FILTER (WHERE bs.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = cid;
    ELSE
      SELECT count(*)::integer, count(*) FILTER (WHERE r.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.broadcaster_activity_ranking(cid) r;
    END IF;
  ELSIF v_series.competition_type LIKE 'video_creator_%' THEN
    SELECT count(pg.id), coalesce(sum(pg.coins_spent), 0)
      INTO v_accepted_qty, v_accepted_coins
    FROM public.post_gifts pg
    JOIN public.posts p ON p.id = pg.post_id
    WHERE p.type = 'video'
      AND p.is_public = true
      AND p.is_active = true
      AND COALESCE(p.content_kind, 'moment') <> 'story'
      AND p.repost_of IS NULL
      AND pg.created_at >= v_cycle.starts_at
      AND pg.created_at < v_cycle.ends_at
      AND pg.coins_spent > 0
      AND pg.sender_id <> p.user_id
      AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, p.user_id, pg.created_at);

    IF EXISTS (SELECT 1 FROM famo_competitions.creator_cycle_snapshots cs WHERE cs.competition_id = cid) THEN
      SELECT count(*)::integer, count(*) FILTER (WHERE cs.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = cid;
    ELSE
      SELECT count(*)::integer, count(*) FILTER (WHERE r.is_qualified)::integer
        INTO v_unique_senders, v_unique_receivers
      FROM famo_competitions.creator_activity_ranking(cid) r;
    END IF;
  ELSE
    SELECT coalesce(sum(quantity), 0), coalesce(sum(coin_value), 0), count(DISTINCT sender_id), count(DISTINCT recipient_id)
      INTO v_accepted_qty, v_accepted_coins, v_unique_senders, v_unique_receivers
    FROM famo_competitions.accepted_gift_entries
    WHERE competition_id = cid;
  END IF;

  IF v_cycle.is_trial THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'grant_id', ta.grant_id,
      'mode', ta.mode,
      'user_id', ta.user_id,
      'user_name', p.name,
      'profile_id', p.profile_id,
      'rank', (ta.context->>'rank')::integer,
      'score', ta.context->>'score',
      'reward', ta.context->'reward',
      'state', 'granted',
      'granted_at', ta.receipt->>'granted_at'
    ) ORDER BY ta.mode, (ta.context->>'rank')::integer, ta.reward_ordinal), '[]'::jsonb)
    INTO v_awards
    FROM famo_competitions.trial_awards ta
    LEFT JOIN public.profiles p ON p.id = ta.user_id
    WHERE ta.competition_id = cid;
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'grant_id', oa.grant_id,
      'mode', oa.mode,
      'user_id', oa.user_id,
      'user_name', p.name,
      'profile_id', p.profile_id,
      'rank', oa.rank,
      'score', oa.score::text,
      'reward', oa.reward,
      'state', 'granted',
      'granted_at', oa.granted_at
    ) ORDER BY oa.mode, oa.rank, oa.reward_ordinal), '[]'::jsonb)
    INTO v_awards
    FROM famo_competitions.official_awards oa
    LEFT JOIN public.profiles p ON p.id = oa.user_id
    WHERE oa.competition_id = cid;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'operation', coalesce(old_state, 'created') || ' → ' || new_state,
    'occurred_at', occurred_at
  ) ORDER BY id ASC), '[]'::jsonb)
  INTO v_events
  FROM famo_competitions.audit
  WHERE competition_id = cid;

  INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;

  RETURN jsonb_build_object(
    'available', true,
    'user_id', actor,
    'server_time', clock_timestamp(),
    'competition_id', v_cycle.id,
    'competition_type', v_series.competition_type,
    'scoring_unit', CASE
      WHEN v_series.competition_type = 'weekly_all_gifts' THEN 'coins'
      WHEN v_series.competition_type = 'weekly_gift' THEN 'gifts'
      ELSE 'points'
    END,
    'state', v_cycle.state,
    'revision', v_cycle.revision,
    'is_trial', v_cycle.is_trial,
    'starts_at', v_cycle.starts_at,
    'ends_at', v_cycle.ends_at,
    'closed_at', v_win.closed_at,
    'configured_maximum', v_max_coins::text,
    'accepted_gift_quantity', v_accepted_qty::text,
    'accepted_coin_volume', v_accepted_coins::text,
    'unique_senders', v_unique_senders,
    'unique_receivers', v_unique_receivers,
    'official_publication', CASE WHEN v_pub.competition_id IS NOT NULL THEN to_jsonb(v_pub) ELSE NULL END,
    'settlement', CASE WHEN v_settle.competition_id IS NOT NULL THEN to_jsonb(v_settle) ELSE NULL END,
    'awards', v_awards,
    'events', v_events,
    'can_publish', (v_cycle.state = 'draft' AND NOT v_cycle.is_trial),
    'can_settle', (v_admin AND NOT v_cycle.is_trial AND v_settle.competition_id IS NULL AND v_cycle.state IN ('active', 'settlement_pending', 'scheduled')),
    'can_cancel', (NOT v_cycle.is_trial AND v_cycle.state IN ('draft', 'scheduled', 'active', 'settlement_pending')),
    'can_archive', (NOT v_cycle.is_trial AND v_cycle.state IN ('settled', 'cancelled')),
    'action_result', v_res
  );
END
$function$;

-- =====================================================================
-- 8. Attach Star Keeper Badge (famo-starkeeper-v1) to Weekly Gift Receiver Rank #3
--    so 100% of all 25 visual Store competition items belong to an official slot!
-- =====================================================================
DO $$
DECLARE
  v_weekly_sid uuid;
  v_badge_id uuid := '9e0d4aa2-9774-487a-a905-ea1120564fb3'::uuid;
  v_badge_reward jsonb := jsonb_build_object(
    'kind', 'title_badge',
    'item_id', '9e0d4aa2-9774-487a-a905-ea1120564fb3',
    'revision', 1,
    'duration_days', 7
  );
  v_cfg jsonb;
  v_tiers jsonb;
  v_new_tiers jsonb := '[]'::jsonb;
  v_t jsonb;
  v_r jsonb;
  v_cyc record;
BEGIN
  SELECT id INTO v_weekly_sid FROM famo_competitions.series WHERE competition_type = 'weekly_gift';
  IF FOUND THEN
    SELECT configuration INTO v_cfg FROM famo_competitions.weekly_defaults WHERE series_id = v_weekly_sid FOR UPDATE;
    IF v_cfg IS NOT NULL AND jsonb_typeof(v_cfg->'reward_tiers') = 'array' THEN
      v_tiers := v_cfg->'reward_tiers';
      FOR v_t IN SELECT value FROM jsonb_array_elements(v_tiers) LOOP
        IF (v_t->>'mode') = 'receiver' AND (v_t->>'rank_from')::integer = 3 AND (v_t->>'rank_to')::integer = 3 THEN
          v_r := COALESCE(v_t->'rewards', '[]'::jsonb);
          IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_r) x WHERE (x->>'item_id') = v_badge_id::text
          ) THEN
            v_r := v_r || jsonb_build_array(v_badge_reward);
          END IF;
          v_t := jsonb_set(v_t, '{rewards}', v_r, true);
        END IF;
        v_new_tiers := v_new_tiers || jsonb_build_array(v_t);
      END LOOP;

      UPDATE famo_competitions.weekly_defaults
      SET configuration = jsonb_set(v_cfg, '{reward_tiers}', v_new_tiers, true),
          revision = revision + 1,
          updated_at = clock_timestamp()
      WHERE series_id = v_weekly_sid;
    END IF;

    PERFORM set_config('famo.allow_live_reward_edit', '1', true);
    FOR v_cyc IN
      SELECT id FROM famo_competitions.cycles
      WHERE series_id = v_weekly_sid
        AND state IN ('draft', 'scheduled', 'active')
        AND cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = cycles.id)
    LOOP
      UPDATE famo_competitions.reward_tiers rt
      SET rewards = rt.rewards || jsonb_build_array(v_badge_reward)
      WHERE rt.competition_id = v_cyc.id
        AND rt.mode = 'receiver'
        AND rt.rank_from = 3
        AND rt.rank_to = 3
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(rt.rewards) x WHERE (x->>'item_id') = v_badge_id::text
        );
    END LOOP;
  END IF;
END $$;

-- =====================================================================
-- 9. Seed 4 Video Creators Championship Horizons (Honor Stars Default, Coins Optional / Disabled)
-- =====================================================================
DO $$
DECLARE
  v_specs jsonb := '[
    {
      "id": "f10f87f7-fcc7-4565-91b3-353b22674301",
      "code": "video_creator_daily",
      "title": "Daily Video Creators",
      "horizon": "daily",
      "stars": [3, 2, 1],
      "min_videos": 1,
      "min_engagers": 5,
      "gift_cap": 500
    },
    {
      "id": "f20f87f7-fcc7-4565-91b3-353b22674302",
      "code": "video_creator_weekly",
      "title": "Weekly Video Creators",
      "horizon": "weekly",
      "stars": [15, 10, 8],
      "min_videos": 2,
      "min_engagers": 15,
      "gift_cap": 2000
    },
    {
      "id": "f30f87f7-fcc7-4565-91b3-353b22674303",
      "code": "video_creator_monthly",
      "title": "Monthly Video Creators",
      "horizon": "monthly",
      "stars": [45, 35, 25],
      "min_videos": 4,
      "min_engagers": 40,
      "gift_cap": 6000
    },
    {
      "id": "f40f87f7-fcc7-4565-91b3-353b22674304",
      "code": "video_creator_yearly",
      "title": "Yearly Video Creators",
      "horizon": "yearly",
      "stars": [250, 175, 150],
      "min_videos": 12,
      "min_engagers": 120,
      "gift_cap": 20000
    }
  ]'::jsonb;
  v_item jsonb;
  v_sid uuid;
  v_tiers jsonb;
  v_cfg jsonb;
BEGIN
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_specs) LOOP
    SELECT id INTO v_sid FROM famo_competitions.series WHERE code = v_item->>'code';
    IF NOT FOUND THEN
      v_sid := (v_item->>'id')::uuid;
      INSERT INTO famo_competitions.series(id, code, competition_type, title, timezone, week_day, start_local)
      VALUES (v_sid, v_item->>'code', v_item->>'code', v_item->>'title', 'Europe/Oslo', 1, '00:00:00');
    END IF;

    v_tiers := jsonb_build_array(
      jsonb_build_object(
        'mode', 'creator', 'rank_from', 1, 'rank_to', 1,
        'rewards', jsonb_build_array(jsonb_build_object('kind', 'honor_stars', 'stars', (v_item->'stars'->>0)::integer, 'horizon', v_item->>'horizon', 'track', 'video_creator'))
      ),
      jsonb_build_object(
        'mode', 'creator', 'rank_from', 2, 'rank_to', 2,
        'rewards', jsonb_build_array(jsonb_build_object('kind', 'honor_stars', 'stars', (v_item->'stars'->>1)::integer, 'horizon', v_item->>'horizon', 'track', 'video_creator'))
      ),
      jsonb_build_object(
        'mode', 'creator', 'rank_from', 3, 'rank_to', 3,
        'rewards', jsonb_build_array(jsonb_build_object('kind', 'honor_stars', 'stars', (v_item->'stars'->>2)::integer, 'horizon', v_item->>'horizon', 'track', 'video_creator'))
      )
    );

    v_cfg := jsonb_build_object(
      'title', v_item->>'title',
      'banner', jsonb_build_object('image_url', '', 'alt', v_item->>'title'),
      'eligibility_text', 'Original public videos and moments (excluding temporary stories and reposts) earn engagement points from completed views (60%+, +4 pts), unique views (+1 pt), likes (+3 pts), comments (+8 pts), saves (+12 pts), shares (+15 pts), and capped video gifts (20% balanced weight).',
      'leaderboard_display_limit', 50,
      'reward_tiers', v_tiers,
      'creator_rules', jsonb_build_object(
        'min_videos_count', (v_item->>'min_videos')::integer,
        'min_unique_engagers', (v_item->>'min_engagers')::integer,
        'completed_view_points', 4,
        'view_points', 1,
        'like_points', 3,
        'comment_points', 8,
        'save_points', 12,
        'share_points', 15,
        'gift_coin_weight_pct', 20,
        'gift_points_cap_per_cycle', (v_item->>'gift_cap')::integer
      )
    );

    INSERT INTO famo_competitions.weekly_defaults(series_id, revision, configuration, launch_enabled)
    VALUES (v_sid, 1, v_cfg, true)
    ON CONFLICT (series_id) DO UPDATE SET
      configuration = EXCLUDED.configuration,
      launch_enabled = true,
      revision = famo_competitions.weekly_defaults.revision + 1,
      updated_at = clock_timestamp();
  END LOOP;
END $$;

COMMIT;

SELECT famo_competitions.automation_tick() AS automation_result;

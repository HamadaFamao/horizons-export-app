-- Support Competition Alias Mode (custom name + alias avatar, profile/channel/video links hidden)
-- on Broadcasters and Video Creators leaderboards, carousels, and Hall of Fame podiums.
-- Zero changes to scoring, rankings, qualification thresholds, rules, schedules, or prizes.

BEGIN;

-- =====================================================================
-- 1. famo_competitions.accepted_leaderboard(uuid, text, uuid)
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
        CASE WHEN vis.is_profile_linkable THEN br.last_broadcast_id::text ELSE NULL END AS last_broadcast_id,
        CASE WHEN vis.is_profile_linkable THEN br.last_channel_id::text ELSE NULL END AS last_channel_id,
        CASE WHEN vis.is_profile_linkable THEN br.last_broadcast_title ELSE NULL END AS last_broadcast_title,
        CASE WHEN vis.is_profile_linkable THEN (ln.live_broadcast_id IS NOT NULL) ELSE false END AS is_live_now,
        CASE WHEN vis.is_profile_linkable THEN ln.live_broadcast_id::text ELSE NULL END AS live_broadcast_id,
        CASE WHEN vis.is_profile_linkable THEN ln.live_channel_id::text ELSE NULL END AS live_channel_id,
        CASE WHEN vis.is_profile_linkable THEN COALESCE(ln.live_viewers, 0) ELSE 0 END AS live_viewers,
        COALESCE(h.honor_stars, 0) AS honor_stars,
        COALESCE(h.current_tier, 0) AS honor_tier,
        COALESCE(h.selected_title_tier, h.current_tier, 0) AS equipped_tier,
        GREATEST(COALESCE(h.current_daily_streak, 0), COALESCE(h.current_weekly_streak, 0)) AS win_streak,
        COALESCE(h.eternal_legend, false) AS eternal_legend,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_horizon ELSE NULL END AS active_badge_horizon,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_rank ELSE NULL END AS active_badge_rank,
        CASE
          WHEN vis.is_blocked_or_deleted THEN NULL
          WHEN vis.has_alias THEN btrim(v.alias_name)
          WHEN vis.is_public_visible THEN p.name
          ELSE NULL
        END AS display_name,
        CASE
          WHEN vis.is_blocked_or_deleted THEN NULL
          WHEN vis.has_alias AND av.asset_id IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png'
          WHEN vis.is_public_visible THEN p.avatar_url
          ELSE NULL
        END AS avatar_url,
        CASE WHEN vis.is_profile_linkable THEN p.profile_id ELSE NULL END AS profile_id,
        NOT vis.is_profile_linkable AS profile_hidden,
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
      LEFT JOIN auth.users au ON au.id = br.host_id
      LEFT JOIN famo_identity.visibility v ON v.user_id = br.host_id
      LEFT JOIN famo_identity.avatars av ON av.user_id = br.host_id
      LEFT JOIN public.profiles sp ON sp.id = br.top_supporter_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = br.host_id AND h.track = 'broadcaster'
      LEFT JOIN live_now ln ON ln.host_id = br.host_id
      CROSS JOIN LATERAL (
        SELECT
          flags.is_blocked_or_deleted,
          flags.has_alias,
          flags.is_public_visible,
          (NOT flags.is_blocked_or_deleted AND NOT flags.has_alias AND flags.is_public_visible) AS is_profile_linkable
        FROM (
          SELECT
            (
              p.id IS NULL
              OR COALESCE(p.is_blocked, false)
              OR au.deleted_at IS NOT NULL
              OR (au.banned_until IS NOT NULL AND au.banned_until > statement_timestamp())
              OR (
                p_viewer IS NOT NULL
                AND EXISTS (
                  SELECT 1 FROM public.blocks b
                  WHERE (b.blocker = p_viewer AND b.blocked = p.id)
                     OR (b.blocker = p.id AND b.blocked = p_viewer)
                )
              )
            ) AS is_blocked_or_deleted,
            famo_identity.has_active_alias(br.host_id) AS has_alias,
            famo_competitions.is_public_winner_visible(br.host_id, p_viewer) AS is_public_visible
        ) flags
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
        CASE WHEN vis.is_profile_linkable THEN cr.top_video_id::text ELSE NULL END AS top_video_id,
        CASE WHEN vis.is_profile_linkable THEN cr.top_video_thumb ELSE NULL END AS top_video_thumb,
        CASE WHEN vis.is_profile_linkable THEN cr.top_video_caption ELSE NULL END AS top_video_caption,
        cr.top_video_views,
        COALESCE(h.honor_stars, 0) AS honor_stars,
        COALESCE(h.current_tier, 0) AS honor_tier,
        COALESCE(h.selected_title_tier, h.current_tier, 0) AS equipped_tier,
        GREATEST(COALESCE(h.current_daily_streak, 0), COALESCE(h.current_weekly_streak, 0)) AS win_streak,
        COALESCE(h.eternal_legend, false) AS eternal_legend,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_horizon ELSE NULL END AS active_badge_horizon,
        CASE WHEN h.active_badge_expires_at > statement_timestamp() THEN h.active_badge_rank ELSE NULL END AS active_badge_rank,
        CASE
          WHEN vis.is_blocked_or_deleted THEN NULL
          WHEN vis.has_alias THEN btrim(v.alias_name)
          WHEN vis.is_public_visible THEN p.name
          ELSE NULL
        END AS display_name,
        CASE
          WHEN vis.is_blocked_or_deleted THEN NULL
          WHEN vis.has_alias AND av.asset_id IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png'
          WHEN vis.is_public_visible THEN p.avatar_url
          ELSE NULL
        END AS avatar_url,
        CASE WHEN vis.is_profile_linkable THEN p.profile_id ELSE NULL END AS profile_id,
        NOT vis.is_profile_linkable AS profile_hidden,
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
      LEFT JOIN auth.users au ON au.id = cr.creator_id
      LEFT JOIN famo_identity.visibility v ON v.user_id = cr.creator_id
      LEFT JOIN famo_identity.avatars av ON av.user_id = cr.creator_id
      LEFT JOIN public.profiles sp ON sp.id = cr.top_supporter_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = cr.creator_id AND h.track = 'video_creator'
      CROSS JOIN LATERAL (
        SELECT
          flags.is_blocked_or_deleted,
          flags.has_alias,
          flags.is_public_visible,
          (NOT flags.is_blocked_or_deleted AND NOT flags.has_alias AND flags.is_public_visible) AS is_profile_linkable
        FROM (
          SELECT
            (
              p.id IS NULL
              OR COALESCE(p.is_blocked, false)
              OR au.deleted_at IS NOT NULL
              OR (au.banned_until IS NOT NULL AND au.banned_until > statement_timestamp())
              OR (
                p_viewer IS NOT NULL
                AND EXISTS (
                  SELECT 1 FROM public.blocks b
                  WHERE (b.blocker = p_viewer AND b.blocked = p.id)
                     OR (b.blocker = p.id AND b.blocked = p_viewer)
                )
              )
            ) AS is_blocked_or_deleted,
            famo_identity.has_active_alias(cr.creator_id) AS has_alias,
            famo_competitions.is_public_winner_visible(cr.creator_id, p_viewer) AS is_public_visible
        ) flags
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

REVOKE ALL ON FUNCTION famo_competitions.accepted_leaderboard(uuid, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- =====================================================================
-- 2. famo_competitions.public_top_leader(uuid, text, uuid)
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_top_leader(p_id uuid, p_mode text, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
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

    SELECT
      p.id,
      p.profile_id,
      p.name,
      p.avatar_url,
      coalesce(p.is_blocked, false) AS is_blocked,
      (au.deleted_at IS NOT NULL OR (au.banned_until IS NOT NULL AND au.banned_until > clock_timestamp())) AS account_removed
    INTO v_profile
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    WHERE p.id = v_bcast.host_id;

    IF NOT FOUND OR v_profile.is_blocked OR v_profile.account_removed THEN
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
        'avatar_url', CASE WHEN v_alias_asset IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || v_alias_asset::text || '.png' ELSE NULL END,
        'visible', true,
        'profile_hidden', true,
        'is_qualified', v_bcast.is_qualified,
        'broadcast_minutes', v_bcast.broadcast_minutes,
        'unique_viewers', v_bcast.unique_viewers,
        'honor_tier', COALESCE(v_honor.current_tier, 0),
        'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
        'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
        'is_live_now', false,
        'live_broadcast_id', NULL,
        'live_channel_id', NULL,
        'rank', 1,
        'score', v_bcast.score::text
      );
    END IF;

    v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);

    IF v_visible THEN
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
    END IF;

    RETURN jsonb_build_object(
      'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
      'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
      'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
      'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
      'visible', v_visible,
      'profile_hidden', NOT v_visible,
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

    SELECT
      p.id,
      p.profile_id,
      p.name,
      p.avatar_url,
      coalesce(p.is_blocked, false) AS is_blocked,
      (au.deleted_at IS NOT NULL OR (au.banned_until IS NOT NULL AND au.banned_until > clock_timestamp())) AS account_removed
    INTO v_profile
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    WHERE p.id = v_creator.creator_id;

    IF NOT FOUND OR v_profile.is_blocked OR v_profile.account_removed THEN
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
        'avatar_url', CASE WHEN v_alias_asset IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || v_alias_asset::text || '.png' ELSE NULL END,
        'visible', true,
        'profile_hidden', true,
        'is_qualified', v_creator.is_qualified,
        'videos_count', v_creator.videos_count,
        'unique_engagers', v_creator.unique_engagers,
        'top_video_id', NULL,
        'top_video_thumb', NULL,
        'honor_tier', COALESCE(v_honor.current_tier, 0),
        'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
        'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
        'rank', 1,
        'score', v_creator.score::text
      );
    END IF;

    v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);

    RETURN jsonb_build_object(
      'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
      'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
      'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
      'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
      'visible', v_visible,
      'profile_hidden', NOT v_visible,
      'is_qualified', v_creator.is_qualified,
      'videos_count', v_creator.videos_count,
      'unique_engagers', v_creator.unique_engagers,
      'top_video_id', CASE WHEN v_visible THEN v_creator.top_video_id ELSE NULL END,
      'top_video_thumb', CASE WHEN v_visible THEN v_creator.top_video_thumb ELSE NULL END,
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

REVOKE ALL ON FUNCTION famo_competitions.public_top_leader(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_competitions.public_top_leader(uuid, text, uuid) TO service_role;

-- =====================================================================
-- 3. famo_competitions.public_cycle_and_leader(uuid, uuid)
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
  v_alias_name text;
  v_alias_asset uuid;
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
      SELECT
        p.id,
        p.profile_id,
        p.name,
        p.avatar_url,
        coalesce(p.is_blocked, false) AS is_blocked,
        (au.deleted_at IS NOT NULL OR (au.banned_until IS NOT NULL AND au.banned_until > statement_timestamp())) AS account_removed
      INTO v_profile
      FROM public.profiles p
      LEFT JOIN auth.users au ON au.id = p.id
      WHERE p.id = v_top_creator.creator_id;

      IF FOUND AND NOT v_profile.is_blocked AND NOT v_profile.account_removed THEN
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
          v_alias := famo_identity.has_active_alias(v_profile.id);
          IF v_alias THEN
            SELECT btrim(v.alias_name), a.asset_id
            INTO v_alias_name, v_alias_asset
            FROM famo_identity.visibility v
            JOIN famo_identity.avatars a ON a.user_id = v.user_id
            WHERE v.user_id = v_profile.id;

            v_top_leader := jsonb_build_object(
              'user_id', NULL,
              'profile_id', NULL,
              'display_name', v_alias_name,
              'avatar_url', CASE WHEN v_alias_asset IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || v_alias_asset::text || '.png' ELSE NULL END,
              'visible', true,
              'profile_hidden', true,
              'is_qualified', v_top_creator.is_qualified,
              'videos_count', v_top_creator.videos_count,
              'unique_engagers', v_top_creator.unique_engagers,
              'top_video_id', NULL,
              'top_video_thumb', NULL,
              'honor_tier', COALESCE(v_honor.current_tier, 0),
              'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
              'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
              'rank', 1,
              'score', v_top_creator.score::text
            );
          ELSE
            v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);
            v_top_leader := jsonb_build_object(
              'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
              'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
              'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
              'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
              'visible', v_visible,
              'profile_hidden', NOT v_visible,
              'is_qualified', v_top_creator.is_qualified,
              'videos_count', v_top_creator.videos_count,
              'unique_engagers', v_top_creator.unique_engagers,
              'top_video_id', CASE WHEN v_visible THEN v_top_creator.top_video_id ELSE NULL END,
              'top_video_thumb', CASE WHEN v_visible THEN v_top_creator.top_video_thumb ELSE NULL END,
              'honor_tier', COALESCE(v_honor.current_tier, 0),
              'equipped_tier', COALESCE(v_honor.selected_title_tier, v_honor.current_tier, 0),
              'win_streak', GREATEST(COALESCE(v_honor.current_daily_streak, 0), COALESCE(v_honor.current_weekly_streak, 0)),
              'rank', 1,
              'score', v_top_creator.score::text
            );
          END IF;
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
-- 4. famo_competitions.public_hof_podium(uuid, text, uuid)
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_hof_podium(p_id uuid, p_mode text, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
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
        CASE
          WHEN coalesce(p.is_blocked, false)
               OR au.deleted_at IS NOT NULL
               OR (au.banned_until IS NOT NULL AND au.banned_until > statement_timestamp())
               OR (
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
                 'honor_tier', COALESCE(h.current_tier, 0),
                 'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
                 'rank', bs.rank,
                 'score', bs.score::text
               )
          WHEN famo_identity.has_active_alias(bs.host_id) THEN jsonb_build_object(
            'user_id', NULL,
            'profile_id', NULL,
            'display_name', btrim(v.alias_name),
            'avatar_url', CASE WHEN av.asset_id IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png' ELSE NULL END,
            'visible', true,
            'profile_hidden', true,
            'honor_tier', COALESCE(h.current_tier, 0),
            'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
            'rank', bs.rank,
            'score', bs.score::text
          )
          ELSE jsonb_build_object(
            'user_id', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) THEN p.id ELSE NULL END,
            'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) THEN p.profile_id ELSE NULL END,
            'display_name', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) THEN p.name ELSE NULL END,
            'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(bs.host_id, p_viewer) THEN p.avatar_url ELSE NULL END,
            'visible', famo_competitions.is_public_winner_visible(bs.host_id, p_viewer),
            'profile_hidden', NOT famo_competitions.is_public_winner_visible(bs.host_id, p_viewer),
            'honor_tier', COALESCE(h.current_tier, 0),
            'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
            'rank', bs.rank,
            'score', bs.score::text
          )
        END
        ORDER BY bs.rank
      )
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      JOIN public.profiles p ON p.id = bs.host_id
      LEFT JOIN auth.users au ON au.id = bs.host_id
      LEFT JOIN famo_identity.visibility v ON v.user_id = bs.host_id
      LEFT JOIN famo_identity.avatars av ON av.user_id = bs.host_id
      LEFT JOIN public.championship_career_honors h ON h.user_id = bs.host_id AND h.track = 'broadcaster'
      WHERE bs.competition_id = p_id
        AND bs.is_qualified = true
        AND bs.rule_id IS NOT NULL
        AND bs.rank <= 3
        AND NOT coalesce(p.is_blocked, false)
    ), '[]'::jsonb)
    WHEN p_mode = 'creator' THEN coalesce((
      SELECT jsonb_agg(
        CASE
          WHEN coalesce(p.is_blocked, false)
               OR au.deleted_at IS NOT NULL
               OR (au.banned_until IS NOT NULL AND au.banned_until > statement_timestamp())
               OR (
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
                 'honor_tier', COALESCE(h.current_tier, 0),
                 'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
                 'top_video_id', NULL,
                 'rank', cs.rank,
                 'score', cs.score::text
               )
          WHEN famo_identity.has_active_alias(cs.creator_id) THEN jsonb_build_object(
            'user_id', NULL,
            'profile_id', NULL,
            'display_name', btrim(v.alias_name),
            'avatar_url', CASE WHEN av.asset_id IS NOT NULL THEN '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png' ELSE NULL END,
            'visible', true,
            'profile_hidden', true,
            'honor_tier', COALESCE(h.current_tier, 0),
            'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
            'top_video_id', NULL,
            'rank', cs.rank,
            'score', cs.score::text
          )
          ELSE jsonb_build_object(
            'user_id', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) THEN p.id ELSE NULL END,
            'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) THEN p.profile_id ELSE NULL END,
            'display_name', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) THEN p.name ELSE NULL END,
            'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) THEN p.avatar_url ELSE NULL END,
            'visible', famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer),
            'profile_hidden', NOT famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer),
            'honor_tier', COALESCE(h.current_tier, 0),
            'equipped_tier', COALESCE(h.selected_title_tier, h.current_tier, 0),
            'top_video_id', CASE WHEN famo_competitions.is_public_winner_visible(cs.creator_id, p_viewer) THEN cs.top_video_id ELSE NULL END,
            'rank', cs.rank,
            'score', cs.score::text
          )
        END
        ORDER BY cs.rank
      )
      FROM famo_competitions.creator_cycle_snapshots cs
      JOIN public.profiles p ON p.id = cs.creator_id
      LEFT JOIN auth.users au ON au.id = cs.creator_id
      LEFT JOIN famo_identity.visibility v ON v.user_id = cs.creator_id
      LEFT JOIN famo_identity.avatars av ON av.user_id = cs.creator_id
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

REVOKE ALL ON FUNCTION famo_competitions.public_hof_podium(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

COMMIT;

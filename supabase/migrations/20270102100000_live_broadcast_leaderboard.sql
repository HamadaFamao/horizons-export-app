-- Live Broadcast Leaderboard (/live-leaderboard)
-- Covers all live broadcasting: Top Hosts, PK Champions (1v1 & 2v2), Top Supporters, and Most Active Broadcasters.
-- Strictly excludes admin/staff accounts and QA test broadcasts.

CREATE OR REPLACE FUNCTION public.get_live_broadcast_leaderboard(
  p_tab text DEFAULT 'hosts',
  p_period text DEFAULT 'daily',
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $function$
DECLARE
  v_tab text := lower(COALESCE(NULLIF(TRIM(p_tab), ''), 'hosts'));
  v_period text := lower(COALESCE(NULLIF(TRIM(p_period), ''), 'daily'));
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_since timestamptz;
  v_caller uuid := auth.uid();
  v_live_now_count integer := 0;
  v_total_ranked integer := 0;
  v_entries jsonb := '[]'::jsonb;
  v_my_rank jsonb := NULL;
  v_caller_excluded boolean := false;
BEGIN
  IF v_tab NOT IN ('hosts', 'pk', 'supporters', 'active') THEN
    v_tab := 'hosts';
  END IF;

  IF v_period = 'weekly' THEN
    v_since := now() - interval '7 days';
  ELSIF v_period = 'monthly' THEN
    v_since := now() - interval '30 days';
  ELSE
    v_period := 'daily';
    v_since := now() - interval '24 hours';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_live_now_count
  FROM famo_private.broadcasts b
  JOIN public.profiles p ON p.id = b.host_id
  WHERE b.state = 'live'
    AND b.visibility = 'public'
    AND COALESCE(b.qa_test, false) = false
    AND b.observed_at > now() - interval '3 minutes'
    AND COALESCE(p.isadmin, false) = false
    AND p.staff_role IS NULL
    AND COALESCE(NULLIF(TRIM(p.admin_role), ''), '') = ''
    AND COALESCE(p.is_blocked, false) = false;

  IF v_caller IS NOT NULL THEN
    SELECT (
      COALESCE(p.isadmin, false) = true
      OR p.staff_role IS NOT NULL
      OR COALESCE(NULLIF(TRIM(p.admin_role), ''), '') <> ''
    )
    INTO v_caller_excluded
    FROM public.profiles p
    WHERE p.id = v_caller;
    v_caller_excluded := COALESCE(v_caller_excluded, false);
  END IF;

  WITH eligible_profiles AS (
    SELECT
      p.id,
      p.profile_id,
      COALESCE(NULLIF(TRIM(p.name), ''), 'FAMO User') AS name,
      p.avatar_url,
      COALESCE(p.verified, false) AS verified,
      CASE
        WHEN COALESCE(p.is_vip, false) AND (p.vip_until IS NULL OR p.vip_until > now())
        THEN p.vip_number
        ELSE NULL
      END AS vip_number
    FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = false
      AND p.staff_role IS NULL
      AND COALESCE(NULLIF(TRIM(p.admin_role), ''), '') = ''
      AND COALESCE(p.is_blocked, false) = false
  ),
  live_gifts AS (
    SELECT DISTINCT ON (sg.id)
      sg.id,
      sg.sender_id,
      sg.recipient_id,
      COALESCE(NULLIF(sg.coins_spent, 0), sg.cost, 0)::bigint AS coins_spent,
      COALESCE(NULLIF(sg.gems_awarded, 0), NULLIF(sg.coins_spent, 0), sg.cost, 0)::bigint AS gems_or_value,
      COALESCE(bge.created_at, sg.created_at) AS gifted_at
    FROM public.sent_gifts sg
    LEFT JOIN famo_private.broadcast_gift_events bge
      ON bge.sent_gift_id = sg.id
    JOIN famo_private.broadcasts b
      ON b.id = COALESCE(bge.broadcast_id, sg.broadcast_id)
    WHERE COALESCE(bge.broadcast_id, sg.broadcast_id) IS NOT NULL
      AND COALESCE(b.qa_test, false) = false
      AND COALESCE(bge.created_at, sg.created_at) >= v_since
    ORDER BY sg.id, bge.created_at DESC NULLS LAST
  ),
  pk_rounds AS (
    SELECT
      sd.host_id AS user_id,
      ((s.result->>'winner') = sd.side) AS won,
      COALESCE(
        (
          SELECT (elem->>'score')::bigint
          FROM jsonb_array_elements(COALESCE(s.result->'sides', '[]'::jsonb)) elem
          WHERE elem->>'side' = sd.side
          LIMIT 1
        ),
        0
      )::bigint AS round_points,
      COALESCE(s.closed_at, s.ends_at, s.created_at) AS finished_at
    FROM famo_private.live_pk_sessions s
    JOIN famo_private.live_pk_sides sd ON sd.pk_id = s.id
    LEFT JOIN famo_private.broadcasts b ON b.id = sd.broadcast_id
    WHERE COALESCE(s.mode, '1v1') = '1v1'
      AND s.state = 'result'
      AND s.result IS NOT NULL
      AND (s.result->>'outcome') = 'result'
      AND COALESCE(b.qa_test, false) = false
      AND COALESCE(s.closed_at, s.ends_at, s.created_at) >= v_since

    UNION ALL

    SELECT
      sl.host_id AS user_id,
      ((tb.result->>'winner') = sl.team_side) AS won,
      CASE
        WHEN sl.team_side = 'A' THEN COALESCE((tb.result->>'team_a')::bigint, 0)
        ELSE COALESCE((tb.result->>'team_b')::bigint, 0)
      END::bigint AS round_points,
      COALESCE(tb.ends_at, tb.starts_at) AS finished_at
    FROM famo_private.live_pk_team_battles tb
    JOIN famo_private.live_pk_team_slots sl
      ON sl.pk_id = tb.pk_id
     AND sl.status = 'accepted'
    LEFT JOIN famo_private.broadcasts b ON b.id = sl.broadcast_id
    WHERE tb.state = 'result'
      AND tb.result IS NOT NULL
      AND (tb.result->>'outcome') = 'result'
      AND COALESCE(b.qa_test, false) = false
      AND COALESCE(tb.ends_at, tb.starts_at) >= v_since
  ),
  pk_ordered AS (
    SELECT
      pr.user_id,
      pr.won,
      pr.round_points,
      pr.finished_at,
      ROW_NUMBER() OVER (PARTITION BY pr.user_id ORDER BY pr.finished_at DESC) AS rn
    FROM pk_rounds pr
  ),
  pk_streaks AS (
    SELECT
      po.user_id,
      COALESCE(
        MIN(po.rn) FILTER (WHERE NOT po.won) - 1,
        COUNT(*) FILTER (WHERE po.won)
      )::bigint AS win_streak
    FROM pk_ordered po
    GROUP BY po.user_id
  ),
  pk_agg AS (
    SELECT
      pr.user_id,
      COUNT(*) FILTER (WHERE pr.won)::bigint AS pk_wins,
      COUNT(*)::bigint AS pk_rounds,
      COALESCE(SUM(pr.round_points), 0)::bigint AS pk_points,
      COALESCE(ps.win_streak, 0)::bigint AS pk_win_streak
    FROM pk_rounds pr
    LEFT JOIN pk_streaks ps ON ps.user_id = pr.user_id
    GROUP BY pr.user_id, ps.win_streak
  ),
  active_agg AS (
    SELECT
      b.host_id AS user_id,
      SUM(
        GREATEST(
          1,
          LEAST(
            720,
            FLOOR(
              EXTRACT(
                EPOCH FROM (
                  COALESCE(b.ended_at, LEAST(now(), b.started_at + interval '6 hours')) - b.started_at
                )
              ) / 60.0
            )::bigint
          )
        )
      )::bigint AS duration_minutes,
      COUNT(*)::bigint AS broadcasts_count,
      MAX(COALESCE(b.peak_viewers, b.viewer_count, 0))::bigint AS peak_viewers,
      SUM(COALESCE(b.like_count, 0))::bigint AS total_likes
    FROM famo_private.broadcasts b
    WHERE COALESCE(b.qa_test, false) = false
      AND b.started_at IS NOT NULL
      AND b.state IN ('live', 'ended')
      AND b.started_at >= v_since
    GROUP BY b.host_id
  ),
  base_scores AS (
    SELECT
      lg.recipient_id AS user_id,
      SUM(lg.gems_or_value)::bigint AS score,
      COUNT(*)::bigint AS gifts_count,
      SUM(lg.coins_spent)::bigint AS coins_total,
      0::bigint AS hosts_supported,
      0::bigint AS pk_wins,
      0::bigint AS pk_rounds,
      0::bigint AS pk_points,
      0::bigint AS pk_win_streak,
      0::bigint AS broadcasts_count,
      0::bigint AS peak_viewers,
      0::bigint AS total_likes
    FROM live_gifts lg
    WHERE v_tab = 'hosts'
      AND lg.recipient_id IS NOT NULL
    GROUP BY lg.recipient_id

    UNION ALL

    SELECT
      lg.sender_id AS user_id,
      SUM(lg.coins_spent)::bigint AS score,
      COUNT(*)::bigint AS gifts_count,
      SUM(lg.coins_spent)::bigint AS coins_total,
      COUNT(DISTINCT lg.recipient_id)::bigint AS hosts_supported,
      0::bigint AS pk_wins,
      0::bigint AS pk_rounds,
      0::bigint AS pk_points,
      0::bigint AS pk_win_streak,
      0::bigint AS broadcasts_count,
      0::bigint AS peak_viewers,
      0::bigint AS total_likes
    FROM live_gifts lg
    WHERE v_tab = 'supporters'
      AND lg.sender_id IS NOT NULL
    GROUP BY lg.sender_id

    UNION ALL

    SELECT
      pa.user_id,
      pa.pk_wins AS score,
      0::bigint AS gifts_count,
      0::bigint AS coins_total,
      0::bigint AS hosts_supported,
      pa.pk_wins,
      pa.pk_rounds,
      pa.pk_points,
      pa.pk_win_streak,
      0::bigint AS broadcasts_count,
      0::bigint AS peak_viewers,
      0::bigint AS total_likes
    FROM pk_agg pa
    WHERE v_tab = 'pk'
      AND pa.user_id IS NOT NULL

    UNION ALL

    SELECT
      aa.user_id,
      aa.duration_minutes AS score,
      0::bigint AS gifts_count,
      0::bigint AS coins_total,
      0::bigint AS hosts_supported,
      0::bigint AS pk_wins,
      0::bigint AS pk_rounds,
      0::bigint AS pk_points,
      0::bigint AS pk_win_streak,
      aa.broadcasts_count,
      aa.peak_viewers,
      aa.total_likes
    FROM active_agg aa
    WHERE v_tab = 'active'
      AND aa.user_id IS NOT NULL
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          bs.score DESC,
          CASE WHEN v_tab = 'pk' THEN bs.pk_points
               WHEN v_tab = 'active' THEN bs.peak_viewers
               ELSE bs.gifts_count
          END DESC,
          CASE WHEN v_tab = 'pk' THEN bs.pk_rounds
               WHEN v_tab = 'active' THEN bs.broadcasts_count
               ELSE 0::bigint
          END DESC,
          bs.user_id ASC
      )::integer AS rank,
      bs.user_id,
      bs.score,
      bs.gifts_count,
      bs.coins_total,
      bs.hosts_supported,
      bs.pk_wins,
      bs.pk_rounds,
      bs.pk_points,
      bs.pk_win_streak,
      bs.broadcasts_count,
      bs.peak_viewers,
      bs.total_likes,
      ep.profile_id,
      ep.name,
      ep.avatar_url,
      ep.verified,
      ep.vip_number
    FROM base_scores bs
    JOIN eligible_profiles ep ON ep.id = bs.user_id
    WHERE (
      bs.score > 0
      OR (v_tab = 'pk' AND bs.pk_rounds > 0)
    )
  ),
  enriched AS (
    SELECT
      r.rank,
      r.user_id,
      r.profile_id,
      r.name,
      r.avatar_url,
      r.verified,
      r.vip_number,
      r.score,
      r.gifts_count,
      r.coins_total,
      r.hosts_supported,
      r.pk_wins,
      r.pk_rounds,
      r.pk_points,
      r.pk_win_streak,
      r.broadcasts_count,
      r.peak_viewers,
      r.total_likes,
      fam.family_id,
      fam.family_name,
      fam.division_name,
      (lv.broadcast_id IS NOT NULL) AS is_live_now,
      lv.broadcast_id AS active_broadcast_id,
      lv.channel_id AS active_channel_id,
      COALESCE(lv.viewer_count, 0)::integer AS active_viewer_count
    FROM ranked r
    LEFT JOIN LATERAL (
      SELECT
        a.id AS family_id,
        a.name AS family_name,
        rd.name AS division_name
      FROM (
        SELECT am.agency_id, 1 AS prio
        FROM public.agency_memberships am
        WHERE am.user_id = r.user_id
          AND am.left_at IS NULL
        UNION ALL
        SELECT ow.id AS agency_id, 0 AS prio
        FROM public.agencies ow
        WHERE ow.owner_user_id = r.user_id
          AND ow.is_active = true
          AND ow.banned_at IS NULL
      ) src
      JOIN public.agencies a ON a.id = src.agency_id
      LEFT JOIN public.regional_divisions rd ON rd.id = a.division_id
      WHERE a.is_active = true
        AND a.banned_at IS NULL
      ORDER BY src.prio ASC, a.created_at ASC
      LIMIT 1
    ) fam ON true
    LEFT JOIN LATERAL (
      SELECT
        lb.id AS broadcast_id,
        lb.channel_id,
        lb.viewer_count
      FROM famo_private.broadcasts lb
      WHERE lb.host_id = r.user_id
        AND lb.state = 'live'
        AND lb.visibility = 'public'
        AND COALESCE(lb.qa_test, false) = false
        AND lb.observed_at > now() - interval '3 minutes'
      ORDER BY lb.started_at DESC NULLS LAST
      LIMIT 1
    ) lv ON true
  ),
  top_rows AS (
    SELECT *
    FROM enriched
    WHERE rank <= v_limit
    ORDER BY rank ASC
  ),
  caller_row AS (
    SELECT
      e.*,
      (
        SELECT prev.score - e.score
        FROM ranked prev
        WHERE prev.rank = e.rank - 1
        LIMIT 1
      ) AS next_rank_gap
    FROM enriched e
    WHERE v_caller IS NOT NULL
      AND e.user_id = v_caller
    LIMIT 1
  )
  SELECT
    (SELECT COUNT(*)::integer FROM ranked),
    COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.rank ASC) FROM top_rows t), '[]'::jsonb),
    CASE
      WHEN v_caller IS NULL THEN NULL
      WHEN v_caller_excluded THEN jsonb_build_object(
        'is_staff_excluded', true,
        'rank', NULL,
        'score', 0
      )
      WHEN EXISTS (SELECT 1 FROM caller_row) THEN (
        SELECT jsonb_build_object(
          'is_staff_excluded', false,
          'rank', cr.rank,
          'user_id', cr.user_id,
          'profile_id', cr.profile_id,
          'name', cr.name,
          'avatar_url', cr.avatar_url,
          'verified', cr.verified,
          'vip_number', cr.vip_number,
          'score', cr.score,
          'next_rank_gap', GREATEST(COALESCE(cr.next_rank_gap, 0), 0),
          'gifts_count', cr.gifts_count,
          'coins_total', cr.coins_total,
          'hosts_supported', cr.hosts_supported,
          'pk_wins', cr.pk_wins,
          'pk_rounds', cr.pk_rounds,
          'pk_points', cr.pk_points,
          'pk_win_streak', cr.pk_win_streak,
          'broadcasts_count', cr.broadcasts_count,
          'peak_viewers', cr.peak_viewers,
          'total_likes', cr.total_likes,
          'family_name', cr.family_name,
          'division_name', cr.division_name,
          'is_live_now', cr.is_live_now,
          'active_broadcast_id', cr.active_broadcast_id,
          'active_channel_id', cr.active_channel_id
        )
        FROM caller_row cr
      )
      ELSE jsonb_build_object(
        'is_staff_excluded', false,
        'rank', NULL,
        'score', 0,
        'next_rank_gap', COALESCE((SELECT MIN(r.score) FROM ranked r WHERE r.rank <= v_limit), 0)
      )
    END
  INTO v_total_ranked, v_entries, v_my_rank;

  RETURN jsonb_build_object(
    'tab', v_tab,
    'period', v_period,
    'period_start', v_since,
    'live_now_count', v_live_now_count,
    'total_ranked', v_total_ranked,
    'entries', v_entries,
    'my_rank', v_my_rank
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_live_broadcast_leaderboard(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_live_broadcast_leaderboard(text, text, integer) TO anon, authenticated;

-- Mark the deferred PK leaderboard enhancement as completed
UPDATE public.admin_deferred_enhancements
SET
  status = 'completed',
  completed_at = now(),
  updated_at = now(),
  completion_note = COALESCE(NULLIF(TRIM(completion_note), '') || E'\n\n', '')
    || 'Completed (2027-01-02): Built /live-leaderboard with 4 tabs (Top Live Hosts, PK Champions 1v1 & 2v2, Top Supporters, Most Active Broadcasters), daily/weekly/monthly periods, live watch links, personal rank footer, strict admin/staff exclusion, and Explore FAMO showcase replacement.'
WHERE id = '0da75472-10e3-40c1-90a3-dfe8895416e6';

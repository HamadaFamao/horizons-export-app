-- Phase 3.2: Fix Active Circle Online Demo Count & Priority Ordering
-- 100% Additive & Idempotent

CREATE OR REPLACE FUNCTION public.get_active_social_circle(p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 60), 1), 120);
  v_allow_demo_circle boolean := false;
  v_people jsonb := '[]'::jsonb;
  v_online_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'online_count', 0, 'people', '[]'::jsonb);
  END IF;

  SELECT (COALESCE(s.online_presence_enabled, false) AND COALESCE(s.show_in_active_circle, true))
    INTO v_allow_demo_circle
    FROM public.demo_visitor_settings s
   WHERE s.id = 1;

  v_allow_demo_circle := COALESCE(v_allow_demo_circle, false);

  WITH friend_ids AS (
    SELECT CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS target_id
    FROM public.user_friends f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  follow_ids AS (
    SELECT uf.following_id AS target_id
    FROM public.user_follows uf
    WHERE uf.follower_id = v_uid
  ),
  circle_ids AS (
    SELECT
      target_id,
      EXISTS(SELECT 1 FROM friend_ids fr WHERE fr.target_id = u.target_id) AS is_friend,
      EXISTS(SELECT 1 FROM follow_ids fl WHERE fl.target_id = u.target_id) AS is_following,
      false AS is_suggested
    FROM (
      SELECT target_id FROM friend_ids
      UNION
      SELECT target_id FROM follow_ids
    ) u
    WHERE u.target_id IS NOT NULL AND u.target_id <> v_uid
  ),
  mutual_friend_counts AS (
    SELECT
      CASE WHEN f2.requester_id = fr.target_id THEN f2.addressee_id ELSE f2.requester_id END AS candidate_id,
      count(DISTINCT fr.target_id)::integer AS mutual_count
    FROM friend_ids fr
    JOIN public.user_friends f2
      ON f2.status = 'accepted'
     AND (f2.requester_id = fr.target_id OR f2.addressee_id = fr.target_id)
    GROUP BY 1
  ),
  recent_posts AS (
    SELECT
      p.user_id AS candidate_id,
      count(*)::integer AS recent_post_count,
      COALESCE(sum(least(COALESCE(p.view_count, 0), 3000)), 0)::integer AS total_views
    FROM public.posts p
    WHERE COALESCE(p.is_active, true) = true
      AND COALESCE(p.is_public, true) = true
      AND p.created_at > now() - interval '60 days'
      AND p.user_id IS NOT NULL
      AND p.user_id <> v_uid
    GROUP BY p.user_id
  ),
  follower_totals AS (
    SELECT uf.following_id AS candidate_id, count(*)::integer AS followers_count
    FROM public.user_follows uf
    GROUP BY uf.following_id
  ),
  real_suggested AS (
    SELECT
      pr.id AS target_id,
      false AS is_friend,
      false AS is_following,
      true AS is_suggested,
      0 AS demo_rank
    FROM public.profiles pr
    LEFT JOIN mutual_friend_counts mfc ON mfc.candidate_id = pr.id
    LEFT JOIN recent_posts rp ON rp.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND NOT famo_private.is_demo_visitor_account(pr.id)
      AND NOT EXISTS (SELECT 1 FROM circle_ids ci WHERE ci.target_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
      AND (
        COALESCE(mfc.mutual_count, 0) > 0
        OR COALESCE(rp.recent_post_count, 0) > 0
        OR COALESCE(ft.followers_count, 0) > 0
        OR GREATEST(pr.last_seen_at, pr.last_seen) > now() - interval '30 days'
        OR EXISTS (
          SELECT 1 FROM famo_private.broadcasts b
          WHERE b.host_id = pr.id AND b.qa_test = false AND b.ended_at IS NULL AND b.state IN ('live', 'reconnecting')
        )
        OR EXISTS (
          SELECT 1 FROM public.live_room_participants lrp
          JOIN public.live_rooms lr ON lr.id = lrp.room_id
          WHERE lrp.user_id = pr.id AND lrp.left_at IS NULL AND COALESCE(lrp.is_banned, false) = false
            AND lrp.last_seen_at > now() - interval '3 minutes'
            AND lr.status = 'active' AND lr.is_active = true AND lr.visibility = 'public'
        )
      )
    ORDER BY
      COALESCE(mfc.mutual_count, 0) DESC,
      (COALESCE(rp.recent_post_count, 0) * 8 + COALESCE(ft.followers_count, 0) * 2 + LEAST(COALESCE(rp.total_views, 0), 3000) / 30) DESC,
      GREATEST(pr.last_seen_at, pr.last_seen) DESC NULLS LAST
    LIMIT 24
  ),
  demo_suggested AS (
    SELECT
      pr.id AS target_id,
      false AS is_friend,
      false AS is_following,
      true AS is_suggested,
      1 AS demo_rank
    FROM public.profiles pr
    WHERE v_allow_demo_circle = true
      AND pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND famo_private.is_demo_visitor_account(pr.id)
      AND NULLIF(pg_catalog.btrim(coalesce(pr.name, '')), '') IS NOT NULL
      AND pr.name NOT ILIKE '%QA%'
      AND pr.name NOT ILIKE '%test%'
      AND pr.name !~ '[()]'
      AND GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) > now() - interval '3 minutes'
      AND NOT EXISTS (SELECT 1 FROM circle_ids ci WHERE ci.target_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
    ORDER BY GREATEST(pr.last_seen_at, pr.last_seen) DESC NULLS LAST
    LIMIT v_lim
  ),
  combined_ids AS (
    SELECT target_id, is_friend, is_following, is_suggested, 0 AS demo_rank FROM circle_ids
    UNION ALL
    SELECT target_id, is_friend, is_following, is_suggested, demo_rank FROM real_suggested
    UNION ALL
    SELECT target_id, is_friend, is_following, is_suggested, demo_rank FROM demo_suggested
  ),
  enriched AS (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      GREATEST(pr.last_seen_at, pr.last_seen) AS last_active_at,
      ci.is_friend,
      ci.is_following,
      ci.is_suggested,
      ci.demo_rank,
      COALESCE(mfc.mutual_count, 0) AS mutual_count,
      (COALESCE(rp.recent_post_count, 0) * 8 + COALESCE(ft.followers_count, 0) * 2 + LEAST(COALESCE(rp.total_views, 0), 3000) / 30)::integer AS engagement_score,
      (
        SELECT b.id
        FROM famo_private.broadcasts b
        WHERE b.host_id = pr.id
          AND b.qa_test = false
          AND b.ended_at IS NULL
          AND b.state IN ('live', 'reconnecting')
        ORDER BY b.started_at DESC NULLS LAST
        LIMIT 1
      ) AS live_broadcast_id,
      (
        SELECT lr.id
        FROM public.live_room_participants lrp
        JOIN public.live_rooms lr ON lr.id = lrp.room_id
        WHERE lrp.user_id = pr.id
          AND lrp.left_at IS NULL
          AND COALESCE(lrp.is_banned, false) = false
          AND lrp.last_seen_at > now() - interval '3 minutes'
          AND lr.status = 'active'
          AND lr.is_active = true
          AND lr.visibility = 'public'
        ORDER BY lrp.last_seen_at DESC
        LIMIT 1
      ) AS active_room_id
    FROM combined_ids ci
    JOIN public.profiles pr ON pr.id = ci.target_id
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    LEFT JOIN mutual_friend_counts mfc ON mfc.candidate_id = pr.id
    LEFT JOIN recent_posts rp ON rp.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE COALESCE(pr.is_blocked, false) = false
      AND (NOT famo_private.is_demo_visitor_account(pr.id) OR v_allow_demo_circle)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
  ),
  scored AS (
    SELECT
      e.*,
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) AS is_online
    FROM enriched e
    ORDER BY
      (e.live_broadcast_id IS NOT NULL) DESC,
      (e.active_room_id IS NOT NULL) DESC,
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) DESC,
      (e.demo_rank = 0) DESC,
      (e.is_friend OR e.is_following) DESC,
      e.is_friend DESC,
      e.mutual_count DESC,
      e.engagement_score DESC,
      e.last_active_at DESC NULLS LAST
    LIMIT v_lim
  )
  SELECT
    COALESCE(count(*) FILTER (WHERE is_online), 0)::integer,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'profile_id', profile_id,
        'name', name,
        'avatar_url', avatar_url,
        'verified', verified,
        'is_vip', is_vip,
        'level', level,
        'last_active_at', last_active_at,
        'is_friend', is_friend,
        'is_following', is_following,
        'is_suggested', is_suggested,
        'is_online', is_online,
        'live_broadcast_id', live_broadcast_id,
        'active_room_id', active_room_id
      )
    ), '[]'::jsonb)
  INTO v_online_count, v_people
  FROM scored;

  RETURN jsonb_build_object(
    'success', true,
    'online_count', v_online_count,
    'people', v_people
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_active_social_circle(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_social_circle(integer) TO service_role;

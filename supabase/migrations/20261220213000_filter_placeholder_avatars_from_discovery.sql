-- Exclude accounts with placeholder/default/missing avatars from Active Circle and all discovery/search surfaces

BEGIN;

-- 1. Central helper: true only when avatar is a genuine uploaded photo (not missing or placeholder)
CREATE OR REPLACE FUNCTION famo_private.has_real_avatar(
  p_avatar_url text,
  p_is_placeholder boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT
    NOT COALESCE(p_is_placeholder, false)
    AND NULLIF(pg_catalog.btrim(COALESCE(p_avatar_url, '')), '') IS NOT NULL
    AND pg_catalog.btrim(p_avatar_url) !~* '(^/defaults/|temp-profile-cartoon|default[-_]?avatar|placeholder|ui-avatars|dicebear)';
$$;

-- 2. Keep quality_complete aligned with real avatar rule
CREATE OR REPLACE FUNCTION famo_private.quality_complete(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user
      AND NULLIF(pg_catalog.btrim(p.name), '') IS NOT NULL
      AND (
        famo_private.has_real_avatar(p.avatar_url, p.avatar_is_placeholder)
        OR famo_identity.has_current_private_avatar(p.id)
      )
  );
$$;

-- 3. Update get_active_social_circle: real avatars only in real_suggested, demo_suggested, and enriched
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
      AND famo_private.has_real_avatar(pr.avatar_url, pr.avatar_is_placeholder)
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
      AND famo_private.has_real_avatar(pr.avatar_url, pr.avatar_is_placeholder)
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
      AND famo_private.has_real_avatar(pr.avatar_url, pr.avatar_is_placeholder)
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

-- 4. Update get_suggested_accounts_to_follow: real avatars only
CREATE OR REPLACE FUNCTION public.get_suggested_accounts_to_follow(p_limit integer DEFAULT 16)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 16), 1), 40);
  v_suggestions jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'suggestions', '[]'::jsonb);
  END IF;

  WITH my_friends AS (
    SELECT CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS person_id
    FROM public.user_friends f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  my_following AS (
    SELECT uf.following_id AS person_id
    FROM public.user_follows uf
    WHERE uf.follower_id = v_uid
  ),
  my_liked_posts AS (
    SELECT post_id FROM public.post_likes
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 60
  ),
  my_commented_posts AS (
    SELECT post_id FROM public.post_comments
    WHERE user_id = v_uid AND COALESCE(is_active, true) = true
    ORDER BY created_at DESC
    LIMIT 40
  ),
  my_engaged_posts AS (
    SELECT p.content_kind, p.language, p.hashtags
    FROM public.posts p
    WHERE p.id IN (SELECT post_id FROM my_liked_posts UNION SELECT post_id FROM my_commented_posts)
  ),
  my_interest_tags AS (
    SELECT DISTINCT lower(btrim(ht)) AS tag
    FROM my_engaged_posts mep, LATERAL unnest(COALESCE(mep.hashtags, ARRAY[]::text[])) AS ht
    WHERE nullif(btrim(ht), '') IS NOT NULL
  ),
  my_interest_kinds AS (
    SELECT DISTINCT mep.content_kind
    FROM my_engaged_posts mep
    WHERE nullif(btrim(coalesce(mep.content_kind, '')), '') IS NOT NULL
  ),
  fof_edges AS (
    SELECT
      CASE WHEN f.requester_id = mf.person_id THEN f.addressee_id ELSE f.requester_id END AS candidate_id,
      mf.person_id AS via_id
    FROM my_friends mf
    JOIN public.user_friends f
      ON f.status = 'accepted'
     AND (f.requester_id = mf.person_id OR f.addressee_id = mf.person_id)
  ),
  fof_counts AS (
    SELECT candidate_id, count(DISTINCT via_id)::integer AS mutual_count
    FROM fof_edges
    WHERE candidate_id IS NOT NULL
      AND candidate_id <> v_uid
    GROUP BY candidate_id
  ),
  recent_creator_stats AS (
    SELECT
      p.user_id AS candidate_id,
      count(*)::integer AS recent_posts,
      COALESCE(sum(least(COALESCE(p.view_count, 0), 5000)), 0)::integer AS total_views,
      count(*) FILTER (
        WHERE (EXISTS (SELECT 1 FROM my_interest_kinds mik WHERE mik.content_kind = p.content_kind))
           OR (EXISTS (
             SELECT 1
             FROM unnest(COALESCE(p.hashtags, ARRAY[]::text[])) ht
             JOIN my_interest_tags mit ON mit.tag = lower(btrim(ht))
           ))
      )::integer AS interest_matches,
      COALESCE((
        SELECT count(*)
        FROM public.post_likes pl
        WHERE pl.post_id = ANY(array_agg(p.id))
      ), 0)::integer AS likes_received,
      COALESCE((
        SELECT count(*)
        FROM public.post_comments pc
        WHERE pc.post_id = ANY(array_agg(p.id))
          AND COALESCE(pc.is_active, true) = true
      ), 0)::integer AS comments_received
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
  candidates AS (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      GREATEST(pr.last_seen_at, pr.last_seen) AS last_active_at,
      COALESCE(fc.mutual_count, 0) AS mutual_count,
      COALESCE(rcs.interest_matches, 0) AS interest_matches,
      COALESCE(ft.followers_count, 0) AS followers_count,
      (
        COALESCE(rcs.recent_posts, 0) * 8
        + COALESCE(rcs.likes_received, 0) * 2
        + COALESCE(rcs.comments_received, 0) * 3
        + LEAST(COALESCE(rcs.total_views, 0), 3000) / 30
        + COALESCE(ft.followers_count, 0) * 2
      )::integer AS engagement_score
    FROM public.profiles pr
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    LEFT JOIN fof_counts fc ON fc.candidate_id = pr.id
    LEFT JOIN recent_creator_stats rcs ON rcs.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND famo_private.has_real_avatar(pr.avatar_url, pr.avatar_is_placeholder)
      AND NOT EXISTS (SELECT 1 FROM my_following mf WHERE mf.person_id = pr.id)
      AND NOT EXISTS (SELECT 1 FROM my_friends mfr WHERE mfr.person_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
      AND (
        COALESCE(fc.mutual_count, 0) > 0
        OR COALESCE(rcs.recent_posts, 0) > 0
        OR COALESCE(ft.followers_count, 0) > 0
        OR GREATEST(pr.last_seen_at, pr.last_seen) > now() - interval '30 days'
      )
  ),
  ranked AS (
    SELECT
      c.*,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '5 minutes') AS is_online,
      CASE
        WHEN c.mutual_count > 0 THEN 'mutual_friends'
        WHEN c.interest_matches > 0 THEN 'shared_interests'
        ELSE 'high_engagement'
      END AS reason_code,
      (
        c.mutual_count * 45
        + c.interest_matches * 22
        + c.engagement_score
        + CASE WHEN c.last_active_at > now() - interval '24 hours' THEN 12 ELSE 0 END
        + CASE WHEN c.verified THEN 10 ELSE 0 END
      ) AS total_rank_score
    FROM candidates c
    ORDER BY total_rank_score DESC, c.last_active_at DESC NULLS LAST, c.profile_id ASC
    LIMIT v_lim
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', user_id,
      'profile_id', profile_id,
      'name', name,
      'avatar_url', avatar_url,
      'verified', verified,
      'is_vip', is_vip,
      'level', level,
      'is_online', is_online,
      'reason_code', reason_code,
      'mutual_count', mutual_count,
      'interest_matches', interest_matches,
      'engagement_score', engagement_score,
      'followers_count', followers_count
    )
  ), '[]'::jsonb)
  INTO v_suggestions
  FROM ranked;

  RETURN jsonb_build_object(
    'success', true,
    'suggestions', v_suggestions
  );
END;
$function$;

-- 5. Update get_recommended_famo_people: use centralized real avatar check
CREATE OR REPLACE FUNCTION public.get_recommended_famo_people(p_limit integer DEFAULT 18)
RETURNS TABLE(profile_id bigint, name text, avatar_url text, age integer, gender text, living_in text, "from" text, country_code text, is_active boolean, last_seen timestamp with time zone, mutual_count integer, same_country boolean, reason_kind text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me_cc text := NULL;
  v_me_from_cc text := NULL;
  v_lim integer := least(greatest(coalesce(p_limit, 18), 1), 30);
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''))),
      upper(coalesce(NULLIF(btrim(p.from_code), ''), NULLIF(btrim(p.from_country_code), '')))
    INTO v_me_cc, v_me_from_cc
    FROM public.profiles p
    WHERE p.id = v_uid;
  END IF;

  RETURN QUERY
  WITH my_follows AS (
    SELECT uf.following_id
    FROM public.user_follows uf
    WHERE v_uid IS NOT NULL AND uf.follower_id = v_uid
  ),
  my_families AS (
    SELECT am.agency_id
    FROM public.agency_memberships am
    WHERE v_uid IS NOT NULL AND am.user_id = v_uid AND am.left_at IS NULL
  ),
  fof AS (
    SELECT uf2.following_id AS candidate_id, count(DISTINCT uf2.follower_id)::integer AS m_cnt
    FROM public.user_follows uf2
    JOIN my_follows mf ON mf.following_id = uf2.follower_id
    WHERE v_uid IS NOT NULL
      AND uf2.following_id <> v_uid
    GROUP BY uf2.following_id
  ),
  candidates AS (
    SELECT
      p.profile_id,
      p.name,
      p.avatar_url,
      p.age,
      p.gender,
      p.living_in,
      p."from",
      coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), '')) AS country_code,
      (NOT coalesce(p.is_blocked, false)) AS is_active,
      coalesce(p.last_seen, p.last_seen_at) AS last_seen,
      coalesce(f.m_cnt, 0) AS mutual_count,
      (
        v_me_cc IS NOT NULL
        AND upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), '')) = v_me_cc
      ) AS same_country,
      (
        v_uid IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.agency_memberships am2
          JOIN my_families myf ON myf.agency_id = am2.agency_id
          WHERE am2.user_id = p.id AND am2.left_at IS NULL
        )
      ) AS same_family,
      (
        v_me_from_cc IS NOT NULL
        AND upper(coalesce(NULLIF(btrim(p.from_code), ''), NULLIF(btrim(p.from_country_code), ''), '')) = v_me_from_cc
      ) AS same_origin
    FROM public.profiles p
    LEFT JOIN fof f ON f.candidate_id = p.id
    WHERE coalesce(p.is_blocked, false) = false
      AND nullif(btrim(p.name), '') IS NOT NULL
      AND famo_private.has_real_avatar(p.avatar_url, p.avatar_is_placeholder)
      AND p.profile_id IS NOT NULL
      AND (v_uid IS NULL OR p.id <> v_uid)
      AND (v_uid IS NULL OR famo_private.connections_allowed(v_uid, p.id))
      AND (v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM my_follows mf WHERE mf.following_id = p.id))
  )
  SELECT
    c.profile_id,
    c.name,
    c.avatar_url,
    c.age,
    c.gender,
    c.living_in,
    c."from",
    c.country_code,
    c.is_active,
    c.last_seen,
    c.mutual_count,
    c.same_country,
    CASE
      WHEN c.mutual_count > 0 THEN 'mutual'
      WHEN c.same_country THEN 'nearby'
      WHEN c.same_family OR c.same_origin THEN 'community'
      ELSE 'active'
    END AS reason_kind
  FROM candidates c
  ORDER BY
    (c.mutual_count > 0) DESC,
    c.same_country DESC,
    c.same_family DESC,
    c.mutual_count DESC,
    c.same_origin DESC,
    c.last_seen DESC NULLS LAST
  LIMIT v_lim;
END;
$function$;

-- 6. Update search_profiles_rpc: real avatars only
CREATE OR REPLACE FUNCTION public.search_profiles_rpc(p_query text DEFAULT NULL::text, p_min_age integer DEFAULT NULL::integer, p_max_age integer DEFAULT NULL::integer, p_gender text DEFAULT NULL::text, p_living_in text DEFAULT NULL::text, p_interests text[] DEFAULT NULL::text[], p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(profile_id bigint, name text, avatar_url text, age integer, gender text, living_in text, "from" text, country_code text, is_active boolean, last_seen timestamp with time zone)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        p.profile_id,
        p.name,
        p.avatar_url,
        p.age,
        p.gender,
        p.living_in,
        p."from",
        p.living_in_code as country_code,
        (NOT COALESCE(p.is_blocked, false)) as is_active,
        p.last_seen
    FROM public.profiles p
    WHERE
        famo_private.profile_presentable(p.id) AND famo_private.quality_can_browse()
        AND (not famo_private.quality_enabled() or famo_private.quality_complete(p.id))
        AND famo_private.has_real_avatar(p.avatar_url, p.avatar_is_placeholder)
        AND (p.is_blocked IS FALSE OR p.is_blocked IS NULL)
        AND (
            p_query IS NULL
            OR p_query = ''
            OR p.name ILIKE '%' || p_query || '%'
            OR p.profile_id::text = btrim(p_query)
            OR EXISTS (
                SELECT 1 FROM premium_id_private.leases l
                WHERE l.user_id = p.id AND l.number = btrim(p_query)
                  AND auth.uid() IS NOT NULL
                  AND (SELECT enabled FROM premium_id_private.settings)
                  AND NOT l.suspended AND l.revoked_at IS NULL AND l.released_at IS NULL
                  AND l.starts_at <= statement_timestamp() AND statement_timestamp() < l.expires_at
            )
        )
        AND (p_min_age IS NULL OR p.age >= p_min_age)
        AND (p_max_age IS NULL OR p.age <= p_max_age)
        AND (p_gender IS NULL OR p_gender = 'all' OR p.gender = p_gender)
        AND (
            p_living_in IS NULL
            OR p_living_in = ''
            OR p.living_in ILIKE '%' || p_living_in || '%'
            OR p.living_in_code = p_living_in
        )
        AND (
            p_interests IS NULL
            OR p_interests = ARRAY[]::text[]
            OR p.interests && p_interests
        )
    ORDER BY p.last_seen DESC NULLS LAST, p.created_at DESC
    LIMIT p_limit
    OFFSET p_offset;
END;
$function$;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261220213000', 'filter_placeholder_avatars_from_discovery')
ON CONFLICT (version) DO NOTHING;

COMMIT;

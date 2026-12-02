-- Phase 2.4: Strict 1-on-1 Business Page Messaging Privacy + Real Geographic Analytics
-- 100% Additive & Idempotent

-- ---------------------------------------------------------------------------
-- 1. Helper: Resolve 2-letter uppercase ISO country code from profile
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_profile_country_code(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    CASE
      WHEN NULLIF(btrim(pr.living_in_code), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(pr.living_in_code))
      WHEN NULLIF(btrim(pr.living_in_country_code), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(pr.living_in_country_code))
      WHEN NULLIF(btrim(pr.country), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(pr.country))
      WHEN NULLIF(btrim(pr.living_in), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(pr.living_in))
      WHEN NULLIF(btrim(pr.from_country_code), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(pr.from_country_code))
      ELSE NULL
    END
  INTO v_raw
  FROM public.profiles pr
  WHERE pr.id = p_user_id;

  RETURN v_raw;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Strict Business Page Management Helper (NO blanket is_admin bypass)
--    Only page owners and explicitly assigned business_page_moderators qualify.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.business_page_can_manage(
  p_page_id uuid,
  p_user_id uuid,
  p_perm text DEFAULT 'any'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_page_id IS NULL OR p_user_id IS NULL THEN false
    WHEN EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_page_id AND bp.owner_user_id = p_user_id
    ) THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.business_page_moderators m
      WHERE m.page_id = p_page_id
        AND m.user_id = p_user_id
        AND CASE lower(coalesce(p_perm, 'any'))
          WHEN 'team' THEN m.role = 'admin'
          WHEN 'publish' THEN (m.role = 'admin' OR m.can_publish)
          WHEN 'messages' THEN (m.role = 'admin' OR m.can_reply_messages)
          WHEN 'analytics' THEN (m.role = 'admin' OR m.can_view_analytics)
          WHEN 'edit' THEN (m.role = 'admin' OR m.can_edit_page)
          ELSE true
        END
    )
  END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Update get_business_page_detail: Remove platform_admin role leakage &
--    expose visitor_unread_count for the visitor's own private 1-on-1 thread.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_mod public.business_page_moderators%rowtype;
  v_is_owner boolean := false;
  v_viewer_role text := NULL;
  v_is_following boolean := false;
  v_active_verified boolean := false;
  v_can_renew boolean := false;
  v_mods_count integer := 0;
  v_unread_count integer := 0;
  v_visitor_unread_count integer := 0;
  v_can_publish boolean := false;
  v_can_reply boolean := false;
  v_can_analytics boolean := false;
  v_can_edit boolean := false;
  v_can_team boolean := false;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (
      bp.is_active = true
      OR bp.owner_user_id = v_uid
      OR COALESCE(public.is_admin(v_uid), false)
      OR public.business_page_can_manage(bp.id, v_uid, 'any')
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr WHERE pr.id = v_page.owner_user_id;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = v_uid
    ) INTO v_is_following;

    v_is_owner := (v_uid = v_page.owner_user_id);

    IF v_is_owner THEN
      v_viewer_role := 'owner';
      v_can_publish := true;
      v_can_reply := true;
      v_can_analytics := true;
      v_can_edit := true;
      v_can_team := true;
    ELSE
      SELECT * INTO v_mod
      FROM public.business_page_moderators m
      WHERE m.page_id = v_page.id AND m.user_id = v_uid;

      IF FOUND THEN
        v_viewer_role := v_mod.role;
        v_can_publish := (v_mod.role = 'admin' OR v_mod.can_publish);
        v_can_reply := (v_mod.role = 'admin' OR v_mod.can_reply_messages);
        v_can_analytics := (v_mod.role = 'admin' OR v_mod.can_view_analytics);
        v_can_edit := (v_mod.role = 'admin' OR v_mod.can_edit_page);
        v_can_team := (v_mod.role = 'admin');
      END IF;
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_mods_count
  FROM public.business_page_moderators m
  WHERE m.page_id = v_page.id;

  IF v_can_reply THEN
    SELECT COALESCE(sum(t.unread_by_page), 0)::integer INTO v_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id AND COALESCE(t.is_archived, false) = false;
  ELSIF v_uid IS NOT NULL THEN
    SELECT COALESCE(t.unread_by_visitor, 0)::integer INTO v_visitor_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id
      AND t.visitor_user_id = v_uid
      AND COALESCE(t.is_archived, false) = false
    LIMIT 1;
  END IF;

  v_active_verified := (COALESCE(v_page.is_verified, false) AND (v_page.verified_until IS NULL OR v_page.verified_until > now()));
  v_can_renew := (
    (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NOT NULL)
    OR (NOT v_active_verified AND v_page.verified_until IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM public.kyc_verification_requests kr
      WHERE kr.business_page_id = v_page.id AND kr.status = 'approved'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'page', to_jsonb(v_page) || jsonb_build_object(
      'is_verified', v_active_verified,
      'raw_is_verified', COALESCE(v_page.is_verified, false),
      'is_permanent_verification', (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL),
      'can_renew_verification', v_can_renew,
      'owner', v_owner,
      'is_following', v_is_following,
      'is_owner', v_is_owner,
      'is_manager', (v_viewer_role IS NOT NULL),
      'viewer_role', v_viewer_role,
      'viewer_permissions', jsonb_build_object(
        'can_publish', v_can_publish,
        'can_reply_messages', v_can_reply,
        'can_view_analytics', v_can_analytics,
        'can_edit_page', v_can_edit,
        'can_manage_team', v_can_team
      ),
      'moderators_count', v_mods_count,
      'unread_messages_count', v_unread_count,
      'visitor_unread_count', COALESCE(v_visitor_unread_count, 0)
    )
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Store Viewer Country Code on Business Page Events + Backfill
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_page_events
  ADD COLUMN IF NOT EXISTS viewer_country_code text;

CREATE INDEX IF NOT EXISTS idx_bp_events_page_country
  ON public.business_page_events (page_id, viewer_country_code);

UPDATE public.business_page_events ev
SET viewer_country_code = public.resolve_profile_country_code(ev.viewer_user_id)
WHERE ev.viewer_country_code IS NULL
  AND ev.viewer_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_business_page_event(p_page_id uuid, p_event_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_country text;
BEGIN
  IF p_event_type NOT IN ('view', 'cta_click') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event_type');
  END IF;
  IF EXISTS (SELECT 1 FROM public.business_pages WHERE id = p_page_id AND owner_user_id = v_uid) THEN
    RETURN jsonb_build_object('success', true, 'counted', false);
  END IF;

  IF v_uid IS NOT NULL THEN
    v_country := public.resolve_profile_country_code(v_uid);
    INSERT INTO public.business_page_events (page_id, viewer_user_id, event_type, viewer_country_code)
    VALUES (p_page_id, v_uid, p_event_type, v_country)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', true, 'counted', false);
    END IF;
  END IF;

  IF p_event_type = 'view' THEN
    UPDATE public.business_pages SET views_count = views_count + 1 WHERE id = p_page_id;
  ELSE
    UPDATE public.business_pages SET clicks_count = clicks_count + 1 WHERE id = p_page_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'counted', true);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Upgrade get_business_page_analytics with Real Geographic Breakdown
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_page_analytics(
  p_page_id uuid,
  p_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days int := greatest(7, least(coalesce(p_days, 30), 90));
  v_since_date date := (current_date - (v_days - 1));
  v_since_ts timestamptz := v_since_date::timestamptz;
  v_bp public.business_pages%rowtype;
  v_period_views bigint := 0;
  v_period_clicks bigint := 0;
  v_period_followers bigint := 0;
  v_threads_count bigint := 0;
  v_unread_msgs bigint := 0;
  v_posts_count bigint := 0;
  v_moments_count bigint := 0;
  v_videos_count bigint := 0;
  v_photos_count bigint := 0;
  v_text_count bigint := 0;
  v_standard_views bigint := 0;
  v_moment_views bigint := 0;
  v_total_post_views bigint := 0;
  v_total_likes bigint := 0;
  v_total_comments bigint := 0;
  v_total_shares bigint := 0;
  v_total_saves bigint := 0;
  v_total_gifts bigint := 0;
  v_total_gift_gems bigint := 0;
  v_eng_rate numeric := 0;
  v_daily jsonb;
  v_top_posts jsonb;
  v_geo_period jsonb;
  v_geo_all jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'analytics') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT
    count(*) FILTER (WHERE event_type = 'view')::bigint,
    count(*) FILTER (WHERE event_type = 'cta_click')::bigint
  INTO v_period_views, v_period_clicks
  FROM public.business_page_events
  WHERE page_id = p_page_id AND event_day >= v_since_date;

  SELECT count(*)::bigint INTO v_period_followers
  FROM public.business_page_followers
  WHERE page_id = p_page_id AND created_at >= v_since_ts;

  SELECT
    count(*)::bigint,
    COALESCE(sum(unread_by_page), 0)::bigint
  INTO v_threads_count, v_unread_msgs
  FROM public.business_page_threads
  WHERE page_id = p_page_id AND COALESCE(is_archived, false) = false;

  SELECT
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment')::bigint,
    count(*) FILTER (WHERE content_kind = 'moment')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'video')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'photo')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'text')::bigint,
    COALESCE(sum(COALESCE(view_count, 0)) FILTER (WHERE content_kind IS DISTINCT FROM 'moment'), 0)::bigint,
    COALESCE(sum(COALESCE(view_count, 0)) FILTER (WHERE content_kind = 'moment'), 0)::bigint,
    COALESCE(sum(COALESCE(view_count, 0)), 0)::bigint
  INTO v_posts_count, v_moments_count, v_videos_count, v_photos_count, v_text_count, v_standard_views, v_moment_views, v_total_post_views
  FROM public.posts
  WHERE business_page_id = p_page_id AND is_active = true;

  SELECT
    COALESCE((SELECT count(*) FROM public.post_likes x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_comments x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true AND x.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_shares x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_saves x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_gifts x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT sum(COALESCE(x.gems_awarded, 0)) FROM public.post_gifts x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint
  INTO v_total_likes, v_total_comments, v_total_shares, v_total_saves, v_total_gifts, v_total_gift_gems;

  IF v_total_post_views > 0 THEN
    v_eng_rate := round(((v_total_likes + v_total_comments + v_total_shares + v_total_saves)::numeric / v_total_post_views::numeric) * 100, 2);
  END IF;

  WITH days AS (
    SELECT generate_series(v_since_date, current_date, interval '1 day')::date AS day
  ),
  ev AS (
    SELECT
      event_day AS day,
      count(*) FILTER (WHERE event_type = 'view')::bigint AS views,
      count(*) FILTER (WHERE event_type = 'cta_click')::bigint AS cta_clicks
    FROM public.business_page_events
    WHERE page_id = p_page_id AND event_day >= v_since_date
    GROUP BY event_day
  ),
  fol AS (
    SELECT created_at::date AS day, count(*)::bigint AS cnt
    FROM public.business_page_followers
    WHERE page_id = p_page_id AND created_at >= v_since_ts
    GROUP BY created_at::date
  ),
  pst AS (
    SELECT created_at::date AS day, count(*)::bigint AS cnt
    FROM public.posts
    WHERE business_page_id = p_page_id AND is_active = true AND created_at >= v_since_ts
    GROUP BY created_at::date
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', d.day,
        'views', COALESCE(ev.views, 0),
        'cta_clicks', COALESCE(ev.cta_clicks, 0),
        'new_followers', COALESCE(fol.cnt, 0),
        'posts_published', COALESCE(pst.cnt, 0)
      )
      ORDER BY d.day ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily
  FROM days d
  LEFT JOIN ev ON ev.day = d.day
  LEFT JOIN fol ON fol.day = d.day
  LEFT JOIN pst ON pst.day = d.day;

  WITH post_stats AS (
    SELECT
      p.id,
      p.type,
      p.content_kind,
      p.caption,
      p.thumbnail_url,
      p.media_url,
      p.created_at,
      COALESCE(p.view_count, 0)::bigint AS views,
      (SELECT count(*)::bigint FROM public.post_likes x WHERE x.post_id = p.id) AS likes,
      (SELECT count(*)::bigint FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active = true) AS comments,
      (SELECT count(*)::bigint FROM public.post_shares x WHERE x.post_id = p.id) AS shares,
      (SELECT count(*)::bigint FROM public.post_saves x WHERE x.post_id = p.id) AS saves,
      (SELECT count(*)::bigint FROM public.post_gifts x WHERE x.post_id = p.id) AS gifts
    FROM public.posts p
    WHERE p.business_page_id = p_page_id AND p.is_active = true
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ps.id,
        'type', ps.type,
        'content_kind', ps.content_kind,
        'caption', ps.caption,
        'thumbnail_url', ps.thumbnail_url,
        'media_url', ps.media_url,
        'created_at', ps.created_at,
        'views', ps.views,
        'likes', ps.likes,
        'comments', ps.comments,
        'shares', ps.shares,
        'saves', ps.saves,
        'gifts', ps.gifts,
        'engagement_rate', CASE
          WHEN ps.views > 0 THEN round(((ps.likes + ps.comments + ps.shares + ps.saves)::numeric / ps.views::numeric) * 100, 2)
          ELSE 0
        END
      )
      ORDER BY (ps.views + (ps.likes + ps.comments + ps.shares + ps.saves) * 5) DESC, ps.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_top_posts
  FROM (
    SELECT * FROM post_stats
    ORDER BY (views + (likes + comments + shares + saves) * 5) DESC, created_at DESC
    LIMIT 12
  ) ps;

  -- Real Geographic Audience Breakdown (period vs all_time)
  WITH raw_geo AS (
    SELECT
      CASE
        WHEN NULLIF(btrim(ev.viewer_country_code), '') ~ '^[A-Za-z]{2}$' THEN upper(btrim(ev.viewer_country_code))
        ELSE public.resolve_profile_country_code(ev.viewer_user_id)
      END AS country_code,
      ev.created_at AS ts,
      CASE WHEN ev.event_type = 'view' THEN 1::bigint ELSE 0::bigint END AS page_views,
      CASE WHEN ev.event_type = 'cta_click' THEN 1::bigint ELSE 0::bigint END AS cta_clicks,
      0::bigint AS followers,
      0::bigint AS post_views,
      0::bigint AS post_engagements
    FROM public.business_page_events ev
    WHERE ev.page_id = p_page_id

    UNION ALL

    SELECT
      public.resolve_profile_country_code(f.user_id) AS country_code,
      f.created_at AS ts,
      0::bigint AS page_views,
      0::bigint AS cta_clicks,
      1::bigint AS followers,
      0::bigint AS post_views,
      0::bigint AS post_engagements
    FROM public.business_page_followers f
    WHERE f.page_id = p_page_id

    UNION ALL

    SELECT
      public.resolve_profile_country_code(pv.user_id) AS country_code,
      COALESCE(pv.last_viewed_at, pv.created_at) AS ts,
      0::bigint AS page_views,
      0::bigint AS cta_clicks,
      0::bigint AS followers,
      greatest(1, COALESCE(pv.view_count, 1))::bigint AS post_views,
      0::bigint AS post_engagements
    FROM public.post_views pv
    JOIN public.posts p ON p.id = pv.post_id
    WHERE p.business_page_id = p_page_id AND p.is_active = true

    UNION ALL

    SELECT
      public.resolve_profile_country_code(pl.user_id) AS country_code,
      pl.created_at AS ts,
      0::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint
    FROM public.post_likes pl
    JOIN public.posts p ON p.id = pl.post_id
    WHERE p.business_page_id = p_page_id AND p.is_active = true

    UNION ALL

    SELECT
      public.resolve_profile_country_code(pc.user_id) AS country_code,
      pc.created_at AS ts,
      0::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint
    FROM public.post_comments pc
    JOIN public.posts p ON p.id = pc.post_id
    WHERE p.business_page_id = p_page_id AND p.is_active = true AND pc.is_active = true

    UNION ALL

    SELECT
      public.resolve_profile_country_code(ps.user_id) AS country_code,
      ps.created_at AS ts,
      0::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint
    FROM public.post_shares ps
    JOIN public.posts p ON p.id = ps.post_id
    WHERE p.business_page_id = p_page_id AND p.is_active = true

    UNION ALL

    SELECT
      public.resolve_profile_country_code(psa.user_id) AS country_code,
      psa.created_at AS ts,
      0::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint
    FROM public.post_saves psa
    JOIN public.posts p ON p.id = psa.post_id
    WHERE p.business_page_id = p_page_id AND p.is_active = true
  ),
  all_grouped AS (
    SELECT
      country_code,
      sum(page_views)::bigint AS page_views,
      sum(cta_clicks)::bigint AS cta_clicks,
      sum(followers)::bigint AS followers,
      sum(post_views)::bigint AS post_views,
      sum(post_engagements)::bigint AS post_engagements,
      sum(page_views + cta_clicks + followers + post_views + post_engagements)::bigint AS total_reach
    FROM raw_geo
    GROUP BY country_code
  ),
  all_totals AS (
    SELECT
      count(*) FILTER (WHERE country_code IS NOT NULL)::integer AS countries_reached,
      COALESCE(sum(total_reach) FILTER (WHERE country_code IS NOT NULL), 0)::bigint AS attributed_total,
      COALESCE(sum(total_reach) FILTER (WHERE country_code IS NULL), 0)::bigint AS unattributed_total
    FROM all_grouped
  ),
  all_top AS (
    SELECT *
    FROM all_grouped
    WHERE country_code IS NOT NULL
    ORDER BY total_reach DESC, page_views DESC, followers DESC, country_code ASC
    LIMIT 12
  ),
  period_grouped AS (
    SELECT
      country_code,
      sum(page_views)::bigint AS page_views,
      sum(cta_clicks)::bigint AS cta_clicks,
      sum(followers)::bigint AS followers,
      sum(post_views)::bigint AS post_views,
      sum(post_engagements)::bigint AS post_engagements,
      sum(page_views + cta_clicks + followers + post_views + post_engagements)::bigint AS total_reach
    FROM raw_geo
    WHERE ts >= v_since_ts
    GROUP BY country_code
  ),
  period_totals AS (
    SELECT
      count(*) FILTER (WHERE country_code IS NOT NULL)::integer AS countries_reached,
      COALESCE(sum(total_reach) FILTER (WHERE country_code IS NOT NULL), 0)::bigint AS attributed_total,
      COALESCE(sum(total_reach) FILTER (WHERE country_code IS NULL), 0)::bigint AS unattributed_total
    FROM period_grouped
  ),
  period_top AS (
    SELECT *
    FROM period_grouped
    WHERE country_code IS NOT NULL
    ORDER BY total_reach DESC, page_views DESC, followers DESC, country_code ASC
    LIMIT 12
  )
  SELECT
    jsonb_build_object(
      'countries_reached', (SELECT countries_reached FROM period_totals),
      'attributed_total', (SELECT attributed_total FROM period_totals),
      'unattributed_total', (SELECT unattributed_total FROM period_totals),
      'countries', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'country_code', pt.country_code,
            'total_reach', pt.total_reach,
            'page_views', pt.page_views,
            'cta_clicks', pt.cta_clicks,
            'followers', pt.followers,
            'post_views', pt.post_views,
            'post_engagements', pt.post_engagements,
            'share_pct', COALESCE(round((pt.total_reach::numeric / nullif(ptt.attributed_total, 0)::numeric) * 100, 1), 0)
          )
          ORDER BY pt.total_reach DESC, pt.page_views DESC, pt.followers DESC, pt.country_code ASC
        )
        FROM period_top pt CROSS JOIN period_totals ptt
      ), '[]'::jsonb)
    ),
    jsonb_build_object(
      'countries_reached', (SELECT countries_reached FROM all_totals),
      'attributed_total', (SELECT attributed_total FROM all_totals),
      'unattributed_total', (SELECT unattributed_total FROM all_totals),
      'countries', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'country_code', atp.country_code,
            'total_reach', atp.total_reach,
            'page_views', atp.page_views,
            'cta_clicks', atp.cta_clicks,
            'followers', atp.followers,
            'post_views', atp.post_views,
            'post_engagements', atp.post_engagements,
            'share_pct', COALESCE(round((atp.total_reach::numeric / nullif(att.attributed_total, 0)::numeric) * 100, 1), 0)
          )
          ORDER BY atp.total_reach DESC, atp.page_views DESC, atp.followers DESC, atp.country_code ASC
        )
        FROM all_top atp CROSS JOIN all_totals att
      ), '[]'::jsonb)
    )
  INTO v_geo_period, v_geo_all;

  RETURN jsonb_build_object(
    'success', true,
    'days', v_days,
    'summary', jsonb_build_object(
      'page_views_total', COALESCE(v_bp.views_count, 0),
      'cta_clicks_total', COALESCE(v_bp.clicks_count, 0),
      'followers_total', COALESCE(v_bp.followers_count, 0),
      'period_views', v_period_views,
      'period_cta_clicks', v_period_clicks,
      'period_new_followers', v_period_followers,
      'posts_count', v_posts_count,
      'moments_count', v_moments_count,
      'total_post_views', v_total_post_views,
      'total_likes', v_total_likes,
      'total_comments', v_total_comments,
      'total_shares', v_total_shares,
      'total_saves', v_total_saves,
      'total_gifts', v_total_gifts,
      'total_gift_gems', v_total_gift_gems,
      'engagement_rate', v_eng_rate,
      'threads_count', v_threads_count,
      'unread_messages_count', v_unread_msgs
    ),
    'content_breakdown', jsonb_build_object(
      'standard_posts', v_posts_count,
      'videos', v_videos_count,
      'photos', v_photos_count,
      'text_posts', v_text_count,
      'moments', v_moments_count,
      'standard_views', v_standard_views,
      'moment_views', v_moment_views
    ),
    'daily_series', v_daily,
    'top_posts', v_top_posts,
    'geo_breakdown', jsonb_build_object(
      'period', v_geo_period,
      'all_time', v_geo_all
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.resolve_profile_country_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_profile_country_code(uuid) TO authenticated, anon;

REVOKE ALL ON FUNCTION public.business_page_can_manage(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.business_page_can_manage(uuid, uuid, text) TO authenticated, anon;

GRANT EXECUTE ON FUNCTION public.get_business_page_detail(text) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.record_business_page_event(uuid, text) TO authenticated, anon;

REVOKE ALL ON FUNCTION public.get_business_page_analytics(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_business_page_analytics(uuid, integer) TO authenticated;

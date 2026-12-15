-- ============================================================================
-- Long-Video Episodes, Episode Albums, & Strict Short vs Long Video Separation
-- ============================================================================

-- 1. Allow `content_kind = 'long_video'` on public.posts
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_content_kind_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_content_kind_check CHECK (
  (content_kind IS NULL)
  OR (
    content_kind = 'moment'::text
    AND NOT (type IS DISTINCT FROM 'video'::text)
    AND repost_of IS NULL
    AND NULLIF(btrim(media_url), ''::text) IS NOT NULL
  )
  OR (
    content_kind = 'story'::text
    AND type = ANY (ARRAY['video'::text, 'photo'::text])
    AND repost_of IS NULL
    AND NULLIF(btrim(media_url), ''::text) IS NOT NULL
  )
  OR (
    content_kind = 'long_video'::text
    AND NOT (type IS DISTINCT FROM 'video'::text)
    AND repost_of IS NULL
    AND NULLIF(btrim(media_url), ''::text) IS NOT NULL
  )
);

-- 2. Update `public.create_post` to support `content_kind = 'long_video'` (up to 30 min)
CREATE OR REPLACE FUNCTION public.create_post(
  p_type text,
  p_caption text,
  p_media_url text,
  p_thumbnail_url text,
  p_visibility text,
  p_duration_seconds numeric DEFAULT NULL::numeric,
  p_audio_track_id uuid DEFAULT NULL::uuid,
  p_audio_volume numeric DEFAULT 1,
  p_hashtags text[] DEFAULT NULL::text[],
  p_language text DEFAULT NULL::text,
  p_country_code text DEFAULT NULL::text,
  p_filter_preset text DEFAULT NULL::text,
  p_text_overlays jsonb DEFAULT NULL::jsonb,
  p_trim_start_sec numeric DEFAULT NULL::numeric,
  p_trim_end_sec numeric DEFAULT NULL::numeric,
  p_request_id text DEFAULT NULL::text,
  p_original_audio boolean DEFAULT true,
  p_content_kind text DEFAULT NULL::text,
  p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_business_page_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_vis text := lower(btrim(coalesce(nullif(btrim(coalesce(p_visibility, '')), ''), 'public')));
  v_cap text := nullif(btrim(coalesce(p_caption, '')), '');
  v_media text := nullif(btrim(coalesce(p_media_url, '')), '');
  v_thumb text := nullif(btrim(coalesce(p_thumbnail_url, '')), '');
  v_content_kind text := lower(btrim(coalesce(p_content_kind, '')));
  v_expires_at timestamptz;
  v_max_video_dur numeric;
  v_media_path text;
  v_thumb_path text;
  v_err text;
  v_dur int;
  v_prof public.profiles;
  v_lang text;
  v_country text;
  v_hashtags text[];
  v_volume numeric := greatest(0, least(coalesce(p_audio_volume, 1), 1));
  v_id bigint;
  v_req text := nullif(btrim(coalesce(p_request_id, '')), '');
  v_filter text := lower(nullif(btrim(coalesce(p_filter_preset, '')), ''));
  v_is_biz boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'not_authenticated');
  END IF;
  IF v_req IS NOT NULL AND char_length(v_req) > 100 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_request_id');
  END IF;

  IF v_req IS NOT NULL THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true);
    END IF;
  END IF;

  IF p_business_page_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_business_page_id
        AND bp.is_active = true
        AND (bp.owner_user_id = v_uid OR public.business_page_can_manage(bp.id, v_uid, 'publish'))
    ) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_business_page');
    END IF;
    v_is_biz := true;
  END IF;

  IF v_type = 'image' THEN v_type := 'photo'; END IF;
  IF v_type NOT IN ('photo', 'video', 'text') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_type');
  END IF;

  IF v_content_kind IN ('', 'standard', 'post', 'feed') THEN
    v_content_kind := NULL;
  ELSIF v_content_kind = 'moment' THEN
    IF v_type <> 'video' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'moment_requires_video');
    END IF;
  ELSIF v_content_kind = 'story' THEN
    IF v_type NOT IN ('video', 'photo') THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'story_requires_media');
    END IF;
  ELSIF v_content_kind = 'long_video' THEN
    IF v_type <> 'video' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_type');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_content_kind');
  END IF;

  IF v_vis NOT IN ('public', 'friends', 'followers', 'private') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_visibility');
  END IF;
  IF v_cap IS NOT NULL AND char_length(v_cap) > 2200 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_too_long');
  END IF;
  IF v_type = 'text' AND v_cap IS NULL THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_required');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR coalesce(v_prof.is_blocked, false) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'account_unavailable');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.post_posting_bans b
    WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'posting_banned');
  END IF;
  IF famo_private.p4_post_rate_limited(v_uid, p_business_page_id) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'rate_limited');
  END IF;

  IF v_type = 'text' THEN
    v_media := NULL;
    v_thumb := NULL;
  ELSE
    IF v_media IS NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'media_required');
    END IF;
    v_media_path := famo_private.p4_media_path(v_media, v_uid);
    IF v_media_path IS NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_media_url');
    END IF;
    v_err := famo_private.p4_media_check(v_media_path, CASE WHEN v_type = 'video' THEN 'video' ELSE 'image' END);
    IF v_err IS NOT NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', v_err);
    END IF;
    IF v_thumb IS NOT NULL THEN
      v_thumb_path := famo_private.p4_media_path(v_thumb, v_uid);
      IF v_thumb_path IS NULL THEN
        RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_thumbnail_url');
      END IF;
      v_err := famo_private.p4_media_check(v_thumb_path, 'image');
      IF v_err IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'thumbnail_' || v_err);
      END IF;
    END IF;
  END IF;

  v_max_video_dur := CASE WHEN v_content_kind IS NULL OR v_content_kind = 'long_video' THEN 1802 ELSE 182 END;
  IF p_duration_seconds IS NOT NULL THEN
    IF p_duration_seconds < 0 OR (v_type = 'video' AND p_duration_seconds > v_max_video_dur) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_duration');
    END IF;
    v_dur := round(p_duration_seconds)::int;
  END IF;

  IF v_type <> 'video' THEN
    p_trim_start_sec := NULL;
    p_trim_end_sec := NULL;
  ELSE
    IF (p_trim_start_sec IS NOT NULL AND p_trim_start_sec < 0)
       OR (p_trim_end_sec IS NOT NULL AND p_trim_end_sec < 0)
       OR (p_trim_start_sec IS NOT NULL AND p_trim_end_sec IS NOT NULL AND p_trim_end_sec <= p_trim_start_sec) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_trim');
    END IF;
  END IF;

  v_is_biz := v_is_biz OR famo_private.p4_is_business(v_uid);
  IF p_audio_track_id IS NOT NULL THEN
    IF v_type = 'text' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_supported');
    END IF;
    IF NOT famo_private.p4_track_postable(p_audio_track_id, false) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_available');
    END IF;
    IF v_is_biz AND NOT famo_private.p4_track_postable(p_audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  IF v_filter = 'none' THEN v_filter := NULL; END IF;
  IF v_filter IS NOT NULL AND (char_length(v_filter) > 40 OR v_filter !~ '^[a-z0-9_-]+$') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_filter');
  END IF;
  IF p_text_overlays IS NOT NULL THEN
    IF jsonb_typeof(p_text_overlays) <> 'array'
       OR jsonb_array_length(p_text_overlays) > 30
       OR length(p_text_overlays::text) > 24000 THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_overlays');
    END IF;
  END IF;

  v_expires_at := CASE
    WHEN v_content_kind = 'story' THEN coalesce(p_expires_at, now() + interval '24 hours')
    ELSE p_expires_at
  END;

  v_lang := lower(left(nullif(btrim(coalesce(p_language, v_prof.settings->>'language', '')), ''), 10));
  v_country := upper(left(nullif(btrim(coalesce(p_country_code, v_prof.living_in_country_code, v_prof.from_country_code, '')), ''), 2));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN v_country := NULL; END IF;
  v_hashtags := famo_private.p4_extract_hashtags(v_cap, p_hashtags);

  BEGIN
    INSERT INTO public.posts (
      user_id, business_page_id, type, caption, media_url, thumbnail_url, duration_seconds,
      is_public, visibility, audio_track_id, audio_volume, original_audio,
      language, country_code, hashtags, filter_preset, text_overlays,
      trim_start_sec, trim_end_sec, request_id, moderation_status,
      content_kind, expires_at
    )
    VALUES (
      v_uid, p_business_page_id, v_type, v_cap, v_media, v_thumb, v_dur,
      (v_vis = 'public'), v_vis, p_audio_track_id, v_volume, coalesce(p_original_audio, true),
      v_lang, v_country, v_hashtags, v_filter, p_text_overlays,
      p_trim_start_sec, p_trim_end_sec, v_req, 'approved',
      v_content_kind, v_expires_at
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true);
    END IF;
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'conflict');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_id,
    'business_page_id', p_business_page_id,
    'content_kind', v_content_kind,
    'expires_at', v_expires_at,
    'error', NULL
  );
END;
$function$;

-- 3. Update `public.admin_create_user_post` to accept `long_video`
CREATE OR REPLACE FUNCTION public.admin_create_user_post(
  p_user_id uuid,
  p_type text,
  p_caption text DEFAULT NULL::text,
  p_media_url text DEFAULT NULL::text,
  p_visibility text DEFAULT 'public'::text,
  p_is_public boolean DEFAULT true,
  p_thumbnail_url text DEFAULT NULL::text,
  p_content_kind text DEFAULT NULL::text,
  p_duration_seconds numeric DEFAULT NULL::numeric,
  p_audio_track_id uuid DEFAULT NULL::uuid,
  p_audio_volume numeric DEFAULT 1,
  p_original_audio boolean DEFAULT true,
  p_filter_preset text DEFAULT 'none'::text,
  p_text_overlays jsonb DEFAULT '[]'::jsonb,
  p_trim_start_sec numeric DEFAULT NULL::numeric,
  p_trim_end_sec numeric DEFAULT NULL::numeric,
  p_hashtags text[] DEFAULT '{}'::text[]
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  post_id bigint;
  v_kind text := NULLIF(btrim(coalesce(p_content_kind, '')), '');
  v_expires timestamptz := NULL;
BEGIN
  PERFORM famo_private.require_user_management_access();

  IF v_kind = 'standard' THEN
    v_kind := NULL;
  END IF;

  IF p_type IS NULL OR p_type NOT IN ('photo', 'video', 'text')
     OR p_visibility IS NULL OR p_visibility NOT IN ('public', 'followers', 'friends', 'private')
     OR (v_kind IS NOT NULL AND v_kind NOT IN ('moment', 'story', 'long_video'))
     OR (v_kind = 'moment' AND p_type <> 'video')
     OR (v_kind = 'long_video' AND p_type <> 'video')
     OR (v_kind = 'story' AND p_type NOT IN ('video', 'photo')) THEN
    RAISE EXCEPTION 'invalid_post_content' USING ERRCODE = '22023';
  END IF;

  IF v_kind = 'story' THEN
    v_expires := now() + interval '24 hours';
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    content_kind,
    expires_at,
    caption,
    media_url,
    thumbnail_url,
    duration_seconds,
    visibility,
    is_public,
    audio_track_id,
    audio_volume,
    original_audio,
    filter_preset,
    text_overlays,
    trim_start_sec,
    trim_end_sec,
    hashtags
  )
  VALUES (
    p_user_id,
    p_type,
    v_kind,
    v_expires,
    p_caption,
    p_media_url,
    p_thumbnail_url,
    CASE WHEN p_duration_seconds IS NULL THEN NULL ELSE GREATEST(0, round(p_duration_seconds)::integer) END,
    p_visibility,
    coalesce(p_is_public, p_visibility = 'public'),
    p_audio_track_id,
    LEAST(1, GREATEST(0, coalesce(p_audio_volume, 1))),
    coalesce(p_original_audio, true),
    coalesce(NULLIF(btrim(p_filter_preset), ''), 'none'),
    coalesce(p_text_overlays, '[]'::jsonb),
    p_trim_start_sec,
    p_trim_end_sec,
    coalesce(p_hashtags, '{}'::text[])
  )
  RETURNING id INTO post_id;

  RETURN json_build_object('success', true, 'post_id', post_id);
END;
$function$;

-- 4. Update `public.get_ranked_feed_posts` to include `long_video` in general feed
--    and support `long_video` (episodes) vs `short_video` (reels) strict filtering
CREATE OR REPLACE FUNCTION public.get_ranked_feed_posts(
  p_feed_kind text DEFAULT 'foryou'::text,
  p_limit integer DEFAULT 15,
  p_offset integer DEFAULT 0,
  p_seed text DEFAULT NULL::text,
  p_content_kind text DEFAULT 'standard'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text := lower(coalesce(nullif(btrim(coalesce(p_feed_kind, '')), ''), 'foryou'));
  v_ck text := lower(coalesce(nullif(btrim(coalesce(p_content_kind, '')), ''), 'standard'));
  v_seed text := coalesce(nullif(btrim(coalesce(p_seed, '')), ''), gen_random_uuid()::text);
  v_limit int := greatest(1, least(coalesce(p_limit, 15), 50));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 1000));
  v_country text;
  v_lang text;
  v_w jsonb;
  k_completion float8; k_likes float8; k_comments float8; k_gifts float8; k_shares float8; k_saves float8;
  k_half float8; k_country float8; k_lang float8; k_follow float8; k_biz float8; k_vip float8;
  k_promo float8; k_seen float8; k_report float8; k_div float8;
  v_result jsonb;
BEGIN
  IF v_kind NOT IN ('foryou', 'following', 'video', 'latest', 'trending') THEN
    v_kind := 'foryou';
  END IF;

  IF v_kind = 'following' AND v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_w FROM public.feed_algorithm_weights;
  k_completion := coalesce((v_w->>'w_completion')::float8, 3);
  k_likes      := coalesce((v_w->>'w_likes')::float8, 1);
  k_comments   := coalesce((v_w->>'w_comments')::float8, 1.5);
  k_gifts      := coalesce((v_w->>'w_gifts')::float8, 2);
  k_shares     := coalesce((v_w->>'w_shares')::float8, 1.5);
  k_saves      := coalesce((v_w->>'w_saves')::float8, 1.2);
  k_half       := greatest(1, coalesce((v_w->>'w_recency_half_life_hours')::float8, 48));
  k_country    := coalesce((v_w->>'w_same_country')::float8, 0.6);
  k_lang       := coalesce((v_w->>'w_same_language')::float8, 0.4);
  k_follow     := coalesce((v_w->>'w_following')::float8, 1.5);
  k_biz        := coalesce((v_w->>'w_business_boost')::float8, 0.3);
  k_vip        := coalesce((v_w->>'w_vip_boost')::float8, 0.3);
  k_promo      := coalesce((v_w->>'w_promoted_boost')::float8, 2);
  k_seen       := coalesce((v_w->>'w_seen_penalty')::float8, 2.5);
  k_report     := coalesce((v_w->>'w_report_penalty')::float8, 1.5);
  k_div        := coalesce((v_w->>'w_author_diversity_penalty')::float8, 0.8);

  IF v_uid IS NOT NULL THEN
    SELECT upper(left(coalesce(pr.living_in_country_code, pr.from_country_code), 2)),
           lower(left(pr.settings->>'language', 2))
      INTO v_country, v_lang
      FROM public.profiles pr
     WHERE pr.id = v_uid;
  END IF;

  WITH cand AS (
    SELECT
      p.id,
      p.user_id,
      p.created_at,
      p.is_promoted,
      coalesce(p.view_count, 0) AS view_count,
      upper(left(coalesce(p.country_code, pr.living_in_country_code, pr.from_country_code), 2)) AS c_code,
      lower(left(coalesce(p.language, ''), 2)) AS c_lang,
      (coalesce(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS a_vip,
      coalesce((pr.settings->>'is_business') IN ('true','t','1'), false) AS a_biz
    FROM public.posts p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.is_active
      AND p.moderation_status = 'approved'
      AND p.type IN ('photo', 'video', 'text')
      AND CASE
            WHEN v_ck IN ('standard', 'post', 'posts', 'feed') THEN (
              p.content_kind IS NULL OR p.content_kind = 'long_video'
            )
            WHEN v_ck IN ('long_video', 'episodes', 'episode') THEN (
              p.type = 'video'
              AND (
                p.content_kind = 'long_video'
                OR (p.content_kind IS NULL AND coalesce(p.duration_seconds, 0) > 60)
              )
            )
            WHEN v_ck IN ('short_video', 'short_videos', 'reels') THEN (
              p.type = 'video'
              AND p.content_kind IS DISTINCT FROM 'story'
              AND p.content_kind IS DISTINCT FROM 'long_video'
              AND NOT (p.content_kind IS NULL AND coalesce(p.duration_seconds, 0) > 60)
            )
            WHEN v_ck IN ('moment', 'moments') THEN p.content_kind = 'moment'
            WHEN v_ck IN ('story', 'stories') THEN (
              p.content_kind = 'story'
              AND coalesce(p.expires_at, p.created_at + interval '24 hours') > now()
            )
            WHEN v_ck = 'all' THEN true
            ELSE (p.content_kind IS NULL OR p.content_kind = 'long_video')
          END
      AND (v_kind <> 'video' OR p.type = 'video')
      AND (v_kind <> 'following' OR EXISTS (
        SELECT 1 FROM public.user_follows f
        WHERE f.follower_id = v_uid AND f.following_id = p.user_id
      ))
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 800
  ), met AS (
    SELECT
      c.*,
      greatest(0::float8, extract(epoch FROM (now() - c.created_at)) / 3600.0) AS age_hours,
      (abs((('x' || substr(md5(v_seed || ':' || c.id::text), 1, 8))::bit(32)::int)::bigint)::numeric / 2147483647.0)::float8 AS jitter,
      (SELECT count(*) FROM public.post_likes x WHERE x.post_id = c.id)::float8 AS n_likes,
      (SELECT count(*) FROM public.post_comments x WHERE x.post_id = c.id AND x.is_active)::float8 AS n_comments,
      (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = c.id)::float8 AS n_gifts,
      (SELECT count(*) FROM public.post_shares x WHERE x.post_id = c.id)::float8 AS n_shares,
      (SELECT count(*) FROM public.post_saves x WHERE x.post_id = c.id)::float8 AS n_saves,
      (SELECT coalesce(sum(x.completion_ratio), 0) FROM public.post_views x WHERE x.post_id = c.id AND x.duration_ms > 0)::float8 AS comp_sum,
      (SELECT count(*) FROM public.post_views x WHERE x.post_id = c.id AND x.duration_ms > 0)::float8 AS comp_n,
      (SELECT count(*) FROM public.post_reports x WHERE x.post_id = c.id AND x.status = 'pending')::float8 AS n_reports,
      pv.last_viewed_at AS viewer_last_seen_at,
      coalesce(pv.view_count, 0) AS viewer_impressions,
      (v_uid IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.user_follows f WHERE f.follower_id = v_uid AND f.following_id = c.user_id
      )) AS is_following
    FROM cand c
    LEFT JOIN public.post_views pv
      ON v_uid IS NOT NULL
     AND pv.post_id = c.id
     AND pv.user_id = v_uid
  ), sc AS (
    SELECT
      m.*,
      power(0.5::float8, m.age_hours / (CASE WHEN v_kind = 'trending' THEN greatest(12::float8, k_half / 2) ELSE k_half END)) AS decay,
      (m.comp_sum + 2.5) / (m.comp_n + 5.0) AS comp,
      (k_likes * ln(1 + m.n_likes) + k_comments * ln(1 + m.n_comments) + k_gifts * ln(1 + m.n_gifts)
        + k_shares * ln(1 + m.n_shares) + k_saves * ln(1 + m.n_saves)) AS eng,
      CASE
        WHEN m.viewer_last_seen_at IS NULL THEN 0::float8
        WHEN m.viewer_last_seen_at > now() - interval '20 minutes'
          THEN (k_seen * 3.4) + (0.4 * least(m.viewer_impressions, 8))
        WHEN m.viewer_last_seen_at > now() - interval '6 hours'
          THEN (k_seen * 2.0) + (0.3 * least(m.viewer_impressions, 8))
        ELSE k_seen + (0.2 * least(m.viewer_impressions, 8))
      END AS impression_penalty
    FROM met m
  ), pre AS (
    SELECT
      s.*,
      CASE
        WHEN v_kind = 'latest' THEN
          (6.0 * power(0.5::float8, s.age_hours / 36.0)
           + 1.6 * power(0.5::float8, s.age_hours / 336.0)
           + 2.35 * s.jitter
           - s.impression_penalty
           - k_report * s.n_reports)
        WHEN v_kind = 'following' THEN
          (4.5 * power(0.5::float8, s.age_hours / 36.0)
           + 0.45 * s.eng
           + 2.25 * s.jitter
           - s.impression_penalty
           - k_report * s.n_reports)
        WHEN v_kind = 'trending' THEN
          ((k_completion * s.comp + s.eng + 0.35 * ln(1 + s.view_count)) * s.decay
           + (CASE WHEN s.is_promoted THEN k_promo ELSE 0 END)
           + 2.05 * s.jitter
           - s.impression_penalty
           - k_report * s.n_reports)
        ELSE
          ((1 + k_completion * s.comp + s.eng) * s.decay
           + (CASE WHEN v_country IS NOT NULL AND s.c_code = v_country THEN k_country ELSE 0 END)
           + (CASE WHEN v_lang IS NOT NULL AND s.c_lang = v_lang THEN k_lang ELSE 0 END)
           + (CASE WHEN s.is_following THEN k_follow ELSE 0 END)
           + (CASE WHEN s.a_biz THEN k_biz ELSE 0 END)
           + (CASE WHEN s.a_vip THEN k_vip ELSE 0 END)
           + (CASE WHEN s.is_promoted THEN k_promo ELSE 0 END)
           + 2.45 * s.jitter
           - s.impression_penalty
           - k_report * s.n_reports)
      END AS pre_score
    FROM sc s
  ), fin AS (
    SELECT
      q.*,
      q.pre_score - k_div * (row_number() OVER (PARTITION BY q.user_id ORDER BY q.pre_score DESC, q.jitter DESC, q.id DESC) - 1) AS score
    FROM pre q
  ), ordered AS (
    SELECT
      f.id,
      f.score,
      row_number() OVER (ORDER BY f.score DESC, f.jitter DESC, f.id DESC) AS rn
    FROM fin f
  )
  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(o.id, v_uid, round(o.score::numeric, 4)) ORDER BY o.rn), '[]'::jsonb)
    INTO v_result
    FROM ordered o
   WHERE o.rn > v_offset
     AND o.rn <= v_offset + v_limit;

  RETURN v_result;
END;
$function$;

-- 5. RPC: `public.get_user_episode_albums` for Profile Episode Albums tab
CREATE OR REPLACE FUNCTION public.get_user_episode_albums(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $function$
DECLARE
  v_viewer uuid := auth.uid();
  v_albums jsonb := '[]'::jsonb;
  v_standalone jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('albums', '[]'::jsonb, 'standalone_episodes', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(album_obj ORDER BY album_created DESC), '[]'::jsonb)
  INTO v_albums
  FROM (
    SELECT
      s.created_at AS album_created,
      jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'description', s.description,
        'cover_url', coalesce(
          NULLIF(s.cover_url, ''),
          (
            SELECT COALESCE(NULLIF(p2.thumbnail_url, ''), NULLIF(p2.media_url, ''))
            FROM public.post_series_items i2
            JOIN public.posts p2 ON p2.id = i2.post_id
            WHERE i2.series_id = s.id
              AND p2.is_active = true
              AND famo_private.p4_post_accessible(p2.id, v_viewer, false)
            ORDER BY i2.position ASC, i2.added_at ASC
            LIMIT 1
          )
        ),
        'is_public', s.is_public,
        'created_at', s.created_at,
        'items_count', (
          SELECT count(*)
          FROM public.post_series_items i3
          JOIN public.posts p3 ON p3.id = i3.post_id
          WHERE i3.series_id = s.id
            AND p3.is_active = true
            AND famo_private.p4_post_accessible(p3.id, v_viewer, false)
        ),
        'items', coalesce((
          SELECT jsonb_agg(
            famo_private.p4_post_card(p_it.id, v_viewer, NULL)
            ORDER BY it.position ASC, it.added_at ASC
          )
          FROM public.post_series_items it
          JOIN public.posts p_it ON p_it.id = it.post_id
          WHERE it.series_id = s.id
            AND p_it.is_active = true
            AND famo_private.p4_post_accessible(p_it.id, v_viewer, false)
        ), '[]'::jsonb)
      ) AS album_obj
    FROM public.post_series s
    WHERE s.owner_user_id = p_user_id
      AND (s.is_public = true OR v_viewer = s.owner_user_id)
  ) sub;

  SELECT coalesce(jsonb_agg(
    famo_private.p4_post_card(p.id, v_viewer, NULL)
    ORDER BY p.created_at DESC, p.id DESC
  ), '[]'::jsonb)
  INTO v_standalone
  FROM public.posts p
  WHERE p.user_id = p_user_id
    AND p.is_active = true
    AND p.business_page_id IS NULL
    AND p.repost_of IS NULL
    AND p.type = 'video'
    AND (
      p.content_kind = 'long_video'
      OR (p.content_kind IS NULL AND coalesce(p.duration_seconds, 0) > 60)
    )
    AND famo_private.p4_post_accessible(p.id, v_viewer, false)
    AND NOT EXISTS (
      SELECT 1 FROM public.post_series_items psi WHERE psi.post_id = p.id
    );

  RETURN jsonb_build_object(
    'albums', v_albums,
    'standalone_episodes', v_standalone
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_episode_albums(uuid) TO anon, authenticated;

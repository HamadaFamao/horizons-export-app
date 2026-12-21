-- Scheduled Posts system across the platform + Demo Accounts admin scheduling
-- Future posts (scheduled_at > now()) stay hidden from all public feeds, profiles, stories,
-- business pages, and episode albums until scheduled_at <= now().

BEGIN;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_posts_scheduled_at
  ON public.posts (scheduled_at)
  WHERE scheduled_at IS NOT NULL;

-- 1. Hide future scheduled posts from public visibility helpers (staff can still preview)
CREATE OR REPLACE FUNCTION famo_private.shared_post_visible(p_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.posts; next_id bigint:=p_id; visited bigint[]:='{}'; viewer uuid:=auth.uid();
BEGIN
 LOOP
   IF next_id=ANY(visited) OR cardinality(visited)>=10 THEN RETURN false;END IF;
   visited:=array_append(visited,next_id);
   SELECT * INTO p FROM public.posts WHERE id=next_id;
   IF NOT FOUND OR p.is_active IS DISTINCT FROM true THEN RETURN false;END IF;
   IF coalesce(p.moderation_status,'approved')<>'approved' AND p.user_id IS DISTINCT FROM viewer THEN RETURN false;END IF;
   IF p.scheduled_at IS NOT NULL AND p.scheduled_at > now() AND NOT famo_private.p4_is_staff() THEN RETURN false;END IF;
   IF viewer IS NOT NULL AND NOT famo_private.connections_allowed(viewer,p.user_id) THEN RETURN false;END IF;
   IF NOT (coalesce(p.visibility,'public')='public' OR p.user_id=viewer
     OR (p.visibility='friends' AND famo_private.connections_mutual(viewer,p.user_id))
     OR (p.visibility='followers' AND EXISTS(SELECT 1 FROM public.user_follows WHERE follower_id=viewer AND following_id=p.user_id))) IS TRUE THEN RETURN false;END IF;
   IF p.repost_of IS NULL THEN RETURN true;END IF;
   next_id:=p.repost_of;
 END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION famo_private.p4_post_accessible(p_id bigint, p_viewer uuid, p_staff_ok boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER COST 200
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.posts p JOIN public.profiles a ON a.id = p.user_id
    WHERE p.id = p_id AND p.is_active
      AND (p.user_id = p_viewer OR NOT coalesce(a.is_blocked, false))
      AND (p.moderation_status = 'approved' OR p.user_id = p_viewer OR (p_staff_ok AND famo_private.p4_is_staff()))
      AND (p.scheduled_at IS NULL OR p.scheduled_at <= now() OR (p_staff_ok AND famo_private.p4_is_staff()))
      AND (p.visibility = 'public' OR p.user_id = p_viewer OR (p_viewer IS NOT NULL AND (
            (p.visibility = 'followers' AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id))
         OR (p.visibility = 'friends' AND famo_private.connections_mutual(p_viewer, p.user_id)))))
      AND (p_viewer IS NULL OR p.user_id = p_viewer OR NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.blocker = p_viewer AND b.blocked = p.user_id) OR (b.blocker = p.user_id AND b.blocked = p_viewer)))
      AND (p.repost_of IS NULL OR famo_private.shared_post_visible(p.repost_of))
  );
$function$;

-- 2. Expose scheduled_at in p4_post_card
CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'business_page_id', p.business_page_id,
    'type', p.type,
    'content_kind', p.content_kind,
    'activity_type', p.activity_type,
    'expires_at', p.expires_at,
    'scheduled_at', p.scheduled_at,
    'caption', p.caption,
    'media_url', p.media_url,
    'thumbnail_url', p.thumbnail_url,
    'duration_seconds', p.duration_seconds,
    'visibility', p.visibility,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'language', p.language,
    'country_code', p.country_code,
    'hashtags', COALESCE(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset,
    'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec,
    'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id,
    'audio_volume', COALESCE(p.audio_volume, 1),
    'original_audio', p.original_audio,
    'moderation_status', p.moderation_status,
    'is_pinned', COALESCE(p.is_pinned, false),
    'is_promoted', p.is_promoted,
    'repost_of', p.repost_of,
    'view_count', COALESCE(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT COALESCE(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'repost_count', (SELECT count(*) FROM public.posts rx WHERE rx.repost_of = p.id AND rx.is_active = true),
    'liked', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'saved', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'following', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id)),
    'is_mine', (p_viewer IS NOT NULL AND p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'series', (
      SELECT jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'position', psi.position,
        'total_items', (
          SELECT count(*)::integer
          FROM public.post_series_items psi2
          JOIN public.posts p2 ON p2.id = psi2.post_id
          WHERE psi2.series_id = s.id AND p2.is_active = true
        )
      )
      FROM public.post_series_items psi
      JOIN public.post_series s ON s.id = psi.series_id
      WHERE psi.post_id = p.id
        AND (s.is_public = true OR s.owner_user_id = p_viewer)
      LIMIT 1
    ),
    'business_page', CASE
      WHEN bp.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', bp.id,
        'slug', bp.slug,
        'name', bp.name,
        'category', bp.category,
        'logo_url', bp.logo_url,
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'verified_until', bp.verified_until,
        'cta_type', bp.cta_type,
        'cta_label', bp.cta_label,
        'cta_value', bp.cta_value,
        'owner_user_id', bp.owner_user_id
      )
    END,
    'promotion', (
      SELECT jsonb_build_object(
        'campaign_id', c.id,
        'disclosure_label', c.disclosure_label,
        'cta_type', c.cta_type,
        'cta_label', c.cta_label,
        'cta_target', c.cta_target
      )
      FROM public.ad_campaigns c
      WHERE c.format = 'promoted_post'
        AND c.target_post_id = p.id
        AND c.status = 'active'
        AND (c.ends_at IS NULL OR c.ends_at > now())
      ORDER BY c.created_at DESC
      LIMIT 1
    ),
    'audio', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END,
    'audio_track', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END
  )
  FROM public.posts p
  LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  LEFT JOIN public.profiles tp ON tp.id = t.uploaded_by
  WHERE p.id = p_id;
$function$;

-- 3. Exclude future scheduled posts from ranked feed & business page feed
CREATE OR REPLACE FUNCTION public.get_ranked_feed_posts(p_feed_kind text DEFAULT 'foryou'::text, p_limit integer DEFAULT 15, p_offset integer DEFAULT 0, p_seed text DEFAULT NULL::text, p_content_kind text DEFAULT 'standard'::text)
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
      AND (p.scheduled_at IS NULL OR p.scheduled_at <= now())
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

CREATE OR REPLACE FUNCTION public.list_business_page_posts(p_page_id uuid, p_limit integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_agg(famo_private.p4_post_card(p.id, auth.uid(), NULL) ORDER BY p.is_pinned DESC, p.created_at DESC), '[]'::jsonb)
  FROM (
    SELECT id, is_pinned, created_at FROM public.posts
    WHERE business_page_id = p_page_id
      AND is_active = true
      AND moderation_status = 'approved'
      AND (scheduled_at IS NULL OR scheduled_at <= now())
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY is_pinned DESC, created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 24), 60))
  ) p;
$function$;

-- 4. Update admin_create_user_post with p_scheduled_at + seed manager permission for demo accounts
DROP FUNCTION IF EXISTS public.admin_create_user_post(
  uuid, text, text, text, text, boolean, text, text, numeric, uuid, numeric, boolean, text, jsonb, numeric, numeric, text[]
);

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
  p_hashtags text[] DEFAULT '{}'::text[],
  p_scheduled_at timestamptz DEFAULT NULL::timestamptz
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
  v_scheduled_at timestamptz := NULL;
  v_created_at timestamptz := now();
  v_uid uuid := auth.uid();
  v_allowed boolean := false;
BEGIN
  IF v_uid IS NOT NULL
     AND famo_private.is_demo_visitor_account(p_user_id)
     AND (
       COALESCE(public.is_admin(v_uid), false)
       OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_seed'::text), false)
     ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    PERFORM famo_private.require_user_management_access();
  END IF;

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

  IF p_scheduled_at IS NOT NULL AND p_scheduled_at > now() THEN
    IF p_scheduled_at > now() + interval '366 days' THEN
      RAISE EXCEPTION 'invalid_scheduled_at' USING ERRCODE = '22023';
    END IF;
    v_scheduled_at := p_scheduled_at;
    v_created_at := p_scheduled_at;
  END IF;

  IF v_kind = 'story' THEN
    v_expires := COALESCE(v_scheduled_at, now()) + interval '24 hours';
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    content_kind,
    expires_at,
    scheduled_at,
    created_at,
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
    v_scheduled_at,
    v_created_at,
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

  RETURN json_build_object(
    'success', true,
    'post_id', post_id,
    'scheduled_at', v_scheduled_at
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_create_user_post(
  uuid, text, text, text, text, boolean, text, text, numeric, uuid, numeric, boolean, text, jsonb, numeric, numeric, text[], timestamptz
) TO authenticated;

-- 5. Update create_post with trailing p_scheduled_at
DROP FUNCTION IF EXISTS public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz, uuid
);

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
  p_business_page_id uuid DEFAULT NULL::uuid,
  p_scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone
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
  v_scheduled_at timestamptz := NULL;
  v_created_at timestamptz := now();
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

  IF p_scheduled_at IS NOT NULL AND p_scheduled_at > now() THEN
    IF p_scheduled_at > now() + interval '366 days' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_scheduled_at');
    END IF;
    v_scheduled_at := p_scheduled_at;
    v_created_at := p_scheduled_at;
  END IF;

  v_expires_at := CASE
    WHEN v_content_kind = 'story' THEN coalesce(p_expires_at, coalesce(v_scheduled_at, now()) + interval '24 hours')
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
      content_kind, expires_at, scheduled_at, created_at
    )
    VALUES (
      v_uid, p_business_page_id, v_type, v_cap, v_media, v_thumb, v_dur,
      (v_vis = 'public'), v_vis, p_audio_track_id, v_volume, coalesce(p_original_audio, true),
      v_lang, v_country, v_hashtags, v_filter, p_text_overlays,
      p_trim_start_sec, p_trim_end_sec, v_req, 'approved',
      v_content_kind, v_expires_at, v_scheduled_at, v_created_at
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
    'scheduled_at', v_scheduled_at,
    'error', NULL
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz, uuid, timestamptz
) TO authenticated;

-- 6. Update admin_inspect_user_posts to return scheduled_at
DROP FUNCTION IF EXISTS public.admin_inspect_user_posts(uuid);

CREATE OR REPLACE FUNCTION public.admin_inspect_user_posts(p_user_id uuid)
 RETURNS TABLE(
   id bigint,
   type text,
   content_kind text,
   expires_at timestamp with time zone,
   scheduled_at timestamp with time zone,
   caption text,
   media_url text,
   thumbnail_url text,
   duration_seconds integer,
   filter_preset text,
   audio_track_id uuid,
   created_at timestamp with time zone,
   view_count integer,
   visibility text
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM famo_private.require_user_management_access();
  RETURN QUERY
    SELECT
      p.id,
      p.type,
      p.content_kind,
      p.expires_at,
      p.scheduled_at,
      p.caption,
      p.media_url,
      p.thumbnail_url,
      p.duration_seconds,
      p.filter_preset,
      p.audio_track_id,
      p.created_at,
      p.view_count,
      p.visibility
    FROM public.posts p
    WHERE p.user_id = p_user_id
      AND p.is_active = true
    ORDER BY
      (p.scheduled_at IS NOT NULL AND p.scheduled_at > now()) DESC,
      p.created_at DESC,
      p.id DESC;
END
$function$;

GRANT EXECUTE ON FUNCTION public.admin_inspect_user_posts(uuid) TO authenticated;

-- 7. New Admin Demo Accounts & Scheduled Posts RPCs
CREATE OR REPLACE FUNCTION public.admin_list_demo_accounts(
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 80
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := NULLIF(pg_catalog.btrim(coalesce(p_search, '')), '');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 80), 200));
  v_accounts jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_seed'::text), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_users'::text), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY (item->>'scheduled_count')::integer DESC, (item->>'posts_count')::integer DESC, (item->>'name') ASC), '[]'::jsonb)
    INTO v_accounts
    FROM (
      SELECT jsonb_build_object(
        'id', p.id,
        'name', COALESCE(NULLIF(pg_catalog.btrim(coalesce(p.name, '')), ''), 'Demo User'),
        'profile_id', p.profile_id,
        'avatar_url', p.avatar_url,
        'country_code', COALESCE(p.living_in_country_code, p.from_country_code),
        'posts_count', (
          SELECT count(*)::integer
            FROM public.posts po
           WHERE po.user_id = p.id
             AND COALESCE(po.is_active, true) = true
        ),
        'scheduled_count', (
          SELECT count(*)::integer
            FROM public.posts po
           WHERE po.user_id = p.id
             AND COALESCE(po.is_active, true) = true
             AND po.scheduled_at IS NOT NULL
             AND po.scheduled_at > now()
        )
      ) AS item
      FROM public.profiles p
      WHERE famo_private.is_demo_visitor_account(p.id)
        AND COALESCE(p.is_blocked, false) = false
        AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
        AND p.name NOT ILIKE '%QA%'
        AND p.name NOT ILIKE '%test%'
        AND (
          v_search IS NULL
          OR p.name ILIKE '%' || v_search || '%'
          OR p.profile_id::text ILIKE '%' || v_search || '%'
        )
      ORDER BY p.name ASC
      LIMIT v_limit
    ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'accounts', v_accounts
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_scheduled_posts(
  p_status text DEFAULT 'upcoming'::text,
  p_user_id uuid DEFAULT NULL::uuid,
  p_limit integer DEFAULT 60
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(pg_catalog.btrim(coalesce(p_status, 'upcoming')));
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 60), 150));
  v_upcoming integer := 0;
  v_published integer := 0;
  v_posts jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_seed'::text), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_users'::text), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('upcoming', 'published', 'all') THEN
    v_status := 'upcoming';
  END IF;

  SELECT
    count(*) FILTER (WHERE p.scheduled_at > now())::integer,
    count(*) FILTER (WHERE p.scheduled_at <= now())::integer
    INTO v_upcoming, v_published
    FROM public.posts p
   WHERE COALESCE(p.is_active, true) = true
     AND p.scheduled_at IS NOT NULL
     AND (p_user_id IS NULL OR p.user_id = p_user_id);

  SELECT COALESCE(jsonb_agg(item ORDER BY
    CASE WHEN v_status = 'upcoming' THEN (item->>'scheduled_at') END ASC,
    CASE WHEN v_status <> 'upcoming' THEN (item->>'scheduled_at') END DESC
  ), '[]'::jsonb)
    INTO v_posts
    FROM (
      SELECT jsonb_build_object(
        'id', p.id,
        'user_id', p.user_id,
        'author_name', COALESCE(NULLIF(pg_catalog.btrim(coalesce(pr.name, '')), ''), 'Demo User'),
        'author_profile_id', pr.profile_id,
        'author_avatar_url', pr.avatar_url,
        'is_demo', famo_private.is_demo_visitor_account(p.user_id),
        'type', p.type,
        'content_kind', p.content_kind,
        'caption', p.caption,
        'media_url', p.media_url,
        'thumbnail_url', p.thumbnail_url,
        'visibility', p.visibility,
        'scheduled_at', p.scheduled_at,
        'created_at', p.created_at,
        'expires_at', p.expires_at,
        'is_published', (p.scheduled_at <= now())
      ) AS item
      FROM public.posts p
      JOIN public.profiles pr ON pr.id = p.user_id
      WHERE COALESCE(p.is_active, true) = true
        AND p.scheduled_at IS NOT NULL
        AND (p_user_id IS NULL OR p.user_id = p_user_id)
        AND CASE v_status
              WHEN 'upcoming' THEN p.scheduled_at > now()
              WHEN 'published' THEN p.scheduled_at <= now()
              ELSE true
            END
      ORDER BY
        CASE WHEN v_status = 'upcoming' THEN p.scheduled_at END ASC,
        CASE WHEN v_status <> 'upcoming' THEN p.scheduled_at END DESC
      LIMIT v_limit
    ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'server_now', now(),
    'counts', jsonb_build_object(
      'upcoming', v_upcoming,
      'published', v_published,
      'all', v_upcoming + v_published
    ),
    'posts', v_posts
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_manage_scheduled_post(
  p_post_id bigint,
  p_action text,
  p_scheduled_at timestamptz DEFAULT NULL::timestamptz
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(pg_catalog.btrim(coalesce(p_action, '')));
  v_post public.posts%rowtype;
  v_is_demo boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_seed'::text), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_users'::text), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_post
    FROM public.posts
   WHERE id = p_post_id
     AND COALESCE(is_active, true) = true
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  v_is_demo := famo_private.is_demo_visitor_account(v_post.user_id);
  IF NOT v_is_demo AND NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.has_staff_permission(v_uid, 'can_manage_users'::text), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_action = 'publish_now' THEN
    UPDATE public.posts
       SET scheduled_at = NULL,
           created_at = now(),
           updated_at = now(),
           expires_at = CASE
             WHEN content_kind = 'story' THEN now() + interval '24 hours'
             ELSE expires_at
           END
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSIF v_action = 'reschedule' THEN
    IF p_scheduled_at IS NULL OR p_scheduled_at <= now() OR p_scheduled_at > now() + interval '366 days' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_scheduled_at');
    END IF;
    UPDATE public.posts
       SET scheduled_at = p_scheduled_at,
           created_at = p_scheduled_at,
           updated_at = now(),
           expires_at = CASE
             WHEN content_kind = 'story' THEN p_scheduled_at + interval '24 hours'
             ELSE expires_at
           END
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSIF v_action = 'cancel' THEN
    UPDATE public.posts
       SET is_active = false,
           updated_at = now()
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post.id,
    'scheduled_at', v_post.scheduled_at,
    'is_active', v_post.is_active
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_my_scheduled_posts(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 30), 100));
  v_posts jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated', 'posts', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY (item->>'scheduled_at') ASC), '[]'::jsonb)
    INTO v_posts
    FROM (
      SELECT jsonb_build_object(
        'id', p.id,
        'type', p.type,
        'content_kind', p.content_kind,
        'caption', p.caption,
        'media_url', p.media_url,
        'thumbnail_url', p.thumbnail_url,
        'visibility', p.visibility,
        'scheduled_at', p.scheduled_at,
        'created_at', p.created_at,
        'expires_at', p.expires_at
      ) AS item
      FROM public.posts p
      WHERE p.user_id = v_uid
        AND COALESCE(p.is_active, true) = true
        AND p.scheduled_at IS NOT NULL
        AND p.scheduled_at > now()
      ORDER BY p.scheduled_at ASC
      LIMIT v_limit
    ) sub;

  RETURN jsonb_build_object('success', true, 'posts', v_posts);
END;
$function$;

CREATE OR REPLACE FUNCTION public.manage_my_scheduled_post(
  p_post_id bigint,
  p_action text,
  p_scheduled_at timestamptz DEFAULT NULL::timestamptz
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(pg_catalog.btrim(coalesce(p_action, '')));
  v_post public.posts%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_post
    FROM public.posts
   WHERE id = p_post_id
     AND user_id = v_uid
     AND COALESCE(is_active, true) = true
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_action = 'publish_now' THEN
    UPDATE public.posts
       SET scheduled_at = NULL,
           created_at = now(),
           updated_at = now(),
           expires_at = CASE
             WHEN content_kind = 'story' THEN now() + interval '24 hours'
             ELSE expires_at
           END
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSIF v_action = 'reschedule' THEN
    IF p_scheduled_at IS NULL OR p_scheduled_at <= now() OR p_scheduled_at > now() + interval '366 days' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_scheduled_at');
    END IF;
    UPDATE public.posts
       SET scheduled_at = p_scheduled_at,
           created_at = p_scheduled_at,
           updated_at = now(),
           expires_at = CASE
             WHEN content_kind = 'story' THEN p_scheduled_at + interval '24 hours'
             ELSE expires_at
           END
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSIF v_action = 'cancel' THEN
    UPDATE public.posts
       SET is_active = false,
           updated_at = now()
     WHERE id = p_post_id
     RETURNING * INTO v_post;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post.id,
    'scheduled_at', v_post.scheduled_at,
    'is_active', v_post.is_active
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_demo_accounts(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_scheduled_posts(text, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_scheduled_post(bigint, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_scheduled_posts(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_my_scheduled_post(bigint, text, timestamptz) TO authenticated;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261221033000', 'scheduled_posts_system')
ON CONFLICT (version) DO NOTHING;

COMMIT;

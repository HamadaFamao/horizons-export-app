BEGIN;

CREATE OR REPLACE FUNCTION famo_private.p4_is_posting_staff(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles p
     WHERE p.id = p_uid
       AND (
         coalesce(p.isadmin, false) = true
         OR lower(pg_catalog.btrim(coalesce(p.staff_role, ''))) IN ('admin', 'super_admin', 'manager', 'moderator', 'owner')
         OR lower(pg_catalog.btrim(coalesce(p.admin_role, ''))) IN ('admin', 'super_admin', 'manager', 'owner')
       )
  );
$function$;

REVOKE ALL ON FUNCTION famo_private.p4_is_posting_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.p4_is_posting_staff(uuid) TO service_role;

CREATE OR REPLACE FUNCTION famo_private.p4_post_rate_limited(
  p_uid uuid,
  p_business_page_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_is_staff boolean := famo_private.p4_is_posting_staff(p_uid);
  v_page_limit int;
  v_actor_biz_limit int;
  v_personal_limit int;
BEGIN
  IF p_business_page_id IS NOT NULL THEN
    v_page_limit := CASE WHEN v_is_staff THEN 120 ELSE 30 END;
    v_actor_biz_limit := CASE WHEN v_is_staff THEN 1000 ELSE 300 END;

    IF (
      SELECT count(*)
        FROM public.posts
       WHERE business_page_id = p_business_page_id
         AND created_at > now() - interval '1 hour'
    ) >= v_page_limit THEN
      RETURN true;
    END IF;

    IF (
      SELECT count(*)
        FROM public.posts
       WHERE user_id = p_uid
         AND business_page_id IS NOT NULL
         AND created_at > now() - interval '1 hour'
    ) >= v_actor_biz_limit THEN
      RETURN true;
    END IF;

    RETURN false;
  END IF;

  v_personal_limit := CASE WHEN v_is_staff THEN 200 ELSE 30 END;
  RETURN (
    SELECT count(*)
      FROM public.posts
     WHERE user_id = p_uid
       AND business_page_id IS NULL
       AND created_at > now() - interval '1 hour'
  ) >= v_personal_limit;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.p4_post_rate_limited(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.p4_post_rate_limited(uuid, uuid) TO authenticated, service_role;

DROP FUNCTION IF EXISTS famo_private.p4_direct_write_error(uuid, text, text, text, boolean);

CREATE OR REPLACE FUNCTION famo_private.p4_direct_write_error(
  p_uid uuid,
  p_type text,
  p_media text,
  p_thumb text,
  p_check_policy boolean,
  p_business_page_id uuid DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_media text := nullif(pg_catalog.btrim(coalesce(p_media, '')), '');
  v_thumb text := nullif(pg_catalog.btrim(coalesce(p_thumb, '')), '');
  v_path text;
  v_err text;
BEGIN
  IF p_check_policy THEN
    IF EXISTS (
      SELECT 1
        FROM public.post_posting_bans b
       WHERE b.user_id = p_uid
         AND (b.expires_at IS NULL OR b.expires_at > now())
    ) THEN
      RETURN 'posting_banned';
    END IF;
    IF famo_private.p4_post_rate_limited(p_uid, p_business_page_id) THEN
      RETURN 'rate_limited';
    END IF;
  END IF;

  IF v_media IS NOT NULL THEN
    v_path := famo_private.p4_media_path(v_media, p_uid);
    IF v_path IS NULL THEN RETURN 'invalid_media_url'; END IF;
    v_err := famo_private.p4_media_check(v_path, CASE WHEN p_type = 'video' THEN 'video' ELSE 'image' END);
    IF v_err IS NOT NULL THEN RETURN v_err; END IF;
  END IF;

  IF v_thumb IS NOT NULL THEN
    v_path := famo_private.p4_media_path(v_thumb, p_uid);
    IF v_path IS NULL THEN RETURN 'invalid_thumbnail_url'; END IF;
    v_err := famo_private.p4_media_check(v_path, 'image');
    IF v_err IS NOT NULL THEN RETURN 'thumbnail_' || v_err; END IF;
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION famo_private.p4_guard_posts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE v_err text;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.moderation_status := 'approved';
      NEW.hidden_reason := NULL;
      NEW.is_promoted := false;
      IF NEW.business_page_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.business_pages bp
        WHERE bp.id = NEW.business_page_id
          AND bp.is_active = true
          AND (bp.owner_user_id = NEW.user_id OR public.business_page_can_manage(bp.id, NEW.user_id, 'publish'))
      ) THEN
        RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
      END IF;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NEW.media_url, NEW.thumbnail_url, true, NEW.business_page_id);
      ELSE
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NULL, NULL, true, NEW.business_page_id);
      END IF;
    ELSE
      NEW.moderation_status := OLD.moderation_status;
      NEW.hidden_reason := OLD.hidden_reason;
      NEW.is_promoted := OLD.is_promoted;
      NEW.view_count := OLD.view_count;
      IF NEW.business_page_id IS DISTINCT FROM OLD.business_page_id AND NEW.business_page_id IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.business_pages bp
          WHERE bp.id = NEW.business_page_id
            AND bp.is_active = true
            AND (bp.owner_user_id = NEW.user_id OR public.business_page_can_manage(bp.id, NEW.user_id, 'publish'))
        ) THEN
          RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
        END IF;
      END IF;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type,
          CASE WHEN NEW.media_url IS DISTINCT FROM OLD.media_url THEN NEW.media_url END,
          CASE WHEN NEW.thumbnail_url IS DISTINCT FROM OLD.thumbnail_url THEN NEW.thumbnail_url END, false, NEW.business_page_id);
      END IF;
    END IF;
    IF v_err IS NOT NULL THEN
      RAISE EXCEPTION '%', v_err USING ERRCODE = '42501';
    END IF;
    IF NEW.caption IS NOT NULL AND char_length(NEW.caption) > 2200 THEN
      RAISE EXCEPTION 'caption_too_long' USING ERRCODE = '23514';
    END IF;
    IF NEW.audio_track_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.audio_track_id IS DISTINCT FROM OLD.audio_track_id OR NEW.business_page_id IS DISTINCT FROM OLD.business_page_id)
       AND NOT famo_private.p4_track_postable(NEW.audio_track_id, (famo_private.p4_is_business(NEW.user_id) OR NEW.business_page_id IS NOT NULL)) THEN
      RAISE EXCEPTION 'audio_track_not_allowed' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $function$;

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

  v_max_video_dur := CASE WHEN v_content_kind IS NULL THEN 1802 ELSE 182 END;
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

CREATE OR REPLACE FUNCTION public.share_business_page_to_feed(
  p_page_id uuid,
  p_caption text DEFAULT NULL::text,
  p_visibility text DEFAULT 'public'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_bp public.business_pages%ROWTYPE;
  v_target_bp_id uuid;
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages
  WHERE id = p_page_id
    AND COALESCE(is_active, true) = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_page_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.post_posting_bans b
    WHERE b.user_id = v_uid
      AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'posting_banned' USING ERRCODE = '42501';
  END IF;

  v_target_bp_id := CASE
    WHEN v_bp.owner_user_id = v_uid OR public.business_page_can_manage(v_bp.id, v_uid, 'publish') THEN v_bp.id
    ELSE NULL
  END;

  IF famo_private.p4_post_rate_limited(v_uid, v_target_bp_id) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '42501';
  END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);

  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NOT NULL THEN
    v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;
  ELSE
    v_final_caption := v_bp.name || COALESCE(' — ' || NULLIF(btrim(v_bp.tagline), ''), '') || E'\n' || v_url;
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    visibility,
    moderation_status,
    business_page_id
  )
  VALUES (
    v_uid,
    'text',
    left(v_final_caption, 2200),
    v_vis,
    'approved',
    v_target_bp_id
  )
  RETURNING id INTO v_post_id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'url', v_url
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.share_business_page_to_feed(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_business_page_to_feed(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.attach_post_business_page(p_post_id bigint, p_business_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.posts%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;

  IF p_business_page_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_business_page_id
        AND bp.is_active = true
        AND (bp.owner_user_id = v_uid OR public.business_page_can_manage(bp.id, v_uid, 'publish'))
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    IF v_post.business_page_id IS DISTINCT FROM p_business_page_id
       AND famo_private.p4_post_rate_limited(v_uid, p_business_page_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
    END IF;
    IF v_post.audio_track_id IS NOT NULL AND NOT famo_private.p4_track_postable(v_post.audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  UPDATE public.posts SET business_page_id = p_business_page_id, updated_at = now() WHERE id = p_post_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.attach_post_business_page(bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_post_business_page(bigint, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_post_capabilities()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  v_is_staff := famo_private.p4_is_posting_staff(v_uid);
  RETURN jsonb_build_object(
    'is_business', famo_private.p4_is_business(v_uid),
    'is_posting_staff', v_is_staff,
    'posting_banned', EXISTS (SELECT 1 FROM public.post_posting_bans b WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())),
    'posts_last_hour', (SELECT count(*) FROM public.posts WHERE user_id = v_uid AND business_page_id IS NULL AND created_at > now() - interval '1 hour'),
    'max_per_hour', CASE WHEN v_is_staff THEN 200 ELSE 30 END,
    'business_page_max_per_hour', CASE WHEN v_is_staff THEN 120 ELSE 30 END
  );
END $function$;

REVOKE ALL ON FUNCTION public.get_my_post_capabilities() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_post_capabilities() TO authenticated, service_role;

COMMIT;

-- ============================================================================
-- Migration: 20261112094500_canonical_famo_compat_patch.sql
-- Project:   wymywyrdahtahkfxxkkt (Famo Canonical Production Compatibility)
-- Target:    PostgreSQL 17.6
--
-- PURPOSE:
--   1. `posts` Storage & Media Path Compatibility:
--        - Permit both `<uid>/<safe_file>` and `<uid>/posters/<safe_file>`
--          (`^[0-9a-f-]{36}/(posters/)?[A-Za-z0-9._-]{1,150}$`, rejecting `..`
--          and any other subfolder or foreign user folder) in
--          `p4_posts_upload_boundary` on `storage.objects` and in
--          `famo_private.p4_media_path`. Unblocks live `getfamo.com` public
--          video posts & Compact Studio `/create-moment` poster uploads.
--   2. `'friends'` Visibility & `'text'` Post Support in Phase 4 RPCs:
--        - Allow `'public'`, `'friends'`, `'followers'`, `'private'` in
--          `public.create_post` and `public.update_my_post` with accurate
--          `is_public = (v_vis = 'public')`.
--        - Ensure `'text'` posts (with NULL/empty `media_url` and non-empty
--          caption) and empty-string thumbnails work cleanly across RPCs and
--          direct/studio writes (`publish_moment_video_once` /
--          `publish_studio_video_once` + `famo_private.p4_guard_posts`).
--   3. Admin Room Unlock & Staff Gift-Sound Upload:
--        - Deploy `public.admin_unlock_live_room(p_room_id uuid)` (`SECURITY
--          DEFINER`, `SET search_path = public, pg_temp`) for `manager` /
--          `admin` / `moderator` staff with `app.allow_room_lock_mutation`
--          support in `famo_private.guard_room_lock_purchase`.
--        - Restore narrow staff-only (`manager`/`admin`) gift-sound uploads on
--          `storage.objects` (`room-songs` bucket, strictly restricted to
--          `^gift-sounds/[A-Za-z0-9._-]{1,120}\.(mp3|wav|ogg|m4a|webm)$`) while
--          keeping all user pirated MP3 uploads blocked.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. `posts` STORAGE & MEDIA PATH COMPATIBILITY (`<uid>/posters/<safe_file>`)
-- ============================================================================

DROP POLICY IF EXISTS p4_posts_upload_boundary ON storage.objects;
CREATE POLICY p4_posts_upload_boundary
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO public
  WITH CHECK (
    bucket_id <> 'posts'
    OR (
      auth.uid() IS NOT NULL
      AND auth.uid()::text = (storage.foldername(name))[1]
      AND strpos(name, '..') = 0
      AND name ~ ('^' || auth.uid()::text || '/(posters/)?[A-Za-z0-9._-]{1,150}$')
    )
  );

CREATE OR REPLACE FUNCTION famo_private.p4_media_path(p_url text, p_uid uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_host text;
  v_clean text;
  v_match text[];
BEGIN
  IF p_uid IS NULL OR p_url IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT value INTO v_host
    FROM public.app_settings
   WHERE key = 'post_storage_public_host';
  v_host := coalesce(v_host, 'wymywyrdahtahkfxxkkt.supabase.co');

  v_clean := pg_catalog.split_part(coalesce(p_url, ''), '?', 1);
  IF pg_catalog.strpos(v_clean, '..') > 0 THEN
    RETURN NULL;
  END IF;

  v_match := pg_catalog.regexp_match(
    v_clean,
    '^https://' || pg_catalog.replace(v_host, '.', '\.') || '/storage/v1/object/public/posts/(' || p_uid::text || '/(?:posters/)?[A-Za-z0-9._-]{1,150})$'
  );
  IF v_match IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN v_match[1];
END;
$$;

REVOKE ALL ON FUNCTION famo_private.p4_media_path(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.p4_direct_write_error(
  p_uid uuid,
  p_type text,
  p_media text,
  p_thumb text,
  p_check_policy boolean
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
    IF (
      SELECT count(*)
        FROM public.posts
       WHERE user_id = p_uid
         AND created_at > now() - interval '1 hour'
    ) >= 30 THEN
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
$$;

REVOKE ALL ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean) TO authenticated;


-- ============================================================================
-- 2. `'friends'` VISIBILITY & `'text'` POST SUPPORT IN PHASE 4 RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_my_post(
  p_post_id bigint,
  p_caption text,
  p_visibility text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cap text := nullif(btrim(coalesce(p_caption, '')), '');
  v_vis text := lower(btrim(coalesce(p_visibility, '')));
  v_post public.posts;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_vis NOT IN ('public', 'friends', 'followers', 'private') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_visibility');
  END IF;
  IF v_cap IS NOT NULL AND char_length(v_cap) > 2200 THEN
    RETURN jsonb_build_object('success', false, 'error', 'caption_too_long');
  END IF;

  SELECT * INTO v_post
    FROM public.posts
   WHERE id = p_post_id
     AND user_id = v_uid
     AND is_active;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;
  IF v_post.moderation_status IN ('hidden', 'removed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_moderated');
  END IF;
  IF v_post.type = 'text' AND v_cap IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'caption_required');
  END IF;

  UPDATE public.posts
     SET caption = v_cap,
         visibility = v_vis,
         is_public = (v_vis = 'public'),
         hashtags = famo_private.p4_extract_hashtags(v_cap, NULL),
         updated_at = now()
   WHERE id = p_post_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_post(
  p_type text,
  p_caption text,
  p_media_url text,
  p_thumbnail_url text,
  p_visibility text,
  p_duration_seconds numeric DEFAULT NULL,
  p_audio_track_id uuid DEFAULT NULL,
  p_audio_volume numeric DEFAULT 1,
  p_hashtags text[] DEFAULT NULL,
  p_language text DEFAULT NULL,
  p_country_code text DEFAULT NULL,
  p_filter_preset text DEFAULT NULL,
  p_text_overlays jsonb DEFAULT NULL,
  p_trim_start_sec numeric DEFAULT NULL,
  p_trim_end_sec numeric DEFAULT NULL,
  p_request_id text DEFAULT NULL,
  p_original_audio boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_vis text := lower(btrim(coalesce(nullif(btrim(coalesce(p_visibility, '')), ''), 'public')));
  v_cap text := nullif(btrim(coalesce(p_caption, '')), '');
  v_media text := nullif(btrim(coalesce(p_media_url, '')), '');
  v_thumb text := nullif(btrim(coalesce(p_thumbnail_url, '')), '');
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
  v_filter text := nullif(btrim(coalesce(p_filter_preset, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'not_authenticated');
  END IF;
  IF v_req IS NOT NULL AND char_length(v_req) > 100 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_request_id');
  END IF;

  -- Idempotency check
  IF v_req IS NOT NULL THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true);
    END IF;
  END IF;

  IF v_type = 'image' THEN v_type := 'photo'; END IF;
  IF v_type NOT IN ('photo', 'video', 'text') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_type');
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
     WHERE b.user_id = v_uid
       AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'posting_banned');
  END IF;
  IF (
    SELECT count(*) FROM public.posts
     WHERE user_id = v_uid
       AND created_at > now() - interval '1 hour'
  ) >= 30 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'rate_limited');
  END IF;

  -- Media validation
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

  -- Duration / trim
  IF p_duration_seconds IS NOT NULL THEN
    IF p_duration_seconds < 0 OR (v_type = 'video' AND p_duration_seconds > 182) THEN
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

  -- Licensed audio
  IF p_audio_track_id IS NOT NULL THEN
    IF v_type = 'text' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_supported');
    END IF;
    IF NOT famo_private.p4_track_postable(p_audio_track_id, false) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_available');
    END IF;
    IF famo_private.p4_is_business(v_uid) AND NOT famo_private.p4_track_postable(p_audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  -- Filter / overlays
  IF v_filter IS NOT NULL AND (char_length(v_filter) > 40 OR v_filter !~ '^[a-z0-9_-]+$') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_filter');
  END IF;
  IF p_text_overlays IS NOT NULL THEN
    IF jsonb_typeof(p_text_overlays) <> 'array'
       OR jsonb_array_length(p_text_overlays) > 20
       OR length(p_text_overlays::text) > 12000 THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_overlays');
    END IF;
  END IF;

  -- Language / country / hashtags
  v_lang := lower(left(nullif(btrim(coalesce(p_language, v_prof.settings->>'language', '')), ''), 10));
  v_country := upper(left(nullif(btrim(coalesce(p_country_code, v_prof.living_in_country_code, v_prof.from_country_code, '')), ''), 2));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN v_country := NULL; END IF;
  v_hashtags := famo_private.p4_extract_hashtags(v_cap, p_hashtags);

  BEGIN
    INSERT INTO public.posts (
      user_id, type, caption, media_url, thumbnail_url, duration_seconds,
      is_public, visibility, audio_track_id, audio_volume, original_audio,
      language, country_code, hashtags, filter_preset, text_overlays,
      trim_start_sec, trim_end_sec, request_id, moderation_status
    )
    VALUES (
      v_uid, v_type, v_cap, v_media, v_thumb, v_dur,
      (v_vis = 'public'), v_vis, p_audio_track_id, v_volume, coalesce(p_original_audio, true),
      v_lang, v_country, v_hashtags, v_filter, p_text_overlays,
      p_trim_start_sec, p_trim_end_sec, v_req, 'approved'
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

  RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_post(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_post(bigint, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_post(text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_post(text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean) TO authenticated;


-- ============================================================================
-- 3. ADMIN ROOM UNLOCK & STAFF GIFT-SOUND UPLOAD
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.guard_room_lock_purchase()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF current_user NOT IN ('anon', 'authenticated')
     AND pg_catalog.current_setting('app.allow_room_lock_mutation', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.lock_pin IS NOT NULL OR NEW.lock_expires_at IS NOT NULL THEN
      RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
    END IF;

    IF coalesce(NEW.is_locked, false) THEN
      IF NEW.owner_user_id IS DISTINCT FROM auth.uid()
         OR NEW.pin_hash IS NULL
         OR NEW.pin_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.pin_hash IS NOT NULL THEN
      RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.pin_hash IS DISTINCT FROM OLD.pin_hash
     OR NEW.is_locked IS DISTINCT FROM OLD.is_locked
     OR NEW.lock_pin IS DISTINCT FROM OLD.lock_pin
     OR NEW.lock_expires_at IS DISTINCT FROM OLD.lock_expires_at THEN
    RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_unlock_live_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_audit_target uuid;
BEGIN
  IF v_actor IS NULL OR NOT (public.is_staff_member() OR famo_private.p4_is_staff()) THEN
    RAISE EXCEPTION 'staff_required' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NULL THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  UPDATE public.live_rooms
     SET is_locked = false,
         pin_hash = NULL,
         lock_pin = NULL,
         lock_expires_at = NULL,
         updated_at = now()
   WHERE id = p_room_id;

  v_audit_target := CASE
    WHEN v_room.owner_user_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.profiles WHERE id = v_room.owner_user_id)
      THEN v_room.owner_user_id
    ELSE v_actor
  END;

  PERFORM famo_private.p4_audit(
    'admin_unlock_live_room',
    v_audit_target,
    jsonb_build_object(
      'room_id', p_room_id,
      'was_locked', coalesce(v_room.is_locked, false)
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'is_locked', false,
    'has_pin', false,
    'lock_expires_at', NULL
  );
END;
$$;

DO $$
BEGIN
  ALTER FUNCTION public.admin_unlock_live_room(uuid) OWNER TO postgres;
EXCEPTION WHEN insufficient_privilege THEN
  NULL;
END
$$;

REVOKE ALL ON FUNCTION public.admin_unlock_live_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_unlock_live_room(uuid) TO authenticated;

-- Staff-only (`manager`/`admin`) gift-sound uploads to `room-songs` at `gift-sounds/*`
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
     'audio/mpeg',
     'audio/mp3',
     'audio/wav',
     'audio/ogg',
     'audio/x-wav',
     'audio/mp4',
     'audio/x-m4a',
     'audio/aac',
     'audio/webm'
   ]
 WHERE id = 'room-songs';

DROP POLICY IF EXISTS staff_upload_gift_sounds ON storage.objects;
CREATE POLICY staff_upload_gift_sounds
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND public.is_admin(auth.uid())
    AND strpos(name, '..') = 0
    AND name ~ '^gift-sounds/[A-Za-z0-9._-]{1,120}\.(mp3|wav|ogg|m4a|webm)$'
  );

DROP POLICY IF EXISTS staff_update_gift_sounds ON storage.objects;
CREATE POLICY staff_update_gift_sounds
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND public.is_admin(auth.uid())
    AND strpos(name, '..') = 0
    AND name ~ '^gift-sounds/[A-Za-z0-9._-]{1,120}\.(mp3|wav|ogg|m4a|webm)$'
  )
  WITH CHECK (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND public.is_admin(auth.uid())
    AND strpos(name, '..') = 0
    AND name ~ '^gift-sounds/[A-Za-z0-9._-]{1,120}\.(mp3|wav|ogg|m4a|webm)$'
  );

COMMIT;

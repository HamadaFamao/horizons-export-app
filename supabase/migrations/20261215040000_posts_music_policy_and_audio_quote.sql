-- Package: Long Video 500MB Limit, Music Copyright Cleanup & 30s Policy,
-- Voice-Room Personal Full Tracks, Quoted Post Audio Extraction & Admin Review.

-- ---------------------------------------------------------------------------
-- 1. Upgrade `posts` storage bucket + `p4_media_check` to 500 MB (524,288,000 B)
-- ---------------------------------------------------------------------------
UPDATE storage.buckets
SET file_size_limit = 524288000
WHERE id = 'posts';

CREATE OR REPLACE FUNCTION famo_private.p4_media_check(p_path text, p_kind text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_size bigint;
  v_mime text;
BEGIN
  SELECT (o.metadata->>'size')::bigint, o.metadata->>'mimetype'
  INTO v_size, v_mime
  FROM storage.objects o
  WHERE o.bucket_id = 'posts' AND o.name = p_path;

  IF NOT FOUND THEN RETURN 'media_not_found'; END IF;
  IF p_kind = 'video' THEN
    IF coalesce(v_mime, '') NOT LIKE 'video/%' THEN RETURN 'invalid_media_type'; END IF;
    IF coalesce(v_size, 0) > 524288000 THEN RETURN 'video_too_large'; END IF;
  ELSE
    IF coalesce(v_mime, '') NOT LIKE 'image/%' THEN RETURN 'invalid_media_type'; END IF;
    IF coalesce(v_size, 0) > 15728640 THEN RETURN 'image_too_large'; END IF;
  END IF;
  RETURN NULL;
END
$$;

-- ---------------------------------------------------------------------------
-- 2. Extend `platform_audio_tracks` constraints & columns for Quoted Sounds & Proofs
-- ---------------------------------------------------------------------------
ALTER TABLE public.platform_audio_tracks
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_category_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_license_type_check;

ALTER TABLE public.platform_audio_tracks
  ADD CONSTRAINT platform_audio_tracks_category_check
    CHECK (category IN (
      'ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx',
      'community', 'user_uploaded', 'pop', 'hiphop', 'classical', 'electronic', 'podcast', 'other'
    )),
  ADD CONSTRAINT platform_audio_tracks_license_type_check
    CHECK (license_type IN (
      'platform_original', 'cc0', 'cc_by', 'royalty_free', 'commercial_licensed',
      'user_uploaded', 'community', 'original_sound'
    ));

ALTER TABLE public.platform_audio_tracks
  ADD COLUMN IF NOT EXISTS source_post_id bigint NULL REFERENCES public.posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS original_creator_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quoted_by_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS usage_count bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ownership_proof_url text NULL,
  ADD COLUMN IF NOT EXISTS ownership_declaration text NULL,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS review_note text NULL;

CREATE INDEX IF NOT EXISTS idx_platform_audio_source_post
  ON public.platform_audio_tracks (source_post_id)
  WHERE source_post_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_audio_original_creator_usage
  ON public.platform_audio_tracks (original_creator_id, usage_count DESC)
  WHERE original_creator_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Safely detach posts/rooms & delete violating Public Library user songs
--    (preserves the 10 Famo original/licensed global tracks + all posts intact)
-- ---------------------------------------------------------------------------
UPDATE public.posts p
SET audio_track_id = NULL,
    updated_at = now()
FROM public.platform_audio_tracks t
WHERE p.audio_track_id = t.id
  AND t.visibility = 'global'
  AND t.license_type = 'user_uploaded';

UPDATE public.room_songs rs
SET track_id = NULL
FROM public.platform_audio_tracks t
WHERE rs.track_id = t.id
  AND t.visibility = 'global'
  AND t.license_type = 'user_uploaded';

DELETE FROM public.user_saved_audio_tracks s
USING public.platform_audio_tracks t
WHERE s.track_id = t.id
  AND t.visibility = 'global'
  AND t.license_type = 'user_uploaded';

DELETE FROM public.platform_audio_tracks
WHERE visibility = 'global'
  AND license_type = 'user_uploaded';

-- Lock Personal Library songs to Voice Rooms only (never allowed in posts/moments)
UPDATE public.platform_audio_tracks
SET allowed_in_rooms = true,
    allowed_in_posts = false
WHERE visibility = 'personal';

-- Backfill accurate usage_count from active posts
UPDATE public.platform_audio_tracks t
SET usage_count = COALESCE(counts.cnt, 0)
FROM (
  SELECT audio_track_id, count(*)::bigint AS cnt
  FROM public.posts
  WHERE audio_track_id IS NOT NULL AND is_active = true
  GROUP BY audio_track_id
) counts
WHERE t.id = counts.audio_track_id;

UPDATE public.platform_audio_tracks t
SET usage_count = 0
WHERE usage_count <> 0
  AND NOT EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.audio_track_id = t.id AND p.is_active = true
  );

-- ---------------------------------------------------------------------------
-- 4. Triggers: Keep `usage_count` synced & forbid non-postable/personal audio in Posts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_audio_track_usage_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_id uuid := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN OLD.audio_track_id ELSE NULL END;
  v_new_id uuid := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN NEW.audio_track_id ELSE NULL END;
BEGIN
  IF v_old_id IS NOT NULL THEN
    UPDATE public.platform_audio_tracks t
    SET usage_count = (
      SELECT count(*)::bigint
      FROM public.posts p
      WHERE p.audio_track_id = v_old_id AND p.is_active = true
    )
    WHERE t.id = v_old_id;
  END IF;

  IF v_new_id IS NOT NULL AND v_new_id IS DISTINCT FROM v_old_id THEN
    UPDATE public.platform_audio_tracks t
    SET usage_count = (
      SELECT count(*)::bigint
      FROM public.posts p
      WHERE p.audio_track_id = v_new_id AND p.is_active = true
    )
    WHERE t.id = v_new_id;
  ELSIF v_new_id IS NOT NULL AND TG_OP = 'UPDATE' AND OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    UPDATE public.platform_audio_tracks t
    SET usage_count = (
      SELECT count(*)::bigint
      FROM public.posts p
      WHERE p.audio_track_id = v_new_id AND p.is_active = true
    )
    WHERE t.id = v_new_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_audio_track_usage_count ON public.posts;
CREATE TRIGGER trg_sync_audio_track_usage_count
AFTER INSERT OR UPDATE OF audio_track_id, is_active OR DELETE ON public.posts
FOR EACH ROW
EXECUTE FUNCTION public.sync_audio_track_usage_count();

CREATE OR REPLACE FUNCTION public.guard_post_audio_track_policy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ok boolean := false;
BEGIN
  IF NEW.audio_track_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT (t.is_active = true AND t.is_muted_dmca = false AND t.allowed_in_posts = true)
  INTO v_ok
  FROM public.platform_audio_tracks t
  WHERE t.id = NEW.audio_track_id;

  IF NOT COALESCE(v_ok, false) THEN
    RAISE EXCEPTION 'audio_track_not_allowed_in_posts' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_post_audio_track_policy ON public.posts;
CREATE TRIGGER trg_guard_post_audio_track_policy
BEFORE INSERT OR UPDATE OF audio_track_id ON public.posts
FOR EACH ROW
WHEN (NEW.audio_track_id IS NOT NULL)
EXECUTE FUNCTION public.guard_post_audio_track_policy();

-- ---------------------------------------------------------------------------
-- 5. Update `register_user_audio_track` & `publish_audio_track_to_global`
--    - Personal: up to 600s (1800s podcast), Voice Rooms ONLY (`allowed_in_posts = false`)
--    - Public (<=30s, +2s tolerance): instant auto-approval for Posts & Rooms
--    - Public (>30s, non-staff): requires ownership proof URL + declaration -> Admin review
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_user_audio_track(text, text, text, text, text, integer, text, text, text);

CREATE OR REPLACE FUNCTION public.register_user_audio_track(
  p_title text,
  p_audio_url text,
  p_artist_name text DEFAULT NULL::text,
  p_original_source text DEFAULT NULL::text,
  p_source_url text DEFAULT NULL::text,
  p_duration_sec integer DEFAULT 0,
  p_visibility text DEFAULT 'personal'::text,
  p_category text DEFAULT 'community'::text,
  p_cover_url text DEFAULT NULL::text,
  p_ownership_proof_url text DEFAULT NULL::text,
  p_ownership_declaration text DEFAULT NULL::text,
  p_license_type text DEFAULT 'user_uploaded'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := left(btrim(coalesce(p_title, '')), 180);
  v_audio_url text := split_part(btrim(coalesce(p_audio_url, '')), '?', 1);
  v_is_staff boolean := famo_private.p4_is_staff();
  v_req_global boolean := (lower(btrim(coalesce(p_visibility, 'personal'))) = 'global');
  v_cat text := lower(btrim(coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'community')));
  v_proof_url text := nullif(left(btrim(coalesce(p_ownership_proof_url, p_source_url, '')), 1000), '');
  v_decl text := nullif(left(btrim(coalesce(p_ownership_declaration, '')), 1200), '');
  v_lic text := lower(btrim(coalesce(nullif(btrim(coalesce(p_license_type, '')), ''), 'user_uploaded')));
  v_raw_dur int := greatest(0, coalesce(p_duration_sec, 0));
  v_is_short_clip boolean := (v_raw_dur > 0 AND v_raw_dur <= 32);
  v_vis text;
  v_review text;
  v_allow_posts boolean;
  v_dur int;
  v_prof public.profiles%rowtype;
  v_artist text;
  v_orig_source text;
  v_src_url text := nullif(left(btrim(coalesce(p_source_url, '')), 1000), '');
  v_cover text := nullif(left(btrim(coalesce(p_cover_url, '')), 1000), '');
  v_host text;
  v_track public.platform_audio_tracks%rowtype;
  v_save_cnt bigint;
  v_item jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF v_title = '' THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;
  IF v_audio_url = '' OR strpos(v_audio_url, '..') > 0 THEN
    RAISE EXCEPTION 'invalid_audio_url' USING ERRCODE = '22023';
  END IF;

  SELECT value INTO v_host
  FROM public.app_settings
  WHERE key = 'post_storage_public_host';
  v_host := coalesce(v_host, 'wymywyrdahtahkfxxkkt.supabase.co');

  IF v_audio_url !~ ('^https://' || replace(v_host, '.', '\.') || '/storage/v1/object/public/room-songs/user-audio/' || v_uid::text || '/.+$') THEN
    RAISE EXCEPTION 'invalid_audio_storage_path' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR coalesce(v_prof.is_blocked, false) THEN
    RAISE EXCEPTION 'account_unavailable' USING ERRCODE = '42501';
  END IF;

  IF v_cat NOT IN ('ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx', 'community', 'pop', 'hiphop', 'classical', 'electronic', 'podcast', 'other') THEN
    v_cat := 'community';
  END IF;

  IF v_lic NOT IN ('platform_original', 'cc0', 'cc_by', 'royalty_free', 'commercial_licensed', 'user_uploaded', 'community', 'original_sound') THEN
    v_lic := 'user_uploaded';
  END IF;

  IF v_req_global THEN
    IF v_is_staff THEN
      v_vis := 'global';
      v_review := 'approved';
      v_allow_posts := true;
      v_dur := CASE WHEN v_raw_dur = 0 THEN 30 ELSE least(v_raw_dur, 7200) END;
    ELSIF v_is_short_clip THEN
      -- 30s clips auto-publish to Public Library without admin review
      v_vis := 'global';
      v_review := 'approved';
      v_allow_posts := true;
      v_dur := least(v_raw_dur, 32);
    ELSE
      -- Full tracks in Public Library require ownership proof & go to Admin review
      IF v_proof_url IS NULL OR v_proof_url !~* '^https?://' OR v_decl IS NULL OR char_length(v_decl) < 10 THEN
        RAISE EXCEPTION 'full_track_ownership_proof_required' USING ERRCODE = '22023';
      END IF;
      IF v_raw_dur > 600 AND v_cat <> 'podcast' THEN
        RAISE EXCEPTION 'audio_clip_duration_exceeded' USING ERRCODE = '22023';
      END IF;
      v_vis := 'personal';
      v_review := 'pending';
      v_allow_posts := false;
      v_dur := CASE WHEN v_raw_dur = 0 THEN 180 WHEN v_cat = 'podcast' THEN least(v_raw_dur, 1800) ELSE least(v_raw_dur, 600) END;
    END IF;
  ELSE
    -- Personal library: full songs allowed up to 10 min (1800s podcast) for Voice Rooms ONLY
    IF NOT v_is_staff AND v_cat <> 'podcast' AND v_raw_dur > 600 THEN
      RAISE EXCEPTION 'personal_audio_duration_exceeded' USING ERRCODE = '22023';
    END IF;
    v_vis := 'personal';
    v_review := 'none';
    v_allow_posts := false;
    v_dur := CASE
      WHEN v_raw_dur = 0 THEN 180
      WHEN v_cat = 'podcast' THEN least(v_raw_dur, 1800)
      WHEN v_is_staff THEN least(v_raw_dur, 7200)
      ELSE least(v_raw_dur, 600)
    END;
  END IF;

  v_artist := left(
    coalesce(
      nullif(btrim(coalesce(p_artist_name, '')), ''),
      nullif(btrim(coalesce(p_original_source, '')), ''),
      nullif(btrim(coalesce(v_prof.name, '')), ''),
      'Famo Creator'
    ),
    140
  );

  v_orig_source := left(
    coalesce(
      nullif(btrim(coalesce(p_original_source, '')), ''),
      nullif(btrim(coalesce(p_artist_name, '')), ''),
      nullif(btrim(coalesce(v_prof.name, '')), ''),
      'مكتبة المستخدم'
    ),
    200
  );

  INSERT INTO public.platform_audio_tracks (
    title,
    artist_name,
    original_source,
    source_url,
    category,
    track_kind,
    audio_url,
    cover_url,
    duration_sec,
    visibility,
    global_review_status,
    rights_confirmed,
    ownership_proof_url,
    ownership_declaration,
    license_type,
    copyright_holder,
    attribution_text,
    allowed_in_rooms,
    allowed_in_posts,
    allowed_for_commercial,
    is_active,
    is_muted_dmca,
    uploaded_by
  )
  VALUES (
    v_title,
    v_artist,
    v_orig_source,
    v_src_url,
    v_cat,
    CASE WHEN v_cat = 'sfx' THEN 'sfx' ELSE 'music' END,
    v_audio_url,
    v_cover,
    v_dur,
    v_vis,
    v_review,
    true,
    v_proof_url,
    v_decl,
    v_lic,
    coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    'Uploaded by ' || coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    true,
    v_allow_posts,
    true,
    true,
    false,
    v_uid
  )
  ON CONFLICT (audio_url) DO UPDATE
  SET
    title = excluded.title,
    artist_name = excluded.artist_name,
    original_source = excluded.original_source,
    source_url = coalesce(excluded.source_url, public.platform_audio_tracks.source_url),
    cover_url = coalesce(excluded.cover_url, public.platform_audio_tracks.cover_url),
    duration_sec = excluded.duration_sec,
    visibility = excluded.visibility,
    global_review_status = excluded.global_review_status,
    rights_confirmed = true,
    ownership_proof_url = coalesce(excluded.ownership_proof_url, public.platform_audio_tracks.ownership_proof_url),
    ownership_declaration = coalesce(excluded.ownership_declaration, public.platform_audio_tracks.ownership_declaration),
    license_type = excluded.license_type,
    allowed_in_posts = excluded.allowed_in_posts,
    category = excluded.category,
    is_active = true
  WHERE public.platform_audio_tracks.uploaded_by = v_uid
  RETURNING * INTO v_track;

  IF v_track.id IS NULL THEN
    RAISE EXCEPTION 'audio_url_conflict' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.user_saved_audio_tracks (user_id, track_id)
  VALUES (v_uid, v_track.id)
  ON CONFLICT (user_id, track_id) DO NOTHING;

  SELECT count(*)::bigint
  INTO v_save_cnt
  FROM public.user_saved_audio_tracks
  WHERE track_id = v_track.id;

  UPDATE public.platform_audio_tracks
  SET save_count = v_save_cnt
  WHERE id = v_track.id;

  v_item := jsonb_build_object(
    'id', v_track.id,
    'title', v_track.title,
    'title_ar', v_track.title_ar,
    'artist_name', v_track.artist_name,
    'original_source', v_track.original_source,
    'source_url', v_track.source_url,
    'category', v_track.category,
    'track_kind', v_track.track_kind,
    'audio_url', v_track.audio_url,
    'cover_url', v_track.cover_url,
    'duration_sec', v_track.duration_sec,
    'visibility', v_track.visibility,
    'global_review_status', v_track.global_review_status,
    'license_type', v_track.license_type,
    'attribution_text', v_track.attribution_text,
    'allowed_in_rooms', v_track.allowed_in_rooms,
    'allowed_in_posts', v_track.allowed_in_posts,
    'ownership_proof_url', v_track.ownership_proof_url,
    'ownership_declaration', v_track.ownership_declaration,
    'play_count', v_track.play_count,
    'save_count', v_save_cnt,
    'usage_count', v_track.usage_count,
    'uploaded_by', v_uid,
    'publisher_name', coalesce(nullif(btrim(v_prof.name), ''), 'Famo Creator'),
    'publisher_username', coalesce(nullif(btrim(v_prof.settings->>'username'), ''), v_prof.profile_id::text),
    'publisher_avatar', v_prof.avatar_url,
    'is_saved_by_me', true,
    'is_owned_by_me', true,
    'created_at', v_track.created_at
  );

  RETURN v_item || jsonb_build_object(
    'ok', true,
    'success', true,
    'track_id', v_track.id,
    'pending_review', (v_track.global_review_status = 'pending'),
    'track', v_item
  );
END;
$$;

DROP FUNCTION IF EXISTS public.publish_audio_track_to_global(uuid, text, text);

CREATE OR REPLACE FUNCTION public.publish_audio_track_to_global(
  p_track_id uuid,
  p_original_source text DEFAULT NULL::text,
  p_artist_name text DEFAULT NULL::text,
  p_ownership_proof_url text DEFAULT NULL::text,
  p_ownership_declaration text DEFAULT NULL::text,
  p_license_type text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := famo_private.p4_is_staff();
  v_track public.platform_audio_tracks%rowtype;
  v_proof_url text;
  v_decl text;
  v_lic text;
  v_is_short boolean;
  v_count bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_track
  FROM public.platform_audio_tracks
  WHERE id = p_track_id
    AND is_active = true
    AND is_muted_dmca = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'track_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_track.uploaded_by IS DISTINCT FROM v_uid AND NOT v_is_staff THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  v_proof_url := nullif(left(btrim(coalesce(p_ownership_proof_url, v_track.ownership_proof_url, v_track.source_url, '')), 1000), '');
  v_decl := nullif(left(btrim(coalesce(p_ownership_declaration, v_track.ownership_declaration, '')), 1200), '');
  v_lic := lower(btrim(coalesce(nullif(btrim(coalesce(p_license_type, '')), ''), v_track.license_type, 'user_uploaded')));
  IF v_lic NOT IN ('platform_original', 'cc0', 'cc_by', 'royalty_free', 'commercial_licensed', 'user_uploaded', 'community', 'original_sound') THEN
    v_lic := v_track.license_type;
  END IF;

  v_is_short := (coalesce(v_track.duration_sec, 0) > 0 AND coalesce(v_track.duration_sec, 0) <= 32);

  IF NOT v_is_staff AND NOT v_is_short THEN
    IF v_proof_url IS NULL OR v_proof_url !~* '^https?://' OR v_decl IS NULL OR char_length(v_decl) < 10 THEN
      RAISE EXCEPTION 'full_track_ownership_proof_required' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.platform_audio_tracks
  SET
    visibility = CASE WHEN (v_is_staff OR v_is_short) THEN 'global' ELSE 'personal' END,
    global_review_status = CASE WHEN (v_is_staff OR v_is_short) THEN 'approved' ELSE 'pending' END,
    allowed_in_posts = (v_is_staff OR v_is_short),
    allowed_in_rooms = true,
    ownership_proof_url = v_proof_url,
    ownership_declaration = v_decl,
    license_type = v_lic,
    original_source = coalesce(
      nullif(btrim(coalesce(p_original_source, '')), ''),
      nullif(btrim(coalesce(original_source, '')), ''),
      artist_name
    ),
    artist_name = coalesce(
      nullif(btrim(coalesce(p_artist_name, '')), ''),
      artist_name
    )
  WHERE id = p_track_id
  RETURNING * INTO v_track;

  INSERT INTO public.user_saved_audio_tracks (user_id, track_id)
  VALUES (v_uid, p_track_id)
  ON CONFLICT (user_id, track_id) DO NOTHING;

  SELECT count(*)::bigint
  INTO v_count
  FROM public.user_saved_audio_tracks
  WHERE track_id = p_track_id;

  UPDATE public.platform_audio_tracks
  SET save_count = v_count
  WHERE id = p_track_id;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'track_id', v_track.id,
    'visibility', v_track.visibility,
    'global_review_status', v_track.global_review_status,
    'pending_review', (v_track.global_review_status = 'pending'),
    'allowed_in_posts', v_track.allowed_in_posts,
    'original_source', v_track.original_source,
    'artist_name', v_track.artist_name,
    'save_count', v_count
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Quote / Extract Audio from Published Post -> Public Library + Creator Attribution
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_quoted_post_audio(
  p_source_post_id bigint,
  p_audio_url text,
  p_title text DEFAULT NULL::text,
  p_duration_sec integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_audio_url text := split_part(btrim(coalesce(p_audio_url, '')), '?', 1);
  v_dur int := greatest(1, least(coalesce(p_duration_sec, 30), 32));
  v_host text;
  v_post public.posts%rowtype;
  v_creator public.profiles%rowtype;
  v_quoter public.profiles%rowtype;
  v_creator_name text;
  v_title text;
  v_track public.platform_audio_tracks%rowtype;
  v_item jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF p_source_post_id IS NULL THEN
    RAISE EXCEPTION 'source_post_required' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_duration_sec, 0) > 32 THEN
    RAISE EXCEPTION 'audio_clip_duration_exceeded' USING ERRCODE = '22023';
  END IF;
  IF v_audio_url = '' OR strpos(v_audio_url, '..') > 0 THEN
    RAISE EXCEPTION 'invalid_audio_url' USING ERRCODE = '22023';
  END IF;

  SELECT value INTO v_host
  FROM public.app_settings
  WHERE key = 'post_storage_public_host';
  v_host := coalesce(v_host, 'wymywyrdahtahkfxxkkt.supabase.co');

  IF v_audio_url !~ ('^https://' || replace(v_host, '.', '\.') || '/storage/v1/object/public/room-songs/user-audio/' || v_uid::text || '/.+$') THEN
    RAISE EXCEPTION 'invalid_audio_storage_path' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post
  FROM public.posts
  WHERE id = p_source_post_id
    AND is_active = true
    AND type = 'video';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'source_video_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_creator FROM public.profiles WHERE id = v_post.user_id;
  SELECT * INTO v_quoter FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR coalesce(v_quoter.is_blocked, false) THEN
    RAISE EXCEPTION 'account_unavailable' USING ERRCODE = '42501';
  END IF;

  v_creator_name := coalesce(nullif(btrim(coalesce(v_creator.name, '')), ''), 'Famo Creator');
  v_title := left(
    coalesce(
      nullif(btrim(coalesce(p_title, '')), ''),
      'الصوت الأصلي — ' || v_creator_name
    ),
    180
  );

  INSERT INTO public.platform_audio_tracks (
    title,
    artist_name,
    original_source,
    source_url,
    category,
    track_kind,
    audio_url,
    cover_url,
    duration_sec,
    visibility,
    global_review_status,
    rights_confirmed,
    license_type,
    copyright_holder,
    attribution_text,
    allowed_in_rooms,
    allowed_in_posts,
    allowed_for_commercial,
    is_active,
    is_muted_dmca,
    uploaded_by,
    source_post_id,
    original_creator_id,
    quoted_by_user_id
  )
  VALUES (
    v_title,
    v_creator_name,
    'الصوت الأصلي • ' || v_creator_name,
    'https://getfamo.com/post/' || p_source_post_id::text,
    'community',
    'music',
    v_audio_url,
    nullif(btrim(coalesce(v_post.thumbnail_url, v_creator.avatar_url, '')), ''),
    v_dur,
    'global',
    'approved',
    true,
    'original_sound',
    v_creator_name,
    'Original Sound from post #' || p_source_post_id::text || ' by ' || v_creator_name,
    true,
    true,
    true,
    true,
    false,
    v_uid,
    p_source_post_id,
    v_post.user_id,
    v_uid
  )
  RETURNING * INTO v_track;

  INSERT INTO public.user_saved_audio_tracks (user_id, track_id)
  VALUES (v_uid, v_track.id)
  ON CONFLICT (user_id, track_id) DO NOTHING;

  v_item := jsonb_build_object(
    'id', v_track.id,
    'title', v_track.title,
    'artist_name', v_track.artist_name,
    'original_source', v_track.original_source,
    'source_url', v_track.source_url,
    'category', v_track.category,
    'track_kind', v_track.track_kind,
    'audio_url', v_track.audio_url,
    'cover_url', v_track.cover_url,
    'duration_sec', v_track.duration_sec,
    'visibility', v_track.visibility,
    'global_review_status', v_track.global_review_status,
    'license_type', v_track.license_type,
    'allowed_in_rooms', v_track.allowed_in_rooms,
    'allowed_in_posts', v_track.allowed_in_posts,
    'source_post_id', v_track.source_post_id,
    'original_creator_id', v_track.original_creator_id,
    'original_creator_name', v_creator_name,
    'quoted_by_user_id', v_track.quoted_by_user_id,
    'usage_count', v_track.usage_count,
    'uploaded_by', v_uid,
    'is_saved_by_me', true,
    'is_owned_by_me', true,
    'created_at', v_track.created_at
  );

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'track_id', v_track.id,
    'track', v_item
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Update `get_audio_library` with `usage_count`, `original_creator_id`, proof meta
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_audio_library(
  p_scope text DEFAULT 'global'::text,
  p_search text DEFAULT NULL::text,
  p_category text DEFAULT NULL::text,
  p_surface text DEFAULT 'all'::text,
  p_limit integer DEFAULT 80,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope text := lower(btrim(coalesce(nullif(btrim(coalesce(p_scope, '')), ''), 'global')));
  v_surface text := lower(btrim(coalesce(nullif(btrim(coalesce(p_surface, '')), ''), 'all')));
  v_cat text := nullif(lower(btrim(coalesce(p_category, ''))), '');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 80), 250));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_result jsonb;
BEGIN
  IF v_scope IN ('mine', 'personal', 'my', 'saved') AND v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  IF v_cat = 'all' THEN
    v_cat := NULL;
  END IF;

  SELECT coalesce(jsonb_agg(r.item ORDER BY r.rn), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      row_number() OVER (
        ORDER BY
          CASE WHEN v_scope IN ('mine', 'personal', 'my', 'saved')
               THEN extract(epoch FROM coalesce(s_me.created_at, t.created_at))
               ELSE 0
          END DESC,
          CASE WHEN v_scope NOT IN ('mine', 'personal', 'my', 'saved') AND t.track_kind = 'music'
               THEN 0
               ELSE 1
          END ASC,
          t.usage_count DESC,
          t.save_count DESC,
          t.play_count DESC,
          t.created_at DESC,
          t.title ASC
      ) AS rn,
      jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'title_ar', t.title_ar,
        'artist_name', t.artist_name,
        'original_source', coalesce(nullif(btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url,
        'category', t.category,
        'track_kind', t.track_kind,
        'audio_url', t.audio_url,
        'cover_url', t.cover_url,
        'duration_sec', t.duration_sec,
        'visibility', t.visibility,
        'global_review_status', t.global_review_status,
        'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'allowed_in_rooms', t.allowed_in_rooms,
        'allowed_in_posts', t.allowed_in_posts,
        'allowed_for_commercial', t.allowed_for_commercial,
        'source_post_id', t.source_post_id,
        'original_creator_id', t.original_creator_id,
        'original_creator_name', orig_pr.name,
        'quoted_by_user_id', t.quoted_by_user_id,
        'ownership_proof_url', t.ownership_proof_url,
        'ownership_declaration', t.ownership_declaration,
        'review_note', t.review_note,
        'usage_count', t.usage_count,
        'play_count', t.play_count,
        'save_count', t.save_count,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(btrim(pr.name), ''), 'Famo Creator')
        END,
        'publisher_username', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(btrim(pr.settings->>'username'), ''), pr.profile_id::text)
        END,
        'publisher_avatar', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE pr.avatar_url
        END,
        'is_saved_by_me', (s_me.user_id IS NOT NULL),
        'is_owned_by_me', (v_uid IS NOT NULL AND t.uploaded_by = v_uid),
        'created_at', t.created_at
      ) AS item
    FROM public.platform_audio_tracks t
    LEFT JOIN public.profiles pr
      ON pr.id = t.uploaded_by
    LEFT JOIN public.profiles orig_pr
      ON orig_pr.id = t.original_creator_id
    LEFT JOIN public.user_saved_audio_tracks s_me
      ON s_me.track_id = t.id
     AND s_me.user_id = v_uid
    WHERE t.is_active = true
      AND t.is_muted_dmca = false
      AND CASE
            WHEN v_scope IN ('mine', 'personal', 'my', 'saved')
              THEN (t.uploaded_by = v_uid OR s_me.user_id IS NOT NULL)
            WHEN v_scope = 'community'
              THEN (t.visibility = 'global' AND t.uploaded_by IS NOT NULL)
            WHEN v_scope = 'official'
              THEN (t.visibility = 'global' AND t.uploaded_by IS NULL)
            WHEN v_scope = 'all'
              THEN (t.visibility = 'global' OR (v_uid IS NOT NULL AND (t.uploaded_by = v_uid OR s_me.user_id IS NOT NULL)))
            ELSE (t.visibility = 'global')
          END
      AND CASE v_surface
            WHEN 'posts' THEN t.allowed_in_posts = true
            WHEN 'rooms' THEN t.allowed_in_rooms = true
            ELSE (t.allowed_in_posts = true OR t.allowed_in_rooms = true)
          END
      AND (
        v_cat IS NULL
        OR (v_cat = 'music' AND t.track_kind = 'music')
        OR (v_cat = 'sfx' AND (t.category = 'sfx' OR t.track_kind = 'sfx'))
        OR (v_cat = 'official' AND t.uploaded_by IS NULL)
        OR (v_cat = 'community' AND (t.category = 'community' OR t.uploaded_by IS NOT NULL))
        OR t.category = v_cat
      )
      AND (
        v_search IS NULL
        OR t.title ILIKE '%' || v_search || '%'
        OR coalesce(t.title_ar, '') ILIKE '%' || v_search || '%'
        OR t.artist_name ILIKE '%' || v_search || '%'
        OR coalesce(t.original_source, '') ILIKE '%' || v_search || '%'
        OR t.category ILIKE '%' || v_search || '%'
        OR coalesce(pr.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(orig_pr.name, '') ILIKE '%' || v_search || '%'
      )
  ) r
  WHERE r.rn > v_offset
    AND r.rn <= v_offset + v_limit;

  RETURN v_result;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Admin Moderation RPCs (Full-Track Ownership Proofs, DMCA Reports, Quoted Sounds)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_audio_moderation()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pending jsonb := '[]'::jsonb;
  v_reports jsonb := '[]'::jsonb;
  v_top_original jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.p4_is_staff() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'artist_name', t.artist_name,
    'original_source', t.original_source,
    'audio_url', t.audio_url,
    'duration_sec', t.duration_sec,
    'category', t.category,
    'license_type', t.license_type,
    'global_review_status', t.global_review_status,
    'ownership_proof_url', t.ownership_proof_url,
    'ownership_declaration', t.ownership_declaration,
    'source_url', t.source_url,
    'review_note', t.review_note,
    'uploaded_by', t.uploaded_by,
    'uploader_name', pr.name,
    'uploader_profile_id', pr.profile_id,
    'created_at', t.created_at
  ) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_pending
  FROM public.platform_audio_tracks t
  LEFT JOIN public.profiles pr ON pr.id = t.uploaded_by
  WHERE t.is_active = true
    AND t.global_review_status IN ('pending', 'rejected');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'track_id', r.track_id,
    'room_id', r.room_id,
    'post_id', r.post_id,
    'rights_holder_name', r.rights_holder_name,
    'claim_details', r.claim_details,
    'evidence_url', r.evidence_url,
    'status', r.status,
    'created_at', r.created_at,
    'reporter_name', rep.name,
    'track_title', t.title,
    'track_artist', t.artist_name,
    'track_audio_url', t.audio_url,
    'track_is_muted_dmca', t.is_muted_dmca
  ) ORDER BY (r.status = 'pending') DESC, r.created_at DESC), '[]'::jsonb)
  INTO v_reports
  FROM public.audio_copyright_reports r
  LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = r.track_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'duration_sec', t.duration_sec,
    'source_post_id', t.source_post_id,
    'original_creator_id', t.original_creator_id,
    'original_creator_name', orig.name,
    'original_creator_profile_id', orig.profile_id,
    'usage_count', t.usage_count,
    'play_count', t.play_count,
    'save_count', t.save_count,
    'audio_url', t.audio_url,
    'created_at', t.created_at
  ) ORDER BY t.usage_count DESC, t.play_count DESC, t.created_at DESC), '[]'::jsonb)
  INTO v_top_original
  FROM public.platform_audio_tracks t
  LEFT JOIN public.profiles orig ON orig.id = coalesce(t.original_creator_id, t.uploaded_by)
  WHERE t.is_active = true
    AND t.is_muted_dmca = false
    AND t.visibility = 'global'
    AND (t.license_type = 'original_sound' OR t.source_post_id IS NOT NULL);

  RETURN jsonb_build_object(
    'success', true,
    'pending_tracks', v_pending,
    'reports', v_reports,
    'top_original_sounds', v_top_original
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_audio_track(
  p_track_id uuid,
  p_action text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_track public.platform_audio_tracks%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.p4_is_staff() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  IF v_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'approve' THEN
    UPDATE public.platform_audio_tracks
    SET visibility = 'global',
        global_review_status = 'approved',
        allowed_in_posts = true,
        allowed_in_rooms = true,
        is_muted_dmca = false,
        reviewed_by = v_uid,
        reviewed_at = now(),
        review_note = v_note
    WHERE id = p_track_id
    RETURNING * INTO v_track;
  ELSE
    UPDATE public.platform_audio_tracks
    SET visibility = 'personal',
        global_review_status = 'rejected',
        allowed_in_posts = false,
        reviewed_by = v_uid,
        reviewed_at = now(),
        review_note = v_note
    WHERE id = p_track_id
    RETURNING * INTO v_track;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'track_not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('success', true, 'track', to_jsonb(v_track));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_audio_copyright_report(
  p_report_id uuid,
  p_action text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_rep public.audio_copyright_reports%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.p4_is_staff() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  IF v_action NOT IN ('confirm_dmca', 'dismiss') THEN
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_rep
  FROM public.audio_copyright_reports
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'report_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_action = 'confirm_dmca' THEN
    UPDATE public.audio_copyright_reports
    SET status = 'resolved'
    WHERE id = p_report_id;

    IF v_rep.track_id IS NOT NULL THEN
      UPDATE public.platform_audio_tracks
      SET is_muted_dmca = true,
          is_active = false,
          visibility = 'personal',
          allowed_in_posts = false,
          global_review_status = 'rejected',
          reviewed_by = v_uid,
          reviewed_at = now(),
          review_note = coalesce(v_note, 'DMCA takedown confirmed')
      WHERE id = v_rep.track_id;
    END IF;
  ELSE
    UPDATE public.audio_copyright_reports
    SET status = 'dismissed'
    WHERE id = p_report_id;

    IF v_rep.track_id IS NOT NULL THEN
      UPDATE public.platform_audio_tracks
      SET is_muted_dmca = false,
          is_active = true,
          reviewed_by = v_uid,
          reviewed_at = now(),
          review_note = v_note
      WHERE id = v_rep.track_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'report_id', p_report_id, 'action', v_action);
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_user_audio_track(text, text, text, text, text, integer, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_audio_track_to_global(uuid, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_quoted_post_audio(bigint, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_audio_library(text, text, text, text, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_audio_moderation() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_audio_track(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_audio_copyright_report(uuid, text, text) TO authenticated;

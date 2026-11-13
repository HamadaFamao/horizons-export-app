-- ============================================================================
-- Migration: 20261112203000_phase45_music_moments_stories_feed.sql
-- Project:   wymywyrdahtahkfxxkkt (Famo Canonical Production)
-- Target:    PostgreSQL 17.6
--
-- PURPOSE (Phase 4.5 — 2-Tier Music Library, Moments, 24h Stories & Dynamic Feed):
--   1. 2-Tier Music Restoration & Upgrade (`مكتبتي الخاصة` + `المكتبة العامة`):
--        - Extend `public.platform_audio_tracks` with `uploaded_by`, `visibility`
--          (`'personal' | 'global'`), `original_source`, `source_url`, `save_count`,
--          and relax `category`, `track_kind`, `license_type`, and `duration_sec`
--          constraints to support `'community'` and `'user_uploaded'`.
--        - Create `public.user_saved_audio_tracks` with owner RLS.
--        - Add `track_id` to `public.room_songs` with automatic sync trigger.
--        - 100% idempotent backfill of all 40 historical user songs (33 rows in
--          `public.room_songs` + 7 orphaned MP3s in `storage.objects` under
--          `room-songs`), linking `room_songs.track_id` and `user_saved_audio_tracks`.
--        - Update `storage.objects` (`room-songs/user-audio/<uid>/*` + public read),
--          `platform_audio_tracks`, `room_songs` RLS policies (recursion-safe via
--          `famo_private` helpers), and `famo_private.p4_track_postable`.
--        - Deploy `get_audio_library`, `register_user_audio_track`,
--          `toggle_save_audio_track`, `publish_audio_track_to_global`,
--          `delete_my_audio_track`, and enrich `list_platform_audio_tracks` &
--          `list_post_audio_tracks`.
--   2. Dynamic Feed Rotation + `Moments` + `Stories`:
--        - Extend `public.posts` with `expires_at` and updated
--          `posts_content_kind_check` supporting `NULL`, `'moment'`, and `'story'`.
--        - Upgrade `famo_private.p4_post_card` with `content_kind`, `expires_at`,
--          and publisher-enriched `audio` / `audio_track`.
--        - Upgrade `public.create_post` (trailing `p_content_kind`, `p_expires_at`,
--          1800s standard videos, 180s moments/stories, 24h default story expiry).
--        - Deploy `update_my_moment_creative_meta`, seed-rotated + impression-aware
--          `get_ranked_feed_posts`, `record_feed_impressions`,
--          `get_active_home_stories`, and `get_profile_content_posts`.
-- ============================================================================

BEGIN;

-- ============================================================================
-- SECTION 1: 2-TIER MUSIC SCHEMA (`platform_audio_tracks`, `user_saved_audio_tracks`, `room_songs`)
-- ============================================================================

ALTER TABLE public.platform_audio_tracks
  ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS original_source text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS save_count bigint NOT NULL DEFAULT 0;

ALTER TABLE public.platform_audio_tracks
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_visibility_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_save_count_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_category_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_track_kind_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_license_type_check,
  DROP CONSTRAINT IF EXISTS platform_audio_tracks_duration_sec_check;

ALTER TABLE public.platform_audio_tracks
  ADD CONSTRAINT platform_audio_tracks_visibility_check
    CHECK (visibility IN ('personal', 'global')),
  ADD CONSTRAINT platform_audio_tracks_save_count_check
    CHECK (save_count >= 0),
  ADD CONSTRAINT platform_audio_tracks_category_check
    CHECK (category IN (
      'ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx',
      'community', 'user_uploaded', 'pop', 'hiphop', 'classical', 'electronic', 'other'
    )),
  ADD CONSTRAINT platform_audio_tracks_track_kind_check
    CHECK (track_kind IN ('music', 'sfx', 'voice', 'community', 'user_uploaded')),
  ADD CONSTRAINT platform_audio_tracks_license_type_check
    CHECK (license_type IN (
      'platform_original', 'cc0', 'cc_by', 'royalty_free', 'commercial_licensed',
      'user_uploaded', 'community'
    )),
  ADD CONSTRAINT platform_audio_tracks_duration_sec_check
    CHECK (duration_sec >= 0);

CREATE INDEX IF NOT EXISTS idx_platform_audio_tracks_uploaded_by
  ON public.platform_audio_tracks (uploaded_by, created_at DESC)
  WHERE uploaded_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_audio_tracks_visibility
  ON public.platform_audio_tracks (visibility, is_active, is_muted_dmca, created_at DESC);

-- Ensure official Famo tracks have original_source populated
UPDATE public.platform_audio_tracks
   SET original_source = coalesce(nullif(btrim(original_source), ''), artist_name),
       visibility = coalesce(visibility, 'global')
 WHERE uploaded_by IS NULL
   AND (original_source IS NULL OR btrim(original_source) = '');

-- Saved / Imported tracks (`مكتبتي الخاصة`)
CREATE TABLE IF NOT EXISTS public.user_saved_audio_tracks (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.platform_audio_tracks(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, track_id)
);

CREATE INDEX IF NOT EXISTS idx_user_saved_audio_tracks_track
  ON public.user_saved_audio_tracks (track_id);

CREATE INDEX IF NOT EXISTS idx_user_saved_audio_tracks_user_created
  ON public.user_saved_audio_tracks (user_id, sort_order ASC, created_at DESC);

ALTER TABLE public.user_saved_audio_tracks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_saved_audio_tracks FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.user_saved_audio_tracks FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.user_saved_audio_tracks FROM authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_saved_audio_tracks TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON TABLE public.user_saved_audio_tracks TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.user_saved_audio_tracks TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    GRANT ALL ON TABLE public.user_saved_audio_tracks TO supabase_admin;
  END IF;
END
$$;

DROP POLICY IF EXISTS "user_saved_audio_tracks_select_own" ON public.user_saved_audio_tracks;
DROP POLICY IF EXISTS "user_saved_audio_tracks_insert_own" ON public.user_saved_audio_tracks;
DROP POLICY IF EXISTS "user_saved_audio_tracks_update_own" ON public.user_saved_audio_tracks;
DROP POLICY IF EXISTS "user_saved_audio_tracks_delete_own" ON public.user_saved_audio_tracks;

CREATE POLICY "user_saved_audio_tracks_select_own"
  ON public.user_saved_audio_tracks
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "user_saved_audio_tracks_insert_own"
  ON public.user_saved_audio_tracks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_saved_audio_tracks_update_own"
  ON public.user_saved_audio_tracks
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_saved_audio_tracks_delete_own"
  ON public.user_saved_audio_tracks
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Link `public.room_songs` to `public.platform_audio_tracks`
ALTER TABLE public.room_songs
  ADD COLUMN IF NOT EXISTS track_id uuid REFERENCES public.platform_audio_tracks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_room_songs_track_id
  ON public.room_songs (track_id)
  WHERE track_id IS NOT NULL;

CREATE OR REPLACE FUNCTION famo_private.sync_room_song_track_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.track_id IS NULL AND NEW.file_url IS NOT NULL THEN
    SELECT pat.id
      INTO NEW.track_id
      FROM public.platform_audio_tracks pat
     WHERE pat.audio_url = NEW.file_url
     LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION famo_private.sync_room_song_track_id() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_room_songs_sync_track_id ON public.room_songs;
CREATE TRIGGER trg_room_songs_sync_track_id
  BEFORE INSERT OR UPDATE OF file_url, track_id ON public.room_songs
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.sync_room_song_track_id();


-- ============================================================================
-- SECTION 2: 100% BACKFILL OF ALL 40 HISTORICAL USER SONGS (33 `room_songs` + 7 ORPHANS)
-- ============================================================================

-- 2A. Backfill all `public.room_songs` rows into `public.platform_audio_tracks`
WITH rs_dedup AS (
  SELECT DISTINCT ON (btrim(rs.file_url))
    rs.id AS room_song_id,
    rs.room_id,
    (SELECT pr.id FROM public.profiles pr WHERE pr.id = rs.uploaded_by) AS valid_uploader,
    (SELECT nullif(btrim(pr.name), '') FROM public.profiles pr WHERE pr.id = rs.uploaded_by) AS uploader_name,
    coalesce(nullif(btrim(rs.title), ''), 'User Audio Track') AS clean_title,
    nullif(btrim(coalesce(rs.artist, '')), '') AS clean_artist,
    btrim(rs.file_url) AS clean_url,
    greatest(coalesce(rs.duration_seconds, 180), 1) AS clean_duration,
    coalesce(rs.created_at, now()) AS clean_created_at
  FROM public.room_songs rs
  WHERE rs.file_url IS NOT NULL
    AND btrim(rs.file_url) <> ''
    AND rs.file_url NOT LIKE 'synth://%'
    AND rs.file_url NOT LIKE '/sounds/%'
  ORDER BY btrim(rs.file_url), (rs.room_id IS NOT NULL) DESC, rs.created_at ASC
)
INSERT INTO public.platform_audio_tracks (
  title,
  title_ar,
  artist_name,
  original_source,
  category,
  track_kind,
  audio_url,
  duration_sec,
  visibility,
  license_type,
  copyright_holder,
  attribution_text,
  allowed_in_rooms,
  allowed_in_posts,
  allowed_for_commercial,
  is_active,
  is_muted_dmca,
  uploaded_by,
  created_at
)
SELECT
  d.clean_title,
  NULL,
  coalesce(d.clean_artist, d.uploader_name, 'Famo Creator'),
  coalesce(d.clean_artist, 'مكتبة المستخدم'),
  'community',
  'music',
  d.clean_url,
  d.clean_duration,
  CASE WHEN d.room_id IS NULL THEN 'personal' ELSE 'global' END,
  'user_uploaded',
  coalesce(d.uploader_name, 'Famo Community'),
  'Uploaded to Famo Community Audio Library',
  true,
  true,
  true,
  true,
  false,
  d.valid_uploader,
  d.clean_created_at
FROM rs_dedup d
ON CONFLICT (audio_url) DO UPDATE
SET
  uploaded_by = coalesce(public.platform_audio_tracks.uploaded_by, EXCLUDED.uploaded_by),
  original_source = coalesce(nullif(btrim(public.platform_audio_tracks.original_source), ''), EXCLUDED.original_source),
  allowed_in_rooms = true,
  allowed_in_posts = true,
  is_active = true
WHERE public.platform_audio_tracks.license_type = 'user_uploaded';

-- 2B. Backfill orphaned MP3s in `storage.objects` (`bucket_id = 'room-songs' AND name NOT LIKE 'gift-sounds/%'`)
WITH storage_candidates AS (
  SELECT
    o.name,
    'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/room-songs/'
      || replace(replace(replace(o.name, '%', '%25'), ' ', '%20'), '#', '%23') AS public_url,
    regexp_replace(
      split_part(o.name, '/', array_length(string_to_array(o.name, '/'), 1)),
      '\.[^.]+$',
      ''
    ) AS file_stem,
    (
      SELECT pr.id
      FROM public.profiles pr
      WHERE pr.id::text = coalesce(nullif(o.owner::text, ''), nullif(o.owner_id, ''))
      LIMIT 1
    ) AS valid_uploader,
    (
      SELECT nullif(btrim(pr.name), '')
      FROM public.profiles pr
      WHERE pr.id::text = coalesce(nullif(o.owner::text, ''), nullif(o.owner_id, ''))
      LIMIT 1
    ) AS uploader_name,
    coalesce(o.created_at, now()) AS clean_created_at
  FROM storage.objects o
  WHERE o.bucket_id = 'room-songs'
    AND o.name NOT LIKE 'gift-sounds/%'
    AND strpos(o.name, '..') = 0
)
INSERT INTO public.platform_audio_tracks (
  title,
  title_ar,
  artist_name,
  original_source,
  category,
  track_kind,
  audio_url,
  duration_sec,
  visibility,
  license_type,
  copyright_holder,
  attribution_text,
  allowed_in_rooms,
  allowed_in_posts,
  allowed_for_commercial,
  is_active,
  is_muted_dmca,
  uploaded_by,
  created_at
)
SELECT
  CASE
    WHEN sc.file_stem ~ '^[0-9]+$' THEN 'Famo Room Track #' || right(sc.file_stem, 4)
    ELSE coalesce(nullif(btrim(replace(sc.file_stem, '_', ' ')), ''), 'Famo Room Track')
  END,
  CASE
    WHEN sc.file_stem ~ '^[0-9]+$' THEN 'مقطع غرفة صوتية #' || right(sc.file_stem, 4)
    ELSE NULL
  END,
  coalesce(sc.uploader_name, 'Famo Creator'),
  'مكتبة المستخدم',
  'community',
  'music',
  sc.public_url,
  180,
  'global',
  'user_uploaded',
  coalesce(sc.uploader_name, 'Famo Community'),
  'Restored from Famo Voice Room Library',
  true,
  true,
  true,
  true,
  false,
  sc.valid_uploader,
  sc.clean_created_at
FROM storage_candidates sc
WHERE NOT EXISTS (
  SELECT 1
  FROM public.platform_audio_tracks pat
  WHERE pat.audio_url = sc.public_url
     OR pat.audio_url = ('https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/room-songs/' || sc.name)
)
ON CONFLICT (audio_url) DO NOTHING;

-- 2C. Link all `room_songs.track_id` & populate `user_saved_audio_tracks` + `save_count`
UPDATE public.room_songs rs
   SET track_id = pat.id
  FROM public.platform_audio_tracks pat
 WHERE btrim(rs.file_url) = pat.audio_url
   AND rs.track_id IS DISTINCT FROM pat.id;

INSERT INTO public.user_saved_audio_tracks (user_id, track_id, sort_order, created_at)
SELECT
  pat.uploaded_by,
  pat.id,
  0,
  pat.created_at
FROM public.platform_audio_tracks pat
WHERE pat.uploaded_by IS NOT NULL
  AND pat.license_type = 'user_uploaded'
ON CONFLICT (user_id, track_id) DO NOTHING;

UPDATE public.platform_audio_tracks pat
   SET save_count = sub.cnt
  FROM (
    SELECT t.id, count(s.user_id)::bigint AS cnt
    FROM public.platform_audio_tracks t
    LEFT JOIN public.user_saved_audio_tracks s ON s.track_id = t.id
    GROUP BY t.id
  ) sub
 WHERE pat.id = sub.id
   AND pat.save_count IS DISTINCT FROM sub.cnt;


-- ============================================================================
-- SECTION 3: STORAGE & RLS POLICIES (`storage.objects`, `platform_audio_tracks`, `room_songs`, `p4_track_postable`)
-- ============================================================================

UPDATE storage.buckets
   SET public = true,
       file_size_limit = 52428800,
       allowed_mime_types = ARRAY[
         'audio/mpeg',
         'audio/mp3',
         'audio/wav',
         'audio/x-wav',
         'audio/wave',
         'audio/ogg',
         'audio/mp4',
         'audio/x-m4a',
         'audio/m4a',
         'audio/aac',
         'audio/aacp',
         'audio/webm',
         'video/webm',
         'audio/flac'
       ]
 WHERE id = 'room-songs';

DROP POLICY IF EXISTS "Public read room songs" ON storage.objects;
DROP POLICY IF EXISTS "Users insert own user-audio in room-songs" ON storage.objects;
DROP POLICY IF EXISTS "Users update own user-audio in room-songs" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own user-audio in room-songs" ON storage.objects;

CREATE POLICY "Public read room songs"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'room-songs');

CREATE POLICY "Users insert own user-audio in room-songs"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = 'user-audio'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND strpos(name, '..') = 0
  );

CREATE POLICY "Users update own user-audio in room-songs"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = 'user-audio'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND strpos(name, '..') = 0
  )
  WITH CHECK (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = 'user-audio'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND strpos(name, '..') = 0
  );

CREATE POLICY "Users delete own user-audio in room-songs"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'room-songs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = 'user-audio'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND strpos(name, '..') = 0
  );

-- Recursion-safe SECURITY DEFINER helpers between `platform_audio_tracks` and `room_songs`
GRANT USAGE ON SCHEMA famo_private TO anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.is_audio_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (
        p.isadmin = true
        OR p.staff_role IN ('moderator', 'manager', 'admin')
        OR coalesce(p.admin_role, '') IN ('admin', 'manager', 'moderator')
      )
  );
$$;

CREATE OR REPLACE FUNCTION famo_private.track_active_in_viewer_room(p_track_id uuid, p_audio_url text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.room_songs rs
    WHERE rs.room_id IS NOT NULL
      AND (rs.track_id = p_track_id OR rs.file_url = p_audio_url)
      AND (
        EXISTS (
          SELECT 1
          FROM public.live_room_participants lp
          WHERE lp.room_id = rs.room_id
            AND lp.user_id = auth.uid()
            AND lp.left_at IS NULL
            AND NOT coalesce(lp.is_banned, false)
        )
        OR EXISTS (
          SELECT 1
          FROM public.live_rooms lr
          WHERE lr.id = rs.room_id
            AND lr.owner_user_id = auth.uid()
        )
        OR coalesce(public.can_manage_live_room(rs.room_id, auth.uid()), false)
      )
  );
$$;

CREATE OR REPLACE FUNCTION famo_private.room_song_track_allowed(p_track_id uuid, p_file_url text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    coalesce(p_file_url, '') LIKE 'synth://%'
    OR coalesce(p_file_url, '') LIKE '/sounds/%'
    OR EXISTS (
      SELECT 1
      FROM public.platform_audio_tracks pat
      WHERE (pat.id = p_track_id OR pat.audio_url = p_file_url)
        AND pat.is_active = true
        AND pat.is_muted_dmca = false
        AND pat.allowed_in_rooms = true
    );
$$;

CREATE OR REPLACE FUNCTION famo_private.is_track_saved_by_viewer(p_track_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_saved_audio_tracks s
    WHERE s.track_id = p_track_id
      AND s.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION famo_private.is_audio_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.is_audio_staff() TO anon, authenticated;

REVOKE ALL ON FUNCTION famo_private.is_track_saved_by_viewer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.is_track_saved_by_viewer(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION famo_private.track_active_in_viewer_room(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.track_active_in_viewer_room(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION famo_private.room_song_track_allowed(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_private.room_song_track_allowed(uuid, text) TO anon, authenticated;

-- `public.platform_audio_tracks` SELECT RLS
DROP POLICY IF EXISTS "Public read active licensed platform audio tracks" ON public.platform_audio_tracks;
DROP POLICY IF EXISTS "platform_audio_tracks_select_v2" ON public.platform_audio_tracks;

CREATE POLICY "platform_audio_tracks_select_v2"
  ON public.platform_audio_tracks
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_active = true
      AND is_muted_dmca = false
      AND (
        visibility = 'global'
        OR (
          auth.uid() IS NOT NULL
          AND (
            uploaded_by = auth.uid()
            OR famo_private.is_track_saved_by_viewer(platform_audio_tracks.id)
            OR famo_private.track_active_in_viewer_room(platform_audio_tracks.id, platform_audio_tracks.audio_url)
          )
        )
      )
    )
    OR famo_private.is_audio_staff()
  );

-- `public.room_songs` RLS (personal library rows + room queue rows for hosts/mods)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    GRANT SELECT ON TABLE public.room_songs TO anon;
  END IF;
END
$$;

DROP POLICY IF EXISTS "room_songs_select_licensed" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_insert_licensed_mod" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_update_licensed_mod" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_delete_mod_or_uploader" ON public.room_songs;

CREATE POLICY "room_songs_select_licensed"
  ON public.room_songs
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      room_id IS NOT NULL
      AND famo_private.room_song_track_allowed(track_id, file_url)
    )
    OR (
      room_id IS NULL
      AND auth.uid() IS NOT NULL
      AND uploaded_by = auth.uid()
      AND famo_private.room_song_track_allowed(track_id, file_url)
    )
    OR famo_private.is_audio_staff()
  );

CREATE POLICY "room_songs_insert_licensed_mod"
  ON public.room_songs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND uploaded_by = auth.uid()
    AND famo_private.room_song_track_allowed(track_id, file_url)
    AND (
      room_id IS NULL
      OR coalesce(public.can_manage_live_room(room_id, auth.uid()), false)
    )
  );

CREATE POLICY "room_songs_update_licensed_mod"
  ON public.room_songs
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      (room_id IS NULL AND uploaded_by = auth.uid())
      OR (room_id IS NOT NULL AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false))
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND famo_private.room_song_track_allowed(track_id, file_url)
    AND (
      (room_id IS NULL AND uploaded_by = auth.uid())
      OR (room_id IS NOT NULL AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false))
    )
  );

CREATE POLICY "room_songs_delete_mod_or_uploader"
  ON public.room_songs
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      uploaded_by = auth.uid()
      OR (room_id IS NOT NULL AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false))
    )
  );

-- Allow global, own personal, and saved tracks on Posts, Moments, and Stories
CREATE OR REPLACE FUNCTION famo_private.p4_track_postable(p_track uuid, p_commercial boolean DEFAULT false)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_audio_tracks t
    WHERE t.id = p_track
      AND t.is_active = true
      AND t.is_muted_dmca = false
      AND t.allowed_in_posts = true
      AND (
        t.visibility = 'global'
        OR (
          auth.uid() IS NOT NULL
          AND (
            t.uploaded_by = auth.uid()
            OR EXISTS (
              SELECT 1
              FROM public.user_saved_audio_tracks s
              WHERE s.track_id = t.id
                AND s.user_id = auth.uid()
            )
          )
        )
      )
      AND (
        NOT coalesce(p_commercial, false)
        OR t.allowed_for_commercial = true
        OR t.license_type = 'user_uploaded'
        OR (auth.uid() IS NOT NULL AND t.uploaded_by = auth.uid())
      )
  );
$$;

REVOKE ALL ON FUNCTION famo_private.p4_track_postable(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.p4_track_postable(uuid, boolean) TO authenticated;


-- ============================================================================
-- SECTION 4: AUDIO LIBRARY RPCs (`get_audio_library`, `list_platform_audio_tracks`, `list_post_audio_tracks`, CRUD)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_audio_library(
  p_scope text DEFAULT 'global',
  p_search text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_surface text DEFAULT 'all',
  p_limit int DEFAULT 80,
  p_offset int DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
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
        'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'allowed_in_rooms', t.allowed_in_rooms,
        'allowed_in_posts', t.allowed_in_posts,
        'allowed_for_commercial', t.allowed_for_commercial,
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
        OR coalesce(pr.settings->>'username', '') ILIKE '%' || v_search || '%'
      )
  ) r
  WHERE r.rn > v_offset
    AND r.rn <= v_offset + v_limit;

  RETURN v_result;
END;
$$;

-- Upgrade `list_platform_audio_tracks` & `list_post_audio_tracks` with publisher & save metadata
DROP FUNCTION IF EXISTS public.list_post_audio_tracks(text, text, boolean);
DROP FUNCTION IF EXISTS public.list_platform_audio_tracks(text, text, text, boolean);

CREATE OR REPLACE FUNCTION public.list_platform_audio_tracks(
  p_scope text DEFAULT 'rooms',
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_commercial_only boolean DEFAULT false
)
RETURNS TABLE (
  id uuid,
  title text,
  title_ar text,
  artist_name text,
  category text,
  track_kind text,
  audio_url text,
  cover_url text,
  duration_sec integer,
  license_type text,
  copyright_holder text,
  attribution_text text,
  license_reference_url text,
  allowed_in_rooms boolean,
  allowed_in_posts boolean,
  allowed_for_commercial boolean,
  is_active boolean,
  is_muted_dmca boolean,
  play_count bigint,
  created_at timestamptz,
  uploaded_by uuid,
  visibility text,
  original_source text,
  source_url text,
  save_count bigint,
  publisher_name text,
  publisher_username text,
  publisher_avatar text,
  is_saved_by_me boolean,
  is_owned_by_me boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.title,
    t.title_ar,
    t.artist_name,
    t.category,
    t.track_kind,
    t.audio_url,
    t.cover_url,
    t.duration_sec,
    t.license_type,
    t.copyright_holder,
    t.attribution_text,
    t.license_reference_url,
    t.allowed_in_rooms,
    t.allowed_in_posts,
    t.allowed_for_commercial,
    t.is_active,
    t.is_muted_dmca,
    t.play_count,
    t.created_at,
    t.uploaded_by,
    t.visibility,
    coalesce(nullif(btrim(t.original_source), ''), t.artist_name) AS original_source,
    t.source_url,
    t.save_count,
    CASE
      WHEN t.uploaded_by IS NULL THEN NULL
      ELSE coalesce(nullif(btrim(pr.name), ''), 'Famo Creator')
    END AS publisher_name,
    CASE
      WHEN t.uploaded_by IS NULL THEN NULL
      ELSE coalesce(nullif(btrim(pr.settings->>'username'), ''), pr.profile_id::text)
    END AS publisher_username,
    CASE
      WHEN t.uploaded_by IS NULL THEN NULL
      ELSE pr.avatar_url
    END AS publisher_avatar,
    (s_me.user_id IS NOT NULL) AS is_saved_by_me,
    (auth.uid() IS NOT NULL AND t.uploaded_by = auth.uid()) AS is_owned_by_me
  FROM public.platform_audio_tracks t
  LEFT JOIN public.profiles pr
    ON pr.id = t.uploaded_by
  LEFT JOIN public.user_saved_audio_tracks s_me
    ON s_me.track_id = t.id
   AND s_me.user_id = auth.uid()
  WHERE t.is_active = true
    AND t.is_muted_dmca = false
    AND (
      t.visibility = 'global'
      OR (auth.uid() IS NOT NULL AND (t.uploaded_by = auth.uid() OR s_me.user_id IS NOT NULL))
    )
    AND CASE lower(btrim(coalesce(p_scope, 'rooms')))
          WHEN 'rooms' THEN t.allowed_in_rooms = true
          WHEN 'posts' THEN t.allowed_in_posts = true
          WHEN 'all' THEN (t.allowed_in_rooms = true OR t.allowed_in_posts = true)
          WHEN '' THEN (t.allowed_in_rooms = true OR t.allowed_in_posts = true)
          ELSE t.allowed_in_rooms = true
        END
    AND (
      nullif(lower(btrim(coalesce(p_category, ''))), '') IS NULL
      OR lower(btrim(p_category)) = 'all'
      OR (lower(btrim(p_category)) = 'music' AND t.track_kind = 'music')
      OR (lower(btrim(p_category)) = 'sfx' AND (t.category = 'sfx' OR t.track_kind = 'sfx'))
      OR (lower(btrim(p_category)) = 'official' AND t.uploaded_by IS NULL)
      OR (lower(btrim(p_category)) = 'community' AND (t.category = 'community' OR t.uploaded_by IS NOT NULL))
      OR t.category = lower(btrim(p_category))
    )
    AND (
      nullif(btrim(coalesce(p_search, '')), '') IS NULL
      OR t.title ILIKE '%' || btrim(p_search) || '%'
      OR coalesce(t.title_ar, '') ILIKE '%' || btrim(p_search) || '%'
      OR t.artist_name ILIKE '%' || btrim(p_search) || '%'
      OR coalesce(t.original_source, '') ILIKE '%' || btrim(p_search) || '%'
      OR t.category ILIKE '%' || btrim(p_search) || '%'
      OR coalesce(pr.name, '') ILIKE '%' || btrim(p_search) || '%'
    )
    AND (
      NOT coalesce(p_commercial_only, false)
      OR t.allowed_for_commercial = true
      OR t.license_type = 'user_uploaded'
    )
  ORDER BY
    CASE WHEN auth.uid() IS NOT NULL AND (t.uploaded_by = auth.uid() OR s_me.user_id IS NOT NULL) THEN 0 ELSE 1 END,
    CASE WHEN t.track_kind = 'music' THEN 0 ELSE 1 END,
    t.save_count DESC,
    t.play_count DESC,
    t.created_at DESC,
    t.title ASC;
$$;

CREATE OR REPLACE FUNCTION public.list_post_audio_tracks(
  p_search text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_commercial_only boolean DEFAULT false
)
RETURNS TABLE (
  id uuid,
  title text,
  title_ar text,
  artist_name text,
  category text,
  track_kind text,
  audio_url text,
  cover_url text,
  duration_sec integer,
  license_type text,
  copyright_holder text,
  attribution_text text,
  license_reference_url text,
  allowed_in_rooms boolean,
  allowed_in_posts boolean,
  allowed_for_commercial boolean,
  is_active boolean,
  is_muted_dmca boolean,
  play_count bigint,
  created_at timestamptz,
  uploaded_by uuid,
  visibility text,
  original_source text,
  source_url text,
  save_count bigint,
  publisher_name text,
  publisher_username text,
  publisher_avatar text,
  is_saved_by_me boolean,
  is_owned_by_me boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.*
  FROM public.list_platform_audio_tracks('posts', p_category, p_search, p_commercial_only) t
  WHERE t.allowed_in_posts = true
    AND t.is_muted_dmca = false
    AND t.is_active = true;
$$;

-- Write RPC 1: `public.register_user_audio_track`
CREATE OR REPLACE FUNCTION public.register_user_audio_track(
  p_title text,
  p_audio_url text,
  p_artist_name text DEFAULT NULL,
  p_original_source text DEFAULT NULL,
  p_source_url text DEFAULT NULL,
  p_duration_sec int DEFAULT 0,
  p_visibility text DEFAULT 'personal',
  p_category text DEFAULT 'community',
  p_cover_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := left(btrim(coalesce(p_title, '')), 180);
  v_audio_url text := split_part(btrim(coalesce(p_audio_url, '')), '?', 1);
  v_vis text := CASE
    WHEN lower(btrim(coalesce(p_visibility, 'personal'))) = 'global' THEN 'global'
    ELSE 'personal'
  END;
  v_cat text := lower(btrim(coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'community')));
  v_dur int := CASE
    WHEN coalesce(p_duration_sec, 0) <= 0 THEN 60
    ELSE least(p_duration_sec, 7200)
  END;
  v_prof public.profiles%ROWTYPE;
  v_artist text;
  v_orig_source text;
  v_src_url text := nullif(left(btrim(coalesce(p_source_url, '')), 1000), '');
  v_cover text := nullif(left(btrim(coalesce(p_cover_url, '')), 1000), '');
  v_host text;
  v_track public.platform_audio_tracks%ROWTYPE;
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

  IF v_cat NOT IN ('ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx', 'community', 'pop', 'hiphop', 'classical', 'electronic', 'other') THEN
    v_cat := 'community';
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
    'user_uploaded',
    coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    'Uploaded by ' || coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    true,
    true,
    true,
    true,
    false,
    v_uid
  )
  ON CONFLICT (audio_url) DO UPDATE
  SET
    title = EXCLUDED.title,
    artist_name = EXCLUDED.artist_name,
    original_source = EXCLUDED.original_source,
    source_url = coalesce(EXCLUDED.source_url, public.platform_audio_tracks.source_url),
    cover_url = coalesce(EXCLUDED.cover_url, public.platform_audio_tracks.cover_url),
    duration_sec = EXCLUDED.duration_sec,
    visibility = EXCLUDED.visibility,
    category = EXCLUDED.category,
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
    'license_type', v_track.license_type,
    'attribution_text', v_track.attribution_text,
    'allowed_in_rooms', v_track.allowed_in_rooms,
    'allowed_in_posts', v_track.allowed_in_posts,
    'play_count', v_track.play_count,
    'save_count', v_save_cnt,
    'uploaded_by', v_uid,
    'publisher_name', coalesce(nullif(btrim(v_prof.name), ''), 'Famo Creator'),
    'publisher_username', coalesce(nullif(btrim(v_prof.settings->>'username'), ''), v_prof.profile_id::text),
    'publisher_avatar', v_prof.avatar_url,
    'is_saved_by_me', true,
    'is_owned_by_me', true,
    'created_at', v_track.created_at
  );

  RETURN v_item || jsonb_build_object('ok', true, 'success', true, 'track_id', v_track.id, 'track', v_item);
END;
$$;

-- Write RPC 2: `public.toggle_save_audio_track`
CREATE OR REPLACE FUNCTION public.toggle_save_audio_track(p_track_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_track public.platform_audio_tracks%ROWTYPE;
  v_saved boolean;
  v_count bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_track_id IS NULL THEN
    RAISE EXCEPTION 'track_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':audio_save:' || p_track_id::text, 0));

  SELECT * INTO v_track
    FROM public.platform_audio_tracks
   WHERE id = p_track_id
     AND is_active = true
     AND is_muted_dmca = false;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'track_not_available' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_saved_audio_tracks
    WHERE user_id = v_uid
      AND track_id = p_track_id
  ) THEN
    DELETE FROM public.user_saved_audio_tracks
     WHERE user_id = v_uid
       AND track_id = p_track_id;
    v_saved := false;
  ELSE
    IF v_track.visibility <> 'global' AND v_track.uploaded_by IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'track_private' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.user_saved_audio_tracks (user_id, track_id)
    VALUES (v_uid, p_track_id)
    ON CONFLICT (user_id, track_id) DO NOTHING;
    v_saved := true;
  END IF;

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
    'saved', v_saved,
    'save_count', v_count,
    'track_id', p_track_id
  );
END;
$$;

-- Write RPC 3: `public.publish_audio_track_to_global`
CREATE OR REPLACE FUNCTION public.publish_audio_track_to_global(
  p_track_id uuid,
  p_original_source text DEFAULT NULL,
  p_artist_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_track public.platform_audio_tracks%ROWTYPE;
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

  IF v_track.uploaded_by IS DISTINCT FROM v_uid AND NOT famo_private.p4_is_staff() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.platform_audio_tracks
     SET visibility = 'global',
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
    'original_source', v_track.original_source,
    'artist_name', v_track.artist_name,
    'save_count', v_count
  );
END;
$$;

-- Write RPC 4: `public.delete_my_audio_track`
CREATE OR REPLACE FUNCTION public.delete_my_audio_track(p_track_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_track public.platform_audio_tracks%ROWTYPE;
  v_count bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_track
    FROM public.platform_audio_tracks
   WHERE id = p_track_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'track_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_track.uploaded_by = v_uid OR famo_private.p4_is_staff() THEN
    UPDATE public.platform_audio_tracks
       SET is_active = false,
           save_count = 0
     WHERE id = p_track_id;

    DELETE FROM public.user_saved_audio_tracks
     WHERE track_id = p_track_id;

    DELETE FROM public.room_songs
     WHERE (track_id = p_track_id OR file_url = v_track.audio_url)
       AND uploaded_by = v_uid
       AND room_id IS NULL;

    RETURN jsonb_build_object(
      'ok', true,
      'success', true,
      'deleted', true,
      'track_id', p_track_id
    );
  ELSIF EXISTS (
    SELECT 1
    FROM public.user_saved_audio_tracks
    WHERE user_id = v_uid
      AND track_id = p_track_id
  ) THEN
    DELETE FROM public.user_saved_audio_tracks
     WHERE user_id = v_uid
       AND track_id = p_track_id;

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
      'deleted', false,
      'unsaved', true,
      'save_count', v_count,
      'track_id', p_track_id
    );
  END IF;

  RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.get_audio_library(text, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_audio_library(text, text, text, text, integer, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.list_platform_audio_tracks(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_platform_audio_tracks(text, text, text, boolean) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.list_post_audio_tracks(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_post_audio_tracks(text, text, boolean) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.register_user_audio_track(text, text, text, text, text, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_user_audio_track(text, text, text, text, text, integer, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_save_audio_track(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_save_audio_track(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.publish_audio_track_to_global(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_audio_track_to_global(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_my_audio_track(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_audio_track(uuid) TO authenticated;


-- ============================================================================
-- SECTION 5: POSTS, `Moments`, `Stories`, DYNAMIC RANKED FEED & PROFILE TABS
-- ============================================================================

-- 5.1 Extend `public.posts` for `Moments` and 24h `Stories`
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE public.posts
  DROP CONSTRAINT IF EXISTS posts_content_kind_check;

ALTER TABLE public.posts
  ADD CONSTRAINT posts_content_kind_check CHECK (
    content_kind IS NULL
    OR (
      content_kind = 'moment'
      AND NOT (type IS DISTINCT FROM 'video')
      AND repost_of IS NULL
      AND NULLIF(btrim(media_url), '') IS NOT NULL
    )
    OR (
      content_kind = 'story'
      AND type IN ('video', 'photo')
      AND repost_of IS NULL
      AND NULLIF(btrim(media_url), '') IS NOT NULL
    )
  );

CREATE INDEX IF NOT EXISTS idx_posts_content_kind_created
  ON public.posts (content_kind, created_at DESC, id DESC)
  WHERE is_active = true AND moderation_status = 'approved';

CREATE INDEX IF NOT EXISTS idx_posts_stories_active
  ON public.posts (expires_at DESC, created_at DESC)
  WHERE content_kind = 'story' AND is_active = true AND moderation_status = 'approved';

CREATE INDEX IF NOT EXISTS idx_posts_profile_content_kind
  ON public.posts (user_id, content_kind, created_at DESC, id DESC)
  WHERE is_active = true;

-- 5.2 Upgrade `famo_private.p4_post_card` with `content_kind`, `expires_at`, and enriched `audio` + `audio_track`
CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'type', p.type,
    'content_kind', p.content_kind,
    'expires_at', p.expires_at,
    'caption', p.caption,
    'media_url', p.media_url,
    'thumbnail_url', p.thumbnail_url,
    'duration_seconds', p.duration_seconds,
    'visibility', p.visibility,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'language', p.language,
    'country_code', p.country_code,
    'hashtags', coalesce(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset,
    'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec,
    'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id,
    'audio_volume', coalesce(p.audio_volume, 1),
    'original_audio', p.original_audio,
    'moderation_status', p.moderation_status,
    'is_pinned', coalesce(p.is_pinned, false),
    'is_promoted', p.is_promoted,
    'repost_of', p.repost_of,
    'view_count', coalesce(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT coalesce(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'liked', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'saved', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'following', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id)),
    'is_mine', (p_viewer IS NOT NULL AND p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'audio', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'title_ar', t.title_ar,
        'artist_name', t.artist_name,
        'original_source', coalesce(nullif(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url,
        'visibility', t.visibility,
        'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url,
        'duration_sec', t.duration_sec,
        'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca,
        'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(pg_catalog.btrim(tp.name), ''), 'Famo Creator')
        END,
        'publisher_username', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text)
        END,
        'publisher_avatar', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE tp.avatar_url
        END
      )
    END,
    'audio_track', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'title_ar', t.title_ar,
        'artist_name', t.artist_name,
        'original_source', coalesce(nullif(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url,
        'visibility', t.visibility,
        'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url,
        'duration_sec', t.duration_sec,
        'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca,
        'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(pg_catalog.btrim(tp.name), ''), 'Famo Creator')
        END,
        'publisher_username', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE coalesce(nullif(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text)
        END,
        'publisher_avatar', CASE
          WHEN t.uploaded_by IS NULL THEN NULL
          ELSE tp.avatar_url
        END
      )
    END
  )
  FROM public.posts p
  LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  LEFT JOIN public.profiles tp ON tp.id = t.uploaded_by
  WHERE p.id = p_id;
$$;

REVOKE ALL ON FUNCTION famo_private.p4_post_card(bigint, uuid, numeric) FROM PUBLIC, anon, authenticated;

-- 5.3 Upgrade `public.create_post` (trailing `p_content_kind` & `p_expires_at`, 1800s long videos, 180s moments/stories)
DROP FUNCTION IF EXISTS public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean
);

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
  p_original_audio boolean DEFAULT true,
  p_content_kind text DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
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

  -- Duration / trim (1800s for standard/long videos; 180s for moment/story, +2s rounding tolerance)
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

  -- Audio track validation (global, personal owned, or saved)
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
  IF v_filter = 'none' THEN
    v_filter := NULL;
  END IF;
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
      trim_start_sec, trim_end_sec, request_id, moderation_status,
      content_kind, expires_at
    )
    VALUES (
      v_uid, v_type, v_cap, v_media, v_thumb, v_dur,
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
    'content_kind', v_content_kind,
    'expires_at', v_expires_at,
    'error', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz
) TO authenticated;

-- 5.4 `public.update_my_moment_creative_meta`
CREATE OR REPLACE FUNCTION public.update_my_moment_creative_meta(
  p_post_id bigint,
  p_audio_track_id uuid DEFAULT NULL,
  p_filter_preset text DEFAULT 'none',
  p_text_overlays jsonb DEFAULT '[]'::jsonb,
  p_duration_seconds numeric DEFAULT NULL,
  p_trim_start_sec numeric DEFAULT NULL,
  p_trim_end_sec numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.posts%ROWTYPE;
  v_filter text := lower(nullif(btrim(coalesce(p_filter_preset, '')), ''));
  v_overlays jsonb := coalesce(p_text_overlays, '[]'::jsonb);
  v_dur int;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_post
    FROM public.posts
   WHERE id = p_post_id
     AND user_id = v_uid
     AND is_active = true
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'post_not_found');
  END IF;

  IF p_audio_track_id IS NOT NULL THEN
    IF NOT famo_private.p4_track_postable(p_audio_track_id, famo_private.p4_is_business(v_uid)) THEN
      RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'audio_not_available');
    END IF;
  END IF;

  IF v_filter = 'none' THEN
    v_filter := NULL;
  END IF;
  IF v_filter IS NOT NULL AND (char_length(v_filter) > 40 OR v_filter !~ '^[a-z0-9_-]+$') THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_filter');
  END IF;

  IF jsonb_typeof(v_overlays) <> 'array'
     OR jsonb_array_length(v_overlays) > 30
     OR length(v_overlays::text) > 24000 THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_overlays');
  END IF;

  IF p_duration_seconds IS NOT NULL THEN
    IF p_duration_seconds < 0 OR p_duration_seconds > 1802 THEN
      RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_duration');
    END IF;
    v_dur := round(p_duration_seconds)::int;
  ELSE
    v_dur := v_post.duration_seconds;
  END IF;

  IF (p_trim_start_sec IS NOT NULL AND p_trim_start_sec < 0)
     OR (p_trim_end_sec IS NOT NULL AND p_trim_end_sec < 0)
     OR (p_trim_start_sec IS NOT NULL AND p_trim_end_sec IS NOT NULL AND p_trim_end_sec <= p_trim_start_sec) THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_trim');
  END IF;

  UPDATE public.posts
     SET audio_track_id = p_audio_track_id,
         filter_preset = v_filter,
         text_overlays = v_overlays,
         duration_seconds = v_dur,
         trim_start_sec = coalesce(p_trim_start_sec, trim_start_sec),
         trim_end_sec = coalesce(p_trim_end_sec, trim_end_sec),
         updated_at = now()
   WHERE id = p_post_id;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'post_id', p_post_id,
    'post', famo_private.p4_post_card(p_post_id, v_uid, NULL)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_moment_creative_meta(bigint, uuid, text, jsonb, numeric, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_moment_creative_meta(bigint, uuid, text, jsonb, numeric, numeric, numeric) TO authenticated;

-- 5.5 Dynamic Seed-Rotated & Impression-Aware `public.get_ranked_feed_posts`
DROP FUNCTION IF EXISTS public.get_ranked_feed_posts(text, integer, integer, text, text);
DROP FUNCTION IF EXISTS public.get_ranked_feed_posts(text, text, text, integer, integer);

CREATE OR REPLACE FUNCTION public.get_ranked_feed_posts(
  p_feed_kind text DEFAULT 'foryou',
  p_limit integer DEFAULT 15,
  p_offset integer DEFAULT 0,
  p_seed text DEFAULT NULL,
  p_content_kind text DEFAULT 'standard'
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
            WHEN v_ck IN ('standard', 'post', 'posts', 'feed') THEN p.content_kind IS NULL
            WHEN v_ck IN ('moment', 'moments') THEN p.content_kind = 'moment'
            WHEN v_ck IN ('story', 'stories') THEN (
              p.content_kind = 'story'
              AND coalesce(p.expires_at, p.created_at + interval '24 hours') > now()
            )
            WHEN v_ck = 'all' THEN true
            ELSE p.content_kind IS NULL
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
$$;

-- Backward-compatible named-parameter wrapper for `postsService.js` (`p_kind, p_country, p_language, p_limit, p_offset`)
CREATE OR REPLACE FUNCTION public.get_ranked_feed_posts(
  p_kind text,
  p_country text,
  p_language text,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.get_ranked_feed_posts(
    p_feed_kind => p_kind,
    p_limit => p_limit,
    p_offset => p_offset,
    p_seed => NULL,
    p_content_kind => CASE WHEN lower(coalesce(p_kind, '')) = 'video' THEN 'all' ELSE 'standard' END
  );
$$;

REVOKE ALL ON FUNCTION public.get_ranked_feed_posts(text, integer, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ranked_feed_posts(text, integer, integer, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_ranked_feed_posts(text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ranked_feed_posts(text, text, text, integer, integer) TO anon, authenticated;

-- 5.6 `public.record_feed_impressions(p_post_ids bigint[]) RETURNS integer`
CREATE OR REPLACE FUNCTION public.record_feed_impressions(p_post_ids bigint[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pid bigint;
  v_owner uuid;
  v_prev_seen timestamptz;
  v_recorded integer := 0;
BEGIN
  IF v_uid IS NULL OR p_post_ids IS NULL OR cardinality(p_post_ids) = 0 THEN
    RETURN 0;
  END IF;

  FOR v_pid IN
    SELECT DISTINCT x
    FROM unnest(p_post_ids[1:least(cardinality(p_post_ids), 100)]) AS x
    WHERE x IS NOT NULL
  LOOP
    SELECT p.user_id
      INTO v_owner
      FROM public.posts p
     WHERE p.id = v_pid
       AND p.is_active = true;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT pv.last_viewed_at
      INTO v_prev_seen
      FROM public.post_views pv
     WHERE pv.post_id = v_pid
       AND pv.user_id = v_uid;

    INSERT INTO public.post_views (
      post_id,
      user_id,
      view_count,
      last_viewed_at,
      watch_ms,
      duration_ms,
      completion_ratio,
      completed
    )
    VALUES (
      v_pid,
      v_uid,
      1,
      now(),
      0,
      0,
      0,
      false
    )
    ON CONFLICT (post_id, user_id) DO UPDATE
    SET
      last_viewed_at = now(),
      view_count = public.post_views.view_count
        + CASE WHEN public.post_views.last_viewed_at <= now() - interval '20 minutes' THEN 1 ELSE 0 END;

    IF v_owner IS DISTINCT FROM v_uid
       AND (v_prev_seen IS NULL OR v_prev_seen <= now() - interval '6 hours') THEN
      UPDATE public.posts
         SET view_count = coalesce(view_count, 0) + 1
       WHERE id = v_pid;
    END IF;

    v_recorded := v_recorded + 1;
  END LOOP;

  RETURN v_recorded;
END;
$$;

REVOKE ALL ON FUNCTION public.record_feed_impressions(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_feed_impressions(bigint[]) TO anon, authenticated;

-- 5.7 `public.get_active_home_stories(p_limit integer DEFAULT 30) RETURNS jsonb`
CREATE OR REPLACE FUNCTION public.get_active_home_stories(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
  v_result jsonb;
BEGIN
  SELECT coalesce(
    jsonb_agg(
      famo_private.p4_post_card(s.id, v_uid, NULL)
      || jsonb_build_object(
        'expires_at', s.eff_expires_at,
        'expiresAt', s.eff_expires_at,
        'url', s.media_url,
        'thumbnail', coalesce(s.thumbnail_url, s.avatar_url),
        'name', s.author_name,
        'avatar', s.avatar_url
      )
      ORDER BY s.rn
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM (
    SELECT
      p.id,
      p.media_url,
      p.thumbnail_url,
      coalesce(p.expires_at, p.created_at + interval '24 hours') AS eff_expires_at,
      coalesce(nullif(btrim(a.name), ''), 'Famo Creator') AS author_name,
      a.avatar_url,
      row_number() OVER (
        ORDER BY
          (v_uid IS NOT NULL AND p.user_id = v_uid) DESC,
          (v_uid IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.user_follows f WHERE f.follower_id = v_uid AND f.following_id = p.user_id
          )) DESC,
          p.created_at DESC,
          p.id DESC
      ) AS rn
    FROM public.posts p
    JOIN public.profiles a ON a.id = p.user_id
    WHERE p.is_active = true
      AND p.moderation_status = 'approved'
      AND p.content_kind = 'story'
      AND coalesce(p.expires_at, p.created_at + interval '24 hours') > now()
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
  ) s
  WHERE s.rn <= v_limit;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_home_stories(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_home_stories(integer) TO anon, authenticated;

-- 5.8 `public.get_profile_content_posts` (`standard`, `moment`, `story` + `p_media_type` for owner & visitors)
CREATE OR REPLACE FUNCTION public.get_profile_content_posts(
  p_profile_id uuid,
  p_content_kind text DEFAULT 'standard',
  p_media_type text DEFAULT NULL,
  p_limit integer DEFAULT 18,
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
  v_ck text := lower(coalesce(nullif(btrim(coalesce(p_content_kind, '')), ''), 'standard'));
  v_mtype text := lower(nullif(btrim(coalesce(p_media_type, '')), ''));
  v_limit int := greatest(1, least(coalesce(p_limit, 18), 60));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 5000));
  v_result jsonb;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  IF v_mtype = 'image' THEN
    v_mtype := 'photo';
  ELSIF v_mtype = 'all' THEN
    v_mtype := NULL;
  END IF;

  -- Block check when viewer is not the profile owner
  IF v_uid IS NOT NULL AND v_uid <> p_profile_id THEN
    IF EXISTS (
      SELECT 1
      FROM public.blocks b
      WHERE (b.blocker = v_uid AND b.blocked = p_profile_id)
         OR (b.blocker = p_profile_id AND b.blocked = v_uid)
    ) THEN
      RETURN '[]'::jsonb;
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(r.id, v_uid, NULL) ORDER BY r.rn), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      p.id,
      row_number() OVER (
        ORDER BY
          CASE WHEN v_ck IN ('standard', 'post', 'posts') THEN coalesce(p.is_pinned, false) ELSE false END DESC,
          p.created_at DESC,
          p.id DESC
      ) AS rn
    FROM public.posts p
    WHERE p.user_id = p_profile_id
      AND p.is_active = true
      AND CASE
            WHEN v_ck IN ('standard', 'post', 'posts') THEN p.content_kind IS NULL
            WHEN v_ck IN ('moment', 'moments') THEN p.content_kind = 'moment'
            WHEN v_ck IN ('story', 'stories') THEN p.content_kind = 'story'
            WHEN v_ck = 'all' THEN true
            ELSE p.content_kind IS NULL
          END
      AND (v_mtype IS NULL OR p.type = v_mtype)
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
  ) r
  WHERE r.rn > v_offset
    AND r.rn <= v_offset + v_limit;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_profile_content_posts(uuid, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_content_posts(uuid, text, text, integer, integer) TO anon, authenticated;

-- Ensure postgres ownership on SECURITY DEFINER functions and reload PostgREST schema cache
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'famo_private.sync_room_song_track_id()',
    'famo_private.is_audio_staff()',
    'famo_private.is_track_saved_by_viewer(uuid)',
    'famo_private.track_active_in_viewer_room(uuid,text)',
    'famo_private.room_song_track_allowed(uuid,text)',
    'famo_private.p4_track_postable(uuid,boolean)',
    'famo_private.p4_post_card(bigint,uuid,numeric)',
    'public.get_audio_library(text,text,text,text,integer,integer)',
    'public.list_platform_audio_tracks(text,text,text,boolean)',
    'public.list_post_audio_tracks(text,text,boolean)',
    'public.register_user_audio_track(text,text,text,text,text,integer,text,text,text)',
    'public.toggle_save_audio_track(uuid)',
    'public.publish_audio_track_to_global(uuid,text,text)',
    'public.delete_my_audio_track(uuid)',
    'public.create_post(text,text,text,text,text,numeric,uuid,numeric,text[],text,text,text,jsonb,numeric,numeric,text,boolean,text,timestamptz)',
    'public.update_my_moment_creative_meta(bigint,uuid,text,jsonb,numeric,numeric,numeric)',
    'public.get_ranked_feed_posts(text,integer,integer,text,text)',
    'public.get_ranked_feed_posts(text,text,text,integer,integer)',
    'public.record_feed_impressions(bigint[])',
    'public.get_active_home_stories(integer)',
    'public.get_profile_content_posts(uuid,text,text,integer,integer)'
  ] LOOP
    BEGIN
      EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', fn);
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;

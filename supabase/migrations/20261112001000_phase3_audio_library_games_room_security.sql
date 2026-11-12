-- ============================================================================
-- Migration: 20261112001000_phase3_audio_library_games_room_security.sql
-- Project:   wymywyrdahtahkfxxkkt (Shared by Singles App & Famo Live)
-- Target:    PostgreSQL 17.6
--
-- PURPOSE (Phase 3 Copyright-Safe Audio Library, Secure Room PINs & Game/PK Hardening):
--   1. Copyright-Safe Platform Audio & Sound Effects Library:
--        - Create `public.platform_audio_tracks` with strict RLS (`SELECT` only
--          where `is_active = true AND is_muted_dmca = false`; direct client
--          `INSERT`/`UPDATE`/`DELETE` revoked) and seed 10 curated built-in
--          platform-original / royalty-free tracks & SFX (`synth://*` +
--          `/sounds/0403..0405.mp3`) for Voice Rooms & Phase 4 Video Studio.
--        - Create `public.audio_copyright_reports` with RLS (`authenticated`
--          can submit & view own reports).
--        - Create `SECURITY DEFINER` RPCs `public.list_platform_audio_tracks`
--          and `public.submit_audio_copyright_report`.
--        - Harden `public.room_songs` & `room-songs` storage bucket so clients
--          cannot upload or reference unlicensed pirated external MP3 URLs.
--   2. Secure Room PIN Verification & Hashed PIN Management:
--        - Migrate any legacy plaintext `live_rooms.lock_pin` values into
--          SHA-256 hex `live_rooms.pin_hash` and clear `lock_pin = NULL`.
--        - Deploy `public.verify_live_room_pin(p_room_id, p_pin)` (`RETURNS boolean`)
--          with brute-force exponential backoff and zero hash/PIN leakage, plus
--          `public.set_room_pin_secure(p_room_id, p_pin, p_is_locked)` (`RETURNS jsonb`).
--        - Align `public.join_live_room`, `public.set_room_lock_secure`,
--          `public.expire_room_lock`, and `live_rooms` lock/PIN triggers with
--          hashed `pin_hash` so zero plaintext PINs are ever stored or exposed.
--   3. Ludo / Room Games & PK Battle Anti-Spoofing Hardening:
--        - Drop permissive direct-write RLS policies and revoke direct write
--          grants on `room_ludo_*`, `room_spin_*`, `room_race_*`, and
--          `live_room_pk_*`, backed by `famo_private.guard_game_payout_spoofing`.
--        - Restrict Ludo resigned-teammate auto-play in `famo_private.board_game_action`
--          to the active teammate (or room manager) so opponents cannot sabotage.
--        - Lock down legacy `roll_ludo_dice`, `save_ludo_move`, and
--          `increment_live_room_pk_score`, and make `finish_live_room_pk_session`
--          fully idempotent and clock-skew safe.
-- ============================================================================

BEGIN;

-- ============================================================================
-- PART A. COPYRIGHT-SAFE PLATFORM AUDIO & SOUND EFFECTS LIBRARY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_audio_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  title_ar text,
  artist_name text NOT NULL DEFAULT 'Famo Studio',
  category text NOT NULL DEFAULT 'ambient'
    CHECK (category IN ('ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx')),
  track_kind text NOT NULL DEFAULT 'music'
    CHECK (track_kind IN ('music', 'sfx')),
  audio_url text NOT NULL,
  cover_url text,
  duration_sec integer NOT NULL DEFAULT 30
    CHECK (duration_sec > 0),
  license_type text NOT NULL DEFAULT 'royalty_free'
    CHECK (license_type IN ('platform_original', 'cc0', 'cc_by', 'royalty_free', 'commercial_licensed')),
  copyright_holder text NOT NULL DEFAULT 'Famo Media',
  attribution_text text,
  license_reference_url text,
  allowed_in_rooms boolean NOT NULL DEFAULT true,
  allowed_in_posts boolean NOT NULL DEFAULT true,
  allowed_for_commercial boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  is_muted_dmca boolean NOT NULL DEFAULT false,
  play_count bigint NOT NULL DEFAULT 0
    CHECK (play_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_audio_tracks_audio_url_key UNIQUE (audio_url)
);

CREATE INDEX IF NOT EXISTS idx_platform_audio_tracks_active_lookup
  ON public.platform_audio_tracks (is_active, is_muted_dmca, category, track_kind, created_at DESC);

ALTER TABLE public.platform_audio_tracks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.platform_audio_tracks FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.platform_audio_tracks FROM anon;
    GRANT SELECT ON TABLE public.platform_audio_tracks TO anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.platform_audio_tracks FROM authenticated;
    GRANT SELECT ON TABLE public.platform_audio_tracks TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON TABLE public.platform_audio_tracks TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.platform_audio_tracks TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    GRANT ALL ON TABLE public.platform_audio_tracks TO supabase_admin;
  END IF;
END
$$;

DROP POLICY IF EXISTS "Public read active licensed platform audio tracks" ON public.platform_audio_tracks;
CREATE POLICY "Public read active licensed platform audio tracks"
  ON public.platform_audio_tracks
  FOR SELECT
  TO anon, authenticated
  USING ((is_active = true) AND (is_muted_dmca = false));

-- Seed 10 curated built-in royalty-free & platform-original tracks + SFX
INSERT INTO public.platform_audio_tracks (
  title,
  title_ar,
  artist_name,
  category,
  track_kind,
  audio_url,
  cover_url,
  duration_sec,
  license_type,
  copyright_holder,
  attribution_text,
  license_reference_url,
  allowed_in_rooms,
  allowed_in_posts,
  allowed_for_commercial,
  is_active,
  is_muted_dmca
)
VALUES
  (
    'Chill Oasis',
    'واحة الهدوء',
    'Famo Studio',
    'chill',
    'music',
    'synth://chill-oasis',
    NULL,
    120,
    'platform_original',
    'Famo Media',
    'Original procedural audio composed by Famo Studio for platform rooms and posts.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Oriental Oud Nights',
    'ليالي العود الشرقية',
    'Famo Oriental Ensemble',
    'arabic',
    'music',
    'synth://oriental-nights',
    NULL,
    120,
    'platform_original',
    'Famo Media',
    'Original Arabic maqam procedural loop owned by Famo Media.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Upbeat Lounge Groove',
    'إيقاع السهرة المبهج',
    'Famo Studio',
    'upbeat',
    'music',
    'synth://upbeat-party',
    NULL,
    90,
    'platform_original',
    'Famo Media',
    'Original upbeat social room loop produced by Famo Studio.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Arena Gaming Pulse',
    'نبض الحماس والألعاب',
    'Famo Arcade Lab',
    'gaming',
    'music',
    'synth://gaming-pulse',
    NULL,
    90,
    'platform_original',
    'Famo Media',
    'Original competition & multiplayer game soundtrack by Famo Media.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Midnight Aurora',
    'شفق منتصف الليل',
    'Famo Ambient Collective',
    'ambient',
    'music',
    'synth://ambient-aurora',
    NULL,
    150,
    'royalty_free',
    'Famo Media',
    'Royalty-free ambient soundscape cleared for rooms, reels, and commercial creator posts.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Desert Breeze Maqam',
    'نسيم الصحراء الشرقي',
    'Famo Oriental Ensemble',
    'arabic',
    'music',
    'synth://desert-breeze',
    NULL,
    110,
    'royalty_free',
    'Famo Media',
    'Royalty-free warm acoustic Arabic lounge backing track by Famo Media.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Starlight Lo-Fi Beats',
    'إيقاع النجوم الهادئ',
    'Famo Studio',
    'chill',
    'music',
    'synth://lofi-starlight',
    NULL,
    120,
    'cc0',
    'Famo Media (CC0 Dedication)',
    'CC0 public-domain dedication synthesized lo-fi loop by Famo Studio.',
    'https://creativecommons.org/publicdomain/zero/1.0/',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Celebration Chime',
    'نغمة الاحتفال',
    'Famo Sound Lab',
    'sfx',
    'sfx',
    '/sounds/0403.mp3',
    NULL,
    8,
    'platform_original',
    'Famo Media',
    'Built-in Famo Sound Lab room & broadcast sound effect.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Victory Spotlight',
    'تأثير الفوز والتألق',
    'Famo Sound Lab',
    'sfx',
    'sfx',
    '/sounds/0404.mp3',
    NULL,
    8,
    'platform_original',
    'Famo Media',
    'Built-in Famo Sound Lab PK & game victory sound effect.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  ),
  (
    'Stage Applause & Cheer',
    'تصفيق وتحية الجمهور',
    'Famo Sound Lab',
    'sfx',
    'sfx',
    '/sounds/0405.mp3',
    NULL,
    8,
    'platform_original',
    'Famo Media',
    'Built-in Famo Sound Lab live stage applause sound effect.',
    '/terms',
    true,
    true,
    true,
    true,
    false
  )
ON CONFLICT (audio_url) DO UPDATE
SET
  title = EXCLUDED.title,
  title_ar = EXCLUDED.title_ar,
  artist_name = EXCLUDED.artist_name,
  category = EXCLUDED.category,
  track_kind = EXCLUDED.track_kind,
  duration_sec = EXCLUDED.duration_sec,
  license_type = EXCLUDED.license_type,
  copyright_holder = EXCLUDED.copyright_holder,
  attribution_text = EXCLUDED.attribution_text,
  license_reference_url = EXCLUDED.license_reference_url,
  allowed_in_rooms = EXCLUDED.allowed_in_rooms,
  allowed_in_posts = EXCLUDED.allowed_in_posts,
  allowed_for_commercial = EXCLUDED.allowed_for_commercial;


-- Create `public.audio_copyright_reports`
CREATE TABLE IF NOT EXISTS public.audio_copyright_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  track_id uuid REFERENCES public.platform_audio_tracks(id) ON DELETE SET NULL,
  room_id uuid,
  post_id uuid,
  rights_holder_name text NOT NULL,
  claim_details text NOT NULL,
  evidence_url text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewing', 'muted', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audio_copyright_reports_reporter
  ON public.audio_copyright_reports (reporter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audio_copyright_reports_status
  ON public.audio_copyright_reports (status, created_at DESC);

ALTER TABLE public.audio_copyright_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audio_copyright_reports FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.audio_copyright_reports FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.audio_copyright_reports FROM authenticated;
    GRANT SELECT, INSERT ON TABLE public.audio_copyright_reports TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON TABLE public.audio_copyright_reports TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.audio_copyright_reports TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    GRANT ALL ON TABLE public.audio_copyright_reports TO supabase_admin;
  END IF;
END
$$;

DROP POLICY IF EXISTS "Users can insert own audio copyright reports" ON public.audio_copyright_reports;
CREATE POLICY "Users can insert own audio copyright reports"
  ON public.audio_copyright_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.uid() IS NOT NULL)
    AND (reporter_id = auth.uid())
    AND (char_length(btrim(rights_holder_name)) BETWEEN 1 AND 300)
    AND (char_length(btrim(claim_details)) BETWEEN 1 AND 4000)
  );

DROP POLICY IF EXISTS "Users can view own audio copyright reports" ON public.audio_copyright_reports;
CREATE POLICY "Users can view own audio copyright reports"
  ON public.audio_copyright_reports
  FOR SELECT
  TO authenticated
  USING (
    (reporter_id = auth.uid())
    OR famo_private.can_manage_rooms()
  );


-- RPC: `public.list_platform_audio_tracks`
CREATE OR REPLACE FUNCTION public.list_platform_audio_tracks(
  p_scope text DEFAULT 'rooms',
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_commercial_only boolean DEFAULT false
)
RETURNS SETOF public.platform_audio_tracks
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.*
  FROM public.platform_audio_tracks t
  WHERE t.is_active = true
    AND t.is_muted_dmca = false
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
      OR t.category = lower(btrim(p_category))
    )
    AND (
      nullif(btrim(coalesce(p_search, '')), '') IS NULL
      OR t.title ILIKE '%' || btrim(p_search) || '%'
      OR coalesce(t.title_ar, '') ILIKE '%' || btrim(p_search) || '%'
      OR t.artist_name ILIKE '%' || btrim(p_search) || '%'
      OR t.category ILIKE '%' || btrim(p_search) || '%'
    )
    AND (
      NOT coalesce(p_commercial_only, false)
      OR t.allowed_for_commercial = true
    )
  ORDER BY
    CASE WHEN t.track_kind = 'music' THEN 0 ELSE 1 END,
    t.play_count DESC,
    t.created_at ASC,
    t.title ASC;
$$;


-- RPC: `public.submit_audio_copyright_report`
CREATE OR REPLACE FUNCTION public.submit_audio_copyright_report(
  p_rights_holder text,
  p_details text,
  p_track_id uuid DEFAULT NULL,
  p_room_id uuid DEFAULT NULL,
  p_post_id uuid DEFAULT NULL,
  p_evidence_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rights_holder text := left(btrim(coalesce(p_rights_holder, '')), 300);
  v_details text := left(btrim(coalesce(p_details, '')), 4000);
  v_evidence_url text := nullif(left(btrim(coalesce(p_evidence_url, '')), 1000), '');
  v_track_id uuid := NULL;
  v_report_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF v_rights_holder = '' THEN
    RAISE EXCEPTION 'rights_holder_required' USING ERRCODE = '22023';
  END IF;

  IF v_details = '' THEN
    RAISE EXCEPTION 'claim_details_required' USING ERRCODE = '22023';
  END IF;

  IF v_evidence_url IS NOT NULL AND v_evidence_url !~* '^https?://' THEN
    RAISE EXCEPTION 'invalid_evidence_url' USING ERRCODE = '22023';
  END IF;

  IF p_track_id IS NOT NULL THEN
    SELECT pat.id
      INTO v_track_id
      FROM public.platform_audio_tracks pat
     WHERE pat.id = p_track_id;
  END IF;

  INSERT INTO public.audio_copyright_reports (
    reporter_id,
    track_id,
    room_id,
    post_id,
    rights_holder_name,
    claim_details,
    evidence_url,
    status
  )
  VALUES (
    v_uid,
    v_track_id,
    p_room_id,
    p_post_id,
    v_rights_holder,
    v_details,
    v_evidence_url,
    'pending'
  )
  RETURNING id INTO v_report_id;

  RETURN jsonb_build_object(
    'success', true,
    'report_id', v_report_id,
    'status', 'pending'
  );
END;
$$;


-- Harden `public.room_songs` & `room-songs` storage so unlicensed user MP3s cannot be added or served
ALTER TABLE public.room_songs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.room_songs FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.room_songs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.room_songs FROM authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.room_songs TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON TABLE public.room_songs TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.room_songs TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    GRANT ALL ON TABLE public.room_songs TO supabase_admin;
  END IF;
END
$$;

DROP POLICY IF EXISTS "Allow delete room songs" ON public.room_songs;
DROP POLICY IF EXISTS "Anyone can view songs" ON public.room_songs;
DROP POLICY IF EXISTS "Owner can delete songs" ON public.room_songs;
DROP POLICY IF EXISTS "Owner can insert songs" ON public.room_songs;
DROP POLICY IF EXISTS "Owner can update songs" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_select_licensed" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_insert_licensed_mod" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_update_licensed_mod" ON public.room_songs;
DROP POLICY IF EXISTS "room_songs_delete_mod_or_uploader" ON public.room_songs;

CREATE POLICY "room_songs_select_licensed"
  ON public.room_songs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.platform_audio_tracks pat
      WHERE pat.audio_url = room_songs.file_url
        AND pat.is_active = true
        AND pat.is_muted_dmca = false
        AND pat.allowed_in_rooms = true
    )
    OR room_songs.file_url LIKE 'synth://%'
    OR room_songs.file_url LIKE '/sounds/%'
  );

CREATE POLICY "room_songs_insert_licensed_mod"
  ON public.room_songs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.uid() IS NOT NULL)
    AND (uploaded_by = auth.uid())
    AND (room_id IS NOT NULL)
    AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false)
    AND EXISTS (
      SELECT 1
      FROM public.platform_audio_tracks pat
      WHERE pat.audio_url = room_songs.file_url
        AND pat.is_active = true
        AND pat.is_muted_dmca = false
        AND pat.allowed_in_rooms = true
    )
  );

CREATE POLICY "room_songs_update_licensed_mod"
  ON public.room_songs
  FOR UPDATE
  TO authenticated
  USING (
    (auth.uid() IS NOT NULL)
    AND (room_id IS NOT NULL)
    AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false)
  )
  WITH CHECK (
    (auth.uid() IS NOT NULL)
    AND (room_id IS NOT NULL)
    AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false)
    AND EXISTS (
      SELECT 1
      FROM public.platform_audio_tracks pat
      WHERE pat.audio_url = room_songs.file_url
        AND pat.is_active = true
        AND pat.is_muted_dmca = false
        AND pat.allowed_in_rooms = true
    )
  );

CREATE POLICY "room_songs_delete_mod_or_uploader"
  ON public.room_songs
  FOR DELETE
  TO authenticated
  USING (
    (auth.uid() IS NOT NULL)
    AND (
      uploaded_by = auth.uid()
      OR (room_id IS NOT NULL AND coalesce(public.can_manage_live_room(room_id, auth.uid()), false))
    )
  );

-- Block direct client pirated MP3 uploads into `room-songs` storage bucket
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can upload songs" ON storage.objects';
  END IF;
END
$$;


-- ============================================================================
-- PART B. SECURE ROOM PIN VERIFICATION & SERVER-SIDE HASHED PIN MANAGEMENT
-- ============================================================================

-- 1. Upgrade `public.hash_room_pin` to use core `pg_catalog.sha256` (`SET search_path = ''`)
--    Matches `CreateRoomModal.jsx` `sha256Hex(pin.trim())` 100% (`[0-9a-f]{64}`).
CREATE OR REPLACE FUNCTION public.hash_room_pin(p_pin text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(pg_catalog.btrim(coalesce(p_pin, '')), 'UTF8')
    ),
    'hex'
  );
$$;

-- 2. Backfill `pin_hash` for any legacy room rows that still hold plaintext `lock_pin`,
--    then scrub `lock_pin = NULL` so zero plaintext PINs remain in `public.live_rooms`.
UPDATE public.live_rooms
   SET pin_hash = CASE
                    WHEN pin_hash IS NOT NULL AND btrim(pin_hash) <> '' THEN lower(btrim(pin_hash))
                    WHEN lock_pin IS NOT NULL AND btrim(lock_pin) <> '' THEN public.hash_room_pin(lock_pin)
                    ELSE NULL
                  END,
       lock_pin = NULL
 WHERE lock_pin IS NOT NULL
    OR (pin_hash IS NOT NULL AND pin_hash <> lower(btrim(pin_hash)));

-- 3. Ensure `live_rooms` column privileges never expose `pin_hash` or `lock_pin` to clients
--    and revoke `anon` write access on `live_rooms`.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER ON TABLE public.live_rooms FROM anon;
    REVOKE ALL (pin_hash, lock_pin) ON TABLE public.live_rooms FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE SELECT (pin_hash, lock_pin) ON TABLE public.live_rooms FROM authenticated;
    REVOKE INSERT (lock_pin), UPDATE (lock_pin) ON TABLE public.live_rooms FROM authenticated;
  END IF;
END
$$;

-- 4. Update `famo_private.rotate_voice_pin_budget` & `a14_pin_generation` trigger
--    so updating `pin_hash` rotates the brute-force PIN attempt generation too.
CREATE OR REPLACE FUNCTION famo_private.rotate_voice_pin_budget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF ROW(NEW.is_locked, NEW.lock_pin, NEW.pin_hash, NEW.lock_expires_at)
     IS DISTINCT FROM ROW(OLD.is_locked, OLD.lock_pin, OLD.pin_hash, OLD.lock_expires_at) THEN
    INSERT INTO famo_private.voice_pin_generation (room_id)
    VALUES (NEW.id)
    ON CONFLICT (room_id) DO UPDATE SET generation = gen_random_uuid();

    DELETE FROM famo_private.voice_pin_attempt WHERE room_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS a14_pin_generation ON public.live_rooms;
CREATE TRIGGER a14_pin_generation
  AFTER UPDATE OF is_locked, lock_pin, pin_hash, lock_expires_at
  ON public.live_rooms
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.rotate_voice_pin_budget();

-- 5. Update `famo_private.guard_room_lock_purchase` so `CreateRoomModal` can create a room
--    with a valid SHA-256 `pin_hash` (`lock_pin IS NULL`, `lock_expires_at IS NULL`) when
--    `owner_user_id = auth.uid()`, while blocking plaintext `lock_pin` on `INSERT` and
--    requiring server RPCs (`set_room_pin_secure` / `set_room_lock_secure`) for all `UPDATE`s.
CREATE OR REPLACE FUNCTION famo_private.guard_room_lock_purchase()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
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

-- 6. RPC: `public.set_room_pin_secure(p_room_id, p_pin, p_is_locked)`
--    Allows room owner, active room moderator, or room-management staff to set or clear
--    `pin_hash` + `is_locked` cleanly on the server without ever storing plaintext `lock_pin`.
CREATE OR REPLACE FUNCTION public.set_room_pin_secure(
  p_room_id uuid,
  p_pin text DEFAULT NULL,
  p_is_locked boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_lock boolean := coalesce(p_is_locked, false);
  v_hash text := NULL;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_room.owner_user_id IS DISTINCT FROM v_actor
     AND NOT coalesce(public.can_manage_live_room(p_room_id, v_actor), false)
     AND NOT coalesce(famo_private.can_manage_rooms(), false) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  IF v_lock THEN
    IF v_clean_pin = '' THEN
      IF v_room.pin_hash IS NOT NULL AND pg_catalog.btrim(v_room.pin_hash) <> '' THEN
        v_hash := lower(pg_catalog.btrim(v_room.pin_hash));
      ELSE
        RAISE EXCEPTION 'invalid_lock_pin' USING ERRCODE = '22023';
      END IF;
    ELSIF v_clean_pin ~ '^[0-9a-fA-F]{64}$' THEN
      v_hash := lower(v_clean_pin);
    ELSE
      IF pg_catalog.char_length(v_clean_pin) < 3 OR pg_catalog.char_length(v_clean_pin) > 32 THEN
        RAISE EXCEPTION 'invalid_lock_pin' USING ERRCODE = '22023';
      END IF;
      v_hash := public.hash_room_pin(v_clean_pin);
    END IF;

    UPDATE public.live_rooms
       SET is_locked = true,
           pin_hash = v_hash,
           lock_pin = NULL,
           updated_at = now()
     WHERE id = p_room_id;
  ELSE
    UPDATE public.live_rooms
       SET is_locked = false,
           pin_hash = NULL,
           lock_pin = NULL,
           lock_expires_at = NULL,
           updated_at = now()
     WHERE id = p_room_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'room_id', p_room_id,
    'is_locked', v_lock,
    'has_pin', v_lock,
    'lock_expires_at', CASE WHEN v_lock THEN v_room.lock_expires_at ELSE NULL END
  );
END;
$$;

-- 7. RPC: `public.verify_live_room_pin(p_room_id, p_pin)`
--    Checks `live_rooms.pin_hash` on the server with exponential brute-force backoff
--    (`famo_private.voice_pin_attempt`) without ever exposing `pin_hash` or `lock_pin`.
CREATE OR REPLACE FUNCTION public.verify_live_room_pin(
  p_room_id uuid,
  p_pin text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_input_hash text;
  v_budget famo_private.voice_pin_attempt%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_generation uuid;
  v_failures integer;
  v_matched boolean := false;
BEGIN
  IF v_actor IS NULL OR p_room_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id;

  IF NOT FOUND OR v_room.is_active IS DISTINCT FROM true THEN
    RETURN false;
  END IF;

  -- Unlocked rooms (or rooms whose timed lock has expired) pass immediately
  IF NOT coalesce(v_room.is_locked, false)
     OR (v_room.lock_expires_at IS NOT NULL AND v_room.lock_expires_at <= v_now) THEN
    RETURN true;
  END IF;

  -- Room owner, active room moderator, and room-management staff bypass PIN prompt
  IF v_room.owner_user_id = v_actor
     OR coalesce(public.can_manage_live_room(p_room_id, v_actor), false)
     OR coalesce(famo_private.can_manage_rooms(), false) THEN
    RETURN true;
  END IF;

  -- If room is marked locked without any stored hash/PIN, fail closed for non-managers
  IF (v_room.pin_hash IS NULL OR pg_catalog.btrim(v_room.pin_hash) = '')
     AND (v_room.lock_pin IS NULL OR pg_catalog.btrim(v_room.lock_pin) = '') THEN
    RETURN false;
  END IF;

  IF v_clean_pin = '' THEN
    RETURN false;
  END IF;

  -- Enforce shared exponential backoff budget with `join_live_room`
  INSERT INTO famo_private.voice_pin_generation (room_id)
  VALUES (p_room_id)
  ON CONFLICT DO NOTHING;

  SELECT generation
    INTO v_generation
    FROM famo_private.voice_pin_generation
   WHERE room_id = p_room_id;

  SELECT *
    INTO v_budget
    FROM famo_private.voice_pin_attempt
   WHERE room_id = p_room_id
     AND actor_id = v_actor
   FOR UPDATE;

  IF FOUND
     AND v_budget.generation = v_generation
     AND v_budget.window_started_at > v_now - interval '30 minutes'
     AND v_budget.retry_at > v_now THEN
    RETURN false;
  END IF;

  v_input_hash := public.hash_room_pin(v_clean_pin);

  v_matched := (
    (v_room.pin_hash IS NOT NULL AND lower(pg_catalog.btrim(v_room.pin_hash)) = v_input_hash)
    OR (v_room.pin_hash IS NULL AND v_room.lock_pin IS NOT NULL AND v_room.lock_pin = v_clean_pin)
  );

  IF NOT v_matched THEN
    v_failures := CASE
      WHEN v_budget.generation = v_generation AND v_budget.window_started_at > v_now - interval '30 minutes'
        THEN least(v_budget.failures + 1, 32)
      ELSE 1
    END;

    INSERT INTO famo_private.voice_pin_attempt (
      room_id,
      actor_id,
      generation,
      failures,
      window_started_at,
      retry_at
    )
    VALUES (
      p_room_id,
      v_actor,
      v_generation,
      v_failures,
      CASE WHEN v_failures = 1 THEN v_now ELSE v_budget.window_started_at END,
      v_now + make_interval(secs => least(900, power(2, least(v_failures, 10))::integer))
    )
    ON CONFLICT (room_id, actor_id) DO UPDATE
      SET generation = EXCLUDED.generation,
          failures = EXCLUDED.failures,
          window_started_at = EXCLUDED.window_started_at,
          retry_at = EXCLUDED.retry_at;

    RETURN false;
  END IF;

  DELETE FROM famo_private.voice_pin_attempt
   WHERE room_id = p_room_id
     AND actor_id = v_actor;

  RETURN true;
END;
$$;

-- 8. Align `public.set_room_lock_secure`, `public.expire_room_lock`, and `public.join_live_room`
--    so paid locks write `pin_hash` (never plaintext `lock_pin`) and `join_live_room` verifies
--    `pin_hash` whether `lock_expires_at` is NULL (permanent PIN) or in the future (timed PIN).
CREATE OR REPLACE FUNCTION public.set_room_lock_secure(
  p_room_id uuid,
  p_locked boolean,
  p_duration_hours integer,
  p_pin text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_old famo_private.room_lock_requests%ROWTYPE;
  v_cost integer := 0;
  v_coins integer;
  v_expiry timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL OR p_locked IS NULL OR p_duration_hours IS NULL THEN
    RAISE EXCEPTION 'invalid_lock_request';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_actor FOR UPDATE;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR NOT coalesce(public.can_manage_live_room(p_room_id, v_actor), false) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old
    FROM famo_private.room_lock_requests
   WHERE actor_id = v_actor AND request_id = p_request_id;

  IF FOUND THEN
    IF v_old.room_id IS DISTINCT FROM p_room_id
       OR v_old.locked IS DISTINCT FROM p_locked
       OR v_old.duration_hours IS DISTINCT FROM p_duration_hours
       OR v_old.pin_digest IS DISTINCT FROM pg_catalog.md5(p_pin) THEN
      RAISE EXCEPTION 'request_conflict';
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'coins_spent', v_old.coins_spent,
      'is_locked', v_room.is_locked,
      'lock_expires_at', v_room.lock_expires_at
    );
  END IF;

  v_expiry := v_room.lock_expires_at;

  IF p_locked THEN
    IF p_pin IS NULL OR p_pin !~ '^[0-9]{4}$' THEN
      RAISE EXCEPTION 'invalid_lock_pin';
    END IF;

    CASE p_duration_hours
      WHEN 0 THEN
        IF v_expiry IS NULL OR v_expiry <= clock_timestamp() THEN
          RAISE EXCEPTION 'active_lock_plan_required';
        END IF;
      WHEN 24 THEN v_cost := 500;
      WHEN 168 THEN v_cost := 3000;
      WHEN 720 THEN v_cost := 10000;
      ELSE RAISE EXCEPTION 'invalid_lock_plan';
    END CASE;

    IF v_cost > 0 THEN
      SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_actor FOR UPDATE;
      IF NOT FOUND OR coalesce(v_coins, 0) < v_cost THEN
        RAISE EXCEPTION 'insufficient_coins';
      END IF;
      UPDATE public.wallets SET coins = coins - v_cost, updated_at = now() WHERE user_id = v_actor;
      v_expiry := clock_timestamp() + make_interval(hours => p_duration_hours);
    END IF;
  ELSE
    IF p_duration_hours <> 0 OR p_pin IS NOT NULL THEN
      RAISE EXCEPTION 'invalid_unlock_request';
    END IF;
  END IF;

  UPDATE public.live_rooms
     SET is_locked = p_locked,
         lock_expires_at = v_expiry,
         pin_hash = CASE WHEN p_locked THEN public.hash_room_pin(p_pin) ELSE pin_hash END,
         lock_pin = NULL
   WHERE id = p_room_id;

  INSERT INTO famo_private.room_lock_requests (
    actor_id, request_id, room_id, locked, duration_hours, pin_digest, coins_spent
  )
  VALUES (
    v_actor, p_request_id, p_room_id, p_locked, p_duration_hours, pg_catalog.md5(p_pin), v_cost
  );

  IF v_cost > 0 THEN
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_actor,
      'room_lock_purchase',
      -v_cost,
      'Room lock package',
      jsonb_build_object('room_id', p_room_id, 'request_id', p_request_id, 'duration_hours', p_duration_hours)
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'coins_spent', v_cost,
    'is_locked', p_locked,
    'lock_expires_at', v_expiry
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_room_lock(p_room_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.live_rooms
     SET is_locked = false,
         pin_hash = NULL,
         lock_pin = NULL,
         lock_expires_at = NULL
   WHERE id = p_room_id
     AND lock_expires_at IS NOT NULL
     AND lock_expires_at <= clock_timestamp();

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_live_room(
  p_room_id uuid,
  p_pin text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.live_rooms%ROWTYPE;
  v_user_id uuid;
  v_ban_record public.live_room_bans%ROWTYPE;
  v_budget famo_private.voice_pin_attempt%ROWTYPE;
  v_now timestamptz;
  v_generation uuid;
  v_failures integer;
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_pin_matches boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT famo_private.room_can_enter(p_room_id) THEN
    RETURN json_build_object('success', false, 'error', 'Room is unavailable');
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Room not found');
  END IF;

  DELETE FROM famo_private.voice_pin_attempt a
  USING (
    SELECT room_id, actor_id
      FROM famo_private.voice_pin_attempt
     WHERE window_started_at <= clock_timestamp() - interval '30 minutes'
     ORDER BY window_started_at, room_id, actor_id
     LIMIT 100
     FOR UPDATE SKIP LOCKED
  ) stale
  WHERE a.room_id = stale.room_id AND a.actor_id = stale.actor_id;

  IF EXISTS (
    SELECT 1
      FROM public.live_room_participants p
     WHERE p.room_id = p_room_id
       AND p.user_id = v_user_id
       AND (p.is_banned OR p.banned_until > now())
  ) THEN
    RETURN json_build_object('success', false, 'error', 'Room access denied');
  END IF;

  SELECT *
    INTO v_ban_record
    FROM public.live_room_bans
   WHERE room_id = p_room_id
     AND user_id = v_user_id
     AND is_active = true
     AND revoked_at IS NULL
   LIMIT 1;

  IF FOUND THEN
    IF v_ban_record.banned_until IS NULL THEN
      RETURN json_build_object('success', false, 'error', '⛔ You are permanently banned from this room.');
    END IF;
    IF v_ban_record.banned_until > now() THEN
      RETURN json_build_object(
        'success', false,
        'error', '👢 You were kicked. Try again in ' ||
          GREATEST(1, EXTRACT(EPOCH FROM (v_ban_record.banned_until - now()))::int / 60) ||
          ' minute(s).'
      );
    ELSE
      UPDATE public.live_room_bans
         SET is_active = false, revoked_at = now()
       WHERE room_id = p_room_id AND user_id = v_user_id;
    END IF;
  END IF;

  -- Enforce PIN when room is locked (either permanent `lock_expires_at IS NULL` or active timed lock)
  IF v_room.is_locked AND (v_room.lock_expires_at IS NULL OR v_room.lock_expires_at > now()) THEN
    IF v_room.owner_user_id = v_user_id
       OR coalesce(famo_private.can_manage_rooms(), false)
       OR EXISTS (
         SELECT 1
           FROM public.live_room_roles
          WHERE room_id = p_room_id
            AND user_id = v_user_id
            AND role = 'mod'
            AND is_active = true
            AND revoked_at IS NULL
       ) THEN
      NULL;
    ELSIF v_clean_pin = '' THEN
      RETURN json_build_object('success', false, 'error', 'Room is locked. Please enter PIN.');
    ELSE
      v_now := clock_timestamp();
      INSERT INTO famo_private.voice_pin_generation (room_id) VALUES (p_room_id) ON CONFLICT DO NOTHING;
      SELECT generation INTO v_generation FROM famo_private.voice_pin_generation WHERE room_id = p_room_id;

      SELECT *
        INTO v_budget
        FROM famo_private.voice_pin_attempt
       WHERE room_id = p_room_id AND actor_id = v_user_id
       FOR UPDATE;

      IF FOUND
         AND v_budget.generation = v_generation
         AND v_budget.window_started_at > v_now - interval '30 minutes'
         AND v_budget.retry_at > v_now THEN
        RETURN json_build_object(
          'success', false,
          'error', 'pin_retry_later',
          'retry_after', ceil(extract(epoch FROM v_budget.retry_at - v_now))::integer
        );
      END IF;

      v_pin_matches := (
        (v_room.pin_hash IS NOT NULL AND lower(pg_catalog.btrim(v_room.pin_hash)) = public.hash_room_pin(v_clean_pin))
        OR (v_room.pin_hash IS NULL AND v_room.lock_pin IS NOT NULL AND v_room.lock_pin = v_clean_pin)
      );

      IF NOT v_pin_matches THEN
        v_failures := CASE
          WHEN v_budget.generation = v_generation AND v_budget.window_started_at > v_now - interval '30 minutes'
            THEN least(v_budget.failures + 1, 32)
          ELSE 1
        END;

        INSERT INTO famo_private.voice_pin_attempt (
          room_id, actor_id, generation, failures, window_started_at, retry_at
        )
        VALUES (
          p_room_id,
          v_user_id,
          v_generation,
          v_failures,
          CASE WHEN v_failures = 1 THEN v_now ELSE v_budget.window_started_at END,
          v_now + make_interval(secs => least(900, power(2, least(v_failures, 10))::integer))
        )
        ON CONFLICT (room_id, actor_id) DO UPDATE
          SET generation = EXCLUDED.generation,
              failures = EXCLUDED.failures,
              window_started_at = EXCLUDED.window_started_at,
              retry_at = EXCLUDED.retry_at;

        RETURN json_build_object(
          'success', false,
          'error', 'Incorrect PIN ❌',
          'retry_after', least(900, power(2, least(v_failures, 10))::integer)
        );
      END IF;

      DELETE FROM famo_private.voice_pin_attempt WHERE room_id = p_room_id AND actor_id = v_user_id;
    END IF;
  END IF;

  INSERT INTO public.live_room_participants (room_id, user_id, joined_at, last_seen_at)
  VALUES (p_room_id, v_user_id, now(), now())
  ON CONFLICT DO NOTHING;

  UPDATE public.live_room_participants
     SET left_at = NULL,
         last_seen_at = now(),
         admitted_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = v_user_id;

  INSERT INTO public.live_room_presence (room_id, user_id, last_seen)
  VALUES (p_room_id, v_user_id, now())
  ON CONFLICT DO NOTHING;

  UPDATE public.live_room_presence
     SET last_seen = now()
   WHERE room_id = p_room_id
     AND user_id = v_user_id;

  RETURN json_build_object('success', true);
END;
$$;


-- ============================================================================
-- PART C. LUDO / ROOM GAMES & PK ANTI-SPOOFING HARDENING
-- ============================================================================

-- 1. Enable RLS, strip `PUBLIC`/`anon` privileges, revoke direct client writes,
--    and drop permissive `INSERT`/`UPDATE` policies across all game & PK tables.
ALTER TABLE public.room_ludo_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_ludo_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_spin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_spin_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_race_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_race_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_room_pk_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_room_pk_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can create ludo sessions" ON public.room_ludo_sessions;
DROP POLICY IF EXISTS "Authenticated users can update ludo sessions" ON public.room_ludo_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert ludo players" ON public.room_ludo_players;
DROP POLICY IF EXISTS "Authenticated users can update ludo players" ON public.room_ludo_players;

DROP POLICY IF EXISTS "Authenticated users can create spin sessions" ON public.room_spin_sessions;
DROP POLICY IF EXISTS "Authenticated users can update spin sessions" ON public.room_spin_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert spin players" ON public.room_spin_players;
DROP POLICY IF EXISTS "Authenticated users can update spin players" ON public.room_spin_players;

DROP POLICY IF EXISTS "Authenticated users can create race sessions" ON public.room_race_sessions;
DROP POLICY IF EXISTS "Authenticated users can update race sessions" ON public.room_race_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert race players" ON public.room_race_players;
DROP POLICY IF EXISTS "Authenticated users can update race players" ON public.room_race_players;

DO $$
DECLARE
  v_tbl text;
  v_has_anon boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon');
  v_has_authenticated boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated');
  v_has_postgres boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres');
  v_has_service_role boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role');
  v_has_supabase_admin boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin');
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'room_ludo_sessions',
    'room_ludo_players',
    'room_spin_sessions',
    'room_spin_players',
    'room_race_sessions',
    'room_race_players',
    'live_room_pk_sessions',
    'live_room_pk_participants'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_tbl);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_tbl);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', v_tbl);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT ALL ON TABLE public.%I TO postgres', v_tbl);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_tbl);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT ALL ON TABLE public.%I TO supabase_admin', v_tbl);
    END IF;
  END LOOP;
END
$$;

-- 2. Defense-in-depth trigger preventing any non-server role from directly inserting,
--    updating, or deleting game sessions, player piece/seat states, winners, prizes, or PK rows.
CREATE OR REPLACE FUNCTION famo_private.guard_game_payout_spoofing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'use_authorized_game_rpc' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.room_ludo_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.room_ludo_sessions
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.room_ludo_players;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.room_ludo_players
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.room_spin_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.room_spin_sessions
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.room_race_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.room_race_sessions
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

DROP TRIGGER IF EXISTS trg_guard_game_payout_spoofing ON public.live_room_pk_sessions;
CREATE TRIGGER trg_guard_game_payout_spoofing
  BEFORE INSERT OR UPDATE OR DELETE ON public.live_room_pk_sessions
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_game_payout_spoofing();

-- 3. Harden `famo_private.board_game_action` so when `p_user IS DISTINCT FROM auth.uid()`
--    on a resigned Ludo team-mode turn (`roll` / `move`), ONLY an active teammate on the
--    same team (or a room manager if teammate is absent) can advance/play that turn —
--    blocking opposing team players and spectators from sabotaging pieces.
CREATE OR REPLACE FUNCTION famo_private.board_game_action(
  p_game text,
  p_action text,
  p_session uuid,
  p_user uuid,
  p_piece integer DEFAULT NULL,
  p_team text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_session jsonb;
  v_player jsonb;
  v_result jsonb;
  v_users uuid[];
  v_user uuid;
  v_before jsonb := '{}';
  v_coins integer;
  v_manager boolean;
  v_peer_count integer;
  v_name text;
  v_target_team text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_game IS NULL OR p_game NOT IN ('ludo', 'race')
     OR p_action IS NULL OR p_action NOT IN ('join', 'leave', 'cancel', 'resign', 'roll', 'move', 'finish_team') THEN
    RAISE EXCEPTION 'invalid_game_action';
  END IF;

  IF p_game = 'race' AND p_action IN ('move', 'finish_team') THEN
    RAISE EXCEPTION 'invalid_game_action';
  END IF;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE', 'room_' || p_game || '_sessions')
     INTO v_session USING p_session;

  IF v_session IS NULL THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  IF NOT coalesce(public.room_voice_access((v_session ->> 'room_id')::uuid), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  v_manager := coalesce(public.can_manage_live_room((v_session ->> 'room_id')::uuid, v_actor), false);

  EXECUTE format('SELECT to_jsonb(p) FROM public.%I p WHERE session_id=$1 AND user_id=$2 AND refunded_at IS NULL', 'room_' || p_game || '_players')
     INTO v_player USING p_session, p_user;

  IF p_action IN ('join', 'leave', 'cancel') AND p_user IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'cancel' AND NOT v_manager THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_action IN ('resign', 'roll', 'move') THEN
    IF v_player IS NULL THEN
      RAISE EXCEPTION 'player_not_active';
    END IF;

    IF p_user IS DISTINCT FROM v_actor THEN
      IF p_action = 'resign' THEN
        IF EXISTS (
          SELECT 1
            FROM public.live_room_participants
           WHERE room_id = (v_session ->> 'room_id')::uuid
             AND user_id = p_user
             AND left_at IS NULL
             AND last_seen_at > clock_timestamp() - interval '45 seconds'
        ) THEN
          RAISE EXCEPTION 'player_still_connected' USING ERRCODE = '42501';
        END IF;
      ELSIF p_game <> 'ludo'
         OR NOT coalesce((v_session ->> 'team_mode')::boolean, false)
         OR v_player ->> 'left_at' IS NULL THEN
        RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
      ELSE
        -- Require caller to be the active teammate on the same team (or room manager)
        v_target_team := coalesce(
          nullif(v_player ->> 'team_key', ''),
          CASE WHEN (v_player ->> 'seat_number')::int IN (1, 3) THEN 'A' ELSE 'B' END
        );

        IF NOT EXISTS (
          SELECT 1
            FROM public.room_ludo_players lp
           WHERE lp.session_id = p_session
             AND lp.user_id = v_actor
             AND lp.refunded_at IS NULL
             AND lp.left_at IS NULL
             AND coalesce(nullif(lp.team_key, ''), CASE WHEN lp.seat_number IN (1, 3) THEN 'A' ELSE 'B' END) = v_target_team
        ) AND NOT v_manager THEN
          RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;

  IF p_action = 'finish_team' THEN
    IF p_team IS NULL OR p_team NOT IN ('A', 'B') OR NOT coalesce((v_session ->> 'team_mode')::boolean, false) THEN
      RAISE EXCEPTION 'invalid_team';
    END IF;
    SELECT count(*)
      INTO v_peer_count
      FROM public.room_ludo_players
     WHERE session_id = p_session
       AND refunded_at IS NULL
       AND left_at IS NULL
       AND seat_number IN (CASE WHEN p_team = 'A' THEN 2 ELSE 1 END, CASE WHEN p_team = 'A' THEN 4 ELSE 3 END);
    IF v_peer_count <> 0 THEN
      RAISE EXCEPTION 'opposing_team_still_active';
    END IF;
  END IF;

  IF v_session ->> 'status' NOT IN ('waiting', 'playing')
     OR EXISTS (SELECT 1 FROM famo_private.board_game_finality WHERE game = p_game AND session_id = p_session) THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_financially_final');
  END IF;

  IF (v_session ->> 'entry_cost')::integer < 0
     OR (v_session ->> 'platform_fee_percent')::integer NOT BETWEEN 0 AND 100 THEN
    RAISE EXCEPTION 'invalid_game_configuration';
  END IF;

  IF p_action IN ('roll', 'move') THEN
    IF v_session ->> 'status' <> 'playing' OR (v_session ->> 'current_turn_user_id')::uuid IS DISTINCT FROM p_user THEN
      RAISE EXCEPTION 'not_your_turn';
    END IF;
    IF v_player ->> 'left_at' IS NOT NULL AND (p_game <> 'ludo' OR NOT coalesce((v_session ->> 'team_mode')::boolean, false)) THEN
      RAISE EXCEPTION 'player_resigned';
    END IF;
    IF p_game = 'ludo' AND p_action = 'roll' AND coalesce((v_session ->> 'last_roll')::int, 0) > 0 THEN
      RETURN jsonb_build_object('success', true, 'replayed', true, 'roll', (v_session ->> 'last_roll')::int, 'turn_passed', false);
    END IF;
  END IF;

  IF p_action = 'cancel' AND p_game = 'ludo' AND v_session ->> 'status' = 'playing' AND v_player IS NULL THEN
    RAISE EXCEPTION 'forfeit_requires_player';
  END IF;

  EXECUTE format(
    'SELECT array_agg(DISTINCT user_id ORDER BY user_id) FROM (SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL UNION SELECT $2::uuid) q',
    'room_' || p_game || '_players'
  ) INTO v_users USING p_session, CASE WHEN p_action = 'join' THEN p_user END;

  FOREACH v_user IN ARRAY coalesce(v_users, '{}'::uuid[]) LOOP
    IF v_user IS NULL THEN CONTINUE; END IF;
    SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'game_wallet_missing'; END IF;
    v_before := v_before || jsonb_build_object(v_user::text, v_coins);
  END LOOP;

  v_name := CASE p_action
    WHEN 'join' THEN 'join_' || p_game || '_session'
    WHEN 'leave' THEN 'leave_' || p_game || '_session'
    WHEN 'cancel' THEN 'cancel_' || p_game || '_session'
    WHEN 'resign' THEN 'resign_' || p_game || '_game'
    WHEN 'roll' THEN CASE WHEN p_game = 'ludo' THEN 'get_ludo_roll' ELSE 'roll_race_dice' END
    WHEN 'move' THEN 'move_ludo_piece'
    WHEN 'finish_team' THEN 'finish_ludo_team_game'
  END;

  IF p_action = 'move' THEN
    EXECUTE format('SELECT famo_private.%I($1,$2,$3)', v_name) INTO v_result USING p_session, p_user, p_piece;
  ELSIF p_action = 'finish_team' THEN
    EXECUTE format('SELECT famo_private.%I($1,$2)', v_name) INTO v_result USING p_session, p_team;
  ELSE
    EXECUTE format('SELECT famo_private.%I($1,$2)', v_name) INTO v_result USING p_session, p_user;
  END IF;

  IF NOT coalesce((v_result ->> 'success')::boolean, false) THEN
    RAISE EXCEPTION '%', coalesce(v_result ->> 'error', 'game_action_failed');
  END IF;

  FOREACH v_user IN ARRAY coalesce(v_users, '{}'::uuid[]) LOOP
    IF v_user IS NULL THEN CONTINUE; END IF;
    SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user;
    IF v_coins IS DISTINCT FROM (v_before ->> v_user::text)::integer THEN
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_user,
        p_game || '_' || p_action,
        v_coins - (v_before ->> v_user::text)::integer,
        'Board game financial action',
        jsonb_build_object('session_id', p_session, 'actor_id', v_actor)
      );
    END IF;
  END LOOP;

  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1', 'room_' || p_game || '_sessions')
     INTO v_session USING p_session;

  IF v_session ->> 'status' IN ('finished', 'cancelled') THEN
    INSERT INTO famo_private.board_game_finality (game, session_id, actor_id, result)
    VALUES (p_game, p_session, v_actor, v_result);
  END IF;

  RETURN v_result;
END;
$$;

-- 4. Harden legacy `roll_ludo_dice` & `save_ludo_move` bodies (defense-in-depth alongside ACL lockdown)
CREATE OR REPLACE FUNCTION public.roll_ludo_dice(
  p_session_id uuid,
  p_user_id uuid,
  p_piece_number integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_piece_number IS NULL OR p_piece_number NOT BETWEEN 1 AND 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid piece number');
  END IF;
  -- Delegate to hardened two-step board_game_action (`get_ludo_roll` + `move_ludo_piece`)
  RAISE EXCEPTION 'deprecated_rpc_use_get_ludo_roll_and_move_ludo_piece' USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION public.save_ludo_move(
  p_session_id uuid,
  p_user_id uuid,
  p_piece1 integer,
  p_piece2 integer,
  p_piece3 integer,
  p_piece4 integer,
  p_pieces_finished integer,
  p_next_turn_user_id uuid,
  p_consecutive_sixes integer,
  p_last_roll integer,
  p_winner boolean,
  p_bumped_user_id uuid DEFAULT NULL,
  p_bumped_piece integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Client-supplied piece positions and `p_winner = true` payouts are permanently prohibited.
  RAISE EXCEPTION 'deprecated_rpc_use_move_ludo_piece' USING ERRCODE = '42501';
END;
$$;

-- 5. Make `public.finish_live_room_pk_session` 100% idempotent, clock-skew tolerant,
--    and strictly server-authoritative via `famo_private.voice_pk_finalize`
--    (`p_winner_side` and `p_winner_user_id` client hints are intentionally ignored).
CREATE OR REPLACE FUNCTION public.finish_live_room_pk_session(
  p_pk_session_id uuid,
  p_winner_side text,
  p_winner_user_id uuid DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  s public.live_room_pk_sessions%ROWTYPE;
  v_is_participant boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO s
    FROM public.live_room_pk_sessions
   WHERE id = p_pk_session_id
   FOR UPDATE;

  IF NOT FOUND OR NOT coalesce(public.room_admission_access(s.room_id), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  -- Idempotent replay when already finalized or cancelled (prevents countdown stampede errors)
  IF s.status = 'finished' THEN
    RETURN json_build_object(
      'success', true,
      'replayed', true,
      'pk_session_id', s.id,
      'score_a', s.score_a,
      'score_b', s.score_b,
      'winner_side', s.winner_side,
      'winner_user_id', s.winner_user_id
    );
  END IF;

  IF s.status = 'cancelled' THEN
    RETURN json_build_object(
      'success', false,
      'replayed', true,
      'status', 'cancelled',
      'pk_session_id', s.id,
      'error', 'PK session already cancelled'
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.live_room_pk_participants p
     WHERE p.pk_session_id = s.id
       AND p.user_id = v_actor
  ) INTO v_is_participant;

  IF NOT coalesce(public.can_manage_live_room(s.room_id, v_actor), false)
     AND NOT v_is_participant THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF s.status <> 'live' THEN
    RETURN json_build_object(
      'success', false,
      'pk_session_id', s.id,
      'status', s.status,
      'error', 'pk_not_live'
    );
  END IF;

  -- Gracefully report remaining milliseconds if browser timer fired slightly before server clock
  IF s.ends_at IS NULL OR s.ends_at > clock_timestamp() THEN
    RETURN json_build_object(
      'success', false,
      'pk_session_id', s.id,
      'error', 'pk_not_finished',
      'ends_at', s.ends_at,
      'remaining_ms', CASE
        WHEN s.ends_at IS NULL THEN NULL
        ELSE greatest(0, ceil(extract(epoch FROM (s.ends_at - clock_timestamp())) * 1000))::bigint
      END
    );
  END IF;

  RETURN famo_private.voice_pk_finalize(p_pk_session_id);
END;
$$;


-- ============================================================================
-- PART D. EXPLICIT FUNCTION ACL GRANTS & REVOCATIONS
-- ============================================================================
DO $$
DECLARE
  v_proc RECORD;
  v_has_anon boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon');
  v_has_authenticated boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated');
  v_has_service_role boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role');
  v_has_postgres boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres');
  v_has_supabase_admin boolean := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin');
BEGIN
  -- 1. Authenticated + service_role client RPCs
  FOR v_proc IN
    SELECT p.oid::regprocedure AS regproc
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'list_platform_audio_tracks',
         'submit_audio_copyright_report',
         'verify_live_room_pin',
         'set_room_pin_secure',
         'hash_room_pin',
         'set_room_lock_secure',
         'expire_room_lock',
         'join_live_room',
         'finish_live_room_pk_session',
         '_ludo_next_player_clockwise'
       )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_proc.regproc);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_proc.regproc);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_proc.regproc);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres', v_proc.regproc);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc.regproc);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO supabase_admin', v_proc.regproc);
    END IF;
  END LOOP;

  -- 2. Service-role-only / deprecated legacy game & PK score mutation RPCs
  FOR v_proc IN
    SELECT p.oid::regprocedure AS regproc
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'roll_ludo_dice',
         'save_ludo_move',
         'increment_live_room_pk_score'
       )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_proc.regproc);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_proc.regproc);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_proc.regproc);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres', v_proc.regproc);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc.regproc);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO supabase_admin', v_proc.regproc);
    END IF;
  END LOOP;
END
$$;

-- Notify PostgREST to reload schema cache immediately
NOTIFY pgrst, 'reload schema';

COMMIT;

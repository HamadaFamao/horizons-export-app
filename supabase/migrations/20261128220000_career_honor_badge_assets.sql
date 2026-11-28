-- =====================================================================
-- Career Honor Badge Custom Artwork (2 tracks x 6 tiers = 12 slots)
-- Strict scope: badge images & linking only (no scoring/tiers/rewards changes)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.championship_honor_badge_assets (
  track text NOT NULL CHECK (track IN ('broadcaster', 'video_creator')),
  tier smallint NOT NULL CHECK (tier BETWEEN 1 AND 6),
  image_url text CHECK (
    image_url IS NULL
    OR (
      char_length(image_url) <= 1024
      AND image_url ~ '^(https://[^\s]+|/[^/\s][^\s]*)$'
    )
  ),
  storage_path text CHECK (
    storage_path IS NULL
    OR (
      char_length(storage_path) <= 255
      AND strpos(storage_path, '..') = 0
    )
  ),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (track, tier)
);

ALTER TABLE public.championship_honor_badge_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS championship_honor_badge_assets_public_read
  ON public.championship_honor_badge_assets;

CREATE POLICY championship_honor_badge_assets_public_read
  ON public.championship_honor_badge_assets
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.championship_honor_badge_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.championship_honor_badge_assets TO anon, authenticated;

-- Admin/reward-manager permission helper for storage RLS policies
CREATE OR REPLACE FUNCTION famo_competition_admin.can_manage_honor_badges()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND (
      coalesce(public.is_admin(auth.uid()), false)
      OR EXISTS (
        SELECT 1
        FROM public.profiles p
        LEFT JOIN public.staff_user_permissions s ON s.user_id = p.id
        LEFT JOIN public.admin_role_permissions r ON r.role = p.staff_role
        WHERE p.id = auth.uid()
          AND nullif(nullif(p.staff_role, ''), 'none') IS NOT NULL
          AND coalesce(s.can_manage_rewards, r.can_manage_rewards, false)
      )
    );
$$;

REVOKE ALL ON FUNCTION famo_competition_admin.can_manage_honor_badges() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION famo_competition_admin.can_manage_honor_badges() TO authenticated;

-- Public read RPC returning all linked badge slots
CREATE OR REPLACE FUNCTION public.get_championship_honor_badge_assets()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'track', a.track,
          'tier', a.tier,
          'image_url', a.image_url,
          'storage_path', a.storage_path,
          'updated_at', a.updated_at
        )
        ORDER BY a.track, a.tier
      )
      FROM public.championship_honor_badge_assets a
    ),
    '[]'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.get_championship_honor_badge_assets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_championship_honor_badge_assets() TO anon, authenticated;

-- Admin write RPC guarded by famo_competition_admin.require_settings_access()
CREATE OR REPLACE FUNCTION public.admin_set_championship_honor_badge_asset(
  p_track text,
  p_tier smallint,
  p_image_url text DEFAULT NULL,
  p_storage_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_url text;
  v_storage_path text;
  v_now timestamptz := clock_timestamp();
BEGIN
  PERFORM famo_competition_admin.require_settings_access();

  IF p_track IS NULL OR p_track NOT IN ('broadcaster', 'video_creator')
     OR p_tier IS NULL OR p_tier < 1 OR p_tier > 6 THEN
    RAISE EXCEPTION 'honor_badge_slot_invalid' USING ERRCODE = '22023';
  END IF;

  v_url := nullif(btrim(coalesce(p_image_url, '')), '');
  v_storage_path := nullif(btrim(coalesce(p_storage_path, '')), '');

  IF v_url IS NOT NULL THEN
    IF char_length(v_url) > 1024 OR v_url !~ '^(https://[^\s]+|/[^/\s][^\s]*)$' THEN
      RAISE EXCEPTION 'honor_badge_url_invalid' USING ERRCODE = '22023';
    END IF;
    IF v_storage_path IS NOT NULL AND (char_length(v_storage_path) > 255 OR strpos(v_storage_path, '..') > 0) THEN
      RAISE EXCEPTION 'honor_badge_storage_path_invalid' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_storage_path := NULL;
  END IF;

  INSERT INTO public.championship_honor_badge_assets (
    track,
    tier,
    image_url,
    storage_path,
    updated_at,
    updated_by
  )
  VALUES (
    p_track,
    p_tier,
    v_url,
    v_storage_path,
    v_now,
    auth.uid()
  )
  ON CONFLICT (track, tier) DO UPDATE
  SET image_url = EXCLUDED.image_url,
      storage_path = EXCLUDED.storage_path,
      updated_at = EXCLUDED.updated_at,
      updated_by = EXCLUDED.updated_by;

  RETURN jsonb_build_object(
    'ok', true,
    'track', p_track,
    'tier', p_tier,
    'image_url', v_url,
    'storage_path', v_storage_path,
    'updated_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_championship_honor_badge_asset(text, smallint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_championship_honor_badge_asset(text, smallint, text, text) TO authenticated;

-- Dedicated public bucket for transparent PNG / WebP honor badges
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'competition-honor-badges',
  'competition-honor-badges',
  true,
  5242880,
  ARRAY['image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS competition_honor_badges_public_read ON storage.objects;
CREATE POLICY competition_honor_badges_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'competition-honor-badges');

DROP POLICY IF EXISTS competition_honor_badges_admin_insert ON storage.objects;
CREATE POLICY competition_honor_badges_admin_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'competition-honor-badges'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(broadcaster|video_creator)/tier-[1-6]-[A-Za-z0-9_-]{1,64}\.(png|webp)$'
  );

DROP POLICY IF EXISTS competition_honor_badges_admin_update ON storage.objects;
CREATE POLICY competition_honor_badges_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'competition-honor-badges'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(broadcaster|video_creator)/tier-[1-6]-[A-Za-z0-9_-]{1,64}\.(png|webp)$'
  )
  WITH CHECK (
    bucket_id = 'competition-honor-badges'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(broadcaster|video_creator)/tier-[1-6]-[A-Za-z0-9_-]{1,64}\.(png|webp)$'
  );

DROP POLICY IF EXISTS competition_honor_badges_admin_delete ON storage.objects;
CREATE POLICY competition_honor_badges_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'competition-honor-badges'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
  );

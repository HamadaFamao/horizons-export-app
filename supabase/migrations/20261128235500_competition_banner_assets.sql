-- =====================================================================
-- Competition Custom Banner Background Artwork (5 series slots)
-- Strict scope: banner artwork URLs & upload path ONLY
-- Zero changes to rules, prizes, schedules, thresholds, or scoring.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.championship_banner_assets (
  series_key text PRIMARY KEY CHECK (
    series_key IN (
      'weekly_gift',
      'weekly_all_gifts',
      'daily_voice_rooms',
      'broadcasters',
      'video_creators'
    )
  ),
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
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.championship_banner_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS championship_banner_assets_public_read
  ON public.championship_banner_assets;

CREATE POLICY championship_banner_assets_public_read
  ON public.championship_banner_assets
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE ALL ON TABLE public.championship_banner_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.championship_banner_assets TO anon, authenticated;

-- Public read RPC returning all linked banner slots
CREATE OR REPLACE FUNCTION public.get_championship_banner_assets()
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
          'series_key', a.series_key,
          'image_url', a.image_url,
          'storage_path', a.storage_path,
          'updated_at', a.updated_at
        )
        ORDER BY a.series_key
      )
      FROM public.championship_banner_assets a
    ),
    '[]'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.get_championship_banner_assets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_championship_banner_assets() TO anon, authenticated;

-- Admin write RPC guarded by famo_competition_admin.require_settings_access()
CREATE OR REPLACE FUNCTION public.admin_set_championship_banner_asset(
  p_series_key text,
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

  IF p_series_key IS NULL OR p_series_key NOT IN (
    'weekly_gift',
    'weekly_all_gifts',
    'daily_voice_rooms',
    'broadcasters',
    'video_creators'
  ) THEN
    RAISE EXCEPTION 'competition_banner_slot_invalid' USING ERRCODE = '22023';
  END IF;

  v_url := nullif(btrim(coalesce(p_image_url, '')), '');
  v_storage_path := nullif(btrim(coalesce(p_storage_path, '')), '');

  IF v_url IS NOT NULL THEN
    IF char_length(v_url) > 1024 OR v_url !~ '^(https://[^\s]+|/[^/\s][^\s]*)$' THEN
      RAISE EXCEPTION 'competition_banner_url_invalid' USING ERRCODE = '22023';
    END IF;
    IF v_storage_path IS NOT NULL AND (char_length(v_storage_path) > 255 OR strpos(v_storage_path, '..') > 0) THEN
      RAISE EXCEPTION 'competition_banner_storage_path_invalid' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_storage_path := NULL;
  END IF;

  INSERT INTO public.championship_banner_assets (
    series_key,
    image_url,
    storage_path,
    updated_at,
    updated_by
  )
  VALUES (
    p_series_key,
    v_url,
    v_storage_path,
    v_now,
    auth.uid()
  )
  ON CONFLICT (series_key) DO UPDATE
  SET image_url = EXCLUDED.image_url,
      storage_path = EXCLUDED.storage_path,
      updated_at = EXCLUDED.updated_at,
      updated_by = EXCLUDED.updated_by;

  RETURN jsonb_build_object(
    'ok', true,
    'series_key', p_series_key,
    'image_url', v_url,
    'storage_path', v_storage_path,
    'updated_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_championship_banner_asset(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_championship_banner_asset(text, text, text) TO authenticated;

-- Dedicated public bucket for competition banner backgrounds (PNG / WebP / JPEG up to 8 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'competition-banners',
  'competition-banners',
  true,
  8388608,
  ARRAY['image/png', 'image/webp', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS competition_banners_public_read ON storage.objects;
CREATE POLICY competition_banners_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'competition-banners');

DROP POLICY IF EXISTS competition_banners_admin_insert ON storage.objects;
CREATE POLICY competition_banners_admin_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'competition-banners'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(weekly_gift|weekly_all_gifts|daily_voice_rooms|broadcasters|video_creators)/banner-[A-Za-z0-9_-]{1,64}\.(png|webp|jpg|jpeg)$'
  );

DROP POLICY IF EXISTS competition_banners_admin_update ON storage.objects;
CREATE POLICY competition_banners_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'competition-banners'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(weekly_gift|weekly_all_gifts|daily_voice_rooms|broadcasters|video_creators)/banner-[A-Za-z0-9_-]{1,64}\.(png|webp|jpg|jpeg)$'
  )
  WITH CHECK (
    bucket_id = 'competition-banners'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
    AND name ~ '^(weekly_gift|weekly_all_gifts|daily_voice_rooms|broadcasters|video_creators)/banner-[A-Za-z0-9_-]{1,64}\.(png|webp|jpg|jpeg)$'
  );

DROP POLICY IF EXISTS competition_banners_admin_delete ON storage.objects;
CREATE POLICY competition_banners_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'competition-banners'
    AND famo_competition_admin.can_manage_honor_badges()
    AND strpos(name, '..') = 0
  );

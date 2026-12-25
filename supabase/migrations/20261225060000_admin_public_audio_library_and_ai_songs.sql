-- FAMO Admin Public Audio Library Management (Add / Update / Delete / List)
-- Authorized for admins and staff with can_manage_reports permission.

CREATE OR REPLACE FUNCTION public.admin_list_public_audio_tracks(
  p_search text DEFAULT NULL,
  p_category text DEFAULT 'all',
  p_include_inactive boolean DEFAULT true,
  p_limit integer DEFAULT 120
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_cat text := lower(btrim(coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'all')));
  v_lim integer := greatest(1, least(coalesce(p_limit, 120), 250));
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden', 'items', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', t.id,
      'title', t.title,
      'title_ar', t.title_ar,
      'artist_name', t.artist_name,
      'category', t.category,
      'track_kind', t.track_kind,
      'audio_url', t.audio_url,
      'cover_url', t.cover_url,
      'duration_sec', t.duration_sec,
      'license_type', t.license_type,
      'copyright_holder', t.copyright_holder,
      'original_source', t.original_source,
      'source_url', t.source_url,
      'allowed_in_rooms', t.allowed_in_rooms,
      'allowed_in_posts', t.allowed_in_posts,
      'allowed_for_commercial', t.allowed_for_commercial,
      'is_active', t.is_active,
      'is_muted_dmca', t.is_muted_dmca,
      'global_review_status', t.global_review_status,
      'play_count', t.play_count,
      'save_count', t.save_count,
      'usage_count', t.usage_count,
      'uploaded_by', t.uploaded_by,
      'uploader_name', pr.name,
      'created_at', t.created_at
    ) AS item
    FROM public.platform_audio_tracks t
    LEFT JOIN public.profiles pr ON pr.id = t.uploaded_by
    WHERE t.visibility = 'global'
      AND (coalesce(p_include_inactive, true) = true OR (t.is_active = true AND t.is_muted_dmca = false))
      AND (v_cat = 'all' OR lower(t.category) = v_cat)
      AND (
        v_q IS NULL
        OR t.title ILIKE '%' || v_q || '%'
        OR coalesce(t.title_ar, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.artist_name, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.original_source, '') ILIKE '%' || v_q || '%'
      )
    ORDER BY t.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_public_audio_track(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text;
  v_title_ar text;
  v_audio_url text;
  v_artist text;
  v_category text;
  v_kind text;
  v_license text;
  v_holder text;
  v_source text;
  v_source_url text;
  v_cover_url text;
  v_duration integer;
  v_rooms boolean;
  v_posts boolean;
  v_commercial boolean;
  v_row public.platform_audio_tracks%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  v_title := left(btrim(coalesce(p_payload->>'title', '')), 120);
  IF v_title = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'title_required');
  END IF;

  v_audio_url := btrim(coalesce(p_payload->>'audio_url', ''));
  IF v_audio_url = '' OR v_audio_url !~* '^https?://' THEN
    RETURN jsonb_build_object('success', false, 'error', 'valid_audio_url_required');
  END IF;

  v_title_ar := nullif(left(btrim(coalesce(p_payload->>'title_ar', '')), 120), '');
  v_artist := coalesce(nullif(left(btrim(coalesce(p_payload->>'artist_name', '')), 100), ''), 'FAMO Official');
  v_category := lower(coalesce(nullif(btrim(p_payload->>'category'), ''), 'upbeat'));
  IF v_category NOT IN (
    'ambient','upbeat','arabic','chill','gaming','sfx','community',
    'user_uploaded','pop','hiphop','classical','electronic','podcast','other'
  ) THEN
    v_category := 'other';
  END IF;

  v_kind := lower(coalesce(nullif(btrim(p_payload->>'track_kind'), ''), 'music'));
  IF v_kind NOT IN ('music','sfx','voice','community','user_uploaded') THEN
    v_kind := 'music';
  END IF;

  v_license := lower(coalesce(nullif(btrim(p_payload->>'license_type'), ''), 'platform_original'));
  IF v_license NOT IN (
    'platform_original','cc0','cc_by','royalty_free','commercial_licensed',
    'user_uploaded','community','original_sound'
  ) THEN
    v_license := 'platform_original';
  END IF;

  v_holder := coalesce(nullif(left(btrim(coalesce(p_payload->>'copyright_holder', '')), 120), ''), 'FAMO');
  v_source := nullif(left(btrim(coalesce(p_payload->>'original_source', '')), 160), '');
  v_source_url := nullif(left(btrim(coalesce(p_payload->>'source_url', '')), 500), '');
  v_cover_url := nullif(left(btrim(coalesce(p_payload->>'cover_url', '')), 500), '');
  v_duration := greatest(0, coalesce((p_payload->>'duration_sec')::integer, 0));

  v_rooms := coalesce((p_payload->>'allowed_in_rooms')::boolean, true);
  v_posts := coalesce((p_payload->>'allowed_in_posts')::boolean, true);
  v_commercial := coalesce((p_payload->>'allowed_for_commercial')::boolean, true);

  INSERT INTO public.platform_audio_tracks (
    title, title_ar, artist_name, category, track_kind,
    audio_url, cover_url, duration_sec,
    license_type, copyright_holder, original_source, source_url,
    allowed_in_rooms, allowed_in_posts, allowed_for_commercial,
    is_active, is_muted_dmca, visibility,
    global_review_status, rights_confirmed,
    uploaded_by, reviewed_by, reviewed_at
  )
  VALUES (
    v_title, v_title_ar, v_artist, v_category, v_kind,
    v_audio_url, v_cover_url, v_duration,
    v_license, v_holder, v_source, v_source_url,
    v_rooms, v_posts, v_commercial,
    true, false, 'global',
    'approved', true,
    v_uid, v_uid, now()
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', true,
    'track', to_jsonb(v_row)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_public_audio_track(
  p_track_id uuid,
  p_is_active boolean DEFAULT NULL,
  p_allowed_in_rooms boolean DEFAULT NULL,
  p_allowed_in_posts boolean DEFAULT NULL,
  p_allowed_for_commercial boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.platform_audio_tracks
  SET is_active = coalesce(p_is_active, is_active),
      allowed_in_rooms = coalesce(p_allowed_in_rooms, allowed_in_rooms),
      allowed_in_posts = coalesce(p_allowed_in_posts, allowed_in_posts),
      allowed_for_commercial = coalesce(p_allowed_for_commercial, allowed_for_commercial)
  WHERE id = p_track_id
    AND visibility = 'global';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_public_audio_track(p_track_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_url text;
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  DELETE FROM public.platform_audio_tracks
  WHERE id = p_track_id
    AND visibility = 'global'
  RETURNING audio_url INTO v_url;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_id', p_track_id,
    'audio_url', v_url
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_public_audio_tracks(text, text, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_public_audio_track(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_public_audio_track(uuid, boolean, boolean, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_public_audio_track(uuid) TO authenticated;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225060000', 'admin_public_audio_library_and_ai_songs')
ON CONFLICT (version) DO NOTHING;

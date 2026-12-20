-- FAMO-000035: Mandatory real profile photo enforcement + temporary cartoon fallback
-- FAMO-000036: Business page logo + cover required on creation

BEGIN;

-- 1. Track placeholder avatars explicitly on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_is_placeholder boolean NOT NULL DEFAULT false;

-- 2. Backfill the existing accounts that have null/empty avatar_url with the temporary cartoon avatar
UPDATE public.profiles
SET
  avatar_url = '/defaults/temp-profile-cartoon.svg',
  avatar_is_placeholder = true
WHERE avatar_url IS NULL
   OR btrim(avatar_url) = ''
   OR btrim(avatar_url) IN ('/default-avatar.svg', '/default-avatar.png');

-- 3. Trigger: keep avatar_is_placeholder accurate and prevent clearing a real avatar to NULL/empty
CREATE OR REPLACE FUNCTION famo_private.profiles_avatar_policy_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_new_url text := NULLIF(btrim(COALESCE(NEW.avatar_url, '')), '');
  v_old_url text := NULLIF(btrim(COALESCE(OLD.avatar_url, '')), '');
  v_is_placeholder boolean;
  v_old_is_placeholder boolean;
BEGIN
  v_is_placeholder := v_new_url IS NULL
    OR v_new_url IN ('/defaults/temp-profile-cartoon.svg', '/default-avatar.svg', '/default-avatar.png');
  v_old_is_placeholder := TG_OP = 'UPDATE' AND (
    v_old_url IS NULL
    OR v_old_url IN ('/defaults/temp-profile-cartoon.svg', '/default-avatar.svg', '/default-avatar.png')
    OR COALESCE(OLD.avatar_is_placeholder, false)
  );

  -- On UPDATE, prevent clearing a real profile photo to empty/placeholder by non-admin client calls
  IF TG_OP = 'UPDATE'
     AND NOT v_old_is_placeholder
     AND v_is_placeholder
     AND auth.uid() IS NOT NULL
     AND NOT COALESCE(public.is_admin(auth.uid()), false) THEN
    RAISE EXCEPTION 'cannot_clear_profile_photo' USING ERRCODE = 'check_violation';
  END IF;

  IF v_new_url IS NULL THEN
    NEW.avatar_url := '/defaults/temp-profile-cartoon.svg';
    NEW.avatar_is_placeholder := true;
  ELSE
    NEW.avatar_is_placeholder := v_is_placeholder;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_avatar_policy_guard ON public.profiles;
CREATE TRIGGER trg_profiles_avatar_policy_guard
  BEFORE INSERT OR UPDATE OF avatar_url ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.profiles_avatar_policy_guard();

-- 4. Update delete_album_photo so the sole profile photo can never be deleted
CREATE OR REPLACE FUNCTION public.delete_album_photo(p_photo_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_photo public.photos%rowtype;
  v_current_avatar text;
  v_replacement_url text;
  v_cleared_avatar boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_photo FROM public.photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND OR v_photo.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
  END IF;

  SELECT avatar_url INTO v_current_avatar
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF v_current_avatar IS NOT NULL AND v_current_avatar = v_photo.url THEN
    SELECT p.url INTO v_replacement_url
    FROM public.photos p
    WHERE p.user_id = v_uid
      AND p.id <> p_photo_id
      AND p.url IS NOT NULL
      AND btrim(p.url) <> ''
    ORDER BY p.created_at DESC NULLS LAST, p.id DESC
    LIMIT 1;

    IF v_replacement_url IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'cannot_delete_sole_profile_photo'
      );
    END IF;
  END IF;

  IF v_photo.linked_post_id IS NOT NULL THEN
    UPDATE public.posts
    SET is_active = false,
        updated_at = now()
    WHERE id = v_photo.linked_post_id
      AND user_id = v_uid;
  END IF;

  DELETE FROM public.photos WHERE id = p_photo_id;

  IF v_replacement_url IS NOT NULL THEN
    UPDATE public.profiles
    SET avatar_url = v_replacement_url,
        avatar_is_placeholder = false
    WHERE id = v_uid;
    v_cleared_avatar := false;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'cleared_avatar', v_cleared_avatar,
    'new_avatar_url', v_replacement_url,
    'archived_post_id', v_photo.linked_post_id
  );
END;
$$;

-- 5. Update delete_photo_album so deleting an album with photos never leaves the user without an avatar
CREATE OR REPLACE FUNCTION public.delete_photo_album(p_album_id uuid, p_delete_photos boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_album public.photo_albums%rowtype;
  v_current_avatar text;
  v_avatar_in_album boolean := false;
  v_replacement_url text;
  v_cleared_avatar boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_album FROM public.photo_albums WHERE id = p_album_id FOR UPDATE;
  IF NOT FOUND OR v_album.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'album_not_found');
  END IF;

  IF COALESCE(p_delete_photos, false) THEN
    SELECT avatar_url INTO v_current_avatar
    FROM public.profiles
    WHERE id = v_uid
    FOR UPDATE;

    SELECT EXISTS (
      SELECT 1
      FROM public.photos
      WHERE user_id = v_uid
        AND album_id = p_album_id
        AND url = v_current_avatar
    ) INTO v_avatar_in_album;

    IF v_avatar_in_album THEN
      SELECT p.url INTO v_replacement_url
      FROM public.photos p
      WHERE p.user_id = v_uid
        AND (p.album_id IS NULL OR p.album_id <> p_album_id)
        AND p.url IS NOT NULL
        AND btrim(p.url) <> ''
      ORDER BY p.created_at DESC NULLS LAST, p.id DESC
      LIMIT 1;

      IF v_replacement_url IS NULL THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'cannot_delete_sole_profile_photo'
        );
      END IF;
    END IF;

    UPDATE public.posts
    SET is_active = false,
        updated_at = now()
    WHERE user_id = v_uid
      AND id IN (
        SELECT linked_post_id
        FROM public.photos
        WHERE user_id = v_uid
          AND album_id = p_album_id
          AND linked_post_id IS NOT NULL
      );

    IF v_replacement_url IS NOT NULL THEN
      UPDATE public.profiles
      SET avatar_url = v_replacement_url,
          avatar_is_placeholder = false
      WHERE id = v_uid;
      v_cleared_avatar := false;
    END IF;

    DELETE FROM public.photos
    WHERE user_id = v_uid
      AND album_id = p_album_id;
  ELSE
    UPDATE public.photos
    SET album_id = NULL
    WHERE user_id = v_uid
      AND album_id = p_album_id;
  END IF;

  DELETE FROM public.photo_albums WHERE id = p_album_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_photos', COALESCE(p_delete_photos, false),
    'cleared_avatar', v_cleared_avatar,
    'new_avatar_url', v_replacement_url
  );
END;
$$;

-- 6. Require BOTH logo_url and cover_url when CREATING a new business page
CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_category text := lower(btrim(COALESCE(p_payload->>'category', 'other')));
  v_logo_url text := NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), '');
  v_cover_url text := NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), '');
  v_slug text;
  v_existing public.business_pages%rowtype;
  v_saved public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_name');
  END IF;
  IF v_category NOT IN ('restaurant_cafe', 'store', 'creative_content', 'services', 'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.business_pages WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR (
      v_existing.owner_user_id <> v_uid
      AND NOT COALESCE(public.is_admin(v_uid), false)
      AND NOT public.business_page_can_manage(v_id, v_uid, 'edit')
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;

    UPDATE public.business_pages SET
      name = v_name,
      category = v_category,
      tagline = NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      bio = NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      logo_url = COALESCE(v_logo_url, logo_url),
      cover_url = COALESCE(v_cover_url, cover_url),
      country_code = NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      city = NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      address = NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      working_hours = NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      website_url = NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      phone = NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      email = NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      menu_url = NULLIF(btrim(COALESCE(p_payload->>'menu_url', '')), ''),
      booking_url = NULLIF(btrim(COALESCE(p_payload->>'booking_url', '')), ''),
      directions_url = NULLIF(btrim(COALESCE(p_payload->>'directions_url', '')), ''),
      hide_directions = CASE WHEN p_payload ? 'hide_directions' THEN COALESCE((p_payload->>'hide_directions')::boolean, false) ELSE hide_directions END,
      is_unlisted = CASE WHEN p_payload ? 'is_unlisted' THEN COALESCE((p_payload->>'is_unlisted')::boolean, false) ELSE is_unlisted END,
      cta_type = CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE cta_type END,
      cta_label = NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      cta_value = NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      enabled_modules = CASE WHEN p_payload ? 'enabled_modules' AND jsonb_typeof(p_payload->'enabled_modules') = 'object' THEN COALESCE(p_payload->'enabled_modules', '{}'::jsonb) ELSE enabled_modules END,
      weekly_hours = CASE WHEN p_payload ? 'weekly_hours' THEN p_payload->'weekly_hours' ELSE weekly_hours END,
      booking_config = CASE WHEN p_payload ? 'booking_config' AND jsonb_typeof(p_payload->'booking_config') = 'object' THEN COALESCE(p_payload->'booking_config', booking_config) ELSE booking_config END,
      module_labels = CASE WHEN p_payload ? 'module_labels' AND jsonb_typeof(p_payload->'module_labels') = 'object' THEN COALESCE(p_payload->'module_labels', module_labels) ELSE module_labels END,
      catalog_gallery = CASE WHEN p_payload ? 'catalog_gallery' AND jsonb_typeof(p_payload->'catalog_gallery') = 'array' THEN COALESCE(p_payload->'catalog_gallery', catalog_gallery) ELSE catalog_gallery END,
      creator_portfolio = CASE WHEN p_payload ? 'creator_portfolio' AND jsonb_typeof(p_payload->'creator_portfolio') = 'array' THEN COALESCE(p_payload->'creator_portfolio', creator_portfolio) ELSE creator_portfolio END,
      updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_saved;
  ELSE
    IF v_logo_url IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'business_logo_required');
    END IF;
    IF v_cover_url IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'business_cover_required');
    END IF;

    v_slug := regexp_replace(lower(COALESCE(NULLIF(btrim(p_payload->>'slug'), ''), v_name)), '[^a-z0-9]+', '-', 'g');
    v_slug := trim(both '-' FROM v_slug);
    IF v_slug = '' OR char_length(v_slug) < 2 THEN
      v_slug := 'biz';
    END IF;
    v_slug := left(v_slug, 40) || '-' || substr(gen_random_uuid()::text, 1, 6);

    INSERT INTO public.business_pages (
      owner_user_id, slug, name, category, tagline, bio, logo_url, cover_url,
      country_code, city, address, working_hours, website_url, phone, email,
      menu_url, booking_url, directions_url, hide_directions, is_unlisted,
      cta_type, cta_label, cta_value,
      enabled_modules, weekly_hours, booking_config, module_labels, catalog_gallery, creator_portfolio
    )
    VALUES (
      v_uid,
      v_slug,
      v_name,
      v_category,
      NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      v_logo_url,
      v_cover_url,
      NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'menu_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'booking_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'directions_url', '')), ''),
      COALESCE((p_payload->>'hide_directions')::boolean, false),
      COALESCE((p_payload->>'is_unlisted')::boolean, false),
      CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE 'chat' END,
      NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      CASE WHEN p_payload ? 'enabled_modules' AND jsonb_typeof(p_payload->'enabled_modules') = 'object' THEN (p_payload->'enabled_modules') - 'digital_store' ELSE '{}'::jsonb END,
      CASE WHEN p_payload ? 'weekly_hours' THEN p_payload->'weekly_hours' ELSE NULL END,
      CASE WHEN p_payload ? 'booking_config' AND jsonb_typeof(p_payload->'booking_config') = 'object' THEN p_payload->'booking_config' ELSE '{"mode":"auto","services":[]}'::jsonb END,
      CASE WHEN p_payload ? 'module_labels' AND jsonb_typeof(p_payload->'module_labels') = 'object' THEN p_payload->'module_labels' ELSE '{}'::jsonb END,
      CASE WHEN p_payload ? 'catalog_gallery' AND jsonb_typeof(p_payload->'catalog_gallery') = 'array' THEN p_payload->'catalog_gallery' ELSE '[]'::jsonb END,
      CASE WHEN p_payload ? 'creator_portfolio' AND jsonb_typeof(p_payload->'creator_portfolio') = 'array' THEN p_payload->'creator_portfolio' ELSE '[]'::jsonb END
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_saved));
END;
$$;

-- Record migration idempotently
INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261220203000', 'avatar_enforcement_and_business_media')
ON CONFLICT (version) DO NOTHING;

COMMIT;

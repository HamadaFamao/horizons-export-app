-- Phase 4.5: Photo Sub-Albums (photo_albums + photos.album_id + album RPCs + RLS)

-- 1. Create public.photo_albums table
CREATE TABLE IF NOT EXISTS public.photo_albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  description text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'friends', 'private')),
  is_public boolean NOT NULL DEFAULT true,
  cover_photo_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_photo_albums_user_created
  ON public.photo_albums (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_photo_albums_sync_visibility ON public.photo_albums;
CREATE TRIGGER trg_photo_albums_sync_visibility
  BEFORE INSERT OR UPDATE ON public.photo_albums
  FOR EACH ROW
  EXECUTE FUNCTION public.photos_sync_visibility();

ALTER TABLE public.photo_albums ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS photo_albums_owner_all ON public.photo_albums;
CREATE POLICY photo_albums_owner_all ON public.photo_albums
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS photo_albums_public_read ON public.photo_albums;
CREATE POLICY photo_albums_public_read ON public.photo_albums
  FOR SELECT
  USING (visibility = 'public');

DROP POLICY IF EXISTS photo_albums_friends_read ON public.photo_albums;
CREATE POLICY photo_albums_friends_read ON public.photo_albums
  FOR SELECT
  TO authenticated
  USING (
    visibility = 'friends'
    AND public.can_view_friends_photo(user_id)
  );

-- 2. Add album_id on public.photos
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS album_id uuid REFERENCES public.photo_albums(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_photos_user_album_created
  ON public.photos (user_id, album_id, created_at DESC);

-- 3. Sub-Album Management RPCs
CREATE OR REPLACE FUNCTION public.create_photo_album(
  p_title text,
  p_description text DEFAULT NULL,
  p_visibility text DEFAULT 'public'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := btrim(COALESCE(p_title, ''));
  v_desc text := NULLIF(btrim(COALESCE(p_description, '')), '');
  v_vis text := lower(btrim(COALESCE(p_visibility, 'public')));
  v_album public.photo_albums%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_title) < 1 OR char_length(v_title) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_album_title');
  END IF;

  IF v_vis NOT IN ('public', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  INSERT INTO public.photo_albums (
    user_id,
    title,
    description,
    visibility,
    is_public
  )
  VALUES (
    v_uid,
    v_title,
    v_desc,
    v_vis,
    (v_vis = 'public')
  )
  RETURNING * INTO v_album;

  RETURN jsonb_build_object(
    'success', true,
    'album', to_jsonb(v_album)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_photo_album(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_photo_album(
  p_album_id uuid,
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_visibility text DEFAULT NULL,
  p_cover_photo_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_album public.photo_albums%rowtype;
  v_title text;
  v_vis text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_album FROM public.photo_albums WHERE id = p_album_id FOR UPDATE;
  IF NOT FOUND OR v_album.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'album_not_found');
  END IF;

  v_title := CASE WHEN p_title IS NOT NULL THEN btrim(p_title) ELSE v_album.title END;
  IF char_length(v_title) < 1 OR char_length(v_title) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_album_title');
  END IF;

  v_vis := CASE
    WHEN p_visibility IS NOT NULL AND lower(btrim(p_visibility)) IN ('public', 'friends', 'private')
      THEN lower(btrim(p_visibility))
    ELSE v_album.visibility
  END;

  UPDATE public.photo_albums
  SET title = v_title,
      description = CASE WHEN p_description IS NOT NULL THEN NULLIF(btrim(p_description), '') ELSE description END,
      visibility = v_vis,
      is_public = (v_vis = 'public'),
      cover_photo_url = CASE WHEN p_cover_photo_url IS NOT NULL THEN NULLIF(btrim(p_cover_photo_url), '') ELSE cover_photo_url END,
      updated_at = now()
  WHERE id = p_album_id
  RETURNING * INTO v_album;

  RETURN jsonb_build_object(
    'success', true,
    'album', to_jsonb(v_album)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_photo_album(uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_photo_album(
  p_album_id uuid,
  p_delete_photos boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_album public.photo_albums%rowtype;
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

    UPDATE public.profiles
    SET avatar_url = NULL
    WHERE id = v_uid
      AND avatar_url IN (
        SELECT url
        FROM public.photos
        WHERE user_id = v_uid
          AND album_id = p_album_id
      );
    v_cleared_avatar := FOUND;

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
    'cleared_avatar', v_cleared_avatar
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_photo_album(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.move_photo_to_album(
  p_photo_id uuid,
  p_album_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_photo public.photos%rowtype;
  v_album public.photo_albums%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_photo FROM public.photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND OR v_photo.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
  END IF;

  IF p_album_id IS NOT NULL THEN
    SELECT * INTO v_album FROM public.photo_albums WHERE id = p_album_id FOR UPDATE;
    IF NOT FOUND OR v_album.user_id <> v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'album_not_found');
    END IF;
  END IF;

  UPDATE public.photos
  SET album_id = p_album_id
  WHERE id = p_photo_id;

  IF p_album_id IS NOT NULL AND (v_album.cover_photo_url IS NULL OR btrim(v_album.cover_photo_url) = '') THEN
    UPDATE public.photo_albums
    SET cover_photo_url = v_photo.url,
        updated_at = now()
    WHERE id = p_album_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'photo_id', p_photo_id,
    'album_id', p_album_id,
    'cover_photo_url', CASE
      WHEN p_album_id IS NOT NULL THEN COALESCE(NULLIF(btrim(v_album.cover_photo_url), ''), v_photo.url)
      ELSE NULL
    END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.move_photo_to_album(uuid, uuid) TO authenticated;

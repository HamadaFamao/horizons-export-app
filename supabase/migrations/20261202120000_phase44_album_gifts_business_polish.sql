-- Phase 4.4: Photo Album Privacy & Auto-Publish Posts + Business Page Video Gift Disable + Eligibility Hydration

-- 1. Upgrade public.photos with granular visibility & linked feed post tracking
ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';

ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS linked_post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL;

DO $$
BEGIN
  ALTER TABLE public.photos
    ADD CONSTRAINT photos_visibility_check CHECK (visibility IN ('public', 'friends', 'private'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

UPDATE public.photos
SET visibility = 'private'
WHERE COALESCE(is_public, true) = false
  AND visibility = 'public';

CREATE OR REPLACE FUNCTION public.photos_sync_visibility()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.visibility IS NULL OR NEW.visibility NOT IN ('public', 'friends', 'private') THEN
    NEW.visibility := CASE WHEN COALESCE(NEW.is_public, true) THEN 'public' ELSE 'private' END;
  END IF;
  NEW.is_public := (NEW.visibility = 'public');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_photos_sync_visibility ON public.photos;
CREATE TRIGGER trg_photos_sync_visibility
  BEFORE INSERT OR UPDATE ON public.photos
  FOR EACH ROW
  EXECUTE FUNCTION public.photos_sync_visibility();

DROP POLICY IF EXISTS photos_friends_read ON public.photos;
CREATE POLICY photos_friends_read ON public.photos
  FOR SELECT
  USING (
    visibility = 'friends'
    AND auth.uid() IS NOT NULL
    AND famo_private.connections_mutual(auth.uid(), user_id)
  );

-- 2. Add activity_type on public.posts and expose it in famo_private.p4_post_card
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS activity_type text;

DO $$
BEGIN
  ALTER TABLE public.posts
    ADD CONSTRAINT posts_activity_type_check CHECK (activity_type IS NULL OR activity_type IN ('new_photo', 'avatar_update'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'business_page_id', p.business_page_id,
    'type', p.type,
    'content_kind', p.content_kind,
    'activity_type', p.activity_type,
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
    'hashtags', COALESCE(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset,
    'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec,
    'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id,
    'audio_volume', COALESCE(p.audio_volume, 1),
    'original_audio', p.original_audio,
    'moderation_status', p.moderation_status,
    'is_pinned', COALESCE(p.is_pinned, false),
    'is_promoted', p.is_promoted,
    'repost_of', p.repost_of,
    'view_count', COALESCE(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT COALESCE(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'repost_count', (SELECT count(*) FROM public.posts rx WHERE rx.repost_of = p.id AND rx.is_active = true),
    'liked', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'saved', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'following', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id)),
    'is_mine', (p_viewer IS NOT NULL AND p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'series', (
      SELECT jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'position', psi.position,
        'total_items', (
          SELECT count(*)::integer
          FROM public.post_series_items psi2
          JOIN public.posts p2 ON p2.id = psi2.post_id
          WHERE psi2.series_id = s.id AND p2.is_active = true
        )
      )
      FROM public.post_series_items psi
      JOIN public.post_series s ON s.id = psi.series_id
      WHERE psi.post_id = p.id
        AND (s.is_public = true OR s.owner_user_id = p_viewer)
      LIMIT 1
    ),
    'business_page', CASE
      WHEN bp.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', bp.id,
        'slug', bp.slug,
        'name', bp.name,
        'category', bp.category,
        'logo_url', bp.logo_url,
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'verified_until', bp.verified_until,
        'cta_type', bp.cta_type,
        'cta_label', bp.cta_label,
        'cta_value', bp.cta_value,
        'owner_user_id', bp.owner_user_id
      )
    END,
    'promotion', (
      SELECT jsonb_build_object(
        'campaign_id', c.id,
        'disclosure_label', c.disclosure_label,
        'cta_type', c.cta_type,
        'cta_label', c.cta_label,
        'cta_target', c.cta_target
      )
      FROM public.ad_campaigns c
      WHERE c.format = 'promoted_post'
        AND c.target_post_id = p.id
        AND c.status = 'active'
        AND (c.ends_at IS NULL OR c.ends_at > now())
      ORDER BY c.created_at DESC
      LIMIT 1
    ),
    'audio', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END,
    'audio_track', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END
  )
  FROM public.posts p
  LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  LEFT JOIN public.profiles tp ON tp.id = t.uploaded_by
  WHERE p.id = p_id;
$function$;

-- 3. Album Photo & Avatar Auto-Publish / Sync / Delete RPCs
CREATE OR REPLACE FUNCTION public.publish_album_photo_post(
  p_photo_id uuid,
  p_activity_type text DEFAULT 'new_photo',
  p_caption text DEFAULT NULL,
  p_visibility text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_photo public.photos%rowtype;
  v_vis text;
  v_act text;
  v_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_photo FROM public.photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND OR v_photo.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
  END IF;

  v_vis := COALESCE(NULLIF(lower(btrim(COALESCE(p_visibility, ''))), ''), v_photo.visibility, 'public');
  IF v_vis NOT IN ('public', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  v_act := CASE
    WHEN lower(btrim(COALESCE(p_activity_type, ''))) = 'avatar_update' THEN 'avatar_update'
    ELSE 'new_photo'
  END;

  v_caption := COALESCE(NULLIF(btrim(COALESCE(p_caption, v_photo.caption, '')), ''), '');

  IF v_act = 'new_photo' AND v_photo.linked_post_id IS NOT NULL THEN
    SELECT id INTO v_post_id
    FROM public.posts
    WHERE id = v_photo.linked_post_id
      AND user_id = v_uid
      AND is_active = true;

    IF FOUND THEN
      UPDATE public.posts
      SET visibility = v_vis,
          is_public = (v_vis = 'public'),
          caption = CASE WHEN p_caption IS NOT NULL THEN v_caption ELSE caption END,
          updated_at = now()
      WHERE id = v_post_id;

      UPDATE public.photos
      SET visibility = v_vis,
          is_public = (v_vis = 'public'),
          caption = CASE WHEN p_caption IS NOT NULL THEN NULLIF(v_caption, '') ELSE caption END
      WHERE id = p_photo_id;

      RETURN jsonb_build_object(
        'success', true,
        'post_id', v_post_id,
        'visibility', v_vis,
        'already_existed', true
      );
    END IF;
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    media_url,
    visibility,
    is_public,
    is_active,
    moderation_status,
    activity_type
  )
  VALUES (
    v_uid,
    'photo',
    v_caption,
    v_photo.url,
    v_vis,
    (v_vis = 'public'),
    true,
    'approved',
    v_act
  )
  RETURNING id INTO v_post_id;

  UPDATE public.photos
  SET linked_post_id = v_post_id,
      visibility = v_vis,
      is_public = (v_vis = 'public'),
      caption = CASE WHEN p_caption IS NOT NULL THEN NULLIF(v_caption, '') ELSE caption END
  WHERE id = p_photo_id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'visibility', v_vis,
    'already_existed', false
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.publish_album_photo_post(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_avatar_update_post(
  p_avatar_url text,
  p_caption text DEFAULT NULL,
  p_photo_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_url text := NULLIF(btrim(COALESCE(p_avatar_url, '')), '');
  v_caption text := COALESCE(NULLIF(btrim(COALESCE(p_caption, '')), ''), '');
  v_post_id bigint;
  v_photo_id uuid := p_photo_id;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_url IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_avatar_url');
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    media_url,
    visibility,
    is_public,
    is_active,
    moderation_status,
    activity_type
  )
  VALUES (
    v_uid,
    'photo',
    v_caption,
    v_url,
    'public',
    true,
    true,
    'approved',
    'avatar_update'
  )
  RETURNING id INTO v_post_id;

  UPDATE public.photos
  SET is_primary = false
  WHERE user_id = v_uid
    AND is_primary = true
    AND (v_photo_id IS NULL OR id <> v_photo_id);

  IF v_photo_id IS NOT NULL THEN
    UPDATE public.photos
    SET is_primary = true,
        linked_post_id = COALESCE(linked_post_id, v_post_id)
    WHERE id = v_photo_id
      AND user_id = v_uid;
  ELSE
    SELECT id INTO v_photo_id
    FROM public.photos
    WHERE user_id = v_uid
      AND url = v_url
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_photo_id IS NOT NULL THEN
      UPDATE public.photos
      SET is_primary = true,
          linked_post_id = COALESCE(linked_post_id, v_post_id)
      WHERE id = v_photo_id;
    ELSE
      INSERT INTO public.photos (
        user_id,
        url,
        caption,
        is_primary,
        is_public,
        visibility,
        linked_post_id
      )
      VALUES (
        v_uid,
        v_url,
        NULLIF(v_caption, ''),
        true,
        true,
        'public',
        v_post_id
      )
      RETURNING id INTO v_photo_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'photo_id', v_photo_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.publish_avatar_update_post(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_album_photo_visibility(
  p_photo_id uuid,
  p_visibility text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vis text := lower(btrim(COALESCE(p_visibility, '')));
  v_photo public.photos%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_vis NOT IN ('public', 'friends', 'private') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_visibility');
  END IF;

  SELECT * INTO v_photo FROM public.photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND OR v_photo.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
  END IF;

  UPDATE public.photos
  SET visibility = v_vis,
      is_public = (v_vis = 'public')
  WHERE id = p_photo_id;

  IF v_photo.linked_post_id IS NOT NULL THEN
    UPDATE public.posts
    SET visibility = v_vis,
        is_public = (v_vis = 'public'),
        updated_at = now()
    WHERE id = v_photo.linked_post_id
      AND user_id = v_uid
      AND is_active = true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'visibility', v_vis,
    'linked_post_id', v_photo.linked_post_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_album_photo_visibility(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_album_photo(
  p_photo_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_photo public.photos%rowtype;
  v_cleared_avatar boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_photo FROM public.photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND OR v_photo.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
  END IF;

  IF v_photo.linked_post_id IS NOT NULL THEN
    UPDATE public.posts
    SET is_active = false,
        updated_at = now()
    WHERE id = v_photo.linked_post_id
      AND user_id = v_uid;
  END IF;

  DELETE FROM public.photos WHERE id = p_photo_id;

  UPDATE public.profiles
  SET avatar_url = NULL
  WHERE id = v_uid
    AND avatar_url = v_photo.url;
  v_cleared_avatar := FOUND;

  RETURN jsonb_build_object(
    'success', true,
    'cleared_avatar', v_cleared_avatar,
    'archived_post_id', v_photo.linked_post_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_album_photo(uuid) TO authenticated;

-- 4. Disable Post Gifts on Business Page posts server-side
CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_post record;
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_post FROM posts WHERE id = p_post_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_post.business_page_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_gifts_disabled');
  END IF;

  IF v_post.user_id = v_sender_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_own_post');
  END IF;

  IF NOT public.can_user_receive_post_gifts(v_post.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_post_gifts_locked');
  END IF;

  PERFORM famo_private.assert_gift_ingress(v_sender_id, v_post.user_id, p_gift_id, NULL, true);

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  UPDATE wallets SET coins = coins - v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(v_post.user_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now() WHERE user_id = v_post.user_id;
  END IF;

  INSERT INTO post_gifts (post_id, sender_id, gift_id, gems_awarded, coins_spent)
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost)
  RETURNING id INTO v_competition_source;

  UPDATE wallets SET xp = xp + v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  PERFORM famo_gift_acceptance.capture_unit('post_gifts', v_competition_source, p_gift_id, v_sender_id, v_post.user_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$;

-- 5. Batch Creator Post Gift Eligibility Hydration RPC
CREATE OR REPLACE FUNCTION public.get_users_post_gift_eligibility(p_user_ids uuid[])
RETURNS TABLE (user_id uuid, can_receive_post_gifts boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT u.uid AS user_id, public.can_user_receive_post_gifts(u.uid) AS can_receive_post_gifts
  FROM unnest(COALESCE(p_user_ids, '{}'::uuid[])) AS u(uid)
  WHERE u.uid IS NOT NULL
  GROUP BY u.uid;
$$;

GRANT EXECUTE ON FUNCTION public.get_users_post_gift_eligibility(uuid[]) TO anon, authenticated;

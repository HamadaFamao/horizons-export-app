-- Phase 7 Round 4: Universal Name/#ID User Lookup RPCs + Business Page Feed & Chat Sharing
BEGIN;

-- ============================================================================
-- 1. Universal Admin / Staff User Lookup (Name or Numeric Profile #ID)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_search_users_lookup(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := btrim(COALESCE(p_query, ''));
  v_digits text := regexp_replace(btrim(COALESCE(p_query, '')), '[^0-9]', '', 'g');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR EXISTS (SELECT 1 FROM public.v_staff_users WHERE id = v_actor)
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_q) < 1 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', row_data.id,
        'profile_id', row_data.profile_id,
        'name', row_data.display_name,
        'avatar_url', row_data.avatar_url,
        'verified', row_data.is_verified,
        'coins', row_data.coins,
        'gems', row_data.gems
      )
      ORDER BY (row_data.profile_id::text = v_digits) DESC, row_data.is_verified DESC, row_data.created_at DESC
    )
    FROM (
      SELECT
        p.id,
        p.profile_id,
        COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS display_name,
        p.avatar_url,
        (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) AS is_verified,
        COALESCE(w.coins, 0) AS coins,
        COALESCE(w.gems, 0) AS gems,
        p.created_at
      FROM public.profiles p
      LEFT JOIN public.wallets w ON w.user_id = p.id
      WHERE (char_length(v_digits) > 0 AND p.profile_id::text = v_digits)
         OR p.name ILIKE '%' || v_q || '%'
      ORDER BY (p.profile_id::text = v_digits) DESC, COALESCE(p.verified, false) DESC, p.created_at DESC
      LIMIT 15
    ) row_data
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_search_users_lookup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_users_lookup(text) TO authenticated;

-- ============================================================================
-- 2. Public Gift Recipient Search (Name or Numeric Profile #ID, safe fields only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.search_gift_recipients(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := btrim(COALESCE(p_query, ''));
  v_digits text := regexp_replace(btrim(COALESCE(p_query, '')), '[^0-9]', '', 'g');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_q) < 1 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'profile_id', row_data.profile_id,
        'name', row_data.display_name,
        'avatar_url', row_data.avatar_url,
        'verified', row_data.is_verified,
        'is_self', row_data.is_self
      )
      ORDER BY (row_data.profile_id::text = v_digits) DESC, row_data.is_verified DESC, row_data.created_at DESC
    )
    FROM (
      SELECT
        p.profile_id,
        COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS display_name,
        p.avatar_url,
        (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) AS is_verified,
        (p.id = v_actor) AS is_self,
        p.created_at
      FROM public.profiles p
      WHERE COALESCE(p.is_blocked, false) = false
        AND (
          (char_length(v_digits) > 0 AND p.profile_id::text = v_digits)
          OR p.name ILIKE '%' || v_q || '%'
        )
      ORDER BY (p.profile_id::text = v_digits) DESC, COALESCE(p.verified, false) DESC, p.created_at DESC
      LIMIT 10
    ) row_data
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.search_gift_recipients(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_gift_recipients(text) TO authenticated;

-- ============================================================================
-- 3. Native Chat Sharing Support for Business Pages (kind = 'business')
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.shared_content_valid(c jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT COALESCE(
    jsonb_typeof(c) = 'object'
    AND c->>'version' = '1'
    AND c->>'kind' IN ('post', 'room', 'studio', 'live', 'profile', 'business')
    AND jsonb_typeof(c->'id') = 'string'
    AND c - 'version' - 'kind' - 'id' = '{}'::jsonb
    AND CASE
      WHEN c->>'kind' IN ('room', 'studio', 'live', 'business')
        THEN c->>'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      ELSE c->>'id' ~ '^[1-9][0-9]{0,17}$'
    END,
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.send_shared_content_message(
  p_thread_id uuid,
  p_request_id uuid,
  p_content jsonb,
  p_text text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  m public.messages;
  actor uuid := auth.uid();
  label text;
  route text;
  body_text text;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'share_not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR p_content IS NULL OR length(COALESCE(p_text, '')) > 4000 THEN
    RAISE EXCEPTION 'invalid_shared_content' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.threads WHERE id = p_thread_id AND actor IN (user_a, user_b)) THEN
    RAISE EXCEPTION 'share_not_authorized' USING ERRCODE = '42501';
  END IF;

  label := CASE p_content->>'kind'
    WHEN 'post' THEN 'Famo post'
    WHEN 'room' THEN 'Famo room'
    WHEN 'studio' THEN 'Famo Podcast invitation'
    WHEN 'profile' THEN 'Famo profile'
    WHEN 'live' THEN 'Famo Live'
    WHEN 'business' THEN 'Famo Business Page'
  END;

  route := CASE p_content->>'kind'
    WHEN 'post' THEN 'post'
    WHEN 'room' THEN 'rooms'
    WHEN 'studio' THEN 'creator/session'
    WHEN 'profile' THEN 'user'
    WHEN 'live' THEN 'live'
    WHEN 'business' THEN 'business'
  END;

  IF label IS NULL OR route IS NULL THEN
    RAISE EXCEPTION 'invalid_shared_content' USING ERRCODE = '22023';
  END IF;

  body_text := CASE
    WHEN btrim(COALESCE(p_text, '')) <> '' THEN btrim(p_text) || E'\n\n'
    ELSE ''
  END || label || E'\nhttps://getfamo.com/' || route || '/' || (p_content->>'id');

  PERFORM pg_advisory_xact_lock(hashtextextended('famo-share:' || actor::text || ':' || p_request_id::text, 0));

  SELECT * INTO m FROM public.messages WHERE sender_id = actor AND client_request_id = p_request_id;
  IF FOUND THEN
    IF m.thread_id IS DISTINCT FROM p_thread_id
       OR m.shared_content IS DISTINCT FROM p_content
       OR m.body IS DISTINCT FROM body_text THEN
      RAISE EXCEPTION 'share_request_conflict' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('message', to_jsonb(m), 'replayed', true);
  END IF;

  INSERT INTO public.messages (thread_id, sender_id, body, shared_content, client_request_id)
  VALUES (p_thread_id, actor, body_text, p_content, p_request_id)
  RETURNING * INTO m;

  RETURN jsonb_build_object('message', to_jsonb(m), 'replayed', false);
END;
$$;

REVOKE ALL ON FUNCTION public.send_shared_content_message(uuid, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_shared_content_message(uuid, uuid, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_shared_content(p_kind text, p_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF p_kind = 'post' AND p_id ~ '^[1-9][0-9]{0,17}$' THEN
    IF NOT famo_private.shared_post_visible(p_id::bigint) THEN
      RETURN jsonb_build_object('available', false);
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'post',
      'id', p.id::text,
      'type', p.type,
      'caption', p.caption,
      'media_url', p.media_url,
      'thumbnail_url', p.thumbnail_url,
      'duration_seconds', p.duration_seconds,
      'visibility', p.visibility,
      'is_active', p.is_active,
      'is_pinned', p.is_pinned,
      'created_at', p.created_at,
      'user_id', p.user_id,
      'user_name', u.name,
      'user_avatar', u.avatar_url,
      'user_profile_id', u.profile_id
    )
    INTO result
    FROM public.posts p
    JOIN public.profiles u ON u.id = p.user_id
    WHERE p.id = p_id::bigint;
    RETURN COALESCE(result, jsonb_build_object('available', false));

  ELSIF p_kind = 'room' AND auth.uid() IS NOT NULL
        AND p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    IF public.room_voice_access(p_id::uuid) IS DISTINCT FROM true THEN
      RETURN jsonb_build_object('available', false);
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'room',
      'id', r.id::text,
      'title', r.title,
      'thumbnail_url', r.avatar_url
    )
    INTO result
    FROM public.live_rooms r
    WHERE r.id = p_id::uuid;
    RETURN COALESCE(result, jsonb_build_object('available', false));

  ELSIF p_kind = 'business'
        AND p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'business',
      'id', bp.id::text,
      'slug', bp.slug,
      'title', bp.name,
      'user_name', bp.name,
      'user_avatar', bp.logo_url,
      'thumbnail_url', COALESCE(NULLIF(bp.cover_url, ''), bp.logo_url),
      'caption', COALESCE(NULLIF(bp.tagline, ''), bp.bio),
      'category', bp.category,
      'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
    )
    INTO result
    FROM public.business_pages bp
    WHERE bp.id = p_id::uuid AND COALESCE(bp.is_active, true) = true;
    RETURN COALESCE(result, jsonb_build_object('available', false));
  END IF;

  RETURN jsonb_build_object('available', false);
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_content(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_content(text, text) TO anon, authenticated;

-- ============================================================================
-- 4. Publish / Share Business Page directly onto Famo Main Feed
-- ============================================================================
CREATE OR REPLACE FUNCTION public.share_business_page_to_feed(
  p_page_id uuid,
  p_caption text DEFAULT NULL,
  p_visibility text DEFAULT 'public'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_bp public.business_pages%ROWTYPE;
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages
  WHERE id = p_page_id
    AND COALESCE(is_active, true) = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_page_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.post_posting_bans b
    WHERE b.user_id = v_uid
      AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'posting_banned' USING ERRCODE = '42501';
  END IF;

  IF (
    SELECT count(*)
    FROM public.posts
    WHERE user_id = v_uid
      AND created_at > now() - interval '1 hour'
  ) >= 30 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '42501';
  END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);

  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NOT NULL THEN
    v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;
  ELSE
    v_final_caption := v_bp.name || COALESCE(' — ' || NULLIF(btrim(v_bp.tagline), ''), '') || E'\n' || v_url;
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    visibility,
    moderation_status,
    business_page_id
  )
  VALUES (
    v_uid,
    'text',
    left(v_final_caption, 2200),
    v_vis,
    'approved',
    CASE WHEN v_bp.owner_user_id = v_uid THEN v_bp.id ELSE NULL END
  )
  RETURNING id INTO v_post_id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'url', v_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.share_business_page_to_feed(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_business_page_to_feed(uuid, text, text) TO authenticated;

COMMIT;

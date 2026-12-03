BEGIN;

CREATE OR REPLACE FUNCTION public.get_profile_content_posts(
  p_profile_id uuid,
  p_content_kind text DEFAULT 'standard'::text,
  p_media_type text DEFAULT NULL::text,
  p_limit integer DEFAULT 18,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
      AND p.business_page_id IS NULL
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
$function$;

GRANT EXECUTE ON FUNCTION public.get_profile_content_posts(uuid, text, text, integer, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_user_posts(
  p_profile_id bigint,
  p_limit integer DEFAULT 12,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  post_id bigint,
  post_user_id uuid,
  post_user_name text,
  post_user_avatar text,
  post_user_profile_id bigint,
  post_type text,
  post_caption text,
  post_media_url text,
  post_thumbnail_url text,
  post_duration_seconds integer,
  post_view_count integer,
  like_count bigint,
  comment_count bigint,
  save_count bigint,
  share_count bigint,
  gift_count bigint,
  total_gems_from_gifts bigint,
  is_liked boolean,
  is_saved boolean,
  post_created_at timestamp with time zone,
  repost_of bigint,
  original_user_name text,
  original_user_profile_id bigint,
  is_pinned boolean,
  post_visibility text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_owner_id uuid;
  v_viewer_id uuid := auth.uid();
BEGIN
  SELECT pr.id INTO v_owner_id
  FROM profiles pr
  WHERE pr.profile_id = p_profile_id;

  IF v_owner_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = v_viewer_id) AS is_liked,
    EXISTS(SELECT 1 FROM post_saves ps2 WHERE ps2.post_id = p.id AND ps2.user_id = v_viewer_id) AS is_saved,
    p.created_at AS post_created_at,
    p.repost_of,
    opr.name AS original_user_name,
    opr.profile_id AS original_user_profile_id,
    COALESCE(p.is_pinned, false) AS is_pinned,
    COALESCE(p.visibility, 'public') AS post_visibility
  FROM posts p
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN posts op ON op.id = p.repost_of
  LEFT JOIN profiles opr ON opr.id = op.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.user_id = v_owner_id
    AND p.is_active = true
    AND p.business_page_id IS NULL
    AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, opr.name, opr.profile_id
  ORDER BY COALESCE(p.is_pinned, false) DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_posts(bigint, integer, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_user_posts(
  p_user_id uuid,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 5000));
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(r.id, v_uid, NULL) ORDER BY r.rn), '[]'::jsonb) INTO v_result
  FROM (
    SELECT p.id, row_number() OVER (ORDER BY coalesce(p.is_pinned, false) DESC, p.created_at DESC, p.id DESC) AS rn
    FROM public.posts p
    WHERE p.user_id = p_user_id
      AND p.is_active
      AND p.business_page_id IS NULL
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
  ) r WHERE r.rn > v_offset AND r.rn <= v_offset + v_limit;
  RETURN v_result;
END $function$;

REVOKE ALL ON FUNCTION public.get_user_posts(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_posts(uuid, integer, integer) TO authenticated, service_role;

COMMIT;

-- Phase 3.1: Fix Post Engagement Search by URL, ID, Author Name, and Post Kind (Standard vs Moments)
-- 100% Additive & Idempotent

DROP FUNCTION IF EXISTS public.list_demo_engagement_posts(text, integer);

CREATE OR REPLACE FUNCTION public.list_demo_engagement_posts(
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 50,
  p_kind text DEFAULT 'all'::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := NULLIF(pg_catalog.btrim(coalesce(p_search, '')), '');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 80));
  v_kind text := lower(pg_catalog.btrim(coalesce(p_kind, 'all')));
  v_match text[];
  v_extracted_id bigint := NULL;
  v_standard_count integer := 0;
  v_moment_count integer := 0;
  v_posts jsonb;
  v_logs jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF v_kind NOT IN ('standard', 'moment', 'all') THEN
    v_kind := 'all';
  END IF;

  IF v_search IS NOT NULL THEN
    -- Extract numeric post ID from pasted URLs (/post/386, /posts/386, /moment/465, ?id=386, #386) or bare digits
    v_match := pg_catalog.regexp_match(
      v_search,
      '(?:^|/(?:post|posts|moment|moments|reel|reels)/|[?&](?:id|post|postId|moment)=|#)\s*([0-9]{1,12})(?:[^0-9]|$)',
      'i'
    );
    IF v_match IS NOT NULL AND array_length(v_match, 1) >= 1 THEN
      v_extracted_id := v_match[1]::bigint;
    END IF;
  END IF;

  SELECT
    count(*) FILTER (WHERE COALESCE(NULLIF(p.content_kind, ''), 'standard') NOT IN ('moment', 'story'))::integer,
    count(*) FILTER (WHERE p.content_kind = 'moment')::integer
    INTO v_standard_count, v_moment_count
    FROM public.posts p
   WHERE COALESCE(p.is_active, true) = true;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_posts
    FROM (
      SELECT
        p.created_at,
        jsonb_build_object(
          'id', p.id,
          'type', p.type,
          'content_kind', COALESCE(NULLIF(p.content_kind, ''), 'standard'),
          'caption', p.caption,
          'thumbnail_url', p.thumbnail_url,
          'media_url', p.media_url,
          'language', p.language,
          'view_count', COALESCE(p.view_count, 0),
          'likes_count', (SELECT count(*)::integer FROM public.post_likes pl WHERE pl.post_id = p.id),
          'comments_count', (SELECT count(*)::integer FROM public.post_comments pc WHERE pc.post_id = p.id AND COALESCE(pc.is_active, true) = true),
          'author_name', COALESCE(bp.name, pr.name, 'User'),
          'author_profile_id', pr.profile_id,
          'business_page_name', bp.name,
          'created_at', p.created_at
        ) AS row_json
      FROM public.posts p
      LEFT JOIN public.profiles pr ON pr.id = p.user_id
      LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
      WHERE COALESCE(p.is_active, true) = true
        AND (
          (v_extracted_id IS NOT NULL AND p.id = v_extracted_id)
          OR (
            CASE v_kind
              WHEN 'standard' THEN COALESCE(NULLIF(p.content_kind, ''), 'standard') NOT IN ('moment', 'story')
              WHEN 'moment' THEN p.content_kind = 'moment'
              ELSE COALESCE(NULLIF(p.content_kind, ''), 'standard') <> 'story'
            END
          )
        )
        AND (
          v_search IS NULL
          OR (v_extracted_id IS NOT NULL AND p.id = v_extracted_id)
          OR COALESCE(p.caption, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pr.name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(bp.name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pr.profile_id::text, '') ILIKE '%' || v_search || '%'
        )
      ORDER BY (v_extracted_id IS NOT NULL AND p.id = v_extracted_id) DESC, p.created_at DESC
      LIMIT v_limit
    ) sub;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_logs
    FROM (
      SELECT
        l.created_at,
        jsonb_build_object(
          'id', l.id,
          'post_id', l.post_id,
          'views_added', l.views_added,
          'likes_added', l.likes_added,
          'comments_added', l.comments_added,
          'language', l.language,
          'created_at', l.created_at
        ) AS row_json
      FROM public.demo_post_engagement_logs l
      ORDER BY l.created_at DESC
      LIMIT 15
    ) lsub;

  RETURN jsonb_build_object(
    'success', true,
    'extracted_id', v_extracted_id,
    'counts', jsonb_build_object(
      'standard', v_standard_count,
      'moment', v_moment_count
    ),
    'posts', v_posts,
    'recent_logs', v_logs
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.list_demo_engagement_posts(text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_demo_engagement_posts(text, integer, text) TO authenticated;

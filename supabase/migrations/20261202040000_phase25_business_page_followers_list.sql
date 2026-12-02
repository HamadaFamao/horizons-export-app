-- Phase 2.5: Public/Authorized Business Page Followers List RPC
-- 100% Additive & Idempotent

CREATE OR REPLACE FUNCTION public.list_business_page_followers(
  p_page_id uuid,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bp public.business_pages%rowtype;
  v_search text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total_count bigint := 0;
  v_filtered_count bigint := 0;
  v_rows jsonb;
BEGIN
  IF p_page_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_id');
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages bp
  WHERE bp.id = p_page_id
    AND (
      COALESCE(bp.is_active, true) = true
      OR bp.owner_user_id = v_uid
      OR COALESCE(public.is_admin(v_uid), false)
      OR public.business_page_can_manage(bp.id, v_uid, 'any')
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT count(*)::bigint INTO v_total_count
  FROM public.business_page_followers f
  JOIN public.profiles pr ON pr.id = f.user_id
  WHERE f.page_id = p_page_id;

  SELECT count(*)::bigint INTO v_filtered_count
  FROM public.business_page_followers f
  JOIN public.profiles pr ON pr.id = f.user_id
  WHERE f.page_id = p_page_id
    AND (
      v_search IS NULL
      OR pr.name ILIKE '%' || v_search || '%'
      OR COALESCE(pr.profile_id::text, '') ILIKE '%' || v_search || '%'
    );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'user_id', sub.user_id,
        'profile_id', sub.profile_id,
        'name', sub.name,
        'avatar_url', sub.avatar_url,
        'verified', sub.verified,
        'country_code', sub.country_code,
        'followed_at', sub.followed_at,
        'is_viewer', sub.is_viewer
      )
      ORDER BY sub.followed_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT
      f.user_id,
      pr.profile_id,
      pr.name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      public.resolve_profile_country_code(pr.id) AS country_code,
      f.created_at AS followed_at,
      (v_uid IS NOT NULL AND f.user_id = v_uid) AS is_viewer
    FROM public.business_page_followers f
    JOIN public.profiles pr ON pr.id = f.user_id
    WHERE f.page_id = p_page_id
      AND (
        v_search IS NULL
        OR pr.name ILIKE '%' || v_search || '%'
        OR COALESCE(pr.profile_id::text, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY f.created_at DESC
    LIMIT v_limit
    OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'total_count', v_total_count,
    'filtered_count', v_filtered_count,
    'followers', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_business_page_followers(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_business_page_followers(uuid, text, integer, integer) TO authenticated, anon;

-- Fix HQ Admin check on partner presentation RPCs:
-- public.profiles uses isadmin / admin_role / staff_role (NOT role).

CREATE OR REPLACE FUNCTION public.get_my_authorized_presentation_links()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_division_recruiter boolean := false;
  v_has_ad_or_hybrid boolean := false;
  v_has_creator_family boolean := false;
  v_allowed text[] := ARRAY[]::text[];
  v_links jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'is_admin', false, 'can_rotate', false, 'links', '[]'::jsonb);
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  IF coalesce(v_is_admin, false) THEN
    v_allowed := ARRAY[
      'creator-family-manager',
      'content-creators',
      'advertising-agency',
      'digital-creator',
      'recharge-agent',
      'regional-director'
    ];
  ELSE
    SELECT EXISTS (
      SELECT 1
        FROM public.regional_divisions d
       WHERE d.director_user_id = v_uid
         AND d.is_active = true
    ) OR EXISTS (
      SELECT 1
        FROM public.regional_division_staff s
        JOIN public.regional_divisions d ON d.id = s.division_id AND d.is_active = true
       WHERE s.user_id = v_uid
         AND s.is_active = true
         AND coalesce((s.permissions->>'can_recruit_partners')::boolean, false) = true
    )
    INTO v_is_division_recruiter;

    IF v_is_division_recruiter THEN
      v_allowed := ARRAY[
        'creator-family-manager',
        'content-creators',
        'advertising-agency',
        'digital-creator',
        'recharge-agent'
      ];
    ELSE
      SELECT
        bool_or(a.agency_type IN ('hybrid', 'ad_agency')),
        bool_or(coalesce(a.agency_type, 'creator_management') NOT IN ('ad_agency'))
        INTO v_has_ad_or_hybrid, v_has_creator_family
        FROM public.agencies a
       WHERE a.owner_user_id = v_uid
         AND a.is_active = true;

      IF coalesce(v_has_ad_or_hybrid, false) THEN
        v_allowed := ARRAY['content-creators', 'digital-creator'];
      ELSIF coalesce(v_has_creator_family, false) THEN
        v_allowed := ARRAY['content-creators'];
      END IF;
    END IF;
  END IF;

  IF array_length(v_allowed, 1) IS NULL THEN
    RETURN jsonb_build_object('success', true, 'is_admin', false, 'can_rotate', false, 'links', '[]'::jsonb);
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'slug', l.slug,
               'access_token', l.access_token,
               'is_active', l.is_active,
               'rotated_at', l.rotated_at,
               'share_url', 'https://getfamo.com/deck/' || l.access_token
             )
             ORDER BY array_position(v_allowed, l.slug)
           ),
           '[]'::jsonb
         )
    INTO v_links
    FROM public.partner_presentation_links l
   WHERE l.slug = ANY(v_allowed)
     AND (coalesce(v_is_admin, false) OR l.is_active = true);

  RETURN jsonb_build_object(
    'success', true,
    'is_admin', coalesce(v_is_admin, false),
    'can_rotate', coalesce(v_is_admin, false),
    'links', coalesce(v_links, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_authorized_presentation_links() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_authorized_presentation_links() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_rotate_presentation_token(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row public.partner_presentation_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  IF NOT coalesce(v_is_admin, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.partner_presentation_links
     SET access_token = encode(extensions.gen_random_bytes(16), 'hex'),
         rotated_at = now(),
         updated_by = v_uid
   WHERE slug = p_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'slug_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'slug', v_row.slug,
    'access_token', v_row.access_token,
    'is_active', v_row.is_active,
    'rotated_at', v_row.rotated_at,
    'share_url', 'https://getfamo.com/deck/' || v_row.access_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_rotate_presentation_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_rotate_presentation_token(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_toggle_presentation_link(p_slug text, p_is_active boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row public.partner_presentation_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  IF NOT coalesce(v_is_admin, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.partner_presentation_links
     SET is_active = coalesce(p_is_active, true),
         updated_by = v_uid
   WHERE slug = p_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'slug_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'slug', v_row.slug,
    'access_token', v_row.access_token,
    'is_active', v_row.is_active,
    'rotated_at', v_row.rotated_at,
    'share_url', 'https://getfamo.com/deck/' || v_row.access_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_toggle_presentation_link(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_toggle_presentation_link(text, boolean) TO authenticated;

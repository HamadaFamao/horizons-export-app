-- Phase 6 Post-Testing Refinements:
-- 1. Fix missing column SELECT grants causing RoomsLobby 42501 error
-- 2. Split Business Pages Moderation permission vs Ads/Verification/Pricing permission
-- 3. Add separated Admin RPCs for Business Pages, Verification Badges, Family Requests & Recharge Agencies
-- 4. Convert DB defaults, notifications, and Demo Showcase records to clean English

BEGIN;

-- 1. Column SELECT Grants
GRANT SELECT (business_page_id) ON public.live_rooms TO anon, authenticated;
GRANT SELECT (is_agent) ON public.profiles TO anon, authenticated;

-- 2. Separated Staff Permission Columns
ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_business_pages boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_manage_ads_verification boolean DEFAULT false;

ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_business_pages boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_manage_ads_verification boolean DEFAULT false;

UPDATE public.admin_role_permissions
SET can_manage_business_pages = true,
    can_manage_ads_verification = true
WHERE role IN ('manager', 'admin', 'super_admin');

UPDATE public.admin_role_permissions
SET can_manage_business_pages = true
WHERE role = 'moderator';

UPDATE public.staff_user_permissions
SET can_manage_business_pages = true,
    can_manage_ads_verification = true
WHERE can_manage_tools = true;

-- Preserve exact column order 1..22 before appending 23..24
CREATE OR REPLACE VIEW public.v_staff_users AS
SELECT
  p.id,
  p.name,
  p.avatar_url,
  p.staff_role,
  p.profile_id,
  COALESCE(sup.can_manage_agencies, rp.can_manage_agencies, false) AS can_manage_agencies,
  COALESCE(sup.can_manage_withdrawals, rp.can_manage_withdrawals, false) AS can_manage_withdrawals,
  COALESCE(sup.can_manage_rooms, rp.can_manage_rooms, false) AS can_manage_rooms,
  COALESCE(sup.can_manage_users, rp.can_manage_users, false) AS can_manage_users,
  COALESCE(sup.can_manage_banners, rp.can_manage_banners, false) AS can_manage_banners,
  COALESCE(sup.can_send_notifications, rp.can_send_notifications, false) AS can_send_notifications,
  COALESCE(sup.can_manage_finance, rp.can_manage_finance, false) AS can_manage_finance,
  COALESCE(sup.can_manage_gifts, rp.can_manage_gifts, false) AS can_manage_gifts,
  COALESCE(sup.can_manage_rewards, rp.can_manage_rewards, false) AS can_manage_rewards,
  COALESCE(sup.can_manage_plans, rp.can_manage_plans, false) AS can_manage_plans,
  COALESCE(sup.can_manage_coins, rp.can_manage_coins, false) AS can_manage_coins,
  COALESCE(sup.can_manage_reports, rp.can_manage_reports, false) AS can_manage_reports,
  COALESCE(sup.can_manage_settings, rp.can_manage_settings, false) AS can_manage_settings,
  COALESCE(sup.can_manage_seed, rp.can_manage_seed, false) AS can_manage_seed,
  COALESCE(sup.can_manage_tools, rp.can_manage_tools, false) AS can_manage_tools,
  COALESCE(sup.can_manage_staff, rp.can_manage_staff, false) AS can_manage_staff,
  (sup.user_id IS NOT NULL) AS has_individual_permissions,
  COALESCE(sup.can_manage_business_pages, rp.can_manage_business_pages, false) AS can_manage_business_pages,
  COALESCE(sup.can_manage_ads_verification, rp.can_manage_ads_verification, false) AS can_manage_ads_verification
FROM public.profiles p
LEFT JOIN public.admin_role_permissions rp ON rp.role = p.staff_role
LEFT JOIN public.staff_user_permissions sup ON sup.user_id = p.id
WHERE p.staff_role IS NOT NULL;

GRANT SELECT ON public.v_staff_users TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_user_id uuid, p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.v_staff_users%rowtype;
  v_is_admin boolean;
  v_admin_role text;
  v_staff_role text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT isadmin, admin_role, staff_role
  INTO v_is_admin, v_admin_role, v_staff_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF COALESCE(v_is_admin, false)
     OR v_admin_role IN ('admin', 'manager')
     OR v_staff_role IN ('manager', 'super_admin', 'admin') THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row FROM public.v_staff_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN CASE p_perm
    WHEN 'can_manage_agencies' THEN COALESCE(v_row.can_manage_agencies, false)
    WHEN 'can_manage_withdrawals' THEN COALESCE(v_row.can_manage_withdrawals, false)
    WHEN 'can_manage_rooms' THEN COALESCE(v_row.can_manage_rooms, false)
    WHEN 'can_manage_users' THEN COALESCE(v_row.can_manage_users, false)
    WHEN 'can_manage_banners' THEN COALESCE(v_row.can_manage_banners, false)
    WHEN 'can_send_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_finance' THEN COALESCE(v_row.can_manage_finance, false)
    WHEN 'can_manage_gifts' THEN COALESCE(v_row.can_manage_gifts, false)
    WHEN 'can_manage_rewards' THEN COALESCE(v_row.can_manage_rewards, false)
    WHEN 'can_manage_plans' THEN COALESCE(v_row.can_manage_plans, false)
    WHEN 'can_manage_coins' THEN COALESCE(v_row.can_manage_coins, false)
    WHEN 'can_manage_reports' THEN COALESCE(v_row.can_manage_reports, false)
    WHEN 'can_manage_settings' THEN COALESCE(v_row.can_manage_settings, false)
    WHEN 'can_manage_seed' THEN COALESCE(v_row.can_manage_seed, false)
    WHEN 'can_manage_tools' THEN COALESCE(v_row.can_manage_tools, false)
    WHEN 'can_manage_staff' THEN COALESCE(v_row.can_manage_staff, false)
    WHEN 'can_manage_business_pages' THEN COALESCE(v_row.can_manage_business_pages, false)
    WHEN 'can_manage_ads_verification' THEN COALESCE(v_row.can_manage_ads_verification, false)
    ELSE false
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_staff_permission(uuid, text) TO authenticated, service_role;

DROP POLICY IF EXISTS business_pages_select_policy ON public.business_pages;
CREATE POLICY business_pages_select_policy ON public.business_pages
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    OR owner_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_business_pages')
    OR public.has_staff_permission(auth.uid(), 'can_manage_ads_verification')
  );

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean
);

CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(
  p_user_id uuid,
  p_can_manage_agencies boolean DEFAULT NULL,
  p_can_manage_withdrawals boolean DEFAULT NULL,
  p_can_manage_rooms boolean DEFAULT NULL,
  p_can_manage_users boolean DEFAULT NULL,
  p_can_manage_banners boolean DEFAULT NULL,
  p_can_send_notifications boolean DEFAULT NULL,
  p_can_manage_finance boolean DEFAULT NULL,
  p_can_manage_gifts boolean DEFAULT NULL,
  p_can_manage_rewards boolean DEFAULT NULL,
  p_can_manage_plans boolean DEFAULT NULL,
  p_can_manage_coins boolean DEFAULT NULL,
  p_can_manage_reports boolean DEFAULT NULL,
  p_can_manage_settings boolean DEFAULT NULL,
  p_can_manage_seed boolean DEFAULT NULL,
  p_can_manage_tools boolean DEFAULT NULL,
  p_can_manage_staff boolean DEFAULT NULL,
  p_can_manage_business_pages boolean DEFAULT NULL,
  p_can_manage_ads_verification boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.has_staff_permission(auth.uid(), 'can_manage_staff')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO public.staff_user_permissions (
    user_id,
    can_manage_agencies, can_manage_withdrawals, can_manage_rooms,
    can_manage_users, can_manage_banners, can_send_notifications,
    can_manage_finance, can_manage_gifts, can_manage_rewards,
    can_manage_plans, can_manage_coins, can_manage_reports,
    can_manage_settings, can_manage_seed, can_manage_tools,
    can_manage_staff, can_manage_business_pages, can_manage_ads_verification,
    updated_at, updated_by
  )
  VALUES (
    p_user_id,
    COALESCE(p_can_manage_agencies, false),
    COALESCE(p_can_manage_withdrawals, false),
    COALESCE(p_can_manage_rooms, false),
    COALESCE(p_can_manage_users, false),
    COALESCE(p_can_manage_banners, false),
    COALESCE(p_can_send_notifications, false),
    COALESCE(p_can_manage_finance, false),
    COALESCE(p_can_manage_gifts, false),
    COALESCE(p_can_manage_rewards, false),
    COALESCE(p_can_manage_plans, false),
    COALESCE(p_can_manage_coins, false),
    COALESCE(p_can_manage_reports, false),
    COALESCE(p_can_manage_settings, false),
    COALESCE(p_can_manage_seed, false),
    COALESCE(p_can_manage_tools, false),
    COALESCE(p_can_manage_staff, false),
    COALESCE(p_can_manage_business_pages, false),
    COALESCE(p_can_manage_ads_verification, false),
    now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies         = COALESCE(p_can_manage_agencies, staff_user_permissions.can_manage_agencies),
    can_manage_withdrawals      = COALESCE(p_can_manage_withdrawals, staff_user_permissions.can_manage_withdrawals),
    can_manage_rooms            = COALESCE(p_can_manage_rooms, staff_user_permissions.can_manage_rooms),
    can_manage_users            = COALESCE(p_can_manage_users, staff_user_permissions.can_manage_users),
    can_manage_banners          = COALESCE(p_can_manage_banners, staff_user_permissions.can_manage_banners),
    can_send_notifications      = COALESCE(p_can_send_notifications, staff_user_permissions.can_send_notifications),
    can_manage_finance          = COALESCE(p_can_manage_finance, staff_user_permissions.can_manage_finance),
    can_manage_gifts            = COALESCE(p_can_manage_gifts, staff_user_permissions.can_manage_gifts),
    can_manage_rewards          = COALESCE(p_can_manage_rewards, staff_user_permissions.can_manage_rewards),
    can_manage_plans            = COALESCE(p_can_manage_plans, staff_user_permissions.can_manage_plans),
    can_manage_coins            = COALESCE(p_can_manage_coins, staff_user_permissions.can_manage_coins),
    can_manage_reports          = COALESCE(p_can_manage_reports, staff_user_permissions.can_manage_reports),
    can_manage_settings         = COALESCE(p_can_manage_settings, staff_user_permissions.can_manage_settings),
    can_manage_seed             = COALESCE(p_can_manage_seed, staff_user_permissions.can_manage_seed),
    can_manage_tools            = COALESCE(p_can_manage_tools, staff_user_permissions.can_manage_tools),
    can_manage_staff            = COALESCE(p_can_manage_staff, staff_user_permissions.can_manage_staff),
    can_manage_business_pages   = COALESCE(p_can_manage_business_pages, staff_user_permissions.can_manage_business_pages),
    can_manage_ads_verification = COALESCE(p_can_manage_ads_verification, staff_user_permissions.can_manage_ads_verification),
    updated_at                  = now(),
    updated_by                  = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean
) TO authenticated;

-- 3. Separated Admin RPCs

-- 3A. Business Pages Moderation (does NOT modify is_verified)
CREATE OR REPLACE FUNCTION public.admin_list_business_pages_moderation()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_business_pages')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      to_jsonb(bp) || jsonb_build_object(
        'owner', jsonb_build_object(
          'id', p.id,
          'profile_id', p.profile_id,
          'name', p.name,
          'avatar_url', p.avatar_url
        )
      )
      ORDER BY bp.created_at DESC
    )
    FROM public.business_pages bp
    JOIN public.profiles p ON p.id = bp.owner_user_id
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_business_pages_moderation() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_moderate_business_page(p_page_id uuid, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cur public.business_pages%rowtype;
  v_name text;
  v_cat text;
  v_cta text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_business_pages')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_patch');
  END IF;

  SELECT * INTO v_cur FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_name := CASE WHEN p_patch ? 'name' THEN btrim(COALESCE(p_patch->>'name', '')) ELSE v_cur.name END;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_name');
  END IF;

  v_cat := CASE WHEN p_patch ? 'category' THEN lower(btrim(COALESCE(p_patch->>'category', ''))) ELSE v_cur.category END;
  IF v_cat NOT IN ('restaurant_cafe', 'store', 'creative_content', 'services', 'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  v_cta := CASE WHEN p_patch ? 'cta_type' THEN lower(btrim(COALESCE(p_patch->>'cta_type', ''))) ELSE v_cur.cta_type END;
  IF v_cta NOT IN ('chat', 'website', 'phone', 'email', 'store') THEN
    v_cta := v_cur.cta_type;
  END IF;

  UPDATE public.business_pages SET
    name = v_name,
    category = v_cat,
    tagline = CASE WHEN p_patch ? 'tagline' THEN NULLIF(btrim(COALESCE(p_patch->>'tagline', '')), '') ELSE tagline END,
    bio = CASE WHEN p_patch ? 'bio' THEN NULLIF(btrim(COALESCE(p_patch->>'bio', '')), '') ELSE bio END,
    country_code = CASE WHEN p_patch ? 'country_code' THEN NULLIF(upper(left(btrim(COALESCE(p_patch->>'country_code', '')), 2)), '') ELSE country_code END,
    city = CASE WHEN p_patch ? 'city' THEN NULLIF(btrim(COALESCE(p_patch->>'city', '')), '') ELSE city END,
    address = CASE WHEN p_patch ? 'address' THEN NULLIF(btrim(COALESCE(p_patch->>'address', '')), '') ELSE address END,
    working_hours = CASE WHEN p_patch ? 'working_hours' THEN NULLIF(btrim(COALESCE(p_patch->>'working_hours', '')), '') ELSE working_hours END,
    website_url = CASE WHEN p_patch ? 'website_url' THEN NULLIF(btrim(COALESCE(p_patch->>'website_url', '')), '') ELSE website_url END,
    phone = CASE WHEN p_patch ? 'phone' THEN NULLIF(btrim(COALESCE(p_patch->>'phone', '')), '') ELSE phone END,
    email = CASE WHEN p_patch ? 'email' THEN NULLIF(btrim(COALESCE(p_patch->>'email', '')), '') ELSE email END,
    cta_type = v_cta,
    cta_label = CASE WHEN p_patch ? 'cta_label' THEN NULLIF(btrim(COALESCE(p_patch->>'cta_label', '')), '') ELSE cta_label END,
    cta_value = CASE WHEN p_patch ? 'cta_value' THEN NULLIF(btrim(COALESCE(p_patch->>'cta_value', '')), '') ELSE cta_value END,
    is_active = CASE WHEN p_patch ? 'is_active' THEN COALESCE((p_patch->>'is_active')::boolean, is_active) ELSE is_active END,
    updated_at = now()
  WHERE id = p_page_id;

  RETURN jsonb_build_object('success', true, 'page_id', p_page_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_moderate_business_page(uuid, jsonb) TO authenticated, service_role;

-- 3B. Verification Badge Grant/Revoke & User Search
CREATE OR REPLACE FUNCTION public.admin_set_verification_badge(
  p_target_type text,
  p_target_id uuid,
  p_verified boolean,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type text := lower(btrim(COALESCE(p_target_type, '')));
  v_notify_uid uuid;
  v_bp_name text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_type = 'business_page' THEN
    UPDATE public.business_pages
    SET is_verified = COALESCE(p_verified, false), updated_at = now()
    WHERE id = p_target_id
    RETURNING owner_user_id, name INTO v_notify_uid, v_bp_name;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
    END IF;
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_notify_uid, v_actor,
      CASE WHEN COALESCE(p_verified, false) THEN 'kyc_verified' ELSE 'kyc_rejected' END,
      'business_page',
      CASE WHEN COALESCE(p_verified, false)
        THEN 'Verification badge has been granted to business page "' || v_bp_name || '".'
        ELSE COALESCE('Verification badge was removed from business page "' || v_bp_name || '": ' || NULLIF(btrim(p_note), ''), 'Verification badge was removed from business page "' || v_bp_name || '".')
      END
    );
  ELSIF v_type = 'user' THEN
    UPDATE public.profiles
    SET verified = COALESCE(p_verified, false)
    WHERE id = p_target_id
    RETURNING id INTO v_notify_uid;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_notify_uid, v_actor,
      CASE WHEN COALESCE(p_verified, false) THEN 'kyc_verified' ELSE 'kyc_rejected' END,
      'profile',
      CASE WHEN COALESCE(p_verified, false)
        THEN 'Official verification badge has been activated on your profile.'
        ELSE COALESCE('Official verification badge was removed from your profile: ' || NULLIF(btrim(p_note), ''), 'Official verification badge was removed from your profile.')
      END
    );
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;

  RETURN jsonb_build_object('success', true, 'target_type', v_type, 'target_id', p_target_id, 'verified', COALESCE(p_verified, false));
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_verification_badge(text, uuid, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_search_users_for_verification(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := btrim(COALESCE(p_query, ''));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_q) < 1 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'profile_id', p.profile_id,
        'name', p.name,
        'avatar_url', p.avatar_url,
        'verified', COALESCE(p.verified, false)
      )
      ORDER BY (p.profile_id::text = v_q) DESC, COALESCE(p.verified, false) DESC, p.created_at DESC
    )
    FROM (
      SELECT id, profile_id, name, avatar_url, verified, created_at
      FROM public.profiles
      WHERE profile_id::text = v_q
         OR name ILIKE '%' || v_q || '%'
      ORDER BY (profile_id::text = v_q) DESC, created_at DESC
      LIMIT 20
    ) p
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_search_users_for_verification(text) TO authenticated, service_role;

-- 3C. Family Creation Requests Queue & Recharge Agencies Management
CREATE OR REPLACE FUNCTION public.admin_list_family_creation_requests()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      to_jsonb(f) || jsonb_build_object(
        'requester', jsonb_build_object(
          'id', p.id,
          'profile_id', p.profile_id,
          'name', p.name,
          'avatar_url', p.avatar_url,
          'verified', p.verified
        )
      )
      ORDER BY (f.status = 'pending') DESC, f.created_at DESC
    )
    FROM public.family_creation_requests f
    JOIN public.profiles p ON p.id = f.requester_user_id
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_family_creation_requests() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_list_recharge_agents()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
    OR public.has_staff_permission(v_actor, 'can_manage_coins')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', ra.id,
        'name', ra.name,
        'user_id', ra.user_id,
        'profile_id', ra.profile_id,
        'country_code', ra.country_code,
        'contact_info', ra.contact_info,
        'is_active', ra.is_active,
        'created_at', ra.created_at,
        'updated_at', ra.updated_at,
        'owner_name', pr.name,
        'avatar_url', pr.avatar_url,
        'available_coins', COALESCE(public.get_recharge_agent_available_balance(ra.user_id), 0),
        'pending_splits_count', (
          SELECT count(*)::integer
          FROM public.gem_withdrawal_splits s
          WHERE s.recharge_agent_id = ra.id AND s.status = 'pending'
        )
      )
      ORDER BY ra.is_active DESC, ra.id ASC
    )
    FROM public.recharge_agents ra
    LEFT JOIN public.profiles pr ON pr.id = ra.user_id
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_recharge_agents() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_recharge_agent(
  p_agent_id bigint,
  p_name text,
  p_country_code text DEFAULT NULL,
  p_contact_info text DEFAULT NULL,
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_name text := btrim(COALESCE(p_name, ''));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
    OR public.has_staff_permission(v_actor, 'can_manage_coins')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_agent_name');
  END IF;

  UPDATE public.recharge_agents SET
    name = v_name,
    country_code = NULLIF(upper(left(btrim(COALESCE(p_country_code, '')), 2)), ''),
    contact_info = NULLIF(btrim(COALESCE(p_contact_info, '')), ''),
    is_active = COALESCE(p_is_active, is_active),
    updated_at = now()
  WHERE id = p_agent_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'agent_id', p_agent_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_recharge_agent(bigint, text, text, text, boolean) TO authenticated, service_role;

-- 4. Update existing Phase 6 Admin RPC permission checks & English messages

CREATE OR REPLACE FUNCTION public.admin_update_phase6_config(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_current jsonb;
  v_next jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_config_patch';
  END IF;

  SELECT config INTO v_current FROM public.phase6_platform_config WHERE id = 1 FOR UPDATE;
  v_next := COALESCE(v_current, '{}'::jsonb) || p_patch;

  UPDATE public.phase6_platform_config
  SET config = v_next, updated_at = now(), updated_by = v_actor
  WHERE id = 1;

  RETURN jsonb_build_object('success', true, 'config', v_next);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_phase6_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'config', (SELECT config FROM public.phase6_platform_config WHERE id = 1),
    'kyc_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(k) || jsonb_build_object(
          'requester', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'category', bp.category, 'is_verified', bp.is_verified) END
        )
        ORDER BY (k.status = 'pending') DESC, k.created_at DESC
      )
      FROM public.kyc_verification_requests k
      JOIN public.profiles p ON p.id = k.requester_user_id
      LEFT JOIN public.business_pages bp ON bp.id = k.business_page_id
    ), '[]'::jsonb),
    'family_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(f) || jsonb_build_object(
          'requester', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified)
        )
        ORDER BY (f.status = 'pending') DESC, f.created_at DESC
      )
      FROM public.family_creation_requests f
      JOIN public.profiles p ON p.id = f.requester_user_id
    ), '[]'::jsonb),
    'business_pages', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(bp) || jsonb_build_object(
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url)
        )
        ORDER BY bp.created_at DESC
      )
      FROM public.business_pages bp
      JOIN public.profiles p ON p.id = bp.owner_user_id
    ), '[]'::jsonb),
    'ad_campaigns', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(c) || jsonb_build_object(
          'advertiser', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
          'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = c.id), '[]'::jsonb)
        )
        ORDER BY (c.status = 'pending') DESC, c.created_at DESC
      )
      FROM public.ad_campaigns c
      JOIN public.profiles p ON p.id = c.advertiser_user_id
      LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
    ), '[]'::jsonb),
    'monetization_overrides', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(o) || jsonb_build_object(
          'user', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified)
        )
        ORDER BY o.updated_at DESC
      )
      FROM public.creator_monetization_overrides o
      JOIN public.profiles p ON p.id = o.user_id
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_kyc_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.kyc_verification_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.kyc_verification_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed');
  END IF;

  IF v_dec = 'approved' THEN
    IF v_req.target_type = 'business_page' AND v_req.business_page_id IS NOT NULL THEN
      UPDATE public.business_pages SET is_verified = true, updated_at = now() WHERE id = v_req.business_page_id;
    ELSE
      UPDATE public.profiles SET verified = true WHERE id = v_req.requester_user_id;
    END IF;

    UPDATE public.kyc_verification_requests SET
      status = 'approved', escrow_status = 'finalized', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'kyc_verified', 'kyc_verification',
      'Your verification request has been approved and your official badge is now active.'
    );
  ELSE
    IF v_req.escrow_status = 'held' AND v_req.fee_coins > 0 THEN
      PERFORM public.ensure_wallet(v_req.requester_user_id);
      UPDATE public.wallets SET coins = coins + v_req.fee_coins, updated_at = now() WHERE user_id = v_req.requester_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_req.requester_user_id, 'kyc_verification_refund', v_req.fee_coins,
        'Automatic 100% Coin refund for rejected KYC request #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.kyc_verification_requests SET
      status = 'rejected', escrow_status = 'refunded', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'kyc_rejected', 'kyc_verification',
      COALESCE('Your verification request was rejected and 100% of escrowed Coins were refunded: ' || NULLIF(btrim(p_note), ''), 'Your verification request was rejected and 100% of escrowed Coins were refunded to your wallet.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_family_creation_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.family_creation_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_agency_id uuid;
  v_code text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.family_creation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed'); END IF;

  IF v_dec = 'approved' THEN
    IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_req.requester_user_id AND left_at IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'requester_already_in_family');
    END IF;

    v_code := 'FAMO-' || upper(substr(gen_random_uuid()::text, 1, 6));
    INSERT INTO public.agencies (name, owner_user_id, is_active, agency_code)
    VALUES (v_req.proposed_name, v_req.requester_user_id, true, v_code)
    RETURNING id INTO v_agency_id;

    INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method)
    VALUES (v_agency_id, v_req.requester_user_id, 'owner', 'agent');

    UPDATE public.profiles SET is_agent = true WHERE id = v_req.requester_user_id;

    UPDATE public.family_creation_requests SET
      status = 'approved', escrow_status = 'finalized', created_agency_id = v_agency_id,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'family_request_approved', 'agency',
      'Congratulations! Your family "' || v_req.proposed_name || '" has been approved and you are now its leader.'
    );
  ELSE
    IF v_req.escrow_status = 'held' AND v_req.fee_coins > 0 THEN
      PERFORM public.ensure_wallet(v_req.requester_user_id);
      UPDATE public.wallets SET coins = coins + v_req.fee_coins, updated_at = now() WHERE user_id = v_req.requester_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_req.requester_user_id, 'family_creation_refund', v_req.fee_coins,
        'Automatic 100% Coin refund for rejected family request #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.family_creation_requests SET
      status = 'rejected', escrow_status = 'refunded', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'family_request_rejected', 'agency',
      COALESCE('Your family creation request was rejected and 100% of escrowed Coins were refunded: ' || NULLIF(btrim(p_note), ''), 'Your family creation request was rejected and 100% of escrowed Coins were refunded to your wallet.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec, 'agency_id', v_agency_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_ad_campaign(
  p_campaign_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_camp public.ad_campaigns%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('active', 'paused', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_camp FROM public.ad_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'campaign_not_found'); END IF;

  IF v_dec = 'active' THEN
    UPDATE public.ad_campaigns SET
      status = 'active',
      escrow_status = 'finalized',
      starts_at = COALESCE(starts_at, now()),
      ends_at = COALESCE(ends_at, now() + (duration_days || ' days')::interval),
      admin_note = COALESCE(p_note, admin_note),
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = true WHERE id = v_camp.target_post_id;
    END IF;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_camp.advertiser_user_id, v_actor, 'ad_approved', 'ad_campaign',
      'Your ad campaign "' || v_camp.title || '" has been approved and is now active.'
    );
  ELSIF v_dec = 'paused' THEN
    UPDATE public.ad_campaigns SET
      status = 'paused',
      admin_note = COALESCE(p_note, admin_note),
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = false WHERE id = v_camp.target_post_id;
    END IF;
  ELSE
    IF v_camp.escrow_status = 'held' AND v_camp.total_cost_coins > 0 THEN
      PERFORM public.ensure_wallet(v_camp.advertiser_user_id);
      UPDATE public.wallets SET coins = coins + v_camp.total_cost_coins, updated_at = now() WHERE user_id = v_camp.advertiser_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_camp.advertiser_user_id, 'ad_campaign_refund', v_camp.total_cost_coins,
        'Automatic 100% Coin refund for rejected ad campaign #' || p_campaign_id,
        jsonb_build_object('campaign_id', p_campaign_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.ad_campaigns SET
      status = 'rejected',
      escrow_status = CASE WHEN v_camp.escrow_status = 'held' THEN 'refunded' ELSE v_camp.escrow_status END,
      admin_note = p_note,
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = false WHERE id = v_camp.target_post_id;
    END IF;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_camp.advertiser_user_id, v_actor, 'ad_rejected', 'ad_campaign',
      COALESCE('Your ad campaign was rejected and 100% of escrowed Coins were refunded: ' || NULLIF(btrim(p_note), ''), 'Your ad campaign was rejected and 100% of escrowed Coins were refunded to your wallet.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'status', v_dec);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_business_page(
  p_page_id uuid,
  p_is_active boolean DEFAULT NULL,
  p_is_verified boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cur public.business_pages%rowtype;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cur FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  IF p_is_active IS NOT NULL AND p_is_active IS DISTINCT FROM v_cur.is_active THEN
    IF NOT (COALESCE(public.is_admin(v_actor), false) OR public.has_staff_permission(v_actor, 'can_manage_business_pages')) THEN
      RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_is_verified IS NOT NULL AND p_is_verified IS DISTINCT FROM v_cur.is_verified THEN
    IF NOT (COALESCE(public.is_admin(v_actor), false) OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')) THEN
      RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.business_pages SET
    is_active = COALESCE(p_is_active, is_active),
    is_verified = COALESCE(p_is_verified, is_verified),
    updated_at = now()
  WHERE id = p_page_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_creator_monetization_override(
  p_target_user_id uuid,
  p_force_tier1 boolean DEFAULT NULL,
  p_force_tier2 boolean DEFAULT NULL,
  p_force_tier3 boolean DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_force_tier1 IS NULL AND p_force_tier2 IS NULL AND p_force_tier3 IS NULL THEN
    DELETE FROM public.creator_monetization_overrides WHERE user_id = p_target_user_id;
    RETURN jsonb_build_object('success', true, 'removed', true);
  END IF;

  INSERT INTO public.creator_monetization_overrides (user_id, force_tier1, force_tier2, force_tier3, note, updated_by, updated_at)
  VALUES (p_target_user_id, p_force_tier1, p_force_tier2, p_force_tier3, p_note, v_actor, now())
  ON CONFLICT (user_id) DO UPDATE SET
    force_tier1 = EXCLUDED.force_tier1,
    force_tier2 = EXCLUDED.force_tier2,
    force_tier3 = EXCLUDED.force_tier3,
    note = EXCLUDED.note,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_seed_phase6_demo_showcase()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  RETURN famo_private.seed_phase6_demo_showcase_internal(v_actor);
END;
$$;

-- 5. English fallback labels in create_ad_campaign + clean English demo showcase
CREATE OR REPLACE FUNCTION public.create_ad_campaign(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_format text := lower(btrim(COALESCE(p_payload->>'format', '')));
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_geo_scope text := lower(btrim(COALESCE(p_payload->>'geo_scope', 'single_country')));
  v_days integer := COALESCE((p_payload->>'duration_days')::integer, 7);
  v_countries text[];
  v_cards jsonb := COALESCE(p_payload->'cards', '[]'::jsonb);
  v_quote jsonb;
  v_total integer;
  v_wallet public.wallets%rowtype;
  v_camp_id uuid;
  v_card jsonb;
  v_idx integer := 0;
  v_post_id bigint := NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint;
  v_room_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid;
  v_bcast_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF char_length(v_title) < 2 OR char_length(v_title) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_campaign_title');
  END IF;
  IF v_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_page_id AND owner_user_id = v_uid AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF v_format = 'carousel_shelf' THEN
    IF jsonb_typeof(v_cards) <> 'array' OR jsonb_array_length(v_cards) < 2 OR jsonb_array_length(v_cards) > 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'carousel_requires_2_to_6_cards');
    END IF;
  ELSIF v_format = 'promoted_post' THEN
    IF v_post_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.posts WHERE id = v_post_id AND user_id = v_uid AND is_active = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_post');
    END IF;
  ELSIF v_format = 'promoted_room_live' THEN
    IF v_room_id IS NULL AND v_bcast_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'room_or_live_required');
    END IF;
  ELSIF v_format = 'banner' THEN
    IF NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), '') IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'banner_image_required');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_ad_format');
  END IF;

  SELECT COALESCE(array_agg(upper(left(btrim(val), 2))), '{}'::text[])
  INTO v_countries
  FROM jsonb_array_elements_text(COALESCE(p_payload->'target_countries', '[]'::jsonb)) AS val
  WHERE length(btrim(val)) >= 2;

  v_quote := public.calculate_ad_campaign_quote(v_format, v_days, v_geo_scope);
  v_total := (v_quote->>'total_cost_coins')::integer;

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_total);
  END IF;

  UPDATE public.wallets SET coins = coins - v_total, updated_at = now() WHERE user_id = v_uid;

  INSERT INTO public.ad_campaigns (
    advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
    target_post_id, target_room_id, target_broadcast_id, banner_image_url,
    cta_type, cta_label, cta_target, geo_scope, target_countries,
    duration_days, daily_rate_coins, geo_multiplier, total_cost_coins, escrow_status, status
  )
  VALUES (
    v_uid, v_page_id, v_format, v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    COALESCE(NULLIF(btrim(COALESCE(p_payload->>'disclosure_label', '')), ''), 'Partner Spotlight'),
    v_post_id, v_room_id, v_bcast_id,
    NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), ''),
    CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room', 'live') THEN p_payload->>'cta_type' ELSE 'url' END,
    NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'cta_target', '')), ''),
    v_geo_scope, v_countries,
    (v_quote->>'duration_days')::integer,
    (v_quote->>'daily_rate_coins')::integer,
    (v_quote->>'geo_multiplier')::numeric,
    v_total,
    'held',
    'pending'
  )
  RETURNING id INTO v_camp_id;

  IF v_format = 'carousel_shelf' THEN
    FOR v_card IN SELECT * FROM jsonb_array_elements(v_cards)
    LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.ad_campaign_cards (
        campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target
      )
      VALUES (
        v_camp_id,
        v_idx,
        COALESCE(v_card->>'image_url', ''),
        btrim(COALESCE(v_card->>'title', '')),
        NULLIF(btrim(COALESCE(v_card->>'description', '')), ''),
        NULLIF(btrim(COALESCE(v_card->>'price_label', '')), ''),
        CASE WHEN COALESCE(v_card->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room') THEN v_card->>'cta_type' ELSE 'url' END,
        COALESCE(NULLIF(btrim(COALESCE(v_card->>'cta_label', '')), ''), 'Learn More'),
        COALESCE(NULLIF(btrim(COALESCE(v_card->>'cta_target', '')), ''), '/business')
      );
    END LOOP;
  END IF;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'ad_campaign_escrow',
    -v_total,
    'Ad campaign escrow #' || v_camp_id,
    jsonb_build_object('campaign_id', v_camp_id, 'format', v_format, 'duration_days', v_days)
  );

  RETURN jsonb_build_object('success', true, 'campaign_id', v_camp_id, 'total_cost_coins', v_total);
END;
$$;

CREATE OR REPLACE FUNCTION famo_private.seed_phase6_demo_showcase_internal(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_camp_shelf uuid;
  v_camp_banner uuid;
BEGIN
  IF p_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_seed_owner');
  END IF;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-roastery-famo', 'Nordic Specialty Roastery', 'restaurant_cafe',
    'Fresh single-origin coffee harvests & artisan pastries daily',
    'Sample verified business page demonstrating a restaurant/cafe category badge separated cleanly from official KYC verification.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1200&q=80',
    'SE', 'Stockholm', '08:00 - 22:00',
    'chat', 'Order via Chat', '', true, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    tagline = EXCLUDED.tagline,
    bio = EXCLUDED.bio,
    cta_label = EXCLUDED.cta_label,
    is_active = true,
    is_verified = true
  RETURNING id INTO v_p1;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-tech-gear-famo', 'Famo Creator Studio Gear', 'tech',
    'Pro cameras, lighting & audio kits for live broadcasters',
    'Sample unverified storefront page illustrating how business category badges remain distinct from official identity verification.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=80',
    'AE', 'Dubai', '10:00 - 21:00',
    'website', 'Visit Showroom', 'https://getfamo.com/business/demo-tech-gear-famo', false, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    tagline = EXCLUDED.tagline,
    bio = EXCLUDED.bio,
    cta_label = EXCLUDED.cta_label,
    is_active = true
  RETURNING id INTO v_p2;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-atelier-famo', 'Velvet Modern Atelier', 'fashion',
    'Seasonal designer collections with worldwide express delivery',
    'Sample verified fashion page showcasing multi-card promotions and direct storefront links inside Famo.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80',
    'SA', 'Riyadh', '12:00 - 23:00',
    'website', 'Browse Catalog', 'https://getfamo.com/business/demo-atelier-famo', true, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    tagline = EXCLUDED.tagline,
    bio = EXCLUDED.bio,
    cta_label = EXCLUDED.cta_label,
    is_active = true,
    is_verified = true
  RETURNING id INTO v_p3;

  SELECT id INTO v_camp_shelf FROM public.ad_campaigns
  WHERE is_demo = true AND format = 'carousel_shelf' LIMIT 1;

  IF v_camp_shelf IS NULL THEN
    INSERT INTO public.ad_campaigns (
      advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
      geo_scope, duration_days, daily_rate_coins, geo_multiplier, total_cost_coins,
      escrow_status, status, starts_at, ends_at, is_demo
    )
    VALUES (
      p_actor, v_p1, 'carousel_shelf',
      'Featured Partner Highlights',
      'Discover trending products and services from active Famo Business Pages',
      'Partner Spotlight',
      'global', 30, 4000, 1.80, 0,
      'finalized', 'active', now(), now() + interval '30 days', true
    )
    RETURNING id INTO v_camp_shelf;
  ELSE
    UPDATE public.ad_campaigns SET
      title = 'Featured Partner Highlights',
      subtitle = 'Discover trending products and services from active Famo Business Pages',
      disclosure_label = 'Partner Spotlight',
      status = 'active',
      ends_at = now() + interval '30 days'
    WHERE id = v_camp_shelf;

    DELETE FROM public.ad_campaign_cards WHERE campaign_id = v_camp_shelf;
  END IF;

  INSERT INTO public.ad_campaign_cards (campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target)
  VALUES
    (v_camp_shelf, 1, 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=700&q=80', 'Specialty Coffee Box', '3 freshly roasted single-origin blends', '$24', 'business_page', 'Open Page', '/business/demo-roastery-famo'),
    (v_camp_shelf, 2, 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=700&q=80', '4K Creator Video Kit', 'Pro mic & studio key light for streams', '$149', 'business_page', 'Browse Store', '/business/demo-tech-gear-famo'),
    (v_camp_shelf, 3, 'https://images.unsplash.com/photo-1483985988635-f6777144b041?auto=format&fit=crop&w=700&q=80', 'Exclusive Seasonal Look', '25% off for Famo community members', '25% OFF', 'business_page', 'Discover Now', '/business/demo-atelier-famo'),
    (v_camp_shelf, 4, 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=700&q=80', 'Launch Your Famo Ad', 'Promote posts, rooms & stores with Coins', 'Instant Setup', 'url', 'Launch Ad', '/ads');

  SELECT id INTO v_camp_banner FROM public.ad_campaigns
  WHERE is_demo = true AND format = 'banner' LIMIT 1;

  IF v_camp_banner IS NULL THEN
    INSERT INTO public.ad_campaigns (
      advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
      banner_image_url, cta_type, cta_label, cta_target,
      geo_scope, duration_days, daily_rate_coins, geo_multiplier, total_cost_coins,
      escrow_status, status, starts_at, ends_at, is_demo
    )
    VALUES (
      p_actor, v_p3, 'banner',
      'Grow Your Business & Creator Brand on Famo',
      'Launch an independent business storefront, earn verification, and promote seamlessly',
      'Featured Pick',
      'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=1200&q=80',
      'url', 'Get Started', '/business',
      'global', 30, 3000, 1.80, 0,
      'finalized', 'active', now(), now() + interval '30 days', true
    )
    RETURNING id INTO v_camp_banner;
  ELSE
    UPDATE public.ad_campaigns SET
      title = 'Grow Your Business & Creator Brand on Famo',
      subtitle = 'Launch an independent business storefront, earn verification, and promote seamlessly',
      disclosure_label = 'Featured Pick',
      cta_label = 'Get Started',
      status = 'active',
      ends_at = now() + interval '30 days'
    WHERE id = v_camp_banner;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'pages', jsonb_build_array(v_p1, v_p2, v_p3),
    'carousel_campaign', v_camp_shelf,
    'banner_campaign', v_camp_banner
  );
END;
$$;

-- Re-seed demo records immediately with clean English text
DO $$
DECLARE
  v_admin uuid;
BEGIN
  SELECT id INTO v_admin
  FROM public.profiles
  WHERE isadmin = true OR admin_role IN ('admin', 'manager') OR staff_role IN ('admin', 'manager')
  ORDER BY created_at ASC
  LIMIT 1;
  IF v_admin IS NOT NULL THEN
    PERFORM famo_private.seed_phase6_demo_showcase_internal(v_admin);
  END IF;
END $$;

COMMIT;

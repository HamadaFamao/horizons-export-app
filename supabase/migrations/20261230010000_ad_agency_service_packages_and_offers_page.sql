-- 20261230010000_ad_agency_service_packages_and_offers_page.sql
-- 1. Add offers_headline / offers_intro columns to public.agencies
-- 2. Create public.ad_agency_service_packages table with RLS
-- 3. Create RPCs: get_ad_agency_public_offers, list_my_ad_agency_packages,
--    upsert_ad_agency_package, delete_ad_agency_package, update_ad_agency_offers_profile
-- 4. Update get_business_page_detail & list_advertising_agencies_for_creators so
--    offers_path always points to /ad-agency/offers/<agency_code_or_id>
-- 5. Pre-fill Zenith plus (078461) headline, intro, and 4 starter client packages

BEGIN;

-- =========================================================================
-- 1. Add Agency Offers profile columns
-- =========================================================================
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS offers_headline text,
  ADD COLUMN IF NOT EXISTS offers_intro text;

-- =========================================================================
-- 2. Create ad_agency_service_packages table & RLS
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ad_agency_service_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  category text NOT NULL DEFAULT 'general' CHECK (
    category = ANY (ARRAY[
      'campaign_management'::text,
      'creative_design'::text,
      'business_space_setup'::text,
      'influencer_collab'::text,
      'social_growth'::text,
      'general'::text
    ])
  ),
  tagline text,
  description text,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_coins bigint CHECK (price_coins IS NULL OR price_coins >= 0),
  price_label text,
  delivery_time text,
  is_featured boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_ad_agency_packages_agency
  ON public.ad_agency_service_packages (agency_id, is_active, sort_order, created_at DESC);

ALTER TABLE public.ad_agency_service_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_agency_packages_public_read ON public.ad_agency_service_packages;
CREATE POLICY ad_agency_packages_public_read
  ON public.ad_agency_service_packages
  FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = agency_id
        AND COALESCE(a.is_active, false) = true
        AND a.banned_at IS NULL
    )
  );

DROP POLICY IF EXISTS ad_agency_packages_manager_all ON public.ad_agency_service_packages;
CREATE POLICY ad_agency_packages_manager_all
  ON public.ad_agency_service_packages
  FOR ALL
  TO authenticated
  USING (
    famo_private.is_ad_agency_manager(agency_id, auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  )
  WITH CHECK (
    famo_private.is_ad_agency_manager(agency_id, auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

-- =========================================================================
-- 3. Public Offers Page RPC & Manager CRUD RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_ad_agency_public_offers(p_code_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_key text := btrim(COALESCE(p_code_or_id, ''));
  v_agency public.agencies%rowtype;
  v_owner jsonb := NULL;
  v_packages jsonb := '[]'::jsonb;
  v_spaces jsonb := '[]'::jsonb;
  v_active_clients integer := 0;
  v_approved_spaces integer := 0;
  v_active_packages integer := 0;
  v_viewer_delegation jsonb := NULL;
BEGIN
  IF v_key = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies a
  WHERE a.is_active = true
    AND a.banned_at IS NULL
    AND (
      COALESCE(a.supports_ad_agency, false) = true
      OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
    )
    AND (
      lower(btrim(COALESCE(a.agency_code, ''))) = lower(v_key)
      OR a.id::text = v_key
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr
  WHERE pr.id = v_agency.owner_user_id;

  SELECT count(*)::integer INTO v_active_clients
  FROM public.ad_agency_delegations d
  WHERE d.agency_id = v_agency.id
    AND d.status = 'active';

  SELECT count(*)::integer INTO v_approved_spaces
  FROM public.business_pages bp
  WHERE bp.affiliated_agency_id = v_agency.id
    AND bp.is_active = true
    AND COALESCE(bp.is_unlisted, false) = false
    AND bp.digital_seller_status = 'approved';

  SELECT COALESCE(jsonb_agg(pkg_row), '[]'::jsonb), count(*)::integer
  INTO v_packages, v_active_packages
  FROM (
    SELECT jsonb_build_object(
      'id', p.id,
      'agency_id', p.agency_id,
      'title', p.title,
      'category', p.category,
      'tagline', p.tagline,
      'description', p.description,
      'features', COALESCE(p.features, '[]'::jsonb),
      'price_coins', p.price_coins,
      'price_label', p.price_label,
      'delivery_time', p.delivery_time,
      'is_featured', p.is_featured,
      'sort_order', p.sort_order,
      'updated_at', p.updated_at
    ) AS pkg_row
    FROM public.ad_agency_service_packages p
    WHERE p.agency_id = v_agency.id
      AND p.is_active = true
    ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC
  ) sub;

  SELECT COALESCE(jsonb_agg(sp_row), '[]'::jsonb)
  INTO v_spaces
  FROM (
    SELECT jsonb_build_object(
      'id', bp.id,
      'slug', bp.slug,
      'name', bp.name,
      'logo_url', bp.logo_url,
      'cover_url', bp.cover_url,
      'category', bp.category,
      'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
      'digital_sales_coins_total', COALESCE(bp.digital_sales_coins_total, 0),
      'digital_seller_status', bp.digital_seller_status
    ) AS sp_row
    FROM public.business_pages bp
    WHERE bp.affiliated_agency_id = v_agency.id
      AND bp.is_active = true
      AND COALESCE(bp.is_unlisted, false) = false
      AND bp.digital_seller_status = 'approved'
    ORDER BY COALESCE(bp.digital_sales_coins_total, 0) DESC, bp.created_at DESC
    LIMIT 24
  ) sub2;

  IF v_uid IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', d.id,
      'status', d.status,
      'business_page_id', d.business_page_id,
      'scopes', d.scopes
    ) INTO v_viewer_delegation
    FROM public.ad_agency_delegations d
    WHERE d.agency_id = v_agency.id
      AND d.client_user_id = v_uid
      AND d.status IN ('pending', 'active')
    ORDER BY (d.status = 'active') DESC, d.created_at DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'logo_url', v_agency.logo_url,
      'tagline', v_agency.tagline,
      'description', v_agency.description,
      'country_code', v_agency.country_code,
      'agency_type', v_agency.agency_type,
      'offers_headline', v_agency.offers_headline,
      'offers_intro', v_agency.offers_intro,
      'owner_user_id', v_agency.owner_user_id,
      'owner', v_owner,
      'stats', jsonb_build_object(
        'active_clients_count', v_active_clients,
        'approved_spaces_count', v_approved_spaces,
        'active_packages_count', v_active_packages
      )
    ),
    'packages', v_packages,
    'affiliated_spaces', v_spaces,
    'viewer_delegation', v_viewer_delegation
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_ad_agency_public_offers(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_my_ad_agency_packages(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_is_manager boolean := false;
  v_packages jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_operator(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  v_is_manager := (
    famo_private.is_ad_agency_manager(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  );

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = p_agency_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC), '[]'::jsonb)
  INTO v_packages
  FROM public.ad_agency_service_packages p
  WHERE p.agency_id = p_agency_id;

  RETURN jsonb_build_object(
    'success', true,
    'is_manager', v_is_manager,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'tagline', v_agency.tagline,
      'offers_headline', v_agency.offers_headline,
      'offers_intro', v_agency.offers_intro
    ),
    'packages', v_packages
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_my_ad_agency_packages(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.upsert_ad_agency_package(p_agency_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_pkg_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := left(btrim(COALESCE(p_payload->>'title', '')), 120);
  v_category text := lower(btrim(COALESCE(NULLIF(p_payload->>'category', ''), 'general')));
  v_tagline text := NULLIF(left(btrim(COALESCE(p_payload->>'tagline', '')), 180), '');
  v_description text := NULLIF(left(btrim(COALESCE(p_payload->>'description', '')), 1200), '');
  v_price_raw text := btrim(COALESCE(p_payload->>'price_coins', ''));
  v_price_coins bigint := NULL;
  v_price_label text := NULLIF(left(btrim(COALESCE(p_payload->>'price_label', '')), 80), '');
  v_delivery_time text := NULLIF(left(btrim(COALESCE(p_payload->>'delivery_time', '')), 80), '');
  v_is_featured boolean := COALESCE((p_payload->>'is_featured')::boolean, false);
  v_is_active boolean := COALESCE((p_payload->>'is_active')::boolean, true);
  v_sort_order integer := COALESCE((p_payload->>'sort_order')::integer, 0);
  v_features jsonb := '[]'::jsonb;
  v_row public.ad_agency_service_packages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF char_length(v_title) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_title', 'message', 'Package title must be at least 2 characters.');
  END IF;

  IF v_category NOT IN ('campaign_management', 'creative_design', 'business_space_setup', 'influencer_collab', 'social_growth', 'general') THEN
    v_category := 'general';
  END IF;

  IF v_price_raw <> '' THEN
    v_price_coins := GREATEST(0, floor(v_price_raw::numeric)::bigint);
  END IF;

  IF jsonb_typeof(p_payload->'features') = 'array' THEN
    SELECT COALESCE(jsonb_agg(item_txt), '[]'::jsonb)
    INTO v_features
    FROM (
      SELECT left(btrim(elem), 140) AS item_txt
      FROM jsonb_array_elements_text(p_payload->'features') AS elem
      WHERE btrim(elem) <> ''
      LIMIT 12
    ) f;
  END IF;

  IF v_pkg_id IS NOT NULL THEN
    UPDATE public.ad_agency_service_packages
    SET title = v_title,
        category = v_category,
        tagline = v_tagline,
        description = v_description,
        features = v_features,
        price_coins = v_price_coins,
        price_label = v_price_label,
        delivery_time = v_delivery_time,
        is_featured = v_is_featured,
        is_active = v_is_active,
        sort_order = v_sort_order,
        updated_at = now()
    WHERE id = v_pkg_id
      AND agency_id = p_agency_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'package_not_found');
    END IF;
  ELSE
    INSERT INTO public.ad_agency_service_packages (
      agency_id, title, category, tagline, description, features,
      price_coins, price_label, delivery_time, is_featured, is_active, sort_order, created_by
    ) VALUES (
      p_agency_id, v_title, v_category, v_tagline, v_description, v_features,
      v_price_coins, v_price_label, v_delivery_time, v_is_featured, v_is_active, v_sort_order, v_uid
    )
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object('success', true, 'package', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.upsert_ad_agency_package(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_ad_agency_package(p_package_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT agency_id INTO v_agency_id
  FROM public.ad_agency_service_packages
  WHERE id = p_package_id;

  IF v_agency_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'package_not_found');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(v_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  DELETE FROM public.ad_agency_service_packages WHERE id = p_package_id;

  RETURN jsonb_build_object('success', true, 'deleted_id', p_package_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.delete_ad_agency_package(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_ad_agency_offers_profile(
  p_agency_id uuid,
  p_headline text,
  p_intro text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_headline text := NULLIF(left(btrim(COALESCE(p_headline, '')), 160), '');
  v_intro text := NULLIF(left(btrim(COALESCE(p_intro, '')), 1000), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.agencies
  SET offers_headline = v_headline,
      offers_intro = v_intro,
      updated_at = now()
  WHERE id = p_agency_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offers_headline', v_headline,
    'offers_intro', v_intro
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_ad_agency_offers_profile(uuid, text, text) TO authenticated;

-- =========================================================================
-- 4. Update offers_path in get_business_page_detail & list_advertising_agencies_for_creators
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text, p_access_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_affiliated_agency jsonb := NULL;
  v_agency public.agencies%rowtype;
  v_agency_owner public.profiles%rowtype;
  v_mod public.business_page_moderators%rowtype;
  v_is_owner boolean := false;
  v_viewer_role text := NULL;
  v_is_following boolean := false;
  v_active_verified boolean := false;
  v_can_renew boolean := false;
  v_mods_count integer := 0;
  v_unread_count integer := 0;
  v_visitor_unread_count integer := 0;
  v_can_publish boolean := false;
  v_can_reply boolean := false;
  v_can_analytics boolean := false;
  v_can_edit boolean := false;
  v_can_team boolean := false;
  v_has_private_access boolean := false;
  v_clean_token text := NULLIF(btrim(COALESCE(p_access_token, '')), '');
  v_page_json jsonb;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (
      bp.is_active = true
      OR bp.owner_user_id = v_uid
      OR COALESCE(public.is_admin(v_uid), false)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = v_uid
    ) INTO v_is_following;

    v_is_owner := (v_uid = v_page.owner_user_id);

    IF v_is_owner THEN
      v_viewer_role := 'owner';
      v_can_publish := true;
      v_can_reply := true;
      v_can_analytics := true;
      v_can_edit := true;
      v_can_team := true;
    ELSE
      SELECT * INTO v_mod
      FROM public.business_page_moderators m
      WHERE m.page_id = v_page.id AND m.user_id = v_uid;

      IF FOUND THEN
        v_viewer_role := v_mod.role;
        v_can_publish := (v_mod.role = 'admin' OR v_mod.can_publish);
        v_can_reply := (v_mod.role = 'admin' OR v_mod.can_reply_messages);
        v_can_analytics := (v_mod.role = 'admin' OR v_mod.can_view_analytics);
        v_can_edit := (v_mod.role = 'admin' OR v_mod.can_edit_page);
        v_can_team := (v_mod.role = 'admin');
      END IF;
    END IF;
  END IF;

  IF COALESCE(v_page.is_unlisted, false) = true THEN
    v_has_private_access := (
      v_is_owner
      OR (v_viewer_role IS NOT NULL)
      OR COALESCE(public.is_admin(v_uid), false)
      OR (v_clean_token IS NOT NULL AND v_clean_token = v_page.private_access_token)
      OR (
        v_uid IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.business_page_ownership_transfers tr
          WHERE tr.page_id = v_page.id AND tr.to_user_id = v_uid AND tr.status = 'pending'
        )
      )
      OR (
        v_uid IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.business_page_digital_products dp
          WHERE dp.page_id = v_page.id AND dp.target_buyer_user_id = v_uid AND dp.is_active = true
        )
      )
    );

    IF NOT v_has_private_access THEN
      RETURN jsonb_build_object('success', false, 'error', 'business_page_private');
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr WHERE pr.id = v_page.owner_user_id;

  IF v_page.affiliated_agency_id IS NOT NULL THEN
    SELECT * INTO v_agency
    FROM public.agencies a
    WHERE a.id = v_page.affiliated_agency_id
      AND a.is_active = true
      AND a.banned_at IS NULL
    LIMIT 1;

    IF FOUND THEN
      SELECT * INTO v_agency_owner FROM public.profiles WHERE id = v_agency.owner_user_id;

      v_affiliated_agency := jsonb_build_object(
        'id', v_agency.id,
        'name', v_agency.name,
        'logo_url', v_agency.logo_url,
        'agency_code', v_agency.agency_code,
        'tagline', v_agency.tagline,
        'owner_user_id', v_agency.owner_user_id,
        'owner_name', v_agency_owner.name,
        'owner_profile_id', v_agency_owner.profile_id,
        'owner_avatar_url', v_agency_owner.avatar_url,
        'offers_path', '/ad-agency/offers/' || COALESCE(NULLIF(btrim(v_agency.agency_code), ''), v_agency.id::text)
      );
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_mods_count
  FROM public.business_page_moderators m
  WHERE m.page_id = v_page.id;

  IF v_can_reply THEN
    SELECT COALESCE(sum(t.unread_by_page), 0)::integer INTO v_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id AND COALESCE(t.is_archived, false) = false;
  ELSIF v_uid IS NOT NULL THEN
    SELECT COALESCE(t.unread_by_visitor, 0)::integer INTO v_visitor_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id
      AND t.visitor_user_id = v_uid
      AND COALESCE(t.is_archived, false) = false
    LIMIT 1;
  END IF;

  v_active_verified := (COALESCE(v_page.is_verified, false) AND (v_page.verified_until IS NULL OR v_page.verified_until > now()));
  v_can_renew := (
    (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NOT NULL)
    OR (NOT v_active_verified AND v_page.verified_until IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM public.kyc_verification_requests kr
      WHERE kr.business_page_id = v_page.id AND kr.status = 'approved'
    )
  );

  v_page_json := CASE
    WHEN v_can_edit OR COALESCE(public.is_admin(v_uid), false) THEN to_jsonb(v_page)
    ELSE (to_jsonb(v_page) - 'private_access_token')
  END;

  RETURN jsonb_build_object(
    'success', true,
    'page', v_page_json || jsonb_build_object(
      'is_verified', v_active_verified,
      'raw_is_verified', COALESCE(v_page.is_verified, false),
      'is_permanent_verification', (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL),
      'can_renew_verification', v_can_renew,
      'owner', v_owner,
      'affiliated_agency', v_affiliated_agency,
      'is_following', v_is_following,
      'is_owner', v_is_owner,
      'is_manager', (v_viewer_role IS NOT NULL),
      'viewer_role', v_viewer_role,
      'viewer_permissions', jsonb_build_object(
        'can_publish', v_can_publish,
        'can_reply_messages', v_can_reply,
        'can_view_analytics', v_can_analytics,
        'can_edit_page', v_can_edit,
        'can_manage_team', v_can_team
      ),
      'moderators_count', v_mods_count,
      'unread_messages_count', v_unread_count,
      'visitor_unread_count', COALESCE(v_visitor_unread_count, 0)
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_advertising_agencies_for_creators(p_search text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_q text := btrim(COALESCE(p_search, ''));
  v_esc text := regexp_replace(v_q, '([%_\\])', '\\\1', 'g');
  v_items jsonb := '[]'::jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'logo_url', a.logo_url,
      'tagline', a.tagline,
      'country_code', a.country_code,
      'agency_code', a.agency_code,
      'owner_user_id', a.owner_user_id,
      'owner_name', ao.name,
      'offers_path', '/ad-agency/offers/' || COALESCE(NULLIF(btrim(a.agency_code), ''), a.id::text)
    ) AS row_obj
    FROM public.agencies a
    LEFT JOIN public.profiles ao ON ao.id = a.owner_user_id
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND (
        COALESCE(a.supports_ad_agency, false) = true
        OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
      )
      AND (
        v_q = ''
        OR a.name ILIKE '%' || v_esc || '%' ESCAPE '\'
        OR COALESCE(a.agency_code, '') = v_q
      )
    ORDER BY a.created_at DESC
    LIMIT 40
  ) sub;

  RETURN jsonb_build_object('success', true, 'agencies', v_items);
END;
$function$;

-- =========================================================================
-- 5. Pre-fill Zenith plus (078461) offers profile & 4 client-friendly packages
-- =========================================================================
DO $$
DECLARE
  v_zenith_id uuid := '5b8220b9-d317-436c-8e27-b28f58cb3310';
  v_owner_id uuid;
  v_pkg_count integer := 0;
BEGIN
  SELECT owner_user_id INTO v_owner_id
  FROM public.agencies
  WHERE id = v_zenith_id;

  IF v_owner_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.agencies
  SET offers_headline = 'حلول تسويق وإعلان متكاملة لنمو علامتك التجارية على فامو',
      offers_intro = 'تساعدك وكالة Zenith plus على إطلاق حملاتك الإعلانية، تصميم محتواك الرقمي، تجهيز مساحة أعمالك ومتجرك الرقمي، والتعاون مع المشاهير والمذيعين بنظام حماية مالية كامل عبر كروت الترويج الآمنة (Promo Cards) والضمان المالي (Escrow) داخل منصة فامو.',
      updated_at = now()
  WHERE id = v_zenith_id;

  SELECT count(*)::integer INTO v_pkg_count
  FROM public.ad_agency_service_packages
  WHERE agency_id = v_zenith_id;

  IF v_pkg_count = 0 THEN
    INSERT INTO public.ad_agency_service_packages (
      agency_id, title, category, tagline, description, features,
      price_coins, price_label, delivery_time, is_featured, is_active, sort_order, created_by
    ) VALUES
    (
      v_zenith_id,
      'باقة إطلاق وإدارة الحملات الإعلانية',
      'campaign_management',
      'استهداف ذكي وتقارير أداء واضحة طوال مدة الحملة',
      'ندير حملتك الإعلانية بالكامل من اختيار الصيغة الإعلانية والاستهداف الجغرافي وحتى متابعة النتائج وتحسين الوصول — ويتم الدفع بأمان عبر كرت الترويج المقفول لحسابك فقط.',
      '["اختيار الصيغة الأنسب (منشور مروّج، غرفة صوتية/بث مباشر، بانر، أو كاروسيل)","ضبط الاستهداف الجغرافي والجمهور المستهدف داخل فامو","صرف ميزانيتك حصرياً عبر Promo Card مملوك لك مع إمكانية استرداد المتبقي","تقرير أداء واضح للمشاهدات والنقرات في نهاية الحملة"]'::jsonb,
      15000,
      'تبدأ من 15,000 عملة',
      '24 - 48 ساعة للتجهيز والإطلاق',
      true,
      true,
      1,
      v_owner_id
    ),
    (
      v_zenith_id,
      'باقة التصميم الإبداعي والمحتوى الإعلاني',
      'creative_design',
      'تصاميم جذابة جاهزة للحملات ومساحات الأعمال',
      'يقدّم مصممو الوكالة المعتمدون تصاميم احترافية وبانرات وهوية بصرية متكاملة لحسابك أو حملاتك الإعلانية، مع تحديد السعر مباشرةً حسب حجم المشروع والاتفاق معك.',
      '["تصميم بانرات وبطاقات كاروسيل احترافية متوافقة مع فامو","إعداد نصوص إعلانية وصياغة جذابة تزيد التفاعل","تعديلات مرنة حتى اعتماد التصميم النهائي","سعر التصميم يُحدَّد بشفافية مع المصمم حسب المتطلبات"]'::jsonb,
      NULL,
      'سعر مخصّص حسب الطلب',
      '2 - 4 أيام عمل',
      false,
      true,
      2,
      v_owner_id
    ),
    (
      v_zenith_id,
      'باقة تأسيس وتجهيز مساحة الأعمال والمتجر الرقمي',
      'business_space_setup',
      'حوّل فكرتك إلى مساحة أعمال معتمدة جاهزة للبيع',
      'نساعدك في بناء مساحة عمل احترافية داخل فامو، تنظيم معرض الأعمال (Portfolio)، تفعيل واعتماد المتجر الرقمي، وتجهيز أولى منتجاتك الرقمية لاستقبال الطلبات فوراً.',
      '["تجهيز وتنسيق مساحة الأعمال والوصف التسويقي","تنظيم معرض الأعمال والنماذج الإبداعية لعرض جودتك","دعم مراجعة واعتماد تفعيل المتجر الرقمي عبر الوكالة","تجهيز خطة إطلاق وأول منشورات تعريفية للعملاء"]'::jsonb,
      NULL,
      'سعر مخصّص حسب حجم المساحة',
      '3 - 5 أيام عمل',
      false,
      true,
      3,
      v_owner_id
    ),
    (
      v_zenith_id,
      'باقة رعاية المشاهير والمذيعين (Escrow)',
      'influencer_collab',
      'تعاون آمن ومضمون مع أبرز المبدعين ومذيعي الغرف والبث',
      'نربط علامتك التجارية بأفضل صناع المحتوى والمذيعين المناسبين لجمهورك عبر عقود رعاية محمية بنظام الضمان المالي (Escrow)، حيث لا تُصرف الميزانية إلا بعد تسليم العمل واعتماده.',
      '["ترشيح أفضل المبدعين والمذيعين المتوافقين مع نشاطك","صياغة اتفاق رعاية واضح (بث مباشر، غرفة صوتية، أو منشور)","حجز الميزانية بأمان بنظام الضمان المالي (Escrow) حتى التسليم","رسوم منصة شفافة 15% فقط — والباقي للمبدع والوكالة حسب الاتفاق"]'::jsonb,
      5000,
      'تبدأ من 5,000 عملة',
      'حسب الاتفاق وموعد التنفيذ',
      true,
      true,
      4,
      v_owner_id
    );
  END IF;
END $$;

COMMIT;

-- Business Space Privacy / Unlisted Mode (`is_unlisted` + `private_access_token`)
-- Allows page designers to hide draft/private Spaces from public directory/search
-- and share via private preview link (?access=...) or direct ownership transfer / client invites.

ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS is_unlisted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS private_access_token text NOT NULL DEFAULT left(replace(gen_random_uuid()::text, '-', ''), 20);

UPDATE public.business_pages
SET private_access_token = left(replace(gen_random_uuid()::text, '-', ''), 20)
WHERE NULLIF(btrim(COALESCE(private_access_token, '')), '') IS NULL;

-- ---------------------------------------------------------------------------
-- 1. Update `list_business_pages` to hide `is_unlisted` Spaces from public browse
--    while keeping them visible to owners, moderators, and admins in My Spaces
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_business_pages(
  p_owner_id uuid DEFAULT NULL::uuid,
  p_category text DEFAULT NULL::text,
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 30,
  p_following_only boolean DEFAULT false,
  p_country_code text DEFAULT NULL::text,
  p_city text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY active_verified DESC, followers_count DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())) AS active_verified,
      bp.followers_count,
      bp.created_at,
      (
        CASE
          WHEN auth.uid() IS NOT NULL AND (
            bp.owner_user_id = auth.uid()
            OR COALESCE(public.is_admin(auth.uid()), false)
            OR public.business_page_can_manage(bp.id, auth.uid(), 'edit')
          ) THEN to_jsonb(bp)
          ELSE (to_jsonb(bp) - 'private_access_token')
        END
      ) || jsonb_build_object(
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'raw_is_verified', COALESCE(bp.is_verified, false),
        'owner', jsonb_build_object('id', pr.id, 'profile_id', pr.profile_id, 'name', pr.name, 'avatar_url', pr.avatar_url),
        'is_following', (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.business_page_followers f WHERE f.page_id = bp.id AND f.user_id = auth.uid())),
        'is_manager', (auth.uid() IS NOT NULL AND public.business_page_can_manage(bp.id, auth.uid(), 'any')),
        'viewer_role', CASE
          WHEN auth.uid() IS NULL THEN NULL
          WHEN bp.owner_user_id = auth.uid() THEN 'owner'
          ELSE (SELECT m.role FROM public.business_page_moderators m WHERE m.page_id = bp.id AND m.user_id = auth.uid() LIMIT 1)
        END
      ) AS row_json
    FROM public.business_pages bp
    JOIN public.profiles pr ON pr.id = bp.owner_user_id
    WHERE (
      bp.is_active = true
      OR (p_owner_id IS NOT NULL AND (bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false)))
    )
      AND (
        COALESCE(bp.is_unlisted, false) = false
        OR (
          p_owner_id IS NOT NULL
          AND auth.uid() IS NOT NULL
          AND (
            bp.owner_user_id = auth.uid()
            OR COALESCE(public.is_admin(auth.uid()), false)
            OR public.business_page_can_manage(bp.id, auth.uid(), 'any')
          )
        )
      )
      AND (
        p_owner_id IS NULL
        OR bp.owner_user_id = p_owner_id
        OR EXISTS (
          SELECT 1 FROM public.business_page_moderators m
          WHERE m.page_id = bp.id AND m.user_id = p_owner_id AND bp.is_active = true
        )
      )
      AND (p_category IS NULL OR p_category = '' OR p_category = 'all' OR bp.category = p_category)
      AND (p_country_code IS NULL OR btrim(p_country_code) = '' OR upper(COALESCE(bp.country_code, '')) = upper(btrim(p_country_code)))
      AND (p_city IS NULL OR btrim(p_city) = '' OR COALESCE(bp.city, '') ILIKE '%' || btrim(p_city) || '%')
      AND (
        NOT COALESCE(p_following_only, false)
        OR (
          auth.uid() IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.business_page_followers bf
            WHERE bf.page_id = bp.id AND bf.user_id = auth.uid()
          )
        )
      )
      AND (
        p_search IS NULL OR btrim(p_search) = '' OR
        bp.name ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.tagline, '') ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.city, '') ILIKE '%' || btrim(p_search) || '%'
      )
    ORDER BY active_verified DESC, bp.followers_count DESC, bp.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 30), 100))
  ) q;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Update `get_business_page_detail` to support optional `p_access_token`
--    and enforce unlisted privacy unless owner / manager / invited / token-holder
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_business_page_detail(text);
DROP FUNCTION IF EXISTS public.get_business_page_detail(text, text);

CREATE OR REPLACE FUNCTION public.get_business_page_detail(
  p_slug_or_id text,
  p_access_token text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_affiliated_agency jsonb := NULL;
  v_agency public.agencies%rowtype;
  v_agency_owner public.profiles%rowtype;
  v_agency_page_slug text := NULL;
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
      SELECT bp2.slug INTO v_agency_page_slug
      FROM public.business_pages bp2
      WHERE bp2.owner_user_id = v_agency.owner_user_id
        AND bp2.is_active = true
      ORDER BY bp2.is_verified DESC, bp2.created_at ASC
      LIMIT 1;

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
        'offers_path', CASE
          WHEN v_agency_page_slug IS NOT NULL THEN '/business/' || v_agency_page_slug
          ELSE '/ads?tab=delegations&agency=' || v_agency.id::text
        END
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

GRANT EXECUTE ON FUNCTION public.get_business_page_detail(text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Privacy Toggle / Preview Token Regeneration RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.owner_set_business_page_privacy(
  p_page_id uuid,
  p_is_unlisted boolean,
  p_regenerate_token boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit')
     AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.business_pages
  SET is_unlisted = COALESCE(p_is_unlisted, false),
      private_access_token = CASE
        WHEN COALESCE(p_regenerate_token, false) = true
          OR NULLIF(btrim(COALESCE(private_access_token, '')), '') IS NULL
          THEN left(replace(gen_random_uuid()::text, '-', ''), 20)
        ELSE private_access_token
      END,
      updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.owner_set_business_page_privacy(uuid, boolean, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Update `save_business_page` to support `is_unlisted`
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_category text := lower(btrim(COALESCE(p_payload->>'category', 'other')));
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
      logo_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''), logo_url),
      cover_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''), cover_url),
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
      NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''),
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
$function$;

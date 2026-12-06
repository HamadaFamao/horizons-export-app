-- Package 6.1A: Your Space Modular Suite
-- 1. Opt-in modules, weekly hours, booking config, reviews summary & sales counter on business_pages
-- 2. Universal Catalog / Menu (business_page_catalog_items)
-- 3. Multi-domain Internal Bookings & Appointments (business_page_bookings)
-- 4. Follower Coupons / Perks (business_page_coupons)
-- 5. Visitor Reviews & Ratings with Official Reply (business_page_reviews)
-- 6. Geo-filtered list_business_pages (DROP old 5-arg signature to avoid PostgREST PGRST203 overload)
-- 7. Space Post Pinning (toggle_business_page_pin_post)
-- 8. Upgrade accept_business_page_transfer_invite: Buyer pays Famo Coins -> Designer receives Gems (1 Coin = 1 Gem, 0% fee)

-- ---------------------------------------------------------------------------
-- 1. Columns on public.business_pages
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS enabled_modules jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS weekly_hours jsonb,
  ADD COLUMN IF NOT EXISTS booking_config jsonb NOT NULL DEFAULT '{"mode":"auto","services":[]}'::jsonb,
  ADD COLUMN IF NOT EXISTS rating_avg numeric(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reviews_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS digital_sales_coins_total bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
      cta_type = CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE cta_type END,
      cta_label = NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      cta_value = NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      enabled_modules = CASE WHEN p_payload ? 'enabled_modules' AND jsonb_typeof(p_payload->'enabled_modules') = 'object' THEN COALESCE(p_payload->'enabled_modules', '{}'::jsonb) ELSE enabled_modules END,
      weekly_hours = CASE WHEN p_payload ? 'weekly_hours' THEN p_payload->'weekly_hours' ELSE weekly_hours END,
      booking_config = CASE WHEN p_payload ? 'booking_config' AND jsonb_typeof(p_payload->'booking_config') = 'object' THEN COALESCE(p_payload->'booking_config', booking_config) ELSE booking_config END,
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
      menu_url, booking_url, directions_url,
      cta_type, cta_label, cta_value,
      enabled_modules, weekly_hours, booking_config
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
      CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE 'chat' END,
      NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      CASE WHEN p_payload ? 'enabled_modules' AND jsonb_typeof(p_payload->'enabled_modules') = 'object' THEN p_payload->'enabled_modules' ELSE '{}'::jsonb END,
      CASE WHEN p_payload ? 'weekly_hours' THEN p_payload->'weekly_hours' ELSE NULL END,
      CASE WHEN p_payload ? 'booking_config' AND jsonb_typeof(p_payload->'booking_config') = 'object' THEN p_payload->'booking_config' ELSE '{"mode":"auto","services":[]}'::jsonb END
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.update_business_page_modules(
  p_page_id uuid,
  p_enabled_modules jsonb,
  p_weekly_hours jsonb DEFAULT NULL,
  p_booking_config jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.business_pages SET
    enabled_modules = COALESCE(p_enabled_modules, '{}'::jsonb),
    weekly_hours = CASE WHEN p_weekly_hours IS NOT NULL THEN p_weekly_hours ELSE weekly_hours END,
    booking_config = CASE WHEN p_booking_config IS NOT NULL THEN p_booking_config ELSE booking_config END,
    updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$$;

-- Drop old 5-arg signature cleanly before replacing with 7-arg geo-filtered signature
DROP FUNCTION IF EXISTS public.list_business_pages(uuid, text, text, integer, boolean);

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
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY active_verified DESC, followers_count DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())) AS active_verified,
      bp.followers_count,
      bp.created_at,
      to_jsonb(bp) || jsonb_build_object(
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
$$;

-- ---------------------------------------------------------------------------
-- 2. Universal Catalog / Menu (business_page_catalog_items)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  section_name text NOT NULL DEFAULT 'General',
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  description text,
  price numeric(12,2),
  currency text NOT NULL DEFAULT 'USD',
  image_url text,
  badge text,
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_catalog_page_order
  ON public.business_page_catalog_items (page_id, section_name, sort_order, created_at);

ALTER TABLE public.business_page_catalog_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_catalog_select_policy ON public.business_page_catalog_items;
CREATE POLICY bp_catalog_select_policy
  ON public.business_page_catalog_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = page_id AND (bp.is_active = true OR public.business_page_can_manage(page_id, auth.uid(), 'any'))
    )
  );

CREATE OR REPLACE FUNCTION public.list_business_page_catalog_items(p_page_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'success', true,
    'items', COALESCE(
      jsonb_agg(to_jsonb(c) ORDER BY c.sort_order ASC, c.created_at ASC),
      '[]'::jsonb
    )
  )
  FROM public.business_page_catalog_items c
  WHERE c.page_id = p_page_id;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_catalog_item(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_section text := COALESCE(NULLIF(btrim(COALESCE(p_payload->>'section_name', '')), ''), 'General');
  v_currency text := upper(COALESCE(NULLIF(left(btrim(COALESCE(p_payload->>'currency', '')), 6), ''), 'USD'));
  v_price numeric := CASE WHEN NULLIF(btrim(COALESCE(p_payload->>'price', '')), '') IS NULL THEN NULL ELSE GREATEST(0, (p_payload->>'price')::numeric) END;
  v_badge text := NULLIF(btrim(COALESCE(p_payload->>'badge', '')), '');
  v_saved public.business_page_catalog_items%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT (public.business_page_can_manage(p_page_id, v_uid, 'edit') OR public.business_page_can_manage(p_page_id, v_uid, 'publish')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_item_name');
  END IF;

  IF v_item_id IS NOT NULL THEN
    UPDATE public.business_page_catalog_items SET
      section_name = left(v_section, 60),
      name = v_name,
      description = NULLIF(left(btrim(COALESCE(p_payload->>'description', '')), 500), ''),
      price = v_price,
      currency = v_currency,
      image_url = CASE WHEN p_payload ? 'image_url' THEN NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), '') ELSE image_url END,
      badge = left(v_badge, 30),
      is_available = COALESCE((p_payload->>'is_available')::boolean, true),
      sort_order = COALESCE((p_payload->>'sort_order')::integer, sort_order),
      updated_at = now()
    WHERE id = v_item_id AND page_id = p_page_id
    RETURNING * INTO v_saved;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'item_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_catalog_items (
      page_id, section_name, name, description, price, currency, image_url, badge, is_available, sort_order
    )
    VALUES (
      p_page_id,
      left(v_section, 60),
      v_name,
      NULLIF(left(btrim(COALESCE(p_payload->>'description', '')), 500), ''),
      v_price,
      v_currency,
      NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), ''),
      left(v_badge, 30),
      COALESCE((p_payload->>'is_available')::boolean, true),
      COALESCE((p_payload->>'sort_order')::integer, 0)
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'item', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_business_page_catalog_item(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT page_id INTO v_page_id FROM public.business_page_catalog_items WHERE id = p_item_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'item_not_found');
  END IF;
  IF NOT (public.business_page_can_manage(v_page_id, v_uid, 'edit') OR public.business_page_can_manage(v_page_id, v_uid, 'publish')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  DELETE FROM public.business_page_catalog_items WHERE id = p_item_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Multi-Domain Bookings & Appointments (business_page_bookings)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_type text NOT NULL DEFAULT 'appointment' CHECK (booking_type IN ('table', 'appointment', 'visit')),
  service_name text,
  requested_date date NOT NULL,
  requested_time text NOT NULL,
  party_size integer NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 50),
  customer_name text NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 1 AND 80),
  customer_phone text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled')),
  manager_reply text,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_bookings_page_recent
  ON public.business_page_bookings (page_id, status, requested_date ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bp_bookings_user
  ON public.business_page_bookings (user_id, created_at DESC);

ALTER TABLE public.business_page_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_bookings_select_policy ON public.business_page_bookings;
CREATE POLICY bp_bookings_select_policy
  ON public.business_page_bookings
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.business_page_can_manage(page_id, auth.uid(), 'messages')
    OR public.business_page_can_manage(page_id, auth.uid(), 'edit')
  );

CREATE OR REPLACE FUNCTION public.create_business_page_booking(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_type text := lower(COALESCE(NULLIF(btrim(COALESCE(p_payload->>'booking_type', '')), ''), 'appointment'));
  v_date date;
  v_time text := btrim(COALESCE(p_payload->>'requested_time', ''));
  v_name text := btrim(COALESCE(p_payload->>'customer_name', ''));
  v_party integer := GREATEST(1, LEAST(50, COALESCE((p_payload->>'party_size')::integer, 1)));
  v_saved public.business_page_bookings%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_type NOT IN ('table', 'appointment', 'visit') THEN
    v_type := 'appointment';
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF COALESCE((v_page.enabled_modules->>'booking')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'booking_module_disabled');
  END IF;
  IF NULLIF(btrim(COALESCE(p_payload->>'requested_date', '')), '') IS NULL OR v_time = '' OR v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'booking_fields_required');
  END IF;

  v_date := (p_payload->>'requested_date')::date;

  INSERT INTO public.business_page_bookings (
    page_id, user_id, booking_type, service_name, requested_date, requested_time,
    party_size, customer_name, customer_phone, notes
  )
  VALUES (
    p_page_id,
    v_uid,
    v_type,
    NULLIF(left(btrim(COALESCE(p_payload->>'service_name', '')), 100), ''),
    v_date,
    left(v_time, 20),
    v_party,
    left(v_name, 80),
    NULLIF(left(btrim(COALESCE(p_payload->>'customer_phone', '')), 40), ''),
    NULLIF(left(btrim(COALESCE(p_payload->>'notes', '')), 400), '')
  )
  RETURNING * INTO v_saved;

  IF v_page.owner_user_id <> v_uid THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_page.owner_user_id,
      'system_notice',
      'business_page_booking',
      'New Booking Request: ' || v_page.name,
      left(v_name, 50) || ' requested a booking on ' || v_date::text || ' at ' || left(v_time, 16) || '.'
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'booking', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.list_business_page_bookings(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_manager boolean := false;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'bookings', '[]'::jsonb);
  END IF;

  v_is_manager := (
    public.business_page_can_manage(p_page_id, v_uid, 'messages')
    OR public.business_page_can_manage(p_page_id, v_uid, 'edit')
  );

  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(b) || jsonb_build_object(
        'user_profile', jsonb_build_object(
          'id', pr.id,
          'profile_id', pr.profile_id,
          'name', pr.name,
          'avatar_url', pr.avatar_url
        )
      )
      ORDER BY CASE WHEN b.status = 'pending' THEN 0 ELSE 1 END, b.requested_date ASC, b.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.business_page_bookings b
  JOIN public.profiles pr ON pr.id = b.user_id
  WHERE b.page_id = p_page_id
    AND (v_is_manager OR b.user_id = v_uid);

  RETURN jsonb_build_object('success', true, 'bookings', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_business_page_booking(
  p_booking_id uuid,
  p_status text,
  p_reply text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_booking public.business_page_bookings%rowtype;
  v_next text := lower(btrim(COALESCE(p_status, '')));
  v_is_manager boolean := false;
  v_page_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_booking FROM public.business_page_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'booking_not_found');
  END IF;

  v_is_manager := (
    public.business_page_can_manage(v_booking.page_id, v_uid, 'messages')
    OR public.business_page_can_manage(v_booking.page_id, v_uid, 'edit')
  );

  IF v_next = 'cancelled' THEN
    IF v_booking.user_id <> v_uid AND NOT v_is_manager THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
  ELSIF v_next IN ('confirmed', 'declined') THEN
    IF NOT v_is_manager THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_status');
  END IF;

  UPDATE public.business_page_bookings SET
    status = v_next,
    manager_reply = CASE WHEN p_reply IS NOT NULL THEN NULLIF(left(btrim(p_reply), 300), '') ELSE manager_reply END,
    responded_at = now()
  WHERE id = p_booking_id
  RETURNING * INTO v_booking;

  IF v_next IN ('confirmed', 'declined') AND v_booking.user_id <> v_uid THEN
    SELECT name INTO v_page_name FROM public.business_pages WHERE id = v_booking.page_id;
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_booking.user_id,
      'system_notice',
      'business_page_booking',
      CASE WHEN v_next = 'confirmed' THEN 'Booking Confirmed: ' ELSE 'Booking Update: ' END || COALESCE(v_page_name, 'Space'),
      'Your booking on ' || v_booking.requested_date::text || ' (' || v_booking.requested_time || ') was ' || v_next || '.' ||
        COALESCE(' Note: ' || v_booking.manager_reply, '')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'booking', to_jsonb(v_booking));
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Follower Coupons & Perks (business_page_coupons)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 100),
  description text,
  code text NOT NULL CHECK (char_length(btrim(code)) BETWEEN 2 AND 40),
  discount_label text,
  expires_at timestamptz,
  followers_only boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_coupons_page ON public.business_page_coupons (page_id, is_active, created_at DESC);

ALTER TABLE public.business_page_coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_coupons_select_policy ON public.business_page_coupons;
CREATE POLICY bp_coupons_select_policy
  ON public.business_page_coupons
  FOR SELECT
  USING (
    (is_active = true AND (expires_at IS NULL OR expires_at > now()))
    OR (auth.uid() IS NOT NULL AND public.business_page_can_manage(page_id, auth.uid(), 'any'))
  );

CREATE OR REPLACE FUNCTION public.list_business_page_coupons(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_manager boolean := false;
  v_is_follower boolean := false;
  v_rows jsonb;
BEGIN
  v_is_manager := (v_uid IS NOT NULL AND public.business_page_can_manage(p_page_id, v_uid, 'any'));
  v_is_follower := (
    v_uid IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.business_page_followers f WHERE f.page_id = p_page_id AND f.user_id = v_uid
    )
  );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'page_id', c.page_id,
        'title', c.title,
        'description', c.description,
        'discount_label', c.discount_label,
        'expires_at', c.expires_at,
        'followers_only', c.followers_only,
        'is_active', c.is_active,
        'created_at', c.created_at,
        'is_unlocked', (NOT c.followers_only OR v_is_manager OR v_is_follower),
        'code', CASE WHEN (NOT c.followers_only OR v_is_manager OR v_is_follower) THEN c.code ELSE NULL END
      )
      ORDER BY c.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.business_page_coupons c
  WHERE c.page_id = p_page_id
    AND (
      v_is_manager
      OR (c.is_active = true AND (c.expires_at IS NULL OR c.expires_at > now()))
    );

  RETURN jsonb_build_object('success', true, 'coupons', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_coupon(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_coupon_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_code text := upper(btrim(COALESCE(p_payload->>'code', '')));
  v_expires timestamptz := CASE WHEN NULLIF(btrim(COALESCE(p_payload->>'expires_at', '')), '') IS NULL THEN NULL ELSE (p_payload->>'expires_at')::timestamptz END;
  v_saved public.business_page_coupons%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT (public.business_page_can_manage(p_page_id, v_uid, 'edit') OR public.business_page_can_manage(p_page_id, v_uid, 'publish')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF char_length(v_title) < 2 OR char_length(v_code) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_coupon_fields');
  END IF;

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.business_page_coupons SET
      title = left(v_title, 100),
      description = NULLIF(left(btrim(COALESCE(p_payload->>'description', '')), 300), ''),
      code = left(v_code, 40),
      discount_label = NULLIF(left(btrim(COALESCE(p_payload->>'discount_label', '')), 40), ''),
      expires_at = v_expires,
      followers_only = COALESCE((p_payload->>'followers_only')::boolean, true),
      is_active = COALESCE((p_payload->>'is_active')::boolean, true)
    WHERE id = v_coupon_id AND page_id = p_page_id
    RETURNING * INTO v_saved;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'coupon_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_coupons (
      page_id, title, description, code, discount_label, expires_at, followers_only, is_active
    )
    VALUES (
      p_page_id,
      left(v_title, 100),
      NULLIF(left(btrim(COALESCE(p_payload->>'description', '')), 300), ''),
      left(v_code, 40),
      NULLIF(left(btrim(COALESCE(p_payload->>'discount_label', '')), 40), ''),
      v_expires,
      COALESCE((p_payload->>'followers_only')::boolean, true),
      COALESCE((p_payload->>'is_active')::boolean, true)
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'coupon', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_business_page_coupon(p_coupon_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT page_id INTO v_page_id FROM public.business_page_coupons WHERE id = p_coupon_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'coupon_not_found');
  END IF;
  IF NOT (public.business_page_can_manage(v_page_id, v_uid, 'edit') OR public.business_page_can_manage(v_page_id, v_uid, 'publish')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  DELETE FROM public.business_page_coupons WHERE id = p_coupon_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Reviews & Ratings with Official Reply (business_page_reviews)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  owner_reply text,
  owner_replied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bp_reviews_page ON public.business_page_reviews (page_id, created_at DESC);

ALTER TABLE public.business_page_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_reviews_select_policy ON public.business_page_reviews;
CREATE POLICY bp_reviews_select_policy
  ON public.business_page_reviews
  FOR SELECT
  USING (true);

CREATE OR REPLACE FUNCTION public.list_business_page_reviews(
  p_page_id uuid,
  p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
  v_avg numeric(3,2);
  v_cnt integer;
  v_my jsonb := NULL;
BEGIN
  SELECT
    COALESCE(round(avg(r.rating)::numeric, 2), 0)::numeric(3,2),
    count(*)::integer
  INTO v_avg, v_cnt
  FROM public.business_page_reviews r
  WHERE r.page_id = p_page_id;

  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(r) || jsonb_build_object(
        'reviewer', jsonb_build_object(
          'id', pr.id,
          'profile_id', pr.profile_id,
          'name', pr.name,
          'avatar_url', pr.avatar_url,
          'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
        )
      )
      ORDER BY r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT * FROM public.business_page_reviews
    WHERE page_id = p_page_id
    ORDER BY created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 40), 100))
  ) r
  JOIN public.profiles pr ON pr.id = r.user_id;

  IF v_uid IS NOT NULL THEN
    SELECT to_jsonb(r) INTO v_my
    FROM public.business_page_reviews r
    WHERE r.page_id = p_page_id AND r.user_id = v_uid
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'rating_avg', v_avg,
    'reviews_count', v_cnt,
    'reviews', v_rows,
    'my_review', v_my
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_review(
  p_page_id uuid,
  p_rating integer,
  p_comment text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_saved public.business_page_reviews%rowtype;
  v_avg numeric(3,2);
  v_cnt integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rating');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_page.owner_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_cannot_review_own_space');
  END IF;
  IF COALESCE((v_page.enabled_modules->>'reviews')::boolean, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'reviews_module_disabled');
  END IF;

  INSERT INTO public.business_page_reviews (page_id, user_id, rating, comment)
  VALUES (
    p_page_id,
    v_uid,
    p_rating,
    NULLIF(left(btrim(COALESCE(p_comment, '')), 600), '')
  )
  ON CONFLICT (page_id, user_id) DO UPDATE SET
    rating = EXCLUDED.rating,
    comment = EXCLUDED.comment,
    updated_at = now()
  RETURNING * INTO v_saved;

  SELECT
    COALESCE(round(avg(rating)::numeric, 2), 0)::numeric(3,2),
    count(*)::integer
  INTO v_avg, v_cnt
  FROM public.business_page_reviews
  WHERE page_id = p_page_id;

  UPDATE public.business_pages
  SET rating_avg = v_avg, reviews_count = v_cnt, updated_at = now()
  WHERE id = p_page_id;

  RETURN jsonb_build_object('success', true, 'review', to_jsonb(v_saved), 'rating_avg', v_avg, 'reviews_count', v_cnt);
END;
$$;

CREATE OR REPLACE FUNCTION public.reply_business_page_review(p_review_id uuid, p_reply text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rev public.business_page_reviews%rowtype;
  v_reply text := btrim(COALESCE(p_reply, ''));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_rev FROM public.business_page_reviews WHERE id = p_review_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'review_not_found');
  END IF;
  IF NOT (public.business_page_can_manage(v_rev.page_id, v_uid, 'messages') OR public.business_page_can_manage(v_rev.page_id, v_uid, 'edit')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF char_length(v_reply) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'reply_required');
  END IF;

  UPDATE public.business_page_reviews
  SET owner_reply = left(v_reply, 600), owner_replied_at = now(), updated_at = now()
  WHERE id = p_review_id
  RETURNING * INTO v_rev;

  RETURN jsonb_build_object('success', true, 'review', to_jsonb(v_rev));
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_business_page_review(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rev public.business_page_reviews%rowtype;
  v_avg numeric(3,2);
  v_cnt integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_rev FROM public.business_page_reviews WHERE id = p_review_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'review_not_found');
  END IF;
  IF v_rev.user_id <> v_uid AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  DELETE FROM public.business_page_reviews WHERE id = p_review_id;

  SELECT
    COALESCE(round(avg(rating)::numeric, 2), 0)::numeric(3,2),
    count(*)::integer
  INTO v_avg, v_cnt
  FROM public.business_page_reviews
  WHERE page_id = v_rev.page_id;

  UPDATE public.business_pages
  SET rating_avg = v_avg, reviews_count = v_cnt, updated_at = now()
  WHERE id = v_rev.page_id;

  RETURN jsonb_build_object('success', true, 'rating_avg', v_avg, 'reviews_count', v_cnt);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Pin / Unpin Space Post
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_business_page_pin_post(p_page_id uuid, p_post_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_currently_pinned boolean;
  v_next_pinned boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT (public.business_page_can_manage(p_page_id, v_uid, 'edit') OR public.business_page_can_manage(p_page_id, v_uid, 'publish')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT is_pinned INTO v_currently_pinned
  FROM public.posts
  WHERE id = p_post_id AND business_page_id = p_page_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  v_next_pinned := NOT COALESCE(v_currently_pinned, false);

  IF v_next_pinned THEN
    UPDATE public.posts
    SET is_pinned = false
    WHERE business_page_id = p_page_id AND id <> p_post_id AND is_pinned = true;
  END IF;

  UPDATE public.posts
  SET is_pinned = v_next_pinned
  WHERE id = p_post_id;

  RETURN jsonb_build_object('success', true, 'is_pinned', v_next_pinned);
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Upgrade Ownership Transfer: Buyer Pays Coins -> Designer Receives Gems (1 Coin = 1 Gem, 0% Fee)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_business_page_transfer_invite(
  p_transfer_id uuid,
  p_keep_previous_owner boolean DEFAULT false,
  p_mod_role text DEFAULT 'editor',
  p_can_publish boolean DEFAULT true,
  p_can_reply_messages boolean DEFAULT true,
  p_can_view_analytics boolean DEFAULT true,
  p_can_edit_page boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tr public.business_page_ownership_transfers%rowtype;
  v_page public.business_pages%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_role text := lower(btrim(COALESCE(p_mod_role, 'editor')));
  v_buyer_name text;
  v_coins_after integer := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_role NOT IN ('admin', 'editor', 'moderator') THEN
    v_role := 'editor';
  END IF;

  SELECT * INTO v_tr
  FROM public.business_page_ownership_transfers
  WHERE id = p_transfer_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_found');
  END IF;
  IF v_tr.to_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_tr.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_pending');
  END IF;
  IF v_tr.expires_at <= now() THEN
    UPDATE public.business_page_ownership_transfers
    SET status = 'expired', responded_at = now()
    WHERE id = p_transfer_id;
    RETURN jsonb_build_object('success', false, 'error', 'transfer_expired');
  END IF;

  SELECT * INTO v_page
  FROM public.business_pages
  WHERE id = v_tr.page_id FOR UPDATE;

  IF NOT FOUND OR v_page.owner_user_id <> v_tr.from_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'page_owner_changed');
  END IF;

  IF v_tr.price_coins > 0 THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_tr.from_user_id, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

    -- Deterministic lock ordering prevents deadlocks
    IF v_uid < v_tr.from_user_id THEN
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    END IF;

    IF COALESCE(v_buyer_wallet.coins, 0) < v_tr.price_coins THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_tr.price_coins,
        'current_coins', COALESCE(v_buyer_wallet.coins, 0)
      );
    END IF;

    -- Buyer pays in Coins
    UPDATE public.wallets
    SET coins = coins - v_tr.price_coins, updated_at = now()
    WHERE user_id = v_uid;

    -- Previous owner / designer receives Gems 1:1 (0% platform fee, directly withdrawable)
    UPDATE public.wallets
    SET gems = COALESCE(gems, 0) + v_tr.price_coins, updated_at = now()
    WHERE user_id = v_tr.from_user_id;

    v_coins_after := COALESCE(v_buyer_wallet.coins, 0) - v_tr.price_coins;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES
      (
        v_uid,
        'space_transfer_paid',
        -v_tr.price_coins,
        0,
        'Paid ' || v_tr.price_coins::text || ' Coins for Space ownership: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'seller_id', v_tr.from_user_id, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      ),
      (
        v_tr.from_user_id,
        'space_transfer_received_gems',
        0,
        v_tr.price_coins,
        'Received ' || v_tr.price_coins::text || ' Gems (1 Coin = 1 Gem, 0% fee) from Space transfer: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'buyer_id', v_uid, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      );
  END IF;

  -- Transfer ownership
  UPDATE public.business_pages
  SET owner_user_id = v_uid, updated_at = now()
  WHERE id = v_page.id;

  -- Remove new owner from moderators if present
  DELETE FROM public.business_page_moderators
  WHERE page_id = v_page.id AND user_id = v_uid;

  -- Buyer chooses whether previous designer stays as moderator or exits team
  IF COALESCE(p_keep_previous_owner, false) THEN
    INSERT INTO public.business_page_moderators (
      page_id, user_id, role, can_publish, can_reply_messages, can_view_analytics, can_edit_page, added_by
    )
    VALUES (
      v_page.id,
      v_tr.from_user_id,
      v_role,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_publish, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_reply_messages, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_view_analytics, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_edit_page, true) END,
      v_uid
    )
    ON CONFLICT (page_id, user_id) DO UPDATE SET
      role = EXCLUDED.role,
      can_publish = EXCLUDED.can_publish,
      can_reply_messages = EXCLUDED.can_reply_messages,
      can_view_analytics = EXCLUDED.can_view_analytics,
      can_edit_page = EXCLUDED.can_edit_page,
      added_by = v_uid,
      updated_at = now();
  ELSE
    DELETE FROM public.business_page_moderators
    WHERE page_id = v_page.id AND user_id = v_tr.from_user_id;
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET
    status = 'accepted',
    keep_previous_owner_as_mod = COALESCE(p_keep_previous_owner, false),
    previous_owner_role = CASE WHEN COALESCE(p_keep_previous_owner, false) THEN v_role ELSE NULL END,
    responded_at = now()
  WHERE id = p_transfer_id;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'New Owner') INTO v_buyer_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_tr.from_user_id,
    'system_notice',
    'business_page_transfer',
    'Ownership Transferred: ' || v_page.name,
    v_buyer_name || ' accepted ownership of "' || v_page.name || '"' ||
      CASE WHEN v_tr.price_coins > 0 THEN ' and ' || v_tr.price_coins::text || ' withdrawable Gems (1:1, 0% fee) were credited to your wallet.' ELSE '.' END
  );

  RETURN jsonb_build_object(
    'success', true,
    'page_id', v_page.id,
    'page_slug', v_page.slug,
    'coins_paid', v_tr.price_coins,
    'gems_credited', v_tr.price_coins,
    'coins_after', v_coins_after
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_business_page_modules(uuid, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_pages(uuid, text, text, integer, boolean, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_page_catalog_items(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_catalog_item(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_business_page_catalog_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_business_page_booking(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_page_bookings(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_business_page_booking(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_page_coupons(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_coupon(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_business_page_coupon(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_page_reviews(uuid, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_review(uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reply_business_page_review(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_business_page_review(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_business_page_pin_post(uuid, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_business_page_transfer_invite(uuid, boolean, text, boolean, boolean, boolean, boolean) TO authenticated;

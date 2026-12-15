-- Complete Business Space ("Your Space") Upgrade:
-- 1. Custom button/tab labels (`module_labels`), catalog image gallery (`catalog_gallery`), universal directions control (`hide_directions`)
-- 2. User search RPC returning UUID `id` (`search_business_space_users`) fixing Ownership Transfer, Moderators, & Custom Client orders
-- 3. Booking availability schedule & slot capacity enforcement (`get_business_page_booking_availability` + updated `create_business_page_booking`)
-- 4. Rich digital product showcase (`preview_gallery`, `preview_video_url`, `included_highlights`)
-- 5. Creator Portfolio + Dual-Channel Digital Seller Approval (Admin OR Ad Agency) + Affiliated Agency badge & link

-- ---------------------------------------------------------------------------
-- 1. Schema Extensions
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS module_labels jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS catalog_gallery jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS hide_directions boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS creator_portfolio jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS digital_seller_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS digital_seller_channel text,
  ADD COLUMN IF NOT EXISTS affiliated_agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS digital_seller_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS digital_seller_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS digital_seller_reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS digital_seller_note text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bp_digital_seller_status'
      AND conrelid = 'public.business_pages'::regclass
  ) THEN
    ALTER TABLE public.business_pages
      ADD CONSTRAINT chk_bp_digital_seller_status
      CHECK (digital_seller_status IN ('none', 'pending', 'approved', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_bp_digital_seller_channel'
      AND conrelid = 'public.business_pages'::regclass
  ) THEN
    ALTER TABLE public.business_pages
      ADD CONSTRAINT chk_bp_digital_seller_channel
      CHECK (digital_seller_channel IS NULL OR digital_seller_channel IN ('admin', 'ad_agency'));
  END IF;
END $$;

-- Backfill existing active Digital Stores so existing approved pages keep working cleanly
UPDATE public.business_pages bp
SET digital_seller_status = 'approved',
    digital_seller_channel = COALESCE(bp.digital_seller_channel, 'admin'),
    digital_seller_reviewed_at = COALESCE(bp.digital_seller_reviewed_at, now())
WHERE bp.digital_seller_status = 'none'
  AND (
    COALESCE((bp.enabled_modules->>'digital_store')::boolean, false) = true
    OR COALESCE(bp.digital_sales_coins_total, 0) > 0
    OR EXISTS (SELECT 1 FROM public.business_page_digital_products dp WHERE dp.page_id = bp.id)
  );

ALTER TABLE public.business_page_digital_products
  ADD COLUMN IF NOT EXISTS preview_gallery jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS preview_video_url text,
  ADD COLUMN IF NOT EXISTS included_highlights text[] NOT NULL DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_bp_digital_seller_status
  ON public.business_pages (digital_seller_status, affiliated_agency_id, digital_seller_requested_at DESC);

-- ---------------------------------------------------------------------------
-- 2. User Search RPC for Ownership Transfer, Moderators, & Custom Orders
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_business_space_users(
  p_query text DEFAULT '',
  p_limit integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'premium_id_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := btrim(COALESCE(p_query, ''));
  v_esc text;
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 12), 25));
  v_users jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated', 'users', '[]'::jsonb);
  END IF;

  IF v_q = '' THEN
    RETURN jsonb_build_object('success', true, 'users', '[]'::jsonb);
  END IF;

  v_esc := regexp_replace(v_q, '([%_\\])', '\\\1', 'g');

  SELECT COALESCE(jsonb_agg(u), '[]'::jsonb)
  INTO v_users
  FROM (
    SELECT
      p.id,
      p.profile_id,
      COALESCE(NULLIF(btrim(p.name), ''), 'Famo Member') AS name,
      p.avatar_url,
      (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) AS verified
    FROM public.profiles p
    WHERE COALESCE(p.is_blocked, false) = false
      AND (
        p.name ILIKE '%' || v_esc || '%' ESCAPE '\'
        OR p.profile_id::text = v_q
        OR EXISTS (
          SELECT 1
          FROM premium_id_private.leases l
          WHERE l.user_id = p.id
            AND l.number = v_q
            AND NOT l.suspended
            AND l.revoked_at IS NULL
            AND l.released_at IS NULL
            AND l.starts_at <= statement_timestamp()
            AND statement_timestamp() < l.expires_at
        )
      )
    ORDER BY
      (p.profile_id::text = v_q) DESC,
      (lower(COALESCE(p.name, '')) = lower(v_q)) DESC,
      p.last_seen DESC NULLS LAST,
      p.created_at DESC
    LIMIT v_limit
  ) u;

  RETURN jsonb_build_object('success', true, 'users', v_users);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.search_business_space_users(text, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Booking Availability & Slot Validation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_page_booking_availability(
  p_page_id uuid,
  p_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_page public.business_pages%rowtype;
  v_cfg jsonb;
  v_avail_enabled boolean := false;
  v_slot_min integer := 60;
  v_max_per_slot integer := 1;
  v_min_lead integer := 0;
  v_day_key text;
  v_day_cfg jsonb;
  v_open_str text;
  v_close_str text;
  v_open_min integer;
  v_close_min integer;
  v_cur integer;
  v_slot_time text;
  v_booked integer;
  v_blocked boolean := false;
  v_slots jsonb := '[]'::jsonb;
  v_now_cutoff timestamptz;
  v_slot_ts timestamptz;
  v_slot_available boolean;
BEGIN
  IF p_page_id IS NULL OR p_date IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_cfg := COALESCE(v_page.booking_config, '{}'::jsonb);
  v_avail_enabled := COALESCE((v_cfg->>'availability_enabled')::boolean, false);
  v_slot_min := GREATEST(15, LEAST(180, COALESCE(NULLIF(v_cfg->>'slot_duration_min', '')::integer, 60)));
  v_max_per_slot := GREATEST(1, LEAST(50, COALESCE(NULLIF(v_cfg->>'max_per_slot', '')::integer, 1)));
  v_min_lead := GREATEST(0, LEAST(72, COALESCE(NULLIF(v_cfg->>'min_lead_hours', '')::integer, 0)));

  IF p_date < current_date THEN
    RETURN jsonb_build_object(
      'success', true,
      'availability_enabled', v_avail_enabled,
      'is_open', false,
      'reason', 'date_in_past',
      'slot_duration_min', v_slot_min,
      'max_per_slot', v_max_per_slot,
      'slots', '[]'::jsonb
    );
  END IF;

  IF NOT v_avail_enabled THEN
    RETURN jsonb_build_object(
      'success', true,
      'availability_enabled', false,
      'is_open', true,
      'reason', NULL,
      'slot_duration_min', v_slot_min,
      'max_per_slot', v_max_per_slot,
      'slots', '[]'::jsonb
    );
  END IF;

  IF jsonb_typeof(v_cfg->'blocked_dates') = 'array' THEN
    SELECT EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(v_cfg->'blocked_dates') d
      WHERE btrim(d) = to_char(p_date, 'YYYY-MM-DD')
    ) INTO v_blocked;
  END IF;

  IF v_blocked THEN
    RETURN jsonb_build_object(
      'success', true,
      'availability_enabled', true,
      'is_open', false,
      'reason', 'blocked_date',
      'slot_duration_min', v_slot_min,
      'max_per_slot', v_max_per_slot,
      'slots', '[]'::jsonb
    );
  END IF;

  v_day_key := lower(btrim(to_char(p_date, 'dy')));
  v_day_cfg := COALESCE(v_cfg->'schedule'->v_day_key, v_page.weekly_hours->v_day_key);

  IF v_day_cfg IS NULL OR COALESCE((v_day_cfg->>'closed')::boolean, false) = true THEN
    RETURN jsonb_build_object(
      'success', true,
      'availability_enabled', true,
      'is_open', false,
      'reason', 'day_closed',
      'slot_duration_min', v_slot_min,
      'max_per_slot', v_max_per_slot,
      'slots', '[]'::jsonb
    );
  END IF;

  v_open_str := COALESCE(NULLIF(btrim(v_day_cfg->>'open'), ''), '09:00');
  v_close_str := COALESCE(NULLIF(btrim(v_day_cfg->>'close'), ''), '21:00');

  IF v_open_str !~ '^\d{1,2}:\d{2}$' OR v_close_str !~ '^\d{1,2}:\d{2}$' THEN
    v_open_str := '09:00';
    v_close_str := '21:00';
  END IF;

  v_open_min := split_part(v_open_str, ':', 1)::integer * 60 + split_part(v_open_str, ':', 2)::integer;
  v_close_min := split_part(v_close_str, ':', 1)::integer * 60 + split_part(v_close_str, ':', 2)::integer;

  IF v_close_min <= v_open_min THEN
    RETURN jsonb_build_object(
      'success', true,
      'availability_enabled', true,
      'is_open', false,
      'reason', 'day_closed',
      'slot_duration_min', v_slot_min,
      'max_per_slot', v_max_per_slot,
      'slots', '[]'::jsonb
    );
  END IF;

  v_now_cutoff := now() + make_interval(hours => v_min_lead);
  v_cur := v_open_min;

  WHILE v_cur + v_slot_min <= v_close_min AND jsonb_array_length(v_slots) < 48 LOOP
    v_slot_time := lpad((v_cur / 60)::text, 2, '0') || ':' || lpad((v_cur % 60)::text, 2, '0');
    v_slot_ts := (p_date::text || ' ' || v_slot_time)::timestamp AT TIME ZONE 'UTC';

    SELECT count(*)::integer INTO v_booked
    FROM public.business_page_bookings b
    WHERE b.page_id = p_page_id
      AND b.requested_date = p_date
      AND left(btrim(b.requested_time), 5) = v_slot_time
      AND b.status IN ('pending', 'confirmed');

    v_slot_available := (v_booked < v_max_per_slot)
      AND (p_date > current_date OR v_slot_ts >= v_now_cutoff);

    v_slots := v_slots || jsonb_build_array(
      jsonb_build_object(
        'time', v_slot_time,
        'booked_count', v_booked,
        'capacity', v_max_per_slot,
        'remaining', GREATEST(0, v_max_per_slot - v_booked),
        'available', v_slot_available
      )
    );

    v_cur := v_cur + v_slot_min;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'availability_enabled', true,
    'is_open', true,
    'reason', NULL,
    'slot_duration_min', v_slot_min,
    'max_per_slot', v_max_per_slot,
    'slots', v_slots
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_business_page_booking_availability(uuid, date) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_business_page_booking(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_type text := lower(COALESCE(NULLIF(btrim(COALESCE(p_payload->>'booking_type', '')), ''), 'appointment'));
  v_date date;
  v_time text := btrim(COALESCE(p_payload->>'requested_time', ''));
  v_name text := btrim(COALESCE(p_payload->>'customer_name', ''));
  v_party integer := GREATEST(1, LEAST(50, COALESCE((p_payload->>'party_size')::integer, 1)));
  v_avail jsonb;
  v_slot_match jsonb;
  v_saved public.business_page_bookings%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_type NOT IN ('table', 'appointment', 'visit') THEN
    v_type := 'appointment';
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id AND is_active = true FOR UPDATE;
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
  IF v_date < current_date THEN
    RETURN jsonb_build_object('success', false, 'error', 'booking_date_in_past');
  END IF;

  IF COALESCE((v_page.booking_config->>'availability_enabled')::boolean, false) = true THEN
    v_avail := public.get_business_page_booking_availability(p_page_id, v_date);
    IF COALESCE((v_avail->>'is_open')::boolean, false) = false THEN
      RETURN jsonb_build_object('success', false, 'error', 'booking_day_closed');
    END IF;

    SELECT elem INTO v_slot_match
    FROM jsonb_array_elements(COALESCE(v_avail->'slots', '[]'::jsonb)) elem
    WHERE elem->>'time' = left(v_time, 5)
    LIMIT 1;

    IF v_slot_match IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'booking_slot_unavailable');
    END IF;

    IF COALESCE((v_slot_match->>'available')::boolean, false) = false THEN
      RETURN jsonb_build_object('success', false, 'error', 'booking_slot_full');
    END IF;
  END IF;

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
$function$;

GRANT EXECUTE ON FUNCTION public.create_business_page_booking(uuid, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Update `save_business_page` and `update_business_page_modules`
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
      menu_url, booking_url, directions_url, hide_directions,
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

DROP FUNCTION IF EXISTS public.update_business_page_modules(uuid, jsonb, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.update_business_page_modules(uuid, jsonb, jsonb, jsonb, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.update_business_page_modules(
  p_page_id uuid,
  p_enabled_modules jsonb,
  p_weekly_hours jsonb DEFAULT NULL::jsonb,
  p_booking_config jsonb DEFAULT NULL::jsonb,
  p_module_labels jsonb DEFAULT NULL::jsonb,
  p_catalog_gallery jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.business_pages%rowtype;
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_existing FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF COALESCE((p_enabled_modules->>'digital_store')::boolean, false) = true
     AND COALESCE(v_existing.digital_seller_status, 'none') <> 'approved'
     AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'digital_seller_approval_required');
  END IF;

  UPDATE public.business_pages SET
    enabled_modules = COALESCE(p_enabled_modules, '{}'::jsonb),
    weekly_hours = CASE WHEN p_weekly_hours IS NOT NULL THEN p_weekly_hours ELSE weekly_hours END,
    booking_config = CASE WHEN p_booking_config IS NOT NULL THEN p_booking_config ELSE booking_config END,
    module_labels = CASE WHEN p_module_labels IS NOT NULL THEN p_module_labels ELSE module_labels END,
    catalog_gallery = CASE WHEN p_catalog_gallery IS NOT NULL AND jsonb_typeof(p_catalog_gallery) = 'array' THEN p_catalog_gallery ELSE catalog_gallery END,
    updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_business_page_modules(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Update `get_business_page_detail` with `affiliated_agency`
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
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

  RETURN jsonb_build_object(
    'success', true,
    'page', to_jsonb(v_page) || jsonb_build_object(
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

-- ---------------------------------------------------------------------------
-- 6. Update `upsert_business_page_digital_product` (Gate + Rich Showcase Media)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_business_page_digital_product(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_prod_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_desc text := NULLIF(btrim(COALESCE(p_payload->>'description', '')), '');
  v_type text := lower(btrim(COALESCE(p_payload->>'product_type', 'design')));
  v_vis text := lower(btrim(COALESCE(p_payload->>'visibility', 'public')));
  v_target_buyer uuid := NULLIF(btrim(COALESCE(p_payload->>'target_buyer_user_id', '')), '')::uuid;
  v_price integer := GREATEST(0, LEAST(50000000, COALESCE((NULLIF(btrim(COALESCE(p_payload->>'price_coins', '')), ''))::integer, 0)));
  v_preview text := NULLIF(btrim(COALESCE(p_payload->>'preview_url', '')), '');
  v_preview_gallery jsonb := '[]'::jsonb;
  v_preview_video text := NULLIF(btrim(COALESCE(p_payload->>'preview_video_url', '')), '');
  v_highlights text[] := '{}'::text[];
  v_storage text := NULLIF(btrim(COALESCE(p_payload->>'file_storage_path', '')), '');
  v_fname text := NULLIF(btrim(COALESCE(p_payload->>'file_name', '')), '');
  v_fsize bigint := CASE
    WHEN NULLIF(btrim(COALESCE(p_payload->>'file_size_bytes', '')), '') IS NULL THEN NULL
    ELSE GREATEST(0, (p_payload->>'file_size_bytes')::bigint)
  END;
  v_link text := NULLIF(btrim(COALESCE(p_payload->>'delivery_link', '')), '');
  v_active boolean := COALESCE((p_payload->>'is_active')::boolean, true);
  v_saved public.business_page_digital_products%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF COALESCE(v_page.digital_seller_status, 'none') <> 'approved'
     AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'digital_seller_approval_required');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_product_title');
  END IF;

  IF v_type NOT IN ('video', 'photo', 'space_template', 'design', 'audio', 'ebook', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_product_type');
  END IF;

  IF v_vis NOT IN ('public', 'custom_client') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_visibility');
  END IF;

  IF v_vis = 'custom_client' THEN
    IF v_target_buyer IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_target_buyer) THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_buyer_required');
    END IF;
    IF v_target_buyer = v_page.owner_user_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_target_page_owner');
    END IF;
  ELSE
    v_target_buyer := NULL;
  END IF;

  IF p_payload ? 'preview_gallery' AND jsonb_typeof(p_payload->'preview_gallery') = 'array' THEN
    SELECT COALESCE(jsonb_agg(val), '[]'::jsonb)
    INTO v_preview_gallery
    FROM (
      SELECT val
      FROM jsonb_array_elements_text(p_payload->'preview_gallery') AS val
      WHERE char_length(btrim(val)) > 0
      LIMIT 4
    ) pg;
  END IF;

  IF p_payload ? 'included_highlights' AND jsonb_typeof(p_payload->'included_highlights') = 'array' THEN
    SELECT COALESCE(array_agg(left(btrim(val), 120)), '{}'::text[])
    INTO v_highlights
    FROM (
      SELECT val
      FROM jsonb_array_elements_text(p_payload->'included_highlights') AS val
      WHERE char_length(btrim(val)) > 0
      LIMIT 8
    ) hl;
  END IF;

  IF v_prod_id IS NOT NULL THEN
    UPDATE public.business_page_digital_products SET
      title = v_title,
      description = v_desc,
      product_type = v_type,
      visibility = v_vis,
      target_buyer_user_id = v_target_buyer,
      price_coins = v_price,
      preview_url = COALESCE(v_preview, preview_url),
      preview_gallery = CASE WHEN p_payload ? 'preview_gallery' THEN v_preview_gallery ELSE preview_gallery END,
      preview_video_url = CASE WHEN p_payload ? 'preview_video_url' THEN v_preview_video ELSE preview_video_url END,
      included_highlights = CASE WHEN p_payload ? 'included_highlights' THEN v_highlights ELSE included_highlights END,
      file_storage_path = COALESCE(v_storage, file_storage_path),
      file_name = COALESCE(v_fname, file_name),
      file_size_bytes = COALESCE(v_fsize, file_size_bytes),
      delivery_link = v_link,
      is_active = v_active,
      updated_at = now()
    WHERE id = v_prod_id AND page_id = p_page_id
    RETURNING * INTO v_saved;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'product_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_digital_products (
      page_id, creator_user_id, title, description, product_type, visibility,
      target_buyer_user_id, price_coins, preview_url, preview_gallery, preview_video_url,
      included_highlights, file_storage_path, file_name, file_size_bytes, delivery_link, is_active
    )
    VALUES (
      p_page_id, v_uid, v_title, v_desc, v_type, v_vis,
      v_target_buyer, v_price, v_preview, v_preview_gallery, v_preview_video,
      v_highlights, v_storage, v_fname, v_fsize, v_link, v_active
    )
    RETURNING * INTO v_saved;

    IF v_vis = 'custom_client' AND v_target_buyer IS NOT NULL AND v_active = true THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_target_buyer,
        'system_notice',
        'space_digital_custom_offer',
        'Custom Digital Delivery Ready: ' || v_title,
        v_page.name || ' prepared a custom digital item ("' || v_title || '") for you' ||
          CASE WHEN v_price > 0 THEN ' (' || v_price::text || ' Coins).' ELSE ' (Free delivery).' END
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'product', to_jsonb(v_saved));
END;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Creator Portfolio + Dual-Channel Digital Seller Approval Workflow
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_business_page_creator_portfolio(
  p_page_id uuid,
  p_portfolio jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_clean jsonb := '[]'::jsonb;
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_portfolio IS NOT NULL AND jsonb_typeof(p_portfolio) = 'array' THEN
    SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
    INTO v_clean
    FROM (
      SELECT jsonb_build_object(
        'id', COALESCE(NULLIF(btrim(elem->>'id'), ''), gen_random_uuid()::text),
        'url', btrim(elem->>'url'),
        'media_type', CASE WHEN lower(COALESCE(elem->>'media_type', 'image')) = 'video' THEN 'video' ELSE 'image' END,
        'title', NULLIF(left(btrim(COALESCE(elem->>'title', '')), 100), ''),
        'description', NULLIF(left(btrim(COALESCE(elem->>'description', '')), 300), '')
      ) AS item
      FROM jsonb_array_elements(p_portfolio) AS elem
      WHERE char_length(btrim(COALESCE(elem->>'url', ''))) > 0
      LIMIT 12
    ) q;
  END IF;

  UPDATE public.business_pages
  SET creator_portfolio = v_clean,
      updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'creator_portfolio', v_page.creator_portfolio, 'page', to_jsonb(v_page));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.save_business_page_creator_portfolio(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_advertising_agencies_for_creators(
  p_search text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
      'offers_path', COALESCE(
        (
          SELECT '/business/' || bp2.slug
          FROM public.business_pages bp2
          WHERE bp2.owner_user_id = a.owner_user_id AND bp2.is_active = true
          ORDER BY bp2.is_verified DESC, bp2.created_at ASC
          LIMIT 1
        ),
        '/ads?tab=delegations&agency=' || a.id::text
      )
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

GRANT EXECUTE ON FUNCTION public.list_advertising_agencies_for_creators(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_digital_seller_approval_request(
  p_page_id uuid,
  p_channel text,
  p_agency_id uuid DEFAULT NULL::uuid,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_channel text := lower(btrim(COALESCE(p_channel, 'admin')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF jsonb_array_length(COALESCE(v_page.creator_portfolio, '[]'::jsonb)) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'portfolio_samples_required');
  END IF;

  IF v_channel NOT IN ('admin', 'ad_agency') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_approval_channel');
  END IF;

  IF v_channel = 'ad_agency' THEN
    IF p_agency_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'agency_required');
    END IF;
    SELECT * INTO v_agency
    FROM public.agencies a
    WHERE a.id = p_agency_id
      AND a.is_active = true
      AND a.banned_at IS NULL
      AND (
        COALESCE(a.supports_ad_agency, false) = true
        OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
      );
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
    END IF;
  END IF;

  UPDATE public.business_pages
  SET digital_seller_status = 'pending',
      digital_seller_channel = v_channel,
      affiliated_agency_id = CASE WHEN v_channel = 'ad_agency' THEN p_agency_id ELSE NULL END,
      digital_seller_requested_at = now(),
      digital_seller_reviewed_at = NULL,
      digital_seller_reviewed_by = NULL,
      digital_seller_note = v_note,
      updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  IF v_channel = 'ad_agency' AND v_agency.owner_user_id IS NOT NULL AND v_agency.owner_user_id <> v_uid THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_agency.owner_user_id,
      'system_notice',
      'digital_creator_agency_request',
      'New Digital Creator Join Request: ' || v_page.name,
      v_page.name || ' submitted their work portfolio and requested to join ' || v_agency.name || ' to sell digital products on Famo.'
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_digital_seller_approval_request(uuid, text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_digital_seller_request(
  p_page_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_page public.business_pages%rowtype;
  v_is_admin boolean := false;
  v_is_agency_reviewer boolean := false;
  v_agency_name text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false);

  IF v_page.digital_seller_channel = 'ad_agency' AND v_page.affiliated_agency_id IS NOT NULL THEN
    SELECT a.name INTO v_agency_name
    FROM public.agencies a
    WHERE a.id = v_page.affiliated_agency_id
      AND a.is_active = true
      AND a.banned_at IS NULL
      AND (
        a.owner_user_id = v_uid
        OR EXISTS (
          SELECT 1 FROM public.agency_chat_admins aca
          WHERE aca.agency_id = a.id
            AND aca.user_id = v_uid
            AND COALESCE(aca.is_active, true) = true
            AND aca.revoked_at IS NULL
        )
      );
    v_is_agency_reviewer := FOUND;
  END IF;

  IF NOT v_is_admin AND NOT v_is_agency_reviewer THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_decision = 'approved' THEN
    UPDATE public.business_pages
    SET digital_seller_status = 'approved',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', true),
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;

    IF v_page.owner_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_page.owner_user_id,
        'system_notice',
        'digital_seller_approved',
        'Digital Store Approved: ' || v_page.name,
        CASE
          WHEN v_page.digital_seller_channel = 'ad_agency' AND v_agency_name IS NOT NULL
            THEN v_agency_name || ' accepted your creator membership and enabled Digital Product Sales on "' || v_page.name || '".'
          ELSE 'Famo Administration approved "' || v_page.name || '" for Digital Product Sales.'
        END
      );
    END IF;
  ELSIF v_decision = 'rejected' THEN
    UPDATE public.business_pages
    SET digital_seller_status = 'rejected',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', false),
        affiliated_agency_id = CASE WHEN digital_seller_channel = 'ad_agency' THEN NULL ELSE affiliated_agency_id END,
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;

    IF v_page.owner_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_page.owner_user_id,
        'system_notice',
        'digital_seller_rejected',
        'Digital Store Request Update: ' || v_page.name,
        COALESCE(v_note, 'Your request for Digital Product Sales was declined. Please update your portfolio samples and resubmit.')
      );
    END IF;
  ELSE
    UPDATE public.business_pages
    SET digital_seller_status = 'none',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', false),
        affiliated_agency_id = NULL,
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.review_digital_seller_request(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_digital_seller_requests(
  p_agency_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_agency_mgr boolean := false;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated', 'items', '[]'::jsonb);
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false);

  IF p_agency_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = p_agency_id
        AND (
          a.owner_user_id = v_uid
          OR EXISTS (
            SELECT 1 FROM public.agency_chat_admins aca
            WHERE aca.agency_id = a.id
              AND aca.user_id = v_uid
              AND COALESCE(aca.is_active, true) = true
              AND aca.revoked_at IS NULL
          )
        )
    ) INTO v_is_agency_mgr;

    IF NOT v_is_admin AND NOT v_is_agency_mgr THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized', 'items', '[]'::jsonb);
    END IF;
  ELSE
    IF NOT v_is_admin THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized', 'items', '[]'::jsonb);
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', bp.id,
      'slug', bp.slug,
      'name', bp.name,
      'category', bp.category,
      'logo_url', bp.logo_url,
      'tagline', bp.tagline,
      'bio', bp.bio,
      'creator_portfolio', bp.creator_portfolio,
      'digital_seller_status', bp.digital_seller_status,
      'digital_seller_channel', bp.digital_seller_channel,
      'affiliated_agency_id', bp.affiliated_agency_id,
      'digital_seller_requested_at', bp.digital_seller_requested_at,
      'digital_seller_reviewed_at', bp.digital_seller_reviewed_at,
      'digital_seller_note', bp.digital_seller_note,
      'owner', jsonb_build_object(
        'id', pr.id,
        'profile_id', pr.profile_id,
        'name', pr.name,
        'avatar_url', pr.avatar_url
      ),
      'agency', CASE WHEN ag.id IS NOT NULL THEN jsonb_build_object(
        'id', ag.id,
        'name', ag.name,
        'logo_url', ag.logo_url,
        'agency_code', ag.agency_code
      ) ELSE NULL END
    ) AS row_obj
    FROM public.business_pages bp
    LEFT JOIN public.profiles pr ON pr.id = bp.owner_user_id
    LEFT JOIN public.agencies ag ON ag.id = bp.affiliated_agency_id
    WHERE bp.digital_seller_status IN ('pending', 'approved', 'rejected')
      AND (
        p_agency_id IS NULL
        OR bp.affiliated_agency_id = p_agency_id
      )
    ORDER BY
      (bp.digital_seller_status = 'pending') DESC,
      bp.digital_seller_requested_at DESC NULLS LAST,
      bp.updated_at DESC
    LIMIT 100
  ) sub;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_digital_seller_requests(uuid) TO authenticated;

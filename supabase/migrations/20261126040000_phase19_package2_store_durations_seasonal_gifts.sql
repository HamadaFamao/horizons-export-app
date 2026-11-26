BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Shared seasonal availability helper (used by Store, Gifts & views)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_seasonal_window_open(
  p_is_seasonal boolean,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_manual_active boolean,
  p_now timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'pg_catalog'
AS $function$
  SELECT CASE
    WHEN NOT COALESCE(p_is_seasonal, false) THEN true
    WHEN COALESCE(p_manual_active, false) THEN true
    WHEN p_starts_at IS NOT NULL AND p_ends_at IS NOT NULL THEN p_now >= p_starts_at AND p_now <= p_ends_at
    WHEN p_starts_at IS NOT NULL THEN p_now >= p_starts_at
    WHEN p_ends_at IS NOT NULL THEN p_now <= p_ends_at
    ELSE false
  END;
$function$;

GRANT EXECUTE ON FUNCTION public.is_seasonal_window_open(boolean, timestamptz, timestamptz, boolean, timestamptz)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Store catalog duration tiers & seasonal columns (FAMO-000007 + FAMO-000019)
-- ---------------------------------------------------------------------------
ALTER TABLE public.store_catalog_items
  ADD COLUMN IF NOT EXISTS default_duration_days integer DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS duration_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_seasonal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS season_label_en text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_label_ar text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_starts_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_ends_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_manual_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_priority integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.store_catalog_items'::regclass
      AND conname = 'store_catalog_items_default_duration_days_check'
  ) THEN
    ALTER TABLE public.store_catalog_items
      ADD CONSTRAINT store_catalog_items_default_duration_days_check
      CHECK (default_duration_days IS NULL OR (default_duration_days >= 1 AND default_duration_days <= 3650));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.store_catalog_items'::regclass
      AND conname = 'store_catalog_items_duration_options_array_check'
  ) THEN
    ALTER TABLE public.store_catalog_items
      ADD CONSTRAINT store_catalog_items_duration_options_array_check
      CHECK (jsonb_typeof(duration_options) = 'array');
  END IF;
END $$;

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS store_duration_days integer DEFAULT NULL;

-- Drop prior RPC signatures cleanly to avoid PostgREST PGRST203 overload ambiguity
DROP FUNCTION IF EXISTS public.admin_upsert_store_catalog_item(
  text, text, text, text, text, text, integer, numeric, integer, text, jsonb, boolean, integer
);
DROP FUNCTION IF EXISTS public.purchase_or_gift_store_cosmetic(
  text, bigint, text, integer
);
DROP FUNCTION IF EXISTS public.admin_grant_gift_to_user_bag(
  uuid, bigint, integer, text
);

-- ---------------------------------------------------------------------------
-- 3. Admin store upsert RPC with duration options & seasonal schedule
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_upsert_store_catalog_item(
  p_item_code text,
  p_subtype text,
  p_name_en text,
  p_name_ar text DEFAULT NULL::text,
  p_image_url text DEFAULT NULL::text,
  p_acquisition_mode text DEFAULT 'coins'::text,
  p_price_coins integer DEFAULT NULL::integer,
  p_price_usd numeric DEFAULT NULL::numeric,
  p_min_vip_tier integer DEFAULT NULL::integer,
  p_tone text DEFAULT 'gold'::text,
  p_style_meta jsonb DEFAULT '{}'::jsonb,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 0,
  p_default_duration_days integer DEFAULT NULL::integer,
  p_duration_options jsonb DEFAULT '[]'::jsonb,
  p_is_seasonal boolean DEFAULT false,
  p_season_label_en text DEFAULT NULL::text,
  p_season_label_ar text DEFAULT NULL::text,
  p_season_starts_at timestamptz DEFAULT NULL::timestamptz,
  p_season_ends_at timestamptz DEFAULT NULL::timestamptz,
  p_season_manual_active boolean DEFAULT false,
  p_pin_priority integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_code text := lower(regexp_replace(btrim(COALESCE(p_item_code, '')), '[^a-z0-9_-]', '-', 'g'));
  v_subtype text := btrim(COALESCE(p_subtype, 'avatar_frame'));
  v_slot text;
  v_family text;
  v_name_en text := NULLIF(btrim(COALESCE(p_name_en, '')), '');
  v_name_ar text := NULLIF(btrim(COALESCE(p_name_ar, '')), '');
  v_acq text := btrim(COALESCE(p_acquisition_mode, 'coins'));
  v_coins integer := CASE WHEN v_acq = 'coins' THEN p_price_coins ELSE NULL END;
  v_usd numeric(10,2) := CASE WHEN v_acq = 'coins' THEN p_price_usd ELSE NULL END;
  v_vip integer := CASE WHEN v_acq = 'vip' THEN COALESCE(p_min_vip_tier, 2) ELSE NULL END;
  v_img text := NULLIF(btrim(COALESCE(p_image_url, '')), '');
  v_default_days integer := CASE
    WHEN p_default_duration_days IS NULL OR p_default_duration_days <= 0 THEN NULL
    ELSE p_default_duration_days
  END;
  v_duration_opts jsonb := COALESCE(p_duration_options, '[]'::jsonb);
  v_is_seasonal boolean := COALESCE(p_is_seasonal, false);
  v_season_en text := NULLIF(btrim(COALESCE(p_season_label_en, '')), '');
  v_season_ar text := NULLIF(btrim(COALESCE(p_season_label_ar, '')), '');
  v_season_manual boolean := COALESCE(p_season_manual_active, false);
  v_pin_priority integer := COALESCE(p_pin_priority, 0);
  v_manifest_uri text;
  v_manifest_mime text := 'image/png';
  v_vi_id uuid;
  v_rev integer := 1;
  v_surfaces text[];
  v_avail text[];
  v_manifest jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_store') THEN
    RAISE EXCEPTION 'store_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_code !~ '^[a-z][a-z0-9_-]{1,78}$' THEN
    RAISE EXCEPTION 'invalid_store_item_code' USING ERRCODE = '22023';
  END IF;

  IF v_name_en IS NULL THEN
    RAISE EXCEPTION 'item_name_en_required' USING ERRCODE = '22023';
  END IF;

  IF v_subtype NOT IN ('avatar_frame', 'badge', 'chat_bubble', 'vehicle') THEN
    RAISE EXCEPTION 'invalid_store_subtype' USING ERRCODE = '22023';
  END IF;

  IF v_acq NOT IN ('coins', 'vip', 'reward') THEN
    RAISE EXCEPTION 'invalid_acquisition_mode' USING ERRCODE = '22023';
  END IF;

  IF v_default_days IS NOT NULL AND (v_default_days < 1 OR v_default_days > 3650) THEN
    RAISE EXCEPTION 'invalid_store_duration_days' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_duration_opts) <> 'array' THEN
    RAISE EXCEPTION 'invalid_duration_options' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_coins IS NULL OR v_coins <= 0) THEN
    RAISE EXCEPTION 'coins_price_must_be_positive' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_usd IS NULL OR v_usd <= 0) THEN
    v_usd := round((v_coins::numeric / 1000.0), 2);
  END IF;

  v_slot := CASE v_subtype
    WHEN 'avatar_frame' THEN 'frame'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat_bubble'
    ELSE 'vehicle'
  END;

  v_family := CASE v_subtype
    WHEN 'avatar_frame' THEN 'accessory'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat-bubble'
    ELSE 'vehicle'
  END;

  v_surfaces := CASE v_slot
    WHEN 'chat_bubble' THEN ARRAY['chat']::text[]
    WHEN 'vehicle' THEN ARRAY['voice-room', 'classic-live']::text[]
    ELSE ARRAY['profile']::text[]
  END;

  v_avail := CASE v_acq
    WHEN 'vip' THEN ARRAY['vip','exclusive','never-purchasable']::text[]
    WHEN 'reward' THEN ARRAY['reward-only','never-purchasable']::text[]
    ELSE ARRAY['general']::text[]
  END;

  IF v_img IS NULL THEN
    v_img := CASE v_subtype
      WHEN 'avatar_frame' THEN '/accessories/collection/classic-gold-line.svg'
      WHEN 'badge' THEN '/accessories/collection/golden-crest.svg'
      WHEN 'chat_bubble' THEN '/accessories/collection/royal-gold-chat.svg'
      ELSE '/accessories/collection/phantom-gt.svg'
    END;
  END IF;

  IF v_img ~* '^(https://[a-zA-Z0-9.-]+/|/)[a-zA-Z0-9/_.()-]+\.(png|webp|jpg|jpeg)$' THEN
    v_manifest_uri := v_img;
    v_manifest_mime := CASE
      WHEN v_img ~* '\.webp$' THEN 'image/webp'
      WHEN v_img ~* '\.(jpg|jpeg)$' THEN 'image/jpeg'
      ELSE 'image/png'
    END;
  ELSE
    v_manifest_uri := CASE v_subtype
      WHEN 'avatar_frame' THEN '/accessories/collection/classic-gold-line.png'
      WHEN 'badge' THEN '/accessories/collection/golden-crest.png'
      WHEN 'chat_bubble' THEN '/accessories/collection/royal-gold-chat.png'
      ELSE '/accessories/collection/phantom-gt.png'
    END;
    v_manifest_mime := 'image/png';
  END IF;

  v_manifest := jsonb_build_object(
    'schemaVersion', 1,
    'assets', jsonb_build_array(
      jsonb_build_object(
        'id', 'thumbnail',
        'role', 'thumbnail',
        'variant', 'universal',
        'uri', v_manifest_uri,
        'mime', v_manifest_mime,
        'width', 480,
        'height', 480,
        'sha256', encode(pg_catalog.sha256(convert_to(v_manifest_uri, 'UTF8')), 'hex')
      )
    )
  );

  SELECT id INTO v_vi_id FROM famo_private.virtual_items WHERE code = v_code LIMIT 1;

  IF v_vi_id IS NULL THEN
    v_vi_id := gen_random_uuid();
    INSERT INTO famo_private.virtual_items (id, code, family, status)
    VALUES (v_vi_id, v_code, v_family, CASE WHEN COALESCE(p_is_active, true) THEN 'active' ELSE 'retired' END);

    v_rev := 1;
    INSERT INTO famo_private.virtual_item_revisions (
      item_id, revision, display_name, description, surfaces, availability, asset_manifest, source_rights
    )
    VALUES (
      v_vi_id, 1, v_name_en, 'Admin managed store design.', v_surfaces, v_avail, v_manifest,
      'Uploaded or configured by authorized Famo Store administrator.'
    );
  ELSE
    SELECT COALESCE(revision, 1) INTO v_rev
    FROM public.store_catalog_items
    WHERE item_code = v_code;

    IF v_rev IS NULL THEN
      SELECT COALESCE(MAX(revision), 1) INTO v_rev
      FROM famo_private.virtual_item_revisions
      WHERE item_id = v_vi_id;
    END IF;
  END IF;

  INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
  VALUES (v_vi_id, v_rev, v_slot)
  ON CONFLICT (item_id, revision) DO UPDATE SET slot = EXCLUDED.slot;

  INSERT INTO public.store_catalog_items (
    item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
    image_url, tone, style_meta, acquisition_mode, price_coins, price_usd, min_vip_tier,
    is_active, sort_order, default_duration_days, duration_options,
    is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at,
    season_manual_active, pin_priority, updated_at
  )
  VALUES (
    v_code, v_vi_id, v_rev, v_slot, v_subtype, v_name_en, COALESCE(v_name_ar, v_name_en),
    v_img, COALESCE(NULLIF(btrim(p_tone), ''), 'gold'), COALESCE(p_style_meta, '{}'::jsonb),
    v_acq, v_coins, v_usd, v_vip, COALESCE(p_is_active, true), COALESCE(p_sort_order, 0),
    v_default_days, CASE WHEN v_acq = 'coins' THEN v_duration_opts ELSE '[]'::jsonb END,
    v_is_seasonal, v_season_en, v_season_ar, p_season_starts_at, p_season_ends_at,
    v_season_manual, v_pin_priority, now()
  )
  ON CONFLICT (item_code) DO UPDATE SET
    name_en = EXCLUDED.name_en,
    name_ar = EXCLUDED.name_ar,
    image_url = EXCLUDED.image_url,
    tone = EXCLUDED.tone,
    style_meta = EXCLUDED.style_meta,
    acquisition_mode = EXCLUDED.acquisition_mode,
    price_coins = EXCLUDED.price_coins,
    price_usd = EXCLUDED.price_usd,
    min_vip_tier = EXCLUDED.min_vip_tier,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order,
    default_duration_days = EXCLUDED.default_duration_days,
    duration_options = EXCLUDED.duration_options,
    is_seasonal = EXCLUDED.is_seasonal,
    season_label_en = EXCLUDED.season_label_en,
    season_label_ar = EXCLUDED.season_label_ar,
    season_starts_at = EXCLUDED.season_starts_at,
    season_ends_at = EXCLUDED.season_ends_at,
    season_manual_active = EXCLUDED.season_manual_active,
    pin_priority = EXCLUDED.pin_priority,
    updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'item_code', v_code,
    'virtual_item_id', v_vi_id,
    'revision', v_rev
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_store_catalog_item(
  text, text, text, text, text, text, integer, numeric, integer, text, jsonb, boolean, integer,
  integer, jsonb, boolean, text, text, timestamptz, timestamptz, boolean, integer
) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Store coin purchase with duration tiers, seasonal enforcement & equip now
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purchase_or_gift_store_cosmetic(
  p_item_code text,
  p_recipient_profile_id bigint DEFAULT NULL::bigint,
  p_message text DEFAULT NULL::text,
  p_expected_coins integer DEFAULT NULL::integer,
  p_duration_days integer DEFAULT NULL::integer,
  p_equip_now boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_buyer_uid uuid := auth.uid();
  v_allow_coins boolean := true;
  v_item public.store_catalog_items%ROWTYPE;
  v_target_uid uuid;
  v_target_profile_id bigint;
  v_target_name text;
  v_buyer_name text;
  v_wallet public.wallets%ROWTYPE;
  v_is_gift boolean := false;
  v_store_ns constant uuid := '00000000-0000-0000-0000-000000000701'::uuid;
  v_next_ord integer;
  v_award_id uuid;
  v_expires_at timestamptz;
  v_existing_award_id uuid;
  v_existing_expires_at timestamptz;
  v_resolved_days integer;
  v_resolved_coins integer;
  v_matched_opt jsonb;
  v_equipped boolean := false;
  v_mode text;
  v_note text := NULLIF(left(btrim(COALESCE(p_message, '')), 180), '');
BEGIN
  IF v_buyer_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(allow_coin_store_purchase, true) INTO v_allow_coins
  FROM public.economy_platform_config WHERE id = 1;

  IF NOT COALESCE(v_allow_coins, true) THEN
    RAISE EXCEPTION 'coin_purchase_disabled_use_electronic_checkout' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_item
  FROM public.store_catalog_items
  WHERE item_code = btrim(COALESCE(p_item_code, ''))
    AND is_active = true;

  IF NOT FOUND OR v_item.acquisition_mode <> 'coins' OR v_item.price_coins IS NULL THEN
    RAISE EXCEPTION 'store_item_not_purchasable_with_coins' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(v_item.is_seasonal, false)
     AND NOT public.is_seasonal_window_open(
       v_item.is_seasonal,
       v_item.season_starts_at,
       v_item.season_ends_at,
       v_item.season_manual_active
     ) THEN
    RAISE EXCEPTION 'store_item_season_closed' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_item.duration_options) = 'array'
     AND jsonb_array_length(v_item.duration_options) > 0 THEN
    SELECT opt INTO v_matched_opt
    FROM jsonb_array_elements(v_item.duration_options) AS opt
    WHERE (p_duration_days IS NULL AND NULLIF(btrim(COALESCE(opt->>'days', '')), '') IS NULL)
       OR (p_duration_days IS NOT NULL AND (opt->>'days') ~ '^[0-9]+$' AND (opt->>'days')::integer = p_duration_days)
    LIMIT 1;

    IF v_matched_opt IS NULL THEN
      IF p_duration_days IS NULL THEN
        v_matched_opt := v_item.duration_options->0;
      ELSE
        RAISE EXCEPTION 'invalid_store_duration_option' USING ERRCODE = '22023';
      END IF;
    END IF;

    v_resolved_days := CASE
      WHEN NULLIF(btrim(COALESCE(v_matched_opt->>'days', '')), '') IS NULL THEN NULL
      ELSE (v_matched_opt->>'days')::integer
    END;
    v_resolved_coins := COALESCE((v_matched_opt->>'price_coins')::integer, v_item.price_coins);
  ELSE
    v_resolved_days := v_item.default_duration_days;
    v_resolved_coins := v_item.price_coins;
  END IF;

  IF v_resolved_coins IS NULL OR v_resolved_coins <= 0 THEN
    RAISE EXCEPTION 'store_item_not_purchasable_with_coins' USING ERRCODE = '22023';
  END IF;

  IF p_expected_coins IS NOT NULL AND p_expected_coins <> v_resolved_coins THEN
    RAISE EXCEPTION 'price_changed_reconfirm_required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
  INTO v_buyer_name
  FROM public.profiles WHERE id = v_buyer_uid;

  IF p_recipient_profile_id IS NOT NULL THEN
    SELECT id, profile_id, COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
    INTO v_target_uid, v_target_profile_id, v_target_name
    FROM public.profiles
    WHERE profile_id = p_recipient_profile_id
      AND COALESCE(is_blocked, false) = false;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;
    v_is_gift := (v_target_uid <> v_buyer_uid);
  ELSE
    v_target_uid := v_buyer_uid;
    SELECT profile_id, COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
    INTO v_target_profile_id, v_target_name
    FROM public.profiles WHERE id = v_buyer_uid;
  END IF;

  SELECT ca.id, ca.expires_at
  INTO v_existing_award_id, v_existing_expires_at
  FROM famo_private.cosmetic_awards ca
  WHERE ca.user_id = v_target_uid
    AND ca.item_id = v_item.virtual_item_id
    AND ca.revoked_at IS NULL
    AND (ca.expires_at IS NULL OR ca.expires_at > now())
  ORDER BY (ca.expires_at IS NULL) DESC, ca.expires_at DESC NULLS FIRST
  LIMIT 1
  FOR UPDATE;

  IF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NULL THEN
    RAISE EXCEPTION 'recipient_already_owns_item' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES (v_buyer_uid, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_buyer_uid FOR UPDATE;

  IF COALESCE(v_wallet.coins, 0) < v_resolved_coins THEN
    RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_resolved_coins, updated_at = now()
  WHERE user_id = v_buyer_uid;

  v_mode := CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END;

  IF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NOT NULL THEN
    UPDATE famo_private.cosmetic_awards
    SET expires_at = CASE
          WHEN v_resolved_days IS NULL THEN NULL
          ELSE GREATEST(expires_at, now()) + make_interval(days => v_resolved_days)
        END,
        context = context || jsonb_build_object(
          'extended_at', now(),
          'duration_days', v_resolved_days,
          'price_coins', v_resolved_coins,
          'last_buyer_id', v_buyer_uid
        )
    WHERE id = v_existing_award_id
    RETURNING id, expires_at INTO v_award_id, v_expires_at;
  ELSE
    SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
    INTO v_next_ord
    FROM famo_private.cosmetic_awards ca
    WHERE ca.competition_id = v_store_ns
      AND ca.mode = v_mode
      AND ca.user_id = v_target_uid
      AND ca.rule_id = v_item.virtual_item_id;

    INSERT INTO famo_private.cosmetic_awards (
      user_id, competition_id, mode, rule_id, reward_ordinal,
      item_id, revision, context, granted_at, expires_at
    )
    VALUES (
      v_target_uid,
      v_store_ns,
      v_mode,
      v_item.virtual_item_id,
      v_next_ord,
      v_item.virtual_item_id,
      v_item.revision,
      jsonb_build_object(
        'item_code', v_item.item_code,
        'buyer_id', v_buyer_uid,
        'price_coins', v_resolved_coins,
        'duration_days', v_resolved_days
      ),
      now(),
      CASE
        WHEN v_resolved_days IS NULL THEN NULL
        ELSE now() + make_interval(days => v_resolved_days)
      END
    )
    RETURNING id, expires_at INTO v_award_id, v_expires_at;
  END IF;

  IF COALESCE(p_equip_now, false) AND NOT v_is_gift AND v_award_id IS NOT NULL THEN
    INSERT INTO famo_private.cosmetic_loadouts (user_id)
    VALUES (v_target_uid)
    ON CONFLICT DO NOTHING;

    UPDATE famo_private.cosmetic_loadouts
    SET slots = slots || jsonb_build_object(v_item.slot, v_award_id),
        revision = revision + 1
    WHERE user_id = v_target_uid;

    v_equipped := true;
  END IF;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_buyer_uid,
    v_mode,
    -v_resolved_coins,
    0,
    CASE WHEN v_is_gift
      THEN 'Gifted Store item "' || v_item.name_en || '"' || COALESCE(' (' || v_resolved_days::text || 'd)', '') || ' to #' || v_target_profile_id::text
      ELSE 'Purchased Store item "' || v_item.name_en || '"' || COALESCE(' (' || v_resolved_days::text || 'd)', '')
    END,
    jsonb_build_object(
      'item_code', v_item.item_code,
      'award_id', v_award_id,
      'recipient_id', v_target_uid,
      'duration_days', v_resolved_days,
      'expires_at', v_expires_at
    )
  );

  IF v_is_gift THEN
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'store',
      'Store Gift Received',
      v_buyer_name || ' sent you "' || v_item.name_en || '"' || COALESCE(' (' || v_resolved_days::text || ' days)', '') || ' from the Famo Store! Equip it in your Inventory.' || COALESCE(' Note: ' || v_note, '')
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'award_id', v_award_id,
    'item_code', v_item.item_code,
    'slot', v_item.slot,
    'is_gift', v_is_gift,
    'duration_days', v_resolved_days,
    'expires_at', v_expires_at,
    'equipped', v_equipped,
    'coins_spent', v_resolved_coins,
    'coins_after', v_wallet.coins - v_resolved_coins
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.purchase_or_gift_store_cosmetic(
  text, bigint, text, integer, integer, boolean
) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. PayPal fulfillment RPC: honor store_duration_days & return award_id + slot
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.service_fulfill_paypal_order(
  p_order_id uuid,
  p_provider_order_id text,
  p_provider_capture_id text,
  p_captured_usd numeric,
  p_captured_currency text,
  p_raw_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_clean_cap text := NULLIF(btrim(COALESCE(p_provider_capture_id, '')), '');
  v_buyer_name text;
  v_recipient_profile_id bigint;
  v_is_gift boolean;
  v_store_ns constant uuid := '00000000-0000-0000-0000-000000000701'::uuid;
  v_next_ord integer;
  v_item_name text;
  v_item_slot text;
  v_item_rev integer;
  v_item_default_days integer;
  v_store_days integer;
  v_existing_award_id uuid;
  v_existing_expires_at timestamptz;
  v_award_id uuid;
  v_expires_at timestamptz;
  v_vip_res jsonb;
  v_pkg record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_clean_cap IS NULL OR length(v_clean_cap) < 6 THEN
    RAISE EXCEPTION 'invalid_paypal_capture_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE (p_order_id IS NOT NULL AND id = p_order_id)
     OR (p_provider_order_id IS NOT NULL AND provider_order_id = p_provider_order_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_order_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'order_id', v_order.id,
      'order_kind', v_order.order_kind,
      'recipient_user_id', v_order.recipient_user_id,
      'award_id', v_order.metadata->>'award_id',
      'slot', v_order.metadata->>'slot',
      'expires_at', v_order.metadata->>'expires_at',
      'duration_days', v_order.store_duration_days
    );
  END IF;

  IF v_order.provider_order_id IS NULL
     OR (p_provider_order_id IS NOT NULL AND btrim(p_provider_order_id) <> v_order.provider_order_id) THEN
    RAISE EXCEPTION 'paypal_provider_order_mismatch' USING ERRCODE = '22023';
  END IF;

  IF round(COALESCE(p_captured_usd, 0), 2) <> round(v_order.amount_usd, 2)
     OR upper(COALESCE(p_captured_currency, '')) <> upper(v_order.currency) THEN
    UPDATE public.payment_orders
    SET status = 'failed',
        metadata = metadata || jsonb_build_object('mismatch', jsonb_build_object('captured_usd', p_captured_usd, 'captured_currency', p_captured_currency))
    WHERE id = v_order.id;
    RAISE EXCEPTION 'paypal_capture_amount_mismatch' USING ERRCODE = '22023';
  END IF;

  v_is_gift := (v_order.buyer_user_id <> v_order.recipient_user_id);

  SELECT COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
  INTO v_buyer_name
  FROM public.profiles WHERE id = v_order.buyer_user_id;

  SELECT profile_id INTO v_recipient_profile_id
  FROM public.profiles WHERE id = v_order.recipient_user_id;

  IF v_order.order_kind = 'coin_pack' THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_order.recipient_user_id, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.wallets
    SET coins = coins + v_order.coins_to_credit, updated_at = now()
    WHERE user_id = v_order.recipient_user_id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.recipient_user_id,
      CASE WHEN v_is_gift THEN 'paypal_coin_gift' ELSE 'paypal_coin_topup' END,
      v_order.coins_to_credit,
      0,
      CASE WHEN v_is_gift
        THEN 'Received ' || v_order.coins_to_credit::text || ' Coins gift via PayPal from ' || v_buyer_name
        ELSE 'PayPal Coin Pack (' || v_order.item_key || '): +' || v_order.coins_to_credit::text || ' Coins'
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd)
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'wallet',
        'Coin Pack Gift Received',
        v_buyer_name || ' sent you ' || v_order.coins_to_credit::text || ' Coins!' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        'PayPal Gift Delivered',
        'Your gift of ' || v_order.coins_to_credit::text || ' Coins was delivered to #' || COALESCE(v_recipient_profile_id::text, '') || '.'
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        'Coins Credited Successfully',
        v_order.coins_to_credit::text || ' Coins were added to your Famo wallet via PayPal.'
      );
    END IF;

  ELSIF v_order.order_kind = 'vip_plan' THEN
    v_vip_res := famo_private.apply_vip_entitlement(
      v_order.recipient_user_id,
      v_order.vip_tier,
      v_order.vip_days,
      v_order.item_key,
      'paypal:' || v_clean_cap
    );

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_vip_gift' ELSE 'paypal_vip_purchase' END,
      0,
      0,
      CASE WHEN v_is_gift
        THEN 'PayPal Gift: ' || v_order.item_key || ' for #' || COALESCE(v_recipient_profile_id::text, '')
        ELSE 'PayPal VIP Subscription: ' || v_order.item_key
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd)
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'vip',
        'VIP Membership Gift Received',
        v_buyer_name || ' gifted you ' || v_order.item_key || ' (' || v_order.vip_days::text || ' days).' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'vip',
        'VIP Membership Activated',
        'Your ' || v_order.item_key || ' membership is now active for ' || v_order.vip_days::text || ' days via PayPal.'
      );
    END IF;

  ELSIF v_order.order_kind = 'store_item' THEN
    SELECT name_en, slot, COALESCE(revision, 1), default_duration_days
    INTO v_item_name, v_item_slot, v_item_rev, v_item_default_days
    FROM public.store_catalog_items
    WHERE item_code = v_order.item_key;

    v_store_days := CASE
      WHEN (v_order.metadata ? 'store_duration_resolved') THEN v_order.store_duration_days
      ELSE COALESCE(v_order.store_duration_days, v_item_default_days)
    END;

    SELECT ca.id, ca.expires_at
    INTO v_existing_award_id, v_existing_expires_at
    FROM famo_private.cosmetic_awards ca
    WHERE ca.user_id = v_order.recipient_user_id
      AND ca.item_id = v_order.virtual_item_id
      AND ca.revoked_at IS NULL
      AND (ca.expires_at IS NULL OR ca.expires_at > now())
    ORDER BY (ca.expires_at IS NULL) DESC, ca.expires_at DESC NULLS FIRST
    LIMIT 1
    FOR UPDATE;

    IF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NULL THEN
      v_award_id := v_existing_award_id;
      v_expires_at := NULL;
    ELSIF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NOT NULL THEN
      UPDATE famo_private.cosmetic_awards
      SET expires_at = CASE
            WHEN v_store_days IS NULL THEN NULL
            ELSE GREATEST(expires_at, now()) + make_interval(days => v_store_days)
          END,
          context = context || jsonb_build_object(
            'extended_at', now(),
            'duration_days', v_store_days,
            'capture_id', v_clean_cap,
            'last_buyer_id', v_order.buyer_user_id
          )
      WHERE id = v_existing_award_id
      RETURNING id, expires_at INTO v_award_id, v_expires_at;
    ELSE
      SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
      INTO v_next_ord
      FROM famo_private.cosmetic_awards ca
      WHERE ca.competition_id = v_store_ns
        AND ca.mode = CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END
        AND ca.user_id = v_order.recipient_user_id
        AND ca.rule_id = v_order.virtual_item_id;

      INSERT INTO famo_private.cosmetic_awards (
        user_id, competition_id, mode, rule_id, reward_ordinal,
        item_id, revision, context, granted_at, expires_at
      )
      VALUES (
        v_order.recipient_user_id,
        v_store_ns,
        CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END,
        v_order.virtual_item_id,
        v_next_ord,
        v_order.virtual_item_id,
        COALESCE(v_item_rev, 1),
        jsonb_build_object(
          'item_code', v_order.item_key,
          'buyer_id', v_order.buyer_user_id,
          'capture_id', v_clean_cap,
          'duration_days', v_store_days
        ),
        now(),
        CASE
          WHEN v_store_days IS NULL THEN NULL
          ELSE now() + make_interval(days => v_store_days)
        END
      )
      RETURNING id, expires_at INTO v_award_id, v_expires_at;
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_store_gift' ELSE 'paypal_store_purchase' END,
      0,
      0,
      'PayPal Store: "' || COALESCE(v_item_name, v_order.item_key) || '"' || COALESCE(' (' || v_store_days::text || 'd)', '') || ' ($' || v_order.amount_usd::text || ')',
      jsonb_build_object(
        'payment_order_id', v_order.id,
        'capture_id', v_clean_cap,
        'award_id', v_award_id,
        'duration_days', v_store_days
      )
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'store',
        'Store Gift Received',
        v_buyer_name || ' sent you "' || COALESCE(v_item_name, v_order.item_key) || '"' || COALESCE(' (' || v_store_days::text || ' days)', '') || ' from the Famo Store! Equip it in your Inventory.' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
    END IF;

  ELSIF v_order.order_kind = 'agent_package' THEN
    SELECT * INTO v_pkg FROM public.recharge_packages WHERE id = v_order.agent_package_id;

    INSERT INTO public.recharge_agent_topups (agent_user_id, agent_profile_id, amount, reason)
    VALUES (
      v_order.recipient_user_id,
      v_recipient_profile_id,
      v_order.coins_to_credit,
      'PayPal Wholesale Package ' || COALESCE(v_pkg.name, v_order.item_key) || ' (' || v_clean_cap || ')'
    );

    IF v_pkg.id IS NOT NULL THEN
      INSERT INTO public.recharge_package_purchases (
        agent_user_id, package_id, price_paid_usd, base_coins, bonus_coins, total_coins_granted, status
      )
      VALUES (
        v_order.recipient_user_id,
        v_pkg.id,
        v_order.amount_usd,
        v_pkg.base_coins,
        v_order.coins_to_credit - v_pkg.base_coins,
        v_order.coins_to_credit,
        'completed'
      );
    END IF;

    PERFORM famo_private.send_official_system_notification(
      NULL, v_order.recipient_user_id, 'admin_system', 'agency',
      'Wholesale Agent Balance Credited',
      v_order.coins_to_credit::text || ' wholesale Coins were credited to your Recharge Agent inventory via PayPal.'
    );
  END IF;

  UPDATE public.payment_orders
  SET status = 'completed',
      provider_order_id = COALESCE(provider_order_id, p_provider_order_id),
      provider_capture_id = v_clean_cap,
      completed_at = now(),
      metadata = metadata
        || COALESCE(p_raw_meta, '{}'::jsonb)
        || jsonb_strip_nulls(jsonb_build_object(
          'award_id', v_award_id,
          'slot', v_item_slot,
          'expires_at', v_expires_at,
          'store_duration_days', v_store_days
        ))
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_completed', false,
    'order_id', v_order.id,
    'order_kind', v_order.order_kind,
    'coins_credited', v_order.coins_to_credit,
    'vip_tier', v_order.vip_tier,
    'recipient_user_id', v_order.recipient_user_id,
    'award_id', v_award_id,
    'slot', v_item_slot,
    'expires_at', v_expires_at,
    'duration_days', v_store_days
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. User Bag Gift expiry duration (FAMO-000006)
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_bag_items
  ADD COLUMN IF NOT EXISTS expires_at timestamptz DEFAULT NULL;

CREATE OR REPLACE FUNCTION public.admin_grant_gift_to_user_bag(
  p_target_user_id uuid,
  p_gift_id bigint,
  p_quantity integer DEFAULT 1,
  p_reason text DEFAULT NULL::text,
  p_duration_days integer DEFAULT NULL::integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_qty integer := greatest(1, least(500, COALESCE(p_quantity, 1)));
  v_days integer := CASE
    WHEN p_duration_days IS NULL OR p_duration_days <= 0 THEN NULL
    ELSE least(3650, p_duration_days)
  END;
  v_grant_expires timestamptz := CASE
    WHEN p_duration_days IS NULL OR p_duration_days <= 0 THEN NULL
    ELSE now() + make_interval(days => least(3650, p_duration_days))
  END;
  v_gift public.gift_catalog%ROWTYPE;
  v_new_qty integer;
  v_final_expires timestamptz;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_gifts') THEN
    RAISE EXCEPTION 'gift_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'target_user_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.user_bag_items (user_id, gift_id, quantity, acquired_at, acquired_from, expires_at)
  VALUES (
    p_target_user_id,
    p_gift_id,
    v_qty,
    now(),
    COALESCE(NULLIF(btrim(p_reason), ''), 'admin_grant'),
    v_grant_expires
  )
  ON CONFLICT (user_id, gift_id) DO UPDATE SET
    quantity = CASE
      WHEN public.user_bag_items.expires_at IS NOT NULL AND public.user_bag_items.expires_at <= now() THEN EXCLUDED.quantity
      ELSE public.user_bag_items.quantity + EXCLUDED.quantity
    END,
    acquired_at = now(),
    acquired_from = EXCLUDED.acquired_from,
    expires_at = CASE
      WHEN public.user_bag_items.expires_at IS NOT NULL AND public.user_bag_items.expires_at <= now() THEN EXCLUDED.expires_at
      WHEN public.user_bag_items.expires_at IS NULL OR EXCLUDED.expires_at IS NULL THEN NULL
      ELSE GREATEST(public.user_bag_items.expires_at, EXCLUDED.expires_at)
    END
  RETURNING quantity, expires_at INTO v_new_qty, v_final_expires;

  PERFORM famo_private.send_official_system_notification(
    v_actor,
    p_target_user_id,
    'admin_system',
    'gift',
    'Bag Gift Granted',
    'You received x' || v_qty::text || ' "' || COALESCE(v_gift.name_ar, v_gift.name_en) || '"' ||
    COALESCE(' (valid for ' || v_days::text || ' days)', '') ||
    ' in your Famo Gift Bag!'
  );

  RETURN jsonb_build_object(
    'success', true,
    'gift_id', p_gift_id,
    'added', v_qty,
    'total_quantity', v_new_qty,
    'duration_days', v_days,
    'expires_at', v_final_expires
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_grant_gift_to_user_bag(
  uuid, bigint, integer, text, integer
) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_user_bag(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_items jsonb;
BEGIN
  IF NOT ((current_setting('role', true) = 'service_role' OR (session_user = 'postgres' AND coalesce(current_setting('role', true), 'none') IN ('none', 'postgres'))) OR (auth.uid() IS NOT NULL AND p_user_id = auth.uid())) IS TRUE THEN
    RAISE EXCEPTION 'bag_read_denied' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', ubi.id,
      'gift_id', ubi.gift_id,
      'gift_code', gc.code,
      'quantity', ubi.quantity,
      'acquired_at', ubi.acquired_at,
      'expires_at', ubi.expires_at,
      'gift_name', gc.name_en,
      'gift_name_ar', gc.name_ar,
      'gift_icon', gc.icon_url,
      'gems_awarded', gc.gems_awarded,
      'animation_type', gc.animation_type,
      'animation_asset_url', gc.animation_asset_url
    )
    ORDER BY ubi.acquired_at DESC
  )
  INTO v_items
  FROM public.user_bag_items ubi
  JOIN public.gift_catalog gc ON gc.id = ubi.gift_id
  WHERE ubi.user_id = p_user_id
    AND ubi.quantity > 0
    AND (ubi.expires_at IS NULL OR ubi.expires_at > now());

  RETURN jsonb_build_object(
    'success', true,
    'items', COALESCE(v_items, '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_competition_source bigint;
  v_quantity integer;
  v_expires_at timestamptz;
  v_gift public.gift_catalog%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id, p_receiver_id, p_gift_id, p_room_id, false);

  SELECT quantity, expires_at
    INTO v_quantity, v_expires_at
    FROM public.user_bag_items
   WHERE user_id = p_user_id AND gift_id = p_gift_id
   FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  IF v_expires_at IS NOT NULL AND v_expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'bag_gift_expired');
  END IF;

  UPDATE public.user_bag_items
     SET quantity = quantity - 1
   WHERE user_id = p_user_id AND gift_id = p_gift_id;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;

  IF COALESCE(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
       SET gems = gems + v_gift.gems_awarded, updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO public.live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  )
  VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, COALESCE(v_gift.gems_awarded, 0), 1
  )
  RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('bag_event', v_competition_source, p_gift_id, p_user_id, p_receiver_id);

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_competition_source,
    'coins_spent', 0,
    'gems_awarded', COALESCE(v_gift.gems_awarded, 0),
    'effect_level', COALESCE(v_gift.effect_level, 'small'),
    'animation_type', COALESCE(v_gift.animation_type, 'floating'),
    'remaining_quantity', v_quantity - 1
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Seasonal gift scheduling + custom gift validity enforcement (FAMO-000019 + FAMO-000006)
-- ---------------------------------------------------------------------------
ALTER TABLE public.gift_catalog
  ADD COLUMN IF NOT EXISTS is_seasonal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS season_label_en text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_label_ar text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_starts_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_ends_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS season_manual_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_priority integer NOT NULL DEFAULT 0;

CREATE OR REPLACE VIEW public.v_active_gift_catalog AS
SELECT
  id,
  code,
  name_en,
  name_ar,
  icon_url,
  cost,
  gems_awarded AS reward_gems,
  reward_level,
  sort_order,
  is_active,
  created_at,
  is_profile_gift_enabled,
  is_room_gift_enabled,
  category,
  bag_only,
  is_vip_only,
  is_lucky,
  animation_type,
  effect_level,
  animation_asset_url,
  animation_duration_ms,
  exclusive_user_id,
  exclusive_valid_until,
  is_seasonal,
  season_label_en,
  season_label_ar,
  season_starts_at,
  season_ends_at,
  season_manual_active,
  pin_priority
FROM public.gift_catalog
WHERE is_active = true
  AND public.is_seasonal_window_open(is_seasonal, season_starts_at, season_ends_at, season_manual_active);

CREATE OR REPLACE FUNCTION famo_private.assert_gift_ingress(
  p_sender uuid,
  p_receiver uuid,
  p_gift_id bigint,
  p_room_id uuid DEFAULT NULL::uuid,
  p_paid boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  g public.gift_catalog;
BEGIN
  IF auth.uid() IS NULL OR p_sender IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_receiver IS NULL OR p_receiver = p_sender THEN
    RAISE EXCEPTION 'invalid_gift_recipient';
  END IF;

  IF EXISTS (SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p_receiver)
     OR famo_private.is_demo_visitor_account(p_receiver) THEN
    RAISE EXCEPTION 'cannot_gift_demo_visitor' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_recipient_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks
     WHERE (blocker = p_sender AND blocked = p_receiver)
        OR (blocker = p_receiver AND blocked = p_sender)
  ) THEN
    RAISE EXCEPTION 'gift_access_denied' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NOT NULL THEN
    IF NOT COALESCE(public.room_admission_access(p_room_id), false)
       OR NOT COALESCE(public.room_voice_access(p_room_id), false) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM public.live_room_participants lrp
       WHERE lrp.room_id = p_room_id
         AND lrp.user_id = p_receiver
         AND lrp.left_at IS NULL
         AND COALESCE(lrp.is_banned, false) = false
         AND (lrp.banned_until IS NULL OR lrp.banned_until <= clock_timestamp())
         AND lrp.admitted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'receiver_not_in_room' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO g FROM public.gift_catalog WHERE id = p_gift_id FOR SHARE;
  IF NOT FOUND
     OR (p_paid AND g.is_active IS DISTINCT FROM true)
     OR g.cost IS NULL
     OR g.cost < 0
     OR COALESCE(g.gems_awarded, 0) < 0 THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND (COALESCE(g.bag_only, false) OR (g.cost = 0 AND COALESCE(g.gems_awarded, 0) > 0)) THEN
    RAISE EXCEPTION 'gift_requires_bag_item';
  END IF;

  IF p_paid AND COALESCE(g.is_seasonal, false)
     AND NOT public.is_seasonal_window_open(g.is_seasonal, g.season_starts_at, g.season_ends_at, g.season_manual_active) THEN
    RAISE EXCEPTION 'gift_season_closed' USING ERRCODE = '22023';
  END IF;

  IF p_paid AND COALESCE(g.is_exclusive, false) AND (
    (g.exclusive_user_id IS NOT NULL AND g.exclusive_user_id IS DISTINCT FROM p_sender)
    OR (g.exclusive_valid_until IS NOT NULL AND g.exclusive_valid_until <= now())
  ) THEN
    RAISE EXCEPTION 'gift_not_available';
  END IF;

  IF p_paid AND COALESCE(g.is_vip_only, false) AND NOT (
    staff_fairness_lab.staff_tool_access(p_sender, 'vip_gift_catalog')
    OR EXISTS (
      SELECT 1 FROM public.profiles
       WHERE id = p_sender AND is_vip = true AND vip_until > now()
    )
  ) THEN
    RAISE EXCEPTION 'gift_requires_vip';
  END IF;
END;
$function$;

COMMIT;

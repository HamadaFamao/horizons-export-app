-- Phase 7 Round 2: Strict Defense-in-Depth on Wallets, Coin Purchase Consent/Price Checks,
-- and Hardened PayPal Fulfillment Verification.

BEGIN;

-- 1. Remove legacy direct UPDATE policy & write privileges on public.wallets
DROP POLICY IF EXISTS "Users can update own wallet" ON public.wallets;
REVOKE INSERT, UPDATE, DELETE ON public.wallets FROM PUBLIC, anon, authenticated;

-- 2. Economy Coin-Spend Kill Switches (Admins can toggle Coin VIP/Store checkout on/off)
ALTER TABLE public.economy_platform_config
  ADD COLUMN IF NOT EXISTS allow_coin_vip_purchase boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_coin_store_purchase boolean NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.admin_get_economy_gateway_settings();
CREATE OR REPLACE FUNCTION public.admin_get_economy_gateway_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.economy_platform_config%ROWTYPE;
  v_has_secret boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT length(btrim(COALESCE(s.paypal_client_secret, ''))) > 0
  INTO v_has_secret
  FROM famo_private.payment_gateway_secrets s
  WHERE s.id = 1;

  RETURN jsonb_build_object(
    'coins_per_usd', v_cfg.coins_per_usd,
    'gems_to_coins_per_1000', v_cfg.gems_to_coins_per_1000,
    'min_gems_conversion', v_cfg.min_gems_conversion,
    'coin_gift_fee_percent', v_cfg.coin_gift_fee_percent,
    'allow_coin_vip_purchase', COALESCE(v_cfg.allow_coin_vip_purchase, true),
    'allow_coin_store_purchase', COALESCE(v_cfg.allow_coin_store_purchase, true),
    'paypal_enabled', v_cfg.paypal_enabled,
    'paypal_mode', v_cfg.paypal_mode,
    'paypal_client_id', v_cfg.paypal_client_id,
    'paypal_currency', v_cfg.paypal_currency,
    'has_paypal_secret', COALESCE(v_has_secret, false),
    'updated_at', v_cfg.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_economy_gateway_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_economy_gateway_settings() TO authenticated;

DROP FUNCTION IF EXISTS public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text);
CREATE OR REPLACE FUNCTION public.admin_save_economy_gateway_settings(
  p_gems_to_coins_per_1000 integer,
  p_min_gems_conversion integer,
  p_coin_gift_fee_percent integer,
  p_paypal_enabled boolean,
  p_paypal_mode text,
  p_paypal_client_id text,
  p_paypal_client_secret text DEFAULT NULL,
  p_allow_coin_vip_purchase boolean DEFAULT true,
  p_allow_coin_store_purchase boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_mode text := lower(btrim(COALESCE(p_paypal_mode, 'live')));
  v_clean_cid text := btrim(COALESCE(p_paypal_client_id, ''));
  v_clean_sec text := btrim(COALESCE(p_paypal_client_secret, ''));
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_gems_to_coins_per_1000 IS NULL OR p_gems_to_coins_per_1000 < 100 OR p_gems_to_coins_per_1000 > 750 THEN
    RAISE EXCEPTION 'gems_conversion_rate_must_be_100_to_750' USING ERRCODE = '22023';
  END IF;

  IF p_min_gems_conversion IS NULL OR p_min_gems_conversion < 100 THEN
    RAISE EXCEPTION 'min_gems_conversion_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_coin_gift_fee_percent IS NULL OR p_coin_gift_fee_percent < 0 OR p_coin_gift_fee_percent > 20 THEN
    RAISE EXCEPTION 'coin_gift_fee_must_be_0_to_20' USING ERRCODE = '22023';
  END IF;

  IF v_clean_mode NOT IN ('live', 'sandbox') THEN
    RAISE EXCEPTION 'paypal_mode_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.economy_platform_config
  SET gems_to_coins_per_1000 = p_gems_to_coins_per_1000,
      min_gems_conversion = p_min_gems_conversion,
      coin_gift_fee_percent = p_coin_gift_fee_percent,
      paypal_enabled = COALESCE(p_paypal_enabled, false),
      paypal_mode = v_clean_mode,
      paypal_client_id = v_clean_cid,
      allow_coin_vip_purchase = COALESCE(p_allow_coin_vip_purchase, true),
      allow_coin_store_purchase = COALESCE(p_allow_coin_store_purchase, true),
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  IF length(v_clean_sec) > 0 THEN
    UPDATE famo_private.payment_gateway_secrets
    SET paypal_client_secret = v_clean_sec,
        updated_at = now(),
        updated_by = v_uid
    WHERE id = 1;
  END IF;

  RETURN public.admin_get_economy_gateway_settings();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text, boolean, boolean) TO authenticated;

-- 3. Strict Price & Permission Guards on Wallet-Coin Purchase RPCs
DROP FUNCTION IF EXISTS public.purchase_or_gift_vip_with_coins(text, bigint, text);
CREATE OR REPLACE FUNCTION public.purchase_or_gift_vip_with_coins(
  p_plan_key text,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_message text DEFAULT NULL,
  p_expected_coins integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_buyer_uid uuid := auth.uid();
  v_allow_coins boolean := true;
  v_plan public.vip_plan_catalog%ROWTYPE;
  v_target_uid uuid;
  v_target_profile_id bigint;
  v_target_name text;
  v_buyer_name text;
  v_wallet public.wallets%ROWTYPE;
  v_vip_res jsonb;
  v_is_gift boolean := false;
  v_note text := NULLIF(left(btrim(COALESCE(p_message, '')), 180), '');
BEGIN
  IF v_buyer_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(allow_coin_vip_purchase, true) INTO v_allow_coins
  FROM public.economy_platform_config WHERE id = 1;

  IF NOT COALESCE(v_allow_coins, true) THEN
    RAISE EXCEPTION 'coin_purchase_disabled_use_electronic_checkout' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_plan
  FROM public.vip_plan_catalog
  WHERE plan_key = btrim(COALESCE(p_plan_key, ''))
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vip_plan_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_coins IS NOT NULL AND p_expected_coins <> v_plan.price_coins THEN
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

  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES (v_buyer_uid, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_buyer_uid FOR UPDATE;

  IF COALESCE(v_wallet.coins, 0) < v_plan.price_coins THEN
    RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_plan.price_coins, updated_at = now()
  WHERE user_id = v_buyer_uid;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_buyer_uid,
    CASE WHEN v_is_gift THEN 'vip_gift_purchase' ELSE 'vip_purchase' END,
    -v_plan.price_coins,
    0,
    CASE WHEN v_is_gift
      THEN 'Gifted ' || v_plan.name_en || ' to #' || v_target_profile_id::text
      ELSE 'Activated ' || v_plan.name_en || ' with Wallet Coins'
    END,
    jsonb_build_object('plan_key', v_plan.plan_key, 'tier', v_plan.tier_number, 'recipient_id', v_target_uid, 'recipient_profile_id', v_target_profile_id)
  );

  v_vip_res := famo_private.apply_vip_entitlement(
    v_target_uid,
    v_plan.tier_number,
    v_plan.duration_days,
    v_plan.plan_key,
    'coins:' || v_buyer_uid::text || ':' || extract(epoch from clock_timestamp())::bigint::text
  );

  IF v_is_gift THEN
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'vip',
      'VIP Membership Gift Received',
      v_buyer_name || ' gifted you ' || v_plan.name_en || ' (' || v_plan.duration_days::text || ' days).' || COALESCE(' Note: ' || v_note, '')
    );
  ELSE
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'vip',
      'VIP Membership Activated',
      'Your ' || v_plan.name_en || ' membership is now active for ' || v_plan.duration_days::text || ' days.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_gift', v_is_gift,
    'plan_key', v_plan.plan_key,
    'tier', (v_vip_res->>'tier')::integer,
    'vip_until', v_vip_res->>'vip_until',
    'coins_spent', v_plan.price_coins,
    'coins_after', v_wallet.coins - v_plan.price_coins,
    'recipient_name', v_target_name,
    'recipient_profile_id', v_target_profile_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_or_gift_vip_with_coins(text, bigint, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_or_gift_vip_with_coins(text, bigint, text, integer) TO authenticated;

DROP FUNCTION IF EXISTS public.purchase_or_gift_store_cosmetic(text, bigint, text);
CREATE OR REPLACE FUNCTION public.purchase_or_gift_store_cosmetic(
  p_item_code text,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_message text DEFAULT NULL,
  p_expected_coins integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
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

  IF p_expected_coins IS NOT NULL AND p_expected_coins <> v_item.price_coins THEN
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

  IF EXISTS (
    SELECT 1 FROM famo_private.cosmetic_awards ca
    WHERE ca.user_id = v_target_uid
      AND ca.item_id = v_item.virtual_item_id
      AND ca.revoked_at IS NULL
      AND ca.expires_at IS NULL
  ) THEN
    RAISE EXCEPTION 'recipient_already_owns_item' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES (v_buyer_uid, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_buyer_uid FOR UPDATE;

  IF COALESCE(v_wallet.coins, 0) < v_item.price_coins THEN
    RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_item.price_coins, updated_at = now()
  WHERE user_id = v_buyer_uid;

  v_mode := CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END;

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
    jsonb_build_object('item_code', v_item.item_code, 'buyer_id', v_buyer_uid, 'price_coins', v_item.price_coins),
    now(),
    NULL
  )
  RETURNING id INTO v_award_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_buyer_uid,
    v_mode,
    -v_item.price_coins,
    0,
    CASE WHEN v_is_gift
      THEN 'Gifted Store item "' || v_item.name_en || '" to #' || v_target_profile_id::text
      ELSE 'Purchased Store item "' || v_item.name_en || '"'
    END,
    jsonb_build_object('item_code', v_item.item_code, 'award_id', v_award_id, 'recipient_id', v_target_uid)
  );

  IF v_is_gift THEN
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'store',
      'Store Gift Received',
      v_buyer_name || ' sent you "' || v_item.name_en || '" from the Famo Store! Equip it in your Inventory.' || COALESCE(' Note: ' || v_note, '')
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'award_id', v_award_id,
    'item_code', v_item.item_code,
    'slot', v_item.slot,
    'is_gift', v_is_gift,
    'coins_spent', v_item.price_coins,
    'coins_after', v_wallet.coins - v_item.price_coins
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_or_gift_store_cosmetic(text, bigint, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_or_gift_store_cosmetic(text, bigint, text, integer) TO authenticated;

-- 4. Hardened PayPal Fulfillment Verification (Require non-empty Capture ID & Bound Provider Order ID)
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
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_clean_cap text := NULLIF(btrim(COALESCE(p_provider_capture_id, '')), '');
  v_buyer_name text;
  v_recipient_profile_id bigint;
  v_is_gift boolean;
  v_store_ns constant uuid := '00000000-0000-0000-0000-000000000701'::uuid;
  v_next_ord integer;
  v_item_name text;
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
      'order_kind', v_order.order_kind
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
    SELECT name_en INTO v_item_name FROM public.store_catalog_items WHERE item_code = v_order.item_key;

    IF NOT EXISTS (
      SELECT 1 FROM famo_private.cosmetic_awards ca
      WHERE ca.user_id = v_order.recipient_user_id
        AND ca.item_id = v_order.virtual_item_id
        AND ca.revoked_at IS NULL
        AND ca.expires_at IS NULL
    ) THEN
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
        1,
        jsonb_build_object('item_code', v_order.item_key, 'buyer_id', v_order.buyer_user_id, 'capture_id', v_clean_cap),
        now(),
        NULL
      );
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_store_gift' ELSE 'paypal_store_purchase' END,
      0,
      0,
      'PayPal Store: "' || COALESCE(v_item_name, v_order.item_key) || '" ($' || v_order.amount_usd::text || ')',
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap)
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'store',
        'Store Gift Received',
        v_buyer_name || ' sent you "' || COALESCE(v_item_name, v_order.item_key) || '" from the Famo Store! Equip it in your Inventory.' || COALESCE(' Note: ' || v_order.gift_message, '')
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
      metadata = metadata || COALESCE(p_raw_meta, '{}'::jsonb)
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_completed', false,
    'order_id', v_order.id,
    'order_kind', v_order.order_kind,
    'coins_credited', v_order.coins_to_credit,
    'vip_tier', v_order.vip_tier,
    'recipient_user_id', v_order.recipient_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_fulfill_paypal_order(uuid, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_fulfill_paypal_order(uuid, text, text, numeric, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

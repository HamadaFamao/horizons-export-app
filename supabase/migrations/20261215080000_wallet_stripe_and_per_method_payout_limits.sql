-- ============================================================================
-- Wallet, Stripe Gateway (Cards / Apple Pay / Google Pay / Vipps Norway),
-- Per-Method Payout Minimums, Norway & Europe Local Wallets, and Withdrawal Tracker
-- ============================================================================

-- 1. Stripe configuration columns & private secrets storage
ALTER TABLE public.economy_platform_config
  ADD COLUMN IF NOT EXISTS stripe_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stripe_mode text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS stripe_publishable_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS stripe_test_publishable_key text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS stripe_currency text NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS stripe_vipps_nok_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS stripe_nok_per_usd numeric(10,4) NOT NULL DEFAULT 10.80;

ALTER TABLE famo_private.payment_gateway_secrets
  ADD COLUMN IF NOT EXISTS stripe_secret_key text,
  ADD COLUMN IF NOT EXISTS stripe_test_secret_key text,
  ADD COLUMN IF NOT EXISTS stripe_webhook_secret text,
  ADD COLUMN IF NOT EXISTS stripe_test_webhook_secret text;

-- 2. Service helper to resolve active Stripe credentials (service_role only)
CREATE OR REPLACE FUNCTION public.service_get_stripe_credentials()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_cfg public.economy_platform_config%ROWTYPE;
  v_sec famo_private.payment_gateway_secrets%ROWTYPE;
  v_mode text;
  v_pk text;
  v_sk text;
  v_wh text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT * INTO v_sec FROM famo_private.payment_gateway_secrets WHERE id = 1;

  v_mode := CASE WHEN lower(btrim(COALESCE(v_cfg.stripe_mode, 'live'))) = 'test' THEN 'test' ELSE 'live' END;
  v_pk := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_cfg.stripe_test_publishable_key, '')) ELSE btrim(COALESCE(v_cfg.stripe_publishable_key, '')) END;
  v_sk := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.stripe_test_secret_key, '')) ELSE btrim(COALESCE(v_sec.stripe_secret_key, '')) END;
  v_wh := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.stripe_test_webhook_secret, '')) ELSE btrim(COALESCE(v_sec.stripe_webhook_secret, '')) END;

  RETURN jsonb_build_object(
    'enabled', COALESCE(v_cfg.stripe_enabled, false),
    'mode', v_mode,
    'publishable_key', v_pk,
    'secret_key', v_sk,
    'webhook_secret', v_wh,
    'currency', upper(btrim(COALESCE(NULLIF(v_cfg.stripe_currency, ''), 'USD'))),
    'vipps_nok_enabled', COALESCE(v_cfg.stripe_vipps_nok_enabled, true),
    'nok_per_usd', COALESCE(v_cfg.stripe_nok_per_usd, 10.80)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_get_stripe_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_get_stripe_credentials() TO service_role;

-- 3. Update admin_get_economy_gateway_settings to include Stripe fields
CREATE OR REPLACE FUNCTION public.admin_get_economy_gateway_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.economy_platform_config%ROWTYPE;
  v_sec famo_private.payment_gateway_secrets%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT * INTO v_sec FROM famo_private.payment_gateway_secrets WHERE id = 1;

  RETURN jsonb_build_object(
    'coins_per_usd', v_cfg.coins_per_usd,
    'gems_to_coins_per_1000', v_cfg.gems_to_coins_per_1000,
    'min_gems_conversion', v_cfg.min_gems_conversion,
    'coin_gift_fee_percent', v_cfg.coin_gift_fee_percent,
    'allow_coin_vip_purchase', COALESCE(v_cfg.allow_coin_vip_purchase, true),
    'allow_coin_store_purchase', COALESCE(v_cfg.allow_coin_store_purchase, true),
    'paypal_enabled', COALESCE(v_cfg.paypal_enabled, false),
    'paypal_mode', COALESCE(v_cfg.paypal_mode, 'live'),
    'paypal_client_id', COALESCE(v_cfg.paypal_client_id, ''),
    'paypal_sandbox_client_id', COALESCE(v_cfg.paypal_sandbox_client_id, ''),
    'paypal_currency', COALESCE(v_cfg.paypal_currency, 'USD'),
    'has_paypal_secret', (length(btrim(COALESCE(v_sec.paypal_client_secret, ''))) > 0),
    'has_paypal_sandbox_secret', (length(btrim(COALESCE(v_sec.paypal_sandbox_client_secret, ''))) > 0),
    'stripe_enabled', COALESCE(v_cfg.stripe_enabled, false),
    'stripe_mode', COALESCE(v_cfg.stripe_mode, 'live'),
    'stripe_publishable_key', COALESCE(v_cfg.stripe_publishable_key, ''),
    'stripe_test_publishable_key', COALESCE(v_cfg.stripe_test_publishable_key, ''),
    'stripe_currency', COALESCE(v_cfg.stripe_currency, 'USD'),
    'stripe_vipps_nok_enabled', COALESCE(v_cfg.stripe_vipps_nok_enabled, true),
    'stripe_nok_per_usd', COALESCE(v_cfg.stripe_nok_per_usd, 10.80),
    'has_stripe_secret', (length(btrim(COALESCE(v_sec.stripe_secret_key, ''))) > 0),
    'has_stripe_test_secret', (length(btrim(COALESCE(v_sec.stripe_test_secret_key, ''))) > 0),
    'has_stripe_webhook_secret', (length(btrim(COALESCE(v_sec.stripe_webhook_secret, ''))) > 0),
    'has_stripe_test_webhook_secret', (length(btrim(COALESCE(v_sec.stripe_test_webhook_secret, ''))) > 0),
    'updated_at', v_cfg.updated_at
  );
END;
$$;

-- 4. Save Stripe gateway settings without wiping saved secrets when left blank
CREATE OR REPLACE FUNCTION public.admin_save_stripe_gateway_settings(
  p_stripe_enabled boolean,
  p_stripe_mode text,
  p_stripe_currency text DEFAULT 'USD',
  p_stripe_vipps_nok_enabled boolean DEFAULT true,
  p_stripe_nok_per_usd numeric DEFAULT 10.80,
  p_stripe_publishable_key text DEFAULT NULL,
  p_stripe_secret_key text DEFAULT NULL,
  p_stripe_webhook_secret text DEFAULT NULL,
  p_stripe_test_publishable_key text DEFAULT NULL,
  p_stripe_test_secret_key text DEFAULT NULL,
  p_stripe_test_webhook_secret text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := lower(btrim(COALESCE(p_stripe_mode, 'live')));
  v_curr text := upper(btrim(COALESCE(NULLIF(p_stripe_currency, ''), 'USD')));
  v_pk text := CASE WHEN p_stripe_publishable_key IS NULL THEN NULL ELSE btrim(p_stripe_publishable_key) END;
  v_test_pk text := CASE WHEN p_stripe_test_publishable_key IS NULL THEN NULL ELSE btrim(p_stripe_test_publishable_key) END;
  v_sk text := btrim(COALESCE(p_stripe_secret_key, ''));
  v_test_sk text := btrim(COALESCE(p_stripe_test_secret_key, ''));
  v_wh text := btrim(COALESCE(p_stripe_webhook_secret, ''));
  v_test_wh text := btrim(COALESCE(p_stripe_test_webhook_secret, ''));
  v_nok_rate numeric := COALESCE(p_stripe_nok_per_usd, 10.80);
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('live', 'test') THEN
    RAISE EXCEPTION 'stripe_mode_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_curr NOT IN ('USD', 'EUR', 'NOK', 'GBP') THEN
    RAISE EXCEPTION 'stripe_currency_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_nok_rate < 1 OR v_nok_rate > 100 THEN
    RAISE EXCEPTION 'stripe_nok_rate_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.economy_platform_config
  SET stripe_enabled = COALESCE(p_stripe_enabled, false),
      stripe_mode = v_mode,
      stripe_currency = v_curr,
      stripe_vipps_nok_enabled = COALESCE(p_stripe_vipps_nok_enabled, true),
      stripe_nok_per_usd = v_nok_rate,
      stripe_publishable_key = CASE WHEN v_pk IS NOT NULL THEN v_pk ELSE stripe_publishable_key END,
      stripe_test_publishable_key = CASE WHEN v_test_pk IS NOT NULL THEN v_test_pk ELSE stripe_test_publishable_key END,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  UPDATE famo_private.payment_gateway_secrets
  SET stripe_secret_key = CASE WHEN length(v_sk) > 0 THEN v_sk ELSE stripe_secret_key END,
      stripe_test_secret_key = CASE WHEN length(v_test_sk) > 0 THEN v_test_sk ELSE stripe_test_secret_key END,
      stripe_webhook_secret = CASE WHEN length(v_wh) > 0 THEN v_wh ELSE stripe_webhook_secret END,
      stripe_test_webhook_secret = CASE WHEN length(v_test_wh) > 0 THEN v_test_wh ELSE stripe_test_webhook_secret END,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  RETURN public.admin_get_economy_gateway_settings();
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_save_stripe_gateway_settings(boolean, text, text, boolean, numeric, text, text, text, text, text, text) TO authenticated;

-- 5. Provider-agnostic atomic fulfillment RPC for Stripe (and compatible providers)
CREATE OR REPLACE FUNCTION public.service_fulfill_payment_order(
  p_order_id uuid,
  p_provider text,
  p_provider_order_id text,
  p_provider_capture_id text,
  p_captured_amount numeric,
  p_captured_currency text,
  p_raw_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_clean_cap text := NULLIF(btrim(COALESCE(p_provider_capture_id, '')), '');
  v_provider text := lower(btrim(COALESCE(p_provider, 'stripe')));
  v_provider_label text := CASE WHEN lower(btrim(COALESCE(p_provider, ''))) = 'paypal' THEN 'PayPal' ELSE 'Stripe' END;
  v_expected_curr text;
  v_expected_amount numeric;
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

  IF v_clean_cap IS NULL OR length(v_clean_cap) < 4 THEN
    RAISE EXCEPTION 'invalid_capture_id' USING ERRCODE = '22023';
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
      'coins_credited', v_order.coins_to_credit,
      'vip_tier', v_order.vip_tier,
      'recipient_user_id', v_order.recipient_user_id,
      'award_id', v_order.metadata->>'award_id',
      'slot', v_order.metadata->>'slot',
      'expires_at', v_order.metadata->>'expires_at',
      'duration_days', v_order.store_duration_days
    );
  END IF;

  IF v_order.provider_order_id IS NOT NULL
     AND p_provider_order_id IS NOT NULL
     AND btrim(p_provider_order_id) <> v_order.provider_order_id THEN
    RAISE EXCEPTION 'provider_order_mismatch' USING ERRCODE = '22023';
  END IF;

  v_expected_curr := upper(COALESCE(NULLIF(v_order.metadata->>'expected_charge_currency', ''), v_order.currency, 'USD'));
  v_expected_amount := COALESCE(
    NULLIF(v_order.metadata->>'expected_charge_amount', '')::numeric,
    v_order.amount_usd
  );

  IF abs(round(COALESCE(p_captured_amount, 0), 2) - round(v_expected_amount, 2)) > 0.05
     OR upper(COALESCE(p_captured_currency, '')) <> v_expected_curr THEN
    UPDATE public.payment_orders
    SET status = 'failed',
        metadata = metadata || jsonb_build_object(
          'mismatch',
          jsonb_build_object(
            'captured_amount', p_captured_amount,
            'captured_currency', p_captured_currency,
            'expected_amount', v_expected_amount,
            'expected_currency', v_expected_curr
          )
        )
    WHERE id = v_order.id;
    RAISE EXCEPTION 'payment_capture_amount_mismatch' USING ERRCODE = '22023';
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
      CASE WHEN v_is_gift THEN v_provider || '_coin_gift' ELSE v_provider || '_coin_topup' END,
      v_order.coins_to_credit,
      0,
      CASE WHEN v_is_gift
        THEN 'Received ' || v_order.coins_to_credit::text || ' Coins gift via ' || v_provider_label || ' from ' || v_buyer_name
        ELSE v_provider_label || ' Coin Pack (' || v_order.item_key || '): +' || v_order.coins_to_credit::text || ' Coins'
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd, 'provider', v_provider)
    );

    IF COALESCE(v_order.coins_to_credit, 0) > 0 THEN
      PERFORM public.process_referral_commission_on_recharge(
        COALESCE(v_order.buyer_user_id, v_order.recipient_user_id),
        v_order.coins_to_credit,
        v_provider || '_coin_pack',
        v_order.id::text
      );
    END IF;

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'wallet',
        'Coin Pack Gift Received',
        v_buyer_name || ' sent you ' || v_order.coins_to_credit::text || ' Coins!' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        v_provider_label || ' Gift Delivered',
        'Your gift of ' || v_order.coins_to_credit::text || ' Coins was delivered to #' || COALESCE(v_recipient_profile_id::text, '') || '.'
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        'Coins Credited Successfully',
        v_order.coins_to_credit::text || ' Coins were added to your Famo wallet via ' || v_provider_label || '.'
      );
    END IF;

  ELSIF v_order.order_kind = 'vip_plan' THEN
    v_vip_res := famo_private.apply_vip_entitlement(
      v_order.recipient_user_id,
      v_order.vip_tier,
      v_order.vip_days,
      v_order.item_key,
      v_provider || ':' || v_clean_cap
    );

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN v_provider || '_vip_gift' ELSE v_provider || '_vip_purchase' END,
      0,
      0,
      CASE WHEN v_is_gift
        THEN v_provider_label || ' Gift: ' || v_order.item_key || ' for #' || COALESCE(v_recipient_profile_id::text, '')
        ELSE v_provider_label || ' VIP Subscription: ' || v_order.item_key
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd, 'provider', v_provider)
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
        'Your ' || v_order.item_key || ' membership is now active for ' || v_order.vip_days::text || ' days via ' || v_provider_label || '.'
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
      CASE WHEN v_is_gift THEN v_provider || '_store_gift' ELSE v_provider || '_store_purchase' END,
      0,
      0,
      v_provider_label || ' Store: "' || COALESCE(v_item_name, v_order.item_key) || '"' || COALESCE(' (' || v_store_days::text || 'd)', '') || ' ($' || v_order.amount_usd::text || ')',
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
      v_provider_label || ' Wholesale Package ' || COALESCE(v_pkg.name, v_order.item_key) || ' (' || v_clean_cap || ')'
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
      v_order.coins_to_credit::text || ' wholesale Coins were credited to your Recharge Agent inventory via ' || v_provider_label || '.'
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
$$;

REVOKE ALL ON FUNCTION public.service_fulfill_payment_order(uuid, text, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_fulfill_payment_order(uuid, text, text, text, numeric, text, jsonb) TO service_role;

-- 6. Calibrate per-method minimums & expand local_wallet to Norway (NO) & Europe (EU)
UPDATE public.payout_methods_config SET min_usd = 20, updated_at = now() WHERE method_code = 'recharge_agent' AND min_usd = 100;
UPDATE public.payout_methods_config SET min_usd = 25, updated_at = now() WHERE method_code = 'paypal' AND min_usd = 100;
UPDATE public.payout_methods_config SET min_usd = 50, updated_at = now() WHERE method_code = 'crypto' AND min_usd = 100;
UPDATE public.payout_methods_config SET min_usd = 100, updated_at = now() WHERE method_code = 'bank_transfer';

UPDATE public.payout_methods_config
SET min_usd = CASE WHEN min_usd = 100 THEN 25 ELSE min_usd END,
    supported_countries = '["EG","SA","JO","IQ","TR","MA","AE","NO","EU"]'::jsonb,
    subtitle_ar = 'Vipps النرويج، SEPA أوروبا، InstaPay، فودافون كاش، STC Pay، CliQ والمحافظ المحلية',
    subtitle_en = 'Vipps Norway, EU SEPA, InstaPay, Vodafone Cash, STC Pay, CliQ & local wallets',
    sub_providers = (
      SELECT jsonb_agg(item)
      FROM (
        SELECT item FROM jsonb_array_elements(COALESCE(sub_providers, '[]'::jsonb)) AS item
        UNION ALL
        SELECT new_sp
        FROM jsonb_array_elements('[
          {"code":"vipps_no","country":"NO","name_ar":"Vipps (النرويج)","name_en":"Vipps Norway","field_hint_ar":"رقم الهاتف النرويجي المسجل في Vipps (+47 / 8 أرقام)","field_hint_en":"Norwegian Vipps phone number (+47 / 8 digits)","is_visible":true},
          {"code":"no_bank","country":"NO","name_ar":"حساب بنكي نرويجي (Kontonummer)","name_en":"Norwegian Bank Account (Kontonummer)","field_hint_ar":"رقم الحساب البنكي النرويجي (11 رقم)","field_hint_en":"11-digit Norwegian Kontonummer","is_visible":true},
          {"code":"sepa_instant","country":"EU","name_ar":"SEPA Instant / IBAN أوروبي","name_en":"SEPA Instant / EU IBAN","field_hint_ar":"رقم IBAN الأوروبي","field_hint_en":"European IBAN number","is_visible":true},
          {"code":"revolut_eu","country":"EU","name_ar":"Revolut (@Revtag)","name_en":"Revolut (@Revtag)","field_hint_ar":"معرّف Revolut (@tag) أو IBAN","field_hint_en":"Revolut @Revtag or IBAN","is_visible":true},
          {"code":"mobilepay_nordic","country":"EU","name_ar":"MobilePay (الدنمارك / فنلندا)","name_en":"MobilePay (DK / FI)","field_hint_ar":"رقم الهاتف المسجل في MobilePay","field_hint_en":"MobilePay phone number","is_visible":true}
        ]'::jsonb) AS new_sp
        WHERE NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(sub_providers, '[]'::jsonb)) AS existing
          WHERE existing->>'code' = new_sp->>'code'
        )
      ) merged
    ),
    updated_at = now()
WHERE method_code = 'local_wallet';

-- 7. Update withdrawal_pricing_preview to use lowest enabled payout method minimum dynamically
CREATE OR REPLACE FUNCTION public.withdrawal_pricing_preview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  sid uuid;
  claims jsonb;
  cycle_id bigint;
  gems bigint;
  result jsonb;
  v_min_payout_usd numeric := 100;
  v_min_cents bigint := 10000;
BEGIN
  claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  sid := (claims->>'session_id')::uuid;
  IF actor IS NULL OR sid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
    WHERE s.id = sid AND s.user_id = actor
      AND (s.not_after IS NULL OR s.not_after > clock_timestamp())
      AND (u.banned_until IS NULL OR u.banned_until <= clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.assert_withdrawal_actor(actor);
  cycle_id := famo_withdrawal_pricing.ensure_leader_open_cycle(actor);

  IF cycle_id IS NOT NULL THEN
    BEGIN
      result := famo_withdrawal_pricing.source_quote(actor, cycle_id);
    EXCEPTION WHEN OTHERS THEN
      IF sqlerrm = 'legacy_family_funding_review_required' THEN
        RETURN jsonb_build_object('status', 'review_required', 'reason', 'legacy_funding', 'actor_id', actor, 'cycle_id', cycle_id);
      END IF;
      RAISE;
    END;
  ELSE
    SELECT w.gems INTO gems FROM public.wallets w WHERE user_id = actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;
    result := famo_withdrawal_pricing.quote(gems);
  END IF;

  SELECT COALESCE(min(pmc.min_usd), 100)
  INTO v_min_payout_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;

  v_min_cents := GREATEST(100, round(v_min_payout_usd * 100)::bigint);

  RETURN result || jsonb_build_object(
    'status', 'ready',
    'actor_id', actor,
    'cycle_id', cycle_id,
    'source', CASE WHEN cycle_id IS NULL THEN 'wallet' ELSE 'family' END,
    'min_payout_usd', v_min_payout_usd,
    'meets_minimum', (COALESCE((result->>'usd_cents')::bigint, 0) >= v_min_cents)
  );
END;
$function$;

-- 8. Update create_gem_withdrawal_request to validate each split against its method's min_usd/max_usd
CREATE OR REPLACE FUNCTION public.create_gem_withdrawal_request(p_splits jsonb, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_total_gems bigint := 0;
  v_split jsonb;
  v_split_gems integer;
  v_split_method text;
  v_split_agent_id bigint;
  v_split_note text;
  v_first_method text := NULL;
  v_is_mixed_methods boolean := false;
  v_first_agent_id bigint := NULL;
  v_is_mixed_agents boolean := false;
  v_final_payout_method text;
  v_final_agent_id bigint;
  v_compact_summary text := '';
  v_request_id bigint;
  v_cycle_month date;
  v_cycle_id bigint;
  v_quote jsonb;
  v_withdrawable bigint := 0;
  v_quote_cents bigint := 0;
  v_req_cents bigint := 0;
  v_global_min_usd numeric := 100;
  v_global_min_cents bigint := 10000;
  v_method_min_usd numeric := 100;
  v_method_max_usd numeric := 25000;
  v_split_cents bigint := 0;
  v_mem jsonb;
  v_mem_uid uuid;
  v_mem_wallet public.wallets%rowtype;
  v_mem_take bigint;
  v_is_cycle_request boolean := false;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'splits_required');
  END IF;

  SELECT COALESCE(min(pmc.min_usd), 100)
  INTO v_global_min_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;
  v_global_min_cents := GREATEST(100, round(v_global_min_usd * 100)::bigint);

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_gems := (v_split->>'gems')::int;
    v_split_method := lower(coalesce(v_split->>'payout_method', ''));
    v_split_agent_id := (v_split->>'recharge_agent_id')::bigint;
    v_split_note := coalesce(v_split->>'note', '');

    IF v_split_gems IS NULL OR v_split_gems <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_gems_amount_in_split');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.payout_methods_config pmc
      WHERE pmc.method_code = v_split_method
        AND pmc.is_visible = true
        AND pmc.is_enabled = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'payout_method_unavailable', 'method', v_split_method);
    END IF;

    v_total_gems := v_total_gems + v_split_gems;

    IF v_first_method IS NULL THEN v_first_method := v_split_method;
    ELSIF v_first_method <> v_split_method THEN v_is_mixed_methods := true; END IF;

    IF v_split_method = 'recharge_agent' THEN
      IF v_first_agent_id IS NULL AND v_split_agent_id IS NOT NULL THEN
        v_first_agent_id := v_split_agent_id;
      ELSIF v_first_agent_id IS NOT NULL AND v_split_agent_id IS NOT NULL AND v_first_agent_id <> v_split_agent_id THEN
        v_is_mixed_agents := true;
      END IF;
    END IF;

    v_compact_summary := v_compact_summary || format('[%s: %s gems] ', v_split_method, v_split_gems);
  END LOOP;

  v_cycle_id := famo_withdrawal_pricing.ensure_leader_open_cycle(v_user_id);

  IF v_cycle_id IS NOT NULL THEN
    v_is_cycle_request := true;
    SELECT cycle_month INTO v_cycle_month FROM public.agency_withdrawal_cycles WHERE id = v_cycle_id;
    v_quote := famo_withdrawal_pricing.source_quote(v_user_id, v_cycle_id);
    v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
    v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

    IF v_quote_cents < v_global_min_cents THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'below_minimum_payout',
        'min_usd', v_global_min_usd,
        'current_usd', round(v_quote_cents::numeric / 100.0, 2)
      );
    END IF;

    IF v_withdrawable <= 0 OR v_total_gems <= 0 OR v_total_gems > v_withdrawable THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_cycle_balance',
        'max_gems', v_withdrawable
      );
    END IF;

    v_req_cents := CASE
      WHEN v_total_gems = v_withdrawable THEN v_quote_cents
      ELSE floor((v_quote_cents::numeric * v_total_gems::numeric) / v_withdrawable::numeric)::bigint
    END;
  ELSE
    v_cycle_month := date_trunc('month', now())::date;
    IF NOT public.is_withdrawal_window(now()) THEN
      IF NOT EXISTS (
        SELECT 1 FROM agency_withdrawal_overrides o
        WHERE o.agency_user_id = v_user_id AND o.enabled = true AND now() BETWEEN o.starts_at AND o.ends_at
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
      END IF;
    END IF;

    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;
    v_quote := famo_withdrawal_pricing.quote(GREATEST(0, COALESCE(v_wallet.gems, 0)));
    v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
    v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

    IF v_quote_cents < v_global_min_cents THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'below_minimum_payout',
        'min_usd', v_global_min_usd,
        'current_usd', round(v_quote_cents::numeric / 100.0, 2)
      );
    END IF;

    IF v_withdrawable <= 0 OR v_total_gems <= 0 OR v_total_gems > v_withdrawable OR v_wallet.gems < v_total_gems THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
    END IF;

    v_req_cents := CASE
      WHEN v_total_gems = v_withdrawable THEN v_quote_cents
      ELSE floor((v_quote_cents::numeric * v_total_gems::numeric) / v_withdrawable::numeric)::bigint
    END;
  END IF;

  -- Validate every split against its chosen payout method's min_usd & max_usd BEFORE deducting gems
  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_gems := (v_split->>'gems')::int;
    v_split_method := lower(coalesce(v_split->>'payout_method', ''));
    SELECT COALESCE(pmc.min_usd, 100), COALESCE(pmc.max_usd, 25000)
    INTO v_method_min_usd, v_method_max_usd
    FROM public.payout_methods_config pmc
    WHERE pmc.method_code = v_split_method;

    v_split_cents := CASE
      WHEN v_split_gems = v_total_gems THEN v_req_cents
      ELSE floor((v_req_cents::numeric * v_split_gems::numeric) / GREATEST(1, v_total_gems)::numeric)::bigint
    END;

    IF v_split_cents < round(v_method_min_usd * 100)::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'split_below_method_minimum',
        'method', v_split_method,
        'min_usd', v_method_min_usd,
        'current_usd', round(v_split_cents::numeric / 100.0, 2)
      );
    END IF;

    IF v_split_cents > round(v_method_max_usd * 100)::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'split_above_method_maximum',
        'method', v_split_method,
        'max_usd', v_method_max_usd,
        'current_usd', round(v_split_cents::numeric / 100.0, 2)
      );
    END IF;
  END LOOP;

  IF NOT v_is_cycle_request THEN
    UPDATE public.wallets
    SET gems = gems - v_total_gems,
        gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
        updated_at = now()
    WHERE user_id = v_user_id;
  END IF;

  v_final_payout_method := CASE WHEN v_is_mixed_methods THEN NULL ELSE v_first_method END;
  v_final_agent_id := CASE WHEN v_final_payout_method = 'recharge_agent' AND NOT v_is_mixed_agents THEN v_first_agent_id ELSE NULL END;

  IF p_note IS NOT NULL AND p_note <> '' THEN
    v_compact_summary := 'User Note: ' || p_note || ' | Splits: ' || v_compact_summary;
  ELSE
    v_compact_summary := 'Splits: ' || v_compact_summary;
  END IF;

  INSERT INTO public.gem_withdrawal_requests (
    user_id, gems_requested, status, payout_method, recharge_agent_id,
    admin_note, created_at, cycle_month, cycle_id
  )
  VALUES (
    v_user_id, v_total_gems, 'pending', v_final_payout_method, v_final_agent_id,
    v_compact_summary, now(), v_cycle_month, v_cycle_id
  )
  RETURNING id INTO v_request_id;

  IF v_is_cycle_request THEN
    FOR v_mem IN SELECT * FROM jsonb_array_elements(COALESCE(v_quote->'delegated_members', '[]'::jsonb))
    LOOP
      v_mem_uid := (v_mem->>'user_id')::uuid;
      v_mem_take := (v_mem->>'withdrawable_gems')::bigint;
      IF v_mem_take > 0 THEN
        SELECT * INTO v_mem_wallet FROM public.wallets WHERE user_id = v_mem_uid FOR UPDATE;
        IF NOT FOUND OR COALESCE(v_mem_wallet.gems, 0) < v_mem_take THEN
          RAISE EXCEPTION 'delegated_member_insufficient_gems';
        END IF;

        UPDATE public.wallets
        SET gems = gems - v_mem_take,
            gems_on_hold = COALESCE(gems_on_hold, 0) + v_mem_take,
            updated_at = now()
        WHERE user_id = v_mem_uid;

        INSERT INTO public.family_group_withdrawal_items (
          request_id, agency_id, member_user_id, available_gems, withdrawable_gems,
          carried_gems, payout_usd, usd_cents, state
        )
        VALUES (
          v_request_id,
          (v_mem->>'agency_id')::uuid,
          v_mem_uid,
          (v_mem->>'available_gems')::bigint,
          v_mem_take,
          (v_mem->>'carried_gems')::bigint,
          (v_mem->>'payout_usd')::numeric,
          (v_mem->>'usd_cents')::bigint,
          'reserved'
        );

        INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
        VALUES (
          v_mem_uid,
          'family_group_withdrawal_hold',
          -v_mem_take,
          'Reserved in Family Group Withdrawal #' || v_request_id,
          jsonb_build_object('request_id', v_request_id, 'leader_user_id', v_user_id)
        );
      END IF;
    END LOOP;
  END IF;

  PERFORM famo_private.record_withdrawal_funding(v_request_id, CASE WHEN v_is_cycle_request THEN 'cycle' ELSE 'wallet_hold' END);

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    INSERT INTO public.gem_withdrawal_splits (
      request_id, payout_method, gems_amount, recharge_agent_id, payout_details, note, status
    )
    VALUES (
      v_request_id,
      lower(coalesce(v_split->>'payout_method', '')),
      (v_split->>'gems')::int,
      (v_split->>'recharge_agent_id')::bigint,
      coalesce(v_split->'payout_details', '{}'::jsonb),
      v_split->>'note',
      'pending'
    );
  END LOOP;

  PERFORM famo_withdrawal_pricing.freeze_request(v_request_id);

  IF v_is_cycle_request THEN
    INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request_cycle', 0,
      'Cycle group withdrawal #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'cycle_id', v_cycle_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2))
    );
    RETURN jsonb_build_object(
      'success', true,
      'request_id', v_request_id,
      'payout_usd', round(v_req_cents::numeric / 100.0, 2),
      'cycle_withdrawable_remaining', GREATEST(0, v_withdrawable - v_total_gems)
    );
  ELSE
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request', 0, -v_total_gems,
      'Withdrawal request #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2))
    );
    RETURN jsonb_build_object('success', true, 'request_id', v_request_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2));
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

-- 9. User Withdrawal Request History RPC (for WalletPage tracker)
CREATE OR REPLACE FUNCTION public.get_my_withdrawal_requests(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := GREATEST(1, LEAST(50, COALESCE(p_limit, 20)));
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      r.id,
      r.status,
      r.gems_requested,
      r.payout_usd,
      r.payout_method,
      r.created_at,
      r.processed_at,
      r.paid_at,
      r.admin_note,
      r.paid_proof_note,
      r.direct_payout_provider,
      r.direct_payout_batch_id,
      r.direct_payout_status,
      (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id,
          'payout_method', s.payout_method,
          'gems_amount', s.gems_amount,
          'status', s.status,
          'provider_label', COALESCE(s.payout_details->>'provider_label', s.payout_details->>'bank_name', s.payout_details->>'network', s.payout_method)
        ) ORDER BY s.id), '[]'::jsonb)
        FROM public.gem_withdrawal_splits s
        WHERE s.request_id = r.id
      ) AS splits
    FROM public.gem_withdrawal_requests r
    WHERE r.user_id = v_uid
    ORDER BY r.created_at DESC
    LIMIT v_limit
  ) row_obj;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_withdrawal_requests(integer) TO authenticated;

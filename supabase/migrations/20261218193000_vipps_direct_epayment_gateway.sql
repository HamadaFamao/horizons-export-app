-- ============================================================================
-- Vipps MobilePay Direct (ePayment API v1) Gateway + Disable Stripe NOW
-- Ensures Stripe, PayPal, and Vipps remain disabled until production launch
-- ============================================================================

-- 1. Public (non-secret) Vipps configuration columns
ALTER TABLE public.economy_platform_config
  ADD COLUMN IF NOT EXISTS vipps_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vipps_mode text NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS vipps_currency text NOT NULL DEFAULT 'NOK',
  ADD COLUMN IF NOT EXISTS vipps_nok_per_usd numeric(10,4) NOT NULL DEFAULT 10.80,
  ADD COLUMN IF NOT EXISTS vipps_msn text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vipps_test_msn text NOT NULL DEFAULT '';

-- 2. Private Vipps credentials storage
ALTER TABLE famo_private.payment_gateway_secrets
  ADD COLUMN IF NOT EXISTS vipps_client_id text,
  ADD COLUMN IF NOT EXISTS vipps_client_secret text,
  ADD COLUMN IF NOT EXISTS vipps_subscription_key text,
  ADD COLUMN IF NOT EXISTS vipps_webhook_secret text,
  ADD COLUMN IF NOT EXISTS vipps_test_client_id text,
  ADD COLUMN IF NOT EXISTS vipps_test_client_secret text,
  ADD COLUMN IF NOT EXISTS vipps_test_subscription_key text,
  ADD COLUMN IF NOT EXISTS vipps_test_webhook_secret text;

-- 3. Disable all 3 electronic payment gateways immediately until DNB + Vipps ready
UPDATE public.economy_platform_config
SET stripe_enabled = false,
    stripe_vipps_nok_enabled = false,
    paypal_enabled = false,
    vipps_enabled = false,
    updated_at = now()
WHERE id = 1;

-- 4. Service helper to resolve active Vipps credentials (service_role only)
CREATE OR REPLACE FUNCTION public.service_get_vipps_credentials()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_cfg public.economy_platform_config%ROWTYPE;
  v_sec famo_private.payment_gateway_secrets%ROWTYPE;
  v_mode text;
  v_msn text;
  v_cid text;
  v_csec text;
  v_sub text;
  v_wh text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT * INTO v_sec FROM famo_private.payment_gateway_secrets WHERE id = 1;

  v_mode := CASE WHEN lower(btrim(COALESCE(v_cfg.vipps_mode, 'test'))) = 'live' THEN 'live' ELSE 'test' END;
  v_msn := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_cfg.vipps_test_msn, '')) ELSE btrim(COALESCE(v_cfg.vipps_msn, '')) END;
  v_cid := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.vipps_test_client_id, '')) ELSE btrim(COALESCE(v_sec.vipps_client_id, '')) END;
  v_csec := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.vipps_test_client_secret, '')) ELSE btrim(COALESCE(v_sec.vipps_client_secret, '')) END;
  v_sub := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.vipps_test_subscription_key, '')) ELSE btrim(COALESCE(v_sec.vipps_subscription_key, '')) END;
  v_wh := CASE WHEN v_mode = 'test' THEN btrim(COALESCE(v_sec.vipps_test_webhook_secret, '')) ELSE btrim(COALESCE(v_sec.vipps_webhook_secret, '')) END;

  RETURN jsonb_build_object(
    'enabled', COALESCE(v_cfg.vipps_enabled, false),
    'mode', v_mode,
    'msn', v_msn,
    'client_id', v_cid,
    'client_secret', v_csec,
    'subscription_key', v_sub,
    'webhook_secret', v_wh,
    'currency', upper(btrim(COALESCE(NULLIF(v_cfg.vipps_currency, ''), 'NOK'))),
    'nok_per_usd', COALESCE(v_cfg.vipps_nok_per_usd, 10.80)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_get_vipps_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_get_vipps_credentials() TO service_role;

-- 5. Update admin_get_economy_gateway_settings to include Vipps fields alongside PayPal & Stripe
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
    'vipps_enabled', COALESCE(v_cfg.vipps_enabled, false),
    'vipps_mode', COALESCE(v_cfg.vipps_mode, 'test'),
    'vipps_currency', COALESCE(v_cfg.vipps_currency, 'NOK'),
    'vipps_nok_per_usd', COALESCE(v_cfg.vipps_nok_per_usd, 10.80),
    'vipps_msn', COALESCE(v_cfg.vipps_msn, ''),
    'vipps_test_msn', COALESCE(v_cfg.vipps_test_msn, ''),
    'vipps_client_id', COALESCE(v_sec.vipps_client_id, ''),
    'vipps_test_client_id', COALESCE(v_sec.vipps_test_client_id, ''),
    'has_vipps_client_secret', (length(btrim(COALESCE(v_sec.vipps_client_secret, ''))) > 0),
    'has_vipps_subscription_key', (length(btrim(COALESCE(v_sec.vipps_subscription_key, ''))) > 0),
    'has_vipps_webhook_secret', (length(btrim(COALESCE(v_sec.vipps_webhook_secret, ''))) > 0),
    'has_vipps_test_client_secret', (length(btrim(COALESCE(v_sec.vipps_test_client_secret, ''))) > 0),
    'has_vipps_test_subscription_key', (length(btrim(COALESCE(v_sec.vipps_test_subscription_key, ''))) > 0),
    'has_vipps_test_webhook_secret', (length(btrim(COALESCE(v_sec.vipps_test_webhook_secret, ''))) > 0),
    'updated_at', v_cfg.updated_at
  );
END;
$$;

-- 6. Save Vipps gateway settings without wiping saved secrets when left blank
CREATE OR REPLACE FUNCTION public.admin_save_vipps_gateway_settings(
  p_vipps_enabled boolean,
  p_vipps_mode text,
  p_vipps_currency text DEFAULT 'NOK',
  p_vipps_nok_per_usd numeric DEFAULT 10.80,
  p_vipps_msn text DEFAULT NULL,
  p_vipps_client_id text DEFAULT NULL,
  p_vipps_client_secret text DEFAULT NULL,
  p_vipps_subscription_key text DEFAULT NULL,
  p_vipps_webhook_secret text DEFAULT NULL,
  p_vipps_test_msn text DEFAULT NULL,
  p_vipps_test_client_id text DEFAULT NULL,
  p_vipps_test_client_secret text DEFAULT NULL,
  p_vipps_test_subscription_key text DEFAULT NULL,
  p_vipps_test_webhook_secret text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := lower(btrim(COALESCE(p_vipps_mode, 'test')));
  v_curr text := upper(btrim(COALESCE(NULLIF(p_vipps_currency, ''), 'NOK')));
  v_nok_rate numeric := COALESCE(p_vipps_nok_per_usd, 10.80);
  v_msn text := CASE WHEN p_vipps_msn IS NULL THEN NULL ELSE btrim(p_vipps_msn) END;
  v_test_msn text := CASE WHEN p_vipps_test_msn IS NULL THEN NULL ELSE btrim(p_vipps_test_msn) END;
  v_cid text := CASE WHEN p_vipps_client_id IS NULL THEN NULL ELSE btrim(p_vipps_client_id) END;
  v_test_cid text := CASE WHEN p_vipps_test_client_id IS NULL THEN NULL ELSE btrim(p_vipps_test_client_id) END;
  v_csec text := btrim(COALESCE(p_vipps_client_secret, ''));
  v_test_csec text := btrim(COALESCE(p_vipps_test_client_secret, ''));
  v_sub text := btrim(COALESCE(p_vipps_subscription_key, ''));
  v_test_sub text := btrim(COALESCE(p_vipps_test_subscription_key, ''));
  v_wh text := btrim(COALESCE(p_vipps_webhook_secret, ''));
  v_test_wh text := btrim(COALESCE(p_vipps_test_webhook_secret, ''));
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('live', 'test') THEN
    RAISE EXCEPTION 'vipps_mode_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_curr NOT IN ('NOK', 'DKK', 'EUR') THEN
    RAISE EXCEPTION 'vipps_currency_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_nok_rate < 1 OR v_nok_rate > 100 THEN
    RAISE EXCEPTION 'vipps_nok_rate_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.economy_platform_config
  SET vipps_enabled = COALESCE(p_vipps_enabled, false),
      vipps_mode = v_mode,
      vipps_currency = v_curr,
      vipps_nok_per_usd = v_nok_rate,
      vipps_msn = CASE WHEN v_msn IS NOT NULL THEN v_msn ELSE vipps_msn END,
      vipps_test_msn = CASE WHEN v_test_msn IS NOT NULL THEN v_test_msn ELSE vipps_test_msn END,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  UPDATE famo_private.payment_gateway_secrets
  SET vipps_client_id = CASE WHEN v_cid IS NOT NULL THEN v_cid ELSE vipps_client_id END,
      vipps_test_client_id = CASE WHEN v_test_cid IS NOT NULL THEN v_test_cid ELSE vipps_test_client_id END,
      vipps_client_secret = CASE WHEN length(v_csec) > 0 THEN v_csec ELSE vipps_client_secret END,
      vipps_test_client_secret = CASE WHEN length(v_test_csec) > 0 THEN v_test_csec ELSE vipps_test_client_secret END,
      vipps_subscription_key = CASE WHEN length(v_sub) > 0 THEN v_sub ELSE vipps_subscription_key END,
      vipps_test_subscription_key = CASE WHEN length(v_test_sub) > 0 THEN v_test_sub ELSE vipps_test_subscription_key END,
      vipps_webhook_secret = CASE WHEN length(v_wh) > 0 THEN v_wh ELSE vipps_webhook_secret END,
      vipps_test_webhook_secret = CASE WHEN length(v_test_wh) > 0 THEN v_test_wh ELSE vipps_test_webhook_secret END,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  RETURN public.admin_get_economy_gateway_settings();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_vipps_gateway_settings(boolean, text, text, numeric, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_vipps_gateway_settings(boolean, text, text, numeric, text, text, text, text, text, text, text, text, text, text) TO authenticated;

-- 7. Update service_fulfill_payment_order to label Vipps alongside PayPal & Stripe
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
  v_provider_label text := CASE
    WHEN lower(btrim(COALESCE(p_provider, ''))) = 'paypal' THEN 'PayPal'
    WHEN lower(btrim(COALESCE(p_provider, ''))) = 'vipps' THEN 'Vipps'
    ELSE 'Stripe'
  END;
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
  v_stashed_in_bag boolean := false;
  v_voucher_id uuid := NULL;
  v_vip_plan_name text := NULL;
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
      'duration_days', v_order.store_duration_days,
      'stashed_in_bag', COALESCE((v_order.metadata->>'stashed_in_bag')::boolean, false),
      'voucher_id', v_order.metadata->>'voucher_id',
      'plan_name', v_order.metadata->>'plan_name'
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
    IF COALESCE(v_order.coins_to_credit, 0) > 0 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_order.recipient_user_id, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      UPDATE public.wallets
      SET coins = coins + v_order.coins_to_credit, updated_at = now()
      WHERE user_id = v_order.recipient_user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_order.recipient_user_id,
        v_provider || '_vip_bonus_coins',
        v_order.coins_to_credit,
        0,
        v_provider_label || ' VIP Bonus Coins (' || v_order.item_key || '): +' || v_order.coins_to_credit::text || ' Coins',
        jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'provider', v_provider)
      );
    END IF;

    v_vip_res := famo_private.grant_or_stash_vip_purchase(
      v_order.recipient_user_id,
      v_order.buyer_user_id,
      v_order.vip_tier,
      v_order.vip_days,
      v_order.item_key,
      NULL,
      v_provider,
      v_provider || ':' || v_clean_cap,
      v_order.id,
      v_order.gift_message
    );

    v_stashed_in_bag := COALESCE((v_vip_res->>'stashed_in_bag')::boolean, false);
    v_voucher_id := NULLIF(v_vip_res->>'voucher_id', '')::uuid;
    v_vip_plan_name := COALESCE(NULLIF(v_vip_res->>'plan_name', ''), v_order.item_key);

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN v_provider || '_vip_gift' ELSE v_provider || '_vip_purchase' END,
      0,
      0,
      CASE
        WHEN v_is_gift AND v_stashed_in_bag THEN
          v_provider_label || ' VIP Gift (' || v_vip_plan_name || ') saved to Bag for #' || COALESCE(v_recipient_profile_id::text, '')
        WHEN v_is_gift THEN
          v_provider_label || ' Gift: ' || v_vip_plan_name || ' for #' || COALESCE(v_recipient_profile_id::text, '')
        WHEN v_stashed_in_bag THEN
          v_provider_label || ' VIP Pass (' || v_vip_plan_name || ', ' || v_order.vip_days::text || 'd) saved safely in Bag ($' || v_order.amount_usd::text || ')'
        ELSE
          v_provider_label || ' VIP Subscription: ' || v_vip_plan_name || ' ($' || v_order.amount_usd::text || ')'
      END,
      jsonb_strip_nulls(jsonb_build_object(
        'payment_order_id', v_order.id,
        'capture_id', v_clean_cap,
        'amount_usd', v_order.amount_usd,
        'provider', v_provider,
        'stashed_in_bag', v_stashed_in_bag,
        'voucher_id', v_voucher_id
      ))
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'vip',
        CASE WHEN v_stashed_in_bag THEN 'VIP Gift Saved in Your Bag' ELSE 'VIP Membership Gift Received' END,
        CASE WHEN v_stashed_in_bag THEN
          v_buyer_name || ' gifted you ' || v_vip_plan_name || ' (' || v_order.vip_days::text || ' days). Because you already have an active VIP plan, it was saved safely inside your Bag so you can activate it anytime.' || COALESCE(' Note: ' || v_order.gift_message, '')
        ELSE
          v_buyer_name || ' gifted you ' || v_vip_plan_name || ' (' || v_order.vip_days::text || ' days).' || COALESCE(' Note: ' || v_order.gift_message, '')
        END
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'vip',
        CASE WHEN v_stashed_in_bag THEN 'VIP Pass Saved Safely in Your Bag' ELSE 'VIP Membership Activated' END,
        CASE WHEN v_stashed_in_bag THEN
          'Your ' || v_vip_plan_name || ' (' || v_order.vip_days::text || ' days) pass via ' || v_provider_label || ' was saved safely inside your Bag because you already have an active VIP subscription. Open your Bag anytime to activate it.'
        ELSE
          'Your ' || v_vip_plan_name || ' membership is now active for ' || v_order.vip_days::text || ' days via ' || v_provider_label || '.'
        END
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
          'store_duration_days', v_store_days,
          'stashed_in_bag', CASE WHEN v_order.order_kind = 'vip_plan' THEN v_stashed_in_bag ELSE NULL END,
          'voucher_id', v_voucher_id,
          'plan_name', v_vip_plan_name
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
    'duration_days', v_store_days,
    'stashed_in_bag', v_stashed_in_bag,
    'voucher_id', v_voucher_id,
    'plan_name', v_vip_plan_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_fulfill_payment_order(uuid, text, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_fulfill_payment_order(uuid, text, text, text, numeric, text, jsonb) TO service_role;

-- 8. Update Admin Detailed User Financial Audit RPC to include vipps_usd breakdown
CREATE OR REPLACE FUNCTION public.admin_get_user_financial_audit(
  p_target_user_id uuid,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(250, greatest(10, COALESCE(p_limit, 100)));
  v_profile jsonb;
  v_wallet jsonb;
  v_summary jsonb;
  v_categories jsonb;
  v_orders jsonb;
  v_events jsonb;
  v_withdrawals jsonb;
  v_vouchers jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_user_required' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'profile_id', p.profile_id,
    'name', p.name,
    'avatar_url', p.avatar_url,
    'email', u.email::text,
    'is_vip', COALESCE(p.is_vip, false),
    'vip_number', p.vip_number,
    'vip_until', p.vip_until,
    'created_at', p.created_at
  )
  INTO v_profile
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_target_user_id;

  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'coins', COALESCE(w.coins, 0),
        'gems', COALESCE(w.gems, 0),
        'gems_on_hold', COALESCE(w.gems_on_hold, 0),
        'level', COALESCE(w.level, 1),
        'xp', COALESCE(w.xp, 0),
        'is_vip', COALESCE(w.is_vip, false),
        'updated_at', w.updated_at
      )
      FROM public.wallets w
      WHERE w.user_id = p_target_user_id
    ),
    jsonb_build_object(
      'coins', 0,
      'gems', 0,
      'gems_on_hold', 0,
      'level', 1,
      'xp', 0,
      'is_vip', false,
      'updated_at', NULL
    )
  ) INTO v_wallet;

  WITH order_stats AS (
    SELECT
      COALESCE(SUM(amount_usd) FILTER (WHERE status = 'completed' AND buyer_user_id = p_target_user_id), 0) AS total_electronic_usd,
      COALESCE(SUM(amount_usd) FILTER (WHERE status = 'completed' AND buyer_user_id = p_target_user_id AND lower(COALESCE(provider, '')) = 'stripe'), 0) AS stripe_usd,
      COALESCE(SUM(amount_usd) FILTER (WHERE status = 'completed' AND buyer_user_id = p_target_user_id AND lower(COALESCE(provider, '')) = 'paypal'), 0) AS paypal_usd,
      COALESCE(SUM(amount_usd) FILTER (WHERE status = 'completed' AND buyer_user_id = p_target_user_id AND lower(COALESCE(provider, '')) = 'vipps'), 0) AS vipps_usd,
      COUNT(*) FILTER (WHERE status = 'completed' AND buyer_user_id = p_target_user_id) AS completed_orders_count,
      COUNT(*) FILTER (WHERE status = 'failed' AND buyer_user_id = p_target_user_id) AS failed_orders_count
    FROM public.payment_orders
    WHERE buyer_user_id = p_target_user_id OR recipient_user_id = p_target_user_id
  ),
  event_stats AS (
    SELECT
      COALESCE(SUM(coins_delta) FILTER (WHERE coins_delta > 0), 0) AS total_coins_in,
      COALESCE(SUM(ABS(coins_delta)) FILTER (WHERE coins_delta < 0), 0) AS total_coins_out,
      COALESCE(SUM(gems_delta) FILTER (WHERE gems_delta > 0), 0) AS total_gems_in,
      COALESCE(SUM(ABS(gems_delta)) FILTER (WHERE gems_delta < 0), 0) AS total_gems_out
    FROM public.wallet_events
    WHERE user_id = p_target_user_id
  ),
  wd_stats AS (
    SELECT
      COALESCE(SUM(payout_usd) FILTER (WHERE status IN ('approved', 'paid', 'completed')), 0) AS total_withdrawn_usd,
      COALESCE(SUM(payout_usd) FILTER (WHERE status IN ('pending', 'processing')), 0) AS pending_withdrawals_usd
    FROM public.gem_withdrawal_requests
    WHERE user_id = p_target_user_id
  ),
  voucher_stats AS (
    SELECT COUNT(*) FILTER (WHERE status = 'available') AS available_vip_vouchers
    FROM public.user_vip_vouchers
    WHERE user_id = p_target_user_id
  )
  SELECT jsonb_build_object(
    'total_electronic_usd', os.total_electronic_usd,
    'stripe_usd', os.stripe_usd,
    'paypal_usd', os.paypal_usd,
    'vipps_usd', os.vipps_usd,
    'completed_orders_count', os.completed_orders_count,
    'failed_orders_count', os.failed_orders_count,
    'total_coins_in', es.total_coins_in,
    'total_coins_out', es.total_coins_out,
    'total_gems_in', es.total_gems_in,
    'total_gems_out', es.total_gems_out,
    'total_withdrawn_usd', ws.total_withdrawn_usd,
    'pending_withdrawals_usd', ws.pending_withdrawals_usd,
    'available_vip_vouchers', vs.available_vip_vouchers
  )
  INTO v_summary
  FROM order_stats os, event_stats es, wd_stats ws, voucher_stats vs;

  SELECT COALESCE(jsonb_agg(cat_row), '[]'::jsonb)
  INTO v_categories
  FROM (
    SELECT
      COALESCE(NULLIF(event_type, ''), 'other') AS event_type,
      COUNT(*)::bigint AS tx_count,
      COALESCE(SUM(coins_delta) FILTER (WHERE coins_delta > 0), 0)::bigint AS coins_in,
      COALESCE(SUM(ABS(coins_delta)) FILTER (WHERE coins_delta < 0), 0)::bigint AS coins_out,
      COALESCE(SUM(gems_delta) FILTER (WHERE gems_delta > 0), 0)::bigint AS gems_in,
      COALESCE(SUM(ABS(gems_delta)) FILTER (WHERE gems_delta < 0), 0)::bigint AS gems_out
    FROM public.wallet_events
    WHERE user_id = p_target_user_id
    GROUP BY COALESCE(NULLIF(event_type, ''), 'other')
    ORDER BY (COALESCE(SUM(ABS(coins_delta)), 0) + COALESCE(SUM(ABS(gems_delta)), 0)) DESC, COUNT(*) DESC
    LIMIT 24
  ) cat_row;

  SELECT COALESCE(jsonb_agg(ord_row), '[]'::jsonb)
  INTO v_orders
  FROM (
    SELECT
      o.id,
      o.buyer_user_id,
      bp.profile_id AS buyer_profile_id,
      bp.name AS buyer_name,
      o.recipient_user_id,
      rp.profile_id AS recipient_profile_id,
      rp.name AS recipient_name,
      o.order_kind,
      o.item_key,
      o.amount_usd,
      o.currency,
      o.coins_to_credit,
      o.vip_tier,
      o.provider,
      o.provider_order_id,
      o.provider_capture_id,
      o.status,
      COALESCE((o.metadata->>'stashed_in_bag')::boolean, false) AS stashed_in_bag,
      o.completed_at,
      o.created_at
    FROM public.payment_orders o
    LEFT JOIN public.profiles bp ON bp.id = o.buyer_user_id
    LEFT JOIN public.profiles rp ON rp.id = o.recipient_user_id
    WHERE o.buyer_user_id = p_target_user_id OR o.recipient_user_id = p_target_user_id
    ORDER BY o.created_at DESC
    LIMIT 50
  ) ord_row;

  SELECT COALESCE(jsonb_agg(ev_row), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT
      id,
      event_type,
      coins_delta,
      gems_delta,
      description,
      meta,
      created_at
    FROM public.wallet_events
    WHERE user_id = p_target_user_id
    ORDER BY created_at DESC
    LIMIT v_lim
  ) ev_row;

  SELECT COALESCE(jsonb_agg(wd_row), '[]'::jsonb)
  INTO v_withdrawals
  FROM (
    SELECT
      id,
      gems_requested,
      payout_usd,
      payout_coins,
      payout_method,
      status,
      user_note,
      admin_note,
      created_at,
      processed_at,
      paid_at
    FROM public.gem_withdrawal_requests
    WHERE user_id = p_target_user_id
    ORDER BY created_at DESC
    LIMIT 30
  ) wd_row;

  SELECT COALESCE(jsonb_agg(v_row), '[]'::jsonb)
  INTO v_vouchers
  FROM (
    SELECT
      v.id,
      v.plan_key,
      v.plan_name,
      v.tier_number,
      v.duration_days,
      v.status,
      v.source,
      v.source_ref,
      v.activated_at,
      v.created_at
    FROM public.user_vip_vouchers v
    WHERE v.user_id = p_target_user_id
    ORDER BY (v.status = 'available') DESC, v.created_at DESC
    LIMIT 40
  ) v_row;

  RETURN jsonb_build_object(
    'profile', v_profile,
    'wallet', v_wallet,
    'summary', v_summary,
    'spending_by_category', v_categories,
    'payment_orders', v_orders,
    'wallet_events', v_events,
    'withdrawals', v_withdrawals,
    'vip_vouchers', v_vouchers
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_user_financial_audit(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_financial_audit(uuid, integer) TO authenticated;

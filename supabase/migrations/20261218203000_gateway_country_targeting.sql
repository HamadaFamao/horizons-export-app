-- ============================================================================
-- Per-Gateway Country Targeting (Vipps Norway-only default, expandable to all)
-- Keeps Stripe, PayPal, and Vipps disabled until launch
-- ============================================================================

ALTER TABLE public.economy_platform_config
  ADD COLUMN IF NOT EXISTS vipps_allowed_countries text[] NOT NULL DEFAULT ARRAY['NO']::text[],
  ADD COLUMN IF NOT EXISTS paypal_allowed_countries text[] NOT NULL DEFAULT ARRAY['ALL']::text[],
  ADD COLUMN IF NOT EXISTS stripe_allowed_countries text[] NOT NULL DEFAULT ARRAY['ALL']::text[],
  ADD COLUMN IF NOT EXISTS gateway_country_match_mode text NOT NULL DEFAULT 'ip_or_profile';

UPDATE public.economy_platform_config
SET vipps_allowed_countries = CASE
      WHEN vipps_allowed_countries IS NULL OR cardinality(vipps_allowed_countries) = 0
        THEN ARRAY['NO']::text[]
      ELSE vipps_allowed_countries
    END,
    paypal_allowed_countries = CASE
      WHEN paypal_allowed_countries IS NULL OR cardinality(paypal_allowed_countries) = 0
        THEN ARRAY['ALL']::text[]
      ELSE paypal_allowed_countries
    END,
    stripe_allowed_countries = CASE
      WHEN stripe_allowed_countries IS NULL OR cardinality(stripe_allowed_countries) = 0
        THEN ARRAY['ALL']::text[]
      ELSE stripe_allowed_countries
    END,
    gateway_country_match_mode = CASE
      WHEN lower(btrim(COALESCE(gateway_country_match_mode, ''))) IN ('ip_or_profile', 'ip_only')
        THEN lower(btrim(gateway_country_match_mode))
      ELSE 'ip_or_profile'
    END
WHERE id = 1;

-- Include allowed_countries & country_match_mode in service_get_vipps_credentials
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
    'nok_per_usd', COALESCE(v_cfg.vipps_nok_per_usd, 10.80),
    'allowed_countries', COALESCE(v_cfg.vipps_allowed_countries, ARRAY['NO']::text[]),
    'country_match_mode', COALESCE(NULLIF(btrim(v_cfg.gateway_country_match_mode), ''), 'ip_or_profile')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_get_vipps_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_get_vipps_credentials() TO service_role;

-- Update admin_get_economy_gateway_settings to include country targeting fields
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
    'vipps_allowed_countries', COALESCE(v_cfg.vipps_allowed_countries, ARRAY['NO']::text[]),
    'paypal_allowed_countries', COALESCE(v_cfg.paypal_allowed_countries, ARRAY['ALL']::text[]),
    'stripe_allowed_countries', COALESCE(v_cfg.stripe_allowed_countries, ARRAY['ALL']::text[]),
    'gateway_country_match_mode', COALESCE(NULLIF(btrim(v_cfg.gateway_country_match_mode), ''), 'ip_or_profile'),
    'updated_at', v_cfg.updated_at
  );
END;
$$;

-- Admin RPC to save country targeting rules cleanly
CREATE OR REPLACE FUNCTION public.admin_save_gateway_country_rules(
  p_vipps_allowed_countries text[],
  p_paypal_allowed_countries text[],
  p_stripe_allowed_countries text[],
  p_country_match_mode text DEFAULT 'ip_or_profile'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match_mode text := lower(btrim(COALESCE(NULLIF(p_country_match_mode, ''), 'ip_or_profile')));
  v_vipps text[];
  v_paypal text[];
  v_stripe text[];
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_match_mode NOT IN ('ip_or_profile', 'ip_only') THEN
    RAISE EXCEPTION 'country_match_mode_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    NULLIF(
      array_agg(DISTINCT code ORDER BY code),
      ARRAY[]::text[]
    ),
    ARRAY['NO']::text[]
  )
  INTO v_vipps
  FROM (
    SELECT upper(btrim(elem)) AS code
    FROM unnest(COALESCE(p_vipps_allowed_countries, ARRAY[]::text[])) AS elem
    WHERE upper(btrim(elem)) ~ '^(ALL|[A-Z]{2})$'
  ) t;

  SELECT COALESCE(
    NULLIF(
      array_agg(DISTINCT code ORDER BY code),
      ARRAY[]::text[]
    ),
    ARRAY['ALL']::text[]
  )
  INTO v_paypal
  FROM (
    SELECT upper(btrim(elem)) AS code
    FROM unnest(COALESCE(p_paypal_allowed_countries, ARRAY[]::text[])) AS elem
    WHERE upper(btrim(elem)) ~ '^(ALL|[A-Z]{2})$'
  ) t;

  SELECT COALESCE(
    NULLIF(
      array_agg(DISTINCT code ORDER BY code),
      ARRAY[]::text[]
    ),
    ARRAY['ALL']::text[]
  )
  INTO v_stripe
  FROM (
    SELECT upper(btrim(elem)) AS code
    FROM unnest(COALESCE(p_stripe_allowed_countries, ARRAY[]::text[])) AS elem
    WHERE upper(btrim(elem)) ~ '^(ALL|[A-Z]{2})$'
  ) t;

  UPDATE public.economy_platform_config
  SET vipps_allowed_countries = v_vipps,
      paypal_allowed_countries = v_paypal,
      stripe_allowed_countries = v_stripe,
      gateway_country_match_mode = v_match_mode,
      updated_at = now(),
      updated_by = v_uid
  WHERE id = 1;

  RETURN public.admin_get_economy_gateway_settings();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_gateway_country_rules(text[], text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_gateway_country_rules(text[], text[], text[], text) TO authenticated;

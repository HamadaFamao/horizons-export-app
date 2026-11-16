-- Phase 7 Round 3: Preserve Dual Live + Sandbox PayPal Credentials Independently

BEGIN;

ALTER TABLE public.economy_platform_config
  ADD COLUMN IF NOT EXISTS paypal_sandbox_client_id text NOT NULL DEFAULT '';

ALTER TABLE famo_private.payment_gateway_secrets
  ADD COLUMN IF NOT EXISTS paypal_sandbox_client_secret text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.service_get_paypal_credentials()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_cfg public.economy_platform_config%ROWTYPE;
  v_sec famo_private.payment_gateway_secrets%ROWTYPE;
  v_mode text;
  v_cid text;
  v_csec text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT * INTO v_sec FROM famo_private.payment_gateway_secrets WHERE id = 1;

  v_mode := CASE WHEN lower(COALESCE(v_cfg.paypal_mode, 'live')) = 'sandbox' THEN 'sandbox' ELSE 'live' END;
  IF v_mode = 'sandbox' THEN
    v_cid := btrim(COALESCE(v_cfg.paypal_sandbox_client_id, ''));
    v_csec := btrim(COALESCE(v_sec.paypal_sandbox_client_secret, ''));
  ELSE
    v_cid := btrim(COALESCE(v_cfg.paypal_client_id, ''));
    v_csec := btrim(COALESCE(v_sec.paypal_client_secret, ''));
  END IF;

  RETURN jsonb_build_object(
    'enabled', COALESCE(v_cfg.paypal_enabled, false),
    'mode', v_mode,
    'client_id', v_cid,
    'client_secret', v_csec,
    'currency', upper(COALESCE(NULLIF(btrim(v_cfg.paypal_currency), ''), 'USD'))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_get_paypal_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_get_paypal_credentials() TO service_role;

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
  v_has_live_secret boolean := false;
  v_has_sb_secret boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT
    length(btrim(COALESCE(s.paypal_client_secret, ''))) > 0,
    length(btrim(COALESCE(s.paypal_sandbox_client_secret, ''))) > 0
  INTO v_has_live_secret, v_has_sb_secret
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
    'paypal_sandbox_client_id', v_cfg.paypal_sandbox_client_id,
    'paypal_currency', v_cfg.paypal_currency,
    'has_paypal_secret', COALESCE(v_has_live_secret, false),
    'has_paypal_sandbox_secret', COALESCE(v_has_sb_secret, false),
    'updated_at', v_cfg.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_economy_gateway_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_economy_gateway_settings() TO authenticated;

DROP FUNCTION IF EXISTS public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text, boolean, boolean);
CREATE OR REPLACE FUNCTION public.admin_save_economy_gateway_settings(
  p_gems_to_coins_per_1000 integer,
  p_min_gems_conversion integer,
  p_coin_gift_fee_percent integer,
  p_paypal_enabled boolean,
  p_paypal_mode text,
  p_paypal_client_id text,
  p_paypal_client_secret text DEFAULT NULL,
  p_allow_coin_vip_purchase boolean DEFAULT true,
  p_allow_coin_store_purchase boolean DEFAULT true,
  p_paypal_sandbox_client_id text DEFAULT NULL,
  p_paypal_sandbox_client_secret text DEFAULT NULL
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
  v_clean_sb_cid text := CASE WHEN p_paypal_sandbox_client_id IS NULL THEN NULL ELSE btrim(p_paypal_sandbox_client_id) END;
  v_clean_sb_sec text := btrim(COALESCE(p_paypal_sandbox_client_secret, ''));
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
      paypal_client_id = CASE WHEN v_clean_mode = 'live' OR length(v_clean_cid) > 0 THEN v_clean_cid ELSE paypal_client_id END,
      paypal_sandbox_client_id = CASE WHEN v_clean_sb_cid IS NOT NULL THEN v_clean_sb_cid ELSE paypal_sandbox_client_id END,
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

  IF length(v_clean_sb_sec) > 0 THEN
    UPDATE famo_private.payment_gateway_secrets
    SET paypal_sandbox_client_secret = v_clean_sb_sec,
        updated_at = now(),
        updated_by = v_uid
    WHERE id = 1;
  END IF;

  RETURN public.admin_get_economy_gateway_settings();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text, boolean, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text, boolean, boolean, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

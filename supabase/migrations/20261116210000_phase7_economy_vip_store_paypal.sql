-- Phase 7: Unified Economy Calibration, Retail & Wholesale Coin Packs,
-- Gems-to-Coins 60% Anti-Arbitrage Converter, VIP Purchase & Gifting,
-- Store Cosmetics & Vehicle Purchase/Gifting/VIP Unlocks, and PayPal Server Verification.

BEGIN;

-- ============================================================================
-- 1. ECONOMY CONFIG & PRIVATE PAYPAL GATEWAY SECRETS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.economy_platform_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  coins_per_usd integer NOT NULL DEFAULT 1000 CHECK (coins_per_usd > 0),
  gems_to_coins_per_1000 integer NOT NULL DEFAULT 600 CHECK (gems_to_coins_per_1000 BETWEEN 100 AND 750),
  min_gems_conversion integer NOT NULL DEFAULT 1000 CHECK (min_gems_conversion >= 100),
  coin_gift_fee_percent integer NOT NULL DEFAULT 5 CHECK (coin_gift_fee_percent BETWEEN 0 AND 20),
  paypal_enabled boolean NOT NULL DEFAULT false,
  paypal_mode text NOT NULL DEFAULT 'live' CHECK (paypal_mode IN ('sandbox', 'live')),
  paypal_client_id text NOT NULL DEFAULT '',
  paypal_currency text NOT NULL DEFAULT 'USD',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

INSERT INTO public.economy_platform_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.economy_platform_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "economy_platform_config_public_read" ON public.economy_platform_config;
CREATE POLICY "economy_platform_config_public_read"
  ON public.economy_platform_config FOR SELECT
  USING (true);

REVOKE ALL ON public.economy_platform_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.economy_platform_config TO anon, authenticated;

CREATE TABLE IF NOT EXISTS famo_private.payment_gateway_secrets (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  paypal_client_secret text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

INSERT INTO famo_private.payment_gateway_secrets (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

REVOKE ALL ON famo_private.payment_gateway_secrets FROM PUBLIC, anon, authenticated;

-- Helper: check admin or economy/plans manager
CREATE OR REPLACE FUNCTION famo_private.can_manage_economy(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(public.is_admin(p_uid), false)
      OR COALESCE(public.has_staff_permission(p_uid, 'can_manage_plans'), false)
      OR COALESCE(public.has_staff_permission(p_uid, 'can_manage_coins'), false);
$$;

-- Service-role-only reader for PayPal Edge Function
CREATE OR REPLACE FUNCTION public.service_get_paypal_credentials()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_cfg public.economy_platform_config%ROWTYPE;
  v_sec famo_private.payment_gateway_secrets%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  SELECT * INTO v_sec FROM famo_private.payment_gateway_secrets WHERE id = 1;

  RETURN jsonb_build_object(
    'enabled', COALESCE(v_cfg.paypal_enabled, false),
    'mode', COALESCE(v_cfg.paypal_mode, 'live'),
    'client_id', btrim(COALESCE(v_cfg.paypal_client_id, '')),
    'client_secret', btrim(COALESCE(v_sec.paypal_client_secret, '')),
    'currency', upper(COALESCE(NULLIF(btrim(v_cfg.paypal_currency), ''), 'USD'))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.service_get_paypal_credentials() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_get_paypal_credentials() TO service_role;

-- Admin getter (never returns secret string, only boolean indicator)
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

-- Admin saver
CREATE OR REPLACE FUNCTION public.admin_save_economy_gateway_settings(
  p_gems_to_coins_per_1000 integer,
  p_min_gems_conversion integer,
  p_coin_gift_fee_percent integer,
  p_paypal_enabled boolean,
  p_paypal_mode text,
  p_paypal_client_id text,
  p_paypal_client_secret text DEFAULT NULL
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

REVOKE ALL ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_economy_gateway_settings(integer, integer, integer, boolean, text, text, text) TO authenticated;

-- ============================================================================
-- 2. RETAIL COIN PACKAGES & CALIBRATED WHOLESALE RECHARGE PACKAGES (1,000 COINS = $1)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.coin_packages (
  id serial PRIMARY KEY,
  pack_key text NOT NULL UNIQUE,
  name_en text NOT NULL,
  price_usd numeric(10,2) NOT NULL CHECK (price_usd > 0),
  base_coins integer NOT NULL CHECK (base_coins > 0),
  bonus_coins integer NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  badge_text text,
  is_popular boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.coin_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "coin_packages_public_read" ON public.coin_packages;
CREATE POLICY "coin_packages_public_read"
  ON public.coin_packages FOR SELECT
  USING (true);

REVOKE ALL ON public.coin_packages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.coin_packages TO anon, authenticated;

INSERT INTO public.coin_packages (pack_key, name_en, price_usd, base_coins, bonus_coins, badge_text, is_popular, is_active, sort_order)
VALUES
  ('pack_1',   'Starter Pack',    1.00,   1000,   0,     NULL,         false, true, 1),
  ('pack_5',   'Spark Pack',      5.00,   5000,   250,   '+5% Bonus',  false, true, 2),
  ('pack_10',  'Popular Pack',    10.00,  10000,  800,   '+8% Popular',true,  true, 3),
  ('pack_25',  'Creator Pack',    25.00,  25000,  2500,  '+10% Bonus', false, true, 4),
  ('pack_50',  'Royal Pack',      50.00,  50000,  6000,  '+12% Bonus', false, true, 5),
  ('pack_100', 'Sovereign Chest', 100.00, 100000, 15000, 'Best Value', false, true, 6)
ON CONFLICT (pack_key) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  price_usd = EXCLUDED.price_usd,
  base_coins = EXCLUDED.base_coins,
  bonus_coins = EXCLUDED.bonus_coins,
  badge_text = EXCLUDED.badge_text,
  is_popular = EXCLUDED.is_popular,
  sort_order = EXCLUDED.sort_order;

CREATE OR REPLACE FUNCTION public.admin_upsert_coin_package(
  p_pack_key text,
  p_name_en text,
  p_price_usd numeric,
  p_base_coins integer,
  p_bonus_coins integer DEFAULT 0,
  p_badge_text text DEFAULT NULL,
  p_is_popular boolean DEFAULT false,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 10
)
RETURNS public.coin_packages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.coin_packages;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(btrim(p_pack_key), '') IS NULL OR p_price_usd <= 0 OR p_base_coins <= 0 OR p_bonus_coins < 0 THEN
    RAISE EXCEPTION 'invalid_coin_package_payload' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.coin_packages (
    pack_key, name_en, price_usd, base_coins, bonus_coins, badge_text, is_popular, is_active, sort_order, updated_at
  )
  VALUES (
    btrim(p_pack_key), btrim(p_name_en), round(p_price_usd, 2), p_base_coins, p_bonus_coins,
    NULLIF(btrim(p_badge_text), ''), COALESCE(p_is_popular, false), COALESCE(p_is_active, true), COALESCE(p_sort_order, 10), now()
  )
  ON CONFLICT (pack_key) DO UPDATE SET
    name_en = EXCLUDED.name_en,
    price_usd = EXCLUDED.price_usd,
    base_coins = EXCLUDED.base_coins,
    bonus_coins = EXCLUDED.bonus_coins,
    badge_text = EXCLUDED.badge_text,
    is_popular = EXCLUDED.is_popular,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_coin_package(text, text, numeric, integer, integer, text, boolean, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_coin_package(text, text, numeric, integer, integer, text, boolean, boolean, integer) TO authenticated;

-- Calibrate wholesale recharge_packages to 1,000 base Coins = $1 USD + bulk bonuses
UPDATE public.recharge_packages SET base_coins = 100000,  bonus_percentage = 5  WHERE id = 1;
UPDATE public.recharge_packages SET base_coins = 250000,  bonus_percentage = 6  WHERE id = 2;
UPDATE public.recharge_packages SET base_coins = 500000,  bonus_percentage = 8  WHERE id = 3;
UPDATE public.recharge_packages SET base_coins = 1000000, bonus_percentage = 10 WHERE id = 4;
UPDATE public.recharge_packages SET base_coins = 2500000, bonus_percentage = 10 WHERE id = 5;
UPDATE public.recharge_packages SET base_coins = 5000000, bonus_percentage = 15 WHERE id = 6;

INSERT INTO public.recharge_packages (name, price_usd, base_coins, bonus_percentage, is_active)
SELECT 'Royal Agency', 10000.00, 10000000, 20, true
WHERE NOT EXISTS (SELECT 1 FROM public.recharge_packages WHERE price_usd = 10000.00);

INSERT INTO public.recharge_packages (name, price_usd, base_coins, bonus_percentage, is_active)
SELECT 'Global Partner', 20000.00, 20000000, 25, true
WHERE NOT EXISTS (SELECT 1 FROM public.recharge_packages WHERE price_usd = 20000.00);

-- ============================================================================
-- 3. VIP PLANS CATALOG
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.vip_plan_catalog (
  plan_key text PRIMARY KEY,
  tier_number integer NOT NULL CHECK (tier_number BETWEEN 1 AND 5),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('weekly', 'monthly', 'yearly')),
  name_en text NOT NULL,
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price_usd numeric(10,2) NOT NULL CHECK (price_usd > 0),
  price_coins integer NOT NULL CHECK (price_coins > 0),
  ai_monthly_quota integer NOT NULL DEFAULT 0,
  is_popular boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vip_plan_catalog ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "vip_plan_catalog_public_read" ON public.vip_plan_catalog;
CREATE POLICY "vip_plan_catalog_public_read"
  ON public.vip_plan_catalog FOR SELECT
  USING (true);

REVOKE ALL ON public.vip_plan_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vip_plan_catalog TO anon, authenticated;

INSERT INTO public.vip_plan_catalog (plan_key, tier_number, billing_cycle, name_en, duration_days, price_usd, price_coins, ai_monthly_quota, is_popular, is_active, sort_order)
VALUES
  ('spark-week',               1, 'weekly',  'Spark Week',               7,   2.99,   3000,   2,  false, true, 1),
  ('vip-silver-monthly',       2, 'monthly', 'VIP Silver Monthly',       30,  4.99,   5000,   4,  false, true, 2),
  ('vip-silver-yearly',        2, 'yearly',  'VIP Silver Yearly',        365, 44.99,  45000,  4,  false, true, 3),
  ('vip-gold-monthly',         3, 'monthly', 'VIP Gold Monthly',         30,  9.99,   10000,  10, true,  true, 4),
  ('vip-gold-yearly',          3, 'yearly',  'VIP Gold Yearly',          365, 89.99,  90000,  10, true,  true, 5),
  ('vip-platinum-monthly',     4, 'monthly', 'VIP Platinum Monthly',     30,  19.99,  20000,  25, false, true, 6),
  ('vip-platinum-yearly',      4, 'yearly',  'VIP Platinum Yearly',      365, 179.99, 180000, 25, false, true, 7),
  ('vip-diamond-elite-monthly',5, 'monthly', 'VIP Diamond Elite Monthly',30,  39.99,  40000,  -1, false, true, 8),
  ('vip-diamond-elite-yearly', 5, 'yearly',  'VIP Diamond Elite Yearly', 365, 359.99, 360000, -1, false, true, 9)
ON CONFLICT (plan_key) DO UPDATE SET
  tier_number = EXCLUDED.tier_number,
  billing_cycle = EXCLUDED.billing_cycle,
  name_en = EXCLUDED.name_en,
  duration_days = EXCLUDED.duration_days,
  price_usd = EXCLUDED.price_usd,
  price_coins = EXCLUDED.price_coins,
  ai_monthly_quota = EXCLUDED.ai_monthly_quota,
  is_popular = EXCLUDED.is_popular,
  sort_order = EXCLUDED.sort_order;

CREATE OR REPLACE FUNCTION public.admin_update_vip_plan(
  p_plan_key text,
  p_price_usd numeric,
  p_price_coins integer,
  p_is_active boolean DEFAULT true
)
RETURNS public.vip_plan_catalog
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.vip_plan_catalog;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_price_usd <= 0 OR p_price_coins <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_plan_prices' USING ERRCODE = '22023';
  END IF;

  UPDATE public.vip_plan_catalog
  SET price_usd = round(p_price_usd, 2),
      price_coins = p_price_coins,
      is_active = COALESCE(p_is_active, true),
      updated_at = now()
  WHERE plan_key = p_plan_key
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vip_plan_not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_vip_plan(text, numeric, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_vip_plan(text, numeric, integer, boolean) TO authenticated;

-- ============================================================================
-- 4. COSMETIC VEHICLE SLOT SUPPORT + UNIFIED STORE CATALOG + VIP GIFTS
-- ============================================================================
ALTER TABLE famo_private.cosmetic_slots
  DROP CONSTRAINT IF EXISTS cosmetic_slots_slot_check;

ALTER TABLE famo_private.cosmetic_slots
  ADD CONSTRAINT cosmetic_slots_slot_check
  CHECK (slot = ANY (ARRAY['frame'::text, 'badge'::text, 'chat_bubble'::text, 'vehicle'::text]));

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
SELECT vi.id, vir.revision, 'vehicle'
FROM famo_private.virtual_items vi
JOIN famo_private.virtual_item_revisions vir ON vir.item_id = vi.id
WHERE vi.family = 'vehicle'
ON CONFLICT (item_id, revision) DO UPDATE SET slot = 'vehicle';

CREATE OR REPLACE FUNCTION public.cosmetic_inventory_read()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare actor uuid; result jsonb; stamp timestamptz;
begin
  actor = famo_competitions.require_viewer();
  stamp = clock_timestamp();
  perform set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);
  select jsonb_build_object(
    'user_id', actor,
    'revision', coalesce(l.revision, 0)::text,
    'server_time', stamp,
    'purchase_enabled', true,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'award_id', g.id,
          'item_id', g.item_id,
          'revision', g.revision,
          'slot', s.slot,
          'mode', g.mode,
          'name', r.display_name,
          'image_url', (
            select x->>'uri'
            from jsonb_array_elements(r.asset_manifest->'assets') x
            where x->>'role' = 'thumbnail'
            limit 1
          ),
          'granted_at', g.granted_at,
          'expires_at', g.expires_at,
          'available', g.revoked_at is null and i.status = 'active' and (g.expires_at is null or g.expires_at > stamp),
          'equipped', l.slots->>s.slot = g.id::text and g.revoked_at is null and i.status = 'active' and (g.expires_at is null or g.expires_at > stamp)
        )
        order by g.granted_at, g.id
      )
      from famo_private.cosmetic_awards g
      join famo_private.cosmetic_slots s using (item_id, revision)
      join famo_private.virtual_items i on i.id = g.item_id
      join famo_private.virtual_item_revisions r using (item_id, revision)
      where g.user_id = actor
    ), '[]')
  )
  into result
  from (select 1) seed
  left join famo_private.cosmetic_loadouts l on l.user_id = actor;
  return result;
end
$function$;

CREATE OR REPLACE FUNCTION public.cosmetic_inventory_equip(
  p_slot text,
  p_award uuid,
  p_expected_revision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '3s'
AS $function$
declare actor uuid; l famo_private.cosmetic_loadouts;
begin
  actor = famo_competitions.require_viewer();
  if p_slot is null
     or p_slot not in ('frame', 'badge', 'chat_bubble', 'vehicle')
     or p_expected_revision is null
     or p_expected_revision !~ '^[0-9]{1,18}$'
  then
    raise exception 'cosmetic_request_invalid' using errcode = '22023';
  end if;

  insert into famo_private.cosmetic_loadouts(user_id) values (actor) on conflict do nothing;
  select * into l from famo_private.cosmetic_loadouts where user_id = actor for update;

  if p_award is not null then
    perform 1
    from famo_private.cosmetic_awards g
    join famo_private.cosmetic_slots s using (item_id, revision)
    join famo_private.virtual_items i on i.id = g.item_id
    where g.id = p_award
      and g.user_id = actor
      and s.slot = p_slot
      and g.revoked_at is null
      and i.status = 'active'
      and (g.expires_at is null or g.expires_at > clock_timestamp())
    for share of g, i;

    if not found then
      raise exception 'cosmetic_not_owned_or_unavailable' using errcode = '42501';
    end if;
  end if;

  if (l.slots->>p_slot) is not distinct from p_award::text then
    return public.cosmetic_inventory_read();
  end if;

  if l.revision <> p_expected_revision::bigint then
    raise exception 'cosmetic_loadout_conflict' using errcode = 'PT409';
  end if;

  update famo_private.cosmetic_loadouts
  set slots = case
        when p_award is null then slots - p_slot
        else slots || jsonb_build_object(p_slot, p_award)
      end,
      revision = revision + 1
  where user_id = actor;

  return public.cosmetic_inventory_read();
end
$function$;

CREATE TABLE IF NOT EXISTS public.store_catalog_items (
  item_code text PRIMARY KEY,
  virtual_item_id uuid NOT NULL REFERENCES famo_private.virtual_items(id) ON DELETE RESTRICT,
  revision integer NOT NULL DEFAULT 1,
  slot text NOT NULL CHECK (slot IN ('frame', 'badge', 'chat_bubble', 'vehicle')),
  subtype text NOT NULL CHECK (subtype IN ('avatar_frame', 'badge', 'chat_bubble', 'vehicle')),
  name_en text NOT NULL,
  acquisition_mode text NOT NULL CHECK (acquisition_mode IN ('coins', 'vip', 'reward')),
  price_coins integer CHECK (price_coins IS NULL OR price_coins > 0),
  price_usd numeric(10,2) CHECK (price_usd IS NULL OR price_usd > 0),
  min_vip_tier integer CHECK (min_vip_tier IS NULL OR min_vip_tier BETWEEN 1 AND 5),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.store_catalog_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "store_catalog_items_public_read" ON public.store_catalog_items;
CREATE POLICY "store_catalog_items_public_read"
  ON public.store_catalog_items FOR SELECT
  USING (true);

REVOKE ALL ON public.store_catalog_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_catalog_items TO anon, authenticated;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order
)
SELECT
  v.item_code, vi.id, 1, v.slot, v.subtype, v.name_en, v.acquisition_mode, v.price_coins, v.price_usd, v.min_vip_tier, true, v.sort_order
FROM (VALUES
  ('famo-aurora-v1',          'frame',       'avatar_frame', 'Aurora',        'coins',  2500, 2.50, NULL::integer, 1),
  ('famo-velvet-v1',          'frame',       'avatar_frame', 'Velvet',        'coins',  3000, 3.00, NULL::integer, 2),
  ('famo-rose-voice-v1',      'badge',       'badge',        'Rose Voice',    'coins',  1800, 1.80, NULL::integer, 3),
  ('famo-ocean-chat-v1',      'chat_bubble', 'chat_bubble',  'Ocean Echo',    'coins',  2000, 2.00, NULL::integer, 4),
  ('famo-aurora-coupe-v1',    'vehicle',     'vehicle',      'Aurora Coupe',  'coins',  8500, 8.50, NULL::integer, 5),
  ('famo-midnight-chat-v1',   'chat_bubble', 'chat_bubble',  'Midnight',      'vip',    NULL::integer, NULL::numeric, 2, 10),
  ('famo-royal-mark-v1',      'badge',       'badge',        'Royal Mark',    'vip',    NULL::integer, NULL::numeric, 3, 11),
  ('famo-regalia-v1',         'frame',       'avatar_frame', 'Regalia',       'vip',    NULL::integer, NULL::numeric, 4, 12),
  ('famo-royal-airship-v1',   'vehicle',     'vehicle',      'Royal Airship', 'vip',    NULL::integer, NULL::numeric, 5, 13),
  ('championship-sovereign-v1','frame',      'avatar_frame', 'Sovereign',     'reward', NULL::integer, NULL::numeric, NULL::integer, 20),
  ('championship-moonlight-v1','frame',      'avatar_frame', 'Moonlight',     'reward', NULL::integer, NULL::numeric, NULL::integer, 21),
  ('championship-ember-v1',   'frame',       'avatar_frame', 'Ember',         'reward', NULL::integer, NULL::numeric, NULL::integer, 22),
  ('championship-rose-laurel-v1','frame',    'avatar_frame', 'Rose Laurel',   'reward', NULL::integer, NULL::numeric, NULL::integer, 23),
  ('famo-starkeeper-v1',      'badge',       'badge',        'Star Keeper',   'reward', NULL::integer, NULL::numeric, NULL::integer, 24),
  ('famo-rose-chat-v1',       'chat_bubble', 'chat_bubble',  'Rose Whisper',  'reward', NULL::integer, NULL::numeric, NULL::integer, 25),
  ('famo-rose-roadster-v1',   'vehicle',     'vehicle',      'Rose Roadster', 'reward', NULL::integer, NULL::numeric, NULL::integer, 26)
) AS v(item_code, slot, subtype, name_en, acquisition_mode, price_coins, price_usd, min_vip_tier, sort_order)
JOIN famo_private.virtual_items vi ON vi.code = v.item_code
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  acquisition_mode = EXCLUDED.acquisition_mode,
  price_coins = EXCLUDED.price_coins,
  price_usd = EXCLUDED.price_usd,
  min_vip_tier = EXCLUDED.min_vip_tier,
  sort_order = EXCLUDED.sort_order;

-- Clean & enrich VIP-only gifts in public.gift_catalog (1:1 Coins->Gems matching anti-arbitrage baseline)
UPDATE public.gift_catalog
SET name_en = 'Royal Cake',
    icon_url = COALESCE(icon_url, '/gifts/vip-crown.svg')
WHERE id = 20;

UPDATE public.gift_catalog
SET name_en = 'Golden Gazelle',
    icon_url = COALESCE(icon_url, '/gifts/vip-gazelle.svg')
WHERE id = 21;

INSERT INTO public.gift_catalog (
  code, name_en, name_ar, icon_url, cost, gems_awarded, category,
  is_vip_only, is_active, is_room_gift_enabled, show_in_room_chat, show_in_room_overlay,
  effect_level, animation_type, sort_order
)
VALUES
  ('VIP_VELVET_BOUQUET',  'VIP Velvet Bouquet',  'باقة مخملية VIP',   '/gifts/vip-bouquet.svg', 300,   300,   'general', true, true, true, true, true, 'medium', 'sparkle',    101),
  ('VIP_GOLDEN_CROWN',    'VIP Golden Crown',    'التاج الذهبي VIP',  '/gifts/vip-crown.svg',   1200,  1200,  'general', true, true, true, true, true, 'large',  'burst',      102),
  ('VIP_EMERALD_YACHT',   'VIP Emerald Yacht',   'يخت الزمرد VIP',    '/gifts/vip-yacht.svg',   8000,  8000,  'general', true, true, true, true, true, 'global', 'fullscreen', 103),
  ('VIP_CELESTIAL_PALACE','VIP Celestial Palace','القصر السماوي VIP', '/gifts/vip-palace.svg',  25000, 25000, 'general', true, true, true, true, true, 'global', 'fullscreen', 104)
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  icon_url = COALESCE(public.gift_catalog.icon_url, EXCLUDED.icon_url),
  cost = EXCLUDED.cost,
  gems_awarded = EXCLUDED.gems_awarded,
  is_vip_only = true,
  is_active = true,
  is_room_gift_enabled = true;

-- ============================================================================
-- 5. VIP MUTATION GUARD & INTERNAL ENTITLEMENT SYNCHRONIZER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.guard_profile_vip_authority()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF (TG_OP = 'INSERT' AND (coalesce(NEW.is_vip,false) OR NEW.vip_number IS NOT NULL
      OR NEW.vip_until IS NOT NULL OR coalesce(NEW.plan,'free') <> 'free'))
    OR (TG_OP = 'UPDATE' AND (NEW.is_vip IS DISTINCT FROM OLD.is_vip
      OR NEW.vip_number IS DISTINCT FROM OLD.vip_number OR NEW.vip_until IS DISTINCT FROM OLD.vip_until
      OR NEW.plan IS DISTINCT FROM OLD.plan)) THEN
    IF auth.role() = 'service_role'
       OR coalesce(current_setting('famo.trusted_vip_mutation', true), '') = 'true'
       OR (auth.uid() IS NULL AND current_setting('role',true) IN ('none','postgres','supabase_admin')) THEN
      RETURN NEW;
    END IF;
    IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN
      RAISE EXCEPTION 'vip_activation_requires_authorized_admin' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.apply_vip_entitlement(
  p_user_id uuid,
  p_tier integer,
  p_days integer,
  p_plan_slug text,
  p_source_ref text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_prof record;
  v_current_tier integer := 0;
  v_new_tier integer;
  v_new_until timestamptz;
  v_item record;
  v_next_ord integer;
  v_vip_ns constant uuid := '00000000-0000-0000-0000-000000000702'::uuid;
BEGIN
  IF p_user_id IS NULL OR p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 5 OR p_days IS NULL OR p_days <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_entitlement_args' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('vip_entitlement:' || p_user_id::text));

  SELECT id, is_vip, vip_number, vip_until
  INTO v_prof
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_prof.is_vip, false) AND v_prof.vip_until IS NOT NULL AND v_prof.vip_until > now() THEN
    v_current_tier := COALESCE(v_prof.vip_number, 0)::integer;
    v_new_until := v_prof.vip_until + make_interval(days => p_days);
  ELSE
    v_current_tier := 0;
    v_new_until := now() + make_interval(days => p_days);
  END IF;

  v_new_tier := GREATEST(v_current_tier, p_tier);

  PERFORM set_config('famo.trusted_vip_mutation', 'true', true);

  UPDATE public.profiles
  SET is_vip = true,
      plan = 'vip',
      vip_number = v_new_tier,
      vip_until = v_new_until
  WHERE id = p_user_id;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp, is_vip)
  VALUES (p_user_id, 0, 0, 1, 0, true)
  ON CONFLICT (user_id) DO UPDATE SET is_vip = true, updated_at = now();

  INSERT INTO public.subscriptions (user_id, plan_id, plan_slug, status, stripe_charge_id, paid_at)
  VALUES (
    p_user_id,
    p_plan_slug,
    COALESCE(NULLIF(btrim(p_plan_slug), ''), 'vip-tier-' || v_new_tier::text),
    'active',
    NULLIF(btrim(p_source_ref), ''),
    now()
  );

  -- Revoke previous active VIP-temporary cosmetic entitlements for unlocked VIP items and issue updated expiry row
  FOR v_item IN
    SELECT sc.virtual_item_id, sc.revision, sc.item_code
    FROM public.store_catalog_items sc
    WHERE sc.acquisition_mode = 'vip'
      AND sc.is_active = true
      AND COALESCE(sc.min_vip_tier, 1) <= v_new_tier
  LOOP
    UPDATE famo_private.cosmetic_awards ca
    SET revoked_at = now()
    WHERE ca.user_id = p_user_id
      AND ca.item_id = v_item.virtual_item_id
      AND ca.mode = 'vip_entitlement'
      AND ca.revoked_at IS NULL;

    SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
    INTO v_next_ord
    FROM famo_private.cosmetic_awards ca
    WHERE ca.competition_id = v_vip_ns
      AND ca.mode = 'vip_entitlement'
      AND ca.user_id = p_user_id
      AND ca.rule_id = v_item.virtual_item_id;

    INSERT INTO famo_private.cosmetic_awards (
      user_id, competition_id, mode, rule_id, reward_ordinal,
      item_id, revision, context, granted_at, expires_at
    )
    VALUES (
      p_user_id,
      v_vip_ns,
      'vip_entitlement',
      v_item.virtual_item_id,
      v_next_ord,
      v_item.virtual_item_id,
      v_item.revision,
      jsonb_build_object('vip_tier', v_new_tier, 'plan_slug', p_plan_slug, 'source', p_source_ref),
      now(),
      v_new_until
    );
  END LOOP;

  RETURN jsonb_build_object(
    'tier', v_new_tier,
    'vip_until', v_new_until,
    'plan_slug', p_plan_slug
  );
END;
$$;

-- ============================================================================
-- 6. USER LOOKUP & PUBLIC COUNTRY RECHARGE AGENTS DIRECTORY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.lookup_recipient_by_profile_id(p_profile_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL OR p_profile_id <= 0 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT p.id, p.profile_id, p.name, p.avatar_url,
         COALESCE(p.verified, false) AS verified,
         famo_private.resolve_active_vip_tier(p.id) AS vip_tier
  INTO v_row
  FROM public.profiles p
  WHERE p.profile_id = p_profile_id
    AND COALESCE(p.is_blocked, false) = false
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'user_id', v_row.id,
    'profile_id', v_row.profile_id,
    'name', COALESCE(NULLIF(btrim(v_row.name), ''), 'User #' || v_row.profile_id::text),
    'avatar_url', v_row.avatar_url,
    'verified', v_row.verified,
    'vip_tier', v_row.vip_tier,
    'is_self', (v_row.id = v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_recipient_by_profile_id(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_recipient_by_profile_id(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_public_recharge_agents(p_country_code text DEFAULT NULL)
RETURNS TABLE (
  id bigint,
  user_id uuid,
  profile_id bigint,
  name text,
  country_code text,
  country_name text,
  contact_info text,
  avatar_url text,
  verified boolean
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT
    ra.id,
    ra.user_id,
    COALESCE(ra.profile_id, p.profile_id) AS profile_id,
    COALESCE(NULLIF(btrim(ra.name), ''), NULLIF(btrim(p.name), ''), 'Famo Agent') AS name,
    upper(COALESCE(NULLIF(btrim(ra.country_code), ''), NULLIF(btrim(p.living_in_code), ''), 'US')) AS country_code,
    COALESCE(c.name_en, upper(COALESCE(NULLIF(btrim(ra.country_code), ''), 'Global'))) AS country_name,
    ra.contact_info,
    p.avatar_url,
    COALESCE(p.verified, false) AS verified
  FROM public.recharge_agents ra
  LEFT JOIN public.profiles p ON p.id = ra.user_id
  LEFT JOIN public.countries c ON upper(c.code) = upper(COALESCE(NULLIF(btrim(ra.country_code), ''), NULLIF(btrim(p.living_in_code), '')))
  WHERE COALESCE(ra.is_active, false) = true
    AND (p.id IS NULL OR COALESCE(p.is_blocked, false) = false)
    AND (
      p_country_code IS NULL
      OR btrim(p_country_code) = ''
      OR upper(COALESCE(ra.country_code, '')) = upper(btrim(p_country_code))
    )
  ORDER BY ra.id ASC;
$$;

REVOKE ALL ON FUNCTION public.list_public_recharge_agents(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_recharge_agents(text) TO authenticated;

-- ============================================================================
-- 7. UPGRADED GEMS-TO-COINS CONVERTER (60% DEFAULT, HARD-CAPPED <= 75%)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.convert_gems_to_coins(p_gems_to_convert integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_cfg public.economy_platform_config%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_per_1000 integer;
  v_min_gems integer;
  v_rate numeric;
  v_coins_to_add integer;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT * INTO v_cfg FROM public.economy_platform_config WHERE id = 1;
  v_per_1000 := least(750, greatest(100, COALESCE(v_cfg.gems_to_coins_per_1000, 600)));
  v_min_gems := greatest(100, COALESCE(v_cfg.min_gems_conversion, 1000));
  v_rate := round(v_per_1000::numeric / 1000.0, 4);

  IF p_gems_to_convert IS NULL OR p_gems_to_convert <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Amount must be positive');
  END IF;

  IF p_gems_to_convert < v_min_gems THEN
    RETURN jsonb_build_object('success', false, 'error', 'Minimum conversion is ' || v_min_gems::text || ' gems');
  END IF;

  IF p_gems_to_convert % 10 <> 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gems must be a multiple of 10');
  END IF;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES (v_user_id, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT *
  INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF COALESCE(v_wallet.gems, 0) < p_gems_to_convert THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient gems');
  END IF;

  v_coins_to_add := floor((p_gems_to_convert::numeric * v_per_1000) / 1000.0)::integer;
  IF v_coins_to_add <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Conversion amount too small');
  END IF;

  UPDATE public.wallets
  SET gems = gems - p_gems_to_convert,
      coins = coins + v_coins_to_add,
      updated_at = now()
  WHERE user_id = v_user_id;

  -- Log ONLY in gem_to_coin_conversions because get_wallet_activity() already unions it
  INSERT INTO public.gem_to_coin_conversions (
    user_id, gems_before, gems_converted, gems_after,
    coins_before, coins_added, coins_after, rate, created_at
  )
  VALUES (
    v_user_id,
    v_wallet.gems,
    p_gems_to_convert,
    v_wallet.gems - p_gems_to_convert,
    v_wallet.coins,
    v_coins_to_add,
    v_wallet.coins + v_coins_to_add,
    v_rate,
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'gems_spent', p_gems_to_convert,
    'coins_added', v_coins_to_add,
    'rate_per_1000', v_per_1000,
    'gems_after', v_wallet.gems - p_gems_to_convert,
    'coins_after', v_wallet.coins + v_coins_to_add
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

-- ============================================================================
-- 8. WALLET COIN GIFTING, COIN-PAID VIP MEMBERSHIP, & STORE COSMETICS PURCHASE/GIFT
-- ============================================================================
CREATE OR REPLACE FUNCTION public.gift_wallet_coins_to_user(
  p_recipient_profile_id bigint,
  p_coins integer,
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_sender_uid uuid := auth.uid();
  v_recipient record;
  v_sender_name text;
  v_fee_pct integer := 5;
  v_fee_coins integer := 0;
  v_total_debit integer := 0;
  v_sender_wallet public.wallets%ROWTYPE;
  v_note text := NULLIF(left(btrim(COALESCE(p_message, '')), 180), '');
BEGIN
  IF v_sender_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_coins IS NULL OR p_coins < 500 THEN
    RAISE EXCEPTION 'minimum_coin_gift_500' USING ERRCODE = '22023';
  END IF;

  SELECT id, profile_id, name, COALESCE(is_blocked, false) AS is_blocked
  INTO v_recipient
  FROM public.profiles
  WHERE profile_id = p_recipient_profile_id;

  IF NOT FOUND OR v_recipient.is_blocked THEN
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_recipient.id = v_sender_uid THEN
    RAISE EXCEPTION 'cannot_gift_coins_to_self' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(coin_gift_fee_percent, 5) INTO v_fee_pct
  FROM public.economy_platform_config WHERE id = 1;

  v_fee_coins := ceil((p_coins::numeric * v_fee_pct) / 100.0)::integer;
  v_total_debit := p_coins + v_fee_coins;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
  INTO v_sender_name
  FROM public.profiles WHERE id = v_sender_uid;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_sender_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_recipient.id, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

  -- Deterministic lock ordering to avoid deadlocks
  IF v_sender_uid < v_recipient.id THEN
    SELECT * INTO v_sender_wallet FROM public.wallets WHERE user_id = v_sender_uid FOR UPDATE;
    PERFORM 1 FROM public.wallets WHERE user_id = v_recipient.id FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.wallets WHERE user_id = v_recipient.id FOR UPDATE;
    SELECT * INTO v_sender_wallet FROM public.wallets WHERE user_id = v_sender_uid FOR UPDATE;
  END IF;

  IF COALESCE(v_sender_wallet.coins, 0) < v_total_debit THEN
    RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_total_debit, updated_at = now()
  WHERE user_id = v_sender_uid;

  UPDATE public.wallets
  SET coins = coins + p_coins, updated_at = now()
  WHERE user_id = v_recipient.id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES
    (
      v_sender_uid,
      'coin_gift_sent',
      -v_total_debit,
      0,
      'Sent ' || p_coins::text || ' Coins to #' || v_recipient.profile_id::text || ' (Fee: ' || v_fee_coins::text || ')',
      jsonb_build_object('recipient_id', v_recipient.id, 'recipient_profile_id', v_recipient.profile_id, 'net_coins', p_coins, 'fee_coins', v_fee_coins)
    ),
    (
      v_recipient.id,
      'coin_gift_received',
      p_coins,
      0,
      'Received ' || p_coins::text || ' Coins gift from ' || v_sender_name,
      jsonb_build_object('sender_id', v_sender_uid, 'sender_name', v_sender_name, 'note', v_note)
    );

  PERFORM famo_private.send_official_system_notification(
    NULL,
    v_recipient.id,
    'admin_system',
    'wallet',
    'Coin Gift Received',
    v_sender_name || ' sent you ' || p_coins::text || ' Coins to your Famo wallet.' || COALESCE(' Note: ' || v_note, '')
  );

  RETURN jsonb_build_object(
    'success', true,
    'net_coins', p_coins,
    'fee_coins', v_fee_coins,
    'total_debited', v_total_debit,
    'coins_after', v_sender_wallet.coins - v_total_debit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.gift_wallet_coins_to_user(bigint, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gift_wallet_coins_to_user(bigint, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_or_gift_vip_with_coins(
  p_plan_key text,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_buyer_uid uuid := auth.uid();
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

  SELECT * INTO v_plan
  FROM public.vip_plan_catalog
  WHERE plan_key = btrim(COALESCE(p_plan_key, ''))
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vip_plan_not_found' USING ERRCODE = 'P0002';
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

REVOKE ALL ON FUNCTION public.purchase_or_gift_vip_with_coins(text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_or_gift_vip_with_coins(text, bigint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_or_gift_store_cosmetic(
  p_item_code text,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_buyer_uid uuid := auth.uid();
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

  SELECT * INTO v_item
  FROM public.store_catalog_items
  WHERE item_code = btrim(COALESCE(p_item_code, ''))
    AND is_active = true;

  IF NOT FOUND OR v_item.acquisition_mode <> 'coins' OR v_item.price_coins IS NULL THEN
    RAISE EXCEPTION 'store_item_not_purchasable_with_coins' USING ERRCODE = '22023';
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

REVOKE ALL ON FUNCTION public.purchase_or_gift_store_cosmetic(text, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_or_gift_store_cosmetic(text, bigint, text) TO authenticated;

-- ============================================================================
-- 9. ELECTRONIC PAYMENT ORDERS LEDGER & IDEMPOTENT PAYPAL FULFILLMENT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_kind text NOT NULL CHECK (order_kind IN ('coin_pack', 'vip_plan', 'store_item', 'agent_package')),
  item_key text NOT NULL,
  amount_usd numeric(10,2) NOT NULL CHECK (amount_usd > 0),
  currency text NOT NULL DEFAULT 'USD',
  coins_to_credit integer NOT NULL DEFAULT 0,
  vip_tier integer,
  vip_days integer,
  virtual_item_id uuid,
  agent_package_id bigint,
  gift_message text,
  provider text NOT NULL DEFAULT 'paypal',
  provider_order_id text UNIQUE,
  provider_capture_id text UNIQUE,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'completed', 'failed', 'refunded')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_buyer ON public.payment_orders (buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON public.payment_orders (status, created_at DESC);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payment_orders_read_own_or_admin" ON public.payment_orders;
CREATE POLICY "payment_orders_read_own_or_admin"
  ON public.payment_orders FOR SELECT
  USING (
    auth.uid() = buyer_user_id
    OR auth.uid() = recipient_user_id
    OR famo_private.can_manage_economy(auth.uid())
  );

REVOKE ALL ON public.payment_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.payment_orders TO authenticated;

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
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', p_provider_capture_id, 'amount_usd', v_order.amount_usd)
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
      'paypal:' || p_provider_capture_id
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
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', p_provider_capture_id, 'amount_usd', v_order.amount_usd)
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
        jsonb_build_object('item_code', v_order.item_key, 'buyer_id', v_order.buyer_user_id, 'capture_id', p_provider_capture_id),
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
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', p_provider_capture_id)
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
      'PayPal Wholesale Package ' || COALESCE(v_pkg.name, v_order.item_key) || ' (' || p_provider_capture_id || ')'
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
      provider_capture_id = p_provider_capture_id,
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

-- ============================================================================
-- 10. ADMIN VIP DIRECTORY, EXTEND/REVOKE, & PAYMENT ORDERS LEDGER RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_list_vip_subscribers(p_search text DEFAULT NULL)
RETURNS TABLE (
  user_id uuid,
  profile_id bigint,
  name text,
  avatar_url text,
  vip_number bigint,
  vip_until timestamptz,
  plan text,
  remaining_days integer,
  is_expired boolean
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := NULLIF(btrim(COALESCE(p_search, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.profile_id,
    p.name,
    p.avatar_url,
    p.vip_number,
    p.vip_until,
    p.plan,
    GREATEST(0, ceil(extract(epoch FROM (p.vip_until - now())) / 86400.0))::integer AS remaining_days,
    (p.vip_until IS NULL OR p.vip_until <= now()) AS is_expired
  FROM public.profiles p
  WHERE (COALESCE(p.is_vip, false) = true OR p.vip_until IS NOT NULL)
    AND (
      v_q IS NULL
      OR p.profile_id::text = v_q
      OR p.name ILIKE ('%' || v_q || '%')
    )
  ORDER BY (p.vip_until IS NULL OR p.vip_until <= now()) ASC, p.vip_until ASC NULLS LAST
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_vip_subscribers(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_vip_subscribers(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_manage_vip_subscription(
  p_target_user_id uuid,
  p_action text,
  p_tier integer DEFAULT 3,
  p_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_act text := lower(btrim(COALESCE(p_action, '')));
  v_res jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_act = 'grant_or_extend' THEN
    v_res := famo_private.apply_vip_entitlement(
      p_target_user_id,
      COALESCE(p_tier, 3),
      GREATEST(1, COALESCE(p_days, 30)),
      'admin-vip-' || COALESCE(p_tier, 3)::text,
      'admin:' || v_uid::text || ':' || extract(epoch from clock_timestamp())::bigint::text
    );

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      p_target_user_id,
      'admin_system',
      'vip',
      'VIP Membership Activated',
      'An administrator granted you VIP Tier ' || (v_res->>'tier') || ' for ' || GREATEST(1, COALESCE(p_days, 30))::text || ' days.'
    );

    RETURN jsonb_build_object('success', true, 'action', 'grant_or_extend', 'result', v_res);
  ELSIF v_act = 'revoke' THEN
    PERFORM set_config('famo.trusted_vip_mutation', 'true', true);

    UPDATE public.profiles
    SET is_vip = false,
        vip_number = NULL,
        vip_until = NULL,
        plan = 'free'
    WHERE id = p_target_user_id;

    UPDATE public.wallets
    SET is_vip = false, updated_at = now()
    WHERE user_id = p_target_user_id;

    UPDATE famo_private.cosmetic_awards
    SET revoked_at = now()
    WHERE user_id = p_target_user_id
      AND mode = 'vip_entitlement'
      AND revoked_at IS NULL;

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      p_target_user_id,
      'admin_system',
      'vip',
      'VIP Membership Update',
      'Your VIP membership was revoked by an administrator.'
    );

    RETURN jsonb_build_object('success', true, 'action', 'revoke');
  ELSE
    RAISE EXCEPTION 'invalid_vip_admin_action' USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_vip_subscription(uuid, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_vip_subscription(uuid, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_payment_orders(p_limit integer DEFAULT 100)
RETURNS TABLE (
  id uuid,
  buyer_user_id uuid,
  buyer_profile_id bigint,
  buyer_name text,
  recipient_user_id uuid,
  recipient_profile_id bigint,
  recipient_name text,
  order_kind text,
  item_key text,
  amount_usd numeric,
  currency text,
  coins_to_credit integer,
  vip_tier integer,
  provider text,
  provider_order_id text,
  provider_capture_id text,
  status text,
  completed_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.buyer_user_id,
    bp.profile_id,
    bp.name,
    o.recipient_user_id,
    rp.profile_id,
    rp.name,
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
    o.completed_at,
    o.created_at
  FROM public.payment_orders o
  LEFT JOIN public.profiles bp ON bp.id = o.buyer_user_id
  LEFT JOIN public.profiles rp ON rp.id = o.recipient_user_id
  ORDER BY o.created_at DESC
  LIMIT least(250, greatest(1, COALESCE(p_limit, 100)));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_payment_orders(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_payment_orders(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

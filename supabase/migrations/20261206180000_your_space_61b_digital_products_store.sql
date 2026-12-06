-- Package 6.1B: Your Space Digital Products Store & Creator Tier Commissions
-- 1. Private storage bucket `space-digital-products` with purchase/manager-gated RLS
-- 2. Tables: `business_page_digital_products` & `business_page_digital_orders`
-- 3. Tiered creator commission helper (20% < $1000, 15% $1000..$2000, 10% >= $2000; 1 Coin = 1 Gem before fee)
-- 4. RPCs: list, upsert, delete, atomic purchase (Coins -> Net Gems), list_my_digital_purchases

-- ---------------------------------------------------------------------------
-- 1. Private Storage Bucket & RLS Policies
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'space-digital-products',
  'space-digital-products',
  false,
  209715200,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'audio/mpeg',
    'audio/wav',
    'audio/mp4',
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Digital Products & Orders Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_digital_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  creator_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  description text,
  product_type text NOT NULL DEFAULT 'design' CHECK (
    product_type IN ('video', 'photo', 'space_template', 'design', 'audio', 'ebook', 'other')
  ),
  visibility text NOT NULL DEFAULT 'public' CHECK (
    visibility IN ('public', 'custom_client')
  ),
  target_buyer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  price_coins integer NOT NULL DEFAULT 0 CHECK (price_coins >= 0 AND price_coins <= 50000000),
  preview_url text,
  file_storage_path text,
  file_name text,
  file_size_bytes bigint,
  delivery_link text,
  is_active boolean NOT NULL DEFAULT true,
  sales_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_digital_products_page_active
  ON public.business_page_digital_products (page_id, is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bp_digital_products_target_buyer
  ON public.business_page_digital_products (target_buyer_user_id, is_active)
  WHERE target_buyer_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.business_page_digital_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.business_page_digital_products(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  seller_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  buyer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  coins_paid integer NOT NULL CHECK (coins_paid >= 0),
  platform_fee_pct integer NOT NULL CHECK (platform_fee_pct IN (0, 10, 15, 20)),
  platform_fee_coins integer NOT NULL DEFAULT 0,
  creator_gems_net integer NOT NULL DEFAULT 0,
  tier_id text NOT NULL DEFAULT 'rising' CHECK (tier_id IN ('rising', 'pro', 'elite')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, buyer_user_id)
);

CREATE INDEX IF NOT EXISTS idx_bp_digital_orders_buyer
  ON public.business_page_digital_orders (buyer_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bp_digital_orders_page
  ON public.business_page_digital_orders (page_id, created_at DESC);

ALTER TABLE public.business_page_digital_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_page_digital_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_digital_products_select_policy ON public.business_page_digital_products;
CREATE POLICY bp_digital_products_select_policy
  ON public.business_page_digital_products
  FOR SELECT
  USING (
    (auth.uid() IS NOT NULL AND public.business_page_can_manage(page_id, auth.uid(), 'any'))
    OR (
      is_active = true
      AND (
        visibility = 'public'
        OR (auth.uid() IS NOT NULL AND target_buyer_user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS bp_digital_orders_select_policy ON public.business_page_digital_orders;
CREATE POLICY bp_digital_orders_select_policy
  ON public.business_page_digital_orders
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      buyer_user_id = auth.uid()
      OR seller_user_id = auth.uid()
      OR public.business_page_can_manage(page_id, auth.uid(), 'any')
    )
  );

-- Storage RLS for private `space-digital-products` bucket (after tables exist!)
DROP POLICY IF EXISTS bp_digital_storage_insert_policy ON storage.objects;
CREATE POLICY bp_digital_storage_insert_policy
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'space-digital-products'
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.business_page_can_manage(split_part(name, '/', 1)::uuid, auth.uid(), 'edit')
  );

DROP POLICY IF EXISTS bp_digital_storage_update_policy ON storage.objects;
CREATE POLICY bp_digital_storage_update_policy
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'space-digital-products'
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.business_page_can_manage(split_part(name, '/', 1)::uuid, auth.uid(), 'edit')
  );

DROP POLICY IF EXISTS bp_digital_storage_delete_policy ON storage.objects;
CREATE POLICY bp_digital_storage_delete_policy
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'space-digital-products'
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.business_page_can_manage(split_part(name, '/', 1)::uuid, auth.uid(), 'edit')
  );

DROP POLICY IF EXISTS bp_digital_storage_select_policy ON storage.objects;
CREATE POLICY bp_digital_storage_select_policy
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'space-digital-products'
    AND (
      (
        split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.business_page_can_manage(split_part(name, '/', 1)::uuid, auth.uid(), 'any')
      )
      OR EXISTS (
        SELECT 1
        FROM public.business_page_digital_products dp
        JOIN public.business_page_digital_orders o ON o.product_id = dp.id
        WHERE dp.file_storage_path = name
          AND o.buyer_user_id = auth.uid()
          AND o.status = 'completed'
      )
      OR EXISTS (
        SELECT 1
        FROM public.business_page_digital_products dp
        WHERE dp.file_storage_path = name
          AND dp.is_active = true
          AND dp.price_coins = 0
          AND (dp.visibility = 'public' OR dp.target_buyer_user_id = auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Tiered Commission Helper (1,500 Gems = $1; 1 Coin = 1 Gem before fee)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_creator_tier_commission(p_sales_coins_total bigint)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN COALESCE(p_sales_coins_total, 0) >= 3000000 THEN
      jsonb_build_object('tier_id', 'elite', 'commission_pct', 10)
    WHEN COALESCE(p_sales_coins_total, 0) >= 1500000 THEN
      jsonb_build_object('tier_id', 'pro', 'commission_pct', 15)
    ELSE
      jsonb_build_object('tier_id', 'rising', 'commission_pct', 20)
  END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Digital Store RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_business_page_digital_products(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_can_manage boolean := false;
  v_tier jsonb;
  v_products jsonb;
BEGIN
  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF v_uid IS NOT NULL THEN
    v_can_manage := public.business_page_can_manage(p_page_id, v_uid, 'any');
  END IF;

  v_tier := public.compute_creator_tier_commission(COALESCE(v_page.digital_sales_coins_total, 0));

  SELECT COALESCE(jsonb_agg(item_row ORDER BY is_custom DESC, created_at DESC), '[]'::jsonb)
  INTO v_products
  FROM (
    SELECT
      (dp.visibility = 'custom_client') AS is_custom,
      dp.created_at,
      (
        to_jsonb(dp)
        - 'file_storage_path'
        - 'delivery_link'
      ) || jsonb_build_object(
        'is_purchased', (
          v_uid IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.business_page_digital_orders o
            WHERE o.product_id = dp.id
              AND o.buyer_user_id = v_uid
              AND o.status = 'completed'
          )
        ),
        'has_file', (NULLIF(btrim(COALESCE(dp.file_storage_path, '')), '') IS NOT NULL),
        'has_link', (NULLIF(btrim(COALESCE(dp.delivery_link, '')), '') IS NOT NULL),
        'file_storage_path', CASE
          WHEN v_can_manage
            OR dp.price_coins = 0
            OR (v_uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.business_page_digital_orders o
              WHERE o.product_id = dp.id AND o.buyer_user_id = v_uid AND o.status = 'completed'
            ))
          THEN dp.file_storage_path
          ELSE NULL
        END,
        'delivery_link', CASE
          WHEN v_can_manage
            OR dp.price_coins = 0
            OR (v_uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.business_page_digital_orders o
              WHERE o.product_id = dp.id AND o.buyer_user_id = v_uid AND o.status = 'completed'
            ))
          THEN dp.delivery_link
          ELSE NULL
        END,
        'target_buyer', CASE
          WHEN dp.target_buyer_user_id IS NULL THEN NULL
          ELSE (
            SELECT jsonb_build_object(
              'id', pr.id,
              'profile_id', pr.profile_id,
              'name', pr.name,
              'avatar_url', pr.avatar_url
            )
            FROM public.profiles pr
            WHERE pr.id = dp.target_buyer_user_id
          )
        END
      ) AS item_row
    FROM public.business_page_digital_products dp
    WHERE dp.page_id = p_page_id
      AND (
        v_can_manage
        OR (
          dp.is_active = true
          AND (
            dp.visibility = 'public'
            OR (v_uid IS NOT NULL AND dp.target_buyer_user_id = v_uid)
          )
        )
      )
  ) q;

  RETURN jsonb_build_object(
    'success', true,
    'sales_coins_total', COALESCE(v_page.digital_sales_coins_total, 0),
    'tier', v_tier,
    'can_manage', v_can_manage,
    'products', v_products
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_digital_product(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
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

  IF v_prod_id IS NOT NULL THEN
    UPDATE public.business_page_digital_products SET
      title = v_title,
      description = v_desc,
      product_type = v_type,
      visibility = v_vis,
      target_buyer_user_id = v_target_buyer,
      price_coins = v_price,
      preview_url = COALESCE(v_preview, preview_url),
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
      target_buyer_user_id, price_coins, preview_url, file_storage_path, file_name,
      file_size_bytes, delivery_link, is_active
    )
    VALUES (
      p_page_id, v_uid, v_title, v_desc, v_type, v_vis,
      v_target_buyer, v_price, v_preview, v_storage, v_fname,
      v_fsize, v_link, v_active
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
$$;

CREATE OR REPLACE FUNCTION public.delete_business_page_digital_product(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prod public.business_page_digital_products%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prod FROM public.business_page_digital_products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'product_not_found');
  END IF;

  IF NOT public.business_page_can_manage(v_prod.page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF COALESCE(v_prod.sales_count, 0) > 0 THEN
    UPDATE public.business_page_digital_products
    SET is_active = false, updated_at = now()
    WHERE id = p_product_id;
    RETURN jsonb_build_object('success', true, 'mode', 'archived');
  ELSE
    DELETE FROM public.business_page_digital_products WHERE id = p_product_id;
    RETURN jsonb_build_object('success', true, 'mode', 'deleted');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.purchase_business_page_digital_product(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_prod public.business_page_digital_products%rowtype;
  v_page public.business_pages%rowtype;
  v_existing public.business_page_digital_orders%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_tier jsonb;
  v_tier_id text;
  v_fee_pct integer;
  v_fee_coins integer := 0;
  v_gems_net integer := 0;
  v_coins_after integer := NULL;
  v_buyer_name text;
  v_order public.business_page_digital_orders%rowtype;
  v_new_total bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prod
  FROM public.business_page_digital_products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'product_not_found');
  END IF;

  IF NOT v_prod.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'product_not_available');
  END IF;

  IF v_prod.visibility = 'custom_client' AND v_prod.target_buyer_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized_custom_product');
  END IF;

  SELECT * INTO v_page
  FROM public.business_pages
  WHERE id = v_prod.page_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_page.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_available');
  END IF;

  IF v_page.owner_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_buy_own_product');
  END IF;

  -- Idempotent guard if buyer already purchased
  SELECT * INTO v_existing
  FROM public.business_page_digital_orders
  WHERE product_id = p_product_id
    AND buyer_user_id = v_uid
    AND status = 'completed';

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_purchased', true,
      'order', to_jsonb(v_existing),
      'delivery', jsonb_build_object(
        'file_storage_path', v_prod.file_storage_path,
        'file_name', v_prod.file_name,
        'delivery_link', v_prod.delivery_link
      )
    );
  END IF;

  -- Compute creator sales tier commission from cumulative sales
  v_tier := public.compute_creator_tier_commission(COALESCE(v_page.digital_sales_coins_total, 0));
  v_tier_id := v_tier->>'tier_id';
  v_fee_pct := COALESCE((v_tier->>'commission_pct')::integer, 20);

  IF v_prod.price_coins > 0 THEN
    v_fee_coins := floor((v_prod.price_coins::numeric * v_fee_pct) / 100.0)::integer;
    v_gems_net := GREATEST(0, v_prod.price_coins - v_fee_coins);

    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_page.owner_user_id, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

    IF v_uid < v_page.owner_user_id THEN
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      PERFORM 1 FROM public.wallets WHERE user_id = v_page.owner_user_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.wallets WHERE user_id = v_page.owner_user_id FOR UPDATE;
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    END IF;

    IF COALESCE(v_buyer_wallet.coins, 0) < v_prod.price_coins THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_prod.price_coins,
        'current_coins', COALESCE(v_buyer_wallet.coins, 0)
      );
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_prod.price_coins, updated_at = now()
    WHERE user_id = v_uid;

    UPDATE public.wallets
    SET gems = COALESCE(gems, 0) + v_gems_net, updated_at = now()
    WHERE user_id = v_page.owner_user_id;

    v_coins_after := COALESCE(v_buyer_wallet.coins, 0) - v_prod.price_coins;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES
      (
        v_uid,
        'space_digital_product_purchased',
        -v_prod.price_coins,
        0,
        'Purchased digital item "' || v_prod.title || '" from ' || v_page.name,
        jsonb_build_object(
          'page_id', v_page.id,
          'product_id', v_prod.id,
          'seller_id', v_page.owner_user_id,
          'coins_paid', v_prod.price_coins
        )
      ),
      (
        v_page.owner_user_id,
        'space_digital_sale_gems',
        0,
        v_gems_net,
        'Digital sale net payout (' || v_gems_net::text || ' Gems after ' || v_fee_pct::text || '% fee): ' || v_prod.title,
        jsonb_build_object(
          'page_id', v_page.id,
          'product_id', v_prod.id,
          'buyer_id', v_uid,
          'gross_coins', v_prod.price_coins,
          'fee_pct', v_fee_pct,
          'fee_coins', v_fee_coins,
          'net_gems', v_gems_net,
          'tier_id', v_tier_id
        )
      );
  ELSE
    v_fee_pct := 0;
    v_fee_coins := 0;
    v_gems_net := 0;
  END IF;

  INSERT INTO public.business_page_digital_orders (
    product_id, page_id, seller_user_id, buyer_user_id,
    coins_paid, platform_fee_pct, platform_fee_coins, creator_gems_net, tier_id, status
  )
  VALUES (
    v_prod.id, v_page.id, v_page.owner_user_id, v_uid,
    v_prod.price_coins, v_fee_pct, v_fee_coins, v_gems_net, v_tier_id, 'completed'
  )
  RETURNING * INTO v_order;

  UPDATE public.business_page_digital_products
  SET sales_count = COALESCE(sales_count, 0) + 1, updated_at = now()
  WHERE id = v_prod.id;

  UPDATE public.business_pages
  SET digital_sales_coins_total = COALESCE(digital_sales_coins_total, 0) + v_prod.price_coins,
      updated_at = now()
  WHERE id = v_page.id
  RETURNING digital_sales_coins_total INTO v_new_total;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'Customer') INTO v_buyer_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_page.owner_user_id,
    'system_notice',
    'space_digital_sale',
    'Digital Sale: ' || v_prod.title,
    v_buyer_name || ' purchased "' || v_prod.title || '" from ' || v_page.name ||
      CASE
        WHEN v_gems_net > 0 THEN '. You received ' || v_gems_net::text || ' net withdrawable Gems (fee ' || v_fee_pct::text || '%).'
        ELSE '.'
      END
  );

  RETURN jsonb_build_object(
    'success', true,
    'already_purchased', false,
    'order', to_jsonb(v_order),
    'delivery', jsonb_build_object(
      'file_storage_path', v_prod.file_storage_path,
      'file_name', v_prod.file_name,
      'delivery_link', v_prod.delivery_link
    ),
    'coins_after', v_coins_after,
    'new_sales_coins_total', v_new_total,
    'new_tier', public.compute_creator_tier_commission(v_new_total)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_my_digital_purchases()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_purchases jsonb;
  v_custom_offers jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'purchases', '[]'::jsonb, 'custom_offers', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_purchases
  FROM (
    SELECT
      o.created_at,
      jsonb_build_object(
        'order_id', o.id,
        'purchased_at', o.created_at,
        'coins_paid', o.coins_paid,
        'product_id', dp.id,
        'title', dp.title,
        'description', dp.description,
        'product_type', dp.product_type,
        'preview_url', dp.preview_url,
        'file_storage_path', dp.file_storage_path,
        'file_name', dp.file_name,
        'delivery_link', dp.delivery_link,
        'page', jsonb_build_object(
          'id', bp.id,
          'slug', bp.slug,
          'name', bp.name,
          'logo_url', bp.logo_url
        )
      ) AS row_json
    FROM public.business_page_digital_orders o
    JOIN public.business_page_digital_products dp ON dp.id = o.product_id
    JOIN public.business_pages bp ON bp.id = o.page_id
    WHERE o.buyer_user_id = v_uid
      AND o.status = 'completed'
  ) q;

  SELECT COALESCE(jsonb_agg(offer_json ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_custom_offers
  FROM (
    SELECT
      dp.created_at,
      jsonb_build_object(
        'product_id', dp.id,
        'title', dp.title,
        'description', dp.description,
        'product_type', dp.product_type,
        'price_coins', dp.price_coins,
        'preview_url', dp.preview_url,
        'created_at', dp.created_at,
        'page', jsonb_build_object(
          'id', bp.id,
          'slug', bp.slug,
          'name', bp.name,
          'logo_url', bp.logo_url
        )
      ) AS offer_json
    FROM public.business_page_digital_products dp
    JOIN public.business_pages bp ON bp.id = dp.page_id
    WHERE dp.target_buyer_user_id = v_uid
      AND dp.visibility = 'custom_client'
      AND dp.is_active = true
      AND bp.is_active = true
      AND NOT EXISTS (
        SELECT 1 FROM public.business_page_digital_orders o
        WHERE o.product_id = dp.id
          AND o.buyer_user_id = v_uid
          AND o.status = 'completed'
      )
  ) c;

  RETURN jsonb_build_object(
    'success', true,
    'purchases', v_purchases,
    'custom_offers', v_custom_offers
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.compute_creator_tier_commission(bigint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_business_page_digital_products(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_digital_product(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_business_page_digital_product(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_business_page_digital_product(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_digital_purchases() TO authenticated;

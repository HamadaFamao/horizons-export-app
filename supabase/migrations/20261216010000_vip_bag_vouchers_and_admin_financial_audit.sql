-- ============================================================================
-- VIP Duplicate-Subscription Safety (Bag Vouchers), Multi-Gateway Fulfillment
-- Parity, and Admin Payment Search + Detailed User Financial Audit
-- ============================================================================

-- 1. User VIP Vouchers table (stores unactivated VIP passes inside the user's Bag)
CREATE TABLE IF NOT EXISTS public.user_vip_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  buyer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  plan_key text NOT NULL,
  plan_name text NOT NULL,
  tier_number integer NOT NULL CHECK (tier_number BETWEEN 1 AND 5),
  duration_days integer NOT NULL CHECK (duration_days > 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'activated', 'expired')),
  source text NOT NULL DEFAULT 'purchase',
  source_ref text,
  payment_order_id uuid REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  gift_message text,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_vip_vouchers_user_status
  ON public.user_vip_vouchers (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_vip_vouchers_order
  ON public.user_vip_vouchers (payment_order_id)
  WHERE payment_order_id IS NOT NULL;

ALTER TABLE public.user_vip_vouchers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_vip_vouchers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_vip_vouchers TO authenticated;
GRANT ALL ON TABLE public.user_vip_vouchers TO service_role;

DROP POLICY IF EXISTS user_vip_vouchers_select_own ON public.user_vip_vouchers;
CREATE POLICY user_vip_vouchers_select_own
  ON public.user_vip_vouchers
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR famo_private.can_manage_economy(auth.uid()));

-- 2. Private helper: activate immediately if user has NO active VIP, otherwise stash safely in Bag
CREATE OR REPLACE FUNCTION famo_private.grant_or_stash_vip_purchase(
  p_target_user_id uuid,
  p_buyer_user_id uuid,
  p_tier integer,
  p_days integer,
  p_plan_key text,
  p_plan_name text,
  p_source text,
  p_source_ref text,
  p_payment_order_id uuid DEFAULT NULL,
  p_gift_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_prof record;
  v_has_active boolean := false;
  v_resolved_plan_name text;
  v_voucher_id uuid;
  v_vip_res jsonb;
BEGIN
  IF p_target_user_id IS NULL OR p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 5 OR p_days IS NULL OR p_days <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_purchase_args' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('vip_entitlement:' || p_target_user_id::text));

  SELECT id, is_vip, vip_number, vip_until
  INTO v_prof
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
    NULLIF(btrim(p_plan_name), ''),
    (SELECT name_en FROM public.vip_plan_catalog WHERE plan_key = btrim(COALESCE(p_plan_key, '')) LIMIT 1),
    NULLIF(btrim(p_plan_key), ''),
    CASE p_tier
      WHEN 1 THEN 'Spark Week'
      WHEN 2 THEN 'VIP Silver'
      WHEN 3 THEN 'VIP Gold'
      WHEN 4 THEN 'VIP Platinum'
      ELSE 'VIP Diamond Elite'
    END
  )
  INTO v_resolved_plan_name;

  v_has_active := (
    COALESCE(v_prof.is_vip, false)
    AND v_prof.vip_until IS NOT NULL
    AND v_prof.vip_until > now()
    AND COALESCE(v_prof.vip_number, 0) > 0
  );

  IF v_has_active THEN
    INSERT INTO public.user_vip_vouchers (
      user_id,
      buyer_user_id,
      plan_key,
      plan_name,
      tier_number,
      duration_days,
      status,
      source,
      source_ref,
      payment_order_id,
      gift_message
    )
    VALUES (
      p_target_user_id,
      p_buyer_user_id,
      COALESCE(NULLIF(btrim(p_plan_key), ''), 'vip-tier-' || p_tier::text),
      v_resolved_plan_name,
      p_tier,
      p_days,
      'available',
      COALESCE(NULLIF(btrim(p_source), ''), 'purchase'),
      NULLIF(btrim(p_source_ref), ''),
      p_payment_order_id,
      NULLIF(left(btrim(COALESCE(p_gift_message, '')), 180), '')
    )
    RETURNING id INTO v_voucher_id;

    RETURN jsonb_build_object(
      'stashed_in_bag', true,
      'voucher_id', v_voucher_id,
      'tier', p_tier,
      'vip_until', v_prof.vip_until,
      'duration_days', p_days,
      'plan_key', COALESCE(NULLIF(btrim(p_plan_key), ''), 'vip-tier-' || p_tier::text),
      'plan_name', v_resolved_plan_name,
      'current_vip_tier', v_prof.vip_number,
      'current_vip_until', v_prof.vip_until
    );
  END IF;

  v_vip_res := famo_private.apply_vip_entitlement(
    p_target_user_id,
    p_tier,
    p_days,
    p_plan_key,
    p_source_ref
  );

  RETURN v_vip_res || jsonb_build_object(
    'stashed_in_bag', false,
    'voucher_id', NULL,
    'duration_days', p_days,
    'plan_key', COALESCE(NULLIF(btrim(p_plan_key), ''), 'vip-tier-' || p_tier::text),
    'plan_name', v_resolved_plan_name
  );
END;
$$;

REVOKE ALL ON FUNCTION famo_private.grant_or_stash_vip_purchase(uuid, uuid, integer, integer, text, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.grant_or_stash_vip_purchase(uuid, uuid, integer, integer, text, text, text, text, uuid, text) TO service_role;

-- 3. Update Stripe / provider-agnostic fulfillment to stash duplicate VIP into Bag safely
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

-- 4. Update PayPal fulfillment with the same VIP duplicate-subscription Bag protection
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
SET search_path = public, famo_private, pg_temp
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
      'duration_days', v_order.store_duration_days,
      'stashed_in_bag', COALESCE((v_order.metadata->>'stashed_in_bag')::boolean, false),
      'voucher_id', v_order.metadata->>'voucher_id',
      'plan_name', v_order.metadata->>'plan_name'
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

    IF COALESCE(v_order.coins_to_credit, 0) > 0 THEN
      PERFORM public.process_referral_commission_on_recharge(
        COALESCE(v_order.buyer_user_id, v_order.recipient_user_id),
        v_order.coins_to_credit,
        'paypal_coin_pack',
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
        'paypal_vip_bonus_coins',
        v_order.coins_to_credit,
        0,
        'PayPal VIP Bonus Coins (' || v_order.item_key || '): +' || v_order.coins_to_credit::text || ' Coins',
        jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'provider', 'paypal')
      );
    END IF;

    v_vip_res := famo_private.grant_or_stash_vip_purchase(
      v_order.recipient_user_id,
      v_order.buyer_user_id,
      v_order.vip_tier,
      v_order.vip_days,
      v_order.item_key,
      NULL,
      'paypal',
      'paypal:' || v_clean_cap,
      v_order.id,
      v_order.gift_message
    );

    v_stashed_in_bag := COALESCE((v_vip_res->>'stashed_in_bag')::boolean, false);
    v_voucher_id := NULLIF(v_vip_res->>'voucher_id', '')::uuid;
    v_vip_plan_name := COALESCE(NULLIF(v_vip_res->>'plan_name', ''), v_order.item_key);

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_vip_gift' ELSE 'paypal_vip_purchase' END,
      0,
      0,
      CASE
        WHEN v_is_gift AND v_stashed_in_bag THEN
          'PayPal VIP Gift (' || v_vip_plan_name || ') saved to Bag for #' || COALESCE(v_recipient_profile_id::text, '')
        WHEN v_is_gift THEN
          'PayPal Gift: ' || v_vip_plan_name || ' for #' || COALESCE(v_recipient_profile_id::text, '')
        WHEN v_stashed_in_bag THEN
          'PayPal VIP Pass (' || v_vip_plan_name || ', ' || v_order.vip_days::text || 'd) saved safely in Bag ($' || v_order.amount_usd::text || ')'
        ELSE
          'PayPal VIP Subscription: ' || v_vip_plan_name || ' ($' || v_order.amount_usd::text || ')'
      END,
      jsonb_strip_nulls(jsonb_build_object(
        'payment_order_id', v_order.id,
        'capture_id', v_clean_cap,
        'amount_usd', v_order.amount_usd,
        'provider', 'paypal',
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
          'Your ' || v_vip_plan_name || ' (' || v_order.vip_days::text || ' days) pass via PayPal was saved safely inside your Bag because you already have an active VIP subscription. Open your Bag anytime to activate it.'
        ELSE
          'Your ' || v_vip_plan_name || ' membership is now active for ' || v_order.vip_days::text || ' days via PayPal.'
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

REVOKE ALL ON FUNCTION public.service_fulfill_paypal_order(uuid, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_fulfill_paypal_order(uuid, text, text, numeric, text, jsonb) TO service_role;

-- 5. Update Wallet Coins VIP purchase/gift RPC to stash duplicate VIP into Bag safely
CREATE OR REPLACE FUNCTION public.purchase_or_gift_vip_with_coins(
  p_plan_key text,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_message text DEFAULT NULL,
  p_expected_coins integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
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
  v_stashed_in_bag boolean := false;
  v_voucher_id uuid := NULL;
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

  v_vip_res := famo_private.grant_or_stash_vip_purchase(
    v_target_uid,
    v_buyer_uid,
    v_plan.tier_number,
    v_plan.duration_days,
    v_plan.plan_key,
    v_plan.name_en,
    'coins',
    'coins:' || v_buyer_uid::text || ':' || extract(epoch from clock_timestamp())::bigint::text,
    NULL,
    v_note
  );

  v_stashed_in_bag := COALESCE((v_vip_res->>'stashed_in_bag')::boolean, false);
  v_voucher_id := NULLIF(v_vip_res->>'voucher_id', '')::uuid;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_buyer_uid,
    CASE WHEN v_is_gift THEN 'vip_gift_purchase' ELSE 'vip_purchase' END,
    -v_plan.price_coins,
    0,
    CASE
      WHEN v_is_gift AND v_stashed_in_bag THEN
        'Gifted ' || v_plan.name_en || ' (saved to Bag) for #' || v_target_profile_id::text
      WHEN v_is_gift THEN
        'Gifted ' || v_plan.name_en || ' to #' || v_target_profile_id::text
      WHEN v_stashed_in_bag THEN
        'Purchased ' || v_plan.name_en || ' (' || v_plan.duration_days::text || 'd) with Coins — saved safely in Bag'
      ELSE
        'Activated ' || v_plan.name_en || ' with Wallet Coins'
    END,
    jsonb_strip_nulls(jsonb_build_object(
      'plan_key', v_plan.plan_key,
      'tier', v_plan.tier_number,
      'recipient_id', v_target_uid,
      'recipient_profile_id', v_target_profile_id,
      'stashed_in_bag', v_stashed_in_bag,
      'voucher_id', v_voucher_id
    ))
  );

  IF v_is_gift THEN
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'vip',
      CASE WHEN v_stashed_in_bag THEN 'VIP Gift Saved in Your Bag' ELSE 'VIP Membership Gift Received' END,
      CASE WHEN v_stashed_in_bag THEN
        v_buyer_name || ' gifted you ' || v_plan.name_en || ' (' || v_plan.duration_days::text || ' days). Saved safely in your Bag because you already have an active VIP.' || COALESCE(' Note: ' || v_note, '')
      ELSE
        v_buyer_name || ' gifted you ' || v_plan.name_en || ' (' || v_plan.duration_days::text || ' days).' || COALESCE(' Note: ' || v_note, '')
      END
    );
  ELSE
    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_target_uid,
      'admin_system',
      'vip',
      CASE WHEN v_stashed_in_bag THEN 'VIP Pass Saved Safely in Your Bag' ELSE 'VIP Membership Activated' END,
      CASE WHEN v_stashed_in_bag THEN
        'Your ' || v_plan.name_en || ' (' || v_plan.duration_days::text || ' days) pass was saved safely inside your Bag because you already have an active VIP. Open your Bag anytime to activate it.'
      ELSE
        'Your ' || v_plan.name_en || ' membership is now active for ' || v_plan.duration_days::text || ' days.'
      END
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_gift', v_is_gift,
    'plan_key', v_plan.plan_key,
    'plan_name', v_plan.name_en,
    'duration_days', v_plan.duration_days,
    'tier', (v_vip_res->>'tier')::integer,
    'vip_until', v_vip_res->>'vip_until',
    'coins_spent', v_plan.price_coins,
    'coins_after', v_wallet.coins - v_plan.price_coins,
    'recipient_name', v_target_name,
    'recipient_profile_id', v_target_profile_id,
    'stashed_in_bag', v_stashed_in_bag,
    'voucher_id', v_voucher_id,
    'current_vip_tier', v_vip_res->'current_vip_tier',
    'current_vip_until', v_vip_res->'current_vip_until'
  );
END;
$$;

-- 6. User Bag VIP Vouchers RPCs
CREATE OR REPLACE FUNCTION public.get_my_vip_vouchers()
RETURNS SETOF public.user_vip_vouchers
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT *
  FROM public.user_vip_vouchers
  WHERE user_id = auth.uid()
  ORDER BY (status = 'available') DESC, created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_vip_vouchers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_vip_vouchers() TO authenticated;

CREATE OR REPLACE FUNCTION public.activate_my_vip_voucher(p_voucher_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_voucher public.user_vip_vouchers%ROWTYPE;
  v_prof record;
  v_has_active boolean := false;
  v_rem_days integer := 0;
  v_displaced_id uuid := NULL;
  v_displaced_name text;
  v_vip_res jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('vip_entitlement:' || v_uid::text));

  SELECT * INTO v_voucher
  FROM public.user_vip_vouchers
  WHERE id = p_voucher_id
    AND user_id = v_uid
    AND status = 'available'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'voucher_not_available');
  END IF;

  SELECT id, is_vip, vip_number, vip_until
  INTO v_prof
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_has_active := (
    COALESCE(v_prof.is_vip, false)
    AND v_prof.vip_until IS NOT NULL
    AND v_prof.vip_until > now()
    AND COALESCE(v_prof.vip_number, 0) > 0
  );

  -- Never overwrite or cheat higher active tier days
  IF v_has_active AND v_prof.vip_number > v_voucher.tier_number THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'higher_vip_active',
      'current_tier', v_prof.vip_number,
      'current_vip_until', v_prof.vip_until,
      'voucher_tier', v_voucher.tier_number,
      'voucher_plan_name', v_voucher.plan_name
    );
  END IF;

  -- Upgrading from a lower active tier: preserve remaining whole days as a Bag voucher first,
  -- then reset vip_until so the higher tier receives strictly its own duration_days.
  IF v_has_active AND v_prof.vip_number < v_voucher.tier_number THEN
    v_rem_days := GREATEST(0, floor(extract(epoch FROM (v_prof.vip_until - now())) / 86400)::integer);
    IF v_rem_days >= 1 THEN
      v_displaced_name := CASE v_prof.vip_number
        WHEN 1 THEN 'Spark Week'
        WHEN 2 THEN 'VIP Silver'
        WHEN 3 THEN 'VIP Gold'
        WHEN 4 THEN 'VIP Platinum'
        ELSE 'VIP Diamond Elite'
      END;

      INSERT INTO public.user_vip_vouchers (
        user_id,
        buyer_user_id,
        plan_key,
        plan_name,
        tier_number,
        duration_days,
        status,
        source,
        source_ref
      )
      VALUES (
        v_uid,
        v_uid,
        'vip-tier-' || v_prof.vip_number::text,
        v_displaced_name,
        v_prof.vip_number,
        v_rem_days,
        'available',
        'displaced_remaining',
        'replaced_by:' || v_voucher.id::text
      )
      RETURNING id INTO v_displaced_id;
    END IF;

    PERFORM set_config('famo.trusted_vip_mutation', 'true', true);
    UPDATE public.profiles
    SET vip_until = now() - interval '1 second'
    WHERE id = v_uid;
  END IF;

  v_vip_res := famo_private.apply_vip_entitlement(
    v_uid,
    v_voucher.tier_number,
    v_voucher.duration_days,
    v_voucher.plan_key,
    'bag_voucher:' || v_voucher.id::text
  );

  UPDATE public.user_vip_vouchers
  SET status = 'activated',
      activated_at = now()
  WHERE id = v_voucher.id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_uid,
    'vip_voucher_activated',
    0,
    0,
    'Activated VIP Voucher from Bag: ' || v_voucher.plan_name || ' (' || v_voucher.duration_days::text || 'd)',
    jsonb_strip_nulls(jsonb_build_object(
      'voucher_id', v_voucher.id,
      'plan_key', v_voucher.plan_key,
      'tier', v_voucher.tier_number,
      'duration_days', v_voucher.duration_days,
      'displaced_voucher_id', v_displaced_id,
      'displaced_days', NULLIF(v_rem_days, 0)
    ))
  );

  PERFORM famo_private.send_official_system_notification(
    NULL,
    v_uid,
    'admin_system',
    'vip',
    'VIP Voucher Activated',
    'Your ' || v_voucher.plan_name || ' (' || v_voucher.duration_days::text || ' days) pass from your Bag is now active!'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'voucher_id', v_voucher.id,
    'plan_key', v_voucher.plan_key,
    'plan_name', v_voucher.plan_name,
    'tier', (v_vip_res->>'tier')::integer,
    'vip_until', v_vip_res->>'vip_until',
    'displaced_voucher_id', v_displaced_id,
    'displaced_days', v_rem_days
  );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_my_vip_voucher(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_my_vip_voucher(uuid) TO authenticated;

-- 7. Upgrade Admin Payment Orders List with Search & Filter support
DROP FUNCTION IF EXISTS public.admin_list_payment_orders(integer);

CREATE OR REPLACE FUNCTION public.admin_list_payment_orders(
  p_limit integer DEFAULT 100,
  p_search text DEFAULT NULL,
  p_provider text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_user_id uuid DEFAULT NULL
)
RETURNS TABLE(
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
  completed_at timestamp with time zone,
  created_at timestamp with time zone,
  buyer_avatar_url text,
  recipient_avatar_url text,
  buyer_email text,
  recipient_email text,
  stashed_in_bag boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_clean_digits text := NULLIF(regexp_replace(COALESCE(p_search, ''), '[^0-9]', '', 'g'), '');
  v_provider text := NULLIF(lower(btrim(COALESCE(p_provider, ''))), '');
  v_status text := NULLIF(lower(btrim(COALESCE(p_status, ''))), '');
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
    o.created_at,
    bp.avatar_url,
    rp.avatar_url,
    bu.email::text,
    ru.email::text,
    COALESCE((o.metadata->>'stashed_in_bag')::boolean, false)
  FROM public.payment_orders o
  LEFT JOIN public.profiles bp ON bp.id = o.buyer_user_id
  LEFT JOIN public.profiles rp ON rp.id = o.recipient_user_id
  LEFT JOIN auth.users bu ON bu.id = o.buyer_user_id
  LEFT JOIN auth.users ru ON ru.id = o.recipient_user_id
  WHERE (p_user_id IS NULL OR o.buyer_user_id = p_user_id OR o.recipient_user_id = p_user_id)
    AND (v_provider IS NULL OR v_provider = 'all' OR lower(COALESCE(o.provider, '')) = v_provider)
    AND (v_status IS NULL OR v_status = 'all' OR lower(COALESCE(o.status, '')) = v_status)
    AND (
      v_search IS NULL
      OR bp.name ILIKE '%' || v_search || '%'
      OR rp.name ILIKE '%' || v_search || '%'
      OR bu.email::text ILIKE '%' || v_search || '%'
      OR ru.email::text ILIKE '%' || v_search || '%'
      OR o.item_key ILIKE '%' || v_search || '%'
      OR COALESCE(o.provider_order_id, '') ILIKE '%' || v_search || '%'
      OR COALESCE(o.provider_capture_id, '') ILIKE '%' || v_search || '%'
      OR o.id::text ILIKE '%' || v_search || '%'
      OR (v_clean_digits IS NOT NULL AND (
        bp.profile_id::text = v_clean_digits OR rp.profile_id::text = v_clean_digits
      ))
    )
  ORDER BY o.created_at DESC
  LIMIT least(250, greatest(1, COALESCE(p_limit, 100)));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_payment_orders(integer, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_payment_orders(integer, text, text, text, uuid) TO authenticated;

-- 8. Admin Detailed User Financial & Spending Audit RPC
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

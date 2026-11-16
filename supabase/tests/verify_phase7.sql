BEGIN;

DO $verify7$
DECLARE
  v_admin uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_admin_sid uuid := gen_random_uuid();
  v_user_a uuid := gen_random_uuid();
  v_sid_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_sid_b uuid := gen_random_uuid();
  v_exp bigint := extract(epoch FROM (now() + interval '1 hour'))::bigint;
  v_a_pid bigint;
  v_b_pid bigint;

  v_res jsonb;
  v_inv jsonb;
  v_coins_a integer;
  v_gems_a integer;
  v_coins_b integer;
  v_cnt integer;
  v_award_id uuid;
  v_rev text;
  v_order_id uuid;
  v_agent_bal integer;
  v_failed_as_expected boolean;
BEGIN
  -- 0. Create synthetic test users & active sessions
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_user_a, 'p7_a_' || v_user_a::text || '@test.famo', false, false),
    (v_user_b, 'p7_b_' || v_user_b::text || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id, not_after)
  VALUES
    (v_admin_sid, v_admin, now() + interval '1 hour'),
    (v_sid_a, v_user_a, now() + interval '1 hour'),
    (v_sid_b, v_user_b, now() + interval '1 hour');

  INSERT INTO auth.refresh_tokens (instance_id, token, user_id, revoked, session_id)
  VALUES
    ('00000000-0000-0000-0000-000000000000'::uuid, 'p7_tok_adm_' || gen_random_uuid()::text, v_admin::text, false, v_admin_sid),
    ('00000000-0000-0000-0000-000000000000'::uuid, 'p7_tok_a_' || gen_random_uuid()::text, v_user_a::text, false, v_sid_a),
    ('00000000-0000-0000-0000-000000000000'::uuid, 'p7_tok_b_' || gen_random_uuid()::text, v_user_b::text, false, v_sid_b);

  INSERT INTO public.profiles (id, name, avatar_url, verified, is_blocked)
  VALUES
    (v_user_a, 'Phase7 Buyer A', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200', false, false),
    (v_user_b, 'Phase7 Friend B', 'https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=200', false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    avatar_url = EXCLUDED.avatar_url,
    verified = false,
    is_blocked = false;

  SELECT profile_id INTO v_a_pid FROM public.profiles WHERE id = v_user_a;
  SELECT profile_id INTO v_b_pid FROM public.profiles WHERE id = v_user_b;

  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES
    (v_user_a, 80000, 5000, 1, 0),
    (v_user_b, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO UPDATE SET
    coins = EXCLUDED.coins,
    gems = EXCLUDED.gems;

  -- ==========================================================================
  -- TEST 1: Economy Config, Anti-Arbitrage Hard Cap & 60% Gem Conversion
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.admin_save_economy_gateway_settings(800, 1000, 5, false, 'live', '', NULL);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 1 failed: setting gems_to_coins_per_1000 = 800 should be rejected by anti-arbitrage guard';
  END IF;

  v_res := public.admin_save_economy_gateway_settings(600, 1000, 5, false, 'sandbox', 'sb_client_id_test', 'sb_secret_test');
  IF COALESCE((v_res->>'gems_to_coins_per_1000')::int, 0) <> 600 OR NOT COALESCE((v_res->>'has_paypal_secret')::boolean, false) THEN
    RAISE EXCEPTION 'TEST 1 failed: gateway save mismatch -> %', v_res;
  END IF;

  -- Switch to User A
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_res := public.convert_gems_to_coins(1000);
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'coins_added')::int <> 600 THEN
    RAISE EXCEPTION 'TEST 1 failed: expected 1000 gems -> 600 coins, got %', v_res;
  END IF;

  SELECT coins, gems INTO v_coins_a, v_gems_a FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins_a <> 80600 OR v_gems_a <> 4000 THEN
    RAISE EXCEPTION 'TEST 1 failed: unexpected wallet balances coins=% gems=%', v_coins_a, v_gems_a;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.get_wallet_activity(v_user_a) WHERE activity_type = 'gems_to_coins';
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'TEST 1 failed: expected 1 gems_to_coins row in get_wallet_activity, got %', v_cnt;
  END IF;

  -- ==========================================================================
  -- TEST 2: Retail Coin Packs & Calibrated Wholesale Packages
  -- ==========================================================================
  SELECT count(*) INTO v_cnt FROM public.coin_packages WHERE is_active = true AND base_coins = (price_usd * 1000)::integer;
  IF v_cnt < 6 THEN
    RAISE EXCEPTION 'TEST 2 failed: expected 6 calibrated coin_packages, found %', v_cnt;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.recharge_packages WHERE base_coins = (price_usd * 1000)::integer AND is_active = true;
  IF v_cnt < 8 THEN
    RAISE EXCEPTION 'TEST 2 failed: expected 8 calibrated wholesale recharge_packages, found %', v_cnt;
  END IF;

  -- ==========================================================================
  -- TEST 3: Self VIP Purchase with Coins + Guard + Progressive Store VIP Unlock
  -- ==========================================================================
  v_failed_as_expected := false;
  BEGIN
    UPDATE public.profiles SET is_vip = true, vip_number = 5, plan = 'vip' WHERE id = v_user_a;
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 3 failed: direct client VIP update should be blocked';
  END IF;

  v_res := public.purchase_or_gift_vip_with_coins('vip-gold-monthly', NULL, NULL);
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'tier')::int <> 3 THEN
    RAISE EXCEPTION 'TEST 3 failed: VIP Gold activation failed -> %', v_res;
  END IF;

  IF famo_private.resolve_active_vip_tier(v_user_a) <> 3 OR famo_private.vip_ai_monthly_quota(3) <> 10 THEN
    RAISE EXCEPTION 'TEST 3 failed: active VIP tier or AI quota mismatch';
  END IF;

  v_inv := public.cosmetic_inventory_read();
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_inv->'items') x
    WHERE x->>'name' = 'Royal Mark' AND (x->>'available')::boolean = true
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_inv->'items') x
    WHERE x->>'name' = 'Royal Airship'
  ) THEN
    RAISE EXCEPTION 'TEST 3 failed: progressive VIP cosmetic entitlement mismatch -> %', v_inv;
  END IF;

  -- ==========================================================================
  -- TEST 4: Gift VIP Diamond Elite to Friend + Vehicle Slot Equip
  -- ==========================================================================
  v_res := public.purchase_or_gift_vip_with_coins('vip-diamond-elite-monthly', v_b_pid, 'Happy Birthday!');
  IF NOT COALESCE((v_res->>'is_gift')::boolean, false) OR (v_res->>'tier')::int <> 5 THEN
    RAISE EXCEPTION 'TEST 4 failed: VIP Diamond Elite gift failed -> %', v_res;
  END IF;

  -- Switch to User B
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  v_inv := public.cosmetic_inventory_read();
  v_rev := v_inv->>'revision';
  SELECT (x->>'award_id')::uuid INTO v_award_id
  FROM jsonb_array_elements(v_inv->'items') x
  WHERE x->>'slot' = 'vehicle' AND x->>'name' = 'Royal Airship'
  LIMIT 1;

  IF v_award_id IS NULL THEN
    RAISE EXCEPTION 'TEST 4 failed: User B did not receive VIP Royal Airship vehicle -> %', v_inv;
  END IF;

  v_inv := public.cosmetic_inventory_equip('vehicle', v_award_id, v_rev);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_inv->'items') x
    WHERE (x->>'award_id')::uuid = v_award_id AND (x->>'equipped')::boolean = true
  ) THEN
    RAISE EXCEPTION 'TEST 4 failed: equipping VIP vehicle failed -> %', v_inv;
  END IF;

  -- ==========================================================================
  -- TEST 5: Store Cosmetic & Vehicle Purchase + Duplicate Check + Gift
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_res := public.purchase_or_gift_store_cosmetic('famo-aurora-coupe-v1', NULL, NULL);
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'slot') <> 'vehicle' THEN
    RAISE EXCEPTION 'TEST 5 failed: Store vehicle purchase failed -> %', v_res;
  END IF;

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.purchase_or_gift_store_cosmetic('famo-aurora-coupe-v1', NULL, NULL);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 5 failed: duplicate Store purchase should be blocked';
  END IF;

  v_res := public.purchase_or_gift_store_cosmetic('famo-aurora-v1', v_b_pid, 'Enjoy the frame!');
  IF NOT COALESCE((v_res->>'is_gift')::boolean, false) THEN
    RAISE EXCEPTION 'TEST 5 failed: Store gift to friend failed -> %', v_res;
  END IF;

  -- ==========================================================================
  -- TEST 6: Wallet Coin Transfer Gifting (5% Fee)
  -- ==========================================================================
  SELECT coins INTO v_coins_a FROM public.wallets WHERE user_id = v_user_a;
  v_res := public.gift_wallet_coins_to_user(v_b_pid, 1000, 'For your stream');
  IF (v_res->>'total_debited')::int <> 1050 THEN
    RAISE EXCEPTION 'TEST 6 failed: expected total_debited 1050, got %', v_res;
  END IF;
  SELECT coins INTO v_coins_b FROM public.wallets WHERE user_id = v_user_b;
  IF v_coins_b <> 1000 THEN
    RAISE EXCEPTION 'TEST 6 failed: expected User B to receive 1000 Coins, got %', v_coins_b;
  END IF;

  -- ==========================================================================
  -- TEST 7: Service-Role PayPal Order Fulfillment & Idempotency (All 4 Kinds)
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

  -- 7A: coin_pack idempotency
  INSERT INTO public.payment_orders (
    buyer_user_id, recipient_user_id, order_kind, item_key, amount_usd, currency, coins_to_credit, provider_order_id
  )
  VALUES (v_user_a, v_user_b, 'coin_pack', 'pack_10', 10.00, 'USD', 10800, 'PP_ORDER_COIN_' || gen_random_uuid()::text)
  RETURNING id INTO v_order_id;

  v_res := public.service_fulfill_paypal_order(v_order_id, NULL, 'PP_CAP_1_' || gen_random_uuid()::text, 10.00, 'USD', '{}'::jsonb);
  IF NOT COALESCE((v_res->>'ok')::boolean, false) OR COALESCE((v_res->>'already_completed')::boolean, true) THEN
    RAISE EXCEPTION 'TEST 7A failed: first fulfill error -> %', v_res;
  END IF;

  -- Duplicate call must be 100% idempotent
  v_res := public.service_fulfill_paypal_order(v_order_id, NULL, 'PP_CAP_DUP', 10.00, 'USD', '{}'::jsonb);
  IF NOT COALESCE((v_res->>'already_completed')::boolean, false) THEN
    RAISE EXCEPTION 'TEST 7A failed: second fulfill call did not return already_completed -> %', v_res;
  END IF;

  SELECT coins INTO v_coins_b FROM public.wallets WHERE user_id = v_user_b;
  IF v_coins_b <> 11800 THEN
    RAISE EXCEPTION 'TEST 7A failed: expected User B balance 11800 (1000 + 10800), got %', v_coins_b;
  END IF;

  -- 7B: agent_package wholesale purchase
  INSERT INTO public.recharge_agents (user_id, profile_id, name, country_code, is_active)
  VALUES (v_user_a, v_a_pid, 'Test Country Agent', 'SA', true)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.payment_orders (
    buyer_user_id, recipient_user_id, order_kind, item_key, amount_usd, currency, coins_to_credit, agent_package_id, provider_order_id
  )
  VALUES (v_user_a, v_user_a, 'agent_package', '4', 1000.00, 'USD', 1100000, 4, 'PP_ORDER_AGENT_' || gen_random_uuid()::text)
  RETURNING id INTO v_order_id;

  v_res := public.service_fulfill_paypal_order(v_order_id, NULL, 'PP_CAP_AGENT_' || gen_random_uuid()::text, 1000.00, 'USD', '{}'::jsonb);
  SELECT public.get_recharge_agent_available_balance(v_user_a) INTO v_agent_bal;
  IF v_agent_bal < 1100000 THEN
    RAISE EXCEPTION 'TEST 7B failed: expected wholesale agent balance >= 1100000, got %', v_agent_bal;
  END IF;

  -- ==========================================================================
  -- TEST 8: Admin VIP Directory, Extend, & Revoke (Preserving Store Gifts)
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  SELECT count(*) INTO v_cnt FROM public.admin_list_vip_subscribers(v_b_pid::text);
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'TEST 8 failed: User B not found in admin_list_vip_subscribers';
  END IF;

  v_res := public.admin_manage_vip_subscription(v_user_b, 'revoke', NULL, NULL);
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST 8 failed: admin revoke failed';
  END IF;

  IF famo_private.resolve_active_vip_tier(v_user_b) <> 0 THEN
    RAISE EXCEPTION 'TEST 8 failed: User B VIP tier not cleared after revoke';
  END IF;

  -- Verify VIP entitlement revoked while permanent Store gift remains!
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_inv := public.cosmetic_inventory_read();
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_inv->'items') x
    WHERE x->>'name' = 'Royal Airship' AND (x->>'available')::boolean = true
  ) OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_inv->'items') x
    WHERE x->>'name' = 'Aurora' AND (x->>'available')::boolean = true
  ) THEN
    RAISE EXCEPTION 'TEST 8 failed: expected VIP items revoked while permanent Store gift Aurora remains -> %', v_inv;
  END IF;

  -- ==========================================================================
  -- TEST 9: Defense-in-Depth Direct Wallet Update Rejection under role authenticated
  -- ==========================================================================
  v_failed_as_expected := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    UPDATE public.wallets SET coins = 99999999 WHERE user_id = v_user_b;
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  RESET ROLE;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 9 failed: direct UPDATE on public.wallets should fail as authenticated';
  END IF;

  -- ==========================================================================
  -- TEST 10: Service-Role PayPal Order Rejects Invalid/Empty Capture or Null Provider Order
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);

  INSERT INTO public.payment_orders (
    buyer_user_id, recipient_user_id, order_kind, item_key, amount_usd, currency, coins_to_credit, provider_order_id
  )
  VALUES (v_user_a, v_user_b, 'coin_pack', 'pack_1', 1.00, 'USD', 1000, NULL)
  RETURNING id INTO v_order_id;

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.service_fulfill_paypal_order(v_order_id, NULL, 'short', 1.00, 'USD', '{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 10A failed: short capture ID should be rejected';
  END IF;

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.service_fulfill_paypal_order(v_order_id, NULL, 'PP_VALID_CAP_12345', 1.00, 'USD', '{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 10B failed: NULL provider_order_id should be rejected';
  END IF;

  -- ==========================================================================
  -- TEST 11: Coin Purchase RPCs Reject Mismatched p_expected_coins
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'exp', v_exp, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.purchase_or_gift_vip_with_coins('spark-week', NULL, NULL, 1);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 11A failed: mismatched p_expected_coins on VIP RPC should be rejected';
  END IF;

  v_failed_as_expected := false;
  BEGIN
    PERFORM public.purchase_or_gift_store_cosmetic('famo-rose-voice-v1', NULL, NULL, 1);
  EXCEPTION WHEN OTHERS THEN
    v_failed_as_expected := true;
  END;
  IF NOT v_failed_as_expected THEN
    RAISE EXCEPTION 'TEST 11B failed: mismatched p_expected_coins on Store RPC should be rejected';
  END IF;

  -- ==========================================================================
  -- TEST 12: Round 4 — Name/#ID Lookup, Custom Coin Order Fulfillment, Business Share
  -- ==========================================================================
  DECLARE
    v_bp_id uuid;
    v_lookup_arr jsonb;
    v_coins_before integer;
    v_coins_after integer;
  BEGIN
    -- 12A: Public gift recipient search by Name & #Profile ID
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'exp', v_exp, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

    v_lookup_arr := public.search_gift_recipients('Phase7 Friend B');
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_lookup_arr) x
      WHERE (x->>'profile_id')::bigint = v_b_pid
    ) THEN
      RAISE EXCEPTION 'TEST 12A failed: search_gift_recipients by name missed User B -> %', v_lookup_arr;
    END IF;

    v_lookup_arr := public.search_gift_recipients('#' || v_b_pid::text);
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_lookup_arr) x
      WHERE (x->>'profile_id')::bigint = v_b_pid
    ) THEN
      RAISE EXCEPTION 'TEST 12A failed: search_gift_recipients by #ID missed User B -> %', v_lookup_arr;
    END IF;

    -- 12B: Admin universal user lookup by Name & #Profile ID
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'exp', v_exp, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

    v_lookup_arr := public.admin_search_users_lookup('Phase7 Friend B');
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_lookup_arr) x
      WHERE (x->>'id')::uuid = v_user_b AND (x->>'profile_id')::bigint = v_b_pid
    ) THEN
      RAISE EXCEPTION 'TEST 12B failed: admin_search_users_lookup by name missed User B -> %', v_lookup_arr;
    END IF;

    v_lookup_arr := public.admin_search_users_lookup('#' || v_b_pid::text);
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_lookup_arr) x
      WHERE (x->>'id')::uuid = v_user_b AND (x->>'profile_id')::bigint = v_b_pid
    ) THEN
      RAISE EXCEPTION 'TEST 12B failed: admin_search_users_lookup by #ID missed User B -> %', v_lookup_arr;
    END IF;

    -- 12C: Business Page native chat share validation & preview RPC
    IF NOT famo_private.shared_content_valid(
      jsonb_build_object('version', '1', 'kind', 'business', 'id', v_user_a::text)
    ) THEN
      RAISE EXCEPTION 'TEST 12C failed: shared_content_valid rejected business kind';
    END IF;

    INSERT INTO public.business_pages (owner_user_id, name, slug, category, is_active)
    VALUES (v_user_a, 'Test Share Cafe', 'test-share-cafe-' || substr(v_user_a::text, 1, 8), 'restaurant_cafe', true)
    RETURNING id INTO v_bp_id;

    v_res := public.get_shared_content('business', v_bp_id::text);
    IF NOT COALESCE((v_res->>'available')::boolean, false)
       OR v_res->>'title' <> 'Test Share Cafe' THEN
      RAISE EXCEPTION 'TEST 12C failed: get_shared_content(business) unexpected -> %', v_res;
    END IF;

    -- 12D: Custom Coin Pack order fulfillment (+2,500 Coins for $2.50 USD)
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    SELECT coins INTO v_coins_before FROM public.wallets WHERE user_id = v_user_b;

    INSERT INTO public.payment_orders (
      buyer_user_id, recipient_user_id, order_kind, item_key, amount_usd, currency, coins_to_credit, provider_order_id
    )
    VALUES (v_user_a, v_user_b, 'coin_pack', 'custom', 2.50, 'USD', 2500, 'PP_ORDER_CUSTOM_' || gen_random_uuid()::text)
    RETURNING id INTO v_order_id;

    v_res := public.service_fulfill_paypal_order(
      v_order_id,
      NULL,
      'PP_CAP_CUSTOM_' || gen_random_uuid()::text,
      2.50,
      'USD',
      '{}'::jsonb
    );
    IF NOT COALESCE((v_res->>'ok')::boolean, false) THEN
      RAISE EXCEPTION 'TEST 12D failed: custom coin fulfillment error -> %', v_res;
    END IF;

    SELECT coins INTO v_coins_after FROM public.wallets WHERE user_id = v_user_b;
    IF v_coins_after <> v_coins_before + 2500 THEN
      RAISE EXCEPTION 'TEST 12D failed: expected +2500 Coins (before=%, after=%)', v_coins_before, v_coins_after;
    END IF;
  END;

  RAISE NOTICE 'ALL PHASE 7 VERIFICATION TESTS (TEST 1..TEST 12) PASSED';
END
$verify7$;

ROLLBACK;

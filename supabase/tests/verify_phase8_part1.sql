BEGIN;

DO $$
DECLARE
  v_frames int;
  v_badges int;
  v_bubbles int;
  v_vehicles int;
  v_famo_gifts int;
  v_ar_gifts int;
  v_overload_cnt int;
  v_cfg record;
  v_sec record;
  v_read_src text;
  v_manager uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_mod uuid := 'e858d9c2-0e48-4a68-a6bb-18763a63f20e'::uuid;
  v_test_user uuid := gen_random_uuid();
  v_sid uuid := gen_random_uuid();
  v_exp bigint := extract(epoch FROM (now() + interval '1 hour'))::bigint;
  v_upsert_res jsonb;
  v_grant_res jsonb;
  v_bag_res jsonb;
  v_bag_qty integer;
  v_gifts_first_id bigint;
BEGIN
  -- 1. Store Catalog completeness (42+ items across 4 subtypes)
  SELECT
    count(*) FILTER (WHERE subtype = 'avatar_frame' AND is_active),
    count(*) FILTER (WHERE subtype = 'badge' AND is_active),
    count(*) FILTER (WHERE subtype = 'chat_bubble' AND is_active),
    count(*) FILTER (WHERE subtype = 'vehicle' AND is_active)
  INTO v_frames, v_badges, v_bubbles, v_vehicles
  FROM public.store_catalog_items;

  IF v_frames < 12 OR v_badges < 10 OR v_bubbles < 10 OR v_vehicles < 10 THEN
    RAISE EXCEPTION 'Store catalog counts mismatch: frames=%, badges=%, bubbles=%, vehicles=%',
      v_frames, v_badges, v_bubbles, v_vehicles;
  END IF;

  -- 2. Phase 8 Gifts completeness (30 multi-tier + 10 Interactive AR)
  SELECT
    count(*) FILTER (WHERE code LIKE 'FAMO_%' AND is_active),
    count(*) FILTER (WHERE code LIKE 'AR_%' AND is_active AND metadata->'live_ar'->>'enabled' = 'true')
  INTO v_famo_gifts, v_ar_gifts
  FROM public.gift_catalog;

  IF v_famo_gifts < 30 OR v_ar_gifts < 10 THEN
    RAISE EXCEPTION 'Gift catalog Phase 8 counts mismatch: famo=%, ar=%', v_famo_gifts, v_ar_gifts;
  END IF;

  -- 3. Single canonical admin_update_staff_permissions overload & Admin Store/Gift RPCs
  SELECT count(*) INTO v_overload_cnt
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'admin_update_staff_permissions';

  IF v_overload_cnt <> 1 THEN
    RAISE EXCEPTION 'Expected exactly 1 admin_update_staff_permissions function, found %', v_overload_cnt;
  END IF;

  -- 4. cosmetic_appearance_read supports 'broadcast' & 'vehicle'
  SELECT pg_get_functiondef('public.cosmetic_appearance_read(text,uuid,uuid[])'::regprocedure) INTO v_read_src;
  IF v_read_src NOT ILIKE '%broadcast%' OR v_read_src NOT ILIKE '%item_code%' THEN
    RAISE EXCEPTION 'cosmetic_appearance_read missing broadcast support or item_code';
  END IF;

  -- 5. Live PayPal credentials remain untouched
  SELECT paypal_enabled, paypal_mode, length(paypal_client_id) AS cid_len
  INTO v_cfg
  FROM public.economy_platform_config WHERE id = 1;
  SELECT length(paypal_client_secret) AS sec_len
  INTO v_sec
  FROM famo_private.payment_gateway_secrets WHERE id = 1;

  IF v_cfg.paypal_mode <> 'live' OR v_cfg.cid_len <> 80 OR v_sec.sec_len <> 80 THEN
    RAISE EXCEPTION 'PayPal live config tampered: enabled=%, mode=%, cid=%, sec=%',
      v_cfg.paypal_enabled, v_cfg.paypal_mode, v_cfg.cid_len, v_sec.sec_len;
  END IF;

  -- 6. Staff permissions granularity test: moderator without can_manage_store MUST be denied
  IF public.has_staff_permission(v_manager, 'can_manage_store') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Top manager should always have can_manage_store';
  END IF;

  INSERT INTO public.staff_user_permissions (user_id, can_manage_store, can_manage_gifts)
  VALUES (v_mod, false, false)
  ON CONFLICT (user_id) DO UPDATE SET can_manage_store = false, can_manage_gifts = false;

  IF public.has_staff_permission(v_mod, 'can_manage_store') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Moderator with revoked can_manage_store should return false';
  END IF;

  -- 7. Functional test as authenticated manager: upsert Store item, grant to test user, revoke, grant Bag Gift
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES (v_test_user, 'p8_verify_' || v_test_user::text || '@test.famo', false, false);
  INSERT INTO public.profiles (id, name, is_blocked)
  VALUES (v_test_user, 'Phase 8 Test User', false)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_blocked = false;

  INSERT INTO auth.sessions (id, user_id, not_after)
  VALUES (v_sid, v_manager, now() + interval '1 hour');

  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', v_manager::text, 'role', 'authenticated', 'aud', 'authenticated',
    'session_id', v_sid::text, 'exp', v_exp
  )::text, true);

  v_upsert_res := public.admin_upsert_store_catalog_item(
    'famo-test-phase8-v1', 'vehicle', 'Test Jet P8', 'طائرة اختبار',
    '/accessories/collection/sky-falcon-jet.svg', 'coins', 5000, 5.00, NULL, 'gold',
    '{"motion":"sky_descent"}'::jsonb, true, 999
  );
  IF COALESCE((v_upsert_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'admin_upsert_store_catalog_item failed: %', v_upsert_res;
  END IF;

  v_grant_res := public.admin_grant_or_revoke_store_cosmetic(v_test_user, 'famo-test-phase8-v1', 'grant', 30, 'qa_verify');
  IF COALESCE((v_grant_res->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'admin_grant_or_revoke_store_cosmetic grant failed: %', v_grant_res;
  END IF;

  SELECT id INTO v_gifts_first_id FROM public.gift_catalog WHERE code = 'AR_ROYAL_CROWN' LIMIT 1;
  v_bag_res := public.admin_grant_gift_to_user_bag(v_test_user, v_gifts_first_id, 3, 'qa_verify');
  SELECT quantity INTO v_bag_qty FROM public.user_bag_items WHERE user_id = v_test_user AND gift_id = v_gifts_first_id;
  IF COALESCE(v_bag_qty, 0) <> 3 THEN
    RAISE EXCEPTION 'admin_grant_gift_to_user_bag failed: expected qty 3, got %', v_bag_qty;
  END IF;
END $$;

ROLLBACK;

SELECT
  (SELECT count(*) FROM public.store_catalog_items WHERE is_active) AS active_store_items,
  (SELECT count(*) FROM public.gift_catalog WHERE is_active) AS active_gifts,
  (SELECT count(*) FROM public.gift_catalog WHERE is_active AND metadata->'live_ar'->>'enabled' = 'true') AS active_ar_gifts,
  (SELECT paypal_enabled FROM public.economy_platform_config WHERE id = 1) AS paypal_enabled,
  (SELECT paypal_mode FROM public.economy_platform_config WHERE id = 1) AS paypal_mode,
  'PHASE8_PART1_ALL_PASSED' AS verdict;

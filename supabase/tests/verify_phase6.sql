BEGIN;

DO $verify$
DECLARE
  v_admin uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_admin_sid uuid := gen_random_uuid();
  v_user_a uuid := gen_random_uuid();
  v_sid_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_sid_b uuid := gen_random_uuid();
  v_solo uuid := gen_random_uuid();
  v_sid_solo uuid := gen_random_uuid();

  v_comm_audio uuid := '853a388d-ba6b-4602-9b35-686cd86c0eff'::uuid;
  v_noncomm_audio uuid;
  v_storage_host text;
  v_media_url text;
  v_page_id uuid;
  v_kyc_id uuid;
  v_fam_req_id uuid;
  v_agency_id uuid;
  v_camp1 uuid;
  v_camp2 uuid;
  v_cards jsonb;
  v_res jsonb;
  v_coins integer;
  v_gems integer;
  v_hold integer;
  v_vid_post_id bigint;
  v_vid_ids bigint[] := '{}';
  i integer;
  v_pid bigint;
  v_grp_req_id bigint;
  v_item_state text;
  v_other_users integer;
BEGIN
  -- 0. Synthetic users & sessions (rolled back at end of transaction)
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_user_a, 'p6_a_' || v_user_a::text || '@test.famo', false, false),
    (v_user_b, 'p6_b_' || v_user_b::text || '@test.famo', false, false),
    (v_solo, 'p6_s_' || v_solo::text || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id)
  VALUES
    (v_admin_sid, v_admin),
    (v_sid_a, v_user_a),
    (v_sid_b, v_user_b),
    (v_sid_solo, v_solo);

  INSERT INTO public.profiles (id, name, avatar_url, verified, is_blocked)
  VALUES
    (v_user_a, 'Phase6 User A', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200', false, false),
    (v_user_b, 'Phase6 User B', 'https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=200', false, false),
    (v_solo, 'Phase6 Solo User', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200', false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    avatar_url = EXCLUDED.avatar_url,
    verified = false,
    is_blocked = false;

  PERFORM public.ensure_wallet(v_user_a);
  PERFORM public.ensure_wallet(v_user_b);
  PERFORM public.ensure_wallet(v_solo);

  -- ============================================================================
  -- TEST 1: Business Page category vs verification + Commercial Audio Gate
  -- ============================================================================
  SELECT COALESCE((SELECT value FROM public.app_settings WHERE key = 'post_storage_public_host'), 'wymywyrdahtahkfxxkkt.supabase.co')
  INTO v_storage_host;

  INSERT INTO public.platform_audio_tracks (
    title, audio_url, license_type, visibility, allowed_in_posts, allowed_for_commercial, is_active, is_muted_dmca
  )
  VALUES (
    'Phase6 NonCommercial Track',
    'https://example.com/noncomm_' || gen_random_uuid()::text || '.mp3',
    'royalty_free', 'global', true, false, true, false
  )
  RETURNING id INTO v_noncomm_audio;

  INSERT INTO storage.objects (bucket_id, name, owner, metadata)
  VALUES (
    'posts',
    v_user_a::text || '/phase6-biz-test.jpg',
    v_user_a,
    '{"size":2048,"mimetype":"image/jpeg"}'::jsonb
  );
  v_media_url := 'https://' || v_storage_host || '/storage/v1/object/public/posts/' || v_user_a::text || '/phase6-biz-test.jpg';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_res := public.save_business_page(jsonb_build_object(
    'name', 'Nordic Test Roastery',
    'category', 'restaurant_cafe',
    'is_verified', true,
    'country_code', 'SA'
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST1_FAIL save_business_page: %', v_res;
  END IF;
  v_page_id := (v_res->'page'->>'id')::uuid;
  IF (v_res->'page'->>'category') <> 'restaurant_cafe' OR COALESCE((v_res->'page'->>'is_verified')::boolean, true) <> false THEN
    RAISE EXCEPTION 'TEST1_FAIL category/verified separation failed: %', v_res->'page';
  END IF;

  v_res := public.create_post(
    p_type => 'photo',
    p_caption => 'Commercial audio rejection test',
    p_media_url => v_media_url,
    p_thumbnail_url => v_media_url,
    p_visibility => 'public',
    p_audio_track_id => v_noncomm_audio,
    p_business_page_id => v_page_id
  );
  IF COALESCE((v_res->>'success')::boolean, true) OR v_res->>'error' <> 'audio_not_commercial' THEN
    RAISE EXCEPTION 'TEST1_FAIL expected audio_not_commercial, got %', v_res;
  END IF;

  v_res := public.create_post(
    p_type => 'photo',
    p_caption => 'Commercial audio success test',
    p_media_url => v_media_url,
    p_thumbnail_url => v_media_url,
    p_visibility => 'public',
    p_audio_track_id => v_comm_audio,
    p_business_page_id => v_page_id
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST1_FAIL expected commercial post success, got %', v_res;
  END IF;
  RAISE NOTICE 'PASS TEST 1: Business Page category/verified separation & commercial audio enforcement';

  -- ============================================================================
  -- TEST 2: KYC Live-Camera Gate + 1Y Subscription Escrow (4500) + 100% Auto-Refund + Approval
  -- ============================================================================
  UPDATE public.wallets SET coins = 20000 WHERE user_id = v_user_a;

  v_res := public.submit_kyc_verification_request(jsonb_build_object(
    'target_type', 'user',
    'full_legal_name', 'User A Legal',
    'document_type', 'national_id',
    'document_country', 'SA',
    'document_front_path', v_user_a::text || '/front.jpg',
    'live_selfie_with_id_path', v_user_a::text || '/selfie.jpg',
    'capture_metadata', jsonb_build_object('captured_via', 'gallery_upload')
  ));
  IF v_res->>'error' <> 'live_camera_capture_required' THEN
    RAISE EXCEPTION 'TEST2_FAIL expected live_camera_capture_required, got %', v_res;
  END IF;

  v_res := public.submit_kyc_verification_request(jsonb_build_object(
    'target_type', 'user',
    'plan_id', '1y',
    'full_legal_name', 'User A Legal',
    'document_type', 'national_id',
    'document_country', 'SA',
    'document_front_path', v_user_a::text || '/front.jpg',
    'live_selfie_with_id_path', v_user_a::text || '/selfie.jpg',
    'capture_metadata', jsonb_build_object('captured_via', 'famo_live_camera')
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 4500 THEN
    RAISE EXCEPTION 'TEST2_FAIL live KYC submit failed: %', v_res;
  END IF;
  v_kyc_id := (v_res->>'request_id')::uuid;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 15500 THEN
    RAISE EXCEPTION 'TEST2_FAIL expected 15500 coins after KYC escrow, got %', v_coins;
  END IF;

  -- Admin rejects KYC -> 100% auto-refund
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  v_res := public.admin_review_kyc_request(v_kyc_id, 'rejected', 'blurry photo');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST2_FAIL KYC reject failed: %', v_res;
  END IF;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 20000 THEN
    RAISE EXCEPTION 'TEST2_FAIL expected 20000 coins after KYC refund, got %', v_coins;
  END IF;

  -- Re-submit & Approve
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_res := public.submit_kyc_verification_request(jsonb_build_object(
    'target_type', 'user',
    'plan_id', '1y',
    'full_legal_name', 'User A Legal',
    'document_type', 'national_id',
    'document_country', 'SA',
    'document_front_path', v_user_a::text || '/front2.jpg',
    'live_selfie_with_id_path', v_user_a::text || '/selfie2.jpg',
    'capture_metadata', jsonb_build_object('captured_via', 'famo_live_camera')
  ));
  v_kyc_id := (v_res->>'request_id')::uuid;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_kyc_request(v_kyc_id, 'approved', 'verified ok');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST2_FAIL KYC approve failed: %', v_res;
  END IF;
  IF NOT COALESCE((SELECT verified FROM public.profiles WHERE id = v_user_a), false) THEN
    RAISE EXCEPTION 'TEST2_FAIL profile verified not set true';
  END IF;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 15500 THEN
    RAISE EXCEPTION 'TEST2_FAIL expected 15500 coins after KYC approve, got %', v_coins;
  END IF;
  RAISE NOTICE 'PASS TEST 2: KYC Live Camera gate, 100%% auto-refund on rejection & verification approval';

  -- ============================================================================
  -- TEST 3: Verified-only Self-Serve Family Creation + Escrow + Refund + Approve
  -- ============================================================================
  UPDATE public.wallets SET coins = 10000 WHERE user_id = v_user_b;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  v_res := public.submit_family_creation_request('Unverified Tribe', 'Blocked desc', 'SA', NULL);
  IF v_res->>'error' <> 'kyc_verification_required' THEN
    RAISE EXCEPTION 'TEST3_FAIL expected kyc_verification_required, got %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_res := public.submit_family_creation_request('Temp Reject Family', 'Will refund', 'SA', NULL);
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 5000 THEN
    RAISE EXCEPTION 'TEST3_FAIL verified family submit failed: %', v_res;
  END IF;
  v_fam_req_id := (v_res->>'request_id')::uuid;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 10500 THEN
    RAISE EXCEPTION 'TEST3_FAIL expected 10500 coins after family escrow, got %', v_coins;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_family_creation_request(v_fam_req_id, 'rejected', 'test refund');
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 15500 THEN
    RAISE EXCEPTION 'TEST3_FAIL expected 15500 coins after family reject refund, got %', v_coins;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_res := public.submit_family_creation_request('Royal Verified Family', 'Approved family', 'SA', NULL);
  v_fam_req_id := (v_res->>'request_id')::uuid;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_family_creation_request(v_fam_req_id, 'approved', 'welcome leader');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST3_FAIL family approve failed: %', v_res;
  END IF;
  v_agency_id := (v_res->>'agency_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.agencies WHERE id = v_agency_id AND owner_user_id = v_user_a AND is_active = true) THEN
    RAISE EXCEPTION 'TEST3_FAIL created agency missing for owner';
  END IF;
  RAISE NOTICE 'PASS TEST 3: KYC-gated Family Creation, 5000 Coin escrow, 100%% refund & agency activation';

  -- ============================================================================
  -- TEST 4: Self-Serve Ads Center + Geo Pricing + Refund + Bundle + AdSense Dormancy
  -- ============================================================================
  UPDATE public.wallets SET coins = 50000 WHERE user_id = v_user_a;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  v_res := public.create_ad_campaign(jsonb_build_object(
    'format', 'carousel_shelf',
    'title', 'Too Few Cards',
    'business_page_id', v_page_id,
    'geo_scope', 'single_country',
    'duration_days', 1,
    'cards', jsonb_build_array(jsonb_build_object('image_url', 'https://example.com/1.jpg', 'title', 'One'))
  ));
  IF v_res->>'error' <> 'carousel_requires_2_to_6_cards' THEN
    RAISE EXCEPTION 'TEST4_FAIL expected carousel_requires_2_to_6_cards, got %', v_res;
  END IF;

  v_cards := jsonb_build_array(
    jsonb_build_object('image_url', 'https://example.com/1.jpg', 'title', 'Card 1', 'cta_label', 'Open', 'cta_target', '/business'),
    jsonb_build_object('image_url', 'https://example.com/2.jpg', 'title', 'Card 2', 'cta_label', 'Open', 'cta_target', '/business')
  );
  v_res := public.create_ad_campaign(jsonb_build_object(
    'format', 'carousel_shelf',
    'title', 'Multi Country Reject Refund',
    'business_page_id', v_page_id,
    'geo_scope', 'multi_country',
    'target_countries', jsonb_build_array('SA', 'AE'),
    'duration_days', 2,
    'cards', v_cards
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'total_cost_coins')::int <> 11200 THEN
    RAISE EXCEPTION 'TEST4_FAIL expected 11200 coins quote, got %', v_res;
  END IF;
  v_camp1 := (v_res->>'campaign_id')::uuid;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 38800 THEN
    RAISE EXCEPTION 'TEST4_FAIL expected 38800 coins after ad escrow, got %', v_coins;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_ad_campaign(v_camp1, 'rejected', 'test refund');
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 50000 THEN
    RAISE EXCEPTION 'TEST4_FAIL expected 50000 coins after ad reject refund, got %', v_coins;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_res := public.create_ad_campaign(jsonb_build_object(
    'format', 'carousel_shelf',
    'title', 'Global Approved Carousel',
    'business_page_id', v_page_id,
    'geo_scope', 'global',
    'duration_days', 1,
    'cards', v_cards
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'total_cost_coins')::int <> 7200 THEN
    RAISE EXCEPTION 'TEST4_FAIL expected 7200 global quote, got %', v_res;
  END IF;
  v_camp2 := (v_res->>'campaign_id')::uuid;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_ad_campaign(v_camp2, 'active', 'approved live');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST4_FAIL admin_review_ad_campaign active failed: %', v_res;
  END IF;

  v_res := public.get_active_ads_bundle('SA');
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_res->'carousel_shelves') el WHERE (el->>'id')::uuid = v_camp2
  ) THEN
    RAISE EXCEPTION 'TEST4_FAIL approved carousel missing from get_active_ads_bundle';
  END IF;
  IF COALESCE((v_res->'adsense'->>'enabled')::boolean, true) <> false
     OR (v_res->'adsense'->>'publisher_id') <> 'ca-pub-3507071828588353' THEN
    RAISE EXCEPTION 'TEST4_FAIL AdSense dormant config mismatch: %', v_res->'adsense';
  END IF;
  RAISE NOTICE 'PASS TEST 4: Self-Serve Ads validation, geo multiplier, 100%% refund, active bundle & dormant AdSense';

  -- ============================================================================
  -- TEST 5: Creator 3-Stage Monetization, Gift-Box Gating & Video View Rewards
  -- ============================================================================
  IF public.can_user_receive_post_gifts(v_user_b) OR public.can_user_receive_profile_gifts(v_user_b) THEN
    RAISE EXCEPTION 'TEST5_FAIL new creator should not have gift boxes unlocked';
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_res := public.claim_creator_video_view_rewards();
  IF v_res->>'error' <> 'tier2_video_monetization_locked' THEN
    RAISE EXCEPTION 'TEST5_FAIL expected tier2_video_monetization_locked, got %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM public.admin_set_creator_monetization_override(v_user_b, true, true, false, 'unlock tier 1+2');

  IF NOT public.can_user_receive_post_gifts(v_user_b) OR public.can_user_receive_profile_gifts(v_user_b) THEN
    RAISE EXCEPTION 'TEST5_FAIL expected tier1=true, tier3=false after override';
  END IF;

  SELECT count(*)::int INTO v_other_users FROM auth.users WHERE id <> v_user_b;
  FOR i IN 1..GREATEST(15, ceil(1020.0 / GREATEST(v_other_users, 1))::int) LOOP
    INSERT INTO public.posts (user_id, type, caption, media_url, is_public, visibility, is_active, moderation_status)
    VALUES (v_user_b, 'video', 'Creator video #' || i, 'https://example.com/v_' || i || '.mp4', true, 'public', true, 'approved')
    RETURNING id INTO v_pid;
    v_vid_ids := array_append(v_vid_ids, v_pid);
  END LOOP;
  v_vid_post_id := v_vid_ids[1];

  INSERT INTO public.post_views (post_id, user_id, watch_ms, completed, view_count)
  SELECT p_id, u.id, 5000, true, 1
  FROM unnest(v_vid_ids) AS p_id
  CROSS JOIN (SELECT id FROM auth.users WHERE id <> v_user_b) AS u
  LIMIT 1010;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_res := public.claim_creator_video_view_rewards();
  IF NOT COALESCE((v_res->>'success')::boolean, false)
     OR (v_res->>'views_settled')::bigint <> 1000
     OR (v_res->>'gems_awarded')::int <> 200 THEN
    RAISE EXCEPTION 'TEST5_FAIL expected 1000 views / 200 gems claimed, got %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  PERFORM public.admin_set_creator_monetization_override(v_user_b, true, true, true, 'unlock tier 3');
  IF NOT public.can_user_receive_profile_gifts(v_user_b) THEN
    RAISE EXCEPTION 'TEST5_FAIL expected profile gifts true after tier 3 override';
  END IF;
  RAISE NOTICE 'PASS TEST 5: Creator 3-stage gift gating & 200 Gems / 1000 qualified video view rewards';

  -- ============================================================================
  -- TEST 6 & 7: Unified $100 Minimum, post_gifts 20% Commission, Pooled Family & Reset
  -- ============================================================================
  INSERT INTO public.agency_withdrawal_overrides (agency_user_id, enabled, starts_at, ends_at, reason, created_by)
  VALUES (v_solo, true, now() - interval '1 hour', now() + interval '1 hour', 'phase6 test', v_admin);

  UPDATE public.wallets SET gems = 100000, gems_on_hold = 0 WHERE user_id = v_solo;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_solo, 'session_id', v_sid_solo, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_solo::text, true);

  v_res := public.create_gem_withdrawal_request(
    jsonb_build_array(jsonb_build_object('gems', 100000, 'payout_method', 'paypal', 'payout_details', jsonb_build_object('email', 'solo@test.famo'))),
    'solo under 100'
  );
  IF COALESCE((v_res->>'success')::boolean, true) OR v_res->>'error' <> 'minimum_payout_100_usd' THEN
    RAISE EXCEPTION 'TEST6_FAIL expected minimum_payout_100_usd for $65 solo, got %', v_res;
  END IF;

  UPDATE public.wallets SET gems = 150000, gems_on_hold = 0 WHERE user_id = v_solo;
  v_res := public.create_gem_withdrawal_request(
    jsonb_build_array(jsonb_build_object('gems', 150000, 'payout_method', 'paypal', 'payout_details', jsonb_build_object('email', 'solo@test.famo'))),
    'solo 100 ok'
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'payout_usd')::numeric <> 100 THEN
    RAISE EXCEPTION 'TEST6_FAIL expected $100 solo withdrawal success, got %', v_res;
  END IF;

  -- Family Pooling: Member v_user_b joins v_agency_id
  INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method, joined_at)
  VALUES (v_agency_id, v_user_b, 'member', 'agent', now() - interval '5 minutes');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'session_id', v_sid_b, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_res := public.set_my_family_withdrawal_method('self', 'test self');
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR v_res->>'withdrawal_method' <> 'self' THEN
    RAISE EXCEPTION 'TEST7_FAIL set_my_family_withdrawal_method(self) failed: %', v_res;
  END IF;
  v_res := public.set_my_family_withdrawal_method('agent', 'delegate leader');
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR v_res->>'withdrawal_method' <> 'agent' THEN
    RAISE EXCEPTION 'TEST7_FAIL set_my_family_withdrawal_method(agent) failed: %', v_res;
  END IF;

  UPDATE public.wallets SET gems = 100000, gems_on_hold = 0 WHERE user_id = v_user_b;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'session_id', v_sid_a, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_res := public.withdrawal_pricing_preview();
  IF (v_res->>'usd_cents')::bigint <> 6500 OR COALESCE((v_res->>'meets_minimum')::boolean, true) <> false THEN
    RAISE EXCEPTION 'TEST7_FAIL expected $65.00 below min before gift commission, got %', v_res;
  END IF;

  -- Post Gift -> 20% of 350000 = 70000 commission Gems = $35.00 -> Total = $100.00
  INSERT INTO public.post_gifts (post_id, sender_id, gift_id, gems_awarded)
  VALUES (v_vid_post_id, v_solo, 7, 350000);

  v_res := public.withdrawal_pricing_preview();
  IF (v_res->>'leader_commission_gems')::bigint <> 70000
     OR (v_res->>'delegated_members_gems')::bigint <> 100000
     OR (v_res->>'usd_cents')::bigint <> 10000
     OR NOT COALESCE((v_res->>'meets_minimum')::boolean, false) THEN
    RAISE EXCEPTION 'TEST7_FAIL expected pooled $100.00 (70k comm + 100k mem), got %', v_res;
  END IF;

  v_res := public.create_gem_withdrawal_request(
    jsonb_build_array(jsonb_build_object('gems', 170000, 'payout_method', 'recharge_agent', 'recharge_agent_id', 2, 'payout_details', '{}'::jsonb)),
    'pooled 100 family payout'
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'payout_usd')::numeric <> 100 THEN
    RAISE EXCEPTION 'TEST7_FAIL pooled family withdrawal failed: %', v_res;
  END IF;
  v_grp_req_id := (v_res->>'request_id')::bigint;

  SELECT gems, gems_on_hold INTO v_gems, v_hold FROM public.wallets WHERE user_id = v_user_b;
  IF v_gems <> 0 OR v_hold <> 100000 THEN
    RAISE EXCEPTION 'TEST7_FAIL expected delegated member hold=100000, got gems=% hold=%', v_gems, v_hold;
  END IF;
  IF jsonb_array_length(public.get_withdrawal_group_items(v_grp_req_id)) <> 1 THEN
    RAISE EXCEPTION 'TEST7_FAIL expected 1 family_group_withdrawal_items entry';
  END IF;

  -- Admin reset refunds delegated member hold & releases cycle
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_reset_gem_withdrawal_request(v_grp_req_id, 'verify rollback refund');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST7_FAIL admin_reset_gem_withdrawal_request failed: %', v_res;
  END IF;

  SELECT gems, gems_on_hold INTO v_gems, v_hold FROM public.wallets WHERE user_id = v_user_b;
  SELECT state INTO v_item_state FROM public.family_group_withdrawal_items WHERE request_id = v_grp_req_id AND member_user_id = v_user_b;
  IF v_gems <> 100000 OR v_hold <> 0 OR v_item_state <> 'released' THEN
    RAISE EXCEPTION 'TEST7_FAIL reset did not release member hold cleanly: gems=% hold=% state=%', v_gems, v_hold, v_item_state;
  END IF;

  RAISE NOTICE 'PASS TEST 6 & 7: Unified $100 minimum, 20%% post_gifts family commission, pooled payout & clean reset refund';
END $verify$;

DO $verify_p6_refinements$
DECLARE
  v_admin uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_admin_sid uuid := gen_random_uuid();
  v_mod_biz uuid := gen_random_uuid();
  v_sid_mod_biz uuid := gen_random_uuid();
  v_mod_ads uuid := gen_random_uuid();
  v_sid_mod_ads uuid := gen_random_uuid();
  v_p8_owner uuid := gen_random_uuid();
  v_sid_owner uuid := gen_random_uuid();
  v_comm_audio uuid := '853a388d-ba6b-4602-9b35-686cd86c0eff'::uuid;
  v_storage_host text;
  v_media_url text;
  v_bp_id uuid;
  v_bp_verified boolean;
  v_bp_tagline text;
  v_post8_id bigint;
  v_camp8 uuid;
  v_card jsonb;
  v_res jsonb;
  v_agents jsonb;
  v_fam_reqs jsonb;
  v_agent_id bigint;
  v_agent_name text;
  v_live_cnt bigint;
  v_blocked boolean;
BEGIN
  -- 8A. Verify authenticated role can SELECT live_rooms.business_page_id (RoomsLobby 42501 fix)
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_live_cnt FROM (SELECT id, business_page_id FROM public.live_rooms LIMIT 1) t;
  RESET ROLE;

  -- Setup synthetic staff & owner inside transaction
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_mod_biz, 'p8_biz_' || v_mod_biz::text || '@test.famo', false, false),
    (v_mod_ads, 'p8_ads_' || v_mod_ads::text || '@test.famo', false, false),
    (v_p8_owner, 'p8_own_' || v_p8_owner::text || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id)
  VALUES
    (v_admin_sid, v_admin),
    (v_sid_mod_biz, v_mod_biz),
    (v_sid_mod_ads, v_mod_ads),
    (v_sid_owner, v_p8_owner);

  INSERT INTO public.profiles (id, name, avatar_url, staff_role, verified, is_blocked)
  VALUES
    (v_mod_biz, 'Phase8 Biz Moderator', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200', 'moderator', false, false),
    (v_mod_ads, 'Phase8 Ads Moderator', 'https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=200', 'moderator', false, false),
    (v_p8_owner, 'Phase8 Page Owner', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200', NULL, false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    avatar_url = EXCLUDED.avatar_url,
    staff_role = EXCLUDED.staff_role,
    verified = false,
    is_blocked = false;

  PERFORM public.ensure_wallet(v_p8_owner);
  UPDATE public.wallets SET coins = 30000 WHERE user_id = v_p8_owner;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  v_res := public.admin_update_staff_permissions(
    v_mod_biz,
    false, false, false, false, false, false, false, false,
    false, false, false, false, false, false, false, false,
    true, false
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST8_FAIL setup v_mod_biz permissions failed: %', v_res;
  END IF;

  v_res := public.admin_update_staff_permissions(
    v_mod_ads,
    false, false, false, false, false, false, false, false,
    false, false, false, false, false, false, false, false,
    false, true
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST8_FAIL setup v_mod_ads permissions failed: %', v_res;
  END IF;

  -- Owner creates business page + commercial post + promoted_post with external URL
  SELECT COALESCE((SELECT value FROM public.app_settings WHERE key = 'post_storage_public_host'), 'wymywyrdahtahkfxxkkt.supabase.co')
  INTO v_storage_host;

  INSERT INTO storage.objects (bucket_id, name, owner, metadata)
  VALUES ('posts', v_p8_owner::text || '/phase8-promo-url.jpg', v_p8_owner, '{"size":2048,"mimetype":"image/jpeg"}'::jsonb);
  v_media_url := 'https://' || v_storage_host || '/storage/v1/object/public/posts/' || v_p8_owner::text || '/phase8-promo-url.jpg';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_p8_owner, 'session_id', v_sid_owner, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_p8_owner::text, true);

  v_res := public.save_business_page(jsonb_build_object(
    'name', 'Phase8 Artisan Bistro',
    'category', 'restaurant_cafe',
    'country_code', 'SA'
  ));
  v_bp_id := (v_res->'page'->>'id')::uuid;

  v_res := public.create_post(
    p_type => 'photo',
    p_caption => 'Phase8 External URL Promo Post',
    p_media_url => v_media_url,
    p_thumbnail_url => v_media_url,
    p_visibility => 'public',
    p_audio_track_id => v_comm_audio,
    p_business_page_id => v_bp_id
  );
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST8_FAIL create_post failed: %', v_res;
  END IF;
  v_post8_id := COALESCE((v_res->>'post_id')::bigint, (v_res->'post'->>'id')::bigint);

  v_res := public.create_ad_campaign(jsonb_build_object(
    'format', 'promoted_post',
    'title', 'Phase8 Store Link Campaign',
    'business_page_id', v_bp_id,
    'target_post_id', v_post8_id,
    'cta_type', 'url',
    'cta_target', 'https://store.getfamo.example/deal',
    'cta_label', 'Shop Now',
    'geo_scope', 'single_country',
    'target_countries', jsonb_build_array('SA'),
    'duration_days', 2
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST8_FAIL promoted_post create failed: %', v_res;
  END IF;
  v_camp8 := (v_res->>'campaign_id')::uuid;

  -- 8B. Moderator with ONLY can_manage_business_pages
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod_biz, 'session_id', v_sid_mod_biz, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod_biz::text, true);

  IF jsonb_typeof(public.admin_list_business_pages_moderation()) <> 'array' THEN
    RAISE EXCEPTION 'TEST8_FAIL admin_list_business_pages_moderation did not return array';
  END IF;

  v_res := public.admin_moderate_business_page(v_bp_id, jsonb_build_object('tagline', 'Updated tagline', 'is_verified', true));
  SELECT tagline, is_verified INTO v_bp_tagline, v_bp_verified FROM public.business_pages WHERE id = v_bp_id;
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR v_bp_tagline <> 'Updated tagline' OR v_bp_verified <> false THEN
    RAISE EXCEPTION 'TEST8_FAIL moderate_business_page failed or leaked verification: tagline=% verified=%', v_bp_tagline, v_bp_verified;
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.admin_set_verification_badge('business_page', v_bp_id, true, 'should fail');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'TEST8_FAIL can_manage_business_pages moderator was able to call admin_set_verification_badge!';
  END IF;

  -- 8C. Moderator with ONLY can_manage_ads_verification
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod_ads, 'session_id', v_sid_mod_ads, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod_ads::text, true);

  IF jsonb_typeof(public.admin_search_users_for_verification('Phase8')) <> 'array' THEN
    RAISE EXCEPTION 'TEST8_FAIL admin_search_users_for_verification failed';
  END IF;

  v_res := public.admin_set_verification_badge('business_page', v_bp_id, true, 'grant test');
  SELECT is_verified INTO v_bp_verified FROM public.business_pages WHERE id = v_bp_id;
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR v_bp_verified <> true THEN
    RAISE EXCEPTION 'TEST8_FAIL grant verification badge failed: verified=%', v_bp_verified;
  END IF;

  v_res := public.admin_set_verification_badge('business_page', v_bp_id, false, 'revoke test');
  SELECT is_verified INTO v_bp_verified FROM public.business_pages WHERE id = v_bp_id;
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR v_bp_verified <> false THEN
    RAISE EXCEPTION 'TEST8_FAIL revoke verification badge failed: verified=%', v_bp_verified;
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.admin_moderate_business_page(v_bp_id, jsonb_build_object('tagline', 'should fail'));
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'TEST8_FAIL can_manage_ads_verification moderator was able to call admin_moderate_business_page!';
  END IF;

  v_res := public.admin_review_ad_campaign(v_camp8, 'active', 'approved url cta');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST8_FAIL approve promoted_post failed: %', v_res;
  END IF;

  v_card := famo_private.p4_post_card(v_post8_id, v_p8_owner);
  IF v_card->'promotion'->>'cta_target' <> 'https://store.getfamo.example/deal'
     OR v_card->'promotion'->>'cta_label' <> 'Shop Now' THEN
    RAISE EXCEPTION 'TEST8_FAIL p4_post_card missing promotion external cta_target/cta_label: %', v_card->'promotion';
  END IF;

  -- 8D. Admin Family Requests & Recharge Agents RPCs
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  v_fam_reqs := public.admin_list_family_creation_requests();
  v_agents := public.admin_list_recharge_agents();
  IF jsonb_typeof(v_fam_reqs) <> 'array' OR jsonb_typeof(v_agents) <> 'array' THEN
    RAISE EXCEPTION 'TEST8_FAIL family requests or recharge agents did not return JSON array';
  END IF;
  IF jsonb_array_length(v_agents) > 0 THEN
    v_agent_id := (v_agents->0->>'id')::bigint;
    v_agent_name := COALESCE(v_agents->0->>'name', 'Agent');
    v_res := public.admin_update_recharge_agent(v_agent_id, v_agent_name, 'SA', '+966500000000', true);
    IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
      RAISE EXCEPTION 'TEST8_FAIL admin_update_recharge_agent failed: %', v_res;
    END IF;
  END IF;

  RAISE NOTICE 'PASS TEST 8: live_rooms grants, split permissions isolation, badges, family/recharge RPCs & promoted_post URL CTA';
END $verify_p6_refinements$;

DO $verify_p6_round3$
DECLARE
  v_mod_store uuid := gen_random_uuid();
  v_mod_nostore uuid := gen_random_uuid();
  v_owner9 uuid := gen_random_uuid();
  v_sid_store uuid := gen_random_uuid();
  v_sid_nostore uuid := gen_random_uuid();
  v_sid_owner9 uuid := gen_random_uuid();
  v_owner9_pid bigint;
  v_bp9 uuid;
  v_comm9 uuid := gen_random_uuid();
  v_noncomm9 uuid := gen_random_uuid();
  v_moment_ok bigint;
  v_moment_noncomm bigint;
  v_res jsonb;
  v_posts jsonb;
  v_vis jsonb;
  v_blocked boolean;
  v_mgr_bad int;
BEGIN
  -- 9A. Assert ALL existing managers/admins in v_staff_users have the new permissions true
  SELECT count(*) INTO v_mgr_bad
  FROM public.v_staff_users
  WHERE staff_role IN ('manager', 'admin', 'super_admin')
    AND (
      NOT COALESCE(can_manage_business_pages, false)
      OR NOT COALESCE(can_manage_ads_verification, false)
      OR NOT COALESCE(can_manage_store, false)
    );
  IF v_mgr_bad > 0 THEN
    RAISE EXCEPTION 'TEST9_FAIL % manager/admin row(s) missing Phase 6 sidebar permissions in v_staff_users', v_mgr_bad;
  END IF;

  -- Synthetic staff & owner users inside rolled-back test
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_mod_store, 'p9_store_' || replace(v_mod_store::text, '-', '') || '@test.famo', false, false),
    (v_mod_nostore, 'p9_nostore_' || replace(v_mod_nostore::text, '-', '') || '@test.famo', false, false),
    (v_owner9, 'p9_owner_' || replace(v_owner9::text, '-', '') || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id)
  VALUES
    (v_sid_store, v_mod_store),
    (v_sid_nostore, v_mod_nostore),
    (v_sid_owner9, v_owner9);

  INSERT INTO public.profiles (id, name, avatar_url, staff_role, verified, is_blocked)
  VALUES
    (v_mod_store, 'StoreMod9', 'https://example.com/av9s.jpg', 'moderator', false, false),
    (v_mod_nostore, 'NoStoreMod9', 'https://example.com/av9n.jpg', 'moderator', false, false),
    (v_owner9, 'BizOwner9', 'https://example.com/av9o.jpg', NULL, false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    avatar_url = EXCLUDED.avatar_url,
    staff_role = EXCLUDED.staff_role,
    verified = false,
    is_blocked = false;

  PERFORM public.ensure_wallet(v_owner9);
  SELECT profile_id INTO v_owner9_pid FROM public.profiles WHERE id = v_owner9;

  INSERT INTO public.staff_user_permissions (user_id, can_manage_store)
  VALUES
    (v_mod_store, true),
    (v_mod_nostore, false)
  ON CONFLICT (user_id) DO UPDATE SET can_manage_store = EXCLUDED.can_manage_store;

  -- 9B. Test Store permission isolation & recipient lookup
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod_store, 'session_id', v_sid_store, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod_store::text, true);

  v_res := public.premium_id_read('admin');
  IF jsonb_typeof(v_res) <> 'array' THEN
    RAISE EXCEPTION 'TEST9_FAIL store moderator premium_id_read(admin) did not return array: %', v_res;
  END IF;

  v_res := public.admin_store_find_recipient(v_owner9_pid);
  IF jsonb_typeof(v_res) <> 'array' OR jsonb_array_length(v_res) <> 1 OR (v_res->0->>'user_uuid')::uuid <> v_owner9 THEN
    RAISE EXCEPTION 'TEST9_FAIL admin_store_find_recipient failed: %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod_nostore, 'session_id', v_sid_nostore, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod_nostore::text, true);

  v_blocked := false;
  BEGIN
    PERFORM public.premium_id_read('admin');
  EXCEPTION WHEN OTHERS THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'TEST9_FAIL moderator without can_manage_store was able to call premium_id_read(admin)!';
  END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.admin_store_find_recipient(v_owner9_pid);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'TEST9_FAIL moderator without can_manage_store was able to call admin_store_find_recipient!';
  END IF;

  -- 9C. Test Business Page Moment attachment + commercial audio guard
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner9, 'session_id', v_sid_owner9, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_owner9::text, true);

  v_res := public.save_business_page(jsonb_build_object(
    'name', 'Round3 Moment Studio',
    'category', 'store',
    'country_code', 'SA'
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST9_FAIL save_business_page failed: %', v_res;
  END IF;
  v_bp9 := (v_res->'page'->>'id')::uuid;

  INSERT INTO public.platform_audio_tracks (
    id, title, audio_url, license_type, visibility, allowed_in_posts, allowed_for_commercial, is_active, is_muted_dmca
  )
  VALUES
    (v_comm9, 'R3 Commercial', 'https://example.com/c9.mp3', 'royalty_free', 'global', true, true, true, false),
    (v_noncomm9, 'R3 Personal Only', 'https://example.com/nc9.mp3', 'royalty_free', 'global', true, false, true, false);

  INSERT INTO public.posts (user_id, type, content_kind, caption, media_url, thumbnail_url, is_public, visibility, is_active, moderation_status, audio_track_id)
  VALUES (v_owner9, 'video', 'moment', 'Page Moment #1', 'https://example.com/m9.mp4', 'https://example.com/m9.jpg', true, 'public', true, 'approved', v_comm9)
  RETURNING id INTO v_moment_ok;

  INSERT INTO public.posts (user_id, type, content_kind, caption, media_url, thumbnail_url, is_public, visibility, is_active, moderation_status, audio_track_id)
  VALUES (v_owner9, 'video', 'moment', 'Blocked Non-Commercial Moment', 'https://example.com/m9b.mp4', 'https://example.com/m9b.jpg', true, 'public', true, 'approved', v_noncomm9)
  RETURNING id INTO v_moment_noncomm;

  v_res := public.attach_post_business_page(v_moment_ok, v_bp9);
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST9_FAIL attach_post_business_page failed on valid Moment: %', v_res;
  END IF;

  v_res := public.attach_post_business_page(v_moment_noncomm, v_bp9);
  IF COALESCE((v_res->>'success')::boolean, true) OR v_res->>'error' <> 'audio_not_commercial' THEN
    RAISE EXCEPTION 'TEST9_FAIL expected audio_not_commercial on non-commercial Moment, got %', v_res;
  END IF;

  v_posts := public.list_business_page_posts(v_bp9, 24);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_posts) p
    WHERE (p->>'id')::bigint = v_moment_ok AND p->>'content_kind' = 'moment'
  ) THEN
    RAISE EXCEPTION 'TEST9_FAIL list_business_page_posts did not return attached Moment with content_kind=moment: %', v_posts;
  END IF;

  -- 9D. Assert Visual Content home.explore includes Famo Business Pages card
  IF NOT EXISTS (
    SELECT 1 FROM famo_private.visual_items
    WHERE import_key = 'bootstrap:home.explore:business' AND phase = 'Published' AND visible = true
  ) THEN
    RAISE EXCEPTION 'TEST9_FAIL bootstrap:home.explore:business missing or not Published';
  END IF;

  v_vis := public.visual_content('home.explore');
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(v_vis->'items', v_vis)) el
    WHERE el->>'key' = 'business' AND el->>'destination' = '/business'
  ) THEN
    RAISE EXCEPTION 'TEST9_FAIL visual_content(home.explore) missing business card: %', v_vis;
  END IF;

  RAISE NOTICE 'PASS TEST 9: v_staff_users managers, can_manage_store RPC gating, Moment business attachment & Visual Content business card';
END $verify_p6_round3$;

DO $verify_p6_round4$
DECLARE
  v_admin uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_admin_sid uuid := gen_random_uuid();
  v_user10 uuid := gen_random_uuid();
  v_sid10 uuid := gen_random_uuid();
  v_follower10 uuid := gen_random_uuid();
  v_sid_fol10 uuid := gen_random_uuid();
  v_q jsonb;
  v_res jsonb;
  v_kyc_id uuid;
  v_bp10_followed uuid;
  v_bp10_unfollowed uuid;
  v_until_1 timestamptz;
  v_until_2 timestamptz;
  v_coins integer;
  v_view_verif boolean;
  v_auth_verif boolean;
  v_list jsonb;
  v_sys_msgs jsonb;
  v_bad_actor_notifs integer;
  v_has_msg_col boolean;
BEGIN
  -- 10A. Subscription Quotes (1m / 1y -25% / 2y -35% / 3y -45%)
  v_q := public.compute_kyc_plan_quote('user', '1m');
  IF (v_q->>'fee_coins')::int <> 500 THEN RAISE EXCEPTION 'TEST10_FAIL user 1m expected 500, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('user', '1y');
  IF (v_q->>'fee_coins')::int <> 4500 THEN RAISE EXCEPTION 'TEST10_FAIL user 1y expected 4500, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('user', '2y');
  IF (v_q->>'fee_coins')::int <> 7800 THEN RAISE EXCEPTION 'TEST10_FAIL user 2y expected 7800, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('user', '3y');
  IF (v_q->>'fee_coins')::int <> 9900 THEN RAISE EXCEPTION 'TEST10_FAIL user 3y expected 9900, got %', v_q; END IF;

  v_q := public.compute_kyc_plan_quote('business_page', '1m');
  IF (v_q->>'fee_coins')::int <> 1500 THEN RAISE EXCEPTION 'TEST10_FAIL bp 1m expected 1500, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('business_page', '1y');
  IF (v_q->>'fee_coins')::int <> 13500 THEN RAISE EXCEPTION 'TEST10_FAIL bp 1y expected 13500, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('business_page', '2y');
  IF (v_q->>'fee_coins')::int <> 23400 THEN RAISE EXCEPTION 'TEST10_FAIL bp 2y expected 23400, got %', v_q; END IF;
  v_q := public.compute_kyc_plan_quote('business_page', '3y');
  IF (v_q->>'fee_coins')::int <> 29700 THEN RAISE EXCEPTION 'TEST10_FAIL bp 3y expected 29700, got %', v_q; END IF;

  -- Setup synthetic test users
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_user10, 'p10_u_' || replace(v_user10::text, '-', '') || '@test.famo', false, false),
    (v_follower10, 'p10_f_' || replace(v_follower10::text, '-', '') || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id)
  VALUES
    (v_admin_sid, v_admin),
    (v_sid10, v_user10),
    (v_sid_fol10, v_follower10);

  INSERT INTO public.profiles (id, name, avatar_url, verified, is_blocked)
  VALUES
    (v_user10, 'SubUser10', 'https://example.com/u10.jpg', false, false),
    (v_follower10, 'Follower10', 'https://example.com/f10.jpg', false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    avatar_url = EXCLUDED.avatar_url,
    verified = false,
    verified_until = NULL,
    is_blocked = false;

  PERFORM public.ensure_wallet(v_user10);
  PERFORM public.ensure_wallet(v_follower10);
  UPDATE public.wallets SET coins = 20000 WHERE user_id = v_user10;

  -- 10B. Initial KYC (1y) + Admin Approval sets verified_until + Official System Notification
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user10, 'session_id', v_sid10, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user10::text, true);

  v_res := public.submit_kyc_verification_request(jsonb_build_object(
    'target_type', 'user',
    'plan_id', '1y',
    'full_legal_name', 'Sub User Legal',
    'document_type', 'national_id',
    'document_country', 'SA',
    'document_front_path', v_user10::text || '/f10.jpg',
    'live_selfie_with_id_path', v_user10::text || '/s10.jpg',
    'capture_metadata', jsonb_build_object('captured_via', 'famo_live_camera')
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 4500 THEN
    RAISE EXCEPTION 'TEST10_FAIL submit_kyc_verification_request failed: %', v_res;
  END IF;
  v_kyc_id := (v_res->>'request_id')::uuid;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_kyc_request(v_kyc_id, 'approved', 'ok 1y');
  IF NOT COALESCE((v_res->>'success')::boolean, false) THEN
    RAISE EXCEPTION 'TEST10_FAIL admin_review_kyc_request approve failed: %', v_res;
  END IF;

  SELECT verified_until INTO v_until_1 FROM public.profiles WHERE id = v_user10;
  IF v_until_1 IS NULL OR v_until_1 < now() + interval '11 months' THEN
    RAISE EXCEPTION 'TEST10_FAIL verified_until not set to ~1y: %', v_until_1;
  END IF;

  -- 10C. Instant 2-Year Renewal stacks +24 months for 7800 Coins without re-uploading ID
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user10, 'session_id', v_sid10, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user10::text, true);

  v_res := public.renew_verification_subscription('user', NULL, '2y');
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 7800 THEN
    RAISE EXCEPTION 'TEST10_FAIL renew_verification_subscription failed: %', v_res;
  END IF;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user10;
  IF v_coins <> (20000 - 4500 - 7800) THEN
    RAISE EXCEPTION 'TEST10_FAIL expected 7700 remaining coins, got %', v_coins;
  END IF;
  SELECT verified_until INTO v_until_2 FROM public.profiles WHERE id = v_user10;
  IF v_until_2 < v_until_1 + interval '23 months' THEN
    RAISE EXCEPTION 'TEST10_FAIL renewal did not stack +24 months: prev=% next=%', v_until_1, v_until_2;
  END IF;

  -- Verify official Famo system messages arrived (admin_messages + message_recipients)
  v_sys_msgs := public.get_my_admin_system_messages(false);
  IF jsonb_array_length(COALESCE(v_sys_msgs->'messages', '[]'::jsonb)) < 2 THEN
    RAISE EXCEPTION 'TEST10_FAIL expected >=2 official Famo system messages for KYC approve + renewal, got %', v_sys_msgs;
  END IF;

  SELECT count(*)::int INTO v_bad_actor_notifs
  FROM public.notifications
  WHERE type IN ('kyc_verified', 'kyc_rejected', 'ad_approved', 'ad_rejected', 'family_request_approved', 'family_request_rejected')
    AND actor_id IS NOT NULL;
  IF v_bad_actor_notifs > 0 THEN
    RAISE EXCEPTION 'TEST10_FAIL found % notification row(s) with non-null staff actor_id!', v_bad_actor_notifs;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'message'
  ) INTO v_has_msg_col;
  IF NOT v_has_msg_col THEN
    RAISE EXCEPTION 'TEST10_FAIL notifications.message column missing';
  END IF;
  PERFORM * FROM public.get_notifications(5, 0);

  -- 10D. Subscription Expiry automatically disables active verification until renewed
  UPDATE public.profiles SET verified_until = now() - interval '1 minute' WHERE id = v_user10;

  SELECT verified INTO v_view_verif FROM public.v_user_profile_public WHERE id = v_user10;
  v_auth_verif := COALESCE((famo_private.p4_author_json(v_user10)->>'verified')::boolean, false);
  IF v_view_verif OR v_auth_verif THEN
    RAISE EXCEPTION 'TEST10_FAIL expired verification still active! view=% author=%', v_view_verif, v_auth_verif;
  END IF;

  v_res := public.submit_family_creation_request('Expired Test Family', 'Should fail', 'SA', NULL);
  IF v_res->>'error' <> 'kyc_verification_required' THEN
    RAISE EXCEPTION 'TEST10_FAIL expired user should fail family creation gate, got %', v_res;
  END IF;

  v_res := public.renew_verification_subscription('user', NULL, '1m');
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 500 THEN
    RAISE EXCEPTION 'TEST10_FAIL expired 1m renewal failed: %', v_res;
  END IF;
  SELECT verified INTO v_view_verif FROM public.v_user_profile_public WHERE id = v_user10;
  IF NOT v_view_verif THEN
    RAISE EXCEPTION 'TEST10_FAIL renewed user should be verified again in v_user_profile_public';
  END IF;

  -- 10E. Business Pages Following Filter + Expired Business Page Check
  v_res := public.save_business_page(jsonb_build_object('name', 'Followed Studio 10', 'category', 'store', 'country_code', 'SA'));
  v_bp10_followed := (v_res->'page'->>'id')::uuid;
  v_res := public.save_business_page(jsonb_build_object('name', 'Unfollowed Studio 10', 'category', 'store', 'country_code', 'SA'));
  v_bp10_unfollowed := (v_res->'page'->>'id')::uuid;

  UPDATE public.business_pages SET is_verified = true, verified_until = now() - interval '1 minute' WHERE id = v_bp10_followed;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_follower10, 'session_id', v_sid_fol10, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_follower10::text, true);

  PERFORM public.toggle_follow_business_page(v_bp10_followed);
  v_list := public.list_business_pages(NULL, NULL, NULL, 50, true);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) bp WHERE (bp->>'id')::uuid = v_bp10_followed)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) bp WHERE (bp->>'id')::uuid = v_bp10_unfollowed) THEN
    RAISE EXCEPTION 'TEST10_FAIL list_business_pages(p_following_only=true) mismatch: %', v_list;
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_list) bp
    WHERE (bp->>'id')::uuid = v_bp10_followed AND COALESCE((bp->>'is_verified')::boolean, false) = true
  ) THEN
    RAISE EXCEPTION 'TEST10_FAIL expired business page reported is_verified=true!';
  END IF;

  RAISE NOTICE 'PASS TEST 10: Subscription quotes, time-limited KYC + instant stacking renewal, expiry enforcement, Following tab & Famo official notifications';
END $verify_p6_round4$;

DO $verify_p6_round5$
DECLARE
  v_admin uuid := '28e8666b-f7b0-434e-92f6-3106267f4663'::uuid;
  v_admin_sid uuid := gen_random_uuid();
  v_mod_no_ads uuid := gen_random_uuid();
  v_sid_mod_no_ads uuid := gen_random_uuid();
  v_user11 uuid := gen_random_uuid();
  v_res jsonb;
  v_dir jsonb;
  v_entry jsonb;
  v_ov jsonb;
  v_blocked boolean;
BEGIN
  INSERT INTO auth.users (id, email, is_sso_user, is_anonymous)
  VALUES
    (v_mod_no_ads, 'p11_mod_' || replace(v_mod_no_ads::text, '-', '') || '@test.famo', false, false),
    (v_user11, 'p11_u_' || replace(v_user11::text, '-', '') || '@test.famo', false, false);

  INSERT INTO auth.sessions (id, user_id)
  VALUES
    (v_admin_sid, v_admin),
    (v_sid_mod_no_ads, v_mod_no_ads);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  INSERT INTO public.profiles (id, name, avatar_url, staff_role, verified, is_blocked)
  VALUES
    (v_mod_no_ads, 'NoAdsMod11', 'https://example.com/av11m.jpg', 'moderator', false, false),
    (v_user11, 'VerifiedDirUser11', 'https://example.com/av11u.jpg', NULL, false, false)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    staff_role = EXCLUDED.staff_role,
    verified = false,
    verified_until = NULL,
    verified_granted_at = NULL,
    verified_duration_months = NULL;

  INSERT INTO public.staff_user_permissions (user_id, can_manage_ads_verification, can_manage_business_pages)
  VALUES (v_mod_no_ads, false, true)
  ON CONFLICT (user_id) DO UPDATE SET can_manage_ads_verification = false, can_manage_business_pages = true;

  -- Unauthorized moderator blocked from admin_list_verified_accounts()
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mod_no_ads, 'session_id', v_sid_mod_no_ads, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_mod_no_ads::text, true);

  v_blocked := false;
  BEGIN
    PERFORM public.admin_list_verified_accounts();
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'TEST11_FAIL unauthorized moderator accessed admin_list_verified_accounts()!';
  END IF;

  -- Admin grants 12-month verification badge -> verify metadata in admin_list_verified_accounts + admin_get_phase6_overview
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  v_res := public.admin_set_verification_badge('user', v_user11, true, 'timed 12m', 12);
  IF NOT COALESCE((v_res->>'success')::boolean, false)
     OR (v_res->>'verified_duration_months')::int <> 12
     OR (v_res->>'verified_granted_at') IS NULL THEN
    RAISE EXCEPTION 'TEST11_FAIL timed grant did not return expected metadata: %', v_res;
  END IF;

  v_dir := public.admin_list_verified_accounts();
  SELECT el INTO v_entry
  FROM jsonb_array_elements(v_dir) el
  WHERE (el->>'id')::uuid = v_user11;

  IF v_entry IS NULL
     OR NOT COALESCE((v_entry->>'verified')::boolean, false)
     OR (v_entry->>'validity_status') <> 'active'
     OR (v_entry->>'verified_duration_months')::int <> 12
     OR (v_entry->>'days_remaining')::int < 360 THEN
    RAISE EXCEPTION 'TEST11_FAIL admin_list_verified_accounts timed entry mismatch: %', v_entry;
  END IF;

  v_ov := public.admin_get_phase6_overview();
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_ov->'verified_users') el
    WHERE (el->>'id')::uuid = v_user11 AND (el->>'validity_status') = 'active'
  ) THEN
    RAISE EXCEPTION 'TEST11_FAIL admin_get_phase6_overview()->verified_users missing user11';
  END IF;

  -- Expiring soon (<= 7 days) & Expired states
  UPDATE public.profiles SET verified_until = now() + interval '3 days' WHERE id = v_user11;
  SELECT el INTO v_entry FROM jsonb_array_elements(public.admin_list_verified_accounts()) el WHERE (el->>'id')::uuid = v_user11;
  IF (v_entry->>'validity_status') <> 'expiring_soon' THEN
    RAISE EXCEPTION 'TEST11_FAIL expected expiring_soon, got %', v_entry;
  END IF;

  UPDATE public.profiles SET verified_until = now() - interval '1 day' WHERE id = v_user11;
  SELECT el INTO v_entry FROM jsonb_array_elements(public.admin_list_verified_accounts()) el WHERE (el->>'id')::uuid = v_user11;
  IF (v_entry->>'validity_status') <> 'expired' OR COALESCE((v_entry->>'verified')::boolean, true) THEN
    RAISE EXCEPTION 'TEST11_FAIL expected expired & verified=false, got %', v_entry;
  END IF;

  -- Permanent grant (0 months)
  v_res := public.admin_set_verification_badge('user', v_user11, true, 'perm', 0);
  SELECT el INTO v_entry FROM jsonb_array_elements(public.admin_list_verified_accounts()) el WHERE (el->>'id')::uuid = v_user11;
  IF (v_entry->>'validity_status') <> 'permanent'
     OR NOT COALESCE((v_entry->>'is_permanent')::boolean, false)
     OR (v_entry->>'verified_duration_months')::int <> 0 THEN
    RAISE EXCEPTION 'TEST11_FAIL expected permanent entry, got %', v_entry;
  END IF;

  -- Revoke clears badge & validity metadata
  v_res := public.admin_set_verification_badge('user', v_user11, false, 'revoke clean', 12);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_list_verified_accounts()) el WHERE (el->>'id')::uuid = v_user11) THEN
    RAISE EXCEPTION 'TEST11_FAIL revoked user still listed in admin_list_verified_accounts()';
  END IF;

  RAISE NOTICE 'PASS TEST 11: Verified Accounts Directory RPC, validity_status (active/expiring_soon/expired/permanent), duration metadata & staff RBAC isolation';
END $verify_p6_round5$;

ROLLBACK;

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
  -- TEST 2: KYC Live-Camera Gate + 2000 Coin Escrow + 100% Auto-Refund + Approval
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
    'full_legal_name', 'User A Legal',
    'document_type', 'national_id',
    'document_country', 'SA',
    'document_front_path', v_user_a::text || '/front.jpg',
    'live_selfie_with_id_path', v_user_a::text || '/selfie.jpg',
    'capture_metadata', jsonb_build_object('captured_via', 'famo_live_camera')
  ));
  IF NOT COALESCE((v_res->>'success')::boolean, false) OR (v_res->>'fee_coins')::int <> 2000 THEN
    RAISE EXCEPTION 'TEST2_FAIL live KYC submit failed: %', v_res;
  END IF;
  v_kyc_id := (v_res->>'request_id')::uuid;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 18000 THEN
    RAISE EXCEPTION 'TEST2_FAIL expected 18000 coins after KYC escrow, got %', v_coins;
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
  IF v_coins <> 18000 THEN
    RAISE EXCEPTION 'TEST2_FAIL expected 18000 coins after KYC approve, got %', v_coins;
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
  IF v_coins <> 13000 THEN
    RAISE EXCEPTION 'TEST3_FAIL expected 13000 coins after family escrow, got %', v_coins;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'session_id', v_admin_sid, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_review_family_creation_request(v_fam_req_id, 'rejected', 'test refund');
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_user_a;
  IF v_coins <> 18000 THEN
    RAISE EXCEPTION 'TEST3_FAIL expected 18000 coins after family reject refund, got %', v_coins;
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

ROLLBACK;

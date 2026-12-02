-- ============================================================================
-- Phase 4.1: Disable VIP Free Bypass in Famo Crush
-- Famo Crush has its own standalone subscription & feature coin pricing.
-- Staff unlimited (`famo_private.is_ai_staff_unlimited`) remains unchanged.
-- ============================================================================

CREATE OR REPLACE FUNCTION famo_private.dating_quotas_for_user(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_is_staff boolean := famo_private.is_ai_staff_unlimited(p_uid);
  v_vip_tier integer := famo_private.resolve_active_vip_tier(p_uid);
  v_is_unlimited boolean := v_is_staff;
  v_cfg jsonb;
  v_ce jsonb;
  v_usage record;
  v_dp famo_private.dating_profiles%ROWTYPE;
  v_coins integer := 0;
  v_sub_until timestamptz := NULL;
  v_sub_plan text := NULL;
  v_has_sub boolean := false;
  v_can_chat boolean := false;
  v_w_super integer := 0;
  v_w_rewind integer := 0;
  v_c1 integer := 30000;
  v_c3 integer := 75000;
  v_c6 integer := 135000;
  v_c12 integer := 240000;
  v_rewind_cost integer := 150;
  v_super_cost integer := 300;
  v_boost_cost integer := 1200;
BEGIN
  IF p_uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_ce := COALESCE(v_cfg->'crush_economy', '{}'::jsonb);

  v_c1 := GREATEST(1000, COALESCE((v_ce->>'sub_1m_coins')::integer, 30000));
  v_c3 := GREATEST(1000, COALESCE((v_ce->>'sub_3m_coins')::integer, 75000));
  v_c6 := GREATEST(1000, COALESCE((v_ce->>'sub_6m_coins')::integer, 135000));
  v_c12 := GREATEST(1000, COALESCE((v_ce->>'sub_12m_coins')::integer, 240000));
  v_rewind_cost := GREATEST(1, COALESCE((v_ce->>'rewind_coins')::integer, 150));
  v_super_cost := GREATEST(1, COALESCE((v_ce->>'super_like_coins')::integer, 300));
  v_boost_cost := GREATEST(1, COALESCE((v_ce->>'boost_coins')::integer, 1200));

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date)
  VALUES (p_uid, v_today)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT * INTO v_usage FROM famo_private.dating_daily_usage WHERE user_id = p_uid AND usage_date = v_today;
  SELECT coalesce(w.coins, 0)::integer INTO v_coins FROM public.wallets w WHERE w.user_id = p_uid;

  SELECT * INTO v_dp FROM famo_private.dating_profiles WHERE user_id = p_uid;
  IF FOUND THEN
    v_sub_until := v_dp.subscription_until;
    v_sub_plan := v_dp.subscription_plan;
    v_w_super := GREATEST(0, COALESCE(v_dp.welcome_super_likes_remaining, 0));
    v_w_rewind := GREATEST(0, COALESCE(v_dp.welcome_rewinds_remaining, 0));
  ELSE
    v_w_super := GREATEST(0, COALESCE((v_ce->>'welcome_free_super_likes')::integer, 1));
    v_w_rewind := GREATEST(0, COALESCE((v_ce->>'welcome_free_rewinds')::integer, 2));
  END IF;

  v_has_sub := (v_sub_until IS NOT NULL AND v_sub_until > now());
  v_can_chat := (v_is_staff OR v_has_sub);

  RETURN jsonb_build_object(
    'is_staff', v_is_staff,
    'vip_tier', v_vip_tier,
    'is_unlimited', v_is_unlimited,
    'free_likes', true,
    'wallet_coins', coalesce(v_coins, 0),
    'daily_likes_limit', NULL,
    'bonus_likes_bought', coalesce(v_usage.bonus_likes_bought, 0),
    'likes_used_today', coalesce(v_usage.likes_used, 0),
    'likes_remaining', NULL,
    'daily_messages_limit', CASE WHEN v_can_chat THEN NULL ELSE 0 END,
    'bonus_messages_bought', coalesce(v_usage.bonus_messages_bought, 0),
    'messages_used_today', coalesce(v_usage.free_messages_used, 0),
    'messages_remaining', CASE WHEN v_can_chat THEN NULL ELSE 0 END,
    'can_see_likes_clear', v_can_chat,
    'has_active_subscription', v_has_sub,
    'subscription_until', v_sub_until,
    'subscription_plan', v_sub_plan,
    'can_read_and_send_messages', v_can_chat,
    'welcome_super_likes_remaining', v_w_super,
    'welcome_rewinds_remaining', v_w_rewind,
    'plans', jsonb_build_array(
      jsonb_build_object('plan_code', '1m', 'months', 1, 'coins', v_c1, 'usd_equiv', round(v_c1 / 1000.0, 2), 'save_percent', 0),
      jsonb_build_object('plan_code', '3m', 'months', 3, 'coins', v_c3, 'usd_equiv', round(v_c3 / 1000.0, 2), 'save_percent', GREATEST(0, round((1 - (v_c3::numeric / (v_c1 * 3))) * 100))::integer),
      jsonb_build_object('plan_code', '6m', 'months', 6, 'coins', v_c6, 'usd_equiv', round(v_c6 / 1000.0, 2), 'save_percent', GREATEST(0, round((1 - (v_c6::numeric / (v_c1 * 6))) * 100))::integer),
      jsonb_build_object('plan_code', '12m', 'months', 12, 'coins', v_c12, 'usd_equiv', round(v_c12 / 1000.0, 2), 'save_percent', GREATEST(0, round((1 - (v_c12::numeric / (v_c1 * 12))) * 100))::integer)
    ),
    'prices', jsonb_build_object(
      'sub_1m_coins', v_c1,
      'sub_3m_coins', v_c3,
      'sub_6m_coins', v_c6,
      'sub_12m_coins', v_c12,
      'daily_likes_pack_coins', COALESCE((v_ce->>'daily_likes_pack_coins')::integer, 400),
      'daily_likes_pack_amount', COALESCE((v_ce->>'daily_likes_pack_amount')::integer, 40),
      'thread_unlock_coins', COALESCE((v_ce->>'thread_unlock_coins')::integer, 750),
      'message_pack_coins', COALESCE((v_ce->>'message_pack_coins')::integer, 500),
      'message_pack_amount', COALESCE((v_ce->>'message_pack_amount')::integer, 30),
      'super_like_coins', v_super_cost,
      'boost_coins', v_boost_cost,
      'rewind_coins', v_rewind_cost,
      'welcome_free_super_likes', COALESCE((v_ce->>'welcome_free_super_likes')::integer, 1),
      'welcome_free_rewinds', COALESCE((v_ce->>'welcome_free_rewinds')::integer, 2)
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_subscribe(p_plan_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_plan text := lower(btrim(coalesce(p_plan_code, '')));
  v_months integer := 0;
  v_cost integer := 0;
  v_cfg jsonb;
  v_ce jsonb;
  v_me famo_private.dating_profiles%ROWTYPE;
  v_is_unlimited boolean := false;
  v_wallet record;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_plan NOT IN ('1m', '3m', '6m', '12m') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_plan');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_sub:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_ce := COALESCE(v_cfg->'crush_economy', '{}'::jsonb);

  v_months := CASE v_plan
    WHEN '1m' THEN 1
    WHEN '3m' THEN 3
    WHEN '6m' THEN 6
    ELSE 12
  END;

  v_cost := CASE v_plan
    WHEN '1m' THEN GREATEST(1000, COALESCE((v_ce->>'sub_1m_coins')::integer, 30000))
    WHEN '3m' THEN GREATEST(1000, COALESCE((v_ce->>'sub_3m_coins')::integer, 75000))
    WHEN '6m' THEN GREATEST(1000, COALESCE((v_ce->>'sub_6m_coins')::integer, 135000))
    ELSE GREATEST(1000, COALESCE((v_ce->>'sub_12m_coins')::integer, 240000))
  END;

  v_is_unlimited := famo_private.is_ai_staff_unlimited(v_uid);

  IF v_is_unlimited THEN
    v_cost := 0;
  ELSE
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_cost,
        'wallet_coins', coalesce(v_wallet.coins, 0)
      );
    END IF;

    UPDATE public.wallets
       SET coins = coins - v_cost,
           xp = coalesce(xp, 0) + v_cost,
           updated_at = now()
     WHERE user_id = v_uid;
  END IF;

  v_start := GREATEST(COALESCE(v_me.subscription_until, now()), now());
  v_end := v_start + make_interval(months => v_months);

  UPDATE famo_private.dating_profiles
     SET subscription_until = v_end,
         subscription_plan = v_plan,
         updated_at = now()
   WHERE id = v_me.id;

  INSERT INTO famo_private.dating_subscriptions (user_id, plan_code, months, coins_paid, starts_at, ends_at)
  VALUES (v_uid, v_plan, v_months, v_cost, v_start, v_end);

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_uid,
    'crush_subscription',
    -v_cost,
    0,
    'Famo Crush subscription (' || v_plan || ')',
    jsonb_build_object('plan_code', v_plan, 'months', v_months, 'ends_at', v_end)
  );

  RETURN jsonb_build_object(
    'success', true,
    'plan_code', v_plan,
    'months', v_months,
    'coins_charged', v_cost,
    'subscription_until', v_end,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_swipe_card(p_target_player_id uuid, p_direction text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_super_cost integer := 300;
  v_w_super integer := 0;
  v_wallet record;
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
  v_matched boolean := false;
  v_needs_welcome_ai boolean := false;
  v_coins_charged integer := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF p_direction NOT IN ('like', 'pass', 'super_like') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_direction'); END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_swipe:' || v_uid::text));
  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned OR v_target.gender = v_me.gender THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;
  IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_super_cost := COALESCE((v_quotas->'prices'->>'super_like_coins')::integer, 300);
  v_w_super := GREATEST(0, COALESCE(v_me.welcome_super_likes_remaining, 0));

  IF p_direction = 'super_like' AND NOT v_is_unlimited THEN
    IF v_w_super > 0 THEN
      UPDATE famo_private.dating_profiles
         SET welcome_super_likes_remaining = GREATEST(0, welcome_super_likes_remaining - 1)
       WHERE id = v_me.id;
      v_coins_charged := 0;
    ELSE
      INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF coalesce(v_wallet.coins, 0) < v_super_cost THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_super_cost, 'entitlements', v_quotas);
      END IF;
      UPDATE public.wallets SET coins = coins - v_super_cost, xp = coalesce(xp, 0) + v_super_cost, updated_at = now() WHERE user_id = v_uid;
      v_coins_charged := v_super_cost;
    END IF;
  END IF;

  IF p_direction IN ('like', 'super_like') THEN
    INSERT INTO famo_private.dating_daily_usage (user_id, usage_date) VALUES (v_uid, v_today) ON CONFLICT (user_id, usage_date) DO NOTHING;
    UPDATE famo_private.dating_daily_usage SET likes_used = likes_used + 1 WHERE user_id = v_uid AND usage_date = v_today;
  END IF;

  INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
  VALUES (v_me.id, v_target.id, p_direction)
  ON CONFLICT (actor_player_id, target_player_id) DO UPDATE SET direction = EXCLUDED.direction, created_at = now();

  IF p_direction IN ('like', 'super_like') THEN
    IF v_target.is_demo THEN
      INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
      VALUES (v_target.id, v_me.id, 'like') ON CONFLICT (actor_player_id, target_player_id) DO NOTHING;
      v_matched := true;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes rev
        WHERE rev.actor_player_id = v_target.id AND rev.target_player_id = v_me.id AND rev.direction IN ('like', 'super_like')
      ) INTO v_matched;
    END IF;

    IF v_matched THEN
      v_low := least(v_me.id, v_target.id);
      v_high := greatest(v_me.id, v_target.id);
      INSERT INTO famo_private.dating_matches (player_low, player_high, status, created_at, last_message_at)
      VALUES (v_low, v_high, 'active', now(), now())
      ON CONFLICT (player_low, player_high) DO UPDATE SET status = 'active', last_message_at = now()
      RETURNING id INTO v_match_id;

      IF v_target.ai_reply_enabled AND NOT v_target.is_paused AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_match_id
      ) THEN
        v_needs_welcome_ai := true;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'matched', v_matched,
    'match_id', v_match_id,
    'needs_welcome_ai', v_needs_welcome_ai,
    'coins_charged', v_coins_charged,
    'peer', CASE WHEN v_matched THEN jsonb_build_object(
      'player_id', v_target.id, 'display_name', v_target.display_name, 'age', v_target.age,
      'country_code', v_target.country_code, 'city', v_target.city,
      'photos', famo_private.dating_visible_photos_json(v_target.id, v_me.id)->'photos'
    ) ELSE NULL END,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_rewind_last_pass()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_last famo_private.dating_swipes;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_cost integer := 150;
  v_coins_charged integer := 0;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  SELECT * INTO v_last FROM famo_private.dating_swipes
  WHERE actor_player_id = v_me.id AND direction = 'pass' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_rewind'); END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_cost := COALESCE((v_quotas->'prices'->>'rewind_coins')::integer, 150);

  IF NOT v_is_unlimited THEN
    IF COALESCE(v_me.welcome_rewinds_remaining, 0) > 0 THEN
      UPDATE famo_private.dating_profiles
         SET welcome_rewinds_remaining = GREATEST(0, welcome_rewinds_remaining - 1)
       WHERE id = v_me.id;
      v_coins_charged := 0;
    ELSE
      INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF coalesce(v_wallet.coins, 0) < v_cost THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost);
      END IF;
      UPDATE public.wallets SET coins = coins - v_cost, xp = coalesce(xp, 0) + v_cost, updated_at = now() WHERE user_id = v_uid;
      v_coins_charged := v_cost;
    END IF;
  END IF;

  DELETE FROM famo_private.dating_swipes WHERE actor_player_id = v_me.id AND target_player_id = v_last.target_player_id;
  RETURN jsonb_build_object('success', true, 'rewound_player_id', v_last.target_player_id, 'coins_charged', v_coins_charged, 'entitlements', famo_private.dating_quotas_for_user(v_uid));
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_unlock_feature(p_feature text, p_match_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_is_unlimited boolean := famo_private.is_ai_staff_unlimited(v_uid);
  v_quotas jsonb;
  v_prices jsonb;
  v_cost integer := 0;
  v_likes_amt integer := 40;
  v_msgs_amt integer := 30;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('dating_unlock:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_prices := COALESCE(v_quotas->'prices', '{}'::jsonb);
  v_likes_amt := COALESCE((v_prices->>'daily_likes_pack_amount')::integer, 40);
  v_msgs_amt := COALESCE((v_prices->>'message_pack_amount')::integer, 30);

  v_cost := CASE p_feature
    WHEN 'daily_likes' THEN COALESCE((v_prices->>'daily_likes_pack_coins')::integer, 400)
    WHEN 'thread_chat' THEN COALESCE((v_prices->>'thread_unlock_coins')::integer, 750)
    WHEN 'message_pack' THEN COALESCE((v_prices->>'message_pack_coins')::integer, 500)
    WHEN 'boost' THEN COALESCE((v_prices->>'boost_coins')::integer, 1200)
    ELSE -1
  END;

  IF v_cost < 0 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_feature'); END IF;

  IF p_feature = 'thread_chat' AND (
    p_match_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM famo_private.dating_matches m
      WHERE m.id = p_match_id AND m.status = 'active'
        AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF p_feature = 'thread_chat' AND EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu WHERE tu.user_id = v_uid AND tu.match_id = p_match_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_unlocked', true, 'entitlements', v_quotas);
  END IF;

  IF v_is_unlimited THEN
    v_cost := 0;
  ELSE
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost, 'wallet_coins', coalesce(v_wallet.coins, 0));
    END IF;
    UPDATE public.wallets SET coins = coins - v_cost, xp = coalesce(xp, 0) + v_cost, updated_at = now() WHERE user_id = v_uid;
  END IF;

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date) VALUES (v_uid, v_today) ON CONFLICT (user_id, usage_date) DO NOTHING;

  IF p_feature = 'daily_likes' THEN
    UPDATE famo_private.dating_daily_usage SET bonus_likes_bought = bonus_likes_bought + v_likes_amt WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'message_pack' THEN
    UPDATE famo_private.dating_daily_usage SET bonus_messages_bought = bonus_messages_bought + v_msgs_amt WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'thread_chat' THEN
    INSERT INTO famo_private.dating_thread_unlocks (user_id, match_id, coins_paid) VALUES (v_uid, p_match_id, v_cost) ON CONFLICT (user_id, match_id) DO NOTHING;
  ELSIF p_feature = 'boost' THEN
    UPDATE famo_private.dating_profiles SET boosted_until = greatest(coalesce(boosted_until, now()), now()) + interval '24 hours' WHERE id = v_me.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'feature', p_feature, 'coins_charged', v_cost, 'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

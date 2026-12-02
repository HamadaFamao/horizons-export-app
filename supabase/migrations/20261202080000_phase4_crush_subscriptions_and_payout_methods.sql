-- Phase 4 (FAMO-000008 + FAMO-000025):
--   A) Famo Crush Subscriptions, Free Browsing & Likes, Locked Messaging, Favorites, Shuffle & 24h Boost
--   B) Payout Methods Config (Show/Hide), Local Wallets, Saved Payout Methods & Direct PayPal Payout Tracking
-- 100% Additive & Idempotent

-- ===========================================================================
-- PART A: FAMO CRUSH ECONOMY, SUBSCRIPTIONS, FAVORITES & SHUFFLED BROWSE
-- ===========================================================================

ALTER TABLE famo_private.dating_profiles
  ADD COLUMN IF NOT EXISTS subscription_until timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_plan text,
  ADD COLUMN IF NOT EXISTS welcome_super_likes_remaining integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS welcome_rewinds_remaining integer NOT NULL DEFAULT 2;

CREATE TABLE IF NOT EXISTS famo_private.dating_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_code text NOT NULL CHECK (plan_code IN ('1m', '3m', '6m', '12m')),
  months integer NOT NULL CHECK (months IN (1, 3, 6, 12)),
  coins_paid integer NOT NULL CHECK (coins_paid >= 0),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dating_subscriptions_user
  ON famo_private.dating_subscriptions (user_id, ends_at DESC);

CREATE TABLE IF NOT EXISTS famo_private.dating_favorites (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_player_id)
);

CREATE INDEX IF NOT EXISTS idx_dating_favorites_user
  ON famo_private.dating_favorites (user_id, created_at DESC);

INSERT INTO public.phase6_platform_config (id, config)
VALUES (1, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

UPDATE public.phase6_platform_config
SET config = jsonb_set(
  COALESCE(config, '{}'::jsonb),
  '{crush_economy}',
  COALESCE(config->'crush_economy', '{}'::jsonb) || jsonb_build_object(
    'free_browsing_and_likes', true,
    'messaging_requires_subscription', true,
    'sub_1m_coins', 30000,
    'sub_3m_coins', 75000,
    'sub_6m_coins', 135000,
    'sub_12m_coins', 240000,
    'rewind_coins', 150,
    'super_like_coins', 300,
    'boost_coins', 1200,
    'welcome_free_super_likes', 1,
    'welcome_free_rewinds', 2
  ),
  true
)
WHERE id = 1;

-- ---------------------------------------------------------------------------
-- A.1 Upgrade dating_quotas_for_user with Subscriptions, Welcome Trials & Free Likes
-- ---------------------------------------------------------------------------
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
  v_is_unlimited boolean := (v_is_staff OR v_vip_tier >= 5);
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
  v_can_chat := (v_is_staff OR v_vip_tier >= 5 OR v_has_sub);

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
    'can_see_likes_clear', (v_can_chat OR v_vip_tier >= 1),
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

-- ---------------------------------------------------------------------------
-- A.2 Subscribe to Famo Crush (1m / 3m / 6m / 12m)
-- ---------------------------------------------------------------------------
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

  v_is_unlimited := (famo_private.is_ai_staff_unlimited(v_uid) OR famo_private.resolve_active_vip_tier(v_uid) >= 5);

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

GRANT EXECUTE ON FUNCTION public.dating_subscribe(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- A.3 Free Likes/Passes + Welcome Free Trials for Super Like & Rewind
-- ---------------------------------------------------------------------------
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
  v_vip_tier integer := 0;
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
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_super_cost := COALESCE((v_quotas->'prices'->>'super_like_coins')::integer, 300);
  v_w_super := GREATEST(0, COALESCE(v_me.welcome_super_likes_remaining, 0));

  IF p_direction = 'super_like' AND NOT v_is_unlimited THEN
    IF v_w_super > 0 THEN
      UPDATE famo_private.dating_profiles
         SET welcome_super_likes_remaining = GREATEST(0, welcome_super_likes_remaining - 1)
       WHERE id = v_me.id;
      v_coins_charged := 0;
    ELSIF v_vip_tier < 3 THEN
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
  v_vip_tier integer := 0;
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
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_cost := COALESCE((v_quotas->'prices'->>'rewind_coins')::integer, 150);

  IF NOT v_is_unlimited THEN
    IF COALESCE(v_me.welcome_rewinds_remaining, 0) > 0 THEN
      UPDATE famo_private.dating_profiles
         SET welcome_rewinds_remaining = GREATEST(0, welcome_rewinds_remaining - 1)
       WHERE id = v_me.id;
      v_coins_charged := 0;
    ELSIF v_vip_tier < 2 THEN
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
  v_is_unlimited boolean := (famo_private.is_ai_staff_unlimited(v_uid) OR famo_private.resolve_active_vip_tier(v_uid) >= 5);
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

-- ---------------------------------------------------------------------------
-- A.4 Favorites & Direct Open Chat Thread
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_toggle_favorite(p_target_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_exists boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM famo_private.dating_favorites
    WHERE user_id = v_uid AND target_player_id = p_target_player_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM famo_private.dating_favorites
    WHERE user_id = v_uid AND target_player_id = p_target_player_id;
    RETURN jsonb_build_object('success', true, 'is_favorite', false);
  ELSE
    INSERT INTO famo_private.dating_favorites (user_id, target_player_id)
    VALUES (v_uid, p_target_player_id)
    ON CONFLICT DO NOTHING;
    RETURN jsonb_build_object('success', true, 'is_favorite', true);
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.dating_toggle_favorite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.dating_open_chat_thread(p_target_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
  v_quotas jsonb;
  v_needs_welcome_ai boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_open_chat:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned OR v_target.is_paused OR v_target.gender = v_me.gender THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  v_low := least(v_me.id, v_target.id);
  v_high := greatest(v_me.id, v_target.id);

  INSERT INTO famo_private.dating_matches (player_low, player_high, status, created_at, last_message_at)
  VALUES (v_low, v_high, 'active', now(), now())
  ON CONFLICT (player_low, player_high) DO UPDATE
    SET status = 'active'
  RETURNING id INTO v_match_id;

  IF v_target.ai_reply_enabled AND NOT v_target.is_paused AND NOT EXISTS (
    SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_match_id
  ) THEN
    v_needs_welcome_ai := true;
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match_id,
    'needs_welcome_ai', v_needs_welcome_ai,
    'can_read_and_send_messages', COALESCE((v_quotas->>'can_read_and_send_messages')::boolean, false),
    'entitlements', v_quotas
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.dating_open_chat_thread(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- A.5 Subscription Paywall on Incoming Message Previews & Reading/Sending
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_quotas jsonb;
  v_clear_likes boolean := false;
  v_can_chat boolean := false;
  v_matches jsonb := '[]'::jsonb;
  v_likes jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, NULL);

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_clear_likes := coalesce((v_quotas->>'can_see_likes_clear')::boolean, false);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);

  WITH my_matches AS (
    SELECT
      m.id AS match_id,
      m.last_message_at,
      m.created_at,
      CASE WHEN m.player_low = v_me.id THEN m.player_high ELSE m.player_low END AS peer_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND (m.player_low = v_me.id OR m.player_high = v_me.id)
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'match_id', mm.match_id,
        'last_message_at', mm.last_message_at,
        'created_at', mm.created_at,
        'is_message_locked', NOT v_can_chat,
        'thread_unlocked', v_can_chat,
        'unread_count', (
          SELECT count(*)::integer FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
            AND dm.sender_player_id <> v_me.id
            AND dm.read_at IS NULL
        ),
        'last_message', (
          SELECT jsonb_build_object(
            'body', CASE
              WHEN v_can_chat OR dm.sender_player_id = v_me.id THEN dm.body
              WHEN dm.kind = 'profile_share' THEN dm.body
              WHEN char_length(dm.body) > 26 THEN left(dm.body, 26) || '…'
              ELSE dm.body
            END,
            'kind', dm.kind,
            'is_mine', dm.sender_player_id = v_me.id,
            'is_locked', (NOT v_can_chat AND dm.sender_player_id <> v_me.id),
            'created_at', dm.created_at
          )
          FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
          ORDER BY dm.created_at DESC, dm.id DESC
          LIMIT 1
        ),
        'my_photo_access_for_peer', coalesce(
          (
            SELECT pm.access_state
            FROM famo_private.dating_photo_permissions pm
            WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = p.id
          ),
          'default'
        ),
        'peer', jsonb_build_object(
          'player_id', p.id,
          'display_name', p.display_name,
          'gender', p.gender,
          'age', p.age,
          'country_code', p.country_code,
          'city', p.city,
          'bio', p.bio,
          'marital_status', p.marital_status,
          'looking_for', p.looking_for,
          'interests', to_jsonb(p.interests),
          'icebreaker_question', p.icebreaker_question,
          'icebreaker_answer', p.icebreaker_answer,
          'is_demo', p.is_demo,
          'ai_reply_enabled', p.ai_reply_enabled,
          'last_active_at', p.last_active_at,
          'photo_bundle', famo_private.dating_visible_photos_json(p.id, v_me.id)
        )
      )
      ORDER BY mm.last_message_at DESC, mm.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_matches
  FROM my_matches mm
  JOIN famo_private.dating_profiles p ON p.id = mm.peer_id
  WHERE p.is_banned = false
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.display_name ELSE left(p.display_name, 1) || '***' END,
        'age', p.age,
        'country_code', p.country_code,
        'city', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.city ELSE '' END,
        'direction', sw.direction,
        'blurred', NOT (v_clear_likes OR sw.direction = 'super_like'),
        'photo_url', CASE
          WHEN v_clear_likes OR sw.direction = 'super_like'
            THEN (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url')
          ELSE NULL
        END,
        'liked_at', sw.created_at
      )
      ORDER BY sw.direction = 'super_like' DESC, sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_paused = false
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = p.id
    );

  RETURN jsonb_build_object(
    'success', true,
    'matches', v_matches,
    'likes_you', v_likes,
    'entitlements', v_quotas
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_get_messages(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer_id uuid;
  v_peer famo_private.dating_profiles;
  v_msgs jsonb := '[]'::jsonb;
  v_my_access text := 'default';
  v_quotas jsonb;
  v_can_chat boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, v_match.id);

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  IF v_can_chat THEN
    UPDATE famo_private.dating_messages
    SET read_at = now()
    WHERE match_id = v_match.id
      AND sender_player_id = v_peer_id
      AND read_at IS NULL;
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', dm.id,
        'body', CASE
          WHEN v_can_chat OR dm.sender_player_id = v_me.id THEN dm.body
          ELSE ''
        END,
        'preview_snippet', CASE
          WHEN v_can_chat OR dm.sender_player_id = v_me.id THEN NULL
          WHEN char_length(dm.body) > 22 THEN left(dm.body, 22) || '…'
          ELSE dm.body
        END,
        'is_locked', (NOT v_can_chat AND dm.sender_player_id <> v_me.id),
        'kind', dm.kind,
        'is_mine', (dm.sender_player_id = v_me.id),
        'created_at', dm.created_at
      )
      ORDER BY dm.created_at ASC, dm.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_msgs
  FROM (
    SELECT * FROM famo_private.dating_messages
    WHERE match_id = v_match.id
    ORDER BY created_at DESC, id DESC
    LIMIT 120
  ) dm;

  SELECT coalesce(pm.access_state, 'default')
  INTO v_my_access
  FROM famo_private.dating_photo_permissions pm
  WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = v_peer_id;

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match.id,
    'messages_locked', NOT v_can_chat,
    'thread_unlocked', v_can_chat,
    'my_photo_access_for_peer', coalesce(v_my_access, 'default'),
    'peer', jsonb_build_object(
      'player_id', v_peer.id,
      'display_name', v_peer.display_name,
      'gender', v_peer.gender,
      'age', v_peer.age,
      'country_code', v_peer.country_code,
      'city', v_peer.city,
      'bio', v_peer.bio,
      'marital_status', v_peer.marital_status,
      'looking_for', v_peer.looking_for,
      'interests', to_jsonb(v_peer.interests),
      'icebreaker_question', v_peer.icebreaker_question,
      'icebreaker_answer', v_peer.icebreaker_answer,
      'is_demo', v_peer.is_demo,
      'ai_reply_enabled', (v_peer.ai_reply_enabled AND NOT v_peer.is_paused AND NOT v_peer.is_banned),
      'last_active_at', v_peer.last_active_at,
      'photo_bundle', famo_private.dating_visible_photos_json(v_peer.id, v_me.id)
    ),
    'messages', v_msgs,
    'entitlements', v_quotas
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_send_message(p_match_id uuid, p_body text, p_kind text DEFAULT 'text'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer famo_private.dating_profiles;
  v_peer_id uuid;
  v_body text := left(btrim(coalesce(p_body, '')), 1000);
  v_kind text := CASE WHEN lower(coalesce(p_kind, 'text')) = 'icebreaker' THEN 'icebreaker' ELSE 'text' END;
  v_quotas jsonb;
  v_can_chat boolean := false;
  v_msg_id bigint;
  v_peer_replies integer := 0;
  v_needs_ai_reply boolean := false;
  v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_body) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_chat:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);

  IF NOT v_can_chat THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'subscription_required',
      'entitlements', v_quotas
    );
  END IF;

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
  VALUES (v_match.id, v_me.id, v_body, v_kind, 0)
  RETURNING id INTO v_msg_id;

  UPDATE famo_private.dating_matches
  SET last_message_at = now()
  WHERE id = v_match.id;

  IF v_peer.ai_reply_enabled AND NOT v_peer.is_paused AND NOT v_peer.is_banned THEN
    SELECT count(*)::integer
    INTO v_peer_replies
    FROM famo_private.dating_messages dm
    WHERE dm.match_id = v_match.id
      AND dm.sender_player_id = v_peer.id
      AND dm.kind = 'text';

    IF v_peer_replies < 12 THEN
      v_needs_ai_reply := true;
    END IF;
  END IF;

  v_res := public.dating_get_messages(v_match.id);
  RETURN v_res || jsonb_build_object(
    'needs_ai_reply', v_needs_ai_reply,
    'sent_message_id', v_msg_id
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- A.6 Upgrade dating_search_cards (Active -> Recommended & Nearest -> Shuffled, Favorites & Online Filter)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_search_cards(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target_gender text;
  v_q text := NULLIF(btrim(coalesce(p_filters->>'query', '')), '');
  v_min_age integer := NULLIF(btrim(coalesce(p_filters->>'min_age', '')), '')::integer;
  v_max_age integer := NULLIF(btrim(coalesce(p_filters->>'max_age', '')), '')::integer;
  v_cc text := NULLIF(upper(btrim(coalesce(p_filters->>'country_code', ''))), '');
  v_city text := NULLIF(btrim(coalesce(p_filters->>'city', '')), '');
  v_marital text := NULLIF(lower(btrim(coalesce(p_filters->>'marital_status', ''))), '');
  v_goal text := NULLIF(lower(btrim(coalesce(p_filters->>'looking_for', ''))), '');
  v_interest text := NULLIF(btrim(coalesce(p_filters->>'interest', '')), '');
  v_online_only boolean := COALESCE((p_filters->>'online_only')::boolean, false);
  v_favorites_only boolean := COALESCE((p_filters->>'favorites_only')::boolean, false);
  v_seed text := COALESCE(NULLIF(btrim(coalesce(p_filters->>'seed', '')), ''), to_char(now(), 'YYYYMMDDHH24MI'));
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 60);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer := 0;
  v_cards jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  v_target_gender := CASE WHEN v_me.gender = 'male' THEN 'female' ELSE 'male' END;

  SELECT count(*)::integer INTO v_total
  FROM famo_private.dating_profiles c
  WHERE c.id <> v_me.id
    AND c.gender = v_target_gender
    AND c.is_paused = false
    AND c.is_banned = false
    AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
    AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
    AND (v_q IS NULL OR c.display_name ILIKE '%' || v_q || '%' OR c.city ILIKE '%' || v_q || '%' OR c.bio ILIKE '%' || v_q || '%')
    AND (v_min_age IS NULL OR c.age >= v_min_age)
    AND (v_max_age IS NULL OR c.age <= v_max_age)
    AND (v_cc IS NULL OR c.country_code = v_cc)
    AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
    AND (v_marital IS NULL OR c.marital_status = v_marital)
    AND (v_goal IS NULL OR c.looking_for = v_goal)
    AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
    AND (NOT v_online_only OR c.last_active_at > now() - interval '15 minutes')
    AND (NOT v_favorites_only OR EXISTS (
      SELECT 1 FROM famo_private.dating_favorites df WHERE df.user_id = v_uid AND df.target_player_id = c.id
    ));

  WITH matched AS (
    SELECT
      c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
      c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
      c.is_demo,
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '15 minutes') AS is_online,
      c.last_active_at,
      EXISTS (
        SELECT 1 FROM famo_private.dating_favorites df
        WHERE df.user_id = v_uid AND df.target_player_id = c.id
      ) AS is_favorite,
      CASE
        WHEN c.country_code = v_me.country_code AND lower(coalesce(c.city, '')) = lower(coalesce(v_me.city, '')) AND coalesce(v_me.city, '') <> '' THEN 0
        WHEN c.country_code = v_me.country_code THEN 1
        WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
        ELSE 3
      END AS geo_tier,
      (
        (CASE WHEN c.country_code = v_me.country_code AND lower(coalesce(c.city, '')) = lower(coalesce(v_me.city, '')) AND coalesce(v_me.city, '') <> '' THEN 40 ELSE 0 END)
        + (CASE WHEN c.country_code = v_me.country_code THEN 25 ELSE 0 END)
        + (CASE WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 12 ELSE 0 END)
        + (CASE WHEN c.looking_for = v_me.looking_for THEN 15 ELSE 0 END)
        + (CASE WHEN abs(c.age - v_me.age) <= 5 THEN 10 ELSE 0 END)
      ) AS rec_score,
      famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
      (SELECT sw.direction FROM famo_private.dating_swipes sw WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id) AS my_swipe_direction,
      (
        SELECT dm.id FROM famo_private.dating_matches dm
        WHERE dm.status = 'active'
          AND ((dm.player_low = v_me.id AND dm.player_high = c.id) OR (dm.player_low = c.id AND dm.player_high = v_me.id))
        LIMIT 1
      ) AS match_id
    FROM famo_private.dating_profiles c
    WHERE c.id <> v_me.id
      AND c.gender = v_target_gender
      AND c.is_paused = false
      AND c.is_banned = false
      AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
      AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
      AND (v_q IS NULL OR c.display_name ILIKE '%' || v_q || '%' OR c.city ILIKE '%' || v_q || '%' OR c.bio ILIKE '%' || v_q || '%')
      AND (v_min_age IS NULL OR c.age >= v_min_age)
      AND (v_max_age IS NULL OR c.age <= v_max_age)
      AND (v_cc IS NULL OR c.country_code = v_cc)
      AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
      AND (v_marital IS NULL OR c.marital_status = v_marital)
      AND (v_goal IS NULL OR c.looking_for = v_goal)
      AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
      AND (NOT v_online_only OR c.last_active_at > now() - interval '15 minutes')
      AND (NOT v_favorites_only OR EXISTS (
        SELECT 1 FROM famo_private.dating_favorites df WHERE df.user_id = v_uid AND df.target_player_id = c.id
      ))
    ORDER BY
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '15 minutes') DESC,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '24 hours') DESC,
      rec_score DESC,
      md5(c.id::text || ':' || v_seed) ASC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
    'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
    'marital_status', e.marital_status, 'looking_for', e.looking_for,
    'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
    'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
    'is_favorite', e.is_favorite, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
    'my_swipe_direction', e.my_swipe_direction, 'is_matched', (e.match_id IS NOT NULL), 'match_id', e.match_id,
    'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
    'photo_total_count', (e.photo_bundle->>'total_count')::integer
  )), '[]'::jsonb) INTO v_cards FROM matched e;

  RETURN jsonb_build_object(
    'success', true,
    'total_count', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'has_more', (v_offset + jsonb_array_length(v_cards)) < v_total,
    'cards', v_cards,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- A.7 Prioritize 24h Boosted Cards in Home Showcase Interactive Strip
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_home_showcase(p_limit integer DEFAULT 10)
 RETURNS TABLE(player_id uuid, display_name text, gender text, age integer, country_code text, city text, looking_for text, interests text[], primary_photo_url text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_my_game_id uuid := NULL;
  v_my_gender text := NULL;
  v_my_cc text := NULL;
  v_target_gender text := NULL;
  v_lim integer := least(greatest(coalesce(p_limit, 10), 1), 20);
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT dp.id, dp.gender, dp.country_code
    INTO v_my_game_id, v_my_gender, v_my_cc
    FROM famo_private.dating_profiles dp
    WHERE dp.user_id = v_uid;

    IF v_my_gender IS NULL THEN
      SELECT lower(NULLIF(btrim(p.gender), '')), upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), '')))
      INTO v_my_gender, v_my_cc
      FROM public.profiles p
      WHERE p.id = v_uid;
    END IF;

    IF v_my_gender = 'male' THEN
      v_target_gender := 'female';
    ELSIF v_my_gender = 'female' THEN
      v_target_gender := 'male';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    c.id AS player_id,
    c.display_name,
    c.gender,
    c.age,
    c.country_code,
    c.city,
    c.looking_for,
    c.interests,
    ph.photo_url AS primary_photo_url
  FROM famo_private.dating_profiles c
  CROSS JOIN LATERAL (
    SELECT p1.photo_url
    FROM famo_private.dating_photos p1
    WHERE p1.player_id = c.id
    ORDER BY p1.is_primary DESC, p1.sort_order ASC, p1.created_at ASC
    LIMIT 1
  ) ph
  WHERE c.is_paused = false
    AND c.is_banned = false
    AND (v_my_game_id IS NULL OR c.id <> v_my_game_id)
    AND (v_target_gender IS NULL OR c.gender = v_target_gender)
    AND (v_my_game_id IS NULL OR NOT famo_private.dating_pair_blocked(v_my_game_id, c.id))
    AND (
      v_uid IS NULL OR c.user_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.blocks blk
        WHERE (blk.blocker = v_uid AND blk.blocked = c.user_id)
           OR (blk.blocker = c.user_id AND blk.blocked = v_uid)
      )
    )
  ORDER BY
    (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
    (v_my_cc IS NOT NULL AND c.country_code = v_my_cc) DESC,
    c.last_active_at DESC
  LIMIT v_lim;
END;
$function$;

-- ---------------------------------------------------------------------------
-- A.8 Admin Crush Economy Config RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_crush_economy(p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg jsonb;
  v_ce jsonb;
  v_next jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.phase6_platform_config (id, config) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING;
  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1 FOR UPDATE;
  v_ce := COALESCE(v_cfg->'crush_economy', '{}'::jsonb);

  v_next := v_ce || jsonb_build_object(
    'free_browsing_and_likes', true,
    'messaging_requires_subscription', true,
    'sub_1m_coins', GREATEST(1000, LEAST(10000000, COALESCE((p_patch->>'sub_1m_coins')::integer, COALESCE((v_ce->>'sub_1m_coins')::integer, 30000)))),
    'sub_3m_coins', GREATEST(1000, LEAST(10000000, COALESCE((p_patch->>'sub_3m_coins')::integer, COALESCE((v_ce->>'sub_3m_coins')::integer, 75000)))),
    'sub_6m_coins', GREATEST(1000, LEAST(10000000, COALESCE((p_patch->>'sub_6m_coins')::integer, COALESCE((v_ce->>'sub_6m_coins')::integer, 135000)))),
    'sub_12m_coins', GREATEST(1000, LEAST(10000000, COALESCE((p_patch->>'sub_12m_coins')::integer, COALESCE((v_ce->>'sub_12m_coins')::integer, 240000)))),
    'rewind_coins', GREATEST(1, LEAST(100000, COALESCE((p_patch->>'rewind_coins')::integer, COALESCE((v_ce->>'rewind_coins')::integer, 150)))),
    'super_like_coins', GREATEST(1, LEAST(100000, COALESCE((p_patch->>'super_like_coins')::integer, COALESCE((v_ce->>'super_like_coins')::integer, 300)))),
    'boost_coins', GREATEST(1, LEAST(500000, COALESCE((p_patch->>'boost_coins')::integer, COALESCE((v_ce->>'boost_coins')::integer, 1200)))),
    'welcome_free_super_likes', GREATEST(0, LEAST(20, COALESCE((p_patch->>'welcome_free_super_likes')::integer, COALESCE((v_ce->>'welcome_free_super_likes')::integer, 1)))),
    'welcome_free_rewinds', GREATEST(0, LEAST(20, COALESCE((p_patch->>'welcome_free_rewinds')::integer, COALESCE((v_ce->>'welcome_free_rewinds')::integer, 2))))
  );

  UPDATE public.phase6_platform_config
     SET config = jsonb_set(COALESCE(config, '{}'::jsonb), '{crush_economy}', v_next, true),
         updated_at = now()
   WHERE id = 1;

  RETURN jsonb_build_object('success', true, 'crush_economy', v_next);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_update_crush_economy(jsonb) TO authenticated;

-- ===========================================================================
-- PART B: PAYOUT METHODS CONFIG (SHOW / HIDE), LOCAL WALLETS & DIRECT PAYPAL
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.payout_methods_config (
  method_code text PRIMARY KEY,
  title_ar text NOT NULL,
  title_en text NOT NULL,
  subtitle_ar text,
  subtitle_en text,
  is_visible boolean NOT NULL DEFAULT true,
  is_enabled boolean NOT NULL DEFAULT true,
  execution_mode text NOT NULL DEFAULT 'manual' CHECK (execution_mode IN ('direct_api', 'agent', 'manual')),
  min_usd numeric(10,2) NOT NULL DEFAULT 100.00,
  max_usd numeric(10,2) NOT NULL DEFAULT 10000.00,
  fee_percent numeric(5,2) NOT NULL DEFAULT 0.00,
  fee_fixed_usd numeric(10,2) NOT NULL DEFAULT 0.00,
  processing_eta_ar text,
  processing_eta_en text,
  supported_countries jsonb NOT NULL DEFAULT '["ALL"]'::jsonb,
  sub_providers jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 10,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payout_methods_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payout_methods_config_select_authenticated ON public.payout_methods_config;
CREATE POLICY payout_methods_config_select_authenticated
  ON public.payout_methods_config
  FOR SELECT
  TO authenticated
  USING (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.payout_methods_config;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END;
$$;

INSERT INTO public.payout_methods_config (
  method_code, title_ar, title_en, subtitle_ar, subtitle_en,
  is_visible, is_enabled, execution_mode, min_usd, max_usd,
  fee_percent, fee_fixed_usd, processing_eta_ar, processing_eta_en,
  supported_countries, sub_providers, sort_order
) VALUES
(
  'recharge_agent',
  'وكيل شحن معتمد (محلي)',
  'Authorized Recharge Agent (Local)',
  'صرف سريع عبر الوكلاء المعتمدين داخل دولتك بوسائل الدفع المحلية',
  'Fast local cash-out through verified recharge agents in your country',
  true, true, 'agent', 100.00, 10000.00, 0.00, 0.00,
  'خلال ساعات بعد الاعتماد', 'Within hours after approval',
  '["ALL"]'::jsonb, '[]'::jsonb, 10
),
(
  'paypal',
  'PayPal مباشر (عالمي)',
  'PayPal Direct (Global)',
  'صرف مباشر إلى حسابك في PayPal فور اعتماد الإدارة',
  'Direct payout to your PayPal email via PayPal Payouts upon approval',
  true, true, 'direct_api', 100.00, 10000.00, 2.00, 0.00,
  'فوري – 24 ساعة بعد الاعتماد', 'Instant – 24h after approval',
  '["ALL"]'::jsonb, '[]'::jsonb, 20
),
(
  'local_wallet',
  'محفظة إلكترونية / تحويل محلي فوري',
  'Local Wallet / Instant Local Transfer',
  'InstaPay، فودافون كاش، STC Pay، CliQ، ZainCash، Papara والمحافظ المحلية',
  'InstaPay, Vodafone Cash, STC Pay, CliQ, ZainCash, Papara & local wallets',
  true, true, 'manual', 100.00, 5000.00, 0.00, 0.00,
  'خلال 24 – 48 ساعة عمل', 'Within 24 – 48 business hours',
  '["EG","SA","JO","IQ","TR","MA","AE"]'::jsonb,
  '[
    {"country":"EG","code":"instapay","name_ar":"إنستا باي (InstaPay)","name_en":"InstaPay","field_hint_ar":"عنوان IPA أو رقم الموبايل","field_hint_en":"IPA address or mobile","is_visible":true},
    {"country":"EG","code":"vodafone_cash","name_ar":"فودافون كاش","name_en":"Vodafone Cash","field_hint_ar":"رقم محفظة فودافون كاش","field_hint_en":"Vodafone Cash wallet number","is_visible":true},
    {"country":"EG","code":"orange_cash","name_ar":"أورانج كاش","name_en":"Orange Cash","field_hint_ar":"رقم محفظة أورانج كاش","field_hint_en":"Orange Cash number","is_visible":true},
    {"country":"EG","code":"etisalat_cash","name_ar":"اتصالات كاش","name_en":"Etisalat Cash","field_hint_ar":"رقم محفظة اتصالات كاش","field_hint_en":"Etisalat Cash number","is_visible":true},
    {"country":"EG","code":"we_pay","name_ar":"WE Pay","name_en":"WE Pay","field_hint_ar":"رقم محفظة WE Pay","field_hint_en":"WE Pay number","is_visible":true},
    {"country":"SA","code":"stc_pay","name_ar":"STC Pay","name_en":"STC Pay","field_hint_ar":"رقم الجوال المسجل في STC Pay","field_hint_en":"STC Pay mobile number","is_visible":true},
    {"country":"JO","code":"cliq","name_ar":"كليك (CliQ)","name_en":"CliQ Jordan","field_hint_ar":"الاسم المستعار أو رقم الهاتف","field_hint_en":"CliQ Alias or Mobile","is_visible":true},
    {"country":"IQ","code":"zaincash","name_ar":"زين كاش (ZainCash)","name_en":"ZainCash Iraq","field_hint_ar":"رقم محفظة زين كاش","field_hint_en":"ZainCash wallet number","is_visible":true},
    {"country":"IQ","code":"qicard","name_ar":"كي كارد (QiCard)","name_en":"QiCard Iraq","field_hint_ar":"رقم بطاقة QiCard","field_hint_en":"QiCard number","is_visible":true},
    {"country":"TR","code":"papara","name_ar":"بابارا (Papara)","name_en":"Papara Turkey","field_hint_ar":"رقم حساب Papara أو IBAN","field_hint_en":"Papara account ID or IBAN","is_visible":true},
    {"country":"MA","code":"rib_bank","name_ar":"تحويل بنكي مغربي (RIB)","name_en":"Morocco RIB Transfer","field_hint_ar":"رقم RIB (24 خانة)","field_hint_en":"24-digit RIB","is_visible":true},
    {"country":"AE","code":"aani_iban","name_ar":"آني / IBAN الإمارات","name_en":"UAE Aani / IBAN","field_hint_ar":"رقم الآيبان أو الموبايل","field_hint_en":"UAE IBAN or mobile","is_visible":true}
  ]'::jsonb,
  30
),
(
  'bank_transfer',
  'تحويل بنكي دولي (IBAN / SWIFT / Wise)',
  'Bank Transfer (IBAN / SWIFT / Wise)',
  'تحويل بنكي مباشر عبر IBAN / SWIFT أو Wise لأكثر من 160 دولة',
  'Direct bank wire via IBAN / SWIFT or Wise across 160+ countries',
  true, true, 'manual', 100.00, 25000.00, 0.00, 5.00,
  '2 – 5 أيام عمل', '2 – 5 business days',
  '["ALL"]'::jsonb, '[]'::jsonb, 40
),
(
  'crypto',
  'محفظة رقمية (USDT TRC-20 / BEP-20)',
  'Crypto Wallet (USDT TRC-20 / BEP-20)',
  'تحويل دولي سريع عبر شبكة TRON (TRC-20) أو BNB Chain (BEP-20)',
  'Fast global settlement on TRON (TRC-20) or BNB Chain (BEP-20)',
  true, true, 'manual', 100.00, 25000.00, 0.00, 1.00,
  'خلال ساعات – 24 ساعة', 'Within hours – 24h',
  '["ALL"]'::jsonb, '[]'::jsonb, 50
)
ON CONFLICT (method_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_saved_payout_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  method_code text NOT NULL REFERENCES public.payout_methods_config(method_code) ON DELETE CASCADE,
  label text NOT NULL,
  payout_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_saved_payout_methods_user
  ON public.user_saved_payout_methods (user_id, created_at DESC);

ALTER TABLE public.user_saved_payout_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_saved_payout_methods_own_all ON public.user_saved_payout_methods;
CREATE POLICY user_saved_payout_methods_own_all
  ON public.user_saved_payout_methods
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Widen payout_method CHECK constraints safely + add Direct PayPal tracking columns
ALTER TABLE public.gem_withdrawal_requests
  DROP CONSTRAINT IF EXISTS gem_withdrawal_requests_payout_method_chk,
  ADD CONSTRAINT gem_withdrawal_requests_payout_method_chk
    CHECK (payout_method IS NULL OR payout_method IN ('recharge_agent', 'bank_transfer', 'paypal', 'crypto', 'local_wallet'));

ALTER TABLE public.gem_withdrawal_splits
  DROP CONSTRAINT IF EXISTS gem_withdrawal_splits_payout_method_check,
  ADD CONSTRAINT gem_withdrawal_splits_payout_method_check
    CHECK (payout_method IN ('recharge_agent', 'bank_transfer', 'paypal', 'crypto', 'local_wallet', 'other', 'manual'));

ALTER TABLE public.gem_withdrawal_requests
  ADD COLUMN IF NOT EXISTS direct_payout_provider text,
  ADD COLUMN IF NOT EXISTS direct_payout_batch_id text,
  ADD COLUMN IF NOT EXISTS direct_payout_item_id text,
  ADD COLUMN IF NOT EXISTS direct_payout_status text,
  ADD COLUMN IF NOT EXISTS direct_payout_response jsonb,
  ADD COLUMN IF NOT EXISTS direct_payout_at timestamptz;

-- ---------------------------------------------------------------------------
-- B.1 RPCs for Reading & Toggling Payout Methods Config (Show / Hide)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_payout_methods_config(p_include_hidden boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := false;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_is_staff := (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
  );

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'method_code', c.method_code,
        'title_ar', c.title_ar,
        'title_en', c.title_en,
        'subtitle_ar', c.subtitle_ar,
        'subtitle_en', c.subtitle_en,
        'is_visible', c.is_visible,
        'is_enabled', c.is_enabled,
        'execution_mode', c.execution_mode,
        'min_usd', c.min_usd,
        'max_usd', c.max_usd,
        'fee_percent', c.fee_percent,
        'fee_fixed_usd', c.fee_fixed_usd,
        'processing_eta_ar', c.processing_eta_ar,
        'processing_eta_en', c.processing_eta_en,
        'supported_countries', c.supported_countries,
        'sub_providers', c.sub_providers,
        'sort_order', c.sort_order,
        'updated_at', c.updated_at
      )
      ORDER BY c.sort_order ASC, c.method_code ASC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.payout_methods_config c
  WHERE (p_include_hidden AND v_is_staff)
     OR (c.is_visible = true AND c.is_enabled = true);

  RETURN v_rows;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_payout_methods_config(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_payout_method_config(p_method_code text, p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := lower(btrim(coalesce(p_method_code, '')));
  v_row public.payout_methods_config%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.payout_methods_config WHERE method_code = v_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'method_not_found');
  END IF;

  UPDATE public.payout_methods_config
     SET is_visible = CASE WHEN p_patch ? 'is_visible' THEN COALESCE((p_patch->>'is_visible')::boolean, v_row.is_visible) ELSE v_row.is_visible END,
         is_enabled = CASE WHEN p_patch ? 'is_enabled' THEN COALESCE((p_patch->>'is_enabled')::boolean, v_row.is_enabled) ELSE v_row.is_enabled END,
         min_usd = CASE WHEN p_patch ? 'min_usd' THEN GREATEST(1, COALESCE((p_patch->>'min_usd')::numeric, v_row.min_usd)) ELSE v_row.min_usd END,
         max_usd = CASE WHEN p_patch ? 'max_usd' THEN GREATEST(10, COALESCE((p_patch->>'max_usd')::numeric, v_row.max_usd)) ELSE v_row.max_usd END,
         fee_percent = CASE WHEN p_patch ? 'fee_percent' THEN GREATEST(0, LEAST(50, COALESCE((p_patch->>'fee_percent')::numeric, v_row.fee_percent))) ELSE v_row.fee_percent END,
         fee_fixed_usd = CASE WHEN p_patch ? 'fee_fixed_usd' THEN GREATEST(0, LEAST(500, COALESCE((p_patch->>'fee_fixed_usd')::numeric, v_row.fee_fixed_usd))) ELSE v_row.fee_fixed_usd END,
         processing_eta_ar = CASE WHEN p_patch ? 'processing_eta_ar' THEN COALESCE(NULLIF(btrim(p_patch->>'processing_eta_ar'), ''), v_row.processing_eta_ar) ELSE v_row.processing_eta_ar END,
         processing_eta_en = CASE WHEN p_patch ? 'processing_eta_en' THEN COALESCE(NULLIF(btrim(p_patch->>'processing_eta_en'), ''), v_row.processing_eta_en) ELSE v_row.processing_eta_en END,
         sub_providers = CASE WHEN p_patch ? 'sub_providers' AND jsonb_typeof(p_patch->'sub_providers') = 'array' THEN p_patch->'sub_providers' ELSE v_row.sub_providers END,
         updated_by = v_uid,
         updated_at = now()
   WHERE method_code = v_code
   RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'method', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_payout_method_config(text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- B.2 Expose Full Split Payout Details & Direct PayPal Status to Admin Panel
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_request_splits_details(p_request_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.gem_withdrawal_requests%ROWTYPE;
  v_splits jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'split_id', s.id,
        'payout_method', s.payout_method,
        'gems_amount', s.gems_amount,
        'payout_usd', famo_withdrawal_pricing.split_usd(s.id),
        'recharge_agent_id', s.recharge_agent_id,
        'payout_details', COALESCE(s.payout_details, '{}'::jsonb),
        'note', s.note,
        'status', s.status
      )
      ORDER BY s.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_splits
  FROM public.gem_withdrawal_splits s
  WHERE s.request_id = p_request_id;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req.id,
    'status', v_req.status,
    'payout_usd', v_req.payout_usd,
    'direct_payout_provider', v_req.direct_payout_provider,
    'direct_payout_batch_id', v_req.direct_payout_batch_id,
    'direct_payout_status', v_req.direct_payout_status,
    'direct_payout_at', v_req.direct_payout_at,
    'splits', v_splits
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_get_request_splits_details(bigint) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_list_direct_payment_splits();
CREATE OR REPLACE FUNCTION public.admin_list_direct_payment_splits()
 RETURNS TABLE(
   split_id bigint,
   request_id bigint,
   payout_method text,
   gems_amount integer,
   payout_usd numeric,
   status text,
   note text,
   agency_name text,
   agent_name text,
   agent_profile_id bigint,
   created_at timestamp with time zone,
   payout_details jsonb,
   direct_payout_batch_id text,
   direct_payout_status text
 )
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    s.id AS split_id,
    s.request_id,
    s.payout_method,
    s.gems_amount,
    famo_withdrawal_pricing.split_usd(s.id) AS payout_usd,
    s.status,
    s.note,
    a.name AS agency_name,
    p.name AS agent_name,
    p.profile_id AS agent_profile_id,
    s.created_at,
    COALESCE(s.payout_details, '{}'::jsonb) AS payout_details,
    r.direct_payout_batch_id,
    r.direct_payout_status
  FROM public.gem_withdrawal_splits s
  JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
  LEFT JOIN public.agencies a ON a.owner_user_id = r.user_id
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE s.payout_method <> 'recharge_agent'
    AND s.status IN ('approved', 'paid')
  ORDER BY
    CASE s.status WHEN 'approved' THEN 1 ELSE 2 END,
    s.created_at DESC;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_direct_payment_splits() TO authenticated;

-- ---------------------------------------------------------------------------
-- B.3 Enforce Visible & Enabled Payout Methods in create_gem_withdrawal_request
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_gem_withdrawal_request(p_splits jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_total_gems bigint := 0;
  v_split jsonb;
  v_split_gems integer;
  v_split_method text;
  v_split_agent_id bigint;
  v_split_note text;
  v_first_method text := NULL;
  v_is_mixed_methods boolean := false;
  v_first_agent_id bigint := NULL;
  v_is_mixed_agents boolean := false;
  v_final_payout_method text;
  v_final_agent_id bigint;
  v_compact_summary text := '';
  v_request_id bigint;
  v_cycle_month date;
  v_cycle_id bigint;
  v_quote jsonb;
  v_mem jsonb;
  v_mem_uid uuid;
  v_mem_wallet public.wallets%rowtype;
  v_mem_take bigint;
  v_is_cycle_request boolean := false;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'splits_required');
  END IF;

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_gems := (v_split->>'gems')::int;
    v_split_method := lower(coalesce(v_split->>'payout_method', ''));
    v_split_agent_id := (v_split->>'recharge_agent_id')::bigint;
    v_split_note := coalesce(v_split->>'note', '');

    IF v_split_gems IS NULL OR v_split_gems <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_gems_amount_in_split');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.payout_methods_config pmc
      WHERE pmc.method_code = v_split_method
        AND pmc.is_visible = true
        AND pmc.is_enabled = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'payout_method_unavailable', 'method', v_split_method);
    END IF;

    v_total_gems := v_total_gems + v_split_gems;

    IF v_first_method IS NULL THEN v_first_method := v_split_method;
    ELSIF v_first_method <> v_split_method THEN v_is_mixed_methods := true; END IF;

    IF v_split_method = 'recharge_agent' THEN
      IF v_first_agent_id IS NULL AND v_split_agent_id IS NOT NULL THEN
        v_first_agent_id := v_split_agent_id;
      ELSIF v_first_agent_id IS NOT NULL AND v_split_agent_id IS NOT NULL AND v_first_agent_id <> v_split_agent_id THEN
        v_is_mixed_agents := true;
      END IF;
    END IF;

    v_compact_summary := v_compact_summary || format('[%s: %s gems] ', v_split_method, v_split_gems);
  END LOOP;

  v_cycle_id := famo_withdrawal_pricing.ensure_leader_open_cycle(v_user_id);

  IF v_cycle_id IS NOT NULL THEN
    v_is_cycle_request := true;
    SELECT cycle_month INTO v_cycle_month FROM public.agency_withdrawal_cycles WHERE id = v_cycle_id;
    v_quote := famo_withdrawal_pricing.source_quote(v_user_id, v_cycle_id);

    IF COALESCE((v_quote->>'usd_cents')::bigint, 0) < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', (v_quote->>'payout_usd')::numeric
      );
    END IF;

    IF v_total_gems <> (v_quote->>'withdrawable_gems')::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'withdrawal_tier_amount_mismatch',
        'expected_gems', (v_quote->>'withdrawable_gems')::bigint
      );
    END IF;
  ELSE
    v_cycle_month := date_trunc('month', now())::date;
    IF NOT public.is_withdrawal_window(now()) THEN
      IF NOT EXISTS (
        SELECT 1 FROM agency_withdrawal_overrides o
        WHERE o.agency_user_id = v_user_id AND o.enabled = true AND now() BETWEEN o.starts_at AND o.ends_at
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
      END IF;
    END IF;

    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;
    v_quote := famo_withdrawal_pricing.quote(GREATEST(0, COALESCE(v_wallet.gems, 0)));

    IF COALESCE((v_quote->>'usd_cents')::bigint, 0) < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', (v_quote->>'payout_usd')::numeric
      );
    END IF;

    IF v_total_gems <> (v_quote->>'withdrawable_gems')::bigint OR v_wallet.gems < v_total_gems THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
    END IF;

    UPDATE public.wallets
    SET gems = gems - v_total_gems,
        gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
        updated_at = now()
    WHERE user_id = v_user_id;
  END IF;

  v_final_payout_method := CASE WHEN v_is_mixed_methods THEN NULL ELSE v_first_method END;
  v_final_agent_id := CASE WHEN v_final_payout_method = 'recharge_agent' AND NOT v_is_mixed_agents THEN v_first_agent_id ELSE NULL END;

  IF p_note IS NOT NULL AND p_note <> '' THEN
    v_compact_summary := 'User Note: ' || p_note || ' | Splits: ' || v_compact_summary;
  ELSE
    v_compact_summary := 'Splits: ' || v_compact_summary;
  END IF;

  INSERT INTO public.gem_withdrawal_requests (
    user_id, gems_requested, status, payout_method, recharge_agent_id,
    admin_note, created_at, cycle_month, cycle_id
  )
  VALUES (
    v_user_id, v_total_gems, 'pending', v_final_payout_method, v_final_agent_id,
    v_compact_summary, now(), v_cycle_month, v_cycle_id
  )
  RETURNING id INTO v_request_id;

  IF v_is_cycle_request THEN
    FOR v_mem IN SELECT * FROM jsonb_array_elements(COALESCE(v_quote->'delegated_members', '[]'::jsonb))
    LOOP
      v_mem_uid := (v_mem->>'user_id')::uuid;
      v_mem_take := (v_mem->>'withdrawable_gems')::bigint;
      IF v_mem_take > 0 THEN
        SELECT * INTO v_mem_wallet FROM public.wallets WHERE user_id = v_mem_uid FOR UPDATE;
        IF NOT FOUND OR COALESCE(v_mem_wallet.gems, 0) < v_mem_take THEN
          RAISE EXCEPTION 'delegated_member_insufficient_gems';
        END IF;

        UPDATE public.wallets
        SET gems = gems - v_mem_take,
            gems_on_hold = COALESCE(gems_on_hold, 0) + v_mem_take,
            updated_at = now()
        WHERE user_id = v_mem_uid;

        INSERT INTO public.family_group_withdrawal_items (
          request_id, agency_id, member_user_id, available_gems, withdrawable_gems,
          carried_gems, payout_usd, usd_cents, state
        )
        VALUES (
          v_request_id,
          (v_mem->>'agency_id')::uuid,
          v_mem_uid,
          (v_mem->>'available_gems')::bigint,
          v_mem_take,
          (v_mem->>'carried_gems')::bigint,
          (v_mem->>'payout_usd')::numeric,
          (v_mem->>'usd_cents')::bigint,
          'reserved'
        );

        INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
        VALUES (
          v_mem_uid,
          'family_group_withdrawal_hold',
          -v_mem_take,
          'Reserved in Family Group Withdrawal #' || v_request_id,
          jsonb_build_object('request_id', v_request_id, 'leader_user_id', v_user_id)
        );
      END IF;
    END LOOP;
  END IF;

  PERFORM famo_private.record_withdrawal_funding(v_request_id, CASE WHEN v_is_cycle_request THEN 'cycle' ELSE 'wallet_hold' END);

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    INSERT INTO public.gem_withdrawal_splits (
      request_id, payout_method, gems_amount, recharge_agent_id, payout_details, note, status
    )
    VALUES (
      v_request_id,
      lower(coalesce(v_split->>'payout_method', '')),
      (v_split->>'gems')::int,
      (v_split->>'recharge_agent_id')::bigint,
      coalesce(v_split->'payout_details', '{}'::jsonb),
      v_split->>'note',
      'pending'
    );
  END LOOP;

  PERFORM famo_withdrawal_pricing.freeze_request(v_request_id);

  IF v_is_cycle_request THEN
    INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request_cycle', 0,
      'Cycle group withdrawal #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'cycle_id', v_cycle_id, 'payout_usd', (v_quote->>'payout_usd')::numeric)
    );
    RETURN jsonb_build_object(
      'success', true,
      'request_id', v_request_id,
      'payout_usd', (v_quote->>'payout_usd')::numeric,
      'cycle_withdrawable_remaining', 0
    );
  ELSE
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request', 0, -v_total_gems,
      'Withdrawal request #' || v_request_id,
      jsonb_build_object('request_id', v_request_id)
    );
    RETURN jsonb_build_object('success', true, 'request_id', v_request_id, 'payout_usd', (v_quote->>'payout_usd')::numeric);
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

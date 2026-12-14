-- Famo Pulse (Famo Crush) enhancements & Admin-Gated Permanent User Referrals:
-- 1. 3 free welcome messages (once per account, applied to all existing & future profiles) + readable replies.
-- 2. True mutual match only (no synthetic demo auto-match on one-sided likes) + my_likes list in inbox.
-- 3. Admin-gated permanent user referral system paying 5% commission in Gems on referred recharges.

ALTER TABLE famo_private.dating_profiles
  ADD COLUMN IF NOT EXISTS welcome_messages_remaining integer NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'famo_private.dating_profiles'::regclass
      AND conname = 'dating_profiles_welcome_messages_non_negative_chk'
  ) THEN
    ALTER TABLE famo_private.dating_profiles
      ADD CONSTRAINT dating_profiles_welcome_messages_non_negative_chk
      CHECK (welcome_messages_remaining >= 0);
  END IF;
END
$$;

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
  v_w_msg integer := 3;
  v_cfg_w_msg integer := 3;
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
  v_cfg_w_msg := GREATEST(0, COALESCE((v_ce->>'welcome_free_messages')::integer, 3));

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
    v_w_msg := GREATEST(0, COALESCE(v_dp.welcome_messages_remaining, 0));
  ELSE
    v_w_super := GREATEST(0, COALESCE((v_ce->>'welcome_free_super_likes')::integer, 1));
    v_w_rewind := GREATEST(0, COALESCE((v_ce->>'welcome_free_rewinds')::integer, 2));
    v_w_msg := v_cfg_w_msg;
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
    'messages_remaining', CASE WHEN v_can_chat THEN NULL ELSE v_w_msg END,
    'welcome_messages_remaining', v_w_msg,
    'can_send_welcome_message', (v_w_msg > 0),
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
      'welcome_free_rewinds', COALESCE((v_ce->>'welcome_free_rewinds')::integer, 2),
      'welcome_free_messages', v_cfg_w_msg
    )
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
  v_has_sent_in_thread boolean := false;
  v_can_read boolean := false;
  v_can_send boolean := false;
  v_w_msg integer := 0;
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
  v_w_msg := GREATEST(0, COALESCE(v_me.welcome_messages_remaining, 0));

  SELECT EXISTS (
    SELECT 1
    FROM famo_private.dating_messages dm
    WHERE dm.match_id = v_match.id
      AND dm.sender_player_id = v_me.id
  ) INTO v_has_sent_in_thread;

  v_can_read := (v_can_chat OR v_has_sent_in_thread);
  v_can_send := (v_can_chat OR v_w_msg > 0);

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  IF v_can_read THEN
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
          WHEN v_can_read OR dm.sender_player_id = v_me.id THEN dm.body
          ELSE ''
        END,
        'preview_snippet', CASE
          WHEN v_can_read OR dm.sender_player_id = v_me.id THEN NULL
          WHEN char_length(dm.body) > 22 THEN left(dm.body, 22) || '…'
          ELSE dm.body
        END,
        'is_locked', (NOT v_can_read AND dm.sender_player_id <> v_me.id),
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
    'messages_locked', NOT v_can_read,
    'thread_unlocked', v_can_read,
    'can_read_thread', v_can_read,
    'can_send_message', v_can_send,
    'has_sent_in_thread', v_has_sent_in_thread,
    'welcome_messages_remaining', v_w_msg,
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
  v_used_welcome_msg boolean := false;
  v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_body) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_chat:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid FOR UPDATE;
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
    IF COALESCE(v_me.welcome_messages_remaining, 0) > 0 THEN
      UPDATE famo_private.dating_profiles
      SET welcome_messages_remaining = GREATEST(0, welcome_messages_remaining - 1),
          updated_at = now()
      WHERE id = v_me.id;
      v_used_welcome_msg := true;
    ELSE
      RETURN jsonb_build_object(
        'success', false,
        'error', 'subscription_required',
        'entitlements', v_quotas
      );
    END IF;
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
    'sent_message_id', v_msg_id,
    'used_welcome_message', v_used_welcome_msg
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

  -- Mutual match ONLY when the target profile has genuinely already liked/super-liked the actor.
  IF p_direction IN ('like', 'super_like') THEN
    SELECT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes rev
      WHERE rev.actor_player_id = v_target.id
        AND rev.target_player_id = v_me.id
        AND rev.direction IN ('like', 'super_like')
    ) INTO v_matched;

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
  v_my_likes jsonb := '[]'::jsonb;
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
      CASE WHEN m.player_low = v_me.id THEN m.player_high ELSE m.player_low END AS peer_id,
      (
        v_can_chat OR EXISTS (
          SELECT 1
          FROM famo_private.dating_messages dm2
          WHERE dm2.match_id = m.id
            AND dm2.sender_player_id = v_me.id
        )
      ) AS can_read_thread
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
        'is_message_locked', NOT mm.can_read_thread,
        'thread_unlocked', mm.can_read_thread,
        'can_read_thread', mm.can_read_thread,
        'unread_count', (
          SELECT count(*)::integer FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
            AND dm.sender_player_id <> v_me.id
            AND dm.read_at IS NULL
        ),
        'last_message', (
          SELECT jsonb_build_object(
            'body', CASE
              WHEN mm.can_read_thread OR dm.sender_player_id = v_me.id THEN dm.body
              WHEN dm.kind = 'profile_share' THEN dm.body
              WHEN char_length(dm.body) > 26 THEN left(dm.body, 26) || '…'
              ELSE dm.body
            END,
            'kind', dm.kind,
            'is_mine', dm.sender_player_id = v_me.id,
            'is_locked', (NOT mm.can_read_thread AND dm.sender_player_id <> v_me.id),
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

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', p.display_name,
        'age', p.age,
        'country_code', p.country_code,
        'city', p.city,
        'direction', sw.direction,
        'liked_at', sw.created_at,
        'photo_url', (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url'),
        'is_matched', (m.id IS NOT NULL),
        'match_id', m.id
      )
      ORDER BY sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_my_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.target_player_id
  LEFT JOIN famo_private.dating_matches m
    ON m.status = 'active'
   AND m.player_low = least(v_me.id, p.id)
   AND m.player_high = greatest(v_me.id, p.id)
  WHERE sw.actor_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  RETURN jsonb_build_object(
    'success', true,
    'matches', v_matches,
    'likes_you', v_likes,
    'my_likes', v_my_likes,
    'entitlements', v_quotas
  );
END;
$function$;

-- =============================================================================
-- Admin-Gated Permanent Personal Referral System (5% Gems Commission)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.user_referral_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  referral_code text UNIQUE NOT NULL,
  commission_rate numeric(5,2) NOT NULL DEFAULT 5.00 CHECK (commission_rate >= 0 AND commission_rate <= 25),
  enabled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  enabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_referrals (
  referred_user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  referrer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referral_code text NOT NULL,
  commission_rate numeric(5,2) NOT NULL DEFAULT 5.00 CHECK (commission_rate >= 0 AND commission_rate <= 25),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referred_user_id <> referrer_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_referrals_referrer_id
  ON public.user_referrals (referrer_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_referral_earnings (
  id bigserial PRIMARY KEY,
  referrer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recharge_amount_coins integer NOT NULL CHECK (recharge_amount_coins > 0),
  commission_gems integer NOT NULL CHECK (commission_gems >= 0),
  commission_rate numeric(5,2) NOT NULL DEFAULT 5.00,
  source_kind text NOT NULL DEFAULT 'recharge',
  source_ref_id text,
  status text NOT NULL DEFAULT 'paid',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_referral_earnings_source_ref
  ON public.user_referral_earnings (source_kind, source_ref_id)
  WHERE source_ref_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_referral_earnings_referrer_referred
  ON public.user_referral_earnings (referrer_user_id, referred_user_id, created_at DESC);

ALTER TABLE public.user_referral_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_referral_earnings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_referral_settings' AND policyname = 'Users read own enabled referral setting'
  ) THEN
    CREATE POLICY "Users read own enabled referral setting"
      ON public.user_referral_settings FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id AND enabled = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_referrals' AND policyname = 'Referrers read own referred accounts'
  ) THEN
    CREATE POLICY "Referrers read own referred accounts"
      ON public.user_referrals FOR SELECT
      TO authenticated
      USING (auth.uid() = referrer_user_id OR auth.uid() = referred_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_referral_earnings' AND policyname = 'Referrers read own referral earnings'
  ) THEN
    CREATE POLICY "Referrers read own referral earnings"
      ON public.user_referral_earnings FOR SELECT
      TO authenticated
      USING (auth.uid() = referrer_user_id);
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_get_user_referral_summary(p_target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_setting public.user_referral_settings%ROWTYPE;
  v_ref_count integer := 0;
  v_total_coins bigint := 0;
  v_total_gems bigint := 0;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_user_required');
  END IF;

  SELECT * INTO v_setting
  FROM public.user_referral_settings
  WHERE user_id = p_target_user_id;

  SELECT count(*)::integer INTO v_ref_count
  FROM public.user_referrals ur
  WHERE ur.referrer_user_id = p_target_user_id
    AND ur.is_active = true;

  SELECT
    coalesce(sum(e.recharge_amount_coins), 0)::bigint,
    coalesce(sum(e.commission_gems), 0)::bigint
  INTO v_total_coins, v_total_gems
  FROM public.user_referral_earnings e
  WHERE e.referrer_user_id = p_target_user_id
    AND e.status <> 'reversed';

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_target_user_id,
    'enabled', COALESCE(v_setting.enabled, false),
    'referral_code', v_setting.referral_code,
    'commission_rate', COALESCE(v_setting.commission_rate, 5.00),
    'referred_count', v_ref_count,
    'total_recharged_coins', v_total_coins,
    'total_commission_gems', v_total_gems
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_user_referral_access(
  p_target_user_id uuid,
  p_enabled boolean,
  p_commission_rate numeric DEFAULT 5.00
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rate numeric(5,2) := ROUND(GREATEST(0::numeric, LEAST(25::numeric, COALESCE(p_commission_rate, 5.00))), 2);
  v_existing public.user_referral_settings%ROWTYPE;
  v_code text;
  v_attempt integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_referral_settings
  WHERE user_id = p_target_user_id;

  IF FOUND AND COALESCE(btrim(v_existing.referral_code), '') <> '' THEN
    v_code := v_existing.referral_code;
  ELSE
    LOOP
      v_attempt := v_attempt + 1;
      v_code := 'FM' || upper(substr(md5(p_target_user_id::text || clock_timestamp()::text || v_attempt::text || random()::text), 1, 6));
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.user_referral_settings s WHERE upper(s.referral_code) = v_code
      ) AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE upper(COALESCE(p.referral_code, '')) = v_code
      ) AND NOT EXISTS (
        SELECT 1 FROM public.agencies a WHERE upper(COALESCE(a.agency_code, '')) = v_code
      );
      IF v_attempt >= 12 THEN
        v_code := 'FM' || upper(replace(substr(gen_random_uuid()::text, 1, 8), '-', ''));
        EXIT;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.user_referral_settings (
    user_id, enabled, referral_code, commission_rate, enabled_by, enabled_at, created_at, updated_at
  )
  VALUES (
    p_target_user_id,
    COALESCE(p_enabled, false),
    v_code,
    v_rate,
    CASE WHEN COALESCE(p_enabled, false) THEN v_uid ELSE NULL END,
    CASE WHEN COALESCE(p_enabled, false) THEN now() ELSE NULL END,
    now(),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    commission_rate = EXCLUDED.commission_rate,
    enabled_by = CASE WHEN EXCLUDED.enabled THEN v_uid ELSE public.user_referral_settings.enabled_by END,
    enabled_at = CASE WHEN EXCLUDED.enabled AND public.user_referral_settings.enabled = false THEN now() ELSE public.user_referral_settings.enabled_at END,
    updated_at = now();

  UPDATE public.user_referrals
  SET commission_rate = v_rate
  WHERE referrer_user_id = p_target_user_id
    AND is_active = true;

  RETURN public.admin_get_user_referral_summary(p_target_user_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_user_referral(p_referred_user_id uuid, p_referral_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(COALESCE(p_referral_code, '')));
  v_setting public.user_referral_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_referred_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_referral_code');
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_referrals WHERE referred_user_id = v_uid)
     OR EXISTS (SELECT 1 FROM public.agency_referrals WHERE referred_user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_referred');
  END IF;

  SELECT * INTO v_setting
  FROM public.user_referral_settings
  WHERE upper(btrim(referral_code)) = v_code
    AND enabled = true
    AND user_id <> v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_referral_code');
  END IF;

  INSERT INTO public.user_referrals (
    referred_user_id, referrer_user_id, referral_code, commission_rate, is_active, created_at
  )
  VALUES (
    v_uid, v_setting.user_id, v_setting.referral_code, COALESCE(v_setting.commission_rate, 5.00), true, now()
  )
  ON CONFLICT (referred_user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'referrer_user_id', v_setting.user_id,
    'referral_code', v_setting.referral_code,
    'commission_rate', COALESCE(v_setting.commission_rate, 5.00)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_user_referral_hub()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_setting public.user_referral_settings%ROWTYPE;
  v_rows jsonb := '[]'::jsonb;
  v_ref_count integer := 0;
  v_total_coins bigint := 0;
  v_total_gems bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_setting
  FROM public.user_referral_settings
  WHERE user_id = v_uid
    AND enabled = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'enabled', false
    );
  END IF;

  WITH per_user AS (
    SELECT
      ur.referred_user_id,
      ur.created_at AS joined_at,
      ur.commission_rate,
      p.profile_id,
      COALESCE(NULLIF(btrim(p.name), ''), 'Famo Member') AS display_name,
      p.avatar_url,
      COALESCE(SUM(CASE WHEN e.status <> 'reversed' THEN e.recharge_amount_coins ELSE 0 END), 0)::bigint AS total_recharged_coins,
      COALESCE(SUM(CASE WHEN e.status <> 'reversed' THEN e.commission_gems ELSE 0 END), 0)::bigint AS commission_gems_earned,
      COUNT(CASE WHEN e.status <> 'reversed' THEN e.id ELSE NULL END)::integer AS recharge_count,
      MAX(CASE WHEN e.status <> 'reversed' THEN e.created_at ELSE NULL END) AS last_recharge_at
    FROM public.user_referrals ur
    JOIN public.profiles p ON p.id = ur.referred_user_id
    LEFT JOIN public.user_referral_earnings e
      ON e.referrer_user_id = v_uid
     AND e.referred_user_id = ur.referred_user_id
    WHERE ur.referrer_user_id = v_uid
      AND ur.is_active = true
    GROUP BY ur.referred_user_id, ur.created_at, ur.commission_rate, p.profile_id, p.name, p.avatar_url
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'referred_user_id', pu.referred_user_id,
          'profile_id', pu.profile_id,
          'display_name', pu.display_name,
          'avatar_url', pu.avatar_url,
          'joined_at', pu.joined_at,
          'commission_rate', pu.commission_rate,
          'total_recharged_coins', pu.total_recharged_coins,
          'commission_gems_earned', pu.commission_gems_earned,
          'recharge_count', pu.recharge_count,
          'last_recharge_at', pu.last_recharge_at
        )
        ORDER BY pu.total_recharged_coins DESC, pu.joined_at DESC
      ),
      '[]'::jsonb
    ),
    COUNT(*)::integer,
    COALESCE(SUM(pu.total_recharged_coins), 0)::bigint,
    COALESCE(SUM(pu.commission_gems_earned), 0)::bigint
  INTO v_rows, v_ref_count, v_total_coins, v_total_gems
  FROM per_user pu;

  RETURN jsonb_build_object(
    'success', true,
    'enabled', true,
    'referral_code', v_setting.referral_code,
    'commission_rate', COALESCE(v_setting.commission_rate, 5.00),
    'totals', jsonb_build_object(
      'referred_count', v_ref_count,
      'total_recharged_coins', v_total_coins,
      'total_commission_gems', v_total_gems
    ),
    'referred_users', v_rows
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.process_referral_commission_on_recharge(
  p_user_id uuid,
  p_coins_purchased integer,
  p_source_kind text DEFAULT 'recharge'::text,
  p_source_ref_id text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_referral RECORD;
  v_user_ref RECORD;
  v_agency public.agencies%rowtype;
  v_commission_coins integer;
  v_commission_gems integer;
  v_clean_kind text := COALESCE(NULLIF(btrim(p_source_kind), ''), 'recharge');
  v_clean_ref text := NULLIF(btrim(COALESCE(p_source_ref_id, '')), '');
  v_earn_id bigint;
  v_eff_rate numeric(5,2);
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_coins_purchased, 0) <= 0 THEN RETURN; END IF;

  -- 1) Existing agency referral track (if present)
  SELECT * INTO v_referral FROM public.agency_referrals
  WHERE referred_user_id = p_user_id AND is_active = true AND expires_at > now() LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_agency FROM public.agencies
    WHERE (v_referral.agency_id IS NOT NULL AND id = v_referral.agency_id)
       OR (v_referral.agency_id IS NULL AND owner_user_id = v_referral.agent_user_id)
    ORDER BY created_at DESC LIMIT 1;

    IF v_agency.id IS NOT NULL AND (NOT COALESCE(v_agency.is_active, false) OR v_agency.banned_at IS NOT NULL OR NOT COALESCE(v_agency.referral_enabled, true)) THEN
      RETURN;
    END IF;

    IF v_clean_ref IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.agency_referral_earnings WHERE source_kind = v_clean_kind AND source_ref_id = v_clean_ref
    ) THEN
      RETURN;
    END IF;

    v_commission_coins := floor(p_coins_purchased * COALESCE(v_referral.commission_rate, 0) / 100.0)::integer;
    IF v_commission_coins <= 0 THEN RETURN; END IF;

    PERFORM public.ensure_wallet(v_referral.agent_user_id);
    UPDATE public.wallets SET coins = coins + v_commission_coins, updated_at = now() WHERE user_id = v_referral.agent_user_id;

    INSERT INTO public.agency_referral_earnings (
      agent_user_id, referred_user_id, recharge_amount_coins, commission_coins, commission_rate,
      agency_id, source_kind, source_ref_id, status
    )
    VALUES (
      v_referral.agent_user_id, p_user_id, p_coins_purchased, v_commission_coins, v_referral.commission_rate,
      v_agency.id, v_clean_kind, v_clean_ref, 'paid'
    )
    RETURNING id INTO v_earn_id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_referral.agent_user_id, 'referral_commission', v_commission_coins,
      'Referral commission (' || v_referral.commission_rate || '%) from invited user recharge',
      jsonb_build_object('referred_user_id', p_user_id, 'agency_id', v_agency.id, 'recharge_amount_coins', p_coins_purchased, 'commission_rate', v_referral.commission_rate, 'source_kind', v_clean_kind, 'source_ref_id', v_clean_ref)
    );

    IF v_agency.id IS NOT NULL AND v_agency.division_id IS NOT NULL THEN
      PERFORM famo_private.credit_regional_division_commission(
        v_agency.division_id, 'family_ad_volume', 'ref_earn:' || v_earn_id::text,
        p_coins_purchased::bigint, v_agency.id, NULL
      );
    END IF;
    RETURN;
  END IF;

  -- 2) Admin-gated permanent personal referral track (5% in Gems, e.g. 100 coins -> 5 gems)
  SELECT ur.*, urs.enabled AS setting_enabled, urs.commission_rate AS setting_rate
  INTO v_user_ref
  FROM public.user_referrals ur
  JOIN public.user_referral_settings urs ON urs.user_id = ur.referrer_user_id
  WHERE ur.referred_user_id = p_user_id
    AND ur.is_active = true
    AND urs.enabled = true
  LIMIT 1;

  IF NOT FOUND THEN RETURN; END IF;

  IF v_clean_ref IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_referral_earnings WHERE source_kind = v_clean_kind AND source_ref_id = v_clean_ref
  ) THEN
    RETURN;
  END IF;

  v_eff_rate := GREATEST(0::numeric, COALESCE(v_user_ref.setting_rate, v_user_ref.commission_rate, 5.00));
  v_commission_gems := floor(p_coins_purchased * v_eff_rate / 100.0)::integer;
  IF v_commission_gems <= 0 THEN RETURN; END IF;

  PERFORM public.ensure_wallet(v_user_ref.referrer_user_id);
  UPDATE public.wallets
  SET gems = COALESCE(gems, 0) + v_commission_gems,
      updated_at = now()
  WHERE user_id = v_user_ref.referrer_user_id;

  INSERT INTO public.user_referral_earnings (
    referrer_user_id, referred_user_id, recharge_amount_coins, commission_gems, commission_rate,
    source_kind, source_ref_id, status
  )
  VALUES (
    v_user_ref.referrer_user_id, p_user_id, p_coins_purchased, v_commission_gems, v_eff_rate,
    v_clean_kind, v_clean_ref, 'paid'
  );

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_user_ref.referrer_user_id,
    'user_referral_commission',
    0,
    v_commission_gems,
    'User referral commission (' || v_eff_rate || '% in Gems) from invited account recharge',
    jsonb_build_object(
      'referred_user_id', p_user_id,
      'recharge_amount_coins', p_coins_purchased,
      'commission_gems', v_commission_gems,
      'commission_rate', v_eff_rate,
      'source_kind', v_clean_kind,
      'source_ref_id', v_clean_ref
    )
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_get_user_referral_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_referral_access(uuid, boolean, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_user_referral(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_user_referral_hub() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_user_referral_summary(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.admin_set_user_referral_access(uuid, boolean, numeric) FROM anon;
REVOKE ALL ON FUNCTION public.register_user_referral(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.get_my_user_referral_hub() FROM anon;

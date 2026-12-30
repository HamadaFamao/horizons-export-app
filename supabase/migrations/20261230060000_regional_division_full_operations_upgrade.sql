-- =============================================================================
-- Migration: 20261230060000_regional_division_full_operations_upgrade.sql
-- Purpose: All 6 approved Regional Sub-Administration upgrades:
--   1. Separated Regional Division Earnings Wallet (earnings_coins_balance /
--      earnings_coins_on_hold on regional_divisions; never mixes with personal wallet).
--   2. Regional Partner Recruitment Links (source_division_id on partner_onboarding_offers,
--      regional_division_create_partner_offer RPC, HQ notification on submit, auto-link on approve).
--   3. Agency Performance Analytics + Regional Pre-Review of Recharge Agent Withdrawal Proofs.
--   4. Self-Managed Division Team (max 12 active assistants) with 5 granular permissions.
--   5. Wholesale pricing for Recharge Agent Coin transfers + Monthly Regional Cash Withdrawals.
--   6. Scoped Temporary Moderation (5-60 min temp bans on users, voice rooms, live broadcasts)
--      with instant HQ escalation and final decision workflow.
-- Language rule: Canonical English in ALL SQL notifications, reports, and wallet events.
-- Notifications rule: Always use type = 'system_notice' per notifications_type_check.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. Separated Regional Division Earnings Wallet
-- =============================================================================
ALTER TABLE public.regional_divisions
  ADD COLUMN IF NOT EXISTS earnings_coins_balance bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS earnings_coins_on_hold bigint NOT NULL DEFAULT 0;

ALTER TABLE public.regional_divisions
  DROP CONSTRAINT IF EXISTS regional_divisions_earnings_coins_balance_check;
ALTER TABLE public.regional_divisions
  ADD CONSTRAINT regional_divisions_earnings_coins_balance_check
  CHECK (earnings_coins_balance >= 0);

ALTER TABLE public.regional_divisions
  DROP CONSTRAINT IF EXISTS regional_divisions_earnings_coins_on_hold_check;
ALTER TABLE public.regional_divisions
  ADD CONSTRAINT regional_divisions_earnings_coins_on_hold_check
  CHECK (earnings_coins_on_hold >= 0);

ALTER TABLE public.regional_division_coin_transfers
  ADD COLUMN IF NOT EXISTS pricing_mode text NOT NULL DEFAULT 'retail',
  ADD COLUMN IF NOT EXISTS applied_bonus_pct numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_usd numeric(12,2) NULL;

ALTER TABLE public.regional_division_coin_transfers
  DROP CONSTRAINT IF EXISTS regional_division_coin_transfers_pricing_mode_check;
ALTER TABLE public.regional_division_coin_transfers
  ADD CONSTRAINT regional_division_coin_transfers_pricing_mode_check
  CHECK (pricing_mode IN ('retail', 'wholesale'));

-- Helper: wholesale tier bonus matching compute_recharge_agent_wholesale_compensation
CREATE OR REPLACE FUNCTION famo_private.compute_division_transfer_valuation(
  p_amount_coins bigint,
  p_target_type text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_coins bigint := GREATEST(0, COALESCE(p_amount_coins, 0));
  v_coins_per_usd numeric := 1000;
  v_bonus_pct numeric(5,2) := 0;
  v_effective_rate numeric := 1000;
  v_retail_usd numeric := 0;
  v_est_usd numeric := 0;
  v_tier record;
BEGIN
  SELECT GREATEST(1, COALESCE(NULLIF((c.config->>'coins_per_usd')::numeric, 0), 1000))
  INTO v_coins_per_usd
  FROM public.phase6_platform_config c
  ORDER BY c.id ASC
  LIMIT 1;
  v_coins_per_usd := COALESCE(v_coins_per_usd, 1000);

  IF v_coins <= 0 THEN
    RETURN jsonb_build_object(
      'pricing_mode', CASE WHEN lower(COALESCE(p_target_type, '')) = 'recharge_agent' THEN 'wholesale' ELSE 'retail' END,
      'coins_per_usd', v_coins_per_usd,
      'applied_bonus_pct', CASE WHEN lower(COALESCE(p_target_type, '')) = 'recharge_agent' THEN 5 ELSE 0 END,
      'effective_coins_per_usd', v_coins_per_usd,
      'estimated_usd', 0,
      'retail_usd', 0
    );
  END IF;

  v_retail_usd := round(v_coins::numeric / v_coins_per_usd, 2);

  IF lower(COALESCE(p_target_type, '')) = 'recharge_agent' THEN
    -- Base wholesale bonus below $1,000 tier is +5%
    v_bonus_pct := 5.00;
    -- Match highest wholesale tier where coin amount covers tier minimum at that tier's effective rate
    FOR v_tier IN
      SELECT t.min_purchase_usd, t.max_purchase_usd, t.bonus_percentage
      FROM public.recharge_agent_discount_tiers t
      WHERE t.is_active = true
      ORDER BY t.min_purchase_usd DESC
    LOOP
      IF (v_coins::numeric / (v_coins_per_usd * (1 + v_tier.bonus_percentage / 100.0))) >= v_tier.min_purchase_usd THEN
        v_bonus_pct := round(v_tier.bonus_percentage::numeric, 2);
        EXIT;
      END IF;
    END LOOP;

    v_effective_rate := v_coins_per_usd * (1 + v_bonus_pct / 100.0);
    v_est_usd := round(v_coins::numeric / v_effective_rate, 2);

    RETURN jsonb_build_object(
      'pricing_mode', 'wholesale',
      'coins_per_usd', v_coins_per_usd,
      'applied_bonus_pct', v_bonus_pct,
      'effective_coins_per_usd', round(v_effective_rate, 2),
      'estimated_usd', v_est_usd,
      'retail_usd', v_retail_usd
    );
  END IF;

  RETURN jsonb_build_object(
    'pricing_mode', 'retail',
    'coins_per_usd', v_coins_per_usd,
    'applied_bonus_pct', 0,
    'effective_coins_per_usd', v_coins_per_usd,
    'estimated_usd', v_retail_usd,
    'retail_usd', v_retail_usd
  );
END;
$function$;

-- Update credit_regional_division_commission to credit regional_divisions.earnings_coins_balance ONLY
CREATE OR REPLACE FUNCTION famo_private.credit_regional_division_commission(
  p_division_id uuid,
  p_source_kind text,
  p_source_ref text,
  p_base_coins bigint,
  p_agency_id uuid DEFAULT NULL::uuid,
  p_recharge_agent_id bigint DEFAULT NULL::bigint,
  p_fixed_bonus_coins bigint DEFAULT NULL::bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_div public.regional_divisions%rowtype;
  v_cfg jsonb;
  v_rd jsonb;
  v_cb jsonb;
  v_rate numeric(5,2) := 0;
  v_comm bigint := 0;
  v_base bigint := GREATEST(0, COALESCE(p_base_coins, 0));
  v_clean_ref text := NULLIF(btrim(COALESCE(p_source_ref, '')), '');
  v_is_comp boolean := false;
BEGIN
  IF p_division_id IS NULL OR v_clean_ref IS NULL THEN
    RETURN 0;
  END IF;

  IF p_source_kind NOT IN (
    'family_ad_volume',
    'recharge_wholesale',
    'influencer_sponsorship',
    'competition_daily',
    'competition_weekly',
    'competition_monthly',
    'competition_yearly_seasonal',
    'competition_pk_live',
    'competition_arcade_templates'
  ) THEN
    RETURN 0;
  END IF;

  v_is_comp := p_source_kind LIKE 'competition_%';

  IF NOT v_is_comp AND v_base <= 0 THEN
    RETURN 0;
  END IF;

  IF v_is_comp AND v_base <= 0 AND COALESCE(p_fixed_bonus_coins, 0) <= 0 THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_div
  FROM public.regional_divisions
  WHERE id = p_division_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_div.is_active OR v_div.director_user_id IS NULL THEN
    RETURN 0;
  END IF;

  IF EXISTS (SELECT 1 FROM public.regional_division_earnings WHERE source_ref = v_clean_ref) THEN
    RETURN 0;
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_rd := COALESCE(v_cfg->'regional_divisions', '{}'::jsonb);
  IF COALESCE((v_rd->>'enabled')::boolean, true) = false THEN
    RETURN 0;
  END IF;

  v_cb := COALESCE(v_rd->'competition_bonuses', '{}'::jsonb);
  IF v_is_comp AND COALESCE((v_cb->>'enabled')::boolean, true) = false THEN
    RETURN 0;
  END IF;

  IF p_fixed_bonus_coins IS NOT NULL AND p_fixed_bonus_coins > 0 THEN
    v_comm := p_fixed_bonus_coins;
    v_rate := 0;
  ELSIF p_source_kind = 'recharge_wholesale' THEN
    v_rate := COALESCE(v_div.recharge_volume_rate_pct, (v_rd->>'default_recharge_volume_rate_pct')::numeric, 1.50);
    v_rate := GREATEST(0, LEAST(10, v_rate));
    v_comm := floor(v_base * v_rate / 100.0)::bigint;
  ELSIF p_source_kind IN ('family_ad_volume', 'influencer_sponsorship') THEN
    v_rate := COALESCE(v_div.family_ad_rate_pct, (v_rd->>'default_family_ad_rate_pct')::numeric, 3.00);
    v_rate := GREATEST(0, LEAST(15, v_rate));
    v_comm := floor(v_base * v_rate / 100.0)::bigint;
  ELSE
    v_rate := CASE p_source_kind
      WHEN 'competition_daily' THEN COALESCE((v_cb->>'daily_pct')::numeric, 5)
      WHEN 'competition_weekly' THEN COALESCE((v_cb->>'weekly_pct')::numeric, 10)
      WHEN 'competition_monthly' THEN COALESCE((v_cb->>'monthly_pct')::numeric, 12)
      WHEN 'competition_yearly_seasonal' THEN COALESCE((v_cb->>'yearly_seasonal_pct')::numeric, 15)
      WHEN 'competition_pk_live' THEN COALESCE((v_cb->>'pk_live_pct')::numeric, 8)
      WHEN 'competition_arcade_templates' THEN COALESCE((v_cb->>'arcade_templates_pct')::numeric, 8)
      ELSE 0
    END;
    v_rate := GREATEST(0, LEAST(25, v_rate));
    v_comm := floor(v_base * v_rate / 100.0)::bigint;
  END IF;

  IF v_comm <= 0 THEN
    RETURN 0;
  END IF;

  INSERT INTO public.regional_division_earnings (
    division_id, director_user_id, source_kind, source_ref,
    agency_id, recharge_agent_id, base_coins, rate_pct, commission_coins, status
  )
  VALUES (
    v_div.id, v_div.director_user_id, p_source_kind, v_clean_ref,
    p_agency_id, p_recharge_agent_id, v_base, v_rate, v_comm, 'paid'
  )
  ON CONFLICT (source_ref) DO NOTHING;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Credit separated Regional Division Earnings Wallet (NOT director personal wallet)
  UPDATE public.regional_divisions
  SET earnings_coins_balance = earnings_coins_balance + v_comm,
      updated_at = now()
  WHERE id = v_div.id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_div.director_user_id,
    'regional_division_commission',
    0,
    CASE
      WHEN p_fixed_bonus_coins IS NOT NULL AND p_fixed_bonus_coins > 0 THEN
        'Regional division (' || v_div.name || ') podium bonus (+' || v_comm || ' Division Coins) on ' || p_source_kind
      ELSE
        'Regional division (' || v_div.name || ') commission (' || v_rate || '%, +' || v_comm || ' Division Coins) on ' || p_source_kind
    END,
    jsonb_build_object(
      'division_id', v_div.id,
      'wallet_scope', 'regional_division_earnings',
      'division_coins_delta', v_comm,
      'source_kind', p_source_kind,
      'source_ref', v_clean_ref,
      'base_coins', v_base,
      'rate_pct', v_rate,
      'fixed_bonus_coins', p_fixed_bonus_coins,
      'agency_id', p_agency_id,
      'recharge_agent_id', p_recharge_agent_id
    )
  );

  IF v_is_comp THEN
    BEGIN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_div.director_user_id,
        NULL,
        'system_notice',
        'regional_division_bonus',
        format(
          'Regional division bonus: +%s Coins (%s) credited to the "%s" Division Earnings Wallet for an affiliated winner!',
          v_comm, p_source_kind, v_div.name
        ),
        false
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN v_comm;
END;
$function$;

-- Update admin_reverse_division_earning to claw back from earnings_coins_balance ONLY
CREATE OR REPLACE FUNCTION public.admin_reverse_division_earning(p_earning_id uuid, p_reason text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.regional_division_earnings%rowtype;
  v_div public.regional_divisions%rowtype;
  v_debit bigint := 0;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.regional_division_earnings WHERE id = p_earning_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'earning_not_found'); END IF;
  IF v_row.status = 'reversed' THEN RETURN jsonb_build_object('success', false, 'error', 'already_reversed'); END IF;

  SELECT * INTO v_div FROM public.regional_divisions WHERE id = v_row.division_id FOR UPDATE;
  v_debit := LEAST(COALESCE(v_div.earnings_coins_balance, 0), v_row.commission_coins);

  IF v_debit > 0 THEN
    UPDATE public.regional_divisions
    SET earnings_coins_balance = earnings_coins_balance - v_debit,
        updated_at = now()
    WHERE id = v_row.division_id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_row.director_user_id,
      'regional_division_reversal',
      0,
      COALESCE(NULLIF(btrim(p_reason), ''), 'Regional division commission reversed (-' || v_debit || ' Division Coins)'),
      jsonb_build_object(
        'earning_id', p_earning_id,
        'division_id', v_row.division_id,
        'wallet_scope', 'regional_division_earnings',
        'division_coins_delta', -v_debit,
        'admin_id', v_actor
      )
    );
  END IF;

  UPDATE public.regional_division_earnings
  SET status = 'reversed',
      reverse_reason = NULLIF(btrim(COALESCE(p_reason, '')), ''),
      reversed_by = v_actor,
      reversed_at = now()
  WHERE id = p_earning_id;

  RETURN jsonb_build_object('success', true, 'debited_coins', v_debit);
END;
$function$;

-- Update regional_director_transfer_coins to spend from earnings_coins_balance + apply wholesale valuation for agents
CREATE OR REPLACE FUNCTION public.regional_director_transfer_coins(
  p_target_type text,
  p_target_profile_id bigint,
  p_amount_coins integer,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_target_type text := lower(trim(COALESCE(p_target_type, '')));
  v_dir_profile_id bigint;
  v_new_div_coins bigint := 0;
  v_target_user_id uuid;
  v_target_agent_id bigint := NULL;
  v_resolved_profile_id bigint;
  v_target_name text;
  v_clean_note text := NULLIF(left(trim(COALESCE(p_note, '')), 200), '');
  v_topup_reason text;
  v_transfer_id uuid;
  v_val jsonb;
  v_pricing_mode text;
  v_bonus_pct numeric(5,2);
  v_est_usd numeric(12,2);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.*
  INTO v_div
  FROM public.regional_divisions d
  WHERE d.director_user_id = v_uid
    AND d.is_active = true
  ORDER BY d.created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_division_director');
  END IF;

  IF v_target_type NOT IN ('recharge_agent', 'user') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;

  IF p_target_profile_id IS NULL OR p_target_profile_id <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_profile_id');
  END IF;

  IF p_amount_coins IS NULL OR p_amount_coins < 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_below_minimum', 'min_coins', 100);
  END IF;

  IF COALESCE(v_div.earnings_coins_balance, 0) < p_amount_coins THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'insufficient_division_coins',
      'available_coins', COALESCE(v_div.earnings_coins_balance, 0)
    );
  END IF;

  SELECT p.profile_id INTO v_dir_profile_id FROM public.profiles p WHERE p.id = v_uid;

  IF v_target_type = 'recharge_agent' THEN
    SELECT
      ra.id,
      ra.user_id,
      COALESCE(p.profile_id, ra.profile_id, p_target_profile_id),
      COALESCE(ra.name, p.name, 'Recharge Agent')
    INTO
      v_target_agent_id,
      v_target_user_id,
      v_resolved_profile_id,
      v_target_name
    FROM public.recharge_agents ra
    LEFT JOIN public.profiles p ON p.id = ra.user_id
    WHERE ra.is_active = true
      AND (p.profile_id = p_target_profile_id OR ra.profile_id = p_target_profile_id)
    LIMIT 1;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recharge_agent_not_found');
    END IF;
    IF v_target_user_id = v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
    END IF;
    PERFORM 1 FROM public.recharge_agents WHERE id = v_target_agent_id FOR UPDATE;
  ELSE
    SELECT p.id, p.profile_id, COALESCE(p.name, 'User')
    INTO v_target_user_id, v_resolved_profile_id, v_target_name
    FROM public.profiles p
    WHERE p.profile_id = p_target_profile_id
    LIMIT 1;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;
    IF v_target_user_id = v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
    END IF;
  END IF;

  v_val := famo_private.compute_division_transfer_valuation(p_amount_coins, v_target_type);
  v_pricing_mode := COALESCE(v_val->>'pricing_mode', 'retail');
  v_bonus_pct := COALESCE((v_val->>'applied_bonus_pct')::numeric, 0);
  v_est_usd := COALESCE((v_val->>'estimated_usd')::numeric, 0);

  -- Deduct from separated Regional Division Earnings Wallet
  UPDATE public.regional_divisions
  SET earnings_coins_balance = earnings_coins_balance - p_amount_coins,
      updated_at = now()
  WHERE id = v_div.id
  RETURNING earnings_coins_balance INTO v_new_div_coins;

  IF v_target_type = 'recharge_agent' THEN
    v_topup_reason := 'Regional Division Wholesale Transfer (' || v_div.name ||
      CASE WHEN v_dir_profile_id IS NOT NULL THEN ' #' || v_dir_profile_id::text ELSE '' END ||
      ', ~' || to_char(v_est_usd, 'FM999,999,990.00') || ' USD at +' || v_bonus_pct::text || '% tier)' ||
      CASE WHEN v_clean_note IS NOT NULL THEN ' - ' || v_clean_note ELSE '' END;

    INSERT INTO public.recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)
    VALUES (v_target_user_id, v_resolved_profile_id, p_amount_coins, v_topup_reason);
  ELSE
    PERFORM public.ensure_wallet(v_target_user_id);
    UPDATE public.wallets
    SET coins = coins + p_amount_coins,
        updated_at = now()
    WHERE user_id = v_target_user_id;
  END IF;

  INSERT INTO public.regional_division_coin_transfers(
    division_id, director_user_id, target_type, target_user_id,
    target_profile_id, target_recharge_agent_id, amount_coins,
    pricing_mode, applied_bonus_pct, estimated_usd, note
  )
  VALUES (
    v_div.id, v_uid, v_target_type, v_target_user_id,
    v_resolved_profile_id, v_target_agent_id, p_amount_coins,
    v_pricing_mode, v_bonus_pct, v_est_usd, v_clean_note
  )
  RETURNING id INTO v_transfer_id;

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_uid,
    'regional_director_coin_transfer_out',
    0,
    0,
    CASE
      WHEN v_target_type = 'recharge_agent' THEN
        'Division transfer (' || v_pricing_mode || ') to Recharge Agent ' || v_target_name || ' (#' || v_resolved_profile_id::text || ')'
      ELSE
        'Division transfer (retail) to User ' || v_target_name || ' (#' || v_resolved_profile_id::text || ')'
    END,
    jsonb_build_object(
      'transfer_id', v_transfer_id,
      'division_id', v_div.id,
      'wallet_scope', 'regional_division_earnings',
      'division_coins_delta', -p_amount_coins,
      'target_type', v_target_type,
      'target_user_id', v_target_user_id,
      'target_profile_id', v_resolved_profile_id,
      'pricing_mode', v_pricing_mode,
      'applied_bonus_pct', v_bonus_pct,
      'estimated_usd', v_est_usd,
      'note', v_clean_note
    )
  );

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_target_user_id,
    'regional_director_coin_transfer_in',
    p_amount_coins,
    0,
    CASE
      WHEN v_target_type = 'recharge_agent' THEN 'Recharge Agent inventory transfer from ' || v_div.name
      ELSE 'Direct Coin transfer from ' || v_div.name
    END,
    jsonb_build_object(
      'transfer_id', v_transfer_id,
      'division_id', v_div.id,
      'division_name', v_div.name,
      'director_user_id', v_uid,
      'pricing_mode', v_pricing_mode,
      'applied_bonus_pct', v_bonus_pct,
      'estimated_usd', v_est_usd,
      'credited_to', CASE WHEN v_target_type = 'recharge_agent' THEN 'recharge_agent_inventory' ELSE 'user_wallet' END,
      'note', v_clean_note
    )
  );

  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_target_user_id,
    v_uid,
    'system_notice',
    'regional_division_coin_transfer',
    CASE
      WHEN v_target_type = 'recharge_agent' THEN
        'You received ' || to_char(p_amount_coins, 'FM999,999,999') || ' Coins in your Recharge Agent inventory from Regional Division "' || v_div.name || '".'
      ELSE
        'You received ' || to_char(p_amount_coins, 'FM999,999,999') || ' Coins directly in your wallet from Regional Division "' || v_div.name || '".'
    END,
    false
  );

  RETURN jsonb_build_object(
    'success', true,
    'transfer_id', v_transfer_id,
    'target_type', v_target_type,
    'target_profile_id', v_resolved_profile_id,
    'target_name', v_target_name,
    'amount_coins', p_amount_coins,
    'pricing_mode', v_pricing_mode,
    'applied_bonus_pct', v_bonus_pct,
    'estimated_usd', v_est_usd,
    'new_division_balance', v_new_div_coins,
    'new_director_balance', v_new_div_coins
  );
END;
$function$;

-- =============================================================================
-- 4. Self-Managed Division Team (max 12 active assistants) & Granular Permissions
-- =============================================================================
ALTER TABLE public.regional_division_staff
  ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS title text NULL,
  ADD COLUMN IF NOT EXISTS added_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION famo_private.sanitize_division_permissions(p_perms jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT jsonb_build_object(
    'can_view_analytics', COALESCE((p_perms->>'can_view_analytics')::boolean, false),
    'can_recruit_partners', COALESCE((p_perms->>'can_recruit_partners')::boolean, false),
    'can_review_withdrawals', COALESCE((p_perms->>'can_review_withdrawals')::boolean, false),
    'can_moderate_temp_ban', COALESCE((p_perms->>'can_moderate_temp_ban')::boolean, false),
    'can_view_earnings', COALESCE((p_perms->>'can_view_earnings')::boolean, false)
  );
$function$;

CREATE OR REPLACE FUNCTION famo_private.has_division_permission(
  p_user_id uuid,
  p_division_id uuid,
  p_perm text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.regional_divisions d
    WHERE d.id = p_division_id
      AND d.is_active = true
      AND d.director_user_id = p_user_id
  )
  OR EXISTS (
    SELECT 1
    FROM public.regional_division_staff s
    JOIN public.regional_divisions d ON d.id = s.division_id AND d.is_active = true
    WHERE s.division_id = p_division_id
      AND s.user_id = p_user_id
      AND s.is_active = true
      AND COALESCE((s.permissions->>p_perm)::boolean, false) = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.regional_director_upsert_staff(
  p_profile_id bigint,
  p_role text DEFAULT 'coordinator'::text,
  p_title text DEFAULT NULL::text,
  p_permissions jsonb DEFAULT '{}'::jsonb,
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_target_uid uuid;
  v_target_name text;
  v_role text := CASE WHEN lower(btrim(COALESCE(p_role, ''))) IN ('coordinator', 'viewer') THEN lower(btrim(p_role)) ELSE 'coordinator' END;
  v_title text := NULLIF(left(btrim(COALESCE(p_title, '')), 60), '');
  v_perms jsonb := famo_private.sanitize_division_permissions(COALESCE(p_permissions, '{}'::jsonb));
  v_existing public.regional_division_staff%rowtype;
  v_active_count integer := 0;
  v_staff_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_div
  FROM public.regional_divisions
  WHERE director_user_id = v_uid
    AND is_active = true
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_division_director');
  END IF;

  SELECT id, COALESCE(name, 'User') INTO v_target_uid, v_target_name
  FROM public.profiles
  WHERE profile_id = p_profile_id
  LIMIT 1;

  IF v_target_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  IF v_target_uid = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_add_self');
  END IF;

  SELECT * INTO v_existing
  FROM public.regional_division_staff
  WHERE division_id = v_div.id AND user_id = v_target_uid;

  IF COALESCE(p_is_active, true) THEN
    SELECT count(*)::integer INTO v_active_count
    FROM public.regional_division_staff
    WHERE division_id = v_div.id
      AND is_active = true
      AND user_id <> v_target_uid;

    IF v_active_count >= 12 THEN
      RETURN jsonb_build_object('success', false, 'error', 'max_staff_limit_reached', 'max_staff', 12);
    END IF;
  END IF;

  INSERT INTO public.regional_division_staff (
    division_id, user_id, role, title, permissions, is_active, added_by, updated_at
  )
  VALUES (
    v_div.id, v_target_uid, v_role, v_title, v_perms, COALESCE(p_is_active, true), v_uid, now()
  )
  ON CONFLICT (division_id, user_id) DO UPDATE
    SET role = v_role,
        title = v_title,
        permissions = v_perms,
        is_active = COALESCE(p_is_active, true),
        updated_at = now()
  RETURNING id INTO v_staff_id;

  IF COALESCE(p_is_active, true) THEN
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_target_uid,
      v_uid,
      'system_notice',
      'regional_division_staff',
      format(
        'You have been assigned as %s in Regional Division "%s". Open your Regional Division Portal to view your granted permissions.',
        COALESCE(v_title, initcap(v_role)),
        v_div.name
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'staff_id', v_staff_id,
    'target_name', v_target_name,
    'role', v_role,
    'permissions', v_perms
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_director_upsert_staff(bigint, text, text, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.regional_director_remove_staff(p_staff_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_row public.regional_division_staff%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_div
  FROM public.regional_divisions
  WHERE director_user_id = v_uid AND is_active = true
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_division_director');
  END IF;

  SELECT * INTO v_row
  FROM public.regional_division_staff
  WHERE id = p_staff_id AND division_id = v_div.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'staff_not_found');
  END IF;

  DELETE FROM public.regional_division_staff WHERE id = p_staff_id;

  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_row.user_id,
    v_uid,
    'system_notice',
    'regional_division_staff',
    format('Your assistant access in Regional Division "%s" has been removed by the Director.', v_div.name),
    false
  );

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_director_remove_staff(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_manage_division_staff(
  p_division_id uuid,
  p_profile_id bigint,
  p_role text DEFAULT 'coordinator'::text,
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_uid uuid;
  v_role text := CASE WHEN lower(btrim(COALESCE(p_role, ''))) IN ('director','coordinator','viewer') THEN lower(btrim(p_role)) ELSE 'coordinator' END;
  v_active_count integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_uid FROM public.profiles WHERE profile_id = p_profile_id LIMIT 1;
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  IF v_role <> 'director' AND COALESCE(p_is_active, true) THEN
    SELECT count(*)::integer INTO v_active_count
    FROM public.regional_division_staff
    WHERE division_id = p_division_id
      AND is_active = true
      AND role <> 'director'
      AND user_id <> v_uid;

    IF v_active_count >= 12 THEN
      RETURN jsonb_build_object('success', false, 'error', 'max_staff_limit_reached', 'max_staff', 12);
    END IF;
  END IF;

  INSERT INTO public.regional_division_staff (division_id, user_id, role, is_active, added_by, updated_at)
  VALUES (p_division_id, v_uid, v_role, COALESCE(p_is_active, true), v_actor, now())
  ON CONFLICT (division_id, user_id) DO UPDATE
    SET role = v_role,
        is_active = COALESCE(p_is_active, true),
        updated_at = now();

  IF v_role = 'director' AND COALESCE(p_is_active, true) THEN
    UPDATE public.regional_divisions SET director_user_id = v_uid, updated_at = now() WHERE id = p_division_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_regional_divisions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'slug', d.slug,
        'region_code', d.region_code,
        'country_codes', to_jsonb(COALESCE(d.country_codes, ARRAY[]::text[])),
        'director_user_id', d.director_user_id,
        'director', CASE WHEN dp.id IS NULL THEN NULL ELSE jsonb_build_object('id', dp.id, 'profile_id', dp.profile_id, 'name', dp.name, 'avatar_url', dp.avatar_url) END,
        'family_ad_rate_pct', d.family_ad_rate_pct,
        'recharge_volume_rate_pct', d.recharge_volume_rate_pct,
        'earnings_coins_balance', COALESCE(d.earnings_coins_balance, 0),
        'earnings_coins_on_hold', COALESCE(d.earnings_coins_on_hold, 0),
        'is_active', d.is_active,
        'notes', d.notes,
        'created_at', d.created_at,
        'agencies_count', (SELECT count(*)::integer FROM public.agencies a WHERE a.division_id = d.id),
        'recharge_agents_count', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = d.id),
        'total_commission_paid', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = d.id AND e.status = 'paid'), 0),
        'staff', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', st.id,
              'user_id', st.user_id,
              'role', st.role,
              'title', st.title,
              'permissions', COALESCE(st.permissions, '{}'::jsonb),
              'is_active', st.is_active,
              'profile_id', sp.profile_id,
              'name', sp.name
            )
            ORDER BY st.created_at ASC
          )
          FROM public.regional_division_staff st
          JOIN public.profiles sp ON sp.id = st.user_id
          WHERE st.division_id = d.id
        ), '[]'::jsonb),
        'recent_earnings', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object('id', e.id, 'source_kind', e.source_kind, 'base_coins', e.base_coins, 'rate_pct', e.rate_pct, 'commission_coins', e.commission_coins, 'status', e.status, 'created_at', e.created_at)
            ORDER BY e.created_at DESC
          )
          FROM (SELECT * FROM public.regional_division_earnings re WHERE re.division_id = d.id ORDER BY re.created_at DESC LIMIT 20) e
        ), '[]'::jsonb)
      )
      ORDER BY d.is_active DESC, d.created_at DESC
    )
    FROM public.regional_divisions d
    LEFT JOIN public.profiles dp ON dp.id = d.director_user_id
  ), '[]'::jsonb);
END;
$function$;

-- =============================================================================
-- 2. Regional Partner Recruitment Links & Auto-Link on HQ Approval
-- =============================================================================
ALTER TABLE public.partner_onboarding_offers
  ADD COLUMN IF NOT EXISTS source_division_id uuid NULL REFERENCES public.regional_divisions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_partner_offers_source_division
  ON public.partner_onboarding_offers (source_division_id, created_at DESC)
  WHERE source_division_id IS NOT NULL;

-- Fix _deliver_partner_offer_system_notice to use canonical type='system_notice'
CREATE OR REPLACE FUNCTION public._deliver_partner_offer_system_notice(
  p_actor uuid,
  p_recipient_user_id uuid,
  p_title text,
  p_content text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_msg_id uuid;
BEGIN
  IF p_recipient_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.admin_messages (
    created_by, title, content, message_type, delivery_method,
    send_type, status, sent_at, total_recipients, request_id, segments, push_status
  )
  VALUES (
    p_actor,
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Partner Offer'), 200),
    p_content,
    ARRAY['official']::text[],
    ARRAY['in_app']::text[],
    'immediate',
    'sent',
    now(),
    1,
    gen_random_uuid(),
    ARRAY['direct_partner_offer']::text[],
    'not_requested'
  )
  RETURNING id INTO v_msg_id;

  INSERT INTO public.message_recipients (message_id, user_id, recipient_segment, is_read)
  VALUES (v_msg_id, p_recipient_user_id, 'direct_partner_offer', false);

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    p_recipient_user_id,
    p_actor,
    'system_notice',
    'partner_offer',
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Partner Offer') || ' - ' || p_content, 480),
    false
  );

  RETURN v_msg_id;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.regional_division_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
  v_recipient_profile_id bigint := NULL;
  v_recipient_user_id uuid := NULL;
  v_recipient_name text := NULL;
  v_offer_title text := NULLIF(left(btrim(COALESCE(p_payload->>'offer_title', '')), 180), '');
  v_offer_lang text := lower(btrim(COALESCE(p_payload->>'offer_language', 'en')));
  v_expires_days int := LEAST(GREATEST(COALESCE((p_payload->>'expires_days')::int, 30), 1), 90);
  v_send_dm boolean := COALESCE((p_payload->>'send_dm')::boolean, true);
  v_note text := NULLIF(left(btrim(COALESCE(p_payload->>'note', '')), 400), '');
  v_live_config jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_token text;
  v_invite_url text;
  v_final_msg text;
  v_sys_msg_id uuid := NULL;
  v_thread_id uuid := NULL;
  v_dm_msg_id bigint := NULL;
  v_dm_sent boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_actor AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_actor
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_recruit_partners')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_actor) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_partner_type NOT IN ('creator_management', 'ad_agency', 'hybrid', 'recharge_agent') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_partner_type');
  END IF;

  IF v_offer_lang NOT IN ('en', 'ar', 'both') THEN
    v_offer_lang := 'en';
  END IF;

  IF NULLIF(btrim(COALESCE(p_payload->>'recipient_profile_id', '')), '') IS NOT NULL THEN
    v_recipient_profile_id := (regexp_replace(p_payload->>'recipient_profile_id', '[^0-9]', '', 'g'))::bigint;
    IF v_recipient_profile_id IS NOT NULL AND v_recipient_profile_id > 0 THEN
      SELECT id, profile_id, name
      INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
      FROM public.profiles
      WHERE profile_id = v_recipient_profile_id
      LIMIT 1;
      IF v_recipient_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_live_config FROM public.phase6_platform_config LIMIT 1;
  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.min_gems ASC), '[]'::jsonb) INTO v_tiers
  FROM public.agency_payout_tiers t WHERE t.is_active = true;

  v_token := encode(gen_random_bytes(18), 'hex');
  v_invite_url := 'https://getfamo.com/partner-offer/' || v_token;

  IF v_offer_title IS NULL THEN
    v_offer_title := CASE v_partner_type
      WHEN 'creator_management' THEN 'Partner Offer - Creator Family Agency (' || v_div.name || ')'
      WHEN 'ad_agency' THEN 'Partner Offer - Certified Advertising Agency (' || v_div.name || ')'
      WHEN 'hybrid' THEN 'Partner Offer - Full-Service Agency (' || v_div.name || ')'
      WHEN 'recharge_agent' THEN 'Partner Offer - Certified Recharge Agent (' || v_div.name || ')'
    END;
  END IF;

  INSERT INTO public.partner_onboarding_offers (
    token, partner_type, recipient_user_id, recipient_profile_id, recipient_name,
    sent_by, source_division_id, status, offer_title, offer_language,
    custom_terms, policy_snapshot, expires_at
  )
  VALUES (
    v_token, v_partner_type, v_recipient_user_id, v_recipient_profile_id, v_recipient_name,
    v_actor, v_div.id, 'sent', v_offer_title, v_offer_lang,
    jsonb_build_object(
      'recruited_by_division_id', v_div.id,
      'recruited_by_division_name', v_div.name,
      'recruited_by_region_code', v_div.region_code,
      'note', v_note
    ),
    jsonb_build_object('live_config', v_live_config, 'payout_tiers', v_tiers, 'captured_at', now()),
    now() + make_interval(days => v_expires_days)
  )
  RETURNING * INTO v_offer;

  IF v_recipient_user_id IS NOT NULL AND v_send_dm THEN
    v_final_msg := format(
      E'Hello %s,\n\nRegional Division "%s" (%s) has invited you to apply as a FAMO partner (%s).\nReview the full policies and commission terms, upload your verification documents, and submit your application for HQ review via this link:\n\n%s\n\nValid for %s days.',
      COALESCE(v_recipient_name, 'Partner'),
      v_div.name,
      v_div.region_code,
      v_partner_type,
      v_invite_url,
      v_expires_days
    );
    v_sys_msg_id := public._deliver_partner_offer_system_notice(v_actor, v_recipient_user_id, v_offer_title, v_final_msg);

    IF v_actor IS DISTINCT FROM v_recipient_user_id THEN
      BEGIN
        SELECT id INTO v_thread_id FROM public.threads
        WHERE user_a = LEAST(v_actor, v_recipient_user_id) AND user_b = GREATEST(v_actor, v_recipient_user_id)
        LIMIT 1;
        IF v_thread_id IS NULL THEN
          INSERT INTO public.threads (user_a, user_b, request_status)
          VALUES (LEAST(v_actor, v_recipient_user_id), GREATEST(v_actor, v_recipient_user_id), 'accepted')
          RETURNING id INTO v_thread_id;
        END IF;
        INSERT INTO public.messages (thread_id, sender_id, body)
        VALUES (v_thread_id, v_actor, v_final_msg)
        RETURNING id INTO v_dm_msg_id;
        v_dm_sent := true;
      EXCEPTION WHEN OTHERS THEN
        v_dm_sent := false;
      END;
    END IF;

    UPDATE public.partner_onboarding_offers
    SET dm_thread_id = v_thread_id,
        dm_message_id = v_dm_msg_id,
        system_message_id = v_sys_msg_id,
        updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'invite_url', v_invite_url,
    'dm_sent', v_dm_sent
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_create_partner_offer(jsonb) TO authenticated;

-- Update submit_partner_offer_application (preserves id_front + id_selfie KYC check, adds canonical English HQ alerts for regional recruits)
CREATE OR REPLACE FUNCTION public.submit_partner_offer_application(
  p_token text,
  p_applicant_data jsonb,
  p_document_paths jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_profile record;
  v_full_name text;
  v_entity_name text;
  v_phone text;
  v_terms boolean;
  v_has_front boolean := false;
  v_has_selfie boolean := false;
  v_div_name text;
  v_div_dir uuid;
  v_admin_uid uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  SELECT * INTO v_offer
  FROM public.partner_onboarding_offers
  WHERE token = btrim(COALESCE(p_token, ''))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;

  IF v_offer.recipient_user_id IS NOT NULL AND v_offer.recipient_user_id <> v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  IF v_offer.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_cancelled');
  END IF;
  IF v_offer.status = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_already_approved');
  END IF;

  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers SET status = 'expired', updated_at = now() WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'error', 'offer_expired');
  END IF;
  IF v_offer.status = 'expired' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_expired');
  END IF;
  IF v_offer.status NOT IN ('sent', 'viewed', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_already_submitted');
  END IF;

  v_full_name := btrim(COALESCE(p_applicant_data->>'full_name', ''));
  v_entity_name := btrim(COALESCE(p_applicant_data->>'entity_name', ''));
  v_phone := btrim(COALESCE(p_applicant_data->>'phone', ''));
  v_terms := COALESCE((p_applicant_data->>'terms_accepted')::boolean, false);

  IF char_length(v_full_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'full_name_required');
  END IF;
  IF char_length(v_entity_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'entity_name_required');
  END IF;
  IF char_length(v_phone) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'phone_required');
  END IF;
  IF NOT v_terms THEN
    RETURN jsonb_build_object('success', false, 'error', 'terms_acceptance_required');
  END IF;
  IF jsonb_typeof(COALESCE(p_document_paths, '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(COALESCE(p_document_paths, '[]'::jsonb)) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'id_front_and_selfie_required');
  END IF;

  SELECT
    EXISTS (SELECT 1 FROM jsonb_array_elements(p_document_paths) d WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_front'),
    EXISTS (SELECT 1 FROM jsonb_array_elements(p_document_paths) d WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_selfie')
  INTO v_has_front, v_has_selfie;

  IF NOT v_has_front OR NOT v_has_selfie THEN
    RETURN jsonb_build_object('success', false, 'error', 'id_front_and_selfie_required');
  END IF;

  SELECT id, profile_id, name INTO v_profile FROM public.profiles WHERE id = v_actor LIMIT 1;

  UPDATE public.partner_onboarding_offers
  SET recipient_user_id = COALESCE(recipient_user_id, v_actor),
      recipient_profile_id = COALESCE(recipient_profile_id, v_profile.profile_id),
      recipient_name = COALESCE(recipient_name, v_profile.name),
      applicant_data = COALESCE(p_applicant_data, '{}'::jsonb) || jsonb_build_object('terms_accepted_at', now()),
      document_paths = COALESCE(p_document_paths, '[]'::jsonb),
      status = 'submitted',
      submitted_at = now(),
      admin_note = NULL,
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_offer.sent_by IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_offer.sent_by,
      v_actor,
      'system_notice',
      'partner_offer_submitted',
      format('New partner application submitted: %s (%s) - %s', v_entity_name, v_offer.partner_type, v_full_name),
      false
    );
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT name, director_user_id INTO v_div_name, v_div_dir
    FROM public.regional_divisions
    WHERE id = v_offer.source_division_id;

    IF v_div_dir IS NOT NULL AND v_div_dir IS DISTINCT FROM v_offer.sent_by THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_div_dir,
        v_actor,
        'system_notice',
        'partner_offer_submitted',
        format('A candidate submitted an application via your division link: %s (%s). Forwarded to HQ Admin for approval.', v_entity_name, v_offer.partner_type),
        false
      );
    END IF;

    FOR v_admin_uid IN
      SELECT DISTINCT p.id FROM public.profiles p
      WHERE COALESCE(p.isadmin, false) = true
         OR p.admin_role IN ('admin', 'manager')
         OR p.staff_role IN ('super_admin', 'manager')
         OR public.has_staff_permission(p.id, 'can_manage_agencies')
    LOOP
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_admin_uid,
        v_actor,
        'system_notice',
        'partner_offer_submitted',
        format(
          'Regional Division "%s" recruited a new partner application: %s (%s). Review in Admin -> Agencies -> Partner Offers.',
          COALESCE(v_div_name, 'Division'),
          v_entity_name,
          v_offer.partner_type
        ),
        false
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_partner_offers(
  p_status text DEFAULT 'all'::text,
  p_partner_type text DEFAULT 'all'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY
    CASE WHEN item->>'status' = 'submitted' THEN 0 ELSE 1 END,
    (item->>'created_at') DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT to_jsonb(o) || jsonb_build_object(
      'recipient_profile', CASE WHEN rp.id IS NOT NULL THEN jsonb_build_object(
        'id', rp.id, 'name', rp.name, 'profile_id', rp.profile_id, 'avatar_url', rp.avatar_url
      ) ELSE NULL END,
      'sender_profile', CASE WHEN sp.id IS NOT NULL THEN jsonb_build_object(
        'id', sp.id, 'name', sp.name, 'profile_id', sp.profile_id
      ) ELSE NULL END,
      'reviewer_profile', CASE WHEN rev.id IS NOT NULL THEN jsonb_build_object(
        'id', rev.id, 'name', rev.name, 'profile_id', rev.profile_id
      ) ELSE NULL END,
      'source_division', CASE WHEN sd.id IS NOT NULL THEN jsonb_build_object(
        'id', sd.id, 'name', sd.name, 'region_code', sd.region_code
      ) ELSE NULL END,
      'invite_url', 'https://getfamo.com/partner-offer/' || o.token
    ) AS item
    FROM public.partner_onboarding_offers o
    LEFT JOIN public.v_user_profile_public rp ON rp.id = o.recipient_user_id
    LEFT JOIN public.v_user_profile_public sp ON sp.id = o.sent_by
    LEFT JOIN public.v_user_profile_public rev ON rev.id = o.reviewed_by
    LEFT JOIN public.regional_divisions sd ON sd.id = o.source_division_id
    WHERE (
      COALESCE(p_status, 'all') = 'all'
      OR (p_status = 'open' AND o.status IN ('sent', 'viewed'))
      OR o.status = p_status
    )
    AND (
      COALESCE(p_partner_type, 'all') = 'all'
      OR o.partner_type = p_partner_type
    )
  ) sub;

  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_partner_offer(
  p_offer_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL::text,
  p_auto_provision boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(btrim(COALESCE(p_admin_note, '')), '');
  v_entity_name text;
  v_country_code text;
  v_phone text;
  v_provisioned_type text := NULL;
  v_provisioned_id text := NULL;
  v_existing_agency public.agencies%ROWTYPE;
  v_create_res jsonb;
  v_custom_ref numeric;
  v_custom_ad numeric;
  v_specialty text;
  v_target_track text;
  v_agent_id bigint;
  v_div_id uuid;
  v_slug text;
  v_region_code text;
  v_countries text[];
  v_fam_ad_rate numeric;
  v_rech_rate numeric;
  v_profile_id bigint;
  v_notice_title text;
  v_notice_body text;
  v_src_div_dir uuid;
  v_src_div_name text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;
  IF v_decision = 'rejected' AND v_note IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'rejection_reason_required');
  END IF;

  SELECT * INTO v_offer FROM public.partner_onboarding_offers WHERE id = p_offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;
  IF v_offer.status = 'approved' AND v_decision = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_approved');
  END IF;

  v_entity_name := COALESCE(
    NULLIF(btrim(COALESCE(v_offer.applicant_data->>'entity_name', '')), ''),
    NULLIF(btrim(COALESCE(v_offer.recipient_name, '')), ''),
    'FAMO Partner'
  );
  v_country_code := NULLIF(upper(btrim(COALESCE(v_offer.applicant_data->>'country_code', ''))), '');
  v_phone := NULLIF(btrim(COALESCE(v_offer.applicant_data->>'phone', '')), '');

  IF v_decision = 'approved' AND COALESCE(p_auto_provision, true) AND v_offer.recipient_user_id IS NOT NULL THEN
    IF v_offer.partner_type IN ('creator_management', 'ad_agency', 'hybrid') THEN
      v_custom_ref := CASE
        WHEN NULLIF(btrim(COALESCE(v_offer.custom_terms->>'custom_referral_rate_pct', '')), '') IS NOT NULL
          THEN LEAST(GREATEST((v_offer.custom_terms->>'custom_referral_rate_pct')::numeric, 0), 15)
        ELSE NULL
      END;
      v_custom_ad := CASE
        WHEN NULLIF(btrim(COALESCE(v_offer.custom_terms->>'custom_ad_commission_pct', '')), '') IS NOT NULL
          THEN LEAST(GREATEST((v_offer.custom_terms->>'custom_ad_commission_pct')::numeric, 0), 15)
        ELSE NULL
      END;
      v_specialty := CASE
        WHEN COALESCE(v_offer.applicant_data->>'specialty_tag', v_offer.custom_terms->>'specialty_tag', '') IN ('general', 'live_broadcast', 'voice_rooms', 'creators_ads')
          THEN COALESCE(v_offer.applicant_data->>'specialty_tag', v_offer.custom_terms->>'specialty_tag')
        WHEN v_offer.partner_type IN ('ad_agency', 'hybrid') THEN 'creators_ads'
        ELSE 'general'
      END;

      SELECT * INTO v_existing_agency
      FROM public.agencies
      WHERE owner_user_id = v_offer.recipient_user_id
        AND is_active = true
      LIMIT 1;

      IF FOUND THEN
        v_target_track := CASE
          WHEN v_existing_agency.agency_type <> v_offer.partner_type THEN 'hybrid'
          ELSE v_offer.partner_type
        END;
        UPDATE public.agencies
        SET agency_type = v_target_track,
            supports_creator_management = (v_target_track IN ('creator_management', 'hybrid')),
            supports_ad_agency = (v_target_track IN ('ad_agency', 'hybrid')),
            custom_referral_rate_pct = COALESCE(v_custom_ref, custom_referral_rate_pct),
            custom_ad_commission_pct = COALESCE(v_custom_ad, custom_ad_commission_pct),
            specialty_tag = COALESCE(v_specialty, specialty_tag),
            country_code = COALESCE(v_country_code, country_code),
            division_id = COALESCE(v_offer.source_division_id, division_id),
            updated_at = now()
        WHERE id = v_existing_agency.id;
        v_provisioned_type := 'agency';
        v_provisioned_id := v_existing_agency.id::text;
      ELSE
        v_create_res := public.admin_create_agency(v_entity_name, v_offer.recipient_user_id, v_offer.partner_type);
        IF COALESCE((v_create_res->>'success')::boolean, false) THEN
          v_provisioned_type := 'agency';
          v_provisioned_id := v_create_res->>'agency_id';
          UPDATE public.agencies
          SET custom_referral_rate_pct = COALESCE(v_custom_ref, custom_referral_rate_pct),
              custom_ad_commission_pct = COALESCE(v_custom_ad, custom_ad_commission_pct),
              specialty_tag = v_specialty,
              country_code = COALESCE(v_country_code, country_code),
              division_id = COALESCE(v_offer.source_division_id, division_id),
              updated_at = now()
          WHERE id = v_provisioned_id::uuid;
        ELSE
          RETURN jsonb_build_object(
            'success', false,
            'error', COALESCE(v_create_res->>'error', 'agency_auto_provision_failed')
          );
        END IF;
      END IF;

    ELSIF v_offer.partner_type = 'recharge_agent' THEN
      SELECT profile_id INTO v_profile_id FROM public.profiles WHERE id = v_offer.recipient_user_id LIMIT 1;
      IF EXISTS (SELECT 1 FROM public.recharge_agents WHERE user_id = v_offer.recipient_user_id) THEN
        UPDATE public.recharge_agents
        SET name = v_entity_name,
            profile_id = COALESCE(v_profile_id, profile_id),
            country_code = COALESCE(v_country_code, country_code),
            contact_info = COALESCE(v_phone, contact_info),
            division_id = COALESCE(v_offer.source_division_id, division_id),
            is_active = true,
            updated_at = now()
        WHERE user_id = v_offer.recipient_user_id
        RETURNING id INTO v_agent_id;
      ELSE
        INSERT INTO public.recharge_agents (name, user_id, profile_id, country_code, contact_info, division_id, is_active)
        VALUES (v_entity_name, v_offer.recipient_user_id, v_profile_id, v_country_code, v_phone, v_offer.source_division_id, true)
        RETURNING id INTO v_agent_id;
      END IF;
      v_provisioned_type := 'recharge_agent';
      v_provisioned_id := v_agent_id::text;

    ELSIF v_offer.partner_type = 'regional_division' THEN
      v_slug := regexp_replace(lower(v_entity_name), '[^a-z0-9]+', '-', 'g');
      v_slug := trim(both '-' FROM v_slug);
      IF v_slug = '' THEN v_slug := 'division'; END IF;
      v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

      v_region_code := COALESCE(
        NULLIF(upper(btrim(COALESCE(v_offer.custom_terms->>'region_code', v_offer.applicant_data->>'region_code', v_country_code, 'GLOBAL'))), ''),
        'GLOBAL'
      );
      IF v_offer.custom_terms ? 'country_codes' AND jsonb_typeof(v_offer.custom_terms->'country_codes') = 'array' THEN
        SELECT ARRAY(SELECT upper(btrim(x)) FROM jsonb_array_elements_text(v_offer.custom_terms->'country_codes') x WHERE btrim(x) <> '')
        INTO v_countries;
      ELSIF v_country_code IS NOT NULL THEN
        v_countries := ARRAY[v_country_code];
      ELSE
        v_countries := ARRAY[]::text[];
      END IF;

      v_fam_ad_rate := LEAST(GREATEST(COALESCE(
        NULLIF(v_offer.custom_terms->>'family_ad_rate_pct', '')::numeric,
        NULLIF(v_offer.policy_snapshot->'live_config'->'regional_divisions'->>'default_family_ad_rate_pct', '')::numeric,
        3
      ), 0), 15);
      v_rech_rate := LEAST(GREATEST(COALESCE(
        NULLIF(v_offer.custom_terms->>'recharge_volume_rate_pct', '')::numeric,
        NULLIF(v_offer.policy_snapshot->'live_config'->'regional_divisions'->>'default_recharge_volume_rate_pct', '')::numeric,
        1.5
      ), 0), 10);

      INSERT INTO public.regional_divisions (
        name, slug, region_code, country_codes, director_user_id,
        family_ad_rate_pct, recharge_volume_rate_pct, is_active, notes
      )
      VALUES (
        v_entity_name, v_slug, v_region_code, v_countries, v_offer.recipient_user_id,
        v_fam_ad_rate, v_rech_rate, true, v_note
      )
      RETURNING id INTO v_div_id;
      v_provisioned_type := 'regional_division';
      v_provisioned_id := v_div_id::text;
    END IF;
  END IF;

  UPDATE public.partner_onboarding_offers
  SET status = v_decision,
      reviewed_by = v_actor,
      reviewed_at = now(),
      admin_note = v_note,
      provisioned_entity_type = COALESCE(v_provisioned_type, provisioned_entity_type),
      provisioned_entity_id = COALESCE(v_provisioned_id, provisioned_entity_id),
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_offer.recipient_user_id IS NOT NULL THEN
    IF v_decision = 'approved' THEN
      v_notice_title := 'Your FAMO Partner Application Is Approved!';
      v_notice_body := format(
        E'Congratulations! Your partner application for %s (%s) has been approved.%s',
        v_entity_name,
        v_offer.partner_type,
        CASE WHEN v_note IS NOT NULL THEN E'\nAdmin note: ' || v_note ELSE '' END
      );
      PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
    ELSIF v_decision = 'rejected' THEN
      v_notice_title := 'Updates Needed on Your Partner Application';
      v_notice_body := format(
        E'Your application for "%s" needs updates before approval. Reason: %s\nYou can update and resubmit via:\nhttps://getfamo.com/partner-offer/%s',
        v_entity_name, v_note, v_offer.token
      );
      PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
    END IF;
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT director_user_id, name INTO v_src_div_dir, v_src_div_name
    FROM public.regional_divisions WHERE id = v_offer.source_division_id;
    IF v_src_div_dir IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_src_div_dir,
        v_actor,
        'system_notice',
        'partner_offer_reviewed',
        CASE v_decision
          WHEN 'approved' THEN format(
            'Recruited partner "%s" (%s) was APPROVED by HQ Admin and automatically linked to "%s".',
            v_entity_name, v_offer.partner_type, COALESCE(v_src_div_name, 'your division')
          )
          WHEN 'rejected' THEN format(
            'Recruited partner "%s" (%s) requires updates from HQ Admin. Note: %s',
            v_entity_name, v_offer.partner_type, COALESCE(v_note, 'See offer details.')
          )
          ELSE format('Recruited partner offer "%s" was cancelled by HQ Admin.', v_entity_name)
        END,
        false
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'provisioned_entity_type', v_provisioned_type,
    'provisioned_entity_id', v_provisioned_id
  );
END;
$function$;

-- =============================================================================
-- 3. Regional Pre-Review of Recharge Agent Withdrawal Proofs
-- =============================================================================
ALTER TABLE public.gem_withdrawal_splits
  ADD COLUMN IF NOT EXISTS regional_review_status text NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS regional_reviewed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS regional_reviewed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS regional_review_note text NULL,
  ADD COLUMN IF NOT EXISTS regional_verified_amount_usd numeric(12,2) NULL;

ALTER TABLE public.gem_withdrawal_splits
  DROP CONSTRAINT IF EXISTS gem_withdrawal_splits_regional_review_status_check;
ALTER TABLE public.gem_withdrawal_splits
  ADD CONSTRAINT gem_withdrawal_splits_regional_review_status_check
  CHECK (regional_review_status IN ('not_required', 'pending_review', 'approved', 'flagged'));

CREATE OR REPLACE FUNCTION public.recharge_agent_submit_split_proof(
  p_split_id bigint,
  p_proof_url text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agent record;
  v_split record;
  v_admin_uid uuid;
  v_div_active boolean := false;
  v_div_recipient uuid;
  v_reg_status text := 'not_required';
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.lock_withdrawal_request((SELECT request_id FROM public.gem_withdrawal_splits WHERE id = p_split_id));

  IF p_proof_url IS NULL OR btrim(p_proof_url) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'proof_url_required');
  END IF;

  SELECT ra.id, ra.name, ra.division_id INTO v_agent
  FROM public.recharge_agents ra
  WHERE ra.user_id = v_actor AND ra.is_active = true
  LIMIT 1;

  IF v_agent.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_active_agent');
  END IF;

  SELECT * INTO v_split FROM public.gem_withdrawal_splits WHERE id = p_split_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_found');
  END IF;
  IF v_split.recharge_agent_id IS DISTINCT FROM v_agent.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_assigned_to_you');
  END IF;
  IF v_split.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_approved', 'status', v_split.status);
  END IF;

  IF v_agent.division_id IS NOT NULL THEN
    SELECT d.is_active INTO v_div_active FROM public.regional_divisions d WHERE d.id = v_agent.division_id;
    IF COALESCE(v_div_active, false) THEN
      v_reg_status := 'pending_review';
    END IF;
  END IF;

  UPDATE public.gem_withdrawal_splits
  SET status = 'proof_submitted',
      proof_url = p_proof_url,
      proof_note = COALESCE(p_note, ''),
      proof_submitted_at = now(),
      regional_review_status = v_reg_status,
      regional_reviewed_by = NULL,
      regional_reviewed_at = NULL,
      regional_review_note = NULL,
      regional_verified_amount_usd = NULL
  WHERE id = p_split_id;

  UPDATE public.gem_withdrawal_requests
  SET agent_paid_status = 'submitted'
  WHERE id = v_split.request_id;

  IF v_reg_status = 'pending_review' THEN
    FOR v_div_recipient IN
      SELECT DISTINCT u_id FROM (
        SELECT d.director_user_id AS u_id FROM public.regional_divisions d WHERE d.id = v_agent.division_id AND d.director_user_id IS NOT NULL
        UNION
        SELECT s.user_id AS u_id FROM public.regional_division_staff s
        WHERE s.division_id = v_agent.division_id AND s.is_active = true
          AND COALESCE((s.permissions->>'can_review_withdrawals')::boolean, false) = true
      ) t
    LOOP
      INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_div_recipient,
        v_actor,
        'system_notice',
        'regional_withdrawal_proof_pending',
        format(
          'Recharge Agent "%s" submitted payment proof for Request #%s (Split #%s). Please verify the receipt amount in your Regional Division Portal.',
          COALESCE(v_agent.name, 'Agent'), v_split.request_id, p_split_id
        ),
        false
      );
    END LOOP;
  END IF;

  FOR v_admin_uid IN
    SELECT DISTINCT p.id FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager')
       OR public.has_staff_permission(p.id, 'can_manage_withdrawals')
  LOOP
    PERFORM public._deliver_withdrawal_system_message(
      v_actor,
      v_admin_uid,
      'Payment Proof Submitted - Request #' || v_split.request_id::text,
      format(
        E'Recharge Agent %s submitted payment proof for Request #%s (Split #%s).\nReview & finalize batch:\nhttps://getfamo.com/admin/withdrawals',
        COALESCE(v_agent.name, 'Agent'), v_split.request_id, p_split_id
      ),
      'withdrawal_proof_submitted',
      'withdrawal_proof_submitted'
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'split_id', p_split_id, 'status', 'proof_submitted', 'regional_review_status', v_reg_status);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_list_pending_agent_splits();
CREATE FUNCTION public.admin_list_pending_agent_splits()
RETURNS TABLE(
  split_id bigint,
  request_id bigint,
  recharge_agent_id bigint,
  agent_name text,
  agent_profile_id bigint,
  gems_amount integer,
  payout_usd numeric,
  status text,
  proof_url text,
  proof_note text,
  proof_submitted_at timestamp with time zone,
  agency_name text,
  family_agent_name text,
  agent_division_id uuid,
  agent_division_name text,
  agent_division_code text,
  regional_review_status text,
  regional_review_note text,
  regional_verified_amount_usd numeric,
  regional_reviewed_at timestamp with time zone,
  regional_reviewer_name text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
    OR public.is_staff_member()
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    s.id AS split_id,
    s.request_id,
    s.recharge_agent_id,
    ra.name AS agent_name,
    COALESCE(rap.profile_id, ra.profile_id) AS agent_profile_id,
    s.gems_amount,
    famo_withdrawal_pricing.split_usd(s.id) AS payout_usd,
    s.status,
    s.proof_url,
    s.proof_note,
    s.proof_submitted_at,
    a.name AS agency_name,
    fap.name AS family_agent_name,
    ra.division_id AS agent_division_id,
    rd.name AS agent_division_name,
    rd.region_code AS agent_division_code,
    s.regional_review_status,
    s.regional_review_note,
    s.regional_verified_amount_usd,
    s.regional_reviewed_at,
    revp.name AS regional_reviewer_name
  FROM public.gem_withdrawal_splits s
  JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
  LEFT JOIN public.profiles rap ON rap.id = ra.user_id
  LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  LEFT JOIN public.profiles revp ON revp.id = s.regional_reviewed_by
  JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
  LEFT JOIN public.agencies a ON a.owner_user_id = r.user_id
  LEFT JOIN public.profiles fap ON fap.id = r.user_id
  WHERE s.payout_method = 'recharge_agent'
    AND s.status = 'proof_submitted'
  ORDER BY s.recharge_agent_id, s.proof_submitted_at;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_pending_agent_splits() TO authenticated;

CREATE OR REPLACE FUNCTION public.regional_division_list_agent_withdrawal_splits(
  p_status text DEFAULT 'all'::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_filter text := lower(btrim(COALESCE(p_status, 'all')));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_uid
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_review_withdrawals')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'splits', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'split_id', s.id,
          'request_id', s.request_id,
          'agent_id', ra.id,
          'agent_name', ra.name,
          'agent_profile_id', COALESCE(rap.profile_id, ra.profile_id),
          'beneficiary_name', bp.name,
          'beneficiary_profile_id', bp.profile_id,
          'beneficiary_avatar_url', bp.avatar_url,
          'gems_amount', s.gems_amount,
          'expected_payout_usd', famo_withdrawal_pricing.split_usd(s.id),
          'status', s.status,
          'proof_url', s.proof_url,
          'proof_note', s.proof_note,
          'proof_submitted_at', s.proof_submitted_at,
          'regional_review_status', s.regional_review_status,
          'regional_review_note', s.regional_review_note,
          'regional_verified_amount_usd', s.regional_verified_amount_usd,
          'regional_reviewed_at', s.regional_reviewed_at,
          'regional_reviewer_name', revp.name,
          'created_at', s.created_at
        )
        ORDER BY
          CASE
            WHEN s.regional_review_status = 'pending_review' AND s.status = 'proof_submitted' THEN 0
            WHEN s.regional_review_status = 'flagged' THEN 1
            ELSE 2
          END,
          COALESCE(s.proof_submitted_at, s.created_at) DESC
      )
      FROM public.gem_withdrawal_splits s
      JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id AND ra.division_id = v_div.id
      LEFT JOIN public.profiles rap ON rap.id = ra.user_id
      JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
      LEFT JOIN public.profiles bp ON bp.id = r.user_id
      LEFT JOIN public.profiles revp ON revp.id = s.regional_reviewed_by
      WHERE s.payout_method = 'recharge_agent'
        AND s.status IN ('approved', 'proof_submitted', 'paid')
        AND (
          v_filter = 'all'
          OR (v_filter = 'pending_review' AND s.status = 'proof_submitted' AND s.regional_review_status = 'pending_review')
          OR (v_filter = 'approved' AND s.regional_review_status = 'approved')
          OR (v_filter = 'flagged' AND s.regional_review_status = 'flagged')
          OR (v_filter = 'paid' AND s.status = 'paid')
        )
    ), '[]'::jsonb)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_list_agent_withdrawal_splits(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.regional_division_review_withdrawal_split(
  p_split_id bigint,
  p_decision text,
  p_verified_amount_usd numeric DEFAULT NULL::numeric,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_split record;
  v_expected_usd numeric := 0;
  v_verified numeric := NULL;
  v_admin_uid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_decision NOT IN ('approved', 'flagged') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;
  IF v_decision = 'flagged' AND v_note IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'flag_reason_required');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_uid
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_review_withdrawals')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT s.*, ra.division_id AS agent_division_id, ra.user_id AS agent_user_id, ra.name AS agent_name
  INTO v_split
  FROM public.gem_withdrawal_splits s
  JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
  WHERE s.id = p_split_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_found');
  END IF;
  IF v_split.agent_division_id IS DISTINCT FROM v_div.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_your_division');
  END IF;
  IF v_split.status <> 'proof_submitted' THEN
    RETURN jsonb_build_object('success', false, 'error', 'proof_not_submitted', 'status', v_split.status);
  END IF;

  v_expected_usd := round(COALESCE(famo_withdrawal_pricing.split_usd(p_split_id), 0), 2);
  IF p_verified_amount_usd IS NOT NULL THEN
    v_verified := round(p_verified_amount_usd, 2);
    IF v_decision = 'approved' AND abs(v_verified - v_expected_usd) > 0.05 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'amount_mismatch',
        'expected_usd', v_expected_usd,
        'verified_usd', v_verified
      );
    END IF;
  ELSIF v_decision = 'approved' THEN
    v_verified := v_expected_usd;
  END IF;

  UPDATE public.gem_withdrawal_splits
  SET regional_review_status = v_decision,
      regional_reviewed_by = v_uid,
      regional_reviewed_at = now(),
      regional_review_note = v_note,
      regional_verified_amount_usd = v_verified
  WHERE id = p_split_id;

  FOR v_admin_uid IN
    SELECT DISTINCT p.id FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager')
       OR public.has_staff_permission(p.id, 'can_manage_withdrawals')
  LOOP
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_admin_uid,
      v_uid,
      'system_notice',
      'regional_withdrawal_reviewed',
      CASE v_decision
        WHEN 'approved' THEN format(
          'Regional Division "%s" verified receipt for Request #%s (Split #%s, Agent %s, $%s). Ready for HQ finalization.',
          v_div.name, v_split.request_id, p_split_id, COALESCE(v_split.agent_name, 'Agent'), to_char(v_verified, 'FM999,990.00')
        )
        ELSE format(
          'Regional Division "%s" FLAGGED a mismatch on Request #%s (Split #%s, Agent %s). Reason: %s',
          v_div.name, v_split.request_id, p_split_id, COALESCE(v_split.agent_name, 'Agent'), COALESCE(v_note, 'Mismatch reported')
        )
      END,
      false
    );
  END LOOP;

  IF v_decision = 'flagged' AND v_split.agent_user_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_split.agent_user_id,
      v_uid,
      'system_notice',
      'regional_withdrawal_flagged',
      format(
        'Regional Division "%s" flagged an issue with your payment receipt for Request #%s (Split #%s). Reason: %s',
        v_div.name, v_split.request_id, p_split_id, COALESCE(v_note, 'Please contact your division.')
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'split_id', p_split_id,
    'regional_review_status', v_decision,
    'verified_amount_usd', v_verified,
    'expected_payout_usd', v_expected_usd
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_review_withdrawal_split(bigint, text, numeric, text) TO authenticated;

-- =============================================================================
-- 5. Monthly Cash Withdrawal Requests for Regional Divisions
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.regional_division_cash_withdrawals (
  id bigserial PRIMARY KEY,
  division_id uuid NOT NULL REFERENCES public.regional_divisions(id) ON DELETE CASCADE,
  director_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cycle_month date NOT NULL,
  coins_requested bigint NOT NULL CHECK (coins_requested > 0),
  coins_per_usd numeric(12,2) NOT NULL DEFAULT 1000,
  payout_usd numeric(12,2) NOT NULL CHECK (payout_usd > 0),
  payout_method text NOT NULL,
  payout_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected', 'cancelled')),
  admin_note text NULL,
  reviewed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  paid_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reg_div_cash_wd_cycle
  ON public.regional_division_cash_withdrawals (division_id, cycle_month)
  WHERE status NOT IN ('rejected', 'cancelled');

CREATE INDEX IF NOT EXISTS idx_reg_div_cash_wd_status
  ON public.regional_division_cash_withdrawals (status, created_at DESC);

ALTER TABLE public.regional_division_cash_withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reg_div_cash_wd_select" ON public.regional_division_cash_withdrawals;
CREATE POLICY "reg_div_cash_wd_select"
  ON public.regional_division_cash_withdrawals
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
    OR EXISTS (
      SELECT 1 FROM public.regional_divisions d
      WHERE d.id = division_id AND d.director_user_id = auth.uid() AND d.is_active = true
    )
    OR EXISTS (
      SELECT 1 FROM public.regional_division_staff s
      JOIN public.regional_divisions d ON d.id = s.division_id AND d.is_active = true
      WHERE s.division_id = division_id AND s.user_id = auth.uid() AND s.is_active = true
        AND COALESCE((s.permissions->>'can_view_earnings')::boolean, false) = true
    )
  );

CREATE OR REPLACE FUNCTION public.regional_director_request_cash_withdrawal(
  p_coins_requested bigint,
  p_payout_method text,
  p_payout_details jsonb,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_method text := lower(btrim(COALESCE(p_payout_method, '')));
  v_pm record;
  v_coins_per_usd numeric := 1000;
  v_cycle_month date;
  v_payout_usd numeric(12,2);
  v_req_id bigint;
  v_admin_uid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT public.is_withdrawal_window(now()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
  END IF;

  SELECT * INTO v_div
  FROM public.regional_divisions
  WHERE director_user_id = v_uid AND is_active = true
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_division_director');
  END IF;

  SELECT
    GREATEST(1, COALESCE(NULLIF((config->>'coins_per_usd')::numeric, 0), 1000)),
    COALESCE(NULLIF((config->'withdrawal_cycle'->>'cycle_month'), '')::date, date_trunc('month', now())::date)
  INTO v_coins_per_usd, v_cycle_month
  FROM public.phase6_platform_config
  ORDER BY id ASC
  LIMIT 1;
  v_coins_per_usd := COALESCE(v_coins_per_usd, 1000);
  v_cycle_month := COALESCE(v_cycle_month, date_trunc('month', now())::date);

  IF EXISTS (
    SELECT 1 FROM public.regional_division_cash_withdrawals
    WHERE division_id = v_div.id
      AND cycle_month = v_cycle_month
      AND status NOT IN ('rejected', 'cancelled')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_submitted_this_cycle');
  END IF;

  SELECT * INTO v_pm
  FROM public.payout_methods_config
  WHERE method_code = v_method
    AND is_enabled = true
    AND is_visible = true
    AND method_code <> 'recharge_agent'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'payout_method_unavailable');
  END IF;

  IF p_coins_requested IS NULL OR p_coins_requested <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;

  IF COALESCE(v_div.earnings_coins_balance, 0) < p_coins_requested THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'insufficient_division_coins',
      'available_coins', COALESCE(v_div.earnings_coins_balance, 0)
    );
  END IF;

  v_payout_usd := round(p_coins_requested::numeric / v_coins_per_usd, 2);
  IF v_payout_usd < COALESCE(v_pm.min_usd, 5) THEN
    RETURN jsonb_build_object('success', false, 'error', 'below_method_minimum', 'min_usd', v_pm.min_usd, 'payout_usd', v_payout_usd);
  END IF;
  IF v_payout_usd > COALESCE(v_pm.max_usd, 25000) THEN
    RETURN jsonb_build_object('success', false, 'error', 'above_method_maximum', 'max_usd', v_pm.max_usd, 'payout_usd', v_payout_usd);
  END IF;

  UPDATE public.regional_divisions
  SET earnings_coins_balance = earnings_coins_balance - p_coins_requested,
      earnings_coins_on_hold = earnings_coins_on_hold + p_coins_requested,
      updated_at = now()
  WHERE id = v_div.id;

  INSERT INTO public.regional_division_cash_withdrawals (
    division_id, director_user_id, cycle_month, coins_requested, coins_per_usd,
    payout_usd, payout_method, payout_details, note, status
  )
  VALUES (
    v_div.id, v_uid, v_cycle_month, p_coins_requested, v_coins_per_usd,
    v_payout_usd, v_method, COALESCE(p_payout_details, '{}'::jsonb),
    NULLIF(left(btrim(COALESCE(p_note, '')), 400), ''), 'pending'
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_uid,
    'regional_division_cash_withdrawal_hold',
    0,
    0,
    'Regional division cash withdrawal request #' || v_req_id::text || ' ($' || to_char(v_payout_usd, 'FM999,990.00') || ')',
    jsonb_build_object(
      'division_id', v_div.id,
      'wallet_scope', 'regional_division_earnings',
      'division_coins_delta', -p_coins_requested,
      'request_id', v_req_id,
      'payout_usd', v_payout_usd,
      'payout_method', v_method
    )
  );

  FOR v_admin_uid IN
    SELECT DISTINCT p.id FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager')
       OR public.has_staff_permission(p.id, 'can_manage_withdrawals')
  LOOP
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_admin_uid,
      v_uid,
      'system_notice',
      'regional_cash_withdrawal_requested',
      format(
        'Regional Division "%s" submitted monthly cash withdrawal #%s: %s Division Coins ($%s via %s).',
        v_div.name, v_req_id, to_char(p_coins_requested, 'FM999,999,999'), to_char(v_payout_usd, 'FM999,990.00'), v_method
      ),
      false
    );
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req_id,
    'payout_usd', v_payout_usd,
    'new_division_balance', GREATEST(0, COALESCE(v_div.earnings_coins_balance, 0) - p_coins_requested),
    'new_division_on_hold', COALESCE(v_div.earnings_coins_on_hold, 0) + p_coins_requested
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_director_request_cash_withdrawal(bigint, text, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_regional_cash_withdrawals(p_status text DEFAULT 'all'::text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_filter text := lower(btrim(COALESCE(p_status, 'all')));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', w.id,
        'division_id', w.division_id,
        'division_name', d.name,
        'region_code', d.region_code,
        'director_user_id', w.director_user_id,
        'director_name', dp.name,
        'director_profile_id', dp.profile_id,
        'director_avatar_url', dp.avatar_url,
        'cycle_month', w.cycle_month,
        'coins_requested', w.coins_requested,
        'coins_per_usd', w.coins_per_usd,
        'payout_usd', w.payout_usd,
        'payout_method', w.payout_method,
        'payout_details', w.payout_details,
        'note', w.note,
        'status', w.status,
        'admin_note', w.admin_note,
        'reviewer_name', rp.name,
        'reviewed_at', w.reviewed_at,
        'paid_at', w.paid_at,
        'created_at', w.created_at
      )
      ORDER BY
        CASE WHEN w.status = 'pending' THEN 0 WHEN w.status = 'approved' THEN 1 ELSE 2 END,
        w.created_at DESC
    )
    FROM public.regional_division_cash_withdrawals w
    JOIN public.regional_divisions d ON d.id = w.division_id
    LEFT JOIN public.profiles dp ON dp.id = w.director_user_id
    LEFT JOIN public.profiles rp ON rp.id = w.reviewed_by
    WHERE v_filter = 'all' OR w.status = v_filter
  ), '[]'::jsonb);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_regional_cash_withdrawals(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_regional_cash_withdrawal(
  p_request_id bigint,
  p_decision text,
  p_admin_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_admin_note, '')), 500), '');
  v_row public.regional_division_cash_withdrawals%rowtype;
  v_div_name text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('approved', 'paid', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;
  IF v_decision = 'rejected' AND v_note IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'rejection_reason_required');
  END IF;

  SELECT * INTO v_row FROM public.regional_division_cash_withdrawals WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;
  IF v_row.status IN ('paid', 'rejected', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_finalized', 'status', v_row.status);
  END IF;

  SELECT name INTO v_div_name FROM public.regional_divisions WHERE id = v_row.division_id FOR UPDATE;

  IF v_decision = 'paid' THEN
    UPDATE public.regional_divisions
    SET earnings_coins_on_hold = GREATEST(0, earnings_coins_on_hold - v_row.coins_requested),
        updated_at = now()
    WHERE id = v_row.division_id;
  ELSIF v_decision = 'rejected' THEN
    UPDATE public.regional_divisions
    SET earnings_coins_on_hold = GREATEST(0, earnings_coins_on_hold - v_row.coins_requested),
        earnings_coins_balance = earnings_coins_balance + v_row.coins_requested,
        updated_at = now()
    WHERE id = v_row.division_id;
  END IF;

  UPDATE public.regional_division_cash_withdrawals
  SET status = v_decision,
      admin_note = COALESCE(v_note, admin_note),
      reviewed_by = v_actor,
      reviewed_at = now(),
      paid_at = CASE WHEN v_decision = 'paid' THEN now() ELSE paid_at END,
      updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_row.director_user_id,
    v_actor,
    'system_notice',
    'regional_cash_withdrawal_updated',
    CASE v_decision
      WHEN 'approved' THEN format('Regional cash withdrawal #%s ($%s) for "%s" has been APPROVED by HQ Admin and queued for payout.', p_request_id, to_char(v_row.payout_usd, 'FM999,990.00'), COALESCE(v_div_name, 'Division'))
      WHEN 'paid' THEN format('Regional cash withdrawal #%s ($%s) for "%s" has been marked PAID.', p_request_id, to_char(v_row.payout_usd, 'FM999,990.00'), COALESCE(v_div_name, 'Division'))
      ELSE format('Regional cash withdrawal #%s ($%s) for "%s" was REJECTED and %s Coins were returned to the Division Earnings Wallet. Reason: %s', p_request_id, to_char(v_row.payout_usd, 'FM999,990.00'), COALESCE(v_div_name, 'Division'), to_char(v_row.coins_requested, 'FM999,999,999'), COALESCE(v_note, '—'))
    END,
    false
  );

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_decision);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_review_regional_cash_withdrawal(bigint, text, text) TO authenticated;

-- =============================================================================
-- 6. Regional Temporary Moderation (5-60 min Temp-Bans + HQ Escalation)
-- =============================================================================
ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS temp_suspended_until timestamptz NULL,
  ADD COLUMN IF NOT EXISTS temp_suspended_reason text NULL;

CREATE TABLE IF NOT EXISTS public.regional_moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  division_id uuid NOT NULL REFERENCES public.regional_divisions(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('user', 'voice_room', 'live_broadcast')),
  target_id text NOT NULL,
  target_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  target_label text NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 60),
  category text NOT NULL DEFAULT 'local_law_violation',
  reason text NOT NULL,
  expires_at timestamptz NOT NULL,
  linked_report_id uuid NULL REFERENCES public.reports(id) ON DELETE SET NULL,
  hq_status text NOT NULL DEFAULT 'pending_hq_review' CHECK (hq_status IN ('pending_hq_review', 'upheld', 'extended_by_hq', 'lifted_by_hq', 'dismissed')),
  hq_note text NULL,
  hq_reviewed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  hq_reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_mod_actions_div_created
  ON public.regional_moderation_actions (division_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reg_mod_actions_hq_status
  ON public.regional_moderation_actions (hq_status, created_at DESC);

ALTER TABLE public.regional_moderation_actions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reg_mod_actions_select" ON public.regional_moderation_actions;
CREATE POLICY "reg_mod_actions_select"
  ON public.regional_moderation_actions
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.is_staff_member()
    OR EXISTS (
      SELECT 1 FROM public.regional_divisions d
      WHERE d.id = division_id AND d.director_user_id = auth.uid() AND d.is_active = true
    )
    OR EXISTS (
      SELECT 1 FROM public.regional_division_staff s
      JOIN public.regional_divisions d ON d.id = s.division_id AND d.is_active = true
      WHERE s.division_id = division_id AND s.user_id = auth.uid() AND s.is_active = true
        AND COALESCE((s.permissions->>'can_moderate_temp_ban')::boolean, false) = true
    )
  );

CREATE OR REPLACE FUNCTION famo_private.is_user_affiliated_with_division(
  p_user_id uuid,
  p_division_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.agencies a
    WHERE a.owner_user_id = p_user_id
      AND a.division_id = p_division_id
      AND a.is_active = true
      AND a.banned_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    JOIN public.agencies a ON a.id = m.agency_id
    WHERE m.user_id = p_user_id
      AND m.left_at IS NULL
      AND a.division_id = p_division_id
      AND a.is_active = true
      AND a.banned_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM public.recharge_agents ra
    WHERE ra.user_id = p_user_id
      AND ra.division_id = p_division_id
      AND ra.is_active = true
  );
$function$;

CREATE OR REPLACE FUNCTION public.regional_division_list_moderation_targets(
  p_search text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_q text := lower(btrim(COALESCE(p_search, '')));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_uid
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_moderate_temp_ban')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'affiliated_users', COALESCE((
      SELECT jsonb_agg(u_obj ORDER BY u_obj->>'name' ASC)
      FROM (
        SELECT DISTINCT ON (p.id)
          jsonb_build_object(
            'id', p.id,
            'profile_id', p.profile_id,
            'name', p.name,
            'avatar_url', p.avatar_url,
            'affiliation', COALESCE(ag.name, ra.name, 'Division Member'),
            'is_temp_banned', COALESCE(ub.is_active = true AND (ub.banned_until IS NULL OR ub.banned_until > now()), false),
            'banned_until', ub.banned_until
          ) AS u_obj
        FROM public.profiles p
        LEFT JOIN public.agency_memberships m ON m.user_id = p.id AND m.left_at IS NULL
        LEFT JOIN public.agencies ag ON (ag.id = m.agency_id OR ag.owner_user_id = p.id) AND ag.division_id = v_div.id AND ag.is_active = true AND ag.banned_at IS NULL
        LEFT JOIN public.recharge_agents ra ON ra.user_id = p.id AND ra.division_id = v_div.id AND ra.is_active = true
        LEFT JOIN public.user_bans ub ON ub.user_id = p.id AND ub.is_active = true
        WHERE (ag.id IS NOT NULL OR ra.id IS NOT NULL)
          AND p.id IS DISTINCT FROM v_div.director_user_id
          AND p.id IS DISTINCT FROM v_uid
          AND COALESCE(p.isadmin, false) = false
          AND COALESCE(p.staff_role, '') NOT IN ('super_admin', 'manager', 'moderator')
          AND (
            v_q = ''
            OR lower(COALESCE(p.name, '')) LIKE '%' || v_q || '%'
            OR p.profile_id::text LIKE '%' || v_q || '%'
          )
        LIMIT 80
      ) sub_u
    ), '[]'::jsonb),
    'active_voice_rooms', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', lr.id,
          'public_room_id', lr.public_room_id,
          'title', lr.title,
          'owner_user_id', lr.owner_user_id,
          'owner_name', p.name,
          'owner_profile_id', p.profile_id,
          'avatar_url', lr.avatar_url,
          'is_active', lr.is_active,
          'temp_suspended_until', lr.temp_suspended_until
        )
        ORDER BY lr.updated_at DESC
      )
      FROM public.live_rooms lr
      JOIN public.profiles p ON p.id = lr.owner_user_id
      WHERE lr.is_active = true
        AND famo_private.is_user_affiliated_with_division(lr.owner_user_id, v_div.id)
        AND (
          v_q = ''
          OR lower(COALESCE(lr.title, '')) LIKE '%' || v_q || '%'
          OR COALESCE(lr.public_room_id::text, '') LIKE '%' || v_q || '%'
          OR lower(COALESCE(p.name, '')) LIKE '%' || v_q || '%'
        )
      LIMIT 50
    ), '[]'::jsonb),
    'active_live_broadcasts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', b.id,
          'title', b.title,
          'host_id', b.host_id,
          'host_name', p.name,
          'host_profile_id', p.profile_id,
          'avatar_url', p.avatar_url,
          'state', b.state,
          'viewer_count', b.viewer_count,
          'started_at', b.started_at
        )
        ORDER BY b.viewer_count DESC, b.started_at DESC
      )
      FROM famo_private.broadcasts b
      JOIN public.profiles p ON p.id = b.host_id
      WHERE b.state IN ('live', 'reconnecting', 'preparing')
        AND famo_private.is_user_affiliated_with_division(b.host_id, v_div.id)
        AND (
          v_q = ''
          OR lower(COALESCE(b.title, '')) LIKE '%' || v_q || '%'
          OR lower(COALESCE(p.name, '')) LIKE '%' || v_q || '%'
          OR p.profile_id::text LIKE '%' || v_q || '%'
        )
      LIMIT 50
    ), '[]'::jsonb)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_list_moderation_targets(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.regional_division_issue_temp_ban(
  p_target_type text,
  p_target_id text,
  p_duration_minutes integer,
  p_category text DEFAULT 'local_law_violation'::text,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_type text := lower(btrim(COALESCE(p_target_type, '')));
  v_target_uuid uuid;
  v_target_user_id uuid;
  v_target_label text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_cat text := lower(btrim(COALESCE(p_category, 'local_law_violation')));
  v_report_reason text;
  v_expires_at timestamptz;
  v_report_id uuid;
  v_action_id uuid;
  v_admin_uid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_uid
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_moderate_temp_ban')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_type NOT IN ('user', 'voice_room', 'live_broadcast') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 5 OR p_duration_minutes > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'duration_must_be_5_to_60_minutes');
  END IF;
  IF char_length(v_reason) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'reason_required');
  END IF;

  v_target_uuid := p_target_id::uuid;
  v_expires_at := now() + make_interval(mins => p_duration_minutes);

  v_report_reason := CASE
    WHEN v_cat IN ('spam', 'harassment', 'inappropriate_content', 'fake_profile', 'scam', 'violence', 'other') THEN v_cat
    ELSE 'other'
  END;

  IF v_type = 'user' THEN
    SELECT p.id, COALESCE(p.name, 'User') || ' (#' || COALESCE(p.profile_id::text, '?') || ')'
    INTO v_target_user_id, v_target_label
    FROM public.profiles p
    WHERE p.id = v_target_uuid;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_found');
    END IF;
    IF v_target_user_id = v_div.director_user_id OR v_target_user_id = v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_ban_protected_user');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = v_target_user_id
        AND (COALESCE(p.isadmin, false) = true OR COALESCE(p.staff_role, '') IN ('super_admin', 'manager', 'moderator'))
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_ban_hq_staff');
    END IF;
    IF NOT famo_private.is_user_affiliated_with_division(v_target_user_id, v_div.id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_in_your_division');
    END IF;

    INSERT INTO public.user_bans (user_id, banned_by, banned_until, reason, is_active)
    VALUES (
      v_target_user_id, v_uid, v_expires_at,
      format('Regional Temp Ban (%sm) [%s]: %s', p_duration_minutes, v_div.name, v_reason),
      true
    )
    ON CONFLICT (user_id) DO UPDATE
      SET banned_by = v_uid,
          banned_until = v_expires_at,
          reason = format('Regional Temp Ban (%sm) [%s]: %s', p_duration_minutes, v_div.name, v_reason),
          is_active = true,
          created_at = now();

    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_target_user_id, v_uid, 'system_notice', 'regional_temp_ban',
      format('Your account received a %s-minute temporary restriction from Regional Division "%s" pending HQ review. Reason: %s', p_duration_minutes, v_div.name, v_reason),
      false
    );

  ELSIF v_type = 'voice_room' THEN
    SELECT lr.owner_user_id, COALESCE(lr.title, 'Voice Room') || ' (#' || COALESCE(lr.public_room_id::text, '?') || ')'
    INTO v_target_user_id, v_target_label
    FROM public.live_rooms lr
    WHERE lr.id = v_target_uuid;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_found');
    END IF;
    IF NOT famo_private.is_user_affiliated_with_division(v_target_user_id, v_div.id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_in_your_division');
    END IF;

    UPDATE public.live_rooms
    SET status = 'archived',
        is_active = false,
        is_locked = true,
        lock_expires_at = v_expires_at,
        temp_suspended_until = v_expires_at,
        temp_suspended_reason = v_reason,
        updated_at = now()
    WHERE id = v_target_uuid;

    UPDATE public.live_room_mic_seats
    SET user_id = NULL, occupied_at = NULL, updated_at = now()
    WHERE room_id = v_target_uuid;

    DELETE FROM public.live_room_presence WHERE room_id = v_target_uuid;

    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_target_user_id, v_uid, 'system_notice', 'regional_temp_ban',
      format('Your voice room "%s" was temporarily suspended for %s minutes by Regional Division "%s" pending HQ review. Reason: %s', v_target_label, p_duration_minutes, v_div.name, v_reason),
      false
    );

  ELSIF v_type = 'live_broadcast' THEN
    SELECT b.host_id, COALESCE(b.title, 'Live Broadcast')
    INTO v_target_user_id, v_target_label
    FROM famo_private.broadcasts b
    WHERE b.id = v_target_uuid;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_found');
    END IF;
    IF NOT famo_private.is_user_affiliated_with_division(v_target_user_id, v_div.id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_not_in_your_division');
    END IF;

    UPDATE famo_private.broadcasts
    SET state = 'ended',
        ended_at = now(),
        end_reason = 'regional_temp_ban'
    WHERE id = v_target_uuid
      AND state <> 'ended';

    INSERT INTO public.broadcast_signals(broadcast_id)
    VALUES (v_target_uuid)
    ON CONFLICT (broadcast_id) DO UPDATE SET revision = gen_random_uuid();

    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_target_user_id, v_uid, 'system_notice', 'regional_temp_ban',
      format('Your live broadcast "%s" was ended temporarily (%s-min regional action) by "%s" pending HQ review. Reason: %s', v_target_label, p_duration_minutes, v_div.name, v_reason),
      false
    );
  END IF;

  INSERT INTO public.reports (
    reporter_id,
    reported_user_id,
    reported_room_id,
    report_type,
    reason,
    description,
    status
  )
  VALUES (
    v_uid,
    v_target_user_id,
    CASE WHEN v_type = 'voice_room' THEN v_target_uuid ELSE NULL END,
    CASE WHEN v_type = 'user' THEN 'user' ELSE 'room' END,
    v_report_reason,
    format('[Regional Temp Ban - %s] Type: %s | Target: %s | Duration: %s min | Category: %s | Reason: %s',
      v_div.name, v_type, v_target_label, p_duration_minutes, v_cat, v_reason),
    'pending'
  )
  RETURNING id INTO v_report_id;

  INSERT INTO public.regional_moderation_actions (
    division_id, actor_user_id, target_type, target_id, target_user_id,
    target_label, duration_minutes, category, reason, expires_at,
    linked_report_id, hq_status
  )
  VALUES (
    v_div.id, v_uid, v_type, p_target_id, v_target_user_id,
    v_target_label, p_duration_minutes, v_cat, v_reason, v_expires_at,
    v_report_id, 'pending_hq_review'
  )
  RETURNING id INTO v_action_id;

  FOR v_admin_uid IN
    SELECT DISTINCT p.id FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager', 'moderator')
  LOOP
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_admin_uid,
      v_uid,
      'system_notice',
      'regional_moderation_escalation',
      format(
        'Regional Temp Ban Escalation from "%s": %s "%s" suspended for %s min (%s). Review in Admin -> Reports -> Regional Escalations.',
        v_div.name, v_type, v_target_label, p_duration_minutes, v_cat
      ),
      false
    );
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'action_id', v_action_id,
    'report_id', v_report_id,
    'expires_at', v_expires_at
  );
EXCEPTION WHEN invalid_text_representation THEN
  RETURN jsonb_build_object('success', false, 'error', 'invalid_target_id');
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_issue_temp_ban(text, text, integer, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_regional_moderation_actions(p_status text DEFAULT 'all'::text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_filter text := lower(btrim(COALESCE(p_status, 'all')));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.is_staff_member()
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'division_id', m.division_id,
        'division_name', d.name,
        'region_code', d.region_code,
        'actor_user_id', m.actor_user_id,
        'actor_name', ap.name,
        'actor_profile_id', ap.profile_id,
        'target_type', m.target_type,
        'target_id', m.target_id,
        'target_user_id', m.target_user_id,
        'target_label', m.target_label,
        'duration_minutes', m.duration_minutes,
        'category', m.category,
        'reason', m.reason,
        'expires_at', m.expires_at,
        'linked_report_id', m.linked_report_id,
        'hq_status', m.hq_status,
        'hq_note', m.hq_note,
        'hq_reviewer_name', rp.name,
        'hq_reviewed_at', m.hq_reviewed_at,
        'created_at', m.created_at
      )
      ORDER BY
        CASE WHEN m.hq_status = 'pending_hq_review' THEN 0 ELSE 1 END,
        m.created_at DESC
    )
    FROM public.regional_moderation_actions m
    JOIN public.regional_divisions d ON d.id = m.division_id
    LEFT JOIN public.profiles ap ON ap.id = m.actor_user_id
    LEFT JOIN public.profiles rp ON rp.id = m.hq_reviewed_by
    WHERE v_filter = 'all' OR m.hq_status = v_filter
  ), '[]'::jsonb);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_regional_moderation_actions(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_regional_moderation_action(
  p_action_id uuid,
  p_decision text,
  p_extend_hours integer DEFAULT NULL::integer,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_row public.regional_moderation_actions%rowtype;
  v_div_dir uuid;
  v_div_name text;
  v_new_until timestamptz;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.is_staff_member()
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('upheld', 'extended_by_hq', 'lifted_by_hq', 'dismissed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_row FROM public.regional_moderation_actions WHERE id = p_action_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'action_not_found');
  END IF;

  IF v_decision = 'extended_by_hq' THEN
    v_new_until := now() + make_interval(hours => GREATEST(1, LEAST(COALESCE(p_extend_hours, 24), 720)));
    IF v_row.target_type = 'user' AND v_row.target_user_id IS NOT NULL THEN
      INSERT INTO public.user_bans (user_id, banned_by, banned_until, reason, is_active)
      VALUES (v_row.target_user_id, v_actor, v_new_until, COALESCE(v_note, 'Extended by HQ Admin after regional escalation'), true)
      ON CONFLICT (user_id) DO UPDATE
        SET banned_by = v_actor,
            banned_until = v_new_until,
            reason = COALESCE(v_note, 'Extended by HQ Admin after regional escalation'),
            is_active = true;
    ELSIF v_row.target_type = 'voice_room' THEN
      UPDATE public.live_rooms
      SET status = 'archived', is_active = false, is_locked = true,
          lock_expires_at = v_new_until, temp_suspended_until = v_new_until,
          temp_suspended_reason = COALESCE(v_note, temp_suspended_reason), updated_at = now()
      WHERE id = v_row.target_id::uuid;
    END IF;
  ELSIF v_decision IN ('lifted_by_hq', 'dismissed') THEN
    IF v_row.target_type = 'user' AND v_row.target_user_id IS NOT NULL THEN
      UPDATE public.user_bans SET is_active = false WHERE user_id = v_row.target_user_id;
    ELSIF v_row.target_type = 'voice_room' THEN
      UPDATE public.live_rooms
      SET status = 'active', is_active = true, is_locked = false,
          lock_expires_at = NULL, temp_suspended_until = NULL, temp_suspended_reason = NULL, updated_at = now()
      WHERE id = v_row.target_id::uuid;
    END IF;
  END IF;

  UPDATE public.regional_moderation_actions
  SET hq_status = v_decision,
      hq_note = v_note,
      hq_reviewed_by = v_actor,
      hq_reviewed_at = now()
  WHERE id = p_action_id;

  IF v_row.linked_report_id IS NOT NULL THEN
    UPDATE public.reports
    SET status = CASE WHEN v_decision = 'dismissed' THEN 'dismissed' ELSE 'resolved' END,
        admin_note = COALESCE(v_note, 'Reviewed via Regional Escalations: ' || v_decision),
        reviewed_by = v_actor,
        reviewed_at = now()
    WHERE id = v_row.linked_report_id;
  END IF;

  SELECT director_user_id, name INTO v_div_dir, v_div_name
  FROM public.regional_divisions WHERE id = v_row.division_id;

  IF v_div_dir IS NOT NULL THEN
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_div_dir, v_actor, 'system_notice', 'regional_moderation_reviewed',
      format(
        'HQ Admin issued final decision "%s" on regional temp ban for "%s" (%s).%s',
        v_decision, COALESCE(v_row.target_label, v_row.target_id), v_row.target_type,
        CASE WHEN v_note IS NOT NULL THEN ' Note: ' || v_note ELSE '' END
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'action_id', p_action_id, 'hq_status', v_decision);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_review_regional_moderation_action(uuid, text, integer, text) TO authenticated;

-- =============================================================================
-- 7. Upgrade get_my_regional_division_portal() with all 6 feature payloads
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_my_regional_division_portal()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_role text := NULL;
  v_perms jsonb;
  v_coins_per_usd numeric := 1000;
  v_cur_month date := date_trunc('month', now())::date;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'has_access', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (d.director_user_id = v_uid OR s.user_id IS NOT NULL)
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'has_access', false);
  END IF;

  IF v_div.director_user_id = v_uid THEN
    v_role := 'director';
    v_perms := jsonb_build_object(
      'can_view_analytics', true,
      'can_recruit_partners', true,
      'can_review_withdrawals', true,
      'can_moderate_temp_ban', true,
      'can_view_earnings', true
    );
  ELSE
    SELECT s.role, famo_private.sanitize_division_permissions(COALESCE(s.permissions, '{}'::jsonb))
    INTO v_role, v_perms
    FROM public.regional_division_staff s
    WHERE s.division_id = v_div.id AND s.user_id = v_uid AND s.is_active = true
    LIMIT 1;
  END IF;

  SELECT GREATEST(1, COALESCE(NULLIF((config->>'coins_per_usd')::numeric, 0), 1000))
  INTO v_coins_per_usd
  FROM public.phase6_platform_config
  ORDER BY id ASC
  LIMIT 1;
  v_coins_per_usd := COALESCE(v_coins_per_usd, 1000);

  RETURN jsonb_build_object(
    'success', true,
    'has_access', true,
    'my_role', COALESCE(v_role, 'coordinator'),
    'my_permissions', v_perms,
    'max_staff_limit', 12,
    -- Separated Regional Division Earnings Wallet (ZERO mix with personal wallet!)
    'division_wallet_coins', COALESCE(v_div.earnings_coins_balance, 0),
    'division_wallet_on_hold', COALESCE(v_div.earnings_coins_on_hold, 0),
    'director_wallet_coins', COALESCE(v_div.earnings_coins_balance, 0),
    -- Personal Gems shown strictly as a read-only separation reference for the Director
    'director_personal_gems', CASE
      WHEN v_role = 'director' THEN COALESCE((SELECT w.gems FROM public.wallets w WHERE w.user_id = v_uid), 0)
      ELSE NULL
    END,
    'withdrawal_window_open', public.is_withdrawal_window(now()),
    'pricing_config', jsonb_build_object(
      'coins_per_usd', v_coins_per_usd,
      'wholesale_tiers', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'min_usd', t.min_purchase_usd,
            'max_usd', t.max_purchase_usd,
            'bonus_pct', t.bonus_percentage,
            'description', t.description
          )
          ORDER BY t.min_purchase_usd ASC
        )
        FROM public.recharge_agent_discount_tiers t
        WHERE t.is_active = true
      ), '[]'::jsonb),
      'retail_packages', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', cp.id,
            'name_en', cp.name_en,
            'price_usd', cp.price_usd,
            'base_coins', cp.base_coins,
            'bonus_coins', cp.bonus_coins
          )
          ORDER BY cp.sort_order ASC
        )
        FROM public.coin_packages cp
        WHERE cp.is_active = true
      ), '[]'::jsonb),
      'payout_methods', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'method_code', pm.method_code,
            'title_en', pm.title_en,
            'title_ar', pm.title_ar,
            'min_usd', pm.min_usd,
            'max_usd', pm.max_usd
          )
          ORDER BY pm.sort_order ASC
        )
        FROM public.payout_methods_config pm
        WHERE pm.is_enabled = true
          AND pm.is_visible = true
          AND pm.method_code <> 'recharge_agent'
      ), '[]'::jsonb)
    ),
    'division', jsonb_build_object(
      'id', v_div.id,
      'name', v_div.name,
      'slug', v_div.slug,
      'region_code', v_div.region_code,
      'country_codes', to_jsonb(COALESCE(v_div.country_codes, ARRAY[]::text[])),
      'family_ad_rate_pct', v_div.family_ad_rate_pct,
      'recharge_volume_rate_pct', v_div.recharge_volume_rate_pct,
      'earnings_coins_balance', COALESCE(v_div.earnings_coins_balance, 0),
      'earnings_coins_on_hold', COALESCE(v_div.earnings_coins_on_hold, 0),
      'is_active', v_div.is_active,
      'notes', v_div.notes,
      'director', (
        SELECT jsonb_build_object('id', dp.id, 'profile_id', dp.profile_id, 'name', dp.name, 'avatar_url', dp.avatar_url)
        FROM public.profiles dp WHERE dp.id = v_div.director_user_id
      )
    ),
    'kpis', jsonb_build_object(
      'agencies_count', (SELECT count(*)::integer FROM public.agencies a WHERE a.division_id = v_div.id AND a.is_active = true AND a.banned_at IS NULL),
      'recharge_agents_count', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true),
      'active_agents_now', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true AND ra.availability_status = 'active_now'),
      'total_earned_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0),
      'competition_bonus_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid' AND e.source_kind LIKE 'competition_%'), 0),
      'volume_commission_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid' AND e.source_kind NOT LIKE 'competition_%'), 0),
      'total_base_volume_coins', COALESCE((SELECT sum(e.base_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0),
      'division_wallet_coins', COALESCE(v_div.earnings_coins_balance, 0),
      'division_wallet_on_hold', COALESCE(v_div.earnings_coins_on_hold, 0),
      'pending_proof_reviews_count', (
        SELECT count(*)::integer FROM public.gem_withdrawal_splits s
        JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
        WHERE ra.division_id = v_div.id
          AND s.payout_method = 'recharge_agent'
          AND s.status = 'proof_submitted'
          AND s.regional_review_status = 'pending_review'
      ),
      'pending_moderation_escalations_count', (
        SELECT count(*)::integer FROM public.regional_moderation_actions m
        WHERE m.division_id = v_div.id AND m.hq_status = 'pending_hq_review'
      ),
      'recruited_offers_count', (
        SELECT count(*)::integer FROM public.partner_onboarding_offers o
        WHERE o.source_division_id = v_div.id
      )
    ),
    'agencies', COALESCE((
      SELECT jsonb_agg(row_obj)
      FROM (
        SELECT jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'logo_url', a.logo_url,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'supports_creator_management', COALESCE(a.supports_creator_management, true),
          'supports_ad_agency', COALESCE(a.supports_ad_agency, false),
          'specialty_tag', COALESCE(a.specialty_tag, 'general'),
          'country_code', a.country_code,
          'is_active', a.is_active,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'members_count', (SELECT count(*)::integer FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL),
          'current_month_gems', COALESCE((
            SELECT sum(ge.display_gems)::bigint FROM public.agency_gift_events ge
            WHERE ge.agency_id = a.id AND ge.created_at >= v_cur_month
          ), 0),
          'current_month_payout_usd', COALESCE((
            SELECT round(sum(ge.agency_usd)::numeric, 2) FROM public.agency_gift_events ge
            WHERE ge.agency_id = a.id AND ge.created_at >= v_cur_month
          ), 0),
          'all_time_gems', COALESCE((
            SELECT sum(ge.display_gems)::bigint FROM public.agency_gift_events ge
            WHERE ge.agency_id = a.id
          ), 0),
          'division_commission_coins', COALESCE((
            SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e
            WHERE e.division_id = v_div.id AND e.agency_id = a.id AND e.status = 'paid'
          ), 0),
          'active_delegations_count', (
            SELECT count(*)::integer FROM public.ad_agency_delegations d2
            WHERE d2.agency_id = a.id AND d2.status = 'active'
          ),
          'pending_client_requests_count', (
            SELECT count(*)::integer FROM public.ad_agency_client_requests cr
            WHERE cr.agency_id = a.id AND cr.status = 'pending'
          )
        ) AS row_obj
        FROM public.agencies a
        JOIN public.profiles p ON p.id = a.owner_user_id
        WHERE a.division_id = v_div.id
        ORDER BY
          COALESCE((SELECT sum(ge.display_gems) FROM public.agency_gift_events ge WHERE ge.agency_id = a.id AND ge.created_at >= v_cur_month), 0) DESC,
          (SELECT count(*) FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL) DESC,
          a.created_at DESC
      ) sub_ag
    ), '[]'::jsonb),
    'recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'user_id', ra.user_id,
          'name', ra.name,
          'profile_id', COALESCE(ra.profile_id, p.profile_id),
          'country_code', ra.country_code,
          'is_active', ra.is_active,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url,
          'division_commission_coins', COALESCE((
            SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e
            WHERE e.division_id = v_div.id AND e.recharge_agent_id = ra.id AND e.status = 'paid'
          ), 0),
          'pending_proof_reviews_count', (
            SELECT count(*)::integer FROM public.gem_withdrawal_splits s
            WHERE s.recharge_agent_id = ra.id AND s.status = 'proof_submitted' AND s.regional_review_status = 'pending_review'
          )
        )
        ORDER BY (ra.availability_status = 'active_now') DESC, ra.id ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.division_id = v_div.id
    ), '[]'::jsonb),
    'all_active_recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'user_id', ra.user_id,
          'name', ra.name,
          'profile_id', COALESCE(p.profile_id, ra.profile_id),
          'country_code', ra.country_code,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url,
          'in_my_division', (ra.division_id = v_div.id)
        )
        ORDER BY (ra.division_id = v_div.id) DESC, (ra.availability_status = 'active_now') DESC, ra.name ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.is_active = true
        AND ra.user_id IS DISTINCT FROM v_div.director_user_id
    ), '[]'::jsonb),
    'staff', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', st.id,
          'user_id', st.user_id,
          'profile_id', sp.profile_id,
          'name', sp.name,
          'avatar_url', sp.avatar_url,
          'role', st.role,
          'title', st.title,
          'permissions', famo_private.sanitize_division_permissions(COALESCE(st.permissions, '{}'::jsonb)),
          'is_active', st.is_active,
          'created_at', st.created_at
        )
        ORDER BY st.is_active DESC, st.created_at ASC
      )
      FROM public.regional_division_staff st
      JOIN public.profiles sp ON sp.id = st.user_id
      WHERE st.division_id = v_div.id
    ), '[]'::jsonb),
    'earnings', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'source_kind', e.source_kind,
          'base_coins', e.base_coins,
          'rate_pct', e.rate_pct,
          'commission_coins', e.commission_coins,
          'status', e.status,
          'reverse_reason', e.reverse_reason,
          'created_at', e.created_at,
          'agency_name', a.name,
          'agent_name', ra.name
        )
        ORDER BY e.created_at DESC
      )
      FROM (SELECT * FROM public.regional_division_earnings WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 100) e
      LEFT JOIN public.agencies a ON a.id = e.agency_id
      LEFT JOIN public.recharge_agents ra ON ra.id = e.recharge_agent_id
    ), '[]'::jsonb),
    'coin_transfers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'target_type', t.target_type,
          'target_profile_id', t.target_profile_id,
          'target_name', COALESCE(tra.name, tp.name, '-'),
          'target_avatar_url', tp.avatar_url,
          'amount_coins', t.amount_coins,
          'pricing_mode', t.pricing_mode,
          'applied_bonus_pct', t.applied_bonus_pct,
          'estimated_usd', t.estimated_usd,
          'note', t.note,
          'created_at', t.created_at
        )
        ORDER BY t.created_at DESC
      )
      FROM (
        SELECT * FROM public.regional_division_coin_transfers
        WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 50
      ) t
      LEFT JOIN public.profiles tp ON tp.id = t.target_user_id
      LEFT JOIN public.recharge_agents tra ON tra.id = t.target_recharge_agent_id
    ), '[]'::jsonb),
    'recruited_offers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'token', o.token,
          'invite_url', 'https://getfamo.com/partner-offer/' || o.token,
          'partner_type', o.partner_type,
          'recipient_profile_id', o.recipient_profile_id,
          'recipient_name', o.recipient_name,
          'entity_name', o.applicant_data->>'entity_name',
          'status', o.status,
          'admin_note', o.admin_note,
          'provisioned_entity_type', o.provisioned_entity_type,
          'provisioned_entity_id', o.provisioned_entity_id,
          'expires_at', o.expires_at,
          'submitted_at', o.submitted_at,
          'reviewed_at', o.reviewed_at,
          'created_at', o.created_at
        )
        ORDER BY o.created_at DESC
      )
      FROM (
        SELECT * FROM public.partner_onboarding_offers
        WHERE source_division_id = v_div.id ORDER BY created_at DESC LIMIT 50
      ) o
    ), '[]'::jsonb),
    'cash_withdrawals', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', w.id,
          'cycle_month', w.cycle_month,
          'coins_requested', w.coins_requested,
          'coins_per_usd', w.coins_per_usd,
          'payout_usd', w.payout_usd,
          'payout_method', w.payout_method,
          'note', w.note,
          'status', w.status,
          'admin_note', w.admin_note,
          'paid_at', w.paid_at,
          'created_at', w.created_at
        )
        ORDER BY w.created_at DESC
      )
      FROM (
        SELECT * FROM public.regional_division_cash_withdrawals
        WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 24
      ) w
    ), '[]'::jsonb),
    'moderation_actions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'target_type', m.target_type,
          'target_id', m.target_id,
          'target_label', m.target_label,
          'duration_minutes', m.duration_minutes,
          'category', m.category,
          'reason', m.reason,
          'expires_at', m.expires_at,
          'hq_status', m.hq_status,
          'hq_note', m.hq_note,
          'hq_reviewed_at', m.hq_reviewed_at,
          'created_at', m.created_at
        )
        ORDER BY m.created_at DESC
      )
      FROM (
        SELECT * FROM public.regional_moderation_actions
        WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 50
      ) m
    ), '[]'::jsonb)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_regional_division_portal() TO authenticated;

COMMIT;

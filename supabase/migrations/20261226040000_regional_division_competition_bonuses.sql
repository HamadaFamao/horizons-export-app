-- =============================================================================
-- Migration: 20261226040000_regional_division_competition_bonuses.sql
-- Purpose:
--   1. Extend regional_division_earnings.source_kind CHECK constraint to support
--      all 6 individual competition/event bonus categories.
--   2. Seed configurable competition bonus rates inside phase6_platform_config.
--   3. Add famo_private.resolve_user_regional_division(uuid).
--   4. Upgrade famo_private.credit_regional_division_commission() to support
--      percentage-based & fixed podium competition bonuses + director notices.
--   5. Attach non-blocking AFTER INSERT triggers on public.wallet_events and
--      public.championship_honor_ledger so regional directors earn bonuses
--      automatically whenever an affiliated agency, family, or creator wins.
--   6. Add admin_award_division_competition_bonus() RPC for manual events.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Extend source_kind constraint on public.regional_division_earnings
-- -----------------------------------------------------------------------------
ALTER TABLE public.regional_division_earnings
  DROP CONSTRAINT IF EXISTS regional_division_earnings_source_kind_check;

ALTER TABLE public.regional_division_earnings
  ADD CONSTRAINT regional_division_earnings_source_kind_check
  CHECK (
    source_kind = ANY (ARRAY[
      'family_ad_volume'::text,
      'recharge_wholesale'::text,
      'influencer_sponsorship'::text,
      'competition_daily'::text,
      'competition_weekly'::text,
      'competition_monthly'::text,
      'competition_yearly_seasonal'::text,
      'competition_pk_live'::text,
      'competition_arcade_templates'::text
    ])
  );

-- -----------------------------------------------------------------------------
-- 2. Seed competition_bonuses config in public.phase6_platform_config
-- -----------------------------------------------------------------------------
UPDATE public.phase6_platform_config
SET config = jsonb_set(
  COALESCE(config, '{}'::jsonb),
  '{regional_divisions}',
  COALESCE(config->'regional_divisions', '{}'::jsonb) || jsonb_build_object(
    'enabled', COALESCE((config->'regional_divisions'->>'enabled')::boolean, true),
    'default_family_ad_rate_pct', COALESCE((config->'regional_divisions'->>'default_family_ad_rate_pct')::numeric, 3),
    'default_recharge_volume_rate_pct', COALESCE((config->'regional_divisions'->>'default_recharge_volume_rate_pct')::numeric, 1.5),
    'competition_bonuses', COALESCE(config->'regional_divisions'->'competition_bonuses', '{}'::jsonb) || jsonb_build_object(
      'enabled', true,
      'daily_pct', 5,
      'daily_podium_bonus_coins', 250,
      'weekly_pct', 10,
      'weekly_podium_bonus_coins', 500,
      'monthly_pct', 12,
      'monthly_podium_bonus_coins', 2000,
      'yearly_seasonal_pct', 15,
      'yearly_seasonal_podium_bonus_coins', 5000,
      'pk_live_pct', 8,
      'pk_live_podium_bonus_coins', 500,
      'arcade_templates_pct', 8
    )
  ),
  true
),
updated_at = now();

-- -----------------------------------------------------------------------------
-- 3. Resolve a user's affiliated active regional division (owner -> member -> agent)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.resolve_user_regional_division(
  p_user_id uuid,
  OUT division_id uuid,
  OUT agency_id uuid,
  OUT recharge_agent_id bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  division_id := NULL;
  agency_id := NULL;
  recharge_agent_id := NULL;

  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  -- Priority 1: Active agency owned by user linked to active regional division
  SELECT a.division_id, a.id
  INTO division_id, agency_id
  FROM public.agencies a
  JOIN public.regional_divisions d ON d.id = a.division_id AND d.is_active = true
  WHERE a.owner_user_id = p_user_id
    AND a.is_active = true
    AND a.banned_at IS NULL
    AND a.division_id IS NOT NULL
  ORDER BY a.created_at ASC
  LIMIT 1;

  IF division_id IS NOT NULL THEN
    RETURN;
  END IF;

  -- Priority 2: Active agency membership linked to active regional division
  SELECT a.division_id, a.id
  INTO division_id, agency_id
  FROM public.agency_memberships m
  JOIN public.agencies a ON a.id = m.agency_id AND a.is_active = true AND a.banned_at IS NULL
  JOIN public.regional_divisions d ON d.id = a.division_id AND d.is_active = true
  WHERE m.user_id = p_user_id
    AND m.left_at IS NULL
    AND a.division_id IS NOT NULL
  ORDER BY m.joined_at DESC
  LIMIT 1;

  IF division_id IS NOT NULL THEN
    RETURN;
  END IF;

  -- Priority 3: Active recharge agent linked to active regional division
  SELECT ra.division_id, ra.id
  INTO division_id, recharge_agent_id
  FROM public.recharge_agents ra
  JOIN public.regional_divisions d ON d.id = ra.division_id AND d.is_active = true
  WHERE ra.user_id = p_user_id
    AND ra.is_active = true
    AND ra.division_id IS NOT NULL
  ORDER BY ra.created_at ASC
  LIMIT 1;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 4. Upgrade credit_regional_division_commission to support all 9 source kinds
--    + optional fixed podium bonus Coins + director notification
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS famo_private.credit_regional_division_commission(uuid, text, text, bigint, uuid, bigint);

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

  SELECT * INTO v_div FROM public.regional_divisions WHERE id = p_division_id;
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

  PERFORM public.ensure_wallet(v_div.director_user_id);
  UPDATE public.wallets
  SET coins = coins + v_comm,
      updated_at = now()
  WHERE user_id = v_div.director_user_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_div.director_user_id,
    'regional_division_commission',
    v_comm,
    CASE
      WHEN p_fixed_bonus_coins IS NOT NULL AND p_fixed_bonus_coins > 0 THEN
        'Regional division (' || v_div.name || ') podium bonus on ' || p_source_kind
      ELSE
        'Regional division (' || v_div.name || ') commission (' || v_rate || '%) on ' || p_source_kind
    END,
    jsonb_build_object(
      'division_id', v_div.id,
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
        'regional_division_bonus',
        'regional_division',
        format(
          'Regional division bonus: +%s Coins (%s) credited to "%s" for an affiliated winner!',
          v_comm, p_source_kind, v_div.name
        ),
        false
      );
    EXCEPTION WHEN OTHERS THEN
      -- Notification failure must never roll back the bonus credit
      NULL;
    END;
  END IF;

  RETURN v_comm;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 5a. Non-blocking trigger on public.wallet_events for competition rewards
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.trg_division_bonus_from_wallet_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_prize bigint;
  v_aff record;
  v_kind text;
  v_text text;
BEGIN
  IF NEW.event_type NOT IN ('competition_reward', 'arcade_reward', 'template_contest_reward') THEN
    RETURN NEW;
  END IF;

  v_prize := GREATEST(COALESCE(NEW.coins_delta, 0), COALESCE(NEW.gems_delta, 0));
  IF v_prize <= 0 OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_aff FROM famo_private.resolve_user_regional_division(NEW.user_id);
  IF v_aff.division_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_text := lower(COALESCE(NEW.description, '') || ' ' || COALESCE(NEW.meta::text, ''));

  IF NEW.event_type IN ('arcade_reward', 'template_contest_reward')
     OR v_text ~ '(arcade|template|ludo|trivia|spin|crack)' THEN
    v_kind := 'competition_arcade_templates';
  ELSIF v_text ~ '(year|annual|season)' THEN
    v_kind := 'competition_yearly_seasonal';
  ELSIF v_text ~ 'month' THEN
    v_kind := 'competition_monthly';
  ELSIF v_text ~ '(^|[^a-z])pk([^a-z]|$)|live|broadcast|voice|room' THEN
    v_kind := 'competition_pk_live';
  ELSIF v_text ~ 'daily' THEN
    v_kind := 'competition_daily';
  ELSE
    v_kind := 'competition_weekly';
  END IF;

  PERFORM famo_private.credit_regional_division_commission(
    v_aff.division_id,
    v_kind,
    'wallet_comp:' || NEW.id::text,
    v_prize,
    v_aff.agency_id,
    v_aff.recharge_agent_id,
    NULL
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block winner reward settlement
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_division_bonus_on_wallet_competition_reward ON public.wallet_events;
CREATE TRIGGER trg_division_bonus_on_wallet_competition_reward
  AFTER INSERT ON public.wallet_events
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_division_bonus_from_wallet_event();

-- -----------------------------------------------------------------------------
-- 5b. Non-blocking trigger on public.championship_honor_ledger for podium bonus
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.trg_division_bonus_from_honor_ledger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_aff record;
  v_cb jsonb;
  v_kind text;
  v_fixed_bonus bigint := 0;
  v_horizon text := lower(COALESCE(NEW.horizon, ''));
BEGIN
  IF NEW.user_id IS NULL OR COALESCE(NEW.rank, 99) NOT BETWEEN 1 AND 3 THEN
    RETURN NEW;
  END IF;

  -- Daily podium bonus applies to #1 winner only
  IF v_horizon = 'daily' AND NEW.rank <> 1 THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_aff FROM famo_private.resolve_user_regional_division(NEW.user_id);
  IF v_aff.division_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(config->'regional_divisions'->'competition_bonuses', '{}'::jsonb)
  INTO v_cb
  FROM public.phase6_platform_config
  WHERE id = 1;

  IF COALESCE((v_cb->>'enabled')::boolean, true) = false THEN
    RETURN NEW;
  END IF;

  IF v_horizon IN ('yearly', 'annual', 'seasonal') THEN
    v_kind := 'competition_yearly_seasonal';
    v_fixed_bonus := COALESCE((v_cb->>'yearly_seasonal_podium_bonus_coins')::bigint, 5000);
  ELSIF v_horizon = 'monthly' THEN
    v_kind := 'competition_monthly';
    v_fixed_bonus := COALESCE((v_cb->>'monthly_podium_bonus_coins')::bigint, 2000);
  ELSIF v_horizon = 'weekly' THEN
    v_kind := 'competition_weekly';
    v_fixed_bonus := COALESCE((v_cb->>'weekly_podium_bonus_coins')::bigint, 500);
  ELSIF v_horizon = 'daily' THEN
    v_kind := 'competition_daily';
    v_fixed_bonus := COALESCE((v_cb->>'daily_podium_bonus_coins')::bigint, 250);
  ELSE
    v_kind := 'competition_pk_live';
    v_fixed_bonus := COALESCE((v_cb->>'pk_live_podium_bonus_coins')::bigint, 500);
  END IF;

  IF v_fixed_bonus > 0 THEN
    PERFORM famo_private.credit_regional_division_commission(
      v_aff.division_id,
      v_kind,
      'honor_podium:' || NEW.id::text,
      0,
      v_aff.agency_id,
      v_aff.recharge_agent_id,
      v_fixed_bonus
    );
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block championship honor awards
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_division_bonus_on_championship_honor ON public.championship_honor_ledger;
CREATE TRIGGER trg_division_bonus_on_championship_honor
  AFTER INSERT ON public.championship_honor_ledger
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_division_bonus_from_honor_ledger();

-- -----------------------------------------------------------------------------
-- 6. Admin RPC for manual competition / evaluation bonus settlement
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_award_division_competition_bonus(
  p_division_id uuid,
  p_source_kind text,
  p_base_coins bigint,
  p_reference_label text DEFAULT NULL,
  p_agency_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_ref text;
  v_comm bigint;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_source_kind NOT IN (
    'competition_daily',
    'competition_weekly',
    'competition_monthly',
    'competition_yearly_seasonal',
    'competition_pk_live',
    'competition_arcade_templates'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_competition_source_kind');
  END IF;

  IF p_division_id IS NULL OR COALESCE(p_base_coins, 0) <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'division_and_positive_base_required');
  END IF;

  v_ref := 'manual_comp:' || gen_random_uuid()::text ||
    CASE WHEN NULLIF(btrim(COALESCE(p_reference_label, '')), '') IS NOT NULL
         THEN ':' || left(btrim(p_reference_label), 60)
         ELSE ''
    END;

  v_comm := famo_private.credit_regional_division_commission(
    p_division_id,
    p_source_kind,
    v_ref,
    p_base_coins,
    p_agency_id,
    NULL,
    NULL
  );

  IF v_comm <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'bonus_not_credited');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'commission_coins', v_comm,
    'source_kind', p_source_kind,
    'source_ref', v_ref
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_award_division_competition_bonus(uuid, text, bigint, text, uuid) TO authenticated;

COMMIT;

-- =============================================================================
-- Migration: 20261226030000_creator_withdrawal_policy_and_kyc.sql
-- Purpose:
--   1. Enforce direct self-withdrawal for all family/agency members
--      (convert any legacy 'agent' withdrawal_method to 'self').
--   2. Add Admin-controlled global monthly withdrawal cycle (days 1-7,
--      max 1 request per user per cycle) inside phase6_platform_config.
--   3. Add get_withdrawal_cycle_status() and admin_toggle_global_withdrawal_cycle().
--   4. Update is_withdrawal_window(), famo_withdrawal_pricing.source_quote(),
--      famo_withdrawal_pricing.freeze_request(), and create_gem_withdrawal_request()
--      to remove hardcoded $100 floor, support exact fixed gem tiers (user keeps
--      remaining gems in wallet), enforce open cycle + 1 request per cycle.
--   5. Update submit_partner_offer_application() to require BOTH id_front and
--      id_selfie verification documents.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Convert any remaining legacy 'agent' member withdrawal method to 'self'
-- -----------------------------------------------------------------------------
UPDATE public.agency_memberships
SET withdrawal_method = 'self'
WHERE withdrawal_method = 'agent'
  AND left_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Initialize withdrawal_cycle in phase6_platform_config (preserves other keys)
-- -----------------------------------------------------------------------------
UPDATE public.phase6_platform_config
SET config = COALESCE(config, '{}'::jsonb) || jsonb_build_object(
  'withdrawal_cycle',
  COALESCE(config->'withdrawal_cycle', '{}'::jsonb) || jsonb_build_object(
    'is_open', COALESCE((config->'withdrawal_cycle'->>'is_open')::boolean, false),
    'window_start_day', 1,
    'window_end_day', 7,
    'max_requests_per_cycle', 1,
    'cycle_month', COALESCE(config->'withdrawal_cycle'->>'cycle_month', date_trunc('month', now())::date::text)
  )
),
updated_at = now();

-- -----------------------------------------------------------------------------
-- 3. is_withdrawal_window reads Admin-controlled withdrawal_cycle.is_open
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_withdrawal_window(p_now timestamp with time zone)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
    (SELECT (config->'withdrawal_cycle'->>'is_open')::boolean
     FROM public.phase6_platform_config
     LIMIT 1),
    false
  );
$function$;

-- -----------------------------------------------------------------------------
-- 4. get_withdrawal_cycle_status() for user buttons, modal & admin bars
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_withdrawal_cycle_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cycle_cfg jsonb := '{}'::jsonb;
  v_global_open boolean := false;
  v_cycle_month date := date_trunc('month', now())::date;
  v_has_override boolean := false;
  v_user_requests int := 0;
  v_fixed_tiers jsonb := '[]'::jsonb;
  v_is_open boolean := false;
BEGIN
  SELECT COALESCE(config->'withdrawal_cycle', '{}'::jsonb)
  INTO v_cycle_cfg
  FROM public.phase6_platform_config
  LIMIT 1;

  v_global_open := COALESCE((v_cycle_cfg->>'is_open')::boolean, false);
  BEGIN
    IF NULLIF(v_cycle_cfg->>'cycle_month', '') IS NOT NULL THEN
      v_cycle_month := (v_cycle_cfg->>'cycle_month')::date;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_cycle_month := date_trunc('month', now())::date;
  END;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.agency_withdrawal_overrides o
      WHERE o.agency_user_id = v_uid
        AND o.enabled = true
        AND now() BETWEEN o.starts_at AND o.ends_at
    ) INTO v_has_override;

    SELECT count(*)::int
    INTO v_user_requests
    FROM public.gem_withdrawal_requests r
    WHERE r.user_id = v_uid
      AND r.cycle_month = v_cycle_month
      AND COALESCE(r.status, '') NOT IN ('rejected', 'cancelled');
  END IF;

  v_is_open := v_global_open OR v_has_override;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'gems', t.min_gems,
        'payout_usd', t.payout_usd
      )
      ORDER BY t.min_gems ASC
    ),
    '[]'::jsonb
  )
  INTO v_fixed_tiers
  FROM public.agency_payout_tiers t
  WHERE t.is_active = true
    AND COALESCE(t.payout_usd, 0) > 0;

  RETURN jsonb_build_object(
    'is_open', v_is_open,
    'global_is_open', v_global_open,
    'has_user_override', v_has_override,
    'cycle_month', v_cycle_month::text,
    'window_start_day', COALESCE((v_cycle_cfg->>'window_start_day')::int, 1),
    'window_end_day', COALESCE((v_cycle_cfg->>'window_end_day')::int, 7),
    'max_requests_per_cycle', 1,
    'user_requests_this_cycle', v_user_requests,
    'can_submit_now', (v_is_open AND v_user_requests < 1),
    'note', v_cycle_cfg->>'note',
    'opened_at', v_cycle_cfg->>'opened_at',
    'closed_at', v_cycle_cfg->>'closed_at',
    'fixed_tiers', v_fixed_tiers
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_withdrawal_cycle_status() TO authenticated, anon;

-- -----------------------------------------------------------------------------
-- 5. admin_toggle_global_withdrawal_cycle()
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_toggle_global_withdrawal_cycle(
  p_is_open boolean,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cycle_month date := date_trunc('month', now())::date;
  v_existing jsonb := '{}'::jsonb;
  v_next jsonb;
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(config->'withdrawal_cycle', '{}'::jsonb)
  INTO v_existing
  FROM public.phase6_platform_config
  LIMIT 1;

  v_next := jsonb_build_object(
    'is_open', COALESCE(p_is_open, false),
    'window_start_day', 1,
    'window_end_day', 7,
    'max_requests_per_cycle', 1,
    'cycle_month', v_cycle_month::text,
    'note', v_clean_note,
    'opened_at', CASE WHEN COALESCE(p_is_open, false) THEN now()::text ELSE v_existing->>'opened_at' END,
    'closed_at', CASE WHEN NOT COALESCE(p_is_open, false) THEN now()::text ELSE NULL END,
    'updated_by', v_actor::text
  );

  UPDATE public.phase6_platform_config
  SET config = jsonb_set(COALESCE(config, '{}'::jsonb), '{withdrawal_cycle}', v_next, true),
      updated_at = now(),
      updated_by = v_actor;

  RETURN jsonb_build_object('success', true, 'withdrawal_cycle', v_next);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_toggle_global_withdrawal_cycle(boolean, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Remove hardcoded $100 floor from famo_withdrawal_pricing.source_quote
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.source_quote(p_owner uuid, p_cycle bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
  v_min_payout_usd numeric := 20;
  v_min_cents bigint := 2000;
BEGIN
  PERFORM famo_withdrawal_pricing.sync_commission_sources(p_owner);

  IF NOT EXISTS (
    SELECT 1 FROM public.agency_withdrawal_cycles c
    JOIN famo_private.agency_cycle_funding f ON f.cycle_id = c.id
    WHERE c.id = p_cycle AND c.agency_user_id = p_owner AND c.status = 'open' AND f.baseline_gems = 0
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gem_withdrawal_requests r
    WHERE r.cycle_id = p_cycle
      AND NOT EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations a WHERE a.request_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items gi WHERE gi.request_id = r.id)
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  SELECT COALESCE(sum(gems - reserved - spent), 0) INTO v_comm_avail
  FROM famo_withdrawal_pricing.commission_lots WHERE owner_id = p_owner;

  SELECT COALESCE(min(pmc.min_usd), 20)
  INTO v_min_payout_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;
  v_min_cents := GREATEST(100, round(v_min_payout_usd * 100)::bigint);

  -- Exact rate: $0.0005 / gem => 20 gems = $0.01 (1 cent)
  v_comm_withdrawable := (v_comm_avail / 20) * 20;
  v_comm_carried := v_comm_avail - v_comm_withdrawable;
  v_comm_cents := (v_comm_withdrawable / 20)::bigint;

  RETURN jsonb_build_object(
    'available_gems', v_comm_avail,
    'withdrawable_gems', v_comm_withdrawable,
    'carried_gems', v_comm_carried,
    'usd_cents', v_comm_cents,
    'payout_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_available_gems', v_comm_avail,
    'leader_commission_gems', v_comm_withdrawable,
    'leader_commission_carried_gems', v_comm_carried,
    'leader_commission_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_cents', v_comm_cents,
    'delegated_members_gems', 0,
    'delegated_members_carried_gems', 0,
    'delegated_members_usd', 0,
    'delegated_members_cents', 0,
    'delegated_members', '[]'::jsonb,
    'min_payout_usd', v_min_payout_usd,
    'meets_minimum', (v_comm_cents >= v_min_cents)
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- 7. Update famo_withdrawal_pricing.freeze_request:
--    - Supports exact fixed gem tiers (wallet_hold) so user keeps remaining gems.
--    - Replaces hardcoded $100 floor with lowest active payout_methods_config.min_usd.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.freeze_request(p_request bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  r public.gem_withdrawal_requests%rowtype;
  f famo_private.withdrawal_funding%rowtype;
  old famo_withdrawal_pricing.request_quotes%rowtype;
  v_tier public.agency_payout_tiers%rowtype;
  q jsonb;
  amount bigint;
  v_avail bigint := 0;
  v_withdrawable bigint := 0;
  v_carried bigint := 0;
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
  v_mem_avail bigint := 0;
  v_mem_withdrawable bigint := 0;
  v_mem_carried bigint := 0;
  v_mem_cents bigint := 0;
  s record;
  cumulative numeric := 0;
  allocated bigint := 0;
  next_cents bigint;
  cents bigint;
  v_req_cents bigint := 0;
  v_min_payout_usd numeric := 5;
  v_min_cents bigint := 500;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = (SELECT user_id FROM public.gem_withdrawal_requests WHERE id = p_request) FOR UPDATE;
  SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;

  SELECT * INTO old FROM famo_withdrawal_pricing.request_quotes WHERE request_id = p_request;
  IF FOUND THEN
    IF old.user_id IS DISTINCT FROM r.user_id OR old.reserved_gems IS DISTINCT FROM r.gems_requested OR old.cycle_id IS DISTINCT FROM r.cycle_id THEN
      RAISE EXCEPTION 'withdrawal_quote_conflict';
    END IF;
    RETURN to_jsonb(old);
  END IF;

  IF r.status <> 'pending' THEN RAISE EXCEPTION 'historical_withdrawal_review_required'; END IF;

  SELECT * INTO f FROM famo_private.withdrawal_funding WHERE request_id = p_request FOR UPDATE;
  IF NOT FOUND OR f.state <> 'reserved' OR f.user_id IS DISTINCT FROM r.user_id
     OR f.amount IS DISTINCT FROM r.gems_requested OR f.cycle_id IS DISTINCT FROM r.cycle_id THEN
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  SELECT COALESCE(min(pmc.min_usd), 5)
  INTO v_min_payout_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;
  v_min_cents := GREATEST(100, round(v_min_payout_usd * 100)::bigint);

  IF f.source = 'wallet_hold' THEN
    SELECT gems INTO amount FROM public.wallets WHERE user_id = r.user_id FOR UPDATE;
    IF NOT FOUND OR amount < 0 OR (SELECT gems_on_hold FROM public.wallets WHERE user_id = r.user_id) < f.amount THEN
      RAISE EXCEPTION 'withdrawal_hold_mismatch';
    END IF;
    v_avail := amount + f.amount;

    -- Prefer exact fixed gem tier match when user selects a fixed tier
    SELECT * INTO v_tier
    FROM public.agency_payout_tiers
    WHERE is_active = true
      AND min_gems = r.gems_requested
      AND COALESCE(payout_usd, 0) > 0
    LIMIT 1;

    IF FOUND AND r.gems_requested <= v_avail THEN
      v_withdrawable := v_avail;
      v_carried := GREATEST(0, v_avail - r.gems_requested);
      v_req_cents := round(v_tier.payout_usd * 100)::bigint;
      q := jsonb_build_object(
        'source', 'fixed_tier',
        'tier_id', v_tier.id,
        'fixed_gems', v_tier.min_gems,
        'available_gems', v_avail,
        'withdrawable_gems', r.gems_requested,
        'carried_gems', v_carried,
        'usd_cents', v_req_cents,
        'payout_usd', v_tier.payout_usd
      );
    ELSE
      q := famo_withdrawal_pricing.quote(v_avail);
      v_withdrawable := (q->>'withdrawable_gems')::bigint;
      v_carried := (q->>'carried_gems')::bigint;
      cents := (q->>'usd_cents')::bigint;
      IF v_withdrawable <= 0 OR r.gems_requested <= 0 OR r.gems_requested > v_withdrawable THEN
        RAISE EXCEPTION 'withdrawal_tier_amount_mismatch';
      END IF;
      v_req_cents := CASE
        WHEN r.gems_requested = v_withdrawable THEN cents
        ELSE floor((cents::numeric * r.gems_requested::numeric) / v_withdrawable::numeric)::bigint
      END;
    END IF;

  ELSIF f.source = 'cycle' THEN
    SELECT COALESCE(sum(lot.gems - lot.spent - lot.reserved), 0) INTO v_comm_avail
    FROM famo_withdrawal_pricing.commission_lots lot WHERE lot.owner_id = r.user_id;

    v_comm_withdrawable := (v_comm_avail / 20) * 20;
    v_comm_carried := v_comm_avail - v_comm_withdrawable;
    v_comm_cents := (v_comm_withdrawable / 20)::bigint;

    SELECT COALESCE(sum(available_gems), 0), COALESCE(sum(withdrawable_gems), 0), COALESCE(sum(carried_gems), 0), COALESCE(sum(usd_cents), 0)
    INTO v_mem_avail, v_mem_withdrawable, v_mem_carried, v_mem_cents
    FROM public.family_group_withdrawal_items
    WHERE request_id = p_request AND state = 'reserved';

    v_avail := v_comm_avail + v_mem_avail;
    v_withdrawable := v_comm_withdrawable + v_mem_withdrawable;
    v_carried := v_comm_carried + v_mem_carried;
    cents := v_comm_cents + v_mem_cents;

    IF v_withdrawable <= 0 OR r.gems_requested <= 0 OR r.gems_requested > v_withdrawable THEN
      RAISE EXCEPTION 'withdrawal_tier_amount_mismatch';
    END IF;

    v_req_cents := CASE
      WHEN r.gems_requested = v_withdrawable THEN cents
      ELSE floor((cents::numeric * r.gems_requested::numeric) / v_withdrawable::numeric)::bigint
    END;

    q := jsonb_build_object(
      'source', 'family_group',
      'available_gems', v_avail,
      'withdrawable_gems', v_withdrawable,
      'carried_gems', v_carried,
      'usd_cents', cents,
      'payout_usd', round(cents::numeric / 100.0, 2),
      'leader_commission_gems', v_comm_withdrawable,
      'leader_commission_cents', v_comm_cents,
      'delegated_members_gems', v_mem_withdrawable,
      'delegated_members_cents', v_mem_cents
    );
  ELSE
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  IF v_req_cents < v_min_cents THEN
    RAISE EXCEPTION 'below_minimum_payout';
  END IF;

  IF EXISTS (SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id = p_request)
     AND (SELECT sum(gems_amount) FROM public.gem_withdrawal_splits WHERE request_id = p_request) <> r.gems_requested THEN
    RAISE EXCEPTION 'withdrawal_split_total_mismatch';
  END IF;

  INSERT INTO famo_withdrawal_pricing.request_quotes
    (request_id, user_id, source, cycle_id, available_gems, reserved_gems, carried_gems, usd_cents, tier_snapshot)
  VALUES
    (r.id, r.user_id, f.source, r.cycle_id, v_avail, r.gems_requested, GREATEST(0, v_avail - r.gems_requested), v_req_cents, q);

  IF f.source = 'cycle' THEN
    PERFORM famo_withdrawal_pricing.allocate_sources(p_request);
  END IF;

  FOR s IN SELECT * FROM public.gem_withdrawal_splits WHERE request_id = p_request ORDER BY id LOOP
    IF s.gems_amount IS NULL OR s.gems_amount <= 0 THEN RAISE EXCEPTION 'invalid_split_gems'; END IF;
    cumulative := cumulative + s.gems_amount;
    next_cents := floor(v_req_cents::numeric * cumulative / r.gems_requested)::bigint;
    INSERT INTO famo_withdrawal_pricing.split_quotes VALUES (s.id, r.id, s.gems_amount, next_cents - allocated);
    allocated := next_cents;
  END LOOP;

  UPDATE public.gem_withdrawal_requests SET payout_usd = v_req_cents::numeric / 100 WHERE id = r.id;
  RETURN q;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 8. Update create_gem_withdrawal_request:
--    - Enforces Admin-opened global cycle (or user override)
--    - Enforces max 1 request per user per cycle
--    - Supports exact fixed gem tiers (user keeps remaining gems)
--    - Uses per-method min_usd / max_usd (no hardcoded $100 floor)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_gem_withdrawal_request(
  p_splits jsonb,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_fixed_tier public.agency_payout_tiers%rowtype;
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
  v_withdrawable bigint := 0;
  v_quote_cents bigint := 0;
  v_req_cents bigint := 0;
  v_global_min_usd numeric := 5;
  v_global_min_cents bigint := 500;
  v_method_min_usd numeric := 5;
  v_method_max_usd numeric := 25000;
  v_split_cents bigint := 0;
  v_is_cycle_request boolean := false;
  v_has_override boolean := false;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'splits_required');
  END IF;

  -- Check Admin-opened monthly cycle (days 1-7) OR per-user override
  SELECT EXISTS (
    SELECT 1 FROM public.agency_withdrawal_overrides o
    WHERE o.agency_user_id = v_user_id AND o.enabled = true AND now() BETWEEN o.starts_at AND o.ends_at
  ) INTO v_has_override;

  IF NOT public.is_withdrawal_window(now()) AND NOT v_has_override THEN
    RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
  END IF;

  SELECT COALESCE(
    NULLIF((config->'withdrawal_cycle'->>'cycle_month'), '')::date,
    date_trunc('month', now())::date
  )
  INTO v_cycle_month
  FROM public.phase6_platform_config
  LIMIT 1;
  v_cycle_month := COALESCE(v_cycle_month, date_trunc('month', now())::date);

  -- Enforce 1 withdrawal request per user per cycle
  IF EXISTS (
    SELECT 1 FROM public.gem_withdrawal_requests r
    WHERE r.user_id = v_user_id
      AND r.cycle_month = v_cycle_month
      AND COALESCE(r.status, '') NOT IN ('rejected', 'cancelled')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_submitted_this_cycle');
  END IF;

  SELECT COALESCE(min(pmc.min_usd), 5)
  INTO v_global_min_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;
  v_global_min_cents := GREATEST(100, round(v_global_min_usd * 100)::bigint);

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
    v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
    v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

    IF v_quote_cents < v_global_min_cents THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'below_minimum_payout',
        'min_usd', v_global_min_usd,
        'current_usd', round(v_quote_cents::numeric / 100.0, 2)
      );
    END IF;

    IF v_withdrawable <= 0 OR v_total_gems <= 0 OR v_total_gems > v_withdrawable THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_cycle_balance',
        'max_gems', v_withdrawable
      );
    END IF;

    v_req_cents := CASE
      WHEN v_total_gems = v_withdrawable THEN v_quote_cents
      ELSE floor((v_quote_cents::numeric * v_total_gems::numeric) / v_withdrawable::numeric)::bigint
    END;
  ELSE
    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;

    -- Prefer exact fixed gem tier match (so user selects desired tier & keeps remaining gems)
    SELECT * INTO v_fixed_tier
    FROM public.agency_payout_tiers
    WHERE is_active = true
      AND min_gems = v_total_gems
      AND COALESCE(payout_usd, 0) > 0
    LIMIT 1;

    IF FOUND THEN
      IF COALESCE(v_wallet.gems, 0) < v_total_gems THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
      END IF;
      v_withdrawable := v_total_gems;
      v_req_cents := round(v_fixed_tier.payout_usd * 100)::bigint;
    ELSE
      v_quote := famo_withdrawal_pricing.quote(GREATEST(0, COALESCE(v_wallet.gems, 0)));
      v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
      v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

      IF v_quote_cents < v_global_min_cents THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'below_minimum_payout',
          'min_usd', v_global_min_usd,
          'current_usd', round(v_quote_cents::numeric / 100.0, 2)
        );
      END IF;

      IF v_withdrawable <= 0 OR v_total_gems <= 0 OR v_total_gems > v_withdrawable OR v_wallet.gems < v_total_gems THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
      END IF;

      v_req_cents := CASE
        WHEN v_total_gems = v_withdrawable THEN v_quote_cents
        ELSE floor((v_quote_cents::numeric * v_total_gems::numeric) / v_withdrawable::numeric)::bigint
      END;
    END IF;
  END IF;

  -- Validate every split against its chosen payout method's min_usd & max_usd BEFORE deducting gems
  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_gems := (v_split->>'gems')::int;
    v_split_method := lower(coalesce(v_split->>'payout_method', ''));
    SELECT COALESCE(pmc.min_usd, 5), COALESCE(pmc.max_usd, 25000)
    INTO v_method_min_usd, v_method_max_usd
    FROM public.payout_methods_config pmc
    WHERE pmc.method_code = v_split_method;

    v_split_cents := CASE
      WHEN v_split_gems = v_total_gems THEN v_req_cents
      ELSE floor((v_req_cents::numeric * v_split_gems::numeric) / GREATEST(1, v_total_gems)::numeric)::bigint
    END;

    IF v_split_cents < round(v_method_min_usd * 100)::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'split_below_method_minimum',
        'method', v_split_method,
        'min_usd', v_method_min_usd,
        'current_usd', round(v_split_cents::numeric / 100.0, 2)
      );
    END IF;

    IF v_split_cents > round(v_method_max_usd * 100)::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'split_above_method_maximum',
        'method', v_split_method,
        'max_usd', v_method_max_usd,
        'current_usd', round(v_split_cents::numeric / 100.0, 2)
      );
    END IF;
  END LOOP;

  IF NOT v_is_cycle_request THEN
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
      'Cycle withdrawal #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'cycle_id', v_cycle_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2))
    );
    RETURN jsonb_build_object(
      'success', true,
      'request_id', v_request_id,
      'payout_usd', round(v_req_cents::numeric / 100.0, 2),
      'cycle_withdrawable_remaining', GREATEST(0, v_withdrawable - v_total_gems)
    );
  ELSE
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request', 0, -v_total_gems,
      'Withdrawal request #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2))
    );
    RETURN jsonb_build_object('success', true, 'request_id', v_request_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2));
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

-- -----------------------------------------------------------------------------
-- 9. Update submit_partner_offer_application: require BOTH id_front & id_selfie
-- -----------------------------------------------------------------------------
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
    UPDATE public.partner_onboarding_offers
    SET status = 'expired', updated_at = now()
    WHERE id = v_offer.id;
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
    EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_document_paths) d
      WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_front'
    ),
    EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_document_paths) d
      WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_selfie'
    )
  INTO v_has_front, v_has_selfie;

  IF NOT v_has_front OR NOT v_has_selfie THEN
    RETURN jsonb_build_object('success', false, 'error', 'id_front_and_selfie_required');
  END IF;

  SELECT id, profile_id, name INTO v_profile
  FROM public.profiles
  WHERE id = v_actor
  LIMIT 1;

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
      'partner_offer_submitted',
      'partner_offer',
      format(
        'New partner application submitted: %s (%s) — %s',
        v_entity_name, v_offer.partner_type, v_full_name
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
END;
$function$;

COMMIT;

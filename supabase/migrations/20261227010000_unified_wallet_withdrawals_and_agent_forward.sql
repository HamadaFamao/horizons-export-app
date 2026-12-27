-- Migration: Unified wallet withdrawals (family leaders + regular users),
-- fix admin approve/forward authorization & agent notifications, and accurate split USD.
-- Date: 2026-12-27

-- 1) Unified public.withdrawal_pricing_preview():
--    Always settle any pending leader commission lots into wallets.gems first,
--    then quote directly from unified public.wallets.gems (fixed tiers visible to everyone).
CREATE OR REPLACE FUNCTION public.withdrawal_pricing_preview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  actor uuid := auth.uid();
  sid uuid;
  claims jsonb;
  gems bigint := 0;
  result jsonb;
  v_min_payout_usd numeric := 5;
  v_min_cents bigint := 500;
BEGIN
  claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  sid := (claims->>'session_id')::uuid;
  IF actor IS NULL OR sid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
    WHERE s.id = sid AND s.user_id = actor
      AND (s.not_after IS NULL OR s.not_after > clock_timestamp())
      AND (u.banned_until IS NULL OR u.banned_until <= clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.assert_withdrawal_actor(actor);

  -- Settle any pending family leader commission into unified wallets.gems (non-blocking)
  BEGIN
    PERFORM public.sync_my_leader_commission_to_wallet();
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  PERFORM public.ensure_wallet(actor);
  SELECT COALESCE(w.gems, 0)::bigint INTO gems
  FROM public.wallets w
  WHERE w.user_id = actor;

  result := famo_withdrawal_pricing.quote(GREATEST(0, COALESCE(gems, 0)));

  SELECT COALESCE(min(pmc.min_usd), 5)
  INTO v_min_payout_usd
  FROM public.payout_methods_config pmc
  WHERE pmc.is_enabled = true AND pmc.is_visible = true;

  v_min_cents := GREATEST(100, round(v_min_payout_usd * 100)::bigint);

  RETURN result || jsonb_build_object(
    'status', 'ready',
    'actor_id', actor,
    'cycle_id', NULL,
    'source', 'wallet',
    'min_payout_usd', v_min_payout_usd,
    'meets_minimum', (COALESCE((result->>'usd_cents')::bigint, 0) >= v_min_cents)
  );
END;
$function$;

-- 2) Unified public.create_gem_withdrawal_request():
--    Always settle any pending leader commission into wallets.gems first,
--    then run the unified wallet_hold withdrawal flow with fixed tier support.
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
  v_quote jsonb;
  v_withdrawable bigint := 0;
  v_quote_cents bigint := 0;
  v_req_cents bigint := 0;
  v_global_min_usd numeric := 5;
  v_global_min_cents bigint := 500;
  v_method_min_usd numeric := 5;
  v_method_max_usd numeric := 25000;
  v_split_cents bigint := 0;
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

  -- Settle any pending family leader commission into unified wallets.gems (non-blocking)
  BEGIN
    PERFORM public.sync_my_leader_commission_to_wallet();
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  -- Always use unified wallet_hold path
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

  UPDATE public.wallets
  SET gems = gems - v_total_gems,
      gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
      updated_at = now()
  WHERE user_id = v_user_id;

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
    v_compact_summary, now(), v_cycle_month, NULL
  )
  RETURNING id INTO v_request_id;

  PERFORM famo_private.record_withdrawal_funding(v_request_id, 'wallet_hold');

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

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_user_id, 'withdrawal_request', 0, -v_total_gems,
    'Withdrawal request #' || v_request_id,
    jsonb_build_object('request_id', v_request_id, 'payout_usd', round(v_req_cents::numeric / 100.0, 2))
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_request_id,
    'payout_usd', round(v_req_cents::numeric / 100.0, 2),
    'gems_remaining', GREATEST(0, COALESCE(v_wallet.gems, 0) - v_total_gems)
  );

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

-- 3) Fix public.admin_approve_cycle_withdrawal():
--    Allow both admins AND staff with 'can_manage_withdrawals',
--    forward splits to approved, and notify assigned Recharge Agents + requester.
CREATE OR REPLACE FUNCTION public.admin_approve_cycle_withdrawal(p_request_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_req record;
  v_final_usd numeric;
  v_agents_notified integer := 0;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_admin_id IS NULL OR NOT (
    COALESCE(public.is_admin(v_admin_id), false)
    OR public.has_staff_permission(v_admin_id, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.lock_withdrawal_request(p_request_id);

  SELECT * INTO v_req
  FROM public.gem_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_req.status);
  END IF;

  v_final_usd := COALESCE(v_req.payout_usd, famo_withdrawal_pricing.request_usd(p_request_id));

  UPDATE public.gem_withdrawal_requests
  SET status = 'approved',
      payout_usd = v_final_usd,
      processed_at = now(),
      processed_by = v_admin_id
  WHERE id = p_request_id;

  UPDATE public.gem_withdrawal_splits
  SET status = 'approved'
  WHERE request_id = p_request_id
    AND status = 'pending';

  -- Notify every assigned Recharge Agent immediately
  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  SELECT DISTINCT
    ra.user_id,
    v_admin_id,
    'system_notice',
    'withdrawal_assigned_agent',
    'Withdrawal request #' || p_request_id::text || ' (' || COALESCE(v_req.gems_requested, 0)::text || ' Gems / $' || COALESCE(round(v_final_usd, 2), 0)::text || ') has been approved and forwarded to you for payout.',
    false
  FROM public.gem_withdrawal_splits s
  JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
  WHERE s.request_id = p_request_id
    AND s.payout_method = 'recharge_agent'
    AND s.recharge_agent_id IS NOT NULL
    AND ra.user_id IS NOT NULL;

  GET DIAGNOSTICS v_agents_notified = ROW_COUNT;

  -- Notify requester that the request was approved
  IF v_req.user_id IS NOT NULL THEN
    INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_req.user_id,
      v_admin_id,
      'system_notice',
      'withdrawal_approved',
      'Your withdrawal request #' || p_request_id::text || ' ($' || COALESCE(round(v_final_usd, 2), 0)::text || ') has been approved.',
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'status', 'approved',
    'payout_usd', v_final_usd,
    'agents_notified', v_agents_notified
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_approve_cycle_withdrawal(bigint) TO authenticated;

-- 4) Fix public.get_recharge_agent_assigned_splits() to return true proportional USD from r.payout_usd
CREATE OR REPLACE FUNCTION public.get_recharge_agent_assigned_splits()
RETURNS TABLE(
  split_id bigint,
  request_id bigint,
  gems_amount integer,
  payout_usd numeric,
  status text,
  proof_url text,
  proof_note text,
  agency_name text,
  agent_name text,
  agent_profile_id bigint,
  created_at timestamp with time zone
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_agent_id bigint;
BEGIN
  SELECT id INTO v_agent_id
  FROM public.recharge_agents
  WHERE user_id = auth.uid() AND is_active = true
  LIMIT 1;

  IF v_agent_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    s.id AS split_id,
    s.request_id,
    s.gems_amount,
    CASE
      WHEN COALESCE(r.gems_requested, 0) > 0 AND r.payout_usd IS NOT NULL
        THEN ROUND((r.payout_usd * s.gems_amount::numeric) / r.gems_requested::numeric, 2)
      ELSE ROUND((s.gems_amount * 0.0005)::numeric, 2)
    END AS payout_usd,
    s.status,
    s.proof_url,
    s.proof_note,
    a.name AS agency_name,
    p.name AS agent_name,
    p.profile_id AS agent_profile_id,
    s.created_at
  FROM public.gem_withdrawal_splits s
  JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
  LEFT JOIN public.agencies a ON a.owner_user_id = r.user_id
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE s.recharge_agent_id = v_agent_id
    AND s.status IN ('approved', 'proof_submitted', 'paid')
  ORDER BY
    CASE s.status
      WHEN 'approved' THEN 1
      WHEN 'proof_submitted' THEN 2
      WHEN 'paid' THEN 3
    END,
    s.created_at DESC;
END;
$function$;

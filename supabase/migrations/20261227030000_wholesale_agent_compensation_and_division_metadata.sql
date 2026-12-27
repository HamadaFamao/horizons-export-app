-- Migration: Official Recharge Agent Wholesale Compensation (1,000 Coins = $1 USD + bulk tiers),
-- Regional Division metadata in withdrawal RPCs, staff permission alignment,
-- and filter metadata RPC.
-- Date: 2026-12-27

-- 1) Single source-of-truth wholesale compensation helper
CREATE OR REPLACE FUNCTION public.compute_recharge_agent_wholesale_compensation(
  p_total_usd numeric
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_usd numeric := GREATEST(0, COALESCE(p_total_usd, 0));
  v_coins_per_usd numeric := 1000;
  v_bonus_pct numeric := 5;
  v_base_coins bigint := 0;
  v_total_coins bigint := 0;
  v_bonus_coins bigint := 0;
BEGIN
  -- Read official wholesale base rate from phase6_platform_config (default 1000 Coins = $1 USD)
  SELECT GREATEST(
    1,
    COALESCE(NULLIF((c.config->>'coins_per_usd')::numeric, 0), 1000)
  )
  INTO v_coins_per_usd
  FROM public.phase6_platform_config c
  ORDER BY c.id ASC
  LIMIT 1;

  v_coins_per_usd := COALESCE(v_coins_per_usd, 1000);

  IF v_usd <= 0 THEN
    RETURN jsonb_build_object(
      'total_usd', 0,
      'coins_per_usd', v_coins_per_usd,
      'base_coins', 0,
      'bonus_pct', 5,
      'bonus_coins', 0,
      'total_coins', 0
    );
  END IF;

  -- Determine official Recharge Agent bulk bonus percentage
  IF v_usd < 1000 THEN
    v_bonus_pct := 5;
  ELSE
    SELECT t.bonus_percentage
    INTO v_bonus_pct
    FROM public.recharge_agent_discount_tiers t
    WHERE t.is_active = true
      AND v_usd >= t.min_purchase_usd
      AND (t.max_purchase_usd IS NULL OR v_usd <= t.max_purchase_usd)
    ORDER BY t.min_purchase_usd DESC
    LIMIT 1;
    v_bonus_pct := COALESCE(v_bonus_pct, 5);
  END IF;

  v_base_coins := CEIL(v_usd * v_coins_per_usd)::bigint;
  v_total_coins := CEIL(v_usd * v_coins_per_usd * (1 + v_bonus_pct / 100.0))::bigint;
  v_bonus_coins := GREATEST(0, v_total_coins - v_base_coins);

  RETURN jsonb_build_object(
    'total_usd', round(v_usd, 2),
    'coins_per_usd', v_coins_per_usd,
    'base_coins', v_base_coins,
    'bonus_pct', v_bonus_pct,
    'bonus_coins', v_bonus_coins,
    'total_coins', v_total_coins
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.compute_recharge_agent_wholesale_compensation(numeric) TO authenticated;

-- 2) Update admin_dispatch_agent_withdrawal_manifest to use official wholesale compensation
CREATE OR REPLACE FUNCTION public.admin_dispatch_agent_withdrawal_manifest(
  p_recharge_agent_id bigint,
  p_request_ids bigint[],
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agent record;
  v_req record;
  v_split record;
  v_req_id bigint;
  v_final_usd numeric;
  v_split_usd numeric;
  v_total_gems bigint := 0;
  v_total_usd numeric := 0;
  v_comp jsonb;
  v_coins_per_usd numeric := 1000;
  v_bonus_pct numeric := 5;
  v_base_coins bigint := 0;
  v_total_comp_coins bigint := 0;
  v_bonus_coins bigint := 0;
  v_items jsonb := '[]'::jsonb;
  v_approved_req_ids bigint[] := '{}'::bigint[];
  v_approved_split_ids bigint[] := '{}'::bigint[];
  v_count integer := 0;
  v_manifest_id bigint;
  v_lines text := '';
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_msg_body text;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_recharge_agent_id IS NULL OR p_request_ids IS NULL OR COALESCE(array_length(p_request_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  SELECT ra.id, ra.user_id, ra.name
  INTO v_agent
  FROM public.recharge_agents ra
  WHERE ra.id = p_recharge_agent_id AND ra.is_active = true
  LIMIT 1;

  IF v_agent.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  FOR v_req_id IN
    SELECT DISTINCT unnest(p_request_ids) ORDER BY 1
  LOOP
    PERFORM famo_private.lock_withdrawal_request(v_req_id);

    SELECT r.*, COALESCE(NULLIF(btrim(p.name), ''), 'User') AS user_name, p.profile_id AS user_profile_id
    INTO v_req
    FROM public.gem_withdrawal_requests r
    LEFT JOIN public.profiles p ON p.id = r.user_id
    WHERE r.id = v_req_id
    FOR UPDATE OF r;

    IF NOT FOUND OR v_req.status <> 'pending' THEN
      CONTINUE;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.gem_withdrawal_splits s
      WHERE s.request_id = v_req_id
        AND s.payout_method = 'recharge_agent'
        AND s.recharge_agent_id = p_recharge_agent_id
        AND s.status = 'pending'
    ) THEN
      CONTINUE;
    END IF;

    v_final_usd := COALESCE(v_req.payout_usd, famo_withdrawal_pricing.request_usd(v_req_id));

    UPDATE public.gem_withdrawal_requests
    SET status = 'approved',
        payout_usd = v_final_usd,
        processed_at = now(),
        processed_by = v_actor
    WHERE id = v_req_id;

    UPDATE public.gem_withdrawal_splits
    SET status = 'approved'
    WHERE request_id = v_req_id
      AND status = 'pending';

    v_approved_req_ids := array_append(v_approved_req_ids, v_req_id);

    FOR v_split IN
      SELECT s.*
      FROM public.gem_withdrawal_splits s
      WHERE s.request_id = v_req_id
        AND s.payout_method = 'recharge_agent'
        AND s.recharge_agent_id = p_recharge_agent_id
        AND s.status = 'approved'
    LOOP
      v_split_usd := CASE
        WHEN COALESCE(v_req.gems_requested, 0) > 0 AND v_final_usd IS NOT NULL
          THEN ROUND((v_final_usd * v_split.gems_amount::numeric) / v_req.gems_requested::numeric, 2)
        ELSE ROUND((v_split.gems_amount * 0.0005)::numeric, 2)
      END;

      v_total_gems := v_total_gems + COALESCE(v_split.gems_amount, 0);
      v_total_usd := v_total_usd + COALESCE(v_split_usd, 0);
      v_approved_split_ids := array_append(v_approved_split_ids, v_split.id);
      v_count := v_count + 1;

      v_items := v_items || jsonb_build_array(
        jsonb_build_object(
          'request_id', v_req_id,
          'split_id', v_split.id,
          'user_id', v_req.user_id,
          'user_name', v_req.user_name,
          'user_profile_id', v_req.user_profile_id,
          'gems_amount', v_split.gems_amount,
          'payout_usd', v_split_usd
        )
      );

      v_lines := v_lines || format(
        E'• Request #%s — %s (#%s): %s Gems ($%s)\n',
        v_req_id,
        v_req.user_name,
        COALESCE(v_req.user_profile_id::text, '—'),
        to_char(COALESCE(v_split.gems_amount, 0), 'FM999,999,999,999'),
        to_char(COALESCE(v_split_usd, 0), 'FM999,999,990.00')
      );
    END LOOP;

    PERFORM public._deliver_withdrawal_system_message(
      v_actor,
      v_req.user_id,
      'Withdrawal Request Approved #' || v_req_id::text,
      format(
        E'Your withdrawal request #%s (%s Gems / $%s) has been approved and forwarded to Recharge Agent %s.\nhttps://getfamo.com/wallet',
        v_req_id,
        to_char(COALESCE(v_req.gems_requested, 0), 'FM999,999,999,999'),
        to_char(COALESCE(v_final_usd, 0), 'FM999,999,990.00'),
        COALESCE(v_agent.name, 'Agent')
      ),
      'withdrawal_approved',
      'withdrawal_approved'
    );
  END LOOP;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_pending_requests_for_agent');
  END IF;

  -- Official Recharge Agent wholesale Coin compensation (1,000 Coins = $1 USD + bulk bonus)
  v_comp := public.compute_recharge_agent_wholesale_compensation(round(v_total_usd, 2));
  v_coins_per_usd := COALESCE((v_comp->>'coins_per_usd')::numeric, 1000);
  v_bonus_pct := COALESCE((v_comp->>'bonus_pct')::numeric, 5);
  v_base_coins := COALESCE((v_comp->>'base_coins')::bigint, 0);
  v_bonus_coins := COALESCE((v_comp->>'bonus_coins')::bigint, 0);
  v_total_comp_coins := COALESCE((v_comp->>'total_coins')::bigint, 0);

  INSERT INTO public.recharge_agent_dispatch_manifests (
    recharge_agent_id, recharge_agent_user_id, request_ids, split_ids, items,
    requests_count, total_gems, total_usd, bonus_pct,
    base_coins, bonus_coins, total_compensation_coins, note, created_by
  )
  VALUES (
    v_agent.id, v_agent.user_id, v_approved_req_ids, v_approved_split_ids, v_items,
    v_count, v_total_gems, round(v_total_usd, 2), v_bonus_pct,
    v_base_coins, v_bonus_coins, v_total_comp_coins, v_clean_note, v_actor
  )
  RETURNING id INTO v_manifest_id;

  v_msg_body := format(
    E'Consolidated Payout Manifest #%s (%s request(s))\n\n%s\nTotal Payout Required: $%s (%s Gems)\nWholesale Rate: %s Coins = $1 USD\nYour Coin Compensation: %s Base + %s Bonus (+%s%%) = %s Coins\n%s\nOpen Withdrawals to submit payment proof:\nhttps://getfamo.com/recharge-agent/withdrawals',
    v_manifest_id,
    v_count,
    v_lines,
    to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
    to_char(v_total_gems, 'FM999,999,999,999'),
    to_char(v_coins_per_usd, 'FM999,999,999'),
    to_char(v_base_coins, 'FM999,999,999,999'),
    to_char(v_bonus_coins, 'FM999,999,999,999'),
    v_bonus_pct,
    to_char(v_total_comp_coins, 'FM999,999,999,999'),
    CASE WHEN v_clean_note IS NOT NULL THEN 'Admin Note: ' || v_clean_note ELSE '' END
  );

  PERFORM public._deliver_withdrawal_system_message(
    v_actor,
    v_agent.user_id,
    'Payout Manifest #' || v_manifest_id::text || ' — $' || to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
    v_msg_body,
    'withdrawal_assigned_agent',
    'withdrawal_manifest'
  );

  RETURN jsonb_build_object(
    'success', true,
    'manifest_id', v_manifest_id,
    'requests_count', v_count,
    'total_gems', v_total_gems,
    'total_usd', round(v_total_usd, 2),
    'coins_per_usd', v_coins_per_usd,
    'bonus_pct', v_bonus_pct,
    'base_coins', v_base_coins,
    'bonus_coins', v_bonus_coins,
    'total_compensation_coins', v_total_comp_coins,
    'items', v_items
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_dispatch_agent_withdrawal_manifest(bigint, bigint[], text) TO authenticated;

-- 3) Update admin_approve_cycle_withdrawal to use official wholesale compensation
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
  v_agent record;
  v_agents_notified integer := 0;
  v_comp jsonb;
  v_coins_per_usd numeric := 1000;
  v_bonus_pct numeric := 5;
  v_base_coins bigint := 0;
  v_bonus_coins bigint := 0;
  v_comp_coins bigint := 0;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_admin_id IS NULL OR NOT (
    COALESCE(public.is_admin(v_admin_id), false)
    OR public.has_staff_permission(v_admin_id, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.lock_withdrawal_request(p_request_id);

  SELECT r.*, COALESCE(NULLIF(btrim(p.name), ''), 'User') AS user_name, p.profile_id AS user_profile_id
  INTO v_req
  FROM public.gem_withdrawal_requests r
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.id = p_request_id
  FOR UPDATE OF r;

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

  FOR v_agent IN
    SELECT DISTINCT ra.id AS agent_id, ra.user_id, ra.name, s.gems_amount
    FROM public.gem_withdrawal_splits s
    JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
    WHERE s.request_id = p_request_id
      AND s.payout_method = 'recharge_agent'
      AND s.recharge_agent_id IS NOT NULL
      AND ra.user_id IS NOT NULL
  LOOP
    v_comp := public.compute_recharge_agent_wholesale_compensation(COALESCE(v_final_usd, 0));
    v_coins_per_usd := COALESCE((v_comp->>'coins_per_usd')::numeric, 1000);
    v_bonus_pct := COALESCE((v_comp->>'bonus_pct')::numeric, 5);
    v_base_coins := COALESCE((v_comp->>'base_coins')::bigint, 0);
    v_bonus_coins := COALESCE((v_comp->>'bonus_coins')::bigint, 0);
    v_comp_coins := COALESCE((v_comp->>'total_coins')::bigint, 0);

    PERFORM public._deliver_withdrawal_system_message(
      v_admin_id,
      v_agent.user_id,
      'Withdrawal Assigned #' || p_request_id::text || ' — $' || to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00'),
      format(
        E'Withdrawal Request #%s — %s (#%s)\nAmount: %s Gems ($%s)\nWholesale Rate: %s Coins = $1 USD\nEstimated Coin Compensation: %s Base + %s Bonus (+%s%%) = %s Coins\n\nOpen Withdrawals to submit payment proof:\nhttps://getfamo.com/recharge-agent/withdrawals',
        p_request_id,
        v_req.user_name,
        COALESCE(v_req.user_profile_id::text, '—'),
        to_char(COALESCE(v_agent.gems_amount, 0), 'FM999,999,999,999'),
        to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00'),
        to_char(v_coins_per_usd, 'FM999,999,999'),
        to_char(v_base_coins, 'FM999,999,999,999'),
        to_char(v_bonus_coins, 'FM999,999,999,999'),
        v_bonus_pct,
        to_char(v_comp_coins, 'FM999,999,999,999')
      ),
      'withdrawal_assigned_agent',
      'withdrawal_assigned_agent'
    );
    v_agents_notified := v_agents_notified + 1;
  END LOOP;

  IF v_req.user_id IS NOT NULL THEN
    PERFORM public._deliver_withdrawal_system_message(
      v_admin_id,
      v_req.user_id,
      'Withdrawal Request Approved #' || p_request_id::text,
      format(
        E'Your withdrawal request #%s ($%s) has been approved.\nhttps://getfamo.com/wallet',
        p_request_id,
        to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00')
      ),
      'withdrawal_approved',
      'withdrawal_approved'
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

-- 4) Update admin_finalize_recharge_agent_batch to use official wholesale compensation
CREATE OR REPLACE FUNCTION public.admin_finalize_recharge_agent_batch(
  p_recharge_agent_id bigint,
  p_split_ids bigint[],
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_agent record;
  v_split record;
  v_req_id bigint;
  v_total_gems int := 0;
  v_total_usd numeric := 0;
  v_comp jsonb;
  v_coins_per_usd numeric := 1000;
  v_bonus_pct numeric := 5;
  v_base_coins bigint := 0;
  v_bonus_coins bigint := 0;
  v_payout_coins bigint := 0;
  v_batch_id bigint;
  v_count int := 0;
  v_affected_requests bigint[] := '{}';
  v_pending_count int;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_admin_id IS NULL OR NOT (
    COALESCE(public.is_admin(v_admin_id), false)
    OR public.has_staff_permission(v_admin_id, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id IN (
    SELECT r.user_id FROM public.gem_withdrawal_requests r
    JOIN public.gem_withdrawal_splits s ON s.request_id = r.id
    WHERE s.id = ANY(p_split_ids)
  ) ORDER BY id FOR UPDATE;

  FOR v_req_id IN
    SELECT DISTINCT request_id FROM public.gem_withdrawal_splits WHERE id = ANY(p_split_ids) ORDER BY request_id
  LOOP
    PERFORM famo_private.lock_withdrawal_request(v_req_id);
  END LOOP;

  IF p_split_ids IS NULL OR array_length(p_split_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_splits_selected');
  END IF;

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = p_recharge_agent_id AND is_active;
  IF v_agent IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  FOR v_split IN
    SELECT * FROM public.gem_withdrawal_splits WHERE id = ANY(p_split_ids) FOR UPDATE
  LOOP
    IF v_split.recharge_agent_id IS DISTINCT FROM p_recharge_agent_id THEN CONTINUE; END IF;
    IF v_split.status <> 'proof_submitted' THEN CONTINUE; END IF;
    v_total_gems := v_total_gems + v_split.gems_amount;
    v_total_usd := v_total_usd + famo_withdrawal_pricing.split_usd(v_split.id);
    v_count := v_count + 1;
    IF NOT (v_split.request_id = ANY(v_affected_requests)) THEN
      v_affected_requests := array_append(v_affected_requests, v_split.request_id);
    END IF;
  END LOOP;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_valid_splits');
  END IF;

  -- Official Recharge Agent wholesale Coin compensation (1,000 Coins = $1 USD + bulk bonus)
  v_comp := public.compute_recharge_agent_wholesale_compensation(round(v_total_usd, 2));
  v_coins_per_usd := COALESCE((v_comp->>'coins_per_usd')::numeric, 1000);
  v_bonus_pct := COALESCE((v_comp->>'bonus_pct')::numeric, 5);
  v_base_coins := COALESCE((v_comp->>'base_coins')::bigint, 0);
  v_bonus_coins := COALESCE((v_comp->>'bonus_coins')::bigint, 0);
  v_payout_coins := COALESCE((v_comp->>'total_coins')::bigint, 0);

  INSERT INTO public.recharge_agent_payout_batches (
    recharge_agent_id, recharge_agent_user_id, total_gems, total_usd,
    bonus_percentage, payout_coins, requests_count, status, note, created_by
  )
  VALUES (
    p_recharge_agent_id, v_agent.user_id, v_total_gems, round(v_total_usd, 2),
    v_bonus_pct, v_payout_coins, v_count, 'finalized', p_note, v_admin_id
  )
  RETURNING id INTO v_batch_id;

  UPDATE public.gem_withdrawal_splits
  SET status = 'paid', payout_batch_id = v_batch_id, paid_at = now()
  WHERE id = ANY(p_split_ids) AND recharge_agent_id = p_recharge_agent_id
    AND status = 'proof_submitted';

  PERFORM public.ensure_wallet(v_agent.user_id);

  INSERT INTO public.recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)
  SELECT v_agent.user_id, p.profile_id, v_payout_coins,
    'Batch #' || v_batch_id || ' wholesale compensation (' || v_total_gems || ' gems, $' || to_char(round(v_total_usd, 2), 'FM999,999,990.00') || ', ' || v_base_coins || ' base + ' || v_bonus_coins || ' bonus ' || v_bonus_pct || '%)'
  FROM public.profiles p WHERE p.id = v_agent.user_id;

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_agent.user_id, 'recharge_agent_payout', v_payout_coins,
    'Batch #' || v_batch_id || ' payout (' || v_total_gems || ' gems, ' || v_bonus_pct || '% bonus)',
    jsonb_build_object(
      'batch_id', v_batch_id,
      'total_usd', round(v_total_usd, 2),
      'coins_per_usd', v_coins_per_usd,
      'base_coins', v_base_coins,
      'bonus_pct', v_bonus_pct,
      'bonus_coins', v_bonus_coins
    )
  );

  FOREACH v_req_id IN ARRAY v_affected_requests
  LOOP
    SELECT count(*) INTO v_pending_count
    FROM public.gem_withdrawal_splits WHERE request_id = v_req_id AND status <> 'paid';
    IF v_pending_count = 0 THEN
      UPDATE public.gem_withdrawal_requests SET agent_paid_status = 'confirmed' WHERE id = v_req_id;
      PERFORM public.finalize_paid_withdrawal_request(v_req_id);
    END IF;
  END LOOP;

  PERFORM public._deliver_withdrawal_system_message(
    v_admin_id,
    v_agent.user_id,
    'Batch Finalized #' || v_batch_id::text || ' — +' || to_char(v_payout_coins, 'FM999,999,999,999') || ' Coins',
    format(
      E'Your payout batch #%s (%s split(s), $%s) has been finalized.\nWholesale Rate: %s Coins = $1 USD\nCredited to your Recharge Agent balance: %s Base + %s Bonus (+%s%%) = %s Coins.\nhttps://getfamo.com/recharge-agent',
      v_batch_id,
      v_count,
      to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
      to_char(v_coins_per_usd, 'FM999,999,999'),
      to_char(v_base_coins, 'FM999,999,999,999'),
      to_char(v_bonus_coins, 'FM999,999,999,999'),
      v_bonus_pct,
      to_char(v_payout_coins, 'FM999,999,999,999')
    ),
    'withdrawal_assigned_agent',
    'withdrawal_batch_finalized'
  );

  RETURN jsonb_build_object(
    'success', true,
    'batch_id', v_batch_id,
    'splits_paid', v_count,
    'total_gems', v_total_gems,
    'total_usd', round(v_total_usd, 2),
    'coins_per_usd', v_coins_per_usd,
    'bonus_pct', v_bonus_pct,
    'base_coins', v_base_coins,
    'bonus_coins', v_bonus_coins,
    'payout_coins', v_payout_coins
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_finalize_recharge_agent_batch(bigint, bigint[], text) TO authenticated;

-- 5) Recalculate unpaid existing manifests to reflect the official wholesale rate immediately
UPDATE public.recharge_agent_dispatch_manifests m
SET
  bonus_pct = COALESCE((c.comp->>'bonus_pct')::numeric, 5),
  base_coins = COALESCE((c.comp->>'base_coins')::bigint, 0),
  bonus_coins = COALESCE((c.comp->>'bonus_coins')::bigint, 0),
  total_compensation_coins = COALESCE((c.comp->>'total_coins')::bigint, 0)
FROM (
  SELECT id, public.compute_recharge_agent_wholesale_compensation(total_usd) AS comp
  FROM public.recharge_agent_dispatch_manifests m2
  WHERE EXISTS (
    SELECT 1
    FROM public.gem_withdrawal_splits s
    WHERE s.id = ANY(m2.split_ids)
      AND s.status <> 'paid'
  )
) c
WHERE m.id = c.id;

-- 6) Upgrade admin_list_gem_withdrawal_requests with Regional Division metadata & staff permission
DROP FUNCTION IF EXISTS public.admin_list_gem_withdrawal_requests(text, integer, integer);

CREATE OR REPLACE FUNCTION public.admin_list_gem_withdrawal_requests(
  p_status text DEFAULT NULL::text,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id bigint,
  user_id uuid,
  user_profile_id bigint,
  user_name text,
  user_avatar_url text,
  gems_requested integer,
  status text,
  payout_method text,
  recharge_agent_id bigint,
  recharge_agent_name text,
  recharge_agent_profile_id bigint,
  agent_paid_status text,
  payout_usd numeric,
  payout_coins integer,
  admin_note text,
  created_at timestamp with time zone,
  processed_at timestamp with time zone,
  processed_by uuid,
  recharge_agent_division_id uuid,
  recharge_agent_division_name text,
  recharge_agent_division_code text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
    OR public.is_staff_member()
  ) THEN
    RAISE EXCEPTION 'not_admin';
  END IF;

  RETURN QUERY
  SELECT
    g.id,
    g.user_id,
    p.profile_id AS user_profile_id,
    p.name AS user_name,
    p.avatar_url AS user_avatar_url,
    g.gems_requested,
    g.status,
    g.payout_method,
    g.recharge_agent_id,
    ra.name AS recharge_agent_name,
    COALESCE(rap.profile_id, ra.profile_id) AS recharge_agent_profile_id,
    g.agent_paid_status,
    g.payout_usd,
    g.payout_coins,
    g.admin_note,
    g.created_at,
    g.processed_at,
    g.processed_by,
    ra.division_id AS recharge_agent_division_id,
    rd.name AS recharge_agent_division_name,
    rd.region_code AS recharge_agent_division_code
  FROM public.gem_withdrawal_requests g
  LEFT JOIN public.profiles p ON p.id = g.user_id
  LEFT JOIN public.recharge_agents ra ON ra.id = g.recharge_agent_id
  LEFT JOIN public.profiles rap ON rap.id = ra.user_id
  LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  WHERE (p_status IS NULL OR p_status = 'all' OR g.status = p_status)
  ORDER BY g.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_gem_withdrawal_requests(text, integer, integer) TO authenticated;

-- 7) Upgrade admin_list_pending_agent_splits with Regional Division metadata & staff permission
DROP FUNCTION IF EXISTS public.admin_list_pending_agent_splits();

CREATE OR REPLACE FUNCTION public.admin_list_pending_agent_splits()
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
  agent_division_code text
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
    rd.region_code AS agent_division_code
  FROM public.gem_withdrawal_splits s
  JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
  LEFT JOIN public.profiles rap ON rap.id = ra.user_id
  LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
  LEFT JOIN public.agencies a ON a.owner_user_id = r.user_id
  LEFT JOIN public.profiles fap ON fap.id = r.user_id
  WHERE s.payout_method = 'recharge_agent'
    AND s.status = 'proof_submitted'
  ORDER BY s.recharge_agent_id, s.proof_submitted_at;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_pending_agent_splits() TO authenticated;

-- 8) Filter metadata & live wholesale pricing RPC for AdminWithdrawals
CREATE OR REPLACE FUNCTION public.admin_list_withdrawal_filter_metadata()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_coins_per_usd numeric := 1000;
  v_tiers jsonb := '[]'::jsonb;
  v_divisions jsonb := '[]'::jsonb;
  v_agents jsonb := '[]'::jsonb;
BEGIN
  IF NOT (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
    OR public.is_staff_member()
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT GREATEST(
    1,
    COALESCE(NULLIF((c.config->>'coins_per_usd')::numeric, 0), 1000)
  )
  INTO v_coins_per_usd
  FROM public.phase6_platform_config c
  ORDER BY c.id ASC
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'min_usd', t.min_purchase_usd,
      'max_usd', t.max_purchase_usd,
      'bonus_pct', t.bonus_percentage
    ) ORDER BY t.min_purchase_usd ASC
  ), '[]'::jsonb)
  INTO v_tiers
  FROM public.recharge_agent_discount_tiers t
  WHERE t.is_active = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', d.id,
      'name', d.name,
      'region_code', d.region_code,
      'is_active', d.is_active
    ) ORDER BY d.name ASC
  ), '[]'::jsonb)
  INTO v_divisions
  FROM public.regional_divisions d;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ra.id,
      'name', ra.name,
      'profile_id', COALESCE(p.profile_id, ra.profile_id),
      'division_id', ra.division_id,
      'division_name', rd.name,
      'division_code', rd.region_code
    ) ORDER BY ra.name ASC
  ), '[]'::jsonb)
  INTO v_agents
  FROM public.recharge_agents ra
  LEFT JOIN public.profiles p ON p.id = ra.user_id
  LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  WHERE ra.is_active = true;

  RETURN jsonb_build_object(
    'coins_per_usd', COALESCE(v_coins_per_usd, 1000),
    'bulk_tiers', v_tiers,
    'divisions', v_divisions,
    'recharge_agents', v_agents
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_withdrawal_filter_metadata() TO authenticated;

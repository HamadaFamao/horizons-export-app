-- ============================================================================
-- Phase 4.3: Support Custom Partial Gems / USD Withdrawals (>= $100 USD)
-- Allows users and family leaders to withdraw any amount >= $100 USD up to
-- their withdrawable gems balance, while freezing exact proportional USD cents.
-- ============================================================================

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
  v_withdrawable bigint := 0;
  v_quote_cents bigint := 0;
  v_req_cents bigint := 0;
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
    v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
    v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

    IF v_quote_cents < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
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

    IF v_req_cents < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', round(v_req_cents::numeric / 100.0, 2)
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
    v_withdrawable := COALESCE((v_quote->>'withdrawable_gems')::bigint, 0);
    v_quote_cents := COALESCE((v_quote->>'usd_cents')::bigint, 0);

    IF v_quote_cents < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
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

    IF v_req_cents < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', round(v_req_cents::numeric / 100.0, 2)
      );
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

CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.freeze_request(p_request bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  r public.gem_withdrawal_requests%rowtype;
  f famo_private.withdrawal_funding%rowtype;
  old famo_withdrawal_pricing.request_quotes%rowtype;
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

  IF f.source = 'wallet_hold' THEN
    SELECT gems INTO amount FROM public.wallets WHERE user_id = r.user_id FOR UPDATE;
    IF NOT FOUND OR amount < 0 OR (SELECT gems_on_hold FROM public.wallets WHERE user_id = r.user_id) < f.amount THEN
      RAISE EXCEPTION 'withdrawal_hold_mismatch';
    END IF;
    v_avail := amount + f.amount;
    q := famo_withdrawal_pricing.quote(v_avail);
    v_withdrawable := (q->>'withdrawable_gems')::bigint;
    v_carried := (q->>'carried_gems')::bigint;
    cents := (q->>'usd_cents')::bigint;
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

  IF v_withdrawable <= 0 OR r.gems_requested <= 0 OR r.gems_requested > v_withdrawable THEN
    RAISE EXCEPTION 'withdrawal_tier_amount_mismatch';
  END IF;

  v_req_cents := CASE
    WHEN r.gems_requested = v_withdrawable THEN cents
    ELSE floor((cents::numeric * r.gems_requested::numeric) / v_withdrawable::numeric)::bigint
  END;

  IF v_req_cents < 10000 THEN
    RAISE EXCEPTION 'minimum_payout_100_usd';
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

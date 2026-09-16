-- Approved reset rule: release to the actual funding source, never mint a second balance.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE famo_private.withdrawal_funding (
 request_id bigint PRIMARY KEY, user_id uuid NOT NULL,
 source text NOT NULL CHECK(source IN ('wallet_debit','wallet_hold','cycle')),
 amount integer NOT NULL CHECK(amount>0), cycle_id bigint,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','released','settled')),
 created_at timestamptz NOT NULL DEFAULT now(), released_at timestamptz,
 CHECK((source='cycle')=(cycle_id IS NOT NULL))
);
ALTER TABLE famo_private.withdrawal_funding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.withdrawal_funding FROM PUBLIC,anon,authenticated;

CREATE FUNCTION famo_private.assert_withdrawal_actor(p_user_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.assert_withdrawal_actor(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION famo_private.assert_cycle_withdrawal(p_cycle_id bigint,p_amount integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_cycle public.agency_withdrawal_cycles%rowtype; v_used bigint;
BEGIN
 SELECT * INTO v_cycle FROM public.agency_withdrawal_cycles WHERE id=p_cycle_id FOR UPDATE;
 IF NOT FOUND OR v_cycle.agency_user_id IS DISTINCT FROM auth.uid() OR v_cycle.status<>'open' THEN RAISE EXCEPTION 'cycle_access_denied' USING ERRCODE='42501'; END IF;
 IF p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'invalid_withdrawal_amount'; END IF;
 SELECT coalesce(sum(gems_requested),0) INTO v_used FROM public.gem_withdrawal_requests WHERE cycle_id=p_cycle_id AND status NOT IN ('rejected','cancelled');
 IF p_amount>v_cycle.locked_gems-v_used THEN RAISE EXCEPTION 'insufficient_cycle_balance'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.assert_cycle_withdrawal(bigint,integer) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION famo_private.record_withdrawal_funding(p_request_id bigint,p_source text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 INSERT INTO famo_private.withdrawal_funding(request_id,user_id,source,amount,cycle_id)
 SELECT id,user_id,p_source,gems_requested,CASE WHEN p_source='cycle' THEN cycle_id END
 FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'withdrawal_request_missing'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.record_withdrawal_funding(bigint,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_reset_gem_withdrawal_request(p_request_id bigint,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_actor uuid:=auth.uid();v_req public.gem_withdrawal_requests%rowtype;v_source famo_private.withdrawal_funding%rowtype;v_owner uuid;v_hold integer;
BEGIN
 IF v_actor IS NULL OR NOT coalesce(public.is_admin(v_actor),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
 SELECT * INTO v_source FROM famo_private.withdrawal_funding WHERE request_id=p_request_id FOR UPDATE;
 IF FOUND AND v_source.state='released' THEN RETURN jsonb_build_object('success',true,'replayed',true,'request_id',p_request_id,'status',v_req.status); END IF;
 IF v_req.status IN ('paid','rejected','cancelled') OR v_req.paid_at IS NOT NULL OR v_req.compensated OR v_req.compensation_tx_id IS NOT NULL OR coalesce(v_req.payout_coins,0)>0 OR EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id AND (status='paid' OR paid_at IS NOT NULL)) THEN
  RAISE EXCEPTION 'withdrawal_financially_final';
 END IF;
 IF v_source.request_id IS NULL OR v_source.state<>'reserved' OR v_source.user_id IS DISTINCT FROM v_req.user_id OR v_source.amount<>v_req.gems_requested OR v_source.cycle_id IS DISTINCT FROM v_req.cycle_id THEN
  RAISE EXCEPTION 'withdrawal_funding_review_required';
 END IF;
 IF v_source.source='cycle' THEN
  PERFORM 1 FROM public.agency_withdrawal_cycles WHERE id=v_source.cycle_id AND status='open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'cycle_not_open'; END IF;
  -- Status exclusion releases the reservation inside this Cycle; no wallet credit.
 ELSE
  SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id=v_req.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'refund_wallet_missing'; END IF;
  IF v_source.source='wallet_hold' AND coalesce(v_hold,0)<v_source.amount THEN RAISE EXCEPTION 'withdrawal_hold_mismatch'; END IF;
  UPDATE public.wallets SET gems=gems+v_source.amount,
   gems_on_hold=CASE WHEN v_source.source='wallet_hold' THEN gems_on_hold-v_source.amount ELSE gems_on_hold END,
   updated_at=now() WHERE user_id=v_req.user_id;
 END IF;
 UPDATE public.gem_withdrawal_requests SET status='rejected',processed_at=now(),processed_by=v_actor,
  admin_note=concat_ws(E'\n',nullif(admin_note,''),'RESET: '||coalesce(p_note,'Admin reset')) WHERE id=p_request_id;
 UPDATE famo_private.withdrawal_funding SET state='released',released_at=now() WHERE request_id=p_request_id;
 INSERT INTO public.wallet_events(user_id,event_type,gems_delta,description,meta)
 VALUES(v_req.user_id,'withdrawal_reset',CASE WHEN v_source.source='cycle' THEN 0 ELSE v_source.amount END,
  'Withdrawal released to original funding source',jsonb_build_object('request_id',p_request_id,'admin_id',v_actor,'source',v_source.source,'cycle_id',v_source.cycle_id));
 RETURN jsonb_build_object('success',true,'replayed',false,'request_id',p_request_id,'status','rejected');
END $fn$;
REVOKE ALL ON FUNCTION public.admin_reset_gem_withdrawal_request(bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_gem_withdrawal_request(bigint,text) TO authenticated;
-- Source-recording changes to existing creation RPCs follow below in this transaction.

CREATE OR REPLACE FUNCTION public.create_gem_withdrawal_request(p_splits jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_total_gems integer := 0;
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
  v_cycle_limit bigint;
  v_is_cycle_request boolean := false;
BEGIN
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

    v_total_gems := v_total_gems + v_split_gems;

    IF v_first_method IS NULL THEN v_first_method := v_split_method;
    ELSIF v_first_method <> v_split_method THEN v_is_mixed_methods := true; END IF;

    IF v_split_method = 'recharge_agent' THEN
      IF v_first_agent_id IS NULL AND v_split_agent_id IS NOT NULL THEN
        v_first_agent_id := v_split_agent_id;
      ELSIF v_first_agent_id IS NOT NULL AND v_split_agent_id IS NOT NULL
        AND v_first_agent_id <> v_split_agent_id THEN
        v_is_mixed_agents := true;
      END IF;
    END IF;

    v_compact_summary := v_compact_summary || format('[%s: %s gems] ', v_split_method, v_split_gems);
  END LOOP;

  -- ✅ نلاقي أي cycle مفتوح (مش بشرط الشهر الحالي)
  SELECT id, cycle_month
  INTO v_cycle_id, v_cycle_month
  FROM agency_withdrawal_cycles
  WHERE agency_user_id = v_user_id
    AND status = 'open'
  ORDER BY cycle_month DESC
  LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    v_is_cycle_request := true;
    PERFORM famo_private.assert_cycle_withdrawal(v_cycle_id,v_total_gems);

    SELECT (c.locked_gems - COALESCE(SUM(r.gems_requested), 0))
    INTO v_cycle_limit
    FROM agency_withdrawal_cycles c
    LEFT JOIN gem_withdrawal_requests r
      ON r.cycle_id = c.id AND r.status NOT IN ('rejected', 'cancelled')
    WHERE c.id = v_cycle_id
    GROUP BY c.id;

    IF v_total_gems > v_cycle_limit THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_cycle_balance', 'remaining', v_cycle_limit);
    END IF;

  ELSE
    v_cycle_month := date_trunc('month',now())::date;
    -- NO CYCLE: تحقق من النافذة
    IF NOT public.is_withdrawal_window(now()) THEN
      IF NOT EXISTS (
        SELECT 1 FROM agency_withdrawal_overrides o
        WHERE o.agency_user_id = v_user_id
          AND o.enabled = true
          AND now() BETWEEN o.starts_at AND o.ends_at
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
      END IF;
    END IF;

    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;

    IF v_wallet.gems < v_total_gems THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
    END IF;

    UPDATE public.wallets
    SET gems = gems - v_total_gems,
        gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
        updated_at = now()
    WHERE user_id = v_user_id;
  END IF;

  v_final_payout_method := CASE WHEN v_is_mixed_methods THEN NULL ELSE v_first_method END;
  v_final_agent_id := CASE
    WHEN v_final_payout_method = 'recharge_agent' AND NOT v_is_mixed_agents THEN v_first_agent_id
    ELSE NULL END;

  IF p_note IS NOT NULL AND p_note <> '' THEN
    v_compact_summary := 'User Note: ' || p_note || ' | Splits: ' || v_compact_summary;
  ELSE
    v_compact_summary := 'Splits: ' || v_compact_summary;
  END IF;

  INSERT INTO public.gem_withdrawal_requests(
    user_id, gems_requested, status, payout_method, recharge_agent_id,
    admin_note, created_at, cycle_month, cycle_id
  )
  VALUES (
    v_user_id, v_total_gems, 'pending', v_final_payout_method, v_final_agent_id,
    v_compact_summary, now(), v_cycle_month, v_cycle_id
  )
  RETURNING id INTO v_request_id;
  PERFORM famo_private.record_withdrawal_funding(v_request_id,CASE WHEN v_is_cycle_request THEN 'cycle' ELSE 'wallet_hold' END);

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    INSERT INTO public.gem_withdrawal_splits(
      request_id, payout_method, gems_amount, recharge_agent_id,
      payout_details, note, status
    )
    VALUES (
      v_request_id,
      v_split->>'payout_method',
      (v_split->>'gems')::int,
      (v_split->>'recharge_agent_id')::bigint,
      coalesce(v_split->'payout_details', '{}'::jsonb),
      v_split->>'note',
      'pending'
    );
  END LOOP;

  IF v_is_cycle_request THEN
    INSERT INTO public.wallet_events(user_id, event_type, gems_delta, description, meta)
    VALUES (v_user_id, 'withdrawal_request_cycle', 0,
      'Cycle withdrawal #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'cycle_id', v_cycle_id));

    RETURN jsonb_build_object(
      'success', true,
      'request_id', v_request_id,
      'cycle_withdrawable_remaining', (v_cycle_limit - v_total_gems)
    );
  ELSE
    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (v_user_id, 'withdrawal_request', 0, -v_total_gems,
      'Withdrawal request #' || v_request_id,
      jsonb_build_object('request_id', v_request_id));

    RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$
;
REVOKE ALL ON FUNCTION public.create_gem_withdrawal_request(jsonb, text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_gem_withdrawal_request(jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_monthly_agency_withdrawal_request(p_splits jsonb, p_note text DEFAULT NULL::text, p_cycle_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_cycle_month date;
    v_current_month_start date;
    v_today_day int;
    v_agent_referral_code text;
    v_total_gems integer := 0;
    v_wallet public.wallets%rowtype;
    v_request_id bigint;
    v_split jsonb;
    v_split_gems int;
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
    v_split_summary text := '';
BEGIN
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
    -- 1. Auth Check
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
    END IF;

    -- 2. Determine Cycle Month & Validation
    v_current_month_start := date_trunc('month', now())::date;
    v_today_day := extract(day from now())::int;

    IF p_cycle_month IS NOT NULL THEN
        v_cycle_month := date_trunc('month', p_cycle_month)::date;
    ELSE
        -- Default to previous month
        v_cycle_month := (v_current_month_start - interval '1 month')::date;
    END IF;

    -- Validate Window (Days 1-3 of current month allowed)
    IF v_today_day > 3 THEN
         RETURN jsonb_build_object('success', false, 'error', 'withdrawal_window_closed', 'message', 'Withdrawals only allowed on days 1-3 of the month');
    END IF;

    -- 3. Unique Constraint Check
    IF EXISTS (
        SELECT 1 FROM public.gem_withdrawal_requests 
        WHERE user_id = v_user_id AND cycle_month = v_cycle_month
    ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'already_requested_for_cycle');
    END IF;

    -- 4. Get Agent Code
    SELECT referral_code INTO v_agent_referral_code FROM public.profiles WHERE id = v_user_id;
    IF v_agent_referral_code IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_an_agent');
    END IF;

    -- 5. Calculate and Snapshot Earnings
    -- Commission logic: Recipient gets 50% of total. Agent gets 30% of total. 
    -- stored gems_awarded is recipient's share (50%). 
    -- So Total = gems_awarded * 2. Agent = Total * 0.3 = gems_awarded * 0.6.
    
    INSERT INTO public.agency_monthly_earnings (agency_user_id, client_user_id, cycle_month, gems_earned, status)
    SELECT 
        v_user_id,
        p.id,
        v_cycle_month,
        COALESCE(SUM(ROUND(sg.gems_awarded * 0.6)), 0)::int,
        'locked'
    FROM public.profiles p
    JOIN public.sent_gifts sg ON sg.recipient_id = p.id
    WHERE 
        p.referred_by = v_agent_referral_code
        AND sg.created_at >= v_cycle_month 
        AND sg.created_at < (v_cycle_month + interval '1 month')
    GROUP BY p.id
    ON CONFLICT (agency_user_id, client_user_id, cycle_month) DO NOTHING;

    -- 6. Sum Total Gems from Snapshot
    SELECT COALESCE(SUM(gems_earned), 0) INTO v_total_gems
    FROM public.agency_monthly_earnings
    WHERE agency_user_id = v_user_id AND cycle_month = v_cycle_month;

    IF v_total_gems <= 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'no_earnings_for_cycle');
    END IF;

    -- 7. Validate Splits Input vs Total
    IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'splits_required');
    END IF;

    DECLARE
        v_splits_total int := 0;
    BEGIN
        FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
        LOOP
            v_split_gems := (v_split->>'gems')::int;
            v_split_method := lower(coalesce(v_split->>'payout_method', ''));
            v_split_agent_id := (v_split->>'recharge_agent_id')::bigint;
            v_split_note := coalesce(v_split->>'note', '');

            IF v_split_gems IS NULL OR v_split_gems <= 0 THEN
                RETURN jsonb_build_object('success', false, 'error', 'invalid_gems_amount_in_split');
            END IF;
            
            v_splits_total := v_splits_total + v_split_gems;

            -- Aggregate Logic
            IF v_first_method IS NULL THEN
                v_first_method := v_split_method;
            ELSIF v_first_method <> v_split_method THEN
                v_is_mixed_methods := true;
            END IF;

            IF v_split_method = 'recharge_agent' THEN
                IF v_first_agent_id IS NULL AND v_split_agent_id IS NOT NULL THEN
                    v_first_agent_id := v_split_agent_id;
                ELSIF v_first_agent_id IS NOT NULL AND v_split_agent_id IS NOT NULL AND v_first_agent_id <> v_split_agent_id THEN
                    v_is_mixed_agents := true;
                END IF;
            END IF;

            v_split_summary := v_split_summary || 
                format('[%s: %s gems%s%s] ', 
                    v_split_method, 
                    v_split_gems, 
                    CASE WHEN v_split_agent_id IS NOT NULL THEN ', Agent:' || v_split_agent_id ELSE '' END,
                    CASE WHEN v_split_note <> '' THEN ', Note:' || v_split_note ELSE '' END
                );
        END LOOP;

        IF v_splits_total <> v_total_gems THEN
             RETURN jsonb_build_object('success', false, 'error', 'splits_mismatch_earnings', 'earnings', v_total_gems, 'splits_total', v_splits_total);
        END IF;
    END;

    -- 8. Lock Wallet & Validate Balance
    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;

    IF v_wallet.gems < v_total_gems THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems', 'wallet', v_wallet.gems, 'required', v_total_gems);
    END IF;

    -- 9. Deduct Gems
    UPDATE public.wallets
    SET 
        gems = gems - v_total_gems,
        gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
        updated_at = now()
    WHERE user_id = v_user_id;

    -- 10. Prepare Request Data
    IF v_is_mixed_methods THEN
        v_final_payout_method := NULL; 
    ELSE
        v_final_payout_method := v_first_method;
    END IF;

    IF v_final_payout_method = 'recharge_agent' AND NOT v_is_mixed_agents THEN
        v_final_agent_id := v_first_agent_id;
    ELSE
        v_final_agent_id := NULL;
    END IF;

    v_compact_summary := 'Cycle: ' || to_char(v_cycle_month, 'YYYY-MM-01') || ' | ';
    IF p_note IS NOT NULL AND p_note <> '' THEN
        v_compact_summary := v_compact_summary || 'Note: ' || p_note || ' | ';
    END IF;
    v_compact_summary := v_compact_summary || 'Splits: ' || v_split_summary;

    -- 11. Insert Request
    INSERT INTO public.gem_withdrawal_requests(
        user_id,
        gems_requested,
        status,
        cycle_month,
        payout_method,
        recharge_agent_id,
        admin_note,
        created_at
    )
    VALUES (
        v_user_id,
        v_total_gems,
        'pending',
        v_cycle_month,
        v_final_payout_method,
        v_final_agent_id,
        v_compact_summary,
        now()
    )
    RETURNING id INTO v_request_id;
  PERFORM famo_private.record_withdrawal_funding(v_request_id,'wallet_hold');

    -- Log Event
    INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
        v_user_id,
        'withdrawal_request',
        0,
        -v_total_gems,
        'Monthly Agency Withdrawal #' || v_request_id,
        jsonb_build_object('request_id', v_request_id, 'cycle', v_cycle_month, 'held_gems', v_total_gems)
    );

    RETURN jsonb_build_object(
        'success', true,
        'request_id', v_request_id,
        'cycle_month', v_cycle_month,
        'total_gems_held', v_total_gems
    );
END;
$function$
;
REVOKE ALL ON FUNCTION public.create_monthly_agency_withdrawal_request(jsonb, text, date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_monthly_agency_withdrawal_request(jsonb, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_withdrawal_request(p_cycle_id bigint, p_gems_requested integer, p_payout_method text, p_payout_details jsonb DEFAULT NULL::jsonb, p_user_note text DEFAULT NULL::text)
 RETURNS TABLE(success boolean, request_id bigint, error text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_user_id uuid;
  v_id bigint;
BEGIN
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  v_user_id := auth.uid();
  if v_user_id is null then
    return query select false, null, 'not_authenticated';
    return;
  end if;

  PERFORM famo_private.assert_cycle_withdrawal(p_cycle_id,p_gems_requested);
  insert into public.gem_withdrawal_requests (
    cycle_id,
    user_id,
    gems_requested,
    payout_method,
    payout_details,
    user_note,
    status,
    created_at
  ) values (
    p_cycle_id,
    v_user_id,
    p_gems_requested,
    p_payout_method,
    p_payout_details,
    p_user_note,
    'pending',
    now()
  )
  returning id into v_id;
  PERFORM famo_private.record_withdrawal_funding(v_id,'cycle');

  return query select true, v_id, null;

exception
  when unique_violation then
    return query select false, null, 'already_requested_for_this_cycle';
end;
$function$
;
REVOKE ALL ON FUNCTION public.create_withdrawal_request(bigint, integer, text, jsonb, text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_withdrawal_request(bigint, integer, text, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_gem_withdrawal(p_gems_to_withdraw integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_user_id uuid;
    v_created_request_id bigint;
  v_wallet  public.wallets%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  -- 1. Authentication check
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  -- 2. Validate input
  IF p_gems_to_withdraw IS NULL OR p_gems_to_withdraw <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Amount must be positive');
  END IF;

  IF p_gems_to_withdraw < 1000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Minimum withdrawal is 1000 gems');
  END IF;

  IF p_gems_to_withdraw % 10 <> 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gems must be a multiple of 10');
  END IF;

  -- 3. Lock wallet row for update
  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_wallet IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  -- 4. Check sufficient balance
  IF v_wallet.gems < p_gems_to_withdraw THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient gems');
  END IF;

  -- 5. Update wallet (deduct gems)
  UPDATE public.wallets
  SET gems = gems - p_gems_to_withdraw,
      updated_at = now()
  WHERE user_id = v_user_id;

  -- 6. Log withdrawal request
  INSERT INTO public.gem_withdrawal_requests (user_id, gems_requested, status, created_at)
  VALUES (v_user_id, p_gems_to_withdraw, 'pending', now()) RETURNING id INTO v_created_request_id;
  PERFORM famo_private.record_withdrawal_funding(v_created_request_id,'wallet_debit');

  -- 7. Return success
  RETURN jsonb_build_object(
    'success', true,
    'gems_withdrawn', p_gems_to_withdraw,
    'gems_balance', v_wallet.gems - p_gems_to_withdraw
  );

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$
;
REVOKE ALL ON FUNCTION public.request_gem_withdrawal(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_gem_withdrawal(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_gem_withdrawal_with_splits(p_total_gems integer, p_splits jsonb, p_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_request_id bigint;
  v_splits_total integer := 0;
  v_split jsonb;
BEGIN
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  if v_user_id is null then
    return json_build_object('success', false, 'error', 'not_authenticated');
  end if;

  if p_total_gems IS NULL OR p_total_gems <= 0 OR p_splits IS NULL OR jsonb_typeof(p_splits)<>'array' OR jsonb_array_length(p_splits)=0 then
    return json_build_object('success', false, 'error', 'invalid_gems_amount');
  end if;

  -- Ensure wallet
  PERFORM public.ensure_wallet(v_user_id);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id=v_user_id FOR UPDATE;

  if v_wallet.gems < p_total_gems then
    return json_build_object('success', false, 'error', 'insufficient_gems');
  end if;

  -- Validate splits total
  for v_split in select * from jsonb_array_elements(p_splits)
  loop
    IF (v_split->>'gems_amount') IS NULL OR (v_split->>'gems_amount')::int<=0 THEN RAISE EXCEPTION 'invalid_split_amount'; END IF;
    v_splits_total := v_splits_total + (v_split->>'gems_amount')::int;
  end loop;

  if v_splits_total <> p_total_gems then
    return json_build_object('success', false, 'error', 'splits_total_mismatch');
  end if;

  -- Create withdrawal request
  insert into public.gem_withdrawal_requests(
    user_id,
    gems_requested,
    status,
    payout_method,
    admin_note
  )
  values (
    v_user_id,
    p_total_gems,
    'pending',
    null,
    p_note
  )
  returning id into v_request_id;
  PERFORM famo_private.record_withdrawal_funding(v_request_id,'wallet_hold');

  -- Insert splits
  for v_split in select * from jsonb_array_elements(p_splits)
  loop
    insert into public.gem_withdrawal_splits(
      request_id,
      payout_method,
      gems_amount,
      recharge_agent_id,
      payout_details,
      note
    )
    values (
      v_request_id,
      v_split->>'payout_method',
      (v_split->>'gems_amount')::int,
      (v_split->>'recharge_agent_id')::bigint,
      coalesce(v_split->'payout_details', '{}'::jsonb),
      v_split->>'note'
    );
  end loop;

  -- HOLD gems
  update public.wallets
  set
    gems = gems - p_total_gems,
    gems_on_hold = coalesce(gems_on_hold, 0) + p_total_gems,
    updated_at = now()
  where user_id = v_user_id;

  -- Wallet event
  insert into public.wallet_events(user_id, event_type, gems_delta, description, meta)
  values (
    v_user_id,
    'withdrawal_requested',
    -p_total_gems,
    'Withdrawal request submitted',
    jsonb_build_object('request_id', v_request_id)
  );

  return json_build_object('success', true, 'request_id', v_request_id);
end;
$function$
;
REVOKE ALL ON FUNCTION public.request_gem_withdrawal_with_splits(integer, jsonb, text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_gem_withdrawal_with_splits(integer, jsonb, text) TO authenticated;

-- These legacy overloads have no current client/Edge caller. The UUID overload
-- references users_wallets, which does not exist on Production; the bigint stub
-- returns success without creating a request. Preserve definitions/history but
-- do not expose them as financial APIs.
REVOKE ALL ON FUNCTION public.request_gem_withdrawal(uuid,integer),public.create_gem_withdrawal_request(bigint) FROM PUBLIC,anon,authenticated;
COMMIT;

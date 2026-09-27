-- Split payment, batch payment and reset share profile -> request -> split lock order.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION famo_private.lock_withdrawal_request(p_request_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_owner uuid;v_req public.gem_withdrawal_requests%rowtype;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 IF NOT coalesce(public.is_admin(auth.uid()),false) AND NOT EXISTS(
  SELECT 1 FROM public.gem_withdrawal_splits s JOIN public.recharge_agents a ON a.id=s.recharge_agent_id
  WHERE s.request_id=p_request_id AND a.user_id=auth.uid() AND a.is_active
 ) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF v_req.status NOT IN ('pending','approved') OR v_req.paid_at IS NOT NULL THEN RAISE EXCEPTION 'withdrawal_financially_final';END IF;
 IF NOT EXISTS(SELECT 1 FROM famo_private.withdrawal_funding f WHERE f.request_id=p_request_id AND f.state='reserved'
  AND f.user_id=v_owner AND f.amount=v_req.gems_requested AND f.cycle_id IS NOT DISTINCT FROM v_req.cycle_id) THEN
  RAISE EXCEPTION 'withdrawal_funding_review_required';
 END IF;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.lock_withdrawal_request(bigint) FROM PUBLIC,anon,authenticated;
-- Existing split/batch formulas below are preserved; only authorization and lock ordering change.
CREATE OR REPLACE FUNCTION public.admin_approve_cycle_withdrawal(p_request_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_req record;
BEGIN

  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
  PERFORM famo_private.lock_withdrawal_request(p_request_id);
  IF NOT public.is_admin(v_admin_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_req
  FROM gem_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_req.status);
  END IF;

  -- نحدّث الطلب
  UPDATE gem_withdrawal_requests
  SET status = 'approved',
      payout_usd = gems_requested * 0.0005,
      processed_at = now(),
      processed_by = v_admin_id
  WHERE id = p_request_id;

  -- نحدّث كل الـ splits بتاعة الطلب لـ approved
  UPDATE gem_withdrawal_splits
  SET status = 'approved'
  WHERE request_id = p_request_id
    AND status = 'pending';

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'status', 'approved'
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.admin_finalize_recharge_agent_batch(p_recharge_agent_id bigint, p_split_ids bigint[], p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_agent record;
  v_split record;
  v_req_id bigint;
  v_total_gems int := 0;
  v_total_usd numeric := 0;
  v_bonus_pct numeric := 0;
  v_usd_per_coin numeric;
  v_payout_coins int;
  v_batch_id bigint;
  v_count int := 0;
  v_affected_requests bigint[] := '{}';
  v_pending_count int;
BEGIN

  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
  PERFORM 1 FROM public.profiles WHERE id IN (SELECT r.user_id FROM public.gem_withdrawal_requests r JOIN public.gem_withdrawal_splits s ON s.request_id=r.id WHERE s.id=ANY(p_split_ids)) ORDER BY id FOR UPDATE;
  FOR v_req_id IN SELECT DISTINCT request_id FROM public.gem_withdrawal_splits WHERE id=ANY(p_split_ids) ORDER BY request_id LOOP PERFORM famo_private.lock_withdrawal_request(v_req_id);END LOOP;

  IF NOT public.is_admin(v_admin_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_split_ids IS NULL OR array_length(p_split_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_splits_selected');
  END IF;

  SELECT * INTO v_agent FROM recharge_agents WHERE id = p_recharge_agent_id;
  IF v_agent IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  FOR v_split IN
    SELECT * FROM gem_withdrawal_splits WHERE id = ANY(p_split_ids) FOR UPDATE
  LOOP
    IF v_split.recharge_agent_id IS DISTINCT FROM p_recharge_agent_id THEN CONTINUE; END IF;
    IF v_split.status <> 'proof_submitted' THEN CONTINUE; END IF;
    v_total_gems := v_total_gems + v_split.gems_amount;
    v_count := v_count + 1;
    IF NOT (v_split.request_id = ANY(v_affected_requests)) THEN
      v_affected_requests := array_append(v_affected_requests, v_split.request_id);
    END IF;
  END LOOP;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_valid_splits');
  END IF;

  v_total_usd := v_total_gems * 0.0005;

  IF v_total_usd < 1000 THEN
    v_bonus_pct := 5;
  ELSE
    SELECT bonus_percentage INTO v_bonus_pct
    FROM recharge_agent_discount_tiers
    WHERE is_active = true AND v_total_usd >= min_purchase_usd
      AND (max_purchase_usd IS NULL OR v_total_usd <= max_purchase_usd)
    ORDER BY min_purchase_usd DESC LIMIT 1;
    v_bonus_pct := COALESCE(v_bonus_pct, 5);
  END IF;

  v_usd_per_coin := public.get_usd_per_coin_from_packages();
  v_payout_coins := CEIL((v_total_usd / v_usd_per_coin) * (1 + v_bonus_pct/100.0));

  INSERT INTO recharge_agent_payout_batches (
    recharge_agent_id, recharge_agent_user_id, total_gems, total_usd,
    bonus_percentage, payout_coins, requests_count, status, note, created_by
  )
  VALUES (
    p_recharge_agent_id, v_agent.user_id, v_total_gems, v_total_usd,
    v_bonus_pct, v_payout_coins, v_count, 'finalized', p_note, v_admin_id
  )
  RETURNING id INTO v_batch_id;

  UPDATE gem_withdrawal_splits
  SET status = 'paid', payout_batch_id = v_batch_id, paid_at = now()
  WHERE id = ANY(p_split_ids) AND recharge_agent_id = p_recharge_agent_id
    AND status = 'proof_submitted';

  -- ✅ التعويض في محفظة وكيل الشحن (recharge balance) مش الشخصية
  PERFORM public.ensure_wallet(v_agent.user_id);

  -- نضيف topup في محفظة وكيل الشحن
  INSERT INTO public.recharge_agent_topups(
    agent_user_id,
    agent_profile_id,
    amount,
    reason
  )
  SELECT
    v_agent.user_id,
    p.profile_id,
    v_payout_coins,
    'Batch #' || v_batch_id || ' compensation (' || v_total_gems || ' gems, ' || v_bonus_pct || '% bonus)'
  FROM profiles p WHERE p.id = v_agent.user_id;

  -- نسجّل wallet_event
  INSERT INTO wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_agent.user_id, 'recharge_agent_payout', v_payout_coins,
    'Batch #' || v_batch_id || ' payout (' || v_total_gems || ' gems, ' || v_bonus_pct || '% bonus)',
    jsonb_build_object('batch_id', v_batch_id, 'total_usd', v_total_usd, 'bonus_pct', v_bonus_pct)
  );

  FOREACH v_req_id IN ARRAY v_affected_requests
  LOOP
    SELECT count(*) INTO v_pending_count
    FROM gem_withdrawal_splits WHERE request_id = v_req_id AND status <> 'paid';
    IF v_pending_count = 0 THEN
      PERFORM public.finalize_paid_withdrawal_request(v_req_id);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'batch_id', v_batch_id,
    'splits_paid', v_count,
    'total_gems', v_total_gems,
    'total_usd', v_total_usd,
    'bonus_pct', v_bonus_pct,
    'payout_coins', v_payout_coins
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.admin_mark_direct_split_paid(p_split_id bigint, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_split record;
  v_pending_count int;
BEGIN

  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
  PERFORM famo_private.lock_withdrawal_request((SELECT request_id FROM public.gem_withdrawal_splits WHERE id=p_split_id));
  IF NOT public.is_admin(v_admin_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_split FROM gem_withdrawal_splits
  WHERE id = p_split_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_found');
  END IF;

  IF v_split.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_approved', 'status', v_split.status);
  END IF;

  IF v_split.payout_method = 'recharge_agent' THEN
    RETURN jsonb_build_object('success', false, 'error', 'use_batch_for_agent_splits');
  END IF;

  -- نعلّم الـ split paid
  UPDATE gem_withdrawal_splits
  SET status = 'paid', paid_at = now()
  WHERE id = p_split_id;

  -- نشوف لو كل splits الطلب paid → نقفل الطلب والـ cycle
  SELECT count(*) INTO v_pending_count
  FROM gem_withdrawal_splits
  WHERE request_id = v_split.request_id AND status <> 'paid';

  IF v_pending_count = 0 THEN
    PERFORM public.finalize_paid_withdrawal_request(v_split.request_id);
  END IF;

  RETURN jsonb_build_object('success', true, 'split_id', p_split_id);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.recharge_agent_submit_split_proof(p_split_id bigint, p_proof_url text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_agent_id bigint;
  v_split record;
BEGIN

  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
  PERFORM famo_private.lock_withdrawal_request((SELECT request_id FROM public.gem_withdrawal_splits WHERE id=p_split_id));
  IF p_proof_url IS NULL OR p_proof_url = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'proof_url_required');
  END IF;

  -- المنادي لازم يكون وكيل شحن نشط
  SELECT ra.id INTO v_agent_id
  FROM recharge_agents ra
  WHERE ra.user_id = auth.uid() AND ra.is_active = true
  LIMIT 1;

  IF v_agent_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_active_agent');
  END IF;

  SELECT * INTO v_split
  FROM gem_withdrawal_splits
  WHERE id = p_split_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_found');
  END IF;

  IF v_split.recharge_agent_id IS DISTINCT FROM v_agent_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_assigned_to_you');
  END IF;

  IF v_split.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_approved', 'status', v_split.status);
  END IF;

  UPDATE gem_withdrawal_splits
  SET status = 'proof_submitted',
      proof_url = p_proof_url,
      proof_note = COALESCE(p_note, ''),
      proof_submitted_at = now()
  WHERE id = p_split_id;

  RETURN jsonb_build_object('success', true, 'split_id', p_split_id, 'status', 'proof_submitted');
END;
$function$
;
REVOKE ALL ON FUNCTION public.admin_mark_direct_split_paid(bigint,text),public.recharge_agent_submit_split_proof(bigint,text,text),public.admin_approve_cycle_withdrawal(bigint),public.admin_finalize_recharge_agent_batch(bigint,bigint[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_mark_direct_split_paid(bigint,text),public.recharge_agent_submit_split_proof(bigint,text,text),public.admin_approve_cycle_withdrawal(bigint),public.admin_finalize_recharge_agent_batch(bigint,bigint[],text) TO authenticated;
COMMIT;

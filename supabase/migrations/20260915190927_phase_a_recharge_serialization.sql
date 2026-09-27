BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.admin_add_coins_to_user(p_profile_id bigint, p_amount integer, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_user_id uuid;
  v_current_coins integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.is_staff_member(),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_cannot_be_zero');
  END IF;

  SELECT id INTO v_user_id FROM profiles WHERE profile_id = p_profile_id;
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  PERFORM public.ensure_wallet(v_user_id);

  IF p_amount < 0 THEN
    SELECT coins INTO v_current_coins FROM wallets WHERE user_id = v_user_id FOR UPDATE;
    IF COALESCE(v_current_coins, 0) + p_amount < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance');
    END IF;
  END IF;

  UPDATE wallets
  SET coins = coins + p_amount, updated_at = now()
  WHERE user_id = v_user_id;

  INSERT INTO wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_user_id,
    CASE WHEN p_amount > 0 THEN 'admin_manual_topup' ELSE 'admin_manual_deduct' END,
    p_amount,
    COALESCE(p_reason, CASE WHEN p_amount > 0 THEN 'Admin manual coins addition' ELSE 'Admin manual coins deduction' END),
    jsonb_build_object('admin_id', auth.uid(), 'profile_id', p_profile_id)
  );

  RETURN jsonb_build_object('success', true, 'amount', p_amount);
END;
$function$
;
REVOKE ALL ON FUNCTION public.admin_add_coins_to_user(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_add_coins_to_user(bigint,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_add_coins_to_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.is_staff_member(),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_must_be_positive');
  END IF;

  SELECT ra.user_id INTO v_user_id
  FROM recharge_agents ra
  JOIN profiles p ON p.id = ra.user_id
  WHERE p.profile_id = p_profile_id AND ra.is_active = true
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'recharge_agent_not_found');
  END IF;

  PERFORM 1 FROM public.recharge_agents WHERE user_id=v_user_id FOR UPDATE;
  INSERT INTO recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)
  VALUES (v_user_id, p_profile_id, p_amount, COALESCE(p_reason, 'Admin manual topup'));

  INSERT INTO wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_user_id, 'admin_recharge_agent_topup', p_amount,
    COALESCE(p_reason, 'Admin manual recharge agent topup'),
    jsonb_build_object('admin_id', auth.uid(), 'profile_id', p_profile_id)
  );

  RETURN jsonb_build_object('success', true, 'amount', p_amount);
END;
$function$
;
REVOKE ALL ON FUNCTION public.admin_add_coins_to_recharge_agent(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_add_coins_to_recharge_agent(bigint,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_deduct_coins_from_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_user_id uuid;
  v_current_balance integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.is_staff_member(),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_must_be_positive');
  END IF;

  SELECT ra.user_id INTO v_user_id
  FROM recharge_agents ra
  JOIN profiles p ON p.id = ra.user_id
  WHERE p.profile_id = p_profile_id AND ra.is_active = true
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'recharge_agent_not_found');
  END IF;

  PERFORM 1 FROM public.recharge_agents WHERE user_id=v_user_id FOR UPDATE;
  v_current_balance := public.get_recharge_agent_available_balance(v_user_id);
  IF v_current_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance',
      'current_balance', v_current_balance);
  END IF;

  -- خصم بـ topup سالب
  INSERT INTO recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)
  VALUES (v_user_id, p_profile_id, -p_amount,
    COALESCE(p_reason, 'Admin manual deduction'));

  INSERT INTO wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_user_id, 'admin_recharge_agent_deduct', -p_amount,
    COALESCE(p_reason, 'Admin manual recharge agent deduction'),
    jsonb_build_object('admin_id', auth.uid(), 'profile_id', p_profile_id)
  );

  RETURN jsonb_build_object('success', true, 'amount', -p_amount,
    'new_balance', v_current_balance - p_amount);
END;
$function$
;
REVOKE ALL ON FUNCTION public.admin_deduct_coins_from_recharge_agent(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_deduct_coins_from_recharge_agent(bigint,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_top_up_recharge_agent(p_profile_id bigint, p_amount integer, p_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_agent_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.is_staff_member(),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 then
    return json_build_object('success', false, 'error', 'amount_must_be_positive');
  end if;

  select user_id
    into v_agent_user_id
  from public.recharge_agents
  where profile_id = p_profile_id
    and is_active = true;

  if v_agent_user_id is null then
    return json_build_object('success', false, 'error', 'recharge_agent_not_found');
  end if;

  PERFORM 1 FROM public.recharge_agents WHERE user_id=v_agent_user_id FOR UPDATE;
  insert into public.recharge_agent_topups(
    agent_user_id,
    agent_profile_id,
    amount,
    reason
  )
  values (
    v_agent_user_id,
    p_profile_id,
    p_amount,
    coalesce(p_note, '')
  );

  -- ✅ Ledger log for AGENT (+)
  insert into public.wallet_events(user_id, event_type, coins_delta, description, meta)
  values (
    v_agent_user_id,
    'recharge_agent_topup',
    p_amount,
    'Admin top-up (recharge balance)',
    jsonb_build_object(
      'agent_profile_id', p_profile_id,
      'amount', p_amount,
      'note', coalesce(p_note,'')
    )
  );

  return json_build_object('success', true);
end;
$function$
;
REVOKE ALL ON FUNCTION public.admin_top_up_recharge_agent(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_top_up_recharge_agent(bigint,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_confirm_withdrawal_paid_and_compensate(p_request_id bigint, p_compensation_coins integer, p_admin_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_req public.gem_withdrawal_requests%rowtype;
  v_agent_user_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  if p_compensation_coins IS NULL OR p_compensation_coins <= 0 then
    return json_build_object('success', false, 'error', 'invalid_compensation_amount');
  end if;

  select * into v_req
  from public.gem_withdrawal_requests
  where id = p_request_id
    and status = 'paid_by_recharge_agent'
    and compensated = false FOR UPDATE;

  if not found then
    return json_build_object('success', false, 'error', 'invalid_request_state');
  end if;

  -- Mark confirmed
  update public.gem_withdrawal_requests
  set
    status = 'admin_confirmed_paid',
    processed_at = now(),
    processed_by = auth.uid(),
    admin_note = p_admin_note
  where id = p_request_id;

  -- Get recharge agent user_id
  select user_id into v_agent_user_id
  from public.recharge_agents
  where id = v_req.recharge_agent_id;

  -- Compensate agent (coins topup)
  insert into public.recharge_agent_topups(
    agent_user_id,
    agent_profile_id,
    amount,
    reason
  )
  select
    ra.user_id,
    ra.profile_id,
    p_compensation_coins,
    'Withdrawal compensation'
  from public.recharge_agents ra
  where ra.id = v_req.recharge_agent_id;

  -- Finalize
  update public.gem_withdrawal_requests
  set
    compensated = true,
    compensated_at = now(),
    payout_coins = p_compensation_coins,
    status = 'compensated'
  where id = p_request_id;

  -- Wallet events
  insert into public.wallet_events(user_id, event_type, description, meta)
  values
  (
    v_req.user_id,
    'withdrawal_completed',
    'Withdrawal completed',
    jsonb_build_object('request_id', p_request_id)
  ),
  (
    v_agent_user_id,
    'withdrawal_compensated',
    'Compensation received for withdrawal',
    jsonb_build_object(
      'request_id', p_request_id,
      'coins', p_compensation_coins
    )
  );

  return json_build_object('success', true);
end;
$function$
;
REVOKE ALL ON FUNCTION public.admin_confirm_withdrawal_paid_and_compensate(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_confirm_withdrawal_paid_and_compensate(bigint,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_agent_user_id     uuid := auth.uid();
  v_agent_profile_id  bigint;
  v_client_user_id    uuid;
  v_available_balance integer;
  -- referral
  v_referral          record;
  v_commission_coins  integer;
begin
  if v_agent_user_id is null then
    return json_build_object('success', false, 'error', 'not_authenticated');
  end if;

  if p_amount IS NULL OR p_amount <= 0 then
    return json_build_object('success', false, 'error', 'amount_must_be_positive');
  end if;

  select profile_id
    into v_agent_profile_id
  from public.recharge_agents
  where user_id = v_agent_user_id
    and is_active = true FOR UPDATE;

  if v_agent_profile_id is null then
    return json_build_object('success', false, 'error', 'not_a_recharge_agent');
  end if;

  select id
    into v_client_user_id
  from public.profiles
  where profile_id = p_client_profile_id;

  if v_client_user_id is null then
    return json_build_object('success', false, 'error', 'client_not_found');
  end if;

  v_available_balance := public.get_recharge_agent_available_balance(v_agent_user_id);

  if v_available_balance < p_amount then
    return json_build_object('success', false, 'error', 'insufficient_recharge_balance');
  end if;

  perform public.ensure_wallet(v_client_user_id);

  -- إضافة الكوينز للعميل
  update public.wallets
  set coins = coins + p_amount,
      updated_at = now()
  where user_id = v_client_user_id;

  insert into public.recharge_agent_transfers(
    agent_user_id,
    agent_profile_id,
    client_user_id,
    client_profile_id,
    amount,
    note
  )
  values (
    v_agent_user_id,
    v_agent_profile_id,
    v_client_user_id,
    p_client_profile_id,
    p_amount,
    coalesce(p_note, '')
  );

  -- Ledger للعميل
  insert into public.wallet_events(user_id, event_type, coins_delta, description, meta)
  values (
    v_client_user_id,
    'recharge_agent_transfer_in',
    p_amount,
    'Recharge from shipping agent',
    jsonb_build_object(
      'agent_user_id', v_agent_user_id,
      'agent_profile_id', v_agent_profile_id,
      'amount', p_amount,
      'note', coalesce(p_note,'')
    )
  );

  -- Ledger للوكيل
  insert into public.wallet_events(user_id, event_type, coins_delta, description, meta)
  values (
    v_agent_user_id,
    'recharge_agent_transfer_out',
    -p_amount,
    'Sent coins to client',
    jsonb_build_object(
      'client_user_id', v_client_user_id,
      'client_profile_id', p_client_profile_id,
      'amount', p_amount,
      'note', coalesce(p_note,'')
    )
  );

  -- ✅ Referral Commission
  -- دور على وكيل عائلة عنده referral نشط لهذا العميل
  SELECT ar.* INTO v_referral
  FROM public.agency_referrals ar
  WHERE ar.referred_user_id = v_client_user_id
    AND ar.is_active = true
    AND ar.expires_at > NOW()
  LIMIT 1;

  IF FOUND THEN
    -- احسب الكوينز
    v_commission_coins := FLOOR(p_amount * v_referral.commission_rate / 100);

    IF v_commission_coins > 0 THEN
      -- أضف الكوينز لوكيل العائلة
      UPDATE public.wallets
      SET coins = coins + v_commission_coins,
          updated_at = NOW()
      WHERE user_id = v_referral.agent_user_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'commission_wallet_missing'; END IF;

      -- سجّل الكسب
      INSERT INTO public.agency_referral_earnings (
        agent_user_id,
        referred_user_id,
        recharge_amount_coins,
        commission_coins,
        commission_rate
      )
      VALUES (
        v_referral.agent_user_id,
        v_client_user_id,
        p_amount,
        v_commission_coins,
        v_referral.commission_rate
      );

      -- Ledger لوكيل العائلة
      INSERT INTO public.wallet_events(
        user_id, event_type, coins_delta, description, meta
      )
      VALUES (
        v_referral.agent_user_id,
        'referral_commission',
        v_commission_coins,
        'Referral commission from recharge',
        jsonb_build_object(
          'referred_user_id', v_client_user_id,
          'recharge_amount', p_amount,
          'commission_rate', v_referral.commission_rate
        )
      );
    END IF;
  END IF;

  return json_build_object('success', true);
end;
$function$
;
REVOKE ALL ON FUNCTION public.recharge_agent_send_coins(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.recharge_agent_send_coins(bigint,integer,text) TO authenticated;
-- Funding inputs are server-owned. Operational reads and authorized RPCs remain.
ALTER TABLE public.recharge_agent_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recharge_agent_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recharge_package_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_topup_read ON public.recharge_agent_topups FOR SELECT TO authenticated USING(agent_user_id=auth.uid() OR public.is_admin(auth.uid()) OR public.is_staff_member());
CREATE POLICY phase_a_transfer_read ON public.recharge_agent_transfers FOR SELECT TO authenticated USING(agent_user_id=auth.uid() OR client_user_id=auth.uid() OR public.is_admin(auth.uid()) OR public.is_staff_member());
CREATE POLICY phase_a_package_purchase_read ON public.recharge_package_purchases FOR SELECT TO authenticated USING(agent_user_id=auth.uid() OR public.is_admin(auth.uid()) OR public.is_staff_member());
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.recharge_agent_topups,public.recharge_agent_transfers,public.recharge_package_purchases FROM PUBLIC,anon,authenticated;
DO $block$ DECLARE t text;c record; BEGIN
 FOREACH t IN ARRAY ARRAY['recharge_agent_topups','recharge_agent_transfers','recharge_package_purchases'] LOOP
  FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=t LOOP
   EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,t);
  END LOOP;
 END LOOP;
END $block$;
COMMIT;

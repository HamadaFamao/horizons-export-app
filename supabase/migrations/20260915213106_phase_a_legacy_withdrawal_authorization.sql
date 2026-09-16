-- Approved: legacy approval calculates compensation but never pays it.
-- Payment confirmation and funding finality share one transaction and request lock.
-- No historical balances, payments or calculated amounts are rewritten.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE famo_private.withdrawal_payment_confirmations (
 request_id bigint PRIMARY KEY, actor_id uuid NOT NULL,
 method text NOT NULL CHECK(method IN ('admin_manual','agent_proof')),
 agent_user_id uuid, compensation_coins integer NOT NULL DEFAULT 0 CHECK(compensation_coins>=0),
 confirmed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE famo_private.withdrawal_payment_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.withdrawal_payment_confirmations FROM PUBLIC,anon,authenticated;

-- Only an authorized Admin RPC can record whole-request payment confirmation.
-- Existing split confirmation remains valid. Clients cannot write either proof source.
DO $patch$
DECLARE d text;old_predicate text;
BEGIN
 SELECT pg_get_functiondef('public.finalize_paid_withdrawal_request(bigint)'::regprocedure) INTO d;
 old_predicate:=$old$IF NOT EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id)$old$;
 IF strpos(d,old_predicate)=0 OR strpos(d,'<>v_source.amount THEN')=0 THEN
  RAISE EXCEPTION 'unexpected_withdrawal_finalizer_definition';
 END IF;
 d:=replace(d,old_predicate,$new$IF NOT EXISTS(SELECT 1 FROM famo_private.withdrawal_payment_confirmations WHERE request_id=p_request_id) AND (NOT EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id)$new$);
 d:=replace(d,'<>v_source.amount THEN','<>v_source.amount) THEN');
 EXECUTE d;
 SELECT pg_get_functiondef('public.admin_reset_gem_withdrawal_request(bigint,text)'::regprocedure) INTO d;
 IF strpos(d,'OR coalesce(v_req.payout_coins,0)>0')=0 THEN RAISE EXCEPTION 'unexpected_withdrawal_reset_definition';END IF;
 -- Calculated payout is not a payment. Historical unclassified funding still fails closed.
 d:=replace(d,'OR coalesce(v_req.payout_coins,0)>0',
 'OR v_req.agent_paid_status=''submitted'' OR EXISTS(SELECT 1 FROM famo_private.withdrawal_payment_confirmations WHERE request_id=p_request_id)');
 EXECUTE d;
END $patch$;

CREATE OR REPLACE FUNCTION public.admin_approve_gem_withdrawal(p_request_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.gem_withdrawal_requests%rowtype;v_usd numeric;v_coins integer;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM famo_private.lock_withdrawal_request(p_request_id);
 SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 IF r.status<>'pending' THEN RAISE EXCEPTION 'request_not_pending';END IF;
 IF r.payout_method IS DISTINCT FROM 'recharge_agent' OR r.recharge_agent_id IS NULL THEN RAISE EXCEPTION 'invalid_payout_method';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.recharge_agents WHERE id=r.recharge_agent_id AND is_active) THEN RAISE EXCEPTION 'agent_unavailable';END IF;
 IF EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id) THEN RAISE EXCEPTION 'use_split_withdrawal_approval';END IF;
 -- Preserve the legacy path's existing rates. Commercial rate review is deferred.
 v_usd:=r.gems_requested*0.01;v_coins:=ceil(v_usd/0.0199);
 UPDATE public.gem_withdrawal_requests SET status='approved',payout_usd=v_usd,payout_coins=v_coins,
  processed_at=now(),processed_by=auth.uid() WHERE id=p_request_id;
 INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
 VALUES(r.user_id,'withdrawal_approved',0,'Withdrawal approved; compensation requires confirmed payment',jsonb_build_object('request_id',p_request_id,'actor_id',auth.uid(),'payout_coins',v_coins));
 RETURN jsonb_build_object('success',true,'request_id',p_request_id,'payout_usd',v_usd,'payout_coins',v_coins,'recharge_agent_id',r.recharge_agent_id);
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_confirm_withdrawal_paid(p_request_id bigint,p_admin_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.gem_withdrawal_requests%rowtype;v_owner uuid;v_agent_user uuid;v_agent_profile bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF r.status='paid' THEN RETURN jsonb_build_object('success',true,'replayed',true,'payout_coins',r.payout_coins,'payout_usd',r.payout_usd);END IF;
 PERFORM famo_private.lock_withdrawal_request(p_request_id);
 IF r.status<>'approved' OR r.payout_method IS DISTINCT FROM 'recharge_agent' OR r.recharge_agent_id IS NULL THEN RAISE EXCEPTION 'invalid_request_state_or_method';END IF;
 IF r.agent_paid_status IS DISTINCT FROM 'submitted' THEN RAISE EXCEPTION 'agent_proof_not_submitted';END IF;
 IF r.compensated OR r.compensation_tx_id IS NOT NULL OR EXISTS(SELECT 1 FROM famo_private.withdrawal_payment_confirmations WHERE request_id=p_request_id) THEN RAISE EXCEPTION 'withdrawal_financially_final';END IF;
 IF EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id) THEN RAISE EXCEPTION 'use_split_payment_confirmation';END IF;
 IF r.payout_coins IS NULL OR r.payout_coins<=0 THEN RAISE EXCEPTION 'payout_amount_missing_reapprove_needed';END IF;
 SELECT user_id,profile_id INTO v_agent_user,v_agent_profile FROM public.recharge_agents WHERE id=r.recharge_agent_id AND is_active FOR UPDATE;
 IF NOT FOUND OR v_agent_user IS NULL THEN RAISE EXCEPTION 'agent_unavailable';END IF;
 INSERT INTO famo_private.withdrawal_payment_confirmations(request_id,actor_id,method,agent_user_id,compensation_coins)
 VALUES(p_request_id,auth.uid(),'agent_proof',v_agent_user,r.payout_coins);
 INSERT INTO public.recharge_agent_topups(agent_user_id,agent_profile_id,amount,reason)
 VALUES(v_agent_user,v_agent_profile,r.payout_coins,'Compensation for withdrawal request #'||p_request_id||' ('||r.gems_requested||' gems)');
 UPDATE public.gem_withdrawal_requests SET agent_paid_status='confirmed',compensated=true,compensated_at=now(),
  admin_note=concat_ws(E'\n',nullif(admin_note,''),CASE WHEN nullif(p_admin_note,'') IS NOT NULL THEN '[Admin Confirm]: '||p_admin_note END) WHERE id=p_request_id;
 INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
 VALUES(v_agent_user,'agent_compensation',r.payout_coins,'Compensation for withdrawal #'||p_request_id,
  jsonb_build_object('request_id',p_request_id,'gems',r.gems_requested,'payout_usd',r.payout_usd,'actor_id',auth.uid()));
 PERFORM public.finalize_paid_withdrawal_request(p_request_id);
 RETURN jsonb_build_object('success',true,'payout_coins',r.payout_coins,'payout_usd',r.payout_usd);
END $fn$;

-- Legacy signature remains available to authorized Admins; no caller-supplied minting.
CREATE OR REPLACE FUNCTION public.admin_confirm_withdrawal_paid_and_compensate(p_request_id bigint,p_compensation_coins integer,p_admin_note text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.gem_withdrawal_requests%rowtype;v_owner uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF p_compensation_coins IS NULL OR p_compensation_coins<=0 OR p_compensation_coins IS DISTINCT FROM r.payout_coins THEN RAISE EXCEPTION 'compensation_amount_mismatch';END IF;
 RETURN public.admin_confirm_withdrawal_paid(p_request_id,p_admin_note)::json;
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_update_gem_withdrawal_status(p_request_id bigint,p_new_status text,p_admin_note text DEFAULT NULL,p_payout_usd numeric DEFAULT NULL,p_payout_coins integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.gem_withdrawal_requests%rowtype;v_owner uuid;v_usd numeric;v_coins integer;v_gems_rate numeric;v_coins_rate numeric;v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF p_new_status IS NULL OR p_new_status NOT IN ('approved','rejected','paid') THEN RAISE EXCEPTION 'invalid_status';END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF r.status='paid' AND p_new_status='paid' THEN RETURN jsonb_build_object('success',true,'replayed',true,'id',r.id,'status','paid');END IF;
 IF p_new_status='rejected' THEN
  v_result:=public.admin_reset_gem_withdrawal_request(p_request_id,p_admin_note);
  RETURN v_result||jsonb_build_object('id',p_request_id);
 END IF;
 PERFORM famo_private.lock_withdrawal_request(p_request_id);
 v_usd:=coalesce(p_payout_usd,r.payout_usd);v_coins:=coalesce(p_payout_coins,r.payout_coins);
 IF p_new_status='approved' THEN
  IF r.status<>'pending' THEN RAISE EXCEPTION 'request_not_pending';END IF;
  IF v_usd IS NULL OR v_coins IS NULL THEN
   SELECT value::numeric INTO v_gems_rate FROM public.app_settings WHERE key='withdrawal_gems_to_usd_rate';
   SELECT value::numeric INTO v_coins_rate FROM public.app_settings WHERE key='withdrawal_usd_to_coins_rate';
   v_usd:=coalesce(v_usd,r.gems_requested*coalesce(v_gems_rate,0.01));
   v_coins:=coalesce(v_coins,round(v_usd*coalesce(v_coins_rate,100))::integer);
  END IF;
 ELSIF r.status<>'approved' THEN RAISE EXCEPTION 'withdrawal_not_approved';
 END IF;
 IF v_usd<0 OR v_coins<0 THEN RAISE EXCEPTION 'invalid_payout_amount';END IF;
 UPDATE public.gem_withdrawal_requests SET admin_note=coalesce(p_admin_note,admin_note),payout_usd=v_usd,payout_coins=v_coins,
  processed_at=now(),processed_by=auth.uid() WHERE id=p_request_id;
 IF p_new_status='paid' THEN
  -- Preserve this UI path's existing manual-payment semantics: no Agent compensation.
  -- Audit the explicit Admin confirmation, then settle actual funding atomically.
  INSERT INTO famo_private.withdrawal_payment_confirmations(request_id,actor_id,method) VALUES(p_request_id,auth.uid(),'admin_manual');
  PERFORM public.finalize_paid_withdrawal_request(p_request_id);
 ELSE
  UPDATE public.gem_withdrawal_requests SET status='approved' WHERE id=p_request_id;
 END IF;
 RETURN jsonb_build_object('success',true,'id',p_request_id,'status',p_new_status,'payout_usd',v_usd,'payout_coins',v_coins);
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_reject_withdrawal_payment(p_request_id bigint,p_admin_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM famo_private.lock_withdrawal_request(p_request_id);
 UPDATE public.gem_withdrawal_requests SET agent_paid_status='rejected_by_admin',
  admin_note=concat_ws(E'\n',nullif(admin_note,''),CASE WHEN nullif(p_admin_note,'') IS NOT NULL THEN '[Proof Rejected]: '||p_admin_note END),
  processed_at=now(),processed_by=auth.uid() WHERE id=p_request_id;
 RETURN jsonb_build_object('success',true);
END $fn$;

REVOKE ALL ON FUNCTION public.admin_approve_gem_withdrawal(bigint),public.admin_confirm_withdrawal_paid(bigint,text),
 public.admin_confirm_withdrawal_paid_and_compensate(bigint,integer,text),public.admin_update_gem_withdrawal_status(bigint,text,text,numeric,integer),
 public.admin_reject_withdrawal_payment(bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_gem_withdrawal(bigint),public.admin_confirm_withdrawal_paid(bigint,text),
 public.admin_confirm_withdrawal_paid_and_compensate(bigint,integer,text),public.admin_update_gem_withdrawal_status(bigint,text,text,numeric,integer),
 public.admin_reject_withdrawal_payment(bigint,text) TO authenticated;

-- Neither overload has a current frontend/Edge caller. The JSON overload uses
-- statuses rejected by the live CHECK constraint; the text overload bypasses
-- Admin payment confirmation/funding finality. Keep history/definitions, but
-- do not expose these obsolete financial-state writers to browser roles.
REVOKE ALL ON FUNCTION public.recharge_agent_mark_withdrawal_paid(bigint,jsonb),
 public.recharge_agent_mark_withdrawal_paid(bigint,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.recharge_agent_submit_withdrawal_payment(p_request_id bigint,p_proof_url text,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.gem_withdrawal_requests%rowtype;v_owner uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF nullif(btrim(p_proof_url),'') IS NULL THEN RAISE EXCEPTION 'payment_proof_required';END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF r.payout_method IS DISTINCT FROM 'recharge_agent' OR NOT EXISTS(
  SELECT 1 FROM public.recharge_agents WHERE id=r.recharge_agent_id AND user_id=auth.uid() AND is_active
 ) THEN RAISE EXCEPTION 'not_assigned_to_you' USING ERRCODE='42501';END IF;
 IF r.status<>'approved' OR r.paid_at IS NOT NULL OR r.compensated THEN RAISE EXCEPTION 'withdrawal_not_approved';END IF;
 IF NOT EXISTS(SELECT 1 FROM famo_private.withdrawal_funding f WHERE f.request_id=r.id AND f.state='reserved'
  AND f.amount=r.gems_requested AND f.user_id=r.user_id AND f.cycle_id IS NOT DISTINCT FROM r.cycle_id) THEN RAISE EXCEPTION 'withdrawal_funding_review_required';END IF;
 IF EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=r.id) THEN RAISE EXCEPTION 'use_split_payment_proof';END IF;
 -- A submitted proof is not a financially final Paid request.
 UPDATE public.gem_withdrawal_requests SET agent_paid_status='submitted',paid_proof_url=p_proof_url,
  paid_proof_note=coalesce(p_note,''),paid_marked_at=now(),paid_marked_by=auth.uid() WHERE id=r.id;
 RETURN jsonb_build_object('success',true,'status','approved','agent_paid_status','submitted');
END $fn$;
REVOKE ALL ON FUNCTION public.recharge_agent_submit_withdrawal_payment(bigint,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.recharge_agent_submit_withdrawal_payment(bigint,text,text) TO authenticated;
COMMIT;

-- Approved: partial requests do not close a Cycle; actual holds settle exactly once.
-- No historical financial rows are rewritten. Unclassified legacy funding fails closed.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE famo_private.withdrawal_settlements (
 request_id bigint PRIMARY KEY, user_id uuid NOT NULL, amount integer NOT NULL CHECK(amount>0),
 source text NOT NULL CHECK(source IN ('cycle','wallet_hold','wallet_debit')),
 cycle_id bigint, actor_id uuid NOT NULL, settled_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE famo_private.withdrawal_cycle_settlements (
 cycle_id bigint PRIMARY KEY, snapshot_id bigint NOT NULL, amount integer NOT NULL CHECK(amount>0),
 hold_sources jsonb NOT NULL, actor_id uuid NOT NULL, settled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE famo_private.withdrawal_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.withdrawal_cycle_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.withdrawal_settlements,famo_private.withdrawal_cycle_settlements FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.finalize_paid_withdrawal_request(p_request_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid();v_owner uuid;v_req public.gem_withdrawal_requests%rowtype;
 v_source famo_private.withdrawal_funding%rowtype;v_cycle public.agency_withdrawal_cycles%rowtype;
 v_total bigint;v_snapshot public.agency_earnings_snapshots%rowtype;v_sources jsonb;v_entry record;
 v_hold integer;v_snapshot_count integer;
BEGIN
 IF v_actor IS NULL OR NOT coalesce(public.is_admin(v_actor),false) THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
 END IF;
 SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id=p_request_id;
 PERFORM 1 FROM public.profiles WHERE id=v_owner FOR UPDATE;
 SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found';END IF;
 IF EXISTS(SELECT 1 FROM famo_private.withdrawal_settlements WHERE request_id=p_request_id) THEN RETURN;END IF;
 -- Existing final rows are historical evidence, never an instruction to replay settlement.
 IF v_req.status='paid' OR v_req.paid_at IS NOT NULL THEN RETURN;END IF;
 IF v_req.status<>'approved' THEN RAISE EXCEPTION 'withdrawal_not_approved';END IF;
 SELECT * INTO v_source FROM famo_private.withdrawal_funding WHERE request_id=p_request_id FOR UPDATE;
 IF NOT FOUND OR v_source.state<>'reserved' OR v_source.user_id IS DISTINCT FROM v_req.user_id
  OR v_source.amount<>v_req.gems_requested OR v_source.cycle_id IS DISTINCT FROM v_req.cycle_id THEN
  RAISE EXCEPTION 'withdrawal_funding_review_required';
 END IF;
 -- A public RPC invocation is not proof of payment. Each split must already be confirmed.
 IF NOT EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id)
  OR EXISTS(SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id=p_request_id AND (status<>'paid' OR paid_at IS NULL))
  OR (SELECT sum(gems_amount) FROM public.gem_withdrawal_splits WHERE request_id=p_request_id)<>v_source.amount THEN
  RAISE EXCEPTION 'withdrawal_payment_not_confirmed';
 END IF;
 IF v_source.source='cycle' THEN
  SELECT * INTO v_cycle FROM public.agency_withdrawal_cycles WHERE id=v_source.cycle_id FOR UPDATE;
  IF NOT FOUND OR v_cycle.status<>'open' OR v_cycle.agency_user_id IS DISTINCT FROM v_owner OR v_cycle.locked_gems<=0 THEN
   RAISE EXCEPTION 'cycle_not_open';
  END IF;
 ELSIF v_source.source='wallet_hold' THEN
  SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id=v_owner FOR UPDATE;
  IF NOT FOUND OR coalesce(v_hold,0)<v_source.amount THEN RAISE EXCEPTION 'withdrawal_hold_mismatch';END IF;
  UPDATE public.wallets SET gems_on_hold=gems_on_hold-v_source.amount,updated_at=now() WHERE user_id=v_owner;
 END IF;
 INSERT INTO famo_private.withdrawal_settlements(request_id,user_id,amount,source,cycle_id,actor_id)
 VALUES(p_request_id,v_owner,v_source.amount,v_source.source,v_source.cycle_id,v_actor);
 UPDATE famo_private.withdrawal_funding SET state='settled' WHERE request_id=p_request_id;
 UPDATE public.gem_withdrawal_requests SET status='paid',paid_at=now(),processed_at=now(),processed_by=v_actor WHERE id=p_request_id;
 INSERT INTO public.wallet_events(user_id,event_type,gems_delta,description,meta)
 VALUES(v_owner,'withdrawal_settled',0,'Withdrawal funding settled once',jsonb_build_object('request_id',p_request_id,'source',v_source.source,'amount',v_source.amount,'actor_id',v_actor));
 IF v_source.source<>'cycle' THEN RETURN;END IF;

 SELECT coalesce(sum(gems_requested),0) INTO v_total FROM public.gem_withdrawal_requests WHERE cycle_id=v_cycle.id AND status='paid';
 IF v_total>v_cycle.locked_gems THEN RAISE EXCEPTION 'cycle_settlement_exceeds_funding';END IF;
 IF v_total<v_cycle.locked_gems THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM famo_private.withdrawal_cycle_settlements WHERE cycle_id=v_cycle.id) THEN
  RAISE EXCEPTION 'cycle_already_settled';
 END IF;
 -- Match the snapshot created in the Cycle-opening transaction, not a later report.
 SELECT count(*) INTO v_snapshot_count FROM public.agency_earnings_snapshots
 WHERE agency_user_id=v_owner AND cycle_month=v_cycle.cycle_month AND created_at=v_cycle.opened_at AND created_by=v_cycle.opened_by;
 IF v_snapshot_count<>1 THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
 SELECT * INTO v_snapshot FROM public.agency_earnings_snapshots
 WHERE agency_user_id=v_owner AND cycle_month=v_cycle.cycle_month AND created_at=v_cycle.opened_at AND created_by=v_cycle.opened_by;
 IF jsonb_typeof(v_snapshot.snapshot_json->'by_user') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
 IF v_snapshot.snapshot_json->'totals' ? 'locked_total_gems' THEN
  -- agent_open_withdrawal_cycle collected the entire hold into the agency owner's wallet.
  IF (v_snapshot.snapshot_json#>>'{totals,locked_total_gems}')::bigint<>v_cycle.locked_gems THEN RAISE EXCEPTION 'cycle_snapshot_amount_mismatch';END IF;
  v_sources:=jsonb_build_array(jsonb_build_object('user_id',v_owner,'amount',v_cycle.locked_gems));
 ELSE
  -- Admin and modern Cycle openers retain the hold in each original member wallet.
  SELECT jsonb_agg(jsonb_build_object('user_id',e->>'user_id','amount',coalesce(e->>'withdrawable_gems',e->>'locked_gems')::integer))
  INTO v_sources FROM jsonb_array_elements(v_snapshot.snapshot_json->'by_user') e;
 END IF;
 IF v_sources IS NULL OR EXISTS(SELECT 1 FROM jsonb_to_recordset(v_sources) AS s(user_id uuid,amount integer) WHERE user_id IS NULL OR amount IS NULL OR amount<0)
  OR (SELECT sum(amount) FROM jsonb_to_recordset(v_sources) AS s(user_id uuid,amount integer))<>v_cycle.locked_gems THEN
  RAISE EXCEPTION 'cycle_snapshot_amount_mismatch';
 END IF;
 -- Deterministic wallet order; check exact actual hold, never silently clamp to zero.
 FOR v_entry IN SELECT user_id,sum(amount)::integer AS amount FROM jsonb_to_recordset(v_sources) AS s(user_id uuid,amount integer) GROUP BY user_id ORDER BY user_id LOOP
  IF v_entry.amount=0 THEN CONTINUE;END IF;
  SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id=v_entry.user_id FOR UPDATE;
  IF NOT FOUND OR coalesce(v_hold,0)<v_entry.amount THEN RAISE EXCEPTION 'cycle_hold_mismatch';END IF;
  UPDATE public.wallets SET gems_on_hold=gems_on_hold-v_entry.amount,updated_at=now() WHERE user_id=v_entry.user_id;
  INSERT INTO public.wallet_events(user_id,event_type,gems_delta,description,meta)
  VALUES(v_entry.user_id,'cycle_hold_settled',0,'Fully paid Cycle hold settled once',jsonb_build_object('cycle_id',v_cycle.id,'hold_amount',v_entry.amount,'actor_id',v_actor));
 END LOOP;
 INSERT INTO famo_private.withdrawal_cycle_settlements(cycle_id,snapshot_id,amount,hold_sources,actor_id)
 VALUES(v_cycle.id,v_snapshot.id,v_cycle.locked_gems,v_sources,v_actor);
 UPDATE public.agency_withdrawal_cycles SET status='closed' WHERE id=v_cycle.id;
END $fn$;
REVOKE ALL ON FUNCTION public.finalize_paid_withdrawal_request(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finalize_paid_withdrawal_request(bigint) TO authenticated;
COMMIT;

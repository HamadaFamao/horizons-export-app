-- Approved 20% first-gift correction, future gifts only. Existing balances are copied, not recomputed.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.agency_withdrawal_cycles IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE famo_private.agency_cycle_funding (
 cycle_id bigint PRIMARY KEY,baseline_gems integer NOT NULL CHECK(baseline_gems>=0),
 source text NOT NULL CHECK(source IN ('wallet_hold','legacy_cycle','empty')),
 hold_sources jsonb NOT NULL,snapshot_id bigint,captured_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE famo_private.agency_gift_commissions (
 sent_gift_id bigint PRIMARY KEY,cycle_id bigint NOT NULL,agency_user_id uuid NOT NULL,
 gems integer NOT NULL CHECK(gems>=0),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE famo_private.agency_cycle_funding ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.agency_gift_commissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.agency_cycle_funding,famo_private.agency_gift_commissions FROM PUBLIC,anon,authenticated;
CREATE FUNCTION famo_private.capture_agency_cycle_funding(p_cycle_id bigint,p_allow_legacy boolean DEFAULT false)
RETURNS famo_private.agency_cycle_funding LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE c public.agency_withdrawal_cycles%rowtype;f famo_private.agency_cycle_funding%rowtype;
 s public.agency_earnings_snapshots%rowtype;v_count integer;v_sources jsonb:='[]';v_source text:='empty';
BEGIN
 SELECT * INTO c FROM public.agency_withdrawal_cycles WHERE id=p_cycle_id FOR UPDATE;
 IF NOT FOUND OR c.locked_gems<0 THEN RAISE EXCEPTION 'cycle_funding_invalid';END IF;
 SELECT * INTO f FROM famo_private.agency_cycle_funding WHERE cycle_id=p_cycle_id;
 IF FOUND THEN RETURN f;END IF;
 IF c.locked_gems>0 THEN
  SELECT count(*) INTO v_count FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month;
  IF (SELECT count(*) FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month AND created_at=c.opened_at AND created_by=c.opened_by)>1 THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
  SELECT * INTO s FROM public.agency_earnings_snapshots WHERE agency_user_id=c.agency_user_id AND cycle_month=c.cycle_month AND created_at=c.opened_at AND created_by=c.opened_by;
  IF s.id IS NULL AND p_allow_legacy AND v_count=0 THEN
   -- Preserve the actual existing Cycle balance. No wallet credit or guessed historical hold.
   v_source:='legacy_cycle';
  ELSE
   IF s.id IS NULL OR jsonb_typeof(s.snapshot_json->'by_user') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'cycle_snapshot_review_required';END IF;
   IF s.snapshot_json->'totals' ? 'locked_total_gems' THEN
    v_sources:=jsonb_build_array(jsonb_build_object('user_id',c.agency_user_id,'amount',(s.snapshot_json#>>'{totals,locked_total_gems}')::integer));
   ELSE
    SELECT jsonb_agg(jsonb_build_object('user_id',e->>'user_id','amount',coalesce(e->>'withdrawable_gems',e->>'locked_gems')::integer)) INTO v_sources FROM jsonb_array_elements(s.snapshot_json->'by_user') e;
   END IF;
   IF v_sources IS NULL OR EXISTS(SELECT 1 FROM jsonb_to_recordset(v_sources) AS h(user_id uuid,amount integer) WHERE user_id IS NULL OR amount IS NULL OR amount<0)
    OR (SELECT sum(amount) FROM jsonb_to_recordset(v_sources) AS h(user_id uuid,amount integer))<>c.locked_gems THEN RAISE EXCEPTION 'cycle_snapshot_amount_mismatch';END IF;
   v_source:='wallet_hold';
  END IF;
 END IF;
 INSERT INTO famo_private.agency_cycle_funding(cycle_id,baseline_gems,source,hold_sources,snapshot_id)
 VALUES(c.id,c.locked_gems,v_source,v_sources,CASE WHEN v_source='wallet_hold' THEN s.id END) RETURNING * INTO f;
 RETURN f;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.capture_agency_cycle_funding(bigint,boolean) FROM PUBLIC,anon,authenticated;
DO $baseline$ DECLARE c record;BEGIN
 FOR c IN SELECT id FROM public.agency_withdrawal_cycles WHERE status='open' ORDER BY id LOOP
  PERFORM famo_private.capture_agency_cycle_funding(c.id,true);
 END LOOP;
END $baseline$;

CREATE OR REPLACE FUNCTION public.trg_record_agency_gift_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_owner uuid;v_method text;v_share integer:=round(coalesce(NEW.gems_awarded,0)*0.20);v_cycle bigint;
BEGIN
 IF coalesce(NEW.gems_awarded,0)<=0 THEN RETURN NEW;END IF;
 IF EXISTS(SELECT 1 FROM famo_private.agency_gift_commissions WHERE sent_gift_id=NEW.id) THEN RETURN NEW;END IF;
 SELECT a.owner_user_id,m.withdrawal_method INTO v_owner,v_method
 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id
 WHERE m.user_id=NEW.recipient_id AND m.left_at IS NULL AND m.joined_at<=NEW.created_at LIMIT 1;
 IF v_owner IS NULL OR v_owner=NEW.recipient_id THEN RETURN NEW;END IF;
 INSERT INTO public.agency_withdrawal_cycles(agency_user_id,cycle_month,locked_gems,locked_usd,agent_earned_gems,agent_earned_usd,members_gems,opened_by,opened_at,status)
 VALUES(v_owner,date_trunc('month',NEW.created_at)::date,0,0,0,0,0,v_owner,now(),'open')
 ON CONFLICT(agency_user_id,cycle_month) WHERE status='open' DO NOTHING RETURNING id INTO v_cycle;
 IF v_cycle IS NULL THEN
  SELECT id INTO v_cycle FROM public.agency_withdrawal_cycles WHERE agency_user_id=v_owner AND cycle_month=date_trunc('month',NEW.created_at)::date AND status='open' FOR UPDATE;
 END IF;
 IF v_cycle IS NULL THEN RAISE EXCEPTION 'agency_cycle_unavailable';END IF;
 PERFORM famo_private.capture_agency_cycle_funding(v_cycle);
 INSERT INTO famo_private.agency_gift_commissions(sent_gift_id,cycle_id,agency_user_id,gems) VALUES(NEW.id,v_cycle,v_owner,v_share) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NEW;END IF;
 UPDATE public.agency_withdrawal_cycles SET
  agent_earned_gems=coalesce(agent_earned_gems,0)+v_share,
  agent_earned_usd=coalesce(agent_earned_usd,0)+v_share*0.0005,
  locked_gems=locked_gems+v_share,locked_usd=coalesce(locked_usd,0)+v_share*0.0005,
  members_gems=coalesce(members_gems,0)+CASE WHEN v_method='agent' OR v_method IS NULL THEN NEW.gems_awarded ELSE 0 END
 WHERE id=v_cycle;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.trg_record_agency_gift_event() FROM PUBLIC,anon,authenticated;

-- Commission balances have no wallet hold to release. Snapshot stays optional in the audit.
ALTER TABLE famo_private.withdrawal_cycle_settlements ALTER COLUMN snapshot_id DROP NOT NULL;
DO $finalizer$
DECLARE v_definition text;v_start integer;v_end integer;v_replacement text;
BEGIN
 SELECT pg_get_functiondef('public.finalize_paid_withdrawal_request(bigint)'::regprocedure) INTO v_definition;
 v_start:=strpos(v_definition,'-- Match the snapshot created');v_end:=strpos(v_definition,'-- Deterministic wallet order');
 IF v_start=0 OR v_end<=v_start THEN RAISE EXCEPTION 'unexpected_withdrawal_finalizer_definition';END IF;
 v_replacement:=$replacement$
 PERFORM famo_private.capture_agency_cycle_funding(v_cycle.id);
 SELECT f.hold_sources,f.snapshot_id INTO v_sources,v_snapshot.id FROM famo_private.agency_cycle_funding f WHERE f.cycle_id=v_cycle.id;
 IF (SELECT f.baseline_gems+coalesce((SELECT sum(g.gems) FROM famo_private.agency_gift_commissions g WHERE g.cycle_id=f.cycle_id),0) FROM famo_private.agency_cycle_funding f WHERE f.cycle_id=v_cycle.id)<>v_cycle.locked_gems THEN
  RAISE EXCEPTION 'cycle_funding_source_mismatch';
 END IF;
 $replacement$;
 EXECUTE substring(v_definition FROM 1 FOR v_start-1)||v_replacement||substring(v_definition FROM v_end);
END $finalizer$;
COMMIT;

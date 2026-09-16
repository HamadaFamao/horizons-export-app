-- Bounded, user-authorized legacy reconciliation. NOT a general game RPC.
-- Excludes funded Race 1a56cca5-06d5-4ec1-9689-150952ebb112: evidence ambiguous.
-- Preserves every participant/history row. No wallet write, prize or refund.
BEGIN;
SET LOCAL lock_timeout='3s';
LOCK TABLE public.room_trivia_sessions,public.room_trivia_players,
 public.room_ludo_sessions,public.room_ludo_players,
 public.room_race_sessions,public.room_race_players IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $reconcile$
DECLARE r record;v_before jsonb;v_after jsonb;v_count integer;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('trivia','38413cb4-33ca-4da9-949e-3a1679df16a8'::uuid,'active',0,1),
  ('ludo','7ac3ba40-7d24-4df6-a7af-c09dcb341d9d'::uuid,'waiting',100,0),
  ('ludo','29f4dc63-0352-4422-b635-e006757cbf65'::uuid,'waiting',100,0),
  ('race','3ba53859-0b22-4593-919e-7c42367715fe'::uuid,'waiting',100,0)
 ) AS x(game,id,expected_status,expected_price,expected_players) LOOP
  EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE','room_'||r.game||'_sessions') INTO v_before USING r.id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'legacy_session_missing: %',r.id;END IF;
  IF v_before->>'status'=(CASE WHEN r.game='trivia' THEN 'finished' ELSE 'cancelled' END)
    AND EXISTS(SELECT 1 FROM public.audit_log WHERE entity_id=r.id::text
     AND action='phase_a_legacy_no_funds_reconciliation' AND new_value->>'status'=v_before->>'status') THEN CONTINUE;END IF;
  IF v_before->>'status' IS DISTINCT FROM r.expected_status OR (v_before->>'entry_cost')::int IS DISTINCT FROM r.expected_price
     OR v_before->>'winner_id' IS NOT NULL OR coalesce((v_before->>'winner_coins')::int,0)<>0
     OR v_before->>'finished_at' IS NOT NULL OR v_before->>'started_at' IS NOT NULL THEN
   RAISE EXCEPTION 'legacy_session_changed_review_required: %',r.id;
  END IF;
  EXECUTE format('SELECT count(*) FROM public.%I WHERE session_id=$1','room_'||r.game||'_players') INTO v_count USING r.id;
  IF v_count<>r.expected_players THEN RAISE EXCEPTION 'legacy_roster_changed_review_required: %',r.id;END IF;
  IF EXISTS(SELECT 1 FROM public.wallet_events WHERE meta::text LIKE '%'||r.id::text||'%' OR description LIKE '%'||r.id::text||'%') THEN
   RAISE EXCEPTION 'legacy_financial_evidence_changed_review_required: %',r.id;
  END IF;
  -- An empty waiting game has no current participant to refund. The sole
  -- nonempty game is free (zero entry / zero prize); do not invent a payment.
  IF r.game='trivia' THEN
   -- Trivia's existing schema uses finished for cancellation too. Retain it.
   UPDATE public.room_trivia_sessions SET status='finished',finished_at=clock_timestamp()
    WHERE id=r.id RETURNING to_jsonb(room_trivia_sessions.*) INTO v_after;
  ELSE
   EXECUTE format('UPDATE public.%I SET status=''cancelled'',cancelled_at=clock_timestamp() WHERE id=$1 RETURNING to_jsonb(%I.*)',
    'room_'||r.game||'_sessions','room_'||r.game||'_sessions') INTO v_after USING r.id;
  END IF;
  INSERT INTO public.audit_log(entity_type,entity_id,action,old_value,new_value,reason)
   VALUES('room_'||r.game||'_session',r.id::text,'phase_a_legacy_no_funds_reconciliation',v_before,v_after,
    'User-authorized Phase A legacy lifecycle reconciliation: free Trivia or empty unstarted game. No balance change, prize, refund or deletion. Funded ambiguous Race excluded.');
 END LOOP;
END $reconcile$;
COMMIT;

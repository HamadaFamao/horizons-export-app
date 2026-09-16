-- Final permission cutover review unit. Deploy only with all approved RPC callers and gate tests.
BEGIN;
SET LOCAL lock_timeout='5s';
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON
 public.wallets,public.agency_withdrawal_cycles,public.agency_earnings_snapshots,public.agency_gift_events,
 public.gem_withdrawal_requests,public.gem_withdrawal_splits,public.recharge_agent_payout_batches,
 public.gem_to_coin_conversions,public.agency_memberships
 FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.v_user_profile_with_wallet FROM PUBLIC,anon,authenticated;
DO $columns$ DECLARE c record;BEGIN
 FOR c IN SELECT table_schema,table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND table_name IN (
  'wallets','agency_withdrawal_cycles','agency_earnings_snapshots','agency_gift_events','gem_withdrawal_requests',
  'gem_withdrawal_splits','recharge_agent_payout_batches','gem_to_coin_conversions','agency_memberships','v_user_profile_with_wallet') LOOP
  EXECUTE format('REVOKE INSERT (%I), UPDATE (%I), REFERENCES (%I) ON %I.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,c.table_schema,c.table_name);
 END LOOP;
END $columns$;
-- Preserve existing UI preference updates and authorized Admin removal; existing RLS still applies.
GRANT UPDATE(withdrawal_method,withdrawal_note,left_at) ON public.agency_memberships TO authenticated;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gem_withdrawal_splits ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_withdrawal_split_read ON public.gem_withdrawal_splits FOR SELECT TO authenticated USING(
 coalesce(public.is_admin(auth.uid()),false)
 OR EXISTS(SELECT 1 FROM public.gem_withdrawal_requests r WHERE r.id=request_id AND r.user_id=auth.uid())
 OR EXISTS(SELECT 1 FROM public.recharge_agents a WHERE a.id=recharge_agent_id AND a.user_id=auth.uid())
);
GRANT SELECT ON public.gem_withdrawal_splits TO authenticated;
COMMIT;

-- RLS protects rows, not TRUNCATE. Retain existing SELECT and legitimate
-- row-level write policies; no history or balances are changed by this migration.
BEGIN;
SET LOCAL lock_timeout='5s';
REVOKE TRUNCATE,REFERENCES,TRIGGER ON
 public.profiles,public.app_settings,public.wallet_events,public.balance_audit,
 public.audit_log,public.admin_audit_log,public.cycle_state_changes,
 public.withdrawal_history,public.member_removal_audit,
 public.recharge_agents,public.agencies,public.agency_referrals,
 public.agency_referral_earnings,public.agency_member_monthly_gems,
 public.agency_withdrawal_overrides,public.gem_conversions
 FROM PUBLIC,anon,authenticated;
DO $acl$ DECLARE c record;BEGIN
 FOR c IN SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'
 AND table_name IN('profiles','app_settings','wallet_events','balance_audit','audit_log','admin_audit_log',
 'cycle_state_changes','withdrawal_history','member_removal_audit','recharge_agents','agencies',
 'agency_referrals','agency_referral_earnings','agency_member_monthly_gems','agency_withdrawal_overrides','gem_conversions') LOOP
  EXECUTE format('REVOKE REFERENCES (%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.table_name);
 END LOOP;
END $acl$;
COMMIT;

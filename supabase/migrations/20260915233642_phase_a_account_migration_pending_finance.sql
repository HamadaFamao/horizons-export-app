-- Account migration is rare and privileged. Fail fast while any relevant writer
-- is running; never wait holding half a financial lock set. These transaction
-- locks also prevent a new pending obligation appearing between check and merge.
-- No balances, historical commissions or existing requests are rewritten here.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER FUNCTION public.admin_migrate_account(uuid,uuid,uuid,text,text,text,text,text,text,text,text)
 SET SCHEMA famo_private;
REVOKE ALL ON FUNCTION famo_private.admin_migrate_account(uuid,uuid,uuid,text,text,text,text,text,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION famo_private.account_pending_finance(p_users uuid[]) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_reasons text[]:='{}';v_game text;v_pending boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM public.wallets WHERE user_id=ANY(p_users) AND coalesce(gems_on_hold,0)<>0) THEN
  v_reasons:=array_append(v_reasons,'held_funds');
 END IF;
 IF EXISTS(SELECT 1 FROM famo_private.withdrawal_funding WHERE user_id=ANY(p_users) AND state='reserved') THEN
  v_reasons:=array_append(v_reasons,'reserved_withdrawal');
 END IF;
 IF EXISTS(SELECT 1 FROM public.gem_withdrawal_requests r WHERE
   (r.user_id=ANY(p_users) OR r.paid_by_recharge_agent_user_id=ANY(p_users)
    OR r.recharge_agent_id IN(SELECT id FROM public.recharge_agents WHERE user_id=ANY(p_users))
    OR EXISTS(SELECT 1 FROM public.gem_withdrawal_splits s JOIN public.recharge_agents a ON a.id=s.recharge_agent_id
              WHERE s.request_id=r.id AND a.user_id=ANY(p_users)))
   AND (r.status IN('pending','approved') OR r.agent_paid_status='submitted')) THEN
  v_reasons:=array_append(v_reasons,'pending_withdrawal_or_agent_payment');
 END IF;
 IF EXISTS(SELECT 1 FROM public.agency_withdrawal_cycles WHERE agency_user_id=ANY(p_users)
    AND status='open' AND coalesce(locked_gems,0)>0) THEN
  v_reasons:=array_append(v_reasons,'unsettled_agency_cycle');
 END IF;
 IF EXISTS(SELECT 1 FROM public.agency_member_monthly_gems m JOIN public.agencies a ON a.id=m.agency_id
    WHERE (m.member_user_id=ANY(p_users) OR a.owner_user_id=ANY(p_users))
    AND m.status IN('pending','carried') AND m.total_gems>0) THEN
  v_reasons:=array_append(v_reasons,'unsettled_member_earnings');
 END IF;
 IF EXISTS(SELECT 1 FROM public.recharge_package_purchases WHERE agent_user_id=ANY(p_users)
    AND coalesce(status,'') NOT IN('completed','paid','failed','cancelled','refunded')) THEN
  v_reasons:=array_append(v_reasons,'pending_recharge');
 END IF;
 IF EXISTS(SELECT 1 FROM public.recharge_agent_payout_batches WHERE recharge_agent_user_id=ANY(p_users)
    AND coalesce(status,'') NOT IN('paid','completed','finalized','cancelled','rejected')) THEN
  v_reasons:=array_append(v_reasons,'pending_agent_batch');
 END IF;
 FOREACH v_game IN ARRAY ARRAY['spin','trivia','ludo','race'] LOOP
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I s WHERE s.status IN (''waiting'',''active'',''playing'',''spinning'',''legacy_manual_review'')
    AND (s.created_by=ANY($1) OR EXISTS(SELECT 1 FROM public.%I p WHERE p.session_id=s.id AND p.user_id=ANY($1))))',
    'room_'||v_game||'_sessions','room_'||v_game||'_players') INTO v_pending USING p_users;
  IF v_pending THEN v_reasons:=array_append(v_reasons,'pending_'||v_game);END IF;
 END LOOP;
 RETURN v_reasons;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.account_pending_finance(uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.admin_migrate_account(p_old_user_id uuid,p_new_user_id uuid,p_caller_id uuid,
 p_caller_email text,p_caller_name text,p_ip_address text,p_user_agent text,p_old_user_email text,
 p_old_user_name text,p_new_user_email text,p_new_user_name text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_reasons text[];
BEGIN
 IF p_old_user_id IS NULL OR p_new_user_id IS NULL OR p_old_user_id=p_new_user_id THEN
  RETURN jsonb_build_object('success',false,'error','Choose two different accounts.');
 END IF;
 -- Keep the existing service-only Edge authorization contract. No new public
 -- endpoint or trust in browser-supplied roles/caller IDs is introduced.
 BEGIN
  LOCK TABLE public.profiles,public.wallets,public.recharge_agents,
   public.gem_withdrawal_requests,public.gem_withdrawal_splits,
   public.recharge_agent_payout_batches,public.recharge_package_purchases,
   public.agencies,public.agency_memberships,public.agency_member_monthly_gems,
   public.agency_withdrawal_cycles,public.agency_earnings_snapshots,
   famo_private.withdrawal_funding,
   public.room_spin_sessions,public.room_spin_players,
   public.room_trivia_sessions,public.room_trivia_players,
   public.room_ludo_sessions,public.room_ludo_players,
   public.room_race_sessions,public.room_race_players
   IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  v_reasons:=famo_private.account_pending_finance(ARRAY[p_old_user_id,p_new_user_id]);
  IF cardinality(v_reasons)>0 THEN
   RETURN jsonb_build_object('success',false,'code','account_migration_pending_finance',
    'error','Account migration is temporarily unavailable. Complete pending financial transactions for both accounts, then try again.',
    'reasons',to_jsonb(v_reasons));
  END IF;
  RETURN famo_private.admin_migrate_account(p_old_user_id,p_new_user_id,p_caller_id,p_caller_email,p_caller_name,
   p_ip_address,p_user_agent,p_old_user_email,p_old_user_name,p_new_user_email,p_new_user_name);
 EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
  RETURN jsonb_build_object('success',false,'code','account_migration_finance_busy',
   'error','Financial transactions are being processed. Please try account migration again shortly.');
 END;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_migrate_account(uuid,uuid,uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_migrate_account(uuid,uuid,uuid,text,text,text,text,text,text,text,text) TO service_role;
COMMIT;

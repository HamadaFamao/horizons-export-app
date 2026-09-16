-- Approved Production gate. Every potentially mutating test is a rolled-back
-- subtransaction. Only session-local temporary results survive. Sequences may
-- advance; no financial, entitlement, message or audit test rows are committed.
SET lock_timeout='3s';
SET statement_timeout='45s';
CREATE TEMP TABLE phase_a_gate_results(result jsonb);
DO $gate$
DECLARE u uuid; a uuid; agent uuid; up bigint; ap bigint; cmd text; r jsonb;
 checks jsonb:='[]'; before_wallet jsonb; before_profile jsonb; n bigint; base integer;
 rid uuid:='1a56cca5-06d5-4ec1-9689-150952ebb112';
 owner_id uuid:='9a74a93d-1aa2-4426-86d8-bdc20974cc8e';
BEGIN
 SELECT p.id,p.profile_id INTO u,up FROM public.profiles p JOIN public.wallets w ON w.user_id=p.id
 WHERE NOT coalesce(public.is_admin(p.id),false) AND p.staff_role IS NULL
 AND NOT coalesce(p.isadmin,false) AND p.admin_role IS NULL AND p.id<>owner_id LIMIT 1;
 SELECT id INTO a FROM public.profiles WHERE isadmin=true OR staff_role='manager' LIMIT 1;
 SELECT ra.user_id,p.profile_id INTO agent,ap FROM public.recharge_agents ra JOIN public.profiles p ON p.id=ra.user_id WHERE ra.is_active LIMIT 1;
 IF u IS NULL OR a IS NULL OR agent IS NULL THEN RAISE EXCEPTION 'gate_fixture_missing';END IF;
 SELECT to_jsonb(w) INTO before_wallet FROM public.wallets w WHERE user_id=u;
 SELECT to_jsonb(p) INTO before_profile FROM public.profiles p WHERE id=u;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 FOREACH cmd IN ARRAY ARRAY[
   format('UPDATE public.wallets SET coins=coins+1 WHERE user_id=%L',u),
   format('UPDATE public.wallets SET gems=gems+1 WHERE user_id=%L',u),
   format('UPDATE public.wallets SET xp=xp+1 WHERE user_id=%L',u),
   format('UPDATE public.profiles SET admin_role=''admin'',isadmin=true WHERE id=%L',u),
   format('SELECT public.admin_add_coins_to_user(%s,1,''gate-forgery'')',up),
   format('SELECT public.add_reward(%L,1,1,''gate'', ''{}''::jsonb)',u),
   format('SELECT public.update_balance_with_audit(%L,1,''gate'',''gate'')',u),
   format('SELECT public.convert_gems_to_coins_test(%L,1)',u),
   format('SELECT public.set_vip_status(%L,1,interval ''1 day'')',u),
   format('SELECT public.activate_vip_plan(%L,1,1)',u),
   format('SELECT public.increment_live_room_pk_score(%L,''A'',1)',rid),
   format('SELECT public.send_gift_secure(1,%L,%L)',a,u),
   format('SELECT public.admin_migrate_account(%L,%L,%L,null,null,null,null,null,null,null,null)',u,a,u)
 ] LOOP
   BEGIN
     SET LOCAL ROLE authenticated;
     EXECUTE cmd;
     RAISE EXCEPTION 'gate_unexpected_authorization: %',cmd;
   EXCEPTION WHEN insufficient_privilege THEN
     checks:=checks||jsonb_build_array(jsonb_build_object('test',split_part(cmd,'(',1),'result','rejected'));
   END;
 END LOOP;
 BEGIN
   SET LOCAL ROLE authenticated;
   r:=public.purchase_recharge_package(1);
   IF r->>'error' IS DISTINCT FROM 'online_purchase_unavailable' THEN RAISE EXCEPTION 'unsafe_purchase_gate';END IF;
   RAISE EXCEPTION USING ERRCODE='ZP001';
 EXCEPTION WHEN SQLSTATE 'ZP001' THEN checks:=checks||'["direct_purchase_disabled"]';END;
 -- Positive Admin and Agent flows: invoke real Production RPCs, then abort all
 -- changes in the subtransaction, including trigger-side ledgers/notifications.
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',a::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   r:=public.admin_add_coins_to_user(up,1,'Phase A rollback-only verification');
   IF r->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'admin_recharge_gate: %',r;END IF;
   r:=public.admin_add_coins_to_recharge_agent(ap,1,'Phase A rollback-only verification');
   IF r->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'agent_topup_gate: %',r;END IF;
   PERFORM set_config('request.jwt.claim.sub',agent::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',agent,'role','authenticated')::text,true);
   r:=public.recharge_agent_send_coins(up,1,'Phase A rollback-only verification');
   IF r->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'agent_transfer_gate: %',r;END IF;
   RESET ROLE;
   SELECT coins INTO base FROM public.wallets WHERE user_id=u;
   IF base<> (before_wallet->>'coins')::integer+2 THEN RAISE EXCEPTION 'recharge_amount_gate';END IF;
   RAISE EXCEPTION USING ERRCODE='ZP001';
 EXCEPTION WHEN SQLSTATE 'ZP001' THEN checks:=checks||'["admin_recharge_rollback","agent_topup_rollback","agent_transfer_rollback"]';END;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',a::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   PERFORM public.set_vip_status(u,1,interval '1 day');
   RESET ROLE;
   IF NOT (SELECT is_vip FROM public.profiles WHERE id=u) THEN RAISE EXCEPTION 'admin_vip_gate';END IF;
   RAISE EXCEPTION USING ERRCODE='ZP001';
 EXCEPTION WHEN SQLSTATE 'ZP001' THEN checks:=checks||'["admin_vip_rollback"]';END;
 BEGIN
   SET LOCAL ROLE service_role;
   r:=public.admin_migrate_account(owner_id,u,a,null,null,null,null,null,null,null,null);
   IF r->>'code' IS DISTINCT FROM 'account_migration_pending_finance' OR NOT (r->'reasons' ? 'pending_race') THEN
     RAISE EXCEPTION 'account_guard_gate: %',r;
   END IF;
   RAISE EXCEPTION USING ERRCODE='ZP001';
 EXCEPTION WHEN SQLSTATE 'ZP001' THEN checks:=checks||'["account_migration_pending_race_guard"]';END;
 IF (SELECT to_jsonb(w) FROM public.wallets w WHERE user_id=u) IS DISTINCT FROM before_wallet
 OR (SELECT to_jsonb(p) FROM public.profiles p WHERE id=u) IS DISTINCT FROM before_profile THEN RAISE EXCEPTION 'test_rollback_failed';END IF;
 checks:=checks||'["wallet_and_profile_exactly_restored"]';
 INSERT INTO phase_a_gate_results VALUES(jsonb_build_object('checked_at',clock_timestamp(),'checks',checks,'passed',true));
END $gate$;
SELECT result FROM phase_a_gate_results;

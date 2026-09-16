-- No permanent financial test data: all successful calls are subtransaction
-- rolled back with ZP001. Temporary results only; sequence gaps are possible.
SET lock_timeout='3s'; SET statement_timeout='45s';
CREATE TEMP TABLE phase_a_flow_results(result jsonb);
DO $gate$
DECLARE a uuid; sender uuid; receiver uuid; room uuid; sp bigint; gift public.gift_catalog%rowtype;
 r jsonb; req uuid:=gen_random_uuid(); payload jsonb; b integer; g integer; checks jsonb:='[]';
 rid uuid:='1a56cca5-06d5-4ec1-9689-150952ebb112'; owner_id uuid:='9a74a93d-1aa2-4426-86d8-bdc20974cc8e'; cmd text;
BEGIN
 SELECT id INTO a FROM public.profiles WHERE isadmin OR staff_role='manager' LIMIT 1;
 SELECT l.owner_user_id,l.id,p.profile_id INTO sender,room,sp FROM public.live_rooms l
 JOIN public.profiles p ON p.id=l.owner_user_id JOIN public.wallets w ON w.user_id=p.id
 WHERE l.status='active' AND l.owner_user_id<>owner_id
 AND NOT EXISTS(SELECT 1 FROM public.global_messages m WHERE m.user_id=p.id AND m.created_at>now()-interval '5 minutes') LIMIT 1;
 SELECT p.id INTO receiver FROM public.profiles p JOIN public.wallets w ON w.user_id=p.id
 WHERE p.id<>sender AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p.id)
 AND NOT EXISTS(SELECT 1 FROM public.blocks WHERE (blocker=sender AND blocked=p.id) OR (blocker=p.id AND blocked=sender)) LIMIT 1;
 SELECT * INTO gift FROM public.gift_catalog WHERE is_active AND is_profile_gift_enabled AND NOT coalesce(is_vip_only,false) AND NOT coalesce(bag_only,false) AND cost>0 AND gems_awarded>0 ORDER BY cost LIMIT 1;
 IF sender IS NULL OR receiver IS NULL OR gift.id IS NULL THEN RAISE EXCEPTION 'flow_fixture_missing';END IF;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',a::text,true);PERFORM set_config('request.jwt.claim.role','authenticated',true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   r:=public.admin_add_coins_to_user(sp,gift.cost+200,'Phase A rollback-only flow verification');
   IF r->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'flow_funding_failed';END IF;
   RESET ROLE;
   SELECT coins INTO b FROM public.wallets WHERE user_id=sender;
   SELECT gems INTO g FROM public.wallets WHERE user_id=receiver;
   PERFORM set_config('request.jwt.claim.sub',sender::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',sender,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   payload:=jsonb_build_object('p_receiver_id',receiver,'p_gift_id',gift.id);
   r:=public.send_gift_request(req,'profile',payload);
   IF r#>>'{result,success}' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'gift_failed: %',r;END IF;
   r:=public.send_gift_request(req,'profile',payload);
   IF r->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'gift_replay_failed';END IF;
   RESET ROLE;
   IF (SELECT coins FROM public.wallets WHERE user_id=sender)<>b-gift.cost OR
     (SELECT gems FROM public.wallets WHERE user_id=receiver)<>g+gift.gems_awarded THEN RAISE EXCEPTION 'gift_amount_failed';END IF;
   SET LOCAL ROLE authenticated;
   req:=gen_random_uuid();r:=public.send_community_global_message(room,'Phase A rollback-only verification',req);
   IF r->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'community_failed: %',r;END IF;
   r:=public.send_community_global_message(room,'Phase A rollback-only verification',req);
   IF r->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'community_replay_failed';END IF;
   r:=public.send_community_global_message(room,'Cooldown verification',gen_random_uuid());
   IF r->>'error' IS DISTINCT FROM 'cooldown' THEN RAISE EXCEPTION 'community_cooldown_failed';END IF;
   BEGIN
     PERFORM public.send_community_global_message(room,repeat('x',101),gen_random_uuid());
     RAISE EXCEPTION 'community_length_gate_failed';
   EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
   RESET ROLE;
   IF (SELECT coins FROM public.wallets WHERE user_id=sender)<>b-gift.cost-100 THEN RAISE EXCEPTION 'community_price_failed';END IF;
   IF (SELECT count(*) FROM public.global_messages WHERE user_id=sender AND request_id=req)<>1 THEN RAISE EXCEPTION 'community_duplicate_failed';END IF;
   RAISE EXCEPTION USING ERRCODE='ZP001';
 EXCEPTION WHEN SQLSTATE 'ZP001' THEN checks:=checks||'["profile_gift_success","recipient_gems","gift_exactly_once","community_atomic_price_100","community_exactly_once","community_5_min_cooldown","community_100_char_limit","financial_flow_rollback"]';END;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);PERFORM set_config('request.jwt.claim.role','authenticated',true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 FOREACH cmd IN ARRAY ARRAY['join_race_session','leave_race_session','cancel_race_session','resign_race_game','roll_race_dice'] LOOP
   BEGIN
     SET LOCAL ROLE authenticated;
     EXECUTE format('SELECT public.%I($1,$2)',cmd) INTO r USING rid,owner_id;
     IF r->>'success' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'quarantine_gate_failed: % %',cmd,r;END IF;
     RAISE EXCEPTION USING ERRCODE='ZP001';
   EXCEPTION
     WHEN SQLSTATE 'ZP001' THEN checks:=checks||jsonb_build_array(cmd||'_rejected');
     WHEN OTHERS THEN
       IF SQLERRM !~ '(invalid_session|session_not|not_active|not_your_turn|legacy_manual_review)' THEN RAISE;END IF;
       checks:=checks||jsonb_build_array(cmd||'_rejected');
   END;
 END LOOP;
 IF (SELECT status FROM public.room_race_sessions WHERE id=rid)<>'legacy_manual_review' THEN RAISE EXCEPTION 'quarantine_status_failed';END IF;
 IF (SELECT count(*) FROM famo_private.board_game_finality WHERE game='race' AND session_id=rid)<>0 THEN RAISE EXCEPTION 'quarantine_settlement_state_failed';END IF;
 INSERT INTO phase_a_flow_results VALUES(jsonb_build_object('checked_at',clock_timestamp(),'passed',true,'checks',checks));
END $gate$;
SELECT result FROM phase_a_flow_results;

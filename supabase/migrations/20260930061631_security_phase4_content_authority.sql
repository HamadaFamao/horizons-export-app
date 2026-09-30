-- Phase 4 LOCAL candidate. Cloud approval required. NO BLIND db push.
BEGIN;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_build_object(
'functions',(select jsonb_agg(jsonb_build_object('name',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')','definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by n.nspname collate "C",p.proname collate "C",pg_get_function_identity_arguments(p.oid) collate "C") from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.prokind='f' and (p.proname in ('admin_migrate_account','admin_rooms_directory','assert_gift_ingress','board_game_action','guard_room_entry','room_can_enter','send_context_global_message','advance_resigned_ludo_turn','advance_trivia_question','ban_user','can_access_live_room','can_access_live_room_safe','cancel_live_room_pk_session','cancel_trivia_session','cleanup_stale_live_room_participants','create_and_start_live_room_pk','create_board_game_session','create_live_room_pk_session','create_spin_session','create_trivia_session','finish_live_room_pk_session','finish_spin_session','finish_trivia_session','get_live_room_pk_score','get_shared_content','get_trivia_questions','get_user_active_room','join_live_room','join_spin_session','join_trivia_session','join_trivia_team','kick_user','leave_live_room','leave_spin_session','leave_trivia_session','live_room_leave','live_room_touch','play_slot_spin','release_stale_live_room_mic_seats','request_live_room_mic','room_voice_access','send_live_room_message','set_live_room_mic_seat','start_live_room_pk_session','start_spin_session','submit_live_room_mic_request','submit_trivia_answer','touch_live_room_presence','unban_user','is_room_mod_or_admin','is_room_banned','is_live_room_admin_or_owner','can_manage_rooms','room_can_read','set_room_lock_secure','expire_room_lock','next_profile_id','send_gift_secure','use_bag_gift','require_user_management_access','admin_deduct_coins_from_recharge_agent','admin_get_wallet_info','convert_gems_to_coins','convert_gems_to_coins_test','debug_agent_client_earnings','debug_recharge_agent_balance','ensure_wallet','get_agent_client_balances','get_agent_client_earnings','get_agent_gem_totals','get_recharge_agent_available_balance','get_recharge_agent_balance','get_recharge_agent_balance_for_current_user','get_user_agency_id_at','get_wallet_activity','is_admin','is_staff_member','log_withdrawal_request_audit','recharge_agent_send_coins','sent_gifts_agent_commission','trg_update_members_gems_on_conversion') or pg_get_functiondef(p.oid) ~ 'live_room_participants|join_live_room|room_voice_access|can_access_live_room|room_can_enter|guard_room_entry|room_admission_access|voice_room_admitted')),
'relations',(select jsonb_agg(jsonb_build_object('name',c.relname,'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'acl',c.relacl::text,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'options',c.reloptions,'view',case when c.relkind='v' then pg_get_viewdef(c.oid,true) end,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'identity',a.attidentity,'acl',a.attacl::text) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname collate "C") from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history')),
'policies',(select jsonb_agg(to_jsonb(p) order by tablename collate "C",policyname collate "C") from pg_policies p where schemaname='public' and tablename in ('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history')),
'triggers',(select jsonb_agg(jsonb_build_object('table',c.relname,'definition',pg_get_triggerdef(t.oid),'enabled',t.tgenabled) order by c.relname collate "C",t.tgname collate "C") from pg_trigger t join pg_class c on c.oid=t.tgrelid where not t.tgisinternal and c.relnamespace='public'::regnamespace and c.relname in ('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history')),
'fks',(select jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,'definition',pg_get_constraintdef(c.oid)) order by c.conrelid::regclass::text collate "C",c.conname collate "C") from pg_constraint c where c.contype='f' and (c.conrelid in(select oid from pg_class where relnamespace='public'::regnamespace and relname in ('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history')) or c.confrelid in(select oid from pg_class where relnamespace='public'::regnamespace and relname in ('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history')))),
'dependent_views',(select jsonb_agg(jsonb_build_object('name',c.relname,'definition',pg_get_viewdef(c.oid,true)) order by c.relname collate "C") from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v' and pg_get_viewdef(c.oid,true) ~ 'live_room_participants|join_live_room|room_voice_access|can_access_live_room|room_can_enter|guard_room_entry'),
'rules',(select jsonb_agg(jsonb_build_object('name',r.rulename,'definition',pg_get_ruledef(r.oid)) order by r.rulename collate "C") from pg_rewrite r join pg_class c on c.oid=r.ev_class where c.relnamespace='public'::regnamespace and c.relname in('live_room_participants','live_rooms','live_room_roles','live_room_bans','live_room_presence','live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','gem_to_coin_conversions','withdrawal_history') and r.rulename<>'_RETURN')) as snapshot) predecessor; IF md5(actual::text) IS DISTINCT FROM '291b6844ee2cc4c4e1746583e33dcf7a' THEN RAISE EXCEPTION 'phase4_base_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_build_object(
'functions',(select jsonb_agg(jsonb_build_object('name',n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')','definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by n.nspname collate "C",p.proname collate "C",pg_get_function_identity_arguments(p.oid) collate "C") from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and ((n.nspname in ('public','famo_private') and pg_get_functiondef(p.oid) ~ 'live_rooms|lock_pin|pin_hash|room_lock_requests') or (n.nspname='realtime' and p.proname in ('subscription_check_filters','apply_rls','cast','build_prepared_statement_sql','is_visible_through_filters','check_equality_op')))),
'views',(select coalesce(jsonb_agg(jsonb_build_object('name',n.nspname||'.'||c.relname,'definition',pg_get_viewdef(c.oid,true),'acl',c.relacl::text,'owner',pg_get_userbyid(c.relowner),'options',c.reloptions) order by c.relname collate "C"),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='v' and n.nspname in ('public','famo_private') and pg_get_viewdef(c.oid,true) ~ 'live_rooms|lock_pin|pin_hash'),
'room_constraints',(select jsonb_agg(jsonb_build_object('name',conname,'definition',pg_get_constraintdef(oid)) order by conname collate "C") from pg_constraint where conrelid='public.live_rooms'::regclass),
'private_lock_relation',(select jsonb_build_object('acl',c.relacl::text,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by policyname),'[]') from pg_policies p where schemaname='famo_private' and tablename='room_lock_requests')) from pg_class c where c.oid='famo_private.room_lock_requests'::regclass),
'realtime_types',(select jsonb_agg(jsonb_build_object('name',t.typname,'kind',t.typtype,'labels',(select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid=t.oid),'attrs',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod)) order by a.attnum) from pg_attribute a where a.attrelid=t.typrelid and a.attnum>0 and not a.attisdropped)) order by t.typname) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='realtime' and t.typname in ('action','equality_op','user_defined_filter','wal_column','wal_rls','subscription'))
) as snapshot) predecessor; IF md5(actual::text) IS DISTINCT FROM 'aa79719f93103019f5d5fe1b996e8ad4' THEN RAISE EXCEPTION 'phase4_extended_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_build_object(
'relations',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'owner',pg_get_userbyid(c.relowner),'acl',c.relacl::text,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'options',c.reloptions,'replica',c.relreplident,
'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notNull',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid),'acl',a.attacl::text,'identity',a.attidentity,'generated',a.attgenerated) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants')),
'constraints',(select jsonb_agg(jsonb_build_object('table',conrelid::regclass::text,'name',conname,'definition',pg_get_constraintdef(oid)) order by conrelid::regclass::text,conname) from pg_constraint where conrelid in ('public.live_room_mic_sessions'::regclass,'public.live_room_pk_sessions'::regclass,'public.live_room_pk_participants'::regclass) or confrelid in ('public.live_room_mic_sessions'::regclass,'public.live_room_pk_sessions'::regclass,'public.live_room_pk_participants'::regclass)),
'indexes',(select jsonb_agg(to_jsonb(i) order by indexname) from pg_indexes i where schemaname='public' and tablename in ('live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants')),
'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by tablename,policyname),'[]') from pg_policies p where schemaname='public' and tablename in ('live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants')),
'triggers',(select coalesce(jsonb_agg(jsonb_build_object('table',tgrelid::regclass::text,'name',tgname,'enabled',tgenabled,'definition',pg_get_triggerdef(t.oid)) order by tgrelid::regclass::text,tgname),'[]') from pg_trigger t where not tgisinternal and (tgrelid in ('public.live_room_mic_sessions'::regclass,'public.live_room_pk_sessions'::regclass,'public.live_room_pk_participants'::regclass) or tgfoid in (select oid from pg_proc where prokind='f' and prosrc ~ 'live_room_(mic_sessions|pk_sessions|pk_participants)'))),
'functions',(select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,'schema',n.nspname,'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner),'definition',pg_get_functiondef(p.oid)) order by p.oid::regprocedure::text collate "C") from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname in ('public','famo_private') and (p.prosrc ~ 'live_room_(mic_sessions|pk_sessions|pk_participants|mic_seats|mic_requests)' or p.proname in ('room_admission_access','voice_room_admitted','is_room_mod_or_admin','can_manage_live_room','room_can_enter')))
) as snapshot) predecessor; IF md5(actual::text) IS DISTINCT FROM '55835d5bc4aad34f4de42afe4de7c2df' THEN RAISE EXCEPTION 'phase4_target_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_agg(to_jsonb(x) order by name,args) as snapshot from (select n.nspname||'.'||p.proname as name,pg_get_function_arguments(p.oid) as args,pg_get_functiondef(p.oid) as definition,p.prosrc as body,p.proacl::text as acl,p.prosecdef as "securityDefiner",p.proconfig as config from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname in ('public','famo_private') and p.proname in ('kick_user','live_room_leave','guard_room_lock_purchase','revoke_banned_room_admission','unban_user','get_live_room_pk_score','voice_room_admitted','room_admission_access','guard_participant_admission','join_live_room','can_access_live_room','touch_live_room_presence','live_room_touch','leave_live_room','ban_user')) x) predecessor; IF md5(actual::text) IS DISTINCT FROM 'abda1b2cb77c81ba999fe4c10c3fe21e' THEN RAISE EXCEPTION 'phase4_admission_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,'definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by p.oid::regprocedure::text collate "C") as snapshot from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proname in ('frontend_reject_live_room_mic_request','frontend_accept_mic_invite','frontend_reject_mic_invite')) predecessor; IF md5(actual::text) IS DISTINCT FROM 'afb0b827b60876c1f8bdfdd6ca86a903' THEN RAISE EXCEPTION 'phase4_wrappers_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,'definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by p.oid::regprocedure::text collate "C") as snapshot from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname in ('public','famo_private') and (p.prosrc ilike '%live_room_gift_events%' or p.proname in ('send_live_room_gift','send_gift_secure','use_bag_gift'))) predecessor; IF md5(actual::text) IS DISTINCT FROM '06238868e7589eb43ffafce4bfc35f72' THEN RAISE EXCEPTION 'phase4_gifts_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select coalesce(jsonb_agg(to_jsonb(x) order by name),'[]') as snapshot from (
select distinct v.oid::regclass::text as name, pg_get_viewdef(v.oid,true) as definition,v.relacl::text as acl,pg_get_userbyid(v.relowner) as owner
from pg_depend d join pg_rewrite r on r.oid=d.objid join pg_class v on v.oid=r.ev_class
where d.refobjid in ('public.live_room_mic_sessions'::regclass,'public.live_room_pk_sessions'::regclass,'public.live_room_pk_participants'::regclass) and v.relkind in ('v','m')) x) predecessor; IF md5(actual::text) IS DISTINCT FROM 'd751713988987e9331980363e24189ce' THEN RAISE EXCEPTION 'phase4_views_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select snapshot,md5(snapshot::text) md5 from (with targets as(select c.* from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in('posts','post_saves','post_comments','post_likes','post_shares','post_views','post_reports','post_gifts','blocks','user_follows'))
select jsonb_build_object(
'tables',(select jsonb_agg(jsonb_build_object('name',t.relname,'owner',pg_get_userbyid(t.relowner),'acl',t.relacl::text,'rls',t.relrowsecurity,'force',t.relforcerowsecurity,'replica',t.relreplident,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'acl',a.attacl::text,'identity',a.attidentity,'default',pg_get_expr(d.adbin,d.adrelid),'notNull',a.attnotnull) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.relname) from targets t),
'constraints',(select jsonb_agg(jsonb_build_object('name',c.conname,'table',c.conrelid::regclass::text,'definition',pg_get_constraintdef(c.oid)) order by c.conname) from pg_constraint c where c.conrelid in(select oid from targets)),
'policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname)from pg_policies p where schemaname='public' and tablename in('posts','post_saves','post_comments','post_likes','post_shares','post_views','post_reports','post_gifts','blocks','user_follows')),
'triggers',(select jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'definition',pg_get_triggerdef(t.oid),'enabled',t.tgenabled,'functionName',t.tgfoid::regprocedure::text,'functionDef',pg_get_functiondef(t.tgfoid)) order by t.tgrelid::regclass::text,t.tgname)from pg_trigger t where t.tgrelid in(select oid from targets) and not t.tgisinternal),
'indexes',(select jsonb_agg(to_jsonb(i) order by tablename,indexname) from pg_indexes i where schemaname='public' and tablename in('posts','post_saves','post_comments','post_likes','post_shares','post_views','post_reports','post_gifts','blocks','user_follows'))
) snapshot) q) predecessor; IF md5(actual::text) IS DISTINCT FROM '885d4ddcd61c83fe3d22725e8cd331d7' THEN RAISE EXCEPTION 'phase4_content_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select snapshot,md5(snapshot::text) md5 from (with targets as(select c.oid,c.relname,c.relkind,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity,c.reloptions,c.relreplident from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in('posts','post_saves','v_user_profile_with_wallet','v_live_room_messages'))
select jsonb_build_object(
'relations',(select jsonb_agg(jsonb_build_object('name',t.relname,'kind',t.relkind,'owner',pg_get_userbyid(t.relowner),'acl',t.relacl,'rls',t.relrowsecurity,'force',t.relforcerowsecurity,'options',t.reloptions,'replicaIdentity',t.relreplident,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'acl',a.attacl,'notNull',a.attnotnull,'identity',a.attidentity,'default',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.relname) from targets t),
'constraints',(select jsonb_agg(jsonb_build_object('name',c.conname,'from',c.conrelid::regclass::text,'to',c.confrelid::regclass::text,'definition',pg_get_constraintdef(c.oid)) order by c.conname) from pg_constraint c where c.conrelid in(select oid from targets) or c.confrelid in(select oid from targets)),
'indexes',(select jsonb_agg(to_jsonb(i))from pg_indexes i where schemaname='public' and tablename in('posts','post_saves')),
'triggers',(select jsonb_agg(jsonb_build_object('name',t.tgname,'table',t.tgrelid::regclass::text,'enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid),'function',pg_get_functiondef(t.tgfoid)))from pg_trigger t where t.tgrelid in(select oid from targets) and not t.tgisinternal),
'dependentViews',(select jsonb_agg(distinct jsonb_build_object('name',c.oid::regclass::text,'definition',pg_get_viewdef(c.oid,true),'owner',pg_get_userbyid(c.relowner),'acl',c.relacl,'options',c.reloptions)) from pg_depend d join pg_rewrite r on r.oid=d.objid join pg_class c on c.oid=r.ev_class where d.refobjid in(select oid from targets) and c.oid<>d.refobjid and c.relkind in('v','m')),
'publications',(select jsonb_agg(to_jsonb(p))from pg_publication_tables p where schemaname='public' and tablename in('posts','post_saves','live_room_messages'))
) snapshot) q) predecessor; IF md5(actual::text) IS DISTINCT FROM '199f87f1b6b37e4b898b8992d27c71be' THEN RAISE EXCEPTION 'phase4_relations_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select snapshot,md5(snapshot::text) md5 from (select coalesce(jsonb_agg(to_jsonb(f) order by f.name collate "C"),'[]') snapshot from (select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) definition,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.prokind='f' and (pg_get_functiondef(p.oid) ~ '\m(posts|post_saves|v_user_profile_with_wallet|v_live_room_messages|live_room_messages)\M' or p.proname in ('quality_enabled','quality_can_read_profile','quality_can_browse','quality_complete','connections_allowed','connections_mutual','require_user_management_access')) order by 1) f) q) predecessor; IF md5(actual::text) IS DISTINCT FROM '232c5b74e2116fba24913a4ea5606b74' THEN RAISE EXCEPTION 'phase4_readers_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select snapshot,md5(snapshot::text) md5 from (select jsonb_build_object('schemas',(select jsonb_agg(jsonb_build_object('name',nspname,'owner',pg_get_userbyid(nspowner),'acl',nspacl::text) order by nspname) from pg_namespace where nspname in('public','famo_private')),'sequences',(select jsonb_agg(jsonb_build_object('name',relname,'acl',relacl::text,'owner',pg_get_userbyid(relowner)) order by relname) from pg_class where oid in(pg_get_serial_sequence('public.posts','id')::regclass,pg_get_serial_sequence('public.post_saves','id')::regclass))) snapshot) q) predecessor; IF md5(actual::text) IS DISTINCT FROM 'acf6917fd08a113283c018db5927d9d7' THEN RAISE EXCEPTION 'phase4_schema_predecessor_mismatch'; END IF; END $guard$;
DO $guard$ DECLARE actual jsonb; BEGIN SELECT snapshot INTO actual FROM (select snapshot,md5(snapshot::text) md5 from (with targets as(select c.* from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in('live_room_messages'))
select jsonb_build_object(
'tables',(select jsonb_agg(jsonb_build_object('name',t.relname,'owner',pg_get_userbyid(t.relowner),'acl',t.relacl::text,'rls',t.relrowsecurity,'force',t.relforcerowsecurity,'replica',t.relreplident,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'acl',a.attacl::text,'identity',a.attidentity,'default',pg_get_expr(d.adbin,d.adrelid),'notNull',a.attnotnull) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)) order by t.relname) from targets t),
'constraints',(select jsonb_agg(jsonb_build_object('name',c.conname,'table',c.conrelid::regclass::text,'definition',pg_get_constraintdef(c.oid)) order by c.conname) from pg_constraint c where c.conrelid in(select oid from targets)),
'policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname)from pg_policies p where schemaname='public' and tablename in('live_room_messages')),
'triggers',(select jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'definition',pg_get_triggerdef(t.oid),'enabled',t.tgenabled,'functionName',t.tgfoid::regprocedure::text,'functionDef',pg_get_functiondef(t.tgfoid)) order by t.tgrelid::regclass::text,t.tgname)from pg_trigger t where t.tgrelid in(select oid from targets) and not t.tgisinternal),
'indexes',(select jsonb_agg(to_jsonb(i) order by tablename,indexname) from pg_indexes i where schemaname='public' and tablename in('live_room_messages'))
) snapshot) q) predecessor; IF md5(actual::text) IS DISTINCT FROM 'a1bac0790f40cc6deaf4318d62f4c902' THEN RAISE EXCEPTION 'phase4_messages_predecessor_mismatch'; END IF; END $guard$;

-- The installed canonical predicate remains byte-identical. Non-exposed schema;
-- this grants only eligibility evaluation, never an alternate content reader.
GRANT USAGE ON SCHEMA famo_private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.shared_post_visible(bigint) TO anon, authenticated;
REVOKE ALL ON public.posts,public.post_saves FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.posts TO anon,authenticated;
GRANT DELETE ON public.posts TO authenticated;
GRANT INSERT(user_id,type,caption,media_url,thumbnail_url,duration_seconds,is_public,visibility,repost_of,repost_user_id) ON public.posts TO authenticated;
GRANT UPDATE(caption,media_url,thumbnail_url,duration_seconds,is_public,visibility,is_pinned,is_active) ON public.posts TO authenticated;
GRANT SELECT,DELETE ON public.post_saves TO authenticated;
GRANT INSERT(post_id,user_id) ON public.post_saves TO authenticated;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_saves ENABLE ROW LEVEL SECURITY;
DROP POLICY "users can save posts" ON public.post_saves;
DROP POLICY "users can unsave posts" ON public.post_saves;
DROP POLICY "users can view own saves" ON public.post_saves;
DROP POLICY "Delete posts policy" ON public.posts;
DROP POLICY "Insert posts policy" ON public.posts;
DROP POLICY "Select posts policy" ON public.posts;
DROP POLICY "Update posts policy" ON public.posts;

CREATE POLICY posts_canonical_read ON public.posts FOR SELECT TO anon,authenticated USING(famo_private.shared_post_visible(id));
CREATE FUNCTION famo_private.post_author_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$ SELECT auth.uid() IS NOT NULL AND famo_private.connections_allowed(auth.uid(),auth.uid()) $f$;
REVOKE ALL ON FUNCTION famo_private.post_author_allowed() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION famo_private.post_author_allowed() TO authenticated;
CREATE POLICY posts_author_insert ON public.posts FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()) AND famo_private.post_author_allowed() AND (type IN ('photo','video','text') OR repost_of IS NOT NULL) AND (repost_of IS NULL OR famo_private.shared_post_visible(repost_of)));
CREATE POLICY posts_author_update ON public.posts FOR UPDATE TO authenticated USING(user_id=(SELECT auth.uid())) WITH CHECK(user_id=(SELECT auth.uid()));
CREATE POLICY posts_author_delete ON public.posts FOR DELETE TO authenticated USING(user_id=(SELECT auth.uid()));
CREATE POLICY saves_self_read ON public.post_saves FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
CREATE POLICY saves_self_insert ON public.post_saves FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()) AND famo_private.shared_post_visible(post_id));
CREATE POLICY saves_self_delete ON public.post_saves FOR DELETE TO authenticated USING(user_id=(SELECT auth.uid()));
-- Called only by the policy through the non-exposed predicate wrapper below.
CREATE FUNCTION famo_private.guard_post_author_fields() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF current_user IN ('anon','authenticated') THEN
  IF TG_OP='UPDATE' AND NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT(OLD.is_active IS TRUE AND NEW.is_active IS FALSE) THEN
   RAISE EXCEPTION 'post_restore_not_allowed' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' AND NEW.repost_of IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.posts p WHERE p.id=NEW.repost_of AND p.user_id=NEW.repost_user_id AND p.type=NEW.type) THEN
    RAISE EXCEPTION 'post_repost_author_mismatch' USING ERRCODE='42501';
   END IF;
  ELSIF TG_OP='INSERT' AND NEW.repost_user_id IS NOT NULL THEN
   RAISE EXCEPTION 'post_repost_author_mismatch' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION famo_private.guard_post_author_fields() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER phase4_post_author_fields BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION famo_private.guard_post_author_fields();
-- Comments are content too; direct enumeration cannot evade the parent audience.
CREATE POLICY post_comments_parent_read ON public.post_comments AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(famo_private.shared_post_visible(post_id));
CREATE OR REPLACE FUNCTION public.get_user_posts(p_profile_id bigint, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
 RETURNS TABLE(post_id bigint, post_user_id uuid, post_user_name text, post_user_avatar text, post_user_profile_id bigint, post_type text, post_caption text, post_media_url text, post_thumbnail_url text, post_duration_seconds integer, post_view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, gift_count bigint, total_gems_from_gifts bigint, is_liked boolean, is_saved boolean, post_created_at timestamp with time zone, repost_of bigint, original_user_name text, original_user_profile_id bigint, is_pinned boolean, post_visibility text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_owner_id uuid;
  v_viewer_id uuid := auth.uid();
BEGIN
  SELECT pr.id INTO v_owner_id
  FROM profiles pr
  WHERE pr.profile_id = p_profile_id;

  IF v_owner_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = v_viewer_id) AS is_liked,
    EXISTS(SELECT 1 FROM post_saves ps2 WHERE ps2.post_id = p.id AND ps2.user_id = v_viewer_id) AS is_saved,
    p.created_at AS post_created_at,
    p.repost_of,
    opr.name AS original_user_name,
    opr.profile_id AS original_user_profile_id,
    COALESCE(p.is_pinned, false) AS is_pinned,
    COALESCE(p.visibility, 'public') AS post_visibility
  FROM posts p
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN posts op ON op.id = p.repost_of
  LEFT JOIN profiles opr ON opr.id = op.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.user_id = v_owner_id
    AND p.is_active = true
    AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, opr.name, opr.profile_id
  ORDER BY COALESCE(p.is_pinned, false) DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_home_feed(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id bigint, user_id uuid, user_name text, user_avatar text, user_profile_id bigint, type text, caption text, media_url text, thumbnail_url text, duration_seconds integer, view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, is_liked boolean, is_saved boolean, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_viewer_id uuid := auth.uid();
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.user_id,
    pr.name AS user_name,
    pr.avatar_url AS user_avatar,
    pr.profile_id AS user_profile_id,
    p.type,
    p.caption,
    p.media_url,
    p.thumbnail_url,
    p.duration_seconds,
    p.view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    EXISTS(SELECT 1 FROM post_likes own_like WHERE own_like.post_id = p.id AND own_like.user_id = v_viewer_id) AS is_liked,
    EXISTS(SELECT 1 FROM post_saves own_save WHERE own_save.post_id = p.id AND own_save.user_id = v_viewer_id) AS is_saved,
    p.created_at
  FROM posts p
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  WHERE p.is_public = true
    AND p.is_active = true
    AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id
  ORDER BY p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_saved_posts(p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
 RETURNS TABLE(post_id bigint, post_user_id uuid, post_user_name text, post_user_avatar text, post_user_profile_id bigint, post_type text, post_caption text, post_media_url text, post_thumbnail_url text, post_duration_seconds integer, post_view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, gift_count bigint, total_gems_from_gifts bigint, is_liked boolean, is_saved boolean, post_created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps2.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = v_user_id) AS is_liked,
    true AS is_saved,
    p.created_at AS post_created_at
  FROM post_saves ps
  JOIN posts p ON p.id = ps.post_id
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps2 ON ps2.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE ps.user_id = v_user_id
    AND p.is_active = true
    AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, ps.created_at
  ORDER BY ps.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_liked_posts(p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
 RETURNS TABLE(post_id bigint, post_user_id uuid, post_user_name text, post_user_avatar text, post_user_profile_id bigint, post_type text, post_caption text, post_media_url text, post_thumbnail_url text, post_duration_seconds integer, post_view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, gift_count bigint, total_gems_from_gifts bigint, is_liked boolean, is_saved boolean, post_created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl2.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    true AS is_liked,
    EXISTS(SELECT 1 FROM post_saves ps2 WHERE ps2.post_id = p.id AND ps2.user_id = v_user_id) AS is_saved,
    p.created_at AS post_created_at
  FROM post_likes pl
  JOIN posts p ON p.id = pl.post_id
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN post_likes pl2 ON pl2.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE pl.user_id = v_user_id
    AND p.is_active = true
    AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, pl.created_at
  ORDER BY pl.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.toggle_post_save(p_post_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT id INTO v_existing FROM post_saves
  WHERE post_id = p_post_id AND user_id = v_user_id;

  IF v_existing IS NOT NULL THEN
    DELETE FROM post_saves WHERE id = v_existing;
    RETURN jsonb_build_object('success', true, 'saved', false);
  ELSE
    IF NOT famo_private.shared_post_visible(p_post_id) THEN RAISE EXCEPTION 'post_access_denied' USING ERRCODE='42501'; END IF;
    INSERT INTO post_saves (post_id, user_id) VALUES (p_post_id, v_user_id);
    RETURN jsonb_build_object('success', true, 'saved', true);
  END IF;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.increment_post_view_with_cooldown(p_post_id bigint, p_user_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_hours_since_last_view DECIMAL;
BEGIN
  IF auth.uid() IS NULL OR NOT famo_private.shared_post_visible(p_post_id) OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'post_access_denied' USING ERRCODE='42501'; END IF;
  -- Check if user has viewed this post before
  IF EXISTS (SELECT 1 FROM post_views WHERE post_id = p_post_id AND user_id = p_user_id) THEN
    -- Calculate hours since last view
    SELECT EXTRACT(EPOCH FROM (now() - last_viewed_at)) / 3600
    INTO v_hours_since_last_view
    FROM post_views
    WHERE post_id = p_post_id AND user_id = p_user_id;

    -- Only increment if 6+ hours have passed
    IF v_hours_since_last_view >= 6 THEN
      UPDATE post_views
      SET last_viewed_at = now(), view_count = view_count + 1
      WHERE post_id = p_post_id AND user_id = p_user_id;

      UPDATE posts SET view_count = view_count + 1 WHERE id = p_post_id;

      RETURN json_build_object('success', true, 'incremented', true, 'message', 'View counted after 6+ hours');
    ELSE
      RETURN json_build_object('success', true, 'incremented', false, 'message', 'Less than 6 hours - view not counted');
    END IF;
  ELSE
    -- First time viewing - create record and increment
    INSERT INTO post_views (post_id, user_id, view_count)
    VALUES (p_post_id, p_user_id, 1);

    UPDATE posts SET view_count = view_count + 1 WHERE id = p_post_id;

    RETURN json_build_object('success', true, 'incremented', true, 'message', 'First view counted');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.increment_post_view(p_post_id bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_view_count INT;
BEGIN
  IF auth.uid() IS NULL OR NOT famo_private.shared_post_visible(p_post_id) THEN RAISE EXCEPTION 'post_access_denied' USING ERRCODE='42501'; END IF;
  UPDATE posts
  SET view_count = COALESCE(view_count, 0) + 1,
      updated_at = now()
  WHERE id = p_post_id
    AND is_active = true
  RETURNING view_count INTO v_view_count;

  IF FOUND THEN
    RETURN json_build_object('success', true, 'view_count', v_view_count);
  ELSE
    RETURN json_build_object('success', false, 'error', 'Post not found');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$function$
;
CREATE OR REPLACE VIEW public.v_posts_with_stats WITH(security_barrier=true) AS  SELECT p.id,
    p.user_id,
    p.type,
    p.caption,
    p.media_url,
    p.thumbnail_url,
    p.duration_seconds,
    p.is_public,
    p.view_count,
    p.created_at,
    pr.name AS user_name,
    pr.avatar_url AS user_avatar,
    pr.profile_id AS user_profile_id,
    count(DISTINCT pl.id) AS like_count,
    count(DISTINCT pc.id) AS comment_count,
    count(DISTINCT ps.id) AS save_count,
    count(DISTINCT psh.id) AS share_count,
    count(DISTINCT pg.id) AS gift_count,
    COALESCE(sum(pg.gems_awarded), 0::bigint) AS total_gems_from_gifts
   FROM posts p
     LEFT JOIN profiles pr ON pr.id = p.user_id
     LEFT JOIN post_likes pl ON pl.post_id = p.id
     LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
     LEFT JOIN post_saves ps ON ps.post_id = p.id
     LEFT JOIN post_shares psh ON psh.post_id = p.id
     LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.is_active = true AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id;
REVOKE ALL ON public.v_posts_with_stats FROM PUBLIC,anon,authenticated; GRANT SELECT ON public.v_posts_with_stats TO anon,authenticated;

-- A count is presentation, not a grant to enumerate who bookmarked a post.
CREATE FUNCTION public.get_post_save_counts(p_post_ids bigint[]) RETURNS TABLE(post_id bigint,save_count bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT p.id,count(s.id) FROM public.posts p LEFT JOIN public.post_saves s ON s.post_id=p.id
 WHERE p.id=ANY(p_post_ids) AND famo_private.shared_post_visible(p.id) GROUP BY p.id
$f$;
REVOKE ALL ON FUNCTION public.get_post_save_counts(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_post_save_counts(bigint[]) TO anon,authenticated;
-- Explicit user-management contracts. No generic staff RLS exception.
CREATE FUNCTION public.admin_inspect_user_posts(p_user_id uuid) RETURNS TABLE(id bigint,type text,caption text,media_url text,created_at timestamptz,view_count integer,visibility text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM famo_private.require_user_management_access();
 RETURN QUERY SELECT p.id,p.type,p.caption,p.media_url,p.created_at,p.view_count,p.visibility FROM public.posts p WHERE p.user_id=p_user_id AND p.is_active=true ORDER BY p.created_at DESC,p.id DESC;
END $f$;
CREATE FUNCTION public.admin_hide_user_post(p_user_id uuid,p_post_id bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM famo_private.require_user_management_access();
 UPDATE public.posts SET is_active=false WHERE id=p_post_id AND user_id=p_user_id AND is_active=true;
 IF NOT FOUND THEN RAISE EXCEPTION 'managed_post_not_found' USING ERRCODE='42501'; END IF;
 RETURN true;
END $f$;
CREATE FUNCTION public.admin_create_user_post(p_user_id uuid,p_type text,p_caption text DEFAULT NULL,p_media_url text DEFAULT NULL,p_visibility text DEFAULT 'public',p_is_public boolean DEFAULT true,p_thumbnail_url text DEFAULT NULL) RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE post_id bigint;
BEGIN
 PERFORM famo_private.require_user_management_access();
 IF p_type IS NULL OR p_type NOT IN ('photo','video','text') OR p_visibility IS NULL OR p_visibility NOT IN ('public','followers','friends','private') THEN RAISE EXCEPTION 'invalid_post_content' USING ERRCODE='22023'; END IF;
 INSERT INTO public.posts(user_id,type,caption,media_url,visibility,is_public,thumbnail_url) VALUES(p_user_id,p_type,p_caption,p_media_url,p_visibility,p_is_public,p_thumbnail_url) RETURNING id INTO post_id;
 RETURN json_build_object('success',true,'post_id',post_id);
END $f$;
CREATE OR REPLACE FUNCTION public.admin_create_post(p_user_id uuid,p_type text,p_caption text DEFAULT NULL,p_media_url text DEFAULT NULL,p_visibility text DEFAULT 'public',p_is_public boolean DEFAULT true) RETURNS json LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT public.admin_create_user_post(p_user_id,p_type,p_caption,p_media_url,p_visibility,p_is_public,NULL)
$f$;
REVOKE ALL ON FUNCTION public.admin_inspect_user_posts(uuid),public.admin_hide_user_post(uuid,bigint),public.admin_create_user_post(uuid,text,text,text,text,boolean,text),public.admin_create_post(uuid,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_inspect_user_posts(uuid),public.admin_hide_user_post(uuid,bigint),public.admin_create_user_post(uuid,text,text,text,text,boolean,text),public.admin_create_post(uuid,text,text,text,text,boolean) TO authenticated,service_role;
CREATE OR REPLACE VIEW public.v_user_profile_with_wallet WITH(security_barrier=true) AS  SELECT p.id,
    p.profile_id,
    p.name,
    p.gender,
    p.age,
    p."from",
    p.bio,
    p.interests,
    p.plan,
    p.verified,
    p.last_seen,
    p.settings,
    p.referral_code,
    p.referred_by,
    p.created_at,
    p.updated_at,
    p.avatar_url,
    p.isadmin,
    p.occupation,
    p.lookingfor,
    p.living_in,
    p.country,
    p.search_tsv,
    p.marital_status,
    p.from_country_code,
    p.living_in_country_code,
    p.living_in_code,
    p.from_code,
    p.marital,
    p.is_active_at,
    p.is_blocked,
    p.vip_number,
    p.is_vip,
    p.vip_until,
    p.last_seen_at,
    p.is_agent,
    p.staff_role,
    w.coins,
    w.gems,
    w.level,
    w.xp
   FROM profiles p
     LEFT JOIN wallets w ON w.user_id = p.id
  WHERE p.id=auth.uid() AND famo_private.quality_can_read_profile(p.id);
REVOKE ALL ON public.v_user_profile_with_wallet FROM PUBLIC,anon,authenticated; GRANT SELECT ON public.v_user_profile_with_wallet TO authenticated;
CREATE VIEW public.v_user_profile_public WITH(security_barrier=true) AS SELECT p.id,p.profile_id,p.name,p.gender,p.age,p."from",p.bio,p.interests,p.plan,p.verified,p.last_seen,p.avatar_url,p.occupation,p.lookingfor,p.living_in,p.country,p.marital_status,p.from_country_code,p.living_in_country_code,p.living_in_code,p.from_code,p.marital,p.is_active_at,p.vip_number,p.is_vip,p.vip_until,p.last_seen_at,w.level,w.xp,CASE WHEN p.staff_role IN ('manager','admin','moderator') THEN p.staff_role WHEN p.isadmin THEN 'admin' ELSE NULL END AS public_badge,CASE WHEN p.staff_role IN ('manager','admin') THEN p.staff_role WHEN p.staff_role IS NOT NULL THEN 'moderator' ELSE NULL END AS room_badge FROM public.profiles p LEFT JOIN public.wallets w ON w.user_id=p.id WHERE famo_private.quality_can_read_profile(p.id);
REVOKE ALL ON public.v_user_profile_public FROM PUBLIC,anon,authenticated; GRANT SELECT ON public.v_user_profile_public TO anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.get_agency_members_list(uuid,uuid) FROM PUBLIC,anon,authenticated;
DROP POLICY "live_room_messages_select_joined" ON public.live_room_messages;
DROP POLICY "lrm_select" ON public.live_room_messages;
DROP POLICY "lrm_select_in_room" ON public.live_room_messages;
DROP POLICY "room_messages_select_owner_or_participant" ON public.live_room_messages;
DROP POLICY "rooms_management_read" ON public.live_room_messages;
CREATE POLICY phase4_messages_admitted_read ON public.live_room_messages FOR SELECT TO authenticated USING(deleted_at IS NULL AND public.room_admission_access(room_id));
CREATE OR REPLACE VIEW public.v_live_room_messages WITH(security_barrier=true) AS  SELECT m.id,
    m.room_id,
    m.sender_user_id,
    COALESCE(p.name, 'User'::text) AS sender_name,
    p.avatar_url AS sender_avatar_url,
    m.content_type,
    m.content,
    m.created_at,
    m.deleted_at,
    m.attachment_url
   FROM live_room_messages m
     LEFT JOIN profiles p ON p.id = m.sender_user_id WHERE m.deleted_at IS NULL AND public.room_admission_access(m.room_id);
REVOKE ALL ON public.v_live_room_messages FROM PUBLIC,anon,authenticated; GRANT SELECT ON public.v_live_room_messages TO authenticated;
COMMIT;

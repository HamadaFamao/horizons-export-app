-- Read-only metadata queries; no source-data reads or Gift execution.
select jsonb_build_object(
'observed_at',clock_timestamp(),'server_version',current_setting('server_version'),
'track_commit_timestamp',current_setting('track_commit_timestamp'),'synchronous_commit',current_setting('synchronous_commit'),
'synchronous_standby_names',current_setting('synchronous_standby_names'),
'functions',(select coalesce(jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,
'arguments',pg_get_function_identity_arguments(p.oid),'owner',pg_get_userbyid(p.proowner),'security_definer',p.prosecdef,
'config',p.proconfig,'acl',p.proacl::text,'definition_md5',md5(pg_get_functiondef(p.oid)),'definition',pg_get_functiondef(p.oid))
order by n.nspname,p.proname,p.oid),'[]'::jsonb)
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.prokind='f'
and (p.proname like '%gift_request%' or p.proname in ('settle_stage_gift','send_gift_secure','send_profile_gift','send_post_gift','use_bag_gift','send_gift','send_live_room_gift'))),
'columns',(select coalesce(jsonb_agg(jsonb_build_object('schema',table_schema,'table',table_name,'column',column_name,
'type',data_type,'default',column_default,'nullable',is_nullable) order by table_schema,table_name,ordinal_position),'[]'::jsonb)
from information_schema.columns where table_schema in ('public','famo_private')
and table_name in ('gift_requests','sent_gifts','post_gifts','gifts','live_room_gift_events','broadcast_gift_provenance','live_pk_gifts','live_pk_team_gifts'))
) as evidence;

select jsonb_build_object(
'observed_at',clock_timestamp(),
'room_wrappers',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),'definition_md5',md5(pg_get_functiondef(p.oid)),'definition',pg_get_functiondef(p.oid),'security_definer',p.prosecdef,'acl',p.proacl::text)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='frontend_send_live_room_gift'),
'request_constraints',(select jsonb_agg(jsonb_build_object('name',c.conname,'definition',pg_get_constraintdef(c.oid))) from pg_constraint c where c.conrelid='famo_private.gift_requests'::regclass),
'source_triggers',(select jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid))) from pg_trigger t where not t.tgisinternal and t.tgrelid in ('public.sent_gifts'::regclass,'public.gifts'::regclass,'public.post_gifts'::regclass,'public.live_room_gift_events'::regclass))
) as evidence;

select p.oid::regprocedure::text as signature,md5(pg_get_functiondef(p.oid)) as definition_md5,has_function_privilege('anon',p.oid,'execute') as anon_execute,has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute,has_function_privilege('service_role',p.oid,'execute') as service_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and (p.proname like '%gift_request%' or p.proname in ('settle_stage_gift','send_gift_secure','send_profile_gift','send_post_gift','use_bag_gift','send_gift','send_live_room_gift','frontend_send_live_room_gift')) order by 1;

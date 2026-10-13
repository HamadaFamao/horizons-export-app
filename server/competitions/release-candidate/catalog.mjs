// Stable structural fingerprint: no user rows, timestamps, secrets or numeric OIDs.
export const catalogSQL = `select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value`;
export const hashSQL='select md5(value::text) hash from ('+catalogSQL+') catalog';
export const fingerprint=async c=>(await c.query(hashSQL)).rows[0].hash;
export const assertSQL=(hash,label)=>`do $release_check$ begin
 if (${hashSQL}) <> '${hash}' then raise exception 'competition_release_${label}_drift'; end if;
end $release_check$;`;
export const localGuard=`do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then
 raise exception 'competition_release_local_only';end if;
end$$;`;

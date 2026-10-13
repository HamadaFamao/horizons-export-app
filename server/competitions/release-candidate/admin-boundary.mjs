import {assertRuntimeMemberships,readRuntimeMemberships} from './role-management.mjs';
import assert from 'node:assert/strict';
export const adminLogin='famo_competition_admin_login';
export async function verifyAdminBoundary(c,{loginEnabled=false,allowInstallerManagement=false}={}){
 const r=(await c.query('select rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolcanlogin,rolconnlimit from pg_roles where rolname=$1',[adminLogin])).rows[0];
 assert.ok(r);for(const k of ['rolsuper','rolinherit','rolcreaterole','rolcreatedb','rolreplication','rolbypassrls'])assert.equal(r[k],false,k);
 assert.equal(r.rolcanlogin,loginEnabled);assert.equal(r.rolconnlimit,4);
 assertRuntimeMemberships(await readRuntimeMemberships(c,[adminLogin]),[],{allowInstallerManagement});
 assert.deepEqual((await c.query("select nspname from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'USAGE') order by 1",[adminLogin])).rows.map(x=>x.nspname),['famo_competition_admin']);
 assert.deepEqual((await c.query("select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and has_schema_privilege($1,n.oid,'USAGE') and has_function_privilege($1,p.oid,'EXECUTE') order by 1,2",[adminLogin])).rows,[{nspname:'famo_competition_admin',proname:'request',args:'p_actor uuid, p_session uuid, p_exp timestamp with time zone, p_series uuid, p_op text, p_input jsonb'}]);
 assert.deepEqual((await c.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and case when c.relkind in('r','v','m','p') then (has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')) when c.relkind='S' then has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE') else false end",[adminLogin])).rows,[]);
 assert.equal((await c.query("select has_database_privilege($1,current_database(),'CREATE') or exists(select 1 from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'CREATE')) ok",[adminLogin])).rows[0].ok,false);
 return {login:adminLogin,applicationEntrypoints:1,directPrivileges:0,memberships:0};
}

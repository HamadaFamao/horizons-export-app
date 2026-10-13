import {assertRuntimeMemberships,readRuntimeMemberships} from '../../competitions/release-candidate/role-management.mjs';
import assert from 'node:assert/strict';
export const memberLogins=Object.freeze({read:'famo_competition_read_login',identity:'famo_identity_login',cleanup:'famo_media_cleanup_login'});
export async function verifyMemberBoundary(c,login,{loginEnabled=true,allowInstallerManagement=false}={}){
 assert.ok(Object.values(memberLogins).includes(login));
 const r=(await c.query('select rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolcanlogin,rolconnlimit from pg_roles where rolname=$1',[login])).rows[0];assert.ok(r);
 for(const key of ['rolsuper','rolinherit','rolcreaterole','rolcreatedb','rolreplication','rolbypassrls'])assert.equal(r[key],false,key);
 assert.equal(r.rolcanlogin,loginEnabled);assert.equal(r.rolconnlimit,login===memberLogins.cleanup?2:4);
 assertRuntimeMemberships(await readRuntimeMemberships(c,[login]),[],{allowInstallerManagement});
 assert.deepEqual((await c.query("select nspname from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'USAGE') order by 1",[login])).rows.map(x=>x.nspname),['famo_member_api']);
 assert.deepEqual((await c.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and has_schema_privilege($1,n.oid,'USAGE') and has_function_privilege($1,p.oid,'EXECUTE') order by 1",[login])).rows.map(x=>x.proname),[login===memberLogins.cleanup?'cleanup':'request']);
 assert.deepEqual((await c.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and case when c.relkind in('r','v','m','p') then (has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')) when c.relkind='S' then has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE') else false end",[login])).rows,[]);
 assert.equal((await c.query("select has_database_privilege($1,current_database(),'CREATE') or exists(select 1 from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'CREATE')) ok",[login])).rows[0].ok,false);
 return {login,applicationEntrypoints:1,directPrivileges:0,memberships:0};
}

import assert from 'node:assert/strict';
export const gatewayLogin='famo_competition_gateway_login';
export const machineRole='famo_competition_machine_host';
const id=s=>'"'+s.replaceAll('"','""')+'"';
export async function boundarySQL(c){
 const schemas=(await c.query("select nspname from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'USAGE') order by 1",[machineRole])).rows.map(r=>r.nspname);
 assert.deepEqual(schemas,['famo_competition_machine','public'],'Unexpected pre-existing schema access requires review');
 const roles=(await c.query("select rolname from pg_roles where rolname<>$1 and has_schema_privilege(rolname,'public','USAGE') order by 1",[machineRole])).rows.map(r=>r.rolname);
 assert.ok(!roles.includes(gatewayLogin));
 return `-- Preserve all existing role access, excluding the machine host. New roles require review.
${roles.map(r=>'grant usage on schema public to '+id(r)+';').join('\n')}
revoke usage on schema public from public;
create role ${gatewayLogin} nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
grant ${machineRole} to ${gatewayLogin} with admin false, inherit false, set true;
alter role ${gatewayLogin} set search_path=pg_catalog;
alter role ${gatewayLogin} set statement_timeout='10s';
alter role ${gatewayLogin} set lock_timeout='1s';
alter role ${gatewayLogin} set idle_in_transaction_session_timeout='15s';
`;
}
export async function verifyBoundary(c,{loginEnabled=false}={}){
 const roles=(await c.query('select rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolcanlogin from pg_roles where rolname=any($1)',[[gatewayLogin,machineRole]])).rows;
 assert.equal(roles.length,2);
 for(const r of roles){for(const k of ['rolsuper','rolinherit','rolcreaterole','rolcreatedb','rolreplication','rolbypassrls'])assert.equal(r[k],false,r.rolname+' '+k);assert.equal(r.rolcanlogin,r.rolname===gatewayLogin&&loginEnabled);}
 const memberships=(await c.query('select pg_get_userbyid(roleid) role,pg_get_userbyid(member) member,admin_option,inherit_option,set_option from pg_auth_members where member=any($1::regrole[]) or roleid=any($1::regrole[]) order by 1,2',[[gatewayLogin,machineRole]])).rows;
 assert.deepEqual(memberships,[{role:machineRole,member:gatewayLogin,admin_option:false,inherit_option:false,set_option:true}]);
 for(const role of [gatewayLogin,machineRole]){
  const reachable=(await c.query("select nspname from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'USAGE') order by 1",[role])).rows.map(r=>r.nspname);
  assert.deepEqual(reachable,role===gatewayLogin?[]:['famo_competition_machine']);
  const functions=(await c.query("select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and has_schema_privilege($1,n.oid,'USAGE') and has_function_privilege($1,p.oid,'EXECUTE') order by 1",[role])).rows.map(r=>r.signature);
  assert.deepEqual(functions,role===gatewayLogin?[]:['famo_competition_machine.key(uuid,uuid)','famo_competition_machine.step(uuid,uuid,text,timestamp with time zone,uuid)']);
  const writes=(await c.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and case when c.relkind in('r','v','m','p') then (has_table_privilege($1,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege($1,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')) else false end",[role])).rows;
  assert.deepEqual(writes,[]);
  assert.equal((await c.query("select exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and case when c.relkind='S' then has_sequence_privilege($1,c.oid,'USAGE,SELECT,UPDATE') else false end) ok",[role])).rows[0].ok,false);
  assert.equal((await c.query("select has_database_privilege($1,current_database(),'CREATE') ok",[role])).rows[0].ok,false);
  assert.equal((await c.query("select exists(select 1 from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege($1,oid,'CREATE')) ok",[role])).rows[0].ok,false);
 }
 return {login:gatewayLogin,machineRole,applicationEntrypoints:2,directTablePrivileges:0,otherRoleMemberships:0};
}

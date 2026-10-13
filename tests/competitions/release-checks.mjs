import assert from 'node:assert/strict';
import {installReleasePackage} from '../../server/competitions/release-candidate/package.mjs';
import {gatewayLogin,machineRole,verifyBoundary} from '../../server/competitions/release-candidate/boundary.mjs';
import {provisionLocalGateway} from './gateway-login.fixture.mjs';
export async function prepareRelease({f,check}){
 const usage=(await f.q("select rolname,has_schema_privilege(rolname,'public','USAGE') allowed from pg_roles order by 1")).rows;
 await check('standalone package refuses predecessor drift before creating any machine authority',async()=>{
  const original=(await f.q("select pg_get_functiondef('public.get_server_time_ms()'::regprocedure) source")).rows[0].source;
  const changed=original.replace('AS $function$','AS $function$\n-- unexpected predecessor drift');
  assert.notEqual(changed,original);
  try{
   await f.q(changed);
   await assert.rejects(()=>installReleasePackage(f.db),/predecessor_drift/);
   assert.equal((await f.q("select to_regnamespace('famo_competition_machine') value")).rows[0].value,null);
  }finally{await f.q(original);}
 });
 await check('interruption between the two migration files rolls back all new authority and preserves predecessors',async()=>{
  const wrapped={pool:{options:f.db.pool.options,connect:async()=>{const c=await f.db.pool.connect();return {release:()=>c.release(),query:(text,params)=>{
   if(text.includes('create role famo_competition_gateway_login'))throw Error('injected_local_install_interruption');
   return c.query(text,params);
  }};}}};
  await assert.rejects(()=>installReleasePackage(wrapped),/injected_local_install_interruption/);
  assert.equal((await f.q("select to_regnamespace('famo_competition_machine') value")).rows[0].value,null);
  assert.equal((await f.q("select count(*)::int n from pg_roles where rolname like 'famo_competition_machine%' or rolname='famo_competition_gateway_login'")).rows[0].n,0);
 });
 let installed;
 await check('complete ordered SQL installs on a fresh accepted predecessor and exact replay is a no-op',async()=>{
  installed=await installReleasePackage(f.db);
  assert.equal(installed.migrations.length,2);
  assert.deepEqual(await installReleasePackage(f.db),{alreadyInstalled:true});
  await verifyBoundary(f.db.pool);
 });
 await check('all previous role schema access survives except the explicitly isolated machine host',async()=>{
  for(const r of usage){
   const expected=r.rolname===machineRole?false:r.allowed;
   assert.equal((await f.q("select has_schema_privilege($1,'public','USAGE') allowed",[r.rolname])).rows[0].allowed,expected,r.rolname);
  }
 });
 let pool;
 await check('dedicated login uses real SCRAM authentication and rejects a wrong password',async()=>{
  pool=await provisionLocalGateway(f.db);
  assert.equal((await pool.query('select session_user::text name')).rows[0].name,gatewayLogin);
  await verifyBoundary(pool,{loginEnabled:true});
 });
 await check('gateway login cannot assume human/Admin/service roles, read data, modify schemas or spoof claims into legacy RPCs',async()=>{
  for(const sql of ['set role postgres','set role authenticated','set role service_role','set role famo_competition_grant_host',
   'select * from public.profiles','select * from public.wallets','select * from auth.users',
   'select * from famo_competition_machine.requests','create table public.gateway_escape(id int)']){
   await assert.rejects(()=>pool.query(sql),e=>e.code==='42501',sql);
  }
  const c=await pool.connect();try{
   await c.query("begin;set local role famo_competition_machine_host;select set_config('request.jwt.claim.role','service_role',true)");
   await assert.rejects(()=>c.query('select public.get_server_time_ms()'),e=>e.code==='42501');
  }finally{await c.query('rollback');c.release();}
 });
 return {pool,installed};
}

import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';
import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {adminLogin,verifyAdminBoundary} from '../../server/competitions/release-candidate/admin-boundary.mjs';
import {provisionLocalGateway} from './gateway-login.fixture.mjs';
export async function completeAdminFixture(check,{afterComplete}={}){
 let installed;const f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
  const q=(s,p)=>db.pool.query(s,p);const original=await fingerprint({query:q});
  await check('full package rejects catalog drift before creating any new authority',async()=>{
   await q('create function public.local_bundle_drift() returns int language sql as $$select 1$$');
   await assert.rejects(()=>installCompletePackage(db),/complete_predecessor_drift/);
   assert.equal((await q("select to_regnamespace('famo_competitions') n")).rows[0].n,null);
   await q('drop function public.local_bundle_drift()');assert.equal(await fingerprint({query:q}),original);
  });
  await check('interruption between complete stack and Admin boundary rolls all schema and role changes back',async()=>{
   const wrapped={pool:{options:db.pool.options,async connect(){const c=await db.pool.connect();return {release:()=>c.release(),async query(s,p){
    if(typeof s==='string'&&s.includes('create role famo_competition_admin_login'))throw Error('injected_install_interruption');return c.query(s,p);
   }};}}};
   await assert.rejects(()=>installCompletePackage(wrapped),/injected_install_interruption/);
   assert.equal(await fingerprint({query:q}),original);
  });
  await check('complete SQL installs atomically from fresh A11/Auth and exact replay is a no-op',async()=>{
   installed=await installCompletePackage(db);assert.equal(installed.alreadyInstalled,false);
   assert.deepEqual(await installCompletePackage(db),{alreadyInstalled:true});await verifyAdminBoundary({query:q});
  });
  if(afterComplete)await afterComplete(db);
 }});
 try{
  f.q=(s,p)=>f.db.pool.query(s,p);f.sessions={};f.installed=installed;
  f.login=async(name='owner')=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);f.sessions[name]=r.data;return 'Bearer '+r.data.access_token;};
  await f.setPermission('viewer',{can_view_competitions:true,can_review_competition_results:true});
  for(const name of ['owner','viewer','ordinary'])await f.login(name);
  const unchanged=(await f.q(workerPredecessorsSQL)).rows;
  f.assertAuthority=async()=>assert.deepEqual((await f.q(workerPredecessorsSQL)).rows,unchanged);
  f.adminPool=await provisionLocalGateway(f.db,{role:adminLogin});
  await check('restricted SCRAM login has one private API, no tables or role escalation',async()=>{
   await verifyAdminBoundary({query:(s,p)=>f.adminPool.query(s,p)},{loginEnabled:true});
   for(const role of ['postgres','authenticated','service_role','famo_competition_grant_host','famo_competition_machine_host'])await assert.rejects(()=>f.adminPool.query('set role '+role),e=>e.code==='42501');
   for(const query of ["select * from public.profiles","select * from auth.sessions","select * from famo_competitions.cycles","select famo_competition_admin.pool(null)"])await assert.rejects(()=>f.adminPool.query(query),e=>e.code==='42501');
   for(const role of ['anon','authenticated','service_role','famo_competition_gateway_login'])assert.equal((await f.q("select has_function_privilege($1,'famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb)','EXECUTE') ok",[role])).rows[0].ok,false);
  });
  const oldStop=f.stop;f.stop=async()=>{await f.adminPool.end();await oldStop();};return f;
 }catch(e){await f.adminPool?.end();await f.stop();throw e;}
}

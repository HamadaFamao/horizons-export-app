import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';import {installMemberStack,provisionMemberPools} from './member-connections.fixture.mjs';
import {installMemberConnections} from '../../server/security/release-candidate/member-connections.mjs';
import {memberLogins,verifyMemberBoundary} from '../../server/security/release-candidate/member-boundary.mjs';
import {createMemberCaller,createRestrictedCleanup} from '../../server/security/release-candidate/member-client.mjs';
const targetRehearsal=process.env.COMPETITION_TARGET_REHEARSAL==='true';const out=targetRehearsal?'docs/competitions/evidence/target-runtime-2026-10-13/member':'docs/competitions/evidence/member-connections-2026-10-13/sql';fs.mkdirSync(out,{recursive:true});
const checks=[];let f,pools,failed;
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,initialCycleDate:targetRehearsal?'2030-01-07':'2030-01-06',installCompetition:async db=>{if(targetRehearsal)return (await import('./target-installer-rehearsal.mjs')).installTargetRehearsal(db);await installMemberStack(db);await check('exact installed package is a no-op before credential activation',async()=>assert.deepEqual(await installMemberConnections(db),{alreadyInstalled:true}));}});
 f.allowInstallerManagement=targetRehearsal;pools=await provisionMemberPools(f.db);const q=(s,p)=>f.db.pool.query(s,p),auth=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return {bearer:'Bearer '+r.data.access_token,claims:JSON.parse(Buffer.from(r.data.access_token.split('.')[1],'base64url'))};};
 const caller=key=>createMemberCaller({...f,pool:pools[key+'Pool'],login:memberLogins[key]});const identity=caller('identity'),read=caller('read');let editor=await auth('editor'),ordinary=await auth('ordinary');
 await check('three SCRAM roles have only one entry point, no application tables, clients or role escalation',async()=>{
  for(const [key,login] of Object.entries(memberLogins)){
   const pool=pools[key+'Pool'];await verifyMemberBoundary({query:(s,p)=>pool.query(s,p)},login,{allowInstallerManagement:targetRehearsal});
   for(const r of ['postgres','authenticated','service_role','famo_identity_name_writer'])await assert.rejects(()=>pool.query('set role '+r),e=>e.code==='42501');
   for(const s of ['select * from public.profiles','select * from auth.sessions','select * from famo_competitions.cycles','select * from famo_member_api.commit_checks'])await assert.rejects(()=>pool.query(s),e=>e.code==='42501');
  }
  for(const role of ['anon','authenticated','service_role'])for(const fun of ['famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)','famo_member_api.cleanup(text,uuid)'])assert.equal((await q('select has_function_privilege($1,$2,\'EXECUTE\') ok',[role,fun])).rows[0].ok,false);
 });
 await check('live Auth reads and own-name writes use current identity; other profiles and protected fields stay unchanged',async()=>{
  await assert.rejects(()=>pools.identityPool.query("select famo_member_api.save_name('Bypass')"),e=>e.code==='42501');
  const original=(await q('select id,name,isadmin,vip_number from profiles order by id')).rows;
  const profile=await identity(editor.bearer,'profile');assert.equal(profile.viewer_id,f.users.editor.id);
  await identity(editor.bearer,'save_name',{name:'Restricted own name'});assert.equal((await q('select name from profiles where id=$1',[f.users.editor.id])).rows[0].name,'Restricted own name');
  const after=(await q('select id,name,isadmin,vip_number from profiles order by id')).rows;
  assert.deepEqual(after,original.map(r=>r.id===f.users.editor.id?{...r,name:'Restricted own name'}:r));
  assert.equal((await identity(ordinary.bearer,'profile')).viewer_id,f.users.ordinary.id);
  const list=await read(editor.bearer,'list');assert.equal(list.user_id,f.users.editor.id);assert.deepEqual(list.competitions,[]);
  assert.equal((await read(editor.bearer,'detail',{cycle:randomUUID()})).competition,null);
 });
 await check('cross-purpose operations, forged session ownership, expired claims and missing cutoff context fail closed',async()=>{
  await assert.rejects(()=>identity(editor.bearer,'list'),e=>e.code==='42501');await assert.rejects(()=>read(editor.bearer,'save_name',{name:'Denied'}),e=>e.code==='42501');
  await assert.rejects(()=>read(editor.bearer,'detail',{}),e=>e.code==='22023');
  const args=[f.users.ordinary.id,editor.claims.session_id,new Date(editor.claims.exp*1000),f.seriesId,'profile','{}'];
  await assert.rejects(()=>pools.identityPool.query('select famo_member_api.request($1,$2,$3,$4,$5,$6)',args),e=>e.code==='28000');
  args[0]=f.users.editor.id;args[2]=new Date(0);await assert.rejects(()=>pools.identityPool.query('select famo_member_api.request($1,$2,$3,$4,$5,$6)',args),e=>e.code==='28000');
 });
 const held=async({op='save_name',input={name:'Must roll back'},revoke,restore,code='42501'})=>{
  const before=(await q('select name from profiles where id=$1',[f.users.editor.id])).rows[0].name,c=await pools.identityPool.connect();
  try{await c.query('begin');await c.query('select famo_member_api.request($1,$2,$3,$4,$5,$6)',[f.users.editor.id,editor.claims.session_id,new Date(editor.claims.exp*1000),f.seriesId,op,JSON.stringify(input)]);await revoke();await assert.rejects(()=>c.query('commit'),e=>e.code===code);}
  finally{await c.query('rollback');c.release();if(restore)await restore();}
  assert.equal((await q('select name from profiles where id=$1',[f.users.editor.id])).rows[0].name,before);
 };
 await check('REVOKE EXECUTE before COMMIT rolls the name write back',()=>held({revoke:()=>q('revoke execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) from famo_identity_login'),restore:()=>q('grant execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_identity_login')}));
 await check('NOLOGIN before COMMIT invalidates even the existing pooled connection',()=>held({revoke:()=>q('alter role famo_identity_login nologin'),restore:()=>q('alter role famo_identity_login login')}));
 await check('logout before COMMIT rejects a pending write and allows a clean new login',async()=>{
  await held({revoke:async()=>{const r=await f.auth('/logout',{token:editor.bearer.slice(7),method:'POST'});assert.equal(r.status,204);},code:'28000'});editor=await auth('editor');assert.equal((await identity(editor.bearer,'profile')).viewer_id,f.users.editor.id);
 });
 await check('ban during a pending read blocks delivery; unban restores access with no leaked pooled claims',async()=>{
  await held({op:'profile',input:{},revoke:()=>q('update profiles set is_blocked=true where id=$1',[f.users.editor.id]),restore:()=>q('update profiles set is_blocked=false where id=$1',[f.users.editor.id])});
  assert.equal((await identity(ordinary.bearer,'profile')).viewer_id,f.users.ordinary.id);
  const c=await pools.identityPool.connect();try{assert.equal((await c.query("select nullif(current_setting('request.jwt.claim.sub',true),'') value")).rows[0].value,null);}finally{c.release();}
 });
 await check('cleanup needs its own credential; revocation prevents cleanup and restores safely',async()=>{
  const cleanup=createRestrictedCleanup({pool:pools.cleanupPool,allowInstallerManagement:targetRehearsal,store:{remove:()=>{throw Error('No objects expected');}}});assert.deepEqual(await cleanup(),{claimed:0,removed:0,failed:0});
  await q('alter role famo_media_cleanup_login nologin');try{await assert.rejects(()=>cleanup());}finally{await q('alter role famo_media_cleanup_login login');}
  assert.deepEqual(await cleanup(),{claimed:0,removed:0,failed:0});
  assert.equal((await q('select count(*)::int n from famo_member_api.commit_checks')).rows[0].n,0);
 });
}catch(e){failed=e;console.error(e.stack);}
finally{if(pools)await Promise.allSettled(Object.values(pools).map(p=>p.end()));if(f)await f.stop();fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,checks,passed:checks.length,failed:failed?1:0,error:failed?.message,productionMutation:false},null,2)+'\n');}
if(failed)process.exitCode=1;
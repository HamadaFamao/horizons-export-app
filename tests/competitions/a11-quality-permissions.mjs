import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {privateStorageFixture} from './private-storage-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {installPrivateQuality} from '../../server/security/local-candidate/install-private-quality.mjs';
import {installQualityWizard} from '../../server/security/local-candidate/install-quality-wizard.mjs';
import {startLocalCompetitionService} from '../../server/competitions/local-candidate/local-service.mjs';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {readA11} from './a11-full-baseline.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const advisorFixes=process.env.COMPETITION_A11_ADVISOR_FIXES==='true';
const viewFixes=process.env.COMPETITION_VIEW_DISCLOSURE_FIXES==='true';
const out=resolve(viewFixes?'docs/competitions/evidence/view-security-2026-10-13/a11':advisorFixes?'docs/competitions/evidence/a11-advisor-2026-10-13':'docs/competitions/evidence/a11-quality-2026-10-13');fs.mkdirSync(out,{recursive:true});
const results=[],releases=[];let f,storage,service,failed,gate,preservation;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function hold(op){let enter,release;const reached=new Promise(r=>enter=r),wait=new Promise(r=>release=r);gate={op,enter,wait};releases.push(release);return {reached,release};}
try{
 f=await fullAuthFixture({a11FullComposition:true,a11AdvisorFixes:advisorFixes,viewDisclosureFixes:viewFixes});
 const q=(s,p)=>f.db.pool.query(s,p);
 const before=(await q(functionSnapshotSQL)).rows,authority=(await q(existingAuthoritySQL)).rows;
 await installIdentitySource(f.db);await installPrivateStorage(f.db);const quality=await installPrivateQuality(f.db);await installQualityWizard(f.db);
 await q("insert into famo_private.quality_gate_config(singleton,enabled,existing_before) values(true,true,'2000-01-01') on conflict(singleton) do update set enabled=true,existing_before='2000-01-01'");
 storage=await privateStorageFixture({jwks:f.jwks});
 const wrap=async(op,args)=>{const value=await storage.store[op](...args);if(gate?.op===op){const h=gate;gate=null;h.enter();await h.wait;}return value;};
 service=await startLocalCompetitionService({localOnly:'synthetic',pgPort:f.db.pool.options.port,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks,
  store:{...storage.store,put:(...a)=>wrap('put',a),read:(...a)=>wrap('read',a)},enableQualityWizard:true,intervalMs:100});
 const sessions={};
 for(const name of ['owner','editor','ordinary']){const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;}
 const rest=async(path,name='ordinary',method='GET',body)=>{
  const r=await fetch(f.restURL+path,{method,headers:{...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},
   body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
  const raw=await r.text();return {status:r.status,data:raw?JSON.parse(raw):null};
 };
 const api=async(path='/identity/profile',name='ordinary',method='GET',body,extra={})=>{
  const r=await fetch(service.url+'/__competition_local/api'+path,{method,headers:{Origin:service.url,...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),
   ...(body?{'Content-Type':Buffer.isBuffer(body)?'image/png':'application/json'}:{}),...extra},body:body?(Buffer.isBuffer(body)?body:JSON.stringify(body)):undefined,
   signal:AbortSignal.timeout(20000)});
  const bytes=Buffer.from(await r.arrayBuffer());return {status:r.status,data:r.headers.get('content-type')?.includes('json')?JSON.parse(bytes):null,bytes};
 };
 const head=async name=>{const r=await api('/identity/avatar',name);assert.equal(r.status,200);return r.data;};
 const png=await sharp({create:{width:96,height:96,channels:3,background:'#3969ac'}}).png().toBuffer();
 const upload=async(name,bytes=png)=>api('/identity/avatar',name,'POST',bytes,{'Idempotency-Key':randomUUID(),'If-Match':'"'+((await head(name)).revision||'none')+'"'});
 const remove=async name=>api('/identity/avatar',name,'DELETE',null,{'Idempotency-Key':randomUUID(),'If-Match':'"'+((await head(name)).revision||'none')+'"'});
 const ordinary=f.users.ordinary.id,editor=f.users.editor.id;
 await check('full archived A11 columns, native signup triggers and allocator survive real GoTrue setup',async()=>{
  assert.equal(f.a11.functions,668);assert.equal(f.a11.incomingProfileFKs,169);
  const p=(await q('select profile_id from profiles')).rows;assert.equal(p.length,5);assert.equal(new Set(p.map(p=>p.profile_id)).size,5);
  const cols=(await q("select attname name,attacl::text[] acl from pg_attribute where attrelid='profiles'::regclass and attnum>0 and not attisdropped order by attnum")).rows;
  for(const c of readA11('poststate.json').profile.columns)assert.deepEqual(cols.find(x=>x.name===c.name).acl?.sort()??null,c.acl?.sort()??null);
  const grants=(await q("select has_sequence_privilege('authenticated','profile_id_seq','USAGE') u,has_sequence_privilege('authenticated','profile_id_seq','UPDATE') w,has_sequence_privilege('anon','profile_id_seq','USAGE') a")).rows[0];
  assert.deepEqual(grants,{u:true,w:false,a:false});
  assert.equal((await q("select to_regnamespace('competition_auth_ui_fixture') x")).rows[0].x,null);
 });
 await check('real Data API denies protected fields for ordinary, Staff and anonymous while trusted self view stays caller-bound',async()=>{
  for(const name of ['ordinary','editor',null]){
   const r=await rest('/profiles?select=settings,staff_role,isadmin,vip_until',name);
   assert.ok([401,403].includes(r.status));assert.equal(r.data.code,'42501');
  }
  for(const name of ['ordinary','editor']){
   const r=await rest('/v_user_profile_with_wallet?select=*',name);assert.equal(r.status,200);assert.equal(r.data.length,1);assert.equal(r.data[0].id,f.users[name].id);
   assert.equal((await rest('/v_user_profile_with_wallet?select=id&id=eq.'+f.users.owner.id,name)).data.length,0);
  }
 });
 await check('incomplete self can save name through real A11 RLS, while VIP/roles/identity writes remain denied',async()=>{
  const r=await api('/identity/profile','ordinary','POST',{name:'Local Auth ordinary'});assert.equal(r.status,200);assert.equal(r.data.complete,false);
  for(const body of [{staff_role:'manager'},{isadmin:true},{vip_until:'2099-01-01'},{id:editor},{profile_id:990001}]){
   const denied=await rest('/profiles?id=eq.'+ordinary+'&select=id','ordinary','PATCH',body);assert.equal(denied.status,403);assert.equal(denied.data.code,'42501');
  }
  const forged=await api('/identity/profile','ordinary','POST',{name:'Spoof',user_id:editor});assert.equal(forged.status,400);
 });
 await check('private acceptance enables Quality and allowed browsing; cross-account writes stay denied and Staff presentation remains accepted',async()=>{
  assert.equal((await upload('ordinary')).status,200);assert.equal((await upload('editor')).status,200);
  assert.equal((await api('/identity/profile')).data.complete,true);
  const denied=await rest('/profiles?id=eq.'+editor+'&select=id,name','ordinary','PATCH',{name:'Not allowed'});assert.equal(denied.status,200);assert.deepEqual(denied.data,[]);
  const allowed=await rest('/profiles?id=eq.'+ordinary+'&select=id,name','editor','PATCH',{name:'Staff display edit'});assert.equal(allowed.status,200);assert.equal(allowed.data[0].id,ordinary);
  assert.equal((await api('/identity/profile','ordinary','POST',{name:'Local Auth ordinary'})).status,200);
 });
 await check('private image bytes and references remain inaccessible through public schema or another verified account',async()=>{
  const mine=await head('ordinary'),path='/identity/avatar/image/'+mine.asset_id+'.png';
  assert.equal((await api(path)).status,200);assert.equal((await api(path,'editor')).status,404);
  const own=(await rest('/v_user_profile_with_wallet?select=id,avatar_url')).data[0];assert.equal(own.avatar_url,null);
  const key=(await q('select object_key from famo_identity.avatars where user_id=$1',[ordinary])).rows[0].object_key;
  const raw=await storage.raw('/object/authenticated/competition-private-avatars/'+key,{headers:{Authorization:'Bearer '+sessions.ordinary.access_token}});
  assert.ok([400,401,403,404].includes(raw.status));await raw.arrayBuffer();
  for(const role of ['anon','authenticated','service_role']){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);await assert.rejects(c.query('select * from famo_identity.avatars'),e=>e.code==='42501');}finally{await c.query('rollback');c.release();}
  }
 });
 // Non-profile sequence ACLs are absent from the archive. Explicit synthetic IDs isolate the accepted ban policy; no grant is invented.
 let banID=1000;
 const ban=(target,extra={})=>rest('/user_bans','owner','POST',{id:++banID,user_id:target,banned_by:f.users.owner.id,reason:'Synthetic A11 test',is_active:true,...extra});
 const clearBan=target=>rest('/user_bans?user_id=eq.'+target,'owner','DELETE');
 await check('real user_bans compatibility allows Staff management and own bootstrap, and denies ordinary management/cross-user reads',async()=>{
  const b=await ban(ordinary,{is_active:false});assert.equal(b.status,201);assert.equal(b.data.length,1);
  const own=await rest('/user_bans?select=banned_until,is_active&user_id=eq.'+ordinary);assert.equal(own.status,200);assert.equal(own.data.length,1);
  assert.deepEqual((await rest('/user_bans?select=user_id&user_id=eq.'+ordinary,'editor')).data.map(r=>r.user_id),[ordinary]);
  const denied=await rest('/user_bans','ordinary','POST',{id:++banID,user_id:editor,is_active:true});assert.equal(denied.status,403);
  await clearBan(ordinary);await ban(editor,{is_active:false});
  assert.deepEqual((await rest('/user_bans?select=user_id&user_id=eq.'+editor)).data,[]);await clearBan(editor);
 });
 await check('active permanent and temporary bans block Wizard and protected photos; expired/inactive bans retain access',async()=>{
  const path='/identity/avatar/image/'+(await head('ordinary')).asset_id+'.png';
  for(const config of [{banned_until:null},{banned_until:new Date(Date.now()+60000).toISOString()}]){
   assert.equal((await ban(ordinary,config)).status,201);
   assert.equal((await api()).status,403);assert.equal((await api(path)).status,403);
   assert.equal((await rest('/user_bans?select=is_active&user_id=eq.'+ordinary)).status,200);
   assert.equal((await clearBan(ordinary)).status,200);
  }
  for(const config of [{banned_until:new Date(Date.now()-60000).toISOString()},{is_active:false,banned_until:null}]){
   await ban(ordinary,config);assert.equal((await api()).status,200);await clearBan(ordinary);
  }
 });
 await check('token refresh retains current rights and session; a ban committed during protected image read suppresses bytes',async()=>{
  const old=sessions.ordinary,refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:old.refresh_token}});
  assert.equal(refreshed.status,200);sessions.ordinary=refreshed.data;
  const claims=s=>JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));
  assert.equal(claims(old).session_id,claims(sessions.ordinary).session_id);assert.equal((await api()).status,200);
  const path='/identity/avatar/image/'+(await head('ordinary')).asset_id+'.png',h=hold('read'),pending=api(path);
  await h.reached;await ban(ordinary);h.release();assert.equal((await pending).status,403);
  assert.equal((await api()).status,403);await clearBan(ordinary);
 });
 await check('ban during upload prevents acceptance despite a completed private PUT, and retry after unban cannot bypass the current revision',async()=>{
  const pink=await sharp({create:{width:96,height:96,channels:3,background:'#ae4968'}}).png().toBuffer();
  const before=await head('ordinary'),key=randomUUID(),headers={'Idempotency-Key':key,'If-Match':'"'+before.revision+'"'},h=hold('put');
  const pending=api('/identity/avatar','ordinary','POST',pink,headers);await h.reached;await ban(ordinary);h.release();
  assert.equal((await pending).status,403);await clearBan(ordinary);assert.equal((await head('ordinary')).asset_id,before.asset_id);
  const r=await api('/identity/avatar','ordinary','POST',pink,headers);assert.equal(r.status,200);
  assert.equal((await q('select count(*)::int n from famo_identity.media_commands where user_id=$1 and request_key=$2',[ordinary,key])).rows[0].n,1);
 });
 await check('Staff revocation takes effect with the old token and remains denied after refresh',async()=>{
  await q('update profiles set staff_role=null where id=$1',[editor]);
  let r=await rest('/profiles?id=eq.'+ordinary+'&select=id','editor','PATCH',{name:'Denied old token'});assert.equal(r.status,200);assert.deepEqual(r.data,[]);
  const renewed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:sessions.editor.refresh_token}});assert.equal(renewed.status,200);sessions.editor=renewed.data;
  r=await rest('/user_bans','editor','POST',{id:++banID,user_id:ordinary,is_active:true});assert.equal(r.status,403);
  await q("update profiles set staff_role='moderator' where id=$1",[editor]);
 });
 await check('logout revokes the old access token at the private boundary, and delete immediately revokes Quality',async()=>{
  assert.equal((await remove('ordinary')).status,200);assert.equal((await api()).data.complete,false);
  assert.equal((await f.auth('/logout',{token:sessions.ordinary.access_token,method:'POST'})).status,204);
  assert.equal((await api()).status,401);
 });
 await check('all full A11 authority remains intact except the previously accepted private Quality predicate; no Competition rewards run',async()=>{
  const after=(await q(functionSnapshotSQL)).rows;
  assert.equal(after.length,before.length);
  for(const old of before){const current=after.find(r=>r.schema===old.schema&&r.name===old.name&&r.arguments===old.arguments);assert.ok(current);
   if(old.schema==='famo_private'&&old.name==='quality_complete'){for(const k of ['owner','acl','security_definer','config'])assert.deepEqual(current[k],old[k]);}
   else assert.deepEqual(current,old);
  }
  assert.deepEqual((await q(existingAuthoritySQL)).rows,authority);
  assert.equal((await q("select count(*)::int n from pg_publication_tables where tablename='profiles'")).rows[0].n,0);
  assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  preservation={sourceFunctions:668,unchangedFunctions:667,acceptedQualityChange:quality.changedExistingFunctions,policiesTriggersACLUnchanged:true};
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 releases.forEach(r=>r());if(service)await service.stop();if(storage)await storage.stop();if(f)await f.stop();
 fs.writeFileSync(out+'/permissions.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,
  fullA11:f?.a11,preservation,realAuthProvider:f?.evidence,privateStorage:storage?.evidence,productionMutation:false,realDataMigration:false,
  competitionRewardGrants:0,banInsertProbe:'Explicit synthetic IDs; other sequence ACLs absent from archive, no grants invented',syntheticSignupTriggers:'original triggers create only disposable fixture wallet/reward bootstrap rows',cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

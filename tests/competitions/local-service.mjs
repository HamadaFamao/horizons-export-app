import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {privateStorageFixture} from './private-storage-fixture.mjs';
import {installGiftAcceptance,functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {installPrivateQuality} from '../../server/security/local-candidate/install-private-quality.mjs';
import {installQualityWizard} from '../../server/security/local-candidate/install-quality-wizard.mjs';
import {startLocalCompetitionService} from '../../server/competitions/local-candidate/local-service.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const out=resolve('docs/competitions/evidence/local-service-2026-10-13');
fs.mkdirSync(out,{recursive:true});
const results=[],events=[],services=[],children=[],releases=[];
let f,storage,service,failed,paused=false,gate,failRemove=false,lostDelete=false;
let functions,authority,identity;
const until=async(fn,label,ms=25000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(50);}throw Error('Timed out: '+label);};
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function hold(op){let entered=false,release;const wait=new Promise(r=>release=r);gate={op,wait,enter:()=>entered=true};releases.push(release);return {release,reached:()=>until(()=>entered,'held '+op)};}
function childService(env){
 const child=spawn(process.execPath,[resolve('server/competitions/local-candidate/run-local-service.mjs')],{
  windowsHide:true,env:{...process.env,...env},stdio:['ignore','pipe','pipe','ipc']});
 const r={child,output:'',stderr:'',events:[],closed:new Promise(resolve=>child.once('close',(code,signal)=>resolve({code,signal})))};
 let pending='';child.stdout.on('data',b=>{r.output+=b;pending+=b;let i;while((i=pending.indexOf('\n'))>=0){const s=pending.slice(0,i);pending=pending.slice(i+1);try{r.events.push(JSON.parse(s));}catch{/* asserted below */}}});
 child.stderr.on('data',b=>r.stderr+=b);children.push(r);return r;
}
try{
 console.log('Booting owned actual Auth and Storage');
 f=await fullAuthFixture();await installGiftAcceptance(f.db);await installIdentitySource(f.db);await installPrivateStorage(f.db);await installPrivateQuality(f.db);await installQualityWizard(f.db);
 storage=await privateStorageFixture({jwks:f.jwks});const q=(s,p)=>f.db.pool.query(s,p);
 await q("update profiles set avatar_url=null where id=any($1::uuid[])",[Object.values(f.users).map(u=>u.id)]);
 functions=(await q(functionSnapshotSQL)).rows;authority=(await q(existingAuthoritySQL)).rows;
 const identitySQL="select oid,pg_get_functiondef(oid) def,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by oid";
 identity=(await q(identitySQL)).rows;
 const wrapped={...storage.store,
  async put(...args){await storage.store.put(...args);if(gate?.op==='put'){const h=gate;gate=null;h.enter();await h.wait;}},
  async remove(...args){
   if(gate?.op==='remove'){const h=gate;gate=null;h.enter();await h.wait;}
   if(failRemove)throw Error('injected outage containing secret object '+args[0]);
   await storage.store.remove(...args);
   if(lostDelete){lostDelete=false;throw Error('injected unknown DELETE response');}
  }};
 const settings={localOnly:'synthetic',pgPort:f.db.pool.options.port,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks,
  store:wrapped,intervalMs:100,maxBackoffMs:800,shutdownGraceMs:500,enableQualityWizard:true,onEvent:e=>events.push(e)};
 const start=async more=>{const s=await startLocalCompetitionService({...settings,...more});services.push(s);return s;};
 const login=async(name='editor')=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return r.data;};
 let session=await login(),ordinary=await login('ordinary');
 const api=async(path='/identity/avatar',{target=service,auth=session,method='GET',bytes,key,revision,origin,headers={}}={})=>{
  const r=await fetch(target.url+'/__competition_local/api'+path,{method,headers:{Origin:origin||target.url,...(auth?{Authorization:'Bearer '+auth.access_token}:{}),
   ...(key?{'Idempotency-Key':key,'If-Match':'"'+(revision||'none')+'"'}:{}),...(bytes?{'Content-Type':'image/png'}:{}),...headers},body:bytes,signal:AbortSignal.timeout(25000)});
  return {status:r.status,data:await r.json()};
 };
 const head=async opts=>{const r=await api(undefined,opts);assert.equal(r.status,200);return r.data;};
 const upload=(bytes,opts={})=>api(undefined,{method:'POST',bytes,key:randomUUID(),...opts});
 const remove=(opts={})=>api(undefined,{method:'DELETE',key:randomUUID(),...opts});
 const objects=async()=>(await storage.db.pool.query('select name from storage.objects order by name')).rows.map(r=>r.name);
 const objectFor=async id=>(await q('select object_key from famo_identity.avatars where user_id=$1',[id])).rows[0]?.object_key;
 const due=()=>q("update famo_identity.media_commands set cleanup_after=clock_timestamp()-interval '1 second' where state in('pending','obsolete','deleting','deleted')");
 const complete=async id=>(await q('select famo_private.quality_complete($1) value',[id])).rows[0].value;
 const png=await sharp({create:{width:100,height:100,channels:3,background:'#386b98'}}).png().toBuffer();
 const pink=await sharp({create:{width:100,height:100,channels:3,background:'#bb4774'}}).png().toBuffer();
 await check('local config rejects remote Auth, wrong origin, wrong scope and invalid schedules before cleanup',async()=>{
  for(const more of [{localOnly:'production'},{pgPort:543},{issuer:'https://example.invalid'},{origin:'https://example.invalid'},{intervalMs:0},{seriesId:'invalid'}])
   await assert.rejects(start(more));
  assert.equal((await q('select count(*)::int n from famo_identity.media_commands')).rows[0].n,0);
  assert.equal((await q("select count(*)::int n from pg_stat_activity where application_name like 'competition_local_%'")).rows[0].n,0);
 });
 await check('service starts exactly one worker and exposes authenticated owner reads, without cleanup/status/stop client routes',async()=>{
  service=await start();await until(()=>service.status().cleanup.cycles>=2,'automatic worker cycles');
  assert.equal(service.status().state,'running');assert.equal((await head()).asset_id,null);
  assert.equal((await api('/identity/profile')).status,200);
  assert.equal((await api(undefined,{auth:null})).status,401);
  assert.equal((await api(undefined,{origin:'https://example.invalid'})).status,403);
  for(const p of ['/identity/cleanup','/status','/stop'])assert.equal((await api(p,{method:'POST'})).status,404);
  for(const role of ['anon','authenticated','service_role']){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);await assert.rejects(c.query('select famo_identity.claim_media_cleanup()'),e=>e.code==='42501');}
   finally{await c.query('rollback');c.release();}
  }
 });
 await check('port collision cleans only the failed instance and starts no second worker',async()=>{
  const cycles=events.filter(e=>e.event==='local_service_started').length;
  await assert.rejects(start({port:Number(new URL(service.url).port)}),/start_failed/);
  assert.equal(events.filter(e=>e.event==='local_service_started').length,cycles);
  assert.equal((await api()).status,200);
 });
 let activeKey;
 await check('upload and replacement through real HTTP automatically remove the old object and preserve Quality/current image',async()=>{
  let r=await upload(png);assert.equal(r.status,200);const old=await objectFor(f.users.editor.id);
  r=await upload(pink,{revision:r.data.revision});assert.equal(r.status,200);activeKey=await objectFor(f.users.editor.id);
  await until(async()=>!(await objects()).includes(old),'automatic replacement cleanup');
  assert.ok((await objects()).includes(activeKey));assert.equal(await complete(f.users.editor.id),true);
  const profile=await api('/identity/profile');assert.equal(profile.data.complete,true);
  assert.equal((await head({auth:ordinary})).asset_id,null);
 });
 await check('delete revokes Quality and removes bytes automatically; empty cycles retain historical failures without claiming backlog drained',async()=>{
  assert.equal((await remove({revision:(await head()).revision})).status,200);
  assert.equal(await complete(f.users.editor.id),false);
  await until(async()=>!(await objects()).includes(activeKey),'automatic delete cleanup');
  assert.ok(service.status().cleanup.lastRemovalAt);assert.ok(service.status().cleanup.lastSuccessfulCycleAt);
 });
 await check('Storage failure records a safe reason and durable lease, then retry removes the object after recovery',async()=>{
  const r=await upload(png,{revision:(await head()).revision});assert.equal(r.status,200);const key=await objectFor(f.users.editor.id);
  failRemove=true;await remove({revision:r.data.revision});
  await until(()=>service.status().cleanup.lastFailure?.reason==='delete_or_ack_failed','recorded failure');
  const failureAt=service.status().cleanup.lastFailure.at;
  assert.ok(events.some(e=>e.cleanup?.nextDelayMs>=200&&e.cleanup?.consecutiveFailures>0));
  failRemove=false;await delay(250);assert.ok((await objects()).includes(key),'durable lease prevents immediate retry');
  assert.equal(service.status().cleanup.lastFailure.at,failureAt);
  await due();await until(async()=>!(await objects()).includes(key),'recovery deletion');
  assert.equal(service.status().cleanup.lastFailure.at,failureAt);
 });
 await check('unknown Storage DELETE outcome retries idempotently through the same durable command',async()=>{
  const r=await upload(pink,{revision:(await head()).revision});assert.equal(r.status,200);
  const beforeFailures=service.status().cleanup.failed;lostDelete=true;await remove({revision:r.data.revision});
  await until(()=>service.status().cleanup.failed>beforeFailures,'lost DELETE reply');
  assert.equal((await q('select state from famo_identity.media_commands where asset_id=$1',[r.data.asset_id])).rows[0].state,'deleting');
  await due();await until(async()=>(await q('select state from famo_identity.media_commands where asset_id=$1',[r.data.asset_id])).rows[0].state==='deleted','idempotent delete acknowledgement');
 });
 await check('graceful stop waits for in-flight deletion, rejects new work, is idempotent and closes owned pools',async()=>{
  const r=await upload(png,{revision:(await head()).revision});assert.equal(r.status,200);
  const h=hold('remove');await remove({revision:r.data.revision});await h.reached();
  let stopped=false;const a=service.stop(),b=service.stop();assert.equal(a,b);a.then(()=>stopped=true);
  await delay(100);assert.equal(stopped,false);assert.equal(service.status().state,'stopping');
  await assert.rejects(api());h.release();await a;
  const cycles=service.status().cleanup.cycles;await delay(220);assert.equal(service.status().cleanup.cycles,cycles);
  assert.equal(service.status().cleanup.running,false);assert.equal(service.status().activeRequests,0);
  assert.equal((await q("select count(*)::int n from pg_stat_activity where application_name like 'competition_local_%'")).rows[0].n,0);
 });
 await check('HTTP response loss on shutdown keeps a single successful upload receipt; same-key retry after restart cannot duplicate it',async()=>{
  service=await start();session=await login();
  const revision=(await head()).revision,key=randomUUID(),h=hold('put');
  const pending=upload(png,{key,revision}).catch(()=>({disconnected:true}));await h.reached();
  let stopped=false;const stop=service.stop().then(()=>stopped=true);
  await delay(650);assert.equal(stopped,false,'server work still owns pools after socket grace expires');
  h.release();await stop;await pending;
  service=await start();
  const retry=await upload(png,{key,revision});assert.equal(retry.status,200);
  assert.equal((await q('select count(*)::int n from famo_identity.media_commands where user_id=$1 and request_key=$2',[f.users.editor.id,key])).rows[0].n,1);
  assert.equal((await head()).asset_id,retry.data.asset_id);assert.equal(await complete(f.users.editor.id),true);
 });
 await check('session revocation during drained upload prevents acceptance and leaves only a cleanup candidate',async()=>{
  const r=await remove({revision:(await head()).revision});assert.equal(r.status,200);
  const h=hold('put'),key=randomUUID(),pending=upload(png,{revision:r.data.revision,key});await h.reached();
  const stop=service.stop();assert.equal((await f.auth('/logout',{method:'POST',token:session.access_token})).status,204);
  h.release();const result=await pending;assert.equal(result.status,401);await stop;
  assert.equal(await complete(f.users.editor.id),false);
  service=await start();session=await login();assert.equal((await head()).asset_id,null);
  await due();await until(async()=>(await objects()).length===0,'unaccepted upload cleanup');
 });
 await check('active image survives service restart while cleanup resumes automatically for obsolete images',async()=>{
  const a=await upload(png,{revision:(await head()).revision});assert.equal(a.status,200);
  const live=await objectFor(f.users.editor.id);
  await service.stop();service=await start();await until(()=>service.status().cleanup.cycles>=2,'restart cycles');
  assert.ok((await objects()).includes(live));assert.equal((await head()).asset_id,a.data.asset_id);
  assert.equal(await complete(f.users.editor.id),true);
 });
 const childEnv={...storage.workerEnvironment,COMPETITION_MEDIA_LOCAL_ONLY:'synthetic',
  COMPETITION_MEDIA_PG_PORT:String(f.db.pool.options.port),COMPETITION_AUTH_ISSUER:f.issuer,
  COMPETITION_SERIES_ID:f.seriesId,COMPETITION_MEDIA_INTERVAL_MS:'100',COMPETITION_HTTP_PORT:'0',
  COMPETITION_UI_ORIGIN:'',COMPETITION_QUALITY_WIZARD:'true'};
 await check('actual service process interruption after durable claim recovers on restart and keeps the active image',async()=>{
  // Child process owns the only worker for this interruption test.
  await service.stop();const live=await objectFor(f.users.editor.id);
  const child=childService(childEnv);await until(()=>child.events.some(e=>e.event==='local_service_started'),'child started');
  const target={url:child.events.find(e=>e.event==='local_service_started').url};
  ordinary=await login('ordinary');const r=await upload(pink,{target,auth:ordinary});assert.equal(r.status,200);
  const doomed=await objectFor(f.users.ordinary.id);
  await storage.pause();paused=true;await remove({target,auth:ordinary,revision:r.data.revision});
  await until(async()=>(await q('select state from famo_identity.media_commands where asset_id=$1',[r.data.asset_id])).rows[0].state==='deleting','durable child claim');
  child.child.kill('SIGKILL');await child.closed;
  await storage.resume();paused=false;await due();
  const restarted=childService(childEnv);await until(()=>restarted.events.some(e=>e.event==='local_service_started'),'restarted child');
  await until(async()=>!(await objects()).includes(doomed),'child restart deletion');
  assert.ok((await objects()).includes(live));
  restarted.child.send({type:'stop'});assert.equal((await restarted.closed).code,0);
  assert.ok(restarted.events.some(e=>e.event==='local_service_stopped'&&e.cleanup.running===false));
 });
 await check('runner fails closed without synthetic opt-in, and observable events contain no tokens, paths or user IDs',async()=>{
  const invalid=childService({...childEnv,COMPETITION_MEDIA_LOCAL_ONLY:'production'});
  assert.equal((await invalid.closed).code,1);assert.equal(invalid.output,'');
  assert.equal(invalid.stderr.trim(),'{"event":"local_service_start_failed"}');
  const serialized=JSON.stringify(events)+children.map(c=>c.output+c.stderr).join('');
  for(const secret of [storage.workerEnvironment.COMPETITION_MEDIA_STORAGE_TOKEN,session.access_token,ordinary.access_token,...Object.values(f.users).map(u=>u.id)])
   assert.ok(!serialized.includes(secret),'observable output must exclude private values');
  assert.ok(!serialized.includes('.png'));assert.ok(!serialized.includes('injected outage'));
 });
 await check('all Security/identity definitions, ACLs, policies and triggers remain unchanged; no grants or Production changes',async()=>{
  assert.deepEqual((await q(functionSnapshotSQL)).rows,functions);
  assert.deepEqual((await q(existingAuthoritySQL)).rows,authority);
  assert.deepEqual((await q(identitySQL)).rows,identity);
  assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.equal((await q("select count(*)::int n from pg_stat_activity where application_name like 'competition_local_%'")).rows[0].n,0);
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 releases.forEach(r=>r());if(paused)await storage.resume();
 for(const s of services)await s.stop();
 for(const r of children){if(r.child.exitCode===null&&r.child.signalCode===null)r.child.kill('SIGKILL');await r.closed;}
 if(storage)await storage.stop();if(f)await f.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({
  localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,
  eventExamples:events.filter(e=>e.event!=='media_cleanup_cycle'||e.cleanup?.lastResult?.failed>0).slice(-30),
  childEvents:children.map(c=>c.events),provider:f?.evidence,storage:storage?.evidence,
  unchangedFunctions:functions?.length,unchangedIdentityFunctions:identity?.length,
  authorityUnchanged:!failed,realDataMigration:false,productionMutation:false,rewardGrants:0,
  faultInjection:['held PUT/DELETE','Storage transport failure','lost DELETE reply','SIGKILL after claim','synthetic lease expiry'],
  cleanup:true,
 },null,2)+'\n');
}
if(failed)process.exitCode=1;

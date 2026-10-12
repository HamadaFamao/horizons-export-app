import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {publishedReadFixture} from './published-read-fixture.mjs';
import {privateStorageFixture} from './private-storage-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {installPrivateQuality} from '../../server/security/local-candidate/install-private-quality.mjs';
import {startLocalMediaCleanupWorker} from '../../server/security/local-candidate/media-cleanup-worker.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
import {createLocalSessionVerifier,bindLocalSessionPool} from '../../server/competitions/local-candidate/session-bridge.mjs';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve('docs/competitions/evidence/private-quality-cleanup-2026-10-13'),cache=resolve('tests/competitions/.runtime/quality-'+randomUUID());
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],workerRuns=[],releases=[],children=[];
let f,storage,worker,browser,page,vite,handler,base,failed,installed,paused=false,gate,failRemove=false;
let authority,functions,identity,advisors;
const until=async(fn,label,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(75);}throw Error('Timed out: '+label);};
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function holdPut(){let ready,release;const reached=new Promise(r=>ready=r),waiting=new Promise(r=>release=r);gate={ready,waiting};releases.push(release);return {reached,release};}
try{
 console.log('Booting isolated real Auth and Storage');
 f=await publishedReadFixture({activeDurationMs:600000});await installIdentitySource(f.db);await installPrivateStorage(f.db);
 const q=(s,p)=>f.db.pool.query(s,p);
 await check('installer rejects Quality drift before changing Security',async()=>{
  const old=(await q("select pg_get_functiondef('famo_private.quality_complete(uuid)'::regprocedure) def")).rows[0].def;
  await q(old.replace("select exists(","-- intentional predecessor drift\n  select exists("));
  await assert.rejects(installPrivateQuality(f.db),/Quality predecessor drift/);
  assert.equal((await q("select to_regprocedure('famo_identity.has_current_private_avatar(uuid)') x")).rows[0].x,null);
  await q(old);
 });
 installed=await installPrivateQuality(f.db);storage=await privateStorageFixture({jwks:f.jwks});
 authority=(await q(existingAuthoritySQL)).rows;functions=(await q(functionSnapshotSQL)).rows;
 const identitySQL="select oid,pg_get_functiondef(oid) def,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by oid";
 identity=(await q(identitySQL)).rows;
 await q("update famo_private.quality_gate_config set enabled=true,existing_before='2000-01-01'");
 await q("update profiles set avatar_url=null where id=any($1::uuid[])",[Object.values(f.users).map(u=>u.id)]);
 const wrapped={...storage.store,async put(...args){await storage.store.put(...args);if(gate){const g=gate;gate=null;g.ready();await g.waiting;}},
  async remove(...args){if(failRemove)throw Error('injected temporary Storage transport failure');return storage.store.remove(...args);}};
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/storage-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'local-quality',configureServer(s){s.middlewares.use((req,res,next)=>{
   if(req.url.startsWith('/__competition_local/api')||req.url.startsWith('/competition-identity-media/'))return handler(req,res);next();
  });}}],
  resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enablePublishedReads:true,enableIdentitySource:true,privateStorage:wrapped});
 const login=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return r.data;};
 let editor=await login('editor'),ordinary=await login('ordinary');
 const target=f.users.editor.id,viewer=f.users.ordinary.id,path='/__competition_local/api/identity/avatar';
 const api=async(url,{session=editor,method='GET',bytes,type='image/png',key,revision}={})=>{
  const r=await fetch(base+url,{method,headers:{Origin:base,...(session?{Authorization:'Bearer '+session.access_token}:{}),
   ...(key?{'Idempotency-Key':key,'If-Match':'"'+(revision||'none')+'"'}:{}),...(bytes?{'Content-Type':type}:{})},body:bytes});
  const b=Buffer.from(await r.arrayBuffer());return {status:r.status,data:r.headers.get('content-type')?.includes('json')?JSON.parse(b.toString()):null,bytes:b};
 };
 const head=async(session=editor)=>{const r=await api(path,{session});assert.equal(r.status,200);return r.data;};
 const upload=(bytes,opts={})=>api(path,{method:'POST',bytes,key:randomUUID(),...opts});
 const remove=(opts={})=>api(path,{method:'DELETE',key:randomUUID(),...opts});
 const verify=createLocalSessionVerifier(f);
 const rpc=async(session=editor)=>{
  const bearer='Bearer '+session.access_token,bound=bindLocalSessionPool(f.db.pool,await verify(bearer),()=>verify(bearer)),c=await bound.connect();
  try{await c.query('begin;');await c.query('set local role authenticated');const r=(await c.query('select public.profile_quality_status() value')).rows[0].value;
   await c.query('reset role');await c.query('commit');return r;}finally{await c.query('rollback');c.release();}
 };
 const complete=async id=>(await q('select famo_private.quality_complete($1) value',[id])).rows[0].value;
 const ids=()=>api('/__competition_local/api/competitions/'+f.active+'/leaderboards/receiver/identities',{session:ordinary});
 const imageURL=async()=>{const r=await ids();assert.equal(r.status,200);return r.data.identities.find(x=>x.user_id===target)?.avatar_url;};
 const objects=async()=>(await storage.db.pool.query('select name from storage.objects order by name')).rows.map(r=>r.name);
 const objectFor=async id=>(await q('select object_key from famo_identity.avatars where user_id=$1',[id])).rows[0]?.object_key;
 const due=()=>q("update famo_identity.media_commands set cleanup_after=clock_timestamp()-interval '1 second' where state in('pending','obsolete','deleting','deleted')");
 const png=await sharp({create:{width:120,height:120,channels:3,background:'#325da1'}}).png().toBuffer();
 const pink=await sharp({create:{width:140,height:140,channels:3,background:'#a32b5e'}}).png().toBuffer();
 await check('name-only is incomplete; public Quality RPC and owner status agree without exposing a public image URL',async()=>{
  assert.equal((await head()).profile_complete,false);const r=await rpc();assert.equal(r.complete,false);assert.equal(r.enabled,true);assert.equal(r.avatar_url,null);
  assert.equal(await complete(randomUUID()),false);
  assert.equal((await api(path,{session:null})).status,401);
 });
 await check('clients cannot forge a private photo, invoke its helper or trigger cleanup',async()=>{
  for(const role of ['anon','authenticated','service_role']){
   for(const sql of ['select famo_identity.has_current_private_avatar(null)','select famo_identity.claim_media_cleanup()','select * from famo_identity.media_commands']){
    const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);await assert.rejects(c.query(sql),e=>e.code==='42501');}
    finally{await c.query('rollback');c.release();}
   }
  }
  assert.equal((await api('/__competition_local/api/identity/cleanup',{method:'POST'})).status,404);
  assert.equal((await upload(Buffer.from('{"profile_complete":true}'),{type:'application/json'})).status,415);
 });
 await check('failed or staged uploads do not satisfy Quality; successful acceptance and exact retry do',async()=>{
  assert.equal((await upload(Buffer.from('not a PNG'))).status,415);assert.equal((await rpc()).complete,false);
  const h=holdPut(),key=randomUUID(),pending=upload(png,{key});await h.reached;
  assert.ok((await objects()).length>0);assert.equal((await head()).profile_complete,false);assert.equal((await rpc()).complete,false);
  h.release();const r=await pending;assert.equal(r.status,200);assert.equal((await rpc()).complete,true);assert.equal((await head()).profile_complete,true);
  assert.deepEqual((await upload(png,{key})).data,r.data);assert.equal((await rpc()).avatar_url,null);
  assert.equal((await upload(pink,{key})).status,409);
 });
 await check('database contention after upload returns unavailable without granting Quality; retry of the same key safely completes',async()=>{
  const session=await login('expiry'),id=f.users.expiry.id,key=randomUUID(),h=holdPut(),pending=upload(png,{session,key});
  await h.reached;const before=await objects(),blocker=await f.db.pool.connect();
  let unavailable;
  try{
   await blocker.query('begin');await blocker.query('select pg_advisory_xact_lock(hashtextextended($1,1729))',[id]);
   h.release();unavailable=await pending;assert.equal(unavailable.status,503);
   assert.equal((await rpc(session)).complete,false);assert.equal((await head(session)).asset_id,null);
  }finally{await blocker.query('rollback');blocker.release();h.release();}
  const retry=await upload(png,{session,key});assert.equal(retry.status,200);assert.equal((await rpc(session)).complete,true);
  assert.deepEqual(await objects(),before);assert.deepEqual((await upload(png,{session,key})).data,retry.data);
  assert.equal((await remove({session,revision:retry.data.revision})).status,200);assert.equal((await rpc(session)).complete,false);
 });
 await check('image readiness requires name plus matching active receipt, head and reference; rollback cannot grant it',async()=>{
  await q("update profiles set name=' ' where id=$1",[target]);assert.equal(await complete(target),false);
  await q("update profiles set name='Local private editor' where id=$1",[target]);assert.equal(await complete(target),true);
  for(const mutation of [
   "update famo_identity.media_heads set revision=gen_random_uuid() where user_id=$1",
   "update famo_identity.media_commands set receipt=null where user_id=$1 and state='active'",
   "update famo_identity.media_commands set state='pending' where user_id=$1 and state='active'"
  ]){
   const c=await f.db.pool.connect();try{await c.query('begin');await c.query(mutation,[target]);
    assert.equal((await c.query('select famo_private.quality_complete($1) value',[target])).rows[0].value,false);
   }finally{await c.query('rollback');c.release();}
  }
  assert.equal(await complete(target),true);
 });
 await check('completion does not disclose a hidden image or bypass bilateral blocks and account bans',async()=>{
  assert.equal((await upload(png,{session:ordinary})).status,200);
  assert.equal(await imageURL(),undefined); // Private by default, despite being complete.
  await q("insert into famo_identity.visibility(user_id,audience,display) values($1,'everyone','full')",[target]);
  const url=await imageURL();assert.ok(url);assert.equal((await api(url,{session:ordinary})).status,200);
  for(const pair of [[viewer,target],[target,viewer]]){
   await q('insert into blocks(blocker,blocked) values($1,$2)',pair);
   assert.equal(await imageURL(),undefined);assert.equal((await api(url,{session:ordinary})).status,404);
   assert.equal(await complete(target),true);await q('delete from blocks where blocker=$1 and blocked=$2',pair);
  }
  await q('update profiles set is_blocked=true where id=$1',[target]);
  assert.equal((await api(path)).status,403);assert.equal(await imageURL(),undefined);
  await q('update profiles set is_blocked=false where id=$1',[target]);
 });
 await check('replacement preserves completion until accepted; delete revokes it and replay cannot restore it; legacy behavior remains',async()=>{
  const oldURL=await imageURL(),before=await head(),h=holdPut(),key=randomUUID(),pending=upload(pink,{revision:before.revision,key});await h.reached;
  assert.equal((await rpc()).complete,true);h.release();const r=await pending;assert.equal(r.status,200);
  assert.equal((await api(oldURL,{session:ordinary})).status,404);
  const deleted=await remove({revision:r.data.revision});assert.equal(deleted.status,200);assert.equal((await rpc()).complete,false);
  assert.equal((await upload(pink,{revision:before.revision,key})).status,200);assert.equal((await rpc()).complete,false);
  await q("update profiles set avatar_url='https://synthetic.invalid/legacy.png' where id=$1",[target]);
  assert.equal((await rpc()).complete,true);await q('update profiles set avatar_url=null where id=$1',[target]);assert.equal((await rpc()).complete,false);
 });
 const startWorker=(more={})=>startLocalMediaCleanupWorker({pool:f.db.pool,store:wrapped,intervalMs:100,maxBackoffMs:800,onCycle:s=>workerRuns.push(s),...more});
 await check('periodic worker automatically removes obsolete files, keeps current images, and stops without another sweep',async()=>{
  const live=await objectFor(viewer);worker=startWorker();
  await until(async()=>JSON.stringify(await objects())===JSON.stringify([live]),'old object removal');
  await until(()=>worker.status().cycles>=2,'two automatic cycles');
  await worker.stop();const count=worker.status().cycles;await delay(250);assert.equal(worker.status().cycles,count);assert.equal(worker.status().running,false);
  assert.equal(await complete(viewer),true);worker=null;
 });
 await check('cleanup outage is observable, uses backoff and durable lease, then retries after recovery',async()=>{
  const r=await upload(png,{revision:(await head()).revision});assert.equal(r.status,200);
  const key=await objectFor(target);assert.equal((await remove({revision:r.data.revision})).status,200);
  failRemove=true;worker=startWorker();await until(()=>workerRuns.some(s=>s.lastResult.failed>0),'failed deletion');
  assert.ok((await objects()).includes(key));assert.ok(workerRuns.some(s=>s.consecutiveFailures>0&&s.nextDelayMs>=200));
  failRemove=false;await delay(250);assert.ok((await objects()).includes(key),'lease prevents early retry');
  await due();await until(async()=>!(await objects()).includes(key),'recovered deletion');await worker.stop();worker=null;
  assert.equal(await complete(target),false);
 });
 await check('two periodic workers cannot overlap a leased object; graceful stop waits for in-flight IO',async()=>{
  const r=await upload(png,{revision:(await head()).revision});assert.equal(r.status,200);
  const key=await objectFor(target);assert.equal((await remove({revision:r.data.revision})).status,200);
  let active=0,max=0,entered=false,release;const held=new Promise(r=>release=r);releases.push(release);
  const slow={...storage.store,async remove(k){if(k===key){active++;max=Math.max(max,active);entered=true;await held;active--;}return storage.store.remove(k);}};
  const a=startWorker({store:slow}),b=startWorker({store:slow});
  try{
   await until(()=>entered,'in-flight cleanup');let stopped=false;const stop=a.stop().then(()=>stopped=true);await delay(200);
   if(active&&a.status().cycles===0)assert.equal(stopped,false);
   release();await stop;await b.stop();assert.equal(max,1);assert.ok(!(await objects()).includes(key));
  }finally{release();await a.stop();await b.stop();}
 });
 const startChild=()=>{
  const child=spawn(process.execPath,[resolve('server/security/local-candidate/run-media-cleanup.mjs')],{windowsHide:true,
   env:{...process.env,...storage.workerEnvironment,COMPETITION_MEDIA_LOCAL_ONLY:'synthetic',COMPETITION_MEDIA_PG_PORT:String(f.db.pool.options.port),COMPETITION_MEDIA_INTERVAL_MS:'100'},
   stdio:['ignore','pipe','pipe']});
  const record={child,output:'',stderr:'',closed:new Promise(r=>child.once('close',(code,signal)=>r({code,signal})))};
  child.stdout.on('data',b=>record.output+=b);child.stderr.on('data',b=>record.stderr+=b);children.push(record);return record;
 };
 await check('real worker process interruption after claim recovers through the durable lease without deleting the active avatar',async()=>{
  const r=await upload(png,{revision:(await head()).revision});assert.equal(r.status,200);
  const key=await objectFor(target);assert.equal((await remove({revision:r.data.revision})).status,200);
  await storage.pause();paused=true;const child=startChild();
  await until(async()=>(await q("select state from famo_identity.media_commands where asset_id=$1",[r.data.asset_id])).rows[0].state==='deleting','child durable claim');
  child.child.kill('SIGKILL');await child.closed;
  await storage.resume();paused=false;await due();const restarted=startChild();
  await until(async()=>!(await objects()).includes(key),'restart deletion');
  await until(()=>restarted.output.includes('"event":"media_cleanup_cycle"'),'worker status event');
  restarted.child.kill('SIGKILL');await restarted.closed;
  assert.ok((await objects()).includes(await objectFor(viewer)));assert.equal(await complete(viewer),true);
  assert.ok(!restarted.output.includes(storage.workerEnvironment.COMPETITION_MEDIA_STORAGE_TOKEN));
 });
 await check('browser updates Quality after upload/delete and account switch; local mobile layouts show completed data',async()=>{
  editor=await login('editor');ordinary=await login('ordinary');worker=startWorker();
  browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=>{const url=route.request().url();if(url.startsWith(base+'/')||url.startsWith('blob:')||url.startsWith('data:'))return route.continue();external.push(new URL(url).origin);return route.abort();});
  await page.goto(base+'/championships');await page.getByLabel('Email',{exact:true}).fill(f.credentials.editor.email);await page.getByLabel('Password',{exact:true}).fill(f.credentials.editor.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Profile quality').filter({hasText:'Profile incomplete'}).waitFor();
  const choose=()=>page.getByLabel('Choose image',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
  await choose();await page.getByRole('button',{name:'Save private image',exact:true}).click();await page.getByLabel('Profile quality').filter({hasText:'Profile complete'}).waitFor();
  await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();await page.getByRole('tab',{name:'Receivers',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.champ-rank-list [data-rank="1"] img')?.naturalWidth>0);
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:900});const l=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,complete:document.querySelector('[aria-label="Profile quality"]').textContent}));
   assert.ok(l.scroll<=width+1);assert.equal(l.complete,'Profile complete');layouts.push(l);await page.screenshot({path:out+'/screenshots/quality-'+width+'.png',fullPage:true});
  }
  await page.getByRole('button',{name:'Remove private image',exact:true}).click();await page.getByLabel('Profile quality').filter({hasText:'Profile incomplete'}).waitFor();
  await page.evaluate(s=>window.__readLab.setSession(s),ordinary);await page.getByLabel('Auth identity').filter({hasText:f.credentials.ordinary.email}).waitFor();
  await page.getByLabel('Profile quality').filter({hasText:'Profile complete'}).waitFor();
  await page.evaluate(s=>window.__readLab.setSession(s),editor);await page.getByLabel('Auth identity').filter({hasText:f.credentials.editor.email}).waitFor();
  await page.getByLabel('Profile quality').filter({hasText:'Profile incomplete'}).waitFor();
  await worker.stop();worker=null;
 });
 await check('profile/Auth deletion revokes private-only completion immediately and periodic sweep removes the physical files',async()=>{
  editor=await login('editor');ordinary=await login('ordinary');
  const board=()=>api('/__competition_local/api/competitions/'+f.active+'/leaderboards/receiver',{session:ordinary});
  const baseline=(await board()).data.rows;
  for(const [name,sql]of [['editor','delete from profiles where id=$1'],['viewer','update auth.users set deleted_at=clock_timestamp() where id=$1'],['expiry','delete from auth.users where id=$1']]){
   const session=await login(name),id=f.users[name].id,r=await upload(png,{session,revision:(await head(session)).revision});assert.equal(r.status,200);
   assert.equal(await complete(id),true);const key=await objectFor(id);await q(sql,[id]);assert.equal(await complete(id),false);
   assert.ok([401,403].includes((await api(path,{session})).status));worker=startWorker();
   await until(async()=>!(await objects()).includes(key),'deleted-account sweep');await worker.stop();worker=null;
  }
  assert.deepEqual((await board()).data.rows,baseline);
  const removed=await remove({session:ordinary,revision:(await head(ordinary)).revision});assert.equal(removed.status,200);
  await due();worker=startWorker();await until(async()=>(await objects()).length===0,'all test objects removed');
  await worker.stop();worker=null;assert.deepEqual(await storage.files(),[]);
  assert.deepEqual((await q(existingAuthoritySQL)).rows,authority);assert.deepEqual((await q(functionSnapshotSQL)).rows,functions);assert.deepEqual((await q(identitySQL)).rows,identity);
  assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
 try{
  const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
   {windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  fs.writeFileSync(out+'/local-advisors.json',r.stdout);advisors={completed:true};
 }catch(e){advisors={completed:false,error:e.message};}
}catch(e){failed=e;console.error(e.stack);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.png',fullPage:true});}
finally{
 releases.forEach(r=>r());for(const c of children){if(c.child.exitCode===null&&c.child.signalCode===null)c.child.kill('SIGKILL');await c.closed;}
 if(paused)await storage.resume();if(worker)await worker.stop();if(browser)await browser.close();if(vite)await vite.close();if(storage)await storage.stop();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,layouts,errors,external,installed,workerRuns,provider:f?.evidence,storage:storage?.evidence,advisors,realDataMigration:false,productionMutation:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

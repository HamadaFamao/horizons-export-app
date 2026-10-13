import {installMemberStack,provisionMemberPools} from './member-connections.fixture.mjs';
import {startRestrictedMemberService} from '../../server/security/release-candidate/member-service.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {request as proxyRequest} from 'node:http';
import {startLocalCompetitionService} from '../../server/competitions/local-candidate/local-service.mjs';
import {promisify} from 'node:util';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installGiftAcceptance} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {privateStorageFixture} from './private-storage-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {installPrivateQuality} from '../../server/security/local-candidate/install-private-quality.mjs';
import {restoreWizardSelfEditSlice} from './quality-wizard-self-edit-fixture.mjs';
import {installQualityWizard} from '../../server/security/local-candidate/install-quality-wizard.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
const a11=process.env.COMPETITION_A11_FULL==='true';
const memberConnections=process.env.COMPETITION_MEMBER_CONNECTIONS==='true';
const identityRooms=memberConnections||process.env.COMPETITION_IDENTITY_ROOMS_PACKAGE==='true';
const management=identityRooms||process.env.COMPETITION_MANAGEMENT_SESSION_GUARD==='true';
assert.ok(!management||a11,'Management composition requires full A11');
const advisorFixes=a11&&process.env.COMPETITION_A11_ADVISOR_FIXES==='true';
const managed=a11||process.env.COMPETITION_MANAGED_SERVICE==='true';
const viewFixes=process.env.COMPETITION_VIEW_DISCLOSURE_FIXES==='true';
const out=resolve(process.env.COMPETITION_WIZARD_EVIDENCE_DIR||(viewFixes?'docs/competitions/evidence/view-security-2026-10-13/wizard':advisorFixes?'docs/competitions/evidence/a11-advisor-2026-10-13/wizard':a11?'docs/competitions/evidence/a11-quality-2026-10-13/wizard':managed?'docs/competitions/evidence/local-service-2026-10-13/wizard':'docs/competitions/evidence/quality-wizard-2026-10-13')),cache=resolve('tests/competitions/.runtime/wizard-'+randomUUID());
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],requests=[],releases=[];
let f,storage,vite,handler,base,browser,page,failed,installed,advisors,gate,failPut=false,failName=false,managedService,memberPools;
const until=async(fn,label,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(75);}throw Error('Timed out: '+label);};
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function hold(op){let entered=false,release;const waiting=new Promise(r=>release=r);gate={op,waiting,enter:()=>entered=true};releases.push(release);return {release,reached:()=>until(()=>entered,'held '+op)};}
try{
 console.log('Booting owned local Auth + Storage');
 f=await fullAuthFixture({a11FullComposition:a11,a11AdvisorFixes:management?false:advisorFixes,viewDisclosureFixes:management?false:viewFixes,
  installCompetition:memberConnections?installMemberStack:management?async db=>{const {installCompletePackage}=await import('../../server/competitions/release-candidate/complete-package.mjs');const {installManagementSession}=await import('../../server/security/local-candidate/install-management-session.mjs');await installCompletePackage(db);await installManagementSession(db);if(identityRooms){const {installIdentityRoomsPackage}=await import('../../server/security/release-candidate/identity-rooms-package.mjs');await installIdentityRoomsPackage(db);}}:undefined});if(!a11)await installGiftAcceptance(f.db);if(identityRooms){installed={compiledIdentityRoomsPackage:true};}else{await installIdentitySource(f.db);await installPrivateStorage(f.db);await installPrivateQuality(f.db);installed=await installQualityWizard(f.db);}
 if(!a11)installed.selfEdit=await restoreWizardSelfEditSlice(f.db);else installed.a11=f.a11;
 storage=await privateStorageFixture({jwks:f.jwks});const q=(s,p)=>f.db.pool.query(s,p);
 await q("insert into famo_private.quality_gate_config(singleton,enabled,existing_before) values(true,true,'2000-01-01') on conflict(singleton) do update set enabled=true,existing_before='2000-01-01'");
 await q('update profiles set avatar_url=null where id=any($1::uuid[])',[Object.values(f.users).map(u=>u.id)]);
 const authority=(await q(existingAuthoritySQL)).rows,functions=(await q(functionSnapshotSQL)).rows;
 const identitySQL="select oid,pg_get_functiondef(oid) def,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by oid";
 const identity=(await q(identitySQL)).rows;
 const wrap=async(op,args)=>{const value=await storage.store[op](...args);if(gate?.op===op){const g=gate;gate=null;g.enter();await g.waiting;}if(op==='put'&&failPut){failPut=false;throw Error('Injected response lost after PUT');}return value;};
 const store={...storage.store,put:(...a)=>wrap('put',a),read:(...a)=>wrap('read',a)};
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/quality-wizard-preview'),publicDir:resolve('public'),cacheDir:cache,
 define:{'import.meta.env.VITE_COMPETITION_A11':JSON.stringify(a11)},
 plugins:[react(),{name:'local-wizard',configureServer(s){s.middlewares.use((req,res,next)=>{
  if(req.url.startsWith('/__competition_local/api')){
   const logged={path:req.url,method:req.method,key:req.headers['idempotency-key']||null};requests.push(logged);res.once('finish',()=>{logged.status=res.statusCode;});
   if(failName&&req.method==='POST'&&req.url.endsWith('/identity/profile')){failName=false;res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"injected_transport_failure"}');return;}
   return handler(req,res);
  }next();
 });}}],resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
 server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},'/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enableIdentitySource:true,privateStorage:store,enableQualityWizard:true});
 if(managed){
  if(memberConnections)memberPools=await provisionMemberPools(f.db);
  managedService=memberConnections?await startRestrictedMemberService({...memberPools,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks,origin:base,store,intervalMs:100}):await startLocalCompetitionService({localOnly:'synthetic',pgPort:f.db.pool.options.port,
   seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks,origin:base,store,enableQualityWizard:true,intervalMs:100});
  // Same-origin local preview proxy preserves Host/Origin and the actual bearer.
  // The managed HTTP listener performs the existing Auth/Origin checks.
  handler=(req,res)=>{
   const upstream=proxyRequest(managedService.url+req.url,{method:req.method,headers:req.headers},reply=>{
    res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
   });
   upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end();});
   req.on('aborted',()=>upstream.destroy());res.on('close',()=>upstream.destroy());req.pipe(upstream);
  };
 }
 const login=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return r.data;};
 let editor=await login('editor'),ordinary=await login('ordinary');const target=f.users.editor.id,viewer=f.users.ordinary.id;
 const api=async(path,{session=editor,method='GET',data}={})=>{const r=await fetch(base+'/__competition_local/api'+path,{method,headers:{Origin:base,...(session?{Authorization:'Bearer '+session.access_token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});const b=Buffer.from(await r.arrayBuffer());return {status:r.status,data:r.headers.get('content-type')?.includes('json')?JSON.parse(b):null,bytes:b,cache:r.headers.get('cache-control')};};
 const complete=async id=>(await q('select famo_private.quality_complete($1) value',[id])).rows[0].value;
 const head=async(session=editor)=>(await api('/identity/profile',{session})).data;
 const png=await sharp({create:{width:120,height:120,channels:3,background:'#365c9c'}}).png().toBuffer(),pink=await sharp({create:{width:120,height:120,channels:3,background:'#bc365d'}}).png().toBuffer();
 await check('existing profile RLS saves only the verified owner; status and image API reject guests and forged fields',async()=>{
  assert.equal((await api('/identity/profile')).status,200);
  assert.equal((await api('/identity/profile',{method:'POST',data:{name:'Wizard owner'}})).status,200);
  assert.equal((await q('select name from profiles where id=$1',[target])).rows[0].name,'Wizard owner');
  assert.equal((await api('/identity/profile',{method:'POST',data:{name:'Bad',user_id:viewer}})).status,400);
  assert.equal((await api('/identity/profile',{session:null})).status,401);
  assert.equal((await head()).complete,false);
  for(const role of ['anon','authenticated','service_role']){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);await assert.rejects(c.query('select famo_identity.read_my_avatar_object($1)',[randomUUID()]),e=>e.code==='42501');}finally{await c.query('rollback');c.release();}
  }
 });
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',route=>{const u=route.request().url();if(u.startsWith(base+'/')||u.startsWith('blob:')||u.startsWith('data:'))return route.continue();external.push(new URL(u).origin);return route.abort();});
 await page.goto(base+'/');await page.getByLabel('Email',{exact:true}).fill(f.credentials.editor.email);await page.getByLabel('Password',{exact:true}).fill(f.credentials.editor.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
 const name=()=>page.getByRole('textbox',{name:'Display name',exact:true}),pick=bytes=>page.getByLabel('Choose photo',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:bytes});
 const save=()=>page.getByRole('button',{name:'Save and continue',exact:true}).click();
 const ready=()=>page.getByRole('heading',{name:'Profile ready',exact:true}).waitFor();
 const edit=async()=>{await page.getByRole('button',{name:'Edit profile',exact:true}).click();await name().waitFor();};
 const session=async()=>page.evaluate(async()=>(await window.__wizardLab.getSession()).data.session);
 const refresh=async()=>{const before=(await session()).access_token;await delay(1100);await page.getByRole('button',{name:'Refresh token',exact:true}).click();await until(async()=>(await session()).access_token!==before,'token rotation');await page.waitForFunction(()=>window.__wizardLab.isBoundToCurrentSession());await name().waitFor();};
 const imageReady=async()=>{await until(()=>page.getByAltText('Your photo',{exact:true}).evaluate(el=>el.complete&&el.naturalWidth>0).catch(()=>false),'private preview');};
 await check('same verified session refresh preserves the unsaved display name and selected File',async()=>{
  await name().fill('Unsaved Wizard Name');await pick(png);await refresh();
  assert.equal(await name().inputValue(),'Unsaved Wizard Name');await page.getByText('Selected photo — not saved yet',{exact:true}).waitFor();await imageReady();
  assert.equal(await complete(target),false);await save();await ready();assert.equal(await complete(target),true);
  assert.equal((await q('select avatar_url from profiles where id=$1',[target])).rows[0].avatar_url,null);
 });
 await check('Wizard reopens with protected owner image without leaderboard membership; other users cannot fetch it',async()=>{
  editor=await session();await edit();await imageReady();
  assert.equal((await q('select count(*)::int n from famo_competitions.gift_entries')).rows[0].n,0);
  const h=await head(),url='/identity/avatar/image/'+h.avatar.asset_id+'.png';
  assert.equal((await api(url)).status,200);assert.equal((await api(url)).cache,'private, no-store');assert.equal((await api(url,{session:ordinary})).status,404);
  assert.equal((await api(url,{session:null})).status,401);
 });
 await check('replace and delete use the accepted revision; deletion revokes Quality and old image bytes',async()=>{
  const before=await head();await pick(pink);await save();await ready();await edit();await imageReady();
  assert.equal((await api('/identity/avatar/image/'+before.avatar.asset_id+'.png')).status,404);
  await page.getByRole('button',{name:'Remove private photo',exact:true}).click();
  await until(async()=>(await complete(target))===false,'deleted Quality');
  await page.getByLabel('Profile quality').filter({hasText:'Saved profile incomplete'}).waitFor();
  await save();await page.getByRole('alert').filter({hasText:'Add an accepted photo'}).waitFor();assert.equal(await complete(target),false);
 });
 await check('lost Storage response retains the same idempotency key through token refresh and retry',async()=>{
  await pick(png);failPut=true;const start=requests.length;await save();await page.getByRole('alert').waitFor();
  assert.equal(await complete(target),false);await refresh();await save();await ready();
  const keys=requests.slice(start).filter(r=>r.method==='POST'&&r.path.endsWith('/identity/avatar')).map(r=>r.key);
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  assert.equal((await q('select count(*)::int n from famo_identity.media_commands where user_id=$1 and request_key=$2',[target,keys[0]])).rows[0].n,1);
 });
 await check('refresh during an actual upload suspends old UI and safely replays its original command',async()=>{
  await edit();await name().fill('Refresh in flight');await pick(pink);const h=hold('put'),start=requests.length;
  await save();await h.reached();await refresh();assert.equal(await name().inputValue(),'Refresh in flight');h.release();
  await save();await ready();
  const keys=requests.slice(start).filter(r=>r.method==='POST'&&r.path.endsWith('/identity/avatar')).map(r=>r.key);assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
 });
 await check('name transport failure keeps the file and text; retry completes without claiming early success',async()=>{
  await edit();await name().fill('Retry name');await pick(png);failName=true;await save();await page.getByRole('alert').waitFor();
  assert.equal(await name().inputValue(),'Retry name');await page.getByText('Selected photo — not saved yet',{exact:true}).waitFor();await save();await ready();
 });
 await check('stale image revision shows conflict and requires a deliberate retry after fresh status',async()=>{
  editor=await session();await edit();const old=await head();
  const token=editor.access_token,r=await fetch(base+'/__competition_local/api/identity/avatar',{method:'DELETE',headers:{Origin:base,Authorization:'Bearer '+token,'Idempotency-Key':randomUUID(),'If-Match':'"'+old.avatar.revision+'"'}});assert.equal(r.status,200);
  await pick(pink);await save();await page.getByRole('alert').filter({hasText:'changed elsewhere'}).waitFor();assert.equal(await complete(target),false);
  await save();await ready();assert.equal(await complete(target),true);
 });
 await check('account switch during upload does not transfer a draft, command, name or late completion',async()=>{
  await edit();await name().fill('Owner A pending');await pick(png);const h=hold('put');await save();await h.reached();
  ordinary=await login('ordinary');await page.evaluate(s=>window.__wizardLab.setSession(s),ordinary);await name().waitFor();
  await until(async()=>(await page.getByLabel('Auth identity').textContent()).includes('ordinary@'),'account switch');
  assert.equal(await name().inputValue(),'Local Auth ordinary');assert.equal(await page.getByText('Selected photo — not saved yet',{exact:true}).count(),0);
  h.release();await delay(500);assert.equal(await name().inputValue(),'Local Auth ordinary');assert.equal(await complete(viewer),false);
  assert.equal((await head(ordinary)).avatar.asset_id,null);
 });
 await check('new login session for the same user discards unsaved private draft',async()=>{
  await name().fill('Must not survive new login');await pick(pink);
  const newSession=await login('ordinary');await page.evaluate(s=>window.__wizardLab.setSession(s),newSession);
  await until(async()=>(await name().inputValue())==='Local Auth ordinary','new session reset');assert.equal(await page.getByText('Selected photo — not saved yet',{exact:true}).count(),0);ordinary=newSession;
 });
 await check('logout during upload revokes acceptance; new sign-in has no old pending file',async()=>{
  await pick(png);const h=hold('put');await save();await h.reached();await page.getByRole('button',{name:'Sign out session',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).waitFor();h.release();await delay(300);assert.equal(await complete(viewer),false);
  await page.getByLabel('Email',{exact:true}).fill(f.credentials.ordinary.email);await page.getByLabel('Password',{exact:true}).fill(f.credentials.ordinary.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await name().waitFor();assert.equal(await page.getByText('Selected photo — not saved yet',{exact:true}).count(),0);ordinary=await session();
 });
 await check('mobile and desktop actual Wizard render, including Arabic, have no horizontal overflow',async()=>{
  await pick(pink);
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});await imageReady();const scroll=await page.evaluate(()=>document.documentElement.scrollWidth);assert.equal(scroll,width);layouts.push({width,scroll});await page.screenshot({path:out+'/screenshots/wizard-'+width+'.png',fullPage:true});}
  await page.evaluate(()=>window.__wizardLab.language('ar'));await page.getByRole('heading',{name:'أهلًا بيك في Famo'}).waitFor();await page.setViewportSize({width:390,height:900});
  assert.equal(await page.locator('main').getAttribute('dir'),'rtl');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await page.screenshot({path:out+'/screenshots/wizard-ar-390.png',fullPage:true});
  await page.evaluate(()=>window.__wizardLab.language('en'));await save();await ready();
 });
 await check('ban during protected owner download and later session checks removes access and draft',async()=>{
  ordinary=await session();await edit();await imageReady();await name().fill('Erased by denial');const asset=(await head(ordinary)).avatar.asset_id,h=hold('read'),pending=api('/identity/avatar/image/'+asset+'.png',{session:ordinary});await h.reached();
  await q('update profiles set is_blocked=true where id=$1',[viewer]);h.release();assert.equal((await pending).status,403);
  await save();await page.getByText('Profile unavailable. Your session must be verified.',{exact:true}).waitFor();
  await q('update profiles set is_blocked=false where id=$1',[viewer]);await page.getByRole('button',{name:'Try again',exact:true}).click();await ready();await edit();assert.notEqual(await name().inputValue(),'Erased by denial');
 });
 await check('saved private reference survives browser reload; legacy path stays unused and authority snapshots unchanged',async()=>{
  await page.reload();await ready();await edit();await imageReady();
  assert.equal(requests.some(r=>r.path.includes('profile-photos')),false);
  assert.deepEqual((await q(existingAuthoritySQL)).rows,authority);assert.deepEqual((await q(functionSnapshotSQL)).rows,functions);assert.deepEqual((await q(identitySQL)).rows,identity);
  assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
 const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
 fs.writeFileSync(out+'/local-advisors.json',r.stdout);advisors={completed:true};
}catch(e){failed=e;console.error(e.stack);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.png',fullPage:true});}
finally{
 releases.forEach(r=>r());if(browser)await browser.close();if(vite)await vite.close();if(managedService)await managedService.stop();else if(memberPools)await Promise.allSettled(Object.values(memberPools).map(p=>p.end()));if(storage)await storage.stop();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,restrictedMemberConnections:memberConnections,managedService:managedService?.status()??null,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,layouts,errors,external,requests,installed,provider:f?.evidence,storage:storage?.evidence,advisors,productionMutation:false,realDataMigration:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

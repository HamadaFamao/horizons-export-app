import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { resolve,sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fullAuthFixture } from './full-auth-fixture.mjs';
import { createLocalCompetitionHTTP } from '../../server/competitions/local-candidate/authenticated-http.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve(process.env.COMPETITION_AUTH_EVIDENCE_DIR || 'docs/competitions/evidence/full-auth-2026-10-12');
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],requests=[];
let f,vite,browser,handler,base,failed,page;
const cache=resolve('tests/competitions/.runtime/full-auth-vite-'+randomUUID());
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
const decode=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
try{
 f=await fullAuthFixture();console.log('READY '+f.evidence.health.version);
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/full-auth-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'full-auth-competition',configureServer(server){
   server.middlewares.use((req,res,next)=>{
    if(req.url.startsWith('/__competition_local/api')){handler(req,res);return;}next();
   });
  }}],resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{
   '/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:path=>path.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:path=>path.replace(/^\/rest\/v1/,'')},
  }}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base});
 const api=async(path,token,{data,method=data?'POST':'GET'}={})=>{
  const r=await fetch(base+'/__competition_local/api'+path,{method,headers:{Origin:base,Authorization:'Bearer '+token,
   ...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  return {status:r.status,data:await r.json()};
 };
 const login=async name=>{const s=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(s.status,200);return s.data;};
 let initial,rotated; const expiry=await login('expiry');
 await check('real GoTrue owns migrations, password login and session rows',async()=>{
  assert.ok(f.evidence.authMigrations>50);assert.equal(f.evidence.health.version,'v2.197.0');
  initial=await login('editor');
  assert.equal(initial.user.id,f.users.editor.id);assert.equal(decode(initial.access_token).iss,f.issuer);
  const row=(await f.db.pool.query('select user_id from auth.sessions where id=$1',[decode(initial.access_token).session_id])).rows[0];
  assert.equal(row.user_id,f.users.editor.id);assert.equal((await api('/workspace',initial.access_token)).status,200);
 });
 await check('wrong password fails and ordinary signed-in user cannot acquire Staff authority through metadata',async()=>{
  const bad=await f.auth('/token?grant_type=password',{data:{...f.credentials.editor,password:'incorrect-local-password'}});
  assert.equal(bad.status,400);assert.equal(bad.data.access_token,undefined);
  const ordinary=await login('ordinary');
  assert.equal((await f.auth('/user',{method:'PUT',token:ordinary.access_token,data:{data:{isadmin:true,can_manage_competitions:true}}})).status,200);
  const next=await login('ordinary');
  assert.equal(next.user.user_metadata.isadmin,true);assert.equal((await api('/workspace',next.access_token)).status,403);
  const write=await api('/drafts',next.access_token,{data:{cycleDate:'2030-01-13'}});assert.equal(write.status,403);
 });
 await check('refresh rotates a provider token, keeps session identity and retains authorized access',async()=>{
  await delay(1100);
  const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:initial.refresh_token}});
  assert.equal(r.status,200);rotated=r.data;
  assert.notEqual(rotated.refresh_token,initial.refresh_token);assert.notEqual(rotated.access_token,initial.access_token);
  assert.equal(decode(rotated.access_token).session_id,decode(initial.access_token).session_id);
  assert.equal((await api('/workspace',rotated.access_token)).status,200);
  assert.equal((await api('/workspace',initial.access_token)).status,200,'refresh alone is not logout');
 });
 await check('lost refresh response can be retried using the original provider refresh token',async()=>{
  const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:rotated.refresh_token}});
  assert.equal(r.status,200); // Deliberately discard this response, then retry its parent.
  const retry=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:rotated.refresh_token}});
  assert.equal(retry.status,200);assert.equal(retry.data.refresh_token,r.data.refresh_token);
  rotated=retry.data;assert.equal((await api('/workspace',rotated.access_token)).status,200);
 });
 await check('provider logout rejects old access at Competition and rejects refresh replay',async()=>{
  assert.equal((await f.auth('/logout',{method:'POST',token:rotated.access_token})).status,204);
  assert.equal((await api('/workspace',rotated.access_token)).status,401);
  const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:rotated.refresh_token}});
  assert.equal(r.status,400);
 });
 await check('reusing an older refresh ancestor outside grace revokes its session',async()=>{
  const a=await login('editor');
  const b=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:a.refresh_token}});assert.equal(b.status,200);
  const c=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:b.data.refresh_token}});assert.equal(c.status,200);
  await delay(2100);
  const replay=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:a.refresh_token}});
  assert.equal(replay.status,400);assert.equal((await api('/workspace',c.data.access_token)).status,401);
 });
 await check('real PostgREST fixture read model denies cross-user reads and writes',async()=>{
  const s=await login('viewer');
  const r=await fetch(f.restURL+'/v_user_profile_with_wallet?select=id',{headers:{Authorization:'Bearer '+s.access_token,'Accept-Profile':'competition_auth_ui_fixture'}});
  assert.equal(r.status,200);assert.deepEqual((await r.json()).map(x=>x.id),[f.users.viewer.id]);
  const w=await fetch(f.restURL+'/v_user_profile_with_wallet?id=eq.'+f.users.viewer.id,{method:'PATCH',
   headers:{Authorization:'Bearer '+s.access_token,'Content-Profile':'competition_auth_ui_fixture','Content-Type':'application/json'},body:JSON.stringify({isadmin:true})});
  assert.equal(w.status,403);
 });

 await check('provider logout during a real draft lock wait prevents COMMIT',async()=>{
  const s=await login('editor'),workspace=await api('/workspace',s.access_token);
  const d=workspace.data.competitions.find(d=>d.id===f.draft.id);
  const data={draft:{...d,gift_pool:workspace.data.gift_pool,title:'Must not commit after provider logout'},
   expectedRevision:d.revision,expectedPool:workspace.data.gift_pool};
  const c=await f.db.pool.connect();let pending;
  try{
   await c.query('begin');await c.query('select id from famo_competitions.series where id=$1 for update',[f.seriesId]);
   pending=api('/save',s.access_token,{data});
   let waiting=false;for(let n=0;n<200;n++){
    if((await f.db.pool.query("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select id from famo_competitions.series%for update'")).rowCount){waiting=true;break;}
    await delay(10);
   }
   assert.ok(waiting);assert.equal((await f.auth('/logout',{method:'POST',token:s.access_token})).status,204);
   await c.query('commit');assert.equal((await pending).status,401);
   assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,d.title);
  }finally{await c.query('rollback');c.release();if(pending)await pending;}
 });

 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().startsWith(base+'/auth/v1/'))requests.push({method:r.method(),path:new URL(r.url()).pathname});});
 await context.route('**/*',r=>{
  const u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('data:'))return r.continue();external.push(new URL(u).origin);return r.abort();
 });
 const title=()=>page.locator('input[name=title]');
 const session=()=>page.evaluate(async()=>(await window.__fullAuthLab.getSession()).data.session);
 const signIn=async(name,password=f.credentials[name].password)=>{
  await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
 };
 const waitBoundSession=async()=>{await page.waitForFunction(async()=>{
  if(!window.__fullAuthLab)return false;
  const sdk=(await window.__fullAuthLab.getSession()).data.session;
  return !!sdk&&window.__fullAuthLab.getContextSession()?.access_token===sdk.access_token&&window.__fullAuthAccess?.status==='ready'&&window.__fullAuthAccess.owner?.token===sdk.access_token;
 });await page.getByText('View and edit drafts',{exact:true}).waitFor();await title().waitFor();};
 const openAdmin=async()=>{await page.getByRole('link',{name:'Open Admin',exact:true}).click();await title().waitFor();};
 await page.goto(base+'/');
 await check('password sign-in passes the actual AuthContext and ProtectedRoute into Admin',async()=>{
  await signIn('editor');await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();
  await openAdmin();await title().fill('Real GoTrue Admin save');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved.',{exact:true}).waitFor();
  assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,'Real GoTrue Admin save');
  assert.ok(requests.some(r=>r.path==='/auth/v1/user'),'AuthContext must validate with provider getUser');
 });
 await check('manual SDK refresh preserves dirty fields, Gift pool and Receiver VIP tiers only after verification',async()=>{

  await page.evaluate(()=>window.__fullAuthLab.stopAutoRefresh());
  await title().fill('Unsaved across manual refresh');
  await page.getByLabel('Eligibility / rules notes',{exact:true}).fill('Locally edited rules');
  await page.getByLabel('Banner artwork description',{exact:true}).fill('Local banner description');
  await page.locator('.champ-pool-item').filter({hasText:'Star'}).getByRole('checkbox').uncheck();
  await page.getByRole('button',{name:'Receiver rewards',exact:true}).click();
  await page.getByRole('button',{name:'Add winner tier',exact:true}).click();
  await page.getByLabel('Reward type receiver tier 1',{exact:true}).selectOption('vip');
  await page.getByRole('button',{name:'Add reward',exact:true}).click();
  await page.getByLabel('VIP level receiver tier 1 reward 1',{exact:true}).selectOption('2');
  await page.getByLabel('VIP days receiver tier 1 reward 1',{exact:true}).fill('9');
  const fields=()=>page.locator('.champ-form-body input,.champ-form-body textarea,.champ-form-body select').evaluateAll(es=>es.map(e=>({name:e.getAttribute('aria-label')||e.name||e.type,value:e.value,checked:e.checked})));
  const before=await fields(),a=await session();
  let release,arrived;const gate=new Promise(r=>release=r),reached=new Promise(r=>arrived=r);
  const delayed=async r=>{const response=await r.fetch({headers:{...r.request().headers(),Origin:base}});assert.equal(response.status(),200);arrived();await gate;await r.fulfill({response});};
  await page.route('**/__competition_local/api/permissions',delayed);
  await delay(1100);await page.getByRole('button',{name:'Refresh token',exact:true}).click();
  await reached;assert.equal(await title().count(),0);assert.equal(await page.getByRole('button',{name:'Save draft',exact:true}).count(),0);
  release();await waitBoundSession();await page.unroute('**/__competition_local/api/permissions',delayed);
  assert.deepEqual(await fields(),before);
  assert.equal(await page.getByRole('button',{name:'Receiver rewards',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Save draft',exact:true}).isEnabled(),true);
  await page.screenshot({path:out+'/screenshots/dirty-after-manual-refresh.png',fullPage:true});
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved.',{exact:true}).waitFor();
  assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,'Unsaved across manual refresh');

  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Auth event"]').dataset.refreshes)>0);
  await waitBoundSession();const b=await session();assert.notEqual(a.refresh_token,b.refresh_token);
  assert.equal(decode(a.access_token).session_id,decode(b.access_token).session_id);
  await page.getByText('View and edit drafts',{exact:true}).waitFor();
 });

 await check('late committed save cannot replace restored edits; retry retains the original revision and returns conflict',async()=>{
  await title().fill('Committed before token refresh');
  let release,arrived,done;const gate=new Promise(r=>release=r),reached=new Promise(r=>arrived=r),completed=new Promise(r=>done=r);
  const delayed=async r=>{try{const response=await r.fetch({headers:{...r.request().headers(),Origin:base}});assert.equal(response.status(),200);arrived();await gate;await r.fulfill({response});}finally{done();}};
  await page.route('**/__competition_local/api/save',delayed);
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await reached;
  await delay(1100);await page.getByRole('button',{name:'Refresh token',exact:true}).click();await waitBoundSession();
  assert.equal(await title().inputValue(),'Committed before token refresh');
  await title().fill('New unsaved work after refresh');release();await completed;
  await page.unroute('**/__competition_local/api/save',delayed);
  await page.waitForTimeout(150);assert.equal(await title().inputValue(),'New unsaved work after refresh');
  assert.equal(await page.getByText('Draft saved.',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('This draft changed. Reload the workspace before saving again.',{exact:true}).waitFor();
  assert.equal(await title().inputValue(),'New unsaved work after refresh');
  assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,'Committed before token refresh');
  await page.screenshot({path:out+'/screenshots/retained-conflict.png',fullPage:true});
  page.once('dialog',d=>d.accept());await page.reload();await waitBoundSession();
 });
 await check('same account password login starts a new verified session and discards the previous unsaved draft',async()=>{
  await title().fill('Private draft of previous login');const old=await session(),next=await login('editor');
  assert.notEqual(decode(old.access_token).session_id,decode(next.access_token).session_id);
  await page.evaluate(s=>window.__fullAuthLab.setSession(s),{access_token:next.access_token,refresh_token:next.refresh_token});
  await waitBoundSession();assert.notEqual(await title().inputValue(),'Private draft of previous login');
 });
 await check('browser reload restores persisted provider session and performs fresh user validation',async()=>{
  const a=await session(),count=requests.filter(r=>r.path==='/auth/v1/user').length;
  await page.reload();await title().waitFor();const b=await session();
  assert.equal(a.user.id,b.user.id);assert.ok(requests.filter(r=>r.path==='/auth/v1/user').length>count);
 });
 await check('SDK automatically refreshes while dirty and preserves the draft before saving',async()=>{
  await waitBoundSession();await title().fill('Unsaved across automatic refresh');
  const a=await session();const count=Number(await page.getByLabel('Auth event',{exact:true}).getAttribute('data-refreshes'));
  await page.evaluate(()=>window.__fullAuthLab.startAutoRefresh());
  await page.waitForFunction(n=>Number(document.querySelector('[aria-label="Auth event"]')?.dataset.refreshes)>n,count,{timeout:150000});
  await waitBoundSession();const b=await session();assert.notEqual(a.access_token,b.access_token);
  assert.equal(await title().inputValue(),'Unsaved across automatic refresh');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Draft saved.',{exact:true}).waitFor();
 });
 await check('Admin sign-out revokes the actual provider session and cannot reuse old tokens',async()=>{
  const a=await session();await title().fill('Private draft before logout');await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  assert.equal(await title().count(),0);assert.equal((await api('/workspace',a.access_token)).status,401);
  assert.equal((await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:a.refresh_token}})).status,400);
 });
 await check('viewer login is read-only and switching through logout never inherits editor capability',async()=>{
  await signIn('viewer');await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();await openAdmin();
  await page.getByText('Read-only access',{exact:true}).waitFor();assert.equal(await title().isDisabled(),true);
  assert.notEqual(await title().inputValue(),'Private draft before logout');
  const s=await session();const r=await api('/drafts',s.access_token,{data:{cycleDate:'2030-01-13'}});assert.equal(r.status,403);
  await page.screenshot({path:out+'/screenshots/viewer-1280.png',fullPage:true});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await signIn('ordinary');await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();await page.getByRole('link',{name:'Open Admin',exact:true}).click();
  await page.waitForURL(base+'/discover');assert.equal(await title().count(),0);
  assert.equal(await page.getByRole('link',{name:'Competitions',exact:true}).count(),0);
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
 });
 await check('provider refresh after Staff revocation cannot restore write authority',async()=>{
  await signIn('editor');await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();await openAdmin();
  await title().fill('Private draft before permission revocation');
  await f.setPermission('editor',{can_manage_competitions:false});
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();
  await page.getByText('Read-only access',{exact:true}).waitFor();await title().waitFor();assert.equal(await title().isDisabled(),true);
  await f.setPermission('editor',{can_manage_competitions:true});
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();await page.getByText('View and edit drafts',{exact:true}).waitFor();await title().waitFor();
  assert.notEqual(await title().inputValue(),'Private draft before permission revocation');
 });
 await check('real provider session Admin fits EN and AR at 320, 390 and 1280 widths',async()=>{
  for(const language of ['en','ar']){
   if(language==='ar')await page.getByRole('button',{name:'العربية / English',exact:true}).click();
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});await title().waitFor();
    const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
    assert.ok(size.scroll<=width+1,'overflow '+language+' '+width);layouts.push({language,width,...size});
    await page.screenshot({path:out+'/screenshots/editor-'+language+'-'+width+'.png',fullPage:true});
   }
  }
  await page.getByRole('button',{name:'العربية / English',exact:true}).click();
 });
 await check('remote provider logout makes the next Admin save fail closed',async()=>{
  const s=await session();await f.auth('/logout',{method:'POST',token:s.access_token});
  await title().fill('Revoked session cannot save');await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Sign in with a valid session.',{exact:true}).waitFor();assert.equal(await title().count(),0);
  assert.equal((await f.db.pool.query("select count(*)::int n from famo_competitions.cycles where title='Revoked session cannot save'")).rows[0].n,0);
 });

 await check('genuine provider JWT expires on wall clock despite a retained active session',async()=>{
  const remaining=decode(expiry.access_token).exp*1000-Date.now()+100;
  if(remaining>0)await delay(remaining);
  assert.equal((await f.db.pool.query('select count(*)::int n from auth.sessions where id=$1',[decode(expiry.access_token).session_id])).rows[0].n,1);
  assert.equal((await api('/workspace',expiry.access_token)).status,401);
  const renewed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:expiry.refresh_token}});
  assert.equal(renewed.status,200);assert.equal((await api('/workspace',renewed.data.access_token)).status,200);
 });

 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
 }catch(e){
 failed=e;console.error(e.stack);
 if(page&&!page.isClosed()){
  const diagnostic=await page.evaluate(()=>({path:location.pathname,text:document.body.innerText,access:window.__fullAuthAccess?{status:window.__fullAuthAccess.status,permissions:window.__fullAuthAccess.permissions}:null}));
  fs.writeFileSync(out+'/failure-ui.json',JSON.stringify(diagnostic,null,2)+'\n');
  await page.screenshot({path:out+'/failure-ui.png',fullPage:true});
 }
}
finally{
 if(browser)await browser.close();if(vite)await vite.close();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,provider:f?.evidence,results,layouts,errors,externalRequests:external,
  authRequests:requests,passed:results.filter(r=>r.passed).length,failed:failed?1:0,
  realAuthContext:results.some(r=>r.passed&&r.name.startsWith('password sign-in')),realProtectedRoute:results.some(r=>r.passed&&r.name.startsWith('password sign-in')),bootstrapReadModel:'isolated synthetic profile/Family data through real PostgREST, not target schema',
  productionMutation:false,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

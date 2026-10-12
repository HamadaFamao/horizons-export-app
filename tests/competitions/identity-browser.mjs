import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {publishedReadFixture} from './published-read-fixture.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve('docs/competitions/evidence/identity-privacy-2026-10-12');
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],cache=resolve('tests/competitions/.runtime/identity-vite-'+randomUUID());
let f,vite,browser,handler,base,page,failed,records,identitiesUnavailable;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
try{
 f=await publishedReadFixture({activeDurationMs:45000});console.log('READY '+f.evidence.health.version);
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/identity-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'local-identity-ui',configureServer(s){s.middlewares.use((req,res,next)=>{
   if(req.url.startsWith('/__competition_local/api')){handler(req,res);return;}
   if(req.url.startsWith('/competition-identity-media/')){
    res.setHeader('Cache-Control','no-store');
    if(req.url.includes('broken')){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type','image/svg+xml');
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="40" fill="#d6c9eb"/><circle cx="40" cy="30" r="14" fill="#554274"/><path d="M12 77Q14 48 40 48Q66 48 68 77" fill="#554274"/></svg>');return;
   }next();});}}],
  resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enablePublishedReads:true});
 const login=async name=>{const s=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(s.status,200);return s.data;};
 let ordinary=await login('ordinary');
 const board=async()=>{const r=await fetch(base+'/__competition_local/api/competitions/'+f.active+'/leaderboards/sender',
  {headers:{Origin:base,Authorization:'Bearer '+ordinary.access_token}});return {status:r.status,data:await r.json()};};
 let baseline;
 await check('actual local authority has no social identity RPC; authenticated HTTP contains no profile details',async()=>{
  identitiesUnavailable=(await f.db.pool.query("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='social_identities_v1'")).rows[0].n===0;
  assert.equal(identitiesUnavailable,true);
  const r=await board();assert.equal(r.status,200);baseline=r.data.rows;
  for(const row of [...baseline,r.data.my_entry])assert.equal(row.display_name,undefined);
  assert.ok(!JSON.stringify(r.data).includes('Private rival'));
 });
 await check('existing bilateral block and blocked-profile guards deny connections; synthetic profile deletion preserves score facts',async()=>{
  const viewer=f.users.ordinary.id,target=f.actors[0];
  const allowed=async()=>(await f.db.pool.query('select famo_private.connections_allowed($1,$2) ok',[viewer,target])).rows[0].ok;
  assert.equal(await allowed(),true);
  for(const pair of [[viewer,target],[target,viewer]]){
   await f.db.pool.query('insert into blocks(blocker,blocked) values($1,$2)',pair);
   assert.equal(await allowed(),false);
   assert.deepEqual((await board()).data.rows,baseline);
   await f.db.pool.query('delete from blocks where blocker=$1 and blocked=$2',pair);
  }
  await f.db.pool.query('update profiles set is_blocked=true where id=$1',[target]);
  assert.equal(await allowed(),false);assert.deepEqual((await board()).data.rows,baseline);
  await f.db.pool.query('update profiles set is_blocked=false where id=$1',[target]);
  const removed=f.actors[1];
  await f.db.pool.query('delete from profiles where id=$1',[removed]);
  assert.deepEqual((await board()).data.rows,baseline);
  assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.accepted_gift_entries where sender_id=$1',[removed])).rows[0].n,1);
 });
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>{const url=r.request().url();if(url.startsWith(base+'/')||url.startsWith('data:'))return r.continue();
  external.push(new URL(url).origin);return r.abort();});
 await page.goto(base+'/championships');
 records=Object.fromEntries(f.actors.map((id,n)=>[id,{visible:true,display_name:n===0?'نور · Nour':n===1?'مريم · Mariam':n===2?'A-very-long-competitor-display-name-without-spaces'.repeat(3):'Local competitor '+(n+1),avatar_url:'/competition-identity-media/person.svg'}]));
 records[f.users.ordinary.id]={visible:true,display_name:'ليلى · Your local account',avatar_url:'/competition-identity-media/me.svg'};
 records[f.users.editor.id]={visible:true,display_name:'Omar · Receiver',avatar_url:'/competition-identity-media/receiver.svg'};
 const setRecords=()=>page.evaluate(r=>window.__identityLab.setRecords(r),records);
 const refresh=()=>page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
 const rank=n=>page.locator('.champ-rank-list [data-rank="'+n+'"]');
 const waitName=(n,name)=>rank(n).locator('.champ-person strong').filter({hasText:name}).waitFor();
 const waitReady=()=>page.waitForFunction(()=>document.querySelector('.champ-results')?.getAttribute('aria-busy')==='false');
 const signIn=async name=>{
  await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);
  await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Auth identity').filter({hasText:f.credentials[name].email}).waitFor();
 };
 await check('synthetic approved/opaque identity decisions render names and avatars beside real Top 50/10 and own rank 53',async()=>{
  await setRecords();await signIn('ordinary');
  await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();await waitName(1,'نور');
  assert.equal(await page.locator('.champ-rank-list>li').count(),50);
  assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(),10);
  assert.equal(await page.locator('.champ-own-rank [data-rank="53"]').count(),1);
  assert.equal(await rank(1).locator('img').getAttribute('referrerpolicy'),'no-referrer');
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await page.locator('.champ-board-heading').scrollIntoViewIfNeeded();
  await page.screenshot({path:out+'/screenshots/names-avatars-desktop.png',fullPage:false});
 });
 await check('opaque block/deletion decisions remove names and image URLs without changing placement or winner zone (UI fixture)',async()=>{
  await page.evaluate(ids=>{window.__identityLab.hide(ids[0]);window.__identityLab.remove(ids[1]);},f.actors);
  await refresh();await waitName(1,'Competitor');await waitName(2,'Competitor');
  assert.equal(await rank(1).locator('img').count(),0);assert.equal(await rank(2).locator('img').count(),0);
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  assert.equal(await page.locator('.champ-rank-list>li').count(),50);
  await page.screenshot({path:out+'/screenshots/opaque-preserved-ranks.png',fullPage:false});
  await setRecords();await refresh();await waitName(1,'نور');
 });
 await check('failed image uses a letter fallback; unapproved external media is never requested',async()=>{
  records[f.actors[0]].avatar_url='/competition-identity-media/broken.png';
  records[f.actors[1]].avatar_url='https://tracking.invalid/profile.png';
  await setRecords();await refresh();await waitName(1,'نور');
  await page.waitForFunction(()=>!document.querySelector('.champ-rank-list [data-rank="1"] img'));
  assert.equal(await rank(1).locator('.champ-avatar').innerText(),'ن');
  assert.equal(await rank(2).locator('img').count(),0);
  records[f.actors[0]].avatar_url='/competition-identity-media/person.svg';records[f.actors[1]].avatar_url='/competition-identity-media/person.svg';
  await setRecords();await refresh();await waitName(1,'نور');
  await rank(1).locator('img').waitFor();
 });
 await check('failed ranking refresh preserves scores but immediately removes stale personal details',async()=>{
  const pattern='**/leaderboards/sender';
  await page.route(pattern,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"test"}'}));
  await refresh();await waitName(1,'Competitor');assert.equal(await rank(1).locator('img').count(),0);
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await page.unroute(pattern);await refresh();await waitName(1,'نور');
 });
 await check('identity source outage, wrong viewer and ignored-abort timeout fail closed while ranking remains available',async()=>{
  for(const action of ['failNext','wrongViewerNext']){
   await page.evaluate(a=>window.__identityLab[a](),action);await refresh();await waitName(1,'Competitor');
   assert.equal(await rank(1).locator('img').count(),0);
   await refresh();await waitName(1,'نور');
  }
  await page.evaluate(()=>window.__identityLab.holdNext());await refresh();await waitName(1,'Competitor');
  await waitReady();await page.evaluate(()=>window.__identityLab.release());await delay(100);
  await waitName(1,'Competitor');await refresh();await waitName(1,'نور');
 });
 await check('late Sender identities cannot paint the Receiver tab',async()=>{
  await page.evaluate(()=>window.__identityLab.holdNext());await refresh();
  await page.waitForFunction(()=>window.__identityLab.stats().pending===1);
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();await waitName(1,'Omar');
  await page.evaluate(()=>window.__identityLab.release());await delay(100);await waitName(1,'Omar');
  assert.equal(await page.locator('.champ-rank-list>li').count(),1);
  await page.getByRole('tab',{name:'Senders',exact:true}).click();await waitName(1,'نور');
 });
 await check('real token refresh discards a delayed identity response from the previous token',async()=>{
  await page.evaluate(()=>window.__identityLab.holdNext());await refresh();
  await page.waitForFunction(()=>window.__identityLab.stats().pending===1);
  await page.evaluate(id=>window.__identityLab.hide(id),f.actors[0]);
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();
  await waitName(1,'Competitor');await waitReady();
  await page.evaluate(()=>window.__identityLab.release());await delay(100);await waitName(1,'Competitor');
  await setRecords();await refresh();await waitName(1,'نور');
 });
 await check('real account switch and logout reject delayed prior-account identities and clear own rank',async()=>{
  await page.evaluate(()=>window.__identityLab.holdNext());await refresh();
  await page.waitForFunction(()=>window.__identityLab.stats().pending===1);
  await page.evaluate(()=>window.__identityLab.setRecords({}));
  const editor=await login('editor');await page.evaluate(s=>window.__readLab.setSession(s),editor);
  await page.getByLabel('Auth identity').filter({hasText:f.credentials.editor.email}).waitFor();await waitReady();await waitName(1,'Competitor');
  assert.equal(await page.locator('.champ-own-rank').count(),0);
  await page.evaluate(()=>window.__identityLab.release());await delay(100);await waitName(1,'Competitor');
  await setRecords();await refresh();await waitName(1,'نور');
  await page.evaluate(()=>window.__identityLab.holdNext());await refresh();
  await page.waitForFunction(()=>window.__identityLab.stats().pending===1);
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Auth identity').filter({hasText:'Signed out'}).waitFor();
  await page.evaluate(()=>window.__identityLab.release());await delay(100);
  assert.equal(await page.locator('.champ-rank-list').count(),0);assert.equal(await page.locator('.champ-avatar img').count(),0);
  await signIn('ordinary');await waitName(1,'نور');
 });
 await check('final rankings retain points while current opaque identity decisions remain changeable',async()=>{
  const end=(await f.db.pool.query('select ends_at from famo_competitions.cycles where id=$1',[f.active])).rows[0].ends_at.getTime();
  while(Date.now()<end){console.log('Waiting for local cycle deadline');await delay(Math.min(10000,end-Date.now()+25));}
  assert.equal((await f.adapter.freeze(f.active)).final,true);await refresh();
  await page.locator('[data-reward-status=pending]').waitFor();
  await page.evaluate(id=>window.__identityLab.hide(id),f.actors[0]);await refresh();await waitName(1,'Competitor');
  assert.equal(await rank(1).getAttribute('data-prize'),'true');
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await setRecords();await refresh();await waitName(1,'نور');
 });
 await check('English/Arabic identity layouts fit 320, 390 and 1280 pixels with long names and opaque rows',async()=>{
  for(const lang of ['en','ar']){
   if(lang==='ar')await page.getByRole('button',{name:'العربية / English',exact:true}).click();
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});
    const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(layout.scroll<=width+1,JSON.stringify({lang,...layout}));layouts.push({lang,...layout});
    await page.screenshot({path:out+'/screenshots/identities-'+lang+'-'+width+'.png',fullPage:true});
    await page.locator('.champ-board-heading').scrollIntoViewIfNeeded();
    await page.screenshot({path:out+'/screenshots/identity-detail-'+lang+'-'+width+'.png',fullPage:false});
   }
  }
  await page.getByRole('button',{name:'العربية / English',exact:true}).click();
 });
 await check('identity-source session denial clears the owning read surface (UI boundary); real token refresh can reverify',async()=>{
  await page.evaluate(()=>window.__identityLab.denyNext());await refresh();
  await page.waitForFunction(()=>!document.querySelector('.champ-rank-list'));
  assert.equal(await page.locator('.champ-avatar img').count(),0);
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();await waitName(1,'نور');
 });
 await check('existing server ban guard clears actual authenticated leaderboard; Security hashes unchanged and zero grants',async()=>{
  await f.db.pool.query('update profiles set is_blocked=true where id=$1',[f.users.ordinary.id]);
  await refresh();await page.waitForFunction(()=>!document.querySelector('.champ-rank-list'));
  assert.equal(await page.locator('.champ-avatar img').count(),0);
  await f.assertAuthority();
  assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
}catch(e){failed=e;console.error(e.stack);
 if(page&&!page.isClosed()){fs.writeFileSync(out+'/failure-ui.json',JSON.stringify({text:await page.locator('body').innerText()},null,2));
  await page.screenshot({path:out+'/failure-ui.png',fullPage:true});}
}finally{
 if(browser)await browser.close();if(vite)await vite.close();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,provider:f?.evidence,results,layouts,errors,externalRequests:external,
  passed:results.filter(r=>r.passed).length,failed:failed?1:0,identityAuthorityInstalled:false,identityRPCMissing:identitiesUnavailable,
  identityPresentation:'explicit synthetic decisions only; no fabricated Security function',realGiftAndAuth:true,
  productionMutation:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}if(failed)process.exitCode=1;

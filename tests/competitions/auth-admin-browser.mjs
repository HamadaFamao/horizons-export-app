import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { resolve,sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { authenticatedFixture } from './authenticated-fixture.mjs';
import { createLocalCompetitionHTTP } from '../../server/competitions/local-candidate/authenticated-http.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve(process.env.COMPETITION_AUTH_EVIDENCE_DIR || 'docs/competitions/evidence/auth-admin-2026-10-12');
fs.mkdirSync(out+'/screenshots',{recursive:true});
const f=await authenticatedFixture(),results=[],layouts=[],errors=[],external=[];
const cache=resolve('tests/competitions/.runtime/auth-vite-'+randomUUID());
let vite,browser,handler;
try{
 const sessions=Object.fromEntries(await Promise.all([2,3,4,5].map(async n=>[n,{access_token:await f.issue(n),user:{id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0')}}])));
 vite=await createServer({configFile:false,root:resolve('tests/competitions/auth-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'local-authenticated-competition-test',configureServer(server){
   server.middlewares.use((req,res,next)=>{
    if(req.url==='/__fixture/sessions'){res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(sessions));return;}
    if(req.url.startsWith('/__competition_local/api')){handler(req,res);return;}next();
   });
  }}],resolve:{alias:{'@':resolve('src')}},server:{host:'127.0.0.1',port:0}});
 await vite.listen();
 const base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base});
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>{
  const u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('data:'))return r.continue();external.push(u);return r.abort();
 });
 const check=async(name,fn)=>{await fn();results.push({name,passed:true});console.log('PASS '+name);};
 const title=()=>page.locator('input[name=title]');
 const editor=async()=>{await page.getByRole('button',{name:'Editor',exact:true}).click();await title().waitFor();};
 const screenshot=async name=>page.screenshot({path:out+'/screenshots/'+name+'.png',fullPage:true});
 const layout=async(width,language)=>{
  const value=await page.evaluate(()=>({overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(el=>({tag:el.tagName,class:el.className,width:el.getBoundingClientRect().width})),scroll:document.documentElement.scrollWidth,viewport:innerWidth,editor:!!document.querySelector('[aria-label="Draft editor"],[aria-label="محرر المسودة"]')}));
  layouts.push({width,language,...value});assert.ok(value.scroll<=width+1,'horizontal overflow at '+width+': '+JSON.stringify(value.overflow));
 };
 await page.goto(base+'/admin/competitions');
 await check('signed-out state hides Competition navigation and all editor data',async()=>{
  await page.getByText('Sign in with a valid session.',{exact:true}).waitFor();
  assert.equal(await title().count(),0);assert.equal(await page.getByRole('link',{name:'Competitions',exact:true}).count(),0);
 });
 await check('verified editor reads and persists a real PostgreSQL draft from Admin UI',async()=>{
  await editor();await title().fill('Local session Admin save');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Draft saved.',{exact:true}).waitFor();
  assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,'Local session Admin save');
  assert.equal(await page.getByRole('link',{name:'Competitions',exact:true}).count(),1);
 });
 await check('draft creation uses server rotation and survives workspace reload',async()=>{
  await page.getByRole('button',{name:'New draft',exact:true}).click();
  await page.getByLabel('Week start date',{exact:true}).fill('2030-01-13');
  await page.getByRole('button',{name:'Create weekly draft',exact:true}).click();
  await page.getByRole('form',{name:'Create weekly draft',exact:true}).waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('[aria-label="Featured Gift"]')?.value==='2');
  assert.equal((await f.db.pool.query("select featured_gift_id::text as gift from famo_competitions.cycles where cycle_date='2030-01-13'")).rows[0].gift,'2');
 });
 await check('viewer sees read-only draft and cannot create or save',async()=>{
  await page.getByRole('button',{name:'Viewer',exact:true}).click();await page.getByText('Read-only access',{exact:true}).waitFor();await title().waitFor();
  assert.equal(await title().isDisabled(),true);assert.equal(await page.getByRole('button',{name:'New draft',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Save draft',exact:true}).isDisabled(),true);
  await screenshot('viewer-1280');
 });
 await check('switching to an ordinary user drops editor and navigation without legacy Admin fallback',async()=>{
  await page.getByRole('button',{name:'Ordinary user',exact:true}).click();await page.getByText('No permission to view competitions.',{exact:true}).waitFor();
  assert.equal(await title().count(),0);assert.equal(await page.getByRole('link',{name:'Competitions',exact:true}).count(),0);
 });
 await check('late workspace response from prior user cannot reopen their editor',async()=>{
  let release,arrived;
  const reached=new Promise(r=>arrived=r);
  const gate=new Promise(r=>release=r);
  let handled; const completed=new Promise(r=>handled=r);
  const delayed=async r=>{try{const response=await r.fetch();arrived();await gate;await r.fulfill({response});}catch(e){if(!/already handled|Invalid InterceptionId/.test(e.message))throw e;}finally{handled();}};
  await page.route('**/__competition_local/api/workspace',delayed);
  await page.getByRole('button',{name:'Editor',exact:true}).click();await reached;
  await page.getByRole('button',{name:'Ordinary user',exact:true}).click();await page.getByText('No permission to view competitions.',{exact:true}).waitFor();
  release();await completed;await page.unroute('**/__competition_local/api/workspace',delayed);
  await page.waitForTimeout(150);
  assert.equal(await title().count(),0);
 });
 await check('late save response cannot restore an old user editor after switching sessions',async()=>{
  await editor();await title().fill('Accepted before account switch');
  let release,arrived,handled;
  const reached=new Promise(r=>arrived=r),gate=new Promise(r=>release=r),completed=new Promise(r=>handled=r);
  const delayed=async r=>{try{const response=await r.fetch();arrived();await gate;await r.fulfill({response});}finally{handled();}};
  await page.route('**/__competition_local/api/save',delayed);
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await reached;
  await page.getByRole('button',{name:'Ordinary user',exact:true}).click();await page.getByText('No permission to view competitions.',{exact:true}).waitFor();
  release();await completed;await page.unroute('**/__competition_local/api/save',delayed);
  await page.waitForTimeout(150);
  assert.equal(await title().count(),0);assert.equal(await page.getByText('Draft saved.',{exact:true}).count(),0);
 });
 await check('permission revocation denies direct save and clears the stale editor',async()=>{
  await editor();await title().fill('Revoked write must fail');
  let release,arrived,handled;
  const reached=new Promise(r=>arrived=r),gate=new Promise(r=>release=r),completed=new Promise(r=>handled=r);
  const delayed=async r=>{try{const response=await r.fetch();arrived();await gate;await r.fulfill({response});}finally{handled();}};
  await page.route('**/__competition_local/api/permissions',delayed);
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();await reached;
  await f.setPermission(4,{can_manage_competitions:false});
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await page.getByText('Competition access denied.',{exact:true}).waitFor();assert.equal(await title().count(),0);
  release();await completed;await page.unroute('**/__competition_local/api/permissions',delayed);
  await page.waitForTimeout(150);
  await page.getByText('Competition access denied.',{exact:true}).waitFor();assert.equal(await title().count(),0);
  assert.equal((await f.db.pool.query("select count(*)::int n from famo_competitions.cycles where title='Revoked write must fail'")).rows[0].n,0);
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();
  await page.getByText('Read-only access',{exact:true}).waitFor();await title().waitFor();assert.equal(await title().isDisabled(),true);
  await screenshot('revoked-readonly-1280');
  await f.setPermission(4,{can_manage_competitions:true});
 });
 await check('session removed on the server is rejected and editor state disappears',async()=>{
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();await page.getByText('View and edit drafts',{exact:true}).waitFor();await title().waitFor();
  await f.db.pool.query("delete from auth.sessions where id='00000000-0000-4000-8000-000000000204'");
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();
  await page.getByText('Sign in with a valid session.',{exact:true}).waitFor();assert.equal(await title().count(),0);
  await f.db.pool.query("insert into auth.sessions(id,user_id) values('00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000004')");
  await f.db.pool.query("insert into auth.refresh_tokens(session_id,revoked) values('00000000-0000-4000-8000-000000000204',false)");
 });
 await check('Admin remains usable at 320, 390 and 1280 with Arabic RTL',async()=>{
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();await title().waitFor();
  for(const width of [320,390,1280]) {await page.setViewportSize({width,height:900});await layout(width,'en');await screenshot('editor-'+width);if(width===390)await page.screenshot({path:out+'/screenshots/editor-390-viewport.png'});}
  await page.getByRole('button',{name:'العربية / English',exact:true}).click();
  for(const width of [320,390,1280]) {await page.setViewportSize({width,height:900});await layout(width,'ar');await screenshot('editor-ar-'+width);if(width===390)await page.screenshot({path:out+'/screenshots/editor-ar-390-viewport.png'});}
 });
 await check('logout clears unsaved drafts and no publish/grant action exists',async()=>{
  await title().fill('Unsaved private draft');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  assert.equal(await title().count(),0);
  assert.equal(await page.getByRole('button',{name:/^(Publish|Grant|Settle|نشر|منح)/}).count(),0);
 });
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 fs.writeFileSync(out+'/browser-results.json',JSON.stringify({results,layouts,errors,externalRequests:external,syntheticSignedSessions:true,realHTTP:true,realPostgres:true},null,2)+'\n');
}catch(e){
 fs.writeFileSync(out+'/browser-results.json',JSON.stringify({results,layouts,errors,externalRequests:external,error:e.message},null,2)+'\n');throw e;
}finally{
 if(browser)await browser.close();if(vite)await vite.close();await f.db.stop();
 assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});
}

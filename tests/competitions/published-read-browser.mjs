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
const out=resolve(process.env.COMPETITION_AUTH_EVIDENCE_DIR||'docs/competitions/evidence/published-reads-2026-10-12');
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],cache=resolve('tests/competitions/.runtime/published-vite-'+randomUUID());
let f,vite,browser,handler,base,page,failed,probe=null,finished;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
try{
 f=await publishedReadFixture();console.log('READY real Gift + '+f.evidence.health.version);
 // Causal test seam AFTER the actual data statement, before the existing COMMIT guard.
 const observedPool={options:f.db.pool.options,async connect(){const c=await f.db.pool.connect();return{
  release:e=>c.release(e),async query(sql,params){const result=await c.query(sql,params);
   if(probe&&/^with visible as/.test(sql)&&params?.[2]==='sender'){const p=probe;probe=null;p.enter();await p.wait;}return result;}};}};
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/published-read-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'published-local',configureServer(s){s.middlewares.use((req,res,next)=>{
   if(req.url.startsWith('/__competition_local/api')){handler(req,res);return;}next();});}}],
  resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 const createHandler=(enabled=true)=>createLocalCompetitionHTTP({...f,pool:observedPool,origin:base,enablePublishedReads:enabled});
 handler=createHandler();
 const api=async(path,token,options={})=>{const r=await fetch(base+'/__competition_local/api'+path,{headers:{Origin:base,
  ...(token?{Authorization:'Bearer '+token}:{}),...options.headers},method:options.method||'GET'});
  return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};};
 const login=async name=>{const s=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(s.status,200);return s.data;};
 let ordinary=await login('ordinary');
 const board=(id=f.active,mode='sender',token=ordinary.access_token)=>api('/competitions/'+id+'/leaderboards/'+mode,token);
 const detail=(id,token=ordinary.access_token)=>api('/competitions/'+id,token);
 await check('verified ordinary account reads published cycles but cannot read drafts or Staff workspace',async()=>{
  assert.equal((await api('/competitions')).status,401);
  const list=await api('/competitions',ordinary.access_token);assert.equal(list.status,200);assert.equal(list.cache,'no-store');
  assert.deepEqual(new Set(list.data.competitions.map(c=>c.id)),new Set([f.active,f.upcoming]));
  assert.equal(list.data.competitions.find(c=>c.id===f.upcoming).gift_snapshot.name_en,'Star');
  assert.equal((await detail(f.draft.id)).data.competition,null);
  assert.equal((await detail(randomUUID())).data.competition,null);
  assert.equal((await board(f.draft.id)).status,404);
  assert.equal((await api('/workspace',ordinary.access_token)).status,403);
  handler=createHandler(false);assert.equal((await api('/competitions',ordinary.access_token)).status,404);handler=createHandler();
 });
 await check('real accepted units drive Top 50, Top 10 prize zone, both modes and own rank 53',async()=>{
  const r=await board();assert.equal(r.status,200);assert.equal(r.data.rows.length,50);
  assert.equal(r.data.rows.filter(x=>x.rule_id).length,10);
  assert.equal(r.data.my_entry.user_id,f.users.ordinary.id);assert.equal(r.data.my_entry.rank,'53');assert.equal(r.data.my_entry.score,'1');
  assert.equal(r.data.final,false);assert.equal(r.data.closed_at,null);
  assert.equal(r.data.competition.state,r.data.state);assert.equal(r.data.contract_version,'gift_acceptance_v1');
  assert.equal(r.data.rows[10].rule_id,null);
  const receiver=await board(f.active,'receiver');assert.equal(receiver.data.rows.length,1);assert.equal(receiver.data.rows[0].score,'53');
  assert.equal(receiver.data.my_entry,null);assert.equal(receiver.data.winner_tiers.filter(t=>t.mode==='receiver')[0].rewards[0].kind,'vip');
  for(const row of [...r.data.rows,r.data.my_entry])assert.deepEqual(Object.keys(row).sort(),['last_accepted_at','rank','rule_id','score','user_id']);
  const raw=JSON.stringify(r.data);
  for(const field of ['Private rival','private_catalog_field','source_id','source_xid','session_id','coins_balance','email','last_settled_at'])assert.ok(!raw.includes(field),field);
  const fact=(await f.db.pool.query('select accepted_at::text from famo_competitions.accepted_gift_entries where competition_id=$1 and sender_id=$2',[f.active,f.users.ordinary.id])).rows[0];
  const micros=await f.db.pool.query('select $1::timestamptz=$2::timestamptz same',[fact.accepted_at,r.data.my_entry.last_accepted_at]);
  assert.equal(micros.rows[0].same,true);assert.ok(r.data.my_entry.last_accepted_at.endsWith('+00:00'));
 });
 await check('query actor injection, foreign origin, unsupported mode and mutation routes fail closed',async()=>{
  assert.equal((await api('/competitions/'+f.active+'/leaderboards/sender?viewerId='+f.users.editor.id,ordinary.access_token)).status,400);
  assert.equal((await api('/competitions',ordinary.access_token,{headers:{Origin:'https://evil.invalid'}})).status,403);
  assert.equal((await api('/competitions/'+f.active+'/leaderboards/unknown',ordinary.access_token)).status,404);
  for(const path of ['/publish','/freeze','/grant','/competitions'])assert.equal((await api(path,ordinary.access_token,{method:'POST'})).status,404);
  const foreign=await f.cycle({title:'Other series',date:'2031-04-06',state:'scheduled',start:10800000,end:14400000});
  // Isolated synthetic lifecycle fixture; do not move real competition data.
  const c=await f.db.pool.connect();
  try{await c.query('begin;alter table famo_competitions.cycles disable trigger competition_cycle_guard');
   const other=randomUUID();await c.query("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) values($1,$2,'Other','UTC',0,'00:00')",[other,'other_'+other.replaceAll('-','')]);
   await c.query('update famo_competitions.cycles set series_id=$2 where id=$1',[foreign,other]);
   await c.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard;commit');
  }finally{await c.query('rollback');c.release();}
  assert.equal((await detail(foreign)).data.competition,null);assert.equal((await board(foreign)).status,404);
 });
 await check('blocked, banned and missing profile accounts cannot read; session logout during read is rechecked',async()=>{
  const id=f.users.ordinary.id;
  await f.db.pool.query('update profiles set is_blocked=true where id=$1',[id]);
  assert.equal((await board()).status,403);await f.db.pool.query('update profiles set is_blocked=false where id=$1',[id]);
  await f.db.pool.query("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[id]);
  assert.equal((await board()).status,403);await f.db.pool.query('update auth.users set banned_until=null where id=$1',[id]);
  const missing=await f.auth('/signup',{data:{email:'no-profile@competition.test',password:randomUUID()+'Ab1!'}});
  assert.equal(missing.status,200);assert.equal((await api('/competitions',missing.data.access_token)).status,403);
  let release,entered;const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
  probe={enter:entered,wait};const pending=board();await ready;
  try{assert.equal((await f.auth('/logout',{method:'POST',token:ordinary.access_token})).status,204);}finally{release();}
  assert.equal((await pending).status,401);ordinary=await login('ordinary');
 });
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>{const u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('data:'))return r.continue();
  external.push(new URL(u).origin);return r.abort();});
 const session=()=>page.evaluate(async()=>(await window.__readLab.getSession()).data.session);
 const signIn=async name=>{await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);
  await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Auth identity').filter({hasText:f.credentials[name].email}).waitFor();};
 const own=()=>page.locator('.champ-own-rank .champ-rank-row');
 const waitOwn=async(rank,score)=>{await page.waitForFunction(({rank,score})=>{
  const row=document.querySelector('.champ-own-rank .champ-rank-row');return row?.dataset.rank===rank&&row.querySelector('.champ-score strong').textContent===score;
 },{rank,score});};
 await check('real AuthContext sign-in opens Hub, featured Gift, countdown and own rank outside Top 50',async()=>{
  await page.goto(base+'/championships');await signIn('ordinary');
  await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();await waitOwn('53','1');
  assert.equal(await page.locator('.champ-rank-list>li').count(),50);
  assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(),10);
  assert.equal(await page.locator('.champ-rank-list [data-rank="11"]').getAttribute('data-prize'),'false');
  await page.locator('[data-countdown=ends]').waitFor();
  await page.locator('.champ-info > summary').click();
  await page.getByText('Acceptance before the deadline counts even if saving completes afterwards.',{exact:false}).waitFor();
  await page.locator('.champ-board').screenshot({path:out+'/screenshots/active-own-rank-53.png'});
  await page.screenshot({path:out+'/screenshots/active-rules.png',fullPage:false});
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();
  await page.locator('.champ-rank-list [data-rank="1"] .champ-score strong').filter({hasText:'53'}).waitFor();
  assert.equal(await own().count(),0);await page.locator('.champ-info > summary').click();
  await page.getByRole('heading',{name:'Receiver rewards',exact:true}).waitFor();
  assert.equal(await page.locator('[data-reward-kind=coins]').count(),0);
  await page.getByRole('tab',{name:'Senders',exact:true}).click();await waitOwn('53','1');
 });
 await check('real Gift succeeds once after lost response; retry retains acceptance and one score increment',async()=>{
  const key=randomUUID();const first=await f.send(f.users.ordinary.id,key);assert.equal(first.replayed,false);
  const stamp=async()=>(await f.db.pool.query('select g.accepted_at::text at from famo_gift_acceptance.requests r join famo_gift_acceptance.groups g on g.id=r.group_id where r.actor_id=$1 and r.request_id=$2',[f.users.ordinary.id,key])).rows[0].at;
  const at=await stamp();assert.equal((await f.send(f.users.ordinary.id,key)).replayed,true);assert.equal(await stamp(),at);
  await page.getByRole('button',{name:'Refresh rankings',exact:true}).click();await waitOwn('1','2');
  const before=await board();await f.send(f.users.ordinary.id,randomUUID(),{rollback:true});await f.send(f.users.ordinary.id,randomUUID(),{gift:2});
  const after=await board();assert.deepEqual(after.data.rows,before.data.rows);
  assert.deepEqual(after.data.my_entry,before.data.my_entry);
 });
 await check('network failure retains marked stale ranks; retry recovers without duplicating rows',async()=>{
  const path='**/__competition_local/api/competitions/'+f.active+'/leaderboards/sender';
  await page.route(path,r=>r.abort());await page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Refresh failed'}).waitFor();await waitOwn('1','2');
  await page.unroute(path);await page.getByRole('button',{name:'Retry',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[role=alert]'));assert.equal(await page.locator('.champ-rank-list>li').count(),50);
 });
 await check('token refresh reloads authenticated reads; delayed old-account board cannot restore own rank',async()=>{
  const before=(await session()).access_token;await delay(1100);await page.getByRole('button',{name:'Refresh token',exact:true}).click();
  await page.waitForFunction(old=>window.__readLab.getContextSession()?.access_token!==old,before);await waitOwn('1','2');
  const path='**/__competition_local/api/competitions/'+f.active+'/leaderboards/sender';let release,entered;
  const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
  await page.route(path,async r=>{const response=await r.fetch({headers:{...r.request().headers(),Origin:base}});
   assert.equal(response.status(),200);entered();await hold;await r.fulfill({response}).catch(()=>{});});
  await page.getByRole('button',{name:'Refresh rankings',exact:true}).click();await ready;
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Email',{exact:true}).waitFor();
  assert.equal(await own().count(),0);await page.unroute(path);await signIn('editor');release();
  await page.getByRole('heading',{name:'Leaderboard',exact:true}).waitFor();assert.equal(await own().count(),0);
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();await waitOwn('1','54');
 });
 await check('read-only freeze snapshot and cutoff keep missed Gifts settled without late attribution',async()=>{
  const edges=(await f.db.pool.query(`select famo_competitions.acceptance_in_window('2031-01-01T00:00:00Z','2031-01-02T00:00:00Z','2031-01-01T00:00:00Z') at_start,
   famo_competitions.acceptance_in_window('2031-01-01T00:00:00Z','2031-01-02T00:00:00Z','2031-01-01T23:59:59.999999Z') before_end,
   famo_competitions.acceptance_in_window('2031-01-01T00:00:00Z','2031-01-02T00:00:00Z','2031-01-02T00:00:00Z') at_end`)).rows[0];
  assert.deepEqual(edges,{at_start:true,before_end:true,at_end:false});
  ordinary=await login('ordinary'); // Browser global logout invalidated earlier sessions of this account.
  finished=f.active;
  await f.send(f.users.ordinary.id);const before=await board(finished);assert.equal(before.data.my_entry.score,'3');
  const remaining=(await f.db.pool.query('select extract(epoch from ends_at-clock_timestamp()) seconds from famo_competitions.cycles where id=$1',[finished])).rows[0].seconds;
  assert.ok(Number(remaining)>0,'The pre-cutoff journey must complete before the real deadline');
  console.log('Waiting for real local competition deadline: '+Math.ceil(Number(remaining))+'s');
  while(!(await f.db.pool.query('select clock_timestamp()>=ends_at done from famo_competitions.cycles where id=$1',[finished])).rows[0].done)await delay(500);
  const refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:ordinary.refresh_token}});
  assert.equal(refreshed.status,200);ordinary=refreshed.data;
  const count=async()=>(await f.db.pool.query('select count(*)::int n from sent_gifts')).rows[0].n;
  const n=await count();await f.send(f.users.ordinary.id);assert.equal(await count(),n+1);
  assert.equal((await board(finished)).data.my_entry.score,'3');
  let release,entered;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
  probe={enter:entered,wait:hold};const inFlight=board(finished);await ready;
  try{assert.equal((await f.adapter.freeze(finished)).final,true);}finally{release();}
  const old=await inFlight;assert.equal(old.data.final,false);assert.equal(old.data.state,'active');assert.equal(old.data.competition.state,'active');
  const final=await board(finished);assert.equal(final.data.final,true);assert.equal(final.data.state,'settlement_pending');
  assert.equal(final.data.competition.state,'settlement_pending');assert.equal(final.data.closed_at,final.data.competition.closed_at);
  assert.equal(final.data.rewards_granted,false);
  const repeated=await f.adapter.freeze(finished);
  assert.equal((await f.db.pool.query('select $1::timestamptz=$2::timestamptz same',[repeated.closed_at,final.data.closed_at])).rows[0].same,true);
  await page.goto(base+'/championships/'+finished);await page.getByRole('heading',{name:'Final leaderboard',exact:true}).waitFor();
  await page.locator('[data-reward-status=pending]').waitFor();
  assert.equal(await page.getByRole('button',{name:/Grant|Publish|Freeze/}).count(),0);
 });
 await check('Hub history and frozen Sender/Receiver results fit EN/AR 320, 390 and 1280 widths',async()=>{
  for(const lang of ['en','ar']){
   if(lang==='ar')await page.getByRole('button',{name:'العربية / English',exact:true}).click();
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});
    for(const surface of ['hub','finished']){
     await page.getByRole('link',{name:'Championships',exact:true}).click();
     await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).waitFor();
     if(surface==='finished'){
      await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();
      await page.locator('[data-reward-status=pending]').waitFor();
      await page.getByRole('tab',{name:lang==='ar'?'المُستقبلون':'Receivers',exact:true}).click();await own().waitFor();
     }
     const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
     assert.ok(layout.scroll<=width+1,JSON.stringify({lang,surface,...layout}));layouts.push({lang,surface,...layout});
     await page.screenshot({path:out+'/screenshots/'+surface+'-'+lang+'-'+width+'.png',fullPage:true});
    }
   }
  }
  await page.getByRole('button',{name:'العربية / English',exact:true}).click();
 });
 await check('Admin bridge still preserves dirty draft across refresh; Staff revoke does not invent read permission',async()=>{
  await page.getByRole('link',{name:'Admin',exact:true}).click();const title=page.locator('input[name=title]');
  await title.waitFor();await title.fill('Retained beside public reads');await delay(1100);
  const oldToken=(await session()).access_token;
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/permissions')&&r.status()===200&&r.request().headers().authorization!=='Bearer '+oldToken),
   page.getByRole('button',{name:'Refresh token',exact:true}).click()]);
  await page.waitForFunction(()=>document.querySelector('input[name=title]')?.value==='Retained beside public reads');
  await f.setPermission('editor',{can_view_competitions:false,can_manage_competitions:false});
  await page.getByRole('button',{name:'Refresh access',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('input[name=title]'));
  await page.getByRole('link',{name:'Championships',exact:true}).click();
  await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).waitFor();
 });
 await check('server-side logout clears stale private rank on the next browser read',async()=>{
  await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();await own().waitFor();
  const s=await session();await f.auth('/logout',{method:'POST',token:s.access_token});
  await page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('.champ-own-rank'));
  assert.equal(await page.locator('.champ-rank-list').count(),0);
 });
 await check('no Security definition/ACL changes during reads and zero reward grants',async()=>{
  await f.assertAuthority();assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
}catch(e){failed=e;console.error(e.stack);
 if(page&&!page.isClosed()){fs.writeFileSync(out+'/failure-ui.json',JSON.stringify({text:await page.locator('body').innerText()},null,2));
  await page.screenshot({path:out+'/failure-ui.png',fullPage:true});}
}finally{
 if(browser)await browser.close();if(vite)await vite.close();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,provider:f?.evidence,results,layouts,errors,externalRequests:external,
  passed:results.filter(r=>r.passed).length,failed:failed?1:0,realGiftCalls:true,profilePresentation:'anonymous placeholders',
  productionMutation:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}if(failed)process.exitCode=1;

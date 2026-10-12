// Real local Auth + private DB source + protected bytes. All accounts/media are synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {publishedReadFixture} from './published-read-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve('docs/competitions/evidence/security-identity-2026-10-12');
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],cache=resolve('tests/competitions/.runtime/security-identity-'+randomUUID());
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWTkAAAAASUVORK5CYII=','base64');
let f,vite,browser,page,base,handler,failed,catalog,gate,advisors;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function hold(fragment,targetId){
 assert.equal(gate,undefined);let ready,release;
 const reached=new Promise(r=>ready=r),waiting=new Promise(r=>release=r);
 gate={fragment,targetId,ready,waiting};
 return {reached:()=>Promise.race([reached,delay(10000).then(()=>{throw Error('Query pause not reached');})]),release};
}
try{
 console.log('Booting disposable Auth/PostgreSQL');
 f=await publishedReadFixture({activeDurationMs:12000});console.log('READY '+f.evidence.health.version);
 catalog=await installIdentitySource(f.db);
 try{
  const result=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),
   'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
   {windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  fs.writeFileSync(out+'/local-advisors.json',result.stdout);advisors={completed:true};
 }catch(e){advisors={completed:false,reason:e.stderr||e.message};fs.writeFileSync(out+'/local-advisors-unavailable.txt',String(advisors.reason));}
 console.log('Local advisors completed: '+advisors.completed);
 const q=(sql,p)=>f.db.pool.query(sql,p);
 const observedPool={options:f.db.pool.options,async connect(){const c=await f.db.pool.connect();return {release:e=>c.release(e),async query(sql,p){
  const value=await c.query(sql,p);
  if(gate&&typeof sql==='string'&&sql.includes('identity_initial')&&sql.includes(gate.fragment)&&(!gate.targetId||p?.includes(gate.targetId))){
   const current=gate;gate=undefined;current.ready();await current.waiting;
  }return value;
 }};}};
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/security-identity-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'local-private-identities',configureServer(s){s.middlewares.use((req,res,next)=>{
   if(req.url.startsWith('/__competition_local/api')||req.url.startsWith('/competition-identity-media/')){handler(req,res);return;}next();
  });}}],
  resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 const enable=()=>{handler=createLocalCompetitionHTTP({...f,pool:observedPool,origin:base,enablePublishedReads:true,enableIdentitySource:true});};
 handler=createLocalCompetitionHTTP({...f,pool:observedPool,origin:base,enablePublishedReads:true});
 const login=async name=>{const s=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(s.status,200);return s.data;};
 let ordinary=await login('ordinary'),editor=await login('editor'),owner=await login('owner');
 const request=async(path,{session=ordinary,data,origin=base,method=data?'POST':'GET'}={})=>{
  const response=await fetch(base+path,{method,headers:{...(origin?{Origin:origin}:{}),...(session?{Authorization:'Bearer '+session.access_token}:{}),
   ...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  const bytes=Buffer.from(await response.arrayBuffer());
  return {status:response.status,headers:response.headers,bytes,data:response.headers.get('content-type')?.includes('json')?JSON.parse(bytes.toString()):null};
 };
 const path='/__competition_local/api/competitions/'+f.active+'/leaderboards/';
 const identities=(mode='sender',options)=>request(path+mode+'/identities',options);
 const board=()=>request(path+'sender');
 const privacy=(options)=>request('/__competition_local/api/identity/privacy',options);
 const target=f.actors[0],second=f.actors[1],viewer=f.users.ordinary.id;
 const visible=(res,id=target)=>res.data.identities.find(row=>row.user_id===id);
 const policy=(id,audience='everyone',display='full')=>q("insert into famo_identity.visibility(user_id,audience,display) values($1,$2,$3) on conflict(user_id) do update set audience=excluded.audience,display=excluded.display,revision=gen_random_uuid()",[id,audience,display]);
 const follows=(a,b)=>q('insert into user_follows(follower_id,following_id) values($1,$2) on conflict do nothing',[a,b]);
 const unfollow=(a,b)=>q('delete from user_follows where follower_id=$1 and following_id=$2',[a,b]);
 const friendship=async(a,b)=>{await follows(a,b);await follows(b,a);};
 const nofriend=async(a,b)=>{await unfollow(a,b);await unfollow(b,a);};
 let baseline,media;
 await check('identity and media routes are absent unless explicitly enabled',async()=>{
  assert.equal((await identities()).status,404);enable();
 });
 await check('private source installs without changing existing Security; no raw/client/service grants',async()=>{
  await f.assertAuthority();
  for(const role of ['anon','authenticated','service_role','famo_identity_host']){
   for(const sql of ['select * from famo_identity.visibility','select * from famo_identity.avatars',
    'select famo_identity.can_disclose(null)']){
    const c=await f.db.pool.connect();try{
     await c.query('begin;set local role '+role);await assert.rejects(c.query(sql),e=>e.code==='42501');
    }finally{await c.query('rollback');c.release();}
   }
  }
  for(const role of ['anon','authenticated','service_role']){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);
    await assert.rejects(c.query("select famo_identity.set_visibility('everyone','full')"),e=>e.code==='42501');
   }finally{await c.query('rollback');c.release();}
  }
 });
 await check('missing policy is opaque; own identity and rank 53 are bound to real verified session',async()=>{
  const r=await identities();assert.equal(r.status,200);assert.equal(visible(r),undefined);
  assert.equal(r.data.viewer_id,viewer);assert.ok(visible(r,viewer));
  const b=await board();assert.equal(b.status,200);baseline=b.data.rows;
  assert.equal(baseline.length,50);assert.equal(Number(b.data.my_entry.rank),53);
 });
 await check('owner-only saved privacy supports accepted audiences and rejects forged owner/fields/invalid values',async()=>{
  for(const audience of ['everyone','friends','mutual','nobody']){
   const r=await privacy({session:editor,data:{audience,display:'full'}});
   assert.equal(r.status,200);assert.equal(r.data.viewer_id,f.users.editor.id);
   assert.equal(r.data.relationship_contract,'connections_mutual_follows_v1');
   assert.equal(r.data.settings.audience,audience);
  }
  for(const data of [{audience:'everyone',display:'full',user_id:target},{audience:'everyone',display:'count'},{audience:'???',display:'full'}])
   assert.equal((await privacy({session:editor,data})).status,400);
  await privacy({session:editor,data:{audience:'everyone',display:'full'}});
  assert.equal((await privacy({session:null})).status,401);
 });
 await check('server projection exposes only board names and protected media; public avatar URLs are never copied',async()=>{
  for(const id of [...f.actors,viewer])await policy(id);
  await q("update profiles set name=case when id=$1 then 'نور · Nour' when id=$2 then 'مريم · Mariam' else name end,avatar_url='https://tracking.invalid/private.png' where id=any($3::uuid[])",[target,second,[...f.actors,viewer]]);
  await q("update profiles set name=$2 where id=$1",[f.actors[2],'LongCompetitorNameWithoutSpaces'.repeat(5)]);
  for(const id of [target,second,viewer,f.users.editor.id])await q('insert into famo_identity.avatars(user_id,png) values($1,$2)',[id,png]);
  const r=await identities();assert.equal(r.status,200);assert.equal(r.data.identities.length,51);
  assert.deepEqual(Object.keys(visible(r)).sort(),['avatar_url','display_name','user_id','visible']);
  assert.equal(visible(r).display_name,'نور · Nour');media=visible(r).avatar_url;assert.ok(media);
  assert.ok(!JSON.stringify(r.data).includes('tracking.invalid'));assert.equal(visible(r,f.actors[51]),undefined);
  assert.equal((await request('/__competition_local/api/competitions/'+randomUUID()+'/leaderboards/sender/identities')).status,404);
 });
 await check('PNG requires fresh auth, same origin, same board and current asset; no signed/public bypass',async()=>{
  const r=await request(media);assert.equal(r.status,200);assert.deepEqual(r.bytes,png);
  assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('content-type'),'image/png');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await request(media,{session:null})).status,401);
  assert.equal((await request(media,{origin:'https://foreign.invalid'})).status,403);
  assert.equal((await request(media+'?token=not-authority')).status,400);
  assert.equal((await request(media.replace('/sender/','/receiver/'))).status,404);
  assert.equal((await request(media.replace(target,f.actors[51]))).status,404);
  assert.equal((await request(media.replace(f.active,f.upcoming))).status,404);
  const old=media;await q('update famo_identity.avatars set asset_id=gen_random_uuid() where user_id=$1',[target]);
  assert.equal((await request(old)).status,404);media=visible(await identities()).avatar_url;
 });
 await check('hidden, nobody, absent, legacy private and unknown policy deny names/media even to Staff',async()=>{
  for(const [audience,display] of [['everyone','hidden'],['nobody','full'],['friends','full'],['mutual','full']]){
   await policy(target,audience,display);assert.equal(visible(await identities()),undefined);assert.equal((await request(media)).status,404);
   assert.equal(visible(await identities('sender',{session:owner})),undefined);
  }
  await policy(target);
  for(const value of ['private','unknown']){
   await q("update profiles set settings=jsonb_set(settings,'{profileVisibility}',to_jsonb($2::text)) where id=$1",[target,value]);
   assert.equal(visible(await identities()),undefined);assert.equal((await request(media)).status,404);
  }
  await q("update profiles set settings=settings-'profileVisibility' where id=$1",[target]);
  assert.equal(visible(await identities()),undefined);
  await q("update profiles set settings=jsonb_set(settings,'{profileVisibility}','\"public\"') where id=$1",[target]);
  await q('delete from famo_identity.visibility where user_id=$1',[target]);assert.equal(visible(await identities()),undefined);await policy(target);
  await q("update profiles set settings=jsonb_set(settings,'{blurPhotosForNonMatches}','true') where id=$1",[target]);
  assert.equal(visible(await identities()).avatar_url,null);assert.equal((await request(media)).status,404);
  await q("update profiles set settings=jsonb_set(settings,'{blurPhotosForNonMatches}','false') where id=$1",[target]);
 });
 await check('friends means mutual follows; one-way follow and removed friendship do not grant disclosure',async()=>{
  await policy(target,'friends');await follows(target,viewer);assert.equal(visible(await identities()),undefined);
  await follows(viewer,target);assert.ok(visible(await identities()));assert.equal((await request(media)).status,200);
  await unfollow(viewer,target);assert.equal(visible(await identities()),undefined);assert.equal((await request(media)).status,404);
  await nofriend(target,viewer);
 });
 await check('mutual requires an eligible distinct third friend of both; blocked or deleted third party cannot prove it',async()=>{
  const third=f.users.viewer.id;await policy(target,'mutual');
  await friendship(target,viewer);assert.equal(visible(await identities()),undefined);await nofriend(target,viewer);
  await friendship(target,third);assert.equal(visible(await identities()),undefined);await friendship(viewer,third);
  assert.ok(visible(await identities()));
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[third]);
  assert.equal(visible(await identities()),undefined);await q('update auth.users set deleted_at=null where id=$1',[third]);
  await q('insert into blocks(blocker,blocked) values($1,$2)',[viewer,third]);
  assert.equal(visible(await identities()),undefined);await q('delete from blocks where blocker=$1 and blocked=$2',[viewer,third]);
  await nofriend(target,third);await nofriend(viewer,third);await policy(target);
 });
 await check('bilateral blocks, profile ban, Auth ban and active/permanent ban deny identity and bytes, preserving ranks',async()=>{
  for(const pair of [[viewer,target],[target,viewer]]){
   await q('insert into blocks(blocker,blocked) values($1,$2)',pair);
   assert.equal(visible(await identities()),undefined);assert.equal((await request(media)).status,404);
   assert.deepEqual((await board()).data.rows,baseline);await q('delete from blocks where blocker=$1 and blocked=$2',pair);
  }
  for(const [set,clear]of [
   ['update profiles set is_blocked=true where id=$1','update profiles set is_blocked=false where id=$1'],
   ["update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",'update auth.users set banned_until=null where id=$1'],
   ['insert into user_bans(user_id,is_active,banned_until) values($1,true,null)','delete from user_bans where user_id=$1']]){
   await q(set,[target]);assert.equal(visible(await identities()),undefined);assert.equal((await request(media)).status,404);await q(clear,[target]);
  }
  await q("insert into user_bans(user_id,is_active,banned_until) values($1,true,clock_timestamp()-interval '1 hour')",[target]);
  assert.ok(visible(await identities()));await q('delete from user_bans where user_id=$1',[target]);
 });
 await check('fresh statement rechecks in-flight identity revocation, media block and logout',async()=>{
  let h=hold('read_identities'),pending=identities();await h.reached();
  await policy(target,'nobody');h.release();assert.equal(visible(await pending),undefined);await policy(target);
  h=hold('read_avatar');pending=request(media);await h.reached();
  await q('insert into blocks(blocker,blocked) values($1,$2)',[target,viewer]);h.release();assert.equal((await pending).status,404);
  await q('delete from blocks where blocker=$1 and blocked=$2',[target,viewer]);
  h=hold('read_avatar');pending=request(media);await h.reached();
  await f.auth('/logout',{token:ordinary.access_token,method:'POST'});h.release();assert.ok([401,403].includes((await pending).status));
  ordinary=await login('ordinary');
 });
 await check('quality guard and deleted viewer fail closed without a Staff privacy bypass',async()=>{
  await q('update famo_private.quality_gate_config set enabled=true');
  await q('update profiles set avatar_url=null where id=$1',[target]);
  assert.equal(visible(await identities()),undefined);
  await q("update profiles set avatar_url='https://tracking.invalid/private.png' where id=$1",[target]);
  await q('update famo_private.quality_gate_config set enabled=false');
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[viewer]);
  assert.equal((await identities()).status,403);assert.equal((await request(media)).status,403);
  await q('update auth.users set deleted_at=null where id=$1',[viewer]);
 });
 await check('profile deletion and Auth soft/hard deletion revoke names and current media while scores survive',async()=>{
  const ids=[second,f.actors[3],f.actors[4]];
  for(const id of ids)await q('insert into famo_identity.avatars(user_id,png) values($1,$2) on conflict(user_id) do nothing',[id,png]);
  for(const [id,sql]of [[ids[0],'delete from profiles where id=$1'],[ids[1],'update auth.users set deleted_at=clock_timestamp() where id=$1'],[ids[2],'delete from auth.users where id=$1']]){
   const before=visible(await identities(),id);assert.ok(before?.avatar_url);await q(sql,[id]);
   assert.equal(visible(await identities(),id),undefined);assert.equal((await request(before.avatar_url)).status,404);
   assert.deepEqual((await board()).data.rows,baseline);
  }
  assert.equal((await q('select count(*)::int n from famo_identity.avatars where user_id=$1',[ids[2]])).rows[0].n,0);
 });
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>{const url=r.request().url();if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:'))return r.continue();
  external.push(new URL(url).origin);return r.abort();});
 await page.goto(base+'/championships');
 const rank=n=>page.locator('.champ-rank-list [data-rank="'+n+'"]');
 const waitName=(n,name)=>rank(n).locator('.champ-person strong').filter({hasText:name}).waitFor();
 const ready=()=>page.waitForFunction(()=>document.querySelector('.champ-results')?.getAttribute('aria-busy')==='false');
 const refresh=()=>page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
 const signIn=async name=>{
  await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);
  await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Auth identity').filter({hasText:f.credentials[name].email}).waitFor();
 };
 await check('real source renders protected Blob avatars with actual Top 50, Top 10 winner zone and own rank 53',async()=>{
  await signIn('ordinary');await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();await waitName(1,'نور');
  await page.waitForFunction(()=>document.querySelector('.champ-rank-list [data-rank="1"] img')?.naturalWidth>0);
  assert.equal(await page.locator('.champ-rank-list>li').count(),50);
  assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(),10);
  assert.equal(await page.locator('.champ-own-rank [data-rank="53"]').count(),1);
  assert.ok((await rank(1).locator('img').getAttribute('src')).startsWith('blob:'));
  assert.equal(await rank(1).locator('img').getAttribute('referrerpolicy'),'no-referrer');
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await page.locator('.champ-board-heading').evaluate(el=>el.scrollIntoView({block:'start'}));await page.screenshot({path:out+'/screenshots/real-private-source-desktop.png'});
 });
 await check('server privacy and block changes redact UI on refresh while frozen rank facts remain',async()=>{
  await policy(target,'nobody');await refresh();await waitName(1,'Competitor');assert.equal(await rank(1).locator('img').count(),0);
  await policy(target);await refresh();await waitName(1,'نور');
  await q('insert into blocks(blocker,blocked) values($1,$2)',[target,viewer]);await refresh();await waitName(1,'Competitor');
  assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await page.screenshot({path:out+'/screenshots/blocked-private-source.png'});
  await q('delete from blocks where blocker=$1 and blocked=$2',[target,viewer]);await refresh();await waitName(1,'نور');
 });
 await check('late Sender response cannot paint Receiver; Receiver uses separate actual identity',async()=>{
  const h=hold('read_identities');await refresh();await h.reached();
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();await waitName(1,'Local Auth editor');
  h.release();await delay(150);await waitName(1,'Local Auth editor');
  assert.equal(await page.locator('.champ-rank-list>li').count(),1);
  await page.getByRole('tab',{name:'Senders',exact:true}).click();await waitName(1,'نور');
 });
 await check('revoking media between identity projection and byte response produces initials, never stale image bytes',async()=>{
  const h=hold('read_avatar',target);await refresh();await h.reached();
  await policy(target,'nobody');h.release();
  // Other permitted photos may finish; the target media must not appear.
  await ready();await delay(250);assert.equal(await rank(1).locator('img').count(),0);
  await refresh();await waitName(1,'Competitor');await policy(target);await refresh();await waitName(1,'نور');
 });
 await check('token refresh and account switch reject delayed prior-session image URLs and identities',async()=>{
  let h=hold('read_identities');await refresh();await h.reached();await policy(target,'nobody');
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();await ready();await waitName(1,'Competitor');
  h.release();await delay(100);await waitName(1,'Competitor');
  await policy(target);await refresh();await waitName(1,'نور');
  h=hold('read_avatar',target);await refresh();await h.reached();
  await q('insert into blocks(blocker,blocked) values($1,$2)',[f.users.editor.id,target]);
  editor=await login('editor');await page.evaluate(s=>window.__readLab.setSession(s),editor);
  await page.getByLabel('Auth identity').filter({hasText:f.credentials.editor.email}).waitFor();await ready();await waitName(1,'Competitor');
  h.release();await delay(150);assert.equal(await rank(1).locator('img').count(),0);
  assert.equal(await page.locator('.champ-own-rank').count(),0);
  await q('delete from blocks where blocker=$1 and blocked=$2',[f.users.editor.id,target]);
  ordinary=await login('ordinary');await page.evaluate(s=>window.__readLab.setSession(s),ordinary);await waitName(1,'نور');
 });
 await check('logout clears protected photos and own rank despite a delayed actual media fetch',async()=>{
  const h=hold('read_avatar',target);await refresh();await h.reached();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Auth identity').filter({hasText:'Signed out'}).waitFor();
  h.release();await delay(150);assert.equal(await page.locator('.champ-rank-list').count(),0);assert.equal(await page.locator('.champ-avatar img').count(),0);
  await signIn('ordinary');await waitName(1,'نور');ordinary=await login('ordinary');
 });
 await check('final leaderboard still rechecks identity; no reward settlement executed',async()=>{
  const end=(await q('select ends_at from famo_competitions.cycles where id=$1',[f.active])).rows[0].ends_at.getTime();
  while(Date.now()<end){console.log('Waiting for local deadline');await delay(Math.min(10000,end-Date.now()+25));}
  assert.equal((await f.adapter.freeze(f.active)).final,true);await refresh();await page.locator('[data-reward-status=pending]').waitFor();
  await policy(target,'nobody');await refresh();await waitName(1,'Competitor');
  assert.equal(await rank(1).getAttribute('data-prize'),'true');assert.equal(await rank(1).locator('.champ-score strong').innerText(),'1');
  await policy(target);await refresh();await waitName(1,'نور');
 });
 await check('English/Arabic actual identity source fits 320, 390 and 1280 pixels',async()=>{
  for(const lang of ['en','ar']){
   if(lang==='ar')await page.getByRole('button',{name:'العربية / English',exact:true}).click();
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});await ready();
    const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(layout.scroll<=width+1,JSON.stringify({lang,...layout}));layouts.push({lang,...layout});
    await page.screenshot({path:out+'/screenshots/security-identity-'+lang+'-'+width+'.png',fullPage:true});
    await page.locator('.champ-board-heading').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.screenshot({path:out+'/screenshots/security-detail-'+lang+'-'+width+'.png'});
   }
  }
  await page.getByRole('button',{name:'العربية / English',exact:true}).click();
 });
 await check('actual identity-source denial clears read surface; existing Security unchanged and no grants/external calls',async()=>{
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[viewer]);await refresh();
  await page.waitForFunction(()=>!document.querySelector('.champ-rank-list'));
  assert.equal(await page.locator('.champ-avatar img').count(),0);
  await f.assertAuthority();assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
}catch(e){failed=e;console.error(e.stack);
 if(page&&!page.isClosed()){fs.writeFileSync(out+'/failure-ui.json',JSON.stringify({text:await page.locator('body').innerText()},null,2));await page.screenshot({path:out+'/failure-ui.png',fullPage:true});}
}finally{
 if(gate){gate.ready();gate=undefined;}
 if(browser)await browser.close();if(vite)await vite.close();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,provider:f?.evidence,results,layouts,errors,externalRequests:external,
  passed:results.filter(r=>r.passed).length,failed:failed?1:0,identityAuthorityInstalled:Boolean(catalog),catalog,advisors,
  identityPresentation:'actual private Security source over verified GoTrue sessions; synthetic accounts/media only',
  relationshipContract:'mutual follows; distinct eligible third friend for shared audience',productionMutation:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}if(failed)process.exitCode=1;

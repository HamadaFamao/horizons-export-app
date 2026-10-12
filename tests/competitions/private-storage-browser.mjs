import {execFile} from 'node:child_process';
import {createServer as createHTTPServer} from 'node:http';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {publishedReadFixture} from './published-read-fixture.mjs';
import {privateStorageFixture} from './private-storage-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {createLocalMediaCleanup} from '../../server/security/local-candidate/avatar-commands.mjs';
import {PRIVATE_AVATAR_BUCKET,sha256} from '../../server/security/local-candidate/private-object-store.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
const out=resolve(process.env.COMPETITION_STORAGE_EVIDENCE_DIR||'docs/competitions/evidence/private-storage-2026-10-12'),cache=resolve('tests/competitions/.runtime/storage-ui-'+randomUUID());
fs.mkdirSync(out+'/screenshots',{recursive:true});
const results=[],layouts=[],errors=[],external=[],releases=[],sqlFailures=[],transientRetries=[];
let f,storage,vite,apiServer,browser,page,base,handler,failed,catalog,gate,advisors,failAfterPut=false,failRemove=false;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
function hold(op){let ready,release;const reached=new Promise(r=>ready=r),waiting=new Promise(r=>release=r);gate={op,ready,waiting};releases.push(release);
 return {reached:()=>Promise.race([reached,delay(10000).then(()=>{throw Error('Storage pause not reached');})]),release};}
try{
 console.log('Booting real local Auth and Storage');
 f=await publishedReadFixture();await installIdentitySource(f.db);catalog=await installPrivateStorage(f.db);
 // Capture database error codes without SQL parameters, credentials or response bodies.
 f.db.pool.on('acquire',client=>{
  if(client.__mediaDiagnostics)return;client.__mediaDiagnostics=true;const query=client.query.bind(client);
  client.query=(...args)=>{
   const result=query(...args);if(!result?.catch)return result;
   return result.catch(e=>{if(!['42501','40001','54000','22023'].includes(e.code)){
    const item={code:e.code,message:e.message,statement:String(args[0]).slice(0,160)};
    sqlFailures.push(item);console.error('LOCAL SQL FAILURE '+JSON.stringify(item));}throw e;});
  };
 });
 storage=await privateStorageFixture({jwks:f.jwks});console.log('READY real private Storage');
 try{
  const result=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),
   'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
   {windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  fs.writeFileSync(out+'/local-advisors.json',result.stdout);advisors={completed:true};
 }catch(e){advisors={completed:false,reason:e.stderr||e.message};fs.writeFileSync(out+'/local-advisors-unavailable.txt',String(advisors.reason));}
 const q=(s,p)=>f.db.pool.query(s,p);
 const wrapped={
  async put(...args){await storage.store.put(...args);if(gate?.op==='put'){const g=gate;gate=null;g.ready();await g.waiting;}
   if(failAfterPut){failAfterPut=false;throw Object.assign(Error('Simulated lost Storage response after successful PUT'),{status:503});}},
  async read(...args){const bytes=await storage.store.read(...args);if(gate?.op==='read'){const g=gate;gate=null;g.ready();await g.waiting;}return bytes;},
  async remove(...args){if(failRemove)throw Error('Simulated Storage deletion outage');return storage.store.remove(...args);},
 };
 const cleanup=createLocalMediaCleanup({pool:f.db.pool,store:wrapped});
 // HTTP checks use the actual handler without starting the browser bundler concurrently.
 apiServer=createHTTPServer((req,res)=>handler(req,res));
 await new Promise((resolve,reject)=>{apiServer.once('error',reject);apiServer.listen(0,'127.0.0.1',resolve);});
 base='http://127.0.0.1:'+apiServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enablePublishedReads:true,enableIdentitySource:true,privateStorage:wrapped});
 const startBrowserServer=async()=>{
  await new Promise((resolve,reject)=>apiServer.close(e=>e?reject(e):resolve()));apiServer=null;
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/storage-preview'),publicDir:resolve('public'),cacheDir:cache,
  plugins:[react(),{name:'local-private-storage',configureServer(s){s.middlewares.use((req,res,next)=>{
   if(req.url.startsWith('/__competition_local/api')||req.url.startsWith('/competition-identity-media/')){handler(req,res);return;}next();
  });}}],
  resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
  server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
   '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enablePublishedReads:true,enableIdentitySource:true,privateStorage:wrapped});
 };
 const login=async name=>{const s=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(s.status,200);return s.data;};
 let editor=await login('editor'),ordinary=await login('ordinary');
 const target=f.users.editor.id,viewer=f.users.ordinary.id,avatar='/__competition_local/api/identity/avatar';
 const api=async(path,{session=editor,method='GET',bytes,type='image/png',key,expected,origin=base}={})=>{
  const r=await fetch(base+path,{method,headers:{Origin:origin,...(session?{Authorization:'Bearer '+session.access_token}:{}),
   ...(bytes?{'Content-Type':type}:{}),...(key?{'Idempotency-Key':key,'If-Match':'"'+(expected||'none')+'"'}:{})},body:bytes});
  const b=Buffer.from(await r.arrayBuffer());return {status:r.status,bytes:b,headers:r.headers,data:r.headers.get('content-type')?.includes('json')?JSON.parse(b.toString()):null};
 };
 const head=async(session=editor)=>{const r=await api(avatar,{session});assert.equal(r.status,200);return r.data;};
 const upload=(bytes,extra={})=>api(avatar,{method:'POST',bytes,key:randomUUID(),...extra});
 const remove=(extra={})=>api(avatar,{method:'DELETE',key:randomUUID(),...extra});
 const identities=()=>api('/__competition_local/api/competitions/'+f.active+'/leaderboards/receiver/identities',{session:ordinary});
 const imageURL=async()=>{const r=await identities();assert.equal(r.status,200);return r.data.identities.find(v=>v.user_id===target)?.avatar_url;};
 const image=path=>api(path,{session:ordinary});
 const record=async id=>(await q('select object_key,sha256,asset_id from famo_identity.avatars where user_id=$1',[id])).rows[0];
 const objects=async()=>(await storage.db.pool.query('select name from storage.objects where bucket_id=$1 order by name',[PRIVATE_AVATAR_BUCKET])).rows.map(r=>r.name);
 const due=()=>q("update famo_identity.media_commands set cleanup_after=clock_timestamp()-interval '1 second' where state in('pending','obsolete','deleting','deleted')");
 const png=await sharp({create:{width:400,height:300,channels:3,background:'#a72d54'}}).png().toBuffer();
 const blue=await sharp({create:{width:500,height:400,channels:3,background:'#285eac'}}).png().toBuffer();
 const jpeg=await sharp({create:{width:320,height:320,channels:3,background:'#008c6f'}}).withExif({IFD0:{Artist:'PRIVATE METADATA'}}).jpeg().toBuffer();
 const webp=await sharp({create:{width:200,height:200,channels:3,background:'#d3a740'}}).webp().toBuffer();
 await q("insert into famo_identity.visibility(user_id,audience,display) values($1,'everyone','full')",[target]);
 await check('local candidate preserves existing Security/identity functions; write/cleanup capabilities cannot be called by clients',async()=>{
  await f.assertAuthority();
  for(const role of ['anon','authenticated','service_role']){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role '+role);
    await assert.rejects(c.query('select famo_identity.begin_avatar_upload(null,null,null,null)'),e=>e.code==='42501');
   }finally{await c.query('rollback');c.release();}
  }
  const c=await f.db.pool.connect();try{await c.query('begin;set local role famo_identity_host');
   await assert.rejects(c.query('select famo_identity.claim_media_cleanup()'),e=>e.code==='42501');
  }finally{await c.query('rollback');c.release();}
  assert.equal((await storage.db.pool.query("select rolbypassrls from pg_roles where rolname='famo_media_worker'")).rows[0].rolbypassrls,false);
 });
 await check('upload is owner/session bound; malformed image, SVG, MIME mismatch, oversized body/pixels and injected target fail closed',async()=>{
  assert.equal((await upload(png,{session:null})).status,401);
  assert.equal((await upload(png,{origin:'https://foreign.invalid'})).status,403);
  assert.equal((await api(avatar+'/'+viewer,{method:'POST',bytes:png})).status,404);
  for(const [bytes,type,status]of [[Buffer.from('<svg/>'),'image/png',415],[png.subarray(0,30),'image/png',415],[png,'image/jpeg',415],[Buffer.alloc(2097153),'image/png',413]]){
   assert.equal((await upload(bytes,{type})).status,status);
  }
  const bomb=await sharp({create:{width:5000,height:5000,channels:3,background:'#fff'}}).png().toBuffer();
  assert.equal((await upload(bomb)).status,415);assert.deepEqual(await objects(),[]);
 });
 let current,first,firstReceipt,firstKey=randomUUID();
 await check('PNG upload stores actual private bytes and an atomic current reference; exact retry retains identity and conflicting key fails',async()=>{
  const r=await upload(png,{key:firstKey});assert.equal(r.status,200);firstReceipt=r.data;current=r.data;
  first=await record(target);assert.ok(first.object_key);assert.equal((await objects()).length,1);
  assert.deepEqual((await upload(png,{key:firstKey})).data,firstReceipt);
  assert.equal((await upload(blue,{key:firstKey})).status,409);
  const served=await image(await imageURL());assert.equal(served.status,200);assert.equal(sha256(served.bytes),first.sha256);
  assert.equal(served.headers.get('cache-control'),'private, no-store');
  assert.equal((await head()).revision,current.revision);
 });
 await check('raw private bucket, listing, signed URLs and direct authenticated writes cannot bypass identity authorization',async()=>{
  const auth={Authorization:'Bearer '+ordinary.access_token},key=first.object_key;
  for(const path of ['/object/public/'+PRIVATE_AVATAR_BUCKET+'/'+key,'/object/authenticated/'+PRIVATE_AVATAR_BUCKET+'/'+key]){
   const r=await storage.raw(path,{headers:auth});assert.ok(!r.ok,'Unexpected direct Storage access');
  }
  for(const [path,body]of [['/object/list/'+PRIVATE_AVATAR_BUCKET,{prefix:''}],['/object/sign/'+PRIVATE_AVATAR_BUCKET+'/'+key,{expiresIn:3600}]]){
   const r=await storage.raw(path,{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(path.includes('/list/')){const rows=await r.json();assert.ok(!r.ok||Array.isArray(rows)&&rows.length===0);}
   else assert.ok(!r.ok);
  }
  const raw=await storage.raw('/object/'+PRIVATE_AVATAR_BUCKET+'/'+viewer+'/'+randomUUID()+'.png',{method:'POST',headers:{...auth,'Content-Type':'image/png'},body:png});
  assert.ok(!raw.ok);assert.equal((await objects()).length,1);
 });
 await check('JPEG and WebP replacements strip EXIF, resize on server and revoke old URLs; stale revision cannot replace a newer image',async()=>{
  let old=await imageURL();
  let r=await upload(jpeg,{type:'image/jpeg',expected:current.revision});assert.equal(r.status,200);current=r.data;
  assert.equal((await image(old)).status,404);
  const saved=await image(await imageURL()),meta=await sharp(saved.bytes).metadata();assert.equal(meta.format,'png');assert.equal(meta.width,256);assert.equal(meta.exif,undefined);assert.equal(meta.icc,undefined);
  assert.equal((await upload(blue,{expected:firstReceipt.revision})).status,409);
  old=await imageURL();r=await upload(webp,{type:'image/webp',expected:current.revision});assert.equal(r.status,200);current=r.data;
  assert.equal((await image(old)).status,404);await cleanup();assert.equal((await objects()).length,1);
 });
 await check('simultaneous replacements resolve one revision; simultaneous retry of one key reuses one object and receipt',async()=>{
  const expected=current.revision;
  // A timed-out statement is a 503/unknown outcome; replay the ORIGINAL request key.
  // Never accept a 503 as a pass or mint a new operation to make the assertion pass.
  const retrySame=async(bytes,options)=>{
   let r;for(let attempt=0;attempt<3;attempt++){
    r=await upload(bytes,options);if(r.status!==503)return r;
    transientRetries.push({scenario:'simultaneous replacements',attempt:attempt+1,status:r.status});await delay(100);
   }return r;
  };
  const pair=await Promise.all([retrySame(png,{expected,key:randomUUID()}),retrySame(blue,{expected,key:randomUUID()})]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);current=pair.find(r=>r.status===200).data;
  const key=randomUUID(),again=await Promise.all([retrySame(blue,{expected:current.revision,key}),retrySame(blue,{expected:current.revision,key})]);
  assert.deepEqual(again.map(r=>r.status),[200,200]);assert.deepEqual(again[0].data,again[1].data);current=again[0].data;
  await due();await cleanup();assert.equal((await objects()).length,1);
 });
 await check('lost Storage response after successful PUT leaves the old image active; retry safely completes the same object',async()=>{
  const before=await record(target),key=randomUUID(),expected=current.revision;failAfterPut=true;
  assert.equal((await upload(png,{key,expected})).status,503);assert.deepEqual(await record(target),before);
  const r=await upload(png,{key,expected});assert.equal(r.status,200);current=r.data;
  assert.deepEqual((await upload(png,{key,expected})).data,r.data);await cleanup();assert.equal((await objects()).length,1);
 });
 await check('block in either direction and privacy hiding deny private media; a block during download also denies response bytes',async()=>{
  for(const pair of [[viewer,target],[target,viewer]]){
   const url=await imageURL();await q('insert into blocks(blocker,blocked) values($1,$2)',pair);
   assert.equal(await imageURL(),undefined);assert.equal((await image(url)).status,404);
   await q('delete from blocks where blocker=$1 and blocked=$2',pair);
  }
  const blockURL=await imageURL(),blocked=hold('read'),blockDownload=image(blockURL);await blocked.reached();
  await q('insert into blocks(blocker,blocked) values($1,$2)',[target,viewer]);blocked.release();assert.equal((await blockDownload).status,404);
  await q('delete from blocks where blocker=$1 and blocked=$2',[target,viewer]);
  const url=await imageURL(),h=hold('read'),pending=image(url);await h.reached();
  await q("update famo_identity.visibility set display='hidden' where user_id=$1",[target]);h.release();assert.equal((await pending).status,404);
  await q("update famo_identity.visibility set display='full' where user_id=$1",[target]);
 });
 await check('replacement while bytes are in flight cannot return the prior avatar',async()=>{
  const url=await imageURL(),h=hold('read'),pending=image(url);await h.reached();
  const r=await upload(blue,{expected:current.revision});assert.equal(r.status,200);current=r.data;
  h.release();assert.equal((await pending).status,404);await cleanup();
 });
 await check('logout after object upload denies commit; abandoned pending objects remain private and are collected',async()=>{
  const before=await record(target),h=hold('put'),pending=upload(png,{expected:current.revision});await h.reached();
  await f.auth('/logout',{token:editor.access_token,method:'POST'});h.release();assert.ok([401,403].includes((await pending).status));
  assert.deepEqual(await record(target),before);editor=await login('editor');await due();await cleanup();assert.equal((await objects()).length,1);
 });
 await check('delete is idempotent and changes revision; old upload retry cannot resurrect it; cleanup retries and late orphan writes are collected',async()=>{
  const old=await record(target),url=await imageURL(),key=randomUUID(),expected=current.revision;
  let r=await remove({key,expected});assert.equal(r.status,200);assert.equal(r.data.asset_id,null);current=r.data;
  assert.equal((await image(url)).status,404);assert.deepEqual((await remove({key,expected})).data,r.data);
  assert.deepEqual((await upload(png,{key:firstKey})).data,firstReceipt);assert.equal((await head()).asset_id,null);
  failRemove=true;assert.equal((await cleanup()).removed,0);assert.ok((await objects()).includes(old.object_key));
  failRemove=false;await due();await cleanup();assert.deepEqual(await objects(),[]);assert.deepEqual(await storage.files(),[]);
  // Simulate a Storage request completing after its cleanup acknowledgement.
  const late=await sharp(png).resize(64,64).png().toBuffer();await storage.store.put(old.object_key,late,sha256(late));
  await due();await cleanup();assert.deepEqual(await objects(),[]);assert.deepEqual(await storage.files(),[]);assert.equal((await head()).asset_id,null);
 });
 await check('new deletion work is not starved by old cleanup tombstones',async()=>{
  const ids=[];
  for(let n=0;n<51;n++){const key=randomUUID();ids.push(key);await q("insert into famo_identity.media_commands(user_id,request_key,kind,asset_id,input_sha256,sha256,state,created_at,cleanup_after) values($1,$2,'upload',$3,$4,$4,'deleted',clock_timestamp()-interval '2 hours',clock_timestamp()-interval '2 hours')",[viewer,key,randomUUID(),'a'.repeat(64)]);}
  const r=await upload(blue,{expected:current.revision});assert.equal(r.status,200);current=r.data;const key=(await record(target)).object_key;
  const deleted=await remove({expected:current.revision});assert.equal(deleted.status,200);current=deleted.data;
  const c=await f.db.pool.connect();try{await c.query('begin;set local role famo_identity_gc');
   const rows=(await c.query('select famo_identity.claim_media_cleanup() value')).rows[0].value;
   assert.equal(rows.length,50);assert.ok(rows.some(v=>v.object_key===key));
  }finally{await c.query('rollback');c.release();}
  // Remove only the explicitly created no-object queue fixtures, then execute real deletion.
  await q('delete from famo_identity.media_commands where user_id=$1 and request_key=any($2::uuid[])',[viewer,ids]);
  await cleanup();assert.deepEqual(await objects(),[]);assert.deepEqual(await storage.files(),[]);
 });
 await check('pending upload quota is bounded; expired staged uploads cannot later publish and cleanup removes them',async()=>{
  for(let n=0;n<3;n++){failAfterPut=true;assert.equal((await upload(png,{session:ordinary})).status,503);}
  assert.equal((await upload(png,{session:ordinary})).status,429);
  const rows=(await q("select request_key,asset_id from famo_identity.media_commands where user_id=$1 and state='pending'",[viewer])).rows;
  assert.equal(rows.length,3);await due();await cleanup();
  const c=await f.db.pool.connect();try{
   // Only inspect the durable state here: an expired request must stay unpublishable.
   assert.equal((await c.query("select count(*)::int n from famo_identity.media_commands where user_id=$1 and state='pending'",[viewer])).rows[0].n,0);
  }finally{c.release();}
  assert.equal((await upload(png,{session:ordinary,key:rows[0].request_key})).status,409);
  assert.equal((await head(ordinary)).asset_id,null);
 });
 await check('private objects persist across a real Storage process restart',async()=>{
  const r=await upload(png,{expected:current.revision});assert.equal(r.status,200);current=r.data;
  const before=await image(await imageURL());await storage.restart();const after=await image(await imageURL());assert.equal(after.status,200);assert.deepEqual(after.bytes,before.bytes);
 });
 await startBrowserServer();
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{const url=route.request().url();if(url.startsWith(base+'/')||url.startsWith('blob:')||url.startsWith('data:'))return route.continue();external.push(new URL(url).origin);return route.abort();});
 await page.goto(base+'/championships');
 const signIn=async name=>{await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Auth identity').filter({hasText:f.credentials[name].email}).waitFor();};
 const editorBox=()=>page.getByRole('region',{name:'Private avatar editor'});
 const status=()=>editorBox().getByRole('status');
 const refresh=()=>page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
 const firstRow=()=>page.locator('.champ-rank-list [data-rank="1"]');
 const waitPhoto=()=>page.waitForFunction(()=>document.querySelector('.champ-rank-list [data-rank="1"] img')?.naturalWidth>0);
 const choose=bytes=>page.getByLabel('Choose image',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:bytes});
 await check('browser upload/replace/remove uses real Auth and private Storage; leaderboard shows the new protected image',async()=>{
  await signIn('editor');await page.locator('.champ-card').filter({hasText:'Local Weekly Rose'}).click();await page.getByRole('tab',{name:'Receivers',exact:true}).click();
  await waitPhoto();await choose(blue);await page.getByRole('button',{name:'Save private image',exact:true}).click();
  await status().filter({hasText:'Private image saved'}).waitFor();await refresh();await waitPhoto();
  assert.ok((await firstRow().locator('img').getAttribute('src')).startsWith('blob:'));
  await page.screenshot({path:out+'/screenshots/uploaded-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Remove private image',exact:true}).click();await status().filter({hasText:'Private image removed'}).waitFor();
  await refresh();await page.waitForFunction(()=>!document.querySelector('.champ-rank-list [data-rank="1"] img'));await cleanup();
  await choose(png);await page.getByRole('button',{name:'Save private image',exact:true}).click();await status().filter({hasText:'Private image saved'}).waitFor();await refresh();await waitPhoto();
 });
 await check('browser stale revision conflict is visible and refreshes state without claiming upload success',async()=>{
  editor=await login('editor');const before=await head();assert.equal((await upload(blue,{expected:before.revision})).status,200);
  await choose(png);await page.getByRole('button',{name:'Save private image',exact:true}).click();
  await status().filter({hasText:'Image changed'}).waitFor();
  await page.getByRole('button',{name:'Save private image',exact:true}).click();await status().filter({hasText:'Private image saved'}).waitFor();
 });
 await check('account switch during actual upload cannot attach the prior account mutation or file to the new editor',async()=>{
  await choose(blue);const h=hold('put');await page.getByRole('button',{name:'Save private image',exact:true}).click();await h.reached();
  ordinary=await login('ordinary');await page.evaluate(s=>window.__readLab.setSession(s),ordinary);
  await page.getByLabel('Auth identity').filter({hasText:f.credentials.ordinary.email}).waitFor();h.release();await delay(200);
  assert.equal(await page.getByRole('button',{name:'Save private image',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'Remove private image',exact:true}).isDisabled(),true);
  assert.equal((await head(ordinary)).asset_id,null);editor=await login('editor');
  await page.evaluate(s=>window.__readLab.setSession(s),editor);await page.getByLabel('Auth identity').filter({hasText:f.credentials.editor.email}).waitFor();await status().filter({hasText:'Private image ready'}).waitFor();
 });
 await check('upload controls and protected leaderboard fit mobile 320/390 and desktop 1280',async()=>{
  // Wait for the new account leaderboard and its authorized image, not a loading shell.
  await waitPhoto();
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:900});await waitPhoto();const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,leaderboard:!!document.querySelector('.champ-rank-list'),imageLoaded:document.querySelector('.champ-rank-list [data-rank="1"] img')?.naturalWidth>0}));
   assert.ok(layout.scroll<=width+1,JSON.stringify(layout));layouts.push(layout);
   await page.screenshot({path:out+'/screenshots/upload-'+width+'.png',fullPage:true});
  }
 });
 await check('profile deletion, Auth soft deletion and Auth hard deletion purge owned private objects without changing competition scores',async()=>{
  const board=()=>api('/__competition_local/api/competitions/'+f.active+'/leaderboards/receiver',{session:ordinary});
  const baseline=(await board()).data.rows,url=await imageURL();
  for(const [name,sql]of [['editor','delete from profiles where id=$1'],['viewer','update auth.users set deleted_at=clock_timestamp() where id=$1'],['expiry','delete from auth.users where id=$1']]){
   const session=await login(name),id=f.users[name].id;
   if(name!=='editor')assert.equal((await upload(png,{session})).status,200);
   const obj=await record(id);assert.ok(obj?.object_key);await q(sql,[id]);
   assert.ok([401,403].includes((await api(avatar,{session})).status));
   await cleanup();assert.ok(!(await objects()).includes(obj.object_key));
  }
  assert.equal((await image(url)).status,404);assert.deepEqual((await board()).data.rows,baseline);
  // The normal poll may already have revoked the surface after profile deletion.
  if(await page.locator('.champ-rank-list').count()){
   try{await page.getByRole('button',{name:'Refresh rankings',exact:true}).click({timeout:1000});}
   catch{assert.equal(await page.locator('.champ-rank-list').count(),0);}
  }
  await page.waitForFunction(()=>!document.querySelector('.champ-rank-list'));
  await f.assertAuthority();assert.equal((await q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 });
}catch(e){failed=e;console.error(e.stack);if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.png',fullPage:true});}
finally{
 releases.forEach(r=>r());if(browser)await browser.close();if(apiServer)await new Promise(r=>apiServer.close(r));if(vite)await vite.close();if(storage)await storage.stop();if(f)await f.stop();
 if(fs.existsSync(cache)){assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?{name:failed.name,message:failed.message}:null,results,layouts,errors,external,sqlFailures,transientRetries,
  provider:f?.evidence,storage:storage?.evidence,decoder:sharp.versions,catalog,advisors,productionMutation:false,realDataMigration:false,rewardGrants:0,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

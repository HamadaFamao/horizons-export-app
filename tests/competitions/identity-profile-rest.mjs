import {createHostedProfilePhotoStore} from '../../server/security/rest-candidate/profile-object-store.mjs';
// Actual isolated GoTrue, PostgreSQL and Storage; synthetic accounts/media only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {nativeMediaAuthFixture} from './native-media-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {createProviderSessionVerifier} from '../../server/competitions/hosted-candidate/provider-session.mjs';
import {createIdentityTransport} from '../../server/security/hosted-candidate/identity-transport.mjs';
import {hostedIdentityPoolOptions,hostedIdentityRequestAllowed} from '../../server/security/hosted-candidate/identity-service.mjs';
import {createHostedPrivateObjectStore} from '../../server/security/hosted-candidate/private-object-store.mjs';
import {installIdentityREST,identityRESTCandidateSQL,nativeRESTAuthoritySQL} from '../../server/security/rest-candidate/package.mjs';
import {createIdentityREST,createRESTMemberCaller,createRESTMediaReader,createRESTCleanup} from '../../server/security/rest-candidate/rest-client.mjs';
import {createNativeMediaCredential,mediaIssuer} from '../../server/security/hosted-candidate/native-media-credential.mjs';
const resources=[];
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const out='docs/competitions/evidence/identity-profile-2026-10-14/native',ref='wymywyrdahtahkfxxkkt';
const checks=[];let f,storage,server,failed,afterVerify,afterRead,advisors,failPut=false;
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
const snapshotSQL="select n.nspname,p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,pg_get_userbyid(p.proowner) owner,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private','famo_competitions') and p.prokind='f' order by 1,2";
try{
 f=await fullAuthFixture({a11FullComposition:true,nativeAdminProvisioning:true,restAsAuthenticator:true,jwtExpirySeconds:3600,issuerOverride:mediaIssuer,installCompetition:async db=>{
  await installCompletePackage(db);
  await db.pool.query("grant usage on schema public to public;create schema if not exists net;grant usage on schema net to public;create table if not exists net.http_request_queue(id bigint,headers jsonb);grant all on net.http_request_queue to public");
  await db.pool.query("insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('competition-private-avatars','competition-private-avatars',false,65536,array['image/png'])");
  const before=(await db.pool.query(snapshotSQL)).rows;
  const netBefore=(await db.pool.query("select nspacl::text from pg_namespace where nspname='net'")).rows;
  await installIdentityREST(db);
  await check('new REST authority preserves net and all prior functions except accepted profile-quality change',async()=>{
   const after=(await db.pool.query(snapshotSQL)).rows;
   assert.deepEqual(after.filter(x=>x.signature!=='famo_private.quality_complete(uuid)'),before.filter(x=>x.signature!=='famo_private.quality_complete(uuid)'));
   assert.deepEqual((await db.pool.query("select nspacl::text from pg_namespace where nspname='net'")).rows,netBefore);
   assert.equal((await db.pool.query("select has_schema_privilege('famo_media_worker','public','USAGE') ok")).rows[0].ok,false);
   assert.equal((await db.pool.query("select has_schema_privilege('authenticated','public','USAGE') ok")).rows[0].ok,true);
  });
 }});
 const q=(s,p)=>f.db.pool.query(s,p),auth=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return r.data;};
 // Synthetic existing images make the Staff viewers quality-eligible; owner private-photo flow starts empty below.
 await q("update profiles set avatar_url='https://synthetic.invalid/legacy.png' where id=any($1::uuid[])",[[f.users.editor.id,f.users.viewer.id,f.users.owner.id]]);
 const workers={};
 for(const purpose of ['identity','cleanup','media']){
  const id=randomUUID(),creds={email:purpose+'-'+randomUUID()+'@competition.test',password:randomBytes(48).toString('base64url')};
  await q("insert into famo_media_auth.workers(id,purpose,valid_until) values($1,$2,clock_timestamp()+interval '1 day')",[id,purpose]);
  const created=await f.authAdmin('/admin/users',{data:{id,...creds,role:'famo_media_worker',email_confirm:true}});assert.equal(created.status,200);
  await q('update famo_media_auth.workers set enabled=true where id=$1',[id]);
  const credential=createNativeMediaCredential({workerId:id,...creds,publishableKey:'sb_publishable_synthetic'},(url,options)=>fetch(f.authURL+url.slice(mediaIssuer.length),options));
  resources.push(credential);workers[purpose]={id,credential,rpc:createIdentityREST({workerId:id,getToken:credential.getToken,publishableKey:'sb_publishable_synthetic'},async(url,options)=>{const r=await fetch(f.restURL+url.slice(mediaIssuer.replace('/auth/v1','/rest/v1').length),options);if(!r.ok && r.status!==406){const error=await r.clone().json();console.log('LOCAL_REST_ERROR '+JSON.stringify({status:r.status,code:error.code,message:error.message}));}return r;})};
 }
 // Actual native Auth+Storage provider, separate disposable DB; full A11 REST is above.
 storage=await nativeMediaAuthFixture();
 await storage.db.pool.query(nativeRESTAuthoritySQL());
 const mediaId=randomUUID(),mediaCreds={email:'media-'+randomUUID()+'@competition.test',password:randomBytes(48).toString('base64url')};
 await storage.db.pool.query("insert into famo_media_auth.workers(id,valid_until) values($1,clock_timestamp()+interval '1 day')",[mediaId]);
 assert.equal((await storage.auth('/admin/users',{admin:true,data:{id:mediaId,...mediaCreds,role:'famo_media_worker',email_confirm:true}})).status,200);
 await storage.db.pool.query('update famo_media_auth.workers set enabled=true where id=$1',[mediaId]);
 const mediaCredential=createNativeMediaCredential({workerId:mediaId,...mediaCreds,publishableKey:'sb_publishable_synthetic'},(url,options)=>fetch(storage.authURL+url.slice(mediaIssuer.length),options));
 resources.push(mediaCredential);
 const privateStore=createHostedPrivateObjectStore({nativeWorkerId:mediaId,publishableKey:'sb_publishable_synthetic',getToken:mediaCredential.getToken},(url,options)=>fetch(storage.storage.url+url.slice(mediaIssuer.replace('/auth/v1','/storage/v1').length),options));
 const verifier=createProviderSessionVerifier({projectRef:ref,publishableKey:'sb_publishable_synthetic'},async(url,options)=>{assert.equal(url,'https://'+ref+'.supabase.co/auth/v1/user');return fetch(f.authURL+'/user',options);});
 const call=createRESTMemberCaller({rpc:workers.identity.rpc,seriesId:f.seriesId,verify:async bearer=>{const p=await verifier(bearer);if(afterVerify){const fn=afterVerify;afterVerify=null;await fn();}return p;}});
 const store={read:async k=>{const png=await privateStore.read(k);if(afterRead){const fn=afterRead;afterRead=null;await fn();}return png;},put:async(...a)=>{await privateStore.put(...a);if(failPut){failPut=false;throw Error('simulated lost upload response');}}};
 const profileStore=createHostedProfilePhotoStore((url,options)=>fetch(storage.storage.url+url.slice(('https://'+ref+'.supabase.co/storage/v1').length),options));
 const protectedProfileStore={read:async ref=>{const png=await profileStore.read(ref);if(afterRead){const fn=afterRead;afterRead=null;await fn();}return png;}};
 let base;server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const readMedia=createRESTMediaReader({rpc:workers.identity.rpc,verify:verifier,seriesId:f.seriesId});
 // Ranking is a performance hint, not an authority. This older fixture does not
 // install the public trial RPC; actual public RPC is tested in trial-release.mjs.
 const readPodium=async(bearer,cycle,mode)=>{const principal=await verifier(bearer);const board=(await q('select famo_competitions.accepted_leaderboard($1,$2,$3) value',[cycle,mode,principal.userId])).rows[0].value;return {...board,user_id:principal.userId};};
 const handler=createIdentityTransport({call,readMedia,readPodium,store,profileStore:protectedProfileStore,origin:base,validateRequest:req=>req.headers.host===new URL(base).host&&req.headers.origin===base});
 let ordinary=await auth('ordinary'),editor=await auth('editor'),viewer=await auth('viewer'),owner=await auth('owner');
 const request=async(path,{session=ordinary,method='GET',data,png,key,expected=null,origin=base,accept}={})=>{
  const r=await fetch(base+path,{method,headers:{Origin:origin,...(accept?{Accept:accept}:{}),...(session?{Authorization:'Bearer '+session.access_token}:{}),...(data?{'Content-Type':'application/json'}:{}),...(png?{'Content-Type':'image/png'}:{}),...(key?{'Idempotency-Key':key,'If-Match':JSON.stringify(expected??'none')}:{})},body:data?JSON.stringify(data):png});
  const bytes=Buffer.from(await r.arrayBuffer());if(r.headers.get('content-type')==='application/x-ndjson'){const frames=bytes.toString('utf8').trim().split('\n').map(x=>JSON.parse(x));return{status:r.status,headers:r.headers,bytes,data:frames[0],frames:frames.slice(1)};}return {status:r.status,headers:r.headers,bytes,data:r.headers.get('content-type')?.includes('json')?JSON.parse(bytes):null};
 };
 const api='/api/competitions/identity',privacy=(data,session=ordinary)=>request(api+'/privacy',{method:'POST',session,data}),avatar=(options={})=>request(api+'/avatar',options);
 const png=await sharp({create:{width:320,height:240,channels:4,background:'#ac2467'}}).png().toBuffer(),png2=await sharp({create:{width:200,height:400,channels:4,background:'#215789'}}).png().toBuffer();
 let receipt,media,cycle;
 await check('pinned TLS destination and exact hosted origin reject aliases and forged origins',async()=>{
  const o=hostedIdentityPoolOptions('a'.repeat(48));assert.equal(o.ssl.rejectUnauthorized,true);assert.equal(o.user,'famo_identity_login.wymywyrdahtahkfxxkkt');assert.equal(o.max,4);
  assert.equal(hostedIdentityRequestAllowed({method:'POST',headers:{host:'getfamo.com',origin:'https://getfamo.com'}}),true);
  for(const headers of [{host:'preview.invalid',origin:'https://getfamo.com'},{host:'getfamo.com',origin:'https://evil.invalid'},{host:'getfamo.com','x-original-url':'/admin',origin:'https://getfamo.com'}])assert.equal(hostedIdentityRequestAllowed({method:'POST',headers}),false);
 });
 await check('NOLOGIN native workers cannot reach public tables net or other worker purposes over actual REST',async()=>{
  assert.equal((await q("select rolcanlogin from pg_roles where rolname='famo_media_worker'")).rows[0].rolcanlogin,false);
  for(const op of ['profile','save_name','list','publish','grant'])await assert.rejects(()=>call('Bearer '+ordinary.access_token,op,{}),e=>e.code==='42501');
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,'famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)','EXECUTE') ok",[role])).rows[0].ok,false);
  const payload=JSON.parse(Buffer.from(ordinary.access_token.split('.')[1],'base64url'));
  const args={p_actor:f.users.ordinary.id,p_session:payload.session_id,p_exp:new Date(payload.exp*1000).toISOString(),p_series:f.seriesId,p_op:'visibility',p_input:{}};
  for(const purpose of ['media','cleanup'])await assert.rejects(()=>workers[purpose].rpc('request',args),e=>e.code==='42501');
  for(const purpose of ['identity','media'])await assert.rejects(()=>workers[purpose].rpc('cleanup',{p_op:'claim'}),e=>e.code==='42501');
  const token=await workers.identity.credential.getToken();
  for(const schema of ['public','net','famo_media_auth','famo_identity','famo_identity_server']){
   const r=await fetch(f.restURL+'/profiles?select=id&limit=0',{headers:{Authorization:'Bearer '+token,'Accept-Profile':schema}});
   assert.ok([403,406].includes(r.status),schema+':'+r.status);await r.body?.cancel();
  }
  await assert.rejects(()=>q("update famo_media_auth.workers set purpose='cleanup' where id=$1",[workers.identity.id]),/immutable/);
 });
 await check('privacy defaults closed and writes bind to verified owner with no client fields',async()=>{
  assert.equal((await request(api+'/privacy')).data.settings.audience,'nobody');assert.equal((await request(api+'/privacy',{session:null})).status,401);
  assert.equal((await privacy({audience:'everyone',display:'full',user_id:f.users.editor.id})).status,400);
  assert.equal((await privacy({audience:'everyone',display:'full'})).data.viewer_id,f.users.ordinary.id);
  assert.equal((await request(api+'/privacy',{session:editor})).data.settings.audience,'nobody');
  assert.equal((await request(api+'/privacy',{origin:'https://evil.invalid'})).status,403);
 });
 await q('update profiles set avatar_url=null where id=$1',[f.users.ordinary.id]);
 await check('private normalized upload completes profile atomically and retry retains exact receipt',async()=>{
  assert.equal((await avatar()).data.profile_complete,false);const key=randomUUID(),r=await avatar({method:'POST',key,png});assert.equal(r.status,200,JSON.stringify(r.data));receipt=r.data;
  assert.equal((await avatar()).data.profile_complete,true);assert.deepEqual((await avatar({method:'POST',key,png})).data,receipt);
  const mismatch=await avatar({method:'POST',key,png:png2});assert.equal(mismatch.status,409);
  const image=await request(api+'/avatar/image/'+receipt.asset_id+'.png');assert.equal(image.status,200);const meta=await sharp(image.bytes).metadata();assert.ok(meta.width>0&&meta.width<=256);assert.ok(meta.height>0&&meta.height<=256);assert.equal(meta.format,'png');assert.equal(meta.exif,undefined);assert.equal(image.headers.get('cache-control'),'private, no-store');
  assert.equal((await request(api+'/avatar/image/'+receipt.asset_id+'.png',{session:editor})).status,404);
 });
 await check('lost Storage response leaves no accepted replacement; same key safely resumes',async()=>{
  const old=receipt,key=randomUUID();failPut=true;assert.equal((await avatar({method:'POST',key,png:png2,expected:old.revision})).status,503);
  assert.equal((await avatar()).data.asset_id,old.asset_id);const r=await avatar({method:'POST',key,png:png2,expected:old.revision});assert.equal(r.status,200);receipt=r.data;
  assert.deepEqual((await avatar({method:'POST',key,png:png2,expected:old.revision})).data,receipt);assert.equal((await request(api+'/avatar/image/'+old.asset_id+'.png')).status,404);
 });
 await check('real Gift RPC supplies both leaderboard identities without manufactured points',async()=>{
  // Owned synthetic lifecycle fixture only; no production lifecycle action.
  cycle=randomUUID();const c=await f.db.pool.connect();try{await c.query('begin');await c.query("insert into famo_competitions.cycles(id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot,banner) values($1,$2,'2031-01-05','Identity fixture','UTC',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',1,'{\"name_en\":\"Rose\"}','{}')",[cycle,f.seriesId]);await c.query('alter table famo_competitions.cycles disable trigger competition_cycle_guard');await c.query("update famo_competitions.cycles set state='active' where id=$1",[cycle]);await c.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard');await c.query('insert into famo_competitions.acceptance_windows(competition_id) values($1)',[cycle]);await c.query('commit');}finally{await c.query('rollback');c.release();}
  await q("update profiles set staff_role=null,isadmin=false,avatar_url='https://synthetic.invalid/legacy.png' where id=$1",[f.users.expiry.id]);
  await q("update profiles set settings=coalesce(settings,'{}')||'{\"profileVisibility\":\"public\",\"blurPhotosForNonMatches\":false}'::jsonb where id=any($1::uuid[])",[[f.users.ordinary.id,f.users.expiry.id]]);
  await q('update wallets set coins=10000 where user_id=$1',[f.users.ordinary.id]);
  const r=await fetch(f.restURL+'/rpc/send_gift_request',{method:'POST',headers:{Authorization:'Bearer '+ordinary.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_request_id:randomUUID(),p_operation:'profile',p_payload:{p_gift_id:1,p_receiver_id:f.users.expiry.id}})});assert.equal(r.status,200,await r.text());
  assert.equal((await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[cycle])).rows[0].n,1);
 });
 const identities=(mode='sender',session=viewer)=>request(api+'/competitions/'+cycle+'/leaderboards/'+mode+'/identities',{session});
 const target=f.users.ordinary.id,visible=r=>r.data?.identities?.find(x=>x.user_id===target);
 await check('names and protected photo are board-scoped; receiver requires its own consent',async()=>{
  const r=await identities();assert.equal(r.status,200,JSON.stringify(r.data));assert.ok(visible(r),JSON.stringify(r.data));assert.equal(visible(r).display_name,'Local Auth ordinary');media=visible(r).avatar_url;assert.ok(media);assert.equal((await request(media,{session:viewer})).status,200);
  assert.equal((await identities('receiver')).data.identities.length,0);const receiver=await auth('expiry');await privacy({audience:'everyone',display:'full'},receiver);assert.equal((await identities('receiver')).data.identities[0].user_id,f.users.expiry.id);
  assert.equal((await request(media.replace('/sender/','/receiver/'),{session:viewer})).status,404);assert.equal((await request(media+'?token=bad',{session:viewer})).status,400);
 });
 await check('nobody hidden bilateral blocks and deleted target revoke names and bytes even for Staff',async()=>{
  for(const policy of [{audience:'nobody',display:'full'},{audience:'everyone',display:'hidden'}]){await privacy(policy);assert.equal(visible(await identities()),undefined);assert.equal(visible(await identities('sender',owner)),undefined);assert.equal((await request(media,{session:viewer})).status,404);}
  await privacy({audience:'everyone',display:'full'});
  for(const pair of [[target,f.users.viewer.id],[f.users.viewer.id,target]]){await q('insert into blocks(blocker,blocked) values($1,$2)',pair);assert.equal(visible(await identities()),undefined);assert.equal((await request(media,{session:viewer})).status,404);await q('delete from blocks where blocker=$1 and blocked=$2',pair);}
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[target]);assert.equal(visible(await identities()),undefined);assert.equal((await request(media,{session:viewer})).status,404);await q('update auth.users set deleted_at=null where id=$1',[target]);
 });
 await check('privacy revocation during final Auth verification and image read cannot leak stale response',async()=>{
  afterVerify=async()=>{afterVerify=async()=>{await privacy({audience:'nobody',display:'full'});};};assert.equal(visible(await identities()),undefined);await privacy({audience:'everyone',display:'full'});
  afterRead=()=>q('insert into blocks(blocker,blocked) values($1,$2)',[target,f.users.viewer.id]);assert.equal((await request(media,{session:viewer})).status,404);await q('delete from blocks where blocker=$1 and blocked=$2',[target,f.users.viewer.id]);
 });
 await check('friends require reciprocal follows and mutual requires a third eligible mutual friend',async()=>{
  const v=f.users.viewer.id,third=f.users.editor.id;
  const follow=(a,b)=>q('insert into user_follows(follower_id,following_id) values($1,$2) on conflict do nothing',[a,b]);
  await privacy({audience:'friends',display:'full'});await follow(target,v);assert.equal(visible(await identities()),undefined);await follow(v,target);assert.ok(visible(await identities()));
  await privacy({audience:'mutual',display:'full'});assert.equal(visible(await identities()),undefined);
  for(const pair of [[target,third],[third,target],[v,third],[third,v]])await follow(...pair);assert.ok(visible(await identities()));
  await q('insert into blocks(blocker,blocked) values($1,$2)',[v,third]);assert.equal(visible(await identities()),undefined);await q('delete from blocks where blocker=$1 and blocked=$2',[v,third]);await privacy({audience:'everyone',display:'full'});
 });
 await check('logout and refresh use actual provider and current database session fences',async()=>{
  const old=ordinary;assert.equal((await f.auth('/logout',{method:'POST',token:old.access_token})).status,204);assert.equal((await request(api+'/privacy',{session:old})).status,401);ordinary=await auth('ordinary');
  const refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:ordinary.refresh_token}});assert.equal(refreshed.status,200);ordinary=refreshed.data;assert.equal((await avatar()).data.asset_id,receipt.asset_id);
  assert.equal((await request(api+'/privacy',{session:editor})).data.viewer_id,f.users.editor.id);
 });
 await check('withdrawal and unsafe LOGIN or execute drift invalidate already issued native worker tokens',async()=>{
  const id=workers.identity.id;
  for(const [revoke,restore]of [
   ["update famo_media_auth.workers set enabled=false where id='"+id+"'","update famo_media_auth.workers set enabled=true where id='"+id+"'"],
   ["alter role famo_media_worker login","alter role famo_media_worker nologin"],
   ["revoke execute on function famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) from famo_media_worker","grant execute on function famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_media_worker"]]){
   await q(revoke);try{assert.notEqual((await request(api+'/privacy')).status,200);}finally{await q(restore);}assert.equal((await request(api+'/privacy')).status,200);
  }
 });

 await check('commit-time worker withdrawal rolls back a write already accepted by the RPC body',async()=>{
  const before=(await request(api+'/privacy')).data.settings,lock=await f.db.pool.connect();let pending,reply,lastActivity;
  try{
   await lock.query('begin');await lock.query('select 1 from famo_media_auth.workers where id=$1 for update',[workers.identity.id]);
   pending=privacy({audience:'nobody',display:'hidden'}).then(r=>{reply=r;return r;});
   let blocked=false;
   for(let n=0;n<400;n++){
    blocked=(await q("select exists(select 1 from pg_stat_activity where usename='authenticator' and wait_event_type='Lock') ok")).rows[0].ok;
    if(blocked||reply)break;await delay(25);
   }
   lastActivity=(await q("select usename,wait_event_type,wait_event,state from pg_stat_activity where usename='authenticator'")).rows;
   assert.ok(blocked,JSON.stringify({message:'RPC must reach deferred authority fence',status:reply?.status,activity:lastActivity}));
   await lock.query('update famo_media_auth.workers set enabled=false where id=$1',[workers.identity.id]);await lock.query('commit');
   assert.notEqual((await pending).status,200);
  }finally{await lock.query('rollback');lock.release();await q('update famo_media_auth.workers set enabled=true where id=$1',[workers.identity.id]);await pending?.catch(()=>{});}
  assert.deepEqual((await request(api+'/privacy')).data.settings,before);
 });
 await check('Data API configuration exposing net stops the identity client before any RPC',async()=>{
  const token=await workers.identity.credential.getToken();
  async function netStatus(){const r=await fetch(f.restURL+'/http_request_queue?select=id&limit=0',{headers:{Authorization:'Bearer '+token,'Accept-Profile':'net'}});await r.body?.cancel();return r.status;}
  try{
   await q("alter role authenticator set pgrst.db_schemas='public,famo_identity_api,net';notify pgrst,'reload config'");
   let status;for(let n=0;n<80;n++){status=await netStatus();if([200,404].includes(status))break;await delay(50);}assert.ok([200,404].includes(status),'net must be admitted by the exposed schema list');
   await assert.rejects(()=>call('Bearer '+ordinary.access_token,'visibility',{}),e=>e.status===503);
  }finally{
   await q("alter role authenticator reset pgrst.db_schemas;notify pgrst,'reload config'");
   let status;for(let n=0;n<80;n++){status=await netStatus();if(status===406)break;await delay(50);}assert.equal(status,406);
  }
  assert.equal((await request(api+'/privacy')).status,200);
 });
 await check('identity-purpose native Auth account cannot read upload or delete private Storage bytes',async()=>{
  const id=randomUUID(),creds={email:'purpose-'+randomUUID()+'@competition.test',password:randomBytes(48).toString('base64url')};
  await storage.db.pool.query("insert into famo_media_auth.workers(id,purpose,valid_until) values($1,'identity',clock_timestamp()+interval '1 day')",[id]);
  assert.equal((await storage.auth('/admin/users',{admin:true,data:{id,...creds,role:'famo_media_worker',email_confirm:true}})).status,200);
  await storage.db.pool.query('update famo_media_auth.workers set enabled=true where id=$1',[id]);
  const credential=createNativeMediaCredential({workerId:id,...creds,publishableKey:'sb_publishable_synthetic'},(url,options)=>fetch(storage.authURL+url.slice(mediaIssuer.length),options));resources.push(credential);
  const wrongStore=createHostedPrivateObjectStore({nativeWorkerId:id,publishableKey:'sb_publishable_synthetic',getToken:credential.getToken},(url,options)=>fetch(storage.storage.url+url.slice(mediaIssuer.replace('/auth/v1','/storage/v1').length),options));
  const key=(await q('select object_key from famo_identity.avatars where asset_id=$1',[receipt.asset_id])).rows[0].object_key;
  await assert.rejects(()=>wrongStore.read(key));await assert.rejects(()=>wrongStore.remove(key));
  const {createHash}=await import('node:crypto');
  await assert.rejects(()=>wrongStore.put(randomUUID()+'/'+randomUUID()+'.png',png,createHash('sha256').update(png).digest('hex')));
  assert.ok((await privateStore.read(key)).length>0);
 });

 await check('delete retry does not touch other accounts or recreate an old image; cleanup is durable',async()=>{
  const key=randomUUID(),r=await avatar({method:'DELETE',key,expected:receipt.revision});assert.equal(r.status,200);assert.deepEqual((await avatar({method:'DELETE',key,expected:receipt.revision})).data,r.data);assert.equal((await avatar()).data.profile_complete,false);assert.equal((await request(media,{session:viewer})).status,404);
  let lostAck=true;
  const cleanup=createRESTCleanup({rpc:workers.cleanup.rpc,store:{remove:async k=>{await privateStore.remove(k);if(lostAck){lostAck=false;throw Error('synthetic lost delete acknowledgement');}}}});
  const first=await cleanup();assert.ok(first.claimed>=1);assert.equal(first.failed,1);
  // Advance only the synthetic cleanup lease, never the service's retry rules.
  await q("update famo_identity.media_commands set cleanup_after=clock_timestamp()-interval '1 second' where state='deleting'");
  const retried=await cleanup();assert.equal(retried.removed,1);assert.equal(retried.failed,0);assert.equal((await cleanup()).claimed,0);
  await q('update famo_media_auth.workers set enabled=false where id=$1',[workers.cleanup.id]);try{await assert.rejects(()=>cleanup());}finally{await q('update famo_media_auth.workers set enabled=true where id=$1',[workers.cleanup.id]);}
  assert.equal((await q('select count(*)::int n from famo_identity_server.commit_checks')).rows[0].n,0);
 });
 await check('focused catalog audit keeps every new table behind RLS and private definer entrypoints',async()=>{
  const unsafe=(await q("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('famo_identity','famo_identity_server','famo_identity_api') and c.relkind='r' and not c.relrowsecurity")).rows;assert.deepEqual(unsafe,[]);
  const unsafeFunctions=(await q("select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('famo_identity','famo_identity_server','famo_identity_api') and (p.proconfig is null or not ('search_path=\"\"'=any(p.proconfig)) or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE'))")).rows;assert.deepEqual(unsafeFunctions,[]);
  const result=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','security','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/local-security-advisors.json',result.stdout);advisors={completed:true};
 });

 // New accepted profile contract is tested AFTER the unchanged historical 18 checks.
 const firstKey=target+'/'+randomUUID()+'.png',secondKey=target+'/'+randomUUID()+'.png',receiverKey=f.users.expiry.id+'/'+randomUUID()+'.png';
 for(const [key,bytes] of [[firstKey,png],[secondKey,png2],[receiverKey,png2]])await storage.seedPublicProfilePhoto(key,bytes);
 await q("insert into storage.buckets(id,name,public) values('profile-photos','profile-photos',true)");
 const profileURL=key=>'https://'+ref+'.supabase.co/storage/v1/object/public/profile-photos/'+key;
 const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');await c.query(fs.readFileSync('supabase/migrations/20261014200037_competition_shared_profile_identity.sql','utf8'));await c.query('commit');}finally{await c.query('rollback');c.release();}
 await q("update profiles set avatar_url=$2,settings='{}' where id=$1",[target,profileURL(firstKey)]);
 await q("update profiles set avatar_url=$2,settings='{}' where id=$1",[f.users.expiry.id,profileURL(receiverKey)]);
 await q('delete from famo_identity.visibility where user_id=any($1::uuid[])',[[target,f.users.expiry.id]]);
 let receiverSession=await auth('expiry'),sharedMedia;
 if(process.env.COMPETITION_TEST_PROJECTION==='1'){
  await check('local projection benchmark preserves exact authorized result and function authority',async()=>{
   const old=(await q("select pg_get_functiondef(oid) definition,proacl::text acl,proowner::regrole::text owner from pg_proc where oid='famo_identity.read_identities(uuid,uuid,text)'::regprocedure")).rows[0];
   const claims=JSON.parse(Buffer.from(ordinary.access_token.split('.')[1],'base64url'));
   const args={p_actor:claims.sub,p_session:claims.session_id,p_exp:new Date(claims.exp*1000).toISOString(),p_series:f.seriesId,p_op:'identities',p_input:{cycle,mode:'sender'}};
   const samples=[],outputs=[];
   for(const version of ['baseline','candidate']){
    if(version==='candidate'){const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');await c.query(fs.readFileSync('server/security/rest-candidate/identity-projection-candidate.sql','utf8'));await c.query('commit');}finally{await c.query('rollback');c.release();}}
    const times=[];for(let i=0;i<8;i++){const start=performance.now(),value=await workers.identity.rpc('request',args);times.push(Math.round(performance.now()-start));outputs.push(value);}
    samples.push({version,ms:times});
   }
   for(const value of outputs)assert.deepEqual(value,outputs[0]);
   const after=(await q("select proacl::text acl,proowner::regrole::text owner from pg_proc where oid='famo_identity.read_identities(uuid,uuid,text)'::regprocedure")).rows[0];assert.deepEqual(after,{acl:old.acl,owner:old.owner});
   fs.mkdirSync('docs/competitions/evidence/identity-timing-2026-10-15',{recursive:true});fs.writeFileSync('docs/competitions/evidence/identity-timing-2026-10-15/local-projection-benchmark.json',JSON.stringify({localOnly:true,synthetic:true,samples,exactProjectionPreserved:true,aclPreserved:true},null,2));
  });
 }

 await check('current profile identities are shared without competition preferences and ranking facts match across ordinary viewers',async()=>{
  for(const mode of ['sender','receiver']){const a=await identities(mode,ordinary),b=await identities(mode,receiverSession);assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(a.data.identities,b.data.identities);assert.ok(a.data.identities.length>0);assert.ok(a.data.identities[0].display_name);assert.ok(a.data.identities[0].avatar_url.startsWith('/competition-identity-media/'));assert.ok(!JSON.stringify(a.data).includes('/object/public/'));}
  sharedMedia=visible(await identities()).avatar_url;
 });
 await check('actual public Storage profile photo is delivered as bounded normalized protected WebP with no upload or copied object',async()=>{
  const before=(await storage.db.pool.query("select count(*) n from storage.objects where bucket_id='profile-photos'")).rows[0].n;
  const r=await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'});assert.equal(r.status,200);const m=await sharp(r.bytes).metadata();assert.equal(m.format,'webp');assert.ok(m.width<=128&&m.height<=256);assert.equal(m.exif,undefined);assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.equal((await storage.db.pool.query("select count(*) n from storage.objects where bucket_id='profile-photos'")).rows[0].n,before);
 });
 await check('persisted profile privacy and photo controls remain authoritative; owner keeps access',async()=>{
  await q("update profiles set settings='{\"profileVisibility\":\"private\"}' where id=$1",[target]);assert.equal(visible(await identities('sender',receiverSession)),undefined);assert.ok(visible(await identities('sender',ordinary)));assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);
  await q("update profiles set settings='{\"blurPhotosForNonMatches\":true}' where id=$1",[target]);assert.ok(visible(await identities('sender',receiverSession)));assert.equal(visible(await identities('sender',receiverSession)).avatar_url,null);assert.ok(visible(await identities('sender',ordinary)).avatar_url);
  await q("update profiles set settings='{\"photoVisibility\":\"private\"}' where id=$1",[target]);assert.equal(visible(await identities('sender',receiverSession)).avatar_url,null);await q("update profiles set settings='{}' where id=$1",[target]);
 });
 await check('bilateral blocks and deleted account revoke the standard profile name and protected bytes',async()=>{
  for(const pair of [[target,f.users.expiry.id],[f.users.expiry.id,target]]){await q('insert into blocks(blocker,blocked) values($1,$2)',pair);assert.equal(visible(await identities('sender',receiverSession)),undefined);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);await q('delete from blocks where blocker=$1 and blocked=$2',pair);}
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[target]);assert.equal(visible(await identities('sender',receiverSession)),undefined);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);await q('update auth.users set deleted_at=null where id=$1',[target]);
 });
 await check('profile replacement or block during download prevents stale bytes from being delivered',async()=>{
  afterRead=()=>q('update profiles set avatar_url=$2 where id=$1',[target,profileURL(secondKey)]);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);
  sharedMedia=visible(await identities()).avatar_url;assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,200);
  afterRead=()=>q('insert into blocks(blocker,blocked) values($1,$2)',[target,f.users.expiry.id]);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);await q('delete from blocks where blocker=$1 and blocked=$2',[target,f.users.expiry.id]);
 });
 await check('current profile privacy withdrawal during download discards normalized bytes',async()=>{
  afterRead=()=>q("update profiles set settings='{\"photoVisibility\":\"private\"}' where id=$1",[target]);
  const denied=await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'});assert.equal(denied.status,404);assert.ok(!denied.headers.get('content-type').includes('image/'));
  await q("update profiles set settings='{}' where id=$1",[target]);
 });
 await check('identity worker withdrawal during download prevents disclosure',async()=>{
  afterRead=()=>q('update famo_media_auth.workers set enabled=false where id=$1',[workers.identity.id]);
  try{const denied=await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'});assert.equal(denied.status,403);assert.ok(!denied.headers.get('content-type').includes('image/'));}
  finally{await q('update famo_media_auth.workers set enabled=true where id=$1',[workers.identity.id]);}
 });
 await check('actual logout during download discards bytes and a fresh login can read again',async()=>{
  afterRead=async()=>{assert.equal((await f.auth('/logout',{method:'POST',token:receiverSession.access_token})).status,204);};
  const denied=await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'});assert.equal(denied.status,401);assert.ok(!denied.headers.get('content-type').includes('image/'));
  receiverSession=await auth('expiry');assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,200);
 });
 const streamed=()=>request(api+'/competitions/'+cycle+'/leaderboards/sender/identities',{session:receiverSession,accept:process.env.COMPETITION_TEST_PROGRESSIVE==='1'?'application/vnd.famo.identity-progressive+json':'application/vnd.famo.identity-preview+json'});
 await check('negotiated podium stream uses actual ranking SQL Auth REST and Storage',async()=>{
  const r=await streamed();assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/x-ndjson');assert(r.frames.some(x=>x.data));assert(r.frames.length<=3);
  for(const frame of r.frames.filter(x=>x.data))assert.equal((await sharp(Buffer.from(frame.data,'base64')).metadata()).format,'webp');
 });
 await check('block during streamed download cannot release prepared image bytes',async()=>{
  afterRead=()=>q('insert into blocks(blocker,blocked) values($1,$2)',[target,f.users.expiry.id]);
  const r=await streamed();assert(!r.frames?.some(x=>x.data));await q('delete from blocks where blocker=$1 and blocked=$2',[target,f.users.expiry.id]);
 });
 await check('logout during streamed download discards prepared bytes and next login works',async()=>{
  afterRead=async()=>{assert.equal((await f.auth('/logout',{method:'POST',token:receiverSession.access_token})).status,204);};
  const r=await streamed();assert(!r.frames?.some(x=>x.data));receiverSession=await auth('expiry');assert((await streamed()).frames.some(x=>x.data));
 });
 await check('foreign source and nonpublic bucket cannot produce a media reference',async()=>{
  await q('update profiles set avatar_url=$2 where id=$1',[target,'https://outside.invalid/photo.png']);assert.equal(visible(await identities()).avatar_url,null);
  await q('update profiles set avatar_url=$2 where id=$1',[target,profileURL(secondKey)]);await q("update storage.buckets set public=false where id='profile-photos'");assert.equal(visible(await identities()).avatar_url,null);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,404);await q("update storage.buckets set public=true where id='profile-photos'");
 });
 await check('new profile contract retains worker withdrawal session revocation and private helper ACLs',async()=>{
  const id=workers.identity.id;await q('update famo_media_auth.workers set enabled=false where id=$1',[id]);try{assert.notEqual((await identities()).status,200);}finally{await q('update famo_media_auth.workers set enabled=true where id=$1',[id]);}
  assert.equal((await f.auth('/logout',{method:'POST',token:receiverSession.access_token})).status,204);assert.equal((await request(sharedMedia,{session:receiverSession,accept:'image/webp, image/png'})).status,401);
  assert.equal((await q("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_identity' and p.proname in('profile_avatar_source','profile_photo_visible') and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('famo_media_worker',p.oid,'EXECUTE'))")).rows[0].n,0);
 });

}catch(e){failed=e;console.error(e.stack);}
finally{
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}for(const credential of resources)credential.close();if(storage)await storage.stop();if(f)await f.stop();
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,productionMutation:false,syntheticAccounts:true,auth:f?.evidence?.authVersion,storage:storage?.evidence,advisors,passed:checks.length,failed:failed?1:0,error:failed?.message,checks},null,2)+'\n');
}
if(failed)process.exitCode=1;

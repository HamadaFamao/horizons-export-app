// Actual isolated GoTrue, PostgreSQL and Storage; synthetic accounts/media only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {privateStorageFixture} from './hosted-storage-fixture.mjs';
import {provisionLocalGateway} from './gateway-login.fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {identityCandidateSQL,installIsolatedIdentityCandidate} from '../../server/security/hosted-candidate/identity-package.mjs';
import {createVerifiedMemberCaller} from '../../server/security/release-candidate/verified-member-client.mjs';
import {createVerifiedMediaCleanup} from '../../server/security/hosted-candidate/media-cleanup.mjs';
import {verifyMemberBoundary} from '../../server/security/release-candidate/member-boundary.mjs';
import {createProviderSessionVerifier} from '../../server/competitions/hosted-candidate/provider-session.mjs';
import {createIdentityTransport} from '../../server/security/hosted-candidate/identity-transport.mjs';
import {hostedIdentityPoolOptions,hostedIdentityRequestAllowed} from '../../server/security/hosted-candidate/identity-service.mjs';
import {createHostedPrivateObjectStore} from '../../server/security/hosted-candidate/private-object-store.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const out='docs/competitions/evidence/hosted-identity-2026-10-14',ref='abcdefghijklmnopqrst';
const checks=[];let f,storage,pool,cleanupPool,server,failed,afterVerify,afterRead,advisors,failPut=false;
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
const snapshotSQL="select n.nspname,p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,pg_get_userbyid(p.proowner) owner,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private','famo_competitions') and p.prokind='f' order by 1,2";
try{
 f=await fullAuthFixture({a11FullComposition:true,authAlgorithm:'HS256',jwtExpirySeconds:3600,issuerOverride:'https://'+ref+'.supabase.co/auth/v1',installCompetition:async db=>{
  await installCompletePackage(db);
  const before=(await db.pool.query(snapshotSQL)).rows;
  await check('isolated migration rejects predecessor drift atomically',async()=>{
   const c=await db.pool.connect();try{await c.query('begin;set local role postgres');await c.query('revoke execute on function famo_private.quality_complete(uuid) from anon');await assert.rejects(()=>c.query(identityCandidateSQL()),/identity_quality_predecessor_drift/);}finally{await c.query('rollback');c.release();}
   assert.equal((await db.pool.query("select to_regnamespace('famo_identity') value")).rows[0].value,null);
  });
  await installIsolatedIdentityCandidate(db);
  await check('only approved existing quality function changes; Gift Staff VIP and competition authority unchanged',async()=>{
   const after=(await db.pool.query(snapshotSQL)).rows,oldQuality=before.find(x=>x.signature==='famo_private.quality_complete(uuid)'),newQuality=after.find(x=>x.signature==='famo_private.quality_complete(uuid)');
   assert.equal(newQuality.owner,oldQuality.owner);assert.equal(newQuality.acl,oldQuality.acl);assert.notEqual(newQuality.definition,oldQuality.definition);
   assert.deepEqual(after.filter(x=>x!==newQuality),before.filter(x=>x!==oldQuality));
   assert.equal((await db.pool.query("select count(*)::int n from pg_roles where rolname in ('famo_identity_login','famo_media_cleanup_login') and rolcanlogin")).rows[0].n,0);
   await assert.rejects(()=>installIsolatedIdentityCandidate(db),/identity_namespace_conflict/);
  });
 }});
 const q=(s,p)=>f.db.pool.query(s,p),auth=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);return r.data;};
 // Synthetic existing images make the Staff viewers quality-eligible; owner private-photo flow starts empty below.
 await q("update profiles set avatar_url='https://synthetic.invalid/legacy.png' where id=any($1::uuid[])",[[f.users.editor.id,f.users.viewer.id,f.users.owner.id]]);
 pool=await provisionLocalGateway(f.db,{role:'famo_identity_login'});cleanupPool=await provisionLocalGateway(f.db,{role:'famo_media_cleanup_login'});
 storage=await privateStorageFixture({workerIssuer:'https://wymywyrdahtahkfxxkkt.supabase.co/auth/v1',workerTokenLifetime:'30m'});
 const privateStore=createHostedPrivateObjectStore({publishableKey:'sb_publishable_synthetic',getToken:async()=>storage.workerEnvironment.COMPETITION_MEDIA_STORAGE_TOKEN},async(url,options)=>{
  const prefix='https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1';assert.ok(url.startsWith(prefix+'/object/'));assert.equal(options.redirect,'error');return fetch(storage.url+url.slice(prefix.length),options);
 });
 const verifier=createProviderSessionVerifier({projectRef:ref,publishableKey:'sb_publishable_synthetic'},async(url,options)=>{assert.equal(url,'https://'+ref+'.supabase.co/auth/v1/user');return fetch(f.authURL+'/user',options);});
 const call=createVerifiedMemberCaller({pool,login:'famo_identity_login',seriesId:f.seriesId,verify:async bearer=>{const p=await verifier(bearer);if(afterVerify){const fn=afterVerify;afterVerify=null;await fn();}return p;},validateConnection:async(c,who)=>assert.ok(['127.0.0.1','127.0.0.1/32'].includes(who.host))});
 const store={read:async k=>{const png=await privateStore.read(k);if(afterRead){const fn=afterRead;afterRead=null;await fn();}return png;},put:async(...a)=>{await privateStore.put(...a);if(failPut){failPut=false;throw Error('simulated lost upload response');}}};
 let base;server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const handler=createIdentityTransport({call,store,origin:base,validateRequest:req=>req.headers.host===new URL(base).host&&req.headers.origin===base});
 let ordinary=await auth('ordinary'),editor=await auth('editor'),viewer=await auth('viewer'),owner=await auth('owner');
 const request=async(path,{session=ordinary,method='GET',data,png,key,expected=null,origin=base}={})=>{
  const r=await fetch(base+path,{method,headers:{Origin:origin,...(session?{Authorization:'Bearer '+session.access_token}:{}),...(data?{'Content-Type':'application/json'}:{}),...(png?{'Content-Type':'image/png'}:{}),...(key?{'Idempotency-Key':key,'If-Match':JSON.stringify(expected??'none')}:{})},body:data?JSON.stringify(data):png});
  const bytes=Buffer.from(await r.arrayBuffer());return {status:r.status,headers:r.headers,bytes,data:r.headers.get('content-type')?.includes('json')?JSON.parse(bytes):null};
 };
 const api='/api/competitions/identity',privacy=(data,session=ordinary)=>request(api+'/privacy',{method:'POST',session,data}),avatar=(options={})=>request(api+'/avatar',options);
 const png=await sharp({create:{width:320,height:240,channels:4,background:'#ac2467'}}).png().toBuffer(),png2=await sharp({create:{width:200,height:400,channels:4,background:'#215789'}}).png().toBuffer();
 let receipt,media,cycle;
 await check('pinned TLS destination and exact hosted origin reject aliases and forged origins',async()=>{
  const o=hostedIdentityPoolOptions('a'.repeat(48));assert.equal(o.ssl.rejectUnauthorized,true);assert.equal(o.user,'famo_identity_login.wymywyrdahtahkfxxkkt');assert.equal(o.max,4);
  assert.equal(hostedIdentityRequestAllowed({method:'POST',headers:{host:'getfamo.com',origin:'https://getfamo.com'}}),true);
  for(const headers of [{host:'preview.invalid',origin:'https://getfamo.com'},{host:'getfamo.com',origin:'https://evil.invalid'},{host:'getfamo.com','x-original-url':'/admin',origin:'https://getfamo.com'}])assert.equal(hostedIdentityRequestAllowed({method:'POST',headers}),false);
 });
 await check('restricted SCRAM identities cannot read tables assume other roles or execute grants',async()=>{
  for(const [p,role]of [[pool,'famo_identity_login'],[cleanupPool,'famo_media_cleanup_login']]){
   await verifyMemberBoundary(p,role);for(const sql of ['select * from public.profiles','select * from auth.sessions','select * from famo_identity.avatars','set role service_role','set role authenticated'])await assert.rejects(()=>p.query(sql),e=>e.code==='42501');
  }
  for(const op of ['profile','save_name','list','publish','grant'])await assert.rejects(()=>call('Bearer '+ordinary.access_token,op,{}),e=>e.code==='42501');
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,'famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)','EXECUTE') ok",[role])).rows[0].ok,false);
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
 await check('NOLOGIN and execute revocation invalidate existing pooled authority',async()=>{
  for(const [revoke,restore]of [["alter role famo_identity_login nologin","alter role famo_identity_login login"],["revoke execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) from famo_identity_login","grant execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_identity_login"]]){
   await q(revoke);try{assert.notEqual((await request(api+'/privacy')).status,200);}finally{await q(restore);}assert.equal((await request(api+'/privacy')).status,200);
  }
 });
 await check('delete retry does not touch other accounts or recreate an old image; cleanup is durable',async()=>{
  const key=randomUUID(),r=await avatar({method:'DELETE',key,expected:receipt.revision});assert.equal(r.status,200);assert.deepEqual((await avatar({method:'DELETE',key,expected:receipt.revision})).data,r.data);assert.equal((await avatar()).data.profile_complete,false);assert.equal((await request(media,{session:viewer})).status,404);
  let lostAck=true;
  const cleanup=createVerifiedMediaCleanup({pool:cleanupPool,store:{remove:async k=>{await privateStore.remove(k);if(lostAck){lostAck=false;throw Error('synthetic lost delete acknowledgement');}}},validateConnection:async(c,who)=>assert.ok(['127.0.0.1','127.0.0.1/32'].includes(who.host))});
  const first=await cleanup();assert.ok(first.claimed>=1);assert.equal(first.failed,1);
  // Advance only the synthetic cleanup lease, never the service's retry rules.
  await q("update famo_identity.media_commands set cleanup_after=clock_timestamp()-interval '1 second' where state='deleting'");
  const retried=await cleanup();assert.equal(retried.removed,1);assert.equal(retried.failed,0);assert.equal((await cleanup()).claimed,0);
  await q('alter role famo_media_cleanup_login nologin');try{await assert.rejects(()=>cleanup());}finally{await q('alter role famo_media_cleanup_login login');}
  assert.equal((await q('select count(*)::int n from famo_member_api.commit_checks')).rows[0].n,0);
 });
 await check('focused catalog audit keeps every new table behind RLS and private definer entrypoints',async()=>{
  const unsafe=(await q("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('famo_identity','famo_member_api') and c.relkind='r' and not c.relrowsecurity")).rows;assert.deepEqual(unsafe,[]);
  const unsafeFunctions=(await q("select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('famo_identity','famo_member_api') and (p.proconfig is null or not ('search_path=\"\"'=any(p.proconfig)) or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE'))")).rows;assert.deepEqual(unsafeFunctions,[]);
  const result=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','security','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/local-security-advisors.json',result.stdout);advisors={completed:true};
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await Promise.allSettled([pool?.end(),cleanupPool?.end()]);if(storage)await storage.stop();if(f)await f.stop();
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,productionMutation:false,syntheticAccounts:true,auth:f?.evidence?.authVersion,storage:storage?.evidence,advisors,passed:checks.length,failed:failed?1:0,error:failed?.message,checks},null,2)+'\n');
}
if(failed)process.exitCode=1;

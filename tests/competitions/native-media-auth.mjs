import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {nativeMediaAuthFixture} from './native-media-auth-fixture.mjs';
import {createNativeMediaCredential,mediaIssuer,nativeMediaClaims} from '../../server/security/hosted-candidate/native-media-credential.mjs';
import {createHostedPrivateObjectStore} from '../../server/security/hosted-candidate/private-object-store.mjs';
import {sha256,PRIVATE_AVATAR_BUCKET} from '../../server/security/local-candidate/private-object-store.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const sql=fs.readFileSync('server/security/hosted-candidate/20261014013541_competition_native_media_auth_candidate.sql','utf8');
const checks=[],check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
let f,failed,credential,evidence;const resources=[];
try{
 f=await nativeMediaAuthFixture();evidence=f.evidence;const q=(s,p)=>f.db.pool.query(s,p);
 await check('candidate fails on authority drift and rolls back atomically',async()=>{
  const c=await f.db.pool.connect();try{await c.query('begin');await c.query('grant usage on schema public to famo_media_worker');await assert.rejects(()=>c.query(sql),/media_auth_unexpected_schema_authority/);}finally{await c.query('rollback');c.release();}
  assert.equal((await q("select to_regnamespace('famo_media_auth') v")).rows[0].v,null);
  const install=await f.db.pool.connect();try{await install.query('begin');await install.query(sql);await install.query('commit');}finally{await install.query('rollback');install.release();}
 });
 const workerId=randomUUID(),email='worker-'+randomUUID()+'@competition.test',password=randomBytes(48).toString('base64url');
 await check('native Admin creation uses reserved UUID and role without profile wallet or signup rewards',async()=>{
  await q("insert into famo_media_auth.workers(id,valid_until) values($1,clock_timestamp()+interval '1 day')",[workerId]);
  const result=await f.auth('/admin/users',{admin:true,data:{id:workerId,email,password,email_confirm:true,role:'famo_media_worker'}});
  assert.equal(result.status,200,JSON.stringify(result.data));assert.equal(result.data.role,'famo_media_worker');
  for(const [table,column] of [['profiles','id'],['wallets','user_id'],['rewards','user_id'],['reward_history','user_id']])assert.equal((await q('select count(*)::int n from '+table+' where '+column+'=$1',[workerId])).rows[0].n,0);
 });
 let authCalls=0,loseNext=false;
 const authFetch=async(url,options)=>{assert.ok(url.startsWith(mediaIssuer+'/token?grant_type='));assert.equal(options.redirect,'error');authCalls++;const r=await fetch(f.authURL+url.slice(mediaIssuer.length),options);if(loseNext){loseNext=false;await r.body?.cancel();throw Error('synthetic response loss');}return r;};
 const config={workerId,email,password,publishableKey:'sb_publishable_synthetic'};
 credential=createNativeMediaCredential(config,authFetch);resources.push(credential);
 const storageFetch=async(url,options)=>{const prefix=mediaIssuer.replace('/auth/v1','/storage/v1');assert.ok(url.startsWith(prefix+'/object/'));return fetch(f.storage.url+url.slice(prefix.length),options);};
 const store=createHostedPrivateObjectStore({nativeWorkerId:workerId,publishableKey:config.publishableKey,getToken:()=>credential.getToken()},storageFetch);
 const png=await sharp({create:{width:32,height:32,channels:4,background:'#cb245b'}}).png().toBuffer(),key=randomUUID()+'/'+randomUUID()+'.png';
 let oldToken;
 await check('native login is single-flight and private Storage denies worker until explicitly enabled',async()=>{
  const tokens=await Promise.all(Array.from({length:12},()=>credential.getToken()));assert.equal(new Set(tokens).size,1);assert.equal(authCalls,1);
  oldToken=tokens[0];assert.equal(nativeMediaClaims(oldToken,workerId).role,'famo_media_worker');
  await assert.rejects(()=>store.put(key,png,sha256(png)));
  await q('update famo_media_auth.workers set enabled=true where id=$1',[workerId]);
  await store.put(key,png,sha256(png));await store.put(key,png,sha256(png));assert.deepEqual(await store.read(key),png);
 });
 await check('native refresh is single-flight retains session and never signs a runtime token',async()=>{
  const tokens=await Promise.all(Array.from({length:12},()=>credential.getToken({refresh:true})));assert.equal(authCalls,2);assert.equal(new Set(tokens).size,1);
  assert.equal(nativeMediaClaims(tokens[0],workerId).session_id,nativeMediaClaims(oldToken,workerId).session_id);
  await store.read(key);
 });
 let ordinary;
 await check('normal signup remains normal and spoofed user metadata cannot obtain media authority',async()=>{
  const r=await f.auth('/signup',{data:{email:'human-'+randomUUID()+'@competition.test',password:randomBytes(24).toString('hex'),data:{role:'famo_media_worker',worker_id:workerId}}});
  assert.equal(r.status,200,JSON.stringify(r.data));ordinary=r.data;assert.equal(ordinary.user.role,'authenticated');
  assert.equal((await q('select count(*)::int n from profiles where id=$1',[ordinary.user.id])).rows[0].n,1);
  assert.equal((await q('select coins from wallets where user_id=$1',[ordinary.user.id])).rows[0].coins,500);
  const r2=await f.storage.raw('/object/authenticated/'+PRIVATE_AVATAR_BUCKET+'/'+key,{headers:{Authorization:'Bearer '+ordinary.access_token}});assert.ok(!r2.ok);await r2.body?.cancel();
  await assert.rejects(()=>q("insert into famo_media_auth.workers(id,valid_until) values($1,clock_timestamp()+interval '1 day')",[ordinary.user.id]),/fresh_reservation_required/);
 });
 await check('worker enrollment cannot convert humans and role changes fail closed at Auth commit',async()=>{
  const unreserved=await f.auth('/admin/users',{admin:true,data:{email:'unreserved-'+randomUUID()+'@competition.test',password,role:'famo_media_worker',email_confirm:true}});assert.equal(unreserved.status,500);
  const changed=await f.auth('/admin/users/'+workerId,{admin:true,method:'PUT',data:{role:'authenticated'}});assert.equal(changed.status,500);
  assert.equal((await q('select role from auth.users where id=$1',[workerId])).rows[0].role,'famo_media_worker');
  await assert.rejects(()=>q('insert into profiles(id) values($1)',[workerId]),/cannot_have_profile/);
  await assert.rejects(()=>q('delete from famo_media_auth.workers where id=$1',[workerId]),/tombstone_required/);
 });
 await check('worker scope has no application schema direct tables enrollment or role escalation',async()=>{
  const c=await f.db.pool.connect();try{
   await c.query('begin;set local role famo_media_worker');
   await assert.rejects(()=>c.query('select * from public.profiles'),e=>e.code==='42501');await c.query('rollback');
   await c.query('begin;set local role famo_media_worker');await assert.rejects(()=>c.query('update famo_media_auth.workers set enabled=true'),e=>e.code==='42501');await c.query('rollback');
   await c.query('begin;set local role authenticated');await assert.rejects(()=>c.query('select famo_media_auth.session_allowed()'),e=>e.code==='42501');
  }finally{await c.query('rollback');c.release();}
  assert.equal((await q("select pg_has_role('authenticated','famo_media_worker','MEMBER') ok")).rows[0].ok,false);
 });
 await check('forged signature and missing native session cannot read Storage',async()=>{
  const token=await credential.getToken(),parts=token.split('.');parts[2]='a'.repeat(parts[2].length);
  const r=await f.storage.raw('/object/authenticated/'+PRIVATE_AVATAR_BUCKET+'/'+key,{headers:{Authorization:'Bearer '+parts.join('.')}});assert.ok(!r.ok);await r.body?.cancel();
  await assert.rejects(()=>createHostedPrivateObjectStore({nativeWorkerId:randomUUID(),publishableKey:config.publishableKey,getToken:()=>token},storageFetch).read(key));
 });
 await check('registry withdrawal expiry and session floor reject already issued JWTs',async()=>{
  await q('update famo_media_auth.workers set enabled=false where id=$1',[workerId]);await assert.rejects(()=>store.read(key));
  await assert.rejects(()=>store.put(randomUUID()+'/'+randomUUID()+'.png',png,sha256(png)));
  await assert.rejects(()=>store.remove(key));
  assert.equal((await q('select count(*)::int n from storage.objects where name=$1',[key])).rows[0].n,1);
  await q("update famo_media_auth.workers set enabled=true,valid_until=clock_timestamp()-interval '1 second' where id=$1",[workerId]);await assert.rejects(()=>store.read(key));
  await q("update famo_media_auth.workers set valid_until=clock_timestamp()+interval '1 day',sessions_valid_after=clock_timestamp() where id=$1",[workerId]);await assert.rejects(()=>store.read(key));
  credential.close();credential=createNativeMediaCredential(config,authFetch);resources.push(credential);await store.read(key);
 });
 await check('ban blocks current token and unban permits current session without wider scope',async()=>{
  assert.equal((await f.auth('/admin/users/'+workerId,{admin:true,method:'PUT',data:{ban_duration:'1h'}})).status,200);await assert.rejects(()=>store.read(key));
  assert.equal((await f.auth('/admin/users/'+workerId,{admin:true,method:'PUT',data:{ban_duration:'none'}})).status,200);await store.read(key);
 });
 await check('lost refresh response fails closed with no password re-login or retry stampede',async()=>{
  const lost=createNativeMediaCredential(config,authFetch);resources.push(lost);await lost.getToken();const before=authCalls;
  loseNext=true;await assert.rejects(()=>lost.getToken({refresh:true}));await assert.rejects(()=>lost.getToken());assert.equal(authCalls,before+1);
  await store.read(key);
 });
 await check('logout blocks cached token at Storage immediately and refresh cannot resurrect it',async()=>{
  const token=await credential.getToken();assert.equal((await f.auth('/logout?scope=local',{token,method:'POST'})).status,204);
  await assert.rejects(()=>store.read(key));const before=authCalls;await assert.rejects(()=>credential.getToken({refresh:true}));await assert.rejects(()=>credential.getToken());assert.equal(authCalls,before+1);
  credential=createNativeMediaCredential(config,authFetch);resources.push(credential);await store.remove(key);await store.remove(key);
 });
 await check('deleting worker blocks current Storage access and durable tombstone survives',async()=>{
  await store.put(key,png,sha256(png));const token=await credential.getToken();
  const r=await f.auth('/admin/users/'+workerId,{admin:true,method:'DELETE',data:{should_soft_delete:true}});assert.equal(r.status,200,JSON.stringify(r.data));
  await assert.rejects(()=>store.read(key));
  assert.equal((await q('select count(*)::int n from famo_media_auth.workers where id=$1',[workerId])).rows[0].n,1);
  assert.ok(nativeMediaClaims(token,workerId).exp>Math.floor(Date.now()/1000));
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 for(const c of resources)c.close();if(f)await f.stop();
 const out='docs/competitions/evidence/native-media-auth-2026-10-14';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,productionMutation:false,provider:evidence,passed:checks.length,failed:failed?1:0,error:failed?.message,checks},null,2)+'\n');
}
if(failed)process.exitCode=1;

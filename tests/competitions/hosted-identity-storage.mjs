import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {privateStorageFixture} from './hosted-storage-fixture.mjs';
import {createHostedPrivateObjectStore} from '../../server/security/hosted-candidate/private-object-store.mjs';
import {sha256,PRIVATE_AVATAR_BUCKET} from '../../server/security/local-candidate/private-object-store.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const sql=fs.readFileSync(new URL('../../server/security/hosted-candidate/20261014010948_competition_identity_storage_policy_candidate.sql',import.meta.url),'utf8');
const checks=[],check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
let f,failed;
try{
 f=await privateStorageFixture({workerIssuer:'https://wymywyrdahtahkfxxkkt.supabase.co/auth/v1',workerTokenLifetime:'30m'});
 const q=(s,p)=>f.db.pool.query(s,p),c=await f.db.pool.connect();
 try{
  await c.query('begin');
  // Remove only the initial disposable fixture policy/role, then exercise the exact new candidate.
  await c.query('drop policy private_media_worker on storage.objects;revoke usage on schema storage from famo_media_worker;revoke all on storage.objects,storage.buckets from famo_media_worker;drop role famo_media_worker');
  if(!(await c.query("select 1 from pg_roles where rolname='authenticator'")).rowCount)await c.query('create role authenticator nologin noinherit');
  await c.query(sql);await c.query('commit');
 }finally{await c.query('rollback');c.release();}
 let token=f.workerEnvironment.COMPETITION_MEDIA_STORAGE_TOKEN,fetchCalls=0;
 const store=createHostedPrivateObjectStore({publishableKey:'sb_publishable_synthetic',getToken:async()=>token},async(url,options)=>{
  fetchCalls++;const prefix='https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1';assert.ok(url.startsWith(prefix+'/object/'));return fetch(f.url+url.slice(prefix.length),options);
 });
 const png=await sharp({create:{width:32,height:32,channels:4,background:'#cc3366'}}).png().toBuffer(),key=randomUUID()+'/'+randomUUID()+'.png';
 await check('exact hosted policy supports immutable worker upload read retry and removal through actual Storage',async()=>{
  await store.put(key,png,sha256(png));await store.put(key,png,sha256(png));assert.deepEqual(await store.read(key),png);
  const row=(await q('select bucket_id,name from storage.objects')).rows;assert.deepEqual(row,[{bucket_id:PRIVATE_AVATAR_BUCKET,name:key}]);
 });
 await check('restrictive fence defeats broad legacy PUBLIC policies for the private bucket',async()=>{
  await q('create policy synthetic_legacy_public_read on storage.objects for select to public using(true);create policy synthetic_legacy_public_insert on storage.objects for insert to public with check(true)');
  const c=await f.db.pool.connect();try{
   for(const role of ['anon','authenticated']){
    await c.query('begin;set local role '+role);assert.equal((await c.query('select count(*)::int n from storage.objects where bucket_id=$1',[PRIVATE_AVATAR_BUCKET])).rows[0].n,0);await c.query('rollback');
    await c.query('begin;set local role '+role);await assert.rejects(()=>c.query('insert into storage.objects(bucket_id,name) values($1,$2)',[PRIVATE_AVATAR_BUCKET,randomUUID()+'.png']),e=>e.code==='42501');await c.query('rollback');
   }
  }finally{await c.query('rollback');c.release();}
  assert.deepEqual(await store.read(key),png);
  const probe=(await q("select qual,with_check from pg_policies where policyname='competition_identity_private_fence'")).rows[0];assert.ok(probe.qual.includes('competition-private-avatars'));
 });
 await check('worker cannot update immutable bytes grant bucket access or escalate client roles',async()=>{
  const c=await f.db.pool.connect();try{await c.query('begin;set local role famo_media_worker');await assert.rejects(()=>c.query("update storage.objects set name='altered' where bucket_id=$1",[PRIVATE_AVATAR_BUCKET]),e=>e.code==='42501');}finally{await c.query('rollback');c.release();}
  for(const role of ['anon','authenticated'])assert.equal((await q("select pg_has_role($1,'famo_media_worker','MEMBER') ok",[role])).rows[0].ok,false);
  const r=(await q("select rolsuper,rolinherit,rolcanlogin,rolcreaterole,rolbypassrls from pg_roles where rolname='famo_media_worker'")).rows[0];assert.ok(Object.values(r).every(x=>x===false));
  await assert.rejects(()=>q(sql),/identity_storage_role_conflict/);
 });
 await check('foreign bucket traversal oversized input service-role credentials and expired worker tokens fail before network',async()=>{
  const original=token,before=fetchCalls;
  for(const k of ['../profile-photos/a.png','https://evil.invalid/a.png',randomUUID()+'/../a.png'])await assert.rejects(()=>store.read(k));
  await assert.rejects(()=>store.put(key,Buffer.alloc(65537),'bad'));
  const now=Math.floor(Date.now()/1000),jwt=p=>Buffer.from(JSON.stringify({alg:'HS256'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url')+'.invalid';
  for(const p of [{role:'service_role',iat:now,exp:now+1800},{role:'famo_media_worker',iat:now-60,exp:now-1,iss:'https://wymywyrdahtahkfxxkkt.supabase.co/auth/v1'},{role:'famo_media_worker',iat:now,exp:now+1800,iss:'https://foreign.supabase.co/auth/v1'}]){token=jwt(p);await assert.rejects(()=>store.read(key));}
  assert.equal(fetchCalls,before);token=original;
  // A plausible-shaped forgery does reach Storage and must fail its signature verification.
  const parts=original.split('.');parts[2]='a'.repeat(parts[2].length);token=parts.join('.');await assert.rejects(()=>store.read(key));token=original;
 });
 await check('worker credential revocation blocks reads and restoring grant permits cleanup retry',async()=>{
  await q('revoke select on storage.objects from famo_media_worker');try{await assert.rejects(()=>store.read(key));}finally{await q('grant select on storage.objects to famo_media_worker');}
  await store.remove(key);await store.remove(key);assert.equal((await q('select count(*)::int n from storage.objects')).rows[0].n,0);assert.equal((await f.files()).length,0);
 });
}catch(e){failed=e;console.error(e.stack);}
finally{if(f)await f.stop();const out='docs/competitions/evidence/hosted-identity-2026-10-14';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/storage-results.json',JSON.stringify({localOnly:true,productionMutation:false,passed:checks.length,failed:failed?1:0,error:failed?.message,checks},null,2)+'\n');}
if(failed)process.exitCode=1;

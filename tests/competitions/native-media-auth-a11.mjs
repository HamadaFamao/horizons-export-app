import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installIsolatedIdentityCandidate} from '../../server/security/hosted-candidate/identity-package.mjs';
import {createNativeMediaCredential,mediaIssuer} from '../../server/security/hosted-candidate/native-media-credential.mjs';
const sql=fs.readFileSync('server/security/hosted-candidate/20261014013541_competition_native_media_auth_candidate.sql','utf8');
const checks=[],check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
let f,failed,advisors,credential;const out='docs/competitions/evidence/native-media-auth-2026-10-14';
const existingSQL="select n.nspname,p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl,pg_get_userbyid(p.proowner) owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private','famo_competitions','famo_identity','famo_member_api') and p.prokind='f' order by 1,2";
try{
 f=await fullAuthFixture({a11FullComposition:true,nativeAdminProvisioning:true,issuerOverride:mediaIssuer,jwtExpirySeconds:300,installCompetition:async db=>{
  await installCompletePackage(db);await installIsolatedIdentityCandidate(db);
  // This suite validates A11 DDL integration; separate native-media-auth.mjs uses actual Storage API in same Auth DB.
  await db.pool.query("insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('competition-private-avatars','competition-private-avatars',false,65536,array['image/png'])");
  const c=await db.pool.connect();try{await c.query('begin;set local role postgres');
   await c.query(fs.readFileSync('server/security/hosted-candidate/20261014010948_competition_identity_storage_policy_candidate.sql','utf8'));
   const before=(await c.query(existingSQL)).rows;
   await c.query(sql);await c.query('commit');
   await check('full archived A11 integration leaves every existing function body owner and ACL unchanged',async()=>assert.deepEqual((await db.pool.query(existingSQL)).rows,before));
  }finally{await c.query('rollback');c.release();}
 }});
 const q=(s,p)=>f.db.pool.query(s,p),workerId=randomUUID(),creds={email:'service-'+randomUUID()+'@competition.test',password:randomBytes(48).toString('base64url')};
 await check('ordinary real signups still create all A11 rows and preserve normal roles',async()=>{
  for(const u of Object.values(f.users)){
   assert.equal((await q('select count(*)::int n from profiles where id=$1',[u.id])).rows[0].n,1);
   assert.equal((await q('select coins from wallets where user_id=$1',[u.id])).rows[0].coins,500);
   assert.equal((await q('select role from auth.users where id=$1',[u.id])).rows[0].role,'authenticated');
  }
 });
 await check('native service account creates no FAMO ID Staff wallet reward or economic history',async()=>{
  await q("insert into famo_media_auth.workers(id,valid_until) values($1,clock_timestamp()+interval '1 day')",[workerId]);
  const r=await f.authAdmin('/admin/users',{data:{id:workerId,...creds,role:'famo_media_worker',email_confirm:true}});assert.equal(r.status,200,JSON.stringify(r.data));
  for(const [table,column] of [['profiles','id'],['wallets','user_id'],['rewards','user_id'],['reward_history','user_id']])assert.equal((await q('select count(*)::int n from public.'+table+' where '+column+'=$1',[workerId])).rows[0].n,0);
  await q('update famo_media_auth.workers set enabled=true where id=$1',[workerId]);
  credential=createNativeMediaCredential({workerId,...creds,publishableKey:'sb_publishable_synthetic'},(url,options)=>{assert.ok(url.startsWith(mediaIssuer+'/token?'));return fetch(f.authURL+url.slice(mediaIssuer.length),options);});
  const token=await credential.getToken(),payload=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));assert.equal(payload.role,'famo_media_worker');
  const c=await f.db.pool.connect();try{
   await c.query('begin;set local role famo_media_worker');await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(payload)]);
   assert.equal((await c.query('select famo_media_auth.session_allowed() ok')).rows[0].ok,true);
   await assert.rejects(()=>c.query("select public.is_admin($1)",[workerId]),e=>e.code==='42501');await c.query('rollback');
  }finally{await c.query('rollback');c.release();}
 });
 await check('profile creation is denied even under installer authority and normal user cannot be reclassified',async()=>{
  await assert.rejects(()=>q('insert into profiles(id) values($1)',[workerId]),/cannot_have_profile/);
  const r=await f.authAdmin('/admin/users/'+f.users.ordinary.id,{method:'PUT',data:{role:'famo_media_worker'}});assert.equal(r.status,500);
  assert.equal((await q('select role from auth.users where id=$1',[f.users.ordinary.id])).rows[0].role,'authenticated');
 });
 await check('revocation leaves existing human sessions and signup flow working',async()=>{
  await q('update famo_media_auth.workers set enabled=false where id=$1',[workerId]);
  const r=await f.auth('/token?grant_type=password',{data:f.credentials.ordinary});assert.equal(r.status,200);
  const u=await f.auth('/user',{token:r.data.access_token});assert.equal(u.status,200);assert.equal(u.data.id,f.users.ordinary.id);
  assert.equal((await f.auth('/logout',{token:r.data.access_token,method:'POST'})).status,204);
 });
 await check('current local Supabase advisor reports no new media-auth-schema findings',async()=>{
  const exec=promisify(execFile),url='postgres://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable';
  const result=await exec(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url',url,'--type','security','--output','json'],{windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
  const report=JSON.parse(result.stdout);fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/a11-security-advisors.json',JSON.stringify(report,null,2)+'\n');
  const findings=Array.isArray(report)?report:report.lints||report.advisors||report.data||[];
  assert.ok(Array.isArray(findings));const added=findings.filter(x=>JSON.stringify(x).includes('famo_media_auth'));assert.deepEqual(added,[]);
  advisors={total:findings.length,newMediaAuthFindings:added.length};
 });
}catch(e){failed=e;console.error(e.stack);}
finally{credential?.close();if(f)await f.stop();fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/a11-results.json',JSON.stringify({localOnly:true,productionMutation:false,passed:checks.length,failed:failed?1:0,error:failed?.message,checks,advisors},null,2)+'\n');}
if(failed)process.exitCode=1;

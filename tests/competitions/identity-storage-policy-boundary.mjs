import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID,randomBytes} from 'node:crypto';import {createRequire} from 'node:module';
import {nativeMediaAuthFixture} from './native-media-auth-fixture.mjs';
import {nativeRESTAuthoritySQL} from '../../server/security/rest-candidate/package.mjs';
import {createNativeMediaCredential,mediaIssuer} from '../../server/security/hosted-candidate/native-media-credential.mjs';
import {createHostedPrivateObjectStore} from '../../server/security/hosted-candidate/private-object-store.mjs';
import {sha256} from '../../server/security/local-candidate/private-object-store.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp'),checks=[];let f,credential;
try{
 f=await nativeMediaAuthFixture();const q=(s,p)=>f.db.pool.query(s,p);await q(nativeRESTAuthoritySQL());
 await q("create view public.v_user_profile_with_wallet as select id,staff_role from public.profiles;create table public.recharge_agents(user_id uuid,is_active boolean);grant select on public.v_user_profile_with_wallet,public.recharge_agents to anon,authenticated,service_role");
 await q("create policy \"admins can upload to any user folder\" on storage.objects for insert to public with check((bucket_id='posts') and (((storage.foldername(name))[1]=auth.uid()::text) or exists(select 1 from public.v_user_profile_with_wallet profiles where profiles.id=auth.uid() and profiles.staff_role=any(array['admin','manager','super_admin','moderator']))))");
 await q("create policy \"Agent upload proofs\" on storage.objects for insert to public with check(bucket_id='withdrawal-proofs' and exists(select 1 from public.recharge_agents where recharge_agents.user_id=auth.uid() and recharge_agents.is_active=true))");
 await q("insert into storage.buckets(id,name,public) values('posts','posts',false)");
 const id=randomUUID(),creds={email:'media-'+id+'@competition.test',password:randomBytes(48).toString('base64url')};
 await q("insert into famo_media_auth.workers(id,valid_until) values($1,clock_timestamp()+interval '1 day')",[id]);
 assert.equal((await f.auth('/admin/users',{admin:true,data:{id,...creds,role:'famo_media_worker',email_confirm:true}})).status,200);
 await q('update famo_media_auth.workers set enabled=true where id=$1',[id]);
 credential=createNativeMediaCredential({workerId:id,...creds,publishableKey:'sb_publishable_fixture'},(url,o)=>fetch(f.authURL+url.slice(mediaIssuer.length),o));
 const store=createHostedPrivateObjectStore({nativeWorkerId:id,publishableKey:'sb_publishable_fixture',getToken:credential.getToken},(url,o)=>fetch(f.storage.url+url.slice(mediaIssuer.replace('/auth/v1','/storage/v1').length),o));
 const png=await sharp({create:{width:32,height:32,channels:4,background:'#682399'}}).png().toBuffer(),key=randomUUID()+'/'+randomUUID()+'.png';
 await assert.rejects(()=>store.put(key,png,sha256(png)));checks.push('real Storage reproduces legacy PUBLIC policy denial');
 const human=await f.auth('/signup',{data:{email:randomUUID()+'@competition.test',password:randomBytes(24).toString('hex')}});assert.equal(human.status,200);
 const upload=()=>f.storage.raw('/object/posts/'+human.data.user.id+'/'+randomUUID()+'.png',{method:'POST',headers:{Authorization:'Bearer '+human.data.access_token,'Content-Type':'image/png'},body:png});
 assert.ok((await upload()).ok);checks.push('ordinary posts upload works before boundary');
 const before=(await q("select polname,pg_get_expr(polqual,polrelid) qual,pg_get_expr(polwithcheck,polrelid) check from pg_policy where polrelid='storage.objects'::regclass order by polname")).rows;
 const client=await f.db.pool.connect();try{await client.query('begin');await client.query(fs.readFileSync('server/security/rest-candidate/20261014161909_competition_identity_storage_policy_role_boundary.sql','utf8'));await client.query('commit');}finally{await client.query('rollback');client.release();}
 assert.deepEqual((await q("select polname,pg_get_expr(polqual,polrelid) qual,pg_get_expr(polwithcheck,polrelid) check from pg_policy where polrelid='storage.objects'::regclass order by polname")).rows,before);checks.push('all Storage policy expressions unchanged');
 await store.put(key,png,sha256(png));await store.put(key,png,sha256(png));assert.deepEqual(await store.read(key),png);checks.push('native private upload and same-object retry work');
 assert.ok((await upload()).ok);checks.push('ordinary posts upload remains allowed');
 const outside=await f.storage.raw('/object/posts/'+id+'/'+randomUUID()+'.png',{method:'POST',headers:{Authorization:'Bearer '+await credential.getToken(),'Content-Type':'image/png'},body:png});assert.ok(!outside.ok);checks.push('native worker still cannot upload to posts');
 await q('update famo_media_auth.workers set enabled=false where id=$1',[id]);await assert.rejects(()=>store.read(key));checks.push('withdrawn native token still denied');
 fs.writeFileSync('docs/competitions/evidence/identity-rest-2026-10-14/storage-policy-boundary-tests.json',JSON.stringify({localOnly:true,syntheticAccounts:true,checks},null,2));console.log({passed:checks.length,checks});
}finally{credential?.close();await f?.stop();}

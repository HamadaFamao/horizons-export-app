import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installA11AdvisorFixes} from '../../server/security/local-candidate/install-a11-advisor.mjs';
const out=resolve('docs/competitions/evidence/a11-advisor-2026-10-13');fs.mkdirSync(out,{recursive:true});
let f,failed,installed;const results=[];
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
try{
 f=await fullAuthFixture({a11FullComposition:true});const q=(s,p)=>f.db.pool.query(s,p),sessions={};
 const login=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;};
 for(const n of ['owner','editor','ordinary'])await login(n);
 const rest=async(path,name='ordinary',method='GET',data)=>{
  const r=await fetch(f.restURL+path,{method,headers:{...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},
   body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
  const raw=await r.text();return {status:r.status,data:raw?JSON.parse(raw):null};
 };
 const denied=r=>assert.ok([401,403,404].includes(r.status),JSON.stringify(r));
 const shadow=async()=>{
  const c=await f.db.pool.connect();try{
   await c.query('begin;create temporary table profiles(id uuid,staff_role text,isadmin boolean)');
   await c.query('insert into pg_temp.profiles values($1,null,true)',[f.users.ordinary.id]);
   await c.query('grant select on pg_temp.profiles to authenticated;set local role authenticated');
   await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[f.users.ordinary.id,JSON.stringify({sub:f.users.ordinary.id,role:'authenticated'})]);
   return (await c.query('select public.is_staff_member() allowed')).rows[0].allowed;
  }finally{await c.query('rollback');c.release();}
 };
 await check('baseline reproduces anonymous and ordinary Staff permission-directory disclosure',async()=>{
  for(const role of [null,'ordinary']){const r=await rest('/v_staff_users?select=id,staff_role,can_manage_users',role);assert.equal(r.status,200);assert.equal(r.data.length,3);}
 });
 await check('baseline reproduces public legacy counter mutation and RPC access',async()=>{
  assert.equal((await rest('/counters',null,'POST',{key:'local_advisor_probe',value:7})).status,201);
  assert.equal((await rest('/counters?key=eq.local_advisor_probe','ordinary','PATCH',{value:8})).data[0].value,8);
  assert.equal((await rest('/rpc/next_profile_id',null,'POST',{})).status,200);
 });
 await check('baseline mutable Staff helper accepts a shadow relation in a local SQL session',async()=>assert.equal(await shadow(),true));
 await check('predecessor drift fails closed and does not partially restrict other objects',async()=>{
  const before=(await q("select relacl::text acl,relrowsecurity rls from pg_class where oid='counters'::regclass")).rows;
  await q('alter function public.profiles_tsv_update() set search_path=pg_catalog');
  await assert.rejects(installA11AdvisorFixes(f.db),/predecessor body/);
  assert.deepEqual((await q("select relacl::text acl,relrowsecurity rls from pg_class where oid='counters'::regclass")).rows,before);
  await q('alter function public.profiles_tsv_update() reset search_path');
  installed=await installA11AdvisorFixes(f.db);
 });
 await check('anonymous and ordinary users cannot enumerate Staff; existing Staff policy still permits Staff directory and self permissions',async()=>{
  denied(await rest('/v_staff_users?select=*',null));
  assert.deepEqual((await rest('/v_staff_users?select=*')).data,[]);
  const r=await rest('/v_staff_users?select=id,staff_role,can_manage_users','editor');assert.equal(r.status,200);assert.equal(r.data.length,3);
  assert.equal((await rest('/v_staff_users?id=eq.'+f.users.editor.id,'editor')).data.length,1);
  const mutation=await rest('/v_staff_users?id=eq.'+f.users.editor.id,'editor','PATCH',{name:'forbidden'});
  assert.ok([401,403].includes(mutation.status)||(mutation.status===500&&mutation.data.code==='55000'));
  assert.equal((await q("select has_table_privilege('authenticated','v_staff_users','UPDATE') allowed")).rows[0].allowed,false);
 });
 await check('legacy counters and allocator deny client SELECT/INSERT/UPDATE/DELETE and RPC; sequence allocation is preserved',async()=>{
  for(const role of [null,'ordinary']){
   for(const [method,body] of [['GET',undefined],['POST',{key:'denied',value:1}],['PATCH',{value:2}],['DELETE',undefined]])denied(await rest('/counters?key=eq.local_advisor_probe',role,method,body));
   denied(await rest('/rpc/next_profile_id',role,'POST',{}));
  }
  assert.equal((await q("select value from counters where key='local_advisor_probe'")).rows[0].value,'8');
  const g=(await q("select has_sequence_privilege('authenticated','profile_id_seq','USAGE') yes,has_sequence_privilege('authenticated','profile_id_seq','UPDATE') no")).rows[0];assert.deepEqual(g,{yes:true,no:false});
 });
 await check('stable Staff helper rejects shadow relation without changing Staff role semantics',async()=>assert.equal(await shadow(),false));
 await check('new real Auth signup and name update retain profile search/referral triggers',async()=>{
  const creds={email:'after-fix@competition.test',password:f.credentials.ordinary.password};
  const r=await f.auth('/signup',{data:creds});assert.equal(r.status,200);
  const p=(await q('select profile_id,referral_code from profiles where id=$1',[r.data.user.id])).rows[0];assert.ok(p?.profile_id);assert.equal(p.referral_code,'S'+p.profile_id);
  const edit=await rest('/profiles?id=eq.'+f.users.ordinary.id+'&select=id,name','ordinary','PATCH',{name:'Advisor Search Probe'});assert.equal(edit.status,200);
  assert.equal((await q("select search_tsv @@ plainto_tsquery('simple','Advisor Search Probe') ok from profiles where id=$1",[f.users.ordinary.id])).rows[0].ok,true);
  await f.auth('/logout',{token:r.data.access_token,method:'POST'});
 });
 await check('owner-context self and Admin readers enforce current A11 contract despite static advisor findings',async()=>{
  for(const name of ['ordinary','editor']){const r=await rest('/v_user_profile_with_wallet?select=id,settings,staff_role',name);assert.equal(r.status,200);assert.deepEqual(r.data.map(x=>x.id),[f.users[name].id]);}
  denied(await rest('/v_users_admin?select=user_uuid,email,photos',null));
  denied(await rest('/v_users_admin?select=user_uuid,email,photos','ordinary'));
  denied(await rest('/v_users_admin?select=user_uuid,email,photos','editor'));
  const owner=await rest('/v_users_admin?select=user_uuid,email,photos','owner');assert.equal(owner.status,200);assert.ok(owner.data.some(x=>x.user_uuid===f.users.ordinary.id));
  await q('insert into staff_user_permissions(user_id,can_manage_users) values($1,true)',[f.users.editor.id]);
  assert.equal((await rest('/v_users_admin?select=user_uuid','editor')).status,200);
  await q('update staff_user_permissions set can_manage_users=false where user_id=$1',[f.users.editor.id]);
  denied(await rest('/v_users_admin?select=user_uuid','editor'));
  const renewed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:sessions.editor.refresh_token}});assert.equal(renewed.status,200);sessions.editor=renewed.data;
  denied(await rest('/v_users_admin?select=user_uuid','editor'));
  await q("insert into user_bans(id,user_id,banned_by,is_active) values(8001,$1,$1,true)",[f.users.owner.id]);
  denied(await rest('/v_users_admin?select=user_uuid','owner'));await q('delete from user_bans where id=8001');
 });
 await check('Staff revocation immediately removes directory access with old and refreshed tokens',async()=>{
  await q('update profiles set staff_role=null where id=$1',[f.users.editor.id]);
  assert.deepEqual((await rest('/v_staff_users?select=*','editor')).data,[]);
  const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:sessions.editor.refresh_token}});assert.equal(r.status,200);sessions.editor=r.data;
  assert.deepEqual((await rest('/v_staff_users?select=*','editor')).data,[]);
 });
 await check('local advisor scan records exact remaining baseline findings without suppression',async()=>{
  const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  const a=JSON.parse(r.stdout);fs.writeFileSync(out+'/local-advisors-without-media.json',JSON.stringify(a,null,2)+'\n');
  assert.ok(!a.some(x=>x.name==='rls_disabled_in_public'&&x.metadata.name==='counters'));
  assert.ok(!a.some(x=>x.name==='function_search_path_mutable'&&installed.pinnedFunctions.includes(x.metadata.name)));
 });
}catch(e){failed=e;console.error(e.stack);}
finally{if(f)await f.stop();fs.writeFileSync(out+'/advisor-permissions.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,installed,productionMutation:false,cleanup:true},null,2)+'\n');}
if(failed)process.exitCode=1;

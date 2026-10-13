import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {viewSecurityFixture} from './view-security-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installManagementSession} from '../../server/security/local-candidate/install-management-session.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';
import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {viewSnapshotSQL} from '../../server/security/local-candidate/install-view-disclosure.mjs';
const out='docs/competitions/evidence/management-session-2026-10-13';fs.mkdirSync(out,{recursive:true});
const protectedViews=['v_users_admin','v_staff_users','v_agencies_with_members_count'];
const checks=[];let f,failed,installed,beforeViews,beforeFunctions,afterFunctions,beforeColumns,beforeAuth,advisorsBefore,advisorsAfter;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});throw e;}};
const authSQL="select oid::regprocedure::text identity,pg_get_functiondef(oid) definition,proacl::text acl,pg_get_userbyid(proowner) owner from pg_proc where pronamespace='auth'::regnamespace and prokind='f' order by oid::regprocedure::text";
const columnsSQL="select c.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod) type,a.attacl::text acl from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='public'::regnamespace and c.relkind='v' and a.attnum>0 and not a.attisdropped order by c.relname,a.attnum";
const advisors=async db=>{const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:6*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return JSON.parse(r.stdout);};
try {
 f=await viewSecurityFixture({a11AdvisorFixes:false,installCompetition:async db=>{
  await installCompletePackage(db);const q=(s,p)=>db.pool.query(s,p),original=await fingerprint({query:q});
  beforeViews=(await q(viewSnapshotSQL)).rows;beforeFunctions=(await q(workerPredecessorsSQL)).rows;beforeColumns=(await q(columnsSQL)).rows;beforeAuth=(await q(authSQL)).rows;
  advisorsBefore=await advisors(db);
  await check('exact predecessor rejects view drift before adding any authority',async()=>{
   await q('alter view public.v_users_admin set(security_barrier=false)');
   await assert.rejects(()=>installManagementSession(db),/management_session_predecessor_drift/);
   assert.equal((await q("select to_regprocedure('famo_private.management_session_active()') f")).rows[0].f,null);
   await q('alter view public.v_users_admin set(security_barrier=true)');assert.equal(await fingerprint({query:q}),original);
  });
  await check('interruption after SQL execution rolls back helper and all three view changes',async()=>{
   const wrapped={pool:{options:db.pool.options,async connect(){const c=await db.pool.connect();return {release:()=>c.release(),async query(s,p){const r=await c.query(s,p);if(typeof s==='string'&&s.includes('create function famo_private.management_session_active()'))throw Error('injected_post_sql_interruption');return r;}};}}};
   await assert.rejects(()=>installManagementSession(wrapped),/injected_post_sql_interruption/);assert.equal(await fingerprint({query:q}),original);
  });
  await check('additive local migration is atomic and an exact retry is a no-op',async()=>{
   installed=await installManagementSession(db);assert.equal(installed.alreadyInstalled,false);assert.deepEqual(await installManagementSession(db),{alreadyInstalled:true});
  });
  await check('only three read definitions and one private helper change; columns grants and existing functions stay exact',async()=>{
   const after=(await q(viewSnapshotSQL)).rows;afterFunctions=(await q(workerPredecessorsSQL)).rows;
   assert.deepEqual(afterFunctions.filter(x=>x.identity!=='famo_private.management_session_active()'),beforeFunctions);
   assert.deepEqual((await q(columnsSQL)).rows,beforeColumns);
   for(const v of beforeViews){const a=after.find(x=>x.name===v.name);if(!protectedViews.includes(v.name))assert.deepEqual(a,v);
    else{assert.deepEqual(a.acl,v.acl);assert.equal(a.owner,v.owner);assert.ok(a.options.includes('security_barrier=true'));}}
  });
 }});
 const q=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}},uid=n=>f.users[n].id;
 const read=(view,name='editor',filter='')=>f.rest('/'+view+'?select=*'+filter,name);
 const allowed=async(view,name='editor')=>{const r=await read(view,name);assert.equal(r.status,200,JSON.stringify(r));assert.ok(r.data.length>0,view+' '+name+' must remain useful');return r.data;};
 const denied=async(view,name='editor',filter='')=>{const r=await read(view,name,filter);assert.ok([200,401,403].includes(r.status),JSON.stringify(r));if(r.status===200)assert.deepEqual(r.data,[],view+' leaked '+name);};
 const deniedAll=async name=>{for(const v of protectedViews)await denied(v,name);};
 const refresh=async n=>{const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:f.sessions[n].refresh_token}});assert.equal(r.status,200);f.sessions[n]=r.data;};
 await q('insert into staff_user_permissions(user_id,can_manage_users) values($1,true)',[uid('editor')]);
 await check('anonymous ordinary and unprivileged Staff cannot acquire the Admin email/photo reader',async()=>{
  for(const v of protectedViews)await denied(v,null);await deniedAll('ordinary');await denied('v_users_admin','viewer');
  for(const v of protectedViews)await denied(v,'ordinary','&or=(name.neq.null,name.is.null)');
  const r=await f.auth('/user',{token:f.sessions.ordinary.access_token,method:'PUT',data:{data:{staff_role:'manager',isadmin:true,can_manage_users:true}}});assert.equal(r.status,200);
  await refresh('ordinary');await deniedAll('ordinary');
 });
 await check('current approved Admin Staff and Family owner retain their exact projection and aggregates',async()=>{
  assert.equal((await allowed('v_users_admin','owner')).length,5);
  assert.equal((await allowed('v_users_admin'))[0].email.endsWith('@competition.test'),true);
  assert.equal((await allowed('v_staff_users')).length,3);
  assert.equal((await allowed('v_agencies_with_members_count')).find(x=>x.id===f.ids.family).members_count,2);
  await q('insert into agencies(name,owner_user_id,is_active) values($1,$2,true)',['Synthetic ordinary family',uid('ordinary')]);
  const rows=await allowed('v_agencies_with_members_count','ordinary');assert.equal(rows.length,1);assert.equal(rows[0].owner_user_id,uid('ordinary'));
  await denied('v_users_admin','ordinary');await denied('v_staff_users','ordinary');
 });
 await check('capability withdrawal and role loss take effect using the existing access token and after refresh',async()=>{
  await q('update staff_user_permissions set can_manage_users=false where user_id=$1',[uid('editor')]);await denied('v_users_admin');await refresh('editor');await denied('v_users_admin');
  await q('update staff_user_permissions set can_manage_users=true where user_id=$1',[uid('editor')]);await allowed('v_users_admin');
  await q('update profiles set staff_role=null where id=$1',[uid('editor')]);await deniedAll('editor');
  await q("update profiles set staff_role='moderator' where id=$1",[uid('editor')]);for(const v of protectedViews)await allowed(v);
 });
 await check('profile block denies all management reads and unblocking restores only existing authority',async()=>{
  await q('update profiles set is_blocked=true where id=$1',[uid('editor')]);await deniedAll('editor');
  await q('update profiles set is_blocked=false where id=$1',[uid('editor')]);for(const v of protectedViews)await allowed(v);
 });
 await check('Auth ban and soft deletion deny management reads even while signed access tokens remain valid',async()=>{
  for(const [set,reset] of [["banned_until=clock_timestamp()+interval '1 hour'",'banned_until=null'],['deleted_at=clock_timestamp()','deleted_at=null']]){
   await q('update auth.users set '+set+' where id=$1',[uid('editor')]);await deniedAll('editor');await q('update auth.users set '+reset+' where id=$1',[uid('editor')]);
  }for(const v of protectedViews)await allowed(v);
 });
 await check('application ban denies reads; expired ban does not revoke a valid session',async()=>{
  await q("insert into user_bans(user_id,banned_by,reason,is_active,banned_until) values($1,$2,'Synthetic local test',true,clock_timestamp()+interval '1 hour')",[uid('editor'),uid('owner')]);await deniedAll('editor');
  await q("update user_bans set banned_until=clock_timestamp()-interval '1 second' where user_id=$1",[uid('editor')]);for(const v of protectedViews)await allowed(v);
  await q('delete from user_bans where user_id=$1',[uid('editor')]);
 });
 await check('session expiry and revoked refresh family deny old tokens without changing account capabilities',async()=>{
  const claims=JSON.parse(Buffer.from(f.sessions.editor.access_token.split('.')[1],'base64url'));
  await q("update auth.sessions set not_after=clock_timestamp()-interval '1 second' where id=$1",[claims.session_id]);await deniedAll('editor');
  await q('update auth.sessions set not_after=null where id=$1',[claims.session_id]);for(const v of protectedViews)await allowed(v);
  await q('update auth.refresh_tokens set revoked=true where session_id=$1',[claims.session_id]);await deniedAll('editor');await f.login('editor');for(const v of protectedViews)await allowed(v);
 });
 await check('provider refresh preserves the same authorized session and original token while the session is active',async()=>{
  const old=f.sessions.editor;await refresh('editor');const updated=f.sessions.editor;
  assert.equal(JSON.parse(Buffer.from(old.access_token.split('.')[1],'base64url')).session_id,JSON.parse(Buffer.from(updated.access_token.split('.')[1],'base64url')).session_id);
  for(const v of protectedViews)await allowed(v);f.sessions.editor=old;for(const v of protectedViews)await allowed(v);f.sessions.editor=updated;
 });
 await check('real provider local logout rejects every replay of that session and keeps the other device session',async()=>{
  const first=f.sessions.editor;await f.login('editor');const second=f.sessions.editor;
  assert.equal((await f.auth('/logout?scope=local',{token:first.access_token,method:'POST'})).status,204);
  f.sessions.editor=first;await deniedAll('editor');await deniedAll('editor');f.sessions.editor=second;for(const v of protectedViews)await allowed(v);
 });
 await check('real global logout denies both old Admin sessions; fresh sign-in restores current rights',async()=>{
  const first=f.sessions.owner;await f.login('owner');const second=f.sessions.owner;
  assert.equal((await f.auth('/logout',{token:second.access_token,method:'POST'})).status,204);
  for(const session of [first,second]){f.sessions.owner=session;await deniedAll('owner');}
  await f.login('owner');for(const v of protectedViews)await allowed(v,'owner');
 });
 await check('missing malformed expired or mismatched session claims fail closed in the private helper',async()=>{
  const real=JSON.parse(Buffer.from(f.sessions.editor.access_token.split('.')[1],'base64url'));
  const other=JSON.parse(Buffer.from(f.sessions.owner.access_token.split('.')[1],'base64url'));
  for(const claims of [{...real,session_id:null},{...real,session_id:'bad'},{...real,session_id:other.session_id},{...real,exp:0},{...real,exp:null},{...real,role:'service_role'},{...real,is_anonymous:true}]){
   const c=await f.db.pool.connect();try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(claims)]);
    assert.equal((await c.query('select famo_private.management_session_active() ok')).rows[0].ok,false);
   }finally{await c.query('rollback');c.release();}
  }
 });
 await check('private helper is not exposed as RPC and client roles gain no management mutations or Auth table access',async()=>{
  const r=await f.rest('/rpc/management_session_active','editor','POST',{});assert.equal(r.status,404);
  for(const role of ['anon','authenticated'])for(const view of protectedViews)assert.equal((await q("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') ok",[role,view])).rows[0].ok,false);
  for(const table of ['auth.users','auth.sessions','auth.refresh_tokens'])assert.equal((await q("select has_table_privilege('authenticated',$1,'SELECT') ok",[table])).rows[0].ok,false);
  assert.equal((await q("select has_function_privilege('anon','famo_private.management_session_active()','EXECUTE') ok")).rows[0].ok,false);
  const priorNames=(await q('select id,name from profiles order by id')).rows;
  const deniedWrites=[];for(const v of protectedViews){const r=await f.rest('/'+v,'editor','POST',{name:'Unauthorized write'});deniedWrites.push({view:v,status:r.status,code:r.data?.code});assert.ok(([401,403].includes(r.status)&&r.data?.code==='42501')||(r.status===500&&r.data?.code==='55000'),JSON.stringify(r));}
  assert.deepEqual((await q('select id,name from profiles order by id')).rows,priorNames);
  fs.writeFileSync(out+'/write-denials.json',JSON.stringify(deniedWrites,null,2)+'\n');
 });
 await check('remaining seven flagged views preserve Quality self privacy post block Family and room admission contracts',async()=>{
  const users=await f.rest('/v_user_profile_with_wallet?select=*','ordinary');assert.equal(users.status,200);assert.deepEqual(users.data.map(x=>x.id),[uid('ordinary')]);
  assert.deepEqual((await f.rest('/v_user_profile_with_wallet?select=*&id=eq.'+uid('owner'),'ordinary')).data,[]);
  assert.deepEqual((await read('v_user_profile_public','ordinary','&id=eq.'+uid('viewer'))).data,[]);
  assert.deepEqual((await read('v_profiles_discover','viewer')).data,[]);assert.equal((await read('v_profiles_discover','ordinary')).data.length,4);
  const badges=await read('v_user_agency',null);assert.equal(badges.status,200);assert.ok(badges.data.every(x=>x.agency_id===f.ids.family));
  assert.deepEqual((await read('v_agency_chat_map','ordinary')).data,[]);assert.equal((await allowed('v_agency_chat_map'))[0].agency_id,f.ids.family);
  await q('update agency_memberships set left_at=clock_timestamp() where agency_id=$1 and user_id=$2',[f.ids.family,uid('editor')]);assert.deepEqual((await read('v_agency_chat_map')).data,[]);
  await q('update agency_memberships set left_at=null where agency_id=$1 and user_id=$2',[f.ids.family,uid('editor')]);
  assert.deepEqual((await read('v_posts_with_stats','ordinary')).data.map(x=>x.id),[7001]);
  await q('insert into blocks(blocker,blocked) values($1,$2)',[uid('ordinary'),uid('editor')]);assert.deepEqual((await read('v_posts_with_stats','ordinary')).data,[]);await q('delete from blocks where blocker=$1 and blocked=$2',[uid('ordinary'),uid('editor')]);
  assert.deepEqual((await read('v_live_room_messages','ordinary')).data,[]);assert.equal((await allowed('v_live_room_messages'))[0].content,'PRIVATE_ROOM_MESSAGE');
  await q('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[f.ids.rooms.locked,uid('editor')]);assert.deepEqual((await read('v_live_room_messages')).data,[]);
 });
 await check('all prior Gift VIP Staff and Auth helpers remain unchanged after revocation tests',async()=>{
  assert.deepEqual((await q(workerPredecessorsSQL)).rows,afterFunctions);assert.deepEqual((await q(authSQL)).rows,beforeAuth);
 });
 await check('advisor findings are retained honestly with no added errors or warnings',async()=>{
  advisorsAfter=await advisors(f.db);const keys=x=>x.map(r=>r.cache_key).sort();assert.deepEqual(keys(advisorsAfter),keys(advisorsBefore));
  assert.equal(advisorsAfter.filter(x=>x.level==='ERROR').length,11);
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 await f?.stop();
 for(const [name,value] of [['advisors-before',advisorsBefore],['advisors-after',advisorsAfter]])if(value)fs.writeFileSync(out+'/'+name+'.json',JSON.stringify(value,null,2)+'\n');
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,complete:!failed,passed:checks.filter(x=>x.passed).length,failed:failed?.message,checks,installed,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;

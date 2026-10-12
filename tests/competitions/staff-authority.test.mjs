import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localPostgres} from './local-postgres.mjs';
import {installGiftAcceptance} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {createAcceptanceCycle} from './gift-integration.fixture.mjs';
import {loadStaffBaseline} from './staff-authority-baseline.mjs';
import {installStaffAuthority,COMPETITION_CAPABILITIES as caps} from '../../server/competitions/local-candidate/install-staff-authority.mjs';
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const out='docs/competitions/evidence/staff-authority-2026-10-12';
test('Competition Staff authority local candidate',async t=>{
 const db=await localPostgres(process.cwd()),checks=[];
 fs.mkdirSync(out,{recursive:true});
 const check=async(name,fn)=>t.test(name,async()=>{
  try{await fn();checks.push({name,passed:true});}catch(e){checks.push({name,passed:false,error:e.message});throw e;}
 });
 const call=async(role,n,sql,params=[],claims=null)=>{
  assert.ok(['anon','authenticated','service_role'].includes(role));
  const c=await db.pool.connect();
  try{
   await c.query('begin;set local role '+role);
   await c.query("select set_config('request.jwt.claim.sub',$1,true)",[n?uid(n):'']);
   if(claims)await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(claims)]);
   const result=await c.query(sql,params);await c.query('commit');return result.rows;
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 };
 const read=n=>call('authenticated',n,'select famo_private.competition_permissions() as value').then(r=>r[0].value);
 const requireCap=(n,cap)=>call('authenticated',n,'select famo_private.require_competition_permission($1)',[cap]);
 const set=(actor,target,payload)=>call('authenticated',actor,'select famo_private.set_competition_staff_overrides($1,$2::jsonb) as value',[uid(target),JSON.stringify(payload)]).then(r=>r[0].value);
 const deny=(promise,pattern=/not_authorized|permission denied/)=>assert.rejects(promise,pattern);
 const fixture=async(sql,params=[])=>{
  const c=await db.pool.connect();
  try{await c.query('begin;set local session_replication_role=replica');await c.query(sql,params);await c.query('commit');}
  catch(e){await c.query('rollback');throw e;}finally{c.release();}
 };
  const legacy={};
 let installed;
 try {
  const before=await loadStaffBaseline(db);
  for(let n=1;n<=12;n++)await fixture("insert into auth.users(id) values($1);", [uid(n)]);
  for(let n=1;n<=12;n++)await fixture("insert into profiles(id,profile_id,name,isadmin,is_blocked,staff_role,admin_role) values($1,$2,$3,$4,false,$5,$6)",
   [uid(n),80000+n,'Synthetic Staff '+n,n===2,[3,4,8,9,10].includes(n)?'moderator':n===6?'manager':n===11?'finance':null,n===7?'admin':null]);
  await db.pool.query("insert into admin_role_permissions(role,can_manage_users) values('moderator',false),('manager',false),('finance',false)");
  // Record existing overloaded-call behavior before changing the tables.
  for(const count of [7,16]){
   const query='select public.admin_update_staff_permissions($1::uuid'+',null::boolean'.repeat(count)+') as value';
   try{legacy[count]={rows:await call('authenticated',2,query,[uid(4)])};}catch(e){legacy[count]={code:e.code};}
  }
  await check('installer rejects authority-function drift before adding any columns',async()=>{
   await db.pool.query("alter function public.is_admin(uuid) set search_path='pg_catalog'");
   await assert.rejects(installStaffAuthority(db),/predecessor_mismatch/);
   await db.pool.query(before.functions.find(f=>f.name==='is_admin(uuid)').definition);
  });
  await check('installer rejects Staff table ACL drift',async()=>{
   await db.pool.query('grant update on public.staff_user_permissions to authenticated');
   await assert.rejects(installStaffAuthority(db),/predecessor_mismatch/);
   await db.pool.query('revoke update on public.staff_user_permissions from authenticated');
  });
  await check('unexpected default function grants roll back the entire candidate installation',async()=>{
   await db.pool.query('create role competition_unexpected nologin');
   await db.pool.query('alter default privileges for role postgres grant execute on functions to competition_unexpected');
   await assert.rejects(installStaffAuthority(db),/new_function_acl_mismatch/);
   await db.pool.query('alter default privileges for role postgres revoke execute on functions from competition_unexpected');
   await db.pool.query('drop role competition_unexpected');
  });
  await check('additive install preserves every existing function and authority boundary',async()=>{
   installed=await installStaffAuthority(db);
   assert.ok(installed.originalFunctionsUnchanged>250);
   assert.equal(installed.existingAclRlsPoliciesTriggersUnchanged,true);
   fs.writeFileSync(out+'/source-verification.json',JSON.stringify(installed,null,2)+'\n');
  });
  await check('reapplication fails closed without duplicate columns',()=>assert.rejects(installStaffAuthority(db),/predecessor_mismatch/));
  await check('no implicit Competition capability for ordinary users, Staff or trusted Admins',async()=>{
   for(const n of [1,2,3,6,7,11])assert.deepEqual(await read(n),Object.fromEntries(caps.map(c=>[c,false])));
  });
  await check('anonymous, missing actor and service-role callers cannot run the guard or setter',async()=>{
   for(const [role,n] of [['anon',null],['authenticated',null],['service_role',2]]){
    await deny(call(role,n,'select famo_private.require_competition_permission($1)',[caps[0]]));
    await deny(call(role,n,'select famo_private.set_competition_staff_overrides($1,$2)',[uid(3),'{}']));
   }
  });
  await check('ordinary user cannot edit target permissions or inject an actor through metadata',async()=>{
   await deny(set(1,2,{[caps[0]]:true}));
   await deny(call('authenticated',1,'select famo_private.require_competition_permission($1)',[caps[0]],
    {user_metadata:{isadmin:true,staff_role:'manager',can_view_competitions:true}}));
  });
  await check('existing trusted Staff administrators may edit overrides; permission managers are not invented',async()=>{
   for(const actor of [2,6,7])assert.equal((await set(actor,3,{[caps[0]]:true})).success,true);
   await db.pool.query('insert into staff_user_permissions(user_id,can_manage_staff) values($1,true) on conflict(user_id) do update set can_manage_staff=true',[uid(4)]);
   await deny(set(4,3,{[caps[1]]:true}));
  });
  for(const cap of caps)await check('independent capability '+cap,async()=>{
   await set(2,3,Object.fromEntries(caps.map(c=>[c,c===cap])));
   await requireCap(3,cap);
   for(const other of caps.filter(c=>c!==cap))await deny(requireCap(3,other));
  });
  await check('role default, explicit false and reset-to-inheritance keep their precedence',async()=>{
   await db.pool.query('update admin_role_permissions set can_view_competitions=true where role=$1',['moderator']);
   await requireCap(4,caps[0]);
   await set(2,4,{[caps[0]]:false});await deny(requireCap(4,caps[0]));
   await set(2,4,{[caps[0]]:null});await requireCap(4,caps[0]);
   await db.pool.query('update admin_role_permissions set can_view_competitions=false where role=$1',['moderator']);
   await set(2,4,{[caps[0]]:true});await requireCap(4,caps[0]);
  });
  await check('partial override updates preserve omitted capabilities and unrelated Staff permissions',async()=>{
   await set(2,4,{[caps[1]]:true});
   const r=await read(4);assert.equal(r[caps[0]],true);assert.equal(r[caps[1]],true);
   const row=(await db.pool.query('select can_manage_staff,updated_by,updated_at from staff_user_permissions where user_id=$1',[uid(4)])).rows[0];
   assert.equal(row.can_manage_staff,true);assert.equal(row.updated_by,uid(2));assert.ok(row.updated_at);
  });
  await check('non-boolean values, unknown capability keys and missing targets fail atomically',async()=>{
   const prior=await read(4);
   for(const payload of [{[caps[0]]:'true'}, {[caps[0]]:1}, {actor_id:uid(2)}, {can_grant_rewards:true},null,[]])
    await deny(set(2,4,payload),/overrides_invalid/);
   await deny(set(2,999,{[caps[0]]:true}),/target_missing/);
   assert.deepEqual(await read(4),prior);
  });
  await check('capability revocation applies to the next command without stale JWT role caching',async()=>{
   await requireCap(4,caps[0]);await set(2,4,{[caps[0]]:false});await deny(requireCap(4,caps[0]));
  });
  await check('removed Staff role invalidates retained individual overrides',async()=>{
   await set(2,5,{[caps[0]]:true});await deny(requireCap(5,caps[0]));
   await fixture("update profiles set staff_role='moderator' where id=$1",[uid(5)]);await requireCap(5,caps[0]);
   await fixture('update profiles set staff_role=null where id=$1',[uid(5)]);await deny(requireCap(5,caps[0]));
  });
  await check('profile block, active Auth ban and user ban deny even explicit capability grants',async()=>{
   for(const n of [8,9,10])await set(2,n,{[caps[0]]:true});
   await fixture('update profiles set is_blocked=true where id=$1',[uid(8)]);
   await db.pool.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[uid(9)]);
   await db.pool.query('insert into user_bans(user_id,is_active,banned_until) values($1,true,null)',[uid(10)]);
   for(const n of [8,9,10])await deny(requireCap(n,caps[0]));
   await db.pool.query("update auth.users set banned_until=now()-interval '1 hour' where id=$1",[uid(9)]);await requireCap(9,caps[0]);
  });
  await check('blocked trusted Admin cannot change overrides',async()=>{
   await fixture('update profiles set is_blocked=true where id=$1',[uid(2)]);
   await deny(set(2,4,{[caps[0]]:true}));
   await fixture('update profiles set is_blocked=false where id=$1',[uid(2)]);
  });
  await check('client direct writes and internal helper execution remain denied',async()=>{
   for(const role of ['anon','authenticated'])for(const table of ['staff_user_permissions','admin_role_permissions']){
    await deny(call(role,2,'update public.'+table+' set can_view_competitions=true'));
    await deny(call(role,2,'delete from public.'+table));
   }
   await deny(call('authenticated',2,'select famo_private.competition_actor_is_eligible()'));
   const attempted=await call('authenticated',1,'update public.profiles set staff_role=$1 where id=$2 returning id',['manager',uid(1)]);
   assert.deepEqual(attempted,[]); // Existing RLS denies by filtering the row.
   assert.equal((await db.pool.query('select staff_role from profiles where id=$1',[uid(1)])).rows[0].staff_role,null);
  });
  await check('unknown guard names and null cannot imply reward or publish authority',async()=>{
   for(const key of [null,'can_grant_rewards','can_manage_competitions OR true',''])await deny(requireCap(3,key));
  });
  await check('legacy setter outcomes remain unchanged and never reset Competition overrides',async()=>{
   await set(2,4,{[caps[0]]:true,[caps[1]]:true});
   for(const count of [7,16]){
    const query='select public.admin_update_staff_permissions($1::uuid'+',null::boolean'.repeat(count)+') as value';
    let result;
    try{result={rows:await call('authenticated',2,query,[uid(4)])};}catch(e){result={code:e.code};}
    assert.deepEqual(result,legacy[count]);
   }
   const r=await read(4);assert.equal(r[caps[0]],true);assert.equal(r[caps[1]],true);
  });
  await check('override mutation and actor audit fields roll back together',async()=>{
   const prior=(await db.pool.query('select to_jsonb(s) as value from staff_user_permissions s where user_id=$1',[uid(4)])).rows[0].value;
   const c=await db.pool.connect();
   try{
    await c.query("begin;set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid(2)]);
    await c.query('select famo_private.set_competition_staff_overrides($1,$2)',[uid(4),JSON.stringify({[caps[0]]:false})]);
    await c.query('rollback');
   }finally{c.release();}
   assert.deepEqual((await db.pool.query('select to_jsonb(s) as value from staff_user_permissions s where user_id=$1',[uid(4)])).rows[0].value,prior);
  });
  await check('concurrent partial updates preserve both independently changed capabilities',async()=>{
   await set(2,4,Object.fromEntries(caps.map(c=>[c,false])));
   await Promise.all([set(2,4,{[caps[0]]:true}),set(6,4,{[caps[1]]:true})]);
   const result=await read(4);assert.equal(result[caps[0]],true);assert.equal(result[caps[1]],true);
   assert.equal(result[caps[2]],false);assert.equal(result[caps[3]],false);
  });
  await check('Staff candidate coexists with Gift acceptance-v1 and idempotent scoring',async()=>{
   const c=await db.pool.connect();
   try{await c.query('set role postgres');await c.query(fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql','utf8'));}
   finally{await c.query('reset role');c.release();}
   const gift=await installGiftAcceptance(db);
   assert.equal(gift.patches.length,8);
   await fixture('insert into wallets(user_id,coins,gems,level,xp) values($1,1000,0,1,0),($2,0,0,1,0)',[uid(1),uid(2)]);
   await fixture("insert into gift_catalog(id,code,name_en,cost,gems_awarded,is_active,is_room_gift_enabled,chat_unlock_hours) values(1,'staff-coexistence','Synthetic Gift',10,5,true,true,2)");
   await db.pool.query("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do nothing");
   const cycle=await createAcceptanceCycle(db),key=uid(900);
   const send=()=>call('authenticated',1,'select public.send_gift_request($1,$2,$3::jsonb) as value',[key,'profile',JSON.stringify({p_gift_id:1,p_receiver_id:uid(2)})]);
   assert.equal((await send())[0].value.replayed,false);
   const canonical=(await db.pool.query('select accepted_at::text from famo_gift_acceptance.groups')).rows;
   assert.equal(canonical.length,1);assert.ok(canonical[0].accepted_at);
   assert.equal((await send())[0].value.replayed,true);
   assert.deepEqual((await db.pool.query('select accepted_at::text from famo_gift_acceptance.groups')).rows,canonical);
   for(const mode of ['sender','receiver']){
    const board=(await db.pool.query('select famo_competitions.accepted_leaderboard($1,$2,null) as value',[cycle.id,mode])).rows[0].value;
    assert.equal(board.contract_version,'gift_acceptance_v1');assert.equal(board.rows.length,1);assert.equal(board.rows[0].score,1);
   }
   assert.equal(Number((await db.pool.query('select coins from wallets where user_id=$1',[uid(1)])).rows[0].coins),990);
   await requireCap(4,caps[0]);await deny(requireCap(4,caps[2]));
   await deny(call('authenticated',4,'select famo_competitions.freeze_accepted($1)',[cycle.id]));
   fs.writeFileSync(out+'/coexistence.json',JSON.stringify({giftChangesFromExistingCandidate:gift.patches.length,functionsCheckedByGiftInstaller:gift.before.length,successfulProfileGiftUnits:1,replayUnitsAdded:0,canonicalAcceptanceRetained:true,senderScore:1,receiverScore:1,staffGuardStillEnforced:true,clientFreezeDenied:true,fixturesOnly:true},null,2)+'\n');
  });
 }finally{
  fs.writeFileSync(out+'/results.json',JSON.stringify({scope:'LOCAL real SQL authority with synthetic actors; no JWT transport or app integration',generatedAt:new Date().toISOString(),passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,checks,originalFunctionsUnchanged:installed?.originalFunctionsUnchanged,legacySetterOutcomes:legacy,productionMutations:0,staffViewModified:false,publicEndpointsAdded:0},null,2)+'\n');
  await db.stop();
 }
});

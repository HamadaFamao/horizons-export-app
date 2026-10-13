import assert from 'node:assert/strict';import fs from 'node:fs';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installTargetRehearsal} from './target-installer-rehearsal.mjs';
import {assignSettingsAdmin} from '../../server/competitions/hosted-candidate/assign-settings-admin.mjs';
const out='docs/competitions/evidence/admin-200152-preparation-2026-10-13';fs.mkdirSync(out,{recursive:true});
const checks=[];let f,failed;
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,initialCycleDate:'2030-01-07',installCompetition:installTargetRehearsal});
 const q=(s,p)=>f.db.pool.query(s,p);
 // Synthetic account only; no real UUID, email or profile is imported.
 await q("update public.profiles set profile_id=200152,staff_role='manager' where id=$1",[f.users.editor.id]);
 await q('insert into public.staff_user_permissions(user_id,can_manage_gifts,can_manage_rooms) values($1,true,false)',[f.users.editor.id]);
 const c=await f.db.pool.connect();
 try{await c.query('begin;set local role postgres');await c.query(fs.readFileSync('server/competitions/hosted-candidate/admin-settings-assignment.sql','utf8'));await c.query('commit');}finally{await c.query('rollback');c.release();}
 const operator=async()=>{const c=await f.db.pool.connect();try{
  // Fixture SUPERUSER changes only this synthetic connection's session identity.
  // The assignment code itself requires actual postgres and never forges JWT claims.
  await c.query('set session authorization postgres');return await assignSettingsAdmin(c);
 }finally{await c.query('reset session authorization');c.release();}};
 const target=async()=> (await q('select to_jsonb(s) value from public.staff_user_permissions s where user_id=$1',[f.users.editor.id])).rows[0].value;
 const otherBefore=(await q('select coalesce(jsonb_agg(to_jsonb(s) order by user_id),\'[]\') value from public.staff_user_permissions s where user_id<>$1',[f.users.editor.id])).rows[0].value;
 await check('ordinary or runtime authority cannot run the account-specific release assignment',async()=>{const c=await f.db.pool.connect();try{await c.query('set session authorization authenticated');await assert.rejects(()=>assignSettingsAdmin(c),/operator_required/);}finally{await c.query('reset session authorization');c.release();}});
 await check('database operator assignment refuses forged user-claim context',async()=>{const c=await f.db.pool.connect();try{await c.query('set session authorization postgres');await c.query("select set_config('request.jwt.claim.sub',$1,false)",[f.users.owner.id]);await assert.rejects(()=>assignSettingsAdmin(c),/no_impersonation/);}finally{await c.query("select set_config('request.jwt.claim.sub','',false)");await c.query('reset session authorization');c.release();}});
 await check('non-manager, blocked and Auth-banned targets receive no assignment',async()=>{
  for(const [change,undo] of [["update profiles set staff_role='moderator' where id=$1","update profiles set staff_role='manager' where id=$1"],["update profiles set is_blocked=true where id=$1","update profiles set is_blocked=false where id=$1"],["update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1","update auth.users set banned_until=null where id=$1"]]){
   await q(change,[f.users.editor.id]);await assert.rejects(operator,/target_ineligible/);await q(undo,[f.users.editor.id]);
  }
  assert.equal((await q('select count(*)::int n from famo_competition_admin.settings_assignments')).rows[0].n,0);
 });
 await check('receipt failure rolls back the permission write atomically',async()=>{
  await q("create function famo_competition_admin.test_fail_receipt() returns trigger language plpgsql as $$begin raise exception 'injected_receipt_failure';end$$;create trigger test_fail_receipt before insert on famo_competition_admin.settings_assignments for each row execute function famo_competition_admin.test_fail_receipt()");
  const before=await target();await assert.rejects(operator,/injected_receipt_failure/);assert.deepEqual(await target(),before);
  await q('drop trigger test_fail_receipt on famo_competition_admin.settings_assignments;drop function famo_competition_admin.test_fail_receipt()');
 });
 await check('only synthetic 200152 receives view/manage; unrelated Staff permissions remain identical',async()=>{
  const r=await operator();assert.equal(r.alreadyApplied,false);assert.deepEqual(r.permissions,{can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:false,can_review_competition_results:false});
  const a=await target();assert.equal(a.can_manage_gifts,true);assert.equal(a.can_manage_rooms,false);assert.equal(a.updated_by,null);
  assert.deepEqual((await q('select coalesce(jsonb_agg(to_jsonb(s) order by user_id),\'[]\') value from public.staff_user_permissions s where user_id<>$1',[f.users.editor.id])).rows[0].value,otherBefore);
 });
 await check('lost-response retry is a no-op with the same durable receipt and timestamp',async()=>{const before=await target(),receipt=(await q('select * from famo_competition_admin.settings_assignments')).rows;assert.equal((await operator()).alreadyApplied,true);assert.deepEqual(await target(),before);assert.deepEqual((await q('select * from famo_competition_admin.settings_assignments')).rows,receipt);});
 await check('retry never restores a withdrawn capability',async()=>{await f.setPermission('editor',{can_manage_competitions:false});await assert.rejects(operator,/revoked_or_changed/);assert.equal((await target()).can_manage_competitions,false);});
 await check('reusing the same FAMO ID for a different identity cannot reuse its assignment receipt',async()=>{
  await q('update profiles set profile_id=9200152 where id=$1',[f.users.editor.id]);
  await q("update profiles set profile_id=200152,staff_role='manager' where id=$1",[f.users.viewer.id]);
  await q('insert into staff_user_permissions(user_id) values($1)',[f.users.viewer.id]);
  await assert.rejects(operator,/identity_conflict/);
  assert.equal((await q('select can_view_competitions from staff_user_permissions where user_id=$1',[f.users.viewer.id])).rows[0].can_view_competitions,null);
 });
 await check('receipt and assignment are inaccessible to client and runtime roles; no launch or rewards',async()=>{
  for(const role of ['anon','authenticated','service_role','famo_competition_admin_login'])assert.equal((await q("select has_table_privilege($1,'famo_competition_admin.settings_assignments','SELECT,INSERT,UPDATE,DELETE') allowed",[role])).rows[0].allowed,false);
  for(const sql of ["select count(*)::int n from famo_competitions.cycles where state<>'draft'",'select count(*)::int n from famo_competition_rewards.receipts','select count(*)::int n from famo_competition_machine.delegations'])assert.equal((await q(sql)).rows[0].n,0);
 });
}catch(e){failed=e;console.error(e);}finally{await f?.stop();fs.writeFileSync(out+'/local-results.json',JSON.stringify({localOnly:true,syntheticAccount:true,productionMutation:false,checks,passed:checks.length,failed:failed?.message??null},null,2));if(failed)process.exitCode=1;}

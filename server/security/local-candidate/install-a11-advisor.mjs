// Local-only hardening of the archived A11 composition. No app import/deploy hook.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export const pinnedA11Functions=['auto_generate_agent_code_on_update','block_referred_by_changes','give_referral_rewards','profiles_tsv_update','set_referral_code','is_staff_member'];
const sorted=x=>x===null?null:[...x].sort();
const viewSQL="select c.relname name,pg_get_viewdef(c.oid,true) definition,c.relacl::text[] acl,c.reloptions options,pg_get_userbyid(c.relowner) owner from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v' order by c.relname";
export async function installA11AdvisorFixes(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local lock_timeout='3s';set local statement_timeout='15s';set local role postgres");
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows[0].value,views=(await c.query(viewSQL)).rows;
  const catalog=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-catalog.json',import.meta.url)));
  const support=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-support.json',import.meta.url)));
  for(const n of [...pinnedA11Functions,'next_profile_id']){
   const old=catalog.functions.find(f=>f.signature===n+'()'),actual=before.find(f=>f.schema==='public'&&f.name===n);
   assert.equal(actual.definition_md5,old.body_md5,n+' predecessor body');assert.equal(actual.owner,old.owner);
   assert.deepEqual(actual.config,old.config);assert.equal(actual.security_definer,old.definer);
   const acl=(await c.query('select proacl::text[] acl from pg_proc where oid=$1::regprocedure',[n+'()'])).rows[0].acl;
   assert.deepEqual(sorted(acl),sorted(old.acl),n+' predecessor ACL');
  }
  const oldView=support.types.views.find(v=>v.name==='v_staff_users'),actualView=views.find(v=>v.name===oldView.name);
  assert.equal(actualView.definition.trim(),oldView.definition.trim(),'staff view predecessor');
  assert.deepEqual(sorted(actualView.acl),sorted(oldView.acl));assert.deepEqual(actualView.options,oldView.options);assert.equal(actualView.owner,oldView.owner);
  const counter=catalog.relations.find(t=>t.schema==='public'&&t.name==='counters');
  const actualCounter=(await c.query("select relacl::text[] acl,relrowsecurity rls,relforcerowsecurity force,pg_get_userbyid(relowner) owner from pg_class where oid='public.counters'::regclass")).rows[0];
  for(const k of ['rls','force','owner'])assert.equal(actualCounter[k],counter[k]);assert.deepEqual(sorted(actualCounter.acl),sorted(counter.acl));
  assert.equal((await c.query("select count(*)::int n from pg_policy where polrelid='public.counters'::regclass")).rows[0].n,0);
  for(const r of ['anon','authenticated'])assert.equal((await c.query("select has_schema_privilege($1,'public','CREATE') allowed",[r])).rows[0].allowed,false,'trusted public schema');
  await c.query(fs.readFileSync(new URL('./20261013000939_a11_quality_advisor_local_candidate.sql',import.meta.url),'utf8'));
  const after=(await c.query(functionSnapshotSQL)).rows,afterAuthority=(await c.query(existingAuthoritySQL)).rows[0].value,afterViews=(await c.query(viewSQL)).rows;
  assert.equal(after.length,before.length);
  for(const old of before){
   const now=after.find(f=>f.schema===old.schema&&f.name===old.name&&f.arguments===old.arguments);
   if(old.schema==='public'&&pinnedA11Functions.includes(old.name)){
    for(const k of ['owner','acl','security_definer','arguments'])assert.deepEqual(now[k],old[k]);
    assert.deepEqual(now.config,['search_path=pg_catalog, public, pg_temp']);
    assert.equal(now.definition.replace(" SET search_path TO 'pg_catalog', 'public', 'pg_temp'\n",''),old.definition);
   }else if(old.schema==='public'&&old.name==='next_profile_id'){
    assert.equal(now.definition,old.definition);assert.equal(now.acl,'{postgres=X/postgres,service_role=X/postgres}');
   }else assert.deepEqual(now,old);
  }
  assert.deepEqual(afterAuthority.policies,authority.policies);assert.deepEqual(afterAuthority.triggers,authority.triggers);
  const unchanged=rs=>rs.filter(r=>!(r[0]==='public'&&['counters','v_staff_users'].includes(r[1])));
  assert.deepEqual(unchanged(afterAuthority.relations),unchanged(authority.relations));
  for(const v of views)if(v.name!=='v_staff_users')assert.deepEqual(afterViews.find(n=>n.name===v.name),v);
  const staff=afterViews.find(v=>v.name==='v_staff_users');
  assert.deepEqual(staff.options,['security_barrier=true']);assert.deepEqual(sorted(staff.acl),sorted(['postgres=arwdDxtm/postgres','service_role=arwdDxtm/postgres','authenticated=r/postgres']));
  const closed=(await c.query("select relrowsecurity rls,relacl::text[] acl from pg_class where oid='public.counters'::regclass")).rows[0];
  assert.equal(closed.rls,true);assert.deepEqual(sorted(closed.acl),sorted(['postgres=arwdDxtm/postgres','service_role=arwdDxtm/postgres']));
  await c.query('commit');
  return {pinnedFunctions:pinnedA11Functions,restrictedView:'public.v_staff_users',closedLegacyAllocator:['public.counters','public.next_profile_id()'],
   preserved:{functionBodies:668,unmodifiedFunctions:661,otherViews:views.length-1,policies:true,triggers:true,profileColumnGrants:true},localOnly:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

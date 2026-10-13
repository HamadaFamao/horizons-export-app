// Local-only reviewed view hardening. No production importer.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export const viewScope=JSON.parse(fs.readFileSync(new URL('./view-disclosure-scope.json',import.meta.url)));
export const viewSnapshotSQL="select c.relname name,pg_get_viewdef(c.oid,true) definition,c.relacl::text[] acl,c.reloptions options,pg_get_userbyid(c.relowner) owner from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v' order by c.relname";
const columnSQL="select n.nspname schema,c.relname,a.attname,a.atttypid,a.attnum,a.attacl::text acl from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and a.attnum>0 and not a.attisdropped order by n.nspname,c.relname,a.attnum";
const sorted=x=>x===null?null:[...x].sort();
export async function installViewDisclosureFixes(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect(),changed=new Set([...viewScope.invoker,...viewScope.owner]);
 try{
  await c.query("begin;set local lock_timeout='3s';set local statement_timeout='30s';set local role postgres");
  const views=(await c.query(viewSnapshotSQL)).rows,functions=(await c.query(functionSnapshotSQL)).rows,columns=(await c.query(columnSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows[0].value;
  const source=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-support.json',import.meta.url))).types.views;
  for(const name of changed){
   const before=views.find(v=>v.name===name),expected=source.find(v=>v.name===name);assert.ok(before&&expected);
   assert.equal(before.definition.trim(),expected.definition.trim(),name+' predecessor definition');
   assert.equal(before.owner,expected.owner);assert.deepEqual(sorted(before.acl),sorted(expected.acl));assert.deepEqual(sorted(before.options),sorted(expected.options));
  }
  const table=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-catalog.json',import.meta.url))).relations.find(r=>r.schema==='public'&&r.name==='live_room_gift_events');
  const oldTable=(await c.query("select relacl::text[] acl,relrowsecurity rls,relforcerowsecurity force,pg_get_userbyid(relowner) owner from pg_class where oid='public.live_room_gift_events'::regclass")).rows[0];
  for(const k of ['rls','force','owner'])assert.equal(oldTable[k],table[k]);assert.deepEqual(sorted(oldTable.acl),sorted(table.acl));
  assert.deepEqual((await c.query("select to_jsonb(p) value from pg_policies p where schemaname='public' and tablename='live_room_gift_events' order by policyname")).rows.map(r=>r.value),[...table.policies].sort((a,b)=>a.policyname.localeCompare(b.policyname)));
  await c.query(fs.readFileSync(new URL('./20261013005947_view_disclosure_local_candidate.sql',import.meta.url),'utf8'));
  const after=(await c.query(viewSnapshotSQL)).rows,afterAuthority=(await c.query(existingAuthoritySQL)).rows[0].value;
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,functions,'all existing function definitions/authority preserved');
  assert.deepEqual((await c.query(columnSQL)).rows,columns,'column schema and grants preserved');
  assert.deepEqual(afterAuthority.triggers,authority.triggers);
  assert.deepEqual(afterAuthority.policies.filter(p=>p.polname!=='competition_room_gift_history_admission'),authority.policies);
  const keep=rows=>rows.filter(r=>!(r[0]==='public'&&(changed.has(r[1])||r[1]==='live_room_gift_events')));
  assert.deepEqual(keep(afterAuthority.relations),keep(authority.relations));
  for(const v of views)if(!changed.has(v.name))assert.deepEqual(after.find(n=>n.name===v.name),v);
  for(const name of changed){
   const v=after.find(x=>x.name===name);
   assert.equal(v.owner,'postgres');assert.ok(v.options.includes('security_barrier=true'));
   assert.ok(v.options.includes('security_invoker='+viewScope.invoker.includes(name)));
   assert.deepEqual(sorted(v.acl),sorted(['postgres=arwdDxtm/postgres','service_role=arwdDxtm/postgres','authenticated=r/postgres',...(viewScope.publicRead.includes(name)?['anon=r/postgres']:[])]));
  }
  const policy=(await c.query("select * from pg_policies where schemaname='public' and policyname='competition_room_gift_history_admission'")).rows[0];
  assert.equal(policy.permissive,'RESTRICTIVE');assert.equal(policy.cmd,'SELECT');assert.equal(policy.qual,'room_admission_access(room_id)');
  await c.query('commit');
  return {localOnly:true,viewsChanged:changed.size,invokerViews:viewScope.invoker,guardedOwnerViews:viewScope.owner,addedPolicy:policy.policyname,
   preserved:{functions:functions.length,columns:columns.length,otherViews:views.length-changed.size,allTriggers:true,existingPolicies:true},views:after};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

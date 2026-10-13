import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export async function installApprovedGiftActivity(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows[0].value;
  const archived=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-support.json',import.meta.url))).functions;
  for(const signature of ['famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid)','send_gift_request(uuid,text,jsonb)','famo_private.legacy_gift_request(uuid,text,jsonb)']){
   const expected=archived.find(f=>f.signature===signature);assert.ok(expected);
   const now=(await c.query('select pg_get_functiondef($1::regprocedure) body,proacl::text[] acl,pg_get_userbyid(proowner) owner from pg_proc where oid=$1::regprocedure',[signature])).rows[0];
   assert.equal(now.body,expected.body,'trusted Gift predecessor drift '+signature);assert.deepEqual(now.acl,expected.acl);assert.equal(now.owner,expected.owner);
  }
  for(const table of ['public.sent_gifts','public.live_room_gift_events','famo_private.broadcast_gift_events'])for(const role of ['anon','authenticated']){
   const p=(await c.query("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE') or has_any_column_privilege($1,$2,'INSERT,UPDATE') can_write",[role,table])).rows[0];assert.equal(p.can_write,false,'trusted source client writer drift '+table);
  }
  const admission=(await c.query("select qual from pg_policies where policyname='competition_room_gift_history_admission' and schemaname='public'")).rows;
  assert.deepEqual(admission,[{qual:'room_admission_access(room_id)'}],'previous admitted-only Gift policy required');
  assert.ok((await c.query("select to_regprocedure('famo_identity.can_disclose(uuid)') f")).rows[0].f,'accepted identity source required');
  await c.query(fs.readFileSync(new URL('./20261013013924_approved_gift_activity_local_candidate.sql',import.meta.url),'utf8'));
  const after=(await c.query(functionSnapshotSQL)).rows;
  assert.deepEqual(after.filter(f=>!String(f.signature||f.name||'').includes('read_approved_gift_activity')),before);
  const next=(await c.query(existingAuthoritySQL)).rows[0].value;
  assert.deepEqual(next.relations.filter(r=>!(r[0]==='public'&&r[1]==='approved_gift_activity')),authority.relations);
  assert.deepEqual(next.policies.filter(p=>!['approved_room_gift_session','approved_activity_read'].includes(p.polname)),authority.policies);
  assert.deepEqual(next.triggers.filter(t=>!['approved_room_gift_capture','approved_broadcast_gift_capture'].includes(t[2])),authority.triggers);
  await c.query('commit');
  return {existingFunctionsPreserved:before.length,admissionPolicyPreserved:true,source:'trusted canonical room/broadcast rows',cutoffAuthorityUnchanged:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

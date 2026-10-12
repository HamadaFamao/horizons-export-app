import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export async function installQualityWizard(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local statement_timeout='10s'");
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows;
  const sql="select oid,pg_get_functiondef(oid) def,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by oid";
  const identity=(await c.query(sql)).rows;
  assert.ok(identity.some(x=>x.def.includes('has_current_private_avatar')));
  await c.query(fs.readFileSync(new URL('./20261012223658_private_quality_wizard_owner_read_local_candidate.sql',import.meta.url),'utf8'));
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,before);
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows,authority);
  const after=(await c.query(sql)).rows;
  assert.deepEqual(after.filter(x=>identity.some(y=>y.oid===x.oid)),identity);
  const added=after.filter(x=>!identity.some(y=>y.oid===x.oid));assert.equal(added.length,1);
  assert.equal(added[0].acl,'{postgres=X/postgres,famo_identity_host=X/postgres}');
  await c.query('commit');return {existingFunctionsUnchanged:before.length,identityFunctionsUnchanged:identity.length,policiesUnchanged:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

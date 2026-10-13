// Explicit loopback install; predecessor definitions/ACLs must match the archived authority.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from './install-gift-acceptance.mjs';
const sort=a=>a===null?null:[...a].sort();
export async function installCompetitionRewards(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows[0].value;
  const archive=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/a11-archive/cloud-support.json',import.meta.url)));
  const proof=[];
  for(const signature of ['activate_vip_plan(uuid,integer,integer)','guard_profile_vip_authority()','is_admin(uuid)','add_reward(uuid,integer,integer,text,jsonb)','ensure_wallet(uuid)']){
   const expected=archive.functions.find(f=>f.signature===signature);
   const actual=(await c.query('select pg_get_functiondef(oid) body,proacl::text[] acl,pg_get_userbyid(proowner) owner from pg_proc where oid=$1::regprocedure',[signature])).rows[0];
   assert.equal(actual.body,expected.body,signature+' body');assert.deepEqual(sort(actual.acl),sort(expected.acl),signature+' ACL');assert.equal(actual.owner,expected.owner);
   proof.push({signature,bodyUnchanged:true,aclUnchanged:true});
  }
  assert.ok((await c.query("select to_regprocedure('famo_private.require_competition_permission(text)') p")).rows[0].p);
  assert.ok((await c.query("select to_regclass('famo_competitions.accepted_results') p")).rows[0].p);
  await c.query(fs.readFileSync(new URL('./20261013044135_competition_reward_execution_local_candidate.sql',import.meta.url),'utf8'));
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,before,'No pre-existing Gift/Staff/VIP/Security function change');
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows[0].value,authority,'No pre-existing authority change');
  await c.query('commit');return {localOnly:true,existingFunctionsPreserved:before.length,existingAuthorityPreserved:true,proof};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

import fs from 'node:fs';
import assert from 'node:assert/strict';
import {existingAuthoritySQL} from './install-gift-acceptance.mjs';
export const workerPredecessorsSQL=`select n.nspname schema,p.oid::regprocedure::text identity,
 pg_get_functiondef(p.oid) definition,pg_get_userbyid(p.proowner) owner,p.proacl::text acl
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='public' or n.nspname like 'famo_%') and p.prokind='f'
 order by n.nspname,p.oid::regprocedure::text`;
export async function installCompetitionWorker(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  // Fail before writes unless the verified operations/rewards predecessor exists.
  assert.equal((await c.query("select to_regprocedure('famo_competition_ops.grant_reward(uuid,uuid,uuid,uuid)') is not null ok")).rows[0].ok,true);
  const before=(await c.query(workerPredecessorsSQL)).rows,rights=(await c.query(existingAuthoritySQL)).rows[0].value;
  await c.query(fs.readFileSync(new URL('./20261013125705_competition_session_worker_local_candidate.sql',import.meta.url),'utf8'));
  const after=(await c.query(workerPredecessorsSQL)).rows;
  assert.deepEqual(after.filter(x=>x.schema!=='famo_competition_worker'),before,'Existing functions/owners/ACLs unchanged');
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows[0].value,rights,'Existing authority unchanged');
  await c.query('commit');return {existingFunctionsPreserved:before.length,existingAuthorityPreserved:true,newSchema:'famo_competition_worker',newRoles:0,replacedFunctions:0};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

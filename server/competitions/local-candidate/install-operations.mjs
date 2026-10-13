// LOCAL only. The only replaced predecessor is the Competition cycle transition guard.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from './install-gift-acceptance.mjs';
export async function installCompetitionOperations(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  const before=(await c.query(functionSnapshotSQL)).rows,rights=(await c.query(existingAuthoritySQL)).rows[0].value;
  const guard=(await c.query("select pg_get_functiondef(oid) definition,prosrc,proacl::text acl,pg_get_userbyid(proowner) owner from pg_proc where oid='famo_competitions.guard_cycle()'::regprocedure")).rows[0];
  const foundation=fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql','utf8');
  const expected=foundation.match(/create function famo_competitions.guard_cycle\(\)[\s\S]*?as \$\$([\s\S]*?)\$\$;/)[1];
  assert.equal(guard.prosrc.replace(/\r\n/g,'\n'),expected.replace(/\r\n/g,'\n'),'Competition guard predecessor drift');
  await c.query(fs.readFileSync(new URL('./20261013071726_competition_admin_operations_local_candidate.sql',import.meta.url),'utf8'));
  let patched=guard.definition.replace(/\r\n/g,'\n');
  for(const [from,to] of [
   ["-- Publication must be wired through approved Gift/Staff/reward authority first.\n    raise exception 'competition_authority_not_integrated';",
    "perform famo_competition_ops.check_publication(old.id,old.revision);"],
   ["if new.state='settled' then raise exception 'competition_grant_adapter_not_implemented'; end if;",
    "if new.state='settled' then perform famo_competition_ops.check_completion(old.id); end if;"]
  ]){
   assert.equal(patched.split(from).length,2,'Exact transition gate anchor required');patched=patched.replace(from,to);
  }
  await c.query(patched);
  const after=(await c.query("select proacl::text acl,pg_get_userbyid(proowner) owner from pg_proc where oid='famo_competitions.guard_cycle()'::regprocedure")).rows[0];
  assert.deepEqual(after,{acl:guard.acl,owner:guard.owner});
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,before,'Gift/VIP/Staff/Security definitions unchanged');
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows[0].value,rights,'Existing public authority unchanged');
  await c.query('commit');return {existingFunctionsPreserved:before.length,existingAuthorityPreserved:true,changed:['famo_competitions.guard_cycle(): scheduled + settled gates'],newSchema:'famo_competition_ops'};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

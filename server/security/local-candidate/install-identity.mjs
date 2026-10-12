import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export async function installIdentitySource(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres');
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows;
  const expected=JSON.parse(fs.readFileSync('tests/security-phase4/readers-predecessors.json','utf8')).snapshot;
  for(const name of ['famo_private.connections_allowed(uuid,uuid)','famo_private.connections_mutual(uuid,uuid)','famo_private.quality_can_read_profile(uuid)']){
   const actual=(await c.query('select pg_get_functiondef($1::regprocedure) definition,proacl::text acl from pg_proc where oid=$1::regprocedure',[name])).rows[0];
   const prior=expected.find(f=>f.name===name);assert.equal(actual.definition,prior.definition);assert.equal(actual.acl,prior.acl);
  }
  await c.query(fs.readFileSync(new URL('./20261012210612_competition_identity_local_candidate.sql',import.meta.url),'utf8'));
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,before);
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows,authority);
  const catalog=(await c.query(`select p.proname,p.prosecdef,p.proconfig,p.proacl::text acl,pg_get_userbyid(p.proowner) owner
   from pg_proc p where p.pronamespace='famo_identity'::regnamespace order by p.proname`)).rows;
  for(const f of catalog){assert.equal(f.prosecdef,true);assert.deepEqual(f.proconfig,['search_path=""']);assert.equal(f.owner,'postgres');
   assert.ok(!f.acl.includes('anon=')&&!f.acl.includes('authenticated=')&&!f.acl.includes('service_role=')&&!f.acl.includes('{='));
  }
  await c.query('commit');return {existingFunctionsUnchanged:before.length,existingAuthorityUnchanged:true,catalog};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

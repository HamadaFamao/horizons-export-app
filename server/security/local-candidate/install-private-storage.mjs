import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export async function installPrivateStorage(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres');
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows;
  const identities=(await c.query("select oid,pg_get_functiondef(oid) definition,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by oid")).rows;
  await c.query(fs.readFileSync(new URL('./20261012213031_competition_private_storage_local_candidate.sql',import.meta.url),'utf8'));
  assert.deepEqual((await c.query(functionSnapshotSQL)).rows,before);
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows,authority);
  for(const old of identities){const now=(await c.query('select oid,pg_get_functiondef(oid) definition,proacl::text acl from pg_proc where oid=$1',[old.oid])).rows[0];assert.deepEqual(now,old);}
  const catalog=(await c.query("select proname,prosecdef,proconfig,proacl::text acl from pg_proc where pronamespace='famo_identity'::regnamespace order by proname")).rows;
  for(const f of catalog){assert.equal(f.prosecdef,true);assert.deepEqual(f.proconfig,['search_path=""']);assert.ok(!/(?:anon|authenticated|service_role)=/.test(f.acl)&&!f.acl.includes('{=')&&!f.acl.includes(',='));}
  await c.query('commit');return {existingFunctionsUnchanged:before.length,existingIdentityFunctionsUnchanged:identities.length,catalog};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

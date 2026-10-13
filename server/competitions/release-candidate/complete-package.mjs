// LOCAL ONLY. Complete SQL, exact archived baseline, no installer-time patches or fixture rows.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {sha256} from './package.mjs';
import {fingerprint} from './catalog.mjs';
const root=new URL('./',import.meta.url);
export async function installCompletePackage(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const manifest=JSON.parse(fs.readFileSync(new URL('complete-manifest.json',root)));
 const sql=manifest.migrations.map(m=>{assert.match(m.file,/^\d{14}_[a-z_]+\.sql$/);const s=fs.readFileSync(new URL(m.file,root),'utf8');assert.equal(sha256(s),m.sha256,'complete_file_hash_mismatch');return s;});
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local search_path=public;set local lock_timeout='3s'");
  const before=await fingerprint(c);if(before===manifest.after){await c.query('rollback');return {alreadyInstalled:true};}
  assert.equal(before,manifest.before,'complete_predecessor_drift');
  for(const s of sql)await c.query(s);
  assert.equal(await fingerprint(c),manifest.after,'complete_postcondition_drift');await c.query('commit');
  return {localOnly:true,alreadyInstalled:false,migrations:manifest.migrations,before,after:manifest.after};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

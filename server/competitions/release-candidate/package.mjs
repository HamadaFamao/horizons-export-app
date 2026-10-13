import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fingerprint} from './catalog.mjs';
const root=new URL('./',import.meta.url);
export const sha256=s=>createHash('sha256').update(s).digest('hex');
export async function installReleasePackage(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const manifest=JSON.parse(fs.readFileSync(new URL('manifest.json',root)));
 const files=manifest.migrations.map(m=>{
  assert.match(m.file,/^\d{14}_[a-z_]+\.sql$/);
  const text=fs.readFileSync(new URL(m.file,root),'utf8');assert.equal(sha256(text),m.sha256,'release_file_hash_mismatch');return text;
 });
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres;set local search_path=public;set local lock_timeout=\'3s\'');
  const initial=await fingerprint(c);
  if(initial===manifest.after){await c.query('rollback');return {alreadyInstalled:true};}
  assert.equal(initial,manifest.before,'competition_release_predecessor_drift');
  // Both complete migrations apply in one transaction. No install-time string patching.
  for(const text of files)await c.query(text);
  assert.equal(await fingerprint(c),manifest.after,'competition_release_postcondition_drift');
  await c.query('commit');
  return {localOnly:true,alreadyInstalled:false,migrations:manifest.migrations.map(m=>m.file),before:manifest.before,after:manifest.after};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

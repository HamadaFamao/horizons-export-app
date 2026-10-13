// Local additive candidate. Never accepts a Cloud URL or a different predecessor.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {fingerprint} from '../../competitions/release-candidate/catalog.mjs';
export async function installManagementSession(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const root=new URL('./',import.meta.url),manifest=JSON.parse(fs.readFileSync(new URL('management-session-manifest.json',root)));
 assert.match(manifest.file,/^\d{14}_[a-z_]+\.sql$/);const sql=fs.readFileSync(new URL(manifest.file,root),'utf8');
 assert.equal(createHash('sha256').update(sql).digest('hex'),manifest.sha256,'management_session_file_drift');
 const c=await db.pool.connect();try{
  await c.query("begin;set local role postgres;set local search_path=public;set local lock_timeout='3s'");
  const before=await fingerprint(c);if(before===manifest.after){await c.query('rollback');return {alreadyInstalled:true};}
  assert.equal(before,manifest.before,'management_session_predecessor_drift');
  await c.query(sql);assert.equal(await fingerprint(c),manifest.after,'management_session_postcondition_drift');
  await c.query('commit');return {localOnly:true,alreadyInstalled:false,before,after:manifest.after,views:manifest.views};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

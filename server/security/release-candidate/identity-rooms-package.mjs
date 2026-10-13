// Local additive candidate, after complete Competition + Management. No Cloud URL support.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {sha256} from '../../competitions/release-candidate/package.mjs';
import {fingerprint} from '../../competitions/release-candidate/catalog.mjs';
export async function installIdentityRoomsPackage(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const root=new URL('./',import.meta.url),manifest=JSON.parse(fs.readFileSync(new URL('identity-rooms-manifest.json',root)));
 assert.equal(manifest.localOnly,true);assert.match(manifest.file,/^\d{14}_[a-z_]+\.sql$/);
 const bytes=fs.readFileSync(new URL(manifest.file,root));assert.equal(sha256(bytes),manifest.sha256,'identity_rooms_file_drift');
 const c=await db.pool.connect();try{
  await c.query("begin;set local role postgres;set local search_path=public;set local lock_timeout='3s'");
  const before=await fingerprint(c);
  if(before!==manifest.after){
   assert.equal(before,manifest.before,'identity_rooms_predecessor_drift');await c.query(bytes.toString('utf8'));
   assert.equal(await fingerprint(c),manifest.after,'identity_rooms_postcondition_drift');
  }
  // Catalog fingerprints deliberately exclude rows; validate the only package-owned data too.
  const ids=(await c.query('select id from famo_room_stream.emoji_catalog order by id')).rows.map(x=>x.id);
  assert.deepEqual(ids,[...manifest.emojiIds].sort(),'identity_rooms_emoji_catalog_drift');
  if(before===manifest.after){await c.query('rollback');return {alreadyInstalled:true};}
  await c.query('commit');return {localOnly:true,alreadyInstalled:false,before,after:manifest.after,existingFunctionsPreserved:manifest.existingFunctionsPreserved};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

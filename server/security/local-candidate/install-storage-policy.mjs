import fs from 'node:fs';
import assert from 'node:assert/strict';
export async function installLocalStoragePolicy(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 await db.pool.query(fs.readFileSync(new URL('./20261012214639_competition_private_bucket_local_candidate.sql',import.meta.url),'utf8'));
 const role=(await db.pool.query("select rolcanlogin,rolsuper,rolbypassrls from pg_roles where rolname='famo_media_worker'")).rows[0];
 assert.deepEqual(role,{rolcanlogin:false,rolsuper:false,rolbypassrls:false});
 const rows=(await db.pool.query("select relrowsecurity from pg_class where oid='storage.objects'::regclass")).rows;
 assert.equal(rows[0].relrowsecurity,true);
 return {workerRole:role,objectsRLS:true};
}

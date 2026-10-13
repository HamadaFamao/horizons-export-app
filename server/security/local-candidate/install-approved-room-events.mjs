import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
export async function installApprovedRoomEvents(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  const before=(await c.query(functionSnapshotSQL)).rows;
  assert.ok((await c.query("select to_regprocedure('famo_activity.session_ok()') p")).rows[0].p);
  await c.query(fs.readFileSync(new URL('./20261013022647_approved_room_events_local_candidate.sql',import.meta.url),'utf8'));
  const emoji=fs.readFileSync(new URL('../../../src/lib/roomEmojis.js',import.meta.url),'utf8');
  const ids=[...emoji.matchAll(/id: "([^"]+)"/g)].map(m=>m[1]);
  assert.ok(ids.length>30);
  await c.query('insert into famo_room_stream.emoji_catalog(id) select unnest($1::text[])',[ids]);
  const after=(await c.query(functionSnapshotSQL)).rows;
  assert.deepEqual(after.filter(f=>!String(f.signature||f.name||'').match(/read_approved_room_events|approved_room_access|approved_room_command|approved_trivia_counts/)),before);
  await c.query('commit');return {existingFunctionsPreserved:before.length,emojiCatalogSize:ids.length};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

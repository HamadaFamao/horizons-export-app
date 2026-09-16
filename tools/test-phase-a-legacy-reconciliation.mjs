import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
process.on('uncaughtException',e=>{console.error(e.message,e.detail||'');process.exit(1);});
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json','utf8'));
const metadata=JSON.parse(fs.readFileSync('docs/security-review/phase-a/schema-metadata-before.json','utf8').replace(/^\uFEFF/,''));
const sql=fs.readFileSync('docs/security-review/phase-a/reconcile-four-zero-obligation-sessions.sql','utf8');
const ids=['38413cb4-33ca-4da9-949e-3a1679df16a8','7ac3ba40-7d24-4df6-a7af-c09dcb341d9d','29f4dc63-0352-4422-b635-e006757cbf65','3ba53859-0b22-4593-919e-7c42367715fe','1a56cca5-06d5-4ec1-9689-150952ebb112'];
async function fixture(){
 const db=new PGlite();
 for(const name of ['audit_log','wallet_events',...['trivia','ludo','race'].flatMap(g=>['room_'+g+'_sessions','room_'+g+'_players'])]){
  const t=catalog.tables.find(t=>t.schema==='public'&&t.name===name);
  for(const c of t.columns){const match=c.default?.match(/nextval\('([^']+)'/);if(match)await db.exec(`create sequence if not exists ${match[1]}`);}
  const cols=t.columns.map(c=>{const identity=metadata.identities.find(m=>m.schema==='public'&&m.table===name&&m.column===c.name)?.identity;return `"${c.name}" ${c.type}${identity?' generated '+identity+' as identity':c.default?' default '+c.default:''}${c.notnull?' not null':''}`;});
  // This bounded SQL unit test keeps real CHECK/PK constraints, no unrelated FKs.
  await db.exec(`create table ${name}(${[...cols,...t.constraints.filter(c=>c.type!=='f').map(c=>c.definition)].join(',')})`);
 }
 for(let i=0;i<ids.length;i++){
  const game=i===0?'trivia':i<3?'ludo':'race';
  await db.query(`insert into room_${game}_sessions(id,room_id,created_by,max_players,entry_cost,status) values($1,$2,$2,2,$3,$4)`,[ids[i],ids[0],i===0?0:100,i===0?'active':'waiting']);
 }
 await db.query('insert into room_trivia_players(session_id,user_id,seat_number) values($1,$1,1)',[ids[0]]);
 await db.query("insert into room_race_players(session_id,user_id,seat_number,color) values($1,$1,1,'red')",[ids[4]]);
 return db;
}
const db=await fixture();await db.exec(sql);await db.exec(sql);
assert.equal((await db.query('select count(*)::int n from audit_log')).rows[0].n,4);
assert.equal((await db.query('select count(*)::int n from wallet_events')).rows[0].n,0);
assert.equal((await db.query('select status from room_race_sessions where id=$1',[ids[4]])).rows[0].status,'waiting');
assert.equal((await db.query('select count(*)::int n from room_race_players')).rows[0].n,1);
console.log('PASS four lifecycle transitions; retry writes no extra audit; funded ambiguous session and players untouched; no financial event');
await db.close();
const changed=await fixture();await changed.query("update room_ludo_sessions set status='playing' where id=$1",[ids[2]]);
await assert.rejects(()=>changed.exec(sql),/legacy_session_changed_review_required/);await changed.exec('rollback');
assert.equal((await changed.query('select count(*)::int n from audit_log')).rows[0].n,0);
assert.equal((await changed.query('select status from room_trivia_sessions')).rows[0].status,'active');
console.log('PASS changed evidence aborts whole reconciliation and rolls back earlier lifecycle/audit writes');
await changed.close();

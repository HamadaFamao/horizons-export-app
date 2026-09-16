import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// Narrow regression for the approved team resignation correction. This is not
// certification of Ludo authorization, direct table writes or its other RPCs.
const db = new PGlite();
const catalog = JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const functions = JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
for (const t of catalog.tables.filter(t => ['wallets','room_ludo_sessions','room_ludo_players'].includes(t.name))) {
  await db.exec(`create table public.${t.name}(${[
    ...t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`),
    ...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`),
  ].join(',')})`);
}
for (const name of ['_ludo_next_player_clockwise','finish_ludo_team_game','resign_ludo_game']) await db.exec(functions.find(f=>f.name===name).definition);
for(let n=1;n<=4;n++)await db.query('insert into wallets(user_id,coins) values($1,1000)',[id(n)]);
const fixture = async (n, team=true) => {
  await db.query("insert into room_ludo_sessions(id,max_players,entry_cost,status,team_mode,current_turn_user_id) values($1,4,100,'playing',$2,$3)",[id(n),team,id(1)]);
  for(let seat=1;seat<=4;seat++)await db.query('insert into room_ludo_players(session_id,user_id,seat_number,color) values($1,$2,$3,$4)',[id(n),id(seat),seat,['red','blue','green','yellow'][seat-1]]);
};
const resign = async(n,player)=>(await db.query('select resign_ludo_game($1,$2) result',[id(n),id(player)])).rows[0].result;
const state = async n=>(await db.query('select * from room_ludo_sessions where id=$1',[id(n)])).rows[0];
const balances = async()=>(await db.query('select user_id,coins from wallets order by user_id')).rows;
await fixture(10);
assert.equal((await resign(10,1)).game_ended,true);
assert.equal((await state(10)).winner_id,null);
console.log('CONFIRMED original regression: one resignation ends a team game without a winner.');

await db.exec(fs.readFileSync('supabase/migrations/20260915195144_phase_a_ludo_team_resignation.sql','utf8'));
await fixture(11);const before=await balances();
assert.equal((await resign(11,1)).game_ended,false);
assert.equal((await state(11)).status,'playing');
assert.notEqual((await state(11)).current_turn_user_id,id(1));
assert.deepEqual(await balances(),before);
console.log('PASS both teams remain: continue play, advance turn and award nothing.');

const won=await resign(11,3);
assert.equal(won.winner_team,'B');assert.equal(won.per_player_prize,180);
assert.equal((await state(11)).status,'finished');
const paid=await balances();assert.equal(paid.find(w=>w.user_id===id(2)).coins,1180);assert.equal(paid.find(w=>w.user_id===id(4)).coins,1180);
assert.equal((await resign(11,3)).success,false);assert.deepEqual(await balances(),paid);
console.log('PASS empty opposing team: unchanged 90 percent pool split, no duplicate payout.');

await fixture(12);await db.query('update room_ludo_players set left_at=now() where session_id=$1 and user_id<>$2',[id(12),id(4)]);
assert.equal((await resign(12,4)).winner_id,null);assert.equal((await state(12)).status,'finished');assert.deepEqual(await balances(),paid);
console.log('PASS both teams empty: finish without manufacturing a winner or refund.');

await fixture(13,false);assert.equal((await resign(13,1)).game_ended,false);assert.equal((await state(13)).status,'playing');
assert.equal((await state(10)).status,'finished');assert.equal((await state(10)).winner_id,null);
console.log('PASS classic mode unchanged and historical result untouched.');
console.log('4 Ludo behavior regression cases passed; full security gate remains pending.');
await db.close();

import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
process.on('uncaughtException',e=>{console.error(e.message,e.detail||'',e.where||'');process.exit(1);});
const db=new PGlite();const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const bootstrapSQL=[];const execute=db.exec.bind(db);
db.exec=async sql=>{bootstrapSQL.push(sql);return execute(sql);};
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const originals=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
await db.exec(`create role anon;create role authenticated;create schema auth;create schema famo_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function room_voice_access(uuid) returns boolean language sql as $$select $1='${id(10)}'$$;
create function can_manage_live_room(uuid,uuid) returns boolean language sql as $$select $1='${id(10)}' and $2='${id(1)}'$$;
create table live_room_participants(room_id uuid,user_id uuid,left_at timestamptz,last_seen_at timestamptz);
grant usage on schema auth to authenticated;`);
for(const t of catalog.tables.filter(t=>['wallets','wallet_events','room_ludo_sessions','room_ludo_players','room_race_sessions','room_race_players'].includes(t.name))){
 for(const c of t.columns){const m=c.default?.match(/nextval\('([^']+)'/);if(m)await db.exec(`create sequence if not exists ${m[1]}`);}
 await db.exec(`create table public.${t.name}(${[...t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`),...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`)].join(',')})`);
}
for(const name of ['_ludo_next_player_clockwise','roll_ludo_dice'])await db.exec(originals.find(f=>f.name===name).definition);
await db.exec(fs.readFileSync('supabase/migrations/20260915202826_phase_a_board_game_authority.sql','utf8'));
await db.exec('grant all on room_ludo_sessions,room_ludo_players,room_race_sessions,room_race_players to authenticated;grant update(winner_coins) on room_ludo_sessions to authenticated');
await db.exec(fs.readFileSync('supabase/migrations/20260915203248_phase_a_board_game_state_cutover.sql','utf8'));
if(process.env.PHASE_A_BOARD_FIXTURE)fs.writeFileSync(process.env.PHASE_A_BOARD_FIXTURE,bootstrapSQL.join('\n;\n')+'\n;\n');
for(let n=1;n<=4;n++)await db.query('insert into wallets(user_id,coins) values($1,10000)',[id(n)]);
const actor=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
const coins=async n=>(await db.query('select coins from wallets where user_id=$1',[id(n)])).rows[0].coins;
const rpc=async(name,session,user)=>(await db.query(`select ${name}($1,$2) r`,[id(session),id(user)])).rows[0].r;
const fixture=async(game,n,state='waiting',team=false)=>{
 await db.query(`insert into room_${game}_sessions(id,room_id,created_by,max_players,entry_cost,status,team_mode,current_turn_user_id) values($1,$2,$3,4,100,$4,$5,$3)`,[id(n),id(10),id(1),state,team]);
};
let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
await actor(2);await fixture('ludo',20);
await test('forged game actors and anonymous access rejected',async()=>{
 await db.exec('set role authenticated');await assert.rejects(()=>rpc('join_ludo_session',20,3),/not_authorized/);await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>rpc('join_ludo_session',20,2),/permission denied/);await db.exec('reset role');
});
await test('join/leave takes one stake and refunds once',async()=>{
 const before=await coins(2);await db.exec('set role authenticated');assert.equal((await rpc('join_ludo_session',20,2)).success,true);await assert.rejects(()=>rpc('join_ludo_session',20,2),/Already joined/);assert.equal((await rpc('leave_ludo_session',20,2)).success,true);await assert.rejects(()=>rpc('leave_ludo_session',20,2),/Not in session/);await db.exec('reset role');assert.equal(await coins(2),before);
});
await fixture('ludo',21,'playing',true);
for(let n=1;n<=4;n++)await db.query('insert into room_ludo_players(session_id,user_id,seat_number,color) values($1,$2,$3,$4)',[id(21),id(n),n,'red']);
await test('client cannot select an active opposing team as losing team',async()=>{await assert.rejects(()=>db.query("select finish_ludo_team_game($1,'A')",[id(21)]),/opposing_team_still_active/);});
await test('delegated resignation cannot remove an online player',async()=>{
 await db.query('insert into live_room_participants(room_id,user_id,last_seen_at) values($1,$2,now())',[id(10),id(3)]);await assert.rejects(()=>rpc('resign_ludo_game',21,3),/player_still_connected/);
});
await test('team resignation preserves current prizes and finality',async()=>{
 await actor(1);const before=await coins(2);assert.equal((await rpc('resign_ludo_game',21,1)).game_ended,false);
 await actor(3);assert.equal((await rpc('resign_ludo_game',21,3)).game_ended,true);assert.equal(await coins(2),before+180);
 await actor(1);assert.equal((await rpc('cancel_ludo_session',21,1)).success,false);assert.equal(await coins(2),before+180);
});
await fixture('ludo',22,'playing');
await db.query('insert into room_ludo_players(session_id,user_id,seat_number,color,piece1,piece2,piece3,piece4,pieces_finished) values($1,$2,1,$3,57,57,57,56,3),($1,$4,2,$3,-1,-1,-1,-1,0)',[id(22),id(1),'red',id(2)]);
await db.query('update room_ludo_sessions set last_roll=1 where id=$1',[id(22)]);
await test('stored Ludo roll cannot be rerolled and final payout cannot repeat',async()=>{
 await actor(1);assert.equal((await rpc('get_ludo_roll',22,1)).roll,1);const before=await coins(1);
 const r=(await db.query('select move_ludo_piece($1,$2,4) r',[id(22),id(1)])).rows[0].r;assert.equal(r.success,true);assert.equal(await coins(1),before+180);
 assert.equal((await rpc('cancel_ludo_session',22,1)).success,false);assert.equal(await coins(1),before+180);
});
await fixture('race',23);await actor(1);await rpc('join_race_session',23,1);await actor(2);await rpc('join_race_session',23,2);
await db.query("update room_race_sessions set status='playing',track_length=100 where id=$1",[id(23)]);
await test('Race cancellation after start refunds once and prevents later prize',async()=>{
 await actor(1);const before=await coins(2);assert.equal((await rpc('cancel_race_session',23,1)).success,true);assert.equal(await coins(2),before+100);assert.equal((await rpc('cancel_race_session',23,1)).success,false);await assert.rejects(()=>rpc('roll_race_dice',23,1),/player_not_active/);assert.equal(await coins(2),before+100);
});
await fixture('race',24);await actor(1);await rpc('join_race_session',24,1);await actor(2);await rpc('join_race_session',24,2);
await db.query("update room_race_sessions set status='playing' where id=$1",[id(24)]);
await test('settlement audit failure rolls back Race winner and financial state',async()=>{
 await db.exec("create function fail_game_audit() returns trigger language plpgsql as $$begin if NEW.event_type='race_resign' then raise exception 'audit_failed';end if;return NEW;end$$;create trigger fail_game_audit before insert on wallet_events for each row execute function fail_game_audit()");
 const before=await coins(1);await actor(2);await assert.rejects(()=>rpc('resign_race_game',24,2),/audit_failed/);assert.equal(await coins(1),before);assert.equal((await db.query('select status from room_race_sessions where id=$1',[id(24)])).rows[0].status,'playing');
});
await test('direct state, stake, prize and piece forgery denied',async()=>{
 await db.exec('set role authenticated');for(const sql of ['update room_ludo_sessions set winner_coins=9999','update room_race_sessions set entry_cost=9999','update room_ludo_players set pieces_finished=4','update room_race_players set position=100','delete from room_ludo_players'])await assert.rejects(()=>db.exec(sql),/permission denied/);await db.exec('reset role');
});
await test('only room manager creates/starts a game with trusted defaults',async()=>{
 await actor(2);await db.exec('set role authenticated');await assert.rejects(()=>db.query("select create_board_game_session('race',$1,4,100,false)",[id(10)]),/not_authorized/);await db.exec('reset role');
 await actor(1);const s=(await db.query("select create_board_game_session('race',$1,4,100,false) r",[id(10)])).rows[0].r;assert.equal(s.track_length,100);assert.equal(s.platform_fee_percent,10);
 await assert.rejects(()=>db.query("select start_board_game_session('race',$1)",[s.id]),/not_enough_players/);
 await db.query('select join_race_session($1,$2)',[s.id,id(1)]);await actor(2);await db.query('select join_race_session($1,$2)',[s.id,id(2)]);await assert.rejects(()=>db.query("select start_board_game_session('race',$1)",[s.id]),/not_authorized/);
 await actor(1);assert.equal((await db.query("select start_board_game_session('race',$1) r",[s.id])).rows[0].r.status,'playing');
});
console.log(`${count} isolated board authority/state-cutover cases passed; full integration and concurrency remain pending.`);await db.close();

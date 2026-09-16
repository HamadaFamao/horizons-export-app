import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_foundation_security'];
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function start(query){const child=spawn(path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe'),args,{windowsHide:true});let output='',errors='',signal;const ready=new Promise(r=>{signal=r;});const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))signal();});child.stderr.on('data',b=>{errors+=b;});child.on('close',c=>c===0?resolve(output.trim()):reject(new Error(errors)));});child.stdin.on('error',()=>{});child.stdin.end(query);return{ready,done};}
const sql=q=>start(q).done;
async function barrier(p){let timer;try{await Promise.race([p.ready,p.done.then(()=>{throw new Error('missing barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timeout')),15000);})]);}finally{clearTimeout(timer);}}
let bootstrap=fs.readFileSync('.vercel/phase-a-postgres/foundation-native-bootstrap.sql','utf8');
bootstrap=bootstrap.replace(/create role (anon|authenticated|service_role)( bypassrls)?;/g,(_,name,extra='')=>`DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${name}') THEN CREATE ROLE ${name}${extra}; END IF;END$$;`);
await sql(bootstrap);
const actor=n=>`set local role authenticated;set local request.jwt.claim.sub='${id(n)}';`;
const message=key=>`select send_community_global_message('${id(10)}','Hello','${id(key)}');`;
for(const same of [true,false]){
 await sql('update global_messages set created_at=now()-interval \'6 minutes\';');
 const before=Number(await sql(`select coins from wallets where user_id='${id(1)}';`));
 const key=same?900:902;
 const a=start(`begin;${actor(1)}${message(key)}select 'LOCK_READY';select pg_sleep(5);commit;`);await barrier(a);
 const b=start(`begin;${actor(1)}${message(same?key:key+1)}commit;`);
 await Promise.all([a.done,b.done]);
 assert.equal(Number(await sql(`select coins from wallets where user_id='${id(1)}';`)),before-100);
 assert.equal(await sql(`select count(*) from global_messages where request_id in('${id(key)}','${id(key+1)}');`),'1');
 console.log(`PASS native Community ${same?'same-key retry':'different-key cooldown race'}: one message / 100 Coins`);
}
async function spin(n,started){
 await sql(`insert into room_spin_sessions(id,room_id,created_by,max_players,entry_cost,status) values('${id(n)}','${id(10)}','${id(1)}',2,100,'waiting');`);
 for(const p of [1,2])await sql(`begin;${actor(p)}select join_spin_session('${id(n)}','${id(p)}');commit;`);
 if(started){await sql(`begin;${actor(1)}select start_spin_session('${id(n)}');commit;`);await sql(`update room_spin_sessions set started_at=now()-interval '6 seconds' where id='${id(n)}';`);}
}
const cancel=n=>`select cancel_spin_session('${id(n)}','${id(1)}');`;
const finish=n=>`select finish_spin_session('${id(n)}',(select seat_number from room_spin_players where session_id='${id(n)}' and user_id=(select selected_winner_id from room_spin_sessions where id='${id(n)}')));`;
// Slot lookup is a trusted fixture read: ordinary clients still pass the selected
// winner seat returned by start_spin_session; they cannot edit that selection.
async function spinRace(n,first,second,gain){
 const before=Number(await sql('select sum(coins) from wallets;'));
 const a=start(`begin;${actor(1)}${first}select 'LOCK_READY';select pg_sleep(5);commit;`);await barrier(a);
 const b=start(`begin;${actor(1)}${second}commit;`);await Promise.all([a.done,b.done]);
 assert.equal(Number(await sql('select sum(coins) from wallets;')),before+gain);
 assert.equal(Number(await sql(`select count(*) from wallet_events where event_type='spin_winnings' and meta->>'session_id'='${id(n)}';`)),gain===180?1:0);
 assert.equal(Number(await sql(`select count(*) from wallet_events where event_type='spin_refund' and meta->>'session_id'='${id(n)}';`)),gain===200?2:0);
 console.log(`PASS native Spin ${n}: exactly ${gain} total credit with no Prize + Refund`);
}
await spin(910,false);await spinRace(910,cancel(910),cancel(910),200);
await spin(911,true);
// The fixture has no broad read grants after source cutover. Resolve only the
// expected selected seat as trusted test setup, then call the real authenticated RPC.
const seat=await sql(`select seat_number from room_spin_players where session_id='${id(911)}' and user_id=(select selected_winner_id from room_spin_sessions where id='${id(911)}');`);
const payout=`select finish_spin_session('${id(911)}',${seat});`;
await spinRace(911,payout,payout,180);
await spin(912,true);
const seat2=await sql(`select seat_number from room_spin_players where session_id='${id(912)}' and user_id=(select selected_winner_id from room_spin_sessions where id='${id(912)}');`);
await spinRace(912,cancel(912),`select finish_spin_session('${id(912)}',${seat2});`,180);

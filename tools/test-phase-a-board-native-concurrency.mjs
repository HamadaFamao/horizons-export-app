import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_board_security'];
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function start(query){
 const child=spawn(path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe'),args,{windowsHide:true});
 let output='',errors='',signal;const ready=new Promise(r=>{signal=r;});
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))signal();});child.stderr.on('data',b=>{errors+=b;});child.on('close',code=>code===0?resolve(output.trim()):reject(new Error(errors)));});
 child.stdin.on('error',()=>{});child.stdin.end(query);return{ready,done};
}
const sql=q=>start(q).done;
async function barrier(p){let timer;try{await Promise.race([p.ready,p.done.then(()=>{throw new Error('missing barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timed out')),15000);})]);}finally{clearTimeout(timer);}}
let bootstrap=fs.readFileSync('.vercel/phase-a-postgres/board-native-bootstrap.sql','utf8');
bootstrap=bootstrap.replace(/create role (anon|authenticated);/g,(_,name)=>`DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${name}') THEN CREATE ROLE ${name}; END IF;END$$;`);
await sql(bootstrap);
await sql(Array.from({length:4},(_,i)=>`insert into wallets(user_id,coins) values('${id(i+1)}',10000);`).join('\n'));
const actor=n=>`set local role authenticated;select set_config('request.jwt.claim.sub','${id(n)}',true);`;
const balance=async()=>Number(await sql('select sum(coins) from wallets;'));
async function setup(game,n,playing=true,team=false){
 const count=team?4:2;
 await sql(`insert into room_${game}_sessions(id,room_id,created_by,max_players,entry_cost,status,team_mode,current_turn_user_id)
 values('${id(n)}','${id(10)}','${id(1)}',${count},100,'waiting',${team},'${id(1)}');`);
 for(let i=1;i<=count;i++)await sql(`begin;${actor(i)}select join_${game}_session('${id(n)}','${id(i)}');commit;`);
 if(playing)await sql(`begin;${actor(1)}select start_board_game_session('${game}','${id(n)}');commit;`);
}
async function duel(game,n,first,second,expectedGain){
 const before=await balance();
 const a=start(`begin;${first}select 'LOCK_READY';select pg_sleep(5);commit;`);await barrier(a);
 const b=start(`begin;${second}commit;`);
 const result=await Promise.allSettled([a.done,b.done]);assert.equal(result[0].status,'fulfilled',result[0].reason?.message);
 assert.equal(await balance(),before+expectedGain);
 const finalCount=Number(await sql(`select count(*) from famo_private.board_game_finality where game='${game}' and session_id='${id(n)}';`));
 assert.equal(finalCount,1);
 console.log(`PASS native ${game} session ${n}: one final outcome, combined credit ${expectedGain}, no duplicate prize/refund`);
}
const cancel=(game,n)=>`${actor(1)}select cancel_${game}_session('${id(n)}','${id(1)}');`;
const prize=n=>`${actor(2)}select resign_race_game('${id(n)}','${id(2)}');`;
await setup('race',800);await duel('race',800,prize(800),cancel('race',800),180);
await setup('race',801);await duel('race',801,cancel('race',801),prize(801),200);
await setup('race',802);await duel('race',802,cancel('race',802),cancel('race',802),200);
await setup('race',803);await duel('race',803,prize(803),prize(803),180);
await setup('ludo',804,false);await duel('ludo',804,cancel('ludo',804),cancel('ludo',804),200);
await setup('ludo',805,true,true);
const before=await balance();
const left=start(`begin;${actor(1)}select resign_ludo_game('${id(805)}','${id(1)}');select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(left);
const last=start(`begin;${actor(3)}select resign_ludo_game('${id(805)}','${id(3)}');commit;`);
await Promise.all([left.done,last.done]);
assert.equal(await balance(),before+360);
await sql(`begin;${cancel('ludo',805)}commit;`);
assert.equal(await balance(),before+360);
assert.equal(await sql(`select count(*) from famo_private.board_game_finality where game='ludo' and session_id='${id(805)}';`),'1');
console.log('PASS native Ludo concurrent team resignation: approved team continuation, one payout, subsequent refund denied');

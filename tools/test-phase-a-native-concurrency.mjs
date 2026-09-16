import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
const executable=path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe');
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_security'];
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function start(sql){
  const child=spawn(executable,[...args,'-c',sql],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output='',errors='',signal;
  const ready=new Promise(resolve=>{signal=resolve;});
  const done=new Promise((resolve,reject)=>{
    child.on('error',reject);
    child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))signal();});
    child.stderr.on('data',b=>{errors+=b;});
    child.on('close',code=>code===0?resolve(output.trim()):reject(new Error(errors||`psql exited ${code}`)));
  });
  return {ready,done};
}
const sql=async query=>start(query).done;
const authenticated=`set local role authenticated;select set_config('request.jwt.claim.sub','${id(1)}',true);`;
async function race(n,first,second){
  await sql(`insert into room_trivia_sessions(id,room_id,created_by,host_user_id,status,entry_cost,current_question,total_questions)
    values('${id(n)}','${id(10)}','${id(1)}','${id(1)}','active',100,5,5);
    insert into room_trivia_players(session_id,user_id,score,total_time_ms) values('${id(n)}','${id(2)}',100,1000),('${id(n)}','${id(3)}',0,1000);`);
  const firstRequest=start(`begin;${authenticated}select ${first}('${id(n)}');select 'LOCK_READY';select pg_sleep(1);commit;`);
  let timer;
  try { await Promise.race([firstRequest.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('lock readiness timed out')),10000);}),firstRequest.done.then(()=>{throw new Error('first request exited without barrier');})]); }
  finally {clearTimeout(timer);}
  const secondRequest=start(`begin;${authenticated}select ${second}('${id(n)}');commit;`);
  await Promise.all([firstRequest.done,secondRequest.done]);
  const state=JSON.parse(await sql(`select json_build_object(
    'outcome',(select outcome from famo_private.trivia_financial_finality where session_id='${id(n)}'),
    'refund_count',(select count(*) from wallet_events where event_type='trivia_refund' and meta->>'session_id'='${id(n)}'),
    'prize_count',(select count(*) from wallet_events where event_type='trivia_settlement' and meta->>'session_id'='${id(n)}'),
    'amount',(select sum(coins_delta) from wallet_events where meta->>'session_id'='${id(n)}'));`));
  if(first==='cancel_trivia_session'){
    assert.equal(state.outcome,'refunded');assert.equal(state.refund_count,2);assert.equal(state.prize_count,0);assert.equal(state.amount,200);
  }else{
    assert.equal(state.outcome,'settled');assert.equal(state.refund_count,0);assert.equal(state.prize_count,2);assert.equal(state.amount,190);
  }
  console.log(`PASS real PostgreSQL concurrent ${first} / ${second}`);
}
await race(800,'cancel_trivia_session','finish_trivia_session');
await race(801,'finish_trivia_session','cancel_trivia_session');
await race(802,'cancel_trivia_session','cancel_trivia_session');
await race(803,'finish_trivia_session','finish_trivia_session');
console.log('4 native multi-connection Trivia races passed. Fixture still omits unrelated production FKs/triggers.');

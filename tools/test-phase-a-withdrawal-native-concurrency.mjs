import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const executable=path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe');
// Dedicated synthetic local database. Never accept a Production URL.
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_withdrawal_security'];
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function start(query){
 const child=spawn(executable,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
 let output='',errors='',signal;const ready=new Promise(resolve=>{signal=resolve;});
 const done=new Promise((resolve,reject)=>{
  child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))signal();});
  child.stderr.on('data',b=>{errors+=b;});child.on('close',code=>code===0?resolve(output.trim()):reject(new Error(errors||`psql exited ${code}`)));
 });child.stdin.on('error',()=>{});child.stdin.end(query);return {ready,done};
}
const sql=async query=>start(query).done;
let bootstrap=fs.readFileSync('.vercel/phase-a-postgres/withdrawal-native-bootstrap.sql','utf8');
bootstrap=bootstrap.replace(/create role (anon|authenticated|service_role)( bypassrls)?;/g,(_,name,extra='')=>`DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${name}') THEN CREATE ROLE ${name}${extra}; END IF;END$$;`);
const metadata=JSON.parse(fs.readFileSync('docs/security-review/phase-a/schema-metadata-before.json','utf8').replace(/^\uFEFF/,''));
for(const index of metadata.indexes.filter(i=>i.table==='gem_withdrawal_requests'&&i.definition.includes('CREATE UNIQUE INDEX')&&!i.name.endsWith('_pkey')))bootstrap+=';'+index.definition;
bootstrap+=';'+fs.readFileSync('supabase/migrations/20260916004723_phase_a_partial_withdrawal_index.sql','utf8');
// Fresh dedicated synthetic database only; keep actual active-request indexes.
await sql(bootstrap);
const actor=`set local role authenticated;select set_config('request.jwt.claim.sub','${id(1)}',true);`;
async function race(n,first,second){
 await sql(`begin;
 insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,locked_gems,opened_by) values(${n},'${id(2)}',current_date,1000,'${id(1)}');
 insert into agency_earnings_snapshots(agency_user_id,cycle_month,snapshot_json,created_at,created_by)
 select agency_user_id,cycle_month,jsonb_build_object('by_user',jsonb_build_array(jsonb_build_object('user_id',agency_user_id,'withdrawable_gems',1000))),opened_at,opened_by from agency_withdrawal_cycles where id=${n};
 update wallets set gems_on_hold=gems_on_hold+1000 where user_id='${id(2)}';
 insert into gem_withdrawal_requests(id,user_id,gems_requested,cycle_id,status) values(${n},'${id(2)}',1000,${n},'approved');
 insert into famo_private.withdrawal_funding(request_id,user_id,source,amount,cycle_id) values(${n},'${id(2)}','cycle',1000,${n});
 insert into gem_withdrawal_splits(id,request_id,payout_method,gems_amount,status) values(${n},${n},'bank_transfer',1000,'approved');commit;`);
 const invoke=kind=>kind==='pay'?`select admin_mark_direct_split_paid(${n},null);`:`select admin_reset_gem_withdrawal_request(${n},'native test');`;
 const a=start(`begin;${actor}${invoke(first)}select 'LOCK_READY';select pg_sleep(1);commit;`);
 let timer;
 try{await Promise.race([a.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('lock readiness timed out')),10000);}),a.done.then(()=>{throw new Error('missing readiness barrier');})]);}finally{clearTimeout(timer);}
 const b=start(`begin;${actor}${invoke(second)}commit;`);
 const results=await Promise.allSettled([a.done,b.done]);assert.equal(results[0].status,'fulfilled');
 if(first==='reset'&&second==='reset')assert.equal(results[1].status,'fulfilled');
 else{assert.equal(results[1].status,'rejected');assert.match(results[1].reason.message,/withdrawal_financially_final/);}
 const s=JSON.parse(await sql(`select json_build_object('status',(select status from gem_withdrawal_requests where id=${n}),
 'settled',(select count(*) from famo_private.withdrawal_settlements where request_id=${n}),
 'closed',(select count(*) from famo_private.withdrawal_cycle_settlements where cycle_id=${n}),
 'refunds',(select count(*) from wallet_events where event_type='withdrawal_reset' and meta->>'request_id'='${n}'),
 'refund_gems',(select coalesce(sum(gems_delta),0) from wallet_events where event_type='withdrawal_reset' and meta->>'request_id'='${n}'));`));
 assert.equal(s.settled,first==='pay'?1:0);assert.equal(s.closed,first==='pay'?1:0);
 assert.equal(s.refunds,first==='reset'?1:0);assert.equal(s.refund_gems,0);
 assert.equal(s.status,first==='pay'?'paid':'rejected');
 console.log(`PASS native concurrent withdrawal ${first} / ${second}`);
}
await race(9000,'pay','reset');await race(9001,'reset','pay');await race(9002,'pay','pay');await race(9003,'reset','reset');
await sql(`insert into recharge_agents(name,user_id,profile_id,is_active) values('Native fixture agent','${id(3)}',3,true);`);
async function wholeRace(n,first,second){
 await sql(`begin;update wallets set gems_on_hold=gems_on_hold+1000 where user_id='${id(2)}';
 insert into gem_withdrawal_requests(id,user_id,gems_requested,status,payout_method,recharge_agent_id,payout_coins,payout_usd,agent_paid_status)
 select ${n},'${id(2)}',1000,'approved','recharge_agent',id,503,10,'submitted' from recharge_agents where user_id='${id(3)}';
 insert into famo_private.withdrawal_funding(request_id,user_id,source,amount) values(${n},'${id(2)}','wallet_hold',1000);commit;`);
 const invoke=kind=>kind==='confirm'?`select admin_confirm_withdrawal_paid(${n},null);`:kind==='manual'?`select admin_update_gem_withdrawal_status(${n},'paid');`:`select admin_reset_gem_withdrawal_request(${n},'native refund');`;
 const a=start(`begin;${actor}${invoke(first)}select 'LOCK_READY';select pg_sleep(1);commit;`);
 let timer;try{await Promise.race([a.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('lock readiness timed out')),10000);}),a.done.then(()=>{throw new Error('missing readiness barrier');})]);}finally{clearTimeout(timer);}
 const b=start(`begin;${actor}${invoke(second)}commit;`);
 const result=await Promise.allSettled([a.done,b.done]);assert.equal(result[0].status,'fulfilled');
 assert.equal(result[1].status,second==='reset'?'rejected':'fulfilled');
 if(second==='reset')assert.match(result[1].reason.message,/withdrawal_financially_final/);
 const state=JSON.parse(await sql(`select json_build_object(
 'payments',(select count(*) from famo_private.withdrawal_payment_confirmations where request_id=${n}),
 'compensation',(select compensation_coins from famo_private.withdrawal_payment_confirmations where request_id=${n}),
 'settlements',(select count(*) from famo_private.withdrawal_settlements where request_id=${n}),
 'refunds',(select count(*) from wallet_events where event_type='withdrawal_reset' and meta->>'request_id'='${n}'));`));
 assert.equal(state.payments,1);assert.equal(state.settlements,1);assert.equal(state.refunds,0);
 assert.equal(state.compensation,first==='confirm'?503:0);
 console.log(`PASS native whole-request ${first} / ${second}`);
}
await wholeRace(9100,'confirm','confirm');await wholeRace(9101,'confirm','reset');await wholeRace(9102,'manual','confirm');
console.log('7 native two-connection withdrawal races passed. Synthetic fixture, not Production verification.');
await sql(`begin;insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,locked_gems,opened_by)
 values(9200,'${id(2)}','2099-01-01',1000,'${id(1)}');
 insert into agency_earnings_snapshots(agency_user_id,cycle_month,snapshot_json,created_at,created_by)
 select agency_user_id,cycle_month,jsonb_build_object('by_user',jsonb_build_array(jsonb_build_object('user_id',agency_user_id,'withdrawable_gems',1000))),opened_at,opened_by from agency_withdrawal_cycles where id=9200;
 update wallets set gems_on_hold=gems_on_hold+1000 where user_id='${id(2)}';commit;`);
const request=`select create_gem_withdrawal_request('[{"gems":500,"payout_method":"bank_transfer"}]'::jsonb,null);`;
const owner=`set local role authenticated;select set_config('request.jwt.claim.sub','${id(2)}',true);`;
const firstPart=start(`begin;${owner}${request}select 'LOCK_READY';select pg_sleep(5);commit;`);
await firstPart.ready;
const duplicatePart=start(`begin;${owner}${request}commit;`);
await Promise.all([firstPart.done,duplicatePart.done]);
assert.equal(await sql('select count(*) from gem_withdrawal_requests where cycle_id=9200'), '1');
const payPart=async()=>{
 const requestId=await sql("select id from gem_withdrawal_requests where cycle_id=9200 and status='pending'");
 assert.match(requestId,/^\d+$/);
 await sql(`begin;${actor}select admin_update_gem_withdrawal_status(${requestId},'approved',null,5,500);
 select admin_update_gem_withdrawal_status(${requestId},'paid');commit;`);
};
await payPart();
assert.equal(await sql('select status from agency_withdrawal_cycles where id=9200'), 'open');
await sql(`begin;${owner}${request}commit;`);
await payPart();
assert.equal(await sql('select status from agency_withdrawal_cycles where id=9200'), 'closed');
assert.equal(await sql("select sum(gems_requested) from gem_withdrawal_requests where cycle_id=9200 and status='paid'"), '1000');
console.log('PASS native partial Cycle: concurrent requests create one reservation; paid partial permits remaining withdrawal and final closure');

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
// Requires a fresh, dedicated local synthetic database and the exported gift
// integration fixture. No environment-supplied Production connection is accepted.
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_gift_security'];
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function start(query){
 const child=spawn(path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe'),args,{windowsHide:true});
 let output='',errors='',signal;
 const ready=new Promise(resolve=>{signal=resolve;});
 const done=new Promise((resolve,reject)=>{
  child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))signal();});
  child.stderr.on('data',b=>{errors+=b;});child.on('close',code=>code===0?resolve(output.trim()):reject(new Error(errors)));
 });child.stdin.on('error',()=>{/* psql stderr/exit carries the SQL failure. */});child.stdin.end(query);return{ready,done};
}
const sql=q=>start(q).done;
async function barrier(p){let timer;try{await Promise.race([p.ready,p.done.then(()=>{throw new Error('missing lock barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timed out')),15000);})]);}finally{clearTimeout(timer);}}
let bootstrap=fs.readFileSync('.vercel/phase-a-postgres/gift-native-bootstrap.sql','utf8');
bootstrap=bootstrap.replace(/create role (anon|authenticated|service_role)( bypassrls)?;/g,(_,name,extra='')=>`DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='${name}') THEN CREATE ROLE ${name}${extra}; END IF;END$$;`);
await sql(bootstrap);
const actor=n=>`set local role authenticated;select set_config('request.jwt.claim.sub','${id(n)}',true);`;
const gift=(key,receiver=2,operation='profile',extra={})=>`select send_gift_request('${id(key)}','${operation}','${JSON.stringify({p_receiver_id:id(receiver),p_gift_id:1,...extra})}'::jsonb);`;
const snapshot=async()=>JSON.parse(await sql(`select json_build_object('coins',(select coins from wallets where user_id='${id(1)}'),
 'gems',(select gems from wallets where user_id='${id(2)}'),'gifts',(select count(*) from sent_gifts),
 'agency',(select sum(agent_earned_gems) from agency_withdrawal_cycles),'requests',(select count(*) from famo_private.gift_requests));`));
const before=await snapshot();
const first=start(`begin;${actor(1)}${gift(200)}select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(first);
const retry=start(`begin;${actor(1)}${gift(200)}commit;`);
await Promise.all([first.done,retry.done]);
let after=await snapshot();
assert.equal(after.coins,before.coins-100);assert.equal(after.gems,before.gems+40);
assert.equal(after.gifts,before.gifts+1);assert.equal(after.agency,before.agency+8);assert.equal(after.requests,before.requests+1);
console.log('PASS native gift retry: one debit, recipient reward, gift, Agency commission and request receipt');

await sql(`update wallets set coins=100 where user_id='${id(1)}';`);
const limited=await snapshot();
const a=start(`begin;${actor(1)}${gift(201)}select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(a);
const b=start(`begin;${actor(1)}${gift(202)}commit;`);
const settled=await Promise.allSettled([a.done,b.done]);
assert.equal(settled[0].status,'fulfilled');assert.equal(settled[1].status,'rejected');
after=await snapshot();assert.equal(after.coins,0);assert.equal(after.gems,limited.gems+40);
assert.equal(after.gifts,limited.gifts+1);assert.equal(after.requests,limited.requests+1);
console.log('PASS native separate gift requests cannot overspend the same final balance');

await sql(`update wallets set coins=500 where user_id in('${id(1)}','${id(2)}');`);
const opposing=await Promise.allSettled([
 start(`begin;set local statement_timeout='10s';${actor(1)}${gift(203)}commit;`).done,
 start(`begin;set local statement_timeout='10s';${actor(2)}${gift(204,1)}commit;`).done,
]);
for(const r of opposing)assert.equal(r.status,'fulfilled',r.reason?.message);
assert.equal(await sql(`select string_agg(coins::text,',' order by user_id) from wallets where user_id in('${id(1)}','${id(2)}');`),'400,400');
console.log('PASS native opposing gifts complete without lock inversion or duplicate debit');

await sql(`insert into user_bag_items(user_id,gift_id,quantity) values('${id(1)}',1,1);`);
const bagA=start(`begin;${actor(1)}${gift(205,2,'bag',{p_room_id:id(10)})}select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(bagA);
const bagB=start(`begin;${actor(1)}${gift(206,2,'bag',{p_room_id:id(10)})}commit;`);
const bagResult=await Promise.allSettled([bagA.done,bagB.done]);
assert.equal(bagResult[0].status,'fulfilled');assert.equal(bagResult[1].status,'rejected');
assert.equal(await sql(`select quantity from user_bag_items where user_id='${id(1)}' and gift_id=1;`),'0');
assert.equal(await sql(`select count(*) from live_room_gift_events where coins_spent=0;`),'1');
console.log('PASS native Bag concurrent use cannot spend one item twice');

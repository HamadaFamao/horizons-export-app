import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
// Lock-contract test only. The real merge body/FKs/triggers are exercised by
// test-phase-a-combined-db.mjs. This dedicated native fixture has no real users.
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_migration_guard_security'];
function start(sql){
 const child=spawn(path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe'),args,{windowsHide:true});
 let output='',errors='',readyResolve;
 const ready=new Promise(r=>{readyResolve=r;});
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))readyResolve();});child.stderr.on('data',b=>{errors+=b;});child.on('close',c=>c===0?resolve(output.trim()):reject(new Error(errors)));});
 child.stdin.end(sql);return{ready,done};
}
const sql=q=>start(q).done;
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json','utf8'));
const names=['profiles','wallets','recharge_agents','gem_withdrawal_requests','gem_withdrawal_splits','recharge_agent_payout_batches','recharge_package_purchases','agencies','agency_memberships','agency_member_monthly_gems','agency_withdrawal_cycles','agency_earnings_snapshots',...['spin','trivia','ludo','race'].flatMap(g=>['room_'+g+'_sessions','room_'+g+'_players'])];
let bootstrap='create schema famo_private;';
for(const name of names){const t=catalog.tables.find(t=>t.schema==='public'&&t.name===name);bootstrap+=`create table public.${name}(${t.columns.map(c=>`"${c.name}" ${c.type}`).join(',')});`;}
bootstrap+=`create table famo_private.withdrawal_funding(user_id uuid,state text);
 create table public.migration_probe(value text);
 create function public.admin_migrate_account(uuid,uuid,uuid,text,text,text,text,text,text,text,text) returns jsonb language plpgsql as $$begin insert into public.migration_probe values('merged');return '{"success":true}'::jsonb;end$$;`;
await sql(bootstrap+fs.readFileSync('supabase/migrations/20260915233642_phase_a_account_migration_pending_finance.sql','utf8'));
const old='00000000-0000-4000-8000-000000000001',next='00000000-0000-4000-8000-000000000002';
const call=`select admin_migrate_account('${old}','${next}',null,null,null,null,null,null,null,null,null);`;
await sql(`insert into wallets(user_id,coins,gems_on_hold) values('${old}',100,0),('${next}',200,0);`);
async function barrier(p){let timer;try{await Promise.race([p.ready,p.done.then(()=>{throw new Error('missing barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timeout')),8000);})]);}finally{clearTimeout(timer);}}
const a=start(`begin;update wallets set gems_on_hold=10 where user_id='${old}';select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(a);
assert.match(await sql(call),/account_migration_finance_busy/);
await a.done;
assert.match(await sql(call),/account_migration_pending_finance/);
assert.equal(await sql('select count(*) from migration_probe;'),'0');
console.log('PASS native: concurrent financial writer blocks migration; committed hold remains blocked; no merge occurred');
await sql(`update wallets set gems_on_hold=0 where user_id='${old}';`);
assert.match(await sql(call),/"success": true/);
console.log('PASS native: finalized hold releases temporary migration restriction');
const b=start(`begin;${call}select 'LOCK_READY';select pg_sleep(5);commit;`);
await barrier(b);
const writer=start(`set lock_timeout='100ms';update wallets set gems_on_hold=20 where user_id='${next}';`);
await assert.rejects(()=>writer.done,/lock timeout/);
await b.done;
console.log('PASS native: new financial write cannot enter between guard and merge transaction commit');
await sql(`update wallets set gems_on_hold=20 where user_id='${next}';`);
assert.match(await sql(call),/account_migration_pending_finance/);
console.log('PASS native: destination obligation also blocks migration after concurrent transaction ends');



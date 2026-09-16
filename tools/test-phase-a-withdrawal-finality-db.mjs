import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const bootstrap=[];
const exec=db.exec.bind(db);
db.exec=async sql=>{const result=await exec(sql);bootstrap.push(sql);return result;};
process.on('uncaughtException',e=>{console.error(e.message,e.detail||'',e.where||'');process.exit(1);});
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const originals=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
await db.exec(`create role authenticated;create role anon;create schema auth;create schema famo_private;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function is_admin(uuid) returns boolean language sql as $$select $1='${id(1)}'$$;
 create function is_withdrawal_window(timestamptz) returns boolean language sql as $$select true$$;
 create table profiles(id uuid primary key,referral_code text,profile_id bigint);insert into profiles(id,profile_id) values('${id(1)}',1),('${id(2)}',2),('${id(3)}',3);`);
for(const t of catalog.tables.filter(t=>['wallets','wallet_events','gem_withdrawal_requests','gem_withdrawal_splits','agency_withdrawal_cycles','agency_withdrawal_overrides','agency_earnings_snapshots','recharge_agents','recharge_agent_topups','recharge_agent_payout_batches','recharge_packages','recharge_agent_discount_tiers'].includes(t.name))){
 for(const c of t.columns){const m=c.default?.match(/nextval\('([^']+)'/);if(m)await db.exec(`create sequence if not exists ${m[1]}`);}
 await db.exec(`create table public.${t.name}(${[...t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`),...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`)].join(',')})`);
}
// Identity metadata verified separately against Production; the catalog snapshot omits it.
await db.exec('alter table recharge_agents alter column id add generated always as identity;alter table recharge_agent_topups alter column id add generated always as identity;alter table recharge_agent_payout_batches alter column id add generated always as identity;alter table recharge_agent_discount_tiers alter column id add generated always as identity;');
await db.exec(originals.find(f=>f.name==='get_usd_per_coin_from_packages').definition);
for(const f of originals.filter(f=>f.name==='ensure_wallet'||f.name==='request_gem_withdrawal'&&f.args.startsWith('p_user_id')||f.name==='create_gem_withdrawal_request'&&f.args==='p_amount bigint'))await db.exec(f.definition);
await db.exec(fs.readFileSync('supabase/migrations/20260915202204_phase_a_withdrawal_funding_provenance.sql','utf8'));
await db.query('insert into wallets(user_id,gems,gems_on_hold) values($1,5000,0)',[id(2)]);
const actor=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
const wallet=async()=>(await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(2)])).rows[0];
const reset=async requestId=>(await db.query("select admin_reset_gem_withdrawal_request($1,'test reset') r",[requestId])).rows[0].r;
const create=async amount=>(await db.query('select create_gem_withdrawal_request($1::jsonb,null) r',[JSON.stringify([{gems:amount,payout_method:'bank_transfer'}])])).rows[0].r;
await db.exec(fs.readFileSync('supabase/migrations/20260915204436_phase_a_withdrawal_settlement_finality.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20260915204922_phase_a_withdrawal_entry_serialization.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20260915211007_phase_a_agency_gift_funding_sources.sql','utf8'));
await db.exec('create table app_settings(key text primary key,value text)');
for(const f of originals.filter(f=>f.name==='recharge_agent_mark_withdrawal_paid'))await db.exec(f.definition);
await db.exec(fs.readFileSync('supabase/migrations/20260915213106_phase_a_legacy_withdrawal_authorization.sql','utf8'));
if(process.env.PHASE_A_WITHDRAWAL_FIXTURE){
 fs.writeFileSync(process.env.PHASE_A_WITHDRAWAL_FIXTURE,bootstrap.join(';\n')+`;\ninsert into wallets(user_id,gems,gems_on_hold) values('${id(2)}',5000,0);`);
 await db.close();process.exit(0);
}
let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
const finalize=async requestId=>db.query('select finalize_paid_withdrawal_request($1)',[requestId]);
const cycle=async(n,amount=3000)=>{
 await db.query("insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,locked_gems,status,opened_by) values($1,$2,current_date,$3,'open',$4)",[n,id(2),amount,id(1)]);
 await db.query(`insert into agency_earnings_snapshots(agency_user_id,cycle_month,snapshot_json,created_at,created_by)
 select agency_user_id,cycle_month,jsonb_build_object('by_user',jsonb_build_array(jsonb_build_object('user_id',agency_user_id,'withdrawable_gems',locked_gems))),opened_at,opened_by from agency_withdrawal_cycles where id=$1`,[n]);
 await db.query('update wallets set gems_on_hold=gems_on_hold+$1 where user_id=$2',[amount,id(2)]);
};
const paidSplits=async requestId=>db.query("update gem_withdrawal_splits set status='paid',paid_at=now() where request_id=$1",[requestId]);
const ready=async(amount)=>{
 await actor(2);const r=await create(amount);assert.equal(r.success,true);
 await db.query("update gem_withdrawal_requests set status='approved' where id=$1",[r.request_id]);
 await paidSplits(r.request_id);await actor(1);return r.request_id;
};
let first,second;
await test('partial payment preserves open Cycle and all reserved holds',async()=>{
 await cycle(100);first=await ready(1000);await finalize(first);
 assert.equal((await wallet()).gems_on_hold,3000);
 assert.equal((await db.query('select status from agency_withdrawal_cycles where id=100')).rows[0].status,'open');
 assert.equal((await db.query('select state from famo_private.withdrawal_funding where request_id=$1',[first])).rows[0].state,'settled');
});
await test('repeated finalization and reset cannot refund a paid request',async()=>{
 await finalize(first);await assert.rejects(()=>reset(first),/withdrawal_financially_final/);
 assert.equal((await db.query('select count(*)::int n from famo_private.withdrawal_settlements')).rows[0].n,1);
});
await test('remaining full payment closes Cycle and releases holds exactly once',async()=>{
 second=await ready(2000);await finalize(second);await finalize(second);await finalize(first);
 assert.equal((await wallet()).gems_on_hold,0);assert.equal((await wallet()).gems,5000);
 assert.equal((await db.query('select status from agency_withdrawal_cycles where id=100')).rows[0].status,'closed');
 assert.equal((await db.query('select count(*)::int n from famo_private.withdrawal_cycle_settlements')).rows[0].n,1);
});
await test('ordinary caller cannot manufacture Paid status or release another hold',async()=>{
 await actor(2);await db.exec('set role authenticated');await assert.rejects(()=>finalize(second),/not_authorized/);await db.exec('reset role');
});
await test('Admin invocation without paid split evidence cannot settle funding',async()=>{
 const r=await create(1000);assert.equal(r.success,true);await db.query("update gem_withdrawal_requests set status='approved' where id=$1",[r.request_id]);await actor(1);
 await assert.rejects(()=>finalize(r.request_id),/withdrawal_payment_not_confirmed/);
 await paidSplits(r.request_id);await finalize(r.request_id);assert.equal((await wallet()).gems_on_hold,0);
});
await test('cancelled request cannot later be finalized',async()=>{
 await actor(2);const r=await create(500);await actor(1);await reset(r.request_id);await paidSplits(r.request_id);
 await assert.rejects(()=>finalize(r.request_id),/withdrawal_not_approved/);
});
await test('hold mismatch atomically rolls back final request and Cycle settlement',async()=>{
 await cycle(101,1000);const r=await ready(1000);await db.query('update wallets set gems_on_hold=999 where user_id=$1',[id(2)]);
 await assert.rejects(()=>finalize(r),/cycle_hold_mismatch/);
 assert.equal((await db.query('select status from gem_withdrawal_requests where id=$1',[r])).rows[0].status,'approved');
 assert.equal((await db.query('select state from famo_private.withdrawal_funding where request_id=$1',[r])).rows[0].state,'reserved');
 await db.query('update wallets set gems_on_hold=1000 where user_id=$1',[id(2)]);await finalize(r);
});
await test('audit failure rolls back Paid state, holds and settlement markers',async()=>{
 await cycle(102,1000);const r=await ready(1000);
 await db.exec("create function fail_finality_audit() returns trigger language plpgsql as $$begin if NEW.event_type='cycle_hold_settled' then raise exception 'audit_failed';end if;return NEW;end$$;create trigger fail_finality_audit before insert on wallet_events for each row execute function fail_finality_audit()");
 await assert.rejects(()=>finalize(r),/audit_failed/);assert.equal((await wallet()).gems_on_hold,1000);
 assert.equal((await db.query('select count(*)::int n from famo_private.withdrawal_settlements where request_id=$1',[r])).rows[0].n,0);
 await db.exec('drop trigger fail_finality_audit on wallet_events');await finalize(r);
});
await test('later unrelated snapshot cannot replace original Cycle funding',async()=>{
 await cycle(103,1000);const r=await ready(1000);
 await db.query("insert into agency_earnings_snapshots(agency_user_id,cycle_month,snapshot_json,created_at,created_by) values($1,current_date,'{}',now()+interval '1 day',$2)",[id(2),id(1)]);
 await finalize(r);assert.equal((await wallet()).gems_on_hold,0);
});
await test('real direct split RPC closes only after complete payment and rejects repeats',async()=>{
 await cycle(104,1000);await actor(2);const r=await create(1000);await actor(1);
 await db.query('select admin_approve_cycle_withdrawal($1)',[r.request_id]);
 const split=(await db.query('select id from gem_withdrawal_splits where request_id=$1',[r.request_id])).rows[0].id;
 await db.query('select admin_mark_direct_split_paid($1,null)',[split]);
 await assert.rejects(()=>db.query('select admin_mark_direct_split_paid($1,null)',[split]),/withdrawal_financially_final/);
 assert.equal((await wallet()).gems_on_hold,0);
});
await test('agent split proof and batch compensation use existing formula once',async()=>{
 await db.exec("insert into recharge_packages(name,price_usd,base_coins) values('test',1,100)");
 const agent=(await db.query('insert into recharge_agents(name,user_id,profile_id) values($1,$2,3) returning id',['test agent',id(3)])).rows[0].id;
 await cycle(105,1000);await actor(2);
 const r=(await db.query('select create_gem_withdrawal_request($1::jsonb,null) r',[JSON.stringify([{gems:1000,payout_method:'recharge_agent',recharge_agent_id:agent}])])).rows[0].r;assert.equal(r.success,true);
 await actor(1);await db.query('select admin_approve_cycle_withdrawal($1)',[r.request_id]);
 const split=(await db.query('select id from gem_withdrawal_splits where request_id=$1',[r.request_id])).rows[0].id;
 await actor(2);await assert.rejects(()=>db.query("select recharge_agent_submit_split_proof($1,'test-proof',null)",[split]),/not_authorized/);
 await actor(3);assert.equal((await db.query("select recharge_agent_submit_split_proof($1,'test-proof',null) r",[split])).rows[0].r.success,true);
 await assert.rejects(()=>db.query('select admin_finalize_recharge_agent_batch($1,$2,null)',[agent,[split]]),/not_authorized/);
 await actor(1);const batch=(await db.query('select admin_finalize_recharge_agent_batch($1,$2,null) r',[agent,[split]])).rows[0].r;
 assert.equal(batch.success,true);assert.equal(batch.payout_coins,53);
 await assert.rejects(()=>db.query('select admin_finalize_recharge_agent_batch($1,$2,null)',[agent,[split]]),/withdrawal_financially_final/);
 assert.equal((await db.query('select count(*)::int n,sum(amount)::int amount from recharge_agent_topups')).rows[0].n,1);
 assert.equal((await db.query('select sum(amount)::int amount from recharge_agent_topups')).rows[0].amount,53);
 assert.equal((await wallet()).gems_on_hold,0);
});
const wholeRequest=async()=>{
 await db.query('update wallets set gems=5000,gems_on_hold=1000 where user_id=$1',[id(2)]);
 const agent=(await db.query('select id from recharge_agents where user_id=$1',[id(3)])).rows[0].id;
 const r=(await db.query("insert into gem_withdrawal_requests(user_id,gems_requested,status,payout_method,recharge_agent_id) values($1,1000,'pending','recharge_agent',$2) returning id",[id(2),agent])).rows[0].id;
 await db.query("insert into famo_private.withdrawal_funding(request_id,user_id,source,amount) values($1,$2,'wallet_hold',1000)",[r,id(2)]);
 return r;
};
await test('legacy approval is Admin-only and calculates without crediting either Agent balance',async()=>{
 const r=await wholeRequest();await actor(2);
 await assert.rejects(()=>db.query('select admin_approve_gem_withdrawal($1)',[r]),/not_authorized/);
 const before=(await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n;
 const agentCoins=(await db.query('select coins from wallets where user_id=$1',[id(3)])).rows[0]?.coins;
 await actor(1);const result=(await db.query('select admin_approve_gem_withdrawal($1) r',[r])).rows[0].r;
 assert.equal(result.payout_coins,503);assert.equal(result.payout_usd,10);
 assert.equal((await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n,before);
 assert.equal((await db.query('select coins from wallets where user_id=$1',[id(3)])).rows[0]?.coins,agentCoins);
 await reset(r);assert.equal((await wallet()).gems,6000);assert.equal((await wallet()).gems_on_hold,0);
});
await test('whole-request proof confirmation compensates once across both legacy endpoints',async()=>{
 const r=await wholeRequest();await actor(1);await db.query('select admin_approve_gem_withdrawal($1)',[r]);
 await assert.rejects(()=>db.query('select admin_confirm_withdrawal_paid($1,null)',[r]),/agent_proof_not_submitted/);
 await actor(2);await assert.rejects(()=>db.query("select recharge_agent_submit_withdrawal_payment($1,'test-proof',null)",[r]),/not_assigned_to_you/);
 await actor(3);await db.query("select recharge_agent_submit_withdrawal_payment($1,'test-proof',null)",[r]);
 await actor(1);await assert.rejects(()=>reset(r),/withdrawal_financially_final/);
 const before=(await db.query('select coalesce(sum(amount),0)::int n from recharge_agent_topups')).rows[0].n;
 await actor(2);await assert.rejects(()=>db.query('select admin_confirm_withdrawal_paid($1,null)',[r]),/not_authorized/);
 await actor(1);await db.query('select admin_confirm_withdrawal_paid($1,null)',[r]);
 await db.query('select admin_confirm_withdrawal_paid_and_compensate($1,503,null)',[r]);
 await db.query('select admin_update_gem_withdrawal_status($1,\'paid\')',[r]);
 assert.equal((await db.query('select sum(amount)::int n from recharge_agent_topups')).rows[0].n,before+503);
 assert.equal((await wallet()).gems_on_hold,0);
 await assert.rejects(()=>reset(r),/withdrawal_financially_final/);
 await assert.rejects(()=>db.query('select admin_reject_withdrawal_payment($1,null)',[r]),/withdrawal_financially_final/);
});
await test('actual Admin UI manual confirmation settles funding without inventing Agent compensation',async()=>{
 const r=await wholeRequest();await actor(1);await db.query('select admin_approve_gem_withdrawal($1)',[r]);
 const before=(await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n;
 await db.query("select admin_update_gem_withdrawal_status($1,'paid','manual payment',null,null)",[r]);
 await db.query('select admin_confirm_withdrawal_paid($1,null)',[r]);
 assert.equal((await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n,before);
 assert.equal((await wallet()).gems_on_hold,0);
 await assert.rejects(()=>db.query("select admin_update_gem_withdrawal_status($1,'rejected')",[r]),/withdrawal_financially_final/);
});
await test('failed whole-request finalization rolls back compensation and payment evidence',async()=>{
 const r=await wholeRequest();await actor(1);await db.query('select admin_approve_gem_withdrawal($1)',[r]);
 await db.query("update gem_withdrawal_requests set agent_paid_status='submitted' where id=$1",[r]);
 await db.query('update wallets set gems_on_hold=999 where user_id=$1',[id(2)]);
 const before=(await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n;
 await assert.rejects(()=>db.query('select admin_confirm_withdrawal_paid($1,null)',[r]),/withdrawal_hold_mismatch/);
 assert.equal((await db.query('select count(*)::int n from recharge_agent_topups')).rows[0].n,before);
 assert.equal((await db.query('select count(*)::int n from famo_private.withdrawal_payment_confirmations where request_id=$1',[r])).rows[0].n,0);
 assert.equal((await db.query('select status from gem_withdrawal_requests where id=$1',[r])).rows[0].status,'approved');
 await db.query('update wallets set gems_on_hold=1000 where user_id=$1',[id(2)]);
 await db.query("select admin_reject_withdrawal_payment($1,'proof rejected before refund')",[r]);await reset(r);
});
await test('Admin UI rejection returns only reserved source and cannot refund twice',async()=>{
 const r=await wholeRequest();await actor(1);
 await db.query("select admin_update_gem_withdrawal_status($1,'rejected','test rejection')",[r]);
 await db.query("select admin_update_gem_withdrawal_status($1,'rejected','retry')",[r]);
 assert.equal((await wallet()).gems,6000);assert.equal((await wallet()).gems_on_hold,0);
 await assert.rejects(()=>db.query("select admin_update_gem_withdrawal_status($1,'approved')",[r]),/withdrawal_financially_final/);
});
console.log(`${count} withdrawal finality/split integration tests passed; fixtures omit external FKs and unrelated triggers. Native concurrency remains separate.`);
await db.close();


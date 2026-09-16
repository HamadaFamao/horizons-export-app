import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
process.on('uncaughtException',e=>{console.error(e.message,e.detail||'',e.where||'');process.exit(1);});
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const originals=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
await db.exec(`create role authenticated;create role anon;create schema auth;create schema famo_private;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function is_admin(uuid) returns boolean language sql as $$select $1='${id(1)}'$$;
 create function is_withdrawal_window(timestamptz) returns boolean language sql as $$select true$$;
 create table profiles(id uuid primary key,referral_code text);insert into profiles(id) values('${id(1)}'),('${id(2)}');`);
for(const t of catalog.tables.filter(t=>['wallets','wallet_events','gem_withdrawal_requests','gem_withdrawal_splits','agency_withdrawal_cycles','agency_withdrawal_overrides'].includes(t.name))){
 for(const c of t.columns){const m=c.default?.match(/nextval\('([^']+)'/);if(m)await db.exec(`create sequence if not exists ${m[1]}`);}
 await db.exec(`create table public.${t.name}(${[...t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`),...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`)].join(',')})`);
}
for(const f of originals.filter(f=>f.name==='ensure_wallet'||f.name==='request_gem_withdrawal'&&f.args.startsWith('p_user_id')||f.name==='create_gem_withdrawal_request'&&f.args==='p_amount bigint'))await db.exec(f.definition);
await db.exec(fs.readFileSync('supabase/migrations/20260915202204_phase_a_withdrawal_funding_provenance.sql','utf8'));
await db.query('insert into wallets(user_id,gems,gems_on_hold) values($1,5000,0)',[id(2)]);
const actor=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
const wallet=async()=>(await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(2)])).rows[0];
const reset=async requestId=>(await db.query("select admin_reset_gem_withdrawal_request($1,'test reset') r",[requestId])).rows[0].r;
const create=async amount=>(await db.query('select create_gem_withdrawal_request($1::jsonb,null) r',[JSON.stringify([{gems:amount,payout_method:'bank_transfer'}])])).rows[0].r;
let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
let heldRequest,cycleRequest;
await test('wallet-funded request records exact hold and resets once',async()=>{
 await actor(2);await db.exec('set role authenticated');const r=await create(1000);assert.equal(r.success,true);heldRequest=r.request_id;await db.exec('reset role');assert.deepEqual(await wallet(),{gems:4000,gems_on_hold:1000});
 await actor(1);await db.exec('set role authenticated');assert.equal((await reset(heldRequest)).success,true);assert.equal((await reset(heldRequest)).replayed,true);await db.exec('reset role');assert.deepEqual(await wallet(),{gems:5000,gems_on_hold:0});
});
await test('ordinary user cannot reset even when admin role is absent',async()=>{await actor(2);await db.exec('set role authenticated');await assert.rejects(()=>reset(heldRequest),/not_authorized/);await db.exec('reset role');});
await test('Cycle reservation reset never credits owner wallet',async()=>{
 await db.query("insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,locked_gems,status,opened_by) values(80,$1,current_date,3000,'open',$2)",[id(2),id(1)]);
 await actor(2);const before=await wallet();const r=await create(2000);assert.equal(r.success,true);cycleRequest=r.request_id;assert.deepEqual(await wallet(),before);
 assert.equal((await create(2000)).success,false);
 await actor(1);assert.equal((await reset(cycleRequest)).success,true);assert.equal((await reset(cycleRequest)).replayed,true);assert.deepEqual(await wallet(),before);
 await actor(2);assert.equal((await create(2000)).success,true);
});
await test('cannot reserve another users Cycle or exceed available amount',async()=>{
 await actor(1);await assert.rejects(()=>db.query("select * from create_withdrawal_request(80,1000,'bank_transfer',null,null)"),/cycle_access_denied/);
 await actor(2);await assert.rejects(()=>db.query("select * from create_withdrawal_request(80,5000,'bank_transfer',null,null)"),/insufficient_cycle_balance/);
});
await test('paid/compensated withdrawals cannot also be reset',async()=>{
 await actor(2);const r=await create(500);assert.equal(r.success,true);await db.query("update gem_withdrawal_requests set status='paid',paid_at=now() where id=$1",[r.request_id]);await actor(1);await assert.rejects(()=>reset(r.request_id),/withdrawal_financially_final/);
});
await test('unclassified legacy requests require review instead of guessed refunds',async()=>{
 const r=(await db.query("insert into gem_withdrawal_requests(user_id,gems_requested) values($1,1000) returning id",[id(2)])).rows[0];const before=await wallet();await assert.rejects(()=>reset(r.id),/withdrawal_funding_review_required/);assert.deepEqual(await wallet(),before);
});
await test('reset audit failure rolls back reservation release and wallet effects',async()=>{
 await db.exec("update agency_withdrawal_cycles set status='closed' where id=80");await actor(2);const r=await create(1000);assert.equal(r.success,true);const before=await wallet();
 await db.exec("create function fail_reset_audit() returns trigger language plpgsql as $$begin if NEW.event_type='withdrawal_reset' then raise exception 'audit_failed';end if;return NEW;end$$;create trigger fail_reset_audit before insert on wallet_events for each row execute function fail_reset_audit()");
 await actor(1);await assert.rejects(()=>reset(r.request_id),/audit_failed/);assert.deepEqual(await wallet(),before);assert.equal((await db.query('select state from famo_private.withdrawal_funding where request_id=$1',[r.request_id])).rows[0].state,'reserved');
});
console.log(`${count} isolated withdrawal source tests passed; full payout/finalization integration remains pending.`);await db.close();

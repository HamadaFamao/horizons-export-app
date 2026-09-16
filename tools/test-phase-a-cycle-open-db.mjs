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
if(process.env.PHASE_A_WITHDRAWAL_FIXTURE){
 fs.writeFileSync(process.env.PHASE_A_WITHDRAWAL_FIXTURE,bootstrap.join(';\n')+`;\ninsert into wallets(user_id,gems,gems_on_hold) values('${id(2)}',5000,0);`);
 await db.close();process.exit(0);
}
let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
await db.exec(`create table agencies(id uuid primary key,owner_user_id uuid);
 create table agency_memberships(agency_id uuid,user_id uuid,left_at timestamptz);
 create table cycle_clients(agent_id uuid,client_id uuid);
 create view v_agent_clients as select * from cycle_clients;
 insert into profiles(id) values('${id(4)}'),('${id(5)}'),('${id(6)}'),('${id(7)}');
 insert into wallets(user_id,gems,gems_on_hold) values('${id(4)}',120,0),('${id(5)}',80,0),('${id(6)}',300,0),('${id(7)}',70,0);
 insert into cycle_clients values('${id(4)}','${id(5)}'),('${id(6)}','${id(7)}');`);
await db.exec(fs.readFileSync('supabase/migrations/20260915212749_phase_a_cycle_open_authority.sql','utf8'));
const balances=async()=> (await db.query('select user_id,gems,gems_on_hold from wallets order by user_id')).rows;
await test('ordinary caller cannot use Admin Cycle opener to seize another users wallet',async()=>{
 await actor(2);const before=await balances();await db.exec('set role authenticated');
 await assert.rejects(()=>db.query("select admin_open_withdrawal_cycle($1,$2,current_date,null)",[id(4),id(2)]),/not_authorized/);
 await db.exec('reset role');assert.deepEqual(await balances(),before);
});
await test('Admin cannot forge the recorded Cycle opener identity',async()=>{
 await actor(1);await assert.rejects(()=>db.query('select admin_open_withdrawal_cycle($1,$2,current_date,null)',[id(4),id(2)]),/forged_cycle_actor/);
});
await test('Admin collection preserves individual wallet hold sources and cannot run twice',async()=>{
 await actor(1);await db.exec('set role authenticated');const r=(await db.query('select admin_open_withdrawal_cycle($1,$2,current_date,null) r',[id(4),id(1)])).rows[0].r;await db.exec('reset role');
 assert.equal(r.success,true);assert.equal(r.locked_total_gems,200);
 assert.deepEqual((await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(4)])).rows[0],{gems:0,gems_on_hold:120});
 assert.deepEqual((await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(5)])).rows[0],{gems:0,gems_on_hold:80});
 const before=await balances();assert.equal((await db.query('select admin_open_withdrawal_cycle($1,$2,current_date,null) r',[id(4),id(1)])).rows[0].r.error,'cycle_already_exists');assert.deepEqual(await balances(),before);
});
await test('Agent collection deducts own Gems and credits the combined hold in one wallet UPDATE',async()=>{
 await actor(6);await db.exec('set role authenticated');const r=(await db.query('select agent_open_withdrawal_cycle(current_date,null) r')).rows[0].r;await db.exec('reset role');
 assert.equal(r.success,true);assert.equal(r.locked_total_gems,370);
 assert.deepEqual((await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(6)])).rows[0],{gems:0,gems_on_hold:370});
 assert.deepEqual((await db.query('select gems,gems_on_hold from wallets where user_id=$1',[id(7)])).rows[0],{gems:0,gems_on_hold:0});
 const before=await balances();assert.equal((await db.query('select agent_open_withdrawal_cycle(current_date,null) r')).rows[0].r.message,'cycle_already_exists');assert.deepEqual(await balances(),before);
});
await test('user without existing agency client context cannot collect another balance',async()=>{
 await actor(2);const before=await balances();assert.equal((await db.query('select agent_open_withdrawal_cycle(current_date,null) r')).rows[0].r.error,'not_an_agent_or_no_clients');assert.deepEqual(await balances(),before);
});
console.log(`${count} isolated Cycle opening tests passed. Membership-view fixture is synthetic; modern tier/commission helpers still require combined integration.`);
await db.close();


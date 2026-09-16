import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema famo_private;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function can_manage_live_room(uuid,uuid) returns boolean language sql as $$select $1='${id(10)}' and $2='${id(1)}'$$;
 create table profiles(id uuid primary key);insert into profiles values('${id(1)}'),('${id(2)}');
 create table live_rooms(id uuid primary key,is_locked boolean default false,lock_pin text,lock_expires_at timestamptz);
 insert into live_rooms(id) values('${id(10)}');
 create table wallets(user_id uuid primary key,coins integer,updated_at timestamptz);insert into wallets values('${id(1)}',20000,now());
 create table wallet_events(user_id uuid,event_type text,coins_delta integer,description text,meta jsonb);
 grant usage on schema auth to authenticated;grant select,update on live_rooms to authenticated;`);
await db.exec(fs.readFileSync('supabase/migrations/20260915201512_phase_a_room_lock_atomic_charge.sql','utf8'));
const actor=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
const call=async(key,hours=24,pin='1234',locked=true)=>(await db.query('select set_room_lock_secure($1,$2,$3,$4,$5) r',[id(10),locked,hours,pin,id(key)])).rows[0].r;
const coins=async()=>(await db.query('select coins from wallets')).rows[0].coins;
let count=0;const test=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
await actor(2);await db.exec('set role authenticated');
await test('non-manager cannot purchase or toggle another room lock',()=>assert.rejects(()=>call(20),/room_management_required/));
await db.exec('reset role');await actor(1);await db.exec('set role authenticated');
await test('direct API lock and free plan forgery rejected',async()=>{
 await assert.rejects(()=>db.exec("update live_rooms set is_locked=true,lock_expires_at=now()+interval '1 year'"),/use_authorized_room_lock/);
 await assert.rejects(()=>call(21,0),/active_lock_plan_required/);
});await db.exec('reset role');
await test('paid lock and identical retry charge 500 once',async()=>{
 const before=await coins();await db.exec('set role authenticated');assert.equal((await call(22)).coins_spent,500);assert.equal((await call(22)).replayed,true);await db.exec('reset role');assert.equal(await coins(),before-500);
 await assert.rejects(()=>call(22,168),/request_conflict/);
});
await test('unlock/relock reuses paid plan without another debit',async()=>{
 const before=await coins();await call(23,0,null,false);assert.equal((await call(24,0,'4567')).coins_spent,0);assert.equal(await coins(),before);
});
await test('package prices remain 3000 and 10000',async()=>{assert.equal((await call(25,168)).coins_spent,3000);assert.equal((await call(26,720)).coins_spent,10000);});
await test('insufficient balance changes neither room nor ledger',async()=>{
 await db.exec('update wallets set coins=0');const before=(await db.query('select * from live_rooms')).rows;await assert.rejects(()=>call(27),/insufficient_coins/);assert.deepEqual((await db.query('select * from live_rooms')).rows,before);
});
await test('audit failure rolls back debit, room and retry marker',async()=>{
 await db.exec("update wallets set coins=1000;create function audit_failure() returns trigger language plpgsql as $$begin raise exception 'audit_failed';end$$;create trigger audit_failure before insert on wallet_events for each row execute function audit_failure()");
 const before=(await db.query('select * from live_rooms')).rows;await assert.rejects(()=>call(28),/audit_failed/);assert.equal(await coins(),1000);assert.deepEqual((await db.query('select * from live_rooms')).rows,before);assert.equal((await db.query('select count(*)::int n from famo_private.room_lock_requests where request_id=$1',[id(28)])).rows[0].n,0);
});
await test('server expiry cannot prematurely unlock an active plan',async()=>{
 assert.equal((await db.query('select expire_room_lock($1) expired',[id(10)])).rows[0].expired,false);
 await db.exec("update live_rooms set lock_expires_at=now()-interval '1 minute'");await actor(2);await db.exec('set role authenticated');assert.equal((await db.query('select expire_room_lock($1) expired',[id(10)])).rows[0].expired,true);await db.exec('reset role');
});
console.log(`${count} isolated Room Lock security/atomicity cases passed; real room triggers remain an integration gate.`);await db.close();

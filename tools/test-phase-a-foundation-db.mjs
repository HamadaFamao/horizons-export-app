import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
process.on('uncaughtException',error=>{console.error(error.message,error.detail||'',error.where||'');process.exit(1);});
const db = new PGlite();
const bootstrapSQL=[];const execute=db.exec.bind(db);
db.exec=async sql=>{bootstrapSQL.push(sql);return execute(sql);};
const catalog = JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json','utf8'));
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let passed = 0;
async function check(name, fn) { await fn(); console.log('PASS',name); passed++; }
async function actor(n) { await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n ? id(n) : '']); }
async function deny(fn, pattern) { await assert.rejects(fn,pattern); }
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema famo_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql as $$select current_setting('role',true)$$;
grant usage on schema auth to authenticated,anon;
create function public.room_voice_access(uuid) returns boolean language sql as $$select $1='${id(10)}'::uuid$$;`);
await db.exec(`create function public.can_manage_live_room(uuid,uuid) returns boolean language sql as $$select $1='${id(10)}'::uuid and $2='${id(1)}'::uuid$$;`);
// Use live column/check/unique definitions; omit external FKs only. No production data.
for (const t of catalog.tables.filter(t=>['wallets','wallet_events','global_messages','room_spin_sessions','room_spin_players','room_ludo_sessions','sent_gifts','live_room_gift_events','live_room_pk_sessions','live_room_pk_participants'].includes(t.name))) {
  for(const c of t.columns) {
    const match = c.default?.match(/nextval\('([^']+)'/);
    if(match) await db.exec(`create sequence if not exists ${match[1]}`);
  }
  const cols=t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`);
  const constraints=(t.constraints||[]).filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`);
  await db.exec(`create table public.${t.name}(${[...cols,...constraints].join(',')});`);
}
await db.exec(`create table profiles(id uuid primary key,staff_role text,admin_role text,isadmin boolean default false);
grant select,insert,update on profiles to authenticated;
insert into profiles(id) values('${id(1)}'),('${id(2)}');
insert into profiles(id,staff_role) values('${id(4)}','manager');
grant select,insert,update,delete,truncate on live_room_pk_sessions,live_room_pk_participants,live_room_gift_events to authenticated,anon;
grant select,insert,update,delete,truncate on global_messages to authenticated;
grant insert(message),update(message) on global_messages to authenticated;
alter table global_messages enable row level security;
create policy "Anyone can read global messages" on global_messages for select to authenticated using(true);
create policy "Users can insert own global messages" on global_messages for insert to authenticated with check(user_id=auth.uid());
insert into wallets(user_id,coins) values('${id(1)}',1000),('${id(2)}',1000),('${id(3)}',0);`);
const originals=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json','utf8'));
const helpers=['grant_user_reward','update_balance_with_audit','add_reward','add_reward_points','process_referral_commission_on_recharge','convert_gems_to_coins_test','request_gem_withdrawal_test','save_ludo_move'];
for(const fn of originals.filter(f=>[...helpers,'increment_live_room_pk_score','guard_profile_staff_authority'].includes(f.name))) await db.exec(fn.definition);
await db.exec('create trigger guard_profile_staff_authority before insert or update of staff_role,isadmin on profiles for each row execute function guard_profile_staff_authority()');
for(const file of ['20260915181443_phase_a_community_message_security.sql','20260915181737_phase_a_purchase_and_spin_guards.sql','20260915182306_phase_a_pk_score_provenance.sql','20260915182456_phase_a_privileged_helpers.sql','20260915183057_phase_a_spin_settlement.sql']) {
  await db.exec(fs.readFileSync(`supabase/migrations/${file}`,'utf8'));
}
const send=async(text='hello',key=101,room=10)=>(await db.query('select send_community_global_message($1,$2,$3) result',[id(room),text,id(key)])).rows[0].result;
if(process.env.PHASE_A_FOUNDATION_FIXTURE)fs.writeFileSync(process.env.PHASE_A_FOUNDATION_FIXTURE,bootstrapSQL.join('\n;\n')+'\n;\n');
const coins=async(n)=>(await db.query('select coins from wallets where user_id=$1',[id(n)])).rows[0].coins;
await check('anonymous sender rejected',async()=>{await actor(null);await deny(()=>send(),/not_authenticated/);});
await check('100 Coin message + audit saved atomically',async()=>{await actor(1);await send();assert.equal(await coins(1),900);assert.equal((await db.query('select count(*)::int n from wallet_events')).rows[0].n,1);});
await check('identical retry returns original message without charge',async()=>{const a=await send(),b=await send();assert.equal(a.id,b.id);assert.equal(a.replayed,true);assert.equal(await coins(1),900);});
await check('request key with changed payload rejected',()=>deny(()=>send('different',101),/request_conflict/));
await check('server cooldown rejects new request without mutation',async()=>{const r=await send('next',102);assert.equal(r.error,'cooldown');assert.equal(await coins(1),900);});
await check('cooldown survives a new authenticated session',async()=>{await actor(2);await actor(1);assert.equal((await send('next',102)).error,'cooldown');});
await check('five minute boundary uses backend time',async()=>{await db.exec("update global_messages set created_at=clock_timestamp()-interval '299 seconds'");assert.equal((await send('next',102)).error,'cooldown');await db.exec("update global_messages set created_at=clock_timestamp()-interval '300 seconds'");assert.equal((await send('next',102)).success,true);});
await check('blank and 101-character messages rejected',async()=>{await actor(2);for(const t of [' ', 'أ'.repeat(101)])await deny(()=>send(t,103),/invalid_message/);});
await check('100 Unicode codepoints accepted',async()=>{await actor(2);assert.equal((await send('🎙'.repeat(100),103)).success,true);});
await check('invalid room access denied without debit',async()=>{await actor(3);await deny(()=>send('hello',104,11),/room_access_denied/);assert.equal(await coins(3),0);});
await check('insufficient balance cannot insert message',async()=>{await actor(3);await deny(()=>send('hello',104),/insufficient_coins/);assert.equal((await db.query('select count(*)::int n from global_messages where user_id=$1',[id(3)])).rows[0].n,0);});
await check('audit failure rolls back debit and message',async()=>{
  await actor(3);await db.query('update wallets set coins=500 where user_id=$1',[id(3)]);
  await db.exec("create function fail_audit() returns trigger language plpgsql as $$begin raise exception 'injected_failure'; end$$; create trigger fail_audit before insert on wallet_events for each row execute function fail_audit();");
  await deny(()=>send('failure',105),/injected_failure/);assert.equal(await coins(3),500);
  assert.equal((await db.query('select count(*)::int n from global_messages where request_id=$1',[id(105)])).rows[0].n,0);
  await db.exec('drop trigger fail_audit on wallet_events');
});
await check('authenticated direct message writes and column grants blocked',async()=>{
  await db.exec('set role authenticated');
  await deny(()=>db.exec("insert into global_messages(message) values('bypass')"),/permission denied/);
  await deny(()=>db.exec("update global_messages set message='bypass'"),/permission denied/);
  await deny(()=>db.exec('truncate global_messages'),/permission denied/);
  assert.ok((await db.query('select * from global_messages')).rows.length>0);
  await db.exec('reset role');
});
await check('authenticated caller uses RPC successfully',async()=>{await actor(3);await db.exec('set role authenticated');assert.equal((await send('permitted',106)).success,true);await db.exec('reset role');});
await check('package RPC never credits unverified purchase',async()=>{const before=await coins(3);await db.exec('set role authenticated');const r=(await db.query('select purchase_recharge_package(1) result')).rows[0].result;assert.equal(r.error,'online_purchase_unavailable');await db.exec('reset role');assert.equal(await coins(3),before);});
await db.query("insert into room_spin_sessions(id,created_by,max_players,entry_cost) values($1,$2,2,100)",[id(20),id(1)]);
await db.query('insert into room_spin_players(session_id,user_id,seat_number) values($1,$2,1),($1,$3,2)',[id(20),id(1),id(2)]);
const cancel=async(session=20,user=1)=>(await db.query('select cancel_spin_session($1,$2) result',[id(session),id(user)])).rows[0].result;
await check('forged cancellation identity rejected',async()=>{await actor(2);await deny(()=>cancel(),/not_authorized/);await deny(()=>cancel(20,2),/not_authorized/);});
await check('cancel before start refunds once and audits each player',async()=>{await actor(1);const a=await coins(1),b=await coins(2);await db.exec('set role authenticated');await cancel();await cancel();await db.exec('reset role');assert.equal(await coins(1),a+100);assert.equal(await coins(2),b+100);assert.equal((await db.query("select count(*)::int n from wallet_events where event_type='spin_refund'")).rows[0].n,2);});
await check('started and settled games cannot be refunded',async()=>{for(const state of ['spinning','finished']){await db.query('update room_spin_sessions set status=$1 where id=$2',[state,id(20)]);assert.equal((await cancel()).error,'Cannot cancel after start');}});
await check('missing recipient wallet rolls back whole refund',async()=>{
  await db.query("insert into room_spin_sessions(id,created_by,max_players,entry_cost) values($1,$2,2,100)",[id(21),id(1)]);
  await db.query('insert into room_spin_players(session_id,user_id,seat_number) values($1,$2,1),($1,$3,2)',[id(21),id(1),id(99)]);
  const before=await coins(1);await deny(()=>cancel(21),/refund_wallet_missing/);assert.equal(await coins(1),before);
  assert.equal((await db.query('select count(*)::int n from room_spin_players where session_id=$1 and refunded_at is not null',[id(21)])).rows[0].n,0);
});
await check('arbitrary economic helpers no longer executable by user or anon',async()=>{
  for(const name of helpers){const rows=(await db.query("select has_function_privilege('authenticated',p.oid,'EXECUTE') a,has_function_privilege('anon',p.oid,'EXECUTE') b from pg_proc p where proname=$1",[name])).rows;assert.ok(rows.length);for(const r of rows){assert.equal(r.a,false);assert.equal(r.b,false);}}
});
await check('ordinary user cannot promote own admin_role',async()=>{await actor(1);await db.exec('set role authenticated');await deny(()=>db.query("update profiles set admin_role='admin' where id=$1",[id(1)]),/staff_authority_change_requires_manager/);await db.exec('reset role');});
await check('existing manager can still assign staff authority',async()=>{await actor(4);await db.exec('set role authenticated');await db.query("update profiles set admin_role='admin' where id=$1",[id(2)]);await db.exec('reset role');assert.equal((await db.query('select admin_role from profiles where id=$1',[id(2)])).rows[0].admin_role,'admin');});
await db.query("insert into live_room_pk_sessions(id,room_id,mode,status,created_by,started_at,ends_at) values($1,$2,'1v1','live',$3,now()-interval '1 minute',now()+interval '1 minute')",[id(30),id(10),id(1)]);
await db.query("insert into live_room_pk_participants(pk_session_id,user_id,side) values($1,$2,'A')",[id(30),id(2)]);
const gift=async(n,room=10)=>{await db.query('insert into live_room_gift_events(room_id,sender_id,receiver_id,gift_id,sent_gift_id,coins_spent) values($1,$2,$3,1,$4,999999)',[id(room),id(1),id(2),n]);};
const score=async()=>(await db.query('select score_a from live_room_pk_sessions where id=$1',[id(30)])).rows[0].score_a;
await check('PK trusts committed gift amount, ignores display amount',async()=>{await db.query('insert into sent_gifts(id,sender_id,recipient_id,gift_id,coins_spent,gems_awarded) values(1,$1,$2,1,100,10)',[id(1),id(2)]);await gift(1);assert.equal(Number(await score()),100);});
await check('same sent gift cannot score twice',async()=>{await gift(1);assert.equal(Number(await score()),100);});
await check('nonexistent ledger gift cannot score',async()=>{await gift(99);assert.equal(Number(await score()),100);});
await check('wrong room and ended session cannot score',async()=>{await db.query('insert into sent_gifts(id,sender_id,recipient_id,gift_id,coins_spent,gems_awarded) values(2,$1,$2,1,100,10)',[id(1),id(2)]);await gift(2,11);await db.query("update live_room_pk_sessions set status='finished' where id=$1",[id(30)]);await gift(2);assert.equal(Number(await score()),100);});
await check('client cannot alter authoritative PK scores or event inputs',async()=>{await actor(1);await db.exec('set role authenticated');await deny(()=>db.query("select increment_live_room_pk_score($1,'A',999)",[id(30)]),/permission denied/);await deny(()=>db.exec('update live_room_pk_sessions set score_a=99999'),/permission denied/);await deny(()=>gift(2),/permission denied/);const r=(await db.query('select get_live_room_pk_score($1) result',[id(30)])).rows[0].result;assert.equal(r.score_a,100);await db.exec('reset role');});
let spin;
await check('unauthorized user cannot create Spin',async()=>{await actor(3);await deny(()=>db.query('select create_spin_session($1,2,100)',[id(10)]),/not_authorized/);});
await check('room manager creates session with fixed server fee',async()=>{await actor(1);await db.exec('set role authenticated');spin=(await db.query('select create_spin_session($1,2,100) result',[id(10)])).rows[0].result;await db.exec('reset role');assert.equal(spin.platform_fee_percent,10);assert.equal(spin.created_by,id(1));});
await check('forged stake actor rejected',async()=>{await actor(1);await deny(()=>db.query('select join_spin_session($1,$2)',[spin.id,id(2)]),/not_authorized/);});
await check('joining deducts one stake despite repeated join',async()=>{await actor(1);const before=await coins(1);await db.query('select join_spin_session($1,$2)',[spin.id,id(1)]);await db.query('select join_spin_session($1,$2)',[spin.id,id(1)]);assert.equal(await coins(1),before-100);await actor(2);await db.query('select join_spin_session($1,$2)',[spin.id,id(2)]);});
let selected;
await check('server chooses one stable winner and refuses client edits',async()=>{await actor(1);selected=(await db.query('select start_spin_session($1) result',[spin.id])).rows[0].result;assert.equal((await db.query('select start_spin_session($1) result',[spin.id])).rows[0].result.winner_id,selected.winner_id);await db.exec('set role authenticated');await deny(()=>db.query('update room_spin_sessions set selected_winner_id=$1 where id=$2',[id(3),spin.id]),/permission denied/);await deny(()=>db.query('update room_spin_players set refunded_at=null where session_id=$1',[spin.id]),/permission denied/);await db.exec('reset role');});
await check('started Spin cannot be refunded or paid early',async()=>{const r=(await db.query('select cancel_spin_session($1,$2) result',[spin.id,id(1)])).rows[0].result;assert.equal(r.error,'Cannot cancel after start');await deny(()=>db.query('select finish_spin_session($1,$2)',[spin.id,selected.winner_seat]),/spin_in_progress/);});
await check('forged winner rejected and genuine result paid once',async()=>{await db.query("update room_spin_sessions set started_at=clock_timestamp()-interval '6 seconds' where id=$1",[spin.id]);await deny(()=>db.query('select finish_spin_session($1,$2)',[spin.id,99]),/winner_mismatch/);const before=(await db.query('select coins from wallets where user_id=$1',[selected.winner_id])).rows[0].coins;const a=(await db.query('select finish_spin_session($1,$2) result',[spin.id,selected.winner_seat])).rows[0].result;const b=(await db.query('select finish_spin_session($1,$2) result',[spin.id,selected.winner_seat])).rows[0].result;assert.equal(a.winner_coins,180);assert.equal(b.replayed,true);assert.equal((await db.query('select coins from wallets where user_id=$1',[selected.winner_id])).rows[0].coins,before+180);});
await db.exec('alter table profiles add column profile_id bigint;update profiles set profile_id=1 where id=\''+id(1)+'\';');
for(const t of catalog.tables.filter(t=>['staff_user_permissions','admin_role_permissions'].includes(t.name))){
 const cols=t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`);
 await db.exec(`create table ${t.name}(${[...cols,...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`)].join(',')});grant select,insert,update,delete on ${t.name} to authenticated;`);
}
await db.exec('grant update(can_manage_finance) on staff_user_permissions to authenticated');
for(const f of originals.filter(f=>['ensure_wallet','is_admin','admin_update_staff_permissions'].includes(f.name)))await db.exec(f.definition);
await db.exec(fs.readFileSync('supabase/migrations/20260915205839_phase_a_staff_permission_sources.sql','utf8'));
await check('NULL staff role cannot use legacy role RPC to escalate',async()=>{
 await actor(1);await db.exec('set role authenticated');
 assert.equal((await db.query("select update_user_staff_role(1,'manager') r")).rows[0].r.success,false);await db.exec('reset role');
 assert.equal((await db.query('select staff_role from profiles where id=$1',[id(1)])).rows[0].staff_role,null);
});
await check('permission table and explicit column grants cannot bypass Admin RPCs',async()=>{
 await actor(1);await db.exec('set role authenticated');
 await deny(()=>db.query('insert into staff_user_permissions(user_id,can_manage_finance) values($1,true)',[id(1)]),/permission denied/);
 await deny(()=>db.exec('update staff_user_permissions set can_manage_finance=true'),/permission denied/);
 await deny(()=>db.exec('delete from admin_role_permissions'),/permission denied/);await db.exec('reset role');
});
await check('authorized manager can still set permissions through existing RPC',async()=>{
 await actor(4);await db.exec('set role authenticated');
 const r=(await db.query('select admin_update_staff_permissions($1,true,true,true,true,true,true,true,true,true,true,true,true,true,true,true,true) r',[id(1)])).rows[0].r;
 assert.equal(r.success,true);await db.exec('reset role');assert.equal((await db.query('select can_manage_finance from staff_user_permissions where user_id=$1',[id(1)])).rows[0].can_manage_finance,true);
});
await check('ordinary user cannot invoke Admin permissions RPC',async()=>{
 await actor(1);await db.exec('set role authenticated');
 assert.equal((await db.query('select admin_update_staff_permissions($1,true,true,true,true,true,true,true,true,true,true,true,true,true,true,true,true) r',[id(1)])).rows[0].r.success,false);await db.exec('reset role');
});
await check('internal wallet initializer is no longer a public arbitrary-user lookup',async()=>{
 await actor(1);await db.exec('set role authenticated');await deny(()=>db.query('select ensure_wallet($1)',[id(2)]),/permission denied/);await db.exec('reset role');
 assert.equal((await db.query("select has_function_privilege('service_role','public.ensure_wallet(uuid)','EXECUTE') a")).rows[0].a,true);
});
console.log(`${passed} foundation database checks passed. Not a complete Phase A economy certification; no real multi-connection concurrency or LiveKit tests.`);
await db.close();

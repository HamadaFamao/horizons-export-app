import fs from 'node:fs';
import assert from 'node:assert/strict';
import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { pg_trgm } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/contrib/pg_trgm.js';
import { accountMigrationChecks } from './phase-a-account-migration-checks.mjs';
import { combinedFundingChecks } from './phase-a-combined-funding-checks.mjs';
import { legacyRaceFixture, legacyRaceChecks, legacyRaceChangedEvidenceCheck } from './phase-a-legacy-race-checks.mjs';

// Rehearse the complete unpublished Phase A sequence against the captured schema.
// No Production credentials, requests or real user rows are loaded by this test.
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const functions=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
const metadata=JSON.parse(fs.readFileSync('docs/security-review/phase-a/schema-metadata-before.json','utf8').replace(/^\uFEFF/,'' ));
const db=new PGlite({extensions:{pg_trgm}});
const q=s=>'"'+s.replaceAll('"','""')+'"';
process.on('uncaughtException',e=>{console.error(e.message,e.detail||'',e.where||'');process.exit(1);});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create schema storage;create schema extensions;create schema famo_private;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,raw_app_meta_data jsonb,created_at timestamptz,updated_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.role() returns text language sql as $$select current_setting('role',true)$$;
 create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth,public to anon,authenticated,service_role;
 create extension pg_trgm;set check_function_bodies=off;`);
for(const t of catalog.tables){
 for(const c of t.columns){const m=c.default?.match(/nextval\('([^']+)'/);if(m)await db.exec(`create sequence if not exists ${m[1]}`);}
 const columns=t.columns.map(c=>{
  const identity=metadata.identities.find(x=>x.schema===t.schema&&x.table===t.name&&x.column===c.name)?.identity;
  const generated=metadata.generated?.find(x=>x.schema===t.schema&&x.table===t.name&&x.column===c.name)?.expression;
  return `${q(c.name)} ${c.type}${identity?' generated '+identity+' as identity':generated?' generated always as ('+generated+') stored':c.default?' default '+c.default:''}${c.notnull?' not null':''}`;
 });
 await db.exec(`create table ${q(t.schema)}.${q(t.name)}(${[...columns,...(t.constraints||[]).filter(c=>c.type!=='f').map(c=>`constraint ${q(c.name)} ${c.definition}`)].join(',')})`);
 if(t.rls)await db.exec(`alter table ${q(t.schema)}.${q(t.name)} enable row level security`);
}
// Read-only Production check confirmed this serial ownership and API sequence
// usage. The older table snapshot captured nextval but not pg_depend/sequence ACL.
await db.exec('alter sequence public.recharge_packages_id_seq owned by public.recharge_packages.id;grant usage on sequence public.recharge_packages_id_seq to authenticated');
for(const t of catalog.tables)for(const c of (t.constraints||[]).filter(c=>c.type==='f'))await db.exec(`alter table ${q(t.schema)}.${q(t.name)} add constraint ${q(c.name)} ${c.definition}`);
for(const i of metadata.indexes){
 if(!catalog.tables.some(t=>t.schema===i.schema&&t.name===i.table))continue;
 await db.exec(i.definition.replace('CREATE UNIQUE INDEX ','CREATE UNIQUE INDEX IF NOT EXISTS ').replace('CREATE INDEX ','CREATE INDEX IF NOT EXISTS '));
}
for(const f of functions)await db.exec(f.definition);
// View dependencies are ordered by the database, not their snapshot JSON order.
let pending=[...catalog.views];
while(pending.length){const remaining=[];let lastError;
 for(const v of pending){try{await db.exec(`create view ${q(v.schema)}.${q(v.name)} as ${v.definition}`);}catch(e){remaining.push(v);lastError=e;}}
 if(remaining.length===pending.length)throw new Error(`Unresolved view ${remaining[0].name}: ${lastError.message}`);
 pending=remaining;
}
for(const t of catalog.triggers)await db.exec(t.definition);
for(const p of catalog.policies)await db.exec(`create policy ${q(p.policyname)} on ${q(p.schemaname)}.${q(p.tablename)} as ${p.permissive} for ${p.cmd} to ${p.roles.map(q).join(',')}${p.qual?' using ('+p.qual+')':''}${p.with_check?' with check ('+p.with_check+')':''}`);
for(const g of catalog.grants)if(['anon','authenticated','service_role'].includes(g.grantee))await db.exec(`grant ${g.privilege_type} on ${q(g.table_schema)}.${q(g.table_name)} to ${q(g.grantee)}`);
for(const f of functions){
 const reg=(await db.query('select p.oid::regprocedure::text as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.proname=$2 and pg_get_function_identity_arguments(p.oid)=$3',[f.schema,f.name,f.args])).rows[0];
 if(!reg)throw new Error(`Function signature missing: ${f.schema}.${f.name}(${f.args})`);
 await db.exec(`revoke all on function ${reg.signature} from public,anon,authenticated`);
 for(const role of ['anon','authenticated'])if(f[role])await db.exec(`grant execute on function ${reg.signature} to ${role}`);
}
const migrations=fs.readdirSync('supabase/migrations').filter(n=>n.includes('_phase_a_')&&n.endsWith('.sql')).sort();
await legacyRaceFixture(db);
await legacyRaceChangedEvidenceCheck(db);
if(process.env.PHASE_A_ATOMIC_REHEARSAL==='1'){
 await db.exec('create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[])');
 const bundle=fs.readFileSync('.vercel/phase-a-release/cutover.sql','utf8');
 const originalGrant=(await db.query("select has_table_privilege('authenticated','wallets','UPDATE') allowed")).rows[0].allowed;
 await assert.rejects(()=>db.exec(bundle.replace(/COMMIT;\s*$/,"DO $fail$BEGIN RAISE EXCEPTION 'injected_cutover_failure';END $fail$;COMMIT;")),/injected_cutover_failure/);
 await db.exec('rollback');
 assert.equal((await db.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n,0);
 assert.equal((await db.query("select status from room_race_sessions where id='1a56cca5-06d5-4ec1-9689-150952ebb112'")).rows[0].status,'waiting');
 assert.equal((await db.query("select has_table_privilege('authenticated','wallets','UPDATE') allowed")).rows[0].allowed,originalGrant);
 assert.equal((await db.query("select to_regclass('famo_private.legacy_game_manual_reviews') r")).rows[0].r,null);
 await db.exec(bundle);
 assert.equal((await db.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n,migrations.length);
 console.log('PASS atomic cutover: injected failure rolls back DDL, permissions, quarantine and history; retry commits all migrations');
}else{
 for(const migration of migrations){await db.exec(fs.readFileSync('supabase/migrations/'+migration,'utf8'));console.log('PASS migration',migration);}
}
const access=await db.query("select has_table_privilege('authenticated','wallets','UPDATE') allowed");
assert.equal(access.rows[0].allowed,false);
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const actor=async n=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?id(n):'']);
await db.exec(`insert into auth.users(id,email) values('${id(1)}','admin@example.test'),('${id(2)}','sender@example.test'),('${id(3)}','recipient@example.test'),('${id(4)}','agency@example.test');
 insert into profiles(id,name,avatar_url,isadmin,staff_role) values
 ('${id(1)}','Admin','https://example.test/admin.webp',true,'manager'),
 ('${id(2)}','Sender','https://example.test/sender.webp',false,null),
 ('${id(3)}','Recipient','https://example.test/recipient.webp',false,null),
 ('${id(4)}','Agency','https://example.test/agency.webp',false,null);
 insert into wallets(user_id,coins,gems) values('${id(1)}',0,0),('${id(2)}',1000,0),('${id(3)}',0,0),('${id(4)}',0,0)
 on conflict(user_id) do update set coins=excluded.coins,gems=excluded.gems;
 insert into gift_catalog(id,name_en,cost,gems_awarded,is_active,is_profile_gift_enabled,is_room_gift_enabled) values(1,'Fixture Gift',100,40,true,true,true);
 insert into agencies(id,name,owner_user_id) values('${id(50)}','Fixture Agency','${id(4)}');
 insert into agency_memberships(agency_id,user_id,withdrawal_method,joined_at) values('${id(50)}','${id(3)}','agent',now()-interval '1 day');`);
await actor(2);await db.exec('set role authenticated');
await assert.rejects(()=>db.query('update wallets set coins=999999 where user_id=$1',[id(2)]),/permission denied/);
const giftArgs=[id(100),'profile',JSON.stringify({p_receiver_id:id(3),p_gift_id:1})];
const result=(await db.query('select send_gift_request($1,$2,$3::jsonb) r',giftArgs)).rows[0].r;
assert.equal(result.result.success,true);
assert.equal((await db.query('select send_gift_request($1,$2,$3::jsonb) r',giftArgs)).rows[0].r.replayed,true);
await db.exec('reset role');
assert.equal((await db.query('select coins from wallets where user_id=$1',[id(2)])).rows[0].coins,900);
assert.equal((await db.query('select gems from wallets where user_id=$1',[id(3)])).rows[0].gems,40);
assert.equal((await db.query('select locked_gems from agency_withdrawal_cycles where agency_user_id=$1',[id(4)])).rows[0].locked_gems,8);
console.log('PASS combined real FK/trigger chain: authenticated gift, wallet protection, recipient Gems, Agency first commission and retry');
const profileId=async n=>(await db.query('select profile_id from profiles where id=$1',[id(n)])).rows[0].profile_id;
const agentProfile=await profileId(2),recipientProfile=await profileId(3);
await actor(1);
await db.query("insert into recharge_agents(name,user_id,profile_id,is_active) values('Fixture Agent',$1,$2,true)",[id(2),agentProfile]);
await db.exec('set role authenticated');
assert.equal((await db.query("select admin_add_coins_to_recharge_agent($1,500,'fixture') r",[agentProfile])).rows[0].r.success,true);
assert.equal((await db.query("select admin_add_coins_to_user($1,10,'fixture') r",[recipientProfile])).rows[0].r.success,true);
await db.query("select set_vip_status($1,3,interval '30 days')",[id(3)]);
await actor(2);
assert.equal((await db.query("select recharge_agent_send_coins($1,100,'fixture') r",[recipientProfile])).rows[0].r.success,true);
await assert.rejects(()=>db.query("select admin_add_coins_to_user($1,999,'forgery')",[agentProfile]),/not_authorized/);
await assert.rejects(()=>db.query("select set_vip_status($1,3,interval '30 days')",[id(2)]),/online_activation_unavailable/);
await assert.rejects(()=>db.query("update profiles set admin_role='admin',isadmin=true where id=$1",[id(2)]),/staff_authority_change_requires_manager/);
assert.equal((await db.query('select claim_daily_reward($1) r',[id(2)])).rows[0].r.points_added,5);
assert.equal((await db.query('select claim_daily_reward($1) r',[id(2)])).rows[0].r.already_claimed,true);
await db.exec('reset role');
assert.equal((await db.query('select coins from wallets where user_id=$1',[id(3)])).rows[0].coins,110);
assert.equal((await db.query('select get_recharge_agent_available_balance($1) b',[id(2)])).rows[0].b,400);
assert.equal((await db.query('select is_vip from profiles where id=$1',[id(3)])).rows[0].is_vip,true);
console.log('PASS combined Admin recharge, Agent transfer, VIP authorization, admin_role protection and repeat-safe daily rewards');
await actor(null);
await db.query("insert into live_rooms(id,public_room_id,owner_user_id,title,status,is_active,avatar_url) values($1,987650,$2,'Fixture Room','active',true,'https://example.test/room.webp')",[id(60),id(1)]);
await actor(1);await db.exec('set role authenticated');
const pk=(await db.query("select create_live_room_pk_session($1,'1v1','Fixture PK',null,$2::jsonb) r",[id(60),JSON.stringify([{user_id:id(2),side:'A',seat_no:1},{user_id:id(3),side:'B',seat_no:2}])])).rows[0].r;
assert.equal(pk.success,true);
await db.query('select start_live_room_pk_session($1,30)',[pk.pk_session_id]);
await assert.rejects(()=>db.query("select finish_live_room_pk_session($1,'B',$2)",[pk.pk_session_id,id(3)]),/pk_not_finished/);
await actor(2);
await assert.rejects(()=>db.query("select finish_live_room_pk_session($1,'B',$2)",[pk.pk_session_id,id(3)]),/not_authorized/);
await assert.rejects(()=>db.query('select increment_live_room_pk_score($1,\'A\',999)',[pk.pk_session_id]),/permission denied/);
await assert.rejects(()=>db.query('select close_agency_cycle_after_payment($1,current_date)',[id(4)]),/permission denied/);
await db.exec('reset role');
// Advance the synthetic test clock/state; no Production session is changed.
await db.query("update live_room_pk_sessions set score_a=100,score_b=0,ends_at=now()-interval '1 second' where id=$1",[pk.pk_session_id]);
await actor(1);await db.exec('set role authenticated');
const finished=(await db.query("select finish_live_room_pk_session($1,'B',$2) r",[pk.pk_session_id,id(3)])).rows[0].r;
assert.equal(finished.winner_side,'A');assert.equal(finished.winner_user_id,id(2));
assert.equal((await db.query("select finish_live_room_pk_session($1,'B',$2) r",[pk.pk_session_id,id(3)])).rows[0].r.replayed,true);
await db.exec('reset role');
console.log('PASS combined PK authority: forged score denied, early/foreign finish denied, winner derived server-side and replay-safe');
const exposedEconomic=(await db.query(`select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as args,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('public','famo_private') and p.prosecdef and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))
 and p.prosrc ~* '(insert\\s+into|update|delete\\s+from)\\s+(public\\.)?(wallets|reward_history|rewards|subscriptions|recharge_agent_topups|agency_withdrawal_cycles|gem_withdrawal_requests|sent_gifts|live_room_pk_sessions)'
 order by n.nspname,p.proname`)).rows;
fs.writeFileSync('docs/security-review/phase-a/economic-entrypoints-local.json',JSON.stringify(exposedEconomic,null,2)+'\n');
await accountMigrationChecks(db,id);
await actor(1);await db.exec('set role authenticated');
const packageRow=(await db.query("insert into recharge_packages(name,price_usd,base_coins,bonus_percentage,is_active) values('Security fixture',1,100,0,true) returning id")).rows[0].id;
await db.query('update recharge_packages set price_usd=2 where id=$1',[packageRow]);
await actor(2);
assert.equal((await db.query('update recharge_packages set price_usd=0.000001 where id=$1 returning id',[packageRow])).rows.length,0);
assert.equal((await db.query('delete from recharge_packages where id=$1 returning id',[packageRow])).rows.length,0);
await assert.rejects(()=>db.query("insert into recharge_packages(name,price_usd,base_coins) values('Forged',0.000001,999999)"),/row-level security/);
for(const table of ['recharge_packages','recharge_agent_discount_tiers','profiles','app_settings','wallet_events','balance_audit','audit_log','admin_audit_log','cycle_state_changes','withdrawal_history','member_removal_audit','recharge_agents','agencies','agency_referrals','agency_referral_earnings','agency_member_monthly_gems','agency_withdrawal_overrides','gem_conversions'])await assert.rejects(()=>db.exec(`truncate ${table} cascade`),/permission denied/);
await db.exec('reset role;set role anon');
assert.equal(Number((await db.query('select price_usd from recharge_packages where id=$1',[packageRow])).rows[0].price_usd),2);
await assert.rejects(()=>db.query('update recharge_packages set price_usd=0 where id=$1',[packageRow]),/permission denied/);
await db.exec('reset role');
console.log('PASS economic configuration: Admin edit and public reads preserved; anonymous/user price manipulation, deletion and catalog/tier TRUNCATE denied');
await combinedFundingChecks(db,id);
await legacyRaceChecks(db);
console.log(`${migrations.length} migrations rehearsed together, with captured table constraints/FKs, indexes, triggers, policies and grants. Auth platform services are synthetic; this is not Production verification.`);
await db.close();


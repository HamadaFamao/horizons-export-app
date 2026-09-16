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

await db.exec(fs.readFileSync("supabase/migrations/20260916022052_shared_content_messages.sql","utf8"));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let passed=0;
const check=(label,value)=>{assert.ok(value,label);passed++;console.log('PASS',label);};
await db.exec(`grant usage on all sequences in schema public to authenticated;
 insert into auth.users(id,email) values('${id(1)}','sharing-one@example.test'),('${id(2)}','sharing-two@example.test'),('${id(3)}','sharing-three@example.test');
 insert into profiles(id,name,avatar_url,vip_until) values('${id(1)}','Sender','https://example.test/one.webp',now()+interval '1 day'),('${id(2)}','Receiver','https://example.test/two.webp',null),('${id(3)}','Outsider','https://example.test/three.webp',null);
 insert into threads(id,user_a,user_b,open_until) values('${id(10)}','${id(1)}','${id(2)}',now()+interval '1 day');
 insert into posts(id,user_id,type,caption,media_url,visibility) overriding system value values(60,'${id(1)}','video','Public video','https://example.test/video.mp4','public'),(61,'${id(1)}','photo','Private photo','https://example.test/private.webp','private');`);
const actor=async n=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?id(n):'']);await db.exec(n?'set role authenticated':'set role anon');};
const send=(request=100,content={version:1,kind:'post',id:'60'},text='')=>db.query('select send_shared_content_message($1,$2,$3::jsonb,$4) r',[id(10),id(request),JSON.stringify(content),text]);
const preview=async post=>(await db.query("select get_shared_content('post',$1) r",[String(post)])).rows[0].r;
await actor(1);
const first=(await send()).rows[0].r;
check('shared video persisted with identity-only payload',first.message.shared_content.id==='60'&&!first.replayed);
await db.exec('reset role');
const beforeUnread=(await db.query('select unread_count from unread_messages where user_id=$1 and thread_id=$2',[id(2),id(10)])).rows;
assert.equal(beforeUnread.length,1);
await actor(1);
check('retry returns original message after lost response',(await send()).rows[0].r.message.id===first.message.id);
check('retry reports replay',(await send()).rows[0].r.replayed);
check('exactly one persisted message',(await db.query('select count(*)::int n from messages where thread_id=$1',[id(10)])).rows[0].n===1);
await db.exec('reset role');
check('retry does not repeat unread triggers',JSON.stringify((await db.query('select unread_count from unread_messages where user_id=$1 and thread_id=$2',[id(2),id(10)])).rows)===JSON.stringify(beforeUnread));
await actor(1);
await assert.rejects(()=>send(100,{version:1,kind:'post',id:'61'}),/share_request_conflict/);passed++;
await assert.rejects(()=>send(101,{version:1,kind:'post',id:'60',media_url:'secret'}),/invalid_shared_content/);passed++;
await assert.rejects(()=>db.query('update messages set client_request_id=null where id=$1',[first.message.id]),/shared_message_immutable/);passed++;
await db.query('update messages set deleted_for_user_a=true where id=$1',[first.message.id]);
check('delete-for-me is compatible',(await send()).rows[0].r.message.deleted_for_user_a);
check('owner sees own private photo',(await preview(61)).available);
await actor(2);
check('recipient sees public video',(await preview(60)).media_url==='https://example.test/video.mp4');
check('recipient gets no private metadata',JSON.stringify(await preview(61))==='{"available":false}');
await db.query('update messages set seen_at=now() where id=$1',[first.message.id]);passed++;
check('recipient reload finds canonical attachment',(await db.query('select shared_content from messages where thread_id=$1',[id(10)])).rows[0].shared_content.id==='60');
await actor(3);
check('outsider cannot read chat',(await db.query('select * from messages where thread_id=$1',[id(10)])).rows.length===0);
await assert.rejects(()=>send(102),/share_not_authorized/);passed++;
await actor(null);
check('anonymous public post remains public',(await preview(60)).available);
check('anonymous private post has no metadata',!(await preview(61)).available);
await assert.rejects(()=>send(103),/permission denied/);passed++;
await db.exec('reset role');
await db.exec(`update posts set visibility='friends' where id=61;insert into user_follows(follower_id,following_id) values('${id(2)}','${id(1)}');`);
await actor(2);check('one-way follow does not grant friends-only access',!(await preview(61)).available);
await db.exec('reset role');await db.exec(`insert into user_follows(follower_id,following_id) values('${id(1)}','${id(2)}');`);
await actor(2);check('mutual follow honors approved friends rule',(await preview(61)).available);
await db.exec('reset role');await db.exec("update posts set visibility='followers' where id=61");
await actor(2);check('follower sees followers-only content',(await preview(61)).available);
await db.exec('reset role');await db.exec(`insert into blocks(blocker,blocked) values('${id(1)}','${id(2)}');`);
await actor(2);check('block denies even public preview',!(await preview(60)).available);
await actor(1);await assert.rejects(()=>send(104),/share_recipient_unavailable/);passed++;
await db.exec('reset role');await db.exec(`delete from blocks;update posts set is_active=false where id=60;`);
await actor(2);check('inactive content is unavailable',!(await preview(60)).available);
await db.exec('reset role');await db.exec(`update posts set is_active=true,repost_of=61 where id=60;update posts set visibility='private' where id=61;`);
await actor(2);check('public repost cannot expose private original',!(await preview(60)).available);
await db.exec('reset role');await db.exec(`select set_config('request.jwt.claim.sub','',false);update profiles set vip_until=null where id='${id(1)}';update threads set open_until=now()-interval '1 hour' where id='${id(10)}';`);
await actor(1);await assert.rejects(()=>send(105),/share_chat_locked/);passed++;
await assert.rejects(()=>db.query('update wallets set coins=99999 where user_id=$1',[id(1)]),/permission denied/);passed++;
await db.query('insert into messages(thread_id,sender_id,body) values($1,$2,$3)',[id(10),id(1),'Plain message remains compatible']);passed++;
check('plain message unchanged',(await db.query("select shared_content from messages where body='Plain message remains compatible'")).rows[0].shared_content===null);
console.log(`SHARING DATABASE: ${passed} checks passed after 32 approved Phase A migrations.`);
await db.close();

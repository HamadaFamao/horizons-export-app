// Isolated PostgreSQL integration tests; no Production connection or user mutations.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
const { PGlite } = await import(process.env.FAMO_PGLITE_MODULE || '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js');
const db = new PGlite();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const snapshots = JSON.parse(await readFile('supabase/tests/fixtures/quality-gate-originals.json','utf8'));
const filename = (await readdir('supabase/migrations')).find(n => n.endsWith('_famo_quality_gate.sql'));
const migration = await readFile(`supabase/migrations/${filename}`,'utf8');
const rollback = await readFile('supabase/rollbacks/famo-quality-gate.sql','utf8');
let count=0;
async function check(name, fn) { await fn(); console.log('PASS '+name); count++; }
async function actor(n) { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n ? uid(n) : '']); await db.exec(`set role ${n ? 'authenticated' : 'anon'}`); }
const result = async sql => (await db.query(sql)).rows[0];
const status = async () => (await result('select public.profile_quality_status() q')).q;
const createRoom = (owner,cover=null,status='draft') => db.query('insert into public.live_rooms(owner_user_id,title,avatar_url,status,is_active) values($1,$2,$3,$4,$5) returning *',[uid(owner),'QA',cover,status,status==='active']);
try {
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema famo_private;
    create table auth.users(id uuid primary key,created_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,famo_private to authenticated; grant usage on schema auth to anon;
    create table public.profiles(id uuid primary key,profile_id bigint,name text,avatar_url text,age int,gender text,"from" text,living_in text,living_in_code text,interests text[],is_blocked boolean,last_seen timestamptz,created_at timestamptz,staff_role text,isadmin boolean);
    create table public.wallets(user_id uuid,coins bigint,gems bigint,level bigint,xp bigint);
    create table public.posts(id bigint generated always as identity,user_id uuid);
    create table public.photos(id uuid default gen_random_uuid(),user_id uuid,url text);
    create table public.live_rooms(id uuid primary key default gen_random_uuid(),owner_user_id uuid,title text,avatar_url text,background_url text,status text default 'draft',is_active boolean default false,category text,visibility text,created_at timestamptz default now(),public_room_id bigint,updated_at timestamptz default now());
    create unique index live_rooms_one_active_owner on public.live_rooms(owner_user_id) where is_active;
    create sequence public.live_rooms_public_id_seq start 1011;
    create function public.set_public_room_id() returns trigger language plpgsql as $$begin if new.public_room_id is null then new.public_room_id:=nextval('public.live_rooms_public_id_seq');end if;return new;end$$;
    create trigger public_id before insert on public.live_rooms for each row execute function public.set_public_room_id();
    create table public.live_room_participants(room_id uuid,left_at timestamptz,last_seen_at timestamptz,is_banned boolean);
    create table public.agencies(id uuid primary key,owner_user_id uuid,is_active boolean,banned_at timestamptz);
    create table public.agency_memberships(id bigint generated always as identity,user_id uuid,agency_id uuid,left_at timestamptz);
    create table public.agency_chat_admins(agency_id uuid,user_id uuid,is_active boolean,revoked_at timestamptz);
    create function famo_private.can_manage_rooms() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and staff_role='manager')$$;
    alter table public.profiles enable row level security;
    create policy profiles_read on public.profiles for select using(true);
    create policy profiles_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
    create policy profiles_insert on public.profiles for insert to authenticated with check(id=auth.uid());
    grant select,insert,update on all tables in schema public to authenticated;
    grant select on public.profiles to anon;
    grant usage,select on all sequences in schema public to authenticated;
  `);
  // Extra view fields retain the captured Production view shape.
  const existing = new Set((await db.query("select column_name from information_schema.columns where table_name='profiles'")).rows.map(r=>r.column_name));
  const fields = [...snapshots.views.find(v=>v.viewname==='v_user_profile_with_wallet').definition.matchAll(/p\.([a-z_]+)/g)].map(m=>m[1]);
  for(const field of new Set(fields)) if(!existing.has(field)) await db.exec(`alter table public.profiles add column ${field} text`);
  for(const f of snapshots.functions) await db.exec(f.definition);
  for(const v of snapshots.views) await db.exec(`create view public.${v.viewname} as ${v.definition}`);
  await db.exec('grant select on public.v_profiles_discover,public.vw_discover,public.v_user_profile_with_wallet to anon,authenticated');
  for(let n=1;n<=5;n++) {
    await db.query('insert into auth.users values($1,$2)',[uid(n),n>=3?'2100-01-01':'2020-01-01']);
    await db.query('insert into profiles(id,profile_id,name,avatar_url,staff_role) values($1,$2,$3,$4,$5)',[uid(n),200000+n,n===5?'   ':`Person ${n}`,[1,4,5].includes(n)?'https://example.test/photo.jpg':null,n===1?'manager':null]);
  }
  await db.query('insert into agencies values($1,$2,true,null)',[uid(100),uid(2)]);
  await db.query('insert into agency_memberships(user_id,agency_id) values($1,$2)',[uid(2),uid(100)]);
  await createRoom(2); // Existing coverless room must survive deployment.
  const before = await db.query('select * from profiles order by id');
  await db.exec(migration);
  await check('migration preserves existing profiles and rooms',async()=>{assert.deepEqual((await db.query('select * from profiles order by id')).rows,before.rows);assert.equal((await result('select count(*)::int n from live_rooms')).n,1);});
  await actor(2);
  await check('disabled deployment is backward compatible',async()=>{assert.equal((await status()).enabled,false);await db.query('insert into posts(user_id) values($1)',[uid(2)]);});
  await db.exec('reset role; update famo_private.quality_gate_config set enabled=true');
  await actor(2);
  await check('existing account can browse but remains incomplete',async()=>{const s=await status();assert.equal(s.existing,true);assert.equal(s.complete,false);assert.equal((await result('select famo_private.quality_can_browse() b')).b,true);});
  await check('existing account cannot create posts, photos or rooms through direct API',async()=>{await assert.rejects(db.query('insert into posts(user_id) values($1)',[uid(2)]),/profile_quality_required/);await assert.rejects(db.query('insert into photos(user_id) values($1)',[uid(2)]),/profile_quality_required/);await assert.rejects(createRoom(2,'https://example.test/cover.jpg'),/profile_quality_required/);});
  await check('existing Family membership is preserved but participation is denied',async()=>{assert.equal((await result(`select famo_private.family_role('${uid(100)}','${uid(2)}') r`)).r,null);assert.equal((await result('select count(*)::int n from agency_memberships')).n,1);});
  await check('incomplete Family join and reactivation are denied; leaving works',async()=>{await assert.rejects(db.query('insert into agency_memberships(user_id,agency_id) values($1,$2)',[uid(2),uid(100)]),/profile_quality_required/);await db.exec('update agency_memberships set left_at=now()');await assert.rejects(db.exec('update agency_memberships set left_at=null'),/profile_quality_required/);});
  await actor(3);
  await check('new incomplete account cannot browse and cannot self-select legacy cohort',async()=>{const s=await status();assert.equal(s.existing,false);assert.equal(s.complete,false);assert.equal((await result('select famo_private.quality_can_browse() b')).b,false);await assert.rejects(db.exec('update famo_private.quality_gate_config set enabled=false'),/permission denied/);});
  await check('new account can read itself but not discover others',async()=>{const rows=(await db.query('select id from profiles')).rows;assert.deepEqual(rows.map(r=>r.id),[uid(3)]);assert.equal((await result('select count(*)::int n from public.search_profiles_rpc()')).n,0);});
  await actor(4);
  await check('complete new account is admitted',async()=>{const s=await status();assert.equal(s.existing,false);assert.equal(s.complete,true);assert.equal((await result('select famo_private.quality_can_browse() b')).b,true);});
  await check('incomplete targets hidden in direct reads, views and search RPC',async()=>{assert.equal((await result(`select count(*)::int n from profiles where id='${uid(2)}'`)).n,0);for(const view of ['v_profiles_discover','vw_discover','v_user_profile_with_wallet'])assert.equal((await result(`select count(*)::int n from ${view} where profile_id=200002`)).n,0);assert.equal((await result('select count(*)::int n from search_profiles_rpc() where profile_id=200002')).n,0);});
  await check('blank display name does not satisfy quality',async()=>{assert.equal((await result(`select famo_private.quality_complete('${uid(5)}') q`)).q,false);});
  await check('room without cover rejected; with cover generates Public ID; background optional',async()=>{await assert.rejects(createRoom(4),/room_cover_required/);const r=(await createRoom(4,'https://example.test/cover.jpg','active')).rows[0];assert.ok(r.public_room_id);assert.equal(r.background_url,null);});
  await check('one active room per owner still enforced',async()=>{await assert.rejects(createRoom(4,'https://example.test/cover.jpg','active'),/live_rooms_one_active_owner/);});
  await actor(1);
  await check('admin sees incomplete owners and quality filters remain server-side',async()=>{assert.equal((await result(`select count(*)::int n from profiles where id='${uid(2)}'`)).n,1);for(const [filter,n] of [['profile',1],['cover',1],['attention',1],['ready',1]])assert.equal((await result(`select famo_private.admin_rooms_directory('', '{"quality":"${filter}"}',0) q`)).q.count,n);});
  await actor(2);
  await check('completion updates only own fields and unlocks creation',async()=>{await db.query('update profiles set name=$1,avatar_url=$2 where id=$3',['Recognizable','https://example.test/photo.jpg',uid(2)]);assert.equal((await status()).complete,true);await db.query('insert into posts(user_id) values($1)',[uid(2)]);});
  await actor(0);
  await check('anonymous cannot call own-status RPC; discovery excludes incomplete targets',async()=>{await assert.rejects(db.exec('select public.profile_quality_status()'),/permission denied/);assert.equal((await result('select count(*)::int n from vw_discover where profile_id=200003')).n,0);});
  await db.exec('reset role');
  await check('rollback retains room and profile data and restores old contracts',async()=>{const r=(await db.query('select * from live_rooms order by id')).rows;await db.exec(rollback);assert.deepEqual((await db.query('select * from live_rooms order by id')).rows,r);await actor(3);await db.query('insert into posts(user_id) values($1)',[uid(3)]);});
  console.log(`${count} Quality Gate database checks passed (isolated PGlite).`);
} finally { await db.close(); }

// Isolated PostgreSQL tests. No live credentials, network, messages or real users.
import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let passed = 0;
const check = async (name, run) => { await run(); console.log(`PASS ${name}`); passed++; };
const actor = async n => db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: n ? uid(n) : null })]);
async function asUser(n, run, role = 'authenticated') {
  await db.exec(`begin; set local role ${role};`); await actor(n);
  try { return await run(); } finally { await db.exec('rollback'); }
}
async function denies(sql, params, error) {
  await db.exec('savepoint expected_denial');
  await assert.rejects(db.query(sql, params), error);
  await db.exec('rollback to savepoint expected_denial');
}
const context = async (family = 101) => (await db.query('select public.get_family_chat_context($1) data', [uid(family)])).rows[0].data;
const send = async (profile, extra = {}) => (await db.query('insert into public.agency_messages(chat_id,sender_profile_id,content_type,content,reply_to_message_id,mentions_profile_ids) values($1,$2,$3,$4,$5,$6) returning id', [uid(extra.chat || 201), profile, extra.type || 'text', extra.content || 'Fixture message', extra.reply || null, extra.mentions || null])).rows[0];
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
grant usage on schema public,auth to anon,authenticated;
create table public.profiles(id uuid primary key,profile_id bigint unique,name text,avatar_url text);
create table public.agencies(id uuid primary key,name text,owner_user_id uuid,is_active boolean default true,banned_at timestamptz,created_at timestamptz default now());
create table public.agency_memberships(id bigserial primary key,agency_id uuid,user_id uuid,left_at timestamptz,role text default 'member',unique(agency_id,user_id));
create table public.agency_chat_admins(id bigserial primary key,agency_id uuid,user_id uuid,role text default 'admin',is_active boolean default true,created_at timestamptz default now(),revoked_at timestamptz,unique(agency_id,user_id));
create table public.agency_chats(id uuid primary key default gen_random_uuid(),agency_id uuid references agencies(id),agent_profile_id bigint unique,created_at timestamptz default now());
create table public.agency_messages(id bigserial primary key,chat_id uuid references agency_chats(id),sender_profile_id bigint references profiles(profile_id),content_type text check(content_type in ('text','image','audio','file')),content text,attachment_url text,created_at timestamptz default now(),reply_to_message_id bigint references agency_messages(id),mentions_profile_ids bigint[],mentions jsonb,edited_at timestamptz,deleted_at timestamptz,deleted_by_profile_id bigint,deleted_by_user_id uuid,deleted_by uuid);
grant all on all tables in schema public to authenticated,anon; grant usage on all sequences in schema public to authenticated,anon;
create publication supabase_realtime;
create function public.legacy_send(p_chat uuid,p_sender bigint) returns void language sql security definer as $$insert into public.agency_messages(chat_id,sender_profile_id,content_type,content) values(p_chat,p_sender,'text','Legacy insert')$$;
create policy legacy_public_read on agency_messages for select using(true);
create policy legacy_public_insert on agency_messages for insert with check(true);
alter table agency_chats enable row level security;
alter table agency_messages enable row level security;
alter table agency_chat_admins enable row level security;
`);
for(let n=1;n<=12;n++) await db.query('insert into profiles(id,profile_id,name) values($1,$2,$3)', [uid(n),n,`Fixture ${n}`]);
await db.exec(`
insert into agencies(id,name,owner_user_id) values('${uid(101)}','Fixture Family','${uid(1)}'),('${uid(102)}','Other Family','${uid(4)}');
insert into agency_memberships(agency_id,user_id) select '${uid(101)}',id from profiles where profile_id in (1,2,3,6,7,8,9,10,11,12);
insert into agency_memberships(agency_id,user_id) values('${uid(102)}','${uid(4)}');
insert into agency_chat_admins(agency_id,user_id) values('${uid(101)}','${uid(2)}');
insert into agency_chats(id,agency_id,agent_profile_id) values('${uid(201)}','${uid(101)}',1),('${uid(202)}','${uid(102)}',4);
insert into agency_messages(chat_id,sender_profile_id,content_type,content) values('${uid(201)}',3,'text','Parent'),('${uid(202)}',4,'text','Other Family');
`);
await db.exec(await readFile(new URL('../supabase/migrations/20260911203859_family_ux_roles_chat.sql', import.meta.url), 'utf8'));
await check('roles are canonical and Family-scoped', () => asUser(1, async () => {
  const c=await context(); assert.equal(c.role,'leader'); assert.equal(c.members.find(m=>m.profile_id===2).role,'moderator'); assert.equal(c.members.find(m=>m.profile_id===3).role,'member');
  await denies('select public.get_family_chat_context($1)',[uid(102)],/membership_required/);
}));
await check('only leader appoints and removes moderators immediately', () => asUser(1, async () => {
  await db.query('select set_family_moderator($1,$2,true)',[uid(101),uid(3)]); await actor(3); assert.equal((await context()).role,'moderator');
  await denies('select set_family_moderator($1,$2,true)',[uid(101),uid(6)],/leader_required/);
  await actor(1); await db.query('select set_family_moderator($1,$2,false)',[uid(101),uid(3)]); await actor(3); assert.equal((await context()).role,'member');
}));
await check('cannot appoint outsider or overwrite automatic leader role', () => asUser(1, async () => {
  await denies('select set_family_moderator($1,$2,true)',[uid(101),uid(4)],/active_family_member_required/);
  await denies('select set_family_moderator($1,$2,true)',[uid(101),uid(1)],/leader_role_is_automatic/);
}));
await check('moderator limit also protects reactivation paths', () => asUser(1, async () => {
  for(const n of [6,7,8,9]) await db.query('select set_family_moderator($1,$2,true)',[uid(101),uid(n)]);
  await denies('select set_family_moderator($1,$2,true)',[uid(101),uid(10)],/admin_limit_reached/);
  await db.query('select set_family_moderator($1,$2,true)',[uid(101),uid(2)]);
}));
await check('moderators-only blocks member inserts and legacy definer sends', () => asUser(1, async () => {
  await db.query('select set_family_chat_mode($1,true)',[uid(101)]); await actor(3);
  await denies("insert into agency_messages(chat_id,sender_profile_id,content_type,content) values($1,3,'text','blocked')",[uid(201)],/moderators_only/);
  await denies('select legacy_send($1,3)',[uid(201)],/moderators_only/);
  await actor(2); await send(2); await actor(1); await send(1);
  await db.query('select set_family_chat_mode($1,false)',[uid(101)]); await actor(3); await send(3);
}));
await check('members and moderators cannot change chat mode', () => asUser(2, async () => {
  await denies('select set_family_chat_mode($1,true)',[uid(101)],/leader_required/);
  assert.equal((await db.query('update agency_chats set moderators_only=true where id=$1 returning id',[uid(201)])).rows.length,0);
  assert.equal((await context()).moderators_only,false);
}));
await check('replies and mentions persist and stay in the same Family', () => asUser(3, async () => {
  const {id}=await send(3,{reply:1,mentions:[1,2]});
  const row=(await db.query('select reply_to_message_id,mentions_profile_ids from agency_messages where id=$1',[id])).rows[0];
  assert.deepEqual(row,{reply_to_message_id:1,mentions_profile_ids:[1,2]});
  await denies("insert into agency_messages(chat_id,sender_profile_id,content_type,content,reply_to_message_id) values($1,3,'text','x',2)",[uid(201)],/reply_unavailable/);
  await denies("insert into agency_messages(chat_id,sender_profile_id,content_type,content,mentions_profile_ids) values($1,3,'text','x',array[4]::bigint[])",[uid(201)],/mention_not_family_member/);
}));
await check('moderator can delete another message and deletion cannot be restored', () => asUser(2, async () => {
  await db.query('select delete_agency_message(1)');
  const row=(await db.query('select deleted_at,deleted_by_profile_id from agency_messages where id=1')).rows[0];
  assert.ok(row.deleted_at); assert.equal(row.deleted_by_profile_id,2);
  await denies('update agency_messages set deleted_at=null where id=1',[],/message_update_not_allowed/);
  await denies("insert into agency_messages(chat_id,sender_profile_id,content_type,content,reply_to_message_id) values($1,2,'text','x',1)",[uid(201)],/reply_unavailable/);
}));
await check('leader can delete another member message', () => asUser(1, async()=>{assert.equal((await db.query('select delete_agency_message(1) data')).rows[0].data.success,true);}));
await check('member can delete own message but not another member message', () => asUser(3, async () => {
  await db.query('select delete_agency_message(1)'); await actor(6);
  await denies('select delete_agency_message(1)',[],/delete_not_allowed/);
  await denies('update agency_messages set deleted_at=now() where id=1',[],/delete_not_allowed/);
}));
await check('identity forgery and message moves are blocked', () => asUser(3, async () => {
  await denies("insert into agency_messages(chat_id,sender_profile_id,content_type,content) values($1,1,'text','spoof')",[uid(201)],/sender_mismatch/);
  await denies('update agency_messages set sender_profile_id=1,deleted_at=now() where id=1',[],/update_not_allowed/);
  await denies('update agency_messages set chat_id=$1,deleted_at=now() where id=1',[uid(202)],/update_not_allowed/);
}));
await check('outsiders cannot read, post, moderate or get context', () => asUser(5, async () => {
  assert.equal((await db.query('select * from agency_messages')).rows.length,0);
  assert.equal((await db.query('select * from agency_chats')).rows.length,0);
  await denies('select get_family_chat_context($1)',[uid(101)],/membership_required/);
  await denies('select legacy_send($1,5)',[uid(201)],/membership_required/);
  await denies('select delete_agency_message(1)',[],/delete_not_allowed/);
}));
await check('departing and rejoining does not restore moderator privileges', () => asUser(1, async () => {
  await db.query('update agency_memberships set left_at=now() where user_id=$1',[uid(2)]);
  await actor(2); await denies('select get_family_chat_context($1)',[uid(101)],/membership_required/);
  await actor(1); await db.query('update agency_memberships set left_at=null where user_id=$1',[uid(2)]);
  await actor(2); assert.equal((await context()).role,'member');
}));
await check('transfer changes leadership without stale admin claims', () => asUser(1, async () => {
  await db.query('update agencies set owner_user_id=$1 where id=$2',[uid(3),uid(101)]);
  assert.equal((await context()).role,'member'); await denies('select set_family_chat_mode($1,true)',[uid(101)],/leader_required/);
  await actor(3); assert.equal((await context()).role,'leader');
}));
await check('inactive Families cannot use chat or moderator privileges', () => asUser(1, async () => {
  await db.query('update agencies set is_active=false where id=$1',[uid(101)]);
  await denies('select get_family_chat_context($1)',[uid(101)],/membership_required/);
  await denies('select set_family_moderator($1,$2,true)',[uid(101),uid(3)],/leader_required/);
}));
await check('anonymous access to new APIs and messages is denied', () => asUser(null, async () => {
  await denies('select get_family_chat_context($1)',[uid(101)],/permission denied/);
  await denies('select * from agency_messages',[],/permission denied/);
},'anon'));
await check('chat creation is idempotent and member scoped', () => asUser(3, async()=>{
  assert.equal((await db.query('select get_or_create_agency_chat() id')).rows[0].id,uid(201));
  await actor(5); await denies('select get_or_create_agency_chat()',[],/membership_required/);
}));
await check('new Family chat can be created using canonical owner', () => asUser(1, async()=>{
  await db.query('insert into agencies(id,name,owner_user_id) values($1,$2,$3)',[uid(103),'New Fixture',uid(5)]);
  await actor(5); const result=(await db.query('select get_or_create_agency_chat() id')).rows[0]; assert.ok(result.id); assert.equal((await context(103)).chat_id,result.id);
}));
console.log(`Family UX database checks: ${passed} passed, 0 failed.`);
await db.close();

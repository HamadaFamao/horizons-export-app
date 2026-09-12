// Executes the real migration against isolated PostgreSQL. No live accounts.
import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let passed = 0;
await db.exec(`create role anon; create role authenticated; create schema auth; create schema famo_private;
create function auth.uid() returns uuid language sql stable as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
grant usage on schema public,auth,famo_private to authenticated; grant usage on schema public to anon;
create table profiles(id uuid primary key,profile_id bigint,name text,avatar_url text);
create table agencies(id uuid primary key,name text,owner_user_id uuid,is_active boolean default true,banned_at timestamptz);
create table agency_memberships(agency_id uuid,user_id uuid,left_at timestamptz);
create table agency_chat_admins(agency_id uuid,user_id uuid,is_active boolean default true,revoked_at timestamptz);`);
const roleSource = await readFile('supabase/migrations/20260911203859_family_ux_roles_chat.sql', 'utf8');
await db.exec(roleSource.match(/create or replace function famo_private\.family_role[\s\S]+?\$\$;/)[0]);
await db.exec('revoke all on function famo_private.family_role(uuid,uuid) from public,anon,authenticated;');
for (let n = 1; n <= 5; n++) await db.query('insert into profiles values($1,$2,$3,null)', [uid(n), n, `Person ${n}`]);
await db.query("insert into agencies(id,name,owner_user_id) values($1,'Family A',$2),($3,'Family B',$4)", [uid(101), uid(1), uid(102), uid(4)]);
for (const n of [1,2,3]) await db.query('insert into agency_memberships values($1,$2,null)', [uid(101),uid(n)]);
await db.query('insert into agency_chat_admins(agency_id,user_id) values($1,$2)', [uid(101),uid(2)]);
await db.exec(await readFile('supabase/migrations/20260912022823_family_meeting_foundation.sql', 'utf8'));
const actor = async n => { await db.exec('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: n ? uid(n) : null })]); };
const system = async sql => { await db.exec('reset role'); await db.exec(sql); await db.exec('set local role authenticated'); };
const call = async (action = 'read', meeting = null, target = null, family = 101) => (await db.query('select public.family_meeting_state($1,$2,$3,$4) data', [uid(family),action,meeting,target ? uid(target) : null])).rows[0].data;
const denies = async (fn, pattern) => { await db.exec('savepoint denied'); await assert.rejects(fn, pattern); await db.exec('rollback to savepoint denied'); };
async function check(name, fn) { await db.exec('begin'); try { await actor(1); await fn(); console.log(`PASS ${name}`); passed++; } finally { await db.exec('rollback'); } }

await check('waiting state and canonical roles; moderators receive no meeting management rights', async () => {
  assert.equal((await call()).meeting, null);
  for (const n of [2,3]) { await actor(n); assert.equal((await call()).role, n === 2 ? 'moderator' : 'member'); await denies(() => call('start'), /family_leader_required/); }
});
await check('start is idempotent, automatically joins leader, and member joins are deduplicated', async () => {
  const first = await call('start'); const id = first.meeting.id;
  assert.equal((await call('start')).meeting.id, id); assert.equal(first.participants.length, 1); assert.equal(first.self.joined, true);
  await actor(3); await call('join', id); const joined = await call('join', id);
  assert.equal(joined.participants.length, 2); assert.equal(joined.participants[0].role, 'leader'); assert.equal(joined.self.joined, true);
});
await check('leave and rejoin update the shared roster and a new read preserves joined state', async () => {
  const id = (await call('start')).meeting.id; await actor(3); await call('join', id);
  assert.equal((await call()).self.joined, true); assert.equal((await call('leave', id)).participants.length, 1);
  assert.equal((await call()).self.joined, false); assert.equal((await call('join', id)).self.joined, true);
});
await check('leader mute is shared metadata, removal prevents rejoining the same meeting', async () => {
  const id = (await call('start')).meeting.id; await actor(3); await call('join', id); await actor(1);
  assert.equal((await call('mute', id, 3)).participants.find(p => p.user_id === uid(3)).muted_by_leader, true);
  await call('remove', id, 3); await actor(3); const state = await call(); assert.equal(state.self.removed, true); assert.equal(state.self.joined, false);
  await denies(() => call('join', id), /meeting_removed/); await call('heartbeat', id); assert.equal((await call()).self.joined, false);
});
await check('members and moderators cannot end, mute or remove participants', async () => {
  const id = (await call('start')).meeting.id;
  for (const n of [2,3]) { await actor(n); await call('join',id); for (const action of ['end','mute','remove']) await denies(() => call(action,id,1), /family_leader_required/); }
});
await check('end clears roster; stale actions cannot affect the next meeting', async () => {
  const old = (await call('start')).meeting.id; assert.equal((await call('end',old)).meeting, null); assert.deepEqual((await call()).participants, []);
  const next = (await call('start')).meeting.id; assert.notEqual(next, old);
  for (const action of ['end','join','leave','heartbeat','mute','remove']) await denies(() => call(action,old,3), /meeting_changed/);
});
await check('outsiders, no-Family users and signed-out callers cannot discover or mutate meetings', async () => {
  const id = (await call('start')).meeting.id;
  for (const n of [4,5,null]) { await actor(n); for (const action of ['read','start','join','end','mute','remove']) await denies(() => call(action,id,3), /membership_required|authentication_required/); }
  await db.exec('set local role anon'); await denies(() => call(), /permission denied/);
});
await check('private tables reject direct authenticated reads and writes', async () => {
  for (const table of ['family_meetings','family_meeting_participants']) {
    await denies(() => db.exec(`select * from famo_private.${table}`), /permission denied/);
    await denies(() => db.exec(`delete from famo_private.${table}`), /permission denied/);
  }
});
await check('ownership transfer immediately changes meeting management permissions', async () => {
  const id = (await call('start')).meeting.id; await actor(3); await call('join',id);
  await system(`update agencies set owner_user_id='${uid(3)}' where id='${uid(101)}'`); assert.equal((await call()).role,'leader');
  await actor(1); assert.equal((await call()).role,'member'); await denies(() => call('end',id), /family_leader_required/);
  await actor(3); assert.equal((await call('end',id)).meeting,null);
});
await check('departed members are omitted and lose read/join/heartbeat access', async () => {
  const id = (await call('start')).meeting.id; await actor(3); await call('join',id);
  await system(`update agency_memberships set left_at=now() where user_id='${uid(3)}'`);
  for (const action of ['read','join','heartbeat']) await denies(() => call(action,id), /family_membership_required/);
  await actor(1); assert.equal((await call()).participants.length,1);
});
await check('disconnected participants expire and heartbeat cannot silently rejoin them', async () => {
  const id = (await call('start')).meeting.id; await actor(3); await call('join',id);
  await system(`update famo_private.family_meeting_participants set last_seen_at=now()-interval '2 minutes' where user_id='${uid(3)}'`);
  assert.equal((await call()).self.joined,false); assert.equal((await call('heartbeat',id)).participants.length,1);
  assert.equal((await call('join',id)).self.joined,true);
});
await check('invalid actions, self-removal and cross-Family meeting IDs are rejected', async () => {
  const id = (await call('start')).meeting.id;
  await denies(() => call('unknown',id), /meeting_action_invalid/); await denies(() => call('remove',id,1), /meeting_target_invalid/);
  await denies(() => call('remove',id,4), /meeting_target_invalid/); await denies(() => call('read',null,null,102), /family_membership_required/);
  await actor(4); await call('start',null,null,102); await denies(() => call('join',id,null,102), /meeting_changed/);
});
console.log(`Meeting database regression: ${passed} passed, 0 failed`);
await db.exec('create role service_role;grant usage on schema public,auth,famo_private to service_role');
await db.exec(await readFile('supabase/migrations/20260912185508_family_meeting_livekit.sql','utf8'));
const gateway=async(n,action='read',meeting=null,target=null,ack=[])=>{
  await db.exec('set local role service_role');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'service_role'})]);
  return (await db.query('select public.family_meeting_gateway($1,$2,$3,$4,$5,$6) data',[uid(n),uid(101),action,meeting,target?uid(target):null,ack])).rows[0].data;
};
await check('browser cannot call the service gateway or bypass media enforcement',async()=>{
  await denies(()=>db.query('select public.family_meeting_gateway($1,$2)',[uid(1),uid(101)]),/permission denied/);
  await denies(()=>call('start'),/meeting_client_refresh_required/);assert.equal((await call()).meeting,null);
});
await check('gateway preserves roles and denies moderator/outsider mutations',async()=>{
  const id=(await gateway(1,'start')).state.meeting.id;
  await denies(()=>gateway(2,'end',id),/family_leader_required/);await denies(()=>gateway(4),/family_membership_required/);
  await gateway(3,'join',id);const result=await gateway(1,'mute',id,3);assert.equal(result.jobs.length,1);assert.deepEqual(result.jobs[0].targets,[uid(3)]);assert.equal(result.state.participants.find(p=>p.user_id===uid(3)).muted_by_leader,true);
});
await check('end creates durable delivery with every issued identity and acknowledgments are scoped',async()=>{
  const id=(await gateway(1,'start')).state.meeting.id;await gateway(3,'join',id);await gateway(3,'leave',id);
  const result=await gateway(1,'end',id);assert.equal(result.state.meeting,null);assert.equal(result.jobs[0].targets.length,2);
  assert.equal((await gateway(1)).jobs.length,1);assert.equal((await gateway(1,'read',null,null,[result.jobs[0].id])).jobs.length,0);
});
await check('gateway checks transferred ownership immediately',async()=>{
  const id=(await gateway(1,'start')).state.meeting.id;
  await system(`update agencies set owner_user_id='${uid(3)}' where id='${uid(101)}'`);
  await denies(()=>gateway(1,'end',id),/family_leader_required/);assert.equal((await gateway(3,'end',id)).state.meeting,null);
});
await db.exec(await readFile('supabase/migrations/20260912203728_family_meeting_preparation.sql','utf8'));
const future = new Date(Date.now()+86400000).toISOString();
const prep=async(action='read',id=201,fields={})=>(await db.query('select public.family_meeting_preparation($1,$2,$3,$4,$5,$6,$7,$8) data',[uid(101),action,uid(id),fields.title ?? 'Weekly Planning',fields.at ?? future,fields.zone ?? 'Europe/Oslo',fields.mode ?? 'scheduled',fields.revision ?? null])).rows[0].data;
const preparedStart=async(n,id=201,family=101)=>{
  await db.exec('set local role service_role');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'service_role'})]);
  return (await db.query('select public.family_meeting_prepared_start($1,$2,$3) data',[uid(n),uid(family),uid(id)])).rows[0].data;
};
await check('scheduling persists title and timezone without starting a room, including after the due time',async()=>{
  const first=await prep('create');assert.equal(first.plans[0].title,'Weekly Planning');assert.equal(first.plans[0].time_zone,'Europe/Oslo');assert.equal(first.plans[0].status,'upcoming');
  assert.equal((await prep('create')).plans.length,1);assert.equal((await call()).meeting,null);
  await system(`update famo_private.family_meeting_plans set starts_at=now()-interval '5 minutes'`);
  await actor(3);assert.equal((await prep()).plans[0].status,'upcoming');assert.equal((await call()).meeting,null);
});
await check('members and moderators can read invitations but only the current leader may prepare them',async()=>{
  await prep('create');
  for(const n of [2,3]){await actor(n);assert.equal((await prep()).plans.length,1);for(const action of ['create','update','cancel'])await denies(()=>prep(action),/family_leader_required/);}
  for(const n of [4,5,null]){await actor(n);await denies(()=>prep(),/family_membership_required|authentication_required/);}
  await db.exec('set local role anon');await denies(()=>prep(),/permission denied/);
});
await check('invalid titles, timezones, past times and stale edits are rejected',async()=>{
  for(const fields of [{title:''},{title:'x'.repeat(121)},{zone:'invalid/zone'},{mode:'selected'},{at:'2000-01-01T00:00:00Z'}])await denies(()=>prep('create',201,fields),/meeting_plan_invalid|meeting_schedule_past/);
  const plan=(await prep('create')).plans[0];
  await denies(()=>prep('update',201,{title:'Changed'}),/meeting_plan_changed/);
  const next=(await prep('update',201,{title:'Design Review',revision:plan.updated_at})).plans[0];assert.equal(next.title,'Design Review');
  await denies(()=>prep('cancel',201,{revision:plan.updated_at}),/meeting_plan_changed/);
  assert.equal((await prep('cancel',201,{revision:next.updated_at})).plans.length,0);
  await denies(()=>preparedStart(1),/meeting_plan_changed/);
});
await check('prepared start atomically links the right title and remains idempotent; finish retains title',async()=>{
  await prep('create',201,{title:'تصميم الأسبوع'});const first=await preparedStart(1);
  assert.equal(first.state.meeting.title,'تصميم الأسبوع');assert.equal((await preparedStart(1)).state.meeting.id,first.state.meeting.id);
  await actor(3);const live=(await prep()).plans[0];assert.equal(live.status,'live');assert.equal(live.meeting_id,first.state.meeting.id);assert.equal(live.title,'تصميم الأسبوع');
  await gateway(1,'end',live.meeting_id);await actor(3);assert.equal((await prep()).plans[0].status,'finished');assert.equal((await prep()).plans[0].title,'تصميم الأسبوع');
  await denies(()=>preparedStart(1),/meeting_plan_changed/);
});
await check('a different scheduled plan cannot replace or rename a live meeting',async()=>{
  await prep('create');await prep('create',202,{title:'Other plan'});const id=(await preparedStart(1)).state.meeting.id;
  await denies(()=>preparedStart(1,202),/meeting_already_active/);await actor(3);assert.equal((await call()).meeting.id,id);assert.equal((await call()).meeting.title,'Weekly Planning');
  await gateway(1,'end',id);assert.equal((await preparedStart(1,202)).state.meeting.title,'Other plan');
});
await check('prepared starts and direct table access reject members, moderators and cross-Family requests',async()=>{
  await prep('create');for(const n of [2,3,4,5])await denies(()=>preparedStart(n),/family_leader_required/);
  await denies(()=>preparedStart(4,201,102),/meeting_plan_changed/);
  await actor(1);await denies(()=>db.query('select public.family_meeting_prepared_start($1,$2,$3)',[uid(1),uid(101),uid(201)]),/permission denied/);
  for(const op of ['select * from','delete from'])await denies(()=>db.exec(`${op} famo_private.family_meeting_plans`),/permission denied/);
});
await check('ownership transfer and leaving Family immediately affect preparation access',async()=>{
  const plan=(await prep('create')).plans[0];await system(`update agencies set owner_user_id='${uid(3)}' where id='${uid(101)}'`);
  await actor(1);await denies(()=>prep('update',201,{revision:plan.updated_at}),/family_leader_required/);
  await actor(3);assert.equal((await prep('update',201,{title:'New leader plan',revision:plan.updated_at})).plans[0].title,'New leader plan');
  await system(`update agency_memberships set left_at=now() where user_id='${uid(1)}'`);await actor(1);await denies(()=>prep(),/family_membership_required/);
  assert.equal((await preparedStart(3)).state.meeting.title,'New leader plan');
});
await check('preparation stays bounded and canceling frees a slot',async()=>{
  for(let id=201;id<221;id++)await prep('create',id);
  await denies(()=>prep('create',221),/meeting_plan_limit/);const plan=(await prep()).plans[0];
  await prep('cancel',Number(plan.id.slice(-12)),{revision:plan.updated_at});assert.equal((await prep('create',221)).plans.length,20);
});
await check('an existing room without preparation still appears live and Start Now plans remain pending until started',async()=>{
  await prep('create',201,{mode:'now'});assert.equal((await prep()).plans[0].status,'upcoming');
  const id=(await gateway(1,'start')).state.meeting.id;await actor(3);assert.equal((await prep()).plans[0].meeting_id,id);assert.equal((await prep()).plans[0].plan_id,null);
  await denies(()=>preparedStart(1),/meeting_already_active/);
});
console.log(`Combined meeting database regression: ${passed} passed, 0 failed`);

await db.exec('reset role');
await db.exec("alter table profiles add column last_read_agency_at timestamptz; create table agency_chats(id uuid primary key,agency_id uuid); create table agency_messages(id bigint primary key,chat_id uuid,sender_profile_id bigint,created_at timestamptz default now(),deleted_at timestamptz); create table agency_invites(id uuid primary key,agency_id uuid,invited_user_id uuid,status text default 'pending',updated_at timestamptz default now(),expires_at timestamptz)");
await db.exec(await readFile('supabase/migrations/20260912214031_family_meeting_lifecycle.sql','utf8'));
await db.query('insert into agency_chats values($1,$2)',[uid(301),uid(101)]);
const activity = async (seen=[],family=101) => (await db.query('select public.family_activity($1,$2) data',[family?uid(family):null,JSON.stringify(seen)])).rows[0].data;
await check('one canonical plan generates the pinned Chat announcement and Event without copying records',async()=>{
  await prep('create');await prep('create');await actor(3);
  const feed=await activity();assert.equal(feed.plans.length,1);assert.equal(feed.plans[0].id,uid(201));assert.equal(feed.plans[0].pinned,true);assert.equal(feed.plans[0].creator_name,'Person 1');assert.equal(feed.items[0].unread,true);
  assert.equal((await prep()).plans[0].id,feed.plans[0].id);
  await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from famo_private.family_meeting_plans')).rows[0].n,1);
});
await check('reads survive refresh/fresh session, remain user-scoped and reject forged/future versions',async()=>{
  await prep('create');await actor(3);const old=(await activity()).items;
  assert.equal((await activity([{...old[0],version:'forged'}])).items[0].unread,true);
  assert.equal((await activity(old)).items[0].unread,false);await actor(3);assert.equal((await activity()).items[0].unread,false);
  await actor(2);assert.equal((await activity()).items[0].unread,true);
  await denies(()=>db.exec('select * from famo_private.family_activity_reads'),/permission denied/);
  await denies(()=>activity({bad:true}),/activity_invalid/);
});
await check('schedule edits, 30-minute/5-minute thresholds, live and end update the same announcement and badge',async()=>{
  await prep('create');await actor(3);let feed=await activity();const original=feed.items;
  await activity(original);await system("update famo_private.family_meeting_plans set starts_at=now()+interval '25 minutes',updated_at=clock_timestamp()");
  feed=await activity(original);assert.equal(feed.items[0].stage,'soon30');assert.equal(feed.items[0].unread,true);await activity(feed.items);
  await system("update famo_private.family_meeting_plans set starts_at=now()+interval '4 minutes'");feed=await activity();assert.equal(feed.items[0].stage,'soon5');assert.equal(feed.items[0].unread,true);await activity(feed.items);
  const id=(await preparedStart(1)).state.meeting.id;await actor(3);feed=await activity(original);assert.equal(feed.items[0].stage,'live');assert.equal(feed.items[0].unread,true);assert.equal(feed.plans[0].pinned,true);assert.equal(feed.plans[0].meeting_id,id);
  await gateway(1,'end',id);await actor(3);feed=await activity();assert.equal(feed.plans[0].pinned,false);assert.equal(feed.plans[0].status,'finished');assert.equal(feed.items.length,0);
});
await check('cancellation unpins and removes the Event/badge; all pending announcements remain available',async()=>{
  for(let n=201;n<205;n++)await prep('create',n);let feed=await activity();assert.equal(feed.plans.filter(p=>p.pinned).length,4);
  const plan=(await prep()).plans[0];await prep('cancel',Number(plan.id.slice(-12)),{revision:plan.updated_at});feed=await activity();assert.equal(feed.plans.length,3);assert.equal(feed.items.length,3);
});
await check('new messages are unread; own/deleted messages excluded; old reads never consume new arrivals',async()=>{
  await system("insert into agency_messages(id,chat_id,sender_profile_id) values(1,'"+uid(301)+"',1),(2,'"+uid(301)+"',3),(3,'"+uid(301)+"',1);update agency_messages set deleted_at=now() where id=3");await actor(3);
  const old=(await activity()).items;assert.equal(old.length,1);assert.equal(old[0].key,'message:1');await activity(old);
  await system("insert into agency_messages(id,chat_id,sender_profile_id) values(4,'"+uid(301)+"',1)");const feed=await activity(old);assert.equal(feed.items.filter(i=>i.unread).length,1);assert.equal(feed.items.find(i=>i.unread).key,'message:4');
  await activity(feed.items);assert.equal((await activity()).items.filter(i=>i.unread).length,0);
});
await check('Family invitations appear only for the recipient and expire/resolve automatically',async()=>{
  await system("insert into agency_invites(id,agency_id,invited_user_id) values('"+uid(401)+"','"+uid(101)+"','"+uid(5)+"')");
  assert.equal((await activity()).items.length,0);await actor(5);const feed=await activity([],null);assert.equal(feed.items[0].kind,'invitation');assert.equal(feed.items[0].title,'Family A');assert.equal((await activity(feed.items,null)).items[0].unread,false);
  await system("update agency_invites set expires_at=now()-interval '1 second'");assert.equal((await activity([],null)).items.length,0);
});
await check('outsiders and departed members cannot read/ack Family activity; no-Family sessions remain safe',async()=>{
  await prep('create');await actor(3);const old=(await activity()).items;
  for(const n of [4,5]){await actor(n);await denies(()=>activity(old),/family_membership_required/);assert.deepEqual((await activity([],null)).plans,[]);}
  await system("update agency_memberships set left_at=now() where user_id='"+uid(3)+"'");await actor(3);await denies(()=>activity(old),/family_membership_required/);
  await actor(null);await denies(()=>activity([],null),/authentication_required/);
});
console.log('Combined lifecycle database regression: '+passed+' passed, 0 failed');

await db.close();

import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite(),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let passed=0;
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema famo_private;
create function auth.uid() returns uuid language sql stable as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
grant usage on schema public,auth,famo_private to authenticated,service_role;
create table profiles(id uuid primary key,profile_id bigint,name text,avatar_url text);
create table agencies(id uuid primary key,name text,owner_user_id uuid,is_active boolean default true,banned_at timestamptz);
create table agency_memberships(agency_id uuid,user_id uuid,left_at timestamptz);
create table agency_chat_admins(agency_id uuid,user_id uuid,is_active boolean default true,revoked_at timestamptz);`);
const role=await readFile('supabase/migrations/20260911203859_family_ux_roles_chat.sql','utf8');
await db.exec(role.match(/create or replace function famo_private\.family_role[\s\S]+?\$\$;/)[0]);
for(let n=1;n<=4;n++)await db.query('insert into profiles values($1,$2,$3,null)',[uid(n),n,`Person ${n}`]);
await db.query("insert into agencies(id,name,owner_user_id) values($1,'Family A',$2)",[uid(101),uid(1)]);
for(let n=1;n<=3;n++)await db.query('insert into agency_memberships values($1,$2,null)',[uid(101),uid(n)]);
await db.query('insert into agency_chat_admins values($1,$2,true,null)',[uid(101),uid(2)]);
await db.exec(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz default clock_timestamp());alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant insert on storage.objects to authenticated;`);
for(const file of ['20260912022823_family_meeting_foundation.sql','20260912185508_family_meeting_livekit.sql','20260912223910_family_meeting_screen_sharing.sql','20260913002829_family_meeting_collaboration.sql'])await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
async function service(){await db.exec('set local role service_role');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'service_role'})]);}
async function meeting(n,action='read',id=null,target=null,connected=[1,2,3]){await service();return (await db.query("select public.family_meeting_gateway($1,$2,$3,$4,$5,'{}',$6) data",[uid(n),uid(101),action,id,target?uid(target):null,connected?.map(uid)])).rows[0].data;}
async function screen(n,action='read',id=null,{target=null,grant=null,ack=[],connected=[1,2,3],screens=null}={}){
  await service();return (await db.query('select public.family_meeting_screen($1,$2,$3,$4,$5,$6,$7,$8,$9) data',[uid(n),uid(101),action,id,target?uid(target):null,grant,ack,connected?.map(uid),screens])).rows[0].data;
}
async function system(sql){await db.exec('reset role');await db.exec(sql);await service();}
async function denies(fn,pattern){await db.exec('savepoint denied');await assert.rejects(fn,pattern);await db.exec('rollback to savepoint denied');}
async function check(name,fn){await db.exec('begin');try{const id=(await meeting(1,'start')).state.meeting.id;await meeting(2,'join',id);await meeting(3,'join',id);await fn(id);passed++;console.log('PASS '+name);}finally{await db.exec('rollback');}}
const invite=async(id,target=3)=>(await screen(1,'invite',id,{target})).invitation.id;
const accept=async(id,target=3)=>{const grant=await invite(id,target);return (await screen(target,'accept',id,{grant})).active;};

async function files(n,action,id,extra={}){await service();return (await db.query('select public.family_meeting_files_api($1,$2,$3,$4,$5,$6,$7) data',[uid(n),uid(101),action,id,extra.file||null,extra.name||null,extra.size||null])).rows[0].data;}
await check('moderator can manage only when connected and Leader absent',async id=>{
  await denies(()=>meeting(2,'end',id),/family_leader_required/);
  assert.equal((await meeting(2,'read',id,null,[2,3])).state.can_manage,true);
  await meeting(2,'mute',id,3,[2,3]);
  await denies(()=>meeting(2,'remove',id,1,[2,3]),/meeting_target_invalid/);
  await denies(()=>meeting(2,'end',id,null,[]),/family_leader_required/);
  await denies(()=>meeting(2,'end',id,null,null),/family_leader_required/);
  await denies(()=>meeting(3,'end',id,null,[2,3]),/family_leader_required/);
  await meeting(2,'end',id,null,[2,3]);
  assert.ok((await meeting(2,'start',null,null,[])).state.meeting.id);
});
await check('Leader returning revokes moderator controls immediately',async id=>{
  await meeting(2,'mute',id,3,[2,3]);
  assert.equal((await meeting(2,'read',id,null,[1,2,3])).state.can_manage,false);
  await denies(()=>meeting(2,'remove',id,3,[1,2,3]),/family_leader_required/);
  await meeting(1,'remove',id,2);
  await denies(()=>meeting(2,'end',id,null,[2,3]),/family_leader_required/);
});
await check('request never grants publishing; approve then recipient accepts',async id=>{
  const request=(await screen(3,'request',id)).requests[0];
  assert.equal((await screen(3,'request',id)).requests.length,1);
  assert.equal((await screen(2)).requests.length,0);
  await denies(()=>screen(3,'accept',id,{grant:request.id}),/screen_invitation_required/);
  await denies(()=>screen(3,'approve',id,{grant:request.id}),/family_leader_required/);
  const approved=await screen(1,'approve',id,{grant:request.id});assert.equal(approved.active,null);assert.equal(approved.invitation.id,request.id);
  assert.equal((await screen(3,'accept',id,{grant:request.id})).active.id,request.id);
});
await check('request can be declined, withdrawn, expired or invalidated on leave',async id=>{
  let request=(await screen(3,'request',id)).requests[0];
  await screen(1,'decline',id,{grant:request.id});assert.equal((await screen(3)).requests.length,0);
  request=(await screen(3,'request',id)).requests[0];await screen(3,'withdraw',id,{grant:request.id});
  request=(await screen(3,'request',id)).requests[0];await system("update famo_private.family_meeting_screen_grants set expires_at=now()-interval '1 minute' where id='"+request.id+"'");assert.equal((await screen(3)).requests.length,0);
  await screen(3,'request',id);await meeting(3,'leave',id);assert.equal((await screen(1)).requests.length,0);
});
await check('Leader shares directly; members cannot self-authorize and old share revokes',async id=>{
  const old=await accept(id);await denies(()=>screen(3,'start_self',id,{grant:uid(60)}),/family_leader_required/);
  const result=await screen(1,'start_self',id,{grant:uid(60)});assert.equal(result.active.id,uid(60));assert.equal(result.jobs[0].id,old.id);
  assert.equal((await screen(1,'start_self',id,{grant:uid(60)})).active.id,uid(60));
});
await check('Moderator can approve and stop while Leader away; consent survives return',async id=>{
  const request=(await screen(3,'request',id)).requests[0];await screen(2,'approve',id,{grant:request.id,connected:[2,3]});
  await screen(3,'accept',id,{grant:request.id,connected:[2,3]});assert.ok((await screen(1)).active);
  await denies(()=>screen(2,'stop',id,{grant:request.id}),/family_leader_required/);
  await screen(2,'stop',id,{grant:request.id,connected:[2,3]});assert.equal((await screen(1)).active,null);
});
await check('upload requires joined canonical member, bounded size and safe filename',async id=>{
  await denies(()=>files(4,'reserve',id,{name:'notes.pdf',size:10}),/family_membership_required/);
  for(const [name,size] of [['../secret',10],['notes',26214401],['notes',0]])await denies(()=>files(3,'reserve',id,{name,size}),/meeting_file_invalid/);
  await meeting(3,'leave',id);await denies(()=>files(3,'reserve',id,{name:'notes',size:10}),/meeting_join_required/);
});
await check('Storage authorizes only reserved uploader; no direct public reading',async id=>{
  const file=await files(3,'reserve',id,{name:'notes.pdf',size:10});
  await db.exec('set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:uid(2),role:'authenticated'})]);
  await denies(()=>db.query("insert into storage.objects(bucket_id,name,metadata) values('family-meeting-files',$1,'{\"size\":10}')",[file.path]),/row-level security/);
  await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:uid(3),role:'authenticated'})]);
  await db.query("insert into storage.objects(bucket_id,name,metadata) values('family-meeting-files',$1,'{\"size\":10}')",[file.path]);
  await denies(()=>db.exec('select * from storage.objects'),/permission denied/);
  const view=await files(1,'list',id);assert.equal(view.files.length,1);assert.equal(view.files[0].name,'notes.pdf');
});
await check('uploaded files recover without finalize and archive uses the same meeting record',async id=>{
  const file=await files(3,'reserve',id,{name:'notes.pdf',size:10});await system("insert into storage.objects(bucket_id,name,metadata) values('family-meeting-files','"+file.path+"','{\"size\":10}')");
  await meeting(1,'end',id);const archive=await files(1,'archive',null);assert.equal(archive.meetings[0].id,id);assert.equal(archive.meetings[0].files,1);
  assert.equal((await files(2,'download',id,{file:file.id})).path,file.path);
  await system("update agency_memberships set left_at=now() where user_id='"+uid(3)+"'");await denies(()=>files(3,'download',id,{file:file.id}),/family_membership_required/);
});
await check('removed participant cannot read files or archive, and incomplete uploads never appear',async id=>{
  const file=await files(3,'reserve',id,{name:'notes',size:10});await denies(()=>files(3,'download',id,{file:file.id}),/meeting_file_incomplete/);
  assert.equal((await files(1,'list',id)).files.length,0);await meeting(1,'remove',id,3);await denies(()=>files(3,'list',id),/meeting_removed/);
  await meeting(1,'end',id);assert.equal((await files(3,'archive',null)).meetings.length,0);
});
async function recording(n,id,action='read',record=null,connected=[1,2,3]){await service();return (await db.query('select public.family_meeting_recordings_api($1,$2,$3,$4,$5,$6) data',[uid(n),uid(101),id,action,record,connected?.map(uid)])).rows[0].data;}
async function updateRecording(id,status,at=100){await service();await db.query('select public.family_meeting_recording_update($1,$2,$3,$4,$5,$6)',[id,'EG_test',status,at,status==='ready'?1000:null,status==='ready'?10:null]);}
await check('recording start is host-only and reserves a single provider operation',async id=>{
  await denies(()=>recording(3,id,'start',uid(80)),/family_leader_required/);
  await denies(()=>recording(2,id,'start',uid(80)),/family_leader_required/);
  assert.equal((await recording(2,id,'start',uid(80),[2,3])).started,true);
  assert.equal((await recording(1,id,'start',uid(81))).started,false);
  assert.equal((await recording(1,id)).recordings.length,1);
  await updateRecording(uid(80),'active');assert.equal((await recording(3,id)).recordings[0].status,'active');
});
await check('recordings become downloadable only after meeting end and successful output',async id=>{
  await recording(1,id,'start',uid(80));await updateRecording(uid(80),'ready');
  await denies(()=>recording(3,id,'download',uid(80)),/recording_not_ready/);
  await meeting(1,'end',id);assert.match((await recording(3,id,'download',uid(80))).path,/\.mp4$/);
  await denies(()=>recording(4,id,'download',uid(80)),/family_membership_required/);
});
await check('stop survives late active events; terminal status cannot regress',async id=>{
  await recording(1,id,'start',uid(80));await recording(1,id,'stop',uid(80));await updateRecording(uid(80),'active');
  assert.equal((await recording(1,id)).recordings[0].status,'stopping');await updateRecording(uid(80),'ready',200);await updateRecording(uid(80),'active',300);
  assert.equal((await recording(1,id)).recordings[0].status,'ready');await updateRecording(uid(80),'failed',150);assert.equal((await recording(1,id)).recordings[0].status,'ready');
});
await check('recording callbacks and rows cannot be forged by authenticated clients',async()=>{
  await db.exec('set local role authenticated');
  await denies(()=>db.exec('select * from famo_private.family_meeting_recordings'),/permission denied/);
  await denies(()=>db.query('select public.family_meeting_recording_update($1,$2,$3,$4)',[uid(80),'fake','ready',100]),/permission denied/);
});
console.log(`Collaboration database regression: ${passed} passed, 0 failed`);await db.close();

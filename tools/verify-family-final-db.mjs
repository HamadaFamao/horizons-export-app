import { PGlite } from '../.vercel/family-uat-tools/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite(),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let passed=0;
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema famo_private;
create function auth.uid() returns uuid language sql stable as $$select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid$$;
grant usage on schema public,auth,famo_private to authenticated,service_role;
create table profiles(id uuid primary key,profile_id bigint,name text,avatar_url text,is_vip boolean default false,vip_until timestamptz);
create table agencies(id uuid primary key,name text,owner_user_id uuid,is_active boolean default true,banned_at timestamptz);
create table agency_memberships(agency_id uuid,user_id uuid,left_at timestamptz);
create table agency_chat_admins(agency_id uuid,user_id uuid,is_active boolean default true,revoked_at timestamptz);`);
const role=await readFile('supabase/migrations/20260911203859_family_ux_roles_chat.sql','utf8');
await db.exec(role.match(/create or replace function famo_private\.family_role[\s\S]+?\$\$;/)[0]);
for(let n=1;n<=4;n++)await db.query('insert into profiles(id,profile_id,name,avatar_url) values($1,$2,$3,null)',[uid(n),n,`Person ${n}`]);
await db.query("insert into agencies(id,name,owner_user_id) values($1,'Family A',$2)",[uid(101),uid(1)]);
for(let n=1;n<=3;n++)await db.query('insert into agency_memberships values($1,$2,null)',[uid(101),uid(n)]);
await db.query('insert into agency_chat_admins values($1,$2,true,null)',[uid(101),uid(2)]);
await db.exec(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz default clock_timestamp());alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant insert on storage.objects to authenticated;`);
for(const file of ['20260912022823_family_meeting_foundation.sql','20260912185508_family_meeting_livekit.sql','20260912223910_family_meeting_screen_sharing.sql','20260913002829_family_meeting_collaboration.sql','20260912203728_family_meeting_preparation.sql'])await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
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

await db.exec(await readFile('supabase/migrations/20260913092544_family_meeting_completion.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20260913194523_family_studio_final_completion.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20260913195229_family_archive_deletion_recovery.sql','utf8'));
async function collaboration(n,id,action,payload={}){await service();return (await db.query('select public.family_meeting_collaboration_api($1,$2,$3,$4,$5) data',[uid(n),uid(101),id,action,JSON.stringify(payload)])).rows[0].data;}
await check('Moderator can moderate alongside Leader but cannot end that meeting',async id=>{
 const state=(await meeting(2,'read',id)).state;assert.equal(state.can_moderate,true);assert.equal(state.can_manage,false);
 await meeting(2,'mute',id,3);await denies(()=>meeting(2,'remove',id,1),/meeting_target_invalid/);await denies(()=>meeting(2,'end',id),/family_leader_required/);
});
await check('Moderator approves requests with Leader present; member cannot approve',async id=>{
 const request=(await screen(3,'request',id)).requests[0];await denies(()=>screen(3,'approve',id,{grant:request.id}),/family_leader_required/);
 assert.equal((await screen(2,'approve',id,{grant:request.id})).invitation.user_id,uid(3));
});
await check('Leader and Moderator edit notes; member reads; all versions persist',async id=>{
 assert.equal((await collaboration(3,id,'notes_read')).can_edit,false);
 await denies(()=>collaboration(3,id,'notes_save',{content:'forged',version:0}),/meeting_editor_required/);
 const first=await collaboration(1,id,'notes_save',{content:'Plan\n- https://github.com/famo',version:0});assert.equal(first.version,1);
 const second=await collaboration(2,id,'notes_save',{content:'Moderator update',version:1});assert.equal(second.version,2);
 assert.equal((await collaboration(3,id,'notes_read')).content,'Moderator update');
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from famo_private.family_meeting_note_revisions where meeting_id=$1',[id])).rows[0].n,2);
});
await check('Concurrent saves conflict without overwriting; retry is idempotent',async id=>{
 await collaboration(1,id,'notes_save',{content:'A',version:0});
 const conflict=await collaboration(2,id,'notes_save',{content:'B',version:0});assert.equal(conflict.conflict,true);assert.equal(conflict.content,'A');
 assert.equal((await collaboration(1,id,'notes_save',{content:'A',version:0})).version,1);
 assert.equal((await collaboration(2,id,'notes_save',{content:'B',version:conflict.version})).version,2);
});
await check('Empty notes are valid; oversized notes rejected; removed and outsiders denied',async id=>{
 await collaboration(1,id,'notes_save',{content:'text',version:0});assert.equal((await collaboration(1,id,'notes_save',{content:'',version:1})).version,2);
 await denies(()=>collaboration(1,id,'notes_save',{content:'a'.repeat(50001),version:2}),/meeting_notes_invalid/);
 await denies(()=>collaboration(4,id,'notes_read'),/family_membership_required/);await meeting(1,'remove',id,3);await denies(()=>collaboration(3,id,'notes_read'),/meeting_removed/);
});
await check('Reservation retry uses one file object and rejects mismatched metadata',async id=>{
 const payload={fileId:uid(501),name:'Plan.docx',size:20};const a=await collaboration(3,id,'file_reserve',payload),b=await collaboration(3,id,'file_reserve',payload);assert.equal(a.path,b.path);
 await system(`update famo_private.family_meeting_files set created_at=now()-interval '20 minutes' where id='${payload.fileId}';`);
 assert.equal((await collaboration(3,id,'file_reserve',payload)).path,a.path);
 await db.exec('reset role');assert.equal((await db.query('select created_at>now()-interval \'15 minutes\' fresh from famo_private.family_meeting_files where id=$1',[payload.fileId])).rows[0].fresh,true);
 await denies(()=>collaboration(3,id,'file_reserve',{...payload,name:'Other.docx'}),/meeting_file_changed/);
 await denies(()=>collaboration(3,id,'file_reserve',{fileId:uid(502),name:'run.exe',size:20}),/meeting_file_invalid/);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from famo_private.family_meeting_files where meeting_id=$1',[id])).rows[0].n,1);
});
await check('Moderator hides restores renames; member cannot manage; storage path stays unchanged',async id=>{
 const reserved=await collaboration(3,id,'file_reserve',{fileId:uid(501),name:'Plan.pdf',size:20});
 await system(`insert into storage.objects(bucket_id,name,metadata) values('family-meeting-files','${reserved.path}','{"size":20}');`);
 await files(3,'finalize',id,{file:reserved.id});await denies(()=>collaboration(3,id,'file_hide',{fileId:reserved.id}),/meeting_editor_required/);
 await collaboration(2,id,'file_hide',{fileId:reserved.id});assert.equal((await files(3,'list',id)).files.length,0);await denies(()=>files(3,'download',id,{file:reserved.id}),/meeting_file_changed/);
 const hidden=await files(2,'list',id);assert.equal(hidden.files[0].hidden,true);
 await collaboration(2,id,'file_rename',{fileId:reserved.id,name:'Review.pdf'});await denies(()=>collaboration(2,id,'file_rename',{fileId:reserved.id,name:'Review.exe'}),/meeting_file_invalid/);
 await collaboration(2,id,'file_restore',{fileId:reserved.id});const result=await files(3,'download',id,{file:reserved.id});assert.equal(result.path,reserved.path);assert.equal(result.name,'Review.pdf');
});
await check('Meeting Card preserves title duration participants files and notes after end',async id=>{
 await collaboration(2,id,'notes_save',{content:'Manual minutes',version:0});
 await meeting(1,'end',id);const card=await collaboration(3,id,'card');assert.equal(card.id,id);assert.equal(card.participants.length,3);assert.equal(card.notes_version,1);assert.ok(card.ended_at);assert.ok(card.duration_seconds>=0);
 const archive=(await files(3,'archive',null)).meetings;assert.equal(archive.length,1);assert.equal(archive[0].id,id);assert.equal(archive[0].notes_version,1);
 assert.equal((await collaboration(3,id,'notes_read')).content,'Manual minutes');
});
await check('Leaving Family and Moderator role loss take effect immediately',async id=>{
 await system(`update agency_chat_admins set is_active=false where user_id='${uid(2)}';`);
 assert.equal((await collaboration(2,id,'notes_read')).can_edit,false);await denies(()=>collaboration(2,id,'notes_save',{content:'no',version:0}),/meeting_editor_required/);
 await system(`update agency_memberships set left_at=now() where user_id='${uid(3)}';`);await denies(()=>collaboration(3,id,'card'),/family_membership_required/);
});
await check('Authenticated users cannot forge actor or write private note rows',async id=>{
 await db.exec('set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',sub:uid(3)})]);
 await denies(()=>db.query('select public.family_meeting_collaboration_api($1,$2,$3,$4)',[uid(1),uid(101),id,'notes_read']),/permission denied/);
 await denies(()=>db.query('insert into famo_private.family_meeting_notes(meeting_id) values($1)',[id]),/permission denied/);
});
async function prep(n,action='read',extra={}){await db.exec('set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:'authenticated',sub:uid(n)})]);return (await db.query('select public.family_meeting_preparation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) data',[uid(101),action,extra.id||null,extra.title||'Selected plan',extra.starts||null,'UTC',extra.mode||'now',extra.revision||null,extra.audience||null,extra.selected||null])).rows[0].data;}
async function deletion(n,id,kind,extra={}){await service();return (await db.query('select public.family_meeting_delete($1,$2,$3,$4,$5,$6,$7) data',[uid(n),uid(101),extra.operation||uid(700),kind,id,extra.item||null,extra.finish||false])).rows[0].data;}
async function recording(n,id,action='read',session=uid(800)){await service();return (await db.query('select public.family_meeting_temporary_recording($1,$2,$3,$4,$5) data',[uid(n),uid(101),id,action,session])).rows[0].data;}
await check('Selected members persist and excluded members cannot see invitations or get room access',async id=>{
 await meeting(1,'end',id);
 const plan=(await prep(1,'create',{id:uid(600),audience:'selected',selected:[uid(3)]})).plans.find(p=>p.id===uid(600));assert.deepEqual(plan.selected_members,[uid(3)]);
 assert.equal((await prep(2)).plans.some(p=>p.id===plan.id),false);assert.equal((await prep(3)).plans.some(p=>p.id===plan.id),true);
 await service();const started=(await db.query('select public.family_meeting_prepared_start($1,$2,$3) data',[uid(1),uid(101),plan.id])).rows[0].data;
 await denies(()=>meeting(2,'join',started.state.meeting.id),/meeting_audience_denied/);await meeting(3,'join',started.state.meeting.id);
 await denies(()=>collaboration(2,started.state.meeting.id,'notes_read'),/meeting_audience_denied/);
 await denies(()=>files(2,'list',started.state.meeting.id),/meeting_audience_denied/);
});
await check('Moderator-only audience rejects members and revokes demoted Moderator',async id=>{
 await meeting(1,'end',id);await prep(1,'create',{id:uid(600),audience:'moderators'});
 await service();const started=(await db.query('select public.family_meeting_prepared_start($1,$2,$3) data',[uid(1),uid(101),uid(600)])).rows[0].data.state.meeting.id;
 await meeting(2,'join',started);await denies(()=>meeting(3,'join',started),/meeting_audience_denied/);
 await system(`update agency_chat_admins set is_active=false where user_id='${uid(2)}';`);await denies(()=>meeting(2,'read',started),/meeting_audience_denied/);
 const view=await meeting(1,'read',started);assert.equal(view.state.participants.some(p=>p.user_id===uid(2)),false);
});
await check('Audience validation rejects empty selected audience, outsiders, and member edits',async()=>{
 await denies(()=>prep(1,'create',{id:uid(600),audience:'selected',selected:[]}),/meeting_audience_invalid/);
 await denies(()=>prep(1,'create',{id:uid(600),audience:'selected',selected:[uid(4)]}),/meeting_audience_invalid/);
 await denies(()=>prep(3,'create',{id:uid(600),audience:'everyone'}),/family_leader_required/);
 const a=(await prep(1,'create',{id:uid(600),audience:'selected',selected:[uid(3)]})).plans.find(p=>p.id===uid(600));
 const b=(await prep(1,'update',{id:a.id,audience:'moderators',revision:a.updated_at})).plans.find(p=>p.id===a.id);assert.equal(b.audience,'moderators');assert.deepEqual(b.selected_members,[]);
});
await check('Archive deletion requires current Leader and ended meeting',async id=>{
 await denies(()=>deletion(1,id,'meeting'),/meeting_archive_only/);await meeting(1,'end',id);
 await denies(()=>deletion(2,id,'meeting'),/family_leader_required/);await denies(()=>deletion(3,id,'meeting'),/family_leader_required/);
 await system(`update agencies set owner_user_id='${uid(2)}' where id='${uid(101)}';`);await denies(()=>deletion(1,id,'meeting'),/family_leader_required/);
 assert.equal((await deletion(2,id,'meeting')).finished,false);
});
await check('Deleting notes removes revisions and blocks stale overwrite',async id=>{
 await collaboration(1,id,'notes_save',{content:'private notes',version:0});await meeting(1,'end',id);await deletion(1,id,'notes');
 const cleared=await collaboration(3,id,'notes_read');assert.equal(cleared.content,'');assert.equal(cleared.version,2);
 assert.equal((await collaboration(2,id,'notes_save',{content:'stale draft',version:1})).conflict,true);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from famo_private.family_meeting_note_revisions where meeting_id=$1',[id])).rows[0].n,0);
});
await check('File deletion queue is scoped, idempotent and denies access while retrying',async id=>{
 const file=await collaboration(3,id,'file_reserve',{fileId:uid(501),name:'test.pdf',size:20});await meeting(1,'end',id);
 const job=await deletion(1,id,'file',{item:file.id});assert.deepEqual(job.paths,[file.path]);assert.equal((await files(1,'archive',null)).pending_deletions[0].id,uid(700));assert.deepEqual((await files(3,'archive',null)).pending_deletions,[]);assert.deepEqual(await deletion(1,id,'file',{item:file.id}),job);
 await denies(()=>files(1,'download',id,{file:file.id}),/meeting_file_changed/);await denies(()=>collaboration(2,id,'file_restore',{fileId:file.id}),/meeting_file_changed/);
 assert.equal((await deletion(1,id,'file',{item:file.id,finish:true})).finished,true);assert.equal((await deletion(1,id,'file',{item:file.id,finish:true})).finished,true);
 await denies(()=>deletion(1,id,'notes'),/meeting_action_invalid/);
});
await check('Delete entire history preserves active meeting and future invitation',async id=>{
 await meeting(1,'end',id);await prep(1,'create',{id:uid(600),mode:'scheduled',starts:new Date(Date.now()+3600000).toISOString()});
 const active=(await meeting(1,'start')).state.meeting.id;
 await deletion(1,null,'history');assert.equal((await files(1,'archive',null)).meetings.length,0);await denies(()=>collaboration(1,id,'card'),/meeting_changed/);
 await deletion(1,null,'history',{finish:true});assert.equal((await meeting(1)).state.meeting.id,active);assert.equal((await prep(1)).plans.some(p=>p.id===uid(600)),true);
});
await check('Temporary recording gates Premium Leader, nonce, and lease ownership',async id=>{
 assert.equal((await recording(1,id)).can_record,false);await denies(()=>recording(1,id,'start'),/recording_premium_required/);
 await system(`update profiles set is_vip=true,vip_until=now()+interval '1 day' where id in ('${uid(1)}','${uid(2)}');`);
 await denies(()=>recording(2,id,'start'),/family_leader_required/);
 assert.equal((await recording(1,id,'start')).active,true);assert.equal((await recording(3,id)).active,true);
 await denies(()=>recording(1,id,'start',uid(801)),/recording_changed/);assert.equal((await recording(1,id,'stop',uid(801))).active,true);
 assert.equal((await recording(1,id,'stop')).active,false);
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from famo_private.family_meeting_recordings')).rows[0].n,0);
});
await check('Temporary lease expires and clears when Premium expires or meeting ends',async id=>{
 await system(`update profiles set is_vip=true,vip_until=now()+interval '1 day' where id='${uid(1)}';`);await recording(1,id,'start');
 await system(`update famo_private.family_meetings set temporary_recording_until=now()-interval '1 second' where id='${id}';`);assert.equal((await recording(3,id)).active,false);
 await recording(1,id,'start');await system(`update profiles set vip_until=now()-interval '1 second' where id='${uid(1)}';`);assert.equal((await recording(3,id)).active,false);
 await system(`update profiles set vip_until=now()+interval '1 day' where id='${uid(1)}';`);await recording(1,id,'start');await meeting(1,'end',id);assert.equal((await recording(3,id)).active,false);
});
console.log(`Final completion database regression: ${passed} passed, 0 failed`);await db.close();

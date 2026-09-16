import {spawn} from 'node:child_process';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
const executable=path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe');
const database='broadcast_social_'+Date.now(),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function run(query,db=database){const child=spawn(executable,['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54330','-U','broadcast_test','-d',db],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='',error='',ready;const barrier=new Promise(r=>{ready=r;});const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))ready();});child.stderr.on('data',b=>{error+=b;});child.on('close',code=>code?reject(Error(error)):resolve(output.trim()));});child.stdin.end(query);return {done,barrier};}
const sql=q=>run(q).done;
await run('create database '+database+';','postgres').done;
await sql(`do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon;create role authenticated;create role service_role bypassrls;end if;end$$;
create schema famo_private;create table profiles(id uuid primary key,profile_id bigint,name text,avatar_url text,verified boolean,is_blocked boolean,last_seen timestamptz,last_seen_at timestamptz);create table blocks(blocker uuid,blocked uuid);
create function famo_private.quality_complete(u uuid) returns boolean language sql as $$select exists(select 1 from public.profiles where id=u and avatar_url is not null and name is not null)$$;`);
await sql(fs.readFileSync('supabase/migrations/20260915092403_creator_collaboration_foundation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260916053051_broadcast_core_foundation.sql','utf8'));
await sql(`create table public.wallets(user_id uuid primary key,level int);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create publication supabase_realtime;create table public.creator_invitation_signals(user_id uuid primary key,revision uuid default gen_random_uuid(),updated_at timestamptz default now());`);
await sql(fs.readFileSync('supabase/migrations/20260916175316_broadcast_social_stage_foundation.sql','utf8'));
await sql(`insert into profiles(id,profile_id,name,avatar_url) values('${uid(1)}',1,'Host','photo'),('${uid(2)}',2,'Viewer','photo');insert into famo_private.creator_profiles(user_id) values('${uid(1)}');update famo_private.broadcast_config set creation_enabled=true,worker_seen_at=clock_timestamp(),webhook_seen_at=clock_timestamp();`);
const api=(who,action,body)=>`select public.broadcast_gateway('${uid(who)}','${action}','${JSON.stringify(body)}');`;
const work=(action,body={})=>`select public.broadcast_worker_gateway('${action}','${JSON.stringify(body)}');`;
const json=async q=>JSON.parse(await sql(q));let count=0;
async function barrierRace(first,second){const a=run(`begin;${first}select 'LOCK_READY';select pg_sleep(0.5);commit;`);let timer;await Promise.race([a.barrier,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('barrier timeout')),5000);}),a.done.then(()=>{throw Error('first transaction missed barrier');})]).finally(()=>clearTimeout(timer));const b=run(second);return Promise.allSettled([a.done,b.done]);}
try{
 for(let n=3;n<=8;n++)await sql(`insert into profiles(id,profile_id,name,avatar_url) values('${uid(n)}',${n},'Viewer ${n}','photo');`);
 await sql("update famo_private.broadcast_config set phase_b_qa_enabled=true;insert into famo_private.broadcast_qa_accounts select id,now()+interval '1 hour' from profiles;");
 const h=await json(api(1,'create',{title:'Concurrent stage',visibility:'public',requestId:uid(90)})),id=h.broadcast.id;
 await sql(`update famo_private.broadcasts set qa_test=true where id='${id}';`);
 const sync=async people=>{const c=await json(work('claim',{broadcastId:id,force:true}));return json(work('sync',{broadcastId:id,lease:c.lease,participants:people}));};
 const person=s=>({identity:s.self.identity,active:true,media:true});
 await sql(api(1,'start',{broadcastId:id}));await sync([person(h)]);
 const requests={};for(let n=2;n<=6;n++){await sql(api(n,'join',{broadcastId:id}));await sql(api(n,'join_audience',{broadcastId:id}));const r=await json(api(n,'guest_request',{broadcastId:id}));requests[n]=r.requests[0].id;}
 for(let n=2;n<=4;n++)await sql(api(1,'guest_accept',{broadcastId:id,invitationId:requests[n]}));
 const seats=await barrierRace(api(1,'guest_accept',{broadcastId:id,invitationId:requests[5]}),api(1,'guest_accept',{broadcastId:id,invitationId:requests[6]}));assert.equal(seats.filter(x=>x.status==='fulfilled').length,1);assert.equal(Number(await sql(`select count(*) from famo_private.broadcast_members where broadcast_id='${id}' and role='guest' and admitted;`)),4);console.log('PASS concurrent fifth/sixth admissions cannot exceed four Guest seats');
 const duplicate=await barrierRace(api(2,'chat_send',{broadcastId:id,requestId:uid(80),text:'one'}),api(2,'chat_send',{broadcastId:id,requestId:uid(80),text:'one'}));assert.ok(duplicate.every(x=>x.status==='fulfilled'));assert.equal(Number(await sql(`select count(*) from famo_private.broadcast_chat where broadcast_id='${id}';`)),1);console.log('PASS concurrent duplicate chat produces one message');
 const g=await json(api(2,'join',{broadcastId:id}));await sync([person(h),person(g)]);
 const removed=await barrierRace(api(1,'stage_delegate',{broadcastId:id,userId:uid(2)}),api(1,'guest_remove',{broadcastId:id,userId:uid(2)}));assert.ok(removed.every(x=>x.status==='fulfilled'));let state=await json(api(1,'read',{broadcastId:id}));assert.equal(state.broadcast.main_stage_user_id,null);assert.equal((await json(api(2,'join',{broadcastId:id}))).self.role,'viewer');console.log('PASS delegation/remove race cannot retain Main Stage or Guest role');
 await sql(api(1,'moderator_set',{broadcastId:id,userId:uid(2),enabled:true}));
 const revoke=await barrierRace(api(1,'moderator_set',{broadcastId:id,userId:uid(2),enabled:false}),api(2,'chat_mute',{broadcastId:id,userId:uid(3),enabled:true}));assert.equal(revoke[0].status,'fulfilled');assert.equal(revoke[1].status,'rejected');assert.match(revoke[1].reason.message,/host_required/);console.log('PASS Moderator removal wins race against queued moderation');
 await sql(api(1,'moderator_set',{broadcastId:id,userId:uid(2),enabled:true}));
 const ban=await barrierRace(api(2,'audience_ban',{broadcastId:id,userId:uid(6)}),api(2,'guest_accept',{broadcastId:id,invitationId:requests[6]}));assert.equal(ban[0].status,'fulfilled');assert.equal(ban[1].status,'rejected');assert.equal(Number(await sql(`select count(*) from famo_private.broadcast_members where broadcast_id='${id}' and user_id='${uid(6)}' and admitted;`)),0);console.log('PASS Ban serializes with Guest acceptance and prevents admission');
 const g3=await json(api(3,'join',{broadcastId:id}));await sync([person(h),person(g3)]);
 const ended=await barrierRace(api(1,'stage_delegate',{broadcastId:id,userId:uid(3)}),api(1,'end',{broadcastId:id}));assert.ok(ended.every(x=>x.status==='fulfilled'));state=await json(api(1,'read',{broadcastId:id}));assert.equal(state.broadcast.state,'ended');assert.equal(state.broadcast.main_stage_user_id,null);assert.equal(Number(await sql(`select count(*) from famo_private.broadcast_media_jobs where broadcast_id='${id}' and kind='end';`)),1);console.log('PASS End serializes with delegation and retains one cleanup job');
 const afterEnd=await barrierRace(api(1,'end',{broadcastId:id}),api(2,'chat_mute',{broadcastId:id,userId:uid(3),enabled:true}));assert.equal(afterEnd[1].status,'rejected');assert.match(afterEnd[1].reason.message,/ended/);console.log('PASS End blocks queued Moderator actions');
 console.log('SOCIAL NATIVE CONCURRENCY: 7 scenarios passed');
}finally{await run('drop database '+database+' with (force);','postgres').done;}

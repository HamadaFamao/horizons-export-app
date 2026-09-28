import {spawn} from 'node:child_process';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
const executable=process.env.PSQL_PATH;if(!executable)throw Error('PSQL_PATH required');
const database='live_context_'+Date.now(),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function run(query,db=database){const child=spawn(executable,['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54337','-U','broadcast_test','-d',db],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='',error='',ready;const barrier=new Promise(r=>{ready=r;});const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))ready();});child.stderr.on('data',b=>{error+=b;});child.on('close',code=>code?reject(Error(error)):resolve(output.trim()));});child.stdin.end(query);return {done,barrier};}
const sql=q=>run(q).done;
await run('create database '+database+';','postgres').done;
try{
await sql(`do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon;create role authenticated;create role service_role bypassrls;end if;end$$;
create schema famo_private;create table profiles(id uuid primary key,profile_id bigint,name text,avatar_url text,verified boolean,is_blocked boolean,last_seen timestamptz,last_seen_at timestamptz);create table blocks(blocker uuid,blocked uuid);
create function famo_private.quality_complete(u uuid) returns boolean language sql as $$select exists(select 1 from public.profiles where id=u and avatar_url is not null and name is not null)$$;`);
await sql(fs.readFileSync('supabase/migrations/20260915092403_creator_collaboration_foundation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260916053051_broadcast_core_foundation.sql','utf8'));
await sql(`create table public.wallets(user_id uuid primary key,level int);create schema auth;create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create publication supabase_realtime;create table public.creator_invitation_signals(user_id uuid primary key,revision uuid default gen_random_uuid(),updated_at timestamptz default now());`);
await sql(fs.readFileSync('supabase/migrations/20260916175316_broadcast_social_stage_foundation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260916201947_broadcast_presence_stabilization.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260917190000_broadcast_qa_only_creation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260917191000_broadcast_observation_signal_filter.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260917202842_broadcast_session_completion.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260917204751_broadcast_session_gateway_service_execute.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260917222334_broadcast_channel_foundation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260918200153_broadcast_channel_community_away.sql','utf8'));
await sql(`alter table public.profiles add column do_not_disturb boolean default false;create table public.user_follows(follower_id uuid,following_id uuid,primary key(follower_id,following_id));create table public.notifications(id bigint generated always as identity,user_id uuid,actor_id uuid,type text check(type in ('room_invite','follow')),entity_type text,entity_id bigint);create function famo_private.connections_allowed(a uuid,b uuid) returns boolean language sql as $$select famo_private.collaboration_allowed(a,b)$$;create function famo_private.connections_mutual(a uuid,b uuid) returns boolean language sql as $$select exists(select 1 from public.user_follows where follower_id=a and following_id=b) and exists(select 1 from public.user_follows where follower_id=b and following_id=a)$$;`);
await sql("create table auth.users(id uuid primary key,deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean default false);create function public.qa_auth_user() returns trigger language plpgsql as $$begin insert into auth.users(id) values(new.id);return new;end$$;create trigger qa_auth after insert on profiles for each row execute function public.qa_auth_user();");
await sql(fs.readFileSync('supabase/migrations/20260919172511_broadcast_functional_stage_invitations.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260919200912_broadcast_stage_navigation_stability.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260919235153_broadcast_studio_presentation.sql','utf8'));


await sql(`create table public.sent_gifts(id bigint primary key,sender_id uuid,recipient_id uuid,broadcast_id uuid,coins_spent bigint);create schema cron;create table cron.job(jobname text primary key,schedule text,command text);create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule returning 1::bigint$$;`);
// Read-only gift presentation dependencies; no financial ingress is exercised.
await sql(`alter table public.sent_gifts add column gift_id bigint;
create table public.gift_catalog(id bigint primary key,name_en text,icon_url text,animation_asset_url text,effect_level int,animation_type text);
create table famo_private.broadcast_gift_events(id bigint,broadcast_id uuid,recipient_id uuid,sender_id uuid,created_at timestamptz,sent_gift_id bigint);`);
for(const m of ['20260920151010_broadcast_chat_interactions.sql','20260920183246_broadcast_classic_completion.sql','20260920211203_broadcast_sleeping_lifecycle.sql','20260920211806_broadcast_conversation_parity.sql','20260920215432_broadcast_sleeping_return_consistency.sql','20260921130908_broadcast_closure_invitations.sql','20260921175828_broadcast_emoji_repeat_parity.sql','20260921175847_broadcast_qa_music_source_parity.sql','20260922205743_live_pk_foundation.sql','20260922205759_live_pk_commands.sql','20260922205834_live_pk_media.sql','20260922214702_live_pk_verified_host_session_recovery.sql','20260922215254_live_pk_host_recovery_grace.sql','20260923213619_live_pk_transient_absence_polish.sql','20260926120000_live_pk_liveness_scope.sql'])await sql(fs.readFileSync('supabase/migrations/'+m,'utf8'));
await sql(fs.readFileSync('supabase/migrations/20260926201704_live_context_switch_pk_topology.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260926224406_broadcast_preview_lease_viewer_feed.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260926230704_broadcast_preview_context_generation.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260927155738_broadcast_retained_viewer_silent_preview.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260927202837_live_pk_shared_ownership_primitives.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260928064532_live_pk_team_assembly.sql','utf8'));
await sql(`insert into public.profiles(id,profile_id,name,avatar_url,is_blocked) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,n,'QA '||n,'photo',false from generate_series(1,7)n;
insert into famo_private.creator_profiles(user_id) select id from profiles;
update famo_private.broadcast_config set creation_enabled=true,phase_b_qa_enabled=true,worker_seen_at=clock_timestamp(),webhook_seen_at=clock_timestamp();
insert into famo_private.broadcast_qa_accounts select id,'infinity'::timestamptz from profiles;`);

await sql("update famo_private.live_pk_config set enabled=true,team_assembly_enabled=true");
const call=async(n,a,b={})=>JSON.parse(await sql("select public.broadcast_gateway('"+uid(n)+"','"+a+"','"+JSON.stringify(b)+"')"));
const bids=[];for(let n=1;n<=6;n++){const r=await call(n,'create',{title:'Local Team assembly',visibility:'public',requestId:uid(100+n)});bids.push(r.broadcast.id);}
await sql("update famo_private.broadcasts set state='live',host_connected=true,observed_at=clock_timestamp(),started_at=clock_timestamp();insert into famo_private.live_pk_preferences select id,true from public.profiles;");
let seq=10000;const cmd=(n,action,body={},requestId=uid(seq++))=>sql("select public.live_pk_gateway('"+uid(n)+"','"+action+"','"+JSON.stringify({broadcastId:bids[n-1],...(!['team_read','team_discover','read','discover'].includes(action)?{requestId}:{}),...body})+"')").then(JSON.parse);
const read=async n=>(await cmd(n,'team_read')).assemblies;
const refresh=()=>sql("update famo_private.broadcasts set observed_at=clock_timestamp()");
const create=async n=>(await cmd(n,'team_create')).assemblies.find(x=>x.invited_by===uid(n));
const invite=async(n,p,slot,target)=>cmd(n,'team_invite',{pkId:p.id,revision:p.revision,slot,rivalId:bids[target-1]});
const accept=async(n,p,action='team_accept',request)=>{const q=p.slots.find(x=>x.host_id===uid(n));return cmd(n,action,{pkId:p.id,revision:p.revision,slot:q.slot,invitationId:q.invitation_id},request)};
const cancel=async(n,p)=>cmd(n,'team_cancel',{pkId:p.id,revision:p.revision});
let p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];const old=p;await invite(1,p,'B1',3);p=(await read(1))[0];await assert.rejects(accept(2,old),/pk_changed|pk_invitation_changed/);
const claim=await Promise.allSettled([invite(1,p,'B2',4),invite(1,p,'B2',5)]);assert.equal(claim.filter(x=>x.status==='fulfilled').length,1);
p=(await read(1))[0];const target=p.slots.find(x=>x.slot==='B2').host_id===uid(4)?4:5;
const request=uid(seq++);const dup=await Promise.all(Array.from({length:8},()=>accept(2,p,'team_accept',request)));assert.deepEqual(dup[0],dup[7]);assert.equal(await sql("select count(*) from famo_private.live_pk_reservations where broadcast_id='"+bids[1]+"'"),'1');
p=(await read(1))[0];await accept(3,p);p=(await read(1))[0];await accept(target,p);p=(await read(1))[0];assert.equal(p.state,'assembled');assert.equal(p.slots.filter(x=>x.status==='accepted').length,4);assert.equal(await sql("select count(*) from famo_private.live_pk_reservations where pk_id='"+p.id+"'"),'4');
await assert.rejects(cmd(1,'ready',{pkId:p.id,revision:p.revision}),/pk_unavailable/);
assert.equal(await sql('select count(*) from famo_private.pk_shared_exports'),'0');assert.equal(await sql('select count(*) from famo_private.live_pk_exports'),'0');
await assert.rejects(call(1,'guest_invite',{broadcastId:bids[0],userId:uid(7)}),/broadcast_pk_guests_unavailable/);
await assert.rejects(call(7,'guest_request',{broadcastId:bids[0]}),/broadcast_pk_guests_unavailable/);
await assert.rejects(cmd(1,'invite',{rivalId:bids[5],duration:60}),/pk_reserved/);
await cancel(1,p);assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');
console.log('PASS assembled-only boundary, revision reissue, concurrent slot claims, idempotent accepts, 1v1 conflict, Guest rejection, no media');
await refresh();let a=await create(1),b=await create(5);await invite(1,a,'A2',2);a=(await read(1))[0];await invite(5,b,'A2',2);b=(await read(5))[0];
const competing=await Promise.allSettled([accept(2,a),accept(2,b)]);assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);assert.equal(await sql("select count(*) from famo_private.live_pk_reservations where broadcast_id='"+bids[1]+"'"),'1');await cancel(1,(await read(1))[0]);await cancel(5,(await read(5))[0]);
console.log('PASS one Host/broadcast cannot accept two sessions');
await refresh();p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];await accept(2,p,'team_decline');p=(await read(1))[0];assert.equal(p.slots[1].status,'declined');await invite(1,p,'A2',3);p=(await read(1))[0];await sql("update famo_private.live_pk_team_slots set expires_at=clock_timestamp()-interval '1 second' where pk_id='"+p.id+"' and slot='A2'");await assert.rejects(accept(3,p),/pk_changed|pk_invitation_changed/);p=(await read(1))[0];assert.equal(p.slots[1].status,'expired');await cancel(1,p);
console.log('PASS decline, invitation expiry and replacement');
await refresh();p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];await sql("insert into public.blocks values('"+uid(1)+"','"+uid(2)+"')");await assert.rejects(accept(2,p),/pk_closed|pk_rival_unavailable/);await cmd(1,'team_read');await sql('delete from public.blocks');assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');
await refresh();p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];await sql("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id='"+uid(2)+"'");await assert.rejects(accept(2,p),/pk_host_unavailable|pk_unavailable|pk_closed|pk_rival_unavailable/);await sql("update auth.users set banned_until=null");await cancel(1,(await read(1))[0]);
await refresh();p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];await sql("update famo_private.broadcasts set visibility='private' where id='"+bids[1]+"'");await assert.rejects(accept(2,p),/pk_host_unavailable|pk_closed|pk_rival_unavailable/);await sql("update famo_private.broadcasts set visibility='public'");await cancel(1,(await read(1))[0]);
console.log('PASS block, ban and access changes before acceptance');
await refresh();p=await create(1);await invite(1,p,'A2',2);p=(await read(1))[0];await sql("update famo_private.broadcasts set main_stage_user_id='"+uid(7)+"' where id='"+bids[1]+"'");await assert.rejects(accept(2,p),/pk_host_unavailable|pk_host_only_required/);await sql('update famo_private.broadcasts set main_stage_user_id=null');await cancel(1,(await read(1))[0]);
for(const role of ['anon','authenticated']){await assert.rejects(sql('set role '+role+";select public.live_pk_gateway('"+uid(1)+"','team_create','{}')"),/permission denied/);await assert.rejects(sql('set role '+role+";select famo_private.live_pk_team_command('"+uid(1)+"','team_create','{}')"),/permission denied/);}
assert.equal(await sql("select relrowsecurity from pg_class where oid='famo_private.live_pk_team_slots'::regclass"),'t');
await refresh();p=await create(1);await sql("update famo_private.live_pk_sessions set setup_until=clock_timestamp()-interval '1 second' where id='"+p.id+"'");await cmd(1,'team_read');assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');
await refresh();const ordinary=await cmd(1,'invite',{rivalId:bids[1],duration:60});assert.equal(ordinary.session.mode,'1v1');await cmd(2,'decline',{pkId:ordinary.session.id});assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');
assert.equal(await sql("select count(*) from famo_private.broadcasts where state='live'"),'6');
console.log('PASS Guest topology, helper denial/RLS, assembly expiry/cancel cleanup and ordinary 1v1 regression');
console.log('ALL TEAM STAGE A DATABASE TESTS PASS');
}finally{await run('drop database '+database+' with (force);','postgres').done;}

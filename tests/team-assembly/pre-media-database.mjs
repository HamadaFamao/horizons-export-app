import {arenaCases} from '../team-arena/database-cases.mjs';
import {unifiedCases} from './unified-database-cases.mjs';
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
await sql(fs.readFileSync('supabase/migrations/20260928095719_live_pk_team_pre_media.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260928101736_live_pk_team_observation_order.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260928114711_live_pk_unified_lobby.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260928184145_live_pk_team_shared_registration.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260929002512_live_pk_team_media_preparation.sql','utf8'));
await sql(`insert into public.profiles(id,profile_id,name,avatar_url,is_blocked) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,n,'QA '||n,'photo',false from generate_series(1,7)n;
insert into famo_private.creator_profiles(user_id) select id from profiles;
update famo_private.broadcast_config set creation_enabled=true,phase_b_qa_enabled=true,worker_seen_at=clock_timestamp(),webhook_seen_at=clock_timestamp();
insert into famo_private.broadcast_qa_accounts select id,'infinity'::timestamptz from profiles;`);

await sql("update famo_private.live_pk_config set enabled=true,team_assembly_enabled=true");
const call=async(n,a,b={})=>JSON.parse(await sql("select public.broadcast_gateway('"+uid(n)+"','"+a+"','"+JSON.stringify(b)+"')"));
const bids=[];for(let n=1;n<=6;n++){const r=await call(n,'create',{title:'Local Team assembly',visibility:'public',requestId:uid(100+n)});bids.push(r.broadcast.id);}
await sql("update famo_private.broadcasts set state='live',host_connected=true,observed_at=clock_timestamp(),started_at=clock_timestamp();insert into famo_private.live_pk_preferences select id,true from public.profiles;");
let seq=10000;const rawCmd=(n,action,body={},requestId=uid(seq++))=>sql("select public.live_pk_gateway('"+uid(n)+"','"+action+"','"+JSON.stringify({broadcastId:bids[n-1],...(!['team_read','team_discover','read','discover'].includes(action)?{requestId}:{}),...body})+"')").then(JSON.parse);
const read=async n=>(await cmd(n,'team_read')).assemblies;
const refresh=()=>sql("update famo_private.broadcasts set observed_at=clock_timestamp()");
const create=async n=>(await cmd(n,'team_create')).assemblies.find(x=>x.invited_by===uid(n));
const invite=async(n,p,slot,target)=>cmd(n,'team_invite',{pkId:p.id,revision:p.revision,slot,rivalId:bids[target-1]});
const accept=async(n,p,action='team_accept',request)=>{const q=p.slots.find(x=>x.host_id===uid(n));return cmd(n,action,{pkId:p.id,revision:p.revision,slot:q.slot,invitationId:q.invitation_id},request)};
const cancel=async(n,p)=>cmd(n,'team_cancel',{pkId:p.id,revision:p.revision});
const versions=new Map();
const cmd=async(n,action,body={},requestId)=>{
 if(['team_read','team_ready','team_duration'].includes(action)){
  const probe=await rawCmd(n,'team_probe',{...(body.pkId?{pkId:body.pkId}:{})});
  body={...body,authority:{at:new Date().toISOString(),sources:probe.sources.map(x=>({...x,hostSid:'PA_'+(versions.get(x.actorId)||x.actorId.replaceAll('-',''))}))}};
 }
 return rawCmd(n,action,body,requestId);
};
const assembled=async()=>{await refresh();let p=await create(1);for(const [slot,n] of [['A2',2],['B1',3],['B2',4]]){await invite(1,p,slot,n);p=(await read(1))[0];await accept(n,p);p=(await read(1))[0];}return p;};
const readyBody=(p,n)=>{const q=p.slots.find(x=>x.host_id===uid(n));return {pkId:p.id,slot:q.slot,revision:p.revision,configRevision:p.team_config_revision,contextGeneration:q.context_generation,hostSid:q.host_sid};};
let p;
if(!process.env.D2_ONLY){
p=await create(1);
await sql(`insert into public.user_follows values('${uid(1)}','${uid(2)}'),('${uid(2)}','${uid(1)}');`);
let pool=(await cmd(1,'team_discover',{pkId:p.id})).candidates;
assert.equal(pool.find(x=>x.host_id===uid(2)).friend,true);assert.equal(pool.find(x=>x.host_id===uid(3)).friend,false);
await sql(`update famo_private.live_pk_preferences set accept_challenges=false where host_id='${uid(2)}';insert into public.blocks values('${uid(1)}','${uid(3)}');update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id='${uid(4)}';update famo_private.broadcasts set observed_at=clock_timestamp()-interval '31 seconds' where id='${bids[4]}';`);
pool=(await cmd(1,'team_discover',{pkId:p.id})).candidates;assert.deepEqual(pool.map(x=>x.host_id),[uid(6)]);
await sql(`update famo_private.live_pk_preferences set accept_challenges=true;delete from public.blocks;update auth.users set banned_until=null;`);await refresh();
const randomRequest=uid(seq++),randomBody={pkId:p.id,revision:p.revision,slot:'B2'};
const random=await cmd(1,'team_random',randomBody,randomRequest);assert.deepEqual(await cmd(1,'team_random',randomBody,randomRequest),random);
p=(await read(1))[0];const selected=p.slots.find(x=>x.slot==='B2');assert.equal(selected.status,'pending');const n=Number(selected.host_id.slice(-12));await accept(n,p,'team_decline');p=(await read(1))[0];await cmd(1,'team_random',{pkId:p.id,revision:p.revision,slot:'B2'});p=(await read(1))[0];assert.notEqual(p.slots.find(x=>x.slot==='B2').host_id,selected.host_id);await cancel(1,p);
console.log('PASS fresh friend/nonfriend eligibility, preference/block/ban/staleness exclusions, random idempotency and anti-repeat');
p=await assembled();assert.equal(p.state,'assembled');
await assert.rejects(cmd(1,'team_ready',{...readyBody(p,1),slot:'B1'}),/pk_source_changed/);
await assert.rejects(cmd(1,'team_ready',{...readyBody(p,1),hostSid:'PA_oldDevice'}),/pk_source_changed/);
await assert.rejects(cmd(1,'team_ready',{...readyBody(p,1),revision:p.revision-1}),/pk_changed/);
const same=uid(seq++);const duplicate=await Promise.all(Array.from({length:4},()=>cmd(1,'team_ready',readyBody(p,1),same)));assert.deepEqual(duplicate[0],duplicate[3]);
p=(await read(1))[0];assert.ok(p.slots.find(x=>x.slot==='A1').ready_contract);
await cmd(1,'team_duration',{pkId:p.id,revision:p.revision,configRevision:p.team_config_revision,duration:180});const old=p;p=(await read(1))[0];assert.equal(p.slots.every(x=>x.ready_contract===null),true);assert.equal(p.team_config_revision,2);await assert.rejects(cmd(2,'team_ready',readyBody(old,2)),/pk_changed/);
for(let n=1;n<=3;n++)await cmd(n,'team_ready',readyBody(p,n));assert.equal((await read(1))[0].state,'assembled');
const fourth=uid(seq++);const results=await Promise.all(Array.from({length:4},()=>cmd(4,'team_ready',readyBody(p,4),fourth)));assert.deepEqual(results[0],results[3]);p=(await read(1))[0];assert.equal(p.state,'team_countdown');assert.ok(p.team_countdown_id);const countdown=p.team_countdown_id;
assert.equal((await read(2))[0].team_countdown_id,countdown);
await sql(`update famo_private.live_pk_sessions set team_countdown_until=clock_timestamp()-interval '1 second' where id='${p.id}'`);p=(await read(1))[0];assert.equal(p.state,'media_pending');assert.equal(p.starts_at,null);assert.equal(p.ends_at,null);
for(const t of ['pk_shared_exports','pk_shared_observers','live_pk_exports','live_pk_observers','live_pk_gifts'])assert.equal(await sql('select count(*) from famo_private.'+t),'0');
await cancel(1,p);
console.log('PASS four self-Ready, wrong/stale device/slot/revision rejection, config reset, concurrent fourth Ready, one countdown, media/scoring hard stop');
p=await assembled();await cmd(1,'team_ready',readyBody(p,1));versions.set(uid(1),'newSession');p=(await read(1))[0];assert.equal(p.slots.find(x=>x.slot==='A1').ready_contract,null);assert.equal(p.slots.find(x=>x.slot==='A1').host_sid,'PA_newSession');
const orderedProbe=await rawCmd(1,'team_probe'),orderedAt=new Date().toISOString();await read(1);
await rawCmd(1,'team_read',{authority:{at:orderedAt,sources:orderedProbe.sources.map(x=>({...x,hostSid:'PA_oldObservation'}))}});
p=(await read(1))[0];assert.equal(p.slots.find(x=>x.slot==='A1').host_sid,'PA_newSession');await assert.rejects(cmd(1,'team_ready',{...readyBody(p,1),hostSid:'PA_oldObservation'}),/pk_source_changed/);
for(let n=1;n<=4;n++)await cmd(n,'team_ready',readyBody(p,n));p=(await read(1))[0];assert.equal(p.state,'team_countdown');
await sql(`update famo_private.broadcasts set host_connected=false where id='${bids[1]}'`);p=(await read(1))[0];assert.equal(p.state,'assembled');assert.equal(p.slots.every(x=>!x.ready_contract),true);assert.equal(p.team_countdown_id,null);
await sql(`update famo_private.broadcasts set host_connected=true`);await refresh();p=(await read(1))[0];
await sql(`insert into public.blocks values('${uid(2)}','${uid(3)}')`);await cmd(1,'team_read');assert.equal(await sql(`select state from famo_private.live_pk_sessions where id='${p.id}'`),'cancelled');await sql('delete from public.blocks');
p=await assembled();await sql(`update famo_private.live_pk_sessions set setup_until=clock_timestamp()-interval '1 second' where id='${p.id}'`);await cmd(1,'team_read');assert.equal(await sql(`select state from famo_private.live_pk_sessions where id='${p.id}'`),'cancelled');
for(const role of ['anon','authenticated','service_role'])await assert.rejects(sql(`set role ${role};select famo_private.live_pk_team_probe('${uid(1)}','${bids[0]}',null)`),/permission denied/);
for(const role of ['anon','authenticated'])await assert.rejects(sql(`set role ${role};select public.live_pk_gateway('${uid(1)}','team_ready','{}')`),/permission denied/);
assert.equal(await sql("select relrowsecurity from pg_class where oid='famo_private.live_pk_team_random_history'::regclass"),'t');
assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');assert.equal(await sql("select count(*) from famo_private.broadcasts where state='live'"),'6');
// Separate commands/devices may race: only one fourth-Ready transaction starts.
p=await assembled();for(let n=1;n<=3;n++)await cmd(n,'team_ready',readyBody(p,n));
const race=await Promise.allSettled([cmd(4,'team_ready',readyBody(p,4)),cmd(4,'team_ready',readyBody(p,4))]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);p=(await read(1))[0];assert.equal(p.state,'team_countdown');
await assert.rejects(cmd(1,'team_duration',{pkId:p.id,revision:p.revision,configRevision:p.team_config_revision,duration:300}),/pk_changed/);await cancel(1,p);
p=await assembled();for(let n=1;n<=4;n++)await cmd(n,'team_ready',readyBody(p,n));p=(await read(1))[0];
await sql(`update famo_private.broadcasts set state='ended',ended_at=clock_timestamp() where id='${bids[3]}'`);await cmd(1,'team_read');assert.equal(await sql(`select state from famo_private.live_pk_sessions where id='${p.id}'`),'cancelled');assert.equal(await sql("select count(*) from famo_private.broadcasts where state='live'"),'5');
await sql(`update famo_private.broadcasts set state='live',ended_at=null where id='${bids[3]}'`);
p=await assembled();await sql(`update famo_private.broadcasts set main_stage_user_id='${uid(5)}' where id='${bids[1]}'`);await assert.rejects(cmd(2,'team_ready',readyBody(p,2)),/pk_host_only_required/);await sql('update famo_private.broadcasts set main_stage_user_id=null');await cancel(1,(await read(1))[0]);
const staleProbe=await rawCmd(1,'team_probe');await assert.rejects(rawCmd(1,'team_read',{authority:{at:new Date(Date.now()-10000).toISOString(),sources:staleProbe.sources}}),/pk_source_unverified/);
await assert.rejects(rawCmd(1,'team_read',{authority:{at:new Date().toISOString(),sources:staleProbe.sources.map(x=>({...x,contextGeneration:x.contextGeneration-1,hostSid:'PA_old'}))}}),/pk_source_changed/);
console.log('PASS separate-device fourth-Ready race, cancellation, countdown Host end, Guest conflict and stale provider/context observations');
await unifiedCases({cmd,sql,read,uid,bids,refresh,readyBody});
}
await arenaCases({sql,cmd,uid,bids,assembled,readyBody,read,refresh,cancel,versions});
const ordinary=await cmd(1,'invite',{rivalId:bids[1],duration:60});assert.equal(ordinary.session.mode,'1v1');await cmd(2,'decline',{pkId:ordinary.session.id});
console.log('PASS session invalidation, disconnect abort, pairwise revocation, setup TTL, sealed authority, original survival and ordinary 1v1');
}finally{await run('drop database '+database+' with (force);','postgres').done;}

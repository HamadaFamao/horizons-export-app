
import {spawn} from 'node:child_process';import path from 'node:path';import fs from 'node:fs';import assert from 'node:assert/strict';
const executable=process.env.PSQL_PATH;if(!executable)throw Error('PSQL_PATH required');
const database='team_scoring_'+Date.now(),uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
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
const readyBody=(p,n)=>{const q=p.slots.find(x=>x.host_id===uid(n));return {pkId:p.id,slot:q.slot,revision:p.revision,configRevision:p.team_config_revision,contextGeneration:q.context_generation,hostSid:q.host_sid};};await sql(fs.readFileSync('tests/team-scoring/schema-fixture.sql','utf8'));
await sql(fs.readFileSync('tests/team-scoring/financial-baseline.sql','utf8'));
await sql('create trigger trg_record_agency_gift_event after insert on public.sent_gifts for each row execute function public.trg_record_agency_gift_event()');
await sql(fs.readFileSync('supabase/migrations/20260922213450_live_pk_all_broadcast_gift_provenance.sql','utf8'));
await sql('revoke all on function public.send_gift_request(uuid,text,jsonb) from public,anon,service_role;grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated;');
await sql(fs.readFileSync('supabase/migrations/20260928124459_live_pk_team_scoring_contract.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260928184145_live_pk_team_shared_registration.sql','utf8'));
await sql(fs.readFileSync('supabase/migrations/20260929002512_live_pk_team_media_preparation.sql','utf8'));
const {scoringCases}=await import('./cases.mjs');
if(process.env.VIRTUAL_GOODS_TEST){const {virtualGoodsCases}=await import('../virtual-goods/database-cases.mjs');await virtualGoodsCases({sql,uid});}
if(process.env.FRIENDS_BETA_TEST||process.env.CLASSIC_PUBLIC_TEST)await sql(fs.readFileSync('supabase/migrations/20260928160000_broadcast_friends_beta.sql','utf8'));
if(!process.env.FRIENDS_BETA_ONLY&&!process.env.CLASSIC_PUBLIC_ONLY&&!process.env.CLASSIC_PUBLIC_TEST)await scoringCases({sql,run,uid,bids,assembled,cmd,read,readyBody});
if(process.env.CLASSIC_PUBLIC_TEST){
 // Match the current deployed hosting-quality predicate; ordinary Viewers need no Creator enrollment.
 await sql("create or replace function famo_private.quality_complete(u uuid) returns boolean language sql stable security definer set search_path='' as $quality$select exists(select 1 from public.profiles p where p.id=u and nullif(btrim(p.name),'') is not null and nullif(btrim(p.avatar_url),'') is not null);$quality$");
 const fingerprint="select md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' order by p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('famo_private','public') and p.prokind='f' and p.proname not in('broadcast_classic_allowed','broadcast_classic_scope','broadcast_allowed','broadcast_core_api','broadcast_normal_allowed')";
 const tables="select md5(string_agg(c.relrowsecurity::text||c.relforcerowsecurity::text||coalesce(c.relacl::text,''),'' order by c.oid)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and c.relkind='r'";
 const preserved=await sql(fingerprint),tableSecurity=await sql(tables);
 const migration=fs.readFileSync('supabase/migrations/20260929075814_broadcast_classic_public_release.sql','utf8');
 await assert.rejects(()=>sql(migration.replace('ebf6c42c31691a6f175355f61d42ab3f','00000000000000000000000000000000')),/classic_release_provenance_mismatch/);
 await sql(migration);
 assert.equal(await sql(fingerprint),preserved);assert.equal(await sql(tables),tableSecurity);
 if(process.env.CLASSIC_PUBLIC_REGRESSION_ONLY)await scoringCases({sql,run,uid,bids,assembled,cmd,read,readyBody});
 else {const {classicCases}=await import('../classic-public/cases.mjs');await classicCases({sql,run,uid});}
 if(!process.env.CLASSIC_PUBLIC_REGRESSION_ONLY){assert.equal(await sql(fingerprint),preserved);assert.equal(await sql(tables),tableSecurity);}
 console.log('PASS migration drift guard; migration preserves all other function definitions/ACLs and all table RLS/grants, including PK/Music/Gifts/context/worker');
}
if(process.env.MUSIC_ENTITLEMENT_TEST){const {musicCases}=await import('../music/cases.mjs');await musicCases({sql,uid,bids});}
if(process.env.FRIENDS_BETA_TEST){const {betaCases}=await import('../friends-beta/cases.mjs');await betaCases({sql,run,uid});}
}finally{await run('drop database '+database+' with (force);','postgres').done;}

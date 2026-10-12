// Definition-only Broadcast/PK restoration into the same owned local fixture.
// The cron transport is recorded but never executes jobs in this fixture.
import fs from 'node:fs';
export async function loadBroadcastBaseline(c) {
  const migrations=[
    '20260915092403_creator_collaboration_foundation.sql',
    '20260916053051_broadcast_core_foundation.sql',
    '20260916175316_broadcast_social_stage_foundation.sql',
    '20260916201947_broadcast_presence_stabilization.sql',
    '20260917190000_broadcast_qa_only_creation.sql',
    '20260917191000_broadcast_observation_signal_filter.sql',
    '20260917202842_broadcast_session_completion.sql',
    '20260917204751_broadcast_session_gateway_service_execute.sql',
    '20260917222334_broadcast_channel_foundation.sql',
    '20260918200153_broadcast_channel_community_away.sql',
    '20260919172511_broadcast_functional_stage_invitations.sql',
    '20260919200912_broadcast_stage_navigation_stability.sql',
    '20260919235153_broadcast_studio_presentation.sql',
    '20260920151010_broadcast_chat_interactions.sql',
    '20260920183246_broadcast_classic_completion.sql',
    '20260920211203_broadcast_sleeping_lifecycle.sql',
    '20260920211806_broadcast_conversation_parity.sql',
    '20260920215432_broadcast_sleeping_return_consistency.sql',
    '20260921130908_broadcast_closure_invitations.sql',
    '20260921175828_broadcast_emoji_repeat_parity.sql',
    '20260921175847_broadcast_qa_music_source_parity.sql',
    '20260922205743_live_pk_foundation.sql',
    '20260922205759_live_pk_commands.sql',
    '20260922205834_live_pk_media.sql',
    '20260922214702_live_pk_verified_host_session_recovery.sql',
    '20260922215254_live_pk_host_recovery_grace.sql',
    '20260923213619_live_pk_transient_absence_polish.sql',
    '20260926120000_live_pk_liveness_scope.sql',
    '20260926201704_live_context_switch_pk_topology.sql',
    '20260926224406_broadcast_preview_lease_viewer_feed.sql',
    '20260926230704_broadcast_preview_context_generation.sql',
    '20260927155738_broadcast_retained_viewer_silent_preview.sql',
    '20260927202837_live_pk_shared_ownership_primitives.sql',
    '20260928064532_live_pk_team_assembly.sql',
    '20260928095719_live_pk_team_pre_media.sql',
    '20260928101736_live_pk_team_observation_order.sql',
    '20260928114711_live_pk_unified_lobby.sql'
  ];
  await c.query("alter table auth.users add column if not exists deleted_at timestamptz,add column if not exists is_anonymous boolean default false;"+
    "do $$begin if not exists(select 1 from pg_publication where pubname='supabase_realtime') then create publication supabase_realtime;end if;end$$;"+
    "create table public.creator_invitation_signals(user_id uuid primary key,revision uuid default gen_random_uuid(),updated_at timestamptz default now());"+
    "create schema cron;create table cron.job(jobname text primary key,schedule text,command text);"+
    "create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule returning 1::bigint$$;");
  for(const name of migrations){
    if(name==='20260920151010_broadcast_chat_interactions.sql'){
      await c.query("create table famo_private.broadcast_gift_events(id bigint generated always as identity primary key,"+
        "broadcast_id uuid not null references famo_private.broadcasts,channel_id uuid not null references famo_private.broadcast_channels,"+
        "sender_id uuid not null references public.profiles(id),recipient_id uuid not null references public.profiles(id),"+
        "sent_gift_id bigint not null unique references public.sent_gifts(id),created_at timestamptz not null default clock_timestamp());"+
        "alter table famo_private.broadcast_gift_events enable row level security;"+
        "revoke all on famo_private.broadcast_gift_events from public,anon,authenticated,service_role;");
    }
    try{await c.query(fs.readFileSync('supabase/migrations/'+name,'utf8').replace(/\r\n/g,'\n'));}
    catch(e){e.message=name+': '+e.message;throw e;}
  }
  await c.query('create table famo_private.gift_requests(actor_id uuid not null,request_id uuid not null,operation text not null,payload jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor_id,request_id));alter table famo_private.gift_requests enable row level security;revoke all on famo_private.gift_requests from public,anon,authenticated,service_role;');
  // Fill only absent Gift leaves from their exact archived source; never overwrite
  // the newer Chat/Bag/Room authority restored by the Security fixture above.
  const defs=JSON.parse(fs.readFileSync('tests/gift-recipient-credit/predecessors.json','utf8'));
  for(const f of defs){
    const [schema,name]=f.name.split('.');
    const exists=(await c.query('select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.proname=$2 and pg_get_function_identity_arguments(p.oid)=$3',[schema,name,f.args])).rowCount;
    if(!exists && f.name!=='famo_private.live_pk_1v1_gift_request')await c.query(f.definition);
  }
  for(const name of ['20260922213450_live_pk_all_broadcast_gift_provenance.sql','20260928124459_live_pk_team_scoring_contract.sql','20260928184145_live_pk_team_shared_registration.sql','20260929002512_live_pk_team_media_preparation.sql','20260928160000_broadcast_friends_beta.sql','20260929075814_broadcast_classic_public_release.sql']) {
    try{await c.query(fs.readFileSync('supabase/migrations/'+name,'utf8').replace(/\r\n/g,'\n'));}catch(e){e.message=name+': '+e.message;throw e;}
  }

  // Restore ACLs lost by definition-only dumps from the same archived authority audit.
  const audit=JSON.parse(fs.readFileSync('docs/competitions/evidence/gift-design-2026-10-12/source-audit.json','utf8')).functions;
  await c.query('set role postgres');
  for(const f of audit){
    const signature=f.schema+'.'+f.name+'('+f.arguments+')';
    await c.query('alter function '+signature+' owner to postgres');
    await c.query('revoke all on function '+signature+' from public,anon,authenticated,service_role');
    for(const role of ['anon','authenticated','service_role'])if(f.acl.includes(role+'=X/'))
      await c.query('grant execute on function '+signature+' to '+role);
  }

  // Downstream Chat storage shape only; no permission predicate or ingress stub.
  // Actual archived message producer and its trigger execute for every tested send.
  await c.query("create table public.threads(id uuid primary key,user_a uuid,user_b uuid,created_at timestamptz,open_until timestamptz);"+
    "create table public.messages(id bigint generated always as identity primary key,thread_id uuid,sender_id uuid,body text,created_at timestamptz,seen_at timestamptz);"+
    "alter table public.threads enable row level security;alter table public.messages enable row level security;"+
    "revoke all on public.threads,public.messages from public,anon,authenticated,service_role;");


  const agencyMigration=fs.readFileSync('supabase/migrations/20260915211007_phase_a_agency_gift_funding_sources.sql','utf8');
  await c.query(agencyMigration.slice(agencyMigration.indexOf('CREATE TABLE famo_private.agency_cycle_funding'),agencyMigration.indexOf('CREATE FUNCTION famo_private.capture_agency_cycle_funding')));
  // Existing fixture schema for funding dependencies absent from the Voice Room snapshot.
  const fundingFixture=fs.readFileSync('tests/team-scoring/schema-fixture.sql','utf8');
  for(const pattern of [/create table public.agency_earnings_snapshots[^;]+;/,/create unique index cycle_open[^;]+;/]){const sql=fundingFixture.match(pattern)?.[0];if(!sql)throw Error('funding fixture dependency missing');await c.query(sql);}
  const financial=fs.readFileSync('tests/team-scoring/financial-baseline.sql','utf8');
  for(const name of ['famo_private.capture_agency_cycle_funding','public.trg_record_agency_gift_event']){
    const [schema,fn]=name.split('.');
    if(!(await c.query('select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.proname=$2',[schema,fn])).rowCount){
      const start=financial.indexOf('CREATE OR REPLACE FUNCTION '+name+'('),a=financial.indexOf('$function$',start),b=financial.indexOf('$function$',a+10);
      if(start<0||a<0||b<0)throw Error('archived agency function missing');
      await c.query(financial.slice(start,b+10));
    }
  }
  const sourceAudit=JSON.parse(fs.readFileSync('docs/competitions/evidence/gift-design-2026-10-12/source-audit.json','utf8'));
  for(const trigger of sourceAudit.source_triggers){
    const exists=(await c.query("select 1 from pg_trigger where tgrelid=$1::regclass and tgname=$2",['public.'+trigger.table,trigger.name])).rowCount;
    if(!exists)await c.query(trigger.definition);
  }
}

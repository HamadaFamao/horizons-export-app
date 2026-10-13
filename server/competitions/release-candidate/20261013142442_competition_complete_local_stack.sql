do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then
 raise exception 'competition_release_local_only';end if;
end$$;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'f03a50b1b97e4657fdadd08b6711861a' then raise exception 'competition_release_complete_stack_predecessor_drift'; end if;
end $release_check$;

-- foundation
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'f03a50b1b97e4657fdadd08b6711861a' then raise exception 'competition_release_foundation_predecessor_drift'; end if;
end $release_check$;
set local role competition_test;
-- LOCAL candidate: Competition-owned storage and internal algorithms only.
-- No public RPC, cron job, Gift hook, Staff/VIP/Wallet change or client grant.
-- Transaction is owned by the complete package installer.

create schema famo_competitions;
revoke all on schema famo_competitions from public, anon, authenticated, service_role;

create function famo_competitions.valid_rewards(value jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare item jsonb; kind text;
begin
 if value is null or jsonb_typeof(value)<>'array' or jsonb_array_length(value)>32 then return false; end if;
 for item in select * from jsonb_array_elements(value) loop
  if jsonb_typeof(item)<>'object' then return false; end if;
  kind=item->>'kind';
  if kind='coins' then
   if item-array['kind','amount']<>'{}'::jsonb or jsonb_typeof(item->'amount') is distinct from 'number'
      or (item->>'amount')!~'^[1-9][0-9]{0,8}$' then return false; end if;
  elsif kind='vip' then
   if item-array['kind','tier','days']<>'{}'::jsonb
      or jsonb_typeof(item->'tier') is distinct from 'number' or (item->>'tier')!~'^[1-4]$'
      or jsonb_typeof(item->'days') is distinct from 'number' or (item->>'days')!~'^[1-9][0-9]{0,2}$'
      then return false; end if;
  elsif kind in ('vehicle','accessory','profile_frame','title_badge') then
   if item-array['kind','item_id','revision','duration_days']<>'{}'::jsonb
      or jsonb_typeof(item->'item_id') is distinct from 'string'
      or (item->>'item_id')!~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or jsonb_typeof(item->'revision') is distinct from 'number' or (item->>'revision')!~'^[1-9][0-9]{0,8}$'
      then return false; end if;
   if item ? 'duration_days' and (jsonb_typeof(item->'duration_days') is distinct from 'number'
      or (item->>'duration_days')!~'^[1-9][0-9]{0,3}$') then return false; end if;
  else return false;
  end if;
 end loop;
 return true;
end $$;

create table famo_competitions.series (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check(code ~ '^[a-z][a-z0-9_]{2,63}$'),
 competition_type text not null default 'weekly_gift' check(competition_type='weekly_gift'),
 title text not null check(length(btrim(title)) between 1 and 160),
 timezone text not null,
 week_day smallint not null check(week_day between 0 and 6),
 start_local time not null,
 created_at timestamptz not null default clock_timestamp()
);
create table famo_competitions.gift_pool (
 series_id uuid not null references famo_competitions.series(id),
 gift_id bigint not null references public.gift_catalog(id),
 enabled boolean not null default true,
 rotation_order integer not null default 0,
 primary key(series_id,gift_id)
);
create table famo_competitions.cycles (
 id uuid primary key default gen_random_uuid(),
 series_id uuid not null references famo_competitions.series(id),
 cycle_date date not null,
 title text not null check(length(btrim(title)) between 1 and 160),
 timezone text not null,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 featured_gift_id bigint not null references public.gift_catalog(id),
 gift_snapshot jsonb not null check(jsonb_typeof(gift_snapshot)='object'),
 banner jsonb not null default '{}' check(jsonb_typeof(banner)='object'),
 eligibility_text text not null default '',
 leaderboard_display_limit integer not null default 50 check(leaderboard_display_limit between 50 and 200),
 state text not null default 'draft' check(state in ('draft','scheduled','active','settlement_pending','settled','archived','cancelled')),
 revision integer not null default 1 check(revision>0),
 cancellation_reason text,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(series_id,cycle_date),
 check(isfinite(starts_at) and isfinite(ends_at) and starts_at<ends_at)
);
create index competition_cycles_discovery on famo_competitions.cycles(state,starts_at,ends_at);
create table famo_competitions.reward_tiers (
 id uuid primary key default gen_random_uuid(),
 competition_id uuid not null references famo_competitions.cycles(id),
 mode text not null check(mode in ('sender','receiver')),
 rank_from integer not null check(rank_from>0),
 rank_to integer not null check(rank_to>=rank_from and rank_to<=10000),
 rewards jsonb not null default '[]' check(famo_competitions.valid_rewards(rewards)),
 unique(competition_id,mode,rank_from)
);
-- Copies of FUTURE approved canonical settlement facts, never a timestamp authority.
-- No ingest function/hook is installed. Tests use explicitly synthetic owner fixtures.
create table famo_competitions.gift_entries (
 competition_id uuid not null references famo_competitions.cycles(id),
 settlement_id text not null check(length(settlement_id) between 1 and 160),
 gift_id bigint not null,
 sender_id uuid not null,
 recipient_id uuid not null,
 quantity integer not null check(quantity>0),
 settled_at timestamptz not null check(isfinite(settled_at)),
 primary key(competition_id,settlement_id),
 check(sender_id<>recipient_id)
);
create index competition_entries_sender on famo_competitions.gift_entries(competition_id,sender_id,settled_at) include(quantity);
create index competition_entries_recipient on famo_competitions.gift_entries(competition_id,recipient_id,settled_at) include(quantity);
create table famo_competitions.results (
 competition_id uuid not null references famo_competitions.cycles(id),
 mode text not null check(mode in ('sender','receiver')),
 user_id uuid not null,
 rank bigint not null check(rank>0),
 score bigint not null check(score>0),
 last_settled_at timestamptz not null,
 rule_id uuid references famo_competitions.reward_tiers(id),
 reward_snapshot jsonb not null check(famo_competitions.valid_rewards(reward_snapshot)),
 frozen_at timestamptz not null default clock_timestamp(),
 primary key(competition_id,mode,user_id),
 unique(competition_id,mode,rank)
);
create table famo_competitions.settlement_runs (
 id uuid primary key default gen_random_uuid(),
 competition_id uuid not null references famo_competitions.cycles(id),
 started_at timestamptz not null default clock_timestamp(),
 state text not null default 'pending' check(state in ('pending','failed','complete')),
 safe_error_code text
);
create table famo_competitions.grants (
 id uuid primary key default gen_random_uuid(),
 competition_id uuid not null,
 mode text not null,
 user_id uuid not null,
 rule_id uuid not null references famo_competitions.reward_tiers(id),
 reward_ordinal integer not null check(reward_ordinal>0),
 reward jsonb not null check(famo_competitions.valid_rewards(jsonb_build_array(reward))),
 state text not null default 'pending' check(state in ('pending','failed','granted')),
 created_at timestamptz not null default clock_timestamp(),
 granted_at timestamptz,
 receipt jsonb,
 foreign key(competition_id,mode,user_id) references famo_competitions.results(competition_id,mode,user_id),
 unique(competition_id,mode,user_id,rule_id,reward_ordinal),
 check((state='granted')=(granted_at is not null and receipt is not null))
);
create table famo_competitions.grant_attempts (
 id bigint generated always as identity primary key,
 grant_id uuid not null references famo_competitions.grants(id),
 run_id uuid not null references famo_competitions.settlement_runs(id),
 outcome text not null check(outcome in ('failed','already_granted','granted')),
 safe_error_code text,
 attempted_at timestamptz not null default clock_timestamp()
);
create table famo_competitions.audit (
 id bigint generated always as identity primary key,
 competition_id uuid not null references famo_competitions.cycles(id),
 old_state text,
 new_state text not null,
 revision integer not null,
 database_actor name not null default current_user,
 occurred_at timestamptz not null default clock_timestamp()
);

create function famo_competitions.deny_history_change()
returns trigger language plpgsql set search_path='' as $$
begin raise exception 'competition_history_immutable'; end $$;

create function famo_competitions.guard_series()
returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
  raise exception 'competition_timezone_invalid'; end if;
 if tg_op='UPDATE' and (new.id<>old.id or new.code<>old.code or new.competition_type<>old.competition_type) then
  raise exception 'competition_series_identity_immutable'; end if;
 return new;
end $$;
create trigger competition_series_guard before insert or update on famo_competitions.series
for each row execute function famo_competitions.guard_series();

create function famo_competitions.guard_cycle()
returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
  raise exception 'competition_timezone_invalid'; end if;
 if tg_op='INSERT' then
  if new.state<>'draft' then raise exception 'competition_must_start_draft'; end if;
  if new.cancellation_reason is not null then raise exception 'competition_cancellation_history_immutable'; end if;
 end if;
 -- Serialize interval validation; lifecycle-only changes need no parent series lock.
 if tg_op='INSERT' or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
    or new.series_id is distinct from old.series_id then
  perform 1 from famo_competitions.series where id=new.series_id for update;
 end if;
 if exists(select 1 from famo_competitions.cycles c where c.series_id=new.series_id and c.id<>new.id
     and c.cancellation_reason is null and new.cancellation_reason is null
     and tstzrange(c.starts_at,c.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
  raise exception 'competition_cycle_overlap'; end if;
 if tg_op='UPDATE' then
  if new.id<>old.id or new.series_id<>old.series_id or new.cycle_date<>old.cycle_date or new.created_at<>old.created_at then
   raise exception 'competition_identity_immutable'; end if;
  if old.state<>'draft' and (to_jsonb(new)-array['state','revision','updated_at','cancellation_reason'])
       is distinct from (to_jsonb(old)-array['state','revision','updated_at','cancellation_reason']) then
   raise exception 'competition_config_frozen'; end if;
  if new.state<>old.state then
   if not ((old.state='draft' and new.state in ('scheduled','cancelled'))
      or (old.state='scheduled' and new.state in ('active','settlement_pending','cancelled'))
      or (old.state='active' and new.state in ('settlement_pending','cancelled'))
      or (old.state='settlement_pending' and new.state in ('settled','cancelled'))
      or (old.state in ('settled','cancelled') and new.state='archived')) then
    raise exception 'competition_transition_invalid'; end if;
   if new.state='scheduled' then
    -- Publication must be wired through approved Gift/Staff/reward authority first.
    raise exception 'competition_authority_not_integrated'; end if;
   if new.state='active' and not(clock_timestamp()>=new.starts_at and clock_timestamp()<new.ends_at) then
    raise exception 'competition_activation_time_invalid'; end if;
   if new.state='settlement_pending' and clock_timestamp()<new.ends_at then
    raise exception 'competition_not_ended'; end if;
   if new.state='settled' then raise exception 'competition_grant_adapter_not_implemented'; end if;
   if new.state='cancelled' then
    if old.state not in ('draft','scheduled') or (old.state='scheduled' and clock_timestamp()>=old.starts_at) then
     raise exception 'competition_cancellation_policy_required'; end if;
    if nullif(btrim(new.cancellation_reason),'') is null then raise exception 'competition_cancellation_reason_required'; end if;
   end if;
  elsif new.cancellation_reason is distinct from old.cancellation_reason then
   raise exception 'competition_cancellation_history_immutable';
  end if;
  if old.state in ('settled','archived','cancelled') and new.state=old.state then
   raise exception 'competition_history_immutable'; end if;
  new.revision=old.revision+1;
  new.updated_at=clock_timestamp();
 end if;
 return new;
end $$;
create trigger competition_cycle_guard before insert or update on famo_competitions.cycles
for each row execute function famo_competitions.guard_cycle();
create trigger competition_cycle_no_delete before delete on famo_competitions.cycles
for each row execute function famo_competitions.deny_history_change();

create function famo_competitions.audit_cycle()
returns trigger language plpgsql set search_path='' as $$
begin
 insert into famo_competitions.audit(competition_id,old_state,new_state,revision)
 values(new.id,case when tg_op='UPDATE' then old.state else null end,new.state,new.revision);
 return new;
end $$;
create trigger competition_cycle_audit after insert or update on famo_competitions.cycles
for each row execute function famo_competitions.audit_cycle();

create function famo_competitions.guard_tier()
returns trigger language plpgsql set search_path='' as $$
declare cid uuid; current_state text;
begin
 cid=case when tg_op='DELETE' then old.competition_id else new.competition_id end;
 if tg_op='UPDATE' and (new.id<>old.id or new.competition_id<>old.competition_id) then
  raise exception 'competition_rule_identity_immutable'; end if;
 select state into current_state from famo_competitions.cycles where id=cid for update;
 if current_state is distinct from 'draft' then raise exception 'competition_config_frozen'; end if;
 if tg_op<>'DELETE' and exists(select 1 from famo_competitions.reward_tiers t
    where t.competition_id=cid and t.mode=new.mode and t.id<>new.id
    and int8range(t.rank_from,t.rank_to::bigint+1,'[)') && int8range(new.rank_from,new.rank_to::bigint+1,'[)')) then
  raise exception 'competition_reward_tiers_overlap'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger competition_tier_guard before insert or update or delete on famo_competitions.reward_tiers
for each row execute function famo_competitions.guard_tier();

create function famo_competitions.guard_entry()
returns trigger language plpgsql set search_path='' as $$
declare c famo_competitions.cycles;
begin
 select * into strict c from famo_competitions.cycles where id=new.competition_id for update;
 if c.state not in ('scheduled','active','settlement_pending') then raise exception 'competition_scoring_closed'; end if;
 if new.gift_id<>c.featured_gift_id or not(new.settled_at>=c.starts_at and new.settled_at<c.ends_at) then
  raise exception 'competition_attribution_outside_contract'; end if;
 if exists(select 1 from famo_competitions.results where competition_id=c.id) then
  raise exception 'competition_results_frozen'; end if;
 return new;
end $$;
create trigger competition_entry_guard before insert on famo_competitions.gift_entries
for each row execute function famo_competitions.guard_entry();
create trigger competition_entry_immutable before update or delete on famo_competitions.gift_entries
for each row execute function famo_competitions.deny_history_change();
create trigger competition_result_immutable before update or delete on famo_competitions.results
for each row execute function famo_competitions.deny_history_change();
create trigger competition_audit_immutable before update or delete on famo_competitions.audit
for each row execute function famo_competitions.deny_history_change();
create trigger competition_attempt_immutable before update or delete on famo_competitions.grant_attempts
for each row execute function famo_competitions.deny_history_change();

create function famo_competitions.guard_grant()
returns trigger language plpgsql set search_path='' as $$
declare r famo_competitions.results;
begin
 if tg_op='DELETE' then raise exception 'competition_history_immutable'; end if;
 if tg_op='UPDATE' then
  if (to_jsonb(new)-array['state','granted_at','receipt']) is distinct from
     (to_jsonb(old)-array['state','granted_at','receipt']) then raise exception 'competition_grant_identity_immutable'; end if;
  -- No success marker can exist without a real atomic reward adapter.
  raise exception 'competition_grant_adapter_not_implemented';
 end if;
 if new.state<>'pending' or new.granted_at is not null or new.receipt is not null then
  raise exception 'competition_grant_adapter_not_implemented'; end if;
 select * into strict r from famo_competitions.results where competition_id=new.competition_id
   and mode=new.mode and user_id=new.user_id;
 if r.rule_id is distinct from new.rule_id or r.reward_snapshot->(new.reward_ordinal-1) is distinct from new.reward then
  raise exception 'competition_grant_context_conflict'; end if;
 return new;
end $$;
create trigger competition_grant_guard before insert or update or delete on famo_competitions.grants
for each row execute function famo_competitions.guard_grant();


-- Attempt history cannot claim success before a real adapter exists, or refer to a different cycle.
create function famo_competitions.guard_attempt()
returns trigger language plpgsql set search_path='' as $$
declare grant_cycle uuid; run_cycle uuid;
begin
 select competition_id into strict grant_cycle from famo_competitions.grants where id=new.grant_id;
 select competition_id into strict run_cycle from famo_competitions.settlement_runs where id=new.run_id;
 if grant_cycle<>run_cycle then raise exception 'competition_attempt_context_conflict'; end if;
 if new.outcome<>'failed' then raise exception 'competition_grant_adapter_not_implemented'; end if;
 return new;
end $$;
create trigger competition_attempt_guard before insert on famo_competitions.grant_attempts
for each row execute function famo_competitions.guard_attempt();

create function famo_competitions.guard_run()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.state='complete' then raise exception 'competition_grant_adapter_not_implemented'; end if;
 if tg_op='UPDATE' and (new.id<>old.id or new.competition_id<>old.competition_id or new.started_at<>old.started_at) then
  raise exception 'competition_run_identity_immutable'; end if;
 return new;
end $$;
create trigger competition_run_guard before insert or update on famo_competitions.settlement_runs
for each row execute function famo_competitions.guard_run();
create trigger competition_run_no_delete before delete on famo_competitions.settlement_runs
for each row execute function famo_competitions.deny_history_change();

create function famo_competitions.create_cycle(p_series uuid,p_cycle_date date,p_override bigint default null)
returns uuid language plpgsql set search_path='' as $$
declare s famo_competitions.series; existing famo_competitions.cycles; chosen public.gift_catalog;
 previous_gift bigint; previous_order integer; first_at timestamptz; last_at timestamptz; cid uuid;
begin
 select * into strict s from famo_competitions.series where id=p_series for update;
 if p_cycle_date is null or extract(dow from p_cycle_date)::integer<>s.week_day then
  raise exception 'competition_week_anchor_invalid'; end if;
 select * into existing from famo_competitions.cycles where series_id=p_series and cycle_date=p_cycle_date;
 if found then
  if p_override is not null and p_override<>existing.featured_gift_id then raise exception 'competition_cycle_request_conflict'; end if;
  return existing.id;
 end if;
 first_at=(p_cycle_date+s.start_local) at time zone s.timezone;
 last_at=(p_cycle_date+7+s.start_local) at time zone s.timezone;
 select featured_gift_id into previous_gift from famo_competitions.cycles
 where series_id=p_series and starts_at<first_at and state<>'cancelled' order by starts_at desc limit 1;
 select rotation_order into previous_order from famo_competitions.gift_pool where series_id=p_series and gift_id=previous_gift;
 select g.* into chosen from famo_competitions.gift_pool p join public.gift_catalog g on g.id=p.gift_id
 where p.series_id=p_series and p.enabled and g.is_active and (p_override is null or g.id=p_override)
 order by case when p.gift_id=previous_gift then 2
   when previous_order is null or (p.rotation_order,p.gift_id)>(previous_order,previous_gift) then 0 else 1 end,
   p.rotation_order,p.gift_id limit 1;
 if not found then raise exception 'competition_eligible_gift_required'; end if;
 insert into famo_competitions.cycles(series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot)
 values(s.id,p_cycle_date,s.title,s.timezone,first_at,last_at,chosen.id,
   jsonb_build_object('id',chosen.id,'name_en',chosen.name_en,'name_ar',chosen.name_ar,'icon_url',chosen.icon_url))
 returning id into cid;
 -- Empty draft packages are intentional until Admin supplies real reward configuration.
 insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to)
 values(cid,'sender',1,1),(cid,'sender',2,2),(cid,'sender',3,3),(cid,'sender',4,10);
 return cid;
end $$;

create function famo_competitions.advance_due()
returns integer language plpgsql set search_path='' as $$
declare c record; changes integer=0; observed timestamptz=clock_timestamp();
begin
 for c in select id,state,starts_at,ends_at from famo_competitions.cycles
   where state in ('scheduled','active') and starts_at<=observed order by id for update skip locked loop
  if c.ends_at<=observed then update famo_competitions.cycles set state='settlement_pending' where id=c.id;
  elsif c.state='scheduled' then update famo_competitions.cycles set state='active' where id=c.id;
  else continue;
  end if;
  changes=changes+1;
 end loop;
 return changes;
end $$;

create function famo_competitions.publication_blockers(p_competition uuid)
returns text[] language plpgsql stable set search_path='' as $$
declare c famo_competitions.cycles; blockers text[]=array['gift_settlement_authority_not_integrated',
 'competition_staff_authority_not_integrated','competition_reward_adapters_not_implemented'];
begin
 select * into strict c from famo_competitions.cycles where id=p_competition;
 if c.state<>'draft' then blockers=array_append(blockers,'competition_not_draft'); end if;
 if c.starts_at<=statement_timestamp() then blockers=array_append(blockers,'competition_start_not_future'); end if;
 if not exists(select 1 from public.gift_catalog where id=c.featured_gift_id and is_active) then
  blockers=array_append(blockers,'competition_gift_inactive'); end if;
 if exists(select 1 from famo_competitions.reward_tiers where competition_id=c.id and jsonb_array_length(rewards)=0)
    or not exists(select 1 from famo_competitions.reward_tiers where competition_id=c.id and mode='sender')
    or not exists(select 1 from famo_competitions.reward_tiers where competition_id=c.id and mode='receiver') then
  blockers=array_append(blockers,'competition_rewards_incomplete'); end if;
 return blockers;
end $$;

-- Internal query only. No profile projection, public RPC or arbitrary-user API.
create function famo_competitions.ranking(p_competition uuid,p_mode text)
returns table(user_id uuid,score bigint,rank bigint,last_settled_at timestamptz,rule_id uuid)
language plpgsql stable set search_path='' as $$
begin
 if p_mode is null or p_mode not in ('sender','receiver') then raise exception 'competition_mode_invalid'; end if;
 return query
 with totals as (
  select case when p_mode='sender' then e.sender_id else e.recipient_id end as participant,
    sum(e.quantity)::bigint as units,max(e.settled_at) as reached
  from famo_competitions.gift_entries e join famo_competitions.cycles c on c.id=e.competition_id
  where e.competition_id=p_competition and e.gift_id=c.featured_gift_id
    and e.settled_at>=c.starts_at and e.settled_at<c.ends_at
  group by 1
 ), ranked as (
  select participant,units,reached,row_number() over(order by units desc,reached,participant) as position from totals
 )
 select r.participant,r.units,r.position,r.reached,t.id from ranked r
 left join famo_competitions.reward_tiers t on t.competition_id=p_competition and t.mode=p_mode
   and r.position between t.rank_from and t.rank_to order by r.position;
end $$;

create function famo_competitions.leaderboard(p_competition uuid,p_mode text,p_viewer uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare c famo_competitions.cycles; result jsonb;
begin
 select * into strict c from famo_competitions.cycles where id=p_competition;
 if p_mode is null or p_mode not in ('sender','receiver') then raise exception 'competition_mode_invalid'; end if;
 with ranked as materialized (
  select r.user_id,r.score,r.rank,r.last_settled_at,r.rule_id
  from famo_competitions.ranking(c.id,p_mode) r where c.state not in ('settled','archived')
  union all
  select r.user_id,r.score,r.rank,r.last_settled_at,r.rule_id from famo_competitions.results r
  where r.competition_id=c.id and r.mode=p_mode and c.state in ('settled','archived')
 )
 select jsonb_build_object('server_time',statement_timestamp(),'state',c.state,'mode',p_mode,
  'leaderboard_display_limit',c.leaderboard_display_limit,
  'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.rank) from ranked r where r.rank<=c.leaderboard_display_limit),'[]'::jsonb),
  'my_entry',(select to_jsonb(r) from ranked r where r.user_id=p_viewer),
  'winning_positions',coalesce((select sum(rank_to-rank_from+1) from famo_competitions.reward_tiers where competition_id=c.id and mode=p_mode),0),
  'last_winning_rank',coalesce((select max(rank_to) from famo_competitions.reward_tiers where competition_id=c.id and mode=p_mode),0),
  'winner_tiers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'rank_from',rank_from,'rank_to',rank_to,'rewards',rewards) order by rank_from)
     from famo_competitions.reward_tiers where competition_id=c.id and mode=p_mode),'[]'::jsonb))
 into result;
 return result;
end $$;

create function famo_competitions.reserve_grant(p_competition uuid,p_mode text,p_user uuid,p_rule uuid,p_ordinal integer,p_reward jsonb)
returns uuid language plpgsql set search_path='' as $$
declare existing famo_competitions.grants; gid uuid;
begin
 insert into famo_competitions.grants(competition_id,mode,user_id,rule_id,reward_ordinal,reward)
 values(p_competition,p_mode,p_user,p_rule,p_ordinal,p_reward)
 on conflict(competition_id,mode,user_id,rule_id,reward_ordinal) do nothing returning id into gid;
 if gid is not null then return gid; end if;
 select * into strict existing from famo_competitions.grants where competition_id=p_competition
   and mode=p_mode and user_id=p_user and rule_id=p_rule and reward_ordinal=p_ordinal for update;
 if existing.reward is distinct from p_reward then raise exception 'competition_grant_context_conflict'; end if;
 return existing.id;
end $$;

do $$
declare t record; f record;
begin
 for t in select tablename from pg_catalog.pg_tables where schemaname='famo_competitions' loop
  execute format('alter table famo_competitions.%I enable row level security',t.tablename);
 end loop;
 -- This namespace is new and Competition-owned; no existing shared ACL changes.
 for f in select p.oid::regprocedure as signature from pg_catalog.pg_proc p
 join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
 end loop;
end $$;
revoke all on all tables in schema famo_competitions from public,anon,authenticated,service_role;
revoke all on all sequences in schema famo_competitions from public,anon,authenticated,service_role;
comment on schema famo_competitions is 'LOCAL foundation. No public authority, canonical Gift ingress or reward adapter installed. Publication blocked pending reviewed dependencies.';
-- End foundation; outer transaction remains open.


set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '1495aec40b73a79b6723b6048908cafb' then raise exception 'competition_release_foundation_postcondition_drift'; end if;
end $release_check$;

-- staff
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '1495aec40b73a79b6723b6048908cafb' then raise exception 'competition_release_staff_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL CANDIDATE ONLY. No migration, public endpoint, role grants or app connection.
-- Install only through the owned loopback harness after predecessor checks.
do $$begin
 if session_user <> 'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end $$;
alter table public.staff_user_permissions
 add column can_view_competitions boolean,
 add column can_manage_competitions boolean,
 add column can_publish_competitions boolean,
 add column can_review_competition_results boolean;
alter table public.admin_role_permissions
 add column can_view_competitions boolean not null default false,
 add column can_manage_competitions boolean not null default false,
 add column can_publish_competitions boolean not null default false,
 add column can_review_competition_results boolean not null default false;

create function famo_private.competition_actor_is_eligible() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from public.profiles p join auth.users a on a.id=p.id
  where p.id=auth.uid() and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=now())
  and not exists(select 1 from public.user_bans b where b.user_id=p.id
   and b.is_active and (b.banned_until is null or b.banned_until>now()))
  and (nullif(nullif(p.staff_role,''),'none') is not null or public.is_admin(p.id))
 )
$$;

create function famo_private.competition_permissions() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'can_view_competitions',coalesce((select coalesce(s.can_view_competitions,r.can_view_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_manage_competitions',coalesce((select coalesce(s.can_manage_competitions,r.can_manage_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_publish_competitions',coalesce((select coalesce(s.can_publish_competitions,r.can_publish_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_review_competition_results',coalesce((select coalesce(s.can_review_competition_results,r.can_review_competition_results,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false))
$$;
create function famo_private.require_competition_permission(p_permission text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if p_permission is null or p_permission not in ('can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results')
 or auth.uid() is null or not coalesce((famo_private.competition_permissions()->>p_permission)::boolean,false)
 then raise exception 'competition_not_authorized' using errcode='42501';end if;
 return true;
end $$;

-- A distinct name avoids making the existing overloaded setter resolution worse.
-- Authorization uses the existing Staff management authority, never a client actor/role.
create function famo_private.set_competition_staff_overrides(p_user_id uuid,p_overrides jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not famo_private.competition_actor_is_eligible() or not coalesce(public.is_admin(auth.uid()),false)
 then raise exception 'competition_staff_update_not_authorized' using errcode='42501';end if;
 if p_user_id is null or p_overrides is null or jsonb_typeof(p_overrides)<>'object'
 then raise exception 'competition_staff_overrides_invalid' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_overrides) x where x.key not in ('can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results')
 or jsonb_typeof(x.value) not in('boolean','null'))
 then raise exception 'competition_staff_overrides_invalid' using errcode='22023';end if;
 -- Serialize changes to this target without editing its profile or role.
 perform 1 from public.profiles p join auth.users a on a.id=p.id where p.id=p_user_id for update of p;
 if not found then raise exception 'competition_staff_target_missing' using errcode='22023';end if;
 insert into public.staff_user_permissions(user_id,can_view_competitions,can_manage_competitions,can_publish_competitions,can_review_competition_results,updated_at,updated_by)
 values(p_user_id,(p_overrides->>'can_view_competitions')::boolean,(p_overrides->>'can_manage_competitions')::boolean,(p_overrides->>'can_publish_competitions')::boolean,(p_overrides->>'can_review_competition_results')::boolean,clock_timestamp(),auth.uid())
 on conflict(user_id) do update set
 can_view_competitions=case when p_overrides?'can_view_competitions' then excluded.can_view_competitions else staff_user_permissions.can_view_competitions end,
 can_manage_competitions=case when p_overrides?'can_manage_competitions' then excluded.can_manage_competitions else staff_user_permissions.can_manage_competitions end,
 can_publish_competitions=case when p_overrides?'can_publish_competitions' then excluded.can_publish_competitions else staff_user_permissions.can_publish_competitions end,
 can_review_competition_results=case when p_overrides?'can_review_competition_results' then excluded.can_review_competition_results else staff_user_permissions.can_review_competition_results end,
 updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 select jsonb_build_object('can_view_competitions',s.can_view_competitions,'can_manage_competitions',s.can_manage_competitions,'can_publish_competitions',s.can_publish_competitions,'can_review_competition_results',s.can_review_competition_results)
 into result from public.staff_user_permissions s where s.user_id=p_user_id;
 return jsonb_build_object('success',true,'user_id',p_user_id,'overrides',result);
end $$;
revoke all on function famo_private.competition_actor_is_eligible(),
 famo_private.competition_permissions(),famo_private.require_competition_permission(text),
 famo_private.set_competition_staff_overrides(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.competition_permissions(),
 famo_private.require_competition_permission(text),
 famo_private.set_competition_staff_overrides(uuid,jsonb) to authenticated;


set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'c6f8edc76200db2cfc2dc5d7e8e2078b' then raise exception 'competition_release_staff_postcondition_drift'; end if;
end $release_check$;

-- a11_advisor
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'c6f8edc76200db2cfc2dc5d7e8e2078b' then raise exception 'competition_release_a11_advisor_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL CANDIDATE ONLY. Apply using install-a11-advisor.mjs with predecessor guards.
-- Preserves Staff predicate, profile allocation sequence, function bodies, and reward semantics.
ALTER FUNCTION public.auto_generate_agent_code_on_update() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.block_referred_by_changes() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.give_referral_rewards() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.profiles_tsv_update() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.set_referral_code() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.is_staff_member() SET search_path = pg_catalog, public, pg_temp;
ALTER TABLE public.counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.counters FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.next_profile_id() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE VIEW public.v_staff_users WITH (security_barrier=true) AS
 SELECT p.id,
    p.name,
    p.avatar_url,
    p.staff_role,
    p.profile_id,
    COALESCE(sup.can_manage_agencies, rp.can_manage_agencies, false) AS can_manage_agencies,
    COALESCE(sup.can_manage_withdrawals, rp.can_manage_withdrawals, false) AS can_manage_withdrawals,
    COALESCE(sup.can_manage_rooms, rp.can_manage_rooms, false) AS can_manage_rooms,
    COALESCE(sup.can_manage_users, rp.can_manage_users, false) AS can_manage_users,
    COALESCE(sup.can_manage_banners, rp.can_manage_banners, false) AS can_manage_banners,
    COALESCE(sup.can_send_notifications, rp.can_send_notifications, false) AS can_send_notifications,
    COALESCE(sup.can_manage_finance, rp.can_manage_finance, false) AS can_manage_finance,
    COALESCE(sup.can_manage_gifts, rp.can_manage_gifts, false) AS can_manage_gifts,
    COALESCE(sup.can_manage_rewards, rp.can_manage_rewards, false) AS can_manage_rewards,
    COALESCE(sup.can_manage_plans, rp.can_manage_plans, false) AS can_manage_plans,
    COALESCE(sup.can_manage_coins, rp.can_manage_coins, false) AS can_manage_coins,
    COALESCE(sup.can_manage_reports, rp.can_manage_reports, false) AS can_manage_reports,
    COALESCE(sup.can_manage_settings, rp.can_manage_settings, false) AS can_manage_settings,
    COALESCE(sup.can_manage_seed, rp.can_manage_seed, false) AS can_manage_seed,
    COALESCE(sup.can_manage_tools, rp.can_manage_tools, false) AS can_manage_tools,
    COALESCE(sup.can_manage_staff, rp.can_manage_staff, false) AS can_manage_staff,
    sup.user_id IS NOT NULL AS has_individual_permissions
   FROM profiles p
     LEFT JOIN admin_role_permissions rp ON rp.role = p.staff_role
     LEFT JOIN staff_user_permissions sup ON sup.user_id = p.id
  WHERE p.staff_role IS NOT NULL AND auth.uid() IS NOT NULL AND (p.id = auth.uid() OR public.is_staff_member());
REVOKE ALL ON public.v_staff_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_staff_users TO authenticated;

CREATE OR REPLACE FUNCTION public.auto_generate_agent_code_on_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  -- Condition: is_agent = true AND referral_code is null/empty
  IF NEW.is_agent = true AND (NEW.referral_code IS NULL OR NEW.referral_code = '') THEN
     -- Format: 'S' + profile_id (e.g. S100123)
     NEW.referral_code := 'S' || NEW.profile_id;
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.block_referred_by_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.referred_by IS DISTINCT FROM OLD.referred_by THEN
    RAISE EXCEPTION 'legacy_referral_disabled';
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.give_referral_rewards()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  inviter_profile_id BIGINT;
BEGIN
  IF NEW.referred_by IS NOT NULL THEN
    -- هات صاحب الكود
    SELECT profile_id INTO inviter_profile_id FROM profiles WHERE referral_code = NEW.referred_by;

    IF inviter_profile_id IS NOT NULL THEN
      -- مكافأة لصاحب الكود
      INSERT INTO reward_history (profile_id, reward_type, coins, description)
      VALUES (inviter_profile_id, 'referral_inviter', 50, 'Referral Reward: inviter');

      UPDATE wallets SET coins = coins + 50 WHERE profile_id = inviter_profile_id;

      -- مكافأة للمستخدم الجديد
      INSERT INTO reward_history (profile_id, reward_type, coins, description)
      VALUES (NEW.profile_id, 'referral_new_user', 20, 'Referral Reward: new user');

      UPDATE wallets SET coins = coins + 20 WHERE profile_id = NEW.profile_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.is_staff_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = auth.uid()
    AND (
      profiles.staff_role IN ('moderator', 'manager', 'admin')
      OR profiles.isadmin = true
    )
  );
$function$
;
CREATE OR REPLACE FUNCTION public.profiles_tsv_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  new.search_tsv := to_tsvector('simple',
    coalesce(new.name,'') || ' ' ||
    coalesce(new.bio,'')  || ' ' ||
    coalesce(array_to_string(new.interests, ' '),'')
  );
  return new;
end; $function$
;
CREATE OR REPLACE FUNCTION public.set_referral_code()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.referral_code IS NULL THEN
    NEW.referral_code := 'S' || NEW.profile_id;
  END IF;
  RETURN NEW;
END;
$function$
;
set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a2dec3a07d4092bcf505f012c15fa5ec' then raise exception 'competition_release_a11_advisor_postcondition_drift'; end if;
end $release_check$;

-- view_disclosure
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a2dec3a07d4092bcf505f012c15fa5ec' then raise exception 'competition_release_view_disclosure_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL CANDIDATE ONLY. Apply only through the guarded installer to a disposable database.
-- Existing admission, Staff, Family and A11 public identity contracts; no Gift settlement mutation.

CREATE OR REPLACE VIEW public.v_gift_catalog WITH (security_barrier=true, security_invoker=true) AS
SELECT id,
    code,
    name_en,
    name_ar,
    icon_url,
    cost,
    gems_awarded AS reward_gems,
    reward_level,
    is_active,
    sort_order,
    created_at
   FROM gift_catalog
  WHERE is_active = true
  ORDER BY sort_order, id;
REVOKE ALL ON public.v_gift_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_gift_catalog TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_gift_catalog WITH (security_barrier=true, security_invoker=true) AS
SELECT id,
    code,
    name_en,
    name_ar,
    icon_url,
    cost,
    gems_awarded AS reward_gems,
    reward_level,
    sort_order,
    is_active,
    created_at,
    is_profile_gift_enabled,
    is_room_gift_enabled,
    category,
    bag_only,
    is_vip_only,
    is_lucky,
    animation_type,
    effect_level,
    animation_asset_url,
    animation_duration_ms
   FROM gift_catalog
  WHERE is_active = true;
REVOKE ALL ON public.v_active_gift_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_gift_catalog TO anon, authenticated;

CREATE OR REPLACE VIEW public.vw_discover WITH (security_barrier=true, security_invoker=true) AS
SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    created_at
   FROM profiles p
  WHERE famo_private.quality_can_browse() AND (NOT famo_private.quality_enabled() OR famo_private.quality_complete(id));
REVOKE ALL ON public.vw_discover FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vw_discover TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_vip WITH (security_barrier=true, security_invoker=true) AS
SELECT id AS user_id,
    vip_number,
    vip_until,
    vip_until > now() AS is_active_vip
   FROM public.v_user_profile_public
  WHERE is_vip = true;
REVOKE ALL ON public.v_active_vip FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_vip TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_recharge_agents_dropdown WITH (security_barrier=true, security_invoker=true) AS
SELECT ra.id,
    ra.profile_id,
    COALESCE(p.name, ra.name) AS name,
    ra.country_code,
    ra.contact_info
   FROM recharge_agents ra
     LEFT JOIN profiles p ON p.profile_id = ra.profile_id
  WHERE ra.is_active = true
  ORDER BY (COALESCE(p.name, ra.name));
REVOKE ALL ON public.v_active_recharge_agents_dropdown FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_recharge_agents_dropdown TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_participants WITH (security_barrier=true, security_invoker=true) AS
SELECT p.room_id,
    p.user_id,
    p.joined_at,
    p.last_seen_at,
    p.left_at,
    COALESCE(pr.name, 'User'::text) AS display_name,
    pr.avatar_url
   FROM live_room_participants p
     LEFT JOIN public.v_user_profile_public pr ON pr.id = p.user_id;
REVOKE ALL ON public.v_live_room_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_participants TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_mic_requests WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id,
    r.room_id,
    r.user_id,
    r.status,
    r.created_at,
    r.decided_at,
    r.decided_by,
    r.note,
    COALESCE(NULLIF(pr.name, ''::text), 'User'::text) AS requester_name,
    pr.avatar_url AS requester_avatar
   FROM live_room_mic_requests r
     LEFT JOIN public.v_user_profile_public pr ON pr.id = r.user_id;
REVOKE ALL ON public.v_live_room_mic_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_mic_requests TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_mic_seat_earnings WITH (security_barrier=true, security_invoker=true) AS
SELECT s.room_id,
    s.seat_no,
    s.user_id,
    s.occupied_at,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_received_since_seat,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_received_since_seat,
    count(e.id) AS gifts_count_since_seat
   FROM live_room_mic_seats s
     LEFT JOIN live_room_gift_events e ON e.room_id = s.room_id AND e.receiver_id = s.user_id AND s.user_id IS NOT NULL AND s.occupied_at IS NOT NULL AND e.created_at >= s.occupied_at
  WHERE public.room_admission_access(s.room_id)
  GROUP BY s.room_id, s.seat_no, s.user_id, s.occupied_at;
REVOKE ALL ON public.v_live_room_mic_seat_earnings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_mic_seat_earnings TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_gift_events_full WITH (security_barrier=true, security_invoker=true) AS
SELECT e.id,
    e.room_id,
    e.sender_id,
    e.receiver_id,
    e.gift_id,
    e.sent_gift_id,
    e.coins_spent,
    e.gems_awarded,
    e.created_at,
    g.code AS gift_code,
    g.name_en AS gift_name_en,
    g.name_ar AS gift_name_ar,
    g.icon_url,
    g.animation_type,
    g.animation_asset_url,
    g.animation_asset_type,
    g.animation_duration_ms,
    g.effect_level,
    g.display_size,
    g.show_in_room_chat,
    g.show_in_room_overlay,
    g.show_in_global_ticker,
    g.overlay_image_url,
    g.ticker_image_url,
    g.sound_key,
    sp.name AS sender_name,
    sp.avatar_url AS sender_avatar,
    rp.name AS receiver_name,
    rp.avatar_url AS receiver_avatar
   FROM live_room_gift_events e
     LEFT JOIN gift_catalog g ON g.id = e.gift_id
     LEFT JOIN public.v_user_profile_public sp ON sp.id = e.sender_id
     LEFT JOIN public.v_user_profile_public rp ON rp.id = e.receiver_id;
REVOKE ALL ON public.v_live_room_gift_events_full FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_gift_events_full TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id AS user_id,
    sum(COALESCE(gems_awarded, 0)) AS gems_received_24h,
    sum(COALESCE(coins_spent, 0)) AS coins_caused_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id AS user_id,
    sum(COALESCE(coins_spent, 0)) AS coins_sent_24h,
    sum(COALESCE(gems_awarded, 0)) AS gems_generated_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id,
    COALESCE(sum(coins_spent), 0::bigint) AS total_coins,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_alltime TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id,
    COALESCE(sum(gems_awarded), 0::bigint) AS total_gems,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_alltime TO authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_1h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_1h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_1h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '01:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_1h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_1h TO authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_24h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_24h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '24:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_rooms_by_gift_activity_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.max_mics,
    r.is_locked,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_24h,
    count(e.id) AS gifts_24h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '24:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_rooms_by_gift_activity_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_rooms_by_gift_activity_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_user_agency WITH (security_barrier=true, security_invoker=false) AS
SELECT am.user_id,
    am.agency_id,
    a.name AS agency_name
   FROM agency_memberships am
     JOIN agencies a ON a.id = am.agency_id
  WHERE am.left_at IS NULL AND a.is_active AND a.banned_at IS NULL AND famo_private.quality_can_read_profile(am.user_id);
REVOKE ALL ON public.v_user_agency FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_user_agency TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_agencies_with_members_count WITH (security_barrier=true, security_invoker=false) AS
SELECT a.id,
    a.name,
    a.owner_user_id,
    a.is_active,
    a.created_at,
    a.agency_code,
    a.banned_at,
    a.ban_reason,
    count(m.id) FILTER (WHERE m.left_at IS NULL) AS members_count
   FROM agencies a
     LEFT JOIN agency_memberships m ON m.agency_id = a.id
  WHERE auth.uid() IS NOT NULL AND (a.owner_user_id = auth.uid() OR public.is_staff_member())
  GROUP BY a.id;
REVOKE ALL ON public.v_agencies_with_members_count FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_agencies_with_members_count TO authenticated;

CREATE OR REPLACE VIEW public.v_agency_chat_map WITH (security_barrier=true, security_invoker=false) AS
SELECT c.id AS chat_id,
    a.id AS agency_id,
    a.owner_user_id
   FROM agency_chats c
     JOIN agencies a ON a.id = c.agency_id
  WHERE auth.uid() IS NOT NULL AND famo_private.chat_role(c.id) IS NOT NULL;
REVOKE ALL ON public.v_agency_chat_map FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_agency_chat_map TO authenticated;

CREATE OR REPLACE VIEW public.v_posts_with_stats WITH (security_barrier=true, security_invoker=false) AS
SELECT p.id,
    p.user_id,
    p.type,
    p.caption,
    p.media_url,
    p.thumbnail_url,
    p.duration_seconds,
    p.is_public,
    p.view_count,
    p.created_at,
    pr.name AS user_name,
    pr.avatar_url AS user_avatar,
    pr.profile_id AS user_profile_id,
    count(DISTINCT pl.id) AS like_count,
    count(DISTINCT pc.id) AS comment_count,
    count(DISTINCT ps.id) AS save_count,
    count(DISTINCT psh.id) AS share_count,
    count(DISTINCT pg.id) AS gift_count,
    COALESCE(sum(pg.gems_awarded), 0::bigint) AS total_gems_from_gifts
   FROM posts p
     LEFT JOIN public.v_user_profile_public pr ON pr.id = p.user_id
     LEFT JOIN post_likes pl ON pl.post_id = p.id
     LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
     LEFT JOIN post_saves ps ON ps.post_id = p.id
     LEFT JOIN post_shares psh ON psh.post_id = p.id
     LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.is_active = true AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id;
REVOKE ALL ON public.v_posts_with_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_posts_with_stats TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_live_room_messages WITH (security_barrier=true, security_invoker=false) AS
SELECT m.id,
    m.room_id,
    m.sender_user_id,
    COALESCE(p.name, 'User'::text) AS sender_name,
    p.avatar_url AS sender_avatar_url,
    m.content_type,
    m.content,
    m.created_at,
    m.deleted_at,
    m.attachment_url
   FROM live_room_messages m
     LEFT JOIN public.v_user_profile_public p ON p.id = m.sender_user_id
  WHERE m.deleted_at IS NULL AND room_admission_access(m.room_id);
REVOKE ALL ON public.v_live_room_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_messages TO authenticated;

-- Restrictive AND prevents legacy permissive OR policies from reopening history.
CREATE POLICY competition_room_gift_history_admission ON public.live_room_gift_events
 AS RESTRICTIVE FOR SELECT TO authenticated
 USING (public.room_admission_access(room_id));
REVOKE SELECT ON public.live_room_gift_events FROM anon;


set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '22305ae9e8eb287e017ab79b9671b21b' then raise exception 'competition_release_view_disclosure_postcondition_drift'; end if;
end $release_check$;

-- gift_acceptance
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '22305ae9e8eb287e017ab79b9671b21b' then raise exception 'competition_release_gift_acceptance_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL INTEGRATION CANDIDATE ONLY. Not in the deployment migration path.
-- Product: logical accepted_at, effective only after this transaction commits.
-- Install as the existing owner into the disposable local baseline. No new client ACLs.
create schema famo_gift_acceptance;
revoke all on schema famo_gift_acceptance from public,anon,authenticated,service_role;
create table famo_gift_acceptance.groups(
 id uuid primary key default gen_random_uuid(),
 source_xid xid8 not null default pg_current_xact_id(),
 transaction_started_at timestamptz not null default transaction_timestamp(),
 accepted_at timestamptz check(accepted_at is null or isfinite(accepted_at)),
 contract_version text not null default 'gift_acceptance_v1' check(contract_version='gift_acceptance_v1')
);
-- Only unaccepted transaction contexts are keyed by XID. Durable identity is UUID,
-- so an independently restored database is not dependent on historical XID uniqueness.
create unique index acceptance_one_pending_xid on famo_gift_acceptance.groups(source_xid) where accepted_at is null;
create table famo_gift_acceptance.units(
 source_kind text not null check(source_kind in('sent_gifts','post_gifts','bag_event','legacy_gifts')),
 source_id bigint not null,
 group_id uuid not null references famo_gift_acceptance.groups,
 gift_id bigint not null,sender_id uuid not null,recipient_id uuid not null,
 quantity integer not null default 1 check(quantity=1),
 primary key(source_kind,source_id),check(sender_id<>recipient_id)
);
create index acceptance_units_group on famo_gift_acceptance.units(group_id);
create table famo_gift_acceptance.requests(
 actor_id uuid not null,request_id uuid not null,group_id uuid not null references famo_gift_acceptance.groups,
 primary key(actor_id,request_id)
);
-- A request link identifies its atomic database transaction. Units retain their
-- own canonical identities; request count is NEVER a scoring input.
create table famo_competitions.acceptance_windows(
 competition_id uuid primary key references famo_competitions.cycles,
 contract_version text not null default 'gift_acceptance_v1' check(contract_version='gift_acceptance_v1'),
 closed_at timestamptz check(closed_at is null or isfinite(closed_at))
);
create table famo_competitions.accepted_gift_entries(
 competition_id uuid not null references famo_competitions.acceptance_windows,
 source_kind text not null,source_id bigint not null,
 group_id uuid not null references famo_gift_acceptance.groups,
 gift_id bigint not null,sender_id uuid not null,recipient_id uuid not null,
 quantity integer not null check(quantity=1),
 accepted_at timestamptz not null check(isfinite(accepted_at)),
 primary key(competition_id,source_kind,source_id),
 foreign key(source_kind,source_id) references famo_gift_acceptance.units
);
create index accepted_entries_sender on famo_competitions.accepted_gift_entries(competition_id,sender_id,accepted_at) include(quantity);
create index accepted_entries_receiver on famo_competitions.accepted_gift_entries(competition_id,recipient_id,accepted_at) include(quantity);
create table famo_competitions.accepted_results(
 competition_id uuid not null references famo_competitions.acceptance_windows,
 mode text not null check(mode in('sender','receiver')),user_id uuid not null,
 score bigint not null check(score>0),rank bigint not null check(rank>0),
 last_accepted_at timestamptz not null,rule_id uuid,
 primary key(competition_id,mode,user_id),unique(competition_id,mode,rank)
);

create function famo_gift_acceptance.guard_group() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op<>'UPDATE' or old.accepted_at is not null or new.accepted_at is null
   or (to_jsonb(new)-'accepted_at') is distinct from (to_jsonb(old)-'accepted_at') then
  raise exception 'gift_acceptance_immutable';
 end if;
 return new;
end $$;
create trigger acceptance_group_guard before update or delete on famo_gift_acceptance.groups
 for each row execute function famo_gift_acceptance.guard_group();
create trigger acceptance_unit_immutable before update or delete on famo_gift_acceptance.units
 for each row execute function famo_competitions.deny_history_change();
create trigger acceptance_request_immutable before update or delete on famo_gift_acceptance.requests
 for each row execute function famo_competitions.deny_history_change();

create function famo_gift_acceptance.capture_unit(p_kind text,p_source bigint,p_gift bigint,p_sender uuid,p_receiver uuid)
returns void language plpgsql set search_path='' as $$
declare gid uuid;
begin
 if current_user<>'postgres' then raise exception 'gift_capture_not_authorized' using errcode='42501';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'gift_acceptance_requires_read_committed';end if;
 if exists(select 1 from famo_gift_acceptance.groups where source_xid=pg_current_xact_id() and accepted_at is not null
   and transaction_started_at=transaction_timestamp()) then raise exception 'gift_acceptance_phase_sealed';end if;
 select id into gid from famo_gift_acceptance.groups where source_xid=pg_current_xact_id() and accepted_at is null;
 if not found then insert into famo_gift_acceptance.groups default values returning id into gid;end if;
 insert into famo_gift_acceptance.units(source_kind,source_id,group_id,gift_id,sender_id,recipient_id)
 values(p_kind,p_source,gid,p_gift,p_sender,p_receiver);
end $$;

create function famo_gift_acceptance.capture_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare gid uuid;
begin
 select id into gid from famo_gift_acceptance.groups where source_xid=pg_current_xact_id() and accepted_at is null;
 if gid is not null then
  insert into famo_gift_acceptance.requests(actor_id,request_id,group_id) values(new.actor_id,new.request_id,gid);
 end if;
 return null;
end $$;
create trigger championship_request_link after insert on famo_private.gift_requests
 for each row execute function famo_gift_acceptance.capture_request();

create function famo_competitions.acceptance_lock_key(p_id uuid) returns bigint
language sql immutable set search_path='' as $$select pg_catalog.hashtextextended(p_id::text,741212)$$;

create function famo_competitions.acceptance_in_window(p_start timestamptz,p_end timestamptz,p_at timestamptz)
returns boolean language sql immutable strict set search_path='' as $$
 select isfinite(p_at) and p_start<=p_at and p_at<p_end
$$;

create function famo_gift_acceptance.finish_group() returns trigger
language plpgsql security definer set search_path='' as $$
declare win record;sampled timestamptz;
begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'gift_acceptance_requires_read_committed';end if;
 if not exists(select 1 from famo_gift_acceptance.groups where id=new.id and accepted_at is null) then return null;end if;
 if not exists(select 1 from famo_gift_acceptance.units where group_id=new.id) then raise exception 'gift_acceptance_empty';end if;
 -- Acquire every applicable gate in one stable order, AFTER all ordinary Gift work.
 for win in select w.competition_id from famo_competitions.acceptance_windows w
   join famo_competitions.cycles c on c.id=w.competition_id
   where w.closed_at is null and c.state in('scheduled','active','settlement_pending')
   and exists(select 1 from famo_gift_acceptance.units u where u.group_id=new.id and u.gift_id=c.featured_gift_id)
   order by w.competition_id
 loop perform pg_advisory_xact_lock_shared(famo_competitions.acceptance_lock_key(win.competition_id));end loop;
 sampled=clock_timestamp();
 update famo_gift_acceptance.groups set accepted_at=sampled where id=new.id;
 -- Fresh statement after gate acquisition. Closed windows never reopen.
 insert into famo_competitions.accepted_gift_entries(
  competition_id,source_kind,source_id,group_id,gift_id,sender_id,recipient_id,quantity,accepted_at)
 select c.id,u.source_kind,u.source_id,u.group_id,u.gift_id,u.sender_id,u.recipient_id,u.quantity,sampled
 from famo_gift_acceptance.units u join famo_competitions.cycles c on c.featured_gift_id=u.gift_id
 join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where u.group_id=new.id and w.closed_at is null and c.state in('scheduled','active','settlement_pending')
 and famo_competitions.acceptance_in_window(c.starts_at,c.ends_at,sampled);
 return null;
end $$;
create constraint trigger championship_acceptance_at_transaction_end after insert on famo_gift_acceptance.groups
 deferrable initially deferred for each row execute function famo_gift_acceptance.finish_group();

create function famo_competitions.guard_accepted_entry() returns trigger language plpgsql set search_path='' as $$
declare c famo_competitions.cycles;u famo_gift_acceptance.units;a timestamptz;
begin
 if tg_op<>'INSERT' then raise exception 'competition_history_immutable';end if;
 select * into strict c from famo_competitions.cycles where id=new.competition_id;
 select * into strict u from famo_gift_acceptance.units where source_kind=new.source_kind and source_id=new.source_id;
 select accepted_at into strict a from famo_gift_acceptance.groups where id=u.group_id;
 if (new.group_id,new.gift_id,new.sender_id,new.recipient_id,new.quantity,new.accepted_at) is distinct from
    (u.group_id,u.gift_id,u.sender_id,u.recipient_id,u.quantity,a)
 or new.gift_id<>c.featured_gift_id or not famo_competitions.acceptance_in_window(c.starts_at,c.ends_at,a)
 or c.state not in('scheduled','active','settlement_pending')
 or exists(select 1 from famo_competitions.acceptance_windows where competition_id=c.id and closed_at is not null)
 then raise exception 'competition_acceptance_mismatch';end if;
 return new;
end $$;
create trigger accepted_entry_guard before insert or update or delete on famo_competitions.accepted_gift_entries
 for each row execute function famo_competitions.guard_accepted_entry();
create trigger accepted_result_immutable before update or delete on famo_competitions.accepted_results
 for each row execute function famo_competitions.deny_history_change();
create function famo_competitions.guard_acceptance_window() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' or old.closed_at is not null or new.closed_at is null
 or (to_jsonb(new)-'closed_at') is distinct from (to_jsonb(old)-'closed_at') then raise exception 'competition_window_immutable';end if;
 return new;
end $$;
create trigger accepted_window_guard before update or delete on famo_competitions.acceptance_windows
 for each row execute function famo_competitions.guard_acceptance_window();

create function famo_competitions.accepted_ranking(p_id uuid,p_mode text)
returns table(user_id uuid,score bigint,rank bigint,last_accepted_at timestamptz,rule_id uuid)
language plpgsql stable set search_path='' as $$
begin
 if p_mode not in('sender','receiver') or p_mode is null then raise exception 'competition_mode_invalid';end if;
 return query with totals as(
 select case when p_mode='sender' then e.sender_id else e.recipient_id end participant,
 sum(e.quantity)::bigint units,max(e.accepted_at) reached
 from famo_competitions.accepted_gift_entries e where e.competition_id=p_id group by 1
 ),ranked as(select *,row_number() over(order by units desc,reached,participant) position from totals)
 select r.participant,r.units,r.position,r.reached,t.id from ranked r left join famo_competitions.reward_tiers t
 on t.competition_id=p_id and t.mode=p_mode and r.position between t.rank_from and t.rank_to order by r.position;
end $$;

create function famo_competitions.freeze_accepted(p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
declare c famo_competitions.cycles;closed timestamptz;
begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'competition_freeze_requires_read_committed';end if;
 -- Caller applies lock_timeout to THIS finalization transaction, not to Gift sessions.
 perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_id));
 select closed_at into strict closed from famo_competitions.acceptance_windows where competition_id=p_id;
 if closed is not null then return jsonb_build_object('final',true,'closed_at',closed);end if;
 select * into strict c from famo_competitions.cycles where id=p_id;
 if c.ends_at>clock_timestamp() then raise exception 'competition_not_ended';end if;
 if c.state not in('scheduled','active','settlement_pending') then raise exception 'competition_state_invalid';end if;
 insert into famo_competitions.accepted_results
 select p_id,'sender',r.* from famo_competitions.accepted_ranking(p_id,'sender') r
 union all select p_id,'receiver',r.* from famo_competitions.accepted_ranking(p_id,'receiver') r;
 closed=clock_timestamp();
 update famo_competitions.acceptance_windows set closed_at=closed where competition_id=p_id;
 if c.state<>'settlement_pending' then update famo_competitions.cycles set state='settlement_pending' where id=p_id;end if;
 return jsonb_build_object('final',true,'closed_at',closed);
end $$;

create function famo_competitions.accepted_leaderboard(p_id uuid,p_mode text,p_viewer uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare c famo_competitions.cycles;closed timestamptz;answer jsonb;
begin
 if p_mode not in('sender','receiver') or p_mode is null then raise exception 'competition_mode_invalid';end if;
 select * into strict c from famo_competitions.cycles where id=p_id;
 select closed_at into strict closed from famo_competitions.acceptance_windows where competition_id=p_id;
 with ranked as materialized(
  select * from famo_competitions.accepted_ranking(p_id,p_mode) where closed is null
  union all select user_id,score,rank,last_accepted_at,rule_id from famo_competitions.accepted_results
   where competition_id=p_id and mode=p_mode and closed is not null
 )
 select jsonb_build_object('contract_version','gift_acceptance_v1','server_time',statement_timestamp(),
 'state',c.state,'mode',p_mode,'final',closed is not null,'rewards_granted',false,'closed_at',closed,
 'leaderboard_display_limit',c.leaderboard_display_limit,
 'winning_positions',coalesce((select sum(rank_to-rank_from+1) from famo_competitions.reward_tiers where competition_id=c.id and mode=p_mode),0),
 'last_winning_rank',coalesce((select max(rank_to) from famo_competitions.reward_tiers where competition_id=c.id and mode=p_mode),0),
 'rows',coalesce((select jsonb_agg(to_jsonb(r) order by rank) from ranked r where rank<=c.leaderboard_display_limit),'[]'),
 'my_entry',(select to_jsonb(r) from ranked r where user_id=p_viewer),
 'winner_tiers',coalesce((select jsonb_agg(to_jsonb(t) order by rank_from) from famo_competitions.reward_tiers t where competition_id=p_id and mode=p_mode),'[]'))
 into answer;return answer;
end $$;

do $$declare rel text;begin
 foreach rel in array array['famo_gift_acceptance.groups','famo_gift_acceptance.units','famo_gift_acceptance.requests',
 'famo_competitions.acceptance_windows','famo_competitions.accepted_gift_entries','famo_competitions.accepted_results']
 loop execute format('alter table %s enable row level security',rel);
 execute format('revoke all on %s from public,anon,authenticated,service_role',rel);end loop;
end $$;
revoke all on all functions in schema famo_gift_acceptance from public,anon,authenticated,service_role;
revoke all on function famo_competitions.acceptance_in_window(timestamptz,timestamptz,timestamptz),famo_competitions.acceptance_lock_key(uuid),famo_competitions.guard_accepted_entry(),
 famo_competitions.guard_acceptance_window(),famo_competitions.accepted_ranking(uuid,text),
 famo_competitions.freeze_accepted(uuid),famo_competitions.accepted_leaderboard(uuid,text,uuid)
 from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION famo_private.legacy_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=auth.uid();v_previous famo_private.gift_requests%rowtype;v_result jsonb;
 v_receiver uuid;v_wallet_count integer;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('chat','profile','post','room','bag','legacy','legacy_id') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_gift_request';END IF;
 IF p_payload ? 'p_sender_id' AND (p_payload->>'p_sender_id')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_sender' AND (p_payload->>'p_sender')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_user_id' AND (p_payload->>'p_user_id')::uuid IS DISTINCT FROM v_actor THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
 END IF;
 -- This durable actor lock serializes same-key retries before any financial work.
 PERFORM 1 FROM public.profiles WHERE id=v_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 SELECT * INTO v_previous FROM famo_private.gift_requests WHERE actor_id=v_actor AND request_id=p_request_id;
 IF FOUND THEN
  IF v_previous.operation<>p_operation OR v_previous.payload<>p_payload THEN RAISE EXCEPTION 'gift_request_conflict';END IF;
  RETURN jsonb_build_object('result',v_previous.result,'replayed',true);
 END IF;
 IF p_operation='post' THEN
  SELECT user_id INTO v_receiver FROM public.posts WHERE id=(p_payload->>'p_post_id')::bigint;
 ELSE v_receiver:=coalesce(p_payload->>'p_recipient_id',p_payload->>'p_receiver_id',p_payload->>'p_receiver')::uuid;
 END IF;
 IF v_receiver IS NULL OR v_receiver=v_actor THEN RAISE EXCEPTION 'invalid_gift_recipient';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_receiver) THEN RAISE EXCEPTION 'gift_recipient_unavailable';END IF;
 -- Avoid cross-gift A->B / B->A wallet lock inversions; existing guards still check access.
 PERFORM 1 FROM public.wallets WHERE user_id IN (v_actor,v_receiver) ORDER BY user_id FOR UPDATE;
 GET DIAGNOSTICS v_wallet_count=ROW_COUNT;
 IF v_wallet_count<>2 THEN RAISE EXCEPTION 'gift_wallet_missing';END IF;
 CASE p_operation
 WHEN 'chat' THEN v_result:=public.send_gift_secure((p_payload->>'p_gift_id')::bigint,v_receiver,v_actor);
 WHEN 'profile' THEN v_result:=public.send_profile_gift(v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 WHEN 'post' THEN v_result:=public.send_post_gift((p_payload->>'p_post_id')::bigint,(p_payload->>'p_gift_id')::bigint);
 WHEN 'room' THEN v_result:=public.frontend_send_live_room_gift((p_payload->>'p_room_id')::uuid,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',coalesce((p_payload->>'p_quantity')::integer,1));
 WHEN 'bag' THEN v_result:=public.use_bag_gift(v_actor,(p_payload->>'p_gift_id')::bigint,v_receiver,(p_payload->>'p_room_id')::uuid);
 WHEN 'legacy' THEN
  PERFORM public.send_gift(v_actor,v_receiver,p_payload->>'p_gift_type',(p_payload->>'p_coins_spent')::integer);
  v_result:=jsonb_build_object('success',true);
 WHEN 'legacy_id' THEN v_result:=public.send_gift(v_actor,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 END CASE;
 IF v_result IS NULL OR (CASE WHEN p_operation='legacy_id' THEN v_result->>'status' IS DISTINCT FROM 'ok' ELSE v_result->>'success' IS DISTINCT FROM 'true' END) THEN RAISE EXCEPTION '%',coalesce(v_result->>'error',v_result->>'error_message','gift_delivery_failed');END IF;
 INSERT INTO famo_private.gift_requests(actor_id,request_id,operation,payload,result) VALUES(v_actor,p_request_id,p_operation,p_payload,v_result);
 RETURN jsonb_build_object('result',v_result,'replayed',false);
END $function$
;
CREATE OR REPLACE FUNCTION famo_private.settle_stage_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text, p_broadcast_id uuid DEFAULT NULL::uuid, p_channel_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift gift_catalog%rowtype;
  v_sender_wallet wallets%rowtype;
  v_event_id bigint;
  v_sent_gift_id bigint;
  v_gems_awarded int;
  v_effect_level text;
  v_animation_type text;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(),p_receiver_id,p_gift_id,p_room_id,true);
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;


  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND OR NOT v_gift.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  IF NOT v_gift.is_room_gift_enabled THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_available_in_room');
  END IF;

  -- ✅ نستخدم الـ settings من الـ DB مباشرة
  v_effect_level   := COALESCE(v_gift.effect_level, 'small');
  v_animation_type := COALESCE(v_gift.animation_type, 'floating');
  v_gems_awarded   := COALESCE(v_gift.gems_awarded, 0);

  IF v_gift.cost > 0 THEN
    SELECT * INTO v_sender_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
    IF NOT FOUND OR v_sender_wallet.coins < v_gift.cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
    END IF;
    UPDATE wallets
    SET coins = coins - v_gift.cost, updated_at = now()
    WHERE user_id = v_sender_id;
  END IF;

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- ✅ بدون room_id
  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at, broadcast_id, channel_id
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gems_awarded,
    p_message, now(), p_broadcast_id, p_channel_id
  )
  RETURNING id INTO v_sent_gift_id;

  IF p_broadcast_id IS NULL THEN INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id, sent_gift_id,
    coins_spent, gems_awarded, created_at
  )
  VALUES (
    p_room_id, v_sender_id, p_receiver_id, p_gift_id, v_sent_gift_id,
    v_gift.cost, v_gems_awarded, now()
  )
  RETURNING id INTO v_event_id;
 ELSE
 INSERT INTO famo_private.broadcast_gift_events(broadcast_id,channel_id,sender_id,recipient_id,sent_gift_id)
 VALUES(p_broadcast_id,p_channel_id,v_sender_id,p_receiver_id,v_sent_gift_id) RETURNING id INTO v_event_id;
 END IF;

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_sent_gift_id,p_gift_id,v_sender_id,p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'sent_gift_id', v_sent_gift_id,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gems_awarded,
    'effect_level', v_effect_level,
    'animation_type', v_animation_type
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.send_gift(p_sender uuid, p_receiver uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_gift record;
  v_sender_wallet record;
  v_receiver_wallet record;
  v_gift_cost integer;
  v_gems_awarded integer;
  v_new_xp integer;
  v_new_level integer;
  v_sent_gift record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_sender,p_receiver,p_gift_id,NULL,true);
  if p_sender is null or p_receiver is null or p_gift_id is null then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'INVALID_PARAMS',
      'error_message', 'Missing required parameters'
    );
  end if;

  if p_sender = p_receiver then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'SELF_GIFT',
      'error_message', 'Cannot send gift to yourself'
    );
  end if;

  select id, cost, gems_awarded, reward_level
  into v_gift
  from public.gift_catalog
  where id = p_gift_id
    and is_active = true;

  if v_gift is null then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'GIFT_NOT_FOUND',
      'error_message', 'Gift not found or inactive'
    );
  end if;

  v_gift_cost := v_gift.cost;
  v_gems_awarded := coalesce(v_gift.gems_awarded, 0);

  select user_id, coins, gems, level, xp
  into v_sender_wallet
  from public.wallets
  where user_id = p_sender
  for update;

  if v_sender_wallet is null then
    insert into public.wallets (user_id, coins, gems, level, xp, created_at, updated_at)
    values (p_sender, 0, 0, 1, 0, now(), now())
    returning user_id, coins, gems, level, xp
    into v_sender_wallet;
  end if;

  if coalesce(v_sender_wallet.coins, 0) < v_gift_cost then
    return jsonb_build_object(
      'status', 'error',
      'error_code', 'INSUFFICIENT_FUNDS',
      'error_message', 'Not enough coins to send this gift'
    );
  end if;

  select user_id, coins, gems, level, xp
  into v_receiver_wallet
  from public.wallets
  where user_id = p_receiver
  for update;

  if v_receiver_wallet is null then
    insert into public.wallets (user_id, coins, gems, level, xp, created_at, updated_at)
    values (p_receiver, 0, 0, 1, 0, now(), now())
    returning user_id, coins, gems, level, xp
    into v_receiver_wallet;
  end if;

  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_gift_cost;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  update public.wallets
  set
    coins = coins - v_gift_cost,
    xp = v_new_xp,
    level = v_new_level,
    updated_at = now()
  where user_id = p_sender;

  update public.wallets
  set
    gems = coalesce(gems, 0) + v_gems_awarded,
    updated_at = now()
  where user_id = p_receiver;

  insert into public.sent_gifts (
    sender_id,
    recipient_id,
    gift_id,
    message,
    coins_spent,
    gems_awarded,
    created_at,
    cost,
    exp_added
  )
  values (
    p_sender,
    p_receiver,
    p_gift_id,
    p_message,
    v_gift_cost,
    v_gems_awarded,
    now(),
    v_gift_cost,
    v_gift_cost
  )
  returning *
  into v_sent_gift;

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_sent_gift.id,p_gift_id,p_sender,p_receiver);
  return jsonb_build_object(
    'status', 'ok',
    'gift', jsonb_build_object(
      'id', v_sent_gift.id,
      'sender_id', v_sent_gift.sender_id,
      'recipient_id', v_sent_gift.recipient_id,
      'gift_id', v_sent_gift.gift_id,
      'message', v_sent_gift.message,
      'coins_spent', v_sent_gift.coins_spent,
      'cost', v_sent_gift.cost,
      'gems_awarded', v_sent_gift.gems_awarded,
      'exp_added', v_sent_gift.exp_added,
      'created_at', v_sent_gift.created_at
    ),
    'price', v_gift_cost,
    'gems_awarded', v_gems_awarded,
    'reward_level', v_new_level,
    'new_xp', v_new_xp
  );

exception when others then
  return jsonb_build_object(
    'status', 'error',
    'error_code', 'DATABASE_ERROR',
    'error_message', sqlerrm
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.send_gift(p_sender_id uuid, p_receiver_id uuid, p_gift_type text, p_coins_spent integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_catalog_id bigint;
  v_catalog_count integer;
  sender_coins integer;
BEGIN
  SELECT count(*),min(id) INTO v_catalog_count,v_catalog_id FROM public.gift_catalog
  WHERE is_active=true AND cost=p_coins_spent AND (code=p_gift_type OR name_en=p_gift_type OR name_ar=p_gift_type);
  IF v_catalog_count<>1 OR p_coins_spent IS NULL OR p_coins_spent<=0 THEN RAISE EXCEPTION 'invalid_gift_selection'; END IF;
  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_receiver_id,v_catalog_id,NULL,true);
  IF NOT EXISTS(SELECT 1 FROM public.gift_catalog WHERE id=v_catalog_id AND cost=p_coins_spent) THEN RAISE EXCEPTION 'gift_price_changed'; END IF;
  -- Lock the sender's wallet row to prevent race conditions
  SELECT coins INTO sender_coins FROM wallets WHERE user_id = p_sender_id FOR UPDATE;

  -- Check if sender has enough coins
  IF sender_coins IS NULL OR sender_coins < p_coins_spent THEN
    RAISE EXCEPTION 'Insufficient coins';
  END IF;

  -- Deduct coins from sender
  UPDATE wallets SET coins = coins - p_coins_spent WHERE user_id = p_sender_id;

  -- Record the gift transaction
  INSERT INTO gifts (sender_id, receiver_id, gift_type, coins_spent)
  VALUES (p_sender_id, p_receiver_id, p_gift_type, p_coins_spent) RETURNING id INTO v_competition_source;
  PERFORM famo_gift_acceptance.capture_unit('legacy_gifts',v_competition_source,v_catalog_id,p_sender_id,p_receiver_id);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_coins_spent         integer;
  v_gems_awarded        integer;
  v_sender_wallet       record;
  v_new_xp              integer;
  v_new_level           integer;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_recipient_id,p_gift_id,NULL,true);
  -- 1) Get gift details
  select cost, gems_awarded
  into v_coins_spent, v_gems_awarded
  from public.gift_catalog
  where id = p_gift_id;

  if not found then
    raise exception 'Gift not found';
  end if;

  -- 2) Lock sender wallet
  select *
  into v_sender_wallet
  from public.wallets
  where user_id = p_sender_id
  for update;

  if v_sender_wallet is null then
    raise exception 'Sender wallet not found';
  end if;

  if v_sender_wallet.coins < v_coins_spent then
    raise exception 'Insufficient coins';
  end if;

  -- 3) Update coins + xp/level
  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_coins_spent;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  update public.wallets
  set
    coins = coins - v_coins_spent,
    xp = v_new_xp,
    level = v_new_level,
    updated_at = now()
  where user_id = p_sender_id;

  -- Recipient credit is part of this same transaction; receipt replay stays upstream.
  IF coalesce(v_gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_recipient_id);
    UPDATE public.wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_recipient_id;
  END IF;

  -- 4) Insert sent_gifts (preserves Gift message and agency commission triggers)
  insert into public.sent_gifts (
    sender_id,
    recipient_id,
    gift_id,
    coins_spent,
    gems_awarded,
    cost,
    exp_added,
    created_at
  ) values (
    p_sender_id,
    p_recipient_id,
    p_gift_id,
    v_coins_spent,
    v_gems_awarded,
    v_coins_spent,
    v_coins_spent,
    now()
  ) RETURNING id INTO v_competition_source;

  -- 5) Return
  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_competition_source,p_gift_id,p_sender_id,p_recipient_id);
  return jsonb_build_object(
    'success', true,
    'coins_spent', v_coins_spent,
    'gems_awarded', v_gems_awarded
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_post record;
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- نجيب بيانات المنشور
  SELECT * INTO v_post FROM posts WHERE id = p_post_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  -- مش ينفع تبعت هدية لنفسك
  IF v_post.user_id = v_sender_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_own_post');
  END IF;

  PERFORM famo_private.assert_gift_ingress(v_sender_id,v_post.user_id,p_gift_id,NULL,true);
  -- نجيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  -- نتحقق من الرصيد
  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  -- نخصم من المرسل
  UPDATE wallets
  SET coins = coins - v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- نضيف gems للمستقبل
  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(v_post.user_id);
    UPDATE wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = v_post.user_id;
  END IF;

  -- نسجّل الهدية
  INSERT INTO post_gifts (post_id, sender_id, gift_id, gems_awarded, coins_spent)
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost) RETURNING id INTO v_competition_source;

  -- نضيف XP للمرسل
  UPDATE wallets
  SET xp = xp + v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  PERFORM famo_gift_acceptance.capture_unit('post_gifts',v_competition_source,p_gift_id,v_sender_id,v_post.user_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.send_profile_gift(p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_gift record;
  v_wallet record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(),p_receiver_id,p_gift_id,NULL,true);
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  -- خصم من المرسل
  UPDATE wallets SET coins = coins - v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- إضافة gems للمستقبل
  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- XP للمرسل
  UPDATE wallets SET xp = xp + v_gift.cost, updated_at = now()
  WHERE user_id = v_sender_id;

  -- تسجيل الهدية
  INSERT INTO sent_gifts (sender_id, recipient_id, gift_id, coins_spent, gems_awarded, message)
  VALUES (v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gift.gems_awarded, p_message) RETURNING id INTO v_competition_source;

  -- إشعار للمستقبل
  INSERT INTO notifications (user_id, actor_id, type, entity_type)
  VALUES (p_receiver_id, v_sender_id, 'gift_received', 'gift');

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts',v_competition_source,p_gift_id,v_sender_id,p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_quantity integer;
  v_gift record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id,p_receiver_id,p_gift_id,p_room_id,false);

  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;
  -- تحقق من وجود الهدية في الـ Bag
  SELECT quantity INTO v_quantity
  FROM user_bag_items
  WHERE user_id = p_user_id AND gift_id = p_gift_id
  FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  -- قلل الكمية
  UPDATE user_bag_items
  SET quantity = quantity - 1
  WHERE user_id = p_user_id AND gift_id = p_gift_id;

  -- جيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;

  -- Bag changes acquisition/payment, not the recipient's catalog Gems value.
  IF coalesce(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- سجل حدث الإرسال (زي هدية عادية)
  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  ) VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, v_gift.gems_awarded, 1
  ) RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('bag_event',v_competition_source,p_gift_id,p_user_id,p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'remaining_quantity', v_quantity - 1
  );
END;
$function$
;
set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '536623d3844f5ef7bcba9f9f713709fb' then raise exception 'competition_release_gift_acceptance_postcondition_drift'; end if;
end $release_check$;

-- rewards
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '536623d3844f5ef7bcba9f9f713709fb' then raise exception 'competition_release_rewards_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL ONLY: private grant host, no HTTP/client grants or deployment integration.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end $$;
create role famo_competition_grant_host nologin noinherit nosuperuser nobypassrls;
create schema famo_competition_rewards;
revoke all on schema famo_competition_rewards from public,anon,authenticated,service_role;
grant usage on schema famo_competition_rewards to famo_competition_grant_host;

create table famo_competition_rewards.grants(
 id uuid primary key default gen_random_uuid(),
 competition_id uuid not null, mode text not null, user_id uuid not null,
 rule_id uuid not null references famo_competitions.reward_tiers(id),
 reward_ordinal integer not null check(reward_ordinal>0),
 context jsonb not null check(jsonb_typeof(context)='object'),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(competition_id,mode,user_id) references famo_competitions.accepted_results(competition_id,mode,user_id),
 unique(competition_id,mode,user_id,rule_id,reward_ordinal)
);
create index reward_grants_rule on famo_competition_rewards.grants(rule_id);
create table famo_competition_rewards.receipts(
 grant_id uuid primary key references famo_competition_rewards.grants(id),
 actor_id uuid not null, attempt_id uuid not null,
 receipt jsonb not null check(jsonb_typeof(receipt)='object'),
 granted_at timestamptz not null default clock_timestamp()
);
alter table famo_competition_rewards.grants enable row level security;
alter table famo_competition_rewards.receipts enable row level security;
revoke all on all tables in schema famo_competition_rewards from public,anon,authenticated,service_role,famo_competition_grant_host;
create trigger reward_context_immutable before update or delete on famo_competition_rewards.grants
 for each row execute function famo_competitions.deny_history_change();
create trigger reward_receipt_immutable before update or delete on famo_competition_rewards.receipts
 for each row execute function famo_competitions.deny_history_change();

create function famo_competition_rewards.require_authority() returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sid uuid;
begin
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'competition_reward_requires_read_committed';end if;
 if auth.role() is distinct from 'authenticated' or actor is null
 then raise exception 'competition_reward_not_authorized' using errcode='42501';end if;
 sid=nullif(auth.jwt()->>'session_id','')::uuid;
 if sid is null or not exists(
  select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=sid and s.user_id=actor and a.deleted_at is null and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=clock_timestamp())
  and (s.not_after is null or s.not_after>clock_timestamp())
  and exists(select 1 from auth.refresh_tokens t where t.session_id=s.id and t.revoked=false)
  and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active
    and (b.banned_until is null or b.banned_until>clock_timestamp())))
 or not coalesce(public.is_admin(actor),false)
 then raise exception 'competition_reward_not_authorized' using errcode='42501';end if;
 perform famo_private.require_competition_permission('can_review_competition_results');
 return actor;
end $$;

-- Pure derivation from immutable results + frozen tier config, never a caller reward.
create function famo_competition_rewards.frozen_context(p_cycle uuid,p_mode text,p_user uuid,p_rule uuid,p_ordinal integer)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('competition_id',c.id,'contract_version',w.contract_version,'closed_at',to_char(w.closed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
 'mode',r.mode,'user_id',r.user_id,'rule_id',t.id,'reward_ordinal',p_ordinal,
 'rank',r.rank::text,'score',r.score::text,'reward',t.rewards->(p_ordinal-1))
 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 join famo_competitions.accepted_results r on r.competition_id=c.id
 join famo_competitions.reward_tiers t on t.id=r.rule_id and t.competition_id=r.competition_id and t.mode=r.mode
 where c.id=p_cycle and c.state='settlement_pending' and c.cancellation_reason is null
 and c.ends_at<=statement_timestamp() and w.closed_at is not null and w.contract_version='gift_acceptance_v1'
 and r.mode=p_mode and r.user_id=p_user and t.id=p_rule and r.rank between t.rank_from and t.rank_to
 and p_ordinal between 1 and jsonb_array_length(t.rewards)
$$;
create function famo_competition_rewards.guard_context() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.context is distinct from famo_competition_rewards.frozen_context(new.competition_id,new.mode,new.user_id,new.rule_id,new.reward_ordinal)
 then raise exception 'competition_reward_context_conflict';end if;
 return new;
end $$;
create trigger reward_context_guard before insert on famo_competition_rewards.grants
 for each row execute function famo_competition_rewards.guard_context();

create function famo_competition_rewards.prepare(p_series uuid,p_cycle uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; v_context jsonb; result jsonb;
begin
 perform famo_competition_rewards.require_authority();
 perform 1 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.id=p_cycle and c.series_id=p_series and c.state='settlement_pending' and c.cancellation_reason is null
 and c.ends_at<=clock_timestamp() and w.closed_at is not null and w.contract_version='gift_acceptance_v1' for share of c;
 if not found then raise exception 'competition_reward_results_not_frozen';end if;
 for r in select a.mode,a.user_id,a.rule_id,n.ordinal::integer ordinal
  from famo_competitions.accepted_results a join famo_competitions.reward_tiers t
   on t.id=a.rule_id and t.competition_id=a.competition_id and t.mode=a.mode
  cross join lateral jsonb_array_elements(t.rewards) with ordinality n(reward,ordinal)
  where a.competition_id=p_cycle order by a.mode,a.rank,n.ordinal
 loop
  v_context=famo_competition_rewards.frozen_context(p_cycle,r.mode,r.user_id,r.rule_id,r.ordinal);
  if v_context is null then raise exception 'competition_reward_context_conflict';end if;
  insert into famo_competition_rewards.grants(competition_id,mode,user_id,rule_id,reward_ordinal,context)
   values(p_cycle,r.mode,r.user_id,r.rule_id,r.ordinal,v_context)
   on conflict(competition_id,mode,user_id,rule_id,reward_ordinal) do nothing;
  if not exists(select 1 from famo_competition_rewards.grants g where g.competition_id=p_cycle and g.mode=r.mode
   and g.user_id=r.user_id and g.rule_id=r.rule_id and g.reward_ordinal=r.ordinal and g.context=v_context)
  then raise exception 'competition_reward_context_conflict';end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('grant_id',g.id,'context',g.context,
 'state',case when receipt_row.grant_id is null then 'pending' else 'granted' end,
 'adapter',case when g.context->'reward'->>'kind'='vip' then 'local_vip_candidate' when g.context->'reward'->>'kind'='coins' then 'local_coins_budget_candidate' else 'authority_unavailable' end)
 order by g.mode,g.user_id,g.rule_id,g.reward_ordinal),'[]') into result
 from famo_competition_rewards.grants g left join famo_competition_rewards.receipts receipt_row on receipt_row.grant_id=g.id where g.competition_id=p_cycle;
 perform famo_competition_rewards.require_authority();
 return result;
end $$;

create function famo_competition_rewards.grant_vip(p_series uuid,p_grant uuid,p_expected jsonb,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g famo_competition_rewards.grants; old_profile public.profiles; new_profile public.profiles;
 actor uuid; saved jsonb; effective integer; reward jsonb;
begin
 actor=famo_competition_rewards.require_authority();
 if p_attempt is null then raise exception 'competition_reward_attempt_required';end if;
 -- Context -> recipient lock ordering. There is only one grant/recipient per transaction.
 select * into strict g from famo_competition_rewards.grants where id=p_grant for update;
 if not exists(select 1 from famo_competitions.cycles c where c.id=g.competition_id and c.series_id=p_series)
 then raise exception 'competition_reward_scope_invalid';end if;
 if p_expected is null or g.context is distinct from p_expected
 then raise exception 'competition_reward_context_conflict';end if;
 if g.context->'reward'->>'kind'<>'vip' then raise exception 'competition_reward_adapter_unavailable';end if;
 select receipt into saved from famo_competition_rewards.receipts where grant_id=g.id;
 if found then perform famo_competition_rewards.require_authority();return saved;end if;
 if g.context is distinct from famo_competition_rewards.frozen_context(g.competition_id,g.mode,g.user_id,g.rule_id,g.reward_ordinal)
 then raise exception 'competition_reward_context_conflict';end if;
 reward=g.context->'reward';
 if reward->>'kind'<>'vip' then raise exception 'competition_reward_adapter_unavailable';end if;
 select * into old_profile from public.profiles where id=g.user_id for update;
 if not found or not exists(select 1 from auth.users where id=g.user_id and deleted_at is null)
 then raise exception 'competition_reward_recipient_unavailable';end if;
 -- Disabled future entitlements and inconsistent legacy states need explicit repair, not a new expiry rule.
 if (old_profile.vip_until is not null and not isfinite(old_profile.vip_until))
 or (coalesce(old_profile.is_vip,false) and (old_profile.vip_number is null or old_profile.vip_number not between 1 and 4 or old_profile.vip_until is null))
 or (not coalesce(old_profile.is_vip,false) and old_profile.vip_until>transaction_timestamp())
 then raise exception 'competition_reward_entitlement_inconsistent';end if;
 effective=(reward->>'tier')::integer;
 -- Same active/expiry arithmetic as unchanged activate_vip_plan; evaluated from the locked row.
 if old_profile.is_vip and old_profile.vip_until>transaction_timestamp()
 then effective=greatest(old_profile.vip_number,effective);end if;
 perform famo_competition_rewards.require_authority();
 perform public.activate_vip_plan(g.user_id,effective,(reward->>'days')::integer);
 select * into strict new_profile from public.profiles where id=g.user_id;
 if new_profile.vip_number<>effective or not new_profile.is_vip or new_profile.vip_until is null
 or new_profile.vip_until<old_profile.vip_until then raise exception 'competition_reward_vip_postcondition_failed';end if;
 saved=jsonb_build_object('grant_id',g.id,'context',g.context,'actor_id',actor,'attempt_id',p_attempt,
 'kind','vip','effective_tier',effective,'before',jsonb_build_object('active',old_profile.is_vip,'tier',old_profile.vip_number,'expires_at',old_profile.vip_until),
 'after',jsonb_build_object('active',new_profile.is_vip,'tier',new_profile.vip_number,'expires_at',new_profile.vip_until),
 'granted_at',clock_timestamp());
 insert into famo_competition_rewards.receipts(grant_id,actor_id,attempt_id,receipt)
 values(g.id,actor,p_attempt,saved);
 perform famo_competition_rewards.require_authority();
 return saved;
end $$;
revoke all on all functions in schema famo_competition_rewards from public,anon,authenticated,service_role,famo_competition_grant_host;
grant execute on function famo_competition_rewards.require_authority(),
 famo_competition_rewards.prepare(uuid,uuid),
 famo_competition_rewards.grant_vip(uuid,uuid,jsonb,uuid) to famo_competition_grant_host;

-- Product: system promotional Coins, bounded by an explicit immutable per-cycle approval.
create table famo_competition_rewards.budgets(
 competition_id uuid primary key references famo_competitions.cycles(id),
 coins_limit bigint not null check(coins_limit>=0),
 configured_maximum bigint not null check(configured_maximum>=0 and coins_limit>=configured_maximum),
 approved_by uuid not null,approved_at timestamptz not null default clock_timestamp()
);
alter table famo_competition_rewards.budgets enable row level security;
revoke all on famo_competition_rewards.budgets from public,anon,authenticated,service_role,famo_competition_grant_host;
create trigger reward_budget_immutable before update or delete on famo_competition_rewards.budgets
 for each row execute function famo_competitions.deny_history_change();

create function famo_competition_rewards.approve_budget(p_series uuid,p_cycle uuid,p_limit bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; maximum bigint; b famo_competition_rewards.budgets;
begin
 actor=famo_competition_rewards.require_authority();
 if p_limit is null or p_limit<0 then raise exception 'competition_reward_budget_invalid';end if;
 -- Local settlement package only; publication/budget approval before activation is a separate release gate.
 perform 1 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.id=p_cycle and c.series_id=p_series and c.state='settlement_pending' and c.cancellation_reason is null
 and w.closed_at is not null and w.contract_version='gift_acceptance_v1' for share of c;
 if not found then raise exception 'competition_reward_results_not_frozen';end if;
 select coalesce(sum((t.rank_to::bigint-t.rank_from+1)*(r.value->>'amount')::bigint),0)
 into maximum from famo_competitions.reward_tiers t cross join lateral jsonb_array_elements(t.rewards) r(value)
 where t.competition_id=p_cycle and r.value->>'kind'='coins';
 if p_limit<maximum then raise exception 'competition_reward_budget_insufficient';end if;
 insert into famo_competition_rewards.budgets(competition_id,coins_limit,configured_maximum,approved_by)
 values(p_cycle,p_limit,maximum,actor) on conflict(competition_id) do nothing;
 select * into strict b from famo_competition_rewards.budgets where competition_id=p_cycle;
 if b.coins_limit<>p_limit or b.configured_maximum<>maximum then raise exception 'competition_reward_budget_conflict';end if;
 perform famo_competition_rewards.require_authority();
 return (to_jsonb(b)-'approved_by') || jsonb_build_object('coins_limit',b.coins_limit::text,'configured_maximum',b.configured_maximum::text);
end $$;

create function famo_competition_rewards.grant_coins(p_series uuid,p_grant uuid,p_expected jsonb,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g famo_competition_rewards.grants; actor uuid; budget bigint; spent bigint; amount integer;
 prior integer; resulting integer; saved jsonb; event_id bigint; cid uuid;
begin
 actor=famo_competition_rewards.require_authority();
 if p_attempt is null then raise exception 'competition_reward_attempt_required';end if;
 select competition_id into strict cid from famo_competition_rewards.grants where id=p_grant;
 -- Budget -> grant -> profile -> wallet. Never acquire these in reverse order.
 select coins_limit into budget from famo_competition_rewards.budgets where competition_id=cid for update;
 if not found then raise exception 'competition_reward_budget_required';end if;
 select * into strict g from famo_competition_rewards.grants where id=p_grant for update;
 if not exists(select 1 from famo_competitions.cycles where id=cid and series_id=p_series)
 then raise exception 'competition_reward_scope_invalid';end if;
 if p_expected is null or p_expected is distinct from g.context then raise exception 'competition_reward_context_conflict';end if;
 if g.context->'reward'->>'kind'<>'coins' then raise exception 'competition_reward_adapter_unavailable';end if;
 select receipt into saved from famo_competition_rewards.receipts where grant_id=g.id;
 if found then perform famo_competition_rewards.require_authority();return saved;end if;
 if g.context is distinct from famo_competition_rewards.frozen_context(g.competition_id,g.mode,g.user_id,g.rule_id,g.reward_ordinal)
 then raise exception 'competition_reward_context_conflict';end if;
 if g.context->'reward'->>'kind'<>'coins' then raise exception 'competition_reward_adapter_unavailable';end if;
 amount=(g.context->'reward'->>'amount')::integer;
 select coalesce(sum((r.receipt->>'coins')::bigint),0) into spent
 from famo_competition_rewards.receipts r join famo_competition_rewards.grants x on x.id=r.grant_id
 where x.competition_id=cid and r.receipt->>'kind'='coins';
 if spent+amount>budget then raise exception 'competition_reward_budget_exhausted';end if;
 perform 1 from public.profiles p join auth.users a on a.id=p.id where p.id=g.user_id and a.deleted_at is null for update of p;
 if not found then raise exception 'competition_reward_recipient_unavailable';end if;
 perform public.ensure_wallet(g.user_id);
 select coins into strict prior from public.wallets where user_id=g.user_id for update;
 perform famo_competition_rewards.require_authority();
 perform public.add_reward(g.user_id,amount,0,'competition_reward',
  jsonb_build_object('competition_id',cid,'grant_id',g.id,'coins',amount,'funding','system_promotional'));
 select coins into strict resulting from public.wallets where user_id=g.user_id;
 if resulting::bigint<>prior::bigint+amount then raise exception 'competition_reward_coins_postcondition_failed';end if;
 insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
 values(g.user_id,'competition_reward',amount,'Weekly Gift Championship reward',
  jsonb_build_object('competition_id',cid,'grant_id',g.id,'funding','system_promotional','actor_id',actor))
 returning id into event_id;
 saved=jsonb_build_object('grant_id',g.id,'context',g.context,'actor_id',actor,'attempt_id',p_attempt,'kind','coins',
  'coins',amount,'funding','system_promotional','before_coins',prior,'after_coins',resulting,'wallet_event_id',event_id::text,
  'budget_limit',budget::text,'budget_spent_after',(spent+amount)::text,'granted_at',clock_timestamp());
 insert into famo_competition_rewards.receipts(grant_id,actor_id,attempt_id,receipt) values(g.id,actor,p_attempt,saved);
 perform famo_competition_rewards.require_authority();
 return saved;
end $$;
revoke all on function famo_competition_rewards.approve_budget(uuid,uuid,bigint),
 famo_competition_rewards.grant_coins(uuid,uuid,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function famo_competition_rewards.approve_budget(uuid,uuid,bigint),
 famo_competition_rewards.grant_coins(uuid,uuid,jsonb,uuid) to famo_competition_grant_host;


set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a8dd2ec51a8f8a7154cbc1be97360c46' then raise exception 'competition_release_rewards_postcondition_drift'; end if;
end $release_check$;

-- operations
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a8dd2ec51a8f8a7154cbc1be97360c46' then raise exception 'competition_release_operations_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL ONLY. Installed into the owned loopback fixture after predecessor checks.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end $$;
create schema famo_competition_ops;
revoke all on schema famo_competition_ops from public,anon,authenticated,service_role;
grant usage on schema famo_competition_ops to famo_competition_grant_host;

create table famo_competition_ops.budget_approvals(
 competition_id uuid not null references famo_competitions.cycles,
 revision integer not null, context jsonb not null,
 coins_limit bigint not null check(coins_limit>=0),
 configured_maximum bigint not null check(configured_maximum>=0 and coins_limit>=configured_maximum),
 approved_by uuid not null,approved_at timestamptz not null default clock_timestamp(),
 primary key(competition_id,revision)
);
create table famo_competition_ops.publications(
 competition_id uuid primary key,
 revision integer not null,published_by uuid not null,published_at timestamptz not null default clock_timestamp(),
 foreign key(competition_id,revision) references famo_competition_ops.budget_approvals
);
create table famo_competition_ops.events(
 id bigint generated always as identity primary key,
 competition_id uuid not null references famo_competitions.cycles,
 operation text not null check(operation in('publish','start','freeze','finish','archive')),
 actor_id uuid not null,occurred_at timestamptz not null default clock_timestamp(),
 unique(competition_id,operation)
);
alter table famo_competition_ops.budget_approvals enable row level security;
alter table famo_competition_ops.publications enable row level security;
alter table famo_competition_ops.events enable row level security;
revoke all on all tables in schema famo_competition_ops from public,anon,authenticated,service_role,famo_competition_grant_host;
create trigger budget_approval_immutable before update or delete on famo_competition_ops.budget_approvals
 for each row execute function famo_competitions.deny_history_change();
create trigger publication_immutable before update or delete on famo_competition_ops.publications
 for each row execute function famo_competitions.deny_history_change();
create trigger operation_event_immutable before update or delete on famo_competition_ops.events
 for each row execute function famo_competitions.deny_history_change();

create function famo_competition_ops.require_access(p_capability text) returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=auth.uid();sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'competition_operations_requires_read_committed';end if;
 if auth.role() is distinct from 'authenticated' or actor is null or sid is null or not exists(
  select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=sid and s.user_id=actor and a.deleted_at is null and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=clock_timestamp())
  and (s.not_after is null or s.not_after>clock_timestamp())
  and exists(select 1 from auth.refresh_tokens t where t.session_id=s.id and t.revoked=false)
  and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active
    and (b.banned_until is null or b.banned_until>clock_timestamp())))
 then raise exception 'competition_not_authorized' using errcode='42501';end if;
 perform famo_private.require_competition_permission('can_view_competitions');
 perform famo_private.require_competition_permission(p_capability);
 return actor;
end $$;

create function famo_competition_ops.draft_context(p_cycle uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('cycle',to_jsonb(c)-array['state','revision','updated_at','created_at'],
 'tiers',coalesce((select jsonb_agg(to_jsonb(t) order by t.mode,t.rank_from,t.id)
 from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'::jsonb))
 from famo_competitions.cycles c where c.id=p_cycle
$$;
create function famo_competition_ops.configured_coins(p_cycle uuid) returns bigint
language sql stable set search_path='' as $$
 select coalesce(sum((t.rank_to-t.rank_from+1)::bigint*(r->>'amount')::bigint),0)::bigint
 from famo_competitions.reward_tiers t cross join lateral jsonb_array_elements(t.rewards) r
 where t.competition_id=p_cycle and r->>'kind'='coins'
$$;

create function famo_competition_ops.approve_budget(p_series uuid,p_cycle uuid,p_revision integer,p_limit bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_competitions.cycles;a famo_competition_ops.budget_approvals;ctx jsonb;maximum bigint;actor uuid;
begin
 actor=famo_competition_ops.require_access('can_review_competition_results');
 perform famo_competition_rewards.require_authority();
 select * into strict c from famo_competitions.cycles where id=p_cycle and series_id=p_series for update;
 if c.state<>'draft' or c.revision is distinct from p_revision then raise exception 'competition_revision_conflict' using errcode='40001';end if;
 ctx=famo_competition_ops.draft_context(p_cycle);maximum=famo_competition_ops.configured_coins(p_cycle);
 if p_limit is null or p_limit<maximum then raise exception 'competition_budget_insufficient';end if;
 insert into famo_competition_ops.budget_approvals(competition_id,revision,context,coins_limit,configured_maximum,approved_by)
 values(p_cycle,p_revision,ctx,p_limit,maximum,actor) on conflict do nothing;
 select * into strict a from famo_competition_ops.budget_approvals where competition_id=p_cycle and revision=p_revision;
 if a.context is distinct from ctx or a.coins_limit<>p_limit or a.configured_maximum<>maximum
 then raise exception 'competition_budget_conflict' using errcode='40001';end if;
 perform famo_competition_ops.require_access('can_review_competition_results');
 perform famo_competition_rewards.require_authority();
 return jsonb_build_object('revision',a.revision,'coins_limit',a.coins_limit::text,'configured_maximum',a.configured_maximum::text,'approved_at',a.approved_at);
end $$;

-- Called by the existing cycle trigger at its two formerly closed transition gates.
create function famo_competition_ops.check_publication(p_cycle uuid,p_revision integer) returns void
language plpgsql set search_path='' as $$
begin
 perform famo_competition_ops.require_access('can_publish_competitions');
 if not exists(select 1 from famo_competitions.cycles where id=p_cycle and starts_at>clock_timestamp())
 then raise exception 'competition_publication_start_passed';end if;
 if not exists(select 1 from famo_competition_ops.publications p
 join famo_competition_ops.budget_approvals a using(competition_id,revision)
 join famo_competition_rewards.budgets b using(competition_id)
 join famo_competitions.acceptance_windows w using(competition_id)
 where p.competition_id=p_cycle and p.revision=p_revision and a.context=famo_competition_ops.draft_context(p_cycle)
 and b.coins_limit=a.coins_limit and b.configured_maximum=a.configured_maximum
 and w.contract_version='gift_acceptance_v1' and w.closed_at is null)
 then raise exception 'competition_publication_approval_required';end if;
end $$;

create function famo_competition_ops.check_completion(p_cycle uuid) returns void
language plpgsql set search_path='' as $$
begin
 perform famo_competition_ops.require_access('can_review_competition_results');
 if not exists(select 1 from famo_competitions.acceptance_windows where competition_id=p_cycle and closed_at is not null)
 then raise exception 'competition_reward_results_not_frozen';end if;
 if exists(select 1 from famo_competitions.accepted_results a
 join famo_competitions.reward_tiers t on t.id=a.rule_id and t.competition_id=a.competition_id and t.mode=a.mode
 cross join lateral jsonb_array_elements(t.rewards) with ordinality n(reward,ordinal)
 left join famo_competition_rewards.grants g on g.competition_id=a.competition_id and g.mode=a.mode
 and g.user_id=a.user_id and g.rule_id=a.rule_id and g.reward_ordinal=n.ordinal
 left join famo_competition_rewards.receipts r on r.grant_id=g.id
 where a.competition_id=p_cycle and (r.grant_id is null or g.context is distinct from
 famo_competition_rewards.frozen_context(p_cycle,a.mode,a.user_id,a.rule_id,n.ordinal::integer)))
 then raise exception 'competition_rewards_incomplete';end if;
end $$;

create function famo_competition_ops.publish(p_series uuid,p_cycle uuid,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_competitions.cycles;a famo_competition_ops.budget_approvals;p famo_competition_ops.publications;g public.gift_catalog;actor uuid;
begin
 actor=famo_competition_ops.require_access('can_publish_competitions');
 -- Same ordering as draft saves: series, cycle, catalog.
 perform 1 from famo_competitions.series where id=p_series for update;
 select * into strict c from famo_competitions.cycles where id=p_cycle and series_id=p_series for update;
 select * into p from famo_competition_ops.publications where competition_id=p_cycle;
 if found then
  if p.revision is distinct from p_revision then raise exception 'competition_revision_conflict' using errcode='40001';end if;
  perform famo_competition_ops.require_access('can_publish_competitions');
  return jsonb_build_object('published_at',p.published_at,'approved_revision',p.revision);
 end if;
 if c.state<>'draft' or c.revision is distinct from p_revision
 then raise exception 'competition_revision_conflict' using errcode='40001';end if;
 select * into a from famo_competition_ops.budget_approvals where competition_id=p_cycle and revision=p_revision;
 if not found or a.context is distinct from famo_competition_ops.draft_context(p_cycle)
 then raise exception 'competition_budget_approval_required';end if;
 if c.starts_at<=clock_timestamp() then raise exception 'competition_publication_start_passed';end if;
 select * into g from public.gift_catalog where id=c.featured_gift_id for share;
 if not found or not g.is_active or not exists(select 1 from famo_competitions.gift_pool
 where series_id=p_series and gift_id=g.id and enabled) then raise exception 'competition_eligible_gift_required';end if;
 if c.gift_snapshot is distinct from jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url)
 then raise exception 'competition_gift_snapshot_stale';end if;
 if exists(select 1 from famo_competitions.reward_tiers t cross join lateral jsonb_array_elements(t.rewards) r
 where t.competition_id=p_cycle and r->>'kind' not in('coins','vip'))
 then raise exception 'competition_reward_adapter_unavailable';end if;
 if exists(select 1 from (values('sender'),('receiver')) m(mode) where not exists(
 select 1 from famo_competitions.reward_tiers t where t.competition_id=p_cycle and t.mode=m.mode and jsonb_array_length(t.rewards)>0))
 or exists(select 1 from famo_competitions.reward_tiers where competition_id=p_cycle and jsonb_array_length(rewards)=0)
 then raise exception 'competition_reward_configuration_required';end if;
 insert into famo_competition_rewards.budgets(competition_id,coins_limit,configured_maximum,approved_by,approved_at)
 values(p_cycle,a.coins_limit,a.configured_maximum,a.approved_by,a.approved_at);
 insert into famo_competitions.acceptance_windows(competition_id) values(p_cycle);
 insert into famo_competition_ops.publications(competition_id,revision,published_by) values(p_cycle,p_revision,actor) returning * into p;
 update famo_competitions.cycles set state='scheduled' where id=p_cycle;
 insert into famo_competition_ops.events(competition_id,operation,actor_id) values(p_cycle,'publish',actor);
 perform famo_competition_ops.require_access('can_publish_competitions');
 return jsonb_build_object('published_at',p.published_at,'approved_revision',p.revision);
end $$;

create function famo_competition_ops.transition(p_series uuid,p_cycle uuid,p_operation text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_competitions.cycles;actor uuid;cap text;
begin
 if p_operation is null or p_operation not in('start','freeze','finish','archive')
 then raise exception 'competition_operation_invalid';end if;
 cap=case when p_operation='start' then 'can_publish_competitions' else 'can_review_competition_results' end;
 actor=famo_competition_ops.require_access(cap);
 -- Freeze must take the acceptance lock BEFORE the cycle row (same order as Gift acceptance).
 if p_operation='freeze' then
  perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_cycle));
 end if;
 select * into strict c from famo_competitions.cycles where id=p_cycle and series_id=p_series for update;
 if not exists(select 1 from famo_competition_ops.publications where competition_id=p_cycle)
 then raise exception 'competition_publication_required';end if;
 if exists(select 1 from famo_competition_ops.events where competition_id=p_cycle and operation=p_operation) then
  perform famo_competition_ops.require_access(cap);
  return jsonb_build_object('state',c.state,'replayed',true);
 end if;
 if p_operation='start' then
  if c.state<>'scheduled' then raise exception 'competition_state_invalid';end if;
  update famo_competitions.cycles set state='active' where id=p_cycle;
 elsif p_operation='freeze' then
  perform famo_competitions.freeze_accepted(p_cycle);
 elsif p_operation='finish' then
  if c.state<>'settlement_pending' then raise exception 'competition_state_invalid';end if;
  perform famo_competition_ops.check_completion(p_cycle);
  update famo_competitions.cycles set state='settled' where id=p_cycle;
 elsif p_operation='archive' then
  if c.state<>'settled' then raise exception 'competition_state_invalid';end if;
  update famo_competitions.cycles set state='archived' where id=p_cycle;
 end if;
 insert into famo_competition_ops.events(competition_id,operation,actor_id) values(p_cycle,p_operation,actor);
 perform famo_competition_ops.require_access(cap);
 return jsonb_build_object('state',(select state from famo_competitions.cycles where id=p_cycle),'replayed',false);
end $$;

-- A coherent, privacy-minimized Admin status. Recipient identity and VIP expiry never appear here.
create function famo_competition_ops.status(p_series uuid,p_cycle uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_competitions.cycles;result jsonb;can_grant boolean;
begin
 perform famo_competition_ops.require_access('can_view_competitions');
 select * into strict c from famo_competitions.cycles where id=p_cycle and series_id=p_series;
 can_grant=coalesce(public.is_admin(auth.uid()),false) and (famo_private.competition_permissions()->>'can_review_competition_results')::boolean;
 select jsonb_build_object('local_only',true,'competition_id',c.id,'state',c.state,'revision',c.revision,
 'server_time',clock_timestamp(),'starts_at',c.starts_at,'ends_at',c.ends_at,
 'can_approve_budget',can_grant,'can_grant',can_grant,
 'can_publish',(famo_private.competition_permissions()->>'can_publish_competitions')::boolean,
 'can_review',(famo_private.competition_permissions()->>'can_review_competition_results')::boolean,
 'configured_maximum',famo_competition_ops.configured_coins(c.id)::text,
 'approval',(select jsonb_build_object('revision',a.revision,'coins_limit',a.coins_limit::text,'configured_maximum',a.configured_maximum::text,
 'approved_at',a.approved_at,'current',c.state<>'draft' or (a.revision=c.revision and a.context=famo_competition_ops.draft_context(c.id)))
 from famo_competition_ops.budget_approvals a where a.competition_id=c.id order by a.revision desc limit 1),
 'budget',(select jsonb_build_object('coins_limit',b.coins_limit::text,'spent',coalesce((
 select sum((r.receipt->'context'->'reward'->>'amount')::bigint) from famo_competition_rewards.receipts r
 join famo_competition_rewards.grants g on g.id=r.grant_id where g.competition_id=c.id and r.receipt->>'kind'='coins'),0)::text)
 from famo_competition_rewards.budgets b where b.competition_id=c.id),
 'published',exists(select 1 from famo_competition_ops.publications p where p.competition_id=c.id),
 'closed_at',(select w.closed_at from famo_competitions.acceptance_windows w where w.competition_id=c.id),
 'unsupported_rewards',coalesce((select jsonb_agg(distinct r->>'kind') from famo_competitions.reward_tiers t
 cross join lateral jsonb_array_elements(t.rewards) r where t.competition_id=c.id and r->>'kind' not in('coins','vip')),'[]'),
 'expected_grants',(select count(*) from famo_competitions.accepted_results a join famo_competitions.reward_tiers t
 on t.id=a.rule_id cross join lateral jsonb_array_elements(t.rewards) r where a.competition_id=c.id)::text,
 'grants',coalesce((select jsonb_agg(jsonb_build_object('grant_id',g.id,'mode',g.mode,'rank',g.context->>'rank',
 'reward',g.context->'reward','state',case when r.grant_id is not null then 'granted'
 when g.context->'reward'->>'kind' not in('coins','vip') then 'authority_unavailable' else 'pending' end,
 'granted_at',r.granted_at) order by g.mode,(g.context->>'rank')::bigint,g.reward_ordinal)
 from famo_competition_rewards.grants g left join famo_competition_rewards.receipts r on r.grant_id=g.id
 where g.competition_id=c.id),'[]'),
 'events',coalesce((select jsonb_agg(jsonb_build_object('operation',e.operation,'occurred_at',e.occurred_at) order by e.id)
 from famo_competition_ops.events e where e.competition_id=c.id),'[]')) into result;
 perform famo_competition_ops.require_access('can_view_competitions');
 return result;
end $$;

create function famo_competition_ops.prepare(p_series uuid,p_cycle uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform famo_competition_ops.require_access('can_review_competition_results');
 perform famo_competition_rewards.require_authority();
 if not exists(select 1 from famo_competition_ops.publications where competition_id=p_cycle)
 then raise exception 'competition_publication_required';end if;
 if exists(select 1 from famo_competitions.cycles where id=p_cycle and series_id=p_series and state in('settled','archived'))
 then return famo_competition_ops.status(p_series,p_cycle);end if;
 perform famo_competition_rewards.prepare(p_series,p_cycle);
 return famo_competition_ops.status(p_series,p_cycle);
end $$;
create function famo_competition_ops.grant_reward(p_series uuid,p_cycle uuid,p_grant uuid,p_attempt uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g famo_competition_rewards.grants;
begin
 perform famo_competition_ops.require_access('can_review_competition_results');
 perform famo_competition_rewards.require_authority();
 if not exists(select 1 from famo_competition_ops.publications where competition_id=p_cycle)
 then raise exception 'competition_publication_required';end if;
 select * into strict g from famo_competition_rewards.grants where id=p_grant and competition_id=p_cycle;
 if g.context->'reward'->>'kind'='coins' then
  perform famo_competition_rewards.grant_coins(p_series,p_grant,g.context,p_attempt);
 elsif g.context->'reward'->>'kind'='vip' then
  perform famo_competition_rewards.grant_vip(p_series,p_grant,g.context,p_attempt);
 else raise exception 'competition_reward_adapter_unavailable';end if;
 -- Context comes only from the durable frozen grant; the browser supplies no reward/user values.
 return famo_competition_ops.status(p_series,p_cycle);
end $$;
revoke all on all functions in schema famo_competition_ops from public,anon,authenticated,service_role,famo_competition_grant_host;
grant execute on function famo_competition_ops.require_access(text),
 famo_competition_ops.status(uuid,uuid),famo_competition_ops.approve_budget(uuid,uuid,integer,bigint),
 famo_competition_ops.publish(uuid,uuid,integer),famo_competition_ops.transition(uuid,uuid,text),
 famo_competition_ops.prepare(uuid,uuid),famo_competition_ops.grant_reward(uuid,uuid,uuid,uuid)
 to famo_competition_grant_host;

CREATE OR REPLACE FUNCTION famo_competitions.guard_cycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
  raise exception 'competition_timezone_invalid'; end if;
 if tg_op='INSERT' then
  if new.state<>'draft' then raise exception 'competition_must_start_draft'; end if;
  if new.cancellation_reason is not null then raise exception 'competition_cancellation_history_immutable'; end if;
 end if;
 -- Serialize interval validation; lifecycle-only changes need no parent series lock.
 if tg_op='INSERT' or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
    or new.series_id is distinct from old.series_id then
  perform 1 from famo_competitions.series where id=new.series_id for update;
 end if;
 if exists(select 1 from famo_competitions.cycles c where c.series_id=new.series_id and c.id<>new.id
     and c.cancellation_reason is null and new.cancellation_reason is null
     and tstzrange(c.starts_at,c.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
  raise exception 'competition_cycle_overlap'; end if;
 if tg_op='UPDATE' then
  if new.id<>old.id or new.series_id<>old.series_id or new.cycle_date<>old.cycle_date or new.created_at<>old.created_at then
   raise exception 'competition_identity_immutable'; end if;
  if old.state<>'draft' and (to_jsonb(new)-array['state','revision','updated_at','cancellation_reason'])
       is distinct from (to_jsonb(old)-array['state','revision','updated_at','cancellation_reason']) then
   raise exception 'competition_config_frozen'; end if;
  if new.state<>old.state then
   if not ((old.state='draft' and new.state in ('scheduled','cancelled'))
      or (old.state='scheduled' and new.state in ('active','settlement_pending','cancelled'))
      or (old.state='active' and new.state in ('settlement_pending','cancelled'))
      or (old.state='settlement_pending' and new.state in ('settled','cancelled'))
      or (old.state in ('settled','cancelled') and new.state='archived')) then
    raise exception 'competition_transition_invalid'; end if;
   if new.state='scheduled' then
    perform famo_competition_ops.check_publication(old.id,old.revision); end if;
   if new.state='active' and not(clock_timestamp()>=new.starts_at and clock_timestamp()<new.ends_at) then
    raise exception 'competition_activation_time_invalid'; end if;
   if new.state='settlement_pending' and clock_timestamp()<new.ends_at then
    raise exception 'competition_not_ended'; end if;
   if new.state='settled' then perform famo_competition_ops.check_completion(old.id); end if;
   if new.state='cancelled' then
    if old.state not in ('draft','scheduled') or (old.state='scheduled' and clock_timestamp()>=old.starts_at) then
     raise exception 'competition_cancellation_policy_required'; end if;
    if nullif(btrim(new.cancellation_reason),'') is null then raise exception 'competition_cancellation_reason_required'; end if;
   end if;
  elsif new.cancellation_reason is distinct from old.cancellation_reason then
   raise exception 'competition_cancellation_history_immutable';
  end if;
  if old.state in ('settled','archived','cancelled') and new.state=old.state then
   raise exception 'competition_history_immutable'; end if;
  new.revision=old.revision+1;
  new.updated_at=clock_timestamp();
 end if;
 return new;
end $function$
;
set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '95bbdc6d12427ca63d2be8a7f1515b7c' then raise exception 'competition_release_operations_postcondition_drift'; end if;
end $release_check$;

-- session_worker
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '95bbdc6d12427ca63d2be8a7f1515b7c' then raise exception 'competition_release_session_worker_predecessor_drift'; end if;
end $release_check$;
set local role postgres;
-- LOCAL synthetic candidate only. No unattended principal or client access.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end$$;
create schema famo_competition_worker;
revoke all on schema famo_competition_worker from public,anon,authenticated,service_role;
grant usage on schema famo_competition_worker to famo_competition_grant_host;
create table famo_competition_worker.jobs(
 competition_id uuid primary key references famo_competition_ops.publications,
 series_id uuid not null references famo_competitions.series,
 publication_revision integer not null,
 operator_id uuid not null,session_id uuid not null,
 state text not null check(state in('ready','waiting','retry','blocked','paused','complete')),
 next_at timestamptz not null default clock_timestamp(),
 failures integer not null default 0 check(failures between 0 and 20),
 last_operation text,last_reason text,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create index competition_worker_due on famo_competition_worker.jobs(series_id,operator_id,session_id,next_at,competition_id)
 where state in('ready','waiting','retry');
create table famo_competition_worker.events(
 id bigint generated always as identity primary key,
 competition_id uuid not null references famo_competition_worker.jobs,
 worker_id uuid,operation text not null,
 outcome text not null check(outcome in('control','progress','retry','blocked')),
 reason text,occurred_at timestamptz not null default clock_timestamp()
);
create index competition_worker_history on famo_competition_worker.events(competition_id,id);
alter table famo_competition_worker.jobs enable row level security;
alter table famo_competition_worker.events enable row level security;
revoke all on all tables in schema famo_competition_worker from public,anon,authenticated,service_role,famo_competition_grant_host;
create trigger worker_events_immutable before update or delete on famo_competition_worker.events
 for each row execute function famo_competitions.deny_history_change();
create function famo_competition_worker.guard_job() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' or (new.competition_id,new.series_id,new.publication_revision,new.operator_id,new.created_at)
 is distinct from (old.competition_id,old.series_id,old.publication_revision,old.operator_id,old.created_at)
 then raise exception 'competition_worker_identity_immutable';end if;
 return new;
end$$;
create trigger worker_job_identity before update or delete on famo_competition_worker.jobs
 for each row execute function famo_competition_worker.guard_job();

create function famo_competition_worker.require_operator() returns uuid
language plpgsql security definer set search_path='' as $$
begin
 perform famo_competition_ops.require_access('can_publish_competitions');
 return famo_competition_rewards.require_authority();
end$$;
create function famo_competition_worker.projection(p_cycle uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('competition_id',j.competition_id,'publication_revision',j.publication_revision,
 'state',j.state,'next_at',j.next_at,'failures',j.failures,'last_operation',j.last_operation,'last_reason',j.last_reason,
 'session_matches',j.session_id=(auth.jwt()->>'session_id')::uuid,'updated_at',j.updated_at,'local_only',true)
 from famo_competition_worker.jobs j where j.competition_id=p_cycle
$$;
create function famo_competition_worker.status(p_series uuid,p_cycle uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 actor=famo_competition_worker.require_operator();
 if not exists(select 1 from famo_competition_worker.jobs where competition_id=p_cycle and series_id=p_series and operator_id=actor)
 then raise no_data_found;end if;
 return famo_competition_worker.projection(p_cycle);
end$$;
create function famo_competition_worker.enroll(p_series uuid,p_cycle uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid:=(auth.jwt()->>'session_id')::uuid;j famo_competition_worker.jobs;rev integer;
begin
 actor=famo_competition_worker.require_operator();
 select p.revision into strict rev from famo_competition_ops.publications p
 join famo_competitions.cycles c on c.id=p.competition_id where c.id=p_cycle and c.series_id=p_series;
 insert into famo_competition_worker.jobs(competition_id,series_id,publication_revision,operator_id,session_id,state)
 values(p_cycle,p_series,rev,actor,sid,'ready') on conflict do nothing;
 if found then insert into famo_competition_worker.events(competition_id,operation,outcome) values(p_cycle,'enroll','control');end if;
 select * into strict j from famo_competition_worker.jobs where competition_id=p_cycle for update;
 if (j.series_id,j.publication_revision,j.operator_id,j.session_id) is distinct from (p_series,rev,actor,sid)
 then raise exception 'competition_worker_enrollment_conflict' using errcode='40001';end if;
 perform famo_competition_worker.require_operator();
 return famo_competition_worker.projection(p_cycle);
end$$;
create function famo_competition_worker.control(p_series uuid,p_cycle uuid,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid:=(auth.jwt()->>'session_id')::uuid;j famo_competition_worker.jobs;
begin
 actor=famo_competition_worker.require_operator();
 if p_action is null or p_action not in('pause','resume') then raise exception 'competition_worker_control_invalid';end if;
 select * into strict j from famo_competition_worker.jobs where competition_id=p_cycle and series_id=p_series and operator_id=actor for update;
 if j.state='complete' then return famo_competition_worker.projection(p_cycle);end if;
 if (p_action='pause' and j.state<>'paused') or
    (p_action='resume' and (j.state in('paused','blocked') or j.session_id<>sid)) then
  update famo_competition_worker.jobs set state=case when p_action='pause' then 'paused' else 'ready' end,
    session_id=sid,next_at=clock_timestamp(),failures=0,last_reason=null,updated_at=clock_timestamp() where competition_id=p_cycle;
  insert into famo_competition_worker.events(competition_id,operation,outcome) values(p_cycle,p_action,'control');
 end if;
 perform famo_competition_worker.require_operator();
 return famo_competition_worker.projection(p_cycle);
end$$;

-- Claim + one operation + progress/receipt use the same transaction; no expiring lease to race.
create function famo_competition_worker.step(p_series uuid,p_worker uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid:=(auth.jwt()->>'session_id')::uuid;j famo_competition_worker.jobs;
 c famo_competitions.cycles;s jsonb;grant_key uuid;op text;outcome text:='progress';reason text;
 next_state text:='ready';next_time timestamptz:=clock_timestamp();failure_count integer:=0;
begin
 actor=famo_competition_worker.require_operator();
 if p_worker is null then raise exception 'competition_worker_id_required';end if;
 select * into j from famo_competition_worker.jobs
 where series_id=p_series and operator_id=actor and session_id=sid
 and state in('ready','waiting','retry') and next_at<=clock_timestamp()
 order by next_at,competition_id limit 1 for update skip locked;
 if not found then return jsonb_build_object('idle',true,'local_only',true);end if;
 begin
  if not exists(select 1 from famo_competition_ops.publications p where p.competition_id=j.competition_id and p.revision=j.publication_revision)
  then raise exception 'competition_worker_publication_conflict';end if;
  select * into strict c from famo_competitions.cycles where id=j.competition_id and series_id=p_series;
  if c.state in('settled','archived') then
   op='complete';next_state='complete';
  elsif c.state in('scheduled','active') and c.ends_at<=clock_timestamp() then
   op='freeze';perform famo_competition_ops.transition(p_series,c.id,'freeze');
  elsif c.state='scheduled' and c.starts_at<=clock_timestamp() then
   op='start';perform famo_competition_ops.transition(p_series,c.id,'start');
  elsif c.state in('scheduled','active') then
   op='wait';next_state='waiting';next_time=case when c.state='scheduled' then c.starts_at else c.ends_at end;
  elsif c.state='settlement_pending' then
   s=famo_competition_ops.status(p_series,c.id);
   if (s->>'expected_grants')::bigint>jsonb_array_length(s->'grants') then
    op='prepare';perform famo_competition_ops.prepare(p_series,c.id);
   else
    select (g->>'grant_id')::uuid into grant_key from jsonb_array_elements(s->'grants') g
     where g->>'state'<>'granted' order by g->>'grant_id' limit 1;
    if found then
     op='grant';perform famo_competition_ops.grant_reward(p_series,c.id,grant_key,gen_random_uuid());
    else
     op='finish';perform famo_competition_ops.transition(p_series,c.id,'finish');next_state='complete';
    end if;
   end if;
  else raise exception 'competition_worker_state_invalid';
  end if;
 exception
  when insufficient_privilege then raise;
  when lock_not_available or deadlock_detected then
   outcome='retry';reason='lock_contention';next_state='retry';failure_count=least(j.failures+1,20);
   next_time=clock_timestamp()+least(60,power(2,least(failure_count-1,6))) * interval '1 second';
  when others then
   -- No SQL text, target identity, entitlement or credentials in durable status/logs.
   failure_count=least(j.failures+1,20);
   if op='start' and sqlerrm='competition_activation_time_invalid' then
    outcome='retry';reason='lifecycle_changed';next_state='retry';next_time=clock_timestamp()+interval '1 second';
   else outcome='blocked';reason='operation_rejected';next_state='blocked';end if;
 end;
 perform famo_competition_worker.require_operator();
 update famo_competition_worker.jobs set state=next_state,next_at=next_time,failures=failure_count,
 last_operation=coalesce(op,'inspect'),last_reason=reason,updated_at=clock_timestamp() where competition_id=j.competition_id;
 if op is distinct from 'wait' or outcome<>'progress' then
  insert into famo_competition_worker.events(competition_id,worker_id,operation,outcome,reason)
  values(j.competition_id,p_worker,coalesce(op,'inspect'),outcome,reason);
 end if;
 return famo_competition_worker.projection(j.competition_id)||jsonb_build_object('idle',false,'operation',coalesce(op,'inspect'),'outcome',outcome);
end$$;
revoke all on all functions in schema famo_competition_worker from public,anon,authenticated,service_role,famo_competition_grant_host;
grant execute on function famo_competition_worker.require_operator(),famo_competition_worker.status(uuid,uuid),
 famo_competition_worker.enroll(uuid,uuid),famo_competition_worker.control(uuid,uuid,text),famo_competition_worker.step(uuid,uuid)
 to famo_competition_grant_host;


set local role postgres;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '049a88df04f53c5b551bd45c5cae789d' then raise exception 'competition_release_session_worker_postcondition_drift'; end if;
end $release_check$;
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then
 raise exception 'competition_release_local_only';end if;
end$$;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '049a88df04f53c5b551bd45c5cae789d' then raise exception 'competition_release_worker_predecessor_drift'; end if;
end $release_check$;
-- LOCAL candidate only: signed machine gateway, no client/database worker credential.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end$$;
create role famo_competition_machine_host nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
create schema famo_competition_machine;
revoke all on schema famo_competition_machine from public,anon,authenticated,service_role;
grant usage on schema famo_competition_machine to famo_competition_machine_host,famo_competition_grant_host;
create table famo_competition_machine.machines(
 id uuid primary key,key_id uuid not null unique,jwk jsonb not null,expires_at timestamptz not null,
 approved_by uuid not null,created_at timestamptz not null default clock_timestamp(),revoked_at timestamptz
);
create table famo_competition_machine.delegations(
 id uuid primary key,machine_id uuid not null references famo_competition_machine.machines,
 competition_id uuid not null references famo_competition_ops.publications,series_id uuid not null references famo_competitions.series,
 revision integer not null,coins_limit bigint not null,approved_by uuid not null,expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),revoked_at timestamptz
);
create index machine_delegation_principal on famo_competition_machine.delegations(machine_id);
create index machine_delegation_series on famo_competition_machine.delegations(series_id);
create unique index machine_active_cycle on famo_competition_machine.delegations(competition_id) where revoked_at is null;
create table famo_competition_machine.jobs(
 delegation_id uuid primary key references famo_competition_machine.delegations,
 state text not null default 'ready' check(state in('ready','waiting','retry','blocked','complete')),
 next_at timestamptz not null default clock_timestamp(),failures integer not null default 0,
 last_operation text,updated_at timestamptz not null default clock_timestamp()
);
create table famo_competition_machine.requests(
 machine_id uuid not null references famo_competition_machine.machines,jti uuid not null,
 delegation_id uuid not null references famo_competition_machine.delegations,
 fingerprint text not null,proof_exp timestamptz not null,result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),primary key(machine_id,jti)
);
create index machine_requests_delegation on famo_competition_machine.requests(delegation_id);
create table famo_competition_machine.contexts(
 pid integer not null,xid xid8 not null,machine_id uuid not null,delegation_id uuid not null,proof_exp timestamptz not null,
 operation text,grant_id uuid,primary key(pid,xid)
);
create table famo_competition_machine.events(
 id bigint generated always as identity primary key,machine_id uuid not null references famo_competition_machine.machines,
 delegation_id uuid references famo_competition_machine.delegations,approved_by uuid not null,
 operation text not null,outcome text not null,grant_id uuid,occurred_at timestamptz not null default clock_timestamp()
);
create index machine_events_principal on famo_competition_machine.events(machine_id);
create index machine_events_delegation on famo_competition_machine.events(delegation_id);
do $$declare t text;begin
 foreach t in array array['machines','delegations','jobs','requests','contexts','events'] loop
  execute format('alter table famo_competition_machine.%I enable row level security',t);
 end loop;
end$$;
revoke all on all tables in schema famo_competition_machine from public,anon,authenticated,service_role,famo_competition_machine_host,famo_competition_grant_host;
create trigger machine_request_immutable before update or delete on famo_competition_machine.requests
 for each row execute function famo_competitions.deny_history_change();
create trigger machine_event_immutable before update or delete on famo_competition_machine.events
 for each row execute function famo_competitions.deny_history_change();
create function famo_competition_machine.guard_registration() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' or to_jsonb(new)-'revoked_at' is distinct from to_jsonb(old)-'revoked_at'
 or old.revoked_at is not null or new.revoked_at is null
 then raise exception 'competition_machine_identity_immutable';end if;return new;
end$$;
create trigger machine_identity_immutable before update or delete on famo_competition_machine.machines
 for each row execute function famo_competition_machine.guard_registration();
create trigger machine_delegation_immutable before update or delete on famo_competition_machine.delegations
 for each row execute function famo_competition_machine.guard_registration();

-- Explicit actor lookup for DELEGATION only; does not modify or impersonate human Auth.
create function famo_competition_machine.approver_allowed(p_actor uuid) returns boolean
language sql volatile security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join auth.users a on a.id=p.id
 left join public.staff_user_permissions s on s.user_id=p.id left join public.admin_role_permissions r on r.role=p.staff_role
 where p.id=p_actor and a.deleted_at is null and not coalesce(p.is_blocked,false) and public.is_admin(p.id)
 and (a.banned_until is null or a.banned_until<=clock_timestamp())
 and not exists(select 1 from public.user_bans b where b.user_id=p.id and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp()))
 and coalesce(s.can_view_competitions,r.can_view_competitions,false)
 and coalesce(s.can_publish_competitions,r.can_publish_competitions,false)
 and coalesce(s.can_review_competition_results,r.can_review_competition_results,false))
$$;
create function famo_competition_machine.validate(p_machine uuid,p_delegation uuid,p_exp timestamptz) returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare d famo_competition_machine.delegations;m famo_competition_machine.machines;
begin
 if current_setting('transaction_isolation')<>'read committed' then raise insufficient_privilege;end if;
 select * into m from famo_competition_machine.machines where id=p_machine;
 select * into d from famo_competition_machine.delegations where id=p_delegation and machine_id=p_machine;
 if exists(select 1 from auth.users where id=p_machine) or m.id is null or d.id is null or m.revoked_at is not null or d.revoked_at is not null
 or m.expires_at<=clock_timestamp() or d.expires_at<=clock_timestamp() or p_exp is null or p_exp<=clock_timestamp()
 or not famo_competition_machine.approver_allowed(m.approved_by) or not famo_competition_machine.approver_allowed(d.approved_by)
 or not exists(select 1 from famo_competition_ops.publications p join famo_competition_rewards.budgets b using(competition_id)
 join famo_competitions.cycles c on c.id=p.competition_id
 where c.id=d.competition_id and c.series_id=d.series_id and p.revision=d.revision and b.coins_limit=d.coins_limit)
 then raise exception 'competition_machine_not_authorized' using errcode='42501';end if;
 return p_machine;
end$$;
create function famo_competition_machine.context_actor() returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare x famo_competition_machine.contexts;
begin
 select * into x from famo_competition_machine.contexts where pid=pg_backend_pid() and xid=pg_current_xact_id();
 if x.pid is null then
  if current_setting('role',true)='famo_competition_machine_host' then raise insufficient_privilege;end if;
  return null;
 end if;
 if current_setting('role',true)<>'famo_competition_machine_host' or auth.uid() is not null
 or coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')<>'{}'
 or coalesce(current_setting('request.jwt.claim.role',true),'')<>'' then raise insufficient_privilege;end if;
 return famo_competition_machine.validate(x.machine_id,x.delegation_id,x.proof_exp);
end$$;
create function famo_competition_machine.require_capability(p_cap text) returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid;
begin
 actor=famo_competition_machine.context_actor();
 if actor is not null and p_cap not in('can_view_competitions','can_publish_competitions','can_review_competition_results')
 then raise insufficient_privilege;end if;
 return actor;
end$$;
create function famo_competition_machine.vip_grant() returns famo_competition_rewards.grants
language plpgsql volatile security definer set search_path='' as $$
declare x famo_competition_machine.contexts;g famo_competition_rewards.grants;
begin
 if famo_competition_machine.context_actor() is null then raise insufficient_privilege;end if;
 select * into strict x from famo_competition_machine.contexts where pid=pg_backend_pid() and xid=pg_current_xact_id();
 select g0.* into g from famo_competition_rewards.grants g0 join famo_competition_machine.delegations d
 on d.competition_id=g0.competition_id where g0.id=x.grant_id and d.id=x.delegation_id;
 if x.operation<>'grant' or g.id is null or g.context->'reward'->>'kind'<>'vip'
 or g.context is distinct from famo_competition_rewards.frozen_context(g.competition_id,g.mode,g.user_id,g.rule_id,g.reward_ordinal)
 then raise insufficient_privilege;end if;return g;
end$$;
create function famo_competition_machine.allow_vip(p_user uuid,p_tier integer,p_days integer) returns void
language plpgsql volatile security definer set search_path='' as $$
declare g famo_competition_rewards.grants;p public.profiles;effective integer;
begin
 g=famo_competition_machine.vip_grant();
 select * into strict p from public.profiles where id=g.user_id;
 effective=(g.context->'reward'->>'tier')::integer;
 if p.is_vip and p.vip_until>transaction_timestamp() then effective=greatest(effective,p.vip_number);end if;
 if p_user is distinct from g.user_id or p_tier is distinct from effective or p_days is distinct from (g.context->'reward'->>'days')::integer
 then raise insufficient_privilege;end if;
end$$;
create function famo_competition_machine.allow_vip_change(p_old public.profiles,p_new public.profiles) returns void
language plpgsql volatile security definer set search_path='' as $$
declare g famo_competition_rewards.grants;effective integer;expected timestamptz;
begin
 g=famo_competition_machine.vip_grant();effective=(g.context->'reward'->>'tier')::integer;
 expected=transaction_timestamp();
 if p_old.is_vip and p_old.vip_until>expected then expected=p_old.vip_until;effective=greatest(effective,p_old.vip_number);end if;
 expected=expected+make_interval(days=>(g.context->'reward'->>'days')::integer);
 if p_old.id is distinct from g.user_id or p_new.id is distinct from g.user_id
 or p_new.is_vip is distinct from true or p_new.vip_number is distinct from effective
 or p_new.vip_until is distinct from expected or p_new.plan is distinct from p_old.plan
 then raise insufficient_privilege;end if;
end$$;

create function famo_competition_machine.register(p_id uuid,p_key uuid,p_jwk jsonb,p_exp timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;m famo_competition_machine.machines;
begin
 actor=famo_competition_worker.require_operator();
 if exists(select 1 from auth.users where id=p_id) or p_id is null or p_key is null or p_exp<=clock_timestamp() or p_exp>clock_timestamp()+interval '30 days'
 or p_exp is null or jsonb_typeof(p_jwk) is distinct from 'object' or p_jwk-array['kty','crv','x','y','alg']<>'{}'
 or p_jwk->>'kty' is distinct from 'EC' or p_jwk->>'crv' is distinct from 'P-256' or p_jwk->>'alg' is distinct from 'ES256'
 or coalesce(p_jwk->>'x','')!~'^[A-Za-z0-9_-]{43}$' or coalesce(p_jwk->>'y','')!~'^[A-Za-z0-9_-]{43}$'
 then raise exception 'competition_machine_registration_invalid';end if;
 insert into famo_competition_machine.machines(id,key_id,jwk,expires_at,approved_by) values(p_id,p_key,p_jwk,p_exp,actor) on conflict(id) do nothing;
 if found then insert into famo_competition_machine.events(machine_id,approved_by,operation,outcome) values(p_id,actor,'register','approved');end if;
 select * into strict m from famo_competition_machine.machines where id=p_id;
 if (m.key_id,m.jwk,m.expires_at,m.approved_by) is distinct from (p_key,p_jwk,p_exp,actor) or m.revoked_at is not null
 then raise exception 'competition_machine_identity_conflict' using errcode='40001';end if;
 perform famo_competition_worker.require_operator();return jsonb_build_object('machine_id',p_id,'local_only',true);
end$$;
create function famo_competition_machine.delegate(p_id uuid,p_machine uuid,p_series uuid,p_cycle uuid,p_exp timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;rev integer;budget bigint;m famo_competition_machine.machines;d famo_competition_machine.delegations;
begin
 actor=famo_competition_worker.require_operator();
 select * into strict m from famo_competition_machine.machines where id=p_machine for share;
 if p_id is null or p_exp is null or p_exp<=clock_timestamp() or p_exp>least(m.expires_at,clock_timestamp()+interval '30 days')
 or m.revoked_at is not null or not famo_competition_machine.approver_allowed(m.approved_by) then raise insufficient_privilege;end if;
 select p.revision,b.coins_limit into strict rev,budget from famo_competition_ops.publications p
 join famo_competition_rewards.budgets b using(competition_id) join famo_competitions.cycles c on c.id=p.competition_id
 where c.id=p_cycle and c.series_id=p_series;
 insert into famo_competition_machine.delegations(id,machine_id,competition_id,series_id,revision,coins_limit,approved_by,expires_at)
 values(p_id,p_machine,p_cycle,p_series,rev,budget,actor,p_exp) on conflict(id) do nothing;
 if found then
  insert into famo_competition_machine.jobs(delegation_id) values(p_id);
  insert into famo_competition_machine.events(machine_id,delegation_id,approved_by,operation,outcome) values(p_machine,p_id,actor,'delegate','approved');
 end if;
 select * into strict d from famo_competition_machine.delegations where id=p_id;
 if (d.machine_id,d.competition_id,d.series_id,d.revision,d.coins_limit,d.approved_by,d.expires_at)
 is distinct from (p_machine,p_cycle,p_series,rev,budget,actor,p_exp) or d.revoked_at is not null
 then raise exception 'competition_machine_delegation_conflict' using errcode='40001';end if;
 perform famo_competition_worker.require_operator();return jsonb_build_object('delegation_id',p_id,'local_only',true);
end$$;
create function famo_competition_machine.revoke(p_machine uuid,p_delegation uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;changed boolean;
begin
 actor=famo_competition_worker.require_operator();
 perform 1 from famo_competition_machine.machines where id=p_machine for update;if not found then raise no_data_found;end if;
 if p_delegation is null then
  update famo_competition_machine.machines set revoked_at=clock_timestamp() where id=p_machine and revoked_at is null;changed=found;
 else
  if not exists(select 1 from famo_competition_machine.delegations where id=p_delegation and machine_id=p_machine) then raise no_data_found;end if;
  update famo_competition_machine.delegations set revoked_at=clock_timestamp() where id=p_delegation and machine_id=p_machine and revoked_at is null;changed=found;
 end if;
 if changed then insert into famo_competition_machine.events(machine_id,delegation_id,approved_by,operation,outcome)
 values(p_machine,p_delegation,actor,'revoke','revoked');end if;
 perform famo_competition_worker.require_operator();return jsonb_build_object('revoked',true,'local_only',true);
end$$;
create function famo_competition_machine.key(p_id uuid,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m famo_competition_machine.machines;
begin
 select * into m from famo_competition_machine.machines where id=p_id and key_id=p_key;
 if m.id is null or m.revoked_at is not null or m.expires_at<=clock_timestamp() then raise insufficient_privilege;end if;
 return m.jwk;
end$$;
create function famo_competition_machine.seal(p_machine uuid,p_delegation uuid,p_exp timestamptz) returns void
language plpgsql volatile security definer set search_path='' as $$
declare actors uuid[];
begin
 perform 1 from famo_competition_machine.machines where id=p_machine for share;
 perform 1 from famo_competition_machine.delegations where id=p_delegation for share;
 select array[m.approved_by,d.approved_by] into actors from famo_competition_machine.machines m,
 famo_competition_machine.delegations d where m.id=p_machine and d.id=p_delegation;
 perform 1 from public.profiles where id=any(actors) order by id for share;
 perform 1 from auth.users where id=any(actors) order by id for share;
 perform 1 from public.staff_user_permissions where user_id=any(actors) order by user_id for share;
 perform 1 from public.admin_role_permissions where role in(select staff_role from public.profiles where id=any(actors)) order by role for share;
 perform famo_competition_machine.validate(p_machine,p_delegation,p_exp);
end$$;
create function famo_competition_machine.commit_check() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform famo_competition_machine.seal(new.machine_id,new.delegation_id,new.proof_exp);return new;
end$$;
create constraint trigger machine_request_commit_check after insert on famo_competition_machine.requests
 deferrable initially deferred for each row execute function famo_competition_machine.commit_check();

create function famo_competition_machine.step(p_machine uuid,p_jti uuid,p_fingerprint text,p_exp timestamptz,p_delegation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d famo_competition_machine.delegations;j famo_competition_machine.jobs;c famo_competitions.cycles;
 old famo_competition_machine.requests;s jsonb;answer jsonb;g uuid;op text:='inspect';outcome text:='progress';
 next_state text:='ready';next_time timestamptz:=clock_timestamp();failure_count integer:=0;
begin
 if current_setting('role',true)<>'famo_competition_machine_host' or auth.uid() is not null
 or p_jti is null or coalesce(p_fingerprint,'')!~'^[a-f0-9]{64}$' or p_exp>clock_timestamp()+interval '30 seconds'
 then raise insufficient_privilege;end if;
 perform famo_competition_machine.validate(p_machine,p_delegation,p_exp);
 -- Serializes only the same signed request, not all machine work.
 perform pg_advisory_xact_lock(hashtextextended(p_machine::text||p_jti::text,91324));
 select * into old from famo_competition_machine.requests where machine_id=p_machine and jti=p_jti;
 if found then
  if old.fingerprint<>p_fingerprint or old.delegation_id<>p_delegation then raise exception 'competition_machine_replay_conflict' using errcode='40001';end if;
  perform famo_competition_machine.seal(p_machine,p_delegation,p_exp);return old.result;
 end if;
 select * into strict d from famo_competition_machine.delegations where id=p_delegation;
 select * into j from famo_competition_machine.jobs where delegation_id=p_delegation for update skip locked;
 if not found then answer=jsonb_build_object('idle',true,'reason','busy','local_only',true);
 elsif j.state in('blocked','complete') or j.next_at>clock_timestamp() then
  answer=jsonb_build_object('idle',true,'state',j.state,'next_at',j.next_at,'local_only',true);
 else
  insert into famo_competition_machine.contexts(pid,xid,machine_id,delegation_id,proof_exp)
  values(pg_backend_pid(),pg_current_xact_id(),p_machine,p_delegation,p_exp);
  begin
   perform famo_competition_machine.context_actor();
   select * into strict c from famo_competitions.cycles where id=d.competition_id and series_id=d.series_id;
   if c.state in('settled','archived') then op='complete';next_state='complete';
   elsif c.state in('scheduled','active') and c.ends_at<=clock_timestamp() then op='freeze';
   elsif c.state='scheduled' and c.starts_at<=clock_timestamp() then op='start';
   elsif c.state in('scheduled','active') then op='wait';next_state='waiting';next_time=case when c.state='scheduled' then c.starts_at else c.ends_at end;
   elsif c.state='settlement_pending' then
    s=famo_competition_ops.status(d.series_id,c.id);
    if (s->>'expected_grants')::bigint>jsonb_array_length(s->'grants') then op='prepare';
    else
     select (v->>'grant_id')::uuid into g from jsonb_array_elements(s->'grants') v where v->>'state'<>'granted' order by v->>'grant_id' limit 1;
     if found then op='grant';else op='finish';next_state='complete';end if;
    end if;
   else raise exception 'competition_machine_cycle_invalid';end if;
   update famo_competition_machine.contexts set operation=op,grant_id=g where pid=pg_backend_pid() and xid=pg_current_xact_id();
   if op in('start','freeze','finish') then perform famo_competition_ops.transition(d.series_id,c.id,op);
   elsif op='prepare' then perform famo_competition_ops.prepare(d.series_id,c.id);
   elsif op='grant' then perform famo_competition_ops.grant_reward(d.series_id,c.id,g,gen_random_uuid());end if;
  exception
   when insufficient_privilege then raise;
   when lock_not_available or deadlock_detected then
    outcome='retry';next_state='retry';failure_count=least(j.failures+1,20);
    next_time=clock_timestamp()+least(60,power(2,least(failure_count-1,6)))*interval '1 second';
   when others then
    if op='start' and sqlerrm='competition_activation_time_invalid' then outcome='retry';next_state='retry';next_time=clock_timestamp()+interval '1 second';
    else outcome='blocked';next_state='blocked';end if;
  end;
  perform famo_competition_machine.context_actor();
  delete from famo_competition_machine.contexts where pid=pg_backend_pid() and xid=pg_current_xact_id();
  update famo_competition_machine.jobs set state=next_state,next_at=next_time,failures=failure_count,last_operation=op,updated_at=clock_timestamp() where delegation_id=p_delegation;
  insert into famo_competition_machine.events(machine_id,delegation_id,approved_by,operation,outcome,grant_id)
  values(p_machine,p_delegation,d.approved_by,op,outcome,g);
  answer=jsonb_build_object('idle',false,'state',next_state,'operation',op,'outcome',outcome,'next_at',next_time,'local_only',true);
 end if;
 perform famo_competition_machine.seal(p_machine,p_delegation,p_exp);
 insert into famo_competition_machine.requests(machine_id,jti,delegation_id,fingerprint,proof_exp,result)
 values(p_machine,p_jti,p_delegation,p_fingerprint,p_exp,answer);
 return answer;
end$$;
revoke all on all functions in schema famo_competition_machine from public,anon,authenticated,service_role,famo_competition_machine_host,famo_competition_grant_host;
grant execute on function famo_competition_machine.register(uuid,uuid,jsonb,timestamptz),
 famo_competition_machine.delegate(uuid,uuid,uuid,uuid,timestamptz),famo_competition_machine.revoke(uuid,uuid) to famo_competition_grant_host;
grant execute on function famo_competition_machine.key(uuid,uuid),
 famo_competition_machine.step(uuid,uuid,text,timestamptz,uuid) to famo_competition_machine_host;

CREATE OR REPLACE FUNCTION famo_competition_ops.require_access(p_capability text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();sid uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
 actor=famo_competition_machine.require_capability(p_capability);
 if actor is not null then return actor;end if;
 actor=auth.uid();
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'competition_operations_requires_read_committed';end if;
 if auth.role() is distinct from 'authenticated' or actor is null or sid is null or not exists(
  select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=sid and s.user_id=actor and a.deleted_at is null and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=clock_timestamp())
  and (s.not_after is null or s.not_after>clock_timestamp())
  and exists(select 1 from auth.refresh_tokens t where t.session_id=s.id and t.revoked=false)
  and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active
    and (b.banned_until is null or b.banned_until>clock_timestamp())))
 then raise exception 'competition_not_authorized' using errcode='42501';end if;
 perform famo_private.require_competition_permission('can_view_competitions');
 perform famo_private.require_competition_permission(p_capability);
 return actor;
end $function$
;
CREATE OR REPLACE FUNCTION famo_competition_rewards.require_authority()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); sid uuid;
begin
 actor=famo_competition_machine.context_actor();
 if actor is not null then return actor;end if;
 actor=auth.uid();
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'competition_reward_requires_read_committed';end if;
 if auth.role() is distinct from 'authenticated' or actor is null
 then raise exception 'competition_reward_not_authorized' using errcode='42501';end if;
 sid=nullif(auth.jwt()->>'session_id','')::uuid;
 if sid is null or not exists(
  select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=sid and s.user_id=actor and a.deleted_at is null and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=clock_timestamp())
  and (s.not_after is null or s.not_after>clock_timestamp())
  and exists(select 1 from auth.refresh_tokens t where t.session_id=s.id and t.revoked=false)
  and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active
    and (b.banned_until is null or b.banned_until>clock_timestamp())))
 or not coalesce(public.is_admin(actor),false)
 then raise exception 'competition_reward_not_authorized' using errcode='42501';end if;
 perform famo_private.require_competition_permission('can_review_competition_results');
 return actor;
end $function$
;
CREATE OR REPLACE FUNCTION public.activate_vip_plan(p_user_id uuid, p_tier integer, p_duration_days integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF current_setting('role',true)='famo_competition_machine_host' THEN
    PERFORM famo_competition_machine.allow_vip(p_user_id,p_tier,p_duration_days);
  ELSE
  IF auth.role() IS DISTINCT FROM 'service_role' AND
     (auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false)) THEN
    RAISE EXCEPTION 'online_activation_unavailable' USING ERRCODE = '42501';
  END IF;
  END IF;
  IF p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 4 OR p_duration_days IS NULL OR p_duration_days <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_activation';
  END IF;
  UPDATE public.profiles SET is_vip=true,vip_number=p_tier,
    vip_until=(CASE WHEN is_vip=true AND vip_until>now() THEN vip_until ELSE now() END)
      +make_interval(days=>p_duration_days) WHERE id=p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.guard_profile_vip_authority()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF current_setting('role',true)='famo_competition_machine_host' THEN
    IF TG_OP<>'UPDATE' THEN RAISE insufficient_privilege;END IF;
    PERFORM famo_competition_machine.allow_vip_change(OLD,NEW);
    RETURN NEW;
  END IF;
  IF (TG_OP = 'INSERT' AND (coalesce(NEW.is_vip,false) OR NEW.vip_number IS NOT NULL
      OR NEW.vip_until IS NOT NULL OR coalesce(NEW.plan,'free') <> 'free'))
    OR (TG_OP = 'UPDATE' AND (NEW.is_vip IS DISTINCT FROM OLD.is_vip
      OR NEW.vip_number IS DISTINCT FROM OLD.vip_number OR NEW.vip_until IS DISTINCT FROM OLD.vip_until
      OR NEW.plan IS DISTINCT FROM OLD.plan)) THEN
    IF auth.role() = 'service_role' OR (auth.uid() IS NULL AND current_setting('role',true) IN ('none','postgres','supabase_admin')) THEN
      RETURN NEW;
    END IF;
    IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN
      RAISE EXCEPTION 'vip_activation_requires_authorized_admin' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'e4568c96ae7169a7d53b090fd95b7d52' then raise exception 'competition_release_worker_postcondition_drift'; end if;
end $release_check$;

do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then
 raise exception 'competition_release_local_only';end if;
end$$;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'e4568c96ae7169a7d53b090fd95b7d52' then raise exception 'competition_release_boundary_predecessor_drift'; end if;
end $release_check$;
-- Preserve all existing role access, excluding the machine host. New roles require review.
grant usage on schema public to "anon";
grant usage on schema public to "authenticated";
grant usage on schema public to "authenticator";
grant usage on schema public to "cli_login_postgres";
grant usage on schema public to "competition_test";
grant usage on schema public to "dashboard_user";
grant usage on schema public to "famo_competition_grant_host";
grant usage on schema public to "pg_checkpoint";
grant usage on schema public to "pg_create_subscription";
grant usage on schema public to "pg_database_owner";
grant usage on schema public to "pg_execute_server_program";
grant usage on schema public to "pg_maintain";
grant usage on schema public to "pg_monitor";
grant usage on schema public to "pg_read_all_data";
grant usage on schema public to "pg_read_all_settings";
grant usage on schema public to "pg_read_all_stats";
grant usage on schema public to "pg_read_server_files";
grant usage on schema public to "pg_signal_backend";
grant usage on schema public to "pg_stat_scan_tables";
grant usage on schema public to "pg_use_reserved_connections";
grant usage on schema public to "pg_write_all_data";
grant usage on schema public to "pg_write_server_files";
grant usage on schema public to "pgbouncer";
grant usage on schema public to "postgres";
grant usage on schema public to "service_role";
grant usage on schema public to "supabase_admin";
grant usage on schema public to "supabase_auth_admin";
grant usage on schema public to "supabase_etl_admin";
grant usage on schema public to "supabase_functions_admin";
grant usage on schema public to "supabase_privileged_role";
grant usage on schema public to "supabase_read_only_user";
grant usage on schema public to "supabase_realtime_admin";
grant usage on schema public to "supabase_replication_admin";
grant usage on schema public to "supabase_storage_admin";
revoke usage on schema public from public;
create role famo_competition_gateway_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
grant famo_competition_machine_host to famo_competition_gateway_login with admin false, inherit false, set true;
alter role famo_competition_gateway_login set search_path=pg_catalog;
alter role famo_competition_gateway_login set statement_timeout='10s';
alter role famo_competition_gateway_login set lock_timeout='1s';
alter role famo_competition_gateway_login set idle_in_transaction_session_timeout='15s';

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '8f9a4c363d975644ad7bca5aa830d9eb' then raise exception 'competition_release_boundary_postcondition_drift'; end if;
end $release_check$;

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '8f9a4c363d975644ad7bca5aa830d9eb' then raise exception 'competition_release_complete_stack_postcondition_drift'; end if;
end $release_check$;

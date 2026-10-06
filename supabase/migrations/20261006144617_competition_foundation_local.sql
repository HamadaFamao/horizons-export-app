-- LOCAL candidate: Competition-owned storage and internal algorithms only.
-- No public RPC, cron job, Gift hook, Staff/VIP/Wallet change or client grant.
begin;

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
commit;

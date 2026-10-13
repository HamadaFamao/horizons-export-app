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

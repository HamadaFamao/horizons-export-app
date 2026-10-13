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

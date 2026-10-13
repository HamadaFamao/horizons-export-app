-- Manual trial completion. Existing Gift, Staff, Wallet and VIP functions remain unchanged.
create table famo_competitions.trial_stops(
 competition_id uuid primary key references famo_competitions.cycles,
 request_id uuid not null unique,actor_id uuid not null,
 decision text not null check(decision in('award','cancel')),request_context jsonb not null,
 stopped_at timestamptz not null,summary jsonb not null
);
create table famo_competitions.trial_awards(
 grant_id uuid primary key default gen_random_uuid(),competition_id uuid not null,
 mode text not null,user_id uuid not null,rule_id uuid not null references famo_competitions.reward_tiers,
 reward_ordinal integer not null,context jsonb not null,receipt jsonb not null,
 foreign key(competition_id,mode,user_id) references famo_competitions.accepted_results,
 unique(competition_id,mode,user_id,rule_id,reward_ordinal)
);
create index trial_awards_rule on famo_competitions.trial_awards(rule_id);
alter table famo_competitions.trial_stops enable row level security;
alter table famo_competitions.trial_awards enable row level security;
revoke all on famo_competitions.trial_stops,famo_competitions.trial_awards from public,anon,authenticated,service_role;
create trigger trial_stop_immutable before update or delete on famo_competitions.trial_stops for each row execute function famo_competitions.deny_history_change();
create trigger trial_award_immutable before update or delete on famo_competitions.trial_awards for each row execute function famo_competitions.deny_history_change();

create function famo_competitions.trial_stop_proof(p_id uuid,p_decision text) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from famo_competitions.trial_stops s join famo_competitions.acceptance_windows w on w.competition_id=s.competition_id
 where s.competition_id=p_id and s.decision=p_decision and w.closed_at=s.stopped_at
 and (s.summary->>'grant_count')::bigint=(select count(*) from famo_competitions.trial_awards a where a.competition_id=p_id))
$$;
revoke all on function famo_competitions.trial_stop_proof(uuid,text) from public,anon,authenticated,service_role;

create function public.competition_trial_stop(p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' set lock_timeout='3s' as $$
declare cid uuid;rid uuid;decision text;actor uuid;sid uuid;closed timestamptz;budget bigint;maximum bigint;spent bigint:=0;
 c famo_competitions.cycles;prior famo_competitions.trial_stops;r record;p public.profiles;after_p public.profiles;
 gid uuid;ctx jsonb;receipt jsonb;before_coins integer;after_coins integer;amount integer;effective integer;event_id bigint;
 grants_count integer:=0;winners integer:=0;summary jsonb;
begin
 perform famo_competition_admin.require_settings_access();actor=auth.uid();
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>2048
 or exists(select 1 from jsonb_object_keys(p_input) k where k not in('competitionId','requestId','expectedRevision','decision'))
 then raise exception 'competition_request_invalid' using errcode='22023';end if;
 cid=(p_input->>'competitionId')::uuid;rid=(p_input->>'requestId')::uuid;decision=p_input->>'decision';
 if cid is null or rid is null or decision is null or decision not in('award','cancel')
 or coalesce(p_input->>'expectedRevision','')!~'^[0-9]{1,9}$'
 then raise exception 'competition_request_invalid' using errcode='22023';end if;
 -- The existing VIP authority additionally requires an authorized Admin; never spoof service-role claims.
 if decision='award' and not coalesce(public.is_admin(actor),false)
 then raise exception 'competition_awards_require_authorized_admin' using errcode='42501';end if;
 select id into strict sid from famo_competitions.series where code='weekly_gift' for update;
 select * into prior from famo_competitions.trial_stops where competition_id=cid or request_id=rid;
 if found then
  if prior.competition_id<>cid or prior.request_id<>rid or prior.actor_id<>actor or prior.request_context is distinct from p_input
  then raise exception 'competition_stop_decision_conflict' using errcode='PT409';end if;
  insert into famo_competition_admin.settings_commit_checks default values;
  return jsonb_build_object('available',true,'user_id',actor,'competition_id',cid,'decision',prior.decision,'summary',prior.summary,'replayed',true);
 end if;
 -- Close the same acceptance gate used by trusted Gift completion.
 perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(cid));
 select * into c from famo_competitions.cycles where id=cid and series_id=sid and is_trial for update;
 if not found then raise exception 'competition_trial_not_found' using errcode='PT404';end if;
 if c.revision<>(p_input->>'expectedRevision')::integer then raise exception 'competition_revision_conflict' using errcode='PT409';end if;
 if c.state not in('active','scheduled','settlement_pending') then raise exception 'competition_state_invalid' using errcode='PT409';end if;
 if exists(select 1 from famo_competitions.acceptance_windows where competition_id=cid and closed_at is not null)
 then raise exception 'competition_already_closed' using errcode='PT409';end if;
 closed=clock_timestamp();
 if decision='award' then
  perform famo_competitions.require_staff_policy();
  -- Freeze eligibility and recipient entitlement under deterministic row locks.
  perform 1 from public.profiles p0 where p0.id in(
   select sender_id from famo_competitions.accepted_gift_entries where competition_id=cid
   union select recipient_id from famo_competitions.accepted_gift_entries where competition_id=cid) order by p0.id for update;
  insert into famo_competitions.accepted_results
   select cid,'sender',x.* from famo_competitions.accepted_ranking(cid,'sender') x
   union all select cid,'receiver',x.* from famo_competitions.accepted_ranking(cid,'receiver') x;
 end if;
 update famo_competitions.acceptance_windows set closed_at=closed where competition_id=cid;
 if decision='award' then
  select coins_budget into strict budget from famo_competitions.trial_publications where competition_id=cid;
  select coalesce(sum((t.rank_to::bigint-t.rank_from+1)*(x->>'amount')::bigint),0)
   into maximum from famo_competitions.reward_tiers t cross join lateral jsonb_array_elements(t.rewards) x
   where t.competition_id=cid and x->>'kind'='coins';
  if budget<>maximum then raise exception 'competition_reward_budget_conflict';end if;
  for r in select a.mode,a.user_id,a.rule_id,a.rank,a.score,a.last_accepted_at,n.ordinal::integer ordinal,n.reward
   from famo_competitions.accepted_results a join famo_competitions.reward_tiers t on t.id=a.rule_id and t.competition_id=a.competition_id and t.mode=a.mode
   cross join lateral jsonb_array_elements(t.rewards) with ordinality n(reward,ordinal)
   where a.competition_id=cid order by a.user_id,a.mode,n.ordinal
  loop
   if not staff_fairness_lab.non_level_competitive_eligible(r.user_id,r.last_accepted_at)
   then raise exception 'competition_reward_recipient_ineligible' using errcode='42501';end if;
   select * into strict p from public.profiles where id=r.user_id for update;
   perform 1 from auth.users where id=r.user_id and deleted_at is null for share;
   if not found then raise exception 'competition_reward_recipient_unavailable';end if;
   gid=gen_random_uuid();
   ctx=jsonb_build_object('competition_id',cid,'mode',r.mode,'user_id',r.user_id,'rule_id',r.rule_id,'reward_ordinal',r.ordinal,
    'rank',r.rank::text,'score',r.score::text,'closed_at',closed,'reward',r.reward,'contract_version','gift_acceptance_v1');
   if r.reward->>'kind'='coins' then
    amount=(r.reward->>'amount')::integer;
    if amount<=0 or spent+amount>budget then raise exception 'competition_reward_budget_exhausted';end if;
    perform public.ensure_wallet(r.user_id);
    select coins into strict before_coins from public.wallets where user_id=r.user_id for update;
    perform public.add_reward(r.user_id,amount,0,'competition_reward',jsonb_build_object('competition_id',cid,'grant_id',gid,'coins',amount,'funding','system_promotional'));
    select coins into strict after_coins from public.wallets where user_id=r.user_id;
    if after_coins::bigint<>before_coins::bigint+amount then raise exception 'competition_reward_coins_postcondition_failed';end if;
    insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
     values(r.user_id,'competition_reward',amount,'Weekly Gift Championship reward',jsonb_build_object('competition_id',cid,'grant_id',gid,'funding','system_promotional','actor_id',actor)) returning id into event_id;
    spent=spent+amount;
    receipt=jsonb_build_object('kind','coins','coins',amount,'before_coins',before_coins,'after_coins',after_coins,'wallet_event_id',event_id::text);
   elsif r.reward->>'kind'='vip' then
    if (p.vip_until is not null and not isfinite(p.vip_until))
     or (coalesce(p.is_vip,false) and (p.vip_number is null or p.vip_number not between 1 and 4 or p.vip_until is null))
     or (not coalesce(p.is_vip,false) and p.vip_until>transaction_timestamp())
    then raise exception 'competition_reward_entitlement_inconsistent';end if;
    effective=(r.reward->>'tier')::integer;
    if p.is_vip and p.vip_until>transaction_timestamp() then effective=greatest(p.vip_number,effective);end if;
    perform public.activate_vip_plan(r.user_id,effective,(r.reward->>'days')::integer);
    select * into strict after_p from public.profiles where id=r.user_id;
    if after_p.vip_number<>effective or not after_p.is_vip or after_p.vip_until is null or after_p.vip_until<p.vip_until
    then raise exception 'competition_reward_vip_postcondition_failed';end if;
    receipt=jsonb_build_object('kind','vip','effective_tier',effective,'before_expiry',p.vip_until,'after_expiry',after_p.vip_until);
   else raise exception 'competition_reward_adapter_unavailable';end if;
   insert into famo_competitions.trial_awards(grant_id,competition_id,mode,user_id,rule_id,reward_ordinal,context,receipt)
    values(gid,cid,r.mode,r.user_id,r.rule_id,r.ordinal,ctx,receipt||jsonb_build_object('actor_id',actor,'granted_at',clock_timestamp()));
   grants_count=grants_count+1;
  end loop;
  select count(*) into winners from famo_competitions.accepted_results where competition_id=cid and rule_id is not null;
 end if;
 summary=jsonb_build_object('grant_count',grants_count,'winner_count',winners,'coins_granted',spent::text,'coins_budget',coalesce(budget,0)::text,'rewards_granted',decision='award','stopped_at',closed,'completed_at',case when decision='award' then clock_timestamp() else null end);
 insert into famo_competitions.trial_stops(competition_id,request_id,actor_id,decision,request_context,stopped_at,summary) values(cid,rid,actor,decision,p_input,closed,summary);
 if decision='cancel' then
  update famo_competitions.cycles set state='cancelled',cancellation_reason='trial_cancelled_without_rewards' where id=cid;
 else
  if c.state<>'settlement_pending' then update famo_competitions.cycles set state='settlement_pending' where id=cid;end if;
  update famo_competitions.cycles set state='settled' where id=cid;
 end if;
 -- Locks/rechecks current Staff/Auth authority before the transaction may commit.
 perform famo_competition_admin.require_settings_access(true);
 if decision='award' and not coalesce(public.is_admin(actor),false) then raise exception 'competition_awards_require_authorized_admin' using errcode='42501';end if;
 insert into famo_competition_admin.settings_commit_checks default values;
 return jsonb_build_object('available',true,'user_id',actor,'competition_id',cid,'decision',decision,'summary',summary,'replayed',false);
exception when serialization_failure or deadlock_detected or lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$$;
revoke all on function public.competition_trial_stop(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.competition_trial_stop(jsonb) to authenticated;
notify pgrst,'reload schema';

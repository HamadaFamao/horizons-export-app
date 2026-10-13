-- Manual trial stop. Existing Gift/Wallet/VIP/Staff authority unchanged.
set local lock_timeout='3s';
do $preflight$ begin
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='add_reward' and pg_get_function_identity_arguments(p.oid)=$args$p_user_id uuid, p_coins_delta integer, p_gems_delta integer, p_type text, p_meta jsonb$args$ and md5(pg_get_functiondef(p.oid))='7b709e31586c869f6199440af86a4e54' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,service_role=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: add_reward';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='ensure_wallet' and pg_get_function_identity_arguments(p.oid)=$args$p_user_id uuid$args$ and md5(pg_get_functiondef(p.oid))='8f281a59be2957f7fa0b0b7989c8737c' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,service_role=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: ensure_wallet';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='activate_vip_plan' and pg_get_function_identity_arguments(p.oid)=$args$p_user_id uuid, p_tier integer, p_duration_days integer$args$ and md5(pg_get_functiondef(p.oid))='615e8c863102d2baec1a2a15b613fc50' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: activate_vip_plan';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='is_admin' and pg_get_function_identity_arguments(p.oid)=$args$p_user_id uuid$args$ and md5(pg_get_functiondef(p.oid))='a931003c853b421403c38c712b0656b3' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: is_admin';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='guard_profile_vip_authority' and pg_get_function_identity_arguments(p.oid)=$args$$args$ and md5(pg_get_functiondef(p.oid))='1a650cc3fce7f2a8b80bc62d9c79b9da' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,service_role=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: guard_profile_vip_authority';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='guard_cycle' and pg_get_function_identity_arguments(p.oid)=$args$$args$ and md5(pg_get_functiondef(p.oid))='8ad9866ef1504bb084399acfec0422a0' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: guard_cycle';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='competition_public_read' and pg_get_function_identity_arguments(p.oid)=$args$p_op text, p_input jsonb$args$ and md5(pg_get_functiondef(p.oid))='c6d12e92003a07f2528ec55bc7980c8a' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: competition_public_read';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='competition_trial_admin' and pg_get_function_identity_arguments(p.oid)=$args$p_op text, p_input jsonb$args$ and md5(pg_get_functiondef(p.oid))='c86c13d3293bea551ba355718bd4d89d' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,authenticated=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: competition_trial_admin';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='competition_admin_settings' and pg_get_function_identity_arguments(p.oid)=$args$p_op text, p_input jsonb$args$ and md5(pg_get_functiondef(p.oid))='1ef8ba65653c18b2e6690919ffdd6d73' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres,authenticated=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: competition_admin_settings';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='public_cycle' and pg_get_function_identity_arguments(p.oid)=$args$p_id uuid$args$ and md5(pg_get_functiondef(p.oid))='66a512811a70b47a5bd05d5a8626ebf1' and pg_get_userbyid(p.proowner)='postgres' and (select array_agg(x order by x) from unnest(p.proacl::text[]) x) is not distinct from (select array_agg(x order by x) from unnest('{postgres=X/postgres}'::text[]) x)) then raise exception 'competition_stop_predecessor_drift: public_cycle';end if;
end $preflight$;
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
     and c.cancellation_reason is null and new.cancellation_reason is null and not (c.is_trial and c.state='settled')
     and tstzrange(c.starts_at,c.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')) then
  raise exception 'competition_cycle_overlap'; end if;
 if tg_op='UPDATE' then
  if new.is_trial is distinct from old.is_trial then raise exception 'competition_trial_identity_immutable';end if;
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
    if not new.is_trial then raise exception 'competition_authority_not_integrated';end if;
    perform famo_competitions.require_trial_publication(new.id); end if;
   if new.state='active' and not(clock_timestamp()>=new.starts_at and clock_timestamp()<new.ends_at) then
    raise exception 'competition_activation_time_invalid'; end if;
   if new.state='settlement_pending' and clock_timestamp()<new.ends_at and not (new.is_trial and famo_competitions.trial_stop_proof(new.id,'award')) then
    raise exception 'competition_not_ended'; end if;
   if new.state='settled' and not (new.is_trial and famo_competitions.trial_stop_proof(new.id,'award')) then raise exception 'competition_grant_adapter_not_implemented'; end if;
   if new.state='cancelled' then
    if new.is_trial then perform famo_competition_admin.require_settings_access();
 if not famo_competitions.trial_stop_proof(new.id,'cancel') then raise exception 'competition_stop_decision_required';end if;
      if new.cancellation_reason is distinct from 'trial_cancelled_without_rewards' then raise exception 'competition_trial_cancel_required';end if;
    end if;
    if not new.is_trial and (old.state not in ('draft','scheduled') or (old.state='scheduled' and clock_timestamp()>=old.starts_at)) then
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
CREATE OR REPLACE FUNCTION public.competition_public_read(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '2s'
AS $function$
declare actor uuid;cid uuid;mode text;cycle jsonb;board jsonb;result jsonb;
begin
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>1024 then raise exception 'competition_request_invalid' using errcode='22023';end if;
 if auth.role()='authenticated' then actor=famo_competitions.require_viewer();end if;
 if p_op='list' then
  if p_input<>'{}' then raise exception 'competition_request_invalid' using errcode='22023';end if;
  select jsonb_build_object('competitions',coalesce(jsonb_agg(x.value order by x.starts_at desc),'[]'))
  into result from (select famo_competitions.public_cycle(c.id) value,c.starts_at from famo_competitions.cycles c
   join famo_competitions.trial_publications t on t.competition_id=c.id where c.state<>'draft' order by c.starts_at desc limit 200)x;
 elsif p_op in('detail','leaderboard') then
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('competitionId','mode')) or p_input->>'competitionId' is null then raise exception 'competition_request_invalid' using errcode='22023';end if;
  cid=(p_input->>'competitionId')::uuid;cycle=famo_competitions.public_cycle(cid);
  if cycle is null then raise exception 'competition_not_found' using errcode='PT404';end if;
  if p_op='detail' then result=jsonb_build_object('competition',cycle,'reward_catalog','[]'::jsonb);
  else
   if actor is null then raise exception 'competition_session_invalid' using errcode='28000';end if;
   mode=p_input->>'mode';
   if mode is null or mode not in('sender','receiver') or cycle->>'state'='cancelled' then raise exception 'competition_board_unavailable' using errcode='PT404';end if;
   board=famo_competitions.accepted_leaderboard(cid,mode,actor);
   result=board||jsonb_build_object('competition',cycle,'state',cycle->>'state','rewards_granted',cycle->'rewards_granted','rewards_completed_at',cycle->'rewards_completed_at',
    'rows',coalesce((select jsonb_agg(jsonb_build_object('user_id',r->>'user_id','rank',r->>'rank','score',r->>'score','rule_id',r->>'rule_id','last_accepted_at',r->>'last_accepted_at') order by (r->>'rank')::bigint) from jsonb_array_elements(board->'rows') r),'[]'),
    'my_entry',case when board->'my_entry'='null'::jsonb then null else jsonb_build_object('user_id',board->'my_entry'->>'user_id','rank',board->'my_entry'->>'rank','score',board->'my_entry'->>'score','rule_id',board->'my_entry'->>'rule_id','last_accepted_at',board->'my_entry'->>'last_accepted_at') end);
  end if;
 else raise exception 'competition_request_invalid' using errcode='22023';end if;
 if actor is not null then perform famo_competitions.require_viewer();end if;
 return result||jsonb_build_object('available',true,'user_id',actor,'server_time',clock_timestamp());
exception when serialization_failure or deadlock_detected or lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$function$
;
CREATE OR REPLACE FUNCTION public.competition_trial_admin(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '3s'
AS $function$
declare sid uuid; cid uuid; key_id uuid; gift bigint; expected integer; budget bigint; maximum bigint;
 settings famo_competitions.weekly_defaults; g public.gift_catalog; c famo_competitions.cycles;
 previous famo_competitions.trial_publications; cfg jsonb; ctx jsonb; sample timestamptz; monday date; result jsonb;
begin
 perform famo_competition_admin.require_settings_access();
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096 then raise exception 'competition_request_invalid' using errcode='22023';end if;
 select id into strict sid from famo_competitions.series where code='weekly_gift' for update;
 if p_op='start' then
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('requestId','giftId','expectedRevision','coinsBudget'))
   or p_input->>'requestId' is null or (p_input->>'giftId')!~'^[1-9][0-9]{0,15}$'
   or (p_input->>'expectedRevision')!~'^[0-9]{1,9}$' or (p_input->>'coinsBudget')!~'^[0-9]{1,12}$'
  then raise exception 'competition_request_invalid' using errcode='22023';end if;
  key_id=(p_input->>'requestId')::uuid; gift=(p_input->>'giftId')::bigint;
  expected=(p_input->>'expectedRevision')::integer;budget=(p_input->>'coinsBudget')::bigint;
  if gift is null or expected is null or budget is null then raise exception 'competition_request_invalid' using errcode='22023';end if;
  select * into previous from famo_competitions.trial_publications where request_id=key_id;
  if found then
   if previous.actor_id<>auth.uid() or previous.context->'request' is distinct from (p_input-'requestId')
   then raise exception 'competition_request_conflict' using errcode='PT409';end if;
   cid=previous.competition_id;
  else
   select * into strict settings from famo_competitions.weekly_defaults where series_id=sid for share;
   if settings.revision<>expected or settings.configuration is null then raise exception 'competition_defaults_changed' using errcode='PT409';end if;
   cfg=settings.configuration;
   select * into g from public.gift_catalog where id=gift and is_active for share;
   if not found or not exists(select 1 from famo_competitions.gift_pool where series_id=sid and gift_id=gift and enabled)
   then raise exception 'competition_gift_unavailable' using errcode='22023';end if;
   if exists(select 1 from jsonb_array_elements(cfg->'reward_tiers') t cross join lateral jsonb_array_elements(t->'rewards') r where r->>'kind' not in('coins','vip'))
   then raise exception 'competition_trial_reward_unavailable' using errcode='22023';end if;
   select coalesce(sum(((t->>'rank_to')::bigint-(t->>'rank_from')::bigint+1)*(r->>'amount')::bigint),0)
   into maximum from jsonb_array_elements(cfg->'reward_tiers') t cross join lateral jsonb_array_elements(t->'rewards') r where r->>'kind'='coins';
   if budget<>maximum then raise exception 'competition_exact_budget_required' using errcode='22023';end if;
   sample=clock_timestamp();monday=date_trunc('week',sample at time zone 'Europe/Oslo')::date;
   insert into famo_competitions.cycles(series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot,banner,eligibility_text,leaderboard_display_limit,is_trial)
   values(sid,monday,cfg->>'title','Europe/Oslo',sample,(monday+7+time '00:00') at time zone 'Europe/Oslo',gift,
   jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url,'cost',g.cost),
   cfg->'banner',cfg->>'eligibility_text',(cfg->>'leaderboard_display_limit')::integer,true) returning id into cid;
   insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards)
    select cid,t.mode,t.rank_from,t.rank_to,t.rewards from jsonb_to_recordset(cfg->'reward_tiers') t(mode text,rank_from integer,rank_to integer,rewards jsonb) order by mode,rank_from;
   select coalesce(jsonb_agg(jsonb_build_object('mode',t.mode,'rank_from',t.rank_from,'rank_to',t.rank_to,'rewards',t.rewards) order by t.mode,t.rank_from),'[]')
   into ctx from famo_competitions.reward_tiers t where t.competition_id=cid;
   insert into famo_competitions.trial_publications(request_id,actor_id,context,competition_id,coins_budget)
    values(key_id,auth.uid(),jsonb_build_object('request',p_input-'requestId','tiers',ctx),cid,budget);
   insert into famo_competitions.acceptance_windows(competition_id) values(cid);
   update famo_competitions.cycles set state='scheduled' where id=cid;
   update famo_competitions.cycles set state='active' where id=cid;
  end if;
 elsif p_op='cancel' then
 raise exception 'competition_manual_stop_required' using errcode='PT409';
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('competitionId','expectedRevision')) or p_input->>'competitionId' is null
  then raise exception 'competition_request_invalid' using errcode='22023';end if;
  cid=(p_input->>'competitionId')::uuid;
  -- Same gate as successful acceptance: no Gift can acquire attribution after cancellation commits.
  perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(cid));
  select * into c from famo_competitions.cycles where id=cid and series_id=sid and is_trial for update;
  if not found then raise exception 'competition_trial_not_found' using errcode='PT404';end if;
  if c.state<>'cancelled' then
   if c.revision is distinct from (p_input->>'expectedRevision')::integer then raise exception 'competition_revision_conflict' using errcode='PT409';end if;
   if c.state not in('active','scheduled','settlement_pending') then raise exception 'competition_state_invalid' using errcode='22023';end if;
   update famo_competitions.acceptance_windows set closed_at=clock_timestamp() where competition_id=cid and closed_at is null;
   update famo_competitions.cycles set state='cancelled',cancellation_reason='trial_cancelled_without_rewards' where id=cid;
  end if;
 else raise exception 'competition_request_invalid' using errcode='22023';
 end if;
 result=jsonb_build_object('available',true,'user_id',auth.uid(),'competition_id',cid,'draft',famo_competition_admin.cycle(sid,cid)||jsonb_build_object('contract_version','gift_acceptance_v1','gift_pool',famo_competition_admin.pool(sid)));
 insert into famo_competition_admin.settings_commit_checks default values;
 return result;
exception when serialization_failure or deadlock_detected then raise sqlstate 'PT409' using message='competition_conflict_reload';
 when lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$function$
;
CREATE OR REPLACE FUNCTION public.competition_admin_settings(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '1s'
AS $function$
declare sid uuid;cid uuid;result jsonb;permissions jsonb:=jsonb_build_object(
 'can_view_competitions',true,'can_manage_competitions',true,'can_publish_competitions',false,'can_review_competition_results',false);
begin
 perform famo_competition_admin.require_settings_access();
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if p_op is null or p_op not in('permissions','workspace','defaults','drafts','save')
 or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>256000
 then raise exception 'competition_request_invalid' using errcode='22023';end if;
 select id into strict sid from famo_competitions.series where code='weekly_gift';
 if p_op='permissions' then
  if p_input<>'{}' then raise exception 'competition_request_invalid' using errcode='22023';end if;
  result=jsonb_build_object('user_id',auth.uid(),'session_id',(current_setting('request.jwt.claims')::jsonb)->>'session_id','permissions',permissions);
 elsif p_op='workspace' then
  if p_input<>'{}' then raise exception 'competition_request_invalid' using errcode='22023';end if;
  select jsonb_build_object('available',true,'user_id',auth.uid(),'server_time',clock_timestamp(),
   'can_edit_drafts',true,'permissions',permissions,'series',to_jsonb(s),'contract_version','gift_acceptance_v1',
   'operations_available',false,'settings_only',false,'trial_operations_available',true,'trial_awards_available',coalesce(public.is_admin(auth.uid()),false),'weekly_settings',(select to_jsonb(d)-'updated_by' from famo_competitions.weekly_defaults d where d.series_id=s.id),
   'gift_pool',famo_competition_admin.pool(s.id),'reward_catalog',famo_competition_admin.reward_catalog(),
   'gift_catalog',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url,'cost',g.cost,'is_active',g.is_active) order by g.id) from public.gift_catalog g),'[]'),
   'competitions',coalesce((select jsonb_agg(famo_competition_admin.cycle(s.id,c.id)||jsonb_build_object('contract_version','gift_acceptance_v1') order by c.starts_at desc,c.id) from famo_competitions.cycles c where c.series_id=s.id),'[]'))
   into result from famo_competitions.series s where s.id=sid;
 elsif p_op='defaults' then
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('configuration','gift_pool','expectedRevision','expectedPool')) then raise exception 'competition_request_invalid' using errcode='22023';end if;
  result=famo_competition_admin.save_defaults(auth.uid(),sid,p_input)-'updated_by';
 elsif p_op='drafts' then
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('cycleDate','overrideId'))
  or coalesce(p_input->>'cycleDate','')!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'competition_request_invalid' using errcode='22023';end if;
  cid=famo_competitions.create_cycle(sid,(p_input->>'cycleDate')::date,(p_input->>'overrideId')::bigint);
  result=jsonb_build_object('draft',famo_competition_admin.cycle(sid,cid)||jsonb_build_object('contract_version','gift_acceptance_v1','gift_pool',famo_competition_admin.pool(sid)));
 else
  if exists(select 1 from jsonb_object_keys(p_input) k where k not in('draft','expectedRevision','expectedPool')) then raise exception 'competition_request_invalid' using errcode='22023';end if;
  result=famo_competition_admin.save(sid,p_input);
  result=jsonb_set(result,'{draft,contract_version}','"gift_acceptance_v1"');
 end if;
 -- The deferred check runs before PostgREST commits or returns success.
 insert into famo_competition_admin.settings_commit_checks default values;
 return result;
exception
 when serialization_failure or deadlock_detected then raise sqlstate 'PT409' using message='competition_conflict_reload';
 when lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$function$
;
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',c.id,'series_id',c.series_id,'competition_type','weekly_gift','title',c.title,
 'cycle_date',c.cycle_date,'timezone',c.timezone,'starts_at',c.starts_at,'ends_at',c.ends_at,'revision',c.revision,
 'state',case when c.state='active' and c.ends_at<=statement_timestamp() then 'settlement_pending' else c.state end,
 'featured_gift_id',c.featured_gift_id::text,'gift_snapshot',c.gift_snapshot,'banner',c.banner,'is_trial',c.is_trial,
 'eligibility_text',c.eligibility_text,'leaderboard_display_limit',c.leaderboard_display_limit,
 'cancellation_reason',c.cancellation_reason,'contract_version','gift_acceptance_v1','closed_at',w.closed_at,
 'rewards_granted',c.state='settled','rewards_completed_at',(select s.summary->'completed_at' from famo_competitions.trial_stops s where s.competition_id=c.id and s.decision='award'),'stop_decision',(select s.decision from famo_competitions.trial_stops s where s.competition_id=c.id),'reward_tiers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'mode',t.mode,'rank_from',t.rank_from,'rank_to',t.rank_to,'rewards',t.rewards) order by t.mode,t.rank_from) from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'))
 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 join famo_competitions.trial_publications t on t.competition_id=c.id
 where c.id=p_id and c.state<>'draft'
$function$
;
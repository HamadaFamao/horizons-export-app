-- Scoped Championship trial activation. No Staff/VIP/Wallet authority replacement, no reward grant execution.
set local lock_timeout='3s';
do $preflight$ begin
 if current_user<>'postgres' then raise exception 'competition_installer_required';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_private' and p.proname='legacy_gift_request' and pg_get_function_identity_arguments(p.oid)=$args$p_request_id uuid, p_operation text, p_payload jsonb$args$ and md5(pg_get_functiondef(p.oid))='5d94e9a5a33f55cfffde24b878f04204' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_private.legacy_gift_request';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='send_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_sender uuid, p_receiver uuid, p_gift_id bigint, p_message text$args$ and md5(pg_get_functiondef(p.oid))='01eb9209258bf3e7d170bfcd018f6552' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.send_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='send_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_sender_id uuid, p_receiver_id uuid, p_gift_type text, p_coins_spent integer$args$ and md5(pg_get_functiondef(p.oid))='d25c4534acdcb4dbaaa13a37b44e5e62' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.send_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='send_gift_secure' and pg_get_function_identity_arguments(p.oid)=$args$p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid$args$ and md5(pg_get_functiondef(p.oid))='f6b14bb56639efeb7bee1b095cdc7282' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.send_gift_secure';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='send_post_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_post_id bigint, p_gift_id bigint$args$ and md5(pg_get_functiondef(p.oid))='91a4d01a403f0a8b0aa500ae2adae34a' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.send_post_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='send_profile_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_receiver_id uuid, p_gift_id bigint, p_message text$args$ and md5(pg_get_functiondef(p.oid))='5ad9919af2d422876be49d822422987c' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.send_profile_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_private' and p.proname='settle_stage_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text, p_broadcast_id uuid, p_channel_id uuid$args$ and md5(pg_get_functiondef(p.oid))='d781a5c2275c1eff3af57f5c72cafa11' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_private.settle_stage_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='use_bag_gift' and pg_get_function_identity_arguments(p.oid)=$args$p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid$args$ and md5(pg_get_functiondef(p.oid))='a46c8e037a5a641d663c5c4994343223' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres,service_role=X/postgres}') then raise exception 'competition_predecessor_drift: public.use_bag_gift';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='guard_cycle' and pg_get_function_identity_arguments(p.oid)=$args$$args$ and md5(pg_get_functiondef(p.oid))='c3908de3bf93037dfb1e70bd7766dfc9' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_competitions.guard_cycle';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='create_cycle' and pg_get_function_identity_arguments(p.oid)=$args$p_series uuid, p_cycle_date date, p_override bigint$args$ and md5(pg_get_functiondef(p.oid))='f37040ff7cea057e910d593631206738' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_competitions.create_cycle';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='create_cycle_before_defaults' and pg_get_function_identity_arguments(p.oid)=$args$p_series uuid, p_cycle_date date, p_override bigint$args$ and md5(pg_get_functiondef(p.oid))='4eaf85ef6934412a5252ef58ff5774d1' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_competitions.create_cycle_before_defaults';end if;
if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_competitions' and p.proname='guard_weekly_calendar' and pg_get_function_identity_arguments(p.oid)=$args$$args$ and md5(pg_get_functiondef(p.oid))='7b8da4a5ef614b8e2354ad04b72fa05a' and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text is not distinct from '{postgres=X/postgres}') then raise exception 'competition_predecessor_drift: famo_competitions.guard_weekly_calendar';end if;
 if to_regnamespace('famo_gift_acceptance') is not null then raise exception 'competition_acceptance_already_installed';end if;
end $preflight$;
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
create function famo_competitions.require_staff_policy() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from pg_namespace where nspname='staff_fairness_lab' and nspowner='postgres'::regrole)
 or exists(select 1 from (values ('staff_fields','691f819b668fe03e288f71898d596447'),('track_staff_period','2adc8cd230c4c1521a71e39ec8623478'),('non_level_competitive_eligible','cba7e146099c01c88a420a0bf0c27659'),('gift_competitive_eligible','3df188df3a0b6ac2e1bb313c70db9528')) expected(name,hash)
 left join pg_namespace n on n.nspname='staff_fairness_lab'
 left join pg_proc p on p.pronamespace=n.oid and p.proname=expected.name
 where p.oid is null or p.proowner<>'postgres'::regrole or p.prokind<>'f' or p.proconfig is distinct from array['search_path=""']::text[] or p.prosecdef<>(expected.name='track_staff_period') or md5(replace(p.prosrc,chr(13),''))<>expected.hash)
 then raise exception 'competition_staff_policy_unavailable' using errcode='55000';end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='staff_fairness_lab' and c.relname='staff_periods' and c.relowner='postgres'::regrole and c.relrowsecurity)
 or not exists(select 1 from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace
 where t.tgrelid='public.profiles'::regclass and t.tgname='staff_fairness_history' and t.tgenabled in('O','A')
 and n.nspname='staff_fairness_lab' and p.proname='track_staff_period')
 then raise exception 'competition_staff_policy_unavailable' using errcode='55000';end if;
end$$;

create or replace function famo_competitions.accepted_ranking(p_id uuid,p_mode text)
returns table(user_id uuid,score bigint,rank bigint,last_accepted_at timestamptz,rule_id uuid)
language plpgsql stable set search_path='' as $$
begin
 if p_mode not in('sender','receiver') or p_mode is null then raise exception 'competition_mode_invalid';end if;
 perform famo_competitions.require_staff_policy();
 return query with totals as(
 select case when p_mode='sender' then e.sender_id else e.recipient_id end participant,
 sum(e.quantity)::bigint units,max(e.accepted_at) reached
 from famo_competitions.accepted_gift_entries e where e.competition_id=p_id
 and staff_fairness_lab.gift_competitive_eligible(e.sender_id,e.recipient_id,e.accepted_at) group by 1
 ),ranked as(select *,row_number() over(order by units desc,reached,participant) position from totals)
 select r.participant,r.units,r.position,r.reached,t.id from ranked r left join famo_competitions.reward_tiers t
 on t.competition_id=p_id and t.mode=p_mode and r.position between t.rank_from and t.rank_to order by r.position;
end$$;

alter function famo_competitions.freeze_accepted(uuid) rename to freeze_before_staff;
create function famo_competitions.freeze_accepted(p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
begin
 perform famo_competitions.require_staff_policy();
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'competition_freeze_requires_read_committed';end if;
 perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_id));
 perform 1 from public.profiles p where p.id in (
 select sender_id from famo_competitions.accepted_gift_entries where competition_id=p_id
 union select recipient_id from famo_competitions.accepted_gift_entries where competition_id=p_id) order by p.id for share;
 return famo_competitions.freeze_before_staff(p_id);
end$$;


-- Trial lifecycle. Standard weekly launch remains paused. No reward execution capability.
alter table famo_competitions.cycles add column is_trial boolean not null default false;
alter table famo_competitions.cycles drop constraint cycles_series_id_cycle_date_key;
create unique index competition_regular_week on famo_competitions.cycles(series_id,cycle_date) where not is_trial;

create table famo_competitions.trial_publications(
 request_id uuid primary key,actor_id uuid not null,context jsonb not null,
 competition_id uuid not null unique references famo_competitions.cycles,
 coins_budget bigint not null check(coins_budget>=0),
 published_at timestamptz not null default clock_timestamp()
);
alter table famo_competitions.trial_publications enable row level security;
revoke all on famo_competitions.trial_publications from public,anon,authenticated,service_role;
create trigger trial_publication_immutable before update or delete on famo_competitions.trial_publications
 for each row execute function famo_competitions.deny_history_change();

create function famo_competitions.require_trial_publication(p_id uuid) returns void language plpgsql set search_path='' as $$
begin
 perform famo_competition_admin.require_settings_access();
 perform famo_competitions.require_staff_policy();
 if not exists(select 1 from famo_competitions.trial_publications t
 join famo_competitions.cycles c on c.id=t.competition_id join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.id=p_id and c.is_trial and c.state='draft' and w.closed_at is null
 and c.ends_at>clock_timestamp() and t.context->'tiers'=(select coalesce(jsonb_agg(jsonb_build_object('mode',x.mode,'rank_from',x.rank_from,'rank_to',x.rank_to,'rewards',x.rewards) order by x.mode,x.rank_from),'[]')
 from famo_competitions.reward_tiers x where x.competition_id=c.id))
 then raise exception 'competition_trial_publication_required' using errcode='42501';end if;
end$$;

create function public.competition_trial_admin(p_op text,p_input jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path='' set lock_timeout='3s' as $$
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
end$$;

-- Public discovery projects frozen, published content only. Board access uses a live Auth session.
create function famo_competitions.require_viewer() returns uuid language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=auth.uid();claims jsonb:=auth.jwt();sid uuid;
begin
 if auth.role() is distinct from 'authenticated' or actor is null or claims->>'session_id' is null or claims->>'exp' is null
 or to_timestamp((claims->>'exp')::double precision)<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 sid=(claims->>'session_id')::uuid;
 perform 1 from public.profiles where id=actor for share;
 perform 1 from auth.users where id=actor for share;
 perform 1 from auth.sessions where id=sid for share;
 perform 1 from auth.refresh_tokens where session_id=sid and not revoked order by id for share;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
 where s.id=sid and s.user_id=actor and (s.not_after is null or s.not_after>clock_timestamp()) and a.deleted_at is null
 and (a.banned_until is null or a.banned_until<=clock_timestamp()) and not coalesce(p.is_blocked,false)
 and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)
 and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp())))
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 return actor;
end$$;
create function famo_competitions.public_cycle(p_id uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'series_id',c.series_id,'competition_type','weekly_gift','title',c.title,
 'cycle_date',c.cycle_date,'timezone',c.timezone,'starts_at',c.starts_at,'ends_at',c.ends_at,'revision',c.revision,
 'state',case when c.state='active' and c.ends_at<=statement_timestamp() then 'settlement_pending' else c.state end,
 'featured_gift_id',c.featured_gift_id::text,'gift_snapshot',c.gift_snapshot,'banner',c.banner,'is_trial',c.is_trial,
 'eligibility_text',c.eligibility_text,'leaderboard_display_limit',c.leaderboard_display_limit,
 'cancellation_reason',c.cancellation_reason,'contract_version','gift_acceptance_v1','closed_at',w.closed_at,
 'rewards_granted',false,'reward_tiers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'mode',t.mode,'rank_from',t.rank_from,'rank_to',t.rank_to,'rewards',t.rewards) order by t.mode,t.rank_from) from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'))
 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 join famo_competitions.trial_publications t on t.competition_id=c.id
 where c.id=p_id and c.state<>'draft'
$$;
create function public.competition_public_read(p_op text,p_input jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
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
   result=board||jsonb_build_object('competition',cycle,'state',cycle->>'state',
    'rows',coalesce((select jsonb_agg(jsonb_build_object('user_id',r->>'user_id','rank',r->>'rank','score',r->>'score','rule_id',r->>'rule_id','last_accepted_at',r->>'last_accepted_at') order by (r->>'rank')::bigint) from jsonb_array_elements(board->'rows') r),'[]'),
    'my_entry',case when board->'my_entry'='null'::jsonb then null else jsonb_build_object('user_id',board->'my_entry'->>'user_id','rank',board->'my_entry'->>'rank','score',board->'my_entry'->>'score','rule_id',board->'my_entry'->>'rule_id','last_accepted_at',board->'my_entry'->>'last_accepted_at') end);
  end if;
 else raise exception 'competition_request_invalid' using errcode='22023';end if;
 if actor is not null then perform famo_competitions.require_viewer();end if;
 return result||jsonb_build_object('available',true,'user_id',actor,'server_time',clock_timestamp());
exception when serialization_failure or deadlock_detected or lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$$;

revoke all on function famo_competitions.require_trial_publication(uuid),famo_competitions.require_viewer(),famo_competitions.public_cycle(uuid) from public,anon,authenticated,service_role;
revoke all on function public.competition_trial_admin(text,jsonb),public.competition_public_read(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.competition_trial_admin(text,jsonb) to authenticated;
grant execute on function public.competition_public_read(text,jsonb) to anon,authenticated;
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
     and c.cancellation_reason is null and new.cancellation_reason is null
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
   if new.state='settlement_pending' and clock_timestamp()<new.ends_at then
    raise exception 'competition_not_ended'; end if;
   if new.state='settled' then raise exception 'competition_grant_adapter_not_implemented'; end if;
   if new.state='cancelled' then
    if new.is_trial then perform famo_competition_admin.require_settings_access();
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
CREATE OR REPLACE FUNCTION famo_competitions.create_cycle(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare settings famo_competitions.weekly_defaults;cid uuid;existed boolean;
begin
 perform 1 from famo_competitions.series where id=p_series for update;
 -- A first draft must inherit the launch lock even before defaults are saved.
 if not exists(select 1 from famo_competitions.weekly_defaults where series_id=p_series)
 and not exists(select 1 from famo_competitions.cycles where series_id=p_series) then
  update famo_competitions.series set timezone='Europe/Oslo',week_day=1,start_local='00:00' where id=p_series;
  insert into famo_competitions.weekly_defaults(series_id) values(p_series);
 end if;
 select * into settings from famo_competitions.weekly_defaults where series_id=p_series;
 if found then
  if p_cycle_date is null or extract(isodow from p_cycle_date)<>1 then raise exception 'competition_oslo_week_required';end if;
  if not exists(select 1 from famo_competitions.series where id=p_series and timezone='Europe/Oslo' and week_day=1 and start_local=time '00:00') then raise exception 'competition_oslo_week_required';end if;
 end if;
 existed=exists(select 1 from famo_competitions.cycles where series_id=p_series and not is_trial and cycle_date=p_cycle_date);
 cid=famo_competitions.create_cycle_before_defaults(p_series,p_cycle_date,p_override);
 if not existed and settings.configuration is not null then
  -- Snapshot into the new draft only; replay never re-applies a later template.
  update famo_competitions.cycles set title=settings.configuration->>'title',banner=settings.configuration->'banner',
   eligibility_text=settings.configuration->>'eligibility_text',leaderboard_display_limit=(settings.configuration->>'leaderboard_display_limit')::integer where id=cid;
  delete from famo_competitions.reward_tiers where competition_id=cid;
  insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards)
  select cid,t.mode,t.rank_from,t.rank_to,t.rewards from jsonb_to_recordset(settings.configuration->'reward_tiers') t(mode text,rank_from integer,rank_to integer,rewards jsonb) order by mode,rank_from;
 end if;
 return cid;
end$function$
;
CREATE OR REPLACE FUNCTION famo_competitions.create_cycle_before_defaults(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s famo_competitions.series; existing famo_competitions.cycles; chosen public.gift_catalog;
 previous_gift bigint; previous_order integer; first_at timestamptz; last_at timestamptz; cid uuid;
begin
 select * into strict s from famo_competitions.series where id=p_series for update;
 if p_cycle_date is null or extract(dow from p_cycle_date)::integer<>s.week_day then
  raise exception 'competition_week_anchor_invalid'; end if;
 select * into existing from famo_competitions.cycles where series_id=p_series and not is_trial and cycle_date=p_cycle_date;
 if found then
  if p_override is not null and p_override<>existing.featured_gift_id then raise exception 'competition_cycle_request_conflict'; end if;
  return existing.id;
 end if;
 first_at=(p_cycle_date+s.start_local) at time zone s.timezone;
 last_at=(p_cycle_date+7+s.start_local) at time zone s.timezone;
 select featured_gift_id into previous_gift from famo_competitions.cycles
 where series_id=p_series and not is_trial and starts_at<first_at and state<>'cancelled' order by starts_at desc limit 1;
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
end $function$
;
CREATE OR REPLACE FUNCTION famo_competitions.guard_weekly_calendar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.is_trial then
  if new.timezone<>'Europe/Oslo' or new.ends_at is distinct from (new.cycle_date+7+time '00:00') at time zone 'Europe/Oslo' or new.starts_at<(new.cycle_date+time '00:00') at time zone 'Europe/Oslo' then raise exception 'competition_trial_calendar_invalid';end if;
  if tg_op='UPDATE' and new.defaults_revision is distinct from old.defaults_revision then raise exception 'competition_defaults_origin_immutable';end if;
  return new;
 end if;
 if exists(select 1 from famo_competitions.weekly_defaults where series_id=new.series_id) then
  if new.timezone<>'Europe/Oslo' or extract(isodow from new.cycle_date)<>1
  or new.starts_at is distinct from (new.cycle_date+time '00:00') at time zone 'Europe/Oslo'
  or new.ends_at is distinct from (new.cycle_date+7+time '00:00') at time zone 'Europe/Oslo'
  then raise exception 'competition_oslo_week_required';end if;
  if new.state in('scheduled','active') and not (select launch_enabled from famo_competitions.weekly_defaults where series_id=new.series_id)
  then raise exception 'competition_launch_paused';end if;
  if tg_op='UPDATE' and new.defaults_revision is distinct from old.defaults_revision then raise exception 'competition_defaults_origin_immutable';end if;
 end if;
 return new;
end$function$
;
revoke all on function famo_competitions.require_staff_policy(),famo_competitions.freeze_before_staff(uuid) from public,anon,authenticated,service_role;
do $preflight$ begin if md5(pg_get_functiondef('public.competition_admin_settings(text,jsonb)'::regprocedure))<>'03d34aed69fb0407b2f28a71e89e3f51' then raise exception 'competition_settings_predecessor_drift';end if;end $preflight$;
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
   'operations_available',false,'settings_only',false,'trial_operations_available',true,'weekly_settings',(select to_jsonb(d)-'updated_by' from famo_competitions.weekly_defaults d where d.series_id=s.id),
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
notify pgrst,'reload schema';

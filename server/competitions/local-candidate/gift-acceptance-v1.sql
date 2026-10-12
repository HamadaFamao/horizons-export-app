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

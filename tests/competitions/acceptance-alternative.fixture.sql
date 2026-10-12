-- EXPERIMENT ONLY: logical accepted_at, NOT canonical successful-settlement settled_at.
-- Loaded only into the disposable loopback fixture. No Famo objects, grants or SECURITY DEFINER.
create schema acceptance_experiment;
create table acceptance_experiment.cycles (
  id integer generated always as identity primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  closed boolean not null default false,
  frozen_at timestamptz,
  results jsonb,
  check (isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at),
  check ((closed and frozen_at is not null and results is not null)
    or (not closed and frozen_at is null and results is null))
);
create table acceptance_experiment.requests (
  request_key text primary key,
  id uuid not null default gen_random_uuid() unique,
  cycle_id integer not null references acceptance_experiment.cycles,
  gift_id text not null,
  sender_id text not null,
  receiver_id text not null,
  quantities integer[] not null check (cardinality(quantities)>0),
  source_xid xid8 not null default pg_current_xact_id()
);
create table acceptance_experiment.units (
  id uuid primary key default gen_random_uuid(),
  request_key text not null references acceptance_experiment.requests,
  ordinal integer not null,
  quantity integer not null check (quantity>0),
  unique(request_key,ordinal)
);
create table acceptance_experiment.acceptances (
  request_key text primary key references acceptance_experiment.requests,
  accepted_at timestamptz not null check (isfinite(accepted_at)),
  reason text not null check (reason in ('eligible','before_start','at_or_after_end','closed')),
  eligible boolean generated always as (reason='eligible') stored
);
create function acceptance_experiment.immutable_fact() returns trigger language plpgsql as $$
begin raise exception 'IMMUTABLE_EXPERIMENT_FACT'; end $$;
create trigger requests_immutable before update or delete on acceptance_experiment.requests
  for each row execute function acceptance_experiment.immutable_fact();
create trigger units_immutable before update or delete on acceptance_experiment.units
  for each row execute function acceptance_experiment.immutable_fact();
create trigger acceptances_immutable before update or delete on acceptance_experiment.acceptances
  for each row execute function acceptance_experiment.immutable_fact();

create function acceptance_experiment.cycle_guard() returns trigger language plpgsql as $$
begin
  if old.closed or (new.id,new.starts_at,new.ends_at) is distinct from
    (old.id,old.starts_at,old.ends_at) then raise exception 'IMMUTABLE_CYCLE_CONTEXT'; end if;
  return new;
end $$;
create trigger cycle_guard before update on acceptance_experiment.cycles
  for each row execute function acceptance_experiment.cycle_guard();

-- This trigger enforces fixture atomicity, not Famo authorization.
create function acceptance_experiment.require_acceptance() returns trigger language plpgsql as $$
begin
  if not exists(select 1 from acceptance_experiment.acceptances where request_key=new.request_key)
    then raise exception 'MISSING_ATOMIC_ACCEPTANCE'; end if;
  return null;
end $$;
create constraint trigger complete_request after insert on acceptance_experiment.requests
  deferrable initially deferred for each row execute function acceptance_experiment.require_acceptance();

create function acceptance_experiment.stage(
  p_key text,p_cycle integer,p_gift text,p_sender text,p_receiver text,p_quantities integer[]
) returns uuid language plpgsql volatile as $$
declare r acceptance_experiment.requests; inserted integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'READ_COMMITTED_REQUIRED'; end if;
  if p_quantities is null or cardinality(p_quantities)=0 or array_ndims(p_quantities)<>1
    or array_lower(p_quantities,1)<>1 or exists(select 1 from unnest(p_quantities) q where q is null or q<=0)
    then raise exception 'INVALID_QUANTITY'; end if;
  insert into acceptance_experiment.requests(request_key,cycle_id,gift_id,sender_id,receiver_id,quantities)
    values(p_key,p_cycle,p_gift,p_sender,p_receiver,p_quantities) on conflict do nothing;
  get diagnostics inserted = row_count;
  select * into strict r from acceptance_experiment.requests where request_key=p_key;
  if (r.cycle_id,r.gift_id,r.sender_id,r.receiver_id,r.quantities) is distinct from
    (p_cycle,p_gift,p_sender,p_receiver,p_quantities) then raise exception 'REQUEST_CONTEXT_CONFLICT'; end if;
  if inserted=1 then
    insert into acceptance_experiment.units(request_key,ordinal,quantity)
      select p_key,n::integer,q from unnest(p_quantities) with ordinality as x(q,n);
  end if;
  return r.id;
end $$;

create function acceptance_experiment.accept(p_key text)
returns table(settlement_id uuid,accepted_at text,eligible boolean,reason text)
language plpgsql volatile as $$
declare r acceptance_experiment.requests; c acceptance_experiment.cycles; sampled timestamptz; why text;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'READ_COMMITTED_REQUIRED'; end if;
  select * into strict r from acceptance_experiment.requests where request_key=p_key;
  if not exists(select 1 from acceptance_experiment.acceptances a where a.request_key=p_key) then
    -- Gifts share a per-cycle lock. Only finalization requests its exclusive counterpart.
    -- The transaction holds this lock through COMMIT/ROLLBACK, not merely through this function.
    perform pg_advisory_xact_lock_shared(741206,r.cycle_id);
    -- VOLATILE / READ COMMITTED: this read is after lock acquisition, with a fresh snapshot.
    select * into strict c from acceptance_experiment.cycles where id=r.cycle_id;
    if (select array_agg(u.quantity order by u.ordinal) from acceptance_experiment.units u
        where u.request_key=p_key) is distinct from r.quantities then raise exception 'UNIT_CONTEXT_CONFLICT'; end if;
    sampled := clock_timestamp();
    why := case when c.closed then 'closed' when sampled<c.starts_at then 'before_start'
      when sampled>=c.ends_at then 'at_or_after_end' else 'eligible' end;
    insert into acceptance_experiment.acceptances(request_key,accepted_at,reason) values(p_key,sampled,why);
  end if;
  return query select r.id,a.accepted_at::text,a.eligible,a.reason
    from acceptance_experiment.acceptances a where a.request_key=p_key;
end $$;

create function acceptance_experiment.rebuild(p_cycle integer) returns jsonb
language sql stable as $$
  with scores as (
    select mode.board,mode.user_id,sum(u.quantity)::bigint quantity
    from acceptance_experiment.requests r
    join acceptance_experiment.acceptances a using(request_key)
    join acceptance_experiment.units u using(request_key)
    cross join lateral (values ('sender',r.sender_id),('receiver',r.receiver_id)) mode(board,user_id)
    where r.cycle_id=p_cycle and a.eligible
    group by mode.board,mode.user_id
  ), ranked as (
    select *,row_number() over(partition by board order by quantity desc,user_id) as rank from scores
  )
  select coalesce(jsonb_agg(to_jsonb(ranked) order by board,rank),'[]'::jsonb) from ranked
$$;

create function acceptance_experiment.freeze(p_cycle integer)
returns table(frozen_at text,results jsonb) language plpgsql volatile as $$
declare c acceptance_experiment.cycles; sampled timestamptz; snapshot jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'READ_COMMITTED_REQUIRED'; end if;
  perform pg_advisory_xact_lock(741206,p_cycle);
  -- Never reuse a pre-wait REPEATABLE READ snapshot here.
  select * into strict c from acceptance_experiment.cycles where id=p_cycle;
  if not c.closed then
    sampled := clock_timestamp();
    if sampled<c.ends_at then raise exception 'COMPETITION_NOT_ENDED'; end if;
    select acceptance_experiment.rebuild(p_cycle) into snapshot;
    update acceptance_experiment.cycles set closed=true,frozen_at=sampled,results=snapshot where id=p_cycle
      returning * into c;
  end if;
  return query select c.frozen_at::text,c.results;
end $$;

-- After the sample, source-unit shape is sealed even within the still-open fixture transaction.
create function acceptance_experiment.sealed_units() returns trigger language plpgsql as $$
begin
  if exists(select 1 from acceptance_experiment.acceptances where request_key=new.request_key)
    then raise exception 'SOURCE_ALREADY_ACCEPTED'; end if;
  return new;
end $$;
create trigger units_sealed before insert on acceptance_experiment.units
  for each row execute function acceptance_experiment.sealed_units();

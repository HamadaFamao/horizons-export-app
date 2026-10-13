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

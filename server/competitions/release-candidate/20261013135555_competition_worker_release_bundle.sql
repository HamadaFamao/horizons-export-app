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

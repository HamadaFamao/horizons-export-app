-- QA-only Live PK. Separate from Voice Room PK and its historical records.
begin;
set local lock_timeout='5s';
create table famo_private.live_pk_config(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into famo_private.live_pk_config values(true,false);
create table famo_private.live_pk_preferences(host_id uuid primary key references public.profiles(id),accept_challenges boolean not null default false);
create table famo_private.live_pk_sessions(
 id uuid primary key default gen_random_uuid(), state text not null check(state in('invited','setup','countdown','battle','result','cancelled')),
 invited_by uuid not null references public.profiles(id),duration_seconds int not null check(duration_seconds in(60,180,300)),
 created_at timestamptz not null default clock_timestamp(),invite_until timestamptz not null default clock_timestamp()+interval '30 seconds',
 setup_until timestamptz,starts_at timestamptz,ends_at timestamptz,closed_at timestamptz,
 revision bigint not null default 1,result jsonb,reason text,
 check((starts_at is null and ends_at is null) or ends_at=starts_at+make_interval(secs=>duration_seconds)),
 check((state in('result','cancelled'))=(result is not null))
);
create table famo_private.live_pk_sides(
 pk_id uuid not null references famo_private.live_pk_sessions(id),side text not null check(side in('A','B')),
 broadcast_id uuid not null references famo_private.broadcasts(id),host_id uuid not null references public.profiles(id),
 ready boolean not null default false,unavailable_since timestamptz,
 primary key(pk_id,side),unique(pk_id,broadcast_id),unique(pk_id,host_id)
);
create index live_pk_sides_broadcast on famo_private.live_pk_sides(broadcast_id,pk_id);
create table famo_private.live_pk_reservations(broadcast_id uuid primary key references famo_private.broadcasts(id),pk_id uuid not null references famo_private.live_pk_sessions(id));
create index live_pk_reservations_session on famo_private.live_pk_reservations(pk_id);
create table famo_private.live_pk_queue(broadcast_id uuid primary key references famo_private.broadcasts(id),host_id uuid not null unique references public.profiles(id),duration_seconds int not null check(duration_seconds in(60,180,300)),expires_at timestamptz not null);
create table famo_private.live_pk_commands(actor_id uuid not null references public.profiles(id),request_id uuid not null,command text not null,payload jsonb not null,response jsonb not null,created_at timestamptz not null default clock_timestamp(),primary key(actor_id,request_id));
create index live_pk_commands_recent on famo_private.live_pk_commands(actor_id,created_at);
create table famo_private.live_pk_gifts(
 pk_id uuid not null references famo_private.live_pk_sessions(id),sent_gift_id bigint not null references public.sent_gifts(id),
 side text not null, sender_id uuid not null references public.profiles(id),coins_spent bigint not null check(coins_spent>=0),
 accepted_at timestamptz not null,primary key(pk_id,sent_gift_id),foreign key(pk_id,side) references famo_private.live_pk_sides(pk_id,side)
);
create index live_pk_gifts_supporters on famo_private.live_pk_gifts(pk_id,side,sender_id);
create index live_pk_sessions_expiry on famo_private.live_pk_sessions(state,ends_at) where state not in('result','cancelled');
-- No client table authority, including through inherited default privileges.
do $$declare t text;begin
 foreach t in array array['live_pk_config','live_pk_preferences','live_pk_sessions','live_pk_sides','live_pk_reservations','live_pk_queue','live_pk_commands','live_pk_gifts'] loop
 execute format('alter table famo_private.%I enable row level security',t);
 execute format('revoke all on famo_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end$$;

create function famo_private.live_pk_enabled(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from famo_private.live_pk_config where singleton),false) and famo_private.broadcast_qa_allowed(a);
$$;
create function famo_private.live_pk_eligible(a uuid,b famo_private.broadcasts,require_connected boolean default true) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(famo_private.live_pk_enabled(a) and b.qa_test and b.visibility='public' and b.state in('live','reconnecting')
 and famo_private.broadcast_allowed(a,b) and famo_private.broadcast_allowed(b.host_id,b)
 and (not require_connected or (b.state='live' and b.host_connected and not b.host_away and b.observed_at>clock_timestamp()-interval '30 seconds')),false);
$$;
create function famo_private.live_pk_access(a uuid,p uuid,require_connected boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select famo_private.live_pk_enabled(a) and (select count(*)=2 and bool_and(famo_private.live_pk_eligible(a,b,require_connected))
 from famo_private.live_pk_sides s join famo_private.broadcasts b on b.id=s.broadcast_id where s.pk_id=p);
$$;
create function famo_private.live_pk_finish(p uuid,outcome text,why text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions; scores jsonb; ca bigint;cb bigint; r jsonb;
begin
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found then raise exception 'pk_unavailable';end if;
 if s.result is not null then return s.result;end if;
 if outcome not in('result','cancelled') then raise exception 'pk_invalid';end if;
 if outcome='result' and (s.ends_at is null or clock_timestamp()<s.ends_at) then raise exception 'pk_not_finished';end if;
 select coalesce(sum(coins_spent) filter(where side='A'),0),coalesce(sum(coins_spent) filter(where side='B'),0) into ca,cb from famo_private.live_pk_gifts where pk_id=p;
 select jsonb_agg(jsonb_build_object('side',t.side,'host_id',t.host_id,'broadcast_id',t.broadcast_id,'score',case when t.side='A' then ca else cb end,'supporters',
 coalesce((select jsonb_agg(to_jsonb(x) order by x.contribution desc,x.sender_id) from (select sender_id,sum(coins_spent) contribution from famo_private.live_pk_gifts where pk_id=p and side=t.side group by sender_id)x),'[]'::jsonb)) order by t.side)
 into scores from famo_private.live_pk_sides t where t.pk_id=p;
 r=jsonb_build_object('version',1,'pk_id',p,'outcome',outcome,'reason',why,'winner',case when outcome='cancelled' then null when ca=cb then 'tie' when ca>cb then 'A' else 'B' end,'sides',scores,'starts_at',s.starts_at,'ends_at',s.ends_at,'finished_at',clock_timestamp());
 update famo_private.live_pk_sessions set state=outcome,reason=why,result=r,closed_at=clock_timestamp(),revision=revision+1 where id=p;
 delete from famo_private.live_pk_reservations where pk_id=p;
 delete from famo_private.live_pk_queue where broadcast_id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p);
 return r;
end$$;
create function famo_private.live_pk_immutable() returns trigger language plpgsql set search_path='' as $$
begin if old.result is not null and new is distinct from old then raise exception 'pk_result_immutable';end if;return new;end$$;
create trigger live_pk_result_immutable before update on famo_private.live_pk_sessions for each row execute function famo_private.live_pk_immutable();

-- One PK transaction ordering lock for six-account QA; all PK commands, scoring,
-- and expiry take it before broadcast/session/wallet locks. No ordinary Live path
-- acquires this lock or changes its behavior.
create function famo_private.live_pk_advance(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;b record; t timestamptz=clock_timestamp();lost boolean=false; deadline timestamptz;
begin
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found or s.result is not null then return;end if;
 if exists(select 1 from famo_private.live_pk_sides q join famo_private.broadcasts closed_b on closed_b.id=q.broadcast_id where q.pk_id=p and closed_b.state='ended' and (s.ends_at is null or coalesce(closed_b.ended_at,t)<s.ends_at)) then
 perform famo_private.live_pk_finish(p,'cancelled','broadcast_closed');return;end if;
 -- Expired recovery grace wins over a later battle deadline, even with late cron.
 select min(unavailable_since+interval '30 seconds') into deadline from famo_private.live_pk_sides where pk_id=p;
 if deadline is not null and deadline<=t and (s.ends_at is null or deadline<s.ends_at) then perform famo_private.live_pk_finish(p,'cancelled','recovery_expired');return;end if;
 if s.ends_at is not null and s.ends_at<=t then perform famo_private.live_pk_finish(p,'result','time');return;end if;
 for b in select x.*,q.side,q.unavailable_since from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p loop
  if b.state='ended' then perform famo_private.live_pk_finish(p,'cancelled','broadcast_closed');return;end if;
  if not famo_private.live_pk_access(b.host_id,p,false) then perform famo_private.live_pk_finish(p,'cancelled','access_revoked');return;end if;
  if not b.host_connected or b.host_away or b.observed_at is null or b.observed_at<t-interval '30 seconds' then
   lost=true;
   update famo_private.live_pk_sides set unavailable_since=coalesce(unavailable_since,t),ready=false where pk_id=p and side=b.side;
  else update famo_private.live_pk_sides set unavailable_since=null where pk_id=p and side=b.side;end if;
 end loop;
 if not (select enabled from famo_private.live_pk_config where singleton) then perform famo_private.live_pk_finish(p,'cancelled','disabled');return;end if;
 if s.state='invited' and (s.invite_until<=t or exists(select 1 from famo_private.live_pk_sides q left join famo_private.live_pk_preferences pr on pr.host_id=q.host_id where q.pk_id=p and not coalesce(pr.accept_challenges,false))) then
 perform famo_private.live_pk_finish(p,'cancelled','invitation_expired');return;end if;
 if s.state in('setup','countdown') and s.setup_until<=t then perform famo_private.live_pk_finish(p,'cancelled','setup_expired');return;end if;
 if s.state='countdown' and lost and t<s.starts_at then
 update famo_private.live_pk_sessions set state='setup',starts_at=null,ends_at=null,revision=revision+1 where id=p;
 update famo_private.live_pk_sides set ready=false where pk_id=p;
 elsif s.state='countdown' and t>=s.starts_at then update famo_private.live_pk_sessions set state='battle',revision=revision+1 where id=p;end if;
end$$;
create function famo_private.live_pk_expire() returns int language plpgsql security definer set search_path='' as $$
declare p uuid;n int=0;begin
 if not pg_try_advisory_xact_lock(7220922,1) then return 0;end if;
 delete from famo_private.live_pk_queue where expires_at<=clock_timestamp();
 for p in select id from famo_private.live_pk_sessions where result is null order by created_at limit 100 loop perform famo_private.live_pk_advance(p);n=n+1;end loop;
 return n;
end$$;
-- Revoke default PUBLIC function execution explicitly.
revoke all on function famo_private.live_pk_enabled(uuid),famo_private.live_pk_eligible(uuid,famo_private.broadcasts,boolean),famo_private.live_pk_access(uuid,uuid,boolean),famo_private.live_pk_finish(uuid,text,text),famo_private.live_pk_immutable(),famo_private.live_pk_advance(uuid),famo_private.live_pk_expire() from public,anon,authenticated,service_role;
select cron.schedule('famo-live-pk-expiry','10 seconds','select famo_private.live_pk_expire();');
do $$begin if (select count(*) from cron.job where jobname='famo-live-pk-expiry')<>1 then raise exception 'duplicate_live_pk_schedule';end if;end$$;
commit;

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

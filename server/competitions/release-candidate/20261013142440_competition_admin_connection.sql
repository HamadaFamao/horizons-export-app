-- LOCAL ONLY; installed after the exact complete Competition gateway predecessor.
-- No new modification of Gift, VIP, Staff, Auth, operations or worker function bodies.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end$$;
create role famo_competition_admin_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
alter role famo_competition_admin_login set search_path=pg_catalog;
alter role famo_competition_admin_login set statement_timeout='10s';
alter role famo_competition_admin_login set lock_timeout='1s';
alter role famo_competition_admin_login set idle_in_transaction_session_timeout='15s';
create schema famo_competition_admin authorization postgres;
revoke all on schema famo_competition_admin from public,anon,authenticated,service_role;
create table famo_competition_admin.commit_checks(
 id uuid primary key default gen_random_uuid(), actor uuid not null, session_id uuid not null,
 expires_at timestamptz not null, capability text not null, needs_admin boolean not null
);
alter table famo_competition_admin.commit_checks enable row level security;
revoke all on all tables in schema famo_competition_admin from public,anon,authenticated,service_role,famo_competition_admin_login;

create function famo_competition_admin.check_access(p_actor uuid,p_session uuid,p_exp timestamptz,p_cap text,p_admin boolean,p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' as $$
begin
 if session_user<>'famo_competition_admin_login' or current_setting('transaction_isolation')<>'read committed'
 or p_actor is null or p_session is null or p_exp is null or p_exp<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if p_seal then
  -- Final, short commit fence: includes missing override/ban rows, not just existing rows.
  -- No writer protocol changes; ordinary INSERT/UPDATE/DELETE take conflicting locks.
  lock table public.staff_user_permissions,public.admin_role_permissions,public.user_bans in share mode;
  perform 1 from public.profiles where id=p_actor for share;
  perform 1 from auth.users where id=p_actor for share;
  perform 1 from auth.sessions where id=p_session for share;
  perform 1 from auth.refresh_tokens where session_id=p_session and revoked=false order by id for share;
 end if;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
 where s.id=p_session and s.user_id=p_actor and (s.not_after is null or s.not_after>clock_timestamp())
 and a.deleted_at is null and (a.banned_until is null or a.banned_until<=clock_timestamp())
 and not coalesce(p.is_blocked,false)
 and not exists(select 1 from public.user_bans b where b.user_id=p_actor and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp()))
 and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked))
 or p_exp<=clock_timestamp() then raise exception 'competition_session_invalid' using errcode='28000';end if;
 -- Values come exclusively from the trusted server's verified JWT, not HTTP payloads.
 perform set_config('request.jwt.claim.sub',p_actor::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'session_id',p_session,'role','authenticated')::text,true);
 if p_cap<>'permissions' then perform famo_competition_ops.require_access(p_cap);end if;
 if p_admin then perform famo_competition_rewards.require_authority();end if;
end$$;
create function famo_competition_admin.commit_check() returns trigger
language plpgsql volatile security definer set search_path='' as $$
begin
 perform famo_competition_admin.check_access(new.actor,new.session_id,new.expires_at,new.capability,new.needs_admin,true);
 delete from famo_competition_admin.commit_checks where id=new.id;
 return new;
end$$;
create constraint trigger admin_commit_check after insert on famo_competition_admin.commit_checks
 deferrable initially deferred for each row execute function famo_competition_admin.commit_check();

create function famo_competition_admin.pool(p_series uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('gift_id',gift_id,'enabled',enabled,'rotation_order',rotation_order) order by gift_id),'[]')
 from famo_competitions.gift_pool where series_id=p_series
$$;
create function famo_competition_admin.cycle(p_series uuid,p_cycle uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select to_jsonb(c)||jsonb_build_object('competition_type',s.competition_type,'gift_override_id',null,
 'reward_tiers',coalesce((select jsonb_agg(to_jsonb(t)-'competition_id' order by t.mode,t.rank_from)
 from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'))
 from famo_competitions.cycles c join famo_competitions.series s on s.id=c.series_id where c.id=p_cycle and c.series_id=p_series
$$;
create function famo_competition_admin.save(p_series uuid,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare d jsonb:=p_input->'draft';prior famo_competitions.cycles;g public.gift_catalog;
 next_pool jsonb;old_pool jsonb;t jsonb;ids uuid[];used uuid[]:='{}';tier_id uuid;tiers jsonb:='[]';
begin
 if d->>'state' is distinct from 'draft' or d->>'competition_type' is distinct from 'weekly_gift'
 or jsonb_typeof(d->'title') is distinct from 'string' or length(btrim(d->>'title')) not between 1 and 160
 or jsonb_typeof(d->'eligibility_text') is distinct from 'string' or coalesce(d->>'timezone','')=''
 or coalesce(d->>'starts_at','')!~'^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$'
 or coalesce(d->>'ends_at','')!~'^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$'
 or (d->>'starts_at')::timestamptz >= (d->>'ends_at')::timestamptz
 or coalesce(d->>'leaderboard_display_limit','')!~'^\d+$' or (d->>'leaderboard_display_limit')::integer not between 50 and 200
 or coalesce(d->>'featured_gift_id','')!~'^\d+$' or (d->>'featured_gift_id')::bigint<1
 or (d->>'gift_override_id' is not null and d->>'gift_override_id'<>d->>'featured_gift_id')
 or jsonb_typeof(d->'banner') is distinct from 'object'
 or coalesce(d->'banner'->>'image_url','')~'[[:space:]\\]'
 or (coalesce(d->'banner'->>'image_url','')<>'' and d->'banner'->>'image_url' !~'^(https://[^/@]+(/|$)|/[^/])')
 or jsonb_typeof(d->'reward_tiers') is distinct from 'array'
 or jsonb_typeof(d->'gift_pool') is distinct from 'array' or jsonb_typeof(p_input->'expectedPool') is distinct from 'array'
 or coalesce(p_input->>'expectedRevision','')!~'^\d+$' or (p_input->>'expectedRevision')::integer not between 1 and 2147483646
 then raise exception 'competition_draft_invalid' using errcode='22023';end if;
 if jsonb_array_length(d->'reward_tiers')>20000 or jsonb_array_length(d->'gift_pool')>10000
 then raise exception 'competition_draft_invalid' using errcode='22023';end if;
 for t in select value from jsonb_array_elements(d->'gift_pool') union all select value from jsonb_array_elements(p_input->'expectedPool') loop
  if coalesce(t->>'gift_id','')!~'^\d+$' or (t->>'gift_id')::bigint not between 1 and 9007199254740991
  or jsonb_typeof(t->'enabled') is distinct from 'boolean' or coalesce(t->>'rotation_order','')!~'^-?\d+$'
  or (t->>'rotation_order')::bigint not between -2147483648 and 2147483647
  then raise exception 'competition_pool_invalid' using errcode='22023';end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('gift_id',(v->>'gift_id')::bigint,'enabled',(v->>'enabled')::boolean,'rotation_order',(v->>'rotation_order')::integer) order by (v->>'gift_id')::bigint),'[]') into next_pool from jsonb_array_elements(d->'gift_pool') v;
 select coalesce(jsonb_agg(jsonb_build_object('gift_id',(v->>'gift_id')::bigint,'enabled',(v->>'enabled')::boolean,'rotation_order',(v->>'rotation_order')::integer) order by (v->>'gift_id')::bigint),'[]') into old_pool from jsonb_array_elements(p_input->'expectedPool') v;
 if exists(select 1 from jsonb_array_elements(next_pool) v group by v->>'gift_id' having count(*)>1)
 or exists(select 1 from jsonb_array_elements(old_pool) v group by v->>'gift_id' having count(*)>1)
 then raise exception 'competition_pool_invalid' using errcode='22023';end if;
 perform 1 from famo_competitions.series where id=p_series for update;if not found then raise no_data_found;end if;
 select * into strict prior from famo_competitions.cycles where series_id=p_series and id=(d->>'id')::uuid for update;
 if prior.state<>'draft' then raise exception 'competition_config_frozen';end if;
 if prior.revision<>(p_input->>'expectedRevision')::integer then raise exception 'competition_revision_conflict' using errcode='40001';end if;
 if d->>'series_id' is distinct from p_series::text or d->>'cycle_date' is distinct from prior.cycle_date::text
 then raise exception 'competition_cycle_identity_immutable';end if;
 if famo_competition_admin.pool(p_series)<>old_pool then raise exception 'competition_pool_conflict' using errcode='40001';end if;
 perform 1 from public.gift_catalog where id in(select (v->>'gift_id')::bigint from jsonb_array_elements(next_pool) v) order by id for share;
 if (select count(*) from public.gift_catalog where id in(select (v->>'gift_id')::bigint from jsonb_array_elements(next_pool) v))<>jsonb_array_length(next_pool)
 then raise exception 'competition_pool_gift_missing';end if;
 select * into g from public.gift_catalog where id=(d->>'featured_gift_id')::bigint;
 if not coalesce(g.is_active,false) or not exists(select 1 from jsonb_array_elements(next_pool) v where (v->>'gift_id')::bigint=g.id and (v->>'enabled')::boolean)
 then raise exception 'competition_eligible_gift_required';end if;
 select array_agg(id) into ids from famo_competitions.reward_tiers where competition_id=prior.id;
 for t in select value from jsonb_array_elements(d->'reward_tiers') loop
  if coalesce(t->>'mode','') not in('sender','receiver') or coalesce(t->>'rank_from','')!~'^\d+$' or coalesce(t->>'rank_to','')!~'^\d+$'
  or (t->>'rank_from')::integer not between 1 and 10000 or (t->>'rank_to')::integer not between (t->>'rank_from')::integer and 10000
  or not coalesce(famo_competitions.valid_rewards(t->'rewards'),false) then raise exception 'competition_reward_invalid';end if;
  if exists(select 1 from jsonb_array_elements(t->'rewards') r where r->>'kind' not in('coins','vip')) then raise exception 'competition_reward_catalog_not_connected';end if;
  tier_id=case when coalesce(t->>'id','')~'^[0-9a-fA-F-]{36}$' then (t->>'id')::uuid else null end;
  if tier_id is null or not coalesce(tier_id=any(ids),false) then tier_id=gen_random_uuid();end if;
  if tier_id=any(used) then raise exception 'competition_rule_identity_conflict';end if;
  used=array_append(used,tier_id);tiers=tiers||jsonb_build_array(jsonb_build_object('id',tier_id,'mode',t->>'mode','rank_from',(t->>'rank_from')::integer,'rank_to',(t->>'rank_to')::integer,'rewards',t->'rewards'));
 end loop;
 update famo_competitions.cycles set title=btrim(d->>'title'),timezone=d->>'timezone',starts_at=(d->>'starts_at')::timestamptz,
 ends_at=(d->>'ends_at')::timestamptz,featured_gift_id=g.id,gift_snapshot=jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url),
 banner=jsonb_build_object('image_url',coalesce(d->'banner'->>'image_url',''),'alt',coalesce(d->'banner'->>'alt','')),
 eligibility_text=d->>'eligibility_text',leaderboard_display_limit=(d->>'leaderboard_display_limit')::integer where id=prior.id;
 delete from famo_competitions.gift_pool where series_id=p_series;
 insert into famo_competitions.gift_pool select p_series,p.gift_id,p.enabled,p.rotation_order from jsonb_to_recordset(next_pool) p(gift_id bigint,enabled boolean,rotation_order integer);
 delete from famo_competitions.reward_tiers where competition_id=prior.id;
 insert into famo_competitions.reward_tiers(id,competition_id,mode,rank_from,rank_to,rewards)
 select t.id,prior.id,t.mode,t.rank_from,t.rank_to,t.rewards from jsonb_to_recordset(tiers) t(id uuid,mode text,rank_from integer,rank_to integer,rewards jsonb) order by t.mode,t.rank_from;
 return jsonb_build_object('draft',famo_competition_admin.cycle(p_series,prior.id)||jsonb_build_object('gift_pool',next_pool));
end$$;
create function famo_competition_admin.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare cap text;needs_admin boolean:=false;result jsonb;cycle_id uuid;
begin
 if p_op is null or p_op not in('permissions','workspace','drafts','save','status','approve_budget','publish','start','freeze','finish','archive','prepare','grant','machine_register','machine_delegate','machine_revoke')
 or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'competition_request_invalid' using errcode='22023';end if;
 cap=case when p_op='permissions' then 'permissions' when p_op in('workspace','status') then 'can_view_competitions'
 when p_op in('drafts','save') then 'can_manage_competitions' when p_op in('publish','start','machine_register','machine_delegate','machine_revoke') then 'can_publish_competitions' else 'can_review_competition_results' end;
 needs_admin=p_op in('approve_budget','prepare','grant','machine_register','machine_delegate','machine_revoke');
 perform famo_competition_admin.check_access(p_actor,p_session,p_exp,cap,needs_admin);
 if p_op='permissions' then result=famo_private.competition_permissions();
 elsif p_op='workspace' then
  select jsonb_build_object('server_time',clock_timestamp(),'series',to_jsonb(s),'gift_pool',famo_competition_admin.pool(s.id),
  'permissions',famo_private.competition_permissions(),'gift_catalog',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url,'is_active',g.is_active) order by g.id) from public.gift_catalog g),'[]'),
  'competitions',coalesce((select jsonb_agg(famo_competition_admin.cycle(s.id,c.id) order by c.starts_at desc,c.id) from famo_competitions.cycles c where c.series_id=s.id),'[]')) into strict result from famo_competitions.series s where s.id=p_series;
 elsif p_op='drafts' then
  if coalesce(p_input->>'cycleDate','')!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'competition_draft_invalid';end if;
  perform 1 from famo_competitions.series where id=p_series for update;if not found then raise no_data_found;end if;
  cycle_id=famo_competitions.create_cycle(p_series,(p_input->>'cycleDate')::date,(p_input->>'overrideId')::bigint);
  result=jsonb_build_object('draft',famo_competition_admin.cycle(p_series,cycle_id),'gift_pool',famo_competition_admin.pool(p_series));
 elsif p_op='save' then result=famo_competition_admin.save(p_series,p_input);
 elsif p_op='machine_register' then result=famo_competition_machine.register((p_input->>'machineId')::uuid,(p_input->>'keyId')::uuid,p_input->'jwk',(p_input->>'expiresAt')::timestamptz);
 elsif p_op='machine_delegate' then result=famo_competition_machine.delegate((p_input->>'delegationId')::uuid,(p_input->>'machineId')::uuid,p_series,(p_input->>'competitionId')::uuid,(p_input->>'expiresAt')::timestamptz);
 elsif p_op='machine_revoke' then result=famo_competition_machine.revoke((p_input->>'machineId')::uuid,(p_input->>'delegationId')::uuid);
 else
  cycle_id=(p_input->>'competitionId')::uuid;
  if p_op='status' then result=famo_competition_ops.status(p_series,cycle_id);
  elsif p_op='approve_budget' then result=famo_competition_ops.approve_budget(p_series,cycle_id,(p_input->>'expectedRevision')::integer,(p_input->>'coinsLimit')::bigint);
  elsif p_op='publish' then result=famo_competition_ops.publish(p_series,cycle_id,(p_input->>'expectedRevision')::integer);
  elsif p_op='prepare' then result=famo_competition_ops.prepare(p_series,cycle_id);
  elsif p_op='grant' then result=famo_competition_ops.grant_reward(p_series,cycle_id,(p_input->>'grantId')::uuid,gen_random_uuid());
  else result=famo_competition_ops.transition(p_series,cycle_id,p_op);end if;
 end if;
 perform famo_competition_admin.check_access(p_actor,p_session,p_exp,cap,needs_admin);
 insert into famo_competition_admin.commit_checks(actor,session_id,expires_at,capability,needs_admin) values(p_actor,p_session,p_exp,cap,needs_admin);
 return result;
end$$;
revoke all on all functions in schema famo_competition_admin from public,anon,authenticated,service_role,famo_competition_admin_login;
grant usage on schema famo_competition_admin to famo_competition_admin_login;
grant execute on function famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_competition_admin_login;

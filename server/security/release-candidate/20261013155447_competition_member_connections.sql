-- Local additive candidate after the exact identity/room package. No cloud target.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end$$;
create role famo_competition_read_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
create role famo_identity_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
create role famo_media_cleanup_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
create role famo_identity_name_writer nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
alter role famo_competition_read_login set search_path=pg_catalog;
alter role famo_identity_login set search_path=pg_catalog;
alter role famo_media_cleanup_login set search_path=pg_catalog;
alter role famo_competition_read_login set statement_timeout='10s';
alter role famo_identity_login set statement_timeout='10s';
alter role famo_media_cleanup_login set statement_timeout='10s';
alter role famo_competition_read_login set idle_in_transaction_session_timeout='15s';
alter role famo_identity_login set idle_in_transaction_session_timeout='15s';
alter role famo_media_cleanup_login set idle_in_transaction_session_timeout='15s';
create schema famo_member_api authorization postgres;
revoke all on schema famo_member_api from public,anon,authenticated,service_role;
create table famo_member_api.commit_checks(id uuid primary key default gen_random_uuid(),login text not null,actor uuid,session_id uuid,expires_at timestamptz);
alter table famo_member_api.commit_checks enable row level security;
revoke all on famo_member_api.commit_checks from public,anon,authenticated,service_role;

-- The NOLOGIN name writer retains RLS and all existing profile triggers. No table
-- permission or membership is granted to any connection role or client.
grant usage on schema public,auth,famo_member_api to famo_identity_name_writer;
grant select(id),update(name) on public.profiles to famo_identity_name_writer;
-- Existing PUBLIC Staff UPDATE policy resolves these columns even for own-row writes.
-- This NOLOGIN owner exposes no read API or role membership.
grant select(id,staff_role,isadmin) on public.v_user_profile_with_wallet to famo_identity_name_writer;
grant execute on function famo_private.quality_can_read_profile(uuid) to famo_identity_name_writer;
create policy identity_name_owner_update on public.profiles as restrictive for update to famo_identity_name_writer using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy identity_name_owner_select on public.profiles for select to famo_identity_name_writer using(id=(select auth.uid()));
create function famo_member_api.save_name(p_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if session_user<>'famo_identity_login' or auth.uid() is null or p_name is null or length(btrim(p_name))=0 or length(p_name)>120
 then raise exception 'identity_name_invalid' using errcode='22023';end if;
 update public.profiles set name=btrim(p_name) where id=auth.uid();
 if not found then raise exception 'identity_profile_denied' using errcode='42501';end if;
end$$;
alter function famo_member_api.save_name(text) owner to famo_identity_name_writer;

create function famo_member_api.check_access(p_login text,p_actor uuid,p_session uuid,p_exp timestamptz,p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' as $$
declare entry text;
begin
 if p_login is null or session_user<>p_login or p_login not in('famo_competition_read_login','famo_identity_login','famo_media_cleanup_login')
 or current_setting('transaction_isolation')<>'read committed' then raise exception 'member_connection_denied' using errcode='42501';end if;
 entry:=case when p_login='famo_media_cleanup_login' then 'famo_member_api.cleanup(text,uuid)' else 'famo_member_api.request(uuid,uuid,timestamp with time zone,uuid,text,jsonb)' end;
 if not exists(select 1 from pg_roles where rolname=p_login and rolcanlogin and not rolsuper and not rolinherit and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
 or not has_schema_privilege(p_login,'famo_member_api','USAGE') or not has_function_privilege(p_login,entry,'EXECUTE')
 then raise exception 'member_connection_denied' using errcode='42501';end if;
 if p_login='famo_media_cleanup_login' then return;end if;
 if p_actor is null or p_session is null or p_exp is null or not isfinite(p_exp) or p_exp<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if p_seal then
  lock table public.user_bans in share mode;
  perform 1 from public.profiles where id=p_actor for share;
  perform 1 from auth.users where id=p_actor for share;
  perform 1 from auth.sessions where id=p_session for share;
  perform 1 from auth.refresh_tokens where session_id=p_session and not revoked order by id for share;
 end if;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=p_session and s.user_id=p_actor and (s.not_after is null or s.not_after>clock_timestamp())
  and a.deleted_at is null and not coalesce(a.is_anonymous,false)
  and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)) or p_exp<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if exists(select 1 from public.profiles p join auth.users a on a.id=p.id where p.id=p_actor and
 (coalesce(p.is_blocked,false) or a.banned_until>clock_timestamp() or exists(select 1 from public.user_bans b where b.user_id=p_actor and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp()))))
 then raise exception 'competition_account_ineligible' using errcode='42501';end if;
 perform set_config('request.jwt.claim.sub',p_actor::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'session_id',p_session,'role','authenticated','exp',extract(epoch from p_exp))::text,true);
end$$;
create function famo_member_api.commit_check() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform famo_member_api.check_access(new.login,new.actor,new.session_id,new.expires_at,true);
 delete from famo_member_api.commit_checks where id=new.id;return new;
end$$;
create constraint trigger member_commit_check after insert on famo_member_api.commit_checks deferrable initially deferred for each row execute function famo_member_api.commit_check();

create function famo_member_api.cycles(p_series uuid,p_cycle uuid default null) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'series_id',c.series_id,'competition_type',s.competition_type,'cycle_date',c.cycle_date,'state',c.state,'revision',c.revision,
 'title',c.title,'timezone',c.timezone,'starts_at',c.starts_at,'ends_at',c.ends_at,'featured_gift_id',c.featured_gift_id::text,
 'gift_snapshot',jsonb_build_object('id',c.featured_gift_id::text,'name_en',c.gift_snapshot->>'name_en','name_ar',c.gift_snapshot->>'name_ar','icon_url',c.gift_snapshot->>'icon_url'),
 'banner',jsonb_build_object('image_url',c.banner->>'image_url','alt',c.banner->>'alt'),'eligibility_text',c.eligibility_text,'leaderboard_display_limit',c.leaderboard_display_limit,
 'reward_tiers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'mode',t.mode,'rank_from',t.rank_from,'rank_to',t.rank_to,'rewards',t.rewards) order by t.mode,t.rank_from) from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'::jsonb),
 'cancellation_reason',c.cancellation_reason,'contract_version',w.contract_version,'closed_at',w.closed_at,
 'rewards_granted',exists(select 1 from famo_competition_ops.events e where e.competition_id=c.id and e.operation='finish'),
 'rewards_completed_at',(select e.occurred_at from famo_competition_ops.events e where e.competition_id=c.id and e.operation='finish'))
 from famo_competitions.cycles c join famo_competitions.series s on s.id=c.series_id join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.series_id=p_series and (p_cycle is null or c.id=p_cycle) and w.contract_version='gift_acceptance_v1'
 and c.state in('scheduled','active','settlement_pending','settled','archived','cancelled') order by c.starts_at desc,c.id;
$$;
create function famo_member_api.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; cycle jsonb; board jsonb; status jsonb;
begin
 if p_op is null or p_input is null or jsonb_typeof(p_input)<>'object' or p_series is null then raise exception 'member_request_invalid' using errcode='22023';end if;
 if session_user='famo_competition_read_login' then
  if p_op not in('list','detail','leaderboard') then raise exception 'member_operation_denied' using errcode='42501';end if;
 elsif session_user='famo_identity_login' then
  if p_op not in('identities','avatar_object','owner_avatar_object','visibility','set_visibility','profile','save_name','avatar','begin_upload','finish_upload','delete_avatar') then raise exception 'member_operation_denied' using errcode='42501';end if;
 else raise exception 'member_connection_denied' using errcode='42501';end if;
 perform famo_member_api.check_access(session_user,p_actor,p_session,p_exp);
 if p_op in('detail','leaderboard','identities','avatar_object') and p_input->>'cycle' is null
 or p_op in('leaderboard','identities','avatar_object') and (p_input->>'mode' is null or p_input->>'mode' not in('sender','receiver'))
 then raise exception 'member_request_invalid' using errcode='22023';end if;
 if p_op='list' then
  select jsonb_build_object('available',true,'user_id',p_actor,'server_time',statement_timestamp(),'competitions',coalesce(jsonb_agg(v),'[]'::jsonb),'history_truncated',(select count(*)>200 from famo_member_api.cycles(p_series))) into result from (select v from famo_member_api.cycles(p_series) v limit 200) x;
 elsif p_op in('detail','leaderboard') then
  select v into cycle from famo_member_api.cycles(p_series,(p_input->>'cycle')::uuid) v;
  if p_op='detail' then result:=jsonb_build_object('available',true,'user_id',p_actor,'server_time',statement_timestamp(),'competition',cycle,'reward_catalog','[]'::jsonb);
  else
   if cycle is null or cycle->>'state'='cancelled' or cycle->>'cancellation_reason' is not null or p_input->>'mode' not in('sender','receiver') then raise exception 'competition_not_found' using errcode='P0002';end if;
   board:=famo_competitions.accepted_leaderboard((p_input->>'cycle')::uuid,p_input->>'mode',p_actor);
   result:=jsonb_build_object('final',board->'final','closed_at',board->'closed_at',
    'rows',coalesce((select jsonb_agg(jsonb_build_object('user_id',r->>'user_id','rank',r->>'rank','score',r->>'score','rule_id',r->>'rule_id','last_accepted_at',r->>'last_accepted_at') order by (r->>'rank')::bigint) from jsonb_array_elements(board->'rows') r),'[]'::jsonb),
    'my_entry',case when board->'my_entry'='null'::jsonb then null else jsonb_build_object('user_id',(board->'my_entry')->>'user_id','rank',(board->'my_entry')->>'rank','score',(board->'my_entry')->>'score','rule_id',(board->'my_entry')->>'rule_id','last_accepted_at',(board->'my_entry')->>'last_accepted_at') end,'available',true,'user_id',p_actor,'server_time',statement_timestamp(),'competition',cycle,'contract_version',cycle->'contract_version','state',cycle->'state','mode',p_input->>'mode','winner_tiers',cycle->'reward_tiers','leaderboard_display_limit',cycle->'leaderboard_display_limit','rewards_granted',cycle->'rewards_granted','rewards_completed_at',cycle->'rewards_completed_at');
  end if;
 elsif p_op='identities' then result:=famo_identity.read_identities(p_series,(p_input->>'cycle')::uuid,p_input->>'mode');
 elsif p_op='avatar_object' then result:=famo_identity.read_avatar_object(p_series,(p_input->>'cycle')::uuid,p_input->>'mode',(p_input->>'target')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='owner_avatar_object' then result:=famo_identity.read_my_avatar_object((p_input->>'asset')::uuid);
 elsif p_op='visibility' then result:=famo_identity.my_visibility();
 elsif p_op='set_visibility' then result:=famo_identity.set_visibility(p_input->>'audience',p_input->>'display');
 elsif p_op in('profile','save_name') then
  if p_op='save_name' then perform famo_member_api.save_name(p_input->>'name');end if;
  result:=public.profile_quality_status()||jsonb_build_object('avatar',famo_identity.my_avatar(),'viewer_id',p_actor,'session_id',p_session);
 elsif p_op='avatar' then result:=famo_identity.my_avatar();
 elsif p_op='begin_upload' then result:=famo_identity.begin_avatar_upload((p_input->>'key')::uuid,(p_input->>'expected')::uuid,p_input->>'inputSha',p_input->>'sha');
 elsif p_op='finish_upload' then result:=famo_identity.finish_avatar_upload((p_input->>'key')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='delete_avatar' then result:=famo_identity.delete_avatar((p_input->>'key')::uuid,(p_input->>'expected')::uuid);
 end if;
 insert into famo_member_api.commit_checks(login,actor,session_id,expires_at) values(session_user,p_actor,p_session,p_exp);
 return result;
end$$;
create function famo_member_api.cleanup(p_op text,p_asset uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform famo_member_api.check_access('famo_media_cleanup_login',null,null,null);
 if p_op='claim' and p_asset is null then result:=famo_identity.claim_media_cleanup();
 elsif p_op='ack' and p_asset is not null then perform famo_identity.finish_media_cleanup(p_asset);result:='{"acknowledged":true}';
 else raise exception 'member_request_invalid' using errcode='22023';end if;
 insert into famo_member_api.commit_checks(login) values(session_user);return result;
end$$;
revoke all on all functions in schema famo_member_api from public,anon,authenticated,service_role,famo_competition_read_login,famo_identity_login,famo_media_cleanup_login;
grant usage on schema famo_member_api to famo_competition_read_login,famo_identity_login,famo_media_cleanup_login;
grant execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_competition_read_login,famo_identity_login;
grant execute on function famo_member_api.cleanup(text,uuid) to famo_media_cleanup_login;

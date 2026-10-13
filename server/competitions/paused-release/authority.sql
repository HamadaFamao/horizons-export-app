-- PostgREST verifies JWTs. Caller identity never comes from the request body.
create function famo_competition_admin.require_settings_access(p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' set lock_timeout='1s' as $$
declare actor uuid:=auth.uid();claims jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
 sid uuid;exp_at timestamptz;
begin
 if auth.role() is distinct from 'authenticated' or actor is null or claims->>'session_id' is null or claims->>'exp' is null
 or current_setting('transaction_isolation')<>'read committed'
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 sid=(claims->>'session_id')::uuid;exp_at=to_timestamp((claims->>'exp')::double precision);
 if not isfinite(exp_at) or exp_at<=clock_timestamp() then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if p_seal then
  lock table public.staff_user_permissions,public.admin_role_permissions,public.user_bans in share mode;
  perform 1 from public.profiles where id=actor for share;
  perform 1 from auth.users where id=actor for share;
  perform 1 from auth.sessions where id=sid for share;
  perform 1 from auth.refresh_tokens where session_id=sid and revoked=false order by id for share;
 end if;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
 where s.id=sid and s.user_id=actor and (s.not_after is null or s.not_after>clock_timestamp())
 and a.deleted_at is null and (a.banned_until is null or a.banned_until<=clock_timestamp())
 and not coalesce(p.is_blocked,false)
 and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp()))
 and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked))
 or exp_at<=clock_timestamp() then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if not exists(select 1 from public.profiles p
 left join public.staff_user_permissions s on s.user_id=p.id
 left join public.admin_role_permissions r on r.role=p.staff_role
 where p.id=actor and nullif(nullif(p.staff_role,''),'none') is not null
 and coalesce(s.can_manage_rewards,r.can_manage_rewards,false))
 then raise exception 'competition_not_authorized' using errcode='42501';end if;
end$$;

create table famo_competition_admin.settings_commit_checks(id uuid primary key default gen_random_uuid());
alter table famo_competition_admin.settings_commit_checks enable row level security;
create function famo_competition_admin.seal_settings() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform famo_competition_admin.require_settings_access(true);
 delete from famo_competition_admin.settings_commit_checks where id=new.id;
 return new;
end$$;
create constraint trigger competition_settings_commit_check after insert on famo_competition_admin.settings_commit_checks
 deferrable initially deferred for each row execute function famo_competition_admin.seal_settings();

create function public.competition_admin_settings(p_op text,p_input jsonb default '{}') returns jsonb
language plpgsql volatile security definer set search_path='' set lock_timeout='1s' as $$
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
   'operations_available',false,'settings_only',true,'weekly_settings',(select to_jsonb(d)-'updated_by' from famo_competitions.weekly_defaults d where d.series_id=s.id),
   'gift_pool',famo_competition_admin.pool(s.id),'reward_catalog',famo_competition_admin.reward_catalog(),
   'gift_catalog',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url,'is_active',g.is_active) order by g.id) from public.gift_catalog g),'[]'),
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
end$$;

revoke all on all functions in schema famo_competition_admin from public,anon,authenticated,service_role;
revoke all on all tables in schema famo_competition_admin from public,anon,authenticated,service_role;
revoke all on all sequences in schema famo_competition_admin from public,anon,authenticated,service_role;
revoke all on function public.competition_admin_settings(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.competition_admin_settings(text,jsonb) to authenticated;
comment on function public.competition_admin_settings(text,jsonb) is 'Settings only, controlled by Staff can_manage_rewards with live session and commit revocation checks. No launch or reward execution.';
insert into famo_competitions.series(code,title,timezone,week_day,start_local)
 values('weekly_gift','Weekly Gift Championship','Europe/Oslo',1,'00:00');
insert into famo_competitions.weekly_defaults(series_id) select id from famo_competitions.series where code='weekly_gift';
comment on schema famo_competitions is 'Paused Championship settings foundation. No Gift ingress, lifecycle worker or reward execution is installed by this release.';
notify pgrst,'reload schema';

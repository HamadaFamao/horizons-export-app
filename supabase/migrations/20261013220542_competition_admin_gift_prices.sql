-- Add catalog Coin price to the existing Staff-guarded settings projection only.
set local lock_timeout='3s';
do $preflight$ begin
 if current_user <> 'postgres' or not exists(select 1 from pg_proc where oid='public.competition_admin_settings(text,jsonb)'::regprocedure and md5(pg_get_functiondef(oid))='3a4ec6750c81312085421d738f28e0c4' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,authenticated=X/postgres}') then raise exception 'competition_settings_predecessor_drift';end if;
end $preflight$;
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
   'operations_available',false,'settings_only',true,'weekly_settings',(select to_jsonb(d)-'updated_by' from famo_competitions.weekly_defaults d where d.series_id=s.id),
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

do $preflight$ begin
 if md5(pg_get_functiondef('famo_competition_admin.seal_settings()'::regprocedure))<>'ec3a580360eb2ea8d9a109215e1ce4b9' then raise exception 'competition_seal_predecessor_drift';end if;
end $preflight$;
create or replace function famo_competition_admin.seal_settings() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform famo_competition_admin.require_settings_access(true);
 delete from famo_competition_admin.settings_commit_checks where id=new.id;
 return new;
exception
 when serialization_failure or deadlock_detected or lock_not_available then raise sqlstate 'PT409' using message='competition_busy_retry';
end$$;

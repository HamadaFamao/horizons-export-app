-- Local candidate: additive settings, explicit paused launch, no provider/economy mutation.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'competition_local_candidate_only';end if;
end$$;

-- Product approved Accessory as its own catalog family, not an alias of collectible.
alter table famo_private.virtual_items drop constraint virtual_items_family_check;
alter table famo_private.virtual_items add constraint virtual_items_family_check check(family in('gift','vehicle','accessory','entrance','profile-frame','badge','title','chat-bubble','name-effect','room-effect','live-effect','collectible','trophy'));
create function famo_competition_admin.reward_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'revision',r.revision,'kind',case i.family when 'profile-frame' then 'profile_frame' when 'badge' then 'title_badge' when 'title' then 'title_badge' else i.family end,'name',r.display_name,'image_url',null,'grant_available',false) order by i.code),'[]')
 from famo_private.virtual_items i join lateral(select v.* from famo_private.virtual_item_revisions v where v.item_id=i.id order by revision desc limit 1) r on true
 where i.status='active' and i.family in('vehicle','accessory','profile-frame','badge','title')
$$;
create function famo_competition_admin.validate_catalog(p_rewards jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare r jsonb;family text;
begin
 for r in select value from jsonb_array_elements(p_rewards) where value->>'kind' not in('coins','vip') order by value->>'item_id' loop
  select i.family into family from famo_private.virtual_items i join famo_private.virtual_item_revisions v on v.item_id=i.id
   where i.id=(r->>'item_id')::uuid and v.revision=(r->>'revision')::integer and i.status='active' for share of i,v;
  if not found or (case family when 'profile-frame' then 'profile_frame' when 'badge' then 'title_badge' when 'title' then 'title_badge' else family end) is distinct from r->>'kind'
  then raise exception 'competition_reward_catalog_reference_invalid';end if;
 end loop;
end$$;
revoke all on function famo_competition_admin.reward_catalog(),famo_competition_admin.validate_catalog(jsonb) from public,anon,authenticated,service_role,famo_competition_admin_login;

create table famo_competitions.weekly_defaults(
 series_id uuid primary key references famo_competitions.series(id),
 revision integer not null default 0 check(revision>=0),
 configuration jsonb,
 launch_enabled boolean not null default false,
 updated_by uuid,
 updated_at timestamptz not null default clock_timestamp()
);
alter table famo_competitions.weekly_defaults enable row level security;
revoke all on famo_competitions.weekly_defaults from public,anon,authenticated,service_role,famo_competition_admin_login;
alter table famo_competitions.cycles add column defaults_revision integer;

create function famo_competitions.guard_weekly_calendar() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from famo_competitions.weekly_defaults where series_id=new.series_id) then
  if new.timezone<>'Europe/Oslo' or extract(isodow from new.cycle_date)<>1
  or new.starts_at is distinct from (new.cycle_date+time '00:00') at time zone 'Europe/Oslo'
  or new.ends_at is distinct from (new.cycle_date+7+time '00:00') at time zone 'Europe/Oslo'
  then raise exception 'competition_oslo_week_required';end if;
  if new.state in('scheduled','active') and not (select launch_enabled from famo_competitions.weekly_defaults where series_id=new.series_id)
  then raise exception 'competition_launch_paused';end if;
  if tg_op='UPDATE' and new.defaults_revision is distinct from old.defaults_revision then raise exception 'competition_defaults_origin_immutable';end if;
 end if;
 return new;
end$$;
create trigger competition_weekly_calendar before insert or update on famo_competitions.cycles for each row execute function famo_competitions.guard_weekly_calendar();

-- Preserve the old implementation, including its rotation and idempotent week identity.
alter function famo_competitions.create_cycle(uuid,date,bigint) rename to create_cycle_before_defaults;
create function famo_competitions.create_cycle(p_series uuid,p_cycle_date date,p_override bigint default null) returns uuid language plpgsql set search_path='' as $$
declare settings famo_competitions.weekly_defaults;cid uuid;existed boolean;
begin
 perform 1 from famo_competitions.series where id=p_series for update;
 -- A first draft must inherit the launch lock even before defaults are saved.
 if not exists(select 1 from famo_competitions.weekly_defaults where series_id=p_series)
 and not exists(select 1 from famo_competitions.cycles where series_id=p_series) then
  update famo_competitions.series set timezone='Europe/Oslo',week_day=1,start_local='00:00' where id=p_series;
  insert into famo_competitions.weekly_defaults(series_id) values(p_series);
 end if;
 select * into settings from famo_competitions.weekly_defaults where series_id=p_series;
 if found then
  if p_cycle_date is null or extract(isodow from p_cycle_date)<>1 then raise exception 'competition_oslo_week_required';end if;
  if not exists(select 1 from famo_competitions.series where id=p_series and timezone='Europe/Oslo' and week_day=1 and start_local=time '00:00') then raise exception 'competition_oslo_week_required';end if;
 end if;
 existed=exists(select 1 from famo_competitions.cycles where series_id=p_series and cycle_date=p_cycle_date);
 cid=famo_competitions.create_cycle_before_defaults(p_series,p_cycle_date,p_override);
 if not existed and settings.configuration is not null then
  -- Snapshot into the new draft only; replay never re-applies a later template.
  update famo_competitions.cycles set title=settings.configuration->>'title',banner=settings.configuration->'banner',
   eligibility_text=settings.configuration->>'eligibility_text',leaderboard_display_limit=(settings.configuration->>'leaderboard_display_limit')::integer where id=cid;
  delete from famo_competitions.reward_tiers where competition_id=cid;
  insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards)
  select cid,t.mode,t.rank_from,t.rank_to,t.rewards from jsonb_to_recordset(settings.configuration->'reward_tiers') t(mode text,rank_from integer,rank_to integer,rewards jsonb) order by mode,rank_from;
 end if;
 return cid;
end$$;
-- Stamp on insertion, before existing guards. It cannot be changed afterwards.
create function famo_competitions.stamp_weekly_defaults() returns trigger language plpgsql set search_path='' as $$
begin
 new.defaults_revision=(select revision from famo_competitions.weekly_defaults where series_id=new.series_id);
 return new;
end$$;
create trigger competition_a_weekly_defaults before insert on famo_competitions.cycles for each row execute function famo_competitions.stamp_weekly_defaults();
revoke all on function famo_competitions.create_cycle(uuid,date,bigint),famo_competitions.create_cycle_before_defaults(uuid,date,bigint),famo_competitions.guard_weekly_calendar(),famo_competitions.stamp_weekly_defaults() from public,anon,authenticated,service_role,famo_competition_admin_login;

create function famo_competition_admin.save_defaults(p_actor uuid,p_series uuid,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare cfg jsonb:=p_input->'configuration';settings famo_competitions.weekly_defaults;s famo_competitions.series;t jsonb;pool jsonb;old_pool jsonb;
begin
 if jsonb_typeof(cfg) is distinct from 'object' or exists(select 1 from jsonb_object_keys(cfg) k where k not in('title','banner','eligibility_text','leaderboard_display_limit','reward_tiers'))
 or jsonb_typeof(cfg->'title') is distinct from 'string' or length(btrim(cfg->>'title')) not between 1 and 160
 or jsonb_typeof(cfg->'eligibility_text') is distinct from 'string'
 or jsonb_typeof(cfg->'banner') is distinct from 'object' or jsonb_typeof(cfg->'banner'->'image_url') is distinct from 'string' or jsonb_typeof(cfg->'banner'->'alt') is distinct from 'string'
 or coalesce(cfg->'banner'->>'image_url','')~'[[:space:]\\]'
 or (coalesce(cfg->'banner'->>'image_url','')<>'' and cfg->'banner'->>'image_url' !~'^(https://[^/@]+(/|$)|/[^/])')
 or coalesce(cfg->>'leaderboard_display_limit','')!~'^\d+$' or (cfg->>'leaderboard_display_limit')::integer not between 50 and 200
 or jsonb_typeof(cfg->'reward_tiers') is distinct from 'array'
 or jsonb_typeof(p_input->'gift_pool') is distinct from 'array' or jsonb_typeof(p_input->'expectedPool') is distinct from 'array'
 or coalesce(p_input->>'expectedRevision','')!~'^\d+$' then raise exception 'competition_defaults_invalid' using errcode='22023';end if;
 if jsonb_array_length(cfg->'reward_tiers')>20000 or jsonb_array_length(p_input->'gift_pool')>10000 or jsonb_array_length(p_input->'expectedPool')>10000 then raise exception 'competition_defaults_invalid';end if;
 for t in select value from jsonb_array_elements(cfg->'reward_tiers') loop
  if coalesce(t->>'mode','') not in('sender','receiver') or coalesce(t->>'rank_from','')!~'^\d+$' or coalesce(t->>'rank_to','')!~'^\d+$'
  or (t->>'rank_from')::integer not between 1 and 10000 or (t->>'rank_to')::integer not between (t->>'rank_from')::integer and 10000
  or not coalesce(famo_competitions.valid_rewards(t->'rewards'),false) then raise exception 'competition_reward_invalid';end if;
  perform famo_competition_admin.validate_catalog(t->'rewards');
 end loop;
 if exists(select 1 from jsonb_array_elements(cfg->'reward_tiers') with ordinality a(v,i),jsonb_array_elements(cfg->'reward_tiers') with ordinality b(v,i)
 where a.i<b.i and a.v->>'mode'=b.v->>'mode' and int4range((a.v->>'rank_from')::integer,(a.v->>'rank_to')::integer,'[]') && int4range((b.v->>'rank_from')::integer,(b.v->>'rank_to')::integer,'[]')) then raise exception 'competition_reward_overlap';end if;
 for t in select value from jsonb_array_elements(p_input->'gift_pool') union all select value from jsonb_array_elements(p_input->'expectedPool') loop
  if coalesce(t->>'gift_id','')!~'^\d+$' or (t->>'gift_id')::bigint not between 1 and 9007199254740991 or jsonb_typeof(t->'enabled') is distinct from 'boolean' or coalesce(t->>'rotation_order','')!~'^-?\d+$' or (t->>'rotation_order')::bigint not between -2147483648 and 2147483647 then raise exception 'competition_pool_invalid';end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('gift_id',(v->>'gift_id')::bigint,'enabled',(v->>'enabled')::boolean,'rotation_order',(v->>'rotation_order')::integer) order by (v->>'gift_id')::bigint),'[]') into pool from jsonb_array_elements(p_input->'gift_pool') v;
 select coalesce(jsonb_agg(jsonb_build_object('gift_id',(v->>'gift_id')::bigint,'enabled',(v->>'enabled')::boolean,'rotation_order',(v->>'rotation_order')::integer) order by (v->>'gift_id')::bigint),'[]') into old_pool from jsonb_array_elements(p_input->'expectedPool') v;
 if exists(select 1 from jsonb_array_elements(pool) v group by v->>'gift_id' having count(*)>1) then raise exception 'competition_pool_invalid';end if;
 select * into strict s from famo_competitions.series where id=p_series for update;
 select * into settings from famo_competitions.weekly_defaults where series_id=p_series for update;
 if not found then
  if exists(select 1 from famo_competitions.cycles where series_id=p_series) then raise exception 'competition_existing_calendar_review_required';end if;
  update famo_competitions.series set timezone='Europe/Oslo',week_day=1,start_local='00:00' where id=p_series;
  insert into famo_competitions.weekly_defaults(series_id) values(p_series) returning * into settings;
 end if;
 -- An exact saved-value retry has no second revision increment or side effect.
 if settings.revision=(p_input->>'expectedRevision')::integer+1 and settings.configuration=cfg and famo_competition_admin.pool(p_series)=pool then
  return to_jsonb(settings)||jsonb_build_object('gift_pool',pool);
 end if;
 if settings.revision<>(p_input->>'expectedRevision')::integer or famo_competition_admin.pool(p_series)<>old_pool then raise exception 'competition_defaults_conflict' using errcode='40001';end if;
 perform 1 from public.gift_catalog where id in(select (v->>'gift_id')::bigint from jsonb_array_elements(pool) v) order by id for share;
 if (select count(*) from public.gift_catalog where id in(select (v->>'gift_id')::bigint from jsonb_array_elements(pool) v))<>jsonb_array_length(pool) then raise exception 'competition_pool_gift_missing';end if;
 if not exists(select 1 from jsonb_array_elements(pool) v join public.gift_catalog g on g.id=(v->>'gift_id')::bigint where (v->>'enabled')::boolean and g.is_active) then raise exception 'competition_eligible_gift_required';end if;
 delete from famo_competitions.gift_pool where series_id=p_series;
 insert into famo_competitions.gift_pool select p_series,p.gift_id,p.enabled,p.rotation_order from jsonb_to_recordset(pool) p(gift_id bigint,enabled boolean,rotation_order integer);
 update famo_competitions.weekly_defaults set revision=revision+1,configuration=cfg,updated_by=p_actor,updated_at=clock_timestamp() where series_id=p_series returning * into settings;
 return to_jsonb(settings)||jsonb_build_object('gift_pool',pool);
end$$;

alter function famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) rename to request_before_defaults;
revoke all on function famo_competition_admin.request_before_defaults(uuid,uuid,timestamptz,uuid,text,jsonb) from public,anon,authenticated,service_role,famo_competition_admin_login;
create function famo_competition_admin.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;settings jsonb;
begin
 if p_op='defaults' then
  perform famo_competition_admin.check_access(p_actor,p_session,p_exp,'can_manage_competitions',false);
  if jsonb_typeof(p_input) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_input) k where k not in('configuration','gift_pool','expectedRevision','expectedPool')) then raise exception 'competition_defaults_invalid';end if;
  result=famo_competition_admin.save_defaults(p_actor,p_series,p_input);
  perform famo_competition_admin.check_access(p_actor,p_session,p_exp,'can_manage_competitions',false);
  insert into famo_competition_admin.commit_checks(actor,session_id,expires_at,capability,needs_admin) values(p_actor,p_session,p_exp,'can_manage_competitions',false);
 else
  result=famo_competition_admin.request_before_defaults(p_actor,p_session,p_exp,p_series,p_op,p_input);
  if p_op='workspace' then
   select to_jsonb(d)-'updated_by' into settings from famo_competitions.weekly_defaults d where series_id=p_series;
   if settings is null and not exists(select 1 from famo_competitions.cycles where series_id=p_series) then settings=jsonb_build_object('revision',0,'configuration',null,'launch_enabled',false);end if;
   result=result||jsonb_build_object('weekly_settings',settings,'reward_catalog',famo_competition_admin.reward_catalog());
  end if;
 end if;
 return result;
end$$;
revoke all on function famo_competition_admin.save_defaults(uuid,uuid,jsonb),famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) from public,anon,authenticated,service_role,famo_competition_admin_login;
grant execute on function famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_competition_admin_login;

-- Same existing draft save authority; only cosmetic reference validation is connected.
create or replace function famo_competition_admin.save(p_series uuid,p_input jsonb) returns jsonb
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
  perform famo_competition_admin.validate_catalog(t->'rewards');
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

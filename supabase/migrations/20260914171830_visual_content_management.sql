-- Location-driven visual content. No changes to posts or the publishing engine.
set lock_timeout='3s';
create table famo_private.visual_locations (
 key text primary key check(key ~ '^[a-z0-9][a-z0-9._-]{1,99}$'),
 label text not null check(length(label) between 1 and 120),
 layout text not null default 'cards' check(layout in ('hero','banner','cards','slides')),
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
create table famo_private.visual_assets (
 id uuid primary key default gen_random_uuid(), name text not null,
 source text not null check(source in ('storage','static','external')), uri text not null unique,
 mime_type text not null default 'image/jpeg', size_bytes bigint, width int, height int,
 created_by uuid, created_at timestamptz not null default now()
);
create table famo_private.visual_items (
 id uuid primary key default gen_random_uuid(), name text not null, import_key text unique,
 draft jsonb not null, revision integer not null default 1,
 phase text not null default 'Draft' check(phase in ('Draft','Preview','Published','Archived')),
 preview_revision integer, published_version bigint,
 archived boolean not null default false, visible boolean not null default true,
 updated_by uuid, updated_at timestamptz not null default now()
);
create table famo_private.visual_versions (
 id bigint generated always as identity primary key,
 item_id uuid not null references famo_private.visual_items(id),
 number integer not null, body jsonb not null, published_by uuid,
 published_at timestamptz not null default now(), unique(item_id,number)
);
alter table famo_private.visual_items add constraint visual_published_version_fk foreign key(published_version) references famo_private.visual_versions(id);
create table famo_private.visual_placements (
 item_id uuid not null references famo_private.visual_items(id),
 location_key text not null references famo_private.visual_locations(key),
 sort_order integer not null default 0, starts_at timestamptz, ends_at timestamptz,
 primary key(item_id,location_key), check(ends_at is null or starts_at is null or ends_at>starts_at)
);
create index visual_placements_location_order on famo_private.visual_placements(location_key,sort_order,item_id);
create table famo_private.visual_audit (
 id bigint generated always as identity primary key, item_id uuid, action text not null,
 actor_id uuid, revision integer, created_at timestamptz not null default now()
);
create index visual_audit_item on famo_private.visual_audit(item_id,id desc);
alter table famo_private.visual_locations enable row level security;
alter table famo_private.visual_assets enable row level security;
alter table famo_private.visual_items enable row level security;
alter table famo_private.visual_versions enable row level security;
alter table famo_private.visual_placements enable row level security;
alter table famo_private.visual_audit enable row level security;
revoke all on famo_private.visual_locations,famo_private.visual_assets,famo_private.visual_items,famo_private.visual_versions,famo_private.visual_placements,famo_private.visual_audit from public,anon,authenticated;

create function famo_private.can_manage_visuals() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
 select 1 from public.profiles p left join public.staff_user_permissions u on u.user_id=p.id
 left join public.admin_role_permissions r on r.role=p.staff_role
 where p.id=auth.uid() and not coalesce(p.is_blocked,false)
 and (p.isadmin=true or (p.staff_role is not null and coalesce(u.can_manage_banners,r.can_manage_banners,false))));
$$;

create function famo_private.validate_visual(p jsonb) returns void language plpgsql set search_path='' as $$
declare placement jsonb; start_time timestamptz; end_time timestamptz;
begin
 if jsonb_typeof(p)<>'object' or pg_column_size(p)>32768
 or coalesce(p->>'type','') not in ('Hero','Banner','Card','Slide','Promotion','Campaign')
 or length(btrim(coalesce(p->>'title',''))) not between 1 and 160
 or length(coalesce(p->>'description',''))>1000 or length(coalesce(p->>'description_ar',''))>1000
 or length(coalesce(p->>'title_ar',''))>160 or length(coalesce(p->>'alt',''))>240
 or length(coalesce(p->>'cta',''))>80 or length(coalesce(p->>'cta_ar',''))>80
 or length(coalesce(p->>'key',''))>100
 then raise exception 'visual_invalid_content' using errcode='22023'; end if;
 if coalesce(p->>'destination','')<>'' and (length(p->>'destination')>2048
 or p->>'destination' ~ '[[:space:]\\]'
 or not (p->>'destination' ~ '^/[^/]' or p->>'destination'='/' or p->>'destination' ~ '^https://[a-zA-Z0-9][^/[:space:]]*')) then
 raise exception 'visual_invalid_link' using errcode='22023'; end if;
 if coalesce(p->>'accent','')<>'' and p->>'accent' !~ '^#[0-9a-fA-F]{6}$' then raise exception 'visual_invalid_accent'; end if;
 if nullif(p->>'asset_id','') is not null and not exists(select 1 from famo_private.visual_assets where id=(p->>'asset_id')::uuid) then raise exception 'visual_asset_missing'; end if;
 if nullif(p->>'mobile_asset_id','') is not null and not exists(select 1 from famo_private.visual_assets where id=(p->>'mobile_asset_id')::uuid) then raise exception 'visual_asset_missing'; end if;
 if jsonb_typeof(p->'placements') is distinct from 'array' or jsonb_array_length(p->'placements') not between 1 and 30 then raise exception 'visual_location_required'; end if;
 if (select count(*)<>count(distinct x->>'location') from jsonb_array_elements(p->'placements') x) then raise exception 'visual_duplicate_location'; end if;
 for placement in select * from jsonb_array_elements(p->'placements') loop
   if not exists(select 1 from famo_private.visual_locations where key=placement->>'location') then raise exception 'visual_location_missing'; end if;
   if coalesce((placement->>'order')::int,0) not between -100000 and 100000 then raise exception 'visual_invalid_order'; end if;
   start_time:=nullif(placement->>'start','')::timestamptz; end_time:=nullif(placement->>'end','')::timestamptz;
   if start_time is not null and end_time is not null and end_time<=start_time then raise exception 'visual_invalid_schedule'; end if;
 end loop;
end $$;

create function famo_private.visual_admin(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v famo_private.visual_items%rowtype; asset famo_private.visual_assets%rowtype; body jsonb; result jsonb;
 item uuid; next_version bigint; page_no int:=coalesce((p_payload->>'page')::int,0); placement jsonb; path text;
begin
 if not famo_private.can_manage_visuals() then raise exception 'visual_management_required' using errcode='42501'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or page_no not between 0 and 10000 then raise exception 'visual_invalid_request'; end if;
 if p_action='catalog' then
   return jsonb_build_object('locations',(select coalesce(jsonb_agg(l order by label),'[]') from famo_private.visual_locations l),
   'items',(select coalesce(jsonb_agg(t),'[]') from (select i.*, (select count(*) from famo_private.visual_versions where item_id=i.id) version_count,
       (select coalesce(jsonb_agg(p),'[]') from famo_private.visual_placements p where p.item_id=i.id) live_usage
       from famo_private.visual_items i where i.name ilike '%'||coalesce(p_payload->>'search','')||'%'
       and (coalesce(p_payload->>'location','')='' or exists(select 1 from jsonb_array_elements(i.draft->'placements') p where p->>'location'=p_payload->>'location')
       or exists(select 1 from famo_private.visual_placements p where p.item_id=i.id and p.location_key=p_payload->>'location'))
       order by i.updated_at desc,i.id limit 30 offset page_no*30) t));
 elsif p_action='assets' then
   return (select coalesce(jsonb_agg(t),'[]') from (select a.*,
      (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'phase',i.phase,'locations',i.draft->'placements')),'[]') from famo_private.visual_items i
       where i.draft->>'asset_id'=a.id::text or i.draft->>'mobile_asset_id'=a.id::text) draft_usage,
      (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'location',p.location_key,'visible',i.visible,'archived',i.archived,'start',p.starts_at,'end',p.ends_at)),'[]')
       from famo_private.visual_items i join famo_private.visual_versions live_version on live_version.id=i.published_version join famo_private.visual_placements p on p.item_id=i.id
       where live_version.body->>'asset_id'=a.id::text or live_version.body->>'mobile_asset_id'=a.id::text) published_usage,
      (select count(*) from famo_private.visual_versions historical where historical.body->>'asset_id'=a.id::text or historical.body->>'mobile_asset_id'=a.id::text) version_usage
      from famo_private.visual_assets a where a.name ilike '%'||coalesce(p_payload->>'search','')||'%' order by a.created_at desc,a.id limit 30 offset page_no*30) t);
 elsif p_action='location.save' then
   insert into famo_private.visual_locations(key,label,layout,enabled) values(p_payload->>'key',p_payload->>'label',p_payload->>'layout',coalesce((p_payload->>'enabled')::boolean,true))
   on conflict(key) do update set label=excluded.label,layout=excluded.layout,enabled=excluded.enabled;
   insert into famo_private.visual_audit(action,actor_id) values('location.save:'||(p_payload->>'key'),auth.uid());
   return jsonb_build_object('success',true);
 elsif p_action='asset.register' then
   item:=(p_payload->>'id')::uuid; path:=p_payload->>'path';
   if path is distinct from 'visual-content/'||auth.uid()::text||'/'||item::text||'.jpg'
   or not exists(select 1 from storage.objects where bucket_id='admin-content' and name=path and (metadata->>'size')::bigint between 1 and 2097152 and metadata->>'mimetype'='image/jpeg') then raise exception 'visual_invalid_upload'; end if;
   insert into famo_private.visual_assets(id,name,source,uri,mime_type,size_bytes,width,height,created_by)
   select item,left(coalesce(nullif(p_payload->>'name',''),'Visual image'),160),'storage',path,'image/jpeg',(metadata->>'size')::bigint,
    greatest(1,least(1200,(p_payload->>'width')::int)),greatest(1,least(1200,(p_payload->>'height')::int)),auth.uid()
   from storage.objects where bucket_id='admin-content' and name=path on conflict(id) do nothing;
   select * into asset from famo_private.visual_assets where id=item;
   if asset.uri<>path then raise exception 'visual_upload_conflict'; end if;
   return to_jsonb(asset);
 end if;
 item:=(p_payload->>'id')::uuid;
 select * into v from famo_private.visual_items where id=item for update;
 if p_action='preview.assets' then
   if v.id is null then raise exception 'visual_not_found'; end if;
   return jsonb_build_object('image',(select jsonb_build_object('source',source,'uri',uri) from famo_private.visual_assets where id=nullif(v.draft->>'asset_id','')::uuid),
     'mobile_image',(select jsonb_build_object('source',source,'uri',uri) from famo_private.visual_assets where id=nullif(v.draft->>'mobile_asset_id','')::uuid));
 elsif p_action='get' then
   if v.id is null then raise exception 'visual_not_found'; end if;
   return jsonb_build_object('item',to_jsonb(v),'versions',(select coalesce(jsonb_agg(t),'[]') from (select * from famo_private.visual_versions where item_id=item order by number desc limit 30 offset page_no*30) t),
     'audit',(select coalesce(jsonb_agg(t),'[]') from (select * from famo_private.visual_audit where item_id=item order by id desc limit 50) t));
 end if;
 if v.id is null then
   if p_action<>'save' or coalesce((p_payload->>'revision')::int,0)<>0 then raise exception 'visual_not_found'; end if;
   body:=p_payload->'body'; perform famo_private.validate_visual(body);
   insert into famo_private.visual_items(id,name,draft,updated_by) values(item,left(body->>'title',160),body,auth.uid()) returning * into v;
 else
   if v.revision is distinct from (p_payload->>'revision')::int then raise exception 'visual_stale_revision' using errcode='40001'; end if;
   if p_action='save' then
     body:=p_payload->'body'; perform famo_private.validate_visual(body);
     update famo_private.visual_items set draft=body,name=left(body->>'title',160),phase='Draft',preview_revision=null where id=item;
   elsif p_action='preview' then
     perform famo_private.validate_visual(v.draft);
     update famo_private.visual_items set phase='Preview',preview_revision=v.revision+1 where id=item;
   elsif p_action='publish' then
     if v.phase<>'Preview' or v.preview_revision is distinct from v.revision then raise exception 'visual_preview_required'; end if;
     perform famo_private.validate_visual(v.draft);
     insert into famo_private.visual_versions(item_id,number,body,published_by) select item,coalesce(max(number),0)+1,v.draft,auth.uid() from famo_private.visual_versions where item_id=item returning id into next_version;
     delete from famo_private.visual_placements where item_id=item;
     for placement in select * from jsonb_array_elements(v.draft->'placements') loop
       insert into famo_private.visual_placements(item_id,location_key,sort_order,starts_at,ends_at) values(item,placement->>'location',coalesce((placement->>'order')::int,0),nullif(placement->>'start','')::timestamptz,nullif(placement->>'end','')::timestamptz);
     end loop;
     update famo_private.visual_items set phase='Published',published_version=next_version,archived=false,visible=true,preview_revision=null where id=item;
   elsif p_action='restore' then
     select x.body into body from famo_private.visual_versions x where x.item_id=item and x.id=(p_payload->>'version_id')::bigint;
     if body is null then raise exception 'visual_version_missing'; end if;
     update famo_private.visual_items set draft=body,name=left(body->>'title',160),phase='Draft',preview_revision=null where id=item;
   elsif p_action='archive' then
     update famo_private.visual_items set phase='Archived',archived=true,preview_revision=null where id=item;
   elsif p_action='visibility' then
     update famo_private.visual_items set visible=(p_payload->>'visible')::boolean,preview_revision=null,phase=case when phase='Preview' then 'Draft' else phase end where id=item;
   else raise exception 'visual_invalid_action'; end if;
   update famo_private.visual_items set revision=revision+1,updated_by=auth.uid(),updated_at=now() where id=item returning * into v;
 end if;
 insert into famo_private.visual_audit(item_id,action,actor_id,revision) values(item,p_action,auth.uid(),v.revision);
 return to_jsonb(v);
end $$;

create function famo_private.visual_read(p_location text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('server_time',now(),'next_change',(select min(boundary) from famo_private.visual_placements p
 join famo_private.visual_items i on i.id=p.item_id and not i.archived and i.visible and i.published_version is not null
 cross join lateral (values(p.starts_at),(p.ends_at)) dates(boundary) where p.location_key=p_location and boundary>now()),
 'location',(select to_jsonb(l) from famo_private.visual_locations l where key=p_location and enabled),
 'items',coalesce((select jsonb_agg(t.payload order by t.sort_order,t.id) from (
  select i.id,p.sort_order,(v.body-'placements')||jsonb_build_object('id',i.id,'version',v.number,'order',p.sort_order,'start',p.starts_at,'end',p.ends_at,
   'image',case when a.id is null then null else jsonb_build_object('source',a.source,'uri',a.uri) end,
   'mobile_image',case when m.id is null then null else jsonb_build_object('source',m.source,'uri',m.uri) end) payload
  from famo_private.visual_placements p join famo_private.visual_locations l on l.key=p.location_key and l.enabled
  join famo_private.visual_items i on i.id=p.item_id and not i.archived and i.visible
  join famo_private.visual_versions v on v.id=i.published_version
  left join famo_private.visual_assets a on a.id=nullif(v.body->>'asset_id','')::uuid
  left join famo_private.visual_assets m on m.id=nullif(v.body->>'mobile_asset_id','')::uuid
  where p.location_key=p_location and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now())
  order by p.sort_order,i.id limit 100) t),'[]'::jsonb));
$$;
create function famo_private.visual_asset_public(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.visual_assets a join famo_private.visual_versions v on v.body->>'asset_id'=a.id::text or v.body->>'mobile_asset_id'=a.id::text
 join famo_private.visual_items i on i.published_version=v.id and not i.archived and i.visible
 join famo_private.visual_placements p on p.item_id=i.id join famo_private.visual_locations l on l.key=p.location_key and l.enabled
 where a.source='storage' and a.uri=p_path and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now()));
$$;
-- SQL-standard bodies resolve private function references at creation, avoiding a new anon schema grant.
create function public.visual_content(p_location text) returns jsonb language sql stable security invoker set search_path='' return famo_private.visual_read(p_location);
create function public.admin_visual_content(p_action text,p_payload jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' return famo_private.visual_admin(p_action,p_payload);
revoke all on function famo_private.can_manage_visuals(),famo_private.validate_visual(jsonb),famo_private.visual_admin(text,jsonb),famo_private.visual_read(text),famo_private.visual_asset_public(text),public.visual_content(text),public.admin_visual_content(text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.can_manage_visuals(),famo_private.visual_asset_public(text),famo_private.visual_read(text),public.visual_content(text) to anon,authenticated;
grant execute on function famo_private.visual_admin(text,jsonb),public.admin_visual_content(text,jsonb) to authenticated;
create policy visual_asset_read on storage.objects for select to anon,authenticated using(bucket_id='admin-content' and name like 'visual-content/%' and (famo_private.can_manage_visuals() or famo_private.visual_asset_public(name)));
create policy visual_asset_read_boundary on storage.objects as restrictive for select to anon,authenticated using(bucket_id<>'admin-content' or name not like 'visual-content/%' or famo_private.can_manage_visuals() or famo_private.visual_asset_public(name));
create policy visual_asset_upload on storage.objects for insert to authenticated with check(bucket_id='admin-content' and famo_private.can_manage_visuals() and name ~ ('^visual-content/'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$'));
-- Immutable uploads: replacement uses a new object, keeping published versions intact.
create policy visual_asset_no_update on storage.objects as restrictive for update to anon,authenticated using(bucket_id<>'admin-content' or name not like 'visual-content/%') with check(bucket_id<>'admin-content' or name not like 'visual-content/%');
create policy visual_asset_no_delete on storage.objects as restrictive for delete to anon,authenticated using(bucket_id<>'admin-content' or name not like 'visual-content/%');

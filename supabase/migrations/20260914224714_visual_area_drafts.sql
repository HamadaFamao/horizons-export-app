-- Additive Application Area workflow; legacy item APIs/public delivery remain intact.
set lock_timeout='3s';
create table famo_private.visual_area_drafts (
 area text primary key, revision bigint not null default 1,
 entries jsonb not null default '[]', preview_revision bigint,
 last_save_id uuid, updated_by uuid, updated_at timestamptz not null default now(),
 check(jsonb_typeof(entries)='array' and jsonb_array_length(entries)<=500)
);
create table famo_private.visual_area_releases (
 id bigint generated always as identity primary key,
 area text not null references famo_private.visual_area_drafts(area),
 request_id uuid not null, draft_revision bigint not null,
 snapshot jsonb not null, published_by uuid not null, published_at timestamptz not null default now(),
 unique(area,request_id)
);
alter table famo_private.visual_area_drafts enable row level security;
alter table famo_private.visual_area_releases enable row level security;
revoke all on famo_private.visual_area_drafts,famo_private.visual_area_releases from public,anon,authenticated;

create function famo_private.visual_area_reply(p_area text) returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(d)||jsonb_build_object(
 'locations',(select coalesce(jsonb_agg(l order by l.label),'[]') from famo_private.visual_locations l where split_part(l.key,'.',1)=p_area),
 'available_locations',(select coalesce(jsonb_agg(l order by l.label),'[]') from famo_private.visual_locations l),
 'shared_areas',(select coalesce(jsonb_agg(distinct other_area),'[]') from (select split_part(p->>'location','.',1) other_area from jsonb_array_elements(d.entries)e cross join lateral jsonb_array_elements(e->'body'->'placements')p where (e->>'pending')::boolean union select split_part(p.location_key,'.',1) from famo_private.visual_placements p where exists(select 1 from jsonb_array_elements(d.entries)e where e->>'id'=p.item_id::text and (e->>'pending')::boolean)) usages where other_area<>p_area),
 'assets',(select coalesce(jsonb_agg(a),'[]') from famo_private.visual_assets a where exists(select 1 from jsonb_array_elements(d.entries)e where a.id::text in(e->'body'->>'asset_id',e->'body'->>'mobile_asset_id'))),
 'conflicts',(select coalesce(jsonb_agg(e->>'id'),'[]') from jsonb_array_elements(d.entries)e left join famo_private.visual_items i on i.id=(e->>'id')::uuid where coalesce(i.revision,0)<>(e->>'base_revision')::int),
 'releases',(select coalesce(jsonb_agg(r),'[]') from(select id,draft_revision,published_at from famo_private.visual_area_releases where area=p_area order by id desc limit 20)r))
 from famo_private.visual_area_drafts d where area=p_area;
$$;

create function public.admin_visual_area(p_action text,p_area text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare d famo_private.visual_area_drafts%rowtype; e jsonb; patch jsonb; next_entries jsonb; v famo_private.visual_items%rowtype;
 result jsonb; version_body jsonb; request uuid; entry_id uuid; idx int; needs_shared boolean:=false;
begin
 if not famo_private.can_manage_visuals() then raise exception 'visual_management_required' using errcode='42501'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4194304 then raise exception 'visual_invalid_request'; end if;
 if p_action='media_usage' then
  if jsonb_typeof(p_payload->'asset_ids') is distinct from 'array' or jsonb_array_length(p_payload->'asset_ids')>100 then raise exception 'visual_invalid_request'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('asset_id',a.id,'area',usage_draft.area,'item_id',usage_entry->>'id','title',usage_entry->'body'->>'title')),'[]') from famo_private.visual_area_drafts usage_draft cross join lateral jsonb_array_elements(usage_draft.entries)usage_entry join famo_private.visual_assets a on a.id::text in(usage_entry->'body'->>'asset_id',usage_entry->'body'->>'mobile_asset_id') where a.id::text in(select jsonb_array_elements_text(p_payload->'asset_ids')));
 end if;
 if p_area is null or not exists(select 1 from famo_private.visual_locations where split_part(key,'.',1)=p_area) then raise exception 'visual_area_missing'; end if;
 insert into famo_private.visual_area_drafts(area,entries,updated_by)
 select p_area,coalesce(jsonb_agg(jsonb_build_object('id',i.id,'base_revision',i.revision,'body',i.draft,'visible',i.visible,'archived',i.archived,'pending',i.phase in('Draft','Preview')) order by i.id),'[]'),auth.uid()
 from famo_private.visual_items i where exists(select 1 from jsonb_array_elements(i.draft->'placements')p where split_part(p->>'location','.',1)=p_area)
 or exists(select 1 from famo_private.visual_placements p where p.item_id=i.id and split_part(p.location_key,'.',1)=p_area)
 on conflict(area) do nothing;
 select * into d from famo_private.visual_area_drafts where area=p_area for update;
 if p_action='get' then
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'base_revision',i.revision,'body',i.draft,'visible',i.visible,'archived',i.archived,'pending',i.phase in('Draft','Preview')) order by i.id),'[]') into next_entries
  from famo_private.visual_items i where not exists(select 1 from jsonb_array_elements(d.entries) existing where existing->>'id'=i.id::text)
  and (exists(select 1 from jsonb_array_elements(i.draft->'placements')p where split_part(p->>'location','.',1)=p_area) or exists(select 1 from famo_private.visual_placements p where p.item_id=i.id and split_part(p.location_key,'.',1)=p_area));
  if jsonb_array_length(next_entries)>0 then update famo_private.visual_area_drafts set entries=entries||next_entries,revision=revision+1,preview_revision=null,last_save_id=null,updated_at=now() where area=p_area; end if;
  return famo_private.visual_area_reply(p_area);
 end if;
 request:=nullif(p_payload->>'request_id','')::uuid;
 if p_action='save' and request is not null and d.last_save_id=request then return famo_private.visual_area_reply(p_area); end if;
 if p_action='publish' and request is not null and exists(select 1 from famo_private.visual_area_releases where area=p_area and request_id=request) then return famo_private.visual_area_reply(p_area); end if;
 if d.revision is distinct from (p_payload->>'revision')::bigint then raise exception 'visual_area_stale' using errcode='40001'; end if;
 next_entries:=d.entries;
 if p_action='save' then
  if request is null or jsonb_typeof(p_payload->'patches') is distinct from 'array' then raise exception 'visual_invalid_request'; end if;
  for patch in select value from jsonb_array_elements(p_payload->'patches') loop
   entry_id:=(patch->>'id')::uuid;
   if entry_id is null then raise exception 'visual_invalid_request'; end if;
   select (ordinality-1)::int,value into idx,e from jsonb_array_elements(next_entries) with ordinality where value->>'id'=entry_id::text;
   if e is null then
    if exists(select 1 from famo_private.visual_items where id=entry_id) then raise exception 'visual_area_membership'; end if;
    e:=jsonb_build_object('id',entry_id,'base_revision',0,'visible',true,'archived',false);
   end if;
   -- Autosave accepts incomplete text; full content/link/date validation happens before Preview/Publish.
   if jsonb_typeof(patch->'body') is distinct from 'object' or pg_column_size(patch->'body')>32768
    or jsonb_typeof(patch->'body'->'placements') is distinct from 'array'
    or not exists(select 1 from jsonb_array_elements(patch->'body'->'placements')p where split_part(p->>'location','.',1)=p_area)
    then raise exception 'visual_area_membership'; end if;
   e:=e||jsonb_build_object('body',patch->'body','visible',coalesce((patch->>'visible')::boolean,true),'archived',coalesce((patch->>'archived')::boolean,false),'pending',true);
   if idx is null then next_entries:=next_entries||jsonb_build_array(e); else next_entries:=jsonb_set(next_entries,array[idx::text],e); end if;
  end loop;
  update famo_private.visual_area_drafts set entries=next_entries,revision=revision+1,preview_revision=null,last_save_id=request,updated_by=auth.uid(),updated_at=now() where area=p_area;
 elsif p_action='resolve' then
  entry_id:=(p_payload->>'id')::uuid;
  select (ordinality-1)::int,value into idx,e from jsonb_array_elements(next_entries) with ordinality where value->>'id'=entry_id::text;
  if e is null then raise exception 'visual_area_membership'; end if;
  select * into strict v from famo_private.visual_items where id=entry_id for update;
  if p_payload->>'choice'='latest' then e:=e||jsonb_build_object('body',v.draft,'visible',v.visible,'archived',v.archived,'pending',v.phase in('Draft','Preview'));
  elsif p_payload->>'choice'='draft' then e:=e||jsonb_build_object('pending',true);
  else raise exception 'visual_invalid_request'; end if;
  e:=e||jsonb_build_object('base_revision',v.revision);
  update famo_private.visual_area_drafts set entries=jsonb_set(next_entries,array[idx::text],e),revision=revision+1,preview_revision=null,last_save_id=null,updated_by=auth.uid(),updated_at=now() where area=p_area;
 elsif p_action in('preview','publish') then
  if p_action='publish' and (request is null or d.preview_revision is distinct from d.revision) then raise exception 'visual_area_preview_required'; end if;
  -- Deterministic lock order prevents cross-area deadlocks for shared visuals.
  perform 1 from famo_private.visual_items i where exists(select 1 from jsonb_array_elements(d.entries) snapshot_entry where snapshot_entry->>'id'=i.id::text and (snapshot_entry->>'pending')::boolean) order by i.id for update;
  for e in select value from jsonb_array_elements(d.entries) where (value->>'pending')::boolean order by value->>'id' loop
   select * into v from famo_private.visual_items where id=(e->>'id')::uuid;
   if coalesce(v.revision,0)<>(e->>'base_revision')::int then raise exception 'visual_area_conflict' using errcode='40001'; end if;
   if not (e->>'archived')::boolean then perform famo_private.validate_visual(e->'body'); end if;
   if exists(select 1 from jsonb_array_elements(e->'body'->'placements')p where split_part(p->>'location','.',1)<>p_area)
    or exists(select 1 from famo_private.visual_placements p where p.item_id=v.id and split_part(p.location_key,'.',1)<>p_area) then needs_shared:=true; end if;
  end loop;
  if p_action='preview' then update famo_private.visual_area_drafts set preview_revision=revision where area=p_area;
  else
   if needs_shared and coalesce((p_payload->>'confirm_shared')::boolean,false) is not true then raise exception 'visual_area_shared_confirmation'; end if;
   for e in select value from jsonb_array_elements(d.entries) where (value->>'pending')::boolean order by value->>'id' loop
    entry_id:=(e->>'id')::uuid;
    if (e->>'archived')::boolean and (e->>'base_revision')::int>0 then
     result:=famo_private.visual_admin('archive',jsonb_build_object('id',entry_id,'revision',e->'base_revision'));
    elsif not (e->>'archived')::boolean then
     result:=famo_private.visual_admin('save',jsonb_build_object('id',entry_id,'revision',e->'base_revision','body',e->'body'));
     result:=famo_private.visual_admin('preview',jsonb_build_object('id',entry_id,'revision',result->'revision'));
     result:=famo_private.visual_admin('publish',jsonb_build_object('id',entry_id,'revision',result->'revision'));
     if not (e->>'visible')::boolean then result:=famo_private.visual_admin('visibility',jsonb_build_object('id',entry_id,'revision',result->'revision','visible',false)); end if;
    else result:=jsonb_build_object('revision',0);
    end if;
    select (ordinality-1)::int into idx from jsonb_array_elements(next_entries) with ordinality where value->>'id'=entry_id::text;
    next_entries:=jsonb_set(next_entries,array[idx::text],e||jsonb_build_object('base_revision',result->'revision','pending',false));
   end loop;
   insert into famo_private.visual_area_releases(area,request_id,draft_revision,snapshot,published_by) values(p_area,request,d.revision,d.entries,auth.uid());
   update famo_private.visual_area_drafts set entries=next_entries,revision=revision+1,preview_revision=null,last_save_id=null,updated_by=auth.uid(),updated_at=now() where area=p_area;
  end if;
 else raise exception 'visual_invalid_action';
 end if;
 return famo_private.visual_area_reply(p_area);
end $$;
revoke all on function famo_private.visual_area_reply(text),public.admin_visual_area(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_visual_area(text,text,jsonb) to authenticated;

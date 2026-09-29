-- LOCAL ONLY. Additive presentation catalog; never writes Gift/Wallet/Bag data.
-- No blind db push. Fresh target review and explicit deployment approval required.
begin;
set local lock_timeout='5s';

create function famo_private.virtual_asset_manifest_valid(m jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare a jsonb; k text; v jsonb; target text; ids text[]='{}';
begin
 if m is null or jsonb_typeof(m)<>'object' or m-'schemaVersion'-'assets'<>'{}'::jsonb
 or m->'schemaVersion' is distinct from '1'::jsonb or jsonb_typeof(m->'assets') is distinct from 'array' then return false;end if;
 if jsonb_array_length(m->'assets')>16 then return false;end if;
 for a in select value from jsonb_array_elements(m->'assets') loop
  if jsonb_typeof(a)<>'object' or a-array['id','role','variant','uri','mime','width','height','durationMs','bytes','alpha','audio','sha256','fallback','reducedMotion','anchor','safeBounds']<>'{}'::jsonb then return false;end if;
  if jsonb_typeof(a->'id') is distinct from 'string' or (a->>'id') !~ '^[a-z][a-z0-9_-]{0,63}$' or a->>'id'=any(ids) then return false;end if;
  ids=array_append(ids,a->>'id');
  if coalesce(a->>'role','') not in ('thumbnail','fallback','static','preview','animation','fullscreen','entrance','equipped-preview')
  or coalesce(a->>'variant','') not in ('universal','portrait','landscape')
  or coalesce(a->>'mime','') not in ('image/png','image/webp','image/jpeg','image/gif','video/mp4','video/webm','application/lottie+json','application/dotlottie+zip') then return false;end if;
  if jsonb_typeof(a->'uri') is distinct from 'string' or length(a->>'uri')>2048
  or (a->>'uri') !~ '^(https://[a-zA-Z0-9.-]+/|/)[a-zA-Z0-9/_.()-]+$'
  or (a->>'uri') ~ '(^|/)\.\.(/|$)' or (a->>'uri') like '//%' then return false;end if;
  if jsonb_typeof(a->'sha256') is distinct from 'string' or (a->>'sha256') !~ '^[a-f0-9]{64}$' then return false;end if;
  foreach k in array array['width','height'] loop
   if jsonb_typeof(a->k) is distinct from 'number' or (a->>k) !~ '^[1-9][0-9]{0,4}$' or (a->>k)::int>16384 then return false;end if;
  end loop;
  foreach k in array array['durationMs','bytes'] loop
   if a ? k and (jsonb_typeof(a->k) is distinct from 'number' or (a->>k) !~ '^[1-9][0-9]{0,11}$') then return false;end if;
  end loop;
  foreach k in array array['alpha','audio'] loop
   if a ? k and jsonb_typeof(a->k)<>'boolean' then return false;end if;
  end loop;
  if a ? 'anchor' and coalesce(a->>'anchor','') not in ('center','sender','recipient','stage') then return false;end if;
  if a ? 'safeBounds' then
   v=a->'safeBounds';
   if jsonb_typeof(v)<>'object' or v-array['x','y','width','height']<>'{}'::jsonb then return false;end if;
   foreach k in array array['x','y','width','height'] loop
    if jsonb_typeof(v->k) is distinct from 'number' or (v->>k)::numeric<0 or (v->>k)::numeric>1 then return false;end if;
   end loop;
   if (v->>'width')::numeric=0 or (v->>'height')::numeric=0 or (v->>'x')::numeric+(v->>'width')::numeric>1 or (v->>'y')::numeric+(v->>'height')::numeric>1 then return false;end if;
  end if;
  if a->>'mime' not in ('image/png','image/webp','image/jpeg') then
   if not (a ?& array['durationMs','fallback','reducedMotion']) or (a->>'durationMs')::numeric>30000 then return false;end if;
  end if;
 end loop;
 for a in select value from jsonb_array_elements(m->'assets') loop
  foreach k in array array['fallback','reducedMotion'] loop
   if a ? k then
    if jsonb_typeof(a->k)<>'string' then return false;end if;
    target=a->>k;
    if target=a->>'id' or not exists(select 1 from jsonb_array_elements(m->'assets') b where b->>'id'=target and b->>'mime' in ('image/png','image/webp','image/jpeg')) then return false;end if;
   end if;
  end loop;
 end loop;
 return true;
exception when others then return false;
end$$;
revoke all on function famo_private.virtual_asset_manifest_valid(jsonb) from public,anon,authenticated,service_role;

create table famo_private.virtual_items(
 id uuid primary key default gen_random_uuid(),
 code text not null unique check(code ~ '^[a-z][a-z0-9_-]{0,79}$'),
 family text not null check(family in ('gift','vehicle','entrance','profile-frame','badge','title','chat-bubble','name-effect','room-effect','live-effect','collectible','trophy')),
 gift_id bigint unique references public.gift_catalog(id) on delete restrict,
 status text not null default 'draft' check(status in ('draft','active','retired')),
 created_at timestamptz not null default now(),
 check((family='gift')=(gift_id is not null))
);
create table famo_private.virtual_item_revisions(
 item_id uuid not null references famo_private.virtual_items(id) on delete restrict,
 revision integer not null check(revision>0),
 display_name text not null check(length(btrim(display_name)) between 1 and 160),
 description text not null default '' check(length(description)<=2000),
 surfaces text[] not null default '{}' check(surfaces <@ array['profile','chat','post','voice-room','classic-live','inventory']::text[]),
 availability text[] not null default '{}' check(availability <@ array['general','vip','limited','exclusive','reward-only','competition-only','achievement-only','event-campaign','never-purchasable']::text[]),
 presentation text not null default 'static' check(presentation in ('static','animated','fullscreen')),
 interaction text not null default 'single' check(interaction in ('single','combo','interactive','room-reactive')),
 asset_manifest jsonb not null default '{"schemaVersion":1,"assets":[]}' check(famo_private.virtual_asset_manifest_valid(asset_manifest)),
 source_rights text not null default 'unverified' check(length(source_rights) between 1 and 2000),
 created_at timestamptz not null default now(),
 primary key(item_id,revision)
);
alter table famo_private.virtual_items enable row level security;
alter table famo_private.virtual_item_revisions enable row level security;
revoke all on famo_private.virtual_items,famo_private.virtual_item_revisions from public,anon,authenticated,service_role;

create function famo_private.virtual_catalog_immutable()
returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='INSERT' then
  perform 1 from famo_private.virtual_items where id=new.item_id for update;
  if new.revision<>(select coalesce(max(revision),0)+1 from famo_private.virtual_item_revisions where item_id=new.item_id) then raise exception 'virtual_revision_sequence';end if;
  return new;
 end if;
 if tg_table_name='virtual_item_revisions' or tg_op='DELETE' then raise exception 'virtual_catalog_append_only';end if;
 if (new.id,new.code,new.family,new.gift_id,new.created_at) is distinct from (old.id,old.code,old.family,old.gift_id,old.created_at) then raise exception 'virtual_item_identity_immutable';end if;
 if old.status='retired' and new.status<>'retired' then raise exception 'virtual_item_retired';end if;
 return new;
end$$;
revoke all on function famo_private.virtual_catalog_immutable() from public,anon,authenticated,service_role;
create trigger virtual_item_identity before update or delete on famo_private.virtual_items for each row execute function famo_private.virtual_catalog_immutable();
create trigger virtual_revision_immutable before insert or update or delete on famo_private.virtual_item_revisions for each row execute function famo_private.virtual_catalog_immutable();

-- Identity only. Current Gift metadata is read from the original table, never
-- copied into an economic or eligibility cache. Blank/Unicode Gift codes are safe.
insert into famo_private.virtual_items(code,family,gift_id,status)
 select 'gift-'||id,'gift',id,'active' from public.gift_catalog;
-- No fabricated dimensions, content hashes, rights or new asset readiness.
-- Existing Gift display stays on its legacy renderer; reviewed revisions are separate.

create function public.virtual_catalog_read()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid=auth.uid(); result jsonb;begin
 if actor is null then raise exception 'not_authorized' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',i.id,'code',i.code,'family',i.family,'giftId',i.gift_id,'status',i.status,
 'revision',r.revision,'displayName',case when i.family='gift' then g.name_en else r.display_name end,
 'description',coalesce(r.description,''),'surfaces',case when i.family='gift' then
 to_jsonb(array_remove(array[case when g.is_room_gift_enabled then 'voice-room' end,case when g.is_room_gift_enabled then 'classic-live' end,case when g.is_profile_gift_enabled then 'profile' end],null)) else to_jsonb(r.surfaces) end,
 'availability',case when i.family='gift' then jsonb_build_object('authority','gift_catalog','active',g.is_active,'category',g.category,'vipOnly',g.is_vip_only,'exclusive',g.is_exclusive,'exclusiveUntil',g.exclusive_valid_until,'bagOnly',g.bag_only,'lucky',g.is_lucky) else jsonb_build_object('tags',r.availability) end,
 'purchaseAuthorized',false,'presentation',r.presentation,'interaction',r.interaction,
 'legacyPresentation',case when i.family='gift' then jsonb_build_object('animationType',g.animation_type,'assetType',g.animation_asset_type,'durationMs',g.animation_duration_ms) end,
 'legacyAssets',case when i.family='gift' then jsonb_build_object('icon',g.icon_url,'animation',g.animation_asset_url,'verified',false) end,
 'assetManifest',r.asset_manifest,'assetReadiness',case when r.revision is null or jsonb_array_length(r.asset_manifest->'assets')=0 then 'unreviewed' else 'contract-validated-not-device-accepted' end
 ) order by i.code),'[]'::jsonb) into result
 from famo_private.virtual_items i
 left join public.gift_catalog g on g.id=i.gift_id
 left join lateral(select * from famo_private.virtual_item_revisions v where v.item_id=i.id order by revision desc limit 1) r on true
 where i.status='active' and (i.family<>'gift' and r.revision is not null or i.family='gift' and g.is_active=true
 and (not coalesce(g.is_exclusive,false) or g.exclusive_user_id=actor));
 return result;
end$$;
revoke all on function public.virtual_catalog_read() from public,anon,authenticated,service_role;
grant execute on function public.virtual_catalog_read() to authenticated;

-- Own Bag only, no arbitrary user parameter. LEFT JOIN preserves unmapped and
-- retired/inactive gifts without claiming they are currently sendable.
create function public.virtual_bag_read()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid=auth.uid();result jsonb;begin
 if actor is null then raise exception 'not_authorized' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('bagId',b.id,'giftId',b.gift_id,
 'itemId',i.id,'itemStatus',i.status,'quantity',b.quantity,'acquiredAt',b.acquired_at,
 'acquiredFrom',b.acquired_from,'provenance','legacy-aggregate-no-grant-history',
 'giftActive',g.is_active,'bagOnly',g.bag_only) order by b.id),'[]'::jsonb) into result
 from public.user_bag_items b left join famo_private.virtual_items i on i.gift_id=b.gift_id
 left join public.gift_catalog g on g.id=b.gift_id where b.user_id=actor and b.quantity>0;
 return result;
end$$;
revoke all on function public.virtual_bag_read() from public,anon,authenticated,service_role;
grant execute on function public.virtual_bag_read() to authenticated;
commit;

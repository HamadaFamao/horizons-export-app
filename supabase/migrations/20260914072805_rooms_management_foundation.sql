-- Rooms foundation. Apply only after the duplicate-owner preflight is resolved.
-- Entire file must run in ONE transaction. See docs/rooms-backend-foundation.md.
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- One-time, explicitly approved development-data resolution, never a future rule.
-- Lock before snapshot/resolution so concurrent owner changes cannot move the target.
lock table public.live_rooms in share row exclusive mode;
create schema if not exists famo_private;
create table famo_private.room_development_resolution_20260914 (
  room_id uuid primary key,
  original_row jsonb not null,
  resolved_at timestamptz not null default clock_timestamp()
);
alter table famo_private.room_development_resolution_20260914 enable row level security;
revoke all on famo_private.room_development_resolution_20260914 from public,anon,authenticated;

alter table public.live_rooms
  add column description text not null default '',
  add column category text,
  add column status text,
  add column visibility text not null default 'public',
  add column metadata jsonb not null default '{}'::jsonb;
update public.live_rooms set status = case when is_active then 'active' else 'archived' end;
do $$
declare account record; owners uuid[]; keep_room uuid; room_count integer;
begin
  for account in select * from (values ('laila',2),('hayah',3)) as approved(name,expected_count) loop
    select array_agg(id) into owners from public.profiles where lower(name)=account.name;
    -- No matching account is useful for clean installations; unknown duplicates still fail below.
    if owners is null then continue; end if;
    if cardinality(owners)<>1 then raise exception 'development_owner_ambiguous: %',account.name; end if;
    select count(*) into room_count from public.live_rooms where owner_user_id=owners[1] and is_active;
    if room_count<>account.expected_count then raise exception 'development_rooms_changed: %',account.name; end if;
    select id into keep_room from public.live_rooms where owner_user_id=owners[1] and is_active order by created_at,id limit 1;
    insert into famo_private.room_development_resolution_20260914(room_id,original_row)
      select id,to_jsonb(r) from public.live_rooms r where owner_user_id=owners[1] and is_active and id<>keep_room;
    update public.live_rooms set status='draft',is_active=false where owner_user_id=owners[1] and is_active and id<>keep_room;
  end loop;
  if exists(select 1 from public.live_rooms where is_active group by owner_user_id having count(*)>1) then
    raise exception 'rooms_duplicate_active_owners: unapproved duplicate owners remain';
  end if;
end $$;
alter table public.live_rooms
  alter column status set not null,
  add constraint live_rooms_status_valid check (status in ('active','archived','draft')),
  add constraint live_rooms_visibility_valid check (visibility in ('public','hidden')),
  add constraint live_rooms_status_active_consistent check (is_active = (status = 'active')),
  add constraint live_rooms_description_size check (char_length(description) <= 2000),
  add constraint live_rooms_category_valid check (category is null or category ~ '^[a-z][a-z0-9_-]{0,63}$'),
  add constraint live_rooms_metadata_object check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 16384);

-- A real uniqueness guarantee protects INSERT, reopening, transfer and races.
create unique index live_rooms_one_active_owner on public.live_rooms(owner_user_id) where is_active;
drop trigger enforce_single_active_room on public.live_rooms;
-- Keep its old function for rollback; the index replaces its INSERT-only check.

create schema if not exists famo_private;
grant usage on schema famo_private to authenticated;
create function famo_private.can_manage_rooms() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p
    left join public.staff_user_permissions u on u.user_id = p.id
    left join public.admin_role_permissions r on r.role = p.staff_role
    where p.id = auth.uid() and (
      p.isadmin = true or (p.staff_role is not null and coalesce(u.can_manage_rooms,r.can_manage_rooms,false))
    )
  );
$$;
revoke all on function famo_private.can_manage_rooms() from public,anon;
grant execute on function famo_private.can_manage_rooms() to authenticated;

create table if not exists famo_private.room_ownership_history (
  id bigint generated always as identity primary key,
  room_id uuid not null,
  previous_owner uuid not null,
  new_owner uuid not null,
  changed_by uuid,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists room_ownership_history_room on famo_private.room_ownership_history(room_id,changed_at);
alter table famo_private.room_ownership_history enable row level security;
revoke all on famo_private.room_ownership_history from public,anon,authenticated;

create function famo_private.normalize_room_management() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status is null then
      new.status := case when new.is_active then 'active' else 'archived' end;
    else
      new.is_active := new.status = 'active';
    end if;
  elsif new.status is distinct from old.status then
    if new.is_active is distinct from old.is_active and new.is_active <> (new.status = 'active') then
      raise exception 'room_status_conflict' using errcode = '22023';
    end if;
    new.is_active := new.status = 'active';
  elsif new.is_active is distinct from old.is_active then
    new.status := case when new.is_active then 'active' else 'archived' end;
  end if;

  if tg_op = 'UPDATE' and new.owner_user_id is distinct from old.owner_user_id then
    if not famo_private.can_manage_rooms() then
      raise exception 'room_management_required' using errcode = '42501';
    end if;
    -- Former owner must not retain an independently stored admin/mod grant.
    update public.live_room_roles set is_active = false, revoked_at = clock_timestamp()
      where room_id = old.id and user_id = old.owner_user_id
      and lower(role) in ('admin','mod') and is_active;
    insert into famo_private.room_ownership_history(room_id,previous_owner,new_owner,changed_by)
      values(old.id,old.owner_user_id,new.owner_user_id,auth.uid());
  end if;
  return new;
end $$;
revoke all on function famo_private.normalize_room_management() from public,anon,authenticated;
create trigger normalize_room_management before insert or update on public.live_rooms
  for each row execute function famo_private.normalize_room_management();

-- Restrictive gate intersects existing policies instead of granting more access.
create policy rooms_management_visibility on public.live_rooms as restrictive for select to authenticated
  using ((status = 'active' and visibility = 'public') or owner_user_id = (select auth.uid()) or (select famo_private.can_manage_rooms()));
create policy rooms_management_owner_read on public.live_rooms for select to authenticated
  using (owner_user_id = (select auth.uid()));

create function famo_private.admin_manage_room(
  p_action text, p_room_id uuid, p_values jsonb, p_expected_updated_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_room public.live_rooms; v_key text;
begin
  if not famo_private.can_manage_rooms() then
    raise exception 'room_management_required' using errcode = '42501';
  end if;
  if p_room_id is null or p_action is null or p_action not in ('create','update','transfer')
    or p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception 'invalid_room_request' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_values) loop
    if v_key <> all(array['title','description','category','avatar_url','background_url','status','visibility','metadata','owner_user_id']) then
      raise exception 'unsupported_room_field: %', v_key using errcode = '22023';
    end if;
  end loop;
  if p_action = 'transfer' and (not p_values ? 'owner_user_id' or p_values - 'owner_user_id' <> '{}'::jsonb) then
    raise exception 'transfer_requires_owner_only' using errcode = '22023';
  end if;
  if p_action = 'update' and p_values ? 'owner_user_id' then
    raise exception 'use_room_transfer' using errcode = '22023';
  end if;
  if p_values ? 'title' and (coalesce(btrim(p_values->>'title'),'') = '' or char_length(p_values->>'title') > 120) then
    raise exception 'invalid_room_title' using errcode = '22023';
  end if;
  foreach v_key in array array['avatar_url','background_url'] loop
    if p_values ? v_key and p_values->>v_key is not null and p_values->>v_key !~ '^https://[^[:space:]]+$' then
      raise exception 'invalid_room_image_url' using errcode = '22023';
    end if;
  end loop;
  if p_action = 'create' then
    if coalesce(btrim(p_values->>'title'),'') = '' or p_values->>'owner_user_id' is null then
      raise exception 'room_title_and_owner_required' using errcode = '22023';
    end if;
    insert into public.live_rooms(id,owner_user_id,title,description,category,avatar_url,background_url,status,visibility,metadata)
    values(p_room_id,(p_values->>'owner_user_id')::uuid,btrim(p_values->>'title'),
      coalesce(p_values->>'description',''),p_values->>'category',p_values->>'avatar_url',p_values->>'background_url',
      coalesce(p_values->>'status','active'),coalesce(p_values->>'visibility','public'),coalesce(p_values->'metadata','{}'::jsonb))
    returning * into v_room;
    -- Existing room INSERT trigger creates seats and assigns public_room_id.
  else
    select * into v_room from public.live_rooms where id = p_room_id for update;
    if not found then raise exception 'room_not_found' using errcode = 'P0002'; end if;
    if p_expected_updated_at is null or v_room.updated_at is distinct from p_expected_updated_at then
      raise exception 'room_changed_reload' using errcode = '40001';
    end if;
    update public.live_rooms set
      title = case when p_values ? 'title' then btrim(p_values->>'title') else title end,
      description = case when p_values ? 'description' then p_values->>'description' else description end,
      category = case when p_values ? 'category' then p_values->>'category' else category end,
      avatar_url = case when p_values ? 'avatar_url' then p_values->>'avatar_url' else avatar_url end,
      background_url = case when p_values ? 'background_url' then p_values->>'background_url' else background_url end,
      status = case when p_values ? 'status' then p_values->>'status' else status end,
      visibility = case when p_values ? 'visibility' then p_values->>'visibility' else visibility end,
      metadata = case when p_values ? 'metadata' then p_values->'metadata' else metadata end,
      owner_user_id = case when p_action = 'transfer' then (p_values->>'owner_user_id')::uuid else owner_user_id end
      where id = p_room_id returning * into v_room;
  end if;
  -- Never expose stored PINs through the administrative response contract.
  return to_jsonb(v_room) - array['pin_hash','lock_pin'];
end $$;
revoke all on function famo_private.admin_manage_room(text,uuid,jsonb,timestamptz) from public,anon;
grant execute on function famo_private.admin_manage_room(text,uuid,jsonb,timestamptz) to authenticated;
create function public.admin_manage_room(p_action text,p_room_id uuid,p_values jsonb default '{}',p_expected_updated_at timestamptz default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select famo_private.admin_manage_room(p_action,p_room_id,p_values,p_expected_updated_at);
$$;
revoke all on function public.admin_manage_room(text,uuid,jsonb,timestamptz) from public,anon;
grant execute on function public.admin_manage_room(text,uuid,jsonb,timestamptz) to authenticated;

comment on column public.live_rooms.status is 'Operational state; open maps to legacy is_active=true. Closed/draft map to false.';
comment on column public.live_rooms.visibility is 'Public discovery or hidden; not a replacement for PIN access control or private Storage.';
comment on column public.live_rooms.category is 'Stable category slug for future Admin filtering; topic remains the owner-selected current activity.';
comment on column public.live_rooms.metadata is 'Non-secret future room presentation metadata, JSON object up to 16 KiB. Never authorization data.';


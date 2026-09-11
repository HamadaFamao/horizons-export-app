-- Ownership and membership must commit together. Legacy table names stay intact.
-- The existing self-profile UPDATE grant includes staff_role/isadmin. Protect
-- this authority before relying on it in the Manager-only transfer RPC.
create or replace function public.guard_profile_staff_authority()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.staff_role is not distinct from old.staff_role
    and new.isadmin is not distinct from old.isadmin then return new; end if;
  if tg_op = 'INSERT' and new.staff_role is null and coalesce(new.isadmin, false) = false then return new; end if;
  -- Trusted service operations and direct database maintenance retain access.
  if auth.role() = 'service_role' or (auth.uid() is null
    and coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'supabase_admin'))
  then return new; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()
    and (staff_role = 'manager' or isadmin = true))
  then raise exception 'staff_authority_change_requires_manager' using errcode = '42501'; end if;
  return new;
end;
$$;
revoke all on function public.guard_profile_staff_authority() from public, anon, authenticated;
create trigger guard_profile_staff_authority before insert or update of staff_role, isadmin on public.profiles
for each row execute function public.guard_profile_staff_authority();

create or replace function public.admin_transfer_family_leader(
  p_family_id uuid, p_new_leader_profile_id bigint, p_expected_owner_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_family public.agencies%rowtype;
  v_leader public.profiles%rowtype;
begin
  -- Match the existing Manager-only transfer control. No caller-supplied role.
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and staff_role = 'manager'
  ) then raise exception 'manager_required' using errcode = '42501'; end if;

  select * into v_family from public.agencies where id = p_family_id for update;
  if not found then raise exception 'family_not_found'; end if;
  if v_family.owner_user_id is distinct from p_expected_owner_id then
    raise exception 'family_owner_changed_refresh_required';
  end if;
  if not v_family.is_active or v_family.banned_at is not null then
    raise exception 'family_not_active';
  end if;

  -- Serializes two transfers targeting the same new leader as well.
  select * into v_leader from public.profiles where profile_id = p_new_leader_profile_id for update;
  if not found then raise exception 'leader_profile_not_found'; end if;
  if exists (select 1 from public.agencies where owner_user_id = v_leader.id and id <> p_family_id)
    or exists (select 1 from public.agency_memberships where user_id = v_leader.id and agency_id <> p_family_id and left_at is null)
  then raise exception 'leader_already_in_another_family'; end if;

  update public.agencies set owner_user_id = v_leader.id, updated_at = now() where id = p_family_id;
  insert into public.agency_memberships (agency_id, user_id, role, left_at)
    values (p_family_id, v_leader.id, 'owner', null)
    on conflict (agency_id, user_id) do update set role = 'owner', left_at = null,
      joined_at = case when agency_memberships.left_at is not null then now() else agency_memberships.joined_at end;
  -- A same-leader retry repairs membership without demoting that leader.
  if v_family.owner_user_id is distinct from v_leader.id then
    update public.agency_memberships set role = 'member'
      where agency_id = p_family_id and user_id = v_family.owner_user_id and left_at is null;
  end if;
  return jsonb_build_object('family_id', p_family_id, 'owner_user_id', v_leader.id,
    'owner', jsonb_build_object('id', v_leader.id, 'name', v_leader.name, 'profile_id', v_leader.profile_id));
end;
$$;
revoke all on function public.admin_transfer_family_leader(uuid, bigint, uuid) from public, anon;
grant execute on function public.admin_transfer_family_leader(uuid, bigint, uuid) to authenticated;

-- Do not let browser writes bypass the atomic transfer, including staff clients.
-- Existing staff name/ban controls retain their columns and existing RLS policy.
alter table public.agencies enable row level security;
create policy family_directory_read on public.agencies for select to authenticated
  using (is_active = true and banned_at is null);
revoke update on public.agencies from public, anon, authenticated;
revoke update (owner_user_id) on public.agencies from public, anon, authenticated;
grant update (name, is_active, banned_at, banned_by, ban_reason) on public.agencies to authenticated;

-- Existing leave/remove RPCs must not detach a current leader from their Family.
create or replace function public.guard_family_leader_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.agencies where id = old.agency_id and owner_user_id = old.user_id)
    and (tg_op = 'DELETE' or new.left_at is not null or new.role is distinct from 'owner'
      or new.user_id is distinct from old.user_id or new.agency_id is distinct from old.agency_id)
  then raise exception 'transfer_family_leadership_before_leaving'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_family_leader_membership() from public, anon, authenticated;
create trigger guard_family_leader_membership before update or delete on public.agency_memberships
for each row execute function public.guard_family_leader_membership();

-- Repair partial transfers already present, without moving users out of another
-- Family or changing is_agent, withdrawal preferences, wallets or past earnings.
do $$
declare v_family record;
begin
  for v_family in select a.id, a.owner_user_id from public.agencies a
    where a.is_active = true and a.banned_at is null and a.owner_user_id is not null
      and not exists (select 1 from public.agency_memberships m where m.agency_id = a.id
        and m.user_id = a.owner_user_id and m.role = 'owner' and m.left_at is null)
  loop
    if exists (select 1 from public.agency_memberships where user_id = v_family.owner_user_id and agency_id <> v_family.id and left_at is null)
      or exists (select 1 from public.agencies where owner_user_id = v_family.owner_user_id and id <> v_family.id)
    then raise exception 'conflicting_family_membership_requires_review'; end if;
    insert into public.agency_memberships (agency_id, user_id, role, left_at)
      values (v_family.id, v_family.owner_user_id, 'owner', null)
      on conflict (agency_id, user_id) do update set role = 'owner', left_at = null,
        joined_at = case when agency_memberships.left_at is not null then now() else agency_memberships.joined_at end;
  end loop;
end;
$$;

-- Both tables were absent from the live publication during the UAT review.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agencies') then
    alter publication supabase_realtime add table public.agencies;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agency_memberships') then
    alter publication supabase_realtime add table public.agency_memberships;
  end if;
end;
$$;

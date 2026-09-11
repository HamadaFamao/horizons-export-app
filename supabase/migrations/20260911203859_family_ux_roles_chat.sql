-- Family UX: reuse the existing chats, moderator records, replies and mentions.
-- No changes to wallets, payout rules, ownership or Family membership roles.
create schema if not exists famo_private;
revoke all on schema famo_private from public, anon;
grant usage on schema famo_private to authenticated;

alter table public.agency_chats add column if not exists moderators_only boolean not null default false;

create or replace function famo_private.family_role(p_family uuid, p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when a.owner_user_id = p_user then 'leader'
    when exists(select 1 from public.agency_memberships m where m.agency_id=a.id and m.user_id=p_user and m.left_at is null) then
      case when exists(select 1 from public.agency_chat_admins r where r.agency_id=a.id and r.user_id=p_user and r.is_active=true and r.revoked_at is null)
        then 'moderator' else 'member' end
    else null end
  from public.agencies a where a.id=p_family and a.is_active=true and a.banned_at is null and p_user is not null;
$$;

create or replace function famo_private.chat_role(p_chat uuid)
returns text language sql stable security definer set search_path = '' as $$
  select famo_private.family_role(c.agency_id, auth.uid()) from public.agency_chats c where c.id=p_chat;
$$;
revoke all on function famo_private.family_role(uuid,uuid), famo_private.chat_role(uuid) from public,anon;
grant execute on function famo_private.chat_role(uuid) to authenticated;

-- Additive Family boundary. Retain every existing policy and table grant.
-- Restrictive policies also cover legacy permissive referral policies, so the
-- requested moderator powers apply only inside the caller's current Family.
create policy family_chat_scope on public.agency_chats as restrictive for all to public using(famo_private.chat_role(id) is not null) with check(famo_private.chat_role(id) is not null);
create policy family_message_scope on public.agency_messages as restrictive for all to public using(famo_private.chat_role(chat_id) is not null) with check(famo_private.chat_role(chat_id) is not null);
create policy family_chat_read on public.agency_chats for select to authenticated using(famo_private.chat_role(id) is not null);
create policy family_message_read on public.agency_messages for select to authenticated using(famo_private.chat_role(chat_id) is not null);
create policy family_message_send on public.agency_messages for insert to authenticated with check(famo_private.chat_role(chat_id) is not null);
create policy family_message_delete_mark on public.agency_messages for update to authenticated using(famo_private.chat_role(chat_id) is not null) with check(famo_private.chat_role(chat_id) is not null);

create or replace function famo_private.guard_family_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_role text; v_profile bigint; v_family uuid; v_restricted boolean; v_id bigint;
begin
  select c.agency_id,c.moderators_only into v_family,v_restricted from public.agency_chats c where c.id=case when TG_OP='INSERT' then NEW.chat_id else OLD.chat_id end for share;
  v_role := famo_private.family_role(v_family,auth.uid());
  select profile_id into v_profile from public.profiles where id=auth.uid();
  if v_role is null or v_profile is null then raise exception 'family_membership_required'; end if;
  if TG_OP='DELETE' then raise exception 'use_delete_agency_message'; end if;
  if TG_OP='UPDATE' then
    if not (OLD.sender_profile_id=v_profile or v_role in ('leader','moderator')) then raise exception 'message_delete_not_allowed'; end if;
    -- Updates may only mark a message deleted. No impersonation, move or restore.
    if (to_jsonb(NEW)-array['deleted_at','deleted_by_profile_id','deleted_by_user_id','deleted_by']) is distinct from
       (to_jsonb(OLD)-array['deleted_at','deleted_by_profile_id','deleted_by_user_id','deleted_by'])
       or NEW.deleted_at is null or OLD.deleted_at is not null then raise exception 'message_update_not_allowed'; end if;
    NEW.deleted_at:=now(); NEW.deleted_by_profile_id:=v_profile;
    NEW.deleted_by_user_id:=auth.uid(); NEW.deleted_by:=auth.uid();
    NEW.content:=null; NEW.attachment_url:=null; NEW.mentions:=null; NEW.mentions_profile_ids:=null;
    return NEW;
  end if;
  if NEW.sender_profile_id is distinct from v_profile then raise exception 'message_sender_mismatch'; end if;
  if v_restricted and v_role not in ('leader','moderator') then raise exception 'moderators_only'; end if;
  if NEW.deleted_at is not null or NEW.deleted_by_profile_id is not null or NEW.deleted_by_user_id is not null or NEW.deleted_by is not null then raise exception 'invalid_message'; end if;
  if length(coalesce(NEW.content,''))>4000 then raise exception 'message_too_long'; end if;
  if NEW.content_type='text' and length(btrim(coalesce(NEW.content,'')))=0 then raise exception 'message_empty'; end if;
  if NEW.reply_to_message_id is not null and not exists(select 1 from public.agency_messages m where m.id=NEW.reply_to_message_id and m.chat_id=NEW.chat_id and m.deleted_at is null) then raise exception 'reply_unavailable'; end if;
  if coalesce(cardinality(NEW.mentions_profile_ids),0)>50 then raise exception 'too_many_mentions'; end if;
  foreach v_id in array coalesce(NEW.mentions_profile_ids,'{}'::bigint[]) loop
    if not exists(select 1 from public.profiles p where p.profile_id=v_id and famo_private.family_role(v_family,p.id) is not null) then raise exception 'mention_not_family_member'; end if;
  end loop;
  return NEW;
end $$;
create trigger family_message_guard before insert or update or delete on public.agency_messages for each row execute function famo_private.guard_family_message();
revoke all on function famo_private.guard_family_message() from public,anon,authenticated;

create or replace function famo_private.guard_family_moderator()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_user uuid;
begin
  v_family:=case when TG_OP='DELETE' then OLD.agency_id else NEW.agency_id end;
  v_user:=case when TG_OP='DELETE' then OLD.user_id else NEW.user_id end;
  perform 1 from public.agencies where id=v_family for update;
  -- A membership departure automatically revokes that member's moderator record.
  if TG_OP='UPDATE' and NEW.agency_id=OLD.agency_id and NEW.user_id=OLD.user_id and NEW.is_active=false and
    not exists(select 1 from public.agency_memberships m where m.agency_id=v_family and m.user_id=v_user and m.left_at is null) then return NEW; end if;
  if famo_private.family_role(v_family,auth.uid()) is distinct from 'leader' then raise exception 'family_leader_required'; end if;
  if TG_OP='DELETE' then return OLD; end if;
  if TG_OP='UPDATE' and (NEW.user_id<>OLD.user_id or NEW.agency_id<>OLD.agency_id) then raise exception 'moderator_identity_immutable'; end if;
  if NEW.is_active=true and NEW.revoked_at is null then
    if famo_private.family_role(v_family,v_user) is null then raise exception 'active_family_member_required'; end if;
    if famo_private.family_role(v_family,v_user)='leader' then raise exception 'leader_role_is_automatic'; end if;
    if (select count(*) from public.agency_chat_admins r where r.agency_id=v_family and r.user_id<>v_user and r.is_active=true and r.revoked_at is null)>=5 then raise exception 'admin_limit_reached'; end if;
    NEW.role:='mod';
  end if;
  return NEW;
end $$;
create trigger family_moderator_guard before insert or update or delete on public.agency_chat_admins for each row execute function famo_private.guard_family_moderator();
revoke all on function famo_private.guard_family_moderator() from public,anon,authenticated;

create or replace function famo_private.revoke_departed_moderator()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if OLD.left_at is null and NEW.left_at is not null then
    update public.agency_chat_admins set is_active=false,revoked_at=now() where agency_id=NEW.agency_id and user_id=NEW.user_id and is_active=true;
  end if;
  return NEW;
end $$;
create trigger family_moderator_departure after update of left_at on public.agency_memberships for each row execute function famo_private.revoke_departed_moderator();
revoke all on function famo_private.revoke_departed_moderator() from public,anon,authenticated;

create or replace function public.get_family_chat_context(p_family_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_role text; v_chat public.agency_chats; v_members jsonb;
begin
  v_role:=famo_private.family_role(p_family_id,auth.uid());
  if v_role is null then raise exception 'family_membership_required'; end if;
  select * into v_chat from public.agency_chats where agency_id=p_family_id order by created_at,id limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('user_id',p.id,'profile_id',p.profile_id,'name',p.name,'avatar_url',p.avatar_url,'role',famo_private.family_role(p_family_id,p.id)) order by p.name),'[]'::jsonb) into v_members
    from public.profiles p where p.id in (select m.user_id from public.agency_memberships m where m.agency_id=p_family_id and m.left_at is null union select a.owner_user_id from public.agencies a where a.id=p_family_id);
  return jsonb_build_object('family_id',p_family_id,'chat_id',v_chat.id,'role',v_role,'moderators_only',coalesce(v_chat.moderators_only,false),'members',v_members);
end $$;

create or replace function public.set_family_moderator(p_family_id uuid,p_user_id uuid,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.agencies where id=p_family_id for update;
  if famo_private.family_role(p_family_id,auth.uid()) is distinct from 'leader' then raise exception 'family_leader_required'; end if;
  if p_enabled is null then raise exception 'enabled_required'; end if;
  if p_enabled then
    -- Update first: an existing moderator can be reappointed without the legacy INSERT limit firing.
    update public.agency_chat_admins set role='mod',is_active=true,revoked_at=null where agency_id=p_family_id and user_id=p_user_id;
    if not found then insert into public.agency_chat_admins(agency_id,user_id,role,is_active) values(p_family_id,p_user_id,'mod',true); end if;
  else
    update public.agency_chat_admins set is_active=false,revoked_at=now() where agency_id=p_family_id and user_id=p_user_id;
  end if;
end $$;

create or replace function public.set_family_chat_mode(p_family_id uuid,p_moderators_only boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.agencies where id=p_family_id for update;
  if famo_private.family_role(p_family_id,auth.uid()) is distinct from 'leader' then raise exception 'family_leader_required'; end if;
  if p_moderators_only is null then raise exception 'mode_required'; end if;
  update public.agency_chats set moderators_only=p_moderators_only where agency_id=p_family_id;
  if not found then raise exception 'chat_not_found'; end if;
end $$;

create or replace function public.delete_agency_message(p_message_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_msg public.agency_messages; v_profile bigint; v_role text;
begin
  select * into v_msg from public.agency_messages where id=p_message_id for update;
  v_role:=famo_private.chat_role(v_msg.chat_id);
  select profile_id into v_profile from public.profiles where id=auth.uid();
  if v_role is null or not (v_msg.sender_profile_id=v_profile or v_role in ('leader','moderator')) then raise exception 'message_delete_not_allowed'; end if;
  update public.agency_messages set deleted_at=now(),deleted_by_profile_id=v_profile where id=p_message_id and deleted_at is null;
  return jsonb_build_object('success',true);
end $$;

-- Compatibility helpers now use canonical membership and current moderator state.
create or replace function public.is_agency_chat_admin_or_owner(p_chat_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(famo_private.chat_role(p_chat_id) in ('leader','moderator'),false) $$;
create or replace function public.get_or_create_agency_chat()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_chat uuid; v_owner bigint;
begin
  select a.id,p.profile_id into v_family,v_owner from public.agencies a join public.profiles p on p.id=a.owner_user_id
    where famo_private.family_role(a.id,auth.uid()) is not null order by (a.owner_user_id=auth.uid()) desc,a.created_at desc limit 1 for update of a;
  if v_family is null then raise exception 'family_membership_required'; end if;
  select id into v_chat from public.agency_chats where agency_id=v_family order by created_at,id limit 1;
  if v_chat is null then insert into public.agency_chats(agency_id,agent_profile_id) values(v_family,v_owner) returning id into v_chat; end if;
  return v_chat;
end $$;

revoke all on function public.get_family_chat_context(uuid), public.set_family_moderator(uuid,uuid,boolean),public.set_family_chat_mode(uuid,boolean), public.delete_agency_message(bigint),public.is_agency_chat_admin_or_owner(uuid),public.get_or_create_agency_chat() from public,anon;
grant execute on function public.get_family_chat_context(uuid), public.set_family_moderator(uuid,uuid,boolean),public.set_family_chat_mode(uuid,boolean),public.delete_agency_message(bigint),public.is_agency_chat_admin_or_owner(uuid),public.get_or_create_agency_chat() to authenticated;

do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='agency_chats') then alter publication supabase_realtime add table public.agency_chats; end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='agency_chat_admins') then alter publication supabase_realtime add table public.agency_chat_admins; end if;
  end if;
end $$;
-- Moderator events contain only Family role records; directory access is member-scoped.
create policy family_moderator_read on public.agency_chat_admins for select to authenticated using(famo_private.family_role(agency_id,auth.uid()) is not null);
grant execute on function famo_private.family_role(uuid,uuid) to authenticated;
grant select on public.agency_chat_admins to authenticated;

-- REVIEW ONLY. No account, secret or bucket is provisioned by this migration.
-- Apply atomically after the isolated identity and private Storage policy candidates.
do $$begin
 if to_regnamespace('famo_media_auth') is not null then raise exception 'media_auth_namespace_conflict';end if;
 if not exists(select 1 from pg_roles where rolname='famo_media_worker' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit and not rolcreaterole)
 then raise exception 'media_auth_worker_role_required';end if;
 if exists(select 1 from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and nspname<>'storage' and has_schema_privilege('famo_media_worker',oid,'USAGE'))
 then raise exception 'media_auth_unexpected_schema_authority';end if;
 if not exists(select 1 from pg_proc where oid='public.handle_new_user()'::regprocedure and md5(pg_get_functiondef(oid))='451bb1230baa7a986b1b8245f99971de' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 or not exists(select 1 from pg_proc where oid='public.on_auth_user_created()'::regprocedure and md5(pg_get_functiondef(oid))='43199afa9f466250e4796fafc3d3627a' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 then raise exception 'media_auth_signup_function_drift';end if;
 if (select count(*) from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal)<>2
 or not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created' and tgenabled='O' and tgtype=5 and tgqual is null and tgfoid='public.handle_new_user()'::regprocedure)
 or not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created_trigger' and tgenabled='O' and tgtype=5 and tgqual is null and tgfoid='public.on_auth_user_created()'::regprocedure)
 then raise exception 'media_auth_signup_trigger_drift';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='competition_identity_worker_scope' and permissive='RESTRICTIVE')
 then raise exception 'media_auth_storage_policy_required';end if;
end$$;
create schema famo_media_auth authorization postgres;
revoke all on schema famo_media_auth from public,anon,authenticated,service_role;
-- An owner reserves a NEW random UUID before Admin Auth creation. Keep permanent tombstones.
create table famo_media_auth.workers(
 id uuid primary key, enabled boolean not null default false,
 valid_until timestamptz not null check(isfinite(valid_until)),
 sessions_valid_after timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp()
);
alter table famo_media_auth.workers enable row level security;
revoke all on famo_media_auth.workers from public,anon,authenticated,service_role,famo_media_worker;
create function famo_media_auth.guard_registration() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if tg_op='DELETE' then raise exception 'media_worker_tombstone_required';end if;
 if tg_op='UPDATE' then
  if new.id<>old.id or new.created_at<>old.created_at or new.sessions_valid_after<old.sessions_valid_after
  then raise exception 'media_worker_identity_immutable';end if;
 else
  if new.enabled or exists(select 1 from auth.users where id=new.id) or exists(select 1 from public.profiles where id=new.id)
  then raise exception 'media_worker_fresh_reservation_required';end if;
 end if;return new;
end$$;
create trigger media_worker_registration before insert or update or delete on famo_media_auth.workers for each row execute function famo_media_auth.guard_registration();
create function famo_media_auth.is_reserved(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$select exists(select 1 from famo_media_auth.workers where id=p_id)$$;
-- Both original function bodies/ACLs stay intact; only reserved worker UUIDs skip them.
drop trigger on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row
 when (not famo_media_auth.is_reserved(new.id)) execute function public.handle_new_user();
drop trigger on_auth_user_created_trigger on auth.users;
create trigger on_auth_user_created_trigger after insert on auth.users for each row
 when (not famo_media_auth.is_reserved(new.id)) execute function public.on_auth_user_created();
-- GoTrue assigns role later in its Admin-create transaction. Check the FINAL row at commit.
create function famo_media_auth.guard_auth_identity() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_media_auth.workers where id=new.id) then
  if exists(select 1 from auth.users where id=new.id and (role is distinct from 'famo_media_worker' or coalesce(is_anonymous,false)))
  or exists(select 1 from public.profiles where id=new.id)
  then raise exception 'media_worker_auth_identity_invalid' using errcode='42501';end if;
 elsif exists(select 1 from auth.users where id=new.id and role='famo_media_worker') then
  raise exception 'media_worker_reservation_required' using errcode='42501';
 end if;return null;
end$$;
create constraint trigger media_worker_auth_identity after insert or update on auth.users
 deferrable initially deferred for each row execute function famo_media_auth.guard_auth_identity();
create function famo_media_auth.guard_profile_identity() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_media_auth.workers where id=new.id) then raise exception 'media_worker_cannot_have_profile' using errcode='42501';end if;return new;
end$$;
create trigger media_worker_profile_fence before insert or update of id on public.profiles for each row execute function famo_media_auth.guard_profile_identity();
-- Raise on withdrawn authority: filtering to zero rows can make a failed DELETE look successful.
create function famo_media_auth.session_allowed() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare claims jsonb; actor uuid; sid uuid; expiry timestamptz; issued timestamptz; allowed boolean;
begin
 if current_setting('role',true) is distinct from 'famo_media_worker' then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 claims:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
 if claims->>'role' is distinct from 'famo_media_worker' or claims->>'iss' is distinct from 'https://wymywyrdahtahkfxxkkt.supabase.co/auth/v1'
 or claims->>'aud' is distinct from 'authenticated' or coalesce((claims->>'is_anonymous')::boolean,true) then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 actor:=(claims->>'sub')::uuid;sid:=(claims->>'session_id')::uuid;
 issued:=to_timestamp((claims->>'iat')::bigint);expiry:=to_timestamp((claims->>'exp')::bigint);
 if issued is null or expiry is null or issued>statement_timestamp()+interval '5 seconds' or expiry<=statement_timestamp() or expiry<=issued or expiry-issued>interval '1 hour' then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 select exists(select 1 from famo_media_auth.workers w join auth.users u on u.id=w.id join auth.sessions s on s.user_id=u.id
  where w.id=actor and w.enabled and w.valid_until>statement_timestamp() and s.id=sid
  and s.created_at>=w.sessions_valid_after and (s.not_after is null or s.not_after>statement_timestamp())
  and u.role='famo_media_worker' and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  and (u.banned_until is null or u.banned_until<=statement_timestamp())
  and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)
  and not exists(select 1 from public.profiles p where p.id=w.id)) into allowed;
 if not allowed then raise exception 'media_worker_session_denied' using errcode='42501';end if;return true;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then raise exception 'media_worker_session_denied' using errcode='42501';
end$$;
revoke all on all functions in schema famo_media_auth from public,anon,authenticated,service_role,famo_media_worker;
grant usage on schema famo_media_auth to supabase_auth_admin,famo_media_worker;
grant execute on function famo_media_auth.is_reserved(uuid) to supabase_auth_admin;
grant execute on function famo_media_auth.session_allowed() to famo_media_worker;
create policy competition_identity_native_session on storage.objects as restrictive for all to famo_media_worker
 using((select famo_media_auth.session_allowed())) with check((select famo_media_auth.session_allowed()));
create policy competition_identity_native_bucket_session on storage.buckets as restrictive for select to famo_media_worker
 using((select famo_media_auth.session_allowed()));

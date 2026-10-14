-- Review-only candidate. Apply atomically AFTER creating the empty private bucket via Storage API.
-- Never write Storage object metadata directly; upload/delete use the provider API.
do $$begin
 if exists(select 1 from pg_roles where rolname='famo_media_worker') then raise exception 'identity_storage_role_conflict';end if;
 if not exists(select 1 from storage.buckets where id='competition-private-avatars' and name=id and not public and file_size_limit=65536 and allowed_mime_types=array['image/png']) then raise exception 'identity_private_bucket_configuration_required';end if;
 if exists(select 1 from storage.objects where bucket_id='competition-private-avatars') then raise exception 'identity_private_bucket_must_be_empty';end if;
 if not exists(select 1 from pg_roles where rolname='authenticator') then raise exception 'identity_storage_authenticator_required';end if;
 if exists(select 1 from pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass) and not relrowsecurity) then raise exception 'identity_storage_rls_required';end if;
end$$;
create role famo_media_worker nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant famo_media_worker to authenticator;
grant usage on schema storage to famo_media_worker;
grant select,insert,delete on storage.objects to famo_media_worker;
grant select on storage.buckets to famo_media_worker;
create policy competition_identity_worker_objects on storage.objects for all to famo_media_worker
 using(bucket_id='competition-private-avatars') with check(bucket_id='competition-private-avatars');
-- A broader pre-existing PUBLIC policy must not expand the worker's scope.
create policy competition_identity_worker_scope on storage.objects as restrictive for all to famo_media_worker
 using(bucket_id='competition-private-avatars') with check(bucket_id='competition-private-avatars');
-- Existing client policies retain their behavior for every other bucket.
create policy competition_identity_private_fence on storage.objects as restrictive for all to public
 using(bucket_id<>'competition-private-avatars' or current_user='famo_media_worker')
 with check(bucket_id<>'competition-private-avatars' or current_user='famo_media_worker');
create policy competition_identity_worker_bucket on storage.buckets for select to famo_media_worker
 using(id='competition-private-avatars');
create policy competition_identity_worker_bucket_scope on storage.buckets as restrictive for all to famo_media_worker
 using(id='competition-private-avatars') with check(false);
do $$begin
 if has_table_privilege('famo_media_worker','storage.objects','UPDATE,TRUNCATE,REFERENCES,TRIGGER')
 or has_table_privilege('famo_media_worker','storage.buckets','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or pg_has_role('anon','famo_media_worker','MEMBER') or pg_has_role('authenticated','famo_media_worker','MEMBER')
 then raise exception 'identity_storage_inherited_authority_conflict';end if;
end$$;

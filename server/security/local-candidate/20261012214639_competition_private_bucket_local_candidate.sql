-- LOCAL ONLY: dedicated disposable Storage provider DB, never the Famo application DB.
-- No objects or buckets may exist; this does not convert/migrate public media.
do $f$ begin
 if exists(select 1 from storage.buckets) or exists(select 1 from storage.objects)
 then raise exception 'identity_storage_requires_empty_local_database';end if;
end $f$;
create role famo_media_worker nologin noinherit nobypassrls;
grant usage on schema storage to famo_media_worker;
grant select,insert,delete on storage.objects to famo_media_worker;
grant select on storage.buckets to famo_media_worker;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('competition-private-avatars','competition-private-avatars',false,65536,array['image/png']);
create policy private_media_worker on storage.objects for all to famo_media_worker
 using(bucket_id='competition-private-avatars') with check(bucket_id='competition-private-avatars');
-- No authenticated/anon policy, no UPDATE/upsert, no service_role credential.

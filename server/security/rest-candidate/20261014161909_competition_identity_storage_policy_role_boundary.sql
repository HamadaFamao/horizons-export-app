-- Preserve the two legacy policies for every existing role except the new NOLOGIN media worker.
-- Their expressions and all other Storage policies remain unchanged.
set local search_path=public,pg_catalog;
do $boundary$
declare role_list text; policy_row record;
begin
 if not exists(select 1 from pg_roles where rolname='famo_media_worker' and not rolcanlogin and not rolinherit and not rolsuper and not rolbypassrls)
 or has_schema_privilege('famo_media_worker','public','USAGE') then raise exception 'identity_storage_worker_drift';end if;
 if (select count(*) from pg_policy where polrelid='storage.objects'::regclass and polcmd='a' and polpermissive and
 ((polname='Agent upload proofs' and md5(pg_get_expr(polwithcheck,polrelid)||polroles::text)='177253994accbc1967ba46438064eea8') or
 (polname='admins can upload to any user folder' and md5(pg_get_expr(polwithcheck,polrelid)||polroles::text)='8244bd630599e9949749572993a5b0e8')))<>2
 then raise exception 'identity_storage_predecessor_drift';end if;
 select string_agg(quote_ident(rolname),',' order by rolname) into role_list from pg_roles where rolname<>'famo_media_worker';
 if role_list is null then raise exception 'identity_storage_roles_missing';end if;
 for policy_row in select polname from pg_policy where polrelid='storage.objects'::regclass and polname in('Agent upload proofs','admins can upload to any user folder') loop
  execute format('alter policy %I on storage.objects to %s',policy_row.polname,role_list);
 end loop;
 if exists(select 1 from pg_policy p join pg_roles w on w.oid=any(p.polroles)
 where p.polrelid='storage.objects'::regclass and p.polname in('Agent upload proofs','admins can upload to any user folder') and w.rolname='famo_media_worker')
 or exists(select 1 from pg_roles r cross join pg_policy p where r.rolname<>'famo_media_worker' and p.polrelid='storage.objects'::regclass
 and p.polname in('Agent upload proofs','admins can upload to any user folder') and not r.oid=any(p.polroles))
 then raise exception 'identity_storage_existing_policy_access_changed';end if;
end $boundary$;

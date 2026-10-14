-- REVIEW ONLY, run FIRST under each schema owner's approved authority.
-- Preserve effective USAGE for every existing role. Future roles get no blanket application access.
-- No table/function privileges, owners, memberships or users are changed.
do $boundary$
declare schema_row record;role_row record;before_access jsonb;after_access jsonb;
begin
 if exists(select 1 from pg_roles where rolname in('famo_identity_login','famo_media_cleanup_login','famo_media_worker'))
 then raise exception 'identity_schema_boundary_must_precede_runtime_roles';end if;
 if (select array_agg(nspname::text order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and has_schema_privilege('public',oid,'USAGE')) is distinct from array['net','public']
 then raise exception 'identity_public_schema_usage_drift';end if;
 -- Check EVERY owner before changing anything. A grant option cannot revoke a different grantor's ACL.
 for schema_row in select oid,nspname,nspowner from pg_namespace where nspname in('public','net') loop
  if not pg_has_role(current_user,schema_row.nspowner,'USAGE') and not (select rolsuper from pg_roles where rolname=current_user)
  then raise exception 'identity_schema_owner_required:%',schema_row.nspname using errcode='42501';end if;
 end loop;
 select jsonb_agg(jsonb_build_array(r.rolname,n.nspname,has_schema_privilege(r.oid,n.oid,'USAGE')) order by r.rolname,n.nspname)
 into before_access from pg_roles r cross join pg_namespace n where n.nspname in('public','net');
 for schema_row in select nspname from pg_namespace where nspname in('public','net') order by nspname loop
  for role_row in select rolname from pg_roles order by rolname loop
   execute format('grant usage on schema %I to %I',schema_row.nspname,role_row.rolname);
  end loop;
  execute format('revoke usage on schema %I from public',schema_row.nspname);
 end loop;
 select jsonb_agg(jsonb_build_array(r.rolname,n.nspname,has_schema_privilege(r.oid,n.oid,'USAGE')) order by r.rolname,n.nspname)
 into after_access from pg_roles r cross join pg_namespace n where n.nspname in('public','net');
 if after_access is distinct from before_access or has_schema_privilege('public','public','USAGE') or has_schema_privilege('public','net','USAGE')
 then raise exception 'identity_schema_usage_preservation_failed';end if;
end $boundary$;

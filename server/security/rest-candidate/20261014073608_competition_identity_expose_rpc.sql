do $$begin
 if not exists(select 1 from pg_roles where rolname='authenticator' and not exists(select 1 from unnest(rolconfig) c where c like 'pgrst.db_schemas=%')) then raise exception 'identity_api_config_drift';end if;
 if to_regnamespace('famo_identity_api') is null then raise exception 'identity_api_missing';end if;
end$$;
alter role authenticator set pgrst.db_schemas='public,famo_identity_api';
notify pgrst,'reload config';
notify pgrst,'reload schema';
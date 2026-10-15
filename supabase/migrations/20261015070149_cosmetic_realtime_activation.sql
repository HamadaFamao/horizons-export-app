-- Reviewed activation candidate; NOT applied. Hosted Supabase supports CREATE POLICY as postgres through supautils.
-- All changes are transactional. Never reassign realtime.messages or broaden channel permissions.
begin;
do $guard$
begin
 if not exists(select 1 from pg_class where oid='realtime.messages'::regclass and relrowsecurity) then
  raise exception 'cosmetic_realtime_rls_required';
 end if;
 if not exists(select 1 from pg_publication where pubname='supabase_realtime' and pubinsert and pubupdate and not puballtables) then
  raise exception 'cosmetic_publication_preflight_required';
 end if;
 if not exists(select 1 from pg_extension where extname='pg_cron') then raise exception 'cosmetic_cron_preflight_required';end if;
 if exists(select 1 from cron.job where jobname='cosmetic-watch-prune-v1') then raise exception 'cosmetic_cleanup_job_already_exists';end if;
end $guard$;
create policy cosmetic_private_join on realtime.messages for select to authenticated
 using(extension='broadcast' and (select realtime.topic())='cosmetic_viewer_v1:'||(select public.cosmetic_session_viewer())::text);
alter publication supabase_realtime add table public.cosmetic_invalidations;
select cron.schedule('cosmetic-watch-prune-v1','* * * * *','select famo_private.prune_cosmetic_watchers(10000)');
commit;

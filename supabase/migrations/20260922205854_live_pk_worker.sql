begin;
set local lock_timeout='5s';
-- One independent job; no change to Broadcast or Voice Room schedules.
create function famo_private.live_pk_tick() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text;credential text;
begin
 perform famo_private.live_pk_expire();
 if not exists(select 1 from famo_private.live_pk_sessions where state in('setup','countdown','battle'))
 and not exists(select 1 from famo_private.live_pk_exports where state<>'CLOSED')
 and not exists(select 1 from famo_private.live_pk_observers where state<>'CLOSED') then return;end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='broadcast_worker_url';
 select decrypted_secret into credential from vault.decrypted_secrets where name='broadcast_worker_secret';
 if endpoint !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/famo-live-events$' or endpoint is null or credential is null then raise exception 'pk_worker_not_configured';end if;
 endpoint=regexp_replace(endpoint,'/famo-live-events$','/famo-live-pk');
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-pk-worker',credential),body:='{}'::jsonb,timeout_milliseconds:=55000);
end$$;
revoke all on function famo_private.live_pk_tick() from public,anon,authenticated,service_role;
select cron.schedule('famo-live-pk-expiry','10 seconds','select famo_private.live_pk_tick()');
do $$begin if (select count(*) from cron.job where jobname='famo-live-pk-expiry')<>1 then raise exception 'pk_duplicate_schedule';end if;end$$;
commit;

-- Dormant until deployment configures Vault; creation remains disabled by default.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create function famo_private.broadcast_tick() returns void language plpgsql set search_path='' as $$
declare endpoint text; credential text;begin
 perform famo_private.broadcast_expire();
 if not exists(select 1 from famo_private.broadcasts where state<>'ended') and
    not exists(select 1 from famo_private.broadcast_media_jobs where done_at is null) then
  -- Still ping worker while enabled: its health gates creation after idle periods.
  if not exists(select 1 from famo_private.broadcast_config where creation_enabled) then return;end if;
 end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='broadcast_worker_url' limit 1;
 select decrypted_secret into credential from vault.decrypted_secrets where name='broadcast_worker_secret' limit 1;
 if endpoint is null or credential is null then return;end if;
 if endpoint !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/famo-live-events$' then raise exception 'Invalid Broadcast worker URL';end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-broadcast-worker',credential),body:='{}'::jsonb,timeout_milliseconds:=55000);
end$$;
revoke all on function famo_private.broadcast_tick() from public,anon,authenticated,service_role;
select cron.schedule('famo-broadcast-core','10 seconds','select famo_private.broadcast_tick();');

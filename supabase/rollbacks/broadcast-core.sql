-- Operational rollback, run by trusted operator. Do NOT remove Phase A grants.
begin;
update famo_private.broadcast_config set creation_enabled=false;
-- Retain scheduler/worker until all active media cleanup succeeds.
do $$declare b record;begin
 for b in select id from famo_private.broadcasts where state<>'ended' loop
  perform famo_private.broadcast_end(b.id,'operator_rollback');
 end loop;
end$$;
commit;
-- Verify pending jobs = 0 through trusted worker before disabling Edge functions.
-- Then optionally: select cron.unschedule('famo-broadcast-core');
-- Keep all tables/audit rows. No destructive DROP, no restoration of unsafe grants.

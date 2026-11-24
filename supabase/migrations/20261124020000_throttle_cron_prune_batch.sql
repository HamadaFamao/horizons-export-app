-- Keep cron log background pruning lightweight for Micro Postgres disk I/O (< 1s per run)
-- while draining ~33k stale rows/hour cleanly until caught up.

DO $$
DECLARE
  v_job record;
BEGIN
  FOR v_job IN SELECT jobid FROM cron.job WHERE jobname = 'famo-prune-cron-run-details' LOOP
    PERFORM cron.unschedule(v_job.jobid);
  END LOOP;

  PERFORM cron.schedule(
    'famo-prune-cron-run-details',
    '*/5 * * * *',
    $cron$SET statement_timeout='8s'; SELECT famo_private.prune_cron_job_run_details(3000);$cron$
  );
END
$$;

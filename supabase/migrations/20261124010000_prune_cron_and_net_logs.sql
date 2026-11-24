-- Safe bounded pruning of pg_cron & pg_net logs + automatic daily cleanup schedule.
-- Keeps each execution short to prevent statement timeouts and transaction lock buildup.

CREATE OR REPLACE FUNCTION famo_private.prune_cron_job_run_details(p_max_rows integer DEFAULT 250000)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_min bigint;
  v_max bigint;
  v_tail_time timestamptz;
  v_cutoff bigint;
  v_deleted bigint := 0;
  v_limit integer := LEAST(GREATEST(COALESCE(p_max_rows, 250000), 1000), 500000);
BEGIN
  SELECT min(runid), max(runid)
  INTO v_min, v_max
  FROM cron.job_run_details;

  IF v_min IS NULL OR v_max IS NULL THEN
    RETURN 0;
  END IF;

  -- Check tail without scanning full history (job_run_details is PK-indexed on runid only).
  SELECT start_time
  INTO v_tail_time
  FROM cron.job_run_details
  WHERE runid >= GREATEST(v_max - 150000, v_min)
  ORDER BY runid ASC
  LIMIT 1;

  IF v_tail_time IS NOT NULL AND v_tail_time < now() - interval '24 hours' THEN
    SELECT COALESCE(min(runid), v_max + 1)
    INTO v_cutoff
    FROM cron.job_run_details
    WHERE runid >= GREATEST(v_max - 150000, v_min)
      AND start_time >= now() - interval '24 hours';

    IF v_min < v_cutoff THEN
      DELETE FROM cron.job_run_details
      WHERE runid >= v_min
        AND runid < LEAST(v_min + v_limit, v_cutoff);

      GET DIAGNOSTICS v_deleted = ROW_COUNT;

      -- If runid sequence had sparse gaps at the low end, continue from remaining rows once.
      IF v_deleted = 0 AND v_min + v_limit < v_cutoff THEN
        DELETE FROM cron.job_run_details
        WHERE runid = ANY (
          ARRAY(
            SELECT runid
            FROM cron.job_run_details
            WHERE runid < v_cutoff
            ORDER BY runid ASC
            LIMIT v_limit
          )
        );
        GET DIAGNOSTICS v_deleted = ROW_COUNT;
      END IF;
    END IF;
  ELSE
    DELETE FROM cron.job_run_details
    WHERE runid = ANY (
      ARRAY(
        SELECT runid
        FROM cron.job_run_details
        WHERE start_time < now() - interval '24 hours'
        LIMIT LEAST(v_limit, 50000)
      )
    );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
  END IF;

  RETURN v_deleted;
END
$function$;

REVOKE ALL ON FUNCTION famo_private.prune_cron_job_run_details(integer) FROM PUBLIC, anon, authenticated;

-- 1. Prune one bounded starter batch during migration
SELECT famo_private.prune_cron_job_run_details(25000) AS pruned_cron_rows;

-- 2. Prune stale pg_net responses older than 6 hours (indexed on created)
DELETE FROM net._http_response
WHERE created < now() - interval '6 hours';

-- 3. Schedule gentle automatic cron log pruning every 10 minutes (25k rows max per tick)
DO $$
DECLARE
  v_job record;
BEGIN
  FOR v_job IN SELECT jobid FROM cron.job WHERE jobname = 'famo-prune-cron-run-details' LOOP
    PERFORM cron.unschedule(v_job.jobid);
  END LOOP;

  PERFORM cron.schedule(
    'famo-prune-cron-run-details',
    '*/10 * * * *',
    $cron$SET statement_timeout='15s'; SELECT famo_private.prune_cron_job_run_details(25000);$cron$
  );
END
$$;

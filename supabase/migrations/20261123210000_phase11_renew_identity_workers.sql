-- Renew expired media/identity/cleanup worker valid_until leases (expired 2026-11-13)
UPDATE famo_media_auth.workers
SET valid_until = GREATEST(valid_until, clock_timestamp() + interval '365 days')
WHERE enabled = true
  AND purpose IN ('identity', 'media', 'cleanup');

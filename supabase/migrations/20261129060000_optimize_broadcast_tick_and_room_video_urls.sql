-- Optimize famo_private.broadcast_tick() to skip idle HTTP pings while worker_seen_at is fresh (< 35s, inside 60s broadcast_core_api gate)
-- and canonicalize existing live_rooms default MP4 URLs to Supabase Storage.

CREATE OR REPLACE FUNCTION famo_private.broadcast_tick()
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  endpoint text;
  credential text;
  cfg famo_private.broadcast_config;
BEGIN
  PERFORM famo_private.broadcast_expire();

  IF NOT EXISTS (SELECT 1 FROM famo_private.broadcasts WHERE state <> 'ended')
     AND NOT EXISTS (SELECT 1 FROM famo_private.broadcast_media_jobs WHERE done_at IS NULL)
  THEN
    SELECT * INTO cfg FROM famo_private.broadcast_config WHERE singleton LIMIT 1;
    IF NOT COALESCE(cfg.creation_enabled, false) THEN
      RETURN;
    END IF;
    -- broadcast_core_api requires worker_seen_at within 60 seconds.
    -- Skip idle HTTP pings while worker_seen_at is fresh within 35 seconds (-75% idle HTTP/Disk IO writes).
    IF cfg.worker_seen_at IS NOT NULL
       AND cfg.worker_seen_at > clock_timestamp() - interval '35 seconds'
    THEN
      RETURN;
    END IF;
  END IF;

  SELECT decrypted_secret INTO endpoint FROM vault.decrypted_secrets WHERE name = 'broadcast_worker_url' LIMIT 1;
  SELECT decrypted_secret INTO credential FROM vault.decrypted_secrets WHERE name = 'broadcast_worker_secret' LIMIT 1;
  IF endpoint IS NULL OR credential IS NULL THEN RETURN; END IF;
  IF endpoint !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/famo-live-events$' THEN
    RAISE EXCEPTION 'Invalid Broadcast worker URL';
  END IF;
  PERFORM net.http_post(
    url := endpoint,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-broadcast-worker', credential),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
END;
$function$;

UPDATE public.live_rooms
   SET background_url =
     'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/room_backgrounds/defaults/' ||
     substring(background_url FROM '^/room-backgrounds/((?:romantic|vip|neon|luxury)\.mp4)$')
 WHERE background_url ~ '^/room-backgrounds/(romantic|vip|neon|luxury)\.mp4$';

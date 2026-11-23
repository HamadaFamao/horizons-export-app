-- Phase 10.27: Stop creating private DM messages (SENT_GIFT_JSON) when users receive gifts.
-- Preserves all wallet debits/credits, gems, XP, agency commissions, PK scoring,
-- competition captures, and existing chat unlock windows without inserting into public.messages.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.create_gift_message_from_sent_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_thread_id uuid;
  v_unlock_hours int;
  v_current_until timestamptz;
  v_new_until timestamptz;
BEGIN
  -- Broadcast, voice room, and profile gifts never create or touch private DM threads/messages.
  IF NEW.broadcast_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.cost IS NULL OR coalesce(NEW.message, '') LIKE '[LIVE_ROOM_GIFT]%' THEN
    RETURN NEW;
  END IF;

  -- Explicit in-chat gifts (`send_gift_secure`, which sets `cost`) only extend an
  -- already-existing thread's unlock window when `chat_unlock_hours > 0`, and never
  -- insert `SENT_GIFT_JSON:` rows into `public.messages` or create new DM threads.
  SELECT chat_unlock_hours
    INTO v_unlock_hours
    FROM public.gift_catalog
   WHERE id = NEW.gift_id;

  IF COALESCE(v_unlock_hours, 0) > 0 THEN
    SELECT id, open_until
      INTO v_thread_id, v_current_until
      FROM public.threads
     WHERE (user_a = NEW.sender_id AND user_b = NEW.recipient_id)
        OR (user_a = NEW.recipient_id AND user_b = NEW.sender_id)
     LIMIT 1;

    IF v_thread_id IS NOT NULL THEN
      v_new_until :=
        GREATEST(COALESCE(v_current_until, now()), now())
        + (v_unlock_hours || ' hours')::interval;

      UPDATE public.threads
         SET open_until = v_new_until
       WHERE id = v_thread_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_gift_message_from_sent_gift() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_gift_message_from_sent_gift() TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;

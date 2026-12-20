-- Restore chat gift receipt rows inside existing DM threads (only for explicit in-chat gifts)
-- while keeping all DM privacy / Do Not Disturb protections intact.

BEGIN;

-- 1. Allow trusted internal gift receipt trigger to insert a paid gift row into an existing thread
CREATE OR REPLACE FUNCTION famo_private.messages_dm_privacy_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_thread record;
  v_peer_id uuid;
  v_peer_privacy text := 'everyone';
  v_peer_dnd boolean := false;
  v_is_friend boolean := false;
  v_existing_count integer := 0;
BEGIN
  -- Trusted server-side gift receipt from sent_gifts trigger inside an existing thread
  IF current_setting('famo.internal_gift_receipt', true) = '1' THEN
    RETURN NEW;
  END IF;

  SELECT id, user_a, user_b, request_status, requested_by
  INTO v_thread
  FROM public.threads
  WHERE id = NEW.thread_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_peer_id := CASE WHEN v_thread.user_a = NEW.sender_id THEN v_thread.user_b ELSE v_thread.user_a END;

  SELECT
    CASE WHEN dm_privacy IN ('everyone', 'friends') THEN dm_privacy ELSE 'everyone' END,
    COALESCE(do_not_disturb, false)
  INTO v_peer_privacy, v_peer_dnd
  FROM public.profiles
  WHERE id = v_peer_id;

  IF COALESCE(v_peer_dnd, false) THEN
    RAISE EXCEPTION 'recipient_do_not_disturb' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'rejected'
     AND v_thread.requested_by = NEW.sender_id THEN
    RAISE EXCEPTION 'dm_request_rejected' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'pending'
     AND v_thread.requested_by IS NOT NULL
     AND v_thread.requested_by <> NEW.sender_id THEN
    UPDATE public.threads
    SET request_status = 'accepted',
        request_decided_at = now()
    WHERE id = v_thread.id;
    RETURN NEW;
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'accepted'
     AND v_thread.requested_by IS NULL
     AND COALESCE(v_peer_privacy, 'everyone') = 'friends' THEN
    SELECT count(*)::integer
    INTO v_existing_count
    FROM public.messages m
    WHERE m.thread_id = v_thread.id;

    IF v_existing_count = 0 THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.user_friends uf
        WHERE uf.status = 'accepted'
          AND (
            (uf.requester_id = NEW.sender_id AND uf.addressee_id = v_peer_id)
            OR (uf.requester_id = v_peer_id AND uf.addressee_id = NEW.sender_id)
          )
      ) INTO v_is_friend;

      IF NOT COALESCE(v_is_friend, false) THEN
        UPDATE public.threads
        SET request_status = 'pending',
            requested_by = NEW.sender_id
        WHERE id = v_thread.id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 2. Insert a rich SENT_GIFT_JSON: message into the existing DM thread when an in-chat gift is settled
CREATE OR REPLACE FUNCTION public.create_gift_message_from_sent_gift()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_thread_id uuid;
  v_unlock_hours int;
  v_current_until timestamptz;
  v_new_until timestamptz;
  v_gift record;
  v_body text;
BEGIN
  -- Broadcast, voice room, and profile gifts never create or touch private DM threads/messages.
  IF NEW.broadcast_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.cost IS NULL OR coalesce(NEW.message, '') LIKE '[LIVE_ROOM_GIFT]%' THEN
    RETURN NEW;
  END IF;

  SELECT
    id,
    name_en,
    name_ar,
    icon_url,
    cost,
    gems_awarded,
    chat_unlock_hours
  INTO v_gift
  FROM public.gift_catalog
  WHERE id = NEW.gift_id;

  v_unlock_hours := COALESCE(v_gift.chat_unlock_hours, 0);

  SELECT id, open_until
  INTO v_thread_id, v_current_until
  FROM public.threads
  WHERE (user_a = NEW.sender_id AND user_b = NEW.recipient_id)
     OR (user_a = NEW.recipient_id AND user_b = NEW.sender_id)
  ORDER BY created_at DESC NULLS LAST
  LIMIT 1;

  IF v_thread_id IS NOT NULL THEN
    IF v_unlock_hours > 0 THEN
      v_new_until :=
        GREATEST(COALESCE(v_current_until, now()), now())
        + (v_unlock_hours || ' hours')::interval;

      UPDATE public.threads
      SET open_until = v_new_until
      WHERE id = v_thread_id;
    END IF;

    v_body := 'SENT_GIFT_JSON:' || jsonb_build_object(
      'giftId', NEW.gift_id,
      'giftName', COALESCE(NULLIF(btrim(v_gift.name_en), ''), NULLIF(btrim(v_gift.name_ar), ''), 'Gift'),
      'giftNameEn', COALESCE(NULLIF(btrim(v_gift.name_en), ''), ''),
      'giftNameAr', COALESCE(NULLIF(btrim(v_gift.name_ar), ''), ''),
      'iconUrl', COALESCE(NULLIF(btrim(v_gift.icon_url), ''), ''),
      'cost', COALESCE(NEW.coins_spent, v_gift.cost, 0),
      'gemsAwarded', COALESCE(NEW.gems_awarded, v_gift.gems_awarded, 0),
      'sentGiftId', NEW.id,
      'sentAt', COALESCE(NEW.created_at, now())
    )::text;

    PERFORM set_config('famo.internal_gift_receipt', '1', true);
    INSERT INTO public.messages (thread_id, sender_id, body, created_at)
    VALUES (v_thread_id, NEW.sender_id, v_body, COALESCE(NEW.created_at, now()));
    PERFORM set_config('famo.internal_gift_receipt', '0', true);
  END IF;

  RETURN NEW;
END;
$function$;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261220223000', 'chat_gift_messages_and_small_limit')
ON CONFLICT (version) DO NOTHING;

COMMIT;

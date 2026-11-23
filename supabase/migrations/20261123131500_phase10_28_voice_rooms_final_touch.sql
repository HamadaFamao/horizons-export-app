-- Phase 10.28: Voice Rooms Final Touch
-- 1. Reduce Global Message cooldown from 5 minutes to 90 seconds.
-- 2. Return explicit 'seat_locked' / 'seat_occupied' errors in take_mic_seat_mod_or_owner.
-- 3. Upgrade 1..100 Room Level XP curve, lower message XP from 5 -> 2, and grandfather
--    existing rooms upward in room_xp without ever reducing room_level.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Global Message Cooldown: 5 minutes -> 90 seconds
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.send_context_global_message(
  p_room_id uuid,
  p_message text,
  p_request_id uuid,
  p_broadcast_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_text text := btrim(p_message);
  v_balance integer;
  v_previous public.global_messages%rowtype;
  v_message public.global_messages%rowtype;
  v_now timestamptz;
  v_last timestamptz;
begin
  if v_actor is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_request_id is null or (p_room_id is null) = (p_broadcast_id is null) or v_text is null
     or char_length(v_text) not between 1 and 100 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  -- Serialize all requests by this sender, including retries on another device.
  if p_broadcast_id is not null then perform famo_private.assert_global_broadcast_access(v_actor,p_broadcast_id);end if;
  select coins into v_balance from public.wallets where user_id = v_actor for update;
  if not found then raise exception 'insufficient_coins' using errcode = 'P0001'; end if;
  select * into v_previous from public.global_messages
    where user_id = v_actor and request_id = p_request_id;
  if found then
    if v_previous.room_id is distinct from p_room_id or v_previous.broadcast_id is distinct from p_broadcast_id or v_previous.message is distinct from v_text then
      raise exception 'request_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('success',true,'id',v_previous.id,'replayed',true,
      'next_allowed_at',v_previous.created_at + interval '90 seconds');
  end if;
  if p_broadcast_id is null and public.room_voice_access(p_room_id) is distinct from true then
    raise exception 'room_access_denied' using errcode = '42501';
  end if;
  v_now := clock_timestamp();
  select max(created_at) into v_last from public.global_messages where user_id = v_actor;
  if v_last is not null and v_now < v_last + interval '90 seconds' then
    return jsonb_build_object('success',false,'error','cooldown',
      'next_allowed_at',v_last + interval '90 seconds');
  end if;
  if coalesce(v_balance,0) < 100 then raise exception 'insufficient_coins'; end if;
  update public.wallets set coins = coins - 100, updated_at = v_now where user_id = v_actor;
  insert into public.global_messages(user_id,room_id,message,coins_spent,created_at,request_id,broadcast_id)
    values(v_actor,p_room_id,v_text,100,v_now,p_request_id,p_broadcast_id) returning * into v_message;
  insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
    values(v_actor,'community_global_message',-100,'Community global message',
      jsonb_build_object('message_id',v_message.id,'request_id',p_request_id,'room_id',p_room_id,'broadcast_id',p_broadcast_id));
  return jsonb_build_object('success',true,'id',v_message.id,'replayed',false,
    'next_allowed_at',v_now + interval '90 seconds');
end;
$function$;

ALTER FUNCTION famo_private.send_context_global_message(uuid, text, uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION famo_private.send_context_global_message(uuid, text, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Explicit 'seat_locked' / 'seat_occupied' for take_mic_seat_mod_or_owner
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.take_mic_seat_mod_or_owner(
  p_room_id uuid,
  p_seat_no integer DEFAULT NULL::integer,
  p_target_user_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_target uuid := COALESCE(p_target_user_id, v_actor);
  v_seat_no integer := p_seat_no;
  v_existing_seat integer;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (public.is_live_room_admin_or_owner(p_room_id) OR COALESCE(famo_private.can_manage_rooms(), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF v_target IS NULL OR famo_private.is_demo_visitor_account(v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF NOT famo_private.bauth1_admitted(p_room_id, v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  SELECT seat_no INTO v_existing_seat
    FROM public.live_room_mic_seats
   WHERE room_id = p_room_id AND user_id = v_target
   FOR UPDATE;

  IF v_seat_no IS NULL THEN
    IF v_existing_seat IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'seat_no', v_existing_seat,
        'seat_index', v_existing_seat,
        'user_id', v_target,
        'already_on_seat', true
      );
    END IF;

    SELECT seat_no INTO v_seat_no
      FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND user_id IS NULL
       AND COALESCE(locked, false) = false
     ORDER BY seat_no
     LIMIT 1
     FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = v_seat_no) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_found');
    END IF;

    IF v_existing_seat = v_seat_no THEN
      RETURN jsonb_build_object(
        'success', true,
        'seat_no', v_seat_no,
        'seat_index', v_seat_no,
        'user_id', v_target,
        'already_on_seat', true
      );
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.live_room_mic_seats
       WHERE room_id = p_room_id
         AND seat_no = v_seat_no
         AND COALESCE(locked, false) = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_locked');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.live_room_mic_seats
       WHERE room_id = p_room_id
         AND seat_no = v_seat_no
         AND user_id IS NOT NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_occupied');
    END IF;
  END IF;

  IF v_existing_seat IS NOT NULL THEN
    UPDATE public.live_room_mic_seats
       SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
     WHERE room_id = p_room_id AND seat_no = v_existing_seat AND user_id = v_target;

    UPDATE public.live_room_mic_sessions
       SET ended_at = clock_timestamp()
     WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL;
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = v_target,
         occupied_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND seat_no = v_seat_no
     AND user_id IS NULL
     AND COALESCE(locked, false) = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
  END IF;

  INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
  SELECT p_room_id, v_seat_no, v_target, clock_timestamp()
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_mic_sessions
      WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL
   );

  RETURN jsonb_build_object(
    'success', true,
    'seat_no', v_seat_no,
    'seat_index', v_seat_no,
    'user_id', v_target
  );
END;
$function$;

ALTER FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid)
  TO authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- 3. Competitive 1..100 Room Level XP Curve, Message Trigger, Grandfathering
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.room_xp_threshold_for_level(p_level integer)
RETURNS bigint
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path TO ''
AS $function$
DECLARE
  v_lvl integer := LEAST(100, GREATEST(1, p_level));
  v_n bigint;
BEGIN
  CASE v_lvl
    WHEN 1 THEN RETURN 0;
    WHEN 2 THEN RETURN 5000;
    WHEN 3 THEN RETURN 15000;
    WHEN 4 THEN RETURN 30000;
    WHEN 5 THEN RETURN 50000;
    WHEN 6 THEN RETURN 75000;
    WHEN 7 THEN RETURN 105000;
    WHEN 8 THEN RETURN 145000;
    WHEN 9 THEN RETURN 195000;
    WHEN 10 THEN RETURN 250000;
    ELSE NULL;
  END CASE;

  IF v_lvl <= 20 THEN
    v_n := v_lvl - 10;
    RETURN 250000::bigint + 80000::bigint * v_n + 5000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 30 THEN
    v_n := v_lvl - 20;
    RETURN 1500000::bigint + 210000::bigint * v_n + 10000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 40 THEN
    v_n := v_lvl - 30;
    RETURN 4500000::bigint + 415000::bigint * v_n + 15000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 50 THEN
    v_n := v_lvl - 40;
    RETURN 10000000::bigint + 775000::bigint * v_n + 25000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 60 THEN
    v_n := v_lvl - 50;
    RETURN 20000000::bigint + 1330000::bigint * v_n + 30000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 75 THEN
    v_n := v_lvl - 60;
    RETURN 36000000::bigint + 1900000::bigint * v_n + 50000::bigint * v_n * (v_n - 1);
  ELSIF v_lvl <= 90 THEN
    v_n := v_lvl - 75;
    RETURN 75000000::bigint + 3560000::bigint * v_n + 60000::bigint * v_n * (v_n - 1);
  ELSE
    v_n := v_lvl - 90;
    RETURN 141000000::bigint + 5360000::bigint * v_n + 60000::bigint * v_n * (v_n - 1);
  END IF;
END;
$function$;

ALTER FUNCTION public.room_xp_threshold_for_level(integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.room_xp_threshold_for_level(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.room_xp_threshold_for_level(integer)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.calculate_room_level_from_xp(p_xp bigint)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path TO ''
AS $function$
DECLARE
  v_xp bigint := GREATEST(0, p_xp);
  v_lo integer := 1;
  v_hi integer := 100;
  v_mid integer;
BEGIN
  IF v_xp < 5000 THEN
    RETURN 1;
  END IF;
  IF v_xp >= 200000000::bigint THEN
    RETURN 100;
  END IF;

  WHILE v_lo < v_hi LOOP
    v_mid := (v_lo + v_hi + 1) / 2;
    IF v_xp >= public.room_xp_threshold_for_level(v_mid) THEN
      v_lo := v_mid;
    ELSE
      v_hi := v_mid - 1;
    END IF;
  END LOOP;

  RETURN v_lo;
END;
$function$;

ALTER FUNCTION public.calculate_room_level_from_xp(bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.calculate_room_level_from_xp(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_room_level_from_xp(bigint)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION famo_private.trg_award_room_xp_from_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.room_id IS NULL OR NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF famo_private.is_demo_visitor_account(NEW.sender_user_id) THEN
    RETURN NEW;
  END IF;

  PERFORM famo_private.award_live_room_xp(NEW.room_id, 2);
  RETURN NEW;
END;
$function$;

ALTER FUNCTION famo_private.trg_award_room_xp_from_message() OWNER TO postgres;

-- Grandfather existing rooms upward in room_xp without ever reducing room_level
UPDATE public.live_rooms
   SET room_xp = public.room_xp_threshold_for_level(GREATEST(1, LEAST(100, COALESCE(room_level, 1))))
 WHERE COALESCE(room_xp, 0) < public.room_xp_threshold_for_level(GREATEST(1, LEAST(100, COALESCE(room_level, 1))));

NOTIFY pgrst, 'reload schema';

-- Guarantee Weekly Championships staff fairness policy was untouched
DO $$
BEGIN
  PERFORM famo_competitions.require_staff_policy();
END $$;

COMMIT;

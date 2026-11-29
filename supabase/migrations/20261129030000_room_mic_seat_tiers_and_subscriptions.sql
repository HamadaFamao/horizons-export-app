-- Room Mic Seat Tiers & Subscriptions:
-- Free rooms: up to 6 seats (2, 4, or 6; legacy 8/10 removed)
-- Paid tiers: 9 seats (20,000 coins/mo or 180,000 coins/yr -25%)
--             12 seats (30,000 coins/mo or 270,000 coins/yr -25%)

ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS mic_plan_seats integer NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS mic_plan_expires_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.live_rooms'::regclass
      AND conname = 'live_rooms_mic_plan_seats_check'
  ) THEN
    ALTER TABLE public.live_rooms
      ADD CONSTRAINT live_rooms_mic_plan_seats_check
      CHECK (mic_plan_seats IN (6, 9, 12));
  END IF;
END $$;

CREATE OR REPLACE VIEW public.voice_rooms_public AS
SELECT
  id,
  owner_user_id,
  title,
  avatar_url,
  is_locked,
  max_mics,
  is_active,
  created_at,
  updated_at,
  mic_mode,
  gift_counters_reset_at,
  public_room_id,
  background_url,
  welcome_message,
  chat_locked,
  lock_expires_at,
  room_level,
  chat_disabled,
  topic,
  description,
  category,
  status,
  visibility,
  room_xp,
  mic_plan_seats,
  mic_plan_expires_at
FROM public.live_rooms;

CREATE TABLE IF NOT EXISTS famo_private.room_mic_plan_requests (
  actor_id uuid NOT NULL,
  request_id uuid NOT NULL,
  room_id uuid NOT NULL,
  target_seats integer NOT NULL,
  billing_cycle text NOT NULL,
  coins_spent integer NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, request_id)
);

-- Normalize legacy 8/10 or unsubscribed >6 rooms cleanly to 6 free seats
DO $$
DECLARE
  v_room RECORD;
BEGIN
  FOR v_room IN
    SELECT id
    FROM public.live_rooms
    WHERE max_mics IN (8, 10)
       OR (max_mics > 6 AND (mic_plan_expires_at IS NULL OR mic_plan_expires_at <= clock_timestamp()))
       OR max_mics < 2
       OR max_mics NOT IN (2, 4, 6, 9, 12)
  LOOP
    UPDATE public.live_room_mic_sessions ms
       SET ended_at = clock_timestamp()
     WHERE ms.room_id = v_room.id
       AND ms.ended_at IS NULL
       AND ms.seat_no > 6;

    DELETE FROM public.live_room_mic_seats
     WHERE room_id = v_room.id
       AND seat_no > 6;

    UPDATE public.live_rooms
       SET max_mics = 6,
           mic_plan_seats = 6,
           mic_plan_expires_at = NULL,
           updated_at = now()
     WHERE id = v_room.id;

    PERFORM public.ensure_room_seats(v_room.id);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.expire_room_mic_plan(p_room_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_room public.live_rooms%ROWTYPE;
BEGIN
  IF p_room_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF (v_room.mic_plan_expires_at IS NOT NULL AND v_room.mic_plan_expires_at <= clock_timestamp())
     OR (v_room.max_mics > 6 AND (v_room.mic_plan_expires_at IS NULL OR v_room.mic_plan_expires_at <= clock_timestamp()))
     OR v_room.max_mics IN (8, 10) THEN
    UPDATE public.live_room_mic_sessions ms
       SET ended_at = clock_timestamp()
     WHERE ms.room_id = p_room_id
       AND ms.ended_at IS NULL
       AND ms.seat_no > 6;

    DELETE FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND seat_no > 6;

    UPDATE public.live_rooms
       SET max_mics = LEAST(GREATEST(COALESCE(max_mics, 6), 2), 6),
           mic_plan_seats = 6,
           mic_plan_expires_at = NULL,
           updated_at = now()
     WHERE id = p_room_id;

    RETURN true;
  END IF;

  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_live_room_secure(
  p_title text,
  p_topic text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text,
  p_category text DEFAULT 'general'::text,
  p_visibility text DEFAULT 'public'::text,
  p_max_mics integer DEFAULT 6,
  p_mic_mode text DEFAULT 'requests'::text,
  p_avatar_url text DEFAULT NULL::text,
  p_is_locked boolean DEFAULT false,
  p_pin text DEFAULT NULL::text,
  p_business_page_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_title text := pg_catalog.btrim(coalesce(p_title, ''));
  v_topic text := NULLIF(pg_catalog.btrim(coalesce(p_topic, '')), '');
  v_desc text := left(pg_catalog.btrim(coalesce(p_description, '')), 2000);
  v_category text := lower(pg_catalog.btrim(coalesce(nullif(p_category, ''), 'general')));
  v_visibility text := lower(pg_catalog.btrim(coalesce(nullif(p_visibility, ''), 'public')));
  v_mic_mode text := lower(pg_catalog.btrim(coalesce(nullif(p_mic_mode, ''), 'requests')));
  v_avatar text := NULLIF(pg_catalog.btrim(coalesce(p_avatar_url, '')), '');
  v_locked boolean := COALESCE(p_is_locked, false);
  v_clean_pin text := pg_catalog.btrim(coalesce(p_pin, ''));
  v_pin_hash text := NULL;
  v_room public.live_rooms%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_title = '' THEN
    RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_title) > 120 THEN
    v_title := left(v_title, 120);
  END IF;

  IF p_max_mics IS NULL OR p_max_mics NOT IN (2, 4, 6) THEN
    RAISE EXCEPTION 'invalid_max_mics' USING ERRCODE = '22023';
  END IF;

  IF v_mic_mode NOT IN ('open', 'requests') THEN
    RAISE EXCEPTION 'invalid_mic_mode' USING ERRCODE = '22023';
  END IF;

  IF v_visibility NOT IN ('public', 'hidden') THEN
    RAISE EXCEPTION 'invalid_visibility' USING ERRCODE = '22023';
  END IF;

  IF v_category !~ '^[a-z][a-z0-9_-]{0,63}$' THEN
    v_category := 'general';
  END IF;

  IF COALESCE(famo_private.quality_enabled(), false) THEN
    IF NOT COALESCE(famo_private.quality_complete(v_user), false) THEN
      RAISE EXCEPTION 'profile_quality_required' USING ERRCODE = '23514';
    END IF;
    IF v_avatar IS NULL THEN
      RAISE EXCEPTION 'room_cover_required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.live_rooms r
     WHERE r.owner_user_id = v_user
       AND r.is_active = true
  ) THEN
    RAISE EXCEPTION 'active_room_exists' USING ERRCODE = '23505';
  END IF;

  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
      FROM public.business_pages bp
     WHERE bp.id = p_business_page_id
       AND bp.owner_user_id = v_user
       AND bp.is_active = true
  ) THEN
    RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
  END IF;

  IF v_locked THEN
    IF v_clean_pin !~ '^\d{4}$' THEN
      RAISE EXCEPTION 'invalid_lock_pin' USING ERRCODE = '22023';
    END IF;
    v_pin_hash := public.hash_room_pin(v_clean_pin);
  END IF;

  PERFORM pg_catalog.set_config('app.allow_room_lock_mutation', 'on', true);

  -- Evict owner from any other room before admitting into newly created room.
  PERFORM famo_private.evict_user_other_rooms(v_user, NULL);

  INSERT INTO public.live_rooms (
    owner_user_id,
    business_page_id,
    title,
    topic,
    description,
    category,
    visibility,
    max_mics,
    mic_plan_seats,
    mic_plan_expires_at,
    mic_mode,
    avatar_url,
    is_locked,
    pin_hash,
    lock_pin,
    lock_expires_at,
    is_active,
    status
  )
  VALUES (
    v_user,
    p_business_page_id,
    v_title,
    v_topic,
    v_desc,
    v_category,
    v_visibility,
    p_max_mics,
    6,
    NULL,
    v_mic_mode,
    v_avatar,
    v_locked,
    v_pin_hash,
    NULL,
    NULL,
    true,
    'active'
  )
  RETURNING * INTO v_room;

  PERFORM public.ensure_room_seats(v_room.id);

  INSERT INTO public.live_room_participants (
    room_id,
    user_id,
    joined_at,
    last_seen_at,
    admitted_at,
    left_at
  )
  VALUES (
    v_room.id,
    v_user,
    now(),
    now(),
    clock_timestamp(),
    NULL
  )
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET left_at = NULL,
        last_seen_at = now(),
        admitted_at = clock_timestamp();

  INSERT INTO public.live_room_presence (
    user_id,
    room_id,
    last_seen,
    joined_at
  )
  VALUES (
    v_user,
    v_room.id,
    now(),
    now()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET room_id = EXCLUDED.room_id,
        last_seen = now(),
        joined_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'room_id', v_room.id,
    'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_live_room_settings_secure(
  p_room_id uuid,
  p_patch jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_title text;
  v_topic text;
  v_description text;
  v_category text;
  v_visibility text;
  v_max_mics integer;
  v_plan_seats integer;
  v_plan_expires timestamptz;
  v_mic_mode text;
  v_welcome text;
  v_avatar_url text;
  v_bg_url text;
  v_business_page_id uuid;
  v_chat_disabled boolean;
  v_old_max_mics integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_settings_patch' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_live_room_settings_admin(p_room_id, v_actor) THEN
    RAISE EXCEPTION 'room_settings_admin_required' USING ERRCODE = '42501';
  END IF;

  v_old_max_mics := v_room.max_mics;
  v_title := v_room.title;
  v_topic := v_room.topic;
  v_description := v_room.description;
  v_category := v_room.category;
  v_visibility := v_room.visibility;
  v_max_mics := v_room.max_mics;
  v_plan_seats := COALESCE(v_room.mic_plan_seats, 6);
  v_plan_expires := v_room.mic_plan_expires_at;
  v_mic_mode := v_room.mic_mode;
  v_welcome := v_room.welcome_message;
  v_avatar_url := v_room.avatar_url;
  v_bg_url := v_room.background_url;
  v_business_page_id := v_room.business_page_id;
  v_chat_disabled := COALESCE(v_room.chat_disabled, false);

  IF v_plan_expires IS NOT NULL AND v_plan_expires <= clock_timestamp() THEN
    v_plan_seats := 6;
    v_plan_expires := NULL;
    IF v_max_mics > 6 THEN
      v_max_mics := 6;
    END IF;
  END IF;

  IF p_patch ? 'title' THEN
    v_title := pg_catalog.btrim(coalesce(p_patch->>'title', ''));
    IF v_title = '' THEN
      RAISE EXCEPTION 'title_required' USING ERRCODE = '22023';
    END IF;
    v_title := left(v_title, 120);
  END IF;

  IF p_patch ? 'topic' THEN
    v_topic := NULLIF(left(pg_catalog.btrim(coalesce(p_patch->>'topic', '')), 200), '');
  END IF;

  IF p_patch ? 'description' THEN
    v_description := left(pg_catalog.btrim(coalesce(p_patch->>'description', '')), 2000);
  END IF;

  IF p_patch ? 'category' THEN
    v_category := NULLIF(lower(pg_catalog.btrim(coalesce(p_patch->>'category', ''))), '');
    IF v_category IS NOT NULL AND v_category !~ '^[a-z][a-z0-9_-]{0,63}$' THEN
      RAISE EXCEPTION 'invalid_category' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'visibility' THEN
    v_visibility := lower(pg_catalog.btrim(coalesce(p_patch->>'visibility', '')));
    IF v_visibility NOT IN ('public', 'hidden') THEN
      RAISE EXCEPTION 'invalid_visibility' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'max_mics' THEN
    v_max_mics := (p_patch->>'max_mics')::integer;
    IF v_max_mics IS NULL OR v_max_mics NOT IN (2, 4, 6, 9, 12) THEN
      RAISE EXCEPTION 'invalid_max_mics' USING ERRCODE = '22023';
    END IF;
    IF v_max_mics IN (9, 12) THEN
      IF v_plan_seats < v_max_mics
         OR v_plan_expires IS NULL
         OR v_plan_expires <= clock_timestamp() THEN
        RAISE EXCEPTION 'mic_plan_required' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF p_patch ? 'mic_mode' THEN
    v_mic_mode := lower(pg_catalog.btrim(coalesce(p_patch->>'mic_mode', '')));
    IF v_mic_mode NOT IN ('open', 'requests') THEN
      RAISE EXCEPTION 'invalid_mic_mode' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'welcome_message' THEN
    v_welcome := left(pg_catalog.btrim(coalesce(p_patch->>'welcome_message', '')), 500);
  END IF;

  IF p_patch ? 'avatar_url' THEN
    v_avatar_url := NULLIF(pg_catalog.btrim(coalesce(p_patch->>'avatar_url', '')), '');
    IF COALESCE(famo_private.quality_enabled(), false) AND v_avatar_url IS NULL THEN
      RAISE EXCEPTION 'room_cover_required' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_patch ? 'background_url' THEN
    v_bg_url := NULLIF(pg_catalog.btrim(coalesce(p_patch->>'background_url', '')), '');
  END IF;

  IF p_patch ? 'business_page_id' THEN
    IF NULLIF(pg_catalog.btrim(coalesce(p_patch->>'business_page_id', '')), '') IS NULL THEN
      v_business_page_id := NULL;
    ELSE
      v_business_page_id := (p_patch->>'business_page_id')::uuid;
      IF NOT EXISTS (
        SELECT 1
          FROM public.business_pages bp
         WHERE bp.id = v_business_page_id
           AND bp.owner_user_id = v_room.owner_user_id
           AND bp.is_active = true
      ) THEN
        RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF p_patch ? 'chat_disabled' THEN
    v_chat_disabled := COALESCE((p_patch->>'chat_disabled')::boolean, false);
  END IF;

  UPDATE public.live_rooms
     SET title = v_title,
         topic = v_topic,
         description = v_description,
         category = v_category,
         visibility = v_visibility,
         max_mics = v_max_mics,
         mic_plan_seats = v_plan_seats,
         mic_plan_expires_at = v_plan_expires,
         mic_mode = v_mic_mode,
         welcome_message = v_welcome,
         avatar_url = v_avatar_url,
         background_url = v_bg_url,
         business_page_id = v_business_page_id,
         chat_disabled = v_chat_disabled,
         updated_at = now()
   WHERE id = p_room_id
   RETURNING * INTO v_room;

  IF v_max_mics > v_old_max_mics THEN
    PERFORM public.ensure_room_seats(p_room_id);
  ELSIF v_max_mics < v_old_max_mics THEN
    UPDATE public.live_room_mic_sessions ms
       SET ended_at = clock_timestamp()
      WHERE ms.room_id = p_room_id
        AND ms.ended_at IS NULL
        AND ms.seat_no > v_max_mics;

    DELETE FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND seat_no > v_max_mics;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.subscribe_room_mic_plan_secure(
  p_room_id uuid,
  p_seats integer,
  p_billing_cycle text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cycle text := lower(pg_catalog.btrim(coalesce(p_billing_cycle, '')));
  v_room public.live_rooms%ROWTYPE;
  v_old famo_private.room_mic_plan_requests%ROWTYPE;
  v_cost integer := 0;
  v_days integer := 0;
  v_coins integer := 0;
  v_new_balance integer := 0;
  v_plan_active boolean := false;
  v_target_plan_seats integer := 6;
  v_expiry timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NULL OR p_request_id IS NULL OR p_seats NOT IN (9, 12) OR v_cycle NOT IN ('monthly', 'yearly') THEN
    RAISE EXCEPTION 'invalid_mic_plan' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = v_actor FOR UPDATE;

  SELECT *
    INTO v_room
    FROM public.live_rooms
   WHERE id = p_room_id
   FOR UPDATE;

  IF NOT FOUND OR NOT COALESCE(public.is_live_room_settings_admin(p_room_id, v_actor), false) THEN
    RAISE EXCEPTION 'room_management_required' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_old
    FROM famo_private.room_mic_plan_requests
   WHERE actor_id = v_actor AND request_id = p_request_id;

  IF FOUND THEN
    IF v_old.room_id IS DISTINCT FROM p_room_id
       OR v_old.target_seats IS DISTINCT FROM p_seats
       OR v_old.billing_cycle IS DISTINCT FROM v_cycle THEN
      RAISE EXCEPTION 'request_conflict' USING ERRCODE = '40001';
    END IF;
    SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_actor;
    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'coins_spent', v_old.coins_spent,
      'new_balance', COALESCE(v_coins, 0),
      'mic_plan_seats', v_room.mic_plan_seats,
      'mic_plan_expires_at', v_room.mic_plan_expires_at,
      'max_mics', v_room.max_mics,
      'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
    );
  END IF;

  IF p_seats = 9 AND v_cycle = 'monthly' THEN
    v_cost := 20000;
    v_days := 30;
  ELSIF p_seats = 9 AND v_cycle = 'yearly' THEN
    v_cost := 180000;
    v_days := 365;
  ELSIF p_seats = 12 AND v_cycle = 'monthly' THEN
    v_cost := 30000;
    v_days := 30;
  ELSIF p_seats = 12 AND v_cycle = 'yearly' THEN
    v_cost := 270000;
    v_days := 365;
  ELSE
    RAISE EXCEPTION 'invalid_mic_plan' USING ERRCODE = '22023';
  END IF;

  SELECT coins
    INTO v_coins
    FROM public.wallets
   WHERE user_id = v_actor
   FOR UPDATE;

  IF NOT FOUND OR COALESCE(v_coins, 0) < v_cost THEN
    RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.wallets
     SET coins = coins - v_cost,
         updated_at = now()
   WHERE user_id = v_actor
   RETURNING coins INTO v_new_balance;

  v_plan_active := (v_room.mic_plan_expires_at IS NOT NULL AND v_room.mic_plan_expires_at > clock_timestamp());

  IF v_plan_active THEN
    v_target_plan_seats := GREATEST(COALESCE(v_room.mic_plan_seats, 6), p_seats);
    IF p_seats >= COALESCE(v_room.mic_plan_seats, 6) THEN
      v_expiry := v_room.mic_plan_expires_at + make_interval(days => v_days);
    ELSE
      v_expiry := v_room.mic_plan_expires_at + make_interval(days => v_days);
    END IF;
  ELSE
    v_target_plan_seats := p_seats;
    v_expiry := clock_timestamp() + make_interval(days => v_days);
  END IF;

  UPDATE public.live_rooms
     SET mic_plan_seats = v_target_plan_seats,
         mic_plan_expires_at = v_expiry,
         max_mics = p_seats,
         updated_at = now()
   WHERE id = p_room_id
   RETURNING * INTO v_room;

  PERFORM public.ensure_room_seats(p_room_id);

  INSERT INTO famo_private.room_mic_plan_requests (
    actor_id, request_id, room_id, target_seats, billing_cycle, coins_spent, expires_at
  )
  VALUES (
    v_actor, p_request_id, p_room_id, p_seats, v_cycle, v_cost, v_expiry
  );

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_actor,
    'room_mic_plan_purchase',
    -v_cost,
    format('Room mic seats plan (%s seats / %s)', p_seats, v_cycle),
    jsonb_build_object(
      'room_id', p_room_id,
      'request_id', p_request_id,
      'seats', p_seats,
      'billing_cycle', v_cycle,
      'expires_at', v_expiry
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'coins_spent', v_cost,
    'new_balance', v_new_balance,
    'mic_plan_seats', v_room.mic_plan_seats,
    'mic_plan_expires_at', v_room.mic_plan_expires_at,
    'max_mics', v_room.max_mics,
    'room', (to_jsonb(v_room) - 'pin_hash' - 'lock_pin' - 'metadata')
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.subscribe_room_mic_plan_secure(uuid, integer, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_room_mic_plan(uuid) TO authenticated;

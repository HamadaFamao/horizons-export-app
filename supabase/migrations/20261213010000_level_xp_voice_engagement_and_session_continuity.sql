-- Level/XP Progression + Voice Room Engagement Hearts + Session Continuity
-- Fixes:
--   1. FAMO-000033: Keep wallets.xp & wallets.level synchronized across all gift settlement flows
--      (stage gifts, bag gifts, post gifts, profile gifts) + safe historical XP backfill.
--   2. Voice Room Tap-to-Like Heart: live_rooms.like_count + public.record_live_room_taps RPC.
--   3. Voice Room Session Continuity: protect active voice users from premature 90s idle eviction
--      by refreshing room presence in voice_media_snapshot and raising idle threshold to 1800s.

-- ============================================================================
-- 1. Automatic wallet XP -> Level sync trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.sync_wallet_level_from_xp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  NEW.xp := GREATEST(COALESCE(NEW.xp, 0), 0);
  NEW.level := public.calculate_level_from_xp(LEAST(NEW.xp, 2147483647)::integer);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_wallet_level_from_xp ON public.wallets;
CREATE TRIGGER trg_sync_wallet_level_from_xp
  BEFORE INSERT OR UPDATE OF xp, level ON public.wallets
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.sync_wallet_level_from_xp();

-- ============================================================================
-- 2. Update gift settlement RPCs to reliably increment sender XP (trigger sets level)
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.settle_stage_gift(
  p_room_id uuid,
  p_receiver_id uuid,
  p_gift_id bigint,
  p_message text DEFAULT NULL::text,
  p_broadcast_id uuid DEFAULT NULL::uuid,
  p_channel_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift gift_catalog%rowtype;
  v_sender_wallet wallets%rowtype;
  v_event_id bigint;
  v_sent_gift_id bigint;
  v_gems_awarded int;
  v_effect_level text;
  v_animation_type text;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(), p_receiver_id, p_gift_id, p_room_id, true);
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable'
    );
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND OR NOT v_gift.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  IF NOT v_gift.is_room_gift_enabled THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_available_in_room');
  END IF;

  v_effect_level   := COALESCE(v_gift.effect_level, 'small');
  v_animation_type := COALESCE(v_gift.animation_type, 'floating');
  v_gems_awarded   := COALESCE(v_gift.gems_awarded, 0);

  IF v_gift.cost > 0 THEN
    SELECT * INTO v_sender_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
    IF NOT FOUND OR v_sender_wallet.coins < v_gift.cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
    END IF;
    UPDATE wallets
       SET coins = coins - v_gift.cost,
           xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + v_gift.cost::bigint)::integer,
           updated_at = now()
     WHERE user_id = v_sender_id;
  END IF;

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
       SET gems = gems + v_gems_awarded,
           updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at, broadcast_id, channel_id
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gems_awarded,
    p_message, now(), p_broadcast_id, p_channel_id
  )
  RETURNING id INTO v_sent_gift_id;

  IF p_broadcast_id IS NULL THEN
    INSERT INTO live_room_gift_events (
      room_id, sender_id, receiver_id, gift_id, sent_gift_id,
      coins_spent, gems_awarded, created_at
    )
    VALUES (
      p_room_id, v_sender_id, p_receiver_id, p_gift_id, v_sent_gift_id,
      v_gift.cost, v_gems_awarded, now()
    )
    RETURNING id INTO v_event_id;
  ELSE
    INSERT INTO famo_private.broadcast_gift_events(
      broadcast_id, channel_id, sender_id, recipient_id, sent_gift_id
    )
    VALUES (
      p_broadcast_id, p_channel_id, v_sender_id, p_receiver_id, v_sent_gift_id
    )
    RETURNING id INTO v_event_id;
  END IF;

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts', v_sent_gift_id, p_gift_id, v_sender_id, p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'sent_gift_id', v_sent_gift_id,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gems_awarded,
    'effect_level', v_effect_level,
    'animation_type', v_animation_type
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.settle_stage_bag_gift(
  p_receiver_id uuid,
  p_gift_id bigint,
  p_message text DEFAULT NULL::text,
  p_broadcast_id uuid DEFAULT NULL::uuid,
  p_channel_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_sender_id uuid := auth.uid();
  v_gift public.gift_catalog%rowtype;
  v_quantity integer;
  v_expires_at timestamptz;
  v_gems_awarded int;
  v_sent_gift_id bigint;
  v_event_id bigint;
BEGIN
  PERFORM famo_private.assert_gift_ingress(auth.uid(), p_receiver_id, p_gift_id, NULL, false);

  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  IF p_broadcast_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_unavailable');
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable'
    );
  END IF;

  SELECT quantity, expires_at
    INTO v_quantity, v_expires_at
    FROM public.user_bag_items
   WHERE user_id = v_sender_id AND gift_id = p_gift_id
   FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  IF v_expires_at IS NOT NULL AND v_expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'bag_gift_expired');
  END IF;

  UPDATE public.user_bag_items
     SET quantity = quantity - 1
   WHERE user_id = v_sender_id AND gift_id = p_gift_id;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  IF COALESCE(v_gift.cost, 0) > 0 THEN
    PERFORM ensure_wallet(v_sender_id);
    UPDATE wallets
       SET xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + v_gift.cost::bigint)::integer,
           updated_at = now()
     WHERE user_id = v_sender_id;
  END IF;

  v_gems_awarded := COALESCE(v_gift.gems_awarded, 0);

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
       SET gems = gems + v_gems_awarded,
           updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at, broadcast_id, channel_id
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, 0, v_gems_awarded,
    p_message, now(), p_broadcast_id, p_channel_id
  )
  RETURNING id INTO v_sent_gift_id;

  INSERT INTO famo_private.broadcast_gift_events(
    broadcast_id, channel_id, sender_id, recipient_id, sent_gift_id
  )
  VALUES (
    p_broadcast_id, p_channel_id, v_sender_id, p_receiver_id, v_sent_gift_id
  )
  RETURNING id INTO v_event_id;

  PERFORM famo_gift_acceptance.capture_unit(
    'sent_gifts', v_sent_gift_id, p_gift_id, v_sender_id, p_receiver_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'sent_gift_id', v_sent_gift_id,
    'coins_spent', 0,
    'gems_awarded', v_gems_awarded,
    'effect_level', COALESCE(v_gift.effect_level, 'small'),
    'animation_type', COALESCE(v_gift.animation_type, 'floating'),
    'remaining_quantity', v_quantity - 1,
    'is_bag_gift', true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.use_bag_gift(
  p_user_id uuid,
  p_gift_id bigint,
  p_receiver_id uuid,
  p_room_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_competition_source bigint;
  v_quantity integer;
  v_expires_at timestamptz;
  v_gift public.gift_catalog%ROWTYPE;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id, p_receiver_id, p_gift_id, p_room_id, false);

  SELECT quantity, expires_at
    INTO v_quantity, v_expires_at
    FROM public.user_bag_items
   WHERE user_id = p_user_id AND gift_id = p_gift_id
   FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  IF v_expires_at IS NOT NULL AND v_expires_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'bag_gift_expired');
  END IF;

  UPDATE public.user_bag_items
     SET quantity = quantity - 1
   WHERE user_id = p_user_id AND gift_id = p_gift_id;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;

  IF COALESCE(v_gift.cost, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_user_id);
    UPDATE public.wallets
       SET xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + v_gift.cost::bigint)::integer,
           updated_at = now()
     WHERE user_id = p_user_id;
  END IF;

  IF COALESCE(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
       SET gems = gems + v_gift.gems_awarded,
           updated_at = now()
     WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO public.live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  )
  VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, COALESCE(v_gift.gems_awarded, 0), 1
  )
  RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('bag_event', v_competition_source, p_gift_id, p_user_id, p_receiver_id);

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_competition_source,
    'coins_spent', 0,
    'gems_awarded', COALESCE(v_gift.gems_awarded, 0),
    'effect_level', COALESCE(v_gift.effect_level, 'small'),
    'animation_type', COALESCE(v_gift.animation_type, 'floating'),
    'remaining_quantity', v_quantity - 1
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_post record;
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_post FROM posts WHERE id = p_post_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_post.business_page_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_gifts_disabled');
  END IF;

  IF v_post.user_id = v_sender_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_own_post');
  END IF;

  IF NOT public.can_user_receive_post_gifts(v_post.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_post_gifts_locked');
  END IF;

  PERFORM famo_private.assert_gift_ingress(v_sender_id, v_post.user_id, p_gift_id, NULL, true);

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  UPDATE wallets
     SET coins = coins - v_gift.cost,
         xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + COALESCE(v_gift.cost, 0)::bigint)::integer,
         updated_at = now()
   WHERE user_id = v_sender_id;

  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(v_post.user_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now() WHERE user_id = v_post.user_id;
  END IF;

  INSERT INTO post_gifts (post_id, sender_id, gift_id, gems_awarded, coins_spent)
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost)
  RETURNING id INTO v_competition_source;

  PERFORM famo_gift_acceptance.capture_unit('post_gifts', v_competition_source, p_gift_id, v_sender_id, v_post.user_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_profile_gift(p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  IF NOT public.can_user_receive_profile_gifts(p_receiver_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_profile_gifts_locked');
  END IF;

  PERFORM famo_private.assert_gift_ingress(auth.uid(), p_receiver_id, p_gift_id, NULL, true);

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  UPDATE wallets
     SET coins = coins - v_gift.cost,
         xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + COALESCE(v_gift.cost, 0)::bigint)::integer,
         updated_at = now()
   WHERE user_id = v_sender_id;

  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now() WHERE user_id = p_receiver_id;
  END IF;

  INSERT INTO sent_gifts (sender_id, recipient_id, gift_id, coins_spent, gems_awarded, message)
  VALUES (v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gift.gems_awarded, p_message)
  RETURNING id INTO v_competition_source;

  INSERT INTO notifications (user_id, actor_id, type, entity_type)
  VALUES (p_receiver_id, v_sender_id, 'gift_received', 'gift');

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts', v_competition_source, p_gift_id, v_sender_id, p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$function$;

-- ============================================================================
-- 3. Safe one-time XP backfill & wallet level reconciliation
-- ============================================================================
WITH historical_gift_xp AS (
  SELECT user_id,
         LEAST(2147483647::bigint, SUM(gift_xp))::integer AS total_xp
  FROM (
    SELECT sg.sender_id AS user_id,
           SUM(
             CASE
               WHEN COALESCE(sg.coins_spent, 0) > 0 THEN sg.coins_spent::bigint
               ELSE GREATEST(COALESCE(gc.cost, 0), 0)::bigint
             END
           ) AS gift_xp
      FROM public.sent_gifts sg
      LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
     GROUP BY sg.sender_id

    UNION ALL

    SELECT pg.sender_id AS user_id,
           SUM(GREATEST(COALESCE(pg.coins_spent, 0), 0)::bigint) AS gift_xp
      FROM public.post_gifts pg
     GROUP BY pg.sender_id

    UNION ALL

    SELECT lge.sender_id AS user_id,
           SUM(GREATEST(COALESCE(gc.cost, 0), 0)::bigint * GREATEST(COALESCE(lge.quantity, 1), 1)::bigint) AS gift_xp
      FROM public.live_room_gift_events lge
      LEFT JOIN public.gift_catalog gc ON gc.id = lge.gift_id
     WHERE lge.sent_gift_id IS NULL
     GROUP BY lge.sender_id
  ) combined
  GROUP BY user_id
)
UPDATE public.wallets w
   SET xp = GREATEST(COALESCE(w.xp, 0), h.total_xp),
       updated_at = now()
  FROM historical_gift_xp h
 WHERE w.user_id = h.user_id
   AND h.total_xp > COALESCE(w.xp, 0);

UPDATE public.wallets
   SET level = public.calculate_level_from_xp(LEAST(GREATEST(COALESCE(xp, 0), 0), 2147483647)::integer),
       updated_at = now()
 WHERE level IS DISTINCT FROM public.calculate_level_from_xp(LEAST(GREATEST(COALESCE(xp, 0), 0), 2147483647)::integer);

-- ============================================================================
-- 4. Voice Room Engagement Heart Persistence (like_count + record_live_room_taps)
-- ============================================================================
ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS like_count bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.record_live_room_taps(
  p_room_id uuid,
  p_tap_count integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_taps integer := GREATEST(1, LEAST(COALESCE(p_tap_count, 1), 50));
  v_total bigint;
  v_allowed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_required');
  END IF;

  SELECT (
    COALESCE(public.room_admission_access(p_room_id), false)
    OR EXISTS (
      SELECT 1 FROM public.live_rooms r
       WHERE r.id = p_room_id AND r.owner_user_id = v_uid
    )
  ) INTO v_allowed;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  UPDATE public.live_rooms
     SET like_count = COALESCE(like_count, 0) + v_taps
   WHERE id = p_room_id
     AND is_active = true
  RETURNING like_count INTO v_total;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'like_count', COALESCE(v_total, 0),
    'added', v_taps
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.record_live_room_taps(uuid, integer) TO authenticated;

-- ============================================================================
-- 5. Voice Room Continuity: refresh presence in voice_media_snapshot + raise idle cutoff
-- ============================================================================
CREATE OR REPLACE FUNCTION public.voice_media_snapshot(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_touched integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.room_admission_access(p_room_id) THEN
    RAISE EXCEPTION 'room_admission_required' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.voice_enforce_safety();
  PERFORM famo_private.reconcile_voice_media(p_room_id);

  UPDATE famo_private.voice_media_contexts
     SET last_seen_at = v_now
   WHERE room_id = p_room_id
     AND actor_id = v_uid
     AND current_context
     AND (last_seen_at IS NULL OR last_seen_at < v_now - interval '10 seconds');

  GET DIAGNOSTICS v_touched = ROW_COUNT;

  IF v_touched > 0 THEN
    UPDATE public.live_room_participants
       SET last_seen_at = v_now
     WHERE room_id = p_room_id
       AND user_id = v_uid
       AND left_at IS NULL;

    UPDATE public.live_room_presence
       SET last_seen = v_now
     WHERE room_id = p_room_id
       AND user_id = v_uid;
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'context_id', id,
          'generation', generation,
          'identity', provider_identity,
          'actor_id', actor_id,
          'state', state,
          'wants_publish', wants_publish
        )
      )
      FROM famo_private.voice_media_contexts
      WHERE room_id = p_room_id
        AND current_context
    ),
    '[]'::jsonb
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.cleanup_stale_live_room_participants(
  p_room_id uuid DEFAULT NULL::uuid,
  p_idle_seconds integer DEFAULT 1800
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_idle integer := GREATEST(300, LEAST(COALESCE(p_idle_seconds, 1800), 86400));
  v_cutoff timestamptz := clock_timestamp() - make_interval(secs => v_idle);
  v_voice_grace timestamptz := clock_timestamp() - interval '5 minutes';
  v_count integer := 0;
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  WITH closed AS (
    UPDATE public.live_room_participants p
       SET left_at = clock_timestamp(),
           admitted_at = NULL
     WHERE (p_room_id IS NULL OR p.room_id = p_room_id)
       AND p.left_at IS NULL
       AND COALESCE(p.last_seen_at, p.joined_at, clock_timestamp() - interval '1 day') < v_cutoff
       AND NOT EXISTS (
         SELECT 1
           FROM famo_private.voice_media_contexts c
          WHERE c.room_id = p.room_id
            AND c.actor_id = p.user_id
            AND c.current_context = true
            AND COALESCE(c.last_seen_at, c.created_at) >= v_voice_grace
       )
     RETURNING p.room_id, p.user_id
  )
  SELECT count(*)::integer INTO v_count FROM closed;

  UPDATE public.live_room_mic_seats s
     SET user_id = NULL,
         occupied_at = NULL,
         updated_at = clock_timestamp()
   WHERE (p_room_id IS NULL OR s.room_id = p_room_id)
     AND s.user_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.live_room_participants p
        WHERE p.room_id = s.room_id
          AND p.user_id = s.user_id
          AND p.left_at IS NULL
          AND COALESCE(p.is_banned, false) = false
     );

  UPDATE public.live_room_mic_sessions ms
     SET ended_at = clock_timestamp()
   WHERE (p_room_id IS NULL OR ms.room_id = p_room_id)
     AND ms.ended_at IS NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.live_room_mic_seats s
        WHERE s.room_id = ms.room_id
          AND s.user_id = ms.user_id
     );

  DELETE FROM public.live_room_presence pr
   WHERE (p_room_id IS NULL OR pr.room_id = p_room_id)
     AND (
       COALESCE(pr.last_seen, pr.joined_at, clock_timestamp() - interval '1 day') < v_cutoff
       OR NOT EXISTS (
         SELECT 1
           FROM public.live_room_participants p
          WHERE p.room_id = pr.room_id
            AND p.user_id = pr.user_id
            AND p.left_at IS NULL
            AND COALESCE(p.is_banned, false) = false
       )
     );

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= clock_timestamp();

  PERFORM famo_private.cleanup_room_games_on_departure(p_room_id, NULL);

  RETURN v_count;
END;
$function$;

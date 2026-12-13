-- Fix Bag Gift XP calculation and backfill
-- All bag gifts (Slot & Crack rewards) have gift_catalog.cost = 0 and gems_awarded > 0.
-- Use GREATEST(COALESCE(v_gift.cost, 0), COALESCE(v_gift.gems_awarded, 0)) so sending
-- bag gifts awards XP & climbs user level while costing 0 coins to the sender.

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
  v_xp_award integer := 0;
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

  v_gems_awarded := COALESCE(v_gift.gems_awarded, 0);
  v_xp_award := GREATEST(COALESCE(v_gift.cost, 0), v_gems_awarded);

  IF v_xp_award > 0 THEN
    PERFORM ensure_wallet(v_sender_id);
    UPDATE wallets
       SET xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + v_xp_award::bigint)::integer,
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
  v_xp_award integer := 0;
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

  v_xp_award := GREATEST(COALESCE(v_gift.cost, 0), COALESCE(v_gift.gems_awarded, 0));

  IF v_xp_award > 0 THEN
    PERFORM public.ensure_wallet(p_user_id);
    UPDATE public.wallets
       SET xp = LEAST(2147483647::bigint, COALESCE(xp, 0)::bigint + v_xp_award::bigint)::integer,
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

-- Monotonic backfill including historical bag gifts whose cost = 0 and gems_awarded > 0
WITH historical_gift_xp AS (
  SELECT user_id,
         LEAST(2147483647::bigint, SUM(gift_xp))::integer AS total_xp
  FROM (
    SELECT sg.sender_id AS user_id,
           SUM(
             CASE
               WHEN COALESCE(sg.coins_spent, 0) > 0 THEN sg.coins_spent::bigint
               ELSE GREATEST(COALESCE(gc.cost, 0), COALESCE(gc.gems_awarded, 0), 0)::bigint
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
           SUM(GREATEST(COALESCE(gc.cost, 0), COALESCE(gc.gems_awarded, 0), 0)::bigint * GREATEST(COALESCE(lge.quantity, 1), 1)::bigint) AS gift_xp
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

-- No Seed classification, presence rule, grants or room-state changes.
set lock_timeout='3s';
CREATE OR REPLACE FUNCTION public.send_live_room_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;


  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND OR NOT v_gift.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  IF NOT v_gift.is_room_gift_enabled THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_available_in_room');
  END IF;

  -- ✅ نستخدم الـ settings من الـ DB مباشرة
  v_effect_level   := COALESCE(v_gift.effect_level, 'small');
  v_animation_type := COALESCE(v_gift.animation_type, 'floating');
  v_gems_awarded   := COALESCE(v_gift.gems_awarded, 0);

  IF v_gift.cost > 0 THEN
    SELECT * INTO v_sender_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
    IF NOT FOUND OR v_sender_wallet.coins < v_gift.cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
    END IF;
    UPDATE wallets
    SET coins = coins - v_gift.cost, updated_at = now()
    WHERE user_id = v_sender_id;
  END IF;

  IF v_gems_awarded > 0 THEN
    PERFORM ensure_wallet(p_receiver_id);
    UPDATE wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- ✅ بدون room_id
  INSERT INTO sent_gifts (
    sender_id, recipient_id, gift_id, coins_spent, gems_awarded,
    message, created_at
  )
  VALUES (
    v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gems_awarded,
    p_message, now()
  )
  RETURNING id INTO v_sent_gift_id;

  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id, sent_gift_id,
    coins_spent, gems_awarded, created_at
  )
  VALUES (
    p_room_id, v_sender_id, p_receiver_id, p_gift_id, v_sent_gift_id,
    v_gift.cost, v_gems_awarded, now()
  )
  RETURNING id INTO v_event_id;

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
$function$
;
CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_quantity integer;
  v_gift record;
BEGIN

  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;
  -- تحقق من وجود الهدية في الـ Bag
  SELECT quantity INTO v_quantity
  FROM user_bag_items
  WHERE user_id = p_user_id AND gift_id = p_gift_id
  FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  -- قلل الكمية
  UPDATE user_bag_items
  SET quantity = quantity - 1
  WHERE user_id = p_user_id AND gift_id = p_gift_id;

  -- جيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;

  -- سجل حدث الإرسال (زي هدية عادية)
  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  ) VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, v_gift.gems_awarded, 1
  );

  RETURN jsonb_build_object(
    'success', true,
    'remaining_quantity', v_quantity - 1
  );
END;
$function$
;

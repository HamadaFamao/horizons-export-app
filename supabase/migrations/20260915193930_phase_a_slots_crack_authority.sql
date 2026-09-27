BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.play_slot_spin(p_user_id uuid, p_room_id uuid, p_bet_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_wallet_coins integer;
  v_reel1 text; v_reel2 text; v_reel3 text;
  v_result_type text;
  v_coins_won integer := 0;
  v_gift_id bigint := null;
  v_spin_id bigint;
  v_gift_name text := null;
  v_gift_icon text := null;
  v_gift_gems integer := null;
  v_coins text[] := ARRAY['🍒','🍋','🍇','⭐','🔔'];
  v_rand float;
  v_idx integer; v_idx2 integer; v_idx3 integer;

  -- احتمالات حسب الـ Bet
  v_jackpot_prob float;
  v_gift_prob float;

  -- IDs الهدايا
  v_charm_id bigint;
  v_crown_id bigint;
  v_diamond_id bigint;
  v_trophy_id bigint;

  -- احتمالات الهدايا حسب الـ Bet
  v_charm_weight float;
  v_crown_weight float;
  v_diamond_weight float;
  v_trophy_weight float;
  v_gift_rand float;

BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF p_room_id IS NULL OR NOT coalesce(public.room_voice_access(p_room_id),false) THEN RAISE EXCEPTION 'room_access_denied' USING ERRCODE='42501'; END IF;

  IF p_bet_amount IS NULL OR p_bet_amount NOT IN (100, 500, 1000, 5000) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid bet amount');
  END IF;

  SELECT coins INTO v_wallet_coins
  FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < p_bet_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE wallets SET coins = coins - p_bet_amount WHERE user_id = p_user_id;

  -- جيب IDs الهدايا
  SELECT id INTO v_charm_id   FROM gift_catalog WHERE code = 'slot_lucky_charm'      AND is_active = true;
  SELECT id INTO v_crown_id   FROM gift_catalog WHERE code = 'slot_magic_crown'      AND is_active = true;
  SELECT id INTO v_diamond_id FROM gift_catalog WHERE code = 'slot_diamond_heart'    AND is_active = true;
  SELECT id INTO v_trophy_id  FROM gift_catalog WHERE code = 'slot_legendary_trophy' AND is_active = true;

  -- احتمالات حسب الـ Bet
  IF p_bet_amount = 100 THEN
    v_jackpot_prob   := 0.001; -- 0.1%
    v_gift_prob      := 0.01;  -- 1%
    v_charm_weight   := 0.95;
    v_crown_weight   := 0.05;
    v_diamond_weight := 0.0;
    v_trophy_weight  := 0.0;

  ELSIF p_bet_amount = 500 THEN
    v_jackpot_prob   := 0.003; -- 0.3%
    v_gift_prob      := 0.02;  -- 2%
    v_charm_weight   := 0.70;
    v_crown_weight   := 0.28;
    v_diamond_weight := 0.02;
    v_trophy_weight  := 0.0;

  ELSIF p_bet_amount = 1000 THEN
    v_jackpot_prob   := 0.005; -- 0.5%
    v_gift_prob      := 0.03;  -- 3%
    v_charm_weight   := 0.30;
    v_crown_weight   := 0.60;
    v_diamond_weight := 0.10;
    v_trophy_weight  := 0.0;

  ELSIF p_bet_amount = 5000 THEN
    v_jackpot_prob   := 0.01;  -- 1%
    v_gift_prob      := 0.05;  -- 5%
    v_charm_weight   := 0.0;
    v_crown_weight   := 0.20;
    v_diamond_weight := 0.50;
    v_trophy_weight  := 0.30;
  END IF;

  v_rand := random();

  IF v_rand < v_jackpot_prob THEN
    -- JACKPOT: دايماً Trophy
    v_result_type := 'jackpot';
    v_reel1 := '🏆'; v_reel2 := '🏆'; v_reel3 := '🏆';
    v_gift_id := v_trophy_id;
    v_coins_won := p_bet_amount * 10;

  ELSIF v_rand < v_jackpot_prob + v_gift_prob THEN
    -- GIFT WIN: حسب الـ weights
    v_result_type := 'gift_win';
    v_reel1 := '💎'; v_reel2 := '💎'; v_reel3 := '💎';
    v_gift_rand := random();

    IF v_gift_rand < v_charm_weight AND v_charm_id IS NOT NULL THEN
      v_gift_id := v_charm_id;
    ELSIF v_gift_rand < v_charm_weight + v_crown_weight AND v_crown_id IS NOT NULL THEN
      v_gift_id := v_crown_id;
    ELSIF v_gift_rand < v_charm_weight + v_crown_weight + v_diamond_weight AND v_diamond_id IS NOT NULL THEN
      v_gift_id := v_diamond_id;
    ELSIF v_trophy_id IS NOT NULL THEN
      v_gift_id := v_trophy_id;
    END IF;

    -- لو مفيش هدايا، حوّل لـ big_win
    IF v_gift_id IS NULL THEN
      v_result_type := 'big_win';
      v_reel1 := '🔔'; v_reel2 := '🔔'; v_reel3 := '🔔';
      v_coins_won := p_bet_amount * 5;
    END IF;

  ELSIF v_rand < v_jackpot_prob + v_gift_prob + 0.08 THEN
    -- BIG WIN: 3 متطابقين
    v_result_type := 'big_win';
    v_idx := 1 + floor(random() * 5)::integer;
    IF v_idx > 5 THEN v_idx := 5; END IF;
    v_reel1 := v_coins[v_idx];
    v_reel2 := v_reel1; v_reel3 := v_reel1;
    v_coins_won := p_bet_amount * 5;

  ELSIF v_rand < v_jackpot_prob + v_gift_prob + 0.08 + 0.25 THEN
    -- SMALL WIN: رمزين متطابقين
    v_result_type := 'small_win';
    v_idx := 1 + floor(random() * 5)::integer;
    IF v_idx > 5 THEN v_idx := 5; END IF;
    v_reel1 := v_coins[v_idx];
    v_reel2 := v_reel1;
    v_idx2 := v_idx;
    WHILE v_idx2 = v_idx LOOP
      v_idx2 := 1 + floor(random() * 5)::integer;
      IF v_idx2 > 5 THEN v_idx2 := 5; END IF;
    END LOOP;
    v_reel3 := v_coins[v_idx2];
    v_coins_won := p_bet_amount * 2;

  ELSE
    -- NO WIN: 3 رموز مختلفة
    v_result_type := 'no_win';
    v_idx := 1 + floor(random() * 5)::integer;
    IF v_idx > 5 THEN v_idx := 5; END IF;
    v_reel1 := v_coins[v_idx];
    v_idx2 := v_idx;
    WHILE v_idx2 = v_idx LOOP
      v_idx2 := 1 + floor(random() * 5)::integer;
      IF v_idx2 > 5 THEN v_idx2 := 5; END IF;
    END LOOP;
    v_reel2 := v_coins[v_idx2];
    v_idx3 := v_idx;
    WHILE v_idx3 = v_idx OR v_idx3 = v_idx2 LOOP
      v_idx3 := 1 + floor(random() * 5)::integer;
      IF v_idx3 > 5 THEN v_idx3 := 5; END IF;
    END LOOP;
    v_reel3 := v_coins[v_idx3];
    v_coins_won := 0;
  END IF;

  IF v_coins_won > 0 THEN
    UPDATE wallets SET coins = coins + v_coins_won WHERE user_id = p_user_id;
  END IF;

  IF v_gift_id IS NOT NULL THEN
    INSERT INTO user_bag_items (user_id, gift_id, quantity, acquired_from)
    VALUES (p_user_id, v_gift_id, 1, 'slot')
    ON CONFLICT (user_id, gift_id)
    DO UPDATE SET quantity = user_bag_items.quantity + 1;

    SELECT name_en, icon_url, gems_awarded
    INTO v_gift_name, v_gift_icon, v_gift_gems
    FROM gift_catalog WHERE id = v_gift_id;
  END IF;

  INSERT INTO slot_spins (
    user_id, room_id, bet_amount,
    reel1, reel2, reel3,
    result_type, coins_won, gift_id
  ) VALUES (
    p_user_id, p_room_id, p_bet_amount,
    v_reel1, v_reel2, v_reel3,
    v_result_type, v_coins_won, v_gift_id
  ) RETURNING id INTO v_spin_id;

  RETURN jsonb_build_object(
    'success', true,
    'spin_id', v_spin_id,
    'reel1', v_reel1,
    'reel2', v_reel2,
    'reel3', v_reel3,
    'result_type', v_result_type,
    'coins_won', v_coins_won,
    'gift_id', v_gift_id,
    'gift_name', v_gift_name,
    'gift_icon', v_gift_icon,
    'gift_gems', v_gift_gems
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.play_slot_spin(uuid,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.play_slot_spin(uuid,uuid,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.start_crack_session(p_user_id uuid, p_multiplier integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session crack_sessions;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profiles WHERE id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;

  -- Check existing active session
  SELECT * INTO v_session
  FROM crack_sessions
  WHERE user_id = p_user_id AND status = 'active'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'session', row_to_json(v_session),
      'existing', true
    );
  END IF;

  -- Validate multiplier
  IF p_multiplier IS NULL OR p_multiplier NOT IN (1, 3, 10) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid multiplier');
  END IF;

  -- Create new session
  INSERT INTO crack_sessions(user_id, multiplier, current_egg_id, attempts_left, total_won, total_spent)
  VALUES (p_user_id, p_multiplier, 1, 1, 0, 0)
  RETURNING * INTO v_session;

  RETURN jsonb_build_object(
    'success', true,
    'session', row_to_json(v_session),
    'existing', false
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.start_crack_session(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_crack_session(uuid,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.crack_egg(p_user_id uuid, p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session crack_sessions;
  v_egg crack_eggs;
  v_wallet_coins integer;
  v_actual_cost integer;
  v_actual_win integer;
  v_success boolean;
  v_win_chance float;
  v_prev_egg_id integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;

  SELECT * INTO v_session
  FROM crack_sessions
  WHERE id = p_session_id AND user_id = p_user_id AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No active session');
  END IF;

  SELECT * INTO v_egg FROM crack_eggs WHERE id = v_session.current_egg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Egg not found');
  END IF;

  IF v_egg.base_cost IS NULL OR v_egg.base_cost<=0 OR v_egg.base_win IS NULL OR v_egg.base_win<0 OR v_session.multiplier IS NULL OR v_session.multiplier NOT IN (1,3,10) THEN RAISE EXCEPTION 'invalid_game_configuration'; END IF;
  v_actual_cost := v_egg.base_cost * v_session.multiplier;
  v_actual_win  := v_egg.base_win  * v_session.multiplier;

  SELECT coins INTO v_wallet_coins FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  IF v_wallet_coins IS NULL OR v_wallet_coins < v_actual_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE wallets SET coins = coins - v_actual_cost WHERE user_id = p_user_id;

  -- Win chances designed for exciting gameplay:
  -- Easy start, gets harder in middle, very hard at top
  -- This creates the "so close" feeling
  v_win_chance := CASE v_egg.egg_order
    WHEN 1  THEN 0.80  -- Very easy to start
    WHEN 2  THEN 0.70  -- Still easy
    WHEN 3  THEN 0.60  -- Getting harder
    WHEN 4  THEN 0.52  -- Coin flip zone
    WHEN 5  THEN 0.48  -- Coin flip zone
    WHEN 6  THEN 0.44  -- Bronze - harder
    WHEN 7  THEN 0.40  -- Bronze - harder
    WHEN 8  THEN 0.36  -- Bronze - tough
    WHEN 9  THEN 0.32  -- Silver - tough
    WHEN 10 THEN 0.28  -- Silver - very tough
    WHEN 11 THEN 0.22  -- Silver - very tough
    WHEN 12 THEN 0.18  -- Gold - rare but possible
    ELSE 0.50
  END;

  v_success := random() < v_win_chance;

  INSERT INTO crack_attempts(session_id, user_id, egg_id, multiplier, cost_paid, win_amount, success)
  VALUES (p_session_id, p_user_id, v_egg.id, v_session.multiplier, v_actual_cost,
          CASE WHEN v_success THEN v_actual_win ELSE 0 END, v_success);

  IF v_success THEN
    UPDATE wallets SET coins = coins + v_actual_win WHERE user_id = p_user_id;

    IF v_egg.egg_order = 12 THEN
      UPDATE crack_sessions
      SET current_egg_id = 1, attempts_left = 1,
          total_won = total_won + v_actual_win,
          total_spent = total_spent + v_actual_cost,
          status = 'finished', updated_at = now()
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'cracked', true,
        'win_amount', v_actual_win, 'cost', v_actual_cost,
        'completed_all', true, 'next_egg_id', 1, 'attempts_left', 1
      );
    ELSE
      UPDATE crack_sessions
      SET current_egg_id = v_egg.id + 1, attempts_left = 2,
          total_won = total_won + v_actual_win,
          total_spent = total_spent + v_actual_cost, updated_at = now()
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'cracked', true,
        'win_amount', v_actual_win, 'cost', v_actual_cost,
        'completed_all', false, 'next_egg_id', v_egg.id + 1, 'attempts_left', 2
      );
    END IF;

  ELSE
    IF v_session.attempts_left > 1 THEN
      UPDATE crack_sessions
      SET attempts_left = attempts_left - 1,
          total_spent = total_spent + v_actual_cost, updated_at = now()
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'cracked', false, 'win_amount', 0,
        'cost', v_actual_cost, 'attempts_left', v_session.attempts_left - 1, 'go_back', false
      );
    ELSE
      IF v_egg.egg_order > 1 THEN
        SELECT id INTO v_prev_egg_id FROM crack_eggs WHERE egg_order = v_egg.egg_order - 1;
        UPDATE crack_sessions
        SET current_egg_id = v_prev_egg_id, attempts_left = 2,
            total_spent = total_spent + v_actual_cost, updated_at = now()
        WHERE id = p_session_id;

        RETURN jsonb_build_object(
          'success', true, 'cracked', false, 'win_amount', 0,
          'cost', v_actual_cost, 'attempts_left', 0,
          'go_back', true, 'back_to_egg_id', v_prev_egg_id
        );
      ELSE
        UPDATE crack_sessions
        SET attempts_left = 1, total_spent = total_spent + v_actual_cost, updated_at = now()
        WHERE id = p_session_id;

        RETURN jsonb_build_object(
          'success', true, 'cracked', false, 'win_amount', 0,
          'cost', v_actual_cost, 'attempts_left', 1, 'go_back', false
        );
      END IF;
    END IF;
  END IF;
END;
$function$
;
REVOKE ALL ON FUNCTION public.crack_egg(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crack_egg(uuid,uuid) TO authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.slot_spins,public.crack_sessions,public.crack_attempts FROM PUBLIC,anon,authenticated;
DO $block$ DECLARE t text;c record;BEGIN
 FOREACH t IN ARRAY ARRAY['slot_spins','crack_sessions','crack_attempts'] LOOP
  FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=t LOOP
   EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,t);
  END LOOP;
 END LOOP;
END $block$;
ALTER TABLE public.crack_eggs ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_crack_catalog_read ON public.crack_eggs FOR SELECT TO authenticated USING(true);
CREATE POLICY phase_a_crack_catalog_admin ON public.crack_eggs FOR ALL TO authenticated USING(public.is_admin(auth.uid())) WITH CHECK(public.is_admin(auth.uid()));
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.crack_eggs FROM PUBLIC,anon,authenticated;
COMMIT;

-- Phase 10.21: Lucky Slots 4x4 Solo Overhaul & Games Arcade Authority
-- 1. Allow standalone Games Arcade spins (room_id nullable on slot_spins)
-- 2. Add authoritative 4x4 grid & winning_lines jsonb storage on slot_spins
-- 3. Add public.get_slot_catalog() RPC returning bet options, multipliers, and active slot gifts
-- 4. Upgrade public.play_slot_spin(uuid, uuid, integer) in-place (exact 3-arg signature)
--    with room/standalone guard, authoritative 4x4 matrix builder, and full gift/wallet payload.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.slot_spins
  ALTER COLUMN room_id DROP NOT NULL;

ALTER TABLE public.slot_spins
  ADD COLUMN IF NOT EXISTS grid jsonb;

ALTER TABLE public.slot_spins
  ADD COLUMN IF NOT EXISTS winning_lines jsonb;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.slot_spins FROM PUBLIC, anon, authenticated;

DO $block$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'slot_spins'
  LOOP
    EXECUTE format(
      'REVOKE INSERT(%I), UPDATE(%I), REFERENCES(%I) ON public.slot_spins FROM PUBLIC, anon, authenticated',
      c.column_name, c.column_name, c.column_name
    );
  END LOOP;
END $block$;

CREATE OR REPLACE FUNCTION public.get_slot_catalog()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_gifts jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'code', g.code,
      'name_en', g.name_en,
      'name_ar', g.name_ar,
      'icon_url', g.icon_url,
      'gems_awarded', g.gems_awarded,
      'effect_level', g.effect_level,
      'min_bet', CASE g.code
        WHEN 'slot_lucky_charm' THEN 100
        WHEN 'slot_magic_crown' THEN 100
        WHEN 'slot_diamond_heart' THEN 500
        WHEN 'slot_legendary_trophy' THEN 5000
        ELSE 100
      END
    )
    ORDER BY g.gems_awarded ASC, g.id ASC
  )
  INTO v_gifts
  FROM public.gift_catalog g
  WHERE g.code IN (
    'slot_lucky_charm',
    'slot_magic_crown',
    'slot_diamond_heart',
    'slot_legendary_trophy'
  )
    AND g.is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'bets', jsonb_build_array(100, 500, 1000, 5000),
    'grid_size', 4,
    'paylines', 4,
    'multipliers', jsonb_build_object(
      'small_win', 2,
      'big_win', 5,
      'jackpot', 10
    ),
    'gifts', coalesce(v_gifts, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_slot_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_slot_catalog() TO authenticated;

CREATE OR REPLACE FUNCTION public.play_slot_spin(
  p_user_id uuid,
  p_room_id uuid,
  p_bet_amount integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_wallet_coins integer;
  v_wallet_after integer;
  v_reel1 text;
  v_reel2 text;
  v_reel3 text;
  v_result_type text;
  v_coins_won integer := 0;
  v_gift_id bigint := null;
  v_spin_id bigint;
  v_gift_code text := null;
  v_gift_name text := null;
  v_gift_name_ar text := null;
  v_gift_icon text := null;
  v_gift_gems integer := null;

  v_regular_syms text[] := ARRAY['cherry', 'lemon', 'grape', 'star', 'bell'];
  v_regular_emojis text[] := ARRAY['🍒', '🍋', '🍇', '⭐', '🔔'];
  v_cells text[] := array_fill(''::text, ARRAY[4, 4]);
  v_grid_json jsonb;
  v_winning_lines jsonb := '[]'::jsonb;
  v_win_cells jsonb;

  v_rand float;
  v_idx integer;
  v_idx2 integer;
  v_idx3 integer;
  v_win_row integer := -1;
  v_win_row_1b integer := 0;
  v_win_sym text;
  v_other_sym text;
  v_win_emoji text;
  v_other_emoji text;

  -- Odds scaled by bet tier
  v_jackpot_prob float;
  v_gift_prob float;

  -- Gift IDs
  v_charm_id bigint;
  v_crown_id bigint;
  v_diamond_id bigint;
  v_trophy_id bigint;

  -- Gift weights scaled by bet tier
  v_charm_weight float;
  v_crown_weight float;
  v_diamond_weight float;
  v_trophy_weight float;
  v_gift_rand float;

  -- Non-winning row builder counters
  v_r integer;
  v_c integer;
  v_k integer;
  v_i integer;
  v_cand text;
  v_chosen text;
  v_row_cnt integer;
  v_col_cnt integer;
  v_diag1_cnt integer;
  v_diag2_cnt integer;
  v_row_special_cnt integer;
  v_reg_candidates text[];
  v_spec_candidates text[];
  v_pick_idx integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  -- Allow NULL p_room_id for standalone Games Arcade; in a room, allow any non-banned visitor
  IF p_room_id IS NOT NULL AND NOT coalesce(public.room_voice_access(p_room_id), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  IF p_bet_amount IS NULL OR p_bet_amount NOT IN (100, 500, 1000, 5000) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid bet amount');
  END IF;

  SELECT coins INTO v_wallet_coins
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < p_bet_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE public.wallets
  SET coins = coins - p_bet_amount
  WHERE user_id = p_user_id;

  -- Active slot gift catalog IDs
  SELECT id INTO v_charm_id   FROM public.gift_catalog WHERE code = 'slot_lucky_charm'      AND is_active = true LIMIT 1;
  SELECT id INTO v_crown_id   FROM public.gift_catalog WHERE code = 'slot_magic_crown'      AND is_active = true LIMIT 1;
  SELECT id INTO v_diamond_id FROM public.gift_catalog WHERE code = 'slot_diamond_heart'    AND is_active = true LIMIT 1;
  SELECT id INTO v_trophy_id  FROM public.gift_catalog WHERE code = 'slot_legendary_trophy' AND is_active = true LIMIT 1;

  -- Bet-scaled odds & gift weights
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
    v_result_type := 'jackpot';
    v_gift_id := v_trophy_id;
    v_coins_won := p_bet_amount * 10;
    v_win_row := LEAST(3, GREATEST(0, floor(random() * 4)::integer));
    v_win_row_1b := v_win_row + 1;
    v_cells[v_win_row_1b][1] := 'trophy';
    v_cells[v_win_row_1b][2] := 'trophy';
    v_cells[v_win_row_1b][3] := 'trophy';
    v_cells[v_win_row_1b][4] := 'trophy';
    v_reel1 := '🏆';
    v_reel2 := '🏆';
    v_reel3 := '🏆';
    v_winning_lines := jsonb_build_array(
      jsonb_build_object(
        'line_index', v_win_row,
        'symbol', 'trophy',
        'match_count', 4,
        'multiplier', 10,
        'cells', jsonb_build_array(
          jsonb_build_array(v_win_row, 0),
          jsonb_build_array(v_win_row, 1),
          jsonb_build_array(v_win_row, 2),
          jsonb_build_array(v_win_row, 3)
        )
      )
    );

  ELSIF v_rand < v_jackpot_prob + v_gift_prob THEN
    v_result_type := 'gift_win';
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

    v_win_row := LEAST(3, GREATEST(0, floor(random() * 4)::integer));
    v_win_row_1b := v_win_row + 1;

    IF v_gift_id IS NOT NULL THEN
      v_cells[v_win_row_1b][1] := 'diamond';
      v_cells[v_win_row_1b][2] := 'diamond';
      v_cells[v_win_row_1b][3] := 'diamond';
      v_cells[v_win_row_1b][4] := 'diamond';
      v_reel1 := '💎';
      v_reel2 := '💎';
      v_reel3 := '💎';
      v_winning_lines := jsonb_build_array(
        jsonb_build_object(
          'line_index', v_win_row,
          'symbol', 'diamond',
          'match_count', 4,
          'multiplier', 0,
          'cells', jsonb_build_array(
            jsonb_build_array(v_win_row, 0),
            jsonb_build_array(v_win_row, 1),
            jsonb_build_array(v_win_row, 2),
            jsonb_build_array(v_win_row, 3)
          )
        )
      );
    ELSE
      -- Fallback when no active slot gift is configured
      v_result_type := 'big_win';
      v_coins_won := p_bet_amount * 5;
      v_cells[v_win_row_1b][1] := 'bell';
      v_cells[v_win_row_1b][2] := 'bell';
      v_cells[v_win_row_1b][3] := 'bell';
      v_cells[v_win_row_1b][4] := 'bell';
      v_reel1 := '🔔';
      v_reel2 := '🔔';
      v_reel3 := '🔔';
      v_winning_lines := jsonb_build_array(
        jsonb_build_object(
          'line_index', v_win_row,
          'symbol', 'bell',
          'match_count', 4,
          'multiplier', 5,
          'cells', jsonb_build_array(
            jsonb_build_array(v_win_row, 0),
            jsonb_build_array(v_win_row, 1),
            jsonb_build_array(v_win_row, 2),
            jsonb_build_array(v_win_row, 3)
          )
        )
      );
    END IF;

  ELSIF v_rand < v_jackpot_prob + v_gift_prob + 0.08 THEN
    v_result_type := 'big_win';
    v_idx := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    v_win_sym := v_regular_syms[v_idx];
    v_win_emoji := v_regular_emojis[v_idx];
    v_win_row := LEAST(3, GREATEST(0, floor(random() * 4)::integer));
    v_win_row_1b := v_win_row + 1;

    v_cells[v_win_row_1b][1] := v_win_sym;
    v_cells[v_win_row_1b][2] := v_win_sym;
    v_cells[v_win_row_1b][3] := v_win_sym;
    v_cells[v_win_row_1b][4] := v_win_sym;
    v_reel1 := v_win_emoji;
    v_reel2 := v_win_emoji;
    v_reel3 := v_win_emoji;
    v_coins_won := p_bet_amount * 5;
    v_winning_lines := jsonb_build_array(
      jsonb_build_object(
        'line_index', v_win_row,
        'symbol', v_win_sym,
        'match_count', 4,
        'multiplier', 5,
        'cells', jsonb_build_array(
          jsonb_build_array(v_win_row, 0),
          jsonb_build_array(v_win_row, 1),
          jsonb_build_array(v_win_row, 2),
          jsonb_build_array(v_win_row, 3)
        )
      )
    );

  ELSIF v_rand < v_jackpot_prob + v_gift_prob + 0.08 + 0.25 THEN
    v_result_type := 'small_win';
    v_idx := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    v_idx2 := v_idx;
    WHILE v_idx2 = v_idx LOOP
      v_idx2 := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    END LOOP;

    v_win_sym := v_regular_syms[v_idx];
    v_other_sym := v_regular_syms[v_idx2];
    v_win_emoji := v_regular_emojis[v_idx];
    v_other_emoji := v_regular_emojis[v_idx2];
    v_win_row := LEAST(3, GREATEST(0, floor(random() * 4)::integer));
    v_win_row_1b := v_win_row + 1;

    IF random() < 0.70 THEN
      v_cells[v_win_row_1b][1] := v_win_sym;
      v_cells[v_win_row_1b][2] := v_win_sym;
      v_cells[v_win_row_1b][3] := v_win_sym;
      v_cells[v_win_row_1b][4] := v_other_sym;
      v_win_cells := jsonb_build_array(
        jsonb_build_array(v_win_row, 0),
        jsonb_build_array(v_win_row, 1),
        jsonb_build_array(v_win_row, 2)
      );
    ELSE
      v_cells[v_win_row_1b][1] := v_other_sym;
      v_cells[v_win_row_1b][2] := v_win_sym;
      v_cells[v_win_row_1b][3] := v_win_sym;
      v_cells[v_win_row_1b][4] := v_win_sym;
      v_win_cells := jsonb_build_array(
        jsonb_build_array(v_win_row, 1),
        jsonb_build_array(v_win_row, 2),
        jsonb_build_array(v_win_row, 3)
      );
    END IF;

    v_reel1 := v_win_emoji;
    v_reel2 := v_win_emoji;
    v_reel3 := v_other_emoji;
    v_coins_won := p_bet_amount * 2;
    v_winning_lines := jsonb_build_array(
      jsonb_build_object(
        'line_index', v_win_row,
        'symbol', v_win_sym,
        'match_count', 3,
        'multiplier', 2,
        'cells', v_win_cells
      )
    );

  ELSE
    v_result_type := 'no_win';
    v_win_row_1b := 0;
    v_coins_won := 0;
    v_winning_lines := '[]'::jsonb;

    v_idx := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    v_idx2 := v_idx;
    WHILE v_idx2 = v_idx LOOP
      v_idx2 := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    END LOOP;
    v_idx3 := v_idx;
    WHILE v_idx3 = v_idx OR v_idx3 = v_idx2 LOOP
      v_idx3 := LEAST(5, GREATEST(1, 1 + floor(random() * 5)::integer));
    END LOOP;

    v_reel1 := v_regular_emojis[v_idx];
    v_reel2 := v_regular_emojis[v_idx2];
    v_reel3 := v_regular_emojis[v_idx3];
  END IF;

  -- Fill all non-winning rows so every non-winning row has:
  --   * at most 2 of any symbol (zero 3-in-a-row or 4-of-a-kind horizontally)
  --   * at most 1 'diamond' or 'trophy' per non-winning row
  --   * no accidental 3+ of any symbol vertically or on either main diagonal
  FOR v_r IN 1..4 LOOP
    IF v_r = v_win_row_1b THEN
      CONTINUE;
    END IF;

    v_row_special_cnt := 0;

    FOR v_c IN 1..4 LOOP
      v_reg_candidates := ARRAY[]::text[];
      v_spec_candidates := ARRAY[]::text[];

      FOR v_k IN 1..5 LOOP
        v_cand := v_regular_syms[v_k];
        v_row_cnt := 0;
        v_col_cnt := 0;
        v_diag1_cnt := 0;
        v_diag2_cnt := 0;

        FOR v_i IN 1..4 LOOP
          IF v_cells[v_r][v_i] = v_cand THEN v_row_cnt := v_row_cnt + 1; END IF;
          IF v_cells[v_i][v_c] = v_cand THEN v_col_cnt := v_col_cnt + 1; END IF;
          IF v_r = v_c AND v_cells[v_i][v_i] = v_cand THEN v_diag1_cnt := v_diag1_cnt + 1; END IF;
          IF (v_r + v_c) = 5 AND v_cells[v_i][5 - v_i] = v_cand THEN v_diag2_cnt := v_diag2_cnt + 1; END IF;
        END LOOP;

        IF v_row_cnt < 2 AND v_col_cnt < 2 AND v_diag1_cnt < 2 AND v_diag2_cnt < 2 THEN
          v_reg_candidates := array_append(v_reg_candidates, v_cand);
        END IF;
      END LOOP;

      IF v_row_special_cnt = 0 AND random() < 0.14 THEN
        FOREACH v_cand IN ARRAY ARRAY['diamond', 'trophy'] LOOP
          v_col_cnt := 0;
          v_diag1_cnt := 0;
          v_diag2_cnt := 0;

          FOR v_i IN 1..4 LOOP
            IF v_cells[v_i][v_c] = v_cand THEN v_col_cnt := v_col_cnt + 1; END IF;
            IF v_r = v_c AND v_cells[v_i][v_i] = v_cand THEN v_diag1_cnt := v_diag1_cnt + 1; END IF;
            IF (v_r + v_c) = 5 AND v_cells[v_i][5 - v_i] = v_cand THEN v_diag2_cnt := v_diag2_cnt + 1; END IF;
          END LOOP;

          IF v_col_cnt < 2 AND v_diag1_cnt < 2 AND v_diag2_cnt < 2 THEN
            v_spec_candidates := array_append(v_spec_candidates, v_cand);
          END IF;
        END LOOP;
      END IF;

      IF coalesce(array_length(v_spec_candidates, 1), 0) > 0 THEN
        v_pick_idx := LEAST(
          array_length(v_spec_candidates, 1),
          1 + floor(random() * array_length(v_spec_candidates, 1))::integer
        );
        v_chosen := v_spec_candidates[v_pick_idx];
        v_row_special_cnt := v_row_special_cnt + 1;
      ELSE
        v_pick_idx := LEAST(
          array_length(v_reg_candidates, 1),
          1 + floor(random() * array_length(v_reg_candidates, 1))::integer
        );
        v_chosen := v_reg_candidates[v_pick_idx];
      END IF;

      v_cells[v_r][v_c] := v_chosen;
    END LOOP;
  END LOOP;

  v_grid_json := jsonb_build_array(
    jsonb_build_array(v_cells[1][1], v_cells[1][2], v_cells[1][3], v_cells[1][4]),
    jsonb_build_array(v_cells[2][1], v_cells[2][2], v_cells[2][3], v_cells[2][4]),
    jsonb_build_array(v_cells[3][1], v_cells[3][2], v_cells[3][3], v_cells[3][4]),
    jsonb_build_array(v_cells[4][1], v_cells[4][2], v_cells[4][3], v_cells[4][4])
  );

  IF v_coins_won > 0 THEN
    UPDATE public.wallets
    SET coins = coins + v_coins_won
    WHERE user_id = p_user_id;
  END IF;

  v_wallet_after := v_wallet_coins - p_bet_amount + v_coins_won;

  IF v_gift_id IS NOT NULL THEN
    INSERT INTO public.user_bag_items (user_id, gift_id, quantity, acquired_from)
    VALUES (p_user_id, v_gift_id, 1, 'slot')
    ON CONFLICT (user_id, gift_id)
    DO UPDATE SET quantity = public.user_bag_items.quantity + 1;

    SELECT code, name_en, name_ar, icon_url, gems_awarded
    INTO v_gift_code, v_gift_name, v_gift_name_ar, v_gift_icon, v_gift_gems
    FROM public.gift_catalog
    WHERE id = v_gift_id;
  END IF;

  INSERT INTO public.slot_spins (
    user_id, room_id, bet_amount,
    reel1, reel2, reel3,
    result_type, coins_won, gift_id,
    grid, winning_lines
  ) VALUES (
    p_user_id, p_room_id, p_bet_amount,
    v_reel1, v_reel2, v_reel3,
    v_result_type, v_coins_won, v_gift_id,
    v_grid_json, v_winning_lines
  ) RETURNING id INTO v_spin_id;

  RETURN jsonb_build_object(
    'success', true,
    'spin_id', v_spin_id,
    'grid', v_grid_json,
    'winning_lines', v_winning_lines,
    'reel1', v_reel1,
    'reel2', v_reel2,
    'reel3', v_reel3,
    'result_type', v_result_type,
    'coins_won', v_coins_won,
    'bet_amount', p_bet_amount,
    'wallet_coins', v_wallet_after,
    'gift_id', v_gift_id,
    'gift_code', v_gift_code,
    'gift_name', v_gift_name,
    'gift_name_ar', v_gift_name_ar,
    'gift_icon', v_gift_icon,
    'gift_gems', v_gift_gems,
    'effective_win_value', v_coins_won + coalesce(v_gift_gems, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.play_slot_spin(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.play_slot_spin(uuid, uuid, integer) TO authenticated;

DO $policy$
BEGIN
  IF to_regprocedure('famo_competitions.require_staff_policy()') IS NOT NULL THEN
    PERFORM famo_competitions.require_staff_policy();
  END IF;
END $policy$;

NOTIFY pgrst, 'reload schema';

COMMIT;

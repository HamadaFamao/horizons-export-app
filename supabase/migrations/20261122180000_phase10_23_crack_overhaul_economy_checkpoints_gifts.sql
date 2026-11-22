-- Phase 10.23: Crack! (Egg & Hammer) Complete Economy, Checkpoints, Bag Gifts & Dual-Surface Authority
-- 1. Rebalance public.crack_eggs (egg_order 1..12) to ~84% RTP with escalating max_attempts (1..5)
-- 2. Upgrade public.crack_sessions (status check with 'reset', room_id, normalize active attempts_left) & public.crack_attempts (room_id, gift_id)
-- 3. Preserve/enforce table & column-level write REVOKEs on crack_sessions, crack_attempts, crack_eggs (keep SELECT intact)
-- 4. Seed/upsert 3 exclusive Egg #12 Crack! Bag Gifts into public.gift_catalog
-- 5. Drop old crack RPC overloads and deploy get_crack_catalog(), reset_crack_session(uuid), start_crack_session(uuid, integer, uuid), crack_egg(uuid, uuid, uuid)

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ============================================================================
-- 1. UPDATE CRACK EGGS ECONOMY TABLE (~84% RTP + ESCALATING MAX ATTEMPTS)
-- ============================================================================
WITH target_eggs(egg_order, group_name, emoji, base_cost, base_win, max_attempts, color) AS (
  VALUES
    (1,  'normal', '🥚', 100,  150,   1, '#f8fafc'),
    (2,  'normal', '🍳', 150,  250,   2, '#fef3c7'),
    (3,  'normal', '🟡', 200,  360,   2, '#fde68a'),
    (4,  'normal', '🟠', 300,  600,   2, '#fed7aa'),
    (5,  'normal', '🔴', 500,  1100,  2, '#fecaca'),
    (6,  'bronze', '🟫', 800,  1920,  3, '#d97706'),
    (7,  'bronze', '🤎', 1000, 2600,  3, '#b45309'),
    (8,  'bronze', '🎯', 1500, 4200,  3, '#92400e'),
    (9,  'silver', '⚪', 2000, 6000,  4, '#cbd5e1'),
    (10, 'silver', '💠', 3000, 9600,  4, '#94a3b8'),
    (11, 'silver', '🔷', 5000, 17000, 4, '#64748b'),
    (12, 'gold',   '🥇', 8000, 28800, 5, '#f59e0b')
)
UPDATE public.crack_eggs e
SET group_name   = t.group_name,
    base_cost    = t.base_cost,
    base_win     = t.base_win,
    max_attempts = t.max_attempts,
    color        = t.color
FROM target_eggs t
WHERE e.egg_order = t.egg_order;

WITH target_eggs(egg_order, group_name, emoji, base_cost, base_win, max_attempts, color) AS (
  VALUES
    (1,  'normal', '🥚', 100,  150,   1, '#f8fafc'),
    (2,  'normal', '🍳', 150,  250,   2, '#fef3c7'),
    (3,  'normal', '🟡', 200,  360,   2, '#fde68a'),
    (4,  'normal', '🟠', 300,  600,   2, '#fed7aa'),
    (5,  'normal', '🔴', 500,  1100,  2, '#fecaca'),
    (6,  'bronze', '🟫', 800,  1920,  3, '#d97706'),
    (7,  'bronze', '🤎', 1000, 2600,  3, '#b45309'),
    (8,  'bronze', '🎯', 1500, 4200,  3, '#92400e'),
    (9,  'silver', '⚪', 2000, 6000,  4, '#cbd5e1'),
    (10, 'silver', '💠', 3000, 9600,  4, '#94a3b8'),
    (11, 'silver', '🔷', 5000, 17000, 4, '#64748b'),
    (12, 'gold',   '🥇', 8000, 28800, 5, '#f59e0b')
)
INSERT INTO public.crack_eggs (id, egg_order, group_name, emoji, color, base_cost, base_win, max_attempts)
SELECT t.egg_order, t.egg_order, t.group_name, t.emoji, t.color, t.base_cost, t.base_win, t.max_attempts
FROM target_eggs t
WHERE NOT EXISTS (
  SELECT 1 FROM public.crack_eggs e WHERE e.egg_order = t.egg_order
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. ALTER CRACK_SESSIONS & CRACK_ATTEMPTS
-- ============================================================================
ALTER TABLE public.crack_sessions
  DROP CONSTRAINT IF EXISTS crack_sessions_status_check;

ALTER TABLE public.crack_sessions
  ADD CONSTRAINT crack_sessions_status_check
  CHECK (status = ANY (ARRAY['active'::text, 'finished'::text, 'reset'::text]));

ALTER TABLE public.crack_sessions
  ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.live_rooms(id) ON DELETE SET NULL;

UPDATE public.crack_sessions s
SET attempts_left = LEAST(GREATEST(coalesce(s.attempts_left, 1), 1), e.max_attempts)
FROM public.crack_eggs e
WHERE e.id = s.current_egg_id
  AND s.status = 'active';

ALTER TABLE public.crack_attempts
  ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.live_rooms(id) ON DELETE SET NULL;

ALTER TABLE public.crack_attempts
  ADD COLUMN IF NOT EXISTS gift_id bigint REFERENCES public.gift_catalog(id) ON DELETE SET NULL;

-- ============================================================================
-- 3. PRESERVE / ENFORCE TABLE & COLUMN-LEVEL WRITE REVOKES
-- ============================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.crack_sessions, public.crack_attempts, public.crack_eggs
  FROM PUBLIC, anon, authenticated;

DO $block$
DECLARE
  t text;
  c record;
BEGIN
  FOREACH t IN ARRAY ARRAY['crack_sessions', 'crack_attempts', 'crack_eggs'] LOOP
    FOR c IN
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = t
    LOOP
      EXECUTE format(
        'REVOKE INSERT(%I), UPDATE(%I), REFERENCES(%I) ON public.%I FROM PUBLIC, anon, authenticated',
        c.column_name, c.column_name, c.column_name, t
      );
    END LOOP;
  END LOOP;
END $block$;

-- ============================================================================
-- 4. SEED / UPSERT 3 EXCLUSIVE CRACK! BAG GIFTS IN GIFT_CATALOG
-- ============================================================================
INSERT INTO public.gift_catalog (
  code,
  name_en,
  name_ar,
  cost,
  gems_awarded,
  reward_level,
  bag_only,
  category,
  effect_level,
  icon_url,
  animation_asset_url,
  animation_asset_type,
  animation_type,
  animation_duration_ms,
  display_size,
  show_in_room_chat,
  show_in_room_overlay,
  show_in_global_ticker,
  is_active,
  is_room_gift_enabled,
  is_profile_gift_enabled,
  sort_order,
  metadata
)
VALUES
  (
    'crack_golden_egg',
    'Golden Egg Relic',
    'البيضة الذهبية الملكية',
    0,
    5000,
    0,
    true,
    'crack',
    'medium',
    '/games/crack/golden-egg-relic.svg',
    '/games/crack/golden-egg-relic.svg',
    'image/svg+xml',
    'sparkle',
    3400,
    'medium',
    true,
    true,
    false,
    true,
    true,
    true,
    91,
    '{"game":"crack","tier_multiplier":1,"egg_order":12}'::jsonb
  ),
  (
    'crack_royal_hammer',
    'Royal Hammer',
    'المطرقة الملكية',
    0,
    15000,
    0,
    true,
    'crack',
    'large',
    '/games/crack/royal-hammer.svg',
    '/games/crack/royal-hammer.svg',
    'image/svg+xml',
    'burst',
    4000,
    'large',
    true,
    true,
    false,
    true,
    true,
    true,
    92,
    '{"game":"crack","tier_multiplier":3,"egg_order":12}'::jsonb
  ),
  (
    'crack_imperial_phoenix',
    'Imperial Phoenix Egg',
    'بيضة العنقاء الإمبراطورية',
    0,
    50000,
    0,
    true,
    'crack',
    'global',
    '/games/crack/imperial-phoenix-egg.svg',
    '/games/crack/imperial-phoenix-egg.svg',
    'image/svg+xml',
    'fullscreen',
    5200,
    'fullscreen',
    true,
    true,
    true,
    true,
    true,
    true,
    93,
    '{"game":"crack","tier_multiplier":10,"egg_order":12}'::jsonb
  )
ON CONFLICT (code) DO UPDATE SET
  name_en                 = EXCLUDED.name_en,
  name_ar                 = EXCLUDED.name_ar,
  cost                    = EXCLUDED.cost,
  gems_awarded            = EXCLUDED.gems_awarded,
  reward_level            = EXCLUDED.reward_level,
  bag_only                = EXCLUDED.bag_only,
  category                = EXCLUDED.category,
  effect_level            = EXCLUDED.effect_level,
  icon_url                = EXCLUDED.icon_url,
  animation_asset_url     = EXCLUDED.animation_asset_url,
  animation_asset_type    = EXCLUDED.animation_asset_type,
  animation_type          = EXCLUDED.animation_type,
  animation_duration_ms   = EXCLUDED.animation_duration_ms,
  display_size            = EXCLUDED.display_size,
  show_in_room_chat       = EXCLUDED.show_in_room_chat,
  show_in_room_overlay    = EXCLUDED.show_in_room_overlay,
  show_in_global_ticker   = EXCLUDED.show_in_global_ticker,
  is_active               = EXCLUDED.is_active,
  is_room_gift_enabled    = EXCLUDED.is_room_gift_enabled,
  is_profile_gift_enabled = EXCLUDED.is_profile_gift_enabled,
  sort_order              = EXCLUDED.sort_order,
  metadata                = EXCLUDED.metadata;

-- ============================================================================
-- 5. DROP OLD OVERLOADS BEFORE CREATING NEW FUNCTIONS (POSTGREST SAFETY)
-- ============================================================================
DROP FUNCTION IF EXISTS public.start_crack_session(uuid, integer);
DROP FUNCTION IF EXISTS public.crack_egg(uuid, uuid);
DROP FUNCTION IF EXISTS public.start_crack_session(uuid, integer, uuid);
DROP FUNCTION IF EXISTS public.crack_egg(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.reset_crack_session(uuid);
DROP FUNCTION IF EXISTS public.get_crack_catalog();

-- ============================================================================
-- 6. RPC: get_crack_catalog()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_crack_catalog()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_eggs jsonb;
  v_gifts jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'egg_order', e.egg_order,
      'group_name', e.group_name,
      'color', e.color,
      'base_cost', e.base_cost,
      'base_win', e.base_win,
      'max_attempts', e.max_attempts,
      'win_prob', CASE e.egg_order
        WHEN 1  THEN 0.56
        WHEN 2  THEN 0.50
        WHEN 3  THEN 0.47
        WHEN 4  THEN 0.42
        WHEN 5  THEN 0.38
        WHEN 6  THEN 0.35
        WHEN 7  THEN 0.32
        WHEN 8  THEN 0.30
        WHEN 9  THEN 0.28
        WHEN 10 THEN 0.26
        WHEN 11 THEN 0.25
        WHEN 12 THEN 0.22
        ELSE 0.50
      END,
      'is_checkpoint', (e.egg_order IN (6, 9))
    )
    ORDER BY e.egg_order ASC
  )
  INTO v_eggs
  FROM public.crack_eggs e;

  SELECT jsonb_agg(
    jsonb_build_object(
      'multiplier', CASE g.gems_awarded
        WHEN 5000  THEN 1
        WHEN 15000 THEN 3
        WHEN 50000 THEN 10
        ELSE CASE g.code
          WHEN 'crack_golden_egg'       THEN 1
          WHEN 'crack_royal_hammer'     THEN 3
          WHEN 'crack_imperial_phoenix' THEN 10
          ELSE 1
        END
      END,
      'id', g.id,
      'code', g.code,
      'name_en', g.name_en,
      'name_ar', g.name_ar,
      'icon_url', g.icon_url,
      'gems_awarded', g.gems_awarded,
      'effect_level', g.effect_level
    )
    ORDER BY g.gems_awarded ASC, g.id ASC
  )
  INTO v_gifts
  FROM public.gift_catalog g
  WHERE g.code IN (
    'crack_golden_egg',
    'crack_royal_hammer',
    'crack_imperial_phoenix'
  )
    AND g.is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'multipliers', jsonb_build_array(1, 3, 10),
    'checkpoints', jsonb_build_array(6, 9),
    'gift_drop_chance_egg12', 0.35,
    'eggs', coalesce(v_eggs, '[]'::jsonb),
    'gifts', coalesce(v_gifts, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_crack_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_crack_catalog() TO authenticated;

-- ============================================================================
-- 7. RPC: reset_crack_session(p_user_id uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_crack_session(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_reset_count integer := 0;
  v_prev_session_id uuid := NULL;
  v_prev_multiplier integer := NULL;
  v_prev_egg_id integer := NULL;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  WITH updated AS (
    UPDATE public.crack_sessions
    SET status     = 'reset',
        updated_at = now()
    WHERE user_id = p_user_id
      AND status = 'active'
    RETURNING id, multiplier, current_egg_id, created_at
  )
  SELECT
    count(*)::integer,
    (SELECT u.id FROM updated u ORDER BY u.created_at DESC LIMIT 1),
    (SELECT u.multiplier FROM updated u ORDER BY u.created_at DESC LIMIT 1),
    (SELECT u.current_egg_id FROM updated u ORDER BY u.created_at DESC LIMIT 1)
  INTO v_reset_count, v_prev_session_id, v_prev_multiplier, v_prev_egg_id
  FROM updated;

  RETURN jsonb_build_object(
    'success', true,
    'reset_count', coalesce(v_reset_count, 0),
    'previous_session_id', v_prev_session_id,
    'previous_multiplier', v_prev_multiplier,
    'previous_egg_id', v_prev_egg_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_crack_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_crack_session(uuid) TO authenticated;

-- ============================================================================
-- 8. RPC: start_crack_session(p_user_id uuid, p_multiplier integer, p_room_id uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.start_crack_session(
  p_user_id uuid,
  p_multiplier integer DEFAULT 1,
  p_room_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session public.crack_sessions;
  v_egg public.crack_eggs;
  v_egg_json jsonb;
  v_wallet_coins integer := 0;
  v_tier_gift jsonb := NULL;
  v_effective_multiplier integer;
  v_gift_code text;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NOT NULL AND NOT coalesce(public.room_voice_access(p_room_id), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  SELECT coalesce(coins, 0) INTO v_wallet_coins
  FROM public.wallets
  WHERE user_id = p_user_id;
  v_wallet_coins := coalesce(v_wallet_coins, 0);

  -- Check existing active session
  SELECT * INTO v_session
  FROM public.crack_sessions
  WHERE user_id = p_user_id
    AND status = 'active'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    SELECT * INTO v_egg
    FROM public.crack_eggs
    WHERE id = v_session.current_egg_id;

    IF NOT FOUND THEN
      SELECT * INTO v_egg
      FROM public.crack_eggs
      ORDER BY egg_order ASC
      LIMIT 1;
    END IF;

    v_effective_multiplier := CASE
      WHEN v_session.multiplier IN (1, 3, 10) THEN v_session.multiplier
      ELSE 1
    END;

    IF v_session.attempts_left IS NULL OR v_session.attempts_left < 1 OR v_session.attempts_left > v_egg.max_attempts THEN
      UPDATE public.crack_sessions
      SET attempts_left = LEAST(GREATEST(coalesce(v_session.attempts_left, v_egg.max_attempts), 1), v_egg.max_attempts),
          updated_at    = now()
      WHERE id = v_session.id
      RETURNING * INTO v_session;
    END IF;

    v_egg_json := jsonb_build_object(
      'id', v_egg.id,
      'egg_order', v_egg.egg_order,
      'group_name', v_egg.group_name,
      'color', v_egg.color,
      'base_cost', v_egg.base_cost,
      'base_win', v_egg.base_win,
      'max_attempts', v_egg.max_attempts,
      'win_prob', CASE v_egg.egg_order
        WHEN 1  THEN 0.56
        WHEN 2  THEN 0.50
        WHEN 3  THEN 0.47
        WHEN 4  THEN 0.42
        WHEN 5  THEN 0.38
        WHEN 6  THEN 0.35
        WHEN 7  THEN 0.32
        WHEN 8  THEN 0.30
        WHEN 9  THEN 0.28
        WHEN 10 THEN 0.26
        WHEN 11 THEN 0.25
        WHEN 12 THEN 0.22
        ELSE 0.50
      END,
      'is_checkpoint', (v_egg.egg_order IN (6, 9))
    );

    v_gift_code := CASE v_effective_multiplier
      WHEN 1  THEN 'crack_golden_egg'
      WHEN 3  THEN 'crack_royal_hammer'
      WHEN 10 THEN 'crack_imperial_phoenix'
      ELSE 'crack_golden_egg'
    END;

    SELECT jsonb_build_object(
      'multiplier', v_effective_multiplier,
      'id', g.id,
      'code', g.code,
      'name_en', g.name_en,
      'name_ar', g.name_ar,
      'icon_url', g.icon_url,
      'gems_awarded', g.gems_awarded,
      'effect_level', g.effect_level
    )
    INTO v_tier_gift
    FROM public.gift_catalog g
    WHERE g.code = v_gift_code
      AND g.is_active = true
    LIMIT 1;

    RETURN jsonb_build_object(
      'success', true,
      'session', row_to_json(v_session),
      'egg', v_egg_json,
      'existing', true,
      'wallet_coins', v_wallet_coins,
      'tier_gift', v_tier_gift
    );
  END IF;

  -- Validate multiplier
  IF p_multiplier IS NULL OR p_multiplier NOT IN (1, 3, 10) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid multiplier');
  END IF;

  -- Fetch Egg #1
  SELECT * INTO v_egg
  FROM public.crack_eggs
  ORDER BY egg_order ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid_game_configuration';
  END IF;

  -- Create new active session at Egg #1
  INSERT INTO public.crack_sessions (
    user_id,
    multiplier,
    current_egg_id,
    attempts_left,
    total_won,
    total_spent,
    room_id
  )
  VALUES (
    p_user_id,
    p_multiplier,
    v_egg.id,
    v_egg.max_attempts,
    0,
    0,
    p_room_id
  )
  RETURNING * INTO v_session;

  v_egg_json := jsonb_build_object(
    'id', v_egg.id,
    'egg_order', v_egg.egg_order,
    'group_name', v_egg.group_name,
    'color', v_egg.color,
    'base_cost', v_egg.base_cost,
    'base_win', v_egg.base_win,
    'max_attempts', v_egg.max_attempts,
    'win_prob', CASE v_egg.egg_order
      WHEN 1  THEN 0.56
      WHEN 2  THEN 0.50
      WHEN 3  THEN 0.47
      WHEN 4  THEN 0.42
      WHEN 5  THEN 0.38
      WHEN 6  THEN 0.35
      WHEN 7  THEN 0.32
      WHEN 8  THEN 0.30
      WHEN 9  THEN 0.28
      WHEN 10 THEN 0.26
      WHEN 11 THEN 0.25
      WHEN 12 THEN 0.22
      ELSE 0.50
    END,
    'is_checkpoint', (v_egg.egg_order IN (6, 9))
  );

  v_gift_code := CASE p_multiplier
    WHEN 1  THEN 'crack_golden_egg'
    WHEN 3  THEN 'crack_royal_hammer'
    WHEN 10 THEN 'crack_imperial_phoenix'
    ELSE 'crack_golden_egg'
  END;

  SELECT jsonb_build_object(
    'multiplier', p_multiplier,
    'id', g.id,
    'code', g.code,
    'name_en', g.name_en,
    'name_ar', g.name_ar,
    'icon_url', g.icon_url,
    'gems_awarded', g.gems_awarded,
    'effect_level', g.effect_level
  )
  INTO v_tier_gift
  FROM public.gift_catalog g
  WHERE g.code = v_gift_code
    AND g.is_active = true
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'session', row_to_json(v_session),
    'egg', v_egg_json,
    'existing', false,
    'wallet_coins', v_wallet_coins,
    'tier_gift', v_tier_gift
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.start_crack_session(uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_crack_session(uuid, integer, uuid) TO authenticated;

-- ============================================================================
-- 9. RPC: crack_egg(p_user_id uuid, p_session_id uuid, p_room_id uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.crack_egg(
  p_user_id uuid,
  p_session_id uuid,
  p_room_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session public.crack_sessions;
  v_egg public.crack_eggs;
  v_next_egg public.crack_eggs;
  v_wallet_coins integer;
  v_wallet_after integer;
  v_actual_cost integer;
  v_actual_win integer;
  v_win_amount integer := 0;
  v_success boolean;
  v_win_chance float;

  v_attempt_id uuid;
  v_completed_all boolean := false;
  v_attempts_left integer;
  v_total_won integer;
  v_total_spent integer;

  v_floor_order integer := 1;
  v_target_order integer := 1;
  v_checkpoint_saved boolean := false;
  v_stepped_back boolean := false;

  v_next_egg_id integer := NULL;
  v_next_egg_order integer := NULL;
  v_next_egg_group text := NULL;
  v_next_egg_cost integer := NULL;
  v_next_egg_win integer := NULL;
  v_next_max_attempts integer := NULL;
  v_next_is_checkpoint boolean := false;

  v_gift_code_target text := NULL;
  v_gift_id bigint := NULL;
  v_gift_code text := NULL;
  v_gift_name text := NULL;
  v_gift_name_ar text := NULL;
  v_gift_icon text := NULL;
  v_gift_gems integer := NULL;
  v_effective_win_value integer := 0;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_room_id IS NOT NULL AND NOT coalesce(public.room_voice_access(p_room_id), false) THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_session
  FROM public.crack_sessions
  WHERE id = p_session_id
    AND user_id = p_user_id
    AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No active session');
  END IF;

  SELECT * INTO v_egg
  FROM public.crack_eggs
  WHERE id = v_session.current_egg_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Egg not found');
  END IF;

  IF v_egg.base_cost IS NULL OR v_egg.base_cost <= 0
     OR v_egg.base_win IS NULL OR v_egg.base_win < 0
     OR v_session.multiplier IS NULL OR v_session.multiplier NOT IN (1, 3, 10) THEN
    RAISE EXCEPTION 'invalid_game_configuration';
  END IF;

  v_actual_cost := v_egg.base_cost * v_session.multiplier;
  v_actual_win  := v_egg.base_win  * v_session.multiplier;

  SELECT coins INTO v_wallet_coins
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < v_actual_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_actual_cost
  WHERE user_id = p_user_id;

  v_wallet_after := v_wallet_coins - v_actual_cost;

  v_win_chance := CASE v_egg.egg_order
    WHEN 1  THEN 0.56
    WHEN 2  THEN 0.50
    WHEN 3  THEN 0.47
    WHEN 4  THEN 0.42
    WHEN 5  THEN 0.38
    WHEN 6  THEN 0.35
    WHEN 7  THEN 0.32
    WHEN 8  THEN 0.30
    WHEN 9  THEN 0.28
    WHEN 10 THEN 0.26
    WHEN 11 THEN 0.25
    WHEN 12 THEN 0.22
    ELSE 0.50
  END;

  v_success := random() < v_win_chance;
  v_total_spent := coalesce(v_session.total_spent, 0) + v_actual_cost;
  v_floor_order := CASE
    WHEN v_egg.egg_order >= 9 THEN 9
    WHEN v_egg.egg_order >= 6 THEN 6
    ELSE 1
  END;

  IF v_success THEN
    v_win_amount := v_actual_win;
    v_total_won  := coalesce(v_session.total_won, 0) + v_actual_win;

    UPDATE public.wallets
    SET coins = coins + v_actual_win
    WHERE user_id = p_user_id;

    v_wallet_after := v_wallet_after + v_actual_win;

    IF v_egg.egg_order = 12 THEN
      v_completed_all := true;
      v_attempts_left := 0;

      IF random() < 0.35 THEN
        v_gift_code_target := CASE v_session.multiplier
          WHEN 1  THEN 'crack_golden_egg'
          WHEN 3  THEN 'crack_royal_hammer'
          WHEN 10 THEN 'crack_imperial_phoenix'
          ELSE NULL
        END;

        IF v_gift_code_target IS NOT NULL THEN
          SELECT id, code, name_en, name_ar, icon_url, gems_awarded
          INTO v_gift_id, v_gift_code, v_gift_name, v_gift_name_ar, v_gift_icon, v_gift_gems
          FROM public.gift_catalog
          WHERE code = v_gift_code_target
            AND is_active = true
          LIMIT 1;

          IF v_gift_id IS NOT NULL THEN
            INSERT INTO public.user_bag_items (user_id, gift_id, quantity, acquired_from)
            VALUES (p_user_id, v_gift_id, 1, 'crack')
            ON CONFLICT (user_id, gift_id)
            DO UPDATE SET quantity = public.user_bag_items.quantity + 1;
          END IF;
        END IF;
      END IF;

      UPDATE public.crack_sessions
      SET attempts_left = 0,
          total_won     = v_total_won,
          total_spent   = v_total_spent,
          status        = 'finished',
          updated_at    = now()
      WHERE id = p_session_id;
    ELSE
      SELECT * INTO v_next_egg
      FROM public.crack_eggs
      WHERE egg_order = v_egg.egg_order + 1
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_game_configuration';
      END IF;

      v_attempts_left      := v_next_egg.max_attempts;
      v_next_egg_id        := v_next_egg.id;
      v_next_egg_order     := v_next_egg.egg_order;
      v_next_egg_group     := v_next_egg.group_name;
      v_next_egg_cost      := v_next_egg.base_cost * v_session.multiplier;
      v_next_egg_win       := v_next_egg.base_win * v_session.multiplier;
      v_next_max_attempts  := v_next_egg.max_attempts;
      v_next_is_checkpoint := (v_next_egg.egg_order IN (6, 9));

      UPDATE public.crack_sessions
      SET current_egg_id = v_next_egg.id,
          attempts_left  = v_next_egg.max_attempts,
          total_won      = v_total_won,
          total_spent    = v_total_spent,
          updated_at     = now()
      WHERE id = p_session_id;
    END IF;
  ELSE
    v_win_amount    := 0;
    v_total_won     := coalesce(v_session.total_won, 0);
    v_attempts_left := coalesce(v_session.attempts_left, 1) - 1;

    IF v_attempts_left > 0 THEN
      v_next_egg_id        := v_egg.id;
      v_next_egg_order     := v_egg.egg_order;
      v_next_egg_group     := v_egg.group_name;
      v_next_egg_cost      := v_actual_cost;
      v_next_egg_win       := v_actual_win;
      v_next_max_attempts  := v_egg.max_attempts;
      v_next_is_checkpoint := (v_egg.egg_order IN (6, 9));

      UPDATE public.crack_sessions
      SET attempts_left = v_attempts_left,
          total_spent   = v_total_spent,
          updated_at    = now()
      WHERE id = p_session_id;
    ELSE
      v_target_order     := GREATEST(v_floor_order, v_egg.egg_order - 1);
      v_checkpoint_saved := (v_egg.egg_order IN (6, 9));
      v_stepped_back     := (v_target_order < v_egg.egg_order);

      SELECT * INTO v_next_egg
      FROM public.crack_eggs
      WHERE egg_order = v_target_order
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_game_configuration';
      END IF;

      v_attempts_left      := v_next_egg.max_attempts;
      v_next_egg_id        := v_next_egg.id;
      v_next_egg_order     := v_next_egg.egg_order;
      v_next_egg_group     := v_next_egg.group_name;
      v_next_egg_cost      := v_next_egg.base_cost * v_session.multiplier;
      v_next_egg_win       := v_next_egg.base_win * v_session.multiplier;
      v_next_max_attempts  := v_next_egg.max_attempts;
      v_next_is_checkpoint := (v_next_egg.egg_order IN (6, 9));

      UPDATE public.crack_sessions
      SET current_egg_id = v_next_egg.id,
          attempts_left  = v_next_egg.max_attempts,
          total_spent    = v_total_spent,
          updated_at     = now()
      WHERE id = p_session_id;
    END IF;
  END IF;

  INSERT INTO public.crack_attempts (
    session_id,
    user_id,
    egg_id,
    multiplier,
    cost_paid,
    win_amount,
    success,
    room_id,
    gift_id
  )
  VALUES (
    p_session_id,
    p_user_id,
    v_egg.id,
    v_session.multiplier,
    v_actual_cost,
    v_win_amount,
    v_success,
    p_room_id,
    v_gift_id
  )
  RETURNING id INTO v_attempt_id;

  v_effective_win_value := v_win_amount + coalesce(v_gift_gems, 0);

  RETURN jsonb_build_object(
    'success', true,
    'attempt_id', v_attempt_id,
    'cracked', v_success,
    'win_amount', v_win_amount,
    'cost_paid', v_actual_cost,
    'wallet_coins', v_wallet_after,
    'completed_all', v_completed_all,
    'go_back', v_stepped_back,
    'back_to_egg_id', CASE WHEN v_stepped_back THEN v_next_egg_id ELSE NULL END,
    'stepped_back', v_stepped_back,
    'checkpoint_saved', v_checkpoint_saved,
    'checkpoint_floor', v_floor_order,
    'egg_order', v_egg.egg_order,
    'egg_group', v_egg.group_name,
    'attempts_left', v_attempts_left,
    'max_attempts', v_egg.max_attempts,
    'total_won', v_total_won,
    'total_spent', v_total_spent,
    'next_egg_id', v_next_egg_id,
    'next_egg_order', v_next_egg_order,
    'next_egg_group', v_next_egg_group,
    'next_egg_cost', v_next_egg_cost,
    'next_egg_win', v_next_egg_win,
    'next_max_attempts', v_next_max_attempts,
    'next_is_checkpoint', v_next_is_checkpoint,
    'gift_id', v_gift_id,
    'gift_code', v_gift_code,
    'gift_name', v_gift_name,
    'gift_name_ar', v_gift_name_ar,
    'gift_icon', v_gift_icon,
    'gift_gems', v_gift_gems,
    'effective_win_value', v_effective_win_value,
    'is_room_banner', (v_success AND v_effective_win_value > 5000),
    'is_global', (v_success AND v_effective_win_value >= 50000)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.crack_egg(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crack_egg(uuid, uuid, uuid) TO authenticated;

-- ============================================================================
-- 10. POLICY & SCHEMA CACHE RELOAD
-- ============================================================================
DO $policy$
BEGIN
  IF to_regprocedure('famo_competitions.require_staff_policy()') IS NOT NULL THEN
    PERFORM famo_competitions.require_staff_policy();
  END IF;
END $policy$;

NOTIFY pgrst, 'reload schema';

COMMIT;

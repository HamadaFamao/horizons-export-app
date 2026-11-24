-- Phase 16: FAMO Seasonal Scratch Calendars (Safe Hybrid Architecture)
-- Zero Lotto / Lottery / Flax / Casino terminology anywhere.
-- Dual Track Separation:
--   1) 'premium' / 'gifted' cards (bought with Coins) -> in-app Gift Coins & VIP Days ONLY (NEVER Gems).
--   2) 'loyalty_free' cards (100% Free, 0 Coins) -> Withdrawable Gems strictly capped by Admin prize budget.

CREATE SCHEMA IF NOT EXISTS famo_seasonal;

REVOKE ALL ON SCHEMA famo_seasonal FROM PUBLIC;
REVOKE ALL ON SCHEMA famo_seasonal FROM anon;
REVOKE ALL ON SCHEMA famo_seasonal FROM authenticated;

-- 1. Core tables (server-only access through SECURITY DEFINER RPCs)
CREATE TABLE IF NOT EXISTS famo_seasonal.seasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  theme_preset text NOT NULL DEFAULT 'winter_advent'
    CHECK (theme_preset IN ('winter_advent', 'ramadan_lanterns', 'custom')),
  title_en text NOT NULL,
  title_ar text NOT NULL,
  subtitle_en text NOT NULL DEFAULT '',
  subtitle_ar text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'active', 'ended', 'archived')),
  starts_on date NOT NULL,
  days_count integer NOT NULL DEFAULT 24 CHECK (days_count BETWEEN 1 AND 31),
  timezone text NOT NULL DEFAULT 'Europe/Oslo',
  claim_deadline_days integer NOT NULL DEFAULT 14 CHECK (claim_deadline_days BETWEEN 1 AND 90),
  premium_price_coins integer NOT NULL DEFAULT 2500 CHECK (premium_price_coins >= 100),
  max_premium_cards_per_user integer NOT NULL DEFAULT 10 CHECK (max_premium_cards_per_user BETWEEN 1 AND 100),
  loyalty_enabled boolean NOT NULL DEFAULT true,
  loyalty_min_activity_days integer NOT NULL DEFAULT 0 CHECK (loyalty_min_activity_days >= 0),
  loyalty_max_gems_budget bigint NOT NULL DEFAULT 1000000 CHECK (loyalty_max_gems_budget >= 0),
  loyalty_gems_reserved bigint NOT NULL DEFAULT 0 CHECK (loyalty_gems_reserved >= 0),
  loyalty_gems_paid bigint NOT NULL DEFAULT 0 CHECK (loyalty_gems_paid >= 0),
  premium_max_coins_budget bigint NOT NULL DEFAULT 25000000 CHECK (premium_max_coins_budget >= 0),
  premium_coins_reserved bigint NOT NULL DEFAULT 0 CHECK (premium_coins_reserved >= 0),
  premium_coins_paid bigint NOT NULL DEFAULT 0 CHECK (premium_coins_paid >= 0),
  symbols_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  instant_win_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  prize_pool_deck jsonb NOT NULL DEFAULT '{"premium":[],"loyalty_free":[]}'::jsonb,
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS famo_seasonal.cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES famo_seasonal.seasons(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gifted_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  card_tier text NOT NULL CHECK (card_tier IN ('loyalty_free', 'premium', 'gifted')),
  serial_code text NOT NULL UNIQUE,
  dedication_to text,
  gift_message text,
  price_coins_paid integer NOT NULL DEFAULT 0 CHECK (price_coins_paid >= 0),
  sealed_cells jsonb NOT NULL,
  scratched_days jsonb NOT NULL DEFAULT '{}'::jsonb,
  symbol_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  claimed_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_coins_won bigint NOT NULL DEFAULT 0 CHECK (total_coins_won >= 0),
  total_gems_won bigint NOT NULL DEFAULT 0 CHECK (total_gems_won >= 0),
  total_vip_days_won integer NOT NULL DEFAULT 0 CHECK (total_vip_days_won >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seasonal_cards_hybrid_paid_no_gems_chk
    CHECK (NOT (card_tier IN ('premium', 'gifted') AND total_gems_won > 0)),
  CONSTRAINT seasonal_cards_hybrid_loyalty_free_chk
    CHECK (NOT (card_tier = 'loyalty_free' AND price_coins_paid > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seasonal_cards_one_loyalty_per_user
  ON famo_seasonal.cards (season_id, owner_user_id)
  WHERE card_tier = 'loyalty_free';

CREATE INDEX IF NOT EXISTS idx_seasonal_cards_season_owner
  ON famo_seasonal.cards (season_id, owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS famo_seasonal.gift_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  season_id uuid NOT NULL REFERENCES famo_seasonal.seasons(id) ON DELETE CASCADE,
  purchased_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dedication_to text,
  gift_message text,
  price_coins_paid integer NOT NULL CHECK (price_coins_paid > 0),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'redeemed', 'revoked', 'expired')),
  redeemed_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_card_id uuid REFERENCES famo_seasonal.cards(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  expires_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_seasonal_gift_codes_season_status
  ON famo_seasonal.gift_codes (season_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_seasonal_gift_codes_buyer
  ON famo_seasonal.gift_codes (purchased_by_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS famo_seasonal.prize_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id uuid NOT NULL REFERENCES famo_seasonal.seasons(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES famo_seasonal.cards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_tier text NOT NULL CHECK (card_tier IN ('loyalty_free', 'premium', 'gifted')),
  win_kind text NOT NULL CHECK (win_kind IN ('instant_corner', 'symbol_collection')),
  day_number integer NOT NULL CHECK (day_number BETWEEN 1 AND 31),
  symbol_key text,
  coins_awarded integer NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  gems_awarded integer NOT NULL DEFAULT 0 CHECK (gems_awarded >= 0),
  vip_tier_awarded integer,
  vip_days_awarded integer NOT NULL DEFAULT 0 CHECK (vip_days_awarded >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seasonal_payouts_hybrid_paid_no_gems_chk
    CHECK (NOT (card_tier IN ('premium', 'gifted') AND gems_awarded > 0))
);

CREATE INDEX IF NOT EXISTS idx_seasonal_payouts_season_created
  ON famo_seasonal.prize_payouts (season_id, created_at DESC);

ALTER TABLE famo_seasonal.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_seasonal.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_seasonal.gift_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_seasonal.prize_payouts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA famo_seasonal FROM PUBLIC, anon, authenticated;

-- 2. Private Helper Functions
CREATE OR REPLACE FUNCTION famo_seasonal.random_alnum(p_len integer DEFAULT 8)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'famo_seasonal', 'pg_temp'
AS $function$
DECLARE
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_out text := '';
  v_i integer := 1;
  v_idx integer;
  v_hex text;
BEGIN
  v_hex := md5(gen_random_uuid()::text || clock_timestamp()::text)
        || md5(clock_timestamp()::text || gen_random_uuid()::text);
  WHILE v_i <= GREATEST(1, LEAST(32, COALESCE(p_len, 8))) LOOP
    v_idx := (('x' || substr(v_hex, ((v_i - 1) * 2) + 1, 2))::bit(8)::integer % length(v_chars)) + 1;
    v_out := v_out || substr(v_chars, v_idx, 1);
    v_i := v_i + 1;
  END LOOP;
  RETURN v_out;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.season_today(p_timezone text)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(btrim(p_timezone), ''), 'Europe/Oslo'))::date;
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.build_sealed_cells(
  p_days_count integer,
  p_symbols_config jsonb,
  p_corner_palette integer[],
  p_winning_symbol_key text DEFAULT NULL,
  p_instant_win_day integer DEFAULT 0,
  p_instant_win_amount integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_days integer := GREATEST(1, LEAST(31, COALESCE(p_days_count, 24)));
  v_palette integer[] := COALESCE(p_corner_palette, ARRAY[100, 250, 500, 1000]);
  v_symbol_keys text[] := ARRAY[]::text[];
  v_pool text[] := ARRAY[]::text[];
  v_winner_req integer := 0;
  v_sym jsonb;
  v_key text;
  v_req integer;
  v_remaining integer;
  v_candidates text[];
  v_chosen text;
  v_count_map jsonb := '{}'::jsonb;
  v_req_map jsonb := '{}'::jsonb;
  v_shuffled text[];
  v_cells jsonb := '[]'::jsonb;
  v_day integer;
  v_corners integer[];
  v_inst_amt integer;
  v_c1 integer;
  v_c2 integer;
  v_c3 integer;
  v_c4 integer;
  v_pos integer;
BEGIN
  IF array_length(v_palette, 1) IS NULL OR array_length(v_palette, 1) < 2 THEN
    v_palette := ARRAY[100, 250, 500, 1000];
  END IF;

  FOR v_sym IN SELECT value FROM jsonb_array_elements(COALESCE(p_symbols_config, '[]'::jsonb))
  LOOP
    v_key := NULLIF(btrim(v_sym->>'key'), '');
    v_req := GREATEST(2, LEAST(31, COALESCE((v_sym->>'count_required')::integer, 3)));
    IF v_key IS NOT NULL THEN
      v_symbol_keys := array_append(v_symbol_keys, v_key);
      v_req_map := jsonb_set(v_req_map, ARRAY[v_key], to_jsonb(v_req), true);
      v_count_map := jsonb_set(v_count_map, ARRAY[v_key], '0'::jsonb, true);
      IF p_winning_symbol_key IS NOT NULL AND v_key = p_winning_symbol_key THEN
        v_winner_req := LEAST(v_days, v_req);
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_symbol_keys, 1) IS NULL OR array_length(v_symbol_keys, 1) = 0 THEN
    v_symbol_keys := ARRAY['star'];
    v_req_map := '{"star": 12}'::jsonb;
    v_count_map := '{"star": 0}'::jsonb;
  END IF;

  -- Place exact required count for the designated winning symbol (if any)
  IF p_winning_symbol_key IS NOT NULL AND v_winner_req > 0 THEN
    FOR v_pos IN 1..v_winner_req LOOP
      v_pool := array_append(v_pool, p_winning_symbol_key);
    END LOOP;
    v_count_map := jsonb_set(v_count_map, ARRAY[p_winning_symbol_key], to_jsonb(v_winner_req), true);
  END IF;

  -- Fill remaining slots cleanly without accidentally completing any non-winning symbol
  v_remaining := v_days - COALESCE(array_length(v_pool, 1), 0);
  WHILE v_remaining > 0 LOOP
    SELECT array_agg(k)
    INTO v_candidates
    FROM unnest(v_symbol_keys) AS k
    WHERE (p_winning_symbol_key IS NULL OR k <> p_winning_symbol_key)
      AND COALESCE((v_count_map->>k)::integer, 0) < ((v_req_map->>k)::integer - 1);

    IF v_candidates IS NOT NULL AND array_length(v_candidates, 1) > 0 THEN
      -- Slight bias toward mid/high-tier near-misses so the card chase feels exciting
      v_chosen := v_candidates[1 + floor(random() * array_length(v_candidates, 1))::integer];
    ELSE
      -- Safe fallback only if Admin customized tiny symbol thresholds (< total days)
      v_chosen := 'seasonal_spark';
    END IF;

    v_pool := array_append(v_pool, v_chosen);
    v_count_map := jsonb_set(
      v_count_map,
      ARRAY[v_chosen],
      to_jsonb(COALESCE((v_count_map->>v_chosen)::integer, 0) + 1),
      true
    );
    v_remaining := v_remaining - 1;
  END LOOP;

  SELECT array_agg(elem ORDER BY random())
  INTO v_shuffled
  FROM unnest(v_pool) AS elem;

  FOR v_day IN 1..v_days LOOP
    IF p_instant_win_day = v_day AND COALESCE(p_instant_win_amount, 0) > 0 THEN
      -- Pick a distinct 4th corner value so 3 corners match p_instant_win_amount
      SELECT val INTO v_c4
      FROM unnest(v_palette) AS val
      WHERE val <> p_instant_win_amount
      ORDER BY random()
      LIMIT 1;
      v_c4 := COALESCE(v_c4, p_instant_win_amount * 2);
      SELECT array_agg(x ORDER BY random())
      INTO v_corners
      FROM unnest(ARRAY[p_instant_win_amount, p_instant_win_amount, p_instant_win_amount, v_c4]) AS x;
      v_inst_amt := p_instant_win_amount;
    ELSE
      -- Near-miss corners: max 2 repeats, NEVER 3 identical
      SELECT ARRAY(SELECT val FROM unnest(v_palette) AS val ORDER BY random() LIMIT 4)
      INTO v_corners;
      v_c1 := v_corners[1];
      v_c2 := COALESCE(v_corners[2], v_c1 + 50);
      v_c3 := COALESCE(v_corners[3], v_c2 + 50);
      v_c4 := COALESCE(v_corners[4], v_c1);
      IF random() < 0.65 THEN
        -- Exciting 2-of-4 tease (or double pair), guaranteed < 3 matches
        v_corners := ARRAY[v_c1, v_c1, v_c2, CASE WHEN v_c3 <> v_c1 THEN v_c3 ELSE v_c2 END];
      ELSE
        v_corners := ARRAY[v_c1, v_c2, v_c3, v_c4];
      END IF;
      SELECT array_agg(x ORDER BY random()) INTO v_corners FROM unnest(v_corners) AS x;
      v_inst_amt := 0;
    END IF;

    v_cells := v_cells || jsonb_build_array(
      jsonb_build_object(
        'day', v_day,
        'corners', to_jsonb(v_corners),
        'instant_win_amount', v_inst_amt,
        'symbol_key', v_shuffled[v_day]
      )
    );
  END LOOP;

  RETURN v_cells;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.draw_deck_slot(
  p_season famo_seasonal.seasons,
  p_track text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_track text := CASE WHEN p_track = 'loyalty_free' THEN 'loyalty_free' ELSE 'premium' END;
  v_slots jsonb := COALESCE(p_season.prize_pool_deck->v_track, '[]'::jsonb);
  v_remaining_budget bigint;
  v_total_weight bigint := 0;
  v_pick bigint;
  v_running bigint := 0;
  v_idx integer := 0;
  v_chosen_idx integer := -1;
  v_slot jsonb;
  v_rem integer;
  v_cost bigint;
  v_sym jsonb;
  v_new_slots jsonb := '[]'::jsonb;
  v_new_deck jsonb;
  v_winning_symbol text := NULL;
  v_instant_day integer := 0;
  v_instant_amt integer := 0;
  v_reserved bigint := 0;
BEGIN
  IF v_track = 'loyalty_free' THEN
    v_remaining_budget := GREATEST(0, p_season.loyalty_max_gems_budget - p_season.loyalty_gems_reserved);
  ELSE
    v_remaining_budget := GREATEST(0, p_season.premium_max_coins_budget - p_season.premium_coins_reserved);
  END IF;

  -- Calculate available weighted slots within remaining budget
  FOR v_idx IN 0..(GREATEST(jsonb_array_length(v_slots), 1) - 1) LOOP
    IF jsonb_array_length(v_slots) = 0 THEN EXIT; END IF;
    v_slot := v_slots->v_idx;
    v_rem := GREATEST(0, COALESCE((v_slot->>'total_slots')::integer, 0) - COALESCE((v_slot->>'allocated_slots')::integer, 0));
    IF v_rem > 0 THEN
      v_cost := 0;
      IF (v_slot->>'kind') = 'symbol' THEN
        SELECT val INTO v_sym
        FROM jsonb_array_elements(p_season.symbols_config) AS val
        WHERE val->>'key' = v_slot->>'symbol_key'
        LIMIT 1;
        IF FOUND THEN
          v_cost := CASE WHEN v_track = 'loyalty_free'
            THEN COALESCE((v_sym->>'loyalty_gems')::bigint, 0)
            ELSE COALESCE((v_sym->>'premium_coins')::bigint, 0)
          END;
        ELSE
          v_rem := 0;
        END IF;
      ELSIF (v_slot->>'kind') = 'instant' THEN
        v_cost := COALESCE((v_slot->>'instant_amount')::bigint, 0);
      END IF;

      IF v_rem > 0 AND v_cost <= v_remaining_budget THEN
        v_total_weight := v_total_weight + v_rem;
      END IF;
    END IF;
  END LOOP;

  IF v_total_weight > 0 THEN
    v_pick := 1 + floor(random() * v_total_weight)::bigint;
    FOR v_idx IN 0..(jsonb_array_length(v_slots) - 1) LOOP
      v_slot := v_slots->v_idx;
      v_rem := GREATEST(0, COALESCE((v_slot->>'total_slots')::integer, 0) - COALESCE((v_slot->>'allocated_slots')::integer, 0));
      IF v_rem > 0 THEN
        v_cost := 0;
        IF (v_slot->>'kind') = 'symbol' THEN
          SELECT val INTO v_sym
          FROM jsonb_array_elements(p_season.symbols_config) AS val
          WHERE val->>'key' = v_slot->>'symbol_key'
          LIMIT 1;
          IF FOUND THEN
            v_cost := CASE WHEN v_track = 'loyalty_free'
              THEN COALESCE((v_sym->>'loyalty_gems')::bigint, 0)
              ELSE COALESCE((v_sym->>'premium_coins')::bigint, 0)
            END;
          ELSE
            v_rem := 0;
          END IF;
        ELSIF (v_slot->>'kind') = 'instant' THEN
          v_cost := COALESCE((v_slot->>'instant_amount')::bigint, 0);
        END IF;

        IF v_rem > 0 AND v_cost <= v_remaining_budget THEN
          v_running := v_running + v_rem;
          IF v_running >= v_pick THEN
            v_chosen_idx := v_idx;
            v_reserved := v_cost;
            IF (v_slot->>'kind') = 'symbol' THEN
              v_winning_symbol := v_slot->>'symbol_key';
            ELSIF (v_slot->>'kind') = 'instant' THEN
              v_instant_day := 1 + floor(random() * GREATEST(1, p_season.days_count))::integer;
              v_instant_amt := COALESCE((v_slot->>'instant_amount')::integer, 0);
            END IF;
            EXIT;
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Update allocated_slots if a deck slot matched
  FOR v_idx IN 0..(GREATEST(jsonb_array_length(v_slots), 1) - 1) LOOP
    IF jsonb_array_length(v_slots) = 0 THEN EXIT; END IF;
    v_slot := v_slots->v_idx;
    IF v_idx = v_chosen_idx THEN
      v_slot := jsonb_set(
        v_slot,
        '{allocated_slots}',
        to_jsonb(COALESCE((v_slot->>'allocated_slots')::integer, 0) + 1),
        true
      );
    END IF;
    v_new_slots := v_new_slots || jsonb_build_array(v_slot);
  END LOOP;

  v_new_deck := jsonb_set(COALESCE(p_season.prize_pool_deck, '{}'::jsonb), ARRAY[v_track], v_new_slots, true);

  RETURN jsonb_build_object(
    'prize_pool_deck', v_new_deck,
    'winning_symbol_key', v_winning_symbol,
    'instant_win_day', v_instant_day,
    'instant_win_amount', v_instant_amt,
    'reserved_amount', v_reserved
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.sanitize_card(
  p_card famo_seasonal.cards,
  p_season famo_seasonal.seasons,
  p_today date,
  p_sender_name text DEFAULT NULL,
  p_sender_profile_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_claim_deadline date := (p_season.starts_on + (p_season.days_count - 1) + p_season.claim_deadline_days);
  v_days jsonb := '[]'::jsonb;
  v_day integer;
  v_unlock date;
  v_scratched_at text;
  v_cell jsonb;
  v_status text;
  v_scratched_count integer := 0;
BEGIN
  FOR v_day IN 1..p_season.days_count LOOP
    v_unlock := p_season.starts_on + (v_day - 1);
    v_scratched_at := p_card.scratched_days->>(v_day::text);
    IF v_scratched_at IS NOT NULL THEN
      v_scratched_count := v_scratched_count + 1;
      SELECT c INTO v_cell
      FROM jsonb_array_elements(p_card.sealed_cells) AS c
      WHERE (c->>'day')::integer = v_day
      LIMIT 1;
      v_days := v_days || jsonb_build_array(
        jsonb_build_object(
          'day', v_day,
          'unlock_date', v_unlock::text,
          'status', 'scratched',
          'scratched_at', v_scratched_at,
          'corners', COALESCE(v_cell->'corners', '[]'::jsonb),
          'instant_win_amount', COALESCE((v_cell->>'instant_win_amount')::integer, 0),
          'symbol_key', v_cell->>'symbol_key'
        )
      );
    ELSE
      IF p_today < v_unlock THEN
        v_status := 'locked';
      ELSIF p_today > v_claim_deadline OR p_season.status IN ('archived', 'draft') THEN
        v_status := 'expired';
      ELSE
        v_status := 'ready';
      END IF;
      -- NEVER expose corners / instant_win_amount / symbol_key before scratching!
      v_days := v_days || jsonb_build_array(
        jsonb_build_object(
          'day', v_day,
          'unlock_date', v_unlock::text,
          'status', v_status
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'id', p_card.id,
    'season_id', p_card.season_id,
    'card_tier', p_card.card_tier,
    'serial_code', p_card.serial_code,
    'dedication_to', p_card.dedication_to,
    'gift_message', p_card.gift_message,
    'gifted_by_user_id', p_card.gifted_by_user_id,
    'gifted_by_name', p_sender_name,
    'gifted_by_profile_id', p_sender_profile_id,
    'price_coins_paid', p_card.price_coins_paid,
    'scratched_count', v_scratched_count,
    'symbol_counts', p_card.symbol_counts,
    'claimed_tiers', p_card.claimed_tiers,
    'total_coins_won', p_card.total_coins_won,
    'total_gems_won', p_card.total_gems_won,
    'total_vip_days_won', p_card.total_vip_days_won,
    'created_at', p_card.created_at,
    'days', v_days
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.season_public_summary(p_season famo_seasonal.seasons, p_today date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'id', p_season.id,
    'slug', p_season.slug,
    'theme_preset', p_season.theme_preset,
    'title_en', p_season.title_en,
    'title_ar', p_season.title_ar,
    'subtitle_en', p_season.subtitle_en,
    'subtitle_ar', p_season.subtitle_ar,
    'status', p_season.status,
    'starts_on', p_season.starts_on::text,
    'ends_on', (p_season.starts_on + (p_season.days_count - 1))::text,
    'claim_deadline', (p_season.starts_on + (p_season.days_count - 1) + p_season.claim_deadline_days)::text,
    'days_count', p_season.days_count,
    'timezone', p_season.timezone,
    'claim_deadline_days', p_season.claim_deadline_days,
    'today_in_tz', p_today::text,
    'days_until_start', GREATEST(0, (p_season.starts_on - p_today)),
    'current_day_number', CASE
      WHEN p_today < p_season.starts_on THEN 0
      ELSE LEAST(p_season.days_count, (p_today - p_season.starts_on) + 1)
    END,
    'premium_price_coins', p_season.premium_price_coins,
    'max_premium_cards_per_user', p_season.max_premium_cards_per_user,
    'loyalty_enabled', p_season.loyalty_enabled,
    'loyalty_min_activity_days', p_season.loyalty_min_activity_days,
    'loyalty_max_gems_budget', p_season.loyalty_max_gems_budget,
    'premium_max_coins_budget', p_season.premium_max_coins_budget,
    'symbols_config', p_season.symbols_config,
    'instant_win_config', p_season.instant_win_config,
    'revision', p_season.revision
  );
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.build_public_odds(p_season famo_seasonal.seasons)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_track text;
  v_out jsonb := '{}'::jsonb;
  v_slots jsonb;
  v_rows jsonb;
  v_slot jsonb;
  v_sym jsonb;
  v_total integer;
  v_rem integer;
  v_pool_total integer;
  v_pool_rem integer;
BEGIN
  FOREACH v_track IN ARRAY ARRAY['premium', 'loyalty_free'] LOOP
    v_slots := COALESCE(p_season.prize_pool_deck->v_track, '[]'::jsonb);
    v_rows := '[]'::jsonb;
    v_pool_total := 0;
    v_pool_rem := 0;
    FOR v_slot IN SELECT value FROM jsonb_array_elements(v_slots) LOOP
      v_total := GREATEST(0, COALESCE((v_slot->>'total_slots')::integer, 0));
      v_rem := GREATEST(0, v_total - COALESCE((v_slot->>'allocated_slots')::integer, 0));
      v_pool_total := v_pool_total + v_total;
      v_pool_rem := v_pool_rem + v_rem;
      IF (v_slot->>'kind') IN ('symbol', 'instant') THEN
        v_sym := NULL;
        IF (v_slot->>'kind') = 'symbol' THEN
          SELECT value INTO v_sym
          FROM jsonb_array_elements(p_season.symbols_config) AS value
          WHERE value->>'key' = v_slot->>'symbol_key'
          LIMIT 1;
        END IF;
        v_rows := v_rows || jsonb_build_array(
          jsonb_build_object(
            'kind', v_slot->>'kind',
            'symbol_key', v_slot->>'symbol_key',
            'instant_amount', COALESCE((v_slot->>'instant_amount')::integer, 0),
            'total_slots', v_total,
            'remaining_slots', v_rem,
            'label_en', COALESCE(v_sym->>'label_en', NULL),
            'label_ar', COALESCE(v_sym->>'label_ar', NULL),
            'count_required', COALESCE((v_sym->>'count_required')::integer, NULL),
            'premium_coins', COALESCE((v_sym->>'premium_coins')::integer, COALESCE((v_slot->>'instant_amount')::integer, 0)),
            'premium_vip_tier', COALESCE((v_sym->>'premium_vip_tier')::integer, 0),
            'premium_vip_days', COALESCE((v_sym->>'premium_vip_days')::integer, 0),
            'loyalty_gems', COALESCE((v_sym->>'loyalty_gems')::integer, COALESCE((v_slot->>'instant_amount')::integer, 0))
          )
        );
      END IF;
    END LOOP;
    v_out := jsonb_set(
      v_out,
      ARRAY[v_track],
      jsonb_build_object(
        'total_deck_cards', v_pool_total,
        'remaining_deck_cards', v_pool_rem,
        'prizes', v_rows
      ),
      true
    );
  END LOOP;
  RETURN v_out;
END;
$function$;

-- 3. Public Read RPC (anon + authenticated)
CREATE OR REPLACE FUNCTION public.seasonal_calendar_read(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_seasonal', 'famo_private', 'staff_fairness_lab', 'famo_withdrawal_pricing', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_season famo_seasonal.seasons%ROWTYPE;
  v_today date;
  v_seasons_arr jsonb := '[]'::jsonb;
  v_cards_arr jsonb := '[]'::jsonb;
  v_codes_arr jsonb := '[]'::jsonb;
  v_card famo_seasonal.cards%ROWTYPE;
  v_code famo_seasonal.gift_codes%ROWTYPE;
  v_sender_name text;
  v_sender_pid bigint;
  v_wallet_coins integer := 0;
  v_wallet_gems integer := 0;
  v_is_staff boolean := false;
  v_prof_created timestamptz;
  v_has_loyalty boolean := false;
  v_premium_count integer := 0;
  v_code_str text;
  v_my_card_count integer;
  v_rec record;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(w.coins, 0), COALESCE(w.gems, 0)
    INTO v_wallet_coins, v_wallet_gems
    FROM public.wallets w WHERE w.user_id = v_uid;
    v_wallet_coins := COALESCE(v_wallet_coins, 0);
    v_wallet_gems := COALESCE(v_wallet_gems, 0);

    v_is_staff := COALESCE(staff_fairness_lab.current_staff(v_uid), false);
    SELECT p.created_at INTO v_prof_created FROM public.profiles p WHERE p.id = v_uid;
  END IF;

  IF v_op = 'list_seasons' THEN
    FOR v_season IN
      SELECT s.*
      FROM famo_seasonal.seasons s
      WHERE s.status IN ('active', 'scheduled', 'ended')
      ORDER BY
        CASE s.status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
        s.starts_on ASC,
        s.created_at DESC
    LOOP
      v_today := famo_seasonal.season_today(v_season.timezone);
      v_my_card_count := 0;
      IF v_uid IS NOT NULL THEN
        SELECT count(*)::integer INTO v_my_card_count
        FROM famo_seasonal.cards c
        WHERE c.season_id = v_season.id AND c.owner_user_id = v_uid;
      END IF;
      v_seasons_arr := v_seasons_arr || jsonb_build_array(
        famo_seasonal.season_public_summary(v_season, v_today) ||
        jsonb_build_object('my_cards_count', v_my_card_count)
      );
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'server_now', now(),
      'seasons', v_seasons_arr
    );
  ELSIF v_op = 'season_detail' THEN
    SELECT s.*
    INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    AND s.status IN ('active', 'scheduled', 'ended')
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('available', false, 'error', 'season_not_found');
    END IF;

    v_today := famo_seasonal.season_today(v_season.timezone);

    IF v_uid IS NOT NULL THEN
      FOR v_card IN
        SELECT c.*
        FROM famo_seasonal.cards c
        WHERE c.season_id = v_season.id AND c.owner_user_id = v_uid
        ORDER BY
          CASE c.card_tier WHEN 'loyalty_free' THEN 0 WHEN 'gifted' THEN 1 ELSE 2 END,
          c.created_at DESC
      LOOP
        IF v_card.card_tier = 'loyalty_free' THEN
          v_has_loyalty := true;
        ELSE
          v_premium_count := v_premium_count + 1;
        END IF;

        v_sender_name := NULL;
        v_sender_pid := NULL;
        IF v_card.gifted_by_user_id IS NOT NULL THEN
          SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
          INTO v_sender_name, v_sender_pid
          FROM public.profiles p WHERE p.id = v_card.gifted_by_user_id;
        END IF;

        v_cards_arr := v_cards_arr || jsonb_build_array(
          famo_seasonal.sanitize_card(v_card, v_season, v_today, v_sender_name, v_sender_pid)
        );
      END LOOP;

      FOR v_rec IN
        SELECT gc.id, gc.code, gc.dedication_to, gc.gift_message, gc.price_coins_paid,
               gc.status, gc.created_at, gc.redeemed_at, gc.expires_at,
               p.name AS redeemer_name, p.profile_id AS redeemer_profile_id
        FROM famo_seasonal.gift_codes gc
        LEFT JOIN public.profiles p ON p.id = gc.redeemed_by_user_id
        WHERE gc.season_id = v_season.id AND gc.purchased_by_user_id = v_uid
        ORDER BY gc.created_at DESC
        LIMIT 25
      LOOP
        v_codes_arr := v_codes_arr || jsonb_build_array(to_jsonb(v_rec));
      END LOOP;
    END IF;

    RETURN jsonb_build_object(
      'available', true,
      'server_now', now(),
      'season', famo_seasonal.season_public_summary(v_season, v_today),
      'prize_odds', famo_seasonal.build_public_odds(v_season),
      'my_cards', v_cards_arr,
      'my_gift_codes', v_codes_arr,
      'viewer', jsonb_build_object(
        'authenticated', (v_uid IS NOT NULL),
        'is_staff', v_is_staff,
        'loyalty_eligible', (
          v_uid IS NOT NULL
          AND NOT v_is_staff
          AND v_season.loyalty_enabled
          AND NOT v_has_loyalty
          AND (
            v_season.loyalty_min_activity_days = 0
            OR (v_prof_created IS NOT NULL AND v_prof_created <= now() - make_interval(days => v_season.loyalty_min_activity_days))
          )
        ),
        'has_loyalty_card', v_has_loyalty,
        'premium_cards_count', v_premium_count,
        'wallet_coins', v_wallet_coins,
        'wallet_gems', v_wallet_gems
      )
    );
  ELSIF v_op = 'preview_gift_code' THEN
    v_code_str := upper(btrim(COALESCE(p_input->>'code', '')));
    IF v_code_str = '' THEN
      RETURN jsonb_build_object('valid', false, 'error', 'empty_gift_code');
    END IF;

    SELECT gc.* INTO v_code
    FROM famo_seasonal.gift_codes gc
    WHERE upper(gc.code) = v_code_str
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('valid', false, 'error', 'invalid_gift_code');
    END IF;

    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_code.season_id;
    SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
    INTO v_sender_name, v_sender_pid
    FROM public.profiles p WHERE p.id = v_code.purchased_by_user_id;

    RETURN jsonb_build_object(
      'valid', (v_code.status = 'active' AND (v_code.expires_at IS NULL OR v_code.expires_at > now())),
      'status', CASE WHEN v_code.status = 'active' AND v_code.expires_at IS NOT NULL AND v_code.expires_at <= now() THEN 'expired' ELSE v_code.status END,
      'code', v_code.code,
      'season_slug', v_season.slug,
      'season_title_en', v_season.title_en,
      'season_title_ar', v_season.title_ar,
      'theme_preset', v_season.theme_preset,
      'dedication_to', v_code.dedication_to,
      'gift_message', v_code.gift_message,
      'sender_name', v_sender_name,
      'sender_profile_id', v_sender_pid
    );
  ELSE
    RAISE EXCEPTION 'unsupported_read_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

-- 4. Public Mutating RPC (authenticated)
CREATE OR REPLACE FUNCTION public.seasonal_calendar_action(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_seasonal', 'famo_private', 'staff_fairness_lab', 'famo_withdrawal_pricing', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_season famo_seasonal.seasons%ROWTYPE;
  v_card famo_seasonal.cards%ROWTYPE;
  v_code famo_seasonal.gift_codes%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_today date;
  v_unlock date;
  v_claim_deadline date;
  v_is_staff boolean := false;
  v_prof_created timestamptz;
  v_buyer_name text;
  v_buyer_pid bigint;
  v_recipient record;
  v_dedication text := NULLIF(left(btrim(COALESCE(p_input->>'dedication_to', '')), 80), '');
  v_msg text := NULLIF(left(btrim(COALESCE(p_input->>'gift_message', '')), 200), '');
  v_expected_price integer;
  v_existing_premium integer;
  v_palette integer[];
  v_draw jsonb;
  v_cells jsonb;
  v_prefix text;
  v_serial text;
  v_gift_code_str text;
  v_new_card_id uuid;
  v_day integer;
  v_cell jsonb;
  v_sym_key text;
  v_prev_sym_count integer;
  v_new_sym_count integer;
  v_tier jsonb;
  v_claimed_tiers jsonb;
  v_already_claimed boolean;
  v_inst_amt integer := 0;
  v_inst_coins integer := 0;
  v_inst_gems integer := 0;
  v_tier_coins integer := 0;
  v_tier_gems integer := 0;
  v_tier_vip_tier integer := 0;
  v_tier_vip_days integer := 0;
  v_total_coins_win integer := 0;
  v_total_gems_win integer := 0;
  v_vip_res jsonb;
  v_sender_name text;
  v_sender_pid bigint;
  v_coins_after integer;
  v_gems_after integer;
  v_reserved bigint;
  v_recip_pid bigint;
  v_attempts integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  v_is_staff := COALESCE(staff_fairness_lab.current_staff(v_uid), false);
  SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id, p.created_at
  INTO v_buyer_name, v_buyer_pid, v_prof_created
  FROM public.profiles p WHERE p.id = v_uid;

  -- Helper: claim free loyalty card
  IF v_op = 'claim_free_loyalty_card' THEN
    IF v_is_staff THEN
      RAISE EXCEPTION 'staff_loyalty_ineligible' USING ERRCODE = '42501';
    END IF;

    SELECT s.* INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    FOR UPDATE;

    IF NOT FOUND OR v_season.status <> 'active' THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    IF NOT v_season.loyalty_enabled THEN
      RAISE EXCEPTION 'loyalty_track_disabled' USING ERRCODE = '22023';
    END IF;

    IF v_season.loyalty_min_activity_days > 0
       AND (v_prof_created IS NULL OR v_prof_created > now() - make_interval(days => v_season.loyalty_min_activity_days)) THEN
      RAISE EXCEPTION 'loyalty_activity_requirement_unmet' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
      SELECT 1 FROM famo_seasonal.cards c
      WHERE c.season_id = v_season.id AND c.owner_user_id = v_uid AND c.card_tier = 'loyalty_free'
    ) THEN
      RAISE EXCEPTION 'already_claimed_loyalty_card' USING ERRCODE = '23505';
    END IF;

    SELECT COALESCE(array_agg((x)::integer), ARRAY[100, 250, 500, 1000])
    INTO v_palette
    FROM jsonb_array_elements_text(COALESCE(v_season.instant_win_config->'loyalty_amounts', '[100,250,500,1000]'::jsonb)) AS x;

    v_draw := famo_seasonal.draw_deck_slot(v_season, 'loyalty_free');
    v_cells := famo_seasonal.build_sealed_cells(
      v_season.days_count,
      v_season.symbols_config,
      v_palette,
      NULLIF(v_draw->>'winning_symbol_key', ''),
      COALESCE((v_draw->>'instant_win_day')::integer, 0),
      COALESCE((v_draw->>'instant_win_amount')::integer, 0)
    );

    v_prefix := CASE v_season.theme_preset
      WHEN 'winter_advent' THEN 'WIN'
      WHEN 'ramadan_lanterns' THEN 'RAM'
      ELSE 'SEA'
    END;
    v_serial := 'FAMO-' || v_prefix || '-L-' || famo_seasonal.random_alnum(8);

    INSERT INTO famo_seasonal.cards (
      season_id, owner_user_id, card_tier, serial_code,
      dedication_to, price_coins_paid, sealed_cells
    )
    VALUES (
      v_season.id, v_uid, 'loyalty_free', v_serial,
      COALESCE(v_dedication, v_buyer_name), 0, v_cells
    )
    RETURNING * INTO v_card;

    v_reserved := COALESCE((v_draw->>'reserved_amount')::bigint, 0);
    UPDATE famo_seasonal.seasons
    SET prize_pool_deck = v_draw->'prize_pool_deck',
        loyalty_gems_reserved = loyalty_gems_reserved + v_reserved,
        updated_at = now()
    WHERE id = v_season.id;

    v_today := famo_seasonal.season_today(v_season.timezone);
    RETURN jsonb_build_object(
      'success', true,
      'card', famo_seasonal.sanitize_card(v_card, v_season, v_today)
    );

  -- Buy commercial/premium card with Coins (closed-loop Coins/VIP prizes ONLY)
  ELSIF v_op = 'buy_premium_card' THEN
    SELECT s.* INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    FOR UPDATE;

    IF NOT FOUND OR v_season.status <> 'active' THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    v_expected_price := NULLIF(btrim(COALESCE(p_input->>'expected_price_coins', '')), '')::integer;
    IF v_expected_price IS NOT NULL AND v_expected_price <> v_season.premium_price_coins THEN
      RAISE EXCEPTION 'price_changed_reconfirm_required' USING ERRCODE = '22023';
    END IF;

    SELECT count(*)::integer INTO v_existing_premium
    FROM famo_seasonal.cards c
    WHERE c.season_id = v_season.id
      AND c.owner_user_id = v_uid
      AND c.card_tier IN ('premium', 'gifted');

    IF v_existing_premium >= v_season.max_premium_cards_per_user THEN
      RAISE EXCEPTION 'max_premium_cards_reached' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_season.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_season.premium_price_coins, updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    SELECT COALESCE(array_agg((x)::integer), ARRAY[500, 1000, 2500, 5000])
    INTO v_palette
    FROM jsonb_array_elements_text(COALESCE(v_season.instant_win_config->'premium_amounts', '[500,1000,2500,5000]'::jsonb)) AS x;

    v_draw := famo_seasonal.draw_deck_slot(v_season, 'premium');
    v_cells := famo_seasonal.build_sealed_cells(
      v_season.days_count,
      v_season.symbols_config,
      v_palette,
      NULLIF(v_draw->>'winning_symbol_key', ''),
      COALESCE((v_draw->>'instant_win_day')::integer, 0),
      COALESCE((v_draw->>'instant_win_amount')::integer, 0)
    );

    v_prefix := CASE v_season.theme_preset
      WHEN 'winter_advent' THEN 'WIN'
      WHEN 'ramadan_lanterns' THEN 'RAM'
      ELSE 'SEA'
    END;
    v_serial := 'FAMO-' || v_prefix || '-P-' || famo_seasonal.random_alnum(8);

    INSERT INTO famo_seasonal.cards (
      season_id, owner_user_id, card_tier, serial_code,
      dedication_to, price_coins_paid, sealed_cells
    )
    VALUES (
      v_season.id, v_uid, 'premium', v_serial,
      COALESCE(v_dedication, v_buyer_name), v_season.premium_price_coins, v_cells
    )
    RETURNING * INTO v_card;

    v_reserved := COALESCE((v_draw->>'reserved_amount')::bigint, 0);
    UPDATE famo_seasonal.seasons
    SET prize_pool_deck = v_draw->'prize_pool_deck',
        premium_coins_reserved = premium_coins_reserved + v_reserved,
        updated_at = now()
    WHERE id = v_season.id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'seasonal_card_purchase',
      -v_season.premium_price_coins,
      0,
      'Unlocked seasonal card for ' || v_season.title_en,
      jsonb_build_object('season_id', v_season.id, 'season_slug', v_season.slug, 'card_id', v_card.id, 'serial_code', v_serial)
    );

    v_today := famo_seasonal.season_today(v_season.timezone);
    RETURN jsonb_build_object(
      'success', true,
      'coins_after', v_coins_after,
      'gems_after', v_gems_after,
      'card', famo_seasonal.sanitize_card(v_card, v_season, v_today)
    );

  -- Gift a commercial seasonal calendar card directly to a FAMO user by Profile ID
  ELSIF v_op = 'gift_card_to_friend' THEN
    v_recip_pid := NULLIF(btrim(COALESCE(p_input->>'recipient_profile_id', '')), '')::bigint;
    IF v_recip_pid IS NULL OR v_recip_pid <= 0 THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT p.id, p.profile_id, COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS name,
           COALESCE(p.is_blocked, false) AS is_blocked
    INTO v_recipient
    FROM public.profiles p
    WHERE p.profile_id = v_recip_pid;

    IF NOT FOUND OR v_recipient.is_blocked THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF v_recipient.id = v_uid THEN
      RAISE EXCEPTION 'cannot_gift_to_self' USING ERRCODE = '22023';
    END IF;

    SELECT s.* INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    FOR UPDATE;

    IF NOT FOUND OR v_season.status <> 'active' THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_season.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_season.premium_price_coins, updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    SELECT COALESCE(array_agg((x)::integer), ARRAY[500, 1000, 2500, 5000])
    INTO v_palette
    FROM jsonb_array_elements_text(COALESCE(v_season.instant_win_config->'premium_amounts', '[500,1000,2500,5000]'::jsonb)) AS x;

    v_draw := famo_seasonal.draw_deck_slot(v_season, 'premium');
    v_cells := famo_seasonal.build_sealed_cells(
      v_season.days_count,
      v_season.symbols_config,
      v_palette,
      NULLIF(v_draw->>'winning_symbol_key', ''),
      COALESCE((v_draw->>'instant_win_day')::integer, 0),
      COALESCE((v_draw->>'instant_win_amount')::integer, 0)
    );

    v_prefix := CASE v_season.theme_preset
      WHEN 'winter_advent' THEN 'WIN'
      WHEN 'ramadan_lanterns' THEN 'RAM'
      ELSE 'SEA'
    END;
    v_serial := 'FAMO-' || v_prefix || '-G-' || famo_seasonal.random_alnum(8);

    INSERT INTO famo_seasonal.cards (
      season_id, owner_user_id, gifted_by_user_id, card_tier, serial_code,
      dedication_to, gift_message, price_coins_paid, sealed_cells
    )
    VALUES (
      v_season.id, v_recipient.id, v_uid, 'gifted', v_serial,
      COALESCE(v_dedication, v_recipient.name), v_msg, v_season.premium_price_coins, v_cells
    )
    RETURNING id INTO v_new_card_id;

    v_reserved := COALESCE((v_draw->>'reserved_amount')::bigint, 0);
    UPDATE famo_seasonal.seasons
    SET prize_pool_deck = v_draw->'prize_pool_deck',
        premium_coins_reserved = premium_coins_reserved + v_reserved,
        updated_at = now()
    WHERE id = v_season.id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'seasonal_card_gift_purchase',
      -v_season.premium_price_coins,
      0,
      'Gifted ' || v_season.title_en || ' card to #' || v_recipient.profile_id::text,
      jsonb_build_object('season_id', v_season.id, 'recipient_id', v_recipient.id, 'recipient_profile_id', v_recipient.profile_id, 'card_id', v_new_card_id)
    );

    PERFORM famo_private.send_official_system_notification(
      NULL,
      v_recipient.id,
      'admin_system',
      'seasonal_calendar',
      'Seasonal Gift Calendar Received',
      v_buyer_name || ' sent you a ' || v_season.title_en || ' gift calendar card! Open /seasonal/' || v_season.slug || ' to start scratching.'
        || COALESCE(' Note: ' || v_msg, '')
    );

    RETURN jsonb_build_object(
      'success', true,
      'coins_after', v_coins_after,
      'recipient_name', v_recipient.name,
      'recipient_profile_id', v_recipient.profile_id,
      'serial_code', v_serial
    );

  -- Create a shareable single-use Gift Code (shareable inside or outside FAMO)
  ELSIF v_op = 'create_gift_code' THEN
    SELECT s.* INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    FOR UPDATE;

    IF NOT FOUND OR v_season.status <> 'active' THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_season.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_season.premium_price_coins, updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    v_prefix := CASE v_season.theme_preset
      WHEN 'winter_advent' THEN 'WIN'
      WHEN 'ramadan_lanterns' THEN 'RAM'
      ELSE 'SEA'
    END;

    LOOP
      v_attempts := v_attempts + 1;
      v_gift_code_str := 'FAMO-' || v_prefix || '-' || famo_seasonal.random_alnum(4) || '-' || famo_seasonal.random_alnum(4);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM famo_seasonal.gift_codes gc WHERE gc.code = v_gift_code_str) OR v_attempts >= 8;
    END LOOP;

    INSERT INTO famo_seasonal.gift_codes (
      code, season_id, purchased_by_user_id, dedication_to, gift_message,
      price_coins_paid, status, expires_at
    )
    VALUES (
      v_gift_code_str,
      v_season.id,
      v_uid,
      v_dedication,
      v_msg,
      v_season.premium_price_coins,
      'active',
      ((v_season.starts_on + (v_season.days_count - 1) + v_season.claim_deadline_days)::timestamp AT TIME ZONE COALESCE(NULLIF(btrim(v_season.timezone), ''), 'Europe/Oslo'))
    )
    RETURNING * INTO v_code;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'seasonal_gift_code_purchase',
      -v_season.premium_price_coins,
      0,
      'Created seasonal gift code ' || v_gift_code_str || ' for ' || v_season.title_en,
      jsonb_build_object('season_id', v_season.id, 'gift_code_id', v_code.id, 'code', v_gift_code_str)
    );

    RETURN jsonb_build_object(
      'success', true,
      'coins_after', v_coins_after,
      'gift_code', to_jsonb(v_code)
    );

  -- Redeem a shareable Gift Code
  ELSIF v_op = 'redeem_gift_code' THEN
    v_gift_code_str := upper(btrim(COALESCE(p_input->>'code', '')));
    IF v_gift_code_str = '' THEN
      RAISE EXCEPTION 'invalid_gift_code' USING ERRCODE = '22023';
    END IF;

    SELECT gc.* INTO v_code
    FROM famo_seasonal.gift_codes gc
    WHERE upper(gc.code) = v_gift_code_str
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid_gift_code' USING ERRCODE = 'P0002';
    END IF;

    IF v_code.status = 'redeemed' THEN
      RAISE EXCEPTION 'gift_code_already_redeemed' USING ERRCODE = '22023';
    ELSIF v_code.status <> 'active' THEN
      RAISE EXCEPTION 'gift_code_unavailable' USING ERRCODE = '22023';
    ELSIF v_code.expires_at IS NOT NULL AND v_code.expires_at <= now() THEN
      UPDATE famo_seasonal.gift_codes SET status = 'expired' WHERE id = v_code.id;
      RAISE EXCEPTION 'gift_code_expired' USING ERRCODE = '22023';
    END IF;

    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_code.season_id FOR UPDATE;
    IF NOT FOUND OR v_season.status NOT IN ('active', 'ended') THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(array_agg((x)::integer), ARRAY[500, 1000, 2500, 5000])
    INTO v_palette
    FROM jsonb_array_elements_text(COALESCE(v_season.instant_win_config->'premium_amounts', '[500,1000,2500,5000]'::jsonb)) AS x;

    v_draw := famo_seasonal.draw_deck_slot(v_season, 'premium');
    v_cells := famo_seasonal.build_sealed_cells(
      v_season.days_count,
      v_season.symbols_config,
      v_palette,
      NULLIF(v_draw->>'winning_symbol_key', ''),
      COALESCE((v_draw->>'instant_win_day')::integer, 0),
      COALESCE((v_draw->>'instant_win_amount')::integer, 0)
    );

    v_prefix := CASE v_season.theme_preset
      WHEN 'winter_advent' THEN 'WIN'
      WHEN 'ramadan_lanterns' THEN 'RAM'
      ELSE 'SEA'
    END;
    v_serial := 'FAMO-' || v_prefix || '-G-' || famo_seasonal.random_alnum(8);

    SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
    INTO v_sender_name, v_sender_pid
    FROM public.profiles p WHERE p.id = v_code.purchased_by_user_id;

    INSERT INTO famo_seasonal.cards (
      season_id, owner_user_id, gifted_by_user_id, card_tier, serial_code,
      dedication_to, gift_message, price_coins_paid, sealed_cells
    )
    VALUES (
      v_season.id, v_uid, v_code.purchased_by_user_id, 'gifted', v_serial,
      COALESCE(v_code.dedication_to, v_buyer_name), v_code.gift_message,
      v_code.price_coins_paid, v_cells
    )
    RETURNING * INTO v_card;

    UPDATE famo_seasonal.gift_codes
    SET status = 'redeemed',
        redeemed_by_user_id = v_uid,
        redeemed_card_id = v_card.id,
        redeemed_at = now()
    WHERE id = v_code.id;

    v_reserved := COALESCE((v_draw->>'reserved_amount')::bigint, 0);
    UPDATE famo_seasonal.seasons
    SET prize_pool_deck = v_draw->'prize_pool_deck',
        premium_coins_reserved = premium_coins_reserved + v_reserved,
        updated_at = now()
    WHERE id = v_season.id;

    IF v_code.purchased_by_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        NULL,
        v_code.purchased_by_user_id,
        'admin_system',
        'seasonal_calendar',
        'Gift Code Redeemed',
        v_buyer_name || ' redeemed your ' || v_season.title_en || ' gift code (' || v_code.code || ').'
      );
    END IF;

    v_today := famo_seasonal.season_today(v_season.timezone);
    RETURN jsonb_build_object(
      'success', true,
      'season_slug', v_season.slug,
      'card', famo_seasonal.sanitize_card(v_card, v_season, v_today, v_sender_name, v_sender_pid)
    );

  -- Scratch one unlocked window day (1..days_count)
  ELSIF v_op = 'scratch_day' THEN
    v_day := NULLIF(btrim(COALESCE(p_input->>'day', '')), '')::integer;

    SELECT c.* INTO v_card
    FROM famo_seasonal.cards c
    WHERE c.id = (p_input->>'card_id')::uuid
      AND c.owner_user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'card_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_card.season_id FOR UPDATE;
    IF NOT FOUND OR v_season.status NOT IN ('active', 'ended') THEN
      RAISE EXCEPTION 'season_not_active' USING ERRCODE = '22023';
    END IF;

    IF v_day IS NULL OR v_day < 1 OR v_day > v_season.days_count THEN
      RAISE EXCEPTION 'invalid_calendar_day' USING ERRCODE = '22023';
    END IF;

    v_today := famo_seasonal.season_today(v_season.timezone);
    v_unlock := v_season.starts_on + (v_day - 1);
    v_claim_deadline := v_season.starts_on + (v_season.days_count - 1) + v_season.claim_deadline_days;

    IF v_today < v_unlock THEN
      RAISE EXCEPTION 'day_not_unlocked_yet' USING ERRCODE = '22023';
    END IF;

    IF v_today > v_claim_deadline THEN
      RAISE EXCEPTION 'claim_deadline_passed' USING ERRCODE = '22023';
    END IF;

    IF v_card.gifted_by_user_id IS NOT NULL THEN
      SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
      INTO v_sender_name, v_sender_pid
      FROM public.profiles p WHERE p.id = v_card.gifted_by_user_id;
    END IF;

    -- Idempotent return if already scratched
    IF (v_card.scratched_days ? (v_day::text)) THEN
      SELECT elem INTO v_cell
      FROM jsonb_array_elements(v_card.sealed_cells) AS elem
      WHERE (elem->>'day')::integer = v_day
      LIMIT 1;
      SELECT COALESCE(w.coins, 0), COALESCE(w.gems, 0)
      INTO v_coins_after, v_gems_after
      FROM public.wallets w WHERE w.user_id = v_uid;
      RETURN jsonb_build_object(
        'success', true,
        'already_scratched', true,
        'day', v_day,
        'cell', v_cell,
        'instant_win', NULL,
        'tier_win', NULL,
        'wallet_coins', COALESCE(v_coins_after, 0),
        'wallet_gems', COALESCE(v_gems_after, 0),
        'card', famo_seasonal.sanitize_card(v_card, v_season, v_today, v_sender_name, v_sender_pid)
      );
    END IF;

    SELECT elem INTO v_cell
    FROM jsonb_array_elements(v_card.sealed_cells) AS elem
    WHERE (elem->>'day')::integer = v_day
    LIMIT 1;

    v_sym_key := COALESCE(v_cell->>'symbol_key', 'seasonal_spark');
    v_prev_sym_count := COALESCE((v_card.symbol_counts->>v_sym_key)::integer, 0);
    v_new_sym_count := v_prev_sym_count + 1;

    v_card.scratched_days := jsonb_set(COALESCE(v_card.scratched_days, '{}'::jsonb), ARRAY[v_day::text], to_jsonb(now()::text), true);
    v_card.symbol_counts := jsonb_set(COALESCE(v_card.symbol_counts, '{}'::jsonb), ARRAY[v_sym_key], to_jsonb(v_new_sym_count), true);
    v_claimed_tiers := COALESCE(v_card.claimed_tiers, '[]'::jsonb);

    -- Check instant 3-of-4 corner win
    v_inst_amt := GREATEST(0, COALESCE((v_cell->>'instant_win_amount')::integer, 0));
    IF v_inst_amt > 0 THEN
      IF v_card.card_tier = 'loyalty_free' AND NOT v_is_staff THEN
        v_inst_gems := LEAST(v_inst_amt, GREATEST(0, (v_season.loyalty_max_gems_budget - v_season.loyalty_gems_paid)::integer));
      ELSIF v_card.card_tier IN ('premium', 'gifted') THEN
        v_inst_coins := LEAST(v_inst_amt, GREATEST(0, (v_season.premium_max_coins_budget - v_season.premium_coins_paid)::integer));
      END IF;
    END IF;

    -- Check symbol collection completion win
    SELECT elem INTO v_tier
    FROM jsonb_array_elements(v_season.symbols_config) AS elem
    WHERE elem->>'key' = v_sym_key
    LIMIT 1;

    v_already_claimed := EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(v_claimed_tiers) AS t WHERE t = v_sym_key
    );

    IF FOUND AND NOT v_already_claimed AND v_new_sym_count >= COALESCE((v_tier->>'count_required')::integer, 999) THEN
      v_claimed_tiers := v_claimed_tiers || jsonb_build_array(v_sym_key);
      IF v_card.card_tier = 'loyalty_free' AND NOT v_is_staff THEN
        v_tier_gems := LEAST(
          GREATEST(0, COALESCE((v_tier->>'loyalty_gems')::integer, 0)),
          GREATEST(0, (v_season.loyalty_max_gems_budget - v_season.loyalty_gems_paid - v_inst_gems)::integer)
        );
      ELSIF v_card.card_tier IN ('premium', 'gifted') THEN
        v_tier_coins := LEAST(
          GREATEST(0, COALESCE((v_tier->>'premium_coins')::integer, 0)),
          GREATEST(0, (v_season.premium_max_coins_budget - v_season.premium_coins_paid - v_inst_coins)::integer)
        );
        v_tier_vip_tier := COALESCE((v_tier->>'premium_vip_tier')::integer, 0);
        v_tier_vip_days := COALESCE((v_tier->>'premium_vip_days')::integer, 0);
      END IF;
    END IF;

    v_total_coins_win := v_inst_coins + v_tier_coins;
    v_total_gems_win := v_inst_gems + v_tier_gems;

    -- Persist payouts and credit wallet atomically
    IF v_inst_coins > 0 OR v_inst_gems > 0 THEN
      INSERT INTO famo_seasonal.prize_payouts (
        season_id, card_id, user_id, card_tier, win_kind, day_number,
        coins_awarded, gems_awarded
      )
      VALUES (
        v_season.id, v_card.id, v_uid, v_card.card_tier, 'instant_corner', v_day,
        v_inst_coins, v_inst_gems
      );
    END IF;

    IF v_tier_coins > 0 OR v_tier_gems > 0 OR (v_tier_vip_days > 0 AND v_tier_vip_tier BETWEEN 1 AND 5) THEN
      INSERT INTO famo_seasonal.prize_payouts (
        season_id, card_id, user_id, card_tier, win_kind, day_number, symbol_key,
        coins_awarded, gems_awarded, vip_tier_awarded, vip_days_awarded
      )
      VALUES (
        v_season.id, v_card.id, v_uid, v_card.card_tier, 'symbol_collection', v_day, v_sym_key,
        v_tier_coins, v_tier_gems, NULLIF(v_tier_vip_tier, 0), v_tier_vip_days
      );
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;

    IF v_total_coins_win > 0 OR v_total_gems_win > 0 THEN
      UPDATE public.wallets
      SET coins = coins + v_total_coins_win,
          gems = gems + v_total_gems_win,
          updated_at = now()
      WHERE user_id = v_uid
      RETURNING coins, gems INTO v_coins_after, v_gems_after;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_uid,
        CASE WHEN v_card.card_tier = 'loyalty_free' THEN 'seasonal_loyalty_gems_reward' ELSE 'seasonal_premium_coins_reward' END,
        v_total_coins_win,
        v_total_gems_win,
        'Won seasonal scratch reward in ' || v_season.title_en || ' (Day ' || v_day::text || ')',
        jsonb_build_object(
          'season_id', v_season.id,
          'card_id', v_card.id,
          'card_tier', v_card.card_tier,
          'day', v_day,
          'instant_win_coins', v_inst_coins,
          'instant_win_gems', v_inst_gems,
          'symbol_win_key', CASE WHEN v_tier IS NOT NULL AND (v_tier_coins > 0 OR v_tier_gems > 0 OR v_tier_vip_days > 0) THEN v_sym_key ELSE NULL END
        )
      );
    ELSE
      v_coins_after := COALESCE(v_wallet.coins, 0);
      v_gems_after := COALESCE(v_wallet.gems, 0);
    END IF;

    IF v_card.card_tier IN ('premium', 'gifted') AND v_tier_vip_days > 0 AND v_tier_vip_tier BETWEEN 1 AND 5 THEN
      v_vip_res := famo_private.apply_vip_entitlement(
        v_uid,
        v_tier_vip_tier,
        v_tier_vip_days,
        'seasonal-' || v_season.slug,
        'seasonal:' || v_card.id::text || ':' || v_sym_key
      );
    END IF;

    UPDATE famo_seasonal.cards
    SET scratched_days = v_card.scratched_days,
        symbol_counts = v_card.symbol_counts,
        claimed_tiers = v_claimed_tiers,
        total_coins_won = total_coins_won + v_total_coins_win,
        total_gems_won = total_gems_won + v_total_gems_win,
        total_vip_days_won = total_vip_days_won + CASE WHEN v_card.card_tier IN ('premium', 'gifted') THEN v_tier_vip_days ELSE 0 END,
        updated_at = now()
    WHERE id = v_card.id
    RETURNING * INTO v_card;

    IF v_total_coins_win > 0 OR v_total_gems_win > 0 THEN
      UPDATE famo_seasonal.seasons
      SET premium_coins_paid = premium_coins_paid + v_total_coins_win,
          loyalty_gems_paid = loyalty_gems_paid + v_total_gems_win,
          updated_at = now()
      WHERE id = v_season.id;

      PERFORM famo_private.send_official_system_notification(
        NULL,
        v_uid,
        'admin_system',
        'seasonal_calendar',
        'Seasonal Reward Unlocked!',
        'Congratulations! You unlocked a prize on Day ' || v_day::text || ' of ' || v_season.title_en || '.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_scratched', false,
      'day', v_day,
      'cell', v_cell,
      'instant_win', CASE WHEN v_inst_coins > 0 OR v_inst_gems > 0 THEN
        jsonb_build_object('coins', v_inst_coins, 'gems', v_inst_gems)
      ELSE NULL END,
      'tier_win', CASE WHEN v_tier IS NOT NULL AND (v_tier_coins > 0 OR v_tier_gems > 0 OR v_tier_vip_days > 0) THEN
        jsonb_build_object(
          'symbol_key', v_sym_key,
          'label_en', v_tier->>'label_en',
          'label_ar', v_tier->>'label_ar',
          'coins', v_tier_coins,
          'gems', v_tier_gems,
          'vip_tier', v_tier_vip_tier,
          'vip_days', v_tier_vip_days
        )
      ELSE NULL END,
      'wallet_coins', v_coins_after,
      'wallet_gems', v_gems_after,
      'card', famo_seasonal.sanitize_card(v_card, v_season, v_today, v_sender_name, v_sender_pid)
    );
  ELSE
    RAISE EXCEPTION 'unsupported_action_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

-- 5. Staff Admin RPC (can_manage_rewards gated)
CREATE OR REPLACE FUNCTION public.seasonal_calendar_admin(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_seasonal', 'famo_private', 'staff_fairness_lab', 'famo_withdrawal_pricing', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_season famo_seasonal.seasons%ROWTYPE;
  v_code famo_seasonal.gift_codes%ROWTYPE;
  v_seasons_arr jsonb := '[]'::jsonb;
  v_payouts_arr jsonb := '[]'::jsonb;
  v_codes_arr jsonb := '[]'::jsonb;
  v_stats record;
  v_rec record;
  v_slug text;
  v_season_id uuid;
  v_refund boolean := COALESCE((p_input->>'refund_coins')::boolean, true);
  v_usd_per_gem numeric := 0.0007;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_rewards') THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_op = 'list_seasons' THEN
    FOR v_season IN
      SELECT s.*
      FROM famo_seasonal.seasons s
      ORDER BY
        CASE s.status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'draft' THEN 2 WHEN 'ended' THEN 3 ELSE 4 END,
        s.starts_on DESC,
        s.created_at DESC
    LOOP
      SELECT
        count(*) FILTER (WHERE card_tier = 'loyalty_free')::integer AS loyalty_cards,
        count(*) FILTER (WHERE card_tier IN ('premium', 'gifted'))::integer AS premium_cards,
        COALESCE(sum(price_coins_paid), 0)::bigint AS cards_coins_revenue
      INTO v_stats
      FROM famo_seasonal.cards
      WHERE season_id = v_season.id;

      SELECT
        count(*) FILTER (WHERE status = 'active')::integer AS active_codes,
        count(*) FILTER (WHERE status = 'redeemed')::integer AS redeemed_codes,
        COALESCE(sum(price_coins_paid) FILTER (WHERE status <> 'revoked'), 0)::bigint AS codes_coins_revenue
      INTO v_rec
      FROM famo_seasonal.gift_codes
      WHERE season_id = v_season.id;

      v_seasons_arr := v_seasons_arr || jsonb_build_array(
        to_jsonb(v_season) || jsonb_build_object(
          'stats', jsonb_build_object(
            'loyalty_cards', COALESCE(v_stats.loyalty_cards, 0),
            'premium_cards', COALESCE(v_stats.premium_cards, 0),
            'active_gift_codes', COALESCE(v_rec.active_codes, 0),
            'redeemed_gift_codes', COALESCE(v_rec.redeemed_codes, 0),
            'total_coins_collected', COALESCE(v_stats.cards_coins_revenue, 0) + COALESCE(v_rec.codes_coins_revenue, 0),
            'loyalty_max_usd_estimate', round((v_season.loyalty_max_gems_budget::numeric * v_usd_per_gem), 2),
            'loyalty_paid_usd_estimate', round((v_season.loyalty_gems_paid::numeric * v_usd_per_gem), 2),
            'usd_per_gem', v_usd_per_gem
          )
        )
      );
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'usd_per_gem', v_usd_per_gem,
      'seasons', v_seasons_arr
    );

  ELSIF v_op = 'save_season' THEN
    v_season_id := NULLIF(btrim(COALESCE(p_input->>'id', '')), '')::uuid;
    v_slug := lower(regexp_replace(btrim(COALESCE(p_input->>'slug', '')), '[^a-z0-9\-]+', '-', 'g'));
    v_slug := trim(BOTH '-' FROM v_slug);
    IF v_slug = '' THEN
      RAISE EXCEPTION 'invalid_season_slug' USING ERRCODE = '22023';
    END IF;

    IF v_season_id IS NOT NULL THEN
      UPDATE famo_seasonal.seasons
      SET slug = v_slug,
          theme_preset = COALESCE(NULLIF(p_input->>'theme_preset', ''), theme_preset),
          title_en = COALESCE(NULLIF(btrim(p_input->>'title_en'), ''), title_en),
          title_ar = COALESCE(NULLIF(btrim(p_input->>'title_ar'), ''), title_ar),
          subtitle_en = COALESCE(p_input->>'subtitle_en', subtitle_en),
          subtitle_ar = COALESCE(p_input->>'subtitle_ar', subtitle_ar),
          status = COALESCE(NULLIF(p_input->>'status', ''), status),
          starts_on = COALESCE((p_input->>'starts_on')::date, starts_on),
          days_count = GREATEST(1, LEAST(31, COALESCE((p_input->>'days_count')::integer, days_count))),
          timezone = COALESCE(NULLIF(btrim(p_input->>'timezone'), ''), timezone),
          claim_deadline_days = GREATEST(1, LEAST(90, COALESCE((p_input->>'claim_deadline_days')::integer, claim_deadline_days))),
          premium_price_coins = GREATEST(100, COALESCE((p_input->>'premium_price_coins')::integer, premium_price_coins)),
          max_premium_cards_per_user = GREATEST(1, LEAST(100, COALESCE((p_input->>'max_premium_cards_per_user')::integer, max_premium_cards_per_user))),
          loyalty_enabled = COALESCE((p_input->>'loyalty_enabled')::boolean, loyalty_enabled),
          loyalty_min_activity_days = GREATEST(0, COALESCE((p_input->>'loyalty_min_activity_days')::integer, loyalty_min_activity_days)),
          loyalty_max_gems_budget = GREATEST(0, COALESCE((p_input->>'loyalty_max_gems_budget')::bigint, loyalty_max_gems_budget)),
          premium_max_coins_budget = GREATEST(0, COALESCE((p_input->>'premium_max_coins_budget')::bigint, premium_max_coins_budget)),
          symbols_config = COALESCE(p_input->'symbols_config', symbols_config),
          instant_win_config = COALESCE(p_input->'instant_win_config', instant_win_config),
          prize_pool_deck = COALESCE(p_input->'prize_pool_deck', prize_pool_deck),
          revision = revision + 1,
          updated_by = v_uid,
          updated_at = now()
      WHERE id = v_season_id
      RETURNING * INTO v_season;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
      END IF;
    ELSE
      INSERT INTO famo_seasonal.seasons (
        slug, theme_preset, title_en, title_ar, subtitle_en, subtitle_ar,
        status, starts_on, days_count, timezone, claim_deadline_days,
        premium_price_coins, max_premium_cards_per_user,
        loyalty_enabled, loyalty_min_activity_days, loyalty_max_gems_budget,
        premium_max_coins_budget, symbols_config, instant_win_config, prize_pool_deck,
        created_by, updated_by
      )
      VALUES (
        v_slug,
        COALESCE(NULLIF(p_input->>'theme_preset', ''), 'winter_advent'),
        COALESCE(NULLIF(btrim(p_input->>'title_en'), ''), 'FAMO Seasonal Calendar'),
        COALESCE(NULLIF(btrim(p_input->>'title_ar'), ''), 'نتيجة FAMO الموسمية'),
        COALESCE(p_input->>'subtitle_en', ''),
        COALESCE(p_input->>'subtitle_ar', ''),
        COALESCE(NULLIF(p_input->>'status', ''), 'draft'),
        COALESCE((p_input->>'starts_on')::date, current_date),
        GREATEST(1, LEAST(31, COALESCE((p_input->>'days_count')::integer, 24))),
        COALESCE(NULLIF(btrim(p_input->>'timezone'), ''), 'Europe/Oslo'),
        GREATEST(1, LEAST(90, COALESCE((p_input->>'claim_deadline_days')::integer, 14))),
        GREATEST(100, COALESCE((p_input->>'premium_price_coins')::integer, 2500)),
        GREATEST(1, LEAST(100, COALESCE((p_input->>'max_premium_cards_per_user')::integer, 10))),
        COALESCE((p_input->>'loyalty_enabled')::boolean, true),
        GREATEST(0, COALESCE((p_input->>'loyalty_min_activity_days')::integer, 0)),
        GREATEST(0, COALESCE((p_input->>'loyalty_max_gems_budget')::bigint, 1000000)),
        GREATEST(0, COALESCE((p_input->>'premium_max_coins_budget')::bigint, 25000000)),
        COALESCE(p_input->'symbols_config', '[]'::jsonb),
        COALESCE(p_input->'instant_win_config', '{}'::jsonb),
        COALESCE(p_input->'prize_pool_deck', '{"premium":[],"loyalty_free":[]}'::jsonb),
        v_uid,
        v_uid
      )
      RETURNING * INTO v_season;
    END IF;

    RETURN jsonb_build_object('success', true, 'season', to_jsonb(v_season));

  ELSIF v_op = 'toggle_status' THEN
    v_season_id := (p_input->>'id')::uuid;
    UPDATE famo_seasonal.seasons
    SET status = p_input->>'status',
        revision = revision + 1,
        updated_by = v_uid,
        updated_at = now()
    WHERE id = v_season_id
    RETURNING * INTO v_season;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object('success', true, 'season', to_jsonb(v_season));

  ELSIF v_op = 'economics_detail' THEN
    v_season_id := (p_input->>'id')::uuid;
    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_season_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
    END IF;

    FOR v_rec IN
      SELECT pp.id, pp.card_tier, pp.win_kind, pp.day_number, pp.symbol_key,
             pp.coins_awarded, pp.gems_awarded, pp.vip_tier_awarded, pp.vip_days_awarded, pp.created_at,
             COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS user_name,
             p.profile_id AS user_profile_id
      FROM famo_seasonal.prize_payouts pp
      LEFT JOIN public.profiles p ON p.id = pp.user_id
      WHERE pp.season_id = v_season_id
      ORDER BY pp.created_at DESC
      LIMIT 40
    LOOP
      v_payouts_arr := v_payouts_arr || jsonb_build_array(to_jsonb(v_rec));
    END LOOP;

    FOR v_rec IN
      SELECT gc.id, gc.code, gc.dedication_to, gc.gift_message, gc.price_coins_paid,
             gc.status, gc.created_at, gc.redeemed_at, gc.expires_at,
             COALESCE(NULLIF(btrim(pb.name), ''), 'User #' || pb.profile_id::text) AS buyer_name,
             pb.profile_id AS buyer_profile_id,
             COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || pr.profile_id::text) AS redeemer_name,
             pr.profile_id AS redeemer_profile_id
      FROM famo_seasonal.gift_codes gc
      LEFT JOIN public.profiles pb ON pb.id = gc.purchased_by_user_id
      LEFT JOIN public.profiles pr ON pr.id = gc.redeemed_by_user_id
      WHERE gc.season_id = v_season_id
      ORDER BY gc.created_at DESC
      LIMIT 40
    LOOP
      v_codes_arr := v_codes_arr || jsonb_build_array(to_jsonb(v_rec));
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'recent_payouts', v_payouts_arr,
      'recent_gift_codes', v_codes_arr
    );

  ELSIF v_op = 'revoke_gift_code' THEN
    SELECT gc.* INTO v_code
    FROM famo_seasonal.gift_codes gc
    WHERE gc.id = (p_input->>'gift_code_id')::uuid
    FOR UPDATE;

    IF NOT FOUND OR v_code.status <> 'active' THEN
      RAISE EXCEPTION 'gift_code_not_active' USING ERRCODE = '22023';
    END IF;

    UPDATE famo_seasonal.gift_codes
    SET status = 'revoked'
    WHERE id = v_code.id;

    IF v_refund AND v_code.price_coins_paid > 0 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_code.purchased_by_user_id, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      UPDATE public.wallets
      SET coins = coins + v_code.price_coins_paid, updated_at = now()
      WHERE user_id = v_code.purchased_by_user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_code.purchased_by_user_id,
        'seasonal_gift_code_refund',
        v_code.price_coins_paid,
        0,
        'Refunded revoked seasonal gift code ' || v_code.code,
        jsonb_build_object('gift_code_id', v_code.id, 'code', v_code.code, 'revoked_by', v_uid)
      );
    END IF;

    RETURN jsonb_build_object('success', true, 'refunded', v_refund);
  ELSE
    RAISE EXCEPTION 'unsupported_admin_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.seasonal_calendar_read(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seasonal_calendar_read(text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.seasonal_calendar_action(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seasonal_calendar_action(text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.seasonal_calendar_admin(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seasonal_calendar_admin(text, jsonb) TO authenticated;

-- 6. Seed Season 1: FAMO Winter Advent 2026 (24 Days, Active Early-Bird)
--    Seed Season 2: FAMO Ramadan Lanterns (30 Days, Ready-to-Launch Draft Template)
INSERT INTO famo_seasonal.seasons (
  slug, theme_preset, title_en, title_ar, subtitle_en, subtitle_ar,
  status, starts_on, days_count, timezone, claim_deadline_days,
  premium_price_coins, max_premium_cards_per_user,
  loyalty_enabled, loyalty_min_activity_days, loyalty_max_gems_budget,
  premium_max_coins_budget, symbols_config, instant_win_config, prize_pool_deck
)
VALUES (
  'winter-advent-2026',
  'winter_advent',
  'FAMO Winter Advent',
  '24 يوم مفاجآت الشتاء',
  '24 festive scratch windows from Dec 1 to Dec 24 — Two Ways to Win: instant daily corner matches + cumulative seasonal symbol rewards.',
  '24 نافذة خدش شتوية من 1 إلى 24 ديسمبر — طريقتان للفوز: ربح يومي فوري بتطابق 3 زوايا + تجميع الرموز الموسمية لجوائز كبرى.',
  'active',
  DATE '2026-12-01',
  24,
  'Europe/Oslo',
  14,
  2500,
  10,
  true,
  0,
  1000000,
  25000000,
  '[
    {"key":"candy_cane","count_required":3,"label_en":"Candy Cane","label_ar":"عصا الحلوى","premium_coins":1500,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":300},
    {"key":"pine_tree","count_required":4,"label_en":"Winter Pine","label_ar":"شجرة الصنوبر","premium_coins":3000,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":600},
    {"key":"snowflake","count_required":5,"label_en":"Crystal Snowflake","label_ar":"ندفة الثلج","premium_coins":6000,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":1200},
    {"key":"snowman","count_required":6,"label_en":"Festive Snowman","label_ar":"رجل الثلج","premium_coins":12000,"premium_vip_tier":1,"premium_vip_days":3,"loyalty_gems":2500},
    {"key":"golden_bell","count_required":7,"label_en":"Winter Bell","label_ar":"الجرس الذهبي","premium_coins":25000,"premium_vip_tier":1,"premium_vip_days":7,"loyalty_gems":5000},
    {"key":"reindeer","count_required":8,"label_en":"Northern Reindeer","label_ar":"غزال الشمال","premium_coins":50000,"premium_vip_tier":2,"premium_vip_days":10,"loyalty_gems":10000},
    {"key":"bauble","count_required":9,"label_en":"Sparkling Ornament","label_ar":"زينة مضيئة","premium_coins":100000,"premium_vip_tier":2,"premium_vip_days":15,"loyalty_gems":20000},
    {"key":"north_star","count_required":10,"label_en":"Polar Star","label_ar":"نجمة القطب","premium_coins":200000,"premium_vip_tier":3,"premium_vip_days":20,"loyalty_gems":40000},
    {"key":"gift_box","count_required":11,"label_en":"Royal Gift Box","label_ar":"صندوق الهدايا","premium_coins":400000,"premium_vip_tier":3,"premium_vip_days":30,"loyalty_gems":80000},
    {"key":"santa_grand","count_required":12,"label_en":"Grand Winter Crown","label_ar":"التاج الشتوي الكبير","premium_coins":1000000,"premium_vip_tier":4,"premium_vip_days":30,"loyalty_gems":150000}
  ]'::jsonb,
  '{"premium_amounts":[500,1000,2500,5000],"loyalty_amounts":[100,250,500,1000]}'::jsonb,
  '{
    "premium": [
      {"kind":"symbol","symbol_key":"santa_grand","total_slots":2,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"gift_box","total_slots":5,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"north_star","total_slots":10,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"bauble","total_slots":20,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"reindeer","total_slots":40,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"golden_bell","total_slots":80,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"snowman","total_slots":160,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"snowflake","total_slots":300,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"pine_tree","total_slots":600,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"candy_cane","total_slots":1200,"allocated_slots":0},
      {"kind":"instant","instant_amount":5000,"total_slots":150,"allocated_slots":0},
      {"kind":"instant","instant_amount":2500,"total_slots":400,"allocated_slots":0},
      {"kind":"instant","instant_amount":1000,"total_slots":900,"allocated_slots":0},
      {"kind":"instant","instant_amount":500,"total_slots":1800,"allocated_slots":0},
      {"kind":"none","total_slots":4333,"allocated_slots":0}
    ],
    "loyalty_free": [
      {"kind":"symbol","symbol_key":"santa_grand","total_slots":1,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"gift_box","total_slots":2,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"north_star","total_slots":4,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"bauble","total_slots":6,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"reindeer","total_slots":12,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"golden_bell","total_slots":25,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"snowman","total_slots":50,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"snowflake","total_slots":90,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"pine_tree","total_slots":160,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"candy_cane","total_slots":300,"allocated_slots":0},
      {"kind":"instant","instant_amount":1000,"total_slots":40,"allocated_slots":0},
      {"kind":"instant","instant_amount":500,"total_slots":100,"allocated_slots":0},
      {"kind":"instant","instant_amount":250,"total_slots":250,"allocated_slots":0},
      {"kind":"instant","instant_amount":100,"total_slots":600,"allocated_slots":0},
      {"kind":"none","total_slots":8360,"allocated_slots":0}
    ]
  }'::jsonb
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO famo_seasonal.seasons (
  slug, theme_preset, title_en, title_ar, subtitle_en, subtitle_ar,
  status, starts_on, days_count, timezone, claim_deadline_days,
  premium_price_coins, max_premium_cards_per_user,
  loyalty_enabled, loyalty_min_activity_days, loyalty_max_gems_budget,
  premium_max_coins_budget, symbols_config, instant_win_config, prize_pool_deck
)
VALUES (
  'ramadan-lanterns',
  'ramadan_lanterns',
  'FAMO Ramadan Lanterns',
  'فوانيس رمضان',
  '30 blessed nights of crescent surprises — Golden Last-10-Nights glow, Two Ways to Win, shareable gift codes, and Ramadan festive rewards.',
  '30 ليلة من مفاجآت الهلال — إضاءة ذهبية مميزة للعشر الأواخر، طريقتان للفوز، وأكواد هدايا رمضانية للأصدقاء.',
  'draft',
  DATE '2027-02-08',
  30,
  'Europe/Oslo',
  14,
  2500,
  10,
  true,
  0,
  1000000,
  30000000,
  '[
    {"key":"crescent_candle","count_required":3,"label_en":"Hilal Candle","label_ar":"شمعة الهلال","premium_coins":1500,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":300},
    {"key":"eid_gift","count_required":4,"label_en":"Eidiah Pouch","label_ar":"عيدية رمضان","premium_coins":3500,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":700},
    {"key":"tasbih","count_required":5,"label_en":"Emerald Beads","label_ar":"مسبحة زمردية","premium_coins":7000,"premium_vip_tier":0,"premium_vip_days":0,"loyalty_gems":1400},
    {"key":"arabic_dallah","count_required":6,"label_en":"Golden Dallah","label_ar":"دلة الضيافة","premium_coins":15000,"premium_vip_tier":1,"premium_vip_days":3,"loyalty_gems":2800},
    {"key":"palm_dates","count_required":7,"label_en":"Royal Dates","label_ar":"تمر الضيافة","premium_coins":30000,"premium_vip_tier":1,"premium_vip_days":7,"loyalty_gems":5500},
    {"key":"mesaharaty_drum","count_required":8,"label_en":"Night Drum","label_ar":"طبلة المسحراتي","premium_coins":60000,"premium_vip_tier":2,"premium_vip_days":10,"loyalty_gems":11000},
    {"key":"suhoor_star","count_required":9,"label_en":"Dawn Star","label_ar":"نجمة السحور","premium_coins":120000,"premium_vip_tier":2,"premium_vip_days":15,"loyalty_gems":22000},
    {"key":"illuminated_mosque","count_required":10,"label_en":"Illuminated Dome","label_ar":"قبة الأنوار","premium_coins":240000,"premium_vip_tier":3,"premium_vip_days":20,"loyalty_gems":45000},
    {"key":"royal_lantern","count_required":11,"label_en":"Royal Fanous","label_ar":"فانوس ملكي","premium_coins":480000,"premium_vip_tier":3,"premium_vip_days":30,"loyalty_gems":85000},
    {"key":"golden_crescent","count_required":12,"label_en":"Grand Golden Crescent","label_ar":"الهلال الذهبي الكبير","premium_coins":1200000,"premium_vip_tier":4,"premium_vip_days":30,"loyalty_gems":160000}
  ]'::jsonb,
  '{"premium_amounts":[500,1000,2500,5000],"loyalty_amounts":[100,250,500,1000]}'::jsonb,
  '{
    "premium": [
      {"kind":"symbol","symbol_key":"golden_crescent","total_slots":2,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"royal_lantern","total_slots":5,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"illuminated_mosque","total_slots":10,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"suhoor_star","total_slots":20,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"mesaharaty_drum","total_slots":40,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"palm_dates","total_slots":80,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"arabic_dallah","total_slots":160,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"tasbih","total_slots":300,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"eid_gift","total_slots":600,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"crescent_candle","total_slots":1200,"allocated_slots":0},
      {"kind":"instant","instant_amount":5000,"total_slots":180,"allocated_slots":0},
      {"kind":"instant","instant_amount":2500,"total_slots":450,"allocated_slots":0},
      {"kind":"instant","instant_amount":1000,"total_slots":1000,"allocated_slots":0},
      {"kind":"instant","instant_amount":500,"total_slots":2000,"allocated_slots":0},
      {"kind":"none","total_slots":3953,"allocated_slots":0}
    ],
    "loyalty_free": [
      {"kind":"symbol","symbol_key":"golden_crescent","total_slots":1,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"royal_lantern","total_slots":2,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"illuminated_mosque","total_slots":4,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"suhoor_star","total_slots":6,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"mesaharaty_drum","total_slots":12,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"palm_dates","total_slots":25,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"arabic_dallah","total_slots":50,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"tasbih","total_slots":90,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"eid_gift","total_slots":160,"allocated_slots":0},
      {"kind":"symbol","symbol_key":"crescent_candle","total_slots":300,"allocated_slots":0},
      {"kind":"instant","instant_amount":1000,"total_slots":40,"allocated_slots":0},
      {"kind":"instant","instant_amount":500,"total_slots":100,"allocated_slots":0},
      {"kind":"instant","instant_amount":250,"total_slots":250,"allocated_slots":0},
      {"kind":"instant","instant_amount":100,"total_slots":600,"allocated_slots":0},
      {"kind":"none","total_slots":8360,"allocated_slots":0}
    ]
  }'::jsonb
)
ON CONFLICT (slug) DO NOTHING;

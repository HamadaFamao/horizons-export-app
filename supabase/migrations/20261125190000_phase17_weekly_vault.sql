-- Phase 17: FAMO Weekly Vault (خزنة الأسبوع)
-- Safe Hybrid 5+1 weekly community draw with provably-fair SHA-256 commit-reveal,
-- strict legal separation between Free Loyalty Gems (18+ / KYC-governed withdrawal)
-- and Premium/Gifted Coins + VIP Days (including prepaid external gift coupons),
-- automatic pg_cron weekly draw rollover, and admin operations studio.

CREATE SCHEMA IF NOT EXISTS famo_vault;
REVOKE ALL ON SCHEMA famo_vault FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Core tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS famo_vault.config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  title_en text NOT NULL DEFAULT 'FAMO Weekly Vault',
  title_ar text NOT NULL DEFAULT 'خزنة الأسبوع',
  subtitle_en text NOT NULL DEFAULT 'Weekly 5+1 Community Draw — Safe Hybrid Rewards',
  subtitle_ar text NOT NULL DEFAULT 'سحب الأسبوع 5+1 — جوائز مجانية وهجينة آمنة',
  cover_image_url text,
  is_active boolean NOT NULL DEFAULT true,
  draw_weekday integer NOT NULL DEFAULT 5 CHECK (draw_weekday BETWEEN 0 AND 6),
  draw_hour_utc integer NOT NULL DEFAULT 19 CHECK (draw_hour_utc BETWEEN 0 AND 23),
  draw_minute_utc integer NOT NULL DEFAULT 0 CHECK (draw_minute_utc BETWEEN 0 AND 59),
  main_pick_count integer NOT NULL DEFAULT 5 CHECK (main_pick_count = 5),
  main_max_number integer NOT NULL DEFAULT 36 CHECK (main_max_number BETWEEN 20 AND 60),
  star_max_number integer NOT NULL DEFAULT 8 CHECK (star_max_number BETWEEN 4 AND 20),
  premium_ticket_price_coins integer NOT NULL DEFAULT 1000 CHECK (premium_ticket_price_coins BETWEEN 50 AND 1000000),
  max_premium_tickets_per_round integer NOT NULL DEFAULT 5 CHECK (max_premium_tickets_per_round BETWEEN 1 AND 50),
  loyalty_enabled boolean NOT NULL DEFAULT true,
  loyalty_min_activity_days integer NOT NULL DEFAULT 7 CHECK (loyalty_min_activity_days BETWEEN 0 AND 365),
  loyalty_require_kyc boolean NOT NULL DEFAULT false,
  weekly_gems_budget integer NOT NULL DEFAULT 2500000 CHECK (weekly_gems_budget >= 0),
  usd_per_gem_estimate numeric(10,6) NOT NULL DEFAULT 0.000700 CHECK (usd_per_gem_estimate > 0),
  rollover_gems_carryover integer NOT NULL DEFAULT 0 CHECK (rollover_gems_carryover >= 0),
  rollover_coins_carryover integer NOT NULL DEFAULT 0 CHECK (rollover_coins_carryover >= 0),
  tiers_config jsonb NOT NULL DEFAULT '[
    {"key":"tier_1","main_matches":5,"star_match":true,"label_en":"Grand Vault (5+1)","label_ar":"الخزنة الكبرى (5+1)","loyalty_gems":1500000,"premium_coins":1500000,"premium_vip_tier":5,"premium_vip_days":30},
    {"key":"tier_2","main_matches":5,"star_match":false,"label_en":"Royal Key (5+0)","label_ar":"المفتاح الملكي (5+0)","loyalty_gems":400000,"premium_coins":450000,"premium_vip_tier":4,"premium_vip_days":14},
    {"key":"tier_3","main_matches":4,"star_match":true,"label_en":"Golden Safe (4+1)","label_ar":"الخزنة الذهبية (4+1)","loyalty_gems":120000,"premium_coins":150000,"premium_vip_tier":3,"premium_vip_days":7},
    {"key":"tier_4","main_matches":4,"star_match":false,"label_en":"Silver Crest (4+0)","label_ar":"الوسام الفضي (4+0)","loyalty_gems":35000,"premium_coins":45000,"premium_vip_tier":2,"premium_vip_days":3},
    {"key":"tier_5","main_matches":3,"star_match":true,"label_en":"Bronze Spark (3+1)","label_ar":"الشرارة البرونزية (3+1)","loyalty_gems":10000,"premium_coins":12000,"premium_vip_tier":1,"premium_vip_days":2},
    {"key":"tier_6","main_matches":2,"star_match":true,"label_en":"Lucky Key (2+1)","label_ar":"مفتاح الحظ (2+1)","loyalty_gems":2000,"premium_coins":2500,"premium_vip_tier":1,"premium_vip_days":1}
  ]'::jsonb,
  rules_en text NOT NULL DEFAULT 'Two compliant reward tracks: (1) Free Loyalty Entry (0 Coins, 1 per round, 18+, eligible active accounts, staff excluded) unlocks Gems backed by the official weekly reserve (cash-out subject to FAMO KYC policy). (2) Premium Coins Entry & Prepaid External Gift Coupons award in-app Coins + VIP Days only, never Gems or cash value.',
  rules_ar text NOT NULL DEFAULT 'مساران متوافقان نظامياً: (1) دخول الولاء المجاني (0 كوينز، تذكرة أسبوعية، 18+ للحسابات المؤهلة مع استبعاد فريق العمل) يمنح جواهر مدعومة بميزانية الأسبوع الرسمية (السحب يخضع لسياسة التحقق KYC). (2) التذكرة المميزة وكوبونات الهدايا مسبقة الدفع تمنح كوينز وأيام VIP داخل المنصة فقط دون جواهر أو مقابل نقدي.',
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO famo_vault.config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS famo_vault.rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_number integer NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked', 'drawn', 'cancelled')),
  opens_at timestamptz NOT NULL DEFAULT now(),
  draw_at timestamptz NOT NULL,
  drawn_at timestamptz,
  main_max_number integer NOT NULL DEFAULT 36,
  star_max_number integer NOT NULL DEFAULT 8,
  premium_price_coins integer NOT NULL DEFAULT 1000,
  gems_pool_allocated integer NOT NULL DEFAULT 2500000,
  gems_rollover_in integer NOT NULL DEFAULT 0,
  coins_rollover_in integer NOT NULL DEFAULT 0,
  commit_hash text NOT NULL,
  server_seed text NOT NULL,
  revealed_seed text,
  winning_main integer[],
  winning_star integer,
  loyalty_entries_count integer NOT NULL DEFAULT 0,
  premium_entries_count integer NOT NULL DEFAULT 0,
  coins_collected integer NOT NULL DEFAULT 0,
  gems_paid integer NOT NULL DEFAULT 0,
  coins_paid integer NOT NULL DEFAULT 0,
  vip_days_paid integer NOT NULL DEFAULT 0,
  winners_count integer NOT NULL DEFAULT 0,
  settled_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS famo_vault_one_open_round_idx
  ON famo_vault.rounds ((1))
  WHERE status IN ('open', 'locked');

CREATE INDEX IF NOT EXISTS famo_vault_rounds_status_draw_idx
  ON famo_vault.rounds (status, draw_at DESC);

CREATE TABLE IF NOT EXISTS famo_vault.gift_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid REFERENCES famo_vault.rounds(id) ON DELETE SET NULL,
  code text NOT NULL UNIQUE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dedication_to text,
  gift_message text,
  price_coins_paid integer NOT NULL CHECK (price_coins_paid > 0),
  status text NOT NULL DEFAULT 'unclaimed' CHECK (status IN ('unclaimed', 'claimed', 'revoked', 'expired')),
  claimed_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_entry_id uuid,
  claimed_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS famo_vault_gift_codes_sender_idx
  ON famo_vault.gift_codes (sender_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS famo_vault.entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES famo_vault.rounds(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_tier text NOT NULL CHECK (entry_tier IN ('loyalty_free', 'premium', 'gifted')),
  serial_code text NOT NULL UNIQUE,
  picked_main integer[] NOT NULL,
  picked_star integer NOT NULL,
  price_coins_paid integer NOT NULL DEFAULT 0 CHECK (price_coins_paid >= 0),
  sender_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dedication_to text,
  gift_message text,
  gift_code_id uuid REFERENCES famo_vault.gift_codes(id) ON DELETE SET NULL,
  matched_main integer[] NOT NULL DEFAULT '{}',
  matched_main_count integer NOT NULL DEFAULT 0,
  matched_star boolean NOT NULL DEFAULT false,
  matched_tier_key text,
  matched_tier_label_en text,
  matched_tier_label_ar text,
  coins_won integer NOT NULL DEFAULT 0 CHECK (coins_won >= 0),
  gems_won integer NOT NULL DEFAULT 0 CHECK (gems_won >= 0),
  vip_tier_won integer,
  vip_days_won integer NOT NULL DEFAULT 0 CHECK (vip_days_won >= 0),
  is_settled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT famo_vault_safe_hybrid_entry_payout_chk CHECK (
    (entry_tier = 'loyalty_free' AND coins_won = 0)
    OR (entry_tier IN ('premium', 'gifted') AND gems_won = 0)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS famo_vault_one_loyalty_per_round_idx
  ON famo_vault.entries (round_id, owner_user_id)
  WHERE entry_tier = 'loyalty_free';

CREATE INDEX IF NOT EXISTS famo_vault_entries_round_owner_idx
  ON famo_vault.entries (round_id, owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS famo_vault_entries_owner_idx
  ON famo_vault.entries (owner_user_id, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'famo_vault_gift_codes_claimed_entry_fk'
  ) THEN
    ALTER TABLE famo_vault.gift_codes
      ADD CONSTRAINT famo_vault_gift_codes_claimed_entry_fk
      FOREIGN KEY (claimed_entry_id) REFERENCES famo_vault.entries(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS famo_vault.prize_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES famo_vault.rounds(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL UNIQUE REFERENCES famo_vault.entries(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_tier text NOT NULL CHECK (entry_tier IN ('loyalty_free', 'premium', 'gifted')),
  matched_tier_key text NOT NULL,
  coins_awarded integer NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  gems_awarded integer NOT NULL DEFAULT 0 CHECK (gems_awarded >= 0),
  vip_tier_awarded integer,
  vip_days_awarded integer NOT NULL DEFAULT 0 CHECK (vip_days_awarded >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT famo_vault_safe_hybrid_payout_chk CHECK (
    (entry_tier = 'loyalty_free' AND coins_awarded = 0)
    OR (entry_tier IN ('premium', 'gifted') AND gems_awarded = 0)
  )
);

CREATE INDEX IF NOT EXISTS famo_vault_payouts_round_idx
  ON famo_vault.prize_payouts (round_id, created_at DESC);

REVOKE ALL ON ALL TABLES IN SCHEMA famo_vault FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Internal fairness, schedule, validation & settlement helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION famo_vault.random_alnum(p_len integer DEFAULT 8)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(GREATEST(p_len, 1));
  v_out text := '';
  v_i integer;
  v_idx integer;
BEGIN
  FOR v_i IN 0..(GREATEST(p_len, 1) - 1) LOOP
    v_idx := (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1;
    v_out := v_out || substr(v_alphabet, v_idx, 1);
  END LOOP;
  RETURN v_out;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.next_draw_timestamp(
  p_weekday integer,
  p_hour integer,
  p_minute integer,
  p_from timestamptz DEFAULT now()
)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SET search_path TO 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_utc_base timestamp := date_trunc('day', p_from AT TIME ZONE 'UTC');
  v_d integer;
  v_candidate timestamptz;
BEGIN
  FOR v_d IN 0..14 LOOP
    v_candidate := (v_utc_base + make_interval(days => v_d, hours => p_hour, mins => p_minute)) AT TIME ZONE 'UTC';
    IF EXTRACT(DOW FROM (v_candidate AT TIME ZONE 'UTC'))::integer = p_weekday
       AND v_candidate > (p_from + interval '30 minutes') THEN
      RETURN v_candidate;
    END IF;
  END LOOP;
  RETURN (v_utc_base + make_interval(days => 7, hours => p_hour, mins => p_minute)) AT TIME ZONE 'UTC';
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.validate_pick(
  p_main integer[],
  p_star integer,
  p_main_max integer,
  p_star_max integer
)
RETURNS TABLE(sorted_main integer[], clean_star integer)
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_count integer;
  v_distinct integer;
  v_min integer;
  v_max integer;
  v_sorted integer[];
BEGIN
  IF p_main IS NULL OR array_length(p_main, 1) <> 5 THEN
    RAISE EXCEPTION 'invalid_main_pick_count' USING ERRCODE = '22023';
  END IF;

  SELECT
    count(*),
    count(DISTINCT x),
    min(x),
    max(x),
    array_agg(x ORDER BY x)
  INTO v_count, v_distinct, v_min, v_max, v_sorted
  FROM unnest(p_main) AS x;

  IF v_count <> 5 OR v_distinct <> 5 OR v_min < 1 OR v_max > p_main_max THEN
    RAISE EXCEPTION 'invalid_main_pick_range' USING ERRCODE = '22023';
  END IF;

  IF p_star IS NULL OR p_star < 1 OR p_star > p_star_max THEN
    RAISE EXCEPTION 'invalid_star_pick_range' USING ERRCODE = '22023';
  END IF;

  sorted_main := v_sorted;
  clean_star := p_star;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.derive_draw_numbers(
  p_server_seed text,
  p_round_number integer,
  p_main_max integer DEFAULT 36,
  p_star_max integer DEFAULT 8
)
RETURNS TABLE(winning_main integer[], winning_star integer)
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_pool integer[];
  v_picked integer[] := ARRAY[]::integer[];
  v_slot integer;
  v_hash bytea;
  v_val bigint;
  v_idx integer;
  v_chosen integer;
  v_star integer;
BEGIN
  SELECT array_agg(g ORDER BY g)
  INTO v_pool
  FROM generate_series(1, p_main_max) AS g;

  FOR v_slot IN 1..5 LOOP
    v_hash := extensions.digest(
      convert_to(p_server_seed || ':round:' || p_round_number::text || ':slot:' || v_slot::text, 'UTF8'),
      'sha256'
    );
    v_val :=
      (get_byte(v_hash, 0)::bigint * 16777216) +
      (get_byte(v_hash, 1)::bigint * 65536) +
      (get_byte(v_hash, 2)::bigint * 256) +
      get_byte(v_hash, 3)::bigint;

    v_idx := (v_val % array_length(v_pool, 1))::integer + 1;
    v_chosen := v_pool[v_idx];
    v_picked := array_append(v_picked, v_chosen);

    SELECT COALESCE(array_agg(x ORDER BY x), ARRAY[]::integer[])
    INTO v_pool
    FROM unnest(v_pool) AS x
    WHERE x <> v_chosen;
  END LOOP;

  SELECT array_agg(x ORDER BY x) INTO winning_main FROM unnest(v_picked) AS x;

  v_hash := extensions.digest(
    convert_to(p_server_seed || ':round:' || p_round_number::text || ':star', 'UTF8'),
    'sha256'
  );
  v_val :=
    (get_byte(v_hash, 0)::bigint * 16777216) +
    (get_byte(v_hash, 1)::bigint * 65536) +
    (get_byte(v_hash, 2)::bigint * 256) +
    get_byte(v_hash, 3)::bigint;

  v_star := (v_val % p_star_max)::integer + 1;
  winning_star := v_star;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.ensure_open_round()
RETURNS famo_vault.rounds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_cfg famo_vault.config%ROWTYPE;
  v_round famo_vault.rounds%ROWTYPE;
  v_next_num integer;
  v_seed text;
  v_commit text;
  v_draw_at timestamptz;
BEGIN
  SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1 FOR UPDATE;

  SELECT r.* INTO v_round
  FROM famo_vault.rounds r
  WHERE r.status IN ('open', 'locked')
  ORDER BY r.round_number DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    RETURN v_round;
  END IF;

  IF NOT COALESCE(v_cfg.is_active, true) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(MAX(round_number), 0) + 1
  INTO v_next_num
  FROM famo_vault.rounds;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');
  v_draw_at := famo_vault.next_draw_timestamp(v_cfg.draw_weekday, v_cfg.draw_hour_utc, v_cfg.draw_minute_utc, now());

  INSERT INTO famo_vault.rounds (
    round_number, status, opens_at, draw_at,
    main_max_number, star_max_number, premium_price_coins,
    gems_pool_allocated, gems_rollover_in, coins_rollover_in,
    commit_hash, server_seed
  )
  VALUES (
    v_next_num, 'open', now(), v_draw_at,
    v_cfg.main_max_number, v_cfg.star_max_number, v_cfg.premium_ticket_price_coins,
    v_cfg.weekly_gems_budget, v_cfg.rollover_gems_carryover, v_cfg.rollover_coins_carryover,
    v_commit, v_seed
  )
  RETURNING * INTO v_round;

  UPDATE famo_vault.config
  SET rollover_gems_carryover = 0,
      rollover_coins_carryover = 0,
      updated_at = now()
  WHERE id = 1;

  RETURN v_round;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.settle_round_internal(
  p_round_id uuid,
  p_settled_by uuid DEFAULT NULL,
  p_open_next boolean DEFAULT true
)
RETURNS famo_vault.rounds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'famo_private', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_cfg famo_vault.config%ROWTYPE;
  v_round famo_vault.rounds%ROWTYPE;
  v_win_main integer[];
  v_win_star integer;
  v_entry famo_vault.entries%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_matched_main integer[];
  v_matched_count integer;
  v_matched_star boolean;
  v_tier jsonb;
  v_tier_key text;
  v_tier_label_en text;
  v_tier_label_ar text;
  v_coins_win integer;
  v_gems_win integer;
  v_vip_tier integer;
  v_vip_days integer;
  v_gems_cap integer;
  v_gems_used integer := 0;
  v_total_coins integer := 0;
  v_total_vip_days integer := 0;
  v_winners integer := 0;
  v_has_grand_winner boolean := false;
  v_rollover_gems integer := 0;
  v_rollover_coins integer := 0;
  v_tier1_rec jsonb;
BEGIN
  SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1 FOR UPDATE;

  SELECT * INTO v_round
  FROM famo_vault.rounds
  WHERE id = p_round_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'round_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_round.status NOT IN ('open', 'locked') THEN
    RETURN v_round;
  END IF;

  SELECT d.winning_main, d.winning_star
  INTO v_win_main, v_win_star
  FROM famo_vault.derive_draw_numbers(
    v_round.server_seed,
    v_round.round_number,
    v_round.main_max_number,
    v_round.star_max_number
  ) AS d;

  v_gems_cap := COALESCE(v_round.gems_pool_allocated, 0) + COALESCE(v_round.gems_rollover_in, 0);

  FOR v_entry IN
    SELECT *
    FROM famo_vault.entries e
    WHERE e.round_id = v_round.id
      AND e.is_settled = false
    ORDER BY e.created_at ASC
    FOR UPDATE
  LOOP
    SELECT COALESCE(array_agg(x ORDER BY x), ARRAY[]::integer[])
    INTO v_matched_main
    FROM unnest(v_entry.picked_main) AS x
    WHERE x = ANY(v_win_main);

    v_matched_count := COALESCE(array_length(v_matched_main, 1), 0);
    v_matched_star := (v_entry.picked_star = v_win_star);

    SELECT elem INTO v_tier
    FROM jsonb_array_elements(v_cfg.tiers_config) AS elem
    WHERE (elem->>'main_matches')::integer = v_matched_count
      AND COALESCE((elem->>'star_match')::boolean, false) = v_matched_star
    LIMIT 1;

    v_tier_key := NULL;
    v_tier_label_en := NULL;
    v_tier_label_ar := NULL;
    v_coins_win := 0;
    v_gems_win := 0;
    v_vip_tier := NULL;
    v_vip_days := 0;

    IF v_tier IS NOT NULL THEN
      v_tier_key := v_tier->>'key';
      v_tier_label_en := v_tier->>'label_en';
      v_tier_label_ar := v_tier->>'label_ar';

      IF v_tier_key = 'tier_1' THEN
        v_has_grand_winner := true;
      END IF;

      IF v_entry.entry_tier = 'loyalty_free' THEN
        -- Safe Hybrid Loyalty Track: Gems ONLY, capped by active round budget + rollover
        v_gems_win := LEAST(
          GREATEST(COALESCE((v_tier->>'loyalty_gems')::integer, 0), 0),
          GREATEST(v_gems_cap - v_gems_used, 0)
        );
        v_coins_win := 0;
        v_vip_tier := NULL;
        v_vip_days := 0;
      ELSE
        -- Safe Hybrid Premium / Gifted Track: Coins + VIP Days ONLY, NEVER Gems
        v_coins_win := GREATEST(COALESCE((v_tier->>'premium_coins')::integer, 0), 0);
        IF v_tier_key = 'tier_1' AND COALESCE(v_round.coins_rollover_in, 0) > 0 THEN
          v_coins_win := v_coins_win + v_round.coins_rollover_in;
        END IF;
        v_vip_tier := NULLIF(COALESCE((v_tier->>'premium_vip_tier')::integer, 0), 0);
        v_vip_days := GREATEST(COALESCE((v_tier->>'premium_vip_days')::integer, 0), 0);
        v_gems_win := 0;
      END IF;
    END IF;

    UPDATE famo_vault.entries
    SET matched_main = v_matched_main,
        matched_main_count = v_matched_count,
        matched_star = v_matched_star,
        matched_tier_key = v_tier_key,
        matched_tier_label_en = v_tier_label_en,
        matched_tier_label_ar = v_tier_label_ar,
        coins_won = v_coins_win,
        gems_won = v_gems_win,
        vip_tier_won = v_vip_tier,
        vip_days_won = v_vip_days,
        is_settled = true,
        updated_at = now()
    WHERE id = v_entry.id;

    IF v_coins_win > 0 OR v_gems_win > 0 OR v_vip_days > 0 THEN
      v_winners := v_winners + 1;
      v_gems_used := v_gems_used + v_gems_win;
      v_total_coins := v_total_coins + v_coins_win;
      v_total_vip_days := v_total_vip_days + v_vip_days;

      INSERT INTO famo_vault.prize_payouts (
        round_id, entry_id, user_id, entry_tier, matched_tier_key,
        coins_awarded, gems_awarded, vip_tier_awarded, vip_days_awarded
      )
      VALUES (
        v_round.id, v_entry.id, v_entry.owner_user_id, v_entry.entry_tier, v_tier_key,
        v_coins_win, v_gems_win, v_vip_tier, v_vip_days
      );

      IF v_coins_win > 0 OR v_gems_win > 0 THEN
        INSERT INTO public.wallets (user_id, coins, gems, level, xp)
        VALUES (v_entry.owner_user_id, 0, 0, 1, 0)
        ON CONFLICT (user_id) DO NOTHING;

        SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_entry.owner_user_id FOR UPDATE;

        UPDATE public.wallets
        SET coins = coins + v_coins_win,
            gems = gems + v_gems_win,
            updated_at = now()
        WHERE user_id = v_entry.owner_user_id;

        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
        VALUES (
          v_entry.owner_user_id,
          CASE WHEN v_entry.entry_tier = 'loyalty_free' THEN 'weekly_vault_loyalty_gems_reward' ELSE 'weekly_vault_premium_coins_reward' END,
          v_coins_win,
          v_gems_win,
          'FAMO Weekly Vault Round #' || v_round.round_number::text || ' — ' || COALESCE(v_tier_label_en, v_tier_key),
          jsonb_build_object(
            'round_id', v_round.id,
            'round_number', v_round.round_number,
            'entry_id', v_entry.id,
            'entry_tier', v_entry.entry_tier,
            'matched_tier_key', v_tier_key,
            'vip_tier', v_vip_tier,
            'vip_days', v_vip_days
          )
        );
      END IF;

      IF v_entry.entry_tier IN ('premium', 'gifted') AND v_vip_days > 0 AND v_vip_tier BETWEEN 1 AND 5 THEN
        PERFORM famo_private.apply_vip_entitlement(
          v_entry.owner_user_id,
          v_vip_tier,
          v_vip_days,
          'weekly-vault-round-' || v_round.round_number::text,
          'weekly_vault:' || v_entry.id::text
        );
      END IF;

      PERFORM famo_private.send_official_system_notification(
        NULL,
        v_entry.owner_user_id,
        'admin_system',
        'weekly_vault',
        'FAMO Weekly Vault Winner!',
        'Congratulations! Your ticket ' || v_entry.serial_code || ' matched ' || COALESCE(v_tier_label_en, v_tier_key) || ' in Round #' || v_round.round_number::text || '.'
      );
    END IF;
  END LOOP;

  -- Controlled carryover if Grand Vault (tier_1) had no winner in this round
  IF NOT v_has_grand_winner THEN
    SELECT elem INTO v_tier1_rec
    FROM jsonb_array_elements(v_cfg.tiers_config) AS elem
    WHERE elem->>'key' = 'tier_1'
    LIMIT 1;

    v_rollover_gems := LEAST(
      v_cfg.weekly_gems_budget,
      GREATEST(0, FLOOR(COALESCE((v_tier1_rec->>'loyalty_gems')::numeric, 0) * 0.15)::integer)
    );
    v_rollover_coins := LEAST(
      1500000,
      GREATEST(0, COALESCE(v_round.coins_rollover_in, 0) + FLOOR(COALESCE((v_tier1_rec->>'premium_coins')::numeric, 0) * 0.10)::integer)
    );
  END IF;

  UPDATE famo_vault.config
  SET rollover_gems_carryover = v_rollover_gems,
      rollover_coins_carryover = v_rollover_coins,
      updated_at = now()
  WHERE id = 1;

  UPDATE famo_vault.rounds
  SET status = 'drawn',
      drawn_at = now(),
      revealed_seed = v_round.server_seed,
      winning_main = v_win_main,
      winning_star = v_win_star,
      gems_paid = v_gems_used,
      coins_paid = v_total_coins,
      vip_days_paid = v_total_vip_days,
      winners_count = v_winners,
      settled_by = p_settled_by,
      updated_at = now()
  WHERE id = v_round.id
  RETURNING * INTO v_round;

  IF p_open_next AND COALESCE(v_cfg.is_active, true) THEN
    PERFORM famo_vault.ensure_open_round();
  END IF;

  RETURN v_round;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.auto_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_round record;
  v_settled integer := 0;
  v_expired integer := 0;
BEGIN
  FOR v_round IN
    SELECT id
    FROM famo_vault.rounds
    WHERE status IN ('open', 'locked')
      AND draw_at <= now()
    ORDER BY round_number ASC
  LOOP
    PERFORM famo_vault.settle_round_internal(v_round.id, NULL, true);
    v_settled := v_settled + 1;
  END LOOP;

  UPDATE famo_vault.gift_codes
  SET status = 'expired'
  WHERE status = 'unclaimed'
    AND expires_at <= now();
  GET DIAGNOSTICS v_expired = ROW_COUNT;

  PERFORM famo_vault.ensure_open_round();

  RETURN jsonb_build_object(
    'settled_rounds', v_settled,
    'expired_gift_codes', v_expired
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_vault.sanitize_entry(
  p_e famo_vault.entries,
  p_sender_name text DEFAULT NULL,
  p_sender_pid bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $function$
  SELECT jsonb_build_object(
    'id', p_e.id,
    'round_id', p_e.round_id,
    'entry_tier', p_e.entry_tier,
    'serial_code', p_e.serial_code,
    'picked_main', p_e.picked_main,
    'picked_star', p_e.picked_star,
    'price_coins_paid', p_e.price_coins_paid,
    'sender_name', p_sender_name,
    'sender_profile_id', p_sender_pid,
    'dedication_to', p_e.dedication_to,
    'gift_message', p_e.gift_message,
    'matched_main', p_e.matched_main,
    'matched_main_count', p_e.matched_main_count,
    'matched_star', p_e.matched_star,
    'matched_tier_key', p_e.matched_tier_key,
    'matched_tier_label_en', p_e.matched_tier_label_en,
    'matched_tier_label_ar', p_e.matched_tier_label_ar,
    'coins_won', p_e.coins_won,
    'gems_won', p_e.gems_won,
    'vip_tier_won', p_e.vip_tier_won,
    'vip_days_won', p_e.vip_days_won,
    'is_settled', p_e.is_settled,
    'created_at', p_e.created_at
  );
$function$;

-- ---------------------------------------------------------------------------
-- 3. Public Read RPC (anon + authenticated)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.weekly_vault_read(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'staff_fairness_lab', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, 'overview'));
  v_cfg famo_vault.config%ROWTYPE;
  v_active famo_vault.rounds%ROWTYPE;
  v_has_active boolean := false;
  v_is_staff boolean := false;
  v_prof_age integer;
  v_prof_verified boolean := false;
  v_prof_created timestamptz;
  v_is_kyc boolean := false;
  v_acct_days integer := 0;
  v_has_loyalty boolean := false;
  v_premium_count integer := 0;
  v_loyalty_reason text := NULL;
  v_wallet_coins integer := 0;
  v_wallet_gems integer := 0;
  v_code text;
  v_gift_row record;
  v_recent_rounds jsonb;
  v_my_entries jsonb;
  v_my_gifts jsonb;
  v_recent_winners jsonb;
BEGIN
  IF v_op = 'preview_gift_code' THEN
    v_code := upper(regexp_replace(btrim(COALESCE(p_input->>'code', '')), '\s+', '', 'g'));
    IF v_code = '' THEN
      RETURN jsonb_build_object('found', false, 'valid', false);
    END IF;

    SELECT
      g.*,
      COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS sender_name,
      p.profile_id AS sender_profile_id,
      p.avatar_url AS sender_avatar_url,
      r.round_number
    INTO v_gift_row
    FROM famo_vault.gift_codes g
    LEFT JOIN public.profiles p ON p.id = g.sender_user_id
    LEFT JOIN famo_vault.rounds r ON r.id = g.round_id
    WHERE g.code = v_code
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('found', false, 'valid', false, 'code', v_code);
    END IF;

    RETURN jsonb_build_object(
      'found', true,
      'valid', (v_gift_row.status = 'unclaimed' AND v_gift_row.expires_at > now()),
      'status', CASE
        WHEN v_gift_row.status = 'unclaimed' AND v_gift_row.expires_at <= now() THEN 'expired'
        ELSE v_gift_row.status
      END,
      'code', v_gift_row.code,
      'sender_name', v_gift_row.sender_name,
      'sender_profile_id', v_gift_row.sender_profile_id,
      'sender_avatar_url', v_gift_row.sender_avatar_url,
      'dedication_to', v_gift_row.dedication_to,
      'gift_message', v_gift_row.gift_message,
      'expires_at', v_gift_row.expires_at,
      'round_number', v_gift_row.round_number,
      'prize_mode', 'coins_and_vip_only',
      'is_own_gift', (v_uid IS NOT NULL AND v_gift_row.sender_user_id = v_uid)
    );
  END IF;

  IF v_op <> 'overview' THEN
    RAISE EXCEPTION 'unsupported_read_op' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1;

  SELECT * INTO v_active
  FROM famo_vault.rounds
  WHERE status IN ('open', 'locked')
  ORDER BY round_number DESC
  LIMIT 1;

  IF FOUND THEN
    v_has_active := true;
  ELSIF COALESCE(v_cfg.is_active, true) THEN
    v_active := famo_vault.ensure_open_round();
    v_has_active := (v_active.id IS NOT NULL);
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'round_number', r.round_number,
      'status', r.status,
      'opens_at', r.opens_at,
      'draw_at', r.draw_at,
      'drawn_at', r.drawn_at,
      'main_max_number', r.main_max_number,
      'star_max_number', r.star_max_number,
      'commit_hash', r.commit_hash,
      'revealed_seed', r.revealed_seed,
      'winning_main', r.winning_main,
      'winning_star', r.winning_star,
      'loyalty_entries_count', r.loyalty_entries_count,
      'premium_entries_count', r.premium_entries_count,
      'gems_paid', r.gems_paid,
      'coins_paid', r.coins_paid,
      'vip_days_paid', r.vip_days_paid,
      'winners_count', r.winners_count
    ) ORDER BY r.round_number DESC
  ), '[]'::jsonb)
  INTO v_recent_rounds
  FROM (
    SELECT *
    FROM famo_vault.rounds
    WHERE status = 'drawn'
    ORDER BY round_number DESC
    LIMIT 12
  ) r;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', pp.id,
      'round_number', r.round_number,
      'entry_tier', pp.entry_tier,
      'matched_tier_key', pp.matched_tier_key,
      'matched_tier_label_en', e.matched_tier_label_en,
      'matched_tier_label_ar', e.matched_tier_label_ar,
      'coins_awarded', pp.coins_awarded,
      'gems_awarded', pp.gems_awarded,
      'vip_tier_awarded', pp.vip_tier_awarded,
      'vip_days_awarded', pp.vip_days_awarded,
      'display_name', COALESCE(NULLIF(btrim(p.name), ''), 'User #' || COALESCE(p.profile_id::text, '0')),
      'avatar_url', p.avatar_url,
      'created_at', pp.created_at
    ) ORDER BY pp.created_at DESC
  ), '[]'::jsonb)
  INTO v_recent_winners
  FROM (
    SELECT *
    FROM famo_vault.prize_payouts
    ORDER BY created_at DESC
    LIMIT 15
  ) pp
  JOIN famo_vault.rounds r ON r.id = pp.round_id
  JOIN famo_vault.entries e ON e.id = pp.entry_id
  LEFT JOIN public.profiles p ON p.id = pp.user_id;

  IF v_uid IS NOT NULL THEN
    v_is_staff := COALESCE(staff_fairness_lab.current_staff(v_uid), false);

    SELECT p.age, COALESCE(p.verified, false), p.created_at
    INTO v_prof_age, v_prof_verified, v_prof_created
    FROM public.profiles p
    WHERE p.id = v_uid;

    v_is_kyc := v_prof_verified OR EXISTS (
      SELECT 1 FROM public.kyc_verification_requests k
      WHERE k.requester_user_id = v_uid AND k.status = 'approved'
    );

    v_acct_days := COALESCE(FLOOR(EXTRACT(EPOCH FROM (now() - v_prof_created)) / 86400)::integer, 0);

    SELECT COALESCE(w.coins, 0), COALESCE(w.gems, 0)
    INTO v_wallet_coins, v_wallet_gems
    FROM public.wallets w
    WHERE w.user_id = v_uid;

    IF v_has_active THEN
      SELECT EXISTS (
        SELECT 1 FROM famo_vault.entries e
        WHERE e.round_id = v_active.id AND e.owner_user_id = v_uid AND e.entry_tier = 'loyalty_free'
      ) INTO v_has_loyalty;

      SELECT count(*)::integer
      INTO v_premium_count
      FROM famo_vault.entries e
      WHERE e.round_id = v_active.id AND e.owner_user_id = v_uid AND e.entry_tier = 'premium';
    END IF;

    IF v_is_staff THEN
      v_loyalty_reason := 'staff_loyalty_ineligible';
    ELSIF NOT v_cfg.loyalty_enabled THEN
      v_loyalty_reason := 'loyalty_track_disabled';
    ELSIF v_prof_age IS NOT NULL AND v_prof_age < 18 THEN
      v_loyalty_reason := 'age_restriction_18_plus';
    ELSIF v_prof_age IS NULL AND NOT v_is_kyc THEN
      v_loyalty_reason := 'age_verification_required';
    ELSIF v_acct_days < v_cfg.loyalty_min_activity_days THEN
      v_loyalty_reason := 'loyalty_activity_requirement_unmet';
    ELSIF v_cfg.loyalty_require_kyc AND NOT v_is_kyc THEN
      v_loyalty_reason := 'kyc_verification_required';
    ELSIF v_has_loyalty THEN
      v_loyalty_reason := 'already_entered_loyalty_round';
    END IF;

    SELECT COALESCE(jsonb_agg(
      famo_vault.sanitize_entry(e, sp.name, sp.profile_id)
      ORDER BY e.created_at DESC
    ), '[]'::jsonb)
    INTO v_my_entries
    FROM (
      SELECT *
      FROM famo_vault.entries
      WHERE owner_user_id = v_uid
      ORDER BY created_at DESC
      LIMIT 40
    ) e
    LEFT JOIN public.profiles sp ON sp.id = e.sender_user_id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'code', g.code,
        'status', CASE
          WHEN g.status = 'unclaimed' AND g.expires_at <= now() THEN 'expired'
          ELSE g.status
        END,
        'dedication_to', g.dedication_to,
        'gift_message', g.gift_message,
        'price_coins_paid', g.price_coins_paid,
        'claimed_by_name', cp.name,
        'claimed_by_profile_id', cp.profile_id,
        'claimed_at', g.claimed_at,
        'expires_at', g.expires_at,
        'created_at', g.created_at
      ) ORDER BY g.created_at DESC
    ), '[]'::jsonb)
    INTO v_my_gifts
    FROM (
      SELECT *
      FROM famo_vault.gift_codes
      WHERE sender_user_id = v_uid
      ORDER BY created_at DESC
      LIMIT 25
    ) g
    LEFT JOIN public.profiles cp ON cp.id = g.claimed_by_user_id;
  ELSE
    v_my_entries := '[]'::jsonb;
    v_my_gifts := '[]'::jsonb;
    v_loyalty_reason := 'authentication_required';
  END IF;

  RETURN jsonb_build_object(
    'config', jsonb_build_object(
      'title_en', v_cfg.title_en,
      'title_ar', v_cfg.title_ar,
      'subtitle_en', v_cfg.subtitle_en,
      'subtitle_ar', v_cfg.subtitle_ar,
      'cover_image_url', v_cfg.cover_image_url,
      'is_active', v_cfg.is_active,
      'draw_weekday', v_cfg.draw_weekday,
      'draw_hour_utc', v_cfg.draw_hour_utc,
      'draw_minute_utc', v_cfg.draw_minute_utc,
      'main_pick_count', v_cfg.main_pick_count,
      'main_max_number', v_cfg.main_max_number,
      'star_max_number', v_cfg.star_max_number,
      'premium_ticket_price_coins', v_cfg.premium_ticket_price_coins,
      'max_premium_tickets_per_round', v_cfg.max_premium_tickets_per_round,
      'loyalty_enabled', v_cfg.loyalty_enabled,
      'loyalty_min_activity_days', v_cfg.loyalty_min_activity_days,
      'loyalty_require_kyc', v_cfg.loyalty_require_kyc,
      'weekly_gems_budget', v_cfg.weekly_gems_budget,
      'usd_per_gem_estimate', v_cfg.usd_per_gem_estimate,
      'tiers_config', v_cfg.tiers_config,
      'rules_en', v_cfg.rules_en,
      'rules_ar', v_cfg.rules_ar
    ),
    'active_round', CASE WHEN v_has_active THEN jsonb_build_object(
      'id', v_active.id,
      'round_number', v_active.round_number,
      'status', v_active.status,
      'opens_at', v_active.opens_at,
      'draw_at', v_active.draw_at,
      'main_max_number', v_active.main_max_number,
      'star_max_number', v_active.star_max_number,
      'premium_price_coins', v_active.premium_price_coins,
      'gems_pool_allocated', v_active.gems_pool_allocated,
      'gems_rollover_in', v_active.gems_rollover_in,
      'coins_rollover_in', v_active.coins_rollover_in,
      'commit_hash', v_active.commit_hash,
      'loyalty_entries_count', v_active.loyalty_entries_count,
      'premium_entries_count', v_active.premium_entries_count
    ) ELSE NULL END,
    'recent_rounds', v_recent_rounds,
    'recent_winners', v_recent_winners,
    'my_entries', v_my_entries,
    'my_gift_codes', v_my_gifts,
    'wallet', jsonb_build_object(
      'coins', COALESCE(v_wallet_coins, 0),
      'gems', COALESCE(v_wallet_gems, 0)
    ),
    'eligibility', jsonb_build_object(
      'is_authenticated', (v_uid IS NOT NULL),
      'is_staff', v_is_staff,
      'age', v_prof_age,
      'is_adult', (v_uid IS NOT NULL AND ((v_prof_age IS NOT NULL AND v_prof_age >= 18) OR v_is_kyc)),
      'is_kyc_verified', v_is_kyc,
      'account_age_days', v_acct_days,
      'min_activity_days', v_cfg.loyalty_min_activity_days,
      'has_free_loyalty_entry', v_has_loyalty,
      'premium_count', v_premium_count,
      'max_premium_per_round', v_cfg.max_premium_tickets_per_round,
      'can_enter_loyalty', (v_uid IS NOT NULL AND v_loyalty_reason IS NULL AND v_has_active),
      'loyalty_block_reason', v_loyalty_reason
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.weekly_vault_read(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekly_vault_read(text, jsonb) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Public Action RPC (authenticated only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.weekly_vault_action(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'famo_private', 'staff_fairness_lab', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_cfg famo_vault.config%ROWTYPE;
  v_round famo_vault.rounds%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_gift famo_vault.gift_codes%ROWTYPE;
  v_entry famo_vault.entries%ROWTYPE;
  v_is_staff boolean := false;
  v_prof_age integer;
  v_prof_verified boolean := false;
  v_prof_created timestamptz;
  v_prof_name text;
  v_prof_pid bigint;
  v_is_kyc boolean := false;
  v_main_raw integer[];
  v_star_raw integer;
  v_sorted_main integer[];
  v_clean_star integer;
  v_dedication text := NULLIF(left(btrim(COALESCE(p_input->>'dedication_to', '')), 80), '');
  v_msg text := NULLIF(left(btrim(COALESCE(p_input->>'gift_message', '')), 200), '');
  v_expected_price integer;
  v_premium_count integer;
  v_serial text;
  v_code_str text;
  v_recip_pid bigint;
  v_recip record;
  v_sender record;
  v_coins_after integer;
  v_gems_after integer;
  v_attempts integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  v_is_staff := COALESCE(staff_fairness_lab.current_staff(v_uid), false);

  SELECT
    p.age,
    COALESCE(p.verified, false),
    p.created_at,
    COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text),
    p.profile_id
  INTO v_prof_age, v_prof_verified, v_prof_created, v_prof_name, v_prof_pid
  FROM public.profiles p
  WHERE p.id = v_uid;

  v_is_kyc := v_prof_verified OR EXISTS (
    SELECT 1 FROM public.kyc_verification_requests k
    WHERE k.requester_user_id = v_uid AND k.status = 'approved'
  );

  -- Universal 18+ compliance gate across ALL vault actions
  IF v_prof_age IS NOT NULL AND v_prof_age < 18 THEN
    RAISE EXCEPTION 'age_restriction_18_plus' USING ERRCODE = '42501';
  END IF;
  IF v_prof_age IS NULL AND NOT v_is_kyc THEN
    RAISE EXCEPTION 'age_verification_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1 FOR UPDATE;
  IF NOT COALESCE(v_cfg.is_active, false) THEN
    RAISE EXCEPTION 'vault_not_active' USING ERRCODE = '22023';
  END IF;

  v_round := famo_vault.ensure_open_round();
  IF v_round.id IS NULL OR v_round.status <> 'open' THEN
    RAISE EXCEPTION 'round_not_open' USING ERRCODE = '22023';
  END IF;

  -- Lock the open round for consistent counters
  SELECT * INTO v_round FROM famo_vault.rounds WHERE id = v_round.id FOR UPDATE;

  IF v_op IN ('enter_loyalty_free', 'buy_premium_entry', 'gift_entry_to_friend', 'redeem_gift_code') THEN
    SELECT COALESCE(array_agg((x)::integer), ARRAY[]::integer[])
    INTO v_main_raw
    FROM jsonb_array_elements_text(COALESCE(p_input->'picked_main', '[]'::jsonb)) AS x;

    v_star_raw := NULLIF(COALESCE(p_input->>'picked_star', ''), '')::integer;

    SELECT vp.sorted_main, vp.clean_star
    INTO v_sorted_main, v_clean_star
    FROM famo_vault.validate_pick(
      v_main_raw,
      v_star_raw,
      v_round.main_max_number,
      v_round.star_max_number
    ) AS vp;
  END IF;

  IF v_op = 'enter_loyalty_free' THEN
    IF v_is_staff THEN
      RAISE EXCEPTION 'staff_loyalty_ineligible' USING ERRCODE = '42501';
    END IF;
    IF NOT v_cfg.loyalty_enabled THEN
      RAISE EXCEPTION 'loyalty_track_disabled' USING ERRCODE = '22023';
    END IF;
    IF v_cfg.loyalty_min_activity_days > 0
       AND (v_prof_created IS NULL OR v_prof_created > now() - make_interval(days => v_cfg.loyalty_min_activity_days)) THEN
      RAISE EXCEPTION 'loyalty_activity_requirement_unmet' USING ERRCODE = '42501';
    END IF;
    IF v_cfg.loyalty_require_kyc AND NOT v_is_kyc THEN
      RAISE EXCEPTION 'kyc_verification_required' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
      SELECT 1 FROM famo_vault.entries e
      WHERE e.round_id = v_round.id AND e.owner_user_id = v_uid AND e.entry_tier = 'loyalty_free'
    ) THEN
      RAISE EXCEPTION 'already_entered_loyalty_round' USING ERRCODE = '23505';
    END IF;

    v_serial := 'FAMO-VLT-L-' || famo_vault.random_alnum(8);

    INSERT INTO famo_vault.entries (
      round_id, owner_user_id, entry_tier, serial_code,
      picked_main, picked_star, price_coins_paid, dedication_to
    )
    VALUES (
      v_round.id, v_uid, 'loyalty_free', v_serial,
      v_sorted_main, v_clean_star, 0, COALESCE(v_dedication, v_prof_name)
    )
    RETURNING * INTO v_entry;

    UPDATE famo_vault.rounds
    SET loyalty_entries_count = loyalty_entries_count + 1,
        updated_at = now()
    WHERE id = v_round.id;

    SELECT COALESCE(coins, 0), COALESCE(gems, 0)
    INTO v_coins_after, v_gems_after
    FROM public.wallets WHERE user_id = v_uid;

    RETURN jsonb_build_object(
      'success', true,
      'entry', famo_vault.sanitize_entry(v_entry),
      'wallet_coins', COALESCE(v_coins_after, 0),
      'wallet_gems', COALESCE(v_gems_after, 0)
    );

  ELSIF v_op = 'buy_premium_entry' THEN
    IF NULLIF(p_input->>'expected_price_coins', '') IS NOT NULL THEN
      v_expected_price := (p_input->>'expected_price_coins')::integer;
      IF v_expected_price <> v_round.premium_price_coins THEN
        RAISE EXCEPTION 'price_changed' USING ERRCODE = '22023';
      END IF;
    END IF;

    SELECT count(*)::integer
    INTO v_premium_count
    FROM famo_vault.entries e
    WHERE e.round_id = v_round.id AND e.owner_user_id = v_uid AND e.entry_tier = 'premium';

    IF v_premium_count >= v_cfg.max_premium_tickets_per_round THEN
      RAISE EXCEPTION 'premium_round_limit_reached' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_round.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_round.premium_price_coins,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    v_serial := 'FAMO-VLT-P-' || famo_vault.random_alnum(8);

    INSERT INTO famo_vault.entries (
      round_id, owner_user_id, entry_tier, serial_code,
      picked_main, picked_star, price_coins_paid, dedication_to
    )
    VALUES (
      v_round.id, v_uid, 'premium', v_serial,
      v_sorted_main, v_clean_star, v_round.premium_price_coins, COALESCE(v_dedication, v_prof_name)
    )
    RETURNING * INTO v_entry;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'weekly_vault_premium_entry',
      -v_round.premium_price_coins,
      0,
      'Purchased Weekly Vault Premium Entry (' || v_serial || ') for Round #' || v_round.round_number::text,
      jsonb_build_object('round_id', v_round.id, 'round_number', v_round.round_number, 'entry_id', v_entry.id, 'serial', v_serial)
    );

    UPDATE famo_vault.rounds
    SET premium_entries_count = premium_entries_count + 1,
        coins_collected = coins_collected + v_round.premium_price_coins,
        updated_at = now()
    WHERE id = v_round.id;

    RETURN jsonb_build_object(
      'success', true,
      'entry', famo_vault.sanitize_entry(v_entry),
      'wallet_coins', v_coins_after,
      'wallet_gems', v_gems_after
    );

  ELSIF v_op = 'gift_entry_to_friend' THEN
    v_recip_pid := NULLIF(COALESCE(p_input->>'recipient_profile_id', ''), '')::bigint;
    IF v_recip_pid IS NULL OR v_recip_pid <= 0 THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT p.id, p.profile_id, COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS name
    INTO v_recip
    FROM public.profiles p
    WHERE p.profile_id = v_recip_pid
      AND COALESCE(p.is_blocked, false) = false
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF v_recip.id = v_uid THEN
      RAISE EXCEPTION 'cannot_gift_self' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_round.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_round.premium_price_coins,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    v_serial := 'FAMO-VLT-G-' || famo_vault.random_alnum(8);

    INSERT INTO famo_vault.entries (
      round_id, owner_user_id, entry_tier, serial_code,
      picked_main, picked_star, price_coins_paid,
      sender_user_id, dedication_to, gift_message
    )
    VALUES (
      v_round.id, v_recip.id, 'gifted', v_serial,
      v_sorted_main, v_clean_star, v_round.premium_price_coins,
      v_uid, COALESCE(v_dedication, v_recip.name), v_msg
    )
    RETURNING * INTO v_entry;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'weekly_vault_gift_friend',
      -v_round.premium_price_coins,
      0,
      'Gifted Weekly Vault Entry (' || v_serial || ') to #' || v_recip.profile_id::text,
      jsonb_build_object('round_id', v_round.id, 'entry_id', v_entry.id, 'recipient_user_id', v_recip.id)
    );

    UPDATE famo_vault.rounds
    SET premium_entries_count = premium_entries_count + 1,
        coins_collected = coins_collected + v_round.premium_price_coins,
        updated_at = now()
    WHERE id = v_round.id;

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_recip.id,
      'admin_system',
      'weekly_vault_gift',
      'Weekly Vault Gift Ticket Received!',
      v_prof_name || ' sent you a Weekly Vault entry (' || v_serial || ') for Round #' || v_round.round_number::text || '!'
    );

    RETURN jsonb_build_object(
      'success', true,
      'entry', famo_vault.sanitize_entry(v_entry, v_prof_name, v_prof_pid),
      'recipient_name', v_recip.name,
      'recipient_profile_id', v_recip.profile_id,
      'wallet_coins', v_coins_after,
      'wallet_gems', v_gems_after
    );

  ELSIF v_op = 'create_gift_code' THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF COALESCE(v_wallet.coins, 0) < v_round.premium_price_coins THEN
      RAISE EXCEPTION 'insufficient_coins' USING ERRCODE = '22023';
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_round.premium_price_coins,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING coins, gems INTO v_coins_after, v_gems_after;

    LOOP
      v_attempts := v_attempts + 1;
      v_code_str := 'FAMO-VLT-' || famo_vault.random_alnum(8);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM famo_vault.gift_codes g WHERE g.code = v_code_str) OR v_attempts > 10;
    END LOOP;

    INSERT INTO famo_vault.gift_codes (
      round_id, code, sender_user_id, dedication_to, gift_message, price_coins_paid
    )
    VALUES (
      v_round.id, v_code_str, v_uid, v_dedication, v_msg, v_round.premium_price_coins
    )
    RETURNING * INTO v_gift;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_uid,
      'weekly_vault_external_coupon',
      -v_round.premium_price_coins,
      0,
      'Created Weekly Vault Prepaid Coupon ' || v_code_str,
      jsonb_build_object('round_id', v_round.id, 'gift_code_id', v_gift.id, 'code', v_code_str)
    );

    UPDATE famo_vault.rounds
    SET coins_collected = coins_collected + v_round.premium_price_coins,
        updated_at = now()
    WHERE id = v_round.id;

    RETURN jsonb_build_object(
      'success', true,
      'gift_code', jsonb_build_object(
        'id', v_gift.id,
        'code', v_gift.code,
        'status', v_gift.status,
        'dedication_to', v_gift.dedication_to,
        'gift_message', v_gift.gift_message,
        'price_coins_paid', v_gift.price_coins_paid,
        'expires_at', v_gift.expires_at,
        'created_at', v_gift.created_at
      ),
      'wallet_coins', v_coins_after,
      'wallet_gems', v_gems_after
    );

  ELSIF v_op = 'redeem_gift_code' THEN
    v_code_str := upper(regexp_replace(btrim(COALESCE(p_input->>'code', '')), '\s+', '', 'g'));
    IF v_code_str = '' THEN
      RAISE EXCEPTION 'gift_code_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT * INTO v_gift
    FROM famo_vault.gift_codes g
    WHERE g.code = v_code_str
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'gift_code_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF v_gift.status = 'claimed' THEN
      RAISE EXCEPTION 'gift_code_already_claimed' USING ERRCODE = '23505';
    END IF;
    IF v_gift.status = 'revoked' THEN
      RAISE EXCEPTION 'gift_code_revoked' USING ERRCODE = '22023';
    END IF;
    IF v_gift.status = 'expired' OR v_gift.expires_at <= now() THEN
      UPDATE famo_vault.gift_codes SET status = 'expired' WHERE id = v_gift.id;
      RAISE EXCEPTION 'gift_code_expired' USING ERRCODE = '22023';
    END IF;
    IF v_gift.sender_user_id = v_uid THEN
      RAISE EXCEPTION 'cannot_redeem_own_gift_code' USING ERRCODE = '22023';
    END IF;

    SELECT p.profile_id, COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS name
    INTO v_sender
    FROM public.profiles p
    WHERE p.id = v_gift.sender_user_id;

    v_serial := 'FAMO-VLT-G-' || famo_vault.random_alnum(8);

    INSERT INTO famo_vault.entries (
      round_id, owner_user_id, entry_tier, serial_code,
      picked_main, picked_star, price_coins_paid,
      sender_user_id, dedication_to, gift_message, gift_code_id
    )
    VALUES (
      v_round.id, v_uid, 'gifted', v_serial,
      v_sorted_main, v_clean_star, 0,
      v_gift.sender_user_id, COALESCE(v_gift.dedication_to, v_prof_name), v_gift.gift_message, v_gift.id
    )
    RETURNING * INTO v_entry;

    UPDATE famo_vault.gift_codes
    SET status = 'claimed',
        claimed_by_user_id = v_uid,
        claimed_entry_id = v_entry.id,
        claimed_at = now()
    WHERE id = v_gift.id;

    UPDATE famo_vault.rounds
    SET premium_entries_count = premium_entries_count + 1,
        updated_at = now()
    WHERE id = v_round.id;

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_gift.sender_user_id,
      'admin_system',
      'weekly_vault_gift',
      'Your Prepaid Vault Coupon Was Claimed!',
      v_prof_name || ' redeemed your prepaid coupon ' || v_gift.code || ' for Round #' || v_round.round_number::text || '.'
    );

    SELECT COALESCE(coins, 0), COALESCE(gems, 0)
    INTO v_coins_after, v_gems_after
    FROM public.wallets WHERE user_id = v_uid;

    RETURN jsonb_build_object(
      'success', true,
      'claimed_code', v_gift.code,
      'entry', famo_vault.sanitize_entry(v_entry, v_sender.name, v_sender.profile_id),
      'wallet_coins', COALESCE(v_coins_after, 0),
      'wallet_gems', COALESCE(v_gems_after, 0)
    );
  ELSE
    RAISE EXCEPTION 'unsupported_action_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.weekly_vault_action(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekly_vault_action(text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Admin RPC (staff permission can_manage_rewards required)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.weekly_vault_admin(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_vault', 'famo_private', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, 'dashboard'));
  v_cfg famo_vault.config%ROWTYPE;
  v_active famo_vault.rounds%ROWTYPE;
  v_settled famo_vault.rounds%ROWTYPE;
  v_gift famo_vault.gift_codes%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_round_id uuid;
  v_new_main_max integer;
  v_new_star_max integer;
  v_existing_entries integer := 0;
  v_refund boolean;
  v_gift_id uuid;
  v_rounds jsonb;
  v_gift_codes jsonb;
  v_kpis jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_rewards') THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_op = 'dashboard' THEN
    SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1;

    SELECT * INTO v_active
    FROM famo_vault.rounds
    WHERE status IN ('open', 'locked')
    ORDER BY round_number DESC
    LIMIT 1;

    IF NOT FOUND AND COALESCE(v_cfg.is_active, true) THEN
      v_active := famo_vault.ensure_open_round();
    END IF;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'round_number', r.round_number,
        'status', r.status,
        'opens_at', r.opens_at,
        'draw_at', r.draw_at,
        'drawn_at', r.drawn_at,
        'main_max_number', r.main_max_number,
        'star_max_number', r.star_max_number,
        'premium_price_coins', r.premium_price_coins,
        'gems_pool_allocated', r.gems_pool_allocated,
        'gems_rollover_in', r.gems_rollover_in,
        'coins_rollover_in', r.coins_rollover_in,
        'commit_hash', r.commit_hash,
        'revealed_seed', r.revealed_seed,
        'winning_main', r.winning_main,
        'winning_star', r.winning_star,
        'loyalty_entries_count', r.loyalty_entries_count,
        'premium_entries_count', r.premium_entries_count,
        'coins_collected', r.coins_collected,
        'gems_paid', r.gems_paid,
        'coins_paid', r.coins_paid,
        'vip_days_paid', r.vip_days_paid,
        'winners_count', r.winners_count
      ) ORDER BY r.round_number DESC
    ), '[]'::jsonb)
    INTO v_rounds
    FROM (
      SELECT * FROM famo_vault.rounds ORDER BY round_number DESC LIMIT 20
    ) r;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'code', g.code,
        'round_id', g.round_id,
        'status', CASE WHEN g.status = 'unclaimed' AND g.expires_at <= now() THEN 'expired' ELSE g.status END,
        'sender_name', sp.name,
        'sender_profile_id', sp.profile_id,
        'claimed_by_name', cp.name,
        'claimed_by_profile_id', cp.profile_id,
        'dedication_to', g.dedication_to,
        'price_coins_paid', g.price_coins_paid,
        'claimed_at', g.claimed_at,
        'expires_at', g.expires_at,
        'created_at', g.created_at
      ) ORDER BY g.created_at DESC
    ), '[]'::jsonb)
    INTO v_gift_codes
    FROM (
      SELECT * FROM famo_vault.gift_codes ORDER BY created_at DESC LIMIT 50
    ) g
    LEFT JOIN public.profiles sp ON sp.id = g.sender_user_id
    LEFT JOIN public.profiles cp ON cp.id = g.claimed_by_user_id;

    SELECT jsonb_build_object(
      'total_rounds', COALESCE(count(*), 0),
      'total_loyalty_entries', COALESCE(sum(loyalty_entries_count), 0),
      'total_premium_entries', COALESCE(sum(premium_entries_count), 0),
      'total_coins_collected', COALESCE(sum(coins_collected), 0),
      'total_coins_paid', COALESCE(sum(coins_paid), 0),
      'total_gems_paid', COALESCE(sum(gems_paid), 0),
      'total_vip_days_paid', COALESCE(sum(vip_days_paid), 0),
      'total_winners', COALESCE(sum(winners_count), 0),
      'unclaimed_gift_codes', (SELECT count(*) FROM famo_vault.gift_codes WHERE status = 'unclaimed' AND expires_at > now())
    )
    INTO v_kpis
    FROM famo_vault.rounds;

    RETURN jsonb_build_object(
      'config', to_jsonb(v_cfg),
      'active_round', CASE WHEN v_active.id IS NOT NULL THEN jsonb_build_object(
        'id', v_active.id,
        'round_number', v_active.round_number,
        'status', v_active.status,
        'opens_at', v_active.opens_at,
        'draw_at', v_active.draw_at,
        'main_max_number', v_active.main_max_number,
        'star_max_number', v_active.star_max_number,
        'premium_price_coins', v_active.premium_price_coins,
        'gems_pool_allocated', v_active.gems_pool_allocated,
        'gems_rollover_in', v_active.gems_rollover_in,
        'coins_rollover_in', v_active.coins_rollover_in,
        'commit_hash', v_active.commit_hash,
        'loyalty_entries_count', v_active.loyalty_entries_count,
        'premium_entries_count', v_active.premium_entries_count,
        'coins_collected', v_active.coins_collected
      ) ELSE NULL END,
      'rounds', v_rounds,
      'gift_codes', v_gift_codes,
      'kpis', v_kpis
    );

  ELSIF v_op = 'update_config' THEN
    SELECT * INTO v_cfg FROM famo_vault.config WHERE id = 1 FOR UPDATE;

    v_new_main_max := COALESCE((p_input->>'main_max_number')::integer, v_cfg.main_max_number);
    v_new_star_max := COALESCE((p_input->>'star_max_number')::integer, v_cfg.star_max_number);

    SELECT * INTO v_active
    FROM famo_vault.rounds
    WHERE status IN ('open', 'locked')
    ORDER BY round_number DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      SELECT count(*)::integer INTO v_existing_entries
      FROM famo_vault.entries e WHERE e.round_id = v_active.id;

      IF v_existing_entries > 0 AND (v_new_main_max <> v_active.main_max_number OR v_new_star_max <> v_active.star_max_number) THEN
        RAISE EXCEPTION 'cannot_resize_pool_with_entries' USING ERRCODE = '22023';
      END IF;
    END IF;

    UPDATE famo_vault.config
    SET title_en = COALESCE(NULLIF(btrim(p_input->>'title_en'), ''), title_en),
        title_ar = COALESCE(NULLIF(btrim(p_input->>'title_ar'), ''), title_ar),
        subtitle_en = COALESCE(NULLIF(btrim(p_input->>'subtitle_en'), ''), subtitle_en),
        subtitle_ar = COALESCE(NULLIF(btrim(p_input->>'subtitle_ar'), ''), subtitle_ar),
        cover_image_url = CASE
          WHEN p_input ? 'cover_image_url' THEN NULLIF(btrim(COALESCE(p_input->>'cover_image_url', '')), '')
          ELSE cover_image_url
        END,
        is_active = COALESCE((p_input->>'is_active')::boolean, is_active),
        draw_weekday = COALESCE((p_input->>'draw_weekday')::integer, draw_weekday),
        draw_hour_utc = COALESCE((p_input->>'draw_hour_utc')::integer, draw_hour_utc),
        draw_minute_utc = COALESCE((p_input->>'draw_minute_utc')::integer, draw_minute_utc),
        main_max_number = v_new_main_max,
        star_max_number = v_new_star_max,
        premium_ticket_price_coins = COALESCE((p_input->>'premium_ticket_price_coins')::integer, premium_ticket_price_coins),
        max_premium_tickets_per_round = COALESCE((p_input->>'max_premium_tickets_per_round')::integer, max_premium_tickets_per_round),
        loyalty_enabled = COALESCE((p_input->>'loyalty_enabled')::boolean, loyalty_enabled),
        loyalty_min_activity_days = COALESCE((p_input->>'loyalty_min_activity_days')::integer, loyalty_min_activity_days),
        loyalty_require_kyc = COALESCE((p_input->>'loyalty_require_kyc')::boolean, loyalty_require_kyc),
        weekly_gems_budget = COALESCE((p_input->>'weekly_gems_budget')::integer, weekly_gems_budget),
        usd_per_gem_estimate = COALESCE((p_input->>'usd_per_gem_estimate')::numeric(10,6), usd_per_gem_estimate),
        tiers_config = CASE
          WHEN jsonb_typeof(p_input->'tiers_config') = 'array' AND jsonb_array_length(p_input->'tiers_config') = 6
          THEN p_input->'tiers_config'
          ELSE tiers_config
        END,
        rules_en = COALESCE(NULLIF(btrim(p_input->>'rules_en'), ''), rules_en),
        rules_ar = COALESCE(NULLIF(btrim(p_input->>'rules_ar'), ''), rules_ar),
        updated_by = v_uid,
        updated_at = now()
    WHERE id = 1
    RETURNING * INTO v_cfg;

    IF v_active.id IS NOT NULL THEN
      UPDATE famo_vault.rounds
      SET draw_at = famo_vault.next_draw_timestamp(v_cfg.draw_weekday, v_cfg.draw_hour_utc, v_cfg.draw_minute_utc, now()),
          main_max_number = CASE WHEN v_existing_entries = 0 THEN v_cfg.main_max_number ELSE main_max_number END,
          star_max_number = CASE WHEN v_existing_entries = 0 THEN v_cfg.star_max_number ELSE star_max_number END,
          premium_price_coins = v_cfg.premium_ticket_price_coins,
          gems_pool_allocated = v_cfg.weekly_gems_budget,
          updated_at = now()
      WHERE id = v_active.id;
    ELSIF v_cfg.is_active THEN
      PERFORM famo_vault.ensure_open_round();
    END IF;

    RETURN public.weekly_vault_admin('dashboard', '{}'::jsonb);

  ELSIF v_op = 'run_draw_now' THEN
    v_round_id := NULLIF(COALESCE(p_input->>'round_id', ''), '')::uuid;
    IF v_round_id IS NULL THEN
      SELECT id INTO v_round_id
      FROM famo_vault.rounds
      WHERE status IN ('open', 'locked')
      ORDER BY round_number DESC
      LIMIT 1;
    END IF;

    IF v_round_id IS NULL THEN
      RAISE EXCEPTION 'round_not_found' USING ERRCODE = 'P0002';
    END IF;

    v_settled := famo_vault.settle_round_internal(v_round_id, v_uid, true);

    RETURN jsonb_build_object(
      'success', true,
      'settled_round', jsonb_build_object(
        'id', v_settled.id,
        'round_number', v_settled.round_number,
        'winning_main', v_settled.winning_main,
        'winning_star', v_settled.winning_star,
        'winners_count', v_settled.winners_count,
        'gems_paid', v_settled.gems_paid,
        'coins_paid', v_settled.coins_paid,
        'vip_days_paid', v_settled.vip_days_paid,
        'revealed_seed', v_settled.revealed_seed,
        'commit_hash', v_settled.commit_hash
      )
    );

  ELSIF v_op = 'revoke_gift_code' THEN
    v_gift_id := NULLIF(COALESCE(p_input->>'gift_code_id', ''), '')::uuid;
    v_refund := COALESCE((p_input->>'refund_coins')::boolean, true);

    IF v_gift_id IS NULL THEN
      RAISE EXCEPTION 'gift_code_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT * INTO v_gift
    FROM famo_vault.gift_codes
    WHERE id = v_gift_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'gift_code_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF v_gift.status <> 'unclaimed' THEN
      RAISE EXCEPTION 'gift_code_not_unclaimed' USING ERRCODE = '22023';
    END IF;

    UPDATE famo_vault.gift_codes
    SET status = 'revoked',
        revoked_at = now()
    WHERE id = v_gift.id
    RETURNING * INTO v_gift;

    IF v_refund AND v_gift.price_coins_paid > 0 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_gift.sender_user_id, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_gift.sender_user_id FOR UPDATE;

      UPDATE public.wallets
      SET coins = coins + v_gift.price_coins_paid,
          updated_at = now()
      WHERE user_id = v_gift.sender_user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_gift.sender_user_id,
        'weekly_vault_gift_refund',
        v_gift.price_coins_paid,
        0,
        'Refunded revoked Weekly Vault prepaid coupon ' || v_gift.code,
        jsonb_build_object('gift_code_id', v_gift.id, 'code', v_gift.code, 'revoked_by', v_uid)
      );
    END IF;

    RETURN jsonb_build_object('success', true, 'gift_code_id', v_gift.id, 'refunded', v_refund);
  ELSE
    RAISE EXCEPTION 'unsupported_admin_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.weekly_vault_admin(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.weekly_vault_admin(text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Seed active Round #1 + schedule automated 5-minute pg_cron tick
-- ---------------------------------------------------------------------------

SELECT famo_vault.ensure_open_round();

DO $$
DECLARE
  v_jobid bigint;
BEGIN
  SELECT jobid INTO v_jobid FROM cron.job WHERE jobname = 'famo-weekly-vault-tick' LIMIT 1;
  IF v_jobid IS NOT NULL THEN
    PERFORM cron.unschedule(v_jobid);
  END IF;
  PERFORM cron.schedule('famo-weekly-vault-tick', '*/5 * * * *', 'SELECT famo_vault.auto_tick();');
END $$;

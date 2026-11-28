-- =====================================================================
-- Closure Sprint Migration: FAMO-000008, FAMO-000007, FAMO-000010
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) FAMO-000008: 3-Pass + Wrap-Around Zero-Stall Famo Crush Discovery
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_discover_cards(p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target_gender text;
  v_min_age integer := NULLIF(btrim(coalesce(p_filters->>'min_age', '')), '')::integer;
  v_max_age integer := NULLIF(btrim(coalesce(p_filters->>'max_age', '')), '')::integer;
  v_cc text := NULLIF(upper(btrim(coalesce(p_filters->>'country_code', ''))), '');
  v_city text := NULLIF(btrim(coalesce(p_filters->>'city', '')), '');
  v_marital text := NULLIF(lower(btrim(coalesce(p_filters->>'marital_status', ''))), '');
  v_goal text := NULLIF(lower(btrim(coalesce(p_filters->>'looking_for', ''))), '');
  v_interest text := NULLIF(btrim(coalesce(p_filters->>'interest', '')), '');
  v_limit integer := least(greatest(coalesce((p_filters->>'limit')::integer, 20), 1), 40);
  v_exclude_ids uuid[] := ARRAY[]::uuid[];
  v_cards jsonb := '[]'::jsonb;
  v_recycled boolean := false;
  v_recycled_liked boolean := false;
  v_fallback_mode text := 'fresh';
  v_total_matching integer := 0;
  v_passed_count integer := 0;
  v_liked_count integer := 0;
  v_custom_active boolean := (
    v_min_age IS NOT NULL OR v_max_age IS NOT NULL OR v_cc IS NOT NULL
    OR v_city IS NOT NULL OR v_marital IS NOT NULL OR v_goal IS NOT NULL OR v_interest IS NOT NULL
  );
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  IF jsonb_typeof(p_filters->'exclude_ids') = 'array' THEN
    SELECT COALESCE(array_agg(val::uuid), ARRAY[]::uuid[])
    INTO v_exclude_ids
    FROM jsonb_array_elements_text(p_filters->'exclude_ids') val
    WHERE btrim(val) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  END IF;

  v_target_gender := CASE WHEN v_me.gender = 'male' THEN 'female' ELSE 'male' END;

  SELECT
    count(*)::integer,
    count(*) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM famo_private.dating_swipes sw
        WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id AND sw.direction = 'pass'
      )
    )::integer,
    count(*) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM famo_private.dating_swipes sw
        WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id AND sw.direction IN ('like', 'super_like')
      )
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_matches m
        WHERE m.player_low = LEAST(v_me.id, c.id) AND m.player_high = GREATEST(v_me.id, c.id)
      )
    )::integer
  INTO v_total_matching, v_passed_count, v_liked_count
  FROM famo_private.dating_profiles c
  WHERE c.id <> v_me.id
    AND c.gender = v_target_gender
    AND c.is_paused = false
    AND c.is_banned = false
    AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
    AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
    AND (v_min_age IS NULL OR c.age >= v_min_age)
    AND (v_max_age IS NULL OR c.age <= v_max_age)
    AND (v_cc IS NULL OR c.country_code = v_cc)
    AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
    AND (v_marital IS NULL OR c.marital_status = v_marital)
    AND (v_goal IS NULL OR c.looking_for = v_goal)
    AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'));

  -- Pass 1: unswiped eligible cards
  WITH eligible AS (
    SELECT
      c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
      c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
      c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted, c.last_active_at,
      CASE
        WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
        WHEN c.country_code = v_me.country_code THEN 1
        WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
        ELSE 3
      END AS geo_tier,
      abs(c.age - v_me.age) AS age_diff,
      famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle
    FROM famo_private.dating_profiles c
    WHERE c.id <> v_me.id
      AND NOT (c.id = ANY(v_exclude_ids))
      AND c.gender = v_target_gender
      AND c.is_paused = false
      AND c.is_banned = false
      AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
      AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes sw
        WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id
      )
      AND (v_min_age IS NULL OR c.age >= v_min_age)
      AND (v_max_age IS NULL OR c.age <= v_max_age)
      AND (v_cc IS NULL OR c.country_code = v_cc)
      AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
      AND (v_marital IS NULL OR c.marital_status = v_marital)
      AND (v_goal IS NULL OR c.looking_for = v_goal)
      AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
    ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, geo_tier ASC, age_diff ASC, c.last_active_at DESC
    LIMIT v_limit
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
    'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
    'marital_status', e.marital_status, 'looking_for', e.looking_for,
    'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
    'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
    'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
    'photo_total_count', (e.photo_bundle->>'total_count')::integer
  )), '[]'::jsonb) INTO v_cards FROM eligible e;

  -- Pass 2: recycle previously passed cards (never likes/matches/blocks)
  IF jsonb_array_length(v_cards) = 0 AND v_passed_count > 0 THEN
    WITH recycled AS (
      SELECT
        c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
        c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
        c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted, c.last_active_at,
        CASE
          WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
          WHEN c.country_code = v_me.country_code THEN 1
          WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
          ELSE 3
        END AS geo_tier,
        famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
        sw.created_at AS swiped_at
      FROM famo_private.dating_profiles c
      JOIN famo_private.dating_swipes sw ON sw.actor_player_id = v_me.id AND sw.target_player_id = c.id AND sw.direction = 'pass'
      WHERE c.id <> v_me.id
        AND NOT (c.id = ANY(v_exclude_ids))
        AND c.gender = v_target_gender
        AND c.is_paused = false
        AND c.is_banned = false
        AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
        AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
        AND (v_min_age IS NULL OR c.age >= v_min_age)
        AND (v_max_age IS NULL OR c.age <= v_max_age)
        AND (v_cc IS NULL OR c.country_code = v_cc)
        AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
        AND (v_marital IS NULL OR c.marital_status = v_marital)
        AND (v_goal IS NULL OR c.looking_for = v_goal)
        AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
      ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, sw.created_at ASC, geo_tier ASC
      LIMIT v_limit
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
      'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
      'marital_status', e.marital_status, 'looking_for', e.looking_for,
      'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
      'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
      'previously_passed', true,
      'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
      'photo_total_count', (e.photo_bundle->>'total_count')::integer
    )), '[]'::jsonb) INTO v_cards FROM recycled e;

    IF jsonb_array_length(v_cards) > 0 THEN
      v_recycled := true;
      v_fallback_mode := 'recycled_passed';
    END IF;
  END IF;

  -- Pass 3: browse pending liked profiles (unmatched) when user has liked everyone matching
  IF jsonb_array_length(v_cards) = 0 AND v_liked_count > 0 THEN
    WITH pending_likes AS (
      SELECT
        c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
        c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
        c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted, c.last_active_at,
        CASE
          WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
          WHEN c.country_code = v_me.country_code THEN 1
          WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
          ELSE 3
        END AS geo_tier,
        famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
        sw.direction AS swipe_dir,
        sw.created_at AS swiped_at
      FROM famo_private.dating_profiles c
      JOIN famo_private.dating_swipes sw
        ON sw.actor_player_id = v_me.id
       AND sw.target_player_id = c.id
       AND sw.direction IN ('like', 'super_like')
      WHERE c.id <> v_me.id
        AND NOT (c.id = ANY(v_exclude_ids))
        AND c.gender = v_target_gender
        AND c.is_paused = false
        AND c.is_banned = false
        AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
        AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
        AND NOT EXISTS (
          SELECT 1 FROM famo_private.dating_matches m
          WHERE m.player_low = LEAST(v_me.id, c.id) AND m.player_high = GREATEST(v_me.id, c.id)
        )
        AND (v_min_age IS NULL OR c.age >= v_min_age)
        AND (v_max_age IS NULL OR c.age <= v_max_age)
        AND (v_cc IS NULL OR c.country_code = v_cc)
        AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
        AND (v_marital IS NULL OR c.marital_status = v_marital)
        AND (v_goal IS NULL OR c.looking_for = v_goal)
        AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
      ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, sw.created_at ASC, geo_tier ASC
      LIMIT v_limit
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
      'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
      'marital_status', e.marital_status, 'looking_for', e.looking_for,
      'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
      'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
      'already_liked', true,
      'my_swipe_direction', e.swipe_dir,
      'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
      'photo_total_count', (e.photo_bundle->>'total_count')::integer
    )), '[]'::jsonb) INTO v_cards FROM pending_likes e;

    IF jsonb_array_length(v_cards) > 0 THEN
      v_recycled_liked := true;
      v_fallback_mode := 'already_liked';
    END IF;
  END IF;

  -- Pass 4: Wrap around deck without exclude_ids so discovery never freezes after batch 1
  IF jsonb_array_length(v_cards) = 0 AND array_length(v_exclude_ids, 1) > 0 AND v_total_matching > 0 THEN
    IF v_passed_count > 0 THEN
      WITH wrapped_passed AS (
        SELECT
          c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
          c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
          c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted, c.last_active_at,
          CASE
            WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
            WHEN c.country_code = v_me.country_code THEN 1
            WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
            ELSE 3
          END AS geo_tier,
          famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle
        FROM famo_private.dating_profiles c
        JOIN famo_private.dating_swipes sw ON sw.actor_player_id = v_me.id AND sw.target_player_id = c.id AND sw.direction = 'pass'
        WHERE c.id <> v_me.id
          AND c.gender = v_target_gender
          AND c.is_paused = false
          AND c.is_banned = false
          AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
          AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
          AND (v_min_age IS NULL OR c.age >= v_min_age)
          AND (v_max_age IS NULL OR c.age <= v_max_age)
          AND (v_cc IS NULL OR c.country_code = v_cc)
          AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
          AND (v_marital IS NULL OR c.marital_status = v_marital)
          AND (v_goal IS NULL OR c.looking_for = v_goal)
          AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
        ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, sw.created_at ASC, geo_tier ASC
        LIMIT v_limit
      )
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
        'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
        'marital_status', e.marital_status, 'looking_for', e.looking_for,
        'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
        'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
        'previously_passed', true,
        'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
        'photo_total_count', (e.photo_bundle->>'total_count')::integer
      )), '[]'::jsonb) INTO v_cards FROM wrapped_passed e;

      IF jsonb_array_length(v_cards) > 0 THEN
        v_recycled := true;
        v_fallback_mode := 'recycled_passed';
      END IF;
    END IF;

    IF jsonb_array_length(v_cards) = 0 AND v_liked_count > 0 THEN
      WITH wrapped_likes AS (
        SELECT
          c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
          c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
          c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted, c.last_active_at,
          CASE
            WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
            WHEN c.country_code = v_me.country_code THEN 1
            WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
            ELSE 3
          END AS geo_tier,
          famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
          sw.direction AS swipe_dir
        FROM famo_private.dating_profiles c
        JOIN famo_private.dating_swipes sw
          ON sw.actor_player_id = v_me.id
         AND sw.target_player_id = c.id
         AND sw.direction IN ('like', 'super_like')
        WHERE c.id <> v_me.id
          AND c.gender = v_target_gender
          AND c.is_paused = false
          AND c.is_banned = false
          AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
          AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
          AND NOT EXISTS (
            SELECT 1 FROM famo_private.dating_matches m
            WHERE m.player_low = LEAST(v_me.id, c.id) AND m.player_high = GREATEST(v_me.id, c.id)
          )
          AND (v_min_age IS NULL OR c.age >= v_min_age)
          AND (v_max_age IS NULL OR c.age <= v_max_age)
          AND (v_cc IS NULL OR c.country_code = v_cc)
          AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
          AND (v_marital IS NULL OR c.marital_status = v_marital)
          AND (v_goal IS NULL OR c.looking_for = v_goal)
          AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
        ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, sw.created_at ASC, geo_tier ASC
        LIMIT v_limit
      )
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
        'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
        'marital_status', e.marital_status, 'looking_for', e.looking_for,
        'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
        'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
        'already_liked', true,
        'my_swipe_direction', e.swipe_dir,
        'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
        'photo_total_count', (e.photo_bundle->>'total_count')::integer
      )), '[]'::jsonb) INTO v_cards FROM wrapped_likes e;

      IF jsonb_array_length(v_cards) > 0 THEN
        v_recycled_liked := true;
        v_fallback_mode := 'already_liked';
      END IF;
    END IF;
  END IF;

  IF jsonb_array_length(v_cards) = 0 THEN
    v_fallback_mode := 'exhausted';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'smart_mode', NOT v_custom_active,
    'recycled_passed', v_recycled,
    'recycled_liked', v_recycled_liked,
    'fallback_mode', v_fallback_mode,
    'total_matching_count', v_total_matching,
    'passed_count', v_passed_count,
    'liked_count', v_liked_count,
    'cards', v_cards,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;


-- ---------------------------------------------------------------------
-- 2) FAMO-000007: Store 7d / 30d / 365d Tier Pricing & Prize-Only Lock
-- ---------------------------------------------------------------------
UPDATE public.store_catalog_items
SET
  default_duration_days = 30,
  duration_options = jsonb_build_array(
    jsonb_build_object(
      'days', 7,
      'price_coins', GREATEST(100, (ROUND((price_coins * 0.35) / 50.0) * 50)::integer),
      'price_usd', round((GREATEST(100, (ROUND((price_coins * 0.35) / 50.0) * 50))::numeric / 1000.0), 2),
      'label_en', '1 Week',
      'label_ar', 'أسبوع'
    ),
    jsonb_build_object(
      'days', 30,
      'price_coins', price_coins,
      'price_usd', round((price_coins::numeric / 1000.0), 2),
      'label_en', '1 Month',
      'label_ar', 'شهر'
    ),
    jsonb_build_object(
      'days', 365,
      'price_coins', GREATEST(price_coins * 2, (ROUND((price_coins * 6.0) / 100.0) * 100)::integer),
      'price_usd', round((GREATEST(price_coins * 2, (ROUND((price_coins * 6.0) / 100.0) * 100))::numeric / 1000.0), 2),
      'label_en', '1 Year',
      'label_ar', 'سنة'
    )
  ),
  updated_at = now()
WHERE acquisition_mode = 'coins'
  AND coalesce(price_coins, 0) > 0
  AND (duration_options IS NULL OR jsonb_array_length(duration_options) = 0);

UPDATE public.store_catalog_items
SET
  price_coins = NULL,
  price_usd = NULL,
  default_duration_days = NULL,
  duration_options = '[]'::jsonb,
  updated_at = now()
WHERE acquisition_mode = 'reward'
  AND (
    price_coins IS NOT NULL
    OR price_usd IS NOT NULL
    OR default_duration_days IS NOT NULL
    OR (duration_options IS NOT NULL AND duration_options <> '[]'::jsonb)
  );

CREATE OR REPLACE FUNCTION public.admin_upsert_store_catalog_item(
  p_item_code text,
  p_subtype text,
  p_name_en text,
  p_name_ar text DEFAULT NULL::text,
  p_image_url text DEFAULT NULL::text,
  p_acquisition_mode text DEFAULT 'coins'::text,
  p_price_coins integer DEFAULT NULL::integer,
  p_price_usd numeric DEFAULT NULL::numeric,
  p_min_vip_tier integer DEFAULT NULL::integer,
  p_tone text DEFAULT 'gold'::text,
  p_style_meta jsonb DEFAULT '{}'::jsonb,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 0,
  p_default_duration_days integer DEFAULT NULL::integer,
  p_duration_options jsonb DEFAULT '[]'::jsonb,
  p_is_seasonal boolean DEFAULT false,
  p_season_label_en text DEFAULT NULL::text,
  p_season_label_ar text DEFAULT NULL::text,
  p_season_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_season_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_season_manual_active boolean DEFAULT false,
  p_pin_priority integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_code text := lower(regexp_replace(btrim(COALESCE(p_item_code, '')), '[^a-z0-9_-]', '-', 'g'));
  v_subtype text := btrim(COALESCE(p_subtype, 'avatar_frame'));
  v_slot text;
  v_family text;
  v_name_en text := NULLIF(btrim(COALESCE(p_name_en, '')), '');
  v_name_ar text := NULLIF(btrim(COALESCE(p_name_ar, '')), '');
  v_acq text := btrim(COALESCE(p_acquisition_mode, 'coins'));
  v_coins integer := CASE WHEN v_acq = 'coins' THEN p_price_coins ELSE NULL END;
  v_usd numeric(10,2) := CASE WHEN v_acq = 'coins' THEN p_price_usd ELSE NULL END;
  v_vip integer := CASE WHEN v_acq = 'vip' THEN COALESCE(p_min_vip_tier, 2) ELSE NULL END;
  v_img text := NULLIF(btrim(COALESCE(p_image_url, '')), '');
  v_default_days integer := CASE
    WHEN v_acq <> 'coins' THEN NULL
    WHEN p_default_duration_days IS NULL OR p_default_duration_days <= 0 THEN NULL
    ELSE p_default_duration_days
  END;
  v_duration_opts jsonb := CASE
    WHEN v_acq = 'coins' THEN COALESCE(p_duration_options, '[]'::jsonb)
    ELSE '[]'::jsonb
  END;
  v_is_seasonal boolean := COALESCE(p_is_seasonal, false);
  v_season_en text := NULLIF(btrim(COALESCE(p_season_label_en, '')), '');
  v_season_ar text := NULLIF(btrim(COALESCE(p_season_label_ar, '')), '');
  v_season_manual boolean := COALESCE(p_season_manual_active, false);
  v_pin_priority integer := COALESCE(p_pin_priority, 0);
  v_manifest_uri text;
  v_manifest_mime text := 'image/png';
  v_vi_id uuid;
  v_rev integer := 1;
  v_surfaces text[];
  v_avail text[];
  v_manifest jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_store') THEN
    RAISE EXCEPTION 'store_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_code !~ '^[a-z][a-z0-9_-]{1,78}$' THEN
    RAISE EXCEPTION 'invalid_store_item_code' USING ERRCODE = '22023';
  END IF;

  IF v_name_en IS NULL THEN
    RAISE EXCEPTION 'item_name_en_required' USING ERRCODE = '22023';
  END IF;

  IF v_subtype NOT IN ('avatar_frame', 'badge', 'chat_bubble', 'vehicle') THEN
    RAISE EXCEPTION 'invalid_store_subtype' USING ERRCODE = '22023';
  END IF;

  IF v_acq NOT IN ('coins', 'vip', 'reward') THEN
    RAISE EXCEPTION 'invalid_acquisition_mode' USING ERRCODE = '22023';
  END IF;

  IF v_default_days IS NOT NULL AND (v_default_days < 1 OR v_default_days > 3650) THEN
    RAISE EXCEPTION 'invalid_store_duration_days' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_duration_opts) <> 'array' THEN
    RAISE EXCEPTION 'invalid_duration_options' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_coins IS NULL OR v_coins <= 0) THEN
    RAISE EXCEPTION 'coins_price_must_be_positive' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_usd IS NULL OR v_usd <= 0) THEN
    v_usd := round((v_coins::numeric / 1000.0), 2);
  END IF;

  v_slot := CASE v_subtype
    WHEN 'avatar_frame' THEN 'frame'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat_bubble'
    ELSE 'vehicle'
  END;

  v_family := CASE v_subtype
    WHEN 'avatar_frame' THEN 'accessory'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat-bubble'
    ELSE 'vehicle'
  END;

  v_surfaces := CASE v_slot
    WHEN 'chat_bubble' THEN ARRAY['chat']::text[]
    WHEN 'vehicle' THEN ARRAY['voice-room', 'classic-live']::text[]
    ELSE ARRAY['profile']::text[]
  END;

  v_avail := CASE v_acq
    WHEN 'vip' THEN ARRAY['vip','exclusive','never-purchasable']::text[]
    WHEN 'reward' THEN ARRAY['reward-only','never-purchasable']::text[]
    ELSE ARRAY['store','coins','electronic']::text[]
  END;

  v_manifest_uri := COALESCE(
    v_img,
    CASE v_subtype
      WHEN 'avatar_frame' THEN '/accessories/collection/aurora-frame.png'
      WHEN 'badge' THEN '/accessories/collection/rose-voice-badge.png'
      WHEN 'chat_bubble' THEN '/accessories/collection/royal-gold-chat.png'
      ELSE '/accessories/collection/phantom-gt.png'
    END
  );

  IF lower(v_manifest_uri) LIKE '%.svg%' THEN
    v_manifest_mime := 'image/svg+xml';
  ELSIF lower(v_manifest_uri) LIKE '%.webp%' THEN
    v_manifest_mime := 'image/webp';
  ELSIF lower(v_manifest_uri) LIKE '%.jpg%' OR lower(v_manifest_uri) LIKE '%.jpeg%' THEN
    v_manifest_mime := 'image/jpeg';
  ELSIF lower(v_manifest_uri) LIKE '%.gif%' THEN
    v_manifest_mime := 'image/gif';
  ELSE
    v_manifest_mime := 'image/png';
  END IF;

  v_manifest := jsonb_build_object(
    'schemaVersion', 1,
    'assets', jsonb_build_array(
      jsonb_build_object(
        'id', 'thumbnail',
        'role', 'thumbnail',
        'variant', 'universal',
        'uri', v_manifest_uri,
        'mime', v_manifest_mime,
        'width', 480,
        'height', 480,
        'sha256', encode(pg_catalog.sha256(convert_to(v_manifest_uri, 'UTF8')), 'hex')
      )
    )
  );

  SELECT id INTO v_vi_id FROM famo_private.virtual_items WHERE code = v_code LIMIT 1;

  IF v_vi_id IS NULL THEN
    v_vi_id := gen_random_uuid();
    INSERT INTO famo_private.virtual_items (id, code, family, status)
    VALUES (v_vi_id, v_code, v_family, CASE WHEN COALESCE(p_is_active, true) THEN 'active' ELSE 'retired' END);

    v_rev := 1;
    INSERT INTO famo_private.virtual_item_revisions (
      item_id, revision, display_name, description, surfaces, availability, asset_manifest, source_rights
    )
    VALUES (
      v_vi_id, 1, v_name_en, 'Admin managed store design.', v_surfaces, v_avail, v_manifest,
      'Uploaded or configured by authorized Famo Store administrator.'
    );
  ELSE
    SELECT COALESCE(revision, 1) INTO v_rev
    FROM public.store_catalog_items
    WHERE item_code = v_code;

    IF v_rev IS NULL THEN
      SELECT COALESCE(MAX(revision), 1) INTO v_rev
      FROM famo_private.virtual_item_revisions
      WHERE item_id = v_vi_id;
    END IF;
  END IF;

  INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
  VALUES (v_vi_id, v_rev, v_slot)
  ON CONFLICT (item_id, revision) DO UPDATE SET slot = EXCLUDED.slot;

  INSERT INTO public.store_catalog_items (
    item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
    image_url, tone, style_meta, acquisition_mode, price_coins, price_usd, min_vip_tier,
    is_active, sort_order, default_duration_days, duration_options,
    is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at,
    season_manual_active, pin_priority, updated_at
  )
  VALUES (
    v_code, v_vi_id, v_rev, v_slot, v_subtype, v_name_en, COALESCE(v_name_ar, v_name_en),
    v_img, COALESCE(NULLIF(btrim(p_tone), ''), 'gold'), COALESCE(p_style_meta, '{}'::jsonb),
    v_acq, v_coins, v_usd, v_vip, COALESCE(p_is_active, true), COALESCE(p_sort_order, 0),
    v_default_days, v_duration_opts,
    v_is_seasonal, v_season_en, v_season_ar, p_season_starts_at, p_season_ends_at,
    v_season_manual, v_pin_priority, now()
  )
  ON CONFLICT (item_code) DO UPDATE SET
    name_en = EXCLUDED.name_en,
    name_ar = EXCLUDED.name_ar,
    image_url = EXCLUDED.image_url,
    tone = EXCLUDED.tone,
    style_meta = EXCLUDED.style_meta,
    acquisition_mode = EXCLUDED.acquisition_mode,
    price_coins = EXCLUDED.price_coins,
    price_usd = EXCLUDED.price_usd,
    min_vip_tier = EXCLUDED.min_vip_tier,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order,
    default_duration_days = EXCLUDED.default_duration_days,
    duration_options = EXCLUDED.duration_options,
    is_seasonal = EXCLUDED.is_seasonal,
    season_label_en = EXCLUDED.season_label_en,
    season_label_ar = EXCLUDED.season_label_ar,
    season_starts_at = EXCLUDED.season_starts_at,
    season_ends_at = EXCLUDED.season_ends_at,
    season_manual_active = EXCLUDED.season_manual_active,
    pin_priority = EXCLUDED.pin_priority,
    updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'item_code', v_code,
    'virtual_item_id', v_vi_id,
    'revision', v_rev
  );
END;
$function$;


-- ---------------------------------------------------------------------
-- 3) FAMO-000010: Suggested Accounts to Follow RPC
--    Signals: mutual friends / circle, shared interests, high engagement
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_suggested_accounts_to_follow(p_limit integer DEFAULT 16)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 16), 1), 40);
  v_suggestions jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'suggestions', '[]'::jsonb);
  END IF;

  WITH my_friends AS (
    SELECT CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS person_id
    FROM public.user_friends f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  my_following AS (
    SELECT uf.following_id AS person_id
    FROM public.user_follows uf
    WHERE uf.follower_id = v_uid
  ),
  my_circle AS (
    SELECT person_id FROM my_friends
    UNION
    SELECT person_id FROM my_following
  ),
  my_liked_posts AS (
    SELECT post_id FROM public.post_likes
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 60
  ),
  my_commented_posts AS (
    SELECT post_id FROM public.post_comments
    WHERE user_id = v_uid AND COALESCE(is_active, true) = true
    ORDER BY created_at DESC
    LIMIT 40
  ),
  my_engaged_posts AS (
    SELECT p.content_kind, p.language, p.hashtags
    FROM public.posts p
    WHERE p.id IN (SELECT post_id FROM my_liked_posts UNION SELECT post_id FROM my_commented_posts)
  ),
  my_interest_tags AS (
    SELECT DISTINCT lower(btrim(ht)) AS tag
    FROM my_engaged_posts mep, LATERAL unnest(COALESCE(mep.hashtags, ARRAY[]::text[])) AS ht
    WHERE nullif(btrim(ht), '') IS NOT NULL
  ),
  my_interest_kinds AS (
    SELECT DISTINCT mep.content_kind
    FROM my_engaged_posts mep
    WHERE nullif(btrim(coalesce(mep.content_kind, '')), '') IS NOT NULL
  ),
  fof_edges AS (
    -- Friends of my accepted friends
    SELECT
      CASE WHEN f.requester_id = mc.person_id THEN f.addressee_id ELSE f.requester_id END AS candidate_id,
      mc.person_id AS via_id
    FROM my_circle mc
    JOIN public.user_friends f
      ON f.status = 'accepted'
     AND (f.requester_id = mc.person_id OR f.addressee_id = mc.person_id)
    UNION ALL
    -- Accounts followed by my friends / people I follow
    SELECT
      uf.following_id AS candidate_id,
      mc.person_id AS via_id
    FROM my_circle mc
    JOIN public.user_follows uf ON uf.follower_id = mc.person_id
  ),
  fof_counts AS (
    SELECT candidate_id, count(DISTINCT via_id)::integer AS mutual_count
    FROM fof_edges
    WHERE candidate_id IS NOT NULL
      AND candidate_id <> v_uid
    GROUP BY candidate_id
  ),
  recent_creator_stats AS (
    SELECT
      p.user_id AS candidate_id,
      count(*)::integer AS recent_posts,
      COALESCE(sum(least(COALESCE(p.view_count, 0), 5000)), 0)::integer AS total_views,
      count(*) FILTER (
        WHERE (EXISTS (SELECT 1 FROM my_interest_kinds mik WHERE mik.content_kind = p.content_kind))
           OR (EXISTS (
             SELECT 1
             FROM unnest(COALESCE(p.hashtags, ARRAY[]::text[])) ht
             JOIN my_interest_tags mit ON mit.tag = lower(btrim(ht))
           ))
      )::integer AS interest_matches,
      COALESCE((
        SELECT count(*)
        FROM public.post_likes pl
        WHERE pl.post_id = ANY(array_agg(p.id))
      ), 0)::integer AS likes_received,
      COALESCE((
        SELECT count(*)
        FROM public.post_comments pc
        WHERE pc.post_id = ANY(array_agg(p.id))
          AND COALESCE(pc.is_active, true) = true
      ), 0)::integer AS comments_received
    FROM public.posts p
    WHERE COALESCE(p.is_active, true) = true
      AND COALESCE(p.is_public, true) = true
      AND p.created_at > now() - interval '60 days'
      AND p.user_id IS NOT NULL
      AND p.user_id <> v_uid
    GROUP BY p.user_id
  ),
  follower_totals AS (
    SELECT uf.following_id AS candidate_id, count(*)::integer AS followers_count
    FROM public.user_follows uf
    GROUP BY uf.following_id
  ),
  candidates AS (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      GREATEST(pr.last_seen_at, pr.last_seen) AS last_active_at,
      COALESCE(fc.mutual_count, 0) AS mutual_count,
      COALESCE(rcs.interest_matches, 0) AS interest_matches,
      COALESCE(ft.followers_count, 0) AS followers_count,
      (
        COALESCE(rcs.recent_posts, 0) * 8
        + COALESCE(rcs.likes_received, 0) * 2
        + COALESCE(rcs.comments_received, 0) * 3
        + LEAST(COALESCE(rcs.total_views, 0), 3000) / 30
        + COALESCE(ft.followers_count, 0) * 2
      )::integer AS engagement_score
    FROM public.profiles pr
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    LEFT JOIN fof_counts fc ON fc.candidate_id = pr.id
    LEFT JOIN recent_creator_stats rcs ON rcs.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND NOT EXISTS (SELECT 1 FROM my_following mf WHERE mf.person_id = pr.id)
      AND NOT EXISTS (SELECT 1 FROM my_friends mfr WHERE mfr.person_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
      AND (
        COALESCE(fc.mutual_count, 0) > 0
        OR COALESCE(rcs.recent_posts, 0) > 0
        OR COALESCE(ft.followers_count, 0) > 0
        OR GREATEST(pr.last_seen_at, pr.last_seen) > now() - interval '30 days'
      )
  ),
  ranked AS (
    SELECT
      c.*,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '5 minutes') AS is_online,
      CASE
        WHEN c.mutual_count > 0 THEN 'mutual_friends'
        WHEN c.interest_matches > 0 THEN 'shared_interests'
        ELSE 'high_engagement'
      END AS reason_code,
      (
        c.mutual_count * 45
        + c.interest_matches * 22
        + c.engagement_score
        + CASE WHEN c.last_active_at > now() - interval '24 hours' THEN 12 ELSE 0 END
        + CASE WHEN c.verified THEN 10 ELSE 0 END
      ) AS total_rank_score
    FROM candidates c
    ORDER BY total_rank_score DESC, c.last_active_at DESC NULLS LAST, c.profile_id ASC
    LIMIT v_lim
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', user_id,
      'profile_id', profile_id,
      'name', name,
      'avatar_url', avatar_url,
      'verified', verified,
      'is_vip', is_vip,
      'level', level,
      'is_online', is_online,
      'reason_code', reason_code,
      'mutual_count', mutual_count,
      'interest_matches', interest_matches,
      'engagement_score', engagement_score,
      'followers_count', followers_count
    )
  ), '[]'::jsonb)
  INTO v_suggestions
  FROM ranked;

  RETURN jsonb_build_object(
    'success', true,
    'suggestions', v_suggestions
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_suggested_accounts_to_follow(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_suggested_accounts_to_follow(integer) TO authenticated;

-- Famo Pulse Online / Last Seen Presence + Admin Demo Online Controls

ALTER TABLE famo_private.dating_profiles
  ADD COLUMN IF NOT EXISTS admin_force_online boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION famo_private.dating_is_profile_online(
  p_last_active_at timestamptz,
  p_force_online boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT COALESCE(p_force_online, false)
      OR (p_last_active_at IS NOT NULL AND p_last_active_at > now() - interval '15 minutes');
$function$;

CREATE OR REPLACE FUNCTION public.dating_search_cards(
  p_filters jsonb DEFAULT '{}'::jsonb,
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target_gender text;
  v_q text := NULLIF(btrim(coalesce(p_filters->>'query', '')), '');
  v_min_age integer := NULLIF(btrim(coalesce(p_filters->>'min_age', '')), '')::integer;
  v_max_age integer := NULLIF(btrim(coalesce(p_filters->>'max_age', '')), '')::integer;
  v_cc text := NULLIF(upper(btrim(coalesce(p_filters->>'country_code', ''))), '');
  v_city text := NULLIF(btrim(coalesce(p_filters->>'city', '')), '');
  v_marital text := NULLIF(lower(btrim(coalesce(p_filters->>'marital_status', ''))), '');
  v_goal text := NULLIF(lower(btrim(coalesce(p_filters->>'looking_for', ''))), '');
  v_interest text := NULLIF(btrim(coalesce(p_filters->>'interest', '')), '');
  v_online_only boolean := COALESCE((p_filters->>'online_only')::boolean, false);
  v_favorites_only boolean := COALESCE((p_filters->>'favorites_only')::boolean, false);
  v_seed text := COALESCE(NULLIF(btrim(coalesce(p_filters->>'seed', '')), ''), to_char(now(), 'YYYYMMDDHH24MI'));
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 60);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer := 0;
  v_cards jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  v_target_gender := CASE WHEN v_me.gender = 'male' THEN 'female' ELSE 'male' END;

  SELECT count(*)::integer INTO v_total
  FROM famo_private.dating_profiles c
  WHERE c.id <> v_me.id
    AND c.gender = v_target_gender
    AND c.is_paused = false
    AND c.is_banned = false
    AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
    AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
    AND (v_q IS NULL OR c.display_name ILIKE '%' || v_q || '%' OR c.city ILIKE '%' || v_q || '%' OR c.bio ILIKE '%' || v_q || '%')
    AND (v_min_age IS NULL OR c.age >= v_min_age)
    AND (v_max_age IS NULL OR c.age <= v_max_age)
    AND (v_cc IS NULL OR c.country_code = v_cc)
    AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
    AND (v_marital IS NULL OR c.marital_status = v_marital)
    AND (v_goal IS NULL OR c.looking_for = v_goal)
    AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
    AND (NOT v_online_only OR famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online))
    AND (NOT v_favorites_only OR EXISTS (
      SELECT 1 FROM famo_private.dating_favorites df WHERE df.user_id = v_uid AND df.target_player_id = c.id
    ));

  WITH matched AS (
    SELECT
      c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
      c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
      c.is_demo,
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
      famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
      c.last_active_at,
      EXISTS (
        SELECT 1 FROM famo_private.dating_favorites df
        WHERE df.user_id = v_uid AND df.target_player_id = c.id
      ) AS is_favorite,
      CASE
        WHEN c.country_code = v_me.country_code AND lower(coalesce(c.city, '')) = lower(coalesce(v_me.city, '')) AND coalesce(v_me.city, '') <> '' THEN 0
        WHEN c.country_code = v_me.country_code THEN 1
        WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
        ELSE 3
      END AS geo_tier,
      (
        (CASE WHEN c.country_code = v_me.country_code AND lower(coalesce(c.city, '')) = lower(coalesce(v_me.city, '')) AND coalesce(v_me.city, '') <> '' THEN 40 ELSE 0 END)
        + (CASE WHEN c.country_code = v_me.country_code THEN 25 ELSE 0 END)
        + (CASE WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 12 ELSE 0 END)
        + (CASE WHEN c.looking_for = v_me.looking_for THEN 15 ELSE 0 END)
        + (CASE WHEN abs(c.age - v_me.age) <= 5 THEN 10 ELSE 0 END)
      ) AS rec_score,
      famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
      (SELECT sw.direction FROM famo_private.dating_swipes sw WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id) AS my_swipe_direction,
      (
        SELECT dm.id FROM famo_private.dating_matches dm
        WHERE dm.status = 'active'
          AND ((dm.player_low = v_me.id AND dm.player_high = c.id) OR (dm.player_low = c.id AND dm.player_high = v_me.id))
        LIMIT 1
      ) AS match_id
    FROM famo_private.dating_profiles c
    WHERE c.id <> v_me.id
      AND c.gender = v_target_gender
      AND c.is_paused = false
      AND c.is_banned = false
      AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
      AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
      AND (v_q IS NULL OR c.display_name ILIKE '%' || v_q || '%' OR c.city ILIKE '%' || v_q || '%' OR c.bio ILIKE '%' || v_q || '%')
      AND (v_min_age IS NULL OR c.age >= v_min_age)
      AND (v_max_age IS NULL OR c.age <= v_max_age)
      AND (v_cc IS NULL OR c.country_code = v_cc)
      AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
      AND (v_marital IS NULL OR c.marital_status = v_marital)
      AND (v_goal IS NULL OR c.looking_for = v_goal)
      AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'))
      AND (NOT v_online_only OR famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online))
      AND (NOT v_favorites_only OR EXISTS (
        SELECT 1 FROM famo_private.dating_favorites df WHERE df.user_id = v_uid AND df.target_player_id = c.id
      ))
    ORDER BY
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
      famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) DESC,
      (c.last_active_at IS NOT NULL AND c.last_active_at > now() - interval '24 hours') DESC,
      rec_score DESC,
      md5(c.id::text || ':' || v_seed) ASC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
    'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
    'marital_status', e.marital_status, 'looking_for', e.looking_for,
    'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
    'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
    'is_favorite', e.is_favorite, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
    'my_swipe_direction', e.my_swipe_direction, 'is_matched', (e.match_id IS NOT NULL), 'match_id', e.match_id,
    'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
    'photo_total_count', (e.photo_bundle->>'total_count')::integer
  )), '[]'::jsonb) INTO v_cards FROM matched e;

  RETURN jsonb_build_object(
    'success', true,
    'total_count', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'has_more', (v_offset + jsonb_array_length(v_cards)) < v_total,
    'cards', v_cards,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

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
      c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
      famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
      c.last_active_at,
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
    ORDER BY
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
      famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) DESC,
      geo_tier ASC, age_diff ASC, c.last_active_at DESC
    LIMIT v_limit
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
    'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
    'marital_status', e.marital_status, 'looking_for', e.looking_for,
    'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
    'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
    'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
    'photos', e.photo_bundle->'photos', 'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
    'photo_total_count', (e.photo_bundle->>'total_count')::integer
  )), '[]'::jsonb) INTO v_cards FROM eligible e;

  -- Pass 2: recycle previously passed cards (never likes/matches/blocks)
  IF jsonb_array_length(v_cards) = 0 AND v_passed_count > 0 THEN
    WITH recycled AS (
      SELECT
        c.id, c.display_name, c.gender, c.age, c.country_code, c.city, c.bio,
        c.marital_status, c.looking_for, c.interests, c.icebreaker_question, c.icebreaker_answer,
        c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
        famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
        c.last_active_at,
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
      'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
      'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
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
        c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
        famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
        c.last_active_at,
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
      'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
      'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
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
          c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
          famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
          c.last_active_at,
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
        'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
        'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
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
          c.is_demo, (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
          famo_private.dating_is_profile_online(c.last_active_at, c.admin_force_online) AS is_online,
          c.last_active_at,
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
        'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'is_online', e.is_online,
        'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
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

CREATE OR REPLACE FUNCTION public.dating_get_shared_card(p_player_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_has_me boolean := false;
  v_target famo_private.dating_profiles;
  v_photo_bundle jsonb;
  v_my_dir text := NULL;
  v_match_id uuid := NULL;
  v_is_matched boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
  END IF;

  SELECT * INTO v_target
  FROM famo_private.dating_profiles
  WHERE id = p_player_id
    AND is_banned = false
    AND is_paused = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;
  v_has_me := FOUND;

  IF v_has_me AND v_me.id <> v_target.id THEN
    IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
    END IF;
  END IF;

  IF v_uid IS NOT NULL AND v_target.user_id IS NOT NULL AND v_target.user_id <> v_uid THEN
    IF EXISTS (
      SELECT 1 FROM public.blocks blk
      WHERE (blk.blocker = v_uid AND blk.blocked = v_target.user_id)
         OR (blk.blocker = v_target.user_id AND blk.blocked = v_uid)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
    END IF;
  END IF;

  v_photo_bundle := famo_private.dating_visible_photos_json(
    v_target.id,
    CASE WHEN v_has_me THEN v_me.id ELSE NULL END
  );

  IF v_has_me AND v_me.id <> v_target.id THEN
    SELECT sw.direction INTO v_my_dir
    FROM famo_private.dating_swipes sw
    WHERE sw.actor_player_id = v_me.id
      AND sw.target_player_id = v_target.id;

    SELECT m.id INTO v_match_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND m.player_low = least(v_me.id, v_target.id)
      AND m.player_high = greatest(v_me.id, v_target.id);

    v_is_matched := (v_match_id IS NOT NULL);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'enrolled', v_has_me,
    'card', jsonb_build_object(
      'player_id', v_target.id,
      'display_name', v_target.display_name,
      'gender', v_target.gender,
      'age', v_target.age,
      'country_code', v_target.country_code,
      'city', v_target.city,
      'bio', v_target.bio,
      'marital_status', v_target.marital_status,
      'looking_for', v_target.looking_for,
      'interests', to_jsonb(v_target.interests),
      'icebreaker_question', v_target.icebreaker_question,
      'icebreaker_answer', v_target.icebreaker_answer,
      'is_online', famo_private.dating_is_profile_online(v_target.last_active_at, v_target.admin_force_online),
      'last_active_at', v_target.last_active_at,
      'photos_hidden', COALESCE((v_photo_bundle->>'photos_hidden')::boolean, false),
      'photos', COALESCE(v_photo_bundle->'photos', '[]'::jsonb),
      'is_self', (v_has_me AND v_me.id = v_target.id),
      'my_swipe_direction', v_my_dir,
      'is_matched', v_is_matched,
      'match_id', v_match_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_get_messages(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer_id uuid;
  v_peer famo_private.dating_profiles;
  v_msgs jsonb := '[]'::jsonb;
  v_my_access text := 'default';
  v_quotas jsonb;
  v_can_chat boolean := false;
  v_has_sent_in_thread boolean := false;
  v_can_read boolean := false;
  v_can_send boolean := false;
  v_w_msg integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, v_match.id);

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);
  v_w_msg := GREATEST(0, COALESCE(v_me.welcome_messages_remaining, 0));

  SELECT EXISTS (
    SELECT 1
    FROM famo_private.dating_messages dm
    WHERE dm.match_id = v_match.id
      AND dm.sender_player_id = v_me.id
  ) INTO v_has_sent_in_thread;

  v_can_read := (v_can_chat OR v_has_sent_in_thread);
  v_can_send := (v_can_chat OR v_w_msg > 0);

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  IF v_can_read THEN
    UPDATE famo_private.dating_messages
    SET read_at = now()
    WHERE match_id = v_match.id
      AND sender_player_id = v_peer_id
      AND read_at IS NULL;
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', dm.id,
        'body', CASE
          WHEN v_can_read OR dm.sender_player_id = v_me.id THEN dm.body
          ELSE ''
        END,
        'preview_snippet', CASE
          WHEN v_can_read OR dm.sender_player_id = v_me.id THEN NULL
          WHEN char_length(dm.body) > 22 THEN left(dm.body, 22) || '…'
          ELSE dm.body
        END,
        'is_locked', (NOT v_can_read AND dm.sender_player_id <> v_me.id),
        'kind', dm.kind,
        'is_mine', (dm.sender_player_id = v_me.id),
        'created_at', dm.created_at
      )
      ORDER BY dm.created_at ASC, dm.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_msgs
  FROM (
    SELECT * FROM famo_private.dating_messages
    WHERE match_id = v_match.id
    ORDER BY created_at DESC, id DESC
    LIMIT 120
  ) dm;

  SELECT coalesce(pm.access_state, 'default')
  INTO v_my_access
  FROM famo_private.dating_photo_permissions pm
  WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = v_peer_id;

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match.id,
    'messages_locked', NOT v_can_read,
    'thread_unlocked', v_can_read,
    'can_read_thread', v_can_read,
    'can_send_message', v_can_send,
    'has_sent_in_thread', v_has_sent_in_thread,
    'welcome_messages_remaining', v_w_msg,
    'my_photo_access_for_peer', coalesce(v_my_access, 'default'),
    'peer', jsonb_build_object(
      'player_id', v_peer.id,
      'display_name', v_peer.display_name,
      'gender', v_peer.gender,
      'age', v_peer.age,
      'country_code', v_peer.country_code,
      'city', v_peer.city,
      'bio', v_peer.bio,
      'marital_status', v_peer.marital_status,
      'looking_for', v_peer.looking_for,
      'interests', to_jsonb(v_peer.interests),
      'icebreaker_question', v_peer.icebreaker_question,
      'icebreaker_answer', v_peer.icebreaker_answer,
      'is_demo', v_peer.is_demo,
      'ai_reply_enabled', (v_peer.ai_reply_enabled AND NOT v_peer.is_paused AND NOT v_peer.is_banned),
      'is_online', famo_private.dating_is_profile_online(v_peer.last_active_at, v_peer.admin_force_online),
      'last_active_at', v_peer.last_active_at,
      'photo_bundle', famo_private.dating_visible_photos_json(v_peer.id, v_me.id)
    ),
    'messages', v_msgs,
    'entitlements', v_quotas
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_quotas jsonb;
  v_clear_likes boolean := false;
  v_can_chat boolean := false;
  v_matches jsonb := '[]'::jsonb;
  v_likes jsonb := '[]'::jsonb;
  v_my_likes jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, NULL);

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_clear_likes := coalesce((v_quotas->>'can_see_likes_clear')::boolean, false);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);

  WITH my_matches AS (
    SELECT
      m.id AS match_id,
      m.last_message_at,
      m.created_at,
      CASE WHEN m.player_low = v_me.id THEN m.player_high ELSE m.player_low END AS peer_id,
      (
        v_can_chat OR EXISTS (
          SELECT 1
          FROM famo_private.dating_messages dm2
          WHERE dm2.match_id = m.id
            AND dm2.sender_player_id = v_me.id
        )
      ) AS can_read_thread
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND (m.player_low = v_me.id OR m.player_high = v_me.id)
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'match_id', mm.match_id,
        'last_message_at', mm.last_message_at,
        'created_at', mm.created_at,
        'is_message_locked', NOT mm.can_read_thread,
        'thread_unlocked', mm.can_read_thread,
        'can_read_thread', mm.can_read_thread,
        'unread_count', (
          SELECT count(*)::integer FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
            AND dm.sender_player_id <> v_me.id
            AND dm.read_at IS NULL
        ),
        'last_message', (
          SELECT jsonb_build_object(
            'body', CASE
              WHEN mm.can_read_thread OR dm.sender_player_id = v_me.id THEN dm.body
              WHEN dm.kind = 'profile_share' THEN dm.body
              WHEN char_length(dm.body) > 26 THEN left(dm.body, 26) || '…'
              ELSE dm.body
            END,
            'kind', dm.kind,
            'is_mine', dm.sender_player_id = v_me.id,
            'is_locked', (NOT mm.can_read_thread AND dm.sender_player_id <> v_me.id),
            'created_at', dm.created_at
          )
          FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
          ORDER BY dm.created_at DESC, dm.id DESC
          LIMIT 1
        ),
        'my_photo_access_for_peer', coalesce(
          (
            SELECT pm.access_state
            FROM famo_private.dating_photo_permissions pm
            WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = p.id
          ),
          'default'
        ),
        'peer', jsonb_build_object(
          'player_id', p.id,
          'display_name', p.display_name,
          'gender', p.gender,
          'age', p.age,
          'country_code', p.country_code,
          'city', p.city,
          'bio', p.bio,
          'marital_status', p.marital_status,
          'looking_for', p.looking_for,
          'interests', to_jsonb(p.interests),
          'icebreaker_question', p.icebreaker_question,
          'icebreaker_answer', p.icebreaker_answer,
          'is_demo', p.is_demo,
          'ai_reply_enabled', p.ai_reply_enabled,
          'is_online', famo_private.dating_is_profile_online(p.last_active_at, p.admin_force_online),
          'last_active_at', p.last_active_at,
          'photo_bundle', famo_private.dating_visible_photos_json(p.id, v_me.id)
        )
      )
      ORDER BY mm.last_message_at DESC, mm.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_matches
  FROM my_matches mm
  JOIN famo_private.dating_profiles p ON p.id = mm.peer_id
  WHERE p.is_banned = false
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.display_name ELSE left(p.display_name, 1) || '***' END,
        'age', p.age,
        'country_code', p.country_code,
        'city', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.city ELSE '' END,
        'direction', sw.direction,
        'blurred', NOT (v_clear_likes OR sw.direction = 'super_like'),
        'photo_url', CASE
          WHEN v_clear_likes OR sw.direction = 'super_like'
            THEN (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url')
          ELSE NULL
        END,
        'liked_at', sw.created_at
      )
      ORDER BY sw.direction = 'super_like' DESC, sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_paused = false
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = p.id
    );

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', p.display_name,
        'age', p.age,
        'country_code', p.country_code,
        'city', p.city,
        'direction', sw.direction,
        'liked_at', sw.created_at,
        'is_online', famo_private.dating_is_profile_online(p.last_active_at, p.admin_force_online),
        'last_active_at', p.last_active_at,
        'photo_url', (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url'),
        'is_matched', (m.id IS NOT NULL),
        'match_id', m.id
      )
      ORDER BY sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_my_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.target_player_id
  LEFT JOIN famo_private.dating_matches m
    ON m.status = 'active'
   AND m.player_low = least(v_me.id, p.id)
   AND m.player_high = greatest(v_me.id, p.id)
  WHERE sw.actor_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  RETURN jsonb_build_object(
    'success', true,
    'matches', v_matches,
    'likes_you', v_likes,
    'my_likes', v_my_likes,
    'entitlements', v_quotas
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_dating_game_manage(p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := btrim(coalesce(p_payload->>'search', ''));
  v_report_status_filter text := lower(btrim(coalesce(p_payload->>'status', 'all')));
  v_target_uid uuid;
  v_player_id uuid;
  v_card famo_private.dating_profiles%ROWTYPE;
  v_acc_name text;
  v_acc_profile_id bigint;
  v_acc_avatar_url text;
  v_acc_email text;
  v_acc_has_email boolean := false;
  v_acc_gender text;
  v_acc_age integer;
  v_acc_cc text;
  v_reserved_id uuid;
  v_display_name text;
  v_gender text;
  v_age integer;
  v_cc text;
  v_city text;
  v_marital text;
  v_goal text;
  v_bio text;
  v_interests text[];
  v_iq text;
  v_ia text;
  v_lock_extra boolean;
  v_ai_reply boolean;
  v_force_online boolean;
  v_bulk_online boolean;
  v_updated_count integer := 0;
  v_clean_photos jsonb := '[]'::jsonb;
  v_photo_count integer := 0;
  v_card_photos jsonb := '[]'::jsonb;
  v_report_id bigint;
  v_status text;
  v_note text;
  v_enforcement text;
  v_reported_pid uuid;
  v_reported_uid uuid;
  v_stats jsonb;
  v_cards jsonb;
  v_reports jsonb;
  v_accounts_with_email jsonb;
  v_accounts_without_email jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_ai_staff_unlimited(v_uid) THEN
    RAISE EXCEPTION 'staff_access_required' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'seed_demos' THEN
    RETURN famo_private.seed_famo_crush_demo_players();

  ELSIF p_action = 'prepare_card' THEN
    v_target_uid := NULLIF(btrim(coalesce(p_payload->>'user_id', '')), '')::uuid;
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;

    IF v_player_id IS NOT NULL THEN
      SELECT dp.*
      INTO v_card
      FROM famo_private.dating_profiles dp
      WHERE dp.id = v_player_id;
    ELSIF v_target_uid IS NOT NULL THEN
      SELECT dp.*
      INTO v_card
      FROM famo_private.dating_profiles dp
      WHERE dp.user_id = v_target_uid;
    END IF;

    IF v_card.id IS NOT NULL THEN
      IF v_card.user_id IS NOT NULL THEN
        SELECT
          p.name,
          p.profile_id,
          p.avatar_url,
          NULLIF(btrim(au.email), ''),
          (au.email IS NOT NULL AND btrim(au.email) <> '')
        INTO
          v_acc_name,
          v_acc_profile_id,
          v_acc_avatar_url,
          v_acc_email,
          v_acc_has_email
        FROM public.profiles p
        LEFT JOIN auth.users au ON au.id = p.id
        WHERE p.id = v_card.user_id;
      END IF;

      -- Real registered Famo user cards (non-demo with email) are protected from staff edits
      IF coalesce(v_card.is_demo, false) = false AND coalesce(v_acc_has_email, false) = true THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', ph.id,
            'photo_url', ph.photo_url,
            'storage_path', ph.storage_path,
            'is_primary', ph.is_primary,
            'sort_order', ph.sort_order
          )
          ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC
        ),
        '[]'::jsonb
      )
      INTO v_card_photos
      FROM famo_private.dating_photos ph
      WHERE ph.player_id = v_card.id;

      RETURN jsonb_build_object(
        'success', true,
        'enrolled', true,
        'player_id', v_card.id,
        'user_id', v_card.user_id,
        'is_demo', v_card.is_demo,
        'account_name', coalesce(v_acc_name, v_card.display_name),
        'account_profile_id', v_acc_profile_id,
        'account_avatar_url', v_acc_avatar_url,
        'account_email', v_acc_email,
        'card', jsonb_build_object(
          'player_id', v_card.id,
          'display_name', v_card.display_name,
          'gender', v_card.gender,
          'age', v_card.age,
          'country_code', v_card.country_code,
          'city', v_card.city,
          'marital_status', v_card.marital_status,
          'looking_for', v_card.looking_for,
          'bio', v_card.bio,
          'interests', to_jsonb(coalesce(v_card.interests, '{}'::text[])),
          'icebreaker_question', v_card.icebreaker_question,
          'icebreaker_answer', v_card.icebreaker_answer,
          'lock_extra_photos_by_default', v_card.lock_extra_photos_by_default,
          'ai_reply_enabled', v_card.ai_reply_enabled,
          'admin_force_online', coalesce(v_card.admin_force_online, false),
          'is_online', famo_private.dating_is_profile_online(v_card.last_active_at, v_card.admin_force_online),
          'last_active_at', v_card.last_active_at,
          'is_banned', v_card.is_banned,
          'photos', v_card_photos
        )
      );
    END IF;

    -- Case 2: Brand-new standalone demo persona created from Admin
    IF v_target_uid IS NULL AND coalesce((p_payload->>'create_standalone_demo')::boolean, false) = true THEN
      RETURN jsonb_build_object(
        'success', true,
        'enrolled', false,
        'player_id', gen_random_uuid(),
        'user_id', NULL,
        'is_demo', true,
        'account_name', NULL,
        'account_profile_id', NULL,
        'account_avatar_url', NULL,
        'account_email', NULL,
        'suggested_gender', 'female',
        'suggested_age', 26,
        'suggested_country', 'NO'
      );
    END IF;

    IF v_target_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    -- Case 3: Enrolling an existing No-Email test account
    SELECT
      p.name,
      p.profile_id,
      p.avatar_url,
      NULLIF(btrim(au.email), ''),
      (au.email IS NOT NULL AND btrim(au.email) <> ''),
      lower(coalesce(NULLIF(btrim(p.gender), ''), '')),
      p.age,
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), 'NO'))
    INTO
      v_acc_name,
      v_acc_profile_id,
      v_acc_avatar_url,
      v_acc_email,
      v_acc_has_email,
      v_acc_gender,
      v_acc_age,
      v_acc_cc
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    WHERE p.id = v_target_uid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;

    IF coalesce(v_acc_has_email, false) = true THEN
      RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
    END IF;

    INSERT INTO famo_private.dating_reserved_ids (user_id)
    VALUES (v_target_uid)
    ON CONFLICT (user_id) DO UPDATE
      SET created_at = famo_private.dating_reserved_ids.created_at
    RETURNING player_id INTO v_player_id;

    RETURN jsonb_build_object(
      'success', true,
      'enrolled', false,
      'player_id', v_player_id,
      'user_id', v_target_uid,
      'is_demo', true,
      'account_name', v_acc_name,
      'account_profile_id', v_acc_profile_id,
      'account_avatar_url', v_acc_avatar_url,
      'account_email', v_acc_email,
      'suggested_gender', CASE WHEN v_acc_gender IN ('male', 'female') THEN v_acc_gender ELSE 'male' END,
      'suggested_age', CASE WHEN coalesce(v_acc_age, 0) BETWEEN 18 AND 80 THEN v_acc_age ELSE 26 END,
      'suggested_country', CASE WHEN char_length(coalesce(v_acc_cc, '')) = 2 THEN v_acc_cc ELSE 'NO' END
    );

  ELSIF p_action IN ('save_game_profile', 'enroll_user') THEN
    v_target_uid := NULLIF(btrim(coalesce(p_payload->>'user_id', '')), '')::uuid;
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;

    v_display_name := left(btrim(coalesce(p_payload->>'display_name', '')), 40);
    IF char_length(v_display_name) < 2 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_display_name');
    END IF;

    v_gender := lower(btrim(coalesce(p_payload->>'gender', 'male')));
    IF v_gender NOT IN ('male', 'female') THEN
      v_gender := 'male';
    END IF;

    v_age := coalesce(NULLIF(btrim(coalesce(p_payload->>'age', '')), '')::integer, 26);
    v_age := greatest(18, least(80, v_age));

    v_cc := upper(btrim(coalesce(p_payload->>'country_code', 'NO')));
    IF char_length(v_cc) <> 2 THEN
      v_cc := 'NO';
    END IF;

    v_city := left(btrim(coalesce(p_payload->>'city', '')), 80);

    v_marital := lower(btrim(coalesce(p_payload->>'marital_status', 'single')));
    IF v_marital NOT IN ('single', 'divorced', 'widowed', 'separated') THEN
      v_marital := 'single';
    END IF;

    v_goal := lower(btrim(coalesce(p_payload->>'looking_for', 'serious')));
    IF v_goal NOT IN ('marriage', 'serious', 'friendship', 'chat') THEN
      v_goal := 'serious';
    END IF;

    v_bio := left(btrim(coalesce(p_payload->>'bio', '')), 500);
    v_iq := left(btrim(coalesce(p_payload->>'icebreaker_question', '')), 160);
    v_ia := left(btrim(coalesce(p_payload->>'icebreaker_answer', '')), 240);
    v_lock_extra := coalesce((p_payload->>'lock_extra_photos_by_default')::boolean, true);

    IF p_payload ? 'ai_reply_enabled' THEN
      v_ai_reply := coalesce((p_payload->>'ai_reply_enabled')::boolean, true);
    ELSE
      v_ai_reply := NULL;
    END IF;

    IF p_payload ? 'admin_force_online' THEN
      v_force_online := coalesce((p_payload->>'admin_force_online')::boolean, false);
    ELSE
      v_force_online := NULL;
    END IF;

    IF jsonb_typeof(p_payload->'interests') = 'array' THEN
      SELECT coalesce(array_agg(left(btrim(val), 32)), '{}'::text[])
      INTO v_interests
      FROM (
        SELECT val
        FROM jsonb_array_elements_text(p_payload->'interests') AS val
        WHERE char_length(btrim(val)) > 0
        LIMIT 8
      ) i;
    ELSE
      v_interests := '{}'::text[];
    END IF;

    IF jsonb_typeof(p_payload->'photos') = 'array' THEN
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'photo_url', btrim(elem->>'photo_url'),
            'storage_path', NULLIF(btrim(coalesce(elem->>'storage_path', '')), '')
          )
          ORDER BY ord ASC
        ),
        '[]'::jsonb
      )
      INTO v_clean_photos
      FROM (
        SELECT elem, ord
        FROM jsonb_array_elements(p_payload->'photos') WITH ORDINALITY AS t(elem, ord)
        WHERE char_length(btrim(coalesce(elem->>'photo_url', ''))) > 0
        LIMIT 6
      ) clean;
    END IF;

    v_photo_count := jsonb_array_length(v_clean_photos);
    IF v_photo_count < 1 THEN
      RETURN jsonb_build_object('success', false, 'error', 'min_one_photo_required');
    END IF;

    IF v_target_uid IS NOT NULL THEN
      SELECT (au.email IS NOT NULL AND btrim(au.email) <> '')
      INTO v_acc_has_email
      FROM public.profiles p
      LEFT JOIN auth.users au ON au.id = p.id
      WHERE p.id = v_target_uid;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
      END IF;

      IF coalesce(v_acc_has_email, false) = true THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      SELECT dp.id INTO v_player_id
      FROM famo_private.dating_profiles dp
      WHERE dp.user_id = v_target_uid;

      IF v_player_id IS NULL THEN
        SELECT dr.player_id INTO v_reserved_id
        FROM famo_private.dating_reserved_ids dr
        WHERE dr.user_id = v_target_uid;

        v_player_id := coalesce(v_reserved_id, NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid, gen_random_uuid());
      END IF;

      INSERT INTO famo_private.dating_profiles (
        id, user_id, is_demo, display_name, gender, age, country_code, city,
        marital_status, looking_for, bio, interests,
        icebreaker_question, icebreaker_answer,
        lock_extra_photos_by_default, ai_reply_enabled, admin_force_online,
        is_paused, is_banned, last_active_at, updated_at
      )
      VALUES (
        v_player_id, v_target_uid, true, v_display_name, v_gender, v_age, v_cc, v_city,
        v_marital, v_goal, v_bio, v_interests,
        v_iq, v_ia,
        v_lock_extra, coalesce(v_ai_reply, true), coalesce(v_force_online, false),
        false, false, now(), now()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        is_demo = true,
        display_name = EXCLUDED.display_name,
        gender = EXCLUDED.gender,
        age = EXCLUDED.age,
        country_code = EXCLUDED.country_code,
        city = EXCLUDED.city,
        marital_status = EXCLUDED.marital_status,
        looking_for = EXCLUDED.looking_for,
        bio = EXCLUDED.bio,
        interests = EXCLUDED.interests,
        icebreaker_question = EXCLUDED.icebreaker_question,
        icebreaker_answer = EXCLUDED.icebreaker_answer,
        lock_extra_photos_by_default = EXCLUDED.lock_extra_photos_by_default,
        ai_reply_enabled = CASE WHEN v_ai_reply IS NULL THEN famo_private.dating_profiles.ai_reply_enabled ELSE v_ai_reply END,
        admin_force_online = CASE WHEN v_force_online IS NULL THEN famo_private.dating_profiles.admin_force_online ELSE v_force_online END,
        is_paused = false,
        is_banned = false,
        last_active_at = now(),
        updated_at = now()
      RETURNING id INTO v_player_id;

      DELETE FROM famo_private.dating_reserved_ids WHERE user_id = v_target_uid;

    ELSIF v_player_id IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM famo_private.dating_profiles dp
        JOIN auth.users au ON au.id = dp.user_id
        WHERE dp.id = v_player_id
          AND dp.is_demo = false
          AND btrim(coalesce(au.email, '')) <> ''
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      INSERT INTO famo_private.dating_profiles (
        id, user_id, is_demo, display_name, gender, age, country_code, city,
        marital_status, looking_for, bio, interests,
        icebreaker_question, icebreaker_answer,
        lock_extra_photos_by_default, ai_reply_enabled, admin_force_online,
        is_paused, is_banned, last_active_at, updated_at
      )
      VALUES (
        v_player_id, NULL, true, v_display_name, v_gender, v_age, v_cc, v_city,
        v_marital, v_goal, v_bio, v_interests,
        v_iq, v_ia,
        v_lock_extra, coalesce(v_ai_reply, true), coalesce(v_force_online, false),
        false, false, now(), now()
      )
      ON CONFLICT (id) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        gender = EXCLUDED.gender,
        age = EXCLUDED.age,
        country_code = EXCLUDED.country_code,
        city = EXCLUDED.city,
        marital_status = EXCLUDED.marital_status,
        looking_for = EXCLUDED.looking_for,
        bio = EXCLUDED.bio,
        interests = EXCLUDED.interests,
        icebreaker_question = EXCLUDED.icebreaker_question,
        icebreaker_answer = EXCLUDED.icebreaker_answer,
        lock_extra_photos_by_default = EXCLUDED.lock_extra_photos_by_default,
        ai_reply_enabled = CASE WHEN v_ai_reply IS NULL THEN famo_private.dating_profiles.ai_reply_enabled ELSE v_ai_reply END,
        admin_force_online = CASE WHEN v_force_online IS NULL THEN famo_private.dating_profiles.admin_force_online ELSE v_force_online END,
        is_paused = false,
        is_banned = false,
        last_active_at = now(),
        updated_at = now()
      RETURNING id INTO v_player_id;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_photos WHERE player_id = v_player_id;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '0', true);

    INSERT INTO famo_private.dating_photos (player_id, photo_url, storage_path, sort_order, is_primary)
    SELECT
      v_player_id,
      elem->>'photo_url',
      NULLIF(elem->>'storage_path', ''),
      (ord - 1)::integer,
      (ord = 1)
    FROM jsonb_array_elements(v_clean_photos) WITH ORDINALITY AS t(elem, ord);

    RETURN jsonb_build_object('success', true, 'player_id', v_player_id);

  ELSIF p_action = 'toggle_pause' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET is_paused = NOT is_paused, updated_at = now()
    WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'toggle_ai_reply' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET ai_reply_enabled = NOT ai_reply_enabled, updated_at = now()
    WHERE id = v_player_id
    RETURNING ai_reply_enabled INTO v_ai_reply;
    RETURN jsonb_build_object('success', true, 'ai_reply_enabled', v_ai_reply);

  ELSIF p_action = 'toggle_online' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    SELECT * INTO v_card FROM famo_private.dating_profiles WHERE id = v_player_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
    END IF;
    IF COALESCE(v_card.is_demo, false) = false AND v_card.user_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM auth.users au WHERE au.id = v_card.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
    END IF;
    v_force_online := NOT COALESCE(v_card.admin_force_online, false);
    UPDATE famo_private.dating_profiles
    SET admin_force_online = v_force_online,
        last_active_at = CASE WHEN v_force_online THEN now() ELSE last_active_at END,
        updated_at = now()
    WHERE id = v_player_id
    RETURNING * INTO v_card;
    RETURN jsonb_build_object(
      'success', true,
      'admin_force_online', v_card.admin_force_online,
      'is_online', famo_private.dating_is_profile_online(v_card.last_active_at, v_card.admin_force_online)
    );

  ELSIF p_action = 'set_demos_online' THEN
    v_bulk_online := lower(btrim(coalesce(p_payload->>'online', 'true'))) = 'true';
    UPDATE famo_private.dating_profiles dp
    SET admin_force_online = v_bulk_online,
        last_active_at = CASE WHEN v_bulk_online THEN now() ELSE dp.last_active_at END,
        updated_at = now()
    WHERE dp.is_demo = true OR dp.user_id IS NULL;
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    RETURN jsonb_build_object(
      'success', true,
      'online', v_bulk_online,
      'updated_count', v_updated_count
    );

  ELSIF p_action = 'toggle_ban_card' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET
      is_banned = NOT is_banned,
      is_paused = CASE WHEN NOT is_banned THEN true ELSE is_paused END,
      updated_at = now()
    WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'remove_player' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_profiles WHERE id = v_player_id;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '0', true);
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'reset_demo_swipes' THEN
    DELETE FROM famo_private.dating_swipes sw
    USING famo_private.dating_profiles me
    WHERE sw.actor_player_id = me.id
      AND me.user_id IS NOT NULL
      AND (p_payload->>'only_mine' IS DISTINCT FROM 'true' OR me.user_id = v_uid);
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'moderate_report' THEN
    v_report_id := NULLIF(btrim(coalesce(p_payload->>'report_id', '')), '')::bigint;
    IF v_report_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'report_id_required');
    END IF;

    v_status := lower(btrim(coalesce(p_payload->>'status', 'resolved')));
    IF v_status NOT IN ('pending', 'reviewed', 'resolved', 'dismissed') THEN
      v_status := 'resolved';
    END IF;
    v_note := left(btrim(coalesce(p_payload->>'admin_note', '')), 500);
    v_enforcement := lower(btrim(coalesce(p_payload->>'enforcement', 'none')));

    UPDATE famo_private.dating_reports
    SET
      status = v_status,
      admin_note = v_note,
      reviewed_by = v_uid,
      reviewed_at = now()
    WHERE id = v_report_id
    RETURNING reported_player_id INTO v_reported_pid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'report_not_found');
    END IF;

    IF v_reported_pid IS NOT NULL THEN
      IF v_enforcement = 'pause_card' THEN
        UPDATE famo_private.dating_profiles
        SET is_paused = true, updated_at = now()
        WHERE id = v_reported_pid;
      ELSIF v_enforcement IN ('ban_game_card', 'ban_famo_account') THEN
        UPDATE famo_private.dating_profiles
        SET is_banned = true, is_paused = true, updated_at = now()
        WHERE id = v_reported_pid
        RETURNING user_id INTO v_reported_uid;

        UPDATE famo_private.dating_matches
        SET status = 'unmatched'
        WHERE player_low = v_reported_pid OR player_high = v_reported_pid;

        IF v_enforcement = 'ban_famo_account' AND v_reported_uid IS NOT NULL THEN
          INSERT INTO public.user_bans (user_id, banned_until, reason, is_active, banned_by)
          VALUES (
            v_reported_uid,
            NULL,
            coalesce(NULLIF(v_note, ''), 'Famo Crush moderation ban'),
            true,
            v_uid
          )
          ON CONFLICT (user_id) DO UPDATE SET
            banned_until = NULL,
            reason = EXCLUDED.reason,
            is_active = true,
            banned_by = EXCLUDED.banned_by;
        END IF;
      END IF;
    END IF;

    RETURN jsonb_build_object('success', true, 'report_id', v_report_id, 'status', v_status, 'enforcement', v_enforcement);
  END IF;

  -- Build Crush Reports List (shared by 'list_reports' and 'dashboard')
  SELECT coalesce(jsonb_agg(rep), '[]'::jsonb)
  INTO v_reports
  FROM (
    SELECT
      r.id,
      r.reason,
      r.details,
      r.status,
      r.admin_note,
      r.created_at,
      r.reviewed_at,
      CASE WHEN rep_dp.id IS NOT NULL THEN jsonb_build_object(
        'player_id', rep_dp.id,
        'display_name', rep_dp.display_name,
        'gender', rep_dp.gender,
        'age', rep_dp.age,
        'is_demo', rep_dp.is_demo,
        'primary_photo_url', (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = rep_dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1),
        'user_id', rep_dp.user_id,
        'account_name', rep_prof.name,
        'account_profile_id', rep_prof.profile_id,
        'account_avatar_url', rep_prof.avatar_url,
        'account_email', NULLIF(btrim(rep_au.email), ''),
        'has_email', (rep_au.email IS NOT NULL AND btrim(rep_au.email) <> '')
      ) ELSE NULL END AS reporter,
      CASE WHEN tgt_dp.id IS NOT NULL THEN jsonb_build_object(
        'player_id', tgt_dp.id,
        'display_name', tgt_dp.display_name,
        'gender', tgt_dp.gender,
        'age', tgt_dp.age,
        'is_demo', tgt_dp.is_demo,
        'is_paused', tgt_dp.is_paused,
        'is_banned', tgt_dp.is_banned,
        'primary_photo_url', (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = tgt_dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1),
        'user_id', tgt_dp.user_id,
        'account_name', tgt_prof.name,
        'account_profile_id', tgt_prof.profile_id,
        'account_avatar_url', tgt_prof.avatar_url,
        'account_email', NULLIF(btrim(tgt_au.email), ''),
        'has_email', (tgt_au.email IS NOT NULL AND btrim(tgt_au.email) <> ''),
        'account_is_banned', EXISTS (
          SELECT 1 FROM public.user_bans ub
          WHERE ub.user_id = tgt_dp.user_id
            AND ub.is_active = true
            AND (ub.banned_until IS NULL OR ub.banned_until > now())
        )
      ) ELSE NULL END AS reported,
      coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', msg.id,
              'sender_player_id', msg.sender_player_id,
              'sender_name', CASE
                WHEN msg.sender_player_id = r.reporter_player_id THEN coalesce(rep_dp.display_name, 'Reporter')
                ELSE coalesce(tgt_dp.display_name, 'Reported')
              END,
              'is_reported_sender', (msg.sender_player_id = r.reported_player_id),
              'body', msg.body,
              'kind', msg.kind,
              'created_at', msg.created_at
            )
            ORDER BY msg.created_at ASC, msg.id ASC
          )
          FROM (
            SELECT dm.*
            FROM famo_private.dating_messages dm
            JOIN famo_private.dating_matches mt ON mt.id = dm.match_id
            WHERE r.reporter_player_id IS NOT NULL
              AND r.reported_player_id IS NOT NULL
              AND mt.player_low = least(r.reporter_player_id, r.reported_player_id)
              AND mt.player_high = greatest(r.reporter_player_id, r.reported_player_id)
            ORDER BY dm.created_at DESC, dm.id DESC
            LIMIT 25
          ) msg
        ),
        '[]'::jsonb
      ) AS recent_messages
    FROM famo_private.dating_reports r
    LEFT JOIN famo_private.dating_profiles rep_dp ON rep_dp.id = r.reporter_player_id
    LEFT JOIN public.profiles rep_prof ON rep_prof.id = rep_dp.user_id
    LEFT JOIN auth.users rep_au ON rep_au.id = rep_dp.user_id
    LEFT JOIN famo_private.dating_profiles tgt_dp ON tgt_dp.id = r.reported_player_id
    LEFT JOIN public.profiles tgt_prof ON tgt_prof.id = tgt_dp.user_id
    LEFT JOIN auth.users tgt_au ON tgt_au.id = tgt_dp.user_id
    WHERE (v_report_status_filter = 'all' OR v_report_status_filter = '' OR lower(r.status) = v_report_status_filter)
      AND (
        v_search = ''
        OR coalesce(r.reason, '') ILIKE '%' || v_search || '%'
        OR coalesce(r.details, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_dp.display_name, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_prof.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_au.email, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_dp.display_name, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_prof.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_au.email, '') ILIKE '%' || v_search || '%'
        OR rep_prof.profile_id::text = v_search
        OR tgt_prof.profile_id::text = v_search
      )
    ORDER BY (r.status = 'pending') DESC, r.created_at DESC
    LIMIT 100
  ) rep;

  IF p_action = 'list_reports' THEN
    RETURN jsonb_build_object(
      'success', true,
      'reports', v_reports,
      'pending_count', (SELECT count(*)::integer FROM famo_private.dating_reports WHERE status = 'pending')
    );
  END IF;

  -- Default: 'dashboard'
  SELECT jsonb_build_object(
    'total_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_banned = false),
    'male_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'male' AND is_paused = false AND is_banned = false),
    'female_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'female' AND is_paused = false AND is_banned = false),
    'demo_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = true),
    'real_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = false),
    'total_matches', (SELECT count(*) FROM famo_private.dating_matches WHERE status = 'active'),
    'total_messages', (SELECT count(*) FROM famo_private.dating_messages),
    'pending_reports', (SELECT count(*) FROM famo_private.dating_reports WHERE status = 'pending'),
    'accounts_with_email', (
      SELECT count(*)
      FROM public.profiles p
      JOIN auth.users au ON au.id = p.id
      WHERE au.email IS NOT NULL AND btrim(au.email) <> ''
    ),
    'accounts_without_email', (
      SELECT count(*)
      FROM public.profiles p
      LEFT JOIN auth.users au ON au.id = p.id
      WHERE au.email IS NULL OR btrim(au.email) = ''
    )
  ) INTO v_stats;

  SELECT coalesce(jsonb_agg(t), '[]'::jsonb)
  INTO v_cards
  FROM (
    SELECT
      dp.id AS player_id,
      dp.user_id,
      p.name AS account_name,
      p.profile_id AS account_profile_id,
      p.avatar_url AS account_avatar_url,
      p.living_in AS account_living_in,
      coalesce(p.is_vip, false) AS account_is_vip,
      coalesce(p.vip_number, 0) AS account_vip_number,
      NULLIF(btrim(au.email), '') AS account_email,
      (au.email IS NOT NULL AND btrim(au.email) <> '') AS has_email,
      EXISTS (
        SELECT 1 FROM public.user_bans ub
        WHERE ub.user_id = dp.user_id
          AND ub.is_active = true
          AND (ub.banned_until IS NULL OR ub.banned_until > now())
      ) AS account_is_banned,
      dp.display_name,
      dp.gender,
      dp.age,
      dp.country_code,
      dp.city,
      dp.marital_status,
      dp.looking_for,
      dp.bio,
      to_jsonb(coalesce(dp.interests, '{}'::text[])) AS interests,
      dp.icebreaker_question,
      dp.icebreaker_answer,
      dp.lock_extra_photos_by_default,
      dp.ai_reply_enabled,
      coalesce(dp.admin_force_online, false) AS admin_force_online,
      famo_private.dating_is_profile_online(dp.last_active_at, dp.admin_force_online) AS is_online,
      dp.is_demo,
      dp.is_paused,
      dp.is_banned,
      dp.last_active_at,
      (SELECT count(*)::integer FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id) AS photo_count,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS primary_photo_url,
      (SELECT count(*)::integer FROM famo_private.dating_reports rp WHERE rp.reported_player_id = dp.id) AS report_count,
      (SELECT count(*)::integer FROM famo_private.dating_reports rp WHERE rp.reported_player_id = dp.id AND rp.status = 'pending') AS pending_report_count
    FROM famo_private.dating_profiles dp
    LEFT JOIN public.profiles p ON p.id = dp.user_id
    LEFT JOIN auth.users au ON au.id = dp.user_id
    WHERE (
      v_search = ''
      OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
      OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
      OR coalesce(au.email, '') ILIKE '%' || v_search || '%'
      OR p.profile_id::text = v_search
    )
    ORDER BY dp.is_demo ASC, dp.updated_at DESC, dp.created_at DESC
    LIMIT 120
  ) t;

  SELECT coalesce(jsonb_agg(u), '[]'::jsonb)
  INTO v_accounts_with_email
  FROM (
    SELECT
      p.id AS user_id,
      p.profile_id,
      coalesce(NULLIF(btrim(p.name), ''), 'Famo Member') AS name,
      NULLIF(btrim(au.email), '') AS email,
      true AS has_email,
      p.avatar_url,
      lower(coalesce(p.gender, '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(p.living_in_code, ''), NULLIF(p.living_in_country_code, ''), '')) AS country_code,
      coalesce(p.is_vip, false) AS is_vip,
      coalesce(p.vip_number, 0) AS vip_number,
      (dp.id IS NOT NULL) AS is_enrolled,
      dp.id AS game_player_id,
      dp.display_name AS game_display_name,
      dp.gender AS game_gender,
      coalesce(dp.is_demo, false) AS game_is_demo,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) AS game_photo_url
    FROM public.profiles p
    JOIN auth.users au ON au.id = p.id
    LEFT JOIN famo_private.dating_profiles dp ON dp.user_id = p.id
    WHERE au.email IS NOT NULL AND btrim(au.email) <> ''
      AND (
        v_search = ''
        OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(au.email, '') ILIKE '%' || v_search || '%'
        OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
        OR p.profile_id::text = v_search
      )
    ORDER BY (dp.id IS NOT NULL) DESC, coalesce(p.last_seen, p.created_at) DESC NULLS LAST
    LIMIT 80
  ) u;

  SELECT coalesce(jsonb_agg(u), '[]'::jsonb)
  INTO v_accounts_without_email
  FROM (
    SELECT
      p.id AS user_id,
      p.profile_id,
      coalesce(NULLIF(btrim(p.name), ''), 'Famo Member') AS name,
      NULL::text AS email,
      false AS has_email,
      p.avatar_url,
      lower(coalesce(p.gender, '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(p.living_in_code, ''), NULLIF(p.living_in_country_code, ''), '')) AS country_code,
      coalesce(p.is_vip, false) AS is_vip,
      coalesce(p.vip_number, 0) AS vip_number,
      (dp.id IS NOT NULL) AS is_enrolled,
      dp.id AS game_player_id,
      dp.display_name AS game_display_name,
      dp.gender AS game_gender,
      coalesce(dp.is_demo, true) AS game_is_demo,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) AS game_photo_url
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    LEFT JOIN famo_private.dating_profiles dp ON dp.user_id = p.id
    WHERE (au.email IS NULL OR btrim(au.email) = '')
      AND (
        v_search = ''
        OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
        OR p.profile_id::text = v_search
      )
    ORDER BY (dp.id IS NOT NULL) DESC, coalesce(p.last_seen, p.created_at) DESC NULLS LAST
    LIMIT 80
  ) u;

  RETURN jsonb_build_object(
    'success', true,
    'stats', v_stats,
    'cards', v_cards,
    'reports', v_reports,
    'accounts', v_accounts_without_email,
    'accounts_with_email', v_accounts_with_email,
    'accounts_without_email', v_accounts_without_email
  );
END;
$function$;

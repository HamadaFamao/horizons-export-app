-- ============================================================================
-- Migration: 20261115001500_phase5_crush_refinements.sql
-- Purpose:   1. Allow staff to upload custom isolated Famo Crush photos
--            2. Separate admin game profile creation/editing (prepare_card / save_game_profile)
--               without copying real Famo identity/photos
--            3. Show account emails & split accounts with vs without email in Admin dashboard
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Allow staff admins to upload game photos under cards/<player_id>/...
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.dating_owns_photo_path(p_name text, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_uid IS NOT NULL
    AND p_name IS NOT NULL
    AND strpos(p_name, '..') = 0
    AND p_name ~ '^cards/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,140}\.(jpg|jpeg|png|webp)$'
    AND (
      famo_private.is_ai_staff_unlimited(p_uid)
      OR EXISTS (
        SELECT 1 FROM famo_private.dating_profiles dp
        WHERE dp.id::text = (storage.foldername(p_name))[2]
          AND dp.user_id = p_uid
      )
      OR EXISTS (
        SELECT 1 FROM famo_private.dating_reserved_ids dr
        WHERE dr.player_id::text = (storage.foldername(p_name))[2]
          AND dr.user_id = p_uid
      )
    );
$$;

-- ----------------------------------------------------------------------------
-- 2. Upgraded Admin Game Management RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_dating_game_manage(
  p_action text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := btrim(coalesce(p_payload->>'search', ''));
  v_target_uid uuid;
  v_player_id uuid;
  v_card record;
  v_prof record;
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
  v_clean_photos jsonb := '[]'::jsonb;
  v_photo_count integer := 0;
  v_card_photos jsonb := '[]'::jsonb;
  v_stats jsonb;
  v_cards jsonb;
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
          'photos', v_card_photos
        )
      );
    END IF;

    IF v_target_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    -- Read ONLY non-identifying optional demographic hints (never real name, avatar_url, or bio!)
    SELECT
      lower(coalesce(NULLIF(btrim(p.gender), ''), '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), 'NO')) AS cc
    INTO v_prof
    FROM public.profiles p
    WHERE p.id = v_target_uid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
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
      'suggested_gender', CASE WHEN v_prof.gender IN ('male', 'female') THEN v_prof.gender ELSE 'male' END,
      'suggested_age', CASE WHEN coalesce(v_prof.age, 0) BETWEEN 18 AND 80 THEN v_prof.age ELSE 26 END,
      'suggested_country', CASE WHEN char_length(coalesce(v_prof.cc, '')) = 2 THEN v_prof.cc ELSE 'NO' END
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
      IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_target_uid) THEN
        RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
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
        lock_extra_photos_by_default, is_paused, is_banned,
        last_active_at, updated_at
      )
      VALUES (
        v_player_id, v_target_uid, false, v_display_name, v_gender, v_age, v_cc, v_city,
        v_marital, v_goal, v_bio, v_interests,
        v_iq, v_ia,
        v_lock_extra, false, false,
        now(), now()
      )
      ON CONFLICT (user_id) DO UPDATE SET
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
        is_paused = false,
        is_banned = false,
        last_active_at = now(),
        updated_at = now()
      RETURNING id INTO v_player_id;

      DELETE FROM famo_private.dating_reserved_ids WHERE user_id = v_target_uid;

    ELSIF v_player_id IS NOT NULL THEN
      UPDATE famo_private.dating_profiles
      SET
        display_name = v_display_name,
        gender = v_gender,
        age = v_age,
        country_code = v_cc,
        city = v_city,
        marital_status = v_marital,
        looking_for = v_goal,
        bio = v_bio,
        interests = v_interests,
        icebreaker_question = v_iq,
        icebreaker_answer = v_ia,
        lock_extra_photos_by_default = v_lock_extra,
        is_paused = false,
        is_banned = false,
        updated_at = now()
      WHERE id = v_player_id;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'player_not_found');
      END IF;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    -- Replace card photos cleanly (minimum 1 already validated above)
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
      NULLIF(btrim(au.email), '') AS account_email,
      (au.email IS NOT NULL AND btrim(au.email) <> '') AS has_email,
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
      dp.is_demo,
      dp.is_paused,
      dp.last_active_at,
      (SELECT count(*)::integer FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id) AS photo_count,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS primary_photo_url
    FROM famo_private.dating_profiles dp
    LEFT JOIN public.profiles p ON p.id = dp.user_id
    LEFT JOIN auth.users au ON au.id = dp.user_id
    ORDER BY dp.is_demo ASC, dp.updated_at DESC, dp.created_at DESC
    LIMIT 100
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
    'accounts', v_accounts_with_email,
    'accounts_with_email', v_accounts_with_email,
    'accounts_without_email', v_accounts_without_email
  );
END;
$$;

COMMIT;

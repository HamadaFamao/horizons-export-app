-- Fix admin demo offline toggle & add selectable online demo count in admin_dating_game_manage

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
  v_requested_count integer := NULL;
  v_total_demos integer := 0;
  v_online_demos integer := 0;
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

      IF coalesce(v_card.is_demo, false) = false AND coalesce(v_acc_has_email, false) = true THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'real_account_profile_protected'
        );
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
        'account_name', v_acc_name,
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
        false, false,
        CASE WHEN coalesce(v_force_online, false) THEN now() ELSE now() - interval '35 minutes' END,
        now()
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
        last_active_at = CASE
          WHEN v_force_online IS TRUE THEN now()
          WHEN v_force_online IS FALSE THEN LEAST(
            COALESCE(famo_private.dating_profiles.last_active_at, now() - interval '35 minutes'),
            now() - interval '25 minutes' - ((abs(hashtext(famo_private.dating_profiles.id::text)) % 180) * interval '1 minute')
          )
          ELSE famo_private.dating_profiles.last_active_at
        END,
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
        false, false,
        CASE WHEN coalesce(v_force_online, false) THEN now() ELSE now() - interval '35 minutes' END,
        now()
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
        last_active_at = CASE
          WHEN v_force_online IS TRUE THEN now()
          WHEN v_force_online IS FALSE THEN LEAST(
            COALESCE(famo_private.dating_profiles.last_active_at, now() - interval '35 minutes'),
            now() - interval '25 minutes' - ((abs(hashtext(famo_private.dating_profiles.id::text)) % 180) * interval '1 minute')
          )
          ELSE famo_private.dating_profiles.last_active_at
        END,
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
    v_force_online := NOT famo_private.dating_is_profile_online(v_card.last_active_at, v_card.admin_force_online);
    UPDATE famo_private.dating_profiles
    SET admin_force_online = v_force_online,
        last_active_at = CASE
          WHEN v_force_online THEN now()
          ELSE LEAST(
            COALESCE(last_active_at, now() - interval '35 minutes'),
            now() - interval '25 minutes' - ((abs(hashtext(id::text)) % 180) * interval '1 minute')
          )
        END,
        updated_at = now()
    WHERE id = v_player_id
    RETURNING * INTO v_card;
    RETURN jsonb_build_object(
      'success', true,
      'admin_force_online', v_card.admin_force_online,
      'is_online', famo_private.dating_is_profile_online(v_card.last_active_at, v_card.admin_force_online),
      'last_active_at', v_card.last_active_at
    );

  ELSIF p_action = 'set_demos_online' THEN
    v_bulk_online := lower(btrim(coalesce(p_payload->>'online', 'true'))) = 'true';
    v_requested_count := NULLIF(btrim(coalesce(p_payload->>'count', '')), '')::integer;

    SELECT count(*)::integer INTO v_total_demos
    FROM famo_private.dating_profiles dp
    WHERE (
      dp.is_demo = true
      OR dp.user_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM auth.users au
        WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
      )
    )
      AND dp.is_paused = false
      AND dp.is_banned = false;

    -- Reset all demo-managed cards cleanly offline (both admin_force_online and last_active_at)
    UPDATE famo_private.dating_profiles dp
    SET admin_force_online = false,
        last_active_at = LEAST(
          COALESCE(dp.last_active_at, now() - interval '35 minutes'),
          now() - interval '25 minutes' - ((abs(hashtext(dp.id::text)) % 180) * interval '1 minute')
        ),
        updated_at = now()
    WHERE (
      dp.is_demo = true
      OR dp.user_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM auth.users au
        WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
      )
    );
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_bulk_online = true AND (v_requested_count IS NULL OR v_requested_count > 0) THEN
      WITH picked AS (
        SELECT dp.id
        FROM famo_private.dating_profiles dp
        WHERE (
          dp.is_demo = true
          OR dp.user_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM auth.users au
            WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
          )
        )
          AND dp.is_paused = false
          AND dp.is_banned = false
        ORDER BY random()
        LIMIT (
          CASE
            WHEN v_requested_count IS NULL THEN v_total_demos
            ELSE LEAST(GREATEST(v_requested_count, 0), v_total_demos)
          END
        )
      )
      UPDATE famo_private.dating_profiles dp
      SET admin_force_online = true,
          last_active_at = now(),
          updated_at = now()
      FROM picked
      WHERE dp.id = picked.id;
      GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    END IF;

    SELECT count(*)::integer INTO v_online_demos
    FROM famo_private.dating_profiles dp
    WHERE (
      dp.is_demo = true
      OR dp.user_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM auth.users au
        WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
      )
    )
      AND famo_private.dating_is_profile_online(dp.last_active_at, dp.admin_force_online) = true;

    RETURN jsonb_build_object(
      'success', true,
      'online', (v_bulk_online AND COALESCE(v_requested_count, 1) > 0),
      'requested_count', v_requested_count,
      'updated_count', v_updated_count,
      'online_demo_count', v_online_demos,
      'total_demo_count', v_total_demos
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
    'demo_players', (
      SELECT count(*) FROM famo_private.dating_profiles dp
      WHERE (
        dp.is_demo = true
        OR dp.user_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM auth.users au
          WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
        )
      )
    ),
    'online_demo_players', (
      SELECT count(*) FROM famo_private.dating_profiles dp
      WHERE (
        dp.is_demo = true
        OR dp.user_id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM auth.users au
          WHERE au.id = dp.user_id AND NULLIF(btrim(au.email), '') IS NOT NULL
        )
      )
        AND famo_private.dating_is_profile_online(dp.last_active_at, dp.admin_force_online) = true
    ),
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

-- Normalize any demo-managed cards already marked admin_force_online = false with stale recent last_active_at
UPDATE famo_private.dating_profiles dp
SET last_active_at = now() - interval '25 minutes' - ((abs(hashtext(dp.id::text)) % 180) * interval '1 minute')
WHERE dp.is_demo = true
  AND COALESCE(dp.admin_force_online, false) = false
  AND dp.last_active_at > now() - interval '15 minutes';

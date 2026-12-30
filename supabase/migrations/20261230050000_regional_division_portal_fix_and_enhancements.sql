-- 20261230050000_regional_division_portal_fix_and_enhancements.sql
-- 1. Fix showstopper bug in get_my_regional_division_portal() (remove stray caller_role from INTO v_div %rowtype)
--    and enrich response: competition/volume KPI split, agency logo_url sorted by members_count DESC,
--    recharge agent user_id, and division staff list.
-- 2. Create get_user_regional_division_badge(uuid) for public profile Regional Director/Staff badge.
-- 3. Fix admin_upsert_regional_division to allow clearing/replacing director_user_id and send
--    canonical English notification on new director assignment.
-- 4. Assign Famo1, Zenith plus, and Recharge Agent Hayah (EG #200151) to Region 1.

BEGIN;

-- =========================================================================
-- 1. Fix & upgrade get_my_regional_division_portal()
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_regional_division_portal()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_role text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'has_access', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.*
  INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (d.director_user_id = v_uid OR s.user_id IS NOT NULL)
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'has_access', false);
  END IF;

  IF v_div.director_user_id = v_uid THEN
    v_role := 'director';
  ELSE
    SELECT s.role INTO v_role
    FROM public.regional_division_staff s
    WHERE s.division_id = v_div.id AND s.user_id = v_uid AND s.is_active = true
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'has_access', true,
    'my_role', COALESCE(v_role, 'coordinator'),
    'director_wallet_coins', COALESCE((
      SELECT w.coins FROM public.wallets w WHERE w.user_id = v_div.director_user_id
    ), 0),
    'division', jsonb_build_object(
      'id', v_div.id,
      'name', v_div.name,
      'slug', v_div.slug,
      'region_code', v_div.region_code,
      'country_codes', to_jsonb(COALESCE(v_div.country_codes, ARRAY[]::text[])),
      'family_ad_rate_pct', v_div.family_ad_rate_pct,
      'recharge_volume_rate_pct', v_div.recharge_volume_rate_pct,
      'is_active', v_div.is_active,
      'notes', v_div.notes,
      'director', (
        SELECT jsonb_build_object('id', dp.id, 'profile_id', dp.profile_id, 'name', dp.name, 'avatar_url', dp.avatar_url)
        FROM public.profiles dp WHERE dp.id = v_div.director_user_id
      )
    ),
    'kpis', jsonb_build_object(
      'agencies_count', (SELECT count(*)::integer FROM public.agencies a WHERE a.division_id = v_div.id AND a.is_active = true AND a.banned_at IS NULL),
      'recharge_agents_count', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true),
      'active_agents_now', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true AND ra.availability_status = 'active_now'),
      'total_earned_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0),
      'competition_bonus_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid' AND e.source_kind LIKE 'competition_%'), 0),
      'volume_commission_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid' AND e.source_kind NOT LIKE 'competition_%'), 0),
      'total_base_volume_coins', COALESCE((SELECT sum(e.base_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0)
    ),
    'agencies', COALESCE((
      SELECT jsonb_agg(row_obj)
      FROM (
        SELECT jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'logo_url', a.logo_url,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'supports_creator_management', COALESCE(a.supports_creator_management, true),
          'supports_ad_agency', COALESCE(a.supports_ad_agency, false),
          'specialty_tag', COALESCE(a.specialty_tag, 'general'),
          'country_code', a.country_code,
          'is_active', a.is_active,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'members_count', (SELECT count(*)::integer FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL)
        ) AS row_obj
        FROM public.agencies a
        JOIN public.profiles p ON p.id = a.owner_user_id
        WHERE a.division_id = v_div.id
        ORDER BY (SELECT count(*) FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL) DESC, a.created_at DESC
      ) sub_ag
    ), '[]'::jsonb),
    'recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'user_id', ra.user_id,
          'name', ra.name,
          'profile_id', COALESCE(ra.profile_id, p.profile_id),
          'country_code', ra.country_code,
          'is_active', ra.is_active,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url
        )
        ORDER BY (ra.availability_status = 'active_now') DESC, ra.id ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.division_id = v_div.id
    ), '[]'::jsonb),
    'all_active_recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'user_id', ra.user_id,
          'name', ra.name,
          'profile_id', COALESCE(p.profile_id, ra.profile_id),
          'country_code', ra.country_code,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url,
          'in_my_division', (ra.division_id = v_div.id)
        )
        ORDER BY (ra.division_id = v_div.id) DESC, (ra.availability_status = 'active_now') DESC, ra.name ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.is_active = true
        AND ra.user_id IS DISTINCT FROM v_div.director_user_id
    ), '[]'::jsonb),
    'staff', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', st.id,
          'user_id', st.user_id,
          'profile_id', sp.profile_id,
          'name', sp.name,
          'avatar_url', sp.avatar_url,
          'role', st.role,
          'is_active', st.is_active
        )
        ORDER BY st.is_active DESC, st.created_at ASC
      )
      FROM public.regional_division_staff st
      JOIN public.profiles sp ON sp.id = st.user_id
      WHERE st.division_id = v_div.id
    ), '[]'::jsonb),
    'earnings', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'source_kind', e.source_kind,
          'base_coins', e.base_coins,
          'rate_pct', e.rate_pct,
          'commission_coins', e.commission_coins,
          'status', e.status,
          'reverse_reason', e.reverse_reason,
          'created_at', e.created_at,
          'agency_name', a.name,
          'agent_name', ra.name
        )
        ORDER BY e.created_at DESC
      )
      FROM (SELECT * FROM public.regional_division_earnings WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 100) e
      LEFT JOIN public.agencies a ON a.id = e.agency_id
      LEFT JOIN public.recharge_agents ra ON ra.id = e.recharge_agent_id
    ), '[]'::jsonb),
    'coin_transfers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'target_type', t.target_type,
          'target_profile_id', t.target_profile_id,
          'target_name', COALESCE(tra.name, tp.name, '—'),
          'target_avatar_url', tp.avatar_url,
          'amount_coins', t.amount_coins,
          'note', t.note,
          'created_at', t.created_at
        )
        ORDER BY t.created_at DESC
      )
      FROM (
        SELECT *
        FROM public.regional_division_coin_transfers
        WHERE division_id = v_div.id
        ORDER BY created_at DESC
        LIMIT 50
      ) t
      LEFT JOIN public.profiles tp ON tp.id = t.target_user_id
      LEFT JOIN public.recharge_agents tra ON tra.id = t.target_recharge_agent_id
    ), '[]'::jsonb)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_regional_division_portal() TO authenticated;

-- =========================================================================
-- 2. Public Regional Director / Staff Badge RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_user_regional_division_badge(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row record;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('has_badge', false);
  END IF;

  SELECT
    d.id AS division_id,
    d.name AS division_name,
    d.slug AS division_slug,
    d.region_code,
    CASE
      WHEN d.director_user_id = p_user_id THEN 'director'
      ELSE COALESCE(s.role, 'coordinator')
    END AS role
  INTO v_row
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = p_user_id AND s.is_active = true
  WHERE d.is_active = true
    AND (d.director_user_id = p_user_id OR s.user_id IS NOT NULL)
  ORDER BY (d.director_user_id = p_user_id) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('has_badge', false);
  END IF;

  RETURN jsonb_build_object(
    'has_badge', true,
    'role', v_row.role,
    'division_id', v_row.division_id,
    'division_name', v_row.division_name,
    'division_slug', v_row.division_slug,
    'region_code', v_row.region_code
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_regional_division_badge(uuid) TO anon, authenticated;

-- =========================================================================
-- 3. Fix admin_upsert_regional_division (allow clearing/changing director + EN notification)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.admin_upsert_regional_division(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_slug text := lower(regexp_replace(btrim(COALESCE(p_payload->>'slug', '')), '[^a-z0-9-]+', '-', 'g'));
  v_region text := upper(left(btrim(COALESCE(p_payload->>'region_code', 'MENA')), 12));
  v_has_dir_key boolean := (p_payload ? 'director_profile_id');
  v_dir_pid bigint := NULLIF(btrim(COALESCE(p_payload->>'director_profile_id', '')), '')::bigint;
  v_dir_uid uuid := NULL;
  v_prev_dir_uid uuid := NULL;
  v_fam_rate numeric(5,2) := GREATEST(0, LEAST(15, COALESCE((p_payload->>'family_ad_rate_pct')::numeric, 3.00)));
  v_rech_rate numeric(5,2) := GREATEST(0, LEAST(10, COALESCE((p_payload->>'recharge_volume_rate_pct')::numeric, 1.50)));
  v_is_active boolean := COALESCE((p_payload->>'is_active')::boolean, true);
  v_notes text := NULLIF(btrim(COALESCE(p_payload->>'notes', '')), '');
  v_countries text[];
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_division_name');
  END IF;

  IF v_slug = '' THEN
    v_slug := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g'));
    IF btrim(v_slug, '-') = '' THEN
      v_slug := 'div-' || substr(gen_random_uuid()::text, 1, 8);
    END IF;
  END IF;

  IF v_dir_pid IS NOT NULL THEN
    SELECT id INTO v_dir_uid FROM public.profiles WHERE profile_id = v_dir_pid LIMIT 1;
    IF v_dir_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'director_profile_not_found');
    END IF;
  END IF;

  IF jsonb_typeof(p_payload->'country_codes') = 'array' THEN
    SELECT COALESCE(array_agg(upper(left(btrim(val), 2))), ARRAY[]::text[])
    INTO v_countries
    FROM jsonb_array_elements_text(p_payload->'country_codes') val
    WHERE length(btrim(val)) >= 2;
  ELSE
    v_countries := ARRAY[]::text[];
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.regional_divisions (
      name, slug, region_code, country_codes, director_user_id,
      family_ad_rate_pct, recharge_volume_rate_pct, is_active, notes
    )
    VALUES (
      v_name, v_slug, COALESCE(NULLIF(v_region, ''), 'MENA'), v_countries, v_dir_uid,
      round(v_fam_rate, 2), round(v_rech_rate, 2), v_is_active, v_notes
    )
    RETURNING id INTO v_id;
  ELSE
    SELECT director_user_id INTO v_prev_dir_uid
    FROM public.regional_divisions
    WHERE id = v_id;

    UPDATE public.regional_divisions
    SET name = v_name,
        slug = v_slug,
        region_code = COALESCE(NULLIF(v_region, ''), region_code),
        country_codes = v_countries,
        director_user_id = CASE WHEN v_has_dir_key THEN v_dir_uid ELSE director_user_id END,
        family_ad_rate_pct = round(v_fam_rate, 2),
        recharge_volume_rate_pct = round(v_rech_rate, 2),
        is_active = v_is_active,
        notes = v_notes,
        updated_at = now()
    WHERE id = v_id;
  END IF;

  IF v_dir_uid IS NOT NULL AND v_dir_uid IS DISTINCT FROM v_prev_dir_uid THEN
    PERFORM public.ensure_wallet(v_dir_uid);
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message, is_read)
    VALUES (
      v_dir_uid,
      v_actor,
      'system_notice',
      'regional_division',
      NULL,
      'You have been appointed Director of Regional Division "' || v_name || '". Open your Regional Division Portal to manage your territory.',
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'id', v_id, 'slug', v_slug);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_regional_division(jsonb) TO authenticated;

-- =========================================================================
-- 4. Assign Famo1, Zenith plus & Recharge Agent Hayah (#200151) to Region 1
-- =========================================================================
UPDATE public.agencies
SET division_id = '8677ab47-2858-4627-b8a1-a8e3bde9fc74',
    updated_at = now()
WHERE id IN (
  'dbbf0dc7-2654-429a-985c-04d129d0cd11', -- Famo1
  '5b8220b9-d317-436c-8e27-b28f58cb3310'  -- Zenith plus
);

UPDATE public.recharge_agents
SET division_id = '8677ab47-2858-4627-b8a1-a8e3bde9fc74',
    updated_at = now()
WHERE id = 1
   OR user_id = 'd08040d9-969d-4b82-b95e-f4f1e3f58b8b';

COMMIT;

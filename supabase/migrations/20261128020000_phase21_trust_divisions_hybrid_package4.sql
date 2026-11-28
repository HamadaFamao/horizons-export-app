-- ============================================================================
-- Phase 21: Trust Shield, Regional Divisions, Hybrid Influencer Agencies,
--           Voice-Room Promo Missions & Package 4 (FAMO-000008 + FAMO-000009)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 0. Platform Config Defaults (merge idempotently into id = 1)
-- ----------------------------------------------------------------------------
UPDATE public.phase6_platform_config
SET config = jsonb_set(
      jsonb_set(
        jsonb_set(
          COALESCE(config, '{}'::jsonb),
          '{regional_divisions}',
          COALESCE(config->'regional_divisions', '{}'::jsonb) || jsonb_build_object(
            'enabled', COALESCE((config->'regional_divisions'->>'enabled')::boolean, true),
            'default_family_ad_rate_pct', COALESCE((config->'regional_divisions'->>'default_family_ad_rate_pct')::numeric, 3),
            'default_recharge_volume_rate_pct', COALESCE((config->'regional_divisions'->>'default_recharge_volume_rate_pct')::numeric, 1.5)
          ),
          true
        ),
        '{influencer_sponsorships}',
        COALESCE(config->'influencer_sponsorships', '{}'::jsonb) || jsonb_build_object(
          'enabled', COALESCE((config->'influencer_sponsorships'->>'enabled')::boolean, true),
          'platform_fee_pct', COALESCE((config->'influencer_sponsorships'->>'platform_fee_pct')::numeric, 15),
          'min_budget_coins', COALESCE((config->'influencer_sponsorships'->>'min_budget_coins')::integer, 5000),
          'max_agency_split_pct', COALESCE((config->'influencer_sponsorships'->>'max_agency_split_pct')::numeric, 50)
        ),
        true
      ),
      '{crush_economy}',
      COALESCE(config->'crush_economy', '{}'::jsonb) || jsonb_build_object(
        'daily_free_likes', COALESCE((config->'crush_economy'->>'daily_free_likes')::integer, 25),
        'daily_free_messages', COALESCE((config->'crush_economy'->>'daily_free_messages')::integer, 5),
        'daily_likes_pack_coins', COALESCE((config->'crush_economy'->>'daily_likes_pack_coins')::integer, 35),
        'daily_likes_pack_amount', COALESCE((config->'crush_economy'->>'daily_likes_pack_amount')::integer, 40),
        'message_pack_coins', COALESCE((config->'crush_economy'->>'message_pack_coins')::integer, 35),
        'message_pack_amount', COALESCE((config->'crush_economy'->>'message_pack_amount')::integer, 30),
        'thread_unlock_coins', COALESCE((config->'crush_economy'->>'thread_unlock_coins')::integer, 50),
        'super_like_coins', COALESCE((config->'crush_economy'->>'super_like_coins')::integer, 20),
        'boost_coins', COALESCE((config->'crush_economy'->>'boost_coins')::integer, 60),
        'rewind_coins', COALESCE((config->'crush_economy'->>'rewind_coins')::integer, 10)
      ),
      true
    ),
    updated_at = now()
WHERE id = 1;

-- Allow agencies admins + ads verification admins to update Phase 6 config
CREATE OR REPLACE FUNCTION public.admin_update_phase6_config(p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_current jsonb;
  v_next jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_config_patch';
  END IF;

  SELECT config INTO v_current FROM public.phase6_platform_config WHERE id = 1 FOR UPDATE;
  v_next := COALESCE(v_current, '{}'::jsonb) || p_patch;

  UPDATE public.phase6_platform_config
  SET config = v_next, updated_at = now(), updated_by = v_actor
  WHERE id = 1;

  RETURN jsonb_build_object('success', true, 'config', v_next);
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.1 Regional Divisions Infrastructure
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.regional_divisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  region_code text NOT NULL DEFAULT 'MENA',
  country_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
  director_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  family_ad_rate_pct numeric(5,2) NOT NULL DEFAULT 3.00 CHECK (family_ad_rate_pct >= 0 AND family_ad_rate_pct <= 15),
  recharge_volume_rate_pct numeric(5,2) NOT NULL DEFAULT 1.50 CHECK (recharge_volume_rate_pct >= 0 AND recharge_volume_rate_pct <= 10),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.regional_division_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  division_id uuid NOT NULL REFERENCES public.regional_divisions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'coordinator' CHECK (role IN ('director','coordinator','viewer')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(division_id, user_id)
);

-- Extend agencies & recharge_agents before regional_division_earnings FK references
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS supports_creator_management boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supports_ad_agency boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS specialty_tag text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS division_id uuid REFERENCES public.regional_divisions(id) ON DELETE SET NULL;

ALTER TABLE public.recharge_agents
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'active_now',
  ADD COLUMN IF NOT EXISTS push_alerts_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_single_order_coins integer,
  ADD COLUMN IF NOT EXISTS payment_instructions text,
  ADD COLUMN IF NOT EXISTS division_id uuid REFERENCES public.regional_divisions(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.recharge_agents'::regclass
      AND contype = 'c'
      AND (pg_get_constraintdef(oid) ILIKE '%availability_status%')
  LOOP
    EXECUTE format('ALTER TABLE public.recharge_agents DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.recharge_agents
    ADD CONSTRAINT recharge_agents_availability_status_check
    CHECK (availability_status IN ('active_now','away_soon','offline'));
END $$;

CREATE TABLE IF NOT EXISTS public.regional_division_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  division_id uuid NOT NULL REFERENCES public.regional_divisions(id) ON DELETE CASCADE,
  director_user_id uuid NOT NULL REFERENCES auth.users(id),
  source_kind text NOT NULL CHECK (source_kind IN ('family_ad_volume','recharge_wholesale','influencer_sponsorship')),
  source_ref text UNIQUE NOT NULL,
  agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  recharge_agent_id bigint REFERENCES public.recharge_agents(id) ON DELETE SET NULL,
  base_coins bigint NOT NULL,
  rate_pct numeric(5,2) NOT NULL,
  commission_coins bigint NOT NULL,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','reversed')),
  reverse_reason text,
  reversed_by uuid,
  reversed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_div_earnings_div_created
  ON public.regional_division_earnings(division_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reg_div_staff_user
  ON public.regional_division_staff(user_id, is_active);

ALTER TABLE public.regional_divisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regional_division_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regional_division_earnings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reg_div_select ON public.regional_divisions;
CREATE POLICY reg_div_select ON public.regional_divisions
  FOR SELECT TO authenticated
  USING (
    director_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.regional_division_staff s
      WHERE s.division_id = regional_divisions.id AND s.user_id = auth.uid() AND s.is_active = true
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

DROP POLICY IF EXISTS reg_div_staff_select ON public.regional_division_staff;
CREATE POLICY reg_div_staff_select ON public.regional_division_staff
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.regional_divisions d
      WHERE d.id = regional_division_staff.division_id AND d.director_user_id = auth.uid()
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

DROP POLICY IF EXISTS reg_div_earn_select ON public.regional_division_earnings;
CREATE POLICY reg_div_earn_select ON public.regional_division_earnings
  FOR SELECT TO authenticated
  USING (
    director_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.regional_division_staff s
      WHERE s.division_id = regional_division_earnings.division_id AND s.user_id = auth.uid() AND s.is_active = true
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

-- Helper: credit regional division commission idempotently
CREATE OR REPLACE FUNCTION famo_private.credit_regional_division_commission(
  p_division_id uuid,
  p_source_kind text,
  p_source_ref text,
  p_base_coins bigint,
  p_agency_id uuid DEFAULT NULL,
  p_recharge_agent_id bigint DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_div public.regional_divisions%rowtype;
  v_cfg jsonb;
  v_rd jsonb;
  v_rate numeric(5,2);
  v_comm bigint;
  v_clean_ref text := NULLIF(btrim(COALESCE(p_source_ref, '')), '');
BEGIN
  IF p_division_id IS NULL OR COALESCE(p_base_coins, 0) <= 0 OR v_clean_ref IS NULL THEN
    RETURN 0;
  END IF;

  IF p_source_kind NOT IN ('family_ad_volume','recharge_wholesale','influencer_sponsorship') THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_div FROM public.regional_divisions WHERE id = p_division_id;
  IF NOT FOUND OR NOT v_div.is_active OR v_div.director_user_id IS NULL THEN
    RETURN 0;
  END IF;

  IF EXISTS (SELECT 1 FROM public.regional_division_earnings WHERE source_ref = v_clean_ref) THEN
    RETURN 0;
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_rd := COALESCE(v_cfg->'regional_divisions', '{}'::jsonb);
  IF COALESCE((v_rd->>'enabled')::boolean, true) = false THEN
    RETURN 0;
  END IF;

  IF p_source_kind = 'recharge_wholesale' THEN
    v_rate := COALESCE(v_div.recharge_volume_rate_pct, (v_rd->>'default_recharge_volume_rate_pct')::numeric, 1.50);
    v_rate := GREATEST(0, LEAST(10, v_rate));
  ELSE
    v_rate := COALESCE(v_div.family_ad_rate_pct, (v_rd->>'default_family_ad_rate_pct')::numeric, 3.00);
    v_rate := GREATEST(0, LEAST(15, v_rate));
  END IF;

  v_comm := floor(p_base_coins * v_rate / 100.0)::bigint;
  IF v_comm <= 0 THEN
    RETURN 0;
  END IF;

  INSERT INTO public.regional_division_earnings (
    division_id, director_user_id, source_kind, source_ref,
    agency_id, recharge_agent_id, base_coins, rate_pct, commission_coins, status
  )
  VALUES (
    v_div.id, v_div.director_user_id, p_source_kind, v_clean_ref,
    p_agency_id, p_recharge_agent_id, p_base_coins, v_rate, v_comm, 'paid'
  )
  ON CONFLICT (source_ref) DO NOTHING;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  PERFORM public.ensure_wallet(v_div.director_user_id);
  UPDATE public.wallets
  SET coins = coins + v_comm,
      updated_at = now()
  WHERE user_id = v_div.director_user_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_div.director_user_id,
    'regional_division_commission',
    v_comm,
    'Regional division (' || v_div.name || ') commission (' || v_rate || '%) on ' || p_source_kind,
    jsonb_build_object(
      'division_id', v_div.id,
      'source_kind', p_source_kind,
      'source_ref', v_clean_ref,
      'base_coins', p_base_coins,
      'rate_pct', v_rate,
      'agency_id', p_agency_id,
      'recharge_agent_id', p_recharge_agent_id
    )
  );

  RETURN v_comm;
END;
$function$;

-- Scoped Partner Portal RPC
DROP FUNCTION IF EXISTS public.get_my_regional_division_portal();
CREATE OR REPLACE FUNCTION public.get_my_regional_division_portal()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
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

  SELECT d.*,
         CASE
           WHEN d.director_user_id = v_uid THEN 'director'
           ELSE COALESCE(s.role, 'coordinator')
         END AS caller_role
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
      'total_base_volume_coins', COALESCE((SELECT sum(e.base_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0)
    ),
    'agencies', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'supports_creator_management', COALESCE(a.supports_creator_management, true),
          'supports_ad_agency', COALESCE(a.supports_ad_agency, false),
          'specialty_tag', COALESCE(a.specialty_tag, 'general'),
          'country_code', a.country_code,
          'is_active', a.is_active,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'members_count', (SELECT count(*)::integer FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL)
        )
        ORDER BY a.created_at DESC
      )
      FROM public.agencies a
      JOIN public.profiles p ON p.id = a.owner_user_id
      WHERE a.division_id = v_div.id
    ), '[]'::jsonb),
    'recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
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
    ), '[]'::jsonb)
  );
END;
$function$;

-- Admin Regional Division Management RPCs
DROP FUNCTION IF EXISTS public.admin_list_regional_divisions();
CREATE OR REPLACE FUNCTION public.admin_list_regional_divisions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'slug', d.slug,
        'region_code', d.region_code,
        'country_codes', to_jsonb(COALESCE(d.country_codes, ARRAY[]::text[])),
        'director_user_id', d.director_user_id,
        'director', CASE WHEN dp.id IS NULL THEN NULL ELSE jsonb_build_object('id', dp.id, 'profile_id', dp.profile_id, 'name', dp.name, 'avatar_url', dp.avatar_url) END,
        'family_ad_rate_pct', d.family_ad_rate_pct,
        'recharge_volume_rate_pct', d.recharge_volume_rate_pct,
        'is_active', d.is_active,
        'notes', d.notes,
        'created_at', d.created_at,
        'agencies_count', (SELECT count(*)::integer FROM public.agencies a WHERE a.division_id = d.id),
        'recharge_agents_count', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = d.id),
        'total_commission_paid', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = d.id AND e.status = 'paid'), 0),
        'staff', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object('id', st.id, 'user_id', st.user_id, 'role', st.role, 'is_active', st.is_active, 'profile_id', sp.profile_id, 'name', sp.name)
            ORDER BY st.created_at ASC
          )
          FROM public.regional_division_staff st
          JOIN public.profiles sp ON sp.id = st.user_id
          WHERE st.division_id = d.id
        ), '[]'::jsonb),
        'recent_earnings', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object('id', e.id, 'source_kind', e.source_kind, 'base_coins', e.base_coins, 'rate_pct', e.rate_pct, 'commission_coins', e.commission_coins, 'status', e.status, 'created_at', e.created_at)
            ORDER BY e.created_at DESC
          )
          FROM (SELECT * FROM public.regional_division_earnings re WHERE re.division_id = d.id ORDER BY re.created_at DESC LIMIT 20) e
        ), '[]'::jsonb)
      )
      ORDER BY d.is_active DESC, d.created_at DESC
    )
    FROM public.regional_divisions d
    LEFT JOIN public.profiles dp ON dp.id = d.director_user_id
  ), '[]'::jsonb);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_upsert_regional_division(jsonb);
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
  v_dir_pid bigint := NULLIF(btrim(COALESCE(p_payload->>'director_profile_id', '')), '')::bigint;
  v_dir_uid uuid;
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
    UPDATE public.regional_divisions
    SET name = v_name,
        slug = v_slug,
        region_code = COALESCE(NULLIF(v_region, ''), region_code),
        country_codes = v_countries,
        director_user_id = COALESCE(v_dir_uid, director_user_id),
        family_ad_rate_pct = round(v_fam_rate, 2),
        recharge_volume_rate_pct = round(v_rech_rate, 2),
        is_active = v_is_active,
        notes = COALESCE(v_notes, notes),
        updated_at = now()
    WHERE id = v_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'division_not_found');
    END IF;
  END IF;

  IF v_dir_uid IS NOT NULL THEN
    INSERT INTO public.regional_division_staff (division_id, user_id, role, is_active)
    VALUES (v_id, v_dir_uid, 'director', true)
    ON CONFLICT (division_id, user_id) DO UPDATE SET role = 'director', is_active = true;
  END IF;

  RETURN jsonb_build_object('success', true, 'division_id', v_id, 'slug', v_slug);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_assign_entity_to_division(uuid, text, text);
CREATE OR REPLACE FUNCTION public.admin_assign_entity_to_division(
  p_division_id uuid,
  p_entity_type text,
  p_entity_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_type text := lower(btrim(COALESCE(p_entity_type, '')));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_division_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.regional_divisions WHERE id = p_division_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'division_not_found');
  END IF;

  IF v_type = 'agency' THEN
    UPDATE public.agencies SET division_id = p_division_id, updated_at = now()
    WHERE id = p_entity_id::uuid;
  ELSIF v_type = 'recharge_agent' THEN
    UPDATE public.recharge_agents SET division_id = p_division_id, updated_at = now()
    WHERE id = p_entity_id::bigint;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_entity_type');
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'entity_not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'division_id', p_division_id, 'entity_type', v_type, 'entity_id', p_entity_id);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_manage_division_staff(uuid, bigint, text, boolean);
CREATE OR REPLACE FUNCTION public.admin_manage_division_staff(
  p_division_id uuid,
  p_profile_id bigint,
  p_role text DEFAULT 'coordinator',
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_uid uuid;
  v_role text := CASE WHEN lower(btrim(COALESCE(p_role, ''))) IN ('director','coordinator','viewer') THEN lower(btrim(p_role)) ELSE 'coordinator' END;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_uid FROM public.profiles WHERE profile_id = p_profile_id LIMIT 1;
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  INSERT INTO public.regional_division_staff (division_id, user_id, role, is_active)
  VALUES (p_division_id, v_uid, v_role, COALESCE(p_is_active, true))
  ON CONFLICT (division_id, user_id) DO UPDATE
    SET role = v_role,
        is_active = COALESCE(p_is_active, true);

  IF v_role = 'director' AND COALESCE(p_is_active, true) THEN
    UPDATE public.regional_divisions SET director_user_id = v_uid, updated_at = now() WHERE id = p_division_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_reverse_division_earning(uuid, text);
CREATE OR REPLACE FUNCTION public.admin_reverse_division_earning(p_earning_id uuid, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.regional_division_earnings%rowtype;
  v_wallet public.wallets%rowtype;
  v_debit bigint := 0;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.regional_division_earnings WHERE id = p_earning_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'earning_not_found'); END IF;
  IF v_row.status = 'reversed' THEN RETURN jsonb_build_object('success', false, 'error', 'already_reversed'); END IF;

  PERFORM public.ensure_wallet(v_row.director_user_id);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_row.director_user_id FOR UPDATE;
  v_debit := LEAST(COALESCE(v_wallet.coins, 0), v_row.commission_coins);

  IF v_debit > 0 THEN
    UPDATE public.wallets SET coins = coins - v_debit, updated_at = now() WHERE user_id = v_row.director_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_row.director_user_id, 'regional_division_reversal', -v_debit,
      COALESCE(NULLIF(btrim(p_reason), ''), 'Regional division commission reversed'),
      jsonb_build_object('earning_id', p_earning_id, 'division_id', v_row.division_id, 'admin_id', v_actor)
    );
  END IF;

  UPDATE public.regional_division_earnings
  SET status = 'reversed', reverse_reason = NULLIF(btrim(COALESCE(p_reason, '')), ''), reversed_by = v_actor, reversed_at = now()
  WHERE id = p_earning_id;

  RETURN jsonb_build_object('success', true, 'debited_coins', v_debit);
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.2 Scam-Proof Recharge Agents & 20-Minute Coin Escrow Hold
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recharge_escrow_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text UNIQUE NOT NULL,
  agent_id bigint NOT NULL REFERENCES public.recharge_agents(id),
  agent_user_id uuid NOT NULL REFERENCES auth.users(id),
  buyer_user_id uuid NOT NULL REFERENCES auth.users(id),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id),
  coins_amount integer NOT NULL CHECK (coins_amount >= 1000),
  estimated_usd numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held','payment_submitted','released','cancelled','expired','disputed','resolved_buyer','resolved_agent')),
  hold_expires_at timestamptz NOT NULL,
  payment_proof_url text,
  payment_reference text,
  buyer_note text,
  agent_note text,
  dispute_reason text,
  resolved_by uuid,
  resolved_at timestamptz,
  transfer_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recharge_escrow_agent_status
  ON public.recharge_escrow_orders(agent_user_id, status, hold_expires_at);
CREATE INDEX IF NOT EXISTS idx_recharge_escrow_buyer_created
  ON public.recharge_escrow_orders(buyer_user_id, created_at DESC);

ALTER TABLE public.recharge_escrow_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recharge_escrow_select ON public.recharge_escrow_orders;
CREATE POLICY recharge_escrow_select ON public.recharge_escrow_orders
  FOR SELECT TO authenticated
  USING (
    buyer_user_id = auth.uid()
    OR agent_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
    OR public.has_staff_permission(auth.uid(), 'can_manage_coins')
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'recharge_escrow_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.recharge_escrow_orders;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Privacy-preserving stepped max order cap (NEVER exposes exact agent wallet balance!)
CREATE OR REPLACE FUNCTION famo_private.compute_safe_recharge_order_cap(
  p_available integer,
  p_agent_cap integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $function$
DECLARE
  v_avail integer := COALESCE(p_available, 0);
  v_bound integer;
  v_tier integer;
  v_tiers integer[] := ARRAY[250000, 100000, 50000, 25000, 10000, 5000, 2000, 1000];
BEGIN
  IF v_avail < 1000 THEN
    RETURN 0;
  END IF;
  v_bound := LEAST(v_avail, 250000);
  IF p_agent_cap IS NOT NULL AND p_agent_cap >= 1000 THEN
    v_bound := LEAST(v_bound, p_agent_cap);
  END IF;

  FOREACH v_tier IN ARRAY v_tiers LOOP
    IF v_bound >= v_tier THEN
      RETURN v_tier;
    END IF;
  END LOOP;

  RETURN 0;
END;
$function$;

CREATE OR REPLACE FUNCTION public.expire_stale_recharge_escrow_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.recharge_escrow_orders
  SET status = 'expired',
      updated_at = now()
  WHERE status = 'held'
    AND hold_expires_at <= now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

-- Recompute agent available balance subtracting active holds
CREATE OR REPLACE FUNCTION public.get_recharge_agent_available_balance(p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT GREATEST(
    0,
    COALESCE((
      SELECT sum(t.amount)::integer
      FROM public.recharge_agent_topups t
      WHERE t.agent_user_id = p_user_id
    ), 0)
    - COALESCE((
      SELECT sum(tr.amount)::integer
      FROM public.recharge_agent_transfers tr
      WHERE tr.agent_user_id = p_user_id
    ), 0)
    - COALESCE((
      SELECT sum(e.coins_amount)::integer
      FROM public.recharge_escrow_orders e
      WHERE e.agent_user_id = p_user_id
        AND (
          e.status IN ('payment_submitted', 'disputed')
          OR (e.status = 'held' AND e.hold_expires_at > now())
        )
    ), 0)
  );
$function$;

-- Drop and recreate public recharge agent listing with safe cap & live status
DROP FUNCTION IF EXISTS public.list_public_recharge_agents();
DROP FUNCTION IF EXISTS public.list_public_recharge_agents(text);
CREATE OR REPLACE FUNCTION public.list_public_recharge_agents(p_country_code text DEFAULT NULL::text)
RETURNS TABLE(
  id bigint,
  user_id uuid,
  profile_id bigint,
  name text,
  country_code text,
  country_name text,
  contact_info text,
  payment_instructions text,
  avatar_url text,
  verified boolean,
  availability_status text,
  is_out_of_stock boolean,
  max_order_coins integer,
  min_order_coins integer,
  hold_minutes integer,
  division_id uuid
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
  SELECT
    ra.id,
    ra.user_id,
    COALESCE(ra.profile_id, p.profile_id) AS profile_id,
    COALESCE(NULLIF(btrim(ra.name), ''), NULLIF(btrim(p.name), ''), 'Famo Agent') AS name,
    upper(COALESCE(NULLIF(btrim(ra.country_code), ''), NULLIF(btrim(p.living_in_code), ''), 'US')) AS country_code,
    COALESCE(c.name_en, upper(COALESCE(NULLIF(btrim(ra.country_code), ''), 'Global'))) AS country_name,
    ra.contact_info,
    ra.payment_instructions,
    p.avatar_url,
    COALESCE(p.verified, false) AS verified,
    COALESCE(ra.availability_status, 'active_now') AS availability_status,
    (famo_private.compute_safe_recharge_order_cap(public.get_recharge_agent_available_balance(ra.user_id), ra.max_single_order_coins) < 1000) AS is_out_of_stock,
    famo_private.compute_safe_recharge_order_cap(public.get_recharge_agent_available_balance(ra.user_id), ra.max_single_order_coins) AS max_order_coins,
    1000 AS min_order_coins,
    20 AS hold_minutes,
    ra.division_id
  FROM public.recharge_agents ra
  LEFT JOIN public.profiles p ON p.id = ra.user_id
  LEFT JOIN public.countries c ON upper(c.code) = upper(COALESCE(NULLIF(btrim(ra.country_code), ''), NULLIF(btrim(p.living_in_code), '')))
  WHERE COALESCE(ra.is_active, false) = true
    AND (p.id IS NULL OR COALESCE(p.is_blocked, false) = false)
    AND (
      p_country_code IS NULL
      OR btrim(p_country_code) = ''
      OR upper(COALESCE(ra.country_code, '')) = upper(btrim(p_country_code))
    )
  ORDER BY
    CASE
      WHEN COALESCE(ra.availability_status, 'active_now') = 'active_now'
           AND famo_private.compute_safe_recharge_order_cap(public.get_recharge_agent_available_balance(ra.user_id), ra.max_single_order_coins) >= 1000
      THEN 0
      WHEN COALESCE(ra.availability_status, 'active_now') = 'away_soon' THEN 1
      WHEN COALESCE(ra.availability_status, 'active_now') = 'offline' THEN 2
      ELSE 3
    END,
    ra.id ASC;
$function$;

-- Add availability_status to withdrawal modal agent picker too
DROP FUNCTION IF EXISTS public.get_active_recharge_agents_for_user();
CREATE OR REPLACE FUNCTION public.get_active_recharge_agents_for_user()
RETURNS TABLE(id bigint, name text, country_code text, user_id uuid, profile_id bigint, avatar_url text, availability_status text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    ra.id,
    ra.name,
    ra.country_code,
    ra.user_id,
    COALESCE(p.profile_id, ra.profile_id) AS profile_id,
    p.avatar_url,
    COALESCE(ra.availability_status, 'active_now') AS availability_status
  FROM public.recharge_agents ra
  JOIN public.profiles p ON p.id = ra.user_id
  WHERE ra.is_active = true
  ORDER BY (COALESCE(ra.availability_status, 'active_now') = 'active_now') DESC, ra.name ASC;
$function$;

DROP FUNCTION IF EXISTS public.recharge_agent_set_availability(text, text, integer);
CREATE OR REPLACE FUNCTION public.recharge_agent_set_availability(
  p_status text,
  p_payment_instructions text DEFAULT NULL,
  p_max_single_order_coins integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(btrim(COALESCE(p_status, '')));
  v_cap integer := CASE WHEN p_max_single_order_coins IS NOT NULL AND p_max_single_order_coins >= 1000 THEN LEAST(250000, p_max_single_order_coins) ELSE NULL END;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_status NOT IN ('active_now', 'away_soon', 'offline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_availability_status');
  END IF;

  UPDATE public.recharge_agents
  SET availability_status = v_status,
      push_alerts_enabled = (v_status = 'active_now'),
      payment_instructions = CASE WHEN p_payment_instructions IS NULL THEN payment_instructions ELSE NULLIF(btrim(p_payment_instructions), '') END,
      max_single_order_coins = CASE WHEN p_max_single_order_coins IS NULL THEN max_single_order_coins ELSE v_cap END,
      updated_at = now()
  WHERE user_id = v_uid AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_a_recharge_agent');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'availability_status', v_status,
    'push_alerts_enabled', (v_status = 'active_now')
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.buyer_create_recharge_escrow_order(bigint, integer, bigint, text);
CREATE OR REPLACE FUNCTION public.buyer_create_recharge_escrow_order(
  p_agent_id bigint,
  p_coins_amount integer,
  p_recipient_profile_id bigint DEFAULT NULL,
  p_buyer_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agent public.recharge_agents%rowtype;
  v_rec_uid uuid;
  v_buyer_prof public.profiles%rowtype;
  v_avail integer;
  v_safe_cap integer;
  v_active_count integer;
  v_cfg jsonb;
  v_coins_per_usd numeric;
  v_usd numeric(10,2);
  v_order_id uuid;
  v_code text;
  v_expires timestamptz := now() + interval '20 minutes';
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_agent_id IS NULL OR p_coins_amount IS NULL OR p_coins_amount < 1000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_coins_amount');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('recharge_agent_escrow:' || p_agent_id::text));
  PERFORM public.expire_stale_recharge_escrow_orders();

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = p_agent_id AND is_active = true FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;
  IF v_agent.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_order_from_self');
  END IF;
  IF COALESCE(v_agent.availability_status, 'active_now') = 'offline' THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_offline');
  END IF;

  IF p_recipient_profile_id IS NOT NULL THEN
    SELECT id INTO v_rec_uid FROM public.profiles WHERE profile_id = p_recipient_profile_id LIMIT 1;
    IF v_rec_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSE
    v_rec_uid := v_uid;
  END IF;

  SELECT count(*)::integer INTO v_active_count
  FROM public.recharge_escrow_orders
  WHERE buyer_user_id = v_uid
    AND status IN ('held', 'payment_submitted');
  IF v_active_count >= 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'too_many_active_holds');
  END IF;

  v_avail := public.get_recharge_agent_available_balance(v_agent.user_id);
  v_safe_cap := famo_private.compute_safe_recharge_order_cap(v_avail, v_agent.max_single_order_coins);

  IF v_safe_cap < 1000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_out_of_stock');
  END IF;
  IF p_coins_amount > v_safe_cap THEN
    RETURN jsonb_build_object('success', false, 'error', 'exceeds_max_order_cap', 'max_order_coins', v_safe_cap);
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_coins_per_usd := GREATEST(100, COALESCE((v_cfg->>'coins_per_usd')::numeric, 1000));
  v_usd := round((p_coins_amount::numeric / v_coins_per_usd), 2);
  v_code := 'ESC-' || upper(substr(gen_random_uuid()::text, 1, 8));

  INSERT INTO public.recharge_escrow_orders (
    order_code, agent_id, agent_user_id, buyer_user_id, recipient_user_id,
    coins_amount, estimated_usd, status, hold_expires_at, buyer_note
  )
  VALUES (
    v_code, v_agent.id, v_agent.user_id, v_uid, v_rec_uid,
    p_coins_amount, v_usd, 'held', v_expires, NULLIF(btrim(COALESCE(p_buyer_note, '')), '')
  )
  RETURNING id INTO v_order_id;

  SELECT * INTO v_buyer_prof FROM public.profiles WHERE id = v_uid;

  IF COALESCE(v_agent.availability_status, 'active_now') = 'active_now' AND COALESCE(v_agent.push_alerts_enabled, true) THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_agent.user_id,
      'recharge_escrow_new_order',
      'recharge_escrow_order',
      'New Protected Recharge Order #' || v_code,
      COALESCE(v_buyer_prof.name, 'Member') || ' reserved ' || p_coins_amount::text || ' Coins under 20-min escrow protection.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_code', v_code,
    'coins_amount', p_coins_amount,
    'estimated_usd', v_usd,
    'hold_expires_at', v_expires
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.buyer_submit_recharge_escrow_proof(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.buyer_submit_recharge_escrow_proof(
  p_order_id uuid,
  p_proof_url text DEFAULT NULL,
  p_payment_reference text DEFAULT NULL,
  p_buyer_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.recharge_escrow_orders%rowtype;
  v_agent public.recharge_agents%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_ord FROM public.recharge_escrow_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_ord.buyer_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found');
  END IF;
  IF v_ord.status = 'held' AND v_ord.hold_expires_at <= now() THEN
    UPDATE public.recharge_escrow_orders SET status = 'expired', updated_at = now() WHERE id = v_ord.id;
    RETURN jsonb_build_object('success', false, 'error', 'escrow_hold_expired');
  END IF;
  IF v_ord.status NOT IN ('held', 'payment_submitted') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_order_status');
  END IF;

  UPDATE public.recharge_escrow_orders
  SET status = 'payment_submitted',
      payment_proof_url = COALESCE(NULLIF(btrim(COALESCE(p_proof_url, '')), ''), payment_proof_url),
      payment_reference = COALESCE(NULLIF(btrim(COALESCE(p_payment_reference, '')), ''), payment_reference),
      buyer_note = COALESCE(NULLIF(btrim(COALESCE(p_buyer_note, '')), ''), buyer_note),
      updated_at = now()
  WHERE id = v_ord.id;

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = v_ord.agent_id;
  IF FOUND AND COALESCE(v_agent.availability_status, 'active_now') <> 'offline' AND COALESCE(v_agent.push_alerts_enabled, true) THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_ord.agent_user_id,
      'recharge_escrow_payment_submitted',
      'recharge_escrow_order',
      'Payment Receipt Submitted #' || v_ord.order_code,
      'Buyer submitted payment proof for ' || v_ord.coins_amount::text || ' Coins. Verify receipt and release Coins.'
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'status', 'payment_submitted');
END;
$function$;

DROP FUNCTION IF EXISTS public.buyer_cancel_recharge_escrow_order(uuid);
CREATE OR REPLACE FUNCTION public.buyer_cancel_recharge_escrow_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.recharge_escrow_orders%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_ord FROM public.recharge_escrow_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_ord.buyer_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found');
  END IF;
  IF v_ord.status <> 'held' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_cancel_after_payment_submitted');
  END IF;

  UPDATE public.recharge_escrow_orders SET status = 'cancelled', updated_at = now() WHERE id = v_ord.id;
  RETURN jsonb_build_object('success', true, 'status', 'cancelled');
END;
$function$;

DROP FUNCTION IF EXISTS public.agent_release_recharge_escrow_order(uuid, text);
CREATE OR REPLACE FUNCTION public.agent_release_recharge_escrow_order(
  p_order_id uuid,
  p_agent_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.recharge_escrow_orders%rowtype;
  v_agent public.recharge_agents%rowtype;
  v_rec_prof public.profiles%rowtype;
  v_agent_prof_id bigint;
  v_transfer_id bigint;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_ord FROM public.recharge_escrow_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_ord.agent_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found');
  END IF;
  IF v_ord.status NOT IN ('held', 'payment_submitted') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_order_status');
  END IF;

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = v_ord.agent_id FOR UPDATE;
  SELECT * INTO v_rec_prof FROM public.profiles WHERE id = v_ord.recipient_user_id;
  v_agent_prof_id := COALESCE(v_agent.profile_id, 0);

  PERFORM public.ensure_wallet(v_ord.recipient_user_id);
  UPDATE public.wallets SET coins = coins + v_ord.coins_amount, updated_at = now() WHERE user_id = v_ord.recipient_user_id;

  INSERT INTO public.recharge_agent_transfers (
    agent_user_id, agent_profile_id, client_user_id, client_profile_id, amount, note
  )
  VALUES (
    v_ord.agent_user_id, v_agent_prof_id, v_ord.recipient_user_id, COALESCE(v_rec_prof.profile_id, 0),
    v_ord.coins_amount, 'Escrow Order #' || v_ord.order_code || COALESCE(' — ' || NULLIF(btrim(p_agent_note), ''), '')
  )
  RETURNING id INTO v_transfer_id;

  UPDATE public.recharge_escrow_orders
  SET status = 'released',
      agent_note = COALESCE(NULLIF(btrim(COALESCE(p_agent_note, '')), ''), agent_note),
      transfer_id = v_transfer_id,
      resolved_by = v_uid,
      resolved_at = now(),
      updated_at = now()
  WHERE id = v_ord.id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_ord.recipient_user_id, 'recharge_agent_transfer_in', v_ord.coins_amount,
    'Protected Escrow Recharge #' || v_ord.order_code,
    jsonb_build_object('order_id', v_ord.id, 'order_code', v_ord.order_code, 'agent_id', v_ord.agent_id, 'transfer_id', v_transfer_id)
  );

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_ord.agent_user_id, 'recharge_agent_transfer_out', -v_ord.coins_amount,
    'Released Escrow Order #' || v_ord.order_code,
    jsonb_build_object('order_id', v_ord.id, 'order_code', v_ord.order_code, 'recipient_user_id', v_ord.recipient_user_id, 'transfer_id', v_transfer_id)
  );

  PERFORM public.process_referral_commission_on_recharge(
    v_ord.recipient_user_id, v_ord.coins_amount, 'recharge_agent', 'transfer:' || v_transfer_id::text
  );

  IF v_agent.division_id IS NOT NULL THEN
    PERFORM famo_private.credit_regional_division_commission(
      v_agent.division_id, 'recharge_wholesale', 'transfer:' || v_transfer_id::text,
      v_ord.coins_amount::bigint, NULL, v_agent.id
    );
  END IF;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_ord.buyer_user_id,
    'recharge_escrow_released',
    'recharge_escrow_order',
    'Coins Credited #' || v_ord.order_code,
    v_ord.coins_amount::text || ' Coins from protected escrow order #' || v_ord.order_code || ' have been credited.'
  );

  RETURN jsonb_build_object('success', true, 'transfer_id', v_transfer_id, 'status', 'released');
END;
$function$;

-- Also hook Regional Division wholesale commission into direct agent sends
CREATE OR REPLACE FUNCTION public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_agent_user_id     uuid := auth.uid();
  v_agent_row         public.recharge_agents%rowtype;
  v_agent_profile_id  bigint;
  v_client_user_id    uuid;
  v_available_balance integer;
  v_transfer_id       bigint;
BEGIN
  IF v_agent_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN json_build_object('success', false, 'error', 'amount_must_be_positive');
  END IF;

  SELECT * INTO v_agent_row
  FROM public.recharge_agents
  WHERE user_id = v_agent_user_id
    AND is_active = true FOR UPDATE;

  IF NOT FOUND OR v_agent_row.profile_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'not_a_recharge_agent');
  END IF;
  v_agent_profile_id := v_agent_row.profile_id;

  SELECT id INTO v_client_user_id
  FROM public.profiles
  WHERE profile_id = p_client_profile_id;

  IF v_client_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'client_not_found');
  END IF;

  v_available_balance := public.get_recharge_agent_available_balance(v_agent_user_id);

  IF v_available_balance < p_amount THEN
    RETURN json_build_object('success', false, 'error', 'insufficient_recharge_balance');
  END IF;

  PERFORM public.ensure_wallet(v_client_user_id);

  UPDATE public.wallets
  SET coins = coins + p_amount,
      updated_at = now()
  WHERE user_id = v_client_user_id;

  INSERT INTO public.recharge_agent_transfers (
    agent_user_id, agent_profile_id, client_user_id, client_profile_id, amount, note
  )
  VALUES (
    v_agent_user_id, v_agent_profile_id, v_client_user_id, p_client_profile_id, p_amount, coalesce(p_note, '')
  )
  RETURNING id INTO v_transfer_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_client_user_id, 'recharge_agent_transfer_in', p_amount, 'Recharge from shipping agent',
    jsonb_build_object('agent_user_id', v_agent_user_id, 'agent_profile_id', v_agent_profile_id, 'amount', p_amount, 'note', coalesce(p_note, ''))
  );

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_agent_user_id, 'recharge_agent_transfer_out', -p_amount, 'Sent coins to client',
    jsonb_build_object('client_user_id', v_client_user_id, 'client_profile_id', p_client_profile_id, 'amount', p_amount, 'note', coalesce(p_note, ''))
  );

  PERFORM public.process_referral_commission_on_recharge(
    v_client_user_id, p_amount, 'recharge_agent', 'transfer:' || v_transfer_id::text
  );

  IF v_agent_row.division_id IS NOT NULL THEN
    PERFORM famo_private.credit_regional_division_commission(
      v_agent_row.division_id, 'recharge_wholesale', 'transfer:' || v_transfer_id::text,
      p_amount::bigint, NULL, v_agent_row.id
    );
  END IF;

  RETURN json_build_object('success', true);
END;
$function$;

DROP FUNCTION IF EXISTS public.dispute_recharge_escrow_order(uuid, text);
CREATE OR REPLACE FUNCTION public.dispute_recharge_escrow_order(p_order_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.recharge_escrow_orders%rowtype;
  v_reason text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF char_length(v_reason) < 4 THEN RETURN jsonb_build_object('success', false, 'error', 'dispute_reason_required'); END IF;

  SELECT * INTO v_ord FROM public.recharge_escrow_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR (v_ord.buyer_user_id <> v_uid AND v_ord.agent_user_id <> v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found');
  END IF;
  IF v_ord.status NOT IN ('payment_submitted', 'held') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_order_status');
  END IF;

  UPDATE public.recharge_escrow_orders
  SET status = 'disputed',
      dispute_reason = v_reason,
      updated_at = now()
  WHERE id = v_ord.id;

  RETURN jsonb_build_object('success', true, 'status', 'disputed');
END;
$function$;

DROP FUNCTION IF EXISTS public.get_my_recharge_escrow_orders(text);
CREATE OR REPLACE FUNCTION public.get_my_recharge_escrow_orders(p_role text DEFAULT 'buyer')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := lower(btrim(COALESCE(p_role, 'buyer')));
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  PERFORM public.expire_stale_recharge_escrow_orders();

  RETURN jsonb_build_object(
    'success', true,
    'orders', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'order_code', e.order_code,
          'agent_id', e.agent_id,
          'agent_name', ra.name,
          'agent_contact', ra.contact_info,
          'agent_payment_instructions', ra.payment_instructions,
          'agent_availability', ra.availability_status,
          'coins_amount', e.coins_amount,
          'estimated_usd', e.estimated_usd,
          'status', e.status,
          'hold_expires_at', e.hold_expires_at,
          'seconds_remaining', GREATEST(0, floor(extract(epoch FROM (e.hold_expires_at - now())))::integer),
          'payment_proof_url', e.payment_proof_url,
          'payment_reference', e.payment_reference,
          'buyer_note', e.buyer_note,
          'agent_note', e.agent_note,
          'dispute_reason', e.dispute_reason,
          'created_at', e.created_at,
          'buyer', jsonb_build_object('id', bp.id, 'profile_id', bp.profile_id, 'name', bp.name, 'avatar_url', bp.avatar_url),
          'recipient', jsonb_build_object('id', rp.id, 'profile_id', rp.profile_id, 'name', rp.name)
        )
        ORDER BY e.created_at DESC
      )
      FROM (
        SELECT * FROM public.recharge_escrow_orders eo
        WHERE (v_role = 'agent' AND eo.agent_user_id = v_uid)
           OR (v_role <> 'agent' AND eo.buyer_user_id = v_uid)
        ORDER BY eo.created_at DESC
        LIMIT 50
      ) e
      JOIN public.recharge_agents ra ON ra.id = e.agent_id
      LEFT JOIN public.profiles bp ON bp.id = e.buyer_user_id
      LEFT JOIN public.profiles rp ON rp.id = e.recipient_user_id
    ), '[]'::jsonb)
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_list_recharge_escrow_orders(text);
CREATE OR REPLACE FUNCTION public.admin_list_recharge_escrow_orders(p_status text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_st text := NULLIF(lower(btrim(COALESCE(p_status, ''))), '');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
    OR public.has_staff_permission(v_actor, 'can_manage_coins')
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM public.expire_stale_recharge_escrow_orders();

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'order_code', e.order_code,
        'agent_id', e.agent_id,
        'agent_name', ra.name,
        'coins_amount', e.coins_amount,
        'estimated_usd', e.estimated_usd,
        'status', e.status,
        'hold_expires_at', e.hold_expires_at,
        'payment_proof_url', e.payment_proof_url,
        'payment_reference', e.payment_reference,
        'buyer_note', e.buyer_note,
        'dispute_reason', e.dispute_reason,
        'created_at', e.created_at,
        'buyer', jsonb_build_object('id', bp.id, 'profile_id', bp.profile_id, 'name', bp.name),
        'agent', jsonb_build_object('id', ap.id, 'profile_id', ap.profile_id, 'name', ap.name)
      )
      ORDER BY (e.status = 'disputed') DESC, e.created_at DESC
    )
    FROM public.recharge_escrow_orders e
    JOIN public.recharge_agents ra ON ra.id = e.agent_id
    LEFT JOIN public.profiles bp ON bp.id = e.buyer_user_id
    LEFT JOIN public.profiles ap ON ap.id = e.agent_user_id
    WHERE v_st IS NULL OR v_st = 'all' OR e.status = v_st
  ), '[]'::jsonb);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_resolve_recharge_escrow_dispute(uuid, text, text);
CREATE OR REPLACE FUNCTION public.admin_resolve_recharge_escrow_dispute(
  p_order_id uuid,
  p_resolution text,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_res text := lower(btrim(COALESCE(p_resolution, '')));
  v_ord public.recharge_escrow_orders%rowtype;
  v_agent public.recharge_agents%rowtype;
  v_rec_prof public.profiles%rowtype;
  v_transfer_id bigint;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
    OR public.has_staff_permission(v_actor, 'can_manage_coins')
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_res NOT IN ('release_to_buyer', 'return_to_agent') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_resolution');
  END IF;

  SELECT * INTO v_ord FROM public.recharge_escrow_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'order_not_found'); END IF;
  IF v_ord.status NOT IN ('held', 'payment_submitted', 'disputed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_already_finalized');
  END IF;

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = v_ord.agent_id FOR UPDATE;

  IF v_res = 'release_to_buyer' THEN
    SELECT * INTO v_rec_prof FROM public.profiles WHERE id = v_ord.recipient_user_id;
    PERFORM public.ensure_wallet(v_ord.recipient_user_id);
    UPDATE public.wallets SET coins = coins + v_ord.coins_amount, updated_at = now() WHERE user_id = v_ord.recipient_user_id;

    INSERT INTO public.recharge_agent_transfers (
      agent_user_id, agent_profile_id, client_user_id, client_profile_id, amount, note
    )
    VALUES (
      v_ord.agent_user_id, COALESCE(v_agent.profile_id, 0), v_ord.recipient_user_id, COALESCE(v_rec_prof.profile_id, 0),
      v_ord.coins_amount, 'Admin Dispute Release #' || v_ord.order_code
    )
    RETURNING id INTO v_transfer_id;

    UPDATE public.recharge_escrow_orders
    SET status = 'resolved_buyer',
        agent_note = COALESCE(NULLIF(btrim(COALESCE(p_admin_note, '')), ''), agent_note),
        transfer_id = v_transfer_id,
        resolved_by = v_actor,
        resolved_at = now(),
        updated_at = now()
    WHERE id = v_ord.id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_ord.recipient_user_id, 'recharge_agent_transfer_in', v_ord.coins_amount,
      'Admin Released Escrow Order #' || v_ord.order_code,
      jsonb_build_object('order_id', v_ord.id, 'admin_id', v_actor, 'transfer_id', v_transfer_id)
    );

    PERFORM public.process_referral_commission_on_recharge(
      v_ord.recipient_user_id, v_ord.coins_amount, 'recharge_agent', 'transfer:' || v_transfer_id::text
    );
    IF v_agent.division_id IS NOT NULL THEN
      PERFORM famo_private.credit_regional_division_commission(
        v_agent.division_id, 'recharge_wholesale', 'transfer:' || v_transfer_id::text,
        v_ord.coins_amount::bigint, NULL, v_agent.id
      );
    END IF;
  ELSE
    UPDATE public.recharge_escrow_orders
    SET status = 'resolved_agent',
        agent_note = COALESCE(NULLIF(btrim(COALESCE(p_admin_note, '')), ''), agent_note),
        resolved_by = v_actor,
        resolved_at = now(),
        updated_at = now()
    WHERE id = v_ord.id;
  END IF;

  RETURN jsonb_build_object('success', true, 'resolution', v_res);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_recharge_agents()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
    OR public.has_staff_permission(v_actor, 'can_manage_coins')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', ra.id,
        'name', ra.name,
        'user_id', ra.user_id,
        'profile_id', ra.profile_id,
        'country_code', ra.country_code,
        'contact_info', ra.contact_info,
        'payment_instructions', ra.payment_instructions,
        'availability_status', ra.availability_status,
        'push_alerts_enabled', ra.push_alerts_enabled,
        'max_single_order_coins', ra.max_single_order_coins,
        'division_id', ra.division_id,
        'division_name', rd.name,
        'is_active', ra.is_active,
        'created_at', ra.created_at,
        'updated_at', ra.updated_at,
        'owner_name', pr.name,
        'avatar_url', pr.avatar_url,
        'available_coins', COALESCE(public.get_recharge_agent_available_balance(ra.user_id), 0),
        'active_escrow_held_coins', COALESCE((
          SELECT sum(eo.coins_amount)::integer
          FROM public.recharge_escrow_orders eo
          WHERE eo.agent_user_id = ra.user_id
            AND (eo.status IN ('payment_submitted','disputed') OR (eo.status = 'held' AND eo.hold_expires_at > now()))
        ), 0),
        'pending_splits_count', (
          SELECT count(*)::integer
          FROM public.gem_withdrawal_splits s
          WHERE s.recharge_agent_id = ra.id AND s.status = 'pending'
        )
      )
      ORDER BY ra.is_active DESC, ra.id ASC
    )
    FROM public.recharge_agents ra
    LEFT JOIN public.profiles pr ON pr.id = ra.user_id
    LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  ), '[]'::jsonb);
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.3 Independent Family Member Withdrawals
-- ----------------------------------------------------------------------------
UPDATE public.agency_memberships
SET withdrawal_method = 'self'
WHERE left_at IS NULL
  AND COALESCE(role, 'member') <> 'owner'
  AND COALESCE(withdrawal_method, 'agent') <> 'self';

ALTER TABLE public.agency_memberships
  ALTER COLUMN withdrawal_method SET DEFAULT 'self';

CREATE OR REPLACE FUNCTION public.set_my_family_withdrawal_method(p_method text, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_method text := lower(btrim(COALESCE(p_method, '')));
  v_row public.agency_memberships%rowtype;
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_method = 'agent' THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_leader_withdrawal_retired');
  END IF;
  IF v_method NOT IN ('self', 'direct', 'recharge_agent') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_withdrawal_method');
  END IF;

  SELECT * INTO v_row FROM public.agency_memberships
  WHERE user_id = v_uid AND left_at IS NULL
  ORDER BY joined_at DESC LIMIT 1 FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_family');
  END IF;

  UPDATE public.agency_memberships
  SET withdrawal_method = 'self',
      withdrawal_note = COALESCE(
        v_clean_note,
        CASE WHEN v_method IN ('direct','recharge_agent') THEN v_method ELSE withdrawal_note END
      )
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'success', true,
    'withdrawal_method', 'self',
    'preferred_channel', v_method,
    'agency_id', v_row.agency_id
  );
END;
$function$;

-- Retire delegated member pooling in source_quote while preserving leader commission ($0.0005 / Gem)
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.source_quote(p_owner uuid, p_cycle bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
BEGIN
  PERFORM famo_withdrawal_pricing.sync_commission_sources(p_owner);

  IF NOT EXISTS (
    SELECT 1 FROM public.agency_withdrawal_cycles c
    JOIN famo_private.agency_cycle_funding f ON f.cycle_id = c.id
    WHERE c.id = p_cycle AND c.agency_user_id = p_owner AND c.status = 'open' AND f.baseline_gems = 0
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gem_withdrawal_requests r
    WHERE r.cycle_id = p_cycle
      AND NOT EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations a WHERE a.request_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items gi WHERE gi.request_id = r.id)
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  SELECT COALESCE(sum(gems - reserved - spent), 0) INTO v_comm_avail
  FROM famo_withdrawal_pricing.commission_lots WHERE owner_id = p_owner;

  -- Exact PDF rate: $0.0005 / gem => 20 gems = $0.01 (1 cent)
  v_comm_withdrawable := (v_comm_avail / 20) * 20;
  v_comm_carried := v_comm_avail - v_comm_withdrawable;
  v_comm_cents := (v_comm_withdrawable / 20)::bigint;

  RETURN jsonb_build_object(
    'available_gems', v_comm_avail,
    'withdrawable_gems', v_comm_withdrawable,
    'carried_gems', v_comm_carried,
    'usd_cents', v_comm_cents,
    'payout_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_available_gems', v_comm_avail,
    'leader_commission_gems', v_comm_withdrawable,
    'leader_commission_carried_gems', v_comm_carried,
    'leader_commission_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_cents', v_comm_cents,
    'delegated_members_gems', 0,
    'delegated_members_carried_gems', 0,
    'delegated_members_usd', 0,
    'delegated_members_cents', 0,
    'delegated_members', '[]'::jsonb,
    'min_payout_usd', 100,
    'meets_minimum', (v_comm_cents >= 10000)
  );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.4 Hybrid Agencies & Flexible Influencer Sponsorships (15% Fixed FAMO Fee)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.agencies'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) ILIKE '%agency_type%' OR pg_get_constraintdef(oid) ILIKE '%specialty_tag%')
  LOOP
    EXECUTE format('ALTER TABLE public.agencies DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  ALTER TABLE public.agencies
    ADD CONSTRAINT agencies_agency_type_check CHECK (agency_type IN ('creator_management', 'ad_agency', 'hybrid'));
  ALTER TABLE public.agencies
    ADD CONSTRAINT agencies_specialty_tag_check CHECK (specialty_tag IN ('general', 'live_broadcast', 'voice_rooms', 'creators_ads'));

  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.family_creation_requests'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%agency_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.family_creation_requests DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  ALTER TABLE public.family_creation_requests
    ADD CONSTRAINT family_creation_requests_agency_type_check CHECK (agency_type IN ('creator_management', 'ad_agency', 'hybrid'));
END $$;

UPDATE public.agencies
SET supports_creator_management = CASE WHEN agency_type IN ('creator_management', 'hybrid') THEN true ELSE false END,
    supports_ad_agency = CASE WHEN agency_type IN ('ad_agency', 'hybrid') THEN true ELSE false END;

CREATE OR REPLACE VIEW public.v_agencies_with_members_count AS
SELECT a.id,
    a.name,
    a.owner_user_id,
    a.is_active,
    a.created_at,
    a.agency_code,
    a.banned_at,
    a.ban_reason,
    count(m.id) FILTER (WHERE m.left_at IS NULL) AS members_count,
    a.agency_type,
    a.description,
    a.logo_url,
    a.country_code,
    a.tagline,
    a.referral_enabled,
    a.custom_referral_rate_pct,
    a.custom_ad_commission_pct,
    a.supports_creator_management,
    a.supports_ad_agency,
    a.specialty_tag,
    a.division_id
FROM public.agencies a
LEFT JOIN public.agency_memberships m ON m.agency_id = a.id
GROUP BY a.id;

CREATE OR REPLACE FUNCTION public.submit_family_creation_request(
  p_proposed_name text,
  p_description text DEFAULT NULL::text,
  p_country_code text DEFAULT NULL::text,
  p_logo_url text DEFAULT NULL::text,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(COALESCE(p_proposed_name, ''));
  v_raw_track text := lower(btrim(COALESCE(p_agency_type, '')));
  v_track text := CASE
    WHEN v_raw_track = 'hybrid' THEN 'hybrid'
    WHEN v_raw_track = 'ad_agency' THEN 'ad_agency'
    ELSE 'creator_management'
  END;
  v_prof public.profiles%rowtype;
  v_cfg jsonb;
  v_fee integer;
  v_wallet public.wallets%rowtype;
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR COALESCE(v_prof.is_blocked, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'account_unavailable');
  END IF;
  IF NOT (COALESCE(v_prof.verified, false) AND (v_prof.verified_until IS NULL OR v_prof.verified_until > now())) THEN
    RETURN jsonb_build_object('success', false, 'error', 'kyc_verification_required');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_family_name');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_uid AND left_at IS NULL)
     OR EXISTS (SELECT 1 FROM public.agencies WHERE owner_user_id = v_uid AND is_active = true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_in_family');
  END IF;
  IF EXISTS (SELECT 1 FROM public.family_creation_requests WHERE requester_user_id = v_uid AND status = 'pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_request_already_pending');
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_fee := COALESCE((v_cfg #>> '{kyc_fees,family_creation_coins}')::integer, 5000);

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_fee);
  END IF;

  IF v_fee > 0 THEN
    UPDATE public.wallets SET coins = coins - v_fee, updated_at = now() WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.family_creation_requests (
    requester_user_id, proposed_name, description, country_code, logo_url, fee_coins, escrow_status, status, agency_type
  )
  VALUES (
    v_uid, v_name, NULLIF(btrim(COALESCE(p_description, '')), ''),
    NULLIF(upper(left(btrim(COALESCE(p_country_code, '')), 2)), ''),
    NULLIF(btrim(COALESCE(p_logo_url, '')), ''),
    v_fee, 'held', 'pending', v_track
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'family_creation_escrow',
    -v_fee,
    'Family creation request escrow #' || v_req_id,
    jsonb_build_object('request_id', v_req_id, 'proposed_name', v_name, 'agency_type', v_track)
  );

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'fee_coins', v_fee, 'agency_type', v_track);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_family_creation_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.family_creation_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_agency_id uuid;
  v_code text;
  v_track text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.family_creation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed'); END IF;

  v_track := CASE
    WHEN v_req.agency_type = 'hybrid' THEN 'hybrid'
    WHEN v_req.agency_type = 'ad_agency' THEN 'ad_agency'
    ELSE 'creator_management'
  END;

  IF v_dec = 'approved' THEN
    IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_req.requester_user_id AND left_at IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'requester_already_in_family');
    END IF;

    v_code := 'FAMO-' || upper(substr(gen_random_uuid()::text, 1, 6));
    INSERT INTO public.agencies (
      name, owner_user_id, is_active, agency_code, agency_type,
      supports_creator_management, supports_ad_agency,
      description, country_code, logo_url, referral_enabled
    )
    VALUES (
      v_req.proposed_name, v_req.requester_user_id, true, v_code,
      v_track,
      (v_track IN ('creator_management', 'hybrid')),
      (v_track IN ('ad_agency', 'hybrid')),
      v_req.description, v_req.country_code, v_req.logo_url, true
    )
    RETURNING id INTO v_agency_id;

    INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method)
    VALUES (v_agency_id, v_req.requester_user_id, 'owner', 'self');

    UPDATE public.profiles SET is_agent = true WHERE id = v_req.requester_user_id;
    PERFORM famo_private.ensure_user_referral_code(v_req.requester_user_id);

    UPDATE public.family_creation_requests SET
      status = 'approved', escrow_status = 'finalized', created_agency_id = v_agency_id,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_approved',
      'agency',
      'Family Request Approved',
      'Congratulations! Your ' || CASE
        WHEN v_track = 'hybrid' THEN 'Hybrid Full-Service Agency'
        WHEN v_track = 'ad_agency' THEN 'Advertising Agency'
        ELSE 'Creator Management Family'
      END || ' "' || v_req.proposed_name || '" has been approved.'
    );
  ELSE
    IF v_req.escrow_status = 'held' AND v_req.fee_coins > 0 THEN
      PERFORM public.ensure_wallet(v_req.requester_user_id);
      UPDATE public.wallets SET coins = coins + v_req.fee_coins, updated_at = now() WHERE user_id = v_req.requester_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_req.requester_user_id, 'family_creation_refund', v_req.fee_coins,
        'Automatic 100% Coin refund for rejected family request #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.family_creation_requests SET
      status = 'rejected',
      escrow_status = CASE WHEN v_req.escrow_status = 'held' THEN 'refunded' ELSE v_req.escrow_status END,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_rejected',
      'agency',
      'Family Creation Update',
      COALESCE(
        'Your request for "' || v_req.proposed_name || '" was not approved and 100% of your escrowed Coins (' || v_req.fee_coins || ') were refunded. Note: ' || NULLIF(btrim(p_note), ''),
        'Your request for "' || v_req.proposed_name || '" was not approved and 100% of your escrowed Coins (' || v_req.fee_coins || ') were refunded.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'decision', v_dec, 'agency_id', v_agency_id, 'agency_type', v_track);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_create_agency(
  p_name text,
  p_owner_user_id uuid,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agency_id uuid;
  v_code text;
  v_try int := 0;
  v_raw text := lower(btrim(COALESCE(p_agency_type, '')));
  v_track text := CASE WHEN v_raw = 'hybrid' THEN 'hybrid' WHEN v_raw = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;
  v_ref_code text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'name_required');
  END IF;
  IF p_owner_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_owner_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_not_found');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = p_owner_user_id AND left_at IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_already_in_family');
  END IF;

  LOOP
    v_try := v_try + 1;
    IF v_try > 50 THEN RAISE EXCEPTION 'failed_to_generate_unique_code'; END IF;
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.agencies WHERE agency_code = v_code)
          AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_code);
  END LOOP;

  INSERT INTO public.agencies (
    name, owner_user_id, agency_code, agency_type,
    supports_creator_management, supports_ad_agency,
    referral_enabled, is_active, created_at, updated_at
  )
  VALUES (
    btrim(p_name), p_owner_user_id, v_code, v_track,
    (v_track IN ('creator_management', 'hybrid')),
    (v_track IN ('ad_agency', 'hybrid')),
    true, true, now(), now()
  )
  RETURNING id INTO v_agency_id;

  INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method, joined_at)
  VALUES (v_agency_id, p_owner_user_id, 'owner', 'self', now())
  ON CONFLICT DO NOTHING;

  UPDATE public.profiles SET is_agent = true WHERE id = p_owner_user_id;
  v_ref_code := famo_private.ensure_user_referral_code(p_owner_user_id);

  RETURN jsonb_build_object(
    'success', true,
    'agency_id', v_agency_id,
    'agency_code', v_code,
    'agency_type', v_track,
    'referral_code', v_ref_code,
    'owner_user_id', p_owner_user_id
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_update_agency_track(uuid, text, boolean, numeric, numeric);
DROP FUNCTION IF EXISTS public.admin_update_agency_track(uuid, text, boolean, numeric, numeric, text);
CREATE OR REPLACE FUNCTION public.admin_update_agency_track(
  p_agency_id uuid,
  p_agency_type text,
  p_referral_enabled boolean DEFAULT true,
  p_custom_referral_rate_pct numeric DEFAULT NULL::numeric,
  p_custom_ad_commission_pct numeric DEFAULT NULL::numeric,
  p_specialty_tag text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_raw text := lower(btrim(COALESCE(p_agency_type, '')));
  v_track text := CASE
    WHEN v_raw = 'hybrid' THEN 'hybrid'
    WHEN v_raw = 'ad_agency' THEN 'ad_agency'
    ELSE 'creator_management'
  END;
  v_ref_rate numeric(5,2);
  v_ad_rate numeric(5,2);
  v_spec text := CASE
    WHEN lower(btrim(COALESCE(p_specialty_tag, ''))) IN ('general', 'live_broadcast', 'voice_rooms', 'creators_ads')
    THEN lower(btrim(p_specialty_tag))
    ELSE NULL
  END;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_ref_rate := CASE WHEN p_custom_referral_rate_pct IS NULL THEN NULL ELSE GREATEST(0, LEAST(15, round(p_custom_referral_rate_pct, 2))) END;
  v_ad_rate := CASE WHEN p_custom_ad_commission_pct IS NULL THEN NULL ELSE GREATEST(0, LEAST(15, round(p_custom_ad_commission_pct, 2))) END;

  UPDATE public.agencies
  SET agency_type = v_track,
      supports_creator_management = (v_track IN ('creator_management', 'hybrid')),
      supports_ad_agency = (v_track IN ('ad_agency', 'hybrid')),
      specialty_tag = COALESCE(v_spec, specialty_tag),
      referral_enabled = COALESCE(p_referral_enabled, true),
      custom_referral_rate_pct = v_ref_rate,
      custom_ad_commission_pct = v_ad_rate,
      updated_at = now()
  WHERE id = p_agency_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'agency_id', p_agency_id,
    'agency_type', v_track,
    'supports_creator_management', (v_track IN ('creator_management', 'hybrid')),
    'supports_ad_agency', (v_track IN ('ad_agency', 'hybrid')),
    'referral_enabled', COALESCE(p_referral_enabled, true),
    'custom_referral_rate_pct', v_ref_rate,
    'custom_ad_commission_pct', v_ad_rate
  );
END;
$function$;

-- Update ad_agency_create_delegation_invite, agency_create_delegated_campaign, agency_publish_business_page_post, get_my_agency_growth_hub to support 'hybrid'
CREATE OR REPLACE FUNCTION public.ad_agency_create_delegation_invite(
  p_client_profile_id bigint DEFAULT NULL::bigint,
  p_business_page_id uuid DEFAULT NULL::uuid,
  p_scopes jsonb DEFAULT NULL::jsonb,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_client_id uuid;
  v_origin text := CASE WHEN p_client_profile_id IS NULL THEN 'external_link' ELSE 'in_app' END;
  v_token text := replace(gen_random_uuid()::text || substr(gen_random_uuid()::text, 1, 8), '-', '');
  v_scopes jsonb := jsonb_build_object(
    'manage_campaigns', COALESCE((p_scopes->>'manage_campaigns')::boolean, true),
    'publish_posts', COALESCE((p_scopes->>'publish_posts')::boolean, true),
    'view_analytics', COALESCE((p_scopes->>'view_analytics')::boolean, true)
  );
  v_del_id uuid;
  v_ref_code text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.* INTO v_agency
  FROM public.agencies a
  WHERE a.is_active = true
    AND a.banned_at IS NULL
    AND (
      a.owner_user_id = v_uid
      OR EXISTS (
        SELECT 1 FROM public.agency_memberships m
        WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL
      )
    )
  ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_agency');
  END IF;
  IF NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_track_required');
  END IF;

  IF p_client_profile_id IS NOT NULL THEN
    SELECT id INTO v_client_id FROM public.profiles WHERE profile_id = p_client_profile_id LIMIT 1;
    IF v_client_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'client_not_found'); END IF;
    IF v_client_id = v_uid OR v_client_id = v_agency.owner_user_id OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = v_agency.id AND m.user_id = v_client_id AND m.left_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_member_cannot_be_client');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.ad_agency_delegations
      WHERE agency_id = v_agency.id AND client_user_id = v_client_id AND status IN ('pending', 'active')
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'delegation_already_exists');
    END IF;
    IF p_business_page_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.business_pages WHERE id = p_business_page_id AND owner_user_id = v_client_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
  END IF;

  v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);

  INSERT INTO public.ad_agency_delegations (
    agency_id, client_user_id, business_page_id, invite_token, origin, status, scopes, invited_by, note, expires_at
  )
  VALUES (
    v_agency.id, v_client_id, p_business_page_id, v_token, v_origin, 'pending', v_scopes, v_uid,
    NULLIF(btrim(COALESCE(p_note, '')), ''), now() + interval '30 days'
  )
  RETURNING id INTO v_del_id;

  IF v_client_id IS NOT NULL THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid, v_client_id, 'ad_delegation_invite', 'ad_agency_delegation',
      'Ad Agency Delegation Request',
      'Agency "' || v_agency.name || '" invited you to authorize ad management. Review and approve/decline anytime from Ads Center.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', v_del_id,
    'invite_token', v_token,
    'referral_code', v_ref_code,
    'origin', v_origin,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.agency_create_delegated_campaign(p_promo_card_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.delegated_promo_cards%rowtype;
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_format text := lower(btrim(COALESCE(p_payload->>'format', '')));
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_geo_scope text := lower(btrim(COALESCE(p_payload->>'geo_scope', 'single_country')));
  v_days integer := COALESCE((p_payload->>'duration_days')::integer, 7);
  v_countries text[];
  v_cards jsonb := COALESCE(p_payload->'cards', '[]'::jsonb);
  v_quote jsonb;
  v_total integer;
  v_avail integer;
  v_camp_id uuid;
  v_card_item jsonb;
  v_idx integer := 0;
  v_post_id bigint := NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint;
  v_room_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid;
  v_bcast_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = p_promo_card_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_found'); END IF;
  IF v_card.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_active'); END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = v_card.delegation_id FOR UPDATE;
  IF NOT FOUND OR v_del.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active'); END IF;
  IF NOT COALESCE((v_del.scopes->>'manage_campaigns')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_manage_campaigns_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_card.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 100 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_campaign_title'); END IF;
  IF NOT (v_format = ANY(v_card.allowed_formats)) THEN RETURN jsonb_build_object('success', false, 'error', 'format_not_allowed_on_card'); END IF;

  v_page_id := COALESCE(v_page_id, v_card.business_page_id);
  IF v_card.business_page_id IS NOT NULL AND v_page_id IS DISTINCT FROM v_card.business_page_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'promo_card_locked_to_business_page');
  END IF;
  IF v_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_page_id AND owner_user_id = v_card.client_user_id AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF v_format = 'carousel_shelf' THEN
    IF jsonb_typeof(v_cards) <> 'array' OR jsonb_array_length(v_cards) < 2 OR jsonb_array_length(v_cards) > 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'carousel_requires_2_to_6_cards');
    END IF;
  ELSIF v_format = 'promoted_post' THEN
    IF v_post_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.posts WHERE id = v_post_id AND user_id = v_card.client_user_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_post');
    END IF;
  ELSIF v_format = 'promoted_room_live' THEN
    IF v_room_id IS NULL AND v_bcast_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'room_or_live_required'); END IF;
    IF v_room_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.live_rooms WHERE id = v_room_id AND owner_user_id = v_card.client_user_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_room');
    END IF;
    IF v_bcast_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM famo_private.broadcasts WHERE id = v_bcast_id AND host_id = v_card.client_user_id AND state <> 'ended'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_broadcast');
    END IF;
  ELSIF v_format = 'banner' THEN
    IF NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), '') IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'banner_image_required');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_ad_format');
  END IF;

  SELECT COALESCE(array_agg(upper(left(btrim(val), 2))), '{}'::text[])
  INTO v_countries
  FROM jsonb_array_elements_text(COALESCE(p_payload->'target_countries', '[]'::jsonb)) AS val
  WHERE length(btrim(val)) >= 2;

  v_quote := public.calculate_ad_campaign_quote(v_format, v_days, v_geo_scope);
  v_total := (v_quote->>'total_cost_coins')::integer;
  v_avail := GREATEST(0, v_card.total_coins - v_card.spent_coins - v_card.reserved_coins - v_card.refunded_coins);

  IF v_avail < v_total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_promo_card_balance', 'required_coins', v_total, 'available_coins', v_avail);
  END IF;

  UPDATE public.delegated_promo_cards SET reserved_coins = reserved_coins + v_total, updated_at = now() WHERE id = v_card.id;

  INSERT INTO public.ad_campaigns (
    advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
    target_post_id, target_room_id, target_broadcast_id, banner_image_url,
    cta_type, cta_label, cta_target, geo_scope, target_countries,
    duration_days, daily_rate_coins, geo_multiplier, total_cost_coins, escrow_status, status,
    delegated_agency_id, delegation_id, promo_card_id, launched_by_user_id
  )
  VALUES (
    v_card.client_user_id, v_page_id, v_format, v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    COALESCE(NULLIF(btrim(COALESCE(p_payload->>'disclosure_label', '')), ''), 'Partner Spotlight'),
    v_post_id, v_room_id, v_bcast_id,
    NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), ''),
    CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room', 'live') THEN p_payload->>'cta_type' ELSE 'url' END,
    NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'cta_target', '')), ''),
    v_geo_scope, v_countries,
    (v_quote->>'duration_days')::integer,
    (v_quote->>'daily_rate_coins')::integer,
    (v_quote->>'geo_multiplier')::numeric,
    v_total, 'held', 'pending',
    v_agency.id, v_del.id, v_card.id, v_uid
  )
  RETURNING id INTO v_camp_id;

  IF v_format = 'carousel_shelf' THEN
    FOR v_card_item IN SELECT * FROM jsonb_array_elements(v_cards) LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.ad_campaign_cards (
        campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target
      )
      VALUES (
        v_camp_id, v_idx, COALESCE(v_card_item->>'image_url', ''), btrim(COALESCE(v_card_item->>'title', '')),
        NULLIF(btrim(COALESCE(v_card_item->>'description', '')), ''),
        NULLIF(btrim(COALESCE(v_card_item->>'price_label', '')), ''),
        CASE WHEN COALESCE(v_card_item->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room') THEN v_card_item->>'cta_type' ELSE 'url' END,
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_label', '')), ''), 'Learn More'),
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_target', '')), ''), '/business')
      );
    END LOOP;
  END IF;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_card.client_user_id, 'ad_submitted_by_agency', 'ad_campaign', 'Campaign Submitted via Agency',
    'Agency "' || v_agency.name || '" submitted campaign "' || v_title || '" (' || v_total::text || ' Coins) using Promo Card #' || v_card.card_code || '.'
  );

  RETURN jsonb_build_object('success', true, 'campaign_id', v_camp_id, 'total_cost_coins', v_total, 'promo_card_code', v_card.card_code);
END;
$function$;

CREATE OR REPLACE FUNCTION public.agency_publish_business_page_post(
  p_delegation_id uuid,
  p_business_page_id uuid,
  p_caption text,
  p_visibility text DEFAULT 'public'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_bp public.business_pages%rowtype;
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'caption_required'); END IF;
  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN v_vis := 'public'; END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id;
  IF NOT FOUND OR v_del.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active'); END IF;
  IF NOT COALESCE((v_del.scopes->>'publish_posts')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_publish_posts_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_del.business_page_id IS NOT NULL AND p_business_page_id IS DISTINCT FROM v_del.business_page_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_locked_to_business_page');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages
  WHERE id = p_business_page_id AND owner_user_id = v_del.client_user_id AND COALESCE(is_active, true) = true;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found'); END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);
  v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;

  INSERT INTO public.posts (user_id, type, caption, visibility, moderation_status, business_page_id)
  VALUES (v_del.client_user_id, 'text', left(v_final_caption, 2200), v_vis, 'approved', v_bp.id)
  RETURNING id INTO v_post_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_del.client_user_id, 'agency_post_published', 'post', 'Business Post Published by Agency',
    'Agency "' || v_agency.name || '" published a new post on your Business Page "' || v_bp.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'post_id', v_post_id, 'url', v_url);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_agency_growth_hub()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_is_leader boolean := false;
  v_cfg jsonb;
  v_dt jsonb;
  v_ref_code text;
  v_ref_rate numeric(5,2);
  v_win_days integer;
  v_ad_rate numeric(5,2);
  v_has_ad boolean := false;
  v_referrals jsonb := '[]'::jsonb;
  v_ref_earnings jsonb := '[]'::jsonb;
  v_delegations jsonb := '[]'::jsonb;
  v_cards jsonb := '[]'::jsonb;
  v_campaigns jsonb := '[]'::jsonb;
  v_commissions jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT a.* INTO v_agency
  FROM public.agencies a
  WHERE a.is_active = true
    AND a.banned_at IS NULL
    AND (
      a.owner_user_id = v_uid
      OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL)
    )
  ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_in_agency'); END IF;

  v_is_leader := (v_agency.owner_user_id = v_uid);
  v_has_ad := COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid'));

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);

  IF v_agency.agency_type = 'ad_agency' THEN
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'ad_agency_new_client_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'ad_agency_new_client_window_days')::integer, 90)));
  ELSE
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'creator_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'creator_referral_window_days')::integer, 90)));
  END IF;
  v_ad_rate := GREATEST(0, LEAST(15, COALESCE(v_agency.custom_ad_commission_pct, (v_dt->>'ad_agency_commission_pct')::numeric, 8)));

  IF v_is_leader THEN
    v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', r.id, 'referred_user_id', r.referred_user_id,
        'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
        'source_track', r.source_track, 'commission_rate', r.commission_rate,
        'window_days', r.window_days, 'is_active', r.is_active,
        'expires_at', r.expires_at, 'created_at', r.created_at,
        'total_earned_coins', COALESCE((SELECT sum(e.commission_coins) FROM public.agency_referral_earnings e WHERE e.agent_user_id = v_agency.owner_user_id AND e.referred_user_id = r.referred_user_id AND e.status = 'paid'), 0)
      ) ORDER BY r.created_at DESC
    ), '[]'::jsonb)
    INTO v_referrals
    FROM public.agency_referrals r
    JOIN public.profiles p ON p.id = r.referred_user_id
    WHERE r.agent_user_id = v_agency.owner_user_id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(e) || jsonb_build_object(
        'referred_user', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url)
      ) ORDER BY e.created_at DESC
    ), '[]'::jsonb)
    INTO v_ref_earnings
    FROM (SELECT * FROM public.agency_referral_earnings WHERE agent_user_id = v_agency.owner_user_id ORDER BY created_at DESC LIMIT 60) e
    JOIN public.profiles p ON p.id = e.referred_user_id;
  ELSE
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = v_agency.owner_user_id;
  END IF;

  IF v_has_ad THEN
    SELECT COALESCE(jsonb_agg(
      to_jsonb(d) || jsonb_build_object(
        'client', CASE WHEN cp.id IS NULL THEN NULL ELSE jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name, 'avatar_url', cp.avatar_url) END,
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
        'client_pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', cbp.id, 'name', cbp.name, 'slug', cbp.slug) ORDER BY cbp.created_at DESC) FROM public.business_pages cbp WHERE cbp.owner_user_id = d.client_user_id AND cbp.is_active = true), '[]'::jsonb),
        'client_posts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', po.id, 'caption', left(po.caption, 80), 'type', po.type) ORDER BY po.created_at DESC) FROM (SELECT id, caption, type, created_at FROM public.posts WHERE user_id = d.client_user_id AND is_active = true ORDER BY created_at DESC LIMIT 20) po), '[]'::jsonb),
        'client_rooms', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', lr.id, 'title', lr.title) ORDER BY lr.created_at DESC) FROM public.live_rooms lr WHERE lr.owner_user_id = d.client_user_id AND lr.is_active = true), '[]'::jsonb),
        'client_broadcasts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', br.id, 'title', br.title, 'state', br.state) ORDER BY br.created_at DESC) FROM famo_private.broadcasts br WHERE br.host_id = d.client_user_id AND br.state <> 'ended'), '[]'::jsonb)
      ) ORDER BY d.created_at DESC
    ), '[]'::jsonb)
    INTO v_delegations
    FROM public.ad_agency_delegations d
    LEFT JOIN public.profiles cp ON cp.id = d.client_user_id
    LEFT JOIN public.business_pages bp ON bp.id = d.business_page_id
    WHERE d.agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(cd) || jsonb_build_object(
        'available_coins', GREATEST(0, cd.total_coins - cd.spent_coins - cd.reserved_coins - cd.refunded_coins),
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name, 'avatar_url', cp.avatar_url),
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
      ) ORDER BY cd.created_at DESC
    ), '[]'::jsonb)
    INTO v_cards
    FROM public.delegated_promo_cards cd
    JOIN public.profiles cp ON cp.id = cd.client_user_id
    LEFT JOIN public.business_pages bp ON bp.id = cd.business_page_id
    WHERE cd.agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(c) || jsonb_build_object(
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
        'promo_card_code', pc.card_code
      ) ORDER BY c.created_at DESC
    ), '[]'::jsonb)
    INTO v_campaigns
    FROM public.ad_campaigns c
    JOIN public.profiles cp ON cp.id = c.advertiser_user_id
    LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
    LEFT JOIN public.delegated_promo_cards pc ON pc.id = c.promo_card_id
    WHERE c.delegated_agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(cm) || jsonb_build_object(
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
        'campaign_title', ac.title,
        'promo_card_code', pc.card_code
      ) ORDER BY cm.created_at DESC
    ), '[]'::jsonb)
    INTO v_commissions
    FROM public.ad_agency_commissions cm
    JOIN public.profiles cp ON cp.id = cm.client_user_id
    JOIN public.ad_campaigns ac ON ac.id = cm.campaign_id
    LEFT JOIN public.delegated_promo_cards pc ON pc.id = cm.promo_card_id
    WHERE cm.agency_id = v_agency.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_leader', v_is_leader,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'agency_type', v_agency.agency_type,
      'supports_creator_management', COALESCE(v_agency.supports_creator_management, v_agency.agency_type IN ('creator_management', 'hybrid')),
      'supports_ad_agency', v_has_ad,
      'specialty_tag', COALESCE(v_agency.specialty_tag, 'general'),
      'division_id', v_agency.division_id,
      'referral_enabled', COALESCE(v_agency.referral_enabled, true),
      'referral_code', v_ref_code,
      'effective_referral_rate_pct', v_ref_rate,
      'effective_window_days', v_win_days,
      'effective_ad_commission_pct', v_ad_rate
    ),
    'referrals', v_referrals,
    'referral_earnings', v_ref_earnings,
    'delegations', v_delegations,
    'promo_cards', v_cards,
    'delegated_campaigns', v_campaigns,
    'ad_commissions', v_commissions
  );
END;
$function$;

-- Also hook Regional Division commission into admin_review_ad_campaign on activation
CREATE OR REPLACE FUNCTION public.admin_review_ad_campaign(p_campaign_id uuid, p_decision text, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_camp public.ad_campaigns%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_card public.delegated_promo_cards%rowtype;
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_cfg jsonb;
  v_dt jsonb;
  v_rate numeric(5,2);
  v_comm integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('active', 'paused', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_camp FROM public.ad_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'campaign_not_found'); END IF;

  IF v_dec = 'active' THEN
    IF v_camp.delegation_id IS NOT NULL THEN
      SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = v_camp.delegation_id FOR UPDATE;
      IF NOT FOUND OR v_del.status <> 'active' THEN
        RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active');
      END IF;
    END IF;

    IF v_camp.promo_card_id IS NOT NULL AND v_camp.escrow_status = 'held' THEN
      SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = v_camp.promo_card_id FOR UPDATE;
      IF FOUND THEN
        UPDATE public.delegated_promo_cards
        SET reserved_coins = GREATEST(0, reserved_coins - v_camp.total_cost_coins),
            spent_coins = spent_coins + LEAST(reserved_coins, v_camp.total_cost_coins),
            status = CASE
              WHEN (spent_coins + LEAST(reserved_coins, v_camp.total_cost_coins) + refunded_coins) >= total_coins
                   AND reserved_coins <= v_camp.total_cost_coins
              THEN 'exhausted'
              ELSE status
            END,
            updated_at = now()
        WHERE id = v_card.id;
      END IF;
    END IF;

    UPDATE public.ad_campaigns SET
      status = 'active',
      escrow_status = 'finalized',
      starts_at = COALESCE(starts_at, now()),
      ends_at = COALESCE(ends_at, now() + (duration_days || ' days')::interval),
      admin_note = COALESCE(p_note, admin_note),
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = true WHERE id = v_camp.target_post_id;
    END IF;

    IF v_camp.delegated_agency_id IS NOT NULL AND v_camp.total_cost_coins > 0 AND NOT EXISTS (
      SELECT 1 FROM public.ad_agency_commissions WHERE campaign_id = v_camp.id
    ) THEN
      SELECT * INTO v_agency FROM public.agencies WHERE id = v_camp.delegated_agency_id;
      IF FOUND AND v_agency.is_active AND v_agency.banned_at IS NULL THEN
        SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
        v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);
        v_rate := GREATEST(0, LEAST(15, COALESCE(v_agency.custom_ad_commission_pct, (v_dt->>'ad_agency_commission_pct')::numeric, 8)));
        v_comm := floor(v_camp.total_cost_coins * v_rate / 100.0)::integer;

        IF v_comm > 0 THEN
          PERFORM public.ensure_wallet(v_agency.owner_user_id);
          UPDATE public.wallets SET coins = coins + v_comm, updated_at = now() WHERE user_id = v_agency.owner_user_id;

          INSERT INTO public.ad_agency_commissions (
            agency_id, agency_owner_user_id, delegation_id, promo_card_id,
            campaign_id, client_user_id, campaign_cost_coins, commission_rate_pct, commission_coins, funded_by, status
          )
          VALUES (
            v_agency.id, v_agency.owner_user_id, v_camp.delegation_id, v_camp.promo_card_id,
            v_camp.id, v_camp.advertiser_user_id, v_camp.total_cost_coins, v_rate, v_comm, 'famo_platform', 'paid'
          );

          UPDATE public.ad_campaigns
          SET agency_commission_coins = v_comm,
              agency_commission_paid_at = now()
          WHERE id = v_camp.id;

          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_agency.owner_user_id, 'ad_agency_commission', v_comm,
            'FAMO platform ad agency commission (' || v_rate || '%) for activated campaign #' || v_camp.id,
            jsonb_build_object('campaign_id', v_camp.id, 'agency_id', v_agency.id, 'campaign_cost_coins', v_camp.total_cost_coins, 'rate_pct', v_rate)
          );
        END IF;

        IF v_agency.division_id IS NOT NULL THEN
          PERFORM famo_private.credit_regional_division_commission(
            v_agency.division_id, 'family_ad_volume', 'ad_campaign:' || v_camp.id::text,
            v_camp.total_cost_coins::bigint, v_agency.id, NULL
          );
        END IF;
      END IF;
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor, v_camp.advertiser_user_id, 'ad_approved', 'ad_campaign', 'Ad Campaign Approved',
      'Your ad campaign "' || v_camp.title || '" has been approved and is now active.'
    );
  ELSIF v_dec = 'paused' THEN
    UPDATE public.ad_campaigns SET
      status = 'paused',
      admin_note = COALESCE(p_note, admin_note),
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = false WHERE id = v_camp.target_post_id;
    END IF;
  ELSE
    IF v_camp.escrow_status = 'held' AND v_camp.total_cost_coins > 0 THEN
      IF v_camp.promo_card_id IS NOT NULL THEN
        SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = v_camp.promo_card_id FOR UPDATE;
        SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = v_camp.delegation_id;
        IF FOUND AND v_card.status = 'active' AND v_del.status = 'active' THEN
          UPDATE public.delegated_promo_cards
          SET reserved_coins = GREATEST(0, reserved_coins - v_camp.total_cost_coins),
              updated_at = now()
          WHERE id = v_card.id;
        ELSE
          UPDATE public.delegated_promo_cards
          SET reserved_coins = GREATEST(0, reserved_coins - v_camp.total_cost_coins),
              refunded_coins = refunded_coins + LEAST(reserved_coins, v_camp.total_cost_coins),
              updated_at = now()
          WHERE id = v_card.id;
          PERFORM public.ensure_wallet(v_camp.advertiser_user_id);
          UPDATE public.wallets SET coins = coins + v_camp.total_cost_coins, updated_at = now() WHERE user_id = v_camp.advertiser_user_id;
          INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
          VALUES (
            v_camp.advertiser_user_id, 'ad_campaign_refund', v_camp.total_cost_coins,
            'Automatic 100% Coin refund for rejected delegated campaign #' || p_campaign_id,
            jsonb_build_object('campaign_id', p_campaign_id, 'admin_id', v_actor)
          );
        END IF;
      ELSE
        PERFORM public.ensure_wallet(v_camp.advertiser_user_id);
        UPDATE public.wallets SET coins = coins + v_camp.total_cost_coins, updated_at = now() WHERE user_id = v_camp.advertiser_user_id;
        INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
        VALUES (
          v_camp.advertiser_user_id, 'ad_campaign_refund', v_camp.total_cost_coins,
          'Automatic 100% Coin refund for rejected ad campaign #' || p_campaign_id,
          jsonb_build_object('campaign_id', p_campaign_id, 'admin_id', v_actor)
        );
      END IF;
    END IF;

    UPDATE public.ad_campaigns SET
      status = 'rejected',
      escrow_status = CASE WHEN v_camp.escrow_status = 'held' THEN 'refunded' ELSE v_camp.escrow_status END,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = false WHERE id = v_camp.target_post_id;
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor, v_camp.advertiser_user_id, 'ad_rejected', 'ad_campaign', 'Ad Campaign Update',
      COALESCE(
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed budget was returned. Reason: ' || NULLIF(btrim(p_note), ''),
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed budget was returned.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'status', v_dec, 'agency_commission_coins', v_comm);
END;
$function$;

-- Also hook referral recharges for divided Creator/Hybrid agencies
CREATE OR REPLACE FUNCTION public.process_referral_commission_on_recharge(
  p_user_id uuid,
  p_coins_purchased integer,
  p_source_kind text DEFAULT 'recharge'::text,
  p_source_ref_id text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_referral RECORD;
  v_agency public.agencies%rowtype;
  v_commission_coins integer;
  v_clean_kind text := COALESCE(NULLIF(btrim(p_source_kind), ''), 'recharge');
  v_clean_ref text := NULLIF(btrim(COALESCE(p_source_ref_id, '')), '');
  v_earn_id bigint;
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_coins_purchased, 0) <= 0 THEN RETURN; END IF;

  SELECT * INTO v_referral FROM public.agency_referrals
  WHERE referred_user_id = p_user_id AND is_active = true AND expires_at > now() LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT * INTO v_agency FROM public.agencies
  WHERE (v_referral.agency_id IS NOT NULL AND id = v_referral.agency_id)
     OR (v_referral.agency_id IS NULL AND owner_user_id = v_referral.agent_user_id)
  ORDER BY created_at DESC LIMIT 1;

  IF v_agency.id IS NOT NULL AND (NOT COALESCE(v_agency.is_active, false) OR v_agency.banned_at IS NOT NULL OR NOT COALESCE(v_agency.referral_enabled, true)) THEN
    RETURN;
  END IF;

  IF v_clean_ref IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.agency_referral_earnings WHERE source_kind = v_clean_kind AND source_ref_id = v_clean_ref
  ) THEN
    RETURN;
  END IF;

  v_commission_coins := floor(p_coins_purchased * COALESCE(v_referral.commission_rate, 0) / 100.0)::integer;
  IF v_commission_coins <= 0 THEN RETURN; END IF;

  PERFORM public.ensure_wallet(v_referral.agent_user_id);
  UPDATE public.wallets SET coins = coins + v_commission_coins, updated_at = now() WHERE user_id = v_referral.agent_user_id;

  INSERT INTO public.agency_referral_earnings (
    agent_user_id, referred_user_id, recharge_amount_coins, commission_coins, commission_rate,
    agency_id, source_kind, source_ref_id, status
  )
  VALUES (
    v_referral.agent_user_id, p_user_id, p_coins_purchased, v_commission_coins, v_referral.commission_rate,
    v_agency.id, v_clean_kind, v_clean_ref, 'paid'
  )
  RETURNING id INTO v_earn_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_referral.agent_user_id, 'referral_commission', v_commission_coins,
    'Referral commission (' || v_referral.commission_rate || '%) from invited user recharge',
    jsonb_build_object('referred_user_id', p_user_id, 'agency_id', v_agency.id, 'recharge_amount_coins', p_coins_purchased, 'commission_rate', v_referral.commission_rate, 'source_kind', v_clean_kind, 'source_ref_id', v_clean_ref)
  );

  IF v_agency.id IS NOT NULL AND v_agency.division_id IS NOT NULL THEN
    PERFORM famo_private.credit_regional_division_commission(
      v_agency.division_id, 'family_ad_volume', 'ref_earn:' || v_earn_id::text,
      p_coins_purchased::bigint, v_agency.id, NULL
    );
  END IF;
END;
$function$;

-- Influencer Sponsorships (Fixed 15% FAMO fee, variable negotiated price & agency split, explicit creator consent)
CREATE TABLE IF NOT EXISTS public.creator_sponsorship_briefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_code text UNIQUE NOT NULL,
  agency_id uuid NOT NULL REFERENCES public.agencies(id),
  advertiser_user_id uuid NOT NULL REFERENCES auth.users(id),
  creator_user_id uuid NOT NULL REFERENCES auth.users(id),
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  title text NOT NULL,
  deliverable_details text NOT NULL,
  deliverable_type text NOT NULL CHECK (deliverable_type IN ('post','video_moment','live_mention','voice_room_host','custom')),
  agreed_budget_coins integer NOT NULL CHECK (agreed_budget_coins >= 5000),
  platform_fee_pct numeric(5,2) NOT NULL DEFAULT 15.00,
  agency_split_pct numeric(5,2) NOT NULL CHECK (agency_split_pct >= 0 AND agency_split_pct <= 50),
  platform_fee_coins integer NOT NULL,
  agency_coins integer NOT NULL,
  creator_coins integer NOT NULL,
  creator_honor_rank text,
  status text NOT NULL DEFAULT 'pending_creator' CHECK (status IN ('pending_creator','active_escrow','deliverable_submitted','completed','declined','cancelled','disputed')),
  deliverable_url text,
  deliverable_note text,
  creator_note text,
  creator_accepted_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creator_sponsorship_briefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS creator_sponsorship_select ON public.creator_sponsorship_briefs;
CREATE POLICY creator_sponsorship_select ON public.creator_sponsorship_briefs
  FOR SELECT TO authenticated
  USING (
    advertiser_user_id = auth.uid()
    OR creator_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = creator_sponsorship_briefs.agency_id
        AND (
          a.owner_user_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = auth.uid() AND m.left_at IS NULL)
        )
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

DROP FUNCTION IF EXISTS public.create_creator_sponsorship_brief(uuid, bigint, text, text, text, integer, numeric, uuid);
CREATE OR REPLACE FUNCTION public.create_creator_sponsorship_brief(
  p_agency_id uuid,
  p_creator_profile_id bigint,
  p_title text,
  p_deliverable_details text,
  p_deliverable_type text,
  p_agreed_budget_coins integer,
  p_agency_split_pct numeric,
  p_business_page_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_creator_uid uuid;
  v_title text := btrim(COALESCE(p_title, ''));
  v_details text := btrim(COALESCE(p_deliverable_details, ''));
  v_type text := CASE WHEN lower(btrim(COALESCE(p_deliverable_type, ''))) IN ('post','video_moment','live_mention','voice_room_host','custom')
                      THEN lower(btrim(p_deliverable_type)) ELSE 'custom' END;
  v_cfg jsonb;
  v_sp jsonb;
  v_min_budget integer;
  v_max_split numeric(5,2);
  v_fee_pct numeric(5,2);
  v_split_pct numeric(5,2);
  v_fee_coins integer;
  v_net_pool integer;
  v_agency_coins integer;
  v_creator_coins integer;
  v_wallet public.wallets%rowtype;
  v_honor text;
  v_brief_id uuid;
  v_code text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_ad_capability_required');
  END IF;

  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.ad_agency_delegations d WHERE d.agency_id = v_agency.id AND d.client_user_id = v_uid AND d.status = 'active')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT id INTO v_creator_uid FROM public.profiles WHERE profile_id = p_creator_profile_id AND COALESCE(is_blocked, false) = false LIMIT 1;
  IF v_creator_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'creator_not_found'); END IF;
  IF v_creator_uid = v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'cannot_sponsor_self'); END IF;

  IF char_length(v_title) < 3 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_brief_title');
  END IF;
  IF char_length(v_details) < 10 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_deliverable_details');
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_sp := COALESCE(v_cfg->'influencer_sponsorships', '{}'::jsonb);
  v_min_budget := GREATEST(1000, COALESCE((v_sp->>'min_budget_coins')::integer, 5000));
  v_max_split := LEAST(50, GREATEST(0, COALESCE((v_sp->>'max_agency_split_pct')::numeric, 50)));
  v_fee_pct := GREATEST(0, LEAST(30, COALESCE((v_sp->>'platform_fee_pct')::numeric, 15.00)));

  IF COALESCE(p_agreed_budget_coins, 0) < v_min_budget THEN
    RETURN jsonb_build_object('success', false, 'error', 'below_min_sponsorship_budget', 'min_budget_coins', v_min_budget);
  END IF;

  v_split_pct := round(GREATEST(0, LEAST(v_max_split, COALESCE(p_agency_split_pct, 10))), 2);

  v_fee_coins := floor(p_agreed_budget_coins * v_fee_pct / 100.0)::integer;
  v_net_pool := GREATEST(0, p_agreed_budget_coins - v_fee_coins);
  v_agency_coins := floor(v_net_pool * v_split_pct / 100.0)::integer;
  v_creator_coins := GREATEST(0, v_net_pool - v_agency_coins);

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < p_agreed_budget_coins THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', p_agreed_budget_coins);
  END IF;

  UPDATE public.wallets SET coins = coins - p_agreed_budget_coins, updated_at = now() WHERE user_id = v_uid;

  SELECT CASE
    WHEN COALESCE(selected_title_tier, current_tier) IS NULL THEN 'standard'
    ELSE 'tier_' || COALESCE(selected_title_tier, current_tier)::text
  END || ' (' || COALESCE(honor_stars, 0)::text || ' stars)'
  INTO v_honor
  FROM public.championship_career_honors
  WHERE user_id = v_creator_uid
  ORDER BY COALESCE(honor_stars, 0) DESC
  LIMIT 1;

  v_code := 'SP-' || upper(substr(gen_random_uuid()::text, 1, 8));

  INSERT INTO public.creator_sponsorship_briefs (
    brief_code, agency_id, advertiser_user_id, creator_user_id, business_page_id,
    title, deliverable_details, deliverable_type,
    agreed_budget_coins, platform_fee_pct, agency_split_pct,
    platform_fee_coins, agency_coins, creator_coins, creator_honor_rank, status
  )
  VALUES (
    v_code, v_agency.id, v_uid, v_creator_uid, p_business_page_id,
    v_title, v_details, v_type,
    p_agreed_budget_coins, v_fee_pct, v_split_pct,
    v_fee_coins, v_agency_coins, v_creator_coins, v_honor, 'pending_creator'
  )
  RETURNING id INTO v_brief_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid, 'sponsorship_escrow_hold', -p_agreed_budget_coins,
    'Sponsorship Escrow #' || v_code || ' — ' || v_title,
    jsonb_build_object('brief_id', v_brief_id, 'agency_id', v_agency.id, 'creator_user_id', v_creator_uid)
  );

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_creator_uid, 'sponsorship_brief_offer', 'creator_sponsorship_brief',
    'New Sponsored Deal Offer #' || v_code,
    '"' || v_title || '" (' || p_agreed_budget_coins::text || ' Coins gross -> ' || v_creator_coins::text || ' Coins net to you, ' || v_split_pct::text || '% agency split, ' || v_fee_pct::text || '% platform fee). Open Ads Center / Family Hub to accept or decline.'
  );

  RETURN jsonb_build_object(
    'success', true,
    'brief_id', v_brief_id,
    'brief_code', v_code,
    'platform_fee_coins', v_fee_coins,
    'agency_coins', v_agency_coins,
    'creator_coins', v_creator_coins
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.creator_respond_sponsorship_brief(uuid, text, text);
CREATE OR REPLACE FUNCTION public.creator_respond_sponsorship_brief(p_brief_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_b public.creator_sponsorship_briefs%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF v_dec NOT IN ('accept', 'decline') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_decision'); END IF;

  SELECT * INTO v_b FROM public.creator_sponsorship_briefs WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND OR v_b.creator_user_id <> v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'brief_not_found'); END IF;
  IF v_b.status <> 'pending_creator' THEN RETURN jsonb_build_object('success', false, 'error', 'brief_not_pending'); END IF;

  IF v_dec = 'accept' THEN
    UPDATE public.creator_sponsorship_briefs
    SET status = 'active_escrow',
        creator_accepted_at = now(),
        creator_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
        updated_at = now()
    WHERE id = v_b.id;

    PERFORM famo_private.send_official_system_notification(
      v_uid, v_b.advertiser_user_id, 'sponsorship_brief_accepted', 'creator_sponsorship_brief',
      'Creator Accepted Sponsorship #' || v_b.brief_code,
      'Creator accepted "' || v_b.title || '". Escrow is active until deliverable confirmation.'
    );
    RETURN jsonb_build_object('success', true, 'status', 'active_escrow');
  ELSE
    PERFORM public.ensure_wallet(v_b.advertiser_user_id);
    UPDATE public.wallets SET coins = coins + v_b.agreed_budget_coins, updated_at = now() WHERE user_id = v_b.advertiser_user_id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_b.advertiser_user_id, 'sponsorship_escrow_refund', v_b.agreed_budget_coins,
      '100% Refund — Sponsorship #' || v_b.brief_code || ' declined by creator',
      jsonb_build_object('brief_id', v_b.id)
    );

    UPDATE public.creator_sponsorship_briefs
    SET status = 'declined',
        creator_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
        updated_at = now()
    WHERE id = v_b.id;

    RETURN jsonb_build_object('success', true, 'status', 'declined');
  END IF;
END;
$function$;

DROP FUNCTION IF EXISTS public.creator_submit_sponsorship_deliverable(uuid, text, text);
CREATE OR REPLACE FUNCTION public.creator_submit_sponsorship_deliverable(
  p_brief_id uuid,
  p_deliverable_url text,
  p_deliverable_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b public.creator_sponsorship_briefs%rowtype;
  v_url text := btrim(COALESCE(p_deliverable_url, ''));
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_b FROM public.creator_sponsorship_briefs WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND OR v_b.creator_user_id <> v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'brief_not_found'); END IF;
  IF v_b.status <> 'active_escrow' THEN RETURN jsonb_build_object('success', false, 'error', 'brief_not_active'); END IF;
  IF char_length(v_url) < 3 THEN RETURN jsonb_build_object('success', false, 'error', 'deliverable_proof_required'); END IF;

  UPDATE public.creator_sponsorship_briefs
  SET status = 'deliverable_submitted',
      deliverable_url = v_url,
      deliverable_note = NULLIF(btrim(COALESCE(p_deliverable_note, '')), ''),
      submitted_at = now(),
      updated_at = now()
  WHERE id = v_b.id;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_b.advertiser_user_id, 'sponsorship_deliverable_submitted', 'creator_sponsorship_brief',
    'Deliverable Submitted #' || v_b.brief_code,
    'Creator submitted proof for "' || v_b.title || '". Review and approve payout in Ads Center.'
  );

  RETURN jsonb_build_object('success', true, 'status', 'deliverable_submitted');
END;
$function$;

DROP FUNCTION IF EXISTS public.approve_sponsorship_brief(uuid);
CREATE OR REPLACE FUNCTION public.approve_sponsorship_brief(p_brief_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b public.creator_sponsorship_briefs%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_b FROM public.creator_sponsorship_briefs WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'brief_not_found'); END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_b.agency_id;
  IF v_b.advertiser_user_id <> v_uid AND v_agency.owner_user_id <> v_uid AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_b.status NOT IN ('active_escrow', 'deliverable_submitted') THEN
    RETURN jsonb_build_object('success', false, 'error', 'brief_cannot_be_completed');
  END IF;

  IF v_b.creator_coins > 0 THEN
    PERFORM public.ensure_wallet(v_b.creator_user_id);
    UPDATE public.wallets SET coins = coins + v_b.creator_coins, updated_at = now() WHERE user_id = v_b.creator_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_b.creator_user_id, 'sponsorship_creator_payout', v_b.creator_coins,
      'Sponsorship Payout #' || v_b.brief_code || ' — ' || v_b.title,
      jsonb_build_object('brief_id', v_b.id, 'agency_id', v_b.agency_id)
    );
  END IF;

  IF v_b.agency_coins > 0 THEN
    PERFORM public.ensure_wallet(v_agency.owner_user_id);
    UPDATE public.wallets SET coins = coins + v_b.agency_coins, updated_at = now() WHERE user_id = v_agency.owner_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_agency.owner_user_id, 'sponsorship_agency_payout', v_b.agency_coins,
      'Agency Management Share #' || v_b.brief_code,
      jsonb_build_object('brief_id', v_b.id, 'creator_user_id', v_b.creator_user_id, 'split_pct', v_b.agency_split_pct)
    );
  END IF;

  IF v_agency.division_id IS NOT NULL THEN
    PERFORM famo_private.credit_regional_division_commission(
      v_agency.division_id, 'influencer_sponsorship', 'sponsorship:' || v_b.id::text,
      v_b.agreed_budget_coins::bigint, v_agency.id, NULL
    );
  END IF;

  UPDATE public.creator_sponsorship_briefs
  SET status = 'completed', completed_at = now(), updated_at = now()
  WHERE id = v_b.id;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_b.creator_user_id, 'sponsorship_completed', 'creator_sponsorship_brief',
    'Sponsorship Paid #' || v_b.brief_code,
    v_b.creator_coins::text || ' Coins credited for "' || v_b.title || '".'
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', 'completed',
    'creator_coins', v_b.creator_coins,
    'agency_coins', v_b.agency_coins,
    'platform_fee_coins', v_b.platform_fee_coins
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.cancel_sponsorship_brief(uuid);
CREATE OR REPLACE FUNCTION public.cancel_sponsorship_brief(p_brief_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b public.creator_sponsorship_briefs%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_b FROM public.creator_sponsorship_briefs WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND OR (v_b.advertiser_user_id <> v_uid AND NOT COALESCE(public.is_admin(v_uid), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'brief_not_found');
  END IF;
  IF v_b.status <> 'pending_creator' THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_cancel_after_creator_accepted');
  END IF;

  PERFORM public.ensure_wallet(v_b.advertiser_user_id);
  UPDATE public.wallets SET coins = coins + v_b.agreed_budget_coins, updated_at = now() WHERE user_id = v_b.advertiser_user_id;
  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_b.advertiser_user_id, 'sponsorship_escrow_refund', v_b.agreed_budget_coins,
    'Cancelled Pending Sponsorship #' || v_b.brief_code,
    jsonb_build_object('brief_id', v_b.id)
  );

  UPDATE public.creator_sponsorship_briefs SET status = 'cancelled', updated_at = now() WHERE id = v_b.id;
  RETURN jsonb_build_object('success', true, 'status', 'cancelled');
END;
$function$;

DROP FUNCTION IF EXISTS public.get_my_sponsorship_briefs();
CREATE OR REPLACE FUNCTION public.get_my_sponsorship_briefs()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg jsonb;
  v_sp jsonb;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_sp := COALESCE(v_cfg->'influencer_sponsorships', '{}'::jsonb);

  SELECT a.* INTO v_agency
  FROM public.agencies a
  WHERE a.is_active = true AND a.banned_at IS NULL
    AND (a.owner_user_id = v_uid OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL))
  ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'policy', jsonb_build_object(
      'platform_fee_pct', COALESCE((v_sp->>'platform_fee_pct')::numeric, 15),
      'min_budget_coins', COALESCE((v_sp->>'min_budget_coins')::integer, 5000),
      'max_agency_split_pct', COALESCE((v_sp->>'max_agency_split_pct')::numeric, 50)
    ),
    'my_agency', CASE WHEN v_agency.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_agency.id, 'name', v_agency.name, 'agency_type', v_agency.agency_type,
      'supports_ad_agency', COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency','hybrid')),
      'supports_creator_management', COALESCE(v_agency.supports_creator_management, v_agency.agency_type IN ('creator_management','hybrid')),
      'roster', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'user_id', mp.id, 'profile_id', mp.profile_id, 'name', mp.name, 'avatar_url', mp.avatar_url,
            'verified', COALESCE(mp.verified, false),
            'honor_rank', COALESCE((
              SELECT COALESCE(ch.selected_title_tier::text, ch.current_tier::text, 'standard')
              FROM public.championship_career_honors ch
              WHERE ch.user_id = mp.id ORDER BY COALESCE(ch.honor_stars, 0) DESC LIMIT 1
            ), 'standard')
          )
        )
        FROM public.agency_memberships am
        JOIN public.profiles mp ON mp.id = am.user_id
        WHERE am.agency_id = v_agency.id AND am.left_at IS NULL
      ), '[]'::jsonb)
    ) END,
    'briefs', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(b) || jsonb_build_object(
          'is_creator', (b.creator_user_id = v_uid),
          'is_advertiser', (b.advertiser_user_id = v_uid),
          'agency_name', a.name,
          'creator', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name, 'avatar_url', cp.avatar_url, 'verified', COALESCE(cp.verified, false)),
          'advertiser', jsonb_build_object('id', ap.id, 'profile_id', ap.profile_id, 'name', ap.name, 'avatar_url', ap.avatar_url),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
        )
        ORDER BY b.created_at DESC
      )
      FROM public.creator_sponsorship_briefs b
      JOIN public.agencies a ON a.id = b.agency_id
      JOIN public.profiles cp ON cp.id = b.creator_user_id
      JOIN public.profiles ap ON ap.id = b.advertiser_user_id
      LEFT JOIN public.business_pages bp ON bp.id = b.business_page_id
      WHERE b.advertiser_user_id = v_uid
         OR b.creator_user_id = v_uid
         OR a.owner_user_id = v_uid
         OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL)
    ), '[]'::jsonb)
  );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.5 Advertiser-Funded Voice-Room Promotional Missions (Zero Inflation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voice_room_promo_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_code text UNIQUE NOT NULL,
  advertiser_user_id uuid NOT NULL REFERENCES auth.users(id),
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  target_room_id uuid REFERENCES public.live_rooms(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  mission_type text NOT NULL CHECK (mission_type IN ('room_watch_60s','business_visit','room_engagement')),
  target_url text,
  disclosure_label text NOT NULL DEFAULT 'Sponsored Room Mission',
  reward_per_user_coins integer NOT NULL CHECK (reward_per_user_coins BETWEEN 5 AND 500),
  host_bonus_coins integer NOT NULL DEFAULT 0 CHECK (host_bonus_coins >= 0 AND host_bonus_coins <= 200),
  max_claims integer NOT NULL CHECK (max_claims BETWEEN 10 AND 10000),
  claims_count integer NOT NULL DEFAULT 0,
  total_budget_coins integer NOT NULL,
  spent_coins integer NOT NULL DEFAULT 0,
  refunded_coins integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','exhausted','cancelled')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.voice_room_promo_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id uuid NOT NULL REFERENCES public.voice_room_promo_missions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  room_id uuid REFERENCES public.live_rooms(id) ON DELETE SET NULL,
  watch_seconds integer NOT NULL DEFAULT 0,
  reward_coins integer NOT NULL,
  host_bonus_paid integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(mission_id, user_id)
);

ALTER TABLE public.voice_room_promo_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_room_promo_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vr_missions_select ON public.voice_room_promo_missions;
CREATE POLICY vr_missions_select ON public.voice_room_promo_missions
  FOR SELECT TO authenticated
  USING (status = 'active' OR advertiser_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

DROP POLICY IF EXISTS vr_claims_select ON public.voice_room_promo_claims;
CREATE POLICY vr_claims_select ON public.voice_room_promo_claims
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

DROP FUNCTION IF EXISTS public.advertiser_create_voice_room_mission(text, text, text, integer, integer, uuid, uuid, text, integer, integer);
CREATE OR REPLACE FUNCTION public.advertiser_create_voice_room_mission(
  p_title text,
  p_description text,
  p_mission_type text,
  p_reward_per_user_coins integer,
  p_max_claims integer,
  p_business_page_id uuid DEFAULT NULL,
  p_room_id uuid DEFAULT NULL,
  p_target_url text DEFAULT NULL,
  p_host_bonus_coins integer DEFAULT 0,
  p_duration_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := btrim(COALESCE(p_title, ''));
  v_type text := CASE WHEN lower(btrim(COALESCE(p_mission_type, ''))) IN ('room_watch_60s','business_visit','room_engagement')
                      THEN lower(btrim(p_mission_type)) ELSE 'room_watch_60s' END;
  v_reward integer := COALESCE(p_reward_per_user_coins, 0);
  v_host integer := COALESCE(p_host_bonus_coins, 0);
  v_max integer := COALESCE(p_max_claims, 0);
  v_days integer := GREATEST(1, LEAST(30, COALESCE(p_duration_days, 7)));
  v_budget integer;
  v_wallet public.wallets%rowtype;
  v_id uuid;
  v_code text;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF char_length(v_title) < 3 OR char_length(v_title) > 100 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_mission_title'); END IF;
  IF v_reward < 5 OR v_reward > 500 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_reward_amount'); END IF;
  IF v_host < 0 OR v_host > 200 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_host_bonus'); END IF;
  IF v_max < 10 OR v_max > 10000 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_max_claims'); END IF;

  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = p_business_page_id AND owner_user_id = v_uid AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  v_budget := (v_reward + v_host) * v_max;
  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_budget THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_budget);
  END IF;

  UPDATE public.wallets SET coins = coins - v_budget, updated_at = now() WHERE user_id = v_uid;
  v_code := 'VRM-' || upper(substr(gen_random_uuid()::text, 1, 7));

  INSERT INTO public.voice_room_promo_missions (
    mission_code, advertiser_user_id, business_page_id, target_room_id,
    title, description, mission_type, target_url, reward_per_user_coins, host_bonus_coins,
    max_claims, total_budget_coins, status, starts_at, ends_at
  )
  VALUES (
    v_code, v_uid, p_business_page_id, p_room_id,
    v_title, NULLIF(btrim(COALESCE(p_description, '')), ''), v_type, NULLIF(btrim(COALESCE(p_target_url, '')), ''),
    v_reward, v_host, v_max, v_budget, 'active', now(), now() + make_interval(days => v_days)
  )
  RETURNING id INTO v_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid, 'voice_room_mission_budget', -v_budget,
    'Funded Voice-Room Promo Mission #' || v_code,
    jsonb_build_object('mission_id', v_id, 'max_claims', v_max, 'reward_per_user_coins', v_reward)
  );

  RETURN jsonb_build_object('success', true, 'mission_id', v_id, 'mission_code', v_code, 'total_budget_coins', v_budget);
END;
$function$;

DROP FUNCTION IF EXISTS public.list_active_voice_room_missions(uuid);
CREATE OR REPLACE FUNCTION public.list_active_voice_room_missions(p_room_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'mission_code', m.mission_code,
        'title', m.title,
        'description', m.description,
        'mission_type', m.mission_type,
        'target_url', m.target_url,
        'disclosure_label', m.disclosure_label,
        'reward_per_user_coins', m.reward_per_user_coins,
        'host_bonus_coins', m.host_bonus_coins,
        'remaining_claims', GREATEST(0, m.max_claims - m.claims_count),
        'ends_at', m.ends_at,
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'logo_url', bp.logo_url) END,
        'already_claimed', CASE WHEN v_uid IS NULL THEN false ELSE EXISTS (
          SELECT 1 FROM public.voice_room_promo_claims c WHERE c.mission_id = m.id AND c.user_id = v_uid
        ) END
      )
      ORDER BY m.reward_per_user_coins DESC, m.created_at DESC
    )
    FROM public.voice_room_promo_missions m
    LEFT JOIN public.business_pages bp ON bp.id = m.business_page_id
    WHERE m.status = 'active'
      AND m.ends_at > now()
      AND m.claims_count < m.max_claims
      AND (m.target_room_id IS NULL OR p_room_id IS NULL OR m.target_room_id = p_room_id)
  ), '[]'::jsonb);
END;
$function$;

DROP FUNCTION IF EXISTS public.claim_voice_room_promo_mission(uuid, uuid, integer);
CREATE OR REPLACE FUNCTION public.claim_voice_room_promo_mission(
  p_mission_id uuid,
  p_room_id uuid,
  p_watch_seconds integer DEFAULT 45
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_m public.voice_room_promo_missions%rowtype;
  v_room public.live_rooms%rowtype;
  v_host_bonus integer := 0;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_m FROM public.voice_room_promo_missions WHERE id = p_mission_id FOR UPDATE;
  IF NOT FOUND OR v_m.status <> 'active' OR v_m.ends_at <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'mission_unavailable');
  END IF;
  IF v_m.advertiser_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'advertiser_cannot_claim_own_mission');
  END IF;
  IF v_m.claims_count >= v_m.max_claims THEN
    RETURN jsonb_build_object('success', false, 'error', 'mission_quota_exhausted');
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'active_room_required');
  END IF;
  IF v_m.target_room_id IS NOT NULL AND v_m.target_room_id <> v_room.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_target_room');
  END IF;
  IF v_m.mission_type IN ('room_watch_60s', 'room_engagement') AND COALESCE(p_watch_seconds, 0) < 30 THEN
    RETURN jsonb_build_object('success', false, 'error', 'minimum_watch_time_30s');
  END IF;

  IF EXISTS (SELECT 1 FROM public.voice_room_promo_claims WHERE mission_id = v_m.id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_claimed');
  END IF;

  IF v_m.host_bonus_coins > 0 AND v_room.owner_user_id IS NOT NULL AND v_room.owner_user_id <> v_uid AND v_room.owner_user_id <> v_m.advertiser_user_id THEN
    v_host_bonus := v_m.host_bonus_coins;
  END IF;

  INSERT INTO public.voice_room_promo_claims (mission_id, user_id, room_id, watch_seconds, reward_coins, host_bonus_paid)
  VALUES (v_m.id, v_uid, v_room.id, GREATEST(0, COALESCE(p_watch_seconds, 45)), v_m.reward_per_user_coins, v_host_bonus);

  PERFORM public.ensure_wallet(v_uid);
  UPDATE public.wallets SET coins = coins + v_m.reward_per_user_coins, updated_at = now() WHERE user_id = v_uid;
  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid, 'voice_room_mission_reward', v_m.reward_per_user_coins,
    'Sponsored Room Mission #' || v_m.mission_code,
    jsonb_build_object('mission_id', v_m.id, 'room_id', v_room.id)
  );

  IF v_host_bonus > 0 THEN
    PERFORM public.ensure_wallet(v_room.owner_user_id);
    UPDATE public.wallets SET coins = coins + v_host_bonus, updated_at = now() WHERE user_id = v_room.owner_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_room.owner_user_id, 'voice_room_mission_host_bonus', v_host_bonus,
      'Room Host Promotional Mission Bonus #' || v_m.mission_code,
      jsonb_build_object('mission_id', v_m.id, 'room_id', v_room.id, 'claimant_id', v_uid)
    );
  END IF;

  UPDATE public.voice_room_promo_missions
  SET claims_count = claims_count + 1,
      spent_coins = spent_coins + v_m.reward_per_user_coins + v_host_bonus,
      status = CASE WHEN (claims_count + 1) >= max_claims THEN 'exhausted' ELSE status END,
      updated_at = now()
  WHERE id = v_m.id;

  RETURN jsonb_build_object('success', true, 'reward_coins', v_m.reward_per_user_coins, 'host_bonus_paid', v_host_bonus);
END;
$function$;

DROP FUNCTION IF EXISTS public.advertiser_cancel_voice_room_mission(uuid);
CREATE OR REPLACE FUNCTION public.advertiser_cancel_voice_room_mission(p_mission_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_m public.voice_room_promo_missions%rowtype;
  v_refund integer;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_m FROM public.voice_room_promo_missions WHERE id = p_mission_id FOR UPDATE;
  IF NOT FOUND OR (v_m.advertiser_user_id <> v_uid AND NOT COALESCE(public.is_admin(v_uid), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'mission_not_found');
  END IF;
  IF v_m.status IN ('cancelled', 'exhausted') THEN
    RETURN jsonb_build_object('success', false, 'error', 'mission_already_closed');
  END IF;

  v_refund := GREATEST(0, v_m.total_budget_coins - v_m.spent_coins - v_m.refunded_coins);
  IF v_refund > 0 THEN
    PERFORM public.ensure_wallet(v_m.advertiser_user_id);
    UPDATE public.wallets SET coins = coins + v_refund, updated_at = now() WHERE user_id = v_m.advertiser_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_m.advertiser_user_id, 'voice_room_mission_refund', v_refund,
      'Refunded unspent Voice-Room Mission #' || v_m.mission_code,
      jsonb_build_object('mission_id', v_m.id)
    );
  END IF;

  UPDATE public.voice_room_promo_missions
  SET status = 'cancelled', refunded_coins = refunded_coins + v_refund, updated_at = now()
  WHERE id = v_m.id;

  RETURN jsonb_build_object('success', true, 'refunded_coins', v_refund);
END;
$function$;

DROP FUNCTION IF EXISTS public.list_my_voice_room_missions();
CREATE OR REPLACE FUNCTION public.list_my_voice_room_missions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  RETURN jsonb_build_object(
    'success', true,
    'missions', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(m) || jsonb_build_object(
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name) END,
          'room_title', lr.title
        )
        ORDER BY m.created_at DESC
      )
      FROM public.voice_room_promo_missions m
      LEFT JOIN public.business_pages bp ON bp.id = m.business_page_id
      LEFT JOIN public.live_rooms lr ON lr.id = m.target_room_id
      WHERE m.advertiser_user_id = v_uid
    ), '[]'::jsonb)
  );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 1.6 FAMO-000008 Crush Discovery Stall Fix, Browse-All Search, Balanced Economy & Profile Share
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'famo_private.dating_messages'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%kind%'
  LOOP
    EXECUTE format('ALTER TABLE famo_private.dating_messages DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE famo_private.dating_messages
    ADD CONSTRAINT dating_messages_kind_check CHECK (kind IN ('text', 'icebreaker', 'profile_share'));
END $$;

CREATE OR REPLACE FUNCTION famo_private.dating_quotas_for_user(p_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_is_staff boolean := famo_private.is_ai_staff_unlimited(p_uid);
  v_vip_tier integer := famo_private.resolve_active_vip_tier(p_uid);
  v_is_unlimited boolean := (v_is_staff OR v_vip_tier >= 5);
  v_cfg jsonb;
  v_ce jsonb;
  v_base_likes integer;
  v_base_msgs integer;
  v_daily_likes_limit integer;
  v_daily_msg_limit integer;
  v_usage record;
  v_coins integer := 0;
  v_likes_rem integer;
  v_msgs_rem integer;
BEGIN
  IF p_uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_ce := COALESCE(v_cfg->'crush_economy', '{}'::jsonb);
  v_base_likes := GREATEST(10, COALESCE((v_ce->>'daily_free_likes')::integer, 25));
  v_base_msgs := GREATEST(3, COALESCE((v_ce->>'daily_free_messages')::integer, 5));

  v_daily_likes_limit := CASE
    WHEN v_is_unlimited THEN -1
    WHEN v_vip_tier = 4 THEN 500
    WHEN v_vip_tier = 3 THEN 250
    WHEN v_vip_tier = 2 THEN 120
    WHEN v_vip_tier = 1 THEN 60
    ELSE v_base_likes
  END;

  v_daily_msg_limit := CASE
    WHEN v_is_unlimited THEN -1
    WHEN v_vip_tier = 4 THEN 220
    WHEN v_vip_tier = 3 THEN 90
    WHEN v_vip_tier = 2 THEN 40
    WHEN v_vip_tier = 1 THEN 15
    ELSE v_base_msgs
  END;

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date)
  VALUES (p_uid, v_today)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT * INTO v_usage FROM famo_private.dating_daily_usage WHERE user_id = p_uid AND usage_date = v_today;
  SELECT coalesce(w.coins, 0)::integer INTO v_coins FROM public.wallets w WHERE w.user_id = p_uid;

  IF v_is_unlimited THEN
    v_likes_rem := NULL;
    v_msgs_rem := NULL;
  ELSE
    v_likes_rem := greatest(0, (v_daily_likes_limit + coalesce(v_usage.bonus_likes_bought, 0)) - coalesce(v_usage.likes_used, 0));
    v_msgs_rem := greatest(0, (v_daily_msg_limit + coalesce(v_usage.bonus_messages_bought, 0)) - coalesce(v_usage.free_messages_used, 0));
  END IF;

  RETURN jsonb_build_object(
    'is_staff', v_is_staff,
    'vip_tier', v_vip_tier,
    'is_unlimited', v_is_unlimited,
    'wallet_coins', coalesce(v_coins, 0),
    'daily_likes_limit', CASE WHEN v_is_unlimited THEN NULL ELSE v_daily_likes_limit END,
    'bonus_likes_bought', coalesce(v_usage.bonus_likes_bought, 0),
    'likes_used_today', coalesce(v_usage.likes_used, 0),
    'likes_remaining', v_likes_rem,
    'daily_messages_limit', CASE WHEN v_is_unlimited THEN NULL ELSE v_daily_msg_limit END,
    'bonus_messages_bought', coalesce(v_usage.bonus_messages_bought, 0),
    'messages_used_today', coalesce(v_usage.free_messages_used, 0),
    'messages_remaining', v_msgs_rem,
    'can_see_likes_clear', (v_is_unlimited OR v_vip_tier >= 1),
    'prices', jsonb_build_object(
      'daily_likes_pack_coins', COALESCE((v_ce->>'daily_likes_pack_coins')::integer, 35),
      'daily_likes_pack_amount', COALESCE((v_ce->>'daily_likes_pack_amount')::integer, 40),
      'thread_unlock_coins', COALESCE((v_ce->>'thread_unlock_coins')::integer, 50),
      'message_pack_coins', COALESCE((v_ce->>'message_pack_coins')::integer, 35),
      'message_pack_amount', COALESCE((v_ce->>'message_pack_amount')::integer, 30),
      'super_like_coins', COALESCE((v_ce->>'super_like_coins')::integer, 20),
      'boost_coins', COALESCE((v_ce->>'boost_coins')::integer, 60),
      'rewind_coins', COALESCE((v_ce->>'rewind_coins')::integer, 10)
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_unlock_feature(p_feature text, p_match_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_is_staff boolean := famo_private.is_ai_staff_unlimited(v_uid);
  v_vip_tier integer := famo_private.resolve_active_vip_tier(v_uid);
  v_is_unlimited boolean := (v_is_staff OR v_vip_tier >= 5);
  v_quotas jsonb;
  v_prices jsonb;
  v_cost integer := 0;
  v_likes_amt integer := 40;
  v_msgs_amt integer := 30;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('dating_unlock:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_prices := COALESCE(v_quotas->'prices', '{}'::jsonb);
  v_likes_amt := COALESCE((v_prices->>'daily_likes_pack_amount')::integer, 40);
  v_msgs_amt := COALESCE((v_prices->>'message_pack_amount')::integer, 30);

  v_cost := CASE p_feature
    WHEN 'daily_likes' THEN COALESCE((v_prices->>'daily_likes_pack_coins')::integer, 35)
    WHEN 'thread_chat' THEN COALESCE((v_prices->>'thread_unlock_coins')::integer, 50)
    WHEN 'message_pack' THEN COALESCE((v_prices->>'message_pack_coins')::integer, 35)
    WHEN 'boost' THEN COALESCE((v_prices->>'boost_coins')::integer, 60)
    ELSE -1
  END;

  IF v_cost < 0 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_feature'); END IF;

  IF p_feature = 'thread_chat' AND (
    p_match_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM famo_private.dating_matches m
      WHERE m.id = p_match_id AND m.status = 'active'
        AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF p_feature = 'thread_chat' AND EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu WHERE tu.user_id = v_uid AND tu.match_id = p_match_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_unlocked', true, 'entitlements', v_quotas);
  END IF;

  IF v_is_unlimited THEN
    v_cost := 0;
  ELSE
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost, 'wallet_coins', coalesce(v_wallet.coins, 0));
    END IF;
    UPDATE public.wallets SET coins = coins - v_cost, xp = coalesce(xp, 0) + v_cost, updated_at = now() WHERE user_id = v_uid;
  END IF;

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date) VALUES (v_uid, v_today) ON CONFLICT (user_id, usage_date) DO NOTHING;

  IF p_feature = 'daily_likes' THEN
    UPDATE famo_private.dating_daily_usage SET bonus_likes_bought = bonus_likes_bought + v_likes_amt WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'message_pack' THEN
    UPDATE famo_private.dating_daily_usage SET bonus_messages_bought = bonus_messages_bought + v_msgs_amt WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'thread_chat' THEN
    INSERT INTO famo_private.dating_thread_unlocks (user_id, match_id, coins_paid) VALUES (v_uid, p_match_id, v_cost) ON CONFLICT (user_id, match_id) DO NOTHING;
  ELSIF p_feature = 'boost' THEN
    UPDATE famo_private.dating_profiles SET boosted_until = greatest(coalesce(boosted_until, now()), now()) + interval '24 hours' WHERE id = v_me.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'feature', p_feature, 'coins_charged', v_cost, 'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_rewind_last_pass()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_last famo_private.dating_swipes;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_vip_tier integer := 0;
  v_cost integer := 10;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  SELECT * INTO v_last FROM famo_private.dating_swipes
  WHERE actor_player_id = v_me.id AND direction = 'pass' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'nothing_to_rewind'); END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_cost := COALESCE((v_quotas->'prices'->>'rewind_coins')::integer, 10);

  IF NOT v_is_unlimited AND v_vip_tier < 2 THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost);
    END IF;
    UPDATE public.wallets SET coins = coins - v_cost, updated_at = now() WHERE user_id = v_uid;
  END IF;

  DELETE FROM famo_private.dating_swipes WHERE actor_player_id = v_me.id AND target_player_id = v_last.target_player_id;
  RETURN jsonb_build_object('success', true, 'rewound_player_id', v_last.target_player_id, 'entitlements', famo_private.dating_quotas_for_user(v_uid));
END;
$function$;

CREATE OR REPLACE FUNCTION public.dating_swipe_card(p_target_player_id uuid, p_direction text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_vip_tier integer := 0;
  v_likes_rem integer := 0;
  v_super_cost integer := 20;
  v_wallet record;
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
  v_matched boolean := false;
  v_needs_welcome_ai boolean := false;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF p_direction NOT IN ('like', 'pass', 'super_like') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_direction'); END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_swipe:' || v_uid::text));
  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned OR v_target.gender = v_me.gender THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;
  IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_likes_rem := coalesce((v_quotas->>'likes_remaining')::integer, 0);
  v_super_cost := COALESCE((v_quotas->'prices'->>'super_like_coins')::integer, 20);

  IF p_direction IN ('like', 'super_like') THEN
    IF NOT v_is_unlimited AND v_likes_rem <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'daily_likes_limit_reached', 'entitlements', v_quotas);
    END IF;

    IF p_direction = 'super_like' AND NOT v_is_unlimited AND v_vip_tier < 3 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF coalesce(v_wallet.coins, 0) < v_super_cost THEN
        RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_super_cost, 'entitlements', v_quotas);
      END IF;
      UPDATE public.wallets SET coins = coins - v_super_cost, xp = coalesce(xp, 0) + v_super_cost, updated_at = now() WHERE user_id = v_uid;
    END IF;

    IF NOT v_is_unlimited THEN
      UPDATE famo_private.dating_daily_usage SET likes_used = likes_used + 1 WHERE user_id = v_uid AND usage_date = v_today;
    END IF;
  END IF;

  INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
  VALUES (v_me.id, v_target.id, p_direction)
  ON CONFLICT (actor_player_id, target_player_id) DO UPDATE SET direction = EXCLUDED.direction, created_at = now();

  IF p_direction IN ('like', 'super_like') THEN
    IF v_target.is_demo THEN
      INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
      VALUES (v_target.id, v_me.id, 'like') ON CONFLICT (actor_player_id, target_player_id) DO NOTHING;
      v_matched := true;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes rev
        WHERE rev.actor_player_id = v_target.id AND rev.target_player_id = v_me.id AND rev.direction IN ('like', 'super_like')
      ) INTO v_matched;
    END IF;

    IF v_matched THEN
      v_low := least(v_me.id, v_target.id);
      v_high := greatest(v_me.id, v_target.id);
      INSERT INTO famo_private.dating_matches (player_low, player_high, status, created_at, last_message_at)
      VALUES (v_low, v_high, 'active', now(), now())
      ON CONFLICT (player_low, player_high) DO UPDATE SET status = 'active', last_message_at = now()
      RETURNING id INTO v_match_id;

      IF v_target.ai_reply_enabled AND NOT v_target.is_paused AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_match_id
      ) THEN
        v_needs_welcome_ai := true;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'matched', v_matched,
    'match_id', v_match_id,
    'needs_welcome_ai', v_needs_welcome_ai,
    'peer', CASE WHEN v_matched THEN jsonb_build_object(
      'player_id', v_target.id, 'display_name', v_target.display_name, 'age', v_target.age,
      'country_code', v_target.country_code, 'city', v_target.city,
      'photos', famo_private.dating_visible_photos_json(v_target.id, v_me.id)->'photos'
    ) ELSE NULL END,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

-- Zero-Stall dating_discover_cards (supports exclude_ids + smart recycle fallback of passed cards)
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
  v_total_matching integer := 0;
  v_custom_active boolean := (
    v_min_age IS NOT NULL OR v_max_age IS NOT NULL OR v_cc IS NOT NULL
    OR v_city IS NOT NULL OR v_marital IS NOT NULL OR v_goal IS NOT NULL OR v_interest IS NOT NULL
  );
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  IF jsonb_typeof(p_filters->'exclude_ids') = 'array' THEN
    SELECT COALESCE(array_agg(val::uuid), ARRAY[]::uuid[])
    INTO v_exclude_ids
    FROM jsonb_array_elements_text(p_filters->'exclude_ids') val
    WHERE btrim(val) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  END IF;

  v_target_gender := CASE WHEN v_me.gender = 'male' THEN 'female' ELSE 'male' END;

  SELECT count(*)::integer INTO v_total_matching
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

  -- Pass 2 (Zero-Stall Automatic Fallback): recycle passed cards (never likes/matches/blocks)
  IF jsonb_array_length(v_cards) = 0 AND v_total_matching > 0 THEN
    v_recycled := true;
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
        abs(c.age - v_me.age) AS age_diff,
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
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'smart_mode', NOT v_custom_active,
    'recycled_passed', v_recycled,
    'total_matching_count', v_total_matching,
    'cards', v_cards,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;

-- Dedicated Browse-All Search Results RPC for Famo Crush
DROP FUNCTION IF EXISTS public.dating_search_cards(jsonb, integer, integer);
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
    AND (v_interest IS NULL OR EXISTS (SELECT 1 FROM unnest(c.interests) i WHERE lower(i) LIKE '%' || lower(v_interest) || '%'));

  WITH matched AS (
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
      famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle,
      (SELECT sw.direction FROM famo_private.dating_swipes sw WHERE sw.actor_player_id = v_me.id AND sw.target_player_id = c.id) AS my_swipe_direction,
      EXISTS (
        SELECT 1 FROM famo_private.dating_matches dm
        WHERE dm.status = 'active'
          AND ((dm.player_low = v_me.id AND dm.player_high = c.id) OR (dm.player_low = c.id AND dm.player_high = v_me.id))
      ) AS is_matched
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
    ORDER BY (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC, geo_tier ASC, age_diff ASC, c.last_active_at DESC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'player_id', e.id, 'display_name', e.display_name, 'gender', e.gender, 'age', e.age,
    'country_code', e.country_code, 'city', e.city, 'bio', e.bio,
    'marital_status', e.marital_status, 'looking_for', e.looking_for,
    'interests', to_jsonb(e.interests), 'icebreaker_question', e.icebreaker_question, 'icebreaker_answer', e.icebreaker_answer,
    'is_demo', e.is_demo, 'is_boosted', e.is_boosted, 'last_active_at', e.last_active_at, 'geo_tier', e.geo_tier,
    'my_swipe_direction', e.my_swipe_direction, 'is_matched', e.is_matched,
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

-- Two-Step Confirmed Main FAMO Profile Share inside Crush Match Chat
DROP FUNCTION IF EXISTS public.dating_share_main_profile(uuid, boolean);
CREATE OR REPLACE FUNCTION public.dating_share_main_profile(
  p_match_id uuid,
  p_confirm boolean DEFAULT false
)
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
  v_prof public.profiles;
  v_payload text;
  v_msg_id bigint;
  v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF COALESCE(p_confirm, false) = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'explicit_confirmation_required');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_enrolled'); END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id AND status = 'active' AND (player_low = v_me.id OR player_high = v_me.id);
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'match_not_found'); END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;
  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_prof.profile_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  v_payload := jsonb_build_object(
    'profile_id', v_prof.profile_id,
    'name', COALESCE(NULLIF(btrim(v_prof.name), ''), v_me.display_name),
    'avatar_url', v_prof.avatar_url,
    'verified', COALESCE(v_prof.verified, false)
  )::text;

  INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
  VALUES (v_match.id, v_me.id, left(v_payload, 1000), 'profile_share', 0)
  RETURNING id INTO v_msg_id;

  UPDATE famo_private.dating_matches SET last_message_at = now() WHERE id = v_match.id;

  v_res := public.dating_get_messages(v_match.id);
  RETURN v_res || jsonb_build_object('shared_message_id', v_msg_id, 'shared_profile_id', v_prof.profile_id);
END;
$function$;

COMMIT;

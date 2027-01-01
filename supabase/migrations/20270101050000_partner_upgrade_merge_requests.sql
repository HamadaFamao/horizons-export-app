-- =============================================================================
-- Migration: 20270101050000_partner_upgrade_merge_requests.sql
-- Purpose:
--   Partner Upgrade & Merge Request flow (`offer_mode = 'upgrade'`):
--   1. Add `offer_mode` ('new' | 'upgrade') and `existing_partner_snapshot` jsonb
--      to `public.partner_onboarding_offers`.
--   2. Add helper `famo_private.get_partner_existing_entities(p_user_id uuid)` to
--      inspect a partner's active agency and/or recharge agent and compute valid
--      add/merge capabilities (`available_upgrade_types`).
--   3. Add `public.lookup_partner_upgrade_profile(p_profile_id bigint)` for HQ Admin
--      and authorized Regional Division directors/staff.
--   4. Update `regional_division_create_partner_offer`, `admin_create_partner_offer`,
--      `get_partner_offer_by_token`, `submit_partner_offer_application`, and
--      `admin_review_partner_offer` to support upgrade/merge invitations WITHOUT
--      requiring KYC ID/selfie re-upload, collecting entity-specific operational
--      fields, and activating in-place (Family <-> Full-Service, or adding
--      Recharge Agent / Agency on the same partner & division).
-- Language rule: Canonical English only in SQL (zero hardcoded Arabic).
-- Notification rule: Always use `type = 'system_notice'`.
-- =============================================================================

BEGIN;

-- 1. Schema extensions
ALTER TABLE public.partner_onboarding_offers
  ADD COLUMN IF NOT EXISTS offer_mode text NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS existing_partner_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.partner_onboarding_offers
  DROP CONSTRAINT IF EXISTS partner_onboarding_offers_offer_mode_check;
ALTER TABLE public.partner_onboarding_offers
  ADD CONSTRAINT partner_onboarding_offers_offer_mode_check
  CHECK (offer_mode IN ('new', 'upgrade'));

-- 2. Helper: get existing active partner entities and eligible upgrade/merge types
CREATE OR REPLACE FUNCTION famo_private.get_partner_existing_entities(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_agency jsonb := NULL;
  v_agency_type text := NULL;
  v_agency_div_id uuid := NULL;
  v_agent jsonb := NULL;
  v_agent_div_id uuid := NULL;
  v_has_agency boolean := false;
  v_has_agent boolean := false;
  v_available text[] := ARRAY[]::text[];
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'has_any_partner', false,
      'agency', NULL,
      'recharge_agent', NULL,
      'available_upgrade_types', '[]'::jsonb
    );
  END IF;

  SELECT
    jsonb_build_object(
      'id', a.id,
      'name', a.name,
      'agency_code', a.agency_code,
      'agency_type', a.agency_type,
      'supports_creator_management', COALESCE(a.supports_creator_management, a.agency_type IN ('creator_management', 'hybrid')),
      'supports_ad_agency', COALESCE(a.supports_ad_agency, a.agency_type IN ('ad_agency', 'hybrid')),
      'specialty_tag', COALESCE(a.specialty_tag, 'general'),
      'country_code', a.country_code,
      'division_id', a.division_id,
      'division_name', d.name
    ),
    a.agency_type,
    a.division_id
  INTO v_agency, v_agency_type, v_agency_div_id
  FROM public.agencies a
  LEFT JOIN public.regional_divisions d ON d.id = a.division_id
  WHERE a.owner_user_id = p_user_id
    AND a.is_active = true
  ORDER BY a.created_at ASC
  LIMIT 1;

  v_has_agency := v_agency IS NOT NULL;

  SELECT
    jsonb_build_object(
      'id', ra.id,
      'name', ra.name,
      'profile_id', ra.profile_id,
      'country_code', ra.country_code,
      'contact_info', ra.contact_info,
      'division_id', ra.division_id,
      'division_name', d.name
    ),
    ra.division_id
  INTO v_agent, v_agent_div_id
  FROM public.recharge_agents ra
  LEFT JOIN public.regional_divisions d ON d.id = ra.division_id
  WHERE ra.user_id = p_user_id
    AND ra.is_active = true
  ORDER BY ra.id ASC
  LIMIT 1;

  v_has_agent := v_agent IS NOT NULL;

  IF NOT v_has_agency AND v_has_agent THEN
    v_available := array_cat(v_available, ARRAY['creator_management', 'ad_agency', 'hybrid']);
  ELSIF v_has_agency THEN
    IF v_agency_type = 'creator_management' THEN
      v_available := array_append(v_available, 'ad_agency');
    ELSIF v_agency_type = 'ad_agency' THEN
      v_available := array_append(v_available, 'creator_management');
    END IF;
  END IF;

  IF (v_has_agency OR v_has_agent) AND NOT v_has_agent THEN
    v_available := array_append(v_available, 'recharge_agent');
  END IF;

  RETURN jsonb_build_object(
    'has_any_partner', (v_has_agency OR v_has_agent),
    'agency', v_agency,
    'recharge_agent', v_agent,
    'available_upgrade_types', COALESCE(to_jsonb(v_available), '[]'::jsonb),
    'existing_division_id', COALESCE(v_agency_div_id, v_agent_div_id)
  );
END;
$function$;

-- 3. Public lookup RPC for upgrade/merge modal (HQ Admin or Regional Division recruiter)
CREATE OR REPLACE FUNCTION public.lookup_partner_upgrade_profile(p_profile_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_is_hq boolean := false;
  v_is_div_recruiter boolean := false;
  v_profile record;
  v_entities jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_is_hq := COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies');

  IF NOT v_is_hq THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.regional_divisions d
      LEFT JOIN public.regional_division_staff s
        ON s.division_id = d.id AND s.user_id = v_actor AND s.is_active = true
      WHERE d.is_active = true
        AND (
          d.director_user_id = v_actor
          OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_recruit_partners')::boolean, false) = true)
        )
    ) INTO v_is_div_recruiter;
  END IF;

  IF NOT v_is_hq AND NOT v_is_div_recruiter THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_profile_id IS NULL OR p_profile_id <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_profile_id');
  END IF;

  SELECT id, profile_id, name, avatar_url, verified
  INTO v_profile
  FROM public.v_user_profile_public
  WHERE profile_id = p_profile_id
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  v_entities := famo_private.get_partner_existing_entities(v_profile.id);

  RETURN jsonb_build_object(
    'success', true,
    'user', jsonb_build_object(
      'id', v_profile.id,
      'profile_id', v_profile.profile_id,
      'name', v_profile.name,
      'avatar_url', v_profile.avatar_url,
      'verified', COALESCE(v_profile.verified, false)
    ),
    'existing_entities', v_entities
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.lookup_partner_upgrade_profile(bigint) TO authenticated;

-- 4. regional_division_create_partner_offer: supports offer_mode = 'new' | 'upgrade'
CREATE OR REPLACE FUNCTION public.regional_division_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
  v_offer_mode text := CASE WHEN lower(btrim(COALESCE(p_payload->>'offer_mode', 'new'))) = 'upgrade' THEN 'upgrade' ELSE 'new' END;
  v_raw_profile_id text := regexp_replace(COALESCE(p_payload->>'recipient_profile_id', ''), '[^0-9]', '', 'g');
  v_raw_user_id text := NULLIF(btrim(COALESCE(p_payload->>'recipient_user_id', '')), '');
  v_recipient_profile_id bigint := NULL;
  v_recipient_user_id uuid := NULL;
  v_recipient_name text := NULL;
  v_offer_title text := NULLIF(left(btrim(COALESCE(p_payload->>'offer_title', '')), 180), '');
  v_offer_lang text := lower(btrim(COALESCE(p_payload->>'offer_language', 'en')));
  v_expires_days int := LEAST(GREATEST(COALESCE((p_payload->>'expires_days')::int, 30), 1), 90);
  v_send_dm boolean := COALESCE((p_payload->>'send_dm')::boolean, true);
  v_note text := NULLIF(left(btrim(COALESCE(p_payload->>'note', '')), 400), '');
  v_live_config jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_existing_entities jsonb := '{}'::jsonb;
  v_existing_div_id uuid := NULL;
  v_available_types text[] := ARRAY[]::text[];
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_token text;
  v_invite_url text;
  v_final_msg text;
  v_sys_msg_id uuid := NULL;
  v_thread_id uuid := NULL;
  v_dm_msg_id bigint := NULL;
  v_dm_sent boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.* INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_actor AND s.is_active = true
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_actor
      OR (s.user_id IS NOT NULL AND COALESCE((s.permissions->>'can_recruit_partners')::boolean, false) = true)
    )
  ORDER BY (d.director_user_id = v_actor) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_partner_type NOT IN ('creator_management', 'ad_agency', 'hybrid', 'recharge_agent') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_partner_type');
  END IF;

  IF v_offer_lang NOT IN ('en', 'ar', 'both') THEN
    v_offer_lang := 'en';
  END IF;

  -- Direct user targeting is mandatory (open links are disabled)
  IF v_raw_user_id IS NOT NULL THEN
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE id = v_raw_user_id::uuid
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSIF v_raw_profile_id <> '' THEN
    v_recipient_profile_id := v_raw_profile_id::bigint;
    IF v_recipient_profile_id <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_profile_id_required');
    END IF;
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE profile_id = v_recipient_profile_id
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'recipient_profile_id_required');
  END IF;

  -- Upgrade / Merge validations
  IF v_offer_mode = 'upgrade' THEN
    v_existing_entities := famo_private.get_partner_existing_entities(v_recipient_user_id);
    IF NOT COALESCE((v_existing_entities->>'has_any_partner')::boolean, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_existing_partner');
    END IF;

    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_existing_entities->'available_upgrade_types', '[]'::jsonb)))
    INTO v_available_types;

    IF NOT (v_partner_type = ANY(COALESCE(v_available_types, ARRAY[]::text[]))) THEN
      RETURN jsonb_build_object('success', false, 'error', 'partner_already_has_capability');
    END IF;

    v_existing_div_id := NULLIF(v_existing_entities->>'existing_division_id', '')::uuid;
    IF v_existing_div_id IS NOT NULL AND v_existing_div_id <> v_div.id THEN
      RETURN jsonb_build_object('success', false, 'error', 'partner_belongs_to_another_division');
    END IF;
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_live_config FROM public.phase6_platform_config LIMIT 1;
  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.min_gems ASC), '[]'::jsonb) INTO v_tiers
  FROM public.agency_payout_tiers t WHERE t.is_active = true;

  v_token := encode(extensions.gen_random_bytes(18), 'hex');
  v_invite_url := 'https://getfamo.com/partner-offer/' || v_token;

  IF v_offer_title IS NULL THEN
    IF v_offer_mode = 'upgrade' THEN
      v_offer_title := CASE v_partner_type
        WHEN 'creator_management' THEN 'Upgrade / Merge Offer - Add Creator Family (' || v_div.name || ')'
        WHEN 'ad_agency' THEN 'Upgrade / Merge Offer - Add Advertising Agency (' || v_div.name || ')'
        WHEN 'hybrid' THEN 'Upgrade / Merge Offer - Full-Service Agency (' || v_div.name || ')'
        WHEN 'recharge_agent' THEN 'Upgrade / Merge Offer - Add Official Recharge Agent (' || v_div.name || ')'
      END;
    ELSE
      v_offer_title := CASE v_partner_type
        WHEN 'creator_management' THEN 'Partner Offer - Creator Family Agency (' || v_div.name || ')'
        WHEN 'ad_agency' THEN 'Partner Offer - Certified Advertising Agency (' || v_div.name || ')'
        WHEN 'hybrid' THEN 'Partner Offer - Full-Service Agency (' || v_div.name || ')'
        WHEN 'recharge_agent' THEN 'Partner Offer - Certified Recharge Agent (' || v_div.name || ')'
      END;
    END IF;
  END IF;

  INSERT INTO public.partner_onboarding_offers (
    token, partner_type, offer_mode, existing_partner_snapshot,
    recipient_user_id, recipient_profile_id, recipient_name,
    sent_by, source_division_id, status, offer_title, offer_language,
    custom_terms, policy_snapshot, expires_at
  )
  VALUES (
    v_token, v_partner_type, v_offer_mode, COALESCE(v_existing_entities, '{}'::jsonb),
    v_recipient_user_id, v_recipient_profile_id, v_recipient_name,
    v_actor, v_div.id, 'sent', v_offer_title, v_offer_lang,
    jsonb_build_object(
      'recruited_by_division_id', v_div.id,
      'recruited_by_division_name', v_div.name,
      'recruited_by_region_code', v_div.region_code,
      'offer_mode', v_offer_mode,
      'note', v_note
    ),
    jsonb_build_object('live_config', v_live_config, 'payout_tiers', v_tiers, 'captured_at', now()),
    now() + make_interval(days => v_expires_days)
  )
  RETURNING * INTO v_offer;

  IF v_send_dm THEN
    IF v_offer_mode = 'upgrade' THEN
      v_final_msg := format(
        E'Hello %s,\n\nRegional Division "%s" (%s) has sent you a Partner Upgrade / Merge invitation (%s).\nNo ID or selfie re-upload is required — your identity is already verified. Open your private link to provide the operational details for the added capability and submit for HQ approval:\n\n%s\n\nValid for %s days.',
        COALESCE(v_recipient_name, 'Partner'),
        v_div.name,
        v_div.region_code,
        v_partner_type,
        v_invite_url,
        v_expires_days
      );
    ELSE
      v_final_msg := format(
        E'Hello %s,\n\nRegional Division "%s" (%s) has invited you to apply as a FAMO partner (%s).\nReview the full policies and commission terms, upload your verification documents, and capture your live selfie holding your ID via the FAMO camera:\n\n%s\n\nValid for %s days.',
        COALESCE(v_recipient_name, 'Partner'),
        v_div.name,
        v_div.region_code,
        v_partner_type,
        v_invite_url,
        v_expires_days
      );
    END IF;

    v_sys_msg_id := public._deliver_partner_offer_system_notice(v_actor, v_recipient_user_id, v_offer_title, v_final_msg);

    IF v_actor IS DISTINCT FROM v_recipient_user_id THEN
      BEGIN
        SELECT id INTO v_thread_id FROM public.threads
        WHERE user_a = LEAST(v_actor, v_recipient_user_id) AND user_b = GREATEST(v_actor, v_recipient_user_id)
        LIMIT 1;
        IF v_thread_id IS NULL THEN
          INSERT INTO public.threads (user_a, user_b, request_status)
          VALUES (LEAST(v_actor, v_recipient_user_id), GREATEST(v_actor, v_recipient_user_id), 'accepted')
          RETURNING id INTO v_thread_id;
        END IF;
        INSERT INTO public.messages (thread_id, sender_id, body)
        VALUES (v_thread_id, v_actor, v_final_msg)
        RETURNING id INTO v_dm_msg_id;
        v_dm_sent := true;
      EXCEPTION WHEN OTHERS THEN
        v_dm_sent := false;
      END;
    END IF;

    UPDATE public.partner_onboarding_offers
    SET dm_thread_id = v_thread_id,
        dm_message_id = v_dm_msg_id,
        system_message_id = v_sys_msg_id,
        updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'invite_url', v_invite_url,
    'dm_sent', v_dm_sent
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_create_partner_offer(jsonb) TO authenticated;

-- 5. admin_create_partner_offer: supports offer_mode = 'new' | 'upgrade'
CREATE OR REPLACE FUNCTION public.admin_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
  v_offer_mode text := CASE WHEN lower(btrim(COALESCE(p_payload->>'offer_mode', 'new'))) = 'upgrade' THEN 'upgrade' ELSE 'new' END;
  v_raw_user_id text := NULLIF(btrim(COALESCE(p_payload->>'recipient_user_id', '')), '');
  v_raw_profile_id text := regexp_replace(COALESCE(p_payload->>'recipient_profile_id', ''), '[^0-9]', '', 'g');
  v_recipient_user_id uuid := NULL;
  v_recipient_profile_id bigint := NULL;
  v_recipient_name text := NULL;
  v_offer_title text := NULLIF(btrim(COALESCE(p_payload->>'offer_title', '')), '');
  v_offer_lang text := lower(btrim(COALESCE(p_payload->>'offer_language', 'en')));
  v_custom_terms jsonb := COALESCE(p_payload->'custom_terms', '{}'::jsonb);
  v_policy_snapshot jsonb := COALESCE(p_payload->'policy_snapshot', '{}'::jsonb);
  v_expires_days int := LEAST(GREATEST(COALESCE((p_payload->>'expires_days')::int, 30), 1), 180);
  v_send_dm boolean := COALESCE((p_payload->>'send_dm')::boolean, true);
  v_dm_body text := NULLIF(btrim(COALESCE(p_payload->>'dm_body', '')), '');
  v_live_config jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_existing_entities jsonb := '{}'::jsonb;
  v_available_types text[] := ARRAY[]::text[];
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_invite_url text;
  v_final_msg text;
  v_thread_id uuid := NULL;
  v_dm_msg_id bigint := NULL;
  v_sys_msg_id uuid := NULL;
  v_dm_sent boolean := false;
  v_sys_sent boolean := false;
  v_user_a uuid;
  v_user_b uuid;
  v_token text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_partner_type NOT IN ('creator_management', 'ad_agency', 'hybrid', 'recharge_agent', 'regional_division') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_partner_type');
  END IF;

  IF v_offer_lang NOT IN ('ar', 'en', 'both') THEN
    v_offer_lang := 'en';
  END IF;

  -- Direct user targeting is mandatory (open links are disabled)
  IF v_raw_user_id IS NOT NULL THEN
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE id = v_raw_user_id::uuid
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSIF v_raw_profile_id <> '' THEN
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE profile_id = v_raw_profile_id::bigint
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'recipient_required');
  END IF;

  -- Upgrade / Merge validation
  IF v_offer_mode = 'upgrade' THEN
    v_existing_entities := famo_private.get_partner_existing_entities(v_recipient_user_id);
    IF NOT COALESCE((v_existing_entities->>'has_any_partner')::boolean, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_existing_partner');
    END IF;
    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(v_existing_entities->'available_upgrade_types', '[]'::jsonb)))
    INTO v_available_types;
    IF NOT (v_partner_type = ANY(COALESCE(v_available_types, ARRAY[]::text[]))) THEN
      RETURN jsonb_build_object('success', false, 'error', 'partner_already_has_capability');
    END IF;
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_live_config
  FROM public.phase6_platform_config
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.min_gems ASC), '[]'::jsonb) INTO v_tiers
  FROM public.agency_payout_tiers t
  WHERE t.is_active = true;

  v_policy_snapshot := jsonb_build_object(
    'live_config', COALESCE(v_live_config, '{}'::jsonb),
    'payout_tiers', COALESCE(v_tiers, '[]'::jsonb),
    'captured_at', now()
  ) || v_policy_snapshot;

  v_token := encode(extensions.gen_random_bytes(18), 'hex');
  v_invite_url := 'https://getfamo.com/partner-offer/' || v_token;

  IF v_offer_title IS NULL THEN
    IF v_offer_mode = 'upgrade' THEN
      v_offer_title := CASE v_partner_type
        WHEN 'creator_management' THEN 'Partner Upgrade / Merge Offer - Add Creator Family'
        WHEN 'ad_agency' THEN 'Partner Upgrade / Merge Offer - Add Advertising Agency'
        WHEN 'hybrid' THEN 'Partner Upgrade / Merge Offer - Full-Service Agency'
        WHEN 'recharge_agent' THEN 'Partner Upgrade / Merge Offer - Add Official Recharge Agency'
        WHEN 'regional_division' THEN 'Partner Upgrade Offer - Regional Sub-Administration'
      END;
    ELSE
      v_offer_title := CASE v_partner_type
        WHEN 'creator_management' THEN 'Official Partner Offer - Creator Management & Family Agency'
        WHEN 'ad_agency' THEN 'Official Partner Offer - Certified Advertising Agency'
        WHEN 'hybrid' THEN 'Official Partner Offer - Full-Service Agency'
        WHEN 'recharge_agent' THEN 'Official Partner Offer - Official Recharge Agency'
        WHEN 'regional_division' THEN 'Official Partner Offer - Regional Sub-Administration'
      END;
    END IF;
  END IF;

  INSERT INTO public.partner_onboarding_offers (
    token, partner_type, offer_mode, existing_partner_snapshot,
    recipient_user_id, recipient_profile_id, recipient_name,
    sent_by, status, offer_title, offer_language, custom_terms, policy_snapshot,
    expires_at
  )
  VALUES (
    v_token, v_partner_type, v_offer_mode, COALESCE(v_existing_entities, '{}'::jsonb),
    v_recipient_user_id, v_recipient_profile_id, v_recipient_name,
    v_actor, 'sent', v_offer_title, v_offer_lang, v_custom_terms, v_policy_snapshot,
    now() + make_interval(days => v_expires_days)
  )
  RETURNING * INTO v_offer;

  IF v_dm_body IS NOT NULL THEN
    IF position(v_invite_url IN v_dm_body) = 0 THEN
      v_final_msg := v_dm_body || E'\n\n' || v_invite_url;
    ELSE
      v_final_msg := v_dm_body;
    END IF;
  ELSIF v_offer_mode = 'upgrade' THEN
    v_final_msg := format(
      E'Hello %s,\n\nFAMO Administration has sent you a Partner Upgrade / Merge Offer (%s).\nYour identity is already verified — no ID or selfie re-upload is required. Please open your private link to provide the operational details for the added capability and submit for approval:\n\n%s\n\nValid for %s days.',
      COALESCE(v_recipient_name, 'Partner'),
      v_offer_title,
      v_invite_url,
      v_expires_days
    );
  ELSE
    v_final_msg := format(
      E'Hello %s,\n\nFAMO Administration is pleased to send you an %s.\nPlease review the full policies, terms, and commission structure, then complete the onboarding form with your verification documents and live FAMO camera selfie via your private link:\n\n%s\n\nValid for %s days.',
      COALESCE(v_recipient_name, 'Partner'),
      v_offer_title,
      v_invite_url,
      v_expires_days
    );
  END IF;

  IF v_send_dm THEN
    v_sys_msg_id := public._deliver_partner_offer_system_notice(
      v_actor, v_recipient_user_id, v_offer_title, v_final_msg
    );
    v_sys_sent := v_sys_msg_id IS NOT NULL;

    IF v_actor IS DISTINCT FROM v_recipient_user_id THEN
      BEGIN
        v_user_a := LEAST(v_actor, v_recipient_user_id);
        v_user_b := GREATEST(v_actor, v_recipient_user_id);

        SELECT id INTO v_thread_id
        FROM public.threads
        WHERE user_a = v_user_a AND user_b = v_user_b
        LIMIT 1;

        IF v_thread_id IS NULL THEN
          INSERT INTO public.threads (user_a, user_b, request_status)
          VALUES (v_user_a, v_user_b, 'accepted')
          RETURNING id INTO v_thread_id;
        END IF;

        INSERT INTO public.messages (thread_id, sender_id, body)
        VALUES (v_thread_id, v_actor, v_final_msg)
        RETURNING id INTO v_dm_msg_id;

        v_dm_sent := true;
      EXCEPTION WHEN OTHERS THEN
        v_dm_sent := false;
        v_thread_id := NULL;
        v_dm_msg_id := NULL;
      END;
    END IF;

    UPDATE public.partner_onboarding_offers
    SET dm_thread_id = v_thread_id,
        dm_message_id = v_dm_msg_id,
        system_message_id = v_sys_msg_id,
        updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'invite_url', v_invite_url,
    'dm_sent', v_dm_sent,
    'system_message_sent', v_sys_sent
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_create_partner_offer(jsonb) TO authenticated;

-- 6. get_partner_offer_by_token: also return refreshed existing_entities
CREATE OR REPLACE FUNCTION public.get_partner_offer_by_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_is_admin boolean := false;
  v_is_recruiter boolean := false;
  v_is_recruiter_preview boolean := false;
  v_live_config jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_recipient_profile jsonb := NULL;
  v_source_division jsonb := NULL;
  v_existing_entities jsonb := '{}'::jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  SELECT * INTO v_offer
  FROM public.partner_onboarding_offers
  WHERE token = btrim(COALESCE(p_token, ''))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies');

  v_is_recruiter := (v_offer.sent_by = v_actor)
    OR (
      v_offer.source_division_id IS NOT NULL
      AND famo_private.has_division_permission(v_actor, v_offer.source_division_id, 'can_recruit_partners')
    );

  v_is_recruiter_preview := (
    v_is_recruiter
    AND NOT v_is_admin
    AND v_offer.recipient_user_id IS DISTINCT FROM v_actor
  );

  IF NOT v_is_admin
     AND NOT v_is_recruiter
     AND v_offer.recipient_user_id IS NOT NULL
     AND v_offer.recipient_user_id <> v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers
    SET status = 'expired', updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  IF v_offer.status = 'sent' AND (
    (NOT v_is_admin AND NOT v_is_recruiter)
    OR v_offer.recipient_user_id = v_actor
  ) THEN
    UPDATE public.partner_onboarding_offers
    SET status = 'viewed', viewed_at = COALESCE(viewed_at, now()), updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_live_config
  FROM public.phase6_platform_config
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.min_gems ASC), '[]'::jsonb) INTO v_tiers
  FROM public.agency_payout_tiers t
  WHERE t.is_active = true;

  IF v_offer.recipient_user_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'profile_id', p.profile_id,
      'avatar_url', p.avatar_url,
      'verified', COALESCE(p.verified, false)
    ) INTO v_recipient_profile
    FROM public.v_user_profile_public p
    WHERE p.id = v_offer.recipient_user_id
    LIMIT 1;

    v_existing_entities := famo_private.get_partner_existing_entities(v_offer.recipient_user_id);
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', d.id,
      'name', d.name,
      'region_code', d.region_code
    ) INTO v_source_division
    FROM public.regional_divisions d
    WHERE d.id = v_offer.source_division_id
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'is_admin_preview', v_is_admin,
    'is_recruiter_preview', v_is_recruiter_preview,
    'source_division', v_source_division,
    'existing_entities', v_existing_entities,
    'live_config', COALESCE(v_offer.policy_snapshot->'live_config', v_live_config, '{}'::jsonb),
    'payout_tiers', COALESCE(v_offer.policy_snapshot->'payout_tiers', v_tiers, '[]'::jsonb),
    'recipient_profile', v_recipient_profile
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_partner_offer_by_token(text) TO authenticated;

-- 7. submit_partner_offer_application: branch on offer_mode ('upgrade' skips KYC re-upload)
CREATE OR REPLACE FUNCTION public.submit_partner_offer_application(
  p_token text,
  p_applicant_data jsonb,
  p_document_paths jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_profile record;
  v_is_upgrade boolean := false;
  v_full_name text;
  v_entity_name text;
  v_phone text;
  v_terms boolean;
  v_expected_members text;
  v_ad_pay_methods text;
  v_rech_pay_methods text;
  v_has_front boolean := false;
  v_has_selfie boolean := false;
  v_has_live_selfie boolean := false;
  v_existing_entities jsonb := '{}'::jsonb;
  v_div_name text;
  v_div_dir uuid;
  v_admin_uid uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  SELECT * INTO v_offer
  FROM public.partner_onboarding_offers
  WHERE token = btrim(COALESCE(p_token, ''))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;

  IF v_offer.recipient_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'open_links_disabled');
  END IF;

  IF v_offer.recipient_user_id <> v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  IF v_offer.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_cancelled');
  END IF;
  IF v_offer.status = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_already_approved');
  END IF;

  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers SET status = 'expired', updated_at = now() WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'error', 'offer_expired');
  END IF;
  IF v_offer.status = 'expired' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_expired');
  END IF;
  IF v_offer.status NOT IN ('sent', 'viewed', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_already_submitted');
  END IF;

  v_is_upgrade := COALESCE(v_offer.offer_mode, 'new') = 'upgrade';
  v_terms := COALESCE((p_applicant_data->>'terms_accepted')::boolean, false);
  IF NOT v_terms THEN
    RETURN jsonb_build_object('success', false, 'error', 'terms_acceptance_required');
  END IF;

  SELECT id, profile_id, name INTO v_profile FROM public.profiles WHERE id = v_actor LIMIT 1;

  IF v_is_upgrade THEN
    v_existing_entities := famo_private.get_partner_existing_entities(v_actor);
    v_entity_name := COALESCE(
      NULLIF(btrim(COALESCE(p_applicant_data->>'entity_name', '')), ''),
      NULLIF(btrim(COALESCE(v_existing_entities->'agency'->>'name', '')), ''),
      NULLIF(btrim(COALESCE(v_existing_entities->'recharge_agent'->>'name', '')), ''),
      COALESCE(v_profile.name, 'FAMO Partner')
    );
    v_full_name := COALESCE(NULLIF(btrim(COALESCE(p_applicant_data->>'full_name', '')), ''), v_profile.name, 'Partner');
    v_phone := btrim(COALESCE(p_applicant_data->>'phone', ''));
    v_expected_members := btrim(COALESCE(p_applicant_data->>'expected_first_month_members', ''));
    v_ad_pay_methods := btrim(COALESCE(NULLIF(p_applicant_data->>'ad_payment_methods', ''), p_applicant_data->>'payment_methods_supported', ''));
    v_rech_pay_methods := btrim(COALESCE(p_applicant_data->>'payment_methods_supported', ''));

    IF v_offer.partner_type IN ('creator_management', 'hybrid') THEN
      IF v_expected_members = '' OR regexp_replace(v_expected_members, '[^0-9]', '', 'g') = '' THEN
        RETURN jsonb_build_object('success', false, 'error', 'expected_members_required');
      END IF;
    END IF;

    IF v_offer.partner_type IN ('ad_agency', 'hybrid') THEN
      IF char_length(v_ad_pay_methods) < 3 THEN
        RETURN jsonb_build_object('success', false, 'error', 'payment_methods_required');
      END IF;
    END IF;

    IF v_offer.partner_type = 'recharge_agent' THEN
      IF char_length(v_rech_pay_methods) < 3 THEN
        RETURN jsonb_build_object('success', false, 'error', 'payment_methods_required');
      END IF;
      IF char_length(v_phone) < 5 THEN
        RETURN jsonb_build_object('success', false, 'error', 'phone_required');
      END IF;
    END IF;
  ELSE
    -- Strict KYC path for brand-new partner onboarding
    v_full_name := btrim(COALESCE(p_applicant_data->>'full_name', ''));
    v_entity_name := btrim(COALESCE(p_applicant_data->>'entity_name', ''));
    v_phone := btrim(COALESCE(p_applicant_data->>'phone', ''));

    IF char_length(v_full_name) < 2 THEN
      RETURN jsonb_build_object('success', false, 'error', 'full_name_required');
    END IF;
    IF char_length(v_entity_name) < 2 THEN
      RETURN jsonb_build_object('success', false, 'error', 'entity_name_required');
    END IF;
    IF char_length(v_phone) < 5 THEN
      RETURN jsonb_build_object('success', false, 'error', 'phone_required');
    END IF;
    IF jsonb_typeof(COALESCE(p_document_paths, '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(COALESCE(p_document_paths, '[]'::jsonb)) < 2 THEN
      RETURN jsonb_build_object('success', false, 'error', 'id_front_and_selfie_required');
    END IF;

    SELECT
      EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_document_paths) d
        WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_front'
      ),
      EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_document_paths) d
        WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_selfie'
      ),
      EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_document_paths) d
        WHERE lower(COALESCE(d->>'doc_type', '')) = 'id_selfie'
          AND lower(COALESCE(d->>'captured_via', '')) = 'famo_live_camera'
      )
    INTO v_has_front, v_has_selfie, v_has_live_selfie;

    IF NOT v_has_front OR NOT v_has_selfie THEN
      RETURN jsonb_build_object('success', false, 'error', 'id_front_and_selfie_required');
    END IF;
    IF NOT v_has_live_selfie THEN
      RETURN jsonb_build_object('success', false, 'error', 'live_camera_selfie_required');
    END IF;
  END IF;

  UPDATE public.partner_onboarding_offers
  SET recipient_user_id = COALESCE(recipient_user_id, v_actor),
      recipient_profile_id = COALESCE(recipient_profile_id, v_profile.profile_id),
      recipient_name = COALESCE(recipient_name, v_profile.name),
      applicant_data = COALESCE(p_applicant_data, '{}'::jsonb) || jsonb_build_object(
        'entity_name', v_entity_name,
        'full_name', v_full_name,
        'offer_mode', COALESCE(v_offer.offer_mode, 'new'),
        'terms_accepted_at', now(),
        'applicant_profile_id', v_profile.profile_id
      ),
      document_paths = CASE
        WHEN jsonb_typeof(COALESCE(p_document_paths, '[]'::jsonb)) = 'array' THEN COALESCE(p_document_paths, '[]'::jsonb)
        ELSE '[]'::jsonb
      END,
      existing_partner_snapshot = CASE
        WHEN v_is_upgrade THEN v_existing_entities
        ELSE existing_partner_snapshot
      END,
      status = 'submitted',
      submitted_at = now(),
      admin_note = NULL,
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_offer.sent_by IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_offer.sent_by,
      v_actor,
      'system_notice',
      'partner_offer_submitted',
      CASE WHEN v_is_upgrade THEN
        format('Partner upgrade/merge application submitted: %s (+%s) - %s', v_entity_name, v_offer.partner_type, v_full_name)
      ELSE
        format('New partner application submitted: %s (%s) - %s', v_entity_name, v_offer.partner_type, v_full_name)
      END,
      false
    );
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT name, director_user_id INTO v_div_name, v_div_dir
    FROM public.regional_divisions
    WHERE id = v_offer.source_division_id;

    IF v_div_dir IS NOT NULL AND v_div_dir IS DISTINCT FROM v_offer.sent_by THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_div_dir,
        v_actor,
        'system_notice',
        'partner_offer_submitted',
        format(
          'A partner submitted an %s via your division: %s (%s). Forwarded to HQ Admin for approval.',
          CASE WHEN v_is_upgrade THEN 'upgrade/merge request' ELSE 'application' END,
          v_entity_name,
          v_offer.partner_type
        ),
        false
      );
    END IF;
  END IF;

  -- Notify HQ Admins on ALL submitted applications & upgrade requests
  FOR v_admin_uid IN
    SELECT DISTINCT p.id FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager')
       OR public.has_staff_permission(p.id, 'can_manage_agencies')
  LOOP
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_admin_uid,
      v_actor,
      'system_notice',
      'partner_offer_submitted',
      CASE WHEN v_is_upgrade THEN
        format(
          'Partner upgrade/merge request submitted: %s (+%s)%s. Review in Admin -> Agencies -> Establishment Requests.',
          v_entity_name,
          v_offer.partner_type,
          CASE WHEN v_div_name IS NOT NULL THEN ' via ' || v_div_name ELSE '' END
        )
      ELSE
        format(
          'New partner application submitted: %s (%s)%s. Review in Admin -> Agencies -> Establishment Requests.',
          v_entity_name,
          v_offer.partner_type,
          CASE WHEN v_div_name IS NOT NULL THEN ' via ' || v_div_name ELSE '' END
        )
      END,
      false
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_partner_offer_application(text, jsonb, jsonb) TO authenticated;

-- 8. admin_review_partner_offer: in-place upgrade/merge keeping existing agency & linking same division
CREATE OR REPLACE FUNCTION public.admin_review_partner_offer(
  p_offer_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL::text,
  p_auto_provision boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(btrim(COALESCE(p_admin_note, '')), '');
  v_is_upgrade boolean := false;
  v_entity_name text;
  v_country_code text;
  v_phone text;
  v_provisioned_type text := NULL;
  v_provisioned_id text := NULL;
  v_existing_agency public.agencies%ROWTYPE;
  v_existing_agent_div_id uuid := NULL;
  v_existing_agency_div_id uuid := NULL;
  v_create_res jsonb;
  v_custom_ref numeric;
  v_custom_ad numeric;
  v_specialty text;
  v_target_track text;
  v_agent_id bigint;
  v_div_id uuid;
  v_slug text;
  v_region_code text;
  v_countries text[];
  v_fam_ad_rate numeric;
  v_rech_rate numeric;
  v_profile_id bigint;
  v_notice_title text;
  v_notice_body text;
  v_src_div_dir uuid;
  v_src_div_name text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;
  IF v_decision = 'rejected' AND v_note IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'rejection_reason_required');
  END IF;

  SELECT * INTO v_offer FROM public.partner_onboarding_offers WHERE id = p_offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;
  IF v_offer.status = 'approved' AND v_decision = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_approved');
  END IF;

  v_is_upgrade := COALESCE(v_offer.offer_mode, 'new') = 'upgrade';
  v_entity_name := COALESCE(
    NULLIF(btrim(COALESCE(v_offer.applicant_data->>'entity_name', '')), ''),
    NULLIF(btrim(COALESCE(v_offer.recipient_name, '')), ''),
    'FAMO Partner'
  );
  v_country_code := NULLIF(upper(btrim(COALESCE(v_offer.applicant_data->>'country_code', ''))), '');
  v_phone := NULLIF(btrim(COALESCE(v_offer.applicant_data->>'phone', '')), '');

  IF v_decision = 'approved' AND COALESCE(p_auto_provision, true) AND v_offer.recipient_user_id IS NOT NULL THEN
    SELECT division_id INTO v_existing_agent_div_id
    FROM public.recharge_agents
    WHERE user_id = v_offer.recipient_user_id AND is_active = true
    ORDER BY id ASC LIMIT 1;

    SELECT division_id INTO v_existing_agency_div_id
    FROM public.agencies
    WHERE owner_user_id = v_offer.recipient_user_id AND is_active = true
    ORDER BY created_at ASC LIMIT 1;

    IF v_offer.partner_type IN ('creator_management', 'ad_agency', 'hybrid') THEN
      v_custom_ref := CASE
        WHEN NULLIF(btrim(COALESCE(v_offer.custom_terms->>'custom_referral_rate_pct', '')), '') IS NOT NULL
          THEN LEAST(GREATEST((v_offer.custom_terms->>'custom_referral_rate_pct')::numeric, 0), 15)
        ELSE NULL
      END;
      v_custom_ad := CASE
        WHEN NULLIF(btrim(COALESCE(v_offer.custom_terms->>'custom_ad_commission_pct', '')), '') IS NOT NULL
          THEN LEAST(GREATEST((v_offer.custom_terms->>'custom_ad_commission_pct')::numeric, 0), 15)
        ELSE NULL
      END;
      v_specialty := CASE
        WHEN COALESCE(v_offer.applicant_data->>'specialty_tag', v_offer.custom_terms->>'specialty_tag', '') IN ('general', 'live_broadcast', 'voice_rooms', 'creators_ads')
          THEN COALESCE(v_offer.applicant_data->>'specialty_tag', v_offer.custom_terms->>'specialty_tag')
        WHEN v_offer.partner_type IN ('ad_agency', 'hybrid') THEN 'creators_ads'
        ELSE 'general'
      END;

      SELECT * INTO v_existing_agency
      FROM public.agencies
      WHERE owner_user_id = v_offer.recipient_user_id
        AND is_active = true
      LIMIT 1;

      IF FOUND THEN
        -- Upgrade / merge IN-PLACE keeping same id, name, and agency_code
        v_target_track := CASE
          WHEN v_existing_agency.agency_type <> v_offer.partner_type THEN 'hybrid'
          ELSE v_offer.partner_type
        END;
        UPDATE public.agencies
        SET agency_type = v_target_track,
            supports_creator_management = (v_target_track IN ('creator_management', 'hybrid')),
            supports_ad_agency = (v_target_track IN ('ad_agency', 'hybrid')),
            custom_referral_rate_pct = COALESCE(v_custom_ref, custom_referral_rate_pct),
            custom_ad_commission_pct = COALESCE(v_custom_ad, custom_ad_commission_pct),
            specialty_tag = COALESCE(v_specialty, specialty_tag),
            country_code = COALESCE(v_country_code, country_code),
            division_id = COALESCE(v_offer.source_division_id, division_id, v_existing_agent_div_id),
            updated_at = now()
        WHERE id = v_existing_agency.id;
        v_provisioned_type := 'agency';
        v_provisioned_id := v_existing_agency.id::text;
      ELSE
        v_create_res := public.admin_create_agency(v_entity_name, v_offer.recipient_user_id, v_offer.partner_type);
        IF COALESCE((v_create_res->>'success')::boolean, false) THEN
          v_provisioned_type := 'agency';
          v_provisioned_id := v_create_res->>'agency_id';
          UPDATE public.agencies
          SET custom_referral_rate_pct = COALESCE(v_custom_ref, custom_referral_rate_pct),
              custom_ad_commission_pct = COALESCE(v_custom_ad, custom_ad_commission_pct),
              specialty_tag = v_specialty,
              country_code = COALESCE(v_country_code, country_code),
              division_id = COALESCE(v_offer.source_division_id, division_id, v_existing_agent_div_id),
              updated_at = now()
          WHERE id = v_provisioned_id::uuid;
        ELSE
          RETURN jsonb_build_object(
            'success', false,
            'error', COALESCE(v_create_res->>'error', 'agency_auto_provision_failed')
          );
        END IF;
      END IF;

    ELSIF v_offer.partner_type = 'recharge_agent' THEN
      SELECT profile_id INTO v_profile_id FROM public.profiles WHERE id = v_offer.recipient_user_id LIMIT 1;
      IF EXISTS (SELECT 1 FROM public.recharge_agents WHERE user_id = v_offer.recipient_user_id) THEN
        UPDATE public.recharge_agents
        SET name = v_entity_name,
            profile_id = COALESCE(v_profile_id, profile_id),
            country_code = COALESCE(v_country_code, country_code),
            contact_info = COALESCE(v_phone, contact_info),
            division_id = COALESCE(v_offer.source_division_id, division_id, v_existing_agency_div_id),
            is_active = true,
            updated_at = now()
        WHERE user_id = v_offer.recipient_user_id
        RETURNING id INTO v_agent_id;
      ELSE
        INSERT INTO public.recharge_agents (name, user_id, profile_id, country_code, contact_info, division_id, is_active)
        VALUES (
          v_entity_name,
          v_offer.recipient_user_id,
          v_profile_id,
          v_country_code,
          v_phone,
          COALESCE(v_offer.source_division_id, v_existing_agency_div_id),
          true
        )
        RETURNING id INTO v_agent_id;
      END IF;
      v_provisioned_type := 'recharge_agent';
      v_provisioned_id := v_agent_id::text;

    ELSIF v_offer.partner_type = 'regional_division' THEN
      v_slug := regexp_replace(lower(v_entity_name), '[^a-z0-9]+', '-', 'g');
      v_slug := trim(both '-' FROM v_slug);
      IF v_slug = '' THEN v_slug := 'division'; END IF;
      v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

      v_region_code := COALESCE(
        NULLIF(upper(btrim(COALESCE(v_offer.custom_terms->>'region_code', v_offer.applicant_data->>'region_code', v_country_code, 'GLOBAL'))), ''),
        'GLOBAL'
      );
      IF v_offer.custom_terms ? 'country_codes' AND jsonb_typeof(v_offer.custom_terms->'country_codes') = 'array' THEN
        SELECT ARRAY(SELECT upper(btrim(x)) FROM jsonb_array_elements_text(v_offer.custom_terms->'country_codes') x WHERE btrim(x) <> '')
        INTO v_countries;
      ELSIF v_country_code IS NOT NULL THEN
        v_countries := ARRAY[v_country_code];
      ELSE
        v_countries := ARRAY[]::text[];
      END IF;

      v_fam_ad_rate := LEAST(GREATEST(COALESCE(
        NULLIF(v_offer.custom_terms->>'family_ad_rate_pct', '')::numeric,
        NULLIF(v_offer.policy_snapshot->'live_config'->'regional_divisions'->>'default_family_ad_rate_pct', '')::numeric,
        3
      ), 0), 15);
      v_rech_rate := LEAST(GREATEST(COALESCE(
        NULLIF(v_offer.custom_terms->>'recharge_volume_rate_pct', '')::numeric,
        NULLIF(v_offer.policy_snapshot->'live_config'->'regional_divisions'->>'default_recharge_volume_rate_pct', '')::numeric,
        1.5
      ), 0), 10);

      INSERT INTO public.regional_divisions (
        name, slug, region_code, country_codes, director_user_id,
        family_ad_rate_pct, recharge_volume_rate_pct, is_active, notes
      )
      VALUES (
        v_entity_name, v_slug, v_region_code, v_countries, v_offer.recipient_user_id,
        v_fam_ad_rate, v_rech_rate, true, v_note
      )
      RETURNING id INTO v_div_id;
      v_provisioned_type := 'regional_division';
      v_provisioned_id := v_div_id::text;
    END IF;
  END IF;

  UPDATE public.partner_onboarding_offers
  SET status = v_decision,
      reviewed_by = v_actor,
      reviewed_at = now(),
      admin_note = v_note,
      provisioned_entity_type = COALESCE(v_provisioned_type, provisioned_entity_type),
      provisioned_entity_id = COALESCE(v_provisioned_id, provisioned_entity_id),
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_offer.recipient_user_id IS NOT NULL THEN
    IF v_decision = 'approved' THEN
      IF v_is_upgrade THEN
        v_notice_title := 'Your Partner Upgrade / Merge Is Approved!';
        v_notice_body := format(
          E'Congratulations! Your upgrade/merge request for %s (+%s) has been approved and activated on your existing account.%s',
          v_entity_name,
          v_offer.partner_type,
          CASE WHEN v_note IS NOT NULL THEN E'\nAdmin note: ' || v_note ELSE '' END
        );
      ELSE
        v_notice_title := 'Your FAMO Partner Application Is Approved!';
        v_notice_body := format(
          E'Congratulations! Your partner application for %s (%s) has been approved.%s',
          v_entity_name,
          v_offer.partner_type,
          CASE WHEN v_note IS NOT NULL THEN E'\nAdmin note: ' || v_note ELSE '' END
        );
      END IF;
      PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
    ELSIF v_decision = 'rejected' THEN
      v_notice_title := CASE WHEN v_is_upgrade THEN 'Updates Needed on Your Upgrade Request' ELSE 'Updates Needed on Your Partner Application' END;
      v_notice_body := format(
        E'Your %s for "%s" needs updates before approval. Reason: %s\nYou can update and resubmit via:\nhttps://getfamo.com/partner-offer/%s',
        CASE WHEN v_is_upgrade THEN 'upgrade/merge request' ELSE 'application' END,
        v_entity_name, v_note, v_offer.token
      );
      PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
    END IF;
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT director_user_id, name INTO v_src_div_dir, v_src_div_name
    FROM public.regional_divisions WHERE id = v_offer.source_division_id;
    IF v_src_div_dir IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_src_div_dir,
        v_actor,
        'system_notice',
        'partner_offer_reviewed',
        CASE v_decision
          WHEN 'approved' THEN format(
            'Partner "%s" (%s%s) was APPROVED by HQ Admin and linked to "%s".',
            v_entity_name,
            CASE WHEN v_is_upgrade THEN 'upgrade +' ELSE '' END,
            v_offer.partner_type,
            COALESCE(v_src_div_name, 'your division')
          )
          WHEN 'rejected' THEN format(
            'Partner "%s" (%s) requires updates from HQ Admin. Note: %s',
            v_entity_name, v_offer.partner_type, COALESCE(v_note, 'See offer details.')
          )
          ELSE format('Partner offer "%s" was cancelled by HQ Admin.', v_entity_name)
        END,
        false
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'provisioned_entity_type', v_provisioned_type,
    'provisioned_entity_id', v_provisioned_id
  );
END;
$function$;

COMMIT;

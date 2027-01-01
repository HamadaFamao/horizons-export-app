-- =============================================================================
-- Migration: 20270101020000_fix_partner_offer_gen_random_bytes_and_recruiter_preview.sql
-- Purpose:
--   1. Qualify extensions.gen_random_bytes(18) in partner_onboarding_offers.token
--      default, regional_division_create_partner_offer, and admin_create_partner_offer
--      (pgcrypto lives in the `extensions` schema on Supabase).
--   2. Include `extensions` in search_path for both offer creation RPCs.
--   3. Keep canonical English default titles/messages in SQL (zero hardcoded Arabic).
--   4. Allow recruiting Regional Division director/staff to preview links they created
--      without prematurely flipping `sent` -> `viewed`, and return `source_division`
--      and `is_recruiter_preview` from get_partner_offer_by_token.
-- =============================================================================

BEGIN;

-- 1. Fix token column default to qualify extensions.gen_random_bytes
ALTER TABLE public.partner_onboarding_offers
  ALTER COLUMN token SET DEFAULT encode(extensions.gen_random_bytes(18), 'hex');

-- 2. Fix regional_division_create_partner_offer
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

  IF NULLIF(btrim(COALESCE(p_payload->>'recipient_profile_id', '')), '') IS NOT NULL THEN
    v_recipient_profile_id := (regexp_replace(p_payload->>'recipient_profile_id', '[^0-9]', '', 'g'))::bigint;
    IF v_recipient_profile_id IS NOT NULL AND v_recipient_profile_id > 0 THEN
      SELECT id, profile_id, name
      INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
      FROM public.profiles
      WHERE profile_id = v_recipient_profile_id
      LIMIT 1;
      IF v_recipient_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_live_config FROM public.phase6_platform_config LIMIT 1;
  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.min_gems ASC), '[]'::jsonb) INTO v_tiers
  FROM public.agency_payout_tiers t WHERE t.is_active = true;

  v_token := encode(extensions.gen_random_bytes(18), 'hex');
  v_invite_url := 'https://getfamo.com/partner-offer/' || v_token;

  IF v_offer_title IS NULL THEN
    v_offer_title := CASE v_partner_type
      WHEN 'creator_management' THEN 'Partner Offer - Creator Family Agency (' || v_div.name || ')'
      WHEN 'ad_agency' THEN 'Partner Offer - Certified Advertising Agency (' || v_div.name || ')'
      WHEN 'hybrid' THEN 'Partner Offer - Full-Service Agency (' || v_div.name || ')'
      WHEN 'recharge_agent' THEN 'Partner Offer - Certified Recharge Agent (' || v_div.name || ')'
    END;
  END IF;

  INSERT INTO public.partner_onboarding_offers (
    token, partner_type, recipient_user_id, recipient_profile_id, recipient_name,
    sent_by, source_division_id, status, offer_title, offer_language,
    custom_terms, policy_snapshot, expires_at
  )
  VALUES (
    v_token, v_partner_type, v_recipient_user_id, v_recipient_profile_id, v_recipient_name,
    v_actor, v_div.id, 'sent', v_offer_title, v_offer_lang,
    jsonb_build_object(
      'recruited_by_division_id', v_div.id,
      'recruited_by_division_name', v_div.name,
      'recruited_by_region_code', v_div.region_code,
      'note', v_note
    ),
    jsonb_build_object('live_config', v_live_config, 'payout_tiers', v_tiers, 'captured_at', now()),
    now() + make_interval(days => v_expires_days)
  )
  RETURNING * INTO v_offer;

  IF v_recipient_user_id IS NOT NULL AND v_send_dm THEN
    v_final_msg := format(
      E'Hello %s,\n\nRegional Division "%s" (%s) has invited you to apply as a FAMO partner (%s).\nReview the full policies and commission terms, upload your verification documents, and submit your application for HQ review via this link:\n\n%s\n\nValid for %s days.',
      COALESCE(v_recipient_name, 'Partner'),
      v_div.name,
      v_div.region_code,
      v_partner_type,
      v_invite_url,
      v_expires_days
    );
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

-- 3. Fix admin_create_partner_offer (qualify extensions.gen_random_bytes + canonical English defaults)
CREATE OR REPLACE FUNCTION public.admin_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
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

  IF NULLIF(btrim(COALESCE(p_payload->>'recipient_user_id', '')), '') IS NOT NULL THEN
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE id = (p_payload->>'recipient_user_id')::uuid
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
    END IF;
  ELSIF NULLIF(btrim(COALESCE(p_payload->>'recipient_profile_id', '')), '') IS NOT NULL THEN
    SELECT id, profile_id, name
    INTO v_recipient_user_id, v_recipient_profile_id, v_recipient_name
    FROM public.profiles
    WHERE profile_id = (p_payload->>'recipient_profile_id')::bigint
    LIMIT 1;
    IF v_recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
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
    v_offer_title := CASE v_partner_type
      WHEN 'creator_management' THEN 'Official Partner Offer - Creator Management & Family Agency'
      WHEN 'ad_agency' THEN 'Official Partner Offer - Certified Advertising Agency'
      WHEN 'hybrid' THEN 'Official Partner Offer - Full-Service Agency'
      WHEN 'recharge_agent' THEN 'Official Partner Offer - Official Recharge Agency'
      WHEN 'regional_division' THEN 'Official Partner Offer - Regional Sub-Administration'
    END;
  END IF;

  INSERT INTO public.partner_onboarding_offers (
    token, partner_type, recipient_user_id, recipient_profile_id, recipient_name,
    sent_by, status, offer_title, offer_language, custom_terms, policy_snapshot,
    expires_at
  )
  VALUES (
    v_token, v_partner_type, v_recipient_user_id, v_recipient_profile_id, v_recipient_name,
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
  ELSE
    v_final_msg := format(
      E'Hello %s,\n\nFAMO Administration is pleased to send you an %s.\nPlease review the full policies, terms, and commission structure, then complete the onboarding form with your verification documents and submit it for review via your private link:\n\n%s\n\nValid for %s days.',
      COALESCE(v_recipient_name, 'Partner'),
      v_offer_title,
      v_invite_url,
      v_expires_days
    );
  END IF;

  IF v_recipient_user_id IS NOT NULL AND v_send_dm THEN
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

-- 4. Update get_partner_offer_by_token to support recruiter preview & return source_division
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

  -- Expire if past deadline while unsubmitted
  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers
    SET status = 'expired', updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  -- Mark viewed only when opened by the actual applicant (not admin/recruiter preview)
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
      'avatar_url', p.avatar_url
    ) INTO v_recipient_profile
    FROM public.v_user_profile_public p
    WHERE p.id = v_offer.recipient_user_id
    LIMIT 1;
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
    'live_config', COALESCE(v_offer.policy_snapshot->'live_config', v_live_config, '{}'::jsonb),
    'payout_tiers', COALESCE(v_offer.policy_snapshot->'payout_tiers', v_tiers, '[]'::jsonb),
    'recipient_profile', v_recipient_profile
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_partner_offer_by_token(text) TO authenticated;

COMMIT;

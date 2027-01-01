-- =============================================================================
-- Migration: 20270101030000_direct_only_partner_offers_and_live_camera_kyc.sql
-- Purpose:
--   1. Disable open-link partner offers: both regional_division_create_partner_offer
--      and admin_create_partner_offer now require a valid target FAMO user (#ID or user_id).
--   2. Enforce live FAMO in-app camera capture (`captured_via = 'famo_live_camera'`)
--      for the mandatory `id_selfie` verification document in submit_partner_offer_application.
--   3. Record verified `applicant_profile_id` in `applicant_data` upon submission.
--   4. Cancel any unused legacy open-link offers while keeping already-submitted offers
--      intact for HQ Admin review.
-- Language rule: Canonical English only in SQL (zero hardcoded Arabic).
-- Notification rule: Always use `type = 'system_notice'`.
-- =============================================================================

BEGIN;

-- 1. regional_division_create_partner_offer: direct user #ID only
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

  IF v_send_dm THEN
    v_final_msg := format(
      E'Hello %s,\n\nRegional Division "%s" (%s) has invited you to apply as a FAMO partner (%s).\nReview the full policies and commission terms, upload your verification documents, and capture your live selfie holding your ID via the FAMO camera:\n\n%s\n\nValid for %s days.',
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

-- 2. admin_create_partner_offer: direct user #ID / user_id only
CREATE OR REPLACE FUNCTION public.admin_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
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

-- 3. submit_partner_offer_application: require direct recipient + live FAMO camera selfie
CREATE OR REPLACE FUNCTION public.submit_partner_offer_application(
  p_token text,
  p_applicant_data jsonb,
  p_document_paths jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_profile record;
  v_full_name text;
  v_entity_name text;
  v_phone text;
  v_terms boolean;
  v_has_front boolean := false;
  v_has_selfie boolean := false;
  v_has_live_selfie boolean := false;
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

  v_full_name := btrim(COALESCE(p_applicant_data->>'full_name', ''));
  v_entity_name := btrim(COALESCE(p_applicant_data->>'entity_name', ''));
  v_phone := btrim(COALESCE(p_applicant_data->>'phone', ''));
  v_terms := COALESCE((p_applicant_data->>'terms_accepted')::boolean, false);

  IF char_length(v_full_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'full_name_required');
  END IF;
  IF char_length(v_entity_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'entity_name_required');
  END IF;
  IF char_length(v_phone) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'phone_required');
  END IF;
  IF NOT v_terms THEN
    RETURN jsonb_build_object('success', false, 'error', 'terms_acceptance_required');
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

  SELECT id, profile_id, name INTO v_profile FROM public.profiles WHERE id = v_actor LIMIT 1;

  UPDATE public.partner_onboarding_offers
  SET recipient_user_id = COALESCE(recipient_user_id, v_actor),
      recipient_profile_id = COALESCE(recipient_profile_id, v_profile.profile_id),
      recipient_name = COALESCE(recipient_name, v_profile.name),
      applicant_data = COALESCE(p_applicant_data, '{}'::jsonb) || jsonb_build_object(
        'terms_accepted_at', now(),
        'applicant_profile_id', v_profile.profile_id
      ),
      document_paths = COALESCE(p_document_paths, '[]'::jsonb),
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
      format('New partner application submitted: %s (%s) - %s', v_entity_name, v_offer.partner_type, v_full_name),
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
        format('A candidate submitted an application via your division link: %s (%s). Forwarded to HQ Admin for approval.', v_entity_name, v_offer.partner_type),
        false
      );
    END IF;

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
        format(
          'Regional Division "%s" recruited a new partner application: %s (%s). Review in Admin -> Agencies -> Partner Offers.',
          COALESCE(v_div_name, 'Division'),
          v_entity_name,
          v_offer.partner_type
        ),
        false
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_partner_offer_application(text, jsonb, jsonb) TO authenticated;

-- 4. Cancel unused legacy open-link offers (keep already-submitted applications intact)
UPDATE public.partner_onboarding_offers
SET status = 'cancelled',
    admin_note = 'Open links disabled; direct user #ID invitations required.',
    updated_at = now()
WHERE recipient_user_id IS NULL
  AND status IN ('sent', 'viewed');

COMMIT;

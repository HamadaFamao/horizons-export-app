-- 20261230030000_fix_celebrity_notif_entity_id_bigint.sql
-- Fix: public.notifications.entity_id is bigint while ad_agency_celebrity_collaborations.id is uuid.
-- Pass NULL for entity_id in send_ad_agency_celebrity_invite, respond_ad_agency_celebrity_invite,
-- and update_ad_agency_celebrity_terms.

BEGIN;

CREATE OR REPLACE FUNCTION public.send_ad_agency_celebrity_invite(
  p_agency_id uuid,
  p_creator_profile_id bigint,
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_target public.profiles%rowtype;
  v_msg text := NULLIF(left(btrim(COALESCE(p_message, '')), 600), '');
  v_row public.ad_agency_celebrity_collaborations%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = p_agency_id
    AND is_active = true
    AND banned_at IS NULL
    AND (
      COALESCE(supports_ad_agency, false) = true
      OR lower(COALESCE(agency_type, '')) IN ('ad_agency', 'hybrid')
    )
  LIMIT 1;

  IF v_agency.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE profile_id = p_creator_profile_id
  LIMIT 1;

  IF v_target.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'creator_not_found', 'message', 'No creator profile found with that ID.');
  END IF;

  IF v_target.id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_invite_self', 'message', 'You cannot invite yourself.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_celebrity_collaborations c
    WHERE c.agency_id = p_agency_id
      AND c.creator_user_id = v_target.id
      AND c.status IN ('pending', 'active')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_already_exists', 'message', 'A pending or active invitation already exists for this creator.');
  END IF;

  INSERT INTO public.ad_agency_celebrity_collaborations (
    agency_id, creator_user_id, invited_by, status, invite_message
  ) VALUES (
    p_agency_id, v_target.id, v_uid, 'pending', v_msg
  )
  RETURNING * INTO v_row;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
  VALUES (
    v_target.id,
    v_uid,
    'ad_celebrity_collab_invite',
    'celebrity_ad_collab',
    NULL,
    format('وكالة "%s" تدعوك لتعاون إعلانات الفيديو كمبدع/مشهور. راجع الدعوة وشروط الموافقة من مركز الدعوات الهامة.', v_agency.name)
  );

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.send_ad_agency_celebrity_invite(uuid, bigint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_ad_agency_celebrity_invite(
  p_collab_id uuid,
  p_decision text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_row public.ad_agency_celebrity_collaborations%rowtype;
  v_agency public.agencies%rowtype;
  v_creator public.profiles%rowtype;
  v_consent boolean := COALESCE((p_payload->>'consent_video_ad_requests')::boolean, false);
  v_roster boolean := COALESCE((p_payload->>'show_in_agency_roster')::boolean, false);
  v_min_price_raw text := btrim(COALESCE(p_payload->>'min_ad_price_coins', ''));
  v_min_price bigint := NULL;
  v_min_dur_raw text := btrim(COALESCE(p_payload->>'min_ad_duration_seconds', ''));
  v_min_dur integer := NULL;
  v_max_dur_raw text := btrim(COALESCE(p_payload->>'max_ad_duration_seconds', ''));
  v_max_dur integer := NULL;
  v_note text := NULLIF(left(btrim(COALESCE(p_payload->>'terms_note', '')), 500), '');
  v_recipient uuid;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_celebrity_collaborations
  WHERE id = p_collab_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_not_found');
  END IF;

  IF v_row.creator_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_row.status);
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_row.agency_id;
  SELECT * INTO v_creator FROM public.profiles WHERE id = v_uid;

  IF v_dec = 'accept' THEN
    IF NOT v_consent THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'consent_required',
        'message', 'You must agree to receive video ad requests to accept.'
      );
    END IF;

    IF v_min_price_raw <> '' THEN
      v_min_price := GREATEST(0, floor(v_min_price_raw::numeric)::bigint);
    END IF;
    IF v_min_dur_raw <> '' THEN
      v_min_dur := GREATEST(1, floor(v_min_dur_raw::numeric)::integer);
    END IF;
    IF v_max_dur_raw <> '' THEN
      v_max_dur := GREATEST(COALESCE(v_min_dur, 1), floor(v_max_dur_raw::numeric)::integer);
    END IF;

    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'active',
        consent_video_ad_requests = true,
        show_in_agency_roster = v_roster,
        min_ad_price_coins = v_min_price,
        min_ad_duration_seconds = v_min_dur,
        max_ad_duration_seconds = v_max_dur,
        terms_note = v_note,
        accepted_at = now(),
        terms_updated_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format('وافق "%s" (#%s) على دعوة تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSIF v_dec = 'decline' THEN
    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'declined',
        declined_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format('رفض "%s" (#%s) دعوة تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT uid FROM (
      SELECT v_agency.owner_user_id AS uid
      UNION ALL
      SELECT aca.user_id AS uid
      FROM public.agency_chat_admins aca
      WHERE aca.agency_id = v_agency.id
        AND COALESCE(aca.is_active, true) = true
        AND aca.revoked_at IS NULL
    ) r WHERE uid IS NOT NULL AND uid <> v_uid
  LOOP
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
    VALUES (v_recipient, v_uid, 'ad_celebrity_collab_responded', 'celebrity_ad_collab', NULL, v_msg);
  END LOOP;

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.respond_ad_agency_celebrity_invite(uuid, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_ad_agency_celebrity_terms(
  p_collab_id uuid,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.ad_agency_celebrity_collaborations%rowtype;
  v_agency public.agencies%rowtype;
  v_creator public.profiles%rowtype;
  v_revoke boolean := COALESCE((p_payload->>'revoke')::boolean, false);
  v_roster boolean;
  v_min_price bigint;
  v_min_dur integer;
  v_max_dur integer;
  v_note text;
  v_changed boolean := false;
  v_recipient uuid;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_celebrity_collaborations
  WHERE id = p_collab_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_not_found');
  END IF;

  IF v_row.creator_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_row.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_active');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_row.agency_id;
  SELECT * INTO v_creator FROM public.profiles WHERE id = v_uid;

  IF v_revoke THEN
    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'revoked',
        show_in_agency_roster = false,
        revoked_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_changed := true;
    v_msg := format('أنهى "%s" (#%s) تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSE
    v_roster := COALESCE((p_payload->>'show_in_agency_roster')::boolean, v_row.show_in_agency_roster);
    v_min_price := CASE
      WHEN p_payload ? 'min_ad_price_coins' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'min_ad_price_coins', '')) = '' THEN NULL
             ELSE GREATEST(0, floor((p_payload->>'min_ad_price_coins')::numeric)::bigint) END
      ELSE v_row.min_ad_price_coins
    END;
    v_min_dur := CASE
      WHEN p_payload ? 'min_ad_duration_seconds' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'min_ad_duration_seconds', '')) = '' THEN NULL
             ELSE GREATEST(1, floor((p_payload->>'min_ad_duration_seconds')::numeric)::integer) END
      ELSE v_row.min_ad_duration_seconds
    END;
    v_max_dur := CASE
      WHEN p_payload ? 'max_ad_duration_seconds' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'max_ad_duration_seconds', '')) = '' THEN NULL
             ELSE GREATEST(COALESCE(v_min_dur, 1), floor((p_payload->>'max_ad_duration_seconds')::numeric)::integer) END
      ELSE v_row.max_ad_duration_seconds
    END;
    v_note := CASE
      WHEN p_payload ? 'terms_note' THEN NULLIF(left(btrim(COALESCE(p_payload->>'terms_note', '')), 500), '')
      ELSE v_row.terms_note
    END;

    v_changed := (
      v_roster IS DISTINCT FROM v_row.show_in_agency_roster
      OR v_min_price IS DISTINCT FROM v_row.min_ad_price_coins
      OR v_min_dur IS DISTINCT FROM v_row.min_ad_duration_seconds
      OR v_max_dur IS DISTINCT FROM v_row.max_ad_duration_seconds
      OR v_note IS DISTINCT FROM v_row.terms_note
    );

    UPDATE public.ad_agency_celebrity_collaborations
    SET show_in_agency_roster = v_roster,
        min_ad_price_coins = v_min_price,
        min_ad_duration_seconds = v_min_dur,
        max_ad_duration_seconds = v_max_dur,
        terms_note = v_note,
        terms_updated_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format(
      'عدّل "%s" (#%s) شروط إعلانات الفيديو مع وكالة "%s"%s%s.',
      COALESCE(v_creator.name, 'Creator'),
      COALESCE(v_creator.profile_id::text, ''),
      COALESCE(v_agency.name, ''),
      CASE WHEN v_min_price IS NOT NULL THEN format(' · حد أدنى للسعر: %s عملة', v_min_price) ELSE '' END,
      CASE WHEN v_min_dur IS NOT NULL OR v_max_dur IS NOT NULL THEN format(' · المدة: %s-%s ثانية', COALESCE(v_min_dur::text, '—'), COALESCE(v_max_dur::text, '—')) ELSE '' END
    );
  END IF;

  IF v_changed THEN
    FOR v_recipient IN
      SELECT DISTINCT uid FROM (
        SELECT v_agency.owner_user_id AS uid
        UNION ALL
        SELECT aca.user_id AS uid
        FROM public.agency_chat_admins aca
        WHERE aca.agency_id = v_agency.id
          AND COALESCE(aca.is_active, true) = true
          AND aca.revoked_at IS NULL
      ) r WHERE uid IS NOT NULL AND uid <> v_uid
    LOOP
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
      VALUES (v_recipient, v_uid, 'ad_celebrity_terms_updated', 'celebrity_ad_collab', NULL, v_msg);
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row), 'notified_agency', v_changed);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_ad_agency_celebrity_terms(uuid, jsonb) TO authenticated;

COMMIT;

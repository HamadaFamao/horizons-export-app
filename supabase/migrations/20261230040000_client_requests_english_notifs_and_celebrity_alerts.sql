-- 20261230040000_client_requests_english_notifs_and_celebrity_alerts.sql
-- 1. Extend notifications_type_check with ad_client_request, ad_celebrity_selected, ad_client_request_updated
-- 2. Create public.ad_agency_client_requests table & RLS
-- 3. Rewrite celebrity collaboration RPCs to emit canonical English notifications (entity_id = NULL)
-- 4. Normalize existing Arabic rows for celebrity collab notifications into canonical English
-- 5. Create RPCs: submit_ad_agency_client_request, list_ad_agency_client_requests, update_ad_agency_client_request_status
-- 6. Update get_my_agency_pending_counts to include new client requests
-- 7. Update get_my_important_inbox_summary, list_my_important_invitations, mark_my_important_notifications_read

BEGIN;

-- =========================================================================
-- 1. Extend notifications_type_check
-- =========================================================================
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type = ANY (ARRAY[
    'friend_request'::text,
    'friend_accepted'::text,
    'follow'::text,
    'post_like'::text,
    'post_comment'::text,
    'post_save'::text,
    'post_gift'::text,
    'post_share'::text,
    'post_repost'::text,
    'comment_reply'::text,
    'gift_received'::text,
    'live_invitation'::text,
    'room_invite'::text,
    'achievement'::text,
    'kyc_verified'::text,
    'kyc_rejected'::text,
    'family_request_approved'::text,
    'family_request_rejected'::text,
    'ad_approved'::text,
    'ad_rejected'::text,
    'monetization_unlocked'::text,
    'system_notice'::text,
    'ad_team_invite'::text,
    'ad_team_invite_accepted'::text,
    'ad_delegation_invite'::text,
    'agency_invite'::text,
    'digital_seller_request'::text,
    'digital_seller_reviewed'::text,
    'ad_creator_application'::text,
    'ad_creator_application_reviewed'::text,
    'ad_client_delegated'::text,
    'ad_celebrity_collab_invite'::text,
    'ad_celebrity_collab_responded'::text,
    'ad_celebrity_terms_updated'::text,
    'ad_client_request'::text,
    'ad_celebrity_selected'::text,
    'ad_client_request_updated'::text
  ])
);

-- =========================================================================
-- 2. Dedicated Ad Agency Client Requests Table & RLS
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ad_agency_client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  client_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (
    request_type = ANY (ARRAY['package_offer'::text, 'celebrity_video_ad'::text, 'custom_campaign'::text])
  ),
  package_id uuid REFERENCES public.ad_agency_service_packages(id) ON DELETE SET NULL,
  package_title text,
  celebrity_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  budget_coins bigint CHECK (budget_coins IS NULL OR budget_coins >= 0),
  desired_duration_seconds integer CHECK (desired_duration_seconds IS NULL OR desired_duration_seconds > 0),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 2 AND 1000),
  status text NOT NULL DEFAULT 'new' CHECK (
    status = ANY (ARRAY['new'::text, 'in_review'::text, 'accepted'::text, 'completed'::text, 'declined'::text, 'cancelled'::text])
  ),
  agency_reply_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_ad_client_requests_agency_status
  ON public.ad_agency_client_requests (agency_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_ad_client_requests_client
  ON public.ad_agency_client_requests (client_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_ad_client_requests_celebrity
  ON public.ad_agency_client_requests (celebrity_user_id, created_at DESC);

ALTER TABLE public.ad_agency_client_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_client_requests_select ON public.ad_agency_client_requests;
CREATE POLICY ad_client_requests_select
  ON public.ad_agency_client_requests
  FOR SELECT
  TO authenticated
  USING (
    client_user_id = auth.uid()
    OR celebrity_user_id = auth.uid()
    OR famo_private.is_ad_agency_operator(agency_id, auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

-- =========================================================================
-- 3. Canonical English Notifications in Celebrity Collaboration RPCs
-- =========================================================================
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
    'Agency "' || v_agency.name || '" invited you to collaborate on video-ad campaigns. Review and respond in Important Invitations.'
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

    v_msg := COALESCE(v_creator.name, 'Creator') || ' (#' || COALESCE(v_creator.profile_id::text, '') || ') accepted the video-ad collaboration invite from "' || COALESCE(v_agency.name, '') || '".';
  ELSIF v_dec = 'decline' THEN
    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'declined',
        declined_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := COALESCE(v_creator.name, 'Creator') || ' (#' || COALESCE(v_creator.profile_id::text, '') || ') declined the video-ad collaboration invite from "' || COALESCE(v_agency.name, '') || '".';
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
    v_msg := COALESCE(v_creator.name, 'Creator') || ' (#' || COALESCE(v_creator.profile_id::text, '') || ') ended their video-ad collaboration with "' || COALESCE(v_agency.name, '') || '".';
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

    v_msg := COALESCE(v_creator.name, 'Creator') || ' (#' || COALESCE(v_creator.profile_id::text, '') || ') updated video-ad terms with "' || COALESCE(v_agency.name, '') || '"' ||
      CASE WHEN v_min_price IS NOT NULL THEN ' · Min Price: ' || v_min_price::text || ' Coins' ELSE '' END ||
      CASE WHEN v_min_dur IS NOT NULL OR v_max_dur IS NOT NULL THEN ' · Duration: ' || COALESCE(v_min_dur::text, '-') || '-' || COALESCE(v_max_dur::text, '-') || 's' ELSE '' END ||
      '.';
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

-- =========================================================================
-- 4. Normalize existing Arabic celebrity collab notification rows to English
-- =========================================================================
UPDATE public.notifications
SET message = 'Agency "' || COALESCE((regexp_match(message, '"([^"]+)"'))[1], 'Agency') || '" invited you to collaborate on video-ad campaigns. Review and respond in Important Invitations.'
WHERE type = 'ad_celebrity_collab_invite'
  AND message ~ E'[\u0600-\u06FF]';

UPDATE public.notifications
SET message = COALESCE((regexp_match(message, '"([^"]+)"'))[1], 'Creator') ||
  COALESCE(' (' || (regexp_match(message, '(#[0-9]+)'))[1] || ')', '') ||
  ' accepted the video-ad collaboration invite.'
WHERE type = 'ad_celebrity_collab_responded'
  AND message ~ E'[\u0600-\u06FF]'
  AND position('وافق' IN message) > 0;

UPDATE public.notifications
SET message = COALESCE((regexp_match(message, '"([^"]+)"'))[1], 'Creator') ||
  COALESCE(' (' || (regexp_match(message, '(#[0-9]+)'))[1] || ')', '') ||
  ' declined the video-ad collaboration invite.'
WHERE type = 'ad_celebrity_collab_responded'
  AND message ~ E'[\u0600-\u06FF]'
  AND position('رفض' IN message) > 0;

UPDATE public.notifications
SET message = COALESCE((regexp_match(message, '"([^"]+)"'))[1], 'Creator') ||
  COALESCE(' (' || (regexp_match(message, '(#[0-9]+)'))[1] || ')', '') ||
  ' updated their video-ad collaboration terms.'
WHERE type = 'ad_celebrity_terms_updated'
  AND message ~ E'[\u0600-\u06FF]';

-- =========================================================================
-- 5. Client Request RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.submit_ad_agency_client_request(
  p_agency_id uuid,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_client public.profiles%rowtype;
  v_req_type text := lower(btrim(COALESCE(p_payload->>'request_type', 'custom_campaign')));
  v_pkg_id uuid := NULLIF(btrim(COALESCE(p_payload->>'package_id', '')), '')::uuid;
  v_pkg public.ad_agency_service_packages%rowtype;
  v_pkg_title text := NULL;
  v_celeb_id uuid := NULLIF(btrim(COALESCE(p_payload->>'celebrity_user_id', '')), '')::uuid;
  v_celeb public.profiles%rowtype;
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_budget_raw text := btrim(COALESCE(p_payload->>'budget_coins', ''));
  v_budget bigint := NULL;
  v_dur_raw text := btrim(COALESCE(p_payload->>'desired_duration_seconds', ''));
  v_dur integer := NULL;
  v_msg text := left(btrim(COALESCE(p_payload->>'message', '')), 1000);
  v_also_auth boolean := COALESCE((p_payload->>'also_authorize')::boolean, false);
  v_row public.ad_agency_client_requests%rowtype;
  v_recipient uuid;
  v_is_member boolean := false;
  v_existing_del public.ad_agency_delegations%rowtype;
  v_token text := replace(gen_random_uuid()::text || substr(gen_random_uuid()::text, 1, 8), '-', '');
  v_notif_text text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_msg) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_message', 'message', 'Please enter your inquiry or campaign brief (at least 2 characters).');
  END IF;

  IF v_req_type NOT IN ('package_offer', 'celebrity_video_ad', 'custom_campaign') THEN
    v_req_type := 'custom_campaign';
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

  SELECT * INTO v_client FROM public.profiles WHERE id = v_uid;

  IF v_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages bp
    WHERE bp.id = v_page_id
      AND bp.owner_user_id = v_uid
      AND COALESCE(bp.is_active, true) = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF v_pkg_id IS NOT NULL THEN
    SELECT * INTO v_pkg
    FROM public.ad_agency_service_packages p
    WHERE p.id = v_pkg_id
      AND p.agency_id = v_agency.id
      AND p.is_active = true
    LIMIT 1;

    IF v_pkg.id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'package_not_found');
    END IF;
    v_pkg_title := v_pkg.title;
  END IF;

  IF v_celeb_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.ad_agency_celebrity_collaborations c
      WHERE c.agency_id = v_agency.id
        AND c.creator_user_id = v_celeb_id
        AND c.status = 'active'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'celebrity_not_available');
    END IF;
    SELECT * INTO v_celeb FROM public.profiles WHERE id = v_celeb_id;
  END IF;

  IF v_budget_raw <> '' THEN
    v_budget := GREATEST(0, floor(v_budget_raw::numeric)::bigint);
  END IF;

  IF v_dur_raw <> '' THEN
    v_dur := GREATEST(1, floor(v_dur_raw::numeric)::integer);
  END IF;

  INSERT INTO public.ad_agency_client_requests (
    agency_id, client_user_id, request_type, package_id, package_title,
    celebrity_user_id, business_page_id, budget_coins, desired_duration_seconds,
    message, status
  ) VALUES (
    v_agency.id, v_uid, v_req_type, v_pkg_id, v_pkg_title,
    v_celeb_id, v_page_id, v_budget, v_dur,
    v_msg, 'new'
  )
  RETURNING * INTO v_row;

  -- Optionally authorize the agency in the same step (never fails if already authorized or a member)
  IF v_also_auth THEN
    v_is_member := (
      v_agency.owner_user_id = v_uid
      OR EXISTS (
        SELECT 1 FROM public.agency_memberships m
        WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL
      )
    );

    IF NOT v_is_member THEN
      SELECT * INTO v_existing_del
      FROM public.ad_agency_delegations d
      WHERE d.agency_id = v_agency.id
        AND d.client_user_id = v_uid
        AND d.status IN ('active', 'pending')
      ORDER BY (d.status = 'active') DESC, d.created_at DESC
      LIMIT 1;

      IF v_existing_del.id IS NULL THEN
        INSERT INTO public.ad_agency_delegations (
          agency_id, client_user_id, business_page_id, invite_token, origin,
          status, scopes, invited_by, note, accepted_at, expires_at
        ) VALUES (
          v_agency.id, v_uid, v_page_id, v_token, 'client_direct',
          'active',
          '{"manage_campaigns": true, "publish_posts": true, "view_analytics": true}'::jsonb,
          v_uid, left(v_msg, 350), now(), NULL
        );
      ELSIF v_existing_del.status = 'pending' THEN
        UPDATE public.ad_agency_delegations
        SET status = 'active',
            business_page_id = COALESCE(v_page_id, business_page_id),
            note = COALESCE(left(v_msg, 350), note),
            accepted_at = now(),
            updated_at = now()
        WHERE id = v_existing_del.id;
      END IF;
    END IF;
  END IF;

  -- Notify agency owner + active agency admins in canonical English
  v_notif_text := 'New client request from ' || COALESCE(v_client.name, 'Client') ||
    ' (#' || COALESCE(v_client.profile_id::text, '') || ') in "' || v_agency.name || '"' ||
    CASE
      WHEN v_req_type = 'celebrity_video_ad' AND v_celeb.id IS NOT NULL THEN ' for a video ad with ' || COALESCE(v_celeb.name, 'Creator')
      WHEN v_req_type = 'package_offer' AND v_pkg_title IS NOT NULL THEN ' for package "' || v_pkg_title || '"'
      ELSE ' for a custom campaign inquiry'
    END || '.';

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
    VALUES (v_recipient, v_uid, 'ad_client_request', 'ad_client_request', NULL, v_notif_text);
  END LOOP;

  -- Notify the selected celebrity directly in canonical English
  IF v_celeb_id IS NOT NULL AND v_celeb_id <> v_uid THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
    VALUES (
      v_celeb_id,
      v_uid,
      'ad_celebrity_selected',
      'ad_client_request',
      NULL,
      'Advertiser "' || COALESCE(v_client.name, 'Client') || '" (#' || COALESCE(v_client.profile_id::text, '') || ') selected you for a video-ad request via "' || v_agency.name || '" and sent the inquiry to the agency for review.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'request', to_jsonb(v_row),
    'notified_celebrity', (v_celeb_id IS NOT NULL AND v_celeb_id <> v_uid)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_ad_agency_client_request(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_ad_agency_client_requests(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_operator(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT COALESCE(jsonb_agg(item_obj ORDER BY (item_obj->>'status' = 'new') DESC, item_obj->>'created_at' DESC), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', r.id,
      'agency_id', r.agency_id,
      'request_type', r.request_type,
      'status', r.status,
      'message', r.message,
      'budget_coins', r.budget_coins,
      'desired_duration_seconds', r.desired_duration_seconds,
      'agency_reply_note', r.agency_reply_note,
      'reviewed_at', r.reviewed_at,
      'created_at', r.created_at,
      'updated_at', r.updated_at,
      'client', jsonb_build_object(
        'id', cp.id,
        'profile_id', cp.profile_id,
        'name', cp.name,
        'avatar_url', cp.avatar_url,
        'verified', (COALESCE(cp.verified, false) AND (cp.verified_until IS NULL OR cp.verified_until > now()))
      ),
      'business_page', CASE
        WHEN bp.id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', bp.id,
          'slug', bp.slug,
          'name', bp.name,
          'logo_url', bp.logo_url,
          'category', bp.category
        )
      END,
      'package', CASE
        WHEN r.package_id IS NULL AND r.package_title IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', r.package_id,
          'title', COALESCE(pk.title, r.package_title),
          'price_label', pk.price_label,
          'price_coins', pk.price_coins
        )
      END,
      'celebrity', CASE
        WHEN r.celebrity_user_id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', cr.id,
          'profile_id', cr.profile_id,
          'name', cr.name,
          'avatar_url', cr.avatar_url,
          'min_ad_price_coins', cc.min_ad_price_coins,
          'min_ad_duration_seconds', cc.min_ad_duration_seconds,
          'max_ad_duration_seconds', cc.max_ad_duration_seconds
        )
      END
    ) AS item_obj
    FROM public.ad_agency_client_requests r
    JOIN public.profiles cp ON cp.id = r.client_user_id
    LEFT JOIN public.business_pages bp ON bp.id = r.business_page_id
    LEFT JOIN public.ad_agency_service_packages pk ON pk.id = r.package_id
    LEFT JOIN public.profiles cr ON cr.id = r.celebrity_user_id
    LEFT JOIN public.ad_agency_celebrity_collaborations cc
      ON cc.agency_id = r.agency_id
     AND cc.creator_user_id = r.celebrity_user_id
     AND cc.status = 'active'
    WHERE r.agency_id = p_agency_id
  ) sub;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_ad_agency_client_requests(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_ad_agency_client_request_status(
  p_request_id uuid,
  p_status text,
  p_reply_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(btrim(COALESCE(p_status, '')));
  v_reply text := NULLIF(left(btrim(COALESCE(p_reply_note, '')), 600), '');
  v_row public.ad_agency_client_requests%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_status NOT IN ('in_review', 'accepted', 'completed', 'declined') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_status');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_client_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(v_row.agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_row.agency_id;

  UPDATE public.ad_agency_client_requests
  SET status = v_status,
      agency_reply_note = COALESCE(v_reply, agency_reply_note),
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  IF v_row.client_user_id IS NOT NULL AND v_row.client_user_id <> v_uid THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
    VALUES (
      v_row.client_user_id,
      v_uid,
      'ad_client_request_updated',
      'ad_client_request',
      NULL,
      'Agency "' || COALESCE(v_agency.name, 'Ad Agency') || '" updated your request status to "' || v_status || '"' ||
        CASE WHEN v_reply IS NOT NULL THEN ': ' || left(v_reply, 200) ELSE '.' END
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_ad_agency_client_request_status(uuid, text, text) TO authenticated;

-- =========================================================================
-- 6. Update get_my_agency_pending_counts to include client_requests
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_agency_pending_counts(p_agency_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency_id uuid := p_agency_id;
  v_is_manager boolean := false;
  v_store integer := 0;
  v_apps integer := 0;
  v_joins integer := 0;
  v_client_requests integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_agency_id IS NULL THEN
    SELECT a.id INTO v_agency_id
    FROM public.agencies a
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND famo_private.is_ad_agency_manager(a.id, v_uid)
    ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
    LIMIT 1;
  END IF;

  IF v_agency_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'agency_id', NULL,
      'is_manager', false,
      'store_requests', 0,
      'creator_applications', 0,
      'client_requests', 0,
      'join_requests', 0,
      'ad_studio_pending', 0,
      'total', 0
    );
  END IF;

  v_is_manager := famo_private.is_ad_agency_manager(v_agency_id, v_uid);
  IF NOT v_is_manager THEN
    RETURN jsonb_build_object(
      'success', true,
      'agency_id', v_agency_id,
      'is_manager', false,
      'store_requests', 0,
      'creator_applications', 0,
      'client_requests', 0,
      'join_requests', 0,
      'ad_studio_pending', 0,
      'total', 0
    );
  END IF;

  SELECT count(*)::integer INTO v_store
  FROM public.business_pages bp
  WHERE bp.affiliated_agency_id = v_agency_id
    AND bp.digital_seller_status = 'pending';

  SELECT count(*)::integer INTO v_apps
  FROM public.ad_agency_creator_applications app
  WHERE app.agency_id = v_agency_id
    AND app.status = 'pending';

  SELECT count(*)::integer INTO v_client_requests
  FROM public.ad_agency_client_requests cr
  WHERE cr.agency_id = v_agency_id
    AND cr.status = 'new';

  SELECT count(*)::integer INTO v_joins
  FROM public.agency_join_requests jr
  WHERE jr.agency_id = v_agency_id
    AND jr.status = 'pending';

  RETURN jsonb_build_object(
    'success', true,
    'agency_id', v_agency_id,
    'is_manager', true,
    'store_requests', v_store,
    'creator_applications', v_apps,
    'client_requests', v_client_requests,
    'join_requests', v_joins,
    'ad_studio_pending', v_store + v_apps + v_client_requests,
    'total', v_store + v_apps + v_client_requests + v_joins
  );
END;
$function$;

-- =========================================================================
-- 7. Update Important Inbox RPCs with new notification types
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_important_inbox_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_unread integer := 0;
  v_pending_celeb integer := 0;
  v_pending_team integer := 0;
  v_pending_del integer := 0;
  v_pending_fam integer := 0;
  v_latest jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT count(*)::integer INTO v_unread
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.is_read = false
    AND n.type = ANY (v_important_types);

  SELECT count(*)::integer INTO v_pending_celeb
  FROM public.ad_agency_celebrity_collaborations
  WHERE creator_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_team
  FROM public.ad_agency_team_invites
  WHERE invited_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_del
  FROM public.ad_agency_delegations
  WHERE client_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_fam
  FROM public.agency_invites
  WHERE invited_user_id = v_uid AND status = 'pending' AND (expires_at IS NULL OR expires_at > now());

  SELECT jsonb_build_object(
    'id', n.id,
    'type', n.type,
    'message', n.message,
    'entity_type', n.entity_type,
    'entity_id', n.entity_id,
    'is_read', n.is_read,
    'created_at', n.created_at
  ) INTO v_latest
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.type = ANY (v_important_types)
  ORDER BY n.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'unread_count', v_unread,
    'pending_action_count', (v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'total_badge', GREATEST(v_unread, v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'latest_item', v_latest
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_my_important_invitations(p_limit integer DEFAULT 60)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := LEAST(100, GREATEST(10, COALESCE(p_limit, 60)));
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_notifs jsonb := '[]'::jsonb;
  v_celeb jsonb := '[]'::jsonb;
  v_team jsonb := '[]'::jsonb;
  v_del jsonb := '[]'::jsonb;
  v_fam jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb) INTO v_notifs
  FROM (
    SELECT jsonb_build_object(
      'id', n.id,
      'type', n.type,
      'entity_type', n.entity_type,
      'entity_id', n.entity_id,
      'message', n.message,
      'is_read', n.is_read,
      'created_at', n.created_at,
      'actor_id', n.actor_id,
      'actor_name', ap.name,
      'actor_avatar_url', ap.avatar_url,
      'actor_profile_id', ap.profile_id
    ) AS row_obj
    FROM public.notifications n
    LEFT JOIN public.profiles ap ON ap.id = n.actor_id
    WHERE n.user_id = v_uid
      AND n.type = ANY (v_important_types)
    ORDER BY n.created_at DESC
    LIMIT v_lim
  ) sub;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'agency_id', c.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'owner_name', op.name,
    'owner_profile_id', op.profile_id,
    'status', c.status,
    'invite_message', c.invite_message,
    'created_at', c.created_at
  ) ORDER BY c.created_at DESC), '[]'::jsonb) INTO v_celeb
  FROM public.ad_agency_celebrity_collaborations c
  JOIN public.agencies a ON a.id = c.agency_id
  LEFT JOIN public.profiles op ON op.id = a.owner_user_id
  WHERE c.creator_user_id = v_uid AND c.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ti.id,
    'agency_id', ti.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'team_role', ti.team_role,
    'note', ti.note,
    'created_at', ti.created_at
  ) ORDER BY ti.created_at DESC), '[]'::jsonb) INTO v_team
  FROM public.ad_agency_team_invites ti
  JOIN public.agencies a ON a.id = ti.agency_id
  WHERE ti.invited_user_id = v_uid AND ti.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'agency_id', d.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'note', d.note,
    'scopes', d.scopes,
    'created_at', d.created_at
  ) ORDER BY d.created_at DESC), '[]'::jsonb) INTO v_del
  FROM public.ad_agency_delegations d
  JOIN public.agencies a ON a.id = d.agency_id
  WHERE d.client_user_id = v_uid AND d.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', fi.id,
    'agency_id', fi.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'created_at', fi.created_at,
    'expires_at', fi.expires_at
  ) ORDER BY fi.created_at DESC), '[]'::jsonb) INTO v_fam
  FROM public.agency_invites fi
  JOIN public.agencies a ON a.id = fi.agency_id
  WHERE fi.invited_user_id = v_uid AND fi.status = 'pending'
    AND (fi.expires_at IS NULL OR fi.expires_at > now());

  RETURN jsonb_build_object(
    'success', true,
    'notifications', v_notifs,
    'pending_celebrity_invites', v_celeb,
    'pending_ad_team_invites', v_team,
    'pending_delegations', v_del,
    'pending_family_invites', v_fam
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_my_important_notifications_read(p_ids bigint[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_ids IS NOT NULL AND array_length(p_ids, 1) > 0 THEN
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND id = ANY (p_ids);
  ELSE
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND type = ANY (v_important_types);
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'marked_count', v_count);
END;
$function$;

COMMIT;

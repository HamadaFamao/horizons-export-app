-- 20261229010000_ad_agency_refinements_applications_and_alerts.sql
-- 1. Rename "Zentth plus" -> "Zenith plus"
-- 2. Extend notifications_type_check & ad_agency_delegations_origin_check
-- 3. Add famo_private.is_ad_agency_manager & restrict pending delegation invites + owner commissions
-- 4. Add ad_agency_creator_applications table & RPCs (submit / info / list / review)
-- 5. Add client_authorize_ad_agency RPC for client-initiated delegation from Posts/Spaces/Rooms/Live
-- 6. Fix Digital Store activation request notification + backfill "High Reach" + get_my_agency_pending_counts RPC

BEGIN;

-- =========================================================================
-- 1. Rename "Zentth plus" -> "Zenith plus"
-- =========================================================================
UPDATE public.agencies
SET name = 'Zenith plus',
    updated_at = now()
WHERE id = '5b8220b9-d317-436c-8e27-b28f58cb3310';

-- =========================================================================
-- 2. Extend CHECK constraints safely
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
    'ad_client_delegated'::text
  ])
);

ALTER TABLE public.ad_agency_delegations DROP CONSTRAINT IF EXISTS ad_agency_delegations_origin_check;
ALTER TABLE public.ad_agency_delegations ADD CONSTRAINT ad_agency_delegations_origin_check CHECK (
  origin = ANY (ARRAY['in_app'::text, 'external_link'::text, 'client_direct'::text])
);

-- =========================================================================
-- 3. Manager helper & role scoping on pending invites + owner commissions
-- =========================================================================
CREATE OR REPLACE FUNCTION famo_private.is_ad_agency_manager(p_agency_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.agencies a
    WHERE a.id = p_agency_id
      AND COALESCE(a.is_active, false) = true
      AND a.banned_at IS NULL
      AND (
        a.owner_user_id = p_user_id
        OR EXISTS (
          SELECT 1
          FROM public.agency_chat_admins aca
          WHERE aca.agency_id = a.id
            AND aca.user_id = p_user_id
            AND COALESCE(aca.is_active, true) = true
            AND aca.revoked_at IS NULL
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.ad_agency_cancel_delegation_invite(p_delegation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_del
  FROM public.ad_agency_delegations
  WHERE id = p_delegation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_found');
  END IF;

  IF v_del.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_del.status);
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = v_del.agency_id;

  IF NOT FOUND
     OR NOT COALESCE(v_agency.is_active, false)
     OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  IF NOT famo_private.is_ad_agency_manager(v_agency.id, v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.ad_agency_delegations
  SET status = 'revoked',
      updated_at = now()
  WHERE id = p_delegation_id;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', p_delegation_id,
    'status', 'revoked'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_agency_growth_hub(p_agency_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_is_leader boolean := false;
  v_is_manager boolean := false;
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

  IF p_agency_id IS NOT NULL THEN
    IF NOT famo_private.is_ad_agency_operator(p_agency_id, v_uid) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id AND is_active = true AND banned_at IS NULL;
  ELSE
    SELECT a.* INTO v_agency
    FROM public.agencies a
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND (
        a.owner_user_id = v_uid
        OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL)
        OR EXISTS (SELECT 1 FROM public.ad_agency_team_members tm WHERE tm.agency_id = a.id AND tm.user_id = v_uid AND tm.left_at IS NULL)
      )
    ORDER BY
      (a.owner_user_id = v_uid) DESC,
      EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL) DESC,
      a.created_at DESC
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_in_agency'); END IF;

  v_is_leader := (v_agency.owner_user_id = v_uid);
  v_is_manager := famo_private.is_ad_agency_manager(v_agency.id, v_uid);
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
    WHERE d.agency_id = v_agency.id
      AND (v_is_manager OR d.status = 'active');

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

    -- Owner-only: do not leak private payout commissions to non-owner team members
    IF v_is_leader THEN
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
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_leader', v_is_leader,
    'is_manager', v_is_manager,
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

-- =========================================================================
-- 4. Ad Agency Creator Join Applications table & RPCs
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ad_agency_creator_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  applicant_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_by_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  desired_role text NOT NULL DEFAULT 'designer'
    CHECK (desired_role IN ('designer', 'campaign_manager', 'account_manager', 'creator_partner')),
  has_creative_space boolean NOT NULL DEFAULT false,
  business_page_id uuid NULL REFERENCES public.business_pages(id) ON DELETE SET NULL,
  creative_space_name text NULL,
  has_digital_store boolean NOT NULL DEFAULT false,
  space_approval_status text NOT NULL DEFAULT 'not_approved'
    CHECK (space_approval_status IN ('admin_approved', 'other_agency_approved', 'not_approved')),
  other_agency_name text NULL,
  has_previous_sales boolean NOT NULL DEFAULT false,
  previous_sales_summary text NULL,
  portfolio_note text NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_note text NULL,
  reviewed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ad_agency_creator_app_pending
  ON public.ad_agency_creator_applications (agency_id, applicant_user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS ix_ad_agency_creator_app_agency
  ON public.ad_agency_creator_applications (agency_id, status, created_at DESC);

ALTER TABLE public.ad_agency_creator_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_agency_creator_apps_select ON public.ad_agency_creator_applications;
CREATE POLICY ad_agency_creator_apps_select
  ON public.ad_agency_creator_applications
  FOR SELECT
  USING (
    applicant_user_id = auth.uid()
    OR famo_private.is_ad_agency_manager(agency_id, auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

GRANT SELECT ON public.ad_agency_creator_applications TO authenticated;

CREATE OR REPLACE FUNCTION public.get_ad_agency_application_info(p_agency_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := btrim(COALESCE(p_agency_code, ''));
  v_agency public.agencies%rowtype;
  v_is_owner boolean := false;
  v_is_team_member boolean := false;
  v_pending_app jsonb := NULL;
  v_my_pages jsonb := '[]'::jsonb;
BEGIN
  IF v_code = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_code_required');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies a
  WHERE lower(btrim(a.agency_code)) = lower(v_code)
    AND a.is_active = true
    AND a.banned_at IS NULL
    AND (
      COALESCE(a.supports_ad_agency, false) = true
      OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  IF v_uid IS NOT NULL THEN
    v_is_owner := (v_agency.owner_user_id = v_uid);
    v_is_team_member := EXISTS (
      SELECT 1 FROM public.ad_agency_team_members tm
      WHERE tm.agency_id = v_agency.id AND tm.user_id = v_uid AND tm.left_at IS NULL
    );

    SELECT jsonb_build_object(
      'id', app.id,
      'status', app.status,
      'desired_role', app.desired_role,
      'created_at', app.created_at
    )
    INTO v_pending_app
    FROM public.ad_agency_creator_applications app
    WHERE app.agency_id = v_agency.id
      AND app.applicant_user_id = v_uid
      AND app.status = 'pending'
    LIMIT 1;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', bp.id,
        'name', bp.name,
        'slug', bp.slug,
        'digital_seller_status', bp.digital_seller_status,
        'digital_seller_channel', bp.digital_seller_channel,
        'affiliated_agency_id', bp.affiliated_agency_id,
        'enabled_modules', bp.enabled_modules,
        'affiliated_agency_name', ag.name
      ) ORDER BY bp.created_at DESC
    ), '[]'::jsonb)
    INTO v_my_pages
    FROM public.business_pages bp
    LEFT JOIN public.agencies ag ON ag.id = bp.affiliated_agency_id
    WHERE bp.owner_user_id = v_uid
      AND COALESCE(bp.is_active, true) = true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'agency_type', v_agency.agency_type,
      'logo_url', v_agency.logo_url,
      'description', v_agency.description
    ),
    'is_owner', v_is_owner,
    'is_team_member', v_is_team_member,
    'pending_application', v_pending_app,
    'my_pages', v_my_pages
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_ad_agency_creator_application(p_agency_code text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := btrim(COALESCE(p_agency_code, ''));
  v_agency public.agencies%rowtype;
  v_prof public.profiles%rowtype;
  v_role text := lower(btrim(COALESCE(p_payload->>'desired_role', 'designer')));
  v_has_space boolean := COALESCE((p_payload->>'has_creative_space')::boolean, false);
  v_bp_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_space_name text := NULLIF(left(btrim(COALESCE(p_payload->>'creative_space_name', '')), 120), '');
  v_has_store boolean := COALESCE((p_payload->>'has_digital_store')::boolean, false);
  v_approval text := lower(btrim(COALESCE(p_payload->>'space_approval_status', 'not_approved')));
  v_other_agency text := NULLIF(left(btrim(COALESCE(p_payload->>'other_agency_name', '')), 120), '');
  v_has_sales boolean := COALESCE((p_payload->>'has_previous_sales')::boolean, false);
  v_sales_summary text := NULLIF(left(btrim(COALESCE(p_payload->>'previous_sales_summary', '')), 400), '');
  v_portfolio_note text := NULLIF(left(btrim(COALESCE(p_payload->>'portfolio_note', '')), 600), '');
  v_ref_prof_id_text text := NULLIF(btrim(COALESCE(p_payload->>'referred_by_profile_id', '')), '');
  v_ref_uid uuid := NULL;
  v_app_id uuid;
  v_mod record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;

  SELECT * INTO v_agency
  FROM public.agencies a
  WHERE lower(btrim(a.agency_code)) = lower(v_code)
    AND a.is_active = true
    AND a.banned_at IS NULL
    AND (
      COALESCE(a.supports_ad_agency, false) = true
      OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  IF v_agency.owner_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_agency_owner');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_team_members tm
    WHERE tm.agency_id = v_agency.id AND tm.user_id = v_uid AND tm.left_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_in_ad_team');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_creator_applications app
    WHERE app.agency_id = v_agency.id AND app.applicant_user_id = v_uid AND app.status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'application_already_pending');
  END IF;

  IF v_role NOT IN ('designer', 'campaign_manager', 'account_manager', 'creator_partner') THEN
    v_role := 'designer';
  END IF;

  IF v_approval NOT IN ('admin_approved', 'other_agency_approved', 'not_approved') THEN
    v_approval := 'not_approved';
  END IF;

  IF NOT v_has_space THEN
    v_bp_id := NULL;
    v_space_name := NULL;
    v_has_store := false;
    v_approval := 'not_approved';
    v_other_agency := NULL;
    v_has_sales := false;
    v_sales_summary := NULL;
  ELSIF v_bp_id IS NOT NULL THEN
    SELECT name INTO v_space_name
    FROM public.business_pages
    WHERE id = v_bp_id AND owner_user_id = v_uid AND COALESCE(is_active, true) = true;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
  END IF;

  IF v_ref_prof_id_text IS NOT NULL AND v_ref_prof_id_text ~ '^[0-9]+$' THEN
    SELECT id INTO v_ref_uid
    FROM public.profiles
    WHERE profile_id = v_ref_prof_id_text::bigint
    LIMIT 1;
    IF v_ref_uid = v_uid THEN
      v_ref_uid := NULL;
    END IF;
  END IF;

  INSERT INTO public.ad_agency_creator_applications (
    agency_id, applicant_user_id, referred_by_user_id, desired_role,
    has_creative_space, business_page_id, creative_space_name,
    has_digital_store, space_approval_status, other_agency_name,
    has_previous_sales, previous_sales_summary, portfolio_note, status
  )
  VALUES (
    v_agency.id, v_uid, v_ref_uid, v_role,
    v_has_space, v_bp_id, v_space_name,
    v_has_store, v_approval, CASE WHEN v_approval = 'other_agency_approved' THEN v_other_agency ELSE NULL END,
    v_has_sales, CASE WHEN v_has_sales THEN v_sales_summary ELSE NULL END, v_portfolio_note, 'pending'
  )
  RETURNING id INTO v_app_id;

  -- Notify owner + active moderators
  IF v_agency.owner_user_id IS NOT NULL AND v_agency.owner_user_id <> v_uid THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_agency.owner_user_id,
      'ad_creator_application',
      'ad_creator_application',
      'New Ad Agency Creator Application',
      COALESCE(v_prof.name, 'Creator') || ' applied to join "' || v_agency.name || '" Advertising Team.'
    );
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_agency.owner_user_id,
      v_uid,
      'ad_creator_application',
      'ad_creator_application',
      COALESCE(v_prof.name, 'Creator') || ' submitted a join application for "' || v_agency.name || '".'
    );
  END IF;

  FOR v_mod IN
    SELECT DISTINCT aca.user_id
    FROM public.agency_chat_admins aca
    WHERE aca.agency_id = v_agency.id
      AND COALESCE(aca.is_active, true) = true
      AND aca.revoked_at IS NULL
      AND aca.user_id <> v_uid
      AND aca.user_id IS DISTINCT FROM v_agency.owner_user_id
  LOOP
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_mod.user_id,
      v_uid,
      'ad_creator_application',
      'ad_creator_application',
      COALESCE(v_prof.name, 'Creator') || ' submitted a join application for "' || v_agency.name || '".'
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'application_id', v_app_id, 'agency_name', v_agency.name);
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_ad_agency_creator_applications(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated', 'items', '[]'::jsonb);
  END IF;

  IF NOT famo_private.is_ad_agency_manager(p_agency_id, v_uid) AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized', 'items', '[]'::jsonb);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'items', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', app.id,
          'agency_id', app.agency_id,
          'desired_role', app.desired_role,
          'has_creative_space', app.has_creative_space,
          'business_page_id', app.business_page_id,
          'creative_space_name', app.creative_space_name,
          'has_digital_store', app.has_digital_store,
          'space_approval_status', app.space_approval_status,
          'other_agency_name', app.other_agency_name,
          'has_previous_sales', app.has_previous_sales,
          'previous_sales_summary', app.previous_sales_summary,
          'portfolio_note', app.portfolio_note,
          'status', app.status,
          'reviewer_note', app.reviewer_note,
          'created_at', app.created_at,
          'reviewed_at', app.reviewed_at,
          'applicant', jsonb_build_object('id', ap.id, 'profile_id', ap.profile_id, 'name', ap.name, 'avatar_url', ap.avatar_url),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'digital_seller_status', bp.digital_seller_status) END,
          'referred_by', CASE WHEN rp.id IS NULL THEN NULL ELSE jsonb_build_object('id', rp.id, 'profile_id', rp.profile_id, 'name', rp.name) END
        ) ORDER BY (app.status = 'pending') DESC, app.created_at DESC
      )
      FROM public.ad_agency_creator_applications app
      JOIN public.profiles ap ON ap.id = app.applicant_user_id
      LEFT JOIN public.business_pages bp ON bp.id = app.business_page_id
      LEFT JOIN public.profiles rp ON rp.id = app.referred_by_user_id
      WHERE app.agency_id = p_agency_id
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_ad_agency_creator_application(
  p_application_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_app public.ad_agency_creator_applications%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_app FROM public.ad_agency_creator_applications WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'application_not_found');
  END IF;
  IF v_app.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'application_not_pending');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_app.agency_id;
  IF NOT famo_private.is_ad_agency_manager(v_app.agency_id, v_uid) AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_dec = 'approved' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.ad_agency_team_members tm
      WHERE tm.agency_id = v_app.agency_id AND tm.user_id = v_app.applicant_user_id AND tm.left_at IS NULL
    ) THEN
      INSERT INTO public.ad_agency_team_members (agency_id, user_id, team_role, invited_by, joined_at)
      VALUES (v_app.agency_id, v_app.applicant_user_id, v_app.desired_role, v_uid, now());
    END IF;
  END IF;

  UPDATE public.ad_agency_creator_applications
  SET status = v_dec,
      reviewer_note = v_note,
      reviewed_by = v_uid,
      reviewed_at = now()
  WHERE id = v_app.id;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
  VALUES (
    v_app.applicant_user_id,
    v_uid,
    'ad_creator_application_reviewed',
    'ad_creator_application',
    CASE
      WHEN v_dec = 'approved' THEN 'Your application to join "' || v_agency.name || '" Advertising Team was approved!'
      ELSE 'Your application to join "' || v_agency.name || '" Advertising Team was declined.'
    END
  );

  RETURN jsonb_build_object('success', true, 'status', v_dec, 'application_id', v_app.id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_ad_agency_application_info(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_ad_agency_creator_application(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ad_agency_creator_applications(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_ad_agency_creator_application(uuid, text, text) TO authenticated;

-- =========================================================================
-- 5. Client-initiated direct delegation RPC
-- =========================================================================
CREATE OR REPLACE FUNCTION public.client_authorize_ad_agency(
  p_agency_id uuid,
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
  v_prof public.profiles%rowtype;
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 400), '');
  v_scopes jsonb := jsonb_build_object(
    'manage_campaigns', COALESCE((p_scopes->>'manage_campaigns')::boolean, true),
    'publish_posts', COALESCE((p_scopes->>'publish_posts')::boolean, true),
    'view_analytics', COALESCE((p_scopes->>'view_analytics')::boolean, true)
  );
  v_existing public.ad_agency_delegations%rowtype;
  v_del_id uuid;
  v_token text := replace(gen_random_uuid()::text || substr(gen_random_uuid()::text, 1, 8), '-', '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = p_agency_id
    AND is_active = true
    AND banned_at IS NULL
    AND (
      COALESCE(supports_ad_agency, false) = true
      OR lower(COALESCE(agency_type, '')) IN ('ad_agency', 'hybrid')
    );

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  IF v_agency.owner_user_id = v_uid
     OR EXISTS (
       SELECT 1 FROM public.agency_memberships m
       WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL
     ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'team_member_cannot_be_client');
  END IF;

  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages
    WHERE id = p_business_page_id AND owner_user_id = v_uid AND COALESCE(is_active, true) = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  SELECT * INTO v_existing
  FROM public.ad_agency_delegations
  WHERE agency_id = v_agency.id
    AND client_user_id = v_uid
    AND status IN ('active', 'pending')
  ORDER BY (status = 'active') DESC, created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_existing.status = 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_already_active', 'delegation_id', v_existing.id);
  END IF;

  IF FOUND AND v_existing.status = 'pending' THEN
    UPDATE public.ad_agency_delegations
    SET status = 'active',
        business_page_id = COALESCE(p_business_page_id, business_page_id),
        scopes = v_scopes,
        note = COALESCE(v_note, note),
        accepted_at = now(),
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING id INTO v_del_id;
  ELSE
    INSERT INTO public.ad_agency_delegations (
      agency_id, client_user_id, business_page_id, invite_token, origin,
      status, scopes, invited_by, note, accepted_at, expires_at
    )
    VALUES (
      v_agency.id, v_uid, p_business_page_id, v_token, 'client_direct',
      'active', v_scopes, v_uid, v_note, now(), NULL
    )
    RETURNING id INTO v_del_id;
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;

  IF v_agency.owner_user_id IS NOT NULL AND v_agency.owner_user_id <> v_uid THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_agency.owner_user_id,
      'ad_client_delegated',
      'ad_agency_delegation',
      'New Client Delegated',
      COALESCE(v_prof.name, 'Client #' || COALESCE(v_prof.profile_id::text, '')) ||
        ' authorized "' || v_agency.name || '" to manage promotions.' ||
        CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END
    );

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_agency.owner_user_id,
      v_uid,
      'ad_client_delegated',
      'ad_agency_delegation',
      COALESCE(v_prof.name, 'Client') || ' delegated "' || v_agency.name || '" to manage their promotions.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', v_del_id,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name,
    'status', 'active'
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.client_authorize_ad_agency(uuid, uuid, jsonb, text) TO authenticated;

-- =========================================================================
-- 6. Fix Digital Store activation request notification + backfill + pending counts
-- =========================================================================
CREATE OR REPLACE FUNCTION public.submit_digital_seller_approval_request(
  p_page_id uuid,
  p_channel text,
  p_agency_id uuid DEFAULT NULL::uuid,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_channel text := lower(btrim(COALESCE(p_channel, 'admin')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_agency public.agencies%rowtype;
  v_already_member boolean := false;
  v_mod record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF jsonb_array_length(COALESCE(v_page.creator_portfolio, '[]'::jsonb)) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'portfolio_samples_required');
  END IF;

  IF v_channel NOT IN ('admin', 'ad_agency') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_approval_channel');
  END IF;

  IF v_channel = 'ad_agency' THEN
    IF p_agency_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'agency_required');
    END IF;
    SELECT * INTO v_agency
    FROM public.agencies a
    WHERE a.id = p_agency_id
      AND a.is_active = true
      AND a.banned_at IS NULL
      AND (
        COALESCE(a.supports_ad_agency, false) = true
        OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
      );
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
    END IF;

    v_already_member := famo_private.is_ad_agency_operator(v_agency.id, v_uid);
  END IF;

  UPDATE public.business_pages
  SET digital_seller_status = 'pending',
      digital_seller_channel = v_channel,
      affiliated_agency_id = CASE WHEN v_channel = 'ad_agency' THEN p_agency_id ELSE NULL END,
      digital_seller_requested_at = now(),
      digital_seller_reviewed_at = NULL,
      digital_seller_reviewed_by = NULL,
      digital_seller_note = v_note,
      updated_at = now()
  WHERE id = p_page_id
  RETURNING * INTO v_page;

  IF v_channel = 'ad_agency' AND v_agency.owner_user_id IS NOT NULL THEN
    IF v_agency.owner_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_agency.owner_user_id,
        'digital_seller_request',
        'digital_seller_request',
        'Digital Store Activation Request: ' || v_page.name,
        CASE
          WHEN v_already_member THEN
            'Your team member "' || v_page.name || '" requested Digital Store activation approval for "' || v_agency.name || '".'
          ELSE
            v_page.name || ' submitted their work portfolio and requested Digital Store activation approval via ' || v_agency.name || '.'
        END
      );

      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
      VALUES (
        v_agency.owner_user_id,
        v_uid,
        'digital_seller_request',
        'digital_seller_request',
        'Digital Store Activation Request: "' || v_page.name || '" is awaiting approval in ' || v_agency.name || '.'
      );
    END IF;

    FOR v_mod IN
      SELECT DISTINCT aca.user_id
      FROM public.agency_chat_admins aca
      WHERE aca.agency_id = v_agency.id
        AND COALESCE(aca.is_active, true) = true
        AND aca.revoked_at IS NULL
        AND aca.user_id <> v_uid
        AND aca.user_id IS DISTINCT FROM v_agency.owner_user_id
    LOOP
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
      VALUES (
        v_mod.user_id,
        v_uid,
        'digital_seller_request',
        'digital_seller_request',
        'Digital Store Activation Request: "' || v_page.name || '" is awaiting approval in ' || v_agency.name || '.'
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_digital_seller_request(
  p_page_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
  v_page public.business_pages%rowtype;
  v_is_admin boolean := false;
  v_is_agency_reviewer boolean := false;
  v_agency_name text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false);

  IF v_page.digital_seller_channel = 'ad_agency' AND v_page.affiliated_agency_id IS NOT NULL THEN
    SELECT a.name INTO v_agency_name
    FROM public.agencies a
    WHERE a.id = v_page.affiliated_agency_id
      AND a.is_active = true
      AND a.banned_at IS NULL
      AND famo_private.is_ad_agency_manager(a.id, v_uid);
    v_is_agency_reviewer := FOUND;
  END IF;

  IF NOT v_is_admin AND NOT v_is_agency_reviewer THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_decision = 'approved' THEN
    UPDATE public.business_pages
    SET digital_seller_status = 'approved',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', true),
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;

    IF v_page.owner_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_page.owner_user_id,
        'digital_seller_reviewed',
        'digital_seller_request',
        'Digital Store Approved: ' || v_page.name,
        CASE
          WHEN v_page.digital_seller_channel = 'ad_agency' AND v_agency_name IS NOT NULL
            THEN v_agency_name || ' approved Digital Product Sales on "' || v_page.name || '".'
          ELSE 'Famo Administration approved "' || v_page.name || '" for Digital Product Sales.'
        END
      );
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
      VALUES (
        v_page.owner_user_id,
        v_uid,
        'digital_seller_reviewed',
        'digital_seller_request',
        'Digital Store Approved for "' || v_page.name || '"!'
      );
    END IF;
  ELSIF v_decision = 'rejected' THEN
    UPDATE public.business_pages
    SET digital_seller_status = 'rejected',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', false),
        affiliated_agency_id = CASE WHEN digital_seller_channel = 'ad_agency' THEN NULL ELSE affiliated_agency_id END,
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;

    IF v_page.owner_user_id <> v_uid THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_page.owner_user_id,
        'digital_seller_reviewed',
        'digital_seller_request',
        'Digital Store Request Update: ' || v_page.name,
        COALESCE(v_note, 'Your request for Digital Product Sales was declined. Please update your portfolio samples and resubmit.')
      );
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
      VALUES (
        v_page.owner_user_id,
        v_uid,
        'digital_seller_reviewed',
        'digital_seller_request',
        'Digital Store Request declined for "' || v_page.name || '".'
      );
    END IF;
  ELSE
    UPDATE public.business_pages
    SET digital_seller_status = 'none',
        enabled_modules = COALESCE(enabled_modules, '{}'::jsonb) || jsonb_build_object('digital_store', false),
        affiliated_agency_id = NULL,
        digital_seller_reviewed_at = now(),
        digital_seller_reviewed_by = v_uid,
        digital_seller_note = COALESCE(v_note, digital_seller_note),
        updated_at = now()
    WHERE id = p_page_id
    RETURNING * INTO v_page;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_page));
END;
$function$;

-- Backfill notification for existing pending "High Reach" request
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.business_pages
    WHERE id = '50238554-d7c7-4f15-8298-649da4dc3389'
      AND digital_seller_status = 'pending'
      AND affiliated_agency_id = '5b8220b9-d317-436c-8e27-b28f58cb3310'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.notifications
    WHERE user_id = '5c7b34a9-8e4b-4188-bca5-ab1bbc6b2615'
      AND type = 'digital_seller_request'
      AND message LIKE '%High Reach%'
  ) THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      '5c7b34a9-8e4b-4188-bca5-ab1bbc6b2615',
      '47d9b5d0-0351-4fb9-b83f-e96e83a9f2f9',
      'digital_seller_request',
      'digital_seller_request',
      'Digital Store Activation Request: "High Reach" is awaiting approval in Zenith plus.'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_my_agency_pending_counts(p_agency_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency_id uuid := p_agency_id;
  v_is_manager boolean := false;
  v_store integer := 0;
  v_apps integer := 0;
  v_joins integer := 0;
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
    'join_requests', v_joins,
    'ad_studio_pending', v_store + v_apps,
    'total', v_store + v_apps + v_joins
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_agency_pending_counts(uuid) TO authenticated;

COMMIT;

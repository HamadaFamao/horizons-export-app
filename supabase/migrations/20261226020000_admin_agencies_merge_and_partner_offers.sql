-- =============================================================================
-- Migration: 20261226020000_admin_agencies_merge_and_partner_offers.sql
-- Purpose:
--   1. Fix authorization checks on admin_create_recharge_agent &
--      admin_transfer_family_leader (support super_admin / can_manage_agencies).
--   2. Add transactional agency merge schema (agencies.merged_into_agency_id,
--      agency_merge_logs) and RPC public.admin_merge_agencies(...).
--   3. Add Partner Onboarding Offers & Applications table
--      (public.partner_onboarding_offers) and full RPC lifecycle for all 5
--      intermediary types: creator_management, ad_agency, hybrid,
--      recharge_agent, regional_division.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Fix audited RPC authorization checks
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_recharge_agent(
  p_name text,
  p_owner_profile_id bigint,
  p_country_code text DEFAULT NULL::text,
  p_contact_info text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_user_id uuid;
  v_agent_id bigint;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF NULLIF(btrim(COALESCE(p_name, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'name_required');
  END IF;

  SELECT id INTO v_user_id
  FROM public.profiles
  WHERE profile_id = p_owner_profile_id
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  IF EXISTS (SELECT 1 FROM public.recharge_agents WHERE user_id = v_user_id AND is_active = true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_a_recharge_agent');
  END IF;

  IF EXISTS (SELECT 1 FROM public.recharge_agents WHERE user_id = v_user_id) THEN
    UPDATE public.recharge_agents
    SET name = btrim(p_name),
        profile_id = p_owner_profile_id,
        country_code = NULLIF(upper(btrim(COALESCE(p_country_code, ''))), ''),
        contact_info = NULLIF(btrim(COALESCE(p_contact_info, '')), ''),
        is_active = true,
        updated_at = now()
    WHERE user_id = v_user_id
    RETURNING id INTO v_agent_id;
  ELSE
    INSERT INTO public.recharge_agents (name, user_id, profile_id, country_code, contact_info, is_active)
    VALUES (
      btrim(p_name),
      v_user_id,
      p_owner_profile_id,
      NULLIF(upper(btrim(COALESCE(p_country_code, ''))), ''),
      NULLIF(btrim(COALESCE(p_contact_info, '')), ''),
      true
    )
    RETURNING id INTO v_agent_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'agent_id', v_agent_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_transfer_family_leader(
  p_family_id uuid,
  p_new_leader_profile_id bigint,
  p_expected_owner_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_family public.agencies%rowtype;
  v_leader public.profiles%rowtype;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = v_actor AND staff_role IN ('manager', 'super_admin')
    )
  ) THEN
    RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_family FROM public.agencies WHERE id = p_family_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'family_not_found'; END IF;
  IF v_family.owner_user_id IS DISTINCT FROM p_expected_owner_id THEN
    RAISE EXCEPTION 'family_owner_changed_refresh_required';
  END IF;
  IF NOT v_family.is_active OR v_family.banned_at IS NOT NULL THEN
    RAISE EXCEPTION 'family_not_active';
  END IF;

  SELECT * INTO v_leader FROM public.profiles WHERE profile_id = p_new_leader_profile_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'leader_profile_not_found'; END IF;
  IF EXISTS (SELECT 1 FROM public.agencies WHERE owner_user_id = v_leader.id AND id <> p_family_id AND is_active = true)
    OR EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_leader.id AND agency_id <> p_family_id AND left_at IS NULL)
  THEN
    RAISE EXCEPTION 'leader_already_in_another_family';
  END IF;

  UPDATE public.agencies SET owner_user_id = v_leader.id, updated_at = now() WHERE id = p_family_id;

  INSERT INTO public.agency_memberships (agency_id, user_id, role, left_at)
    VALUES (p_family_id, v_leader.id, 'owner', null)
    ON CONFLICT (agency_id, user_id) DO UPDATE SET
      role = 'owner',
      left_at = null,
      joined_at = CASE WHEN public.agency_memberships.left_at IS NOT NULL THEN now() ELSE public.agency_memberships.joined_at END;

  IF v_family.owner_user_id IS DISTINCT FROM v_leader.id THEN
    UPDATE public.agency_memberships SET role = 'member'
      WHERE agency_id = p_family_id AND user_id = v_family.owner_user_id AND left_at IS NULL;
  END IF;

  UPDATE public.profiles SET is_agent = true WHERE id = v_leader.id;

  RETURN jsonb_build_object(
    'family_id', p_family_id,
    'owner_user_id', v_leader.id,
    'owner', jsonb_build_object('id', v_leader.id, 'name', v_leader.name, 'profile_id', v_leader.profile_id)
  );
END;
$function$;

-- -----------------------------------------------------------------------------
-- 2. Agency Merge schema + audit logs + transactional RPC
-- -----------------------------------------------------------------------------
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS merged_into_agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS merged_at timestamptz,
  ADD COLUMN IF NOT EXISTS merged_by uuid;

CREATE TABLE IF NOT EXISTS public.agency_merge_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  source_agency_name text NOT NULL,
  source_agency_type text NOT NULL,
  target_agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  target_agency_name text NOT NULL,
  target_agency_type_before text NOT NULL,
  target_agency_type_after text NOT NULL,
  merged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text,
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agency_merge_logs_created_at ON public.agency_merge_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agency_merge_logs_target ON public.agency_merge_logs (target_agency_id);

ALTER TABLE public.agency_merge_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agency_merge_logs_staff_select ON public.agency_merge_logs;
CREATE POLICY agency_merge_logs_staff_select
  ON public.agency_merge_logs
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

CREATE OR REPLACE FUNCTION public.admin_merge_agencies(
  p_source_agency_id uuid,
  p_target_agency_id uuid,
  p_upgrade_to_hybrid boolean DEFAULT true,
  p_include_source_owner_as_member boolean DEFAULT true,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_source public.agencies%ROWTYPE;
  v_target public.agencies%ROWTYPE;
  v_new_type text;
  v_member record;
  v_del record;
  v_members_transferred int := 0;
  v_delegations_transferred int := 0;
  v_referrals_transferred int := 0;
  v_promo_cards_transferred int := 0;
  v_join_requests_transferred int := 0;
  v_invites_transferred int := 0;
  v_stats jsonb;
  v_merge_log_id uuid;
  v_clean_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_now timestamptz := now();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_source_agency_id IS NULL OR p_target_agency_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'source_and_target_required');
  END IF;

  IF p_source_agency_id = p_target_agency_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_merge_same_agency');
  END IF;

  -- Lock in deterministic UUID order to prevent deadlocks
  PERFORM 1
  FROM public.agencies
  WHERE id IN (p_source_agency_id, p_target_agency_id)
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_source FROM public.agencies WHERE id = p_source_agency_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'source_agency_not_found');
  END IF;

  SELECT * INTO v_target FROM public.agencies WHERE id = p_target_agency_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_agency_not_found');
  END IF;

  IF v_source.merged_into_agency_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'source_already_merged');
  END IF;

  IF NOT v_target.is_active OR v_target.banned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_agency_not_active');
  END IF;

  -- 1. Transfer active memberships
  FOR v_member IN
    SELECT *
    FROM public.agency_memberships
    WHERE agency_id = p_source_agency_id
      AND left_at IS NULL
  LOOP
    -- Always close source membership cleanly respecting chk_membership_window
    UPDATE public.agency_memberships
    SET left_at = GREATEST(v_now, joined_at + interval '1 millisecond')
    WHERE id = v_member.id;

    IF v_member.user_id = v_source.owner_user_id AND NOT COALESCE(p_include_source_owner_as_member, true) THEN
      CONTINUE;
    END IF;

    IF v_member.user_id = v_target.owner_user_id THEN
      -- Ensure target owner remains active owner
      INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method, joined_at, left_at)
      VALUES (p_target_agency_id, v_member.user_id, 'owner', 'self', v_now, NULL)
      ON CONFLICT (agency_id, user_id) DO UPDATE SET
        role = 'owner',
        left_at = NULL,
        carried_over_gems = COALESCE(public.agency_memberships.carried_over_gems, 0) + COALESCE(v_member.carried_over_gems, 0);
      CONTINUE;
    END IF;

    INSERT INTO public.agency_memberships (
      agency_id, user_id, role, withdrawal_method, withdrawal_note,
      gems_at_join, carried_over_gems, joined_at, left_at
    )
    VALUES (
      p_target_agency_id,
      v_member.user_id,
      'member',
      COALESCE(v_member.withdrawal_method, 'agent'),
      v_member.withdrawal_note,
      COALESCE(v_member.gems_at_join, 0),
      COALESCE(v_member.carried_over_gems, 0),
      v_now,
      NULL
    )
    ON CONFLICT (agency_id, user_id) DO UPDATE SET
      role = CASE WHEN public.agency_memberships.role = 'owner' THEN 'owner' ELSE 'member' END,
      left_at = NULL,
      joined_at = CASE WHEN public.agency_memberships.left_at IS NOT NULL THEN v_now ELSE public.agency_memberships.joined_at END,
      carried_over_gems = COALESCE(public.agency_memberships.carried_over_gems, 0) + COALESCE(v_member.carried_over_gems, 0);

    v_members_transferred := v_members_transferred + 1;
  END LOOP;

  -- 2. Transfer pending/active ad_agency_delegations (dedupe against target)
  FOR v_del IN
    SELECT *
    FROM public.ad_agency_delegations
    WHERE agency_id = p_source_agency_id
      AND status IN ('pending', 'active')
  LOOP
    IF EXISTS (
      SELECT 1
      FROM public.ad_agency_delegations d
      WHERE d.agency_id = p_target_agency_id
        AND d.client_user_id IS NOT DISTINCT FROM v_del.client_user_id
        AND d.business_page_id IS NOT DISTINCT FROM v_del.business_page_id
        AND d.status IN ('pending', 'active')
    ) THEN
      UPDATE public.ad_agency_delegations
      SET status = 'revoked',
          revoked_at = v_now,
          revoked_by = v_actor,
          note = COALESCE(NULLIF(note, ''), '') || ' [Revoked duplicate during agency merge]',
          updated_at = v_now
      WHERE id = v_del.id;
    ELSE
      UPDATE public.ad_agency_delegations
      SET agency_id = p_target_agency_id,
          updated_at = v_now
      WHERE id = v_del.id;
      v_delegations_transferred := v_delegations_transferred + 1;
    END IF;
  END LOOP;

  -- 3. Transfer active delegated_promo_cards
  IF to_regclass('public.delegated_promo_cards') IS NOT NULL THEN
    UPDATE public.delegated_promo_cards
    SET agency_id = p_target_agency_id,
        updated_at = v_now
    WHERE agency_id = p_source_agency_id
      AND status = 'active';
    GET DIAGNOSTICS v_promo_cards_transferred = ROW_COUNT;
  END IF;

  -- 4. Transfer active agency_referrals
  UPDATE public.agency_referrals
  SET agency_id = p_target_agency_id,
      agent_user_id = v_target.owner_user_id
  WHERE agency_id = p_source_agency_id
    AND is_active = true;
  GET DIAGNOSTICS v_referrals_transferred = ROW_COUNT;

  -- 5. Transfer pending join requests (skip users already active in target)
  UPDATE public.agency_join_requests r
  SET agency_id = p_target_agency_id
  WHERE r.agency_id = p_source_agency_id
    AND r.status = 'pending'
    AND NOT EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_target_agency_id AND m.user_id = r.requester_user_id AND m.left_at IS NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.agency_join_requests r2
      WHERE r2.agency_id = p_target_agency_id AND r2.requester_user_id = r.requester_user_id AND r2.status = 'pending'
    );
  GET DIAGNOSTICS v_join_requests_transferred = ROW_COUNT;

  UPDATE public.agency_join_requests
  SET status = 'cancelled', decided_at = v_now, decided_by = v_actor, note = 'Cancelled during agency merge'
  WHERE agency_id = p_source_agency_id AND status = 'pending';

  -- 6. Transfer pending agency invites
  UPDATE public.agency_invites i
  SET agency_id = p_target_agency_id,
      updated_at = v_now
  WHERE i.agency_id = p_source_agency_id
    AND i.status = 'pending'
    AND NOT EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_target_agency_id AND m.user_id = i.invited_user_id AND m.left_at IS NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.agency_invites i2
      WHERE i2.agency_id = p_target_agency_id AND i2.invited_user_id = i.invited_user_id AND i2.status = 'pending'
    );
  GET DIAGNOSTICS v_invites_transferred = ROW_COUNT;

  UPDATE public.agency_invites
  SET status = 'cancelled', updated_at = v_now
  WHERE agency_id = p_source_agency_id AND status = 'pending';

  -- 7. Upgrade target track to hybrid if merging complementary tracks
  v_new_type := v_target.agency_type;
  IF COALESCE(p_upgrade_to_hybrid, true) AND (
    v_source.agency_type IS DISTINCT FROM v_target.agency_type
    OR v_source.agency_type = 'hybrid'
    OR v_target.agency_type = 'hybrid'
  ) THEN
    v_new_type := 'hybrid';
  END IF;

  UPDATE public.agencies
  SET agency_type = v_new_type,
      supports_creator_management = (v_new_type IN ('creator_management', 'hybrid')),
      supports_ad_agency = (v_new_type IN ('ad_agency', 'hybrid')),
      division_id = COALESCE(division_id, v_source.division_id),
      updated_at = v_now
  WHERE id = p_target_agency_id;

  -- 8. Archive source agency cleanly
  UPDATE public.agencies
  SET is_active = false,
      merged_into_agency_id = p_target_agency_id,
      merged_at = v_now,
      merged_by = v_actor,
      banned_at = COALESCE(banned_at, v_now),
      banned_by = COALESCE(banned_by, v_actor),
      ban_reason = btrim(
        concat(
          'Merged into ', v_target.name,
          CASE WHEN v_clean_reason IS NOT NULL THEN ' — ' || v_clean_reason ELSE '' END
        )
      ),
      updated_at = v_now
  WHERE id = p_source_agency_id;

  v_stats := jsonb_build_object(
    'members_transferred', v_members_transferred,
    'delegations_transferred', v_delegations_transferred,
    'promo_cards_transferred', v_promo_cards_transferred,
    'referrals_transferred', v_referrals_transferred,
    'join_requests_transferred', v_join_requests_transferred,
    'invites_transferred', v_invites_transferred
  );

  INSERT INTO public.agency_merge_logs (
    source_agency_id, source_agency_name, source_agency_type,
    target_agency_id, target_agency_name,
    target_agency_type_before, target_agency_type_after,
    merged_by, reason, stats
  )
  VALUES (
    v_source.id, v_source.name, v_source.agency_type,
    v_target.id, v_target.name,
    v_target.agency_type, v_new_type,
    v_actor, v_clean_reason, v_stats
  )
  RETURNING id INTO v_merge_log_id;

  -- 9. Notify both owners
  IF v_target.owner_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_target.owner_user_id,
      v_actor,
      'agency_merged',
      'agency',
      format(
        'Agency "%s" has been merged into your agency "%s" (%s members, %s delegations transferred).',
        v_source.name, v_target.name, v_members_transferred, v_delegations_transferred
      ),
      false
    );
  END IF;

  IF v_source.owner_user_id IS NOT NULL AND v_source.owner_user_id IS DISTINCT FROM v_target.owner_user_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_source.owner_user_id,
      v_actor,
      'agency_merged',
      'agency',
      format(
        'Your agency "%s" has been merged into "%s" by administration.',
        v_source.name, v_target.name
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'merge_log_id', v_merge_log_id,
    'source_agency_id', v_source.id,
    'source_name', v_source.name,
    'target_agency_id', v_target.id,
    'target_name', v_target.name,
    'target_agency_type', v_new_type,
    'stats', v_stats
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_merge_agencies(uuid, uuid, boolean, boolean, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Partner Onboarding Offers & Applications (all 5 intermediary types)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_onboarding_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(18), 'hex'),
  partner_type text NOT NULL CHECK (
    partner_type IN ('creator_management', 'ad_agency', 'hybrid', 'recharge_agent', 'regional_division')
  ),
  recipient_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_profile_id bigint,
  recipient_name text,
  sent_by uuid NOT NULL REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'sent' CHECK (
    status IN ('sent', 'viewed', 'submitted', 'approved', 'rejected', 'cancelled', 'expired')
  ),
  offer_title text,
  offer_language text NOT NULL DEFAULT 'ar' CHECK (offer_language IN ('ar', 'en', 'both')),
  custom_terms jsonb NOT NULL DEFAULT '{}'::jsonb,
  policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  applicant_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  document_paths jsonb NOT NULL DEFAULT '[]'::jsonb,
  dm_thread_id uuid,
  dm_message_id bigint,
  system_message_id uuid,
  viewed_at timestamptz,
  submitted_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  admin_note text,
  provisioned_entity_type text,
  provisioned_entity_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_offers_token ON public.partner_onboarding_offers (token);
CREATE INDEX IF NOT EXISTS idx_partner_offers_status_created ON public.partner_onboarding_offers (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_offers_recipient ON public.partner_onboarding_offers (recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_partner_offers_type ON public.partner_onboarding_offers (partner_type);

ALTER TABLE public.partner_onboarding_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS partner_offers_select_policy ON public.partner_onboarding_offers;
CREATE POLICY partner_offers_select_policy
  ON public.partner_onboarding_offers
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
    OR recipient_user_id = auth.uid()
  );

-- Internal helper to deliver an official single-recipient FAMO System message + notification
CREATE OR REPLACE FUNCTION public._deliver_partner_offer_system_notice(
  p_actor uuid,
  p_recipient_user_id uuid,
  p_title text,
  p_content text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_msg_id uuid;
BEGIN
  IF p_recipient_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.admin_messages (
    created_by, title, content, message_type, delivery_method,
    send_type, status, sent_at, total_recipients, request_id, segments, push_status
  )
  VALUES (
    p_actor,
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Partner Offer'), 200),
    p_content,
    ARRAY['official']::text[],
    ARRAY['in_app']::text[],
    'immediate',
    'sent',
    now(),
    1,
    gen_random_uuid(),
    ARRAY['direct_partner_offer']::text[],
    'not_requested'
  )
  RETURNING id INTO v_msg_id;

  INSERT INTO public.message_recipients (message_id, user_id, recipient_segment, is_read)
  VALUES (v_msg_id, p_recipient_user_id, 'direct_partner_offer', false);

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    p_recipient_user_id,
    p_actor,
    'partner_offer',
    'partner_offer',
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Partner Offer') || ' — ' || p_content, 480),
    false
  );

  RETURN v_msg_id;
EXCEPTION WHEN OTHERS THEN
  -- Never fail the main offer creation/review flow if system inbox schema differs
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public._deliver_partner_offer_system_notice(uuid, uuid, text, text) FROM PUBLIC;

-- RPC 1: Admin create partner offer + send DM + System Message + Notification
CREATE OR REPLACE FUNCTION public.admin_create_partner_offer(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_partner_type text := lower(btrim(COALESCE(p_payload->>'partner_type', '')));
  v_recipient_user_id uuid := NULL;
  v_recipient_profile_id bigint := NULL;
  v_recipient_name text := NULL;
  v_offer_title text := NULLIF(btrim(COALESCE(p_payload->>'offer_title', '')), '');
  v_offer_lang text := lower(btrim(COALESCE(p_payload->>'offer_language', 'ar')));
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

  -- Resolve optional recipient by user_id or profile_id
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

  -- Snapshot live config & payout tiers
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

  v_token := encode(gen_random_bytes(18), 'hex');
  v_invite_url := 'https://getfamo.com/partner-offer/' || v_token;

  IF v_offer_title IS NULL THEN
    v_offer_title := CASE
      WHEN v_offer_lang = 'ar' THEN
        CASE v_partner_type
          WHEN 'creator_management' THEN 'عرض شراكة رسمية — وكالة إدارة مبدعين وعائلة'
          WHEN 'ad_agency' THEN 'عرض شراكة رسمية — وكالة إعلانات معتمدة'
          WHEN 'hybrid' THEN 'عرض شراكة رسمية — وكالة هجينة متكاملة (مبدعين + إعلانات)'
          WHEN 'recharge_agent' THEN 'عرض شراكة رسمية — وكيل شحن عملات معتمد'
          WHEN 'regional_division' THEN 'عرض شراكة رسمية — إدارة إقليمية فرعية'
        END
      ELSE
        CASE v_partner_type
          WHEN 'creator_management' THEN 'Official Partner Offer — Creator Management & Family Agency'
          WHEN 'ad_agency' THEN 'Official Partner Offer — Certified Advertising Agency'
          WHEN 'hybrid' THEN 'Official Partner Offer — Hybrid Full-Service Agency'
          WHEN 'recharge_agent' THEN 'Official Partner Offer — Official Recharge Agency'
          WHEN 'regional_division' THEN 'Official Partner Offer — Regional Sub-Administration'
        END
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

  -- Build invite message body (always ensure exact invite_url is included)
  IF v_dm_body IS NOT NULL THEN
    IF position(v_invite_url IN v_dm_body) = 0 THEN
      v_final_msg := v_dm_body || E'\n\n' || v_invite_url;
    ELSE
      v_final_msg := v_dm_body;
    END IF;
  ELSE
    IF v_offer_lang = 'ar' THEN
      v_final_msg := format(
        E'مرحباً %s،\n\nيسر إدارة منصة فامو (FAMO) إرسال %s.\nيمكنك الاطلاع على كامل السياسات والشروط ونسب العمولات المعتمدة، ثم تعبئة نموذج البيانات وإرفاق مستندات التوثيق وإعادة إرساله للمراجعة والاعتماد عبر الرابط الخاص التالي:\n\n%s\n\nصالح لمدة %s يوماً.',
        COALESCE(v_recipient_name, 'شريكنا العزيز'),
        v_offer_title,
        v_invite_url,
        v_expires_days
      );
    ELSE
      v_final_msg := format(
        E'Hello %s,\n\nFAMO Administration is pleased to send you an %s.\nPlease review the full policies, terms, and commission structure, then complete the onboarding form with your verification documents and submit it for review via your private link:\n\n%s\n\nValid for %s days.',
        COALESCE(v_recipient_name, 'Partner'),
        v_offer_title,
        v_invite_url,
        v_expires_days
      );
    END IF;
  END IF;

  IF v_recipient_user_id IS NOT NULL AND v_send_dm THEN
    -- 1. Deliver Official FAMO System Message + Notification
    v_sys_msg_id := public._deliver_partner_offer_system_notice(
      v_actor, v_recipient_user_id, v_offer_title, v_final_msg
    );
    v_sys_sent := v_sys_msg_id IS NOT NULL;

    -- 2. Deliver direct Private Message (DM) when actor != recipient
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
        -- e.g. recipient has Do Not Disturb active; system inbox & link remain delivered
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

-- RPC 2: Load offer details by private token (applicant or admin preview)
CREATE OR REPLACE FUNCTION public.get_partner_offer_by_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_is_admin boolean := false;
  v_live_config jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_recipient_profile jsonb := NULL;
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

  IF NOT v_is_admin AND v_offer.recipient_user_id IS NOT NULL AND v_offer.recipient_user_id <> v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  -- Expire if past deadline while unsubmitted
  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers
    SET status = 'expired', updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;
  END IF;

  -- Mark viewed on first open by recipient
  IF v_offer.status = 'sent' AND (NOT v_is_admin OR v_offer.recipient_user_id = v_actor) THEN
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

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'is_admin_preview', v_is_admin,
    'live_config', COALESCE(v_offer.policy_snapshot->'live_config', v_live_config, '{}'::jsonb),
    'payout_tiers', COALESCE(v_offer.policy_snapshot->'payout_tiers', v_tiers, '[]'::jsonb),
    'recipient_profile', v_recipient_profile
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_partner_offer_by_token(text) TO authenticated;

-- RPC 3: Applicant submits completed onboarding form + verification docs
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

  IF v_offer.recipient_user_id IS NOT NULL AND v_offer.recipient_user_id <> v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  IF v_offer.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_cancelled');
  END IF;

  IF v_offer.status = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_already_approved');
  END IF;

  IF v_offer.status IN ('sent', 'viewed') AND v_offer.expires_at < now() THEN
    UPDATE public.partner_onboarding_offers
    SET status = 'expired', updated_at = now()
    WHERE id = v_offer.id;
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
     OR jsonb_array_length(COALESCE(p_document_paths, '[]'::jsonb)) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'documents_required');
  END IF;

  SELECT id, profile_id, name INTO v_profile
  FROM public.profiles
  WHERE id = v_actor
  LIMIT 1;

  UPDATE public.partner_onboarding_offers
  SET recipient_user_id = COALESCE(recipient_user_id, v_actor),
      recipient_profile_id = COALESCE(recipient_profile_id, v_profile.profile_id),
      recipient_name = COALESCE(recipient_name, v_profile.name),
      applicant_data = COALESCE(p_applicant_data, '{}'::jsonb) || jsonb_build_object('terms_accepted_at', now()),
      document_paths = COALESCE(p_document_paths, '[]'::jsonb),
      status = 'submitted',
      submitted_at = now(),
      admin_note = NULL,
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  -- Alert the admin who issued the offer
  IF v_offer.sent_by IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_offer.sent_by,
      v_actor,
      'partner_offer_submitted',
      'partner_offer',
      format(
        'New partner application submitted: %s (%s) — %s',
        v_entity_name, v_offer.partner_type, v_full_name
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'offer', to_jsonb(v_offer));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_partner_offer_application(text, jsonb, jsonb) TO authenticated;

-- RPC 4: Admin list partner offers & applications
CREATE OR REPLACE FUNCTION public.admin_list_partner_offers(
  p_status text DEFAULT 'all',
  p_partner_type text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY
    CASE WHEN item->>'status' = 'submitted' THEN 0 ELSE 1 END,
    (item->>'created_at') DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT to_jsonb(o) || jsonb_build_object(
      'recipient_profile', CASE WHEN rp.id IS NOT NULL THEN jsonb_build_object(
        'id', rp.id, 'name', rp.name, 'profile_id', rp.profile_id, 'avatar_url', rp.avatar_url
      ) ELSE NULL END,
      'sender_profile', CASE WHEN sp.id IS NOT NULL THEN jsonb_build_object(
        'id', sp.id, 'name', sp.name, 'profile_id', sp.profile_id
      ) ELSE NULL END,
      'reviewer_profile', CASE WHEN rev.id IS NOT NULL THEN jsonb_build_object(
        'id', rev.id, 'name', rev.name, 'profile_id', rev.profile_id
      ) ELSE NULL END,
      'invite_url', 'https://getfamo.com/partner-offer/' || o.token
    ) AS item
    FROM public.partner_onboarding_offers o
    LEFT JOIN public.v_user_profile_public rp ON rp.id = o.recipient_user_id
    LEFT JOIN public.v_user_profile_public sp ON sp.id = o.sent_by
    LEFT JOIN public.v_user_profile_public rev ON rev.id = o.reviewed_by
    WHERE (
      COALESCE(p_status, 'all') = 'all'
      OR (p_status = 'open' AND o.status IN ('sent', 'viewed'))
      OR o.status = p_status
    )
    AND (
      COALESCE(p_partner_type, 'all') = 'all'
      OR o.partner_type = p_partner_type
    )
  ) sub;

  RETURN v_rows;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_partner_offers(text, text) TO authenticated;

-- RPC 5: Admin review offer (approve with optional auto-provisioning, reject, cancel)
CREATE OR REPLACE FUNCTION public.admin_review_partner_offer(
  p_offer_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL,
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
  v_entity_name text;
  v_country_code text;
  v_phone text;
  v_provisioned_type text := NULL;
  v_provisioned_id text := NULL;
  v_existing_agency public.agencies%ROWTYPE;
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

  SELECT * INTO v_offer
  FROM public.partner_onboarding_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;

  IF v_offer.status = 'approved' AND v_decision = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_approved');
  END IF;

  v_entity_name := COALESCE(
    NULLIF(btrim(COALESCE(v_offer.applicant_data->>'entity_name', '')), ''),
    NULLIF(btrim(COALESCE(v_offer.recipient_name, '')), ''),
    'FAMO Partner'
  );
  v_country_code := NULLIF(upper(btrim(COALESCE(v_offer.applicant_data->>'country_code', ''))), '');
  v_phone := NULLIF(btrim(COALESCE(v_offer.applicant_data->>'phone', '')), '');

  -- Optional Auto-Provisioning on approval
  IF v_decision = 'approved' AND COALESCE(p_auto_provision, true) AND v_offer.recipient_user_id IS NOT NULL THEN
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
            is_active = true,
            updated_at = now()
        WHERE user_id = v_offer.recipient_user_id
        RETURNING id INTO v_agent_id;
      ELSE
        INSERT INTO public.recharge_agents (name, user_id, profile_id, country_code, contact_info, is_active)
        VALUES (v_entity_name, v_offer.recipient_user_id, v_profile_id, v_country_code, v_phone, true)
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

  -- Notify applicant of decision
  IF v_offer.recipient_user_id IS NOT NULL THEN
    IF v_decision = 'approved' THEN
      IF v_offer.offer_language = 'ar' THEN
        v_notice_title := 'تم اعتماد طلب الشراكة في فامو!';
        v_notice_body := format(
          E'مبروك %s! تمت الموافقة على طلب الشراكة (%s).%s',
          v_entity_name,
          v_offer.partner_type,
          CASE WHEN v_note IS NOT NULL THEN E'\nملاحظة الإدارة: ' || v_note ELSE '' END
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
      IF v_offer.offer_language = 'ar' THEN
        v_notice_title := 'مطلوب تعديل بيانات طلب الشراكة';
        v_notice_body := format(
          E'لم يتم اعتماد طلب "%s" حالياً. السبب: %s\nيمكنك تعديل البيانات وإعادة الإرسال عبر الرابط:\nhttps://getfamo.com/partner-offer/%s',
          v_entity_name, v_note, v_offer.token
        );
      ELSE
        v_notice_title := 'Updates Needed on Your Partner Application';
        v_notice_body := format(
          E'Your application for "%s" needs updates before approval. Reason: %s\nYou can update and resubmit via:\nhttps://getfamo.com/partner-offer/%s',
          v_entity_name, v_note, v_offer.token
        );
      END IF;
      PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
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

GRANT EXECUTE ON FUNCTION public.admin_review_partner_offer(uuid, text, text, boolean) TO authenticated;

COMMIT;

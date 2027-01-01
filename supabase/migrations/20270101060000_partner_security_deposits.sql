-- =============================================================================
-- Migration: 20270101060000_partner_security_deposits.sql
-- Purpose:
--   Optional Refundable Partner Security Deposit workflow for ALL 5 partner
--   types (creator_management, ad_agency, hybrid, recharge_agent,
--   regional_division):
--   1. Allow partner_onboarding_offers.status = 'awaiting_deposit' and link
--      security_deposit_id.
--   2. Allow payment_orders.order_kind = 'partner_deposit'.
--   3. Create public.partner_security_deposits ledger table (liability /
--      refundable reserve separated from sales revenue) with RLS + Realtime.
--   4. Extract famo_private.provision_partner_offer_entity(...) encapsulating
--      new provisioning & in-place upgrade/merge activation.
--   5. Update public.admin_review_partner_offer(...) with optional deposit
--      parameters (p_require_deposit, p_deposit_amount_usd, p_deposit_due_days,
--      p_deposit_note).
--   6. Add service_role-only public.service_fulfill_partner_deposit_order(...)
--      which marks deposit 'held' and IMMEDIATELY activates the partner entity.
--   7. Add partner RPCs: submit_partner_deposit_bank_proof,
--      get_my_partner_security_deposits.
--   8. Add HQ Admin RPCs: admin_list_partner_deposits,
--      admin_manage_partner_deposit (waive_and_activate, confirm_bank_payment,
--      update_terms, mark_refunded, mark_forfeited).
--   9. Extend get_partner_offer_by_token & admin_list_partner_offers to include
--      security_deposit summary (+ bank instructions on token view).
-- Language rule: Canonical English only in SQL (zero Arabic characters).
-- Notification rule: Always use type = 'system_notice'.
-- =============================================================================

BEGIN;

-- 1. Extend partner_onboarding_offers & payment_orders constraints
ALTER TABLE public.partner_onboarding_offers
  ADD COLUMN IF NOT EXISTS security_deposit_id uuid NULL;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.partner_onboarding_offers'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
      AND pg_get_constraintdef(oid) ILIKE '%submitted%'
  LOOP
    EXECUTE format('ALTER TABLE public.partner_onboarding_offers DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.partner_onboarding_offers
  ADD CONSTRAINT partner_onboarding_offers_status_check
  CHECK (status IN ('sent', 'viewed', 'submitted', 'awaiting_deposit', 'approved', 'rejected', 'cancelled', 'expired'));

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.payment_orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%order_kind%'
  LOOP
    EXECUTE format('ALTER TABLE public.payment_orders DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.payment_orders
  ADD CONSTRAINT payment_orders_order_kind_check
  CHECK (order_kind IN ('coin_pack', 'vip_plan', 'store_item', 'agent_package', 'partner_deposit'));

-- 2. Create partner_security_deposits ledger table
CREATE TABLE IF NOT EXISTS public.partner_security_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text UNIQUE NOT NULL,
  offer_id uuid NOT NULL REFERENCES public.partner_onboarding_offers(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id bigint NULL,
  partner_type text NOT NULL CHECK (
    partner_type IN ('creator_management', 'ad_agency', 'hybrid', 'recharge_agent', 'regional_division')
  ),
  entity_name text NOT NULL,
  entity_type text NULL,
  entity_id text NULL,
  net_deposit_usd numeric(12,2) NOT NULL CHECK (net_deposit_usd >= 10 AND net_deposit_usd <= 50000),
  fee_usd numeric(12,2) NOT NULL DEFAULT 0 CHECK (fee_usd >= 0),
  gross_paid_usd numeric(12,2) NULL CHECK (gross_paid_usd IS NULL OR gross_paid_usd >= 0),
  currency text NOT NULL DEFAULT 'USD',
  payment_method text NULL,
  payment_order_id uuid NULL REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  provider_capture_id text NULL,
  bank_proof_path text NULL,
  bank_transfer_reference text NULL,
  bank_proof_submitted_at timestamptz NULL,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (
    status IN ('awaiting_payment', 'proof_submitted', 'held', 'waived', 'refunded', 'forfeited', 'cancelled')
  ),
  due_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  paid_at timestamptz NULL,
  waived_at timestamptz NULL,
  waived_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  waive_reason text NULL,
  refunded_at timestamptz NULL,
  refunded_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  refund_reference text NULL,
  refund_amount_usd numeric(12,2) NULL,
  forfeited_at timestamptz NULL,
  forfeited_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  forfeit_reason text NULL,
  admin_note text NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_security_deposits_offer ON public.partner_security_deposits (offer_id);
CREATE INDEX IF NOT EXISTS idx_partner_security_deposits_user ON public.partner_security_deposits (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_security_deposits_status ON public.partner_security_deposits (status, created_at DESC);

ALTER TABLE public.partner_security_deposits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "partner_security_deposits_select_own_or_admin" ON public.partner_security_deposits;
CREATE POLICY "partner_security_deposits_select_own_or_admin"
  ON public.partner_security_deposits FOR SELECT
  USING (
    user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

-- Enable Realtime for live HQ Admin badge updates on bank receipt submissions
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'partner_security_deposits'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.partner_security_deposits;
    END IF;
  END IF;
END $$;

-- 3. Internal helper: provision (or in-place upgrade/merge) a partner offer entity
CREATE OR REPLACE FUNCTION famo_private.provision_partner_offer_entity(
  p_offer_id uuid,
  p_actor uuid,
  p_admin_note text DEFAULT NULL::text,
  p_auto_provision boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_offer public.partner_onboarding_offers%ROWTYPE;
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
  SELECT * INTO v_offer FROM public.partner_onboarding_offers WHERE id = p_offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;

  IF v_offer.status = 'approved' THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_approved', true,
      'offer', to_jsonb(v_offer),
      'provisioned_entity_type', v_offer.provisioned_entity_type,
      'provisioned_entity_id', v_offer.provisioned_entity_id
    );
  END IF;

  v_is_upgrade := COALESCE(v_offer.offer_mode, 'new') = 'upgrade';
  v_entity_name := COALESCE(
    NULLIF(btrim(COALESCE(v_offer.applicant_data->>'entity_name', '')), ''),
    NULLIF(btrim(COALESCE(v_offer.recipient_name, '')), ''),
    'FAMO Partner'
  );
  v_country_code := NULLIF(upper(btrim(COALESCE(v_offer.applicant_data->>'country_code', ''))), '');
  v_phone := NULLIF(btrim(COALESCE(v_offer.applicant_data->>'phone', '')), '');

  IF COALESCE(p_auto_provision, true) AND v_offer.recipient_user_id IS NOT NULL THEN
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
  SET status = 'approved',
      reviewed_by = COALESCE(p_actor, reviewed_by),
      reviewed_at = COALESCE(reviewed_at, now()),
      admin_note = COALESCE(v_note, admin_note),
      provisioned_entity_type = COALESCE(v_provisioned_type, provisioned_entity_type),
      provisioned_entity_id = COALESCE(v_provisioned_id, provisioned_entity_id),
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_provisioned_id IS NOT NULL THEN
    UPDATE public.partner_security_deposits
    SET entity_type = COALESCE(entity_type, v_provisioned_type),
        entity_id = COALESCE(entity_id, v_provisioned_id),
        updated_at = now()
    WHERE offer_id = v_offer.id;
  END IF;

  IF v_offer.recipient_user_id IS NOT NULL THEN
    IF v_is_upgrade THEN
      v_notice_title := 'Your Partner Upgrade / Merge Is Active!';
      v_notice_body := format(
        E'Congratulations! Your upgrade/merge request for %s (+%s) is now approved and active on your existing account.%s\nOpen your dashboard:\nhttps://getfamo.com/profile?space=family-hq',
        v_entity_name,
        v_offer.partner_type,
        CASE WHEN v_note IS NOT NULL THEN E'\nAdmin note: ' || v_note ELSE '' END
      );
    ELSE
      v_notice_title := 'Your FAMO Partner Application Is Approved & Active!';
      v_notice_body := format(
        E'Congratulations! Your partner application for %s (%s) is now approved and active.%s\nOpen your offer & dashboard:\nhttps://getfamo.com/partner-offer/%s',
        v_entity_name,
        v_offer.partner_type,
        CASE WHEN v_note IS NOT NULL THEN E'\nAdmin note: ' || v_note ELSE '' END,
        v_offer.token
      );
    END IF;
    PERFORM public._deliver_partner_offer_system_notice(p_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
  END IF;

  IF v_offer.source_division_id IS NOT NULL THEN
    SELECT director_user_id, name INTO v_src_div_dir, v_src_div_name
    FROM public.regional_divisions WHERE id = v_offer.source_division_id;
    IF v_src_div_dir IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_src_div_dir,
        p_actor,
        'system_notice',
        'partner_offer_reviewed',
        format(
          'Partner "%s" (%s%s) is APPROVED & ACTIVE and linked to "%s".',
          v_entity_name,
          CASE WHEN v_is_upgrade THEN 'upgrade +' ELSE '' END,
          v_offer.partner_type,
          COALESCE(v_src_div_name, 'your division')
        ),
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

REVOKE ALL ON FUNCTION famo_private.provision_partner_offer_entity(uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;

-- 4. Drop old 4-arg admin_review_partner_offer and create 8-arg version
DROP FUNCTION IF EXISTS public.admin_review_partner_offer(uuid, text, text, boolean);

CREATE OR REPLACE FUNCTION public.admin_review_partner_offer(
  p_offer_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL::text,
  p_auto_provision boolean DEFAULT true,
  p_require_deposit boolean DEFAULT false,
  p_deposit_amount_usd numeric DEFAULT NULL::numeric,
  p_deposit_due_days integer DEFAULT 14,
  p_deposit_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(btrim(COALESCE(p_admin_note, '')), '');
  v_dep_note text := NULLIF(btrim(COALESCE(p_deposit_note, '')), '');
  v_dep_amount numeric(12,2);
  v_due_days integer := LEAST(GREATEST(COALESCE(p_deposit_due_days, 14), 1), 90);
  v_ref_code text;
  v_deposit public.partner_security_deposits%ROWTYPE;
  v_entity_name text;
  v_profile_id bigint;
  v_notice_title text;
  v_notice_body text;
  v_thread_id uuid := NULL;
  v_user_a uuid;
  v_user_b uuid;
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

  v_entity_name := COALESCE(
    NULLIF(btrim(COALESCE(v_offer.applicant_data->>'entity_name', '')), ''),
    NULLIF(btrim(COALESCE(v_offer.recipient_name, '')), ''),
    'FAMO Partner'
  );

  -- Branch A: Preliminary Approval requiring a Refundable Security Deposit
  IF v_decision = 'approved' AND COALESCE(p_require_deposit, false) THEN
    IF v_offer.recipient_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recipient_required');
    END IF;
    v_dep_amount := round(COALESCE(p_deposit_amount_usd, 0)::numeric, 2);
    IF v_dep_amount < 10 OR v_dep_amount > 50000 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_amount');
    END IF;

    SELECT profile_id INTO v_profile_id FROM public.profiles WHERE id = v_offer.recipient_user_id LIMIT 1;

    -- Cancel any stale unpaid deposits on this offer
    UPDATE public.partner_security_deposits
    SET status = 'cancelled', updated_at = now()
    WHERE offer_id = v_offer.id AND status IN ('awaiting_payment', 'proof_submitted');

    v_ref_code := 'DEP-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8));

    INSERT INTO public.partner_security_deposits (
      reference_code, offer_id, user_id, profile_id, partner_type,
      entity_name, net_deposit_usd, currency, status, due_at,
      admin_note, created_by
    )
    VALUES (
      v_ref_code, v_offer.id, v_offer.recipient_user_id, v_profile_id, v_offer.partner_type,
      v_entity_name, v_dep_amount, 'USD', 'awaiting_payment',
      now() + make_interval(days => v_due_days),
      COALESCE(v_dep_note, v_note), v_actor
    )
    RETURNING * INTO v_deposit;

    UPDATE public.partner_onboarding_offers
    SET status = 'awaiting_deposit',
        security_deposit_id = v_deposit.id,
        reviewed_by = v_actor,
        reviewed_at = now(),
        admin_note = COALESCE(v_note, v_dep_note, admin_note),
        updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;

    v_notice_title := 'Preliminary Approval - Refundable Security Deposit Required';
    v_notice_body := format(
      E'Congratulations! Your application for "%s" (%s) has been reviewed and APPROVED by HQ Administration.\n\nTo activate your partnership automatically, please pay the refundable security deposit:\n- Net Deposit Amount: $%s USD (held in a dedicated restricted bank reserve & refundable upon closure without violations)\n- Reference Code: %s\n- Payment Deadline: %s days\n%s\nComplete payment online (Stripe / PayPal / Vipps) or upload a Bank Transfer receipt here:\nhttps://getfamo.com/partner-offer/%s',
      v_entity_name,
      v_offer.partner_type,
      to_char(v_dep_amount, 'FM999999990.00'),
      v_ref_code,
      v_due_days,
      CASE WHEN v_dep_note IS NOT NULL THEN '- Note: ' || v_dep_note || E'\n' ELSE '' END,
      v_offer.token
    );

    PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);

    -- Also send a direct DM copy
    IF v_actor IS DISTINCT FROM v_offer.recipient_user_id THEN
      BEGIN
        v_user_a := LEAST(v_actor, v_offer.recipient_user_id);
        v_user_b := GREATEST(v_actor, v_offer.recipient_user_id);
        SELECT id INTO v_thread_id FROM public.threads WHERE user_a = v_user_a AND user_b = v_user_b LIMIT 1;
        IF v_thread_id IS NULL THEN
          INSERT INTO public.threads (user_a, user_b, request_status)
          VALUES (v_user_a, v_user_b, 'accepted')
          RETURNING id INTO v_thread_id;
        END IF;
        INSERT INTO public.messages (thread_id, sender_id, body)
        VALUES (v_thread_id, v_actor, v_notice_body);
      EXCEPTION WHEN OTHERS THEN
        -- Non-blocking DM delivery
        NULL;
      END;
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
          format(
            'Partner "%s" (%s) was preliminarily APPROVED pending a refundable security deposit of $%s USD (%s).',
            v_entity_name, v_offer.partner_type, to_char(v_dep_amount, 'FM999999990.00'), v_ref_code
          ),
          false
        );
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'awaiting_deposit', true,
      'offer', to_jsonb(v_offer),
      'deposit', to_jsonb(v_deposit)
    );
  END IF;

  -- Branch B: Immediate approval without deposit
  IF v_decision = 'approved' THEN
    RETURN famo_private.provision_partner_offer_entity(v_offer.id, v_actor, v_note, p_auto_provision);
  END IF;

  -- Branch C: Reject or Cancel (also cancel any open deposit request)
  UPDATE public.partner_security_deposits
  SET status = 'cancelled', updated_at = now()
  WHERE offer_id = v_offer.id AND status IN ('awaiting_payment', 'proof_submitted');

  UPDATE public.partner_onboarding_offers
  SET status = v_decision,
      reviewed_by = v_actor,
      reviewed_at = now(),
      admin_note = v_note,
      updated_at = now()
  WHERE id = v_offer.id
  RETURNING * INTO v_offer;

  IF v_offer.recipient_user_id IS NOT NULL AND v_decision = 'rejected' THEN
    v_notice_title := 'Updates Needed on Your Partner Application';
    v_notice_body := format(
      E'Your application for "%s" needs updates before approval. Reason: %s\nYou can update and resubmit via:\nhttps://getfamo.com/partner-offer/%s',
      v_entity_name, v_note, v_offer.token
    );
    PERFORM public._deliver_partner_offer_system_notice(v_actor, v_offer.recipient_user_id, v_notice_title, v_notice_body);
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
    'provisioned_entity_type', NULL,
    'provisioned_entity_id', NULL
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_review_partner_offer(uuid, text, text, boolean, boolean, numeric, integer, text) TO authenticated;

-- 5. Service-role-only fulfillment RPC for gateway-paid partner security deposits
CREATE OR REPLACE FUNCTION public.service_fulfill_partner_deposit_order(
  p_order_id uuid,
  p_provider text,
  p_provider_order_id text,
  p_provider_capture_id text,
  p_captured_amount numeric,
  p_captured_currency text,
  p_raw_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_dep public.partner_security_deposits%ROWTYPE;
  v_clean_cap text := NULLIF(btrim(COALESCE(p_provider_capture_id, '')), '');
  v_provider text := lower(btrim(COALESCE(p_provider, 'stripe')));
  v_expected_curr text;
  v_expected_amount numeric;
  v_deposit_id uuid;
  v_fee_usd numeric(12,2);
  v_net_usd numeric(12,2);
  v_prov_res jsonb;
  v_dep_method text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_clean_cap IS NULL OR length(v_clean_cap) < 4 THEN
    RAISE EXCEPTION 'invalid_capture_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE (p_order_id IS NOT NULL AND id = p_order_id)
     OR (p_provider_order_id IS NOT NULL AND provider_order_id = p_provider_order_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_order_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.order_kind <> 'partner_deposit' THEN
    RAISE EXCEPTION 'invalid_order_kind' USING ERRCODE = '22023';
  END IF;

  v_deposit_id := NULLIF(btrim(COALESCE(v_order.metadata->>'deposit_id', v_order.item_key, '')), '')::uuid;

  IF v_order.status = 'completed' THEN
    SELECT * INTO v_dep FROM public.partner_security_deposits WHERE id = v_deposit_id;
    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'order_id', v_order.id,
      'order_kind', 'partner_deposit',
      'deposit_id', v_deposit_id,
      'deposit_status', v_dep.status,
      'entity_type', v_dep.entity_type,
      'entity_id', v_dep.entity_id
    );
  END IF;

  v_expected_curr := upper(COALESCE(NULLIF(v_order.metadata->>'expected_charge_currency', ''), v_order.currency, 'USD'));
  v_expected_amount := COALESCE(
    NULLIF(v_order.metadata->>'expected_charge_amount', '')::numeric,
    v_order.amount_usd
  );

  IF abs(round(COALESCE(p_captured_amount, 0), 2) - round(v_expected_amount, 2)) > 0.10
     OR upper(COALESCE(p_captured_currency, '')) <> v_expected_curr THEN
    UPDATE public.payment_orders
    SET status = 'failed',
        metadata = metadata || jsonb_build_object(
          'mismatch',
          jsonb_build_object(
            'captured_amount', p_captured_amount,
            'captured_currency', p_captured_currency,
            'expected_amount', v_expected_amount,
            'expected_currency', v_expected_curr
          )
        )
    WHERE id = v_order.id;
    RAISE EXCEPTION 'payment_capture_amount_mismatch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_dep FROM public.partner_security_deposits WHERE id = v_deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deposit_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_net_usd := COALESCE(NULLIF(v_order.metadata->>'net_deposit_usd', '')::numeric, v_dep.net_deposit_usd);
  v_fee_usd := GREATEST(0, COALESCE(NULLIF(v_order.metadata->>'fee_usd', '')::numeric, v_order.amount_usd - v_net_usd, 0));
  v_dep_method := COALESCE(NULLIF(v_order.metadata->>'deposit_payment_method', ''), v_provider);

  UPDATE public.payment_orders
  SET status = 'completed',
      provider_order_id = COALESCE(provider_order_id, p_provider_order_id),
      provider_capture_id = v_clean_cap,
      completed_at = now(),
      metadata = metadata || COALESCE(p_raw_meta, '{}'::jsonb)
  WHERE id = v_order.id;

  UPDATE public.partner_security_deposits
  SET status = 'held',
      payment_method = v_dep_method,
      payment_order_id = v_order.id,
      provider_capture_id = v_clean_cap,
      fee_usd = v_fee_usd,
      gross_paid_usd = round((v_net_usd + v_fee_usd)::numeric, 2),
      paid_at = now(),
      updated_at = now()
  WHERE id = v_dep.id
  RETURNING * INTO v_dep;

  -- Instantly provision / upgrade the partner entity upon confirmed payment
  v_prov_res := famo_private.provision_partner_offer_entity(
    v_dep.offer_id,
    COALESCE(v_dep.created_by, v_order.buyer_user_id),
    v_dep.admin_note,
    true
  );

  -- Refresh deposit record with entity_type / entity_id
  SELECT * INTO v_dep FROM public.partner_security_deposits WHERE id = v_dep.id;

  -- Log liability receipt in wallet_events (zero Coins/Gems impact)
  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_order.buyer_user_id,
    'partner_security_deposit_paid',
    0,
    0,
    format('Refundable Security Deposit Held (%s): $%s USD (Ref %s)', v_dep.entity_name, to_char(v_dep.net_deposit_usd, 'FM999999990.00'), v_dep.reference_code),
    jsonb_build_object(
      'deposit_id', v_dep.id,
      'reference_code', v_dep.reference_code,
      'net_deposit_usd', v_dep.net_deposit_usd,
      'fee_usd', v_dep.fee_usd,
      'gross_paid_usd', v_dep.gross_paid_usd,
      'payment_method', v_dep_method,
      'provider_capture_id', v_clean_cap,
      'accounting_class', 'refundable_liability'
    )
  );

  -- Official receipt notice to partner
  PERFORM public._deliver_partner_offer_system_notice(
    v_dep.created_by,
    v_dep.user_id,
    'Security Deposit Receipt & Reserve Confirmation',
    format(
      E'Your refundable security deposit for "%s" has been received and recorded in the dedicated reserve ledger.\n- Net Refundable Deposit: $%s USD\n- Gateway Fee Paid: $%s USD\n- Total Charged: $%s USD\n- Reference Code: %s\n- Payment Ref: %s\n\nThis deposit is held in a restricted reserve account and will be refunded upon partnership closure without violations.',
      v_dep.entity_name,
      to_char(v_dep.net_deposit_usd, 'FM999999990.00'),
      to_char(v_dep.fee_usd, 'FM999999990.00'),
      to_char(COALESCE(v_dep.gross_paid_usd, v_dep.net_deposit_usd), 'FM999999990.00'),
      v_dep.reference_code,
      v_clean_cap
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'already_completed', false,
    'order_id', v_order.id,
    'order_kind', 'partner_deposit',
    'deposit_id', v_dep.id,
    'deposit_status', v_dep.status,
    'reference_code', v_dep.reference_code,
    'provision_result', v_prov_res
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.service_fulfill_partner_deposit_order(uuid, text, text, text, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_fulfill_partner_deposit_order(uuid, text, text, text, numeric, text, jsonb) TO service_role;

-- 6. Partner submits Bank Transfer receipt proof
CREATE OR REPLACE FUNCTION public.submit_partner_deposit_bank_proof(
  p_token text,
  p_proof_path text,
  p_transfer_reference text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_offer public.partner_onboarding_offers%ROWTYPE;
  v_dep public.partner_security_deposits%ROWTYPE;
  v_path text := NULLIF(btrim(COALESCE(p_proof_path, '')), '');
  v_ref text := NULLIF(left(btrim(COALESCE(p_transfer_reference, '')), 120), '');
  v_admin_uid uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;
  IF v_path IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'proof_path_required');
  END IF;

  SELECT * INTO v_offer FROM public.partner_onboarding_offers
  WHERE token = btrim(COALESCE(p_token, ''))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_found');
  END IF;
  IF v_offer.recipient_user_id IS DISTINCT FROM v_actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'offer_not_for_this_account');
  END IF;

  SELECT * INTO v_dep FROM public.partner_security_deposits
  WHERE offer_id = v_offer.id AND status IN ('awaiting_payment', 'proof_submitted')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'deposit_not_found');
  END IF;

  UPDATE public.partner_security_deposits
  SET bank_proof_path = v_path,
      bank_transfer_reference = COALESCE(v_ref, bank_transfer_reference),
      bank_proof_submitted_at = now(),
      payment_method = 'bank_transfer',
      status = 'proof_submitted',
      updated_at = now()
  WHERE id = v_dep.id
  RETURNING * INTO v_dep;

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
        'Bank transfer receipt uploaded for security deposit %s ($%s USD - %s). Review in Admin -> Agencies -> Security Deposits.',
        v_dep.reference_code,
        to_char(v_dep.net_deposit_usd, 'FM999999990.00'),
        v_dep.entity_name
      ),
      false
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'deposit', to_jsonb(v_dep));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_partner_deposit_bank_proof(text, text, text) TO authenticated;

-- 7. HQ Admin deposit management (waive, confirm bank payment, update, refund, forfeit)
CREATE OR REPLACE FUNCTION public.admin_manage_partner_deposit(
  p_deposit_id uuid,
  p_action text,
  p_note text DEFAULT NULL::text,
  p_amount_usd numeric DEFAULT NULL::numeric,
  p_due_days integer DEFAULT NULL::integer,
  p_reference text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_dep public.partner_security_deposits%ROWTYPE;
  v_action text := lower(btrim(COALESCE(p_action, '')));
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_ref text := NULLIF(left(btrim(COALESCE(p_reference, '')), 120), '');
  v_prov_res jsonb := NULL;
  v_new_amount numeric(12,2);
  v_refund_amt numeric(12,2);
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_dep FROM public.partner_security_deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'deposit_not_found');
  END IF;

  IF v_action = 'waive_and_activate' THEN
    IF v_dep.status NOT IN ('awaiting_payment', 'proof_submitted') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_state');
    END IF;
    UPDATE public.partner_security_deposits
    SET status = 'waived',
        waived_at = now(),
        waived_by = v_actor,
        waive_reason = COALESCE(v_note, 'Waived by HQ Administration'),
        admin_note = COALESCE(v_note, admin_note),
        updated_at = now()
    WHERE id = v_dep.id
    RETURNING * INTO v_dep;

    v_prov_res := famo_private.provision_partner_offer_entity(
      v_dep.offer_id,
      v_actor,
      COALESCE(v_note, 'Security deposit waived by HQ Administration.'),
      true
    );

    PERFORM public._deliver_partner_offer_system_notice(
      v_actor,
      v_dep.user_id,
      'Security Deposit Waived - Partnership Activated',
      format(
        E'HQ Administration waived the security deposit requirement (%s) for "%s" and activated your partnership manually.%s',
        v_dep.reference_code,
        v_dep.entity_name,
        CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END
      )
    );

  ELSIF v_action = 'confirm_bank_payment' THEN
    IF v_dep.status NOT IN ('awaiting_payment', 'proof_submitted') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_state');
    END IF;
    UPDATE public.partner_security_deposits
    SET status = 'held',
        payment_method = 'bank_transfer',
        fee_usd = 0,
        gross_paid_usd = v_dep.net_deposit_usd,
        provider_capture_id = COALESCE(v_ref, bank_transfer_reference, 'BANK-' || v_dep.reference_code),
        paid_at = now(),
        admin_note = COALESCE(v_note, admin_note),
        updated_at = now()
    WHERE id = v_dep.id
    RETURNING * INTO v_dep;

    v_prov_res := famo_private.provision_partner_offer_entity(
      v_dep.offer_id,
      v_actor,
      COALESCE(v_note, 'Bank transfer deposit verified and confirmed.'),
      true
    );

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_dep.user_id,
      'partner_security_deposit_paid',
      0,
      0,
      format('Bank Security Deposit Held (%s): $%s USD (Ref %s)', v_dep.entity_name, to_char(v_dep.net_deposit_usd, 'FM999999990.00'), v_dep.reference_code),
      jsonb_build_object(
        'deposit_id', v_dep.id,
        'reference_code', v_dep.reference_code,
        'net_deposit_usd', v_dep.net_deposit_usd,
        'payment_method', 'bank_transfer',
        'provider_capture_id', v_dep.provider_capture_id,
        'accounting_class', 'refundable_liability'
      )
    );

  ELSIF v_action = 'update_terms' THEN
    IF v_dep.status NOT IN ('awaiting_payment', 'proof_submitted') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_state');
    END IF;
    v_new_amount := CASE
      WHEN p_amount_usd IS NOT NULL THEN round(p_amount_usd::numeric, 2)
      ELSE v_dep.net_deposit_usd
    END;
    IF v_new_amount < 10 OR v_new_amount > 50000 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_amount');
    END IF;
    UPDATE public.partner_security_deposits
    SET net_deposit_usd = v_new_amount,
        due_at = CASE WHEN p_due_days IS NOT NULL THEN now() + make_interval(days => LEAST(GREATEST(p_due_days, 1), 90)) ELSE due_at END,
        admin_note = COALESCE(v_note, admin_note),
        updated_at = now()
    WHERE id = v_dep.id
    RETURNING * INTO v_dep;

    PERFORM public._deliver_partner_offer_system_notice(
      v_actor,
      v_dep.user_id,
      'Security Deposit Terms Updated',
      format(
        'Your security deposit (%s) for "%s" has been updated to $%s USD.%s',
        v_dep.reference_code,
        v_dep.entity_name,
        to_char(v_dep.net_deposit_usd, 'FM999999990.00'),
        CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END
      )
    );

  ELSIF v_action = 'mark_refunded' THEN
    IF v_dep.status <> 'held' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_state');
    END IF;
    v_refund_amt := CASE
      WHEN p_amount_usd IS NOT NULL THEN LEAST(GREATEST(round(p_amount_usd::numeric, 2), 0), v_dep.net_deposit_usd)
      ELSE v_dep.net_deposit_usd
    END;
    UPDATE public.partner_security_deposits
    SET status = 'refunded',
        refunded_at = now(),
        refunded_by = v_actor,
        refund_reference = v_ref,
        refund_amount_usd = v_refund_amt,
        admin_note = COALESCE(v_note, admin_note),
        updated_at = now()
    WHERE id = v_dep.id
    RETURNING * INTO v_dep;

    PERFORM public._deliver_partner_offer_system_notice(
      v_actor,
      v_dep.user_id,
      'Security Deposit Refunded',
      format(
        'Your security deposit (%s) for "%s" of $%s USD has been marked refunded.%s%s',
        v_dep.reference_code,
        v_dep.entity_name,
        to_char(v_refund_amt, 'FM999999990.00'),
        CASE WHEN v_ref IS NOT NULL THEN ' Ref: ' || v_ref ELSE '' END,
        CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END
      )
    );

  ELSIF v_action = 'mark_forfeited' THEN
    IF v_dep.status <> 'held' THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_deposit_state');
    END IF;
    IF v_note IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'forfeit_reason_required');
    END IF;
    UPDATE public.partner_security_deposits
    SET status = 'forfeited',
        forfeited_at = now(),
        forfeited_by = v_actor,
        forfeit_reason = v_note,
        admin_note = v_note,
        updated_at = now()
    WHERE id = v_dep.id
    RETURNING * INTO v_dep;

    PERFORM public._deliver_partner_offer_system_notice(
      v_actor,
      v_dep.user_id,
      'Security Deposit Forfeited / Deducted',
      format(
        'Your security deposit (%s) for "%s" was forfeited/deducted by HQ Administration. Reason: %s',
        v_dep.reference_code, v_dep.entity_name, v_note
      )
    );

  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'deposit', to_jsonb(v_dep),
    'provision_result', v_prov_res
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_manage_partner_deposit(uuid, text, text, numeric, integer, text) TO authenticated;

-- 8. HQ Admin list deposits + liability summary
CREATE OR REPLACE FUNCTION public.admin_list_partner_deposits(p_status text DEFAULT 'all'::text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
  v_summary jsonb := '{}'::jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total_held_usd', COALESCE(sum(net_deposit_usd) FILTER (WHERE status = 'held'), 0),
    'awaiting_count', count(*) FILTER (WHERE status = 'awaiting_payment'),
    'proof_submitted_count', count(*) FILTER (WHERE status = 'proof_submitted'),
    'held_count', count(*) FILTER (WHERE status = 'held'),
    'waived_count', count(*) FILTER (WHERE status = 'waived'),
    'refunded_usd', COALESCE(sum(COALESCE(refund_amount_usd, net_deposit_usd)) FILTER (WHERE status = 'refunded'), 0),
    'forfeited_usd', COALESCE(sum(net_deposit_usd) FILTER (WHERE status = 'forfeited'), 0)
  ) INTO v_summary
  FROM public.partner_security_deposits;

  SELECT COALESCE(jsonb_agg(item ORDER BY
    CASE item->>'status'
      WHEN 'proof_submitted' THEN 0
      WHEN 'awaiting_payment' THEN 1
      WHEN 'held' THEN 2
      ELSE 3
    END,
    (item->>'created_at') DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT to_jsonb(d) || jsonb_build_object(
      'user_profile', CASE WHEN up.id IS NOT NULL THEN jsonb_build_object(
        'id', up.id, 'name', up.name, 'profile_id', up.profile_id, 'avatar_url', up.avatar_url
      ) ELSE NULL END,
      'offer_token', o.token,
      'offer_status', o.status
    ) AS item
    FROM public.partner_security_deposits d
    LEFT JOIN public.v_user_profile_public up ON up.id = d.user_id
    LEFT JOIN public.partner_onboarding_offers o ON o.id = d.offer_id
    WHERE COALESCE(p_status, 'all') = 'all' OR d.status = p_status
  ) sub;

  RETURN jsonb_build_object('deposits', v_rows, 'summary', v_summary);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_partner_deposits(text) TO authenticated;

-- 9. Partner own deposits reader (reassurance badge inside agency/agent dashboards)
CREATE OR REPLACE FUNCTION public.get_my_partner_security_deposits()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'reference_code', d.reference_code,
        'partner_type', d.partner_type,
        'entity_name', d.entity_name,
        'entity_type', d.entity_type,
        'entity_id', d.entity_id,
        'net_deposit_usd', d.net_deposit_usd,
        'fee_usd', d.fee_usd,
        'gross_paid_usd', d.gross_paid_usd,
        'currency', d.currency,
        'payment_method', d.payment_method,
        'status', d.status,
        'paid_at', d.paid_at,
        'due_at', d.due_at,
        'refunded_at', d.refunded_at
      ) ORDER BY d.created_at DESC
    )
    FROM public.partner_security_deposits d
    WHERE d.user_id = v_actor
      AND d.status IN ('awaiting_payment', 'proof_submitted', 'held', 'refunded')
  ), '[]'::jsonb);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_partner_security_deposits() TO authenticated;

-- 10. Update get_partner_offer_by_token to include security_deposit & bank instructions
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
  v_security_deposit jsonb := NULL;
  v_bank_instructions jsonb := '{}'::jsonb;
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

  v_bank_instructions := COALESCE(
    v_live_config->'partner_deposit_bank_instructions',
    jsonb_build_object(
      'account_name', 'FAMO DIGITAL TALENT / AFIFI',
      'bank_name', 'Nordea Bank Norway',
      'iban', '',
      'bic_swift', '',
      'fee_rule', 'OUR (Sender covers bank wire fees so net deposit arrives in full)',
      'support_note', 'Contact HQ Administration via official FAMO messages if wire details are not yet listed.'
    )
  );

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

  SELECT to_jsonb(dep) INTO v_security_deposit
  FROM public.partner_security_deposits dep
  WHERE dep.offer_id = v_offer.id
  ORDER BY dep.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'offer', to_jsonb(v_offer),
    'is_admin_preview', v_is_admin,
    'is_recruiter_preview', v_is_recruiter_preview,
    'source_division', v_source_division,
    'existing_entities', v_existing_entities,
    'security_deposit', v_security_deposit,
    'deposit_bank_instructions', v_bank_instructions,
    'live_config', COALESCE(v_offer.policy_snapshot->'live_config', v_live_config, '{}'::jsonb),
    'payout_tiers', COALESCE(v_offer.policy_snapshot->'payout_tiers', v_tiers, '[]'::jsonb),
    'recipient_profile', v_recipient_profile
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_partner_offer_by_token(text) TO authenticated;

-- 11. Update admin_list_partner_offers to attach latest security_deposit summary
CREATE OR REPLACE FUNCTION public.admin_list_partner_offers(
  p_status text DEFAULT 'all'::text,
  p_partner_type text DEFAULT 'all'::text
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
    CASE item->>'status'
      WHEN 'submitted' THEN 0
      WHEN 'awaiting_deposit' THEN 1
      ELSE 2
    END,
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
      'source_division', CASE WHEN sd.id IS NOT NULL THEN jsonb_build_object(
        'id', sd.id, 'name', sd.name, 'region_code', sd.region_code
      ) ELSE NULL END,
      'security_deposit', (
        SELECT to_jsonb(dep)
        FROM public.partner_security_deposits dep
        WHERE dep.offer_id = o.id
        ORDER BY dep.created_at DESC
        LIMIT 1
      ),
      'invite_url', 'https://getfamo.com/partner-offer/' || o.token
    ) AS item
    FROM public.partner_onboarding_offers o
    LEFT JOIN public.v_user_profile_public rp ON rp.id = o.recipient_user_id
    LEFT JOIN public.v_user_profile_public sp ON sp.id = o.sent_by
    LEFT JOIN public.v_user_profile_public rev ON rev.id = o.reviewed_by
    LEFT JOIN public.regional_divisions sd ON sd.id = o.source_division_id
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

COMMIT;

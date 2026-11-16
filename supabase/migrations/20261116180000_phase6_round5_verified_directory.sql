-- Phase 6 Round 5:
-- 1. Persist verified_granted_at + verified_duration_months on profiles & business_pages
-- 2. Backfill existing verified users & business pages cleanly
-- 3. Add admin_list_verified_accounts() & include verified_users + validity metadata in admin_get_phase6_overview()

BEGIN;

-- ============================================================================
-- 1. SCHEMA ADDITIONS + COLUMN AUTHORIZATION TRIGGERS
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verified_granted_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verified_duration_months integer DEFAULT NULL;

REVOKE INSERT (verified_granted_at, verified_duration_months), UPDATE (verified_granted_at, verified_duration_months) ON public.profiles FROM anon, authenticated;
GRANT SELECT (verified_granted_at, verified_duration_months) ON public.profiles TO anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.guard_profile_verification_authority()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verified := false;
      NEW.verified_until := NULL;
      NEW.verified_granted_at := NULL;
      NEW.verified_duration_months := NULL;
    ELSE
      NEW.verified := OLD.verified;
      NEW.verified_until := OLD.verified_until;
      NEW.verified_granted_at := OLD.verified_granted_at;
      NEW.verified_duration_months := OLD.verified_duration_months;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_verification_authority ON public.profiles;
CREATE TRIGGER trg_guard_profile_verification_authority
  BEFORE INSERT OR UPDATE OF verified, verified_until, verified_granted_at, verified_duration_months ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_profile_verification_authority();

ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS verified_granted_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verified_duration_months integer DEFAULT NULL;

CREATE OR REPLACE FUNCTION famo_private.guard_business_pages()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_verified := false;
      NEW.verified_until := NULL;
      NEW.verified_granted_at := NULL;
      NEW.verified_duration_months := NULL;
      NEW.is_demo := false;
      NEW.followers_count := 0;
      NEW.views_count := 0;
      NEW.clicks_count := 0;
    ELSE
      NEW.is_verified := OLD.is_verified;
      NEW.verified_until := OLD.verified_until;
      NEW.verified_granted_at := OLD.verified_granted_at;
      NEW.verified_duration_months := OLD.verified_duration_months;
      NEW.is_demo := OLD.is_demo;
      NEW.followers_count := OLD.followers_count;
      NEW.views_count := OLD.views_count;
      NEW.clicks_count := OLD.clicks_count;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. BACKFILL EXISTING VERIFIED PROFILES & BUSINESS PAGES
-- ============================================================================
UPDATE public.profiles p
SET
  verified_granted_at = COALESCE(
    (
      SELECT GREATEST(
        COALESCE((SELECT max(w.created_at) FROM public.wallet_events w WHERE w.user_id = p.id AND w.event_type = 'kyc_subscription_renewal' AND COALESCE(w.meta->>'target_type', 'user') = 'user'), '-infinity'::timestamptz),
        COALESCE((SELECT max(COALESCE(k.reviewed_at, k.created_at)) FROM public.kyc_verification_requests k WHERE k.requester_user_id = p.id AND k.target_type = 'user' AND k.status = 'approved'), '-infinity'::timestamptz)
      )
      WHERE EXISTS (
        SELECT 1 FROM public.wallet_events w WHERE w.user_id = p.id AND w.event_type = 'kyc_subscription_renewal' AND COALESCE(w.meta->>'target_type', 'user') = 'user'
        UNION ALL
        SELECT 1 FROM public.kyc_verification_requests k WHERE k.requester_user_id = p.id AND k.target_type = 'user' AND k.status = 'approved'
      )
    ),
    p.updated_at,
    p.created_at,
    now()
  ),
  verified_duration_months = CASE
    WHEN p.verified_until IS NULL THEN 0
    ELSE COALESCE(
      (
        SELECT NULLIF((w.meta->>'duration_months'), '')::integer
        FROM public.wallet_events w
        WHERE w.user_id = p.id AND w.event_type = 'kyc_subscription_renewal' AND COALESCE(w.meta->>'target_type', 'user') = 'user'
        ORDER BY w.created_at DESC
        LIMIT 1
      ),
      (
        SELECT k.duration_months
        FROM public.kyc_verification_requests k
        WHERE k.requester_user_id = p.id AND k.target_type = 'user' AND k.status = 'approved'
        ORDER BY COALESCE(k.reviewed_at, k.created_at) DESC
        LIMIT 1
      ),
      GREATEST(1, ROUND(EXTRACT(EPOCH FROM (p.verified_until - COALESCE(p.updated_at, p.created_at, now()))) / 2592000.0)::integer)
    )
  END
WHERE (COALESCE(p.verified, false) = true OR p.verified_until IS NOT NULL)
  AND (p.verified_granted_at IS NULL OR p.verified_duration_months IS NULL);

UPDATE public.business_pages bp
SET
  verified_granted_at = COALESCE(
    (
      SELECT GREATEST(
        COALESCE((SELECT max(w.created_at) FROM public.wallet_events w WHERE w.meta->>'business_page_id' = bp.id::text AND w.event_type = 'kyc_subscription_renewal'), '-infinity'::timestamptz),
        COALESCE((SELECT max(COALESCE(k.reviewed_at, k.created_at)) FROM public.kyc_verification_requests k WHERE k.business_page_id = bp.id AND k.status = 'approved'), '-infinity'::timestamptz)
      )
      WHERE EXISTS (
        SELECT 1 FROM public.wallet_events w WHERE w.meta->>'business_page_id' = bp.id::text AND w.event_type = 'kyc_subscription_renewal'
        UNION ALL
        SELECT 1 FROM public.kyc_verification_requests k WHERE k.business_page_id = bp.id AND k.status = 'approved'
      )
    ),
    bp.updated_at,
    bp.created_at,
    now()
  ),
  verified_duration_months = CASE
    WHEN bp.verified_until IS NULL THEN 0
    ELSE COALESCE(
      (
        SELECT NULLIF((w.meta->>'duration_months'), '')::integer
        FROM public.wallet_events w
        WHERE w.meta->>'business_page_id' = bp.id::text AND w.event_type = 'kyc_subscription_renewal'
        ORDER BY w.created_at DESC
        LIMIT 1
      ),
      (
        SELECT k.duration_months
        FROM public.kyc_verification_requests k
        WHERE k.business_page_id = bp.id AND k.status = 'approved'
        ORDER BY COALESCE(k.reviewed_at, k.created_at) DESC
        LIMIT 1
      ),
      CASE WHEN bp.is_demo THEN 12 ELSE GREATEST(1, ROUND(EXTRACT(EPOCH FROM (bp.verified_until - COALESCE(bp.updated_at, bp.created_at, now()))) / 2592000.0)::integer) END
    )
  END
WHERE (COALESCE(bp.is_verified, false) = true OR bp.verified_until IS NOT NULL)
  AND (bp.verified_granted_at IS NULL OR bp.verified_duration_months IS NULL);

-- ============================================================================
-- 3. STAMP GRANTED DATE & DURATION IN VERIFICATION RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.renew_verification_subscription(
  p_target_type text,
  p_business_page_id uuid DEFAULT NULL,
  p_plan_id text DEFAULT '1y'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target text := lower(btrim(COALESCE(p_target_type, 'user')));
  v_plan text;
  v_months integer;
  v_fee integer;
  v_quote jsonb;
  v_wallet public.wallets%rowtype;
  v_prof public.profiles%rowtype;
  v_page public.business_pages%rowtype;
  v_prior_approved boolean := false;
  v_new_until timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_target NOT IN ('user', 'business_page') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;

  v_quote := public.compute_kyc_plan_quote(v_target, p_plan_id);
  v_plan := v_quote->>'plan_id';
  v_months := (v_quote->>'duration_months')::integer;
  v_fee := (v_quote->>'fee_coins')::integer;

  IF v_target = 'business_page' THEN
    IF p_business_page_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    SELECT * INTO v_page
    FROM public.business_pages
    WHERE id = p_business_page_id AND owner_user_id = v_uid AND is_active = true
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    IF COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'permanent_badge_no_renewal_needed');
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.kyc_verification_requests
      WHERE business_page_id = v_page.id AND status = 'approved'
    ) INTO v_prior_approved;

    IF NOT COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL AND NOT v_prior_approved THEN
      RETURN jsonb_build_object('success', false, 'error', 'initial_kyc_required');
    END IF;
  ELSE
    SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF NOT FOUND OR COALESCE(v_prof.is_blocked, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'account_unavailable');
    END IF;
    IF COALESCE(v_prof.verified, false) AND v_prof.verified_until IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'permanent_badge_no_renewal_needed');
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.kyc_verification_requests
      WHERE requester_user_id = v_uid AND target_type = 'user' AND status = 'approved'
    ) INTO v_prior_approved;

    IF NOT COALESCE(v_prof.verified, false) AND v_prof.verified_until IS NULL AND NOT v_prior_approved THEN
      RETURN jsonb_build_object('success', false, 'error', 'initial_kyc_required');
    END IF;
  END IF;

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_fee);
  END IF;

  IF v_fee > 0 THEN
    UPDATE public.wallets SET coins = coins - v_fee, updated_at = now() WHERE user_id = v_uid;
  END IF;

  IF v_target = 'business_page' THEN
    v_new_until := GREATEST(COALESCE(v_page.verified_until, now()), now()) + make_interval(months => v_months);
    UPDATE public.business_pages
    SET is_verified = true,
        verified_until = v_new_until,
        verified_granted_at = now(),
        verified_duration_months = v_months,
        updated_at = now()
    WHERE id = v_page.id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_uid,
      'kyc_subscription_renewal',
      -v_fee,
      'Business page verification renewal (' || v_plan || ') for ' || v_page.name,
      jsonb_build_object('target_type', 'business_page', 'business_page_id', v_page.id, 'plan_id', v_plan, 'duration_months', v_months, 'verified_until', v_new_until)
    );

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_uid,
      'kyc_verified',
      'business_page',
      'Business Verification Renewed',
      'Verification subscription for business page "' || v_page.name || '" has been extended for ' || v_months || ' month(s). Valid until ' || to_char(v_new_until AT TIME ZONE 'UTC', 'YYYY-MM-DD') || '.'
    );
  ELSE
    v_new_until := GREATEST(COALESCE(v_prof.verified_until, now()), now()) + make_interval(months => v_months);
    UPDATE public.profiles
    SET verified = true,
        verified_until = v_new_until,
        verified_granted_at = now(),
        verified_duration_months = v_months
    WHERE id = v_uid;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_uid,
      'kyc_subscription_renewal',
      -v_fee,
      'Personal verification renewal (' || v_plan || ')',
      jsonb_build_object('target_type', 'user', 'plan_id', v_plan, 'duration_months', v_months, 'verified_until', v_new_until)
    );

    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_uid,
      'kyc_verified',
      'profile',
      'Account Verification Renewed',
      'Your official account verification badge has been extended for ' || v_months || ' month(s). Valid until ' || to_char(v_new_until AT TIME ZONE 'UTC', 'YYYY-MM-DD') || '.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'target_type', v_target,
    'plan_id', v_plan,
    'duration_months', v_months,
    'fee_coins', v_fee,
    'verified_until', v_new_until
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_kyc_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.kyc_verification_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_months integer;
  v_new_until timestamptz;
  v_bp_name text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.kyc_verification_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed');
  END IF;

  v_months := COALESCE(v_req.duration_months, 12);

  IF v_dec = 'approved' THEN
    IF v_req.target_type = 'business_page' AND v_req.business_page_id IS NOT NULL THEN
      UPDATE public.business_pages
      SET is_verified = true,
          verified_until = CASE
            WHEN COALESCE(is_verified, false) AND verified_until IS NULL THEN NULL
            ELSE GREATEST(COALESCE(verified_until, now()), now()) + make_interval(months => v_months)
          END,
          verified_granted_at = now(),
          verified_duration_months = CASE
            WHEN COALESCE(is_verified, false) AND verified_until IS NULL THEN 0
            ELSE v_months
          END,
          updated_at = now()
      WHERE id = v_req.business_page_id
      RETURNING name, verified_until INTO v_bp_name, v_new_until;

      PERFORM famo_private.send_official_system_notification(
        v_actor,
        v_req.requester_user_id,
        'kyc_verified',
        'business_page',
        'Business Page Verification Approved',
        'Your verification request for "' || COALESCE(v_bp_name, 'Business Page') || '" has been approved and is active for ' || v_months || ' month(s).'
      );
    ELSE
      UPDATE public.profiles
      SET verified = true,
          verified_until = CASE
            WHEN COALESCE(verified, false) AND verified_until IS NULL THEN NULL
            ELSE GREATEST(COALESCE(verified_until, now()), now()) + make_interval(months => v_months)
          END,
          verified_granted_at = now(),
          verified_duration_months = CASE
            WHEN COALESCE(verified, false) AND verified_until IS NULL THEN 0
            ELSE v_months
          END
      WHERE id = v_req.requester_user_id
      RETURNING verified_until INTO v_new_until;

      PERFORM famo_private.send_official_system_notification(
        v_actor,
        v_req.requester_user_id,
        'kyc_verified',
        'profile',
        'Official Verification Approved',
        'Your personal account verification request has been approved and your official badge is now active for ' || v_months || ' month(s).'
      );
    END IF;

    UPDATE public.kyc_verification_requests SET
      status = 'approved', escrow_status = 'finalized', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    IF v_req.escrow_status = 'held' AND v_req.fee_coins > 0 THEN
      PERFORM public.ensure_wallet(v_req.requester_user_id);
      UPDATE public.wallets SET coins = coins + v_req.fee_coins, updated_at = now() WHERE user_id = v_req.requester_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_req.requester_user_id, 'kyc_verification_refund', v_req.fee_coins,
        'Automatic 100% Coin refund for rejected KYC request #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.kyc_verification_requests SET
      status = 'rejected', escrow_status = 'refunded', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'kyc_rejected',
      'kyc_verification',
      'Verification Request Update',
      COALESCE(
        'Your verification request could not be approved and 100% of your Coins were refunded to your wallet. Reason: ' || NULLIF(btrim(p_note), ''),
        'Your verification request could not be approved and 100% of escrowed Coins were refunded automatically to your wallet.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec, 'verified_until', v_new_until);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_verification_badge(
  p_target_type text,
  p_target_id uuid,
  p_verified boolean,
  p_note text DEFAULT NULL,
  p_duration_months integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_type text := lower(btrim(COALESCE(p_target_type, '')));
  v_notify_uid uuid;
  v_bp_name text;
  v_new_until timestamptz := NULL;
  v_grant boolean := COALESCE(p_verified, false);
  v_dur_months integer := NULL;
  v_dur_label text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_grant THEN
    IF p_duration_months IS NULL OR p_duration_months <= 0 THEN
      v_new_until := NULL;
      v_dur_months := 0;
      v_dur_label := 'permanent';
    ELSE
      v_new_until := now() + make_interval(months => p_duration_months);
      v_dur_months := p_duration_months;
      v_dur_label := p_duration_months::text || ' month(s)';
    END IF;
  END IF;

  IF v_type = 'business_page' THEN
    UPDATE public.business_pages
    SET is_verified = v_grant,
        verified_until = CASE WHEN v_grant THEN v_new_until ELSE NULL END,
        verified_granted_at = CASE WHEN v_grant THEN now() ELSE NULL END,
        verified_duration_months = CASE WHEN v_grant THEN v_dur_months ELSE NULL END,
        updated_at = now()
    WHERE id = p_target_id
    RETURNING owner_user_id, name INTO v_notify_uid, v_bp_name;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_notify_uid,
      CASE WHEN v_grant THEN 'kyc_verified' ELSE 'kyc_rejected' END,
      'business_page',
      CASE WHEN v_grant THEN 'Official Business Badge Activated' ELSE 'Official Business Badge Update' END,
      CASE WHEN v_grant
        THEN 'The official verification badge has been activated on your business page "' || v_bp_name || '" (' || v_dur_label || ').'
        ELSE COALESCE('The official verification badge was removed from your business page "' || v_bp_name || '". Reason: ' || NULLIF(btrim(p_note), ''), 'The official verification badge was removed from your business page "' || v_bp_name || '".')
      END
    );
  ELSIF v_type = 'user' THEN
    UPDATE public.profiles
    SET verified = v_grant,
        verified_until = CASE WHEN v_grant THEN v_new_until ELSE NULL END,
        verified_granted_at = CASE WHEN v_grant THEN now() ELSE NULL END,
        verified_duration_months = CASE WHEN v_grant THEN v_dur_months ELSE NULL END
    WHERE id = p_target_id
    RETURNING id INTO v_notify_uid;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_notify_uid,
      CASE WHEN v_grant THEN 'kyc_verified' ELSE 'kyc_rejected' END,
      'profile',
      CASE WHEN v_grant THEN 'Official Account Verification' ELSE 'Verification Badge Update' END,
      CASE WHEN v_grant
        THEN 'Your Famo account now carries the official verification badge (' || v_dur_label || ').'
        ELSE COALESCE('The official verification badge was removed from your profile. Reason: ' || NULLIF(btrim(p_note), ''), 'The official verification badge was removed from your profile.')
      END
    );
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'target_type', v_type,
    'target_id', p_target_id,
    'verified', v_grant,
    'verified_until', v_new_until,
    'verified_granted_at', CASE WHEN v_grant THEN now() ELSE NULL END,
    'verified_duration_months', v_dur_months
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_business_page(
  p_page_id uuid,
  p_is_active boolean DEFAULT NULL,
  p_is_verified boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cur public.business_pages%rowtype;
  v_next_active boolean;
  v_next_verified boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cur FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  IF p_is_active IS NOT NULL AND p_is_active IS DISTINCT FROM v_cur.is_active THEN
    IF NOT (COALESCE(public.is_admin(v_actor), false) OR public.has_staff_permission(v_actor, 'can_manage_business_pages')) THEN
      RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_is_verified IS NOT NULL AND p_is_verified IS DISTINCT FROM v_cur.is_verified THEN
    IF NOT (COALESCE(public.is_admin(v_actor), false) OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')) THEN
      RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_next_active := COALESCE(p_is_active, v_cur.is_active);
  v_next_verified := COALESCE(p_is_verified, v_cur.is_verified);

  UPDATE public.business_pages SET
    is_active = v_next_active,
    is_verified = v_next_verified,
    verified_until = CASE
      WHEN p_is_verified IS NULL THEN verified_until
      WHEN v_next_verified = false THEN NULL
      WHEN v_next_verified = true AND verified_until IS NULL AND v_cur.is_verified = false THEN now() + interval '1 year'
      ELSE verified_until
    END,
    verified_granted_at = CASE
      WHEN p_is_verified IS NULL THEN verified_granted_at
      WHEN v_next_verified = false THEN NULL
      WHEN v_next_verified = true AND v_cur.is_verified = false THEN now()
      ELSE verified_granted_at
    END,
    verified_duration_months = CASE
      WHEN p_is_verified IS NULL THEN verified_duration_months
      WHEN v_next_verified = false THEN NULL
      WHEN v_next_verified = true AND verified_until IS NULL AND v_cur.is_verified = false THEN 12
      ELSE verified_duration_months
    END,
    updated_at = now()
  WHERE id = p_page_id;

  IF v_next_active IS DISTINCT FROM v_cur.is_active THEN
    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_cur.owner_user_id,
      'system_notice',
      'business_page',
      CASE WHEN v_next_active THEN 'Business Page Reactivated' ELSE 'Business Page Suspended' END,
      CASE WHEN v_next_active
        THEN 'Your business page "' || v_cur.name || '" is now active again.'
        ELSE 'Your business page "' || v_cur.name || '" has been deactivated by moderation.'
      END
    );
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ============================================================================
-- 4. ADMIN VERIFIED ACCOUNTS & BUSINESS PAGES DIRECTORY RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_list_verified_accounts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'profile_id', p.profile_id,
        'name', p.name,
        'avatar_url', p.avatar_url,
        'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())),
        'raw_verified', COALESCE(p.verified, false),
        'verified_granted_at', COALESCE(p.verified_granted_at, p.updated_at, p.created_at),
        'verified_duration_months', COALESCE(p.verified_duration_months, CASE WHEN p.verified_until IS NULL THEN 0 ELSE 12 END),
        'verified_until', p.verified_until,
        'is_permanent', (COALESCE(p.verified, false) AND p.verified_until IS NULL),
        'days_remaining', CASE
          WHEN p.verified_until IS NULL THEN NULL
          ELSE CEIL(EXTRACT(EPOCH FROM (p.verified_until - now())) / 86400.0)::integer
        END,
        'validity_status', CASE
          WHEN COALESCE(p.verified, false) AND p.verified_until IS NULL THEN 'permanent'
          WHEN COALESCE(p.verified, false) AND p.verified_until > now() + interval '7 days' THEN 'active'
          WHEN COALESCE(p.verified, false) AND p.verified_until > now() THEN 'expiring_soon'
          ELSE 'expired'
        END
      )
      ORDER BY
        (p.verified_until IS NOT NULL) DESC,
        COALESCE(p.verified_granted_at, p.updated_at, p.created_at) DESC NULLS LAST,
        p.created_at DESC
    )
    FROM public.profiles p
    WHERE COALESCE(p.verified, false) = true
       OR p.verified_until IS NOT NULL
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_verified_accounts() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_search_users_for_verification(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := btrim(COALESCE(p_query, ''));
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_q) < 1 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'profile_id', p.profile_id,
        'name', p.name,
        'avatar_url', p.avatar_url,
        'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())),
        'raw_verified', COALESCE(p.verified, false),
        'verified_until', p.verified_until,
        'verified_granted_at', p.verified_granted_at,
        'verified_duration_months', p.verified_duration_months
      )
      ORDER BY (p.profile_id::text = v_q) DESC, (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) DESC, p.created_at DESC
    )
    FROM (
      SELECT id, profile_id, name, avatar_url, verified, verified_until, verified_granted_at, verified_duration_months, created_at
      FROM public.profiles
      WHERE profile_id::text = v_q
         OR name ILIKE '%' || v_q || '%'
      ORDER BY (profile_id::text = v_q) DESC, created_at DESC
      LIMIT 20
    ) p
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_phase6_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'config', (SELECT config FROM public.phase6_platform_config WHERE id = 1),
    'verified_users', public.admin_list_verified_accounts(),
    'kyc_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(k) || jsonb_build_object(
          'requester', jsonb_build_object(
            'id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
            'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())),
            'verified_until', p.verified_until,
            'verified_granted_at', p.verified_granted_at,
            'verified_duration_months', p.verified_duration_months
          ),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', bp.id, 'name', bp.name, 'slug', bp.slug, 'category', bp.category,
            'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
            'verified_until', bp.verified_until,
            'verified_granted_at', bp.verified_granted_at,
            'verified_duration_months', bp.verified_duration_months
          ) END
        )
        ORDER BY (k.status = 'pending') DESC, k.created_at DESC
      )
      FROM public.kyc_verification_requests k
      JOIN public.profiles p ON p.id = k.requester_user_id
      LEFT JOIN public.business_pages bp ON bp.id = k.business_page_id
    ), '[]'::jsonb),
    'family_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(f) || jsonb_build_object(
          'requester', jsonb_build_object(
            'id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
            'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now()))
          )
        )
        ORDER BY (f.status = 'pending') DESC, f.created_at DESC
      )
      FROM public.family_creation_requests f
      JOIN public.profiles p ON p.id = f.requester_user_id
    ), '[]'::jsonb),
    'business_pages', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(bp) || jsonb_build_object(
          'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
          'raw_is_verified', COALESCE(bp.is_verified, false),
          'verified_granted_at', COALESCE(bp.verified_granted_at, bp.updated_at, bp.created_at),
          'verified_duration_months', COALESCE(bp.verified_duration_months, CASE WHEN bp.is_verified AND bp.verified_until IS NULL THEN 0 WHEN bp.is_verified OR bp.verified_until IS NOT NULL THEN 12 ELSE NULL END),
          'is_permanent', (COALESCE(bp.is_verified, false) AND bp.verified_until IS NULL),
          'days_remaining', CASE
            WHEN bp.verified_until IS NULL THEN NULL
            ELSE CEIL(EXTRACT(EPOCH FROM (bp.verified_until - now())) / 86400.0)::integer
          END,
          'validity_status', CASE
            WHEN NOT COALESCE(bp.is_verified, false) AND bp.verified_until IS NULL THEN 'unverified'
            WHEN COALESCE(bp.is_verified, false) AND bp.verified_until IS NULL THEN 'permanent'
            WHEN COALESCE(bp.is_verified, false) AND bp.verified_until > now() + interval '7 days' THEN 'active'
            WHEN COALESCE(bp.is_verified, false) AND bp.verified_until > now() THEN 'expiring_soon'
            ELSE 'expired'
          END,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url)
        )
        ORDER BY bp.created_at DESC
      )
      FROM public.business_pages bp
      JOIN public.profiles p ON p.id = bp.owner_user_id
    ), '[]'::jsonb),
    'ad_campaigns', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(c) || jsonb_build_object(
          'advertiser', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
          'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = c.id), '[]'::jsonb)
        )
        ORDER BY (c.status = 'pending') DESC, c.created_at DESC
      )
      FROM public.ad_campaigns c
      JOIN public.profiles p ON p.id = c.advertiser_user_id
      LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
    ), '[]'::jsonb),
    'monetization_overrides', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(o) || jsonb_build_object(
          'user', jsonb_build_object(
            'id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
            'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now()))
          )
        )
        ORDER BY o.updated_at DESC
      )
      FROM public.creator_monetization_overrides o
      JOIN public.profiles p ON p.id = o.user_id
    ), '[]'::jsonb)
  );
END;
$$;

COMMIT;

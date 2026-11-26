-- =============================================================================
-- Phase 20: Hotfixes (Strict Comment Delete + Live Room Overlap)
--           & Package 3 (Dual-Track Families / Agencies System)
-- Applied idempotently via supabase/migrations/20261126090000_phase20_hotfixes_and_dual_track_agencies.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. HOTFIX 1 (DB Enforcement): Restrict Comment Delete Strictly to
--    Comment Author OR Post Owner (no staff bypass).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.p4_comment_json(
  p_comment_id bigint,
  p_viewer uuid,
  p_post_owner uuid,
  p_staff boolean
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'post_id', c.post_id,
    'user_id', c.user_id,
    'parent_id', c.parent_id,
    'content', c.content,
    'created_at', c.created_at,
    'video_post_id', c.video_post_id,
    'video_post', CASE
      WHEN vp.id IS NOT NULL THEN jsonb_build_object(
        'id', vp.id,
        'media_url', vp.media_url,
        'thumbnail_url', vp.thumbnail_url,
        'content_kind', vp.content_kind,
        'duration_seconds', vp.duration_seconds
      )
      ELSE NULL
    END,
    'is_mine', (c.user_id = p_viewer),
    'can_delete', (c.user_id = p_viewer OR p_post_owner = p_viewer),
    'author', famo_private.p4_author_json(c.user_id)
  )
  FROM public.post_comments c
  LEFT JOIN public.posts vp
    ON vp.id = c.video_post_id
   AND vp.is_active = true
  WHERE c.id = p_comment_id;
$function$;

CREATE OR REPLACE FUNCTION public.delete_post_comment(p_comment_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_c public.post_comments;
  v_owner uuid;
  v_n int;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_c
  FROM public.post_comments
  WHERE id = p_comment_id
    AND is_active;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'comment_not_found');
  END IF;

  SELECT user_id INTO v_owner
  FROM public.posts
  WHERE id = v_c.post_id;

  IF NOT (v_c.user_id = v_uid OR v_owner = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  WITH RECURSIVE d AS (
    SELECT id FROM public.post_comments WHERE id = p_comment_id
    UNION ALL
    SELECT c.id FROM public.post_comments c JOIN d ON c.parent_id = d.id
  )
  UPDATE public.post_comments
  SET is_active = false
  WHERE id IN (SELECT id FROM d)
    AND is_active;

  GET DIAGNOSTICS v_n = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'deleted_count', v_n);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 2. PLATFORM CONFIG DEFAULTS FOR DUAL-TRACK AGENCIES
-- ---------------------------------------------------------------------------
UPDATE public.phase6_platform_config
SET config = COALESCE(config, '{}'::jsonb) || jsonb_build_object(
  'dual_track_agencies',
  jsonb_build_object(
    'creator_referral_rate_pct', 5,
    'creator_referral_window_days', 90,
    'ad_agency_commission_pct', 8,
    'ad_agency_new_client_referral_rate_pct', 5,
    'ad_agency_new_client_window_days', 90,
    'promo_card_presets_coins', '[5000, 15000, 30000, 50000, 100000]'::jsonb
  ) || COALESCE(config->'dual_track_agencies', '{}'::jsonb)
),
updated_at = now()
WHERE id = 1;

-- ---------------------------------------------------------------------------
-- 3. SCHEMA EXTENSIONS ON AGENCIES, REQUESTS, REFERRALS & AD CAMPAIGNS
-- ---------------------------------------------------------------------------
ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS agency_type text NOT NULL DEFAULT 'creator_management',
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS tagline text,
  ADD COLUMN IF NOT EXISTS referral_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS custom_referral_rate_pct numeric(5,2),
  ADD COLUMN IF NOT EXISTS custom_ad_commission_pct numeric(5,2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_agency_type_check') THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_agency_type_check
      CHECK (agency_type IN ('creator_management', 'ad_agency'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_custom_referral_rate_check') THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_custom_referral_rate_check
      CHECK (custom_referral_rate_pct IS NULL OR (custom_referral_rate_pct >= 0 AND custom_referral_rate_pct <= 15));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_custom_ad_commission_check') THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_custom_ad_commission_check
      CHECK (custom_ad_commission_pct IS NULL OR (custom_ad_commission_pct >= 0 AND custom_ad_commission_pct <= 15));
  END IF;
END $$;

ALTER TABLE public.family_creation_requests
  ADD COLUMN IF NOT EXISTS agency_type text NOT NULL DEFAULT 'creator_management';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'family_creation_requests_agency_type_check') THEN
    ALTER TABLE public.family_creation_requests
      ADD CONSTRAINT family_creation_requests_agency_type_check
      CHECK (agency_type IN ('creator_management', 'ad_agency'));
  END IF;
END $$;

ALTER TABLE public.agency_referrals
  ADD COLUMN IF NOT EXISTS agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_track text NOT NULL DEFAULT 'creator_management',
  ADD COLUMN IF NOT EXISTS window_days integer NOT NULL DEFAULT 90;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agency_referrals_source_track_check') THEN
    ALTER TABLE public.agency_referrals
      ADD CONSTRAINT agency_referrals_source_track_check
      CHECK (source_track IN ('creator_management', 'ad_agency', 'delegation_link'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_agency_referrals_referred_user
  ON public.agency_referrals(referred_user_id);

ALTER TABLE public.agency_referral_earnings
  ADD COLUMN IF NOT EXISTS agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_kind text NOT NULL DEFAULT 'recharge',
  ADD COLUMN IF NOT EXISTS source_ref_id text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reversed_by uuid,
  ADD COLUMN IF NOT EXISTS reverse_reason text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agency_referral_earnings_status_check') THEN
    ALTER TABLE public.agency_referral_earnings
      ADD CONSTRAINT agency_referral_earnings_status_check
      CHECK (status IN ('paid', 'reversed'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_agency_referral_earnings_source
  ON public.agency_referral_earnings(source_kind, source_ref_id)
  WHERE source_ref_id IS NOT NULL;

CREATE OR REPLACE VIEW public.v_agencies_with_members_count AS
SELECT
  a.id,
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
  a.custom_ad_commission_pct
FROM public.agencies a
LEFT JOIN public.agency_memberships m ON m.agency_id = a.id
GROUP BY a.id;

-- ---------------------------------------------------------------------------
-- 4. NEW TABLES FOR AD AGENCY DELEGATIONS, PROMO CARDS & COMMISSIONS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_agency_delegations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  client_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  invite_token text NOT NULL UNIQUE,
  origin text NOT NULL DEFAULT 'in_app' CHECK (origin IN ('in_app', 'external_link')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'declined', 'revoked', 'expired')),
  scopes jsonb NOT NULL DEFAULT '{"manage_campaigns":true,"publish_posts":true,"view_analytics":true}'::jsonb,
  invited_by uuid NOT NULL REFERENCES public.profiles(id),
  note text,
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_agency_delegations_agency
  ON public.ad_agency_delegations(agency_id, status);
CREATE INDEX IF NOT EXISTS idx_ad_agency_delegations_client
  ON public.ad_agency_delegations(client_user_id, status);

CREATE TABLE IF NOT EXISTS public.delegated_promo_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_code text NOT NULL UNIQUE,
  delegation_id uuid NOT NULL REFERENCES public.ad_agency_delegations(id) ON DELETE RESTRICT,
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
  client_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  allowed_formats text[] NOT NULL DEFAULT ARRAY['promoted_post','promoted_room_live','banner','carousel_shelf']::text[],
  objective_note text,
  total_coins integer NOT NULL CHECK (total_coins >= 1000),
  spent_coins integer NOT NULL DEFAULT 0 CHECK (spent_coins >= 0),
  reserved_coins integer NOT NULL DEFAULT 0 CHECK (reserved_coins >= 0),
  refunded_coins integer NOT NULL DEFAULT 0 CHECK (refunded_coins >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'exhausted', 'refunded', 'cancelled')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delegated_promo_cards_ledger_bounds CHECK (spent_coins + reserved_coins + refunded_coins <= total_coins)
);

CREATE INDEX IF NOT EXISTS idx_delegated_promo_cards_agency
  ON public.delegated_promo_cards(agency_id, status);
CREATE INDEX IF NOT EXISTS idx_delegated_promo_cards_client
  ON public.delegated_promo_cards(client_user_id, status);

CREATE TABLE IF NOT EXISTS public.ad_agency_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
  agency_owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  delegation_id uuid REFERENCES public.ad_agency_delegations(id) ON DELETE SET NULL,
  promo_card_id uuid REFERENCES public.delegated_promo_cards(id) ON DELETE SET NULL,
  campaign_id uuid NOT NULL UNIQUE REFERENCES public.ad_campaigns(id) ON DELETE RESTRICT,
  client_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  campaign_cost_coins integer NOT NULL,
  commission_rate_pct numeric(5,2) NOT NULL,
  commission_coins integer NOT NULL,
  funded_by text NOT NULL DEFAULT 'famo_platform',
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'reversed')),
  reversed_at timestamptz,
  reversed_by uuid,
  reverse_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_agency_commissions_agency
  ON public.ad_agency_commissions(agency_id, created_at DESC);

ALTER TABLE public.ad_campaigns
  ADD COLUMN IF NOT EXISTS delegated_agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delegation_id uuid REFERENCES public.ad_agency_delegations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_card_id uuid REFERENCES public.delegated_promo_cards(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS launched_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS agency_commission_coins integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agency_commission_paid_at timestamptz;

ALTER TABLE public.ad_agency_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delegated_promo_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_agency_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_delegations_select_policy ON public.ad_agency_delegations;
CREATE POLICY ad_delegations_select_policy ON public.ad_agency_delegations
  FOR SELECT TO authenticated
  USING (
    client_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = agency_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = agency_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

DROP POLICY IF EXISTS promo_cards_select_policy ON public.delegated_promo_cards;
CREATE POLICY promo_cards_select_policy ON public.delegated_promo_cards
  FOR SELECT TO authenticated
  USING (
    client_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = agency_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = agency_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

DROP POLICY IF EXISTS ad_commissions_select_policy ON public.ad_agency_commissions;
CREATE POLICY ad_commissions_select_policy ON public.ad_agency_commissions
  FOR SELECT TO authenticated
  USING (
    agency_owner_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = agency_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

-- ---------------------------------------------------------------------------
-- 5. FAMILY / AGENCY CREATION & REFERRAL CODE MANAGEMENT RPCS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.ensure_user_referral_code(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_code text;
  v_try int := 0;
BEGIN
  SELECT referral_code INTO v_code
  FROM public.profiles
  WHERE id = p_user_id;

  IF NULLIF(btrim(COALESCE(v_code, '')), '') IS NOT NULL THEN
    RETURN v_code;
  END IF;

  LOOP
    v_try := v_try + 1;
    IF v_try > 50 THEN
      RAISE EXCEPTION 'failed_to_generate_referral_code';
    END IF;
    v_code := 'FM' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_code)
          AND NOT EXISTS (SELECT 1 FROM public.agencies WHERE agency_code = v_code);
  END LOOP;

  UPDATE public.profiles
  SET referral_code = v_code
  WHERE id = p_user_id
    AND referral_code IS NULL;

  SELECT referral_code INTO v_code FROM public.profiles WHERE id = p_user_id;
  RETURN v_code;
END;
$function$;

DROP FUNCTION IF EXISTS public.submit_family_creation_request(text, text, text, text);
DROP FUNCTION IF EXISTS public.submit_family_creation_request(text, text, text, text, text);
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
  v_track text := CASE WHEN lower(btrim(COALESCE(p_agency_type, ''))) = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;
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
SET search_path TO 'public', 'pg_temp'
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

  v_track := CASE WHEN v_req.agency_type = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;

  IF v_dec = 'approved' THEN
    IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_req.requester_user_id AND left_at IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'requester_already_in_family');
    END IF;

    v_code := 'FAMO-' || upper(substr(gen_random_uuid()::text, 1, 6));
    INSERT INTO public.agencies (
      name, owner_user_id, is_active, agency_code, agency_type, description, country_code, logo_url, referral_enabled
    )
    VALUES (
      v_req.proposed_name, v_req.requester_user_id, true, v_code,
      v_track, v_req.description, v_req.country_code, v_req.logo_url, true
    )
    RETURNING id INTO v_agency_id;

    INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method)
    VALUES (v_agency_id, v_req.requester_user_id, 'owner', 'agent');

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
      'Congratulations! Your ' || CASE WHEN v_track = 'ad_agency' THEN 'Advertising Agency' ELSE 'Creator Management Family' END || ' "' || v_req.proposed_name || '" has been approved.'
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
      status = 'rejected', escrow_status = 'refunded', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_rejected',
      'agency',
      'Family Request Update',
      COALESCE(
        'Your family creation request was declined and 100% of escrowed Coins were refunded. Reason: ' || NULLIF(btrim(p_note), ''),
        'Your family creation request was declined and 100% of escrowed Coins were refunded to your wallet.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec, 'agency_id', v_agency_id, 'agency_type', v_track);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_create_agency(text, uuid);
DROP FUNCTION IF EXISTS public.admin_create_agency(text, uuid, text);
CREATE OR REPLACE FUNCTION public.admin_create_agency(
  p_name text,
  p_owner_user_id uuid,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agency_id uuid;
  v_code text;
  v_try int := 0;
  v_track text := CASE WHEN lower(btrim(COALESCE(p_agency_type, ''))) = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;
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

  IF p_owner_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_required');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_owner_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_not_found');
  END IF;

  IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = p_owner_user_id AND left_at IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_already_in_family');
  END IF;

  LOOP
    v_try := v_try + 1;
    IF v_try > 50 THEN
      RAISE EXCEPTION 'failed_to_generate_unique_code';
    END IF;
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.agencies WHERE agency_code = v_code)
          AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_code);
  END LOOP;

  INSERT INTO public.agencies (name, owner_user_id, agency_code, agency_type, referral_enabled, is_active, created_at, updated_at)
  VALUES (btrim(p_name), p_owner_user_id, v_code, v_track, true, true, now(), now())
  RETURNING id INTO v_agency_id;

  INSERT INTO public.agency_memberships (agency_id, user_id, role, joined_at)
  VALUES (v_agency_id, p_owner_user_id, 'owner', now())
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

DROP FUNCTION IF EXISTS public.admin_create_agency_by_profile_id(text, bigint);
DROP FUNCTION IF EXISTS public.admin_create_agency_by_profile_id(text, bigint, text);
CREATE OR REPLACE FUNCTION public.admin_create_agency_by_profile_id(
  p_name text,
  p_owner_profile_id bigint,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_owner_user_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_owner_profile_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_profile_id_required');
  END IF;

  SELECT id INTO v_owner_user_id
  FROM public.profiles
  WHERE profile_id = p_owner_profile_id
  LIMIT 1;

  IF v_owner_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_profile_not_found');
  END IF;

  RETURN public.admin_create_agency(p_name, v_owner_user_id, p_agency_type);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_agency_track(
  p_agency_id uuid,
  p_agency_type text,
  p_referral_enabled boolean DEFAULT true,
  p_custom_referral_rate_pct numeric DEFAULT NULL::numeric,
  p_custom_ad_commission_pct numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_track text := CASE WHEN lower(btrim(COALESCE(p_agency_type, ''))) = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;
  v_ref_rate numeric(5,2);
  v_ad_rate numeric(5,2);
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_custom_referral_rate_pct IS NOT NULL AND (p_custom_referral_rate_pct < 0 OR p_custom_referral_rate_pct > 15) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_referral_rate');
  END IF;
  IF p_custom_ad_commission_pct IS NOT NULL AND (p_custom_ad_commission_pct < 0 OR p_custom_ad_commission_pct > 15) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_ad_commission_rate');
  END IF;

  v_ref_rate := CASE WHEN p_custom_referral_rate_pct IS NULL THEN NULL ELSE round(p_custom_referral_rate_pct, 2) END;
  v_ad_rate := CASE WHEN p_custom_ad_commission_pct IS NULL THEN NULL ELSE round(p_custom_ad_commission_pct, 2) END;

  UPDATE public.agencies
  SET agency_type = v_track,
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
    'referral_enabled', COALESCE(p_referral_enabled, true),
    'custom_referral_rate_pct', v_ref_rate,
    'custom_ad_commission_pct', v_ad_rate
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_my_referral_code()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_cfg jsonb;
  v_dt jsonb;
  v_ref_code text;
  v_ref_rate numeric(5,2);
  v_win_days integer;
  v_ad_rate numeric(5,2);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE owner_user_id = v_uid
    AND is_active = true
    AND banned_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_leader_required');
  END IF;

  v_ref_code := famo_private.ensure_user_referral_code(v_uid);

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);

  IF v_agency.agency_type = 'ad_agency' THEN
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'ad_agency_new_client_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'ad_agency_new_client_window_days')::integer, 90)));
  ELSE
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'creator_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'creator_referral_window_days')::integer, 90)));
  END IF;
  v_ad_rate := COALESCE(v_agency.custom_ad_commission_pct, (v_dt->>'ad_agency_commission_pct')::numeric, 8);

  RETURN jsonb_build_object(
    'success', true,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name,
    'agency_code', v_agency.agency_code,
    'agency_type', v_agency.agency_type,
    'referral_code', v_ref_code,
    'referral_enabled', COALESCE(v_agency.referral_enabled, true),
    'effective_referral_rate_pct', v_ref_rate,
    'effective_window_days', v_win_days,
    'effective_ad_commission_pct', v_ad_rate
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. REFERRAL ATTRIBUTION & RECHARGE COMMISSION ENGINE (SAFE & IDEMPOTENT)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.register_agency_referral(uuid, text);
DROP FUNCTION IF EXISTS public.register_agency_referral(uuid, text, text);
CREATE OR REPLACE FUNCTION public.register_agency_referral(
  p_referred_user_id uuid,
  p_referral_code text,
  p_source_track text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(COALESCE(p_referral_code, '')));
  v_agency public.agencies%rowtype;
  v_agent_user_id uuid;
  v_cfg jsonb;
  v_dt jsonb;
  v_track text;
  v_rate numeric(5,2);
  v_days integer;
BEGIN
  IF v_uid IS NULL OR p_referred_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_code = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_referral_code');
  END IF;

  IF EXISTS (SELECT 1 FROM public.agency_referrals WHERE referred_user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_referred');
  END IF;

  SELECT p.id INTO v_agent_user_id
  FROM public.profiles p
  WHERE upper(btrim(COALESCE(p.referral_code, ''))) = v_code
    AND p.id <> v_uid
  LIMIT 1;

  IF v_agent_user_id IS NOT NULL THEN
    SELECT * INTO v_agency
    FROM public.agencies
    WHERE owner_user_id = v_agent_user_id
      AND is_active = true
      AND banned_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_agency.id IS NULL THEN
    SELECT * INTO v_agency
    FROM public.agencies
    WHERE upper(btrim(COALESCE(agency_code, ''))) = v_code
      AND owner_user_id <> v_uid
      AND is_active = true
      AND banned_at IS NULL
    LIMIT 1;
  END IF;

  IF v_agency.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_referral_code');
  END IF;
  IF NOT COALESCE(v_agency.referral_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'referral_disabled');
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);

  IF lower(btrim(COALESCE(p_source_track, ''))) = 'delegation_link' THEN
    v_track := 'delegation_link';
  ELSIF v_agency.agency_type = 'ad_agency' THEN
    v_track := 'ad_agency';
  ELSE
    v_track := 'creator_management';
  END IF;

  IF v_agency.agency_type = 'ad_agency' THEN
    v_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'ad_agency_new_client_referral_rate_pct')::numeric, 5);
    v_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'ad_agency_new_client_window_days')::integer, 90)));
  ELSE
    v_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'creator_referral_rate_pct')::numeric, 5);
    v_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'creator_referral_window_days')::integer, 90)));
  END IF;
  v_rate := GREATEST(0, LEAST(15, COALESCE(v_rate, 5)));

  INSERT INTO public.agency_referrals (
    agent_user_id, referred_user_id, referral_code, commission_rate, expires_at, is_active,
    agency_id, source_track, window_days
  )
  VALUES (
    v_agency.owner_user_id, v_uid, v_code, v_rate, now() + make_interval(days => v_days), true,
    v_agency.id, v_track, v_days
  )
  ON CONFLICT (referred_user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'agent_user_id', v_agency.owner_user_id,
    'agency_id', v_agency.id,
    'agency_type', v_agency.agency_type,
    'source_track', v_track,
    'commission_rate', v_rate,
    'window_days', v_days
  );
END;
$function$;

DROP FUNCTION IF EXISTS public.process_referral_commission_on_recharge(uuid, integer);
DROP FUNCTION IF EXISTS public.process_referral_commission_on_recharge(uuid, integer, text, text);
CREATE OR REPLACE FUNCTION public.process_referral_commission_on_recharge(
  p_user_id uuid,
  p_coins_purchased integer,
  p_source_kind text DEFAULT 'recharge'::text,
  p_source_ref_id text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_referral RECORD;
  v_agency public.agencies%rowtype;
  v_commission_coins integer;
  v_clean_kind text := COALESCE(NULLIF(btrim(p_source_kind), ''), 'recharge');
  v_clean_ref text := NULLIF(btrim(COALESCE(p_source_ref_id, '')), '');
BEGIN
  IF p_user_id IS NULL OR COALESCE(p_coins_purchased, 0) <= 0 THEN
    RETURN;
  END IF;

  SELECT * INTO v_referral
  FROM public.agency_referrals
  WHERE referred_user_id = p_user_id
    AND is_active = true
    AND expires_at > now()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE (v_referral.agency_id IS NOT NULL AND id = v_referral.agency_id)
     OR (v_referral.agency_id IS NULL AND owner_user_id = v_referral.agent_user_id)
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_agency.id IS NOT NULL AND (NOT COALESCE(v_agency.is_active, false) OR v_agency.banned_at IS NOT NULL OR NOT COALESCE(v_agency.referral_enabled, true)) THEN
    RETURN;
  END IF;

  IF v_clean_ref IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.agency_referral_earnings
    WHERE source_kind = v_clean_kind AND source_ref_id = v_clean_ref
  ) THEN
    RETURN;
  END IF;

  v_commission_coins := floor(p_coins_purchased * COALESCE(v_referral.commission_rate, 0) / 100.0)::integer;
  IF v_commission_coins <= 0 THEN
    RETURN;
  END IF;

  PERFORM public.ensure_wallet(v_referral.agent_user_id);

  UPDATE public.wallets
  SET coins = coins + v_commission_coins,
      updated_at = now()
  WHERE user_id = v_referral.agent_user_id;

  INSERT INTO public.agency_referral_earnings (
    agent_user_id, referred_user_id, recharge_amount_coins, commission_coins, commission_rate,
    agency_id, source_kind, source_ref_id, status
  )
  VALUES (
    v_referral.agent_user_id, p_user_id, p_coins_purchased, v_commission_coins, v_referral.commission_rate,
    v_agency.id, v_clean_kind, v_clean_ref, 'paid'
  );

  INSERT INTO public.wallet_events (
    user_id, event_type, coins_delta, description, meta
  )
  VALUES (
    v_referral.agent_user_id,
    'referral_commission',
    v_commission_coins,
    'Referral commission (' || v_referral.commission_rate || '%) from invited user recharge',
    jsonb_build_object(
      'referred_user_id', p_user_id,
      'agency_id', v_agency.id,
      'recharge_amount_coins', p_coins_purchased,
      'commission_rate', v_referral.commission_rate,
      'source_kind', v_clean_kind,
      'source_ref_id', v_clean_ref
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.recharge_agent_send_coins(
  p_client_profile_id bigint,
  p_amount integer,
  p_note text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_agent_user_id     uuid := auth.uid();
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

  SELECT profile_id
    INTO v_agent_profile_id
  FROM public.recharge_agents
  WHERE user_id = v_agent_user_id
    AND is_active = true FOR UPDATE;

  IF v_agent_profile_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'not_a_recharge_agent');
  END IF;

  SELECT id
    INTO v_client_user_id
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
    agent_user_id,
    agent_profile_id,
    client_user_id,
    client_profile_id,
    amount,
    note
  )
  VALUES (
    v_agent_user_id,
    v_agent_profile_id,
    v_client_user_id,
    p_client_profile_id,
    p_amount,
    coalesce(p_note, '')
  )
  RETURNING id INTO v_transfer_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_client_user_id,
    'recharge_agent_transfer_in',
    p_amount,
    'Recharge from shipping agent',
    jsonb_build_object(
      'agent_user_id', v_agent_user_id,
      'agent_profile_id', v_agent_profile_id,
      'amount', p_amount,
      'note', coalesce(p_note, '')
    )
  );

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_agent_user_id,
    'recharge_agent_transfer_out',
    -p_amount,
    'Sent coins to client',
    jsonb_build_object(
      'client_user_id', v_client_user_id,
      'client_profile_id', p_client_profile_id,
      'amount', p_amount,
      'note', coalesce(p_note, '')
    )
  );

  PERFORM public.process_referral_commission_on_recharge(
    v_client_user_id,
    p_amount,
    'recharge_agent',
    'transfer:' || v_transfer_id::text
  );

  RETURN json_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.service_fulfill_paypal_order(
  p_order_id uuid,
  p_provider_order_id text,
  p_provider_capture_id text,
  p_captured_usd numeric,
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
  v_clean_cap text := NULLIF(btrim(COALESCE(p_provider_capture_id, '')), '');
  v_buyer_name text;
  v_recipient_profile_id bigint;
  v_is_gift boolean;
  v_store_ns constant uuid := '00000000-0000-0000-0000-000000000701'::uuid;
  v_next_ord integer;
  v_item_name text;
  v_item_slot text;
  v_item_rev integer;
  v_item_default_days integer;
  v_store_days integer;
  v_existing_award_id uuid;
  v_existing_expires_at timestamptz;
  v_award_id uuid;
  v_expires_at timestamptz;
  v_vip_res jsonb;
  v_pkg record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_clean_cap IS NULL OR length(v_clean_cap) < 6 THEN
    RAISE EXCEPTION 'invalid_paypal_capture_id' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE (p_order_id IS NOT NULL AND id = p_order_id)
     OR (p_provider_order_id IS NOT NULL AND provider_order_id = p_provider_order_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_order_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'order_id', v_order.id,
      'order_kind', v_order.order_kind,
      'recipient_user_id', v_order.recipient_user_id,
      'award_id', v_order.metadata->>'award_id',
      'slot', v_order.metadata->>'slot',
      'expires_at', v_order.metadata->>'expires_at',
      'duration_days', v_order.store_duration_days
    );
  END IF;

  IF v_order.provider_order_id IS NULL
     OR (p_provider_order_id IS NOT NULL AND btrim(p_provider_order_id) <> v_order.provider_order_id) THEN
    RAISE EXCEPTION 'paypal_provider_order_mismatch' USING ERRCODE = '22023';
  END IF;

  IF round(COALESCE(p_captured_usd, 0), 2) <> round(v_order.amount_usd, 2)
     OR upper(COALESCE(p_captured_currency, '')) <> upper(v_order.currency) THEN
    UPDATE public.payment_orders
    SET status = 'failed',
        metadata = metadata || jsonb_build_object('mismatch', jsonb_build_object('captured_usd', p_captured_usd, 'captured_currency', p_captured_currency))
    WHERE id = v_order.id;
    RAISE EXCEPTION 'paypal_capture_amount_mismatch' USING ERRCODE = '22023';
  END IF;

  v_is_gift := (v_order.buyer_user_id <> v_order.recipient_user_id);

  SELECT COALESCE(NULLIF(btrim(name), ''), 'User #' || profile_id::text)
  INTO v_buyer_name
  FROM public.profiles WHERE id = v_order.buyer_user_id;

  SELECT profile_id INTO v_recipient_profile_id
  FROM public.profiles WHERE id = v_order.recipient_user_id;

  IF v_order.order_kind = 'coin_pack' THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_order.recipient_user_id, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.wallets
    SET coins = coins + v_order.coins_to_credit, updated_at = now()
    WHERE user_id = v_order.recipient_user_id;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.recipient_user_id,
      CASE WHEN v_is_gift THEN 'paypal_coin_gift' ELSE 'paypal_coin_topup' END,
      v_order.coins_to_credit,
      0,
      CASE WHEN v_is_gift
        THEN 'Received ' || v_order.coins_to_credit::text || ' Coins gift via PayPal from ' || v_buyer_name
        ELSE 'PayPal Coin Pack (' || v_order.item_key || '): +' || v_order.coins_to_credit::text || ' Coins'
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd)
    );

    IF COALESCE(v_order.coins_to_credit, 0) > 0 THEN
      PERFORM public.process_referral_commission_on_recharge(
        COALESCE(v_order.buyer_user_id, v_order.recipient_user_id),
        v_order.coins_to_credit,
        'paypal_coin_pack',
        v_order.id::text
      );
    END IF;

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'wallet',
        'Coin Pack Gift Received',
        v_buyer_name || ' sent you ' || v_order.coins_to_credit::text || ' Coins!' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        'PayPal Gift Delivered',
        'Your gift of ' || v_order.coins_to_credit::text || ' Coins was delivered to #' || COALESCE(v_recipient_profile_id::text, '') || '.'
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'wallet',
        'Coins Credited Successfully',
        v_order.coins_to_credit::text || ' Coins were added to your Famo wallet via PayPal.'
      );
    END IF;

  ELSIF v_order.order_kind = 'vip_plan' THEN
    v_vip_res := famo_private.apply_vip_entitlement(
      v_order.recipient_user_id,
      v_order.vip_tier,
      v_order.vip_days,
      v_order.item_key,
      'paypal:' || v_clean_cap
    );

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_vip_gift' ELSE 'paypal_vip_purchase' END,
      0,
      0,
      CASE WHEN v_is_gift
        THEN 'PayPal Gift: ' || v_order.item_key || ' for #' || COALESCE(v_recipient_profile_id::text, '')
        ELSE 'PayPal VIP Subscription: ' || v_order.item_key
      END,
      jsonb_build_object('payment_order_id', v_order.id, 'capture_id', v_clean_cap, 'amount_usd', v_order.amount_usd)
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'vip',
        'VIP Membership Gift Received',
        v_buyer_name || ' gifted you ' || v_order.item_key || ' (' || v_order.vip_days::text || ' days).' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
    ELSE
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.buyer_user_id, 'admin_system', 'vip',
        'VIP Membership Activated',
        'Your ' || v_order.item_key || ' membership is now active for ' || v_order.vip_days::text || ' days via PayPal.'
      );
    END IF;

  ELSIF v_order.order_kind = 'store_item' THEN
    SELECT name_en, slot, COALESCE(revision, 1), default_duration_days
    INTO v_item_name, v_item_slot, v_item_rev, v_item_default_days
    FROM public.store_catalog_items
    WHERE item_code = v_order.item_key;

    v_store_days := CASE
      WHEN (v_order.metadata ? 'store_duration_resolved') THEN v_order.store_duration_days
      ELSE COALESCE(v_order.store_duration_days, v_item_default_days)
    END;

    SELECT ca.id, ca.expires_at
    INTO v_existing_award_id, v_existing_expires_at
    FROM famo_private.cosmetic_awards ca
    WHERE ca.user_id = v_order.recipient_user_id
      AND ca.item_id = v_order.virtual_item_id
      AND ca.revoked_at IS NULL
      AND (ca.expires_at IS NULL OR ca.expires_at > now())
    ORDER BY (ca.expires_at IS NULL) DESC, ca.expires_at DESC NULLS FIRST
    LIMIT 1
    FOR UPDATE;

    IF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NULL THEN
      v_award_id := v_existing_award_id;
      v_expires_at := NULL;
    ELSIF v_existing_award_id IS NOT NULL AND v_existing_expires_at IS NOT NULL THEN
      UPDATE famo_private.cosmetic_awards
      SET expires_at = CASE
            WHEN v_store_days IS NULL THEN NULL
            ELSE GREATEST(expires_at, now()) + make_interval(days => v_store_days)
          END,
          context = context || jsonb_build_object(
            'extended_at', now(),
            'duration_days', v_store_days,
            'capture_id', v_clean_cap,
            'last_buyer_id', v_order.buyer_user_id
          )
      WHERE id = v_existing_award_id
      RETURNING id, expires_at INTO v_award_id, v_expires_at;
    ELSE
      SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
      INTO v_next_ord
      FROM famo_private.cosmetic_awards ca
      WHERE ca.competition_id = v_store_ns
        AND ca.mode = CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END
        AND ca.user_id = v_order.recipient_user_id
        AND ca.rule_id = v_order.virtual_item_id;

      INSERT INTO famo_private.cosmetic_awards (
        user_id, competition_id, mode, rule_id, reward_ordinal,
        item_id, revision, context, granted_at, expires_at
      )
      VALUES (
        v_order.recipient_user_id,
        v_store_ns,
        CASE WHEN v_is_gift THEN 'store_gift' ELSE 'store_purchase' END,
        v_order.virtual_item_id,
        v_next_ord,
        v_order.virtual_item_id,
        COALESCE(v_item_rev, 1),
        jsonb_build_object(
          'item_code', v_order.item_key,
          'buyer_id', v_order.buyer_user_id,
          'capture_id', v_clean_cap,
          'duration_days', v_store_days
        ),
        now(),
        CASE
          WHEN v_store_days IS NULL THEN NULL
          ELSE now() + make_interval(days => v_store_days)
        END
      )
      RETURNING id, expires_at INTO v_award_id, v_expires_at;
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_order.buyer_user_id,
      CASE WHEN v_is_gift THEN 'paypal_store_gift' ELSE 'paypal_store_purchase' END,
      0,
      0,
      'PayPal Store: "' || COALESCE(v_item_name, v_order.item_key) || '"' || COALESCE(' (' || v_store_days::text || 'd)', '') || ' ($' || v_order.amount_usd::text || ')',
      jsonb_build_object(
        'payment_order_id', v_order.id,
        'capture_id', v_clean_cap,
        'award_id', v_award_id,
        'duration_days', v_store_days
      )
    );

    IF v_is_gift THEN
      PERFORM famo_private.send_official_system_notification(
        NULL, v_order.recipient_user_id, 'admin_system', 'store',
        'Store Gift Received',
        v_buyer_name || ' sent you "' || COALESCE(v_item_name, v_order.item_key) || '"' || COALESCE(' (' || v_store_days::text || ' days)', '') || ' from the Famo Store! Equip it in your Inventory.' || COALESCE(' Note: ' || v_order.gift_message, '')
      );
    END IF;

  ELSIF v_order.order_kind = 'agent_package' THEN
    SELECT * INTO v_pkg FROM public.recharge_packages WHERE id = v_order.agent_package_id;

    INSERT INTO public.recharge_agent_topups (agent_user_id, agent_profile_id, amount, reason)
    VALUES (
      v_order.recipient_user_id,
      v_recipient_profile_id,
      v_order.coins_to_credit,
      'PayPal Wholesale Package ' || COALESCE(v_pkg.name, v_order.item_key) || ' (' || v_clean_cap || ')'
    );

    IF v_pkg.id IS NOT NULL THEN
      INSERT INTO public.recharge_package_purchases (
        agent_user_id, package_id, price_paid_usd, base_coins, bonus_coins, total_coins_granted, status
      )
      VALUES (
        v_order.recipient_user_id,
        v_pkg.id,
        v_order.amount_usd,
        v_pkg.base_coins,
        v_order.coins_to_credit - v_pkg.base_coins,
        v_order.coins_to_credit,
        'completed'
      );
    END IF;

    PERFORM famo_private.send_official_system_notification(
      NULL, v_order.recipient_user_id, 'admin_system', 'agency',
      'Wholesale Agent Balance Credited',
      v_order.coins_to_credit::text || ' wholesale Coins were credited to your Recharge Agent inventory via PayPal.'
    );
  END IF;

  UPDATE public.payment_orders
  SET status = 'completed',
      provider_order_id = COALESCE(provider_order_id, p_provider_order_id),
      provider_capture_id = v_clean_cap,
      completed_at = now(),
      metadata = metadata
        || COALESCE(p_raw_meta, '{}'::jsonb)
        || jsonb_strip_nulls(jsonb_build_object(
          'award_id', v_award_id,
          'slot', v_item_slot,
          'expires_at', v_expires_at,
          'store_duration_days', v_store_days
        ))
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_completed', false,
    'order_id', v_order.id,
    'order_kind', v_order.order_kind,
    'coins_credited', v_order.coins_to_credit,
    'vip_tier', v_order.vip_tier,
    'recipient_user_id', v_order.recipient_user_id,
    'award_id', v_award_id,
    'slot', v_item_slot,
    'expires_at', v_expires_at,
    'duration_days', v_store_days
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 7. ADMIN COMMISSION REVERSAL (CHARGEBACK / REFUND CLAWBACK)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reverse_referral_commission(
  p_earning_id bigint,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.agency_referral_earnings%rowtype;
  v_debit integer := 0;
  v_reason text := COALESCE(NULLIF(btrim(p_reason), ''), 'Admin refund/chargeback reversal');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.agency_referral_earnings WHERE id = p_earning_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'earning_not_found'); END IF;
  IF v_row.status = 'reversed' THEN RETURN jsonb_build_object('success', false, 'error', 'already_reversed'); END IF;

  PERFORM public.ensure_wallet(v_row.agent_user_id);
  SELECT LEAST(COALESCE(coins, 0), COALESCE(v_row.commission_coins, 0)) INTO v_debit
  FROM public.wallets WHERE user_id = v_row.agent_user_id FOR UPDATE;

  IF v_debit > 0 THEN
    UPDATE public.wallets SET coins = coins - v_debit, updated_at = now() WHERE user_id = v_row.agent_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_row.agent_user_id, 'referral_commission_reversed', -v_debit,
      'Reversed referral commission #' || p_earning_id || ': ' || v_reason,
      jsonb_build_object('earning_id', p_earning_id, 'original_coins', v_row.commission_coins, 'debited_coins', v_debit, 'admin_id', v_actor)
    );
  END IF;

  UPDATE public.agency_referral_earnings
  SET status = 'reversed', reversed_at = now(), reversed_by = v_actor, reverse_reason = v_reason
  WHERE id = p_earning_id;

  RETURN jsonb_build_object('success', true, 'earning_id', p_earning_id, 'debited_coins', v_debit);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_reverse_ad_agency_commission(
  p_commission_id uuid,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.ad_agency_commissions%rowtype;
  v_debit integer := 0;
  v_reason text := COALESCE(NULLIF(btrim(p_reason), ''), 'Admin campaign commission reversal');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.ad_agency_commissions WHERE id = p_commission_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'commission_not_found'); END IF;
  IF v_row.status = 'reversed' THEN RETURN jsonb_build_object('success', false, 'error', 'already_reversed'); END IF;

  PERFORM public.ensure_wallet(v_row.agency_owner_user_id);
  SELECT LEAST(COALESCE(coins, 0), COALESCE(v_row.commission_coins, 0)) INTO v_debit
  FROM public.wallets WHERE user_id = v_row.agency_owner_user_id FOR UPDATE;

  IF v_debit > 0 THEN
    UPDATE public.wallets SET coins = coins - v_debit, updated_at = now() WHERE user_id = v_row.agency_owner_user_id;
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_row.agency_owner_user_id, 'ad_agency_commission_reversed', -v_debit,
      'Reversed ad agency commission #' || p_commission_id || ': ' || v_reason,
      jsonb_build_object('commission_id', p_commission_id, 'campaign_id', v_row.campaign_id, 'debited_coins', v_debit, 'admin_id', v_actor)
    );
  END IF;

  UPDATE public.ad_agency_commissions
  SET status = 'reversed', reversed_at = now(), reversed_by = v_actor, reverse_reason = v_reason
  WHERE id = p_commission_id;

  RETURN jsonb_build_object('success', true, 'commission_id', p_commission_id, 'debited_coins', v_debit);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 8. AD AGENCY DELEGATIONS & PROMO CARDS RPCS
-- ---------------------------------------------------------------------------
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
  IF v_agency.agency_type <> 'ad_agency' THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_track_required');
  END IF;

  IF p_client_profile_id IS NOT NULL THEN
    SELECT id INTO v_client_id
    FROM public.profiles
    WHERE profile_id = p_client_profile_id
    LIMIT 1;

    IF v_client_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'client_not_found');
    END IF;
    IF v_client_id = v_uid OR v_client_id = v_agency.owner_user_id OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = v_agency.id AND m.user_id = v_client_id AND m.left_at IS NULL
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_member_cannot_be_client');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.ad_agency_delegations
      WHERE agency_id = v_agency.id
        AND client_user_id = v_client_id
        AND status IN ('pending', 'active')
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'delegation_already_exists');
    END IF;

    IF p_business_page_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.business_pages
      WHERE id = p_business_page_id AND owner_user_id = v_client_id AND is_active = true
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
      v_uid,
      v_client_id,
      'ad_delegation_invite',
      'ad_agency_delegation',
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

CREATE OR REPLACE FUNCTION public.get_delegation_invite_preview(p_invite_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_token text := btrim(COALESCE(p_invite_token, ''));
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_ref_code text;
  v_bp public.business_pages%rowtype;
BEGIN
  IF v_token = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_token');
  END IF;

  SELECT * INTO v_del
  FROM public.ad_agency_delegations
  WHERE invite_token = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invite_not_found');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = v_agency.owner_user_id;
  IF v_del.business_page_id IS NOT NULL THEN
    SELECT * INTO v_bp FROM public.business_pages WHERE id = v_del.business_page_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', v_del.id,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name,
    'agency_logo', v_agency.logo_url,
    'agency_code', v_agency.agency_code,
    'agency_type', v_agency.agency_type,
    'referral_code', v_ref_code,
    'origin', v_del.origin,
    'status', v_del.status,
    'scopes', v_del.scopes,
    'note', v_del.note,
    'expires_at', v_del.expires_at,
    'already_accepted', (v_del.status = 'active'),
    'business_page', CASE WHEN v_bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', v_bp.id, 'name', v_bp.name, 'slug', v_bp.slug) END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.client_respond_delegation(
  p_delegation_id uuid DEFAULT NULL::uuid,
  p_invite_token text DEFAULT NULL::text,
  p_decision text DEFAULT 'accept'::text,
  p_business_page_id uuid DEFAULT NULL::uuid,
  p_scopes jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, 'accept')));
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_prof public.profiles%rowtype;
  v_ref_code text;
  v_bp_id uuid;
  v_scopes jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_dec NOT IN ('accept', 'decline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_del
  FROM public.ad_agency_delegations
  WHERE (p_delegation_id IS NOT NULL AND id = p_delegation_id)
     OR (p_invite_token IS NOT NULL AND invite_token = btrim(p_invite_token))
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_found');
  END IF;

  IF v_del.client_user_id IS NOT NULL AND v_del.client_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_del.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_pending', 'status', v_del.status);
  END IF;
  IF v_del.expires_at IS NOT NULL AND v_del.expires_at < now() THEN
    UPDATE public.ad_agency_delegations SET status = 'expired', updated_at = now() WHERE id = v_del.id;
    RETURN jsonb_build_object('success', false, 'error', 'invite_expired');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  IF v_uid = v_agency.owner_user_id OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'team_member_cannot_be_client');
  END IF;

  -- Preserve external-link attribution if this client just registered via the delegation link (even if declining delegation)
  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF v_del.origin = 'external_link' AND v_prof.created_at >= now() - interval '24 hours' THEN
    v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);
    IF v_ref_code IS NOT NULL THEN
      PERFORM public.register_agency_referral(v_uid, v_ref_code, 'delegation_link');
    END IF;
  END IF;

  IF v_dec = 'decline' THEN
    UPDATE public.ad_agency_delegations
    SET client_user_id = COALESCE(client_user_id, v_uid),
        status = 'declined',
        updated_at = now()
    WHERE id = v_del.id;

    RETURN jsonb_build_object('success', true, 'status', 'declined', 'delegation_id', v_del.id);
  END IF;

  v_bp_id := COALESCE(p_business_page_id, v_del.business_page_id);
  IF v_bp_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_bp_id AND owner_user_id = v_uid AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_delegations
    WHERE agency_id = v_agency.id AND client_user_id = v_uid AND status = 'active' AND id <> v_del.id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_already_active');
  END IF;

  v_scopes := COALESCE(
    CASE WHEN p_scopes IS NOT NULL THEN jsonb_build_object(
      'manage_campaigns', COALESCE((p_scopes->>'manage_campaigns')::boolean, true),
      'publish_posts', COALESCE((p_scopes->>'publish_posts')::boolean, true),
      'view_analytics', COALESCE((p_scopes->>'view_analytics')::boolean, true)
    ) ELSE NULL END,
    v_del.scopes
  );

  UPDATE public.ad_agency_delegations
  SET client_user_id = v_uid,
      business_page_id = v_bp_id,
      scopes = v_scopes,
      status = 'active',
      accepted_at = now(),
      updated_at = now()
  WHERE id = v_del.id;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_agency.owner_user_id,
    'ad_delegation_accepted',
    'ad_agency_delegation',
    'Client Delegation Accepted',
    COALESCE(v_prof.name, 'Client #' || COALESCE(v_prof.profile_id::text, '')) || ' approved delegation for "' || v_agency.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'status', 'active', 'delegation_id', v_del.id, 'agency_id', v_agency.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.client_revoke_delegation(p_delegation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_card record;
  v_avail integer;
  v_total_refunded integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id FOR UPDATE;
  IF NOT FOUND OR v_del.client_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_del.status = 'revoked' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_revoked');
  END IF;

  UPDATE public.ad_agency_delegations
  SET status = 'revoked', revoked_at = now(), revoked_by = v_uid, updated_at = now()
  WHERE id = p_delegation_id;

  FOR v_card IN
    SELECT * FROM public.delegated_promo_cards
    WHERE delegation_id = p_delegation_id AND status = 'active'
    FOR UPDATE
  LOOP
    v_avail := GREATEST(0, v_card.total_coins - v_card.spent_coins - v_card.reserved_coins - v_card.refunded_coins);
    IF v_avail > 0 THEN
      PERFORM public.ensure_wallet(v_uid);
      UPDATE public.wallets SET coins = coins + v_avail, updated_at = now() WHERE user_id = v_uid;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_uid, 'promo_card_refund', v_avail,
        'Auto-refund unused Promo Card #' || v_card.card_code || ' on delegation revoke',
        jsonb_build_object('card_id', v_card.id, 'card_code', v_card.card_code, 'delegation_id', p_delegation_id)
      );
      v_total_refunded := v_total_refunded + v_avail;
    END IF;

    UPDATE public.delegated_promo_cards
    SET refunded_coins = refunded_coins + v_avail,
        status = CASE WHEN spent_coins = 0 AND reserved_coins = 0 THEN 'refunded' ELSE 'cancelled' END,
        updated_at = now()
    WHERE id = v_card.id;
  END LOOP;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF v_agency.owner_user_id IS NOT NULL THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_agency.owner_user_id,
      'ad_delegation_revoked',
      'ad_agency_delegation',
      'Client Delegation Revoked',
      'A client revoked delegation for "' || v_agency.name || '". Unused promo card funds were returned to the client.'
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'delegation_id', p_delegation_id, 'refunded_coins', v_total_refunded);
END;
$function$;

CREATE OR REPLACE FUNCTION public.client_purchase_promo_card(
  p_delegation_id uuid,
  p_total_coins integer,
  p_business_page_id uuid DEFAULT NULL::uuid,
  p_allowed_formats text[] DEFAULT NULL::text[],
  p_objective_note text DEFAULT NULL::text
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
  v_wallet public.wallets%rowtype;
  v_amount integer := COALESCE(p_total_coins, 0);
  v_bp_id uuid;
  v_formats text[];
  v_code text;
  v_card_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_amount < 1000 OR v_amount > 10000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_card_amount');
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id FOR UPDATE;
  IF NOT FOUND OR v_del.client_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_del.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  v_bp_id := COALESCE(p_business_page_id, v_del.business_page_id);
  IF v_bp_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_bp_id AND owner_user_id = v_uid AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  SELECT COALESCE(array_agg(f), ARRAY['promoted_post','promoted_room_live','banner','carousel_shelf']::text[])
  INTO v_formats
  FROM unnest(COALESCE(p_allowed_formats, ARRAY['promoted_post','promoted_room_live','banner','carousel_shelf']::text[])) AS f
  WHERE f IN ('promoted_post','promoted_room_live','banner','carousel_shelf');

  IF v_formats IS NULL OR array_length(v_formats, 1) IS NULL THEN
    v_formats := ARRAY['promoted_post','promoted_room_live','banner','carousel_shelf']::text[];
  END IF;

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_amount);
  END IF;

  UPDATE public.wallets SET coins = coins - v_amount, updated_at = now() WHERE user_id = v_uid;

  v_code := 'PROMO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.delegated_promo_cards (
    card_code, delegation_id, agency_id, client_user_id, business_page_id,
    allowed_formats, objective_note, total_coins, status, expires_at
  )
  VALUES (
    v_code, v_del.id, v_agency.id, v_uid, v_bp_id,
    v_formats, NULLIF(btrim(COALESCE(p_objective_note, '')), ''),
    v_amount, 'active', now() + interval '180 days'
  )
  RETURNING id INTO v_card_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid, 'promo_card_purchase', -v_amount,
    'Purchased locked Promo Card #' || v_code || ' for agency ' || v_agency.name,
    jsonb_build_object('card_id', v_card_id, 'card_code', v_code, 'agency_id', v_agency.id, 'delegation_id', v_del.id)
  );

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_agency.owner_user_id,
    'promo_card_received',
    'delegated_promo_card',
    'New Delegated Promo Card',
    'A client allocated Promo Card #' || v_code || ' (' || v_amount::text || ' Coins) to "' || v_agency.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'card_id', v_card_id, 'card_code', v_code, 'total_coins', v_amount);
END;
$function$;

CREATE OR REPLACE FUNCTION public.client_refund_promo_card(p_card_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.delegated_promo_cards%rowtype;
  v_avail integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = p_card_id FOR UPDATE;
  IF NOT FOUND OR v_card.client_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  v_avail := GREATEST(0, v_card.total_coins - v_card.spent_coins - v_card.reserved_coins - v_card.refunded_coins);
  IF v_avail <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_refundable_balance');
  END IF;

  PERFORM public.ensure_wallet(v_uid);
  UPDATE public.wallets SET coins = coins + v_avail, updated_at = now() WHERE user_id = v_uid;

  UPDATE public.delegated_promo_cards
  SET refunded_coins = refunded_coins + v_avail,
      status = CASE WHEN spent_coins = 0 AND reserved_coins = 0 THEN 'refunded' ELSE 'cancelled' END,
      updated_at = now()
  WHERE id = p_card_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid, 'promo_card_refund', v_avail,
    'Refunded unused Promo Card #' || v_card.card_code,
    jsonb_build_object('card_id', v_card.id, 'card_code', v_card.card_code)
  );

  RETURN jsonb_build_object('success', true, 'card_id', p_card_id, 'refunded_coins', v_avail);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 9. DELEGATED CAMPAIGN LAUNCH, CLIENT POSTING & FAMO-FUNDED AD COMMISSION
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.agency_create_delegated_campaign(
  p_promo_card_id uuid,
  p_payload jsonb
)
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
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = p_promo_card_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_found');
  END IF;
  IF v_card.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_active');
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = v_card.delegation_id FOR UPDATE;
  IF NOT FOUND OR v_del.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active');
  END IF;
  IF NOT COALESCE((v_del.scopes->>'manage_campaigns')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_manage_campaigns_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_card.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL OR v_agency.agency_type <> 'ad_agency' THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_campaign_title');
  END IF;

  IF NOT (v_format = ANY(v_card.allowed_formats)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'format_not_allowed_on_card');
  END IF;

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
    IF v_room_id IS NULL AND v_bcast_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'room_or_live_required');
    END IF;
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

  UPDATE public.delegated_promo_cards
  SET reserved_coins = reserved_coins + v_total,
      updated_at = now()
  WHERE id = v_card.id;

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
    v_total,
    'held',
    'pending',
    v_agency.id, v_del.id, v_card.id, v_uid
  )
  RETURNING id INTO v_camp_id;

  IF v_format = 'carousel_shelf' THEN
    FOR v_card_item IN SELECT * FROM jsonb_array_elements(v_cards)
    LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.ad_campaign_cards (
        campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target
      )
      VALUES (
        v_camp_id,
        v_idx,
        COALESCE(v_card_item->>'image_url', ''),
        btrim(COALESCE(v_card_item->>'title', '')),
        NULLIF(btrim(COALESCE(v_card_item->>'description', '')), ''),
        NULLIF(btrim(COALESCE(v_card_item->>'price_label', '')), ''),
        CASE WHEN COALESCE(v_card_item->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room') THEN v_card_item->>'cta_type' ELSE 'url' END,
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_label', '')), ''), 'Learn More'),
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_target', '')), ''), '/business')
      );
    END LOOP;
  END IF;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_card.client_user_id,
    'ad_submitted_by_agency',
    'ad_campaign',
    'Campaign Submitted via Agency',
    'Agency "' || v_agency.name || '" submitted campaign "' || v_title || '" (' || v_total::text || ' Coins) using Promo Card #' || v_card.card_code || '.'
  );

  RETURN jsonb_build_object(
    'success', true,
    'campaign_id', v_camp_id,
    'total_cost_coins', v_total,
    'promo_card_code', v_card.card_code
  );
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
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'caption_required');
  END IF;
  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id;
  IF NOT FOUND OR v_del.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active');
  END IF;
  IF NOT COALESCE((v_del.scopes->>'publish_posts')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_publish_posts_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL OR v_agency.agency_type <> 'ad_agency' THEN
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

  SELECT * INTO v_bp
  FROM public.business_pages
  WHERE id = p_business_page_id
    AND owner_user_id = v_del.client_user_id
    AND COALESCE(is_active, true) = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);
  v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;

  INSERT INTO public.posts (
    user_id, type, caption, visibility, moderation_status, business_page_id
  )
  VALUES (
    v_del.client_user_id, 'text', left(v_final_caption, 2200), v_vis, 'approved', v_bp.id
  )
  RETURNING id INTO v_post_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_del.client_user_id,
    'agency_post_published',
    'post',
    'Business Post Published by Agency',
    'Agency "' || v_agency.name || '" published a new post on your Business Page "' || v_bp.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'post_id', v_post_id, 'url', v_url);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_ad_campaign(
  p_campaign_id uuid,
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

    -- Pay FAMO-funded agency commission automatically on activation (once per campaign)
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
            jsonb_build_object('campaign_id', v_camp.id, 'agency_id', v_agency.id, 'rate_pct', v_rate, 'cost_coins', v_camp.total_cost_coins)
          );

          PERFORM famo_private.send_official_system_notification(
            v_actor,
            v_agency.owner_user_id,
            'ad_agency_commission_paid',
            'ad_campaign',
            'Ad Agency Commission Credited',
            'Your agency earned +' || v_comm::text || ' Coins from FAMO for launching campaign "' || v_camp.title || '".'
          );
        END IF;
      END IF;
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_camp.advertiser_user_id,
      'ad_approved',
      'ad_campaign',
      'Ad Campaign Approved',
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
      admin_note = p_note,
      reviewed_by = v_actor,
      reviewed_at = now()
    WHERE id = p_campaign_id;

    IF v_camp.format = 'promoted_post' AND v_camp.target_post_id IS NOT NULL THEN
      UPDATE public.posts SET is_promoted = false WHERE id = v_camp.target_post_id;
    END IF;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_camp.advertiser_user_id,
      'ad_rejected',
      'ad_campaign',
      'Ad Campaign Update',
      COALESCE(
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed budget was returned. Reason: ' || NULLIF(btrim(p_note), ''),
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed budget was returned.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'status', v_dec, 'agency_commission_coins', v_comm);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 10. HUB READ RPCS (AGENCY GROWTH HUB, CLIENT DELEGATIONS, ADMIN OVERVIEW)
-- ---------------------------------------------------------------------------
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
  v_referrals jsonb := '[]'::jsonb;
  v_ref_earnings jsonb := '[]'::jsonb;
  v_delegations jsonb := '[]'::jsonb;
  v_cards jsonb := '[]'::jsonb;
  v_campaigns jsonb := '[]'::jsonb;
  v_commissions jsonb := '[]'::jsonb;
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
      OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL)
    )
  ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_agency');
  END IF;

  v_is_leader := (v_agency.owner_user_id = v_uid);
  IF v_is_leader THEN
    v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);
  ELSE
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = v_agency.owner_user_id;
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);

  IF v_agency.agency_type = 'ad_agency' THEN
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'ad_agency_new_client_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'ad_agency_new_client_window_days')::integer, 90)));
  ELSE
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'creator_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'creator_referral_window_days')::integer, 90)));
  END IF;
  v_ad_rate := COALESCE(v_agency.custom_ad_commission_pct, (v_dt->>'ad_agency_commission_pct')::numeric, 8);

  IF v_is_leader THEN
    SELECT COALESCE(jsonb_agg(
      to_jsonb(r) || jsonb_build_object(
        'referred_user', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url)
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
    FROM public.agency_referral_earnings e
    JOIN public.profiles p ON p.id = e.referred_user_id
    WHERE e.agent_user_id = v_agency.owner_user_id;
  END IF;

  IF v_agency.agency_type = 'ad_agency' THEN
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

CREATE OR REPLACE FUNCTION public.get_my_client_delegations()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'delegations', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(d) || jsonb_build_object(
          'agency', jsonb_build_object('id', a.id, 'name', a.name, 'agency_code', a.agency_code, 'agency_type', a.agency_type, 'logo_url', a.logo_url),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
        ) ORDER BY (d.status = 'pending') DESC, d.created_at DESC
      )
      FROM public.ad_agency_delegations d
      JOIN public.agencies a ON a.id = d.agency_id
      LEFT JOIN public.business_pages bp ON bp.id = d.business_page_id
      WHERE d.client_user_id = v_uid
    ), '[]'::jsonb),
    'promo_cards', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(cd) || jsonb_build_object(
          'available_coins', GREATEST(0, cd.total_coins - cd.spent_coins - cd.reserved_coins - cd.refunded_coins),
          'agency', jsonb_build_object('id', a.id, 'name', a.name, 'agency_code', a.agency_code),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
        ) ORDER BY cd.created_at DESC
      )
      FROM public.delegated_promo_cards cd
      JOIN public.agencies a ON a.id = cd.agency_id
      LEFT JOIN public.business_pages bp ON bp.id = cd.business_page_id
      WHERE cd.client_user_id = v_uid
    ), '[]'::jsonb),
    'campaigns', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(c) || jsonb_build_object(
          'delegated_agency_name', a.name,
          'promo_card_code', pc.card_code,
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
        ) ORDER BY c.created_at DESC
      )
      FROM public.ad_campaigns c
      LEFT JOIN public.agencies a ON a.id = c.delegated_agency_id
      LEFT JOIN public.delegated_promo_cards pc ON pc.id = c.promo_card_id
      LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
      WHERE c.advertiser_user_id = v_uid
        AND c.delegated_agency_id IS NOT NULL
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_my_ad_campaigns()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_agg(
    to_jsonb(c) || jsonb_build_object(
      'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'logo_url', bp.logo_url, 'category', bp.category, 'is_verified', bp.is_verified) END,
      'delegated_agency_name', a.name,
      'promo_card_code', pc.card_code,
      'launched_by_agency', (c.delegated_agency_id IS NOT NULL),
      'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = c.id), '[]'::jsonb)
    )
    ORDER BY c.created_at DESC
  ), '[]'::jsonb)
  FROM public.ad_campaigns c
  LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
  LEFT JOIN public.agencies a ON a.id = c.delegated_agency_id
  LEFT JOIN public.delegated_promo_cards pc ON pc.id = c.promo_card_id
  WHERE c.advertiser_user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_phase6_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
  v_default_ad_rate numeric;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_ads_verification')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_default_ad_rate := COALESCE((v_cfg #>> '{dual_track_agencies,ad_agency_commission_pct}')::numeric, 8);

  RETURN jsonb_build_object(
    'config', v_cfg,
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
          'delegated_agency', CASE WHEN ag.id IS NULL THEN NULL ELSE jsonb_build_object('id', ag.id, 'name', ag.name, 'agency_code', ag.agency_code) END,
          'promo_card_code', pc.card_code,
          'estimated_commission_coins', CASE
            WHEN ag.id IS NULL THEN 0
            WHEN c.agency_commission_coins > 0 THEN c.agency_commission_coins
            ELSE floor(c.total_cost_coins * COALESCE(ag.custom_ad_commission_pct, v_default_ad_rate) / 100.0)::integer
          END,
          'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = c.id), '[]'::jsonb)
        )
        ORDER BY (c.status = 'pending') DESC, c.created_at DESC
      )
      FROM public.ad_campaigns c
      JOIN public.profiles p ON p.id = c.advertiser_user_id
      LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
      LEFT JOIN public.agencies ag ON ag.id = c.delegated_agency_id
      LEFT JOIN public.delegated_promo_cards pc ON pc.id = c.promo_card_id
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_get_dual_track_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;

  RETURN jsonb_build_object(
    'config', COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb),
    'agencies', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'is_active', a.is_active,
          'referral_enabled', COALESCE(a.referral_enabled, true),
          'custom_referral_rate_pct', a.custom_referral_rate_pct,
          'custom_ad_commission_pct', a.custom_ad_commission_pct,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'referral_code', p.referral_code),
          'members_count', (SELECT count(*) FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL),
          'referrals_count', (SELECT count(*) FROM public.agency_referrals r WHERE r.agent_user_id = a.owner_user_id AND r.is_active = true),
          'active_delegations_count', (SELECT count(*) FROM public.ad_agency_delegations d WHERE d.agency_id = a.id AND d.status = 'active'),
          'referral_coins_paid', COALESCE((SELECT sum(e.commission_coins) FROM public.agency_referral_earnings e WHERE e.agent_user_id = a.owner_user_id AND e.status = 'paid'), 0),
          'ad_coins_paid', COALESCE((SELECT sum(cm.commission_coins) FROM public.ad_agency_commissions cm WHERE cm.agency_id = a.id AND cm.status = 'paid'), 0)
        )
        ORDER BY a.created_at DESC
      )
      FROM public.agencies a
      JOIN public.profiles p ON p.id = a.owner_user_id
    ), '[]'::jsonb),
    'delegations', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(d) || jsonb_build_object(
          'agency_name', a.name,
          'client', CASE WHEN cp.id IS NULL THEN NULL ELSE jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name) END,
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name) END
        )
        ORDER BY d.created_at DESC
      )
      FROM (SELECT * FROM public.ad_agency_delegations ORDER BY created_at DESC LIMIT 100) d
      JOIN public.agencies a ON a.id = d.agency_id
      LEFT JOIN public.profiles cp ON cp.id = d.client_user_id
      LEFT JOIN public.business_pages bp ON bp.id = d.business_page_id
    ), '[]'::jsonb),
    'promo_cards', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(pc) || jsonb_build_object(
          'available_coins', GREATEST(0, pc.total_coins - pc.spent_coins - pc.reserved_coins - pc.refunded_coins),
          'agency_name', a.name,
          'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name) END
        )
        ORDER BY pc.created_at DESC
      )
      FROM (SELECT * FROM public.delegated_promo_cards ORDER BY created_at DESC LIMIT 100) pc
      JOIN public.agencies a ON a.id = pc.agency_id
      JOIN public.profiles cp ON cp.id = pc.client_user_id
      LEFT JOIN public.business_pages bp ON bp.id = pc.business_page_id
    ), '[]'::jsonb),
    'referral_earnings', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(e) || jsonb_build_object(
          'agent', jsonb_build_object('id', ap.id, 'profile_id', ap.profile_id, 'name', ap.name),
          'referred_user', jsonb_build_object('id', rp.id, 'profile_id', rp.profile_id, 'name', rp.name)
        )
        ORDER BY e.created_at DESC
      )
      FROM (SELECT * FROM public.agency_referral_earnings ORDER BY created_at DESC LIMIT 100) e
      JOIN public.profiles ap ON ap.id = e.agent_user_id
      JOIN public.profiles rp ON rp.id = e.referred_user_id
    ), '[]'::jsonb),
    'ad_commissions', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(cm) || jsonb_build_object(
          'agency_name', a.name,
          'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
          'campaign_title', ac.title,
          'promo_card_code', pc.card_code
        )
        ORDER BY cm.created_at DESC
      )
      FROM (SELECT * FROM public.ad_agency_commissions ORDER BY created_at DESC LIMIT 100) cm
      JOIN public.agencies a ON a.id = cm.agency_id
      JOIN public.profiles cp ON cp.id = cm.client_user_id
      JOIN public.ad_campaigns ac ON ac.id = cm.campaign_id
      LEFT JOIN public.delegated_promo_cards pc ON pc.id = cm.promo_card_id
    ), '[]'::jsonb)
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 11. FUNCTION EXECUTION GRANTS
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION famo_private.ensure_user_referral_code(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_family_creation_request(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_family_creation_request(text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_create_agency(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_agency(text, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_create_agency_by_profile_id(text, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_agency_by_profile_id(text, bigint, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_agency_track(uuid, text, boolean, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_agency_track(uuid, text, boolean, numeric, numeric) TO authenticated;

REVOKE ALL ON FUNCTION public.ensure_my_referral_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_my_referral_code() TO authenticated;

REVOKE ALL ON FUNCTION public.register_agency_referral(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_agency_referral(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.process_referral_commission_on_recharge(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_referral_commission_on_recharge(uuid, integer, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_reverse_referral_commission(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reverse_referral_commission(bigint, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reverse_ad_agency_commission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reverse_ad_agency_commission(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.ad_agency_create_delegation_invite(bigint, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ad_agency_create_delegation_invite(bigint, uuid, jsonb, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_delegation_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_delegation_invite_preview(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.client_respond_delegation(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_respond_delegation(uuid, text, text, uuid, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.client_revoke_delegation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_revoke_delegation(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.client_purchase_promo_card(uuid, integer, uuid, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_purchase_promo_card(uuid, integer, uuid, text[], text) TO authenticated;

REVOKE ALL ON FUNCTION public.client_refund_promo_card(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_refund_promo_card(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.agency_create_delegated_campaign(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agency_create_delegated_campaign(uuid, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.agency_publish_business_page_post(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agency_publish_business_page_post(uuid, uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_agency_growth_hub() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_agency_growth_hub() TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_client_delegations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_client_delegations() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_dual_track_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dual_track_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.list_my_active_broadcasts()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('id', b.id, 'title', b.title, 'state', b.state)
      ORDER BY b.created_at DESC
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT id, title, state, created_at
    FROM famo_private.broadcasts
    WHERE auth.uid() IS NOT NULL
      AND host_id = auth.uid()
      AND state <> 'ended'
    ORDER BY created_at DESC
    LIMIT 10
  ) b;
$function$;

REVOKE ALL ON FUNCTION public.list_my_active_broadcasts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_active_broadcasts() TO authenticated;

NOTIFY pgrst, 'reload schema';

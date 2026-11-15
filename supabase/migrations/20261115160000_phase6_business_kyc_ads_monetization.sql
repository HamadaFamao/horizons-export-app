-- Phase 6: Independent Business Pages, Live-Camera KYC Verification, Self-Serve Family Creation,
-- Self-Serve Ads Center (4 Formats + AdSense Readiness), Creator 3-Stage Monetization & Gift-Box Gating,
-- Post-Gift Agency Commission Audit Fix, and Unified $100 Minimum Payout (Individual & Delegated Family Group).

BEGIN;

-- ============================================================================
-- 1. STORAGE BUCKETS & ACCESS POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kyc-verifications',
  'kyc-verifications',
  false,
  15728640,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'business-assets',
  'business-assets',
  true,
  15728640,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS kyc_verifications_insert_own ON storage.objects;
CREATE POLICY kyc_verifications_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kyc-verifications'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS kyc_verifications_select_own_or_admin ON storage.objects;
CREATE POLICY kyc_verifications_select_own_or_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'kyc-verifications'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR COALESCE(public.is_admin(auth.uid()), false)
    )
  );

DROP POLICY IF EXISTS business_assets_select_public ON storage.objects;
CREATE POLICY business_assets_select_public ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'business-assets');

DROP POLICY IF EXISTS business_assets_write_own ON storage.objects;
CREATE POLICY business_assets_write_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'business-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS business_assets_update_own ON storage.objects;
CREATE POLICY business_assets_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'business-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'business-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS business_assets_delete_own ON storage.objects;
CREATE POLICY business_assets_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'business-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- 2. EXPAND NOTIFICATIONS CHECK + AUDIT FIXES ON CATALOG & APP SETTINGS
-- ============================================================================
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY[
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
    'system_notice'::text
  ]));

-- Audit Fix C: Lucky gift #77 (cost = 300, is_lucky = true) must award 10% = 30 gems
UPDATE public.gift_catalog
SET gems_awarded = 30
WHERE id = 77 AND is_lucky = true AND cost = 300 AND gems_awarded <> 30;

-- Align app_settings rate constants with reference payout schedule (1,000 Coins = $1.00)
INSERT INTO public.app_settings (key, value)
VALUES ('withdrawal_gems_to_usd_rate', '0.0005')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO public.app_settings (key, value)
VALUES ('withdrawal_usd_to_coins_rate', '1000')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- ============================================================================
-- 3. UNIFIED PHASE 6 PLATFORM CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.phase6_platform_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  config jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

INSERT INTO public.phase6_platform_config (id, config)
VALUES (
  1,
  jsonb_build_object(
    'coins_per_usd', 1000,
    'leader_commission_rate', 0.20,
    'leader_gem_usd_rate', 0.0005,
    'min_withdrawal_usd', 100,
    'kyc_fees', jsonb_build_object(
      'personal_coins', 2000,
      'business_page_coins', 5000,
      'family_creation_coins', 5000
    ),
    'ad_pricing', jsonb_build_object(
      'daily_rates_coins', jsonb_build_object(
        'promoted_post', 1500,
        'promoted_room_live', 2500,
        'banner', 3000,
        'carousel_shelf', 4000
      ),
      'geo_multipliers', jsonb_build_object(
        'single_country', 1.0,
        'multi_country', 1.4,
        'global', 1.8
      ),
      'default_disclosure_ar', 'عرض شريك',
      'default_disclosure_en', 'Partner Spotlight'
    ),
    'adsense', jsonb_build_object(
      'enabled', false,
      'publisher_id', 'ca-pub-3507071828588353',
      'feed_slot_id', '',
      'banner_slot_id', '',
      'feed_interval', 9
    ),
    'creator_tiers', jsonb_build_object(
      'tier1_post_gifts', jsonb_build_object(
        'min_followers', 100,
        'min_video_views', 1000,
        'min_broadcast_hours', 0,
        'min_room_level', 1,
        'require_clean_standing', true,
        'require_verified', false
      ),
      'tier2_view_rewards', jsonb_build_object(
        'min_followers', 1000,
        'min_video_views', 10000,
        'min_broadcast_hours', 5,
        'min_room_level', 3,
        'require_clean_standing', true,
        'require_verified', false,
        'gems_per_1000_views', 200
      ),
      'tier3_profile_gifts', jsonb_build_object(
        'min_followers', 10000,
        'min_video_views', 100000,
        'min_broadcast_hours', 30,
        'min_room_level', 10,
        'require_clean_standing', true,
        'require_verified', true
      )
    ),
    'recharge_agent_bulk_tiers', jsonb_build_array(
      jsonb_build_object('min_usd', 1000, 'max_usd', 4999, 'bonus_percent', 10, 'base_coins', 1000000, 'bonus_coins', 100000),
      jsonb_build_object('min_usd', 5000, 'max_usd', 9999, 'bonus_percent', 15, 'base_coins', 5000000, 'bonus_coins', 750000),
      jsonb_build_object('min_usd', 10000, 'max_usd', 19999, 'bonus_percent', 20, 'base_coins', 10000000, 'bonus_coins', 2000000),
      jsonb_build_object('min_usd', 20000, 'max_usd', NULL, 'bonus_percent', 25, 'base_coins', 20000000, 'bonus_coins', 5000000)
    )
  )
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.phase6_platform_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS phase6_config_select_all ON public.phase6_platform_config;
CREATE POLICY phase6_config_select_all ON public.phase6_platform_config
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.get_phase6_config()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT config FROM public.phase6_platform_config WHERE id = 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_phase6_config() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_phase6_config(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_current jsonb;
  v_next jsonb;
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'invalid_config_patch';
  END IF;

  SELECT config INTO v_current FROM public.phase6_platform_config WHERE id = 1 FOR UPDATE;
  v_next := COALESCE(v_current, '{}'::jsonb) || p_patch;

  UPDATE public.phase6_platform_config
  SET config = v_next, updated_at = now(), updated_by = v_actor
  WHERE id = 1;

  RETURN jsonb_build_object('success', true, 'config', v_next);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_phase6_config(jsonb) TO authenticated;

-- ============================================================================
-- 4. PILLAR 1: INDEPENDENT BUSINESS PAGES + KYC VERIFICATION + FAMILY REQUESTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.business_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  category text NOT NULL CHECK (category IN (
    'restaurant_cafe', 'store', 'creative_content', 'services',
    'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other'
  )),
  tagline text,
  bio text,
  logo_url text,
  cover_url text,
  country_code text,
  city text,
  address text,
  working_hours text,
  website_url text,
  phone text,
  email text,
  cta_type text NOT NULL DEFAULT 'chat' CHECK (cta_type IN ('chat', 'website', 'phone', 'email', 'store')),
  cta_label text,
  cta_value text,
  is_verified boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  followers_count integer NOT NULL DEFAULT 0,
  views_count integer NOT NULL DEFAULT 0,
  clicks_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_pages_owner ON public.business_pages(owner_user_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_business_pages_category ON public.business_pages(category) WHERE is_active;

ALTER TABLE public.business_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS business_pages_select_policy ON public.business_pages;
CREATE POLICY business_pages_select_policy ON public.business_pages
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    OR owner_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE OR REPLACE FUNCTION famo_private.guard_business_pages()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_verified := false;
      NEW.is_demo := false;
      NEW.followers_count := 0;
      NEW.views_count := 0;
      NEW.clicks_count := 0;
    ELSE
      NEW.is_verified := OLD.is_verified;
      NEW.is_demo := OLD.is_demo;
      NEW.followers_count := OLD.followers_count;
      NEW.views_count := OLD.views_count;
      NEW.clicks_count := OLD.clicks_count;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_business_pages ON public.business_pages;
CREATE TRIGGER trg_guard_business_pages
  BEFORE INSERT OR UPDATE ON public.business_pages
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_business_pages();

CREATE TABLE IF NOT EXISTS public.business_page_followers (
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (page_id, user_id)
);

ALTER TABLE public.business_page_followers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_page_followers_select ON public.business_page_followers;
CREATE POLICY business_page_followers_select ON public.business_page_followers
  FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.business_page_events (
  id bigserial PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  viewer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('view', 'cta_click')),
  event_day date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_business_page_events_daily
  ON public.business_page_events(page_id, viewer_user_id, event_type, event_day)
  WHERE viewer_user_id IS NOT NULL;

ALTER TABLE public.business_page_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_page_events_select_owner ON public.business_page_events;
CREATE POLICY business_page_events_select_owner ON public.business_page_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.business_pages bp WHERE bp.id = page_id AND bp.owner_user_id = auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

-- Attach business_page_id to posts, live_rooms, broadcasts
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_posts_business_page ON public.posts(business_page_id) WHERE business_page_id IS NOT NULL;

ALTER TABLE public.live_rooms ADD COLUMN IF NOT EXISTS business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL;
ALTER TABLE famo_private.broadcasts ADD COLUMN IF NOT EXISTS business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION famo_private.guard_live_rooms_business_page()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF NEW.business_page_id IS NOT NULL AND current_user IN ('anon', 'authenticated') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = NEW.business_page_id
        AND bp.owner_user_id = NEW.owner_user_id
        AND bp.is_active = true
    ) THEN
      RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_live_rooms_business_page ON public.live_rooms;
CREATE TRIGGER trg_guard_live_rooms_business_page
  BEFORE INSERT OR UPDATE ON public.live_rooms
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_live_rooms_business_page();

-- KYC Verification Requests
CREATE TABLE IF NOT EXISTS public.kyc_verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('user', 'business_page')),
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE CASCADE,
  full_legal_name text NOT NULL CHECK (char_length(btrim(full_legal_name)) BETWEEN 2 AND 120),
  document_type text NOT NULL CHECK (document_type IN ('national_id', 'passport', 'driver_license', 'commercial_register')),
  document_country text,
  document_front_path text NOT NULL,
  document_back_path text,
  live_selfie_with_id_path text NOT NULL,
  capture_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  fee_coins integer NOT NULL CHECK (fee_coins >= 0),
  escrow_status text NOT NULL DEFAULT 'held' CHECK (escrow_status IN ('held', 'finalized', 'refunded')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kyc_requests_requester ON public.kyc_verification_requests(requester_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kyc_requests_status ON public.kyc_verification_requests(status, created_at DESC);

ALTER TABLE public.kyc_verification_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS kyc_requests_select_own_or_admin ON public.kyc_verification_requests;
CREATE POLICY kyc_requests_select_own_or_admin ON public.kyc_verification_requests
  FOR SELECT TO authenticated
  USING (requester_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

-- Self-Serve Family Creation Requests (requires verified user)
CREATE TABLE IF NOT EXISTS public.family_creation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_name text NOT NULL CHECK (char_length(btrim(proposed_name)) BETWEEN 2 AND 60),
  description text,
  country_code text,
  logo_url text,
  fee_coins integer NOT NULL CHECK (fee_coins >= 0),
  escrow_status text NOT NULL DEFAULT 'held' CHECK (escrow_status IN ('held', 'finalized', 'refunded')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_agency_id uuid REFERENCES public.agencies(id) ON DELETE SET NULL,
  admin_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_requests_requester ON public.family_creation_requests(requester_user_id, created_at DESC);
ALTER TABLE public.family_creation_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS family_requests_select_own_or_admin ON public.family_creation_requests;
CREATE POLICY family_requests_select_own_or_admin ON public.family_creation_requests
  FOR SELECT TO authenticated
  USING (requester_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

-- Business Page RPCs
CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_category text := lower(btrim(COALESCE(p_payload->>'category', 'other')));
  v_slug text;
  v_existing public.business_pages%rowtype;
  v_saved public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_name');
  END IF;
  IF v_category NOT IN ('restaurant_cafe', 'store', 'creative_content', 'services', 'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.business_pages WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR (v_existing.owner_user_id <> v_uid AND NOT COALESCE(public.is_admin(v_uid), false)) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;

    UPDATE public.business_pages SET
      name = v_name,
      category = v_category,
      tagline = NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      bio = NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      logo_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''), logo_url),
      cover_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''), cover_url),
      country_code = NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      city = NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      address = NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      working_hours = NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      website_url = NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      phone = NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      email = NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      cta_type = CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE cta_type END,
      cta_label = NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      cta_value = NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_saved;
  ELSE
    v_slug := regexp_replace(lower(COALESCE(NULLIF(btrim(p_payload->>'slug'), ''), v_name)), '[^a-z0-9]+', '-', 'g');
    v_slug := trim(both '-' FROM v_slug);
    IF v_slug = '' OR char_length(v_slug) < 2 THEN
      v_slug := 'biz';
    END IF;
    v_slug := left(v_slug, 40) || '-' || substr(gen_random_uuid()::text, 1, 6);

    INSERT INTO public.business_pages (
      owner_user_id, slug, name, category, tagline, bio, logo_url, cover_url,
      country_code, city, address, working_hours, website_url, phone, email,
      cta_type, cta_label, cta_value
    )
    VALUES (
      v_uid,
      v_slug,
      v_name,
      v_category,
      NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''),
      NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE 'chat' END,
      NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), '')
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_saved));
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_business_page(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_business_pages(
  p_owner_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY is_verified DESC, followers_count DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      bp.is_verified,
      bp.followers_count,
      bp.created_at,
      to_jsonb(bp) || jsonb_build_object(
        'owner', jsonb_build_object('id', pr.id, 'profile_id', pr.profile_id, 'name', pr.name, 'avatar_url', pr.avatar_url),
        'is_following', (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.business_page_followers f WHERE f.page_id = bp.id AND f.user_id = auth.uid()))
      ) AS row_json
    FROM public.business_pages bp
    JOIN public.profiles pr ON pr.id = bp.owner_user_id
    WHERE (bp.is_active = true OR bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
      AND (p_owner_id IS NULL OR bp.owner_user_id = p_owner_id)
      AND (p_category IS NULL OR p_category = '' OR p_category = 'all' OR bp.category = p_category)
      AND (
        p_search IS NULL OR btrim(p_search) = '' OR
        bp.name ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.tagline, '') ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.city, '') ILIKE '%' || btrim(p_search) || '%'
      )
    ORDER BY bp.is_verified DESC, bp.followers_count DESC, bp.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 30), 100))
  ) q;
$$;

GRANT EXECUTE ON FUNCTION public.list_business_pages(uuid, text, text, integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_page public.business_pages%rowtype;
  v_owner record;
  v_is_following boolean := false;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (bp.is_active = true OR bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT id, profile_id, name, avatar_url, verified INTO v_owner
  FROM public.profiles WHERE id = v_page.owner_user_id;

  IF auth.uid() IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = auth.uid()
    ) INTO v_is_following;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'page', to_jsonb(v_page) || jsonb_build_object(
      'owner', to_jsonb(v_owner),
      'is_following', v_is_following,
      'is_owner', (auth.uid() IS NOT NULL AND auth.uid() = v_page.owner_user_id)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_business_page_detail(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.toggle_follow_business_page(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_following boolean;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF EXISTS (SELECT 1 FROM public.business_page_followers WHERE page_id = p_page_id AND user_id = v_uid) THEN
    DELETE FROM public.business_page_followers WHERE page_id = p_page_id AND user_id = v_uid;
    v_following := false;
  ELSE
    INSERT INTO public.business_page_followers (page_id, user_id) VALUES (p_page_id, v_uid) ON CONFLICT DO NOTHING;
    v_following := true;
  END IF;

  SELECT count(*)::integer INTO v_count FROM public.business_page_followers WHERE page_id = p_page_id;
  UPDATE public.business_pages SET followers_count = v_count, updated_at = now() WHERE id = p_page_id;

  RETURN jsonb_build_object('success', true, 'following', v_following, 'followers_count', v_count);
END;
$$;

GRANT EXECUTE ON FUNCTION public.toggle_follow_business_page(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_business_page_event(p_page_id uuid, p_event_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF p_event_type NOT IN ('view', 'cta_click') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event_type');
  END IF;
  IF EXISTS (SELECT 1 FROM public.business_pages WHERE id = p_page_id AND owner_user_id = v_uid) THEN
    RETURN jsonb_build_object('success', true, 'counted', false);
  END IF;

  IF v_uid IS NOT NULL THEN
    INSERT INTO public.business_page_events (page_id, viewer_user_id, event_type)
    VALUES (p_page_id, v_uid, p_event_type)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', true, 'counted', false);
    END IF;
  END IF;

  IF p_event_type = 'view' THEN
    UPDATE public.business_pages SET views_count = views_count + 1 WHERE id = p_page_id;
  ELSE
    UPDATE public.business_pages SET clicks_count = clicks_count + 1 WHERE id = p_page_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'counted', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_business_page_event(uuid, text) TO anon, authenticated;

-- KYC & Family Request RPCs
CREATE OR REPLACE FUNCTION public.submit_kyc_verification_request(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target_type text := lower(btrim(COALESCE(p_payload->>'target_type', 'user')));
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_full_name text := btrim(COALESCE(p_payload->>'full_legal_name', ''));
  v_doc_type text := lower(btrim(COALESCE(p_payload->>'document_type', 'national_id')));
  v_doc_country text := NULLIF(upper(left(btrim(COALESCE(p_payload->>'document_country', '')), 2)), '');
  v_front text := NULLIF(btrim(COALESCE(p_payload->>'document_front_path', '')), '');
  v_back text := NULLIF(btrim(COALESCE(p_payload->>'document_back_path', '')), '');
  v_selfie text := NULLIF(btrim(COALESCE(p_payload->>'live_selfie_with_id_path', '')), '');
  v_meta jsonb := COALESCE(p_payload->'capture_metadata', '{}'::jsonb);
  v_cfg jsonb;
  v_fee integer;
  v_wallet public.wallets%rowtype;
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_target_type NOT IN ('user', 'business_page') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;
  IF v_doc_type NOT IN ('national_id', 'passport', 'driver_license', 'commercial_register') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_document_type');
  END IF;
  IF char_length(v_full_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_legal_name');
  END IF;
  IF v_front IS NULL OR v_selfie IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'kyc_documents_required');
  END IF;
  IF COALESCE(v_meta->>'captured_via', '') <> 'famo_live_camera' THEN
    RETURN jsonb_build_object('success', false, 'error', 'live_camera_capture_required');
  END IF;

  IF v_target_type = 'business_page' THEN
    IF v_page_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.business_pages bp WHERE bp.id = v_page_id AND bp.owner_user_id = v_uid AND bp.is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    IF EXISTS (SELECT 1 FROM public.business_pages WHERE id = v_page_id AND is_verified = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'already_verified');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.kyc_verification_requests
      WHERE business_page_id = v_page_id AND status = 'pending'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'kyc_request_already_pending');
    END IF;
  ELSE
    v_page_id := NULL;
    IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND verified = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'already_verified');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.kyc_verification_requests
      WHERE requester_user_id = v_uid AND target_type = 'user' AND status = 'pending'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'kyc_request_already_pending');
    END IF;
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_fee := CASE WHEN v_target_type = 'business_page'
    THEN COALESCE((v_cfg #>> '{kyc_fees,business_page_coins}')::integer, 5000)
    ELSE COALESCE((v_cfg #>> '{kyc_fees,personal_coins}')::integer, 2000)
  END;

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_fee);
  END IF;

  IF v_fee > 0 THEN
    UPDATE public.wallets SET coins = coins - v_fee, updated_at = now() WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.kyc_verification_requests (
    requester_user_id, target_type, business_page_id, full_legal_name, document_type,
    document_country, document_front_path, document_back_path, live_selfie_with_id_path,
    capture_metadata, fee_coins, escrow_status, status
  )
  VALUES (
    v_uid, v_target_type, v_page_id, v_full_name, v_doc_type,
    v_doc_country, v_front, v_back, v_selfie,
    v_meta, v_fee, 'held', 'pending'
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'kyc_verification_escrow',
    -v_fee,
    'KYC verification escrow #' || v_req_id,
    jsonb_build_object('request_id', v_req_id, 'target_type', v_target_type, 'business_page_id', v_page_id)
  );

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'fee_coins', v_fee);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_kyc_verification_request(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_family_creation_request(
  p_proposed_name text,
  p_description text DEFAULT NULL,
  p_country_code text DEFAULT NULL,
  p_logo_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(COALESCE(p_proposed_name, ''));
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
  IF NOT COALESCE(v_prof.verified, false) THEN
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
    requester_user_id, proposed_name, description, country_code, logo_url, fee_coins, escrow_status, status
  )
  VALUES (
    v_uid, v_name, NULLIF(btrim(COALESCE(p_description, '')), ''),
    NULLIF(upper(left(btrim(COALESCE(p_country_code, '')), 2)), ''),
    NULLIF(btrim(COALESCE(p_logo_url, '')), ''),
    v_fee, 'held', 'pending'
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'family_creation_escrow',
    -v_fee,
    'Family creation request escrow #' || v_req_id,
    jsonb_build_object('request_id', v_req_id, 'proposed_name', v_name)
  );

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'fee_coins', v_fee);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_family_creation_request(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_kyc_and_family_requests()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT jsonb_build_object(
    'kyc_requests', COALESCE((
      SELECT jsonb_agg(to_jsonb(k) ORDER BY k.created_at DESC)
      FROM public.kyc_verification_requests k
      WHERE k.requester_user_id = auth.uid()
    ), '[]'::jsonb),
    'family_requests', COALESCE((
      SELECT jsonb_agg(to_jsonb(f) ORDER BY f.created_at DESC)
      FROM public.family_creation_requests f
      WHERE f.requester_user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_my_kyc_and_family_requests() TO authenticated;

-- ============================================================================
-- 5. PILLAR 2: SELF-SERVE ADS CENTER (4 FORMATS + ADSENSE READINESS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_page_id uuid REFERENCES public.business_pages(id) ON DELETE SET NULL,
  format text NOT NULL CHECK (format IN ('promoted_post', 'promoted_room_live', 'banner', 'carousel_shelf')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 100),
  subtitle text,
  disclosure_label text NOT NULL DEFAULT 'عرض شريك',
  target_post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL,
  target_room_id uuid REFERENCES public.live_rooms(id) ON DELETE SET NULL,
  target_broadcast_id uuid,
  banner_image_url text,
  cta_type text NOT NULL DEFAULT 'url' CHECK (cta_type IN ('url', 'business_page', 'chat', 'post', 'room', 'live')),
  cta_label text,
  cta_target text,
  geo_scope text NOT NULL DEFAULT 'single_country' CHECK (geo_scope IN ('single_country', 'multi_country', 'global')),
  target_countries text[] NOT NULL DEFAULT '{}'::text[],
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 90),
  daily_rate_coins integer NOT NULL,
  geo_multiplier numeric(5,2) NOT NULL DEFAULT 1.00,
  total_cost_coins integer NOT NULL CHECK (total_cost_coins >= 0),
  escrow_status text NOT NULL DEFAULT 'held' CHECK (escrow_status IN ('held', 'finalized', 'refunded')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'paused', 'rejected', 'completed')),
  starts_at timestamptz,
  ends_at timestamptz,
  impressions_count integer NOT NULL DEFAULT 0,
  clicks_count integer NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  admin_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_active ON public.ad_campaigns(status, format, ends_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_advertiser ON public.ad_campaigns(advertiser_user_id, created_at DESC);

ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ad_campaigns_select_policy ON public.ad_campaigns;
CREATE POLICY ad_campaigns_select_policy ON public.ad_campaigns
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    OR advertiser_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE TABLE IF NOT EXISTS public.ad_campaign_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  image_url text NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  description text,
  price_label text,
  cta_type text NOT NULL DEFAULT 'url' CHECK (cta_type IN ('url', 'business_page', 'chat', 'post', 'room')),
  cta_label text NOT NULL,
  cta_target text NOT NULL,
  clicks_count integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ad_campaign_cards_campaign ON public.ad_campaign_cards(campaign_id, sort_order);

ALTER TABLE public.ad_campaign_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ad_campaign_cards_select ON public.ad_campaign_cards;
CREATE POLICY ad_campaign_cards_select ON public.ad_campaign_cards
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.ad_campaigns c
      WHERE c.id = campaign_id
        AND (c.status = 'active' OR c.advertiser_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
    )
  );

CREATE TABLE IF NOT EXISTS public.ad_campaign_events (
  id bigserial PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  card_id uuid REFERENCES public.ad_campaign_cards(id) ON DELETE CASCADE,
  viewer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('impression', 'click')),
  event_day date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ad_campaign_impr_daily
  ON public.ad_campaign_events(campaign_id, viewer_user_id, event_type, event_day)
  WHERE event_type = 'impression' AND viewer_user_id IS NOT NULL;

ALTER TABLE public.ad_campaign_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ad_campaign_events_select ON public.ad_campaign_events;
CREATE POLICY ad_campaign_events_select ON public.ad_campaign_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.ad_campaigns c WHERE c.id = campaign_id AND c.advertiser_user_id = auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE OR REPLACE FUNCTION public.calculate_ad_campaign_quote(
  p_format text,
  p_duration_days integer,
  p_geo_scope text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cfg jsonb;
  v_daily integer;
  v_mult numeric;
  v_days integer := greatest(1, least(coalesce(p_duration_days, 7), 90));
  v_total integer;
  v_coins_per_usd numeric;
BEGIN
  IF p_format NOT IN ('promoted_post', 'promoted_room_live', 'banner', 'carousel_shelf') THEN
    RAISE EXCEPTION 'invalid_ad_format';
  END IF;
  IF p_geo_scope NOT IN ('single_country', 'multi_country', 'global') THEN
    RAISE EXCEPTION 'invalid_geo_scope';
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_daily := COALESCE((v_cfg #>> ARRAY['ad_pricing', 'daily_rates_coins', p_format])::integer, 2000);
  v_mult := COALESCE((v_cfg #>> ARRAY['ad_pricing', 'geo_multipliers', p_geo_scope])::numeric, 1.0);
  v_coins_per_usd := COALESCE((v_cfg ->> 'coins_per_usd')::numeric, 1000);
  v_total := greatest(100, round(v_daily * v_days * v_mult)::integer);

  RETURN jsonb_build_object(
    'format', p_format,
    'duration_days', v_days,
    'geo_scope', p_geo_scope,
    'daily_rate_coins', v_daily,
    'geo_multiplier', v_mult,
    'total_cost_coins', v_total,
    'usd_equivalent', round(v_total::numeric / v_coins_per_usd, 2)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_ad_campaign_quote(text, integer, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_ad_campaign(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_format text := lower(btrim(COALESCE(p_payload->>'format', '')));
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_geo_scope text := lower(btrim(COALESCE(p_payload->>'geo_scope', 'single_country')));
  v_days integer := COALESCE((p_payload->>'duration_days')::integer, 7);
  v_countries text[];
  v_cards jsonb := COALESCE(p_payload->'cards', '[]'::jsonb);
  v_quote jsonb;
  v_total integer;
  v_wallet public.wallets%rowtype;
  v_camp_id uuid;
  v_card jsonb;
  v_idx integer := 0;
  v_post_id bigint := NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint;
  v_room_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid;
  v_bcast_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF char_length(v_title) < 2 OR char_length(v_title) > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_campaign_title');
  END IF;
  IF v_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_page_id AND owner_user_id = v_uid AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF v_format = 'carousel_shelf' THEN
    IF jsonb_typeof(v_cards) <> 'array' OR jsonb_array_length(v_cards) < 2 OR jsonb_array_length(v_cards) > 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'carousel_requires_2_to_6_cards');
    END IF;
  ELSIF v_format = 'promoted_post' THEN
    IF v_post_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.posts WHERE id = v_post_id AND user_id = v_uid AND is_active = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_post');
    END IF;
  ELSIF v_format = 'promoted_room_live' THEN
    IF v_room_id IS NULL AND v_bcast_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'room_or_live_required');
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

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_total);
  END IF;

  UPDATE public.wallets SET coins = coins - v_total, updated_at = now() WHERE user_id = v_uid;

  INSERT INTO public.ad_campaigns (
    advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
    target_post_id, target_room_id, target_broadcast_id, banner_image_url,
    cta_type, cta_label, cta_target, geo_scope, target_countries,
    duration_days, daily_rate_coins, geo_multiplier, total_cost_coins, escrow_status, status
  )
  VALUES (
    v_uid, v_page_id, v_format, v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    COALESCE(NULLIF(btrim(COALESCE(p_payload->>'disclosure_label', '')), ''), 'عرض شريك'),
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
    'pending'
  )
  RETURNING id INTO v_camp_id;

  IF v_format = 'carousel_shelf' THEN
    FOR v_card IN SELECT * FROM jsonb_array_elements(v_cards)
    LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.ad_campaign_cards (
        campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target
      )
      VALUES (
        v_camp_id,
        v_idx,
        COALESCE(v_card->>'image_url', ''),
        btrim(COALESCE(v_card->>'title', '')),
        NULLIF(btrim(COALESCE(v_card->>'description', '')), ''),
        NULLIF(btrim(COALESCE(v_card->>'price_label', '')), ''),
        CASE WHEN COALESCE(v_card->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room') THEN v_card->>'cta_type' ELSE 'url' END,
        COALESCE(NULLIF(btrim(COALESCE(v_card->>'cta_label', '')), ''), 'عرض التفاصيل'),
        COALESCE(NULLIF(btrim(COALESCE(v_card->>'cta_target', '')), ''), '/business')
      );
    END LOOP;
  END IF;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'ad_campaign_escrow',
    -v_total,
    'Ad campaign escrow #' || v_camp_id,
    jsonb_build_object('campaign_id', v_camp_id, 'format', v_format, 'duration_days', v_days)
  );

  RETURN jsonb_build_object('success', true, 'campaign_id', v_camp_id, 'total_cost_coins', v_total);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_ad_campaign(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_my_ad_campaigns()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(
    to_jsonb(c) || jsonb_build_object(
      'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'logo_url', bp.logo_url, 'category', bp.category, 'is_verified', bp.is_verified) END,
      'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = c.id), '[]'::jsonb)
    )
    ORDER BY c.created_at DESC
  ), '[]'::jsonb)
  FROM public.ad_campaigns c
  LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
  WHERE c.advertiser_user_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.list_my_ad_campaigns() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_active_ads_bundle(p_country_code text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH cc AS (
    SELECT upper(left(NULLIF(btrim(COALESCE(p_country_code, '')), ''), 2)) AS code
  ),
  active_camps AS (
    SELECT c.*, bp.name AS bp_name, bp.slug AS bp_slug, bp.logo_url AS bp_logo, bp.category AS bp_category, bp.is_verified AS bp_verified
    FROM public.ad_campaigns c
    LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
    CROSS JOIN cc
    WHERE c.status = 'active'
      AND (c.ends_at IS NULL OR c.ends_at > now())
      AND (
        c.geo_scope = 'global'
        OR cc.code IS NULL
        OR array_length(c.target_countries, 1) IS NULL
        OR cc.code = ANY(c.target_countries)
      )
  )
  SELECT jsonb_build_object(
    'carousel_shelves', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(ac) || jsonb_build_object(
          'business_page', CASE WHEN ac.business_page_id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', ac.business_page_id, 'name', ac.bp_name, 'slug', ac.bp_slug, 'logo_url', ac.bp_logo, 'category', ac.bp_category, 'is_verified', ac.bp_verified
          ) END,
          'cards', COALESCE((SELECT jsonb_agg(to_jsonb(cd) ORDER BY cd.sort_order) FROM public.ad_campaign_cards cd WHERE cd.campaign_id = ac.id), '[]'::jsonb)
        )
        ORDER BY ac.is_demo ASC, ac.created_at DESC
      )
      FROM active_camps ac WHERE ac.format = 'carousel_shelf'
    ), '[]'::jsonb),
    'banners', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(ac) || jsonb_build_object(
          'business_page', CASE WHEN ac.business_page_id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', ac.business_page_id, 'name', ac.bp_name, 'slug', ac.bp_slug, 'logo_url', ac.bp_logo, 'category', ac.bp_category, 'is_verified', ac.bp_verified
          ) END
        )
        ORDER BY ac.is_demo ASC, ac.created_at DESC
      )
      FROM active_camps ac WHERE ac.format = 'banner'
    ), '[]'::jsonb),
    'promoted_room_ids', COALESCE((
      SELECT jsonb_agg(DISTINCT ac.target_room_id)
      FROM active_camps ac WHERE ac.format = 'promoted_room_live' AND ac.target_room_id IS NOT NULL
    ), '[]'::jsonb),
    'promoted_broadcast_ids', COALESCE((
      SELECT jsonb_agg(DISTINCT ac.target_broadcast_id)
      FROM active_camps ac WHERE ac.format = 'promoted_room_live' AND ac.target_broadcast_id IS NOT NULL
    ), '[]'::jsonb),
    'adsense', (SELECT config->'adsense' FROM public.phase6_platform_config WHERE id = 1)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_active_ads_bundle(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_ad_campaign_event(
  p_campaign_id uuid,
  p_event_type text,
  p_card_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF p_event_type NOT IN ('impression', 'click') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event_type');
  END IF;

  IF p_event_type = 'impression' AND v_uid IS NOT NULL THEN
    INSERT INTO public.ad_campaign_events (campaign_id, card_id, viewer_user_id, event_type)
    VALUES (p_campaign_id, p_card_id, v_uid, 'impression')
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', true, 'counted', false);
    END IF;
    UPDATE public.ad_campaigns SET impressions_count = impressions_count + 1 WHERE id = p_campaign_id;
  ELSIF p_event_type = 'impression' THEN
    UPDATE public.ad_campaigns SET impressions_count = impressions_count + 1 WHERE id = p_campaign_id;
  ELSE
    INSERT INTO public.ad_campaign_events (campaign_id, card_id, viewer_user_id, event_type)
    VALUES (p_campaign_id, p_card_id, v_uid, 'click');
    UPDATE public.ad_campaigns SET clicks_count = clicks_count + 1 WHERE id = p_campaign_id;
    IF p_card_id IS NOT NULL THEN
      UPDATE public.ad_campaign_cards SET clicks_count = clicks_count + 1 WHERE id = p_card_id AND campaign_id = p_campaign_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'counted', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_ad_campaign_event(uuid, text, uuid) TO anon, authenticated;

-- ============================================================================
-- 6. PILLAR 3: CREATOR 3-STAGE MONETIZATION & GIFT-BOX GATING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.creator_monetization_overrides (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  force_tier1 boolean,
  force_tier2 boolean,
  force_tier3 boolean,
  note text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creator_monetization_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS creator_overrides_select ON public.creator_monetization_overrides;
CREATE POLICY creator_overrides_select ON public.creator_monetization_overrides
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

CREATE TABLE IF NOT EXISTS public.creator_monetization_state (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  settled_qualified_views bigint NOT NULL DEFAULT 0,
  total_view_gems_earned bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_view_reward_claims (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  views_settled bigint NOT NULL CHECK (views_settled > 0),
  gems_awarded integer NOT NULL CHECK (gems_awarded > 0),
  rate_per_1000 integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creator_view_reward_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS creator_view_claims_select ON public.creator_view_reward_claims;
CREATE POLICY creator_view_claims_select ON public.creator_view_reward_claims
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

CREATE OR REPLACE FUNCTION public.get_creator_monetization_status(p_user_id uuid DEFAULT auth.uid())
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := COALESCE(p_user_id, auth.uid());
  v_prof public.profiles%rowtype;
  v_cfg jsonb;
  v_t1 jsonb;
  v_t2 jsonb;
  v_t3 jsonb;
  v_ovr public.creator_monetization_overrides%rowtype;
  v_has_ovr boolean := false;
  v_followers bigint := 0;
  v_video_views bigint := 0;
  v_qualified_views bigint := 0;
  v_broadcast_hours numeric := 0;
  v_room_level integer := 0;
  v_clean boolean := true;
  v_verified boolean := false;
  v_t1_ok boolean := false;
  v_t2_ok boolean := false;
  v_t3_ok boolean := false;
  v_settled_views bigint := 0;
  v_total_view_gems bigint := 0;
  v_unclaimed bigint := 0;
  v_rate integer := 200;
  v_batches bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  SELECT config->'creator_tiers' INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_t1 := v_cfg->'tier1_post_gifts';
  v_t2 := v_cfg->'tier2_view_rewards';
  v_t3 := v_cfg->'tier3_profile_gifts';
  v_rate := COALESCE((v_t2->>'gems_per_1000_views')::integer, 200);

  SELECT count(*)::bigint INTO v_followers
  FROM public.user_follows WHERE following_id = v_uid;

  SELECT COALESCE(sum(COALESCE(p.view_count, 0)), 0)::bigint INTO v_video_views
  FROM public.posts p
  WHERE p.user_id = v_uid AND p.type = 'video' AND p.is_active = true;

  SELECT count(*)::bigint INTO v_qualified_views
  FROM public.post_views pv
  JOIN public.posts p ON p.id = pv.post_id
  WHERE p.user_id = v_uid AND p.type = 'video' AND p.is_active = true
    AND pv.user_id IS DISTINCT FROM v_uid
    AND (pv.watch_ms >= 3000 OR pv.completed = true OR pv.view_count >= 1);

  SELECT round(COALESCE(sum(
    EXTRACT(EPOCH FROM (COALESCE(b.ended_at, now()) - b.started_at))
  ), 0)::numeric / 3600.0, 2)
  INTO v_broadcast_hours
  FROM famo_private.broadcasts b
  WHERE b.host_id = v_uid AND b.started_at IS NOT NULL;

  SELECT COALESCE(max(COALESCE(r.room_level, 1)), 0)::integer INTO v_room_level
  FROM public.live_rooms r WHERE r.owner_user_id = v_uid;

  v_clean := NOT COALESCE(v_prof.is_blocked, false) AND NOT EXISTS (
    SELECT 1 FROM public.post_posting_bans b
    WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())
  );
  v_verified := COALESCE(v_prof.verified, false);

  v_t1_ok := (
    v_followers >= COALESCE((v_t1->>'min_followers')::bigint, 100)
    AND v_video_views >= COALESCE((v_t1->>'min_video_views')::bigint, 1000)
    AND v_broadcast_hours >= COALESCE((v_t1->>'min_broadcast_hours')::numeric, 0)
    AND v_room_level >= COALESCE((v_t1->>'min_room_level')::integer, 1)
    AND (NOT COALESCE((v_t1->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t1->>'require_verified')::boolean, false) OR v_verified)
  );

  v_t2_ok := (
    v_t1_ok
    AND v_followers >= COALESCE((v_t2->>'min_followers')::bigint, 1000)
    AND v_video_views >= COALESCE((v_t2->>'min_video_views')::bigint, 10000)
    AND v_broadcast_hours >= COALESCE((v_t2->>'min_broadcast_hours')::numeric, 5)
    AND v_room_level >= COALESCE((v_t2->>'min_room_level')::integer, 3)
    AND (NOT COALESCE((v_t2->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t2->>'require_verified')::boolean, false) OR v_verified)
  );

  v_t3_ok := (
    v_t2_ok
    AND v_followers >= COALESCE((v_t3->>'min_followers')::bigint, 10000)
    AND v_video_views >= COALESCE((v_t3->>'min_video_views')::bigint, 100000)
    AND v_broadcast_hours >= COALESCE((v_t3->>'min_broadcast_hours')::numeric, 30)
    AND v_room_level >= COALESCE((v_t3->>'min_room_level')::integer, 10)
    AND (NOT COALESCE((v_t3->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t3->>'require_verified')::boolean, true) OR v_verified)
  );

  SELECT * INTO v_ovr FROM public.creator_monetization_overrides WHERE user_id = v_uid;
  v_has_ovr := FOUND;
  IF v_has_ovr THEN
    IF v_ovr.force_tier1 IS NOT NULL THEN v_t1_ok := v_ovr.force_tier1; END IF;
    IF v_ovr.force_tier2 IS NOT NULL THEN v_t2_ok := v_ovr.force_tier2; END IF;
    IF v_ovr.force_tier3 IS NOT NULL THEN v_t3_ok := v_ovr.force_tier3; END IF;
  END IF;

  SELECT settled_qualified_views, total_view_gems_earned
  INTO v_settled_views, v_total_view_gems
  FROM public.creator_monetization_state WHERE user_id = v_uid;

  v_settled_views := COALESCE(v_settled_views, 0);
  v_total_view_gems := COALESCE(v_total_view_gems, 0);
  v_unclaimed := greatest(0, v_qualified_views - v_settled_views);
  v_batches := CASE WHEN v_t2_ok THEN floor(v_unclaimed / 1000)::bigint ELSE 0 END;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_uid,
    'metrics', jsonb_build_object(
      'followers_count', v_followers,
      'video_views_count', v_video_views,
      'qualified_unique_views', v_qualified_views,
      'broadcast_hours', v_broadcast_hours,
      'max_room_level', v_room_level,
      'clean_standing', v_clean,
      'is_verified', v_verified
    ),
    'thresholds', v_cfg,
    'tier1_unlocked', v_t1_ok,
    'tier2_unlocked', v_t2_ok,
    'tier3_unlocked', v_t3_ok,
    'has_override', v_has_ovr,
    'view_rewards', jsonb_build_object(
      'settled_qualified_views', v_settled_views,
      'unclaimed_qualified_views', v_unclaimed,
      'gems_per_1000_views', v_rate,
      'claimable_batches_1000', v_batches,
      'claimable_gems', (v_batches * v_rate)::integer,
      'total_view_gems_earned', v_total_view_gems
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_creator_monetization_status(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_user_receive_post_gifts(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE((public.get_creator_monetization_status(p_user_id)->>'tier1_unlocked')::boolean, false);
$$;

GRANT EXECUTE ON FUNCTION public.can_user_receive_post_gifts(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_user_receive_profile_gifts(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE((public.get_creator_monetization_status(p_user_id)->>'tier3_unlocked')::boolean, false);
$$;

GRANT EXECUTE ON FUNCTION public.can_user_receive_profile_gifts(uuid) TO anon, authenticated;

-- Trigger helper to record 20% Family Leader Commission for any non-sent_gifts reward (e.g. post_gifts, view_rewards)
CREATE OR REPLACE FUNCTION famo_private.credit_family_commission_source(
  p_source_id bigint,
  p_recipient_id uuid,
  p_gems_awarded integer,
  p_event_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_owner uuid;
  v_method text;
  v_share integer := round(COALESCE(p_gems_awarded, 0) * 0.20);
  v_cycle bigint;
  v_month date := date_trunc('month', COALESCE(p_event_at, now()))::date;
BEGIN
  IF COALESCE(p_gems_awarded, 0) <= 0 OR v_share <= 0 THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM famo_private.agency_gift_commissions WHERE sent_gift_id = p_source_id) THEN RETURN; END IF;

  SELECT a.owner_user_id, m.withdrawal_method INTO v_owner, v_method
  FROM public.agency_memberships m
  JOIN public.agencies a ON a.id = m.agency_id
  WHERE m.user_id = p_recipient_id
    AND a.is_active = true
    AND m.left_at IS NULL
    AND m.joined_at <= COALESCE(p_event_at, now())
  LIMIT 1;

  IF v_owner IS NULL OR v_owner = p_recipient_id THEN RETURN; END IF;

  INSERT INTO public.agency_withdrawal_cycles (
    agency_user_id, cycle_month, locked_gems, locked_usd,
    agent_earned_gems, agent_earned_usd, members_gems, opened_by, opened_at, status
  )
  VALUES (v_owner, v_month, 0, 0, 0, 0, 0, v_owner, now(), 'open')
  ON CONFLICT (agency_user_id, cycle_month) WHERE status = 'open' DO NOTHING
  RETURNING id INTO v_cycle;

  IF v_cycle IS NULL THEN
    SELECT id INTO v_cycle
    FROM public.agency_withdrawal_cycles
    WHERE agency_user_id = v_owner AND cycle_month = v_month AND status = 'open'
    FOR UPDATE;
  END IF;
  IF v_cycle IS NULL THEN RETURN; END IF;

  PERFORM famo_private.capture_agency_cycle_funding(v_cycle);

  INSERT INTO famo_private.agency_gift_commissions (sent_gift_id, cycle_id, agency_user_id, gems)
  VALUES (p_source_id, v_cycle, v_owner, v_share)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.agency_withdrawal_cycles SET
    agent_earned_gems = COALESCE(agent_earned_gems, 0) + v_share,
    agent_earned_usd = COALESCE(agent_earned_usd, 0) + v_share * 0.0005,
    locked_gems = locked_gems + v_share,
    locked_usd = COALESCE(locked_usd, 0) + v_share * 0.0005,
    members_gems = COALESCE(members_gems, 0) + CASE WHEN v_method = 'agent' OR v_method IS NULL THEN p_gems_awarded ELSE 0 END
  WHERE id = v_cycle;
END;
$$;

-- Audit Fix A: Post Gifts must trigger Family Leader 20% Commission too!
CREATE OR REPLACE FUNCTION public.trg_record_post_gift_agency_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_recipient uuid;
BEGIN
  IF COALESCE(NEW.gems_awarded, 0) <= 0 THEN RETURN NEW; END IF;
  SELECT user_id INTO v_recipient FROM public.posts WHERE id = NEW.post_id;
  IF v_recipient IS NOT NULL THEN
    PERFORM famo_private.credit_family_commission_source(-NEW.id, v_recipient, NEW.gems_awarded, COALESCE(NEW.created_at, now()));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_record_post_gift_agency_event ON public.post_gifts;
CREATE TRIGGER trg_record_post_gift_agency_event
  AFTER INSERT ON public.post_gifts
  FOR EACH ROW EXECUTE FUNCTION public.trg_record_post_gift_agency_event();

CREATE OR REPLACE FUNCTION public.claim_creator_video_view_rewards()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_batches bigint;
  v_gems integer;
  v_rate integer;
  v_views_to_settle bigint;
  v_claim_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':claim_views', 606));
  v_status := public.get_creator_monetization_status(v_uid);
  IF NOT COALESCE((v_status->>'tier2_unlocked')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'tier2_video_monetization_locked');
  END IF;

  v_batches := COALESCE((v_status #>> '{view_rewards,claimable_batches_1000}')::bigint, 0);
  v_gems := COALESCE((v_status #>> '{view_rewards,claimable_gems}')::integer, 0);
  v_rate := COALESCE((v_status #>> '{view_rewards,gems_per_1000_views}')::integer, 200);

  IF v_batches <= 0 OR v_gems <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_claimable_view_rewards');
  END IF;

  v_views_to_settle := v_batches * 1000;

  INSERT INTO public.creator_monetization_state (user_id, settled_qualified_views, total_view_gems_earned, updated_at)
  VALUES (v_uid, v_views_to_settle, v_gems, now())
  ON CONFLICT (user_id) DO UPDATE SET
    settled_qualified_views = public.creator_monetization_state.settled_qualified_views + v_views_to_settle,
    total_view_gems_earned = public.creator_monetization_state.total_view_gems_earned + v_gems,
    updated_at = now();

  INSERT INTO public.creator_view_reward_claims (user_id, views_settled, gems_awarded, rate_per_1000)
  VALUES (v_uid, v_views_to_settle, v_gems, v_rate)
  RETURNING id INTO v_claim_id;

  PERFORM public.ensure_wallet(v_uid);
  UPDATE public.wallets SET gems = gems + v_gems, updated_at = now() WHERE user_id = v_uid;

  INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
  VALUES (
    v_uid,
    'creator_video_view_reward',
    v_gems,
    'Qualified video views reward (' || v_views_to_settle || ' views)',
    jsonb_build_object('claim_id', v_claim_id, 'views_settled', v_views_to_settle, 'rate_per_1000', v_rate)
  );

  -- Also credit 20% Family Leader commission if active family member
  PERFORM famo_private.credit_family_commission_source(-1000000000000::bigint - v_claim_id, v_uid, v_gems, now());

  RETURN jsonb_build_object('success', true, 'claim_id', v_claim_id, 'views_settled', v_views_to_settle, 'gems_awarded', v_gems);
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_creator_video_view_rewards() TO authenticated;

-- ============================================================================
-- 7. UPDATE POST/ROOM/BROADCAST/GIFT RPCS & VIEWS
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.p4_guard_posts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE v_err text;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.moderation_status := 'approved';
      NEW.hidden_reason := NULL;
      NEW.is_promoted := false;
      IF NEW.business_page_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.business_pages bp
        WHERE bp.id = NEW.business_page_id AND bp.owner_user_id = NEW.user_id AND bp.is_active = true
      ) THEN
        RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
      END IF;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NEW.media_url, NEW.thumbnail_url, true);
      ELSE
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NULL, NULL, true);
      END IF;
    ELSE
      NEW.moderation_status := OLD.moderation_status;
      NEW.hidden_reason := OLD.hidden_reason;
      NEW.is_promoted := OLD.is_promoted;
      NEW.view_count := OLD.view_count;
      IF NEW.business_page_id IS DISTINCT FROM OLD.business_page_id AND NEW.business_page_id IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.business_pages bp
          WHERE bp.id = NEW.business_page_id AND bp.owner_user_id = NEW.user_id AND bp.is_active = true
        ) THEN
          RAISE EXCEPTION 'invalid_business_page' USING ERRCODE = '42501';
        END IF;
      END IF;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type,
          CASE WHEN NEW.media_url IS DISTINCT FROM OLD.media_url THEN NEW.media_url END,
          CASE WHEN NEW.thumbnail_url IS DISTINCT FROM OLD.thumbnail_url THEN NEW.thumbnail_url END, false);
      END IF;
    END IF;
    IF v_err IS NOT NULL THEN
      RAISE EXCEPTION '%', v_err USING ERRCODE = '42501';
    END IF;
    IF NEW.caption IS NOT NULL AND char_length(NEW.caption) > 2200 THEN
      RAISE EXCEPTION 'caption_too_long' USING ERRCODE = '23514';
    END IF;
    IF NEW.audio_track_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.audio_track_id IS DISTINCT FROM OLD.audio_track_id OR NEW.business_page_id IS DISTINCT FROM OLD.business_page_id)
       AND NOT famo_private.p4_track_postable(NEW.audio_track_id, (famo_private.p4_is_business(NEW.user_id) OR NEW.business_page_id IS NOT NULL)) THEN
      RAISE EXCEPTION 'audio_track_not_allowed' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION famo_private.p4_author_json(p_uid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', COALESCE(pr.verified, false),
    'is_vip', (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())),
    'is_business', COALESCE((pr.settings->>'is_business') IN ('true','t','1'), false),
    'can_receive_post_gifts', public.can_user_receive_post_gifts(pr.id)
  )
  FROM public.profiles pr WHERE pr.id = p_uid;
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL::numeric)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'business_page_id', p.business_page_id,
    'type', p.type,
    'content_kind', p.content_kind,
    'expires_at', p.expires_at,
    'caption', p.caption,
    'media_url', p.media_url,
    'thumbnail_url', p.thumbnail_url,
    'duration_seconds', p.duration_seconds,
    'visibility', p.visibility,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'language', p.language,
    'country_code', p.country_code,
    'hashtags', COALESCE(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset,
    'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec,
    'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id,
    'audio_volume', COALESCE(p.audio_volume, 1),
    'original_audio', p.original_audio,
    'moderation_status', p.moderation_status,
    'is_pinned', COALESCE(p.is_pinned, false),
    'is_promoted', p.is_promoted,
    'repost_of', p.repost_of,
    'view_count', COALESCE(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT COALESCE(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'liked', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'saved', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'following', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id)),
    'is_mine', (p_viewer IS NOT NULL AND p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'business_page', CASE
      WHEN bp.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', bp.id,
        'slug', bp.slug,
        'name', bp.name,
        'category', bp.category,
        'logo_url', bp.logo_url,
        'is_verified', bp.is_verified,
        'cta_type', bp.cta_type,
        'cta_label', bp.cta_label,
        'cta_value', bp.cta_value,
        'owner_user_id', bp.owner_user_id
      )
    END,
    'promotion', (
      SELECT jsonb_build_object(
        'campaign_id', c.id,
        'disclosure_label', c.disclosure_label,
        'cta_type', c.cta_type,
        'cta_label', c.cta_label,
        'cta_target', c.cta_target
      )
      FROM public.ad_campaigns c
      WHERE c.format = 'promoted_post'
        AND c.target_post_id = p.id
        AND c.status = 'active'
        AND (c.ends_at IS NULL OR c.ends_at > now())
      ORDER BY c.created_at DESC
      LIMIT 1
    ),
    'audio', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END,
    'audio_track', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END
  )
  FROM public.posts p
  LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  LEFT JOIN public.profiles tp ON tp.id = t.uploaded_by
  WHERE p.id = p_id;
$$;

-- Drop old 19-arg overload before creating 20-arg version so no overload ambiguity exists
DROP FUNCTION IF EXISTS public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz
);

CREATE OR REPLACE FUNCTION public.create_post(
  p_type text,
  p_caption text,
  p_media_url text,
  p_thumbnail_url text,
  p_visibility text,
  p_duration_seconds numeric DEFAULT NULL::numeric,
  p_audio_track_id uuid DEFAULT NULL::uuid,
  p_audio_volume numeric DEFAULT 1,
  p_hashtags text[] DEFAULT NULL::text[],
  p_language text DEFAULT NULL::text,
  p_country_code text DEFAULT NULL::text,
  p_filter_preset text DEFAULT NULL::text,
  p_text_overlays jsonb DEFAULT NULL::jsonb,
  p_trim_start_sec numeric DEFAULT NULL::numeric,
  p_trim_end_sec numeric DEFAULT NULL::numeric,
  p_request_id text DEFAULT NULL::text,
  p_original_audio boolean DEFAULT true,
  p_content_kind text DEFAULT NULL::text,
  p_expires_at timestamptz DEFAULT NULL::timestamptz,
  p_business_page_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_vis text := lower(btrim(coalesce(nullif(btrim(coalesce(p_visibility, '')), ''), 'public')));
  v_cap text := nullif(btrim(coalesce(p_caption, '')), '');
  v_media text := nullif(btrim(coalesce(p_media_url, '')), '');
  v_thumb text := nullif(btrim(coalesce(p_thumbnail_url, '')), '');
  v_content_kind text := lower(btrim(coalesce(p_content_kind, '')));
  v_expires_at timestamptz;
  v_max_video_dur numeric;
  v_media_path text;
  v_thumb_path text;
  v_err text;
  v_dur int;
  v_prof public.profiles;
  v_lang text;
  v_country text;
  v_hashtags text[];
  v_volume numeric := greatest(0, least(coalesce(p_audio_volume, 1), 1));
  v_id bigint;
  v_req text := nullif(btrim(coalesce(p_request_id, '')), '');
  v_filter text := lower(nullif(btrim(coalesce(p_filter_preset, '')), ''));
  v_is_biz boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'not_authenticated');
  END IF;
  IF v_req IS NOT NULL AND char_length(v_req) > 100 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_request_id');
  END IF;

  IF v_req IS NOT NULL THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true);
    END IF;
  END IF;

  IF p_business_page_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_business_page_id AND bp.owner_user_id = v_uid AND bp.is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_business_page');
    END IF;
    v_is_biz := true;
  END IF;

  IF v_type = 'image' THEN v_type := 'photo'; END IF;
  IF v_type NOT IN ('photo', 'video', 'text') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_type');
  END IF;

  IF v_content_kind IN ('', 'standard', 'post', 'feed') THEN
    v_content_kind := NULL;
  ELSIF v_content_kind = 'moment' THEN
    IF v_type <> 'video' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'moment_requires_video');
    END IF;
  ELSIF v_content_kind = 'story' THEN
    IF v_type NOT IN ('video', 'photo') THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'story_requires_media');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_content_kind');
  END IF;

  IF v_vis NOT IN ('public', 'friends', 'followers', 'private') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_visibility');
  END IF;
  IF v_cap IS NOT NULL AND char_length(v_cap) > 2200 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_too_long');
  END IF;
  IF v_type = 'text' AND v_cap IS NULL THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_required');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR coalesce(v_prof.is_blocked, false) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'account_unavailable');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.post_posting_bans b
    WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'posting_banned');
  END IF;
  IF (SELECT count(*) FROM public.posts WHERE user_id = v_uid AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'rate_limited');
  END IF;

  IF v_type = 'text' THEN
    v_media := NULL;
    v_thumb := NULL;
  ELSE
    IF v_media IS NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'media_required');
    END IF;
    v_media_path := famo_private.p4_media_path(v_media, v_uid);
    IF v_media_path IS NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_media_url');
    END IF;
    v_err := famo_private.p4_media_check(v_media_path, CASE WHEN v_type = 'video' THEN 'video' ELSE 'image' END);
    IF v_err IS NOT NULL THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', v_err);
    END IF;
    IF v_thumb IS NOT NULL THEN
      v_thumb_path := famo_private.p4_media_path(v_thumb, v_uid);
      IF v_thumb_path IS NULL THEN
        RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_thumbnail_url');
      END IF;
      v_err := famo_private.p4_media_check(v_thumb_path, 'image');
      IF v_err IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'thumbnail_' || v_err);
      END IF;
    END IF;
  END IF;

  v_max_video_dur := CASE WHEN v_content_kind IS NULL THEN 1802 ELSE 182 END;
  IF p_duration_seconds IS NOT NULL THEN
    IF p_duration_seconds < 0 OR (v_type = 'video' AND p_duration_seconds > v_max_video_dur) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_duration');
    END IF;
    v_dur := round(p_duration_seconds)::int;
  END IF;

  IF v_type <> 'video' THEN
    p_trim_start_sec := NULL;
    p_trim_end_sec := NULL;
  ELSE
    IF (p_trim_start_sec IS NOT NULL AND p_trim_start_sec < 0)
       OR (p_trim_end_sec IS NOT NULL AND p_trim_end_sec < 0)
       OR (p_trim_start_sec IS NOT NULL AND p_trim_end_sec IS NOT NULL AND p_trim_end_sec <= p_trim_start_sec) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_trim');
    END IF;
  END IF;

  v_is_biz := v_is_biz OR famo_private.p4_is_business(v_uid);
  IF p_audio_track_id IS NOT NULL THEN
    IF v_type = 'text' THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_supported');
    END IF;
    IF NOT famo_private.p4_track_postable(p_audio_track_id, false) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_available');
    END IF;
    IF v_is_biz AND NOT famo_private.p4_track_postable(p_audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  IF v_filter = 'none' THEN v_filter := NULL; END IF;
  IF v_filter IS NOT NULL AND (char_length(v_filter) > 40 OR v_filter !~ '^[a-z0-9_-]+$') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_filter');
  END IF;
  IF p_text_overlays IS NOT NULL THEN
    IF jsonb_typeof(p_text_overlays) <> 'array'
       OR jsonb_array_length(p_text_overlays) > 30
       OR length(p_text_overlays::text) > 24000 THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_overlays');
    END IF;
  END IF;

  v_expires_at := CASE
    WHEN v_content_kind = 'story' THEN coalesce(p_expires_at, now() + interval '24 hours')
    ELSE p_expires_at
  END;

  v_lang := lower(left(nullif(btrim(coalesce(p_language, v_prof.settings->>'language', '')), ''), 10));
  v_country := upper(left(nullif(btrim(coalesce(p_country_code, v_prof.living_in_country_code, v_prof.from_country_code, '')), ''), 2));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN v_country := NULL; END IF;
  v_hashtags := famo_private.p4_extract_hashtags(v_cap, p_hashtags);

  BEGIN
    INSERT INTO public.posts (
      user_id, business_page_id, type, caption, media_url, thumbnail_url, duration_seconds,
      is_public, visibility, audio_track_id, audio_volume, original_audio,
      language, country_code, hashtags, filter_preset, text_overlays,
      trim_start_sec, trim_end_sec, request_id, moderation_status,
      content_kind, expires_at
    )
    VALUES (
      v_uid, p_business_page_id, v_type, v_cap, v_media, v_thumb, v_dur,
      (v_vis = 'public'), v_vis, p_audio_track_id, v_volume, coalesce(p_original_audio, true),
      v_lang, v_country, v_hashtags, v_filter, p_text_overlays,
      p_trim_start_sec, p_trim_end_sec, v_req, 'approved',
      v_content_kind, v_expires_at
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true);
    END IF;
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'conflict');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_id,
    'business_page_id', p_business_page_id,
    'content_kind', v_content_kind,
    'expires_at', v_expires_at,
    'error', NULL
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_post(
  text, text, text, text, text, numeric, uuid, numeric, text[], text, text, text, jsonb, numeric, numeric, text, boolean, text, timestamptz, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.attach_post_business_page(p_post_id bigint, p_business_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.posts%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;

  IF p_business_page_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.business_pages bp WHERE bp.id = p_business_page_id AND bp.owner_user_id = v_uid AND bp.is_active = true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    IF v_post.audio_track_id IS NOT NULL AND NOT famo_private.p4_track_postable(v_post.audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  UPDATE public.posts SET business_page_id = p_business_page_id, updated_at = now() WHERE id = p_post_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.attach_post_business_page(bigint, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_business_page_posts(p_page_id uuid, p_limit integer DEFAULT 24)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(famo_private.p4_post_card(p.id, auth.uid(), NULL) ORDER BY p.is_pinned DESC, p.created_at DESC), '[]'::jsonb)
  FROM (
    SELECT id, is_pinned, created_at FROM public.posts
    WHERE business_page_id = p_page_id
      AND is_active = true
      AND moderation_status = 'approved'
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY is_pinned DESC, created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 24), 60))
  ) p;
$$;

GRANT EXECUTE ON FUNCTION public.list_business_page_posts(uuid, integer) TO anon, authenticated;

-- Drop old 4-arg create_live_room before creating 5-arg version
DROP FUNCTION IF EXISTS public.create_live_room(text, text, boolean, text);
CREATE OR REPLACE FUNCTION public.create_live_room(
  p_title text,
  p_avatar_url text DEFAULT NULL::text,
  p_locked boolean DEFAULT false,
  p_pin text DEFAULT NULL::text,
  p_business_page_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages bp WHERE bp.id = p_business_page_id AND bp.owner_user_id = v_user AND bp.is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  INSERT INTO public.live_rooms (owner_user_id, business_page_id, title, avatar_url, is_locked, pin_hash, max_mics)
  VALUES (
    v_user,
    p_business_page_id,
    coalesce(nullif(trim(p_title), ''), 'My Room'),
    p_avatar_url,
    coalesce(p_locked, false),
    CASE WHEN coalesce(p_locked, false) AND p_pin IS NOT NULL AND length(trim(p_pin)) > 0 THEN public.hash_room_pin(p_pin) ELSE NULL END,
    6
  )
  RETURNING id INTO v_room_id;

  PERFORM public.ensure_room_seats(v_room_id);
  RETURN jsonb_build_object('success', true, 'room_id', v_room_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_live_room(text, text, boolean, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_broadcast_business_page(p_broadcast_id uuid, p_business_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF p_business_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages bp WHERE bp.id = p_business_page_id AND bp.owner_user_id = v_uid AND bp.is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;
  UPDATE famo_private.broadcasts SET business_page_id = p_business_page_id
  WHERE id = p_broadcast_id AND host_id = v_uid;
  RETURN jsonb_build_object('success', FOUND);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_broadcast_business_page(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_rooms_business_meta(p_room_ids uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_object_agg(
    r.id::text,
    jsonb_build_object(
      'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', bp.id, 'slug', bp.slug, 'name', bp.name, 'category', bp.category, 'logo_url', bp.logo_url, 'is_verified', bp.is_verified
      ) END,
      'is_promoted', EXISTS (
        SELECT 1 FROM public.ad_campaigns c
        WHERE c.format = 'promoted_room_live' AND c.target_room_id = r.id
          AND c.status = 'active' AND (c.ends_at IS NULL OR c.ends_at > now())
      )
    )
  ), '{}'::jsonb)
  FROM public.live_rooms r
  LEFT JOIN public.business_pages bp ON bp.id = r.business_page_id
  WHERE r.id = ANY(COALESCE(p_room_ids, '{}'::uuid[]));
$$;

GRANT EXECUTE ON FUNCTION public.get_rooms_business_meta(uuid[]) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_broadcasts_business_meta(p_broadcast_ids uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_object_agg(
    b.id::text,
    jsonb_build_object(
      'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', bp.id, 'slug', bp.slug, 'name', bp.name, 'category', bp.category, 'logo_url', bp.logo_url, 'is_verified', bp.is_verified
      ) END,
      'is_promoted', EXISTS (
        SELECT 1 FROM public.ad_campaigns c
        WHERE c.format = 'promoted_room_live' AND c.target_broadcast_id = b.id
          AND c.status = 'active' AND (c.ends_at IS NULL OR c.ends_at > now())
      )
    )
  ), '{}'::jsonb)
  FROM famo_private.broadcasts b
  LEFT JOIN public.business_pages bp ON bp.id = b.business_page_id
  WHERE b.id = ANY(COALESCE(p_broadcast_ids, '{}'::uuid[]));
$$;

GRANT EXECUTE ON FUNCTION public.get_broadcasts_business_meta(uuid[]) TO anon, authenticated;

-- Update send_post_gift & send_profile_gift to enforce Creator Tier 1 & Tier 3 Gift-Box Gating
CREATE OR REPLACE FUNCTION public.send_post_gift(p_post_id bigint, p_gift_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_post record;
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_post FROM posts WHERE id = p_post_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_post.user_id = v_sender_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_own_post');
  END IF;

  IF NOT public.can_user_receive_post_gifts(v_post.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_post_gifts_locked');
  END IF;

  PERFORM famo_private.assert_gift_ingress(v_sender_id, v_post.user_id, p_gift_id, NULL, true);

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  UPDATE wallets SET coins = coins - v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(v_post.user_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now() WHERE user_id = v_post.user_id;
  END IF;

  INSERT INTO post_gifts (post_id, sender_id, gift_id, gems_awarded, coins_spent)
  VALUES (p_post_id, v_sender_id, p_gift_id, v_gift.gems_awarded, v_gift.cost)
  RETURNING id INTO v_competition_source;

  UPDATE wallets SET xp = xp + v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  PERFORM famo_gift_acceptance.capture_unit('post_gifts', v_competition_source, p_gift_id, v_sender_id, v_post.user_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.send_profile_gift(p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_competition_source bigint;
  v_sender_id uuid := auth.uid();
  v_gift record;
  v_wallet record;
BEGIN
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_sender_id = p_receiver_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_gift_yourself');
  END IF;

  IF NOT public.can_user_receive_profile_gifts(p_receiver_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_profile_gifts_locked');
  END IF;

  PERFORM famo_private.assert_gift_ingress(auth.uid(), p_receiver_id, p_gift_id, NULL, true);

  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_not_found');
  END IF;

  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.coins < v_gift.cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  UPDATE wallets SET coins = coins - v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  IF v_gift.gems_awarded > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE wallets SET gems = gems + v_gift.gems_awarded, updated_at = now() WHERE user_id = p_receiver_id;
  END IF;

  UPDATE wallets SET xp = xp + v_gift.cost, updated_at = now() WHERE user_id = v_sender_id;

  INSERT INTO sent_gifts (sender_id, recipient_id, gift_id, coins_spent, gems_awarded, message)
  VALUES (v_sender_id, p_receiver_id, p_gift_id, v_gift.cost, v_gift.gems_awarded, p_message)
  RETURNING id INTO v_competition_source;

  INSERT INTO notifications (user_id, actor_id, type, entity_type)
  VALUES (p_receiver_id, v_sender_id, 'gift_received', 'gift');

  PERFORM famo_gift_acceptance.capture_unit('sent_gifts', v_competition_source, p_gift_id, v_sender_id, p_receiver_id);
  RETURN jsonb_build_object(
    'success', true,
    'coins_spent', v_gift.cost,
    'gems_awarded', v_gift.gems_awarded
  );
END;
$$;

-- ============================================================================
-- 8. FAMILY DELEGATION, UNIFIED $100 MINIMUM PAYOUT, & PRICING AUDIT FIXES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.family_group_withdrawal_items (
  id bigserial PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES public.gem_withdrawal_requests(id) ON DELETE CASCADE,
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
  member_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  available_gems bigint NOT NULL CHECK (available_gems >= 0),
  withdrawable_gems bigint NOT NULL CHECK (withdrawable_gems > 0),
  carried_gems bigint NOT NULL CHECK (carried_gems >= 0),
  payout_usd numeric(12,2) NOT NULL CHECK (payout_usd > 0),
  usd_cents bigint NOT NULL CHECK (usd_cents > 0),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved', 'released', 'settled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, member_user_id)
);

CREATE INDEX IF NOT EXISTS idx_family_group_items_req ON public.family_group_withdrawal_items(request_id);

ALTER TABLE public.family_group_withdrawal_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS family_group_items_select ON public.family_group_withdrawal_items;
CREATE POLICY family_group_items_select ON public.family_group_withdrawal_items
  FOR SELECT TO authenticated
  USING (
    member_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.gem_withdrawal_requests r WHERE r.id = request_id AND r.user_id = auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE OR REPLACE FUNCTION public.set_my_family_withdrawal_method(
  p_method text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_method text := lower(btrim(COALESCE(p_method, '')));
  v_row public.agency_memberships%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_method NOT IN ('agent', 'self') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_withdrawal_method');
  END IF;

  SELECT * INTO v_row FROM public.agency_memberships
  WHERE user_id = v_uid AND left_at IS NULL
  ORDER BY joined_at DESC LIMIT 1 FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_family');
  END IF;

  UPDATE public.agency_memberships
  SET withdrawal_method = v_method,
      withdrawal_note = COALESCE(NULLIF(btrim(p_note), ''), withdrawal_note)
  WHERE id = v_row.id;

  RETURN jsonb_build_object('success', true, 'withdrawal_method', v_method, 'agency_id', v_row.agency_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_my_family_withdrawal_method(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_withdrawal_group_items(p_request_id bigint)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(
    to_jsonb(gi) || jsonb_build_object(
      'member_name', pr.name,
      'member_profile_id', pr.profile_id,
      'member_avatar_url', pr.avatar_url
    )
    ORDER BY gi.payout_usd DESC, gi.id ASC
  ), '[]'::jsonb)
  FROM public.family_group_withdrawal_items gi
  JOIN public.profiles pr ON pr.id = gi.member_user_id
  JOIN public.gem_withdrawal_requests r ON r.id = gi.request_id
  WHERE gi.request_id = p_request_id
    AND (
      r.user_id = auth.uid()
      OR gi.member_user_id = auth.uid()
      OR COALESCE(public.is_admin(auth.uid()), false)
      OR EXISTS (
        SELECT 1 FROM public.gem_withdrawal_splits s
        JOIN public.recharge_agents a ON a.id = s.recharge_agent_id
        WHERE s.request_id = r.id AND a.user_id = auth.uid() AND a.is_active
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_withdrawal_group_items(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.ensure_leader_open_cycle(p_owner uuid)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_cycle_id bigint;
  v_month date := date_trunc('month', now())::date;
BEGIN
  IF p_owner IS NULL THEN RETURN NULL; END IF;

  SELECT id INTO v_cycle_id
  FROM public.agency_withdrawal_cycles
  WHERE agency_user_id = p_owner AND status = 'open'
  ORDER BY cycle_month DESC, id DESC
  LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    RETURN v_cycle_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.agencies a WHERE a.owner_user_id = p_owner AND a.is_active = true
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.agency_withdrawal_cycles (
    agency_user_id, cycle_month, locked_gems, locked_usd,
    agent_earned_gems, agent_earned_usd, members_gems, opened_by, opened_at, status
  )
  VALUES (p_owner, v_month, 0, 0, 0, 0, 0, p_owner, now(), 'open')
  ON CONFLICT (agency_user_id, cycle_month) WHERE status = 'open' DO NOTHING
  RETURNING id INTO v_cycle_id;

  IF v_cycle_id IS NULL THEN
    SELECT id INTO v_cycle_id
    FROM public.agency_withdrawal_cycles
    WHERE agency_user_id = p_owner AND status = 'open'
    ORDER BY cycle_month DESC, id DESC
    LIMIT 1;
  END IF;

  IF v_cycle_id IS NOT NULL THEN
    PERFORM famo_private.capture_agency_cycle_funding(v_cycle_id);
  END IF;

  RETURN v_cycle_id;
END;
$$;

-- Audit Fix B: Leader commission priced at exact $0.0005/gem (20 gems = 1 cent) + Delegated Member Group Payout
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.source_quote(p_owner uuid, p_cycle bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
  v_mem_avail bigint := 0;
  v_mem_withdrawable bigint := 0;
  v_mem_carried bigint := 0;
  v_mem_cents bigint := 0;
  v_members_json jsonb := '[]'::jsonb;
  m record;
  mq jsonb;
  v_total_cents bigint := 0;
BEGIN
  PERFORM famo_withdrawal_pricing.sync_commission_sources(p_owner);

  IF NOT EXISTS (
    SELECT 1 FROM public.agency_withdrawal_cycles c
    JOIN famo_private.agency_cycle_funding f ON f.cycle_id = c.id
    WHERE c.id = p_cycle AND c.agency_user_id = p_owner AND c.status = 'open' AND f.baseline_gems = 0
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gem_withdrawal_requests r
    WHERE r.cycle_id = p_cycle
      AND NOT EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations a WHERE a.request_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items gi WHERE gi.request_id = r.id)
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  SELECT COALESCE(sum(gems - reserved - spent), 0) INTO v_comm_avail
  FROM famo_withdrawal_pricing.commission_lots WHERE owner_id = p_owner;

  -- Exact PDF rate: $0.0005 / gem => 20 gems = $0.01 (1 cent)
  v_comm_withdrawable := (v_comm_avail / 20) * 20;
  v_comm_carried := v_comm_avail - v_comm_withdrawable;
  v_comm_cents := (v_comm_withdrawable / 20)::bigint;

  FOR m IN
    SELECT m.agency_id, m.user_id, pr.name, pr.profile_id, pr.avatar_url, GREATEST(0, COALESCE(w.gems, 0))::bigint AS wallet_gems
    FROM public.agency_memberships m
    JOIN public.agencies a ON a.id = m.agency_id
    JOIN public.profiles pr ON pr.id = m.user_id
    LEFT JOIN public.wallets w ON w.user_id = m.user_id
    WHERE a.owner_user_id = p_owner
      AND a.is_active = true
      AND m.left_at IS NULL
      AND m.user_id <> p_owner
      AND COALESCE(m.withdrawal_method, 'agent') = 'agent'
    ORDER BY m.user_id
  LOOP
    mq := famo_withdrawal_pricing.quote(m.wallet_gems);
    IF (mq->>'withdrawable_gems')::bigint > 0 THEN
      v_mem_avail := v_mem_avail + (mq->>'available_gems')::bigint;
      v_mem_withdrawable := v_mem_withdrawable + (mq->>'withdrawable_gems')::bigint;
      v_mem_carried := v_mem_carried + (mq->>'carried_gems')::bigint;
      v_mem_cents := v_mem_cents + (mq->>'usd_cents')::bigint;

      v_members_json := v_members_json || jsonb_build_array(jsonb_build_object(
        'agency_id', m.agency_id,
        'user_id', m.user_id,
        'name', m.name,
        'profile_id', m.profile_id,
        'avatar_url', m.avatar_url,
        'available_gems', (mq->>'available_gems')::bigint,
        'withdrawable_gems', (mq->>'withdrawable_gems')::bigint,
        'carried_gems', (mq->>'carried_gems')::bigint,
        'payout_usd', (mq->>'payout_usd')::numeric,
        'usd_cents', (mq->>'usd_cents')::bigint
      ));
    END IF;
  END LOOP;

  v_total_cents := v_comm_cents + v_mem_cents;

  RETURN jsonb_build_object(
    'available_gems', v_comm_avail + v_mem_avail,
    'withdrawable_gems', v_comm_withdrawable + v_mem_withdrawable,
    'carried_gems', v_comm_carried + v_mem_carried,
    'usd_cents', v_total_cents,
    'payout_usd', round(v_total_cents::numeric / 100.0, 2),
    'leader_commission_available_gems', v_comm_avail,
    'leader_commission_gems', v_comm_withdrawable,
    'leader_commission_carried_gems', v_comm_carried,
    'leader_commission_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_cents', v_comm_cents,
    'delegated_members_gems', v_mem_withdrawable,
    'delegated_members_carried_gems', v_mem_carried,
    'delegated_members_usd', round(v_mem_cents::numeric / 100.0, 2),
    'delegated_members_cents', v_mem_cents,
    'delegated_members', v_members_json,
    'min_payout_usd', 100,
    'meets_minimum', (v_total_cents >= 10000)
  );
END;
$$;

CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.allocate_sources(p_request bigint)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  r public.gem_withdrawal_requests;
  l record;
  remaining bigint;
  take bigint;
  v_member_gems bigint := 0;
BEGIN
  SELECT * INTO STRICT r FROM public.gem_withdrawal_requests WHERE id = p_request;
  SELECT COALESCE(sum(withdrawable_gems), 0) INTO v_member_gems
  FROM public.family_group_withdrawal_items WHERE request_id = p_request;

  remaining := r.gems_requested - v_member_gems;
  IF remaining < 0 THEN
    RAISE EXCEPTION 'source_allocation_mismatch';
  END IF;
  IF remaining = 0 THEN
    RETURN;
  END IF;

  FOR l IN
    SELECT * FROM famo_withdrawal_pricing.commission_lots
    WHERE owner_id = r.user_id AND gems > spent + reserved
    ORDER BY source_at, gift_id
    FOR UPDATE
  LOOP
    take := least(remaining, l.gems - l.spent - l.reserved);
    INSERT INTO famo_withdrawal_pricing.source_allocations VALUES (p_request, l.gift_id, take);
    UPDATE famo_withdrawal_pricing.commission_lots SET reserved = reserved + take WHERE gift_id = l.gift_id;
    remaining := remaining - take;
    EXIT WHEN remaining = 0;
  END LOOP;

  IF remaining <> 0 THEN
    RAISE EXCEPTION 'source_allocation_mismatch';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.funding_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  allocated bigint := 0;
  v_comm bigint := 0;
  v_mem bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations WHERE request_id = old.request_id)
     AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items WHERE request_id = old.request_id) THEN
    RETURN new;
  END IF;

  IF row(new.user_id, new.amount, new.source, new.cycle_id, new.request_id) IS DISTINCT FROM row(old.user_id, old.amount, old.source, old.cycle_id, old.request_id) THEN
    RAISE EXCEPTION 'source_allocation_conflict';
  END IF;
  IF old.state = new.state THEN RETURN new; END IF;
  IF old.state <> 'reserved' OR new.state NOT IN ('released', 'settled') THEN
    RAISE EXCEPTION 'source_transition_invalid';
  END IF;

  SELECT COALESCE(sum(gems), 0) INTO v_comm FROM famo_withdrawal_pricing.source_allocations WHERE request_id = old.request_id;
  SELECT COALESCE(sum(withdrawable_gems), 0) INTO v_mem FROM public.family_group_withdrawal_items WHERE request_id = old.request_id;
  allocated := v_comm + v_mem;

  IF allocated <> old.amount THEN
    RAISE EXCEPTION 'source_allocation_mismatch';
  END IF;

  IF v_comm > 0 THEN
    UPDATE famo_withdrawal_pricing.commission_lots l SET
      reserved = l.reserved - a.gems,
      spent = l.spent + CASE WHEN new.state = 'settled' THEN a.gems ELSE 0 END
    FROM famo_withdrawal_pricing.source_allocations a
    WHERE a.request_id = old.request_id AND a.gift_id = l.gift_id;
  END IF;

  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.freeze_request(p_request bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  r public.gem_withdrawal_requests%rowtype;
  f famo_private.withdrawal_funding%rowtype;
  old famo_withdrawal_pricing.request_quotes%rowtype;
  q jsonb;
  amount bigint;
  v_avail bigint := 0;
  v_withdrawable bigint := 0;
  v_carried bigint := 0;
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
  v_mem_avail bigint := 0;
  v_mem_withdrawable bigint := 0;
  v_mem_carried bigint := 0;
  v_mem_cents bigint := 0;
  s record;
  cumulative numeric := 0;
  allocated bigint := 0;
  next_cents bigint;
  cents bigint;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = (SELECT user_id FROM public.gem_withdrawal_requests WHERE id = p_request) FOR UPDATE;
  SELECT * INTO r FROM public.gem_withdrawal_requests WHERE id = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;

  SELECT * INTO old FROM famo_withdrawal_pricing.request_quotes WHERE request_id = p_request;
  IF FOUND THEN
    IF old.user_id IS DISTINCT FROM r.user_id OR old.reserved_gems IS DISTINCT FROM r.gems_requested OR old.cycle_id IS DISTINCT FROM r.cycle_id THEN
      RAISE EXCEPTION 'withdrawal_quote_conflict';
    END IF;
    RETURN to_jsonb(old);
  END IF;

  IF r.status <> 'pending' THEN RAISE EXCEPTION 'historical_withdrawal_review_required'; END IF;

  SELECT * INTO f FROM famo_private.withdrawal_funding WHERE request_id = p_request FOR UPDATE;
  IF NOT FOUND OR f.state <> 'reserved' OR f.user_id IS DISTINCT FROM r.user_id
     OR f.amount IS DISTINCT FROM r.gems_requested OR f.cycle_id IS DISTINCT FROM r.cycle_id THEN
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  IF f.source = 'wallet_hold' THEN
    SELECT gems INTO amount FROM public.wallets WHERE user_id = r.user_id FOR UPDATE;
    IF NOT FOUND OR amount < 0 OR (SELECT gems_on_hold FROM public.wallets WHERE user_id = r.user_id) < f.amount THEN
      RAISE EXCEPTION 'withdrawal_hold_mismatch';
    END IF;
    v_avail := amount + f.amount;
    q := famo_withdrawal_pricing.quote(v_avail);
    v_withdrawable := (q->>'withdrawable_gems')::bigint;
    v_carried := (q->>'carried_gems')::bigint;
    cents := (q->>'usd_cents')::bigint;
  ELSIF f.source = 'cycle' THEN
    SELECT COALESCE(sum(lot.gems - lot.spent - lot.reserved), 0) INTO v_comm_avail
    FROM famo_withdrawal_pricing.commission_lots lot WHERE lot.owner_id = r.user_id;

    v_comm_withdrawable := (v_comm_avail / 20) * 20;
    v_comm_carried := v_comm_avail - v_comm_withdrawable;
    v_comm_cents := (v_comm_withdrawable / 20)::bigint;

    SELECT COALESCE(sum(available_gems), 0), COALESCE(sum(withdrawable_gems), 0), COALESCE(sum(carried_gems), 0), COALESCE(sum(usd_cents), 0)
    INTO v_mem_avail, v_mem_withdrawable, v_mem_carried, v_mem_cents
    FROM public.family_group_withdrawal_items
    WHERE request_id = p_request AND state = 'reserved';

    v_avail := v_comm_avail + v_mem_avail;
    v_withdrawable := v_comm_withdrawable + v_mem_withdrawable;
    v_carried := v_comm_carried + v_mem_carried;
    cents := v_comm_cents + v_mem_cents;

    q := jsonb_build_object(
      'source', 'family_group',
      'available_gems', v_avail,
      'withdrawable_gems', v_withdrawable,
      'carried_gems', v_carried,
      'usd_cents', cents,
      'payout_usd', round(cents::numeric / 100.0, 2),
      'leader_commission_gems', v_comm_withdrawable,
      'leader_commission_cents', v_comm_cents,
      'delegated_members_gems', v_mem_withdrawable,
      'delegated_members_cents', v_mem_cents
    );
  ELSE
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  IF cents < 10000 THEN
    RAISE EXCEPTION 'minimum_payout_100_usd';
  END IF;
  IF v_withdrawable <> r.gems_requested OR r.gems_requested <= 0 THEN
    RAISE EXCEPTION 'withdrawal_tier_amount_mismatch';
  END IF;
  IF EXISTS (SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id = p_request)
     AND (SELECT sum(gems_amount) FROM public.gem_withdrawal_splits WHERE request_id = p_request) <> r.gems_requested THEN
    RAISE EXCEPTION 'withdrawal_split_total_mismatch';
  END IF;

  INSERT INTO famo_withdrawal_pricing.request_quotes
    (request_id, user_id, source, cycle_id, available_gems, reserved_gems, carried_gems, usd_cents, tier_snapshot)
  VALUES
    (r.id, r.user_id, f.source, r.cycle_id, v_avail, r.gems_requested, v_carried, cents, q);

  IF f.source = 'cycle' THEN
    PERFORM famo_withdrawal_pricing.allocate_sources(p_request);
  END IF;

  FOR s IN SELECT * FROM public.gem_withdrawal_splits WHERE request_id = p_request ORDER BY id LOOP
    IF s.gems_amount IS NULL OR s.gems_amount <= 0 THEN RAISE EXCEPTION 'invalid_split_gems'; END IF;
    cumulative := cumulative + s.gems_amount;
    next_cents := floor(cents::numeric * cumulative / r.gems_requested)::bigint;
    INSERT INTO famo_withdrawal_pricing.split_quotes VALUES (s.id, r.id, s.gems_amount, next_cents - allocated);
    allocated := next_cents;
  END LOOP;

  UPDATE public.gem_withdrawal_requests SET payout_usd = cents::numeric / 100 WHERE id = r.id;
  RETURN q;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdrawal_pricing_preview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  actor uuid := auth.uid();
  sid uuid;
  claims jsonb;
  cycle_id bigint;
  gems bigint;
  result jsonb;
BEGIN
  claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  sid := (claims->>'session_id')::uuid;
  IF actor IS NULL OR sid IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
    WHERE s.id = sid AND s.user_id = actor
      AND (s.not_after IS NULL OR s.not_after > clock_timestamp())
      AND (u.banned_until IS NULL OR u.banned_until <= clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.assert_withdrawal_actor(actor);
  cycle_id := famo_withdrawal_pricing.ensure_leader_open_cycle(actor);

  IF cycle_id IS NOT NULL THEN
    BEGIN
      result := famo_withdrawal_pricing.source_quote(actor, cycle_id);
    EXCEPTION WHEN OTHERS THEN
      IF sqlerrm = 'legacy_family_funding_review_required' THEN
        RETURN jsonb_build_object('status', 'review_required', 'reason', 'legacy_funding', 'actor_id', actor, 'cycle_id', cycle_id);
      END IF;
      RAISE;
    END;
  ELSE
    SELECT w.gems INTO gems FROM public.wallets w WHERE user_id = actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found'; END IF;
    result := famo_withdrawal_pricing.quote(gems);
  END IF;

  RETURN result || jsonb_build_object(
    'status', 'ready',
    'actor_id', actor,
    'cycle_id', cycle_id,
    'source', CASE WHEN cycle_id IS NULL THEN 'wallet' ELSE 'family' END,
    'min_payout_usd', 100,
    'meets_minimum', (COALESCE((result->>'usd_cents')::bigint, 0) >= 10000)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_gem_withdrawal_request(p_splits jsonb, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_total_gems bigint := 0;
  v_split jsonb;
  v_split_gems integer;
  v_split_method text;
  v_split_agent_id bigint;
  v_split_note text;
  v_first_method text := NULL;
  v_is_mixed_methods boolean := false;
  v_first_agent_id bigint := NULL;
  v_is_mixed_agents boolean := false;
  v_final_payout_method text;
  v_final_agent_id bigint;
  v_compact_summary text := '';
  v_request_id bigint;
  v_cycle_month date;
  v_cycle_id bigint;
  v_quote jsonb;
  v_mem jsonb;
  v_mem_uid uuid;
  v_mem_wallet public.wallets%rowtype;
  v_mem_take bigint;
  v_is_cycle_request boolean := false;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  PERFORM famo_private.assert_withdrawal_actor(auth.uid());
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'splits_required');
  END IF;

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_split_gems := (v_split->>'gems')::int;
    v_split_method := lower(coalesce(v_split->>'payout_method', ''));
    v_split_agent_id := (v_split->>'recharge_agent_id')::bigint;
    v_split_note := coalesce(v_split->>'note', '');

    IF v_split_gems IS NULL OR v_split_gems <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_gems_amount_in_split');
    END IF;

    v_total_gems := v_total_gems + v_split_gems;

    IF v_first_method IS NULL THEN v_first_method := v_split_method;
    ELSIF v_first_method <> v_split_method THEN v_is_mixed_methods := true; END IF;

    IF v_split_method = 'recharge_agent' THEN
      IF v_first_agent_id IS NULL AND v_split_agent_id IS NOT NULL THEN
        v_first_agent_id := v_split_agent_id;
      ELSIF v_first_agent_id IS NOT NULL AND v_split_agent_id IS NOT NULL AND v_first_agent_id <> v_split_agent_id THEN
        v_is_mixed_agents := true;
      END IF;
    END IF;

    v_compact_summary := v_compact_summary || format('[%s: %s gems] ', v_split_method, v_split_gems);
  END LOOP;

  v_cycle_id := famo_withdrawal_pricing.ensure_leader_open_cycle(v_user_id);

  IF v_cycle_id IS NOT NULL THEN
    v_is_cycle_request := true;
    SELECT cycle_month INTO v_cycle_month FROM public.agency_withdrawal_cycles WHERE id = v_cycle_id;
    v_quote := famo_withdrawal_pricing.source_quote(v_user_id, v_cycle_id);

    IF COALESCE((v_quote->>'usd_cents')::bigint, 0) < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', (v_quote->>'payout_usd')::numeric
      );
    END IF;

    IF v_total_gems <> (v_quote->>'withdrawable_gems')::bigint THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'withdrawal_tier_amount_mismatch',
        'expected_gems', (v_quote->>'withdrawable_gems')::bigint
      );
    END IF;
  ELSE
    v_cycle_month := date_trunc('month', now())::date;
    IF NOT public.is_withdrawal_window(now()) THEN
      IF NOT EXISTS (
        SELECT 1 FROM agency_withdrawal_overrides o
        WHERE o.agency_user_id = v_user_id AND o.enabled = true AND now() BETWEEN o.starts_at AND o.ends_at
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'withdrawal_not_in_window');
      END IF;
    END IF;

    PERFORM public.ensure_wallet(v_user_id);
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_user_id FOR UPDATE;
    v_quote := famo_withdrawal_pricing.quote(GREATEST(0, COALESCE(v_wallet.gems, 0)));

    IF COALESCE((v_quote->>'usd_cents')::bigint, 0) < 10000 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'minimum_payout_100_usd',
        'min_usd', 100,
        'current_usd', (v_quote->>'payout_usd')::numeric
      );
    END IF;

    IF v_total_gems <> (v_quote->>'withdrawable_gems')::bigint OR v_wallet.gems < v_total_gems THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_gems');
    END IF;

    UPDATE public.wallets
    SET gems = gems - v_total_gems,
        gems_on_hold = COALESCE(gems_on_hold, 0) + v_total_gems,
        updated_at = now()
    WHERE user_id = v_user_id;
  END IF;

  v_final_payout_method := CASE WHEN v_is_mixed_methods THEN NULL ELSE v_first_method END;
  v_final_agent_id := CASE WHEN v_final_payout_method = 'recharge_agent' AND NOT v_is_mixed_agents THEN v_first_agent_id ELSE NULL END;

  IF p_note IS NOT NULL AND p_note <> '' THEN
    v_compact_summary := 'User Note: ' || p_note || ' | Splits: ' || v_compact_summary;
  ELSE
    v_compact_summary := 'Splits: ' || v_compact_summary;
  END IF;

  INSERT INTO public.gem_withdrawal_requests (
    user_id, gems_requested, status, payout_method, recharge_agent_id,
    admin_note, created_at, cycle_month, cycle_id
  )
  VALUES (
    v_user_id, v_total_gems, 'pending', v_final_payout_method, v_final_agent_id,
    v_compact_summary, now(), v_cycle_month, v_cycle_id
  )
  RETURNING id INTO v_request_id;

  IF v_is_cycle_request THEN
    FOR v_mem IN SELECT * FROM jsonb_array_elements(COALESCE(v_quote->'delegated_members', '[]'::jsonb))
    LOOP
      v_mem_uid := (v_mem->>'user_id')::uuid;
      v_mem_take := (v_mem->>'withdrawable_gems')::bigint;
      IF v_mem_take > 0 THEN
        SELECT * INTO v_mem_wallet FROM public.wallets WHERE user_id = v_mem_uid FOR UPDATE;
        IF NOT FOUND OR COALESCE(v_mem_wallet.gems, 0) < v_mem_take THEN
          RAISE EXCEPTION 'delegated_member_insufficient_gems';
        END IF;

        UPDATE public.wallets
        SET gems = gems - v_mem_take,
            gems_on_hold = COALESCE(gems_on_hold, 0) + v_mem_take,
            updated_at = now()
        WHERE user_id = v_mem_uid;

        INSERT INTO public.family_group_withdrawal_items (
          request_id, agency_id, member_user_id, available_gems, withdrawable_gems,
          carried_gems, payout_usd, usd_cents, state
        )
        VALUES (
          v_request_id,
          (v_mem->>'agency_id')::uuid,
          v_mem_uid,
          (v_mem->>'available_gems')::bigint,
          v_mem_take,
          (v_mem->>'carried_gems')::bigint,
          (v_mem->>'payout_usd')::numeric,
          (v_mem->>'usd_cents')::bigint,
          'reserved'
        );

        INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
        VALUES (
          v_mem_uid,
          'family_group_withdrawal_hold',
          -v_mem_take,
          'Reserved in Family Group Withdrawal #' || v_request_id,
          jsonb_build_object('request_id', v_request_id, 'leader_user_id', v_user_id)
        );
      END IF;
    END LOOP;
  END IF;

  PERFORM famo_private.record_withdrawal_funding(v_request_id, CASE WHEN v_is_cycle_request THEN 'cycle' ELSE 'wallet_hold' END);

  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    INSERT INTO public.gem_withdrawal_splits (
      request_id, payout_method, gems_amount, recharge_agent_id, payout_details, note, status
    )
    VALUES (
      v_request_id,
      v_split->>'payout_method',
      (v_split->>'gems')::int,
      (v_split->>'recharge_agent_id')::bigint,
      coalesce(v_split->'payout_details', '{}'::jsonb),
      v_split->>'note',
      'pending'
    );
  END LOOP;

  PERFORM famo_withdrawal_pricing.freeze_request(v_request_id);

  IF v_is_cycle_request THEN
    INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request_cycle', 0,
      'Cycle group withdrawal #' || v_request_id,
      jsonb_build_object('request_id', v_request_id, 'cycle_id', v_cycle_id, 'payout_usd', (v_quote->>'payout_usd')::numeric)
    );
    RETURN jsonb_build_object(
      'success', true,
      'request_id', v_request_id,
      'payout_usd', (v_quote->>'payout_usd')::numeric,
      'cycle_withdrawable_remaining', 0
    );
  ELSE
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES (
      v_user_id, 'withdrawal_request', 0, -v_total_gems,
      'Withdrawal request #' || v_request_id,
      jsonb_build_object('request_id', v_request_id)
    );
    RETURN jsonb_build_object('success', true, 'request_id', v_request_id, 'payout_usd', (v_quote->>'payout_usd')::numeric);
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_gem_withdrawal_request(p_request_id bigint, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.gem_withdrawal_requests%rowtype;
  v_source famo_private.withdrawal_funding%rowtype;
  v_owner uuid;
  v_hold integer;
  gi record;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  IF v_actor IS NULL OR NOT coalesce(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id = p_request_id;
  PERFORM 1 FROM public.profiles WHERE id = v_owner FOR UPDATE;
  SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;

  SELECT * INTO v_source FROM famo_private.withdrawal_funding WHERE request_id = p_request_id FOR UPDATE;
  IF FOUND AND v_source.state = 'released' THEN
    RETURN jsonb_build_object('success', true, 'replayed', true, 'request_id', p_request_id, 'status', v_req.status);
  END IF;

  IF v_req.status IN ('paid', 'rejected', 'cancelled') OR v_req.paid_at IS NOT NULL OR v_req.compensated
     OR v_req.compensation_tx_id IS NOT NULL OR v_req.agent_paid_status = 'submitted'
     OR EXISTS (SELECT 1 FROM famo_private.withdrawal_payment_confirmations WHERE request_id = p_request_id)
     OR EXISTS (SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id = p_request_id AND (status = 'paid' OR paid_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'withdrawal_financially_final';
  END IF;

  IF v_source.request_id IS NULL OR v_source.state <> 'reserved' OR v_source.user_id IS DISTINCT FROM v_req.user_id
     OR v_source.amount <> v_req.gems_requested OR v_source.cycle_id IS DISTINCT FROM v_req.cycle_id THEN
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  IF v_source.source = 'cycle' THEN
    PERFORM 1 FROM public.agency_withdrawal_cycles WHERE id = v_source.cycle_id AND status = 'open' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'cycle_not_open'; END IF;

    -- Refund any held delegated member gems in deterministic order
    FOR gi IN
      SELECT * FROM public.family_group_withdrawal_items
      WHERE request_id = p_request_id AND state = 'reserved'
      ORDER BY member_user_id
      FOR UPDATE
    LOOP
      SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id = gi.member_user_id FOR UPDATE;
      IF NOT FOUND OR COALESCE(v_hold, 0) < gi.withdrawable_gems THEN
        RAISE EXCEPTION 'delegated_member_hold_mismatch';
      END IF;
      UPDATE public.wallets
      SET gems = gems + gi.withdrawable_gems,
          gems_on_hold = gems_on_hold - gi.withdrawable_gems,
          updated_at = now()
      WHERE user_id = gi.member_user_id;

      UPDATE public.family_group_withdrawal_items SET state = 'released' WHERE id = gi.id;

      INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
      VALUES (
        gi.member_user_id, 'family_group_withdrawal_refund', gi.withdrawable_gems,
        'Released hold from rejected Family Group Withdrawal #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END LOOP;
  ELSE
    SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id = v_req.user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'refund_wallet_missing'; END IF;
    IF v_source.source = 'wallet_hold' AND coalesce(v_hold, 0) < v_source.amount THEN
      RAISE EXCEPTION 'withdrawal_hold_mismatch';
    END IF;
    UPDATE public.wallets SET
      gems = gems + v_source.amount,
      gems_on_hold = CASE WHEN v_source.source = 'wallet_hold' THEN gems_on_hold - v_source.amount ELSE gems_on_hold END,
      updated_at = now()
    WHERE user_id = v_req.user_id;
  END IF;

  UPDATE public.gem_withdrawal_requests SET
    status = 'rejected',
    processed_at = now(),
    processed_by = v_actor,
    admin_note = concat_ws(E'\n', nullif(admin_note, ''), 'RESET: ' || coalesce(p_note, 'Admin reset'))
  WHERE id = p_request_id;

  UPDATE famo_private.withdrawal_funding SET state = 'released', released_at = now() WHERE request_id = p_request_id;

  INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
  VALUES (
    v_req.user_id, 'withdrawal_reset',
    CASE WHEN v_source.source = 'cycle' THEN 0 ELSE v_source.amount END,
    'Withdrawal released to original funding source',
    jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor, 'source', v_source.source, 'cycle_id', v_source.cycle_id)
  );

  RETURN jsonb_build_object('success', true, 'replayed', false, 'request_id', p_request_id, 'status', 'rejected');
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_paid_withdrawal_request(p_request_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_req public.gem_withdrawal_requests%rowtype;
  v_source famo_private.withdrawal_funding%rowtype;
  v_cycle public.agency_withdrawal_cycles%rowtype;
  v_total bigint;
  v_snapshot public.agency_earnings_snapshots%rowtype;
  v_sources jsonb;
  v_entry record;
  gi record;
  v_hold integer;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();
  IF v_actor IS NULL OR NOT coalesce(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_owner FROM public.gem_withdrawal_requests WHERE id = p_request_id;
  PERFORM 1 FROM public.profiles WHERE id = v_owner FOR UPDATE;
  SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF EXISTS (SELECT 1 FROM famo_private.withdrawal_settlements WHERE request_id = p_request_id) THEN RETURN; END IF;
  IF v_req.status = 'paid' OR v_req.paid_at IS NOT NULL THEN RETURN; END IF;
  IF v_req.status <> 'approved' THEN RAISE EXCEPTION 'withdrawal_not_approved'; END IF;

  SELECT * INTO v_source FROM famo_private.withdrawal_funding WHERE request_id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_source.state <> 'reserved' OR v_source.user_id IS DISTINCT FROM v_req.user_id
     OR v_source.amount <> v_req.gems_requested OR v_source.cycle_id IS DISTINCT FROM v_req.cycle_id THEN
    RAISE EXCEPTION 'withdrawal_funding_review_required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM famo_private.withdrawal_payment_confirmations WHERE request_id = p_request_id)
     AND (
       NOT EXISTS (SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id = p_request_id)
       OR EXISTS (SELECT 1 FROM public.gem_withdrawal_splits WHERE request_id = p_request_id AND (status <> 'paid' OR paid_at IS NULL))
       OR (SELECT sum(gems_amount) FROM public.gem_withdrawal_splits WHERE request_id = p_request_id) <> v_source.amount
     ) THEN
    RAISE EXCEPTION 'withdrawal_payment_not_confirmed';
  END IF;

  PERFORM famo_withdrawal_pricing.request_usd(p_request_id);
  IF EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations WHERE request_id = p_request_id) THEN
    PERFORM famo_withdrawal_pricing.sync_commission_sources(v_owner);
  END IF;

  IF v_source.source = 'cycle' THEN
    SELECT * INTO v_cycle FROM public.agency_withdrawal_cycles WHERE id = v_source.cycle_id FOR UPDATE;
    IF NOT FOUND OR v_cycle.status <> 'open' OR v_cycle.agency_user_id IS DISTINCT FROM v_owner
       OR (v_cycle.locked_gems <= 0 AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items WHERE request_id = p_request_id)) THEN
      RAISE EXCEPTION 'cycle_not_open';
    END IF;

    -- Settle any reserved delegated member wallet holds & update carried_over_gems baseline
    FOR gi IN
      SELECT * FROM public.family_group_withdrawal_items
      WHERE request_id = p_request_id AND state = 'reserved'
      ORDER BY member_user_id
      FOR UPDATE
    LOOP
      SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id = gi.member_user_id FOR UPDATE;
      IF NOT FOUND OR COALESCE(v_hold, 0) < gi.withdrawable_gems THEN
        RAISE EXCEPTION 'delegated_member_hold_mismatch';
      END IF;

      UPDATE public.wallets SET
        gems_on_hold = gems_on_hold - gi.withdrawable_gems,
        updated_at = now()
      WHERE user_id = gi.member_user_id;

      UPDATE public.agency_memberships SET
        carried_over_gems = gi.carried_gems,
        gems_at_join = 0
      WHERE user_id = gi.member_user_id AND agency_id = gi.agency_id AND left_at IS NULL;

      UPDATE public.agency_withdrawal_cycles SET
        members_gems = GREATEST(0, COALESCE(members_gems, 0) - gi.withdrawable_gems)
      WHERE id = v_cycle.id;

      UPDATE public.family_group_withdrawal_items SET state = 'settled' WHERE id = gi.id;

      INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
      VALUES (
        gi.member_user_id, 'family_group_withdrawal_settled', 0,
        'Family Group Withdrawal settled #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'withdrawn_gems', gi.withdrawable_gems, 'carried_gems', gi.carried_gems)
      );
    END LOOP;
  ELSIF v_source.source = 'wallet_hold' THEN
    SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id = v_owner FOR UPDATE;
    IF NOT FOUND OR coalesce(v_hold, 0) < v_source.amount THEN RAISE EXCEPTION 'withdrawal_hold_mismatch'; END IF;
    UPDATE public.wallets SET gems_on_hold = gems_on_hold - v_source.amount, updated_at = now() WHERE user_id = v_owner;
  END IF;

  INSERT INTO famo_private.withdrawal_settlements (request_id, user_id, amount, source, cycle_id, actor_id)
  VALUES (p_request_id, v_owner, v_source.amount, v_source.source, v_source.cycle_id, v_actor);

  UPDATE famo_private.withdrawal_funding SET state = 'settled' WHERE request_id = p_request_id;
  UPDATE public.gem_withdrawal_requests SET status = 'paid', paid_at = now(), processed_at = now(), processed_by = v_actor WHERE id = p_request_id;

  INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
  VALUES (
    v_owner, 'withdrawal_settled', 0, 'Withdrawal funding settled once',
    jsonb_build_object('request_id', p_request_id, 'source', v_source.source, 'amount', v_source.amount, 'actor_id', v_actor)
  );

  IF v_source.source <> 'cycle' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations WHERE request_id = p_request_id)
     OR EXISTS (SELECT 1 FROM public.family_group_withdrawal_items WHERE request_id = p_request_id) THEN
    RETURN;
  END IF;

  SELECT coalesce(sum(gems_requested), 0) INTO v_total FROM public.gem_withdrawal_requests WHERE cycle_id = v_cycle.id AND status = 'paid';
  IF v_total > v_cycle.locked_gems THEN RAISE EXCEPTION 'cycle_settlement_exceeds_funding'; END IF;
  IF v_total < v_cycle.locked_gems THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM famo_private.withdrawal_cycle_settlements WHERE cycle_id = v_cycle.id) THEN
    RAISE EXCEPTION 'cycle_already_settled';
  END IF;

  PERFORM famo_private.capture_agency_cycle_funding(v_cycle.id);
  SELECT f.hold_sources, f.snapshot_id INTO v_sources, v_snapshot.id FROM famo_private.agency_cycle_funding f WHERE f.cycle_id = v_cycle.id;
  IF (SELECT f.baseline_gems + coalesce((SELECT sum(g.gems) FROM famo_private.agency_gift_commissions g WHERE g.cycle_id = f.cycle_id), 0)
      FROM famo_private.agency_cycle_funding f WHERE f.cycle_id = v_cycle.id) <> v_cycle.locked_gems THEN
    RAISE EXCEPTION 'cycle_funding_source_mismatch';
  END IF;

  FOR v_entry IN SELECT user_id, sum(amount)::integer AS amount FROM jsonb_to_recordset(v_sources) AS s(user_id uuid, amount integer) GROUP BY user_id ORDER BY user_id LOOP
    IF v_entry.amount = 0 THEN CONTINUE; END IF;
    SELECT gems_on_hold INTO v_hold FROM public.wallets WHERE user_id = v_entry.user_id FOR UPDATE;
    IF NOT FOUND OR coalesce(v_hold, 0) < v_entry.amount THEN RAISE EXCEPTION 'cycle_hold_mismatch'; END IF;
    UPDATE public.wallets SET gems_on_hold = gems_on_hold - v_entry.amount, updated_at = now() WHERE user_id = v_entry.user_id;
    INSERT INTO public.wallet_events (user_id, event_type, gems_delta, description, meta)
    VALUES (v_entry.user_id, 'cycle_hold_settled', 0, 'Fully paid Cycle hold settled once', jsonb_build_object('cycle_id', v_cycle.id, 'hold_amount', v_entry.amount, 'actor_id', v_actor));
  END LOOP;

  INSERT INTO famo_private.withdrawal_cycle_settlements (cycle_id, snapshot_id, amount, hold_sources, actor_id)
  VALUES (v_cycle.id, v_snapshot.id, v_cycle.locked_gems, v_sources, v_actor);
  UPDATE public.agency_withdrawal_cycles SET status = 'closed' WHERE id = v_cycle.id;
END;
$$;

-- ============================================================================
-- 9. UNIFIED ADMIN MODERATION & DEMO SHOWCASE SEEDER
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.seed_phase6_demo_showcase_internal(p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_camp_shelf uuid;
  v_camp_banner uuid;
BEGIN
  IF p_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_seed_owner');
  END IF;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-roastery-famo', 'محمصة نورديك للقهوة المختصة', 'restaurant_cafe',
    'أجود محاصيل القهوة المختصة والمخبوزات الطازجة يومياً',
    'صفحة تجارية نموذجية تستعرض تصنيف النشاط (مطعم وكافيه) مع علامة التوثيق الرسمية وإمكانية التواصل المباشر أو تصفح المتجر.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1200&q=80',
    'SE', 'Stockholm', '08:00 - 22:00',
    'chat', 'اطلب عبر المحادثة', '', true, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET is_active = true, is_verified = true
  RETURNING id INTO v_p1;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-tech-gear-famo', 'استوديو فامو للتقنية والإبداع', 'tech',
    'كاميرات ومعدات البث وصناعة المحتوى الاحترافي',
    'صفحة تجارية نموذجية غير موثقة بعد لعرض الفارق الواضح بين تصنيف النشاط (متجر وتقنية) وعلامة التوثيق الرسمية.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=80',
    'AE', 'Dubai', '10:00 - 21:00',
    'website', 'زيارة المعرض', 'https://getfamo.com/business/demo-tech-gear-famo', false, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET is_active = true
  RETURNING id INTO v_p2;

  INSERT INTO public.business_pages (
    owner_user_id, slug, name, category, tagline, bio,
    logo_url, cover_url, country_code, city, working_hours,
    cta_type, cta_label, cta_value, is_verified, is_active, is_demo
  )
  VALUES (
    p_actor, 'demo-atelier-famo', 'أتليه أناقة للأزياء العصرية', 'fashion',
    'تشكيلة الموسم الجديد بتصاميم حصرية وشحن دولي',
    'صفحة تجارية نموذجية لعرض الحملات متعددة البطاقات والربط المباشر مع المتجر والمنشورات.',
    '/branding/famo-mark-approved-transparent.png',
    'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=80',
    'SA', 'Riyadh', '12:00 - 23:00',
    'website', 'استعراض الكتالوج', 'https://getfamo.com/business/demo-atelier-famo', true, true, true
  )
  ON CONFLICT (slug) DO UPDATE SET is_active = true, is_verified = true
  RETURNING id INTO v_p3;

  -- Seed Demo Carousel Shelf Campaign if none active demo shelf exists
  SELECT id INTO v_camp_shelf FROM public.ad_campaigns
  WHERE is_demo = true AND format = 'carousel_shelf' LIMIT 1;

  IF v_camp_shelf IS NULL THEN
    INSERT INTO public.ad_campaigns (
      advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
      geo_scope, duration_days, daily_rate_coins, geo_multiplier, total_cost_coins,
      escrow_status, status, starts_at, ends_at, is_demo
    )
    VALUES (
      p_actor, v_p1, 'carousel_shelf',
      'عروض مميزة من شركاء فامو',
      'اكتشف منتجات وخدمات الصفحات التجارية النشطة الآن',
      'عرض شريك',
      'global', 30, 4000, 1.80, 0,
      'finalized', 'active', now(), now() + interval '30 days', true
    )
    RETURNING id INTO v_camp_shelf;

    INSERT INTO public.ad_campaign_cards (campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target)
    VALUES
      (v_camp_shelf, 1, 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=700&q=80', 'بوكس القهوة المختصة', '3 محاصيل فاخرة محمصة حديثاً', '$24', 'business_page', 'عرض الصفحة', '/business/demo-roastery-famo'),
      (v_camp_shelf, 2, 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=700&q=80', 'باقة صناعة الفيديو 4K', 'ميكروفون وإضاءة احترافية للبث', '$149', 'business_page', 'تصفح المتجر', '/business/demo-tech-gear-famo'),
      (v_camp_shelf, 3, 'https://images.unsplash.com/photo-1483985988635-f6777144b041?auto=format&fit=crop&w=700&q=80', 'إطلالة الموسم الحصرية', 'خصم خاص 25% لأعضاء فامو', 'خصم 25%', 'business_page', 'اكتشف الآن', '/business/demo-atelier-famo'),
      (v_camp_shelf, 4, 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=700&q=80', 'أطلق صفحتك وإعلانك على فامو', 'ابدأ الترويج بعملات فامو خلال دقائق', 'ترويج فوري', 'url', 'أنشئ حملتك', '/ads');
  ELSE
    UPDATE public.ad_campaigns SET status = 'active', ends_at = now() + interval '30 days' WHERE id = v_camp_shelf;
  END IF;

  SELECT id INTO v_camp_banner FROM public.ad_campaigns
  WHERE is_demo = true AND format = 'banner' LIMIT 1;

  IF v_camp_banner IS NULL THEN
    INSERT INTO public.ad_campaigns (
      advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
      banner_image_url, cta_type, cta_label, cta_target,
      geo_scope, duration_days, daily_rate_coins, geo_multiplier, total_cost_coins,
      escrow_status, status, starts_at, ends_at, is_demo
    )
    VALUES (
      p_actor, v_p3, 'banner',
      'انضم إلى برنامج صفحات الأعمال والمبدعين على فامو',
      'أنشئ صفحتك التجارية مجاناً ووثق علامتك التجارية وأطلق حملاتك بمرونة كاملة',
      'اختيار مميز',
      'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=1200&q=80',
      'url', 'ابدأ الآن', '/business',
      'global', 30, 3000, 1.80, 0,
      'finalized', 'active', now(), now() + interval '30 days', true
    )
    RETURNING id INTO v_camp_banner;
  ELSE
    UPDATE public.ad_campaigns SET status = 'active', ends_at = now() + interval '30 days' WHERE id = v_camp_banner;
  END IF;

  RETURN jsonb_build_object('success', true, 'pages', jsonb_build_array(v_p1, v_p2, v_p3), 'carousel_campaign', v_camp_shelf, 'banner_campaign', v_camp_banner);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_seed_phase6_demo_showcase()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  RETURN famo_private.seed_phase6_demo_showcase_internal(v_actor);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_seed_phase6_demo_showcase() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_phase6_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'config', (SELECT config FROM public.phase6_platform_config WHERE id = 1),
    'kyc_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(k) || jsonb_build_object(
          'requester', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug, 'category', bp.category, 'is_verified', bp.is_verified) END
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
          'requester', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified)
        )
        ORDER BY (f.status = 'pending') DESC, f.created_at DESC
      )
      FROM public.family_creation_requests f
      JOIN public.profiles p ON p.id = f.requester_user_id
    ), '[]'::jsonb),
    'business_pages', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(bp) || jsonb_build_object(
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
          'user', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url, 'verified', p.verified)
        )
        ORDER BY o.updated_at DESC
      )
      FROM public.creator_monetization_overrides o
      JOIN public.profiles p ON p.id = o.user_id
    ), '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_phase6_overview() TO authenticated;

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
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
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

  IF v_dec = 'approved' THEN
    IF v_req.target_type = 'business_page' AND v_req.business_page_id IS NOT NULL THEN
      UPDATE public.business_pages SET is_verified = true, updated_at = now() WHERE id = v_req.business_page_id;
    ELSE
      UPDATE public.profiles SET verified = true WHERE id = v_req.requester_user_id;
    END IF;

    UPDATE public.kyc_verification_requests SET
      status = 'approved', escrow_status = 'finalized', admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'kyc_verified', 'kyc_verification',
      'تمت الموافقة على طلب التوثيق وتفعيل الشارة الرسمية بنجاح.'
    );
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

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'kyc_rejected', 'kyc_verification',
      COALESCE('تم رفض طلب التوثيق واسترداد العملات كاملة: ' || NULLIF(btrim(p_note), ''), 'تم رفض طلب التوثيق واسترداد رسوم العملات بالكامل إلى محفظتك.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_kyc_request(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_family_creation_request(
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
  v_req public.family_creation_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_agency_id uuid;
  v_code text;
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.family_creation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed'); END IF;

  IF v_dec = 'approved' THEN
    IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_req.requester_user_id AND left_at IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'requester_already_in_family');
    END IF;

    v_code := 'FAMO-' || upper(substr(gen_random_uuid()::text, 1, 6));
    INSERT INTO public.agencies (name, owner_user_id, is_active, agency_code)
    VALUES (v_req.proposed_name, v_req.requester_user_id, true, v_code)
    RETURNING id INTO v_agency_id;

    INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method)
    VALUES (v_agency_id, v_req.requester_user_id, 'owner', 'agent');

    UPDATE public.profiles SET is_agent = true WHERE id = v_req.requester_user_id;

    UPDATE public.family_creation_requests SET
      status = 'approved', escrow_status = 'finalized', created_agency_id = v_agency_id,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'family_request_approved', 'agency',
      'مبروك! تمت الموافقة على إنشاء عائلة "' || v_req.proposed_name || '" وتعيينك قائداً لها.'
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

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_req.requester_user_id, v_actor, 'family_request_rejected', 'agency',
      COALESCE('تم رفض طلب إنشاء العائلة واسترداد العملات كاملة: ' || NULLIF(btrim(p_note), ''), 'تم رفض طلب إنشاء العائلة واسترداد رسوم العملات بالكامل إلى محفظتك.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec, 'agency_id', v_agency_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_family_creation_request(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_ad_campaign(
  p_campaign_id uuid,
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
  v_camp public.ad_campaigns%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('active', 'paused', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_camp FROM public.ad_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'campaign_not_found'); END IF;

  IF v_dec = 'active' THEN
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

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_camp.advertiser_user_id, v_actor, 'ad_approved', 'ad_campaign',
      'تمت الموافقة على حملتك الإعلانية "' || v_camp.title || '" وبدأ تشغيلها.'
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
      PERFORM public.ensure_wallet(v_camp.advertiser_user_id);
      UPDATE public.wallets SET coins = coins + v_camp.total_cost_coins, updated_at = now() WHERE user_id = v_camp.advertiser_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_camp.advertiser_user_id, 'ad_campaign_refund', v_camp.total_cost_coins,
        'Automatic 100% Coin refund for rejected ad campaign #' || p_campaign_id,
        jsonb_build_object('campaign_id', p_campaign_id, 'admin_id', v_actor)
      );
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

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_camp.advertiser_user_id, v_actor, 'ad_rejected', 'ad_campaign',
      COALESCE('تم رفض حملتك الإعلانية واسترداد العملات كاملة: ' || NULLIF(btrim(p_note), ''), 'تم رفض حملتك الإعلانية واسترداد كامل العملات إلى محفظتك.')
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'status', v_dec);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_ad_campaign(uuid, text, text) TO authenticated;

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
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.business_pages SET
    is_active = COALESCE(p_is_active, is_active),
    is_verified = COALESCE(p_is_verified, is_verified),
    updated_at = now()
  WHERE id = p_page_id;
  RETURN jsonb_build_object('success', FOUND);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_toggle_business_page(uuid, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_creator_monetization_override(
  p_target_user_id uuid,
  p_force_tier1 boolean DEFAULT NULL,
  p_force_tier2 boolean DEFAULT NULL,
  p_force_tier3 boolean DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT COALESCE(public.is_admin(v_actor), false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_force_tier1 IS NULL AND p_force_tier2 IS NULL AND p_force_tier3 IS NULL THEN
    DELETE FROM public.creator_monetization_overrides WHERE user_id = p_target_user_id;
    RETURN jsonb_build_object('success', true, 'removed', true);
  END IF;

  INSERT INTO public.creator_monetization_overrides (user_id, force_tier1, force_tier2, force_tier3, note, updated_by, updated_at)
  VALUES (p_target_user_id, p_force_tier1, p_force_tier2, p_force_tier3, p_note, v_actor, now())
  ON CONFLICT (user_id) DO UPDATE SET
    force_tier1 = EXCLUDED.force_tier1,
    force_tier2 = EXCLUDED.force_tier2,
    force_tier3 = EXCLUDED.force_tier3,
    note = EXCLUDED.note,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_creator_monetization_override(uuid, boolean, boolean, boolean, text) TO authenticated;

-- Seed initial Demo Showcase idempotently under an existing Admin profile
DO $$
DECLARE
  v_admin uuid;
BEGIN
  SELECT id INTO v_admin FROM public.profiles WHERE isadmin = true OR admin_role IN ('admin', 'manager') ORDER BY created_at ASC LIMIT 1;
  IF v_admin IS NOT NULL THEN
    PERFORM famo_private.seed_phase6_demo_showcase_internal(v_admin);
  END IF;
END $$;

COMMIT;

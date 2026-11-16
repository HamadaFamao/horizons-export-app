-- Phase 6 Round 4:
-- 1. Time-limited subscription verification badges (profiles & business_pages.verified_until)
-- 2. Balanced Coin subscription plans (1m / 1y -25% / 2y -35% / 3y -45%) + instant renewal RPC
-- 3. Official Famo-branded system notifications (zero staff avatar leakage, message exposed)
-- 4. Business Pages Following tab filter (list_business_pages p_following_only) & repost_count on p4_post_card

BEGIN;

-- ============================================================================
-- 1. SCHEMA ADDITIONS: verified_until + KYC subscription columns
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verified_until timestamptz DEFAULT NULL;

REVOKE INSERT (verified_until), UPDATE (verified_until) ON public.profiles FROM anon, authenticated;
GRANT SELECT (verified_until) ON public.profiles TO anon, authenticated;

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
    ELSE
      NEW.verified := OLD.verified;
      NEW.verified_until := OLD.verified_until;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_verification_authority ON public.profiles;
CREATE TRIGGER trg_guard_profile_verification_authority
  BEFORE INSERT OR UPDATE OF verified, verified_until ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION famo_private.guard_profile_verification_authority();

ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS verified_until timestamptz DEFAULT NULL;

UPDATE public.business_pages
SET verified_until = now() + interval '1 year'
WHERE is_demo = true
  AND is_verified = true
  AND verified_until IS NULL;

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
      NEW.is_demo := false;
      NEW.followers_count := 0;
      NEW.views_count := 0;
      NEW.clicks_count := 0;
    ELSE
      NEW.is_verified := OLD.is_verified;
      NEW.verified_until := OLD.verified_until;
      NEW.is_demo := OLD.is_demo;
      NEW.followers_count := OLD.followers_count;
      NEW.views_count := OLD.views_count;
      NEW.clicks_count := OLD.clicks_count;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.kyc_verification_requests
  ADD COLUMN IF NOT EXISTS plan_id text NOT NULL DEFAULT '1y',
  ADD COLUMN IF NOT EXISTS duration_months integer NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS is_renewal boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kyc_verification_requests'::regclass
      AND conname = 'kyc_verification_requests_plan_id_check'
  ) THEN
    ALTER TABLE public.kyc_verification_requests
      ADD CONSTRAINT kyc_verification_requests_plan_id_check
      CHECK (plan_id IN ('1m', '1y', '2y', '3y'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kyc_verification_requests'::regclass
      AND conname = 'kyc_verification_requests_duration_months_check'
  ) THEN
    ALTER TABLE public.kyc_verification_requests
      ADD CONSTRAINT kyc_verification_requests_duration_months_check
      CHECK (duration_months IN (1, 12, 24, 36));
  END IF;
END $$;

-- ============================================================================
-- 2. BALANCED SUBSCRIPTION PLANS CONFIG & QUOTE HELPER (1,000 Coins = $1.00)
-- ============================================================================
UPDATE public.phase6_platform_config
SET config = COALESCE(config, '{}'::jsonb) || jsonb_build_object(
  'kyc_plans', jsonb_build_object(
    'personal_monthly_coins', 500,
    'business_monthly_coins', 1500,
    'discounts_pct', jsonb_build_object(
      '1m', 0,
      '1y', 25,
      '2y', 35,
      '3y', 45
    )
  )
),
updated_at = now()
WHERE id = 1;

CREATE OR REPLACE FUNCTION public.compute_kyc_plan_quote(
  p_target_type text,
  p_plan_id text DEFAULT '1y'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_target text := lower(btrim(COALESCE(p_target_type, 'user')));
  v_plan text := lower(btrim(COALESCE(p_plan_id, '1y')));
  v_months integer;
  v_cfg jsonb;
  v_plans jsonb;
  v_monthly integer;
  v_full integer;
  v_discount integer;
  v_fee integer;
BEGIN
  IF v_target NOT IN ('user', 'business_page') THEN
    RAISE EXCEPTION 'invalid_target_type';
  END IF;

  IF v_plan NOT IN ('1m', '1y', '2y', '3y') THEN
    v_plan := '1y';
  END IF;

  v_months := CASE v_plan
    WHEN '1m' THEN 1
    WHEN '1y' THEN 12
    WHEN '2y' THEN 24
    WHEN '3y' THEN 36
    ELSE 12
  END;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_plans := COALESCE(v_cfg->'kyc_plans', '{}'::jsonb);

  v_monthly := CASE
    WHEN v_target = 'business_page' THEN COALESCE((v_plans->>'business_monthly_coins')::integer, 1500)
    ELSE COALESCE((v_plans->>'personal_monthly_coins')::integer, 500)
  END;
  v_monthly := greatest(0, v_monthly);

  v_discount := CASE v_plan
    WHEN '1m' THEN COALESCE((v_plans #>> '{discounts_pct,1m}')::integer, 0)
    WHEN '1y' THEN COALESCE((v_plans #>> '{discounts_pct,1y}')::integer, 25)
    WHEN '2y' THEN COALESCE((v_plans #>> '{discounts_pct,2y}')::integer, 35)
    WHEN '3y' THEN COALESCE((v_plans #>> '{discounts_pct,3y}')::integer, 45)
    ELSE 0
  END;
  v_discount := greatest(0, least(90, v_discount));

  v_full := v_monthly * v_months;
  v_fee := greatest(0, round(v_full::numeric * (100 - v_discount)::numeric / 100.0)::integer);

  RETURN jsonb_build_object(
    'target_type', v_target,
    'plan_id', v_plan,
    'duration_months', v_months,
    'monthly_base_coins', v_monthly,
    'full_price_coins', v_full,
    'discount_pct', v_discount,
    'fee_coins', v_fee
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.compute_kyc_plan_quote(text, text) TO anon, authenticated;

-- ============================================================================
-- 3. ACTIVE VERIFICATION EXPIRY ENFORCEMENT ACROSS VIEWS & RPCS
-- ============================================================================
CREATE OR REPLACE VIEW public.v_user_profile_public AS
SELECT p.id,
    p.profile_id,
    p.name,
    p.gender,
    p.age,
    p."from",
    p.bio,
    p.interests,
    p.plan,
    (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) AS verified,
    p.last_seen,
    p.avatar_url,
    p.occupation,
    p.lookingfor,
    p.living_in,
    p.country,
    p.marital_status,
    p.from_country_code,
    p.living_in_country_code,
    p.living_in_code,
    p.from_code,
    p.marital,
    p.is_active_at,
    p.vip_number,
    p.is_vip,
    p.vip_until,
    p.last_seen_at,
    w.level,
    w.xp,
        CASE
            WHEN (p.staff_role = ANY (ARRAY['manager'::text, 'admin'::text, 'moderator'::text])) THEN p.staff_role
            WHEN p.isadmin THEN 'admin'::text
            ELSE NULL::text
        END AS public_badge,
        CASE
            WHEN (p.staff_role = ANY (ARRAY['manager'::text, 'admin'::text])) THEN p.staff_role
            WHEN (p.staff_role IS NOT NULL) THEN 'moderator'::text
            ELSE NULL::text
        END AS room_badge,
    p.verified_until
   FROM (public.profiles p
     LEFT JOIN public.wallets w ON ((w.user_id = p.id)))
  WHERE famo_private.quality_can_read_profile(p.id);

GRANT SELECT ON public.v_user_profile_public TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.v_user_profile_with_wallet AS
SELECT p.id,
    p.profile_id,
    p.name,
    p.gender,
    p.age,
    p."from",
    p.bio,
    p.interests,
    p.plan,
    (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) AS verified,
    p.last_seen,
    p.settings,
    p.referral_code,
    p.referred_by,
    p.created_at,
    p.updated_at,
    p.avatar_url,
    p.isadmin,
    p.occupation,
    p.lookingfor,
    p.living_in,
    p.country,
    p.search_tsv,
    p.marital_status,
    p.from_country_code,
    p.living_in_country_code,
    p.living_in_code,
    p.from_code,
    p.marital,
    p.is_active_at,
    p.is_blocked,
    p.vip_number,
    p.is_vip,
    p.vip_until,
    p.last_seen_at,
    p.is_agent,
    p.staff_role,
    w.coins,
    w.gems,
    w.level,
    w.xp,
    p.admin_role,
    p.do_not_disturb,
    p.last_read_agency_at,
    p.verified_until
   FROM (public.profiles p
     LEFT JOIN public.wallets w ON ((w.user_id = p.id)))
  WHERE ((p.id = auth.uid()) AND famo_private.quality_can_read_profile(p.id));

GRANT SELECT ON public.v_user_profile_with_wallet TO authenticated, service_role;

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
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())),
    'verified_until', pr.verified_until,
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
    'repost_count', (SELECT count(*) FROM public.posts rx WHERE rx.repost_of = p.id AND rx.is_active = true),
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
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'verified_until', bp.verified_until,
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

DROP FUNCTION IF EXISTS public.list_business_pages(uuid, text, text, integer);
CREATE OR REPLACE FUNCTION public.list_business_pages(
  p_owner_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 30,
  p_following_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY active_verified DESC, followers_count DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())) AS active_verified,
      bp.followers_count,
      bp.created_at,
      to_jsonb(bp) || jsonb_build_object(
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'raw_is_verified', COALESCE(bp.is_verified, false),
        'owner', jsonb_build_object('id', pr.id, 'profile_id', pr.profile_id, 'name', pr.name, 'avatar_url', pr.avatar_url),
        'is_following', (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.business_page_followers f WHERE f.page_id = bp.id AND f.user_id = auth.uid()))
      ) AS row_json
    FROM public.business_pages bp
    JOIN public.profiles pr ON pr.id = bp.owner_user_id
    WHERE (bp.is_active = true OR bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
      AND (p_owner_id IS NULL OR bp.owner_user_id = p_owner_id)
      AND (p_category IS NULL OR p_category = '' OR p_category = 'all' OR bp.category = p_category)
      AND (
        NOT COALESCE(p_following_only, false)
        OR (
          auth.uid() IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.business_page_followers bf
            WHERE bf.page_id = bp.id AND bf.user_id = auth.uid()
          )
        )
      )
      AND (
        p_search IS NULL OR btrim(p_search) = '' OR
        bp.name ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.tagline, '') ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.city, '') ILIKE '%' || btrim(p_search) || '%'
      )
    ORDER BY active_verified DESC, bp.followers_count DESC, bp.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 30), 100))
  ) q;
$$;

GRANT EXECUTE ON FUNCTION public.list_business_pages(uuid, text, text, integer, boolean) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_is_following boolean := false;
  v_active_verified boolean := false;
  v_can_renew boolean := false;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (bp.is_active = true OR bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr WHERE pr.id = v_page.owner_user_id;

  IF auth.uid() IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = auth.uid()
    ) INTO v_is_following;
  END IF;

  v_active_verified := (COALESCE(v_page.is_verified, false) AND (v_page.verified_until IS NULL OR v_page.verified_until > now()));
  v_can_renew := (
    (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NOT NULL)
    OR (NOT v_active_verified AND v_page.verified_until IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM public.kyc_verification_requests kr
      WHERE kr.business_page_id = v_page.id AND kr.status = 'approved'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'page', to_jsonb(v_page) || jsonb_build_object(
      'is_verified', v_active_verified,
      'raw_is_verified', COALESCE(v_page.is_verified, false),
      'is_permanent_verification', (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL),
      'can_renew_verification', v_can_renew,
      'owner', v_owner,
      'is_following', v_is_following,
      'is_owner', (auth.uid() IS NOT NULL AND auth.uid() = v_page.owner_user_id)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_business_page_detail(text) TO anon, authenticated;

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
        'id', bp.id, 'slug', bp.slug, 'name', bp.name, 'category', bp.category, 'logo_url', bp.logo_url,
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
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
        'id', bp.id, 'slug', bp.slug, 'name', bp.name, 'category', bp.category, 'logo_url', bp.logo_url,
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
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
  v_verified := (COALESCE(v_prof.verified, false) AND (v_prof.verified_until IS NULL OR v_prof.verified_until > now()));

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
        'verified_until', p.verified_until
      )
      ORDER BY (p.profile_id::text = v_q) DESC, (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())) DESC, p.created_at DESC
    )
    FROM (
      SELECT id, profile_id, name, avatar_url, verified, verified_until, created_at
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
    'kyc_requests', COALESCE((
      SELECT jsonb_agg(
        to_jsonb(k) || jsonb_build_object(
          'requester', jsonb_build_object(
            'id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
            'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())),
            'verified_until', p.verified_until
          ),
          'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', bp.id, 'name', bp.name, 'slug', bp.slug, 'category', bp.category,
            'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
            'verified_until', bp.verified_until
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

-- ============================================================================
-- 4. OFFICIAL SYSTEM NOTIFICATIONS (NO STAFF AVATAR + FULL MESSAGE EXPOSED)
-- ============================================================================
UPDATE public.notifications
SET actor_id = NULL
WHERE type IN (
  'kyc_verified', 'kyc_rejected', 'family_request_approved', 'family_request_rejected',
  'ad_approved', 'ad_rejected', 'monetization_unlocked', 'system_notice'
) AND actor_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.get_notifications(integer, integer);
CREATE OR REPLACE FUNCTION public.get_notifications(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id bigint,
  actor_name text,
  actor_avatar text,
  actor_profile_id bigint,
  type text,
  entity_type text,
  entity_id bigint,
  is_read boolean,
  created_at timestamptz,
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    n.id,
    p.name AS actor_name,
    p.avatar_url AS actor_avatar,
    p.profile_id AS actor_profile_id,
    n.type,
    n.entity_type,
    n.entity_id,
    n.is_read,
    n.created_at,
    n.message
  FROM public.notifications n
  LEFT JOIN public.profiles p ON p.id = n.actor_id
  WHERE n.user_id = v_user_id
  ORDER BY n.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_notifications(integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.send_official_system_notification(
  p_actor_id uuid,
  p_recipient_id uuid,
  p_notif_type text,
  p_entity_type text,
  p_title text,
  p_message text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_sender_id uuid;
  v_msg_id uuid;
  v_clean_msg text := NULLIF(btrim(COALESCE(p_message, '')), '');
  v_clean_title text := NULLIF(btrim(COALESCE(p_title, '')), '');
BEGIN
  IF p_recipient_id IS NULL OR v_clean_msg IS NULL THEN
    RETURN;
  END IF;

  SELECT p.id INTO v_sender_id
  FROM public.profiles p
  WHERE p.id = p_actor_id
  LIMIT 1;

  IF v_sender_id IS NULL THEN
    SELECT p.id INTO v_sender_id
    FROM public.profiles p
    WHERE p.isadmin = true OR p.staff_role IN ('manager', 'admin', 'super_admin')
    ORDER BY p.created_at ASC
    LIMIT 1;
  END IF;

  IF v_sender_id IS NULL THEN
    SELECT p.id INTO v_sender_id FROM public.profiles p WHERE p.id = p_recipient_id LIMIT 1;
  END IF;

  IF v_sender_id IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_recipient_id) THEN
    INSERT INTO public.admin_messages (
      created_by, title, content, message_type, delivery_method,
      segments, send_type, status, sent_at, total_recipients, push_status
    )
    VALUES (
      v_sender_id,
      COALESCE(v_clean_title, 'Famo Official Notice'),
      v_clean_msg,
      ARRAY['notification', 'chat']::text[],
      ARRAY['in_app']::text[],
      ARRAY['direct']::text[],
      'immediate',
      'sent',
      now(),
      1,
      'not_requested'
    )
    RETURNING id INTO v_msg_id;

    INSERT INTO public.message_recipients (message_id, user_id, recipient_segment)
    VALUES (v_msg_id, p_recipient_id, 'direct')
    ON CONFLICT (message_id, user_id) DO NOTHING;
  ELSE
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      p_recipient_id,
      NULL,
      COALESCE(NULLIF(btrim(p_notif_type), ''), 'system_notice'),
      p_entity_type,
      COALESCE(v_clean_title || ' — ', '') || v_clean_msg
    );
  END IF;
END;
$$;

-- ============================================================================
-- 5. SUBSCRIPTION KYC SUBMIT, INSTANT RENEWAL, AND ADMIN REVIEW RPCS
-- ============================================================================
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
  v_plan_id text := lower(btrim(COALESCE(p_payload->>'plan_id', '1y')));
  v_full_name text := btrim(COALESCE(p_payload->>'full_legal_name', ''));
  v_doc_type text := lower(btrim(COALESCE(p_payload->>'document_type', 'national_id')));
  v_doc_country text := NULLIF(upper(left(btrim(COALESCE(p_payload->>'document_country', '')), 2)), '');
  v_front text := NULLIF(btrim(COALESCE(p_payload->>'document_front_path', '')), '');
  v_back text := NULLIF(btrim(COALESCE(p_payload->>'document_back_path', '')), '');
  v_selfie text := NULLIF(btrim(COALESCE(p_payload->>'live_selfie_with_id_path', '')), '');
  v_meta jsonb := COALESCE(p_payload->'capture_metadata', '{}'::jsonb);
  v_quote jsonb;
  v_fee integer;
  v_months integer;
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
    IF EXISTS (
      SELECT 1 FROM public.business_pages
      WHERE id = v_page_id AND is_verified = true AND (verified_until IS NULL OR verified_until > now())
    ) THEN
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
    IF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = v_uid AND verified = true AND (verified_until IS NULL OR verified_until > now())
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'already_verified');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.kyc_verification_requests
      WHERE requester_user_id = v_uid AND target_type = 'user' AND status = 'pending'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'kyc_request_already_pending');
    END IF;
  END IF;

  v_quote := public.compute_kyc_plan_quote(v_target_type, v_plan_id);
  v_plan_id := v_quote->>'plan_id';
  v_months := (v_quote->>'duration_months')::integer;
  v_fee := (v_quote->>'fee_coins')::integer;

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
    capture_metadata, fee_coins, escrow_status, status, plan_id, duration_months, is_renewal
  )
  VALUES (
    v_uid, v_target_type, v_page_id, v_full_name, v_doc_type,
    v_doc_country, v_front, v_back, v_selfie,
    v_meta, v_fee, 'held', 'pending', v_plan_id, v_months, false
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'kyc_verification_escrow',
    -v_fee,
    'KYC verification subscription escrow (' || v_plan_id || ') #' || v_req_id,
    jsonb_build_object(
      'request_id', v_req_id,
      'target_type', v_target_type,
      'business_page_id', v_page_id,
      'plan_id', v_plan_id,
      'duration_months', v_months
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req_id,
    'fee_coins', v_fee,
    'plan_id', v_plan_id,
    'duration_months', v_months
  );
END;
$$;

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
    SET is_verified = true, verified_until = v_new_until, updated_at = now()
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
    SET verified = true, verified_until = v_new_until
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

GRANT EXECUTE ON FUNCTION public.renew_verification_subscription(text, uuid, text) TO authenticated;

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
    ), '[]'::jsonb),
    'user_verification', COALESCE((
      SELECT jsonb_build_object(
        'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now())),
        'raw_verified', COALESCE(p.verified, false),
        'verified_until', p.verified_until,
        'is_permanent', (COALESCE(p.verified, false) AND p.verified_until IS NULL),
        'can_renew_without_kyc', (
          (COALESCE(p.verified, false) AND p.verified_until IS NOT NULL)
          OR p.verified_until IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM public.kyc_verification_requests k
            WHERE k.requester_user_id = p.id AND k.target_type = 'user' AND k.status = 'approved'
          )
        )
      )
      FROM public.profiles p WHERE p.id = auth.uid()
    ), jsonb_build_object('verified', false, 'raw_verified', false, 'verified_until', null, 'is_permanent', false, 'can_renew_without_kyc', false))
  );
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

DROP FUNCTION IF EXISTS public.admin_set_verification_badge(text, uuid, boolean, text);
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
      v_dur_label := 'permanent';
    ELSE
      v_new_until := now() + make_interval(months => p_duration_months);
      v_dur_label := p_duration_months::text || ' month(s)';
    END IF;
  END IF;

  IF v_type = 'business_page' THEN
    UPDATE public.business_pages
    SET is_verified = v_grant,
        verified_until = CASE WHEN v_grant THEN v_new_until ELSE NULL END,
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
        verified_until = CASE WHEN v_grant THEN v_new_until ELSE NULL END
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
    'verified_until', v_new_until
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_verification_badge(text, uuid, boolean, text, integer) TO authenticated, service_role;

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

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_camp.advertiser_user_id,
      'ad_rejected',
      'ad_campaign',
      'Ad Campaign Update',
      COALESCE(
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed Coins were refunded. Reason: ' || NULLIF(btrim(p_note), ''),
        'Your ad campaign "' || v_camp.title || '" was not approved and 100% of escrowed Coins were refunded to your wallet.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'campaign_id', p_campaign_id, 'status', v_dec);
END;
$$;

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

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_approved',
      'agency',
      'Family Request Approved',
      'Congratulations! Your family "' || v_req.proposed_name || '" has been approved and you are now its leader.'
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

  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', v_dec, 'agency_id', v_agency_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_moderate_business_page(p_page_id uuid, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cur public.business_pages%rowtype;
  v_name text;
  v_cat text;
  v_cta text;
  v_next_active boolean;
  v_reason text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_business_pages')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_patch');
  END IF;

  SELECT * INTO v_cur FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  v_name := CASE WHEN p_patch ? 'name' THEN btrim(COALESCE(p_patch->>'name', '')) ELSE v_cur.name END;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_name');
  END IF;

  v_cat := CASE WHEN p_patch ? 'category' THEN lower(btrim(COALESCE(p_patch->>'category', ''))) ELSE v_cur.category END;
  IF v_cat NOT IN ('restaurant_cafe', 'store', 'creative_content', 'services', 'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  v_cta := CASE WHEN p_patch ? 'cta_type' THEN lower(btrim(COALESCE(p_patch->>'cta_type', ''))) ELSE v_cur.cta_type END;
  IF v_cta NOT IN ('chat', 'website', 'phone', 'email', 'store') THEN
    v_cta := v_cur.cta_type;
  END IF;

  v_next_active := CASE WHEN p_patch ? 'is_active' THEN COALESCE((p_patch->>'is_active')::boolean, v_cur.is_active) ELSE v_cur.is_active END;
  v_reason := NULLIF(btrim(COALESCE(p_patch->>'moderation_note', '')), '');

  UPDATE public.business_pages SET
    name = v_name,
    category = v_cat,
    tagline = CASE WHEN p_patch ? 'tagline' THEN NULLIF(btrim(COALESCE(p_patch->>'tagline', '')), '') ELSE tagline END,
    bio = CASE WHEN p_patch ? 'bio' THEN NULLIF(btrim(COALESCE(p_patch->>'bio', '')), '') ELSE bio END,
    country_code = CASE WHEN p_patch ? 'country_code' THEN NULLIF(upper(left(btrim(COALESCE(p_patch->>'country_code', '')), 2)), '') ELSE country_code END,
    city = CASE WHEN p_patch ? 'city' THEN NULLIF(btrim(COALESCE(p_patch->>'city', '')), '') ELSE city END,
    address = CASE WHEN p_patch ? 'address' THEN NULLIF(btrim(COALESCE(p_patch->>'address', '')), '') ELSE address END,
    working_hours = CASE WHEN p_patch ? 'working_hours' THEN NULLIF(btrim(COALESCE(p_patch->>'working_hours', '')), '') ELSE working_hours END,
    website_url = CASE WHEN p_patch ? 'website_url' THEN NULLIF(btrim(COALESCE(p_patch->>'website_url', '')), '') ELSE website_url END,
    phone = CASE WHEN p_patch ? 'phone' THEN NULLIF(btrim(COALESCE(p_patch->>'phone', '')), '') ELSE phone END,
    email = CASE WHEN p_patch ? 'email' THEN NULLIF(btrim(COALESCE(p_patch->>'email', '')), '') ELSE email END,
    cta_type = v_cta,
    cta_label = CASE WHEN p_patch ? 'cta_label' THEN NULLIF(btrim(COALESCE(p_patch->>'cta_label', '')), '') ELSE cta_label END,
    cta_value = CASE WHEN p_patch ? 'cta_value' THEN NULLIF(btrim(COALESCE(p_patch->>'cta_value', '')), '') ELSE cta_value END,
    is_active = v_next_active,
    updated_at = now()
  WHERE id = p_page_id;

  IF v_next_active IS DISTINCT FROM v_cur.is_active THEN
    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_cur.owner_user_id,
      'system_notice',
      'business_page',
      CASE WHEN v_next_active THEN 'Business Page Reactivated' ELSE 'Business Page Status Update' END,
      CASE WHEN v_next_active
        THEN 'Your business page "' || v_name || '" has been restored and is now active.'
        ELSE COALESCE('Your business page "' || v_name || '" has been suspended by moderation. Reason: ' || v_reason, 'Your business page "' || v_name || '" has been suspended by moderation.')
      END
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'page_id', p_page_id);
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

COMMIT;

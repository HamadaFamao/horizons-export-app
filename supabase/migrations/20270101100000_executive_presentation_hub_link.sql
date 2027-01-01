-- Dedicated shareable Executive All-Presentations Hub link (/decks/:hubToken)
-- for Regional Directors and Senior HQ Administration.
-- Zero direct table access: all reads go through SECURITY DEFINER RPCs.

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.partner_presentation_links'::regclass
       AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.partner_presentation_links DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.partner_presentation_links
  ADD CONSTRAINT partner_presentation_links_slug_check
  CHECK (
    slug IN (
      'creator-family-manager',
      'content-creators',
      'advertising-agency',
      'digital-creator',
      'recharge-agent',
      'regional-director',
      'executive-hub'
    )
  );

INSERT INTO public.partner_presentation_links (slug)
VALUES ('executive-hub')
ON CONFLICT (slug) DO NOTHING;

-- 1. Single-deck public lookup: never allow executive-hub token to resolve as /deck/:token
CREATE OR REPLACE FUNCTION public.get_partner_presentation_by_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := lower(btrim(coalesce(p_token, '')));
  v_row public.partner_presentation_links%ROWTYPE;
  v_cfg jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
BEGIN
  IF v_clean !~ '^[a-f0-9]{16,64}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_link');
  END IF;

  SELECT *
    INTO v_row
    FROM public.partner_presentation_links
   WHERE access_token = v_clean
     AND slug <> 'executive-hub'
     AND is_active = true
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_link');
  END IF;

  SELECT coalesce(config, '{}'::jsonb)
    INTO v_cfg
    FROM public.phase6_platform_config
   LIMIT 1;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'min_gems', t.min_gems,
               'payout_usd', t.payout_usd,
               'is_active', t.is_active
             )
             ORDER BY t.min_gems ASC
           ),
           '[]'::jsonb
         )
    INTO v_tiers
    FROM public.agency_payout_tiers t
   WHERE t.is_active = true
     AND t.payout_usd > 0;

  RETURN jsonb_build_object(
    'success', true,
    'slug', v_row.slug,
    'access_token', v_row.access_token,
    'rotated_at', v_row.rotated_at,
    'live_config', coalesce(v_cfg, '{}'::jsonb),
    'payout_tiers', coalesce(v_tiers, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_presentation_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_partner_presentation_by_token(text) TO anon, authenticated;

-- 2. Executive Hub public lookup: returns all 6 active decks only for valid executive-hub token
CREATE OR REPLACE FUNCTION public.get_partner_presentation_hub_by_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := lower(btrim(coalesce(p_token, '')));
  v_hub public.partner_presentation_links%ROWTYPE;
  v_cfg jsonb := '{}'::jsonb;
  v_tiers jsonb := '[]'::jsonb;
  v_links jsonb := '[]'::jsonb;
  v_order text[] := ARRAY[
    'creator-family-manager',
    'content-creators',
    'advertising-agency',
    'digital-creator',
    'recharge-agent',
    'regional-director'
  ];
BEGIN
  IF v_clean !~ '^[a-f0-9]{16,64}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_link');
  END IF;

  SELECT *
    INTO v_hub
    FROM public.partner_presentation_links
   WHERE slug = 'executive-hub'
     AND access_token = v_clean
     AND is_active = true
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_or_expired_link');
  END IF;

  SELECT coalesce(config, '{}'::jsonb)
    INTO v_cfg
    FROM public.phase6_platform_config
   LIMIT 1;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'min_gems', t.min_gems,
               'payout_usd', t.payout_usd,
               'is_active', t.is_active
             )
             ORDER BY t.min_gems ASC
           ),
           '[]'::jsonb
         )
    INTO v_tiers
    FROM public.agency_payout_tiers t
   WHERE t.is_active = true
     AND t.payout_usd > 0;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'slug', l.slug,
               'access_token', l.access_token,
               'is_active', l.is_active,
               'rotated_at', l.rotated_at,
               'share_url', 'https://getfamo.com/deck/' || l.access_token
             )
             ORDER BY array_position(v_order, l.slug)
           ),
           '[]'::jsonb
         )
    INTO v_links
    FROM public.partner_presentation_links l
   WHERE l.slug = ANY(v_order)
     AND l.is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'hub_token', v_hub.access_token,
    'rotated_at', v_hub.rotated_at,
    'links', coalesce(v_links, '[]'::jsonb),
    'live_config', coalesce(v_cfg, '{}'::jsonb),
    'payout_tiers', coalesce(v_tiers, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_presentation_hub_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_partner_presentation_hub_by_token(text) TO anon, authenticated;

-- 3. Authorized links RPC: include hub_link strictly for HQ Admin & active Regional Directors
CREATE OR REPLACE FUNCTION public.get_my_authorized_presentation_links()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_regional_director boolean := false;
  v_is_division_recruiter boolean := false;
  v_has_ad_or_hybrid boolean := false;
  v_has_creator_family boolean := false;
  v_allowed text[] := ARRAY[]::text[];
  v_links jsonb := '[]'::jsonb;
  v_hub_link jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'is_admin', false,
      'can_rotate', false,
      'links', '[]'::jsonb,
      'hub_link', NULL
    );
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  SELECT EXISTS (
    SELECT 1
      FROM public.regional_divisions d
     WHERE d.director_user_id = v_uid
       AND d.is_active = true
  )
  INTO v_is_regional_director;

  IF coalesce(v_is_admin, false) THEN
    v_allowed := ARRAY[
      'creator-family-manager',
      'content-creators',
      'advertising-agency',
      'digital-creator',
      'recharge-agent',
      'regional-director'
    ];
  ELSE
    SELECT coalesce(v_is_regional_director, false) OR EXISTS (
      SELECT 1
        FROM public.regional_division_staff s
        JOIN public.regional_divisions d ON d.id = s.division_id AND d.is_active = true
       WHERE s.user_id = v_uid
         AND s.is_active = true
         AND coalesce((s.permissions->>'can_recruit_partners')::boolean, false) = true
    )
    INTO v_is_division_recruiter;

    IF v_is_division_recruiter THEN
      v_allowed := ARRAY[
        'creator-family-manager',
        'content-creators',
        'advertising-agency',
        'digital-creator',
        'recharge-agent'
      ];
    ELSE
      SELECT
        bool_or(a.agency_type IN ('hybrid', 'ad_agency')),
        bool_or(coalesce(a.agency_type, 'creator_management') NOT IN ('ad_agency'))
        INTO v_has_ad_or_hybrid, v_has_creator_family
        FROM public.agencies a
       WHERE a.owner_user_id = v_uid
         AND a.is_active = true;

      IF coalesce(v_has_ad_or_hybrid, false) THEN
        v_allowed := ARRAY['content-creators', 'digital-creator'];
      ELSIF coalesce(v_has_creator_family, false) THEN
        v_allowed := ARRAY['content-creators'];
      END IF;
    END IF;
  END IF;

  IF coalesce(v_is_admin, false) OR coalesce(v_is_regional_director, false) THEN
    SELECT jsonb_build_object(
             'slug', l.slug,
             'access_token', l.access_token,
             'is_active', l.is_active,
             'rotated_at', l.rotated_at,
             'share_url', 'https://getfamo.com/decks/' || l.access_token
           )
      INTO v_hub_link
      FROM public.partner_presentation_links l
     WHERE l.slug = 'executive-hub'
       AND (coalesce(v_is_admin, false) OR l.is_active = true)
     LIMIT 1;
  END IF;

  IF array_length(v_allowed, 1) IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'is_admin', false,
      'can_rotate', false,
      'links', '[]'::jsonb,
      'hub_link', v_hub_link
    );
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'slug', l.slug,
               'access_token', l.access_token,
               'is_active', l.is_active,
               'rotated_at', l.rotated_at,
               'share_url', 'https://getfamo.com/deck/' || l.access_token
             )
             ORDER BY array_position(v_allowed, l.slug)
           ),
           '[]'::jsonb
         )
    INTO v_links
    FROM public.partner_presentation_links l
   WHERE l.slug = ANY(v_allowed)
     AND (coalesce(v_is_admin, false) OR l.is_active = true);

  RETURN jsonb_build_object(
    'success', true,
    'is_admin', coalesce(v_is_admin, false),
    'can_rotate', coalesce(v_is_admin, false),
    'links', coalesce(v_links, '[]'::jsonb),
    'hub_link', v_hub_link
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_authorized_presentation_links() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_authorized_presentation_links() TO authenticated;

-- 4. HQ Admin rotate: return /decks/ URL for executive-hub, /deck/ for single decks
CREATE OR REPLACE FUNCTION public.admin_rotate_presentation_token(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row public.partner_presentation_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  IF NOT coalesce(v_is_admin, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.partner_presentation_links
     SET access_token = encode(extensions.gen_random_bytes(16), 'hex'),
         rotated_at = now(),
         updated_by = v_uid
   WHERE slug = p_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'slug_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'slug', v_row.slug,
    'access_token', v_row.access_token,
    'is_active', v_row.is_active,
    'rotated_at', v_row.rotated_at,
    'share_url', 'https://getfamo.com/' || CASE WHEN v_row.slug = 'executive-hub' THEN 'decks/' ELSE 'deck/' END || v_row.access_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_rotate_presentation_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_rotate_presentation_token(text) TO authenticated;

-- 5. HQ Admin toggle: return /decks/ URL for executive-hub, /deck/ for single decks
CREATE OR REPLACE FUNCTION public.admin_toggle_presentation_link(p_slug text, p_is_active boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_row public.partner_presentation_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  v_is_admin := COALESCE(public.is_admin(v_uid), false)
    OR EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE p.id = v_uid
         AND (
           COALESCE(p.isadmin, false) = true
           OR lower(coalesce(p.admin_role, '')) IN ('admin', 'super_admin', 'manager')
           OR lower(coalesce(p.staff_role, '')) IN ('super_admin', 'manager')
         )
    );

  IF NOT coalesce(v_is_admin, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.partner_presentation_links
     SET is_active = coalesce(p_is_active, true),
         updated_by = v_uid
   WHERE slug = p_slug
   RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'slug_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'slug', v_row.slug,
    'access_token', v_row.access_token,
    'is_active', v_row.is_active,
    'rotated_at', v_row.rotated_at,
    'share_url', 'https://getfamo.com/' || CASE WHEN v_row.slug = 'executive-hub' THEN 'decks/' ELSE 'deck/' END || v_row.access_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_toggle_presentation_link(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_toggle_presentation_link(text, boolean) TO authenticated;

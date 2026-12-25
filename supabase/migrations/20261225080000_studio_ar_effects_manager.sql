-- Studio AR Effects Manager + Dedicated Staff Permission (can_manage_ar_effects)
-- 1. Adds can_manage_ar_effects (default closed except manager/super_admin/isadmin)
-- 2. Creates public storage bucket 'ar-effects' for .deepar binaries and preview images
-- 3. Creates public.studio_ar_effects and seeds 14 verified DeepAR 3D effects
-- 4. Exposes public read RPC + permission-gated admin CRUD RPCs

ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_ar_effects boolean NOT NULL DEFAULT false;

ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_ar_effects boolean;

UPDATE public.admin_role_permissions
SET can_manage_ar_effects = CASE
  WHEN role IN ('manager', 'super_admin') THEN true
  ELSE false
END;

-- Preserve exact column order of public.v_staff_users and append can_manage_ar_effects
CREATE OR REPLACE VIEW public.v_staff_users AS
SELECT p.id,
    p.name,
    p.avatar_url,
    p.staff_role,
    p.profile_id,
    COALESCE(sup.can_manage_agencies, rp.can_manage_agencies, false) AS can_manage_agencies,
    COALESCE(sup.can_manage_withdrawals, rp.can_manage_withdrawals, false) AS can_manage_withdrawals,
    COALESCE(sup.can_manage_rooms, rp.can_manage_rooms, false) AS can_manage_rooms,
    COALESCE(sup.can_manage_users, rp.can_manage_users, false) AS can_manage_users,
    COALESCE(sup.can_manage_banners, rp.can_manage_banners, false) AS can_manage_banners,
    COALESCE(sup.can_send_notifications, rp.can_send_notifications, false) AS can_send_notifications,
    COALESCE(sup.can_manage_finance, rp.can_manage_finance, false) AS can_manage_finance,
    COALESCE(sup.can_manage_gifts, rp.can_manage_gifts, false) AS can_manage_gifts,
    COALESCE(sup.can_manage_rewards, rp.can_manage_rewards, false) AS can_manage_rewards,
    COALESCE(sup.can_manage_plans, rp.can_manage_plans, false) AS can_manage_plans,
    COALESCE(sup.can_manage_coins, rp.can_manage_coins, false) AS can_manage_coins,
    COALESCE(sup.can_manage_reports, rp.can_manage_reports, false) AS can_manage_reports,
    COALESCE(sup.can_manage_settings, rp.can_manage_settings, false) AS can_manage_settings,
    COALESCE(sup.can_manage_seed, rp.can_manage_seed, false) AS can_manage_seed,
    COALESCE(sup.can_manage_tools, rp.can_manage_tools, false) AS can_manage_tools,
    COALESCE(sup.can_manage_staff, rp.can_manage_staff, false) AS can_manage_staff,
    sup.user_id IS NOT NULL AS has_individual_permissions,
    COALESCE(sup.can_manage_business_pages, rp.can_manage_business_pages, false) AS can_manage_business_pages,
    COALESCE(sup.can_manage_ads_verification, rp.can_manage_ads_verification, false) AS can_manage_ads_verification,
    COALESCE(sup.can_manage_store, rp.can_manage_store, false) AS can_manage_store,
    COALESCE(sup.can_manage_project_notes, rp.can_manage_project_notes, true) AS can_manage_project_notes,
    COALESCE(sup.can_manage_audio_library, rp.can_manage_audio_library, false) AS can_manage_audio_library,
    COALESCE(sup.can_manage_ar_effects, rp.can_manage_ar_effects, false) AS can_manage_ar_effects
   FROM profiles p
     LEFT JOIN admin_role_permissions rp ON rp.role = p.staff_role
     LEFT JOIN staff_user_permissions sup ON sup.user_id = p.id
  WHERE p.staff_role IS NOT NULL;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_user_id uuid, p_perm text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.v_staff_users%rowtype;
  v_is_admin boolean;
  v_admin_role text;
  v_staff_role text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT isadmin, admin_role, staff_role
  INTO v_is_admin, v_admin_role, v_staff_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF COALESCE(v_is_admin, false)
     OR v_admin_role = 'manager'
     OR v_staff_role IN ('manager', 'super_admin') THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row FROM public.v_staff_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN CASE p_perm
    WHEN 'can_manage_agencies' THEN COALESCE(v_row.can_manage_agencies, false)
    WHEN 'can_manage_withdrawals' THEN COALESCE(v_row.can_manage_withdrawals, false)
    WHEN 'can_manage_rooms' THEN COALESCE(v_row.can_manage_rooms, false)
    WHEN 'can_manage_users' THEN COALESCE(v_row.can_manage_users, false)
    WHEN 'can_manage_banners' THEN COALESCE(v_row.can_manage_banners, false)
    WHEN 'can_send_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_finance' THEN COALESCE(v_row.can_manage_finance, false)
    WHEN 'can_manage_gifts' THEN COALESCE(v_row.can_manage_gifts, false)
    WHEN 'can_manage_rewards' THEN COALESCE(v_row.can_manage_rewards, false)
    WHEN 'can_manage_plans' THEN COALESCE(v_row.can_manage_plans, false)
    WHEN 'can_manage_coins' THEN COALESCE(v_row.can_manage_coins, false)
    WHEN 'can_manage_reports' THEN COALESCE(v_row.can_manage_reports, false)
    WHEN 'can_manage_settings' THEN COALESCE(v_row.can_manage_settings, false)
    WHEN 'can_manage_seed' THEN COALESCE(v_row.can_manage_seed, false)
    WHEN 'can_manage_tools' THEN COALESCE(v_row.can_manage_tools, false)
    WHEN 'can_manage_staff' THEN COALESCE(v_row.can_manage_staff, false)
    WHEN 'can_manage_business_pages' THEN COALESCE(v_row.can_manage_business_pages, false)
    WHEN 'can_manage_ads_verification' THEN COALESCE(v_row.can_manage_ads_verification, false)
    WHEN 'can_manage_store' THEN COALESCE(v_row.can_manage_store, false)
    WHEN 'can_manage_project_notes' THEN COALESCE(v_row.can_manage_project_notes, true)
    WHEN 'can_manage_audio_library' THEN COALESCE(v_row.can_manage_audio_library, false)
    WHEN 'can_manage_ar_effects' THEN COALESCE(v_row.can_manage_ar_effects, false)
    ELSE false
  END;
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean
);

CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(
  p_user_id uuid,
  p_can_manage_agencies boolean DEFAULT NULL,
  p_can_manage_withdrawals boolean DEFAULT NULL,
  p_can_manage_rooms boolean DEFAULT NULL,
  p_can_manage_users boolean DEFAULT NULL,
  p_can_manage_banners boolean DEFAULT NULL,
  p_can_send_notifications boolean DEFAULT NULL,
  p_can_manage_finance boolean DEFAULT NULL,
  p_can_manage_gifts boolean DEFAULT NULL,
  p_can_manage_rewards boolean DEFAULT NULL,
  p_can_manage_plans boolean DEFAULT NULL,
  p_can_manage_coins boolean DEFAULT NULL,
  p_can_manage_reports boolean DEFAULT NULL,
  p_can_manage_settings boolean DEFAULT NULL,
  p_can_manage_seed boolean DEFAULT NULL,
  p_can_manage_tools boolean DEFAULT NULL,
  p_can_manage_staff boolean DEFAULT NULL,
  p_can_manage_business_pages boolean DEFAULT NULL,
  p_can_manage_ads_verification boolean DEFAULT NULL,
  p_can_manage_store boolean DEFAULT NULL,
  p_can_manage_project_notes boolean DEFAULT NULL,
  p_can_manage_audio_library boolean DEFAULT NULL,
  p_can_manage_ar_effects boolean DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.has_staff_permission(auth.uid(), 'can_manage_staff')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO public.staff_user_permissions (
    user_id,
    can_manage_agencies, can_manage_withdrawals, can_manage_rooms,
    can_manage_users, can_manage_banners, can_send_notifications,
    can_manage_finance, can_manage_gifts, can_manage_rewards,
    can_manage_plans, can_manage_coins, can_manage_reports,
    can_manage_settings, can_manage_seed, can_manage_tools,
    can_manage_staff, can_manage_business_pages, can_manage_ads_verification,
    can_manage_store, can_manage_project_notes, can_manage_audio_library,
    can_manage_ar_effects,
    updated_at, updated_by
  )
  VALUES (
    p_user_id,
    COALESCE(p_can_manage_agencies, false),
    COALESCE(p_can_manage_withdrawals, false),
    COALESCE(p_can_manage_rooms, false),
    COALESCE(p_can_manage_users, false),
    COALESCE(p_can_manage_banners, false),
    COALESCE(p_can_send_notifications, false),
    COALESCE(p_can_manage_finance, false),
    COALESCE(p_can_manage_gifts, false),
    COALESCE(p_can_manage_rewards, false),
    COALESCE(p_can_manage_plans, false),
    COALESCE(p_can_manage_coins, false),
    COALESCE(p_can_manage_reports, false),
    COALESCE(p_can_manage_settings, false),
    COALESCE(p_can_manage_seed, false),
    COALESCE(p_can_manage_tools, false),
    COALESCE(p_can_manage_staff, false),
    COALESCE(p_can_manage_business_pages, false),
    COALESCE(p_can_manage_ads_verification, false),
    COALESCE(p_can_manage_store, false),
    p_can_manage_project_notes,
    COALESCE(p_can_manage_audio_library, false),
    COALESCE(p_can_manage_ar_effects, false),
    now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies         = COALESCE(p_can_manage_agencies, staff_user_permissions.can_manage_agencies),
    can_manage_withdrawals      = COALESCE(p_can_manage_withdrawals, staff_user_permissions.can_manage_withdrawals),
    can_manage_rooms            = COALESCE(p_can_manage_rooms, staff_user_permissions.can_manage_rooms),
    can_manage_users            = COALESCE(p_can_manage_users, staff_user_permissions.can_manage_users),
    can_manage_banners          = COALESCE(p_can_manage_banners, staff_user_permissions.can_manage_banners),
    can_send_notifications      = COALESCE(p_can_send_notifications, staff_user_permissions.can_send_notifications),
    can_manage_finance          = COALESCE(p_can_manage_finance, staff_user_permissions.can_manage_finance),
    can_manage_gifts            = COALESCE(p_can_manage_gifts, staff_user_permissions.can_manage_gifts),
    can_manage_rewards          = COALESCE(p_can_manage_rewards, staff_user_permissions.can_manage_rewards),
    can_manage_plans            = COALESCE(p_can_manage_plans, staff_user_permissions.can_manage_plans),
    can_manage_coins            = COALESCE(p_can_manage_coins, staff_user_permissions.can_manage_coins),
    can_manage_reports          = COALESCE(p_can_manage_reports, staff_user_permissions.can_manage_reports),
    can_manage_settings         = COALESCE(p_can_manage_settings, staff_user_permissions.can_manage_settings),
    can_manage_seed             = COALESCE(p_can_manage_seed, staff_user_permissions.can_manage_seed),
    can_manage_tools            = COALESCE(p_can_manage_tools, staff_user_permissions.can_manage_tools),
    can_manage_staff            = COALESCE(p_can_manage_staff, staff_user_permissions.can_manage_staff),
    can_manage_business_pages   = COALESCE(p_can_manage_business_pages, staff_user_permissions.can_manage_business_pages),
    can_manage_ads_verification = COALESCE(p_can_manage_ads_verification, staff_user_permissions.can_manage_ads_verification),
    can_manage_store            = COALESCE(p_can_manage_store, staff_user_permissions.can_manage_store),
    can_manage_project_notes    = COALESCE(p_can_manage_project_notes, staff_user_permissions.can_manage_project_notes),
    can_manage_audio_library    = COALESCE(p_can_manage_audio_library, staff_user_permissions.can_manage_audio_library),
    can_manage_ar_effects       = COALESCE(p_can_manage_ar_effects, staff_user_permissions.can_manage_ar_effects),
    updated_at                  = now(),
    updated_by                  = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean
) TO authenticated;

-- 2. Public storage bucket for .deepar binaries and preview thumbnails
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ar-effects', 'ar-effects', true, 52428800, NULL)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 52428800;

DROP POLICY IF EXISTS "ar_effects_public_read" ON storage.objects;
CREATE POLICY "ar_effects_public_read"
ON storage.objects FOR SELECT
USING (bucket_id = 'ar-effects');

DROP POLICY IF EXISTS "ar_effects_admin_insert" ON storage.objects;
CREATE POLICY "ar_effects_admin_insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'ar-effects'
  AND public.has_staff_permission(auth.uid(), 'can_manage_ar_effects')
);

DROP POLICY IF EXISTS "ar_effects_admin_update" ON storage.objects;
CREATE POLICY "ar_effects_admin_update"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'ar-effects'
  AND public.has_staff_permission(auth.uid(), 'can_manage_ar_effects')
)
WITH CHECK (
  bucket_id = 'ar-effects'
  AND public.has_staff_permission(auth.uid(), 'can_manage_ar_effects')
);

DROP POLICY IF EXISTS "ar_effects_admin_delete" ON storage.objects;
CREATE POLICY "ar_effects_admin_delete"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'ar-effects'
  AND public.has_staff_permission(auth.uid(), 'can_manage_ar_effects')
);

-- 3. Studio AR Effects table
CREATE TABLE IF NOT EXISTS public.studio_ar_effects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  name_ar text,
  category text NOT NULL DEFAULT 'hats'
    CHECK (category IN ('hats', 'glasses', 'jewelry', 'masks', 'cartoon', 'scenes', 'realistic', 'other')),
  provider text NOT NULL DEFAULT 'deepar'
    CHECK (provider IN ('deepar', 'snap')),
  slot text NOT NULL DEFAULT 'famo_accessory'
    CHECK (slot IN ('famo_accessory', 'famo_env')),
  effect_url text NOT NULL,
  preview_image_url text,
  icon text NOT NULL DEFAULT '✨',
  swatch text NOT NULL DEFAULT 'linear-gradient(135deg, #6366f1, #ec4899)',
  sort_order integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  is_builtin boolean NOT NULL DEFAULT false,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_studio_ar_effects_active_sort
  ON public.studio_ar_effects (provider, is_active, sort_order, created_at DESC);

ALTER TABLE public.studio_ar_effects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "studio_ar_effects_public_read" ON public.studio_ar_effects;
CREATE POLICY "studio_ar_effects_public_read"
ON public.studio_ar_effects FOR SELECT
USING (
  is_active = true
  OR public.has_staff_permission(auth.uid(), 'can_manage_ar_effects')
);

DROP POLICY IF EXISTS "studio_ar_effects_admin_all" ON public.studio_ar_effects;
CREATE POLICY "studio_ar_effects_admin_all"
ON public.studio_ar_effects FOR ALL TO authenticated
USING (public.has_staff_permission(auth.uid(), 'can_manage_ar_effects'))
WITH CHECK (public.has_staff_permission(auth.uid(), 'can_manage_ar_effects'));

-- Seed the 14 verified DeepAR 3D effects (idempotent)
INSERT INTO public.studio_ar_effects (
  slug, name, name_ar, category, provider, slot, effect_url, icon, swatch, sort_order, is_active, is_builtin
)
VALUES
  (
    'viking_helmet_3d', 'Viking Helmet', 'خوذة فايكنج', 'hats', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/viking_helmet.deepar',
    '⛑️', 'linear-gradient(135deg, #475569, #b45309)', 10, true, true
  ),
  (
    'flower_crown_3d', 'Flower Crown', 'تاج الزهور', 'hats', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/flower_face.deepar',
    '🌸', 'linear-gradient(135deg, #ec4899, #fde68a)', 20, true, true
  ),
  (
    'neon_horns_3d', 'Neon Horns', 'قرون نيون', 'hats', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Neon_Devil_Horns.deepar',
    '😈', 'linear-gradient(135deg, #7c3aed, #ec4899)', 30, true, true
  ),
  (
    'aviators_3d', '3D Aviators', 'نظارات أفياتور', 'glasses', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/npm/deepar@5.6.22/effects/aviators',
    '🕶️', 'linear-gradient(135deg, #0f172a, #ca8a04)', 40, true, true
  ),
  (
    'wayfarer_3d', 'Ray-Ban 3D', 'نظارات وايفارير', 'glasses', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/ray-ban-wayfarer.deepar',
    '👓', 'linear-gradient(135deg, #1e293b, #38bdf8)', 50, true, true
  ),
  (
    'vendetta_mask_3d', 'Vendetta Mask', 'قناع فينديتا', 'masks', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Vendetta_Mask.deepar',
    '🎭', 'linear-gradient(135deg, #18181b, #e4e4e7)', 60, true, true
  ),
  (
    'lion_3d', '3D Lion', 'أسد 3D', 'masks', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/npm/deepar@5.6.22/effects/lion',
    '🦁', 'linear-gradient(135deg, #78350f, #f59e0b)', 70, true, true
  ),
  (
    'koala_3d', '3D Koala', 'كوالا 3D', 'cartoon', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/npm/deepar@5.6.22/effects/koala',
    '🐨', 'linear-gradient(135deg, #475569, #94a3b8)', 80, true, true
  ),
  (
    'dalmatian_3d', '3D Dalmatian', 'جرو 3D', 'cartoon', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/npm/deepar@5.6.22/effects/dalmatian',
    '🐶', 'linear-gradient(135deg, #1e293b, #e2e8f0)', 90, true, true
  ),
  (
    'humanoid_3d', '3D Humanoid', 'أفاتار 3D', 'cartoon', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Humanoid.deepar',
    '🤖', 'linear-gradient(135deg, #0ea5e9, #6366f1)', 100, true, true
  ),
  (
    'cartoon_exaggerator_3d', 'Cartoon Face', 'كرتون تعبيري', 'cartoon', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Emotions_Exaggerator.deepar',
    '😜', 'linear-gradient(135deg, #f59e0b, #ef4444)', 110, true, true
  ),
  (
    'fire_aura_3d', 'Fire Aura', 'هالة نارية', 'scenes', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Fire_Effect.deepar',
    '🔥', 'linear-gradient(135deg, #b91c1c, #f97316, #fde047)', 120, true, true
  ),
  (
    'pixel_hearts_3d', 'Pixel Hearts', 'قلوب بيكسل', 'scenes', 'deepar', 'famo_accessory',
    'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/Pixel_Hearts.deepar',
    '💖', 'linear-gradient(135deg, #db2777, #f472b6)', 130, true, true
  ),
  (
    'galaxy_scene_3d', '3D Galaxy Scene', 'مجرة 3D', 'scenes', 'deepar', 'famo_env',
    'https://cdn.jsdelivr.net/npm/deepar@5.6.22/effects/galaxy_background',
    '🌌', 'linear-gradient(135deg, #1e1b4b, #9333ea, #06b6d4)', 140, true, true
  )
ON CONFLICT (slug) DO NOTHING;

-- 4. RPCs
CREATE OR REPLACE FUNCTION public.list_active_studio_ar_effects(
  p_provider text DEFAULT 'deepar'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_provider text := lower(btrim(coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'deepar')));
  v_items jsonb := '[]'::jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', e.id,
      'slug', e.slug,
      'name', e.name,
      'name_ar', e.name_ar,
      'category', e.category,
      'provider', e.provider,
      'slot', e.slot,
      'effect_url', e.effect_url,
      'preview_image_url', e.preview_image_url,
      'icon', e.icon,
      'swatch', e.swatch,
      'sort_order', e.sort_order,
      'is_active', e.is_active,
      'is_builtin', e.is_builtin
    ) AS item
    FROM public.studio_ar_effects e
    WHERE e.is_active = true
      AND e.provider = v_provider
    ORDER BY e.sort_order ASC, e.created_at DESC
  ) s;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_active_studio_ar_effects(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_studio_ar_effects(
  p_search text DEFAULT NULL,
  p_category text DEFAULT 'all',
  p_include_inactive boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_cat text := lower(btrim(coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'all')));
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_ar_effects') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden', 'items', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', e.id,
      'slug', e.slug,
      'name', e.name,
      'name_ar', e.name_ar,
      'category', e.category,
      'provider', e.provider,
      'slot', e.slot,
      'effect_url', e.effect_url,
      'preview_image_url', e.preview_image_url,
      'icon', e.icon,
      'swatch', e.swatch,
      'sort_order', e.sort_order,
      'is_active', e.is_active,
      'is_builtin', e.is_builtin,
      'notes', e.notes,
      'created_by', e.created_by,
      'created_at', e.created_at,
      'updated_at', e.updated_at
    ) AS item
    FROM public.studio_ar_effects e
    WHERE (coalesce(p_include_inactive, true) = true OR e.is_active = true)
      AND (v_cat = 'all' OR lower(e.category) = v_cat)
      AND (
        v_q IS NULL
        OR e.name ILIKE '%' || v_q || '%'
        OR coalesce(e.name_ar, '') ILIKE '%' || v_q || '%'
        OR e.slug ILIKE '%' || v_q || '%'
        OR coalesce(e.notes, '') ILIKE '%' || v_q || '%'
      )
    ORDER BY e.sort_order ASC, e.created_at DESC
  ) s;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_studio_ar_effects(text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_upsert_studio_ar_effect(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_slug text;
  v_name text;
  v_name_ar text;
  v_category text;
  v_provider text;
  v_slot text;
  v_effect_url text;
  v_preview_url text;
  v_icon text;
  v_swatch text;
  v_sort_order integer;
  v_is_active boolean;
  v_notes text;
  v_row public.studio_ar_effects%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_ar_effects') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  v_name := left(btrim(coalesce(p_payload->>'name', '')), 80);
  IF v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'name_required');
  END IF;

  v_effect_url := btrim(coalesce(p_payload->>'effect_url', ''));
  IF v_effect_url = '' OR v_effect_url !~* '^https?://' THEN
    RETURN jsonb_build_object('success', false, 'error', 'valid_effect_url_required');
  END IF;

  v_name_ar := nullif(left(btrim(coalesce(p_payload->>'name_ar', '')), 80), '');
  v_category := lower(btrim(coalesce(nullif(btrim(coalesce(p_payload->>'category', '')), ''), 'hats')));
  IF v_category NOT IN ('hats', 'glasses', 'jewelry', 'masks', 'cartoon', 'scenes', 'realistic', 'other') THEN
    v_category := 'other';
  END IF;

  v_provider := lower(btrim(coalesce(nullif(btrim(coalesce(p_payload->>'provider', '')), ''), 'deepar')));
  IF v_provider NOT IN ('deepar', 'snap') THEN
    v_provider := 'deepar';
  END IF;

  v_slot := lower(btrim(coalesce(nullif(btrim(coalesce(p_payload->>'slot', '')), ''), 'famo_accessory')));
  IF v_slot NOT IN ('famo_accessory', 'famo_env') THEN
    v_slot := 'famo_accessory';
  END IF;

  v_preview_url := nullif(btrim(coalesce(p_payload->>'preview_image_url', '')), '');
  IF v_preview_url IS NOT NULL AND v_preview_url !~* '^https?://' THEN
    v_preview_url := NULL;
  END IF;

  v_icon := coalesce(nullif(left(btrim(coalesce(p_payload->>'icon', '')), 12), ''), '✨');
  v_swatch := coalesce(nullif(left(btrim(coalesce(p_payload->>'swatch', '')), 200), ''), 'linear-gradient(135deg, #6366f1, #ec4899)');
  v_sort_order := greatest(0, least(coalesce((p_payload->>'sort_order')::integer, 100), 99999));
  v_is_active := coalesce((p_payload->>'is_active')::boolean, true);
  v_notes := nullif(left(btrim(coalesce(p_payload->>'notes', '')), 500), '');

  v_id := nullif(btrim(coalesce(p_payload->>'id', '')), '')::uuid;

  IF v_id IS NOT NULL THEN
    UPDATE public.studio_ar_effects
    SET name = v_name,
        name_ar = v_name_ar,
        category = v_category,
        provider = v_provider,
        slot = v_slot,
        effect_url = v_effect_url,
        preview_image_url = v_preview_url,
        icon = v_icon,
        swatch = v_swatch,
        sort_order = v_sort_order,
        is_active = v_is_active,
        notes = v_notes,
        updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_found');
    END IF;
  ELSE
    v_slug := lower(regexp_replace(coalesce(nullif(btrim(coalesce(p_payload->>'slug', '')), ''), v_name), '[^a-zA-Z0-9]+', '_', 'g'));
    v_slug := btrim(v_slug, '_');
    IF v_slug = '' THEN
      v_slug := 'ar_effect';
    END IF;
    v_slug := left(v_slug, 64);

    IF EXISTS (SELECT 1 FROM public.studio_ar_effects WHERE slug = v_slug) THEN
      v_slug := left(v_slug, 52) || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    END IF;

    INSERT INTO public.studio_ar_effects (
      slug, name, name_ar, category, provider, slot,
      effect_url, preview_image_url, icon, swatch,
      sort_order, is_active, is_builtin, notes, created_by
    )
    VALUES (
      v_slug, v_name, v_name_ar, v_category, v_provider, v_slot,
      v_effect_url, v_preview_url, v_icon, v_swatch,
      v_sort_order, v_is_active, false, v_notes, v_uid
    )
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object('success', true, 'item', to_jsonb(v_row));
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_studio_ar_effect(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_studio_ar_effect(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_ar_effects') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  DELETE FROM public.studio_ar_effects WHERE id = p_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_studio_ar_effect(uuid) TO authenticated;

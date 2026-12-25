-- FAMO Phase 1: Ready-Made Video & Post Templates + User-Created Templates + Monthly Contest
-- All 12 initial official templates are FREE (is_vip_only = false); admins can toggle VIP gating later.

CREATE TABLE IF NOT EXISTS public.studio_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  title text NOT NULL,
  title_ar text,
  description text,
  description_ar text,
  category text NOT NULL DEFAULT 'trending',
  aspect_ratio text NOT NULL DEFAULT '9:16' CHECK (aspect_ratio IN ('9:16', '1:1', '16:9')),
  duration_sec integer NOT NULL DEFAULT 12 CHECK (duration_sec BETWEEN 4 AND 60),
  slot_count integer NOT NULL DEFAULT 1 CHECK (slot_count BETWEEN 1 AND 8),
  recipe jsonb NOT NULL DEFAULT '{}'::jsonb,
  preview_poster_url text,
  preview_accent text,
  creator_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_official boolean NOT NULL DEFAULT false,
  is_vip_only boolean NOT NULL DEFAULT false,
  is_featured boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  moderation_status text NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  moderation_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  contest_month text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'),
  usage_count bigint NOT NULL DEFAULT 0,
  unique_users_count bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_template_usages (
  id bigserial PRIMARY KEY,
  template_id uuid NOT NULL REFERENCES public.studio_templates(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL,
  usage_month text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio_template_usages_unique_post UNIQUE (template_id, user_id, post_id)
);

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public.studio_templates(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_studio_templates_discover
  ON public.studio_templates (visibility, moderation_status, is_active, is_featured DESC, usage_count DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_templates_category
  ON public.studio_templates (category, visibility, moderation_status, is_active);

CREATE INDEX IF NOT EXISTS idx_studio_templates_creator
  ON public.studio_templates (creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_templates_contest
  ON public.studio_templates (contest_month, visibility, moderation_status, is_active, is_official);

CREATE INDEX IF NOT EXISTS idx_studio_template_usages_tpl_month
  ON public.studio_template_usages (template_id, usage_month, user_id);

CREATE INDEX IF NOT EXISTS idx_posts_template_id
  ON public.posts (template_id)
  WHERE template_id IS NOT NULL;

-- Keep updated_at current
CREATE OR REPLACE FUNCTION public.studio_templates_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_studio_templates_updated_at ON public.studio_templates;
CREATE TRIGGER trg_studio_templates_updated_at
  BEFORE UPDATE ON public.studio_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.studio_templates_touch_updated_at();

-- Enable RLS
ALTER TABLE public.studio_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_template_usages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS studio_templates_select ON public.studio_templates;
CREATE POLICY studio_templates_select
  ON public.studio_templates
  FOR SELECT
  USING (
    (is_active = true AND visibility = 'public' AND moderation_status = 'approved')
    OR creator_id = auth.uid()
    OR public.is_admin(auth.uid())
    OR public.has_staff_permission(auth.uid(), 'can_manage_reports')
  );

DROP POLICY IF EXISTS studio_templates_insert ON public.studio_templates;
CREATE POLICY studio_templates_insert
  ON public.studio_templates
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
      (creator_id = auth.uid() AND is_official = false)
      OR public.is_admin(auth.uid())
    )
  );

DROP POLICY IF EXISTS studio_templates_update ON public.studio_templates;
CREATE POLICY studio_templates_update
  ON public.studio_templates
  FOR UPDATE
  USING (
    creator_id = auth.uid()
    OR public.is_admin(auth.uid())
    OR public.has_staff_permission(auth.uid(), 'can_manage_reports')
  );

DROP POLICY IF EXISTS studio_templates_delete ON public.studio_templates;
CREATE POLICY studio_templates_delete
  ON public.studio_templates
  FOR DELETE
  USING (
    (creator_id = auth.uid() AND is_official = false)
    OR public.is_admin(auth.uid())
  );

DROP POLICY IF EXISTS studio_template_usages_select ON public.studio_template_usages;
CREATE POLICY studio_template_usages_select
  ON public.studio_template_usages
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_admin(auth.uid())
    OR public.has_staff_permission(auth.uid(), 'can_manage_reports')
  );

DROP POLICY IF EXISTS studio_template_usages_insert ON public.studio_template_usages;
CREATE POLICY studio_template_usages_insert
  ON public.studio_template_usages
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());

-- Helper: serialize a template row with safe creator info
CREATE OR REPLACE FUNCTION public.list_studio_templates(
  p_scope text DEFAULT 'discover',
  p_category text DEFAULT 'all',
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope text := lower(coalesce(nullif(trim(p_scope), ''), 'discover'));
  v_cat text := lower(coalesce(nullif(trim(p_category), ''), 'all'));
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_lim integer := greatest(1, least(coalesce(p_limit, 40), 100));
  v_rows jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'title', t.title,
      'title_ar', t.title_ar,
      'description', t.description,
      'description_ar', t.description_ar,
      'category', t.category,
      'aspect_ratio', t.aspect_ratio,
      'duration_sec', t.duration_sec,
      'slot_count', t.slot_count,
      'recipe', t.recipe,
      'preview_poster_url', t.preview_poster_url,
      'preview_accent', t.preview_accent,
      'creator_id', t.creator_id,
      'creator_name', p.name,
      'creator_avatar_url', p.avatar_url,
      'creator_verified', coalesce(p.verified, false),
      'is_official', t.is_official,
      'is_vip_only', t.is_vip_only,
      'is_featured', t.is_featured,
      'is_active', t.is_active,
      'visibility', t.visibility,
      'moderation_status', t.moderation_status,
      'moderation_note', CASE WHEN t.creator_id = v_uid OR public.is_admin(v_uid) THEN t.moderation_note ELSE NULL END,
      'contest_month', t.contest_month,
      'usage_count', t.usage_count,
      'unique_users_count', t.unique_users_count,
      'created_at', t.created_at,
      'updated_at', t.updated_at
    ) AS item
    FROM public.studio_templates t
    LEFT JOIN public.profiles p ON p.id = t.creator_id
    WHERE
      (
        (v_scope = 'discover' AND t.is_active = true AND t.visibility = 'public' AND t.moderation_status = 'approved')
        OR (v_scope = 'official' AND t.is_active = true AND t.is_official = true AND t.visibility = 'public' AND t.moderation_status = 'approved')
        OR (v_scope = 'community' AND t.is_active = true AND t.is_official = false AND t.visibility = 'public' AND t.moderation_status = 'approved')
        OR (v_scope = 'mine' AND v_uid IS NOT NULL AND t.creator_id = v_uid)
      )
      AND (v_cat = 'all' OR lower(t.category) = v_cat)
      AND (
        v_q IS NULL
        OR t.title ILIKE '%' || v_q || '%'
        OR coalesce(t.title_ar, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.description, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.description_ar, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.slug, '') ILIKE '%' || v_q || '%'
      )
    ORDER BY
      t.is_featured DESC,
      t.is_official DESC,
      t.usage_count DESC,
      t.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_studio_template(p_template_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row jsonb;
BEGIN
  IF p_template_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', t.id,
    'slug', t.slug,
    'title', t.title,
    'title_ar', t.title_ar,
    'description', t.description,
    'description_ar', t.description_ar,
    'category', t.category,
    'aspect_ratio', t.aspect_ratio,
    'duration_sec', t.duration_sec,
    'slot_count', t.slot_count,
    'recipe', t.recipe,
    'preview_poster_url', t.preview_poster_url,
    'preview_accent', t.preview_accent,
    'creator_id', t.creator_id,
    'creator_name', p.name,
    'creator_avatar_url', p.avatar_url,
    'creator_verified', coalesce(p.verified, false),
    'is_official', t.is_official,
    'is_vip_only', t.is_vip_only,
    'is_featured', t.is_featured,
    'is_active', t.is_active,
    'visibility', t.visibility,
    'moderation_status', t.moderation_status,
    'moderation_note', CASE WHEN t.creator_id = v_uid OR public.is_admin(v_uid) THEN t.moderation_note ELSE NULL END,
    'contest_month', t.contest_month,
    'usage_count', t.usage_count,
    'unique_users_count', t.unique_users_count,
    'created_at', t.created_at,
    'updated_at', t.updated_at
  )
  INTO v_row
  FROM public.studio_templates t
  LEFT JOIN public.profiles p ON p.id = t.creator_id
  WHERE t.id = p_template_id
    AND (
      (t.is_active = true AND t.visibility = 'public' AND t.moderation_status = 'approved')
      OR (v_uid IS NOT NULL AND t.creator_id = v_uid)
      OR public.is_admin(v_uid)
      OR public.has_staff_permission(v_uid, 'can_manage_reports')
    );

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_user_studio_template(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text;
  v_title_ar text;
  v_desc text;
  v_desc_ar text;
  v_category text;
  v_aspect text;
  v_duration integer;
  v_slot_count integer;
  v_visibility text;
  v_moderation text;
  v_recipe jsonb;
  v_accent text;
  v_month text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
  v_id uuid;
  v_row jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  v_title := left(trim(coalesce(p_payload->>'title', p_payload->>'title_ar', '')), 80);
  v_title_ar := nullif(left(trim(coalesce(p_payload->>'title_ar', '')), 80), '');
  IF v_title = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'title_required');
  END IF;

  v_desc := nullif(left(trim(coalesce(p_payload->>'description', '')), 260), '');
  v_desc_ar := nullif(left(trim(coalesce(p_payload->>'description_ar', '')), 260), '');

  v_category := lower(coalesce(nullif(trim(p_payload->>'category'), ''), 'trending'));
  IF v_category NOT IN ('trending','cinema','love','travel','celebration','eid','quote','magazine','promo','aesthetic','music','vlog') THEN
    v_category := 'trending';
  END IF;

  v_aspect := coalesce(nullif(trim(p_payload->>'aspect_ratio'), ''), '9:16');
  IF v_aspect NOT IN ('9:16', '1:1', '16:9') THEN
    v_aspect := '9:16';
  END IF;

  v_duration := greatest(4, least(coalesce((p_payload->>'duration_sec')::integer, 12), 60));
  v_slot_count := greatest(1, least(coalesce((p_payload->>'slot_count')::integer, 1), 8));

  v_visibility := lower(coalesce(nullif(trim(p_payload->>'visibility'), ''), 'private'));
  IF v_visibility NOT IN ('private', 'public') THEN
    v_visibility := 'private';
  END IF;

  -- Private templates are usable immediately by creator; public templates require admin review!
  v_moderation := CASE WHEN v_visibility = 'private' THEN 'approved' ELSE 'pending' END;

  v_recipe := CASE
    WHEN jsonb_typeof(p_payload->'recipe') = 'object' THEN p_payload->'recipe'
    ELSE '{}'::jsonb
  END;

  v_accent := nullif(left(trim(coalesce(p_payload->>'preview_accent', '')), 120), '');

  INSERT INTO public.studio_templates (
    title, title_ar, description, description_ar,
    category, aspect_ratio, duration_sec, slot_count,
    recipe, preview_accent, creator_id,
    is_official, is_vip_only, is_featured, is_active,
    visibility, moderation_status, contest_month
  )
  VALUES (
    v_title, v_title_ar, v_desc, v_desc_ar,
    v_category, v_aspect, v_duration, v_slot_count,
    v_recipe, v_accent, v_uid,
    false, false, false, true,
    v_visibility, v_moderation, v_month
  )
  RETURNING id INTO v_id;

  v_row := public.get_studio_template(v_id);

  RETURN jsonb_build_object(
    'success', true,
    'id', v_id,
    'visibility', v_visibility,
    'moderation_status', v_moderation,
    'contest_month', v_month,
    'template', v_row
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_user_studio_template(p_template_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_is_official boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  SELECT creator_id, is_official INTO v_owner, v_is_official
  FROM public.studio_templates
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF v_is_official AND NOT public.is_admin(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_owner IS DISTINCT FROM v_uid AND NOT public.is_admin(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  DELETE FROM public.studio_templates WHERE id = p_template_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_template_usage(
  p_template_id uuid,
  p_post_id bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_month text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
  v_tpl record;
  v_row_count integer := 0;
  v_inserted boolean := false;
  v_usage_total bigint;
  v_unique_total bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;
  IF p_template_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'template_required');
  END IF;

  SELECT id, creator_id, visibility, moderation_status, is_active
  INTO v_tpl
  FROM public.studio_templates
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF NOT (
    (v_tpl.is_active = true AND v_tpl.visibility = 'public' AND v_tpl.moderation_status = 'approved')
    OR v_tpl.creator_id = v_uid
    OR public.is_admin(v_uid)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF p_post_id IS NOT NULL THEN
    UPDATE public.posts
    SET template_id = p_template_id
    WHERE id = p_post_id
      AND (user_id = v_uid OR public.is_admin(v_uid));

    INSERT INTO public.studio_template_usages (template_id, user_id, post_id, usage_month)
    VALUES (p_template_id, v_uid, p_post_id, v_month)
    ON CONFLICT (template_id, user_id, post_id) DO NOTHING;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_inserted := v_row_count > 0;
  ELSE
    INSERT INTO public.studio_template_usages (template_id, user_id, post_id, usage_month)
    VALUES (p_template_id, v_uid, NULL, v_month);
    v_inserted := true;
  END IF;

  IF v_inserted THEN
    SELECT count(*)::bigint, count(DISTINCT user_id)::bigint
    INTO v_usage_total, v_unique_total
    FROM public.studio_template_usages
    WHERE template_id = p_template_id;

    UPDATE public.studio_templates
    SET usage_count = v_usage_total,
        unique_users_count = v_unique_total
    WHERE id = p_template_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'recorded', v_inserted);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_post_template_badges(p_post_ids bigint[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF p_post_ids IS NULL OR coalesce(array_length(p_post_ids, 1), 0) = 0 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'post_id', po.id,
      'template_id', t.id,
      'slug', t.slug,
      'title', t.title,
      'title_ar', t.title_ar,
      'category', t.category,
      'is_official', t.is_official,
      'is_vip_only', t.is_vip_only
    ) AS item
    FROM public.posts po
    JOIN public.studio_templates t ON t.id = po.template_id
    WHERE po.id = ANY(p_post_ids)
      AND t.is_active = true
      AND t.visibility = 'public'
      AND t.moderation_status = 'approved'
  ) s;

  RETURN v_rows;
END;
$$;

-- Monthly contest leaderboard:
-- Strictly counts ONLY approved public community templates CREATED in the target calendar month (t.contest_month = v_month)
-- and excludes official templates and staff/admin creators.
CREATE OR REPLACE FUNCTION public.get_monthly_template_contest_leaderboard(
  p_month text DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_month text := coalesce(nullif(trim(coalesce(p_month, '')), ''), to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'));
  v_lim integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_rows jsonb;
BEGIN
  IF v_month !~ '^\d{4}-\d{2}$' THEN
    v_month := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'rank', row_number() OVER (
        ORDER BY coalesce(u.unique_users, 0) DESC, coalesce(u.month_uses, 0) DESC, t.created_at ASC
      ),
      'template_id', t.id,
      'title', t.title,
      'title_ar', t.title_ar,
      'category', t.category,
      'aspect_ratio', t.aspect_ratio,
      'duration_sec', t.duration_sec,
      'slot_count', t.slot_count,
      'preview_accent', t.preview_accent,
      'recipe', t.recipe,
      'contest_month', t.contest_month,
      'creator_id', t.creator_id,
      'creator_name', p.name,
      'creator_avatar_url', p.avatar_url,
      'creator_verified', coalesce(p.verified, false),
      'unique_users_count', coalesce(u.unique_users, 0),
      'month_uses_count', coalesce(u.month_uses, 0),
      'created_at', t.created_at
    ) AS item
    FROM public.studio_templates t
    JOIN public.profiles p ON p.id = t.creator_id
    LEFT JOIN (
      SELECT
        stu.template_id,
        count(*)::bigint AS month_uses,
        count(DISTINCT stu.user_id)::bigint AS unique_users
      FROM public.studio_template_usages stu
      WHERE stu.usage_month = v_month
      GROUP BY stu.template_id
    ) u ON u.template_id = t.id
    WHERE t.contest_month = v_month
      AND t.is_official = false
      AND t.visibility = 'public'
      AND t.moderation_status = 'approved'
      AND t.is_active = true
      AND coalesce(p.isadmin, false) = false
      AND coalesce(p.admin_role, '') NOT IN ('admin', 'manager')
      AND coalesce(p.staff_role, '') NOT IN ('admin', 'manager', 'super_admin')
      AND NOT EXISTS (
        SELECT 1 FROM public.v_staff_users su WHERE su.id = t.creator_id
      )
    ORDER BY coalesce(u.unique_users, 0) DESC, coalesce(u.month_uses, 0) DESC, t.created_at ASC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object(
    'month', v_month,
    'entries', v_rows
  );
END;
$$;

-- Admin RPCs
CREATE OR REPLACE FUNCTION public.admin_list_studio_templates(
  p_status text DEFAULT 'all',
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(coalesce(nullif(trim(p_status), ''), 'all'));
  v_lim integer := greatest(1, least(coalesce(p_limit, 100), 250));
  v_rows jsonb;
BEGIN
  IF NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden', 'items', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'title', t.title,
      'title_ar', t.title_ar,
      'description', t.description,
      'description_ar', t.description_ar,
      'category', t.category,
      'aspect_ratio', t.aspect_ratio,
      'duration_sec', t.duration_sec,
      'slot_count', t.slot_count,
      'recipe', t.recipe,
      'preview_accent', t.preview_accent,
      'creator_id', t.creator_id,
      'creator_name', p.name,
      'creator_avatar_url', p.avatar_url,
      'is_official', t.is_official,
      'is_vip_only', t.is_vip_only,
      'is_featured', t.is_featured,
      'is_active', t.is_active,
      'visibility', t.visibility,
      'moderation_status', t.moderation_status,
      'moderation_note', t.moderation_note,
      'reviewed_at', t.reviewed_at,
      'contest_month', t.contest_month,
      'usage_count', t.usage_count,
      'unique_users_count', t.unique_users_count,
      'created_at', t.created_at
    ) AS item
    FROM public.studio_templates t
    LEFT JOIN public.profiles p ON p.id = t.creator_id
    WHERE
      v_status = 'all'
      OR (v_status = 'pending' AND t.visibility = 'public' AND t.moderation_status = 'pending')
      OR (v_status = 'approved' AND t.moderation_status = 'approved')
      OR (v_status = 'rejected' AND t.moderation_status = 'rejected')
      OR (v_status = 'official' AND t.is_official = true)
    ORDER BY
      CASE WHEN t.visibility = 'public' AND t.moderation_status = 'pending' THEN 0 ELSE 1 END,
      t.is_official DESC,
      t.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('success', true, 'items', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_studio_template(
  p_template_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(coalesce(trim(p_decision), ''));
  v_note text := nullif(left(trim(coalesce(p_note, '')), 400), '');
BEGIN
  IF NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  UPDATE public.studio_templates
  SET moderation_status = v_dec,
      moderation_note = v_note,
      reviewed_by = v_uid,
      reviewed_at = now()
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'moderation_status', v_dec);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_studio_template(
  p_template_id uuid,
  p_is_vip_only boolean DEFAULT NULL,
  p_is_featured boolean DEFAULT NULL,
  p_is_active boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT (public.is_admin(v_uid) OR public.has_staff_permission(v_uid, 'can_manage_reports')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.studio_templates
  SET is_vip_only = coalesce(p_is_vip_only, is_vip_only),
      is_featured = coalesce(p_is_featured, is_featured),
      is_active = coalesce(p_is_active, is_active)
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- Grants
GRANT EXECUTE ON FUNCTION public.list_studio_templates(text, text, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_studio_template(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_user_studio_template(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_studio_template(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_template_usage(uuid, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_post_template_badges(bigint[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_template_contest_leaderboard(text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_studio_templates(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_studio_template(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_studio_template(uuid, boolean, boolean, boolean) TO authenticated;

-- Seed 12 FREE Official FAMO Templates (is_vip_only = false; admin toggleable later)
INSERT INTO public.studio_templates (
  slug, title, title_ar, description, description_ar,
  category, aspect_ratio, duration_sec, slot_count,
  preview_accent, is_official, is_vip_only, is_featured, is_active,
  visibility, moderation_status, recipe
)
VALUES
  (
    'cinema-spotlight',
    'Cinema Spotlight',
    'سبوت لايت سينمائي',
    'Widescreen letterbox drama with warm golden grade and bold opening title.',
    'إطار سينمائي أنيق بألوان دافئة وحركة تكبير ناعمة مع عنوان افتتاحي جذاب.',
    'cinema', '9:16', 12, 2,
    'linear-gradient(135deg,#0f172a,#78350f,#f59e0b)',
    true, false, true, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#0f172a,#1e293b,#78350f)',
      'filter_preset', 'dramatic',
      'frame_style', 'cinema_bars',
      'motion', 'zoom_in',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Title','label_ar','العنوان','text','ليلة لا تُنسى','x',0.5,'y',0.78,'size',0.068,'color','#fde68a','stylePreset','classic','start_sec',0.3,'end_sec',6.0),
        jsonb_build_object('id','t2','label','Subtitle','label_ar','الوصف','text','FAMO CINEMA','x',0.5,'y',0.86,'size',0.04,'color','#ffffff','stylePreset','glass','start_sec',1.0,'end_sec',12.0)
      )
    )
  ),
  (
    'beat-flash-reel',
    'Beat Flash Reel',
    'ريل الإيقاع السريع',
    'High-energy 4-slot montage with crisp flash cuts and vivid color punch.',
    'مونتاج سريع من 4 لقطات مع وميض خاطف وألوان نابضة بالحياة.',
    'trending', '9:16', 10, 4,
    'linear-gradient(135deg,#db2777,#7c3aed,#06b6d4)',
    true, false, true, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#1e1b4b,#7c3aed,#db2777)',
      'filter_preset', 'vivid',
      'frame_style', 'neon_glow',
      'motion', 'pulse',
      'transition', 'flash',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Hook','label_ar','جملة خاطفة','text','أفضل اللحظات ⚡','x',0.5,'y',0.16,'size',0.065,'color','#facc15','stylePreset','neon','start_sec',0.0,'end_sec',4.5),
        jsonb_build_object('id','t2','label','CTA','label_ar','الختام','text','شاركنا لحظتك ✨','x',0.5,'y',0.84,'size',0.05,'color','#ffffff','stylePreset','gradient','start_sec',6.5,'end_sec',10.0)
      )
    )
  ),
  (
    'royal-gold-moment',
    'Royal Gold Moment',
    'اللحظة الذهبية الملكية',
    'Luxury double gold border designed for milestones, wins, and VIP celebrations.',
    'إطار ذهبي فاخر مزدوج مناسب للاحتفالات والإنجازات واللحظات المميزة.',
    'celebration', '9:16', 12, 2,
    'linear-gradient(135deg,#1c1917,#a16207,#fde047)',
    true, false, true, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#09090b,#422006,#a16207)',
      'filter_preset', 'warm',
      'frame_style', 'royal_gold',
      'motion', 'zoom_out',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Headline','label_ar','العنوان الملكي','text','لحظة فخر ✨','x',0.5,'y',0.18,'size',0.066,'color','#fef08a','stylePreset','glass','start_sec',0.2,'end_sec',11.5),
        jsonb_build_object('id','t2','label','Name','label_ar','الاسم أو التوقيع','text','تألق دائم','x',0.5,'y',0.83,'size',0.048,'color','#fde68a','stylePreset','classic','start_sec',2.0,'end_sec',12.0)
      )
    )
  ),
  (
    'romantic-love-story',
    'Romantic Love Story',
    'قصة حب رومانسية',
    'Soft dreamy glow and gentle floating pan for couples and warm memories.',
    'إضاءة حالمة ناعمة وحركة انسيابية دافئة للذكريات الرومانسية واللحظات الغالية.',
    'love', '9:16', 14, 3,
    'linear-gradient(135deg,#831843,#ec4899,#fbcfe8)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#4c0519,#9d174d,#f472b6)',
      'filter_preset', 'dreamy',
      'frame_style', 'soft_frame',
      'motion', 'pan_up',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Title','label_ar','عنوان القصة','text','أجمل قصة ♥','x',0.5,'y',0.18,'size',0.064,'color','#ffe4e6','stylePreset','classic','start_sec',0.3,'end_sec',6.0),
        jsonb_build_object('id','t2','label','Message','label_ar','رسالة','text','كل يوم معك أجمل','x',0.5,'y',0.82,'size',0.048,'color','#ffffff','stylePreset','glass','start_sec',6.2,'end_sec',14.0)
      )
    )
  ),
  (
    'polaroid-memories',
    'Polaroid Memories',
    'ذكريات بولارويد',
    'Classic nostalgic Polaroid card frame for 3 cherished photo or video memories.',
    'إطار بولارويد كلاسيكي دافئ لعرض 3 لقطات أو ذكريات مميزة بتدرج فينتج.',
    'aesthetic', '9:16', 12, 3,
    'linear-gradient(135deg,#92400e,#d97706,#fef3c7)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#292524,#78350f,#d6d3d1)',
      'filter_preset', 'vintage',
      'frame_style', 'polaroid',
      'motion', 'zoom_in',
      'transition', 'slide_left',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Memory Note','label_ar','تعليق الذكرى','text','ذكريات لا تُمحى','x',0.5,'y',0.84,'size',0.056,'color','#fef3c7','stylePreset','classic','start_sec',0.0,'end_sec',12.0)
      )
    )
  ),
  (
    'travel-postcards',
    'Travel Postcards',
    'بطاقات السفر',
    'Dynamic horizontal slide montage with clean broadcast-style location banner.',
    'انتقالات سفر سريعة بين 4 لقطات مع شريط أنيق لاسم المدينة أو الوجهة.',
    'travel', '9:16', 12, 4,
    'linear-gradient(135deg,#0c4a6e,#0284c7,#38bdf8)',
    true, false, true, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#082f49,#0369a1,#22d3ee)',
      'filter_preset', 'cool',
      'frame_style', 'minimal_border',
      'motion', 'pan_right',
      'transition', 'slide_left',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Destination','label_ar','الوجهة','text','رحلة جديدة ✈️','x',0.5,'y',0.14,'size',0.06,'color','#38bdf8','stylePreset','banner','start_sec',0.2,'end_sec',6.0),
        jsonb_build_object('id','t2','label','Tagline','label_ar','عبارة السفر','text','كل مكان يحكي قصة','x',0.5,'y',0.85,'size',0.044,'color','#ffffff','stylePreset','glass','start_sec',6.0,'end_sec',12.0)
      )
    )
  ),
  (
    'birthday-celebration',
    'Birthday Celebration',
    'احتفال عيد الميلاد',
    'Bright joyful celebration template with lively motion and glowing headline.',
    'قالب احتفالي مبهج بألوان مشرقة وحركة حيوية لتهاني أعياد الميلاد والمناسبات.',
    'celebration', '9:16', 12, 3,
    'linear-gradient(135deg,#7e22ce,#ec4899,#fb923c)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#4c1d95,#be185d,#ea580c)',
      'filter_preset', 'vivid',
      'frame_style', 'royal_gold',
      'motion', 'pulse',
      'transition', 'flash',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Wish','label_ar','التهنئة','text','عيد ميلاد سعيد 🎂','x',0.5,'y',0.17,'size',0.068,'color','#fde047','stylePreset','gradient','start_sec',0.0,'end_sec',12.0),
        jsonb_build_object('id','t2','label','Name','label_ar','الاسم','text','عام مليء بالفرح','x',0.5,'y',0.83,'size',0.048,'color','#ffffff','stylePreset','glass','start_sec',1.5,'end_sec',12.0)
      )
    )
  ),
  (
    'eid-royal-greeting',
    'Eid Royal Greeting',
    'تهنئة العيد الفاخرة',
    'Warm emerald and gold greeting frame crafted for Eid and festive wishes.',
    'تصميم زمردي وذهبي راقٍ مخصص لتهاني الأعياد والمناسبات السعيدة.',
    'eid', '9:16', 12, 2,
    'linear-gradient(135deg,#064e3b,#059669,#facc15)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#022c22,#065f46,#ca8a04)',
      'filter_preset', 'warm',
      'frame_style', 'royal_gold',
      'motion', 'zoom_out',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Greeting','label_ar','التهنئة','text','عيدكم مبارك ✨','x',0.5,'y',0.2,'size',0.072,'color','#fde68a','stylePreset','classic','start_sec',0.2,'end_sec',12.0),
        jsonb_build_object('id','t2','label','Subtext','label_ar','رسالة قصيرة','text','كل عام وأنتم بألف خير','x',0.5,'y',0.82,'size',0.048,'color','#ecfdf5','stylePreset','glass','start_sec',1.2,'end_sec',12.0)
      )
    )
  ),
  (
    'daily-quote-card',
    'Daily Quote Card',
    'بطاقة اقتباس يومية',
    'Minimal dark monochrome frame that puts your words and mood front and center.',
    'إطار هادئ بألوان كلاسيكية يبرز كلماتك واقتباساتك اليومية بوضوح وأناقة.',
    'quote', '9:16', 10, 1,
    'linear-gradient(135deg,#09090b,#334155,#94a3b8)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#020617,#1e293b,#475569)',
      'filter_preset', 'fade',
      'frame_style', 'minimal_border',
      'motion', 'zoom_in',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Quote','label_ar','الاقتباس','text','اصنع يومك بإيجابية','x',0.5,'y',0.48,'size',0.068,'color','#f8fafc','stylePreset','glass','start_sec',0.0,'end_sec',10.0),
        jsonb_build_object('id','t2','label','Author','label_ar','الكاتب','text','— FAMO','x',0.5,'y',0.64,'size',0.04,'color','#cbd5e1','stylePreset','classic','start_sec',1.0,'end_sec',10.0)
      )
    )
  ),
  (
    'magazine-cover-star',
    'Magazine Cover Star',
    'غلاف مجلة النجوم',
    'High-fashion editorial magazine masthead frame for standout portraits.',
    'تصميم غلاف مجلة عصري يبرز صورك وإطلالاتك بأسلوب نجوم الموضة.',
    'magazine', '9:16', 10, 1,
    'linear-gradient(135deg,#18181b,#be123c,#fda4af)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#18181b,#3f3f46,#881337)',
      'filter_preset', 'noir',
      'frame_style', 'magazine',
      'motion', 'zoom_out',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Masthead','label_ar','اسم المجلة','text','FAMO STYLE','x',0.5,'y',0.12,'size',0.082,'color','#ffffff','stylePreset','classic','start_sec',0.0,'end_sec',10.0),
        jsonb_build_object('id','t2','label','Cover Story','label_ar','عنوان الغلاف','text','نجم هذا الأسبوع','x',0.5,'y',0.83,'size',0.056,'color','#fde047','stylePreset','banner','start_sec',0.8,'end_sec',10.0)
      )
    )
  ),
  (
    'brand-promo-showcase',
    'Brand Promo Showcase',
    'عرض ترويجي للمنتجات',
    'Clean multi-slot product showcase with bold promo banner and call to action.',
    'عرض احترافي من 3 لقطات مع شريط إعلاني واضح مناسب للمتاجر وصفحات الأعمال.',
    'promo', '9:16', 12, 3,
    'linear-gradient(135deg,#1e3a8a,#4f46e5,#06b6d4)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#0f172a,#312e81,#0284c7)',
      'filter_preset', 'vivid',
      'frame_style', 'minimal_border',
      'motion', 'slide_zoom',
      'transition', 'slide_left',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Offer','label_ar','العرض','text','جديدنا الآن 🔥','x',0.5,'y',0.15,'size',0.064,'color','#38bdf8','stylePreset','banner','start_sec',0.0,'end_sec',6.0),
        jsonb_build_object('id','t2','label','CTA','label_ar','الدعوة للإجراء','text','اطلب الآن عبر صفحتنا','x',0.5,'y',0.84,'size',0.048,'color','#ffffff','stylePreset','gradient','start_sec',6.0,'end_sec',12.0)
      )
    )
  ),
  (
    'sunset-aesthetic-vibe',
    'Sunset Aesthetic Vibe',
    'أجواء الغروب الساحرة',
    'Golden-hour palette with smooth gentle drift for calming lifestyle clips.',
    'تدرجات ساعة الغروب الدافئة مع حركة هادئة لمقاطع اليوميات والأجواء الجميلة.',
    'aesthetic', '9:16', 12, 2,
    'linear-gradient(135deg,#7c2d12,#e11d48,#fbbf24)',
    true, false, false, true, 'public', 'approved',
    jsonb_build_object(
      'gradient', 'linear-gradient(135deg,#431407,#9f1239,#f59e0b)',
      'filter_preset', 'sunset',
      'frame_style', 'soft_frame',
      'motion', 'pan_up',
      'transition', 'fade',
      'text_layers', jsonb_build_array(
        jsonb_build_object('id','t1','label','Mood','label_ar','المزاج','text','لحظة هدوء 🌅','x',0.5,'y',0.8,'size',0.06,'color','#fef3c7','stylePreset','classic','start_sec',0.5,'end_sec',11.5)
      )
    )
  )
ON CONFLICT (slug) DO NOTHING;

-- Record migration version
INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225040000', 'studio_video_templates_system')
ON CONFLICT (version) DO NOTHING;

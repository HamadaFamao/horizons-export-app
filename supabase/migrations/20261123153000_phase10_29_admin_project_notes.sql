-- Phase 10.29: Admin Project Notes & Task Tracker
-- 1. Staff permission column + v_staff_users + 21-param admin_update_staff_permissions + has_staff_permission
-- 2. famo_private authority helpers (is_project_notes_manager, can_access_project_notes)
-- 3. Sequence, 4 tables (project_notes, project_note_comments, project_note_attachments, project_note_audit_logs)
-- 4. Strict RLS + REVOKE direct client writes
-- 5. Private storage bucket 'project-notes-attachments' + storage RLS
-- 6. SECURITY DEFINER RPCs (SET search_path = '', granted ONLY to authenticated)

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ============================================================================
-- 1. STAFF PERMISSIONS INTEGRATION
-- ============================================================================
ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_project_notes boolean NOT NULL DEFAULT true;

ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_project_notes boolean DEFAULT NULL;

CREATE OR REPLACE VIEW public.v_staff_users AS
SELECT
  p.id,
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
  (sup.user_id IS NOT NULL) AS has_individual_permissions,
  COALESCE(sup.can_manage_business_pages, rp.can_manage_business_pages, false) AS can_manage_business_pages,
  COALESCE(sup.can_manage_ads_verification, rp.can_manage_ads_verification, false) AS can_manage_ads_verification,
  COALESCE(sup.can_manage_store, rp.can_manage_store, false) AS can_manage_store,
  COALESCE(sup.can_manage_project_notes, rp.can_manage_project_notes, true) AS can_manage_project_notes
FROM public.profiles p
LEFT JOIN public.admin_role_permissions rp ON rp.role = p.staff_role
LEFT JOIN public.staff_user_permissions sup ON sup.user_id = p.id
WHERE p.staff_role IS NOT NULL;

GRANT SELECT ON public.v_staff_users TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_user_id uuid, p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
    ELSE false
  END;
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean
);

CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(
  p_user_id uuid,
  p_can_manage_agencies boolean DEFAULT NULL::boolean,
  p_can_manage_withdrawals boolean DEFAULT NULL::boolean,
  p_can_manage_rooms boolean DEFAULT NULL::boolean,
  p_can_manage_users boolean DEFAULT NULL::boolean,
  p_can_manage_banners boolean DEFAULT NULL::boolean,
  p_can_send_notifications boolean DEFAULT NULL::boolean,
  p_can_manage_finance boolean DEFAULT NULL::boolean,
  p_can_manage_gifts boolean DEFAULT NULL::boolean,
  p_can_manage_rewards boolean DEFAULT NULL::boolean,
  p_can_manage_plans boolean DEFAULT NULL::boolean,
  p_can_manage_coins boolean DEFAULT NULL::boolean,
  p_can_manage_reports boolean DEFAULT NULL::boolean,
  p_can_manage_settings boolean DEFAULT NULL::boolean,
  p_can_manage_seed boolean DEFAULT NULL::boolean,
  p_can_manage_tools boolean DEFAULT NULL::boolean,
  p_can_manage_staff boolean DEFAULT NULL::boolean,
  p_can_manage_business_pages boolean DEFAULT NULL::boolean,
  p_can_manage_ads_verification boolean DEFAULT NULL::boolean,
  p_can_manage_store boolean DEFAULT NULL::boolean,
  p_can_manage_project_notes boolean DEFAULT NULL::boolean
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
    can_manage_store, can_manage_project_notes,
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
    updated_at                  = now(),
    updated_by                  = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean
) TO authenticated;

-- ============================================================================
-- 2. AUTHORITY HELPERS IN famo_private
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS famo_private;
GRANT USAGE ON SCHEMA famo_private TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.is_project_notes_manager(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_uid IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_uid
      AND (
        COALESCE(p.isadmin, false) = true
        OR p.staff_role IN ('manager', 'super_admin')
      )
  );
$$;

CREATE OR REPLACE FUNCTION famo_private.can_access_project_notes(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_uid IS NOT NULL AND (
    famo_private.is_project_notes_manager(p_uid)
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      LEFT JOIN public.admin_role_permissions rp ON rp.role = p.staff_role
      LEFT JOIN public.staff_user_permissions sup ON sup.user_id = p.id
      WHERE p.id = p_uid
        AND p.staff_role IS NOT NULL
        AND COALESCE(sup.can_manage_project_notes, rp.can_manage_project_notes, true) = true
    )
  );
$$;

CREATE OR REPLACE FUNCTION famo_private.project_note_profile_json(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_user_id IS NULL THEN NULL
    ELSE (
      SELECT jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'avatar_url', p.avatar_url,
        'staff_role', p.staff_role,
        'profile_id', p.profile_id
      )
      FROM public.profiles p
      WHERE p.id = p_user_id
    )
  END;
$$;

REVOKE ALL ON FUNCTION
  famo_private.is_project_notes_manager(uuid),
  famo_private.can_access_project_notes(uuid),
  famo_private.project_note_profile_json(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  famo_private.is_project_notes_manager(uuid),
  famo_private.can_access_project_notes(uuid)
TO authenticated;

-- ============================================================================
-- 3. SEQUENCE & TABLES
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.project_note_number_seq
  AS bigint
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1
  NO CYCLE;

REVOKE ALL ON SEQUENCE public.project_note_number_seq FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.project_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number bigint NOT NULL UNIQUE DEFAULT nextval('public.project_note_number_seq'),
  code text NOT NULL UNIQUE GENERATED ALWAYS AS ('FAMO-' || lpad(note_number::text, 6, '0')) STORED,
  section text NOT NULL CHECK (section IN (
    'home_feed',
    'profiles_accounts',
    'login_auth',
    'posts_media',
    'live_streaming',
    'team_pk_competitions',
    'voice_rooms',
    'gifts_animations',
    'wallet_coins_payments',
    'vip_subscriptions',
    'agencies_families',
    'dating_matching',
    'mini_games',
    'messaging_notifications',
    'admin_staff',
    'studio_sound_library',
    'general_other'
  )),
  note_type text NOT NULL DEFAULT 'bug' CHECK (note_type IN (
    'bug',
    'task',
    'feature',
    'improvement',
    'ui_ux',
    'security_performance'
  )),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN (
    'low',
    'medium',
    'high',
    'critical'
  )),
  status text NOT NULL DEFAULT 'new' CHECK (status IN (
    'new',
    'in_progress',
    'ready_for_review',
    'completed',
    'deferred',
    'rejected',
    'duplicate',
    'archived'
  )),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 2 AND 8000),
  affected_url text NULL CHECK (
    affected_url IS NULL
    OR (
      char_length(affected_url) <= 1000
      AND affected_url !~* '^\s*(javascript|data|vbscript|file):'
    )
  ),
  reference_code text NULL CHECK (reference_code IS NULL OR char_length(reference_code) <= 200),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_to uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  completion_summary text NULL CHECK (completion_summary IS NULL OR char_length(completion_summary) <= 4000),
  manager_note text NULL CHECK (manager_note IS NULL OR char_length(manager_note) <= 4000),
  duplicate_of_id uuid NULL REFERENCES public.project_notes(id) ON DELETE SET NULL,
  completed_at timestamptz NULL,
  approved_at timestamptz NULL,
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_notes_not_self_duplicate CHECK (duplicate_of_id IS NULL OR duplicate_of_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_project_notes_deleted_status_created
  ON public.project_notes (deleted_at, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_notes_section_deleted_status
  ON public.project_notes (section, deleted_at, status);
CREATE INDEX IF NOT EXISTS idx_project_notes_assigned_to
  ON public.project_notes (assigned_to);
CREATE INDEX IF NOT EXISTS idx_project_notes_created_by
  ON public.project_notes (created_by);
CREATE INDEX IF NOT EXISTS idx_project_notes_code
  ON public.project_notes (code);

CREATE TABLE IF NOT EXISTS public.project_note_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.project_notes(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_note_comments_note_created
  ON public.project_note_comments (note_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.project_note_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.project_notes(id) ON DELETE CASCADE,
  comment_id uuid NULL REFERENCES public.project_note_comments(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE CHECK (char_length(btrim(storage_path)) BETWEEN 3 AND 500),
  file_name text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN (
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf'
  )),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_note_attachments_note_created
  ON public.project_note_attachments (note_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_project_note_attachments_comment
  ON public.project_note_attachments (comment_id);

CREATE TABLE IF NOT EXISTS public.project_note_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NULL REFERENCES public.project_notes(id) ON DELETE SET NULL,
  note_code text NOT NULL,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (char_length(btrim(action)) BETWEEN 2 AND 80),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_note_audit_logs_note_created
  ON public.project_note_audit_logs (note_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_note_audit_logs_note_code_created
  ON public.project_note_audit_logs (note_code, created_at DESC);

-- ============================================================================
-- 4. RLS & WRITE REVOKE HARDENING
-- ============================================================================
ALTER TABLE public.project_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_notes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.project_note_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_note_comments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.project_note_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_note_attachments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.project_note_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_note_audit_logs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON
  public.project_notes,
  public.project_note_comments,
  public.project_note_attachments,
  public.project_note_audit_logs
FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.project_notes,
  public.project_note_comments,
  public.project_note_attachments,
  public.project_note_audit_logs
FROM anon, authenticated;

GRANT SELECT ON
  public.project_notes,
  public.project_note_comments,
  public.project_note_attachments,
  public.project_note_audit_logs
TO authenticated;

DROP POLICY IF EXISTS project_notes_select_staff ON public.project_notes;
CREATE POLICY project_notes_select_staff
  ON public.project_notes
  FOR SELECT
  TO authenticated
  USING (
    famo_private.can_access_project_notes(auth.uid())
    AND (
      deleted_at IS NULL
      OR famo_private.is_project_notes_manager(auth.uid())
    )
  );

DROP POLICY IF EXISTS project_note_comments_select_staff ON public.project_note_comments;
CREATE POLICY project_note_comments_select_staff
  ON public.project_note_comments
  FOR SELECT
  TO authenticated
  USING (
    famo_private.can_access_project_notes(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.project_notes n
      WHERE n.id = project_note_comments.note_id
        AND (n.deleted_at IS NULL OR famo_private.is_project_notes_manager(auth.uid()))
    )
  );

DROP POLICY IF EXISTS project_note_attachments_select_staff ON public.project_note_attachments;
CREATE POLICY project_note_attachments_select_staff
  ON public.project_note_attachments
  FOR SELECT
  TO authenticated
  USING (
    famo_private.can_access_project_notes(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.project_notes n
      WHERE n.id = project_note_attachments.note_id
        AND (n.deleted_at IS NULL OR famo_private.is_project_notes_manager(auth.uid()))
    )
  );

DROP POLICY IF EXISTS project_note_audit_logs_select_staff ON public.project_note_audit_logs;
CREATE POLICY project_note_audit_logs_select_staff
  ON public.project_note_audit_logs
  FOR SELECT
  TO authenticated
  USING (
    famo_private.can_access_project_notes(auth.uid())
    AND (
      (note_id IS NULL AND famo_private.is_project_notes_manager(auth.uid()))
      OR EXISTS (
        SELECT 1
        FROM public.project_notes n
        WHERE n.id = project_note_audit_logs.note_id
          AND (n.deleted_at IS NULL OR famo_private.is_project_notes_manager(auth.uid()))
      )
    )
  );

-- ============================================================================
-- 5. PRIVATE STORAGE BUCKET & STORAGE RLS
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-notes-attachments',
  'project-notes-attachments',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS project_notes_attachments_storage_select ON storage.objects;
CREATE POLICY project_notes_attachments_storage_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'project-notes-attachments'
    AND famo_private.can_access_project_notes(auth.uid())
  );

DROP POLICY IF EXISTS project_notes_attachments_storage_insert ON storage.objects;
CREATE POLICY project_notes_attachments_storage_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'project-notes-attachments'
    AND famo_private.can_access_project_notes(auth.uid())
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS project_notes_attachments_storage_delete ON storage.objects;
CREATE POLICY project_notes_attachments_storage_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'project-notes-attachments'
    AND famo_private.is_project_notes_manager(auth.uid())
  );

-- ============================================================================
-- 6. SECURITY DEFINER RPCs
-- ============================================================================

-- 6.1 Staff Directory
CREATE OR REPLACE FUNCTION public.project_notes_staff_directory()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY is_mgr DESC, staff_name ASC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      (COALESCE(p.isadmin, false) = true OR p.staff_role IN ('manager', 'super_admin')) AS is_mgr,
      COALESCE(p.name, '') AS staff_name,
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'avatar_url', p.avatar_url,
        'staff_role', p.staff_role,
        'profile_id', p.profile_id,
        'is_manager', (COALESCE(p.isadmin, false) = true OR p.staff_role IN ('manager', 'super_admin')),
        'can_manage_project_notes', famo_private.can_access_project_notes(p.id)
      ) AS row_obj
    FROM public.profiles p
    WHERE p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true
  ) t;

  RETURN v_rows;
END;
$$;

-- 6.2 Get single note with full hydration, comments, attachments, and audit logs
CREATE OR REPLACE FUNCTION public.project_notes_get(p_note_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_manager boolean;
  v_note public.project_notes%ROWTYPE;
  v_dup jsonb := NULL;
  v_comments jsonb := '[]'::jsonb;
  v_attachments jsonb := '[]'::jsonb;
  v_audit_logs jsonb := '[]'::jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_note_id IS NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_is_manager := famo_private.is_project_notes_manager(v_actor);

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id;

  IF NOT FOUND OR (v_note.deleted_at IS NOT NULL AND NOT v_is_manager) THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_note.duplicate_of_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', d.id,
      'code', d.code,
      'title', CASE WHEN d.deleted_at IS NULL OR v_is_manager THEN d.title ELSE NULL END,
      'status', d.status,
      'deleted_at', CASE WHEN v_is_manager THEN d.deleted_at ELSE NULL END
    )
    INTO v_dup
    FROM public.project_notes d
    WHERE d.id = v_note.duplicate_of_id;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'note_id', c.note_id,
      'author_id', c.author_id,
      'body', c.body,
      'created_at', c.created_at,
      'updated_at', c.updated_at,
      'author_profile', famo_private.project_note_profile_json(c.author_id)
    )
    ORDER BY c.created_at ASC
  ), '[]'::jsonb)
  INTO v_comments
  FROM public.project_note_comments c
  WHERE c.note_id = v_note.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'note_id', a.note_id,
      'comment_id', a.comment_id,
      'uploaded_by', a.uploaded_by,
      'storage_path', a.storage_path,
      'file_name', a.file_name,
      'mime_type', a.mime_type,
      'byte_size', a.byte_size,
      'created_at', a.created_at,
      'uploaded_by_profile', famo_private.project_note_profile_json(a.uploaded_by)
    )
    ORDER BY a.created_at ASC
  ), '[]'::jsonb)
  INTO v_attachments
  FROM public.project_note_attachments a
  WHERE a.note_id = v_note.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', l.id,
      'note_id', l.note_id,
      'note_code', l.note_code,
      'actor_id', l.actor_id,
      'action', l.action,
      'details', l.details,
      'created_at', l.created_at,
      'actor_profile', famo_private.project_note_profile_json(l.actor_id)
    )
    ORDER BY l.created_at DESC
  ), '[]'::jsonb)
  INTO v_audit_logs
  FROM public.project_note_audit_logs l
  WHERE l.note_id = v_note.id;

  RETURN jsonb_build_object(
    'id', v_note.id,
    'note_number', v_note.note_number,
    'code', v_note.code,
    'section', v_note.section,
    'note_type', v_note.note_type,
    'priority', v_note.priority,
    'status', v_note.status,
    'title', v_note.title,
    'description', v_note.description,
    'affected_url', v_note.affected_url,
    'reference_code', v_note.reference_code,
    'created_by', v_note.created_by,
    'assigned_to', v_note.assigned_to,
    'completed_by', v_note.completed_by,
    'approved_by', v_note.approved_by,
    'completion_summary', v_note.completion_summary,
    'manager_note', v_note.manager_note,
    'duplicate_of_id', v_note.duplicate_of_id,
    'duplicate_of', v_dup,
    'duplicate_of_code', COALESCE(v_dup->>'code', NULL),
    'completed_at', v_note.completed_at,
    'approved_at', v_note.approved_at,
    'deleted_at', v_note.deleted_at,
    'deleted_by', v_note.deleted_by,
    'created_at', v_note.created_at,
    'updated_at', v_note.updated_at,
    'created_by_profile', famo_private.project_note_profile_json(v_note.created_by),
    'assigned_to_profile', famo_private.project_note_profile_json(v_note.assigned_to),
    'completed_by_profile', famo_private.project_note_profile_json(v_note.completed_by),
    'approved_by_profile', famo_private.project_note_profile_json(v_note.approved_by),
    'comment_count', jsonb_array_length(v_comments),
    'attachment_count', jsonb_array_length(v_attachments),
    'comments', v_comments,
    'attachments', v_attachments,
    'audit_logs', v_audit_logs,
    'is_manager', v_is_manager
  );
END;
$$;

-- 6.3 List notes with filters + KPI stats + per-section stats
CREATE OR REPLACE FUNCTION public.project_notes_list(
  p_section text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_note_type text DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL,
  p_created_by uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_date_from timestamptz DEFAULT NULL,
  p_date_to timestamptz DEFAULT NULL,
  p_view text DEFAULT 'open',
  p_include_deleted boolean DEFAULT false,
  p_limit integer DEFAULT 200,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_manager boolean;
  v_view text;
  v_include_deleted boolean;
  v_limit integer;
  v_offset integer;
  v_search text;
  v_section text;
  v_status text;
  v_priority text;
  v_note_type text;
  v_items jsonb;
  v_by_section jsonb;
  v_stats jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  v_is_manager := famo_private.is_project_notes_manager(v_actor);
  v_view := COALESCE(NULLIF(lower(btrim(p_view)), ''), 'open');
  v_include_deleted := COALESCE(p_include_deleted, false) AND v_is_manager;
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);
  v_search := NULLIF(btrim(p_search), '');
  v_section := NULLIF(btrim(p_section), '');
  v_status := NULLIF(btrim(p_status), '');
  v_priority := NULLIF(btrim(p_priority), '');
  v_note_type := NULLIF(btrim(p_note_type), '');

  SELECT COALESCE(jsonb_agg(item_row ORDER BY sort_created DESC, sort_num DESC), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      n.created_at AS sort_created,
      n.note_number AS sort_num,
      jsonb_build_object(
        'id', n.id,
        'note_number', n.note_number,
        'code', n.code,
        'section', n.section,
        'note_type', n.note_type,
        'priority', n.priority,
        'status', n.status,
        'title', n.title,
        'description', n.description,
        'affected_url', n.affected_url,
        'reference_code', n.reference_code,
        'created_by', n.created_by,
        'assigned_to', n.assigned_to,
        'completed_by', n.completed_by,
        'approved_by', n.approved_by,
        'completion_summary', n.completion_summary,
        'manager_note', n.manager_note,
        'duplicate_of_id', n.duplicate_of_id,
        'duplicate_of_code', dup.code,
        'completed_at', n.completed_at,
        'approved_at', n.approved_at,
        'deleted_at', n.deleted_at,
        'deleted_by', n.deleted_by,
        'created_at', n.created_at,
        'updated_at', n.updated_at,
        'created_by_profile', famo_private.project_note_profile_json(n.created_by),
        'assigned_to_profile', famo_private.project_note_profile_json(n.assigned_to),
        'completed_by_profile', famo_private.project_note_profile_json(n.completed_by),
        'approved_by_profile', famo_private.project_note_profile_json(n.approved_by),
        'comment_count', COALESCE(cc.cnt, 0),
        'attachment_count', COALESCE(ac.cnt, 0)
      ) AS item_row
    FROM public.project_notes n
    LEFT JOIN public.project_notes dup ON dup.id = n.duplicate_of_id
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS cnt
      FROM public.project_note_comments c
      WHERE c.note_id = n.id
    ) cc ON true
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS cnt
      FROM public.project_note_attachments a
      WHERE a.note_id = n.id
    ) ac ON true
    WHERE
      (
        CASE
          WHEN v_view IN ('trash', 'deleted') THEN (v_is_manager AND n.deleted_at IS NOT NULL)
          WHEN v_include_deleted THEN true
          ELSE n.deleted_at IS NULL
        END
      )
      AND (
        CASE
          WHEN v_status IS NOT NULL THEN
            CASE
              WHEN v_status IN ('closed', 'finalized_other') THEN n.status IN ('rejected', 'duplicate', 'archived')
              WHEN v_status = 'open' THEN n.status IN ('new', 'in_progress', 'ready_for_review', 'deferred')
              ELSE n.status = v_status
            END
          WHEN v_view = 'open' THEN n.status IN ('new', 'in_progress', 'ready_for_review', 'deferred')
          WHEN v_view IN ('closed', 'finalized_other') THEN n.status IN ('rejected', 'duplicate', 'archived')
          ELSE true
        END
      )
      AND (v_section IS NULL OR n.section = v_section)
      AND (v_priority IS NULL OR n.priority = v_priority)
      AND (v_note_type IS NULL OR n.note_type = v_note_type)
      AND (p_assigned_to IS NULL OR n.assigned_to = p_assigned_to)
      AND (p_created_by IS NULL OR n.created_by = p_created_by)
      AND (p_date_from IS NULL OR n.created_at >= p_date_from)
      AND (p_date_to IS NULL OR n.created_at <= p_date_to)
      AND (
        v_search IS NULL
        OR n.code ILIKE '%' || v_search || '%'
        OR n.title ILIKE '%' || v_search || '%'
        OR n.description ILIKE '%' || v_search || '%'
        OR COALESCE(n.reference_code, '') ILIKE '%' || v_search || '%'
        OR COALESCE(n.affected_url, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY n.created_at DESC, n.note_number DESC
    LIMIT v_limit
    OFFSET v_offset
  ) sub;

  SELECT COALESCE(jsonb_object_agg(sec_key, sec_stats), '{}'::jsonb)
  INTO v_by_section
  FROM (
    SELECT
      n.section AS sec_key,
      jsonb_build_object(
        'total_count', count(*)::int,
        'open_count', count(*) FILTER (WHERE n.status IN ('new', 'in_progress', 'ready_for_review', 'deferred'))::int,
        'new_count', count(*) FILTER (WHERE n.status = 'new')::int,
        'in_progress_count', count(*) FILTER (WHERE n.status = 'in_progress')::int,
        'ready_for_review_count', count(*) FILTER (WHERE n.status = 'ready_for_review')::int,
        'completed_count', count(*) FILTER (WHERE n.status = 'completed')::int,
        'deferred_count', count(*) FILTER (WHERE n.status = 'deferred')::int,
        'rejected_count', count(*) FILTER (WHERE n.status = 'rejected')::int,
        'duplicate_count', count(*) FILTER (WHERE n.status = 'duplicate')::int,
        'archived_count', count(*) FILTER (WHERE n.status = 'archived')::int
      ) AS sec_stats
    FROM public.project_notes n
    WHERE n.deleted_at IS NULL
    GROUP BY n.section
  ) s;

  SELECT jsonb_build_object(
    'open_count', count(*) FILTER (WHERE deleted_at IS NULL AND status IN ('new', 'in_progress', 'ready_for_review', 'deferred'))::int,
    'new_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'new')::int,
    'in_progress_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'in_progress')::int,
    'ready_for_review_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'ready_for_review')::int,
    'completed_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'completed')::int,
    'deferred_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'deferred')::int,
    'rejected_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'rejected')::int,
    'duplicate_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'duplicate')::int,
    'archived_count', count(*) FILTER (WHERE deleted_at IS NULL AND status = 'archived')::int,
    'deleted_count', CASE WHEN v_is_manager THEN count(*) FILTER (WHERE deleted_at IS NOT NULL)::int ELSE 0 END,
    'by_section', v_by_section
  )
  INTO v_stats
  FROM public.project_notes;

  RETURN jsonb_build_object(
    'items', v_items,
    'stats', v_stats,
    'is_manager', v_is_manager
  );
END;
$$;

-- 6.4 Duplicate Detection
CREATE OR REPLACE FUNCTION public.project_notes_find_duplicates(
  p_section text,
  p_query text,
  p_exclude_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_query text;
  v_section text;
  v_tokens text[];
  v_results jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  v_query := btrim(COALESCE(p_query, ''));
  v_section := NULLIF(btrim(p_section), '');

  IF char_length(v_query) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(array_agg(tok), ARRAY[]::text[])
  INTO v_tokens
  FROM (
    SELECT DISTINCT tok
    FROM unnest(regexp_split_to_array(lower(v_query), '\s+')) AS tok
    WHERE char_length(tok) >= 3
    LIMIT 6
  ) t;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY match_score DESC, created_at DESC), '[]'::jsonb)
  INTO v_results
  FROM (
    SELECT
      m.created_at,
      m.match_score,
      jsonb_build_object(
        'id', m.id,
        'code', m.code,
        'section', m.section,
        'note_type', m.note_type,
        'priority', m.priority,
        'status', m.status,
        'title', m.title,
        'created_at', m.created_at,
        'assigned_to_profile', famo_private.project_note_profile_json(m.assigned_to)
      ) AS row_obj
    FROM (
      SELECT
        n.*,
        (
          CASE WHEN upper(n.code) = upper(v_query) THEN 120
               WHEN n.code ILIKE '%' || v_query || '%' THEN 90
               ELSE 0 END
          + CASE WHEN n.title ILIKE '%' || v_query || '%' THEN 45 ELSE 0 END
          + CASE WHEN n.description ILIKE '%' || v_query || '%' THEN 18 ELSE 0 END
          + COALESCE((
              SELECT sum(
                CASE WHEN n.title ILIKE '%' || tok || '%' THEN 14 ELSE 0 END
                + CASE WHEN n.description ILIKE '%' || tok || '%' THEN 6 ELSE 0 END
              )::int
              FROM unnest(v_tokens) AS tok
            ), 0)
        ) AS text_score,
        (
          CASE WHEN upper(n.code) = upper(v_query) THEN 120
               WHEN n.code ILIKE '%' || v_query || '%' THEN 90
               ELSE 0 END
          + CASE WHEN n.title ILIKE '%' || v_query || '%' THEN 45 ELSE 0 END
          + CASE WHEN n.description ILIKE '%' || v_query || '%' THEN 18 ELSE 0 END
          + COALESCE((
              SELECT sum(
                CASE WHEN n.title ILIKE '%' || tok || '%' THEN 14 ELSE 0 END
                + CASE WHEN n.description ILIKE '%' || tok || '%' THEN 6 ELSE 0 END
              )::int
              FROM unnest(v_tokens) AS tok
            ), 0)
          + CASE WHEN v_section IS NOT NULL AND n.section = v_section THEN 15 ELSE 0 END
          + CASE WHEN n.status IN ('new', 'in_progress', 'ready_for_review', 'deferred') THEN 5 ELSE 0 END
        ) AS match_score
      FROM public.project_notes n
      WHERE n.deleted_at IS NULL
        AND (p_exclude_id IS NULL OR n.id <> p_exclude_id)
    ) m
    WHERE m.text_score > 0
    ORDER BY m.match_score DESC, m.created_at DESC
    LIMIT 6
  ) ranked;

  RETURN v_results;
END;
$$;

-- 6.5 Create Note
CREATE OR REPLACE FUNCTION public.project_notes_create(
  p_section text,
  p_title text,
  p_description text,
  p_note_type text DEFAULT 'bug',
  p_priority text DEFAULT 'medium',
  p_affected_url text DEFAULT NULL,
  p_reference_code text DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_section text := btrim(COALESCE(p_section, ''));
  v_title text := btrim(COALESCE(p_title, ''));
  v_desc text := btrim(COALESCE(p_description, ''));
  v_type text := COALESCE(NULLIF(btrim(p_note_type), ''), 'bug');
  v_priority text := COALESCE(NULLIF(btrim(p_priority), ''), 'medium');
  v_affected_url text := NULLIF(btrim(p_affected_url), '');
  v_ref_code text := NULLIF(btrim(p_reference_code), '');
  v_note public.project_notes%ROWTYPE;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_section NOT IN (
    'home_feed','profiles_accounts','login_auth','posts_media','live_streaming',
    'team_pk_competitions','voice_rooms','gifts_animations','wallet_coins_payments',
    'vip_subscriptions','agencies_families','dating_matching','mini_games',
    'messaging_notifications','admin_staff','studio_sound_library','general_other'
  ) THEN
    RAISE EXCEPTION 'invalid_section' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 200 THEN
    RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_desc) < 2 OR char_length(v_desc) > 8000 THEN
    RAISE EXCEPTION 'invalid_description' USING ERRCODE = '22023';
  END IF;

  IF v_type NOT IN ('bug','task','feature','improvement','ui_ux','security_performance') THEN
    RAISE EXCEPTION 'invalid_note_type' USING ERRCODE = '22023';
  END IF;

  IF v_priority NOT IN ('low','medium','high','critical') THEN
    RAISE EXCEPTION 'invalid_priority' USING ERRCODE = '22023';
  END IF;

  IF v_affected_url IS NOT NULL AND (
    char_length(v_affected_url) > 1000
    OR v_affected_url ~* '^\s*(javascript|data|vbscript|file):'
  ) THEN
    RAISE EXCEPTION 'invalid_affected_url' USING ERRCODE = '22023';
  END IF;

  IF v_ref_code IS NOT NULL AND char_length(v_ref_code) > 200 THEN
    RAISE EXCEPTION 'invalid_reference_code' USING ERRCODE = '22023';
  END IF;

  IF p_assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_assigned_to
      AND (p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true)
  ) THEN
    RAISE EXCEPTION 'invalid_assignee' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.project_notes (
    section, note_type, priority, status, title, description,
    affected_url, reference_code, created_by, assigned_to
  )
  VALUES (
    v_section, v_type, v_priority, 'new', v_title, v_desc,
    v_affected_url, v_ref_code, v_actor, p_assigned_to
  )
  RETURNING * INTO v_note;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    v_note.id,
    v_note.code,
    v_actor,
    'created',
    jsonb_build_object(
      'section', v_note.section,
      'note_type', v_note.note_type,
      'priority', v_note.priority,
      'assigned_to', v_note.assigned_to
    )
  );

  RETURN public.project_notes_get(v_note.id);
END;
$$;

-- 6.6 Update Note (content edits by author/manager on open notes + staff progress/ready_for_review)
CREATE OR REPLACE FUNCTION public.project_notes_update(
  p_note_id uuid,
  p_section text DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_note_type text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_affected_url text DEFAULT NULL,
  p_reference_code text DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL,
  p_clear_assigned_to boolean DEFAULT false,
  p_completed_by uuid DEFAULT NULL,
  p_completion_summary text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_manager boolean;
  v_note public.project_notes%ROWTYPE;
  v_next_section text;
  v_next_title text;
  v_next_desc text;
  v_next_type text;
  v_next_priority text;
  v_next_status text;
  v_next_url text;
  v_next_ref text;
  v_next_assigned uuid;
  v_next_completed_by uuid;
  v_next_completed_at timestamptz;
  v_next_approved_by uuid;
  v_next_approved_at timestamptz;
  v_next_summary text;
  v_content_changed boolean := false;
  v_action text := 'updated';
  v_changes jsonb := '{}'::jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  v_is_manager := famo_private.is_project_notes_manager(v_actor);

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id
  FOR UPDATE;

  IF NOT FOUND OR (v_note.deleted_at IS NOT NULL AND NOT v_is_manager) THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_note.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'note_deleted_restore_first' USING ERRCODE = '22023';
  END IF;

  IF p_status IS NOT NULL THEN
    IF btrim(p_status) NOT IN (
      'new','in_progress','ready_for_review','completed',
      'deferred','rejected','duplicate','archived'
    ) THEN
      RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
    END IF;

    IF btrim(p_status) IN ('completed', 'rejected', 'duplicate', 'archived') AND NOT v_is_manager THEN
      RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_note.status IN ('completed', 'rejected', 'duplicate', 'archived') AND NOT v_is_manager THEN
    RAISE EXCEPTION 'note_finalized_manager_required' USING ERRCODE = '42501';
  END IF;

  v_next_section := CASE WHEN p_section IS NULL THEN v_note.section ELSE btrim(p_section) END;
  v_next_title := CASE WHEN p_title IS NULL THEN v_note.title ELSE btrim(p_title) END;
  v_next_desc := CASE WHEN p_description IS NULL THEN v_note.description ELSE btrim(p_description) END;
  v_next_type := CASE WHEN p_note_type IS NULL THEN v_note.note_type ELSE btrim(p_note_type) END;
  v_next_priority := CASE WHEN p_priority IS NULL THEN v_note.priority ELSE btrim(p_priority) END;
  v_next_url := CASE WHEN p_affected_url IS NULL THEN v_note.affected_url ELSE NULLIF(btrim(p_affected_url), '') END;
  v_next_ref := CASE WHEN p_reference_code IS NULL THEN v_note.reference_code ELSE NULLIF(btrim(p_reference_code), '') END;

  v_content_changed :=
    v_next_section IS DISTINCT FROM v_note.section
    OR v_next_title IS DISTINCT FROM v_note.title
    OR v_next_desc IS DISTINCT FROM v_note.description
    OR v_next_type IS DISTINCT FROM v_note.note_type
    OR v_next_priority IS DISTINCT FROM v_note.priority
    OR v_next_url IS DISTINCT FROM v_note.affected_url
    OR v_next_ref IS DISTINCT FROM v_note.reference_code;

  IF v_content_changed AND NOT v_is_manager AND v_note.created_by <> v_actor THEN
    RAISE EXCEPTION 'author_or_manager_required' USING ERRCODE = '42501';
  END IF;

  IF v_next_section NOT IN (
    'home_feed','profiles_accounts','login_auth','posts_media','live_streaming',
    'team_pk_competitions','voice_rooms','gifts_animations','wallet_coins_payments',
    'vip_subscriptions','agencies_families','dating_matching','mini_games',
    'messaging_notifications','admin_staff','studio_sound_library','general_other'
  ) THEN
    RAISE EXCEPTION 'invalid_section' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_next_title) < 2 OR char_length(v_next_title) > 200 THEN
    RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_next_desc) < 2 OR char_length(v_next_desc) > 8000 THEN
    RAISE EXCEPTION 'invalid_description' USING ERRCODE = '22023';
  END IF;

  IF v_next_type NOT IN ('bug','task','feature','improvement','ui_ux','security_performance') THEN
    RAISE EXCEPTION 'invalid_note_type' USING ERRCODE = '22023';
  END IF;

  IF v_next_priority NOT IN ('low','medium','high','critical') THEN
    RAISE EXCEPTION 'invalid_priority' USING ERRCODE = '22023';
  END IF;

  IF v_next_url IS NOT NULL AND (
    char_length(v_next_url) > 1000
    OR v_next_url ~* '^\s*(javascript|data|vbscript|file):'
  ) THEN
    RAISE EXCEPTION 'invalid_affected_url' USING ERRCODE = '22023';
  END IF;

  IF v_next_ref IS NOT NULL AND char_length(v_next_ref) > 200 THEN
    RAISE EXCEPTION 'invalid_reference_code' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_clear_assigned_to, false) THEN
    v_next_assigned := NULL;
  ELSIF p_assigned_to IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_assigned_to
        AND (p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true)
    ) THEN
      RAISE EXCEPTION 'invalid_assignee' USING ERRCODE = '22023';
    END IF;
    v_next_assigned := p_assigned_to;
  ELSE
    v_next_assigned := v_note.assigned_to;
  END IF;

  v_next_summary := CASE
    WHEN p_completion_summary IS NULL THEN v_note.completion_summary
    ELSE NULLIF(btrim(p_completion_summary), '')
  END;
  IF v_next_summary IS NOT NULL AND char_length(v_next_summary) > 4000 THEN
    RAISE EXCEPTION 'invalid_completion_summary' USING ERRCODE = '22023';
  END IF;

  IF p_completed_by IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = p_completed_by
        AND (p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true)
    ) THEN
      RAISE EXCEPTION 'invalid_completed_by' USING ERRCODE = '22023';
    END IF;
    v_next_completed_by := p_completed_by;
  ELSE
    v_next_completed_by := v_note.completed_by;
  END IF;

  v_next_status := COALESCE(NULLIF(btrim(p_status), ''), v_note.status);
  v_next_completed_at := v_note.completed_at;
  v_next_approved_by := v_note.approved_by;
  v_next_approved_at := v_note.approved_at;

  IF v_next_status = 'ready_for_review' THEN
    v_next_completed_by := COALESCE(v_next_completed_by, v_next_assigned, v_actor);
    v_next_completed_at := COALESCE(v_next_completed_at, now());
    v_next_approved_by := NULL;
    v_next_approved_at := NULL;
  ELSIF v_next_status = 'completed' THEN
    -- Only managers reach here
    IF v_next_completed_by IS NULL THEN
      v_next_completed_by := COALESCE(v_next_assigned, v_actor);
    END IF;
    v_next_completed_at := COALESCE(v_next_completed_at, now());
    v_next_approved_by := v_actor;
    v_next_approved_at := now();
  ELSIF v_next_status IN ('rejected', 'duplicate', 'archived') THEN
    IF v_next_status = 'duplicate' AND v_note.duplicate_of_id IS NULL THEN
      RAISE EXCEPTION 'duplicate_target_required_use_finalize' USING ERRCODE = '22023';
    END IF;
  ELSIF v_next_status IN ('new', 'in_progress', 'deferred') AND v_note.status IS DISTINCT FROM v_next_status THEN
    v_next_approved_by := NULL;
    v_next_approved_at := NULL;
    IF v_next_status IN ('new', 'in_progress') THEN
      v_next_completed_at := NULL;
    END IF;
  END IF;

  UPDATE public.project_notes
  SET
    section = v_next_section,
    title = v_next_title,
    description = v_next_desc,
    note_type = v_next_type,
    priority = v_next_priority,
    status = v_next_status,
    affected_url = v_next_url,
    reference_code = v_next_ref,
    assigned_to = v_next_assigned,
    completed_by = v_next_completed_by,
    completed_at = v_next_completed_at,
    approved_by = v_next_approved_by,
    approved_at = v_next_approved_at,
    completion_summary = v_next_summary,
    updated_at = now()
  WHERE id = v_note.id;

  IF v_next_status IS DISTINCT FROM v_note.status THEN
    v_changes := v_changes || jsonb_build_object('status', jsonb_build_object('from', v_note.status, 'to', v_next_status));
    v_action := CASE
      WHEN v_next_status = 'ready_for_review' THEN 'submitted_for_review'
      WHEN v_next_status = 'completed' THEN 'approved_completed'
      ELSE 'status_changed'
    END;
  END IF;
  IF v_next_assigned IS DISTINCT FROM v_note.assigned_to THEN
    v_changes := v_changes || jsonb_build_object('assigned_to', jsonb_build_object('from', v_note.assigned_to, 'to', v_next_assigned));
  END IF;
  IF v_next_priority IS DISTINCT FROM v_note.priority THEN
    v_changes := v_changes || jsonb_build_object('priority', jsonb_build_object('from', v_note.priority, 'to', v_next_priority));
  END IF;
  IF v_next_section IS DISTINCT FROM v_note.section THEN
    v_changes := v_changes || jsonb_build_object('section', jsonb_build_object('from', v_note.section, 'to', v_next_section));
  END IF;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (v_note.id, v_note.code, v_actor, v_action, v_changes);

  RETURN public.project_notes_get(v_note.id);
END;
$$;

-- 6.7 Manager Approve as Completed (4-actor separation: completed_by vs approved_by)
CREATE OR REPLACE FUNCTION public.project_notes_approve(
  p_note_id uuid,
  p_completed_by uuid,
  p_manager_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
  v_mgr_note text := NULLIF(btrim(p_manager_note), '');
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor)
     OR NOT famo_private.is_project_notes_manager(v_actor) THEN
    RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
  END IF;

  IF p_completed_by IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_completed_by
      AND (p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true)
  ) THEN
    RAISE EXCEPTION 'valid_completed_by_required' USING ERRCODE = '22023';
  END IF;

  IF v_mgr_note IS NOT NULL AND char_length(v_mgr_note) > 4000 THEN
    RAISE EXCEPTION 'invalid_manager_note' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_note.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'note_deleted_restore_first' USING ERRCODE = '22023';
  END IF;

  UPDATE public.project_notes
  SET
    status = 'completed',
    completed_by = p_completed_by,
    approved_by = v_actor,
    completed_at = COALESCE(completed_at, now()),
    approved_at = now(),
    manager_note = COALESCE(v_mgr_note, manager_note),
    duplicate_of_id = NULL,
    updated_at = now()
  WHERE id = v_note.id;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    v_note.id,
    v_note.code,
    v_actor,
    'approved_completed',
    jsonb_build_object(
      'previous_status', v_note.status,
      'completed_by', p_completed_by,
      'approved_by', v_actor,
      'manager_note', v_mgr_note
    )
  );

  RETURN public.project_notes_get(v_note.id);
END;
$$;

-- 6.8 Manager Finalize Status (rejected / duplicate / archived / reopen to new or in_progress)
CREATE OR REPLACE FUNCTION public.project_notes_finalize_status(
  p_note_id uuid,
  p_status text,
  p_reason text DEFAULT NULL,
  p_duplicate_of_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
  v_status text := btrim(COALESCE(p_status, ''));
  v_reason text := NULLIF(btrim(p_reason), '');
  v_dup_code text := NULL;
  v_action text;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor)
     OR NOT famo_private.is_project_notes_manager(v_actor) THEN
    RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('rejected', 'duplicate', 'archived', 'new', 'in_progress') THEN
    RAISE EXCEPTION 'invalid_finalize_status' USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL AND char_length(v_reason) > 4000 THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_note.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'note_deleted_restore_first' USING ERRCODE = '22023';
  END IF;

  IF v_status = 'rejected' THEN
    IF v_reason IS NULL OR char_length(v_reason) < 2 THEN
      RAISE EXCEPTION 'rejection_reason_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.project_notes
    SET
      status = 'rejected',
      manager_note = v_reason,
      duplicate_of_id = NULL,
      approved_by = NULL,
      approved_at = NULL,
      updated_at = now()
    WHERE id = v_note.id;
    v_action := 'rejected';

  ELSIF v_status = 'duplicate' THEN
    IF p_duplicate_of_id IS NULL OR p_duplicate_of_id = v_note.id THEN
      RAISE EXCEPTION 'invalid_duplicate_target' USING ERRCODE = '22023';
    END IF;
    SELECT code INTO v_dup_code
    FROM public.project_notes
    WHERE id = p_duplicate_of_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'duplicate_target_not_found' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.project_notes
    SET
      status = 'duplicate',
      duplicate_of_id = p_duplicate_of_id,
      manager_note = COALESCE(v_reason, manager_note),
      approved_by = NULL,
      approved_at = NULL,
      updated_at = now()
    WHERE id = v_note.id;
    v_action := 'marked_duplicate';

  ELSIF v_status = 'archived' THEN
    UPDATE public.project_notes
    SET
      status = 'archived',
      manager_note = COALESCE(v_reason, manager_note),
      updated_at = now()
    WHERE id = v_note.id;
    v_action := 'archived';

  ELSE
    -- Reopen to 'new' or 'in_progress'
    UPDATE public.project_notes
    SET
      status = v_status,
      completed_by = NULL,
      completed_at = NULL,
      approved_by = NULL,
      approved_at = NULL,
      duplicate_of_id = NULL,
      manager_note = COALESCE(v_reason, manager_note),
      updated_at = now()
    WHERE id = v_note.id;
    v_action := 'reopened';
  END IF;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    v_note.id,
    v_note.code,
    v_actor,
    v_action,
    jsonb_build_object(
      'previous_status', v_note.status,
      'new_status', v_status,
      'reason', v_reason,
      'duplicate_of_id', p_duplicate_of_id,
      'duplicate_of_code', v_dup_code
    )
  );

  RETURN public.project_notes_get(v_note.id);
END;
$$;

-- 6.9 Manager Soft / Permanent Delete (sequence NEVER decremented)
CREATE OR REPLACE FUNCTION public.project_notes_delete(
  p_note_id uuid,
  p_permanent boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
  v_storage_paths jsonb := '[]'::jsonb;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor)
     OR NOT famo_private.is_project_notes_manager(v_actor) THEN
    RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(p_permanent, false) THEN
    IF v_note.deleted_at IS NULL THEN
      UPDATE public.project_notes
      SET
        deleted_at = now(),
        deleted_by = v_actor,
        updated_at = now()
      WHERE id = v_note.id;

      INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
      VALUES (
        v_note.id,
        v_note.code,
        v_actor,
        'soft_deleted',
        jsonb_build_object('previous_status', v_note.status)
      );
    END IF;

    RETURN jsonb_build_object(
      'deleted', true,
      'permanent', false,
      'note_id', v_note.id,
      'code', v_note.code,
      'storage_paths', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(jsonb_agg(a.storage_path), '[]'::jsonb)
  INTO v_storage_paths
  FROM public.project_note_attachments a
  WHERE a.note_id = v_note.id;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    NULL,
    v_note.code,
    v_actor,
    'permanently_deleted',
    jsonb_build_object(
      'deleted_note_id', v_note.id,
      'title', v_note.title,
      'section', v_note.section,
      'status', v_note.status,
      'attachment_count', jsonb_array_length(v_storage_paths)
    )
  );

  DELETE FROM public.project_notes WHERE id = v_note.id;

  RETURN jsonb_build_object(
    'deleted', true,
    'permanent', true,
    'note_id', v_note.id,
    'code', v_note.code,
    'storage_paths', v_storage_paths
  );
END;
$$;

-- 6.10 Manager Restore from Trash
CREATE OR REPLACE FUNCTION public.project_notes_restore(p_note_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor)
     OR NOT famo_private.is_project_notes_manager(v_actor) THEN
    RAISE EXCEPTION 'manager_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_note.deleted_at IS NOT NULL THEN
    UPDATE public.project_notes
    SET
      deleted_at = NULL,
      deleted_by = NULL,
      updated_at = now()
    WHERE id = v_note.id;

    INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
    VALUES (
      v_note.id,
      v_note.code,
      v_actor,
      'restored',
      jsonb_build_object('status', v_note.status)
    );
  END IF;

  RETURN public.project_notes_get(v_note.id);
END;
$$;

-- 6.11 Add Comment
CREATE OR REPLACE FUNCTION public.project_notes_add_comment(
  p_note_id uuid,
  p_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
  v_body text := btrim(COALESCE(p_body, ''));
  v_comment public.project_note_comments%ROWTYPE;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_body) < 1 OR char_length(v_body) > 4000 THEN
    RAISE EXCEPTION 'invalid_comment_body' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id;

  IF NOT FOUND OR v_note.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.project_note_comments (note_id, author_id, body)
  VALUES (v_note.id, v_actor, v_body)
  RETURNING * INTO v_comment;

  UPDATE public.project_notes
  SET updated_at = now()
  WHERE id = v_note.id;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    v_note.id,
    v_note.code,
    v_actor,
    'comment_added',
    jsonb_build_object('comment_id', v_comment.id)
  );

  RETURN jsonb_build_object(
    'id', v_comment.id,
    'note_id', v_comment.note_id,
    'author_id', v_comment.author_id,
    'body', v_comment.body,
    'created_at', v_comment.created_at,
    'updated_at', v_comment.updated_at,
    'author_profile', famo_private.project_note_profile_json(v_comment.author_id)
  );
END;
$$;

-- 6.12 Register Private Attachment Metadata
CREATE OR REPLACE FUNCTION public.project_notes_register_attachment(
  p_note_id uuid,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_byte_size bigint,
  p_comment_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_note public.project_notes%ROWTYPE;
  v_path text := btrim(COALESCE(p_storage_path, ''));
  v_file_name text := btrim(COALESCE(p_file_name, ''));
  v_mime text := lower(btrim(COALESCE(p_mime_type, '')));
  v_att public.project_note_attachments%ROWTYPE;
BEGIN
  IF NOT famo_private.can_access_project_notes(v_actor) THEN
    RAISE EXCEPTION 'project_notes_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_note
  FROM public.project_notes
  WHERE id = p_note_id;

  IF NOT FOUND OR v_note.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF p_comment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.project_note_comments c
    WHERE c.id = p_comment_id AND c.note_id = v_note.id
  ) THEN
    RAISE EXCEPTION 'invalid_comment_id' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_path) < 3 OR char_length(v_path) > 500
     OR position('..' IN v_path) > 0
     OR split_part(v_path, '/', 1) <> v_actor::text THEN
    RAISE EXCEPTION 'invalid_storage_path' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_file_name) < 1 OR char_length(v_file_name) > 255 THEN
    RAISE EXCEPTION 'invalid_file_name' USING ERRCODE = '22023';
  END IF;

  IF v_mime NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf') THEN
    RAISE EXCEPTION 'invalid_mime_type' USING ERRCODE = '22023';
  END IF;

  IF p_byte_size IS NULL OR p_byte_size < 1 OR p_byte_size > 10485760 THEN
    RAISE EXCEPTION 'invalid_byte_size' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.project_note_attachments (
    note_id, comment_id, uploaded_by, storage_path, file_name, mime_type, byte_size
  )
  VALUES (
    v_note.id, p_comment_id, v_actor, v_path, v_file_name, v_mime, p_byte_size
  )
  RETURNING * INTO v_att;

  UPDATE public.project_notes
  SET updated_at = now()
  WHERE id = v_note.id;

  INSERT INTO public.project_note_audit_logs (note_id, note_code, actor_id, action, details)
  VALUES (
    v_note.id,
    v_note.code,
    v_actor,
    'attachment_added',
    jsonb_build_object(
      'attachment_id', v_att.id,
      'file_name', v_att.file_name,
      'mime_type', v_att.mime_type,
      'byte_size', v_att.byte_size
    )
  );

  RETURN jsonb_build_object(
    'id', v_att.id,
    'note_id', v_att.note_id,
    'comment_id', v_att.comment_id,
    'uploaded_by', v_att.uploaded_by,
    'storage_path', v_att.storage_path,
    'file_name', v_att.file_name,
    'mime_type', v_att.mime_type,
    'byte_size', v_att.byte_size,
    'created_at', v_att.created_at,
    'uploaded_by_profile', famo_private.project_note_profile_json(v_att.uploaded_by)
  );
END;
$$;

-- ============================================================================
-- 7. FUNCTION GRANTS (authenticated ONLY)
-- ============================================================================
REVOKE ALL ON FUNCTION
  public.project_notes_staff_directory(),
  public.project_notes_get(uuid),
  public.project_notes_list(text, text, text, text, uuid, uuid, text, timestamptz, timestamptz, text, boolean, integer, integer),
  public.project_notes_find_duplicates(text, text, uuid),
  public.project_notes_create(text, text, text, text, text, text, text, uuid),
  public.project_notes_update(uuid, text, text, text, text, text, text, text, text, uuid, boolean, uuid, text),
  public.project_notes_approve(uuid, uuid, text),
  public.project_notes_finalize_status(uuid, text, text, uuid),
  public.project_notes_delete(uuid, boolean),
  public.project_notes_restore(uuid),
  public.project_notes_add_comment(uuid, text),
  public.project_notes_register_attachment(uuid, text, text, text, bigint, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.project_notes_staff_directory(),
  public.project_notes_get(uuid),
  public.project_notes_list(text, text, text, text, uuid, uuid, text, timestamptz, timestamptz, text, boolean, integer, integer),
  public.project_notes_find_duplicates(text, text, uuid),
  public.project_notes_create(text, text, text, text, text, text, text, uuid),
  public.project_notes_update(uuid, text, text, text, text, text, text, text, text, uuid, boolean, uuid, text),
  public.project_notes_approve(uuid, uuid, text),
  public.project_notes_finalize_status(uuid, text, text, uuid),
  public.project_notes_delete(uuid, boolean),
  public.project_notes_restore(uuid),
  public.project_notes_add_comment(uuid, text),
  public.project_notes_register_attachment(uuid, text, text, text, bigint, uuid)
TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

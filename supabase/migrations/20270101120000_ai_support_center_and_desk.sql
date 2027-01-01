-- FAMO AI Support Center, Ticket Desk, Deduplicated Common Complaints Tracker
-- & Staff Performance Log.
-- English-only migration. Preserves exact column order of public.v_staff_users.

-- 1. Staff permission: can_manage_support
ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_support boolean NOT NULL DEFAULT false;

ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_support boolean;

UPDATE public.admin_role_permissions
SET can_manage_support = CASE
  WHEN role IN ('manager', 'super_admin', 'support') THEN true
  ELSE false
END;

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
    COALESCE(sup.can_manage_ar_effects, rp.can_manage_ar_effects, false) AS can_manage_ar_effects,
    COALESCE(sup.can_manage_support, rp.can_manage_support, false) AS can_manage_support
   FROM public.profiles p
     LEFT JOIN public.admin_role_permissions rp ON rp.role = p.staff_role
     LEFT JOIN public.staff_user_permissions sup ON sup.user_id = p.id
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
    WHEN 'can_manage_support' THEN COALESCE(v_row.can_manage_support, false)
    ELSE false
  END;
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean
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
  p_can_manage_ar_effects boolean DEFAULT NULL,
  p_can_manage_support boolean DEFAULT NULL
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
    can_manage_ar_effects, can_manage_support,
    updated_at, updated_by
  ) VALUES (
    p_user_id,
    p_can_manage_agencies, p_can_manage_withdrawals, p_can_manage_rooms,
    p_can_manage_users, p_can_manage_banners, p_can_send_notifications,
    p_can_manage_finance, p_can_manage_gifts, p_can_manage_rewards,
    p_can_manage_plans, p_can_manage_coins, p_can_manage_reports,
    p_can_manage_settings, p_can_manage_seed, p_can_manage_tools,
    p_can_manage_staff, p_can_manage_business_pages, p_can_manage_ads_verification,
    p_can_manage_store, p_can_manage_project_notes, p_can_manage_audio_library,
    p_can_manage_ar_effects, p_can_manage_support,
    now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies = COALESCE(EXCLUDED.can_manage_agencies, public.staff_user_permissions.can_manage_agencies),
    can_manage_withdrawals = COALESCE(EXCLUDED.can_manage_withdrawals, public.staff_user_permissions.can_manage_withdrawals),
    can_manage_rooms = COALESCE(EXCLUDED.can_manage_rooms, public.staff_user_permissions.can_manage_rooms),
    can_manage_users = COALESCE(EXCLUDED.can_manage_users, public.staff_user_permissions.can_manage_users),
    can_manage_banners = COALESCE(EXCLUDED.can_manage_banners, public.staff_user_permissions.can_manage_banners),
    can_send_notifications = COALESCE(EXCLUDED.can_send_notifications, public.staff_user_permissions.can_send_notifications),
    can_manage_finance = COALESCE(EXCLUDED.can_manage_finance, public.staff_user_permissions.can_manage_finance),
    can_manage_gifts = COALESCE(EXCLUDED.can_manage_gifts, public.staff_user_permissions.can_manage_gifts),
    can_manage_rewards = COALESCE(EXCLUDED.can_manage_rewards, public.staff_user_permissions.can_manage_rewards),
    can_manage_plans = COALESCE(EXCLUDED.can_manage_plans, public.staff_user_permissions.can_manage_plans),
    can_manage_coins = COALESCE(EXCLUDED.can_manage_coins, public.staff_user_permissions.can_manage_coins),
    can_manage_reports = COALESCE(EXCLUDED.can_manage_reports, public.staff_user_permissions.can_manage_reports),
    can_manage_settings = COALESCE(EXCLUDED.can_manage_settings, public.staff_user_permissions.can_manage_settings),
    can_manage_seed = COALESCE(EXCLUDED.can_manage_seed, public.staff_user_permissions.can_manage_seed),
    can_manage_tools = COALESCE(EXCLUDED.can_manage_tools, public.staff_user_permissions.can_manage_tools),
    can_manage_staff = COALESCE(EXCLUDED.can_manage_staff, public.staff_user_permissions.can_manage_staff),
    can_manage_business_pages = COALESCE(EXCLUDED.can_manage_business_pages, public.staff_user_permissions.can_manage_business_pages),
    can_manage_ads_verification = COALESCE(EXCLUDED.can_manage_ads_verification, public.staff_user_permissions.can_manage_ads_verification),
    can_manage_store = COALESCE(EXCLUDED.can_manage_store, public.staff_user_permissions.can_manage_store),
    can_manage_project_notes = COALESCE(EXCLUDED.can_manage_project_notes, public.staff_user_permissions.can_manage_project_notes),
    can_manage_audio_library = COALESCE(EXCLUDED.can_manage_audio_library, public.staff_user_permissions.can_manage_audio_library),
    can_manage_ar_effects = COALESCE(EXCLUDED.can_manage_ar_effects, public.staff_user_permissions.can_manage_ar_effects),
    can_manage_support = COALESCE(EXCLUDED.can_manage_support, public.staff_user_permissions.can_manage_support),
    updated_at = now(),
    updated_by = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean
) TO authenticated;

-- 2. Private storage bucket for support attachments (screenshots / receipts / PDFs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'support-attachments',
  'support-attachments',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];

DROP POLICY IF EXISTS "support_attachments_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "support_attachments_owner_read" ON storage.objects;
DROP POLICY IF EXISTS "support_attachments_staff_all" ON storage.objects;

CREATE POLICY "support_attachments_owner_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'support-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "support_attachments_owner_read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "support_attachments_staff_all"
  ON storage.objects FOR ALL TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND public.has_staff_permission(auth.uid(), 'can_manage_support')
  )
  WITH CHECK (
    bucket_id = 'support-attachments'
    AND public.has_staff_permission(auth.uid(), 'can_manage_support')
  );

-- 3. Core Support Tables & Sequence
CREATE SEQUENCE IF NOT EXISTS public.support_ticket_number_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS public.support_common_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_key text NOT NULL UNIQUE,
  department text NOT NULL CHECK (
    department IN (
      'account_kyc',
      'wallet_payouts',
      'agencies_partners',
      'live_rooms_studio',
      'store_ads_creators',
      'safety_reports_tech'
    )
  ),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'tracking' CHECK (
    status IN ('tracking', 'investigating', 'fixing', 'resolved')
  ),
  report_count integer NOT NULL DEFAULT 1,
  unique_user_count integer NOT NULL DEFAULT 1,
  last_reported_at timestamptz NOT NULL DEFAULT now(),
  assigned_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  department text NOT NULL CHECK (
    department IN (
      'account_kyc',
      'wallet_payouts',
      'agencies_partners',
      'live_rooms_studio',
      'store_ads_creators',
      'safety_reports_tech'
    )
  ),
  mode text NOT NULL DEFAULT 'ai' CHECK (mode IN ('ai', 'ticket')),
  ai_turns integer NOT NULL DEFAULT 0,
  ai_escalation_suggested boolean NOT NULL DEFAULT false,
  ticket_number text UNIQUE,
  subject text,
  ai_summary text,
  status text NOT NULL DEFAULT 'ai_active' CHECK (
    status IN ('ai_active', 'received', 'in_review', 'replied', 'transferred', 'resolved')
  ),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  assigned_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  first_staff_reply_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  csat_rating smallint CHECK (csat_rating IS NULL OR (csat_rating BETWEEN 1 AND 5)),
  csat_comment text,
  csat_rated_at timestamptz,
  common_issue_id uuid REFERENCES public.support_common_issues(id) ON DELETE SET NULL,
  user_unread_count integer NOT NULL DEFAULT 0,
  staff_unread_count integer NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('user', 'ai', 'staff', 'system')),
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text NOT NULL DEFAULT '',
  attachment_path text,
  attachment_name text,
  is_internal boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_ticket_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  from_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_common_issue_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.support_common_issues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.support_conversations(id) ON DELETE SET NULL,
  excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issue_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.support_canned_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text NOT NULL DEFAULT 'all',
  title text NOT NULL,
  body text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_conv_user ON public.support_conversations(user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_conv_status ON public.support_conversations(mode, status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_conv_dept ON public.support_conversations(department, status);
CREATE INDEX IF NOT EXISTS idx_support_conv_assigned ON public.support_conversations(assigned_staff_id, status);
CREATE INDEX IF NOT EXISTS idx_support_msg_conv ON public.support_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_support_events_conv ON public.support_ticket_events(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_support_events_staff ON public.support_ticket_events(actor_id, event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_issues_count ON public.support_common_issues(report_count DESC, last_reported_at DESC);

ALTER TABLE public.support_common_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_common_issue_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_canned_replies ENABLE ROW LEVEL SECURITY;

-- Strict RLS: users read only their own conversations/non-internal messages; staff read via permission.
DROP POLICY IF EXISTS "support_conv_select_owner_or_staff" ON public.support_conversations;
CREATE POLICY "support_conv_select_owner_or_staff"
  ON public.support_conversations FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_staff_permission(auth.uid(), 'can_manage_support')
  );

DROP POLICY IF EXISTS "support_msg_select_owner_or_staff" ON public.support_messages;
CREATE POLICY "support_msg_select_owner_or_staff"
  ON public.support_messages FOR SELECT TO authenticated
  USING (
    public.has_staff_permission(auth.uid(), 'can_manage_support')
    OR (
      is_internal = false
      AND EXISTS (
        SELECT 1 FROM public.support_conversations c
        WHERE c.id = conversation_id AND c.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "support_events_select_staff" ON public.support_ticket_events;
CREATE POLICY "support_events_select_staff"
  ON public.support_ticket_events FOR SELECT TO authenticated
  USING (public.has_staff_permission(auth.uid(), 'can_manage_support'));

DROP POLICY IF EXISTS "support_common_issues_select_staff" ON public.support_common_issues;
CREATE POLICY "support_common_issues_select_staff"
  ON public.support_common_issues FOR SELECT TO authenticated
  USING (public.has_staff_permission(auth.uid(), 'can_manage_support'));

DROP POLICY IF EXISTS "support_canned_select_staff" ON public.support_canned_replies;
CREATE POLICY "support_canned_select_staff"
  ON public.support_canned_replies FOR SELECT TO authenticated
  USING (public.has_staff_permission(auth.uid(), 'can_manage_support'));

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.support_conversations;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;

-- Helper: validate department string
CREATE OR REPLACE FUNCTION public._support_valid_department(p_dept text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_dept IN (
    'account_kyc',
    'wallet_payouts',
    'agencies_partners',
    'live_rooms_studio',
    'store_ads_creators',
    'safety_reports_tech'
  );
$$;

-- 4. User RPCs

CREATE OR REPLACE FUNCTION public.support_start_or_get_conversation(
  p_department text,
  p_force_new boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.support_conversations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;
  IF NOT public._support_valid_department(p_department) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_department');
  END IF;

  IF NOT COALESCE(p_force_new, false) THEN
    SELECT *
      INTO v_row
      FROM public.support_conversations
     WHERE user_id = v_uid
       AND department = p_department
       AND mode = 'ai'
     ORDER BY last_message_at DESC
     LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_row), 'created', false);
    END IF;
  END IF;

  INSERT INTO public.support_conversations (user_id, department, mode, status)
  VALUES (v_uid, p_department, 'ai', 'ai_active')
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_row), 'created', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.support_list_my_conversations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', c.id,
               'department', c.department,
               'mode', c.mode,
               'ai_turns', c.ai_turns,
               'ai_escalation_suggested', c.ai_escalation_suggested,
               'ticket_number', c.ticket_number,
               'subject', c.subject,
               'status', c.status,
               'priority', c.priority,
               'assigned_staff_id', c.assigned_staff_id,
               'assigned_staff_name', sp.name,
               'assigned_staff_avatar', sp.avatar_url,
               'csat_rating', c.csat_rating,
               'user_unread_count', c.user_unread_count,
               'last_message_at', c.last_message_at,
               'created_at', c.created_at,
               'common_issue', CASE WHEN ci.id IS NULL THEN NULL ELSE jsonb_build_object(
                 'id', ci.id,
                 'title', ci.title,
                 'status', ci.status,
                 'report_count', ci.report_count
               ) END,
               'last_message_preview', (
                 SELECT left(m.body, 140)
                 FROM public.support_messages m
                 WHERE m.conversation_id = c.id AND m.is_internal = false
                 ORDER BY m.created_at DESC
                 LIMIT 1
               )
             )
             ORDER BY c.last_message_at DESC
           ),
           '[]'::jsonb
         )
    INTO v_rows
    FROM public.support_conversations c
    LEFT JOIN public.profiles sp ON sp.id = c.assigned_staff_id
    LEFT JOIN public.support_common_issues ci ON ci.id = c.common_issue_id
   WHERE c.user_id = v_uid;

  RETURN jsonb_build_object('success', true, 'conversations', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.support_get_conversation_detail(p_conversation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := public.has_staff_permission(v_uid, 'can_manage_support');
  v_conv public.support_conversations%ROWTYPE;
  v_user jsonb := NULL;
  v_staff jsonb := NULL;
  v_issue jsonb := NULL;
  v_messages jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF v_conv.user_id <> v_uid AND NOT v_is_staff THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  -- Mark unread counters read for the viewing party
  IF v_conv.user_id = v_uid AND v_conv.user_unread_count > 0 THEN
    UPDATE public.support_conversations SET user_unread_count = 0 WHERE id = p_conversation_id;
    v_conv.user_unread_count := 0;
  END IF;
  IF v_is_staff AND v_conv.staff_unread_count > 0 THEN
    UPDATE public.support_conversations SET staff_unread_count = 0 WHERE id = p_conversation_id;
    v_conv.staff_unread_count := 0;
  END IF;

  SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'profile_id', p.profile_id, 'is_verified', COALESCE(p.is_verified, false))
    INTO v_user
    FROM public.profiles p WHERE p.id = v_conv.user_id;

  IF v_conv.assigned_staff_id IS NOT NULL THEN
    SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'staff_role', p.staff_role, 'profile_id', p.profile_id)
      INTO v_staff
      FROM public.profiles p WHERE p.id = v_conv.assigned_staff_id;
  END IF;

  IF v_conv.common_issue_id IS NOT NULL THEN
    SELECT to_jsonb(ci) INTO v_issue FROM public.support_common_issues ci WHERE ci.id = v_conv.common_issue_id;
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', m.id,
               'sender_type', m.sender_type,
               'sender_id', m.sender_id,
               'sender_name', sp.name,
               'sender_avatar', sp.avatar_url,
               'body', m.body,
               'attachment_path', m.attachment_path,
               'attachment_name', m.attachment_name,
               'is_internal', m.is_internal,
               'metadata', m.metadata,
               'created_at', m.created_at
             )
             ORDER BY m.created_at ASC
           ),
           '[]'::jsonb
         )
    INTO v_messages
    FROM public.support_messages m
    LEFT JOIN public.profiles sp ON sp.id = m.sender_id
   WHERE m.conversation_id = p_conversation_id
     AND (v_is_staff OR m.is_internal = false);

  IF v_is_staff THEN
    SELECT coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', e.id,
                 'event_type', e.event_type,
                 'actor_name', ap.name,
                 'from_staff_name', fp.name,
                 'to_staff_name', tp.name,
                 'note', e.note,
                 'metadata', e.metadata,
                 'created_at', e.created_at
               )
               ORDER BY e.created_at ASC
             ),
             '[]'::jsonb
           )
      INTO v_events
      FROM public.support_ticket_events e
      LEFT JOIN public.profiles ap ON ap.id = e.actor_id
      LEFT JOIN public.profiles fp ON fp.id = e.from_staff_id
      LEFT JOIN public.profiles tp ON tp.id = e.to_staff_id
     WHERE e.conversation_id = p_conversation_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'conversation', to_jsonb(v_conv),
    'user', v_user,
    'assigned_staff', v_staff,
    'common_issue', v_issue,
    'messages', v_messages,
    'events', v_events
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.support_user_send_message(
  p_conversation_id uuid,
  p_body text,
  p_attachment_path text DEFAULT NULL,
  p_attachment_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
  v_clean_body text := btrim(coalesce(p_body, ''));
  v_msg public.support_messages%ROWTYPE;
  v_next_status text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;
  IF v_clean_body = '' AND NULLIF(btrim(coalesce(p_attachment_path, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id;
  IF NOT FOUND OR v_conv.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  INSERT INTO public.support_messages (conversation_id, sender_type, sender_id, body, attachment_path, attachment_name)
  VALUES (p_conversation_id, 'user', v_uid, left(v_clean_body, 3000), NULLIF(btrim(p_attachment_path), ''), NULLIF(btrim(p_attachment_name), ''))
  RETURNING * INTO v_msg;

  v_next_status := v_conv.status;
  IF v_conv.mode = 'ticket' THEN
    IF v_conv.status IN ('replied', 'resolved') THEN
      v_next_status := CASE WHEN v_conv.assigned_staff_id IS NOT NULL THEN 'in_review' ELSE 'received' END;
    END IF;
    UPDATE public.support_conversations
       SET status = v_next_status,
           staff_unread_count = staff_unread_count + 1,
           last_message_at = now(),
           updated_at = now()
     WHERE id = p_conversation_id;

    IF v_conv.assigned_staff_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_conv.assigned_staff_id,
        v_uid,
        'system_notice',
        'support_ticket_reply',
        format('User replied on ticket %s: %s', COALESCE(v_conv.ticket_number, ''), left(v_clean_body, 140)),
        false
      );
    END IF;
  ELSE
    UPDATE public.support_conversations
       SET last_message_at = now(),
           updated_at = now()
     WHERE id = p_conversation_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'message', to_jsonb(v_msg), 'status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.support_escalate_to_ticket(
  p_conversation_id uuid,
  p_subject text DEFAULT NULL,
  p_ai_summary text DEFAULT NULL,
  p_priority text DEFAULT 'normal',
  p_by_ai boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
  v_ticket_no text;
  v_priority text := CASE WHEN p_priority IN ('normal', 'high', 'urgent') THEN p_priority ELSE 'normal' END;
  v_subject text;
  v_staff_uid uuid;
BEGIN
  IF v_uid IS NULL AND NOT COALESCE(p_by_ai, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF NOT COALESCE(p_by_ai, false) AND v_conv.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_conv.mode = 'ticket' THEN
    RETURN jsonb_build_object('success', true, 'already_ticket', true, 'conversation', to_jsonb(v_conv));
  END IF;

  -- Enforce AI-first gate: users MUST discuss with FAMO AI before opening a human ticket
  IF NOT COALESCE(p_by_ai, false) AND COALESCE(v_conv.ai_turns, 0) < 1 AND NOT COALESCE(v_conv.ai_escalation_suggested, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ai_discussion_required');
  END IF;

  v_ticket_no := 'SUP-' || nextval('public.support_ticket_number_seq')::text;
  v_subject := COALESCE(
    NULLIF(left(btrim(coalesce(p_subject, '')), 140), ''),
    (
      SELECT left(m.body, 100)
      FROM public.support_messages m
      WHERE m.conversation_id = p_conversation_id AND m.sender_type = 'user'
      ORDER BY m.created_at ASC
      LIMIT 1
    ),
    'Support Request'
  );

  UPDATE public.support_conversations
     SET mode = 'ticket',
         ticket_number = v_ticket_no,
         subject = v_subject,
         ai_summary = COALESCE(NULLIF(btrim(coalesce(p_ai_summary, '')), ''), ai_summary),
         priority = v_priority,
         status = 'received',
         staff_unread_count = staff_unread_count + 1,
         last_message_at = now(),
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  INSERT INTO public.support_messages (conversation_id, sender_type, body, metadata)
  VALUES (
    p_conversation_id,
    'system',
    format('Ticket %s opened and sent to FAMO Support.', v_ticket_no),
    jsonb_build_object('kind', 'ticket_opened', 'ticket_number', v_ticket_no, 'by_ai', COALESCE(p_by_ai, false))
  );

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note, metadata)
  VALUES (
    p_conversation_id,
    CASE WHEN COALESCE(p_by_ai, false) THEN 'ai_auto_escalated' ELSE 'ticket_opened' END,
    v_conv.user_id,
    v_subject,
    jsonb_build_object('ticket_number', v_ticket_no, 'priority', v_priority, 'department', v_conv.department)
  );

  -- Notify active support staff (up to 15)
  FOR v_staff_uid IN
    SELECT id FROM public.v_staff_users WHERE can_manage_support = true LIMIT 15
  LOOP
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_staff_uid,
      v_conv.user_id,
      'system_notice',
      'support_ticket_new',
      format('New support ticket %s (%s): %s', v_ticket_no, v_conv.department, left(v_subject, 120)),
      false
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_conv), 'ticket_number', v_ticket_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.support_log_common_issue(
  p_conversation_id uuid,
  p_issue_key text,
  p_department text,
  p_title text,
  p_description text DEFAULT NULL,
  p_excerpt text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_conv public.support_conversations%ROWTYPE;
  v_key text;
  v_dept text;
  v_issue public.support_common_issues%ROWTYPE;
  v_inserted boolean := false;
BEGIN
  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  v_key := lower(regexp_replace(btrim(coalesce(p_issue_key, '')), '[^a-zA-Z0-9_-]+', '_', 'g'));
  v_key := left(trim(both '_' from v_key), 80);
  IF v_key = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_issue_key');
  END IF;

  v_dept := CASE WHEN public._support_valid_department(p_department) THEN p_department ELSE v_conv.department END;

  INSERT INTO public.support_common_issues (issue_key, department, title, description, report_count, unique_user_count, last_reported_at)
  VALUES (v_key, v_dept, left(btrim(coalesce(p_title, v_key)), 160), left(btrim(coalesce(p_description, '')), 500), 0, 0, now())
  ON CONFLICT (issue_key) DO UPDATE SET
    last_reported_at = now(),
    updated_at = now()
  RETURNING * INTO v_issue;

  BEGIN
    INSERT INTO public.support_common_issue_reports (issue_id, user_id, conversation_id, excerpt)
    VALUES (v_issue.id, v_conv.user_id, p_conversation_id, left(btrim(coalesce(p_excerpt, '')), 260));
    v_inserted := true;
  EXCEPTION WHEN unique_violation THEN
    v_inserted := false;
  END;

  UPDATE public.support_common_issues
     SET report_count = report_count + CASE WHEN v_inserted THEN 1 ELSE 0 END,
         unique_user_count = (SELECT count(*)::int FROM public.support_common_issue_reports WHERE issue_id = v_issue.id),
         last_reported_at = now(),
         updated_at = now()
   WHERE id = v_issue.id
   RETURNING * INTO v_issue;

  UPDATE public.support_conversations
     SET common_issue_id = v_issue.id,
         updated_at = now()
   WHERE id = p_conversation_id;

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note, metadata)
  VALUES (
    p_conversation_id,
    'common_issue_linked',
    v_conv.user_id,
    v_issue.title,
    jsonb_build_object('issue_id', v_issue.id, 'issue_key', v_issue.issue_key, 'report_count', v_issue.report_count, 'deduplicated', NOT v_inserted)
  );

  RETURN jsonb_build_object('success', true, 'issue', to_jsonb(v_issue), 'deduplicated', NOT v_inserted);
END;
$$;

CREATE OR REPLACE FUNCTION public.support_rate_ticket(
  p_conversation_id uuid,
  p_rating smallint,
  p_comment text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'unauthorized');
  END IF;
  IF p_rating < 1 OR p_rating > 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rating');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id;
  IF NOT FOUND OR v_conv.user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF v_conv.status <> 'resolved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'ticket_not_resolved');
  END IF;

  UPDATE public.support_conversations
     SET csat_rating = p_rating,
         csat_comment = NULLIF(left(btrim(coalesce(p_comment, '')), 500), ''),
         csat_rated_at = now(),
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note, metadata)
  VALUES (p_conversation_id, 'rated', v_uid, NULLIF(btrim(coalesce(p_comment, '')), ''), jsonb_build_object('rating', p_rating));

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_conv));
END;
$$;

-- 5. Admin Support Desk RPCs

CREATE OR REPLACE FUNCTION public.admin_support_get_open_count()
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.has_staff_permission(auth.uid(), 'can_manage_support') THEN (
      SELECT count(*)::int
      FROM public.support_conversations
      WHERE mode = 'ticket'
        AND status IN ('received', 'in_review', 'transferred')
    )
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_list_tickets(
  p_department text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_assigned_to text DEFAULT 'all',
  p_search text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := lower(btrim(coalesce(p_search, '')));
  v_counts jsonb;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT jsonb_build_object(
    'received', count(*) FILTER (WHERE status = 'received'),
    'in_review', count(*) FILTER (WHERE status = 'in_review'),
    'replied', count(*) FILTER (WHERE status = 'replied'),
    'transferred', count(*) FILTER (WHERE status = 'transferred'),
    'resolved', count(*) FILTER (WHERE status = 'resolved'),
    'total', count(*)
  )
  INTO v_counts
  FROM public.support_conversations
  WHERE mode = 'ticket';

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', c.id,
               'ticket_number', c.ticket_number,
               'department', c.department,
               'status', c.status,
               'priority', c.priority,
               'subject', c.subject,
               'ai_summary', c.ai_summary,
               'ai_turns', c.ai_turns,
               'staff_unread_count', c.staff_unread_count,
               'csat_rating', c.csat_rating,
               'user_id', c.user_id,
               'user_name', up.name,
               'user_avatar', up.avatar_url,
               'user_profile_id', up.profile_id,
               'assigned_staff_id', c.assigned_staff_id,
               'assigned_staff_name', sp.name,
               'assigned_staff_avatar', sp.avatar_url,
               'assigned_staff_role', sp.staff_role,
               'common_issue_id', c.common_issue_id,
               'last_message_at', c.last_message_at,
               'created_at', c.created_at,
               'resolved_at', c.resolved_at
             )
             ORDER BY
               CASE c.status
                 WHEN 'received' THEN 1
                 WHEN 'transferred' THEN 2
                 WHEN 'in_review' THEN 3
                 WHEN 'replied' THEN 4
                 ELSE 5
               END,
               CASE c.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 ELSE 3 END,
               c.last_message_at DESC
           ),
           '[]'::jsonb
         )
    INTO v_rows
    FROM public.support_conversations c
    LEFT JOIN public.profiles up ON up.id = c.user_id
    LEFT JOIN public.profiles sp ON sp.id = c.assigned_staff_id
   WHERE c.mode = 'ticket'
     AND (p_department = 'all' OR c.department = p_department)
     AND (p_status = 'all' OR c.status = p_status)
     AND (
       p_assigned_to = 'all'
       OR (p_assigned_to = 'unassigned' AND c.assigned_staff_id IS NULL)
       OR (p_assigned_to = 'mine' AND c.assigned_staff_id = v_uid)
       OR (c.assigned_staff_id::text = p_assigned_to)
     )
     AND (
       v_q = ''
       OR lower(coalesce(c.ticket_number, '')) LIKE '%' || v_q || '%'
       OR lower(coalesce(c.subject, '')) LIKE '%' || v_q || '%'
       OR lower(coalesce(up.name, '')) LIKE '%' || v_q || '%'
       OR coalesce(up.profile_id::text, '') LIKE '%' || v_q || '%'
     );

  RETURN jsonb_build_object('success', true, 'counts', v_counts, 'tickets', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_claim_ticket(p_conversation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
  v_staff_name text;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id AND mode = 'ticket';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  SELECT name INTO v_staff_name FROM public.profiles WHERE id = v_uid;

  UPDATE public.support_conversations
     SET assigned_staff_id = v_uid,
         status = CASE WHEN status IN ('received', 'transferred') THEN 'in_review' ELSE status END,
         staff_unread_count = 0,
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, to_staff_id, note)
  VALUES (p_conversation_id, 'claimed', v_uid, v_uid, format('Claimed by %s', COALESCE(v_staff_name, 'Support Staff')));

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_conv));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_reply_ticket(
  p_conversation_id uuid,
  p_body text,
  p_is_internal boolean DEFAULT false,
  p_attachment_path text DEFAULT NULL,
  p_attachment_name text DEFAULT NULL,
  p_mark_resolved boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
  v_clean_body text := btrim(coalesce(p_body, ''));
  v_msg public.support_messages%ROWTYPE;
  v_next_status text;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF v_clean_body = '' AND NULLIF(btrim(coalesce(p_attachment_path, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id AND mode = 'ticket';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  INSERT INTO public.support_messages (
    conversation_id, sender_type, sender_id, body, attachment_path, attachment_name, is_internal
  ) VALUES (
    p_conversation_id, 'staff', v_uid, left(v_clean_body, 3000),
    NULLIF(btrim(p_attachment_path), ''), NULLIF(btrim(p_attachment_name), ''),
    COALESCE(p_is_internal, false)
  )
  RETURNING * INTO v_msg;

  IF COALESCE(p_is_internal, false) THEN
    INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note)
    VALUES (p_conversation_id, 'internal_note', v_uid, left(v_clean_body, 200));
    RETURN jsonb_build_object('success', true, 'message', to_jsonb(v_msg), 'conversation', to_jsonb(v_conv));
  END IF;

  v_next_status := CASE WHEN COALESCE(p_mark_resolved, false) THEN 'resolved' ELSE 'replied' END;

  UPDATE public.support_conversations
     SET assigned_staff_id = COALESCE(assigned_staff_id, v_uid),
         first_staff_reply_at = COALESCE(first_staff_reply_at, now()),
         status = v_next_status,
         resolved_at = CASE WHEN COALESCE(p_mark_resolved, false) THEN now() ELSE resolved_at END,
         resolved_by = CASE WHEN COALESCE(p_mark_resolved, false) THEN v_uid ELSE resolved_by END,
         user_unread_count = user_unread_count + 1,
         staff_unread_count = 0,
         last_message_at = now(),
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note)
  VALUES (p_conversation_id, 'replied', v_uid, left(v_clean_body, 160));

  IF COALESCE(p_mark_resolved, false) THEN
    INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note)
    VALUES (p_conversation_id, 'resolved', v_uid, 'Resolved with reply');
  END IF;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_conv.user_id,
    v_uid,
    'system_notice',
    'support_ticket_reply',
    format(
      'FAMO Support %s on ticket %s: %s',
      CASE WHEN COALESCE(p_mark_resolved, false) THEN 'resolved' ELSE 'replied' END,
      COALESCE(v_conv.ticket_number, ''),
      left(v_clean_body, 140)
    ),
    false
  );

  RETURN jsonb_build_object('success', true, 'message', to_jsonb(v_msg), 'conversation', to_jsonb(v_conv));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_transfer_ticket(
  p_conversation_id uuid,
  p_to_staff_id uuid,
  p_note text DEFAULT NULL,
  p_new_department text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
  v_from_id uuid;
  v_to_name text;
  v_from_name text;
  v_dept text;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id AND mode = 'ticket';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.v_staff_users WHERE id = p_to_staff_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_staff');
  END IF;

  v_from_id := COALESCE(v_conv.assigned_staff_id, v_uid);
  SELECT name INTO v_from_name FROM public.profiles WHERE id = v_uid;
  SELECT name INTO v_to_name FROM public.profiles WHERE id = p_to_staff_id;
  v_dept := CASE WHEN p_new_department IS NOT NULL AND public._support_valid_department(p_new_department) THEN p_new_department ELSE v_conv.department END;

  UPDATE public.support_conversations
     SET assigned_staff_id = p_to_staff_id,
         department = v_dept,
         status = 'transferred',
         staff_unread_count = staff_unread_count + 1,
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  INSERT INTO public.support_messages (conversation_id, sender_type, sender_id, body, is_internal, metadata)
  VALUES (
    p_conversation_id,
    'staff',
    v_uid,
    format(
      'Transferred from %s to %s%s',
      COALESCE(v_from_name, 'Staff'),
      COALESCE(v_to_name, 'Colleague'),
      CASE WHEN NULLIF(btrim(coalesce(p_note, '')), '') IS NOT NULL THEN ': ' || btrim(p_note) ELSE '' END
    ),
    true,
    jsonb_build_object('kind', 'transfer_note', 'to_staff_id', p_to_staff_id, 'new_department', v_dept)
  );

  INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, from_staff_id, to_staff_id, note, metadata)
  VALUES (
    p_conversation_id,
    'transferred',
    v_uid,
    v_from_id,
    p_to_staff_id,
    NULLIF(left(btrim(coalesce(p_note, '')), 400), ''),
    jsonb_build_object('new_department', v_dept)
  );

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    p_to_staff_id,
    v_uid,
    'system_notice',
    'support_ticket_transfer',
    format('Ticket %s was transferred to you by %s.', COALESCE(v_conv.ticket_number, ''), COALESCE(v_from_name, 'a colleague')),
    false
  );

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_conv));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_update_ticket_meta(
  p_conversation_id uuid,
  p_department text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_conv public.support_conversations%ROWTYPE;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_conv FROM public.support_conversations WHERE id = p_conversation_id AND mode = 'ticket';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  UPDATE public.support_conversations
     SET department = CASE WHEN p_department IS NOT NULL AND public._support_valid_department(p_department) THEN p_department ELSE department END,
         status = CASE WHEN p_status IN ('received', 'in_review', 'replied', 'transferred', 'resolved') THEN p_status ELSE status END,
         priority = CASE WHEN p_priority IN ('normal', 'high', 'urgent') THEN p_priority ELSE priority END,
         resolved_at = CASE WHEN p_status = 'resolved' THEN COALESCE(resolved_at, now()) ELSE resolved_at END,
         resolved_by = CASE WHEN p_status = 'resolved' THEN COALESCE(resolved_by, v_uid) ELSE resolved_by END,
         updated_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_conv;

  IF p_department IS NOT NULL AND p_department <> '' THEN
    INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note)
    VALUES (p_conversation_id, 'reclassified', v_uid, format('Department set to %s', v_conv.department));
  END IF;

  IF p_status = 'resolved' THEN
    INSERT INTO public.support_ticket_events (conversation_id, event_type, actor_id, note)
    VALUES (p_conversation_id, 'resolved', v_uid, 'Ticket marked resolved');

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_conv.user_id,
      v_uid,
      'system_notice',
      'support_ticket_resolved',
      format('Ticket %s has been resolved. Tap Support Center to rate your experience.', COALESCE(v_conv.ticket_number, '')),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'conversation', to_jsonb(v_conv));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_list_common_issues(
  p_department text DEFAULT 'all',
  p_status text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_staff_permission(auth.uid(), 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', ci.id,
               'issue_key', ci.issue_key,
               'department', ci.department,
               'title', ci.title,
               'description', ci.description,
               'status', ci.status,
               'report_count', ci.report_count,
               'unique_user_count', ci.unique_user_count,
               'last_reported_at', ci.last_reported_at,
               'assigned_staff_id', ci.assigned_staff_id,
               'assigned_staff_name', sp.name,
               'resolution_note', ci.resolution_note,
               'recent_excerpts', coalesce((
                 SELECT jsonb_agg(sub.excerpt)
                 FROM (
                   SELECT r.excerpt
                   FROM public.support_common_issue_reports r
                   WHERE r.issue_id = ci.id AND NULLIF(btrim(coalesce(r.excerpt, '')), '') IS NOT NULL
                   ORDER BY r.created_at DESC
                   LIMIT 3
                 ) sub
               ), '[]'::jsonb)
             )
             ORDER BY ci.report_count DESC, ci.last_reported_at DESC
           ),
           '[]'::jsonb
         )
    INTO v_rows
    FROM public.support_common_issues ci
    LEFT JOIN public.profiles sp ON sp.id = ci.assigned_staff_id
   WHERE (p_department = 'all' OR ci.department = p_department)
     AND (p_status = 'all' OR ci.status = p_status);

  RETURN jsonb_build_object('success', true, 'issues', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_update_common_issue(
  p_issue_id uuid,
  p_status text DEFAULT NULL,
  p_department text DEFAULT NULL,
  p_assigned_staff_id uuid DEFAULT NULL,
  p_resolution_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_issue public.support_common_issues%ROWTYPE;
BEGIN
  IF NOT public.has_staff_permission(auth.uid(), 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.support_common_issues
     SET status = CASE WHEN p_status IN ('tracking', 'investigating', 'fixing', 'resolved') THEN p_status ELSE status END,
         department = CASE WHEN p_department IS NOT NULL AND public._support_valid_department(p_department) THEN p_department ELSE department END,
         assigned_staff_id = COALESCE(p_assigned_staff_id, assigned_staff_id),
         resolution_note = COALESCE(NULLIF(btrim(coalesce(p_resolution_note, '')), ''), resolution_note),
         updated_at = now()
   WHERE id = p_issue_id
   RETURNING * INTO v_issue;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true, 'issue', to_jsonb(v_issue));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_staff_metrics(p_period text DEFAULT 'week')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start timestamptz;
  v_end timestamptz := now();
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_staff_permission(auth.uid(), 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF p_period = 'prev_week' THEN
    v_start := date_trunc('week', now()) - interval '7 days';
    v_end := date_trunc('week', now());
  ELSIF p_period = 'month' THEN
    v_start := date_trunc('month', now());
  ELSIF p_period = 'all' THEN
    v_start := '2020-01-01'::timestamptz;
  ELSE
    v_start := date_trunc('week', now());
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'staff_id', s.id,
               'name', s.name,
               'avatar_url', s.avatar_url,
               'staff_role', s.staff_role,
               'profile_id', s.profile_id,
               'claimed_count', (
                 SELECT count(DISTINCT e.conversation_id)::int
                 FROM public.support_ticket_events e
                 WHERE e.actor_id = s.id AND e.event_type = 'claimed'
                   AND e.created_at >= v_start AND e.created_at < v_end
               ),
               'replied_count', (
                 SELECT count(DISTINCT e.conversation_id)::int
                 FROM public.support_ticket_events e
                 WHERE e.actor_id = s.id AND e.event_type = 'replied'
                   AND e.created_at >= v_start AND e.created_at < v_end
               ),
               'transferred_out_count', (
                 SELECT count(*)::int
                 FROM public.support_ticket_events e
                 WHERE e.event_type = 'transferred'
                   AND (e.actor_id = s.id OR e.from_staff_id = s.id)
                   AND e.created_at >= v_start AND e.created_at < v_end
               ),
               'transferred_in_count', (
                 SELECT count(*)::int
                 FROM public.support_ticket_events e
                 WHERE e.event_type = 'transferred'
                   AND e.to_staff_id = s.id
                   AND e.created_at >= v_start AND e.created_at < v_end
               ),
               'resolved_count', (
                 SELECT count(*)::int
                 FROM public.support_conversations c
                 WHERE c.mode = 'ticket'
                   AND c.resolved_by = s.id
                   AND c.resolved_at >= v_start AND c.resolved_at < v_end
               ),
               'active_assigned_count', (
                 SELECT count(*)::int
                 FROM public.support_conversations c
                 WHERE c.mode = 'ticket'
                   AND c.assigned_staff_id = s.id
                   AND c.status IN ('received', 'in_review', 'replied', 'transferred')
               ),
               'avg_first_response_minutes', (
                 SELECT round(avg(EXTRACT(EPOCH FROM (c.first_staff_reply_at - c.created_at)) / 60.0)::numeric, 1)
                 FROM public.support_conversations c
                 WHERE c.mode = 'ticket'
                   AND c.assigned_staff_id = s.id
                   AND c.first_staff_reply_at IS NOT NULL
                   AND c.first_staff_reply_at >= v_start AND c.first_staff_reply_at < v_end
               ),
               'avg_csat_rating', (
                 SELECT round(avg(c.csat_rating)::numeric, 2)
                 FROM public.support_conversations c
                 WHERE c.mode = 'ticket'
                   AND (c.resolved_by = s.id OR c.assigned_staff_id = s.id)
                   AND c.csat_rating IS NOT NULL
                   AND c.csat_rated_at >= v_start AND c.csat_rated_at < v_end
               ),
               'rated_count', (
                 SELECT count(*)::int
                 FROM public.support_conversations c
                 WHERE c.mode = 'ticket'
                   AND (c.resolved_by = s.id OR c.assigned_staff_id = s.id)
                   AND c.csat_rating IS NOT NULL
                   AND c.csat_rated_at >= v_start AND c.csat_rated_at < v_end
               )
             )
             ORDER BY s.name ASC
           ),
           '[]'::jsonb
         )
    INTO v_rows
    FROM public.v_staff_users s
   WHERE s.can_manage_support = true;

  RETURN jsonb_build_object('success', true, 'period', p_period, 'metrics', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_list_canned_replies(p_department text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_staff_permission(auth.uid(), 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM public.support_canned_replies r
   WHERE r.is_active = true
     AND (p_department IS NULL OR p_department = 'all' OR r.department IN ('all', p_department));

  RETURN jsonb_build_object('success', true, 'replies', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_support_save_canned_reply(
  p_id uuid DEFAULT NULL,
  p_department text DEFAULT 'all',
  p_title text DEFAULT NULL,
  p_body text DEFAULT NULL,
  p_delete boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.support_canned_replies%ROWTYPE;
BEGIN
  IF NOT public.has_staff_permission(v_uid, 'can_manage_support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF COALESCE(p_delete, false) AND p_id IS NOT NULL THEN
    DELETE FROM public.support_canned_replies WHERE id = p_id;
    RETURN jsonb_build_object('success', true, 'deleted', true);
  END IF;

  IF NULLIF(btrim(coalesce(p_title, '')), '') IS NULL OR NULLIF(btrim(coalesce(p_body, '')), '') IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'title_and_body_required');
  END IF;

  IF p_id IS NOT NULL THEN
    UPDATE public.support_canned_replies
       SET department = COALESCE(NULLIF(p_department, ''), 'all'),
           title = left(btrim(p_title), 120),
           body = left(btrim(p_body), 2000)
     WHERE id = p_id
     RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.support_canned_replies (department, title, body, created_by)
    VALUES (COALESCE(NULLIF(p_department, ''), 'all'), left(btrim(p_title), 120), left(btrim(p_body), 2000), v_uid)
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object('success', true, 'reply', to_jsonb(v_row));
END;
$$;

-- Tighten EXECUTE grants
DO $$
DECLARE
  v_fn text;
BEGIN
  FOR v_fn IN
    SELECT unnest(ARRAY[
      'public.support_start_or_get_conversation(text, boolean)',
      'public.support_list_my_conversations()',
      'public.support_get_conversation_detail(uuid)',
      'public.support_user_send_message(uuid, text, text, text)',
      'public.support_escalate_to_ticket(uuid, text, text, text, boolean)',
      'public.support_log_common_issue(uuid, text, text, text, text, text)',
      'public.support_rate_ticket(uuid, smallint, text)',
      'public.admin_support_get_open_count()',
      'public.admin_support_list_tickets(text, text, text, text)',
      'public.admin_support_claim_ticket(uuid)',
      'public.admin_support_reply_ticket(uuid, text, boolean, text, text, boolean)',
      'public.admin_support_transfer_ticket(uuid, uuid, text, text)',
      'public.admin_support_update_ticket_meta(uuid, text, text, text)',
      'public.admin_support_list_common_issues(text, text)',
      'public.admin_support_update_common_issue(uuid, text, text, uuid, text)',
      'public.admin_support_staff_metrics(text)',
      'public.admin_support_list_canned_replies(text)',
      'public.admin_support_save_canned_reply(uuid, text, text, text, boolean)'
    ])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_fn);
  END LOOP;
END;
$$;

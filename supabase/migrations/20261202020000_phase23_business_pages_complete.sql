-- Phase 2 Complete: Business Pages Post Identity, Moderators, Dedicated Page Chat, and Full Analytics
-- 100% Additive & Idempotent

-- ---------------------------------------------------------------------------
-- 1. Page Moderators Table & Access Helper
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_moderators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'moderator' CHECK (role IN ('admin', 'editor', 'moderator')),
  can_publish boolean NOT NULL DEFAULT true,
  can_reply_messages boolean NOT NULL DEFAULT true,
  can_view_analytics boolean NOT NULL DEFAULT true,
  can_edit_page boolean NOT NULL DEFAULT false,
  added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bp_mods_page ON public.business_page_moderators (page_id);
CREATE INDEX IF NOT EXISTS idx_bp_mods_user ON public.business_page_moderators (user_id);

CREATE OR REPLACE FUNCTION public.business_page_can_manage(
  p_page_id uuid,
  p_user_id uuid,
  p_perm text DEFAULT 'any'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_page_id IS NULL OR p_user_id IS NULL THEN false
    WHEN COALESCE(public.is_admin(p_user_id), false) THEN true
    WHEN EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_page_id AND bp.owner_user_id = p_user_id
    ) THEN true
    ELSE EXISTS (
      SELECT 1 FROM public.business_page_moderators m
      WHERE m.page_id = p_page_id
        AND m.user_id = p_user_id
        AND CASE lower(coalesce(p_perm, 'any'))
          WHEN 'team' THEN m.role = 'admin'
          WHEN 'publish' THEN (m.role = 'admin' OR m.can_publish)
          WHEN 'messages' THEN (m.role = 'admin' OR m.can_reply_messages)
          WHEN 'analytics' THEN (m.role = 'admin' OR m.can_view_analytics)
          WHEN 'edit' THEN (m.role = 'admin' OR m.can_edit_page)
          ELSE true
        END
    )
  END;
$$;

ALTER TABLE public.business_page_moderators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_mods_select_policy ON public.business_page_moderators;
CREATE POLICY bp_mods_select_policy
  ON public.business_page_moderators
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.business_page_can_manage(page_id, auth.uid(), 'any')
  );

-- Moderator RPCs
CREATE OR REPLACE FUNCTION public.list_business_page_moderators(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'any') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'page_id', m.page_id,
        'user_id', m.user_id,
        'role', m.role,
        'can_publish', m.can_publish,
        'can_reply_messages', m.can_reply_messages,
        'can_view_analytics', m.can_view_analytics,
        'can_edit_page', m.can_edit_page,
        'created_at', m.created_at,
        'profile', jsonb_build_object(
          'id', pr.id,
          'profile_id', pr.profile_id,
          'name', pr.name,
          'avatar_url', pr.avatar_url,
          'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
        )
      )
      ORDER BY CASE m.role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, m.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.business_page_moderators m
  JOIN public.profiles pr ON pr.id = m.user_id
  WHERE m.page_id = p_page_id;

  RETURN jsonb_build_object('success', true, 'moderators', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_moderator(
  p_page_id uuid,
  p_user_id uuid,
  p_role text DEFAULT 'moderator',
  p_can_publish boolean DEFAULT true,
  p_can_reply_messages boolean DEFAULT true,
  p_can_view_analytics boolean DEFAULT true,
  p_can_edit_page boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := lower(btrim(COALESCE(p_role, 'moderator')));
  v_owner_id uuid;
  v_saved public.business_page_moderators%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_page_id IS NULL OR p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;
  IF v_role NOT IN ('admin', 'editor', 'moderator') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_role');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'team') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT bp.owner_user_id INTO v_owner_id
  FROM public.business_pages bp
  WHERE bp.id = p_page_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_owner_id = p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_add_owner');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
  END IF;

  INSERT INTO public.business_page_moderators (
    page_id, user_id, role, can_publish, can_reply_messages, can_view_analytics, can_edit_page, added_by
  )
  VALUES (
    p_page_id,
    p_user_id,
    v_role,
    CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_publish, true) END,
    CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_reply_messages, true) END,
    CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_view_analytics, true) END,
    CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_edit_page, false) END,
    v_uid
  )
  ON CONFLICT (page_id, user_id) DO UPDATE SET
    role = EXCLUDED.role,
    can_publish = EXCLUDED.can_publish,
    can_reply_messages = EXCLUDED.can_reply_messages,
    can_view_analytics = EXCLUDED.can_view_analytics,
    can_edit_page = EXCLUDED.can_edit_page,
    updated_at = now()
  RETURNING * INTO v_saved;

  RETURN jsonb_build_object('success', true, 'moderator', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_business_page_moderator(
  p_page_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_uid <> p_user_id AND NOT public.business_page_can_manage(p_page_id, v_uid, 'team') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  DELETE FROM public.business_page_moderators
  WHERE page_id = p_page_id AND user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Dedicated Business Page Chat / Inbox Tables & RPCs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  visitor_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_message_preview text,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_sender_type text NOT NULL DEFAULT 'visitor' CHECK (last_sender_type IN ('visitor', 'page')),
  unread_by_page integer NOT NULL DEFAULT 0,
  unread_by_visitor integer NOT NULL DEFAULT 0,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, visitor_user_id)
);

CREATE TABLE IF NOT EXISTS public.business_page_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.business_page_threads(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('visitor', 'page')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_threads_page_recent ON public.business_page_threads (page_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_bp_threads_visitor ON public.business_page_threads (visitor_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_bp_messages_thread_time ON public.business_page_messages (thread_id, created_at ASC);

ALTER TABLE public.business_page_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_page_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_threads_select_policy ON public.business_page_threads;
CREATE POLICY bp_threads_select_policy
  ON public.business_page_threads
  FOR SELECT
  TO authenticated
  USING (
    visitor_user_id = auth.uid()
    OR public.business_page_can_manage(page_id, auth.uid(), 'messages')
  );

DROP POLICY IF EXISTS bp_messages_select_policy ON public.business_page_messages;
CREATE POLICY bp_messages_select_policy
  ON public.business_page_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.business_page_threads t
      WHERE t.id = thread_id
        AND (t.visitor_user_id = auth.uid() OR public.business_page_can_manage(t.page_id, auth.uid(), 'messages'))
    )
  );

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.business_page_threads;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END;
$$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.business_page_messages;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_or_create_business_page_thread(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bp public.business_pages%rowtype;
  v_thread public.business_page_threads%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages bp
  WHERE bp.id = p_page_id AND COALESCE(bp.is_active, true) = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  INSERT INTO public.business_page_threads (page_id, visitor_user_id)
  VALUES (p_page_id, v_uid)
  ON CONFLICT (page_id, visitor_user_id) DO NOTHING;

  SELECT * INTO v_thread
  FROM public.business_page_threads
  WHERE page_id = p_page_id AND visitor_user_id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'thread', to_jsonb(v_thread) || jsonb_build_object(
      'page', jsonb_build_object(
        'id', v_bp.id,
        'slug', v_bp.slug,
        'name', v_bp.name,
        'logo_url', v_bp.logo_url,
        'category', v_bp.category,
        'is_verified', (COALESCE(v_bp.is_verified, false) AND (v_bp.verified_until IS NULL OR v_bp.verified_until > now()))
      )
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_business_page_threads(
  p_page_id uuid,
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
  v_limit int := greatest(1, least(coalesce(p_limit, 40), 100));
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'messages') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'page_id', t.page_id,
        'visitor_user_id', t.visitor_user_id,
        'last_message_preview', t.last_message_preview,
        'last_message_at', t.last_message_at,
        'last_sender_type', t.last_sender_type,
        'unread_by_page', t.unread_by_page,
        'unread_by_visitor', t.unread_by_visitor,
        'visitor', jsonb_build_object(
          'id', pr.id,
          'profile_id', pr.profile_id,
          'name', pr.name,
          'avatar_url', pr.avatar_url,
          'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
        )
      )
      ORDER BY t.last_message_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT *
    FROM public.business_page_threads
    WHERE page_id = p_page_id AND COALESCE(is_archived, false) = false
    ORDER BY last_message_at DESC
    LIMIT v_limit
  ) t
  JOIN public.profiles pr ON pr.id = t.visitor_user_id;

  RETURN jsonb_build_object('success', true, 'threads', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_business_page_messages(
  p_thread_id uuid,
  p_limit integer DEFAULT 80
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 80), 200));
  v_thread public.business_page_threads%rowtype;
  v_bp public.business_pages%rowtype;
  v_is_staff boolean := false;
  v_messages jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_thread FROM public.business_page_threads WHERE id = p_thread_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'thread_not_found');
  END IF;

  v_is_staff := public.business_page_can_manage(v_thread.page_id, v_uid, 'messages');
  IF NOT v_is_staff AND v_thread.visitor_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages WHERE id = v_thread.page_id;

  IF v_is_staff AND v_thread.unread_by_page > 0 THEN
    UPDATE public.business_page_threads
    SET unread_by_page = 0, updated_at = now()
    WHERE id = p_thread_id;
  ELSIF v_thread.visitor_user_id = v_uid AND v_thread.unread_by_visitor > 0 THEN
    UPDATE public.business_page_threads
    SET unread_by_visitor = 0, updated_at = now()
    WHERE id = p_thread_id;
  END IF;

  SELECT COALESCE(
    jsonb_agg(msg_json ORDER BY msg_created_at ASC),
    '[]'::jsonb
  )
  INTO v_messages
  FROM (
    SELECT
      m.created_at AS msg_created_at,
      jsonb_build_object(
        'id', m.id,
        'thread_id', m.thread_id,
        'page_id', m.page_id,
        'sender_user_id', m.sender_user_id,
        'sender_type', m.sender_type,
        'body', m.body,
        'created_at', m.created_at,
        'sender_name', CASE WHEN m.sender_type = 'page' THEN v_bp.name ELSE pr.name END,
        'sender_avatar', CASE WHEN m.sender_type = 'page' THEN v_bp.logo_url ELSE pr.avatar_url END,
        'staff_name', CASE WHEN v_is_staff AND m.sender_type = 'page' THEN pr.name ELSE NULL END
      ) AS msg_json
    FROM public.business_page_messages m
    JOIN public.profiles pr ON pr.id = m.sender_user_id
    WHERE m.thread_id = p_thread_id
    ORDER BY m.created_at DESC
    LIMIT v_limit
  ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'thread', to_jsonb(v_thread),
    'messages', v_messages
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.send_business_page_message(
  p_page_id uuid,
  p_body text,
  p_thread_id uuid DEFAULT NULL,
  p_as_page boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_body text := left(btrim(COALESCE(p_body, '')), 2000);
  v_bp public.business_pages%rowtype;
  v_thread public.business_page_threads%rowtype;
  v_msg public.business_page_messages%rowtype;
  v_sender public.profiles%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_body = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages bp
  WHERE bp.id = p_page_id AND COALESCE(bp.is_active, true) = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF p_as_page THEN
    IF NOT public.business_page_can_manage(p_page_id, v_uid, 'messages') THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    IF p_thread_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'thread_required');
    END IF;
    SELECT * INTO v_thread
    FROM public.business_page_threads
    WHERE id = p_thread_id AND page_id = p_page_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'thread_not_found');
    END IF;

    INSERT INTO public.business_page_messages (thread_id, page_id, sender_user_id, sender_type, body)
    VALUES (v_thread.id, p_page_id, v_uid, 'page', v_body)
    RETURNING * INTO v_msg;

    UPDATE public.business_page_threads
    SET
      last_message_preview = left(v_body, 140),
      last_message_at = v_msg.created_at,
      last_sender_type = 'page',
      unread_by_visitor = unread_by_visitor + 1,
      unread_by_page = 0,
      updated_at = now()
    WHERE id = v_thread.id;
  ELSE
    INSERT INTO public.business_page_threads (page_id, visitor_user_id)
    VALUES (p_page_id, v_uid)
    ON CONFLICT (page_id, visitor_user_id) DO NOTHING;

    SELECT * INTO v_thread
    FROM public.business_page_threads
    WHERE page_id = p_page_id AND visitor_user_id = v_uid
    FOR UPDATE;

    INSERT INTO public.business_page_messages (thread_id, page_id, sender_user_id, sender_type, body)
    VALUES (v_thread.id, p_page_id, v_uid, 'visitor', v_body)
    RETURNING * INTO v_msg;

    UPDATE public.business_page_threads
    SET
      last_message_preview = left(v_body, 140),
      last_message_at = v_msg.created_at,
      last_sender_type = 'visitor',
      unread_by_page = unread_by_page + 1,
      unread_by_visitor = 0,
      updated_at = now()
    WHERE id = v_thread.id;
  END IF;

  SELECT * INTO v_sender FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'thread_id', v_thread.id,
    'message', jsonb_build_object(
      'id', v_msg.id,
      'thread_id', v_msg.thread_id,
      'page_id', v_msg.page_id,
      'sender_user_id', v_msg.sender_user_id,
      'sender_type', v_msg.sender_type,
      'body', v_msg.body,
      'created_at', v_msg.created_at,
      'sender_name', CASE WHEN v_msg.sender_type = 'page' THEN v_bp.name ELSE v_sender.name END,
      'sender_avatar', CASE WHEN v_msg.sender_type = 'page' THEN v_bp.logo_url ELSE v_sender.avatar_url END,
      'staff_name', CASE WHEN v_msg.sender_type = 'page' THEN v_sender.name ELSE NULL END
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Update Existing Business Page & Shared Content RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_shared_content(p_kind text, p_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  result jsonb;
BEGIN
  IF p_kind = 'post' AND p_id ~ '^[1-9][0-9]{0,17}$' THEN
    IF NOT famo_private.shared_post_visible(p_id::bigint) THEN
      RETURN jsonb_build_object('available', false);
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'post',
      'id', p.id::text,
      'type', p.type,
      'caption', p.caption,
      'media_url', p.media_url,
      'thumbnail_url', p.thumbnail_url,
      'duration_seconds', p.duration_seconds,
      'visibility', p.visibility,
      'is_active', p.is_active,
      'is_pinned', p.is_pinned,
      'created_at', p.created_at,
      'user_id', p.user_id,
      'user_name', COALESCE(bp.name, u.name),
      'user_avatar', COALESCE(NULLIF(bp.logo_url, ''), u.avatar_url),
      'user_profile_id', u.profile_id,
      'business_page_id', bp.id,
      'business_page_slug', bp.slug,
      'business_page_name', bp.name,
      'business_page_verified', (bp.id IS NOT NULL AND COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
    )
    INTO result
    FROM public.posts p
    JOIN public.profiles u ON u.id = p.user_id
    LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id AND COALESCE(bp.is_active, true) = true
    WHERE p.id = p_id::bigint;
    RETURN COALESCE(result, jsonb_build_object('available', false));

  ELSIF p_kind = 'room' AND auth.uid() IS NOT NULL
        AND p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    IF public.room_voice_access(p_id::uuid) IS DISTINCT FROM true THEN
      RETURN jsonb_build_object('available', false);
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'room',
      'id', r.id::text,
      'title', r.title,
      'thumbnail_url', r.avatar_url
    )
    INTO result
    FROM public.live_rooms r
    WHERE r.id = p_id::uuid;
    RETURN COALESCE(result, jsonb_build_object('available', false));

  ELSIF p_kind = 'business'
        AND p_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    SELECT jsonb_build_object(
      'available', true,
      'kind', 'business',
      'id', bp.id::text,
      'slug', bp.slug,
      'title', bp.name,
      'user_name', bp.name,
      'user_avatar', bp.logo_url,
      'thumbnail_url', COALESCE(NULLIF(bp.cover_url, ''), bp.logo_url),
      'caption', COALESCE(NULLIF(bp.tagline, ''), bp.bio),
      'category', bp.category,
      'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
    )
    INTO result
    FROM public.business_pages bp
    WHERE bp.id = p_id::uuid AND COALESCE(bp.is_active, true) = true;
    RETURN COALESCE(result, jsonb_build_object('available', false));
  END IF;

  RETURN jsonb_build_object('available', false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_mod public.business_page_moderators%rowtype;
  v_is_owner boolean := false;
  v_is_admin boolean := false;
  v_viewer_role text := NULL;
  v_is_following boolean := false;
  v_active_verified boolean := false;
  v_can_renew boolean := false;
  v_mods_count integer := 0;
  v_unread_count integer := 0;
  v_can_publish boolean := false;
  v_can_reply boolean := false;
  v_can_analytics boolean := false;
  v_can_edit boolean := false;
  v_can_team boolean := false;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (
      bp.is_active = true
      OR bp.owner_user_id = v_uid
      OR COALESCE(public.is_admin(v_uid), false)
      OR public.business_page_can_manage(bp.id, v_uid, 'any')
    )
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

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = v_uid
    ) INTO v_is_following;

    v_is_owner := (v_uid = v_page.owner_user_id);
    v_is_admin := COALESCE(public.is_admin(v_uid), false);

    IF v_is_owner THEN
      v_viewer_role := 'owner';
      v_can_publish := true;
      v_can_reply := true;
      v_can_analytics := true;
      v_can_edit := true;
      v_can_team := true;
    ELSE
      SELECT * INTO v_mod
      FROM public.business_page_moderators m
      WHERE m.page_id = v_page.id AND m.user_id = v_uid;

      IF FOUND THEN
        v_viewer_role := v_mod.role;
        v_can_publish := (v_mod.role = 'admin' OR v_mod.can_publish);
        v_can_reply := (v_mod.role = 'admin' OR v_mod.can_reply_messages);
        v_can_analytics := (v_mod.role = 'admin' OR v_mod.can_view_analytics);
        v_can_edit := (v_mod.role = 'admin' OR v_mod.can_edit_page);
        v_can_team := (v_mod.role = 'admin');
      ELSIF v_is_admin THEN
        v_viewer_role := 'platform_admin';
        v_can_publish := true;
        v_can_reply := true;
        v_can_analytics := true;
        v_can_edit := true;
        v_can_team := true;
      END IF;
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_mods_count
  FROM public.business_page_moderators m
  WHERE m.page_id = v_page.id;

  IF v_can_reply THEN
    SELECT COALESCE(sum(t.unread_by_page), 0)::integer INTO v_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id AND COALESCE(t.is_archived, false) = false;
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
      'is_owner', v_is_owner,
      'is_manager', (v_viewer_role IS NOT NULL),
      'viewer_role', v_viewer_role,
      'viewer_permissions', jsonb_build_object(
        'can_publish', v_can_publish,
        'can_reply_messages', v_can_reply,
        'can_view_analytics', v_can_analytics,
        'can_edit_page', v_can_edit,
        'can_manage_team', v_can_team
      ),
      'moderators_count', v_mods_count,
      'unread_messages_count', v_unread_count
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_business_pages(
  p_owner_id uuid DEFAULT NULL::uuid,
  p_category text DEFAULT NULL::text,
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 30,
  p_following_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
        'is_following', (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.business_page_followers f WHERE f.page_id = bp.id AND f.user_id = auth.uid())),
        'is_manager', (auth.uid() IS NOT NULL AND public.business_page_can_manage(bp.id, auth.uid(), 'any')),
        'viewer_role', CASE
          WHEN auth.uid() IS NULL THEN NULL
          WHEN bp.owner_user_id = auth.uid() THEN 'owner'
          ELSE (SELECT m.role FROM public.business_page_moderators m WHERE m.page_id = bp.id AND m.user_id = auth.uid() LIMIT 1)
        END
      ) AS row_json
    FROM public.business_pages bp
    JOIN public.profiles pr ON pr.id = bp.owner_user_id
    WHERE (
      bp.is_active = true
      OR bp.owner_user_id = auth.uid()
      OR COALESCE(public.is_admin(auth.uid()), false)
      OR public.business_page_can_manage(bp.id, auth.uid(), 'any')
    )
      AND (
        p_owner_id IS NULL
        OR bp.owner_user_id = p_owner_id
        OR EXISTS (
          SELECT 1 FROM public.business_page_moderators m
          WHERE m.page_id = bp.id AND m.user_id = p_owner_id
        )
      )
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
$function$;

CREATE OR REPLACE FUNCTION public.attach_post_business_page(p_post_id bigint, p_business_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.posts%rowtype;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;

  IF p_business_page_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.business_pages bp
      WHERE bp.id = p_business_page_id
        AND bp.is_active = true
        AND (bp.owner_user_id = v_uid OR public.business_page_can_manage(bp.id, v_uid, 'publish'))
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
    IF v_post.audio_track_id IS NOT NULL AND NOT famo_private.p4_track_postable(v_post.audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  UPDATE public.posts SET business_page_id = p_business_page_id, updated_at = now() WHERE id = p_post_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
    IF NOT FOUND OR (
      v_existing.owner_user_id <> v_uid
      AND NOT COALESCE(public.is_admin(v_uid), false)
      AND NOT public.business_page_can_manage(v_id, v_uid, 'edit')
    ) THEN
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
$function$;

CREATE OR REPLACE FUNCTION public.share_business_page_to_feed(
  p_page_id uuid,
  p_caption text DEFAULT NULL::text,
  p_visibility text DEFAULT 'public'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_bp public.business_pages%ROWTYPE;
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages
  WHERE id = p_page_id
    AND COALESCE(is_active, true) = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'business_page_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.post_posting_bans b
    WHERE b.user_id = v_uid
      AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'posting_banned' USING ERRCODE = '42501';
  END IF;

  IF (
    SELECT count(*)
    FROM public.posts
    WHERE user_id = v_uid
      AND created_at > now() - interval '1 hour'
  ) >= 30 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '42501';
  END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);

  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NOT NULL THEN
    v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;
  ELSE
    v_final_caption := v_bp.name || COALESCE(' — ' || NULLIF(btrim(v_bp.tagline), ''), '') || E'\n' || v_url;
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    visibility,
    moderation_status,
    business_page_id
  )
  VALUES (
    v_uid,
    'text',
    left(v_final_caption, 2200),
    v_vis,
    'approved',
    CASE
      WHEN v_bp.owner_user_id = v_uid OR public.business_page_can_manage(v_bp.id, v_uid, 'publish') THEN v_bp.id
      ELSE NULL
    END
  )
  RETURNING id INTO v_post_id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'url', v_url
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Full Real Analytics RPC for Business Pages & Their Posts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_business_page_analytics(
  p_page_id uuid,
  p_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days int := greatest(7, least(coalesce(p_days, 30), 90));
  v_since_date date := (current_date - (v_days - 1));
  v_since_ts timestamptz := v_since_date::timestamptz;
  v_bp public.business_pages%rowtype;
  v_period_views bigint := 0;
  v_period_clicks bigint := 0;
  v_period_followers bigint := 0;
  v_threads_count bigint := 0;
  v_unread_msgs bigint := 0;
  v_posts_count bigint := 0;
  v_moments_count bigint := 0;
  v_videos_count bigint := 0;
  v_photos_count bigint := 0;
  v_text_count bigint := 0;
  v_standard_views bigint := 0;
  v_moment_views bigint := 0;
  v_total_post_views bigint := 0;
  v_total_likes bigint := 0;
  v_total_comments bigint := 0;
  v_total_shares bigint := 0;
  v_total_saves bigint := 0;
  v_total_gifts bigint := 0;
  v_total_gift_gems bigint := 0;
  v_eng_rate numeric := 0;
  v_daily jsonb;
  v_top_posts jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'analytics') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT
    count(*) FILTER (WHERE event_type = 'view')::bigint,
    count(*) FILTER (WHERE event_type = 'cta_click')::bigint
  INTO v_period_views, v_period_clicks
  FROM public.business_page_events
  WHERE page_id = p_page_id AND event_day >= v_since_date;

  SELECT count(*)::bigint INTO v_period_followers
  FROM public.business_page_followers
  WHERE page_id = p_page_id AND created_at >= v_since_ts;

  SELECT
    count(*)::bigint,
    COALESCE(sum(unread_by_page), 0)::bigint
  INTO v_threads_count, v_unread_msgs
  FROM public.business_page_threads
  WHERE page_id = p_page_id AND COALESCE(is_archived, false) = false;

  SELECT
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment')::bigint,
    count(*) FILTER (WHERE content_kind = 'moment')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'video')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'photo')::bigint,
    count(*) FILTER (WHERE content_kind IS DISTINCT FROM 'moment' AND type = 'text')::bigint,
    COALESCE(sum(COALESCE(view_count, 0)) FILTER (WHERE content_kind IS DISTINCT FROM 'moment'), 0)::bigint,
    COALESCE(sum(COALESCE(view_count, 0)) FILTER (WHERE content_kind = 'moment'), 0)::bigint,
    COALESCE(sum(COALESCE(view_count, 0)), 0)::bigint
  INTO v_posts_count, v_moments_count, v_videos_count, v_photos_count, v_text_count, v_standard_views, v_moment_views, v_total_post_views
  FROM public.posts
  WHERE business_page_id = p_page_id AND is_active = true;

  SELECT
    COALESCE((SELECT count(*) FROM public.post_likes x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_comments x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true AND x.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_shares x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_saves x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT count(*) FROM public.post_gifts x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint,
    COALESCE((SELECT sum(COALESCE(x.gems_awarded, 0)) FROM public.post_gifts x JOIN public.posts p ON p.id = x.post_id WHERE p.business_page_id = p_page_id AND p.is_active = true), 0)::bigint
  INTO v_total_likes, v_total_comments, v_total_shares, v_total_saves, v_total_gifts, v_total_gift_gems;

  IF v_total_post_views > 0 THEN
    v_eng_rate := round(((v_total_likes + v_total_comments + v_total_shares + v_total_saves)::numeric / v_total_post_views::numeric) * 100, 2);
  END IF;

  WITH days AS (
    SELECT generate_series(v_since_date, current_date, interval '1 day')::date AS day
  ),
  ev AS (
    SELECT
      event_day AS day,
      count(*) FILTER (WHERE event_type = 'view')::bigint AS views,
      count(*) FILTER (WHERE event_type = 'cta_click')::bigint AS cta_clicks
    FROM public.business_page_events
    WHERE page_id = p_page_id AND event_day >= v_since_date
    GROUP BY event_day
  ),
  fol AS (
    SELECT created_at::date AS day, count(*)::bigint AS cnt
    FROM public.business_page_followers
    WHERE page_id = p_page_id AND created_at >= v_since_ts
    GROUP BY created_at::date
  ),
  pst AS (
    SELECT created_at::date AS day, count(*)::bigint AS cnt
    FROM public.posts
    WHERE business_page_id = p_page_id AND is_active = true AND created_at >= v_since_ts
    GROUP BY created_at::date
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', d.day,
        'views', COALESCE(ev.views, 0),
        'cta_clicks', COALESCE(ev.cta_clicks, 0),
        'new_followers', COALESCE(fol.cnt, 0),
        'posts_published', COALESCE(pst.cnt, 0)
      )
      ORDER BY d.day ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily
  FROM days d
  LEFT JOIN ev ON ev.day = d.day
  LEFT JOIN fol ON fol.day = d.day
  LEFT JOIN pst ON pst.day = d.day;

  WITH post_stats AS (
    SELECT
      p.id,
      p.type,
      p.content_kind,
      p.caption,
      p.thumbnail_url,
      p.media_url,
      p.created_at,
      COALESCE(p.view_count, 0)::bigint AS views,
      (SELECT count(*)::bigint FROM public.post_likes x WHERE x.post_id = p.id) AS likes,
      (SELECT count(*)::bigint FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active = true) AS comments,
      (SELECT count(*)::bigint FROM public.post_shares x WHERE x.post_id = p.id) AS shares,
      (SELECT count(*)::bigint FROM public.post_saves x WHERE x.post_id = p.id) AS saves,
      (SELECT count(*)::bigint FROM public.post_gifts x WHERE x.post_id = p.id) AS gifts
    FROM public.posts p
    WHERE p.business_page_id = p_page_id AND p.is_active = true
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ps.id,
        'type', ps.type,
        'content_kind', ps.content_kind,
        'caption', ps.caption,
        'thumbnail_url', ps.thumbnail_url,
        'media_url', ps.media_url,
        'created_at', ps.created_at,
        'views', ps.views,
        'likes', ps.likes,
        'comments', ps.comments,
        'shares', ps.shares,
        'saves', ps.saves,
        'gifts', ps.gifts,
        'engagement_rate', CASE
          WHEN ps.views > 0 THEN round(((ps.likes + ps.comments + ps.shares + ps.saves)::numeric / ps.views::numeric) * 100, 2)
          ELSE 0
        END
      )
      ORDER BY (ps.views + (ps.likes + ps.comments + ps.shares + ps.saves) * 5) DESC, ps.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_top_posts
  FROM (
    SELECT * FROM post_stats
    ORDER BY (views + (likes + comments + shares + saves) * 5) DESC, created_at DESC
    LIMIT 12
  ) ps;

  RETURN jsonb_build_object(
    'success', true,
    'days', v_days,
    'summary', jsonb_build_object(
      'page_views_total', COALESCE(v_bp.views_count, 0),
      'cta_clicks_total', COALESCE(v_bp.clicks_count, 0),
      'followers_total', COALESCE(v_bp.followers_count, 0),
      'period_views', v_period_views,
      'period_cta_clicks', v_period_clicks,
      'period_new_followers', v_period_followers,
      'posts_count', v_posts_count,
      'moments_count', v_moments_count,
      'total_post_views', v_total_post_views,
      'total_likes', v_total_likes,
      'total_comments', v_total_comments,
      'total_shares', v_total_shares,
      'total_saves', v_total_saves,
      'total_gifts', v_total_gifts,
      'total_gift_gems', v_total_gift_gems,
      'engagement_rate', v_eng_rate,
      'threads_count', v_threads_count,
      'unread_messages_count', v_unread_msgs
    ),
    'content_breakdown', jsonb_build_object(
      'standard_posts', v_posts_count,
      'videos', v_videos_count,
      'photos', v_photos_count,
      'text_posts', v_text_count,
      'moments', v_moments_count,
      'standard_views', v_standard_views,
      'moment_views', v_moment_views
    ),
    'daily_series', v_daily,
    'top_posts', v_top_posts
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.business_page_can_manage(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.business_page_can_manage(uuid, uuid, text) TO authenticated, anon;

REVOKE ALL ON FUNCTION public.list_business_page_moderators(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_business_page_moderators(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_business_page_moderator(uuid, uuid, text, boolean, boolean, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_moderator(uuid, uuid, text, boolean, boolean, boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.remove_business_page_moderator(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_business_page_moderator(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_or_create_business_page_thread(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_business_page_thread(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.list_business_page_threads(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_business_page_threads(uuid, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.list_business_page_messages(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_business_page_messages(uuid, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.send_business_page_message(uuid, text, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_business_page_message(uuid, text, uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_business_page_analytics(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_business_page_analytics(uuid, integer) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_shared_content(text, text) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_business_page_detail(text) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.list_business_pages(uuid, text, text, integer, boolean) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.attach_post_business_page(bigint, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_business_page(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.share_business_page_to_feed(uuid, text, text) TO authenticated;

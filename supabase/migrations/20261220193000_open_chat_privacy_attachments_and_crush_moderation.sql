-- ============================================================================
-- Package 1:
--   FAMO-000037: Open DM chat (no VIP/gift lock), DM privacy (everyone/friends),
--                message requests (Option A), and chat-attachments bucket
--   FAMO-000038: Famo Crush free-message phone/link blocking + banned words
--                (for all users, free & subscribed) + admin CRUD RPCs
-- Keeps profiles.do_not_disturb completely intact and untouched.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART A: DM Privacy, Message Requests & Chat Attachments Storage (FAMO-000037)
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS dm_privacy text NOT NULL DEFAULT 'everyone';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_dm_privacy_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_dm_privacy_check
      CHECK (dm_privacy IN ('everyone', 'friends'));
  END IF;
END;
$$;

ALTER TABLE public.threads
  ADD COLUMN IF NOT EXISTS request_status text NOT NULL DEFAULT 'accepted',
  ADD COLUMN IF NOT EXISTS requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS request_decided_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.threads'::regclass
      AND conname = 'threads_request_status_check'
  ) THEN
    ALTER TABLE public.threads
      ADD CONSTRAINT threads_request_status_check
      CHECK (request_status IN ('accepted', 'pending', 'rejected'));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_threads_request_status_non_accepted
  ON public.threads (request_status)
  WHERE request_status <> 'accepted';

-- Profile DM privacy getter & setter (independent from do_not_disturb)
CREATE OR REPLACE FUNCTION public.get_my_dm_privacy()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_privacy text;
  v_dnd boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT
    CASE WHEN dm_privacy IN ('everyone', 'friends') THEN dm_privacy ELSE 'everyone' END,
    COALESCE(do_not_disturb, false)
  INTO v_privacy, v_dnd
  FROM public.profiles
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'dm_privacy', COALESCE(v_privacy, 'everyone'),
    'do_not_disturb', COALESCE(v_dnd, false)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_dm_privacy() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_dm_privacy() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_dm_privacy(p_dm_privacy text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := lower(btrim(COALESCE(p_dm_privacy, 'everyone')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF v_clean NOT IN ('everyone', 'friends') THEN
    RAISE EXCEPTION 'invalid_dm_privacy' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
  SET dm_privacy = v_clean
  WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true, 'dm_privacy', v_clean);
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_dm_privacy(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_dm_privacy(text) TO authenticated;

-- Thread DM state (request status, friendship, peer privacy, peer DND)
CREATE OR REPLACE FUNCTION public.get_thread_dm_state(p_thread_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_thread record;
  v_peer_id uuid;
  v_peer_privacy text := 'everyone';
  v_peer_dnd boolean := false;
  v_is_friend boolean := false;
  v_req_status text;
  v_req_by uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT id, user_a, user_b, request_status, requested_by
  INTO v_thread
  FROM public.threads
  WHERE id = p_thread_id;

  IF NOT FOUND OR (v_thread.user_a <> v_uid AND v_thread.user_b <> v_uid) THEN
    RAISE EXCEPTION 'thread_not_found_or_forbidden' USING ERRCODE = '42501';
  END IF;

  v_peer_id := CASE WHEN v_thread.user_a = v_uid THEN v_thread.user_b ELSE v_thread.user_a END;

  SELECT
    CASE WHEN dm_privacy IN ('everyone', 'friends') THEN dm_privacy ELSE 'everyone' END,
    COALESCE(do_not_disturb, false)
  INTO v_peer_privacy, v_peer_dnd
  FROM public.profiles
  WHERE id = v_peer_id;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_friends uf
    WHERE uf.status = 'accepted'
      AND (
        (uf.requester_id = v_uid AND uf.addressee_id = v_peer_id)
        OR (uf.requester_id = v_peer_id AND uf.addressee_id = v_uid)
      )
  ) INTO v_is_friend;

  v_req_status := COALESCE(v_thread.request_status, 'accepted');
  v_req_by := v_thread.requested_by;

  RETURN jsonb_build_object(
    'thread_id', v_thread.id,
    'request_status', v_req_status,
    'requested_by', v_req_by,
    'is_friend', COALESCE(v_is_friend, false),
    'peer_dm_privacy', COALESCE(v_peer_privacy, 'everyone'),
    'peer_dnd', COALESCE(v_peer_dnd, false),
    'is_incoming_request', (v_req_status = 'pending' AND v_req_by IS NOT NULL AND v_req_by <> v_uid),
    'is_outgoing_request', (v_req_status = 'pending' AND v_req_by = v_uid),
    'is_rejected_for_me', (v_req_status = 'rejected' AND v_req_by = v_uid)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_thread_dm_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_thread_dm_state(uuid) TO authenticated;

-- Recipient accepts or rejects an incoming DM request
CREATE OR REPLACE FUNCTION public.respond_to_dm_request(
  p_thread_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(COALESCE(p_action, '')));
  v_thread record;
  v_new_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('accept', 'reject') THEN
    RAISE EXCEPTION 'invalid_dm_request_action' USING ERRCODE = '22023';
  END IF;

  SELECT id, user_a, user_b, request_status, requested_by
  INTO v_thread
  FROM public.threads
  WHERE id = p_thread_id
  FOR UPDATE;

  IF NOT FOUND OR (v_thread.user_a <> v_uid AND v_thread.user_b <> v_uid) THEN
    RAISE EXCEPTION 'thread_not_found_or_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_thread.requested_by IS NULL OR v_thread.requested_by = v_uid THEN
    RAISE EXCEPTION 'only_recipient_can_respond' USING ERRCODE = '42501';
  END IF;

  v_new_status := CASE WHEN v_action = 'accept' THEN 'accepted' ELSE 'rejected' END;

  UPDATE public.threads
  SET request_status = v_new_status,
      request_decided_at = now()
  WHERE id = v_thread.id;

  RETURN jsonb_build_object(
    'ok', true,
    'thread_id', v_thread.id,
    'request_status', v_new_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_dm_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_dm_request(uuid, text) TO authenticated;

-- BEFORE INSERT trigger on public.messages enforcing DND + Option A DM privacy/requests
CREATE OR REPLACE FUNCTION famo_private.messages_dm_privacy_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_thread record;
  v_peer_id uuid;
  v_peer_privacy text := 'everyone';
  v_peer_dnd boolean := false;
  v_is_friend boolean := false;
  v_existing_count integer := 0;
BEGIN
  SELECT id, user_a, user_b, request_status, requested_by
  INTO v_thread
  FROM public.threads
  WHERE id = NEW.thread_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_peer_id := CASE WHEN v_thread.user_a = NEW.sender_id THEN v_thread.user_b ELSE v_thread.user_a END;

  SELECT
    CASE WHEN dm_privacy IN ('everyone', 'friends') THEN dm_privacy ELSE 'everyone' END,
    COALESCE(do_not_disturb, false)
  INTO v_peer_privacy, v_peer_dnd
  FROM public.profiles
  WHERE id = v_peer_id;

  IF COALESCE(v_peer_dnd, false) THEN
    RAISE EXCEPTION 'recipient_do_not_disturb' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'rejected'
     AND v_thread.requested_by = NEW.sender_id THEN
    RAISE EXCEPTION 'dm_request_rejected' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'pending'
     AND v_thread.requested_by IS NOT NULL
     AND v_thread.requested_by <> NEW.sender_id THEN
    UPDATE public.threads
    SET request_status = 'accepted',
        request_decided_at = now()
    WHERE id = v_thread.id;
    RETURN NEW;
  END IF;

  IF COALESCE(v_thread.request_status, 'accepted') = 'accepted'
     AND v_thread.requested_by IS NULL
     AND COALESCE(v_peer_privacy, 'everyone') = 'friends' THEN
    SELECT count(*)::integer
    INTO v_existing_count
    FROM public.messages m
    WHERE m.thread_id = v_thread.id;

    IF v_existing_count = 0 THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.user_friends uf
        WHERE uf.status = 'accepted'
          AND (
            (uf.requester_id = NEW.sender_id AND uf.addressee_id = v_peer_id)
            OR (uf.requester_id = v_peer_id AND uf.addressee_id = NEW.sender_id)
          )
      ) INTO v_is_friend;

      IF NOT COALESCE(v_is_friend, false) THEN
        UPDATE public.threads
        SET request_status = 'pending',
            requested_by = NEW.sender_id
        WHERE id = v_thread.id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_dm_privacy_guard ON public.messages;
CREATE TRIGGER trg_messages_dm_privacy_guard
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.messages_dm_privacy_guard();

-- Update get_user_threads_with_details to expose request_status & requested_by
DROP FUNCTION IF EXISTS public.get_user_threads_with_details(integer, integer, uuid);

CREATE OR REPLACE FUNCTION public.get_user_threads_with_details(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_user_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  id uuid,
  thread_id uuid,
  created_at timestamp with time zone,
  open_until timestamp with time zone,
  request_status text,
  requested_by uuid,
  other_user_id uuid,
  other_user jsonb,
  participant jsonb,
  other_user_name text,
  other_user_avatar_url text,
  other_user_age integer,
  other_user_verified boolean,
  other_user_is_vip boolean,
  other_user_last_seen timestamp with time zone,
  last_message jsonb,
  last_message_body text,
  last_message_created_at timestamp with time zone,
  last_message_sender_id uuid,
  unread_count integer,
  is_blocked boolean,
  blocked_by_me boolean,
  blocked_by_other boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id <> v_uid THEN
    RAISE EXCEPTION 'forbidden_user_mismatch' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH user_threads AS (
    SELECT
      t.id AS t_id,
      t.created_at AS t_created_at,
      t.open_until AS t_open_until,
      COALESCE(t.request_status, 'accepted') AS t_request_status,
      t.requested_by AS t_requested_by,
      t.user_a AS t_user_a,
      t.user_b AS t_user_b,
      CASE WHEN t.user_a = v_uid THEN t.user_b ELSE t.user_a END AS peer_id
    FROM public.threads t
    WHERE (t.user_a = v_uid OR t.user_b = v_uid)
      AND NOT (
        COALESCE(t.request_status, 'accepted') = 'rejected'
        AND t.requested_by IS NOT NULL
        AND t.requested_by <> v_uid
      )
  ),
  enriched AS (
    SELECT
      ut.t_id,
      ut.t_created_at,
      ut.t_open_until,
      ut.t_request_status,
      ut.t_requested_by,
      ut.peer_id,
      p.profile_id AS p_profile_id,
      COALESCE(NULLIF(btrim(p.name), ''), 'User') AS p_name,
      p.age AS p_age,
      p.gender AS p_gender,
      p.avatar_url AS p_avatar_url,
      COALESCE(p.verified, false) AS p_verified,
      COALESCE(p.is_vip, false) AS p_is_vip,
      p.vip_until AS p_vip_until,
      p.plan AS p_plan,
      p.living_in AS p_living_in,
      p.country AS p_country,
      CASE
        WHEN COALESCE(LOWER(p.settings ->> 'showLastSeen') <> 'false', true)
         AND COALESCE(LOWER(p.settings ->> 'showOnlineStatus') <> 'false', true)
         AND COALESCE(LOWER(p.settings #>> '{privacy,showLastSeen}') <> 'false', true)
         AND COALESCE(LOWER(p.settings #>> '{privacy,showOnlineStatus}') <> 'false', true)
        THEN COALESCE(p.last_seen, p.last_seen_at)
        ELSE NULL
      END AS p_last_seen,
      lm.m_id,
      lm.m_body,
      lm.m_created_at,
      lm.m_sender_id,
      lm.m_seen_at,
      COALESCE(um.unread_count, 0)::integer AS u_unread_count,
      COALESCE(blk.by_me, false) AS b_by_me,
      COALESCE(blk.by_other, false) AS b_by_other
    FROM user_threads ut
    LEFT JOIN public.profiles p
      ON p.id = ut.peer_id
    LEFT JOIN LATERAL (
      SELECT
        m.id AS m_id,
        m.body AS m_body,
        m.created_at AS m_created_at,
        m.sender_id AS m_sender_id,
        m.seen_at AS m_seen_at
      FROM public.messages m
      WHERE m.thread_id = ut.t_id
        AND NOT (
          (ut.t_user_a = v_uid AND COALESCE(m.deleted_for_user_a, false))
          OR (ut.t_user_b = v_uid AND COALESCE(m.deleted_for_user_b, false))
        )
      ORDER BY m.created_at DESC NULLS LAST, m.id DESC
      LIMIT 1
    ) lm ON true
    LEFT JOIN public.unread_messages um
      ON um.user_id = v_uid
     AND um.thread_id = ut.t_id
    LEFT JOIN LATERAL (
      SELECT
        bool_or(b.blocker = v_uid AND b.blocked = ut.peer_id) AS by_me,
        bool_or(b.blocker = ut.peer_id AND b.blocked = v_uid) AS by_other
      FROM public.blocks b
      WHERE (b.blocker = v_uid AND b.blocked = ut.peer_id)
         OR (b.blocker = ut.peer_id AND b.blocked = v_uid)
    ) blk ON true
    ORDER BY COALESCE(lm.m_created_at, ut.t_created_at) DESC NULLS LAST, ut.t_id DESC
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    e.t_id AS id,
    e.t_id AS thread_id,
    e.t_created_at AS created_at,
    e.t_open_until AS open_until,
    e.t_request_status AS request_status,
    e.t_requested_by AS requested_by,
    e.peer_id AS other_user_id,
    jsonb_build_object(
      'id', e.peer_id,
      'profile_id', e.p_profile_id,
      'name', e.p_name,
      'age', e.p_age,
      'gender', e.p_gender,
      'avatar_url', e.p_avatar_url,
      'verified', e.p_verified,
      'is_vip', e.p_is_vip,
      'vip_until', e.p_vip_until,
      'plan', e.p_plan,
      'last_seen', e.p_last_seen,
      'living_in', e.p_living_in,
      'country', e.p_country
    ) AS other_user,
    jsonb_build_object(
      'id', e.peer_id,
      'profile_id', e.p_profile_id,
      'name', e.p_name,
      'age', e.p_age,
      'gender', e.p_gender,
      'avatar_url', e.p_avatar_url,
      'verified', e.p_verified,
      'is_vip', e.p_is_vip,
      'vip_until', e.p_vip_until,
      'plan', e.p_plan,
      'last_seen', e.p_last_seen,
      'living_in', e.p_living_in,
      'country', e.p_country
    ) AS participant,
    e.p_name AS other_user_name,
    e.p_avatar_url AS other_user_avatar_url,
    e.p_age AS other_user_age,
    e.p_verified AS other_user_verified,
    e.p_is_vip AS other_user_is_vip,
    e.p_last_seen AS other_user_last_seen,
    CASE
      WHEN e.m_id IS NOT NULL THEN
        jsonb_build_object(
          'id', e.m_id,
          'content', e.m_body,
          'body', e.m_body,
          'created_at', e.m_created_at,
          'sender_id', e.m_sender_id,
          'seen_at', e.m_seen_at
        )
      ELSE NULL
    END AS last_message,
    e.m_body AS last_message_body,
    e.m_created_at AS last_message_created_at,
    e.m_sender_id AS last_message_sender_id,
    e.u_unread_count AS unread_count,
    (e.b_by_me OR e.b_by_other) AS is_blocked,
    e.b_by_me AS blocked_by_me,
    e.b_by_other AS blocked_by_other
  FROM enriched e;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_user_threads_with_details(integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_threads_with_details(integer, integer, uuid) TO authenticated;

-- Chat attachments storage bucket (images + safe documents up to 15 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-attachments',
  'chat-attachments',
  true,
  15728640,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 15728640,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS chat_attachments_public_read ON storage.objects;
CREATE POLICY chat_attachments_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'chat-attachments');

DROP POLICY IF EXISTS chat_attachments_auth_insert ON storage.objects;
CREATE POLICY chat_attachments_auth_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS chat_attachments_owner_delete ON storage.objects;
CREATE POLICY chat_attachments_owner_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- PART B: Famo Crush Phone/Link Blocking & Banned Words (FAMO-000038)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.dating_banned_words (
  id bigserial PRIMARY KEY,
  word text NOT NULL,
  normalized_word text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'general',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.dating_banned_words ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dating_banned_words FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.dating_banned_words TO service_role;

CREATE OR REPLACE FUNCTION famo_private.dating_normalize_text(p_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_out text := COALESCE(p_text, '');
BEGIN
  v_out := lower(v_out);
  -- Arabic-Indic & Persian digits -> ASCII digits
  v_out := translate(v_out, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  -- Strip Arabic diacritics, tatweel, and invisible directional/zero-width chars
  v_out := regexp_replace(v_out, E'[\u0610-\u061A\u0640\u064B-\u065F\u0670\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  -- Normalize Arabic alef/yaa/taa marbuta variants
  v_out := translate(v_out, 'أإآٱىة', 'اااايه');
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION famo_private.dating_contains_phone_or_link(p_text text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_norm text := famo_private.dating_normalize_text(p_text);
  v_compact_digits text;
BEGIN
  IF v_norm = '' THEN
    RETURN false;
  END IF;

  -- Explicit URLs / shorteners / messaging links
  IF v_norm ~* '(https?://|www\.|t\.me/|wa\.me/|youtu\.be/|bit\.ly/|linktr\.ee/|fb\.me/|ig\.me/|snapchat\.com/add/)' THEN
    RETURN true;
  END IF;

  -- Domain patterns like example.com, site.no, link.me
  IF v_norm ~* '\m[a-z0-9][a-z0-9-]{1,}\.(com|net|org|io|me|no|eg|sa|ae|co|app|xyz|info|biz|tv|gg|ly|link|site|online|store|shop|club|live|chat|snap|insta)\M' THEN
    RETURN true;
  END IF;

  -- Email addresses
  IF v_norm ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' THEN
    RETURN true;
  END IF;

  -- Phone numbers (compact separators between digits)
  v_compact_digits := regexp_replace(v_norm, '[\s\-_.()/\\]+', '', 'g');
  IF v_compact_digits ~ '(\+?[0-9]{7,15})' THEN
    RETURN true;
  END IF;

  -- Off-platform handle solicitation combined with @handle or 5+ digits
  IF v_norm ~* '(whatsapp|واتساب|واتس|telegram|تيليجرام|تلجرام|snapchat|سناب|instagram|انستا)'
     AND (v_norm ~ '@[a-z0-9._]{3,}' OR v_compact_digits ~ '[0-9]{5,}') THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION famo_private.dating_find_banned_word(p_text text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_norm text := famo_private.dating_normalize_text(p_text);
  v_padded text;
  v_found text;
BEGIN
  IF v_norm = '' THEN
    RETURN NULL;
  END IF;

  v_padded := ' ' || regexp_replace(v_norm, '[^\w\u0600-\u06FF]+', ' ', 'g') || ' ';

  SELECT bw.word
  INTO v_found
  FROM public.dating_banned_words bw
  WHERE bw.is_active = true
    AND length(bw.normalized_word) > 0
    AND (
      v_padded LIKE '% ' || bw.normalized_word || ' %'
      OR (char_length(bw.normalized_word) >= 4 AND strpos(v_norm, bw.normalized_word) > 0)
    )
  ORDER BY length(bw.normalized_word) DESC
  LIMIT 1;

  RETURN v_found;
END;
$$;

-- Seed initial Arabic, English & Norwegian moderation list
INSERT INTO public.dating_banned_words (word, normalized_word, category)
VALUES
  ('شرموطة', famo_private.dating_normalize_text('شرموطة'), 'harassment'),
  ('شرموطه', famo_private.dating_normalize_text('شرموطه'), 'harassment'),
  ('قحبة', famo_private.dating_normalize_text('قحبة'), 'harassment'),
  ('عرص', famo_private.dating_normalize_text('عرص'), 'harassment'),
  ('خول', famo_private.dating_normalize_text('خول'), 'harassment'),
  ('منيوك', famo_private.dating_normalize_text('منيوك'), 'harassment'),
  ('متناك', famo_private.dating_normalize_text('متناك'), 'harassment'),
  ('كس امك', famo_private.dating_normalize_text('كس امك'), 'harassment'),
  ('كسمك', famo_private.dating_normalize_text('كسمك'), 'harassment'),
  ('ابن الكلب', famo_private.dating_normalize_text('ابن الكلب'), 'harassment'),
  ('كلب ابن كلب', famo_private.dating_normalize_text('كلب ابن كلب'), 'harassment'),
  ('نصاب', famo_private.dating_normalize_text('نصاب'), 'scam'),
  ('احتيال', famo_private.dating_normalize_text('احتيال'), 'scam'),
  ('ارسل فلوس', famo_private.dating_normalize_text('ارسل فلوس'), 'scam'),
  ('ابعت فلوس', famo_private.dating_normalize_text('ابعت فلوس'), 'scam'),
  ('تحويل بنكي', famo_private.dating_normalize_text('تحويل بنكي'), 'scam'),
  ('ويسترن يونيون', famo_private.dating_normalize_text('ويسترن يونيون'), 'scam'),
  ('صور عارية', famo_private.dating_normalize_text('صور عارية'), 'explicit'),
  ('سكس', famo_private.dating_normalize_text('سكس'), 'explicit'),
  ('اباحي', famo_private.dating_normalize_text('اباحي'), 'explicit'),
  ('fuck', 'fuck', 'harassment'),
  ('bitch', 'bitch', 'harassment'),
  ('whore', 'whore', 'harassment'),
  ('slut', 'slut', 'harassment'),
  ('asshole', 'asshole', 'harassment'),
  ('nudes', 'nudes', 'explicit'),
  ('send nudes', 'send nudes', 'explicit'),
  ('porn', 'porn', 'explicit'),
  ('onlyfans', 'onlyfans', 'scam'),
  ('crypto scam', 'crypto scam', 'scam'),
  ('western union', 'western union', 'scam'),
  ('wire transfer', 'wire transfer', 'scam'),
  ('faen', 'faen', 'harassment'),
  ('jævel', 'jævel', 'harassment'),
  ('hore', 'hore', 'harassment')
ON CONFLICT (normalized_word) DO NOTHING;

-- Update dating_send_message with moderation checks (banned words for ALL; phone/link for FREE)
CREATE OR REPLACE FUNCTION public.dating_send_message(
  p_match_id uuid,
  p_body text,
  p_kind text DEFAULT 'text'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer famo_private.dating_profiles;
  v_peer_id uuid;
  v_body text := left(btrim(coalesce(p_body, '')), 1000);
  v_kind text := CASE WHEN lower(coalesce(p_kind, 'text')) = 'icebreaker' THEN 'icebreaker' ELSE 'text' END;
  v_quotas jsonb;
  v_can_chat boolean := false;
  v_banned_word text;
  v_msg_id bigint;
  v_peer_replies integer := 0;
  v_needs_ai_reply boolean := false;
  v_used_welcome_msg boolean := false;
  v_res jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_body) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_chat:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  -- 1. Banned words check for ALL users (free & subscribed) before deducting quota
  v_banned_word := famo_private.dating_find_banned_word(v_body);
  IF v_banned_word IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'message_contains_banned_word'
    );
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_can_chat := coalesce((v_quotas->>'can_read_and_send_messages')::boolean, false);

  IF NOT v_can_chat THEN
    -- 2. Phone numbers, links & external handles blocked in FREE Crush messages
    IF famo_private.dating_contains_phone_or_link(v_body) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'free_message_contact_blocked'
      );
    END IF;

    IF COALESCE(v_me.welcome_messages_remaining, 0) > 0 THEN
      UPDATE famo_private.dating_profiles
      SET welcome_messages_remaining = GREATEST(0, welcome_messages_remaining - 1),
          updated_at = now()
      WHERE id = v_me.id;
      v_used_welcome_msg := true;
    ELSE
      RETURN jsonb_build_object(
        'success', false,
        'error', 'subscription_required',
        'entitlements', v_quotas
      );
    END IF;
  END IF;

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
  VALUES (v_match.id, v_me.id, v_body, v_kind, 0)
  RETURNING id INTO v_msg_id;

  UPDATE famo_private.dating_matches
  SET last_message_at = now()
  WHERE id = v_match.id;

  IF v_peer.ai_reply_enabled AND NOT v_peer.is_paused AND NOT v_peer.is_banned THEN
    SELECT count(*)::integer
    INTO v_peer_replies
    FROM famo_private.dating_messages dm
    WHERE dm.match_id = v_match.id
      AND dm.sender_player_id = v_peer.id
      AND dm.kind = 'text';

    IF v_peer_replies < 12 THEN
      v_needs_ai_reply := true;
    END IF;
  END IF;

  v_res := public.dating_get_messages(v_match.id);
  RETURN v_res || jsonb_build_object(
    'needs_ai_reply', v_needs_ai_reply,
    'sent_message_id', v_msg_id,
    'used_welcome_message', v_used_welcome_msg
  );
END;
$function$;

-- Admin RPCs for managing dating_banned_words
CREATE OR REPLACE FUNCTION public.admin_list_dating_banned_words()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin_or_manager(v_uid) OR famo_private.can_manage_economy(v_uid)) THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(r), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT id, word, category, is_active, created_at
    FROM public.dating_banned_words
    ORDER BY created_at DESC, id DESC
  ) r;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_dating_banned_words() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_dating_banned_words() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_add_dating_banned_words(
  p_words text[],
  p_category text DEFAULT 'general'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cat text := lower(btrim(COALESCE(NULLIF(p_category, ''), 'general')));
  v_word text;
  v_norm text;
  v_added integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin_or_manager(v_uid) OR famo_private.can_manage_economy(v_uid)) THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_cat NOT IN ('general', 'harassment', 'explicit', 'scam', 'contact') THEN
    v_cat := 'general';
  END IF;

  FOREACH v_word IN ARRAY COALESCE(p_words, ARRAY[]::text[])
  LOOP
    v_word := left(btrim(COALESCE(v_word, '')), 120);
    v_norm := famo_private.dating_normalize_text(v_word);
    IF char_length(v_norm) >= 2 THEN
      INSERT INTO public.dating_banned_words (word, normalized_word, category, created_by)
      VALUES (v_word, v_norm, v_cat, v_uid)
      ON CONFLICT (normalized_word) DO UPDATE
        SET is_active = true,
            category = EXCLUDED.category;
      v_added := v_added + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'added_count', v_added,
    'words', public.admin_list_dating_banned_words()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_dating_banned_words(text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_dating_banned_words(text[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_dating_banned_word(p_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.is_admin_or_manager(v_uid) OR famo_private.can_manage_economy(v_uid)) THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.dating_banned_words WHERE id = p_id;
  RETURN jsonb_build_object(
    'ok', true,
    'words', public.admin_list_dating_banned_words()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_dating_banned_word(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_dating_banned_word(bigint) TO authenticated;

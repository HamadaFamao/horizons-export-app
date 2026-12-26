-- Migration: Inline meeting chat attachments (auto-post uploaded images/files into family_meeting_messages)
-- Date: 2026-12-26

ALTER TABLE public.family_meeting_messages
  ADD COLUMN IF NOT EXISTS attachment_url text NULL,
  ADD COLUMN IF NOT EXISTS attachment_name text NULL,
  ADD COLUMN IF NOT EXISTS attachment_mime text NULL,
  ADD COLUMN IF NOT EXISTS attachment_is_image boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.add_family_meeting_attachment(
  p_family_id uuid,
  p_meeting_id uuid,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_file_url text,
  p_storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_is_member boolean := false;
  v_can_mod boolean := false;
  v_ended boolean := false;
  v_profile_id bigint;
  v_name text;
  v_avatar text;
  v_role text := 'member';
  v_clean_name text := left(COALESCE(NULLIF(trim(p_file_name), ''), 'Attachment'), 180);
  v_clean_mime text := COALESCE(NULLIF(trim(p_mime_type), ''), 'application/octet-stream');
  v_is_image boolean := false;
  v_row public.family_meeting_attachments%rowtype;
  v_msg_row public.family_meeting_messages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner FROM public.agencies a WHERE a.id = p_family_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_is_member := EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
  );
  v_can_mod := (v_uid = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
      AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
  );

  IF v_uid <> v_owner AND NOT v_is_member THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  IF v_uid = v_owner THEN
    v_role := 'leader';
  ELSIF v_can_mod THEN
    v_role := 'moderator';
  END IF;

  SELECT (fm.ended_at IS NOT NULL) INTO v_ended
  FROM famo_private.family_meetings fm
  WHERE fm.id = p_meeting_id AND fm.family_id = p_family_id;

  IF COALESCE(v_ended, false) AND NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'moderator_required_post_meeting');
  END IF;

  SELECT p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member'), p.avatar_url
  INTO v_profile_id, v_name, v_avatar
  FROM public.profiles p
  WHERE p.id = v_uid;

  v_is_image := lower(v_clean_mime) LIKE 'image/%'
    OR lower(v_clean_name) ~ '\.(jpg|jpeg|png|gif|webp|avif|bmp|heic|svg)$';

  INSERT INTO public.family_meeting_attachments(
    family_id, meeting_id, uploaded_by, uploader_name, file_name, mime_type, size_bytes, file_url, storage_path, is_image
  )
  VALUES (
    p_family_id, p_meeting_id, v_uid, COALESCE(v_name, 'Member'), v_clean_name,
    v_clean_mime, GREATEST(0, COALESCE(p_size_bytes, 0)), p_file_url, p_storage_path, v_is_image
  )
  RETURNING * INTO v_row;

  -- Also post into live meeting chat while the meeting is active
  IF NOT COALESCE(v_ended, false) THEN
    INSERT INTO public.family_meeting_messages(
      family_id, meeting_id, sender_user_id, sender_profile_id, sender_name, sender_avatar_url, sender_role,
      content, attachment_url, attachment_name, attachment_mime, attachment_is_image
    )
    VALUES (
      p_family_id, p_meeting_id, v_uid, v_profile_id, COALESCE(v_name, 'Member'), v_avatar, v_role,
      left(v_clean_name, 2000), p_file_url, v_clean_name, v_clean_mime, v_is_image
    )
    RETURNING * INTO v_msg_row;

    RETURN jsonb_build_object('success', true, 'attachment', to_jsonb(v_row), 'message', to_jsonb(v_msg_row));
  END IF;

  RETURN jsonb_build_object('success', true, 'attachment', to_jsonb(v_row));
END;
$function$;

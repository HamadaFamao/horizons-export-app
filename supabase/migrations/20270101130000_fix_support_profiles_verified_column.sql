-- Fix profiles column name in support_get_conversation_detail:
-- public.profiles uses verified (NOT is_verified). Keep JSON key 'is_verified' for compatibility.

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

  SELECT jsonb_build_object(
           'id', p.id,
           'name', p.name,
           'avatar_url', p.avatar_url,
           'profile_id', p.profile_id,
           'is_verified', COALESCE(p.verified, false)
         )
    INTO v_user
    FROM public.profiles p WHERE p.id = v_conv.user_id;

  IF v_conv.assigned_staff_id IS NOT NULL THEN
    SELECT jsonb_build_object(
             'id', p.id,
             'name', p.name,
             'avatar_url', p.avatar_url,
             'staff_role', p.staff_role,
             'profile_id', p.profile_id
           )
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

REVOKE ALL ON FUNCTION public.support_get_conversation_detail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.support_get_conversation_detail(uuid) TO authenticated;

-- Isolate Creator Events notifications from Important Invitations & Notices
-- Closes FAMO-000045 (database layer): event notifications belong inside /events,
-- keeping /messages/invitations focused exclusively on agency/partner invitations & approvals.

CREATE OR REPLACE FUNCTION public.get_my_important_inbox_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_unread integer := 0;
  v_pending_celeb integer := 0;
  v_pending_team integer := 0;
  v_pending_del integer := 0;
  v_pending_fam integer := 0;
  v_latest jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT count(*)::integer INTO v_unread
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.is_read = false
    AND n.type = ANY (v_important_types)
    AND COALESCE(n.entity_type, '') NOT LIKE 'creator_event%';

  SELECT count(*)::integer INTO v_pending_celeb
  FROM public.ad_agency_celebrity_collaborations
  WHERE creator_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_team
  FROM public.ad_agency_team_invites
  WHERE invited_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_del
  FROM public.ad_agency_delegations
  WHERE client_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_fam
  FROM public.agency_invites
  WHERE invited_user_id = v_uid AND status = 'pending' AND (expires_at IS NULL OR expires_at > now());

  SELECT jsonb_build_object(
    'id', n.id,
    'type', n.type,
    'message', n.message,
    'entity_type', n.entity_type,
    'entity_id', n.entity_id,
    'is_read', n.is_read,
    'created_at', n.created_at
  ) INTO v_latest
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.type = ANY (v_important_types)
    AND COALESCE(n.entity_type, '') NOT LIKE 'creator_event%'
  ORDER BY n.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'unread_count', v_unread,
    'pending_action_count', (v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'total_badge', GREATEST(v_unread, v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'latest_item', v_latest
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_my_important_invitations(p_limit integer DEFAULT 60)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := LEAST(GREATEST(COALESCE(p_limit, 60), 1), 150);
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_notifs jsonb := '[]'::jsonb;
  v_celeb jsonb := '[]'::jsonb;
  v_team jsonb := '[]'::jsonb;
  v_del jsonb := '[]'::jsonb;
  v_fam jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb) INTO v_notifs
  FROM (
    SELECT n.created_at, jsonb_build_object(
      'id', n.id,
      'type', n.type,
      'message', n.message,
      'entity_type', n.entity_type,
      'entity_id', n.entity_id,
      'is_read', n.is_read,
      'created_at', n.created_at,
      'actor_id', n.actor_id,
      'actor_name', ap.name,
      'actor_avatar_url', ap.avatar_url,
      'actor_profile_id', ap.profile_id
    ) AS row_obj
    FROM public.notifications n
    LEFT JOIN public.profiles ap ON ap.id = n.actor_id
    WHERE n.user_id = v_uid
      AND n.type = ANY (v_important_types)
      AND COALESCE(n.entity_type, '') NOT LIKE 'creator_event%'
    ORDER BY n.created_at DESC
    LIMIT v_lim
  ) sub;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'agency_id', c.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'owner_name', op.name,
    'owner_profile_id', op.profile_id,
    'status', c.status,
    'invite_message', c.invite_message,
    'created_at', c.created_at
  ) ORDER BY c.created_at DESC), '[]'::jsonb) INTO v_celeb
  FROM public.ad_agency_celebrity_collaborations c
  JOIN public.agencies a ON a.id = c.agency_id
  LEFT JOIN public.profiles op ON op.id = a.owner_user_id
  WHERE c.creator_user_id = v_uid AND c.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ti.id,
    'agency_id', ti.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'team_role', ti.team_role,
    'note', ti.note,
    'created_at', ti.created_at
  ) ORDER BY ti.created_at DESC), '[]'::jsonb) INTO v_team
  FROM public.ad_agency_team_invites ti
  JOIN public.agencies a ON a.id = ti.agency_id
  WHERE ti.invited_user_id = v_uid AND ti.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'agency_id', d.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'note', d.note,
    'scopes', d.scopes,
    'created_at', d.created_at
  ) ORDER BY d.created_at DESC), '[]'::jsonb) INTO v_del
  FROM public.ad_agency_delegations d
  JOIN public.agencies a ON a.id = d.agency_id
  WHERE d.client_user_id = v_uid AND d.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', fi.id,
    'agency_id', fi.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'created_at', fi.created_at,
    'expires_at', fi.expires_at
  ) ORDER BY fi.created_at DESC), '[]'::jsonb) INTO v_fam
  FROM public.agency_invites fi
  JOIN public.agencies a ON a.id = fi.agency_id
  WHERE fi.invited_user_id = v_uid AND fi.status = 'pending'
    AND (fi.expires_at IS NULL OR fi.expires_at > now());

  RETURN jsonb_build_object(
    'success', true,
    'notifications', v_notifs,
    'pending_celebrity_invites', v_celeb,
    'pending_ad_team_invites', v_team,
    'pending_delegations', v_del,
    'pending_family_invites', v_fam
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_my_important_notifications_read(p_ids bigint[] DEFAULT NULL::bigint[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_celebrity_selected',
    'ad_client_request',
    'ad_client_request_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_ids IS NOT NULL AND array_length(p_ids, 1) > 0 THEN
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND id = ANY (p_ids)
      AND COALESCE(entity_type, '') NOT LIKE 'creator_event%';
  ELSE
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND type = ANY (v_important_types)
      AND COALESCE(entity_type, '') NOT LIKE 'creator_event%';
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'marked_count', v_count);
END;
$function$;

-- Dedicated Creator Events Notifications RPCs (rendered strictly inside /events)
CREATE OR REPLACE FUNCTION public.list_my_creator_event_notifications(p_limit integer DEFAULT 40)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100);
  v_unread integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT COUNT(*)::integer INTO v_unread
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.is_read = false
    AND COALESCE(n.entity_type, '') LIKE 'creator_event%';

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb) INTO v_items
  FROM (
    SELECT n.created_at, jsonb_build_object(
      'id', n.id,
      'type', n.type,
      'message', n.message,
      'entity_type', n.entity_type,
      'entity_id', n.entity_id,
      'is_read', n.is_read,
      'created_at', n.created_at,
      'actor_id', n.actor_id,
      'actor_name', ap.name,
      'actor_avatar_url', ap.avatar_url,
      'actor_profile_id', ap.profile_id
    ) AS row_obj
    FROM public.notifications n
    LEFT JOIN public.profiles ap ON ap.id = n.actor_id
    WHERE n.user_id = v_uid
      AND COALESCE(n.entity_type, '') LIKE 'creator_event%'
    ORDER BY n.created_at DESC
    LIMIT v_lim
  ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'unread_count', v_unread,
    'items', v_items
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_my_creator_event_notifications_read(p_ids bigint[] DEFAULT NULL::bigint[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_ids IS NOT NULL AND array_length(p_ids, 1) > 0 THEN
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND id = ANY (p_ids)
      AND COALESCE(entity_type, '') LIKE 'creator_event%';
  ELSE
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND COALESCE(entity_type, '') LIKE 'creator_event%';
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'marked_count', v_count);
END;
$function$;

REVOKE ALL ON FUNCTION public.list_my_creator_event_notifications(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_creator_event_notifications(integer) TO authenticated;

REVOKE ALL ON FUNCTION public.mark_my_creator_event_notifications_read(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_my_creator_event_notifications_read(bigint[]) TO authenticated;

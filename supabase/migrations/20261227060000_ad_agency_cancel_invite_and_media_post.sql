-- Migration: Ad Agency cancel pending delegation invite + media image support for delegated Business Page posts
-- Date: 2026-12-27

-- 1) Cancel pending delegation invite (sets status = 'revoked' to match ad_agency_delegations_status_check)
CREATE OR REPLACE FUNCTION public.ad_agency_cancel_delegation_invite(
  p_delegation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_del
  FROM public.ad_agency_delegations
  WHERE id = p_delegation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_found');
  END IF;

  IF v_del.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_del.status);
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = v_del.agency_id;

  IF NOT FOUND
     OR NOT COALESCE(v_agency.is_active, false)
     OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (
      SELECT 1
      FROM public.agency_memberships m
      WHERE m.agency_id = v_agency.id
        AND m.user_id = v_uid
        AND m.left_at IS NULL
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.ad_agency_delegations
  SET status = 'revoked',
      updated_at = now()
  WHERE id = p_delegation_id;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', p_delegation_id,
    'status', 'revoked'
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.ad_agency_cancel_delegation_invite(uuid) TO authenticated;

-- 2) Drop old 4-arg overload to avoid PostgREST ambiguity, recreate with optional p_media_url
DROP FUNCTION IF EXISTS public.agency_publish_business_page_post(uuid, uuid, text, text);

CREATE OR REPLACE FUNCTION public.agency_publish_business_page_post(
  p_delegation_id uuid,
  p_business_page_id uuid,
  p_caption text,
  p_visibility text DEFAULT 'public'::text,
  p_media_url text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_bp public.business_pages%rowtype;
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_media text := NULLIF(btrim(COALESCE(p_media_url, '')), '');
  v_has_image boolean := false;
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'caption_required'); END IF;
  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN v_vis := 'public'; END IF;

  IF v_media IS NOT NULL AND v_media ~* '^https?://' THEN
    v_has_image := true;
  ELSE
    v_media := NULL;
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id;
  IF NOT FOUND OR v_del.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active'); END IF;
  IF NOT COALESCE((v_del.scopes->>'publish_posts')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_publish_posts_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT (
    v_agency.owner_user_id = v_uid
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = v_agency.id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_del.business_page_id IS NOT NULL AND p_business_page_id IS DISTINCT FROM v_del.business_page_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_locked_to_business_page');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages
  WHERE id = p_business_page_id AND owner_user_id = v_del.client_user_id AND COALESCE(is_active, true) = true;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found'); END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);
  v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;

  INSERT INTO public.posts (user_id, type, caption, media_url, visibility, moderation_status, business_page_id)
  VALUES (
    v_del.client_user_id,
    CASE WHEN v_has_image THEN 'image' ELSE 'text' END,
    left(v_final_caption, 2200),
    v_media,
    v_vis,
    'approved',
    v_bp.id
  )
  RETURNING id INTO v_post_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_del.client_user_id, 'agency_post_published', 'post', 'Business Post Published by Agency',
    'Agency "' || v_agency.name || '" published a new post on your Business Page "' || v_bp.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'post_id', v_post_id, 'url', v_url, 'media_url', v_media);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.agency_publish_business_page_post(uuid, uuid, text, text, text) TO authenticated;

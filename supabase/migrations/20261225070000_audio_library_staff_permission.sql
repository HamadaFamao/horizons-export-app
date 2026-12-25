-- Dedicated staff permission for Audio Library Management (can_manage_audio_library)
-- Default: CLOSED (false) for all non-manager roles; OPEN only to manager/super_admin/isadmin
-- or staff members explicitly granted can_manage_audio_library = true in /admin/staff.

ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_audio_library boolean NOT NULL DEFAULT false;

ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_audio_library boolean;

UPDATE public.admin_role_permissions
SET can_manage_audio_library = CASE
  WHEN role IN ('manager', 'super_admin') THEN true
  ELSE false
END;

-- Preserve exact column order of public.v_staff_users and append can_manage_audio_library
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
    COALESCE(sup.can_manage_audio_library, rp.can_manage_audio_library, false) AS can_manage_audio_library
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
    ELSE false
  END;
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean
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
  p_can_manage_audio_library boolean DEFAULT NULL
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
    updated_at                  = now(),
    updated_by                  = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean
) TO authenticated;

-- Tighten ALL 7 Audio Library RPCs to strictly require can_manage_audio_library
-- (which automatically allows manager/super_admin/isadmin and denies everyone else unless granted)

CREATE OR REPLACE FUNCTION public.admin_list_public_audio_tracks(
  p_search text DEFAULT NULL,
  p_category text DEFAULT 'all',
  p_include_inactive boolean DEFAULT true,
  p_limit integer DEFAULT 120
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
  v_lim integer := greatest(1, least(coalesce(p_limit, 120), 250));
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden', 'items', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(item), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', t.id,
      'title', t.title,
      'title_ar', t.title_ar,
      'artist_name', t.artist_name,
      'category', t.category,
      'track_kind', t.track_kind,
      'audio_url', t.audio_url,
      'cover_url', t.cover_url,
      'duration_sec', t.duration_sec,
      'license_type', t.license_type,
      'copyright_holder', t.copyright_holder,
      'original_source', t.original_source,
      'source_url', t.source_url,
      'allowed_in_rooms', t.allowed_in_rooms,
      'allowed_in_posts', t.allowed_in_posts,
      'allowed_for_commercial', t.allowed_for_commercial,
      'is_active', t.is_active,
      'is_muted_dmca', t.is_muted_dmca,
      'global_review_status', t.global_review_status,
      'play_count', t.play_count,
      'save_count', t.save_count,
      'usage_count', t.usage_count,
      'uploaded_by', t.uploaded_by,
      'uploader_name', pr.name,
      'created_at', t.created_at
    ) AS item
    FROM public.platform_audio_tracks t
    LEFT JOIN public.profiles pr ON pr.id = t.uploaded_by
    WHERE t.visibility = 'global'
      AND (coalesce(p_include_inactive, true) = true OR (t.is_active = true AND t.is_muted_dmca = false))
      AND (v_cat = 'all' OR lower(t.category) = v_cat)
      AND (
        v_q IS NULL
        OR t.title ILIKE '%' || v_q || '%'
        OR coalesce(t.title_ar, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.artist_name, '') ILIKE '%' || v_q || '%'
        OR coalesce(t.original_source, '') ILIKE '%' || v_q || '%'
      )
    ORDER BY t.created_at DESC
    LIMIT v_lim
  ) s;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_public_audio_track(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text;
  v_title_ar text;
  v_audio_url text;
  v_artist text;
  v_category text;
  v_kind text;
  v_license text;
  v_holder text;
  v_source text;
  v_source_url text;
  v_cover_url text;
  v_duration integer;
  v_rooms boolean;
  v_posts boolean;
  v_commercial boolean;
  v_row public.platform_audio_tracks%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  v_title := left(btrim(coalesce(p_payload->>'title', '')), 120);
  IF v_title = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'title_required');
  END IF;

  v_audio_url := btrim(coalesce(p_payload->>'audio_url', ''));
  IF v_audio_url = '' OR v_audio_url !~* '^https?://' THEN
    RETURN jsonb_build_object('success', false, 'error', 'valid_audio_url_required');
  END IF;

  v_title_ar := nullif(left(btrim(coalesce(p_payload->>'title_ar', '')), 120), '');
  v_artist := coalesce(nullif(left(btrim(coalesce(p_payload->>'artist_name', '')), 100), ''), 'FAMO Official');
  v_category := lower(coalesce(nullif(btrim(coalesce(p_payload->>'category', '')), ''), 'upbeat'));
  IF v_category NOT IN (
    'ambient','upbeat','arabic','chill','gaming','sfx','community',
    'user_uploaded','pop','hiphop','classical','electronic','podcast','other'
  ) THEN
    v_category := 'other';
  END IF;

  v_kind := lower(coalesce(nullif(btrim(coalesce(p_payload->>'track_kind', '')), ''), 'music'));
  IF v_kind NOT IN ('music','sfx','voice','community','user_uploaded') THEN
    v_kind := 'music';
  END IF;

  v_license := lower(coalesce(nullif(btrim(coalesce(p_payload->>'license_type', '')), ''), 'platform_original'));
  IF v_license NOT IN (
    'platform_original','cc0','cc_by','royalty_free','commercial_licensed',
    'user_uploaded','community','original_sound'
  ) THEN
    v_license := 'platform_original';
  END IF;

  v_holder := coalesce(nullif(left(btrim(coalesce(p_payload->>'copyright_holder', '')), 120), ''), 'FAMO');
  v_source := nullif(left(btrim(coalesce(p_payload->>'original_source', '')), 160), '');
  v_source_url := nullif(left(btrim(coalesce(p_payload->>'source_url', '')), 500), '');
  v_cover_url := nullif(left(btrim(coalesce(p_payload->>'cover_url', '')), 500), '');
  v_duration := greatest(0, coalesce((p_payload->>'duration_sec')::integer, 0));

  v_rooms := coalesce((p_payload->>'allowed_in_rooms')::boolean, true);
  v_posts := coalesce((p_payload->>'allowed_in_posts')::boolean, true);
  v_commercial := coalesce((p_payload->>'allowed_for_commercial')::boolean, true);

  INSERT INTO public.platform_audio_tracks (
    title, title_ar, artist_name, category, track_kind,
    audio_url, cover_url, duration_sec,
    license_type, copyright_holder, original_source, source_url,
    allowed_in_rooms, allowed_in_posts, allowed_for_commercial,
    is_active, is_muted_dmca, visibility,
    global_review_status, rights_confirmed,
    uploaded_by, reviewed_by, reviewed_at
  )
  VALUES (
    v_title, v_title_ar, v_artist, v_category, v_kind,
    v_audio_url, v_cover_url, v_duration,
    v_license, v_holder, v_source, v_source_url,
    v_rooms, v_posts, v_commercial,
    true, false, 'global',
    'approved', true,
    v_uid, v_uid, now()
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', true,
    'track', to_jsonb(v_row)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_public_audio_track(
  p_track_id uuid,
  p_is_active boolean DEFAULT NULL,
  p_allowed_in_rooms boolean DEFAULT NULL,
  p_allowed_in_posts boolean DEFAULT NULL,
  p_allowed_for_commercial boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.platform_audio_tracks
  SET is_active = coalesce(p_is_active, is_active),
      allowed_in_rooms = coalesce(p_allowed_in_rooms, allowed_in_rooms),
      allowed_in_posts = coalesce(p_allowed_in_posts, allowed_in_posts),
      allowed_for_commercial = coalesce(p_allowed_for_commercial, allowed_for_commercial)
  WHERE id = p_track_id
    AND visibility = 'global';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_public_audio_track(p_track_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_url text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  DELETE FROM public.platform_audio_tracks
  WHERE id = p_track_id
    AND visibility = 'global'
  RETURNING audio_url INTO v_url;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_id', p_track_id,
    'audio_url', v_url
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_audio_moderation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_pending jsonb := '[]'::jsonb;
  v_reports jsonb := '[]'::jsonb;
  v_top_original jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'artist_name', t.artist_name,
    'original_source', t.original_source,
    'audio_url', t.audio_url,
    'duration_sec', t.duration_sec,
    'category', t.category,
    'license_type', t.license_type,
    'global_review_status', t.global_review_status,
    'ownership_proof_url', t.ownership_proof_url,
    'ownership_declaration', t.ownership_declaration,
    'source_url', t.source_url,
    'review_note', t.review_note,
    'uploaded_by', t.uploaded_by,
    'uploader_name', pr.name,
    'uploader_profile_id', pr.profile_id,
    'created_at', t.created_at
  ) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_pending
  FROM public.platform_audio_tracks t
  LEFT JOIN public.profiles pr ON pr.id = t.uploaded_by
  WHERE t.is_active = true
    AND t.global_review_status IN ('pending', 'rejected');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'track_id', r.track_id,
    'room_id', r.room_id,
    'post_id', r.post_id,
    'rights_holder_name', r.rights_holder_name,
    'claim_details', r.claim_details,
    'evidence_url', r.evidence_url,
    'status', r.status,
    'created_at', r.created_at,
    'reporter_name', rep.name,
    'track_title', t.title,
    'track_artist', t.artist_name,
    'track_audio_url', t.audio_url,
    'track_is_muted_dmca', t.is_muted_dmca
  ) ORDER BY (r.status = 'pending') DESC, r.created_at DESC), '[]'::jsonb)
  INTO v_reports
  FROM public.audio_copyright_reports r
  LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = r.track_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'duration_sec', t.duration_sec,
    'source_post_id', t.source_post_id,
    'original_creator_id', t.original_creator_id,
    'original_creator_name', orig.name,
    'original_creator_profile_id', orig.profile_id,
    'usage_count', t.usage_count,
    'play_count', t.play_count,
    'save_count', t.save_count,
    'audio_url', t.audio_url,
    'created_at', t.created_at
  ) ORDER BY t.usage_count DESC, t.play_count DESC, t.created_at DESC), '[]'::jsonb)
  INTO v_top_original
  FROM public.platform_audio_tracks t
  LEFT JOIN public.profiles orig ON orig.id = coalesce(t.original_creator_id, t.uploaded_by)
  WHERE t.is_active = true
    AND t.is_muted_dmca = false
    AND t.visibility = 'global'
    AND (t.license_type = 'original_sound' OR t.source_post_id IS NOT NULL);

  RETURN jsonb_build_object(
    'success', true,
    'pending_tracks', v_pending,
    'reports', v_reports,
    'top_original_sounds', v_top_original
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_audio_track(p_track_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_track public.platform_audio_tracks%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  IF v_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'approve' THEN
    UPDATE public.platform_audio_tracks
    SET visibility = 'global',
        global_review_status = 'approved',
        allowed_in_posts = true,
        allowed_in_rooms = true,
        is_muted_dmca = false,
        reviewed_by = v_uid,
        reviewed_at = now(),
        review_note = v_note
    WHERE id = p_track_id
    RETURNING * INTO v_track;
  ELSE
    UPDATE public.platform_audio_tracks
    SET visibility = 'personal',
        global_review_status = 'rejected',
        allowed_in_posts = false,
        reviewed_by = v_uid,
        reviewed_at = now(),
        review_note = v_note
    WHERE id = p_track_id
    RETURNING * INTO v_track;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'track_not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('success', true, 'track', to_jsonb(v_track));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_resolve_audio_copyright_report(p_report_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_rep public.audio_copyright_reports%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_audio_library') THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  IF v_action NOT IN ('confirm_dmca', 'dismiss') THEN
    RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_rep
  FROM public.audio_copyright_reports
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'report_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_action = 'confirm_dmca' THEN
    UPDATE public.audio_copyright_reports
    SET status = 'resolved'
    WHERE id = p_report_id;

    IF v_rep.track_id IS NOT NULL THEN
      UPDATE public.platform_audio_tracks
      SET is_muted_dmca = true,
          is_active = false,
          visibility = 'personal',
          allowed_in_posts = false,
          global_review_status = 'rejected',
          reviewed_by = v_uid,
          reviewed_at = now(),
          review_note = coalesce(v_note, 'DMCA takedown confirmed')
      WHERE id = v_rep.track_id;
    END IF;
  ELSE
    UPDATE public.audio_copyright_reports
    SET status = 'dismissed'
    WHERE id = p_report_id;

    IF v_rep.track_id IS NOT NULL THEN
      UPDATE public.platform_audio_tracks
      SET is_muted_dmca = false,
          is_active = true,
          reviewed_by = v_uid,
          reviewed_at = now(),
          review_note = v_note
      WHERE id = v_rep.track_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'report_id', p_report_id, 'action', v_action);
END;
$function$;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225070000', 'audio_library_staff_permission')
ON CONFLICT (version) DO NOTHING;

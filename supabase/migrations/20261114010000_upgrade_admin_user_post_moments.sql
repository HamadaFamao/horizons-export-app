-- Upgrade admin post & VIP management RPCs to support Moments (9:16), Stories (24h),
-- AI/Beauty filters, virtual backgrounds, overlays, licensed music, trims, and VIP Diamond Elite (tier 5).

DROP FUNCTION IF EXISTS public.admin_create_user_post(uuid, text, text, text, text, boolean, text);

CREATE OR REPLACE FUNCTION public.admin_create_user_post(
  p_user_id uuid,
  p_type text,
  p_caption text DEFAULT NULL,
  p_media_url text DEFAULT NULL,
  p_visibility text DEFAULT 'public',
  p_is_public boolean DEFAULT true,
  p_thumbnail_url text DEFAULT NULL,
  p_content_kind text DEFAULT NULL,
  p_duration_seconds numeric DEFAULT NULL,
  p_audio_track_id uuid DEFAULT NULL,
  p_audio_volume numeric DEFAULT 1,
  p_original_audio boolean DEFAULT true,
  p_filter_preset text DEFAULT 'none',
  p_text_overlays jsonb DEFAULT '[]'::jsonb,
  p_trim_start_sec numeric DEFAULT NULL,
  p_trim_end_sec numeric DEFAULT NULL,
  p_hashtags text[] DEFAULT '{}'::text[]
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  post_id bigint;
  v_kind text := NULLIF(btrim(coalesce(p_content_kind, '')), '');
  v_expires timestamptz := NULL;
BEGIN
  PERFORM famo_private.require_user_management_access();

  IF v_kind = 'standard' THEN
    v_kind := NULL;
  END IF;

  IF p_type IS NULL OR p_type NOT IN ('photo', 'video', 'text')
     OR p_visibility IS NULL OR p_visibility NOT IN ('public', 'followers', 'friends', 'private')
     OR (v_kind IS NOT NULL AND v_kind NOT IN ('moment', 'story'))
     OR (v_kind = 'moment' AND p_type <> 'video')
     OR (v_kind = 'story' AND p_type NOT IN ('video', 'photo')) THEN
    RAISE EXCEPTION 'invalid_post_content' USING ERRCODE = '22023';
  END IF;

  IF v_kind = 'story' THEN
    v_expires := now() + interval '24 hours';
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    content_kind,
    expires_at,
    caption,
    media_url,
    thumbnail_url,
    duration_seconds,
    visibility,
    is_public,
    audio_track_id,
    audio_volume,
    original_audio,
    filter_preset,
    text_overlays,
    trim_start_sec,
    trim_end_sec,
    hashtags
  )
  VALUES (
    p_user_id,
    p_type,
    v_kind,
    v_expires,
    p_caption,
    p_media_url,
    p_thumbnail_url,
    CASE WHEN p_duration_seconds IS NULL THEN NULL ELSE GREATEST(0, round(p_duration_seconds)::integer) END,
    p_visibility,
    coalesce(p_is_public, p_visibility = 'public'),
    p_audio_track_id,
    LEAST(1, GREATEST(0, coalesce(p_audio_volume, 1))),
    coalesce(p_original_audio, true),
    coalesce(NULLIF(btrim(p_filter_preset), ''), 'none'),
    coalesce(p_text_overlays, '[]'::jsonb),
    p_trim_start_sec,
    p_trim_end_sec,
    coalesce(p_hashtags, '{}'::text[])
  )
  RETURNING id INTO post_id;

  RETURN json_build_object('success', true, 'post_id', post_id);
END
$function$;

REVOKE ALL ON FUNCTION public.admin_create_user_post(
  uuid, text, text, text, text, boolean, text, text, numeric, uuid, numeric, boolean, text, jsonb, numeric, numeric, text[]
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_user_post(
  uuid, text, text, text, text, boolean, text, text, numeric, uuid, numeric, boolean, text, jsonb, numeric, numeric, text[]
) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_inspect_user_posts(uuid);

CREATE OR REPLACE FUNCTION public.admin_inspect_user_posts(p_user_id uuid)
RETURNS TABLE(
  id bigint,
  type text,
  content_kind text,
  expires_at timestamp with time zone,
  caption text,
  media_url text,
  thumbnail_url text,
  duration_seconds integer,
  filter_preset text,
  audio_track_id uuid,
  created_at timestamp with time zone,
  view_count integer,
  visibility text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM famo_private.require_user_management_access();
  RETURN QUERY
    SELECT
      p.id,
      p.type,
      p.content_kind,
      p.expires_at,
      p.caption,
      p.media_url,
      p.thumbnail_url,
      p.duration_seconds,
      p.filter_preset,
      p.audio_track_id,
      p.created_at,
      p.view_count,
      p.visibility
    FROM public.posts p
    WHERE p.user_id = p_user_id
      AND p.is_active = true
    ORDER BY p.created_at DESC, p.id DESC;
END
$function$;

REVOKE ALL ON FUNCTION public.admin_inspect_user_posts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_inspect_user_posts(uuid) TO authenticated;

-- Extend VIP activation RPCs to support Tier 5 (VIP Diamond Elite)
CREATE OR REPLACE FUNCTION public.set_vip_status(p_user_id uuid, p_vip_number integer, p_duration interval)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND
     (auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()), false)) THEN
    RAISE EXCEPTION 'online_activation_unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_vip_number IS NULL OR p_vip_number NOT BETWEEN 1 AND 5 OR p_duration IS NULL OR p_duration <= interval '0 seconds' THEN
    RAISE EXCEPTION 'invalid_vip_activation';
  END IF;
  UPDATE public.profiles
  SET is_vip = true,
      plan = 'vip',
      vip_number = p_vip_number,
      vip_until = greatest(now(), coalesce(vip_until, now())) + p_duration
  WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.activate_vip_plan(p_user_id uuid, p_tier integer, p_duration_days integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND
     (auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()), false)) THEN
    RAISE EXCEPTION 'online_activation_unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 5 OR p_duration_days IS NULL OR p_duration_days <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_activation';
  END IF;
  UPDATE public.profiles
  SET is_vip = true,
      plan = 'vip',
      vip_number = p_tier,
      vip_until = (CASE WHEN is_vip = true AND vip_until > now() THEN vip_until ELSE now() END)
        + make_interval(days => p_duration_days)
  WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END;
$function$;

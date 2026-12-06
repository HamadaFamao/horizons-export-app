-- Package 6.1D: Publish Space Events to Space Posts & Main Home Feed
-- 1. Link events to their published feed post (`published_post_id`)
-- 2. RPC `publish_business_page_event_to_feed(p_event_id, p_caption, p_visibility)`

ALTER TABLE public.business_page_schedule_events
  ADD COLUMN IF NOT EXISTS published_post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.publish_business_page_event_to_feed(
  p_event_id uuid,
  p_caption text DEFAULT NULL::text,
  p_visibility text DEFAULT 'public'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_ev public.business_page_schedule_events%ROWTYPE;
  v_bp public.business_pages%ROWTYPE;
  v_type text := 'text';
  v_media_url text := NULL;
  v_thumb_url text := NULL;
  v_url text;
  v_when text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_event_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event');
  END IF;

  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN
    v_vis := 'public';
  END IF;

  SELECT * INTO v_ev
  FROM public.business_page_schedule_events
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  SELECT * INTO v_bp
  FROM public.business_pages
  WHERE id = v_ev.page_id
    AND COALESCE(is_active, true) = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF NOT (
    v_bp.owner_user_id = v_uid
    OR public.business_page_can_manage(v_bp.id, v_uid, 'publish')
    OR public.business_page_can_manage(v_bp.id, v_uid, 'edit')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.post_posting_bans b
    WHERE b.user_id = v_uid
      AND (b.expires_at IS NULL OR b.expires_at > now())
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'posting_banned');
  END IF;

  IF famo_private.p4_post_rate_limited(v_uid, v_bp.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
  END IF;

  IF NULLIF(btrim(COALESCE(v_ev.video_url, '')), '') IS NOT NULL THEN
    v_type := 'video';
    v_media_url := btrim(v_ev.video_url);
    v_thumb_url := NULLIF(btrim(COALESCE(v_ev.image_url, '')), '');
  ELSIF NULLIF(btrim(COALESCE(v_ev.image_url, '')), '') IS NOT NULL THEN
    v_type := 'photo';
    v_media_url := btrim(v_ev.image_url);
    v_thumb_url := btrim(v_ev.image_url);
  END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text) || '?tab=events';
  v_when := to_char(v_ev.starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"');

  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NOT NULL THEN
    v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;
  ELSE
    v_final_caption :=
      '📅 ' || v_ev.title || E'\n' ||
      '🕒 ' || v_when ||
      CASE
        WHEN NULLIF(btrim(COALESCE(v_ev.location_note, '')), '') IS NOT NULL
        THEN E'\n📍 ' || btrim(v_ev.location_note)
        ELSE ''
      END ||
      CASE
        WHEN NULLIF(btrim(COALESCE(v_ev.description, '')), '') IS NOT NULL
        THEN E'\n' || left(btrim(v_ev.description), 1200)
        ELSE ''
      END ||
      E'\n' || v_url;
  END IF;

  INSERT INTO public.posts (
    user_id,
    type,
    caption,
    media_url,
    thumbnail_url,
    visibility,
    is_public,
    is_active,
    moderation_status,
    business_page_id,
    country_code
  )
  VALUES (
    v_uid,
    v_type,
    left(v_final_caption, 2200),
    v_media_url,
    v_thumb_url,
    v_vis,
    (v_vis = 'public'),
    true,
    'approved',
    v_bp.id,
    v_bp.country_code
  )
  RETURNING id INTO v_post_id;

  UPDATE public.business_page_schedule_events
  SET published_post_id = v_post_id,
      updated_at = now()
  WHERE id = v_ev.id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', v_post_id,
    'url', v_url
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.publish_business_page_event_to_feed(uuid, text, text) TO authenticated;

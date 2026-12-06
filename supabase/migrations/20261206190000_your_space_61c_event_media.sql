-- Package 6.1C: Event Photo & Video Media Support
-- 1. Expand business-assets bucket MIME types & size limit (100 MB) to support event videos cleanly
-- 2. Add video_url column to business_page_schedule_events
-- 3. Update upsert_business_page_schedule_event so image_url and video_url save and clear cleanly

UPDATE storage.buckets
SET
  file_size_limit = 104857600,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
WHERE id = 'business-assets';

ALTER TABLE public.business_page_schedule_events
  ADD COLUMN IF NOT EXISTS video_url text;

CREATE OR REPLACE FUNCTION public.upsert_business_page_schedule_event(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_starts_raw text := NULLIF(btrim(COALESCE(p_payload->>'starts_at', '')), '');
  v_ends_raw text := NULLIF(btrim(COALESCE(p_payload->>'ends_at', '')), '');
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_saved public.business_page_schedule_events%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_page_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page');
  END IF;
  IF NOT (
    public.business_page_can_manage(p_page_id, v_uid, 'edit')
    OR public.business_page_can_manage(p_page_id, v_uid, 'publish')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event_title');
  END IF;
  IF v_starts_raw IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'starts_at_required');
  END IF;

  v_starts_at := v_starts_raw::timestamptz;
  IF v_ends_raw IS NOT NULL THEN
    v_ends_at := v_ends_raw::timestamptz;
    IF v_ends_at < v_starts_at THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_event_range');
    END IF;
  END IF;

  IF v_event_id IS NOT NULL THEN
    UPDATE public.business_page_schedule_events SET
      title = v_title,
      description = NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
      starts_at = v_starts_at,
      ends_at = v_ends_at,
      location_note = NULLIF(btrim(COALESCE(p_payload->>'location_note', '')), ''),
      action_url = NULLIF(btrim(COALESCE(p_payload->>'action_url', '')), ''),
      image_url = CASE
        WHEN p_payload ? 'image_url' THEN NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), '')
        ELSE image_url
      END,
      video_url = CASE
        WHEN p_payload ? 'video_url' THEN NULLIF(btrim(COALESCE(p_payload->>'video_url', '')), '')
        ELSE video_url
      END,
      updated_at = now()
    WHERE id = v_event_id AND page_id = p_page_id
    RETURNING * INTO v_saved;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_schedule_events (
      page_id, title, description, starts_at, ends_at, location_note, action_url, image_url, video_url, created_by
    )
    VALUES (
      p_page_id,
      v_title,
      NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
      v_starts_at,
      v_ends_at,
      NULLIF(btrim(COALESCE(p_payload->>'location_note', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'action_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'video_url', '')), ''),
      v_uid
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'event', to_jsonb(v_saved));
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_business_page_schedule_event(uuid, jsonb) TO authenticated;

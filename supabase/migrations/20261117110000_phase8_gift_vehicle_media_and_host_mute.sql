-- Phase 8: Surface-level Host Mute for Gift & Vehicle Audio (Rooms & Broadcasts)

BEGIN;

CREATE TABLE IF NOT EXISTS public.surface_gift_audio_settings (
  surface text NOT NULL CHECK (surface IN ('room', 'broadcast')),
  context_id uuid NOT NULL,
  host_muted boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (surface, context_id)
);

ALTER TABLE public.surface_gift_audio_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.surface_gift_audio_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.surface_gift_audio_settings TO authenticated;
GRANT ALL ON TABLE public.surface_gift_audio_settings TO service_role;

DROP POLICY IF EXISTS surface_gift_audio_settings_select_authenticated ON public.surface_gift_audio_settings;
CREATE POLICY surface_gift_audio_settings_select_authenticated
  ON public.surface_gift_audio_settings
  FOR SELECT
  TO authenticated
  USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'surface_gift_audio_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.surface_gift_audio_settings;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.get_surface_gift_audio_muted(
  p_surface text,
  p_context_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_muted boolean;
BEGIN
  IF p_surface IS NULL OR p_surface NOT IN ('room', 'broadcast') THEN
    RAISE EXCEPTION 'invalid_gift_audio_surface' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_muted
  INTO v_muted
  FROM public.surface_gift_audio_settings s
  WHERE s.surface = p_surface
    AND s.context_id = p_context_id;

  RETURN jsonb_build_object('host_muted', COALESCE(v_muted, false));
END;
$$;

REVOKE ALL ON FUNCTION public.get_surface_gift_audio_muted(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_surface_gift_audio_muted(text, uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.set_surface_gift_audio_muted(
  p_surface text,
  p_context_id uuid,
  p_muted boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_host boolean := false;
  v_muted boolean := COALESCE(p_muted, false);
BEGIN
  IF p_surface IS NULL OR p_surface NOT IN ('room', 'broadcast') THEN
    RAISE EXCEPTION 'invalid_gift_audio_surface' USING ERRCODE = '22023';
  END IF;

  IF v_uid IS NULL OR p_context_id IS NULL THEN
    RAISE EXCEPTION 'only_host_can_toggle_gift_audio' USING ERRCODE = '42501';
  END IF;

  IF p_surface = 'room' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.live_rooms r
      WHERE r.id = p_context_id
        AND r.owner_user_id = v_uid
    )
    INTO v_is_host;
  ELSIF p_surface = 'broadcast' THEN
    SELECT EXISTS (
      SELECT 1
      FROM famo_private.broadcasts b
      WHERE b.id = p_context_id
        AND b.host_id = v_uid
    )
    INTO v_is_host;
  END IF;

  IF NOT COALESCE(v_is_host, false) THEN
    RAISE EXCEPTION 'only_host_can_toggle_gift_audio' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.surface_gift_audio_settings (
    surface,
    context_id,
    host_muted,
    updated_by,
    updated_at
  )
  VALUES (
    p_surface,
    p_context_id,
    v_muted,
    v_uid,
    now()
  )
  ON CONFLICT (surface, context_id) DO UPDATE SET
    host_muted = EXCLUDED.host_muted,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object(
    'success', true,
    'surface', p_surface,
    'context_id', p_context_id,
    'host_muted', v_muted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_surface_gift_audio_muted(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_surface_gift_audio_muted(text, uuid, boolean) TO authenticated;

COMMIT;

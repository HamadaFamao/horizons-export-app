-- =============================================================================
-- Migration: 20270102050000_creator_events_showcase_and_review.sql
-- Purpose: FAMO Events Hub (/events), Creator Event Studio (templates + custom
--          artwork upload), Coin escrow & Admin-gifted passes (ZERO public
--          distinction between gifted and paid events), mandatory review with
--          HQ -> Regional Division / Staff routing, live notifications, and
--          regional division permissions (`can_review_events`).
-- Language rule: Canonical English in ALL SQL notifications and wallet events.
-- Notifications rule: Always use type = 'system_notice'.
-- Profiles rule: Uses verified, isadmin, admin_role, staff_role.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Public Storage Bucket: event-media
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'event-media',
  'event-media',
  true,
  8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS event_media_public_read ON storage.objects;
CREATE POLICY event_media_public_read ON storage.objects
  FOR SELECT
  USING (bucket_id = 'event-media');

DROP POLICY IF EXISTS event_media_auth_insert ON storage.objects;
CREATE POLICY event_media_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'event-media'
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS event_media_auth_update ON storage.objects;
CREATE POLICY event_media_auth_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'event-media'
    AND split_part(name, '/', 1) = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'event-media'
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS event_media_auth_delete ON storage.objects;
CREATE POLICY event_media_auth_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'event-media'
    AND split_part(name, '/', 1) = auth.uid()::text
  );

-- -----------------------------------------------------------------------------
-- 2. Extend Regional Division Staff Permissions with `can_review_events`
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.sanitize_division_permissions(p_perms jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT jsonb_build_object(
    'can_view_analytics', COALESCE((p_perms->>'can_view_analytics')::boolean, false),
    'can_recruit_partners', COALESCE((p_perms->>'can_recruit_partners')::boolean, false),
    'can_review_withdrawals', COALESCE((p_perms->>'can_review_withdrawals')::boolean, false),
    'can_moderate_temp_ban', COALESCE((p_perms->>'can_moderate_temp_ban')::boolean, false),
    'can_view_earnings', COALESCE((p_perms->>'can_view_earnings')::boolean, false),
    'can_review_events', COALESCE((p_perms->>'can_review_events')::boolean, false)
  );
$function$;

-- -----------------------------------------------------------------------------
-- 3. Tables & Indexes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creator_event_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  card_daily_coins integer NOT NULL DEFAULT 500 CHECK (card_daily_coins >= 0),
  card_strip_daily_coins integer NOT NULL DEFAULT 1500 CHECK (card_strip_daily_coins >= 0),
  hero_banner_daily_coins integer NOT NULL DEFAULT 2500 CHECK (hero_banner_daily_coins >= 0),
  allowed_durations integer[] NOT NULL DEFAULT ARRAY[1, 3, 7],
  max_strip_cards integer NOT NULL DEFAULT 6 CHECK (max_strip_cards BETWEEN 2 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.creator_event_settings (id, card_daily_coins, card_strip_daily_coins, hero_banner_daily_coins, allowed_durations, max_strip_cards)
VALUES (1, 500, 1500, 2500, ARRAY[1, 3, 7], 6)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.creator_event_gift_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  display_format text NOT NULL CHECK (display_format IN ('card', 'card_strip', 'hero_banner')),
  duration_days integer NOT NULL DEFAULT 3 CHECK (duration_days BETWEEN 1 AND 30),
  reason text,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'used', 'revoked', 'expired')),
  used_event_id uuid,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.creator_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_format text NOT NULL CHECK (display_format IN ('hero_banner', 'card_strip', 'card')),
  event_category text NOT NULL CHECK (event_category IN ('voice_room', 'live_stream', 'video_episode')),
  design_mode text NOT NULL CHECK (design_mode IN ('template', 'custom_upload')),
  template_id text,
  show_text_overlay boolean NOT NULL DEFAULT true,
  title text NOT NULL,
  subtitle text,
  description text,
  cover_image_url text,
  guest_avatar_url text,
  guest_name text,
  strip_cards jsonb NOT NULL DEFAULT '[]'::jsonb,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  duration_days integer NOT NULL DEFAULT 1 CHECK (duration_days BETWEEN 1 AND 30),
  published_until timestamptz,
  target_type text NOT NULL DEFAULT 'profile' CHECK (target_type IN ('voice_room', 'live_stream', 'post', 'business_page', 'external_url', 'profile')),
  target_room_id uuid,
  target_broadcast_id uuid,
  target_post_id bigint,
  target_url text,
  event_language text NOT NULL DEFAULT 'en',
  region_country text,
  funding_source text NOT NULL CHECK (funding_source IN ('coins', 'admin_gift', 'admin_official')),
  gift_pass_id uuid REFERENCES public.creator_event_gift_passes(id) ON DELETE SET NULL,
  daily_rate_coins integer NOT NULL DEFAULT 0,
  total_cost_coins integer NOT NULL DEFAULT 0,
  escrow_status text NOT NULL DEFAULT 'none' CHECK (escrow_status IN ('none', 'held', 'settled', 'refunded')),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'live_now', 'rejected', 'ended', 'cancelled')),
  assigned_division_id uuid REFERENCES public.regional_divisions(id) ON DELETE SET NULL,
  assigned_staff_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz,
  assignment_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by_role text,
  reviewed_at timestamptz,
  review_note text,
  went_live_at timestamptz,
  live_notified_at timestamptz,
  reminder_count integer NOT NULL DEFAULT 0,
  view_count integer NOT NULL DEFAULT 0,
  click_count integer NOT NULL DEFAULT 0,
  sort_boost integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_event_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.creator_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notified_live boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_events_feed
  ON public.creator_events (status, display_format, starts_at);

CREATE INDEX IF NOT EXISTS idx_creator_events_division_status
  ON public.creator_events (assigned_division_id, status);

CREATE INDEX IF NOT EXISTS idx_creator_events_staff_status
  ON public.creator_events (assigned_staff_id, status);

CREATE INDEX IF NOT EXISTS idx_creator_events_creator_created
  ON public.creator_events (creator_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_creator_event_gift_passes_recipient
  ON public.creator_event_gift_passes (recipient_user_id, status);

-- Enable RLS on all 4 tables (all mutations and sensitive reads go through SECURITY DEFINER RPCs)
ALTER TABLE public.creator_event_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_event_gift_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_event_reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS creator_event_settings_read ON public.creator_event_settings;
CREATE POLICY creator_event_settings_read ON public.creator_event_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS creator_event_gift_passes_own_read ON public.creator_event_gift_passes;
CREATE POLICY creator_event_gift_passes_own_read ON public.creator_event_gift_passes
  FOR SELECT TO authenticated
  USING (recipient_user_id = auth.uid());

DROP POLICY IF EXISTS creator_events_public_read ON public.creator_events;
CREATE POLICY creator_events_public_read ON public.creator_events
  FOR SELECT TO anon, authenticated
  USING (
    status IN ('approved', 'live_now')
    OR creator_user_id = auth.uid()
    OR assigned_staff_id = auth.uid()
  );

DROP POLICY IF EXISTS creator_event_reminders_own_read ON public.creator_event_reminders;
CREATE POLICY creator_event_reminders_own_read ON public.creator_event_reminders
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4. Private Helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.is_events_hq_reviewer(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_user_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = p_user_id
        AND (
          COALESCE(p.isadmin, false) = true
          OR p.admin_role = 'manager'
          OR p.staff_role IN ('manager', 'super_admin')
        )
    )
    OR public.has_staff_permission(p_user_id, 'can_manage_banners')
    OR public.has_staff_permission(p_user_id, 'can_manage_ads_verification')
    OR public.has_staff_permission(p_user_id, 'can_manage_rewards')
  END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.creator_event_daily_rate(p_format text)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE p_format
    WHEN 'card' THEN COALESCE((SELECT card_daily_coins FROM public.creator_event_settings WHERE id = 1), 500)
    WHEN 'card_strip' THEN COALESCE((SELECT card_strip_daily_coins FROM public.creator_event_settings WHERE id = 1), 1500)
    WHEN 'hero_banner' THEN COALESCE((SELECT hero_banner_daily_coins FROM public.creator_event_settings WHERE id = 1), 2500)
    ELSE 500
  END;
$function$;

-- -----------------------------------------------------------------------------
-- 5. Public Feed RPC (ZERO funding_source / gift_pass_id / escrow leakage!)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_creator_events_public_feed(text, boolean, text);
CREATE OR REPLACE FUNCTION public.get_creator_events_public_feed(
  p_category text DEFAULT 'all',
  p_only_reminded boolean DEFAULT false,
  p_search text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cat text := lower(btrim(COALESCE(p_category, 'all')));
  v_q text := NULLIF(lower(btrim(COALESCE(p_search, ''))), '');
  v_settings jsonb;
  v_hero jsonb := '[]'::jsonb;
  v_strips jsonb := '[]'::jsonb;
  v_cards jsonb := '[]'::jsonb;
  v_soon jsonb := '[]'::jsonb;
  v_counts jsonb;
BEGIN
  SELECT jsonb_build_object(
    'card_daily_coins', s.card_daily_coins,
    'card_strip_daily_coins', s.card_strip_daily_coins,
    'hero_banner_daily_coins', s.hero_banner_daily_coins,
    'allowed_durations', s.allowed_durations,
    'max_strip_cards', s.max_strip_cards
  )
  INTO v_settings
  FROM public.creator_event_settings s
  WHERE s.id = 1;

  v_settings := COALESCE(
    v_settings,
    jsonb_build_object(
      'card_daily_coins', 500,
      'card_strip_daily_coins', 1500,
      'hero_banner_daily_coins', 2500,
      'allowed_durations', ARRAY[1, 3, 7],
      'max_strip_cards', 6
    )
  );

  -- Counts across all active published events (NO gifted/funding count!)
  SELECT jsonb_build_object(
    'all', COUNT(*),
    'voice_room', COUNT(*) FILTER (WHERE e.event_category = 'voice_room'),
    'live_stream', COUNT(*) FILTER (WHERE e.event_category = 'live_stream'),
    'video_episode', COUNT(*) FILTER (WHERE e.event_category = 'video_episode'),
    'starting_soon', COUNT(*) FILTER (
      WHERE e.status = 'live_now'
         OR (e.starts_at >= now() - interval '30 minutes' AND e.starts_at <= now() + interval '24 hours')
    ),
    'reminded', CASE
      WHEN v_uid IS NULL THEN 0
      ELSE COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM public.creator_event_reminders r
          WHERE r.event_id = e.id AND r.user_id = v_uid
        )
      )
    END
  )
  INTO v_counts
  FROM public.creator_events e
  WHERE e.status IN ('approved', 'live_now')
    AND COALESCE(e.published_until, e.starts_at + interval '24 hours') >= now();

  -- Build filtered public records WITHOUT funding_source / gift_pass_id / total_cost_coins / escrow_status
  WITH base AS (
    SELECT
      jsonb_build_object(
        'id', e.id,
        'creator_user_id', e.creator_user_id,
        'display_format', e.display_format,
        'event_category', e.event_category,
        'design_mode', e.design_mode,
        'template_id', e.template_id,
        'show_text_overlay', e.show_text_overlay,
        'title', e.title,
        'subtitle', e.subtitle,
        'description', e.description,
        'cover_image_url', e.cover_image_url,
        'guest_avatar_url', e.guest_avatar_url,
        'guest_name', e.guest_name,
        'strip_cards', COALESCE(e.strip_cards, '[]'::jsonb),
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'duration_days', e.duration_days,
        'published_until', e.published_until,
        'target_type', e.target_type,
        'target_room_id', e.target_room_id,
        'target_broadcast_id', e.target_broadcast_id,
        'target_post_id', e.target_post_id,
        'target_url', e.target_url,
        'event_language', e.event_language,
        'region_country', e.region_country,
        'status', e.status,
        'went_live_at', e.went_live_at,
        'reminder_count', e.reminder_count,
        'created_at', e.created_at,
        'is_owner', (v_uid IS NOT NULL AND e.creator_user_id = v_uid),
        'is_reminded', (
          v_uid IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.creator_event_reminders r
            WHERE r.event_id = e.id AND r.user_id = v_uid
          )
        ),
        'creator', jsonb_build_object(
          'id', p.id,
          'profile_id', p.profile_id,
          'name', COALESCE(p.name, 'FAMO Creator'),
          'avatar_url', p.avatar_url,
          'verified', COALESCE(p.verified, false)
        )
      ) AS payload,
      e.display_format,
      e.status,
      e.sort_boost,
      e.starts_at
    FROM public.creator_events e
    LEFT JOIN public.profiles p ON p.id = e.creator_user_id
    WHERE e.status IN ('approved', 'live_now')
      AND COALESCE(e.published_until, e.starts_at + interval '24 hours') >= now()
      AND (
        v_cat = 'all'
        OR (v_cat IN ('voice_room', 'live_stream', 'video_episode') AND e.event_category = v_cat)
        OR (v_cat = 'starting_soon' AND (
              e.status = 'live_now'
              OR (e.starts_at >= now() - interval '30 minutes' AND e.starts_at <= now() + interval '24 hours')
           ))
      )
      AND (
        NOT COALESCE(p_only_reminded, false)
        OR (
          v_uid IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.creator_event_reminders r
            WHERE r.event_id = e.id AND r.user_id = v_uid
          )
        )
      )
      AND (
        v_q IS NULL
        OR lower(COALESCE(e.title, '')) LIKE '%' || v_q || '%'
        OR lower(COALESCE(e.subtitle, '')) LIKE '%' || v_q || '%'
        OR lower(COALESCE(e.description, '')) LIKE '%' || v_q || '%'
        OR lower(COALESCE(e.guest_name, '')) LIKE '%' || v_q || '%'
        OR lower(COALESCE(p.name, '')) LIKE '%' || v_q || '%'
        OR COALESCE(p.profile_id::text, '') LIKE '%' || v_q || '%'
      )
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, b.sort_boost DESC, b.starts_at ASC)
      FROM base b WHERE b.display_format = 'hero_banner'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, b.sort_boost DESC, b.starts_at ASC)
      FROM base b WHERE b.display_format = 'card_strip'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, b.sort_boost DESC, b.starts_at ASC)
      FROM base b WHERE b.display_format = 'card'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, b.starts_at ASC)
      FROM base b
      WHERE b.status = 'live_now'
         OR (b.starts_at >= now() - interval '30 minutes' AND b.starts_at <= now() + interval '24 hours')
    ), '[]'::jsonb)
  INTO v_hero, v_strips, v_cards, v_soon;

  RETURN jsonb_build_object(
    'success', true,
    'server_now', now(),
    'settings', v_settings,
    'hero_banners', v_hero,
    'card_strips', v_strips,
    'event_cards', v_cards,
    'happening_soon', v_soon,
    'counts', v_counts
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_creator_events_public_feed(text, boolean, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Private Creator Studio RPC
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_my_creator_events_studio();
CREATE OR REPLACE FUNCTION public.get_my_creator_events_studio()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_settings jsonb;
  v_coins integer := 0;
  v_passes jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
  v_rooms jsonb := '[]'::jsonb;
  v_posts jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT jsonb_build_object(
    'card_daily_coins', s.card_daily_coins,
    'card_strip_daily_coins', s.card_strip_daily_coins,
    'hero_banner_daily_coins', s.hero_banner_daily_coins,
    'allowed_durations', s.allowed_durations,
    'max_strip_cards', s.max_strip_cards
  )
  INTO v_settings
  FROM public.creator_event_settings s
  WHERE s.id = 1;

  SELECT COALESCE(w.coins, 0) INTO v_coins
  FROM public.wallets w
  WHERE w.user_id = v_uid;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', g.id,
      'display_format', g.display_format,
      'duration_days', g.duration_days,
      'reason', g.reason,
      'status', g.status,
      'expires_at', g.expires_at,
      'created_at', g.created_at
    ) ORDER BY g.created_at DESC
  ), '[]'::jsonb)
  INTO v_passes
  FROM public.creator_event_gift_passes g
  WHERE g.recipient_user_id = v_uid
    AND g.status = 'available'
    AND (g.expires_at IS NULL OR g.expires_at > now());

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'display_format', e.display_format,
      'event_category', e.event_category,
      'design_mode', e.design_mode,
      'template_id', e.template_id,
      'show_text_overlay', e.show_text_overlay,
      'title', e.title,
      'subtitle', e.subtitle,
      'description', e.description,
      'cover_image_url', e.cover_image_url,
      'guest_avatar_url', e.guest_avatar_url,
      'guest_name', e.guest_name,
      'strip_cards', COALESCE(e.strip_cards, '[]'::jsonb),
      'starts_at', e.starts_at,
      'ends_at', e.ends_at,
      'duration_days', e.duration_days,
      'published_until', e.published_until,
      'target_type', e.target_type,
      'target_room_id', e.target_room_id,
      'target_broadcast_id', e.target_broadcast_id,
      'target_post_id', e.target_post_id,
      'target_url', e.target_url,
      'event_language', e.event_language,
      'region_country', e.region_country,
      'funding_source', e.funding_source,
      'total_cost_coins', e.total_cost_coins,
      'escrow_status', e.escrow_status,
      'status', e.status,
      'assigned_division_id', e.assigned_division_id,
      'assigned_division_name', d.name,
      'review_note', e.review_note,
      'reviewed_at', e.reviewed_at,
      'reminder_count', e.reminder_count,
      'went_live_at', e.went_live_at,
      'created_at', e.created_at
    ) ORDER BY e.created_at DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.creator_events e
  LEFT JOIN public.regional_divisions d ON d.id = e.assigned_division_id
  WHERE e.creator_user_id = v_uid;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'title', r.title,
      'public_room_id', r.public_room_id,
      'avatar_url', r.avatar_url
    ) ORDER BY r.title ASC
  ), '[]'::jsonb)
  INTO v_rooms
  FROM public.live_rooms r
  WHERE r.owner_user_id = v_uid
    AND COALESCE(r.is_active, true) = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', po.id,
      'caption', left(COALESCE(po.caption, ''), 80),
      'media_url', po.media_url
    ) ORDER BY po.id DESC
  ), '[]'::jsonb)
  INTO v_posts
  FROM (
    SELECT id, caption, media_url
    FROM public.posts
    WHERE user_id = v_uid
      AND COALESCE(is_active, true) = true
    ORDER BY id DESC
    LIMIT 15
  ) po;

  RETURN jsonb_build_object(
    'success', true,
    'settings', v_settings,
    'coin_balance', COALESCE(v_coins, 0),
    'available_passes', v_passes,
    'my_events', v_events,
    'my_rooms', v_rooms,
    'my_posts', v_posts
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_creator_events_studio() TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Submit Creator Event (ALL creator events enter pending_review!)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.submit_creator_event(jsonb);
CREATE OR REPLACE FUNCTION public.submit_creator_event(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_format text := lower(btrim(COALESCE(p_payload->>'display_format', 'card')));
  v_category text := lower(btrim(COALESCE(p_payload->>'event_category', 'voice_room')));
  v_design_mode text := lower(btrim(COALESCE(p_payload->>'design_mode', 'template')));
  v_template_id text := NULLIF(btrim(COALESCE(p_payload->>'template_id', '')), '');
  v_show_overlay boolean := COALESCE((p_payload->>'show_text_overlay')::boolean, true);
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_subtitle text := NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), '');
  v_description text := NULLIF(btrim(COALESCE(p_payload->>'description', '')), '');
  v_cover_url text := NULLIF(btrim(COALESCE(p_payload->>'cover_image_url', '')), '');
  v_guest_avatar text := NULLIF(btrim(COALESCE(p_payload->>'guest_avatar_url', '')), '');
  v_guest_name text := NULLIF(btrim(COALESCE(p_payload->>'guest_name', '')), '');
  v_strip_cards jsonb := COALESCE(p_payload->'strip_cards', '[]'::jsonb);
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_duration integer := COALESCE((p_payload->>'duration_days')::integer, 1);
  v_target_type text := lower(btrim(COALESCE(p_payload->>'target_type', 'profile')));
  v_target_room_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid;
  v_target_broadcast_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid;
  v_target_post_id bigint := NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint;
  v_target_url text := NULLIF(btrim(COALESCE(p_payload->>'target_url', '')), '');
  v_language text := lower(left(COALESCE(NULLIF(btrim(COALESCE(p_payload->>'event_language', '')), ''), 'en'), 10));
  v_country text := NULLIF(upper(left(btrim(COALESCE(p_payload->>'region_country', '')), 2)), '');
  v_gift_pass_id uuid := NULLIF(btrim(COALESCE(p_payload->>'gift_pass_id', '')), '')::uuid;
  v_pass public.creator_event_gift_passes%rowtype;
  v_funding text := 'coins';
  v_daily_rate integer := 0;
  v_total integer := 0;
  v_escrow text := 'none';
  v_wallet public.wallets%rowtype;
  v_division_id uuid := NULL;
  v_director_id uuid := NULL;
  v_event_id uuid;
  v_creator_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_title');
  END IF;

  IF v_category NOT IN ('voice_room', 'live_stream', 'video_episode') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  IF v_design_mode NOT IN ('template', 'custom_upload') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_design_mode');
  END IF;

  IF v_target_type NOT IN ('voice_room', 'live_stream', 'post', 'business_page', 'external_url', 'profile') THEN
    v_target_type := 'profile';
  END IF;

  IF v_design_mode = 'custom_upload' AND v_cover_url IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'artwork_required');
  END IF;

  BEGIN
    v_starts_at := (p_payload->>'starts_at')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    v_starts_at := NULL;
  END;

  IF v_starts_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_start_time');
  END IF;

  IF NULLIF(btrim(COALESCE(p_payload->>'ends_at', '')), '') IS NOT NULL THEN
    BEGIN
      v_ends_at := (p_payload->>'ends_at')::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      v_ends_at := NULL;
    END;
  END IF;

  -- Gift pass or Coin payment
  IF v_gift_pass_id IS NOT NULL THEN
    SELECT * INTO v_pass
    FROM public.creator_event_gift_passes
    WHERE id = v_gift_pass_id
    FOR UPDATE;

    IF NOT FOUND OR v_pass.recipient_user_id <> v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_gift_pass');
    END IF;
    IF v_pass.status <> 'available' OR (v_pass.expires_at IS NOT NULL AND v_pass.expires_at <= now()) THEN
      RETURN jsonb_build_object('success', false, 'error', 'gift_pass_unavailable');
    END IF;

    v_format := v_pass.display_format;
    v_duration := v_pass.duration_days;
    v_funding := 'admin_gift';
    v_daily_rate := 0;
    v_total := 0;
    v_escrow := 'none';
  ELSE
    IF v_format NOT IN ('card', 'card_strip', 'hero_banner') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_display_format');
    END IF;
    IF v_duration < 1 OR v_duration > 30 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_duration');
    END IF;

    v_daily_rate := famo_private.creator_event_daily_rate(v_format);
    v_total := GREATEST(0, v_daily_rate * v_duration);
    v_funding := 'coins';

    IF v_total > 0 THEN
      PERFORM public.ensure_wallet(v_uid);
      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF COALESCE(v_wallet.coins, 0) < v_total THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'insufficient_coins',
          'required_coins', v_total,
          'available_coins', COALESCE(v_wallet.coins, 0)
        );
      END IF;

      UPDATE public.wallets
      SET coins = coins - v_total, updated_at = now()
      WHERE user_id = v_uid;

      v_escrow := 'held';
    END IF;
  END IF;

  IF v_format = 'card_strip' THEN
    IF jsonb_typeof(v_strip_cards) <> 'array' OR jsonb_array_length(v_strip_cards) < 2 OR jsonb_array_length(v_strip_cards) > 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'strip_requires_2_to_6_cards');
    END IF;
  ELSE
    v_strip_cards := '[]'::jsonb;
  END IF;

  -- Auto-route to Regional Division (creator's agency division first, else country match)
  SELECT a.division_id INTO v_division_id
  FROM public.agencies a
  WHERE a.owner_user_id = v_uid
    AND COALESCE(a.is_active, true) = true
    AND a.division_id IS NOT NULL
  LIMIT 1;

  IF v_division_id IS NULL THEN
    SELECT a.division_id INTO v_division_id
    FROM public.agency_memberships m
    JOIN public.agencies a ON a.id = m.agency_id
    WHERE m.user_id = v_uid
      AND m.left_at IS NULL
      AND COALESCE(a.is_active, true) = true
      AND a.division_id IS NOT NULL
    LIMIT 1;
  END IF;

  IF v_division_id IS NULL AND v_country IS NOT NULL THEN
    SELECT d.id INTO v_division_id
    FROM public.regional_divisions d
    WHERE d.is_active = true
      AND v_country = ANY(d.country_codes)
    ORDER BY d.created_at ASC
    LIMIT 1;
  END IF;

  INSERT INTO public.creator_events (
    creator_user_id, display_format, event_category, design_mode, template_id,
    show_text_overlay, title, subtitle, description, cover_image_url,
    guest_avatar_url, guest_name, strip_cards, starts_at, ends_at,
    duration_days, target_type, target_room_id, target_broadcast_id,
    target_post_id, target_url, event_language, region_country,
    funding_source, gift_pass_id, daily_rate_coins, total_cost_coins,
    escrow_status, status, assigned_division_id, assigned_at
  )
  VALUES (
    v_uid, v_format, v_category, v_design_mode, v_template_id,
    v_show_overlay, v_title, v_subtitle, v_description, v_cover_url,
    v_guest_avatar, v_guest_name, v_strip_cards, v_starts_at, v_ends_at,
    v_duration, v_target_type, v_target_room_id, v_target_broadcast_id,
    v_target_post_id, v_target_url, v_language, v_country,
    v_funding, v_gift_pass_id, v_daily_rate, v_total,
    v_escrow, 'pending_review', v_division_id,
    CASE WHEN v_division_id IS NOT NULL THEN now() ELSE NULL END
  )
  RETURNING id INTO v_event_id;

  IF v_gift_pass_id IS NOT NULL THEN
    UPDATE public.creator_event_gift_passes
    SET status = 'used', used_event_id = v_event_id, used_at = now()
    WHERE id = v_gift_pass_id;
  ELSIF v_total > 0 THEN
    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_uid,
      'creator_event_escrow',
      -v_total,
      'Creator event review escrow: ' || left(v_title, 60),
      jsonb_build_object(
        'event_id', v_event_id,
        'display_format', v_format,
        'duration_days', v_duration,
        'daily_rate_coins', v_daily_rate
      )
    );
  END IF;

  -- Notify assigned Regional Division director
  IF v_division_id IS NOT NULL THEN
    SELECT name INTO v_creator_name FROM public.profiles WHERE id = v_uid;
    SELECT director_user_id INTO v_director_id FROM public.regional_divisions WHERE id = v_division_id;
    IF v_director_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_director_id,
        v_uid,
        'system_notice',
        'creator_event_review',
        format(
          'New creator event pending review: "%s" by %s (%s). Open your Regional Division Portal to approve or reject.',
          left(v_title, 80),
          COALESCE(v_creator_name, 'Creator'),
          v_format
        ),
        false
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event_id,
    'status', 'pending_review',
    'total_cost_coins', v_total,
    'assigned_division_id', v_division_id
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_creator_event(jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Remind Me Toggle, Go Live Notification & Cancel Pending Event
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.toggle_creator_event_reminder(uuid);
CREATE OR REPLACE FUNCTION public.toggle_creator_event_reminder(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reminded boolean;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.creator_events
    WHERE id = p_event_id AND status IN ('approved', 'live_now')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_available');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.creator_event_reminders
    WHERE event_id = p_event_id AND user_id = v_uid
  ) THEN
    DELETE FROM public.creator_event_reminders
    WHERE event_id = p_event_id AND user_id = v_uid;
    v_reminded := false;
  ELSE
    INSERT INTO public.creator_event_reminders (event_id, user_id)
    VALUES (p_event_id, v_uid)
    ON CONFLICT (event_id, user_id) DO NOTHING;
    v_reminded := true;
  END IF;

  SELECT COUNT(*)::integer INTO v_count
  FROM public.creator_event_reminders
  WHERE event_id = p_event_id;

  UPDATE public.creator_events
  SET reminder_count = v_count, updated_at = now()
  WHERE id = p_event_id;

  RETURN jsonb_build_object('success', true, 'reminded', v_reminded, 'reminder_count', v_count);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.toggle_creator_event_reminder(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.creator_mark_event_live(uuid);
CREATE OR REPLACE FUNCTION public.creator_mark_event_live(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.creator_events%rowtype;
  v_notified integer := 0;
  v_creator_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_ev FROM public.creator_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  IF v_ev.creator_user_id <> v_uid AND NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_ev.status NOT IN ('approved', 'live_now') THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_approved');
  END IF;

  SELECT name INTO v_creator_name FROM public.profiles WHERE id = v_ev.creator_user_id;

  UPDATE public.creator_events
  SET
    status = 'live_now',
    went_live_at = COALESCE(went_live_at, now()),
    live_notified_at = now(),
    updated_at = now()
  WHERE id = p_event_id;

  WITH to_notify AS (
    UPDATE public.creator_event_reminders
    SET notified_live = true
    WHERE event_id = p_event_id
      AND notified_live = false
      AND user_id <> v_ev.creator_user_id
    RETURNING user_id
  )
  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  SELECT
    tn.user_id,
    v_ev.creator_user_id,
    'system_notice',
    'creator_event_live',
    format('Event is LIVE now: "%s" by %s. Open Events Hub to join!', left(v_ev.title, 80), COALESCE(v_creator_name, 'Creator')),
    false
  FROM to_notify tn;

  GET DIAGNOSTICS v_notified = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'status', 'live_now', 'notified_count', v_notified);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.creator_mark_event_live(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.creator_cancel_pending_event(uuid);
CREATE OR REPLACE FUNCTION public.creator_cancel_pending_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.creator_events%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_ev FROM public.creator_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.creator_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  IF v_ev.status <> 'pending_review' THEN
    RETURN jsonb_build_object('success', false, 'error', 'only_pending_can_cancel');
  END IF;

  IF v_ev.escrow_status = 'held' AND v_ev.total_cost_coins > 0 THEN
    PERFORM public.ensure_wallet(v_uid);
    UPDATE public.wallets
    SET coins = coins + v_ev.total_cost_coins, updated_at = now()
    WHERE user_id = v_uid;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      v_uid,
      'creator_event_refund',
      v_ev.total_cost_coins,
      'Refund for cancelled pending event: ' || left(v_ev.title, 60),
      jsonb_build_object('event_id', v_ev.id, 'reason', 'creator_cancelled')
    );
  END IF;

  IF v_ev.gift_pass_id IS NOT NULL THEN
    UPDATE public.creator_event_gift_passes
    SET status = 'available', used_event_id = NULL, used_at = NULL
    WHERE id = v_ev.gift_pass_id AND status = 'used';
  END IF;

  UPDATE public.creator_events
  SET
    status = 'cancelled',
    escrow_status = CASE WHEN v_ev.escrow_status = 'held' THEN 'refunded' ELSE v_ev.escrow_status END,
    updated_at = now()
  WHERE id = p_event_id;

  RETURN jsonb_build_object('success', true, 'refunded_coins', CASE WHEN v_ev.escrow_status = 'held' THEN v_ev.total_cost_coins ELSE 0 END);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.creator_cancel_pending_event(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 9. HQ Admin & Assigned Staff Review Queue + Routing + Official Events + Passes
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_creator_events_queue(text, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.admin_list_creator_events_queue(
  p_status text DEFAULT 'all',
  p_division_id uuid DEFAULT NULL,
  p_staff_id uuid DEFAULT NULL,
  p_language text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_hq boolean := famo_private.is_events_hq_reviewer(v_uid);
  v_status text := lower(btrim(COALESCE(p_status, 'all')));
  v_lang text := NULLIF(lower(btrim(COALESCE(p_language, ''))), '');
  v_events jsonb := '[]'::jsonb;
  v_counts jsonb;
  v_divisions jsonb := '[]'::jsonb;
  v_staff jsonb := '[]'::jsonb;
  v_settings jsonb;
  v_passes jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT v_is_hq AND NOT EXISTS (
    SELECT 1 FROM public.creator_events WHERE assigned_staff_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT jsonb_build_object(
    'pending_review', COUNT(*) FILTER (WHERE status = 'pending_review'),
    'approved', COUNT(*) FILTER (WHERE status = 'approved'),
    'live_now', COUNT(*) FILTER (WHERE status = 'live_now'),
    'rejected', COUNT(*) FILTER (WHERE status = 'rejected'),
    'cancelled', COUNT(*) FILTER (WHERE status = 'cancelled'),
    'all', COUNT(*)
  )
  INTO v_counts
  FROM public.creator_events
  WHERE v_is_hq OR assigned_staff_id = v_uid;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'creator_user_id', e.creator_user_id,
      'display_format', e.display_format,
      'event_category', e.event_category,
      'design_mode', e.design_mode,
      'template_id', e.template_id,
      'show_text_overlay', e.show_text_overlay,
      'title', e.title,
      'subtitle', e.subtitle,
      'description', e.description,
      'cover_image_url', e.cover_image_url,
      'guest_avatar_url', e.guest_avatar_url,
      'guest_name', e.guest_name,
      'strip_cards', COALESCE(e.strip_cards, '[]'::jsonb),
      'starts_at', e.starts_at,
      'ends_at', e.ends_at,
      'duration_days', e.duration_days,
      'published_until', e.published_until,
      'target_type', e.target_type,
      'target_room_id', e.target_room_id,
      'target_broadcast_id', e.target_broadcast_id,
      'target_post_id', e.target_post_id,
      'target_url', e.target_url,
      'event_language', e.event_language,
      'region_country', e.region_country,
      'funding_source', e.funding_source,
      'gift_pass_id', e.gift_pass_id,
      'daily_rate_coins', e.daily_rate_coins,
      'total_cost_coins', e.total_cost_coins,
      'escrow_status', e.escrow_status,
      'status', e.status,
      'assigned_division_id', e.assigned_division_id,
      'assigned_division_name', d.name,
      'assigned_staff_id', e.assigned_staff_id,
      'assigned_staff_name', sp.name,
      'assignment_note', e.assignment_note,
      'assigned_at', e.assigned_at,
      'reviewed_by', e.reviewed_by,
      'reviewed_by_role', e.reviewed_by_role,
      'reviewed_by_name', rp.name,
      'reviewed_at', e.reviewed_at,
      'review_note', e.review_note,
      'reminder_count', e.reminder_count,
      'created_at', e.created_at,
      'creator', jsonb_build_object(
        'id', cp.id,
        'profile_id', cp.profile_id,
        'name', COALESCE(cp.name, 'FAMO Creator'),
        'avatar_url', cp.avatar_url,
        'verified', COALESCE(cp.verified, false)
      )
    ) ORDER BY (e.status = 'pending_review') DESC, e.created_at DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.creator_events e
  LEFT JOIN public.profiles cp ON cp.id = e.creator_user_id
  LEFT JOIN public.profiles sp ON sp.id = e.assigned_staff_id
  LEFT JOIN public.profiles rp ON rp.id = e.reviewed_by
  LEFT JOIN public.regional_divisions d ON d.id = e.assigned_division_id
  WHERE (v_is_hq OR e.assigned_staff_id = v_uid)
    AND (v_status = 'all' OR e.status = v_status)
    AND (p_division_id IS NULL OR e.assigned_division_id = p_division_id)
    AND (p_staff_id IS NULL OR e.assigned_staff_id = p_staff_id)
    AND (v_lang IS NULL OR lower(e.event_language) = v_lang);

  IF v_is_hq THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'region_code', d.region_code,
        'country_codes', d.country_codes,
        'director_user_id', d.director_user_id
      ) ORDER BY d.name ASC
    ), '[]'::jsonb)
    INTO v_divisions
    FROM public.regional_divisions d
    WHERE d.is_active = true;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'profile_id', p.profile_id,
        'staff_role', COALESCE(p.staff_role, p.admin_role, 'staff'),
        'avatar_url', p.avatar_url
      ) ORDER BY p.name ASC
    ), '[]'::jsonb)
    INTO v_staff
    FROM public.profiles p
    WHERE p.staff_role IS NOT NULL OR COALESCE(p.isadmin, false) = true OR p.admin_role = 'manager';

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'recipient_user_id', g.recipient_user_id,
        'recipient_name', rp.name,
        'recipient_profile_id', rp.profile_id,
        'recipient_avatar_url', rp.avatar_url,
        'display_format', g.display_format,
        'duration_days', g.duration_days,
        'reason', g.reason,
        'status', g.status,
        'used_event_id', g.used_event_id,
        'created_at', g.created_at,
        'used_at', g.used_at
      ) ORDER BY g.created_at DESC
    ), '[]'::jsonb)
    INTO v_passes
    FROM (
      SELECT * FROM public.creator_event_gift_passes ORDER BY created_at DESC LIMIT 80
    ) g
    LEFT JOIN public.profiles rp ON rp.id = g.recipient_user_id;
  END IF;

  SELECT jsonb_build_object(
    'card_daily_coins', s.card_daily_coins,
    'card_strip_daily_coins', s.card_strip_daily_coins,
    'hero_banner_daily_coins', s.hero_banner_daily_coins,
    'allowed_durations', s.allowed_durations,
    'max_strip_cards', s.max_strip_cards
  )
  INTO v_settings
  FROM public.creator_event_settings s
  WHERE s.id = 1;

  RETURN jsonb_build_object(
    'success', true,
    'is_hq_reviewer', v_is_hq,
    'events', v_events,
    'counts', v_counts,
    'divisions', v_divisions,
    'staff_members', v_staff,
    'settings', v_settings,
    'gift_passes', v_passes
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_list_creator_events_queue(text, uuid, uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_assign_creator_event(uuid, uuid, uuid, text);
CREATE OR REPLACE FUNCTION public.admin_assign_creator_event(
  p_event_id uuid,
  p_division_id uuid DEFAULT NULL,
  p_staff_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.creator_events%rowtype;
  v_div_director uuid;
  v_div_name text;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT * INTO v_ev FROM public.creator_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  UPDATE public.creator_events
  SET
    assigned_division_id = p_division_id,
    assigned_staff_id = p_staff_id,
    assigned_by = v_uid,
    assigned_at = now(),
    assignment_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
    updated_at = now()
  WHERE id = p_event_id;

  IF p_division_id IS NOT NULL THEN
    SELECT name, director_user_id INTO v_div_name, v_div_director
    FROM public.regional_divisions WHERE id = p_division_id;
    IF v_div_director IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
      VALUES (
        v_div_director,
        v_uid,
        'system_notice',
        'creator_event_review',
        format(
          'An event has been routed to %s for review: "%s".%s',
          COALESCE(v_div_name, 'your division'),
          left(v_ev.title, 80),
          CASE WHEN NULLIF(btrim(COALESCE(p_note, '')), '') IS NOT NULL THEN ' Note: ' || btrim(p_note) ELSE '' END
        ),
        false
      );
    END IF;
  END IF;

  IF p_staff_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      p_staff_id,
      v_uid,
      'system_notice',
      'creator_event_review',
      format(
        'An event has been assigned to you for review: "%s".%s',
        left(v_ev.title, 80),
        CASE WHEN NULLIF(btrim(COALESCE(p_note, '')), '') IS NOT NULL THEN ' Note: ' || btrim(p_note) ELSE '' END
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_assign_creator_event(uuid, uuid, uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.review_creator_event(uuid, text, text);
CREATE OR REPLACE FUNCTION public.review_creator_event(
  p_event_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_ev public.creator_events%rowtype;
  v_is_hq boolean := famo_private.is_events_hq_reviewer(v_uid);
  v_is_div_reviewer boolean := false;
  v_role text := 'hq';
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'stop') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_ev FROM public.creator_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  IF v_ev.assigned_division_id IS NOT NULL THEN
    v_is_div_reviewer :=
      famo_private.has_division_permission(v_uid, v_ev.assigned_division_id, 'can_review_events')
      OR famo_private.has_division_permission(v_uid, v_ev.assigned_division_id, 'can_moderate_temp_ban');
  END IF;

  IF v_decision = 'stop' THEN
    IF NOT v_is_hq AND NOT v_is_div_reviewer THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
  ELSE
    IF NOT v_is_hq AND NOT v_is_div_reviewer AND COALESCE(v_ev.assigned_staff_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
  END IF;

  v_role := CASE
    WHEN v_is_hq THEN 'hq'
    WHEN v_is_div_reviewer THEN 'regional_division'
    ELSE 'assigned_staff'
  END;

  IF v_decision = 'approve' THEN
    UPDATE public.creator_events
    SET
      status = 'approved',
      escrow_status = CASE WHEN v_ev.escrow_status = 'held' THEN 'settled' ELSE v_ev.escrow_status END,
      published_until = GREATEST(
        now() + make_interval(days => GREATEST(1, v_ev.duration_days)),
        v_ev.starts_at + interval '6 hours'
      ),
      reviewed_by = v_uid,
      reviewed_by_role = v_role,
      reviewed_at = now(),
      review_note = v_note,
      updated_at = now()
    WHERE id = p_event_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_ev.creator_user_id,
      v_uid,
      'system_notice',
      'creator_event_approved',
      format('Your event "%s" has been approved and is now live on the FAMO Events Hub!', left(v_ev.title, 80)),
      false
    );

  ELSIF v_decision = 'reject' THEN
    IF v_ev.escrow_status = 'held' AND v_ev.total_cost_coins > 0 THEN
      PERFORM public.ensure_wallet(v_ev.creator_user_id);
      UPDATE public.wallets
      SET coins = coins + v_ev.total_cost_coins, updated_at = now()
      WHERE user_id = v_ev.creator_user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_ev.creator_user_id,
        'creator_event_refund',
        v_ev.total_cost_coins,
        'Auto-refund for rejected event: ' || left(v_ev.title, 60),
        jsonb_build_object('event_id', v_ev.id, 'reason', COALESCE(v_note, 'rejected'))
      );
    END IF;

    IF v_ev.gift_pass_id IS NOT NULL THEN
      UPDATE public.creator_event_gift_passes
      SET status = 'available', used_event_id = NULL, used_at = NULL
      WHERE id = v_ev.gift_pass_id AND status = 'used';
    END IF;

    UPDATE public.creator_events
    SET
      status = 'rejected',
      escrow_status = CASE WHEN v_ev.escrow_status = 'held' THEN 'refunded' ELSE v_ev.escrow_status END,
      reviewed_by = v_uid,
      reviewed_by_role = v_role,
      reviewed_at = now(),
      review_note = v_note,
      updated_at = now()
    WHERE id = p_event_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_ev.creator_user_id,
      v_uid,
      'system_notice',
      'creator_event_rejected',
      format(
        'Your event "%s" was not approved.%s%s',
        left(v_ev.title, 80),
        CASE WHEN v_note IS NOT NULL THEN ' Reason: ' || v_note ELSE '' END,
        CASE WHEN v_ev.escrow_status = 'held' AND v_ev.total_cost_coins > 0
             THEN format(' (%s Coins refunded automatically.)', v_ev.total_cost_coins)
             WHEN v_ev.gift_pass_id IS NOT NULL THEN ' (Your free event pass has been restored.)'
             ELSE '' END
      ),
      false
    );

  ELSIF v_decision = 'stop' THEN
    UPDATE public.creator_events
    SET
      status = 'cancelled',
      reviewed_by = v_uid,
      reviewed_by_role = v_role,
      reviewed_at = now(),
      review_note = v_note,
      updated_at = now()
    WHERE id = p_event_id;

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
    VALUES (
      v_ev.creator_user_id,
      v_uid,
      'system_notice',
      'creator_event_stopped',
      format(
        'Your event "%s" was removed from the Events Hub by moderation.%s',
        left(v_ev.title, 80),
        CASE WHEN v_note IS NOT NULL THEN ' Note: ' || v_note ELSE '' END
      ),
      false
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'decision', v_decision, 'reviewed_by_role', v_role);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.review_creator_event(uuid, text, text) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_grant_creator_event_pass(text, text, integer, text);
CREATE OR REPLACE FUNCTION public.admin_grant_creator_event_pass(
  p_recipient_lookup text,
  p_display_format text,
  p_duration_days integer DEFAULT 3,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := btrim(COALESCE(p_recipient_lookup, ''));
  v_format text := lower(btrim(COALESCE(p_display_format, 'card')));
  v_days integer := GREATEST(1, LEAST(30, COALESCE(p_duration_days, 3)));
  v_recipient uuid;
  v_recipient_name text;
  v_pass_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_format NOT IN ('card', 'card_strip', 'hero_banner') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_display_format');
  END IF;

  IF v_clean ~ '^[0-9]+$' THEN
    SELECT id, name INTO v_recipient, v_recipient_name
    FROM public.profiles
    WHERE profile_id = v_clean::bigint
    LIMIT 1;
  ELSE
    BEGIN
      SELECT id, name INTO v_recipient, v_recipient_name
      FROM public.profiles
      WHERE id = v_clean::uuid
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_recipient := NULL;
    END;
  END IF;

  IF v_recipient IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
  END IF;

  INSERT INTO public.creator_event_gift_passes (
    recipient_user_id, granted_by, display_format, duration_days, reason, status
  )
  VALUES (
    v_recipient, v_uid, v_format, v_days, NULLIF(btrim(COALESCE(p_reason, '')), ''), 'available'
  )
  RETURNING id INTO v_pass_id;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_recipient,
    v_uid,
    'system_notice',
    'creator_event_gift_pass',
    format(
      'You received a complimentary %s event pass (%s days) from FAMO Admin! Visit the Events Hub to create your event.',
      replace(v_format, '_', ' '),
      v_days
    ),
    false
  );

  RETURN jsonb_build_object(
    'success', true,
    'pass_id', v_pass_id,
    'recipient_user_id', v_recipient,
    'recipient_name', v_recipient_name
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_grant_creator_event_pass(text, text, integer, text) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_revoke_creator_event_pass(uuid);
CREATE OR REPLACE FUNCTION public.admin_revoke_creator_event_pass(p_pass_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.creator_event_gift_passes
  SET status = 'revoked'
  WHERE id = p_pass_id AND status = 'available';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'pass_not_available');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_revoke_creator_event_pass(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_update_creator_event_settings(integer, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_update_creator_event_settings(
  p_card_daily integer,
  p_strip_daily integer,
  p_hero_daily integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.creator_event_settings
  SET
    card_daily_coins = GREATEST(0, COALESCE(p_card_daily, 500)),
    card_strip_daily_coins = GREATEST(0, COALESCE(p_strip_daily, 1500)),
    hero_banner_daily_coins = GREATEST(0, COALESCE(p_hero_daily, 2500)),
    updated_at = now(),
    updated_by = v_uid
  WHERE id = 1;

  RETURN jsonb_build_object(
    'success', true,
    'card_daily_coins', GREATEST(0, COALESCE(p_card_daily, 500)),
    'card_strip_daily_coins', GREATEST(0, COALESCE(p_strip_daily, 1500)),
    'hero_banner_daily_coins', GREATEST(0, COALESCE(p_hero_daily, 2500))
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_update_creator_event_settings(integer, integer, integer) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_create_official_event(jsonb);
CREATE OR REPLACE FUNCTION public.admin_create_official_event(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_format text := lower(btrim(COALESCE(p_payload->>'display_format', 'hero_banner')));
  v_category text := lower(btrim(COALESCE(p_payload->>'event_category', 'live_stream')));
  v_design_mode text := lower(btrim(COALESCE(p_payload->>'design_mode', 'template')));
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_duration integer := GREATEST(1, LEAST(30, COALESCE((p_payload->>'duration_days')::integer, 7)));
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_strip_cards jsonb := COALESCE(p_payload->'strip_cards', '[]'::jsonb);
  v_event_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_title');
  END IF;
  IF v_format NOT IN ('card', 'card_strip', 'hero_banner') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_display_format');
  END IF;
  IF v_category NOT IN ('voice_room', 'live_stream', 'video_episode') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  BEGIN
    v_starts_at := (p_payload->>'starts_at')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    v_starts_at := now() + interval '1 hour';
  END;

  IF NULLIF(btrim(COALESCE(p_payload->>'ends_at', '')), '') IS NOT NULL THEN
    BEGIN
      v_ends_at := (p_payload->>'ends_at')::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      v_ends_at := NULL;
    END;
  END IF;

  INSERT INTO public.creator_events (
    creator_user_id, display_format, event_category, design_mode, template_id,
    show_text_overlay, title, subtitle, description, cover_image_url,
    guest_avatar_url, guest_name, strip_cards, starts_at, ends_at,
    duration_days, published_until, target_type, target_room_id,
    target_broadcast_id, target_post_id, target_url, event_language, region_country,
    funding_source, daily_rate_coins, total_cost_coins, escrow_status,
    status, reviewed_by, reviewed_by_role, reviewed_at
  )
  VALUES (
    v_uid, v_format, v_category, v_design_mode,
    NULLIF(btrim(COALESCE(p_payload->>'template_id', '')), ''),
    COALESCE((p_payload->>'show_text_overlay')::boolean, true),
    v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'cover_image_url', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'guest_avatar_url', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'guest_name', '')), ''),
    CASE WHEN v_format = 'card_strip' THEN v_strip_cards ELSE '[]'::jsonb END,
    v_starts_at, v_ends_at, v_duration,
    GREATEST(now() + make_interval(days => v_duration), v_starts_at + interval '6 hours'),
    CASE WHEN COALESCE(p_payload->>'target_type', '') IN ('voice_room', 'live_stream', 'post', 'business_page', 'external_url', 'profile')
         THEN p_payload->>'target_type' ELSE 'profile' END,
    NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid,
    NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid,
    NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint,
    NULLIF(btrim(COALESCE(p_payload->>'target_url', '')), ''),
    lower(left(COALESCE(NULLIF(btrim(COALESCE(p_payload->>'event_language', '')), ''), 'en'), 10)),
    NULLIF(upper(left(btrim(COALESCE(p_payload->>'region_country', '')), 2)), ''),
    'admin_official', 0, 0, 'none',
    'approved', v_uid, 'hq', now()
  )
  RETURNING id INTO v_event_id;

  RETURN jsonb_build_object('success', true, 'event_id', v_event_id, 'status', 'approved');
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_create_official_event(jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 10. Regional Division Assigned Events Review RPC
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.regional_division_list_assigned_events(text);
CREATE OR REPLACE FUNCTION public.regional_division_list_assigned_events(p_status text DEFAULT 'all')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div_id uuid;
  v_div_name text;
  v_status text := lower(btrim(COALESCE(p_status, 'all')));
  v_pending integer := 0;
  v_events jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'has_access', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.id, d.name INTO v_div_id, v_div_name
  FROM public.regional_divisions d
  WHERE d.is_active = true
    AND (
      d.director_user_id = v_uid
      OR EXISTS (
        SELECT 1 FROM public.regional_division_staff s
        WHERE s.division_id = d.id
          AND s.user_id = v_uid
          AND s.is_active = true
          AND (
            COALESCE((s.permissions->>'can_review_events')::boolean, false) = true
            OR COALESCE((s.permissions->>'can_moderate_temp_ban')::boolean, false) = true
          )
      )
    )
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF v_div_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'has_access', false, 'events', '[]'::jsonb, 'pending_count', 0);
  END IF;

  SELECT COUNT(*)::integer INTO v_pending
  FROM public.creator_events
  WHERE assigned_division_id = v_div_id AND status = 'pending_review';

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'creator_user_id', e.creator_user_id,
      'display_format', e.display_format,
      'event_category', e.event_category,
      'design_mode', e.design_mode,
      'template_id', e.template_id,
      'show_text_overlay', e.show_text_overlay,
      'title', e.title,
      'subtitle', e.subtitle,
      'description', e.description,
      'cover_image_url', e.cover_image_url,
      'guest_avatar_url', e.guest_avatar_url,
      'guest_name', e.guest_name,
      'strip_cards', COALESCE(e.strip_cards, '[]'::jsonb),
      'starts_at', e.starts_at,
      'ends_at', e.ends_at,
      'duration_days', e.duration_days,
      'target_type', e.target_type,
      'target_room_id', e.target_room_id,
      'target_broadcast_id', e.target_broadcast_id,
      'target_post_id', e.target_post_id,
      'target_url', e.target_url,
      'event_language', e.event_language,
      'region_country', e.region_country,
      'funding_source', e.funding_source,
      'status', e.status,
      'assignment_note', e.assignment_note,
      'review_note', e.review_note,
      'reviewed_at', e.reviewed_at,
      'created_at', e.created_at,
      'creator', jsonb_build_object(
        'id', cp.id,
        'profile_id', cp.profile_id,
        'name', COALESCE(cp.name, 'FAMO Creator'),
        'avatar_url', cp.avatar_url,
        'verified', COALESCE(cp.verified, false)
      )
    ) ORDER BY (e.status = 'pending_review') DESC, e.created_at DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.creator_events e
  LEFT JOIN public.profiles cp ON cp.id = e.creator_user_id
  WHERE e.assigned_division_id = v_div_id
    AND (v_status = 'all' OR e.status = v_status);

  RETURN jsonb_build_object(
    'success', true,
    'has_access', true,
    'division_id', v_div_id,
    'division_name', v_div_name,
    'pending_count', v_pending,
    'events', v_events
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.regional_division_list_assigned_events(text) TO authenticated;

COMMIT;

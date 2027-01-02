-- =============================================================================
-- Migration: 20270102090000_events_ai_artwork_api_and_deferred_log.sql
-- Purpose:
--   1. Add `ai_artwork_enabled` boolean flag (default false) to
--      `public.creator_event_settings`.
--   2. Expose `ai_artwork_enabled` inside `settings` for public feed, creator
--      studio, and admin queue RPCs (preserving zero public gift leakage and
--      fair same-day rotation + strict ends_at > now() expiry).
--   3. Extend `admin_update_creator_event_settings` to persist
--      `ai_artwork_enabled` (dropping old 3-arg overload to avoid ambiguity).
--   4. Log the vendor-agnostic AI Background/Poster API inside
--      `public.admin_deferred_enhancements` (idempotent).
-- =============================================================================

BEGIN;

ALTER TABLE public.creator_event_settings
  ADD COLUMN IF NOT EXISTS ai_artwork_enabled boolean NOT NULL DEFAULT false;

-- Drop old 3-arg overload cleanly so PostgREST resolves the 4-arg version unambiguously
DROP FUNCTION IF EXISTS public.admin_update_creator_event_settings(integer, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_update_creator_event_settings(
  p_card_daily integer,
  p_strip_daily integer,
  p_hero_daily integer,
  p_ai_artwork_enabled boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_next_ai boolean;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_events_hq_reviewer(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.creator_event_settings
  SET
    card_daily_coins = GREATEST(0, COALESCE(p_card_daily, 500)),
    card_strip_daily_coins = GREATEST(0, COALESCE(p_strip_daily, 1500)),
    hero_banner_daily_coins = GREATEST(0, COALESCE(p_hero_daily, 2500)),
    ai_artwork_enabled = COALESCE(p_ai_artwork_enabled, ai_artwork_enabled),
    updated_at = now(),
    updated_by = v_uid
  WHERE id = 1
  RETURNING ai_artwork_enabled INTO v_next_ai;

  RETURN jsonb_build_object(
    'success', true,
    'card_daily_coins', GREATEST(0, COALESCE(p_card_daily, 500)),
    'card_strip_daily_coins', GREATEST(0, COALESCE(p_strip_daily, 1500)),
    'hero_banner_daily_coins', GREATEST(0, COALESCE(p_hero_daily, 2500)),
    'ai_artwork_enabled', COALESCE(v_next_ai, false)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_update_creator_event_settings(integer, integer, integer, boolean) TO authenticated;

-- Update public feed RPC to expose settings.ai_artwork_enabled (ZERO gift/funding leak!)
CREATE OR REPLACE FUNCTION public.get_creator_events_public_feed(
  p_category text DEFAULT 'all',
  p_only_reminded boolean DEFAULT false,
  p_search text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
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
    'max_strip_cards', s.max_strip_cards,
    'ai_artwork_enabled', COALESCE(s.ai_artwork_enabled, false)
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
      'max_strip_cards', 6,
      'ai_artwork_enabled', false
    )
  );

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
    AND COALESCE(e.ends_at, e.starts_at + interval '2 hours') > now()
    AND COALESCE(e.published_until, e.ends_at, e.starts_at + interval '2 hours') > now();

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
        'ai_design_config', COALESCE(e.ai_design_config, '{}'::jsonb),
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
      AND COALESCE(e.ends_at, e.starts_at + interval '2 hours') > now()
      AND COALESCE(e.published_until, e.ends_at, e.starts_at + interval '2 hours') > now()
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
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, DATE_TRUNC('day', b.starts_at) ASC, b.sort_boost DESC, random())
      FROM base b WHERE b.display_format = 'hero_banner'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, DATE_TRUNC('day', b.starts_at) ASC, b.sort_boost DESC, random())
      FROM base b WHERE b.display_format = 'card_strip'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, DATE_TRUNC('day', b.starts_at) ASC, b.sort_boost DESC, random())
      FROM base b WHERE b.display_format = 'card'
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(b.payload ORDER BY (b.status = 'live_now') DESC, DATE_TRUNC('day', b.starts_at) ASC, b.sort_boost DESC, random())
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

-- Update private creator studio RPC to include settings.ai_artwork_enabled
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
  v_profile jsonb;
  v_passes jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
  v_rooms jsonb := '[]'::jsonb;
  v_posts jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'profile_id', p.profile_id,
    'name', COALESCE(p.name, 'FAMO Creator'),
    'avatar_url', p.avatar_url,
    'verified', COALESCE(p.verified, false)
  )
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  SELECT jsonb_build_object(
    'card_daily_coins', s.card_daily_coins,
    'card_strip_daily_coins', s.card_strip_daily_coins,
    'hero_banner_daily_coins', s.hero_banner_daily_coins,
    'allowed_durations', s.allowed_durations,
    'max_strip_cards', s.max_strip_cards,
    'ai_artwork_enabled', COALESCE(s.ai_artwork_enabled, false)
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
      'ai_design_config', COALESCE(e.ai_design_config, '{}'::jsonb),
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
    'creator_profile', v_profile,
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

-- Update admin queue RPC to include settings.ai_artwork_enabled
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
      'ai_design_config', COALESCE(e.ai_design_config, '{}'::jsonb),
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
    'max_strip_cards', s.max_strip_cards,
    'ai_artwork_enabled', COALESCE(s.ai_artwork_enabled, false)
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

-- Idempotently log Deferred Enhancement entry for vendor-agnostic AI Poster & Background API
INSERT INTO public.admin_deferred_enhancements (
  slug,
  title,
  category,
  priority,
  status,
  target_timing,
  estimated_cost,
  trigger_conditions,
  details
)
SELECT
  'ai-poster-and-background-generator-api',
  'ربط مزوّد AI احترافي لتوليد الخلفيات والبوسترات عالية الدقة (الفعاليات والأدوات المدفوعة وبعض الأدوات المجانية)',
  'posts_media',
  'high',
  'deferred',
  'قبل التشغيل التجريبي للجمهور أو فور تفعيل ميزانية الـ AI',
  'حسب الاستخدام ($0.01 - $0.04 لكل خلفية عالية الدقة مع سقف يومي لكل مستخدم)',
  'تفعيل مفاتيح AI_IMAGE_PROVIDER و AI_IMAGE_API_KEY في Supabase Secrets وتفعيل خيار توليد الخلفيات من لوحة إدارة الفعاليات (/admin/events)',
  E'### البنية الجاهزة (مستقلة تماماً عن أي مزوّد)\n- تم تجهيز Edge Function باسم `event-ai-background` تدعم تبديل المزوّد من السيرفر فقط دون أي تعديل في واجهة المستخدم أو ذكر اسم المزوّد.\n- المتغيرات المطلوبة في Supabase Secrets: `AI_IMAGE_PROVIDER` (`gemini` | `openai` | `flux` | `custom`) و`AI_IMAGE_API_KEY` واختيارياً `AI_IMAGE_MODEL` و`AI_IMAGE_ENDPOINT`.\n- تم تجهيز زر التوليد في استوديو الفعاليات مع مفتاح تشغيل/إيقاف مباشر داخل لوحة إدارة الفعاليات (`/admin/events` -> أسعار العرض والإعدادات).\n\n### نطاق الاستخدام المستقبلي\n- الأدوات المدفوعة: بانرات وكروت وشرائط الفعاليات، حملات الإعلانات، عروض المساحات التجارية.\n- أدوات مجانية مختارة بسقف يومي: خلفيات الغرف الصوتية وأغلفة البودكاست.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_deferred_enhancements
  WHERE slug = 'ai-poster-and-background-generator-api'
);

COMMIT;

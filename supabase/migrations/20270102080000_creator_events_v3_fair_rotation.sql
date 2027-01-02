-- =============================================================================
-- Migration: 20270102080000_creator_events_v3_fair_rotation.sql
-- Purpose: Fair same-day rotation in public Events feed so multiple approved
--          events scheduled on the same day take fair turns at the front on
--          every visit or reload, while keeping live_now first, nearest days
--          ahead of later days, strict ends_at > now() expiry, and ZERO
--          public leakage of funding_source / gift_pass_id / escrow.
-- =============================================================================

BEGIN;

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

COMMIT;

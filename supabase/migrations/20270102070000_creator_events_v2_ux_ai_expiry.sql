-- =============================================================================
-- Migration: 20270102070000_creator_events_v2_ux_ai_expiry.sql
-- Purpose:
--   1. Add `ai_design_config` jsonb column to `public.creator_events`.
--   2. Return `creator_profile` from `get_my_creator_events_studio()` so preview
--      always displays the real account name and avatar.
--   3. Require `target_room_id` when submitting a `voice_room` event.
--   4. Compute & persist `ends_at` (including latest `strip_cards` end time) and
--      clamp Coin-paid `duration_days` so users never overpay past `ends_at`.
--   5. Auto-hide ended events strictly in `get_creator_events_public_feed`
--      (`COALESCE(e.ends_at, e.starts_at + interval '2 hours') > now()`).
--   6. Preserve ZERO public leakage of funding_source / gift_pass_id / escrow.
-- Language rule: Canonical English in ALL SQL notifications and wallet events.
-- =============================================================================

BEGIN;

ALTER TABLE public.creator_events
  ADD COLUMN IF NOT EXISTS ai_design_config jsonb NOT NULL DEFAULT '{}'::jsonb;

-- -----------------------------------------------------------------------------
-- 1. Public Feed RPC (auto-hides ended events + projects ai_design_config)
-- -----------------------------------------------------------------------------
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

  -- Strict expiry: hide once ends_at (or starts_at + 2h) OR published_until passes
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
-- 2. Private Creator Studio RPC (includes true creator_profile + ai_design_config)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 3. Submit Creator Event (enforces voice_room_id, ends_at, duration clamp, AI)
-- -----------------------------------------------------------------------------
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
  v_ai_cfg jsonb := COALESCE(p_payload->'ai_design_config', '{}'::jsonb);
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_subtitle text := NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), '');
  v_description text := NULLIF(btrim(COALESCE(p_payload->>'description', '')), '');
  v_cover_url text := NULLIF(btrim(COALESCE(p_payload->>'cover_image_url', '')), '');
  v_guest_avatar text := NULLIF(btrim(COALESCE(p_payload->>'guest_avatar_url', '')), '');
  v_guest_name text := NULLIF(btrim(COALESCE(p_payload->>'guest_name', '')), '');
  v_strip_cards jsonb := COALESCE(p_payload->'strip_cards', '[]'::jsonb);
  v_card jsonb;
  v_card_end timestamptz;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_duration integer := COALESCE((p_payload->>'duration_days')::integer, 1);
  v_max_days integer := 1;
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

  -- Enforce Voice Room selection when event targets a Voice Room
  IF v_category = 'voice_room' AND v_target_type = 'voice_room' AND v_target_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'voice_room_required');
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

  IF v_ends_at IS NULL OR v_ends_at <= v_starts_at THEN
    v_ends_at := v_starts_at + interval '2 hours';
  END IF;

  IF jsonb_typeof(v_ai_cfg) <> 'object' THEN
    v_ai_cfg := '{}'::jsonb;
  END IF;

  IF v_format = 'card_strip' OR (v_gift_pass_id IS NOT NULL) THEN
    IF jsonb_typeof(v_strip_cards) = 'array' AND jsonb_array_length(v_strip_cards) > 0 THEN
      FOR v_card IN SELECT * FROM jsonb_array_elements(v_strip_cards)
      LOOP
        v_card_end := NULL;
        IF NULLIF(btrim(COALESCE(v_card->>'ends_at', '')), '') IS NOT NULL THEN
          BEGIN
            v_card_end := (v_card->>'ends_at')::timestamptz;
          EXCEPTION WHEN OTHERS THEN
            v_card_end := NULL;
          END;
        ELSIF NULLIF(btrim(COALESCE(v_card->>'starts_at', '')), '') IS NOT NULL THEN
          BEGIN
            v_card_end := (v_card->>'starts_at')::timestamptz + interval '2 hours';
          EXCEPTION WHEN OTHERS THEN
            v_card_end := NULL;
          END;
        END IF;
        IF v_card_end IS NOT NULL AND v_card_end > v_ends_at THEN
          v_ends_at := v_card_end;
        END IF;
      END LOOP;
    END IF;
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

    -- Clamp duration so users never overpay for days after ends_at
    v_max_days := GREATEST(1, LEAST(30, CEIL(EXTRACT(EPOCH FROM (GREATEST(v_ends_at, now() + interval '1 minute') - now())) / 86400.0)::integer));
    v_duration := LEAST(v_duration, v_max_days);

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
    show_text_overlay, ai_design_config, title, subtitle, description, cover_image_url,
    guest_avatar_url, guest_name, strip_cards, starts_at, ends_at,
    duration_days, target_type, target_room_id, target_broadcast_id,
    target_post_id, target_url, event_language, region_country,
    funding_source, gift_pass_id, daily_rate_coins, total_cost_coins,
    escrow_status, status, assigned_division_id, assigned_at
  )
  VALUES (
    v_uid, v_format, v_category, v_design_mode, v_template_id,
    v_show_overlay, v_ai_cfg, v_title, v_subtitle, v_description, v_cover_url,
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
    'duration_days', v_duration,
    'ends_at', v_ends_at,
    'assigned_division_id', v_division_id
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_creator_event(jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Update Review RPC so approved published_until respects ends_at
-- -----------------------------------------------------------------------------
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
  v_pub_until timestamptz;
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
    IF v_ev.ends_at IS NOT NULL AND v_ev.ends_at > now() THEN
      v_pub_until := LEAST(now() + make_interval(days => GREATEST(1, v_ev.duration_days)), v_ev.ends_at);
    ELSE
      v_pub_until := GREATEST(
        now() + make_interval(days => GREATEST(1, v_ev.duration_days)),
        v_ev.starts_at + interval '2 hours'
      );
    END IF;

    UPDATE public.creator_events
    SET
      status = 'approved',
      escrow_status = CASE WHEN v_ev.escrow_status = 'held' THEN 'settled' ELSE v_ev.escrow_status END,
      published_until = v_pub_until,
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

-- -----------------------------------------------------------------------------
-- 5. Official Event RPC (stores ai_design_config & respects ends_at)
-- -----------------------------------------------------------------------------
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
  v_ai_cfg jsonb := COALESCE(p_payload->'ai_design_config', '{}'::jsonb);
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_duration integer := GREATEST(1, LEAST(30, COALESCE((p_payload->>'duration_days')::integer, 7)));
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_pub_until timestamptz;
  v_strip_cards jsonb := COALESCE(p_payload->'strip_cards', '[]'::jsonb);
  v_card jsonb;
  v_card_end timestamptz;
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

  IF v_ends_at IS NULL OR v_ends_at <= v_starts_at THEN
    v_ends_at := v_starts_at + interval '2 hours';
  END IF;

  IF jsonb_typeof(v_ai_cfg) <> 'object' THEN
    v_ai_cfg := '{}'::jsonb;
  END IF;

  IF v_format = 'card_strip' AND jsonb_typeof(v_strip_cards) = 'array' THEN
    FOR v_card IN SELECT * FROM jsonb_array_elements(v_strip_cards)
    LOOP
      v_card_end := NULL;
      IF NULLIF(btrim(COALESCE(v_card->>'ends_at', '')), '') IS NOT NULL THEN
        BEGIN
          v_card_end := (v_card->>'ends_at')::timestamptz;
        EXCEPTION WHEN OTHERS THEN
          v_card_end := NULL;
        END;
      END IF;
      IF v_card_end IS NOT NULL AND v_card_end > v_ends_at THEN
        v_ends_at := v_card_end;
      END IF;
    END LOOP;
  END IF;

  IF v_ends_at > now() THEN
    v_pub_until := LEAST(now() + make_interval(days => v_duration), v_ends_at);
  ELSE
    v_pub_until := GREATEST(now() + make_interval(days => v_duration), v_starts_at + interval '2 hours');
  END IF;

  INSERT INTO public.creator_events (
    creator_user_id, display_format, event_category, design_mode, template_id,
    show_text_overlay, ai_design_config, title, subtitle, description, cover_image_url,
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
    v_ai_cfg,
    v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'cover_image_url', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'guest_avatar_url', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'guest_name', '')), ''),
    CASE WHEN v_format = 'card_strip' THEN v_strip_cards ELSE '[]'::jsonb END,
    v_starts_at, v_ends_at, v_duration, v_pub_until,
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
-- 6. Include ai_design_config in Admin & Regional Division Review RPCs
-- -----------------------------------------------------------------------------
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

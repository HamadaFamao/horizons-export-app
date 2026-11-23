-- Phase 10.26: Voice Rooms Final Polish — Gift Catalog Normalization, Real Audio Cleanup,
-- Blend Mode Defaults, and Extended Live Gift Events View

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ============================================================================
-- 1. Wipe all synthetic Web Audio preset sound_key values (and empty strings),
--    preserving real https:// / http:// / leading-slash URLs (e.g. car's .mp3).
-- ============================================================================
UPDATE public.gift_catalog
SET sound_key = NULL
WHERE sound_key IS NOT NULL
  AND (
    btrim(sound_key) = ''
    OR (
      sound_key !~* '^https?://'
      AND sound_key NOT LIKE '/%'
    )
  );

-- ============================================================================
-- 2. Enable room overlay and room chat visibility on the 4 Slot Bag .mp4 gifts.
-- ============================================================================
UPDATE public.gift_catalog
SET show_in_room_overlay = true,
    show_in_room_chat = true
WHERE code IN (
  'slot_lucky_charm',
  'slot_magic_crown',
  'slot_diamond_heart',
  'slot_legendary_trophy'
)
  AND (
    show_in_room_overlay IS DISTINCT FROM true
    OR show_in_room_chat IS DISTINCT FROM true
  );

-- ============================================================================
-- 3. Normalize display_size, effect_level, animation_duration_ms, and
--    show_in_global_ticker across ALL active non-AR gifts in a single pass
--    (Royal/Global checked first so DIAMOND stays fullscreen/global).
--    Never mutates cost or gems_awarded (preserves gift_catalog_cost_positive_chk).
-- ============================================================================
UPDATE public.gift_catalog
SET
  display_size = CASE
    WHEN cost >= 8000 OR code IN ('slot_jackpot', 'slot_legendary_trophy', 'crack_imperial_phoenix', 'DIAMOND')
      THEN 'fullscreen'
    WHEN (bag_only = false AND cost >= 1000 AND cost < 8000) OR code IN ('slot_diamond', 'slot_diamond_heart', 'crack_royal_hammer', 'car')
      THEN 'large'
    WHEN (bag_only = false AND cost >= 150 AND cost < 1000) OR code IN ('slot_crown', 'slot_magic_crown', 'crack_golden_egg')
      THEN 'medium'
    WHEN (bag_only = false AND cost > 0 AND cost < 150) OR code IN ('slot_rose', 'slot_lucky_charm')
      THEN 'small'
    ELSE display_size
  END,
  effect_level = CASE
    WHEN cost >= 8000 OR code IN ('slot_jackpot', 'slot_legendary_trophy', 'crack_imperial_phoenix', 'DIAMOND')
      THEN 'global'
    WHEN (bag_only = false AND cost >= 1000 AND cost < 8000) OR code IN ('slot_diamond', 'slot_diamond_heart', 'crack_royal_hammer', 'car')
      THEN CASE WHEN cost >= 5000 THEN 'global' ELSE 'large' END
    WHEN (bag_only = false AND cost >= 150 AND cost < 1000) OR code IN ('slot_crown', 'slot_magic_crown', 'crack_golden_egg')
      THEN 'medium'
    WHEN (bag_only = false AND cost > 0 AND cost < 150) OR code IN ('slot_rose', 'slot_lucky_charm')
      THEN 'small'
    ELSE effect_level
  END,
  show_in_global_ticker = CASE
    WHEN cost >= 8000 OR code IN ('slot_jackpot', 'slot_legendary_trophy', 'crack_imperial_phoenix', 'DIAMOND')
      THEN true
    WHEN ((bag_only = false AND cost >= 1000 AND cost < 8000) OR code IN ('slot_diamond', 'slot_diamond_heart', 'crack_royal_hammer', 'car'))
         AND cost >= 5000
      THEN true
    ELSE show_in_global_ticker
  END,
  show_in_room_overlay = true,
  show_in_room_chat = true,
  animation_duration_ms = CASE
    WHEN cost >= 8000 OR code IN ('slot_jackpot', 'slot_legendary_trophy', 'crack_imperial_phoenix', 'DIAMOND')
      THEN CASE
        WHEN animation_asset_type = 'video/mp4' THEN GREATEST(COALESCE(animation_duration_ms, 8000), 8000)
        ELSE COALESCE(animation_duration_ms, 5200)
      END
    WHEN (bag_only = false AND cost >= 1000 AND cost < 8000) OR code IN ('slot_diamond', 'slot_diamond_heart', 'crack_royal_hammer', 'car')
      THEN CASE
        WHEN animation_asset_type = 'video/mp4' THEN GREATEST(COALESCE(animation_duration_ms, 6500), 6500)
        ELSE COALESCE(animation_duration_ms, 4000)
      END
    WHEN (bag_only = false AND cost >= 150 AND cost < 1000) OR code IN ('slot_crown', 'slot_magic_crown', 'crack_golden_egg')
      THEN CASE
        WHEN animation_asset_type = 'video/mp4' THEN GREATEST(COALESCE(animation_duration_ms, 5000), 5000)
        ELSE COALESCE(animation_duration_ms, 3400)
      END
    WHEN (bag_only = false AND cost > 0 AND cost < 150) OR code IN ('slot_rose', 'slot_lucky_charm')
      THEN CASE
        WHEN animation_asset_type = 'video/mp4' THEN GREATEST(COALESCE(animation_duration_ms, 4000), 4000)
        ELSE COALESCE(animation_duration_ms, 3000)
      END
    ELSE animation_duration_ms
  END
WHERE is_active = true
  AND COALESCE((metadata->'live_ar'->>'enabled')::boolean, false) = false
  AND (
    cost >= 8000
    OR code IN ('slot_jackpot', 'slot_legendary_trophy', 'crack_imperial_phoenix', 'DIAMOND')
    OR (bag_only = false AND cost >= 1000 AND cost < 8000)
    OR code IN ('slot_diamond', 'slot_diamond_heart', 'crack_royal_hammer', 'car')
    OR (bag_only = false AND cost >= 150 AND cost < 1000)
    OR code IN ('slot_crown', 'slot_magic_crown', 'crack_golden_egg')
    OR (bag_only = false AND cost > 0 AND cost < 150)
    OR code IN ('slot_rose', 'slot_lucky_charm')
  );

-- ============================================================================
-- 4. Ensure metadata.presentation.blend_mode = 'screen' on all .mp4 rows
--    where blend_mode is currently missing.
-- ============================================================================
UPDATE public.gift_catalog
SET metadata = COALESCE(metadata, '{}'::jsonb) || CASE
  WHEN jsonb_typeof(metadata->'presentation') = 'object' THEN
    jsonb_build_object('presentation', (metadata->'presentation') || '{"blend_mode":"screen"}'::jsonb)
  ELSE
    '{"presentation":{"blend_mode":"screen"}}'::jsonb
END
WHERE (
  LOWER(COALESCE(animation_asset_type, '')) = 'video/mp4'
  OR COALESCE(animation_asset_url, '') ~* '\.mp4([?#]|$)'
)
  AND NULLIF(btrim(COALESCE(metadata->'presentation'->>'blend_mode', '')), '') IS NULL;

-- ============================================================================
-- 5. Extend public.v_live_room_gift_events_full keeping all 29 existing columns
--    in exact order and appending quantity, gift_cost, gift_category, bag_only,
--    is_vip_only, is_lucky, metadata at the end, preserving security options.
-- ============================================================================
CREATE OR REPLACE VIEW public.v_live_room_gift_events_full
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  e.id,
  e.room_id,
  e.sender_id,
  e.receiver_id,
  e.gift_id,
  e.sent_gift_id,
  e.coins_spent,
  e.gems_awarded,
  e.created_at,
  g.code AS gift_code,
  g.name_en AS gift_name_en,
  g.name_ar AS gift_name_ar,
  g.icon_url,
  g.animation_type,
  g.animation_asset_url,
  g.animation_asset_type,
  g.animation_duration_ms,
  g.effect_level,
  g.display_size,
  g.show_in_room_chat,
  g.show_in_room_overlay,
  g.show_in_global_ticker,
  g.overlay_image_url,
  g.ticker_image_url,
  g.sound_key,
  sp.name AS sender_name,
  sp.avatar_url AS sender_avatar,
  rp.name AS receiver_name,
  rp.avatar_url AS receiver_avatar,
  e.quantity,
  g.cost AS gift_cost,
  g.category AS gift_category,
  g.bag_only,
  g.is_vip_only,
  g.is_lucky,
  g.metadata
FROM public.live_room_gift_events e
LEFT JOIN public.gift_catalog g ON g.id = e.gift_id
LEFT JOIN public.profiles sp ON sp.id = e.sender_id
LEFT JOIN public.profiles rp ON rp.id = e.receiver_id;

REVOKE ALL ON public.v_live_room_gift_events_full FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_gift_events_full TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

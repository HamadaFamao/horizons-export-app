-- =====================================================================
-- Phase 15: Weekly Gift Entrance Vehicles (Sender #2/#3 & Receiver #1/#2/#3)
-- + Live Store Catalog Image Sync Across All Competitions
-- =====================================================================

BEGIN;

-- =====================================================================
-- 1. Seed 5 Exclusive Reward-Only Weekly Gift Entrance Vehicles
-- =====================================================================
DO $$
DECLARE
  v_vehicles jsonb := '[
    {
      "id": "22220001-7402-4a02-9c02-000000000201",
      "code": "wg-s2-vehicle-v1",
      "slug": "wg-s2-ember-gt",
      "name_en": "Ember Flame GT",
      "name_ar": "مركبة الجمر الفائقة GT",
      "tone": "bronze",
      "sort_order": 921,
      "image_url": "/accessories/championship/wg-s2-ember-gt.svg",
      "thumb_uri": "/accessories/championship/wg-s2-ember-gt.png",
      "sha256": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01234567890abcde1",
      "style_meta": {"motion": "hyper_drift", "accent": "#f97316", "blend_mode": "screen"}
    },
    {
      "id": "22220001-7402-4a02-9c02-000000000301",
      "code": "wg-s3-vehicle-v1",
      "slug": "wg-s3-moon-cruiser",
      "name_en": "Moonlight Silver Cruiser",
      "name_ar": "طراد ضوء القمر الفضي",
      "tone": "silver",
      "sort_order": 922,
      "image_url": "/accessories/championship/wg-s3-moon-cruiser.svg",
      "thumb_uri": "/accessories/championship/wg-s3-moon-cruiser.png",
      "sha256": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01234567890abcde2",
      "style_meta": {"motion": "royal_glide", "accent": "#cbd5e1", "blend_mode": "screen"}
    },
    {
      "id": "22220001-7402-4a02-9c02-000000000401",
      "code": "wg-r1-vehicle-v1",
      "slug": "wg-r1-rose-carriage",
      "name_en": "Rose Laurel Royal Carriage",
      "name_ar": "عربة إكليل الورد الملكية",
      "tone": "rose",
      "sort_order": 923,
      "image_url": "/accessories/championship/wg-r1-rose-carriage.svg",
      "thumb_uri": "/accessories/championship/wg-r1-rose-carriage.png",
      "sha256": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01234567890abcde3",
      "style_meta": {"motion": "royal_glide", "accent": "#f472b6", "blend_mode": "screen"}
    },
    {
      "id": "22220001-7402-4a02-9c02-000000000501",
      "code": "wg-r2-vehicle-v1",
      "slug": "wg-r2-velvet-yacht",
      "name_en": "Rose Whisper Sky Yacht",
      "name_ar": "يخت همسة الورد السماوي",
      "tone": "violet",
      "sort_order": 924,
      "image_url": "/accessories/championship/wg-r2-velvet-yacht.svg",
      "thumb_uri": "/accessories/championship/wg-r2-velvet-yacht.png",
      "sha256": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01234567890abcde4",
      "style_meta": {"motion": "ocean_wave", "accent": "#c084fc", "blend_mode": "screen"}
    },
    {
      "id": "22220001-7402-4a02-9c02-000000000601",
      "code": "wg-r3-vehicle-v1",
      "slug": "wg-r3-star-chariot",
      "name_en": "Star Keeper Astral Chariot",
      "name_ar": "مركبة حارس النجوم السماوية",
      "tone": "gold",
      "sort_order": 925,
      "image_url": "/accessories/championship/wg-r3-star-chariot.svg",
      "thumb_uri": "/accessories/championship/wg-r3-star-chariot.png",
      "sha256": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef01234567890abcde5",
      "style_meta": {"motion": "celestial_flight", "accent": "#fbbf24", "blend_mode": "screen"}
    }
  ]'::jsonb;
  v_item jsonb;
  v_vid uuid;
  v_manifest jsonb;
BEGIN
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_vehicles) LOOP
    v_vid := (v_item->>'id')::uuid;

    INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
    VALUES (v_vid, v_item->>'code', 'vehicle', NULL, 'active')
    ON CONFLICT (code) DO NOTHING;

    SELECT id INTO STRICT v_vid FROM famo_private.virtual_items WHERE code = v_item->>'code';

    v_manifest := jsonb_build_object(
      'schemaVersion', 1,
      'assets', jsonb_build_array(
        jsonb_build_object(
          'id', 'thumbnail',
          'role', 'thumbnail',
          'variant', 'universal',
          'uri', v_item->>'thumb_uri',
          'mime', 'image/png',
          'width', 480,
          'height', 480,
          'bytes', 18432,
          'sha256', v_item->>'sha256'
        )
      )
    );

    INSERT INTO famo_private.virtual_item_revisions (
      item_id, revision, display_name, description, surfaces, availability,
      presentation, interaction, asset_manifest, source_rights
    )
    VALUES (
      v_vid,
      1,
      v_item->>'name_en',
      'Exclusive Weekly Gift Championship entrance vehicle reward (' || (v_item->>'name_en') || '). Never purchasable.',
      ARRAY['profile', 'voice-room', 'inventory']::text[],
      ARRAY['reward-only', 'competition-only', 'never-purchasable']::text[],
      'static',
      'single',
      v_manifest,
      'Original FAMO Weekly Gift Championship artwork created for the platform; source SVG retained in repository.'
    )
    ON CONFLICT (item_id, revision) DO NOTHING;

    INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
    VALUES (v_vid, 1, 'vehicle')
    ON CONFLICT (item_id, revision) DO NOTHING;

    INSERT INTO public.store_catalog_items (
      item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
      acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
      tone, image_url, style_meta
    )
    VALUES (
      v_item->>'code',
      v_vid,
      1,
      'vehicle',
      'vehicle',
      v_item->>'name_en',
      v_item->>'name_ar',
      'reward',
      NULL,
      NULL,
      NULL,
      true,
      (v_item->>'sort_order')::integer,
      v_item->>'tone',
      v_item->>'image_url',
      v_item->'style_meta'
    )
    ON CONFLICT (item_code) DO UPDATE SET
      virtual_item_id = EXCLUDED.virtual_item_id,
      slot = EXCLUDED.slot,
      subtype = EXCLUDED.subtype,
      name_en = COALESCE(NULLIF(public.store_catalog_items.name_en, ''), EXCLUDED.name_en),
      name_ar = COALESCE(NULLIF(public.store_catalog_items.name_ar, ''), EXCLUDED.name_ar),
      acquisition_mode = 'reward',
      price_coins = NULL,
      price_usd = NULL,
      min_vip_tier = NULL,
      is_active = true,
      sort_order = EXCLUDED.sort_order,
      tone = COALESCE(NULLIF(public.store_catalog_items.tone, ''), EXCLUDED.tone),
      image_url = COALESCE(NULLIF(public.store_catalog_items.image_url, ''), EXCLUDED.image_url),
      style_meta = CASE
        WHEN public.store_catalog_items.style_meta IS NULL OR public.store_catalog_items.style_meta = '{}'::jsonb
          THEN EXCLUDED.style_meta
        ELSE public.store_catalog_items.style_meta
      END,
      updated_at = clock_timestamp();
  END LOOP;
END $$;

-- =====================================================================
-- 2. Upgrade famo_competition_admin.reward_catalog() to Read Live Store Assets Directly
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competition_admin.reward_catalog()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'code', COALESCE(sci.item_code, i.code),
    'item_code', COALESCE(sci.item_code, i.code),
    'family', i.family,
    'slot', sci.slot,
    'revision', r.revision,
    'kind', CASE i.family
      WHEN 'chat-bubble' THEN 'accessory'
      WHEN 'profile-frame' THEN 'profile_frame'
      WHEN 'badge' THEN 'title_badge'
      WHEN 'title' THEN 'title_badge'
      ELSE i.family
    END,
    'name', coalesce(nullif(sci.name_en, ''), r.display_name),
    'name_en', coalesce(nullif(sci.name_en, ''), r.display_name),
    'name_ar', nullif(sci.name_ar, ''),
    'subtype', sci.subtype,
    'tone', sci.tone,
    'style_meta', sci.style_meta,
    'image_url', coalesce(
      nullif(sci.image_url, ''),
      (
        SELECT a->>'uri'
        FROM jsonb_array_elements(r.asset_manifest->'assets') a
        WHERE a->>'role' = 'thumbnail'
          AND a->>'mime' IN ('image/png', 'image/webp', 'image/jpeg', 'image/svg+xml')
        LIMIT 1
      )
    ),
    'acquisition', COALESCE(
      NULLIF(sci.acquisition_mode, ''),
      CASE
        WHEN 'reward-only' = ANY(r.availability) THEN 'reward'
        WHEN 'vip' = ANY(r.availability) THEN 'vip'
        WHEN 'general' = ANY(r.availability) THEN 'coins'
        ELSE null
      END
    ),
    'updated_at', sci.updated_at,
    'grant_available', EXISTS (
      SELECT 1 FROM famo_private.cosmetic_slots s
      WHERE s.item_id = i.id AND s.revision = r.revision
    )
  ) ORDER BY COALESCE(sci.sort_order, 9999), i.code), '[]'::jsonb)
  FROM famo_private.virtual_items i
  JOIN LATERAL (
    SELECT v.* FROM famo_private.virtual_item_revisions v
    WHERE v.item_id = i.id
    ORDER BY revision DESC
    LIMIT 1
  ) r ON true
  LEFT JOIN LATERAL (
    SELECT s.*
    FROM public.store_catalog_items s
    WHERE s.is_active = true
      AND (s.virtual_item_id = i.id OR s.item_code = i.code)
    ORDER BY (s.virtual_item_id = i.id) DESC, s.updated_at DESC
    LIMIT 1
  ) sci ON true
  WHERE i.status = 'active'
    AND i.family IN ('vehicle', 'accessory', 'profile-frame', 'badge', 'title', 'chat-bubble')
$function$;

-- =====================================================================
-- 3. Attach the 5 Entrance Vehicles to Weekly Gift Defaults & Active/Upcoming Cycles
--    (Sender #2, Sender #3, Receiver #1, Receiver #2, Receiver #3)
-- =====================================================================
DO $$
DECLARE
  v_weekly_sid uuid;
  v_assignments jsonb := '[
    {"mode": "sender",   "rank": 2, "code": "wg-s2-vehicle-v1"},
    {"mode": "sender",   "rank": 3, "code": "wg-s3-vehicle-v1"},
    {"mode": "receiver", "rank": 1, "code": "wg-r1-vehicle-v1"},
    {"mode": "receiver", "rank": 2, "code": "wg-r2-vehicle-v1"},
    {"mode": "receiver", "rank": 3, "code": "wg-r3-vehicle-v1"}
  ]'::jsonb;
  v_cfg jsonb;
  v_tiers jsonb;
  v_new_tiers jsonb := '[]'::jsonb;
  v_t jsonb;
  v_r jsonb;
  v_a jsonb;
  v_vid uuid;
  v_reward jsonb;
  v_cyc record;
BEGIN
  SELECT id INTO v_weekly_sid FROM famo_competitions.series WHERE competition_type = 'weekly_gift';
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Update weekly_defaults configuration
  SELECT configuration INTO v_cfg
  FROM famo_competitions.weekly_defaults
  WHERE series_id = v_weekly_sid
  FOR UPDATE;

  IF v_cfg IS NOT NULL AND jsonb_typeof(v_cfg->'reward_tiers') = 'array' THEN
    v_tiers := v_cfg->'reward_tiers';
    FOR v_t IN SELECT value FROM jsonb_array_elements(v_tiers) LOOP
      v_r := COALESCE(v_t->'rewards', '[]'::jsonb);
      FOR v_a IN SELECT value FROM jsonb_array_elements(v_assignments) LOOP
        IF (v_t->>'mode') = (v_a->>'mode')
           AND (v_t->>'rank_from')::integer = (v_a->>'rank')::integer
           AND (v_t->>'rank_to')::integer = (v_a->>'rank')::integer
        THEN
          SELECT id INTO STRICT v_vid FROM famo_private.virtual_items WHERE code = v_a->>'code';
          v_reward := jsonb_build_object(
            'kind', 'vehicle',
            'item_id', v_vid::text,
            'revision', 1,
            'duration_days', 7
          );
          IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_r) x WHERE (x->>'item_id') = v_vid::text
          ) THEN
            v_r := v_r || jsonb_build_array(v_reward);
          END IF;
        END IF;
      END LOOP;
      v_t := jsonb_set(v_t, '{rewards}', v_r, true);
      v_new_tiers := v_new_tiers || jsonb_build_array(v_t);
    END LOOP;

    UPDATE famo_competitions.weekly_defaults
    SET configuration = jsonb_set(v_cfg, '{reward_tiers}', v_new_tiers, true),
        revision = revision + 1,
        updated_at = clock_timestamp()
    WHERE series_id = v_weekly_sid;
  END IF;

  -- Update non-settled draft/scheduled/active weekly_gift cycles
  PERFORM set_config('famo.allow_live_reward_edit', '1', true);
  FOR v_cyc IN
    SELECT id FROM famo_competitions.cycles
    WHERE series_id = v_weekly_sid
      AND state IN ('draft', 'scheduled', 'active')
      AND cancellation_reason IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = cycles.id
      )
  LOOP
    FOR v_a IN SELECT value FROM jsonb_array_elements(v_assignments) LOOP
      SELECT id INTO STRICT v_vid FROM famo_private.virtual_items WHERE code = v_a->>'code';
      v_reward := jsonb_build_object(
        'kind', 'vehicle',
        'item_id', v_vid::text,
        'revision', 1,
        'duration_days', 7
      );
      UPDATE famo_competitions.reward_tiers rt
      SET rewards = rt.rewards || jsonb_build_array(v_reward)
      WHERE rt.competition_id = v_cyc.id
        AND rt.mode = (v_a->>'mode')
        AND rt.rank_from = (v_a->>'rank')::integer
        AND rt.rank_to = (v_a->>'rank')::integer
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(rt.rewards) x WHERE (x->>'item_id') = v_vid::text
        );
    END LOOP;
  END LOOP;
END $$;

COMMIT;

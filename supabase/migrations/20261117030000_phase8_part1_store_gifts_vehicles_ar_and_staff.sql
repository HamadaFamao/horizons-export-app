-- Phase 8 (Part 1): Store Cosmetics, Entrance Vehicles, Multi-Tier & Live Face-Interactive AR Gifts,
-- Unified Admin Store/Gifts Studio RPCs & Strict Granular Staff Permissions.

BEGIN;

-- ============================================================================
-- 1. ENHANCE public.store_catalog_items & UPGRADE METADATA FOR ALL 42 ITEMS
-- ============================================================================
ALTER TABLE public.store_catalog_items
  ADD COLUMN IF NOT EXISTS name_ar text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS tone text NOT NULL DEFAULT 'gold',
  ADD COLUMN IF NOT EXISTS style_meta jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Update metadata on the original 16 store items (safe; touches only store_catalog_items)
UPDATE public.store_catalog_items AS sc
SET
  name_ar = v.name_ar,
  image_url = v.image_url,
  tone = v.tone,
  style_meta = v.style_meta,
  updated_at = now()
FROM (VALUES
  ('championship-sovereign-v1',   'إطار السيادة الكلاسيكي', '/accessories/championship/sovereign.svg',   'gold',   '{"frame_style":"classic_minimal"}'::jsonb),
  ('championship-moonlight-v1',   'إطار ضوء القمر',         '/accessories/championship/moonlight.svg',   'silver', '{"frame_style":"classic_minimal"}'::jsonb),
  ('championship-ember-v1',       'إطار الجمر البرونزي',    '/accessories/championship/ember.svg',       'bronze', '{"frame_style":"classic_minimal"}'::jsonb),
  ('championship-rose-laurel-v1', 'إطار الورد الهادئ',      '/accessories/championship/rose-laurel.svg', 'rose',   '{"frame_style":"classic_minimal"}'::jsonb),
  ('famo-aurora-v1',              'إطار الشفق الهادئ',      '/accessories/championship/aurora.svg',      'teal',   '{"frame_style":"classic_minimal"}'::jsonb),
  ('famo-velvet-v1',              'إطار المخمل الهادي',     '/accessories/championship/velvet.svg',      'violet', '{"frame_style":"classic_minimal"}'::jsonb),
  ('famo-regalia-v1',             'إطار الشمبانيا الملكي',  '/accessories/collection/regalia.svg',       'gold',   '{"frame_style":"classic_minimal"}'::jsonb),
  ('famo-starkeeper-v1',          'شارة حارس النجوم',       '/accessories/collection/starkeeper.svg',    'gold',   '{}'::jsonb),
  ('famo-rose-voice-v1',          'شارة صوت الورد',         '/accessories/collection/rose-voice.svg',    'rose',   '{}'::jsonb),
  ('famo-royal-mark-v1',          'الوسام الملكي',          '/accessories/collection/royal-mark.svg',    'violet', '{}'::jsonb),
  ('famo-rose-chat-v1',           'همسة الورد',             '/accessories/collection/rose-chat.svg',     'rose',   '{"bg":"linear-gradient(130deg,#fff1f7,#f6d1e4)","border":"#d78bb0","text":"#462c3c"}'::jsonb),
  ('famo-ocean-chat-v1',          'صدى المحيط',             '/accessories/collection/ocean-chat.svg',    'teal',   '{"bg":"linear-gradient(130deg,#f0fdff,#bae6fd)","border":"#38bdf8","text":"#0c4a6e"}'::jsonb),
  ('famo-midnight-chat-v1',       'ليل النجوم',             '/accessories/collection/midnight-chat.svg', 'violet', '{"bg":"linear-gradient(130deg,#1e1b4b,#312e81)","border":"#a78bfa","text":"#f5f3ff"}'::jsonb),
  ('famo-rose-roadster-v1',       'رودستر الورد الكلاسيكي', '/accessories/collection/rose-roadster.svg', 'rose',   '{"motion":"hyper_drift","accent":"#f472b6"}'::jsonb),
  ('famo-aurora-coupe-v1',        'كوبيه الشفق',            '/accessories/collection/aurora-coupe.svg',  'teal',   '{"motion":"hyper_drift","accent":"#2dd4bf"}'::jsonb),
  ('famo-royal-airship-v1',       'المنطاد الملكي السماوي', '/accessories/collection/royal-airship.svg', 'gold',   '{"motion":"sky_descent","accent":"#f59e0b"}'::jsonb)
) AS v(item_code, name_ar, image_url, tone, style_meta)
WHERE sc.item_code = v.item_code;

-- ============================================================================
-- 2. SEED 26 NEW LUXURY STORE COSMETICS & ENTRANCE VEHICLES
-- ============================================================================
DO $seed_store$
DECLARE
  v_rec record;
  v_manifest jsonb;
  v_surfaces text[];
  v_avail text[];
BEGIN
  FOR v_rec IN
    SELECT *
    FROM (VALUES
      -- 5 Classic Minimalist Avatar Frames (total 12 frames)
      ('27fb7b7c-3c61-4faf-802f-7772cd45a4b9'::uuid, 'famo-classic-gold-line-v1',  'accessory',    'frame',       'avatar_frame', 'Classic 24K Line',     'خط الذهب الكلاسيكي',     'coins', 2000,  2.00, NULL::integer, 3,  'gold',     '/accessories/collection/classic-gold-line.svg',  '/accessories/collection/classic-gold-line.png',  41291, 'b98ed3757d1287a13aae029ed9e51654408e74cdf9e2522092b74f10cd78f7c2', '{"frame_style":"classic_minimal"}'::jsonb),
      ('accd6201-b9ad-4b6f-8fb3-0bf80b0019f6'::uuid, 'famo-platinum-silk-v1',      'accessory',    'frame',       'avatar_frame', 'Platinum Silk',        'حرير البلاتين الهادئ',    'coins', 2200,  2.20, NULL::integer, 4,  'silver',   '/accessories/collection/platinum-silk.svg',      '/accessories/collection/platinum-silk.png',      49475, '302417b34d14f30277a8cc072ad5f3b9b28e859771cbf3fd1f8f8248731f935b', '{"frame_style":"classic_minimal"}'::jsonb),
      ('08cdcda8-7a26-4e81-85ee-2c553992e475'::uuid, 'famo-pearl-blush-v1',        'accessory',    'frame',       'avatar_frame', 'Pearl Blush',          'لؤلؤ الورد الهادئ',       'coins', 2400,  2.40, NULL::integer, 5,  'rose',     '/accessories/collection/pearl-blush.svg',        '/accessories/collection/pearl-blush.png',        39875, 'faaa6a4ce10c80cc82a6b9ef0c243965b28d81824056bc035f58bb48f43436af', '{"frame_style":"classic_minimal"}'::jsonb),
      ('436b9ab3-5927-4aa7-8df6-b4c1f9bd8c60'::uuid, 'famo-emerald-calm-v1',       'accessory',    'frame',       'avatar_frame', 'Emerald Calm',         'الزمرد الكلاسيكي الهادئ', 'coins', 2800,  2.80, NULL::integer, 6,  'emerald',  '/accessories/collection/emerald-calm.svg',       '/accessories/collection/emerald-calm.png',       51898, '19075ae7a3e472d818f297182320d91fc7897a2ef398b1143b760509bb4bde01', '{"frame_style":"classic_minimal"}'::jsonb),
      ('d3b3f3fd-e4c9-4e80-8f20-acc7291e83d3'::uuid, 'famo-obsidian-noir-v1',      'accessory',    'frame',       'avatar_frame', 'Obsidian Noir',        'الأوبسيديان الداكن VIP',  'vip',   NULL,  NULL, 3,             14, 'obsidian', '/accessories/collection/obsidian-noir.svg',      '/accessories/collection/obsidian-noir.png',      49839, '46a7e8fc7ced572f9b84b9ddc44e4d5c128a205706e34f2e2ccb461cdf7ffdf9', '{"frame_style":"classic_minimal"}'::jsonb),
      -- 7 Multi-Theme Badges (total 10 badges)
      ('de5ded9e-0b0f-4336-86e9-83969febae03'::uuid, 'famo-golden-crest-v1',       'badge',        'badge',       'badge',        'Golden Crest',         'شعار التاج الذهبي',       'coins', 1500,  1.50, NULL::integer, 7,  'gold',     '/accessories/collection/golden-crest.svg',       '/accessories/collection/golden-crest.png',       27725, 'e9ad26db9b5bef602e1260b2e505bca7f148db1efb4249ffed310c5cb78211ed', '{}'::jsonb),
      ('cc0b80c2-b741-4619-8904-0ccf1caec100'::uuid, 'famo-neon-pulse-badge-v1',   'badge',        'badge',       'badge',        'Neon Pulse',           'شارة النبض النيون',       'coins', 1600,  1.60, NULL::integer, 8,  'neon',     '/accessories/collection/neon-pulse-badge.svg',   '/accessories/collection/neon-pulse-badge.png',   22244, '0b0e6703aa638043ea8248f6c414999793b109f801365f6bc3c511d01feb75fc', '{}'::jsonb),
      ('9675d679-5f9c-4017-8523-70cb5f579432'::uuid, 'famo-velvet-heart-v1',       'badge',        'badge',       'badge',        'Velvet Heart',         'شارة القلب المخملي',      'coins', 1700,  1.70, NULL::integer, 9,  'rose',     '/accessories/collection/velvet-heart.svg',       '/accessories/collection/velvet-heart.png',       11864, '5ba638fdd72efd9eba92bcbfabdf18b1ea059535dd65fe7425b7788e9f93c216', '{}'::jsonb),
      ('7205862d-02ba-44ac-8338-71357274000f'::uuid, 'famo-emerald-shield-v1',     'badge',        'badge',       'badge',        'Emerald Shield',       'درع الزمرد الملكي',       'coins', 1900,  1.90, NULL::integer, 10, 'emerald',  '/accessories/collection/emerald-shield.svg',     '/accessories/collection/emerald-shield.png',     17321, 'd72e6042a709306836fb5fb8e56acc5ecd058f0637cc3b0f3b1a1e309a44e889', '{}'::jsonb),
      ('1a0f79c0-128c-4afd-8746-e9da28287296'::uuid, 'famo-sapphire-star-v1',      'badge',        'badge',       'badge',        'Sapphire Star',        'نجمة الياقوت الأزرق',     'coins', 2100,  2.10, NULL::integer, 11, 'sapphire', '/accessories/collection/sapphire-star.svg',      '/accessories/collection/sapphire-star.png',      16382, 'fd6f084dcc50fc0a2a2e4dc05508f7b369173e7ceef8e41f3cf09194d9d86d85', '{}'::jsonb),
      ('301b743c-4691-4200-8993-0ade7d92541a'::uuid, 'famo-obsidian-crown-v1',     'badge',        'badge',       'badge',        'Obsidian Crown',       'تاج الأوبسيديان VIP',     'vip',   NULL,  NULL, 2,             15, 'obsidian', '/accessories/collection/obsidian-crown.svg',     '/accessories/collection/obsidian-crown.png',     19848, '1b43f7cd970783752d24df8a0e86cae70ac58314dd16679d11356acecd100fbc', '{}'::jsonb),
      ('e59cccf7-d9af-4278-8907-093343cfaf3f'::uuid, 'famo-diamond-wings-v1',      'badge',        'badge',       'badge',        'Diamond Wings',        'أجنحة الألماس VIP',       'vip',   NULL,  NULL, 4,             16, 'silver',   '/accessories/collection/diamond-wings.svg',      '/accessories/collection/diamond-wings.png',      9734,  'd7c3ef1c9051dbed6e41e5447cc61fca0ce828fd367c88881b48f25d186207b0', '{}'::jsonb),
      -- 7 Multi-Theme Chat Bubbles (total 10 bubbles)
      ('44ac07fa-e7b1-4f5b-8e2e-f4805e09d673'::uuid, 'famo-pearl-minimal-chat-v1', 'chat-bubble',  'chat_bubble', 'chat_bubble',  'Pearl Minimal',        'فقاعة اللؤلؤ الهادئة',    'coins', 1600,  1.60, NULL::integer, 12, 'pearl',    '/accessories/collection/pearl-minimal-chat.svg', '/accessories/collection/pearl-minimal-chat.png', 9474,  '61ad41e441bfb3a119e3df6405a0416b4c23a3335b7f52acf36f90113596c227', '{"bg":"linear-gradient(130deg,#ffffff,#f1f5f9)","border":"#cbd5e1","text":"#1e293b"}'::jsonb),
      ('f0415892-da82-409c-8236-daccca3a3f2d'::uuid, 'famo-royal-gold-chat-v1',    'chat-bubble',  'chat_bubble', 'chat_bubble',  'Royal Gold Bubble',    'فقاعة الذهب الملكي',      'coins', 1800,  1.80, NULL::integer, 13, 'gold',     '/accessories/collection/royal-gold-chat.svg',    '/accessories/collection/royal-gold-chat.png',    12727, 'de022c8d1d35e44ca6786ff4824b176e043ef900abd68b57fd9b3295b2c1e316', '{"bg":"linear-gradient(130deg,#fffbeb,#fde68a)","border":"#d97706","text":"#78350f"}'::jsonb),
      ('12c93e0f-ae00-46fe-84d2-3d8205d729be'::uuid, 'famo-sunset-blush-chat-v1',  'chat-bubble',  'chat_bubble', 'chat_bubble',  'Sunset Blush',         'فقاعة غسق الورد',         'coins', 1900,  1.90, NULL::integer, 14, 'rose',     '/accessories/collection/sunset-blush-chat.svg',  '/accessories/collection/sunset-blush-chat.png',  13054, 'fe2aeb1d998dcc73e3e4fd81fd42ef406c67e1fe86addeb0dddc40b9aba4ac5d', '{"bg":"linear-gradient(130deg,#fff7ed,#fed7aa)","border":"#f97316","text":"#9a3412"}'::jsonb),
      ('e1826c08-6823-41e7-8f26-ea5f3502628e'::uuid, 'famo-emerald-silk-chat-v1',  'chat-bubble',  'chat_bubble', 'chat_bubble',  'Emerald Silk Bubble',  'فقاعة حرير الزمرد',       'coins', 2000,  2.00, NULL::integer, 15, 'emerald',  '/accessories/collection/emerald-silk-chat.svg',  '/accessories/collection/emerald-silk-chat.png',  12509, '597126936fd68a0a64e8cc848fb0117644186e95be66d08f31fe7258fdec17d9', '{"bg":"linear-gradient(130deg,#ecfdf5,#a7f3d0)","border":"#10b981","text":"#064e3b"}'::jsonb),
      ('2f61a88d-4eb9-4f65-8289-a07ea04b0290'::uuid, 'famo-neon-cyber-chat-v1',    'chat-bubble',  'chat_bubble', 'chat_bubble',  'Neon Cyber Bubble',    'فقاعة السايبر النيون',    'coins', 2200,  2.20, NULL::integer, 16, 'neon',     '/accessories/collection/neon-cyber-chat.svg',    '/accessories/collection/neon-cyber-chat.png',    11609, '4cdcf4b59f97b676f6783e9dcde979943c591c23604ef93a85da939134b60df7', '{"bg":"linear-gradient(130deg,#090d16,#1e1b4b)","border":"#22d3ee","text":"#e0f2fe"}'::jsonb),
      ('d9d7f3be-1699-4f2f-86d9-1384df5f766e'::uuid, 'famo-obsidian-luxe-chat-v1', 'chat-bubble',  'chat_bubble', 'chat_bubble',  'Obsidian Luxe Bubble', 'فقاعة الأوبسيديان VIP',   'vip',   NULL,  NULL, 3,             17, 'obsidian', '/accessories/collection/obsidian-luxe-chat.svg', '/accessories/collection/obsidian-luxe-chat.png', 10501, 'ad211b0854422ce7029bfb8051218792bca184636c92325f27178e1f95cebc77', '{"bg":"linear-gradient(130deg,#111827,#1f2937)","border":"#d4af37","text":"#fef3c7"}'::jsonb),
      ('90929022-45a2-4187-896f-36ab65f114b8'::uuid, 'famo-celestial-aurora-chat-v1','chat-bubble','chat_bubble', 'chat_bubble', 'Celestial Aurora Bubble','فقاعة الشفق السماوي VIP', 'vip',   NULL,  NULL, 4,             18, 'sapphire', '/accessories/collection/celestial-aurora-chat.svg','/accessories/collection/celestial-aurora-chat.png',12981,'a8dba7cf63e74f0278474ffd6c32aefbca6cdba3875f4223ed4cb3edd37b3da3','{"bg":"linear-gradient(130deg,#0c4a6e,#4c1d95)","border":"#60a5fa","text":"#f0f9ff"}'::jsonb),
      -- 7 Interactive Luxury Vehicles (total 10 vehicles)
      ('a670450a-0a38-42ee-804c-4dcfb85e22ad'::uuid, 'famo-phantom-gt-v1',         'vehicle',      'vehicle',     'vehicle',      'Phantom Gold GT',      'فانتوم الذهبية GT',       'coins', 7500,  7.50, NULL::integer, 19, 'gold',     '/accessories/collection/phantom-gt.svg',         '/accessories/collection/phantom-gt.png',         25965, '21c20d8e9e51a8c2529b41f65ffbab1adc83608946680c2e1f3db1228380ab11', '{"motion":"hyper_drift","accent":"#f59e0b"}'::jsonb),
      ('6a8c382f-c365-43e8-83b4-73cb4858ba95'::uuid, 'famo-crimson-ferrari-v1',    'vehicle',      'vehicle',     'vehicle',      'Crimson Hypercar',     'السيارة القرمزية الفائقة','coins', 8000,  8.00, NULL::integer, 20, 'rose',     '/accessories/collection/crimson-ferrari.svg',    '/accessories/collection/crimson-ferrari.png',    13784, '812fdd886c529a4ed72175d498f015b1e03baf661bb6ec5ca304306884db9e7a', '{"motion":"hyper_drift","accent":"#ef4444"}'::jsonb),
      ('54c0ad98-4b3b-4f3a-854b-a94cd850d6f4'::uuid, 'famo-neon-cyberblade-v1',    'vehicle',      'vehicle',     'vehicle',      'Neon Cyberblade',      'مركبة النيون المستقبلية', 'coins', 9000,  9.00, NULL::integer, 21, 'neon',     '/accessories/collection/neon-cyberblade.svg',    '/accessories/collection/neon-cyberblade.png',    18437, 'ba539eb7676eeb6e32ae4bd3cbf1955a6a548518654aa9f163dba6746110d986', '{"motion":"cyber_warp","accent":"#22d3ee"}'::jsonb),
      ('9a75b39c-bc43-4f97-8176-3d13987e0921'::uuid, 'famo-imperial-yacht-v1',     'vehicle',      'vehicle',     'vehicle',      'Imperial Yacht',       'اليخت الإمبراطوري',       'coins', 12000, 12.00,NULL::integer, 22, 'sapphire', '/accessories/collection/imperial-yacht.svg',     '/accessories/collection/imperial-yacht.png',     9179,  'cd78c92e9eb699ef0818354d48522c36273eb28a85698b6b7bb19421ff62ef50', '{"motion":"ocean_wave","accent":"#38bdf8"}'::jsonb),
      ('204b4ddb-59e1-458c-8a58-fbdcfb587c3c'::uuid, 'famo-sky-falcon-jet-v1',     'vehicle',      'vehicle',     'vehicle',      'Sky Falcon Jet',       'طائرة الصقر الخاصة',      'coins', 15000, 15.00,NULL::integer, 23, 'silver',   '/accessories/collection/sky-falcon-jet.svg',     '/accessories/collection/sky-falcon-jet.png',     16852, 'af40969c0e38edd603296c915b68cc93c48cd3f237f78a48cfc614d823ed0b19', '{"motion":"sky_descent","accent":"#e2e8f0"}'::jsonb),
      ('450999b9-1eb4-4454-839e-28a1c9a8e3bc'::uuid, 'famo-emerald-carriage-v1',   'vehicle',      'vehicle',     'vehicle',      'Emerald Carriage',     'عربة الزمرد الملكية VIP', 'vip',   NULL,  NULL, 3,             24, 'emerald',  '/accessories/collection/emerald-carriage.svg',   '/accessories/collection/emerald-carriage.png',   21267, 'b3d912795ec1476a3a4a5efed1e5c43f463c34f39a377c09579bbc7462a60144', '{"motion":"royal_glide","accent":"#10b981"}'::jsonb),
      ('d4a2dd64-7356-4fd3-850f-51f8124c77b9'::uuid, 'famo-celestial-pegasus-v1',  'vehicle',      'vehicle',     'vehicle',      'Celestial Pegasus',    'بيغاسوس السماوي VIP',     'vip',   NULL,  NULL, 5,             25, 'gold',     '/accessories/collection/celestial-pegasus.svg',  '/accessories/collection/celestial-pegasus.png',  16304, 'c699b8cc48edf6460aaaae97c414ed56f15777da41d9e7b56c2d62e6138e9848', '{"motion":"celestial_flight","accent":"#fbbf24"}'::jsonb)
    ) AS t(vid, code, family, slot, subtype, name_en, name_ar, acq, price_coins, price_usd, min_vip, sort_order, tone, svg_url, png_url, png_bytes, png_sha, style_meta)
  LOOP
    v_surfaces := CASE v_rec.slot
      WHEN 'chat_bubble' THEN ARRAY['chat']::text[]
      WHEN 'vehicle' THEN ARRAY['voice-room', 'classic-live']::text[]
      ELSE ARRAY['profile']::text[]
    END;

    v_avail := CASE v_rec.acq
      WHEN 'vip' THEN ARRAY['vip','exclusive','never-purchasable']::text[]
      WHEN 'reward' THEN ARRAY['reward-only','never-purchasable']::text[]
      ELSE ARRAY['general']::text[]
    END;

    v_manifest := jsonb_build_object(
      'schemaVersion', 1,
      'assets', jsonb_build_array(
        jsonb_build_object(
          'id', 'thumbnail',
          'role', 'thumbnail',
          'variant', 'universal',
          'uri', v_rec.png_url,
          'mime', 'image/png',
          'width', 480,
          'height', 480,
          'bytes', v_rec.png_bytes,
          'sha256', v_rec.png_sha
        )
      )
    );

    IF NOT EXISTS (SELECT 1 FROM famo_private.virtual_items WHERE id = v_rec.vid OR code = v_rec.code) THEN
      INSERT INTO famo_private.virtual_items (id, code, family, status)
      VALUES (v_rec.vid, v_rec.code, v_rec.family, 'active');

      INSERT INTO famo_private.virtual_item_revisions (
        item_id, revision, display_name, description, surfaces, availability, asset_manifest, source_rights
      )
      VALUES (
        v_rec.vid,
        1,
        v_rec.name_en,
        'FAMO Phase 8 luxury catalog design.',
        v_surfaces,
        v_avail,
        v_manifest,
        'Original FAMO platform artwork created in repository.'
      );
    END IF;

    INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
    SELECT vi.id, 1, v_rec.slot
    FROM famo_private.virtual_items vi
    WHERE vi.code = v_rec.code
    ON CONFLICT (item_id, revision) DO UPDATE SET slot = EXCLUDED.slot;

    INSERT INTO public.store_catalog_items (
      item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar, image_url,
      tone, style_meta, acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order
    )
    SELECT
      v_rec.code, vi.id, 1, v_rec.slot, v_rec.subtype, v_rec.name_en, v_rec.name_ar, v_rec.svg_url,
      v_rec.tone, v_rec.style_meta, v_rec.acq, v_rec.price_coins, v_rec.price_usd, v_rec.min_vip, true, v_rec.sort_order
    FROM famo_private.virtual_items vi
    WHERE vi.code = v_rec.code
    ON CONFLICT (item_code) DO UPDATE SET
      name_en = EXCLUDED.name_en,
      name_ar = EXCLUDED.name_ar,
      image_url = EXCLUDED.image_url,
      tone = EXCLUDED.tone,
      style_meta = EXCLUDED.style_meta,
      acquisition_mode = EXCLUDED.acquisition_mode,
      price_coins = EXCLUDED.price_coins,
      price_usd = EXCLUDED.price_usd,
      min_vip_tier = EXCLUDED.min_vip_tier,
      is_active = true,
      sort_order = EXCLUDED.sort_order,
      updated_at = now();
  END LOOP;
END $seed_store$;

-- Backfill newly added VIP store entitlements for any currently active VIP members
DO $vip_backfill$
DECLARE
  v_prof record;
  v_item record;
  v_next_ord integer;
  v_vip_ns constant uuid := '00000000-0000-0000-0000-000000000702'::uuid;
BEGIN
  FOR v_prof IN
    SELECT p.id, COALESCE(p.vip_number, 1)::integer AS tier, p.vip_until
    FROM public.profiles p
    WHERE COALESCE(p.is_vip, false) = true
      AND p.vip_until IS NOT NULL
      AND p.vip_until > now()
  LOOP
    FOR v_item IN
      SELECT sc.virtual_item_id, sc.revision, sc.item_code
      FROM public.store_catalog_items sc
      WHERE sc.acquisition_mode = 'vip'
        AND sc.is_active = true
        AND COALESCE(sc.min_vip_tier, 1) <= v_prof.tier
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM famo_private.cosmetic_awards ca
        WHERE ca.user_id = v_prof.id
          AND ca.item_id = v_item.virtual_item_id
          AND ca.revoked_at IS NULL
          AND (ca.expires_at IS NULL OR ca.expires_at > now())
      ) THEN
        SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
        INTO v_next_ord
        FROM famo_private.cosmetic_awards ca
        WHERE ca.competition_id = v_vip_ns
          AND ca.mode = 'vip_entitlement'
          AND ca.user_id = v_prof.id
          AND ca.rule_id = v_item.virtual_item_id;

        INSERT INTO famo_private.cosmetic_awards (
          user_id, competition_id, mode, rule_id, reward_ordinal,
          item_id, revision, context, granted_at, expires_at
        )
        VALUES (
          v_prof.id,
          v_vip_ns,
          'vip_entitlement',
          v_item.virtual_item_id,
          v_next_ord,
          v_item.virtual_item_id,
          v_item.revision,
          jsonb_build_object('vip_tier', v_prof.tier, 'source', 'phase8_vip_backfill'),
          now(),
          v_prof.vip_until
        );
      END IF;
    END LOOP;
  END LOOP;
END $vip_backfill$;

-- ============================================================================
-- 3. UPGRADE COSMETIC INVENTORY & APPEARANCE READERS (SUPPORT 'vehicle' + 'broadcast')
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cosmetic_inventory_read()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare actor uuid; result jsonb; stamp timestamptz;
begin
  actor = famo_competitions.require_viewer();
  stamp = clock_timestamp();
  perform set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);
  select jsonb_build_object(
    'user_id', actor,
    'revision', coalesce(l.revision, 0)::text,
    'server_time', stamp,
    'purchase_enabled', true,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'award_id', g.id,
          'item_id', g.item_id,
          'item_code', i.code,
          'revision', g.revision,
          'slot', s.slot,
          'mode', g.mode,
          'name', coalesce(sci.name_en, r.display_name),
          'name_ar', coalesce(sci.name_ar, sci.name_en, r.display_name),
          'tone', coalesce(sci.tone, 'gold'),
          'style_meta', coalesce(sci.style_meta, '{}'::jsonb),
          'image_url', coalesce(sci.image_url, (
            select x->>'uri'
            from jsonb_array_elements(r.asset_manifest->'assets') x
            where x->>'role' = 'thumbnail'
            limit 1
          )),
          'granted_at', g.granted_at,
          'expires_at', g.expires_at,
          'available', g.revoked_at is null and i.status = 'active' and (g.expires_at is null or g.expires_at > stamp),
          'equipped', l.slots->>s.slot = g.id::text and g.revoked_at is null and i.status = 'active' and (g.expires_at is null or g.expires_at > stamp)
        )
        order by g.granted_at, g.id
      )
      from famo_private.cosmetic_awards g
      join famo_private.cosmetic_slots s using (item_id, revision)
      join famo_private.virtual_items i on i.id = g.item_id
      join famo_private.virtual_item_revisions r using (item_id, revision)
      left join public.store_catalog_items sci on sci.item_code = i.code
      where g.user_id = actor
    ), '[]')
  )
  into result
  from (select 1) seed
  left join famo_private.cosmetic_loadouts l on l.user_id = actor;
  return result;
end
$function$;

CREATE OR REPLACE FUNCTION public.cosmetic_appearance_read(
  p_surface text,
  p_context uuid,
  p_targets uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '4s'
SET lock_timeout TO '2s'
AS $body$
declare
  actor uuid;
  items jsonb;
  ttl integer;
  stamp timestamptz;
begin
  actor = famo_competitions.require_viewer();
  perform set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  if p_surface is null
     or p_surface not in ('profile', 'thread', 'room', 'broadcast')
     or p_context is null
     or p_targets is null
     or coalesce(array_ndims(p_targets), 1) <> 1
     or cardinality(p_targets) > 50
     or array_position(p_targets, null) is not null
  then
    raise exception 'cosmetic_context_invalid' using errcode = '22023';
  end if;

  if p_surface = 'profile' and (cardinality(p_targets) <> 1 or p_targets[1] <> p_context) then
    raise exception 'cosmetic_context_invalid' using errcode = '22023';
  end if;

  if p_surface = 'thread' and not exists (
    select 1 from public.threads t
    where t.id = p_context
      and actor in (t.user_a, t.user_b)
      and famo_identity.account_ok(t.user_a)
      and famo_identity.account_ok(t.user_b)
      and famo_private.connections_allowed(t.user_a, t.user_b)
  ) then
    raise exception 'cosmetic_context_denied' using errcode = '42501';
  end if;

  if p_surface = 'room' and public.room_admission_access(p_context) is distinct from true then
    raise exception 'cosmetic_context_denied' using errcode = '42501';
  end if;

  if p_surface = 'broadcast' and not exists (
    select 1 from famo_private.broadcasts b
    where b.id = p_context
      and famo_private.broadcast_allowed(actor, b)
  ) then
    raise exception 'cosmetic_context_denied' using errcode = '42501';
  end if;

  stamp = clock_timestamp();
  select
    coalesce(jsonb_agg(x.payload order by x.user_id, x.slot), '[]'),
    coalesce(min(x.ttl), 5000)
  into items, ttl
  from (
    select
      l.user_id,
      s.slot,
      jsonb_build_object(
        'user_id', l.user_id,
        'slot', s.slot,
        'item_id', g.item_id,
        'item_code', i.code,
        'revision', g.revision,
        'name', coalesce(sci.name_en, r.display_name),
        'name_ar', coalesce(sci.name_ar, sci.name_en, r.display_name),
        'tone', coalesce(sci.tone, 'gold'),
        'style_meta', coalesce(sci.style_meta, '{}'::jsonb),
        'image_url', coalesce(sci.image_url, (
          select a->>'uri'
          from jsonb_array_elements(r.asset_manifest->'assets') a
          where a->>'role' = 'thumbnail'
          limit 1
        ))
      ) payload,
      case
        when g.expires_at is null then 5000
        else least(5000, greatest(0, floor(extract(epoch from (g.expires_at - stamp)) * 1000)))::integer
      end ttl
    from famo_private.cosmetic_loadouts l
    join famo_private.cosmetic_awards g on g.user_id = l.user_id
    join famo_private.cosmetic_slots s
      on s.item_id = g.item_id
     and s.revision = g.revision
     and l.slots->>s.slot = g.id::text
    join famo_private.virtual_items i on i.id = g.item_id and i.status = 'active'
    join famo_private.virtual_item_revisions r on r.item_id = g.item_id and r.revision = g.revision
    left join public.store_catalog_items sci on sci.item_code = i.code
    where l.user_id = any(p_targets)
      and famo_identity.can_disclose(l.user_id)
      and (s.slot <> 'frame' or famo_identity.profile_photo_visible(l.user_id))
      and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > stamp)
      and (
        p_surface = 'profile'
        or (
          p_surface = 'thread'
          and exists (
            select 1 from public.threads t
            where t.id = p_context and l.user_id in (t.user_a, t.user_b)
          )
        )
        or (
          p_surface = 'room'
          and (
            exists (select 1 from public.live_room_participants p where p.room_id = p_context and p.user_id = l.user_id)
            or exists (select 1 from public.live_room_presence pr where pr.room_id = p_context and pr.user_id = l.user_id)
            or exists (select 1 from public.live_room_messages m where m.room_id = p_context and m.sender_user_id = l.user_id and m.deleted_at is null)
          )
        )
        or (
          p_surface = 'broadcast'
          and (
            exists (select 1 from famo_private.broadcasts b where b.id = p_context and b.host_id = l.user_id)
            or exists (select 1 from famo_private.broadcast_members bm where bm.broadcast_id = p_context and bm.user_id = l.user_id and bm.admitted = true)
            or exists (select 1 from famo_private.broadcast_presence bp where bp.broadcast_id = p_context and bp.user_id = l.user_id and bp.connected = true)
            or exists (select 1 from famo_private.broadcast_chat bc where bc.broadcast_id = p_context and bc.sender_id = l.user_id and bc.deleted_at is null)
          )
        )
      )
  ) x;

  return jsonb_build_object(
    'viewer_id', actor,
    'surface', p_surface,
    'context_id', p_context,
    'items', items,
    'valid_for_ms', ttl
  );
end
$body$;

CREATE OR REPLACE FUNCTION public.cosmetic_appearance_watch(
  p_surface text,
  p_context uuid,
  p_targets uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '4s'
SET lock_timeout TO '2s'
AS $f$
declare actor uuid; result jsonb;
begin
  actor = famo_competitions.require_viewer();
  insert into public.cosmetic_invalidations(viewer_id) values(actor) on conflict(viewer_id) do nothing;
  perform 1 from public.cosmetic_invalidations where viewer_id = actor for update;

  result = public.cosmetic_appearance_read(p_surface, p_context, p_targets);

  delete from famo_private.cosmetic_watchers where viewer_id = actor and expires_at < clock_timestamp();
  delete from famo_private.cosmetic_watchers where viewer_id = actor and surface = p_surface and context_id = p_context;

  if (select count(*) from famo_private.cosmetic_watchers where viewer_id = actor) + cardinality(p_targets) > 500 then
    return result;
  end if;

  insert into famo_private.cosmetic_watchers
  select actor, p_surface, p_context, t, clock_timestamp() + interval '15 seconds'
  from (select distinct unnest(p_targets) as t) requested
  where famo_identity.can_disclose(t)
    and (
      p_surface = 'profile'
      or (p_surface = 'thread' and exists(select 1 from public.threads x where x.id = p_context and t in (x.user_a, x.user_b)))
      or (p_surface = 'room' and (
        exists(select 1 from public.live_room_participants x where x.room_id = p_context and x.user_id = t)
        or exists(select 1 from public.live_room_presence x where x.room_id = p_context and x.user_id = t)
        or exists(select 1 from public.live_room_messages x where x.room_id = p_context and x.sender_user_id = t and x.deleted_at is null)
      ))
      or (p_surface = 'broadcast' and (
        exists(select 1 from famo_private.broadcasts b where b.id = p_context and b.host_id = t)
        or exists(select 1 from famo_private.broadcast_members bm where bm.broadcast_id = p_context and bm.user_id = t and bm.admitted = true)
        or exists(select 1 from famo_private.broadcast_presence bp where bp.broadcast_id = p_context and bp.user_id = t and bp.connected = true)
        or exists(select 1 from famo_private.broadcast_chat bc where bc.broadcast_id = p_context and bc.sender_id = t and bc.deleted_at is null)
      ))
    )
  on conflict(viewer_id, surface, context_id, target_id) do update set expires_at = excluded.expires_at;

  insert into public.cosmetic_invalidations(viewer_id) values(actor) on conflict do nothing;
  return result;
end
$f$;

-- ============================================================================
-- 4. SEED 40 MULTI-TIER & LIVE FACE-INTERACTIVE AR GIFTS INTO public.gift_catalog
-- ============================================================================
INSERT INTO public.gift_catalog (
  code, name_en, name_ar, icon_url, animation_asset_url, animation_asset_type,
  cost, gems_awarded, reward_level, category,
  is_vip_only, is_lucky, is_exclusive, bag_only,
  is_active, is_room_gift_enabled, is_profile_gift_enabled,
  show_in_room_chat, show_in_room_overlay, show_in_global_ticker,
  effect_level, animation_type, animation_duration_ms, display_size,
  sort_order, metadata
)
VALUES
  -- 10 Small Gifts (15 - 99 Coins)
  ('FAMO_ESPRESSO',         'Arabic Coffee',         'قهوة عربية فاخرة',     '/gifts/phase8/espresso-cup.svg',      '/gifts/phase8/espresso-cup.svg',      'image/svg+xml', 15,    15,    1,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2400, 'small', 201, '{"tier_group":"small","theme":"classic"}'::jsonb),
  ('FAMO_VELVET_TULIP',     'Velvet Tulip',          'زهرة التوليب',          '/gifts/phase8/velvet-tulip.svg',      '/gifts/phase8/velvet-tulip.svg',      'image/svg+xml', 25,    25,    2,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2400, 'small', 202, '{"tier_group":"small","theme":"romantic"}'::jsonb),
  ('FAMO_SPARKLE_HEART',    'Sparkle Heart',         'قلب متلألئ',            '/gifts/phase8/finger-heart.svg',      '/gifts/phase8/finger-heart.svg',      'image/svg+xml', 35,    35,    3,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2500, 'small', 203, '{"tier_group":"small","theme":"romantic"}'::jsonb),
  ('FAMO_GOLD_BUTTERFLY',   'Golden Butterfly',      'فراشة ذهبية',           '/gifts/phase8/golden-butterfly.svg',  '/gifts/phase8/golden-butterfly.svg',  'image/svg+xml', 49,    49,    4,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2500, 'small', 204, '{"tier_group":"small","theme":"royal"}'::jsonb),
  ('FAMO_SWISS_CHOC',       'Luxury Chocolate',      'شوكولاتة فاخرة',        '/gifts/phase8/luxury-chocolate.svg',  '/gifts/phase8/luxury-chocolate.svg',  'image/svg+xml', 59,    59,    5,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2500, 'small', 205, '{"tier_group":"small","theme":"classic"}'::jsonb),
  ('FAMO_STAR_WAND',        'Starlight Wand',        'عصا النجوم',            '/gifts/phase8/sparkler-wand.svg',     '/gifts/phase8/sparkler-wand.svg',     'image/svg+xml', 69,    69,    6,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'sparkle',    2600, 'small', 206, '{"tier_group":"small","theme":"neon"}'::jsonb),
  ('FAMO_OUD_PERFUME',      'Royal Oud Perfume',     'عطر العود الملكي',      '/gifts/phase8/perfume-mist.svg',      '/gifts/phase8/perfume-mist.svg',      'image/svg+xml', 79,    79,    7,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'sparkle',    2600, 'small', 207, '{"tier_group":"small","theme":"royal"}'::jsonb),
  ('FAMO_LOVE_LETTER',      'Golden Love Note',      'رسالة حب ذهبية',        '/gifts/phase8/love-letter.svg',       '/gifts/phase8/love-letter.svg',       'image/svg+xml', 85,    85,    8,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'floating',   2600, 'small', 208, '{"tier_group":"small","theme":"romantic"}'::jsonb),
  ('FAMO_CRYSTAL_FEATHER',  'Crystal Feather',       'ريشة الكريستال',        '/gifts/phase8/crystal-feather.svg',   '/gifts/phase8/crystal-feather.svg',   'image/svg+xml', 95,    95,    9,  'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'sparkle',    2600, 'small', 209, '{"tier_group":"small","theme":"sapphire"}'::jsonb),
  ('FAMO_MOON_LANTERN',     'Crescent Lantern',      'فانوس القمر',           '/gifts/phase8/moon-lantern.svg',      '/gifts/phase8/moon-lantern.svg',      'image/svg+xml', 99,    99,    10, 'general', false, false, false, false, true, true, true,  true, true, false, 'small',  'sparkle',    2800, 'small', 210, '{"tier_group":"small","theme":"royal"}'::jsonb),

  -- 10 Medium Gifts (150 - 950 Coins)
  ('FAMO_ROYAL_BOUQUET',    'Imperial Rose Bouquet', 'باقة الورد الملكية',    '/gifts/phase8/royal-bouquet.svg',     '/gifts/phase8/royal-bouquet.svg',     'image/svg+xml', 150,   150,   11, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'burst',      3200, 'medium', 211, '{"tier_group":"medium","theme":"romantic"}'::jsonb),
  ('FAMO_NEON_HEADPHONES',  'Neon DJ Headphones',    'سماعات الدي جيه النيون','/gifts/phase8/neon-headphones.svg',   '/gifts/phase8/neon-headphones.svg',   'image/svg+xml', 220,   220,   12, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'sparkle',    3200, 'medium', 212, '{"tier_group":"medium","theme":"neon"}'::jsonb),
  ('FAMO_LUCKY_CHEST',      'Lucky Treasure Chest',  'صندوق الحظ السعيد',     '/gifts/phase8/lucky-chest.svg',       '/gifts/phase8/lucky-chest.svg',       'image/svg+xml', 300,   30,    13, 'general', false, true,  false, false, true, true, true,  true, true, false, 'medium', 'burst',      3200, 'medium', 213, '{"tier_group":"medium","theme":"royal"}'::jsonb),
  ('FAMO_MUSIC_BOX',        'Crystal Music Box',     'صندوق الموسيقى البلوري','/gifts/phase8/crystal-music-box.svg', '/gifts/phase8/crystal-music-box.svg', 'image/svg+xml', 399,   399,   14, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'sparkle',    3400, 'medium', 214, '{"tier_group":"medium","theme":"sapphire"}'::jsonb),
  ('FAMO_SHOOTING_STAR',    'Twin Shooting Stars',   'شهاب الأماني',          '/gifts/phase8/shooting-star.svg',     '/gifts/phase8/shooting-star.svg',     'image/svg+xml', 499,   499,   15, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'burst',      3400, 'medium', 215, '{"tier_group":"medium","theme":"neon"}'::jsonb),
  ('FAMO_GOLDEN_MIC',       '24K Golden Mic',        'المايك الذهبي الفاخر',  '/gifts/phase8/golden-mic.svg',        '/gifts/phase8/golden-mic.svg',        'image/svg+xml', 599,   599,   16, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'sparkle',    3500, 'medium', 216, '{"tier_group":"medium","theme":"royal"}'::jsonb),
  ('FAMO_SAPPHIRE_NECKLACE','Sapphire Necklace',     'قلادة الياقوت الأزرق',  '/gifts/phase8/sapphire-necklace.svg', '/gifts/phase8/sapphire-necklace.svg', 'image/svg+xml', 699,   699,   17, 'general', false, false, false, false, true, true, true,  true, true, false, 'medium', 'sparkle',    3500, 'medium', 217, '{"tier_group":"medium","theme":"sapphire"}'::jsonb),
  ('FAMO_FIREWORKS_SYMPH',  'Neon Fireworks',        'ألعاب نارية نيون',      '/gifts/phase8/fireworks-symphony.svg','/gifts/phase8/fireworks-symphony.svg','image/svg+xml', 799,   799,   18, 'general', false, false, false, false, true, true, true,  true, true, true,  'large',  'burst',      3600, 'large',  218, '{"tier_group":"medium","theme":"neon"}'::jsonb),
  ('FAMO_LUCKY_LAMP',       'Magic Genie Lamp',      'مصباح الأمنيات السحري', '/gifts/phase8/lucky-lamp.svg',        '/gifts/phase8/lucky-lamp.svg',        'image/svg+xml', 850,   85,    19, 'general', false, true,  false, false, true, true, true,  true, true, false, 'medium', 'burst',      3600, 'medium', 219, '{"tier_group":"medium","theme":"royal"}'::jsonb),
  ('FAMO_PLATINUM_RING',    'Platinum Diamond Ring', 'خاتم الألماس البلاتيني','/gifts/phase8/diamond-solitaire.svg', '/gifts/phase8/diamond-solitaire.svg', 'image/svg+xml', 950,   950,   20, 'general', false, false, false, false, true, true, true,  true, true, true,  'large',  'burst',      3800, 'large',  220, '{"tier_group":"medium","theme":"romantic"}'::jsonb),

  -- 10 Grand Luxury Gifts (1,800 - 30,000 Coins)
  ('FAMO_GOLD_BUGATTI',     'Golden Bugatti',        'بوغاتي الذهبية',        '/gifts/phase8/sports-hypercar.svg',   '/gifts/phase8/sports-hypercar.svg',   'image/svg+xml', 1800,  1800,  21, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 4800, 'large', 221, '{"tier_group":"grand","theme":"royal"}'::jsonb),
  ('FAMO_GOLDEN_PHOENIX',   'Phoenix Rebirth',       'طائر العنقاء الذهبي',   '/gifts/phase8/phoenix-rebirth.svg',   '/gifts/phase8/phoenix-rebirth.svg',   'image/svg+xml', 2800,  2800,  22, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 5000, 'large', 222, '{"tier_group":"grand","theme":"royal"}'::jsonb),
  ('FAMO_CYBER_DRAGON',     'Cyber Imperial Dragon', 'التنين الإمبراطوري',    '/gifts/phase8/neon-dragon.svg',       '/gifts/phase8/neon-dragon.svg',       'image/svg+xml', 4200,  4200,  23, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 5200, 'large', 223, '{"tier_group":"grand","theme":"neon"}'::jsonb),
  ('FAMO_EMPEROR_JET',      'Emperor Private Jet',   'طائرة الإمبراطور',      '/gifts/phase8/royal-jet.svg',         '/gifts/phase8/royal-jet.svg',         'image/svg+xml', 6000,  6000,  24, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 5500, 'large', 224, '{"tier_group":"grand","theme":"silver"}'::jsonb),
  ('FAMO_DIAMOND_PEGASUS',  'Diamond Pegasus',       'الحصان المجنح الماسي',  '/gifts/phase8/diamond-pegasus.svg',   '/gifts/phase8/diamond-pegasus.svg',   'image/svg+xml', 8500,  8500,  25, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 5500, 'large', 225, '{"tier_group":"grand","theme":"sapphire"}'::jsonb),
  ('FAMO_SUPER_YACHT',      'Imperial Super Yacht',  'اليخت السماوي العملاق', '/gifts/phase8/ocean-yacht.svg',       '/gifts/phase8/ocean-yacht.svg',       'image/svg+xml', 12000, 12000, 26, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 5800, 'large', 226, '{"tier_group":"grand","theme":"sapphire"}'::jsonb),
  ('FAMO_GALAXY_METEOR',    'Celestial Meteor',      'نيزك المجرة',           '/gifts/phase8/galaxy-meteor.svg',     '/gifts/phase8/galaxy-meteor.svg',     'image/svg+xml', 15000, 15000, 27, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 6000, 'large', 227, '{"tier_group":"grand","theme":"neon"}'::jsonb),
  ('FAMO_ROYAL_PALACE',     'Royal Crystal Palace',  'قصر الكريستال الملكي',  '/gifts/phase8/arabian-palace.svg',    '/gifts/phase8/arabian-palace.svg',    'image/svg+xml', 18000, 18000, 28, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 6200, 'large', 228, '{"tier_group":"grand","theme":"royal"}'::jsonb),
  ('FAMO_IMPERIAL_THRONE',  'Sovereign Throne',      'العرش الذهبي الملكي',   '/gifts/phase8/imperial-throne.svg',   '/gifts/phase8/imperial-throne.svg',   'image/svg+xml', 22000, 22000, 29, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 6500, 'large', 229, '{"tier_group":"grand","theme":"royal"}'::jsonb),
  ('FAMO_UNIVERSE_GALAXY',  'Famo Sovereign Galaxy', 'مجرة فامو السيادية',    '/gifts/phase8/universe-galaxy.svg',   '/gifts/phase8/universe-galaxy.svg',   'image/svg+xml', 30000, 30000, 30, 'general', false, false, false, false, true, true, true,  true, true, true,  'global', 'fullscreen', 7000, 'large', 230, '{"tier_group":"grand","theme":"royal"}'::jsonb),

  -- 10 Live Face & Person-Interactive AR Gifts (180 - 3,500 Coins)
  ('AR_ROYAL_CROWN',        'AR Imperial Crown',     'تاج الإمبراطور التفاعلي','/gifts/phase8/ar-emperor-crown.svg', '/gifts/phase8/ar-emperor-crown.svg',  'image/svg+xml', 350,   350,   14, 'general', false, false, false, false, true, true, false, true, true, false, 'large',  'sparkle',    8000, 'large', 231, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"royal_crown","durationMs":8000,"attach":"head"}}'::jsonb),
  ('AR_STARLIGHT_TIARA',    'AR Diamond Tiara',      'تاج الألماس التفاعلي',  '/gifts/phase8/ar-starlight-tiara.svg','/gifts/phase8/ar-starlight-tiara.svg','image/svg+xml', 300,   300,   13, 'general', false, false, false, false, true, true, false, true, true, false, 'large',  'sparkle',    8000, 'large', 232, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"starlight_tiara","durationMs":8000,"attach":"head"}}'::jsonb),
  ('AR_AVIATOR_GOLD',       'AR Gold Sunglasses',    'نظارة الذهب التفاعلية', '/gifts/phase8/ar-gold-aviator.svg',   '/gifts/phase8/ar-gold-aviator.svg',   'image/svg+xml', 180,   180,   11, 'general', false, false, false, false, true, true, false, true, true, false, 'medium', 'sparkle',    7000, 'medium',233, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"aviator_gold","durationMs":7000,"attach":"eyes"}}'::jsonb),
  ('AR_CYBER_VISOR',        'AR Neon Cyber Visor',   'نظارة السايبر التفاعلية','/gifts/phase8/ar-cyber-visor.svg',   '/gifts/phase8/ar-cyber-visor.svg',    'image/svg+xml', 250,   250,   12, 'general', false, false, false, false, true, true, false, true, true, false, 'medium', 'sparkle',    7500, 'medium',234, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"cyber_visor","durationMs":7500,"attach":"eyes"}}'::jsonb),
  ('AR_HEART_GLASSES',      'AR Heart Glasses',      'نظارة القلوب التفاعلية','/gifts/phase8/ar-heart-glasses.svg',  '/gifts/phase8/ar-heart-glasses.svg',  'image/svg+xml', 220,   220,   12, 'general', false, false, false, false, true, true, false, true, true, false, 'medium', 'sparkle',    7500, 'medium',235, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"heart_glasses","durationMs":7500,"attach":"eyes"}}'::jsonb),
  ('AR_CAT_EARS',           'AR Velvet Cat Kit',     'أذنا القطة التفاعلية',  '/gifts/phase8/ar-velvet-cat.svg',     '/gifts/phase8/ar-velvet-cat.svg',     'image/svg+xml', 280,   280,   13, 'general', false, false, false, false, true, true, false, true, true, false, 'medium', 'sparkle',    8000, 'medium',236, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"cat_ears","durationMs":8000,"attach":"face"}}'::jsonb),
  ('AR_VENETIAN_MASK',      'AR Golden Masquerade',  'القناع الذهبي التفاعلي','/gifts/phase8/ar-venetian-mask.svg',  '/gifts/phase8/ar-venetian-mask.svg',  'image/svg+xml', 420,   420,   15, 'general', false, false, false, false, true, true, false, true, true, false, 'large',  'burst',      8500, 'large', 237, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"masquerade","durationMs":8500,"attach":"eyes"}}'::jsonb),
  ('AR_BUTTERFLY_HALO',     'AR Butterfly Halo',     'هالة الفراشات التفاعلية','/gifts/phase8/ar-butterfly-halo.svg','/gifts/phase8/ar-butterfly-halo.svg', 'image/svg+xml', 500,   500,   16, 'general', false, false, false, false, true, true, false, true, true, false, 'large',  'sparkle',    9000, 'large', 238, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"butterfly_halo","durationMs":9000,"attach":"head"}}'::jsonb),
  ('AR_SHOULDER_DRAGON',    'AR Guardian Dragon Pet','تنين الكتف التفاعلي',   '/gifts/phase8/ar-shoulder-dragon.svg','/gifts/phase8/ar-shoulder-dragon.svg','image/svg+xml', 1500,  1500,  20, 'general', false, false, false, false, true, true, false, true, true, true,  'global', 'fullscreen', 10000,'large', 239, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"shoulder_dragon","durationMs":10000,"attach":"shoulder"}}'::jsonb),
  ('AR_ROYAL_MANTLE',       'AR Imperial Cape & Crown','العباءة والتاج الملكي','/gifts/phase8/ar-royal-mantle.svg',  '/gifts/phase8/ar-royal-mantle.svg',   'image/svg+xml', 3500,  3500,  24, 'general', false, false, false, false, true, true, false, true, true, true,  'global', 'fullscreen', 11000,'large', 240, '{"tier_group":"live_ar","live_ar":{"enabled":true,"preset":"royal_mantle","durationMs":11000,"attach":"body"}}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  icon_url = EXCLUDED.icon_url,
  animation_asset_url = EXCLUDED.animation_asset_url,
  animation_asset_type = EXCLUDED.animation_asset_type,
  cost = EXCLUDED.cost,
  gems_awarded = EXCLUDED.gems_awarded,
  reward_level = EXCLUDED.reward_level,
  category = EXCLUDED.category,
  is_vip_only = EXCLUDED.is_vip_only,
  is_lucky = EXCLUDED.is_lucky,
  is_exclusive = EXCLUDED.is_exclusive,
  bag_only = EXCLUDED.bag_only,
  is_active = true,
  is_room_gift_enabled = true,
  is_profile_gift_enabled = EXCLUDED.is_profile_gift_enabled,
  show_in_room_chat = true,
  show_in_room_overlay = true,
  show_in_global_ticker = EXCLUDED.show_in_global_ticker,
  effect_level = EXCLUDED.effect_level,
  animation_type = EXCLUDED.animation_type,
  animation_duration_ms = EXCLUDED.animation_duration_ms,
  display_size = EXCLUDED.display_size,
  sort_order = EXCLUDED.sort_order,
  metadata = EXCLUDED.metadata;

-- ============================================================================
-- 5. STORE & GIFTS ADMIN STUDIO RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_upsert_store_catalog_item(
  p_item_code text,
  p_subtype text,
  p_name_en text,
  p_name_ar text DEFAULT NULL,
  p_image_url text DEFAULT NULL,
  p_acquisition_mode text DEFAULT 'coins',
  p_price_coins integer DEFAULT NULL,
  p_price_usd numeric DEFAULT NULL,
  p_min_vip_tier integer DEFAULT NULL,
  p_tone text DEFAULT 'gold',
  p_style_meta jsonb DEFAULT '{}'::jsonb,
  p_is_active boolean DEFAULT true,
  p_sort_order integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_code text := lower(regexp_replace(btrim(COALESCE(p_item_code, '')), '[^a-z0-9_-]', '-', 'g'));
  v_subtype text := btrim(COALESCE(p_subtype, 'avatar_frame'));
  v_slot text;
  v_family text;
  v_name_en text := NULLIF(btrim(COALESCE(p_name_en, '')), '');
  v_name_ar text := NULLIF(btrim(COALESCE(p_name_ar, '')), '');
  v_acq text := btrim(COALESCE(p_acquisition_mode, 'coins'));
  v_coins integer := CASE WHEN p_acquisition_mode = 'coins' THEN p_price_coins ELSE NULL END;
  v_usd numeric(10,2) := CASE WHEN p_acquisition_mode = 'coins' THEN p_price_usd ELSE NULL END;
  v_vip integer := CASE WHEN p_acquisition_mode = 'vip' THEN COALESCE(p_min_vip_tier, 2) ELSE NULL END;
  v_img text := NULLIF(btrim(COALESCE(p_image_url, '')), '');
  v_manifest_uri text;
  v_manifest_mime text := 'image/png';
  v_vi_id uuid;
  v_rev integer := 1;
  v_surfaces text[];
  v_avail text[];
  v_manifest jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_store') THEN
    RAISE EXCEPTION 'store_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_code !~ '^[a-z][a-z0-9_-]{1,78}$' THEN
    RAISE EXCEPTION 'invalid_store_item_code' USING ERRCODE = '22023';
  END IF;

  IF v_name_en IS NULL THEN
    RAISE EXCEPTION 'item_name_en_required' USING ERRCODE = '22023';
  END IF;

  IF v_subtype NOT IN ('avatar_frame', 'badge', 'chat_bubble', 'vehicle') THEN
    RAISE EXCEPTION 'invalid_store_subtype' USING ERRCODE = '22023';
  END IF;

  IF v_acq NOT IN ('coins', 'vip', 'reward') THEN
    RAISE EXCEPTION 'invalid_acquisition_mode' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_coins IS NULL OR v_coins <= 0) THEN
    RAISE EXCEPTION 'coins_price_must_be_positive' USING ERRCODE = '22023';
  END IF;

  IF v_acq = 'coins' AND (v_usd IS NULL OR v_usd <= 0) THEN
    v_usd := round((v_coins::numeric / 1000.0), 2);
  END IF;

  v_slot := CASE v_subtype
    WHEN 'avatar_frame' THEN 'frame'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat_bubble'
    ELSE 'vehicle'
  END;

  v_family := CASE v_subtype
    WHEN 'avatar_frame' THEN 'accessory'
    WHEN 'badge' THEN 'badge'
    WHEN 'chat_bubble' THEN 'chat-bubble'
    ELSE 'vehicle'
  END;

  v_surfaces := CASE v_slot
    WHEN 'chat_bubble' THEN ARRAY['chat']::text[]
    WHEN 'vehicle' THEN ARRAY['voice-room', 'classic-live']::text[]
    ELSE ARRAY['profile']::text[]
  END;

  v_avail := CASE v_acq
    WHEN 'vip' THEN ARRAY['vip','exclusive','never-purchasable']::text[]
    WHEN 'reward' THEN ARRAY['reward-only','never-purchasable']::text[]
    ELSE ARRAY['general']::text[]
  END;

  IF v_img IS NULL THEN
    v_img := CASE v_subtype
      WHEN 'avatar_frame' THEN '/accessories/collection/classic-gold-line.svg'
      WHEN 'badge' THEN '/accessories/collection/golden-crest.svg'
      WHEN 'chat_bubble' THEN '/accessories/collection/royal-gold-chat.svg'
      ELSE '/accessories/collection/phantom-gt.svg'
    END;
  END IF;

  -- Satisfy virtual_asset_manifest_valid strictly: fallback to matching repo PNG when SVG/external non-raster URL is uploaded
  IF v_img ~* '^(https://[a-zA-Z0-9.-]+/|/)[a-zA-Z0-9/_.()-]+\.(png|webp|jpg|jpeg)$' THEN
    v_manifest_uri := v_img;
    v_manifest_mime := CASE
      WHEN v_img ~* '\.webp$' THEN 'image/webp'
      WHEN v_img ~* '\.(jpg|jpeg)$' THEN 'image/jpeg'
      ELSE 'image/png'
    END;
  ELSE
    v_manifest_uri := CASE v_subtype
      WHEN 'avatar_frame' THEN '/accessories/collection/classic-gold-line.png'
      WHEN 'badge' THEN '/accessories/collection/golden-crest.png'
      WHEN 'chat_bubble' THEN '/accessories/collection/royal-gold-chat.png'
      ELSE '/accessories/collection/phantom-gt.png'
    END;
    v_manifest_mime := 'image/png';
  END IF;

  v_manifest := jsonb_build_object(
    'schemaVersion', 1,
    'assets', jsonb_build_array(
      jsonb_build_object(
        'id', 'thumbnail',
        'role', 'thumbnail',
        'variant', 'universal',
        'uri', v_manifest_uri,
        'mime', v_manifest_mime,
        'width', 480,
        'height', 480,
        'sha256', encode(pg_catalog.sha256(convert_to(v_manifest_uri, 'UTF8')), 'hex')
      )
    )
  );

  SELECT id INTO v_vi_id FROM famo_private.virtual_items WHERE code = v_code LIMIT 1;

  IF v_vi_id IS NULL THEN
    v_vi_id := gen_random_uuid();
    INSERT INTO famo_private.virtual_items (id, code, family, status)
    VALUES (v_vi_id, v_code, v_family, CASE WHEN COALESCE(p_is_active, true) THEN 'active' ELSE 'retired' END);

    v_rev := 1;
    INSERT INTO famo_private.virtual_item_revisions (
      item_id, revision, display_name, description, surfaces, availability, asset_manifest, source_rights
    )
    VALUES (
      v_vi_id, 1, v_name_en, 'Admin managed store design.', v_surfaces, v_avail, v_manifest,
      'Uploaded or configured by authorized Famo Store administrator.'
    );
  ELSE
    SELECT COALESCE(revision, 1) INTO v_rev
    FROM public.store_catalog_items
    WHERE item_code = v_code;

    IF v_rev IS NULL THEN
      SELECT COALESCE(MAX(revision), 1) INTO v_rev
      FROM famo_private.virtual_item_revisions
      WHERE item_id = v_vi_id;
    END IF;
  END IF;

  INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
  VALUES (v_vi_id, v_rev, v_slot)
  ON CONFLICT (item_id, revision) DO UPDATE SET slot = EXCLUDED.slot;

  INSERT INTO public.store_catalog_items (
    item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
    image_url, tone, style_meta, acquisition_mode, price_coins, price_usd, min_vip_tier,
    is_active, sort_order, updated_at
  )
  VALUES (
    v_code, v_vi_id, v_rev, v_slot, v_subtype, v_name_en, COALESCE(v_name_ar, v_name_en),
    v_img, COALESCE(NULLIF(btrim(p_tone), ''), 'gold'), COALESCE(p_style_meta, '{}'::jsonb),
    v_acq, v_coins, v_usd, v_vip, COALESCE(p_is_active, true), COALESCE(p_sort_order, 0), now()
  )
  ON CONFLICT (item_code) DO UPDATE SET
    name_en = EXCLUDED.name_en,
    name_ar = EXCLUDED.name_ar,
    image_url = EXCLUDED.image_url,
    tone = EXCLUDED.tone,
    style_meta = EXCLUDED.style_meta,
    acquisition_mode = EXCLUDED.acquisition_mode,
    price_coins = EXCLUDED.price_coins,
    price_usd = EXCLUDED.price_usd,
    min_vip_tier = EXCLUDED.min_vip_tier,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order,
    updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'item_code', v_code,
    'virtual_item_id', v_vi_id,
    'revision', v_rev
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_store_catalog_item(text, text, text, text, text, text, integer, numeric, integer, text, jsonb, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_store_catalog_item(text, text, text, text, text, text, integer, numeric, integer, text, jsonb, boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_grant_or_revoke_store_cosmetic(
  p_target_user_id uuid,
  p_item_code text,
  p_action text DEFAULT 'grant',
  p_days integer DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_item public.store_catalog_items%ROWTYPE;
  v_action text := lower(btrim(COALESCE(p_action, 'grant')));
  v_reason text := COALESCE(NULLIF(btrim(p_reason), ''), 'Admin manual grant');
  v_store_ns constant uuid := '00000000-0000-0000-0000-000000000701'::uuid;
  v_next_ord integer;
  v_award_id uuid;
  v_expires timestamptz := CASE WHEN p_days IS NOT NULL AND p_days > 0 THEN now() + make_interval(days => p_days) ELSE NULL END;
  v_revoked_count integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_store') THEN
    RAISE EXCEPTION 'store_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_user_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_item
  FROM public.store_catalog_items
  WHERE item_code = btrim(COALESCE(p_item_code, ''));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'store_item_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF v_action = 'revoke' THEN
    UPDATE famo_private.cosmetic_awards
    SET revoked_at = now()
    WHERE user_id = p_target_user_id
      AND item_id = v_item.virtual_item_id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

    RETURN jsonb_build_object(
      'success', true,
      'action', 'revoke',
      'revoked_count', v_revoked_count
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'target_user_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Revoke any duplicate active grant of the same item so only clean grant exists
  UPDATE famo_private.cosmetic_awards
  SET revoked_at = now()
  WHERE user_id = p_target_user_id
    AND item_id = v_item.virtual_item_id
    AND revoked_at IS NULL;

  SELECT COALESCE(MAX(ca.reward_ordinal), 0) + 1
  INTO v_next_ord
  FROM famo_private.cosmetic_awards ca
  WHERE ca.competition_id = v_store_ns
    AND ca.mode = 'store_gift'
    AND ca.user_id = p_target_user_id
    AND ca.rule_id = v_item.virtual_item_id;

  INSERT INTO famo_private.cosmetic_awards (
    user_id, competition_id, mode, rule_id, reward_ordinal,
    item_id, revision, context, granted_at, expires_at
  )
  VALUES (
    p_target_user_id,
    v_store_ns,
    'store_gift',
    v_item.virtual_item_id,
    v_next_ord,
    v_item.virtual_item_id,
    v_item.revision,
    jsonb_build_object('item_code', v_item.item_code, 'granted_by', v_actor, 'reason', v_reason),
    now(),
    v_expires
  )
  RETURNING id INTO v_award_id;

  PERFORM famo_private.send_official_system_notification(
    v_actor,
    p_target_user_id,
    'admin_system',
    'store',
    'Store Gift Granted',
    'You received "' || COALESCE(v_item.name_ar, v_item.name_en) || '" (' || v_item.name_en || ') from Famo Administration. Equip it now from your Inventory!'
  );

  RETURN jsonb_build_object(
    'success', true,
    'action', 'grant',
    'award_id', v_award_id,
    'expires_at', v_expires
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_or_revoke_store_cosmetic(uuid, text, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_grant_or_revoke_store_cosmetic(uuid, text, text, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_store_cosmetic_grants(
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  award_id uuid,
  user_id uuid,
  profile_id bigint,
  user_name text,
  user_avatar text,
  item_code text,
  item_name_en text,
  item_name_ar text,
  subtype text,
  image_url text,
  mode text,
  granted_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_q text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_limit integer := least(200, greatest(1, COALESCE(p_limit, 50)));
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_store') THEN
    RAISE EXCEPTION 'store_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    ca.id AS award_id,
    ca.user_id,
    p.profile_id,
    p.name AS user_name,
    p.avatar_url AS user_avatar,
    sci.item_code,
    sci.name_en AS item_name_en,
    sci.name_ar AS item_name_ar,
    sci.subtype,
    sci.image_url,
    ca.mode,
    ca.granted_at,
    ca.expires_at,
    ca.revoked_at
  FROM famo_private.cosmetic_awards ca
  JOIN public.store_catalog_items sci ON sci.virtual_item_id = ca.item_id
  JOIN public.profiles p ON p.id = ca.user_id
  WHERE ca.revoked_at IS NULL
    AND (ca.expires_at IS NULL OR ca.expires_at > now())
    AND (
      v_q IS NULL
      OR p.name ILIKE '%' || v_q || '%'
      OR p.profile_id::text = ltrim(v_q, '#')
      OR sci.item_code ILIKE '%' || v_q || '%'
      OR sci.name_en ILIKE '%' || v_q || '%'
      OR COALESCE(sci.name_ar, '') ILIKE '%' || v_q || '%'
    )
  ORDER BY ca.granted_at DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_store_cosmetic_grants(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_store_cosmetic_grants(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_grant_gift_to_user_bag(
  p_target_user_id uuid,
  p_gift_id bigint,
  p_quantity integer DEFAULT 1,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_qty integer := greatest(1, least(500, COALESCE(p_quantity, 1)));
  v_gift public.gift_catalog%ROWTYPE;
  v_new_qty integer;
BEGIN
  IF v_actor IS NULL OR NOT public.has_staff_permission(v_actor, 'can_manage_gifts') THEN
    RAISE EXCEPTION 'gift_admin_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'target_user_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = p_gift_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gift_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.user_bag_items (user_id, gift_id, quantity, acquired_at, acquired_from)
  VALUES (p_target_user_id, p_gift_id, v_qty, now(), COALESCE(NULLIF(btrim(p_reason), ''), 'admin_grant'))
  ON CONFLICT (user_id, gift_id) DO UPDATE SET
    quantity = public.user_bag_items.quantity + EXCLUDED.quantity,
    acquired_at = now(),
    acquired_from = EXCLUDED.acquired_from
  RETURNING quantity INTO v_new_qty;

  PERFORM famo_private.send_official_system_notification(
    v_actor,
    p_target_user_id,
    'admin_system',
    'gift',
    'Bag Gift Granted',
    'You received x' || v_qty::text || ' "' || COALESCE(v_gift.name_ar, v_gift.name_en) || '" in your Famo Gift Bag!'
  );

  RETURN jsonb_build_object(
    'success', true,
    'gift_id', p_gift_id,
    'added', v_qty,
    'total_quantity', v_new_qty
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_gift_to_user_bag(uuid, bigint, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_grant_gift_to_user_bag(uuid, bigint, integer, text) TO authenticated;

-- ============================================================================
-- 6. HARDEN GRANULAR STAFF PERMISSIONS & STORAGE ACCESS
-- ============================================================================
-- Drop obsolete 8-parameter overload to avoid PostgreSQL overload ambiguity
DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean
);

-- Seed default role permission rows for 'admin' & 'support' so assigning them gives clean defaults
INSERT INTO public.admin_role_permissions (
  role,
  can_manage_agencies, can_manage_withdrawals, can_manage_rooms, can_manage_users,
  can_manage_banners, can_send_notifications, can_manage_finance, can_manage_gifts,
  can_manage_rewards, can_manage_plans, can_manage_coins, can_manage_reports,
  can_manage_settings, can_manage_seed, can_manage_tools, can_manage_staff,
  can_manage_notifications, can_manage_business_pages, can_manage_ads_verification,
  can_manage_store
)
VALUES
  ('admin',   true, false, true, true, true, true, false, true, false, false, false, true, false, false, false, false, true, true, true, true),
  ('support', false,false, true, true, false,false,false, false,false, false, false, true, false, false, false, false, false,true, false,false)
ON CONFLICT (role) DO NOTHING;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_user_id uuid, p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.v_staff_users%rowtype;
  v_is_admin boolean;
  v_admin_role text;
  v_staff_role text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT isadmin, admin_role, staff_role
  INTO v_is_admin, v_admin_role, v_staff_role
  FROM public.profiles
  WHERE id = p_user_id;

  -- Only Owner / Top Manager bypasses per-section permission flags;
  -- all other staff roles ('admin', 'moderator', 'finance', 'support') are strictly checked below.
  IF COALESCE(v_is_admin, false)
     OR v_admin_role = 'manager'
     OR v_staff_role IN ('manager', 'super_admin') THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row FROM public.v_staff_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN CASE p_perm
    WHEN 'can_manage_agencies' THEN COALESCE(v_row.can_manage_agencies, false)
    WHEN 'can_manage_withdrawals' THEN COALESCE(v_row.can_manage_withdrawals, false)
    WHEN 'can_manage_rooms' THEN COALESCE(v_row.can_manage_rooms, false)
    WHEN 'can_manage_users' THEN COALESCE(v_row.can_manage_users, false)
    WHEN 'can_manage_banners' THEN COALESCE(v_row.can_manage_banners, false)
    WHEN 'can_send_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_finance' THEN COALESCE(v_row.can_manage_finance, false)
    WHEN 'can_manage_gifts' THEN COALESCE(v_row.can_manage_gifts, false)
    WHEN 'can_manage_rewards' THEN COALESCE(v_row.can_manage_rewards, false)
    WHEN 'can_manage_plans' THEN COALESCE(v_row.can_manage_plans, false)
    WHEN 'can_manage_coins' THEN COALESCE(v_row.can_manage_coins, false)
    WHEN 'can_manage_reports' THEN COALESCE(v_row.can_manage_reports, false)
    WHEN 'can_manage_settings' THEN COALESCE(v_row.can_manage_settings, false)
    WHEN 'can_manage_seed' THEN COALESCE(v_row.can_manage_seed, false)
    WHEN 'can_manage_tools' THEN COALESCE(v_row.can_manage_tools, false)
    WHEN 'can_manage_staff' THEN COALESCE(v_row.can_manage_staff, false)
    WHEN 'can_manage_business_pages' THEN COALESCE(v_row.can_manage_business_pages, false)
    WHEN 'can_manage_ads_verification' THEN COALESCE(v_row.can_manage_ads_verification, false)
    WHEN 'can_manage_store' THEN COALESCE(v_row.can_manage_store, false)
    ELSE false
  END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_add_staff_member(p_profile_id bigint, p_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.has_staff_permission(auth.uid(), 'can_manage_staff')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_role NOT IN ('moderator', 'manager', 'admin', 'finance', 'support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_role');
  END IF;

  SELECT id INTO v_user_id FROM public.profiles WHERE profile_id = p_profile_id;
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  UPDATE public.profiles SET staff_role = p_role WHERE id = v_user_id;

  RETURN jsonb_build_object('success', true, 'user_id', v_user_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_staff_role(p_user_id uuid, p_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.has_staff_permission(auth.uid(), 'can_manage_staff')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_role IS NOT NULL AND p_role NOT IN ('moderator', 'manager', 'admin', 'finance', 'support') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_role');
  END IF;

  UPDATE public.profiles SET staff_role = p_role WHERE id = p_user_id;

  IF p_role IS NULL THEN
    DELETE FROM public.staff_user_permissions WHERE user_id = p_user_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_staff_member()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND (
        profiles.staff_role IN ('moderator', 'manager', 'admin', 'finance', 'support', 'super_admin')
        OR profiles.isadmin = true
      )
  );
$function$;

-- Also ensure staff with can_manage_store can write store_catalog_items via RLS if needed
DROP POLICY IF EXISTS "store_catalog_items_staff_manage" ON public.store_catalog_items;
CREATE POLICY "store_catalog_items_staff_manage"
  ON public.store_catalog_items FOR ALL TO authenticated
  USING (public.has_staff_permission(auth.uid(), 'can_manage_store'))
  WITH CHECK (public.has_staff_permission(auth.uid(), 'can_manage_store'));

DROP POLICY IF EXISTS phase_a_gift_catalog_admin ON public.gift_catalog;
CREATE POLICY phase_a_gift_catalog_admin ON public.gift_catalog FOR ALL TO authenticated
  USING (public.has_staff_permission(auth.uid(), 'can_manage_gifts'))
  WITH CHECK (public.has_staff_permission(auth.uid(), 'can_manage_gifts'));

COMMIT;

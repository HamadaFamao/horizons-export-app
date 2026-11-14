-- ============================================================================
-- Migration: 20261114233000_phase5_famo_crush_dating_game.sql
-- Purpose:   Phase 5 — Standalone Privacy-First Dating Game ("Famo Crush" / "نبض فامو")
--            + Upgraded Real-Account "People Worth Knowing" Mutual/Nearby RPC
--            + Explore Famo Card Bootstrap + Initial Demo Seed + Admin Enrollment
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. STORAGE BUCKET & PRIVACY-ISOLATED UPLOAD POLICIES (`cards/<player_id>/<file>`)
--    NOTE: Paths NEVER contain auth.uid() so network inspection cannot link a
--          Famo Crush card back to a real Famo user account.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'dating-game-photos',
  'dating-game-photos',
  true,
  8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 8388608,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- ----------------------------------------------------------------------------
-- 2. PRIVATE GAME SCHEMA TABLES (ZERO DIRECT ACCESS FROM ANON/AUTHENTICATED)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS famo_private.dating_reserved_ids (
  player_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS famo_private.dating_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  is_demo boolean NOT NULL DEFAULT false,
  demo_key text UNIQUE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 40),
  gender text NOT NULL CHECK (gender IN ('male', 'female')),
  age integer NOT NULL CHECK (age BETWEEN 18 AND 80),
  country_code text NOT NULL CHECK (char_length(btrim(country_code)) = 2),
  city text NOT NULL DEFAULT '' CHECK (char_length(city) <= 80),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 500),
  marital_status text NOT NULL DEFAULT 'single' CHECK (marital_status IN ('single', 'divorced', 'widowed', 'separated')),
  looking_for text NOT NULL DEFAULT 'serious' CHECK (looking_for IN ('marriage', 'serious', 'friendship', 'chat')),
  interests text[] NOT NULL DEFAULT '{}'::text[],
  icebreaker_question text NOT NULL DEFAULT '' CHECK (char_length(icebreaker_question) <= 160),
  icebreaker_answer text NOT NULL DEFAULT '' CHECK (char_length(icebreaker_answer) <= 240),
  lock_extra_photos_by_default boolean NOT NULL DEFAULT true,
  is_paused boolean NOT NULL DEFAULT false,
  is_banned boolean NOT NULL DEFAULT false,
  boosted_until timestamptz,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dating_profiles_owner_check CHECK (is_demo = true OR user_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_dating_profiles_discover
  ON famo_private.dating_profiles (gender, country_code, age, is_paused, is_banned, last_active_at DESC);

CREATE TABLE IF NOT EXISTS famo_private.dating_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  photo_url text NOT NULL CHECK (char_length(btrim(photo_url)) > 0),
  storage_path text,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dating_photos_player
  ON famo_private.dating_photos (player_id, is_primary DESC, sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS famo_private.dating_photo_permissions (
  owner_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  viewer_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  access_state text NOT NULL CHECK (access_state IN ('allow', 'hide')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_player_id, viewer_player_id),
  CONSTRAINT dating_photo_permissions_distinct CHECK (owner_player_id <> viewer_player_id)
);

CREATE TABLE IF NOT EXISTS famo_private.dating_blocks (
  blocker_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  blocked_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_player_id, blocked_player_id),
  CONSTRAINT dating_blocks_distinct CHECK (blocker_player_id <> blocked_player_id)
);

CREATE TABLE IF NOT EXISTS famo_private.dating_swipes (
  actor_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  target_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('like', 'pass', 'super_like')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_player_id, target_player_id),
  CONSTRAINT dating_swipes_distinct CHECK (actor_player_id <> target_player_id)
);

CREATE INDEX IF NOT EXISTS idx_dating_swipes_target
  ON famo_private.dating_swipes (target_player_id, direction, created_at DESC);

CREATE TABLE IF NOT EXISTS famo_private.dating_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_low uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  player_high uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unmatched')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dating_matches_ordered CHECK (player_low < player_high),
  CONSTRAINT dating_matches_pair_unique UNIQUE (player_low, player_high)
);

CREATE INDEX IF NOT EXISTS idx_dating_matches_low ON famo_private.dating_matches (player_low, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_dating_matches_high ON famo_private.dating_matches (player_high, last_message_at DESC);

CREATE TABLE IF NOT EXISTS famo_private.dating_messages (
  id bigserial PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES famo_private.dating_matches(id) ON DELETE CASCADE,
  sender_player_id uuid NOT NULL REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'icebreaker')),
  coins_charged integer NOT NULL DEFAULT 0 CHECK (coins_charged >= 0),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dating_messages_match
  ON famo_private.dating_messages (match_id, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS famo_private.dating_daily_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  likes_used integer NOT NULL DEFAULT 0 CHECK (likes_used >= 0),
  bonus_likes_bought integer NOT NULL DEFAULT 0 CHECK (bonus_likes_bought >= 0),
  free_messages_used integer NOT NULL DEFAULT 0 CHECK (free_messages_used >= 0),
  bonus_messages_bought integer NOT NULL DEFAULT 0 CHECK (bonus_messages_bought >= 0),
  PRIMARY KEY (user_id, usage_date)
);

CREATE TABLE IF NOT EXISTS famo_private.dating_thread_unlocks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES famo_private.dating_matches(id) ON DELETE CASCADE,
  coins_paid integer NOT NULL DEFAULT 0 CHECK (coins_paid >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, match_id)
);

CREATE TABLE IF NOT EXISTS famo_private.dating_reports (
  id bigserial PRIMARY KEY,
  reporter_player_id uuid REFERENCES famo_private.dating_profiles(id) ON DELETE SET NULL,
  reported_player_id uuid REFERENCES famo_private.dating_profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS & lock down raw tables completely
ALTER TABLE famo_private.dating_reserved_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_photo_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_swipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_daily_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_thread_unlocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE famo_private.dating_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  famo_private.dating_reserved_ids,
  famo_private.dating_profiles,
  famo_private.dating_photos,
  famo_private.dating_photo_permissions,
  famo_private.dating_blocks,
  famo_private.dating_swipes,
  famo_private.dating_matches,
  famo_private.dating_messages,
  famo_private.dating_daily_usage,
  famo_private.dating_thread_unlocks,
  famo_private.dating_reports
FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. STORAGE OWNERSHIP FUNCTION + MANDATORY >=1 PHOTO DELETE GUARD
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.dating_owns_photo_path(p_name text, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_uid IS NOT NULL
    AND p_name IS NOT NULL
    AND strpos(p_name, '..') = 0
    AND p_name ~ '^cards/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,140}\.(jpg|jpeg|png|webp)$'
    AND (
      EXISTS (
        SELECT 1 FROM famo_private.dating_profiles dp
        WHERE dp.id::text = (storage.foldername(p_name))[2]
          AND dp.user_id = p_uid
      )
      OR EXISTS (
        SELECT 1 FROM famo_private.dating_reserved_ids dr
        WHERE dr.player_id::text = (storage.foldername(p_name))[2]
          AND dr.user_id = p_uid
      )
    );
$$;

REVOKE ALL ON FUNCTION famo_private.dating_owns_photo_path(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION famo_private.dating_owns_photo_path(text, uuid) TO authenticated;

DROP POLICY IF EXISTS "Public read dating game photos" ON storage.objects;
CREATE POLICY "Public read dating game photos"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'dating-game-photos');

DROP POLICY IF EXISTS "Authenticated upload own dating card photos" ON storage.objects;
CREATE POLICY "Authenticated upload own dating card photos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'dating-game-photos'
    AND famo_private.dating_owns_photo_path(name, auth.uid())
  );

DROP POLICY IF EXISTS "Authenticated delete own dating card photos" ON storage.objects;
CREATE POLICY "Authenticated delete own dating card photos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'dating-game-photos'
    AND famo_private.dating_owns_photo_path(name, auth.uid())
  );

CREATE OR REPLACE FUNCTION famo_private.guard_dating_min_one_photo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
BEGIN
  IF pg_catalog.current_setting('app.allow_dating_wipe', true) = '1' THEN
    RETURN OLD;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM famo_private.dating_profiles dp WHERE dp.id = OLD.player_id) THEN
    RETURN OLD;
  END IF;

  SELECT count(*)::integer
  INTO v_remaining
  FROM famo_private.dating_photos ph
  WHERE ph.player_id = OLD.player_id
    AND ph.id <> OLD.id;

  IF v_remaining < 1 THEN
    RAISE EXCEPTION 'min_one_photo_required' USING ERRCODE = '23514';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_dating_min_one_photo ON famo_private.dating_photos;
CREATE TRIGGER trg_guard_dating_min_one_photo
  BEFORE DELETE ON famo_private.dating_photos
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.guard_dating_min_one_photo();

-- ----------------------------------------------------------------------------
-- 4. INTERNAL HELPER FUNCTIONS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.dating_region_group(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE upper(coalesce(p_code, ''))
    WHEN 'NO' THEN 'nordic'
    WHEN 'SE' THEN 'nordic'
    WHEN 'DK' THEN 'nordic'
    WHEN 'FI' THEN 'nordic'
    WHEN 'IS' THEN 'nordic'
    WHEN 'SA' THEN 'gulf'
    WHEN 'AE' THEN 'gulf'
    WHEN 'KW' THEN 'gulf'
    WHEN 'QA' THEN 'gulf'
    WHEN 'BH' THEN 'gulf'
    WHEN 'OM' THEN 'gulf'
    WHEN 'EG' THEN 'levant_egypt'
    WHEN 'JO' THEN 'levant_egypt'
    WHEN 'LB' THEN 'levant_egypt'
    WHEN 'PS' THEN 'levant_egypt'
    WHEN 'SY' THEN 'levant_egypt'
    WHEN 'IQ' THEN 'levant_egypt'
    WHEN 'MA' THEN 'maghreb'
    WHEN 'TN' THEN 'maghreb'
    WHEN 'DZ' THEN 'maghreb'
    WHEN 'LY' THEN 'maghreb'
    WHEN 'DE' THEN 'west_europe'
    WHEN 'NL' THEN 'west_europe'
    WHEN 'BE' THEN 'west_europe'
    WHEN 'FR' THEN 'west_europe'
    WHEN 'GB' THEN 'west_europe'
    WHEN 'CH' THEN 'west_europe'
    WHEN 'AT' THEN 'west_europe'
    WHEN 'US' THEN 'north_america'
    WHEN 'CA' THEN 'north_america'
    WHEN 'TR' THEN 'med_east'
    ELSE 'global'
  END;
$$;

CREATE OR REPLACE FUNCTION famo_private.dating_pair_blocked(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_a IS NULL
    OR p_b IS NULL
    OR p_a = p_b
    OR EXISTS (
      SELECT 1 FROM famo_private.dating_blocks db
      WHERE (db.blocker_player_id = p_a AND db.blocked_player_id = p_b)
         OR (db.blocker_player_id = p_b AND db.blocked_player_id = p_a)
    )
    OR EXISTS (
      SELECT 1
      FROM famo_private.dating_profiles a
      JOIN famo_private.dating_profiles b ON b.id = p_b
      JOIN public.blocks blk
        ON (blk.blocker = a.user_id AND blk.blocked = b.user_id)
        OR (blk.blocker = b.user_id AND blk.blocked = a.user_id)
      WHERE a.id = p_a
        AND a.user_id IS NOT NULL
        AND b.user_id IS NOT NULL
    );
$$;

CREATE OR REPLACE FUNCTION famo_private.dating_quotas_for_user(p_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_is_staff boolean := famo_private.is_ai_staff_unlimited(p_uid);
  v_vip_tier integer := famo_private.resolve_active_vip_tier(p_uid);
  v_is_unlimited boolean := (v_is_staff OR v_vip_tier >= 5);
  v_daily_likes_limit integer;
  v_daily_msg_limit integer;
  v_usage record;
  v_coins integer := 0;
  v_likes_rem integer;
  v_msgs_rem integer;
BEGIN
  IF p_uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  v_daily_likes_limit := CASE
    WHEN v_is_unlimited THEN -1
    WHEN v_vip_tier = 4 THEN 500
    WHEN v_vip_tier = 3 THEN 250
    WHEN v_vip_tier = 2 THEN 120
    WHEN v_vip_tier = 1 THEN 60
    ELSE 25
  END;

  v_daily_msg_limit := CASE
    WHEN v_is_unlimited THEN -1
    WHEN v_vip_tier = 4 THEN 220
    WHEN v_vip_tier = 3 THEN 90
    WHEN v_vip_tier = 2 THEN 40
    WHEN v_vip_tier = 1 THEN 15
    ELSE 3
  END;

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date)
  VALUES (p_uid, v_today)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT * INTO v_usage
  FROM famo_private.dating_daily_usage
  WHERE user_id = p_uid AND usage_date = v_today;

  SELECT coalesce(w.coins, 0)::integer INTO v_coins
  FROM public.wallets w WHERE w.user_id = p_uid;

  IF v_is_unlimited THEN
    v_likes_rem := NULL;
    v_msgs_rem := NULL;
  ELSE
    v_likes_rem := greatest(0, (v_daily_likes_limit + coalesce(v_usage.bonus_likes_bought, 0)) - coalesce(v_usage.likes_used, 0));
    v_msgs_rem := greatest(0, (v_daily_msg_limit + coalesce(v_usage.bonus_messages_bought, 0)) - coalesce(v_usage.free_messages_used, 0));
  END IF;

  RETURN jsonb_build_object(
    'is_staff', v_is_staff,
    'vip_tier', v_vip_tier,
    'is_unlimited', v_is_unlimited,
    'wallet_coins', coalesce(v_coins, 0),
    'daily_likes_limit', CASE WHEN v_is_unlimited THEN NULL ELSE v_daily_likes_limit END,
    'bonus_likes_bought', coalesce(v_usage.bonus_likes_bought, 0),
    'likes_used_today', coalesce(v_usage.likes_used, 0),
    'likes_remaining', v_likes_rem,
    'daily_messages_limit', CASE WHEN v_is_unlimited THEN NULL ELSE v_daily_msg_limit END,
    'bonus_messages_bought', coalesce(v_usage.bonus_messages_bought, 0),
    'messages_used_today', coalesce(v_usage.free_messages_used, 0),
    'messages_remaining', v_msgs_rem,
    'can_see_likes_clear', (v_is_unlimited OR v_vip_tier >= 1),
    'prices', jsonb_build_object(
      'daily_likes_pack_coins', 50,
      'daily_likes_pack_amount', 35,
      'thread_unlock_coins', 40,
      'message_pack_coins', 50,
      'message_pack_amount', 25,
      'super_like_coins', 25,
      'boost_coins', 80,
      'rewind_coins', 15
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION famo_private.dating_visible_photos_json(p_owner_id uuid, p_viewer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lock_extra boolean := true;
  v_perm text := 'default';
  v_is_owner boolean := (p_owner_id = p_viewer_id);
  v_photos jsonb := '[]'::jsonb;
  v_total integer := 0;
  v_visible integer := 0;
  v_hidden boolean := false;
BEGIN
  SELECT coalesce(dp.lock_extra_photos_by_default, true)
  INTO v_lock_extra
  FROM famo_private.dating_profiles dp
  WHERE dp.id = p_owner_id;

  IF NOT v_is_owner AND p_viewer_id IS NOT NULL THEN
    SELECT coalesce(pm.access_state, 'default')
    INTO v_perm
    FROM famo_private.dating_photo_permissions pm
    WHERE pm.owner_player_id = p_owner_id
      AND pm.viewer_player_id = p_viewer_id;
    v_perm := coalesce(v_perm, 'default');
  END IF;

  IF NOT v_is_owner AND v_perm = 'hide' THEN
    v_hidden := true;
  END IF;

  WITH ordered AS (
    SELECT
      ph.id,
      ph.photo_url,
      ph.is_primary,
      ph.sort_order,
      row_number() OVER (ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC) AS rn
    FROM famo_private.dating_photos ph
    WHERE ph.player_id = p_owner_id
  ),
  evaluated AS (
    SELECT
      o.id,
      o.is_primary,
      o.rn,
      CASE
        WHEN v_is_owner THEN true
        WHEN v_perm = 'hide' THEN false
        WHEN v_perm = 'allow' THEN true
        WHEN NOT v_lock_extra THEN true
        WHEN o.rn = 1 THEN true
        ELSE false
      END AS is_visible
    FROM ordered o
  )
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE e.is_visible)::integer,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'is_primary', e.is_primary,
          'order', e.rn,
          'is_locked', NOT e.is_visible,
          'url', CASE WHEN e.is_visible THEN o.photo_url ELSE NULL END
        )
        ORDER BY e.rn ASC
      ),
      '[]'::jsonb
    )
  INTO v_total, v_visible, v_photos
  FROM evaluated e
  JOIN ordered o ON o.id = e.id;

  RETURN jsonb_build_object(
    'access_state', v_perm,
    'lock_extra_by_default', v_lock_extra,
    'photos_hidden', v_hidden,
    'total_count', coalesce(v_total, 0),
    'visible_count', coalesce(v_visible, 0),
    'photos', coalesce(v_photos, '[]'::jsonb)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. DEMO PLAYER SEEDER (10 FEMALE + 10 MALE CURATED CARDS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.seed_famo_crush_demo_players()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seed jsonb := '[
    {"key":"demo-f-no-1","name":"Nora Lind","gender":"female","age":26,"cc":"NO","city":"Oslo","marital":"single","goal":"serious","interests":["Coffee","Fjords","Photography","Yoga"],"iq":"Best weekend plan?","ia":"Morning cardamom buns in Grünerløkka and a hike by the fjord.","bio":"Architecture designer who loves quiet cafés, autumn walks, and honest conversation.","p1":"/crush-demos/f1.webp","p2":"/creator-photos/travel.webp"},
    {"key":"demo-f-eg-1","name":"Laila Mansour","gender":"female","age":27,"cc":"EG","city":"Cairo","marital":"single","goal":"marriage","interests":["Books","Travel","Cooking","Music"],"iq":"Favorite comfort meal?","ia":"Homemade seafood pasta with fresh basil and sunset views.","bio":"Interior stylist, book lover, and eternal optimist looking for a sincere connection.","p1":"/crush-demos/f2.webp","p2":"/creator-photos/cooking.webp"},
    {"key":"demo-f-sa-1","name":"Reem Al-Harbi","gender":"female","age":25,"cc":"SA","city":"Riyadh","marital":"single","goal":"marriage","interests":["Art","Coffee","Movies","Wellness"],"iq":"What makes someone stand out?","ia":"Kindness, consistency, and knowing how to listen.","bio":"UX researcher passionate about design, calm evenings, and meaningful talks.","p1":"/crush-demos/f3.webp","p2":"/creator-photos/story.webp"},
    {"key":"demo-f-se-1","name":"Astrid Holm","gender":"female","age":28,"cc":"SE","city":"Stockholm","marital":"single","goal":"serious","interests":["Design","Cycling","Cinema","Travel"],"iq":"Dream next trip?","ia":"Kyoto in cherry blossom season or Northern Norway cabins.","bio":"Product lead in Stockholm who enjoys cycling around Djurgården and jazz nights.","p1":"/crush-demos/f4.webp","p2":"/creator-photos/music.webp"},
    {"key":"demo-f-ae-1","name":"Yasmin Haddad","gender":"female","age":29,"cc":"AE","city":"Dubai","marital":"divorced","goal":"serious","interests":["Cooking","Fitness","Beach","Podcasts"],"iq":"Ideal first chat topic?","ia":"Food spots nobody knows about and favorite podcasts.","bio":"Marketing strategist with a soft spot for beach mornings and smart humor.","p1":"/crush-demos/f2.webp","p2":"/creator-photos/podcast.webp"},
    {"key":"demo-f-no-2","name":"Ingrid Solberg","gender":"female","age":24,"cc":"NO","city":"Bergen","marital":"single","goal":"serious","interests":["Hiking","Music","Skiing","Coffee"],"iq":"Rainy day activity?","ia":"Indie playlists, baking sourdough, and planning the next mountain cabin trip.","bio":"Pediatric nurse in Bergen; warm, outdoorsy, and always down for good tea.","p1":"/crush-demos/f1.webp","p2":"/creator-photos/daily.webp"},
    {"key":"demo-f-ma-1","name":"Salma Idrissi","gender":"female","age":26,"cc":"MA","city":"Casablanca","marital":"single","goal":"marriage","interests":["Languages","Travel","Cooking","Cinema"],"iq":"Three words friends use for me:","ia":"Warm, playful, and surprisingly organized.","bio":"Bilingual editor exploring coastal towns, slow mornings, and deep friendships.","p1":"/crush-demos/f3.webp","p2":"/creator-photos/funny.webp"},
    {"key":"demo-f-lb-1","name":"Maya Khoury","gender":"female","age":30,"cc":"LB","city":"Beirut","marital":"single","goal":"serious","interests":["Music","Art","Coffee","Sea"],"iq":"Green flag I appreciate?","ia":"People who keep their promises and bring positive energy.","bio":"Graphic artist who adores acoustic live sessions and seaside sunsets.","p1":"/crush-demos/f4.webp","p2":"/creator-photos/live.webp"},
    {"key":"demo-f-de-1","name":"Hana Al-Nouri","gender":"female","age":27,"cc":"DE","city":"Berlin","marital":"single","goal":"friendship","interests":["Photography","Museums","Coffee","Fitness"],"iq":"Favorite thing about Berlin?","ia":"Quiet Sunday markets and endless gallery corners.","bio":"Data analyst who enjoys art exhibitions, brunch clubs, and new cultures.","p1":"/crush-demos/f2.webp","p2":"/creator-photos/story.webp"},
    {"key":"demo-f-jo-1","name":"Dina Al-Masri","gender":"female","age":31,"cc":"JO","city":"Amman","marital":"single","goal":"marriage","interests":["Reading","Travel","Tea","Nature"],"iq":"What brings me joy?","ia":"Evening walks, good family vibes, and spontaneous road trips.","bio":"Pharmacist looking for clarity, respect, and a partner in adventure.","p1":"/crush-demos/f3.webp","p2":"/creator-photos/daily.webp"},
    {"key":"demo-m-no-1","name":"Henrik Vik","gender":"male","age":29,"cc":"NO","city":"Oslo","marital":"single","goal":"serious","interests":["Hiking","Coffee","Tech","Running"],"iq":"Best spot in Oslo?","ia":"Bygdøy trails early morning followed by black coffee downtown.","bio":"Software architect in Oslo; calm, curious, and always planning a weekend hike.","p1":"/crush-demos/m1.webp","p2":"/creator-photos/travel.webp"},
    {"key":"demo-m-eg-1","name":"Omar El-Sayed","gender":"male","age":28,"cc":"EG","city":"Alexandria","marital":"single","goal":"marriage","interests":["Sea","Football","Photography","Coffee"],"iq":"What I value most?","ia":"Loyalty, laughter, and building a peaceful life together.","bio":"Civil engineer who loves Mediterranean mornings and real conversation.","p1":"/crush-demos/m2.webp","p2":"/creator-photos/story.webp"},
    {"key":"demo-m-sa-1","name":"Faisal Al-Qahtani","gender":"male","age":31,"cc":"SA","city":"Jeddah","marital":"single","goal":"marriage","interests":["Travel","Diving","Podcasts","Fitness"],"iq":"Ideal Friday evening?","ia":"Corniche breeze, specialty coffee, and deep talks.","bio":"Product manager in fintech, respectful, family-oriented, and love exploring new places.","p1":"/crush-demos/m3.webp","p2":"/creator-photos/podcast.webp"},
    {"key":"demo-m-no-2","name":"Sander Bakke","gender":"male","age":27,"cc":"NO","city":"Stavanger","marital":"single","goal":"serious","interests":["Kayaking","Music","Cooking","Cycling"],"iq":"Secret talent?","ia":"Making restaurant-level homemade pasta from scratch.","bio":"Energy analyst on the west coast who prefers cozy dinners over loud crowds.","p1":"/crush-demos/m1.webp","p2":"/creator-photos/cooking.webp"},
    {"key":"demo-m-ae-1","name":"Zaid Al-Mansoor","gender":"male","age":33,"cc":"AE","city":"Dubai","marital":"divorced","goal":"serious","interests":["Aviation","Fitness","Travel","Coffee"],"iq":"Two truths about me:","ia":"Early riser who never misses sunrise cardio and speaks three languages.","bio":"Business consultant looking for emotional maturity and shared ambition.","p1":"/crush-demos/m4.webp","p2":"/creator-photos/daily.webp"},
    {"key":"demo-m-se-1","name":"Lukas Berg","gender":"male","age":30,"cc":"SE","city":"Gothenburg","marital":"single","goal":"serious","interests":["Sailing","Cinema","Photography","Coffee"],"iq":"Sunday ritual?","ia":"Art-house film matinee and trying a new ramen spot.","bio":"Industrial designer who appreciates creativity, honesty, and dry humor.","p1":"/crush-demos/m1.webp","p2":"/creator-photos/funny.webp"},
    {"key":"demo-m-ma-1","name":"Youssef Benali","gender":"male","age":29,"cc":"MA","city":"Rabat","marital":"single","goal":"marriage","interests":["Music","Hiking","Books","Cooking"],"iq":"Best way to win me over?","ia":"Playful banter and genuine curiosity about life.","bio":"Cloud engineer who plays oud on weekends and loves mountain towns.","p1":"/crush-demos/m2.webp","p2":"/creator-photos/music.webp"},
    {"key":"demo-m-lb-1","name":"Karim Nassar","gender":"male","age":32,"cc":"LB","city":"Beirut","marital":"single","goal":"serious","interests":["Basketball","Travel","Food","Cinema"],"iq":"Go-to comfort vibe?","ia":"Long drives up the mountains with classic acoustic tracks.","bio":"Doctor in training who makes time for good company and genuine connection.","p1":"/crush-demos/m3.webp","p2":"/creator-photos/live.webp"},
    {"key":"demo-m-de-1","name":"Tarek Hoffmann","gender":"male","age":34,"cc":"DE","city":"Munich","marital":"single","goal":"marriage","interests":["Skiing","Architecture","Travel","Espresso"],"iq":"What I am looking for?","ia":"A partner who enjoys slow mornings and spontaneous European train trips.","bio":"Architect balancing Alpine trails and warm Mediterranean family roots.","p1":"/crush-demos/m4.webp","p2":"/creator-photos/travel.webp"},
    {"key":"demo-m-tr-1","name":"Emre Demir","gender":"male","age":26,"cc":"TR","city":"Istanbul","marital":"single","goal":"friendship","interests":["Ferry Rides","Photography","Jazz","Tea"],"iq":"Favorite view?","ia":"Golden hour ferry crossing the Bosphorus with hot tea.","bio":"Filmmaker with a camera always ready for human stories.","p1":"/crush-demos/m2.webp","p2":"/creator-photos/gaming.webp"}
  ]'::jsonb;
  v_item jsonb;
  v_pid uuid;
  v_created integer := 0;
  v_updated integer := 0;
  v_existed boolean;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_seed)
  LOOP
    SELECT id INTO v_pid
    FROM famo_private.dating_profiles
    WHERE demo_key = (v_item->>'key');

    v_existed := FOUND;

    INSERT INTO famo_private.dating_profiles (
      user_id, is_demo, demo_key, display_name, gender, age, country_code, city,
      bio, marital_status, looking_for, interests, icebreaker_question, icebreaker_answer,
      lock_extra_photos_by_default, is_paused, is_banned, last_active_at, updated_at
    )
    VALUES (
      NULL,
      true,
      v_item->>'key',
      v_item->>'name',
      v_item->>'gender',
      (v_item->>'age')::integer,
      v_item->>'cc',
      v_item->>'city',
      v_item->>'bio',
      v_item->>'marital',
      v_item->>'goal',
      ARRAY(SELECT jsonb_array_elements_text(v_item->'interests')),
      v_item->>'iq',
      v_item->>'ia',
      true,
      false,
      false,
      now() - ((v_created + v_updated) * interval '17 minutes'),
      now()
    )
    ON CONFLICT (demo_key) DO UPDATE SET
      display_name = EXCLUDED.display_name,
      gender = EXCLUDED.gender,
      age = EXCLUDED.age,
      country_code = EXCLUDED.country_code,
      city = EXCLUDED.city,
      bio = EXCLUDED.bio,
      marital_status = EXCLUDED.marital_status,
      looking_for = EXCLUDED.looking_for,
      interests = EXCLUDED.interests,
      icebreaker_question = EXCLUDED.icebreaker_question,
      icebreaker_answer = EXCLUDED.icebreaker_answer,
      is_paused = false,
      is_banned = false,
      last_active_at = now(),
      updated_at = now()
    RETURNING id INTO v_pid;

    IF v_existed THEN
      v_updated := v_updated + 1;
    ELSE
      v_created := v_created + 1;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM famo_private.dating_photos WHERE player_id = v_pid) THEN
      INSERT INTO famo_private.dating_photos (player_id, photo_url, sort_order, is_primary)
      VALUES
        (v_pid, v_item->>'p1', 0, true),
        (v_pid, v_item->>'p2', 1, false);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'created', v_created,
    'updated', v_updated,
    'total_demos', v_created + v_updated
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. PUBLIC GAME RPCs (ALL PRIVACY-ISOLATED — NEVER RETURN user_id)
-- ----------------------------------------------------------------------------

-- 6.1 Prepare isolated player_id BEFORE photo upload so storage path has zero user_id
CREATE OR REPLACE FUNCTION public.dating_prepare_onboarding()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_player_id uuid;
  v_prof record;
  v_cc text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT id INTO v_player_id
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF v_player_id IS NULL THEN
    INSERT INTO famo_private.dating_reserved_ids (user_id)
    VALUES (v_uid)
    ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
    RETURNING player_id INTO v_player_id;
  END IF;

  SELECT
    upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), NULLIF(btrim(p.from_code), ''))) AS cc,
    p.gender,
    p.age
  INTO v_prof
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF v_prof.cc IS NOT NULL AND char_length(v_prof.cc) = 2 THEN
    v_cc := v_prof.cc;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'player_id', v_player_id,
    'suggested_country', v_cc,
    'suggested_gender', CASE WHEN lower(coalesce(v_prof.gender, '')) IN ('male', 'female') THEN lower(v_prof.gender) ELSE NULL END,
    'suggested_age', CASE WHEN coalesce(v_prof.age, 0) BETWEEN 18 AND 80 THEN v_prof.age ELSE NULL END,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- 6.2 Get current enrollment state, card, photos, quotas, and counters
CREATE OR REPLACE FUNCTION public.dating_get_my_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_photos jsonb;
  v_unread integer := 0;
  v_likes_received integer := 0;
  v_matches_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'enrolled', false,
      'onboarding', public.dating_prepare_onboarding(),
      'entitlements', famo_private.dating_quotas_for_user(v_uid)
    );
  END IF;

  UPDATE famo_private.dating_profiles
  SET last_active_at = now()
  WHERE id = v_me.id
    AND last_active_at < now() - interval '2 minutes';

  SELECT famo_private.dating_visible_photos_json(v_me.id, v_me.id) INTO v_photos;

  SELECT count(*)::integer INTO v_unread
  FROM famo_private.dating_messages msg
  JOIN famo_private.dating_matches m ON m.id = msg.match_id
  WHERE m.status = 'active'
    AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    AND msg.sender_player_id <> v_me.id
    AND msg.read_at IS NULL;

  SELECT count(*)::integer INTO v_matches_count
  FROM famo_private.dating_matches m
  WHERE m.status = 'active'
    AND (m.player_low = v_me.id OR m.player_high = v_me.id);

  SELECT count(*)::integer INTO v_likes_received
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles src ON src.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND src.is_paused = false
    AND src.is_banned = false
    AND src.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, src.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = sw.actor_player_id
    );

  RETURN jsonb_build_object(
    'success', true,
    'enrolled', true,
    'card', jsonb_build_object(
      'player_id', v_me.id,
      'display_name', v_me.display_name,
      'gender', v_me.gender,
      'age', v_me.age,
      'country_code', v_me.country_code,
      'city', v_me.city,
      'bio', v_me.bio,
      'marital_status', v_me.marital_status,
      'looking_for', v_me.looking_for,
      'interests', to_jsonb(v_me.interests),
      'icebreaker_question', v_me.icebreaker_question,
      'icebreaker_answer', v_me.icebreaker_answer,
      'lock_extra_photos_by_default', v_me.lock_extra_photos_by_default,
      'is_paused', v_me.is_paused,
      'is_banned', v_me.is_banned,
      'boosted_until', v_me.boosted_until,
      'photos', coalesce(v_photos->'photos', '[]'::jsonb),
      'photo_count', coalesce((v_photos->>'total_count')::integer, 0)
    ),
    'counters', jsonb_build_object(
      'unread_messages', v_unread,
      'likes_received', v_likes_received,
      'matches', v_matches_count
    ),
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- 6.3 Enroll or update card (strictly enforces >= 1 photo)
CREATE OR REPLACE FUNCTION public.dating_upsert_my_profile(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_name text := left(btrim(coalesce(p_payload->>'display_name', '')), 40);
  v_gender text := lower(btrim(coalesce(p_payload->>'gender', '')));
  v_age integer := (p_payload->>'age')::integer;
  v_cc text := upper(btrim(coalesce(p_payload->>'country_code', '')));
  v_city text := left(btrim(coalesce(p_payload->>'city', '')), 80);
  v_bio text := left(btrim(coalesce(p_payload->>'bio', '')), 500);
  v_marital text := lower(btrim(coalesce(p_payload->>'marital_status', 'single')));
  v_goal text := lower(btrim(coalesce(p_payload->>'looking_for', 'serious')));
  v_iq text := left(btrim(coalesce(p_payload->>'icebreaker_question', '')), 160);
  v_ia text := left(btrim(coalesce(p_payload->>'icebreaker_answer', '')), 240);
  v_lock_extra boolean := coalesce((p_payload->>'lock_extra_photos_by_default')::boolean, true);
  v_interests text[];
  v_photos jsonb := coalesce(p_payload->'photos', '[]'::jsonb);
  v_reserved_id uuid;
  v_player_id uuid;
  v_existing_photos integer := 0;
  v_idx integer := 0;
  v_ph jsonb;
  v_url text;
  v_spath text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_name) < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_display_name');
  END IF;
  IF v_gender NOT IN ('male', 'female') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_gender');
  END IF;
  IF v_age IS NULL OR v_age < 18 OR v_age > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_age');
  END IF;
  IF char_length(v_cc) <> 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_country');
  END IF;
  IF v_marital NOT IN ('single', 'divorced', 'widowed', 'separated') THEN
    v_marital := 'single';
  END IF;
  IF v_goal NOT IN ('marriage', 'serious', 'friendship', 'chat') THEN
    v_goal := 'serious';
  END IF;

  IF jsonb_typeof(p_payload->'interests') = 'array' THEN
    SELECT coalesce(array_agg(left(btrim(val), 32)), '{}'::text[])
    INTO v_interests
    FROM (
      SELECT jsonb_array_elements_text(p_payload->'interests') AS val
      LIMIT 10
    ) s
    WHERE btrim(val) <> '';
  ELSE
    v_interests := '{}'::text[];
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    IF jsonb_typeof(v_photos) <> 'array' OR jsonb_array_length(v_photos) < 1 THEN
      RETURN jsonb_build_object('success', false, 'error', 'min_one_photo_required');
    END IF;

    SELECT dr.player_id INTO v_reserved_id
    FROM famo_private.dating_reserved_ids dr
    WHERE dr.user_id = v_uid;

    v_player_id := coalesce(v_reserved_id, gen_random_uuid());

    INSERT INTO famo_private.dating_profiles (
      id, user_id, is_demo, display_name, gender, age, country_code, city, bio,
      marital_status, looking_for, interests, icebreaker_question, icebreaker_answer,
      lock_extra_photos_by_default
    )
    VALUES (
      v_player_id, v_uid, false, v_name, v_gender, v_age, v_cc, v_city, v_bio,
      v_marital, v_goal, v_interests, v_iq, v_ia, v_lock_extra
    );

    DELETE FROM famo_private.dating_reserved_ids WHERE user_id = v_uid;

    FOR v_ph IN SELECT * FROM jsonb_array_elements(v_photos) LIMIT 6
    LOOP
      v_url := btrim(coalesce(v_ph->>'photo_url', v_ph->>'url', ''));
      v_spath := NULLIF(btrim(coalesce(v_ph->>'storage_path', '')), '');
      IF v_url = '' OR NOT (v_url ~ '^https://[a-zA-Z0-9.-]+/storage/v1/object/public/dating-game-photos/cards/' OR v_url ~ '^/(crush-demos|creator-photos)/') THEN
        CONTINUE;
      END IF;
      INSERT INTO famo_private.dating_photos (player_id, photo_url, storage_path, sort_order, is_primary)
      VALUES (v_player_id, v_url, v_spath, v_idx, v_idx = 0);
      v_idx := v_idx + 1;
    END LOOP;

    IF v_idx < 1 THEN
      RAISE EXCEPTION 'min_one_photo_required' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*)::integer INTO v_existing_photos
    FROM famo_private.dating_photos
    WHERE player_id = v_me.id;

    IF v_existing_photos < 1 THEN
      RETURN jsonb_build_object('success', false, 'error', 'min_one_photo_required');
    END IF;

    UPDATE famo_private.dating_profiles
    SET
      display_name = v_name,
      gender = v_gender,
      age = v_age,
      country_code = v_cc,
      city = v_city,
      bio = v_bio,
      marital_status = v_marital,
      looking_for = v_goal,
      interests = v_interests,
      icebreaker_question = v_iq,
      icebreaker_answer = v_ia,
      lock_extra_photos_by_default = v_lock_extra,
      last_active_at = now(),
      updated_at = now()
    WHERE id = v_me.id;
  END IF;

  RETURN public.dating_get_my_state();
END;
$$;

-- 6.4 Manage card photos (strictly refuses deleting the sole remaining photo)
CREATE OR REPLACE FUNCTION public.dating_manage_photo(
  p_action text,
  p_photo_id uuid DEFAULT NULL,
  p_photo_url text DEFAULT NULL,
  p_storage_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_count integer := 0;
  v_url text := btrim(coalesce(p_photo_url, ''));
  v_next_id uuid;
  v_was_primary boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM famo_private.dating_photos
  WHERE player_id = v_me.id;

  IF p_action = 'add' THEN
    IF v_count >= 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'max_photos_reached');
    END IF;
    IF v_url = '' OR NOT (v_url ~ '^https://[a-zA-Z0-9.-]+/storage/v1/object/public/dating-game-photos/cards/' OR v_url ~ '^/(crush-demos|creator-photos)/') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_photo_url');
    END IF;
    INSERT INTO famo_private.dating_photos (player_id, photo_url, storage_path, sort_order, is_primary)
    VALUES (v_me.id, v_url, NULLIF(btrim(coalesce(p_storage_path, '')), ''), v_count, v_count = 0);

  ELSIF p_action = 'set_primary' THEN
    IF p_photo_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM famo_private.dating_photos WHERE id = p_photo_id AND player_id = v_me.id
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
    END IF;
    UPDATE famo_private.dating_photos
    SET is_primary = (id = p_photo_id),
        sort_order = CASE WHEN id = p_photo_id THEN 0 ELSE sort_order + 1 END
    WHERE player_id = v_me.id;

  ELSIF p_action = 'delete' THEN
    IF v_count <= 1 THEN
      RETURN jsonb_build_object('success', false, 'error', 'min_one_photo_required');
    END IF;

    SELECT is_primary INTO v_was_primary
    FROM famo_private.dating_photos
    WHERE id = p_photo_id AND player_id = v_me.id;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'photo_not_found');
    END IF;

    DELETE FROM famo_private.dating_photos
    WHERE id = p_photo_id AND player_id = v_me.id;

    IF v_was_primary THEN
      SELECT id INTO v_next_id
      FROM famo_private.dating_photos
      WHERE player_id = v_me.id
      ORDER BY sort_order ASC, created_at ASC
      LIMIT 1;
      IF v_next_id IS NOT NULL THEN
        UPDATE famo_private.dating_photos
        SET is_primary = (id = v_next_id)
        WHERE player_id = v_me.id;
      END IF;
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;

  RETURN public.dating_get_my_state();
END;
$$;

-- 6.5 Discover opposite-gender cards (Smart Nearby+Age default OR Custom Filters)
CREATE OR REPLACE FUNCTION public.dating_discover_cards(p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_target_gender text;
  v_min_age integer := NULLIF(btrim(coalesce(p_filters->>'min_age', '')), '')::integer;
  v_max_age integer := NULLIF(btrim(coalesce(p_filters->>'max_age', '')), '')::integer;
  v_cc text := NULLIF(upper(btrim(coalesce(p_filters->>'country_code', ''))), '');
  v_city text := NULLIF(btrim(coalesce(p_filters->>'city', '')), '');
  v_marital text := NULLIF(lower(btrim(coalesce(p_filters->>'marital_status', ''))), '');
  v_goal text := NULLIF(lower(btrim(coalesce(p_filters->>'looking_for', ''))), '');
  v_interest text := NULLIF(btrim(coalesce(p_filters->>'interest', '')), '');
  v_limit integer := least(greatest(coalesce((p_filters->>'limit')::integer, 20), 1), 40);
  v_cards jsonb := '[]'::jsonb;
  v_custom_active boolean := (
    v_min_age IS NOT NULL OR v_max_age IS NOT NULL OR v_cc IS NOT NULL
    OR v_city IS NOT NULL OR v_marital IS NOT NULL OR v_goal IS NOT NULL OR v_interest IS NOT NULL
  );
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  v_target_gender := CASE WHEN v_me.gender = 'male' THEN 'female' ELSE 'male' END;

  WITH eligible AS (
    SELECT
      c.id,
      c.display_name,
      c.gender,
      c.age,
      c.country_code,
      c.city,
      c.bio,
      c.marital_status,
      c.looking_for,
      c.interests,
      c.icebreaker_question,
      c.icebreaker_answer,
      c.is_demo,
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) AS is_boosted,
      c.last_active_at,
      CASE
        WHEN c.country_code = v_me.country_code AND lower(c.city) = lower(v_me.city) AND v_me.city <> '' THEN 0
        WHEN c.country_code = v_me.country_code THEN 1
        WHEN famo_private.dating_region_group(c.country_code) = famo_private.dating_region_group(v_me.country_code) THEN 2
        ELSE 3
      END AS geo_tier,
      abs(c.age - v_me.age) AS age_diff,
      famo_private.dating_visible_photos_json(c.id, v_me.id) AS photo_bundle
    FROM famo_private.dating_profiles c
    WHERE c.id <> v_me.id
      AND c.gender = v_target_gender
      AND c.is_paused = false
      AND c.is_banned = false
      AND EXISTS (SELECT 1 FROM famo_private.dating_photos ph WHERE ph.player_id = c.id)
      AND NOT famo_private.dating_pair_blocked(v_me.id, c.id)
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes sw
        WHERE sw.actor_player_id = v_me.id
          AND sw.target_player_id = c.id
      )
      AND (v_min_age IS NULL OR c.age >= v_min_age)
      AND (v_max_age IS NULL OR c.age <= v_max_age)
      AND (v_cc IS NULL OR c.country_code = v_cc)
      AND (v_city IS NULL OR c.city ILIKE '%' || v_city || '%')
      AND (v_marital IS NULL OR c.marital_status = v_marital)
      AND (v_goal IS NULL OR c.looking_for = v_goal)
      AND (
        v_interest IS NULL
        OR EXISTS (
          SELECT 1 FROM unnest(c.interests) i
          WHERE lower(i) LIKE '%' || lower(v_interest) || '%'
        )
      )
    ORDER BY
      (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
      geo_tier ASC,
      age_diff ASC,
      c.last_active_at DESC
    LIMIT v_limit
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', e.id,
        'display_name', e.display_name,
        'gender', e.gender,
        'age', e.age,
        'country_code', e.country_code,
        'city', e.city,
        'bio', e.bio,
        'marital_status', e.marital_status,
        'looking_for', e.looking_for,
        'interests', to_jsonb(e.interests),
        'icebreaker_question', e.icebreaker_question,
        'icebreaker_answer', e.icebreaker_answer,
        'is_demo', e.is_demo,
        'is_boosted', e.is_boosted,
        'last_active_at', e.last_active_at,
        'geo_tier', e.geo_tier,
        'photos', e.photo_bundle->'photos',
        'photos_hidden', (e.photo_bundle->>'photos_hidden')::boolean,
        'photo_total_count', (e.photo_bundle->>'total_count')::integer
      )
    ),
    '[]'::jsonb
  )
  INTO v_cards
  FROM eligible e;

  RETURN jsonb_build_object(
    'success', true,
    'smart_mode', NOT v_custom_active,
    'cards', v_cards,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- 6.6 Swipe card (`like` | `pass` | `super_like`) with VIP/Coins & Demo auto-match
CREATE OR REPLACE FUNCTION public.dating_swipe_card(
  p_target_player_id uuid,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_vip_tier integer := 0;
  v_likes_rem integer := 0;
  v_super_cost integer := 25;
  v_wallet record;
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
  v_matched boolean := false;
  v_demo_reply text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_direction NOT IN ('like', 'pass', 'super_like') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_direction');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_swipe:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned OR v_target.gender = v_me.gender THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_likes_rem := coalesce((v_quotas->>'likes_remaining')::integer, 0);

  IF p_direction IN ('like', 'super_like') THEN
    IF NOT v_is_unlimited AND v_likes_rem <= 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'daily_likes_limit_reached',
        'entitlements', v_quotas
      );
    END IF;

    IF p_direction = 'super_like' AND NOT v_is_unlimited AND v_vip_tier < 3 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_uid, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF coalesce(v_wallet.coins, 0) < v_super_cost THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'insufficient_coins',
          'required_coins', v_super_cost,
          'entitlements', v_quotas
        );
      END IF;

      UPDATE public.wallets
      SET coins = coins - v_super_cost,
          xp = coalesce(xp, 0) + v_super_cost,
          updated_at = now()
      WHERE user_id = v_uid;
    END IF;

    IF NOT v_is_unlimited THEN
      UPDATE famo_private.dating_daily_usage
      SET likes_used = likes_used + 1
      WHERE user_id = v_uid AND usage_date = v_today;
    END IF;
  END IF;

  INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
  VALUES (v_me.id, v_target.id, p_direction)
  ON CONFLICT (actor_player_id, target_player_id) DO UPDATE
    SET direction = EXCLUDED.direction,
        created_at = now();

  IF p_direction IN ('like', 'super_like') THEN
    IF v_target.is_demo THEN
      INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
      VALUES (v_target.id, v_me.id, 'like')
      ON CONFLICT (actor_player_id, target_player_id) DO NOTHING;
      v_matched := true;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes rev
        WHERE rev.actor_player_id = v_target.id
          AND rev.target_player_id = v_me.id
          AND rev.direction IN ('like', 'super_like')
      ) INTO v_matched;
    END IF;

    IF v_matched THEN
      v_low := least(v_me.id, v_target.id);
      v_high := greatest(v_me.id, v_target.id);

      INSERT INTO famo_private.dating_matches (player_low, player_high, status, last_message_at)
      VALUES (v_low, v_high, 'active', now())
      ON CONFLICT (player_low, player_high) DO UPDATE
        SET status = 'active',
            last_message_at = now()
      RETURNING id INTO v_match_id;

      IF v_target.is_demo AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_match_id
      ) THEN
        v_demo_reply := CASE
          WHEN v_target.country_code IN ('EG','SA','AE','MA','LB','JO')
            THEN 'أهلاً ' || v_me.display_name || '! سعدت جداً بالتطابق معك 🌟 كيف يومك النهارده؟'
          WHEN v_target.country_code IN ('NO','SE')
            THEN 'Hei ' || v_me.display_name || '! Hyggelig match 🌟 Hvordan går dagen din?'
          ELSE 'Hey ' || v_me.display_name || '! Lovely match 🌟 How is your day going?'
        END;
        INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind)
        VALUES (v_match_id, v_target.id, v_demo_reply, 'icebreaker');
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'matched', v_matched,
    'match_id', v_match_id,
    'peer', CASE WHEN v_matched THEN jsonb_build_object(
      'player_id', v_target.id,
      'display_name', v_target.display_name,
      'age', v_target.age,
      'country_code', v_target.country_code,
      'city', v_target.city,
      'photos', famo_private.dating_visible_photos_json(v_target.id, v_me.id)->'photos'
    ) ELSE NULL END,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- 6.7 Rewind last pass / reset passes for replay
CREATE OR REPLACE FUNCTION public.dating_rewind_last_pass()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_last famo_private.dating_swipes;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_vip_tier integer := 0;
  v_cost integer := 15;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_last
  FROM famo_private.dating_swipes
  WHERE actor_player_id = v_me.id
    AND direction = 'pass'
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'nothing_to_rewind');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);

  IF NOT v_is_unlimited AND v_vip_tier < 2 THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost);
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_cost, updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  DELETE FROM famo_private.dating_swipes
  WHERE actor_player_id = v_me.id
    AND target_player_id = v_last.target_player_id;

  RETURN jsonb_build_object(
    'success', true,
    'rewound_player_id', v_last.target_player_id,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_reset_passed_cards()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  DELETE FROM famo_private.dating_swipes
  WHERE actor_player_id = v_me.id
    AND direction = 'pass';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'restored_count', v_deleted);
END;
$$;

-- 6.8 List matches + "Who Liked You" + per-person photo permissions
CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_quotas jsonb;
  v_clear_likes boolean := false;
  v_matches jsonb := '[]'::jsonb;
  v_likes jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_clear_likes := coalesce((v_quotas->>'can_see_likes_clear')::boolean, false);

  WITH my_matches AS (
    SELECT
      m.id AS match_id,
      m.last_message_at,
      m.created_at,
      CASE WHEN m.player_low = v_me.id THEN m.player_high ELSE m.player_low END AS peer_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND (m.player_low = v_me.id OR m.player_high = v_me.id)
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'match_id', mm.match_id,
        'last_message_at', mm.last_message_at,
        'created_at', mm.created_at,
        'thread_unlocked', EXISTS (
          SELECT 1 FROM famo_private.dating_thread_unlocks tu
          WHERE tu.user_id = v_uid AND tu.match_id = mm.match_id
        ),
        'unread_count', (
          SELECT count(*)::integer FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
            AND dm.sender_player_id <> v_me.id
            AND dm.read_at IS NULL
        ),
        'last_message', (
          SELECT jsonb_build_object(
            'body', dm.body,
            'is_mine', dm.sender_player_id = v_me.id,
            'created_at', dm.created_at
          )
          FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
          ORDER BY dm.created_at DESC, dm.id DESC
          LIMIT 1
        ),
        'my_photo_access_for_peer', coalesce(
          (
            SELECT pm.access_state
            FROM famo_private.dating_photo_permissions pm
            WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = p.id
          ),
          'default'
        ),
        'peer', jsonb_build_object(
          'player_id', p.id,
          'display_name', p.display_name,
          'gender', p.gender,
          'age', p.age,
          'country_code', p.country_code,
          'city', p.city,
          'bio', p.bio,
          'marital_status', p.marital_status,
          'looking_for', p.looking_for,
          'interests', to_jsonb(p.interests),
          'icebreaker_question', p.icebreaker_question,
          'icebreaker_answer', p.icebreaker_answer,
          'is_demo', p.is_demo,
          'last_active_at', p.last_active_at,
          'photo_bundle', famo_private.dating_visible_photos_json(p.id, v_me.id)
        )
      )
      ORDER BY mm.last_message_at DESC, mm.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_matches
  FROM my_matches mm
  JOIN famo_private.dating_profiles p ON p.id = mm.peer_id
  WHERE p.is_banned = false
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.display_name ELSE left(p.display_name, 1) || '***' END,
        'age', p.age,
        'country_code', p.country_code,
        'city', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.city ELSE '' END,
        'direction', sw.direction,
        'blurred', NOT (v_clear_likes OR sw.direction = 'super_like'),
        'photo_url', CASE
          WHEN v_clear_likes OR sw.direction = 'super_like'
            THEN (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url')
          ELSE NULL
        END,
        'liked_at', sw.created_at
      )
      ORDER BY sw.direction = 'super_like' DESC, sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_paused = false
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = p.id
    );

  RETURN jsonb_build_object(
    'success', true,
    'matches', v_matches,
    'likes_you', v_likes,
    'entitlements', v_quotas
  );
END;
$$;

-- 6.9 Isolated Game Chat (Text + Icebreakers ONLY, VIP Free Quotas + Coins Unlock)
CREATE OR REPLACE FUNCTION public.dating_get_messages(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer_id uuid;
  v_peer famo_private.dating_profiles;
  v_msgs jsonb := '[]'::jsonb;
  v_my_access text := 'default';
  v_unlocked boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  UPDATE famo_private.dating_messages
  SET read_at = now()
  WHERE match_id = v_match.id
    AND sender_player_id = v_peer_id
    AND read_at IS NULL;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', dm.id,
        'body', dm.body,
        'kind', dm.kind,
        'is_mine', (dm.sender_player_id = v_me.id),
        'created_at', dm.created_at
      )
      ORDER BY dm.created_at ASC, dm.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_msgs
  FROM (
    SELECT * FROM famo_private.dating_messages
    WHERE match_id = v_match.id
    ORDER BY created_at DESC, id DESC
    LIMIT 120
  ) dm;

  SELECT coalesce(pm.access_state, 'default')
  INTO v_my_access
  FROM famo_private.dating_photo_permissions pm
  WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = v_peer_id;

  SELECT EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu
    WHERE tu.user_id = v_uid AND tu.match_id = v_match.id
  ) INTO v_unlocked;

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match.id,
    'thread_unlocked', v_unlocked,
    'my_photo_access_for_peer', coalesce(v_my_access, 'default'),
    'peer', jsonb_build_object(
      'player_id', v_peer.id,
      'display_name', v_peer.display_name,
      'gender', v_peer.gender,
      'age', v_peer.age,
      'country_code', v_peer.country_code,
      'city', v_peer.city,
      'bio', v_peer.bio,
      'marital_status', v_peer.marital_status,
      'looking_for', v_peer.looking_for,
      'interests', to_jsonb(v_peer.interests),
      'icebreaker_question', v_peer.icebreaker_question,
      'icebreaker_answer', v_peer.icebreaker_answer,
      'is_demo', v_peer.is_demo,
      'last_active_at', v_peer.last_active_at,
      'photo_bundle', famo_private.dating_visible_photos_json(v_peer.id, v_me.id)
    ),
    'messages', v_msgs,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_send_message(
  p_match_id uuid,
  p_body text,
  p_kind text DEFAULT 'text'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer famo_private.dating_profiles;
  v_peer_id uuid;
  v_body text := left(btrim(coalesce(p_body, '')), 1000);
  v_kind text := CASE WHEN lower(coalesce(p_kind, 'text')) = 'icebreaker' THEN 'icebreaker' ELSE 'text' END;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_thread_unlocked boolean := false;
  v_msgs_rem integer := 0;
  v_msg_id bigint;
  v_demo_reply text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF char_length(v_body) < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'empty_message');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_chat:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_msgs_rem := coalesce((v_quotas->>'messages_remaining')::integer, 0);

  SELECT EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu
    WHERE tu.user_id = v_uid AND tu.match_id = v_match.id
  ) INTO v_thread_unlocked;

  IF NOT v_is_unlimited AND NOT v_thread_unlocked THEN
    IF v_msgs_rem <= 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'message_quota_reached',
        'entitlements', v_quotas
      );
    END IF;

    UPDATE famo_private.dating_daily_usage
    SET free_messages_used = free_messages_used + 1
    WHERE user_id = v_uid AND usage_date = v_today;
  END IF;

  INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
  VALUES (v_match.id, v_me.id, v_body, v_kind, 0)
  RETURNING id INTO v_msg_id;

  UPDATE famo_private.dating_matches
  SET last_message_at = now()
  WHERE id = v_match.id;

  IF v_peer.is_demo THEN
    v_demo_reply := CASE
      WHEN v_peer.country_code IN ('EG','SA','AE','MA','LB','JO')
        THEN 'رسالتك وصلت يا ' || v_me.display_name || ' 😊 مبسوطة بالكلام معك! قولي أكثر عن اهتماماتك؟'
      WHEN v_peer.country_code IN ('NO','SE')
        THEN 'Takk for meldingen ' || v_me.display_name || ' 😊 Fortell gjerne litt mer om deg!'
      ELSE 'Thanks for your message ' || v_me.display_name || ' 😊 Enjoying our chat — what do you enjoy doing on weekends?'
    END;
    INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, created_at)
    VALUES (v_match.id, v_peer.id, v_demo_reply, 'text', now() + interval '1 second');

    UPDATE famo_private.dating_matches
    SET last_message_at = now() + interval '1 second'
    WHERE id = v_match.id;
  END IF;

  RETURN public.dating_get_messages(v_match.id);
END;
$$;

-- 6.10 Paid Coin Feature Unlocks (free for VIP 5 & Staff)
CREATE OR REPLACE FUNCTION public.dating_unlock_feature(
  p_feature text,
  p_match_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_is_staff boolean := famo_private.is_ai_staff_unlimited(v_uid);
  v_vip_tier integer := famo_private.resolve_active_vip_tier(v_uid);
  v_is_unlimited boolean := (v_is_staff OR v_vip_tier >= 5);
  v_cost integer := 0;
  v_wallet record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_unlock:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  v_cost := CASE p_feature
    WHEN 'daily_likes' THEN 50
    WHEN 'thread_chat' THEN 40
    WHEN 'message_pack' THEN 50
    WHEN 'boost' THEN 80
    ELSE -1
  END;

  IF v_cost < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_feature');
  END IF;

  IF p_feature = 'thread_chat' AND (
    p_match_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM famo_private.dating_matches m
      WHERE m.id = p_match_id AND m.status = 'active'
        AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF p_feature = 'thread_chat' AND EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu
    WHERE tu.user_id = v_uid AND tu.match_id = p_match_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_unlocked', true, 'entitlements', famo_private.dating_quotas_for_user(v_uid));
  END IF;

  IF v_is_unlimited THEN
    v_cost := 0;
  ELSE
    INSERT INTO public.wallets (user_id, coins, gems, level, xp)
    VALUES (v_uid, 0, 0, 1, 0)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    IF coalesce(v_wallet.coins, 0) < v_cost THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_cost,
        'wallet_coins', coalesce(v_wallet.coins, 0)
      );
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_cost,
        xp = coalesce(xp, 0) + v_cost,
        updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  INSERT INTO famo_private.dating_daily_usage (user_id, usage_date)
  VALUES (v_uid, v_today)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  IF p_feature = 'daily_likes' THEN
    UPDATE famo_private.dating_daily_usage
    SET bonus_likes_bought = bonus_likes_bought + 35
    WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'message_pack' THEN
    UPDATE famo_private.dating_daily_usage
    SET bonus_messages_bought = bonus_messages_bought + 25
    WHERE user_id = v_uid AND usage_date = v_today;
  ELSIF p_feature = 'thread_chat' THEN
    INSERT INTO famo_private.dating_thread_unlocks (user_id, match_id, coins_paid)
    VALUES (v_uid, p_match_id, v_cost)
    ON CONFLICT (user_id, match_id) DO NOTHING;
  ELSIF p_feature = 'boost' THEN
    UPDATE famo_private.dating_profiles
    SET boosted_until = greatest(coalesce(boosted_until, now()), now()) + interval '24 hours'
    WHERE id = v_me.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'feature', p_feature,
    'coins_charged', v_cost,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- 6.11 Per-Person Photo Visibility Control ('allow' | 'hide' | 'default')
CREATE OR REPLACE FUNCTION public.dating_set_person_photo_permission(
  p_target_player_id uuid,
  p_access_state text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_state text := lower(btrim(coalesce(p_access_state, 'default')));
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  IF p_target_player_id IS NULL OR p_target_player_id = v_me.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target');
  END IF;

  IF v_state = 'default' THEN
    DELETE FROM famo_private.dating_photo_permissions
    WHERE owner_player_id = v_me.id
      AND viewer_player_id = p_target_player_id;
  ELSIF v_state IN ('allow', 'hide') THEN
    INSERT INTO famo_private.dating_photo_permissions (owner_player_id, viewer_player_id, access_state, updated_at)
    VALUES (v_me.id, p_target_player_id, v_state, now())
    ON CONFLICT (owner_player_id, viewer_player_id) DO UPDATE
      SET access_state = EXCLUDED.access_state,
          updated_at = now();
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_state');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'target_player_id', p_target_player_id,
    'access_state', v_state
  );
END;
$$;

-- 6.12 Block, Unmatch, Report & Pause/Delete Card
CREATE OR REPLACE FUNCTION public.dating_block_or_report(
  p_target_player_id uuid,
  p_action text,
  p_reason text DEFAULT '',
  p_details text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  IF p_target_player_id IS NULL OR p_target_player_id = v_me.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target');
  END IF;

  IF p_action IN ('block', 'report_and_block') THEN
    INSERT INTO famo_private.dating_blocks (blocker_player_id, blocked_player_id)
    VALUES (v_me.id, p_target_player_id)
    ON CONFLICT DO NOTHING;

    UPDATE famo_private.dating_matches
    SET status = 'unmatched'
    WHERE player_low = least(v_me.id, p_target_player_id)
      AND player_high = greatest(v_me.id, p_target_player_id);
  ELSIF p_action = 'unmatch' THEN
    UPDATE famo_private.dating_matches
    SET status = 'unmatched'
    WHERE player_low = least(v_me.id, p_target_player_id)
      AND player_high = greatest(v_me.id, p_target_player_id);
  END IF;

  IF p_action IN ('report', 'report_and_block') THEN
    INSERT INTO famo_private.dating_reports (reporter_player_id, reported_player_id, reason, details)
    VALUES (
      v_me.id,
      p_target_player_id,
      coalesce(NULLIF(btrim(p_reason), ''), 'inappropriate'),
      left(btrim(coalesce(p_details, '')), 500)
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'action', p_action);
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_pause_or_delete(p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  IF p_action = 'pause' THEN
    UPDATE famo_private.dating_profiles SET is_paused = true, updated_at = now() WHERE id = v_me.id;
    RETURN jsonb_build_object('success', true, 'is_paused', true);
  ELSIF p_action = 'resume' THEN
    UPDATE famo_private.dating_profiles SET is_paused = false, last_active_at = now(), updated_at = now() WHERE id = v_me.id;
    RETURN jsonb_build_object('success', true, 'is_paused', false);
  ELSIF p_action = 'delete_permanently' THEN
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_profiles WHERE id = v_me.id;
    RETURN jsonb_build_object('success', true, 'deleted', true);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. HOME SHOWCASE SHELF & "PEOPLE WORTH KNOWING" UPGRADE + ADMIN DEMO MANAGER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_home_showcase(p_limit integer DEFAULT 10)
RETURNS TABLE(
  player_id uuid,
  display_name text,
  gender text,
  age integer,
  country_code text,
  city text,
  looking_for text,
  interests text[],
  primary_photo_url text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_my_game_id uuid := NULL;
  v_my_gender text := NULL;
  v_my_cc text := NULL;
  v_target_gender text := NULL;
  v_lim integer := least(greatest(coalesce(p_limit, 10), 1), 20);
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT dp.id, dp.gender, dp.country_code
    INTO v_my_game_id, v_my_gender, v_my_cc
    FROM famo_private.dating_profiles dp
    WHERE dp.user_id = v_uid;

    IF v_my_gender IS NULL THEN
      SELECT lower(NULLIF(btrim(p.gender), '')), upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), '')))
      INTO v_my_gender, v_my_cc
      FROM public.profiles p
      WHERE p.id = v_uid;
    END IF;

    IF v_my_gender = 'male' THEN
      v_target_gender := 'female';
    ELSIF v_my_gender = 'female' THEN
      v_target_gender := 'male';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    c.id AS player_id,
    c.display_name,
    c.gender,
    c.age,
    c.country_code,
    c.city,
    c.looking_for,
    c.interests,
    ph.photo_url AS primary_photo_url
  FROM famo_private.dating_profiles c
  CROSS JOIN LATERAL (
    SELECT p1.photo_url
    FROM famo_private.dating_photos p1
    WHERE p1.player_id = c.id
    ORDER BY p1.is_primary DESC, p1.sort_order ASC, p1.created_at ASC
    LIMIT 1
  ) ph
  WHERE c.is_paused = false
    AND c.is_banned = false
    AND (v_my_game_id IS NULL OR c.id <> v_my_game_id)
    AND (v_target_gender IS NULL OR c.gender = v_target_gender)
    AND (v_my_game_id IS NULL OR NOT famo_private.dating_pair_blocked(v_my_game_id, c.id))
    AND (
      v_uid IS NULL OR c.user_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.blocks blk
        WHERE (blk.blocker = v_uid AND blk.blocked = c.user_id)
           OR (blk.blocker = c.user_id AND blk.blocked = v_uid)
      )
    )
  ORDER BY
    (v_my_cc IS NOT NULL AND c.country_code = v_my_cc) DESC,
    (c.boosted_until IS NOT NULL AND c.boosted_until > now()) DESC,
    c.last_active_at DESC
  LIMIT v_lim;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_recommended_famo_people(p_limit integer DEFAULT 18)
RETURNS TABLE(
  profile_id bigint,
  name text,
  avatar_url text,
  age integer,
  gender text,
  living_in text,
  "from" text,
  country_code text,
  is_active boolean,
  last_seen timestamptz,
  mutual_count integer,
  same_country boolean,
  reason_kind text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me_cc text := NULL;
  v_me_from_cc text := NULL;
  v_lim integer := least(greatest(coalesce(p_limit, 18), 1), 30);
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''))),
      upper(coalesce(NULLIF(btrim(p.from_code), ''), NULLIF(btrim(p.from_country_code), '')))
    INTO v_me_cc, v_me_from_cc
    FROM public.profiles p
    WHERE p.id = v_uid;
  END IF;

  RETURN QUERY
  WITH my_follows AS (
    SELECT uf.following_id
    FROM public.user_follows uf
    WHERE v_uid IS NOT NULL AND uf.follower_id = v_uid
  ),
  my_families AS (
    SELECT am.agency_id
    FROM public.agency_memberships am
    WHERE v_uid IS NOT NULL AND am.user_id = v_uid AND am.left_at IS NULL
  ),
  fof AS (
    SELECT uf2.following_id AS candidate_id, count(DISTINCT uf2.follower_id)::integer AS m_cnt
    FROM public.user_follows uf2
    JOIN my_follows mf ON mf.following_id = uf2.follower_id
    WHERE v_uid IS NOT NULL
      AND uf2.following_id <> v_uid
    GROUP BY uf2.following_id
  ),
  candidates AS (
    SELECT
      p.profile_id,
      p.name,
      p.avatar_url,
      p.age,
      p.gender,
      p.living_in,
      p."from",
      coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), '')) AS country_code,
      (NOT coalesce(p.is_blocked, false)) AS is_active,
      coalesce(p.last_seen, p.last_seen_at) AS last_seen,
      coalesce(f.m_cnt, 0) AS mutual_count,
      (
        v_me_cc IS NOT NULL
        AND upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), '')) = v_me_cc
      ) AS same_country,
      (
        v_uid IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.agency_memberships am2
          JOIN my_families myf ON myf.agency_id = am2.agency_id
          WHERE am2.user_id = p.id AND am2.left_at IS NULL
        )
      ) AS same_family,
      (
        v_me_from_cc IS NOT NULL
        AND upper(coalesce(NULLIF(btrim(p.from_code), ''), NULLIF(btrim(p.from_country_code), ''), '')) = v_me_from_cc
      ) AS same_origin
    FROM public.profiles p
    LEFT JOIN fof f ON f.candidate_id = p.id
    WHERE coalesce(p.is_blocked, false) = false
      AND nullif(btrim(p.name), '') IS NOT NULL
      AND nullif(btrim(p.avatar_url), '') IS NOT NULL
      AND p.avatar_url !~* '(default[-_]?avatar|placeholder|ui-avatars|dicebear)'
      AND p.profile_id IS NOT NULL
      AND (v_uid IS NULL OR p.id <> v_uid)
      AND (v_uid IS NULL OR famo_private.connections_allowed(v_uid, p.id))
      AND (v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM my_follows mf WHERE mf.following_id = p.id))
  )
  SELECT
    c.profile_id,
    c.name,
    c.avatar_url,
    c.age,
    c.gender,
    c.living_in,
    c."from",
    c.country_code,
    c.is_active,
    c.last_seen,
    c.mutual_count,
    c.same_country,
    CASE
      WHEN c.mutual_count > 0 THEN 'mutual'
      WHEN c.same_country THEN 'nearby'
      WHEN c.same_family OR c.same_origin THEN 'community'
      ELSE 'active'
    END AS reason_kind
  FROM candidates c
  ORDER BY
    (c.mutual_count > 0) DESC,
    c.same_country DESC,
    c.same_family DESC,
    c.mutual_count DESC,
    c.same_origin DESC,
    c.last_seen DESC NULLS LAST
  LIMIT v_lim;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_dating_game_manage(
  p_action text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := btrim(coalesce(p_payload->>'search', ''));
  v_target_uid uuid;
  v_target_prof record;
  v_gender text;
  v_age integer;
  v_cc text;
  v_photo text;
  v_player_id uuid;
  v_stats jsonb;
  v_cards jsonb;
  v_real_accounts jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_ai_staff_unlimited(v_uid) THEN
    RAISE EXCEPTION 'staff_access_required' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'seed_demos' THEN
    RETURN famo_private.seed_famo_crush_demo_players();

  ELSIF p_action = 'enroll_user' THEN
    v_target_uid := NULLIF(p_payload->>'user_id', '')::uuid;
    IF v_target_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_id_required');
    END IF;

    SELECT
      p.id,
      coalesce(NULLIF(btrim(p.name), ''), 'Famo Player') AS name,
      lower(coalesce(NULLIF(btrim(p.gender), ''), '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), 'NO')) AS cc,
      coalesce(p.living_in, '') AS city,
      coalesce(p.bio, '') AS bio,
      p.avatar_url
    INTO v_target_prof
    FROM public.profiles p
    WHERE p.id = v_target_uid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;

    v_gender := coalesce(
      NULLIF(lower(btrim(coalesce(p_payload->>'gender', ''))), ''),
      CASE WHEN v_target_prof.gender IN ('male', 'female') THEN v_target_prof.gender ELSE 'male' END
    );
    IF v_gender NOT IN ('male', 'female') THEN
      v_gender := 'male';
    END IF;

    v_age := coalesce(
      (p_payload->>'age')::integer,
      CASE WHEN coalesce(v_target_prof.age, 0) BETWEEN 18 AND 80 THEN v_target_prof.age ELSE 27 END
    );
    v_cc := upper(coalesce(NULLIF(btrim(coalesce(p_payload->>'country_code', '')), ''), CASE WHEN char_length(v_target_prof.cc) = 2 THEN v_target_prof.cc ELSE 'NO' END));
    v_photo := coalesce(
      NULLIF(btrim(v_target_prof.avatar_url), ''),
      CASE WHEN v_gender = 'female' THEN '/crush-demos/f1.webp' ELSE '/crush-demos/m1.webp' END
    );

    INSERT INTO famo_private.dating_profiles (
      user_id, is_demo, display_name, gender, age, country_code, city, bio,
      looking_for, interests, icebreaker_question, icebreaker_answer,
      lock_extra_photos_by_default, is_paused, is_banned
    )
    VALUES (
      v_target_uid,
      false,
      left(v_target_prof.name, 40),
      v_gender,
      v_age,
      v_cc,
      left(v_target_prof.city, 80),
      left(coalesce(NULLIF(v_target_prof.bio, ''), 'Testing Famo Crush privacy & matching experience.'), 500),
      'serious',
      ARRAY['Coffee', 'Travel', 'Music'],
      'Ideal weekend?',
      'Good company, coffee by the water, and exploring somewhere new.',
      true,
      false,
      false
    )
    ON CONFLICT (user_id) DO UPDATE SET
      gender = EXCLUDED.gender,
      is_paused = false,
      is_banned = false,
      last_active_at = now(),
      updated_at = now()
    RETURNING id INTO v_player_id;

    IF NOT EXISTS (SELECT 1 FROM famo_private.dating_photos WHERE player_id = v_player_id) THEN
      INSERT INTO famo_private.dating_photos (player_id, photo_url, sort_order, is_primary)
      VALUES
        (v_player_id, v_photo, 0, true),
        (v_player_id, '/creator-photos/travel.webp', 1, false);
    END IF;

    RETURN jsonb_build_object('success', true, 'player_id', v_player_id);

  ELSIF p_action = 'toggle_pause' THEN
    v_player_id := NULLIF(p_payload->>'player_id', '')::uuid;
    UPDATE famo_private.dating_profiles
    SET is_paused = NOT is_paused, updated_at = now()
    WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'remove_player' THEN
    v_player_id := NULLIF(p_payload->>'player_id', '')::uuid;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_profiles WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'reset_demo_swipes' THEN
    DELETE FROM famo_private.dating_swipes sw
    USING famo_private.dating_profiles me
    WHERE sw.actor_player_id = me.id
      AND me.user_id IS NOT NULL
      AND (p_payload->>'only_mine' IS DISTINCT FROM 'true' OR me.user_id = v_uid);
    RETURN jsonb_build_object('success', true);
  END IF;

  -- Default: 'dashboard'
  SELECT jsonb_build_object(
    'total_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_banned = false),
    'male_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'male' AND is_paused = false AND is_banned = false),
    'female_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'female' AND is_paused = false AND is_banned = false),
    'demo_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = true),
    'real_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = false),
    'total_matches', (SELECT count(*) FROM famo_private.dating_matches WHERE status = 'active'),
    'total_messages', (SELECT count(*) FROM famo_private.dating_messages),
    'pending_reports', (SELECT count(*) FROM famo_private.dating_reports WHERE status = 'pending')
  ) INTO v_stats;

  SELECT coalesce(jsonb_agg(t), '[]'::jsonb)
  INTO v_cards
  FROM (
    SELECT
      dp.id AS player_id,
      dp.display_name,
      dp.gender,
      dp.age,
      dp.country_code,
      dp.city,
      dp.is_demo,
      dp.is_paused,
      dp.last_active_at,
      (SELECT count(*)::integer FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id) AS photo_count,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) AS primary_photo_url
    FROM famo_private.dating_profiles dp
    ORDER BY dp.is_demo ASC, dp.created_at DESC
    LIMIT 60
  ) t;

  SELECT coalesce(jsonb_agg(u), '[]'::jsonb)
  INTO v_real_accounts
  FROM (
    SELECT
      p.id AS user_id,
      p.profile_id,
      coalesce(p.name, 'Famo Member') AS name,
      p.avatar_url,
      lower(coalesce(p.gender, '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(p.living_in_code, ''), NULLIF(p.living_in_country_code, ''), '')) AS country_code,
      coalesce(p.is_vip, false) AS is_vip,
      coalesce(p.vip_number, 0) AS vip_number,
      (dp.id IS NOT NULL) AS is_enrolled,
      dp.id AS game_player_id,
      dp.gender AS game_gender
    FROM public.profiles p
    LEFT JOIN famo_private.dating_profiles dp ON dp.user_id = p.id
    WHERE (
      v_search = ''
      OR p.name ILIKE '%' || v_search || '%'
      OR p.profile_id::text = v_search
    )
    ORDER BY (dp.id IS NOT NULL) DESC, coalesce(p.last_seen, p.created_at) DESC NULLS LAST
    LIMIT 40
  ) u;

  RETURN jsonb_build_object(
    'success', true,
    'stats', v_stats,
    'cards', v_cards,
    'accounts', v_real_accounts
  );
END;
$$;

-- Lock down EXECUTE grants properly
REVOKE ALL ON FUNCTION
  public.dating_prepare_onboarding(),
  public.dating_get_my_state(),
  public.dating_upsert_my_profile(jsonb),
  public.dating_manage_photo(text, uuid, text, text),
  public.dating_discover_cards(jsonb),
  public.dating_swipe_card(uuid, text),
  public.dating_rewind_last_pass(),
  public.dating_reset_passed_cards(),
  public.dating_list_matches_and_likes(),
  public.dating_get_messages(uuid),
  public.dating_send_message(uuid, text, text),
  public.dating_unlock_feature(text, uuid),
  public.dating_set_person_photo_permission(uuid, text),
  public.dating_block_or_report(uuid, text, text, text),
  public.dating_pause_or_delete(text),
  public.admin_dating_game_manage(text, jsonb)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.dating_prepare_onboarding(),
  public.dating_get_my_state(),
  public.dating_upsert_my_profile(jsonb),
  public.dating_manage_photo(text, uuid, text, text),
  public.dating_discover_cards(jsonb),
  public.dating_swipe_card(uuid, text),
  public.dating_rewind_last_pass(),
  public.dating_reset_passed_cards(),
  public.dating_list_matches_and_likes(),
  public.dating_get_messages(uuid),
  public.dating_send_message(uuid, text, text),
  public.dating_unlock_feature(text, uuid),
  public.dating_set_person_photo_permission(uuid, text),
  public.dating_block_or_report(uuid, text, text, text),
  public.dating_pause_or_delete(text),
  public.admin_dating_game_manage(text, jsonb)
TO authenticated;

REVOKE ALL ON FUNCTION
  public.dating_home_showcase(integer),
  public.get_recommended_famo_people(integer)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.dating_home_showcase(integer),
  public.get_recommended_famo_people(integer)
TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. INITIALIZE DEMO SEED + BOOTSTRAP `home.explore` FAMO CRUSH CARD
-- ----------------------------------------------------------------------------
SELECT famo_private.seed_famo_crush_demo_players();

DO $$
DECLARE
  v_asset uuid;
  v_item uuid;
  v_version bigint;
  v_body jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM famo_private.visual_items
    WHERE import_key = 'bootstrap:home.explore:crush'
  ) THEN
    INSERT INTO famo_private.visual_assets (name, source, uri, mime_type)
    VALUES ('Famo Crush', 'static', '/creator-photos/crush.webp', 'image/webp')
    ON CONFLICT (uri) DO NOTHING;

    SELECT id INTO v_asset
    FROM famo_private.visual_assets
    WHERE uri = '/creator-photos/crush.webp';

    v_body := jsonb_build_object(
      'key', 'crush',
      'type', 'Card',
      'title', 'Famo Crush',
      'title_ar', 'نبض فامو',
      'description', 'Playful matching with a 100% private identity.',
      'description_ar', 'لعبة تعارف ممتعة بهوية مستقلة وسرية تامة.',
      'cta', 'PLAY FREE',
      'cta_ar', 'العب مجاناً',
      'destination', '/crush',
      'accent', '#e11d48',
      'asset_id', v_asset,
      'placements', jsonb_build_array(
        jsonb_build_object('location', 'home.explore', 'order', -1)
      )
    );

    PERFORM famo_private.validate_visual(v_body);

    INSERT INTO famo_private.visual_items (name, import_key, draft, phase, visible, archived)
    VALUES ('Famo Crush', 'bootstrap:home.explore:crush', v_body, 'Published', true, false)
    RETURNING id INTO v_item;

    INSERT INTO famo_private.visual_versions (item_id, number, body)
    VALUES (v_item, 1, v_body)
    RETURNING id INTO v_version;

    UPDATE famo_private.visual_items
    SET published_version = v_version
    WHERE id = v_item;

    INSERT INTO famo_private.visual_placements (item_id, location_key, sort_order)
    VALUES (v_item, 'home.explore', -1);

    INSERT INTO famo_private.visual_audit (item_id, action, revision)
    VALUES (v_item, 'bootstrap', 1);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

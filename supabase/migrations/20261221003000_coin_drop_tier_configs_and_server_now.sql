-- Coin Drop tier configs for Admin customization + server_now clock sync in list_context_coin_drops

BEGIN;

CREATE TABLE IF NOT EXISTS public.coin_drop_tier_configs (
  tier text PRIMARY KEY CHECK (tier IN ('chest', 'plane', 'eagle')),
  name_en text NOT NULL,
  name_ar text NOT NULL,
  badge_en text,
  badge_ar text,
  min_coins integer NOT NULL CHECK (min_coins >= 1000),
  icon_url text,
  coin_icon_url text,
  animation_asset_url text,
  animation_asset_type text,
  animation_duration_ms integer NOT NULL DEFAULT 5500 CHECK (animation_duration_ms BETWEEN 1500 AND 15000),
  blend_mode text NOT NULL DEFAULT 'screen' CHECK (blend_mode IN ('screen', 'normal')),
  alpha_layout text NOT NULL DEFAULT 'none' CHECK (alpha_layout IN ('none', 'sbs_rgb_alpha')),
  sound_key text,
  coin_count integer NOT NULL DEFAULT 16 CHECK (coin_count BETWEEN 6 AND 40),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.coin_drop_tier_configs (
  tier,
  name_en,
  name_ar,
  badge_en,
  badge_ar,
  min_coins,
  icon_url,
  coin_icon_url,
  animation_duration_ms,
  coin_count
)
VALUES
  (
    'chest',
    'Mr. Famo Treasure Chest',
    'مستر فامو وصندوق الكنز',
    'Classic 🎁',
    'كلاسيكي 🎁',
    1000,
    '/gifts/coin-drop/mr-famo-chest.svg',
    '/gifts/coin-drop/famo-coin.svg',
    4800,
    14
  ),
  (
    'plane',
    'Golden Plane',
    'الطائرة الذهبية',
    'Deluxe ✈️',
    'فخم ✈️',
    5000,
    '/gifts/coin-drop/golden-plane.svg',
    '/gifts/coin-drop/famo-coin.svg',
    5500,
    18
  ),
  (
    'eagle',
    'Royal Golden Eagle',
    'النسر الذهبي الملكي',
    'Legendary 🦅',
    'أسطوري 🦅',
    25000,
    '/gifts/coin-drop/golden-eagle.svg',
    '/gifts/coin-drop/famo-coin.svg',
    6500,
    24
  )
ON CONFLICT (tier) DO NOTHING;

ALTER TABLE public.coin_drop_tier_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coin_drop_tier_configs_read ON public.coin_drop_tier_configs;
CREATE POLICY coin_drop_tier_configs_read
  ON public.coin_drop_tier_configs
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS coin_drop_tier_configs_admin ON public.coin_drop_tier_configs;
CREATE POLICY coin_drop_tier_configs_admin
  ON public.coin_drop_tier_configs
  FOR ALL
  TO authenticated
  USING (
    public.has_staff_permission(auth.uid(), 'can_manage_gifts'::text)
    OR public.is_admin(auth.uid())
  )
  WITH CHECK (
    public.has_staff_permission(auth.uid(), 'can_manage_gifts'::text)
    OR public.is_admin(auth.uid())
  );

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.coin_drop_tier_configs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.admin_upsert_coin_drop_tier_config(
  p_tier text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tier text := lower(btrim(COALESCE(p_tier, '')));
  v_payload jsonb := COALESCE(p_payload, '{}'::jsonb);
  v_blend text;
  v_alpha text;
  v_duration integer;
  v_coin_count integer;
  v_row public.coin_drop_tier_configs%rowtype;
BEGIN
  IF v_uid IS NULL OR NOT (
    public.has_staff_permission(v_uid, 'can_manage_gifts'::text)
    OR public.is_admin(v_uid)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_tier NOT IN ('chest', 'plane', 'eagle') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_tier');
  END IF;

  SELECT * INTO v_row
  FROM public.coin_drop_tier_configs
  WHERE tier = v_tier;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tier_not_found');
  END IF;

  v_blend := CASE
    WHEN lower(btrim(COALESCE(v_payload->>'blend_mode', v_row.blend_mode))) = 'normal' THEN 'normal'
    ELSE 'screen'
  END;

  v_alpha := CASE
    WHEN lower(btrim(COALESCE(v_payload->>'alpha_layout', v_row.alpha_layout))) = 'sbs_rgb_alpha' THEN 'sbs_rgb_alpha'
    ELSE 'none'
  END;

  v_duration := GREATEST(
    1500,
    LEAST(15000, COALESCE((v_payload->>'animation_duration_ms')::integer, v_row.animation_duration_ms))
  );

  v_coin_count := GREATEST(
    6,
    LEAST(40, COALESCE((v_payload->>'coin_count')::integer, v_row.coin_count))
  );

  UPDATE public.coin_drop_tier_configs
  SET name_en = COALESCE(NULLIF(btrim(COALESCE(v_payload->>'name_en', '')), ''), v_row.name_en),
      name_ar = COALESCE(NULLIF(btrim(COALESCE(v_payload->>'name_ar', '')), ''), v_row.name_ar),
      badge_en = CASE
        WHEN v_payload ? 'badge_en' THEN NULLIF(btrim(COALESCE(v_payload->>'badge_en', '')), '')
        ELSE v_row.badge_en
      END,
      badge_ar = CASE
        WHEN v_payload ? 'badge_ar' THEN NULLIF(btrim(COALESCE(v_payload->>'badge_ar', '')), '')
        ELSE v_row.badge_ar
      END,
      icon_url = CASE
        WHEN v_payload ? 'icon_url' THEN NULLIF(btrim(COALESCE(v_payload->>'icon_url', '')), '')
        ELSE v_row.icon_url
      END,
      coin_icon_url = CASE
        WHEN v_payload ? 'coin_icon_url' THEN NULLIF(btrim(COALESCE(v_payload->>'coin_icon_url', '')), '')
        ELSE v_row.coin_icon_url
      END,
      animation_asset_url = CASE
        WHEN v_payload ? 'animation_asset_url' THEN NULLIF(btrim(COALESCE(v_payload->>'animation_asset_url', '')), '')
        ELSE v_row.animation_asset_url
      END,
      animation_asset_type = CASE
        WHEN v_payload ? 'animation_asset_type' THEN NULLIF(btrim(COALESCE(v_payload->>'animation_asset_type', '')), '')
        ELSE v_row.animation_asset_type
      END,
      animation_duration_ms = v_duration,
      blend_mode = v_blend,
      alpha_layout = v_alpha,
      sound_key = CASE
        WHEN v_payload ? 'sound_key' THEN NULLIF(btrim(COALESCE(v_payload->>'sound_key', '')), '')
        ELSE v_row.sound_key
      END,
      coin_count = v_coin_count,
      metadata = CASE
        WHEN v_payload ? 'metadata' AND jsonb_typeof(v_payload->'metadata') = 'object' THEN v_payload->'metadata'
        ELSE v_row.metadata
      END,
      is_active = CASE
        WHEN v_payload ? 'is_active' THEN COALESCE((v_payload->>'is_active')::boolean, v_row.is_active)
        ELSE v_row.is_active
      END,
      updated_at = now()
  WHERE tier = v_tier
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'success', true,
    'config', to_jsonb(v_row)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_coin_drop_tier_config(text, jsonb) TO authenticated;

-- Update list_context_coin_drops to include server_now for client clock-skew compensation
CREATE OR REPLACE FUNCTION public.list_context_coin_drops(
  p_surface text,
  p_context_id uuid,
  p_limit integer DEFAULT 15
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(btrim(COALESCE(p_surface, '')));
  v_limit integer := GREATEST(1, LEAST(50, COALESCE(p_limit, 15)));
  v_drops jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR v_surface NOT IN ('room', 'broadcast') OR p_context_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'server_now', now(), 'drops', '[]'::jsonb);
  END IF;

  PERFORM public.settle_expired_coin_drops(v_surface, p_context_id);

  SELECT COALESCE(jsonb_agg(item ORDER BY (item->>'created_at') DESC), '[]'::jsonb)
  INTO v_drops
  FROM (
    SELECT jsonb_build_object(
      'id', d.id,
      'surface', d.surface,
      'context_id', d.context_id,
      'sender_id', d.sender_id,
      'sender_name', d.sender_name,
      'sender_avatar_url', d.sender_avatar_url,
      'tier', d.tier,
      'total_coins', d.total_coins,
      'remaining_coins', d.remaining_coins,
      'max_claims', d.max_claims,
      'claimed_count', d.claimed_count,
      'refunded_coins', d.refunded_coins,
      'status', d.status,
      'created_at', d.created_at,
      'expires_at', d.expires_at,
      'completed_at', d.completed_at,
      'my_claim_coins', (
        SELECT c.coins_received
        FROM public.coin_drop_claims c
        WHERE c.drop_id = d.id AND c.user_id = v_uid
        LIMIT 1
      ),
      'my_claim_is_refund', COALESCE((
        SELECT c.is_refund
        FROM public.coin_drop_claims c
        WHERE c.drop_id = d.id AND c.user_id = v_uid
        LIMIT 1
      ), false),
      'claims', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'user_id', c.user_id,
            'user_name', c.user_name,
            'user_avatar_url', c.user_avatar_url,
            'coins_received', c.coins_received,
            'is_refund', c.is_refund,
            'created_at', c.created_at
          )
          ORDER BY c.is_refund ASC, c.coins_received DESC, c.created_at ASC
        )
        FROM public.coin_drop_claims c
        WHERE c.drop_id = d.id
      ), '[]'::jsonb)
    ) AS item
    FROM (
      SELECT *
      FROM public.coin_drops
      WHERE surface = v_surface
        AND context_id = p_context_id
      ORDER BY created_at DESC
      LIMIT v_limit
    ) d
  ) sub;

  RETURN jsonb_build_object('success', true, 'server_now', now(), 'drops', v_drops);
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_context_coin_drops(text, uuid, integer) TO authenticated;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261221003000', 'coin_drop_tier_configs_and_server_now')
ON CONFLICT (version) DO NOTHING;

COMMIT;

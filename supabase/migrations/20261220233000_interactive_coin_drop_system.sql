-- Interactive 3-Tier Coin Drop / Coin Rain system (Mr. Famo Chest, Golden Plane, Golden Eagle)
-- Minimum 1,000 coins; visitors & host claim coins (NOT gems), 1 claim per user, sender cannot claim.
-- Unclaimed balance automatically refunds to sender after 60 seconds and appears in the recipients card.

BEGIN;

CREATE TABLE IF NOT EXISTS public.coin_drops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  surface text NOT NULL CHECK (surface IN ('room', 'broadcast')),
  context_id uuid NOT NULL,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  sender_avatar_url text,
  tier text NOT NULL CHECK (tier IN ('chest', 'plane', 'eagle')),
  total_coins integer NOT NULL CHECK (total_coins >= 1000),
  remaining_coins integer NOT NULL CHECK (remaining_coins >= 0),
  max_claims integer NOT NULL CHECK (max_claims >= 2 AND max_claims <= 100),
  claimed_count integer NOT NULL DEFAULT 0 CHECK (claimed_count >= 0),
  refunded_coins integer NOT NULL DEFAULT 0 CHECK (refunded_coins >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_coin_drops_context
  ON public.coin_drops (surface, context_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coin_drops_active_exp
  ON public.coin_drops (status, expires_at);

CREATE TABLE IF NOT EXISTS public.coin_drop_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drop_id uuid NOT NULL REFERENCES public.coin_drops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  user_avatar_url text,
  coins_received integer NOT NULL CHECK (coins_received > 0),
  is_refund boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (drop_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_coin_drop_claims_drop
  ON public.coin_drop_claims (drop_id, created_at ASC);

ALTER TABLE public.coin_drops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coin_drop_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coin_drops_select_authenticated ON public.coin_drops;
CREATE POLICY coin_drops_select_authenticated
  ON public.coin_drops
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS coin_drop_claims_select_authenticated ON public.coin_drop_claims;
CREATE POLICY coin_drop_claims_select_authenticated
  ON public.coin_drop_claims
  FOR SELECT
  TO authenticated
  USING (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.coin_drops;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.coin_drop_claims;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 1. Settle any expired active drops and refund remaining coins to sender (recording sender row with is_refund = true)
CREATE OR REPLACE FUNCTION public.settle_expired_coin_drops(
  p_surface text DEFAULT NULL,
  p_context_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_drop record;
  v_settled integer := 0;
BEGIN
  FOR v_drop IN
    SELECT *
    FROM public.coin_drops
    WHERE status = 'active'
      AND expires_at <= now()
      AND (p_surface IS NULL OR surface = p_surface)
      AND (p_context_id IS NULL OR context_id = p_context_id)
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_drop.remaining_coins > 0 THEN
      PERFORM public.ensure_wallet(v_drop.sender_id);
      UPDATE public.wallets
      SET coins = coins + v_drop.remaining_coins,
          updated_at = now()
      WHERE user_id = v_drop.sender_id;

      INSERT INTO public.coin_drop_claims (
        drop_id, user_id, user_name, user_avatar_url, coins_received, is_refund
      )
      VALUES (
        v_drop.id,
        v_drop.sender_id,
        v_drop.sender_name,
        v_drop.sender_avatar_url,
        v_drop.remaining_coins,
        true
      )
      ON CONFLICT (drop_id, user_id) DO NOTHING;
    END IF;

    UPDATE public.coin_drops
    SET status = CASE WHEN v_drop.remaining_coins = 0 THEN 'completed' ELSE 'expired' END,
        refunded_coins = v_drop.remaining_coins,
        remaining_coins = 0,
        completed_at = now()
    WHERE id = v_drop.id;

    v_settled := v_settled + 1;
  END LOOP;

  RETURN v_settled;
END;
$$;

-- 2. Launch a new Coin Drop (deducts coins atomically, assigns visual tier, starts 60s countdown)
CREATE OR REPLACE FUNCTION public.create_coin_drop(
  p_surface text,
  p_context_id uuid,
  p_total_coins integer,
  p_max_claims integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(btrim(COALESCE(p_surface, '')));
  v_total integer := COALESCE(p_total_coins, 0);
  v_max_claims integer := GREATEST(2, LEAST(100, COALESCE(p_max_claims, 10)));
  v_tier text;
  v_wallet record;
  v_sender record;
  v_new_coins integer;
  v_new_xp integer;
  v_new_level integer;
  v_drop public.coin_drops%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_surface NOT IN ('room', 'broadcast') OR p_context_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_context');
  END IF;

  IF v_total < 1000 OR v_total > 1000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;

  v_max_claims := LEAST(v_max_claims, v_total);

  v_tier := CASE
    WHEN v_total >= 25000 THEN 'eagle'
    WHEN v_total >= 5000 THEN 'plane'
    ELSE 'chest'
  END;

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  IF COALESCE(v_wallet.coins, 0) < v_total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  SELECT name, avatar_url INTO v_sender
  FROM public.profiles
  WHERE id = v_uid;

  v_new_coins := v_wallet.coins - v_total;
  v_new_xp := COALESCE(v_wallet.xp, 0) + v_total;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  UPDATE public.wallets
  SET coins = v_new_coins,
      xp = v_new_xp,
      level = v_new_level,
      updated_at = now()
  WHERE user_id = v_uid;

  INSERT INTO public.coin_drops (
    surface,
    context_id,
    sender_id,
    sender_name,
    sender_avatar_url,
    tier,
    total_coins,
    remaining_coins,
    max_claims,
    claimed_count,
    refunded_coins,
    status,
    expires_at
  )
  VALUES (
    v_surface,
    p_context_id,
    v_uid,
    COALESCE(NULLIF(btrim(COALESCE(v_sender.name, '')), ''), 'Famo Member'),
    NULLIF(btrim(COALESCE(v_sender.avatar_url, '')), ''),
    v_tier,
    v_total,
    v_total,
    v_max_claims,
    0,
    0,
    'active',
    now() + interval '60 seconds'
  )
  RETURNING * INTO v_drop;

  RETURN jsonb_build_object(
    'success', true,
    'drop', to_jsonb(v_drop),
    'new_balance', v_new_coins
  );
END;
$$;

-- 3. Claim a random fair share of COINS (not gems). 1 claim per user; sender cannot claim.
CREATE OR REPLACE FUNCTION public.claim_coin_drop(p_drop_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_drop public.coin_drops%rowtype;
  v_claimer record;
  v_slots_left integer;
  v_max_share integer;
  v_amount integer;
  v_new_remaining integer;
  v_new_claimed integer;
  v_new_status text;
  v_new_completed timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_drop
  FROM public.coin_drops
  WHERE id = p_drop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'drop_not_found');
  END IF;

  -- Settle inline if expired right when tapped
  IF v_drop.status = 'active' AND v_drop.expires_at <= now() THEN
    IF v_drop.remaining_coins > 0 THEN
      PERFORM public.ensure_wallet(v_drop.sender_id);
      UPDATE public.wallets
      SET coins = coins + v_drop.remaining_coins,
          updated_at = now()
      WHERE user_id = v_drop.sender_id;

      INSERT INTO public.coin_drop_claims (
        drop_id, user_id, user_name, user_avatar_url, coins_received, is_refund
      )
      VALUES (
        v_drop.id,
        v_drop.sender_id,
        v_drop.sender_name,
        v_drop.sender_avatar_url,
        v_drop.remaining_coins,
        true
      )
      ON CONFLICT (drop_id, user_id) DO NOTHING;
    END IF;

    UPDATE public.coin_drops
    SET status = CASE WHEN v_drop.remaining_coins = 0 THEN 'completed' ELSE 'expired' END,
        refunded_coins = v_drop.remaining_coins,
        remaining_coins = 0,
        completed_at = now()
    WHERE id = v_drop.id
    RETURNING * INTO v_drop;

    RETURN jsonb_build_object(
      'success', false,
      'error', 'drop_expired',
      'drop', to_jsonb(v_drop)
    );
  END IF;

  IF v_drop.status <> 'active'
     OR v_drop.remaining_coins <= 0
     OR v_drop.claimed_count >= v_drop.max_claims THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'drop_completed',
      'drop', to_jsonb(v_drop)
    );
  END IF;

  IF v_drop.sender_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'sender_cannot_claim');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.coin_drop_claims
    WHERE drop_id = p_drop_id
      AND user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_claimed');
  END IF;

  v_slots_left := GREATEST(1, v_drop.max_claims - v_drop.claimed_count);
  IF v_slots_left = 1 THEN
    v_amount := v_drop.remaining_coins;
  ELSE
    v_max_share := LEAST(
      v_drop.remaining_coins - (v_slots_left - 1),
      GREATEST(1, floor((v_drop.remaining_coins::numeric / v_slots_left) * 2.0)::integer)
    );
    v_amount := GREATEST(1, LEAST(v_max_share, 1 + floor(random() * v_max_share)::integer));
  END IF;

  SELECT name, avatar_url INTO v_claimer
  FROM public.profiles
  WHERE id = v_uid;

  INSERT INTO public.coin_drop_claims (
    drop_id, user_id, user_name, user_avatar_url, coins_received, is_refund
  )
  VALUES (
    p_drop_id,
    v_uid,
    COALESCE(NULLIF(btrim(COALESCE(v_claimer.name, '')), ''), 'Famo Member'),
    NULLIF(btrim(COALESCE(v_claimer.avatar_url, '')), ''),
    v_amount,
    false
  );

  -- Credit COINS (never gems)
  PERFORM public.ensure_wallet(v_uid);
  UPDATE public.wallets
  SET coins = coins + v_amount,
      updated_at = now()
  WHERE user_id = v_uid;

  v_new_remaining := v_drop.remaining_coins - v_amount;
  v_new_claimed := v_drop.claimed_count + 1;
  IF v_new_remaining <= 0 OR v_new_claimed >= v_drop.max_claims THEN
    v_new_status := 'completed';
    v_new_completed := now();
  ELSE
    v_new_status := 'active';
    v_new_completed := NULL;
  END IF;

  UPDATE public.coin_drops
  SET remaining_coins = GREATEST(0, v_new_remaining),
      claimed_count = v_new_claimed,
      status = v_new_status,
      completed_at = v_new_completed
  WHERE id = p_drop_id
  RETURNING * INTO v_drop;

  RETURN jsonb_build_object(
    'success', true,
    'coins_received', v_amount,
    'drop', to_jsonb(v_drop)
  );
END;
$$;

-- 4. List drops + recipient claims (and settle any expired drops first)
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
    RETURN jsonb_build_object('success', true, 'drops', '[]'::jsonb);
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

  RETURN jsonb_build_object('success', true, 'drops', v_drops);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_coin_drop(text, uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_coin_drop(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.settle_expired_coin_drops(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_context_coin_drops(text, uuid, integer) TO authenticated;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261220233000', 'interactive_coin_drop_system')
ON CONFLICT (version) DO NOTHING;

COMMIT;

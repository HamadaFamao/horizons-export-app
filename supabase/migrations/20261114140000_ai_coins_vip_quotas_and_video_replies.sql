-- 1. AI Video Generation Usage & Direct 300-Coin Billing + VIP Tier Quotas + Unlimited Staff/VIP 5
-- 2. Video Comments & Creator Video Replies on `post_comments` (`video_post_id`)

CREATE TABLE IF NOT EXISTS public.ai_video_usage_logs (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  coins_charged integer NOT NULL DEFAULT 0 CHECK (coins_charged >= 0),
  vip_tier integer NOT NULL DEFAULT 0,
  is_staff boolean NOT NULL DEFAULT false,
  style text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_video_usage_logs_user_month
  ON public.ai_video_usage_logs (user_id, created_at DESC);

ALTER TABLE public.ai_video_usage_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ai_video_usage_logs'
      AND policyname = 'Users can read own AI video usage logs'
  ) THEN
    CREATE POLICY "Users can read own AI video usage logs"
      ON public.ai_video_usage_logs
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION famo_private.is_ai_staff_unlimited(p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_uid
      AND (
        p.isadmin = true
        OR NULLIF(btrim(coalesce(p.staff_role, '')), '') IS NOT NULL
        OR coalesce(p.admin_role, '') IN ('admin', 'manager', 'moderator', 'super_admin')
      )
  );
$function$;

CREATE OR REPLACE FUNCTION famo_private.resolve_active_vip_tier(p_uid uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_prof record;
  v_tier integer := 0;
BEGIN
  IF p_uid IS NULL THEN
    RETURN 0;
  END IF;

  SELECT is_vip, vip_number, vip_until, plan
  INTO v_prof
  FROM public.profiles
  WHERE id = p_uid;

  IF FOUND AND coalesce(v_prof.is_vip, false) = true
     AND (v_prof.vip_until IS NULL OR v_prof.vip_until > now()) THEN
    v_tier := greatest(v_tier, coalesce(v_prof.vip_number, 0)::integer);
    IF lower(coalesce(v_prof.plan, '')) LIKE '%diamond%' THEN
      v_tier := greatest(v_tier, 5);
    END IF;
  END IF;

  RETURN greatest(0, least(v_tier, 5));
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.vip_ai_monthly_quota(p_tier integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN coalesce(p_tier, 0) >= 5 THEN -1 -- Unlimited
    WHEN p_tier = 4 THEN 25               -- VIP Platinum: 25 free AI videos / month
    WHEN p_tier = 3 THEN 10               -- VIP Gold: 10 free AI videos / month
    WHEN p_tier = 2 THEN 4                -- VIP Silver: 4 free AI videos / month
    WHEN p_tier = 1 THEN 2                -- VIP 1 (Spark Week): 2 free AI videos / month
    ELSE 0                                -- Free tier: Direct 300 coins per AI video
  END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ai_video_entitlement()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := false;
  v_vip_tier integer := 0;
  v_quota integer := 0;
  v_is_unlimited boolean := false;
  v_used_free integer := 0;
  v_remaining_free integer := 0;
  v_wallet_coins integer := 0;
  v_coin_price constant integer := 300;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'not_authenticated',
      'coin_price', v_coin_price
    );
  END IF;

  v_is_staff := famo_private.is_ai_staff_unlimited(v_uid);
  v_vip_tier := famo_private.resolve_active_vip_tier(v_uid);
  v_quota := famo_private.vip_ai_monthly_quota(v_vip_tier);
  v_is_unlimited := (v_is_staff OR v_quota < 0);

  SELECT count(*)::integer
  INTO v_used_free
  FROM public.ai_video_usage_logs l
  WHERE l.user_id = v_uid
    AND l.coins_charged = 0
    AND l.created_at >= date_trunc('month', now());

  IF v_is_unlimited THEN
    v_remaining_free := NULL;
  ELSE
    v_remaining_free := greatest(0, v_quota - v_used_free);
  END IF;

  SELECT coalesce(w.coins, 0)::integer
  INTO v_wallet_coins
  FROM public.wallets w
  WHERE w.user_id = v_uid;

  v_wallet_coins := coalesce(v_wallet_coins, 0);

  RETURN jsonb_build_object(
    'success', true,
    'is_staff', v_is_staff,
    'is_unlimited', v_is_unlimited,
    'vip_tier', v_vip_tier,
    'monthly_limit', CASE WHEN v_is_unlimited THEN NULL ELSE v_quota END,
    'used_this_month', v_used_free,
    'remaining_free', v_remaining_free,
    'coin_price', v_coin_price,
    'wallet_coins', v_wallet_coins,
    'can_generate_free', (v_is_unlimited OR coalesce(v_remaining_free, 0) > 0),
    'can_generate_coins', (v_wallet_coins >= v_coin_price)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_ai_video_entitlement() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ai_video_entitlement() TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_ai_video_credit(
  p_style text DEFAULT 'cinematic',
  p_admin_context boolean DEFAULT false,
  p_prefer_coins boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := false;
  v_vip_tier integer := 0;
  v_quota integer := 0;
  v_is_unlimited boolean := false;
  v_used_free integer := 0;
  v_remaining_free integer := 0;
  v_wallet record;
  v_new_coins integer := 0;
  v_coin_price constant integer := 300;
  v_clean_style text := left(coalesce(NULLIF(btrim(p_style), ''), 'cinematic'), 40);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  -- Serialize per-user credit checks with an advisory xact lock
  PERFORM pg_advisory_xact_lock(hashtext('ai_video_credit:' || v_uid::text));

  v_is_staff := famo_private.is_ai_staff_unlimited(v_uid);
  v_vip_tier := famo_private.resolve_active_vip_tier(v_uid);
  v_quota := famo_private.vip_ai_monthly_quota(v_vip_tier);
  v_is_unlimited := (v_is_staff OR v_quota < 0);

  -- 1. Staff / Admin (including Admin User Editor) or VIP 5 (Diamond Elite): Unlimited Free
  IF v_is_unlimited THEN
    INSERT INTO public.ai_video_usage_logs (user_id, coins_charged, vip_tier, is_staff, style)
    VALUES (v_uid, 0, v_vip_tier, v_is_staff, v_clean_style);

    SELECT coalesce(w.coins, 0)::integer INTO v_new_coins
    FROM public.wallets w WHERE w.user_id = v_uid;

    RETURN jsonb_build_object(
      'ok', true,
      'mode', CASE WHEN v_is_staff THEN 'staff_unlimited' ELSE 'vip5_unlimited' END,
      'coins_charged', 0,
      'is_unlimited', true,
      'vip_tier', v_vip_tier,
      'remaining_free', NULL,
      'wallet_coins', coalesce(v_new_coins, 0)
    );
  END IF;

  -- 2. VIP 1..4 Monthly Included Quota (unless caller explicitly requested direct coin spend)
  SELECT count(*)::integer
  INTO v_used_free
  FROM public.ai_video_usage_logs l
  WHERE l.user_id = v_uid
    AND l.coins_charged = 0
    AND l.created_at >= date_trunc('month', now());

  v_remaining_free := greatest(0, v_quota - v_used_free);

  IF NOT coalesce(p_prefer_coins, false) AND v_remaining_free > 0 THEN
    INSERT INTO public.ai_video_usage_logs (user_id, coins_charged, vip_tier, is_staff, style)
    VALUES (v_uid, 0, v_vip_tier, false, v_clean_style);

    SELECT coalesce(w.coins, 0)::integer INTO v_new_coins
    FROM public.wallets w WHERE w.user_id = v_uid;

    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'vip_quota',
      'coins_charged', 0,
      'is_unlimited', false,
      'vip_tier', v_vip_tier,
      'monthly_limit', v_quota,
      'used_this_month', v_used_free + 1,
      'remaining_free', v_remaining_free - 1,
      'wallet_coins', coalesce(v_new_coins, 0)
    );
  END IF;

  -- 3. Direct Coin Payment (300 Coins per AI Video)
  INSERT INTO public.wallets (user_id, coins, gems, level, xp)
  VALUES (v_uid, 0, 0, 1, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT *
  INTO v_wallet
  FROM public.wallets w
  WHERE w.user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR coalesce(v_wallet.coins, 0) < v_coin_price THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'insufficient_coins',
      'required_coins', v_coin_price,
      'wallet_coins', coalesce(v_wallet.coins, 0),
      'vip_tier', v_vip_tier,
      'monthly_limit', v_quota,
      'used_this_month', v_used_free,
      'remaining_free', 0
    );
  END IF;

  UPDATE public.wallets
  SET coins = coins - v_coin_price,
      xp = coalesce(xp, 0) + v_coin_price,
      updated_at = now()
  WHERE user_id = v_uid
  RETURNING coins INTO v_new_coins;

  INSERT INTO public.ai_video_usage_logs (user_id, coins_charged, vip_tier, is_staff, style)
  VALUES (v_uid, v_coin_price, v_vip_tier, false, v_clean_style);

  RETURN jsonb_build_object(
    'ok', true,
    'mode', 'coins',
    'coins_charged', v_coin_price,
    'is_unlimited', false,
    'vip_tier', v_vip_tier,
    'monthly_limit', v_quota,
    'used_this_month', v_used_free,
    'remaining_free', 0,
    'wallet_coins', coalesce(v_new_coins, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_ai_video_credit(text, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_ai_video_credit(text, boolean, boolean) TO authenticated;

-- 4. Video Comments & Creator Video Replies support on `post_comments`
ALTER TABLE public.post_comments
  ADD COLUMN IF NOT EXISTS video_post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_post_comments_video_post_id
  ON public.post_comments (video_post_id)
  WHERE video_post_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.add_post_comment(bigint, text, bigint);

CREATE OR REPLACE FUNCTION public.add_post_comment(
  p_post_id bigint,
  p_content text,
  p_parent_id bigint DEFAULT NULL::bigint,
  p_video_post_id bigint DEFAULT NULL::bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_comment_id bigint;
  v_valid_video_post_id bigint := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF (p_content IS NULL OR trim(p_content) = '') AND p_video_post_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'content_required');
  END IF;

  IF NOT famo_private.shared_post_visible(p_post_id)
     OR (
       p_parent_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.post_comments
         WHERE id = p_parent_id
           AND post_id = p_post_id
           AND is_active
       )
     ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;

  IF p_video_post_id IS NOT NULL THEN
    SELECT p.id
    INTO v_valid_video_post_id
    FROM public.posts p
    WHERE p.id = p_video_post_id
      AND p.user_id = v_user_id
      AND p.is_active = true;
  END IF;

  INSERT INTO public.post_comments (post_id, user_id, content, parent_id, video_post_id)
  VALUES (
    p_post_id,
    v_user_id,
    coalesce(NULLIF(trim(coalesce(p_content, '')), ''), '🎬'),
    p_parent_id,
    v_valid_video_post_id
  )
  RETURNING id INTO v_comment_id;

  RETURN jsonb_build_object(
    'success', true,
    'comment_id', v_comment_id,
    'video_post_id', v_valid_video_post_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.add_post_comment(bigint, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_post_comment(bigint, text, bigint, bigint) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.p4_comment_json(
  p_comment_id bigint,
  p_viewer uuid,
  p_post_owner uuid,
  p_staff boolean
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'post_id', c.post_id,
    'user_id', c.user_id,
    'parent_id', c.parent_id,
    'content', c.content,
    'created_at', c.created_at,
    'video_post_id', c.video_post_id,
    'video_post', CASE
      WHEN vp.id IS NOT NULL THEN jsonb_build_object(
        'id', vp.id,
        'media_url', vp.media_url,
        'thumbnail_url', vp.thumbnail_url,
        'content_kind', vp.content_kind,
        'duration_seconds', vp.duration_seconds
      )
      ELSE NULL
    END,
    'is_mine', (c.user_id = p_viewer),
    'can_delete', (c.user_id = p_viewer OR p_post_owner = p_viewer OR p_staff),
    'author', famo_private.p4_author_json(c.user_id)
  )
  FROM public.post_comments c
  LEFT JOIN public.posts vp
    ON vp.id = c.video_post_id
   AND vp.is_active = true
  WHERE c.id = p_comment_id;
$function$;

NOTIFY pgrst, 'reload schema';

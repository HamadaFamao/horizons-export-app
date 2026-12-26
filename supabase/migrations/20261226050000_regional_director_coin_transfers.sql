-- Migration: Regional Division Director direct Coin transfers (to Recharge Agent inventory or User wallet)
-- Date: 2026-12-26

CREATE TABLE IF NOT EXISTS public.regional_division_coin_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  division_id uuid NOT NULL REFERENCES public.regional_divisions(id) ON DELETE CASCADE,
  director_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('recharge_agent', 'user')),
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_profile_id bigint NOT NULL,
  target_recharge_agent_id bigint NULL REFERENCES public.recharge_agents(id) ON DELETE SET NULL,
  amount_coins integer NOT NULL CHECK (amount_coins > 0),
  note text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_div_coin_transfers_div_created
  ON public.regional_division_coin_transfers (division_id, created_at DESC);

ALTER TABLE public.regional_division_coin_transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "regional_division_coin_transfers_select" ON public.regional_division_coin_transfers;
CREATE POLICY "regional_division_coin_transfers_select"
  ON public.regional_division_coin_transfers
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.is_staff_member()
    OR EXISTS (
      SELECT 1
      FROM public.regional_divisions d
      WHERE d.id = division_id
        AND d.director_user_id = auth.uid()
        AND d.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.regional_division_staff s
      JOIN public.regional_divisions d ON d.id = s.division_id
      WHERE s.division_id = division_id
        AND s.user_id = auth.uid()
        AND s.is_active = true
        AND d.is_active = true
    )
  );

-- Allow authenticated active Regional Division Directors to transfer/sell Coins directly (0% fee)
-- either to an active Recharge Agent's wholesale inventory (recharge_agent_topups)
-- or directly to any user's Coin wallet (wallets.coins).
CREATE OR REPLACE FUNCTION public.regional_director_transfer_coins(
  p_target_type text,
  p_target_profile_id bigint,
  p_amount_coins integer,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_target_type text := lower(trim(COALESCE(p_target_type, '')));
  v_dir_profile_id bigint;
  v_dir_name text;
  v_dir_coins integer := 0;
  v_new_dir_coins integer := 0;
  v_target_user_id uuid;
  v_target_agent_id bigint := NULL;
  v_resolved_profile_id bigint;
  v_target_name text;
  v_clean_note text := NULLIF(left(trim(COALESCE(p_note, '')), 200), '');
  v_topup_reason text;
  v_transfer_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.*
  INTO v_div
  FROM public.regional_divisions d
  WHERE d.director_user_id = v_uid
    AND d.is_active = true
  ORDER BY d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_division_director');
  END IF;

  IF v_target_type NOT IN ('recharge_agent', 'user') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_type');
  END IF;

  IF p_target_profile_id IS NULL OR p_target_profile_id <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target_profile_id');
  END IF;

  IF p_amount_coins IS NULL OR p_amount_coins < 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_below_minimum', 'min_coins', 100);
  END IF;

  SELECT p.profile_id, COALESCE(p.name, 'Director')
  INTO v_dir_profile_id, v_dir_name
  FROM public.profiles p
  WHERE p.id = v_uid;

  -- Ensure and lock director wallet
  PERFORM public.ensure_wallet(v_uid);
  SELECT w.coins
  INTO v_dir_coins
  FROM public.wallets w
  WHERE w.user_id = v_uid
  FOR UPDATE;

  IF COALESCE(v_dir_coins, 0) < p_amount_coins THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'insufficient_coins',
      'available_coins', COALESCE(v_dir_coins, 0)
    );
  END IF;

  -- Resolve and validate recipient
  IF v_target_type = 'recharge_agent' THEN
    SELECT
      ra.id,
      ra.user_id,
      COALESCE(p.profile_id, ra.profile_id, p_target_profile_id),
      COALESCE(ra.name, p.name, 'Recharge Agent')
    INTO
      v_target_agent_id,
      v_target_user_id,
      v_resolved_profile_id,
      v_target_name
    FROM public.recharge_agents ra
    LEFT JOIN public.profiles p ON p.id = ra.user_id
    WHERE ra.is_active = true
      AND (p.profile_id = p_target_profile_id OR ra.profile_id = p_target_profile_id)
    LIMIT 1;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'recharge_agent_not_found');
    END IF;

    IF v_target_user_id = v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
    END IF;

    PERFORM 1 FROM public.recharge_agents WHERE id = v_target_agent_id FOR UPDATE;
  ELSE
    SELECT
      p.id,
      p.profile_id,
      COALESCE(p.name, 'User')
    INTO
      v_target_user_id,
      v_resolved_profile_id,
      v_target_name
    FROM public.profiles p
    WHERE p.profile_id = p_target_profile_id
    LIMIT 1;

    IF v_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;

    IF v_target_user_id = v_uid THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
    END IF;
  END IF;

  -- Deduct from director wallet (0% platform transfer fee)
  UPDATE public.wallets
  SET coins = coins - p_amount_coins,
      updated_at = now()
  WHERE user_id = v_uid
  RETURNING coins INTO v_new_dir_coins;

  -- Credit recipient (100% of p_amount_coins)
  IF v_target_type = 'recharge_agent' THEN
    v_topup_reason := 'Regional Division Transfer (' || v_div.name ||
      CASE WHEN v_dir_profile_id IS NOT NULL THEN ' #' || v_dir_profile_id::text ELSE '' END || ')' ||
      CASE WHEN v_clean_note IS NOT NULL THEN ' — ' || v_clean_note ELSE '' END;

    INSERT INTO public.recharge_agent_topups(
      agent_user_id,
      agent_profile_id,
      amount,
      reason
    )
    VALUES (
      v_target_user_id,
      v_resolved_profile_id,
      p_amount_coins,
      v_topup_reason
    );
  ELSE
    PERFORM public.ensure_wallet(v_target_user_id);
    UPDATE public.wallets
    SET coins = coins + p_amount_coins,
        updated_at = now()
    WHERE user_id = v_target_user_id;
  END IF;

  -- Audit log
  INSERT INTO public.regional_division_coin_transfers(
    division_id,
    director_user_id,
    target_type,
    target_user_id,
    target_profile_id,
    target_recharge_agent_id,
    amount_coins,
    note
  )
  VALUES (
    v_div.id,
    v_uid,
    v_target_type,
    v_target_user_id,
    v_resolved_profile_id,
    v_target_agent_id,
    p_amount_coins,
    v_clean_note
  )
  RETURNING id INTO v_transfer_id;

  -- Wallet events for sender & recipient
  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_uid,
    'regional_director_coin_transfer_out',
    -p_amount_coins,
    0,
    CASE
      WHEN v_target_type = 'recharge_agent' THEN 'Transfer to Recharge Agent ' || v_target_name || ' (#' || v_resolved_profile_id::text || ')'
      ELSE 'Direct transfer to User ' || v_target_name || ' (#' || v_resolved_profile_id::text || ')'
    END,
    jsonb_build_object(
      'transfer_id', v_transfer_id,
      'division_id', v_div.id,
      'target_type', v_target_type,
      'target_user_id', v_target_user_id,
      'target_profile_id', v_resolved_profile_id,
      'target_recharge_agent_id', v_target_agent_id,
      'note', v_clean_note
    )
  );

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (
    v_target_user_id,
    'regional_director_coin_transfer_in',
    p_amount_coins,
    0,
    CASE
      WHEN v_target_type = 'recharge_agent' THEN 'Recharge Agent inventory transfer from ' || v_div.name
      ELSE 'Direct Coin transfer from ' || v_div.name
    END,
    jsonb_build_object(
      'transfer_id', v_transfer_id,
      'division_id', v_div.id,
      'division_name', v_div.name,
      'director_user_id', v_uid,
      'director_profile_id', v_dir_profile_id,
      'credited_to', CASE WHEN v_target_type = 'recharge_agent' THEN 'recharge_agent_inventory' ELSE 'user_wallet' END,
      'note', v_clean_note
    )
  );

  -- In-app notification (MUST use 'system_notice' per notifications_type_check)
  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    v_target_user_id,
    v_uid,
    'system_notice',
    'regional_division_coin_transfer',
    CASE
      WHEN v_target_type = 'recharge_agent' THEN
        'You received ' || to_char(p_amount_coins, 'FM999,999,999') || ' Coins in your Recharge Agent inventory from Regional Division "' || v_div.name || '".'
      ELSE
        'You received ' || to_char(p_amount_coins, 'FM999,999,999') || ' Coins directly in your wallet from Regional Division "' || v_div.name || '".'
    END,
    false
  );

  RETURN jsonb_build_object(
    'success', true,
    'transfer_id', v_transfer_id,
    'target_type', v_target_type,
    'target_profile_id', v_resolved_profile_id,
    'target_name', v_target_name,
    'amount_coins', p_amount_coins,
    'new_director_balance', v_new_dir_coins
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.regional_director_transfer_coins(text, bigint, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.regional_director_transfer_coins(text, bigint, integer, text) TO authenticated;

-- Update portal RPC to include director wallet balance, selectable active recharge agents, and recent transfers
CREATE OR REPLACE FUNCTION public.get_my_regional_division_portal()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_div public.regional_divisions%rowtype;
  v_role text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'has_access', false, 'error', 'not_authenticated');
  END IF;

  SELECT d.*,
         CASE
           WHEN d.director_user_id = v_uid THEN 'director'
           ELSE COALESCE(s.role, 'coordinator')
         END AS caller_role
  INTO v_div
  FROM public.regional_divisions d
  LEFT JOIN public.regional_division_staff s
    ON s.division_id = d.id AND s.user_id = v_uid AND s.is_active = true
  WHERE d.is_active = true
    AND (d.director_user_id = v_uid OR s.user_id IS NOT NULL)
  ORDER BY (d.director_user_id = v_uid) DESC, d.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'has_access', false);
  END IF;

  IF v_div.director_user_id = v_uid THEN
    v_role := 'director';
  ELSE
    SELECT s.role INTO v_role
    FROM public.regional_division_staff s
    WHERE s.division_id = v_div.id AND s.user_id = v_uid AND s.is_active = true
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'has_access', true,
    'my_role', COALESCE(v_role, 'coordinator'),
    'director_wallet_coins', COALESCE((
      SELECT w.coins FROM public.wallets w WHERE w.user_id = v_div.director_user_id
    ), 0),
    'division', jsonb_build_object(
      'id', v_div.id,
      'name', v_div.name,
      'slug', v_div.slug,
      'region_code', v_div.region_code,
      'country_codes', to_jsonb(COALESCE(v_div.country_codes, ARRAY[]::text[])),
      'family_ad_rate_pct', v_div.family_ad_rate_pct,
      'recharge_volume_rate_pct', v_div.recharge_volume_rate_pct,
      'is_active', v_div.is_active,
      'notes', v_div.notes,
      'director', (
        SELECT jsonb_build_object('id', dp.id, 'profile_id', dp.profile_id, 'name', dp.name, 'avatar_url', dp.avatar_url)
        FROM public.profiles dp WHERE dp.id = v_div.director_user_id
      )
    ),
    'kpis', jsonb_build_object(
      'agencies_count', (SELECT count(*)::integer FROM public.agencies a WHERE a.division_id = v_div.id AND a.is_active = true AND a.banned_at IS NULL),
      'recharge_agents_count', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true),
      'active_agents_now', (SELECT count(*)::integer FROM public.recharge_agents ra WHERE ra.division_id = v_div.id AND ra.is_active = true AND ra.availability_status = 'active_now'),
      'total_earned_coins', COALESCE((SELECT sum(e.commission_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0),
      'total_base_volume_coins', COALESCE((SELECT sum(e.base_coins)::bigint FROM public.regional_division_earnings e WHERE e.division_id = v_div.id AND e.status = 'paid'), 0)
    ),
    'agencies', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'name', a.name,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'supports_creator_management', COALESCE(a.supports_creator_management, true),
          'supports_ad_agency', COALESCE(a.supports_ad_agency, false),
          'specialty_tag', COALESCE(a.specialty_tag, 'general'),
          'country_code', a.country_code,
          'is_active', a.is_active,
          'owner', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url),
          'members_count', (SELECT count(*)::integer FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.left_at IS NULL)
        )
        ORDER BY a.created_at DESC
      )
      FROM public.agencies a
      JOIN public.profiles p ON p.id = a.owner_user_id
      WHERE a.division_id = v_div.id
    ), '[]'::jsonb),
    'recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'name', ra.name,
          'profile_id', COALESCE(ra.profile_id, p.profile_id),
          'country_code', ra.country_code,
          'is_active', ra.is_active,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url
        )
        ORDER BY (ra.availability_status = 'active_now') DESC, ra.id ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.division_id = v_div.id
    ), '[]'::jsonb),
    'all_active_recharge_agents', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ra.id,
          'name', ra.name,
          'profile_id', COALESCE(p.profile_id, ra.profile_id),
          'country_code', ra.country_code,
          'availability_status', ra.availability_status,
          'verified', COALESCE(p.verified, false),
          'avatar_url', p.avatar_url,
          'in_my_division', (ra.division_id = v_div.id)
        )
        ORDER BY (ra.division_id = v_div.id) DESC, (ra.availability_status = 'active_now') DESC, ra.name ASC
      )
      FROM public.recharge_agents ra
      LEFT JOIN public.profiles p ON p.id = ra.user_id
      WHERE ra.is_active = true
        AND ra.user_id IS DISTINCT FROM v_div.director_user_id
    ), '[]'::jsonb),
    'earnings', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'source_kind', e.source_kind,
          'base_coins', e.base_coins,
          'rate_pct', e.rate_pct,
          'commission_coins', e.commission_coins,
          'status', e.status,
          'reverse_reason', e.reverse_reason,
          'created_at', e.created_at,
          'agency_name', a.name,
          'agent_name', ra.name
        )
        ORDER BY e.created_at DESC
      )
      FROM (SELECT * FROM public.regional_division_earnings WHERE division_id = v_div.id ORDER BY created_at DESC LIMIT 100) e
      LEFT JOIN public.agencies a ON a.id = e.agency_id
      LEFT JOIN public.recharge_agents ra ON ra.id = e.recharge_agent_id
    ), '[]'::jsonb),
    'coin_transfers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'target_type', t.target_type,
          'target_profile_id', t.target_profile_id,
          'target_name', COALESCE(tra.name, tp.name, '—'),
          'target_avatar_url', tp.avatar_url,
          'amount_coins', t.amount_coins,
          'note', t.note,
          'created_at', t.created_at
        )
        ORDER BY t.created_at DESC
      )
      FROM (
        SELECT *
        FROM public.regional_division_coin_transfers
        WHERE division_id = v_div.id
        ORDER BY created_at DESC
        LIMIT 50
      ) t
      LEFT JOIN public.profiles tp ON tp.id = t.target_user_id
      LEFT JOIN public.recharge_agents tra ON tra.id = t.target_recharge_agent_id
    ), '[]'::jsonb)
  );
END;
$function$;

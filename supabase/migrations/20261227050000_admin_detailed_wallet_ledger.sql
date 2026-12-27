-- Migration: Admin Detailed Wallet Ledger RPC
-- Returns full detailed history for any User or Recharge Agent by profile_id:
--   1) agent_ledger  : Recharge Agent inventory wallet (topups, payout compensations w/ batch & request IDs, commissions, deductions, outgoing client transfers w/ client details)
--   2) coins_ledger  : Personal User Coins wallet (agent recharges, gem conversions, gifts sent, admin adjustments, store/VIP, games/competitions, ads/KYC)
--   3) gems_ledger   : Personal User Gems wallet via famo_private.build_gems_ledger_payload (all 5 real gem sources + withdrawals without payout_details)
-- Date: 2026-12-27

CREATE OR REPLACE FUNCTION public.admin_get_detailed_wallet_ledger(
  p_profile_id bigint,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200);
  v_profile record;
  v_user_id uuid;
  v_wallet_coins bigint := 0;
  v_wallet_gems bigint := 0;
  v_wallet_gems_on_hold bigint := 0;
  v_agent record;
  v_has_agent boolean := false;
  v_agent_balance bigint := 0;
  v_agent_has_activity boolean := false;
  v_agent_summary jsonb;
  v_agent_entries jsonb := '[]'::jsonb;
  v_coins_summary jsonb;
  v_coins_entries jsonb := '[]'::jsonb;
  v_gems_ledger jsonb;
BEGIN
  IF NOT (COALESCE(public.is_admin(auth.uid()), false) OR public.is_staff_member()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT p.id, p.profile_id, COALESCE(NULLIF(btrim(p.name), ''), 'User') AS name,
         p.avatar_url, p.country, COALESCE(p.verified, false) AS verified
  INTO v_profile
  FROM public.profiles p
  WHERE p.profile_id = p_profile_id
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  v_user_id := v_profile.id;

  SELECT
    COALESCE(w.coins, 0)::bigint,
    COALESCE(w.gems, 0)::bigint,
    COALESCE(w.gems_on_hold, 0)::bigint
  INTO v_wallet_coins, v_wallet_gems, v_wallet_gems_on_hold
  FROM public.wallets w
  WHERE w.user_id = v_user_id;

  v_wallet_coins := COALESCE(v_wallet_coins, 0);
  v_wallet_gems := COALESCE(v_wallet_gems, 0);
  v_wallet_gems_on_hold := COALESCE(v_wallet_gems_on_hold, 0);

  SELECT
    ra.id,
    ra.name,
    ra.country_code,
    ra.is_active,
    ra.availability_status,
    ra.division_id,
    rd.name AS division_name,
    rd.region_code AS division_code
  INTO v_agent
  FROM public.recharge_agents ra
  LEFT JOIN public.regional_divisions rd ON rd.id = ra.division_id
  WHERE ra.user_id = v_user_id
  ORDER BY ra.is_active DESC, ra.id DESC
  LIMIT 1;

  IF v_agent.id IS NOT NULL THEN
    v_has_agent := true;
    v_agent_balance := GREATEST(COALESCE(public.get_recharge_agent_available_balance(v_user_id), 0), 0)::bigint;
  END IF;

  -- ============================================================
  -- A) Recharge Agent Inventory Ledger
  -- ============================================================
  WITH topup_rows AS (
    SELECT
      CASE WHEN t.amount >= 0 THEN 'topup' ELSE 'deduct' END AS type,
      t.amount::bigint AS amount,
      t.reason AS note,
      t.created_at,
      t.id::bigint AS record_id,
      CASE
        WHEN t.amount < 0 THEN 'deduction'
        WHEN COALESCE(t.reason, '') ~* '(batch\s*#[0-9]+|compensation|withdrawal\s*request\s*#[0-9]+)' THEN 'payout_compensation'
        WHEN COALESCE(t.reason, '') ~* '(regional|إدارة\s*إقليمية|مدير\s*الإدارة|director)' THEN 'regional_transfer'
        WHEN COALESCE(t.reason, '') ~* '(commission|عمول|مكافأ|هدية|gift|reward)' THEN 'commission'
        ELSE 'direct_topup'
      END AS sub_type,
      NULL::uuid AS client_user_id,
      NULL::bigint AS client_profile_id,
      NULL::text AS client_name,
      NULL::text AS client_avatar_url,
      NULLIF(substring(COALESCE(t.reason, '') FROM '(?i)Batch\s*#([0-9]+)'), '')::bigint AS extracted_batch_id,
      NULLIF(substring(COALESCE(t.reason, '') FROM '(?i)withdrawal\s*request\s*#([0-9]+)'), '')::bigint AS extracted_req_id
    FROM public.recharge_agent_topups t
    WHERE t.agent_user_id = v_user_id
  ),
  topup_enriched AS (
    SELECT
      tr.type,
      tr.amount,
      tr.note,
      tr.created_at,
      tr.record_id,
      tr.sub_type,
      tr.client_user_id,
      tr.client_profile_id,
      tr.client_name,
      tr.client_avatar_url,
      b.id::bigint AS batch_id,
      COALESCE(
        (
          SELECT array_agg(DISTINCT s.request_id::bigint ORDER BY s.request_id::bigint)
          FROM public.gem_withdrawal_splits s
          WHERE b.id IS NOT NULL AND s.payout_batch_id = b.id
        ),
        CASE
          WHEN tr.extracted_req_id IS NOT NULL THEN ARRAY[tr.extracted_req_id]
          ELSE NULL::bigint[]
        END
      ) AS request_ids,
      b.total_usd::numeric AS payout_usd,
      b.bonus_percentage::numeric AS bonus_pct,
      b.total_gems::bigint AS total_gems
    FROM topup_rows tr
    LEFT JOIN public.recharge_agent_payout_batches b
      ON tr.extracted_batch_id IS NOT NULL
      AND b.id = tr.extracted_batch_id
      AND b.recharge_agent_user_id = v_user_id
  ),
  transfer_enriched AS (
    SELECT
      'transfer'::text AS type,
      (-tr.amount)::bigint AS amount,
      tr.note,
      tr.created_at,
      tr.id::bigint AS record_id,
      CASE
        WHEN COALESCE(tr.note, '') ILIKE '%escrow%' THEN 'escrow_release'
        ELSE 'client_transfer'
      END AS sub_type,
      tr.client_user_id,
      COALESCE(tr.client_profile_id, cp.profile_id)::bigint AS client_profile_id,
      NULLIF(btrim(cp.name), '') AS client_name,
      cp.avatar_url AS client_avatar_url,
      NULL::bigint AS batch_id,
      NULL::bigint[] AS request_ids,
      NULL::numeric AS payout_usd,
      NULL::numeric AS bonus_pct,
      NULL::bigint AS total_gems
    FROM public.recharge_agent_transfers tr
    LEFT JOIN public.profiles cp
      ON (tr.client_user_id IS NOT NULL AND cp.id = tr.client_user_id)
      OR (tr.client_user_id IS NULL AND tr.client_profile_id IS NOT NULL AND cp.profile_id = tr.client_profile_id)
    WHERE tr.agent_user_id = v_user_id
  ),
  all_agent AS (
    SELECT * FROM topup_enriched
    UNION ALL
    SELECT * FROM transfer_enriched
  )
  SELECT
    (COUNT(*) > 0),
    jsonb_build_object(
      'current_balance', v_agent_balance,
      'total_added', COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0),
      'total_transferred', COALESCE(SUM(CASE WHEN type = 'transfer' THEN ABS(amount) ELSE 0 END), 0),
      'total_deducted', COALESCE(SUM(CASE WHEN sub_type = 'deduction' THEN ABS(amount) ELSE 0 END), 0),
      'payout_comp_total', COALESCE(SUM(CASE WHEN sub_type = 'payout_compensation' THEN amount ELSE 0 END), 0),
      'direct_topup_total', COALESCE(SUM(CASE WHEN sub_type = 'direct_topup' THEN amount ELSE 0 END), 0),
      'commission_total', COALESCE(SUM(CASE WHEN sub_type = 'commission' THEN amount ELSE 0 END), 0),
      'entries_count', COUNT(*)
    ),
    COALESCE((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC, e.record_id DESC)
      FROM (
        SELECT * FROM all_agent
        ORDER BY created_at DESC, record_id DESC
        LIMIT v_cap
      ) e
    ), '[]'::jsonb)
  INTO v_agent_has_activity, v_agent_summary, v_agent_entries
  FROM all_agent;

  -- ============================================================
  -- B) Personal User Coins Ledger
  -- ============================================================
  WITH raw_coin_entries AS (
    -- 1) Incoming recharges from Recharge Agents
    SELECT
      ('agent_in_' || tr.id::text) AS id,
      'agent_recharge'::text AS category,
      'recharge_agent_transfer_in'::text AS event_type,
      tr.amount::bigint AS coins_delta,
      COALESCE(NULLIF(btrim(tr.note), ''), 'Coins received from Recharge Agent') AS description,
      COALESCE(NULLIF(btrim(ra.name), ''), NULLIF(btrim(ap.name), ''), 'Recharge Agent') AS counterparty_name,
      COALESCE(tr.agent_profile_id, ap.profile_id)::bigint AS counterparty_profile_id,
      ap.avatar_url AS counterparty_avatar_url,
      NULL::text AS gift_name_en,
      NULL::text AS gift_name_ar,
      NULL::bigint AS gems_converted,
      tr.created_at,
      tr.id::bigint AS sort_seq
    FROM public.recharge_agent_transfers tr
    LEFT JOIN public.recharge_agents ra ON ra.user_id = tr.agent_user_id
    LEFT JOIN public.profiles ap ON ap.id = tr.agent_user_id
    WHERE tr.client_user_id = v_user_id

    UNION ALL

    -- 2) Gem-to-Coin conversions
    SELECT
      ('conv_' || gc.id::text) AS id,
      'gem_conversion'::text AS category,
      'gem_to_coin_conversion'::text AS event_type,
      gc.coins_added::bigint AS coins_delta,
      ('Converted ' || gc.gems_converted::text || ' Gems to Coins') AS description,
      NULL::text AS counterparty_name,
      NULL::bigint AS counterparty_profile_id,
      NULL::text AS counterparty_avatar_url,
      NULL::text AS gift_name_en,
      NULL::text AS gift_name_ar,
      gc.gems_converted::bigint AS gems_converted,
      gc.created_at,
      gc.id::bigint AS sort_seq
    FROM public.gem_to_coin_conversions gc
    WHERE gc.user_id = v_user_id
      AND COALESCE(gc.coins_added, 0) > 0

    UNION ALL

    -- 3) Sent Gifts (direct / broadcast)
    SELECT
      ('sg_' || sg.id::text) AS id,
      'gift_sent'::text AS category,
      'gift_sent'::text AS event_type,
      (-COALESCE(NULLIF(sg.coins_spent, 0), sg.cost, 0))::bigint AS coins_delta,
      COALESCE(NULLIF(btrim(sg.message), ''), NULLIF(btrim(g.name_en), ''), 'Sent gift') AS description,
      NULLIF(btrim(rp.name), '') AS counterparty_name,
      rp.profile_id::bigint AS counterparty_profile_id,
      rp.avatar_url AS counterparty_avatar_url,
      g.name_en AS gift_name_en,
      g.name_ar AS gift_name_ar,
      NULL::bigint AS gems_converted,
      sg.created_at,
      0::bigint AS sort_seq
    FROM public.sent_gifts sg
    LEFT JOIN public.profiles rp ON rp.id = sg.recipient_id
    LEFT JOIN public.gift_catalog g ON g.id::text = sg.gift_id::text
    WHERE sg.sender_id = v_user_id
      AND COALESCE(NULLIF(sg.coins_spent, 0), sg.cost, 0) > 0

    UNION ALL

    -- 4) Live Room Gift Events (without linked sent_gift)
    SELECT
      ('lr_' || lr.id::text) AS id,
      'gift_sent'::text AS category,
      'live_room_gift_sent'::text AS event_type,
      (-lr.coins_spent)::bigint AS coins_delta,
      COALESCE(NULLIF(btrim(g.name_en), ''), 'Live room gift sent') AS description,
      NULLIF(btrim(rp.name), '') AS counterparty_name,
      rp.profile_id::bigint AS counterparty_profile_id,
      rp.avatar_url AS counterparty_avatar_url,
      g.name_en AS gift_name_en,
      g.name_ar AS gift_name_ar,
      NULL::bigint AS gems_converted,
      lr.created_at,
      0::bigint AS sort_seq
    FROM public.live_room_gift_events lr
    LEFT JOIN public.profiles rp ON rp.id = lr.receiver_id
    LEFT JOIN public.gift_catalog g ON g.id::text = lr.gift_id::text
    WHERE lr.sender_id = v_user_id
      AND lr.sent_gift_id IS NULL
      AND COALESCE(lr.coins_spent, 0) > 0

    UNION ALL

    -- 5) Post Gifts
    SELECT
      ('pg_' || pg.id::text) AS id,
      'gift_sent'::text AS category,
      'post_gift_sent'::text AS event_type,
      (-pg.coins_spent)::bigint AS coins_delta,
      COALESCE(NULLIF(btrim(g.name_en), ''), 'Post gift sent') AS description,
      NULLIF(btrim(rp.name), '') AS counterparty_name,
      rp.profile_id::bigint AS counterparty_profile_id,
      rp.avatar_url AS counterparty_avatar_url,
      g.name_en AS gift_name_en,
      g.name_ar AS gift_name_ar,
      NULL::bigint AS gems_converted,
      pg.created_at,
      0::bigint AS sort_seq
    FROM public.post_gifts pg
    LEFT JOIN public.posts po ON po.id = pg.post_id
    LEFT JOIN public.profiles rp ON rp.id = po.user_id
    LEFT JOIN public.gift_catalog g ON g.id::text = pg.gift_id::text
    WHERE pg.sender_id = v_user_id
      AND COALESCE(pg.coins_spent, 0) > 0

    UNION ALL

    -- 6) Personal Wallet Events (excluding Recharge Agent inventory events & deduplicated transfers/conversions)
    SELECT
      ('we_' || e.id::text) AS id,
      CASE
        WHEN e.event_type IN ('admin_manual_topup') THEN 'admin_topup'
        WHEN e.event_type IN ('admin_manual_deduct') THEN 'admin_deduct'
        WHEN e.event_type IN ('recharge_agent_transfer_in') THEN 'agent_recharge'
        WHEN e.event_type ILIKE '%vip%' OR e.event_type ILIKE '%store%' OR e.event_type ILIKE '%premium_id%' OR e.event_type ILIKE '%seasonal%' OR e.event_type ILIKE '%crush%' OR e.event_type ILIKE '%room_mic%' THEN 'store_vip'
        WHEN e.event_type ILIKE '%competition%' OR e.event_type ILIKE '%weekly_vault%' THEN 'competition_reward'
        WHEN e.event_type ILIKE '%arcade%' OR e.event_type ILIKE '%ludo%' OR e.event_type ILIKE '%race%' OR e.event_type ILIKE '%spin%' OR e.event_type ILIKE '%trivia%' THEN 'games_arcade'
        WHEN e.event_type ILIKE '%ad_%' OR e.event_type ILIKE '%kyc%' OR e.event_type ILIKE '%space_transfer%' OR e.event_type ILIKE '%community_global%' THEN 'ads_kyc'
        ELSE 'other'
      END AS category,
      e.event_type,
      e.coins_delta::bigint AS coins_delta,
      COALESCE(NULLIF(btrim(e.description), ''), replace(e.event_type, '_', ' ')) AS description,
      NULL::text AS counterparty_name,
      NULL::bigint AS counterparty_profile_id,
      NULL::text AS counterparty_avatar_url,
      NULL::text AS gift_name_en,
      NULL::text AS gift_name_ar,
      NULL::bigint AS gems_converted,
      e.created_at,
      e.id::bigint AS sort_seq
    FROM public.wallet_events e
    WHERE e.user_id = v_user_id
      AND COALESCE(e.coins_delta, 0) <> 0
      AND e.event_type NOT IN (
        'recharge_agent_payout',
        'admin_recharge_agent_topup',
        'admin_recharge_agent_deduct',
        'recharge_agent_transfer_out'
      )
      AND NOT (
        e.event_type = 'recharge_agent_transfer_in'
        AND EXISTS (
          SELECT 1 FROM public.recharge_agent_transfers tr2
          WHERE tr2.client_user_id = e.user_id
            AND tr2.amount = ABS(e.coins_delta)
            AND abs(extract(epoch FROM (tr2.created_at - e.created_at))) < 5
        )
      )
      AND NOT (
        lower(e.event_type) LIKE '%convert%'
        AND EXISTS (
          SELECT 1 FROM public.gem_to_coin_conversions c2
          WHERE c2.user_id = e.user_id
            AND c2.coins_added = e.coins_delta
            AND abs(extract(epoch FROM (c2.created_at - e.created_at))) < 5
        )
      )
  )
  SELECT
    jsonb_build_object(
      'current_coins', v_wallet_coins,
      'total_in', COALESCE(SUM(CASE WHEN coins_delta > 0 THEN coins_delta ELSE 0 END), 0),
      'total_out', COALESCE(SUM(CASE WHEN coins_delta < 0 THEN ABS(coins_delta) ELSE 0 END), 0),
      'entries_count', COUNT(*)
    ),
    COALESCE((
      SELECT jsonb_agg(to_jsonb(ce) ORDER BY ce.created_at DESC, ce.sort_seq DESC)
      FROM (
        SELECT * FROM raw_coin_entries
        ORDER BY created_at DESC, sort_seq DESC
        LIMIT v_cap
      ) ce
    ), '[]'::jsonb)
  INTO v_coins_summary, v_coins_entries
  FROM raw_coin_entries;

  -- ============================================================
  -- C) Personal User Gems Ledger (reuses canonical helper, no payout_details)
  -- ============================================================
  v_gems_ledger := famo_private.build_gems_ledger_payload(v_user_id, NULL, NULL, v_cap);

  RETURN jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'user_id', v_profile.id,
      'profile_id', v_profile.profile_id,
      'name', v_profile.name,
      'avatar_url', v_profile.avatar_url,
      'country', v_profile.country,
      'verified', v_profile.verified
    ),
    'wallets', jsonb_build_object(
      'coins', v_wallet_coins,
      'gems', v_wallet_gems,
      'gems_on_hold', v_wallet_gems_on_hold,
      'is_recharge_agent', v_has_agent,
      'agent_balance', v_agent_balance
    ),
    'recharge_agent', CASE
      WHEN v_has_agent THEN jsonb_build_object(
        'id', v_agent.id,
        'name', v_agent.name,
        'country_code', v_agent.country_code,
        'is_active', v_agent.is_active,
        'availability_status', v_agent.availability_status,
        'division_id', v_agent.division_id,
        'division_name', v_agent.division_name,
        'division_code', v_agent.division_code
      )
      ELSE NULL
    END,
    'agent_ledger', jsonb_build_object(
      'has_activity', v_has_agent OR COALESCE(v_agent_has_activity, false),
      'summary', COALESCE(v_agent_summary, jsonb_build_object(
        'current_balance', v_agent_balance,
        'total_added', 0,
        'total_transferred', 0,
        'total_deducted', 0,
        'payout_comp_total', 0,
        'direct_topup_total', 0,
        'commission_total', 0,
        'entries_count', 0
      )),
      'entries', COALESCE(v_agent_entries, '[]'::jsonb)
    ),
    'coins_ledger', jsonb_build_object(
      'summary', COALESCE(v_coins_summary, jsonb_build_object(
        'current_coins', v_wallet_coins,
        'total_in', 0,
        'total_out', 0,
        'entries_count', 0
      )),
      'entries', COALESCE(v_coins_entries, '[]'::jsonb)
    ),
    'gems_ledger', COALESCE(v_gems_ledger, jsonb_build_object('success', false))
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_get_detailed_wallet_ledger(bigint, integer) TO authenticated;

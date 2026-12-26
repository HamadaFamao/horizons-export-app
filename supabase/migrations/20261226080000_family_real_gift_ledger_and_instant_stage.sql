-- Migration: Family real gift ledger (all 5 gem sources), accurate cycle insights,
-- and instant 1-step stage approval for Family Meetings.
-- Date: 2026-12-26

-- ============================================================================
-- 1) Update famo_private.build_gems_ledger_payload to union ALL real gem sources
--    1. public.sent_gifts (recipient_id, gems_awarded > 0)
--    2. public.live_room_gift_events (receiver_id, sent_gift_id IS NULL, gems_awarded > 0)
--    3. public.post_gifts JOIN public.posts ON po.id = pg.post_id (po.user_id, pg.gems_awarded > 0)
--    4. public.gem_to_coin_conversions (user_id, -gems_converted / +coins_added)
--    5. public.wallet_events (user_id, gems_delta <> 0, excluding duplicate conversion rows)
-- ============================================================================
CREATE OR REPLACE FUNCTION famo_private.build_gems_ledger_payload(
  p_target_user_id uuid,
  p_agency_id uuid DEFAULT NULL,
  p_cycle_month date DEFAULT NULL,
  p_limit integer DEFAULT 80
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 80), 1), 150);
  v_cycle_start timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now()));
  v_cycle_end timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now())) + interval '1 month';
  v_filter_by_cycle boolean := (p_cycle_month IS NOT NULL);
  v_member record;
  v_wallet_gems bigint := 0;
  v_wallet_gems_on_hold bigint := 0;
  v_gems_before_join bigint := 0;
  v_carried_over_gems bigint := 0;
  v_gems_after_join bigint := 0;
  v_agent_share_gems bigint := 0;
  v_withdrawable_gems bigint := 0;
  v_payout_usd numeric := 0;
  v_delta_since_start bigint := 0;
  v_opening_balance bigint := 0;
  v_cycle_in bigint := 0;
  v_cycle_out bigint := 0;
  v_total_withdrawn bigint := 0;
  v_pending_withdrawn bigint := 0;
  v_events jsonb;
  v_withdrawals jsonb;
BEGIN
  SELECT p.id, p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member') AS name, p.avatar_url,
         m.joined_at, m.withdrawal_method, m.withdrawal_note
  INTO v_member
  FROM public.profiles p
  LEFT JOIN public.agency_memberships m
    ON p_agency_id IS NOT NULL AND m.agency_id = p_agency_id AND m.user_id = p.id AND m.left_at IS NULL
  WHERE p.id = p_target_user_id;

  IF v_member.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'member_not_found');
  END IF;

  SELECT COALESCE(w.gems, 0)::bigint, COALESCE(w.gems_on_hold, 0)::bigint
  INTO v_wallet_gems, v_wallet_gems_on_hold
  FROM public.wallets w
  WHERE w.user_id = p_target_user_id;

  v_wallet_gems := COALESCE(v_wallet_gems, 0);
  v_wallet_gems_on_hold := COALESCE(v_wallet_gems_on_hold, 0);

  IF p_agency_id IS NOT NULL THEN
    SELECT
      COALESCE(bd.gems_before_join, 0)::bigint,
      COALESCE(bd.carried_over_gems, 0)::bigint,
      COALESCE(bd.gems_after_join, 0)::bigint,
      COALESCE(bd.agent_share_gems, 0)::bigint,
      COALESCE(bd.withdrawable_gems, 0)::bigint,
      COALESCE(bd.payout_usd, 0)::numeric
    INTO
      v_gems_before_join,
      v_carried_over_gems,
      v_gems_after_join,
      v_agent_share_gems,
      v_withdrawable_gems,
      v_payout_usd
    FROM public.get_member_gems_breakdown(p_target_user_id, p_agency_id) bd
    LIMIT 1;
  END IF;

  -- Reconcile opening balance & cycle in/out across ALL real gem sources
  WITH all_deltas AS (
    SELECT sg.gems_awarded::bigint AS gems_delta, sg.created_at
    FROM public.sent_gifts sg
    WHERE sg.recipient_id = p_target_user_id
      AND COALESCE(sg.gems_awarded, 0) > 0
      AND sg.created_at >= v_cycle_start

    UNION ALL

    SELECT lr.gems_awarded::bigint AS gems_delta, lr.created_at
    FROM public.live_room_gift_events lr
    WHERE lr.receiver_id = p_target_user_id
      AND lr.sent_gift_id IS NULL
      AND COALESCE(lr.gems_awarded, 0) > 0
      AND lr.created_at >= v_cycle_start

    UNION ALL

    SELECT pg.gems_awarded::bigint AS gems_delta, pg.created_at
    FROM public.post_gifts pg
    JOIN public.posts po ON po.id = pg.post_id
    WHERE po.user_id = p_target_user_id
      AND COALESCE(pg.gems_awarded, 0) > 0
      AND pg.created_at >= v_cycle_start

    UNION ALL

    SELECT -(c.gems_converted::bigint) AS gems_delta, c.created_at
    FROM public.gem_to_coin_conversions c
    WHERE c.user_id = p_target_user_id
      AND COALESCE(c.gems_converted, 0) > 0
      AND c.created_at >= v_cycle_start

    UNION ALL

    SELECT e.gems_delta::bigint AS gems_delta, e.created_at
    FROM public.wallet_events e
    WHERE e.user_id = p_target_user_id
      AND COALESCE(e.gems_delta, 0) <> 0
      AND e.created_at >= v_cycle_start
      AND NOT (
        lower(e.event_type) LIKE '%convert%'
        AND EXISTS (
          SELECT 1 FROM public.gem_to_coin_conversions c
          WHERE c.user_id = e.user_id
            AND c.gems_converted = ABS(e.gems_delta)
            AND abs(extract(epoch FROM (c.created_at - e.created_at))) < 5
        )
      )
  )
  SELECT
    COALESCE(SUM(gems_delta), 0)::bigint,
    COALESCE(SUM(CASE WHEN gems_delta > 0 AND created_at < v_cycle_end THEN gems_delta ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN gems_delta < 0 AND created_at < v_cycle_end THEN ABS(gems_delta) ELSE 0 END), 0)::bigint
  INTO v_delta_since_start, v_cycle_in, v_cycle_out
  FROM all_deltas;

  v_opening_balance := GREATEST(0, v_wallet_gems - v_delta_since_start);

  SELECT
    COALESCE(SUM(CASE WHEN r.status = 'paid' THEN r.gems_requested ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN r.status IN ('pending', 'approved', 'processing') THEN r.gems_requested ELSE 0 END), 0)::bigint
  INTO v_total_withdrawn, v_pending_withdrawn
  FROM public.gem_withdrawal_requests r
  WHERE r.user_id = p_target_user_id;

  -- Enriched unified movement timeline
  WITH unified_events AS (
    SELECT
      ('sg:' || sg.id::text) AS id,
      CASE
        WHEN sg.broadcast_id IS NOT NULL THEN 'live_gift_received'
        WHEN sg.channel_id IS NOT NULL THEN 'room_gift_received'
        ELSE 'gift_received'
      END AS event_type,
      sg.gems_awarded::bigint AS gems_delta,
      0::bigint AS coins_delta,
      (
        COALESCE(NULLIF(trim(gc.name_en), ''), NULLIF(trim(gc.name_ar), ''), 'Gift')
        || CASE
             WHEN sg.broadcast_id IS NOT NULL THEN ' (Live)'
             WHEN sg.channel_id IS NOT NULL THEN ' (Room)'
             ELSE ''
           END
        || CASE
             WHEN NULLIF(trim(sg.message), '') IS NOT NULL THEN ' — ' || left(trim(sg.message), 80)
             ELSE ''
           END
      ) AS description,
      'direct_gift'::text AS source_category,
      NULLIF(trim(sp.name), '') AS counterparty_name,
      sp.profile_id AS counterparty_profile_id,
      sg.created_at,
      sg.id::bigint AS sort_seq
    FROM public.sent_gifts sg
    LEFT JOIN public.gift_catalog gc ON gc.id = sg.gift_id
    LEFT JOIN public.profiles sp ON sp.id = sg.sender_id
    WHERE sg.recipient_id = p_target_user_id
      AND COALESCE(sg.gems_awarded, 0) > 0
      AND (NOT v_filter_by_cycle OR (sg.created_at >= v_cycle_start AND sg.created_at < v_cycle_end))

    UNION ALL

    SELECT
      ('lr:' || lr.id::text) AS id,
      'room_gift_received'::text AS event_type,
      lr.gems_awarded::bigint AS gems_delta,
      0::bigint AS coins_delta,
      (
        COALESCE(NULLIF(trim(gc.name_en), ''), NULLIF(trim(gc.name_ar), ''), 'Gift')
        || CASE WHEN COALESCE(lr.quantity, 1) > 1 THEN ' ×' || lr.quantity::text ELSE '' END
        || ' (Room)'
      ) AS description,
      'direct_gift'::text AS source_category,
      NULLIF(trim(sp.name), '') AS counterparty_name,
      sp.profile_id AS counterparty_profile_id,
      lr.created_at,
      lr.id::bigint AS sort_seq
    FROM public.live_room_gift_events lr
    LEFT JOIN public.gift_catalog gc ON gc.id = lr.gift_id
    LEFT JOIN public.profiles sp ON sp.id = lr.sender_id
    WHERE lr.receiver_id = p_target_user_id
      AND lr.sent_gift_id IS NULL
      AND COALESCE(lr.gems_awarded, 0) > 0
      AND (NOT v_filter_by_cycle OR (lr.created_at >= v_cycle_start AND lr.created_at < v_cycle_end))

    UNION ALL

    SELECT
      ('pg:' || pg.id::text) AS id,
      'post_gift_received'::text AS event_type,
      pg.gems_awarded::bigint AS gems_delta,
      0::bigint AS coins_delta,
      COALESCE(NULLIF(trim(gc.name_en), ''), NULLIF(trim(gc.name_ar), ''), 'Gift') || ' (Post)' AS description,
      'direct_gift'::text AS source_category,
      NULLIF(trim(sp.name), '') AS counterparty_name,
      sp.profile_id AS counterparty_profile_id,
      pg.created_at,
      pg.id::bigint AS sort_seq
    FROM public.post_gifts pg
    JOIN public.posts po ON po.id = pg.post_id
    LEFT JOIN public.gift_catalog gc ON gc.id = pg.gift_id
    LEFT JOIN public.profiles sp ON sp.id = pg.sender_id
    WHERE po.user_id = p_target_user_id
      AND COALESCE(pg.gems_awarded, 0) > 0
      AND (NOT v_filter_by_cycle OR (pg.created_at >= v_cycle_start AND pg.created_at < v_cycle_end))

    UNION ALL

    SELECT
      ('cv:' || c.id::text) AS id,
      'gems_to_coins_conversion'::text AS event_type,
      -(c.gems_converted::bigint) AS gems_delta,
      COALESCE(c.coins_added, 0)::bigint AS coins_delta,
      'Converted ' || c.gems_converted::text || ' Gems → ' || COALESCE(c.coins_added, 0)::text || ' Coins' AS description,
      'gems_to_coins'::text AS source_category,
      NULL::text AS counterparty_name,
      NULL::bigint AS counterparty_profile_id,
      c.created_at,
      c.id::bigint AS sort_seq
    FROM public.gem_to_coin_conversions c
    WHERE c.user_id = p_target_user_id
      AND COALESCE(c.gems_converted, 0) > 0
      AND (NOT v_filter_by_cycle OR (c.created_at >= v_cycle_start AND c.created_at < v_cycle_end))

    UNION ALL

    SELECT
      ('we:' || e.id::text) AS id,
      e.event_type,
      e.gems_delta::bigint AS gems_delta,
      COALESCE(e.coins_delta, 0)::bigint AS coins_delta,
      e.description,
      CASE
        WHEN lower(e.event_type) LIKE '%commission%' OR lower(COALESCE(e.meta->>'source_kind', '')) = 'family_commission' THEN 'family_commission'
        WHEN lower(e.event_type) LIKE '%convert%' OR (e.gems_delta < 0 AND e.coins_delta > 0) THEN 'gems_to_coins'
        WHEN lower(e.event_type) LIKE '%withdraw%' OR lower(e.event_type) LIKE '%payout%' OR lower(e.event_type) LIKE '%frozen%' THEN 'withdrawal'
        WHEN lower(e.event_type) LIKE '%reward%' OR lower(e.event_type) LIKE '%bonus%' OR lower(e.event_type) LIKE '%prize%' OR lower(e.event_type) LIKE '%competition%' OR lower(e.event_type) LIKE '%champion%' THEN 'competition_reward'
        WHEN lower(e.event_type) LIKE '%gift%' OR lower(e.event_type) LIKE '%live%' OR lower(e.event_type) LIKE '%room%' OR lower(e.event_type) LIKE '%post%' THEN 'direct_gift'
        ELSE 'other'
      END AS source_category,
      COALESCE(
        NULLIF(trim(cp.name), ''),
        NULLIF(trim(e.meta->>'member_name'), ''),
        NULLIF(trim(e.meta->>'sender_name'), ''),
        NULLIF(trim(e.meta->>'from_name'), '')
      ) AS counterparty_name,
      cp.profile_id AS counterparty_profile_id,
      e.created_at,
      e.id::bigint AS sort_seq
    FROM public.wallet_events e
    LEFT JOIN public.profiles cp
      ON cp.id = CASE
        WHEN COALESCE(e.meta->>'member_user_id', '') ~* '^[0-9a-f-]{36}$' THEN (e.meta->>'member_user_id')::uuid
        WHEN COALESCE(e.meta->>'source_user_id', '') ~* '^[0-9a-f-]{36}$' THEN (e.meta->>'source_user_id')::uuid
        WHEN COALESCE(e.meta->>'sender_user_id', '') ~* '^[0-9a-f-]{36}$' THEN (e.meta->>'sender_user_id')::uuid
        WHEN COALESCE(e.meta->>'sender_id', '') ~* '^[0-9a-f-]{36}$' THEN (e.meta->>'sender_id')::uuid
        WHEN COALESCE(e.meta->>'from_user_id', '') ~* '^[0-9a-f-]{36}$' THEN (e.meta->>'from_user_id')::uuid
        ELSE NULL
      END
    WHERE e.user_id = p_target_user_id
      AND COALESCE(e.gems_delta, 0) <> 0
      AND (NOT v_filter_by_cycle OR (e.created_at >= v_cycle_start AND e.created_at < v_cycle_end))
      AND NOT (
        lower(e.event_type) LIKE '%convert%'
        AND EXISTS (
          SELECT 1 FROM public.gem_to_coin_conversions c
          WHERE c.user_id = e.user_id
            AND c.gems_converted = ABS(e.gems_delta)
            AND abs(extract(epoch FROM (c.created_at - e.created_at))) < 5
        )
      )
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ev.id,
      'event_type', ev.event_type,
      'gems_delta', ev.gems_delta,
      'coins_delta', ev.coins_delta,
      'description', ev.description,
      'source_category', ev.source_category,
      'counterparty_name', ev.counterparty_name,
      'counterparty_profile_id', ev.counterparty_profile_id,
      'created_at', ev.created_at
    )
    ORDER BY ev.created_at DESC, ev.sort_seq DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT *
    FROM unified_events
    ORDER BY created_at DESC, sort_seq DESC
    LIMIT v_cap
  ) ev;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'gems_requested', r.gems_requested,
      'payout_usd', r.payout_usd,
      'status', r.status,
      'payout_method', r.payout_method,
      'cycle_month', r.cycle_month,
      'created_at', r.created_at,
      'paid_at', r.paid_at
    )
    ORDER BY r.created_at DESC
  ), '[]'::jsonb)
  INTO v_withdrawals
  FROM (
    SELECT id, gems_requested, payout_usd, status, payout_method, cycle_month, created_at, paid_at
    FROM public.gem_withdrawal_requests
    WHERE user_id = p_target_user_id
    ORDER BY created_at DESC
    LIMIT 20
  ) r;

  RETURN jsonb_build_object(
    'success', true,
    'cycle_month', to_char(v_cycle_start, 'YYYY-MM-01'),
    'member', jsonb_build_object(
      'user_id', v_member.id,
      'profile_id', v_member.profile_id,
      'name', v_member.name,
      'avatar_url', v_member.avatar_url,
      'joined_at', v_member.joined_at,
      'withdrawal_method', v_member.withdrawal_method,
      'withdrawal_note', v_member.withdrawal_note
    ),
    'summary', jsonb_build_object(
      'opening_balance_gems', v_opening_balance,
      'cycle_in_gems', v_cycle_in,
      'cycle_out_gems', v_cycle_out,
      'cycle_earned_gems', v_cycle_in,
      'current_gems', v_wallet_gems,
      'gems_on_hold', v_wallet_gems_on_hold,
      'gems_before_join', COALESCE(v_gems_before_join, 0),
      'carried_over_gems', COALESCE(v_carried_over_gems, 0),
      'gems_after_join', COALESCE(v_gems_after_join, 0),
      'agent_share_gems', COALESCE(v_agent_share_gems, 0),
      'withdrawable_gems', COALESCE(v_withdrawable_gems, 0),
      'payout_usd', COALESCE(v_payout_usd, 0),
      'total_withdrawn_gems', v_total_withdrawn,
      'pending_withdrawn_gems', v_pending_withdrawn
    ),
    'events', v_events,
    'withdrawals', v_withdrawals
  );
END;
$function$;

-- ============================================================================
-- 2) Update public.get_family_hub_insights so cycle_gems & cycle_total_gems
--    sum positive gem earnings across ALL real sources
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_family_hub_insights(
  p_agency_id uuid,
  p_cycle_month date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_created_at timestamptz;
  v_is_owner boolean := false;
  v_is_member boolean := false;
  v_cycle_start timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now()));
  v_cycle_end timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now())) + interval '1 month';
  v_members_count integer := 0;
  v_total_family_gems bigint := 0;
  v_cycle_total_gems bigint := 0;
  v_meetings_count integer := 0;
  v_honors_count integer := 0;
  v_total_stars bigint := 0;
  v_available_cycles jsonb;
  v_leaderboard jsonb;
  v_honors jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id, a.created_at
  INTO v_owner, v_created_at
  FROM public.agencies a
  WHERE a.id = p_agency_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_is_owner := (v_uid = v_owner);
  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_agency_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
  ) INTO v_is_member;

  IF NOT v_is_owner AND NOT v_is_member AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  SELECT COALESCE(jsonb_agg(to_char(gs, 'YYYY-MM-01') ORDER BY gs DESC), '[]'::jsonb)
  INTO v_available_cycles
  FROM generate_series(
    date_trunc('month', now()) - interval '5 months',
    date_trunc('month', now()),
    interval '1 month'
  ) AS gs;

  SELECT count(*)::integer, COALESCE(SUM(COALESCE(w.gems, 0)), 0)::bigint
  INTO v_members_count, v_total_family_gems
  FROM (
    SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
    UNION
    SELECT v_owner
  ) fm
  LEFT JOIN public.wallets w ON w.user_id = fm.user_id;

  SELECT count(*)::integer
  INTO v_meetings_count
  FROM famo_private.family_meetings fm
  WHERE fm.family_id = p_agency_id;

  SELECT count(*)::integer, COALESCE(SUM(COALESCE(h.total_stars, 0)), 0)::bigint
  INTO v_honors_count, v_total_stars
  FROM public.championship_honor_ledger h
  WHERE h.user_id IN (
    SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
    UNION
    SELECT v_owner
  );

  -- Total cycle gems earned across ALL real positive sources for the whole family
  WITH family_users AS (
    SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
    UNION
    SELECT v_owner AS user_id
  ),
  family_earnings AS (
    SELECT sg.recipient_id AS user_id, sg.gems_awarded::bigint AS amt
    FROM public.sent_gifts sg
    JOIN family_users fu ON fu.user_id = sg.recipient_id
    WHERE COALESCE(sg.gems_awarded, 0) > 0
      AND sg.created_at >= v_cycle_start AND sg.created_at < v_cycle_end

    UNION ALL

    SELECT lr.receiver_id AS user_id, lr.gems_awarded::bigint AS amt
    FROM public.live_room_gift_events lr
    JOIN family_users fu ON fu.user_id = lr.receiver_id
    WHERE lr.sent_gift_id IS NULL
      AND COALESCE(lr.gems_awarded, 0) > 0
      AND lr.created_at >= v_cycle_start AND lr.created_at < v_cycle_end

    UNION ALL

    SELECT po.user_id AS user_id, pg.gems_awarded::bigint AS amt
    FROM public.post_gifts pg
    JOIN public.posts po ON po.id = pg.post_id
    JOIN family_users fu ON fu.user_id = po.user_id
    WHERE COALESCE(pg.gems_awarded, 0) > 0
      AND pg.created_at >= v_cycle_start AND pg.created_at < v_cycle_end

    UNION ALL

    SELECT e.user_id AS user_id, e.gems_delta::bigint AS amt
    FROM public.wallet_events e
    JOIN family_users fu ON fu.user_id = e.user_id
    WHERE COALESCE(e.gems_delta, 0) > 0
      AND e.created_at >= v_cycle_start AND e.created_at < v_cycle_end
  )
  SELECT COALESCE(SUM(amt), 0)::bigint
  INTO v_cycle_total_gems
  FROM family_earnings;

  -- Cycle leaderboard (all active non-owner members ranked by real cycle earnings)
  WITH member_list AS (
    SELECT m.user_id, p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member') AS name,
           p.avatar_url, m.joined_at, COALESCE(w.gems, 0)::bigint AS raw_total_gems
    FROM public.agency_memberships m
    JOIN public.profiles p ON p.id = m.user_id
    LEFT JOIN public.wallets w ON w.user_id = m.user_id
    WHERE m.agency_id = p_agency_id
      AND m.left_at IS NULL
      AND m.user_id <> v_owner
  ),
  member_earnings AS (
    SELECT sg.recipient_id AS user_id, SUM(sg.gems_awarded)::bigint AS amt
    FROM public.sent_gifts sg
    JOIN member_list ml ON ml.user_id = sg.recipient_id
    WHERE COALESCE(sg.gems_awarded, 0) > 0
      AND sg.created_at >= v_cycle_start AND sg.created_at < v_cycle_end
    GROUP BY sg.recipient_id

    UNION ALL

    SELECT lr.receiver_id AS user_id, SUM(lr.gems_awarded)::bigint AS amt
    FROM public.live_room_gift_events lr
    JOIN member_list ml ON ml.user_id = lr.receiver_id
    WHERE lr.sent_gift_id IS NULL
      AND COALESCE(lr.gems_awarded, 0) > 0
      AND lr.created_at >= v_cycle_start AND lr.created_at < v_cycle_end
    GROUP BY lr.receiver_id

    UNION ALL

    SELECT po.user_id AS user_id, SUM(pg.gems_awarded)::bigint AS amt
    FROM public.post_gifts pg
    JOIN public.posts po ON po.id = pg.post_id
    JOIN member_list ml ON ml.user_id = po.user_id
    WHERE COALESCE(pg.gems_awarded, 0) > 0
      AND pg.created_at >= v_cycle_start AND pg.created_at < v_cycle_end
    GROUP BY po.user_id

    UNION ALL

    SELECT e.user_id AS user_id, SUM(e.gems_delta)::bigint AS amt
    FROM public.wallet_events e
    JOIN member_list ml ON ml.user_id = e.user_id
    WHERE COALESCE(e.gems_delta, 0) > 0
      AND e.created_at >= v_cycle_start AND e.created_at < v_cycle_end
    GROUP BY e.user_id
  ),
  earnings_by_member AS (
    SELECT user_id, SUM(amt)::bigint AS cycle_gems
    FROM member_earnings
    GROUP BY user_id
  ),
  member_stats AS (
    SELECT
      ml.*,
      COALESCE(ebm.cycle_gems, 0)::bigint AS cycle_gems,
      (
        SELECT bd.agent_share_gems
        FROM public.get_member_gems_breakdown(ml.user_id, p_agency_id) bd
        LIMIT 1
      ) AS agent_share_gems
    FROM member_list ml
    LEFT JOIN earnings_by_member ebm ON ebm.user_id = ml.user_id
  ),
  ranked AS (
    SELECT
      ms.*,
      ROW_NUMBER() OVER (ORDER BY ms.cycle_gems DESC, ms.raw_total_gems DESC, ms.joined_at ASC)::integer AS rank
    FROM member_stats ms
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'user_id', r.user_id,
      'profile_id', r.profile_id,
      'name', r.name,
      'avatar_url', r.avatar_url,
      'joined_at', r.joined_at,
      'cycle_gems', r.cycle_gems,
      'total_gems', CASE WHEN v_is_owner OR r.user_id = v_uid THEN r.raw_total_gems ELSE NULL END,
      'agent_share_gems', CASE WHEN v_is_owner THEN COALESCE(r.agent_share_gems, 0) ELSE NULL END
    )
    ORDER BY r.rank ASC
  ), '[]'::jsonb)
  INTO v_leaderboard
  FROM ranked r;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', h.id,
      'user_id', h.user_id,
      'profile_id', p.profile_id,
      'name', COALESCE(NULLIF(trim(p.name), ''), 'Member'),
      'avatar_url', p.avatar_url,
      'track', h.track,
      'horizon', h.horizon,
      'rank', h.rank,
      'total_stars', COALESCE(h.total_stars, 0),
      'awarded_at', h.awarded_at
    )
    ORDER BY h.awarded_at DESC
  ), '[]'::jsonb)
  INTO v_honors
  FROM (
    SELECT *
    FROM public.championship_honor_ledger
    WHERE user_id IN (
      SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
      UNION
      SELECT v_owner
    )
    ORDER BY awarded_at DESC
    LIMIT 20
  ) h
  LEFT JOIN public.profiles p ON p.id = h.user_id;

  RETURN jsonb_build_object(
    'success', true,
    'is_owner', v_is_owner,
    'cycle_month', to_char(v_cycle_start, 'YYYY-MM-01'),
    'available_cycles', v_available_cycles,
    'cycle_leaderboard', v_leaderboard,
    'achievements', jsonb_build_object(
      'stats', jsonb_build_object(
        'members_count', v_members_count,
        'total_family_gems', CASE WHEN v_is_owner THEN v_total_family_gems ELSE NULL END,
        'cycle_total_gems', v_cycle_total_gems,
        'meetings_held_count', v_meetings_count,
        'honors_count', v_honors_count,
        'total_honor_stars', v_total_stars,
        'family_created_at', v_created_at
      ),
      'honors', v_honors,
      'milestones', jsonb_build_array(
        jsonb_build_object('id', 'squad_5', 'progress', LEAST(v_members_count, 5), 'target', 5, 'unlocked', v_members_count >= 5),
        jsonb_build_object('id', 'squad_20', 'progress', LEAST(v_members_count, 20), 'target', 20, 'unlocked', v_members_count >= 20),
        jsonb_build_object('id', 'gems_50k', 'progress', LEAST(v_total_family_gems, 50000), 'target', 50000, 'unlocked', v_total_family_gems >= 50000),
        jsonb_build_object('id', 'gems_250k', 'progress', LEAST(v_total_family_gems, 250000), 'target', 250000, 'unlocked', v_total_family_gems >= 250000),
        jsonb_build_object('id', 'studio_meetings_5', 'progress', LEAST(v_meetings_count, 5), 'target', 5, 'unlocked', v_meetings_count >= 5),
        jsonb_build_object('id', 'championship_honors_1', 'progress', LEAST(v_honors_count, 1), 'target', 1, 'unlocked', v_honors_count >= 1)
      )
    )
  );
END;
$function$;

-- ============================================================================
-- 3) Instant 1-step stage approval for Family Meeting Room
-- ============================================================================
ALTER TABLE public.family_meeting_presence
  ADD COLUMN IF NOT EXISTS stage_approved boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.family_meeting_presence_sync(
  p_family_id uuid,
  p_meeting_id uuid,
  p_action text,
  p_target_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_can_mod boolean := false;
  v_role text := 'member';
  v_act text := lower(trim(COALESCE(p_action, 'heartbeat')));
  v_profile_id bigint;
  v_name text;
  v_avatar text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner FROM public.agencies a WHERE a.id = p_family_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  IF v_uid = v_owner THEN
    v_role := 'leader';
    v_can_mod := true;
  ELSIF EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
  ) THEN
    IF EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    ) THEN
      v_role := 'moderator';
      v_can_mod := true;
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  SELECT p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member'), p.avatar_url
  INTO v_profile_id, v_name, v_avatar
  FROM public.profiles p WHERE p.id = v_uid;

  -- Clean up stale presences (> 90s idle)
  DELETE FROM public.family_meeting_presence
  WHERE meeting_id = p_meeting_id AND last_seen_at < now() - interval '90 seconds';

  IF v_act IN ('enter', 'heartbeat') THEN
    INSERT INTO public.family_meeting_presence(
      meeting_id, family_id, user_id, profile_id, display_name, avatar_url, role, last_seen_at
    )
    VALUES (
      p_meeting_id, p_family_id, v_uid, v_profile_id, COALESCE(v_name, 'Member'), v_avatar, v_role, now()
    )
    ON CONFLICT (meeting_id, user_id) DO UPDATE SET
      display_name = COALESCE(EXCLUDED.display_name, public.family_meeting_presence.display_name),
      avatar_url = EXCLUDED.avatar_url,
      role = v_role,
      last_seen_at = now();
  ELSIF v_act = 'leave_room' THEN
    DELETE FROM public.family_meeting_presence WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = v_uid;
  ELSIF v_act = 'set_on_stage' THEN
    IF v_can_mod OR EXISTS (
      SELECT 1 FROM public.family_meeting_presence
      WHERE meeting_id = p_meeting_id AND user_id = v_uid
        AND (stage_invited = true OR stage_approved = true)
    ) THEN
      INSERT INTO public.family_meeting_presence(
        meeting_id, family_id, user_id, profile_id, display_name, avatar_url, role,
        on_stage, stage_requested, stage_invited, stage_approved, last_seen_at
      )
      VALUES (
        p_meeting_id, p_family_id, v_uid, v_profile_id, COALESCE(v_name, 'Member'), v_avatar, v_role,
        true, false, false, false, now()
      )
      ON CONFLICT (meeting_id, user_id) DO UPDATE SET
        on_stage = true,
        stage_requested = false,
        stage_invited = false,
        stage_approved = false,
        last_seen_at = now();
      DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    END IF;
  ELSIF v_act = 'step_down' THEN
    UPDATE public.family_meeting_presence
    SET on_stage = false,
        stage_invited = false,
        stage_requested = false,
        stage_approved = false,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id
      AND user_id = COALESCE(CASE WHEN v_can_mod THEN p_target_user_id ELSE v_uid END, v_uid);
  ELSIF v_act = 'request_stage' THEN
    UPDATE public.family_meeting_presence
    SET stage_requested = true,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    INSERT INTO public.family_meeting_hands(meeting_id, family_id, user_id, raised_at)
    VALUES (p_meeting_id, p_family_id, v_uid, now())
    ON CONFLICT (meeting_id, user_id) DO UPDATE SET raised_at = now();
  ELSIF v_act = 'cancel_request' THEN
    UPDATE public.family_meeting_presence
    SET stage_requested = false,
        stage_invited = false,
        stage_approved = false,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = v_uid;
  ELSIF v_act = 'approve_stage' THEN
    IF NOT v_can_mod OR p_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    UPDATE public.family_meeting_presence
    SET stage_approved = true,
        on_stage = true,
        stage_requested = false,
        stage_invited = false,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
  ELSIF v_act = 'invite_stage' THEN
    IF NOT v_can_mod OR p_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    UPDATE public.family_meeting_presence
    SET stage_invited = true,
        stage_approved = false,
        stage_requested = false,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
  ELSIF v_act = 'decline_stage' THEN
    IF NOT v_can_mod OR p_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    UPDATE public.family_meeting_presence
    SET stage_requested = false,
        stage_invited = false,
        stage_approved = false,
        last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'attendees', COALESCE((
      SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr.on_stage DESC, (pr.role = 'leader') DESC, (pr.role = 'moderator') DESC, pr.joined_at ASC)
      FROM public.family_meeting_presence pr
      WHERE pr.meeting_id = p_meeting_id AND pr.family_id = p_family_id
    ), '[]'::jsonb)
  );
END;
$function$;

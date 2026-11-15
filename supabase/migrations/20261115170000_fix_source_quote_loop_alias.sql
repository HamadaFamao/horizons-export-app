-- Fix PL/pgSQL record variable shadowing table alias `m` in famo_withdrawal_pricing.source_quote
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.source_quote(p_owner uuid, p_cycle bigint)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_comm_avail bigint := 0;
  v_comm_withdrawable bigint := 0;
  v_comm_carried bigint := 0;
  v_comm_cents bigint := 0;
  v_mem_avail bigint := 0;
  v_mem_withdrawable bigint := 0;
  v_mem_carried bigint := 0;
  v_mem_cents bigint := 0;
  v_members_json jsonb := '[]'::jsonb;
  v_member record;
  mq jsonb;
  v_total_cents bigint := 0;
BEGIN
  PERFORM famo_withdrawal_pricing.sync_commission_sources(p_owner);

  IF NOT EXISTS (
    SELECT 1 FROM public.agency_withdrawal_cycles c
    JOIN famo_private.agency_cycle_funding f ON f.cycle_id = c.id
    WHERE c.id = p_cycle AND c.agency_user_id = p_owner AND c.status = 'open' AND f.baseline_gems = 0
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gem_withdrawal_requests r
    WHERE r.cycle_id = p_cycle
      AND NOT EXISTS (SELECT 1 FROM famo_withdrawal_pricing.source_allocations a WHERE a.request_id = r.id)
      AND NOT EXISTS (SELECT 1 FROM public.family_group_withdrawal_items gi WHERE gi.request_id = r.id)
  ) THEN
    RAISE EXCEPTION 'legacy_family_funding_review_required';
  END IF;

  SELECT COALESCE(sum(gems - reserved - spent), 0) INTO v_comm_avail
  FROM famo_withdrawal_pricing.commission_lots WHERE owner_id = p_owner;

  -- Exact PDF rate: $0.0005 / gem => 20 gems = $0.01 (1 cent)
  v_comm_withdrawable := (v_comm_avail / 20) * 20;
  v_comm_carried := v_comm_avail - v_comm_withdrawable;
  v_comm_cents := (v_comm_withdrawable / 20)::bigint;

  FOR v_member IN
    SELECT am.agency_id, am.user_id, pr.name, pr.profile_id, pr.avatar_url, GREATEST(0, COALESCE(w.gems, 0))::bigint AS wallet_gems
    FROM public.agency_memberships am
    JOIN public.agencies a ON a.id = am.agency_id
    JOIN public.profiles pr ON pr.id = am.user_id
    LEFT JOIN public.wallets w ON w.user_id = am.user_id
    WHERE a.owner_user_id = p_owner
      AND a.is_active = true
      AND am.left_at IS NULL
      AND am.user_id <> p_owner
      AND COALESCE(am.withdrawal_method, 'agent') = 'agent'
    ORDER BY am.user_id
  LOOP
    mq := famo_withdrawal_pricing.quote(v_member.wallet_gems);
    IF (mq->>'withdrawable_gems')::bigint > 0 THEN
      v_mem_avail := v_mem_avail + (mq->>'available_gems')::bigint;
      v_mem_withdrawable := v_mem_withdrawable + (mq->>'withdrawable_gems')::bigint;
      v_mem_carried := v_mem_carried + (mq->>'carried_gems')::bigint;
      v_mem_cents := v_mem_cents + (mq->>'usd_cents')::bigint;

      v_members_json := v_members_json || jsonb_build_array(jsonb_build_object(
        'agency_id', v_member.agency_id,
        'user_id', v_member.user_id,
        'name', v_member.name,
        'profile_id', v_member.profile_id,
        'avatar_url', v_member.avatar_url,
        'available_gems', (mq->>'available_gems')::bigint,
        'withdrawable_gems', (mq->>'withdrawable_gems')::bigint,
        'carried_gems', (mq->>'carried_gems')::bigint,
        'payout_usd', (mq->>'payout_usd')::numeric,
        'usd_cents', (mq->>'usd_cents')::bigint
      ));
    END IF;
  END LOOP;

  v_total_cents := v_comm_cents + v_mem_cents;

  RETURN jsonb_build_object(
    'available_gems', v_comm_avail + v_mem_avail,
    'withdrawable_gems', v_comm_withdrawable + v_mem_withdrawable,
    'carried_gems', v_comm_carried + v_mem_carried,
    'usd_cents', v_total_cents,
    'payout_usd', round(v_total_cents::numeric / 100.0, 2),
    'leader_commission_available_gems', v_comm_avail,
    'leader_commission_gems', v_comm_withdrawable,
    'leader_commission_carried_gems', v_comm_carried,
    'leader_commission_usd', round(v_comm_cents::numeric / 100.0, 2),
    'leader_commission_cents', v_comm_cents,
    'delegated_members_gems', v_mem_withdrawable,
    'delegated_members_carried_gems', v_mem_carried,
    'delegated_members_usd', round(v_mem_cents::numeric / 100.0, 2),
    'delegated_members_cents', v_mem_cents,
    'delegated_members', v_members_json,
    'min_payout_usd', 100,
    'meets_minimum', (v_total_cents >= 10000)
  );
END;
$$;

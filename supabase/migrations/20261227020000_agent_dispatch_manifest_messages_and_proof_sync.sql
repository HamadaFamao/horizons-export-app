-- Migration: Consolidated Recharge Agent Dispatch Manifests, System Messages,
-- proof submission sync back to Admin, red badge support, and manager batch finalization.
-- Date: 2026-12-27

-- 1) Consolidated manifests table
CREATE TABLE IF NOT EXISTS public.recharge_agent_dispatch_manifests (
  id bigserial PRIMARY KEY,
  recharge_agent_id bigint NOT NULL,
  recharge_agent_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_ids bigint[] NOT NULL DEFAULT '{}'::bigint[],
  split_ids bigint[] NOT NULL DEFAULT '{}'::bigint[],
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  requests_count integer NOT NULL DEFAULT 0,
  total_gems bigint NOT NULL DEFAULT 0,
  total_usd numeric NOT NULL DEFAULT 0,
  bonus_pct numeric NOT NULL DEFAULT 5,
  base_coins bigint NOT NULL DEFAULT 0,
  bonus_coins bigint NOT NULL DEFAULT 0,
  total_compensation_coins bigint NOT NULL DEFAULT 0,
  note text NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ra_dispatch_manifests_agent_user
  ON public.recharge_agent_dispatch_manifests (recharge_agent_user_id, created_at DESC);

ALTER TABLE public.recharge_agent_dispatch_manifests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ra_dispatch_manifests_select" ON public.recharge_agent_dispatch_manifests;
CREATE POLICY "ra_dispatch_manifests_select"
  ON public.recharge_agent_dispatch_manifests
  FOR SELECT
  TO authenticated
  USING (
    recharge_agent_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_withdrawals')
  );

-- 2) System Message + Notification helper (mirrors _deliver_partner_offer_system_notice)
CREATE OR REPLACE FUNCTION public._deliver_withdrawal_system_message(
  p_actor uuid,
  p_recipient_user_id uuid,
  p_title text,
  p_content text,
  p_entity_type text,
  p_segment text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_msg_id uuid;
BEGIN
  IF p_recipient_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.admin_messages (
    created_by, title, content, message_type, delivery_method,
    send_type, status, sent_at, total_recipients, request_id, segments, push_status
  )
  VALUES (
    p_actor,
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Withdrawal Notice'), 200),
    p_content,
    ARRAY['official']::text[],
    ARRAY['in_app']::text[],
    'immediate',
    'sent',
    now(),
    1,
    gen_random_uuid(),
    ARRAY[COALESCE(NULLIF(btrim(p_segment), ''), 'withdrawal_notice')]::text[],
    'not_requested'
  )
  RETURNING id INTO v_msg_id;

  INSERT INTO public.message_recipients (message_id, user_id, recipient_segment, is_read)
  VALUES (v_msg_id, p_recipient_user_id, COALESCE(NULLIF(btrim(p_segment), ''), 'withdrawal_notice'), false);

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message, is_read)
  VALUES (
    p_recipient_user_id,
    p_actor,
    'system_notice',
    COALESCE(NULLIF(btrim(p_entity_type), ''), 'withdrawal_notice'),
    LEFT(COALESCE(NULLIF(btrim(p_title), ''), 'FAMO Withdrawal Notice') || ' — ' || p_content, 480),
    false
  );

  RETURN v_msg_id;
EXCEPTION WHEN OTHERS THEN
  -- Never block core financial state updates if messaging fails
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public._deliver_withdrawal_system_message(uuid, uuid, text, text, text, text) FROM PUBLIC;

-- 3) Consolidated Multi-Request Dispatch RPC
CREATE OR REPLACE FUNCTION public.admin_dispatch_agent_withdrawal_manifest(
  p_recharge_agent_id bigint,
  p_request_ids bigint[],
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agent record;
  v_req record;
  v_split record;
  v_req_id bigint;
  v_final_usd numeric;
  v_split_usd numeric;
  v_total_gems bigint := 0;
  v_total_usd numeric := 0;
  v_bonus_pct numeric := 5;
  v_usd_per_coin numeric;
  v_base_coins bigint := 0;
  v_total_comp_coins bigint := 0;
  v_bonus_coins bigint := 0;
  v_items jsonb := '[]'::jsonb;
  v_approved_req_ids bigint[] := '{}'::bigint[];
  v_approved_split_ids bigint[] := '{}'::bigint[];
  v_count integer := 0;
  v_manifest_id bigint;
  v_lines text := '';
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_msg_body text;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_recharge_agent_id IS NULL OR p_request_ids IS NULL OR COALESCE(array_length(p_request_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  SELECT ra.id, ra.user_id, ra.name
  INTO v_agent
  FROM public.recharge_agents ra
  WHERE ra.id = p_recharge_agent_id AND ra.is_active = true
  LIMIT 1;

  IF v_agent.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  FOR v_req_id IN
    SELECT DISTINCT unnest(p_request_ids) ORDER BY 1
  LOOP
    PERFORM famo_private.lock_withdrawal_request(v_req_id);

    SELECT r.*, COALESCE(NULLIF(btrim(p.name), ''), 'User') AS user_name, p.profile_id AS user_profile_id
    INTO v_req
    FROM public.gem_withdrawal_requests r
    LEFT JOIN public.profiles p ON p.id = r.user_id
    WHERE r.id = v_req_id
    FOR UPDATE OF r;

    IF NOT FOUND OR v_req.status <> 'pending' THEN
      CONTINUE;
    END IF;

    -- Confirm at least one pending recharge_agent split belongs to this agent
    IF NOT EXISTS (
      SELECT 1 FROM public.gem_withdrawal_splits s
      WHERE s.request_id = v_req_id
        AND s.payout_method = 'recharge_agent'
        AND s.recharge_agent_id = p_recharge_agent_id
        AND s.status = 'pending'
    ) THEN
      CONTINUE;
    END IF;

    v_final_usd := COALESCE(v_req.payout_usd, famo_withdrawal_pricing.request_usd(v_req_id));

    UPDATE public.gem_withdrawal_requests
    SET status = 'approved',
        payout_usd = v_final_usd,
        processed_at = now(),
        processed_by = v_actor
    WHERE id = v_req_id;

    UPDATE public.gem_withdrawal_splits
    SET status = 'approved'
    WHERE request_id = v_req_id
      AND status = 'pending';

    v_approved_req_ids := array_append(v_approved_req_ids, v_req_id);

    FOR v_split IN
      SELECT s.*
      FROM public.gem_withdrawal_splits s
      WHERE s.request_id = v_req_id
        AND s.payout_method = 'recharge_agent'
        AND s.recharge_agent_id = p_recharge_agent_id
        AND s.status = 'approved'
    LOOP
      v_split_usd := CASE
        WHEN COALESCE(v_req.gems_requested, 0) > 0 AND v_final_usd IS NOT NULL
          THEN ROUND((v_final_usd * v_split.gems_amount::numeric) / v_req.gems_requested::numeric, 2)
        ELSE ROUND((v_split.gems_amount * 0.0005)::numeric, 2)
      END;

      v_total_gems := v_total_gems + COALESCE(v_split.gems_amount, 0);
      v_total_usd := v_total_usd + COALESCE(v_split_usd, 0);
      v_approved_split_ids := array_append(v_approved_split_ids, v_split.id);
      v_count := v_count + 1;

      v_items := v_items || jsonb_build_array(
        jsonb_build_object(
          'request_id', v_req_id,
          'split_id', v_split.id,
          'user_id', v_req.user_id,
          'user_name', v_req.user_name,
          'user_profile_id', v_req.user_profile_id,
          'gems_amount', v_split.gems_amount,
          'payout_usd', v_split_usd
        )
      );

      v_lines := v_lines || format(
        E'• Request #%s — %s (#%s): %s Gems ($%s)\n',
        v_req_id,
        v_req.user_name,
        COALESCE(v_req.user_profile_id::text, '—'),
        to_char(COALESCE(v_split.gems_amount, 0), 'FM999,999,999,999'),
        to_char(COALESCE(v_split_usd, 0), 'FM999,999,990.00')
      );
    END LOOP;

    -- Notify requesting user via System Message + Notification
    PERFORM public._deliver_withdrawal_system_message(
      v_actor,
      v_req.user_id,
      'Withdrawal Request Approved #' || v_req_id::text,
      format(
        E'Your withdrawal request #%s (%s Gems / $%s) has been approved and forwarded to Recharge Agent %s.\nhttps://getfamo.com/wallet',
        v_req_id,
        to_char(COALESCE(v_req.gems_requested, 0), 'FM999,999,999,999'),
        to_char(COALESCE(v_final_usd, 0), 'FM999,999,990.00'),
        COALESCE(v_agent.name, 'Agent')
      ),
      'withdrawal_approved',
      'withdrawal_approved'
    );
  END LOOP;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_pending_requests_for_agent');
  END IF;

  -- Exact Recharge Agent Coin compensation calculation
  IF v_total_usd < 1000 THEN
    v_bonus_pct := 5;
  ELSE
    SELECT t.bonus_percentage INTO v_bonus_pct
    FROM public.recharge_agent_discount_tiers t
    WHERE t.is_active = true
      AND v_total_usd >= t.min_purchase_usd
      AND (t.max_purchase_usd IS NULL OR v_total_usd <= t.max_purchase_usd)
    ORDER BY t.min_purchase_usd DESC
    LIMIT 1;
    v_bonus_pct := COALESCE(v_bonus_pct, 5);
  END IF;

  v_usd_per_coin := GREATEST(0.000001, COALESCE(public.get_usd_per_coin_from_packages(), 0.001));
  v_base_coins := CEIL(v_total_usd / v_usd_per_coin)::bigint;
  v_total_comp_coins := CEIL((v_total_usd / v_usd_per_coin) * (1 + v_bonus_pct / 100.0))::bigint;
  v_bonus_coins := GREATEST(0, v_total_comp_coins - v_base_coins);

  INSERT INTO public.recharge_agent_dispatch_manifests (
    recharge_agent_id, recharge_agent_user_id, request_ids, split_ids, items,
    requests_count, total_gems, total_usd, bonus_pct,
    base_coins, bonus_coins, total_compensation_coins, note, created_by
  )
  VALUES (
    v_agent.id, v_agent.user_id, v_approved_req_ids, v_approved_split_ids, v_items,
    v_count, v_total_gems, round(v_total_usd, 2), v_bonus_pct,
    v_base_coins, v_bonus_coins, v_total_comp_coins, v_clean_note, v_actor
  )
  RETURNING id INTO v_manifest_id;

  v_msg_body := format(
    E'Consolidated Payout Manifest #%s (%s request(s))\n\n%s\nTotal Payout Required: $%s (%s Gems)\nYour Coin Compensation: %s Base + %s Bonus (%s%%) = %s Coins\n%s\nOpen Withdrawals to submit payment proof:\nhttps://getfamo.com/recharge-agent/withdrawals',
    v_manifest_id,
    v_count,
    v_lines,
    to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
    to_char(v_total_gems, 'FM999,999,999,999'),
    to_char(v_base_coins, 'FM999,999,999,999'),
    to_char(v_bonus_coins, 'FM999,999,999,999'),
    v_bonus_pct,
    to_char(v_total_comp_coins, 'FM999,999,999,999'),
    CASE WHEN v_clean_note IS NOT NULL THEN 'Admin Note: ' || v_clean_note ELSE '' END
  );

  PERFORM public._deliver_withdrawal_system_message(
    v_actor,
    v_agent.user_id,
    'Payout Manifest #' || v_manifest_id::text || ' — $' || to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
    v_msg_body,
    'withdrawal_assigned_agent',
    'withdrawal_manifest'
  );

  RETURN jsonb_build_object(
    'success', true,
    'manifest_id', v_manifest_id,
    'requests_count', v_count,
    'total_gems', v_total_gems,
    'total_usd', round(v_total_usd, 2),
    'bonus_pct', v_bonus_pct,
    'base_coins', v_base_coins,
    'bonus_coins', v_bonus_coins,
    'total_compensation_coins', v_total_comp_coins,
    'items', v_items
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_dispatch_agent_withdrawal_manifest(bigint, bigint[], text) TO authenticated;

-- 4) Update admin_approve_cycle_withdrawal to deliver System Message + Coin compensation preview
CREATE OR REPLACE FUNCTION public.admin_approve_cycle_withdrawal(p_request_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_req record;
  v_final_usd numeric;
  v_agent record;
  v_agents_notified integer := 0;
  v_bonus_pct numeric := 5;
  v_usd_per_coin numeric;
  v_comp_coins bigint;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_admin_id IS NULL OR NOT (
    COALESCE(public.is_admin(v_admin_id), false)
    OR public.has_staff_permission(v_admin_id, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.lock_withdrawal_request(p_request_id);

  SELECT r.*, COALESCE(NULLIF(btrim(p.name), ''), 'User') AS user_name, p.profile_id AS user_profile_id
  INTO v_req
  FROM public.gem_withdrawal_requests r
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.id = p_request_id
  FOR UPDATE OF r;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_req.status);
  END IF;

  v_final_usd := COALESCE(v_req.payout_usd, famo_withdrawal_pricing.request_usd(p_request_id));

  UPDATE public.gem_withdrawal_requests
  SET status = 'approved',
      payout_usd = v_final_usd,
      processed_at = now(),
      processed_by = v_admin_id
  WHERE id = p_request_id;

  UPDATE public.gem_withdrawal_splits
  SET status = 'approved'
  WHERE request_id = p_request_id
    AND status = 'pending';

  v_usd_per_coin := GREATEST(0.000001, COALESCE(public.get_usd_per_coin_from_packages(), 0.001));

  FOR v_agent IN
    SELECT DISTINCT ra.id AS agent_id, ra.user_id, ra.name, s.gems_amount
    FROM public.gem_withdrawal_splits s
    JOIN public.recharge_agents ra ON ra.id = s.recharge_agent_id
    WHERE s.request_id = p_request_id
      AND s.payout_method = 'recharge_agent'
      AND s.recharge_agent_id IS NOT NULL
      AND ra.user_id IS NOT NULL
  LOOP
    v_bonus_pct := CASE WHEN COALESCE(v_final_usd, 0) < 1000 THEN 5 ELSE 10 END;
    v_comp_coins := CEIL((COALESCE(v_final_usd, 0) / v_usd_per_coin) * (1 + v_bonus_pct / 100.0))::bigint;

    PERFORM public._deliver_withdrawal_system_message(
      v_admin_id,
      v_agent.user_id,
      'Withdrawal Assigned #' || p_request_id::text || ' — $' || to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00'),
      format(
        E'Withdrawal Request #%s — %s (#%s)\nAmount: %s Gems ($%s)\nEstimated Coin Compensation (+%s%% bonus): %s Coins\n\nOpen Withdrawals to submit payment proof:\nhttps://getfamo.com/recharge-agent/withdrawals',
        p_request_id,
        v_req.user_name,
        COALESCE(v_req.user_profile_id::text, '—'),
        to_char(COALESCE(v_agent.gems_amount, 0), 'FM999,999,999,999'),
        to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00'),
        v_bonus_pct,
        to_char(v_comp_coins, 'FM999,999,999,999')
      ),
      'withdrawal_assigned_agent',
      'withdrawal_assigned_agent'
    );
    v_agents_notified := v_agents_notified + 1;
  END LOOP;

  IF v_req.user_id IS NOT NULL THEN
    PERFORM public._deliver_withdrawal_system_message(
      v_admin_id,
      v_req.user_id,
      'Withdrawal Request Approved #' || p_request_id::text,
      format(
        E'Your withdrawal request #%s ($%s) has been approved.\nhttps://getfamo.com/wallet',
        p_request_id,
        to_char(COALESCE(round(v_final_usd, 2), 0), 'FM999,999,990.00')
      ),
      'withdrawal_approved',
      'withdrawal_approved'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'status', 'approved',
    'payout_usd', v_final_usd,
    'agents_notified', v_agents_notified
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_approve_cycle_withdrawal(bigint) TO authenticated;

-- 5) Fix recharge_agent_submit_split_proof: sync agent_paid_status='submitted' & alert Admins/Managers
CREATE OR REPLACE FUNCTION public.recharge_agent_submit_split_proof(
  p_split_id bigint,
  p_proof_url text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agent record;
  v_split record;
  v_admin_uid uuid;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.lock_withdrawal_request((SELECT request_id FROM public.gem_withdrawal_splits WHERE id = p_split_id));

  IF p_proof_url IS NULL OR btrim(p_proof_url) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'proof_url_required');
  END IF;

  SELECT ra.id, ra.name INTO v_agent
  FROM public.recharge_agents ra
  WHERE ra.user_id = v_actor AND ra.is_active = true
  LIMIT 1;

  IF v_agent.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_active_agent');
  END IF;

  SELECT * INTO v_split
  FROM public.gem_withdrawal_splits
  WHERE id = p_split_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_found');
  END IF;

  IF v_split.recharge_agent_id IS DISTINCT FROM v_agent.id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_assigned_to_you');
  END IF;

  IF v_split.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'split_not_approved', 'status', v_split.status);
  END IF;

  UPDATE public.gem_withdrawal_splits
  SET status = 'proof_submitted',
      proof_url = p_proof_url,
      proof_note = COALESCE(p_note, ''),
      proof_submitted_at = now()
  WHERE id = p_split_id;

  -- Sync parent request so Admin Requests tab immediately shows Proof Submitted
  UPDATE public.gem_withdrawal_requests
  SET agent_paid_status = 'submitted'
  WHERE id = v_split.request_id;

  -- Alert all Admins & Staff with can_manage_withdrawals
  FOR v_admin_uid IN
    SELECT DISTINCT p.id
    FROM public.profiles p
    WHERE COALESCE(p.isadmin, false) = true
       OR p.admin_role IN ('admin', 'manager')
       OR p.staff_role IN ('super_admin', 'manager')
       OR public.has_staff_permission(p.id, 'can_manage_withdrawals')
  LOOP
    PERFORM public._deliver_withdrawal_system_message(
      v_actor,
      v_admin_uid,
      'Payment Proof Submitted — Request #' || v_split.request_id::text,
      format(
        E'Recharge Agent %s submitted payment proof for Request #%s (Split #%s).\nReview & finalize batch:\nhttps://getfamo.com/admin/withdrawals',
        COALESCE(v_agent.name, 'Agent'),
        v_split.request_id,
        p_split_id
      ),
      'withdrawal_proof_submitted',
      'withdrawal_proof_submitted'
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'split_id', p_split_id, 'status', 'proof_submitted');
END;
$function$;

GRANT EXECUTE ON FUNCTION public.recharge_agent_submit_split_proof(bigint, text, text) TO authenticated;

-- 6) Fix admin_finalize_recharge_agent_batch: allow Managers with can_manage_withdrawals & sync status
CREATE OR REPLACE FUNCTION public.admin_finalize_recharge_agent_batch(
  p_recharge_agent_id bigint,
  p_split_ids bigint[],
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_agent record;
  v_split record;
  v_req_id bigint;
  v_total_gems int := 0;
  v_total_usd numeric := 0;
  v_bonus_pct numeric := 0;
  v_usd_per_coin numeric;
  v_payout_coins int;
  v_batch_id bigint;
  v_count int := 0;
  v_affected_requests bigint[] := '{}';
  v_pending_count int;
BEGIN
  PERFORM famo_withdrawal_pricing.assert_live_session();

  IF v_admin_id IS NULL OR NOT (
    COALESCE(public.is_admin(v_admin_id), false)
    OR public.has_staff_permission(v_admin_id, 'can_manage_withdrawals')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id IN (
    SELECT r.user_id FROM public.gem_withdrawal_requests r
    JOIN public.gem_withdrawal_splits s ON s.request_id = r.id
    WHERE s.id = ANY(p_split_ids)
  ) ORDER BY id FOR UPDATE;

  FOR v_req_id IN
    SELECT DISTINCT request_id FROM public.gem_withdrawal_splits WHERE id = ANY(p_split_ids) ORDER BY request_id
  LOOP
    PERFORM famo_private.lock_withdrawal_request(v_req_id);
  END LOOP;

  IF p_split_ids IS NULL OR array_length(p_split_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_splits_selected');
  END IF;

  SELECT * INTO v_agent FROM public.recharge_agents WHERE id = p_recharge_agent_id AND is_active;
  IF v_agent IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agent_not_found');
  END IF;

  FOR v_split IN
    SELECT * FROM public.gem_withdrawal_splits WHERE id = ANY(p_split_ids) FOR UPDATE
  LOOP
    IF v_split.recharge_agent_id IS DISTINCT FROM p_recharge_agent_id THEN CONTINUE; END IF;
    IF v_split.status <> 'proof_submitted' THEN CONTINUE; END IF;
    v_total_gems := v_total_gems + v_split.gems_amount;
    v_total_usd := v_total_usd + famo_withdrawal_pricing.split_usd(v_split.id);
    v_count := v_count + 1;
    IF NOT (v_split.request_id = ANY(v_affected_requests)) THEN
      v_affected_requests := array_append(v_affected_requests, v_split.request_id);
    END IF;
  END LOOP;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_valid_splits');
  END IF;

  IF v_total_usd < 1000 THEN
    v_bonus_pct := 5;
  ELSE
    SELECT bonus_percentage INTO v_bonus_pct
    FROM public.recharge_agent_discount_tiers
    WHERE is_active = true AND v_total_usd >= min_purchase_usd
      AND (max_purchase_usd IS NULL OR v_total_usd <= max_purchase_usd)
    ORDER BY min_purchase_usd DESC LIMIT 1;
    v_bonus_pct := COALESCE(v_bonus_pct, 5);
  END IF;

  v_usd_per_coin := public.get_usd_per_coin_from_packages();
  v_payout_coins := CEIL((v_total_usd / v_usd_per_coin) * (1 + v_bonus_pct / 100.0));

  INSERT INTO public.recharge_agent_payout_batches (
    recharge_agent_id, recharge_agent_user_id, total_gems, total_usd,
    bonus_percentage, payout_coins, requests_count, status, note, created_by
  )
  VALUES (
    p_recharge_agent_id, v_agent.user_id, v_total_gems, v_total_usd,
    v_bonus_pct, v_payout_coins, v_count, 'finalized', p_note, v_admin_id
  )
  RETURNING id INTO v_batch_id;

  UPDATE public.gem_withdrawal_splits
  SET status = 'paid', payout_batch_id = v_batch_id, paid_at = now()
  WHERE id = ANY(p_split_ids) AND recharge_agent_id = p_recharge_agent_id
    AND status = 'proof_submitted';

  PERFORM public.ensure_wallet(v_agent.user_id);

  INSERT INTO public.recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)
  SELECT v_agent.user_id, p.profile_id, v_payout_coins,
    'Batch #' || v_batch_id || ' compensation (' || v_total_gems || ' gems, ' || v_bonus_pct || '% bonus)'
  FROM public.profiles p WHERE p.id = v_agent.user_id;

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_agent.user_id, 'recharge_agent_payout', v_payout_coins,
    'Batch #' || v_batch_id || ' payout (' || v_total_gems || ' gems, ' || v_bonus_pct || '% bonus)',
    jsonb_build_object('batch_id', v_batch_id, 'total_usd', v_total_usd, 'bonus_pct', v_bonus_pct)
  );

  FOREACH v_req_id IN ARRAY v_affected_requests
  LOOP
    SELECT count(*) INTO v_pending_count
    FROM public.gem_withdrawal_splits WHERE request_id = v_req_id AND status <> 'paid';
    IF v_pending_count = 0 THEN
      UPDATE public.gem_withdrawal_requests SET agent_paid_status = 'confirmed' WHERE id = v_req_id;
      PERFORM public.finalize_paid_withdrawal_request(v_req_id);
    END IF;
  END LOOP;

  PERFORM public._deliver_withdrawal_system_message(
    v_admin_id,
    v_agent.user_id,
    'Batch Finalized #' || v_batch_id::text || ' — +' || to_char(v_payout_coins, 'FM999,999,999,999') || ' Coins',
    format(
      E'Your payout batch #%s (%s split(s), $%s) has been finalized.\nCredited to your Recharge Agent balance: %s Coins (+%s%% bonus).\nhttps://getfamo.com/recharge-agent',
      v_batch_id,
      v_count,
      to_char(round(v_total_usd, 2), 'FM999,999,990.00'),
      to_char(v_payout_coins, 'FM999,999,999,999'),
      v_bonus_pct
    ),
    'withdrawal_assigned_agent',
    'withdrawal_batch_finalized'
  );

  RETURN jsonb_build_object(
    'success', true,
    'batch_id', v_batch_id,
    'splits_paid', v_count,
    'total_gems', v_total_gems,
    'total_usd', v_total_usd,
    'bonus_pct', v_bonus_pct,
    'payout_coins', v_payout_coins
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_finalize_recharge_agent_batch(bigint, bigint[], text) TO authenticated;

-- 7) RPC for Recharge Agents to read their received consolidated manifests
CREATE OR REPLACE FUNCTION public.get_my_recharge_agent_manifests()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC)
    FROM (
      SELECT *
      FROM public.recharge_agent_dispatch_manifests
      WHERE recharge_agent_user_id = v_uid
      ORDER BY created_at DESC
      LIMIT 20
    ) m
  ), '[]'::jsonb);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_recharge_agent_manifests() TO authenticated;

-- 8) Backfill existing test request #93 (and any others) where proof is already submitted
UPDATE public.gem_withdrawal_requests r
SET agent_paid_status = 'submitted'
WHERE r.status = 'approved'
  AND COALESCE(r.agent_paid_status, 'unpaid') = 'unpaid'
  AND EXISTS (
    SELECT 1 FROM public.gem_withdrawal_splits s
    WHERE s.request_id = r.id AND s.status = 'proof_submitted'
  );

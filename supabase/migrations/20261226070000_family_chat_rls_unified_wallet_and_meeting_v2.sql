-- Migration: Family Core v2 — Fix chat RLS, unified leader wallet commission sync,
-- rich gem wallet ledgers with source/opening balance, 48h recordings with weekly quota,
-- reliable image/file attachments & summaries, attendees vs stage presence, and invite blasts.
-- Date: 2026-12-26

-- ============================================================================
-- 1) FIX BUG #3: permission denied for table profiles on Family Chat
-- ============================================================================
CREATE OR REPLACE FUNCTION public._my_profile_id_bigint()
RETURNS bigint
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p.profile_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1;
$function$;

DROP POLICY IF EXISTS "select_agency_messages" ON public.agency_messages;
DROP POLICY IF EXISTS "insert_agency_messages" ON public.agency_messages;
DROP POLICY IF EXISTS "insert_agency_messages_for_members" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_insert" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_insert_for_members" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_insert_members" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_delete" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_update" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_update_delete" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_select" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_select_for_members" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_select_members" ON public.agency_messages;
DROP POLICY IF EXISTS "select_agency_messages_for_members" ON public.agency_messages;
DROP POLICY IF EXISTS "agency_messages_update_sender_or_admin" ON public.agency_messages;
DROP POLICY IF EXISTS "family_message_scope" ON public.agency_messages;
DROP POLICY IF EXISTS "family_message_read" ON public.agency_messages;
DROP POLICY IF EXISTS "family_message_send" ON public.agency_messages;
DROP POLICY IF EXISTS "family_message_delete_mark" ON public.agency_messages;

CREATE POLICY "family_message_read"
  ON public.agency_messages
  FOR SELECT
  TO authenticated
  USING (famo_private.chat_role(chat_id) IS NOT NULL);

CREATE POLICY "family_message_send"
  ON public.agency_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    famo_private.chat_role(chat_id) IS NOT NULL
    AND sender_profile_id = public._my_profile_id_bigint()
  );

CREATE POLICY "family_message_delete_mark"
  ON public.agency_messages
  FOR UPDATE
  TO authenticated
  USING (famo_private.chat_role(chat_id) IS NOT NULL)
  WITH CHECK (famo_private.chat_role(chat_id) IS NOT NULL);

-- ============================================================================
-- 2) FIX #4: Auto-credit leader commission into unified personal wallet
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_my_leader_commission_to_wallet()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_credit integer := 0;
  v_wallet_gems integer := 0;
  v_gems_on_hold integer := 0;
  v_cycle_start timestamptz := date_trunc('month', now());
  v_cycle_comm bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- Sync any newly earned commission lots (non-blocking for non-leaders)
  BEGIN
    PERFORM famo_withdrawal_pricing.sync_commission_sources(v_uid);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  -- Settle un-credited commission lots straight into unified wallets.gems
  BEGIN
    PERFORM 1
    FROM famo_withdrawal_pricing.commission_lots
    WHERE owner_id = v_uid AND (gems - reserved - spent) > 0
    FOR UPDATE;

    SELECT COALESCE(SUM(gems - reserved - spent), 0)::integer
    INTO v_credit
    FROM famo_withdrawal_pricing.commission_lots
    WHERE owner_id = v_uid AND (gems - reserved - spent) > 0;

    IF v_credit > 0 THEN
      UPDATE famo_withdrawal_pricing.commission_lots
      SET spent = gems - reserved
      WHERE owner_id = v_uid AND (gems - reserved - spent) > 0;

      PERFORM public.ensure_wallet(v_uid);
      UPDATE public.wallets
      SET gems = gems + v_credit,
          updated_at = now()
      WHERE user_id = v_uid;

      INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_uid,
        'family_leader_commission',
        0,
        v_credit,
        'Family cycle commission credited to wallet',
        jsonb_build_object('source_kind', 'family_commission', 'credited_gems', v_credit)
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_credit := 0;
  END;

  PERFORM public.ensure_wallet(v_uid);
  SELECT COALESCE(w.gems, 0), COALESCE(w.gems_on_hold, 0)
  INTO v_wallet_gems, v_gems_on_hold
  FROM public.wallets w
  WHERE w.user_id = v_uid;

  SELECT COALESCE(SUM(CASE WHEN e.gems_delta > 0 THEN e.gems_delta ELSE 0 END), 0)::bigint
  INTO v_cycle_comm
  FROM public.wallet_events e
  WHERE e.user_id = v_uid
    AND e.created_at >= v_cycle_start
    AND (
      lower(e.event_type) LIKE '%commission%'
      OR lower(COALESCE(e.meta->>'source_kind', '')) = 'family_commission'
    );

  RETURN jsonb_build_object(
    'success', true,
    'newly_credited_gems', COALESCE(v_credit, 0),
    'cycle_commission_gems', COALESCE(v_cycle_comm, 0),
    'personal_wallet_gems', GREATEST(0, v_wallet_gems - LEAST(v_wallet_gems, COALESCE(v_cycle_comm, 0)::integer)),
    'total_withdrawable_gems', v_wallet_gems,
    'gems_on_hold', v_gems_on_hold
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_my_leader_commission_to_wallet() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_my_leader_commission_to_wallet() TO authenticated;

-- ============================================================================
-- 3) FIX #2: Rich Member & Personal Gems Wallet Ledger (opening balance, day/hour, source/member name)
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
  v_wallet record;
  v_bd record;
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

  SELECT COALESCE(w.gems, 0) AS gems, COALESCE(w.gems_on_hold, 0) AS gems_on_hold
  INTO v_wallet
  FROM public.wallets w
  WHERE w.user_id = p_target_user_id;

  IF p_agency_id IS NOT NULL THEN
    SELECT * INTO v_bd
    FROM public.get_member_gems_breakdown(p_target_user_id, p_agency_id)
    LIMIT 1;
  END IF;

  SELECT COALESCE(SUM(e.gems_delta), 0)::bigint
  INTO v_delta_since_start
  FROM public.wallet_events e
  WHERE e.user_id = p_target_user_id
    AND e.gems_delta <> 0
    AND e.created_at >= v_cycle_start;

  v_opening_balance := GREATEST(0, COALESCE(v_wallet.gems, 0) - v_delta_since_start);

  SELECT
    COALESCE(SUM(CASE WHEN e.gems_delta > 0 THEN e.gems_delta ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN e.gems_delta < 0 THEN ABS(e.gems_delta) ELSE 0 END), 0)::bigint
  INTO v_cycle_in, v_cycle_out
  FROM public.wallet_events e
  WHERE e.user_id = p_target_user_id
    AND e.gems_delta <> 0
    AND e.created_at >= v_cycle_start
    AND e.created_at < v_cycle_end;

  SELECT
    COALESCE(SUM(CASE WHEN r.status = 'paid' THEN r.gems_requested ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN r.status IN ('pending', 'approved', 'processing') THEN r.gems_requested ELSE 0 END), 0)::bigint
  INTO v_total_withdrawn, v_pending_withdrawn
  FROM public.gem_withdrawal_requests r
  WHERE r.user_id = p_target_user_id;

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
    ORDER BY ev.created_at DESC, ev.id DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT
      e.id,
      e.event_type,
      e.gems_delta,
      e.coins_delta,
      e.description,
      e.created_at,
      CASE
        WHEN lower(e.event_type) LIKE '%commission%' OR lower(COALESCE(e.meta->>'source_kind', '')) = 'family_commission' THEN 'family_commission'
        WHEN lower(e.event_type) LIKE '%convert%' OR (e.gems_delta < 0 AND e.coins_delta > 0) THEN 'gems_to_coins'
        WHEN lower(e.event_type) LIKE '%withdraw%' OR lower(e.event_type) LIKE '%payout%' THEN 'withdrawal'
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
      cp.profile_id AS counterparty_profile_id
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
      AND e.gems_delta <> 0
      AND (NOT v_filter_by_cycle OR (e.created_at >= v_cycle_start AND e.created_at < v_cycle_end))
    ORDER BY e.created_at DESC, e.id DESC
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
      'current_gems', COALESCE(v_wallet.gems, 0),
      'gems_on_hold', COALESCE(v_wallet.gems_on_hold, 0),
      'gems_before_join', COALESCE(v_bd.gems_before_join, 0),
      'carried_over_gems', COALESCE(v_bd.carried_over_gems, 0),
      'gems_after_join', COALESCE(v_bd.gems_after_join, 0),
      'agent_share_gems', COALESCE(v_bd.agent_share_gems, 0),
      'withdrawable_gems', COALESCE(v_bd.withdrawable_gems, 0),
      'payout_usd', COALESCE(v_bd.payout_usd, 0),
      'total_withdrawn_gems', v_total_withdrawn,
      'pending_withdrawn_gems', v_pending_withdrawn
    ),
    'events', v_events,
    'withdrawals', v_withdrawals
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_family_member_gems_ledger(
  p_agency_id uuid,
  p_member_user_id uuid,
  p_cycle_month date DEFAULT NULL,
  p_limit integer DEFAULT 80
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner FROM public.agencies a WHERE a.id = p_agency_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  IF NOT (v_uid = v_owner OR v_uid = p_member_user_id OR COALESCE(public.is_admin(v_uid), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF NOT (p_member_user_id = v_owner OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_agency_id AND m.user_id = p_member_user_id AND m.left_at IS NULL
  )) THEN
    RETURN jsonb_build_object('success', false, 'error', 'member_not_in_family');
  END IF;

  RETURN famo_private.build_gems_ledger_payload(p_member_user_id, p_agency_id, p_cycle_month, p_limit);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_gems_wallet_ledger(
  p_cycle_month date DEFAULT NULL,
  p_limit integer DEFAULT 80
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  RETURN famo_private.build_gems_ledger_payload(v_uid, NULL, p_cycle_month, p_limit);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_family_member_gems_ledger(uuid, uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_family_member_gems_ledger(uuid, uuid, date, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_gems_wallet_ledger(date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_gems_wallet_ledger(date, integer) TO authenticated;

-- ============================================================================
-- 4) FIX #5: 48-Hour Saved Meeting Recordings + 60 Min/Week Free Quota + Coins Extra Hour
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'family-meeting-recordings',
  'family-meeting-recordings',
  false,
  157286400,
  ARRAY['video/webm', 'video/mp4', 'audio/webm']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "family_meeting_recordings_insert" ON storage.objects;
CREATE POLICY "family_meeting_recordings_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'family-meeting-recordings'
    AND (
      EXISTS (SELECT 1 FROM public.agencies a WHERE a.id::text = split_part(name, '/', 1) AND a.owner_user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id::text = split_part(name, '/', 1) AND m.user_id = auth.uid() AND m.left_at IS NULL)
    )
  );

DROP POLICY IF EXISTS "family_meeting_recordings_select" ON storage.objects;
CREATE POLICY "family_meeting_recordings_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'family-meeting-recordings'
    AND (
      EXISTS (SELECT 1 FROM public.agencies a WHERE a.id::text = split_part(name, '/', 1) AND a.owner_user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id::text = split_part(name, '/', 1) AND m.user_id = auth.uid() AND m.left_at IS NULL)
    )
  );

DROP POLICY IF EXISTS "family_meeting_recordings_delete" ON storage.objects;
CREATE POLICY "family_meeting_recordings_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'family-meeting-recordings'
    AND EXISTS (SELECT 1 FROM public.agencies a WHERE a.id::text = split_part(name, '/', 1) AND a.owner_user_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.family_meeting_saved_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  recorded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  size_bytes bigint NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '48 hours',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_meeting_saved_recordings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_saved_recordings_select" ON public.family_meeting_saved_recordings;
CREATE POLICY "family_meeting_saved_recordings_select"
  ON public.family_meeting_saved_recordings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = family_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = family_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
  );

CREATE TABLE IF NOT EXISTS public.family_recording_quota_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  purchased_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  extra_minutes integer NOT NULL DEFAULT 60,
  coins_spent integer NOT NULL DEFAULT 500,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_recording_quota_purchases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_recording_quota_purchases_select" ON public.family_recording_quota_purchases;
CREATE POLICY "family_recording_quota_purchases_select"
  ON public.family_recording_quota_purchases
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = family_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = family_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
  );

CREATE OR REPLACE FUNCTION public.get_family_recording_quota(p_family_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_week_start date := date_trunc('week', now())::date;
  v_free integer := 60;
  v_purchased integer := 0;
  v_used integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  SELECT COALESCE(SUM(extra_minutes), 0)::integer INTO v_purchased
  FROM public.family_recording_quota_purchases
  WHERE family_id = p_family_id AND week_start = v_week_start;

  SELECT COALESCE(CEIL(SUM(duration_seconds) / 60.0), 0)::integer INTO v_used
  FROM public.family_meeting_saved_recordings
  WHERE family_id = p_family_id AND created_at >= v_week_start::timestamptz;

  RETURN jsonb_build_object(
    'success', true,
    'week_start', v_week_start,
    'free_minutes', v_free,
    'purchased_minutes', v_purchased,
    'used_minutes', v_used,
    'remaining_minutes', GREATEST(0, (v_free + v_purchased) - v_used),
    'extra_hour_cost_coins', 500
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.purchase_family_recording_hour(p_family_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_week_start date := date_trunc('week', now())::date;
  v_cost integer := 500;
  v_coins integer := 0;
  v_can_mod boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_can_mod := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  IF NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  PERFORM public.ensure_wallet(v_uid);
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_coins, 0) < v_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_cost, 'available_coins', COALESCE(v_coins, 0));
  END IF;

  UPDATE public.wallets SET coins = coins - v_cost, updated_at = now() WHERE user_id = v_uid;

  INSERT INTO public.wallet_events(user_id, event_type, coins_delta, gems_delta, description, meta)
  VALUES (v_uid, 'family_recording_extra_hour', -v_cost, 0, 'Unlocked +60 min weekly Family recording quota', jsonb_build_object('family_id', p_family_id, 'week_start', v_week_start));

  INSERT INTO public.family_recording_quota_purchases(family_id, purchased_by, week_start, extra_minutes, coins_spent)
  VALUES (p_family_id, v_uid, v_week_start, 60, v_cost);

  RETURN public.get_family_recording_quota(p_family_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_family_meeting_recording(
  p_family_id uuid,
  p_meeting_id uuid,
  p_storage_path text,
  p_duration_seconds integer,
  p_size_bytes bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_can_mod boolean := false;
  v_row public.family_meeting_saved_recordings%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_can_mod := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  IF NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO public.family_meeting_saved_recordings(
    family_id, meeting_id, recorded_by, storage_path, duration_seconds, size_bytes, expires_at
  )
  VALUES (
    p_family_id, p_meeting_id, v_uid, p_storage_path, GREATEST(1, p_duration_seconds), GREATEST(0, COALESCE(p_size_bytes, 0)), now() + interval '48 hours'
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'recording', to_jsonb(v_row));
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_family_meeting_saved_recordings(
  p_family_id uuid,
  p_meeting_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'recordings', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC)
      FROM public.family_meeting_saved_recordings r
      WHERE r.family_id = p_family_id
        AND r.meeting_id = p_meeting_id
        AND r.expires_at > now()
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_family_recording_quota(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_family_recording_quota(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_family_recording_hour(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purchase_family_recording_hour(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.save_family_meeting_recording(uuid, uuid, text, integer, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_family_meeting_recording(uuid, uuid, text, integer, bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.list_family_meeting_saved_recordings(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_family_meeting_saved_recordings(uuid, uuid) TO authenticated;

-- ============================================================================
-- 5) FIX #6: Reliable Meeting Attachments (images + docs, live & post-meeting) + Summary/Key Points
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.family_meeting_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  uploader_name text NOT NULL DEFAULT 'Member',
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint NOT NULL DEFAULT 0,
  file_url text NOT NULL,
  storage_path text NOT NULL,
  is_image boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_meeting_attachments_meeting
  ON public.family_meeting_attachments (meeting_id, created_at DESC);

ALTER TABLE public.family_meeting_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_attachments_select" ON public.family_meeting_attachments;
CREATE POLICY "family_meeting_attachments_select"
  ON public.family_meeting_attachments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = family_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = family_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'family_meeting_attachments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_meeting_attachments;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.family_meeting_summaries (
  meeting_id uuid PRIMARY KEY,
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  summary_text text NOT NULL DEFAULT '',
  key_points text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.family_meeting_summaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_summaries_select" ON public.family_meeting_summaries;
CREATE POLICY "family_meeting_summaries_select"
  ON public.family_meeting_summaries
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = family_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = family_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
  );

DROP POLICY IF EXISTS "agency_attachments_meeting_files_insert" ON storage.objects;
CREATE POLICY "agency_attachments_meeting_files_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'agency_attachments'
    AND name LIKE 'meeting-files/%'
  );

CREATE OR REPLACE FUNCTION public.add_family_meeting_attachment(
  p_family_id uuid,
  p_meeting_id uuid,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_file_url text,
  p_storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_is_member boolean := false;
  v_can_mod boolean := false;
  v_ended boolean := false;
  v_name text;
  v_is_image boolean := false;
  v_row public.family_meeting_attachments%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner FROM public.agencies a WHERE a.id = p_family_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_is_member := EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL);
  v_can_mod := (v_uid = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
      AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
  );

  IF v_uid <> v_owner AND NOT v_is_member THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  SELECT (fm.ended_at IS NOT NULL) INTO v_ended
  FROM famo_private.family_meetings fm
  WHERE fm.id = p_meeting_id AND fm.family_id = p_family_id;

  IF COALESCE(v_ended, false) AND NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'moderator_required_post_meeting');
  END IF;

  SELECT COALESCE(NULLIF(trim(name), ''), 'Member') INTO v_name FROM public.profiles WHERE id = v_uid;
  v_is_image := lower(COALESCE(p_mime_type, '')) LIKE 'image/%'
    OR lower(COALESCE(p_file_name, '')) ~ '\.(jpg|jpeg|png|gif|webp|avif|bmp|heic|svg)$';

  INSERT INTO public.family_meeting_attachments(
    family_id, meeting_id, uploaded_by, uploader_name, file_name, mime_type, size_bytes, file_url, storage_path, is_image
  )
  VALUES (
    p_family_id, p_meeting_id, v_uid, COALESCE(v_name, 'Member'), left(trim(p_file_name), 180),
    COALESCE(NULLIF(trim(p_mime_type), ''), 'application/octet-stream'),
    GREATEST(0, COALESCE(p_size_bytes, 0)), p_file_url, p_storage_path, v_is_image
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'attachment', to_jsonb(v_row));
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_family_meeting_attachments(
  p_family_id uuid,
  p_meeting_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_can_mod boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  v_can_mod := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  RETURN jsonb_build_object(
    'success', true,
    'can_manage', v_can_mod,
    'attachments', COALESCE((
      SELECT jsonb_agg(to_jsonb(att) ORDER BY att.created_at DESC)
      FROM public.family_meeting_attachments att
      WHERE att.family_id = p_family_id AND att.meeting_id = p_meeting_id
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_family_meeting_attachment(
  p_family_id uuid,
  p_attachment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_can_mod boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_can_mod := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  DELETE FROM public.family_meeting_attachments
  WHERE id = p_attachment_id AND family_id = p_family_id
    AND (v_can_mod OR uploaded_by = v_uid);

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_family_meeting_summary(
  p_family_id uuid,
  p_meeting_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_can_edit boolean := false;
  v_row public.family_meeting_summaries%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  v_can_edit := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  SELECT * INTO v_row FROM public.family_meeting_summaries WHERE meeting_id = p_meeting_id AND family_id = p_family_id;

  RETURN jsonb_build_object(
    'success', true,
    'can_edit', v_can_edit,
    'summary_text', COALESCE(v_row.summary_text, ''),
    'key_points', COALESCE(v_row.key_points, ''),
    'updated_at', v_row.updated_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_family_meeting_summary(
  p_family_id uuid,
  p_meeting_id uuid,
  p_summary_text text,
  p_key_points text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_can_edit boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_can_edit := EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = p_family_id AND a.owner_user_id = v_uid)
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
        AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
    );

  IF NOT v_can_edit THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO public.family_meeting_summaries(meeting_id, family_id, summary_text, key_points, updated_by, updated_at)
  VALUES (p_meeting_id, p_family_id, left(COALESCE(p_summary_text, ''), 10000), left(COALESCE(p_key_points, ''), 10000), v_uid, now())
  ON CONFLICT (meeting_id) DO UPDATE SET
    summary_text = EXCLUDED.summary_text,
    key_points = EXCLUDED.key_points,
    updated_by = v_uid,
    updated_at = now();

  RETURN jsonb_build_object('success', true, 'updated_at', now());
END;
$function$;

REVOKE ALL ON FUNCTION public.add_family_meeting_attachment(uuid, uuid, text, text, bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_family_meeting_attachment(uuid, uuid, text, text, bigint, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.list_family_meeting_attachments(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_family_meeting_attachments(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_family_meeting_attachment(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_family_meeting_attachment(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_family_meeting_summary(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_family_meeting_summary(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.upsert_family_meeting_summary(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_family_meeting_summary(uuid, uuid, text, text) TO authenticated;

-- ============================================================================
-- 6) FIX #8, #9, #10, #11: Meeting Presence (Attendees vs Stage), Requests/Invites & Invite Blast
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.family_meeting_presence (
  meeting_id uuid NOT NULL,
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id bigint NULL,
  display_name text NOT NULL DEFAULT 'Member',
  avatar_url text NULL,
  role text NOT NULL DEFAULT 'member',
  on_stage boolean NOT NULL DEFAULT false,
  stage_requested boolean NOT NULL DEFAULT false,
  stage_invited boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, user_id)
);

ALTER TABLE public.family_meeting_presence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_presence_select" ON public.family_meeting_presence;
CREATE POLICY "family_meeting_presence_select"
  ON public.family_meeting_presence
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = family_id AND a.owner_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = family_id AND m.user_id = auth.uid() AND m.left_at IS NULL)
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'family_meeting_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_meeting_presence;
  END IF;
END $$;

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
      WHERE meeting_id = p_meeting_id AND user_id = v_uid AND stage_invited = true
    ) THEN
      INSERT INTO public.family_meeting_presence(
        meeting_id, family_id, user_id, profile_id, display_name, avatar_url, role, on_stage, stage_requested, stage_invited, last_seen_at
      )
      VALUES (
        p_meeting_id, p_family_id, v_uid, v_profile_id, COALESCE(v_name, 'Member'), v_avatar, v_role, true, false, false, now()
      )
      ON CONFLICT (meeting_id, user_id) DO UPDATE SET
        on_stage = true, stage_requested = false, stage_invited = false, last_seen_at = now();
      DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    END IF;
  ELSIF v_act = 'step_down' THEN
    UPDATE public.family_meeting_presence
    SET on_stage = false, stage_invited = false, stage_requested = false, last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = COALESCE(CASE WHEN v_can_mod THEN p_target_user_id ELSE v_uid END, v_uid);
  ELSIF v_act = 'request_stage' THEN
    UPDATE public.family_meeting_presence
    SET stage_requested = true, last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    INSERT INTO public.family_meeting_hands(meeting_id, family_id, user_id, raised_at)
    VALUES (p_meeting_id, p_family_id, v_uid, now())
    ON CONFLICT (meeting_id, user_id) DO UPDATE SET raised_at = now();
  ELSIF v_act = 'cancel_request' THEN
    UPDATE public.family_meeting_presence
    SET stage_requested = false, stage_invited = false, last_seen_at = now()
    WHERE meeting_id = p_meeting_id AND user_id = v_uid;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = v_uid;
  ELSIF v_act IN ('invite_stage', 'approve_stage') THEN
    IF NOT v_can_mod OR p_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    UPDATE public.family_meeting_presence
    SET stage_invited = true, stage_requested = false
    WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
    DELETE FROM public.family_meeting_hands WHERE meeting_id = p_meeting_id AND user_id = p_target_user_id;
  ELSIF v_act = 'decline_stage' THEN
    IF NOT v_can_mod OR p_target_user_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    UPDATE public.family_meeting_presence
    SET stage_requested = false, stage_invited = false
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

CREATE OR REPLACE FUNCTION public.send_family_meeting_invite_blast(
  p_family_id uuid,
  p_meeting_id uuid,
  p_meeting_title text DEFAULT NULL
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
  v_sender_profile_id bigint;
  v_chat_id uuid;
  v_link text := '/profile?space=family-meeting&meeting=' || p_meeting_id::text;
  v_text text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner FROM public.agencies a WHERE a.id = p_family_id;
  v_can_mod := (v_uid = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id AND m.user_id = v_uid AND m.left_at IS NULL
      AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
  );

  IF NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT p.profile_id INTO v_sender_profile_id FROM public.profiles p WHERE p.id = v_uid;
  SELECT c.id INTO v_chat_id FROM public.agency_chats c WHERE c.agency_id = p_family_id ORDER BY c.created_at, c.id LIMIT 1;

  v_text := 'Live Family Meeting Invite: ' || COALESCE(NULLIF(trim(p_meeting_title), ''), 'Family Meeting') || E'\n' || 'https://getfamo.com' || v_link;

  IF v_chat_id IS NOT NULL AND v_sender_profile_id IS NOT NULL THEN
    INSERT INTO public.agency_messages(chat_id, sender_profile_id, content_type, content)
    VALUES (v_chat_id, v_sender_profile_id, 'text', v_text);
  END IF;

  INSERT INTO public.notifications(user_id, actor_id, type, entity_type, message, is_read)
  SELECT m.user_id, v_uid, 'system_notice', 'family_meeting_invite', v_text, false
  FROM (
    SELECT user_id FROM public.agency_memberships WHERE agency_id = p_family_id AND left_at IS NULL
    UNION
    SELECT v_owner
  ) m
  WHERE m.user_id <> v_uid;

  RETURN jsonb_build_object('success', true, 'link', 'https://getfamo.com' || v_link);
END;
$function$;

REVOKE ALL ON FUNCTION public.family_meeting_presence_sync(uuid, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.family_meeting_presence_sync(uuid, uuid, text, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.send_family_meeting_invite_blast(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_family_meeting_invite_blast(uuid, uuid, text) TO authenticated;

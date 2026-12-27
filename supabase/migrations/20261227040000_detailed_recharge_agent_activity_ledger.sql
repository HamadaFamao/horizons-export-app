-- Migration: Detailed Recharge Agent Activity Ledger RPC
-- Returns rich source classification (direct_topup, payout_compensation, commission, regional_transfer,
-- deduction, client_transfer, escrow_release), client profile metadata for outgoing transfers,
-- and payout batch/request details for withdrawal compensation entries.
-- Date: 2026-12-27

DROP FUNCTION IF EXISTS public.get_recharge_agent_activity(integer);

CREATE OR REPLACE FUNCTION public.get_recharge_agent_activity(p_limit integer DEFAULT 50)
RETURNS TABLE(
  type text,
  amount bigint,
  note text,
  created_at timestamp with time zone,
  record_id bigint,
  sub_type text,
  client_user_id uuid,
  client_profile_id bigint,
  client_name text,
  client_avatar_url text,
  batch_id bigint,
  request_ids bigint[],
  payout_usd numeric,
  bonus_pct numeric,
  total_gems bigint
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
    WHERE t.agent_user_id = auth.uid()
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
      AND b.recharge_agent_user_id = auth.uid()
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
    WHERE tr.agent_user_id = auth.uid()
  )
  SELECT * FROM (
    SELECT * FROM topup_enriched
    UNION ALL
    SELECT * FROM transfer_enriched
  ) all_movements
  ORDER BY created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
$function$;

GRANT EXECUTE ON FUNCTION public.get_recharge_agent_activity(integer) TO authenticated;

-- ============================================================================
-- Migration: 20261111231000_phase2_settings_privacy_blocks_inbox.sql
-- Project:   wymywyrdahtahkfxxkkt (Shared by Singles App & Famo Live)
-- Target:    PostgreSQL 17.6
--
-- PURPOSE (Phase 2 Settings, Privacy, User Blocking, Account Deletion & Inbox):
--   1. Add missing composite B-tree indexes on `public.messages`,
--      `public.threads`, and `public.blocks` to eliminate sequential scans in
--      inbox/chat pagination and bidirectional block lookups.
--   2. Harden `public.blocks` privileges & RLS policies (`authenticated` can
--      cleanly SELECT/INSERT/DELETE own block rows; `PUBLIC`/`anon` revoked),
--      and add `RESTRICTIVE` insert guards on `public.messages` and
--      `public.threads` so blocked user pairs cannot create threads or send
--      messages even via raw PostgREST calls.
--   3. Deploy Phase 2 `SECURITY DEFINER` (`SET search_path = public`) RPCs
--      locked strictly to `authenticated`, `service_role`, and `postgres`:
--        a) `public.update_my_user_settings(p_patch jsonb)`
--        b) `public.toggle_user_block(p_target_user_id uuid)`
--        c) `public.delete_my_account(p_reason text)`
--        d) `public.get_user_threads_with_details(p_limit int, p_offset int, p_user_id uuid)`
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. PERFORMANCE INDEXES FOR INBOX, CHAT PAGINATION & BLOCK CHECKS
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_messages_thread_created_at_desc
  ON public.messages (thread_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_threads_user_a_created_at_desc
  ON public.threads (user_a, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_threads_user_b_created_at_desc
  ON public.threads (user_b, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked
  ON public.blocks (blocked);


-- ============================================================================
-- 2. `public.blocks` PRIVILEGES, RLS POLICIES & MESSAGING BLOCK ENFORCEMENT
-- ============================================================================
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.blocks FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.blocks FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE public.blocks TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.blocks TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON TABLE public.blocks TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin') THEN
    GRANT ALL ON TABLE public.blocks TO supabase_admin;
  END IF;

  IF to_regclass('public.blocks_id_seq') IS NOT NULL THEN
    REVOKE ALL ON SEQUENCE public.blocks_id_seq FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON SEQUENCE public.blocks_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
      GRANT USAGE, SELECT ON SEQUENCE public.blocks_id_seq TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
      GRANT ALL ON SEQUENCE public.blocks_id_seq TO service_role;
    END IF;
  END IF;
END
$$;

-- Remove redundant `{public}` policies on `blocks` while guaranteeing clean `authenticated` policies
DROP POLICY IF EXISTS "Users can create their own blocks" ON public.blocks;
DROP POLICY IF EXISTS "Users can delete their own blocks" ON public.blocks;
DROP POLICY IF EXISTS "Users can view their own blocks" ON public.blocks;

DROP POLICY IF EXISTS "Users can view blocks involving them" ON public.blocks;
CREATE POLICY "Users can view blocks involving them"
  ON public.blocks
  FOR SELECT
  TO authenticated
  USING ((auth.uid() = blocker) OR (auth.uid() = blocked));

DROP POLICY IF EXISTS "Users can insert own blocks" ON public.blocks;
CREATE POLICY "Users can insert own blocks"
  ON public.blocks
  FOR INSERT
  TO authenticated
  WITH CHECK ((auth.uid() = blocker) AND (blocker <> blocked));

DROP POLICY IF EXISTS "Users can delete own blocks" ON public.blocks;
CREATE POLICY "Users can delete own blocks"
  ON public.blocks
  FOR DELETE
  TO authenticated
  USING (auth.uid() = blocker);

-- Database-level UGC block enforcement on direct messages & new threads (`authenticated` only)
DROP POLICY IF EXISTS "messages_block_guard_insert" ON public.messages;
CREATE POLICY "messages_block_guard_insert"
  ON public.messages
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1
      FROM public.threads t
      JOIN public.blocks b
        ON (
          (b.blocker = t.user_a AND b.blocked = t.user_b)
          OR (b.blocker = t.user_b AND b.blocked = t.user_a)
        )
      WHERE t.id = messages.thread_id
    )
  );

DROP POLICY IF EXISTS "threads_block_guard_insert" ON public.threads;
CREATE POLICY "threads_block_guard_insert"
  ON public.threads
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1
      FROM public.blocks b
      WHERE (b.blocker = threads.user_a AND b.blocked = threads.user_b)
         OR (b.blocker = threads.user_b AND b.blocked = threads.user_a)
    )
  );


-- ============================================================================
-- 3A. RPC: `public.update_my_user_settings(p_patch jsonb)`
--     Atomically merges `p_patch` into `public.profiles.settings` for `auth.uid()`
--     without wiping sibling keys (`language`, `privacy`, `notifications`, etc.)
--     or nested sub-keys inside object sections, updates `updated_at = now()`,
--     and returns the merged `settings` JSONB.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.update_my_user_settings(
  p_patch jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_patch jsonb := COALESCE(p_patch, '{}'::jsonb);
  v_current jsonb;
  v_merged jsonb;
  v_key text;
  v_val jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(v_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_settings_patch' USING ERRCODE = '22023';
  END IF;

  IF octet_length(v_patch::text) > 16384 THEN
    RAISE EXCEPTION 'settings_patch_too_large' USING ERRCODE = '22023';
  END IF;

  SELECT CASE
           WHEN jsonb_typeof(p.settings) = 'object' THEN p.settings
           ELSE '{}'::jsonb
         END
    INTO v_current
  FROM public.profiles p
  WHERE p.id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Preserve top-level sibling keys AND merge 1-level nested JSON objects
  -- (`privacy`, `notifications`, etc.) when both existing and patch values are objects.
  v_merged := v_current || v_patch;
  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(v_patch)
  LOOP
    IF jsonb_typeof(v_current -> v_key) = 'object' AND jsonb_typeof(v_val) = 'object' THEN
      v_merged := jsonb_set(v_merged, ARRAY[v_key], (v_current -> v_key) || v_val, true);
    END IF;
  END LOOP;

  UPDATE public.profiles p
     SET settings = v_merged,
         updated_at = now()
   WHERE p.id = v_uid;

  RETURN v_merged;
END;
$$;


-- ============================================================================
-- 3B. RPC: `public.toggle_user_block(p_target_user_id uuid)`
--     Atomically toggles a `(blocker = auth.uid(), blocked = p_target_user_id)`
--     row in `public.blocks` and returns `{"blocked": bool, "target_user_id": uuid}`.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.toggle_user_block(
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_blocked boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'invalid_target_user' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent toggles for the same (blocker, blocked) pair
  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':' || p_target_user_id::text, 721)
  );

  DELETE FROM public.blocks b
   WHERE b.blocker = v_uid
     AND b.blocked = p_target_user_id;

  IF FOUND THEN
    v_blocked := false;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_target_user_id) THEN
      RAISE EXCEPTION 'target_user_not_found' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.blocks (blocker, blocked)
    VALUES (v_uid, p_target_user_id)
    ON CONFLICT (blocker, blocked) DO NOTHING;

    v_blocked := true;
  END IF;

  RETURN jsonb_build_object(
    'blocked', v_blocked,
    'target_user_id', p_target_user_id
  );
END;
$$;


-- ============================================================================
-- 3C. RPC: `public.delete_my_account(p_reason text DEFAULT NULL)`
--     Safely validates pending financial/leadership invariants, nullifies
--     nullable audit/history FK references, deletes blocking non-nullable child
--     rows in leaf-to-root dependency order, deletes `public.profiles` and
--     `auth.users` for `auth.uid()`, writes a non-FK `audit_log` entry, and
--     returns `{"deleted": true}`.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_my_account(
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile RECORD;
  v_has_profile boolean := false;
  v_pending_reasons text[];
  v_fk RECORD;
  v_clean_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 500);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text, 729));

  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_uid FOR UPDATE) THEN
    RAISE EXCEPTION 'account_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.id, p.profile_id, p.name
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = v_uid
   FOR UPDATE;
  v_has_profile := FOUND;

  -- 1. Enforce active financial / game settlement guards before deleting anything
  IF to_regprocedure('famo_private.account_pending_finance(uuid[])') IS NOT NULL THEN
    v_pending_reasons := famo_private.account_pending_finance(ARRAY[v_uid]);
    IF cardinality(v_pending_reasons) > 0 THEN
      RAISE EXCEPTION 'Cannot delete account while financial transactions or game sessions are pending (%).',
        array_to_string(v_pending_reasons, ', ')
        USING ERRCODE = '55000';
    END IF;
  END IF;

  -- 2. Block deletion if caller owns an agency that still has other active members
  IF EXISTS (
    SELECT 1
    FROM public.agencies a
    JOIN public.agency_memberships am ON am.agency_id = a.id
    WHERE a.owner_user_id = v_uid
      AND am.user_id <> v_uid
      AND am.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Please transfer agency leadership or remove active members before deleting your account.'
      USING ERRCODE = '55000';
  END IF;

  -- 3. Check immutable PK settlement ledger if present
  IF to_regclass('famo_private.live_pk_team_gifts') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM famo_private.live_pk_team_gifts g
      WHERE g.sender_id = v_uid OR g.recipient_id = v_uid
    ) THEN
      RAISE EXCEPTION 'Account has immutable team PK settlement ledger entries; please contact support for archival deletion.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  -- 4. Nullify 2nd-level nullable FKs referencing parent rows owned by `v_uid`
  UPDATE public.global_messages gm
     SET room_id = NULL
   WHERE gm.room_id IN (SELECT lr.id FROM public.live_rooms lr WHERE lr.owner_user_id = v_uid);

  IF to_regclass('famo_private.broadcasts') IS NOT NULL THEN
    UPDATE public.global_messages gm
       SET broadcast_id = NULL
     WHERE gm.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    UPDATE public.sent_gifts sg
       SET broadcast_id = NULL
     WHERE sg.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
  END IF;

  IF to_regclass('famo_private.broadcast_channels') IS NOT NULL THEN
    UPDATE public.sent_gifts sg
       SET channel_id = NULL
     WHERE sg.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);
  END IF;

  UPDATE public.cycle_state_changes csc
     SET cycle_id = NULL
   WHERE csc.cycle_id IN (SELECT awc.id FROM public.agency_withdrawal_cycles awc WHERE awc.agency_user_id = v_uid OR awc.opened_by = v_uid);

  UPDATE public.gem_withdrawal_requests gwr
     SET cycle_id = NULL
   WHERE gwr.cycle_id IN (SELECT awc.id FROM public.agency_withdrawal_cycles awc WHERE awc.agency_user_id = v_uid OR awc.opened_by = v_uid);

  UPDATE public.gem_withdrawal_requests gwr
     SET payout_batch_id = NULL
   WHERE gwr.payout_batch_id IN (
     SELECT pb.id
     FROM public.recharge_agent_payout_batches pb
     JOIN public.recharge_agents ra ON ra.id = pb.recharge_agent_id
     WHERE ra.user_id = v_uid
   );

  UPDATE public.gem_withdrawal_splits gws
     SET payout_batch_id = NULL
   WHERE gws.payout_batch_id IN (
     SELECT pb.id
     FROM public.recharge_agent_payout_batches pb
     JOIN public.recharge_agents ra ON ra.id = pb.recharge_agent_id
     WHERE ra.user_id = v_uid
   );

  UPDATE public.gem_withdrawal_requests gwr
     SET recharge_agent_id = NULL
   WHERE gwr.recharge_agent_id IN (SELECT ra.id FROM public.recharge_agents ra WHERE ra.user_id = v_uid);

  UPDATE public.gem_withdrawal_splits gws
     SET recharge_agent_id = NULL
   WHERE gws.recharge_agent_id IN (SELECT ra.id FROM public.recharge_agents ra WHERE ra.user_id = v_uid);

  -- 5. Dynamically nullify ALL nullable (`attnotnull = false`) `NO ACTION` / `RESTRICT`
  --    single-column FKs referencing `public.profiles(id)` or `auth.users(id)`
  FOR v_fk IN
    SELECT DISTINCT
           n.nspname AS child_schema,
           cl.relname AS child_table,
           a.attname AS child_col
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class cl ON cl.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = cl.oid AND a.attnum = c.conkey[1]
    JOIN pg_catalog.pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
    WHERE c.contype = 'f'
      AND c.confdeltype IN ('a', 'r')
      AND array_length(c.conkey, 1) = 1
      AND NOT a.attnotnull
      AND c.confrelid IN ('public.profiles'::regclass, 'auth.users'::regclass)
      AND fa.attname = 'id'
      AND n.nspname NOT IN ('famo_competitions', 'famo_gift_acceptance', 'famo_withdrawal_pricing')
  LOOP
    EXECUTE format(
      'UPDATE %I.%I SET %I = NULL WHERE %I = $1',
      v_fk.child_schema,
      v_fk.child_table,
      v_fk.child_col,
      v_fk.child_col
    ) USING v_uid;
  END LOOP;

  IF v_has_profile AND v_profile.profile_id IS NOT NULL THEN
    FOR v_fk IN
      SELECT DISTINCT
             n.nspname AS child_schema,
             cl.relname AS child_table,
             a.attname AS child_col
      FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_class cl ON cl.oid = c.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = cl.relnamespace
      JOIN pg_catalog.pg_attribute a ON a.attrelid = cl.oid AND a.attnum = c.conkey[1]
      JOIN pg_catalog.pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
      WHERE c.contype = 'f'
        AND c.confdeltype IN ('a', 'r')
        AND array_length(c.conkey, 1) = 1
        AND NOT a.attnotnull
        AND c.confrelid = 'public.profiles'::regclass
        AND fa.attname = 'profile_id'
    LOOP
      EXECUTE format(
        'UPDATE %I.%I SET %I = NULL WHERE %I = $1',
        v_fk.child_schema,
        v_fk.child_table,
        v_fk.child_col,
        v_fk.child_col
      ) USING v_profile.profile_id;
    END LOOP;
  END IF;

  -- 6. Clean up leaf-to-root multi-level `NO ACTION` rows in `famo_private` & `premium_id_private`
  IF to_regclass('famo_private.pk_gift_applications') IS NOT NULL THEN
    DELETE FROM famo_private.pk_gift_applications pga
     WHERE pga.sent_gift_id IN (SELECT sg.id FROM public.sent_gifts sg WHERE sg.sender_id = v_uid OR sg.recipient_id = v_uid)
        OR pga.room_gift_event_id IN (
          SELECT ge.id FROM public.live_room_gift_events ge
          WHERE ge.room_id IN (SELECT lr.id FROM public.live_rooms lr WHERE lr.owner_user_id = v_uid)
        )
        OR pga.pk_session_id IN (
          SELECT pks.id FROM public.live_room_pk_sessions pks
          WHERE pks.room_id IN (SELECT lr.id FROM public.live_rooms lr WHERE lr.owner_user_id = v_uid)
        );
  END IF;

  IF to_regclass('famo_private.broadcasts') IS NOT NULL THEN
    DELETE FROM famo_private.broadcast_gift_events bge
     WHERE bge.sender_id = v_uid
        OR bge.recipient_id = v_uid
        OR bge.sent_gift_id IN (SELECT sg.id FROM public.sent_gifts sg WHERE sg.sender_id = v_uid OR sg.recipient_id = v_uid)
        OR bge.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR bge.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    DELETE FROM famo_private.live_pk_gifts lpg
     WHERE lpg.sender_id = v_uid
        OR lpg.sent_gift_id IN (SELECT sg.id FROM public.sent_gifts sg WHERE sg.sender_id = v_uid OR sg.recipient_id = v_uid)
        OR lpg.pk_id IN (
          SELECT s.pk_id FROM famo_private.live_pk_sides s
          WHERE s.host_id = v_uid
             OR s.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        )
        OR lpg.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);

    DELETE FROM famo_private.broadcast_chat_reactions bcr
     WHERE bcr.user_id = v_uid
        OR bcr.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR bcr.message_id IN (SELECT m.id FROM famo_private.broadcast_chat m WHERE m.sender_id = v_uid);

    UPDATE famo_private.broadcast_chat bc
       SET reply_to = NULL
     WHERE bc.reply_to IN (
       SELECT m.id FROM famo_private.broadcast_chat m
       WHERE m.sender_id = v_uid
          OR m.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
     );

    DELETE FROM famo_private.broadcast_chat m
     WHERE m.sender_id = v_uid
        OR m.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.live_invitation_deliveries lid
     WHERE lid.sender_id = v_uid
        OR lid.recipient_id = v_uid
        OR lid.batch_id IN (SELECT lib.id FROM famo_private.live_invitation_batches lib WHERE lib.sender_id = v_uid)
        OR lid.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lid.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    DELETE FROM famo_private.live_invitation_batches lib
     WHERE lib.sender_id = v_uid
        OR lib.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.pk_shared_operations pso
     WHERE pso.export_id IN (
       SELECT pss.export_id FROM famo_private.pk_shared_sources pss
       WHERE pss.host_id = v_uid
          OR pss.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
     );

    DELETE FROM famo_private.pk_shared_observers psob WHERE psob.actor_id = v_uid;

    DELETE FROM famo_private.pk_shared_sources pss
     WHERE pss.host_id = v_uid
        OR pss.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    UPDATE famo_private.pk_shared_exports pse
       SET diagnostic_authority_id = NULL
     WHERE pse.diagnostic_authority_id IN (
       SELECT pda.id FROM famo_private.pk_shared_diagnostic_authority pda WHERE pda.observer_actor_id = v_uid
     );

    DELETE FROM famo_private.pk_shared_diagnostic_authority pda WHERE pda.observer_actor_id = v_uid;

    DELETE FROM famo_private.live_pk_observers lpo
     WHERE lpo.actor_id = v_uid
        OR lpo.primary_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lpo.target_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lpo.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid)
        OR lpo.export_id IN (
          SELECT lpe.id FROM famo_private.live_pk_exports lpe
          WHERE lpe.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
             OR lpe.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid)
        );

    DELETE FROM famo_private.live_pk_exports lpe
     WHERE lpe.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lpe.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);

    DELETE FROM famo_private.live_pk_queue lpq
     WHERE lpq.host_id = v_uid
        OR lpq.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.live_pk_reservations lpr
     WHERE lpr.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lpr.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);

    DELETE FROM famo_private.live_pk_sides lps
     WHERE lps.host_id = v_uid
        OR lps.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR lps.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);

    DELETE FROM famo_private.live_pk_gathering_sessions g WHERE g.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_media_owners m WHERE m.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_media_preparations mp WHERE mp.actor_id = v_uid OR mp.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_recovery_budgets rb WHERE rb.actor_id = v_uid OR rb.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_source_progress sp WHERE sp.host_id = v_uid OR sp.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_departures td WHERE td.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_random_history trh WHERE trh.host_id = v_uid OR trh.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_replays tr WHERE tr.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_runtime trt WHERE trt.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    UPDATE famo_private.live_pk_team_slots ts SET broadcast_id = NULL WHERE ts.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.live_pk_team_slots ts WHERE ts.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_start_claims tsc WHERE tsc.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_team_successors tsu WHERE tsu.pk_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid) OR tsu.successor_id IN (SELECT ps.id FROM famo_private.live_pk_sessions ps WHERE ps.invited_by = v_uid);
    DELETE FROM famo_private.live_pk_commands lpc WHERE lpc.actor_id = v_uid;
    DELETE FROM famo_private.live_pk_preferences lpp WHERE lpp.host_id = v_uid;

    DELETE FROM famo_private.live_pk_sessions ps
     WHERE ps.invited_by = v_uid
       AND NOT EXISTS (SELECT 1 FROM famo_private.live_pk_team_battles b WHERE b.pk_id = ps.id);

    UPDATE famo_private.broadcast_preview_leases bpl
       SET retirement_job = NULL,
           source_broadcast_id = CASE
             WHEN bpl.source_broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid) THEN NULL
             ELSE bpl.source_broadcast_id
           END
     WHERE bpl.actor_id = v_uid
        OR bpl.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR bpl.source_broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR bpl.retirement_job IN (
          SELECT bmj.id FROM famo_private.broadcast_media_jobs bmj
          WHERE bmj.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        );

    DELETE FROM famo_private.broadcast_preview_leases bpl
     WHERE bpl.actor_id = v_uid
        OR bpl.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.broadcast_media_jobs bmj
     WHERE bmj.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    UPDATE famo_private.broadcast_context_operations bco
       SET destination_id = CASE WHEN bco.destination_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid) THEN NULL ELSE bco.destination_id END,
           source_id = CASE WHEN bco.source_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid) THEN NULL ELSE bco.source_id END
     WHERE bco.destination_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid)
        OR bco.source_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.broadcast_context_operations bco WHERE bco.actor_id = v_uid;

    UPDATE famo_private.broadcast_contexts bcx
       SET broadcast_id = NULL
     WHERE bcx.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.broadcast_contexts bcx WHERE bcx.actor_id = v_uid;

    DELETE FROM famo_private.broadcast_access ba WHERE ba.user_id = v_uid OR ba.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_bans bb WHERE bb.user_id = v_uid OR bb.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_beta_accounts bba WHERE bba.actor_id = v_uid;

    UPDATE famo_private.broadcast_channel_audit bca
       SET session_id = NULL
     WHERE bca.session_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.broadcast_channel_audit bca
     WHERE bca.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    UPDATE famo_private.broadcast_channel_bans bcb
       SET session_id = NULL
     WHERE bcb.session_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    DELETE FROM famo_private.broadcast_channel_bans bcb
     WHERE bcb.actor_id = v_uid
        OR bcb.user_id = v_uid
        OR bcb.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    DELETE FROM famo_private.broadcast_channel_favorites bcf
     WHERE bcf.user_id = v_uid
        OR bcf.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    DELETE FROM famo_private.broadcast_channel_follows bcfl
     WHERE bcfl.user_id = v_uid
        OR bcfl.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);

    DELETE FROM famo_private.broadcast_emoji_events bee WHERE bee.user_id = v_uid OR bee.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_guest_requests bgr WHERE bgr.user_id = v_uid OR bgr.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_members bm WHERE bm.user_id = v_uid OR bm.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_moderator_defaults bmd WHERE bmd.user_id = v_uid OR bmd.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_presence bp WHERE bp.user_id = v_uid OR bp.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM famo_private.broadcast_qa_accounts bqa WHERE bqa.user_id = v_uid;
    DELETE FROM famo_private.broadcast_social_audit bsa WHERE bsa.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);
    DELETE FROM public.broadcast_signals bs WHERE bs.broadcast_id IN (SELECT b.id FROM famo_private.broadcasts b WHERE b.host_id = v_uid);

    UPDATE famo_private.broadcasts b
       SET channel_id = NULL
     WHERE b.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid)
       AND b.host_id <> v_uid;

    DELETE FROM famo_private.broadcasts b WHERE b.host_id = v_uid;
    DELETE FROM public.broadcast_channel_signals bcs WHERE bcs.channel_id IN (SELECT bc.id FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid);
    DELETE FROM famo_private.broadcast_channels bc WHERE bc.owner_id = v_uid;

    DELETE FROM famo_private.collaboration_invitations ci
     WHERE ci.recipient_id = v_uid
        OR ci.session_id IN (SELECT cs.id FROM famo_private.collaboration_sessions cs WHERE cs.host_id = v_uid);
    DELETE FROM famo_private.collaboration_media_jobs cmj
     WHERE cmj.session_id IN (SELECT cs.id FROM famo_private.collaboration_sessions cs WHERE cs.host_id = v_uid);
    DELETE FROM famo_private.collaboration_members cm
     WHERE cm.user_id = v_uid
        OR cm.session_id IN (SELECT cs.id FROM famo_private.collaboration_sessions cs WHERE cs.host_id = v_uid);
    DELETE FROM famo_private.collaboration_limits cl WHERE cl.actor = v_uid;
    DELETE FROM famo_private.collaboration_sessions cs WHERE cs.host_id = v_uid;
    DELETE FROM famo_private.creator_profiles cp WHERE cp.user_id = v_uid;
  END IF;

  IF to_regclass('premium_id_private.offers') IS NOT NULL THEN
    UPDATE premium_id_private.auction_bids ab
       SET offer_id = NULL
     WHERE ab.offer_id IN (SELECT o.id FROM premium_id_private.offers o WHERE o.user_id = v_uid OR o.issuer = v_uid);
    DELETE FROM premium_id_private.auction_bids ab WHERE ab.user_id = v_uid;
    DELETE FROM premium_id_private.leases l WHERE l.user_id = v_uid;
    DELETE FROM premium_id_private.offers o WHERE o.user_id = v_uid OR o.issuer = v_uid;
    DELETE FROM premium_id_private.receipts r WHERE r.actor = v_uid;
  END IF;

  -- 7. Clean up public-schema non-nullable `NO ACTION` / `RESTRICT` children
  DELETE FROM public.agency_invites ai
   WHERE ai.invited_by = v_uid
      OR ai.invited_user_id = v_uid
      OR ai.agency_id IN (SELECT a.id FROM public.agencies a WHERE a.owner_user_id = v_uid);

  DELETE FROM public.agencies a WHERE a.owner_user_id = v_uid;
  DELETE FROM public.recharge_agent_payout_batches pb
   WHERE pb.recharge_agent_id IN (SELECT ra.id FROM public.recharge_agents ra WHERE ra.user_id = v_uid);
  DELETE FROM public.recharge_package_purchases rpp WHERE rpp.agent_user_id = v_uid;
  DELETE FROM public.recharge_agents ra WHERE ra.user_id = v_uid;

  -- Dynamic sweep of any remaining direct non-nullable `NO ACTION` FKs referencing `profiles(id)` / `auth.users(id)`
  FOR v_fk IN
    SELECT DISTINCT
           n.nspname AS child_schema,
           cl.relname AS child_table,
           a.attname AS child_col
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class cl ON cl.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = cl.oid AND a.attnum = c.conkey[1]
    JOIN pg_catalog.pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
    WHERE c.contype = 'f'
      AND c.confdeltype IN ('a', 'r')
      AND array_length(c.conkey, 1) = 1
      AND a.attnotnull
      AND c.confrelid IN ('public.profiles'::regclass, 'auth.users'::regclass)
      AND fa.attname = 'id'
      AND n.nspname NOT IN ('famo_competitions', 'famo_gift_acceptance', 'famo_withdrawal_pricing')
  LOOP
    EXECUTE format(
      'DELETE FROM %I.%I WHERE %I = $1',
      v_fk.child_schema,
      v_fk.child_table,
      v_fk.child_col
    ) USING v_uid;
  END LOOP;

  -- 8. Delete photos, profile, and GoTrue `auth.users` row
  DELETE FROM public.photos ph WHERE ph.user_id = v_uid;
  DELETE FROM public.profiles p WHERE p.id = v_uid;
  DELETE FROM auth.users u WHERE u.id = v_uid;

  -- 9. Record permanent self-deletion in `public.audit_log` (`changed_by = NULL` because profile is now gone)
  IF to_regclass('public.audit_log') IS NOT NULL THEN
    INSERT INTO public.audit_log (
      entity_type,
      entity_id,
      action,
      old_value,
      new_value,
      changed_by,
      changed_at,
      reason
    ) VALUES (
      'account',
      v_uid::text,
      'SELF_DELETE_ACCOUNT',
      jsonb_build_object(
        'user_id', v_uid,
        'profile_id', CASE WHEN v_has_profile THEN v_profile.profile_id ELSE NULL END,
        'name', CASE WHEN v_has_profile THEN v_profile.name ELSE NULL END
      ),
      jsonb_build_object('deleted', true),
      NULL,
      now(),
      v_clean_reason
    );
  END IF;

  RETURN jsonb_build_object('deleted', true);
END;
$$;


-- ============================================================================
-- 3D. RPC: `public.get_user_threads_with_details`
--     Single-query paginated inbox/messages thread loader for `auth.uid()`.
--     Eliminates full-history message downloads and N+1 profile queries while
--     returning both structured JSONB objects (`other_user`/`participant`,
--     `last_message`) AND flat alias columns (`thread_id`, `other_user_name`,
--     `other_user_avatar_url`, `last_message_body`, `last_message_created_at`)
--     so both updated Phase 2 callers and legacy callers work seamlessly.
-- ============================================================================
DROP FUNCTION IF EXISTS public.get_user_threads_with_details(integer, integer);
DROP FUNCTION IF EXISTS public.get_user_threads_with_details(uuid);
DROP FUNCTION IF EXISTS public.get_user_threads_with_details(integer, integer, uuid);

CREATE OR REPLACE FUNCTION public.get_user_threads_with_details(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  thread_id uuid,
  created_at timestamptz,
  open_until timestamptz,
  other_user_id uuid,
  other_user jsonb,
  participant jsonb,
  other_user_name text,
  other_user_avatar_url text,
  other_user_age integer,
  other_user_verified boolean,
  other_user_is_vip boolean,
  other_user_last_seen timestamptz,
  last_message jsonb,
  last_message_body text,
  last_message_created_at timestamptz,
  last_message_sender_id uuid,
  unread_count integer,
  is_blocked boolean,
  blocked_by_me boolean,
  blocked_by_other boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id <> v_uid THEN
    RAISE EXCEPTION 'forbidden_user_mismatch' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH user_threads AS (
    SELECT
      t.id AS t_id,
      t.created_at AS t_created_at,
      t.open_until AS t_open_until,
      t.user_a AS t_user_a,
      t.user_b AS t_user_b,
      CASE WHEN t.user_a = v_uid THEN t.user_b ELSE t.user_a END AS peer_id
    FROM public.threads t
    WHERE t.user_a = v_uid OR t.user_b = v_uid
  ),
  enriched AS (
    SELECT
      ut.t_id,
      ut.t_created_at,
      ut.t_open_until,
      ut.peer_id,
      p.profile_id AS p_profile_id,
      COALESCE(NULLIF(btrim(p.name), ''), 'User') AS p_name,
      p.age AS p_age,
      p.gender AS p_gender,
      p.avatar_url AS p_avatar_url,
      COALESCE(p.verified, false) AS p_verified,
      COALESCE(p.is_vip, false) AS p_is_vip,
      p.vip_until AS p_vip_until,
      p.plan AS p_plan,
      p.living_in AS p_living_in,
      p.country AS p_country,
      CASE
        WHEN COALESCE(LOWER(p.settings ->> 'showLastSeen') <> 'false', true)
         AND COALESCE(LOWER(p.settings ->> 'showOnlineStatus') <> 'false', true)
         AND COALESCE(LOWER(p.settings #>> '{privacy,showLastSeen}') <> 'false', true)
         AND COALESCE(LOWER(p.settings #>> '{privacy,showOnlineStatus}') <> 'false', true)
        THEN COALESCE(p.last_seen, p.last_seen_at)
        ELSE NULL
      END AS p_last_seen,
      lm.m_id,
      lm.m_body,
      lm.m_created_at,
      lm.m_sender_id,
      lm.m_seen_at,
      COALESCE(um.unread_count, 0)::integer AS u_unread_count,
      COALESCE(blk.by_me, false) AS b_by_me,
      COALESCE(blk.by_other, false) AS b_by_other
    FROM user_threads ut
    LEFT JOIN public.profiles p
      ON p.id = ut.peer_id
    LEFT JOIN LATERAL (
      SELECT
        m.id AS m_id,
        m.body AS m_body,
        m.created_at AS m_created_at,
        m.sender_id AS m_sender_id,
        m.seen_at AS m_seen_at
      FROM public.messages m
      WHERE m.thread_id = ut.t_id
        AND NOT (
          (ut.t_user_a = v_uid AND COALESCE(m.deleted_for_user_a, false))
          OR (ut.t_user_b = v_uid AND COALESCE(m.deleted_for_user_b, false))
        )
      ORDER BY m.created_at DESC NULLS LAST, m.id DESC
      LIMIT 1
    ) lm ON true
    LEFT JOIN public.unread_messages um
      ON um.user_id = v_uid
     AND um.thread_id = ut.t_id
    LEFT JOIN LATERAL (
      SELECT
        bool_or(b.blocker = v_uid AND b.blocked = ut.peer_id) AS by_me,
        bool_or(b.blocker = ut.peer_id AND b.blocked = v_uid) AS by_other
      FROM public.blocks b
      WHERE (b.blocker = v_uid AND b.blocked = ut.peer_id)
         OR (b.blocker = ut.peer_id AND b.blocked = v_uid)
    ) blk ON true
    ORDER BY COALESCE(lm.m_created_at, ut.t_created_at) DESC NULLS LAST, ut.t_id DESC
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    e.t_id AS id,
    e.t_id AS thread_id,
    e.t_created_at AS created_at,
    e.t_open_until AS open_until,
    e.peer_id AS other_user_id,
    jsonb_build_object(
      'id', e.peer_id,
      'profile_id', e.p_profile_id,
      'name', e.p_name,
      'age', e.p_age,
      'gender', e.p_gender,
      'avatar_url', e.p_avatar_url,
      'verified', e.p_verified,
      'is_vip', e.p_is_vip,
      'vip_until', e.p_vip_until,
      'plan', e.p_plan,
      'last_seen', e.p_last_seen,
      'living_in', e.p_living_in,
      'country', e.p_country
    ) AS other_user,
    jsonb_build_object(
      'id', e.peer_id,
      'profile_id', e.p_profile_id,
      'name', e.p_name,
      'age', e.p_age,
      'gender', e.p_gender,
      'avatar_url', e.p_avatar_url,
      'verified', e.p_verified,
      'is_vip', e.p_is_vip,
      'vip_until', e.p_vip_until,
      'plan', e.p_plan,
      'last_seen', e.p_last_seen,
      'living_in', e.p_living_in,
      'country', e.p_country
    ) AS participant,
    e.p_name AS other_user_name,
    e.p_avatar_url AS other_user_avatar_url,
    e.p_age AS other_user_age,
    e.p_verified AS other_user_verified,
    e.p_is_vip AS other_user_is_vip,
    e.p_last_seen AS other_user_last_seen,
    CASE
      WHEN e.m_id IS NOT NULL THEN
        jsonb_build_object(
          'id', e.m_id,
          'content', e.m_body,
          'body', e.m_body,
          'created_at', e.m_created_at,
          'sender_id', e.m_sender_id,
          'seen_at', e.m_seen_at
        )
      ELSE NULL
    END AS last_message,
    e.m_body AS last_message_body,
    e.m_created_at AS last_message_created_at,
    e.m_sender_id AS last_message_sender_id,
    e.u_unread_count AS unread_count,
    (e.b_by_me OR e.b_by_other) AS is_blocked,
    e.b_by_me AS blocked_by_me,
    e.b_by_other AS blocked_by_other
  FROM enriched e;
END;
$$;


-- ============================================================================
-- 4. LOCK DOWN FUNCTION EXECUTE PRIVILEGES (`authenticated` + `service_role`)
-- ============================================================================
DO $$
DECLARE
  v_proc RECORD;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon');
  v_has_authenticated BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated');
  v_has_service_role BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role');
  v_has_postgres BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres');
  v_has_supabase_admin BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin');
BEGIN
  FOR v_proc IN
    SELECT p.oid::regprocedure AS regproc
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'update_my_user_settings',
        'toggle_user_block',
        'delete_my_account',
        'get_user_threads_with_details'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_proc.regproc);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_proc.regproc);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_proc.regproc);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc.regproc);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres', v_proc.regproc);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO supabase_admin', v_proc.regproc);
    END IF;
  END LOOP;
END
$$;

COMMIT;

-- ============================================================================
-- Migration: 20261111221000_phase1_security_lockdown.sql
-- Project:   wymywyrdahtahkfxxkkt (Shared by Singles App & Famo Live)
-- Target:    PostgreSQL 17.6
--
-- PURPOSE (Phase 1 Emergency Security & Financial Lockdown):
--   1. Lock down zero-payment minting, client-supplied-cost gift, arbitrary
--      reward/balance mutation, test/debug, and server-to-server Edge Function
--      gateway/worker RPCs to `postgres` + `service_role` (+ `supabase_admin`),
--      revoking `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`.
--   2. Strip `PUBLIC` and `anon` `EXECUTE` from authenticated-only client/Edge
--      RPCs while explicitly granting `authenticated` so revoking `PUBLIC`
--      never breaks legitimate callers in Singles App, `livekit-token`, or the
--      companion Famo Live app.
--   3. Enable Row Level Security and revoke `PUBLIC`, `anon`, and
--      `authenticated` table/sequence privileges on exposed backup & debug
--      tables (`_profiles_orphans_backup`, `fake_profiles`,
--      `trigger_debug_logs`).
--   4. Add idempotent `NOT VALID` defensive `CHECK` constraints on
--      `public.gift_catalog` (`cost > 0`, `gems_awarded >= 0`) and
--      `public.wallets` (`coins >= 0`, `gems >= 0`, `gems_on_hold >= 0`).
--
-- CROSS-CHECK SUMMARY AGAINST ALL 13 DOWNLOADED EDGE FUNCTIONS:
--   - `livekit-token`:
--       * `ANON_KEY` + user Bearer JWT (`authenticated`):
--           `room_admission_access`, `voice_media_snapshot`
--           -> MUST KEEP `authenticated`! (`PUBLIC, anon` revoked only.)
--       * `SUPABASE_SERVICE_ROLE_KEY` (`service_role`):
--           `voice_media_open` -> Locked to `service_role`.
--   - `voice-media-worker` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `voice_media_jobs`, `voice_media_recover`, `voice_media_dispatch`,
--       `voice_media_result`, `voice_media_worker_heartbeat`
--       (plus legacy alias names `voice_media_claim_jobs`,
--       `voice_media_complete_job` if present in `pg_proc`) -> Locked to
--       `service_role`.
--       NOTE: `voice_media_connected`, `voice_media_close`, `voice_media_wake`,
--       and `voice_media_health` take no `p_actor_id` and are preserved for
--       `authenticated` so companion Famo Live client lifecycle calls are
--       unaffected.
--   - `famo-live` & `famo-live-events` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `broadcast_gateway` (accepts `p_actor`), `broadcast_worker_gateway`
--       -> Locked to `service_role`.
--   - `famo-live-pk` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `live_pk_gateway`, `live_pk_poll`, `live_pk_media_gateway`,
--       `live_pk_media_preparation`, `live_pk_team_media_gateway`,
--       `live_pk_lobby_view` (all accept `p_actor`), plus internal QA primitive
--       `pk_shared_control` -> Locked to `service_role`.
--   - `family-meeting`, `family-meeting-assets`,
--     `family-meeting-recording-hook` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `family_meeting_gateway`, `family_meeting_prepared_start`,
--       `family_meeting_screen`, `family_meeting_files_api`,
--       `family_meeting_recordings_api`, `family_meeting_collaboration_api`,
--       `family_meeting_delete`, `family_meeting_temporary_recording` (all
--       accept `p_actor`), and LiveKit webhook `family_meeting_recording_update`
--       -> Locked to `service_role`.
--       NOTE: `family_meeting_preparation` and `family_meeting_state` do NOT
--       take `p_actor` and are preserved for `authenticated` Famo Live clients.
--   - `creator-collaboration` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `creator_collaboration_gateway` (accepts `p_actor`) -> Locked to
--       `service_role`.
--   - `admin-account-migration` (`SUPABASE_SERVICE_ROLE_KEY`):
--       `admin_migrate_account` (accepts `p_caller_id`) -> Locked to
--       `service_role`.
--   - `admin-identity-manager`, `get_current_agency_cycle`, `quick-worker`:
--       0 `.rpc()` calls.
--
-- CLIENT CALLERS & PHASE 3 DEFERRALS:
--   - FAIL-CLOSED IMMEDIATELY IN PHASE 1 (Unpaid Client Exploits):
--       * `set_vip_status`: Called directly by `src/lib/subscription.js:108`
--         (`src/pages/PlansPage.jsx:51`) after a 1.5s `setTimeout` with zero
--         payment gateway (CRIT-01). Intentionally fails-closed for
--         `authenticated` until Phase 3 replaces `/plans` with a verified
--         Stripe/payment webhook Edge Function using `service_role`.
--       * `purchase_recharge_package`: Called directly by
--         `src/pages/recharge/RechargeAgentPage.jsx:81` in live "Demonstration
--         Mode" with zero payment verification (CRIT-02). Intentionally
--         fails-closed for `authenticated` until Phase 3 wires verified payment
--         webhooks. Admin top-ups (`admin_top_up_recharge_agent`) and agent
--         distributions (`recharge_agent_send_coins`) remain active.
--       * `send_gift` (`p_coins_spent` overload ONLY): Referenced only in
--         unused `src/contexts/CoinsContext.jsx:95` (0 component callers in
--         `src/`). Locked to `service_role` so clients cannot supply negative
--         or zero `p_coins_spent` (CRIT-05). The catalog-backed overload
--         `send_gift(p_gift_id, ...)` retains `authenticated` access for Famo
--         Live compatibility.
--       * `add_reward_points`: Referenced only in unused
--         `src/contexts/RewardsContext.jsx:94` (`addPoints`, 0 callers). Locked
--         to `service_role` (CRIT-05).
--   - DEFERRED TO PHASE 3 (Retain `authenticated`, Revoke `PUBLIC, anon` Now):
--       * `send_gift_secure`: Active callers in `src/components/ChatGiftModal.jsx:101`,
--         `src/pages/UserProfilePage.jsx:164`, and `src/lib/giftUtils.js:58`.
--         Retains `authenticated` until Phase 3 enforces `p_sender_id = auth.uid()`
--         inside the function body and aligns `p_message`.
--       * `claim_daily_reward`: Active callers in
--         `src/contexts/RewardsContext.jsx:149` and `src/lib/rewardsUtils.js:13`.
--         Retains `authenticated` until Phase 3 enforces `p_user_id = auth.uid()`
--         inside the function body.
--       * `wallets` & `subscriptions` direct client write RLS tightening is
--         deferred until live `pg_policies` & `ensure_wallet` `prosecdef` are
--         verified so Famo Live signup/wallet initialization cannot be impacted.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. RPC PRIVILEGE LOCKDOWN VIA EXACT `pg_catalog.pg_proc` OID LOOKUP
--    Note: `src/database.types.ts` alphabetizes `Args` keys and maps `interval`,
--    `uuid`, and `text` all to `string`. Resolving `p.oid::regprocedure` from
--    `pg_proc` guarantees exact positional PostgreSQL type signatures and never
--    fails or silently skips due to parameter ordering differences.
-- ============================================================================
DO $$
DECLARE
  v_proc RECORD;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon');
  v_has_authenticated BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated');
  v_has_service_role BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role');
  v_has_postgres BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres');
  v_has_supabase_admin BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin');

  -- Functions restricted strictly to server/internal roles (`postgres`, `service_role`, `supabase_admin`).
  -- Every function in this array was verified to have ZERO `authenticated` Edge Function callers
  -- across all 13 active Edge Functions.
  v_service_only_functions CONSTANT text[] := ARRAY[
    -- Unpaid VIP / coin / reward / balance mutation & test/debug RPCs
    'set_vip_status',
    'activate_vip_plan',
    'purchase_recharge_package',
    'add_reward_points',
    'add_reward',
    'grant_user_reward',
    'update_balance_with_audit',
    'process_referral_commission_on_recharge',
    'request_gem_withdrawal_test',
    'convert_gems_to_coins_test',
    'simulate_online_activity',
    'debug_agent_client_earnings',
    'debug_agent_dashboard_summary',
    'debug_recharge_agent_balance',

    -- Voice media server-to-server context & worker RPCs (`livekit-token` service client + `voice-media-worker`)
    -- (`voice_media_snapshot`, `voice_media_connected`, `voice_media_close`, `voice_media_wake`, `voice_media_health`
    -- are intentionally EXCLUDED here so `livekit-token` user-JWT checks and Famo Live clients retain `authenticated`.)
    'voice_media_open',
    'voice_media_jobs',
    'voice_media_recover',
    'voice_media_dispatch',
    'voice_media_result',
    'voice_media_worker_heartbeat',
    'voice_media_claim_jobs',
    'voice_media_complete_job',

    -- Famo Live broadcast & LiveKit webhook gateways (`famo-live`, `famo-live-events` — `service_role` only)
    'broadcast_gateway',
    'broadcast_worker_gateway',

    -- Famo Live PK gateways & internal QA primitive (`famo-live-pk` — `service_role` only)
    'live_pk_gateway',
    'live_pk_poll',
    'live_pk_media_gateway',
    'live_pk_media_preparation',
    'live_pk_team_media_gateway',
    'live_pk_lobby_view',
    'pk_shared_control',

    -- Family Meeting & Creator Collaboration gateways (`family-meeting*`, `creator-collaboration` — `service_role` only)
    -- (`family_meeting_preparation` and `family_meeting_state` are intentionally EXCLUDED for Famo Live clients.)
    'family_meeting_gateway',
    'family_meeting_prepared_start',
    'family_meeting_screen',
    'family_meeting_files_api',
    'family_meeting_recordings_api',
    'family_meeting_collaboration_api',
    'family_meeting_delete',
    'family_meeting_temporary_recording',
    'family_meeting_recording_update',
    'creator_collaboration_gateway',

    -- Admin Account Migration transactional RPC (`admin-account-migration` — `service_role` only)
    'admin_migrate_account'
  ];

  -- Functions that MUST remain callable by `authenticated` (until Phase 3 or permanently),
  -- from which we strip `PUBLIC` and `anon` while explicitly granting `authenticated`.
  v_authenticated_only_functions CONSTANT text[] := ARRAY[
    'room_admission_access',
    'voice_media_snapshot',
    'voice_media_connected',
    'voice_media_close',
    'voice_media_wake',
    'family_meeting_preparation',
    'family_meeting_state',
    'send_gift_secure',
    'send_live_room_gift',
    'frontend_send_live_room_gift',
    'send_post_gift',
    'send_profile_gift',
    'send_gift_request',
    'claim_daily_reward',
    'claim_agency_daily_reward'
  ];
BEGIN
  -- 1A. Lock down `service_role`-only functions (plus ONLY the `p_coins_spent` overload of `send_gift`)
  FOR v_proc IN
    SELECT p.oid::regprocedure AS regproc,
           p.proname
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND (
        p.proname = ANY(v_service_only_functions)
        OR (
          p.proname = 'send_gift'
          AND p.proargnames IS NOT NULL
          AND 'p_coins_spent' = ANY(p.proargnames)
        )
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_proc.regproc);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_proc.regproc);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_proc.regproc);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres', v_proc.regproc);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc.regproc);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO supabase_admin', v_proc.regproc);
    END IF;
  END LOOP;

  -- 1B. Strip `PUBLIC` and `anon` from `authenticated`-required RPCs (plus non-`p_coins_spent` `send_gift` overload)
  --     Explicitly grant `authenticated` so revoking default `PUBLIC` ACL cannot drop legitimate callers.
  FOR v_proc IN
    SELECT p.oid::regprocedure AS regproc,
           p.proname
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND (
        p.proname = ANY(v_authenticated_only_functions)
        OR (
          p.proname = 'send_gift'
          AND NOT ('p_coins_spent' = ANY(COALESCE(p.proargnames, ARRAY[]::text[])))
        )
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_proc.regproc);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_proc.regproc);
    END IF;
    IF v_has_authenticated THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_proc.regproc);
    END IF;
    IF v_has_postgres THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres', v_proc.regproc);
    END IF;
    IF v_has_service_role THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc.regproc);
    END IF;
    IF v_has_supabase_admin THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO supabase_admin', v_proc.regproc);
    END IF;
  END LOOP;
END
$$;


-- ============================================================================
-- 2. EXPOSED BACKUP & DEBUG TABLES: ENABLE RLS & REVOKE CLIENT ACCESS
--    Tables verified in `src/database.types.ts`:
--      - `public._profiles_orphans_backup` (L42: leaks `isadmin`, `bio`, `settings`)
--      - `public.fake_profiles` (L3456: internal seed/fake account mapping)
--      - `public.trigger_debug_logs` (L10963: internal trigger errors & `user_id`)
--    NOTE: Standard `ENABLE ROW LEVEL SECURITY` (without `FORCE`) is used so
--    `postgres`, `service_role`, and `SECURITY DEFINER` triggers bypass RLS
--    normally while `anon` and `authenticated` have zero policies and zero
--    table privileges.
-- ============================================================================
ALTER TABLE IF EXISTS public._profiles_orphans_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.fake_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.trigger_debug_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_tbl text;
  v_seq text;
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon');
  v_has_authenticated BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated');
  v_has_service_role BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role');
  v_has_postgres BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'postgres');
  v_has_supabase_admin BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_admin');
  v_has_supabase_auth_admin BOOLEAN := EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'supabase_auth_admin');
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['_profiles_orphans_backup', 'fake_profiles', 'trigger_debug_logs']
  LOOP
    IF to_regclass(format('public.%I', v_tbl)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_tbl);
      IF v_has_anon THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_tbl);
      END IF;
      IF v_has_authenticated THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_tbl);
      END IF;
      IF v_has_postgres THEN
        EXECUTE format('GRANT ALL ON TABLE public.%I TO postgres', v_tbl);
      END IF;
      IF v_has_service_role THEN
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', v_tbl);
      END IF;
      IF v_has_supabase_admin THEN
        EXECUTE format('GRANT ALL ON TABLE public.%I TO supabase_admin', v_tbl);
      END IF;

      -- Preserve GoTrue auth trigger logging capability if an `auth.users` trigger
      -- writes to `trigger_debug_logs` as `supabase_auth_admin`.
      IF v_tbl = 'trigger_debug_logs' AND v_has_supabase_auth_admin THEN
        EXECUTE 'GRANT INSERT, SELECT ON TABLE public.trigger_debug_logs TO supabase_auth_admin';
      END IF;
    END IF;
  END LOOP;

  -- Lock down serial/identity sequence on `public.trigger_debug_logs.id` if present
  IF to_regclass('public.trigger_debug_logs') IS NOT NULL THEN
    v_seq := pg_get_serial_sequence('public.trigger_debug_logs', 'id');
    IF v_seq IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC', v_seq);
      IF v_has_anon THEN
        EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM anon', v_seq);
      END IF;
      IF v_has_authenticated THEN
        EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM authenticated', v_seq);
      END IF;
      IF v_has_postgres THEN
        EXECUTE format('GRANT ALL ON SEQUENCE %s TO postgres', v_seq);
      END IF;
      IF v_has_service_role THEN
        EXECUTE format('GRANT ALL ON SEQUENCE %s TO service_role', v_seq);
      END IF;
      IF v_has_supabase_admin THEN
        EXECUTE format('GRANT ALL ON SEQUENCE %s TO supabase_admin', v_seq);
      END IF;
      IF v_has_supabase_auth_admin THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO supabase_auth_admin', v_seq);
      END IF;
    END IF;
  END IF;
END
$$;


-- ============================================================================
-- 3. DEFENSIVE `CHECK` CONSTRAINTS (`NOT VALID` FOR ZERO-DOWNTIME SAFETY)
--    Verified exact column names in `src/database.types.ts`:
--      - `public.gift_catalog` (`L3853-3891`): `cost` (number), `gems_awarded` (number)
--      - `public.wallets` (`L11480-11492`): `coins` (number), `gems` (number),
--        `gems_on_hold` (number)
--    Using `NOT VALID` avoids full-table validation locks and guarantees that any
--    historical legacy row cannot abort migration deployment, while immediately
--    enforcing constraints on all new `INSERT` / `UPDATE` operations.
-- ============================================================================
DO $$
BEGIN
  -- 3A. `public.gift_catalog`: prevent zero/negative-cost gifts (coin minting) & negative gems
  IF to_regclass('public.gift_catalog') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'gift_catalog'
        AND column_name = 'cost'
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = 'public.gift_catalog'::regclass
        AND c.conname = 'gift_catalog_cost_positive_chk'
    ) THEN
      ALTER TABLE public.gift_catalog
        ADD CONSTRAINT gift_catalog_cost_positive_chk
        CHECK (cost > 0) NOT VALID;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'gift_catalog'
        AND column_name = 'gems_awarded'
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = 'public.gift_catalog'::regclass
        AND c.conname = 'gift_catalog_gems_awarded_non_negative_chk'
    ) THEN
      ALTER TABLE public.gift_catalog
        ADD CONSTRAINT gift_catalog_gems_awarded_non_negative_chk
        CHECK (gems_awarded >= 0) NOT VALID;
    END IF;
  END IF;

  -- 3B. `public.wallets`: prevent negative `coins`, `gems`, or `gems_on_hold` balances
  IF to_regclass('public.wallets') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'wallets'
        AND column_name = 'coins'
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = 'public.wallets'::regclass
        AND c.conname = 'wallets_coins_non_negative_chk'
    ) THEN
      ALTER TABLE public.wallets
        ADD CONSTRAINT wallets_coins_non_negative_chk
        CHECK (coins >= 0) NOT VALID;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'wallets'
        AND column_name = 'gems'
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = 'public.wallets'::regclass
        AND c.conname = 'wallets_gems_non_negative_chk'
    ) THEN
      ALTER TABLE public.wallets
        ADD CONSTRAINT wallets_gems_non_negative_chk
        CHECK (gems >= 0) NOT VALID;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'wallets'
        AND column_name = 'gems_on_hold'
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      WHERE c.conrelid = 'public.wallets'::regclass
        AND c.conname = 'wallets_gems_on_hold_non_negative_chk'
    ) THEN
      ALTER TABLE public.wallets
        ADD CONSTRAINT wallets_gems_on_hold_non_negative_chk
        CHECK (gems_on_hold >= 0) NOT VALID;
    END IF;
  END IF;
END
$$;

COMMIT;

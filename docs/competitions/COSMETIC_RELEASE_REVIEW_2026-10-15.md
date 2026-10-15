# Cosmetics / Realtime release review — 2026-10-15

Status: PREPARED AND LOCALLY VERIFIED; NOT DEPLOYED. No Production DDL, account mutations, purchases, competition stop, settlement or rewards were executed.

## Review result

The candidate links owned frames, badges and chat bubbles to profile/chat appearance using the existing disclosure, block, live-session and room-admission contracts. Opaque Realtime hints only trigger authoritative rereads; they never carry cosmetic ownership or authorize appearance. The 5-second maximum display lease and polling fallback remain required.

An HTTPS hosted adapter now uses a dedicated official Supabase Realtime transport per Auth generation. It is opt-in through VITE_COSMETIC_REALTIME_ENABLED=true; the normal checkout defaults off. Initial-session replies arriving after logout cannot resurrect a connection. Token refresh/account changes retire prior sockets and callbacks. No service credentials or grant/purchase API exist in the browser.

## Security changes reviewed before implementation

- A small public.cosmetic_session_viewer() wrapper verifies signed JWT role/expiry and delegates to the already deployed, read-only famo_identity.require_viewer(). The competition mutation guard uses FOR SHARE and cannot run in REST read-only transactions; it remains unchanged and is still used for watch/read/equip mutations. Identity, Gift, Staff, VIP and room-admission authorities were not rewritten.
- Signal rows use random signal_id primary keys. Actual DELETE CDC tests confirmed that a subscriber receives only this random key, never another viewer's account ID. Existing publication INSERT/UPDATE/DELETE/TRUNCATE configuration is preserved.
- Only the owner of a live authenticated session can SELECT the signal. No client role can write signals, watchers, grants, or run cleanup. The private channel SELECT policy grants no Broadcast INSERT or Presence capability.
- Watches deduplicate targets, serialize changes per viewer, retain at most 500 active registrations per viewer in normal RPC use, and expire after 15 seconds. At the cap, appearance still reads normally and periodic refresh remains authoritative. Privacy changes invalidate and remove affected watches. Account bans/deletion also invalidate.
- Reading removes only the caller's expired watches. Global cleanup is bounded (up to 10,000 rows), uses SKIP LOCKED and a short statement timeout. A dedicated pg_cron job runs once per minute; actual scheduled execution succeeded locally. No Vercel cleanup schedule changes.
- The reward bridge preserves the existing start/stop checks and adds catalog validation plus cosmetic grant routing. It checks exact current function fingerprints before modifying either function. It neither starts/stops a competition nor grants anything while being installed. Frozen context, unique grant identity, atomic receipt, conflict rejection and retries remain tested.

## Exact migration order for approval

Do not run a wholesale db push from this historical worktree. Apply only the reviewed files, checking their hashes in the release manifest first:

1. supabase/migrations/20261015004559_competition_cosmetic_inventory_local.sql — ownership, slots, owner read/equip, private grant routine; no grant execution.
2. supabase/migrations/20261015034432_cosmetic_appearance_privacy_local.sql — privacy-scoped profile/thread/room read.
3. supabase/migrations/20261015065953_cosmetic_realtime_release.sql — signals, watchers, session projection, triggers and bounded cleanup routine.
4. supabase/migrations/20261015070149_cosmetic_realtime_activation.sql — private channel SELECT policy, adds only cosmetic_invalidations to the existing publication, schedules cosmetic-watch-prune-v1.
5. supabase/migrations/20261015071906_competition_cosmetic_reward_bridge.sql — guarded changes to the two existing trial functions, keeping ACLs unchanged.

Prerequisite catalog competition_store_catalog is already installed. No catalog items, prices, Coins, VIP balances, existing grants or Ruby Heart rows are changed by this package. Inventory slot mappings reference the approved pinned catalog revisions.

The current observed predecessor hashes are:
- competition_trial_stop(jsonb): 3d9b6ab4396eee7629a0e2c9dfbc6b7b
- competition_trial_admin(text,jsonb): 15b9dd3a20980803b4dd5662242404a9

The exact final migrations were rehearsed in a local transaction, then rolled back: unrelated authority bodies and all relevant function ACLs were preserved; only the expected bridge bodies changed; replay was refused. A drift error is a stop condition.

## Supabase managed policy route

A role-membership check initially suggested an owner obstacle. Official Supabase documentation explains that supautils permits postgres to CREATE/ALTER/DROP policies on realtime.messages without ownership. The migration therefore reads relrowsecurity and uses CREATE POLICY only; it does not ALTER TABLE, reassign ownership, grant managed-role membership or disable RLS. Production application remains untested until approval. If the documented policy operation itself fails, stop and use Supabase support; do not bypass it.

Reference: [Supabase managed Realtime policy support](https://supabase.com/docs/guides/troubleshooting/realtime-must-be-owner-of-table-messages). [Postgres Changes deletion limits](https://supabase.com/docs/guides/realtime/postgres-changes) informed the random primary key change.

## Frontend release package

Read-only preflight observed getfamo.com at dpl_6cVqeWoYpkwZhBifff6SdwFS2qyN, serving index-c0bd53ac.js. The new feature was rebased onto that exact retained source, with 16 scoped frontend files. Conflicts were resolved preserving PublicProfilePhoto, profile covers, Premium IDs, Staff presentation and compact Gift messages. The local-only ApprovedRoomBoundary change is excluded from this hosted release; broader legacy room transport rollout is separate. Cosmetics still use the existing room-admission RPC and bounded privacy lease.

Source: .vercel/competition-release/cosmetic-release-source
Package: .vercel/competition-release/cosmetic-release-package
Build entry: /assets/index-f6fc623b.js
Files: 179, SHA-256 recorded in [release manifest](evidence/cosmetic-release-2026-10-15/release-manifest.json).

The baseline package hashes were verified. Existing API/server files, Vercel configuration and its 03:17 UTC identity cleanup schedule were copied byte-for-byte. No upload or deployment request was made. Recheck the live alias immediately before upload; stop/rebase on any drift.

## Verification this turn

64 focused checks passed:
- 9 real GoTrue/PostgREST/Realtime tests, including switching sessions, equip/unequip, block/no later hints, revoked room admission, rollback, unauthorized access, refresh, network reconnect, and logout.
- 8 release security/SQL checks: duplicate/concurrent reads, watch cap, bounded cleanup/locked rows/ACLs, publication preservation, duplicate activation, actual DELETE payload, account-ban invalidation, actual pg_cron execution.
- 15 actual Auth/SQL grant, inventory and appearance checks, including atomic grants, conflicting keys, retries, expiry, catalog retirement, Staff revocation, privacy and room access.
- 5 transport lifecycle/rollout checks; 8 appearance UI/reader checks; 7 inventory UI checks; 11 design/catalog/store checks.
- 1 final migration rehearsal.

Both builds passed: feature checkout 3265 modules; exact served-source integration 3324 modules. Browser smoke confirmed a real local session, SUBSCRIBED status and the actual Profile Bag showing frame, badge, bubble, and purchases closed. [Browser screenshot](evidence/cosmetic-release-2026-10-15/bag-browser.png).

Local Supabase advisors: 27 ERROR / 110 WARN from the inherited full test baseline, zero findings naming the cosmetic objects. This is not a clean global audit and not a Production advisor result. Scope and counts are saved in advisor-summary.json. Existing baseline issues were not changed in this task.

This is targeted local concurrency testing, not a large-scale load certification. Hosted private channel admission and hosted cron execution must be checked after approved migration application. No real-account grant or purchase was used for validation.

## Activation and recovery

After explicit approval: refresh metadata/alias checks, apply only the five hashed migrations, verify ACL/RLS/publication and cron execution, then deploy the prepared frontend with the switch enabled. Verify the actual loaded bundle, two ordinary-account sessions and permission withdrawal without stopping Ruby Heart or issuing rewards.

Recovery: redeploy the prior frontend or rebuild with the switch off. Preserve all inventory receipts/ownership; never drop tables to roll back after grants exist. If cleanup needs pausing, target only cosmetic-watch-prune-v1 after approval. Existing identity cleanup and competition schedules stay unchanged. Purchases remain closed regardless of rollout switch.

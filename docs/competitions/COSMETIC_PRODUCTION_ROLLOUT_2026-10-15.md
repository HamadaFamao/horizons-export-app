# Cosmetics inventory and Realtime — Production rollout
Date: 2026-10-15. Status: DEPLOYED AND VERIFIED WITH THE LIMITS BELOW.

User approval: apply the exact five reviewed migrations to Supabase FAMO Production, deploy the frontend, verify; purchases closed; do not end Ruby Heart or grant its rewards.

## Applied database package
All five file SHA-256 values matched release-manifest.json before application.
Applied with Supabase apply_migration sequentially; each returned success.

| Reviewed local file prefix | Production history version | Name |
| --- | --- | --- |
| 20261015004559 | 20261015073627 | competition_cosmetic_inventory_local |
| 20261015034432 | 20261015073639 | cosmetic_appearance_privacy_local |
| 20261015065953 | 20261015073738 | cosmetic_realtime_release |
| 20261015070149 | 20261015073756 | cosmetic_realtime_activation |
| 20261015071906 | 20261015073815 | competition_cosmetic_reward_bridge |

The migration tool assigns cloud history timestamps; content is the exact approved local SQL.
The bridge predecessor MD5 guards matched. No Gift, VIP, wallet, reward issuance, account privilege, purchase or active-cycle operation was invoked.

## Deployed frontend
Source implementation commit: 048d15b; reviewed tag cosmetic-realtime-release-reviewed-2026-10-15.
Production baseline and rollback reference: dpl_6cVqeWoYpkwZhBifff6SdwFS2qyN.
New deployment: dpl_33XrPr4SjtsSaQPMksysKpyvReNU.
URL: https://getfamo.com
Vercel state READY; getfamo.com alias resolves to the new deployment.
179 package files checked against the manifest. Alias guarded before upload and again immediately before deployment creation.
Existing API/server files and Vercel identity-cleanup cron (03:17 UTC) unchanged.
Main /assets/index-f6fc623b.js SHA-256 2ff4e86e6a9789d68274eaa264f3c1815c22258f262d79d65ba00dfb402c1f00.
CSS /assets/index-7623b8d1.css SHA-256 7623b8d16d1f03056ad3d6655b71567b93e959325504cda054010bd0a682a30c.
Both served byte hashes match. Initial browser used the old service-worker shell; a normal reload loaded the new main script, confirmed from DOM.

## Production checks
- RLS enabled on all five new tables.
- No anon table reads or client writes; authenticated SELECT only on the owner-filtered opaque signal table.
- Private grant, invalidation and cleanup functions have no anon/authenticated/service_role EXECUTE.
- Existing authority checks retained on authenticated read/equip/watch entrypoints.
- Official supautils CREATE POLICY on realtime.messages succeeded; no table ownership or broad role change.
- Publication only gains public.cosmetic_invalidations; all 33 prior published tables retained.
- Scheduled cosmetic-watch-prune-v1 executes every minute. Actual pg_cron runs succeeded starting 07:38 UTC. The browser created one authorized watcher; after navigation it expired and the scheduler removed it (0 retained/expired by 07:46).
- Ruby Heart 0a0226f9-89a7-4c54-ae57-2302b4c82cd5 remains active, revision 3, exact row MD5 unchanged (58388cd20cabb33e8f0cc6bc19c50d05).
- Accepted entries remain 12; grants, grant attempts, accepted results, cosmetic awards all remain zero.

## Browser evidence and boundaries
Actual authenticated Production session: Staff account 200152.
Profile loaded with current name/photo, Staff presentation, Premium ID and collection entry.
Inventory opens from /profile > Inventory / Bag. Frames, Badges and Chat bubbles tabs render and read the empty inventory without an error. Purchase-closed notice visible.
Store preview Aurora shows Price coming soon and no purchase action.
Ruby Heart shows Live now and both modes. Senders: Lina 6, Hamada 3, hayah 1. Receivers: Hamada 6, Lina 3, Mahmoud 1. Receiver profile links and all seven rendered main images loaded.
Admin also loaded with View and edit drafts permission, frozen active trial, and next-cycle Draft revision 3; no Save/Start/Stop controls invoked.
No new browser console error observed. The pre-existing multiple-GoTrue-client warning appeared on both old and new bundles.
Standalone /bag and /appearance are local harness routes, not Production routes; initial SPA HTTP 200 checks were corrected to /profile and are not claimed as route acceptance.
Live watcher registration proves the authenticated watch RPC path, not positive cross-session equip delivery. No real item was granted solely for verification; the current Production inventory is empty. Positive grant/equip/block/revocation/reconnect and two-session delivery remain covered by the 64 reviewed local checks, not a live award experiment.
No fresh mobile-device test was performed during this rollout; prior local responsive evidence remains the basis.

## Advisors
Production advisors were run after DDL. This is not a globally clean database claim.
For this scope:
- Four INFO notices for RLS enabled with no policies on private tables: intentional deny-all direct access.
- Five WARN notices for authenticated SECURITY DEFINER RPCs: intentional reviewed authority gates; all require trusted session/ownership/privacy context. Grant RPC is private and not executable by clients.
- One INFO for cosmetic_awards composite slot foreign key lacking a covering index. Record as future performance work, not a sixth unapproved migration; no awards exist and slot mappings are pinned.
- Three INFO unused indexes on newly installed empty inventory/watch tables.
References: [RLS notice](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [SECURITY DEFINER review](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [foreign-key index](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).
Other project-wide findings remain outside this scoped release.

## Evidence / rollback
See evidence/cosmetic-release-2026-10-15/:
production-migration-receipt.json, deployment-request-started.json, deployment.json, served-verification.json, live-browser-verification.json, production-bag.png.
Frontend rollback: restore baseline deployment, or build the reviewed flag disabled. Preserve inventory/receipts/tables; never drop awarded records as rollback.


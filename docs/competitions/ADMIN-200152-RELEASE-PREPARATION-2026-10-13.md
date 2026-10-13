# Admin 200152 — paused Championship release preparation

The user explicitly selected FAMO ID 200152 for view/manage only. Read-only Production inspection confirmed staff_role=manager, effective Admin=true, is_blocked=false and an existing Staff override row. Competition capability columns and schemas are not installed there yet. No real grant, deployment, cycle activation or reward was executed.

## Prepared operator step

- server/competitions/hosted-candidate/admin-settings-assignment.sql: private RLS receipt table to include in the final reviewed migration.
- server/competitions/hosted-candidate/assign-settings-admin.mjs: no connection creation, HTTP endpoint, user impersonation or service-role capability. Requires actual postgres operator authority; only profile 200152 is accepted.
- It validates the Manager/account/bans under locks, changes exactly four Competition fields (view/manage true, publish/review false), preserves other permissions and atomically records a unique receipt. updated_by is null because the database operator, not a fabricated user, performs the release step; the receipt records that database actor.
- Replaying the same completed assignment is a no-op. Permission revocation, identity reuse, conflicting existing capabilities and receipt failure never restore or partially grant access.

## Fresh evidence

- Assignment: 9/9 on synthetic local accounts and real GoTrue.
- Hosted settings: 10/10 including real HS256 Auth, parsed HTTP JSON, logout, revocation, lost-response retry and no operation routes.
- Current Staff/room-view integration: 8/8 with real local Auth/Gift settlement and admission withdrawal.
- Current catalog reconciliation: 413 proposed structural changes, zero unresolved overlap. This diagnostic does not assert that a Production migration or live connection is ready.
- Earlier UI evidence remains local: English/Arabic at 320/390/1280 and screenshots in evidence/target-runtime-2026-10-13/screenshots. No Production browser claim.

## Remaining

Finish the guarded Production migration, integrate the receipt DDL/operator step, provision and wire the restricted hosted transports, and merge into the latest deployed Staff frontend. The latest inspected deployment is dpl_HQVGiEFERbT4Nx2RNMPQNvaKpJWf; the old dpl_Czqd baseline is superseded. Preserve launch_enabled=false, no scheduled/active cycle, no real grant and no worker delegation. The user supplies the first-cycle configuration through Admin after deployment.

Branch: codex/weekly-gift-continuation. Checkpoint tag: codex/competition-staff-hosted-prep-local-20261013.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

The latest deployed Staff frontend was reproduced locally: 137/137 dist artifact hashes match the published staff-source-8b80a8bf54bb package, including index-eebb0ed2.js, index-39b50148.css and the service worker. This baseline is ready for a scoped Competition merge; no Competition frontend has been deployed.

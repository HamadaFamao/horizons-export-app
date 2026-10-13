# FAMO Weekly Gift Championship — Staff and Admin local checkpoint

Status: LOCAL TESTED. No deployment, Cloud mutation, real account grant, paid Gift, real reward, cycle activation or worker delegation.

## Product contract

Staff administer Championship settings only through assigned capabilities. They are not competitors. Ordinary accounts are used separately for testing. This clarification does not grant every Staff account administrative powers. The user selected Admin FAMO ID 200152 for the explicit view/manage bootstrap; participation, publication and grants are excluded from that request. No grant has been applied.

Monday 00:00 Europe/Oslo, reusable defaults, separate Sender/Receiver rewards, weekly Gift rotation, independent Accessory catalog family and the first-cycle launch pause are retained. VIP COMPETITION REWARD CONTRACT = CLOSED. ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

## Changes and authority boundaries

- Competition consumes the canonical private Staff eligibility/history policy without installing or modifying that external package. Both Gift contributors must be eligible; current Staff and pre-exit units are excluded before aggregation. Gift settlements, balances and XP remain intact. Source/hash drift or disabled history fails closed.
- Freeze locks the involved profiles in order. A new reward receipt requires recipient eligibility within the same transaction; a rejected Coins/VIP award rolls back completely. Existing success receipts remain idempotent. See STAFF-ELIGIBILITY-INTEGRATION-2026-10-13.md for the exact Security scope.
- The target rehearsal now uses PostgreSQL's actual non-superuser installer authority, current Auth/schema grants and the latest Staff/Gift target definitions. It preserves all 54 unaffected target bodies, owners and ACLs. The one existing is_staff_member change is intentional and already part of the reviewed local Security stack.
- PostgreSQL 17 creator membership is admitted only for postgres with ADMIN true, INHERIT false and SET false. Temporary name-writer SET/CREATE rights are revoked with the correct grantor. A private postgres-owned actor helper reads auth.uid() without modifying provider-owned Auth schema permissions. Real local identity checks passed.
- Shared Admin transport retains verified identity, live SQL authority and deferred commit fences. The hosted candidate uses provider verification twice, a dedicated SQL login, certificate/hostname validation and only the two observed app origins. Its operation surface permits settings/drafts only; lifecycle, budget, worker and grant routes are absent.
- The server-held database credential has not been provisioned, and the hosted service is not wired into Vercel or App. Its real hosted SQL connection is NOT verified. The TLS evidence covers an unauthenticated handshake only.
- Admin now explains Staff versus ordinary test accounts. Championship rules state the eligibility restriction. A temporary SQL lock preserves the form and offers a direct save retry.

## Evidence

- Staff eligibility: 9/9, including exact dependency checks, ordinary/Staff transitions, repeated exit reset, concurrent appointment/freeze, atomic Coins/VIP rollback, immutable replay and private rights.
- Target SQL/Auth/Admin/browser: 20/20, including the paused first cycle, Oslo DST, Accessory catalog revision checks, real refresh/logout, account isolation, revocation, dropped response and an actual 55P03 save retry.
- Hosted settings composition: 10/10 with a real local HS256 GoTrue provider and restricted SQL identity; no fake authentication or Production call.
- Restricted member target rehearsal: 8/8, including name writes, account isolation, NOLOGIN/EXECUTE withdrawal, logout and bans before commit.
- Browser layouts: English and Arabic 320/390/1280, no reported horizontal overflow. Seven screenshots; Arabic 390 defaults and Arabic 1280 hub visually inspected.
- The earlier workspace-reload test race is retained under evidence/target-runtime-2026-10-13/prior-attempts. The final browser waits for the saved revision and passes. Earlier host-resource timeouts were resolved by sequential test execution; no security timeout was loosened.
- The previous Production frontend was reproduced locally (137/137 matching artifact hashes for dpl_CzqdAUct5hjdkTHieTEdT4wUrBDW). A fresh read-only inspection found the newer Staff deployment dpl_HQVGiEFERbT4Nx2RNMPQNvaKpJWf; it supersedes that release baseline and must be retained.
- The generated SQL artifact is explicitly local-only, enclosed in BEGIN/COMMIT with exact predecessor/postcondition fingerprints. It is not a Production migration. Current artifact details are in evidence/target-runtime-2026-10-13/installer.json; the older standalone installer report is historical.

## Latest account and target reconciliation

- Admin 200152: desired view/manage true; publish/review/grants false. The operator script refuses a user-claim context, validates the exact Manager, preserves unrelated permissions and records the mutation and private receipt atomically. Retry is a no-op; revoked permissions or a changed underlying identity fail closed.
- Nine assignment checks and ten hosted Auth/transport checks passed. HTTP accepts both raw and platform-parsed JSON with the same size and field restrictions.
- Six deployed room ranking views overlapped the earlier disclosure package. The local integration combines accepted-room access and canonical Staff exclusion through bounded event/room predicates. It grants no access to Staff history. Eight real-Auth checks passed, including settled Staff Gifts, Staff exit resets, admission withdrawal, blocking and logout.
- Full catalog-delta reconciliation against the read-only current metadata reports 413 intended changes and zero unresolved overlaps. This is metadata evidence, not an executable or applied Production migration.
- Current remote deployment is dpl_HQVGiEFERbT4Nx2RNMPQNvaKpJWf. The previous byte-matched frontend is historical and cannot be deployed over it.

## Remaining release work

1. Account 200152 is verified as an unblocked Manager with effective Admin authority. Its operator-only view/manage assignment is prepared and tested 9/9 on a synthetic identity. No real assignment has been applied.
2. Finish the target-aware Production migration and its exact permission/provider review. The canonical Staff policy is now observed on Production and matches the four pinned helpers. The Competition release preserves it; it is never installed or changed by this bridge.
3. Wire/provision the restricted hosted transports and merge the Championship release into the byte-matched deployed baseline. Verify authenticated hosted operation and exact served assets.
4. Deploy with launch disabled, no active/scheduled first cycle and no worker delegation. The user configures the first cycle themselves before activation is considered.

Branch: codex/weekly-gift-continuation. Base checkpoint: 15280844a3b8e9eb70ac11075d88530b28d29355. New checkpoint tag: codex/competition-staff-hosted-prep-local-20261013.

Principal code: server/competitions/local-candidate/staff-eligibility.sql; server/competitions/hosted-candidate/admin-service.mjs; server/competitions/release-candidate/admin-transport.mjs and role-management.mjs; tests/competitions/target-installer-rehearsal.mjs and target-structure.fixture.mjs; src/features/competitions/AdminChampionshipsHub.jsx, CompetitionViews.jsx and WeeklyDefaultsEditor.jsx.

Frontend build passed: 3236 modules; main index-7a1608c0.js and CSS index-f3c2cc7c.css. Source/package build only, not a deployed release.

The latest deployed Staff frontend was reproduced locally: 137/137 dist artifact hashes match the published staff-source-8b80a8bf54bb package, including index-eebb0ed2.js, index-39b50148.css and the service worker. This baseline is ready for a scoped Competition merge; no Competition frontend has been deployed.

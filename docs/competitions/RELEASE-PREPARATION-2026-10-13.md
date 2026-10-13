# Weekly Gift Championship release preparation — 2026-10-13

Scope is Championship launch only. This increment replaces broad fixture connections for member reads, identities/private media and cleanup with independent restricted local connections. It does not activate a hosted service, publish a real competition or execute real rewards.

## Security change disclosed and implemented locally

- Three initially NOLOGIN SCRAM identities: `famo_competition_read_login`, `famo_identity_login`, `famo_media_cleanup_login`. No superuser/BYPASSRLS/role creation/database creation/replication, memberships, application-table/column/sequence privileges or application-schema CREATE. Each can execute one bounded private entrypoint only.
- `famo_member_api.request` accepts a principal verified by the trusted server. Caller-selected actor or series is never accepted by HTTP. Real GoTrue ES256 JWTs are verified on entry and again before commit. SQL checks the current account, session/refresh family, expiry, bans and deletion. A deferred constraint check repeats live access under the final lock fence; all temporary checks and writes commit or roll back together.
- Read roles cannot mutate identity or call Admin/reward APIs. Identity role cannot call public competition or reward operations. Cleanup has a separate credential and only claim/ack operations on the existing durable queue. A disabled credential invalidates existing pooled connections too.
- The new name writer is NOLOGIN, without BYPASSRLS or memberships. It may SELECT profiles.id and UPDATE profiles.name only. Existing triggers remain enabled. A restrictive own-row UPDATE policy applies even to a Staff actor. The existing PUBLIC Staff policy also requires SELECT(id,staff_role,isadmin) on the guarded own-profile view and EXECUTE on `famo_private.quality_can_read_profile(uuid)`; these are granted solely to this internal writer. No client grants changed. All 781 existing function bodies/owners remain unchanged; exactly this helper's ACL gains one internal grantee.
- Private-avatar normalization, immutable Storage keys, revision checks, durable request keys, accepted-reference checks and cleanup leases remain the accepted implementation. The HTTP response never exposes private object keys or a reusable public image URL.
- Leaderboard output has the existing closed field projection and string rank/score values. Sender and Receiver retain one canonical accepted Gift source. Top-50 display is separate from frozen reward positions.

## Runtime and installation

Install the immutable complete Competition package, Management session package, identity/rooms package and finally `member-connections-manifest.json`, in that order before any dedicated LOGIN activation. The new installer enforces the exact predecessor, SQL SHA-256 and poststate in one transaction. An exact replay before activation is a no-op. The CLI-reserved SQL file remains outside `supabase/migrations`.

`member-service.mjs` owns its three supplied pools, one loopback listener and a cleanup scheduler. Shutdown first stops admissions/cleanup, waits for in-flight handlers, then releases pools. It does not own PostgreSQL, GoTrue or Storage. The generic scheduler extraction keeps the earlier local scheduler API intact; authority belongs to the supplied server-only cleanup implementation.

These are still loopback-only adapters. Do not remove host guards or use fixture credentials in a hosted process. TLS with hostname/CA validation, exact hosted issuer/JWKS rotation, protected independent secrets, shared ingress limits, monitoring and worker scheduling must be prepared for the selected real host. The actual App entrypoint remains closed until that route exists.

## Production read-only preflight

Only catalog metadata was queried. No real accounts, messages, Gift rows, object bytes or credentials were read. No Cloud mutation occurred.

The real target has no Competition/Identity schemas yet. Of 668 archived application-function definitions/owners/ACLs compared, 14 differ: thirteen definitions have explicit schema/search_path hardening and the allocator `next_profile_id()` has narrower execute privileges. Whitespace/schema/search_path-normalized comparison matched the old bodies; this is diagnostic, not permission to overwrite or ignore target changes. Gift settlement and VIP functions in the focused set match the archived predecessor. The current compiled local package still cannot be applied directly to this target: its exact archived catalog/provider checks intentionally fail on drift.

The first export was rejected because the earlier authorization was read-only inspection. The user subsequently explicitly approved structure metadata. The 14 definitions/ACLs and 325 relation structures have now been saved in the Git-ignored release-preflight directory, without account rows or credentials. A target-aware incremental migration must preserve current hardening and all unrelated changes. Full roles/extensions/relations/provider/data-constraint preflight remains pending.

## Release sequence still required

1. COMPLETED: restricted SQL/Auth (9), Wizard/Storage browser (14) and complete Admin/worker/lifecycle browser rehearsal (43): 66 passed. Real local providers, synthetic users and balances only.
2. Reconcile an incremental package against the real target without restoring archived functions, old privileges, Auth/Storage schema or real data. Rehearse the combined provider/Realtime path and preserve private-room admission.
3. Assemble an isolated frontend/API release against the current served version; the primary checkout contains unrelated concurrent changes and must not be deployed wholesale.
4. Configure real host, trusted secrets/TLS, independent worker and observable rollback; validate a closed test before public launch. Preserve immutable receipts and already accepted awards during withdrawal.
5. The user will configure the first cycle themselves after deployment. Deploy with launch disabled, no scheduled/active first cycle and no worker delegation. The calendar is Monday 00:00 Europe/Oslo to the next Monday. Do not ask for campaign values before the Admin deployment. Cosmetic execution still fails closed.
6. Publish and verify the exact served assets and authenticated end-to-end behavior. No real paid Gift or reward is implied by a local test.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM
## Verified evidence and exact artifact

- SQL/Auth: `evidence/member-connections-2026-10-13/sql/results.json`: 9/9.
- Real Wizard/Storage: `wizard-confirmed/results.json`: 14/14, 320/390/1280 and Arabic 390 without horizontal overflow. Restricted cleanup removed 6 obsolete objects; 229 observed cycles, no failures; service stopped with zero active requests/dependency errors.
- Complete Admin/worker/Championship rehearsal: `admin/results.json`: 43/43, including real accepted Gift cutoff, approval invalidation, publication rollback/retry, Coins and VIP exactly-once grants, worker signature/delegation and credential revocation, final receipts and archive. Admin layouts: English and Arabic 320/390/1280. Earlier `wizard/results.json` retains the failed fixture SCRAM-reload attempt; bounded fixture retry still requires actual wrong-password rejection (`28P01`) before successful credentials can be used.
- 13 screenshots saved; Arabic 390 Wizard, Arabic 320 budget and 320/1280 completed receipts were visually inspected. These are screenshots of local test surfaces, not Production.
- Advisors: 11 ERROR / 861 WARN. Existing 11 errors retained; 121 added warnings are all `multiple_permissive_policies` for the four new roles, with no new ERROR keys. Three login roles have no direct table access; writer is NOLOGIN with narrow columns and restrictive own-row UPDATE. Runtime operations caused no advisor drift. Full details: `advisor-delta.json` and `admin/advisors-before.json`, `admin/advisors-after.json`.
- JavaScript syntax checks and `git diff --check` passed. No product frontend bundle was changed by this increment. All test-owned providers stopped; the four unrelated pre-existing containers were untouched. C: free space approximately 31.36 GiB during verification.
- Candidate SQL SHA-256: `72a9a2c500230cb7ad9e6d2b7110db163f1d5081d5951f683c81697a0b8baec2`; poststate `b3a5bcdf3fe7d8cb2227ffd77a2ccb4f`.
- Branch: `codex/weekly-gift-continuation`; checkpoint tag: `codex/competition-member-connections-local-20261013`.

Implementation files are the six `server/security/release-candidate/member-*` files (manifest plus boundary/client/installer/http/service), the CLI-reserved SQL file in that directory, `server/security/local-candidate/media-cleanup-worker.mjs`, and the six test/build/fixture files in `tests/competitions`: `build-member-connections.mjs`, `member-connections.fixture.mjs`, `member-connections.mjs`, `admin-release.mjs`, `quality-wizard-browser.mjs`, `gateway-login.fixture.mjs`. The complete exact inventory is the checkpoint commit diff.

Publication is NOT complete. The user subsequently explicitly approved structure metadata only. Exactly 14 current function definitions and ACLs were captured read-only under the Git-ignored .vercel/competition-release/target-preflight/approved-functions-20261013.json; no account rows or secrets were copied and no Cloud writes occurred. Campaign configuration/budget will be entered by the user after the paused Admin release. A successful local rehearsal does not establish real-host TLS/secrets, current target/schema migration compatibility or Production browser delivery.
# FAMO WEEKLY GIFT CHAMPIONSHIP — ADMIN CONNECTION / COMPLETE MIGRATIONS LOCAL CHECKPOINT

Date: 2026-10-13
Status: RESTRICTED ADMIN CONNECTION + COMPLETE LOCAL COMPETITION DEPENDENCY PACKAGE = VERIFIED
Implementation/evidence commit: 460dbf39f4c1127cbbee93ee99a7258c02990da8
Previous checkpoint: 56124b71a133bb0e4823902a89c6890a0feec156
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-admin-stack-local-20261013

All execution used owned local PostgreSQL, real local GoTrue/PostgREST and synthetic accounts/economy. No Cloud/Production access, deployment, push, real-data migration or real-user reward.

## Implemented

- Dedicated Admin SCRAM identity, initially NOLOGIN, with no memberships or direct application/Auth table, column or sequence privileges. One private SQL dispatcher is reachable; anonymous/authenticated/service/gateway clients cannot execute it. The runtime checks effective privileges on every Admin request.
- Real ES256 user/session verification, live Staff/Admin checks and a deferred commit fence. Revoked sessions, bans, expiry or withdrawn permissions veto writes, including revocation after the SQL result but before COMMIT. The private check row is removed atomically; no JWT/session-context history remains.
- Existing Admin draft/workspace DTOs and revision/pool conflicts, approved promotional Coin budgets, lifecycle and durable reward receipts use the restricted connection. Lost response/restart/concurrent retries preserve original grant identity and cannot duplicate Coins or VIP duration.
- Worker registration, delegation and revocation now use that same restricted human Admin connection, with existing publish/review/Admin checks. Actual signed worker requests were exercised through the separate restricted gateway; withdrawal blocks replay.
- Standalone local Admin process with separate secret/JWKS files, bounded connections/requests, redacted errors and startup refusal for remote or broad-login configurations. Credential withdrawal disables LOGIN, revokes the private entrypoint and terminates that login's sessions without deleting economy/audit data.
- Complete SQL for the remaining accepted Competition dependencies, from exact archived A11 + pinned GoTrue metadata through foundation/Staff/advisor/views/Gift/rewards/operations/session-worker/machine/gateway, followed by the Admin boundary. Ordered manifest, source hashes and exact catalog gates; no install-time body rewriting or synthetic fixture rows in migrations.
- Fixed published-competition selection being lost on token refresh. After same-session/capability verification, selection restores from fresh server data. Dirty drafts retain their conflict revision. Logout/account/session changes and denial still erase continuity.

Security changes were disclosed before implementation in [the Security contract](ADMIN-CONNECTION-SECURITY-CONTRACT-2026-10-13.md). The private dispatcher calls existing Gift/VIP/Staff/worker authority; this turn adds no new replacement of those bodies. The complete package explicitly carries the previously accepted replacements.

VIP COMPETITION REWARD CONTRACT = CLOSED.
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

## Confirmed defects fixed during verification

1. The original foundation file had its own COMMIT, which broke whole-package rollback. Only the compiled copy drops its outer BEGIN/COMMIT; the single installer transaction now owns the entire stack. Injected interruption between stack and Admin rolls all schemas/roles back to the exact baseline.
2. A disabled database login initially mapped to an invalid user session. It now reports service unavailable (503); actual revoked user sessions remain 401.
3. The expanded browser fixture exposed the published-selection refresh defect described above. An explicit refresh while the selected competition is active now passes with another draft present. Initial browser failure evidence is retained separately from final screenshots.

The first shared-suite invocation omitted its required PostgreSQL environment variable and failed before setup; the corrected run passed. The expiry-fence test originally allowed only 500 ms for its own SQL setup, which expired before the intended commit phase; the final test uses a conservative 5-second trusted deadline and proves commit-time rejection. Neither adjustment changes Product timing or authority.

## Executed verification

- Restricted full-stack suite: **40/40 passed**, complete=true, failed=0. Fresh database, real GoTrue and PostgREST; actual limited-role database authentication and standalone process restart.
- Existing shared repository/Staff/Auth suites: **52/52 passed**. These use real local PostgreSQL plus a synthetic signed issuer; they are distinct from the real-GoTrue suite above.
- Session/editor continuity tests: **9/9 passed**.
- JavaScript syntax: **18 files passed**. Staged whitespace validation passed.
- Vite application build passed: 3,233 modules, 68 seconds. Main local bundle: index-7a2d27a2.js. No deployment.
- Browser: English/Arabic at **320 / 390 / 1280**; no overflow, page errors or external requests. Budget, dirty draft, refresh, account switch/delayed reply, published selection, lifecycle, Sender/Receiver receipts and permission withdrawal passed. Nine final screenshots; Arabic320, English1280 and settled receipts320 inspected visually. These are headless viewport checks, not physical-device or load results.
- Disposable Auth/REST containers stopped; temporary standalone secret files removed. No credential/private key/bearer token retained in evidence.

Representative screenshots: [Arabic 320](evidence/admin-connection-2026-10-13/screenshots/budget-ar-320.png), [English 1280](evidence/admin-connection-2026-10-13/screenshots/budget-en-1280.png), [settled receipts 320](evidence/admin-connection-2026-10-13/screenshots/receipts-320.png).

## Advisors

Previous gateway checkpoint: 661 findings = 11 ERROR + 650 WARN.
Current full stack: **691 findings = 11 ERROR + 680 WARN**.

No new Security ERROR. The 30 new warnings are PERFORMANCE multiple_permissive_policies entries for the Admin login. Every entry matches a prior gateway/PUBLIC-policy counterpart; live privilege verification proves no direct table/column/sequence access. Existing 11 errors remain release gates. Raw before/after output, exact delta and runtime no-drift checks are retained; counts were not suppressed by policy rewrites.

## Exact package and files

Use `server/competitions/release-candidate/complete-manifest.json` order, not filenames:

1. `20261013142442_competition_complete_local_stack.sql` — SHA-256 `37c2fa5d245f9e417f8e69a5ff453c2ff3416f8d46ed6f3145b5528e65327153`.
2. `20261013142440_competition_admin_connection.sql` — SHA-256 `804b7214b4f34b6c38032d1c13cc1446c618cf9cde8e5b8c1dda80b3b3dc34bf`.

Catalog: before `f03a50b1b97e4657fdadd08b6711861a`; gateway predecessor `8f9a4c363d975644ad7bca5aa830d9eb`; complete result `0df3cd4c69248b9a271ca55d62240eb3`.

Runtime: `admin-boundary.mjs`, `admin-http.mjs`, `admin-quiesce.mjs`, `run-admin.mjs`, `complete-package.mjs` in that same release-candidate directory. Shared DTO/validator exports: `server/competitions/local-candidate/authenticated-http.mjs`, `server/competitions/repository.mjs`.

UI fix: `src/features/competitions/AdminCompetitions.jsx`, `src/features/competitions/admin-continuity.js`.

Tests: `tests/competitions/admin-release.mjs`, `complete-admin.fixture.mjs`, `admin-connection-checks.mjs`, `admin-machine-checks.mjs`, `admin-process.mjs`, `admin-continuity.test.mjs`, `build-complete-package.mjs`; updated shared `admin-operations-browser.mjs`, `full-auth-fixture.mjs`, `gateway-login.fixture.mjs`.

Evidence directory: `docs/competitions/evidence/admin-connection-2026-10-13/`; authoritative summary `results.json`, browser `browser.json`, process `admin-process.json`, advisors `advisor-delta.json`, build `build.json`, syntax `syntax.json`, and `shared-regression/`.

[Runbook and exact commands](ADMIN-CONNECTION-RUNBOOK-2026-10-13.md).

## Remaining release gates

- Reconcile eventual target provider roles/extensions/Auth version, owners and real-data constraints. This exact local stack is not an empty-database or directly deployable Cloud migration. Private identity/image/room candidate release work remains separate; it was not silently bundled.
- Public Championship reads and identity services still use their separate existing adapters in the local harness. The standalone Admin process has no broad-pool fallback. Main deployed routing/hosting is unchanged.
- Real TLS/private networking, secret manager/service identities, provider JWKS rotation, external monitoring/shared ingress limits and receipt retention/archival remain hosting work. The final permission/ban table fence needs load/latency/deadlock testing; it is deliberately short but not benchmarked.
- Review the existing Security findings; complete any required cosmetic reward adapters; approve the first real Gift/week/timezone/winner/reward/promotional budget.
- Explicitly authorized Staging, physical-device/load tests and target rollback review, then separate Production/real-data approval. None performed here.

# FAMO WEEKLY GIFT CHAMPIONSHIP — ADMIN OPERATIONS LOCAL CANDIDATE

Historical source checkpoint; superseded by [the verified local checkpoint](ADMIN-OPERATIONS-LOCAL-CHECKPOINT-2026-10-13.md).
Date: 2026-10-13
Status: SOURCE IMPLEMENTED; FULL-STACK VERIFICATION BLOCKED BY DISK CAPACITY.
Baseline commit: 1a05424b598cf518da6110e5d51a51775425f4fb
Branch: codex/weekly-gift-continuation
Candidate tag: codex/competition-admin-operations-candidate-20261013

No Production, Cloud migration, deployment, real competition, real user, or real economy mutation.

## Candidate behavior

- Approve system-promotional Coins liability before publication. Required liability is the sum of every configured Coin award times its eligible rank range, on both boards. Decimal strings retain bigint precision.
- Immutable approval identity: competition ID + saved draft revision + exact server-derived configuration. Saving requires a new approval, including text-only saves. An identical retry returns the original approval; conflicting reuse fails closed. Approval itself does not credit any wallet.
- Publish only a future draft with current approval, eligible catalog Gift, ready local reward kinds, and configured Sender/Receiver rewards. Publish atomically writes the execution budget, acceptance window, publication record and scheduled transition. Coins/VIP are the only connected local reward candidates; cosmetics block publication.
- Local Admin exposes approve, publish, start, freeze, prepare award records, grant/retry one award, confirm all receipts, and archive. Operations remain manual. The existing acceptance-v1 cutoff and finalizer lock order are preserved.
- Completion checks expected awards from frozen results/configuration, including awards not yet reserved. It cannot succeed merely because every currently-created grant has a receipt.
- Status shows approved liability, spent Coins, separate Sender/Receiver award rows, pending/granted states, receipt timestamps and lifecycle history. It omits recipient IDs, names, private photos and VIP expiry. Reward commands accept only stored grant identity and load frozen context server-side.
- Final leaderboard delivery status requires the server's durable completion event and completion timestamp. Final rankings alone do not imply reward delivery.
- Same-session draft continuity remains in place. A stale workspace response cannot replace a newer saved draft; operations are disabled while a draft is dirty or status cannot be verified.

## Security changes (source only, not yet runtime verified)

See [the notice written before implementation](ADMIN-OPERATIONS-SECURITY-NOTICE-2026-10-13.md).

The new private schema is famo_competition_ops. The installer checks the exact foundation guard predecessor and replaces only its scheduled/settled transition gates, retaining owner/ACL. It reuses the existing private NOLOGIN grant host role. New functions use empty search_path and revoke client execution/table access.

| Operation | Required existing authority |
| --- | --- |
| Read status | Verified live Auth session + view |
| Approve budget / prepare / grant | View + review + actual existing Admin |
| Publish / start | View + publish |
| Freeze / finish / archive | View + review |

Each request uses the existing signed local GoTrue verification/session bridge and transaction rechecks. Rechecks detect revocation committed during tested wait points once the planned tests run; they do not serialize revocation through COMMIT.

Existing Gift acceptance hooks, Staff resolver, VIP activation/guard, wallet/reward authority and Auth bridge source files are unchanged in this candidate. Database preservation assertions exist in the installer and test harness, but have NOT yet run for this candidate.

enableOperations defaults to false in the HTTP handler and managed local service. App.jsx, default unavailable adapter and endpoint-null Admin bridge remain unchanged. No route was added to a deployed API or active migration.

## Verified this turn

- 31/31 pure JavaScript tests passed: draft/session continuity, ranking contract and completion evidence, bigint ranks/scores, Top 50 vs configured winner positions, lifecycle presentation and draft validation.
- Edited Admin JSX transformed successfully in memory with esbuild, zero transform warnings.
- New server/test modules passed Node syntax checks and focused ESLint with their real runtime globals.
- git diff --check passed.
- Exact source anchors for the two guard substitutions matched the foundation.

These are source/pure-model checks, not SQL, browser, device or Production proof.

## Runtime blocker and honest limits

The first attempt started a fresh owned loopback PostgreSQL and real pinned GoTrue, but failed while restoring the existing full A11 baseline with SQLSTATE 53100:
could not extend file "base/5/3256": No space left on device

The new operations SQL installer had NOT been reached. The owned failed fixture was stopped/cleaned by its harness. Reproducible dist/Vite caches in this worktree were removed; no user data, other checkout, Docker volume or unrelated server was deleted.

A subsequent test preflight found insufficient capacity (about 60 MB free) and stopped before starting services. New full-stack tests now require at least 512 MB free; about 1 GB headroom is requested.

NOT VERIFIED:
- New SQL syntax/runtime, permission denials, lock races, budget/publication atomicity and retry.
- New complete real Auth/Admin browser flow or screenshots at 320/390/1280.
- New before/after database advisors and protected authority assertions.
- Full application build/PWA output and broader database regressions.

The last reward checkpoint's passing results/advisors are historical and are not reused as proof of this candidate.

## Prepared full-stack test coverage

tests/competitions/admin-operations.mjs composes real local GoTrue + PostgREST + full A11 baseline + accepted local hardening/Gift/reward candidates. It tests:
- disabled route defaults, Origin/JWT enforcement, private schema/table/function ACLs;
- view/publish/review/Admin separation and rejection of client actor input;
- insufficient/missing/stale budget, concurrent exact approval replay and conflicting reuse;
- unavailable cosmetic authority and inactive Gifts;
- atomic publication failure and dropped HTTP response after COMMIT;
- permission revocation during publication and VIP lock waits;
- actual Gift units, retry deduplication, activation timing, cutoff, finalizer timeout and frozen-result replay;
- missing grant reservation detection, grant rollback, dropped success response and concurrent reward retry;
- immutable completion/archive, actual refresh/logout, and unchanged Security definitions/advisors.

tests/competitions/admin-operations-browser.mjs then uses the actual AuthContext, ProtectedRoute and Admin surfaces for password login, draft refresh continuity, delayed account switch, approval invalidation, lifecycle/grants, permissions and English/Arabic 320/390/1280 layouts.

Prepared tests are not passing evidence until executed.

## Resume locally

After disk capacity is restored, from this exact worktree:

```powershell
$env:COMPETITION_PG_BIN='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.vercel/phase-a-postgres/minimal/pgsql/bin'
$env:COMPETITION_PLAYWRIGHT='C:/Users/Yousef/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:COMPETITION_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/competitions/admin-operations.mjs
node node_modules/vite/bin/vite.js build
```

Fix failures, inspect actual browser screenshots, inspect advisor delta, and run impacted SQL/Auth regressions sequentially. Preserve historical evidence folders. Do not mark this candidate LOCAL READY until those checks pass.

## Files

New:
- server/competitions/local-candidate/20261013071726_competition_admin_operations_local_candidate.sql
- server/competitions/local-candidate/install-operations.mjs
- server/competitions/local-candidate/operation-commands.mjs
- src/features/competitions/AdminOperations.jsx
- tests/competitions/admin-operations.mjs
- tests/competitions/admin-operations-browser.mjs
- tests/competitions/operations-model.test.mjs

Changed:
- server/competitions/local-candidate/authenticated-http.mjs
- server/competitions/local-candidate/local-service.mjs
- server/competitions/local-candidate/published-reads.mjs
- src/features/competitions/AdminCompetitions.jsx
- src/features/competitions/admin-api.js
- src/features/competitions/CompetitionViews.jsx
- src/features/competitions/model.js
- src/features/competitions/competitions.css
- tests/competitions/full-auth-preview/main.jsx (opt-in local header only)
- tests/competitions/reward-execution.fixture.mjs (optional no-seed mode; existing default retained)

Evidence: evidence/admin-operations-2026-10-13/. Manifest records the candidate source hashes.

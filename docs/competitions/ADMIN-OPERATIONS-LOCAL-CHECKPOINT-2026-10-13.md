# FAMO WEEKLY GIFT CHAMPIONSHIP — ADMIN OPERATIONS LOCAL CHECKPOINT
Date: 2026-10-13
Status: LOCAL SQL / AUTH / ADMIN BROWSER VERIFIED
Source candidate: 6617e4e18f53a10afad332f01a2b9328653db8cc
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-admin-operations-local-20261013

Local only. No Production access/mutation, Cloud migration, deployment, real users, real budget approval or real reward execution.

## Outcome

The candidate now passes the full local path: approve the current saved budget, publish, start, freeze accepted Gift rankings, prepare rewards, grant Coins and VIP, confirm every receipt, and archive. The real Admin surface drives these operations against disposable PostgreSQL, real GoTrue and PostgREST with synthetic accounts.

C: had 35,920,400,384 bytes free at the initial check (about 35.9 GB); 35,718,934,528 bytes remained at the final capacity check. The old disk blocker is cleared. The installed Docker engine was started for the local tests; no Docker update or data cleanup was performed.

## Confirmed bug fixed

AdminOperations previously passed an undefined approval condition to a button helper whose default was enabled. This made “Publish locally” appear enabled before approval. The server already rejected publication without approval. The UI now requires approval.current === true. The real browser test confirms disabled before approval, enabled after approval, disabled while dirty, and disabled after a new save until reapproval.

Test corrections:
- Enter the real deferred Gift acceptance trigger before holding its transaction across the deadline. Merely opening/executing a Gift transaction does not establish acceptance or acquire its finalization lock.
- Inspect private accepted entries only after returning to the fixture owner. Application-role denial remains intact.
- Compare VIP tier using its actual database text representation.
- Use the current browser session after global logout, which correctly invalidates the initial setup session.
- Wait for prepared grant rows, rather than the expected-award counter that already exists before preparation.
- Capture a screenshot and visible text if a future browser run fails.

## Executed evidence

| Check | Result |
| --- | --- |
| Full A11 + real GoTrue/PostgREST + operations + browser | 23/23 scenarios passed |
| Foundation and repository PostgreSQL regression | 30/30 Node tests passed (28 cases + 2 parent tests) |
| Authenticated HTTP/Staff regression | 14/14 Node tests passed (13 cases + parent; isolated signed-JWT fixture) |
| Pure model, draft continuity and presentation | 31/31 passed |
| Final direct Vite/PWA build | Passed; 3,232 modules, 32 precache entries |
| JSX transforms / modified test syntax / diff whitespace | Passed |
| Database Advisors | 601 before / 601 after, same finding keys: 11 ERROR + 590 WARN |
| Existing protected functions/authority | 672 definitions preserved; authority assertion passed |

The unchanged advisor findings are baseline findings, not a clean bill of health for the entire application. Older dependency browser-data and Node deprecation notices appeared during the harness run; no package upgrades were introduced.

[Full results](evidence/admin-operations-2026-10-13/results.json), [browser measurements](evidence/admin-operations-2026-10-13/browser.json), [Auth regression](evidence/admin-operations-2026-10-13/auth-regression/http-results.json), [verification](evidence/admin-operations-2026-10-13/verification.json), [source/evidence hashes](evidence/admin-operations-2026-10-13/manifest.json).

## Permissions, atomicity and retries

- Operations remain opt-in; wrong Origin, forged tokens and private SQL access fail closed. Browser input cannot choose actor or reward context.
- View/publish/review permissions and actual Admin reward authority are checked independently.
- Missing, insufficient, stale or conflicting budget approval cannot publish. Cosmetics without an adapter and inactive Gifts also block publication.
- Publication rollback leaves no budget, acceptance window or publication receipt. Lost HTTP success and concurrent retries create only one durable publication.
- Revoking publish authority while waiting for a lock rolls the command back.
- Acceptance-v1 finalization lock contention returns retryable conflict. Replaying freeze retains identical final data.
- Missing reward reservations prevent completion. Review-only Staff cannot prepare or grant rewards.
- Injected receipt failure rolls back Coins. Lost success and concurrent grant retries pay once.
- Revoking reward authority during VIP profile-lock wait prevents extension. A later valid retry preserves the higher tier and cannot extend twice.
- Finish/archive replay remains idempotent; public leaderboard delivery status derives from durable completion.
- Real provider refresh succeeds; provider logout rejects old operations. The separate HTTP regression covers forged/expired tokens, account bans and session revocation during a lock wait.

The existing accepted gift_acceptance_v1 contract remains unchanged. The lock test explicitly distinguishes logical acceptance before COMMIT from a transaction that has merely started. This checkpoint does not reintroduce transaction-start created_at as scoring authority.

## Browser and mobile evidence

Actual application AuthContext, ProtectedRoute and Admin components run in the local test entry, with real local provider login/refresh/logout:
- Unapproved publication disabled; approval enabled only by the server.
- Dirty draft survives refresh; saving invalidates approval.
- Delayed privileged status cannot return after switching to a viewer account.
- Real lifecycle and separate Sender/Receiver pending/granted receipts.
- Permission revocation removes operations and grant buttons.
- No browser page exceptions and no attempted external requests.

English and Arabic budget/lifecycle controls fit viewport widths 320, 390 and 1280; document scroll width equals each viewport. Receipt layout also passes 320/390/1280. Nine screenshots were captured. Arabic 320, English 1280 and receipt 320/390/1280 screenshots were visually inspected for legibility and clipping. These are headless Edge viewport checks, not physical-device tests or a served Production-build test.

![Arabic budget at 320](evidence/admin-operations-2026-10-13/screenshots/budget-ar-320.png)
![Completed local receipts at 390](evidence/admin-operations-2026-10-13/screenshots/receipts-390.png)

## Security scope and remaining gates

The [pre-implementation Security notice](ADMIN-OPERATIONS-SECURITY-NOTICE-2026-10-13.md) still describes the installed candidate. This verification required no additional Gift, Staff, VIP, Auth or wallet authority changes. The local installer changes only the Competition guard's previously closed publication/completion gates and adds its private operations schema, retaining the guard owner/ACL and existing authorities.

App composition still uses the unavailable default adapter and an endpoint-null Admin bridge; enableOperations remains false by default. No Production publish/grant capability is connected.

Remaining before rollout:
- Separate approval of the exact Security/Competition candidate and Production preflight/migration/deployment plan.
- A scheduled server executor/operational recovery path; this checkpoint uses manual authenticated local actions.
- Approved cosmetic grant adapters before those reward types can publish.
- Production-specific budget authorization/configuration, observability and rollback verification.
- Broader legacy advisor remediation remains separate.
- ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

VIP COMPETITION REWARD CONTRACT = CLOSED. Its previously authorized local grant candidate is reused; no Production VIP state was touched.

## Exact source changes in this verification

- src/features/competitions/AdminOperations.jsx — require explicit current approval before enabling publish.
- tests/competitions/admin-operations.mjs — causal acceptance-lock witness and actual VIP tier type.
- tests/competitions/admin-operations-browser.mjs — session ownership, preparation wait and failure diagnostics.
- This checkpoint, historical candidate pointer and evidence under evidence/admin-operations-2026-10-13/.

The previous source-only checkpoint remains available at tag codex/competition-admin-operations-candidate-20261013. All owned test containers and temporary clusters were stopped/removed by their harness. The local Docker engine remains available.

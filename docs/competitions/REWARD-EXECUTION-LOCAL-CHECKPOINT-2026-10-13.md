# FAMO WEEKLY GIFT CHAMPIONSHIP — REWARD EXECUTION LOCAL CHECKPOINT

Date: 2026-10-13
Branch: codex/weekly-gift-continuation
Base: b78a7ef94b0ab39125199d797fddbd39a1e4fdf8
Intended local tag: codex/competition-rewards-local-20261013
Final revision: the commit resolved by that tag.

## Result

**22/22 focused integration checks passed.** Foundation, Repository and Gift regressions total **59/59 Node entries** (parent entries included).

Local VIP and promotional Coins reward candidates now consume immutable gift_acceptance_v1 results. The successful economic mutation, audit records and unique Competition receipt commit together. The deployed application remains unavailable; no HTTP Grant/Publish endpoint, autonomous reward worker, Production adapter, Cloud migration or real reward was enabled.

- VIP COMPETITION REWARD CONTRACT = CLOSED
- VIP GRANT ADAPTER = LOCAL CANDIDATE; PRODUCTION NOT CONNECTED
- COINS FUNDING = SYSTEM PROMOTIONAL WITH APPROVED PER-COMPETITION BUDGET
- COSMETIC REWARD GRANT AUTHORITY = UNAVAILABLE
- ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

The previous "VIP adapter not implemented yet" records describe earlier checkpoints. This new local candidate is the continuation authorized by the user's instruction to start the reward implementation package.

## Security and authority

[Change notice written before implementation](REWARD-EXECUTION-SECURITY-NOTICE-2026-10-13.md).

New private schema famo_competition_rewards stores frozen grant context, receipts and Coins budget approvals. A NOLOGIN/NOINHERIT/NOBYPASSRLS role receives explicit EXECUTE only on the private entry functions; it receives no table privileges. An actual verified Admin session and explicit Competition review permission are both required. Review-only Staff, ordinary users, forged tokens and direct client RPC/table access are denied. The server bridge checks the real GoTrue session and refresh family again before COMMIT. Revocation/logout while waiting on a recipient row rolls the grant back. A final authorization check is not a lock serializing every concurrent revocation through COMMIT; completed grants are not retroactively undone.

This is an authenticated local server candidate. It is not a new client permission or an approved unattended worker. Existing PUBLIC-granted functions remain a property of the archived schema; this package neither expands nor broadly revokes their privileges.

The installer verifies original VIP/Wallet function bodies, owner and ACL against the archive; all existing public/famo_private functions, relation authority, policies and triggers are compared before/after. Gift, Staff, VIP guards and Wallet functions are not modified by the reward package.

## Grant identity and exactly-once effect

Identity uses competition, Sender/Receiver board, recipient, frozen rule and reward ordinal. It excludes request count, retry count, settlement attempt and current VIP tier. The full expected context must match on retries; changed recipient, tier, duration or ordinal fails closed.

The accepted-at result table remains distinct from the historical strict-settled-at foundation. This package does not relabel timestamps or populate the old grants/results with a different contract. New reservations reference accepted_results directly. Frozen source scores, ranks and reward configuration are rechecked before first execution.

One grant is processed per transaction. A committed receipt survives response loss and is returned unchanged on replay. Receipt insertion failure or disconnect before COMMIT leaves no economic effect. Unsupported kinds never produce a success receipt. The entire competition stays settlement_pending: no false "all rewards delivered" marker.

## VIP behavior

- Higher/equal active tier retains that tier and adds the prize duration.
- Higher reward tier upgrades while retaining the existing remaining time.
- Current entitlement is read under the profile lock; a concurrent authorized upgrade is preserved.
- Existing activate_vip_plan and its calendar-day arithmetic/timezone are preserved. UTC formatting applies only to immutable cutoff context serialization.
- No downgrade, shortened expiry or deferred lower-tier entitlement.
- Inconsistent/disabled future entitlement or unavailable/deleted recipient fails without consuming the award. Repair/policy remains a separate authority decision.
- Receipt records original prize, effective tier, prior/resulting expiry, Admin actor, attempt and grant time.

## Coins funding and accounting

The user explicitly chose system promotional funding with an approved budget for every competition. Budget approval must cover the full configured maximum Coins liability, including all prize positions and both boards. The budget is immutable; exact approval replay is safe, conflicting reuse is rejected.

The budget row serializes distinct Coin grants. The existing ensure_wallet/add_reward path performs the credit; an explicit competition_reward wallet event, reward_history metadata and the durable Competition receipt commit together. Gems remain unchanged. No treasury is invented and no administrative manual-top-up event is mislabelled as a competition award.

In this local settlement package, budget approval is exercised on frozen synthetic cycles. The future Publish path must require an approved budget before activation. That integration, and any revision/cancellation policy before publishing, remain unimplemented; this checkpoint does not authorize launching an unfunded competition.

## Evidence

[Focused integration results](evidence/reward-execution-2026-10-13/results.json) use the full archived A11 composition, the accepted A11/view hardening, real local GoTrue, PostgREST, trusted Gift functions and PostgreSQL, with synthetic accounts and balances.

- The focused suite covers real Gift -> immutable final Sender/Receiver results -> reservations -> VIP/Coins receipts; Gift replay and a post-deadline successful Gift do not duplicate/change the frozen ranking.
- VIP higher/equal/upgrade/expired/absent cases; concurrent same-grant retry; distinct grants; concurrent existing VIP upgrade.
- Conflicting context, cross-series access, review-only/ordinary actors, forged tokens, deleted recipients, inconsistent entitlement and unsupported cosmetic kinds.
- Receipt-write rollback, socket loss before COMMIT and actual lost COMMIT CommandComplete after success.
- Permission revocation/logout during lock wait, refresh, original receipt replay and immutable history.
- Coins missing/insufficient/conflicting budget, concurrent duplicate/distinct grants, atomic history/balance rollback and final cap reconciliation.

The final focused run passed all 22 checks. The source/authority comparison preserved 672 pre-existing public/famo_private functions after installing the existing local predecessors.

Existing regressions also passed: foundation 16/16 Node entries, repository 14/14 entries, Gift integration 29/29 entries. The initial parallel foundation bootstrap failed for disk space before tests began; rerunning that suite alone passed. Gift regression also covers exact start/end microsecond cutoff, finalizer lock/retry and real local PostgreSQL immediate crash recovery. [Fresh Gift evidence](evidence/reward-execution-2026-10-13/gift-regression/integration-results.json) is separate from the preserved historical checkpoint.

No UI files changed, so no new screenshots, device claim or frontend build claim. Source syntax and focused Node ESLint checks are run on the new modules.

## Advisor interpretation

Before/after reports retain every finding: **11 ERROR / 560 WARN before, 11 ERROR / 590 WARN after**. The 30 additional warnings are all multiple_permissive_policies for the new role. Actual table and column ACL checks denied every listed action; SELECT attempts were also executed and denied. No new ERROR or finding in the private reward schema was reported. The composition adds a restricted server role, so the Advisor enumerates existing PUBLIC policies for another role. The resulting performance warnings must be checked against actual table and column ACLs; they are not silently suppressed or fixed by changing unrelated policies. [Delta](evidence/reward-execution-2026-10-13/advisor-delta.json) and [privilege review](evidence/reward-execution-2026-10-13/advisor-triage.json) contain the exact dispositions. Remaining legacy ERRORs are not a Production clearance.

## Remaining release work

1. Connect budget approval to the actual pre-publication lifecycle and freeze an approved first-week reward package.
2. Approve the deployed host/roles/Auth contract; wire Admin publish/freeze/review and the worker's retry/audit lifecycle. Preserve current private execution boundaries.
3. Provide actual catalog/ownership/grant authority for Vehicle, Accessory, Profile Frame and Title/Badge before configuring those prizes for a real launch.
4. Join per-grant receipts to user/Admin reward status and complete settlement only after every required grant succeeds. This package deliberately does not pretend that partial prizes complete the competition.
5. Reconcile fresh target schema drift, perform staging/load/device rehearsal, prepare rollout/rollback/monitoring, and obtain explicit Production approval.

There is no new VIP Product decision to reopen. The still-missing cosmetic authority and release wiring are explicit gates, not fake local implementations.

## Files and reproduction

- server/competitions/local-candidate/20261013044135_competition_reward_execution_local_candidate.sql
- server/competitions/local-candidate/install-rewards.mjs
- server/competitions/local-candidate/reward-commands.mjs
- tests/competitions/reward-execution.fixture.mjs
- tests/competitions/reward-execution.mjs
- this report, the Security notice, and evidence/reward-execution-2026-10-13/

Use the existing local COMPETITION_PG_BIN and pinned provider images, then run:

    node tests/competitions/reward-execution.mjs
    node --test tests/competitions/foundation.test.mjs
    node --test tests/competitions/repository.test.mjs tests/competitions/gift-integration.test.mjs

Run database suites sequentially when disk space is constrained. Test-created services are stopped and owned clusters removed; unrelated local services/data are not cleaned. No remote database URL is accepted. [Exact files and hashes](evidence/reward-execution-2026-10-13/manifest.json).

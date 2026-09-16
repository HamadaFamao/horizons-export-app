# Phase A — Release index

**Current: [Production release, 2026-09-16](production-release.md).** All 32 approved migrations and the isolated frontend are deployed; the defined Production gate passed. Broadcast Core has not started.

The following text is preserved historical implementation context, superseded by the release report.

# Phase A — Implementation checkpoint (not release approved)

Latest continuation details and test boundaries: [continuation-20260915.md](continuation-20260915.md).

## Status

Local implementation and isolated tests only. **Do not deploy this partial migration set or frontend yet.** No Production mutation has been performed. Phase A is not complete and no Broadcast Core work has started.

The user approved disabling unverified Coin/package purchases, preserving operational Admin/Agent recharge, and refusing Spin cancellation/refund after start. The subsequent decisions are also approved: Trivia may cancel after start only before financial finality, with a single atomic refund; simulated VIP activation is disabled while legitimate entitlements and authorized Admin activation remain.

On 2026-09-15, a focused live trigger inspection confirmed that Chat's `send_gift_secure` records `gems_awarded` but does not credit recipient Gems. The user explicitly **deferred changing Chat recipient Gems to a separate review**. Preserve that existing effect for now; no retrospective credits. This is an intentionally deferred financial behavior finding, not a verified fully working recipient payout.

## Implemented locally

| Migration | Changes |
|---|---|
| `20260915181443_phase_a_community_message_security.sql` | Adds `global_messages.request_id`; unique sender/request and sender/date indexes; `send_community_global_message(uuid,text,uuid)`; removes own direct INSERT policy and API writes including column grants. The RPC derives actor/cost, checks room access, locks sender wallet, enforces 100 Coins / 100 Unicode characters / five minutes, handles retries, and commits debit/message/wallet_events together. |
| `20260915181737_phase_a_purchase_and_spin_guards.sql` | `purchase_recharge_package(integer)` returns explicit unavailable, with no credit. `cancel_spin_session(uuid,uuid)` binds caller, validates original session owner and waiting state, atomically refunds once and records wallet_events. Already cancelled requests replay safely. |
| `20260915182306_phase_a_pk_score_provenance.sql` | Adds private RLS-protected `pk_gift_applications`, `apply_pk_gift_event` trigger on room gift events, and read-only `get_live_room_pk_score`. Removes API execution of arbitrary `increment_live_room_pk_score` and direct PK/event writes. Preserves existing scores; no historical recalculation. **Depends on closing all gift/ledger ingress bypasses before release.** |
| `20260915182456_phase_a_privileged_helpers.sql` | Restricts arbitrary/test helpers to service_role; extends existing staff-authority trigger to guard `profiles.admin_role` because `is_admin()` trusts it. Does not replace legitimate Admin recharge RPCs. |
| `20260915183057_phase_a_spin_settlement.sql` | Adds `selected_winner_id`, authorized create/start RPCs, hardened join/leave/finish, API write revocation on Spin state/players. Server owns uniform winner selection; frontend animation remains. Preserves fee/prize formula. Stakes/refunds/winnings are audited. Repeated finish cannot pay twice. Migration refuses cutover with a legacy spin in progress. |

Restricted helper signatures:

- `add_reward(uuid,integer,integer,text,jsonb)`
- `add_reward_points(uuid,integer,text,jsonb)`
- `convert_gems_to_coins_test(uuid,integer)`
- `grant_user_reward(text,integer,boolean)`
- `process_referral_commission_on_recharge(uuid,integer)`
- `request_gem_withdrawal_test(uuid,integer)`
- `save_ludo_move(uuid,uuid,integer,integer,integer,integer,integer,uuid,integer,integer,boolean,uuid,integer)`
- `update_balance_with_audit(uuid,integer,text,text)`

The current checkout has no caller invoking those helpers except the unused exported `RewardsContext.addPoints` path. The current Ludo client uses `move_ludo_piece`, not `save_ludo_move`. External callers still require release verification; a local search is not proof that integrations do not exist.

Frontend changes cover direct purchase/VIP notices, Community message RPC/retry/error handling, PK score reads, and Spin/Trivia authorized server actions. Admin top-up and Agent transfer frontend implementations are unchanged. `CoinPacksSection` keeps packages visible with an explicit unavailable notice instead of a simulated wait. No payment provider is introduced.

## Evidence and limits

- `functions-before.json`: 486 live function definitions/signatures and effective anon/authenticated EXECUTE flags, captured read-only before this work.
- `catalog-before.json`: live schema/constraints, table privileges, policies, triggers and views; no application rows or wallet balances.
- `tools/test-phase-a-foundation-db.mjs`: 34 passing isolated PostgreSQL/PGlite scenarios at this checkpoint. Uses captured column/check/unique definitions; external FKs omitted; auth and room access mocked. Covers messages, retry/cooldown, failure rollback, API/column grants, helper restrictions, admin_role protection, PK provenance/replay, Spin stakes/refunds/winnings and forged actors/results.
- `tools/test-community-message-client.mjs` plus existing Share/viewport/Collaboration/Room gateway suites: 32 passing Unit/Regression tests.
- `tools/test-room-gift-recipient.mjs`: 11 existing gift regression checks pass against their original isolated fixture. This is not proof that the full gift/agency chain passes the new security cutover.
- ESLint scoped to changed application files: zero errors, 19 Hook warnings in the large pre-existing Room/Spin components. No assertion that the entire repository has zero warnings.
- Latest frontend Vite/PWA build passed (3079 modules, 1m49s). Output is local under `.vercel/phase-a-review-dist`; never promote it while this checkpoint is incomplete. Main assets: `index-f4ff3751.js`, `index-719552ef.js`, `index-9169cb3d.css`.
- Native PostgreSQL 17.11 on loopback passed four two-connection Trivia races: settlement/refund in both lock orders, duplicate settlement and duplicate refund. `tools/test-phase-a-native-concurrency.mjs` uses synthetic fixtures and actual overlapping transactions. Full production foreign keys/triggers are not represented by that fixture. No real LiveKit/device test, deployed-bundle verification, real-account financial action, or Production smoke test was performed.

## Remaining mandatory work before wallet cutover

This is a concrete release gate, not a deferred optional cleanup list:

- Close direct wallet mutation and indirect credit via mutable ledger/reward/funding inputs. Do not revoke wallet UPDATE alone and call the system protected.
- Complete gift trigger-chain integration and retry coverage after the local ingress guards. Verify no alternate agency/event/catalog route can fabricate financial inputs. Preserve the explicitly deferred Chat Gems behavior.
- Protect mutable gift catalog, agent top-up/transfer/purchase tables, reward tables and other source-of-funds inputs while preserving authorized Admin operations.
- Harden remaining Race/Ludo RPCs and mutable state. Actor-only checks must preserve legitimate delegated autoplay for left team members; do not trust a browser-selected winner, state, stake, fee or refund marker. Integrate the local Trivia/Slots/Crack guards with the final wallet cutover and full production constraints/triggers.
- Close alternate entitlement/role changes through profiles, subscriptions and VIP helpers including all remaining indirect VIP sources. Existing VIP state must not be downgraded or rewritten.
- Validate Recharge Agent balance locking, duplicate transfers and once-only referral commissions; preserve existing percentages and Admin/staff permissions. Check withdrawal hold/split/cycle/finalization/refund paths and legitimate daily rewards under real API roles.
- Review deployed Edge callers and indirect function dependencies before final permission revocation; do not treat the 486-function snapshot as a completed security review.
- Implement/test the approved Live role contract without enabling Broadcast Core. System Global Event producer inventory remains in the parent plan; trusted server event delivery is not yet activated and must remain distinct from paid Community messages.
- Run full economic integration tests and real multi-connection race tests. Rehearse migration/rollback against a representative isolated database with real constraints/triggers and API roles.

## Deployment procedure once all gates pass

1. Refresh live function/ACL/column-grant snapshots and diff against baselines; stop on drift. Check migration history and actual active game state. Preserve existing data and source history.
2. Rehearse all migrations together; verify valid Admin, Agent, Gift, Agency and Rewards paths, failure rollback, duplicate settlement/refund, and old/new client compatibility.
3. Split additive endpoint introduction from privilege cutover where needed. Current files are review units, **not yet a zero-downtime rollout script**: they combine RPC creation and privilege removal. Prepare a coordinated secure cutover and friendly stale-client upgrade handling before applying them.
4. Check table sizes and lock risk for existing-table indexes. Use separate concurrent-index migrations if needed; do not place CONCURRENTLY inside BEGIN/COMMIT.
5. For Spin, let pre-existing active spins finish. Never manufacture a winner, refund after start, or overwrite active data to satisfy a migration precondition.
6. Deploy only an isolated approved source snapshot. Verify actual loaded Production JS/CSS and Service Worker behavior, then controlled approved account smoke tests. Record migration IDs, assets and rollback target.
7. Stop after Phase A for review; do not start Broadcast Core.

## Rollback procedure

No migrations have been applied, so current Production requires no rollback.

Before live activation, unused additive objects can be removed in reverse dependency order on a test database. Never remove `request_id`, message audits, PK application records, or selected winners after real usage without a reviewed data-retention plan.

After security cutover, rollback means restoring the last **compatible secure** application/server build or temporarily closing the affected write action. Do not automatically restore the unsafe wallet grants, helper EXECUTE privileges, direct PK increments, simulated purchase credit, or browser refunds from the baseline snapshots. Those snapshots are forensic/reference material, not an executable safe DOWN migration.

If Community messaging fails, disable its send endpoint temporarily while retaining rows/idempotency keys/audits. If Spin startup fails, prevent new sessions/spins and retain the secure finish/cancel paths for already valid sessions. Never regenerate a selected winner, reverse paid prizes automatically, or re-enable post-start refunds. Preserve ledger and version history throughout.

An emergency ACL restoration would reopen confirmed vulnerabilities and requires an explicit security decision; it is not the normal recovery path. Phase A must not be labelled complete until this procedure has been rehearsed with the final integrated migration set.

## Current continuation checkpoint (2026-09-15)

Additional local review units, not applied to Production:

- `20260915185127_phase_a_trivia_financial_finality.sql`: private RLS-protected `trivia_financial_finality` audit marker; shared session lock for finish/cancel; original solo/team prize formulas; authorization; atomic refund; replay results; missing wallet/audit errors roll back everything. Legacy finished sessions are never adopted as unpaid. Private copy of the legacy formula cannot be called by API users.
- `20260915185137_phase_a_vip_activation_guard.sql`: profile entitlement guard; Admin/service-only activation checks in both VIP RPCs; replace self-subscription INSERT policy with Admin authorization. Existing rows unchanged. Direct online activation frontend now displays unavailable.
- `20260915185833_phase_a_daily_rewards.sql`: actor binding and per-profile claim serialization; preserve existing daily points/streak and fixed XP amounts; protect rewards/history/daily_rewards writes and audit XP claims.
- `20260915190151_phase_a_trivia_state_authority.sql`: atomic creation, ordered server question transition, presentation-only question RPC, bound once-only answers with server-measured elapsed time, authenticated audited join/leave, direct state/score/refund write denial, no answer-key/history leak. No score/prize formula change. **Cutover refuses existing waiting/active legacy Trivia sessions**; review/finish those before rollout, never auto-refund or invent a winner.
- `20260915190927_phase_a_recharge_serialization.sql`: Admin authorization on legacy top-up and compensation paths; wallet/Agent/request locking; protect direct funding-table writes; atomic failure if referral payee wallet is missing. Preserves operational rate/rounding. Full withdrawal cross-path and request-id retry tests still required.
- `20260915191550_phase_a_gift_ingress.sql`: actor/account/block/room/catalog checks; zero-Coin earned gifts must use owned Bag route; atomic quantity failure; restrict direct ledgers/inventory writes. Chat and Bag recipient credit behavior intentionally unchanged. Five isolated ingress tests pass; complete trigger-chain and Admin catalog permission integration before release.
- `20260915193930_phase_a_slots_crack_authority.sql`: binds the actor, validates Slots room access, serializes Crack session creation and wallet debit, prevents direct game-state/history forgery and protects Crack pricing. Existing odds and payout formulas unchanged. Five isolated contract tests pass; request-retry and full integration remain separate gates.
- `20260915195144_phase_a_ludo_team_resignation.sql`: user-approved correction to the existing Team resignation branch. Terminate without a winner only when both teams are empty; otherwise continue while both have players, or use the unchanged 90-percent team settlement when the opposing team is empty. No historical changes. Four isolated behavior regressions pass, including original-bug reproduction, no duplicate payout and unchanged classic mode. **This is not full Ludo security hardening.**

Current tests: 34 foundation + 37 extended economy contract + 4 Ludo behavior cases pass in isolated PGlite databases. Four additional native PostgreSQL concurrent Trivia scenarios pass. These counts do not certify full economic integration or Production security. Scoped frontend ESLint has zero errors and two existing Trivia Hook warnings. Latest frontend Vite/PWA build passed as listed above. No deployment or commit.

### Rollback additions

Retain `famo_private.trivia_financial_finality`, all wallet events and financial history after any live use. A frontend rollback must retain the secure Trivia RPC integration; never restore browser refunds. Do not restore self-service subscription INSERT or unrestricted entitlement mutation. If gift ingress needs a rollback, disable only the failing delivery endpoint while retaining its ledgers and safe grants. Do not re-enable free catalog redemption without inventory. Before deployment, rehearse these compatible recovery paths against the full integrated database; current snapshots are not safe automatic DOWN scripts.

The Ludo branch correction changes only future calls to `resign_ludo_game`. It creates no schema or data changes. Before live use, its previous function definition is available in the captured baseline for isolated rehearsal; restoring that definition reintroduces the known premature-termination bug and is not the recommended production recovery. After live use, preserve all completed results and paid prizes; use a reviewed forward correction or temporarily stop new affected sessions instead of replaying financial history.
# Latest gate checkpoint

The [Final Pre-Deployment Gate](final-predeployment-gate.md) supersedes the prior
checkpoint: 32 local migrations, bounded Race manual-review isolation, atomic failure/
retry and compatibility checks complete. No Production cutover has been performed.

See [2026-09-16 current state](checkpoint-20260916.md): 31 local migrations rehearsed,
31 native checks, no Phase A Production deployment. Historical sections below are
earlier checkpoints and do not override the current blocker list.

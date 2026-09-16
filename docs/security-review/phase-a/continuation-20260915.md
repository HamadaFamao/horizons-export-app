# Phase A continuation — not a release approval

**Latest checkpoint (2026-09-16):** both decisions below were approved. Four exact
legacy sessions have now been reconciled on Production without moving money;
the funded Norge Race remains untouched because financial evidence is ambiguous.
Account Migration guard is local; 27-migration combined rehearsal passes.
See [current evidence and remaining blockers](legacy-reconciliation-and-migration-guard.md).
Older “pending decision” statements below are historical checkpoints, not current status.

This checkpoint supersedes older test counts in README.md. No Phase A migration,
Production deployment or commit has been performed. Broadcast Core remains out of scope.

## Approved financial decisions

- Reset refunds only the actual funding source: wallet debit/hold or Cycle reservation.
- Paying a partial request does not close the Cycle. Close once its entire balance is paid.
- Agency Gifts retain 20 percent commission. New first gifts now fund the Cycle consistently.
- Separate wallet-held funds from gift commission provenance; do not recalculate or compensate historical balances.
- Detailed Chat Gifts / Chat Gems financial behavior remains deferred. Retry protection does not introduce recipient Gems into that path.
- Legacy `admin_approve_gem_withdrawal` must calculate only; Agent compensation happens after confirmed payment, once. User approved this timing correction during the continuation. Existing rates and historical balances remain unchanged.

## Additional local review units

- `20260915201512_phase_a_room_lock_atomic_charge.sql`: existing room lock plans charged server-side, atomically, with stable request IDs. UI no longer directly writes Coins. Nonfinancial broadcast failure must not present a confirmed payment as failed.
- `20260915202204_phase_a_withdrawal_funding_provenance.sql`: funding-source records and once-only source-correct reset. Unclassified legacy requests require review.
- `20260915202826_phase_a_board_game_authority.sql` and `20260915203248_phase_a_board_game_state_cutover.sql`: authorized Ludo/Race server actions, financial finality and protected game state. UI uses the new create/start/team RPCs. Existing active legacy sessions prevent cutover.
- `20260915204436_phase_a_withdrawal_settlement_finality.sql`: request and Cycle settlement audit records; finalization requires confirmed payment; partial payments retain holds; exact hold validation; atomic audit failure.
- `20260915204922_phase_a_withdrawal_entry_serialization.sql`: direct/Agent split and batch workflows share profile/request/split lock ordering with reset. Existing compensation formula retained.
- `20260915205839_phase_a_staff_permission_sources.sql`: remove direct permission-table/column writes while preserving Admin RPCs; fix nullable legacy role authorization; internal wallet initializer is no longer a public arbitrary-user lookup.
- `20260915210200_phase_a_gift_request_idempotency.sql`: one retry-safe gift entry reuses existing gift engines. Original public gift mutations are denied to API roles. Request results persist transactionally with gift effects. Current active UI callers use `giftRequest`.
- `20260915211007_phase_a_agency_gift_funding_sources.sql`: immutable opening funding evidence and once-only per-gift commission records; first-gift correction; Cycle finalization releases only actual wallet holds. Existing balances are copied as baseline, never recomputed.

## Verification at this checkpoint

| Suite | Result | Limit |
|---|---:|---|
| Foundation (including staff-source checks) | 39 pass | Isolated PGlite fixture |
| Extended Trivia/VIP/Rewards/Recharge contracts | 37 pass, previous run | Not rerun with every later migration |
| Ludo approved branch | 4 pass, previous run | Behavior fixture |
| Room lock | 8 pass, previous run | Isolated fixture |
| Withdrawal source | 7 pass, previous run | Isolated fixture |
| Board-game authority | 10 pass, previous run | Isolated fixture |
| Withdrawal finality and direct/Agent split chain | 11 pass | Actual RPC definitions; external FKs/unrelated triggers omitted |
| Gifts / recipient / Agency trigger chain | 9 pass | Actual two sent_gifts triggers; full FK cutover and native gift races still required |
| Native PostgreSQL withdrawal races | 4 pass | Two real connections, before later Agency funding-source extension; rerun required |
| Native PostgreSQL Trivia races | 4 pass, previous run | Synthetic fixtures |
| Gift / Room Lock client request tests | 4 pass | Stable request ID, response loss and source isolation |
| Scoped ESLint | 0 errors, 38 Hook warnings | Reviewed application files only |

The refreshed local Vite/PWA build passed: 3081 modules, 3m49s, assets
`index-efe01926.js`, `index-d9d166df.js`, `index-9169cb3d.css`. These results are
not a combined-migration rehearsal, complete economy certification or Production verification.

## Historical data compatibility

Read-only Production inspection found seven open Cycles, three with positive balances.
The three funded Cycles had no matching opening snapshot. Current commission creation
explains why a snapshot cannot be required for every Cycle. Preserve their actual current
balance as legacy Cycle funding; do not fabricate wallet holds or repair old missing first-gift amounts.
Zero-balance historical Cycles may contain old snapshots; they do not authorize releasing
historical wallet holds. Such historical reconciliation belongs to explicit financial review.

## Still mandatory before release

- Finish alternate withdrawal/compensation/approval entry paths, including whole-request Admin payment confirmation and actual disbursement provenance. A calculated `payout_coins` amount alone is not proof of payment; reset guard still needs alignment with the complete payout cutover.
- Secure remaining Cycle-opening helpers and economic source tables without breaking legitimate preferences or Admin controls.
- Complete wallet direct-write cutover, live/deployed Edge dependency review and indirect economic permission checks.
- Complete System Global Events / Live authorization contract without implementing Broadcast.
- Complete all gift-path/quantity/Bag coverage, actual FK/trigger integration and native concurrency with the final migration set.
- Review multi-recipient gift retry intent and obsolete unused `giftUtils.sendGift` signature separately from the deferred Chat Gems amounts.
- Test all migrations together, prepare secure stale-client rollout and rehearse forward recovery. Do not deploy the broad dirty checkout.

## Recovery constraints

Retain funding, gift-request, commission and settlement ledgers after any real usage.
Never restore vulnerable API wallet grants, direct financial-source writes or unauthenticated
helpers as rollback. Pause only an affected write endpoint or forward-fix it while preserving
financial/audit records. No current Production rollback is needed because this work is unpublished.

## Subsequent local additions / remaining check

- `20260915212003_phase_a_wallet_and_funding_cutover.sql`: deny all API wallet writes (including explicit column grants), protect Cycle/snapshot/withdrawal funding tables and wallet-backed view mutations. Preserve only existing membership preference/removal columns under existing RLS. Add scoped split reads.
- Gift integration now passes 12 cases including Room quantity, Post gift, and the wallet/source write cutover. Post gifts preserve their existing post-specific history and recipient reward; no new Agency commission rule is invented. Its test fixture's `post_gifts.id` identity metadata still needs live confirmation.
- `20260915212749_phase_a_cycle_open_authority.sql`: local authorization/serialization changes for Cycle opening. Fix the Agent collection CTE to update the owner's wallet once (subtract spendable Gems and add the combined hold in the same UPDATE). Preserve all collected amounts. Tests pending.
- Supabase connector returned `Internal error`. Read-only access subsequently recovered through `supabase db query --linked --project-ref`. No Production mutations have been attempted.

## Refreshed continuation (2026-09-16 local time)

- Added `20260915213106_phase_a_legacy_withdrawal_authorization.sql`: Admin-only approval, no payment during approval, durable whole-request payment evidence, once-only compensation, shared funding finalization, and source-correct rejection. Pending external payment proof blocks refund until Admin rejects that proof. Calculated `payout_coins` alone no longer prevents legitimate reset. Proof submission preserves the valid `approved` request state rather than writing a status forbidden by the Production CHECK constraint.
- The two obsolete `recharge_agent_mark_withdrawal_paid` overloads have no current frontend/Edge callers. API execution is revoked; definitions/history are retained. Current split proof/batch and Admin UI paths remain available.
- Withdrawal integration: **16 passing** local cases, including real Admin UI RPC, Agent proof submission, proof-required compensation, cross-endpoint replay, refund protection and rollback of both top-up and confirmation evidence on failure.
- Cycle opening: **5 passing** isolated tests. Full modern tier helpers and broader concurrency are still not represented by this total.
- Gift chain: **12 passing** isolated cases. Production metadata confirmed `post_gifts.id` is `GENERATED ALWAYS`; fixture corrected accordingly.
- **25 migrations pass together** in `tools/test-phase-a-combined-db.mjs` against the captured 138-table schema with constraints/FKs, refreshed indexes/identity/generated metadata, functions, views, triggers, policies and grants. Auth platform services are synthetic. Actual full-chain scenarios pass for authenticated Profile Gift → sender debit → recipient Gems → first Agency commission → replay; Admin recharge; Agent transfer; VIP Admin activation / unauthorized denial; admin_role escalation denial; daily reward duplicate claim. This is local verification, not a complete security gate or Production verification.
- Refreshed Production metadata confirms all three positive open Cycles have zero monthly snapshots, so the approved legacy Cycle baseline does not invent wallet-held funding. Existing withdrawal requests are three Paid and one Rejected; there are no Pending/Approved requests needing funding-source adoption at this snapshot.

### Production cutover decision still pending

Read-only preflight found five legacy game sessions rejected by the migration's deliberate cutover guard:

| Game | Room | Created UTC | State | Players | Entry price |
|---|---|---|---|---:|---:|
| Trivia | Laila | 2026-08-29 | active | 1 | 0 |
| Ludo | Farah | 2026-04-25 | waiting | 0 | 100 |
| Ludo | Hi | 2026-05-11 | waiting | 0 | 100 |
| Race | Farah | 2026-04-25 | waiting | 0 | 100 |
| Race | Norge | 2026-04-23 | waiting | 1 | 100 |

User was asked whether to authorize a bounded review/cancellation of these exact five sessions or finish them manually. **No answer received at this checkpoint; no cancellation or refund executed.** An entry price is not proof that an unrefunded stake exists. Any refund requires original-debit and no-prior-refund evidence. Never automatically cancel future sessions or alter finished results.

Phase A remains **incomplete and unpublished**. Outstanding work includes the remaining economic/Edge entry inventory, System Event / Live security contract, multi-recipient UI retry scope, expanded full-chain game/Bag tests and final native races/Production gate. Do not use the combined migration success as release approval.

### Subsequent verified hardening

- `20260915220437_phase_a_remaining_economic_entrypoints.sql` closes the obsolete unauthenticated Cycle-close helper (no remaining callers), prevents manual closure of funded/unsettled Cycles, removes API execution of trigger-only routines, and rejects NULL conversion inputs while preserving rates. Existing PK lifecycle calls are serialized and authorize room management/access. PK finish derives the winner from trusted server scores and server end time, ignoring forged browser winners; no PK gameplay or payout rules are added.
- The combined rehearsal now applies **26 migrations** successfully. Added full-schema PK checks: ordinary score mutation and foreign/early finish are denied; server result ignores a forged winning side; repeated finish preserves the same result.
- Native PostgreSQL withdrawal suite: **7 passing two-connection races**, including whole-request confirmation/confirmation, confirmation/reset, and manual confirmation/compensation. The harness requires a fresh dedicated synthetic database; rerunning without reset correctly fails fixture PK insertion, not an application regression.
- Multi-recipient Room Gifts keep operation IDs for the full pending send across partial response loss and retries. Concurrent duplicate submissions share one in-flight operation. No direct wallet writes or new gift amounts. **7 client request tests pass.** Scoped ESLint on the helper and Room Gift Panel: **0 errors, 1 pre-existing Hook warning**.
- Foundation rerun: **39 pass**. Extended Trivia/VIP/Rewards/Recharge/Gift-ingress/Slots/Crack rerun: **37 pass**. These are isolated suites in addition to the explicitly listed combined scenarios; do not describe every scenario as full-schema/concurrency-tested.
- Latest local Vite/PWA build passed, **3081 modules, 1m52s**. Assets: `index-dc86f157.js`, `index-489f9dbb.js`, `index-9169cb3d.css`. No deployment or commit.
- Room-lock alternate-function scan found no pre-existing lock-mutating RPC overload in the captured definitions. The remaining `RewardsContext.addPoints` references the now-internal helper but has no actual feature caller; valid daily reward claims use the preserved server claim RPCs.

Remaining gate: deployed Edge verification/complete indirect caller closure, System Global Event / Live authorization contract, expanded game/Bag and native gift integration, the pending bounded legacy-session decision, safe release isolation and Production validation. Chat Gems, historical reconciliation and commercial economy changes remain explicitly deferred.

### Deployed Edge review and second pending compatibility decision

Downloaded the nine deployed Edge Functions through the Management API into the ignored `.vercel/phase-a-edge-review` directory, without overwriting local source or deploying. Relevant deployed versions: `admin-account-migration` v3, `admin-identity-manager` v3, `livekit-token` v16. Both Admin endpoints authenticate the bearer token with `auth.getUser` and check protected `v_staff_users.can_manage_users` / legacy `profiles.isadmin` before service-role actions. The account migration calls the already service-only `admin_migrate_account` RPC. The deployed Voice gateway binds token identity to the authenticated user and calls `room_voice_access` before issuing credentials.

**Pending product decision, not yet changed:** `admin_migrate_account` merges Coins/Gems/progress but omits `gems_on_hold`, and reassigns withdrawal request owners without migrating the new immutable funding provenance. This could lose held value or make a valid pending withdrawal fail its funding check. User was asked to approve refusing account merge only while either account has unresolved wallet holds/withdrawals/Cycles, retaining normal settled-account migration; alternatively, explicit held-funding transfer needs separate approved implementation. Do not apply an assumed decision.

`get_current_agency_cycle` is an existing placeholder returning OK, not a financial writer. `quick-worker` generates Trivia questions using OpenAI, does not mutate wallet/economy tables, and lacks in-handler user/rate-limit checks; this is a separate infrastructure-abuse finding, not proof of a protected-wallet bypass. No claim that the whole deployed Edge platform passed a security audit.

Two required decisions remain unanswered at this checkpoint: bounded handling of the five legacy sessions, and account merge with unsettled funds. No Production changes, game cancellation/refund, deployment or commit has occurred.
# Superseding checkpoint

[2026-09-16 current gate](checkpoint-20260916.md) contains the latest tests, additional
catalog/audit protections, partial-withdrawal index correction and remaining blockers.

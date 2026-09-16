# Phase A checkpoint: legacy reconciliation / account migration

2026-09-16. **Not a final gate approval.** Phase A migrations remain local,
without frontend deployment or commit. The explicitly approved four-session
reconciliation below is the only Production mutation in this continuation.

## Five legacy sessions

| Game / session | Owner | Evidence before | Current result |
|---|---|---|---|
| Trivia `38413cb4-33ca-4da9-949e-3a1679df16a8` | Joe. #200152 | active, 1 player, zero entry/prize, no winner | finished without payout |
| Ludo `7ac3ba40-7d24-4df6-a7af-c09dcb341d9d` | Farah #200154 | waiting, never started, 0 players, entry 100, no winner/prize | cancelled without refund |
| Ludo `29f4dc63-0352-4422-b635-e006757cbf65` | Mahmoud #200385 | waiting, never started, 0 players, entry 100, no winner/prize | cancelled without refund |
| Race `3ba53859-0b22-4593-919e-7c42367715fe` | Farah #200154 | waiting, never started, 0 players, entry 100, no winner/prize | cancelled without refund |
| Race `1a56cca5-06d5-4ec1-9689-150952ebb112` | Mr.x #200166 | waiting, never started, 1 player, entry 100, no refund marker | **unchanged: financial ambiguity** |

The four reconciled sessions have no linked wallet financial event. Empty games
have no current participant obligation; free Trivia has no stake/prize obligation.
`reconcile-four-zero-obligation-sessions.sql` is an exact-ID server transaction,
not a generic cancellation endpoint. It locks sessions/players, rejects changed
status/price/roster/prize/evidence, writes before/after `audit_log` entries atomically,
and skips an already audited final state on retry. No wallet changes, prize,
refund, player deletion, historical commission changes or generic refund RPC calls.
Trivia's existing cancellation convention is `finished`; no status constraint changed.
Production readback confirms four final states, four audit records and identical
player rows. No Phase A schema migration was applied as part of reconciliation.

### Funded Race remains a cutover blocker

Room Norge `bbcb63d6-f229-4f40-b87a-cefcb3e1a3b2`; owner/player
`9a74a93d-1aa2-4426-86d8-bdc20974cc8e`. Session created
`2026-04-23T16:38:18.692717Z`, player joined `2026-04-23T16:38:34.046543Z`.
Seat 1, position 0, no start/final/cancellation/winner/prize/left/refund markers.
No linked `wallet_events` or game `audit_log`, no participant `balance_audit`,
and no wallet audit trigger were found. The old join RPC deducts and inserts a
player atomically but writes no financial ledger. With the historical permissive
write paths, that player row alone cannot prove an unrefunded 100 Coin obligation.
Current wallet balance would not establish it either. An authoritative historical
ledger/backup is needed; the user has been asked. No settlement was guessed.

## Local migration 27

`20260915233642_phase_a_account_migration_pending_finance.sql` retains the existing
merge implementation privately and exposes only the service-role wrapper. Existing
deployed Edge authentication/staff checks remain unchanged. API roles cannot call
the private implementation or finance helper.

The wrapper checks BOTH accounts: wallet holds, reserved funding, pending withdrawals
and Agent proofs, open funded Cycles, unsettled monthly member earnings, pending
recharge/Agent batches and Spin/Trivia/Ludo/Race ownership or participation.
Unknown purchase/batch states fail closed; the actual settled Agent state
`finalized` is allowed. No amounts/formulas are changed and no obligations cancelled.
There is no permanent blocked flag: completing the obligation permits a new attempt.
Existing frontend `accountMigration.js` displays the returned friendly error.
The old Edge dry-run is an informational count only; execution rechecks eligibility.

The rare Admin merge uses transaction-scoped `SHARE ROW EXCLUSIVE NOWAIT` locks
on the relevant source tables. An in-flight writer returns a friendly busy result;
new writes cannot interleave with the guarded merge. Reads remain available.
**Tradeoff:** the lock footprint is broader than the two accounts. Unrelated
financial traffic can delay Account Migration, and writers may briefly wait while
it executes. This is not a claim of per-account scalable locking. Keep this visible
in the pre-deployment review and do not deploy without the remaining gate.

## Verified this continuation

- Combined captured-schema rehearsal: **27 migrations pass**, including actual
  account merge body/FKs/triggers/API grants. Source/destination holds, withdrawal,
  Cycle and game block without changing balances; released obligations allow merge;
  repeat merge is denied; finalized Agent batch does not permanently block.
- Native PostgreSQL: **4 passing lock-contract checks** using independent connections.
  Running writer blocks; committed hold blocks; released hold allows; financial
  writes cannot enter guarded merge window; destination also checked. Native test
  uses a merge probe; actual merge semantics are tested in the combined suite.
- Reconciliation: two test groups pass (transition/retry/audit/player preservation;
  changed evidence causes complete rollback). Isolated fixture retains CHECK/PK,
  omits unrelated FKs; actual Production run/readback is separate evidence.
- Rerun: **16 withdrawal integration**, **12 gift-chain integration**, **7 client
  request regression** tests passed. These are not complete financial concurrency
  coverage or a final Phase A certification.

## Recovery and remaining work

Preserve reconciliation audit. Do not automatically reopen old sessions or invent
monetary rollback; none of these four operations moved money. After releasing the
account guard, forward-fix or temporarily pause Account Migration if needed. Never
restore the unsafe unguarded merge as a normal rollback. Preserve financial history.

Phase A is still open: ambiguous funded Race, remaining full economic/indirect
entry closure, System Event/Live authorization contract gate, expanded game/Bag/
gift native races, secure release isolation and old-client compatibility remain.
The earlier 26-migration/native tests are prerequisites, not release approval.
Chat Gifts/Chat Gems review stays deferred; Agency stays 20%, no historical backfill,
Agent compensation only after confirmed payment once. No Broadcast Core.

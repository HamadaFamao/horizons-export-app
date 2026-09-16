> Approved and executed 2026-09-16. Current state: [Production release](production-release.md). The pre-deployment evidence below is preserved as reviewed.

# Phase A — Final Pre-Deployment Gate

2026-09-16. **Local candidate ready for approval of the controlled cutover below.**
No Phase A migration, frontend deployment or new commit has been made. Production
still has the old economic permissions. This is not a Production security verdict.
Broadcast Core has not started.

## Bounded Final Evidence Check: Race

Session `1a56cca5-06d5-4ec1-9689-150952ebb112`, owner/participant Mr.x #200166,
room `bbcb63d6-f229-4f40-b87a-cefcb3e1a3b2`.

Read-only live evidence at `2026-09-16T01:20:09Z`:

- Session created April 23 at 16:38:18.692717Z; participant joined 16:38:34.046543Z.
  Still waiting, entry 100, one player. No start, finish, cancellation, winner,
  prize, departure or refund marker.
- No session-linked `wallet_events`, game `audit_log` or `admin_audit_log` record;
  no participant `balance_audit`. Bounded participant/time-window/Race event checks
  also returned none. Reward history contains unrelated signup/daily-login records.
- No separate live game settlement/transaction ledger appeared in the inspected
  public/private financial-table inventory. No wallet audit trigger exists.
- Available physical backup metadata lists September 9–15 only; PITR is disabled.
  These are not April before/after wallet snapshots. Backup contents were **not**
  restored/read: the available CLI exposes list/restore, not historical row browsing.
  A restore of Production was neither necessary nor performed. Later backups might
  retain older data; metadata alone cannot prove that such evidence exists or is absent.
- Dashboard Logs access redirects to sign-in in the current browser; no authenticated
  historical Logs interface is available in this session. No assertion that all
  possible external/retained logs are empty. No April logs/export was provided locally.

**Conclusion: historical financial outcome is undetermined.** The participant row
alone does not prove a 100-Coin debit or that a refund remains owed. No Refund,
Prize, settlement or balance correction was manufactured.

Evidence files (ignored local artifacts): `phase-a-race-final-evidence.json`,
`phase-a-race-backups.json` under `.vercel/`.

## Approved fallback implemented locally

`20260915202759_phase_a_legacy_race_manual_review.sql` is deliberately ordered before
the unpublished board-game authority migration. No previously applied migration was
renamed or edited on Production.

- Exact session/player snapshots must still match; changed evidence aborts the whole
  transaction for review. If the row is absent in a clean environment, no fake session
  is created.
- Set only the session lifecycle status to `legacy_manual_review`. Do not set
  cancelled/refunded/paid timestamps or a financial-finality marker.
- Store full original session and player snapshots, reason, classification and
  `financial_outcome=undetermined` in the private, RLS-enabled
  `famo_private.legacy_game_manual_reviews`; one primary key per game/session.
- Write one before/after `audit_log` event. Replaying the quarantine does not duplicate
  it. All existing participant rows and their financial fields remain unchanged.
- Guard triggers reject session/participant insert, update, reparenting or deletion
  touching the quarantined ID, including trusted row-writing jobs. API roles cannot
  remove the guard record. Deliberate DBA DDL is not claimed to be technically impossible.
- New and preserved old Race entry points cannot join/start/refund/pay this state.
  The old/current client active-session query selects waiting/playing only, so it will
  not resume this historical game. A new legitimate game in the same room still works.
- Pending-finance Account Migration guard includes this status, so the affected
  account cannot be merged around its unresolved obligation.

**Production remains waiting until the approved cutover applies this migration.**
This fallback resolves the release blocker by isolation; it does not resolve the
historical money question. Any later manual settlement requires separate evidence,
authorization and an audited procedure. Never simply clear the guard to replay a game.

## Current verification

| Evidence | Result |
|---|---|
| Full-schema rehearsal | **32 migrations pass**, including the historical Race fixture, actual indexes/FKs/triggers/policies and API roles |
| Atomic cutover failure/retry | Injected failure before COMMIT rolls back permissions, schema, quarantine, audit and migration history; retry commits all 32 |
| Changed historical evidence | Abort without changing lifecycle or retaining partial quarantine |
| Quarantine API/row protections | Existing Race RPCs, new start, direct writes and trusted row mutation/deletion denied; wallets/players preserved; one audit on replay |
| New native PostgreSQL cutover race | Legacy Join waits for quarantine COMMIT then fails without debit; legacy cancel cannot refund; repeat adds no audit |
| Native coverage carried forward | Earlier 31 native checks passed; the new cutover scenario is additional, not a claim all 32 were rerun this turn |
| Existing DB coverage | 139 isolated/integration cases previously passed; combined full-schema coverage above rerun with the final migrations |
| Client regression rerun | **12/12 pass**, Gift/Room Lock and Community request retry behavior |
| Secured recovery rehearsal | Pause Gift ingress, preserve money/history, resume the same secured endpoint, replay without a new debit, wallet writes remain denied |
| Isolated frontend artifact | 19 explicit Phase A files over verified last-release source; Build passes, ESLint 0 errors/105 warnings; no frontend edits since this build |
| Read-only live drift | **486 function bodies and effective anon/authenticated EXECUTE flags match** the captured baseline |
| Live release baseline | All six checked public assets match the last approved Sharing release |

Auth and external platform services remain synthetic in database rehearsals. This is
not a real-account Production transaction test. Pending post-deployment checks include
actual Admin/Agent/Gift/game workflows and loaded JS/Service Worker verification.

Current live preflight: zero Phase A migrations applied; the quarantined candidate
is the only active historical Race. A separate waiting Spin has zero players and is
untouched; waiting Spin is supported by the existing hardening. No spinning Spin,
active Trivia or active Ludo appeared in this read. Always repeat before deployment.
The withdrawal-index table is approximately 180 KiB; the largest inspected lock target
is profiles at approximately 1.22 MiB. Small size does not eliminate lock contention.

## Backward compatibility and controlled cutover

Current legitimate endpoint signatures and business amounts are retained wherever
safe. New clients use server-authoritative creation, requests and settlement; Admin/
Agent recharge, subscriptions, Rewards, Gifts and Agency tests pass locally.

**A cached pre-Phase A client is not transparently compatible with revoked unsafe
writes or old Gift RPCs. It must reload to the new release.** These old calls are
tested to fail closed; never restore wallet privileges or add an unsafe fallback to
keep an old tab working. The Service Worker auto-update setting alone does not prove
all existing tabs have reloaded. Approval of this cutover includes this refresh boundary.

Proposed execution after approval:

1. Repeat read-only drift/history/game-state preflight. Stop on drift or new in-flight
   states incompatible with the migration checks. Never reconcile an unrelated session
   automatically. Recheck the exact Race evidence before quarantine.
2. Use a coordinated economic-write cutover window. Do not promise uninterrupted
   transactions in already-open old tabs or zero lock time. Reads/general browsing are
   not intentionally disabled, but DDL locking can briefly delay access.
3. Generate/review `.vercel/phase-a-release/cutover.sql` using
   `tools/prepare-phase-a-cutover.mjs`. It applies the reviewed 32 units plus their
   migration history in **one transaction**. Existing Phase A history aborts the bundle;
   do not combine it with `db push` or apply it twice. The live history column contract
   was checked: extra fields are nullable. No automatic Production execution in the tool.
4. Apply only after approval, then deploy the isolated frontend artifact. Refresh
   clients; verify actually loaded JS/CSS and Service Worker, not only deployment status.
5. Run the agreed controlled Production security/legitimate-flow smoke tests and verify
   the Race guard/audit, unchanged balance/player fields and no settlement receipt.
6. Produce the release report/commit once verified, then stop. No Broadcast Core.

The atomic bundle has lock/statement timeouts. Any failure before COMMIT is a complete
rollback, not a partially applied security state. Do not rerun unchanged after a timeout
without inspecting the blocking operation.

## Recovery after activation

- Retain the secure database boundaries, review guard, funding/settlement/request
  ledgers and audit history. Do not roll the app back to an incompatible unsafe build.
- Forward-fix or restore a compatible secure artifact; pause only affected **new**
  economic requests while preserving legitimate finalization of existing obligations.
- The tested Gift containment operation revokes only authenticated EXECUTE on
  `send_gift_request(uuid,text,jsonb)` and later restores that same secured grant;
  no direct-wallet or legacy-helper grants are restored.
- Do not rebuild the former paid-request unique indexes, reopen this quarantined
  session, delete history, or guess inverse balance changes.

## Remaining known/deferred items and verdict

No additional local blocker was found in this continuation once the **approved
quarantine and refresh-required cutover** are used. Production approval and actual
Production verification remain mandatory; Phase A is not described as deployed or
the entire economy as proven secure.

- Chat Gifts/Chat Gems detailed financial review remains explicitly deferred.
- Historical Race outcome remains manual review, isolated from automatic economy.
- Legacy signup Referral trigger and existing Bag wallet-reward semantics remain
  visible for the final financial pass; do not re-enable/recalculate them here.
- Current Agency Referral caller binding is secured locally; original 5% Recharge
  referral rate is distinct from the unchanged 20% Gift Agency commission.
- Live/System Global Event security contract is documented; browser events have
  not become server-authoritative and Broadcast runtime has not been implemented.
- Previously recorded `quick-worker` infrastructure-abuse controls and the wider
  Economy/Gifts/Games/Recharge/VIP commercial review remain separate work.
- Account Migration uses disclosed broad fail-fast locks and still blocks the manual
  review account. No claim of scalable per-account locks or automatic resolution.

Await user approval before applying migrations, deploying or beginning another phase.

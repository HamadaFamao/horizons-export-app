# Phase A — local security gate checkpoint, 2026-09-16

**Not approved for Production cutover. No Phase A deployment or commit.**
Read-only live check confirms **zero Phase A migrations applied** and the unresolved
legacy Race remains `waiting`. No new Production mutations were made in this continuation.
The four zero-obligation reconciliations from the previous continuation remain separate
from the unpublished security release.

## Additional corrections and reason

| Migration | Scope | Preservation |
|---|---|---|
| `20260916002324_phase_a_recharge_catalog_authority.sql` | Protect `recharge_packages` and discount-tier authority. The package conversion helper influences Agent compensation; public catalog editing can indirectly alter money. | Public package reads and authorized Admin editing; no price, package, rate or historical change. |
| `20260916002559_phase_a_financial_audit_destructive_privileges.sql` | Revoke destructive SQL privileges on financial/audit/authority inputs. RLS does not protect TRUNCATE. | Existing row policies and legitimate operations remain; no claim of an exposed REST TRUNCATE route. |
| `20260916004723_phase_a_partial_withdrawal_index.sql` | Both `uq_withdraw_one_active_per_user_cycle` and `uniq_gem_withdrawal_active_per_cycle_user` incorrectly include final `paid` requests, blocking withdrawal of the remaining Cycle balance. Remove only final `paid` from their predicates. | One pending/approved request remains enforced. `paid_by_recharge_agent` remains blocking until confirmation. Existing history, held amounts and 20% commission unchanged. |

The index correction implements the already approved partial-payment decision. It
was discovered by adding the **actual Production indexes** to the combined test,
not by changing the expected financial outcome. Two sequential paid requests can
exhaust one Cycle; two concurrent active requests cannot reserve it twice.

Index deployment is **transactional and blocking, not concurrent**. It has a 5s
lock timeout and 30s statement timeout. Confirm live size/load before cutover; on a
timeout the whole migration rolls back. Do not advertise zero lock impact. For a
larger live table, prepare/rehearse a concurrent replacement procedure before release.

## Verified locally

| Verification | Final result | Boundaries |
|---|---|---|
| Combined schema rehearsal | **31 migrations pass together** | Captured 138 tables, constraints/FKs, indexes, triggers, policies, 486 functions and 30 views; synthetic Auth/platform data, no Production wallets. |
| Isolated/integration DB suites | **139 cases pass** | Nine suites; not 139 native concurrency tests and not all full-schema fixtures. |
| Client retry/request regression | **12 cases pass** | Gift/Room Lock 7, Community Message 5. |
| Native PostgreSQL concurrency | **31 checks pass** | Gift 4, Board games 6, Spin/Community 5, Withdrawal 8, Trivia 4, Account Migration 4; dedicated synthetic databases with independent connections. Fixtures do not include every Production FK/trigger. |
| Vite/PWA Build | **Pass**, 3081 modules | Local source build, not a deployed artifact verification. No application source changed after this build in the final test expansion. |
| ESLint, all `src` | **0 errors / 105 warnings**, 424 files | Warnings remain; this is not a clean-warning claim or a tools-directory lint claim. |

The combined suite now additionally exercises:

- Real Room Lock RPC, room triggers, paid renewal/retry, unlock and reuse of an
  existing valid plan without another debit.
- Room Gifts and Bag with real mic-session trigger, recipient wallet, Agency
  commission and replay. Paid Room gift credits the existing 40-Gem fixture reward
  and 20% commission; Bag preserves its existing event/inventory-only wallet behavior.
  No new Bag reward formula or Chat Gems correction was introduced.
- Actual Admin Cycle opening, owner Gems hold, two partial request/approval/manual
  payment chains, final hold release, unchanged unrelated wallet, replay and refusal
  to refund paid requests. Native test verifies concurrent active-request exclusion.
- Admin catalog insert/update and public read, rejected ordinary-user/anonymous
  catalog mutation and destructive privileges.
- Actual Account Migration function, both-account guards, release after finality,
  repeat rejection; native tests verify writer exclusion during the guarded merge.

Existing successful scenarios include Admin/Agent recharge, approved VIP activation,
daily rewards, wallet write denial, role escalation denial and authoritative PK
finish/replay. This is scoped test evidence, not a claim that every possible economic
path has been proven secure or that Production passed the new controls.

Evidence: `.vercel/phase-a-current-regression-results.json`,
`.vercel/phase-a-combined-current.log`, `.vercel/phase-a-withdrawal-native-current.log`,
`.vercel/phase-a-account-native-current.log`, `.vercel/phase-a-trivia-native-current.log`,
`.vercel/phase-a-current-build.log`, `.vercel/phase-a-eslint-src-current.json`.
Other native test output is in the task tool history; test sources are under `tools/`.
Live read-only confirmation: `.vercel/phase-a-final-readonly-check.json`.

## Blocking / unfinished gate

1. **Historical Race remains financially ambiguous:**
   `1a56cca5-06d5-4ec1-9689-150952ebb112`, Mr.x #200166, room
   `bbcb63d6-f229-4f40-b87a-cefcb3e1a3b2`, waiting, entry 100, one historical participant.
   Existing participant data alone does not prove an actual debit/refund. No
   authoritative linked ledger/backup was supplied. No fabricated refund, prize,
   cancellation or deletion. The board cutover precondition intentionally remains
   unsatisfied. See the reconciliation report for the four separately resolved rows.
2. **Legacy referral finding (current caller investigation completed):** the live `give_referral_rewards()` INSERT trigger
   references absent `reward_history.profile_id`, `reward_type`, `coins`, `description`
   columns. A synthetic referred-user insert fails before committing. Updates of
   `referred_by` are separately disabled by `block_referred_by_changes()`. Do not
   re-enable this legacy 50/20-Coin reward flow or invent historical compensation.
   Current `AuthPage`/`App` use `register_agency_referral` after registration, not a
   profile insert with `referred_by`. `handle_new_user` does not insert that field;
   `JoinAgencyCard` explicitly disables the legacy joining flow. Keep the obsolete
   50/20-Coin trigger finding visible for the final financial review; do not reactivate
   it merely to remove a finding. This is separate from current Recharge referrals.
3. **Stale-client compatibility:** a selected local source candidate is now prepared
   by `tools/prepare-phase-a-release.mjs`: the last Sharing release source plus an
   explicit 19-file Phase A overlay. Home/CMS/collaboration changes are excluded.
   Its independent Vite/PWA build passes (2m53s); candidate-wide ESLint passes with
   0 errors / 105 warnings across 423 files (`.vercel/phase-a-release/eslint.json`).
   All six checked public Production
   baseline assets match the last approved Sharing release hashes. This proves a
   baseline, not a new Production deployment. A real-browser old/new-client cutover
   rehearsal is still required. Existing cached clients using
   direct writes/old Gift RPCs will fail closed after privilege revocation; auto-update
   Service Worker configuration alone does not prove an already-open tab upgraded.
   Never reopen unsafe grants to make an old client work. No deployment from the broad
   dirty checkout and no claim of uninterrupted old-client functionality.
4. **Final recovery/cutover exercise and Production checks remain outstanding.**
   Recheck function/ACL drift, pending operations and migration history immediately
   before cutover; run controlled legitimate-flow smoke tests after approved release.

Additional migration `20260916010303_phase_a_referral_actor_authority.sql` binds
`register_agency_referral` to `auth.uid()`, rejects another account's ID and removes
anonymous EXECUTE. Existing 5% Recharge-referral rate/duration/retry behavior remain;
this is separate from the unchanged 20% Gift Agency commission. No old referrals
are rewritten. Full-schema tests verify self registration, retry, forged-target and
anonymous denial. No automatic reactivation of legacy registration rewards.

A secure recovery rehearsal now passes in the full-schema fixture: revoke Gift
ingress, confirm requests fail with wallets/receipts unchanged, restore only the
secured endpoint, replay the same intent without charge, and confirm wallet writes
remain denied. This is one exercised recovery path, not every possible deployment
failure or a rollback to the unsafe pre-Phase A build.

The Live/System Event **security contract is documented**, not a deployed trusted
event producer or Live token implementation. See `live-system-event-contract.md`.
Browser-generated events remain cosmetic/untrusted; Broadcast Core is not started.

## Rollback and audit retention

No Production rollback is needed for these local migrations. Baseline definitions
are evidence, not an approved script for reopening unsafe permissions.

- Before usage, a failed transactional migration rolls back its own changes.
- After usage, preserve private settlement/funding/idempotency ledgers, paid requests,
  referral history and audit records. Prefer a forward fix or temporarily pause only
  the affected economic write action.
- Do not restore the old withdrawal indexes after multiple paid partial requests;
  rebuilding them can fail and would reinstate the approved-workflow defect. Keep the
  corrected uniqueness rule during application rollback. No record deletion to force
  an old index back into existence.
- Do not restore direct wallet/catalog writes, arbitrary helper EXECUTE privileges,
  browser refunds, test VIP/purchase grants or direct PK scores.
- Account Migration uses broad fail-fast table locks: unrelated concurrent financial
  writes can temporarily prevent a merge; writers can briefly wait during it. This
  operational tradeoff is disclosed and still requires release review.

**Chat Gifts / Chat Gems detailed financial review remains explicitly deferred.**
The existing Bag wallet-reward semantics, legacy referral finding and wider final
Economy/Gifts/Games/Recharge/VIP review must remain visible. `quick-worker` infrastructure
abuse controls remain a separate recorded finding. No financial history rewrite,
payment provider, Broadcast Core or automatic next milestone.

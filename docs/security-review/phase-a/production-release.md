# Phase A — Production release, 2026-09-16

**Phase A complete and deployed for the approved economic-security scope.**
**Production security gate passed. No known remaining Phase A blocker to Broadcast Core.**
Broadcast Core has not started and requires separate approval. This is not an
assertion that the whole application/economy has no remaining security findings.

## Deployment and scope

- Supabase project: `wymywyrdahtahkfxxkkt`.
- All **32 approved migrations**, in the order in `migration-manifest-local.json`,
  committed together with migration history in one transaction. Postflight verified
  all 32 stored SQL statements exactly match the reviewed source files.
- Vercel Production: `dpl_AyRH21ydzrvi7bfVRSrHn9DwYvGf`, READY.
- URL: https://getfamo.com/
- Immutable deployment: https://famo-bl7cdt503-famomediaproduction-1558s-projects.vercel.app
- Build: isolated last-approved Sharing source plus **19 Phase A application files**.
  Unrelated dirty Home/CMS/Collaboration changes were not deployed. No Edge Function
  deployment was required. Existing Edge authorization contracts remain in place.
  The commit also records the already-deployed `roomGiftErrors.js` dependency,
  previously untracked locally; it is unchanged by Phase A.
- JS `index-b63a1e90.js`, secondary JS `index-deb4dbd0.js`, CSS `index-71755210.css`.
- Production HTML, both JS bundles, CSS, manifest and Service Worker: all six HTTP
  checks returned 200 and identical SHA-256 to the approved local build.
- Commit: the commit containing this report; identify with
  `git log -1 --format=%H -- docs/security-review/phase-a/production-release.md`.
  Machine-readable deployment/migration/artifact evidence: `production-state.json`.

## Actual Production verification

`production-verification.sql` passed **20 checks** under real Production API roles:

- Authenticated direct Coins, Gems and XP writes rejected. No client-writable
  wallet columns remain (INSERT or UPDATE). Wallet reads remain operational.
- Unauthorized admin_role/isadmin escalation, Admin recharge, reward helper,
  balance helper, test conversion, VIP activation, arbitrary PK score, old Gift
  ingress and Account Migration calls rejected.
- Unsafe direct purchase explicitly returns `online_purchase_unavailable`.
- Real Admin recharge, Agent top-up and Agent-to-user transfer succeeded; exact
  intended increment checked, then **all changes rolled back**.
- Admin VIP activation succeeded inside rollback; existing profile restored exactly.
- Trusted Account Migration rejects the quarantined account with pending-finance
  explanation. It remains a temporary financial guard, not permanent removal of migration.
- Tested ordinary user's wallet and profile matched their exact pre-test snapshots.

`production-flow-verification.sql` passed **13 checks**:

- Profile Gift, recipient Gems and request replay without second debit/reward.
- Community message: atomic 100-Coin debit/message, one request/one message,
  five-minute cooldown and 100-character limit.
- Five legacy Race RPC paths reject the quarantined session: join, leave, cancel,
  resign and roll. No board-game financial-finality record created.
- All successful Gift/message/funding test effects rolled back. No real gift,
  notification, entitlement or message from this test was committed. PostgreSQL
  sequence gaps from rolled-back INSERTs are possible; they are not transactions.

Additional live verification:

- **43 exposed economic SECURITY DEFINER entries** have the same effective API
  privileges as the approved full-schema rehearsal. This is an ACL comparison,
  not a claim that every one received a separate positive Production transaction.
- PK direct column UPDATE denied. All 32 migration SQL/history entries match.
- Race guard record and audit count each exactly one.
- Normal Reload kept the signed-in account. Profiles, Friends list, room directory,
  wallet/VIP display, Agency earnings, Recharge Agent panel, Admin Coins, Messages,
  Creator/Podcast entrance and Invitation Center rendered their real account data.
- Plans and Buy Coins retain packages and show temporary online-purchase/activation
  unavailability. No payment provider was added.
- No captured browser console errors in the inspected smoke-test tab.

One verification harness attempt referenced a nonexistent `board_game_state` table.
The actual table is `board_game_finality`. Only the test was corrected and rerun;
no application migration failed, and the failed batch retained no test money/data.

## Legacy Race preservation

`1a56cca5-06d5-4ec1-9689-150952ebb112` is `legacy_manual_review`.
Final before/after readback confirms the **only session-row change is status**;
wallet, participant rows and historical financial fields are identical. No refund,
prize, debit, deletion or guessed settlement. Original snapshots and one audit
record are retained privately. Guard triggers preserve the isolation; future join,
automatic settlement, refunds and payouts cannot proceed through supported paths.
Historical financial outcome remains **undetermined**.

## Verification boundaries and regression evidence

| Layer | Result / limits |
|---|---|
| Approved isolated Build | Pass, Vite/PWA, 2m53s; 19 source/candidate hashes rechecked before release |
| Isolated ESLint | 423 source files, 0 errors, 105 existing warnings |
| Final client/Gift regression rerun | 12 unit/client tests plus 11 isolated Room Gift checks; Node runner reports 13 top-level tests because the Gift suite is one file |
| Earlier isolated/integration DB suites | 139 cases passed; carried forward, not claimed rerun on Production |
| Combined rehearsal | All 32 migrations with captured constraints/indexes/FKs/triggers/policies/grants; injected cutover failure rolls back everything, retry succeeds |
| Native concurrency | Earlier 31 checks plus legacy cutover race; local PostgreSQL, not competing real Production monetary requests |
| Production role/flow checks | 20 + 13 passed with rollback-only monetary effects |
| Production browser/assets | Real signed-in account smoke and six matching assets |

`git diff --check` reports trailing whitespace in captured SQL/existing edited
lines and blank EOF lines in test files. No functional/build failure; deployed
migration text/artifact source were deliberately kept identical to reviewed hashes.

Spin/Trivia/Ludo/Race payout/refund concurrency, Agency 20% commissions, partial
withdrawal cycles and financial-source restoration are covered by the local
full-schema/native suites and the matching applied migrations. We did **not** run
new prize games, pay real withdrawals, or replay historical commissions on Production.
Room/Bag Gift trigger-chain and Agency commission positive coverage is local; the
positive Production Gift exercise was the Profile path. Chat Gems was not redesigned.
Fresh Google login/logout and real Android/PWA device tests were not repeated here;
the existing signed-in browser session survived normal reload.

## Old tabs and Service Worker

The existing tab's first Reload still used `index-64c07abd.js` while its Service
Worker updated. The subsequent **ordinary Reload** loaded `index-b63a1e90.js`.
No manual cache deletion or unsafe compatibility grants were used.

Users with an already-open old tab should Reload; if its update is still activating,
Reload again or close/reopen the tab. Rejected old wallet/Gift writes fail closed.
Old multi-request UI operations may show an error, but cannot directly credit the
protected wallet or bypass server transaction boundaries. Never re-enable old grants.

## Safe recovery / forward fix

1. Before transaction COMMIT: the cutover rollback is atomic (rehearsed). It has
   already committed successfully; do not rerun the cutover bundle.
2. After this release: keep database security, ledgers, quarantine and audit records.
   Do not apply historical vulnerable DOWN grants or restore an unsafe old frontend.
3. For an incident, pause only the affected new ingress and preserve legitimate
   finalization of pending obligations. Investigate from ledger/request IDs.
4. Example previously rehearsed Gift containment: revoke authenticated EXECUTE only
   on `public.send_gift_request(uuid,text,jsonb)`; after a reviewed fix, restore only
   that same secured grant. Never grant client Wallet UPDATE or old Gift helper access.
5. Deploy a compatible secure artifact/forward fix, rerun scoped gate tests and asset
   checks. Do not erase request/finality/history rows or invert balances by guessing.
6. Do not reinstate old paid-request unique indexes after partial withdrawals, clear
   the Race guard, or reopen the isolated session to force recovery.

## Deferred / wider findings (not erased by this release)

- Detailed Chat Gifts / Chat Gems financial review.
- Final Economy/Gifts/Games pass, including recorded legacy signup Referral and Bag
  reward semantics. No historical recalculation or compensation in this release.
- Payment provider integration; Recharge package and VIP/subscription commercial review.
- Race historical financial outcome remains unresolved and isolated.
- System Global Event server-producer implementation: contract only. Existing browser
  events are not claimed server-authoritative; separate from paid Community messages.
- Previously recorded `quick-worker` infrastructure-abuse controls.
- Broader privacy/RLS work remains separate. Post-cutover Supabase Advisors reports
  603 entries, including `v_users_admin` auth-user exposure, disabled RLS on
  posts/post_saves and other legacy tables, security-definer views/functions and
  mutable search paths. These are not 603 newly proved exploits or a clean advisor
  result. Economic table/API write grants were checked separately; broader read/privacy
  findings still require the planned security review before public Beta.
- Account Migration retains the reviewed broad fail-fast locks; unresolved finance
  (including manual review) must finish before migration becomes available again.

**Stop here. Broadcast Core is not authorized by this release.**

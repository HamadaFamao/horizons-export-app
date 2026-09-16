# Famo Live — Phase A Security Gate

Date: 2026-09-15. Original pre-implementation plan; see current status below.

Update: the user approved disabling unverified Coin/package purchases and preserving the server's pre-start-only Spin refund rule. Local implementation has begun. Phase A is not complete or deployed. Trivia cancellation before financial finality and disabling simulated VIP activation are approved. Chat recipient Gems changes are explicitly deferred to a separate review. Current changes, tests, remaining security gates and rollback constraints are tracked in [Phase A implementation checkpoint](security-review/phase-a/README.md). The findings below remain the original planning record.

This document records the approved Live product direction and the pre-implementation compatibility review. No migration, application change, Edge deployment, commit, financial transaction, or Live session was performed during this review. Production findings below come from read-only catalog/function queries against `wymywyrdahtahkfxxkkt`; UI findings come from the current checkout, not a fresh deployed-bundle comparison. These are authorization/code findings, not executed exploits or passing regression tests.

## Approved product boundary

- Authenticated viewers only; Public / Private / Unlisted. Links never confer publishing permission.
- Host plus at most four Guests; Audience is separate, subscribe-only, never modeled as seats.
- Host recovery uses the same broadcast identity and an initial 90-second grace period. Moderators retain only their existing duties, never inherit Host. End cleanly after grace expires.
- Initial measured Beta target: 100 simultaneous viewers per broadcast plus five publishers. Not a claimed capacity or permanent limit.
- Reuse Blur/background replacement later; no Beauty, recording/replay, Live PK, anonymous viewing, recommendation engine, or Global Creator Audio Library.
- Gifts only after the economy gate passes. Music after Broadcast Core. Android hardware behavior requires real devices.
- Phase A only now. B: Broadcast Core; C: interactions; D: creator tools/economy. No automatic advancement.

## Stop conditions found

### 1. Top-ups need a trusted source of payment/approval

`src/contexts/CoinsContext.jsx:61` implements `purchaseCoins(amount)` as client-calculated wallet `upsert`. `src/pages/WalletPage.jsx:92` calls it directly from the coin-pack selector; `/wallet` is registered in `src/App.jsx`. There is no payment verification in this call chain. Existing INSERT RLS may already reject the upsert; this review does not claim successful purchases.

More importantly, deployed `purchase_recharge_package(integer)` checks active agent and package, then inserts `recharge_package_purchases`, `recharge_agent_topups`, and `wallet_events` without a verified payment or manual approval record. The current `RechargeAgentPage.jsx:76` explicitly simulates payment success. This is a deployed source-of-funds gap independent of direct wallet UPDATE.

Decision required: until payment integration exists, should self-service simulated package purchases be disabled with a clear message, while funding continues through existing authorized Admin top-up and Recharge Agent transfer workflows? Recommended: yes; do not invent a new payment system or silently preserve self-awarded credit.

### 2. Game cancellation has conflicting rules

Deployed `cancel_spin_session(uuid,uuid)` permits cancellation only while `waiting`, and compares `created_by` to a supplied user ID instead of binding it to `auth.uid()`. In `SpinGame.jsx:671`, a failed cancellation falls back to direct session termination and wallet refunds, even when the server says cancellation after start is prohibited.

`TriviaGame.jsx:763` performs termination and refunds through separate browser writes. These paths are not safe to preserve as direct updates. Existing cross-user RLS may already make refunds incomplete; no refund was executed here.

Decision required: keep the existing server rule for Spin (refund cancellation before start only), or explicitly authorize a defined post-start cancellation policy? Recommended: keep the server rule. Move valid refunds into an authorized, atomic, once-only server operation; do not make a generic client-supplied credit RPC.

## Verified security findings and affected flows

| Area | Evidence | Required treatment / compatibility boundary |
|---|---|---|
| Wallet direct writes | Live policy `Users can update own wallet` allows own-row UPDATE; broad table privileges exist for API roles | Revoke unsafe table AND column privileges; remove permissive write policy; retain authorized reads and trusted writes. Audit INSERT/DELETE/TRUNCATE too; RLS is not a TRUNCATE guard. |
| Privileged balance helpers | Live `grant_user_reward` has no caller authorization; `update_balance_with_audit` unauthorized branch does nothing; both SECURITY DEFINER and executable by anon/authenticated | Restrict externally callable generic helpers, preserving verified internal/admin callers. Direct-write revocation alone is insufficient. |
| Referral helper | Live `process_referral_commission_on_recharge` accepts user/amount without checking a committed recharge | Make internal-only or require verified recharge provenance and once-only settlement. Preserve existing commission formula. |
| Admin funding | `admin_add_coins_to_user` checks Admin/staff and records wallet_events | Preserve current authorized roles and amounts; test simultaneous debits and audit record consistency. Not yet certified safe end-to-end. |
| Agent transfers | `recharge_agent_send_coins` checks actor, active agent, available credit; writes transfer, wallet events, referral commission | Preserve rates/bonus rules. Audit balance source, concurrency, replay and all writable ledger tables before certification. |
| Gifts / Agency | Existing gift RPCs and sent_gifts triggers drive settlement and agency effects | Preserve catalog price, Gems, agency splits and withdrawal rules. Test entire trigger chain, quantity partial failure, replay, access and legacy overloads. No Live gift integration now. |
| Game settlements | Live `finish_spin_session` trusts supplied winning seat without actor check; `finish_trivia_session` lacks a completed-state/replay guard and actor check in the reviewed definition | Required economy dependencies, not new games. Inventory trusted result source before changing authority; protect against duplicate payouts. Do not declare wallet gate passed while these remain reachable. |
| Rewards | `add_reward_points` accepts client points/type without authorization in deployed body; `RewardsPage` calls `purchaseCoins` but is not registered in current App routes and expects a missing `redeemPoints` export | Separate active reward paths from legacy UI. Do not turn obsolete reward UI into a new feature. Trace live reward triggers and tables. |
| Subscriptions | Current `SubscriptionPage` displays payment-coming-soon; other Admin/VIP grant paths still require inventory | Preserve existing entitlements and expiry. No new payment or VIP rules. |
| PK | `increment_live_room_pk_score` executable by anon/authenticated; no actor validation. `live_room_pk_sessions` has direct API write grants and no RLS policies found | Close RPC and table bypasses together. Existing Room gift handler calls the RPC; simple revocation would break score updates. Replace with ledger-derived, once-only scoring for existing Rooms, preserving score rules. No Live PK. |
| Community Global Messages | Current browser deducts wallet then separately inserts `global_messages`; live INSERT policy checks only sender ID; no table triggers | Replace with one transactional RPC and revoke direct insertion. Preserve templates/custom text; enforce 100 Coins, 100 characters, 5 minutes server-side. |

The catalog scan found wallet-mutating functions beyond the initial audit. This is a dependency inventory, not a claim that every function with EXECUTE privilege is exploitable (trigger-only functions require trigger invocation). Before coding the final revocation migration, review each callable overload, invoker/definer chain, table/view grants, triggers, and deployed Edge callers. Local references alone cannot prove external callers absent.

## Proposed small migration units

No executable SQL is authored yet because the compatibility decisions above are unresolved. Generate migration files through the Supabase CLI when implementation begins; record exact pre-change definitions, ACLs and policies per unit.

1. **Trusted mutation prerequisites.** Retain existing economy tables. Harden generic helper authorization; move valid browser refund paths to specific transactional RPCs. Bind actor to auth.uid(), derive amounts from committed authoritative records, lock settlement state, prevent duplicate payouts. Protect writable funding/reward inputs as well as wallets. Final exact function manifest follows dependency closure and product decisions.
2. **Atomic Community Global Message.** Proposed `send_community_global_message(room_id, text, request_id)` authenticated wrapper with narrowly scoped trusted implementation. Add nullable request ID to existing `global_messages` (historical rows unchanged), unique sender/request key, and `(user_id, created_at)` lookup index. Preserve existing Realtime table and payload fields.
3. **Existing Room PK protection.** Revoke arbitrary score mutation including inherited PUBLIC EXECUTE and direct table writes; authorize lifecycle RPCs. Use authoritative gift-event ID and unique event/session application marker. Preserve existing PK rows/results; no historical replay or score recomputation. Account for legitimate multi-session participation explicitly in the marker key. Existing gift events do not create a new economy ledger.
4. **Wallet privilege cutover.** Remove direct client mutation only after replacement routes pass tests. Revoke table and per-column writes plus destructive API privileges, keeping RLS enabled. Retain verified server/Admin operations through authorized RPCs, not a browser role exception. Privileged helpers and indirectly writable source tables are part of this gate.
5. **Live role contract and System Event contract.** Prepare shared authorization/grant contracts and executable negative tests; do not enable Broadcast Core or change Podcast/Room role semantics. Server-event emission rollout waits for authoritative producers.

Use additive changes; no wallet reset, monetary backfill, deleted history, renamed existing tables, room lifecycle changes or private-chat index changes. Measure affected table/index sizes. Use bounded lock_timeout for metadata changes; build required existing-table indexes CONCURRENTLY in separate migration steps when appropriate, since concurrent index creation cannot run inside a transaction block. Handle invalid interrupted indexes before retry.

## Community message transaction contract

Authenticate; validate current room access; trim/reject empty text and count Unicode characters consistently with PostgreSQL char_length. Never accept sender, cost or timestamps from the browser.

Serialize each sender using the wallet row lock (and consistent lock ordering with other wallet operations). Recheck request ID after acquiring the lock. An identical retry returns the original message without charging or applying cooldown again; a reused key with different room/text is rejected. Check most recent committed sender message against the server clock, including legacy messages at cutover. Reject if less than five minutes have passed; return a retry timestamp.

Check at least 100 Coins; deduct 100, insert message, and append the existing wallet audit event in one transaction. Any later failure rolls back all writes. Keep the original request ID through timeout/retry in the client. No new request ID simply because the response was lost. Return stable error codes for authentication, access, invalid text, insufficient funds, cooldown and request conflict; map to friendly UI.

## Two separate global systems

**Community Global Messages:** user-authored, paid, 5-minute cooldown, existing `global_messages` delivery.

**System Global Events:** current producers found in `LiveRoomPage.jsx` use `global_large_gifts` / `large_gift_banner`: large room gifts (~7574), Spin wins (~10624), Race wins (~10728), Ludo wins (~10864), Crack Egg (~10924), Slots (~10987). Line numbers refer to this checkout. Thresholds and local/global behavior differ; preserve them only after inventorying authoritative rules. Browser payloads are not trusted proof of an achievement.

Proposed server path: committed gift/settlement transaction -> outbox record containing stable event ID, event type, source record ID, version and authorized public payload -> retryable delivery worker -> authorized read/subscription. Unique source/type/version prevents duplicate creation; consumers deduplicate by event ID. Do not accept a client-provided win amount or cosmetic event as provenance. Require private/server-authorized delivery or fetch the authoritative event before displaying it; adding an ID to a public broadcast alone does not establish trust. No paid Community-message coupling. Implementation is not enabled in this plan.

## Live role/grant contract

| Actor | Admission | Media grant |
|---|---|---|
| Anonymous | Denied | None |
| Audience | Authenticated + visibility/access/block/session checks | subscribe=true; publish=false; publishData=false |
| Host | Server-recorded Host, valid active session | only authorized camera/microphone sources |
| Guest | Accepted server promotion with available publisher slot (max four) | only authorized camera/microphone sources |
| Moderator | Explicit scoped moderation role | No publishing or Host authority by virtue of moderation |
| Removed/banned user | Admission denied until explicitly allowed by policy | revoke stale grants and remove participant |

The backend derives room namespace, identity, role and source grants. A share URL, client role string, invitation link alone or seat UI cannot authorize publishing. Promotion reserves the Guest slot transactionally and applies LiveKit permission update through retryable jobs; demotion/removal deny renewal immediately, revoke old tokens and remove/unpublish live tracks. Reconcile in-flight token issuance with membership version so removal cannot race a fresh publishing token. Token expiry alone does not disconnect existing publishers. Reuse existing transport/job patterns without pointing Live viewers at the publish-capable Voice Room token endpoint.

Reference: [LiveKit grants and revocation](https://docs.livekit.io/frontends/reference/tokens-grants/). Cloud revocation behavior must be verified against the deployed environment. Contract tests in Phase A do not substitute for real LiveKit enforcement tests once Broadcast Core exists.

## Security acceptance tests — planned, NOT executed

Use disposable database fixtures/isolated local test database for malicious writes and financial tests; never real user wallets. Snapshot ledger invariants before/after. Verify via actual API roles as well as internal SQL, not postgres-only tests.

1. anon/authenticated cannot directly INSERT/UPDATE/DELETE/TRUNCATE protected wallet or funding state, including column-only grants, upsert, writable views and exposed helper overloads. Own authorized wallet reads still work; another user's protected balance remains restricted.
2. Generic reward/balance/referral helpers reject forged sender, target, amount, empty identity and untrusted callers; intended internal/Admin callers continue to work.
3. Existing Admin top-up/debit, agent transfer/referral, Gifts (Room/Profile/Post/Chat), Agency withdrawal/hold/reset, Rewards and existing entitlement paths preserve before/after economic deltas and audit records. Test negative balance, duplicate requests, concurrent operations and failure rollback.
4. Game cancellation/refunds follow the approved state rule; every eligible player refunded once; replay and simultaneous finish/cancel cannot both pay; forged actor and winner rejected. No direct browser fallback remains.
5. Community message costs exactly 100 and creates one row/event; insufficient balance, empty/101-character text, invalid room and denied access create no debit/message. Exactly 100 characters permitted, with Arabic/emoji cases. Concurrent requests within cooldown yield only one charge. Retry after timeout returns same ID; changed payload/key conflict fails. Verify 299s rejection / 300s eligibility and cooldown after reload/device change.
6. PK direct score calls and direct table writes fail for untrusted clients. One committed qualifying gift changes only the correct active session/side once; forged, duplicated, expired-session and wrong-room events do not score. Existing Rooms continue scoring legitimate gifts.
7. Token contracts: audience cannot publish mic/camera/data; private/unlisted access distinctions; shared links never elevate; simultaneous Guest approvals cannot exceed four; removed/banned member's stale token and renewal fail; moderator does not become Host. Runtime media tests remain Phase B acceptance.
8. System event contract rejects fabricated client events; worker retry produces one user-visible event. Community messages remain a separate channel/policy.
9. Run Build, ESLint and existing regression suites after implementation. Include old-client/new-server and new-client/new-server checks, cached PWA behavior, same-account retries and network loss. Report existing warnings separately.

## Deployment and rollback

1. Resolve the two decisions; complete function/ledger dependency manifest and save exact pre-change definitions. Preserve unrelated dirty checkout work; use an isolated release snapshot.
2. Implement/test additive RPCs and schema locally. Rehearse rollback against synthetic fixtures. Do not declare zero-risk from catalog inspection.
3. Deploy additive server paths, then compatible frontend callers. Confirm actual loaded Production assets and cached-client behavior. Set a cutover policy for stale clients: friendly upgrade/retry is preferable to leaving arbitrary wallet writes open indefinitely.
4. Apply small privilege/authorization cutover migrations after regression acceptance. Validate effective permissions live with read-only catalog queries, then approved controlled smoke tests. Monitor denied legitimate calls, refunds, ledger consistency and message failures. Do not start Phase B automatically.
5. Rollback must not restore a known wallet or PK vulnerability. Retain security restrictions and use the last compatible secure client/server version or temporarily disable the affected financial action with an explicit message. Keep additive columns, idempotency/audit/event records and already committed transactions. Do not refund or recompute historical money automatically.
6. Before privilege cutover, unused additive changes can be reverted from recorded definitions after checking dependencies. After cutover, a historical ACL restore is a documented emergency security regression, not the normal DOWN plan. No claim of a safe one-command full rollback.

Reference: [Supabase function privileges and SECURITY DEFINER guidance](https://supabase.com/docs/guides/database/functions). A function living on the server is not automatically trusted: authorization and controlled EXECUTE grants are still required.

## Review status

Planning and compatibility gate complete. Implementation, migration SQL, tests, deployment and security certification remain pending. Two product decisions above prevent claiming Phase A can currently be implemented without changing existing economy behavior. No Phase B work started.

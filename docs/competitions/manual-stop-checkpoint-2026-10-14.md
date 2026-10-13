# FAMO Weekly Gift Championship — manual stop checkpoint

Status: PRODUCTION DEPLOYED; Big Heart trial ACTIVE. Awards remain manual-only.
Date: 2026-10-14 Europe/Oslo.

## Product and UI
- Admin shows Gift artwork, name and Coin price; reward tier headings clearly separate winner positions.
- Stop opens an explicit, initially unselected choice:
  - Finish and grant awards: freeze the ranking at the server acceptance gate, grant the configured Coins/VIP, then expose confirmed final results.
  - Cancel without awards: close attribution and retain history without awards or winners.
- The successful decision is immutable. Conflicting reuse and repeated requests cannot change it or grant twice.
- Existing higher/equal VIP is extended; upgrades preserve the remaining active entitlement. Expiry arithmetic follows the existing VIP calendar-day contract, including daylight-saving boundaries.
- Sender only: 10000 + VIP4, 8000 + VIP3, 5000 + VIP2, ranks 4–10 each 3000 + VIP1; all VIP 7 days. Total Coins budget 44000.
- Receivers retain their leaderboard with no trial rewards.
- Immediate trial ends next Monday 00:00 Oslo unless manually stopped. Scheduled end remains immutable; the manual closure records its own authoritative cutoff.
- Normal weekly launch remains paused.

## Authority and atomicity
- New public RPC: public.competition_trial_stop(jsonb), authenticated only.
- Current live Auth and Staff can_manage_rewards are checked at entry and before commit. Award choice also requires the existing public.is_admin authority used by VIP.
- No replacement of Gift, Staff fairness, Wallet, VIP activation or VIP guard functions in the manual-stop migration.
- No forged service-role claims or client-supplied winner/reward/timestamp input.
- Private RLS tables trial_stops and trial_awards have no client or service_role grants.
- Grant identity is unique on frozen competition, mode, user, reward rule and ordinal; mutation and receipt commit together.
- A late grant error or revoked authority rolls back ALL awards, closure and terminal state.
- The accepted gift_acceptance_v1 contract is preserved. The same advisory gate serializes trusted Gift acceptance and manual closure.
- Public reads contain score/rank only; competitor name/private-photo authority remains unavailable and redacted.

## Evidence
- manual-stop results.json: 12/12 checks passed, real local GoTrue/PostgREST and actual trusted Gift/Coins/VIP functions.
- browser-results.json: 24 responsive checks (320, 390, 1280; English and Arabic), zero page errors. Both decisions executed from actual Admin controls.
- Full local trial regression: 12/12 prior checks; original Gift acceptance regression: 29/29, including disconnects, rollback, lost response, crash recovery and half-open cutoff.
- Fixtures use synthetic users/balances and a disabled product quality gate. No authority guard is replaced to make these tests pass.
- Isolated frontend build passed; 12 Competition source files differ from the published baseline. API/server package bytes remain unchanged.
- Main bundle: assets/index-fa32fcb0.js; CSS: assets/index-271003eb.css.
- Expanded Admin suite: 15/15 checks passed. A saved-write refresh race was fixed by periodic authoritative workspace reconciliation; dirty drafts stay protected. Earlier timing/locator diagnostics are retained under earlier-run-failure. The expanded suite also retains explicit token refresh/revocation checks.

## Production release — approved 2026-10-14
- The user explicitly approved Production Coins/VIP grant deployment, then immediate Big Heart trial start. This supersedes the previous approval-review rejection; no workaround was used.
- Applied: competition_admin_gift_prices (20261013223931), competition_trial_activation (20261013224113), competition_manual_trial_stop (20261013232619).
- Exact 10 predecessor definitions, owners and ACLs matched before migration. Existing add_reward, ensure_wallet, activate_vip_plan, is_admin and VIP guard hashes/ACLs remained unchanged afterwards.
- New trial_stop RPC permits authenticated callers only and rechecks live Auth/Staff/Admin internally. Private trial_stops/trial_awards tables have RLS and owner-only ACLs.
- Frontend deployment: dpl_GZTVBodt6vC4tgRTQPUtWjskzNFH; getfamo.com alias verified. Rollback frontend: dpl_3Mpp7nKedNC5mzMGV8AuvMXL3iGv.
- All 144 package files matched their release manifest before upload. Five served asset hashes matched afterwards, and the browser loaded assets/index-fa32fcb0.js after refreshing its old Service Worker cache. Anonymous Admin workspace access was denied.
- Trial cycle: 8247b345-df00-4f04-95fd-7b62ee255197, active, revision 3. Started 2026-10-13T23:29:37.37375Z (14 October 01:29 Oslo); scheduled end 2026-10-18T22:00:00Z (19 October 00:00 Oslo).
- Created through the authenticated Admin UI with saved defaults revision 1. One publication, frozen Big Heart id 2 / 1500 Coins, four Sender tiers, no Receiver tiers, exact approved Coins budget 44000.
- Live evidence at verification: no trial stop decisions, no award receipts, no accepted Gifts. Normal weekly launch remains paused. No live Gift send or reward execution was performed during rollout.
- Live UI: Big Heart image loaded at natural width 1024; countdown ticks; Sender has 10 prize positions, Receiver has 0. Stop dialog starts with no choice and disabled confirmation; dismissed with Back, preserving active trial.
- Home Championships card opens the active trial through the Hub; Rooms Lobby banner opens the same live cycle. Both routes were followed in the browser.
- Public-page width checks passed at 320, 390 and 1280 without horizontal overflow; viewport override reset. Local tests remain the evidence for both completed stop decisions and retry/rollback behavior.
- Competitor identities remain redacted pending the approved identity adapter; this release does not claim private-photo/name integration.
- Security advisor delta: no new ERROR/search_path/anonymous-execute findings; two expected private RLS/no-policy notices and one guarded authenticated RPC notice. Existing 27 legacy ERROR findings remain outside this scoped release.
- Advisor guidance: [private RLS](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [guarded authenticated RPC](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- Detailed evidence: evidence/manual-stop-2026-10-14/production-approved.json and evidence/trial-2026-10-14/production-{deployment,assets,trial-start}.json.

## Manual-only awards
Creating the trial grants nothing. Its timer ending grants nothing. Only the authorized Admin explicitly selecting and confirming Finish and grant awards invokes the atomic Coins/VIP grant. Cancel without awards closes attribution without granting. Both execution paths were tested locally before release; this live trial remains available for the user.

## Exact implementation
- server/competitions/trial-release/manual-stop.sql
- server/competitions/trial-release/build-manual-stop.mjs
- server/competitions/trial-release/stop-predecessors.json
- supabase/migrations/20261013225300_competition_manual_trial_stop.sql
- src/features/competitions/AdminTrialStopChoice.jsx
- src/features/competitions/AdminTrialControls.jsx
- src/features/competitions/settings-rpc-api.js
- src/features/competitions/competition-admin-details.css
- tests/competitions/manual-stop.mjs
- tests/competitions/manual-stop-browser.mjs

The two prior migration files, public read adapter, Gift display components, scoped release scripts and evidence are included in this same checkpoint. Do not deploy an entire unrelated checkout. Recheck predecessor hashes and the current Production alias before the approved rollout.

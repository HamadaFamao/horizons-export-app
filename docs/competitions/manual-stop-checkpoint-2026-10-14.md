# FAMO Weekly Gift Championship — manual stop checkpoint

Status: LOCAL VERIFIED; Production manual reward migration is pending explicit approval.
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

## Production boundary
- Applied: competition_admin_gift_prices (20261013223931) and competition_trial_activation (20261013224113).
- Actual saved defaults revision 1 matches the requested Big Heart configuration; Big Heart is 1500 Coins.
- No Production cycle has started and no Competition award has been paid.
- NOT applied: 20261013225300_competition_manual_trial_stop.sql.
- No new frontend deployment has been created; getfamo.com remains on dpl_3Mpp7nKedNC5mzMGV8AuvMXL3iGv.
- Automatic approval review rejected the manual-stop migration because it installs Production Coins/VIP granting and conflicts with an earlier retained instruction prohibiting the VIP grant adapter on Production. No indirect execution or workaround was attempted.
- Read-only verification after rejection: trial_stops and competition_trial_stop absent, cycles=0, prior trial RPC hash unchanged.
- Existing Security advisor errors remain 27; trial activation added only expected private-table no-policy notices and explicit guarded RPC exposure notices. This checkpoint is not a blanket platform security clearance.

## Concrete approval requested
Approve deploying the manual-stop Coins/VIP grant capability and its Admin interface to the existing Production project, then starting the requested Big Heart trial. Creating the trial does not grant awards; granting occurs only after the authorized Admin explicitly selects and confirms Finish and grant awards.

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

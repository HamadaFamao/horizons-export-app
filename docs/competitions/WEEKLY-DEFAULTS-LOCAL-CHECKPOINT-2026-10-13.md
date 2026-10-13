# Weekly Championship Admin configuration — local checkpoint

Product requested an extensible Championships & Rewards hub, Oslo Monday cycles, reusable configuration, rotating Gifts and deployment without starting the first cycle. Accessory is explicitly accepted as a separate catalog family. Deployment is authorized; this checkpoint is NOT a claim that deployment is complete.

## Implemented
- Independent Weekly Gift card inside the Admin hub, preserving language and preview parameters. More competition cards can be added independently.
- Recurring title/banner/policy/display limit and separate Sender/Receiver tiers; existing active Gift catalog supplies the pool. New drafts copy configuration with new tier identities, preserve the template revision, rotate Gifts and accept a specific-week override. Existing drafts/published snapshots are not rewritten by later template edits.
- Monday midnight Europe/Oslo through the next Monday, computed independently at both boundaries. Public hero/rules show countdown and weekly details; Admin can inspect the exact schedule. Both DST boundaries are covered (167/169 hour weeks).
- Private durable settings with optimistic revision/pool concurrency. A lost successful response retries without adding another settings revision. A first draft created before defaults also initializes the launch lock. No launch-enable endpoint was added.
- Existing private virtual-item catalog references are pinned to immutable revisions. Vehicle, Accessory, Profile Frame and Title/Badge are selectable when active catalog entries exist. Accessory expands only the allowed family constraint. No real items, entitlements or inventory are created. Cosmetic grant availability remains false and existing publication checks reject unsupported execution.
- Same verified-session draft continuity retains recurring edits on token refresh. Revocation/account switch clears unsaved buffers. Exact newly saved server payloads reconcile a committed save whose old callback was detached by token rotation.

## Validation
- 19/19 SQL/Auth/browser checks with real local GoTrue ES256, archived A11, restricted SCRAM Admin role and synthetic data.
- 14/14 shared UI/browser scenarios; 14 layout checks. Real-Auth Admin additionally covers English/Arabic at 320,390,1280. No browser exceptions or external requests in the successful runs.
- 17/17 calendar/model checks. Production-mode Vite build passed (3236 modules); main asset index-8f2af4b8.js. This is a local build, not a served Production bundle.
- Advisors unchanged: 11 ERROR / 861 WARN, no added/removed finding keys. Existing findings are not declared resolved by this increment.
- 6/6 real local HS256-provider checks for the hosted verifier candidate: empty JWKS, verified identity, tampering, issuer/role/time rejection, provider outage/retry, SQL permission/commit revocation, refresh/logout. Hosted TLS and real ingress are not established by this test.
- Successful evidence: evidence/weekly-defaults-2026-10-13/sql-auth.json, browser.json, ui/browser-results.json, provider-auth.json, advisor-delta.json. Earlier browser-failure files are retained diagnostic attempts, superseded by these successful runs.

## Exact local candidate
- Branch: codex/weekly-gift-continuation.
- SQL: server/competitions/release-candidate/20261013165406_competition_weekly_defaults.sql
- SHA-256: f889b4cab28fa453aa5e0119bb42947a2deefb3defde235b59f6183eebc0cbd0
- Predecessor: b3a5bcdf3fe7d8cb2227ffd77a2ccb4f; poststate: 42dc44b37e2b98198d2d1dbdd8e61865.
- SQL remains outside supabase/migrations with its local-only guard. No client grants, fake Staff authority, real settlement or Production mutation.

## Release evidence and remaining work
The live Supabase project returned an empty public JWKS on 2026-10-13. The separate hosted-candidate/provider-session.mjs therefore verifies the original token through the fixed Supabase Auth user endpoint using a public API identifier; it never obtains a signing secret. It still requires the SQL live-session/permission checks and deferred commit fence. The current App and HTTP adapters remain closed/loopback-only until a complete hosted route with validated TLS and restricted credentials is installed.

Read-only Production metadata comparison found four application relations absent from the archive (profile cover operations/preferences, publication receipts and profile covers), plus posts columns/constraints/indexes and existing ACL differences. The released Moments/profile work must be preserved. Do not deploy this worktree wholesale or remove predecessor guards to accept the differences. Current target: dpl_CzqdAUct5hjdkTHieTEdT4wUrBDW, getfamo.com. Revalidate immediately before an eventual deployment.

Still required: target-aware incremental SQL and provider/role reconciliation; hosted Admin/member adapters and protected connection provisioning; exact-source integration with the currently served frontend; cosmetic grant adapter before enabling competitions that award cosmetics. The first cycle must stay disabled and the worker undelegated for the user to configure it.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

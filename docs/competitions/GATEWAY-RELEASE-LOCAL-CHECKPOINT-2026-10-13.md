# FAMO WEEKLY GIFT CHAMPIONSHIP — GATEWAY RELEASE LOCAL CHECKPOINT
Date: 2026-10-13
Status: ISOLATED GATEWAY RELEASE PACKAGE = LOCAL REHEARSAL VERIFIED
Source commit: b9a5f6f5b9a715a05bb416c156485418a8eb89f1
Prior checkpoint: 5e4e22ae78db4e40f49340bbb048782c11426955
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-gateway-release-local-20261013

LOCAL synthetic data only. No Cloud/Production access, deployment, push, real-data migration, real budget or real-user reward.

## Delivered
- A dedicated gateway database login, initially disabled, with only SET ROLE to the private machine host. Actual SCRAM authentication was used; wrong-password login fails.
- Schema isolation closes inherited PUBLIC entrypoints for the new gateway/host. Previous roles retain their effective public schema access through explicit grants.
- The login cannot assume postgres, authenticated, service_role or the human grant role, access application/Auth tables, or use forged claim settings to reach legacy public RPCs. The host can reach exactly the private key and step entrypoints. Runtime checks detect schema, role membership, table/column and sequence privilege drift.
- Complete incremental SQL for the independent worker schema and four previously accepted patches, followed by the gateway boundary. Exact catalog fingerprints and file hashes reject drift. Both files install atomically; interruption between files leaves no partial authority.
- Standalone local gateway and signing-worker processes with separate secret files, bounded HTTP admission, redacted counters/logs and process-health endpoint.
- Explicit key replacement, process outage/restart, replay and rollback rehearsal. Rollback disables login, revokes host membership and terminates only gateway sessions while retaining all reward/request receipts and audit.
- Runbook covering secret ownership, key replacement, TLS/hosting prerequisites, monitoring, receipt retention, recovery and remaining rollout gates.

## Security scope
Disclosed before implementation in GATEWAY-RELEASE-SECURITY-CONTRACT-2026-10-13.md.

New change: remove PUBLIC USAGE on public, preserve existing role access explicitly except the machine host, and add famo_competition_gateway_login with NOINHERIT/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS. Membership has SET only, no ADMIN/INHERIT. The SQL creates the login disabled, with no credential.

The packaged machine layer reproduces only the FOUR accepted predecessor changes:
- famo_competition_ops.require_access(text)
- famo_competition_rewards.require_authority()
- public.activate_vip_plan(uuid,integer,integer)
- public.guard_profile_vip_authority()

720 other existing functions stayed unchanged; owners and function ACLs of all724 were preserved. No new Gift/Staff/VIP body change was introduced in this turn. Gift acceptance, reward calculation, budget enforcement and frozen grant identity remain unchanged.

The trusted gateway verifies ES256; SQL validates delegation, live approver permissions, budget/revision and grant context. The gateway DB secret is therefore a trusted server credential, never a worker/client credential. The actual SQL role boundary is narrower than the previous synthetic test pool.

VIP COMPETITION REWARD CONTRACT = CLOSED.
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

## Executed verification
Final release suite: **37/37 passed**, complete=true, failed=0.
Shared gateway legacy regression: **23/23 passed**, complete=true, failed=0.
12 JavaScript modules passed syntax checks. Staged Git whitespace validation passed after removing trailing blank lines.

The final suite exercised:
- Fresh full A11/real GoTrue/PostgREST predecessor and complete SQL package installation.
- Function/schema drift rejection, atomic interruption recovery and exact install replay.
- Role access preservation and restricted SCRAM authentication.
- Direct data/role/claim spoof denial, inbound membership, column/sequence privilege drift.
- Separate gateway/worker OS processes, isolated secret files, remote/broad-login config rejection, real process outage and restart.
- Signed request validity, exact/concurrent replay, conflicting jti reuse and expired proof recovery.
- Admin logout independence, live permission/key/delegation revocation and expiry while an award waits.
- Lock retry and deferred COMMIT expiry without partial award/receipt/progress.
- Lost HTTP success plus listener restart; two workers settle +100 Coins and extend existing VIP4 by7 days exactly once.
- New-key delegation to the already-settled cycle without repeating either award.
- Human/session-bound worker and VIP authorization regression.
- Real Auth Admin display of settled lifecycle, immutable approved budget and separate Sender/Receiver receipts.
- Non-destructive quiescence retaining reward/request/audit history.

A host-load run initially missed its very short synthetic publication window. The fixture start/end headroom was increased from4.5/10 seconds to15/22 seconds; no Product cutoff or server authority logic changed. The final37-scenario run passed with this correction. The23-scenario legacy run used the earlier fixture timing and the same shared gateway implementation.

Browser: English/Arabic at320/390/1280, no horizontal overflow, page errors or external requests. Six screenshots per suite; Arabic320 and English1280 evidence visually inspected. This is headless viewport evidence, not physical-device or load testing. No application source or frontend bundle wiring changed, so no new production build/deploy was performed.

The owned Auth/REST test containers stopped after verification; temporary process secret files were removed. No credential, private key or bearer token was retained in evidence.

## Advisors: not a general security clearance
Baseline before the independent worker: **601 =11 ERROR +590 WARN**.
Release package: **661 =11 ERROR +650 WARN**.

The60 added warnings are PERFORMANCE multiple_permissive_policies findings for the machine host and dedicated login:30 for each. All map to an existing PUBLIC-policy counterpart; has_table_privilege confirms no direct privilege for every affected table/action. The previous independent-worker checkpoint already had30 of these warnings. Thus the dedicated login adds30 relative to that checkpoint.

No new Security ERROR. Existing11 errors and other warnings remain unresolved release gates; no broad policy rewrite was made to suppress counts. Full raw outputs and exact classification are saved.

## Files and evidence
Code/package:
- server/competitions/release-candidate/manifest.json
- server/competitions/release-candidate/20261013135555_competition_worker_release_bundle.sql
- server/competitions/release-candidate/20261013135557_competition_gateway_boundary.sql
- server/competitions/release-candidate/{catalog,boundary,package,quiesce,run-gateway,run-worker}.mjs
- server/competitions/local-candidate/machine-gateway.mjs
- tests/competitions/{build-release-package,gateway-login.fixture,release-checks,release-processes,independent-worker}.mjs
- .gitattributes preserves byte-sensitive candidate SQL.

Documents:
- GATEWAY-RELEASE-SECURITY-CONTRACT-2026-10-13.md
- GATEWAY-RELEASE-RUNBOOK-2026-10-13.md

Evidence directories:
- docs/competitions/evidence/gateway-release-2026-10-13/
- docs/competitions/evidence/gateway-legacy-regression-2026-10-13/

The release directory includes results.json, browser.json, six screenshots, process-evidence.json, gateway-telemetry.json, advisors-before/after.json, advisor-classification.json and source-sha256.json (raw and LF-normalized working-file hashes).

## Reproduce
Use the existing pinned local PostgreSQL17 binaries, Docker images and installed Edge:
~~~powershell
$env:COMPETITION_PG_BIN='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.vercel/phase-a-postgres/minimal/pgsql/bin'
$env:COMPETITION_PLAYWRIGHT='C:/Users/Yousef/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:COMPETITION_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:COMPETITION_RELEASE_REHEARSAL='1'
node tests/competitions/independent-worker.mjs
~~~
For the legacy regression set COMPETITION_RELEASE_REHEARSAL=legacy-regression. Do not regenerate the package to bypass unexplained catalog drift. Build generation is an explicit local review action, not an install prerequisite.

## Remaining release gates
This closes the local limited-login/gateway rehearsal, not the full Championship launch.

1. Package/reconcile the full accepted predecessor stack against the eventual target; these two files are incremental from the exact local A11/Auth + Competition predecessor, not a complete empty-database or Cloud migration.
2. The human Admin Auth bridge still uses the prior synthetic test pool. Its deployment identity/connection boundary is separate from this now-restricted machine gateway.
3. Real hosting/TLS, secret manager/service identities, shared ingress limits and external monitoring/alerts remain unconfigured. All launchers and SQL remain deliberately local-only.
4. Request/award/audit receipts remain immutable. Local rate limiting bounds per-process traffic, not global retained storage. Storage monitoring and an approved archival/retention implementation remain gates; no destructive cleanup was implemented.
5. Review existing Security findings; implement any required cosmetic reward adapters; approve the first real Gift/schedule/timezone/winner/reward/promotional-budget configuration.
6. Authorized Staging, load and physical-device tests, target drift/rollback review, then separate explicit Production/real-data migration approval.

Primary references and operational details are linked in the runbook. Supabase CLI remained pinned at2.115.0; no dependency upgrade was performed.

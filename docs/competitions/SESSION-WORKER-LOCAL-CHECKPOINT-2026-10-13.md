# FAMO WEEKLY GIFT CHAMPIONSHIP — SESSION WORKER LOCAL CHECKPOINT

Date: 2026-10-13
Status: LOCAL SESSION-BOUND WORKER VERIFIED
Source candidate: ea6a80496de5be0d240d363da9378fc1fdf40706
Prior checkpoint: ffb56545a243b280a90642e79c16e3d1a2f67cc3
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-session-worker-local-20261013

LOCAL synthetic data only. No Production/Cloud access or mutation, deployment, real-user migration, real budget approval, or real rewards. No push.

## Delivered behavior

An explicitly enrolled, already-published competition can now progress through scheduled start, accepted-Gift result freeze, frozen reward preparation, one reward per transaction and receipt-checked completion. Publication and its approved promotional Coins budget still require explicit authorized Admin actions. Weekly draft creation, publication, budget approval, reward editing and archiving are not automated.

This worker uses a real signed GoTrue Admin session and existing view + publish + review permission checks. It is not an unattended machine principal. It does not store refresh tokens, create JWTs, impersonate service_role, add a new Security role, replace existing guard functions or expose a new browser/HTTP grant route.

Jobs bind the series, competition, publication revision, operator and current session. One transaction locks one eligible job, performs one existing authorized operation and records progress. A second worker skips a locked job. Grant identity remains the frozen competition/reward identity, independent of process, retry count or attempt UUID.

Recovery:
- Process death before COMMIT rolls back both the reward and job progress.
- A lost response after successful COMMIT is recovered from the durable job and grant receipt.
- Lock contention records a retry with capped exponential database-time backoff.
- Domain failure rolls back the operation, blocks the job and exposes a sanitized reason for explicit review/resume.
- If ends_at passes while activation is waiting, the worker retries against current lifecycle state and freezes the ended cycle; it does not activate an expired cycle.
- A missed cycle with no eligible winners finishes without inventing rewards.
- Provider refresh in the same user/session continues. Logout, session expiry, privilege revocation or a changed account/session halts the worker.
- A new session of the same Admin must explicitly resume/rebind its job. A different account cannot take ownership.
- Pause/resume, stop, restart and parent-process disconnect have defined behavior. The runner owns and closes its pool.

The accepted gift_acceptance_v1 contract is unchanged. Tests enter the actual deferred acceptance phase before holding a Gift across the cutoff, confirm that freeze respects its acceptance lock, and verify that a post-cutoff Gift still succeeds while contributing no competition score.

VIP COMPETITION REWARD CONTRACT = CLOSED. The previously implemented local reward adapter is reused unchanged: an active higher tier remains higher and receives the reward duration once. This worker adds no VIP adapter or authority change.

## Verification performed on this source

| Evidence | Result |
| --- | --- |
| Full A11, disposable PostgreSQL, real GoTrue/PostgREST, worker and Admin browser integration | 23/23 scenarios passed |
| Real worker process killed before reward COMMIT | No receipt, balance, VIP or progress survived |
| Actual TCP COMMIT acknowledgement withheld, then connection cut | Receipt/progress persisted; restart did not duplicate the grant |
| Two independent runner processes | Exactly two expected receipts; Coins +100 once and higher VIP +7 days once |
| Cutoff contention / activation deadline race / empty missed cycle | Passed |
| Forged token, client/service-role ACLs, real Auth refresh/logout/expiry, account/session switch, permission revocation during lock wait | Passed |
| Existing public/famo function definitions, owners and ACLs | 717 preserved; 0 replaced; 0 new roles |
| Advisors | Same 601 finding keys before/after: 11 ERROR + 590 WARN |
| Browser | Real headless Edge; English and Arabic at 320 / 390 / 1280; no horizontal overflow, external calls or page errors |
| Screenshots | 6 captured; Arabic mobile and English desktop inspected |
| JavaScript syntax | 6 modules checked; final test scripts executed successfully |
| Git whitespace check | Passed |

Existing Advisor findings remain open; unchanged counts are not a Production security clearance. Browserslist/baseline data-age and Node util._extend warnings came from the existing toolchain; no dependency update was made.

C: had 34,859,769,856 bytes free after the final run (about 34.9 GB). The test-owned Auth/REST containers and disposable database were stopped and removed by the fixture. No general Docker/file cleanup was performed.

No application src or deployable migration was changed. A frontend production build was not repeated for this server-only addition; the previous Admin checkpoint's build evidence remains separate. The production application continues to use disconnected authority adapters.

## Evidence and exact files

Evidence directory: docs/competitions/evidence/session-worker-2026-10-13/
- results.json: 23 named checks and installer assertions.
- advisors-before.json / advisors-after.json: exact local findings.
- browser.json: all six widths/languages, empty error and external-call lists.
- screenshots/worker-receipts-{en,ar}-{320,390,1280}.png: existing Admin surface displays the actual worker-produced receipts, settled state, approved budget and paid Coins.
- source-sha256.json: SHA-256 of all eight implementation/contract/test inputs as tested.

New source files:
- server/competitions/local-candidate/20261013125705_competition_session_worker_local_candidate.sql
- server/competitions/local-candidate/install-worker.mjs
- server/competitions/local-candidate/worker-commands.mjs
- server/competitions/local-candidate/competition-worker.mjs
- server/competitions/local-candidate/run-local-competition-worker.mjs
- tests/competitions/session-worker.mjs
- tests/competitions/session-worker-browser.mjs
- docs/competitions/WORKER-HOST-SECURITY-CONTRACT-2026-10-13.md

Admin parity: no special worker result model or fake state was added. Existing Admin status reads the canonical lifecycle, budget and grant receipts produced by the worker. Controls in Admin remain explicitly manual/local; worker enrollment is a trusted host operation, not a newly exposed user capability.

## Reproduce locally

Use the existing pinned native PostgreSQL and installed Docker Auth/REST fixture. Do not substitute a Cloud connection string.

PowerShell from the continuation worktree:

~~~powershell
$env:COMPETITION_PG_BIN='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.vercel/phase-a-postgres/minimal/pgsql/bin'
$env:COMPETITION_PLAYWRIGHT='C:/Users/Yousef/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:COMPETITION_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/competitions/session-worker.mjs
~~~

The integration suite creates synthetic accounts through GoTrue, installs accepted predecessors and this local candidate, verifies publication/budget gates through the authenticated API, explicitly enrolls a competition and owns/cleans every test process.

For a local host, createLocalWorkerCommands exposes enroll/status/pause/resume/step using the verified Bearer token and competition UUID. The host must explicitly enroll after publication; merely starting the process cannot create jobs. The runner requires:
- COMPETITION_WORKER_LOCAL_ONLY=synthetic
- COMPETITION_AUTH_ISSUER: exact loopback GoTrue origin
- COMPETITION_WORKER_PG_PORT: disposable local fixture port
- COMPETITION_SERIES_ID: that fixture's series
- COMPETITION_WORKER_ACCESS_TOKEN: raw provider access token supplied privately by the host
- optional COMPETITION_WORKER_INTERVAL_MS, default 1000

Run server/competitions/local-candidate/run-local-competition-worker.mjs only against that disposable fixture. Tokens must not be placed in command-line arguments, files or logs. Trusted parent IPC can send a new raw access token of the same session or request stop. The runner cannot refresh itself, and it stops on authorization loss.

## Remaining release gates and next practical step

The next Security package must define an unattended worker identity, its revocation and narrowly scoped authority delegated by approved publication/budget. The current human Admin guard chain cannot be silently reused by spoofing identity.

Exact dependencies are recorded in WORKER-HOST-SECURITY-CONTRACT-2026-10-13.md: famo_competition_rewards.require_authority(), famo_competition_ops.require_access(text), public.activate_vip_plan(uuid,integer,integer), public.guard_profile_vip_authority(), public.add_reward(uuid,integer,integer,text,jsonb), public.ensure_wallet(uuid) and public.is_admin(uuid). No existing function in this chain was changed.

After that contract is approved, implement and test the real server adapter/least-privilege login, trusted issuer/JWKS/key rotation, hosting, monitoring, migration drift checks and rollback package. Any real-data migration and Production rollout remain separately approved actions. Unsupported cosmetic reward adapters, staging/load/real-device evidence and the first real competition's reviewed configuration are still outside this checkpoint.

ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

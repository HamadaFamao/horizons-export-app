# Competition synthetic PostgreSQL tests

This suite tests the private local foundation. It never connects to Supabase or an existing PostgreSQL cluster. It creates a fresh disposable cluster, binds 127.0.0.1 on an available port, applies only the Competition candidate migration, and stops the cluster in a finally block.

Prerequisites: Node.js with node:test and an existing complete PostgreSQL 17 Windows distribution (bin plus matching share/lib files).

From the dedicated Competition worktree:

```powershell
$env:COMPETITION_PG_BIN = 'C:\path\to\pgsql\bin'
node --test tests/competitions/foundation.test.mjs
```

Do not point this suite at a cloud database; no database URL argument is supported. Connection parameters are fixed to the newly created loopback server and synthetic owner. The runner starts child processes with hidden windows.

Synthetic fixtures deliberately include owner-only lifecycle/result setup with the cycle trigger temporarily disabled, then restored. No such setup is part of the migration or a production API. It permits independent testing of downstream ranking and reservation helpers while normal publication remains blocked.

The suite covers private-schema privileges, quantities, half-open boundaries, ties, Top 50/own rank, independent winner tiers, draft guards, weekly rotation/DST, lifecycle/history, concurrent tier/cycle/grant operations and grant-attempt context.

It does not implement or test canonical Gift acceptance timestamps, real source adapters, authoritative finalization, Staff capabilities, VIP expiry mutation, Wallet credit or cosmetic ownership. It checks pending grant reservation idempotency, not successful economic execution.

Fixtures use fixed synthetic historical/future dates relative to the 2026 checkpoint. Revisit the future-time assertions before 2030. No real account or catalog identifier is used.

Temporary files are under ignored `.runtime/<unique-id>`. Completed suites clean their cluster; a harness-level failure retains the stopped cluster for diagnosis. Never reuse or remove an unrelated PostgreSQL data directory.

## Local User/Admin UI

These tests use actual shared React components and a synthetic, in-memory adapter under this test directory. They neither import the real Auth flow nor emulate Staff authority. The application adapter remains unavailable; no query parameter, environment toggle or localStorage option enables fixtures in the production entry.

Install the existing lockfile dependencies, then run from this worktree:

```powershell
node --test tests/competitions/ui-model.test.mjs
node node_modules/vite/bin/vite.js --config tests/competitions/preview/vite.config.mjs
```

Open `http://127.0.0.1:4178` for the dev-only preview. Sample edits reset on reload. The preview includes Home navigation, Hub, Weekly Gift pages, Admin draft editor and the existing Rooms slideshow. Its `?lang=ar`, `?adapter=unavailable` and `?adapter=error` switches only exist in the test harness.

In a second terminal, set the installed Playwright package and Edge executable paths:

```powershell
$env:COMPETITION_PLAYWRIGHT = 'C:\path\to\node_modules\playwright'
$env:COMPETITION_BROWSER = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node tests/competitions/ui-browser.mjs
```

The browser runner blocks external network requests, fails on runtime errors and tests 320/390/1280 widths plus Arabic RTL. It saves result JSON and screenshots under `docs/competitions/evidence/ui`. It performs no Cloud or account mutation. Run only against this loopback preview, never an authenticated production page.

The focused source check and Vite/PWA build commands used for this checkpoint are:

```powershell
node node_modules/eslint/bin/eslint.js src/features/competitions src/components/home/HomeShowcaseView.jsx src/components/home/ManagedHomeShowcase.jsx src/components/home/ExploreFamoShowcase.jsx src/components/visual/DisplayLocation.jsx src/App.jsx src/pages/admin/AdminLayout.jsx --quiet
node node_modules/vite/bin/vite.js build
```

The existing `npm run build` wrapper cannot complete on this Windows checkout because its optional missing `tools/generate-llms.js` fallback uses shell command `true`. The direct Vite/PWA build passes; package scripts and dependencies were not changed.

The browser evidence is for isolated components with synthetic data, not real authenticated application navigation, physical devices, successful Gift settlement or granted rewards. Adapter integration requirements are documented in `docs/competitions/ADAPTER-INTERFACE.md`.

## October 12 continuation checks

With the local preview running, use the same COMPETITION_PLAYWRIGHT and COMPETITION_BROWSER paths above:

    $env:COMPETITION_UI_EVIDENCE_DIR = 'docs/competitions/evidence/ui-2026-10-12/regression'
    node tests/competitions/ui-browser.mjs
    node tests/competitions/ui-continuation-browser.mjs

The continuation runner covers read-only Admin results, final/provisional/cancelled states, refresh failure/retry, wrong-mode responses, stale read completion, pending-save navigation and duplicate-submit protection, and adapter replacement during a save. Its extra layout checks cover Admin results at 320/390/1280 and Arabic RTL at 320.

Only the test entry recognizes ?lab=1 and exposes __competitionPreviewLab for deterministic fault injection. It changes synthetic data/response timing, never Auth/Staff/settlement authority. Neither the lab module nor its controls are imported by the application entry. Fresh evidence is kept separately from the October 6 checkpoint.

## Internal PostgreSQL repository

Install its isolated, pinned test driver, then run against a newly created loopback cluster:

```powershell
npm ci --prefix server/competitions --ignore-scripts --no-audit --no-fund
$env:COMPETITION_PG_BIN = 'C:\path\to\pgsql\bin'
node --test tests/competitions/foundation.test.mjs tests/competitions/repository.test.mjs
```

The repository tests use a real database to check aggregate rollback, concurrent cycle/pool conflicts, rotation/retry, server-side validation and raw ranking. `local-postgres.mjs` accepts no remote connection URL. It cleans up only its own uniquely created cluster after stopping it, including test failures. Its synthetic reward catalog validates test references, not production rewards or Staff permissions.

The UI preview remains in-memory. See [the backend checkpoint](../../docs/competitions/BACKEND-LOCAL-CHECKPOINT-2026-10-12.md) for the distinction between a tested internal repository and a connected, authorized application adapter.

## Gift settlement architecture probes

Run node --test tests/competitions/settlement-clock-probes.test.mjs with COMPETITION_PG_BIN and the isolated pg dependency above. The test creates a fresh loopback database with commit timestamp tracking and a synthetic table only. One probe temporarily enables an unavailable synchronous standby only in that disposable cluster, observes the actual commit wait, resets the local setting and cleans up. It does not reproduce current Famo replication settings or call a Gift/Auth/economy function. Six probes distinguish unsafe timestamp candidates and evaluate the existing result predicate; passing them does not establish a valid Gift authority. Evidence is saved under docs/competitions/evidence/gift-design-2026-10-12. The 24-case acceptance matrix in that folder remains a future specification, not executed Gift tests.

## Post-COMMIT receipt implementation spike

Run `node --test tests/competitions/postcommit-receipt-spike.test.mjs` with the same isolated pg dependency and COMPETITION_PG_BIN setting. This creates another fresh loopback cluster, with commit timestamp tracking off and no Famo schema. It tests a synthetic two-transaction receipt candidate, including actual termination of one owned synthetic backend. Ten behavioral probes (11 Node entries) cover exact SQL cutoff precision, atomic rollback, concurrent receipt replay/conflict, delayed publication, pending-receipt completeness, lock waiting and response loss. Several passing assertions deliberately demonstrate why the candidate is rejected; they are not ten passed Gift integration requirements. Evidence and limits are in [the local spike report](../../docs/competitions/SETTLED-AT-LOCAL-SPIKE-2026-10-12.md). No production-selectable adapter or security emulation is created.

## Transactional WAL alternative

Run `node --test tests/competitions/wal-commit-journal.test.mjs tests/competitions/repository.test.mjs` with the existing COMPETITION_PG_BIN and isolated pg driver. The WAL suite requires the matching PostgreSQL test_decoding plugin. It creates its own loopback cluster with logical decoding, exercises backend interruption and two immediate-stop database recoveries, then deletes only that owned stopped cluster. Native local commit-delay and synchronous-standby faults expose the remaining timestamp gap. The test-only harness restart is opt-in and accepts no external data path or database URL. Eleven WAL behavior probes include two deliberate authority counterexamples; they do not establish a canonical settled_at adapter. See [the WAL checkpoint](../../docs/competitions/WAL-SETTLEMENT-ALTERNATIVE-2026-10-12.md). The application and Gift/Security remain unchanged.

## Read-only settlement inspection

`node --test tests/competitions/settlement-inspector.test.mjs tests/competitions/repository.test.mjs` runs against fresh disposable loopback clusters. The inspector uses an explicit synthetic source Map and owner-created lifecycle fixtures; neither is an approved Gift/Staff authority. The existing foundation migration is loaded unchanged. Fourteen inspector cases cover microsecond cutoff boundaries, exact bigint IDs, unavailable source behavior, replay conflicts, read-only snapshots and concurrent freeze. The new component never writes score entries or grants and is not connected to application routes. [Checkpoint](../../docs/competitions/SETTLEMENT-INSPECTOR-LOCAL-CHECKPOINT-2026-10-12.md).

## Native settlement timestamp source qualification

Run `node --test tests/competitions/native-settlement-source.test.mjs` with the same COMPETITION_PG_BIN and isolated pg dependency. A new loopback cluster enables commit tracking and logical decoding only for this test. Actual wire-response loss, four concurrent retries, conflicting reuse and two immediate database recoveries check original-value preservation. A local WAL flush delay proves that pg_xact_commit_timestamp can retain a pre-end value for a transaction whose successful completion is after end. Six behavioral cases / seven Node entries include this deliberate disqualifier. They do not approve a settled_at source or change Gift/Security. [Source decision](../../docs/competitions/SETTLED-AT-SOURCE-DECISION-2026-10-12.md).

## Logical acceptance Product experiment

Run `node --test tests/competitions/acceptance-alternative.test.mjs` with the existing COMPETITION_PG_BIN and isolated pg dependency. This separately authorized experiment uses accepted_at; it does not implement the accepted strict settled_at contract. Synthetic source units and a logical acceptance commit atomically. Shared acceptance locks and an exclusive finalization fence deliberately allow pre-end acceptance with post-end COMMIT to count, and can delay freeze and later Gifts. Fourteen behavioral cases / fifteen Node entries cover actual disconnects, lost COMMIT reply, retry/conflicts, immediate local crash recovery, rollback, cutoff crossing, fresh-snapshot freeze and measured contention. No real Gift/Security function, application adapter, Auth/Staff model or foundation migration is changed. See [the alternative checkpoint](../../docs/competitions/ACCEPTANCE-ALTERNATIVE-LOCAL-CHECKPOINT-2026-10-12.md) for evidence and the Product adoption gate.

## Versioned acceptance User/Admin presentation

Run `node --test tests/competitions/ui-model.test.mjs tests/competitions/acceptance-ui.test.mjs`.
With the existing loopback preview and Playwright/Edge settings, run `node tests/competitions/acceptance-ui-browser.mjs`.

Only the test entry accepts `?contract=acceptance-v1`. It exercises final rankings while rewards remain pending, provisional closing, version/closure faults, new-draft rule previews, both boards, own rank and 320/390/1280 layouts plus Arabic RTL. It never imports the PostgreSQL candidate or an Auth/Staff provider. The default application adapter remains unavailable.

Fresh evidence is under `docs/competitions/evidence/acceptance-ui-2026-10-12`. Existing browser runners accept `COMPETITION_UI_EVIDENCE_DIR` to keep historical screenshots intact. These are desktop browser viewport tests, not physical device or authenticated-session tests.

## Local Staff capability candidate

With the same COMPETITION_PG_BIN and isolated pg driver, run:

    node --test tests/competitions/staff-authority.test.mjs

This restores archived Security code in a fresh loopback database, including Staff setter definitions/ACLs and the primary keys explicitly present in the archived Staff fixture. It installs only server/competitions/local-candidate/staff-authority.sql through a predecessor-checking installer. No migration or application adapter is connected.

The suite tests four separate default-deny capabilities, individual overrides, revocation, bans, direct-write denial, wrong actor metadata, atomic edits, concurrent partial updates, exact new function ACLs, legacy setter behavior, and coexistence with the earlier Gift acceptance candidate. The final coexistence case uses a synthetic Profile Gift and its real request replay; it is not another full cutoff/disconnect/recovery suite.

Evidence: docs/competitions/evidence/staff-authority-2026-10-12. The test harness sets a synthetic auth.uid context at the SQL boundary; it does not implement or validate JWT transport, Auth provider or Staff UI. v_staff_users remains untouched because complete target ACL/owner metadata is not available in this local evidence set.

## Staff-guarded command integration (LOCAL)

Run `node --test tests/competitions/staff-commands.test.mjs` with COMPETITION_PG_BIN set to the local PostgreSQL 17 binaries. This uses the real archived Staff baseline and the unchanged Staff candidate, synthetic accounts and an owned disposable loopback cluster. It never accepts DATABASE_URL.

Covers the same-transaction guard, independent capabilities, missing real guard, misleading pool role, rollback, concurrent edits, revocation during a real lock wait, principal change, local backend termination, lost COMMIT reply, creation retry, unchanged SQL authority, and client direct-access denial. Lost response injection occurs at the driver return boundary; no Production network or JWT validation is claimed. The fixture establishes synthetic principals only; runtime commands do not write identity claims.

Evidence: docs/competitions/evidence/staff-commands-2026-10-12/. The existing repository and foundation tests cover regression of the shared transaction change. The application adapter and Admin UI remain unchanged.

## Authenticated local Admin

`node --test tests/competitions/authenticated-http.test.mjs` validates signatures, claims, session ownership/revocation, actual Staff permissions, command conflicts and pool cleanup. `node tests/competitions/auth-admin-browser.mjs` uses the existing COMPETITION_PG_BIN / COMPETITION_PLAYWRIGHT / COMPETITION_BROWSER variables, creates its own ephemeral Vite/HTTP/PG environment, tests Admin operations and captures EN/AR screenshots at 320/390/1280. It blocks browser external requests.

`authenticated-fixture.mjs` is a synthetic signed issuer and a relevant auth.sessions schema fixture, not a full GoTrue server. No permissive authorization evaluator is substituted. Fixture setup warms PostgreSQL's timezone catalog on Windows without altering runtime timeouts. The local test chooser is under auth-preview only, outside the deployed entry. The primary app endpoint remains unset.

Evidence is under docs/competitions/evidence/auth-admin-2026-10-12/. No Production credentials/accounts, real Gift sends or reward mutations are used.

## Full local Supabase Auth lifecycle

Run the actual GoTrue provider and unchanged archived Staff authority with the existing COMPETITION_PG_BIN / COMPETITION_PLAYWRIGHT / COMPETITION_BROWSER settings and Docker Desktop running:

    docker pull supabase/gotrue@sha256:1736a63078f5922b198c4cbe50f80ab9a2d3b54fe8b7b6cfb2e9dc5dbbc12c6b
    docker pull postgrest/postgrest@sha256:0a46780309a604cdc8b56c776c6e5e15788ce58174d709e40459ab5a2d44d228
    node tests/competitions/full-auth-browser.mjs

The fixture creates an empty loopback PostgreSQL cluster, lets GoTrue apply its real Auth migrations, then restores the archived public/famo_private Security baseline while omitting its obsolete three-column Auth bootstrap. Accounts and sessions are created only through GoTrue APIs. It uses random ephemeral credentials and keys, a 120-second JWT and one-second reuse grace for tests only, and no real email delivery. It never accepts a remote database or linked Supabase project.

The actual Famo AuthContext/ProtectedRoute/Admin components use the real SDK through a dev-only client alias. An explicit, RLS-protected profile/Family read model exists only for bootstrap in the test schema; Competition permissions still come from the actual Staff guard. This is not proof of the target profile/Family schema or Realtime. Browser external HTTP requests are blocked.

Results and screenshots are under docs/competitions/evidence/full-auth-2026-10-12/. Counterexamples before the local refresh-family check and logout-order fix are preserved separately. The runner closes its owned services and data in finally.

For historical synthetic regression runners, set COMPETITION_AUTH_EVIDENCE_DIR to a new evidence directory before authenticated-http.test.mjs or auth-admin-browser.mjs, to preserve earlier checkpoints. Their refresh-token rows remain explicitly synthetic; they do not replace the full provider tests.

## Unsaved Competition drafts during token refresh

Use a fresh COMPETITION_AUTH_EVIDENCE_DIR for all three runners, including full-auth-browser.mjs:

    node --test tests/competitions/draft-continuity.test.mjs tests/competitions/authenticated-http.test.mjs tests/competitions/ui-model.test.mjs tests/competitions/acceptance-ui.test.mjs
    node tests/competitions/auth-admin-browser.mjs
    node tests/competitions/full-auth-browser.mjs

Draft continuity is memory-only and scoped to a server-verified user/session/endpoint/capability set. Tests cover dirty manual/automatic refresh, nested Gift/reward fields, creation inputs, transient permission outages, revoked/regranted authority, same-user new login, account isolation, late responses and retained revision/pool conflicts. A browser reload deliberately discards unsaved form data.

Fault routes forward the local Origin explicitly for Playwright route.fetch, which can omit browser Fetch Metadata. They assert the captured response is 200 before delaying it; a rejected request cannot masquerade as a stale allowed response. Real incoming browser requests and all server guards are unchanged.

See [the draft refresh checkpoint](../../docs/competitions/DRAFT-REFRESH-LOCAL-CHECKPOINT-2026-10-12.md).

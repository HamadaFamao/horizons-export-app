FAMO — IDENTITY / PRIVATE MEDIA / ROOM PACKAGE — LOCAL RUNBOOK

Run only from the isolated weekly-gift-continuation worktree. These harnesses create owned disposable databases, synthetic GoTrue accounts, local-only receipts/balances, and loopback HTTP services. They never accept a cloud target. The application package is outside supabase/migrations.

The application installation order is authoritative:

1. `installCompletePackage(db)` using `server/competitions/release-candidate/complete-manifest.json` order.
2. `installManagementSession(db)`.
3. `installIdentityRoomsPackage(db)` using `server/security/release-candidate/identity-rooms-manifest.json`.
4. Provision the already-reviewed independent Admin/worker runtime logins only after these catalog checks. Activating a login changes the fingerprint; do not reorder steps.

The fresh disposable baseline must restore the archived A11 metadata and boot the pinned real GoTrue provider. Do not run the SQL directly against an empty database, an existing user database, a linked Supabase project, or Production. Existing candidate files are not replacements for a target-specific release preflight.

PowerShell, from this worktree:

```powershell
$env:COMPETITION_PG_BIN='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.vercel/phase-a-postgres/minimal/pgsql/bin'
$env:COMPETITION_PLAYWRIGHT='C:/Users/Yousef/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:COMPETITION_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:SUPABASE_TELEMETRY_DISABLED='true'
node tests/competitions/verify-identity-rooms-package.mjs
node tests/competitions/identity-rooms-package.test.mjs
$env:COMPETITION_IDENTITY_ROOMS_PACKAGE='true'
$env:COMPETITION_ADMIN_EVIDENCE_DIR='docs/competitions/evidence/identity-rooms-package-2026-10-13/admin-confirmed'
node tests/competitions/admin-release.mjs
$env:COMPETITION_A11_FULL='true'
$env:COMPETITION_WIZARD_EVIDENCE_DIR='docs/competitions/evidence/identity-rooms-package-2026-10-13/wizard-confirmed'
node tests/competitions/quality-wizard-browser.mjs
```

Use a new evidence directory for future runs to preserve this checkpoint. Run the timed browser suites sequentially. Real provider tokens have intentionally short test lifetimes: browser tests wait for the newly verified UI session, and the Admin lifecycle scenario refreshes through GoTrue before its timed schedule. No fake token, disabled Security trigger, changed cutoff, or delayed production clock is involved.

`build-identity-rooms-package.mjs` is an explicit review-time compiler. It executes the accepted local installers against fresh synthetic state, copies all six SQL sources exactly, freezes the emoji IDs, and records stage fingerprints. It does not run during package installation. Do not rerun it to accept an unexplained predecessor or source mismatch. First diagnose the difference and review it.

Exact completed replay is a no-op only when both catalog and frozen emoji IDs match. Tests inject an interruption between private media and Gift activity to prove rollback; a separate lost-commit-reply injection proves retry recognizes the original completed installation. These are database-client fault injections, not a claim of tested OS power-loss recovery.

The standalone historical Gift activity installer intentionally still expects archived pre-acceptance Gift definitions. Do not run it after this compiled package, patch its guard, or revert the accepted Gift functions to make it pass. Use the reviewed composition order above.

Storage policy and Realtime provider configuration are references in `composition-plan.json`, not part of the application SQL. The Storage fixture operates on its own empty provider database. The Realtime fixture uses a separate Linux PostgreSQL target; full compiled-package WebSocket rehearsal is still pending. Never apply the empty-bucket policy to existing public media or switch an entire tenant to private-only based on this checkpoint.

Stop test services using their harness-owned cleanup. Do not stop unrelated Docker containers. No push, deployment, migration application to Cloud, actual reward grant, or transfer of real media is authorized by this runbook.

The pinned source/provider files and manifests use explicit byte-preserving Git attributes. Their content is unchanged; preserving line endings prevents a Windows checkout from silently invalidating the reviewed hashes.

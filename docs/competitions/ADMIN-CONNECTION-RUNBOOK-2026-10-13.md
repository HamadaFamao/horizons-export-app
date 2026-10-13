# Restricted Admin and complete Competition stack — local runbook

Only an owned disposable loopback PostgreSQL + pinned GoTrue/A11 fixture is supported. Do not remove the guards to point these files at Cloud. No production connection string, user row, image, credential or real reward belongs in this rehearsal.

## Ordered package

Use `complete-package.mjs` and `complete-manifest.json`, never filename sorting:

1. `20261013142442_competition_complete_local_stack.sql`: foundation, Staff capabilities, accepted A11 advisor/view restrictions, eight accepted Gift acceptance replacements, reward execution, operations + lifecycle guard, session worker, accepted independent-worker replacements, gateway boundary.
2. `20261013142440_competition_admin_connection.sql`: new private Admin schema and initially disabled restricted login.

The unusual filename order reflects CLI reservation order; the manifest is authoritative. Both files are outside `supabase/migrations` and execute in one outer transaction. The foundation's original outer BEGIN/COMMIT was removed only in the compiled copy. Every stage has structural predecessor/postcondition assertions; complete file SHA-256 values and the final catalog fingerprint are checked. Exact replay before credential activation is a no-op. Activation intentionally changes the role catalog: do not regenerate fingerprints or reinstall to bypass that difference.

Precondition: exact archived A11 metadata plus the pinned local GoTrue Auth schema, with the fixture's documented ownership mapping. No seeded competition, account or production row is part of the package. This closes local predecessor packaging; real target roles/extensions/provider versions and data constraints still need separate reconciliation. The earlier private-image/identity/room release candidates are not silently bundled into this Competition dependency chain.

Generation (`build-complete-package.mjs`) is a reviewed developer action using the previous checked installers. Installation uses complete SQL, never dynamic string replacement. Source hashes, changed predecessors and stage fingerprints are recorded in the manifest. Do not regenerate against unexplained drift.

## Admin process and credentials

`run-admin.mjs` reads an absolute `COMPETITION_ADMIN_CONFIG` path with exactly these fields:

```json
{"origin":"http://127.0.0.1:PORT","seriesId":"UUID","issuer":"http://127.0.0.1:AUTH_PORT","jwksFile":"ABSOLUTE_PUBLIC_JWKS_FILE","passwordFile":"ABSOLUTE_PRIVATE_SECRET_FILE","database":{"host":"127.0.0.1","port":5432,"database":"postgres","user":"famo_competition_admin_login"}}
```

There is no automatic login activation or secret generation in the runtime. The fixture enables SCRAM using random disposable credentials, verifies a wrong password is rejected, and removes temporary files. Use independent protected service credentials and read-only mounts with real OS ACLs for any later approved hosting. Windows file mode bits alone are not that proof. JWKS comes from trusted provider configuration, not the request JWT. The verifier accepts the exact issuer, audience authenticated, ES256 P-256, subject/session/expiry claims and a non-anonymous user.

The login has no memberships, no direct application/Auth table, column or sequence grants and no CREATE authority in application schemas/database. It reaches one private SECURITY DEFINER entrypoint. The gateway login cannot call that entrypoint. A trusted Admin server credential can assert the principal already verified by that server; the database does not independently verify JWT cryptography. Never give this credential to browsers, workers or clients.

Every Admin HTTP command uses this credential: permissions/workspace, draft create/save, budget/publish/lifecycle/reward operations, and worker register/delegate/revoke. `/machines` takes a closed operation plus public key/identity/context fields; it never accepts actor, role, private key or caller-selected series. Existing human Admin + publish/review authority remains required for worker approval. The UI has not gained an unreviewed machine-management screen.

Published Championship reads and identity/image services are separate existing adapters. The test harness composes the existing public-read adapter beside the restricted Admin handler; the standalone Admin process serves only Admin routes. It contains no broad test-pool fallback. Main production API routing remains unchanged.

## Commit and retry behavior

The trusted server verifies JWT at entry and again before COMMIT. SQL validates the live session and refresh family, ownership, expiry, deletion/bans, profile status and current Staff/Admin permissions. A private deferred constraint trigger repeats these checks at commit. Its short fence locks user/profile/session/active refresh rows and permission/ban tables, including absent-row insert races. It consumes its own check row inside the same transaction; there is no persistent JWT/session-context log.

A revocation committed before the final fence vetoes the transaction. A conflicting revocation after the fence waits until the already accepted transaction completes. Auth/Staff mutators are unchanged. These table locks need load/deadlock/latency validation before staging; bounded lock failures return a retryable conflict. This is not a high-throughput benchmark or an assertion of wall-clock commit ordering across all services.

Draft creation reuses the weekly identity. Stale saves return conflict without overwriting a newer revision. Budget/publication/reward/machine retry identities are the existing durable identities; a lost response does not mint a new reward or extend VIP twice. A process outage does not erase receipts. Refreshing a token retains the selected published competition using fresh authorized server state; dirty drafts retain their original revision, so conflicts remain visible.

Local limits: four active HTTP requests and four database connections, 256 KB JSON body, 20 KB headers, 5-second request/header deadline, 1-second lock timeout, 10-second statement timeout and 15-second idle transaction timeout. External rate limiting, TLS/private network, certificate verification, actual service identities, provider JWKS rotation and shared monitoring remain hosting gates. Do not merely remove loopback checks. Errors are redacted; a disabled database credential reports 503, while a revoked user session reports 401.

## Withdrawal and recovery

`quiesceLocalAdmin` is an offline, owned-local operator tool, never an HTTP route. It disables LOGIN, revokes the sole entrypoint, then terminates only that login's current-database sessions. Pending writes roll back; all competitions, budgets, grants, receipts and audit remain intact. A later re-enable needs explicit operator action and fresh privilege verification; renew credentials after suspected compromise. Do not undo credited balances or delete receipt identities to retry.

## Rehearsal commands

Set the existing `COMPETITION_PG_BIN`, `COMPETITION_PLAYWRIGHT` and `COMPETITION_BROWSER` environment paths, then:

```text
node tests/competitions/admin-release.mjs
node --test tests/competitions/admin-continuity.test.mjs
node --test --test-concurrency=1 tests/competitions/repository.test.mjs tests/competitions/staff-commands.test.mjs tests/competitions/authenticated-http.test.mjs
node node_modules/vite/bin/vite.js build
```

Use the direct Vite command because the existing npm build script references an absent generate-llms helper. No dependency upgrade is part of this work.

References: [Supabase session lifetime and revocation](https://supabase.com/docs/guides/auth/sessions), [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html), [PostgreSQL privileges](https://www.postgresql.org/docs/17/ddl-priv.html).

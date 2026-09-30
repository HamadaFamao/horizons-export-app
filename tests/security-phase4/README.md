# Phase 4 local authorization tests

No Cloud test target is supported. Use a disposable PostgreSQL 17 server bound to 127.0.0.1:54339 and set PSQL_PATH to psql.exe. Runners create/drop synthetic databases and remove temporary SQL in finally. Metadata fixtures contain definitions only; no Production user rows or credentials.

```text
node tests/security-phase4/database.mjs
node tests/security-phase4/consumers.mjs
node tests/security-phase4/retained-regressions.mjs
node tests/security-phase4/admission-regressions.mjs
node tests/security-phase3a-complete/consumers.mjs
node baseline/build.mjs
node tests/security-phase4/verify-source.mjs
```

Retained adapters execute accepted suites after Phase 4, without changing previous test files. The Phase 3B adapter exempts the explicitly replaced message/profile view and message SELECT metadata from old expectations; Phase 4 directly checks these boundaries. No other authority assertions are removed.

See baseline/FAMO-SECURITY-CORRECTION-PHASE4.md for decisions, field classification, rollout and forward repair. NO BLIND db push. Cloud mapping is unassigned until a separately approved rollout.

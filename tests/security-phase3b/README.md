# Phase 3B local verification

Use existing PostgreSQL 17 in a disposable cluster bound only to 127.0.0.1:54339. Never tunnel this suite to Cloud. Set PSQL_PATH to its psql executable. No API key, user token or real data is required. Runners create/drop uniquely named synthetic databases and remove temporary SQL files in finally.

From the repository root:

    node tests/security-phase3b/database.mjs
    node tests/security-phase3b/phase3a-regression.mjs
    node tests/security-phase3b/consumers.mjs
    node tests/security-phase3a-complete/consumers.mjs

The last suite requires existing esbuild (normal node_modules or NODE_PATH). No frontend build/deployment is required. Expected results: 305 + 240 database checks; 26 + 38 source/consumer checks.

The fixture starts with the accepted Phase 3A definition-only fixture and migration, then exact current supplemental functions/ACL/schema constraints. Tiny synthetic Bag/block tables support the real Gift settlement leaves; no full Bag/agency rewrite or new financial audit is claimed. No Production rows, credentials, sessions or raw evidence are checked in. Predecessor JSON is reviewable schema/function source, not a customer-data dump.

The Phase 3A adapter leaves accepted tests unchanged. It accounts for exactly four PK admission-call replacements, four ordinary execute ACL reductions and three target relation changes; the dedicated Phase 3B matrix verifies these deltas explicitly. Stored PIN/admission/Realtime/token logic remains exact.

Run consumers.mjs before any separately approved rollout: it fences the reviewed frontend/Edge hashes. Re-read all seven predecessor snapshotSQL queries; compare exact snapshots and fingerprints. Source guards are not a substitute for deployed artifact parity. Apply only the new migration if separately authorized. NO BLIND db push.

See ../../baseline/FAMO-SECURITY-CORRECTION-PHASE3B.md for authority/dependency matrices, observed RPC replay bypass, legacy INVOKER retirement, Advisor expectation and forward-repair boundary.

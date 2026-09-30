# Phase 3A complete local security regression

Use only a **disposable PostgreSQL 17 cluster** listening on loopback port 54339. Never set up a tunnel to Cloud for this suite. Set PSQL_PATH to the local psql executable. It uses postgres locally to create/drop uniquely named synthetic databases; no Cloud key or production data is needed.

From the repository root:

    node tests/security-phase3a-complete/database.mjs
    node tests/security-phase3a-complete/consumers.mjs

The consumer suite requires the repository's existing esbuild dependency. The database runner materializes fixture.json into an owned temporary directory to preserve the exact historical CRLF function bodies and deletes it in finally. The predecessor files contain metadata/definitions only; fixture rows/PINs are synthetic. Both guards are reconciled against Cloud read-only metadata, not Cloud rows.

Expected result: 243 database checks and 38 consumer/Edge checks PASS. Edge syntax transpilation and mocked token authority are not a full Deno typecheck or physical provider acceptance. The candidate migration is supabase/migrations/20260929235355_security_phase3a_complete_voice_room_admission.sql.

The separate ../security-phase3a directory is the superseded, intentionally BLOCKED draft/reproduction. Its proposed-admission.json is not a deployable migration and its reproduction ends with exit code 2 when it proves the old PIN disclosure. Do not use it as the final suite or deploy it.

See baseline/FAMO-SECURITY-PHASE3A-COMPLETE-ADMISSION.md for the rollout requirements, storage-hardening deferral and evidence limits. No blind db push.

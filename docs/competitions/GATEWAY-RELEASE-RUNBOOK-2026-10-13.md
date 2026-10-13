# Competition gateway release package — local rehearsal
This is a LOCAL release candidate, not deployment authorization. All entrypoints reject remote origins/DB hosts and retain local_only markers. No Production connection or credential is supplied.

## Artifact and install boundary
The complete two-file incremental SQL package is under server/competitions/release-candidate, outside supabase/migrations. manifest.json records exact ordered predecessor sources, stable catalog fingerprints and file hashes. Fingerprints cover functions/owners/ACLs, role flags/settings/membership, schemas, relations/columns/defaults/triggers/constraints, views, indexes, policies and default privileges; they exclude user data and credentials. Candidate SQL bytes are protected from Git newline conversion. Install using installReleasePackage against the owned synthetic fixture: it verifies file integrity before any writes, applies both files in ONE transaction, rejects drift and treats exact poststate replay as a no-op before provisioning a password. There is no install-time function-body string replacement. Build generation still uses the independently tested prior installer to materialize the FOUR accepted patches.

The predecessor is full local A11/Auth plus foundation, Staff, advisor/view hardening, Gift acceptance, rewards, operations and the session worker. The package is not a full empty-database migration and cannot be directly applied to Cloud. Full predecessor migration packaging and real provider role/extension reconciliation remain release gates. Do not regenerate the catalog fingerprint merely to accept unexpected drift; review the diff first. After LOGIN provisioning the catalog intentionally differs; do not rerun installation as if it were the pre-provisioning stage.

## Security/credentials
- Gateway database identity: famo_competition_gateway_login, initially NOLOGIN. Only SET ROLE famo_competition_machine_host, without INHERIT/ADMIN. No application table privilege or application schema access as login; host reaches only key and step in the private machine schema.
- Removing PUBLIC USAGE on public prevents reaching legacy PUBLIC functions. Existing roles' effective access is explicitly preserved except the isolated host. Existing function ACLs/bodies/RLS remain unchanged apart from the FOUR already accepted worker patches.
- The gateway is a TRUSTED signature verifier. Its DB credential can invoke the bounded key/step authority; do not give it to the worker or clients. SQL retains delegation/live permission/budget/reward checks; SQL does not independently verify ES256.
- Operations owns the gateway DB secret; the worker owner holds only its ES256 key; human Admin owns registration/delegation approval; an offline migration operator owns schema changes. These are separate credentials/processes.
- Real deployment must use a private network, TLS 1.2+ (prefer 1.3), hostname/CA verification for both DB and HTTPS, no rejectUnauthorized:false, exact issuer/audience binding, mounted read-only secret files and OS/service-account ACLs. Local HTTP/SCRAM proof does not establish these remote properties. Do not simply remove local guards.

## Local process configuration
run-gateway.mjs reads the absolute path COMPETITION_GATEWAY_CONFIG. Exact JSON fields:
~~~json
{"origin":"http://127.0.0.1:PORT","database":{"host":"127.0.0.1","port":5432,"database":"postgres","user":"famo_competition_gateway_login"},"passwordFile":"ABSOLUTE_PRIVATE_FILE"}
~~~
run-worker.mjs reads COMPETITION_WORKER_CONFIG:
~~~json
{"origin":"http://127.0.0.1:PORT","machineId":"UUID","keyId":"UUID","delegationId":"UUID","privateKeyFile":"ABSOLUTE_PKCS8_FILE"}
~~~
No secret value belongs in these JSON examples, command arguments, Git, browser, logs or evidence. The test creates disposable secret files in its owned runtime directory and removes them. Runtime dependencies are the existing pinned pg 8.16.3 and jose 6.1.3 server lockfile; no new dependency or upgrade.

## Key replacement and revocation
Generate a NEW key + machine UUID, register the public key through a real authenticated Admin and give the new machine an explicit reviewed delegation. Revoke the old cycle delegation before delegating that cycle to the new machine (one active delegation per cycle). Revoke the old machine, stop its process, remove its private key from the approved secret store. No implicit renewal or in-place key replacement. Frozen competition/reward grant IDs remain unchanged; already granted rewards do not repeat. Expired/blocked delegation replacement requires explicit Admin action.

## Limits, retention and monitoring
One local gateway process has a token bucket: burst120, refill4 requests/sec, max4 active, body256 bytes, bearer4096 characters, headers8192 bytes, request/header timeout5s. The database pool max4, connection timeout2s; transactions retain READ COMMITTED, lock1s, statement10s and idle15s. 429/503 return Retry-After. These are rehearsal defaults, not load-tested fleet limits; multiple replicas/restarts require an external shared ingress rate/connection limit before deployment.

Structured stdout contains event, status, outcome and elapsed milliseconds; worker state contains only phase/counters/operation. Never log tokens, signatures, body, private keys, database URLs, user/machine/delegation IDs or raw database exceptions. The loopback health route reports PROCESS health and aggregate counters, not authorization or DB readiness. The gateway rechecks actual privileges on every DB request and fails closed on drift, including inbound role membership and column/sequence grants.

Request receipts, award receipts and execution audit remain immutable and retained. No automatic deletion, TTL or truncation is authorized. Request growth is rate-bounded per running process, not globally bounded storage. Before staging, Operations must set storage/age alerts and approve an archival/retention design; do not delete jti identities to save space or discard award/audit evidence. Pause admissions when capacity is insufficient. Request cleanup remains an explicit release gate, not an implemented purge job.

Monitor: sustained5xx/database_unavailable, unexpected403 after valid delegation, worker authorization_required/blocked, repeated recovering, jobs overdue for more than2 polling windows, mismatch between expected grants and receipts, storage/receipt growth and proof expiry/clock skew. Investigate through restricted operator tools; never expose private tables in browser/Data API for monitoring. Verify host clock synchronization. No external alert service was configured locally.

## Failure recovery / rollback
1. Stop ingress and workers; in-flight operations may already be committed. Preserve their outcome.
2. Disable the dedicated login and revoke its host membership; terminate only sessions whose exact usename is the dedicated gateway login. quiesceLocalGateway exercises this locally.
3. Keep all schemas, publications, budgets, grants, receipts, machine/jti records and audit. Do not undo credited balances/VIP expiry; do not restore broad PUBLIC schema USAGE as a quick rollback.
4. Resolve the fault and reconcile immutable receipts. Any re-enable/re-delegation is explicit; use new credentials after suspected compromise. Retry through the canonical frozen grant identity.
5. Validate current role/owner/ACL/definition drift and fresh signed-request replay before restarting. Never reset the database or reuse a destroyed deployment receipt history.

Primary references: [PostgreSQL privileges](https://www.postgresql.org/docs/17/ddl-priv.html), [role membership](https://www.postgresql.org/docs/17/role-membership.html), [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles). Changelog checked2026-10-13; the upcoming HTTP CBC cipher deprecation does not change local SQL design. Existing Security findings, unsupported cosmetic rewards, first real competition approval, Staging/load/physical-device proof and Production approval remain gates.

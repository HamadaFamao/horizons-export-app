# Competition gateway release rehearsal — Security change scope
Date: 2026-10-13. LOCAL ONLY; no deployment, Cloud or real data.

The prior independent machine contract and gift_acceptance_v1 remain unchanged.

## Planned changes disclosed before implementation
1. A dedicated famo_competition_gateway_login, initially NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS. It may SET ROLE only to famo_competition_machine_host (no ADMIN or INHERIT option). It receives no table privileges and no human/service_role membership.
2. PUBLIC currently has USAGE on public, allowing the machine host to reach legacy PUBLIC functions. PostgreSQL has no per-role DENY. Remove PUBLIC USAGE on this single application schema and explicitly preserve existing roles' effective USAGE except the machine host. Do not change function/table ACLs, RLS policies or Gift/Staff/VIP bodies. New roles will require intentional schema grants.
3. Gateway execution must verify session/current identity, the actual schema/role privilege boundary and the exact key/step allowlist. A private schema barrier, not search_path, is the access control.
4. Package the prior four accepted definition patches plus private machine schema as complete SQL; exact stable catalog fingerprints reject predecessor drift. Package the new boundary as a second ordered SQL file. Keep both outside supabase/migrations and loopback guarded.
5. Bound HTTP bodies, concurrent requests, aggregate request rate and timeouts. Emit only redacted outcome/status/timing counters. Preserve immutable request and reward receipts; do not silently add destructive retention. Document capacity thresholds, archival gate and key replacement.
6. Rollback is quiescence: stop admission, disable login, revoke the machine-role membership and terminate only verified gateway sessions. Retain schemas, grants, award receipts and immutable audit history. Do not restore a broad PUBLIC grant as routine rollback.

## Local proof required
Fresh full A11/Auth predecessor, standalone SQL install without string-patching at install time, drift rejection with no partial state, real limited-role connection and password failure, denied SET ROLE/data access/direct legacy calls/claim spoofing, signed worker lifecycle and exactly-once awards, live revocation, HTTP loss/restart/retry, redacted monitoring, existing Admin/Auth browser regression and non-destructive quiescence.

## Ownership and release gate
DB secret belongs only to the trusted gateway; ES256 private key belongs only to the worker; deployment/migration credentials belong to an offline operator. Human Admin registration still uses the prior verified Auth bridge, whose test pool is not a deployment-ready human gateway. No secret in browser, source, CLI arguments, evidence or logs. Real TLS/hosting, fleet quotas, provider role reconciliation, migration of the complete accepted predecessor stack and Staging remain separately reviewed gates.

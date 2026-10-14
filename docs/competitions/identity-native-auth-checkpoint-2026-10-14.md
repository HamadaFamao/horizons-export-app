> Superseded on 2026-10-14. Supabase explicitly does not support project-specific pg_net ACL changes. Do not apply the former schema-owner boundary or send its provider request. The supported candidate is now server/security/rest-candidate/README.md; historical evidence below is retained.

# FAMO Competition identity — native issuer checkpoint

2026-10-14. Local implementation verified; hosted activation blocked by a verified Supabase-owned schema grant. No Production mutation or competition/reward action.

The missing Storage issuer now has a concrete implementation: native GoTrue login/refresh for a server-reserved worker, current-session SQL guard, protected Storage and explicit hosted identity/cleanup factories. The worker is excluded from human signup artifacts.

A regression was found and fixed: RLS denial could produce a successful empty delete result and let cleanup acknowledge an object that still existed. Native worker denial now raises an authorization error; actual provider tests verify the retained object and failed delete after revocation.

Read-only target preflight matches the signup function and trigger predecessors. It also confirms PUBLIC USAGE on public and net. The current postgres connection cannot change the provider-owned net ACL. The prepared boundary preserves every prior role's effective access and stops before mutation when its legitimate owner is unavailable.

Implementation: server/security/hosted-candidate/native-media-credential.mjs and native-identity-service.mjs.
New SQL: 20261014013541_competition_native_media_auth_candidate.sql and 20261014014638_competition_identity_schema_usage_boundary.sql.
Contract, explicit order and limits: server/security/hosted-candidate/NATIVE-MEDIA-AUTH.md.
Provider request draft: docs/competitions/identity-provider-request-2026-10-14.md (not sent).
Evidence: docs/competitions/evidence/native-media-auth-2026-10-14/.

Validation: 13 native Auth/Storage + 6 A11 + 4 boundary + 5 historical Storage + 33 adapter tests = 61 passing tests, plus 3 frozen-package checks. No live browser claim or UI source change. Local advisors retain 11 baseline ERROR and 106 WARN, with no new media-auth-schema finding.

Remaining sequence: legitimate provider ACL activation, private credential provisioning, host/route deployment, explicit privacy/photo UI integration and real browser smoke tests. Names/photos must not be reported live before these finish.

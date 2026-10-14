> Superseded on 2026-10-14. Supabase explicitly does not support project-specific pg_net ACL changes. Do not apply the former schema-owner boundary or send its provider request. The supported candidate is now server/security/rest-candidate/README.md; historical evidence below is retained.

# Provider request draft — not sent

Project: wymywyrdahtahkfxxkkt (FAMO)
Purpose: isolate new private Competition identity/media roles while preserving existing roles' effective access.

Read-only verification on 2026-10-14 found PUBLIC USAGE on public and net schemas. net is owned by supabase_admin. Our postgres connection is not a superuser or member of that owner role and cannot revoke its grant. Three proposed runtime roles are absent.

Please review and execute under legitimate schema-owner authority:
server/security/hosted-candidate/20261014014638_competition_identity_schema_usage_boundary.sql

The transaction:
1. Requires the new runtime roles to be absent and exactly the observed two schemas to have PUBLIC USAGE.
2. Requires legitimate ownership of both schemas before any change.
3. Preserves every existing role's effective USAGE using explicit grants.
4. Removes blanket PUBLIC USAGE only from public and net.
5. Verifies preservation and rolls back on any mismatch.

No schema ownership, role membership, table/function privileges, user records, Storage objects, gifts, balances or rewards should change. Do not transfer net ownership or assign supabase_admin to a runtime. New roles must start without blanket application access.

If this grant-preserving change is unsupported for managed net, please provide a documented supported isolation mechanism with the same effective access boundary. No privileged fallback was deployed.

Local evidence: 4/4 non-owner rejection, grant-option rejection, preserved-access and future-role isolation checks. The Production operation remains unexecuted.

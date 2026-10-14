> Superseded on 2026-10-14. Supabase explicitly does not support project-specific pg_net ACL changes. Do not apply the former schema-owner boundary or send its provider request. The supported candidate is now server/security/rest-candidate/README.md; historical evidence below is retained.

# Native media identity authority — local checkpoint, 2026-10-14

Native Supabase Auth issuance is implemented and locally verified. No project signing secret, runtime service-role key, global Auth hook or spoofed member session. **Not deployed.**

## Contract and code

- An operator reserves a new random worker UUID in private, owner-only famo_media_auth.workers, initially disabled. Existing Auth/profile UUIDs cannot be enrolled. Registrations remain as permanent tombstones.
- A legitimate one-time Auth Admin operation creates that exact UUID with role famo_media_worker, a generated private password and confirmed internal email. GoTrue issues and rotates real signed tokens. No direct Auth user/session/refresh inserts.
- native-media-credential.mjs serializes initial login and refresh, pins issuer/worker/role/session, limits token lifetime to one hour, bounds responses and rejects redirects. Lost/rejected refresh fails closed without password re-login. Restart requires the approved private credential; close rejects pending results.
- native-identity-service.mjs composes the credential, private store and restricted identity or cleanup connection. Importing it reads no environment, connects nowhere and creates no route. This media identity is separate from the independent Competition reward worker.
- Storage RLS checks the live registry lease, current GoTrue user role/ban/deletion, original session and unrevoked refresh family. Withdrawal rejects reads, writes **and deletes**, including already-issued tokens. Authorization denial raises an error rather than filtering to an empty result that could falsely acknowledge a denied deletion.
- Both signup functions remain byte-identical with unchanged owner/ACL. Their trigger predicates skip only reserved worker UUIDs. A deferred Auth constraint verifies the final role at commit because GoTrue assigns it after inserting the user. A profile fence prevents later human-profile creation. Workers have no FAMO ID, Staff status, wallet, signup reward or reward history.
- Ordinary signup and private member identity contracts retain their behavior. No existing-user enrollment, privacy opt-in or public-image copying.

The old sessionless store mode remains for historical regressions only. New hosted composition requires native Auth identity and its SQL session policy; never deploy the old mode as a fallback.

## Exact Production dependency, verified read-only

Production currently grants schema USAGE to PUBLIC on both public and net. A new restricted login inherits that authority; PostgreSQL has no individual-role DENY overriding PUBLIC.

20261014014638_competition_identity_schema_usage_boundary.sql runs **first**, before new runtime roles exist. It preserves every existing role's effective USAGE with explicit grants, removes only the blanket PUBLIC grant, and compares all prior/after effective access atomically. No existing table/function privileges, role memberships, schema ownership or users change.

Live metadata on 2026-10-14:
- public owner: pg_database_owner; current postgres connection has owner authority.
- net owner: supabase_admin; current connection is not that owner, not a superuser and has no USAGE grant option.
- Exact signup functions/ACLs and trigger predecessors match the candidate.
- The three runtime roles and new identity namespaces are absent.

**The current connection cannot apply this boundary.** The legitimate provider owner must review and execute the preserved-access change. Do not impersonate supabase_admin, change ownership, elevate runtime credentials or weaken the boundary. A grant option alone cannot revoke a different owner's grant.

This is a verified provider-authority dependency, not an automatic approval rejection. No Production mutation was attempted. The provider request is prepared but not sent.

## Explicit activation order after the provider gate

Never sort candidates by filename.

1. Recheck schema ACLs, roles, default privileges and function/trigger predecessors. Have the legitimate owner apply 20261014014638_competition_identity_schema_usage_boundary.sql atomically.
2. Apply 20261014005821_competition_identity_hosted_candidate.sql. Create an empty private competition-private-avatars bucket through Storage API, PNG-only and 65,536 bytes. Do not migrate old images.
3. Apply 20261014010948_competition_identity_storage_policy_candidate.sql and 20261014013541_competition_native_media_auth_candidate.sql atomically. No worker may authenticate before the native guard is installed.
4. Reserve a fresh UUID disabled, provision it through Auth Admin, verify no human/economy rows, and enable a time-bounded registry lease. Store its email/password and expected UUID in the private host secret store. The one-time Admin credential must not reach runtime.
5. Provision separate identity/cleanup SCRAM credentials, verify exact runtime boundaries and installer membership flags, and compose the native factory. Preserve pinned TLS/CA, original member bearer verification, canonical paths, bounded image input and no-store responses. Package the pinned Sharp runtime.
6. Wire host routes and the frontend factory with explicit owner privacy/photo controls. Run real hosted owner/viewer, block, logout/refresh, account-switch, replacement and deletion flows before claiming live completion. This checkpoint has no hosted browser proof.
7. Enable cleanup with its independent credential and durable claim/ack lease. Rotation withdraws the lease and advances the session floor before rotating Auth/host credentials, then explicitly re-enables/restarts. A disabled registration stays disabled across restarts.
8. Roll back exposure by disabling the host route and withdrawing registry/DB credentials. Preserve bytes, receipts, tombstones and cleanup outbox. Do not restore blanket PUBLIC USAGE while isolated runtime roles remain.

## Evidence this turn

- 13/13 real GoTrue + Storage cases sharing one disposable PostgreSQL DB: refresh, forgery, metadata spoofing, lost response, ban/deletion, withdrawal on read/put/delete, immutable retry.
- 6/6 full archived A11 + real GoTrue cases. Every existing function body/owner/ACL unchanged by the native-worker migration.
- 4/4 schema boundary cases: non-owner rejection matching Production, grant-option rejection, preserved prior access, future-role isolation.
- 5/5 historical actual Storage regressions.
- 33/33 identity, published leaderboard and draft/session continuity regressions.
- 3/3 frozen identity/Rooms package checks. Native factory imports without connections.
- Local A11 advisors: 11 ERROR / 106 WARN from the existing synthetic baseline, zero findings mentioning famo_media_auth. Not a current Production advisor count.

All accounts, tokens, uploads and balances are synthetic and locally disposed. No lifecycle, gift send, settlement, Coins/VIP grant or deployed frontend changed.

## Primary references

- [Pinned GoTrue Admin API: account creation and role assignment](https://raw.githubusercontent.com/supabase/auth/v2.197.0/internal/api/admin.go)
- [Storage custom roles](https://supabase.com/docs/guides/storage/schema/custom-roles)
- [Storage API owns object metadata](https://supabase.com/docs/guides/storage/schema/design)

The Admin HTTP API accepts the role field even though the installed JS SDK's attributes type omits it; native-provider tests verify the wire contract.

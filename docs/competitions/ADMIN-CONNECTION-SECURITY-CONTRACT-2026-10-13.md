# Admin connection and complete local stack — Security contract

Scope: disposable local A11/Auth database only; no Production, Cloud, real users, deployment, or automatic role activation. Supabase CLI reserves the two timestamped filenames; neither is kept in the deployable migrations directory.

Changes announced before implementation:

- Add a disabled, NOINHERIT, non-superuser Admin database login with no role memberships and no direct application table/sequence privileges. Its sole application entrypoint is a closed SECURITY DEFINER dispatcher in a private schema. It cannot assume authenticated, service_role, worker, grant-host, or postgres roles.
- The trusted loopback Node boundary verifies the actual ES256 Auth JWT before passing its subject, session_id and expiry to the dispatcher. Browser-supplied actors, claims and operation names outside the closed list are rejected. The database login is a trusted server credential, never a client credential or a JWT substitute.
- Reuse the accepted Staff permission resolver and Operations/Coins/VIP authority without replacing their definitions. Move the existing draft aggregate reads/writes behind the private API; preserve draft revision/pool conflict checks, catalog-derived snapshots, reward validation, and unavailable cosmetic authority.
- Check live session ownership, expiry, refresh family, account deletion/bans and Staff permissions. Recheck at commit using a private deferred trigger; lock existing session/user/profile/refresh rows and the permission/ban tables during that final check so both updates and newly inserted overrides are ordered with commit. These brief table locks require later load validation; they do not change Auth or Staff mutators. An earlier committed revocation vetoes the transaction; a later blocked revocation follows the already-sealed transaction.
- Compile earlier accepted foundation, Staff, A11 advisor/view, Gift acceptance, reward, operations, session-worker and machine/gateway changes into complete ordered SQL with exact catalog and file-hash gates. No install-time body rewriting. Replay of the exact completed package is a no-op; drift fails before mutations; interruption rolls back the entire stack.

The earlier approved eight Gift hooks, Competition lifecycle guard and four worker authority hooks remain explicit in the bundle. This work adds no new modifications to those bodies. Archived A11 metadata plus the pinned local GoTrue migrations remain prerequisites; this is not a Production baseline or real-data migration. Separate image/privacy/room release work is not silently included in the Competition dependency stack.

No new reward semantics. Coins use the approved promotional budget. VIP contract remains closed. Cosmetics remain unavailable until their approved adapters exist. Browser routes and DTOs remain compatible.

Worker operator scope, disclosed before addition: the same closed Admin API calls the existing register/delegate/revoke functions with real can_publish + can_review + existing Admin checks. Public key validation remains at the trusted server. The series comes from server configuration. No worker function body or grant rule changes.

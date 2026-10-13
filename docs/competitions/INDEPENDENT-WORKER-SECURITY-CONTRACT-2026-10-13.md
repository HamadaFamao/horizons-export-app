# Independent Competition worker identity — LOCAL Security integration contract
Date: 2026-10-13. Written BEFORE implementation.
Authorization: user requested independent identity contract, local Security integration and permission/revocation/retry tests. No Production, Cloud, real data, real rewards or deployment.

## Trust boundary
Machine has an independent ES256 signing key and UUID. Registration rejects an existing Auth user UUID; runtime validation also rejects a subsequent collision, preserving distinct audit identities. It gets NO database connection, Admin JWT, refresh token or service_role key. A dedicated loopback-only server gateway verifies signatures using registered immutable public keys. Existing PUBLIC SQL grants make direct machine SQL access unsuitable without a broader ACL audit; that approach is excluded.

Private famo_competition_machine_host NOLOGIN role is held only by the trusted local gateway. Machine requests cannot choose SQL, actor, recipient, reward, amount, series or lifecycle operation. Their sole command is POST /__competition_machine_local/v1/step with a delegation UUID. The server derives the next permitted action from durable state. No client-facing App/Data API integration.

Proof: pinned issuer famo-competition-machine-local-v1; audience equals the configured exact loopback gateway origin; ES256 only; typ JWT; registered key id + machine subject; UUID jti; integer iat/exp with <=30s lifetime, no future issuance; POST method, full request URL and SHA-256 of exact body bound in signed claims. Public keys contain no private material. Every request rechecks registration/key expiry and revocation in the database. No token-specified key URL/JWK or algorithm negotiation.

## Explicit human authorization and scope
A real verified GoTrue Admin with view, publish and review permissions may register a machine public key and issue a delegation only for a published competition with its immutable approved promotional budget/revision. Expiry is explicit and at most 30 days. Logout/refresh-token expiry does not cancel this explicit delegation. Revoking the delegation or machine, expiry, loss of the approving Admin's required permissions/Admin status, deletion or ban denies further execution. Revocation is irreversible; a replacement machine/key requires new registration/delegation. No silent renewal.

Machine can start/freeze/prepare/grant/finish the named cycle only. No budget approval, publishing, editing, archival, staff administration or arbitrary economy mutation. Unique active delegation per cycle; existing session-bound job/receipts remain independent and canonical reward uniqueness protects concurrent authorized operators.

## Security changes, exact allowlist
New private schema famo_competition_machine: immutable identity/key registration; explicit delegation; job progress; append-only events; unique request receipts; private transaction execution context. RLS on all tables, no client grants, no direct host writes. Admin enrollment/revocation uses the existing live human Auth bridge.

Only these FOUR existing definitions change; owners/signatures/ACLs remain:
1. famo_competition_ops.require_access(text): accept a validated private machine execution context for only the existing view/publish/review capabilities needed by the closed worker dispatcher. Otherwise preserve human path unchanged.
2. famo_competition_rewards.require_authority(): accept the same bounded context, returning the MACHINE UUID for audit rather than spoofing the approving human. Otherwise preserve human path unchanged.
3. public.activate_vip_plan(uuid,integer,integer): for the dedicated gateway role require exact target/effective-tier/duration from its current frozen grant before the unchanged VIP arithmetic. Existing human/service role checks remain.
4. public.guard_profile_vip_authority(): gateway updates require the exact target and old/new VIP entitlement transition computed from that grant; never fall through the legacy maintenance-role branch.

No auth.uid/role/claims are fabricated. No public.is_admin, Staff resolver, Gift settlement/timestamp, wallet/add_reward/ensure_wallet or grant algorithm changes. Existing receipts retain actor_id, now explicitly machine UUID for this path; a separate append-only execution event links the machine, delegation and approving Admin.

Transaction context is private database state keyed by backend PID + full transaction ID, created only inside the closed step entrypoint, limited to one delegation/operation/grant, and deleted before success. No caller-controlled GUC is used as authority.

## Revocation and concurrency
READ COMMITTED only. Revalidate machine, delegation, approved scope and approving Admin before/after operations. Final sealing locks machine then delegation and the approving Admin authority rows, revalidates, and holds locks through COMMIT. A revocation committed while a reward is blocked aborts that reward and job progress. If execution already holds its final seal, revocation waits; success acknowledged before revocation takes effect is not reversed.

Key/delegation revocation commands use the same deterministic lock order and return only after commit. A DB deferred commit check revalidates the private execution receipt before accepting its transaction, including proof/registration/delegation expiry. No transaction can use an old REPEATABLE READ snapshot to bypass revocation.

Each signed jti plus machine identifies one immutable request result. Exact replay returns that result while authority remains valid; different reuse fails closed. Expired proof needs a fresh proof. One job operation, award receipt and request receipt commit atomically. Retry identities never become award identities. Lock contention gets bounded backoff; domain errors block the job. Revoke/expiry is not retried as a transient fault.

## Local validation and release gate
Use disposable full A11/Postgres + real GoTrue, real ES256 signing and actual loopback HTTP. Test forged/wrong/expired proof, scope/body/jti confusion, direct SQL/API denials, logout independence, permission loss, machine/delegation revocation while blocked, final-seal ordering, concurrent dispatch, rollback and lost acknowledgement, exact retry, higher-tier VIP preservation and budget uniqueness. Compare all pre-existing function definitions/owners/ACLs allowing only the four specified definitions; run Advisors and session-bound regression.

Local gateway retains the existing isolated competition_test fixture pool. Production must replace this with a reviewed private gateway login/hosting and secrets boundary; no claim of a hardened Production DB login is made. Production TLS/network isolation/key custody/rotation, migration drift, rollout and real-data approval remain separate.

References: PostgreSQL 17 role membership and transaction isolation; Supabase database functions and changelog checked 2026-10-13. Current HTTP cipher deprecation does not affect pinned loopback-only fixtures.

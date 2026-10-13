# FAMO WEEKLY GIFT CHAMPIONSHIP — INDEPENDENT WORKER / SECURITY LOCAL CHECKPOINT
Date: 2026-10-13
Status: INDEPENDENT WORKER IDENTITY = LOCAL CANDIDATE VERIFIED
Source candidate: 9deb268b016c4dbc46ef0c28e63df896293a850d
Prior checkpoint: e4fab63c32dbbef971ceb92f4be517e0203a89e4
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-independent-worker-local-20261013

LOCAL synthetic data only. No Cloud/Production access or mutation, real-user data migration, real promotional budget, real reward, deployment or push.

## What is now implemented
The worker has an independent ES256 signing key and machine UUID. A trusted loopback gateway verifies short-lived signed requests against immutable registered public keys and explicit per-competition delegations. It needs no Admin session, refresh token, service_role key or direct SQL connection. A real Admin grants the delegation while authenticated; subsequent logout does not cancel it.

A delegation binds one published competition, series, publication revision, approved Coins limit and explicit expiry. The server selects the next lifecycle/reward operation. The request cannot specify recipient, reward, amount, actor, SQL or arbitrary operation. The worker can start/freeze/prepare/grant/finish; it cannot publish, approve budgets, change rewards, administer Staff or archive.

The key, delegation, approving Admin's live permissions/status and proof validity are checked inside the transaction. Machine/delegation revocation committed while a grant waits aborts the grant. A final lock seals acceptance: revocation waits if execution has already reached that point, then prevents subsequent execution. A deferred COMMIT check also rejects expired proof before accepting the transaction.

Request replay has a durable unique machine+jti identity and fingerprint. Exact retry returns the same result; conflicting reuse is rejected. Award identity remains the existing frozen competition/reward identity. Lost HTTP success, concurrent dispatch and fresh proof after expiry do not duplicate awards. The worker re-signs expired proofs after network delay, backs off on transient failures and stops on revoked authority.

Machine UUIDs cannot reuse an Auth user's UUID. Receipts and lifecycle events identify the machine as actor; the private execution event separately records the delegation and approving human.

## Security changes actually made
The contract was written and the change scope explained before implementation. The installer checks predecessor definitions and allows exactly these four definition changes, preserving their owners, signatures and ACLs:

| Definition | Local change |
| --- | --- |
| famo_competition_ops.require_access(text) | Validated private machine context for the closed dispatcher's view/publish/review operations; existing human branch retained |
| famo_competition_rewards.require_authority() | Validated bounded machine authority; machine actor UUID, no fabricated human claims |
| public.activate_vip_plan(uuid,integer,integer) | Gateway role must match the current frozen VIP grant's target, effective tier and duration |
| public.guard_profile_vip_authority() | Gateway role must match the exact old/new VIP transition and cannot fall through legacy maintenance authority |

720 other existing functions were unchanged. Owners/ACLs of all 724 pre-existing public/famo functions were preserved. Gift/Security settlement, the accepted gift_acceptance_v1 contract, public.is_admin, Staff resolvers, wallet/add_reward/ensure_wallet and the canonical grant algorithms were not changed.

Added one private NOLOGIN role and a private RLS-enabled schema for registration, delegation, job state, signed-request receipts, short-lived transaction context and append-only audit. No anon/authenticated/service_role grants, no direct host table writes, no new App or Data API route.

VIP COMPETITION REWARD CONTRACT = CLOSED. Existing higher VIP remains higher and extends once. Promotional Coins remain within the immutable approved budget.

## Executed verification
23/23 integration scenarios passed on the final source using disposable PostgreSQL, full local A11, real GoTrue/PostgREST, real ES256 signatures and real loopback HTTP.

- Four-definition allowlist, old owners/ACLs, private table/function permissions and independent identity namespace.
- Admin-only registration/delegation, forged human session denial, private-key rejection, immutable key/context and unpublished-cycle denial.
- Forged signature, wrong issuer/audience/method/body, expiry, unsupported algorithm/header, extra authority claims and cross-machine scope denial.
- Exact/concurrent signed-jti replay and conflicting reuse.
- Operation after real Admin logout and automatic fresh-proof recovery after actual delayed HTTP submission.
- Unchanged successful Gift acceptance drives start/freeze and frozen Sender/Receiver reward preparation.
- Approver permission revocation, delegation revocation, machine-key revocation and delegation expiry while a reward is blocked.
- Lock-contention retry without a partial award; proof expiry at deferred COMMIT rolls back award, receipt and progress.
- Lost HTTP acknowledgement plus exact retry; two independent signed worker loops produce exactly two receipts.
- Coins +100 once, VIP Level 4 retained and extended by seven days once; no duplicated budget spend.
- Final seal / revocation acknowledgement ordering, worker halt after revocation.
- Existing session-bound worker and authenticated human VIP permission behavior.
- Existing Admin surface displays settled state, budget and canonical machine-produced Sender/Receiver receipts.

Browser: headless Edge, English and Arabic at 320 / 390 / 1280; six screenshots, zero horizontal overflow, external calls or page errors. Arabic mobile and English desktop screenshots visually inspected. This is viewport evidence, not physical-device testing.

Five JavaScript modules passed syntax checks. Git whitespace check passed. No frontend production build was repeated because no application source/bundle wiring changed.

## Advisors — explicit remaining findings
Before: 601 findings = 11 ERROR + 590 WARN.
After: 631 findings = 11 ERROR + 620 WARN.

The 30 added warnings are PERFORMANCE / multiple_permissive_policies for the new internal role. Each matches an existing PUBLIC-policy finding for the older internal grant role. For every affected table/action, has_table_privilege confirms the new role has NO direct privilege. Exact mappings and privilege results are in advisor-classification.json. No new Security ERROR was found; existing errors/warnings remain open. Policies were not broadly rewritten merely to suppress these warnings.

This is not a Production security clearance. The local gateway still uses the exclusive synthetic competition_test fixture pool. Production requires a reviewed private login/hosting/network boundary and audit of inherited PUBLIC entrypoints, TLS, key custody/replacement, request retention/rate limits and monitoring.

## Files and evidence
Implementation/contract:
- docs/competitions/INDEPENDENT-WORKER-SECURITY-CONTRACT-2026-10-13.md
- server/competitions/local-candidate/20261013132424_competition_independent_worker_local_candidate.sql
- server/competitions/local-candidate/install-independent-worker.mjs
- server/competitions/local-candidate/machine-admin.mjs
- server/competitions/local-candidate/machine-gateway.mjs
- server/competitions/local-candidate/independent-worker.mjs
- tests/competitions/independent-worker.mjs

Evidence: docs/competitions/evidence/independent-worker-2026-10-13/
- results.json; browser.json; screenshots/worker-receipts-{en,ar}-{320,390,1280}.png.
- advisors-before.json; advisors-after.json; advisor-classification.json.
- source-sha256.json contains the seven tested input hashes.

The SQL remains outside deployable migrations. The checked installer is required to apply the four scoped definition patches; this is not a drop-in Production migration. No signing private key, credential or token is written into evidence.

## Reproduce locally and use the candidate
From this continuation worktree, with existing pinned PostgreSQL binaries and installed Docker:

~~~powershell
$env:COMPETITION_PG_BIN='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.vercel/phase-a-postgres/minimal/pgsql/bin'
$env:COMPETITION_PLAYWRIGHT='C:/Users/Yousef/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:COMPETITION_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/competitions/independent-worker.mjs
~~~

The suite owns and cleans the synthetic Auth/REST containers and database. No matching test containers remained after completion. C: had 34,852,823,040 bytes free afterwards (about 34.9 GB).

Host order: install accepted local predecessors, then installIndependentWorker. Bind createLocalMachineGateway to an owned loopback HTTP origin. Through createLocalMachineAdmin and a verified real Admin token, register the public key and delegate an already-published cycle with explicit expiry. The independent process/module holds only the private signing key and uses createLocalMachineClient / startIndependentLocalWorker. These helpers are private server modules, not UI controls or public RPCs. See the test for complete executable setup.

Revocation is explicit and irreversible. Replace a key with a new registered machine and newly reviewed delegation. Revoke an expired/blocked delegation before issuing a replacement; frozen reward receipts prevent repeat payment. There is no automatic delegation renewal.

## Next release package
The local identity/Security integration gate is now demonstrated. Next prepare the deployable gateway/migration package, exact least-privilege login/secret ownership, key replacement and request-retention policy, monitoring, drift/rollback preflight and staging/load/physical-device evidence. Existing security findings, unsupported cosmetic reward adapters and the first real competition's approved configuration remain release gates. Any real-data migration or Production rollout still requires explicit approval.

Primary references used for the design: [PostgreSQL role membership](https://www.postgresql.org/docs/17/role-membership.html), [transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html), [Supabase database functions](https://supabase.com/docs/guides/database/functions). Supabase changelog checked 2026-10-13; no toolchain/dependency upgrade was performed.

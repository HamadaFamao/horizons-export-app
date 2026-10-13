# Competition worker — local host contract and Security notice
Date: 2026-10-13. Written before implementation.
Scope: LOCAL synthetic data only; no Cloud, Production, deployment, real rewards or new unattended authority.

## Chosen implementable contract
The local worker is session-bound automation of the existing authenticated Admin operations. A real signed GoTrue session, actual Admin and view + publish + review permissions are required before and after every transaction. It is NOT an unattended service principal. JWT refresh within the same user/session is supported; account/session changes halt the process. Access/refresh tokens are never stored in jobs, audit or logs.

A published competition must be explicitly enrolled by that Admin. Enrolment binds the competition, series, immutable publication revision and operator. Jobs never approve budgets, publish drafts, change rewards, create weekly drafts or archive automatically. They start due cycles, freeze ended results, prepare immutable grants, grant one award per step, and finish only after all receipts. Existing acceptance-v1 and VIP contracts are unchanged.

Restart reads durable job state and canonical receipts. One short transaction locks one due job with FOR UPDATE SKIP LOCKED, performs at most one operation and records its progress. Other workers skip that row. Crash before COMMIT rolls both operation and progress back; lost success after COMMIT is recovered from durable state. Grant identity remains the existing frozen competition/reward identity, never worker/run/attempt identity.

Lock order: job row, then existing operation locks. Freeze still acquires the acceptance advisory lock before any cycle row lock. No network call occurs while holding job/award locks. Retryable lock faults receive bounded database-clock backoff; other domain faults stop that job for explicit review/resume. Authority loss rolls back and halts the process. A paused job must be explicitly resumed; expired/new sessions require same-operator rebind through an authenticated resume call.

## Exact local additions
- New private famo_competition_worker schema: RLS-enabled jobs and append-only events, queue index, guarded enrol/pause/resume/status/step functions.
- Reuse famo_competition_grant_host. Grant only entrypoint EXECUTE; no direct table access or grants to anon/authenticated/service_role/PUBLIC.
- No replacement of existing Gift, VIP, wallet, Staff, Auth or Competition operations functions.
- Installer compares every existing relevant function/ACL and authority before/after.
- Add a loopback command adapter and explicit local runner with an owned pool, bounded statements, safe observability, orderly stop and credential-provider boundary.
- No new HTTP routes or deployed application wiring.

## External Security dependency: unattended Production identity
Existing famo_competition_rewards.require_authority, famo_competition_ops.require_access and public VIP/wallet authorities require the existing human Admin authority. An unattended worker cannot satisfy that contract by pretending to be Admin or service_role.

Before implementing an unattended path, Security must approve its machine identity and revocation model, series/cycle/reward-limited authorization, how preapproved budget/publication delegates execution, and the exact guarded entrypoints that can mutate VIP/wallet state atomically with receipts. The exact existing call chain includes famo_competition_rewards.require_authority(), famo_competition_ops.require_access(text), public.activate_vip_plan(uuid,integer,integer), public.guard_profile_vip_authority(), public.add_reward(uuid,integer,integer,text,jsonb), public.ensure_wallet(uuid) and public.is_admin(uuid). Required changes to the authority entrypoints and any called public mutation guards must be specified and reviewed; no such bypass is added in this local step.

Production hosting, TLS/JWKS trust and key rotation, least-privilege DB login/pool, migrations/drift checks, secrets, monitoring and rollback remain a separate reviewed adapter/rollout package. Local competition_test infrastructure must not be repurposed for Production.

References: [PostgreSQL locking](https://www.postgresql.org/docs/17/explicit-locking.html), [queue locking](https://www.postgresql.org/docs/17/sql-select.html), [Supabase functions](https://supabase.com/docs/guides/database/functions). Changelog checked 2026-10-13; the upcoming HTTP TLS cipher removal does not alter this pinned loopback-only test implementation.

## Local host ownership and shutdown
The command adapter is a private server module, not a browser RPC. Its enrollment/control methods accept only the current verified Bearer token and competition UUID. The runner receives a raw provider access token in process environment once, removes that environment entry immediately, and accepts same-session rotated raw access tokens over trusted parent IPC. It never receives a refresh token or password. The in-process host supplies a prompt, bounded authorizationProvider; the included runner provider reads memory synchronously. No token is persisted to disk or sent in command-line arguments.

The runner owns and closes its dedicated database pool. Stop, SIGINT, SIGTERM and parent IPC disconnect finish/roll back the current bounded step and close it. Abrupt process death is recovered by PostgreSQL rollback and the durable job. A new process with the same real session can continue; another session of the same Admin must explicitly resume/rebind before that job becomes eligible. Another account cannot take over its jobs.

# Competition internal repository

Local-only data component over the existing `famo_competitions` foundation. It is not an HTTP server, Supabase function, user-facing adapter, authentication system or grant engine.

An approved privileged server host may eventually construct `createCompetitionRepository({pool, seriesId, validateRewardReferences})`. That host must perform its own approved authorization for every operation. Do not import this module into `src/`, expose it to clients or use service-role impersonation to bypass the private schema.

The repository uses one checked-out connection per transaction, parameters for all values, parent-series-before-cycle locks and short transaction timeouts. It performs no external network calls. A supplied cosmetic catalog validator must use the provided database client for approved pinned-reference validation, take consistent locks and return true only for valid references; it must not grant rewards.

Methods: `readDraftWorkspace()`, `createWeeklyDraft({cycleDate,overrideId})`, `saveDraft(existingDraft,{expectedRevision,expectedPool})`, `readLeaderboard({competitionId,mode,viewerId})`. The last returns raw JSON text to avoid corrupting large PostgreSQL integer scores. Public profile projection, safe display formatting and server-derived viewer identity belong to the future approved adapter.

`createWeeklyDraft` is idempotent for a series/date through the accepted core. `saveDraft` uses optimistic revision checks; an ambiguous network result must be reconciled by reloading, not blindly overwriting a later revision. No claim of successful economic idempotency is made.

Only local tests load the pinned `pg` development dependency. To reproduce:

```powershell
npm ci --prefix server/competitions --ignore-scripts --no-audit --no-fund
$env:COMPETITION_PG_BIN = 'C:\path\to\pgsql\bin'
node --test tests/competitions/foundation.test.mjs tests/competitions/repository.test.mjs
```

See [the checkpoint](../../docs/competitions/BACKEND-LOCAL-CHECKPOINT-2026-10-12.md) for evidence and remaining authority boundaries.

## Read-only settlement inspector

`settlement-inspector.mjs` is another internal component; it has no production source adapter, route or browser import. `createSettlementInspector({pool,seriesId,source})` defaults to `unavailableSettlementSource`. `inspect({competition_id,settlement_id})` accepts identities only, never client timestamps or a trusted flag.

The proposed internal source reader is `source.readSettlement(settlementId)`. It returns null when the immutable fact is unavailable, or an object with exactly:

```text
{
  settlement_id: original group identity matching the requested ID,
  settled_at: original RFC3339 timestamp string with at most six fractional digits,
  units: [{ unit_id, gift_id: decimal bigint string, sender_id, recipient_id, quantity }]
}
```

This interface is a desired read DTO for a future reviewed source implementation, not authority itself. The real source must establish successful settlement, original time, immutability, stable unit IDs, complete atomic groups and trusted participants/quantity. Type checks do not establish any of those guarantees. The tests use a plainly synthetic Map, not fake authentication.

Mechanical input limits match existing storage: unit identity at most 160 characters, positive bigint Gift ID and positive int32 quantity; a review accepts at most 10,000 units. Date objects, precision beyond microseconds and unsafe numeric Gift IDs are rejected. PostgreSQL validates calendar dates and performs cutoff comparisons. The reader makes no clock sample.

The result is always `review_only` or `source_unavailable`. Unit decisions are `eligible`, `duplicate`, `conflict`, `excluded_gift`, `excluded_window`, `scoring_closed` or `results_frozen`. `eligible_quantity` is decimal text; `blocking_issues` identifies conflicts/closed/frozen units. No unit is inserted and no Gift is changed.

An exact replay remains a duplicate after freeze; conflicting identity reuse is reported before checking exclusion. A review is a snapshot, never a write permit. Any future approved ingestion path must re-read/recheck under its own transaction locks, insert the complete eligible batch atomically and fail on conflicting reuse. This component does not prove feed completeness, finalize a competition or grant a reward.

Run `node --test tests/competitions/settlement-inspector.test.mjs tests/competitions/repository.test.mjs` with the existing local `COMPETITION_PG_BIN`. See [the checkpoint](../../docs/competitions/SETTLEMENT-INSPECTOR-LOCAL-CHECKPOINT-2026-10-12.md).

## Local Staff command composition (2026-10-12)

`local-candidate/staff-commands.mjs` connects the existing real Staff capability guard to three repository operations on the same transaction: workspace read (view), weekly draft creation and draft save (manage). It does not connect the application or expose HTTP, rankings, publish, freeze or grants.

The repository's optional trusted `authorizeTransaction(client, operation)` runs before Competition queries and must return an async final check. Writes explicitly use READ COMMITTED so a revocation committed while waiting for a lock is visible before COMMIT. Any guard error rolls back the aggregate. A final check does not serialize revocation through COMMIT; reads retain their repeatable snapshot. The unguarded repository remains a privileged internal component, never a client endpoint.

The candidate requires loopback + competition_test in both pool options and actual database identity. It reads auth.uid() from an already established trusted transaction principal; it never sets claims/roles and does not authenticate a JWT. Only the test fixture sets synthetic identities with SET LOCAL. Production principal binding, Admin projection and public DTOs remain unconnected. Current audit records a database actor, not a durable Staff user identity.

See [Staff commands checkpoint](../../docs/competitions/STAFF-COMMANDS-LOCAL-CHECKPOINT-2026-10-12.md) for evidence, concurrency and retry semantics, and the remaining Security dependencies.

## Local verified-session HTTP and Admin integration

The LOCAL-only `session-bridge.mjs` verifies ES256 with pinned JOSE 6.1.3 and trusted public keys, checks issuer/audience/expiry/session identity, reads auth.sessions and binds only verified claims with SET LOCAL. It rechecks token and session before COMMIT; it never switches to service_role. It is restricted to loopback / competition_test. This is not a proposed Production database role.

`authenticated-http.mjs` exposes only permissions, a draft-only workspace, weekly draft creation and draft save, behind the existing real Staff guard. Origin/Host, JSON size, no-store responses and safe DTOs are enforced. Gift acceptance rules are a fixed read-only draft policy; no acceptance window, publish/freeze/grant endpoint is created. Cosmetic catalog authority remains unconnected.

The React Admin session bridge reads the existing AuthContext session; App keeps endpoint=null. Local tests explicitly opt in. Competition flags never use the legacy Admin fallback. The test issuer signs synthetic tokens cryptographically; it does not replace or prove a running GoTrue provider. Actual target Auth configuration/metadata, backend role and provider login/refresh/MFA testing remain review gates.

See [the authenticated Admin checkpoint](../../docs/competitions/AUTH-ADMIN-LOCAL-CHECKPOINT-2026-10-12.md) for tests, screenshots and exact limitations.

## Full local GoTrue lifecycle (2026-10-12)

The provider test now runs pinned GoTrue v2.197.0 with its own 75 Auth migrations, real email/password accounts, refresh rotation and logout, plus PostgREST for an isolated bootstrap profile read model. It exercises the actual AuthContext, ProtectedRoute, Competition session bridge and Admin draft editor. It does not validate the target profile schema, MFA/OAuth, Realtime or key rotation.

The local session contract now also requires an unrevoked row in auth.refresh_tokens for the verified session_id. GoTrue reuse detection may leave auth.sessions while revoking the refresh family. The adapter only checks existence, never reads token values, and repeats this check before COMMIT. A future backend needs reviewed SELECT access to session_id/revoked, alongside the existing auth.sessions columns; no client grant is proposed.

AuthContext now calls the SDK signOut before clearing stored tokens, so an online logout can reach GoTrue. Offline local cleanup is not proof of server revocation. See [full Auth checkpoint](../../docs/competitions/FULL-AUTH-LOCAL-CHECKPOINT-2026-10-12.md). App endpoint remains null, and all Gift/Staff SQL authority and grant boundaries remain unchanged.

## Draft continuity session metadata (2026-10-12)

The local permissions DTO now includes user_id and session_id from the already verified principal. The UI validates this contract before offering a per-provider, memory-only draft recovery handle. Refreshing a token does not create a new draft ownership scope; a new verified session, account/endpoint change, or observed capability loss does. No role, SQL authority, session source or write guard changes here.

The old adapter/editor callbacks still detach while credentials are checked. Original revision and Gift pool preconditions are preserved, so delayed success or a concurrent edit still conflicts instead of silently rebasing. See [draft refresh checkpoint](../../docs/competitions/DRAFT-REFRESH-LOCAL-CHECKPOINT-2026-10-12.md). Production endpoint stays null.

## Local reward execution candidate (2026-10-13)

The isolated reward-commands.mjs composes verified Auth with a private grant-host role. It prepares frozen gift_acceptance_v1 award identities, approves a promotional Coins budget and executes one VIP/Coins grant atomically with its durable receipt. Existing VIP/Wallet authority is retained. No HTTP route, client grant, Production configuration or whole-cycle completion is exposed. Cosmetic grants remain unavailable. The future Publish path must require budget approval before activation.

Run node tests/competitions/reward-execution.mjs with the existing local PostgreSQL/provider prerequisites. See [checkpoint and remaining gates](../../docs/competitions/REWARD-EXECUTION-LOCAL-CHECKPOINT-2026-10-13.md).

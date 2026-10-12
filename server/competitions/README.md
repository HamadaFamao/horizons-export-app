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

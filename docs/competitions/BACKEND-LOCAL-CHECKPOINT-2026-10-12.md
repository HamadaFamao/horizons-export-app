# FAMO Weekly Gift Championship — local backend checkpoint

2026-10-12. Continued locally by this agent without waiting for another engineer or a Supabase support response. No deployment, remote Git operation, Cloud write, production restart, real Gift send, settlement or reward grant.

## Delivered

- `server/competitions/repository.mjs`: internal PostgreSQL repository over the accepted, unchanged private foundation. No HTTP route, Edge Function, RPC, browser import, credentials or permission implementation.
- `createWeeklyDraft`: uses the existing calendar/rotation function, explicit weekly anchor and optional Gift override. Concurrent retries return the same persisted cycle and Gift. Creation deliberately creates a draft with incomplete rewards; it does not publish.
- `saveDraft`: saves an existing cycle, reward tiers and series Gift pool in one transaction. Series/cycle locks, expected cycle revision and expected pool reject stale competing edits. A later constraint error rolls back the entire aggregate, including its audit entry. Existing tier IDs remain stable within the draft.
- Gift identity and artwork snapshots are read from the locked catalog. Client Gift snapshots are ignored. All six reward shapes are validated by the existing database validator. Receiver packages need no Coins. Cosmetic IDs/kinds/pinned revisions additionally require an injected trusted catalog validator; absent validation fails closed.
- `readDraftWorkspace`: consistent private workspace snapshot with UTC server time; it does not assert Staff permission. `readLeaderboard`: calls the existing Sender/Receiver ranking authority and returns raw JSON text, preserving bigint and microsecond precision. Final-state queries read frozen result rows. It does not resolve private profile information or expose arbitrary-user reads over a network.
- Isolated locked test package with `pg` 8.16.3; root application dependencies and lockfile are unchanged.

## Adapter boundaries

This is a tested internal storage component, **not a connected application adapter**. The production application still defaults to `unavailableCompetitionAdapter`. The separate local UI preview remains in-memory and does not use this repository.

The future approved host must authorize every call, derive viewer identity from its own session, project public profiles according to existing visibility/deletion rules, format raw ranking values safely, and inject the approved reward-catalog reader. No new permission names, role grants, service-role impersonation or client grant capabilities were added.

Creation and draft editing are explicit separate repository operations. The eventual UI adapter must translate new-draft form input to an approved weekly anchor, then use the returned durable identity; an existing saved draft uses `saveDraft`. This checkpoint does not claim an end-to-end Admin save through Auth.

There is no ingestion, result-freezing, publication, cancellation-compensation, grant or retry-settlement method. The real VIP adapter remains absent. Pending grant identity tests belong to the unchanged foundation and do not demonstrate real reward execution.

## Verification

- PostgreSQL 17.11 on disposable loopback-only databases, using synthetic owners/catalog/users: **30/30 Node test entries passed** (28 behavioral subtests plus two parent suites). Foundation: 16/16; repository: 14/14.
- Covered real atomic rollback, same-draft races, cross-draft pool conflicts, duplicate weekly creation, override conflicts, missing/inactive Gifts, all six reward shapes, missing catalog validation, immutable identities, caller mutation during async saves, private-schema access denial, blocked publication, Top 50 versus ten configured prize positions, own rank 57, Receiver quantity totals and frozen result reads.
- The first repository run detected machine-timezone-dependent timestamp output. Repository transactions now explicitly use UTC; the corrected combined run passed. Raw microsecond timestamps and bigint score `9007199254740993` are preserved.
- Focused ESLint: three new JavaScript modules, zero errors/warnings. Syntax checks passed.
- Existing migration, application source, default adapter, Auth/Staff/VIP/Gift paths, root dependency files and shared Rooms carousel are byte-for-byte unchanged in Git against `c86f2f6d8d9d4887351b40678f47fa83be7dc93b`.
- No UI changes in this backend checkpoint. Previous verified [UI/Admin browser evidence](CONTINUATION-2026-10-12.md) still documents 26 synthetic browser scenarios, 320/390/1280 and RTL layouts. Browser/build checks were not repeated for this server-only addition; no new device or authenticated-app claim is made.

Commands and test boundaries are in [the test README](../../tests/competitions/README.md); machine-readable evidence is in [backend validation](evidence/backend-2026-10-12/validation-summary.json).

## Settlement timestamp investigation

A fresh read-only metadata query at 2026-10-12T12:35:55.652529+00:00 reported PostgreSQL 17.6, `track_commit_timestamp=off`, `synchronous_commit=on`, `wal_level=logical` and two replication slots. The narrow name-based column/function inspection found no universal Gift settlement timestamp. It was not a full re-audit of all Gift source implementations. No user rows or credentials were queried. See [metadata evidence](evidence/backend-2026-10-12/settlement-metadata-readonly.json).

Supabase documents `track_commit_timestamp` as CLI-configurable with a required restart. Support-email waiting is therefore unnecessary to establish configuration support. No setting was changed or restart attempted. [Supabase configuration documentation](https://supabase.com/docs/guides/database/custom-postgres-config)

That setting alone is insufficient evidence of the accepted Product contract. PostgreSQL removes old commit timestamp data during vacuum. A durable audited Gift fact would still be needed. [PostgreSQL 17 committed-transaction information](https://www.postgresql.org/docs/17/functions-info.html#FUNCTIONS-COMMIT-TIMESTAMP)

Source inspection also shows that PostgreSQL captures the timestamp used in its commit record before `XLogFlush` and synchronous replication wait complete. Consequently, treating it as a guaranteed timestamp sampled after successful durable acceptance would require a reviewed definition and proof; it is not silently adopted here. This is a source-based inference, not a Famo runtime claim. [PostgreSQL 17 transaction implementation](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/access/transam/xact.c)

The exact outstanding dependency remains the accepted Gift/Security source: one durable, immutable successful-settlement fact shared by all trusted Gift paths, original timestamp/reference on replay, and authoritative completeness for the half-open competition interval without draining pending transactions. Changes to `famo_private.settle_stage_gift`, `send_gift_request` and related trusted paid/Bag paths remain outside this checkpoint. The [exact dependency inventory](SECURITY-DEPENDENCY-HANDOFF.md) records the affected objects; it was not replaced with a client clock, worker timestamp or pre-commit trigger.

## Recorded status

`WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`

`COMPETITION INTERNAL DRAFT / READ REPOSITORY = LOCAL TESTED`

`COMPETITION APPLICATION SERVER ADAPTER = NOT CONNECTED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

External authority gates remain canonical Gift settled_at, approved Staff permissions and server reward execution. No pending transaction drain, reward promise or production authority was invented.

## Provenance

Branch: `codex/weekly-gift-continuation`. Parent: `c86f2f6d8d9d4887351b40678f47fa83be7dc93b`. Local checkpoint tag: `codex/competition-repository-local-20261012`.

The [file manifest](evidence/backend-2026-10-12/checkpoint-files.json) records staged Git-blob SHA-256 values for this checkpoint, excluding itself. The final response records the resulting commit. Nothing was pushed.

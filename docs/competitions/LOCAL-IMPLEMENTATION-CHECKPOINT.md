# Weekly Gift Championship — local implementation checkpoint

> UI follow-up, 2026-10-06: `WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`. The independent User/Admin surfaces, Rooms integration and isolated browser evidence are now recorded in [UI / Admin Local Checkpoint](UI-ADMIN-LOCAL-CHECKPOINT.md). References below to unfinished UI describe the earlier foundation checkpoint. The three external authority gates remain unchanged.

2026-10-06. Branch: `codex/weekly-gift-championship`. LOCAL ONLY.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

The independent Competition database foundation is implemented and tested locally. This is not a completed Championship feature: canonical Gift ingestion, authoritative ranking freeze, reward execution, Staff integration, Admin/User UI and Rooms promotion remain incomplete.

## Implemented in this checkpoint

Candidate migration: [20261006144617_competition_foundation_local.sql](../../supabase/migrations/20261006144617_competition_foundation_local.sql).

The new private `famo_competitions` schema contains ten Competition-owned tables. There are no application-role grants, SECURITY DEFINER functions, public RPCs, source hooks, scheduler jobs or existing authority replacements. All ten tables enable RLS without client policies. Function privileges are explicitly revoked from PUBLIC, anon, authenticated and service_role; functions use an empty search_path and qualified relations.

| Priority | Local behavior | Remaining dependency |
|---|---|---|
| Schema / lifecycle | Series, cycles, draft configuration, finite dates/timezone validation, serialized interval checks, immutable published configuration/history, server-time lifecycle helper, reasoned pre-start cancellation | Publication is blocked; scheduler and authorized commands are not installed |
| Sender / Receiver ranking | Internal SUM(quantity), deterministic score DESC / final contribution time ASC / UUID ASC, shared copied settlement facts, half-open interval validation | No canonical Gift source or real ingestion/replay timestamp authority exists in this candidate |
| Top 50 / winner tiers | Display minimum/default 50, bounded maximum 200; own row outside the limit; independent configurable mode/rank ranges; prize count and last winning rank returned separately | No client RPC/profile projection yet |
| Weekly Gift rotation | Serialized, idempotent cycle creation; existing active approved pool; durable round-robin/override; avoid previous Gift where possible; one-item/empty pools; calendar weeks across DST; Gift presentation snapshot | Helper is not automatically scheduled; no real pool, competition or launch configuration seeded |
| Reward configuration | Closed JSON shapes for Coins, VIP, Vehicle, Accessory, Profile Frame and Title/Badge; overlap validation; initial empty Sender tiers 1, 2, 3, 4–10 | No production amounts/items invented; Receiver packages remain independently configurable; adapters/catalog entitlement validation required before publication |
| Settlement / idempotency | Immutable result storage; durable pending grant identity and context validation; unique concurrent reservation; append-only audit/attempt history; failed attempts tied to matching run/cycle | No ranking-finalization function or economic grant adapter; granted receipts and successful run/attempt markers are blocked |
| Admin / Staff | Local publication blockers expose exact unavailable capabilities for a future authorized Admin integration | Protected Staff model requires Security companion; no hidden direct-SQL Admin workflow |
| User UI / Rooms banner | Existing accepted application surfaces remain unchanged | Full authenticated/query contract and Admin parity required for integration |

The internal SQL helpers are implementation components, not an operational Admin interface. No SQL instructions for running a real competition are supplied. Application roles cannot invoke them.

New cycles always begin as drafts. Empty reward arrays are intentional draft placeholders, not valid published prizes. Historical Gift snapshots do not change when the pool or catalog changes.

An active/ended cancellation is rejected because compensation semantics have not been defined. Normal local implementation does not invent a compensation rule or reopen the accepted VIP decision.

## Timestamp boundary

Copied `gift_entries.settled_at` is a consumer field, not a new timestamp generator. It has no default and there is no Gift ingestion function. It must eventually receive the original successful settlement acceptance timestamp from the reviewed Gift authority.

The local insertion guard checks `starts_at <= settled_at < ends_at`, featured Gift and positive quantity. Entries are immutable and duplicates per competition/settlement identity fail. A future ingress adapter must validate same-key payload, use canonical identities, exclude attribution without failing a valid late Gift, and retain the source's original timestamp.

The tests supply synthetic settlement facts directly as the isolated database owner. They do NOT prove actual commit-time capture, source completeness at finalization, no-drain Gift concurrency, Gift idempotent replay, or preservation of real Gift economics. No pending-transaction drain, grace period, transaction-start timestamp or pre-commit timestamp substitute was added.

## Durable grant identity and VIP boundary

A grant has a unique frozen context:

`(competition_id, mode, user_id, rule_id, reward_ordinal)`

The identifier excludes settlement run, retry number, current VIP tier and processing time. The reservation helper verifies the package against its immutable result snapshot, returns the same grant UUID under concurrent retries, and rejects changed reward parameters. Result and rule context cannot be rewritten after publication/freeze.

A pending grant record is bookkeeping before any award. It is not a queued lower-tier VIP entitlement. The future VIP adapter must compute effective tier from the current locked entitlement, extend/upgrade under the accepted contract, and commit the VIP mutation with its durable successful receipt in the same transaction. Reuse must fail closed on payload conflict. Existing guards remain authoritative.

There is deliberately no successful grant API, no service-role claim override, and no VIP/Wallet mutation in this migration. Reservation idempotency is tested; economic exactly-once behavior is not implemented or claimed.

## Verification

[Executable test suite](../../tests/competitions/foundation.test.mjs) and [run instructions](../../tests/competitions/README.md).

- PostgreSQL 17.11 on Windows, new disposable cluster, random loopback port, synthetic roles/catalog/users only.
- Applied only this candidate migration; did not replay the repository's historical migration chain.
- Node test runner: **16 passed, 0 failed** (15 scenario groups plus parent test), duration **47.305 seconds**.
- Covered quantities, boundaries/rollback, deterministic ties, Top 50/own rank, independent prize ranges, rotation/override/DST, draft/publication/lifecycle/history constraints, concurrent overlapping tiers, concurrent cycle creation, concurrent grant reservation, conflicting reuse, audit/run context, API-role denial.
- Compared public fixture schema/function/ACL metadata before/after applying the candidate; unchanged. Real Production definitions were not applied or exercised in the synthetic fixture.
- The test harness temporarily disables the cycle guard only to construct clearly labelled isolated active/final-result fixtures, then re-enables it. This is outside the migration. It is not a publish bypass or accepted deployment procedure.
- The PostgreSQL server was stopped after the run. Test-only cluster folders are ignored; no real database data is retained in the evidence artifact.
- No frontend source changed; browser/device, frontend build and Admin/Staff permission integration tests were not run.

Earlier test runs exposed a Windows inherited-handle issue in the harness and missing SQL guards/default tier insertion; those were repaired before the successful fresh-cluster run. Evidence records the final passing revision, not the failed drafts.

## Exact integration stop

These are existing Security-owned dependencies, not unanswered VIP Product questions:

1. **Gift settlement authority:** `public.send_gift_request(uuid,text,jsonb)`, its dispatcher, `famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid)`, Post/Bag/Profile/legacy Gift paths and canonical source records need the successful acceptance timestamp/quantity/resolved identity/replay contract. Current `created_at` cannot supply it. No existing function/table trigger was changed.
2. **Staff authority:** `staff_user_permissions`, `admin_role_permissions`, `v_staff_users`, `admin_update_staff_permissions` overloads and effective permission resolution need the narrow Competition capability contract. No parallel permission store or broad Staff access was introduced.
3. **Reward execution authority:** approved worker access to existing Wallet/history and guarded VIP paths is needed. Current raw VIP helpers have no Competition grant key; passing a lower tier directly can downgrade. The Product behavior is closed, but the authority-preserving adapter remains unimplemented. Cosmetics still need a compatible entitlement/equip extension.

See [exact dependency handoff](SECURITY-DEPENDENCY-HANDOFF.md), [Gift timestamp contract](GIFT-SETTLEMENT-TIMESTAMP-CONTRACT.md) and [accepted VIP contract](VIP-REWARD-CONTRACT.md).

When owner-reviewed local companions are available, integrate the authoritative source and permission checks, implement atomic adapters/finalization, then deliver Admin parity and User/Rooms surfaces. No new Product approval is needed for the already accepted VIP behavior. Cloud application remains subject to separate explicit Production authorization.

No deployment, cloud migration, real competition record, real Gift send or real reward grant was performed.

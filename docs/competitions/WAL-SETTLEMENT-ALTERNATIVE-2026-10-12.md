# FAMO — WAL settlement alternative: local checkpoint

2026-10-12. **Recovery/replay mechanism tested locally; canonical settled_at authority remains OPEN.**

The alternative captures a source manifest inside the source transaction and reconstructs its timestamp from that transaction's WAL COMMIT record. It does not sample a new time in a later receipt transaction. This closes the separate-receipt reconstruction gap in the tested schedules, but the recorded WAL time still precedes completion of commit durability/acceptance. It therefore cannot yet be adopted as the Product cutoff authority.

## Implemented experiment

[wal-commit-journal.test.mjs](../../tests/competitions/wal-commit-journal.test.mjs) uses a new disposable loopback PostgreSQL 17.11 cluster, with logical decoding on and track_commit_timestamp off. It uses PostgreSQL's example `test_decoding` plugin; that plugin is not proposed as a Production parser or assumed available on Supabase.

```mermaid
flowchart LR
  S["Synthetic source transaction + unit manifest"] --> W["WAL COMMIT record: original time"]
  W --> R["Retained logical replication slot"]
  R --> P["Projection + consumed cursor in one transaction"]
  P --> A["Acknowledge slot only after projection COMMIT"]
```

The source manifest is emitted transactionally; rollback removes the source and its publication. Full committed frames are decoded, with streaming of in-progress transactions disabled. Sender and Receiver use the same full-precision WAL timestamp. Projection stores that value as `wal_commit_at`, deliberately not `settled_at`.

The projection performs an insert-or-verify comparison of identity, context, original timestamp and COMMIT LSN. Conflicting reuse rolls back the complete projection batch and cursor; successful duplicate delivery leaves the original fact unchanged. Source request retries likewise return the original synthetic source rather than emit a second manifest. This tests algorithmic idempotency, not Famo authentication.

The test harness now has opt-in logical decoding and immediate-stop/restart for its own newly created database only. It checks the owned data path, requires borrowed connections to be released and reads that cluster's recovery log. Default repository tests retain their previous startup settings. No remote URL, existing database directory, Auth role or Production credential is accepted by this harness.

## Measured evidence

**26/26 test entries passed:** 11 WAL behavioral probes plus their parent (12), and 13 existing repository regression cases plus their parent (14). Combined runtime: 22835.4592 ms. [Output](evidence/wal-spike-2026-10-12/test-output.txt), [observations](evidence/wal-spike-2026-10-12/observations.json). Focused ESLint and diff checks passed.

| Scenario | Observation |
|---|---|
| Delayed consumption | Original WAL time retained; 10 + 5 units yield Sender 15 / Receiver 15 |
| Exact start, end minus 1 microsecond and exact end | Correct half-open predicate on the actual decoded time; this alone does not prove timestamp authority |
| Backend interruption before source COMMIT | No committed source, decoded manifest or projection |
| Response discarded after COMMIT; concurrent source retries | One source and original time; conflicting request context rejected |
| Consumer backend interrupted before projection COMMIT | Projection rolls back; retained WAL restores the original time |
| Database immediate stop before first projection | Recovery replays WAL and preserves original source, COMMIT LSN and time |
| Database immediate stop after projection COMMIT but before slot acknowledgement | Projection survives; source is redelivered and deduplicated; acknowledgement follows persistence |
| Source stays open across cutoff while another source succeeds | Marker/read proceeds without draining the pending source; later source COMMIT is excluded and Gift fixture preserved |
| Conflicting projection replay | No overwrite, partial insert or cursor advance |
| Local flush delay with no synchronous standby | WAL timestamp is before cutoff while transaction is still in progress and WAL is not fully flushed |
| Configured synchronous replication wait | WAL can already decode the source while COMMIT waits and a normal source read sees no row |

Two database immediate-stop recoveries actually ran, with PostgreSQL redo evidence. These are server crash-recovery tests, not OS power loss, corrupted storage, network partition or failover certification. Two cutoff probes intentionally assert a disqualifying condition; their passing tests are evidence against adopting the candidate timestamp.

## The remaining cutoff failure

In the final run, the local flush-delay probe recorded:

- WAL COMMIT time: `2026-10-12 15:39:30.419044+02`.
- Cutoff witness: `2026-10-12 15:39:30.426115+02`.
- At that witness, PostgreSQL reported `in progress`, query `commit`, unflushed WAL, zero visible source rows and no configured synchronous standby.
- The transaction then committed successfully. Its decoded timestamp remained earlier than the cutoff.

Using that WAL time as settled_at would count the source despite successful synchronous completion occurring after the boundary. The fault used session-local `commit_delay=100000` microseconds and `commit_siblings=0`; it did not simulate or claim a real disk fault or current Production configuration. Unlike the prior SyncRep-only experiment, this witness does not require a standby.

The separate SyncRep probe also decoded an event before acceptance finished: WAL time `2026-10-12 15:39:30.636798+02`, cutoff `2026-10-12 15:39:30.640882+02`, completion observed `2026-10-12 15:39:30.723546+02`. This unavailable-standby fault was enabled and released only in the disposable cluster.

A later cursor or WAL marker proves transport progress through a log position, not that this earlier clock sample is the required acceptance time. Waiting for an incomplete Gift to finish would violate the no-drain rule; changing or clamping its timestamp would change the time contract. Catching up already-accepted immutable facts remains legitimate and must not be confused with waiting for unfinished Gifts.

## Gift/Security changes described before implementation

**None of these protected changes was implemented.** The [exact signature/hash map](evidence/gift-design-2026-10-12/change-map.json) and [full source change list](SETTLED-AT-LOCAL-SPIKE-2026-10-12.md#required-giftsecurity-edits--described-before-implementation) remain the review baseline.

1. Capture each resolved source unit inside the seven settlement overloads: `famo_private.settle_stage_gift`, `public.send_gift_secure`, `send_profile_gift`, `send_post_gift`, `use_bag_gift`, and both `send_gift` overloads. Store stable source ID, resolved Gift/sender/receiver, quantity, request correlation and actual atomic batch identity. Paid event mirrors must not emit another unit; Bag capture must not add a Coin charge.
2. Preserve idempotency in `legacy_gift_request`, `pre_live_pk_gift_request`, `live_pk_1v1_gift_request` and `live_pk_team_gift_request`. The `legacy_id` outcome needs explicit `status:ok` validation; a cached result alone is not success. Capture the complete atomic quantity manifest, not the last unit's receipt. Cover existing trusted direct-leaf callers as well as the public dispatcher.
3. For a later reviewed WAL implementation, prefer a durable private source manifest/outbox with a supported scoped replication format over treating this test plugin or a message prefix as authority. Exact DDL, retention/privacy, source deletion, slot sizing, least-privilege replication access, parser, reconnect/failover identity and operational ownership require review. No such role, slot, publication, hook or table was created in Famo.
4. Persist the immutable projected fact and consumer cursor atomically before acknowledging the source. Never acknowledge first, resample time on retry, overwrite a conflicting key, or grant browser access to publication/projection capabilities. The local test does not prove production immutability/permissions: the synthetic owner can write its test tables.
5. Resolve the successful-acceptance primitive before calling the WAL value settled_at or wiring Competition finalization. It must give the durable original successful time, exclude all genuinely late successes, and permit complete reads of already-accepted facts without pending-Gift drain. Source capture, decoder correctness and reliable delivery do not implement this missing primitive.

The public `send_gift_request` signature, Room wrappers, existing wallet locks, pricing, Coins/Gems/XP, agency/PK guards and message/earnings triggers must retain their contracts. No client timestamp or caller-supplied trust flag is proposed. The experiment has no production-selectable adapter and changes no Competition foundation schema.

## Sources and limits

PostgreSQL documents crash-safe slots with possible redelivery and retained-resource costs. That supports the persist-before-ack design and idempotent sink; the two restart tests cover specific schedules rather than every failure. [Logical decoding concepts](https://www.postgresql.org/docs/17/logicaldecoding-explanation.html).

The native commit record samples its time before XLogFlush and later synchronous-replication waiting. This explains the measured timing gap. [PostgreSQL transaction source](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/access/transam/xact.c). The flush-delay injection uses documented settings. [WAL configuration](https://www.postgresql.org/docs/17/runtime-config-wal.html#GUC-COMMIT-DELAY).

Supabase documents manual logical replication with pgoutput/wal2json; that does not certify this candidate's acceptance semantics or approve operational changes. [Supabase replication](https://supabase.com/docs/guides/database/replication). PostgreSQL labels test_decoding an example plugin. [test_decoding](https://www.postgresql.org/docs/17/test-decoding.html).

Not tested: actual Famo Gift dispatchers, all Gift source variants, ACL/RLS/grant integration, physical-device UI, failover/timeline changes, retention exhaustion, parser compatibility with Production output, multi-consumer operation, wall-clock regression or authoritative final ranking freeze. No Cloud metadata read, mutation, deployment, push, real Gift or reward execution occurred in this continuation. Documentation lookup was read-only.

## Decision and checkpoint

Keep the WAL experiment as useful recovery evidence, but reject raw WAL commit time as sufficient canonical successful acceptance authority. The accepted Product contract is unchanged. A working timestamp authority has not been demonstrated, and this report does not claim the contract is impossible for every architecture.

Further integration requires an explicit change to the Gift/Security acceptance boundary or a proven supported runtime primitive. Renaming timestamps or trying another SQL callback around the same boundary does not close the observed failure. No such protected change is silently selected here.

- Parent: `ee86633c991c7295946dfa7984589a3af5bfc918`.
- Branch: `codex/weekly-gift-continuation`.
- Local tag: `codex/competition-wal-spike-local-20261012`.
- Exact files and hashes: [checkpoint-files.json](evidence/wal-spike-2026-10-12/checkpoint-files.json).

`WAL RECOVERY / IDEMPOTENT TRANSPORT = LOCAL TESTED CASES PASS`

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = NOT IMPLEMENTED / NOT CLOSED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

# FAMO — Gift/Security integration design

**LOCAL REVIEW PACKET — no settlement authority implemented or approved.** 2026-10-12.

The requested source map, proposed changes and local timing experiments are complete. The canonical timestamp gate remains open: none of the inspected drop-in mechanisms proves the accepted successful-settlement timestamp and no-drain completeness contract. This is not a claim that the Product contract is impossible.

## Fixed contract

Count only `starts_at <= settled_at < ends_at`. Sender and Receiver use the same immutable server successful-settlement fact. Replay retains original identity/time; rollback has no canonical timestamp. Late successful Gifts retain their normal economy/delivery effects and simply miss the competition. No pending-transaction drain, grace period, transaction-start time, pre-commit clock or later consumer timestamp.

## Fresh source reconciliation

Live inspection was read-only: definitions, columns, constraints, triggers and effective ACLs; no user rows or Gift execution. [Evidence and function hashes](evidence/gift-design-2026-10-12/source-audit.json).

```mermaid
flowchart TD
  C["Client giftRequest"] --> R["public.send_gift_request"]
  R --> T["live_pk_team_gift_request"]
  R --> P["live_pk_1v1_gift_request"]
  P --> B["pre_live_pk_gift_request: broadcast"]
  B --> L["legacy_gift_request: other operations"]
  T --> S["settle_stage_gift"]
  P --> S
  B --> S
  L --> W["Room quantity wrapper"]
  W --> S
  L --> O["Chat / Profile / Post / Bag / Legacy leaves"]
```

Authenticated clients can call the public dispatcher, not the inspected private functions. Existing public leaves/Room wrappers retain service_role execute privileges. That is existing metadata, not permission to invoke or impersonate that role. Capture only at the top dispatcher would not establish universal coverage.

| Source | Unit authority | Required capture |
|---|---|---|
| Chat / Profile | sent_gifts row | inserted ID and resolved participants/Gift ID; receipts currently lack source IDs |
| Paid Room | sent_gifts through settle_stage_gift | every unit in the atomic quantity loop; exclude Room event mirror |
| Broadcast / PK 1v1 / PK team | same settlement leaf | every source ID; preserve existing PK authority; exclude event/provenance mirrors |
| Post | post_gifts row | inserted ID and already-resolved recipient before Post deletion |
| Bag | event inserted by trusted use_bag_gift, quantity 1 | event ID and trusted Bag origin; no extra Coin purchase |
| Legacy numeric | sent_gifts row | existing v_sent_gift.id plus explicit status:ok outcome |
| Legacy text | gifts row | inserted ID plus resolved v_catalog_id; never later name/price rematching |

Room quantity and ordinary Broadcast responses retain only the last receipt. Never infer other source IDs from sequence adjacency or multiply a presentation event. PK receipts contain multiple unit references but PK accepted_at is not the universal Championship clock.

The checkout client helper retains request IDs across uncertain responses. Its multi-recipient helper performs separate server calls: each has its own settlement boundary. It is not one atomic database batch. A direct RPC call also exists in src/lib/giftUtils.js; its reachability was not established and it was not changed.

## New outcome mismatch requiring owner review

`legacy_gift_request` rejects null or `success:false`; the bigint `send_gift` overload used by `legacy_id` returns `status:error` on failure and `status:ok` on success. An error object without a success member makes the rejection expression NULL, which does not enter the IF branch. Therefore a gift_requests entry alone is not proof of a successful Gift.

Read-only source inspection and a pure-SQL predicate experiment establish this mismatch. No paid failing send or end-to-end Production reproduction was performed; this is not evidence of duplicate debits. The proposed correction is explicit per-operation outcome validation or a verified successful-unit manifest. Changing existing dispatcher/error behavior is Security-owned and has not been done. Do not relabel historical receipts.

## Recommended design and exact change slices

1. **Capture units within the existing transaction.** At the seven leaf settlement overloads, capture immutable source identity, resolved Gift ID, sender, recipient and quantity from the successful source insert. Capture rolls back with the unit and atomic batch. It has no canonical settled_at before acceptance.
2. **Preserve request replay.** Keep `(actor_id,request_id)` conflict behavior and correlate its source units where present. Direct trusted leaf coverage must also be accounted for. Replay returns original fact references; it does not generate a later timestamp.
3. **Attach the approved completion fact.** This runtime primitive is still unresolved. No existing SQL function return, trigger, queue worker or HTTP response is silently selected as the successful acceptance boundary.
4. **Attribute in Competition.** Read immutable facts, deduplicate by canonical identity, preserve full timestamp precision and apply the half-open interval. Out-of-period is a normal exclusion, never a Gift failure/refund/recharge.
5. **Finalize from complete source facts.** Prove all already-successful eligible facts are visible and later successes cannot enter the ended interval. A cursor, empty queue, latest timestamp or timer is not proof. Do not lock or drain pending Gift transactions.

| Slice | Exact scope | Current gate |
|---|---|---|
| G0 | Successful acceptance primitive: timestamp meaning, durable association, crash/replay recovery, visibility and cutoff completeness | OPEN; no supported implementation demonstrated |
| G1 | settle_stage_gift, send_gift_secure, send_profile_gift, send_post_gift, use_bag_gift, both send_gift overloads | Proposed private capture; Security-owned edits not performed |
| G2 | legacy_gift_request, pre_live_pk_gift_request, live_pk_1v1_gift_request, live_pk_team_gift_request | Request correlation/outcomes; preserve all locks, guards and replay |
| G3 | Public request dispatcher, Room wrappers and client receipt consumers | Compatibility review; no new client timestamp/proof parameters |
| G4 | Competition fact reads, attribution/rebuild and authoritative finalization | Only after G0–G3 proof; existing foundation stays unchanged |

[Exact signatures, source hashes and per-object proposed changes](evidence/gift-design-2026-10-12/change-map.json) make a later authorized patch reviewable. Do not disable/replace existing Gift message, agency, PK provenance/scoring or mic earnings triggers. Preserve Coins/Gems/XP, pricing, Bag consumption, access checks and delivery behavior.

### Proposed logical fact, not DDL

| Field | Rule |
|---|---|
| settlement_id | Stable persisted identity, unique across source families; recommend a namespaced immutable source identity. Never retry count/run ID/client event ID. |
| source_kind/source_id | Trusted leaf correlation; presentation mirrors excluded; approved private copy survives source deletion. |
| gift_id/sender_id/recipient_id/quantity | Trusted resolved settlement values; never later mutable catalog/Post reconstruction. |
| atomic_group_ref | Durable correlation of units in one actual database transaction, not frontend batch scope. |
| actor_id/request_id | Existing idempotency correlation where available; not another permission mechanism. |
| settled_at | One immutable server successful acceptance time; no rollback value or replay clock refresh. |
| acceptance provenance | Versioned evidence from the approved completion mechanism; a caller-supplied trusted=true flag is not proof. |

The future private record needs approved retention, deletion/privacy rules and no browser setter/access. No storage namespace, table, trigger, ACL or migration is installed here. Physical placement depends on G0; an outbox/slot/provider is not selected in advance.

## Measured limits of timestamp candidates

Six architecture/predicate probes passed on a new local PostgreSQL 17.11 cluster: **7/7 Node test entries including the parent**. Only a synthetic table was installed; no Famo schema or Gift function. [Recorded observations](evidence/gift-design-2026-10-12/clock-probes.json).

| Candidate | Why it is not adopted |
|---|---|
| Pre-commit clock | Probe: provisional time precedes cutoff, successful commit follows cutoff. |
| Commit metadata alone | Probe: timestamp exists while COMMIT waits for SyncRep and row is invisible. After release, the row appears with the same earlier timestamp. Ordinary cutoff snapshot was incomplete. |
| CDC commit timestamp | Transports commit metadata; does not independently fix timestamp meaning or prove complete cutoff visibility. Crash replay still needs idempotency. |
| Consumer/HTTP acknowledgement clock | Probe: delayed observer sees a later time after cutoff for a previously committed fact. It would change eligibility. |
| Empty queue/latest timestamp/fixed grace | No proof against a paused earlier writer or missing eligible fact. Pending drain remains prohibited. |

**Experiment limit:** current Famo reports synchronous_standby_names empty. The SyncRep fault was deliberately enabled only in the disposable cluster; this is not a reproduced Production incident or its current configuration. Source inspection also places timestamp capture before WAL flush, but no WAL-storage stall experiment was run.

PostgreSQL removes old commit timestamp metadata during vacuum, so it is not sufficient durable audit storage. [Commit timestamp documentation](https://www.postgresql.org/docs/17/functions-info.html#FUNCTIONS-COMMIT-TIMESTAMP). Ordering of timestamp capture, WAL flush and replication wait is in [PostgreSQL transaction source](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/access/transam/xact.c).

[Replication configuration](https://www.postgresql.org/docs/17/runtime-config-replication.html#GUC-SYNCHRONOUS-STANDBY-NAMES), [logical message format](https://www.postgresql.org/docs/17/protocol-logicalrep-message-formats.html) and [logical decoding/crash replay](https://www.postgresql.org/docs/17/logicaldecoding-explanation.html) support the candidate review. No Cloud setting, slot, publication or restart was changed.

## Completion gate and verification

The [24-case future acceptance matrix](evidence/gift-design-2026-10-12/acceptance-cases.json) is a specification, **not 24 passed Gift integration tests**. It includes microsecond boundaries, atomic rollback, original replay time, conflict handling, all source families, deletion/privacy, crash/failover, clock regression and no-drain completeness.

G0 must demonstrate one supported mechanism with a precise successful acceptance point, durable time/identity association, recovery across every persistence/response gap, complete already-accepted pre-end visibility and exclusion of all future late successes. No inspected drop-in approach proves all these requirements. This packet does not close G0 or invent a replacement Product contract.

**Implementation stop:** canonical timestamp creation, new Gift storage/hooks or replacement of the listed functions crosses the user’s Security-owned boundary. The authorized design and tests are complete; those edits remain unperformed. This is the exact runtime/authority dependency, not a request to wait for another engineer or an email.

- Live evidence: PostgreSQL 17.6, track_commit_timestamp off, synchronous_commit on, synchronous_standby_names empty; function hashes/privileges retained for later drift preflight.
- Local probes: PostgreSQL 17.11, 7/7 entries passed. No actual Gift/Staff/reward integration test or Production mutation.
- Only design/evidence/test files changed. Application, foundation, repository, authority and root dependencies are unchanged.
- Parent: `62116338dc6e101493aa4ea8caca1b9f0a8c3672`; branch `codex/weekly-gift-continuation`; local tag `codex/competition-gift-design-local-20261012`. No push/deployment.

`GIFT / SECURITY INTEGRATION DESIGN = LOCAL REVIEW PACKET READY`

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = NOT IMPLEMENTED / NOT CLOSED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

## Continuation: executable post-COMMIT receipt candidate

The [local implementation spike](SETTLED-AT-LOCAL-SPIKE-2026-10-12.md) now tests a concrete second-transaction recorder rather than only clock primitives. Ten behavioral probes reproduced normal-path success and disqualifying persistence/cutoff gaps. The candidate is rejected; G0 remains open. These probes do not modify the 24-case future Gift acceptance matrix or establish an approved Gift/Security adapter.

## WAL alternative continuation

The [WAL experiment](WAL-SETTLEMENT-ALTERNATIVE-2026-10-12.md) proved durable original-value reconstruction and idempotent projection in tested backend/database interruption cases. It also reproduced a cutoff gap before local WAL flush with no synchronous standby, as well as during SyncRep. Raw WAL time is therefore not accepted as canonical successful acceptance time; G0 remains open. Capture/replication changes to Gift/Security are documented and unimplemented.


## Successful-outcome acceptance continuation

The [success-acceptance checkpoint](SUCCESS-ACCEPTANCE-LOCAL-CHECKPOINT-2026-10-12.md) tests actual loopback COMMIT-response loss, atomic source/request recovery, concurrent replay and database restart. Twelve synthetic behavioral cases passed. This establishes outcome reconciliation for the tested schedules, not original successful-completion time. The remaining dependency is the completion/timestamp primitive itself; adding another receipt or observer clock does not close it. Protected Gift/Security changes remain described and unimplemented.

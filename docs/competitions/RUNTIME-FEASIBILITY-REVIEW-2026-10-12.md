# FAMO — Gift acceptance runtime feasibility review

2026-10-12. **Bounded architecture review complete; no reviewed new runtime qualifies under the accepted settled_at contract. G0 remains BLOCKED.**

This is a source/documentation result. No new runtime was installed, no new database scenario was executed, and no Gift/Security implementation was made. The earlier local interruption/retry/cutoff evidence remains in [the native source checkpoint](SETTLED-AT-SOURCE-DECISION-2026-10-12.md); its six cases are not counted again here.

## What was evaluated

The accepted source must preserve the original server time of successful settlement, survive response loss and crash recovery, reject pre-end timestamps for post-end successful completion, and support complete final rankings without draining pending Gifts. Merely finding a database that calls a field commit_timestamp does not meet these combined requirements.

| Candidate | Verified mechanism | Result for this contract |
|---|---|---|
| PostgreSQL two-phase commit | Prepared state survives session loss but may still roll back; final commit has its own WAL/flush sequence | Rejected: neither preparation time nor native prepared-commit time supplies the requested completion clock |
| Spanner native commit timestamp | Transaction timestamp is assigned before stable-storage quorum and commit wait | Rejected by protocol review: external consistency is not an exact physical-completion timestamp guarantee |
| TigerBeetle transfer timestamp | Immutable transfer with a system timestamp described as cluster arrival time | Rejected: arrival is not successful settlement acceptance |
| Supabase replication / replicas | Transport and visibility of PostgreSQL changes | No new completion-time primitive identified; not selected |

[Structured evidence matrix and exact source locations](evidence/runtime-review-2026-10-12/candidates.json). These are bounded assessments of the mechanisms cited, not a claim that every possible platform or future implementation is impossible.

## PostgreSQL: preparation does not close the timing gap

PREPARE TRANSACTION makes a recoverable prepared state that still permits COMMIT PREPARED or ROLLBACK PREPARED. It retains locks. Its documented purpose involves an external transaction manager. The prepared timestamp describes preparation, and its view row disappears after resolution. [PREPARE TRANSACTION](https://www.postgresql.org/docs/17/sql-prepare-transaction.html), [pg_prepared_xacts](https://www.postgresql.org/docs/17/view-pg-prepared-xacts.html).

In RecordTransactionCommitPrepared, committs is sampled before XactLogCommitRecord, TransactionTreeSetCommitTsData, XLogFlush and SyncRepWaitForLSN. Moving from one-phase to prepared commit therefore retains the pre-completion clock problem. This is direct source review, not a new executed 2PC fault test. [PostgreSQL 17 twophase.c](https://raw.githubusercontent.com/postgres/postgres/REL_17_STABLE/src/backend/access/transam/twophase.c).

A coordinator decision timestamp chosen earlier cannot be relabelled as later successful Gift completion. A timestamp sampled afterward needs an independently proven recovery mechanism for the sample/persistence gap. No transaction manager or prepared-transaction setting was introduced.

## Spanner: ordered timestamps do not certify physical completion time

Spanner supports writing its chosen commit timestamp with the transaction. Its documented single-split protocol assigns the timestamp before replication to stable storage and commit wait; the multi-split protocol likewise timestamps the coordinator decision before quorum durability. [Commit timestamps](https://docs.cloud.google.com/spanner/docs/commit-timestamp), [Life of reads and writes](https://docs.cloud.google.com/spanner/docs/whitepapers/life-of-reads-and-writes).

External consistency gives transaction-ordering guarantees, including causal ordering. It does not state that the selected timestamp equals the later physical completion instant. My inference from the documented ordering is that a cutoff between timestamp selection and successful durable completion still fails the accepted Famo rule. This is not a measured Spanner outage or fault-injection result. [TrueTime and external consistency](https://docs.cloud.google.com/spanner/docs/true-time-external-consistency).

A separate Spanner record after the existing PostgreSQL Gift commit would introduce cross-system atomicity/recovery work; it would not automatically become the original Gift success time. Moving Gift economy authority into another database would be a broad, separately approved architecture/migration change. No emulator, project, instance, schema, client or paid resource was created.

## TigerBeetle: immutable identity is useful but timestamp semantics differ

The official transfer reference describes immutable, uniquely identified transfers and a system timestamp assigned when the transfer arrives at the cluster. The imported flag instead accepts an external historical timestamp. Neither definition establishes the required successful-completion instant. The time guide distinguishes physical time from consensus ordering. [Transfer reference](https://docs.tigerbeetle.com/reference/transfer/), [Time](https://docs.tigerbeetle.com/coding/time/).

This rejects the documented timestamp as the direct canonical source, not TigerBeetle's accounting guarantees. A separate ledger would also require an approved economy-authority design and a complete cross-system failure analysis. No binary, account, ledger or transfer was created.

## Supabase capability check

The current documentation search returned replication and read-replica material. Read replicas are asynchronous, so their arrival/read clocks do not establish the original primary completion time. Replication transports source facts; a supported original-completion clock was not established in this review. This search is not proof that no other vendor capability exists. [Read replicas](https://supabase.com/docs/guides/platform/read-replicas).

The changelog Markdown endpoint returned an unsupported-content-type error; its HTML equivalent was reviewed. The recent HTTP TLS notice does not change direct PostgreSQL timestamp semantics. No project configuration, schema, data or paid service was inspected or changed. [Supabase changelog](https://supabase.com/changelog).

## Why the decisive failure cases remain

- Original success before end, reply lost, restart after end: recovery must retain the original qualifying time rather than use recovery time.
- Timestamp sampled before end, durable success after end: that earlier sample cannot qualify the Gift.
- Failed attempt: no canonical settlement time or partial units.
- Still-pending Gift at end: finalization must not wait for it or reserve eligibility.

None of the new candidates passed source-level qualification for all these properties. Therefore no new prototype was selected. Running an emulator or a mocked acceptance service would not establish the missing production-runtime guarantee. Existing local tests remain valid evidence only for the exact mechanisms and schedules they exercised.

## Exact Gift/Security impact before any future implementation

| Proposed slice | Required change | Current decision |
|---|---|---|
| G0: completion authority | Name the concrete success point, stored record and recovery path; prove cutoff completeness | No qualified implementation; blocked |
| G1: trusted leaf captures | Capture every original source/unit ID and resolved Gift, sender, receiver and quantity inside the same transaction | Still proposed; preserve paid/Bag economics, rollback and existing triggers |
| G2: request/dispatcher replay | Retain complete unit references and original fact; explicitly validate legacy_id success shape | Still proposed; same-key conflict rejection and wallet lock ordering preserved |
| G3: request and direct-leaf coverage | Consume the approved fact without client-supplied time or authority flags | Still proposed; no ACL/guard changes or service-role impersonation |
| G4: Competition reads/ingestion | Same immutable time for both leaderboards; idempotent units and complete cutoff reads | Actual source remains unavailable; no real settlement/rewards |

The exact existing signatures and baseline hashes remain in [change-map.json](evidence/gift-design-2026-10-12/change-map.json). That older read-only baseline was not refreshed in this review. It must be checked for drift before a protected implementation.

## Decision and next gate

Retain the accepted Product contract. Do not migrate platforms, create a coordinator, enable prepared transactions, implement a timestamp fallback or modify Gift/Security on the strength of this review.

This completes the promised runtime selection review with a negative result. Repeating the same receipt/WAL/commit-metadata probes is not the next engineering step.

Work on the real source can resume only with a specifically identified capability that demonstrates the missing guarantees, or an explicit Product change. A general instruction to continue is not permission to change eligibility.

If Product elects to consider a logical commit-decision contract later, the review must explicitly acknowledge both consequences: a pre-end decision with post-end durable completion could count, and finalization needs a proven completeness rule for decisions still being persisted at end. Changing just the timestamp label while silently retaining incompatible no-drain/freeze promises is not acceptable. No such alternative contract is adopted here.

## Validation and scope

- New runtime/prototype tests executed: **0**; no candidate qualified for implementation.
- Validation: all candidate evidence URLs and local report links enumerated; structured matrix matches the four reviewed candidates; Git diff restricted to this review packet and its index entry.
- Earlier test evidence was read, not rerun or reported as newly passed.
- No Cloud mutation/read of project state, deployment, push, Gift send, actual reward settlement, VIP adapter or Staff authority change.
- Parent: 5364d528e6850cf55437ceb28e69ffa6ea5738f0.
- Branch: codex/weekly-gift-continuation.
- Local tag: codex/competition-runtime-review-local-20261012.
- Exact changed files and hashes: [checkpoint-files.json](evidence/runtime-review-2026-10-12/checkpoint-files.json).

`RUNTIME FEASIBILITY REVIEW = COMPLETE / NO QUALIFIED CANDIDATE`

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = BLOCKED / NOT IMPLEMENTED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

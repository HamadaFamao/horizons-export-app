# FAMO — Logical acceptance alternative / local checkpoint
Date: 2026-10-12

**14 behavioral cases passed (15 Node test entries). This is an isolated Product experiment, not an implementation of the accepted strict settled_at contract.**

The preceding proposal explicitly identified both changes: pre-end logical acceptance may count despite post-end COMMIT, and finalization may wait for transactions in acceptance. The user's "تمام يا صديقى . نفذ" authorized this separate experiment. Product has not adopted its new rules. The [runtime review](RUNTIME-FEASIBILITY-REVIEW-2026-10-12.md) remains the decision for the unchanged strict contract.

No application, foundation migration, Gift/Security function, Staff authority, reward adapter, VIP state or Cloud configuration was changed. No deployment, push, live Gift or real reward was executed.

## Contract comparison

| Behavior | Current accepted contract | Experimental alternative |
|---|---|---|
| Authority | Successful settlement/commit acceptance time, settled_at | Server sample at a logical acceptance point, accepted_at, effective only if the same transaction eventually commits |
| Acceptance before end, COMMIT after end | Exclude | Include after successful COMMIT |
| Transaction started but outside acceptance at end | No drain | No drain; its later acceptance earns no score |
| Transaction in acceptance at end | No pending transaction drain | Finalizer waits for COMMIT/ROLLBACK |
| Replay after end | Original immutable fact | Original immutable fact |
| Rollback / failed COMMIT | No successful timestamp | No durable acceptance timestamp |
| Attribution | starts_at <= settled_at < ends_at | starts_at <= accepted_at < ends_at, plus irreversible cycle admission fence |

accepted_at is not renamed to settled_at. The closed-cycle fence also prevents reopening attribution if a later wall-clock correction yields an earlier sample. Clock synchronization/regression policy remains an integration concern: this experiment did not change the host clock or prove clock accuracy.

## Implemented protocol

[Fixture SQL](../../tests/competitions/acceptance-alternative.fixture.sql) creates only the separate acceptance_experiment schema. [Executable tests](../../tests/competitions/acceptance-alternative.test.mjs) use real disposable PostgreSQL transactions, TCP reply loss and immediate database restart. Existing loopback/fault-proxy helpers are unchanged.

1. Stage synthetic source unit identities and exact request context in the Gift transaction. A unique request key serializes copies; changed cycle/Gift/sender/receiver/quantities fail closed.
2. At the final acceptance phase, acquire a **shared transaction advisory lock per cycle**. Independent Gifts can hold it together. Sample clock_timestamp after acquisition and write the acceptance in this same transaction; seal the original unit manifest.
3. Keep the lock through COMMIT/ROLLBACK. The timestamp stays provisional and invisible to other transactions until success. A deferred constraint rejects a staged request without acceptance.
4. Finalization takes the matching **exclusive transaction advisory lock**. After waiting for acceptance holders, fresh READ COMMITTED statements rebuild both boards and atomically store results/closed state. Early freeze and retained-snapshot isolation are rejected.
5. New acceptances after closure preserve the Gift and actual server sample with no attribution. Retry returns the original durable source/units/time without sampling again. Concurrent finalizers return the same frozen record.

The fixture models no Auth, Staff or real wallet permissions. Functions are ordinary invoker functions in an owner-created throwaway database, outside supabase/migrations. There is no production-selectable adapter or HTTP/client grant capability. Fixture enforcement is not deployable Security authority.

The finalizer never locks synthetic source/wallet rows. Advisory locks coordinate cooperating paths; they do not compel unrelated writers. Multi-cycle ordering, all real entry points and wallet/trigger lock dependencies must be audited before integration.

Primary documentation: PostgreSQL [Current Date/Time](https://www.postgresql.org/docs/17/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT) distinguishes wall-clock sampling from transaction start; [advisory locks](https://www.postgresql.org/docs/17/explicit-locking.html#ADVISORY-LOCKS) explains transaction lifetime and cooperation; [Read Committed isolation](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED) explains fresh statement snapshots.

## Actual cutoff witness

Server timestamps retain microseconds; +02 is the local server timezone.

- accepted_at: 2026-10-12 17:47:33.619897+02.
- ends_at: 2026-10-12 17:47:34.258372+02.
- At 17:47:34.276021+02, PostgreSQL still reported the original source XID **in progress**. Observers could not see its source fact.
- The finalizer was observed blocked on that transaction's advisory lock.
- After source COMMIT, finalization at 17:47:34.340336+02 included quantity **15** on both boards.

The strict contract excludes this Gift; the alternative includes it. Its accepted_at does not represent physical durable completion.

A separate source transaction staged before end but still outside acceptance remained open while freeze completed. Its later successful quantity 15 survived without score or any change to frozen results.

## Executed coverage

| # | Check | Result |
|---|---|---|
| 1 | Atomic source/units/time, both boards, immutable time and sealed units | One original fact; 10+5 = 15 per board |
| 2 | Rollback and deferred failure at COMMIT | Zero surviving requests, units or timestamps |
| 3 | Socket cut before COMMIT, retry after end | Failed sample gone; retry preserves Gift without score |
| 4 | Actual lost COMMIT wire reply, four concurrent retries, five conflicting contexts | Original identity/time/units preserved; conflicts rejected |
| 5 | Immediate database stop/restart | Original fact and frozen rankings recovered |
| 6 | Pre-end acceptance, unfinished transaction after end, waiting finalizer | Late COMMIT included once under alternative; fresh snapshot |
| 7 | Waiting finalizer followed by source rollback | Aborted Gift excluded |
| 8 | Source work outside acceptance | Freeze does not drain it; later Gift unscored |
| 9 | Queued acceptance across end | Sample occurs after lock acquisition; excluded |
| 10 | Concurrent first-attempt retry; original commits after end | Retry waits and reuses original acceptance |
| 11 | Finalizer lock timeout, three concurrent retries | No partial freeze; one result; reopening rejected |
| 12 | Finalizer disconnect before COMMIT | Provisional freeze rolls back; retry recovers |
| 13 | Early freeze, REPEATABLE READ, future-cycle acceptance | Explicit guards; early Gift preserved without score |
| 14 | Shared acceptance and queued finalization | Independent Gift progresses; later Gift experiences measured delay |

The cutoff integration tests cross a real server deadline. They do not claim exact-microsecond scheduling, all real Gift path coverage, or deployed authority validation.

- [Test output](evidence/acceptance-alternative-2026-10-12/test-output.txt): **15/15 Node entries**, 0 failures, 24,711.2788 ms.
- [Observations](evidence/acceptance-alternative-2026-10-12/observations.json): source IDs/times, XID/cutoff evidence, actual lock blockers, crash recovery logs and timings.
- [Focused lint](evidence/acceptance-alternative-2026-10-12/lint.json): 0 errors, 0 warnings.

Environment: PostgreSQL 17.11, fsync on, synchronous_commit on, commit timestamp tracking off, no synchronous standby. Logical-decoding configuration is enabled only because the existing local harness requires that opt-in for immediate crash; this prototype uses no slot, decoder or commit metadata.

The owned temporary cluster was stopped and removed; .runtime/vite was preserved. Earlier tests/build/browser checks were not rerun because application code and shared helpers were unchanged.

## Coordination cost

These are small synthetic loopback observations, not production performance estimates.

| Observation | Measured |
|---|---:|
| Whole synthetic transaction, 12 sequential samples, median | 3.734 ms |
| Whole synthetic transaction, maximum | 5.743 ms |
| Independent Gift completing while another holds shared acceptance | 9.609 ms |
| Deliberately imposed holder delay | 250.874 ms |
| Finalization wait plus work | 268.870 ms |
| Later Gift acceptance wait plus work behind finalization | 263.612 ms |
| Freeze while another source transaction stays outside acceptance | 21.175 ms |

A finalizer queued behind an open acceptance can delay subsequent Gifts entering that cycle's gate. No upper delay bound is established. A stuck transaction may require timeout/cancellation and rollback. Choosing real timeout, cancellation or bypass behavior affects economy/availability and is not implemented here.

## Required Gift/Security changes before real integration

These changes were described before coding the synthetic fixture. **None has been applied to real Gift/Security.** The [existing change map](evidence/gift-design-2026-10-12/change-map.json) records exact real signatures and the earlier read-only baseline; refresh hashes/ACLs before protected implementation.

| Slice | Required future change | Boundary |
|---|---|---|
| Product | Adopt logical acceptance and pending-acceptance finalization explicitly | Current strict contract remains unchanged |
| Trusted leaf capture | Preserve every original unit ID and resolved Gift/sender/receiver/quantity in the source transaction | Preserve paid/Bag accounting, XP/Gems/agency/PK/notifications and rollback |
| Acceptance coordinator | Server sample, immutable fact, common transaction-bound gate across relevant paths | Sample after lock; no client time or service-role spoofing |
| Dispatcher/replay | Same durable request key and full context; original fact on retry; explicit legacy success validation | Preserve identity/wallet locks; cached status:error is not success |
| Direct leaves | Cover every accepted entry point through the existing authority model | Wrapper-only tests do not prove full coverage |
| Competition freeze | Matching gate, fresh snapshot, atomic results/closure; revised ingestion only after Product adoption | Current foundation settled_at semantics/default unavailable adapter unchanged |
| Operations | Audit lock ordering, clock health, stuck transactions and actual local Gift load | Synthetic tests do not close live latency/deadlock/coverage concerns |

Leaf families remain stage/Room/Broadcast/PK, chat secure, profile, post, Bag, legacy text and legacy numeric. None is implemented by this fixture. Staff and server reward execution dependencies remain open.

## Checkpoint

- Branch: codex/weekly-gift-continuation.
- Parent: ef1f9bb5fc26c707e60c28094b7a24fd73590e34.
- Local tag: codex/competition-acceptance-alternative-local-20261012.
- Exact files/hashes: [checkpoint-files.json](evidence/acceptance-alternative-2026-10-12/checkpoint-files.json).
- [Validation summary](evidence/acceptance-alternative-2026-10-12/validation.json).

LOGICAL ACCEPTANCE ALTERNATIVE = LOCAL EXPERIMENT TESTED
ALTERNATIVE PRODUCT CONTRACT = NOT ADOPTED
CURRENT STRICT SETTLED_AT CONTRACT = UNCHANGED
CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = BLOCKED / NOT IMPLEMENTED
VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

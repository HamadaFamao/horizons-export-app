# FAMO — settled_at source decision

2026-10-12. **Source qualification completed; the actual successful-completion timestamp source is still BLOCKED.** This checkpoint does not implement or close the requested Gift/Security authority.

The concrete result is that PostgreSQL's per-transaction commit timestamp and its decoded WAL timestamp are the same pre-flush value in the tested runtime. Turning on commit timestamp tracking is therefore not a solution to the accepted cutoff contract. Recovery preserves the value faithfully, including when that value would produce the wrong competition inclusion.

## Exact missing dependency

Competition needs a runtime-provided, recoverable successful-completion event containing the stable Gift/unit identity and its original server time. Its timestamp must not precede successful completion across the deadline, and a crash after success must not require minting a later time. The inspected PostgreSQL 17 mechanisms do not supply that event.

This is a missing runtime capability, not merely an unimplemented SQL column or permission to edit a Gift function. No supported replacement runtime primitive has been demonstrated. A post-COMMIT hook that samples another clock still needs a proven durable recovery mechanism for its own failure window. A new coordinator or two-phase commit must not be asserted to solve this without that proof.

Under the existing contract there is no justified G0 source patch to ship. The default remains source-unavailable. Do not enable tracking, add a timestamp default, backfill from created_at or publish an adapter as a workaround.

## Gift/Security changes described before implementation

The following protected changes remain **proposed and unimplemented**. The [exact signature/hash map](evidence/gift-design-2026-10-12/change-map.json) retains the earlier read-only source baseline; no fresh Cloud inspection was made in this turn.

| Component | Required future change | Prerequisite |
|---|---|---|
| Runtime owning successful Gift completion | Produce a durable original successful-completion fact, recoverable after an uncertain reply/restart, with a precise acceptance boundary and complete accepted-fact reads | G0 is unresolved; no supported implementation is claimed |
| settle_stage_gift; send_gift_secure; send_profile_gift; send_post_gift; use_bag_gift; both send_gift overloads | Capture every actual source identity and resolved participant/Gift/quantity in its atomic source transaction | Preserve rollback, existing economy/triggers and Bag's no-extra-Coin rule; mirrors are not extra units |
| gift_requests and private dispatcher chain | Retain the complete unit references, original successful fact, and exact request-context conflict behavior | Same-key retry cannot retime or create extra units; legacy_id must explicitly validate status:ok rather than infer success from a cached object |
| Public request interface and trusted direct-leaf callers | Read/replay the approved fact without a client time setter | Preserve existing ACLs/guards and universal path coverage; no service-role impersonation |
| Competition ingestion and finalization | Consume immutable facts using starts_at <= settled_at < ends_at, with deduplication and accepted-fact completeness | No pending-Gift drain; successful late Gifts remain unchanged; no real rewards |

These source captures are necessary integration work, but cannot manufacture the missing completion time. No protected function, trigger, ACL, source table, foundation migration or application adapter changed.

## Local verification of the actual native metadata

[Test implementation](../../tests/competitions/native-settlement-source.test.mjs), [exact output](evidence/native-source-2026-10-12/test-output.txt), [observations](evidence/native-source-2026-10-12/observations.json).

The test uses a new disposable loopback PostgreSQL 17.11 cluster, fsync=on, synchronous_commit=on, track_commit_timestamp=on and no synchronous standby. It uses the existing loopback TCP proxy and two immediate-stop/recovery cycles. The source rows are synthetic. This is not a Famo Gift/economy integration or a production outage test.

**6 behavioral cases / 7 Node entries passed**, including the parent; duration 17697.0628 ms. Some assertions deliberately prove source rejection. Seven passing test entries do not mean seven passing authority acceptance requirements. Explicit Node ESLint checks report zero errors/warnings.

| Case | Observed result |
|---|---|
| Ordinary commit and microsecond boundaries | Native time equals decoded WAL time; exact-start includes, exact-end excludes in the predicate |
| Socket cut before COMMIT, then retry after end | Aborted XID has no timestamp/source row; retry has a new successful XID/time after cutoff |
| Actual COMMIT response discarded, four concurrent retries and conflicting reuse | Original ID, XID and native time retained; one source row and quantity 15; conflict rejected |
| Immediate restart after response loss | Recovery retains the original native value and identity |
| Open source transaction at cutoff | Read completes under a 300 ms timeout without draining it; later success retains quantity 15 |
| Local flush delay straddles cutoff | Native time already exists before end while COMMIT is in progress, unflushed and invisible |
| Restart and retry after that late completion | Same earlier native/WAL value survives; recovery does not repair its cutoff meaning |
| Last-committed metadata | Global value follows a newer transaction and is not a per-Gift immutable source |

The table separates sub-observations within the six cases, not additional test counts. Sender/Receiver leaderboard integration, finalization completeness, long-term retention, clock regression, failover and real Gift path coverage are not certified by this test.

## Decisive cutoff witness

All times below are from the same local PostgreSQL server, 2026-10-12, UTC+02.

| Fact | Value |
|---|---|
| Native commit timestamp already stored | 17:10:58.359739 |
| Cutoff witness | 17:10:58.372982 |
| Transaction status at witness | in progress |
| Inserted WAL position | 0/15A21A8 |
| Flushed WAL position | 0/15A2028 |
| Source visible at witness | 0 rows |
| Eventual outcome | committed, quantity 15 retained |
| Native time after crash recovery and retry | 17:10:58.359739, unchanged |

The fault is commit_delay=100000 microseconds and commit_siblings=0 in the disposable cluster. It is not a measured Production delay or a claimed minimum error. The cutoff is selected while the fault is actually observed; the test does not rely on a sleep or an unresolved JavaScript promise as evidence of an unfinished commit.

Using native time would include this Gift, even if the reader also verifies that it ultimately committed. The accepted Product contract excludes it. Using the later retry/read time would break original-time recovery in the successful-before-end case. The two cases cannot be fixed by one of those substitutions.

## Source review supporting the result

PostgreSQL records the transaction stop time in the commit WAL record and commit-timestamp metadata before its synchronous WAL flush. During recovery it restores commit time from that record. Its commit callback runs after the transaction leaves the running set, but does not provide a separately durable completion timestamp. This ordering explains the local observation; it does not prove that every possible database architecture is incapable of implementing another acceptance contract. [PostgreSQL 17 transaction implementation](https://raw.githubusercontent.com/postgres/postgres/REL_17_STABLE/src/backend/access/transam/xact.c).

Commit tracking is optional and its historical metadata has bounded retention; it is not permanent audit storage by itself. [PostgreSQL committed-transaction functions](https://www.postgresql.org/docs/17/functions-info.html#FUNCTIONS-COMMIT-TIMESTAMP). The injected setting delays a WAL flush. [PostgreSQL commit_delay](https://www.postgresql.org/docs/17/runtime-config-wal.html#GUC-COMMIT-DELAY).

A current Supabase documentation search was also reviewed; the returned connection-logging and Postgres Changes material did not establish the required durable completion event. Search results are not a proof of universal platform absence. No settings, publication, slot or function were changed on Supabase.

## Decision retained

Keep the current Product cutoff contract and mark source integration blocked at G0. Do not keep issuing equivalent wrapper/receipt probes as if they are progress toward a demonstrated solution.

A logical commit-decision clock could use the tested WAL transport, but would count the explicit pre-end timestamp / post-end successful-completion case above. That is a different Product rule, not an authorized fix, and is not selected. Preserving the current rule requires an actually demonstrated runtime completion primitive before G1-G4 can be integrated.

The next source implementation must first identify its exact success point and durable recovery record, then pass this late-flush case, lost-reply/crash replay, failure rollback, source identity/quantity coverage, and complete-cutoff reads without draining pending Gifts. Approval alone does not replace those technical guarantees.

- Parent: a347cb83da39050afc68edc613303b9fb79bf746.
- Branch: codex/weekly-gift-continuation.
- Local tag: codex/competition-native-source-local-20261012.
- Exact changed files and SHA-256 hashes: [checkpoint-files.json](evidence/native-source-2026-10-12/checkpoint-files.json).
- Local files/tests only. No Cloud reads of project state, mutations, deployment, push, real sends, settlement or rewards.

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = BLOCKED / NOT IMPLEMENTED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

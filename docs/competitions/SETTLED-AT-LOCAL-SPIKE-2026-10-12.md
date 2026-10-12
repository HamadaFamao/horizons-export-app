# FAMO — settled_at implementation spike

2026-10-12. Local experiment and pre-implementation Gift/Security change review.

**Result: the post-COMMIT receipt candidate is rejected. No tested implementation currently closes the accepted settled_at contract.** This advances the earlier source review with an executable two-transaction candidate and real concurrency/connection-loss observations. It is not an implemented Gift adapter.

## Practical conclusion

Do not add `settled_at = clock_timestamp()` in a second transaction and call the dependency closed. The candidate works on the normal path but has an uncovered interval between source success and durable receipt publication. Moving the word "success" to the second transaction merely moves the same timing problem to that transaction.

The next safe integration sequence is:

1. Establish a concrete, supported acceptance primitive inside the trusted Gift execution boundary. It must retain the original successful acceptance time across loss of the process/response, and expose every accepted pre-end fact to finalization without waiting for unfinished Gift transactions.
2. Only after that mechanism passes the failure tests, patch the seven source settlement overloads and four request dispatchers listed below. Capture trusted source facts, preserve existing idempotency and validate actual success.
3. Connect Competition to the resulting immutable facts. Apply `starts_at <= settled_at < ends_at` once for both Sender and Receiver; late Gifts remain successful Gifts.

Step 1 is still a technical dependency. No concrete supported runtime mechanism satisfying it has been demonstrated in the inspected Supabase/PostgREST/PostgreSQL path. A new service, outbox, extension or durable log is not, by its name alone, a solution. Selecting a replacement Gift success authority would change the accepted authority/economy boundary and is outside an independent Competition patch. This report does not ask Product to relax the cutoff or choose another VIP policy.

## What ran locally

The [executable experiment](../../tests/competitions/postcommit-receipt-spike.test.mjs) starts a fresh loopback PostgreSQL 17.11 cluster, with commit timestamp tracking off. It installs three synthetic tables: source groups, source units and candidate receipts. Source COMMIT completes first; a second transaction locks that source, checks context, returns any existing receipt or samples `clock_timestamp()` and inserts a receipt.

Only the test harness can split these stages. There is no endpoint, timestamp input, browser flag, service-role impersonation, Auth emulation, Famo schema or actual wallet operation. This deliberately inadequate candidate stays entirely under tests; application code cannot select it as an adapter. Source-group locking and primary-key uniqueness test concurrency, not production authorization or protection from arbitrary owner writes.

**10 behavioral probes passed; 11/11 Node test entries including the parent.** Four probes deliberately expose failure windows or conditional lock tradeoffs. Passing those assertions means the defects were reproduced; it does not mean the candidate passes the Product contract. Runtime: 11444.9502 ms. [Recorded observations](evidence/postcommit-spike-2026-10-12/observations.json).

| Probe | Observed result | Evidence meaning |
|---|---|---|
| Exact start / end minus 1 microsecond / exact end / adjacent cycle | Half-open SQL predicate behaved correctly | Pure predicate fixtures; not timestamp authority proof |
| Committed receipt; quantities 10 + 5; replay after cutoff | Sender 15, Receiver 15; original timestamp retained | Normal-path behavior only |
| Source pending at cutoff, then successful | No wait for pending source; later receipt excluded; source retained | Crossing case passed for this schedule |
| Later unit fails; source batch rolls back; later retry succeeds | No receipt for failed attempt; later success excluded | Atomic source rollback probe |
| Concurrent same-key retries; conflicting context | One receipt/time; conflict rejected | Candidate transaction concurrency, not Staff/Auth |
| Source success before end; delayed recorder after end | Source observed successful in time but candidate omitted it | Candidate recorder time cannot represent earlier source success |
| Receipt sampled before end; receipt COMMIT after end | Cutoff snapshot empty; rebuild later includes the same source | Disqualifying completeness/late-publication gap |
| Finalizer locks behind pending receipt | PostgreSQL 55P03 lock timeout | If receipt COMMIT defines acceptance, this waits for pending acceptance; if only transport, catch-up may be legitimate but does not fix time |
| Terminate synthetic backend before receipt COMMIT | Source survives, receipt disappears; retry samples a later time | Actual connection/backend-loss gap; not an OS crash or failover test |
| Discard response/connection after receipt COMMIT | Fresh connection gets original receipt | Covers only the already-durable receipt case |

The first run found a SQL alias error in the predicate fixture. It produced no positive evidence file. The alias was corrected and the complete suite rerun successfully; no failing assertion was removed.

## Concrete cutoff counterexamples

Times below retain the server's explicit UTC offset and full PostgreSQL precision. No JavaScript Date conversion was used for scoring.

**Incomplete cutoff read:**

- Receipt samples `2026-10-12 15:25:33.198276+02` after its source COMMIT.
- End boundary is `2026-10-12 15:25:33.198893+02`.
- Cutoff query finishes while the recorder is still `idle in transaction`; receipt/score is absent.
- After receipt COMMIT, completion is observed at `2026-10-12 15:25:33.205593+02`.
- Rebuild now awards one Sender and one Receiver unit in the already-ended interval.

If source COMMIT is the success authority, finalization omitted a successful source. If receipt COMMIT is the success authority, the stored time precedes that success and wrongly qualifies it. If receipt COMMIT defines Gift acceptance, waiting for that pending acceptance is a prohibited drain. If the receipt is merely transport of a Gift already accepted, waiting for complete transport may be legitimate, but still does not recover the original success time. Dropping or re-timestamping a successful fact silently changes the contract.

**Lost time after source success:**

- Candidate samples `2026-10-12 15:25:33.34006+02`.
- End boundary is `2026-10-12 15:25:33.341797+02`.
- The test terminates only that newly created synthetic backend before receipt COMMIT. Source remains; no durable receipt remains.
- Retry samples `2026-10-12 15:25:33.349303+02`, now outside the interval.

The initial sample was never canonical. This is precisely the gap: there is no durable original acceptance fact to replay. A later clock cannot reconstruct it. The test does not claim an already-committed receipt was lost or that the actual Gift dispatcher has been executed.

## Required Gift/Security edits — described before implementation

All items below remain **unimplemented**. Existing source hashes/signatures and protected triggers are retained in the [change map](evidence/gift-design-2026-10-12/change-map.json). No source object has been replaced by the experiment.

| Object | Required change after acceptance primitive is proven |
|---|---|
| `famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid)` | Capture each successful `sent_gift_id`, resolved catalog/participants and unit quantity once; Room/Broadcast events are mirrors |
| `public.send_gift_secure(bigint,uuid,uuid)` | Retain inserted source ID and trusted participants in the immutable manifest |
| `public.send_profile_gift(uuid,bigint,text)` | Same source capture; preserve existing XP/Gems/notification effects |
| `public.send_post_gift(bigint,bigint)` | Retain `post_gifts.id` and resolved Post owner before later deletion |
| `public.use_bag_gift(uuid,bigint,uuid,uuid)` | Capture the inserted event as the Bag source, quantity one; no new Coin debit |
| `public.send_gift(uuid,uuid,text,integer)` | Capture inserted `gifts.id` and already-resolved catalog ID; no later name/price matching |
| `public.send_gift(uuid,uuid,bigint,text)` | Capture existing source ID; normalize `status:ok` versus `status:error` explicitly |
| `famo_private.legacy_gift_request(uuid,text,jsonb)` | Preserve actor/request lock and conflict handling; reject failed `legacy_id` results rather than treating cache presence as success |
| `famo_private.pre_live_pk_gift_request(uuid,text,jsonb)` | Retain all actual transaction units, not only the last response; original receipt references on replay |
| `famo_private.live_pk_1v1_gift_request(uuid,text,jsonb)` | Same manifest/replay contract while preserving PK guard, scoring and lock order |
| `famo_private.live_pk_team_gift_request(uuid,jsonb)` | Same, preserving team/roster authority and PK scoring |
| `public.send_gift_request(uuid,text,jsonb)` and Room wrappers | Review receipt compatibility and universal coverage; no client time or trusted flag; do not double-capture delegated sources |
| New private acceptance fact storage and completion runtime | Bind immutable identity, success time and source manifest durably; exact DDL/runtime depends on proven G0 and is not invented here |
| Competition reader/finalizer | Consume immutable facts at full precision and prove complete accepted prefix; preserve existing UI surfaces and reject incomplete authority |

Capture-only manifests must roll back with the original transaction and must not be labelled canonical settlement timestamps. Actual atomic quantity batches share their successful boundary; frontend multi-recipient calls remain separate transactions. Existing trusted direct leaf calls also need coverage; modifying only the public dispatcher is insufficient.

The contract does not require zero-latency finalization or forbid catching up already-accepted immutable facts. It forbids reserving eligibility for unfinished Gifts and presenting an incomplete feed as final. The completion runtime must demonstrate exactly where success becomes irrevocable, how that same time survives every persistence/response gap, and how a read knows all pre-end successes are present while future late successes cannot backdate. This is a requirement for the missing mechanism, not a claim that such an atomic primitive currently exists. An HTTP acknowledgement, another database write, a queue timestamp or a caller-provided proof flag does not establish it.

Preserve existing sender authentication, RLS/ACLs, wallet locks, prices, Gems/Coins, Bag consumption, XP/agency behavior, PK authority, and Gift/message/earnings triggers. The test does not establish that any protected change is safe to apply. It also does not test all Gift variants, immutable-retention enforcement, clock regression, failover or privileged ingress.

## Why an RPC-local patch is insufficient

PostgREST executes API work inside a database transaction; successful execution of a called function is not a separate post-commit callback. [PostgREST transaction documentation](https://docs.postgrest.org/en/stable/references/transactions.html). An independent query under ordinary Read Committed sees committed rows, not the recorder's in-progress insert. [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html). The experiment reproduces that distinction rather than depending on an assumed response timeline.

The earlier [clock candidate probes](GIFT-SECURITY-INTEGRATION-DESIGN.md) remain relevant: transaction-start time, a pre-commit sample and raw commit metadata alone were not established as the required successful-acceptance authority. Commit timestamp retention is also finite. [PostgreSQL commit timestamp functions](https://www.postgresql.org/docs/17/functions-info.html#FUNCTIONS-COMMIT-TIMESTAMP). No existing cloud setting or replication behavior was changed in this continuation.

## Scope and checkpoint

Only the experiment, evidence and documentation changed. No `src`, `server`, `supabase`, root dependency, Gift/Security authority, UI, or Production change. No migration, reward grant, deploy or push. The UI/browser suite was not rerun for this test-only continuation.

- Parent commit: `f063329262d9bcfbc4a48e1fe47dfe4c3cf8bb50`.
- Branch: `codex/weekly-gift-continuation`.
- Checkpoint tag: `codex/competition-postcommit-spike-local-20261012`.
- File hashes: [checkpoint-files.json](evidence/postcommit-spike-2026-10-12/checkpoint-files.json).

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = NOT IMPLEMENTED / NOT CLOSED`

`POST-COMMIT RECEIPT CANDIDATE = TESTED LOCALLY / REJECTED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

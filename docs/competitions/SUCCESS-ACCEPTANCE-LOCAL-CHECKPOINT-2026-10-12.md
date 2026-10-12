# FAMO — Gift success acceptance: local checkpoint

2026-10-12. **Outcome recovery is demonstrated in a local fixture; the canonical settled_at contract remains OPEN.**

The practical part established here is a single atomic Gift transaction with a complete source-unit manifest tied to the existing request identity, followed by fresh primary reconciliation when the response is uncertain. It recovers whether a Gift succeeded, its original identity and its complete quantity. It does not recover the exact wall-clock instant of successful completion. This is not a complete solution to the requested timestamp contract.

## Acceptance mechanism and its boundary

1. Validate the actor, operation, exact request context and every unit using the existing trusted Gift path.
2. Write all economic/source effects and their complete immutable unit manifest in the same transaction. A function result inside that transaction is provisional.
3. Let the owning runtime complete COMMIT. Successful completion and response delivery are different events.
4. If the response is lost, retain the original request key. Reconcile its committed request/source manifest using a fresh primary snapshot. A matching complete manifest proves the tested source outcome; a missing row alone means unknown, not failed.
5. Replay the original identity and unit manifest. Conflicting context must fail without overwriting, creating another request or repeating units.
6. Competition ingestion still requires the approved original successful-completion timestamp. Reconciliation must not mint settled_at from its own clock.

This is an extension of the existing request/source transaction, not a separate post-COMMIT acceptance receipt. No new server, queue or public acceptance endpoint was installed.

PostgREST runs a function request inside a transaction; the SQL function's return does not itself end that transaction. The current transport already owns that boundary. [PostgREST transactions](https://docs.postgrest.org/en/stable/references/transactions.html). PostgreSQL separates command results from overall protocol readiness. The local test additionally observes that COMMIT issued after a transaction error can return a ROLLBACK command tag. [PostgreSQL message flow](https://www.postgresql.org/docs/17/protocol-flow.html).

## Changes described before any protected implementation

Only test fixtures/helpers and this review packet were implemented. The following actual Gift/Security edits are **proposed and unimplemented**. The [signature/hash map](evidence/gift-design-2026-10-12/change-map.json) remains the baseline; its retained Cloud snapshot is from an earlier read-only inspection, not refreshed in this turn.

| Protected component | Exact required change | Constraint |
|---|---|---|
| famo_private.gift_requests and its request/source correlation | Retain a durable reference to every source unit in the real atomic request; retain the original response/fact on replay | Same actor/request key and exact payload conflict behavior; private immutable storage, no historical timestamp backfill |
| famo_private.legacy_gift_request | Validate the legacy_id status:ok/status:error outcome explicitly before treating a request receipt as successful | Existing success:false check does not cover that outcome shape; preserve errors and all existing guards |
| famo_private.pre_live_pk_gift_request, live_pk_1v1_gift_request, live_pk_team_gift_request | Correlate the entire atomic quantity manifest, not just the last receipt | Preserve PK decisions, lock ordering, rollback and existing request replay |
| famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid) | Capture each existing sent_gifts identity once | Paid Room/Broadcast/PK events are mirrors, not extra units |
| public.send_gift_secure(bigint,uuid,uuid), send_profile_gift(uuid,bigint,text) | Capture inserted source IDs and resolved participants/catalog Gift | Preserve pricing, debit/credit, XP, notifications and triggers |
| public.send_post_gift(bigint,bigint) | Capture inserted post_gifts ID and resolved recipient | Do not rely on a later Post lookup |
| public.use_bag_gift(uuid,bigint,uuid,uuid) | Capture trusted Bag source event and quantity | No additional Coin debit or duplicated Room unit |
| public.send_gift(uuid,uuid,text,integer), send_gift(uuid,uuid,bigint,text) | Retain the actual source/catalog identity and validate the correct result shape | No later name/price reconstruction |
| public.send_gift_request(uuid,text,jsonb), trusted direct-leaf callers and receipt consumers | Preserve existing auth/ACL and source coverage; uncertain-response recovery uses the same request identity | No client-supplied timestamp, trusted flag, service-role impersonation or new public grant capability |
| Gift runtime completion authority | Supply durable original successful-completion time plus stable source identity, shared by Sender/Receiver | **Still missing.** Neither SQL return, raw WAL time nor a response/recovery clock is an accepted implementation |

Existing message, agency, PK provenance/scoring and mic-earnings triggers remain untouched. A normal same-key request retry may serialize behind the original request. Competition finalization must not call that path to drain pending Gifts. Catching up facts that already completed remains permitted.

## Executed local tests

[success-acceptance.test.mjs](../../tests/competitions/success-acceptance.test.mjs) uses a fresh disposable PostgreSQL 17.11 cluster with synchronous_commit=on and no synchronous standby. [loopback-pg-proxy.mjs](../../tests/competitions/loopback-pg-proxy.mjs) is a loopback-only TCP proxy for that synthetic database. It holds actual PostgreSQL responses, verifies the held COMMIT command tag and destroys the socket. This is not a thrown mock network exception or a Production connection.

**12 behavioral cases / 13 Node test entries passed**, including the parent. Final duration: 14201.3964 ms. [Exact test output](evidence/success-acceptance-2026-10-12/test-output.txt), [observations](evidence/success-acceptance-2026-10-12/observations.json), [validation](evidence/success-acceptance-2026-10-12/validation-summary.json). Explicit Node ESLint no-undef/no-unused-vars rules passed with zero errors and warnings.

| Executed case | Observed result |
|---|---|
| Internal function-style success then rollback | No committed request or units |
| Deferred constraint failure at COMMIT | Returned provisional success does not survive; entire batch disappears |
| COMMIT on an aborted transaction | Query promise resolves with command=ROLLBACK; no source success |
| Socket loss before COMMIT | Backend rolls back; original-key retry creates one complete request |
| Actual COMMIT response discarded | Caller sees connection termination; fresh primary finds original committed manifest |
| Four concurrent same-key retries and conflicting reuse | Same original identities; one request, two quantity rows, total 15; conflict rejected unchanged |
| Response held across cutoff | Source already completed before end; response arrives after end; response clock cannot be settled_at |
| Transaction remains open across cutoff | Read completes under a 300 ms statement timeout without waiting; later source succeeds normally |
| Failed batch retried after cutoff | No partial first success; later successful request retained |
| Retained repeatable-read snapshot | It misses a newly committed source while a fresh primary read finds it |
| Incomplete/error request cache and context conflict | No successful-source proof or overwrite |
| Exact start / end minus 1 microsecond / exact end | Existing half-open predicate remains correct on explicit predicate fixtures |
| Immediate database stop/restart after lost acknowledgement | Recovery redo runs; original identities and quantity survive and replay once |

The table separates sub-observations within the 12 cases; it is not an additional test count. The before/after-cutoff probes establish the required Product classification and causal order. They do **not** exercise a working settled_at provider or final leaderboard freeze. No authoritative competition score is emitted by this fixture.

At the final run's delayed-response witness:

- Source completion was already observed at `2026-10-12 16:07:49.105461+02`.
- Cutoff was `2026-10-12 16:07:49.106065+02`.
- The held COMMIT response was received at `2026-10-12 16:07:49.107103+02`.

The observer time is an upper bound on completion, not the canonical timestamp. The source must retain its pre-end qualification; using response arrival would incorrectly exclude it. Conversely, the crossing-cutoff case did not issue COMMIT until after the cutoff and must be excluded despite its earlier internal success result.

## What still prevents a contract-compliant implementation

Let E be successful durable settlement, T a clock sample and P durable storage of that sample:

- Sampling T before E can backdate a Gift whose successful settlement crosses ends_at. The prior [WAL experiment](WAL-SETTLEMENT-ALTERNATIVE-2026-10-12.md) measured this even without a standby.
- Sampling T after E leaves a crash window before P. Recovery can prove success, as these tests show, but the original T was not persisted.
- Defining a separate receipt P as the new successful acceptance point moves the same problem: its stored clock was sampled before its own COMMIT, or must be stored afterward.

This explains why adding another SQL wrapper, callback, worker or receipt is insufficient in the inspected runtime. It is not a proof that every possible database architecture is incapable of meeting the contract. A new service or two-phase protocol is not claimed to solve it without its own precise acceptance/durability proof.

An immutable logical COMMIT-decision time would be implementable with the previously tested WAL transport, but it would allow the observed pre-end decision / post-end durable-completion case to qualify. That changes the accepted Product contract and is **not selected**. There is no time clamp, grace interval, pending drain, lost-time backfill or silent exclusion of uncertain-but-successful Gifts.

Accordingly, the exact remaining dependency is a supported Gift-owned completion primitive that durably binds the original successful-acceptance time to the Gift's identity and survives a crash before any response. The inspected PostgreSQL/PostgREST path has not supplied that primitive. The test code deliberately returns timestamp_authority=unavailable rather than pretending an observer clock implements it.

## Scope, verification and checkpoint

No Famo Gift function, schema, migration, role, Auth policy, wallet, VIP adapter, Staff permission, grant path or application surface changed. No Cloud read/mutation, deployment, push, paid send or real reward occurred in this continuation. Public documentation lookup was read-only. The local proxy uses synthetic trust-authenticated test connections only; these tests do not prove Famo permissions, immutability against privileged writers, economic integration, replica failover, OS power-loss behavior or durable cutoff completeness.

The Supabase changelog index fetch did not support its Markdown content type; the HTML changelog was reviewed instead. Its current HTTP TLS notice does not affect this isolated direct PostgreSQL test. No provider setting changed.

- Parent: `5a26302a922b713b641f780f61d9b29ac2329853`.
- Branch: `codex/weekly-gift-continuation`.
- Local tag: `codex/competition-success-acceptance-local-20261012`.
- Exact changed files and SHA-256 values: [checkpoint-files.json](evidence/success-acceptance-2026-10-12/checkpoint-files.json).

`GIFT SUCCESS OUTCOME / RETRY RECONCILIATION = LOCAL SYNTHETIC CASES PASS`

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = NOT IMPLEMENTED / NOT CLOSED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

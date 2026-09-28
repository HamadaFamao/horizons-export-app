# QA shared export ownership/capacity primitives — 2026-09-27

Scope: backend control-plane primitives only, based on Phase 1 checkpoint
`521001b60e498a028924c879bcb533b514e277c7`. No Team lifecycle, UI, scoring,
automatic admission, performance gate or public enablement is included.
PK 1v1 Gate 2 remains CONDITIONAL. Existing frontend/1v1 functions are unchanged.

## Ownership and authority

`pk_shared_exports` is a service-only frozen control-plane roster namespace;
it is not a synthetic access registry or a user-facing Team invitation engine.
Registration derives four distinct original Public QA broadcasts and Host
identities from actual Famo state. A future approved Team lifecycle must own
registration/roster decisions; clients cannot invoke this primitive directly.
An existing 1v1 PK ID cannot be registered as a shared scope.

Every forward validates current Famo QA/access/block/ban authority through
existing `broadcast_allowed`, live/connected/fresh original state, admitted
Host ownership and Host-only stages. The controller reads actual provider SID
and publication identities twice, rechecks authorization before dispatch and
checks the source after forwarding. A changed source is retired by its exact
completed epoch, never by a stale completion. No Guest substitution is allowed.

Immutable chain: PK ID, roster revision, unique export ID/generation/room,
slot, source epoch, original broadcast, Host actor/identity/SID, publication
identities, operation ID. Source mutations serialize under a database lock;
the QA-global transaction lock also enforces the single-open-scope limit.
The lock is not held across provider requests. A durable DISPATCHED fence is.

## Ambiguity contract

Provider mutation is dispatched once. DISPATCHED is already fenced before
the network call; UNKNOWN retains that fence. No TTL, repeated absence,
not_found or retry releases it. Only the original trusted provider ACK with
the dispatch key can complete the operation. Clients have no ACK authority.
If that ACK never becomes available, that source remains unavailable for the
current export generation, including when a newer original session returns.
B/C/D ownership and media are not changed. No export-wide recovery occurs.

All room names are permanently unique and tombstoned. At deliberate final
scope shutdown, exact DeleteRoom ACK retires unresolved REMOVE operations,
retaining `originalOutcome: UNKNOWN`; this is NOT a successful removal ACK or
permission to reuse the old room. An UNKNOWN/DISPATCHED FORWARD blocks export
closure because a late forward could recreate that old room. No absence poll
is a substitute. The original rooms are never provider mutation targets of
the shared controller.

## Capacity

One open QA shared scope; four Host observer reservations and at most two
ordinary Viewer reservations, six total. RESERVED, ACTIVE and RETIRING all
count. One actor per scope has one lease bound to its existing authoritative
context generation. Retirement frees capacity only after exact provider ACK
or acknowledged final export deletion. Replacements get a new observer identity.
Four source replicas + six observers = at most ten provider participants in
the shared context. Provider maxParticipants is only a backstop, not authority.
Original-room connections are separate and are not counted as export observers.

## Security / integration boundary

Four new private RLS tables; no direct client/service table grants. The single
new RPC is executable only by service_role/postgres, with fixed empty search
path. No existing grants, policies, QA accounts/expiries or Famo RPCs changed.
Provider ACKs are trusted backend inputs; the temporary test adapter is deleted.
No permanent HTTP entrypoint or background worker is enabled by this primitive.
Future Team integration must retain continuous access revocation and token
admission ownership; this report does not claim a full Team product exists.

## Verification

Local disposable PostgreSQL replay of scoped canonical Famo migrations passed:
8 same-operation prepares / 8 competing dispatches -> one dispatch; aged
unknown fence remains; actual block/QA denial; stale source/slot/generation
rejection; exact ACK permits next epoch; late old completion changes nothing;
12 concurrent same-actor reservations -> one lease; four Hosts plus three
Viewer contenders -> six leases / two Viewers; retiring lease consumes capacity;
client RPC denial / RLS; exact final retirement; unknown forward closure guard.
Four controller tests cover ambiguous removal, DB failure after provider ACK,
source SID change before forward and ambiguous export deletion.

Cloud proof used four owned actual Famo QA broadcasts, current actual access
checks, one isolated export, synthetic control-plane media and one connected
observer. Six observer reservations were established (4 Host + 2 Viewer);
eight concurrent reservations for one actor returned one lease. This is not
a six-observer media-load benchmark or four-device performance acceptance.

The proof deliberately discarded the real A removal ACK at the adapter boundary.
A became QUARANTINED and re-forward was rejected. B/C/D each retained the same
track and gained 60 decoded/presented frames over about 6 seconds with zero
unsubscribe events before cleanup. Observer SID stayed constant; all four
original publishers remained connected until explicit final fixture cleanup.

Post-cleanup Cloud assertions also confirmed duplicate operation ID replay is
read-only/idempotent, stale epoch/export requests are rejected, and a late
terminal report cannot revive the retired generation. No new fixture was used.

Independent final SQL/provider reads: no open proof broadcasts, provider rooms,
open observer leases, pending source operations, admitted fixture members,
active fixture contexts or pending media jobs. Historical CLOSED/RETIRED audit
rows remain intentionally. Temporary function, browser tab, local listeners and
one-run secret removed. QA six-account list and infinity expiries unchanged.

Evidence is external, not runtime source:
`C:/Users/Yousef/.codex/visualizations/2026/09/07/01a07d09-4ad9-7621-a920-dbf2627d7ff5/team-durable-proof`.

## Reproduce scoped tests

Use an isolated loopback PostgreSQL cluster on 127.0.0.1:54337 with a disposable
`broadcast_test` superuser (never a Cloud connection). Set PSQL_PATH to psql.
`node tests/shared-control/database.mjs` creates and drops its own test database.
`node --test tests/shared-control/controller.mjs` needs no provider credentials.
`node --check supabase/functions/_shared/pk-shared-control.mjs` checks syntax.
No new dependencies. Test SQL writes and the seventh test actor are LOCAL ONLY.

## Migration mapping — no blind db push

Local `20260927202837_live_pk_shared_ownership_primitives.sql` was applied as
Cloud `20260927203629`, name `live_pk_shared_ownership_primitives`.
Local SHA256: `3ec405901da3c847e4e34285cbb1924757130c9bca7e16f9d7a2e756b8729add`.
Cloud ledger SHA256: `d01f1ede8ce3cc7d657e45772cb30b890f5d542e2326a393797b5f6ea0ccd90d`.
Comparison confirms only two trailing newlines differ; executable SQL matches.
Do not reapply or rename. Existing canonical historical version-mapping warning
remains in force; reconcile history before any future automated db push.

Decision: durable primitives proven within this bounded scope. Four-Host physical
characterization requires a separate approval. No Team implementation starts here.


## Checkpoint closure — 2026-09-28

Stage 1A only; Stage 2A is CLOSED as INCOMPLETE. FOUR-HOST STAGE 2 REMAINS UNVERIFIED. No Team lifecycle/UI/scoring implementation is authorized by this checkpoint.

Cloud also contains the later diagnostic-only migration 20260927212624 (local 20260927212359_live_pk_three_source_qa_diagnostic.sql). It adds operator-only three-source authority and replaces pk_shared_allowed/pk_shared_control. Its source and tests remain preserved in the previous Phase 1 worktree and evidence; it is deliberately excluded from this Stage 1A commit. Therefore this commit is the accepted primitive baseline, not an exact snapshot of the entire current Cloud schema. The original Stage 1A ledger matches canonical SQL apart from two trailing newlines. Current function bodies must be compared with the later diagnostic ledger, not misreported as identical to Stage 1A.

No blind db push: both historical versions are already applied. Do not reapply, rename or repair Cloud history in this checkpoint.

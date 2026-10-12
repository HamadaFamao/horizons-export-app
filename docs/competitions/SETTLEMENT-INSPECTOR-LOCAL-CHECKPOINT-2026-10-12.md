# FAMO — settlement inspection local checkpoint

2026-10-12. **Read-only Competition inspection implemented; canonical Gift settled_at authority remains OPEN.**

The success-recovery experiments already established their limits. This continuation adds an independent useful component over the accepted Competition schema instead of another clock substitution: it reviews how an original settled-Gift fact would map to one competition, without writing scores or treating the review as permission to settle.

## Implemented component

[settlement-inspector.mjs](../../server/competitions/settlement-inspector.mjs) exports createSettlementInspector({pool,seriesId,source}). Its inspect call accepts only competition_id and settlement_id. The source dependency defaults to an explicit authority-unavailable error before database access. No actual Gift source adapter, HTTP endpoint, RPC, client toggle or browser import was installed.

A future approved source reader must supply the original immutable settled_at and complete unit manifest. The inspector's source DTO is a **proposed internal read interface**, not an accepted replacement for Gift/Security authority. Shape validation cannot prove server provenance, actual successful settlement, immutability, batch completeness or source-feed completeness.

The inspector:

- Makes one read of the supplied source, then detaches its returned data before awaiting a database connection. A missing source fact is unavailable, not a failed or late Gift.
- Uses a read-only repeatable-read PostgreSQL transaction for one consistent Competition snapshot.
- Applies starts_at <= settled_at < ends_at in PostgreSQL. It preserves microseconds and decimal bigint Gift IDs without JavaScript Date/Number conversion.
- Returns eligible, duplicate, conflict, excluded_gift, excluded_window, scoring_closed or results_frozen for each unit. Existing identity/context conflicts are checked before exclusion, so moving a replay outside the interval cannot hide it.
- Shows quantity that would be eligible as decimal text. It writes no source fact, gift_entries row, final result, cursor, grant or acknowledgement.
- Allows exact existing duplicates to be recognized after freeze, while blocking new in-period attribution in that frozen snapshot.

## Local evidence

**29/29 Node test entries passed:** 14 inspector behavioral cases plus their parent, and 13 existing repository regression cases plus their parent. Combined duration: 29161.4435 ms. [Test output](evidence/settlement-inspector-2026-10-12/test-output.txt), [observations](evidence/settlement-inspector-2026-10-12/observations.json), [validation](evidence/settlement-inspector-2026-10-12/validation-summary.json). Explicit Node ESLint rules reported zero errors/warnings.

| Focused evidence | Result |
|---|---|
| Exact start, end minus 1 microsecond, exact end and offset-equivalent instants | Half-open decisions correct; original microseconds retained |
| Gift ID 9223372036854775806 | Retained exactly as text, beyond JavaScript safe integer range |
| Synthetic quantity 10 + 5 | Eligible preview 15; zero score or reward writes |
| Missing provider/source failure/missing fact | Unavailable or error, with no clock fallback or false exclusion |
| Caller timestamp, units or trusted flag | Extra request fields rejected before provider access; this is shape checking, not an Auth proof |
| Quantity/time/sender/receiver/Gift changed on an existing unit ID | Conflict reported; saved entry unchanged |
| Invalid date, seven-digit fractional precision, Date object, numeric unsafe Gift ID, empty manifest | Rejected without inventing or rounding canonical time |
| Synthetic delayed delivery while settlement_pending | Original in-period time remains eligible in the fixture; no consumer-time cutoff |
| Draft/scheduled/active/settlement_pending/settled/archived/cancelled | Decisions follow the unchanged foundation lifecycle |
| Source mutation during connection acquisition | Review retains its detached original values |
| Result freeze between the two DB reads | First read is a consistent earlier snapshot; next inspection blocks new attribution and still recognizes duplicates |
| Existing repository regression | Draft editing, pool rotation, reward configuration, private-role denial, Top 50/winners and own-rank behavior passed |

The lifecycle states are explicit owner fixtures in a disposable local cluster. They do not simulate approved Staff permission or provide a Publish path. No Gift acceptance, real canonical provider, actual delayed production delivery or authoritative finalization was tested.

## Important write boundary

Every successful response is labelled review_only. A review may become stale immediately after its snapshot. A future writer must re-read original source facts, recheck the existing entry, lock/recheck the competition, preserve atomic batch insertion and verify freeze state inside its own approved write transaction. It must not trust this report as authorization or as a reusable acceptance certificate.

Likewise, eligible_quantity is only a preview of supplied facts. It neither proves that all in-period Gifts have arrived nor authorizes freezing rankings. No pending-Gift drain, cutoff grace, changed timestamp or mutable replay was introduced.

## Gift/Security dependency

The read-only PostgreSQL/Supabase documentation/source review in this turn identified no new completion primitive to close the previously measured gap. Native PostgreSQL commit-record time is still distinct from later completion steps; the prior measured evidence remains in [the WAL checkpoint](WAL-SETTLEMENT-ALTERNATIVE-2026-10-12.md). [PostgreSQL transaction source](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/access/transam/xact.c). No extension, provider service, new success definition or production setting was selected.

The exact protected changes remain in [the success-acceptance packet](SUCCESS-ACCEPTANCE-LOCAL-CHECKPOINT-2026-10-12.md#changes-described-before-any-protected-implementation): full source-unit capture in the seven Gift settlement overloads, correct outcome validation and stable replay through the private request dispatchers, and a proven original successful-completion timestamp. Those changes were not implemented. This inspector intentionally supplies none of that missing authority.

## Scope and checkpoint

Only a new internal Competition module, its tests and documentation/evidence changed. The accepted foundation SQL, current repository implementation, Gift/Security functions, application routes, Staff permissions, VIP/reward adapters and dependency files are unchanged. No Cloud metadata read/mutation, production call, deployment, push or real economy action occurred. Public documentation searches were read-only. No browser/build rerun was needed for this server-only addition.

- Parent: 70e3cd2d57a069634cadb65510ebe0533c1ff2e5.
- Branch: codex/weekly-gift-continuation.
- Local tag: codex/competition-settlement-inspector-local-20261012.
- [Exact files and hashes](evidence/settlement-inspector-2026-10-12/checkpoint-files.json).

`COMPETITION SETTLEMENT INSPECTOR = LOCAL READ-ONLY READY`

`CANONICAL SUCCESSFUL SETTLEMENT AUTHORITY = NOT IMPLEMENTED / NOT CLOSED`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

# Team PK Stage C — inert scoring contract, 2026-09-28

Base: `7bba76adf873a366b66572b4b7ff8cac896a7327`. Stage C adds private
competitive projection only. Team PK still stops at `media_pending`.
**FOUR-HOST STAGE 2 REMAINS UNVERIFIED.** PK 1v1 Gate 2 remains CONDITIONAL;
public PK remains blocked. No Team media, Arena, final/result/rematch UI or
activation authority is introduced.

## Authority and transaction contract

`live_pk_team_battles` has one immutable battle identity/revision, activation
roster/config revision, canonical four distinct actors/original broadcasts,
two slots per side, authoritative window and terminal snapshot. Creation
requires an already authoritative Team `battle` session, exact accepted roster,
reservations, Public Host-only eligibility and fresh pairwise authorization.
The existing session CHECK still forbids that Team state. No command, RPC,
grant or activation function bypasses it. No Cloud Battle was constructed.

Frozen competitive identity excludes provider SID, observer/export generation
and other transport fields. Reconnect cannot reset scores or change historical
recipient team ownership. Changed roster/config cannot receive new attribution.

`live_pk_team_gifts` is a projection, not a second financial ledger. Its global
`sent_gift_id` primary key permits at most one Team attribution; a composite
foreign key binds PK and battle identity. Actual recipient, original broadcast,
side and Coins come from the settled record/current frozen contract. No client
side, score, timestamp or battle-revision override is accepted.

The existing sent-Gift trigger dispatches 1v1 vs Team vs no score explicitly.
The former 1v1 ingress body is copied exactly into a sealed helper; existing
1v1 scoring/finalizer semantics and public RPC ACL remain unchanged.
Team attribution is trigger-only: no retroactive repair call can classify an
old Gift using a later clock. `accepted_at = clock_timestamp()` under the PK
session/contract locks inside the settlement transaction:
`starts_at <= accepted_at < ends_at`. This is not literal COMMIT time. Each
quantity unit has its own financial Gift identity and cutoff classification.
Final 10 still uses one Coin = one point. Financial rollback also rolls back
projection, commission and durable request receipt.

Future Team-targeted ingress requires independently authorized access to all
four originals and real admitted source membership; recipient is an actual
frozen Host. It delegates all money/blocks/catalog/VIP/self checks to the
unchanged settlement. A legal ordinary Broadcast Gift can score its actual
recipient without granting access to the other originals. Membership/team
status never grants gifting or media access.

Private reads derive side totals, each Host's receipts, ranked per-Host and
per-Team supporters (contribution descending, actor UUID tie-break), and ten
recent actual Gift IDs. A side's first ranked supporter is its deterministic
Top Supporter. No duplicate financial rows are created for presentation.
The sealed finalizer checks battle identity/revision, takes the shared ordering
lock then session/contract locks, and stores an immutable result snapshot.
Cancellation terminalizes the projection and preserves financial/history rows.
The future product activation/terminal lifecycle remains a later approval.

## Verification and evidence boundary

Disposable local PostgreSQL executes real installed settlement, ingress,
wallet and agency functions captured without user rows or credentials in
`tests/team-scoring/financial-baseline.sql`. Minimal schema dependencies and
dummy identities are explicit in `schema-fixture.sql`; unrelated Room ingress
fails closed and is not claimed as a Room regression. The harness loads the
accepted presence/PK migrations and the new migration.

Tests cover reachable media_pending containment, both recipient sides,
opponent/teammate Gifts, self denial, malicious payload keys, quantity, durable
replay after COMMIT, concurrent same request, projection uniqueness, financial
and commission totals, audit rollback, source SID change, frozen roster/config,
stale battle identity, block/access separation, sealed role permissions,
cancellation, ordinary Classic Gifts and ordinary 1v1 scoring/result.

Exact microsecond boundary tests replace the clock only in a disposable local
copy of the score helper. No synthetic clock/counter or activation enters Cloud.
A separate real-clock two-unit transaction crosses the end while holding the
ordering lock: only the pre-cutoff unit scores, both settle once, and concurrent
finalization waits then includes the correct score. HTTP/pre-media security
regressions and Node syntax checks passed. No physical/media matrix was repeated.

Cloud migration `20260928125843` maps to local
`20260928124459_live_pk_team_scoring_contract.sql`, SHA-256
`b9b01059e5642920fd467f6fe0984bdb1206f7127574adc767c86463336c3b81`.
Ledger SQL matches exactly after LF/outer-whitespace normalization; all eleven
installed function bodies match the migration. Fresh Cloud reads prove zero
Battle contracts/Team attributions, unchanged Team-state CHECK, private RLS,
no anon/authenticated/service-role writes/helper execution, identical public RPC
ACL, and unchanged seven financial function hashes and QA-account-state digest.

Frontend remains the accepted Unified Lobby assets `index-91857fb3.js` /
`index-43865149.css`, verified against their accepted SHA-256 hashes. PK Edge
remains v16; no Edge/frontend deployment. Only the approved inert SQL was applied.
No real Gifts/balance updates, broadcasts, observers, exports, temporary Cloud
functions/secrets or QA changes were made. Test databases were dropped; the
owned local PostgreSQL cluster stopped. Evidence remains outside product source.

## Limits and migration safety

This proves the inert database contract, not Team Battle/media/device acceptance.
Future activation must implement its own freshly authorized media-approved
transition and invoke this contract atomically. Private reads require an
authorized product wrapper before public/UI exposure. Existing privileged-owner
and service infrastructure trust boundaries remain; this does not claim defense
against a compromised database owner/service key.

**NO BLIND db push.** Historical local filenames and Cloud versions differ.
Do not reapply this migration, rename old files or repair history automatically.
See `manifests/migrations.json` and `manifests/MIGRATIONS.md`.

# Team PK D1 — Authoritative Arena Preparation

LOCAL IMPLEMENTATION ONLY. FOUR-HOST STAGE 2 = DEFERRED / UNVERIFIED.

## Accepted source reconciliation

Started at D0 f7899e846e67635e8444fced6aaa0ac1cf3b524e (after Stage C 53579a3, Unified Lobby 7bba76a, Stage B d54b101, Stage A e05bf13, Stage 1A 26c1860 and Phase 1 521001b). Twenty-one explicit accepted/deployed Friends Beta and shared-registration files, plus one accepted deletion, were copied and hash-compared with the preserved accepted checkout. See manifests/ACCEPTED-DEPLOYED-RECONCILIATION.json. No historical dirty workspace was copied or modified.

Prior accepted Cloud evidence is reused, not a new Cloud verification: famo-live v29, PK v16 and frontend index-5cc65cfc.js. Beta documentation retains the existing legacy Unicode asset HTTP exception. New D1 source is intentionally NOT deployed or claimed byte-identical to that deployed frontend.

## Smallest coherent next slice

An explicit Host-only View Arena preparation action connects the existing media_pending Lobby to an inert four-profile Arena view. It adapts the accepted D0 opposing Team fields, neutral clock and grid-owned divider/VS. It imports no D0 fixture or mock roster. Team sides come from the server's flexible Unified Lobby assignment; A1/A2/B1/B2 are source slots and do not define score ownership. Scores are unavailable (dash), contributions absent and clock Not started; existing duration is displayed without starting a timer.

No new SQL is required. No Ready/countdown, invitations, Random Match or lifecycle semantics were changed. No media-quality, liveness/recovery, Gift/economy or 1v1 code was changed by D1.

## Server boundary

The new authenticated team_arena_read action is OFF by default. Only the server environment TEAM_PK_ARENA_PREPARATION=qa-presentation enables the projection. A client cannot enable it or supply actors, roster, mode, side, revision, score, authority or request identity. Disabled requests do no provider/database work.

When enabled, it reuses Stage B team_probe/provider GetParticipant/team_read and its existing locked QA/access/block/ban/Public/Host-only/active-context revalidation. This is a presentation query with existing Stage B freshness/invalidation side effects; it is not represented as a pure SQL SELECT. It never calls a media mutation, shared registration, token signer or settlement path.

The response requires an exact matching team2v2 media_pending session, four distinct accepted original Hosts/broadcasts, unique slots, authoritative 2+2 team sides, valid current Ready contracts (Ready revision = current session revision minus the established countdown transition), config revision, SID/context binding, fresh source observations, elapsed countdown and unexpired setup. Unified Lobby phase must be ready. Terminal/cancelled/1v1/stale/uncertain state fails closed.

Projection contains only real profile identity, side/slot, revisions, countdown identity, duration and explicit disabled media/inactive scoring/not-started Battle. No provider room, source SID, publication, token, observer or economic authority is exposed. Transport replacement never reassigns roster or scoring identity.

## Frontend freshness and isolation

Presentation validity is at most three seconds, conservatively measured from request start. Visible refresh is every 1.5 seconds. Selection/revision/context changes remount the panel; latest-read generation fencing ignores late success/failure. Hidden navigation/disposal clears the presentation and stops polling; uncertain/expired authority clears profile tiles. Escape/Back return to the existing Live UI without mutation. The PK entry closes preparation before opening Lobby, preventing stacked panels.

Four tiles are profiles, not videos. No second connection, audio attachment, observer reservation or resource publication is created. The original Classic Live continues through its unchanged owner. No Viewer Team admission is introduced. No Ready/Battle/scoring/real Gift/result/rematch action is rendered. The runtime remains QA-authorized in addition to the OFF server flag.

## Local verification

Run node --test tests/team-arena/contract.mjs tests/team-arena/reader.mjs tests/team-arena/presentation.mjs; existing scoped HTTP/controller/Beta tests; node tests/team-assembly/team-pre-media.mjs; local PostgreSQL tests/team-assembly/pre-media-database.mjs, tests/shared-control/database.mjs and tests/team-scoring/database.mjs (PSQL_PATH, disposable loopback cluster 54337).

Coverage includes strict DTO/gate/client-authority denial, four fresh provider observations, latest-response/visibility/revision fencing, escaped real-profile SSR without media controls, Unified Lobby -> assigned 2+2 -> four Ready -> media_pending projection, concurrent reads, outsider denial, SID invalidation, pairwise access loss, TTL and zero media/scoring resources. Existing Stage 1A ownership/quarantine/capacity, Stage B/Unified concurrency and ordinary 1v1/economy suites are retained. Local fixture setup uses actual Lobby assignment, not legacy unassigned Team slots. Safe underlying pk_unavailable is preserved rather than rewritten into an Arena-specific error.

Scoped ESLint/syntax and canonical frontend build are required. Responsive 320/390/desktop CSS rules and grid-relative divider are structurally checked; SSR is not a browser pixel or physical acceptance claim. No devices, Cloud sessions, provider fixtures or actual Gifts are used. External diagnostics/evidence and generated outputs never enter runtime source.

## Deferred and activation boundaries

No Team media, export/observer/token admission, Battle start, scoring/settlement activation, result/rematch or public capability is implemented here. Stage 1A and Stage C contracts remain untouched and inert. Existing eight QA accounts, preferences, infinity expiry, Beta zero enrollment, PK/Music gates are not queried or modified in this task.

Four-Host validation still blocks a Four-Host media-performance PASS and public Team-media release: Note receiving three independent rivals with sustained frame progression; simultaneous audio/resource/thermal health; one source/SID transition preserving other sources. Valid retained evidence and NEXT-RUN-PROCEDURE remain external and unchanged. No physical characterization was reopened.

## Next Cloud approval, separate from media activation

Approval would be required to deploy ONLY the reviewed famo-live-pk arena/http/runtime changes and paired frontend D1 source to getfamo.com, then explicitly enable TEAM_PK_ARENA_PREPARATION=qa-presentation for the existing eight-account QA boundary. No migration or Beta enrollment is needed. Verify disabled/default and QA-only presentation contracts without Team media/Battle/scoring/real Gifts. This task does not approve that deployment or environment change.

NO BLIND db push. Preserved mappings remain local 20260928160000 -> Cloud 20260928170701 and local 20260928184145 -> Cloud 20260928185101. Previously applied migrations must not be reapplied, renamed or history repaired. Future media activation needs its own reviewed stage/authority and deferred physical gate; this projection is not that approval.

## Final local closure

Reconciliation checkpoint: 0583caead4f7ae2db5714985cc08f46c4ffd1ae9. Final scoped tests: 19/19 aggregate contract/reader/SSR/HTTP/controller/Beta checks; Stage B provider-envelope checks PASS; installed Stage B/Unified Lobby + D1 database suite PASS; Stage 1A ownership/capacity + registration suite PASS; Stage C/economy + ordinary 1v1 suite PASS. Scoped frontend and mjs ESLint, TypeScript syntax transform and canonical build PASS. No full Deno typecheck or browser pixel/physical acceptance is claimed.

All disposable test databases were dropped (independent count zero); the exact owned loopback PostgreSQL cluster was stopped. No local HTTP server, Cloud resources or device connections were created in this task. Generated build/test outputs remain ignored; external diagnostic evidence remains preserved. Existing accepted-source whitespace is documented in ACCEPTED-DEPLOYED-RECONCILIATION.json and retained to preserve executable migration/source provenance. New D1 diff check is separate.

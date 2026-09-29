# D2 — local-only authoritative ownership preparation

Base: d136c71ea3b34900eb64d660e5851674ae70d5ea (accepted D1). D1 remains QA deployed on famo-live-pk v18. No Cloud operation or physical instrumentation is performed by D2.

## Boundary

The accepted session remains media_pending. A new preparation intent progresses UNPREPARED -> PREPARED, or INVALIDATED/CANCELLED; uncertain resources require RETIREMENT_REQUIRED. These are reservation-plan states, not a second Team lifecycle or Battle engine. PREPARED means one existing Stage 1A export record, four EMPTY source slots at epoch 1 and four RESERVED Host observer leases. It does not mean a provider room exists, media plays, or observers are admitted.

Only the authoritative initiating Host may prepare/cancel. Accepted roster Hosts may read. The HTTP actor comes from getUser, never request data. The server flag TEAM_PK_MEDIA_PREPARATION must equal qa-preparation; default OFF, and the accepted D1 qa-presentation gate must also remain enabled. Client booleans cannot enable it. Existing QA, Public Host-only stage, pairwise access, Ready/countdown and frozen media_pending contracts are reused. No Viewer admission changes.

Requests contain PK/original broadcast IDs and operation IDs. Prepare also carries expectedRevision/expectedConfigRevision; Cancel carries the server-issued expectedPreparationId. These are match-only preconditions, never authority. The server derives sides, actors, original broadcasts, revisions, countdown, SID and context generations. Provider GetParticipant rechecks each original source and normalizes publication identities; no fixture authorization registry enters product code. A stale action cannot retire another intent. Existing live_pk_commands records request identity and payload conflicts; replay revalidates current state rather than returning cached PREPARED authority.

## Stage 1A reuse and resource ownership

The existing pk_shared_control engine is retained verbatim under a sealed private base. A narrow wrapper restricts D2-linked exports only: new Forward preparation/dispatch and observer activation are blocked. Existing terminal acknowledgements and exact retirement remain usable. Unrelated Stage 1A/1v1 scopes retain their engine behavior. D2 has no CreateRoom/ForwardParticipant/RemoveParticipant/DeleteRoom/token caller.

One transaction acquires existing Team then shared QA locks, locks original authority rows in accepted order, derives the frozen registration contract, registers the exact four sources and reserves four Host observer leases using Stage 1A. Existing single-open-export, four-Host/two-Viewer/six-total capacity and actor/context uniqueness remain authoritative; D2 reserves zero Viewers. Any conflict or failed reservation rolls the entire plan back.

Ownership chain is PK -> frozen roster/config/countdown -> immutable existing export ID/generation -> source slot/epoch/original/Host/SID/publications -> existing observer identity/context generation. No duplicated export/source/observer ownership table or client token/room/source identity is introduced. Preparation DTO exposes only an opaque intent ID, revision/status/preconditions and explicitly disabled media/Battle/scoring.

## Invalidation and cleanup

Read revalidates all frozen bindings, publications, current Famo access, source freshness and existing reservation states. Changed roster/config, SID/context, block/ban/QA access, source end, expired setup or uncertainty fail closed. A linked session-update trigger retires only that D2 plan when the accepted Team lifecycle changes. Provider uncertainty/read failure may invalidate a never-dispatched plan; it does not mutate original Lives.

For a scope with zero operations, EMPTY sources and RESERVED/CLOSED observers, cancellation/invalidation can retire database-only reservations atomically. There is no provider request to acknowledge and no fabricated remove/delete ACK. If any operation or provider-admitted state exists, D2 does not release capacity/fences: RETIREMENT_REQUIRED retains exact resources for the original Stage 1A targeted reconciliation/retirement path. Timeout, repeated absence and lease expiry never clear an UNKNOWN/DISPATCHED fence. An export authoritatively CLOSED through Stage 1A allows the linked intent to become terminal while retaining operation tombstones.

Preparations expire at the existing setup_until deadline; D2 adds no longer setup window. Expired untouched database reservations are not reclaimed by an expiry-only lease shortcut; a targeted read/cancel/reconciliation must run. No broad cleanup or room recreation is introduced. Permanent export names and the existing unique PK/export tombstone mean a cancelled/invalidated pre-publication intent is one-shot: use a fresh assembly, not identity reuse. A changed Host SID invalidates this inert frozen plan; no re-forward is attempted. Actual connected-source replacement remains the accepted Stage 1A epoch/operation mechanism for a separately approved next stage.

## Frontend

The D1 Arena layout/colors/profile grid remain unchanged. D2 adds only server-controlled ownership-plan status and Prepare/Cancel controls. Profiles never become video elements. No audio, room connection, Gifts/scoring/Battle/result/rematch action exists. D1 and D2 readers fence late responses, revisions, visibility and expiry; hidden/disposed selection clears status. Prepare/Cancel failures never preserve a prepared presentation. Escape/Back retain existing Live navigation semantics; leaving the view does not silently cancel a durable plan.

## Local verification and interpretation

Use the existing disposable loopback PostgreSQL on 127.0.0.1:54337 with PSQL_PATH set to the existing portable client. No Cloud credentials or auth sessions are used. Tests create/drop isolated databases in finally blocks.

Commands: node --test tests/team-arena/preparation.mjs tests/team-arena/contract.mjs tests/team-arena/reader.mjs tests/team-arena/presentation.mjs tests/team-assembly/http.mjs tests/shared-control/controller.mjs tests/friends-beta/frontend-http.mjs; D2_ONLY=1 node tests/team-assembly/pre-media-database.mjs; node tests/shared-control/database.mjs; FRIENDS_BETA_TEST=1 node tests/team-scoring/database.mjs. For Windows environment syntax use PowerShell environment variables. Canonical build: node node_modules/vite/bin/vite.js build. The inherited npm build script optional missing generator/POSIX true is nonportable and was not changed.

Local provider responses are explicitly simulated test dependencies, not physical evidence or live Cloud projection. Database fixtures cover concurrent idempotency, stale action/revision/context/SID/publication rejection, roster/config/access invalidation, rollback/capacity conflict, sealed permissions, unknown-fence retention and targeted cleanup. Stage 1A concurrency/quarantine/capacity, installed Stage C/economy/1v1 and Friends Beta isolation remain required. No full Deno typecheck or browser/device performance acceptance is claimed.

## Migration and next approval

New local migration: 20260929002512_live_pk_team_media_preparation.sql. Cloud mapping: NOT APPLIED. Existing mappings remain 20260928160000 -> 20260928170701 and 20260928184145 -> 20260928185101. NO BLIND db push; do not rename/reapply/repair historical migrations. Any later Cloud approval must explicitly authorize this one migration, paired famo-live-pk backend/frontend and the OFF-by-default D2 preparation flag within existing QA. It must not enable provider forwarding, tokens, Viewer Team admission, Battle or scoring.

D1 ARENA PREPARATION = QA DEPLOYED
FOUR-HOST STAGE 2 = DEFERRED / UNVERIFIED
D2 = LOCAL ONLY

The prior missing positive deployed D1 projection remains a residual QA item. Four-Host sustained media/frame/audio/resource/thermal and SID-transition evidence remains deferred. D2 grants no physical performance PASS or public release authority. STOP before Cloud deployment or D3.

## Final local checkpoint verification

PASS: 25/25 scoped HTTP/controller/freshness/SSR tests, scoped ESLint, runtime TypeScript syntax transform, canonical Vite/PWA build and diff check. Installed local database proof passed complete D2 binding/access/invalidation/unknown-fence/cleanup cases; the final request-ledger and exact-cancel guard changes passed a separate focused installed D2 replay/rollback/fencing run. Stage 1A installed ownership/capacity/concurrency suite passed with D2 present. Installed Stage C/economy/ordinary 1v1 and 71 Friends Beta checks passed. The time-sensitive result-race fixture initially missed its cutoff under parallel tooling load; serial rerun passed without changing any financial or timing formula/test window. An earlier expensive test-only provider emulation exceeded the preserved 5-second freshness guard; it was replaced by a lightweight test dependency, not a longer guard. The source-end fixture was corrected to satisfy the existing ended_at constraint.

Independent disposable database count: zero. The exact loopback PostgreSQL cluster was stopped and pg_ctl independently reported no server running. No device/browser/HTTP server/provider/Cloud fixtures, migrations, deployment, flags, QA changes or remote push were created/performed. Historical dirty source/evidence was not modified. Build/test outputs are ignored and remain outside product runtime; no external diagnostic/evidence/credential files enter the checkpoint.

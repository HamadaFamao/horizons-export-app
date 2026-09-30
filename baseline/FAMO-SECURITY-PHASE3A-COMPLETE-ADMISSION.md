# Security Phase 3A — complete Voice Room PIN and admission correction

Status: **LOCAL CANDIDATE READY FOR CLOUD APPROVAL**. Cloud remains unchanged and vulnerable to the previously documented read contract until an approved coordinated rollout. No production PIN, room data, participant, token, Gift or wallet operation was read or exercised. This is not physical/media acceptance.

Branch: `codex/security-phase3a`. Accepted base: `e1cfbe554a8294ee56e744fa2a7b5c01b8f61450` (Security Phase 2). The historical dirty checkout was not edited. The earlier blocked draft and its reproduction remain under `tests/security-phase3a`, outside the deployment directory, and must never be deployed.

## Candidate and authority

New migration: `20260929235355_security_phase3a_complete_voice_room_admission.sql`.

SHA-256: `a93af4e418303e33fc31d75489349ec21d2dcf8992a7207c3566496030a66332`.

**Cloud mapping: NOT APPLIED. NO BLIND `db push`.** Historical migrations are unchanged. Apply only this new candidate after a fresh exact predecessor check and separate deployment approval. The migration is transactional, refuses drift and refuses reapplication. The guarded metadata contains no production rows or PIN values. Both base and extended Cloud metadata were re-read and matched during final reconciliation.

The base guard covers 84 function definitions/owners/ACLs, 17 relation authority snapshots, 12 triggers, 31 foreign keys and dependent views. The extended guard additionally covers 46 function entries (some overlap the base), room constraints and rank views, the private lock-request ledger authority, and installed Realtime helper/type contracts. See the two machine-readable predecessor manifests and their snapshot SQL in `tests/security-phase3a-complete`.

| Boundary | Local correction |
|---|---|
| Stored room secrets | Revoke table-wide client SELECT; grant only explicit safe columns. `lock_pin`, `pin_hash`, and arbitrary `metadata` remain unreadable to anon/authenticated, including owner/mod clients. Existing row policies remain in force. |
| Discovery/hydration | New `voice_rooms_public` security-invoker/security-barrier view exposes only the 23 specified safe fields. Wildcard is safe on this view; wildcard on the original table is intentionally denied. |
| Admission | Successful authoritative `join_live_room` stamps server-owned nullable `admitted_at`; legacy rows receive no backfill. Public discovery is not admission. |
| Participant writes | No ordinary INSERT/DELETE or authority-field UPDATE. Only bounded heartbeat/leave columns remain updateable; invoker trigger prevents identity changes, marker forgery and resurrection. |
| Protected access | `room_admission_access` and `can_access_live_room` require current server admission or existing owner authority, current room eligibility and absence of active bans. Broad `room_voice_access` is deliberately unchanged for unrelated consumers. |
| Media ordering | Both local page implementations await matching actor/room admission before requesting Voice Room media. Late token/connection attempts are fenced when the effect is retired. Edge uses the strict helper; JWT equality, Family exclusion and token grants are unchanged. |
| Leave/removal | Leave/kick/ban clears the admission marker. Heartbeat and unban cannot revive it. Join serializes on the room before stamping current admission. |
| PK score | Strict admission gates the existing score RPC. JSON response shape and scoring definitions are unchanged. |

## Safe read and PIN-management contracts

Safe fields: `id`, `owner_user_id`, `title`, `avatar_url`, `is_locked`, `max_mics`, `is_active`, `created_at`, `updated_at`, `mic_mode`, `gift_counters_reset_at`, `public_room_id`, `background_url`, `welcome_message`, `chat_locked`, `lock_expires_at`, `room_level`, `chat_disabled`, `topic`, `description`, `category`, `status`, `visibility`.

The view inherits the caller's existing underlying RLS. It does not make hidden/private rooms public. Explicit safe direct reads remain supported for Home/discovery/sharing and existing rank views. Admin room chat mutation now returns only `id,chat_disabled`; its authority is unchanged. Existing admin JSON readers already strip secret fields and are preserved. Main room Realtime hydration additionally allowlists the same fields.

Participant path: discover → submit candidate PIN to `join_live_room` → server result → admitted context → media. There is no client stored-PIN fetch, fallback fetch, comparison or verifier. Reconnect may resume only after strict server admission plus a successful heartbeat; otherwise it joins authoritatively again. Server PIN errors open the PIN dialog; bans/unavailability are not disguised as PIN errors.

Owner/mod management shows PIN enabled/disabled and a new PIN input, with existing authorized set/change/disable controls. It cannot retrieve or prefill an old PIN. A freshly entered value is ephemeral UI input only. Existing `set_room_lock_secure` body and ACL remain byte-identical. PIN bypass remains the original owner or exact active `mod` role; no new bypass for other labels. Existing hidden-room eligibility and staff rules remain unchanged.

Lock expiry is unchanged: join checks the lock only when `is_locked` and `lock_expires_at > now()`. Expired/null expiry follows the existing server behavior. Existing free/paid lock mutation contracts, prices, request idempotency, duration and renewal semantics are not rewritten.

## Storage review: immediate closure vs separate hardening

`lock_pin` is the currently authoritative recoverable value used by join and lock management. `pin_hash` is a legacy unsalted SHA-256 value associated with the older creation path, not the current admission verifier. It previously had client mutation exposure; the existing lock guard now also covers that column. Neither value is client-readable in the candidate.

The private lock-request ledger stores a PIN digest for idempotency; its postgres-only ACL/RLS is preserved and tested inaccessible to ordinary clients. No real ledger values were read.

A storage-format migration is **deferred**, not represented as completed security hardening. Replacing only join's comparison would leave setters, legacy creation, expiry/unlock and paid-request replay inconsistent. A coherent conversion needs a reviewed salted, slow verifier strategy for low-entropy PINs, transactional conversion of existing rooms, setter/replay coordination, and rollback treatment. This task preserves the economic setter exactly and establishes database-enforced secret confidentiality now. Plaintext at rest and online guessing/rate limiting are not solved or claimed solved by this candidate. Security here does not depend on frontend obscurity.

## Realtime and direct API boundary

Local tests execute the installed Cloud `realtime.apply_rls` and `subscription_check_filters` definitions, not a fabricated payload sanitizer alone. INSERT/UPDATE/DELETE current/old records and column metadata exclude fields lacking SELECT privilege. New subscriptions cannot filter or explicitly select secret fields. Direct SQL tests under API roles cover wildcard reads, explicit columns, predicates, row JSON and RETURNING; they exercise the database authorization that PostgREST uses.

No local PostgREST or network Realtime server was launched; no Cloud websocket, subscription row or real token was used. Thus these are SQL-authority and installed-function proofs, not end-to-end HTTP or physical-media acceptance. Pre-existing subscriptions validated under old privileges must be disconnected/re-established at rollout; repeated permission checks on future payloads alone are not a retroactive guarantee against an old secret-field filter. The rollout must not leave such subscriptions operating.

## Admission state and eventual rollout

1. Before rollout, re-read both exact manifests; stop on drift. Inventory active affected Voice Room sessions and their provider identities under separately approved operations. Do not grandfather participants.
2. Use a bounded Voice Room maintenance/re-entry window to stop old clients from joining/rejoining. Quiesce existing Voice Room media and old Realtime subscriptions in a targeted manner. Previously issued provider tokens/connections are not revoked by a SQL helper change; their maximum lifetime and retirement must be accounted for before declaring enforcement complete. Never delete unrelated provider rooms/project resources.
3. Apply this migration explicitly, then deploy the paired strict Edge token check and frontend safe reader/admission ordering. These are one operational rollout unit. Do not roll out the frontend alone against the missing safe view/helper. Old frontends selecting room `*` will fail closed until refreshed.
4. Force affected clients through reload/re-entry after old subscriptions/media are retired. A legacy non-owner row has `admitted_at=NULL` and cannot heartbeat into trust. Locked participants must supply the current PIN again; unlocked participants may join normally. Owner authority remains distinct from presence. Exact active moderators retain their existing bypass only where room eligibility already permits it.
5. PINs exposed under the old read contract cannot be made secret retroactively. Authorized owners should choose new PINs through the normal new-input management UI before sensitive rooms reopen. There is no automatic PIN rotation or secret retrieval in this candidate.
6. Verify direct API/Realtime payloads and owned test-session admission/token/re-entry under a separately approved bounded acceptance plan. Prefer a forward correction over restoring broad secret reads or grandfathering old rows on rollback.

State transitions: absent/legacy/left → successful server join → admitted; admitted → heartbeat → admitted; admitted → leave/removal/ban → no admission; unban alone → no admission; current owner → eligible owner authority subject to bans/room state. A PIN change preserves existing admitted-session semantics; it does not invent a new mass-eviction rule.

## Verification and evidence limits

- **243 database checks PASS** against disposable PostgreSQL 17, exact guarded definitions and synthetic UUIDs/PINs only. Includes secret reads, safe discovery, owner/mod change/disable, wrong/no/correct PIN, expired locks, marker forgery, heartbeat/leave/reconnect, bans, replay and eight concurrent joins; drift/reapply guards; installed Realtime behavior; protected PK shape; unchanged preserved definitions/ACLs and Phase 3B relation snapshots.
- **38 consumer/Edge checks PASS**: actual helper/page-function execution under mocks, matching admission-context gating, late token/connection retirement, safe hydration, no stored-PIN UI dependency, transpiled Edge authorization/grants. No real provider SDK/network/token operation. Edge TypeScript syntax is transpiled by esbuild; this is not a full Deno typecheck.
- Scoped frontend ESLint PASS; canonical `node baseline/build.mjs` PASS (existing large-chunk advisory); `git diff --check` PASS.
- The reviewed Gift recipient-credit functions and `next_profile_id()` are exact guarded predecessors and tested unchanged. Private/public room policy, bilateral social-block policy, lock economy, mic earnings, Legacy PK score calculation, Team Live/Team PK and Classic Live are not redesigned.
- Database test fixture JSON preserves historical function-body bytes and contains schema/definitions plus synthetic local rows, not a production data dump. Raw logs, screenshots, credentials, sessions and external evidence are excluded from source.

## Phase 3B readiness and explicit terminal status

Phase 3B can use the strict server admission helper as a foundation after this coordinated rollout. It is **not implemented or proven end-to-end**: `live_room_mic_sessions`, `live_room_pk_sessions`, `live_room_pk_participants` definitions/ACLs/policies remain exact. Their own write paths, required service access and existing-session behavior still require separate review and approval. Existing issued provider tokens are not retroactively invalidated by this phase.

STORED PIN EXPOSURE = CLOSED LOCALLY

PIN VERIFICATION = SERVER AUTHORITATIVE

DIRECT PARTICIPANT FORGERY = CLOSED LOCALLY

MEDIA TOKEN = ADMISSION-GATED LOCALLY

ROOM DISCOVERY ≠ ROOM ADMISSION

OWNER/MOD PIN MANAGEMENT = PRESERVED WITHOUT PIN RETRIEVAL

PRIVATE ROOM SEMANTICS = UNCHANGED

BILATERAL BLOCK POLICY = NOT CHANGED

LEGACY VOICE PK = PRESERVED

TEAM LIVE / TEAM PK = UNCHANGED

ECONOMY DEFINITIONS = UNCHANGED

SECURITY PHASE 3A = LOCAL CANDIDATE READY FOR CLOUD APPROVAL

SECURITY PHASE 3B = NOT STARTED

GIFT RUNTIME R1 = NOT STARTED

Final file hashes, verification summary and disposable-resource cleanup are recorded in `SECURITY-PHASE3A-COMPLETE-MANIFEST.json`. No push, Cloud migration, frontend/Edge deployment or production data mutation is part of this checkpoint.

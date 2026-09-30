> HISTORICAL BLOCKED DRAFT — preserved as evidence. Superseded by [the complete local candidate](FAMO-SECURITY-PHASE3A-COMPLETE-ADMISSION.md). Statements below describe the earlier investigation, not the final checkpoint. Never deploy tests/security-phase3a/proposed-admission.json.

# Security Phase 3A — trusted Voice Room admission

**Status: BLOCKED — REVIEW REQUIRED. Not a Cloud-ready migration.**

Local branch: `codex/security-phase3a`. Accepted base: `e1cfbe554a8294ee56e744fa2a7b5c01b8f61450` (Security Phase 2). No success commit/tag, push, Cloud mutation, deployment, production join, PIN read/test, token request, Gift, or user-data modification was performed. The historical dirty workspace was not edited.

## Critical additional finding

Membership forgery and the weak protected-read predicate are independently addressed by the draft, but **PIN secrecy is not currently an authority boundary**. Fresh Cloud metadata confirms `authenticated` has table-wide SELECT on `public.live_rooms`, without a column restriction on `lock_pin` or `pin_hash`. The existing public active-room discovery policies allow the row to be read before admission. No real PIN or production row was retrieved during this investigation.

Current `LiveRoomPage.jsx` explicitly selects `*, lock_pin`, fetches `lock_pin` again for locked rooms, and the PIN modal reads and compares that stored value in the client before calling `join_live_room`. `RoomModals.jsx` also uses `room.lock_pin` for existing-PIN prefill/update. This is a current read/UX contract, not a newly introduced leak from the draft admission marker.

The disposable PostgreSQL reproduction, after applying the draft, proves:

1. A synthetic ordinary actor has no trusted room admission.
2. The actor can SELECT the synthetic locked room's stored PIN through normal `authenticated` privileges.
3. The actor submits that value to `join_live_room` and obtains trusted admission.
4. The actor can then retrieve the protected PK score.

Consequently, **151 passing scoped checks do not constitute a security PASS**. The suite finishes `BLOCKED_PIN_DISCLOSURE`, with one independently demonstrated remaining security blocker. We cannot truthfully state `PIN BYPASS = CLOSED LOCALLY` or mark Phase 3B ready.

The SQL draft is preserved as `tests/security-phase3a/proposed-admission.json`, deliberately outside `supabase/migrations`. It must not be deployed. Source edits remain uncommitted for review.

## Minimum remaining correction to review

The missing boundary is the Voice Room secret-read contract, not a new private-room policy. A complete correction must exclude stored PIN and PIN-derived fields from ordinary room reads, make ordinary clients submit the entered PIN only to the authoritative join RPC, and preserve nonsecret discovery using explicit safe projections. Table-wide SELECT cannot coexist with selective column revocation: the table grant must be removed and safe columns granted, or an equivalently strict reviewed projection must replace the current read boundary.

Before implementation, reconcile wildcard/RETURNING/realtime consumers and the existing owner/mod lock-management UI. The owner/mod UI currently expects an existing stored PIN to be populated; replacing that with explicit PIN entry/reset needs a clear reviewed contract rather than silently breaking it. Audit every definer function, view, row-JSON response and realtime path that can expose the room row. Current inspected admin-directory/manage RPCs already explicitly strip PIN fields; `get_shared_content` and `get_user_active_room` use safe explicit fields. No inspected view definition includes these secret columns, but the full corrected read/realtime contract still requires tests.

Do not change the lock purchase/settlement function, PIN lifetime, room visibility, bilateral blocks, Gift economy, or Phase 3B tables to solve this issue. This report stops at the exact blocker rather than presenting a partial boundary as ready.

## Admission lifecycle and state model

| State | Current meaning | Draft treatment |
|---|---|---|
| DISCOVERABLE | Active public room metadata can be found; owner/management have existing hidden-room visibility | Remains independent of admission; current secret-column exposure is the blocker |
| ELIGIBLE TO ATTEMPT ENTRY | `room_can_enter`: authenticated, active status, public OR owner OR existing room-management staff; room bans further restrict entry | Same visibility rule; no private invite or bilateral block invented |
| ADMITTED | Successful server join after existing PIN/ban rules | New nullable, nonsecret, server-authored `admitted_at` on existing participant row |
| CURRENTLY PRESENT | Current admitted participant, `left_at IS NULL`, current eligibility and no effective ban | Heartbeat refreshes liveness only; cannot manufacture admission |
| LEFT / REMOVED | Explicit leave/kick/ban/stale-cleanup retires membership | Trigger clears marker; direct reset/heartbeat cannot restore it; fresh join required |

`hidden` is the installed nonpublic visibility value; `private` is a product description, not a valid enum value. `archived`/`draft` are inactive statuses; the tests use actual installed constraints.

The draft does not backfill or grandfather historical participant rows: their provenance cannot be trusted. A future deployment therefore requires an explicit re-entry rollout plan. The owner is authorized through current original room ownership (subject to room/ban rules), not through a forgeable membership row. Owner authorization and owner presence are distinct: leaving retires the row but does not remove ownership.

No extra presence TTL is invented. Existing stale-cleanup behavior marks `left_at`, and the draft clears admission on that event. No stored PIN, PIN digest, token or new admission ledger is added.

## Authority matrix

| Actor / room | Attempt / join | Draft protected reads and token eligibility |
|---|---|---|
| Ordinary public unlocked | Normal join | Only after verified current admission |
| Ordinary public locked, absent/wrong PIN | Server rejects | Denied until admission; existing readable PIN defeats secrecy as above |
| Ordinary public locked, correct PIN | Server accepts | Allowed while current and eligible |
| Existing current admitted actor reconnect | Strict predicate then heartbeat | Marker persists; no PIN is retained by the new resume mechanism |
| Left/removed/stale actor | Fresh verified join required | Denied; no direct reset |
| Owner | Existing PIN bypass preserved | Ownership predicate retained even without a participant row |
| Exact active `mod` role | Existing PIN bypass in join preserved | Must still satisfy existing visibility/room authority |
| `admin` role label | Not an invented PIN bypass | No additional entry authority inferred |
| Nonpublic outsider or moderator alone | Existing `room_can_enter` denies | No private invitation entitlement added |
| Existing management staff | Existing nonpublic entry eligibility retained | Normal applicable join/PIN rules, then current admission |
| Effective room ban / legacy participant ban | Denied | Denied; removing ban does not resurrect old admission |
| Expired lock | Existing server condition no longer requires PIN | Normal verified join still required |
| Anonymous / inactive room | Denied | Denied |

Existing PIN condition remains `is_locked AND lock_expires_at > now()`. Expired or null-expiry locks do not gain new semantics. Local SQL tests preserve this. The current frontend's early `is_locked` modal branch is not a substitute for this server rule; completion must verify expiry UI as part of the paired client correction.

## Draft implementation retained

- Restrict participant writes: no ordinary INSERT/DELETE or authority-field UPDATE; only narrow `last_seen_at` / `left_at` UPDATE grants remain.
- An invoker trigger checks the actual executing role, denies identity/marker/ban-field manipulation and nonnull-to-null `left_at`, clamps client timestamps and clears admission on retirement.
- Existing owner/mod removal is allowed only to leave another participant; it cannot reset or refresh that actor into membership.
- `join_live_room` serializes on the room, retains existing PIN/role/ban decisions, and alone stamps successful admission. A ban trigger revokes the affected actor's marker. No unrelated resource cleanup occurs.
- Heartbeat aliases no longer UPSERT or revive a participant. Leave variants retire the marker, including the no-argument presence leave path. Scoped legacy kick/ban/unban functions retain actor checks with a fixed search path.
- `famo_private.voice_room_admitted` / `public.room_admission_access` clearly name the strict boundary. `can_access_live_room` and protected PK score use it.
- `get_live_room_pk_score` keeps the exact response `{success, pk_session_id, score_a, score_b}` and existing score values/lifecycle.

`room_voice_access` remains unchanged because games, Gifts, sharing and legacy Voice PK have broader dependencies. It means broad eligibility, not proof of admission. `dependency-map.json` lists installed callers and fingerprints; no caller outside the necessary protected-read/token boundary was silently changed. Legacy broad helpers must not be reused as Phase 3B authority.

## Paired frontend and LiveKit decision

The current source starts media before join completion. The local draft gates `startVoice` in both Voice Room page consumers on a successful room-specific admission. The primary page also attempts strict server-authorized resume before requesting a fresh PIN. The Edge change is exactly one RPC-name replacement: `room_voice_access` to `room_admission_access`; existing JWT actor equality, Family exclusion, grant construction and secrets remain unchanged.

This paired source change is required for a future complete correction: merely fixing PK reads leaves the weaker token gate available. It has NOT been deployed or exercised against real media. It authorizes new token issuance, not retroactive revocation of already issued tokens/connections; do not infer a full provider eviction mechanism from this draft. No frontend build or physical media acceptance is claimed for this incomplete candidate.

## Guard and verification evidence

The draft's predecessor manifest is a fresh read-only Cloud metadata snapshot reconciled again at task end: 84 exact function definitions/owners/ACLs, 17 relation/column/ACL/RLS definitions, policies, 12 triggers, 31 FKs, dependent views and directly detected dependencies. The final fresh comparison was exact. No secret values or user rows were exported.

Migration draft uses a five-second lock timeout, locks the affected entry relations, and fails closed on predecessor drift or repeat application. Tests verify grant, policy, trigger, function and added-dependency drift rejection. The suite also covers public/locked/hidden rooms, owner/mod/staff distinctions, bad/correct PIN, direct INSERT/DELETE and authority UPDATE rejection, stale/left reset rejection, heartbeat, repeated and eight concurrent correct-PIN joins, owner removal, bans/unban, cleanup and score shape.

Result: **151 scoped checks pass; one additional security bypass is reproduced. Overall BLOCKED.** No end-to-end UI/Edge, PostgREST/realtime, timing-sensitive join-versus-ban concurrency, or production admission acceptance is claimed. The disposable fixture reproduces exact guarded predecessor metadata; unrelated support tables are synthetic/minimal, not a whole production database.

All non-target guarded function bodies/ACLs remain exact, including:

| Function | Accepted SHA-256 |
|---|---|
| `send_gift_secure(bigint,uuid,uuid)` | `1db40d557931a4ee1d4c25cbb1249d0b1a7c51560906bb42d6b9751f2e94add9` |
| `use_bag_gift(uuid,bigint,uuid,uuid)` | `1d6f99454f4812caf67df8cb527fee766fb08f9df405481943f30ed28b3382ab` |
| `next_profile_id()` | `fc301ccd067f2787f3bf62f348dfaf880accf2c165375d62ebc309f7c692e923` |

Phase 1/2 relation protections, views and FKs pass unchanged checks. Phase 3B tables have not been protected or otherwise modified. Draft SHA-256: `f4bb1d8324d762258db799abc845f57661060ea762b6a275ff79acbf0d1ceed5`.

Run the retained suite only against a disposable loopback PostgreSQL 17 instance on port 54339, setting `PSQL_PATH` to the local executable and running `node tests/security-phase3a/database.mjs`. It creates/drops its own synthetic database, applies the proposal only there, and explicitly reports the blocker. `fixture.sql` and `predecessors.json` contain schema/definitions and synthetic identifiers, not production user data. They must be loaded as files to preserve predecessor function line endings exactly.

## Repair and deployment boundary

No Cloud version mapping exists for this draft. **NO BLIND db push.** No historical migration changes or repairs are part of this work. Do not deploy the partial SQL or paired client/Edge changes independently.

There is nothing to roll back in Cloud. For a future approved complete release: fail closed, deploy the corrected secret-read/admission contract with coordinated client and Edge changes, require historical-row re-entry, and prefer a forward repair that retains write fencing. Reverting to broad participant INSERT/UPDATE or restoring weaker token/score checks is not a safe emergency rollback. Existing sessions and deployment ordering need explicit verification before Cloud approval.

## Terminal status

- PIN BYPASS = NOT CLOSED; stored-PIN disclosure independently demonstrated locally.
- DIRECT PARTICIPANT FORGERY = CLOSED IN THE LOCAL DRAFT; not deployed.
- ROOM DISCOVERY != ROOM ADMISSION.
- PRIVATE ROOM SEMANTICS = UNCHANGED (`hidden` in installed schema).
- BILATERAL BLOCK POLICY = NOT CHANGED; separate later Product/Security decision.
- LEGACY VOICE PK = score contract preserved locally; no production change.
- TEAM LIVE / TEAM PK = UNCHANGED.
- ECONOMY DEFINITIONS = UNCHANGED.
- COUNTERS = DEFERRED.
- SECURITY PHASE 3A = BLOCKED — REVIEW REQUIRED.
- SECURITY PHASE 3B = NOT STARTED / not yet ready for safe admission-only protection.
- GIFT RUNTIME R1 = NOT STARTED.

Disposable PostgreSQL shutdown/removal and final Git inventory are recorded in the external cleanup evidence. No successful local checkpoint/tag is created while the core invariant remains unproven.

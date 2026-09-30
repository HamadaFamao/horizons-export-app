# Famo Security Correction Phase 3B — local candidate

**SECURITY CORRECTION PHASE 3B = LOCAL CANDIDATE READY FOR CLOUD APPROVAL**

This is a local authorization correction for Legacy **Voice Room** data, not Classic Live PK or Team PK. Cloud was read only. No migration, deployment, provider operation, real room, admission, Gift, wallet mutation, or account change was performed.

Parent checkpoint: `dcf8e0d0c83a8b389d711cc4540116dd7228658a`. Branch: `codex/security-phase3b`. Local tag: `security-phase3b-voice-data-local-20260930`.

## Reconciled predecessor

Fresh 2026-09-30 Cloud inspection matched the accepted Phase 3A deployment manifest, including all 16 installed admission functions and their exact definition hashes, ACLs/security settings, prior Phase 1/2 metadata, Gift credit leaves, and `next_profile_id()`. The strict token Edge bundle remains version 20 and exact; the deployed frontend entry remains `/assets/index-26a5a323.js`. All four deployed frontend files were fetched read-only and matched the accepted deployment hashes.

Canonical Phase 3A mapping: local `20260929235355_security_phase3a_complete_voice_room_admission.sql` → Cloud `20260930010957`. Exact ledger/source SHA-256: `a93af4e418303e33fc31d75489349ec21d2dcf8992a7207c3566496030a66332`.

New local migration: `20260930014212_security_phase3b_voice_data_authority.sql`. SHA-256: `6d002224ce6cf3627a4b57db0f78e253b978cef528727e539be2cc5928787ee7`. **Cloud version: NONE; not applied. NO BLIND db push.** Do not replay, rename, repair, or reconcile historical migrations. Before a separately approved deployment, rerun all seven exact predecessor snapshots and the source-consumer hash check. SQL cannot verify a separately deployed frontend by itself.

`tests/security-phase3b/*-predecessors.json` contains definition-only metadata: exact tables/columns/defaults/ACLs/RLS/force state, constraints/FKs/indexes, policies/triggers/rules, admission dependencies, current mic/PK functions, three frontend wrapper functions, Gift event writers, and dependent-view inventory. The latter is empty: no inseparable `v_live_room_messages` dependency was found. No Cloud user/session/PIN rows are included.

The migration sets UTC for deterministic metadata rendering, a five-second lock timeout and thirty-second statement timeout. Each snapshot is compared against its recorded PostgreSQL JSONB fingerprint before any correction. Missing/changed dependencies and repeat application fail closed. Drift tests cover grants, column grants, RLS, force, policies, triggers, FK, index, helper, function ACL/body, new function reader and new dependent view.

## Exact correction and ownership

| Object | Before | Intended authority | Correction | Current consumer | Mutation owner | Tests | Expected Advisor effect |
|---|---|---|---|---|---|---|---|
| `live_room_mic_sessions` | RLS off; anon/authenticated broad table CRUD, including financial/lifecycle fields | Admitted actor reads only their own open ledger rows; no other user's history or earnings, including for host/mod | Revoke ordinary table privileges, grant authenticated SELECT, enable RLS with `user_id=auth.uid() AND ended_at IS NULL AND room_admission_access(room_id)` | No current frontend table reader; existing self-counter RPC retained as INVOKER | Existing trusted event trigger and explicitly retained service/maintenance writers | Anonymous/outsider/stale/left/removed/banned/cross-room; self counter; CRUD/identity/timestamp/earnings denial; paid/Bag tally | Remove this RLS-disabled finding |
| `live_room_pk_sessions` | RLS off; anon/auth SELECT + MAINTAIN; ordinary writes already denied | Exact existing rows/shape within a strictly admitted parent room; owner exception remains exactly Phase 3A | Revoke ordinary privileges, authenticated SELECT only; admission RLS | Active `LiveRoomPage`, legacy `LandingPage`: status filter, latest ordering, limit-one | Existing guarded PK functions and private expiry/room-close hooks | Current/latest shape, host/mod/listener access, cross-room/guess denial, authoritative create/end and score path | Remove this RLS-disabled finding |
| `live_room_pk_participants` | RLS off; anon/auth SELECT + MAINTAIN | Roster only through strictly admitted parent session/room | Authenticated SELECT only; parent-session EXISTS + strict admission RLS | Both source pages retain `select('*')`, seat ordering and fallback | Existing authoritative PK creation | Distinct roster/side/seat shape; enumeration/direct mutation denied; PK membership cannot admit | Remove this RLS-disabled finding |

All three tables retain their existing postgres owner, service-role grants, column definitions, indexes, FKs, triggers and force-RLS setting. No new SECURITY DEFINER function is introduced. Ordinary INSERT/UPDATE/DELETE/TRUNCATE and authority-field writes are denied. Policies do not infer admission from seat or PK membership.

PK policy scope is **parent-room admission**, not a new “latest-only” data model: an admitted consumer can read that room's existing PK rows, and the unchanged UI selects the latest relevant row. This does not expose mic financial history. The self-counter retains its existing `ended_at IS NULL` meaning; this correction does not redefine “on mic,” retrofit ledger opening/closing, or grant a host/mod financial oversight permission.

## Proven alternate RPC read path

An additional synthetic reproduction found that table RLS alone was insufficient: an active `mod` role with **no trusted admission** obtained a finished PK's winner identity through `finish_live_room_pk_session` replay. In the same transaction `room_admission_access` returned false. This is a reproduced local authorization bypass, not speculative product redesign.

Four current caller-facing PK gateways return protected session/timing/result data: `create_and_start_live_room_pk`, `start_live_room_pk_session`, `cancel_live_room_pk_session`, and `finish_live_room_pk_session`. Each receives exactly one substitution: its existing `public.room_voice_access(...)` precondition becomes `public.room_admission_access(...)`. Existing management checks remain in conjunction. Exact predecessor guards and a one-occurrence anchor guard fence this replacement.

No score, winner, timing, mode, side, seat, actor, lifecycle, creation algorithm or response shape changes. ACLs/security mode/search path stay exact. The private finalizer/expiry/room-close functions and Phase 3A `get_live_room_pk_score` stay exact. Owner access remains the Phase 3A owner exception. A moderator must now be admitted to invoke these protected gateways; an admitted moderator's result replay works, while a left moderator is rejected. The service-only legacy pending-create function and service-only score increment remain unchanged.

## Mic writer dependency map

| Writer/reader | Current reachability | Local treatment |
|---|---|---|
| `decide_live_room_mic_request(bigint,boolean,text)` | Legacy public INVOKER: opens ledger after approving a request; no current source or installed-function caller found | Revoke PUBLIC/anon/authenticated EXECUTE; preserve body, INVOKER mode and service maintenance grant |
| `leave_live_room_mic(uuid)` | Legacy public INVOKER: clears caller seat and closes ledger; no current caller | Same ordinary-authority retirement; do not confuse with the other overload or current `leave_mic_seat` |
| `force_remove_from_mic(uuid,uuid)` | Legacy public INVOKER: moderator removal + ledger close; no current caller | Same retirement; no mechanical definer conversion |
| `get_my_live_room_mic_counter(uuid)` | Legacy self-bound INVOKER read; no current UI call | Body unchanged; remove PUBLIC/anon EXECUTE, keep authenticated/service; RLS restricts it to caller's admitted open rows |
| `trg_update_mic_session_earnings()` | Trusted AFTER INSERT Room Gift event trigger, INVOKER | Body/ACL/mode unchanged; runs in trusted existing settlement transaction, not as an ordinary direct event-table writer |
| `famo_private.settle_stage_gift`, `send_live_room_gift`, `use_bag_gift` | Existing trusted Gift event ingress | Exact definitions/ACLs; local paid and Bag calls exercise the invoker tally through the real installed functions |
| `request_live_room_mic`, `approve_mic_request`, `frontend_reject_live_room_mic_request`, `leave_mic_seat`, `remove_user_from_mic` | Current frontend request/accept/reject/leave/removal | Unchanged; synthetic lifecycle remains functional |
| Other current invite/move/lock/seat functions and alternate overloads | Existing trusted seat lifecycle; enumerated in target/wrapper predecessor manifest | Unchanged; they do not become mic financial readers/writers |

Current seating RPCs do not open/close `live_room_mic_sessions` the way the unused older invokers do. That existing separation is explicitly preserved, not silently “repaired.” Retirement of unused ordinary RPC authority is intentional; old third-party callers are not promised continued support. Trusted maintenance can still call the retained implementations.

## Frontend and authority matrix

`src/App.jsx` routes `/rooms/:roomId` to `LiveRoomPage`. That active page creates PK through `create_and_start_live_room_pk`. `LandingPage.jsx` is not imported by the current router; its older direct PK INSERT code was already denied by Cloud grants before this change. It remains a documented legacy limitation, not a Phase 3B regression. Both pages' existing PK read shapes remain supported after admission. No frontend/Edge changes are needed.

| Actor/state | Mic ledger/self counter | PK session/roster | Direct mutation |
|---|---|---|---|
| Anonymous | Denied | Denied | Denied |
| Authenticated outsider / discover-only | Empty/no current counter | Empty, including guessed IDs | Denied |
| Admitted listener | No other earnings; only own existing open ledger if any | Parent-room presentation | Denied |
| Seated admitted actor | Own existing open counter; no ended or cross-room ledger | Parent-room presentation | Denied |
| Host | No new financial visibility; only own open ledger | Exact Phase 3A owner authority | Only existing trusted lifecycle RPCs |
| Existing moderator | No financial visibility from role label | Must be admitted; management checks remain for mutations/results | Only existing RPCs after admission |
| Left / removed / banned | Revoked, even with stale ledger/seat/roster | Revoked | Denied |
| Admitted Room A, Room B ID | No Room B counter/history | No Room B roster/session | Denied |
| Legacy PK member without admission | No entitlement | No entitlement | Denied |
| Trusted service/maintenance | Existing server authority | Existing server authority | Existing grants retained |

## Verification and evidence limits

- **305 Phase 3B local database checks PASS**: seven exact predecessor snapshots; drift/reapply rejection; full role/read/mutation matrix; current mic request/accept/reject/leave/removal; own counter; strict gateway denials/result replay; authoritative PK creation/roster, trusted score increment and timer/winner end behavior; actual paid Room Gift and Bag settlement driving mic tally; ended/unseated exclusions; exact unrelated definition/ACL/schema preservation.
- **240 retained Phase 3A checks PASS** after installing this candidate. This reruns PIN discovery/secrecy, trusted joins, forgery/heartbeat/leave/removal/ban, strict PK score and actual local Realtime authorization. Three old “Phase 3B tables unchanged” assertions are replaced by the dedicated new target checks; exact four authorization call replacements and four ACL reductions are accounted for explicitly. Accepted Phase 3A test files are not edited.
- **26 Phase 3B consumer/source checks PASS**; **38 accepted Phase 3A frontend/Edge contract checks PASS**. No real token/media request.
- `git diff --check` and Node syntax checks pass. Frontend ESLint/build and Edge deployment/typecheck are not required because those sources are unchanged.

The disposable harness uses synthetic actors/rooms and exact installed function definitions. Minimal unrelated Bag/block fixture tables support settlement invocation; this is not a fresh full Bag/agency/economy audit, nor physical/media/PostgREST acceptance. Function fingerprints establish unchanged economic definitions. Actual mic event triggers and settlement leaf calls establish that target RLS does not break trusted tally writes.

Accepted recipient-credit definition SHA-256 remains `1db40d557931a4ee1d4c25cbb1249d0b1a7c51560906bb42d6b9751f2e94add9` for `send_gift_secure` and `1d6f99454f4812caf67df8cb527fee766fb08f9df405481943f30ed28b3382ab` for `use_bag_gift`. No price, Gems award, Coins debit, Bag quantity rule, recipient credit, commission, conversion, withdrawal, recharge or lock-purchase formula is changed.

## Advisor expectation — not Cloud acceptance

Fresh read-only Advisor baseline: **4 ERROR / 5 WARN / 1 INFO categories**. Individual findings include RLS-disabled=6, policy-exists/RLS-disabled=2, no-policy INFO=102. Expected after separately approved deployment: the three scoped RLS-disabled findings disappear, **6 → 3**; remaining `counters`, `posts`, `post_saves` stay out of scope. Category totals may remain **4 / 5 / 1** because other findings remain. No new no-policy INFO is expected: all three tables have a narrow SELECT policy. No security-definer warning reduction is claimed; no new definer is added.

See the [official RLS-disabled advisory](https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public). No Advisor Resolve action or unrelated remediation occurred.

## Forward repair / rollout boundary

This candidate is transactional: a guard/lock/error rolls back all local changes. If a later approved Cloud rollout fails before commit, do not bypass guards. If a post-commit functional issue appears, preserve the restrictive grants/RLS and prepare a reviewed narrow forward repair; **do not restore broad financial CRUD or disable RLS**. A compatible service-mediated legacy contract would need separate proof, not blanket definer conversion. Do not replay the candidate or repair historical migration versions.

No paired frontend/Edge deployment is required. A later rollout must explicitly approve this migration only and record its actual Cloud version/hash. Re-entry/admission behavior remains Phase 3A; no LiveKit operation is needed for this local candidate. Product/QA configuration, data and all Classic/Team/Gift checkpoints remain untouched.

## Terminal state

**MIC SESSION DIRECT EXPOSURE = CLOSED LOCALLY** (private other-user/history and ordinary writes; own current admitted projection retained)

**LEGACY PK SESSION EXPOSURE = CLOSED LOCALLY**

**LEGACY PK PARTICIPANT EXPOSURE = CLOSED LOCALLY**

**PHASE 3A TRUSTED ADMISSION = PRESERVED**

**MIC ECONOMY DEFINITIONS = UNCHANGED**

**LEGACY VOICE PK = PRESERVED** (business logic; protected RPC admission tightened)

**TEAM LIVE / TEAM PK = UNCHANGED**

**ECONOMY DEFINITIONS = UNCHANGED**

**PIN STORAGE HARDENING = DEFERRED**

**SECURITY PHASE 4 = NOT STARTED**

**GIFT RUNTIME R1 = NOT STARTED**

No push or Cloud deployment. Disposable databases are dropped in `finally`; the task-owned local cluster is stopped and removed before checkpoint closure. External verification outputs remain outside product source. The historical dirty workspace is unchanged.

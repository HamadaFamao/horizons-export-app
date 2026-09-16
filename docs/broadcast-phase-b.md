# Broadcast Phase B — local implementation and verification

Current status: approved Phase B backend QA deployment and Cloud verification completed on 2026-09-16. See [final Cloud Gate report](broadcast-phase-b-cloud-gate.md) for the authoritative current state. Frontend remains undeployed; creation and QA gates are disabled. The local verification notes below are the pre-Cloud implementation record.

## Approved Moderator scope (2026-09-16)

Implemented locally: Chat deletion/mute/unmute; audience Kick and broadcast-local Ban; Guest request acceptance/decline; Guest removal; forced microphone mute and permission-only restoration. Moderator cannot assign roles, delegate/reclaim Main Stage, change access/visibility/ownership, invite new private recipients, or End. Moderator retains approved operations during the existing Host recovery window. Host absence clears delegation; Moderator remains Guest, never Host. Guest removal preserves viewing eligibility. Ban is a separate explicit operation. Participant sanctions against Host/other Moderators remain Host-only; deleting Chat messages does not change participant authority.

Microphone policy: mic_blocked removes only the MICROPHONE publish source; CAMERA remains authorized. There is no remote-unmute command. Permission changes rotate media identity and queue durable removal; the Guest reconnects with devices off and explicitly chooses camera/mic. This conservative implementation interrupts the current media connection when changing mic permission; seamless camera continuity is not claimed. Repeating an identical mic restriction is a no-op. Muting does not reclaim Main Stage.

## Additive work prepared locally

- Migration `20260916175316_broadcast_social_stage_foundation.sql` adds Joined state, independent Moderator flag, up to four Guest seats, per-broadcast bans, requests/invitations, contextual text messages, social audit, and a protected realtime invalidation signal.
- Core create/start/end/access/recovery remain delegated to the original private implementation. Direct calls to that preserved implementation are revoked from service clients; the verified gateway remains the entry.
- Role transitions rotate LiveKit identities and queue existing durable removal jobs. Fresh credentials are withheld if cleanup fails. Guest camera/microphone remain off until explicitly enabled. Guest role never owns the broadcast.
- Main Stage is a separate user reference. Trusted Host absence clears delegation; recovery does not restore it. Client roster absence also immediately replaces the delegated full-size tile with Host fallback while waiting for server reconciliation. Network/provider observation latency is not claimed to be instantaneous.
- Watching/Joined are disjoint, observed connected Viewer-account counts; Guests and Host are not included. Duplicate connections share account identity. Stale observations do not claim live counts. Audience is paginated in bounded pages of 100.
- Existing `live_room_messages` is not a generic contextual store: Production FK targets `live_rooms`, with room-specific RLS/presence. Family messages similarly depend on agency membership. No existing Chat table/policy was changed. New Broadcast text storage uses the existing Supabase realtime invalidation/refetch pattern, server identity, idempotent request ID, ordering, bounded history and rate limits.
- Existing Invitation Center/provider/card and per-user creator invitation signals are extended with a Live invitation adapter. Podcast delivery remains a separate source; one source failing does not discard the other's data. No second Invitation Center was built.
- Gift values remain zero reserved contract values, not fabricated activity; no Wallet/Gift mutation. Level ordering reads the verified protected wallets.level source only; no balance or XP is returned. Join-time ordering uses joined_at with preview first_seen_at as fallback.

## Verified locally so far

- 28 Broadcast core/HTTP/media regression tests passed (Guest grant assertion intentionally updated for Phase B).
- 9 Phase B database scenario groups passed: Preview/Joined/chat authority and idempotence; Guest role/ownership/identity rotation; Host loss/chat/stage recovery; four-seat limit/removal; Private invitations; final End; denied browser writes/gateway/core bypass; Private realtime RLS; guarded preserve-history rollback.
- 21 unchanged Phase A Broadcast database scenarios passed against the original core migrations. This is baseline regression evidence, not full Phase B compatibility coverage.
- Scoped frontend ESLint: zero errors/warnings after fixes.
- Isolated frontend source is `.vercel/broadcast-social-review/source`, based on the deployed approved source and explicit scoped overlays. No unrelated dirty checkout files are included.

## Verification boundary / remaining release gate

Moderator implementation and scoped local validation are complete for review. Phase B is NOT Production-approved. Cloud execution of the new Guest grant/removal flow, real notification delivery across accounts, integrated reconnect/history behavior, and Android/PWA device acceptance remain unverified. Prior Core Cloud results do not establish Phase B Cloud behavior. Do not publish this checkout or apply the migration automatically.

## Intended rollout / rollback boundaries (not executed)

No production deployment until local completion and explicit review. Use a coordinated release that disables new creation and drains existing broadcasts before upgrading service/worker/frontend together. Do not let an old worker erase Guest connections. Preserve the creation-only kill switch and cleanup worker. For recovery, disable new creation; end and revoke Guest identities through the current secure worker; drain jobs before returning to approved Core code. Preserve all chat/invitation/audit records; never restore publish grants or drop history to make rollback appear successful. The guarded executable restoration is supabase/rollbacks/broadcast-social-stage.sql and passed local refusal/preservation tests; it must be revalidated after the final Moderator implementation.

Real-device acceptance remains the supplied two/three-account Preview → Join → Chat → Guest → Moderator → delegation → Host disconnect → 90-second recovery → End checklist, only after later deployment approval.

Additional verification: 49 combined JS Broadcast/Podcast/invitation regressions passed; 4 native PostgreSQL concurrency scenarios passed; 4 actual local LiveKit SFU checks passed. The local SDK requires a new Room instance on reconnect (the application already uses that pattern). A teardown-only SDK log after room deletion is not counted as an authorization failure. No Cloud Phase B or real-device claim. Scoped frontend ESLint remains zero errors/warnings.

Clean isolated Vite/PWA build passed in .vercel/broadcast-social-review/clean-build (32 precache entries; no stale prior bundles). Local PostgreSQL and LiveKit test servers started for this turn were stopped after testing. Recipient contract is prepared as original Host plus connected on-screen Guests only; it performs no Gift or economic operation. The Moderator decision is now implemented; Cloud/device and final integrated acceptance remain pending.


## Latest local Moderator verification

- 50 combined JS tests passed (29 Broadcast plus 21 existing Podcast/invitation tests).
- 12 database scenario groups passed including independent Preview/Joined/Guest/Moderator/Host boundaries, Host-absence moderation, role removal, Ban vs Kick, mic restrictions, Stage preservation and guarded rollback.
- 7 real native PostgreSQL concurrency scenarios passed: seat capacity, duplicate Chat, Stage/Guest removal, Moderator revocation/action, Ban/accept, Stage/End, End/moderation.
- 5 actual local LiveKit SFU checks passed, including failed microphone publication under CAMERA-only permission. No Cloud or device claim.
- Scoped frontend ESLint passed with zero errors/warnings. Isolated Vite/PWA build passed at .vercel/broadcast-social-review/moderator-build (main index-2f1f9af6.js; CSS index-66147e0d.css).
- UI fixture reviewed at 320, 390 and 1280 CSS pixels: 0px horizontal overflow, approved moderation controls present, Host-only controls absent for Moderator. Fixture has simulated API/media and missing fixture-only image assets; it is not integrated device acceptance.
- Production, creation_enabled, LiveKit credentials, Phase A, and existing financial state were untouched. No Gifts implemented and no commit/deployment made.

### Review checklist
1. Host appoints a joined Viewer as Moderator; verify moderator assignment is unavailable to everyone else.
2. Moderator accepts a request, mutes Chat, removes a message, then restores Chat permission.
3. Force Guest microphone mute; reconnect Guest and verify mic cannot publish while camera is permitted. Allow microphone use; verify it stays off until the Guest chooses On.
4. Remove Guest: same user can remain/join as Viewer. Explicit Ban: same user cannot access or join this broadcast.
5. Delegate Main Stage to a Moderator Guest. Disconnect Host: Main Stage falls back to Host; Moderator stays a Guest and moderates requests/chat/seats throughout grace. No End/stage/role-assignment permissions appear.
6. Recover Host within 90 seconds: same Broadcast identity, no automatic stage re-delegation. End: no further moderation or admission succeeds.

Migration is local supabase/migrations/20260916175316_broadcast_social_stage_foundation.sql. Guarded rollback remains supabase/rollbacks/broadcast-social-stage.sql and retains audit/history. Deployment remains blocked pending final review and the explicitly scoped Cloud/real-device verification plan.

Edge validation: Deno check (2.5.6) passed for famo-live/index.ts after the Moderator changes.

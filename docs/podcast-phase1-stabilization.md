# Podcast Phase 1 stabilization — 2026-09-15

Status: implemented and deployed; automated/live checks and Production host-recovery smoke test passed. Real-device acceptance remains with the owner. No new Podcast Phase 2 features.

## Verified causes

- Podcast entry loaded host sessions once and offered no explicit active-session recovery action. Session links did not request a connection.
- The existing backend rejected reinviting every answered invitation until its old expiry, including Declined and Cancelled.
- Notification Join accepted and requested credentials before navigating, then requested another join/token inside the session. A session-only `didJoin` marker prevented retrying the same route reliably.
- The global listener handled SUBSCRIBED but not failed channel recovery explicitly. Session refresh dropped events received while requests were in flight. Production publication, recipient-only RLS, and the three signal triggers were already present.
- A late failed connection could disconnect a newer connection; a slow disconnect could also allow a superseded connection to start.

## Changes

- Prominent Return to Active Podcast; refresh on return/focus/signals; creation waits for initial session lookup and is disabled while a current session exists.
- `mine` prioritizes active sessions and includes expiry. Expired sessions remain recoverable through `read`, which runs the existing end/RTC-cleanup lifecycle. No automatic new session is created.
- Immediate resend after Declined, Cancelled and Expired creates a new invitation ID. Pending retries stay idempotent. Superseded IDs cannot accept the new invitation.
- Join navigates directly to the target session with a fresh attempt identifier. The session accepts and connects once; already admitted users reconnect via join. Route/account changes reset connection state. Failed connection remains retryable.
- Realtime channel failures reconnect with bounded backoff; successful resubscription refreshes missed state. Foreground fallback refresh is 5 seconds while disconnected and 30 seconds while subscribed. Hidden pages do not poll invitation data. A session queues refreshes during an in-flight request.
- Host sees Invite again for terminal invitations. No same-session invitation popup while the user is inside that session.
- Explicit Phase 1 message: audio/video are not recorded or saved; metadata Draft is not a recording.
- Superseded connection requests cannot disconnect or replace a newer connection.

## Backend scope and rollback

Only `famo_private.collaboration_api(uuid,text,jsonb)` changed. No tables, indexes, constraints, policies, grants, triggers, Storage, LiveKit configuration or Edge Function deployment changed.

Migration: `supabase/migrations/20260915135413_podcast_workflow_stabilization.sql`.
Production migration record: `20260915141004`, name `podcast_workflow_stabilization` (MCP assigned timestamp). Do not bulk-push unrelated local migrations.
Rollback: `supabase/rollbacks/podcast-workflow-stabilization.sql`. Restore previous frontend first if needed, then apply this function-only rollback through the normal migration process. Existing invitation/session rows are retained. Previously generated invitation IDs remain valid for their current rows. The old resend limitation returns after rollback.

Existing private access, recipient validation, blocked/removed users, four guest seats, host-only controls, session expiry and service-only gateway remain enforced. No changes to Rooms, Family, publishing or recording features.

## Verification

- 25 isolated PGlite database scenarios, including terminal resend, stale ID rejection, pending idempotency, host seat recovery, expired-session cleanup, security and rollback.
- 53 Node regression/unit tests: invitation state, recovery URLs/admission, channel reconnection/cleanup, media connection races, collaboration Edge/media contracts, Creator entry/publishing and Family meeting regressions.
- Build passed; PWA precache 32 entries, 6172.46 KiB.
- ESLint for modified frontend files: zero errors/warnings. Full `src` lint: zero errors, 107 pre-existing warnings (not changed in this sprint).
- 15 live checks using three disposable QA accounts: actual Postgres Changes delivery, recipient isolation, first available seat, terminal resend signals, host identity/seat recovery, offline persistence, legacy invitation contract and browser write denial. Test accounts, sessions and profiles removed and zero leftovers verified.
- Local browser fixture exercised actual components with mocked API/media: active recovery, reinvite, notification navigation, simulated failed connection and retry on the same session. This is not physical-device or microphone/camera testing.
- Production browser smoke: the signed-in real host created a private QA session, connected, started, left the route, recovered through Return to Active Podcast and reconnected to the same session ID with the host seat Connected. No microphone/camera was enabled and no invitations were sent to real users. The session was ended and marked Discarded through the normal UI.
- Expiry/resend was verified with database time fixtures, not a 30-minute live wait. Channel failure recovery was fault-injected in unit tests.

## Production release

Deployment: `dpl_Kt8Bwm1yixKVmFGrn2TtN2BTNZiV`.
URL: https://famo-pvzpsabdc-famomediaproduction-1558s-projects.vercel.app
Alias: https://getfamo.com
Main bundle: `/assets/index-91b75a22.js`.
Previous deployment: `dpl_7kfAinenDjxfHkJPCPhe1nTrs51r`.

Build isolated from the previous Production snapshot plus the nine scoped frontend files. Unrelated dirty checkout changes were not released. HTML, main JS chunks, CSS, manifest and Service Worker SHA-256 matched the isolated build. An already-open tab initially ran the old bundle; closing old Famo test tabs and reopening loaded the new bundle. No cache architecture changes were made.

## Acceptance on two real devices

1. Close/reopen Famo on both devices. Host creates a Private Podcast, starts it, leaves the page without End Session, returns to Podcast Studio and uses Return to Active Podcast. Same title/session and host seat must return; no second session.
2. With guest online elsewhere in Famo, Invite. Popup should arrive without refresh. Later retains Pending in Notifications. Join there must open the same Podcast and connect one guest seat.
3. Repeat with Decline, host Invite again, Cancel, Invite again. Each fresh invitation should arrive and be joinable. After expiry, Invite again should behave the same. An old copied invitation URL must not accept a newer invitation.
4. Interrupt network briefly, then restore it. Invitation state must recover automatically. If media cannot reconnect, Join Studio retries without navigating away or creating another session.
5. Send an invitation while guest app is closed; reopening shows it in Notifications. Verify accepted/cancelled state also updates at the host.
6. Verify the recording explanation before enabling microphone/camera. End Session ends for everyone. Draft saves session details only, never an audio/video recording.

Physical Android/iPhone connectivity, app background suspension and device permission behavior still require the owner's acceptance. No guarantee of delivery while a device has no network; recovery occurs after connectivity/app resume. No further feature phase starts automatically.

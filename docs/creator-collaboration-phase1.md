# Creator Collaboration — Phase 1 release report

Status: implemented and deployed on 2026-09-15. Device acceptance remains open for real microphone/camera review.

## Scope and isolation

Podcast is the first adapter for a reusable Creator Collaboration Engine. It owns separate sessions, memberships, invitations and media-control jobs. It must not reuse Family or Voice Room records, ownership rules, notifications or LiveKit room names. Existing publishing remains unchanged.

## Data and authorization

- Sessions: UUID, owner, registered studio kind, title, visibility, preparing/started/ended, outcome (draft/discarded), timestamps and expiry. A draft retains session metadata only, never a recording.
- Members: session + user, seat 0 (host) or 1–4 (guests), generation identity, joined/left/removed, host-mute state. Unique active seat; mutations lock the session to prevent concurrent fifth guests.
- Invitations: session, sender, recipient, pending/accepted/declined/revoked, expiry. Only the recipient may respond. Retry must not allocate another seat or emit another invitation.
- Media jobs: durable remove/mute/end delivery with acknowledgement only after LiveKit success. A failed media operation remains visible and retryable; no false success.
- New tables belong in a private schema with RLS and no browser table grants. A service-only RPC must check the verified actor on every action; a separate Edge Function validates Supabase JWTs with getUser before passing the actor. The browser never supplies trusted identity.
- Every search/invite/join must exclude blocked accounts and blocked relationships and respect the existing Quality Gate. Search returns only necessary profile identity fields, with bounded results and server rate limits.
- Host controls may mute but never remotely enable a guest microphone or camera. Screen/data publishing, recording, and streaming grants are absent.

## UI

Creator Studio keeps its tabs and existing publishing engine. Podcast gains a Create Podcast entry to a warm five-seat workspace. Invitations are actionable in the application and accept navigates into that specific session. Camera starts off. Microphone permission failures leave a working listen-only session with recovery guidance.

After End Session: show Publish Podcast (explicitly unavailable in Phase 1), Save Draft (metadata only), Discard (session metadata outcome; no publishing side effect).

## Verification and release gate

Test recipient-only accept/decline, expired/blocked/replayed invitations, concurrent seat allocation, non-host control denial, removed-token denial, server mute permissions, session end revocation, retry after LiveKit failures, account switching, device denial, cleanup, and duplicate browser connections. Run PGlite database tests plus Edge core regression and existing publishing/Family/Rooms regression. Build and scoped ESLint before isolated release. Production migration and function deployment precede frontend enablement; exclude pending unrelated CMS migrations and source changes. Commit only the isolated implementation, not the dirty working tree.

Rollback: disable the new frontend entry first, revoke new function execution/stop new admissions, end active collaboration media safely, then disable Edge Function. Retain new session/audit data for recovery. Do not drop existing tables or shared services.

## Approved decisions and concrete release scope

- Private: invitation only. Pending guests can accept and join before the host starts.
- Public: appears in the dedicated distributed Discover Podcasts entry as soon as started; authenticated users can claim any free guest seat. No audience/spectator mode; four guest seats total.
- Unlisted: absent from directory/search; only direct links or personal invitations. Direct-link guests can join immediately; no requirement to wait for another guest.
- User search: Display Name and Famo ID only. Creator filter checks creator_profiles, populated idempotently on Creator Studio entry, never posts.
- Discover Podcasts is linked from Home and Creator Studio; the existing /discover redirect and all other discovery systems remain unchanged.

## Database objects

New private RLS tables: creator_profiles, collaboration_sessions, collaboration_members, collaboration_invitations, collaboration_media_jobs, collaboration_limits. New indexes enforce one open session per host, occupied-seat uniqueness, and invitation/directory/job lookups. New named indexes: collaboration_host_active, collaboration_discovery, collaboration_occupied_seat, collaboration_member_user, collaboration_invitation_recipient, collaboration_pending_jobs, plus primary/unique constraint indexes. Existing tables/indexes/policies are untouched. No Storage bucket changes.

New functions: famo_private.collaboration_allowed, famo_private.collaboration_api, public.creator_collaboration_gateway (service_role only). No new triggers. Edge creator-collaboration validates users and derives all media permissions from server membership. It reuses existing LiveKit secrets, but owns its own room prefix.

Microphone and camera start off and require the user to enable them. Host mute rotates the membership media identity and revokes the old token; the guest briefly reconnects with camera-only publishing permission. Host cannot remotely turn devices on. Server-mute release is not provided in Phase 1. Failed media-control jobs retry on subsequent authorized session calls, including active participant polling. No recording exists; Draft is metadata only, Publish explicitly unavailable.

## Deployment order

1. Run isolated DB and Edge tests and scoped source regression/build.
2. Apply only creator_collaboration_foundation migration (not unrelated pending migrations).
3. Deploy creator-collaboration Edge Function with existing Supabase/LiveKit secrets.
4. Verify live API permissions and media with disposable dedicated accounts.
5. Deploy isolated frontend from dpl_DEvor5emgvM92GeGHhjYisg9E9Gn + scoped collaboration files; verify asset hashes and Service Worker activation.
6. Smoke-test signed-in desktop/mobile layouts. Physical two-device microphone/camera quality must be verified separately; synthetic media does not prove device permissions or audio quality.


## Verified results

- Production migration: 20260915092403_creator_collaboration_foundation.sql; six new tables have RLS enabled with browser grants revoked. No browser policies are intentionally provided: verified Edge callers use the service-only gateway, which enforces actor authorization. Advisor INFO about RLS without policies is expected for these private tables. This is not a clean bill of health for pre-existing project security findings.
- Edge Function: creator-collaboration, version 2, JWT verification enabled. Existing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LIVEKIT_API_KEY, LIVEKIT_API_SECRET and LIVEKIT_URL reused; no client secret or new Storage bucket.
- 12 PGlite database scenarios passed. 48 Node regression tests passed (11 collaboration core/media, 23 existing Family media, 14 Creator/publishing).
- 19 live integration checks passed using six dedicated test accounts, including real LiveKit connections, stale-token denial, role enforcement, creator enrollment, invitation retry, unlisted admission before start and concurrent allocation of exactly four guest seats. Dedicated test accounts and their records were removed after testing. No invitations were sent to real users.
- Signed-in browser: private session creation, five seats, connected host, start without guests, Display Name search with Famo IDs, End Session, Save Draft and Discard all observed. Microphone and camera stayed off; no physical capture quality claimed.
- Mobile browser viewport 390px: no horizontal overflow; five-seat layout retained. Desktop layout reviewed. This is emulation, not physical Android/iPhone acceptance.
- Scoped ESLint: zero errors; four existing warnings in App, HomePage and NotificationBell. New collaboration files have no lint warnings. Full unrelated repository lint remediation is outside scope.
- Isolated Vite/PWA build passed in 43.28 seconds. Clean precache: 32 entries / 6157.74 KiB. An intermediate release contained leftover generated chunks; the final clean artifact removes them without changing application source.

## Limitations and operational behavior

- Public means an authenticated participant may occupy a free seat; there is no unlimited audience or spectator mode in this phase.
- Invitations appear in-app through a 15-second visible-page poll. Active session state polls every 10 seconds. No OS push was introduced.
- Sessions expire after four hours. Expiry is enforced during API requests; no autonomous background termination SLA is introduced. Failed durable media jobs retry on later authorized calls/polling; there is no separate worker or Cron.
- Host mute revokes the old media identity; the guest reconnects with microphone publishing forbidden. A host release/unmute control is not included. Guests can still toggle their own microphone unless host-muted.
- Draft saves session metadata, not an audio/video recording. Publish is visibly unavailable. Recording, streaming, screen sharing, editing, AI and publishing engine changes are excluded.
- Local review session was ended and marked discarded. No test public session remains active.

## Exact acceptance checklist for two real devices

1. Enter Creator Studio once using a user with no published posts. From another completed account search its Display Name or Famo ID with Creators selected; it should appear. Merely having posts does not qualify a user who never entered Studio.
2. Host: create Private. Guest: open its link without an invitation; admission must fail. Host invites that guest; guest accepts through notifications and joins automatically. Test Decline with another invitation. Retry must not occupy two seats.
3. Verify Host + four seats. Start before guests arrive. Enable microphone/camera deliberately on each device; confirm two-way sound, video and permissions-denied recovery. Leave/rejoin and background/reconnection should not leave capture running after exit.
4. Host mutes a guest: microphone publication stops and the old token cannot restore it. Remove Guest denies re-entry. A guest cannot invoke host controls. A fifth simultaneous guest receives a friendly full-session message.
5. Public: absent from Discover while preparing; appears after Start. Any eligible signed-in account may join a free seat. End removes it from Discover.
6. Unlisted: direct link joins during preparing; never appears in Discover or search. No need to wait for another guest.
7. End Session closes media. Save Draft retains only details. Discard marks the details discarded. Publish remains Coming later; no content is automatically published.
8. Check existing New Post, Creator publishing, Family meeting, Rooms and notifications still open normally. No changes to their backend were deployed.

## Reproducible commands and rollback

- Database: node tools/test-creator-collaboration-db.mjs (isolated PGlite).
- Node: node --test tools/test-creator-collaboration-core.mjs tools/test-creator-collaboration-media.mjs tools/test-family-meeting.mjs tools/test-family-meeting-media.mjs tools/test-post-uploader.mjs tools/test-creator-entry.mjs.
- Live: tools/test-creator-collaboration-live.mjs is an opt-in test that creates disposable Auth fixtures; run only in the explicitly authorized project and perform the documented fixture cleanup. It is not a default CI test.
- Build uses the last deployed Rooms carousel source snapshot plus 14 explicitly scoped collaboration frontend files. The release excludes the pending authoritative CMS Save Draft migration and unrelated working-tree changes.
- Operational rollback SQL: supabase/rollbacks/creator-collaboration-foundation.sql. Revert frontend to dpl_DEvor5emgvM92GeGHhjYisg9E9Gn, end active collaboration sessions through their authorized host flow, then revoke gateway/API execution. Retain the six new tables for audit/recovery; this is a non-destructive operational rollback, not a DROP-based DOWN migration.

## Production deployment

- Final deployment: dpl_7VnL9ByPhrXwPG4faf282s6K1p7a (READY / Production).
- URL: https://famo-57361nep0-famomediaproduction-1558s-projects.vercel.app ; alias https://getfamo.com .
- SHA-256 matched local build for HTML, both JavaScript chunks, CSS, manifest and Service Worker. Main script: /assets/index-1b6804f9.js.
- Signed-in Production smoke: Creator Studio shows Create Podcast and all three visibility modes; Discover link opens the live directory with its honest empty state. The prior service worker initially served /assets/index-54ec2540.js in an already-open tab; closing that Production tab and reopening activated the current bundle. Existing cache/update policy was not changed.
- Source commit is the scoped commit containing this report; its hash is provided in the delivery message. Existing deployed-but-uncommitted CMS and other source differences remain outside that commit.

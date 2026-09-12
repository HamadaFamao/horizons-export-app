# Family Studio Phase 2 — LiveKit foundation release

Released 12 September 2026 to https://getfamo.com.

## Release

- Source commit: `f64f9314fcc315e0627f57b52c14d2b35697e733`.
- Initial implementation commit: `254d13e906236940a23f336623cf3cd0961c0343`.
- Vercel deployment: `dpl_5ZTUxYsxHPkBQDPmrZ9wVrzjjfz2` — READY, production.
- Deployment URL: https://famo-oca49dv2o-famomediaproduction-1558s-projects.vercel.app.
- JavaScript: `index-96cfd8f6.js`; CSS: `index-8bd1aa96.css`.
- Supabase project: `wymywyrdahtahkfxxkkt`.
- Edge Functions: `family-meeting` v3, `livekit-token` v15; JWT verification enabled on both.
- Migration: `20260912185508_family_meeting_livekit.sql` (local and remote versions match).

## Delivered behavior

The approved Profile badge → Family HQ → Family Studio → Start Meeting path and room design remain intact. Joining connects real LiveKit audio, requests microphone permission, and leaves the camera off until selected. Participant cards show names, avatars, canonical Family roles, connection, microphone, camera and speaking states. Published camera tracks replace the avatar within the existing participant card.

Leader start/end/mute/remove controls enforce the existing canonical Family role on the server. Moderators retain their role label and ordinary member meeting rights. Members can join, leave and immediately rejoin; removed members cannot rejoin that meeting. Ending disconnects everyone. Reconnection, blocked audio playback, pending device permission, denied/missing/in-use devices and disconnected sessions have recovery guidance. Navigating away stops local capture and detaches remote media; reloading does not automatically activate devices.

Screen Share, Files and Recording remain disabled. No scheduling, invitation, title editor, audience selection, uploads, archive or AI was added.

## Authorization and delivery

The Family gateway verifies the Supabase access token with Auth.getUser and obtains current ownership/membership from the existing database logic. Client identity, room names and leader rights are never accepted from request-supplied roles or editable user metadata. Family tokens are short-lived, scoped to one opaque meeting ID, permit only camera/microphone publishing, and grant no room administration, data publishing, recording or screen sharing.

The existing voice token issuer rejects the reserved Family meeting namespace. Its existing voice-room behavior otherwise remains unchanged. Only the server can call the new service gateway; older raw meeting mutations require a client refresh. Private tables have no client grants. Security-definer functions remain private with an empty search path and explicit authorization; exposed wrappers are invokers.

Leader actions are recorded atomically with the meeting change, delivered to LiveKit, and acknowledged only after success. Failed delivery remains available for retry on the next authorized room request. Mute restricts publishing to camera and mutes the microphone track. Removal revokes Cloud tokens with an explicit cutoff. End revokes issued identities and deletes the LiveKit room. Voluntary leave permits an immediate fresh join. Connected presence comes from LiveKit rather than stale browser heartbeat entries.

Official references used: [LiveKit tokens and grants](https://docs.livekit.io/frontends/reference/tokens-grants/), [RoomService API](https://docs.livekit.io/reference/other/roomservice-api/), [participant management](https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/), [Supabase Auth.getUser](https://supabase.com/docs/reference/javascript/auth-getuser).

## Verification

| Check | Result |
| --- | --- |
| Vite/PWA production build | PASS |
| ESLint: all `src`, changed test/preview tools and gateway core | PASS, no errors |
| Full `node --test tools/test-*.mjs` suite | 159 passed, 0 failed |
| Isolated PostgreSQL, actual foundation and gateway migrations | 16 passed, 0 failed |
| Actual Auth + Family gateway + LiveKit Cloud | 26 checks passed |
| Staged production artifact | All 97 files matched build SHA-256 |
| Production HTML, JS, CSS, service worker and registration script | HTTP 200; SHA-256 matched |
| Profile, HQ, Studio, Meeting, Chat and management routes | HTTP 200; current release bundle |

Real transport tests used two RTC peers, temporary authenticated accounts and an isolated test Family. The final run decoded 264 non-silent audio frames and 22 video frames. It verified live presence, microphone mute, camera-only muted rejoin grants, voluntary leave, immediate rejoin, forced signal reconnect, removal, refusal of an already-issued removed token, end-for-everyone, session refresh and fresh login. Anonymous users, outsiders, member management actions and the legacy issuer's Family token attempt were denied. All temporary Family/account data was deleted and the pending delivery queue was empty afterward.

Unit tests additionally cover late credentials, overlapping joins, departure during a pending device request, audio element cleanup, local track cleanup, permission denial, device errors, moderator restrictions, ownership transfer and failed command delivery without acknowledgment.

Browser review used the existing Joe session (profile 200152): Family badge, HQ, Studio and Meeting navigation passed; the live room displayed Connected and Family Leader; reload retained Family access and returned to an explicit Join action. Desktop 1440×1000 and mobile 390×844 previews retained the approved layout, had no horizontal overflow, and exercised mic/camera state controls and the participant panel. Arabic mobile rendering was also reviewed.

## Evidence and limits

Local evidence is in `.vercel/family-livekit-release/`: `build-release.log`, `eslint-release.log`, `tests-release.log`, `database-tests.log`, `live-test-verified.log`, `deployment-release.log`, `asset-manifest-release.json`, `production-release-verification.json`, desktop/mobile/Arabic preview screenshots, and `production-desktop.png` / `production-mobile.png`. The final browser loaded `index-96cfd8f6.js` and mobile document width matched its scroll width (375 px of content in a 390 px viewport).

Audio/video transport used generated media, not physical microphones or cameras. The desktop in-app browser reached Connected but left its hardware permission request pending; physical device capture, speaker output, Bluetooth and real iOS/Android behavior are not claimed as tested. Pending-permission feedback and nonblocking server leave were verified separately. Final real-device UAT should cover these hardware/browser paths with two Family members.

The existing large-bundle build warning remains. Existing private RLS tables with no client policies produce an informational advisor finding by design; the new delivery table follows the same default-deny model. No unrelated existing database findings were changed.

## Scope preservation and recovery

The shared working tree contained previously released, uncommitted changes. All 358 unaffected source files matched the prior Google OAuth production source snapshot byte-for-byte. Only Family meeting implementation/tests were committed. The prebuilt deployment uploaded static output only; credentials, source backend files and test fixtures were excluded.

For a frontend rollback within Phase 2, the preceding ready deployment is `dpl_5vA7nB4WTKypeKs9zm2ArjSg5Hw1` (initial LiveKit release). Keep the current gateway and legacy namespace restriction. Returning all the way to the metadata-only foundation requires a coordinated backend/client rollback after ending active media sessions; do not merely restore the old raw mutation grants while live rooms are active.

To reproduce the transport test, install the pinned `livekit-server-sdk@2.19.0` and `@livekit/rtc-node@1.0.0` under `.vercel/livekit-test-tools`, use the authenticated Supabase CLI for the linked project, then run `node tools/verify-family-livekit-live.mjs`. The script reads the existing service key into memory only, creates its own fixture accounts, and cleans them up in `finally`. It never reads or records device media.

# Family Studio — Meeting Room Foundation

Family HQ → Family Studio → Start Meeting now opens `/profile?space=family-meeting`. The approved entrances retain their design. The new room has a Family name, meeting title, live participant count, profile cards and an always-accessible toolbar.

## Included behavior

- One active meeting per Family. The canonical Family Leader starts/ends it and can remove or mute participants. Starting also joins the leader; repeat starts cannot create duplicate active meetings.
- Members join/leave, and the shared roster refreshes every five seconds while the page is visible. A heartbeat every twenty seconds preserves participation. After ninety seconds without a heartbeat, a participant disappears until explicitly rejoining. A normal refresh inside that window preserves participation.
- The existing Family role resolver is reused. Current moderators are identified, but receive **no meeting management permissions**. Ownership transfer and membership departure apply to every server action without relying on cached profile flags.
- Removal prevents rejoining that same meeting. An ended meeting has no current participants. Stale actions target their original meeting ID and cannot end or join a replacement meeting.
- Microphone/camera controls are disabled placeholders, speaking markers are static, and the room explicitly says voice/camera are disconnected. Leader mute persists **coordination metadata only**, not real audio muting.
- No LiveKit integration, media capture, voice/video transport, screen sharing, recording, upload, file, archive or AI feature was added.

## Data and authorization

Migration: `supabase/migrations/20260912022823_family_meeting_foundation.sql`. The CLI-created migration was renamed to the exact version recorded by Supabase on deployment, keeping local and remote migration history aligned. SQL content is unchanged; the isolated database tests were rerun after the rename.

Two new tables live in the existing private schema with RLS enabled and no direct client table privileges. An authenticated public SECURITY INVOKER RPC calls a private, bounded SECURITY DEFINER function with an empty search path and explicit `auth.uid()`/Family-role checks. Anonymous callers cannot execute it. Family-row locking and a unique partial index serialize lifecycle changes and prevent competing active meetings. Existing Family, chat, wallet and membership policies are unchanged.

Live schema verification confirmed both private tables deny authenticated SELECT/INSERT, anonymous RPC execution is denied, and the public wrapper is not a definer. Security advisors report the intentional default-deny private tables as RLS-without-policy information; there are no client grants, and only the authenticated guarded function operates them. Performance advisors list the new FK indexes as unused before first use. No unrelated existing advisory findings were changed. References: [database functions](https://supabase.com/docs/guides/database/functions), [RLS without policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

## Verification

- Build: passed, Vite/PWA, 2,987 modules, 26 precache entries.
- ESLint: passed for all source and the new/changed test and preview scripts.
- Frontend regression suite: **143 passed, zero failed**.
- Isolated PostgreSQL tests using the actual migration and existing canonical Family-role function: **12 passed, zero failed**. Covers all roles, foreign Families, anonymous access, table grants, ownership transfer, departure, removal, mute, expiry, stale actions and lifecycle transitions. No live membership changes were used for these tests.
- Local browser fixtures: leader start/end, mute/removal confirmation, participant list, member leave/rejoin, member waiting state, desktop 1280x800, mobile 390x844 and Arabic RTL. No horizontal overflow: mobile document and scroll widths both 375px. Browser errors: none.
- Final JavaScript: `index-b66a72b5.js`; CSS: `index-d724c165.css`.
- The global floating install prompt is hidden only inside the meeting room so it cannot cover mobile controls. A regression test confirms it remains available on Profile and Studio.

## Release provenance

Build, test logs, hashes and screenshots are in `.vercel/family-meeting-release/`. The checkout preserves the unrelated existing changes already present in the previous production release. Only this meeting milestone is included in the implementation commit; the release is not a clean-commit-only build.

## Production

- Foundation commit: `b530556a85b9348e412f808b12fcbb00f7d0d27f`.
- Final frontend commit: `43a9ce2b5a8df33742ab963cac34d47618c6c708`.
- Deployment: `dpl_AdAtyZrRK982ZTnxaqfdqHcjmtZd`, **READY**, target **production**.
- Public alias: https://getfamo.com.
- Immutable deployment: https://famo-3bc34npds-famomediaproduction-1558s-projects.vercel.app.
- Inspector: https://vercel.com/famomediaproduction-1558s-projects/famo/AdAtyZrRK982ZTnxaqfdqHcjmtZd.
- At 2026-09-12 02:38:04 UTC, the public HTML, JavaScript, CSS and service-worker files exactly matched the final staged SHA-256 hashes. All 97 static files were verified at staging; seven Family/Profile/legacy routes returned HTTP 200 with the final bundle.
- Live entry: Joe's Family Badge → Headquarters → Studio → Start Meeting → waiting room → Start Meeting. Joe joined automatically and appeared as Family Leader. Refresh preserved participation.
- A fresh Google login as Hamada opened the same active meeting; Join showed both Joe and Hamada with the correct roles. Hamada could leave/rejoin and had no End/Mute/Remove controls.
- Returning to Joe through normal login exposed leader controls. Mute updated Hamada's shared placeholder state; Remove excluded him; End returned the room to waiting. A read-only database check confirmed the muted/removal/left flags and zero active meetings.
- A second short final-build smoke meeting verified the unobstructed toolbar at desktop 1280x800 and mobile 390x844, then was ended. Both test meetings are ended; no active test meeting is left behind.
- Final mobile document and scroll widths were both 375px. The install prompt was absent in the room and present again on Studio. Final browser error log: empty. No camera/microphone permission prompt appeared, and no media connection was made.
- Existing tabs activated the new service-worker build through normal refresh; no auth storage or service-worker cache was manually cleared. Joe remains signed in, the browser is back on Studio, and temporary viewport overrides were reset.

Final screenshots: `.vercel/family-meeting-release/production-active-desktop.png` and `.vercel/family-meeting-release/production-active-mobile.png`. Additional waiting, member and Arabic visual fixtures are in the same folder. Desktop/mobile checks use browser viewport emulation; physical-device acceptance remains with the user.

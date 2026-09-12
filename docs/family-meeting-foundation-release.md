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

Migration: `supabase/migrations/20260912021028_family_meeting_foundation.sql`.

Two new tables live in the existing private schema with RLS enabled and no direct client table privileges. An authenticated public SECURITY INVOKER RPC calls a private, bounded SECURITY DEFINER function with an empty search path and explicit `auth.uid()`/Family-role checks. Anonymous callers cannot execute it. Family-row locking and a unique partial index serialize lifecycle changes and prevent competing active meetings. Existing Family, chat, wallet and membership policies are unchanged.

Live schema verification confirmed both private tables deny authenticated SELECT/INSERT, anonymous RPC execution is denied, and the public wrapper is not a definer. Security advisors report the intentional default-deny private tables as RLS-without-policy information; there are no client grants, and only the authenticated guarded function operates them. Performance advisors list the new FK indexes as unused before first use. No unrelated existing advisory findings were changed. References: [database functions](https://supabase.com/docs/guides/database/functions), [RLS without policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

## Verification

- Build: passed, Vite/PWA, 2,987 modules, 26 precache entries.
- ESLint: passed for all source and the new/changed test and preview scripts.
- Frontend regression suite: **142 passed, zero failed**.
- Isolated PostgreSQL tests using the actual migration and existing canonical Family-role function: **12 passed, zero failed**. Covers all roles, foreign Families, anonymous access, table grants, ownership transfer, departure, removal, mute, expiry, stale actions and lifecycle transitions. No live membership changes were used for these tests.
- Local browser fixtures: leader start/end, mute/removal confirmation, participant list, member leave/rejoin, member waiting state, desktop 1280x800, mobile 390x844 and Arabic RTL. No horizontal overflow: mobile document and scroll widths both 375px. Browser errors: none.
- Final JavaScript: `index-44303282.js`; CSS: `index-d724c165.css`.

## Release provenance

Build, test logs, hashes and screenshots are in `.vercel/family-meeting-release/`. The checkout preserves the unrelated existing changes already present in the previous production release. Only this meeting milestone is included in the implementation commit; the release is not a clean-commit-only build.

## Production

The additive meeting migration was applied successfully. Frontend publication and authenticated live checks are recorded below after deployment.

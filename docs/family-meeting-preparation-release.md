# Family Studio — Phase 3: Meeting Preparation

Deployed to **https://getfamo.com** on **12 September 2026**.

| Release | Result |
| --- | --- |
| Source commit | `8647bc9672cece70a8f77bab7616fc3ccc851e24` |
| Vercel deployment | `dpl_4gmEQwnghfxKPDrXJmDiKkpRURse` — READY, Production |
| Deployment URL | https://famo-ratuh9evf-famomediaproduction-1558s-projects.vercel.app |
| Production alias | https://getfamo.com |
| Build | PASS — Vite production build and PWA generation |
| ESLint | PASS — all `src`, changed tests/verification tools, and Edge business logic; zero errors |
| Regression suite | **173 passed, 0 failed** |
| PostgreSQL regression | **25 passed, 0 failed** |
| Real Auth + LiveKit regression | **43 passed, 0 failed** |
| Release assets | 97 staged files verified; production HTML, JS, CSS and service-worker files match SHA-256 |
| Production routes | 7 routes returned HTTP 200 with the released bundle |
| Browser bundle | `index-d9ecec93.js` confirmed loaded in the signed-in production browser |
| Stylesheet | `index-67bb788c.css` |

## Delivered experience

Family Leaders can prepare a titled meeting, start it now, or choose a future date, time and IANA timezone. Upcoming invitations can be edited or cancelled. Starting opens the room; microphone connection remains an explicit Join action.

Studio and Family Chat use the same invitation feed. Cards show the title, Family, scheduled time and timezone, the viewer's local time when different, countdown, and Today / Tomorrow / Live Now / Meeting Finished states. Chat countdown copy includes the 30-minute and 5-minute states while the page is open. A scheduled time never automatically starts media: overdue invitations wait for the Leader.

Audience remains **Everyone in the Family**. Moderators Only and Selected Members are clearly marked for later; existing membership and meeting permissions are unchanged. No notification service, push, external invitation, calendar sync, screen sharing, uploads, recording, archive UI, tasks or AI was added.

The original Studio atmosphere and room layout remain. Upcoming Sessions now leads to the invitation section. Custom titles render during meetings in English or Arabic, including long titles. Old invitation links cannot join a different meeting.

## Persistence and access

- Migration: `20260912203728_family_meeting_preparation.sql`, applied to `wymywyrdahtahkfxxkkt`.
- Private preparation table stores title, UTC instant, original timezone, revision and eventual meeting association. RLS is enabled and browser table access is revoked.
- `family_meeting_preparation` checks current Family membership and resolves leader authority from the existing canonical role function. Create retries do not duplicate invitations; revision checks reject stale edits and cancellations.
- Prepared start is a service-only wrapper around the approved media gateway. It links the plan and writes the meeting title in the same transaction. Another active meeting, a cancelled plan or a finished plan cannot be overwritten or restarted by that invitation.
- `family-meeting` Edge Function **v4**, ACTIVE, JWT verification enabled. Existing LiveKit media grants and moderation delivery remain intact.
- Studio initially shows three cards with an expansion control; Chat shows up to two current invitations. At most 20 unstarted invitations can be pending. One finished card remains visible for 24 hours; stored titles remain available for a future archive milestone.

## Verification evidence and limits

Automated coverage includes DST gaps and repeated times, timezone round trips, midnight/date labels, countdown thresholds, stale requests, hidden-tab polling, unmount cancellation, member/moderator/no-Family rendering, escaping, leader controls, legacy active rooms, ownership transfer, leaving a Family, cancelled/finished invitations, and direct-access denial.

The live regression used three temporary authenticated accounts and a temporary Family against the deployed gateway. It verified scheduling without starting media, shared invitation visibility, editing/cancelling, exact meeting title, idempotent start, connection state, session refresh and fresh login. Two actual LiveKit peers transported and decoded **273 non-silent audio frames and 22 video frames**, then verified leave/rejoin, reconnect, mute, removal/token rejection, and end. Media was synthetic; this is not a physical microphone/camera or real-device test.

Cleanup was independently checked: **0 temporary Families, 0 temporary accounts, 0 temporary plans, 0 pending media actions** remained.

Browser checks used the real components in isolated fixtures at desktop and mobile sizes: schedule, edit, cancel, explicit early start, Start Now, live invitation navigation, member view, chat countdown, English and Arabic. Production was also checked in Joe's signed-in session: preparation form, responsive layout, HQ/Studio/Chat navigation and normal refresh. Existing service-worker caching required a second normal reload; the actual new script URL was verified afterwards. No test invitations were published to Joe's Family. Physical-device UAT remains the final user review.

The security advisor introduced no new warnings or errors. Its new informational [RLS-without-policy notice](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) is intentional for the private table: direct access is denied and checked RPCs are the only entry. The new creator index has an informational [unused-index notice](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index); it supports the creator foreign key. Existing project-wide security findings were unchanged and are outside this milestone. This is not a claim that the entire project's security audit is clean.

357 existing source files were byte-identical to the pre-change workspace snapshot. The seven changed existing source files and the new preparation components are scoped to this milestone. Unrelated workspace changes were excluded from the commit.

## Reproduce

```text
node --test tools/test-*.mjs
node tools/verify-family-meeting-db.mjs
node tools/verify-family-livekit-live.mjs --preparation
node tools/preview-meeting-preparation.mjs
node node_modules/vite/bin/vite.js build --outDir .vercel/family-preparation-release/build
```

The live verifier requires the existing authenticated Supabase CLI and local test dependencies; it creates and removes only its own fixtures. Credentials stay in memory.

Local evidence directory: `.vercel/family-preparation-release/` — build, lint, regression and live-test logs; database results; staged asset manifest; production verification; source comparison; desktop/mobile screenshots and deployment logs. Deployment is prebuilt from the verified output, not an unrelated workspace rebuild.

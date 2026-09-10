# Home Experience Review — Iteration 4

Date: 2026-09-10. Frontend implementation; Production acceptance pending.

## Changes

- Home previews play muted only while substantially visible, with no view-count writes from preview autoplay. They pause offscreen, in hidden tabs and around dialogs, and respect reduced-motion/data-saver preferences.
- Viewer starts playback independently of an idle preview. Manual Pause persists across viewer navigation until Play; position/mute/volume restoration stays separate from user playback intent. Explicit accessible Play/Pause accompanies native controls. Browser autoplay restrictions expose controls instead of claiming playback succeeded.
- Viewer shows creator avatar/name and available country, plus existing Follow RPC integration. Self-follow is omitted. Unknown follow state disables toggling; errors do not report success. Content actions remain tap-revealed, including Share.
- Fullscreen owns a same-URL history entry. Browser Back dismisses the viewer first. Local Back was verified; physical Android/PWA system Back still needs device acceptance.
- Unfinished video playback can be reopened from a dismissible Continue Watching card. Finished clips do not create the card. Home continues paging and checks new content every minute/foreground focus while no dialog is active, preserving the visible post anchor. No new backend subscription or service.
- Home preview height capped at 340px (40svh, minimum 210px), same width.
- Discovery gaps vary deterministically from five to eight posts per visit. Slots remain stable during pagination. Existing eligible People/Rooms ordering and card rotation retained; other discovery data sources remain future work.
- Share moved from overflow into feed and fullscreen action bars, reusing current share behavior; cancelled native sharing does not add a share.

## Preparation only

- draftMentions extracts plain @name draft tokens with Unicode support and excludes email addresses. It does not resolve users, add links or notify anyone.
- /tools/home-seed-preview.html is a local-only temporary numeric planning form for views/likes/comments/shares/saves. It has no backend imports, persistence or public-count override, and is not a Production route. It is not an operational admin permission system. Real admin metric adjustment requires separately approved, audited server authorization. No synthetic engagement is published.
- Existing optional series/episode/collection/creator-library metadata and future moment placeholders are preserved.

## Validation

- ESLint passed for src and changed tests/seed preview.
- 79 regression tests passed: feed eligibility, variable gaps, pagination stability, playback intent/resume/navigation, post actions/upload, profile location, privacy adapters and Admin Messages.
- Vite build/PWA generation passed (2,954 modules).
- Local video fixture: autoplay confirmed; explicit Pause followed by Next stayed paused; Play then Previous resumed automatically. Browser Back returned to the same fixture page.
- Local Home: creator country fallback verified (Salma/Morocco), viewer playing, Back removed the dialog, Continue Watching restored an advanced position. 320px document fits viewport.
- Read-only column-name inspection confirmed existing profiles country columns. No SQL writes, migrations, RLS or backend deployment. Supabase RPC usage follows the existing app contracts and official docs: https://supabase.com/docs/reference/javascript/rpc.

## Acceptance steps

1. On Android/iOS open Home. Visible videos animate silently; scroll them offscreen and confirm playback stops.
2. Tap a video. Confirm playback, creator image/name/country and appropriate Follow button. Tap for Like/Comment/Share/Repost/Gift/Save.
3. Pause, swipe to next video: it must remain paused. Press Play, then swipe: playback should continue automatically.
4. Press system Back: viewer closes, Home remains. Reopen and test the visible Close button too.
5. Leave an unfinished video and use Continue Watching; verify position. Dismiss the card and continue normal browsing.
6. Verify Share cancellation, comments, existing gifts and saves using normal account workflows. The agent did not send gifts, posts, follows or shared messages during smoke testing.
7. Browse several pages: varied 5–8-post discovery gaps, no fake events or seed counters.

Existing unrelated working-tree changes are excluded from this commit. Static deployment uses the tested current workspace, not a claim of a clean-HEAD-only build. Production evidence and screenshots are in the release report. Rollback is promotion of the preceding Vercel frontend release; no database rollback is needed.

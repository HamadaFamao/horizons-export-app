# Wall UX follow-up — local review

Presentation changes only; no backend, schema, RPC or query changes, no commit or deployment.

- PostCard: comments moved to a Radix bottom sheet with focus/scroll containment,
  fixed composer, existing replies and send handlers; the post translates up 24px.
- UserWall and ProfileSection: edge-to-edge mobile wall and shared media playlist.
- MediaViewer: in-page desktop frame, optional fullscreen, existing swipe/zoom,
  explicit focus restoration without scrolling.
- wall-experience.css and media-viewer.css: Famo colors, safe areas, reduced motion,
  mobile media width and sheet animations. Native video seek/volume controls remain
  accessible while playing. Text/profile padding remains inside each post.

Verified locally: 28 regression tests passed; Vite/PWA build passed (2931 modules,
index-6e999561.js). ESLint has zero errors with pre-existing effect dependency/ref
warnings in UserWall and ProfileSection. Repository diff check also reports an
unrelated existing whitespace issue in room/UserCardModal.jsx; left untouched.

Browser fixture at http://127.0.0.1:3002/user/123456: 390px viewport, post spans
available content width (left 0, width 375.2 vs client width 375); comments retain
background post; close restores exact scrollY (1235.20 before/after); draft remains
on reopening. Viewer close also preserves scrollY (887.20 before/after). Close
button receives focus instead of automatically opening the mobile keyboard.

Review on a real device: open comments halfway through the Wall, type a draft,
close/reopen, reply to an existing comment and submit using a test account; verify
keyboard does not cover the composer. Open media, swipe across loaded posts, zoom
images, test fullscreen/seek/volume, and close to the same feed position. Physical
swipe, mobile keyboard and device fullscreen still need real-device acceptance.
The local fixture uses mock data; no real comments were submitted in verification.

## Keyboard, fullscreen and playback polish

Implemented locally; no deployment, commit, SQL, backend or business handler changes.

- useCommentViewport tracks visible viewport resize/offset and focused composer.
  Keyboard mode keeps the composer at the visible bottom and the existing media
  above the sheet; the media node remains mounted. Closing restores feed geometry.
- Comments retain their scroll offset in the mounted PostCard and restore it when
  the portal returns. Existing loaded comments are retained during refresh, and
  comment/reply drafts are unchanged. Persistence is for this mounted feed session,
  not across a browser reload.
- Main actions: Like, Comment, Repost, Gift, Save. Existing eligibility rules for
  Gift remain unchanged. Repost uses its existing confirmation/write handler;
  Share link remains in the secondary menu using the existing share handler.
- Fullscreen hides viewer chrome/native controls until a tap; controls hide again
  after 3.5 seconds. Feed interaction buttons remain outside the media portal.
- Playback handoff preserves time, play/pause, mute, volume and rate between feed
  and viewer. Returning to a viewed playlist item restores its remembered state.
  Browser autoplay rejection leaves manual playback available.

Verification: 30 passing tests, including simulated keyboard viewport geometry,
feed restoration and pinch-zoom distinction. Core edited components/hooks have
zero ESLint errors; existing effect warnings in UserWall/ProfileSection remain.
Browser fixture verified Repost confirmation/cancel, draft retention, matching feed
scrollY 1574.40 before/after, and transfer of a video position back to the inline
player (5.06195 seconds, not zero). Fullscreen chrome hid and reappeared on one tap;
exit restored the viewer. No real comments or reposts were submitted.

Real-device acceptance still required: Android/iOS keyboard (including closing it
without closing the sheet), long comment-list scroll restoration, reply input,
landscape, native iOS fullscreen and playing/paused return before a video ends.
1. Scroll into a post, open comments, scroll to an existing comment and type.
2. Check media stays visible and input touches keyboard top without manual scroll.
3. Close keyboard, then sheet; reopen and check draft and comment reading position.
4. Play halfway through a video, open viewer/fullscreen and exit both; time and
   playback should continue, with the same feed position.
5. Tap fullscreen media: temporary controls only. Check seek/volume and auto-hide.
6. Check Repost in the action bar; Cancel must create nothing. Do actual repost and
   comment submissions only with the intended test account during acceptance.

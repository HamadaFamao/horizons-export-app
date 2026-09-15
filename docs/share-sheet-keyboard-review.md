# Share Sheet keyboard viewport fix — local review

Date: 2026-09-15. Not deployed; no commit created.

Cause: the approved sheet used layout-viewport bottom:0 and 100dvh without observing the smaller visual viewport when Android opens its software keyboard.

Change: useShareViewport follows the existing useCommentViewport/PkModal event pattern (visualViewport resize/scroll, window resize, focus events and optional VirtualKeyboard geometrychange). It measures height/offset, scopes CSS variables to the Share Sheet, and cleans up listeners/animation frames. No global page sizing, scrollTo, keyboard permission changes, fixed keyboard offsets or device-specific code.

While the keyboard reduces available height, the mobile sheet fills that visible space. Header/Close/Search are fixed within the sheet's flex layout; recipients can scroll inside the remaining space. Actions/privacy footer are temporarily hidden. Closing the keyboard restores the approved layout without remounting FriendsPicker or clearing its query/results. No changes to Connections, sharing routes, backend or access controls.

Verification:
- 15 tests pass: 11 existing sharing/Connections tests plus 4 viewport tests covering resize-only Android behavior, resized layout, overlay keyboard geometry, close/reopen, pinch zoom and listener cleanup.
- Scoped ESLint passes for useShareViewport and ContentShareDialog.
- Isolated Vite/PWA production build passes.
- Actual components with local fixture Friends tested at 320x740 and 390x844. A test-only visual viewport/keyboard simulator reduced visible height by half. Searching lai kept Laila visible and selectable. Result bottom was 259px versus visible bottom 370px/422px. Page widths remained 320/390. Query and result survived close/reopen; fixture page scroll stayed zero. Selection produced the existing Room/Post chat handoff.

Limits: simulator evidence is NOT physical Android Chrome/PWA verification. Actual IME timing, Android Back, installed-PWA viewport behavior and a scrolled production Wall must still be checked on the user's device before deployment. Do not call this production-ready/device-verified yet.

Review: http://127.0.0.1:31047/ (actual app). Fixture: http://127.0.0.1:31047/share-review.html (F2 simulates keyboard, F3 closes it; fake Friends only).

Device checklist: Share -> Find a friend -> type lai -> Laila visible/tappable -> close keyboard -> query/results retained and normal layout restored -> reopen -> no Wall jump. Repeat on 320/390 approximate widths in Chrome/PWA. No Production change is authorized until review.

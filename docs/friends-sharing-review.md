# Friends sharing — local implementation review

Date: 2026-09-15. Status: implemented locally; authenticated two-account acceptance and release review pending. No migration, Production deployment or commit performed for this change.

## Behavior

- Shared post actions (feed, profiles and viewer) and the Room share action open one reusable sharing dialog.
- Share inside Famo loads Friends from the existing Connections API. Selecting a friend opens their chat with a reviewable link; the user presses the existing Send button. Opening chat leaves the current page/Studio.
- The link is added to an existing composer draft rather than replacing it. A consumed navigation handoff is removed from router state. No automatic message is sent.
- Supported Famo links in received text open within the application. Sharing sends a generic label and route, not private captions or media URLs. Destination access checks still apply.
- Podcast sharing retains Copy Link and external sharing. Actual Podcast invitations now offer Friends first, retaining global search and the existing invitation handler.
- Family/Agency invitations offer a Friends picker that fills the existing Famo ID field; their existing invitation action and checks remain unchanged.
- Existing room-specific recipient invitations and Family meeting participant invitations keep their existing behavior. This is not a replacement for every invitation subsystem.

## Boundaries

No direct-send RPC, multi-recipient broadcast, new notification mechanism, Database or RLS change. Existing chat sending and its Block, DND and locked-chat checks remain in place. This work is not a certification of the existing chat backend's security; the previously identified backend security review remains separate.

The Friends filter searches loaded results; Load more fetches further pages. Empty, loading, retry and signed-out states are explicit. No demo Friends are shipped.

## Files

New: `contentShare.js`, `FriendsPicker.jsx`, `ContentShareDialog.jsx`, `SharedMessageText.jsx`, `test-content-share.mjs`.

Updated: `PostCard.jsx`, `RoomModals.jsx`, `StudioShare.jsx`, `CollaborationUserSearch.jsx`, `AgencyDashboard.jsx`, `ChatPage.jsx`.

## Verification

- 68 regression/unit tests pass, covering sharing routes, Connections and existing related social/creator behavior. The handoff regression includes a source-level assertion; it is not a browser end-to-end test.
- Scoped ESLint: zero errors, four existing hook dependency warnings in AgencyDashboard, RoomModals and ChatPage.
- Browser: actual local source loaded on port 31047; post Share opens the dialog and Share inside Famo displays the signed-out Sign in state. An older local port served a stale Service Worker bundle; a fresh port was used without modifying Production or browser settings.
- No real messages/invitations were sent during testing. Authenticated Friends selection, message delivery and recipient navigation still require two-account testing.

## Acceptance checklist

1. Sign in at `http://127.0.0.1:31047/` with account A. Use account B in a separate browser/device; A and B must follow each other.
2. Post → Share → Share inside Famo → B → Review in chat. Confirm the canonical post link appears in the composer without sending. Press Send; confirm one message arrives for B and opens the correct post.
3. Repeat for a Room and a Podcast session. A shared private session link must not bypass invitation checks.
4. Cancel the dialog and leave a prepared chat draft without sending: B must receive nothing. Reopening/back navigation must not append the same consumed share again.
5. Test an existing composer draft, an unavailable recipient, Block, DND and a locked chat; preserve current chat behavior. Simulate a failed send and confirm the draft remains editable.
6. Podcast Invite → choose Friend → verify the existing invitation center, accept/decline and seat workflow. Family/Agency Invite → choose Friend → verify the correct Famo ID before sending through its existing action.
7. Review on mobile and desktop, including a long Friends list, Load more, empty list and network Retry.

Release remains pending this review. Any future release must use the isolated scope because unrelated changes exist in the working tree.

## Share Sheet visual revision — 2026-09-15

Local only. Replaced the list presentation with one reusable mobile bottom sheet and a centered tablet/desktop dialog. Friends appear immediately in a horizontal avatar/name row; names stay on one line. Three icon actions reuse existing behavior. Podcast host Invite is provided through an extensible actions array. Other invitation pickers keep their existing layout.

No Connections Engine, Database, permission, privacy or route changes. Search remains a loaded-Friends Display Name/Famo ID filter, with pagination; it is not global search or server-wide Friends search.

Validation: 68 regression tests pass; scoped ESLint for the three changed JSX components passes without warnings; isolated production Build passes. Browser fixture uses actual sheet/picker components with mocked Friends, never real sends. Tested Post, Room and Podcast descriptors. At 320px and 390px document width equals viewport width; names are nowrap; horizontal recipient scrolling confirmed; Famo ID search narrows recipients; Room selection produced the expected chat route and contentShare state; Copy Link confirms success. Closing the fixture sheet preserves its route state. Centered layout reviewed at 1024px. Reduced Motion supported.

Outstanding before release: native Android/iOS external share completion, authenticated real-account delivery, and full route-specific scroll/playback restoration. In particular, the existing fullscreen PostCard action currently dismisses its media viewer before opening Share; exact return to the fullscreen viewer is not certified by this UI pass. Room sharing currently starts from the existing Room action modal. Do not call either path fully verified from the isolated component fixture.

Not yet integrated: dedicated Live sharing (no supported live descriptor/route added), standalone media entities outside existing Post routes, and invitation systems with recipient-specific access-grant behavior. Actual Podcast/Family invitations retain their dedicated handlers; sharing a link does not replace them.

Review at http://127.0.0.1:31047/ with a real account. Isolated visual fixture: http://127.0.0.1:31047/share-review.html . Fixture data is local-only and is not imported by the application. No deployment or commit.

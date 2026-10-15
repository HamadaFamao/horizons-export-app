# Equipped cosmetics: actual-page local session verification

Date: 2026-10-15. Base: b36d1d6. Local only; no deployment or cloud mutation.

## Result and change

Verified equipped frames, badges and chat bubbles on the actual ProfilePage, UserProfilePage, ChatPage and LiveRoomPage, including the actual Inventory / Bag modal. Found a pale timestamp on the outgoing cosmetic message bubble. ChatPage now marks message metadata; appearance.css makes its text inherit the approved bubble foreground with 0.75 opacity. Ordinary messages keep their existing style.

## Session and authority boundary

Disposable loopback PostgreSQL, GoTrue and PostgREST ran with the existing A11 composition, two synthetic non-Staff users (Cosmetic Aurora and Cosmetic Ocean), a private thread and a locked room. Actual AuthProvider and the page providers were imported; sign-in, sign-out and refresh used supabase-js and real local GoTrue. No fake auth hook or permission response was installed.

The local harness composes the existing require_viewer, session_ok and approved-room-event functions unchanged. The room fixture installer reported 690 existing functions preserved and 50 emoji catalog rows. No new Security contract or migration was needed this turn. Existing cosmetic inventory/appearance candidates were used only in the disposable database.

Ownership was seeded for these synthetic users; this run does not prove new award settlement. Fixture controls alter only named test users' photo settings, block relationship and room admission. The browser client targets its loopback origin, Vite ignores project environment files, and CSP restricts network connections to this origin. Random disposable credentials stay in the ignored runtime; evidence contains no passwords or tokens.

## Observed browser checks

- Owner and visitor profiles: Sovereign / Star Keeper for Aurora; Moonlight / Rose Voice for Ocean. Switching accounts changed the owner profile correctly.
- Private photo setting withheld the visitor's frame while retaining the independently authorized badge; a block withheld both. Unblocking restored permitted appearance.
- Private chat displayed each sender's own bubble and badge, and the counterpart's frame. Blocking removed all cosmetic decorations; no previous response reappeared.
- Actual locked-room admission through PIN, followed by sending synthetic local text, displayed the sender's correct frame, badge and bubble.
- Revoking Ocean's room admission reached the actual page's denied state: messages, decorations and composer disappeared. Switching to admitted Aurora displayed only Aurora's new message and appearance.
- Unequipping through the actual Bag removed the frame from the owner profile. Removing badge/bubble affected Aurora's messages while Ocean's items remained. Re-equipping restored them.
- Refresh token action followed by profile navigation retained the correct Ocean identity and equipment. Sign-out left no frames, badges or bubbles.
- Profile and private chat widths 320 / 390 / 1280 had no document overflow in the saved DOM measurements. Two final bubble foregrounds and their timestamps matched in computed style.

The browser JSON records direct DOM observations; assertions over these saved observations passed. Screenshots show the actual private chat, the room message after account switch, and the denied room state. They are synthetic local sessions, not Production or physical-device evidence.

## Validation

- cosmetic-appearance-ui.mjs: 8/8 passed, including stale response, lease expiry and account/context isolation.
- inventory-ui.mjs: 7/7 passed, including expired items, unavailable inventory and delayed reads/equip.
- design-render.mjs: 11/11 passed, including closed purchases and unpriced catalog entries.
- Actual Vite build: passed, 3263 modules; output hashes in evidence/build-hashes.json.
- Total focused automated regressions: 26/26. SQL authority files were unchanged; previous SQL suites were not represented as a new run.

## Practical limits

Local Realtime WebSocket and voice/SFU services were not provisioned. This verifies HTTP-backed authorization, approved room access polling and rendered local messages, not audio or cross-device broadcast transport. Private chat remained locked under its existing gift-unlock contract; stored synthetic messages were viewed, and no paid unlock or private-chat send was performed. No Production session was used.

Purchases remain closed. Ruby Heart was not modified, stopped or settled, and no real Coins, VIP or accessory reward was granted.

## Reproduce

Set COMPETITION_PG_BIN to the installed local PostgreSQL binary directory; Docker is required for local GoTrue/PostgREST. Run node tests/competitions/cosmetic-actual-pages-server.mjs in this checkout. Use the emitted loopback origin and its local controls. Routes import the actual application pages. Stop by entering stop on stdin (or the same-origin local stop control); normal shutdown removes this run's disposable services.

Evidence: [browser observations](evidence/cosmetic-actual-pages-2026-10-15/actual-cosmetics-browser-evidence.json), [private chat](evidence/cosmetic-actual-pages-2026-10-15/actual-cosmetics-chat-390.png), [room message](evidence/cosmetic-actual-pages-2026-10-15/actual-cosmetics-room-final-390.png), [revoked room](evidence/cosmetic-actual-pages-2026-10-15/actual-cosmetics-room-revoked.png).

# Equipped cosmetic appearance — local checkpoint

Date: 2026-10-15. Base: 8091943. Local implementation only; no deployment or Cloud writes.

## Implemented

- Owner and visitor profile: equipped avatar frame and badge. Owner presentation is gated on the loaded profile matching the current account.
- Private conversations: recipient header frame/badge, equipped badge and bubble on normal text/content-card messages. Existing message links and actions remain available.
- Voice-room chat: frame on the sender avatar, badge beside the sender name, and bubble around normal message text. Existing user-card navigation remains attached to its original button.
- Successful Bag equip/removal invalidates active appearance readers. No purchase/grant capability is added to a public surface.
- Only pinned catalog IDs, revisions and subtypes map to local artwork/styles; message metadata and arbitrary image/CSS payloads cannot activate cosmetics.

## Exact Security addition

Migration: supabase/migrations/20261015034432_cosmetic_appearance_privacy_local.sql.
One additive RPC, cosmetic_appearance_read(surface, context, targets), returning only equipped public presentation metadata. No private ownership IDs, grant receipts, competition IDs, or expiry history are disclosed.

The RPC reuses require_viewer, can_disclose, profile_photo_visible, connections_allowed and room_admission_access unchanged. It checks the live Auth session; actual thread membership; current room admission; message-sender membership of the requested room; account deletion/bans; both block directions; current catalogue status; award expiry/revocation. Frames additionally require photo visibility. Anonymous and service-role execution are denied; only authenticated callers can execute this viewer-scoped read.

The local fixture compares existing identity/admission/trial function bodies and ACLs before and after installing the new RPC. No existing Security policy, Gift settlement function or competition reward execution function is modified by this migration.

## Freshness and account isolation

No persistent appearance cache. Every request is bound to viewer, access token, surface, context and target IDs. Responses from older requests or disposed contexts are ignored. Responses carry a maximum 5-second lease (shorter for expiring awards), measured conservatively from request start. A refresh clears the previous appearance while revalidating; failures leave plain presentation. Refresh is requested every 4 seconds after completion and on focus/visibility/equip invalidation. Logout/account/route changes clear by context key immediately. Remote revocation may take up to the current 5-second lease to disappear; this is bounded freshness, not instantaneous push revocation.

## Verification

- SQL + real local GoTrue + PostgREST: **15/15 groups pass**. Includes actual local grant/equip/retry flow, public/private profile, hidden photo, both block directions, invalid/foreign thread, locked-room PIN admission and withdrawal, deleted target, blocked viewer, refreshed and logged-out tokens, retired catalogue and immutable receipts.
- Appearance renderer/controller: **8/8** (pinned design, stale/late response rejection, account/context disposal, short expiry and permission failure).
- Bag regression: **7/7**. Championship/Store design regression: **11/11**, including disabled unpriced purchases.
- Actual application Vite build: **pass**, 3263 modules. Main JS index-1f7e193b.js; CSS index-23ec2480.css. Hashes in build.json.
- Browser: shared presentation components at **320, 390 and 1280 CSS px**, no horizontal overflow, three bubble designs, hidden-photo and denied-access states; no captured console errors. Screenshots inspected.

Browser evidence uses an explicitly labeled synthetic local presentation harness, not a live authenticated browser session on the actual profile/chat routes. Authorization is tested independently through real local Auth and SQL. A future release still needs browser smoke tests on the actual authenticated surfaces after the local inventory and appearance migrations are approved for rollout.

## Scope / follow-up

Purchase remains unavailable. Ruby Heart has not been ended or paid out. No real user inventory or reward state was changed. Voice/emoji/system/gift message-specific renderers and entrance vehicle animation are outside this normal-message appearance integration. The existing private inventory and local cosmetic settlement bridge from 8091943 remain rollout dependencies; this checkpoint does not publish them.

## Files and evidence

Source: src/features/inventory/{appearance.js,useCosmeticAppearance.js,CosmeticAppearance.jsx,appearance.css,adapter.js}; src/pages/{ProfilePage,UserProfilePage,ChatPage}.jsx; src/components/room/RoomChat.jsx.
Tests: tests/competitions/cosmetic-appearance-{cases.mjs,ui.mjs,ui.test.jsx}; cosmetic-inventory.mjs; preview/{appearance-preview.jsx,main.jsx}.
Evidence: [SQL/Auth](evidence/cosmetic-appearance-2026-10-15/results.json), [UI](evidence/cosmetic-appearance-2026-10-15/ui-results.json), [browser](evidence/cosmetic-appearance-2026-10-15/cosmetic-appearance-browser.json), [build](evidence/cosmetic-appearance-2026-10-15/build.json).

![Local mobile preview](evidence/cosmetic-appearance-2026-10-15/cosmetic-appearance-390.png)

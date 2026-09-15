# Podcast Collaboration Phase 2 — Invitation Delivery

Status: implemented and deployed on 2026-09-15; awaiting user real-device acceptance.

## Confirmed diagnosis

Phase 1 persisted invitations but only loaded unexpired Pending invitations inside NotificationBell on a 15-second polling interval. There was no application-wide listener, no popup, no durable visible history and no host invitation-state view. The one production invitation found during diagnosis was revoked; its exact delivery timing cannot be reconstructed from that record. This report does not claim that every historical invitation request failed to insert.

## Delivery and states

- One authenticated, account-keyed provider runs across routes. NotificationBell and /invitations share the same data source. A recipient-only Realtime signal invalidates the authenticated API snapshot; reconnect, page visibility and a 30-second fallback reconcile missed events.
- Popup includes Host, title, time, Join Now and Later. Later dismisses locally for the browsing session without changing Pending. Invitation Center has Join, Decline and terminal history. Accepted invitations retain an Open Studio recovery action.
- Host sees Pending, Accepted, Declined, Expired and Cancelled, with Cancel for pending invitations. Realtime refreshes session state. Seat reservation remains in the existing serialized acceptance transaction; Connected is shown only when a LiveKit participant is present.
- Effective Expired is derived from invitation/session deadlines. Existing database revoked maps to Cancelled; no historical rows are rewritten. Session end cancels outstanding invitations. History returns the latest 100 records; it is not an unlimited history browser.
- Old clients retain pending-only API behavior. New clients explicitly request history:true. This permits rolling deployment and rollback.

## Sharing

Share replaces the visible URL. Copy Link and platform-native external sharing preserve direct links (clipboard fallback if Web Share is unavailable). Host Share inside Famo opens the existing invitation search. Guests can select a person and open a chat draft containing the link; they review and press Send using the existing chat workflow. This leaves the Studio. Existing block, DND, chat-lock and RLS rules remain in force. Sharing a Private link grants no new access.

## Database / Edge changes

Migration: supabase/migrations/20260915121954_creator_invitation_delivery.sql.

New public.creator_invitation_signals: one row per relevant user, UUID revision and updated_at, profile FK/PK. No title, host, session ID, token or other invitation content is exposed. RLS policy creator_invitation_signals_self grants authenticated SELECT only where auth.uid()=user_id. Browser writes and all anon access are revoked. Added only this table to supabase_realtime.

New private function famo_private.signal_creator_invitation (trigger-only, fixed search_path, no public/browser execution). Three triggers on collaboration_invitations, collaboration_members and collaboration_sessions invalidate relevant users in the same transaction, in deterministic user order. Existing Rooms/Family/chat tables and policies are untouched.

Updated famo_private.collaboration_api: opt-in history, effective status/time, host-only recipient state list and host-only cancel. Existing public gateway remains service-only. creator-collaboration Edge version 3 adds cancel to its action allowlist; existing JWT validation and media permissions stay unchanged. No new environment variables or Storage changes.

## Verification

- 18 isolated PGlite database scenarios passed: includes all 12 foundation scenarios plus cancellation/history, host-only control, expiry, recipient-only RLS, atomic invalidation and a verified rollback.
- 11 live checks passed with three dedicated disposable accounts: actual Realtime delivery, recipient-only events despite an unfiltered subscription, first-seat acceptance, immediate host status, offline durability, history, old-client compatibility, cancellation, REST isolation and forged-write rejection. Sessions ended and fixtures removed after tests.
- 48 existing Creator/Family/publishing/core/media regressions passed, plus five invitation-state tests.
- Scoped ESLint: zero errors, three pre-existing hook warnings (App, NotificationBell, ChatPage). New delivery components have no warnings.
- Actual component fixture browser tests: receive popup, Later preserving Pending, center navigation, Join Now route and cancellation removing popup. Fixture is clearly labelled and sends no real invitations. Physical Android/iPhone background behavior and native share-sheet selection still require real-device review.
- Security advisor scan did not name the new signal objects. Existing project-wide security findings are outside this milestone; no project-wide security-clean claim.

## Rollback

Revert frontend and Edge to Phase 1 first. Run supabase/rollbacks/creator-invitation-delivery.sql: restores Phase 1 API, removes the three triggers, signal function/publication member and ephemeral signal table. Actual invitations, members, sessions and all existing product data remain intact. Restoring the Phase 1 Edge allowlist removes cancel; Phase 1 backend visibility and permission rules are unchanged.

## Real-device acceptance

1. Host creates Private Podcast and invites a second signed-in account. Recipient remains on Home or another page. Popup should appear without opening a link.
2. Select Later: popup closes; Notifications → Invitation Center still shows Pending with Host/title/time. Join there; recipient navigates automatically and occupies the first free seat. Host sees Accepted and then Connected after RTC joins.
3. Invite another account and Decline. Both sides show Declined. Try host Cancel on another pending invitation; recipient loses the Join action immediately. An expired invitation stays visible as Expired.
4. Close Famo on the receiving device, send an invitation, reopen before expiry. It appears in the center. If expired/ended, the status explains why Join is unavailable. This is in-app delivery, not operating-system push.
5. Share → Copy Link / Share externally. Unlisted works by direct link without Discover. Private still requires an invitation. Host Share inside Famo sends invitations; guest Share inside Famo prepares a chat draft and does not auto-send or bypass chat permissions.
6. Check account switching, reconnect and duplicate taps. No invitation should appear for the wrong account, allocate two seats or silently disappear from history.

## Release evidence

- Deployment dpl_7kfAinenDjxfHkJPCPhe1nTrs51r is READY / Production. URL: https://famo-lspclrtuu-famomediaproduction-1558s-projects.vercel.app ; alias https://getfamo.com .
- Isolated build from Phase 1 Production source + scoped invitation files passed (3m10s). 32 precache entries / 6168.90 KiB. Main script /assets/index-f00187a9.js. SHA-256 matched local HTML, JS, CSS, manifest and Service Worker.
- The already-open browser tab initially kept the Phase 1 Service Worker; close/reopen is needed to activate this release in that situation. Cache architecture was not changed.
- Backend migration and Edge are deployed; pending unrelated CMS work remains excluded. No OS push infrastructure or private-chat backend changes were introduced.

Production browser verification also confirmed that the original cancelled invitation is visible with Host/title/time. A private QA session connected successfully; Share displayed all three options, Copy Link reported success, and Share inside Famo opened invitation search. No real-user invitations or chat messages were sent during browser verification. Native external sharing remains a physical-device acceptance item.

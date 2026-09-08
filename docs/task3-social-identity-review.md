# Task 3 — frontend review; security activation deferred

## Status

Frontend work is ready for review under the agreed split. No production deployment,
database mutation, environment change or Task 3 commit was performed. New API-backed
lists and collections require reviewed database endpoints before real-account use.
With flags disabled, these surfaces honestly display an activation message.
Privacy saves are account-scoped local drafts, not active protection.

## Delivered

- Video crash fixed: increment_post_view_with_cooldown returns no view_count.
  Preserve the count on cooldown/failure; increment only when confirmed. Handle
  rejected playback promises. Existing likes/comments/gifts remain unchanged.
- Shared media viewer for posts and galleries: native video controls, loading,
  retry, navigation, fullscreen request/fallback, swipe and image zoom. Opening
  the viewer pauses inline playback.
- Premium responsive Visitor Profile, social counts and media tabs. Existing
  Follow, Friend, Message, Gift, Report and Block actions retained. Room invitation
  uses the existing own-room lookup and private chat flow.
- Accepted friendship responses map to Friends; follow/block failures surface
  errors. Visitor photos load from the existing photos table, since the profile
  view has no photos column.
- Followers, Following, Friends and Mutual Friends routes with pagination,
  count/hidden/loading/error states. Prepared API uses shared accepted friends,
  never reciprocal follows, for Mutual Friends.
- Gallery grids support optional album metadata/filtering without inventing
  persisted album creation or modifying existing media ownership.
- Fourteen privacy interfaces and validated disclosure options. API failures do
  not fall back to raw reads. Server mode requires confirmed enforcement. Local
  drafts never automatically publish after activation.
- Shared identity across owner/visitor, Discover/Search cards, conversations,
  room members/previews and agency member/request displays. Existing family
  identity remains integrated; family membership behavior was not rewritten.
- VIP/Level display preserves existing entitlement values and XP calculations.
  Payment and VIP business logic were not changed.

## Main implementation files

- Pages: UserProfilePage, ProfilePage, SocialConnectionsPage, SettingsPage,
  DiscoverPage, SearchPage, InboxPage, MessagesPage and App route registration.
- Media: PostCard, UserWall, PhotoGallery, MediaViewer, media-viewer.css,
  profile/ProfileMediaGrid, profile/ProfileSection and lib/postMedia.js.
- Identity: ProfileIdentity, ProfileIdentityBadges, UserCard,
  hooks/useSharedIdentities.js, lib/lastSeenUtils.js, profile/social-identity.css,
  profile/visitor-profile.css, ProfileSocialSummary, OwnerProfileLinks,
  room/PeopleInRoomModal, room/UserCardModal, AgentDashboard, AgencyMembersSection.
- Social/privacy: lib/socialIdentity.js, lib/socialIdentityModel.js,
  profile/ProfilePrivacySettings and profile/InviteToRoomDialog.
- Verification: tools/test-post-media.mjs, test-social-identity.mjs,
  test-social-api.mjs, preview-social-identity.mjs, media-preview.html/jsx.

Earlier uncommitted Admin Messages changes were preserved and are not attributed
to Task 3.

## Verification results

- 28 passing regression tests: media 3, social model 5, social API 7 and existing
  Admin Messages 13. Scoped ESLint passed for changed application files.
- Final direct Vite build passed: 2930 modules; PWA service worker generated.
  Output: index-5c4edf71.js and index-e5a47dfc.css. The npm wrapper produced no
  Vite log, so Vite was invoked directly to verify an actual new build.
- Local browser: visitor layouts checked at 320/390px mobile and 1280px desktop,
  with no horizontal overflow. Country/membership metadata wraps at narrow widths.
- Actual PostCard fixture plays a vertical video with the current RPC response
  shape; pause and viewer handoff work without the missing-count crash.
- Media navigation, image zoom to 150%, missing-file error/retry, owner gallery
  opening and album filtering verified. Filtered viewer showed one item, 1/1.
- Lists load 24 then 30 unique cards; count-only/hidden states show no cards;
  errors show retry. Friend acceptance and invitation use mocks, not real sends.
- Privacy fixture has 28 controls; draft save/reload retains settings and clearly
  labels protection inactive. API tests reject incomplete profiles, unconfirmed
  enforcement and errors; shared identities batch at 100 items.

Reproduce automated checks:

    node --test tools/test-social-api.mjs tools/test-social-identity.mjs tools/test-post-media.mjs tools/test-admin-messages.mjs
    node node_modules/vite/bin/vite.js build

Browser tests use isolated local fixtures, not authenticated end-to-end tests.
Physical-device swipe/fullscreen and real-account integration remain acceptance
checks. No RLS correctness or production readiness of database changes is claimed.

## Deferred security work

See [security package](security-review/task3/README.md): additive API candidate,
restrictive-policy candidate, guarded rollback and security test matrix. Files
are outside supabase/migrations and have not been executed/database-verified.

VITE_SOCIAL_IDENTITY_API_ENABLED and VITE_PROFILE_PRIVACY_ENFORCED default false;
no environment values were changed. The server enforcement gate defaults false.
Do not enable it merely because SQL applies or the frontend builds.

Review legacy raw profile reads, views/SECURITY DEFINER RPCs, friend writes,
inverse relationship disclosure, Realtime and public Storage URL access before
activation. UI hiding and table RLS cannot revoke already public media URLs.
This remaining security work is deliberately reserved for the agreed session.

## Exact final review steps

1. Open the Visitor Profile at http://127.0.0.1:3002/user/123456 (fixture banner)
   and Owner Profile at port 3001; compare desktop and narrow mobile layouts.
2. Play/pause and seek video, open viewer, navigate, close, then use existing
   post actions. Check actual swipe/fullscreen on Android and iOS devices.
3. Open Photos, filter an available album, zoom and navigate. Use the port-3001
   /tools/media-preview.html fixture to check failed-media retry.
4. Open each social list. Fixture queries mode=count, mode=hidden and error=1
   exercise disclosure/error states; load more and check for duplicate cards.
5. Open /privacy on port 3002, save/reload a draft and confirm the inactive
   protection notice. Draft persistence is not server enforcement.
6. In the later security session, run the complete multi-account SQL/API/Storage
   matrix from the security README before any production activation.

Awaiting user review. No deployment, migration or next task has started.

## Frontend polish follow-up

- Visible audience/display labels and a loading announcement in Privacy; the
  inactive-protection notice and draft-only behavior remain unchanged.
- Responsive Album select with an explicit accessible name. Numeric/string album
  identifiers compare consistently; an unavailable selection returns to All media.
- Media status/zoom announcements, cancelled multi-touch gesture handling,
  single-video guidance, cleared stale fullscreen errors and safe-area notice.
- Keyboard focus styling on relationship navigation and wrapping of long errors.
- Rechecked 320px Privacy (28 controls, no overflow), album selection and viewer
  zoom locally. The 28 regression tests, scoped ESLint and final Vite/PWA build
  passed after these edits. git diff --check passed (line-ending warnings only).
- No backend/security package, environment, deployment or commit changes.

The current preview servers bind to 127.0.0.1: these URLs work on this computer,
not directly on a separate phone. Physical-device access must be arranged through
an agreed local-network preview or development workflow; no public preview or
production deployment was created in this pass. Fixtures demonstrate presentation
and mocked interactions, not real-account authorization or persistent server data.

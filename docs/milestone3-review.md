# Milestone 3 — complete frontend review and backend readiness report

## Release status

The expanded frontend is implemented locally and ready for review. The complete
security-enforced Social Identity system is NOT production-complete: relationship
RPC activation, expanded SQL/RLS, private media delivery and real-account security
validation remain in the separately reviewed backend phase. No deployment, commit,
database write, migration or environment flag change was performed in this pass.

## Coverage

| Area | Implemented frontend | Remaining validation/integration |
| --- | --- | --- |
| Visitor Profile | Shared premium profile identity; existing Follow/Unfollow, Friend, Message, Gift, Invite, Report, Block; shared-friend navigation | Real-account/device acceptance; backend privacy boundary |
| Relationships | Friends/Followers/Following/Mutual routes, navigation, pagination, loading, retry, count and hidden states | Reviewed RPC deployment. No fake real-account lists; demo data is isolated to local fixtures |
| Shared identity | Owner/Visitor, Discover/Search, Posts, Comments/replies, conversations, room members/previews and agency member/request displays use the existing shared badges or ProfileIdentity | Real-account cross-surface review; only supplied/authorized VIP/Level/presence is shown |
| Family | Existing Family presentation in AgencySection uses agency membership data; agency member displays already use the shared identity | No independent family-members route/schema exists in the inspected app; no duplicate family membership system was invented |
| Gallery | Shared viewer, optional album metadata/filter, lazy images, fullscreen, swipe, custom image pinch, double tap/click, zoom controls, resume last viewed image | Pinch/two-finger and native iOS fullscreen on physical devices. Albums are future-ready metadata, not album creation CRUD |
| Profile privacy | 18 normalized sections with audiences/disclosure controls; private-profile response renders a safe placeholder; incomplete enforcement replies rejected | All enforcement, raw read paths, views/RPCs and Storage remain backend work |
| Post privacy | Visibility, Comments, Gifts, Sharing, Saving draft UI and checked RPC adapter; existing live visibility UI remains separate | New owner-validated get/set RPCs, action enforcement and legacy visibility compatibility |
| Wall UX | Edge-to-edge media, bottom-sheet comments, keyboard viewport integration, retained drafts/scroll, playback handoff and immersive fullscreen | Real Android/iPhone keyboard/gesture acceptance |

Mutual Friends means shared accepted friend relationships, not mutual following.
Existing payments, gifts eligibility, VIP entitlements, chat and membership
business handlers were preserved. No new badge level is inferred when absent.

## Changes in this expansion

- socialIdentityModel.js: added profile/posts/comments/gifts, retaining the prior
  sections. Gallery uses the photos key. There are 18 sections and 36 UI selectors.
- socialIdentity.js: rejects incomplete expanded privacy replies; strips hidden
  profile data before returning to UI. No raw-read fallback is introduced.
- PostPrivacySettings.jsx + postPrivacy.js: five owner-facing draft permission
  controls, local account/post-scoped storage, explicit inactive notice and future
  post_privacy_get_v1/post_privacy_set_v1 contract validation.
- PostCard.jsx: shared author/comment/reply identity and an Interaction privacy
  menu entry. Existing post visibility and write handlers remain unchanged.
- ProfileIdentity.jsx: shared presence dot when a status is actually supplied and
  not withheld; no fabricated online or VIP state.
- MediaViewer.jsx: custom two-finger zoom bounded 1–3x, touch double-tap reset/zoom,
  and optional resume-last-media UI. PhotoGallery, ProfileMediaGrid and Owner
  Profile enable remembering the last item while that gallery remains mounted.
  This does not persist private media URLs to local storage or across logout/reload.
- UserProfilePage.jsx: explicit private-profile state from a protected API response.
- wall-experience.css: comment identity spacing and accessible privacy dialog.
- Tests: expanded social API checks and tools/test-post-privacy.mjs.
- New isolated owner-post preview: tools/post-privacy-preview.html/.jsx.

Previous Task 1/Task 2/Task 3 changes already present in this working tree were
preserved; this report does not attribute all uncommitted files to this expansion.

## Verification

- 35 regression tests passed (admin messages, media count, keyboard viewport,
  relationship/privacy model, social API, post privacy contracts).
- Full src ESLint check passed with zero errors. The project's npm run lint failed
  with 468 errors because eslint . also visits .vercel release bundles and archived
  Claude outputs/legacy Next routes outside src. This global check is not green;
  no unrelated archive cleanup or lint suppression was used to hide the failure.
- Vite/PWA production build passed locally. No built output was deployed.
- Local browser confirmed owner post menu -> Interaction privacy; all five
  selectors; Shared friends draft save with explicit unchanged-permissions notice.
- Local gallery selected image 2/2, closed, resumed 2/2 and double-click zoomed to
  200%. Profile Privacy displayed all 36 controls including new sections.
- Automated API tests reject inactive/unconfirmed/partial post privacy replies;
  reject partial legacy profile privacy; discard hidden profile identity/social
  payloads. No tests sent real messages, comments, gifts, reposts or SQL writes.

Commands:

    node --test tools/test-post-privacy.mjs tools/test-social-api.mjs tools/test-social-identity.mjs tools/test-comment-viewport.mjs tools/test-post-media.mjs tools/test-admin-messages.mjs
    node node_modules/eslint/bin/eslint.js src --quiet
    node node_modules/vite/bin/vite.js build

## Backend readiness and explicit limits

See [expanded backend contract](security-review/task3/milestone3-contract.md) and
[original security audit](security-review/task3/README.md). The original 14-section
SQL candidate is NOT sufficient for this 18-section scope. The new post RPCs are
frontend integration points, not deployed functions or a completed SQL migration.
Do not activate the old gate as though it protects the expanded features.

Flags remain false: VITE_SOCIAL_IDENTITY_API_ENABLED,
VITE_PROFILE_PRIVACY_ENFORCED, VITE_POST_PRIVACY_ENFORCED. Local drafts are never
automatically promoted to server settings. Backend authorization must constrain
direct APIs/RPCs, inverse relationships, Storage URLs, comments/replies, saves,
reposts and gift eligibility before any financial side effect. UI hiding is not
authorization, and previously public URLs require an actual media access rollout.

## Reviewer steps

1. Start node tools/preview-social-identity.mjs. Local fixtures run on 127.0.0.1:3002
   and are accessible on this computer only; they are not the production build.
2. Review /user/123456 and all four connection pages; test pagination and query
   modes mode=count, mode=hidden, error=1. Shared friends must never imply follows.
3. On the profile choose Photos, image 2, close, Resume last viewed media, zoom and
   navigate. On real Android/iPhone test actual pinch, double tap, panning and
   fullscreen return; keyboard/gesture simulation does not replace device testing.
4. Open /privacy and confirm all 18 sections and the inactive-protection notice.
   Save/reload local drafts; account changes must not reuse another account's key.
5. Open /tools/post-privacy-preview.html. Owner menu -> Interaction privacy. Set
   Comments to Shared friends and save the draft. Existing visibility still reads
   friends; the UI must not report the draft as activated protection.
6. Review shared author/comment identity and the prior Wall checklist. Then review
   the backend contract/security matrix before authorizing migrations or release.

Milestone 3 remains open for review and the backend/security phase; no claim of
complete production enforcement is made by a successful frontend build.

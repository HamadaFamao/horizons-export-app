# Famo Quality Gate — release 2026-09-14

## Approved behavior

- New accounts must supply a nonblank display name and profile photo before the application opens. No Later option.
- Existing accounts receive the same onboarding with Later. Browsing remains available; creating posts/photos/rooms and Family participation require completion.
- Existing/new classification uses immutable `auth.users.created_at` against the server cutoff **2026-09-14 14:35:45.643492 UTC**. It cannot be changed through profile settings or browser storage.
- Incomplete accounts are excluded from profile discovery. The account itself can still read/update its own profile; authorized staff retain management visibility.
- New rooms require a cover. Existing coverless rooms remain intact and receive an owner-only, dismissible reminder. Backgrounds remain optional.
- Admin Rooms quality filters: Missing Profile Photo (owner), Missing Room Cover, Ready (owner name/photo and room cover), Needs Attention.

This is a recognizable-profile quality rule, not identity verification, face recognition or full privacy enforcement. Existing nonblank avatar URLs are accepted; the migration does not fetch or verify every historical remote image. General Task #3B privacy work remains separate.

## Database changes and purpose

Migration `20260914143545_famo_quality_gate.sql`:

| Object | Change / future use |
| --- | --- |
| `famo_private.quality_gate_config` | New singleton configuration, RLS enabled, no client table grants. Stores rollout cutoff and operational enable flag. |
| `quality_enabled`, `quality_complete(uuid)`, `quality_existing(uuid)`, `quality_can_browse`, `quality_can_read_profile(uuid)` in `famo_private` | Shared authoritative predicates; future creation flows can reuse the same rule. SECURITY DEFINER helpers have an empty search_path and narrowly granted execution. |
| `famo_private.quality_status`, `public.profile_quality_status` | Own-account JSON contract: enabled, complete, existing, name, avatar_url, profile_exists. Public RPC is authenticated-only and SECURITY INVOKER. No arbitrary target-user argument. |
| `famo_private.guard_quality_create` | Write validation shared by four triggers. No ownership bypass or client service-role key. |
| `quality_post_create` on `posts` | BEFORE INSERT, validates author and authenticated actor. |
| `quality_photo_create` on `photos` | BEFORE INSERT, validates author and authenticated actor. |
| `quality_room_create` on `live_rooms` | BEFORE INSERT, validates owner/actor and cover. Does not rewrite ownership, lifecycle or LiveKit logic. |
| `quality_family_join` on `agency_memberships` | BEFORE INSERT/UPDATE, validates joining/reactivated/moved memberships; preserves departure and unrelated updates. |
| `quality_profile_read` on `profiles` | Additional restrictive SELECT policy. Existing policies retained; RLS not disabled. |
| `public.search_profiles_rpc` | Existing search contract retained; filters incomplete targets and new incomplete viewers. |
| `famo_private.family_role` | Existing membership records retained; incomplete profiles do not obtain a participation role. |
| `famo_private.admin_rooms_directory` | Existing authorization retained; adds owner avatar and server-side quality filters. |
| `v_profiles_discover`, `vw_discover`, `v_user_profile_with_wallet` | Existing columns/calculations retained; quality read predicates added. No wallet calculation changes. |

No existing room/chat indexes or constraints rebuilt. No account/room data cleanup, deletions, ownership transfers, or status changes. Existing Storage buckets and permissions reused. No Edge Function changes or new environment variables.

## Frontend

`QualityGateContext` controls new/legacy onboarding, retries and the session-scoped Later choice. Auth persistence and logout remain unchanged. `QualityWizard` uploads through `profile-photos` using existing image compression; saves only display name/avatar and refreshes the existing Auth profile. A successful upload is reused when profile saving needs retry.

Shared PostUploader prevents starting publication while incomplete; PostCard repost and CreateRoomModal also check the gate. Room creation uploads the cover before INSERT and reuses the attempt ID/upload on retry. Admin RoomEditor explains missing cover or incomplete owner. RoomCoverReminder opens existing room settings.

## Deployment and rollback

1. Captured and compared live definitions before changing them; no drift found.
2. Applied foundation with `enabled=false`; verified 251 profiles and 21 rooms retained.
3. Built an isolated release from the previously approved Rooms frontend, overlaying only Quality Gate files. App.jsx includes only the new provider wrapper/import. Unrelated pending Home, creative motion, System Inbox and OAuth workspace changes were not included.
4. Deployed frontend and verified SHA-256 equality for HTML, both JS bundles, CSS, manifest and Service Worker.
5. Applied `20260914144215_enable_famo_quality_gate.sql` after verifying the browser loaded the new bundle.
6. Repeated transaction-only Production SQL smoke checks and authenticated browser review.

Immediate rollback: `update famo_private.quality_gate_config set enabled=false where singleton;` This preserves all account, room and authored content data, and the compatible frontend reads the disabled state. Existing open clients refresh on focus/reload.

Full rollback: first disable, then withdraw the frontend if needed, then execute `supabase/rollbacks/famo-quality-gate.sql` in a transaction. It restores captured function/view definitions and removes only Quality Gate policies/triggers/helpers/config. Review definition drift before using a full rollback at a later date. No user-entered profile/photo/content data is removed. Preserve the pre-release Vercel deployment `dpl_DkWVdDKXPpviLG8ZQS1XSebchScP` as the frontend rollback target.

## Release evidence

- Production: https://getfamo.com
- Vercel deployment: `dpl_Gat9bb6ySeghz5N4p9xT88MYEDX4` — READY, Production alias assigned.
- Deployment URL: https://famo-n2jff4kpy-famomediaproduction-1558s-projects.vercel.app
- Main loaded bundle: `assets/index-cb0b2ddb.js`; secondary JS `index-5d11e1e9.js`; CSS `index-5fd029b2.css`.
- Build: passed, Vite/PWA; pre-existing large bundle size remains outside this task.
- ESLint: `eslint src tools --quiet` passed.
- Isolated database: 17 Quality Gate checks, including rollback; 18 existing Rooms foundation checks; 6 sequence checks.
- JavaScript: 6 Quality Gate behavior checks, 4 rendering checks, 7 LiveKit regression checks, 31 Family regression checks passed.
- Production SQL smoke: passed before and after activation using authenticated roles inside a rolled-back transaction. Existing incomplete account browsing works, post insertion is denied, discovery excludes incomplete targets, complete staff account and all directory filters work. No test account/room rows persisted.
- Layout review: original wizard component rendered in isolated static fixtures at 390x844 and 1440x1000; English and Arabic/RTL inspected. This is layout evidence, not a real registration/upload test.
- Real authenticated Production browser: complete manager session retained; Home, Rooms Management, quality filters and new bundle verified. Missing Cover returns 9 rooms; Ready returns 12; Needs Attention returns 9; Missing Profile Photo returns 2. Selecting an owner and submitting Create Room without a cover produced friendly guidance and retained the owner selection. The unsaved form was cancelled. No captured browser errors during this smoke test.
- Cache: one already-open tab initially retained the previous Service Worker bundle. Closing/reopening loaded the new version without clearing auth/session storage. Origin/CDN asset hashes matched. No caching code was changed.

Artifacts (local, not committed): `.vercel/quality-gate-release/{build.log,deployment.log,asset-manifest.json,production-assets.json,source-overlay.json}` and `.vercel/quality-family-tests.log`, `.vercel/quality-lint.log`.

## Final real-device acceptance

1. Existing incomplete account: sign in, confirm name preserved and Later visible. Choose Later, browse Home/Discover; attempt New Post, repost, Create Room and Family participation. Expect friendly completion guidance and no content/room created.
2. Complete that account with an actual photo and name. Confirm upload preview, save, then reload: wizard gone and creation restored. Confirm unrelated profile fields unchanged. Test a temporary connection failure and retry.
3. New registration after cutoff: missing photo/name opens the wizard with no Later. Direct navigation/back/reload cannot open normal app pages until completion.
4. Existing complete account: normal sign-in, Home, Messages, existing rooms and publishing remain available.
5. Room creation: without cover expect friendly guidance; with cover and an eligible complete owner, save and verify cover/Public ID. Background optional. Verify existing one-active-room constraint and Draft/Active/Archived behavior.
6. Existing coverless room: owner sees reminder; Later keeps room usable, Choose cover opens existing settings. Visitors do not see owner reminder.
7. Admin: exercise all four quality filters, search, Edit and Owner Selection on mobile/desktop.

Still requiring user/device acceptance: new real OAuth registration, an incomplete real account's complete upload/Later journey, and actual Android/iPhone keyboard/file-picker behavior. These have not been represented as completed live-device tests. No other roadmap task started.

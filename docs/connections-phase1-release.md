# Connections Phase 1 — relationship migration and release

Date: 2026-09-15. Project: `wymywyrdahtahkfxxkkt`.

## Behavior and scope

Directed `public.user_follows` is the canonical relationship source. Two opposite edges mean Friends. Unfollow removes only the caller's outgoing edge; friendship ends while the other follow remains. Block removes both directions and disallows new follows. No new friend request flow is introduced.

The seven accepted legacy friendships were retained as reciprocal follows. Migration added seven missing directed edges: 13 before, 20 after. All five pending request rows were verified unchanged. Their recipient can accept through the existing notification action, visitor profile, or own Friends page; acceptance creates both edges atomically. New requests are rejected. Old accepted rows remain audit data and are not consulted for friendship.

Followers/Following/Friends pages, profile counters and the media Follow button use the same Connections API. The shared `ConnectionUserCard` is also used in collaboration search, preserving Invite/Select behavior. Creator identity comes from the existing Creator Profile, never inferred from posts. Existing shared-friends navigation computes the intersection of the viewer's and owner's reciprocal friendships.

Connections lists are Public in Phase 1; Private remains future work. Profile privacy settings remain Draft. No claim is made that the deferred Task #3B privacy model is enforced.

## Database contract

`public.connections_v1(p_action text, p_body jsonb)`:

| Action | Body | Result |
|---|---|---|
| `stats` | optional `profileId` (Famo ID or UUID; default caller) | counters, `is_following`, `friend_status`, `user_id` |
| `follow` | `target` UUID, explicit `following` boolean | confirmed desired state and target follower count |
| `list` | `profileId`, `kind`, `offset`, `limit` | selected identity fields, relationship flags, pagination |
| `requests` | none | caller's existing incoming pending requests |
| `legacy` | `target`, `action` accept/reject/cancel/unfriend | validated compatibility operation |

List kinds: followers, following, friends, mutual. Page size defaults to 24 and is capped at 50. Identity payload excludes wallet balances and auth data. Blocked and incomplete/disallowed identities are excluded from public discovery lists; aggregate relationship counters describe the retained graph, so unavailable profiles can explain a counter/list difference.

Actor is always `auth.uid()`, not request JSON. Self-follow, blocked pairs, inactive/blocked actors, unauthorized request acceptance and direct browser relationship writes are denied. New follow requires the existing profile quality check. Legacy pending acceptance preserves the approved migration semantics.

RPC entry points are `SECURITY INVOKER`; validated privileged operations live in the unexposed `famo_private` schema with fixed empty `search_path`. No service-role key is sent to the client. A per-pair advisory lock serializes follow/block operations. Explicit desired state makes retries idempotent and avoids duplicate follow notifications.

## Migration inventory

Source: `supabase/migrations/20260915150248_connections_foundation.sql`.
Applied through Supabase MCP as `connections_foundation`, remote history version **20260915152121**. The remote timestamp differs from the CLI-created source timestamp; do not blindly push this file again or bulk-push unrelated pending migrations.

- Existing tables: `user_follows` data/grants/restrictive SELECT policy; `user_friends` browser mutation grants; `blocks` triggers. No posts columns or post policies changed.
- New tables: private RLS-protected `connections_migration_backup`; public RLS-protected `connection_signals(user_id,revision)`.
- New index: `connections_following_lookup(following_id,follower_id)` on the small follow table. Normal transactional index creation; no existing chat index rebuild.
- Policies: `connections_follow_visibility`, `connections_visible_signal`. Existing permissive SELECT policies remain, constrained by the new restrictive follow policy.
- Triggers: `connections_follow_signal`, `connections_block_signal`, `connections_block_guard`.
- Private functions: `connections_mutual`, `connections_allowed`, `connection_signal_visible`, `connections_signal`, `connections_block_guard`, `connections_stats`, `connections_command`.
- Public functions: new `connections_v1`; adapters replace `toggle_follow`, `handle_friend_request`, `get_profile_social_stats`. Only the Friends predicate changes in `get_user_posts`.
- Realtime publication: add `connection_signals` only. Signals expose no follow edge, actor, or invitation payload. Clients subscribe to the viewer and currently displayed owner IDs, debounce, reconnect, refresh on foreground/online, and use a foreground-only 15-second recovery fallback.
- Storage / Edge Functions / new environment variables: none.

Migration holds brief write-conflicting locks on follows, legacy friends and posts. It suppresses only backfill follow notifications and restores the trigger in the same transaction. The migration compares every existing Friends/Followers post audience before/after and aborts on any difference. Production had four Friends-only posts, no Followers-only posts, and no unmatched reciprocal pairs; the assertion passed. Pending rows were compared as complete JSON records, not only counts.

This preserves the existing audience during migration. Later explicit Follow/Unfollow/Block changes intentionally affect the canonical relationships used by Friends-only content. Existing broad posts SELECT RLS remains a known pre-existing Task #3B issue; this release neither fixes it nor represents a full privacy security certification.

## Rollback

`supabase/rollbacks/connections-foundation.sql` restores the exact captured original functions/grants and removes migration-added follows only when the relationship graph and legacy requests have not changed since migration. It refuses rollback after new relationships, unfollows, or answered requests rather than destroying user activity. After real activity, prefer a reviewed forward fix; any data rollback requires explicit review.

Frontend rollback target: previous Production `dpl_Kt8Bwm1yixKVmFGrn2TtN2BTNZiV` (Podcast stabilization). Legacy RPC adapters support old loaded clients. Reverting the frontend alone does not revert the canonical graph; old Add Friend attempts are intentionally rejected. Do not present frontend rollback as a full feature rollback.

## Verification

- Vite/PWA build passed from `.vercel/connections-release/source`, based on the previous Production snapshot plus ten explicit frontend files. Unrelated working-tree edits excluded.
- 63 Regression/Unit tests passed: Connections commands/reconnect/cleanup, social API, privacy Draft gates, country fallback, profile/media, publishing and Podcast stabilization.
- 18 PGlite Database scenarios passed: audience-preserving migration and atomic refusal on changed audience, accepted backfill, byte-for-byte pending preservation, idempotence, reciprocal friendship, request authorization, block, pagination, Creator profile, direct-write denial, JWT actor binding, signals, guarded rollback.
- 19 live Supabase checks passed using three disposable QA accounts, including actual Realtime delivery, SQL grants/RLS denial, Creator Profile integration and pending acceptance. All QA profiles/auth users/relationships/private Creator dependencies were removed. Live test script also produces a bounded cleanup SQL artifact and verifies cleanup.
- Changed-file ESLint: zero errors/warnings. Full release scan: 70 errors and 105 warnings; the same 70 errors exist in the baseline's two vendored `public/meeting-backgrounds/wasm/vision_wasm*_internal.js` files. Baseline had 107 warnings. No new lint errors. Full-project lint is **not** clean; no unrelated vendor/config cleanup was made.
- Supabase security advisor comparison: no new ERROR/WARN category findings from this release. One new INFO is the intentionally policy-free, inaccessible private rollback backup. Existing security findings remain outside this milestone. See https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy for this informational check.
- Browser fixture used actual React components with isolated mock data: accept request, immediate Friends/counter update, Unfollow, list navigation, visible failure and retry. Mobile iframe 390px (375px content area due desktop scrollbar) showed no document overflow. This is responsive browser verification, not physical Android/iPhone testing.

Test commands:

```text
node --test tools/test-connections-client.mjs tools/test-social-api.mjs tools/test-social-identity.mjs tools/test-profile-location.mjs tools/test-privacy-presentation.mjs tools/test-post-privacy.mjs tools/test-creator-entry.mjs tools/test-post-uploader.mjs tools/test-podcast-stabilization.mjs tools/test-podcast-media-recovery.mjs tools/test-creator-collaboration-core.mjs tools/test-creator-collaboration-media.mjs
node tools/test-connections-db.mjs
node tools/test-connections-live.mjs
```

The PGlite test uses the existing local test runtime under `.vercel/family-uat-tools`; Live tests require the authenticated Supabase CLI and existing project environment. Never run Live tests against another project. Credentials remain in memory and are never written into reports.

## Production deployment evidence

- Deployment: `dpl_Beu1n45e4TDdW5HFTJCsEnRAVSX6`, READY / Production.
- Immutable URL: https://famo-omd9e70xe-famomediaproduction-1558s-projects.vercel.app
- Production: https://getfamo.com
- Main entry: `/assets/index-09b61b15.js`; secondary JS: `/assets/index-8770fa00.js`; CSS: `/assets/index-1770a992.css`.
- SHA-256 verification passed for both JS bundles, CSS, HTML, manifest and Service Worker (HTTP 200; `must-revalidate` headers). Evidence: `.vercel/connections-release/production-assets.json`.
- Existing open tab initially loaded `/assets/index-91b75a22.js` through its old Service Worker. Closing the old Production tab and reopening loaded the new entry above. No cache/security settings or session persistence were changed. Users keeping an old installed PWA open may need to close and reopen it.
- Production browser smoke on the existing signed-in account: profile showed 4 Friends / 6 Followers / 4 Following; Friends page rendered four real existing friends, country flags, Creator identity, Following state and the still-pending legacy request. Followers rendered all six, including two one-way followers with Follow buttons. No browser console errors were observed in this flow. No real relationship was changed during this read-only smoke.

## Final device acceptance steps

1. Open your existing profile: verify old Friends are present without following again.
2. Open Followers/Following/Friends and another profile. Follow once; verify both accounts' counters update without refresh. Follow back; verify Friends on both accounts.
3. Unfollow from one account: Friends ends, the other person's outgoing follow remains. Reload and verify persistence.
4. Accept one genuinely desired pending request as its recipient: verify mutual follows. Decline/cancel another only if intended. Existing requests are preserved until acted on.
5. Test Block with designated test accounts: neither can Follow the other; no friend relationship remains. Unblock does not silently restore follows.
6. Verify a Creator appears with Creator badge, country and photo, and Podcast search still offers Invite.
7. Open an existing Friends-only post as an existing friend; confirm the migration itself did not change access. Do not interpret this as approval of all Draft privacy settings.
8. Disconnect/reconnect a test device and return to the foreground: counters recover without duplicate relationships or notifications.

Physical-device acceptance remains with the user. No subsequent milestone starts automatically.

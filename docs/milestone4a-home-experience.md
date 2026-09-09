# Milestone #4A — Famo Home Experience

Status: first Home Experience Review build. Frontend implementation; #3B remains deferred.
Date: 2026-09-09.

## Delivered

- Root Home is a content-first community experience, replacing the profile discovery grid. Existing `/home`, `/landing` and `/discover` aliases still resolve to Home.
- Slim, pausable Famo Moments ribbon. Eight-second rotation, manual next, pause on interaction/background, no auto-rotation with reduced motion. No fabricated live counts, birthdays or campaigns.
- Public text/photo/video posts with the existing PostCard, composer, comments and shared MediaViewer. Existing interaction RPCs are unchanged.
- Sparse contextual people/room invitations; at most two slots per 12 posts, one when only one source is available. Slot types freeze for the browsing session. Failed/late invitation sources cannot insert above the reader. New tab/reload gets a new presentation seed, not a recommendation algorithm.
- Multiple paths to people and rooms: ribbon, post identities, invitation cards, contextual links and Home Search. Existing global navigation remains available.
- Persistent Home Search icon opens an accessible dialog with working People/Rooms search, retry and empty states. Search does not occupy feed space.
- Owner composer entry points use the current PostUploader; guests enter the existing authentication flow.
- Home-scoped responsive layout, official logo, RTL copy, keyboard focus, reduced-motion rules and sticky controls. Existing global overflow wrapper is overridden only while Home is mounted.
- In-memory, account-scoped loaded feed retention for return navigation. Existing session video resume and playback bridge are reused. Post updates refresh only that public post rather than rebuilding the feed.

## Existing backend finding and read adapter

Read-only verification found `get_home_feed(integer,integer)` exists but fails with PostgreSQL `42702: column reference user_id is ambiguous`. No change was made to that function.

Home instead uses the existing PostPage-style authenticated/public Supabase client read path. Every posts request requires `is_public=true`, `visibility=public`, and `is_active=true`, ordered by created_at then id, in 12-row pages. Reads use the current RLS; permission errors fail closed. No privileged client, service-role key, SQL migration, policy change, or fallback after denial is introduced. Viewer likes/saves are queried only for that user and the returned page IDs. Existing post relation counts provide counters.

People use the existing `search_profiles_rpc`. Rooms use the current bounded `live_rooms` read shape. Each optional invitation source fails independently. Signed-in people invitations exclude the current profile using a single owner-filtered profile ID read. No simulation RPC is called.

These frontend filters are **not a claim that backend privacy is complete**. The previously documented #3B security work is still required. Pagination is a bounded chronological read, not a scalable personalized ranking service; a future server cursor/ranking endpoint can replace the adapter.

## Prepared, not live features

- Context keys: language, country, region, friends, interests, trending, global. Current order is explicitly labelled **Latest moments**.
- Module registry: people, rooms, live, championship, challenge, games, events, families, creators, rewards. Only backed people/room records are rendered now. Future categories must get verified sources and working destinations before activation.
- `HomeStories` accepts permission-filtered, unexpired photo/video records and reuses MediaViewer. The current stories adapter returns an empty array; there is no fake story content or backend implementation.
- Breaking moments accept id, title, internal href and expiry. Expired/invalid records are excluded; there is no new realtime subscription without an approved event source.
- Universal Search categories are recorded for future expansion. Only People and Rooms are live in this Home overlay; other pages keep their existing search behavior.

## Verification

- 70/70 focused regression tests passed, including 8 new Home adapter/presentation tests.
- ESLint: `src` plus `tools/test-home-experience.mjs` passed. Repository-wide generated/legacy lint debt was not expanded into this milestone.
- Vite Production build passed. Existing large-bundle architecture is unchanged.
- Browser checks: real public posts; People search; empty/loading states; 320px, 390px and 768px layout; desktop; initial hidden media controls and tap reveal; profile navigation/loaded-feed return; Search focus. Android/iPhone hardware acceptance remains the user's review.
- Existing guest Supabase warmup can log `bad_jwt: missing sub claim`. It is outside the Home adapter and was not changed.
- No posts, comments, gifts, payments, campaigns or test accounts were created for verification.

## Release and rollback

Publish only the built `dist` directory through the existing Vercel prebuilt static deployment process. The separate deployment verification artifact records the release URL, commit and byte-for-byte HTML/JS/CSS/PWA asset checks plus the Production smoke test.

Rollback: promote the previous known-good Vercel frontend deployment. No database rollback is needed. Preserve the existing PWA activation flow; validate actual loaded script hashes after reload rather than assuming CDN cache headers imply an old release.

Pre-existing unrelated working-tree changes are excluded from the Home commit. The previously approved Motion Design Specification remains the motion reference. This milestone now enters the first Home review; no #3B work is authorized by this release.

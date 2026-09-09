# Milestone 4A — Home polish, iteration 2

Date: 2026-09-09. Status: implemented; Production review pending.

## Scope

Frontend-only refinement of the existing content-first Home. No migrations, RLS, backend deployment, registration changes, or Task 3B work.

- Slim toolbar and Live Ribbon; removed the large desktop promotional companion.
- Shorter, full-width feed media previews. Immersive viewer and typing layout retain their existing behavior.
- Native horizontal, manually operated carousels: photographic People cards and landscape Room cards. Keyboard buttons, edge states, touch scrolling and reduced-motion support.
- People show available country information and timestamp-derived presence; missing timestamps are explicitly unknown.
- Discovery excludes missing/placeholder profile photos, missing room covers and room owners without photos. Broken images become neutral unavailable cards.
- Eligible module order advances on Home route return. Mounted feed slots remain stable while loading more posts.
- Lightweight breaking-moment presentation supports expiry, deduplication, a two-minute cooldown and at most two events per mount; defers during input, dialogs or background browsing.

## Data and limitations

Uses existing public post reads, search_profiles_rpc, live_rooms and profiles. Participant counts use count-only HEAD reads through the existing authenticated client. Live SELECT policies were inspected read-only: public unlocked active rooms permit authenticated participant reads. Count is displayed only for authenticated public-room viewers or the room owner; otherwise it is unavailable, never fabricated zero. A count failure does not remove an otherwise eligible room.

People and Rooms are the currently connected discovery sources. Games, championships, events, families and live broadcasts have no new adapters in this iteration. No invented activity is displayed. The breaking-moment hook is prepared, but the current adapter supplies no events; real-time event ingestion remains future work. Rotation is limited to sources that return eligible records. Country remains absent when no country was stored.

## Verification

- Vite Production build succeeded: 2,950 modules, generated PWA precache.
- ESLint: src and the changed Home test file, zero errors.
- Regression suite: 74 passed, zero failures. Includes feed filtering/deduplication, module spacing/rotation, photo eligibility, presence, event cooldown, media resume/navigation/actions, comments, post upload, location, privacy presentation, social adapters and Admin Messages.
- Local mobile browser: carousel advances; 320px viewport has no document horizontal overflow. Media preview height reduced without narrowing the feed.
- Production asset hashes, smoke test and screenshots are recorded in the release deployment report after publishing.

## Review checklist

1. Open Home on phone and desktop: compact ribbon, visible feed, no promotional side panel.
2. Scroll to People/Rooms: swipe sideways, test arrows and open existing destinations.
3. Check photos/covers, available country and presence, participant count or explicit unavailable state.
4. Open media and comments, close again; verify existing playback and feed restoration.
5. Leave Home and return: eligible module order refreshes, posts remain cached.
6. Confirm no synthetic event, game or championship claims appear.

Deployment uses the existing Vercel project with static Build Output only. Rollback is promotion of the prior frontend deployment; database rollback is unnecessary. Existing unrelated working-tree changes are not part of this commit.

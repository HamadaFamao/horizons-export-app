# Home Experience — Final Polish

Date: 2026-09-10. Frontend only; final user acceptance pending.

## Presentation changes

- Home media previews retain their width and use a lighter 200–325px height range (38svh). The typing layout keeps its existing override.
- People cards use pale green accents, framed photography, soft shadows, country and existing presence/last-seen data. Rooms use wider landscape cards, violet accents and clearer activity chips.
- Room activity comes from the existing `live_rooms.topic` field and existing owner Room Topic editor. It remains visible at zero participants. No new category or persistence contract was introduced. Truly inactive rooms remain excluded by the existing Home query; this work does not change room lifecycle behavior or validate backend triggers.
- Creator avatar, name and country form an accessible profile link in the viewer. Navigation remembers playback and replaces the viewer-only history entry, so Back returns to Home. Follow retains its existing integration.
- Continue Watching is smaller, with 44px minimum button targets. Existing playback intent, pagination and 5–8-post discovery rhythm are preserved.
- Games, Events, Live, Championships and Families are not connected Home data sources. No fake destination cards, counts or activities were introduced; their activation remains future scope.

## Verification

- 79 regression tests passed: Home eligibility/rhythm, playback intent/resume/navigation, media actions, comment viewport, post upload/privacy, profile location, social adapters and Admin Messages.
- ESLint for src passed; Vite production build and PWA generation passed (2,954 modules).
- Local browser: Salma video opened, creator profile link navigated to the correct profile, Back returned to Home with no remaining dialog. People cards verified on desktop and at 390px; no horizontal document overflow.
- Production hashes, smoke-test results, deployment URL and desktop/mobile screenshots are recorded separately in the release report after deployment.
- Automated browser viewport checks do not replace physical Android/iPhone acceptance. No posts, follows, gifts or room settings were written during these smoke tests.

## Final device review

1. Browse Home: check lighter previews, People/Rooms carousel spacing and horizontal touch navigation.
2. Open a video, tap creator avatar/name, then Back: verify correct profile and return to Home.
3. Pause, change video, press Play and close: verify manual pause, playback continuation and feed position.
4. Use and dismiss Continue Watching; verify it does not obstruct the main content actions.
5. Open an existing room with a saved topic; verify that activity is still shown when there are no participants. Owner editing remains through the existing Room Topic tool.

## Release boundary

No backend, database, RLS, Creator Studio or Task #3B changes. Commit contains only this scoped polish; earlier unrelated working-tree changes remain untouched. Deployment packages the tested current workspace, as in preceding releases, rather than claiming a clean-HEAD-only build. Rollback is promotion of the preceding Vercel frontend release; no database rollback is needed.

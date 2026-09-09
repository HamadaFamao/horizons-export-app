# Home Experience Review — Iteration 3

Date: 2026-09-10. Status: implementation complete; user Production review pending.

## Content-first changes

- Same feed width; photo/video previews now clamp to 220px / 43svh / 360px rather than 240px / 48svh / 400px. Viewer and keyboard layout are unchanged.
- First invitation follows six posts; later invitations follow eight more posts. A single eligible source appears only every twelve posts after the first six. Pagination never moves existing slots.
- Removed colored section frames and redundant carousel eyebrows. Short titles, larger gaps and accessible manual arrows keep photography central. People retain portrait cards; Rooms retain landscape cards.
- Module order advances on route return, and first visible recommendation rotates across already eligible records. No new ranking, eligibility or API changes; no live reshuffling while reading.

## Future preparation

HomeMomentPlaceholder provides explicitly labelled future-space variants for breaking/community moments, live events, trending activity, weekly championships and games. Local review: /tools/home-moments-preview.html. These are not inserted in Production Home and do not claim live activity, counts, dates, prizes or registration availability. Future carousels require real authorized data; this iteration does not claim Games/Events/Live/Championships are connected.

contentNavigationContext defines optional kind/id/title/href/position metadata for series, episodes, collections and creator libraries. It is separate from post identity and playback arrays. It does not invent routes, fetch data or grant access. Future adapters must resolve authorized containers and real internal routes before use. Existing viewers should keep their originating feed order; opening a series should explicitly establish a separate playlist context and preserve the return location. Episode order must come from backend metadata, not array position or creation time. Unknown/missing metadata means an ordinary post.

## Security and compatibility

No backend, database, RLS, permissions, payment, registration or Task 3B changes. Existing unrelated working-tree edits were preserved. Local preview tooling is not an entry in the Production build. No new autoplay, animation loops or global scrolling rules; existing reduced-motion carousel behavior retained in accordance with the official motion reference.

## Validation

- ESLint: src plus the changed test and preview files, zero errors.
- Regression tests: 76 passed, zero failures, including sparse module placement, record rotation without input mutation, navigation metadata validation, public feed filters, post upload, media resume/navigation/actions, privacy presentation and Admin Messages.
- Vite Production build and PWA generation succeeded.
- Local browser review: 390px and 320px, no horizontal document overflow. Preview media measured at 360px, carousel gap 16px. Future placeholder page visually reviewed at 320px.
- Production deployment, asset SHA-256 verification and screenshots are recorded in the release report.

## Acceptance review

Open Home on mobile/desktop, browse at least fourteen posts, inspect quieter People/Rooms, swipe the carousel, open/close media and comments, then visit Profile and return. Verify the feed stays primary and discovery order/cards vary between visits. Existing short feeds may show only one module by design. No fake future modules should appear.

Future visual variants: Games use compact arcade artwork; Events use editorial date/cover cards only with verified dates; Live uses cinematic cover cards only while confirmed active; Championships use podium accents only with actual competition data. These remain future connected experiences, not promotional fillers.

# FAMO public Championship presentation — 13 October 2026

The user-facing Weekly Gift Championship is reachable from the Home Championships card and the first Rooms Lobby carousel slide. The introductory page remains public and the first cycle remains unopened.

## Implemented
- Public Championships hub with a permanent Weekly Gift entry and Active / Upcoming / Finished sections.
- Weekly detail with Sender / Receiver tabs, a compact accessible explanation dialog, reward introduction, and empty leaderboard before launch.
- Active, scheduled and finished presentation through the existing approved-read adapter interface. Server-derived countdown, Gift artwork, Top 50, configured prize positions, own rank outside the displayed list and final/reward status retain their existing contracts.
- Rooms banner with separate contained Gift artwork, HTML title/countdown and a separate info action. Existing artwork banners use contained images rather than cropped images, with readable text below.
- Carousel has previous/next/dots and pause/play. Focus, pointer hover, hidden documents and reduced motion suspend autoplay.

## Boundaries
This is a frontend release only. Production CompetitionPublicBridge uses the closed adapter and exposes only the public introduction. It does not query Admin drafts, infer a schedule, generate ranks or award anything. The actual published-read authority must be connected before opening the first cycle. The configured Admin settings and Staff permission bridge are unchanged.

No SQL, Auth changes, Staff grants, Gift settlement changes, scheduler activation, budgets or reward execution. The higher-tier VIP contract remains closed. No first cycle was created or launched.

## Validation
- 9 browser scenarios including 36 responsive layouts in Arabic/English at 320, 390 and 1280 pixels.
- 5 additional interaction checks: server-time countdown ticks, modal holds autoplay, persistent pause, resumed autoplay, exact deadline display.
- Top 50 versus 10 Sender prize positions; Receiver has its separate 3-position synthetic configuration and no Coins.
- Local fixtures only; no test data is bundled.
- Production Vite/PWA build completed: 3287 modules, 45 precache entries.
- Exact built page inspected in Codex browser before deployment.
- Source isolation compares against the published Admin release dpl_6YVEkMejtQfsnFVujURaTLUyxPYe. Five shared UI files change; server/API deployment artifacts remain byte-identical.
- 144-file package. Main assets: index-b0eccd1c.js and index-fee772b5.css.

## Reproduction
Use the managed weekly-gift-continuation checkout. Run server/competitions/public-release/build-frontend.mjs, then build.mjs inside .vercel/competition-release/public-source. The public browser fixture is tests/competitions/public-preview on loopback port 4189; browser scripts use COMPETITION_PLAYWRIGHT and COMPETITION_BROWSER.

The build recipe applies only the App routes/provider, Home destination and DisplayLocation integration to the frozen published source, preserving newer independent Staff/Studio work.

Evidence: docs/competitions/evidence/public-presentation-2026-10-13. Deployment identity, live hashes and browser verification are recorded there after release.

## Published result
- Implementation commit: 6b8682f.
- READY deployment: dpl_3Mpp7nKedNC5mzMGV8AuvMXL3iGv.
- https://getfamo.com serves the new assets; five served artifacts match the frozen package by SHA-256.
- Actual browser initially loaded the prior service-worker bundle. One normal reload loaded index-b0eccd1c.js; the actual managed Home card then opened the hub and Weekly detail.
- Live Receiver selection and the explanation dialog verified.
- Rollback: dpl_6YVEkMejtQfsnFVujURaTLUyxPYe.

- Live Rooms banner opened Weekly detail. Actual user-facing page verified at 390 and 320 widths with no overflow; temporary viewport override restored.
- Production screenshots: screenshots/production-rooms.jpg and screenshots/production-page-390.jpg.
- First cycle stays paused; active countdowns and ranks were tested with synthetic local data, not actual competition participation.

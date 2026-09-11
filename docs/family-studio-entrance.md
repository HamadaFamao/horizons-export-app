# Family Studio — entrance review

Family Studio is the creative room inside Family Headquarters. The existing HQ Meeting Room preview becomes the Family Studio entrance; Start Meeting is a future destination inside the Studio.

Open the integrated route `/profile?space=family-studio` from **Profile → Family Headquarters → Family Studio**. It uses the exact same Family identity and existing profile loading flow as HQ. There are no new backend queries, permissions, database records, memberships or administrative variants. Members and leaders, including the official Famo Team when associated with a Family, see the same entrance. Nonmember direct links show the existing neutral Family state.

## Experience

- Welcome back. This is where your Family builds together.
- A warm studio illustration with an open notebook, coffee, a desk lamp, wall clock, creative board, comfortable seating and soft daylight.
- Eight future destinations: Start Meeting, Screen Sharing, Shared Files, Meeting Notes, Announcements, Members Online, Upcoming Sessions and Archive.
- Destinations are semantic articles marked Coming soon, without click actions or real room routes. No fake online counts, session schedules, messages or content.
- Back to Headquarters and the in-page Discover your studio anchor are the only Studio navigation.
- English and Arabic/RTL, focus on entry, keyboard-visible navigation focus and responsive layout.

## Motion

Only four illustration details move. The interface, text, cards and whole scene remain still.

- Lamp light gently warms once: 5.6 seconds.
- A notebook page gently lifts and settles once: 4.6 seconds.
- A small wisp of coffee steam rises and fades once: 5.2 seconds.
- The clock second hand advances five natural six-degree steps: 5 seconds.

The moment begins after 40% of the artwork enters the viewport, runs once per mount, and finishes within 6.1 seconds including delays. There are no intervals or replay timers. A hidden document or a change to Reduced Motion cancels the moment permanently for that mount. An initially hidden/reduced-motion environment stays static. CSS animation rules are gated by `prefers-reduced-motion: no-preference`. The scene remains complete and warmly lit without motion.

The observer uses the same subject-level, finite-moment approach established in Creative Worlds. Its tests cover viewport threshold, hidden documents, unsupported observers, reduced motion before and during playback, late callbacks, cleanup and no replay.

## Verification and preview

- Vite/PWA production build: passed, 2,972 modules.
- ESLint over application source: passed with no errors.
- Node regression suite: **103 passed, 0 failed**. Includes existing HQ/navigation/media/social tests plus ten Studio/motion tests.
- Browser checks: 1366 × 1000 desktop, 390 × 844 mobile, 320 × 740 narrow mobile, long Family name, Arabic/RTL, nonmember fallback, Famo Team fixture, HQ navigation and refresh.
- Narrow mobile heading and document have no horizontal overflow.
- Browser computed styles confirm one iteration for each environmental animation and no title animation. The OS Reduced Motion toggle and physical Android/iOS behavior remain separate device-review items; the controller and CSS behavior are covered by automated tests.

Run `node tools/preview-family-headquarters.mjs 3004`, then open:
`http://127.0.0.1:3004/profile?space=family-studio`.

The isolated preview contains clearly labeled fixture identities and does not load auth credentials or contact the backend. The fixture navigation supports HQ, Studio, team, nonmember, Arabic and long-name review. These fixtures are not part of the production bundle.

## Release status

The entrance is prepared for local design review and has not been deployed. Production remains on the previous Family HQ release.

The exact commit, build asset hashes, screenshot paths and deployment status are recorded in `.vercel/family-studio-release/DEPLOYMENT-REPORT.md`. Earlier unrelated workspace changes are preserved and excluded from the Studio commit; the build uses the current validated workspace.

No video calls, meetings, screen sharing, chat, uploads, files, archive, tasks or AI functionality is implemented. Start Meeting remains a visual preview for the next approved milestone.

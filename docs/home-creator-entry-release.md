# Home Creator entry — approved polish

2026-09-14. Frontend presentation only.

- Creator Studio card uses the existing optimized Podcast photograph, a broad creator-workflow subtitle, full-card link, stronger border and subtle shadow. Final size: 262 × 172px; slightly more prominent than the surrounding destinations without changing their ordering.
- English subtitle: Your ideas, in every format. Create & share.
- Arabic subtitle: أفكارك، بأي شكل. اصنع وشارك محتواك.
- New Post uses a writing icon and visible mobile label with a 66 × 52px touch target. Its existing /new-post destination remains separate from /creator.
- No changes to publishing, studios, drafts, APIs, database, route definitions or shared navigation behavior.
- Existing photo reused with lazy loading; no new image assets or dependencies.

## Verification

30 regression tests passed (Creator entry, Home experience, PostUploader). Scoped ESLint passed. Local production build passed. Local mobile 320/390px and desktop 1440px reviewed; no horizontal document overflow. Creator card opens Story workspace and New Post opens quick publishing. Tests did not publish public content. Phone review uses viewport emulation, not physical Android/iPhone devices.

Release uses the previously verified Creator Phase 2 source snapshot plus only HomePage.jsx, home-experience.css and ExploreFamoShowcase.jsx changes. Unrelated working-tree changes are not included in this commit or added to Production.

## Deployment verification

- Production: https://getfamo.com/
- Vercel READY deployment: `dpl_fXBVvYMiL2Mpm6tjSd2mWQLZMybv`.
- JS `assets/index-b9487633.js`; CSS `assets/index-c9e6321a.css`.
- 119 staged files verified against the local build; 17 critical Production assets matched SHA-256 and eight routes served the expected build.
- Existing browser initially used its old worker bundle. One normal reload loaded the new JS; no manual cache clearing was required.
- Logged-in Production smoke verified the new card/copy, Creator opening Story Studio and New Post opening quick publishing. No console errors observed in this smoke test. No public content submitted.
- Work complete; no next milestone started.

# Championship and Store design — Production release
Date: 2026-10-15 Europe/Oslo
Design commit: cf5edad
Final deployment: dpl_8s9iNbv98rQ9P9dFZkLST4JBMSmT
Deployment URL: https://famo-sti4tea4v-famomediaproduction-1558s-projects.vercel.app
Public surfaces: https://getfamo.com/championships/weekly-gift and https://getfamo.com/store
Loaded main: index-0de8b95a.js
Stylesheet: index-4a823a04.css
Rollback baseline: dpl_9kUeT8q6jWSoTDRt4SBycjAiE3JC
Release marker: competition-store-design-production-2026-10-15

## Result
Published the approved podium, responsive banners and Accessories design storefront.
Four frame designs show locked Rewards; two future Coins designs show Price coming soon. No Accessory purchase, claim, equip or grant action exists.
The existing protected Store route, hosted Competition/identity bridges, Premium ID routes and public feature configuration were preserved. The new Store's Premium ID card links to the existing /premium-id page; its existing economy was not modified. VIP still links to /plans.
Distinct Store hero/back CSS names avoid collisions with the existing Premium ID stylesheet.
Accessories are design previews only, not registered/granted server inventory.

## Isolation and verification
The live alias and HTML/asset/Service Worker hashes matched the recorded baseline before work.
Seventeen frontend/artwork files changed in the prepared Production source. App.jsx and AppHeader.jsx received only narrow integration edits because their Production variants have additional existing routes/bindings.
All non-dist deployment files, including API/server files, package dependencies and vercel.json, were retained byte-for-byte. No SQL, catalog, entitlement, wallet or Gift settlement mutation was performed.
29 focused automated tests passed (21 existing UI/acceptance, 8 design render), with scoped ESLint. The repaired Vite build completed successfully using the established Production build.mjs recipe. Required public configuration was checked against the verified old bundle and the repaired bundle; values were never logged.
Final live verification: READY deployment, matching getfamo.com alias, exact hashes for HTML, Service Worker, main/CSS/lazy asset and all six frame SVGs.
Identity missing-session and foreign-origin probes returned 401 and 403; cleanup without a secret returned 403.
Cron remains enabled at 17 3 * * * (03:17 UTC). No scheduled cleanup invocation was triggered by this release.

## Browser evidence
Actual loaded main matched index-0de8b95a.js.
Ruby Heart cycle 0a0226f9-89a7-4c54-ae57-2302b4c82cd5 displayed Trial round / Live now.
Senders before and after deployment: Lina 6, Hamada 3, hayah 1. All three protected profile photos and frame images loaded; canonical profile links remained present.
Receivers: Hamada 6, Lina 3, Mahmoud 1; all three photos/frames loaded, and the UI explicitly says Ranking only / 0 prize positions.
Store showed six designs, four Rewards locks, two unpriced offers and a preview dialog with only Close/Done, no purchase action. Premium ID link retained /premium-id.
Live desktop layout was verified at observed CSS width 1280 with no horizontal overflow. Attempts to apply 320/390 overrides to the background Production tabs remained at 1280; those measurements are NOT mobile evidence. Earlier local design checks at actual 320/390/1280 are in design-store-2026-10-15; no physical-device claim.
Final Store captured no errors from the new bundle. Competition logged one AbortError during Sender/Receiver switching; the next requested board completed with correct rows and images. Old cached-bundle errors and transient connection errors during rollout were distinguished from final asset/runtime checks.
Screenshots contain actual authorized rendered profile data; no auth tokens or private image URLs were exported.

## Corrected rollout incident
First attempt dpl_3XhkYS2vdcDp1whi1XAigiNh3q1N used a direct Vite command instead of the existing Production build.mjs and omitted public environment configuration. The deployed frontend failed to boot.
Immediately restored the baseline using the official Vercel rollback endpoint, then verified the alias and recovered Ruby Heart UI. No backend/economic data was changed.
Rebuilt with the unchanged Production recipe and added fail-closed public-configuration and browser-boot checks. Local exact-build and authenticated Vercel deployment URL both loaded Home without console errors.
After rollback, Vercel required explicit promotion. The corrected READY deployment was promoted using the official promotion endpoint. A brief alias-propagation asset mismatch was rechecked and all final public hashes matched.
Browser Service Worker initially retained older scripts; normal reload/retry loaded the verified final script without clearing sign-in.
First-attempt, rollback, corrected-package, promotion and final verification receipts are retained in evidence/design-release-2026-10-15.

## Protected competition operations
No competition end/cancel/publish command, gift send, budget write or reward execution was invoked.
The current Ruby Heart trial remains live. The next-cycle draft was not edited.
No server Accessory grant integration or purchase capability was added.

## Source and evidence
- server/competitions/design-release/{prepare,build,package,deploy,promote,verify}.mjs
- evidence/design-release-2026-10-15/preflight.json (exact prepared source hashes)
- package-v2.json (exact deployment artifact hashes)
- build-environment-proof.json and repaired-build-browser.json
- deployment-v2.json, promotion.json, verification-v2.json
- browser.json and rendered screenshots

Scripts retain overwrite guards and are tied to this checkpoint; do not blindly rerun historical deployment commands.
An existing unrelated gift-functions-before.sql change was left untouched.

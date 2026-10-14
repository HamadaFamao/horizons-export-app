# Championship podium and Accessories Store — local design checkpoint
Date: 2026-10-15 (Europe/Oslo)
Base: 1c6f9cf97cf8813a68ce10240fd6c23cb09833b7
Branch: codex/weekly-gift-continuation
Release marker: competition-store-design-local-2026-10-15

## Delivered
- Responsive horizontal Championship hero, Rooms carousel banner and Hub cards. Artwork uses contain; content controls height.
- Podium uses server ranks 1/2/3, first elevated in center, silver and bronze on either side; semantic list order stays 1/2/3.
- Actual reward positions 4–10 have rose borders and compact frames. Rank 11 onward remains ordinary. Winner tiers remain independent of the display limit.
- Animated float and wave rings, explicit Pause/Play and prefers-reduced-motion CSS.
- Existing identity privacy gate, canonical profile links, scores and own-rank behavior retained.
- Six original SVG frame designs shared by podium and Accessories: four reserved for Rewards; two future Coins designs with no assigned prices.
- Store route /store and header dropdown entry; category cards for Accessories, Premium ID, VIP, entrance vehicles and titles/badges. VIP links to existing /plans; other future collections show Coming soon.
- Accessories filters and accessible detail dialogs. No Buy, Grant, Claim or Equip path.

## Approved price decision
User requested presentation only until prices are defined. Unpriced items say Price coming soon. Rewards show a lock and Rewards. No price, purchase or economy authority was invented.

## Evidence
- 21/21 existing UI model / acceptance tests passed.
- 7/7 new render tests passed: ranks/winner separation, Receiver tiers, identity gates, canonical paths, small leaderboards, Store offers and artwork integrity.
- Scoped ESLint passed.
- Final direct Vite build passed (3253 modules, 38.60s). Main asset index-5bf76c0c.js; stylesheet index-580b910a.css.
- Browser responsive checks at 320, 390 and 1280 CSS px. Arabic RTL, sender/receiver switch, own rank outside top 50, animation pause, filters, detail dialog and Rooms navigation checked.
- Fixed a 320px modal sizing overflow and podium label overlap found during browser review; corrected views rechecked.
- Reduced-motion CSS implemented; OS reduced-motion preference was not emulated in the browser.
- Store console had no captured errors. Championship preview retained an existing HomeShowcaseView React key-spread warning encountered while traversing Home; no runtime failure observed.
- Screenshots and measurements in evidence/design-store-2026-10-15. Names, initials, points and cycles in these screenshots are synthetic local fixtures.

## Boundaries
No deployment, Supabase migration, catalog write, account mutation, reward execution or competition lifecycle mutation was performed.
The active Ruby Heart experiment and saved next-cycle draft were not modified.
The design manifest preserves stable artwork IDs/revisions/hashes; it is NOT the server's virtual-item catalog. Frames are not yet granted, owned, equipped or selectable as real server rewards. Future integration must register approved Accessory catalog records and use the existing server grant/ownership guards. This change does not alter Security.
No purchase implementation is enabled before approved prices.
Existing unrelated gift-functions-before.sql work was preserved and excluded.

## Local review
Run: node node_modules/vite/bin/vite.js --config tests/competitions/preview/vite.config.mjs
Championship: http://127.0.0.1:4178/championships/local-rose-week?lang=ar
Store: http://127.0.0.1:4178/store?lang=ar

Reproduce tests:
- node --test tests/competitions/ui-model.test.mjs tests/competitions/acceptance-ui.test.mjs
- node tests/competitions/design-render.mjs
- node node_modules/vite/bin/vite.js build

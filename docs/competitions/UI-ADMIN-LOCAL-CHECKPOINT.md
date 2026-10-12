# FAMO WEEKLY GIFT CHAMPIONSHIP — UI / ADMIN LOCAL CHECKPOINT

> October 12 follow-up: see [local continuation](CONTINUATION-2026-10-12.md) for Admin leaderboards, refresh/race handling, Gmail findings and fresh browser evidence. The original checkpoint below remains historical evidence.

2026-10-06 · LOCAL ONLY · Branch: `codex/weekly-gift-championship`

`WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

Local User/Admin surfaces are implemented and tested against an explicitly synthetic adapter. Real backend integration remains unavailable. No Cloud mutation or deployment was performed.

Pinned checkpoint tag: `codex/competition-ui-admin-local-20261006`. The annotated local tag points to the checkpoint commit; exact source/evidence paths and content hashes are in [the file manifest](evidence/ui/checkpoint-files.json).

## Implemented surfaces

- Home's existing Championships card now opens `/championships`. The Hub separates Active, Upcoming and Finished/Archive sections. Weekly Gift is the first supported competition type.
- `/championships/:competitionId`: featured Gift artwork/fallback, title/status, explicit period/timezone, server-sampled countdown, keyboard-operable Sender/Receiver tabs and Rules/Rewards disclosure.
- Bounded Top 50 default; visible prize zone is driven by configured tiers, not display limit. Sender ranks 1–10 have prize styling; ranks 11–50 explicitly say they are outside prize positions. Current-user rank appears separately, including sample rank 57.
- Sender and Receiver rewards render separately. Receiver fixtures have no Coin rewards. Six reward families render with artwork or type placeholders.
- Finished/pending/final/archived/cancelled states. Pending results remain provisional. Only final uncancelled results show Winner markers. Archived cancellation retains cancellation semantics and never displays a winner list.
- Rooms promotion is composed into the existing DisplayLocation → RoomsBannerCarousel path, opens the active Weekly Gift directly, and disappears when the sampled deadline is reached or discovery becomes unavailable. Other slideshow cards remain in the same carousel.
- English/Arabic and RTL, responsive forms/tables, empty/loading/error/unavailable states, safe missing-artwork fallbacks.

Gift symbols, competitor identities, reward values and dates in screenshots are synthetic UI fixtures, not a new catalog, Production configuration or real results.

## Admin parity

The application route `/admin/competitions` remains inside the existing protected Admin layout. The new menu item exposes only an unavailable shell until an approved adapter is installed. Existing Auth/Staff authority code and permission tables/RPCs are unchanged.

The isolated local preview exercises the same editor without importing Auth or pretending to be Staff:

| Area | Local editor behavior |
|---|---|
| Draft creation/editing | New draft, edit/save in preview memory, revision display, unsaved-change warning, conflict/error feedback |
| Details | Title, Weekly Gift type, start/end UTC inputs, display timezone, eligibility notes |
| Banner | Approved/local image URL and description, image preview; important promotion text stays HTML |
| Gift selection | Active catalog pool checkboxes, disabled inactive Gifts, featured selection, specific-week override |
| Winner positions | Independent Sender/Receiver rank ranges; overlap validation; display limit separately configurable from 50–200 |
| Rewards | Coins; VIP level/days; Vehicle, Accessory, Profile Frame, Title/Badge selected from a catalog with pinned revision and optional duration |
| Preview | Rules, Gift, per-mode reward packages, configured position ranges; missing artwork remains explicit |
| Lifecycle/history | Cycle list and statuses, read-only published/final history, original Gift snapshots |
| Authority | No Publish, Grant or Settle controls; explanatory external gate state |

Saves in the preview are not real authenticated operations. Replacing the adapter must preserve approved server authorization and validation; the UI capability flag is not security.

## Browser and mobile evidence

[Browser result record](evidence/ui/browser-results.json). Headless Microsoft Edge with Playwright, actual rendered shared components and real interactions. Every external request was blocked; no attempted external page request or runtime exception was recorded.

- **14/14 model/adapter tests passed.**
- **14/14 browser scenarios passed.**
- **14 layout checks passed:** Hub, Weekly page, Admin and Rooms at 320, 390 and 1280 pixels, plus Weekly/Admin RTL at 320.
- No horizontal document/control overflow at tested widths. Rooms title/CTA/text remain at least 20px inside the new banner's bounds. The title's light color is checked against inherited container styles.
- Browser checks cover Home navigation; 50 vs 10 distinction; own rank; Sender/Receiver switching and keyboard tabs; quantity/cutoff rules; Gift/reward rendering; lifecycle/final/archive/cancelled behavior; Admin create/edit/save, all six reward kinds, overlapping tiers, pool/override and read-only states; Rooms navigation; unavailable/error/missing records.
- Focused ESLint passed for changed application modules.
- Existing Vite/PWA production build passed. The unchanged `npm run build` wrapper references missing optional `tools/generate-llms.js` and shell command `true`, which fails under Windows cmd; the exact Vite/PWA build stage was run directly with `node node_modules/vite/bin/vite.js build`. No unrelated build-script change was made.
- The built application bundle contains none of the distinctive mock fixture IDs/titles. The preview is a separate development entry under tests, not a production runtime mode.

Screenshots inspected after capture:

| Evidence | Screenshot |
|---|---|
| Hub / sections | [1280px](evidence/ui/screenshots/hub-1280.png), [390px](evidence/ui/screenshots/hub-390.png) |
| Weekly page / Gift / countdown | [1280px](evidence/ui/screenshots/weekly-1280.png), [320px](evidence/ui/screenshots/weekly-320.png), [390px](evidence/ui/screenshots/weekly-390.png) |
| Own rank outside 50 | [320px](evidence/ui/screenshots/own-rank-320.png), [390px](evidence/ui/screenshots/own-rank-390.png) |
| Winner boundary at 10/11 | [390px](evidence/ui/screenshots/winner-boundary-390.png) |
| Receiver / Arabic RTL | [320px](evidence/ui/screenshots/receiver-rtl-320.png) |
| Rules and configured tiers | [1280px](evidence/ui/screenshots/rules-rewards-1280.png) |
| Finished results | [1280px](evidence/ui/screenshots/finished-1280.png) |
| Admin editor | [1280px](evidence/ui/screenshots/admin-editor-1280.png), [320px](evidence/ui/screenshots/admin-320.png), [390px](evidence/ui/screenshots/admin-390.png) |
| Admin complete reward preview | [1280px](evidence/ui/screenshots/admin-reward-preview-1280.png) |
| Existing Rooms slideshow integration | [320px](evidence/ui/screenshots/rooms-320.png), [390px](evidence/ui/screenshots/rooms-390.png) |

The screenshots/test app use an isolated preview shell. Main application route wiring was source-checked and compiled, but real authenticated Home/Rooms/Admin sessions were not exercised. These are emulated viewport results, not physical-device or Production acceptance. Real profile privacy, Staff authorization, source completeness and economic atomicity remain untested external integrations.

## Mock boundaries and remaining gates

[Adapter interface and mappings](ADAPTER-INTERFACE.md) define the replaceable read/draft interface. The default application adapter is unavailable and rejects writes; the local mock does not implement Gift settlement, Staff checks, VIP granting or Wallet credit.

The accepted schema and migration are unchanged. Draft aggregate fields map to existing cycles/reward_tiers/gift_pool; the override hint is not a new column.

External dependencies remain exactly:

1. Canonical trusted `settled_at` and stable source identity/quantity under the accepted successful-settlement cutoff.
2. Approved Staff Competition permissions.
3. Approved server-side reward grant execution, including durable grant identity and atomic reward mutation/receipt.

There is no new VIP decision to approve. No real settlement or VIP adapter was implemented. The original Rooms carousel component/CSS are unchanged; the global sizing/cropping work remains a Final Polish item.

## Run locally

See [test and preview instructions](../../tests/competitions/README.md). The local preview is served at `http://127.0.0.1:4178` with no Cloud adapter. Reloading resets synthetic edits.

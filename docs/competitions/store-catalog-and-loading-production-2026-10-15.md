# Store catalog and progressive Championship loading — Production checkpoint

Deployment: dpl_6cVqeWoYpkwZhBifff6SdwFS2qyN. Previous rollback: dpl_8s9iNbv98rQ9P9dFZkLST4JBMSmT.
Served and browser-loaded main: index-c0bd53ac.js; CSS: index-2e8d1d67.css.
Supabase migration: 20261015003309_competition_store_catalog, explicitly approved by the user and applied.

## Delivered
- Championship scores appear immediately after their authoritative RPC; server-context identity reads overlap with it instead of blocking the score surface. Authorization freshness starts at the original read time; no cross-account cache or extra privacy lifetime.
- Refresh keeps only still-valid identity fields until their unchanged deadline. Cancellation prevents old mode/account responses attaching; revocation remains closed.
- Profile Store card has only Store. Floating Back to Profile returns to /profile.
- Accessories tabs: Frames, Badges, Chat bubble. Cosmetic/vehicle collections group Rewards, VIP exclusive, and unpriced for-sale designs.
- 16 original pieces: 7 frames, 3 badges, 3 chat bubbles, 3 entrance vehicles. Original SVG sources and contract-valid 480px PNG assets with SHA-256 manifests.
- Admin catalog picker uses actual server-returned catalog identities and pinned revisions, with image cards and acquisition filters. No client-generated reward authority. Chat bubbles map to Accessory rewards; badges to Title / badge; frames are catalog Accessories; vehicles to Vehicle.
- Existing Premium ID and VIP destinations remain available. New cosmetic purchases, ownership, equip, motion and cosmetic grants remain unavailable; VIP levels/prices were not invented.

## Verification
60 focused automated tests passed (11 render, 17 progressive/privacy, 32 transport/retry/media). Local disposable PostgreSQL suite passed for all 16 items, asset manifest validity, typed reference/revision checks, idempotent replay, conflicting identity, immutable revisions and denied client roles. Scoped lint and Production build passed.
Local browser: 320/390 widths, no horizontal overflow, floating navigation, all collections, dialog. Local Admin saved one test draft with frame, bubble, vehicle and badge and previewed all four. Desktop Production: 1280, loaded artwork, no overflow; Profile navigation and exact Store title verified.
Live Admin: 10 Accessory/Chat bubble thumbnails loaded from the new server catalog. An unsaved preview selection was removed and discarded; existing draft remains revision 3, Save disabled. Live recipients/senders have correct names, photos, profile links and scores. One observed tab switch showed sender scores within 1148ms, names within 2733ms; receiver scores within 1181ms, names within 3070ms. These include browser-tool overhead, not controlled benchmarks or guarantees.
Production SQL: 16 active cosmetic catalog entries; both private functions retain postgres-only execute ACL. Grant availability is false for all items. Ruby Heart remains active, Gift 90, no cancellation, zero grant records and zero receiver prize tiers. No Gift sends, cycle operations, budget updates or reward execution occurred.
API/server files unchanged byte-for-byte. Identity missing session 401, foreign origin 403; cleanup unauthenticated 403. Scheduled cleanup remains enabled at 03:17 UTC.

## Deployment notes
Official Vercel CLI refreshed an expired session before upload. Vercel assigned the Production alias automatically; exact hosted/public bytes and browser-loaded script were checked. Old Service Worker tabs needed a normal reload to activate the new bundle.
Automatic approval initially rejected the Production catalog migration. After explicit user approval, the first SQL attempt rolled back because a local-only role name was absent on Production. Removed only that REVOKE target (no role creation, no added grants), re-tested locally and verified unchanged predecessor hashes before successful application. Exact guarded payload is retained in evidence/applied-migration.sql. Local migration filename now matches the actual remote version.

## Evidence
- evidence/store-catalog-2026-10-15/{preflight,package,build-environment-proof,local-boot,hosted-boot,deployment,promotion,verification,live-checks,catalog-gate}.json
- store-catalog-manifest-2026-10-15.json
- Screenshots under C:/Users/Yousef/.codex/visualizations/2026/10/06/01a11195-4042-7e22-a8aa-ba98228a52b7: store-roadster-390.png, store-badges-390.png, store-bubbles-320.png, admin-catalog-preview.png, admin-live-catalog.png, ruby-receivers-live.png, store-airship-live.png.

No current competition configuration or next-cycle reward policy was changed. Cosmetic rewards can be configured but cannot be executed until their approved grant/equip authority is implemented. Reverting the frontend does not remove the append-only catalog; retire a catalog item through a reviewed change if needed.

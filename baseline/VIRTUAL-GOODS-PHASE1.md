# Virtual Goods Phase 1 — LOCAL ONLY

Base: e8f8037acea694337d1054ec738cea86e410d123. No Cloud migration, deployment, product UI, ownership, equipment or financial changes. Catalog != Ownership != Equipped State.

## Read-only Production reconciliation, 2026-09-29

21 current Gifts; exact catalog fields, assets and aggregate reference counts are in manifests/virtual-goods-production-inventory.json. No actor/session credentials or message bodies are included. Reads were separate bounded queries, not one globally atomic snapshot. SQL metadata discovery covered every gift_id/sent_gift_id table; counts cover sent/post/Bag/Slots/Room/Broadcast/1v1/Team/voice-PK/commissions and legacy agency events. Non-FK checks cover request payload/result, exact gift ID keys in reward/wallet metadata, agency snapshots, audit old/new, PK command responses, message shared data and SENT_GIFT_JSON bodies. Slots function dependencies were inspected. Unknown encodings, external consumers and arbitrary text/code-only references are not exhaustively disproven: NO SAFE DELETE CANDIDATES.

Cloud Red Beast (80/car) has bag_only=true, while historical migration 20260921132133 intended false. Cause unknown. User explicitly accepted current Cloud value for Phase 1 input only, not permanent product intent. Two sent_gifts references prove historical use. Never reapply that migration or normalize this field. Price/Gems 1500/1500 and assets untouched.

The blank inactive ID 19 has five sent and five Room references. Old Slots IDs 6 and 9 have Bag/spin history. IDs 7,8,22 have no references in bounded checks, but are NOT proven safe to delete. No obvious named Test Gift exists among these 21; local Test Gift fixtures must not be confused with Production records. Visual-replacement classifications are future review priorities, not claims that existing art is disposable or unlicensed.

Counts below: sent/post/Bag rows/spins/Room events. These count relationships, not distinct purchases or quantities. Overlapping event references must never be added into economic totals.

|ID|Code / name|Coins/Gems|Current metadata|References|Classification|
|---|---|---|---|---|---|
|1|ROSE / Rose|20/20|active; |131/11/0/0/4750|KEEP|
|2|HEART / Big Heart|1500/150|active; Lucky |7/1/0/0/834|KEEP|
|3|RING / Ring|5999/5999|active; |45/4/0/0/812|KEEP|
|4|DIAMOND / Diamond|5000/5000|active; |15/12/0/0/143|KEEP|
|5|ROYAL_GOLDEN_LION / Royal Golden Lion|100000/100000|active; |12/1/0/0/180|KEEP|
|6|slot_rose / Golden Rose|0/10|active; Bag |0/0/1/1/1|MIGRATE / PRESERVE HISTORY|
|7|slot_crown / Lucky Crown|0/50|active; Bag |0/0/0/0/0|MIGRATE / PRESERVE HISTORY|
|8|slot_diamond / Diamond Star|0/150|active; Bag |0/0/0/0/0|MIGRATE / PRESERVE HISTORY|
|9|slot_jackpot / Jackpot Trophy|0/500|active; Bag |0/0/1/2/0|MIGRATE / PRESERVE HISTORY|
|10|slot_lucky_charm / Lucky Charm|0/1000|active; Bag |0/0/1/1/0|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|11|slot_magic_crown / Magic Crown|0/5000|active; Bag |0/0/1/1/0|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|12|slot_diamond_heart / Diamond Heart|0/25000|active; Bag |0/0/1/5/0|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|13|slot_legendary_trophy / Legendary Trophy|0/100000|active; Bag |1/0/1/1/0|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|15|Lala, / Lala|5000/5000|active; Exclusive |83/9/0/0/80|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|19|(blank) / (blank)|0/0|inactive; Exclusive |5/0/0/0/5|MIGRATE / PRESERVE HISTORY|
|20|تورته / تورته|5000/5000|active; VIP |4/0/0/0/4|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|21|غزال / غزال|5000/5000|active; VIP |1/1/0/0/1|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|22|ساعه / ساعه|1000/1000|inactive; VIP |0/0/0/0/0|MIGRATE / PRESERVE HISTORY|
|77|العاب ناريه / العاب ناريه|300/300|active; Lucky |15/0/0/0/14|REPLACE VISUALS LATER / PRESERVE IDENTITY|
|80|car / Red Beast|1500/1500|active; Bag |2/0/0/0/0|KEEP|
|81|champain / champain|500/500|active; |20/0/0/0/2|REPLACE VISUALS LATER / PRESERVE IDENTITY|

KEEP: 6. REPLACE VISUALS LATER / PRESERVE IDENTITY: 9. MIGRATE / PRESERVE HISTORY: 6. DELETE LATER — SAFE CANDIDATE: 0. No cleanup/deactivation executed.

## Authoritative contract

Two private RLS tables: virtual_items (UUID, immutable stable code/family/gift link, lifecycle) and virtual_item_revisions (append-only reviewed presentation versions). Existing Gift identity is uniquely linked by gift_id; economics are NOT copied. The migration registers current Gift rows under gift-{id}, independent of blank, Unicode or mutable display codes. UUIDs persist within the authoritative database; independently initialized databases have different UUIDs and are not a cross-environment asset key. Use stable code for production planning until target registration is approved.

New gift additions after migration are not auto-registered; a reviewed server/admin catalog operation is required. There is no client write/admin UI endpoint in Phase 1. Adding a revision locks the item and requires the next sequential number. Existing revisions cannot be edited/deleted; item identity cannot be reassigned/deleted. Retirement is terminal for that identity; it does not deactivate the existing economic Gift.

public.virtual_catalog_read(): authenticated, zero arguments, curated active catalog only. No private rights notes or exclusive target UUID are exposed. Exclusive Gift rows are visible only to their assigned actor. Availability is descriptive, NOT an admission decision. Gift flags/surfaces and display/legacy media data are read fresh from gift_catalog, never inferred from historical migrations or shadow availability tags. Actual Gift sends continue through unchanged send_gift_request authority. Generic items require active status and a presentation revision. No new catalog entry grants purchase: purchaseAuthorized is always false for this new layer; existing Gift purchase authority stays in the old ingress.

Family, presentation (static/animated/fullscreen), interaction (single/combo/interactive/room-reactive), availability tags and supported surfaces are separate. Lucky remains legacy metadata, not a newly enabled mechanic. No Collection/Campaign engine is needed: future membership can reference stable item IDs.

public.virtual_bag_read(): authenticated own-user only, no arbitrary user argument. Returns current positive quantities and original acquired_at/acquired_from with optional item mapping/status. LEFT JOIN retains unmapped/retired/inactive Gifts. No sendability claim, grant history, expiry, permanence or equip state is fabricated. Existing get_user_bag/use_bag_gift/Slots grants are untouched. Legacy get_user_bag has a caller-supplied user argument; the new API deliberately does not inherit that access shape.

## Bag Gift economic semantics — product clarification, 2026-09-29

Bag is an acquisition/inventory source for consumable units of a normal-value Famo Gift, not a separate Gift family or economy. Games, competitions and other authorized reward sources may grant quantities. Phase 1 creates no new grant path and changes no existing Slots/reward grants.

|Concept|Authority and meaning|
|---|---|
|Gift definition/value|Existing gift_catalog identity, Coin valuation and designed gems_awarded remain authoritative; Bag never substitutes a zero-value Gift definition.|
|Direct paid sending|Existing paid ingress authorizes the send and charges its normal Coin price under current rules.|
|Earned Bag quantity|Existing user_bag_items holds consumable quantities for the same gift_id; only an authorized source may grant units.|
|Bag consumption|One successful unit consumes one owned quantity, with no second normal Coin purchase charge; recipient receives the Gift's normal designed Gems value through existing settlement. Zero quantity prevents another Bag send until an authorized grant replenishes it.|
|Presentation/activity|Uses the same Gift identity and normal supported presentation/activity semantics; no new surface support is implied.|

Bag-sendable and Bag-only are distinct. A Gift can have usable owned Bag units without being exclusively reward/Bag-acquired. bag_only describes acquisition/direct-purchase availability, not whether a user owns a unit, the recipient's value, or a complete send-authorization decision. An intentionally Bag-only Gift may block ordinary direct purchase while retaining normal Coin/Gem valuation for an earned unit. Neither cost=0 nor bag_only=true means gems_awarded=0. Do not derive Gems from Coins or overwrite either stored value.

Contract interpretation: virtual_catalog_read().availability.bagOnly faithfully exposes gift_catalog.bag_only. virtual_bag_read().quantity and acquiredFrom expose inventory separately. giftId links both to the unchanged economic definition. No new bagSendable boolean is inferred from bagOnly; actual sendability still requires existing ingress checks and available owned quantity. purchaseAuthorized=false in the new read layer is not a global denial of existing direct or Bag sending: this catalog does not grant economic authority. This distinction requires no SQL/schema or RPC-shape change.

Red Beast ID 80 / car remains bag_only=true for current reconciliation, with recorded Coins/Gems 1500/1500 unchanged. Interpret this as current acquisition/availability metadata, never as zero recipient value. Permanent product intent and the unexplained historical false/current true drift remain deferred to the full Gift Box review.

Source corroboration (not a new Cloud settlement test): accepted 20260915191550_phase_a_gift_ingress.sql use_bag_gift locks the Bag row, rejects absent/zero stock, decrements exactly one unit, and writes the normal live_room_gift_events identity with coins_spent=0, gems_awarded=gift_catalog.gems_awarded and quantity=1. This clarification does not modify that function, event settlement, balances or current authority. Prior Phase 1 tests established Bag consumption and financial regressions; this documentation-only follow-up does not claim a new physical or Cloud recipient-credit test.

## Asset manifest v1

A revision stores {schemaVersion:1, assets:[...]}, at most 16 assets. Each entry: id, role, variant, immutable URI, MIME, integer width/height and lowercase SHA-256. Optional bytes, alpha/audio booleans, durationMs, fallback/reducedMotion asset IDs, anchor, normalized safeBounds. Closed keys reject executable/HTML/CSS fields. Allowed roles: thumbnail/static/fallback/preview/animation/fullscreen/entrance/equipped-preview. Variants: universal/portrait/landscape. Anchors: center/sender/recipient/stage. Width/height are 1..16384; animated duration is positive and <=30000ms. This is a metadata guard, not a performance certification or a requirement to use maximum limits.

URI v1 deliberately permits versioned HTTPS paths or local absolute asset paths with ASCII filename characters; no queries, credentials, protocol-relative URLs, traversal or signed/session URLs. New assets should use stable slug filenames; legacy encoded/Unicode/emoji URLs are preserved separately, not force-normalized. For production use a controlled CDN/storage namespace, reviewed rights and immutable objects; the validator cannot verify remote bytes, ownership, codec or URL permanence.

MIME: PNG/WebP/JPEG/GIF, MP4/WebM, future Lottie JSON/dotLottie. Every animated entry requires a distinct static PNG/WebP/JPEG fallback and reduced-motion reference. Targets must exist within the manifest and cannot create fallback cycles. Alpha/audio are declared expectations, not codec support proof. Lottie acceptance here is metadata only: no Gift-Lottie renderer or device support is added. Existing renderers remain unchanged. source_rights is a private revision note for provenance/licensing/production source; no rights are fabricated.

Current Gifts receive identity mappings but NO fabricated reviewed asset revision. Legacy icon/animation references remain explicitly unverified; empty manifest means unreviewed. GIF, CSS, emoji and missing asset_type values remain inventoried in their original form. Reviewed assets may be added later; never silently overwrite a historical revision or storage object. Resolve explicitly supported format and portrait/landscape variant, otherwise static/reduced-motion fallback. A future renderer must not call settlement/retry on asset failure.

## Security and economy

All new private table writes/reads and helper execution are revoked from PUBLIC/anon/authenticated/service_role, with RLS enabled. Only two narrow SECURITY DEFINER read RPCs are granted to authenticated, use empty search_path, fully qualified relations and auth.uid guards. No public writer or browser-supplied user ID. Existing RLS/grants/functions are unchanged. No client-granted VIP/ownership/equipment. No trigger is added to Gifts, Wallet, Bag, requests or settlement.

Current shared Room/Broadcast settlement, durable actor/request receipts, transaction rollback, agency attribution and VIP checks remain authority. Catalog failure cannot charge/refund/retry a Gift because no existing send path calls this foundation. Stage C and Team gates remain untouched.

## Migration/provenance

Local: 20260929181707_virtual_goods_catalog_foundation.sql. Cloud mapping: null / NOT APPLIED. Exact SHA-256 is in manifests/virtual-goods-local-migration.json. Existing mappings are not rewritten. NO BLIND db push. Any future deployment requires separate approval, fresh target/ACL/body review and inventory reconciliation; apply only the reviewed new migration. Do not replay historical data migrations.

## Verification and cleanup

Run with PSQL_PATH pointing to the existing portable psql and a dedicated loopback cluster on 54337:

- VIRTUAL_GOODS_TEST=1 node tests/team-scoring/database.mjs
- VIRTUAL_GOODS_TEST=1 CLASSIC_PUBLIC_TEST=1 node tests/team-scoring/database.mjs
- node baseline/build.mjs
- scoped ESLint and git diff --check

The existing harness creates a disposable database and drops it in finally. Catalog tests compare every pre-existing local function body/ACL, table RLS/grants and Gift/Bag/Wallet/Profile rows before/after migration; test mapping/identity/revision/manifest denials, own-user/retired/unmapped reads, exclusive and VIP isolation, real existing Slots grants/Bag consumption/Room settlement. The established financial suite covers request replay/concurrency, quantity, Coins/Gems/agency, rollback, Classic and 1v1 isolation. Classic Public has 91 existing checks. Local fixtures are NOT real-money or physical acceptance. No frontend integration or device testing occurs.

## Readiness and explicit exclusions

Completed verification (2026-09-29): focused catalog/security tests, 20 invalid-manifest cases, existing financial/concurrency suite, and 91 Classic Public checks PASS. Scoped ESLint, JavaScript syntax check, canonical frontend build and diff whitespace check PASS. Build retains the existing large-chunk warning. Main frontend artifacts remain index-722e271d.css (SHA-256 722e271d31084f766a2cd8e66371f711038d76efbce4cb3549656a1f56fa8f0a) and index-ad25729d.js (SHA-256 56a31b38bd1e462bb7ee75583eafd6d4154f055a0ee5ea41ab30afce4c49bd95).

Final bounded Cloud read at 2026-09-29 18:27:38 UTC confirmed 21 Gifts, Red Beast bag_only=true, and absence of the new private catalog table and Bag RPC. No Phase 1 Cloud mutation/deployment occurred. Disposable test databases were absent after the harness; the owned loopback PostgreSQL cluster was stopped and removed, and port 54337 independently confirmed not listening. No browser/device/media fixtures were created. Historical workspace/evidence was not modified.

Future events requiring historical presentation must pin item_id plus revision, rather than resolving the latest discovery revision. Phase 1 does not fabricate or backfill historical event-to-revision attribution.

Ready for review of local schema and graphic-production contract. NOT permission to deploy or generate art. Before a visual batch: select an approved Collection/item brief, immutable paths, actual rights, dimensions/hash/fallbacks and supported renderers. Existing asset metadata is incomplete and not certified. No full ownership, equipment, expiry, offers/Store, trading, cosmetic gifts, Collection engine, Campaigns, Competitions, interactive renderer or new reward grants. Phase 2 needs separate approval; smallest next step is one reviewed cosmetic family with server-authoritative grants/equipment, not a parallel Wallet.

Classic Live/UI-1.1/Music/Filters/Gifts/VIP/commissions preserved. Team PK frozen QA-only. FOUR-HOST STAGE 2 DEFERRED / UNVERIFIED.

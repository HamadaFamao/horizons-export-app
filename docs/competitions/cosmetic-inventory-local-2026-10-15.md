# Cosmetic rewards → Bag → equip: local checkpoint

Status: LOCAL IMPLEMENTED AND VERIFIED. Nothing deployed or run against Production. Ruby Heart remains outside this task.

## User surface

The Profile Inventory / Bag entry opens a scrollable dialog with Frames, Badges and Chat bubbles. Owned awards include artwork, duration/expiry, availability, equip/remove controls and a private combined appearance preview. Sendable Gift Bag stays in Rooms. No purchase or grant button exists in the browser adapter.

13 pinned catalog revisions are supported: seven frames, three badges, three chat bubbles. Vehicles and other families remain unsupported for activation. Catalog availability (Rewards / VIP / for-sale) never establishes ownership. VIP membership does not automatically acquire an item.

## Security changes explained before implementation

- Local migration 20261015004559_competition_cosmetic_inventory_local.sql creates private cosmetic_slots, cosmetic_awards and cosmetic_loadouts. RLS enabled; no table access for anon/authenticated/service_role.
- Internal grant_competition_cosmetic validates the existing live Staff/Admin session, accepted result, frozen reward, eligibility, closure timestamp and pinned catalog revision. It is not SECURITY DEFINER and grants no EXECUTE to clients/service_role. It runs inside the existing authorized settlement transaction.
- Durable identity: competition_id + mode + user_id + rule_id + reward_ordinal. Exact replay returns the original entitlement and expiry. Conflicting context fails closed. Ownership and existing trial award receipt commit or roll back together.
- Public cosmetic_inventory_read/equip use the existing require_viewer authority: current session, active refresh token, deletion/ban checks, account and session locks. Requests cannot select another owner. Responses set no-store.
- Equip checks ownership, correct slot, catalog activation, expiry and revocation under locks. Each owner has one selection per type and a revision for concurrent updates. Repeating the same desired selection is harmless; stale conflicting changes require reload.
- Immutable award context and server timestamps; only one-way revocation is allowed internally. Hard account deletion cascades the private ownership/loadout, while the existing competition audit receipt remains under its existing contract.
- server/competitions/local-candidate/cosmetic-trial-bridge.sql adds the cosmetic branch to the existing trial stop and validates supported rewards before local start. Text guards reject predecessor drift. Existing Staff/Admin gates, manual award decision, Coins/VIP branches and transaction checks remain intact. This file is LOCAL ONLY; no generic worker authority is invented.

## Duration and presentation behavior

Optional duration_days uses server grant time plus exact 24-hour days; omitted duration has no expiry. Each distinct competition award is independent; there is no automatic stacking or shortening of other awards. Expired/revoked/retired items cannot be equipped and are excluded from the active preview. The client clock can hide stale cosmetics but cannot authorize them. No automatic replacement with a different award occurs.

The Bag's adapter validates response user_id, clears on session/account change, rejects late responses and supports React StrictMode setup/cleanup. Errors clear unverifiable items and offer retry. Local browser samples are isolated under tests/competitions/preview, guarded by DEV; they are not a security implementation.

## Evidence

- tests/competitions/cosmetic-inventory.mjs: 8 passing integration groups on disposable loopback PostgreSQL with real pinned Supabase Auth/PostgREST. Includes real local Gift → frozen leaderboard → explicitly awarded local test cycle → Bag. Cancel grants nothing; retries preserve original expiry; other-account equip, stale revision, revoked Staff and old logged-out tokens fail; expiry fixture, irreversible revocation, and mid-award failure rollback tested.
- tests/competitions/inventory-ui.mjs: 7 passing render/controller tests, including three types, closed purchase, unavailable/expired states, account mismatch, disposal and out-of-order response rejection.
- CUA: synthetic UI equip/remove, frame replacement and empty-account switch, with all images loaded and no horizontal overflow at actual CSS widths 320 / 390 / 1280. Browser zoom was preserved by adjusting the viewport override.
- Final local application build passed (3259 modules), index-6a65b42d.js and index-7da14f9b.css. This checkout build is a local compilation check, not a replacement for the established deployment-overlay workflow.
- Machine-readable results in evidence/cosmetic-inventory-2026-10-15/.

## Explicit remaining boundary

Selections are persisted on the local server and rendered in the private Bag preview. Public/profile/room/chat identity projections have NOT been expanded to disclose or render equipped cosmetics to other users. That integration must reuse each surface's existing privacy and block checks. No cosmetic migration, bridge, UI or grant has been deployed in this task. The Production catalog keeps grant_available=false. Release requires its normal exact-current preflight and explicit scoped approval; no change to Ruby Heart or its rewards is needed.

Existing Store/Championship rendering regressions: 11/11 passed. Final artwork containment was measured at all three CSS widths after fixing intrinsic SVG sizing. Screenshot paths are recorded in ui-results.json.

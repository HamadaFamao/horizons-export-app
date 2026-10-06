# Competition / Gift-Security dependency handoff

2026-10-06. Design request only, saved locally; not sent to another chat, no authority object changed.

Competition branch: `codex/weekly-gift-championship`, base `f14c7f26b0947bf588983ea7af1e42d5dd5ce25d`.
Evidence: [read-only catalog](evidence/production-readonly-2026-10-06.json).
Full plan: [Foundation Review](FOUNDATION-REVIEW.md).

## Confirmed Product decisions

- A Gift unit belongs to the cycle when `starts_at <= server accepted_at < ends_at`.
- Client initiation and transaction-start `now()` do not define acceptance.
- A rollback contributes no score. Quantity is settled units, not request count.
- A lower-tier VIP prize extends the stronger active VIP level already held by the winner by the prize days; it must never downgrade it.

## S1 — durable accepted units, blocking

The Competition engine needs a narrow owner-reviewed integration at successful Gift settlement. The existing functions are not changed by this handoff.

Relevant inspected objects:

- `public.send_gift_request(uuid,text,jsonb)` and its private dispatcher chain.
- `famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid)`: Room/Broadcast/PK units.
- `public.send_gift_secure(bigint,uuid,uuid)`, `send_profile_gift(uuid,bigint,text)`, `send_gift(uuid,uuid,bigint,text)`: sent_gifts units.
- `public.send_post_gift(bigint,bigint)`: records post_gifts without recipient snapshot.
- `public.use_bag_gift(uuid,bigint,uuid,uuid)`: records Room event quantity=1 without sent_gifts.
- `public.send_gift(uuid,uuid,text,integer)`: resolves catalog ID in a local variable but persists only gift_type in the legacy gifts row.
- Existing `sent_gifts`, `post_gifts`, `live_room_gift_events`, private receipt/provenance tables and their trigger/deletion dependencies.

Required contract:

1. Capture existing resolved Gift ID, sender, resolved recipient, positive settled quantity, source kind/ID (or a new durable settlement unit ID), and a server acceptance timestamp inside the success transaction.
2. Capture only from trusted successful settlement, never frontend/request data without server settlement validation.
3. Preserve the existing paid/Bag semantics, price, Gems, XP, commissions, access checks, request retry semantics, PK scoring and message/event behavior. Do not turn Bag into a second Coin purchase.
4. A request replay produces no new Competition units. Paid Room event mirrors must not duplicate sent_gifts units. Legacy text attribution must persist the resolved ID, not re-match later against mutable names/prices.
5. Immutable Competition attribution must survive original Post/Room/account source deletion without leaking deleted/private profile details.
6. Define the exact acceptance/lock point, including batched units crossing an end boundary. Existing PK accepted_at is not a universal replacement.
7. Define lock ordering and finalization barrier so an accepted-before-end transaction cannot become visible only after final ranks were frozen. A timeout or grace period alone is not sufficient.
8. No retroactive backfill from unreliable timestamps/identities. Feature begins with a reviewed future cycle.
9. Review failure behavior: a synchronous capture hook participates in the Gift transaction and may affect availability/deadlocks; it is an economy/authority change even if described as an additive trigger. Do not disguise it as Competition-only plumbing.
10. Supply a reviewed local companion and synthetic rollback/replay/concurrency/end-boundary proof before Competition consumes it.

Preferred architecture is a small immutable Competition attribution sink plus owner-approved per-settlement calls. Exact placement/signatures/locks belong to the Gift/Security owner. No generic event bus, raw transaction Realtime, global Gift rewrite or existing security-closure replay is requested.

## S2 — Competition Staff authority, blocking Admin parity

Required capability names (proposed): can_view_competitions, can_manage_competitions, can_publish_competitions, can_review_competition_results.

Existing integration points: `staff_user_permissions`, `admin_role_permissions`, `v_staff_users`, two hardcoded `admin_update_staff_permissions` overloads and backend permission resolution. Preserve explicit per-user override precedence and established trusted admin handling. Do not grant all capabilities merely because someone is Staff.

The legacy `check_admin_permission` does not support these names or full modern per-user precedence. A UI-only addition cannot satisfy authority. Request an owner-reviewed additive contract; no parallel permission store or broad Staff bypass.

Required synthetic checks: unauthenticated/ordinary user/direct write denial; each capability independently; stale/revoked Staff; explicit false vs role default; no arbitrary target account spoof; review cannot grant; manage cannot publish unless separately allowed.

## S3 — grant adapter boundaries

- VIP: use the confirmed stronger-tier extension rule under a row lock and unique award identity. `activate_vip_plan` and `set_vip_status` currently assign the granted tier directly; `guard_profile_vip_authority` must stay authoritative. Do not spoof service-role context.
- Coins: existing `on_reward_created` credits nonzero history deltas, while `add_reward` directly updates wallets. Choose one audited path; never credit both. Competition grant marker and economic write must commit atomically.
- Cosmetics: live virtual_items/revisions provide catalog, not ownership/equipment. A compatible small entitlement extension is a Competition local design task after authority dependencies are accepted; no existing Gift or Bag redesign.
- Preserve all frozen A11/B04/A15/D03/D02/Fix D/A09/A10/pg_net/Storage/Full Fix B/C work.

## Resumption criteria

The user has already settled normal cutoff and stronger-VIP semantics. No new Product approval is needed for routine ranking/UI/rotation decisions in the Foundation Review.

Resume engine implementation when the owner-approved source/locking and permission contracts are available, or when the user explicitly revises this workstream's authority scope. This file does not authorize Cloud application or changes to Security-owned objects. No request was sent to another chat.

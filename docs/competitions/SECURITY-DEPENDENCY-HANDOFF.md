# Competition / Gift-Security dependency handoff

> UI follow-up, 2026-10-06: `WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`. The independent User/Admin surfaces, Rooms integration and isolated browser evidence are now recorded in [UI / Admin Local Checkpoint](UI-ADMIN-LOCAL-CHECKPOINT.md). References below to unfinished UI describe the earlier foundation checkpoint. The three external authority gates remain unchanged.

2026-10-06. Design request only, saved locally; not sent to another chat, no authority object changed.

Competition branch: `codex/weekly-gift-championship`, base `f14c7f26b0947bf588983ea7af1e42d5dd5ce25d`.
Evidence: [read-only catalog](evidence/production-readonly-2026-10-06.json).
Full plan: [Foundation Review](FOUNDATION-REVIEW.md).

## Confirmed Product decisions

- A Gift counts only when `competition.starts_at <= settled_at < competition.ends_at`, using its immutable canonical server-authoritative successful settlement/commit acceptance timestamp.
- Client initiation, transaction-start created_at/now() and provisional pre-commit writes do not define successful settlement. Started-before/settled-at-or-after-end Gifts do not count.
- Finalization requires no pending-transaction drain. A successful Gift that misses the cutoff is preserved normally; only attribution to that ended cycle is excluded.
- This explicit decision supersedes the earlier pre-commit acceptance/drain interpretation. See [GIFT-SETTLEMENT-TIMESTAMP-CONTRACT.md](GIFT-SETTLEMENT-TIMESTAMP-CONTRACT.md).
- A rollback contributes no score. Quantity is settled units, not request count.
- VIP: preserve and extend a higher current active level; extend an equal level; upgrade for a higher reward using the existing expiry contract without losing valid remaining time. Never downgrade or create a pending lower-level reward. Same-grant replay must not extend twice. See [VIP-REWARD-CONTRACT.md](VIP-REWARD-CONTRACT.md).

## S1 — canonical successful settlement timestamp, blocking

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

1. Bind the resolved Gift ID, sender, recipient, trusted positive quantity and stable settled-Gift identity to one immutable server-generated settled_at representing actual successful settlement/commit acceptance. Persist the fact even when competition attribution is excluded.
2. Write canonical settled_at only for trusted successful settlement; failed/rolled-back attempts have none. Sender and Receiver share that exact persisted value; client timestamps are never trusted. A pre-commit clock sample alone is insufficient.
3. Preserve the existing paid/Bag semantics, price, Gems, XP, commissions, access checks, request retry semantics, PK scoring and message/event behavior. Do not turn Bag into a second Coin purchase.
4. A request replay produces no new Competition units and retains the original successful settled_at/reference, never a later clock value. Paid Room event mirrors must not duplicate sent_gifts units. Legacy text attribution must persist the resolved ID, not re-match later against mutable names/prices.
5. Immutable Competition attribution must survive original Post/Room/account source deletion without leaking deleted/private profile details.
6. Identify the exact successful settlement/commit-acceptance boundary, including atomic quantity batches crossing ends_at. Existing PK accepted_at is not a universal replacement. A transaction that succeeds after end cannot qualify through earlier provisional writes.
7. Prove authoritative visibility of completed in-period settlements and correct finalization without waiting for/draining pending Gift transactions. No start-time reservations, grace periods or source-finalization drain barrier. An incomplete delayed feed is not proof of complete results; a later consumer must not manufacture a new timestamp.
8. No retroactive backfill from unreliable timestamps/identities. Feature begins with a reviewed future cycle.
9. Preserve Gift success and existing economy when its settlement misses the Competition cutoff. Any proposed hook/trigger/wrapper still changes Gift authority and must be owner-reviewed; do not silently treat a pre-commit trigger as successful commit time.
10. Supply a reviewed local companion and synthetic rollback/replay/concurrency/end-boundary proof before Competition consumes it.

The minimum dependency is one canonical durable successful-settlement timestamp/source contract shared by trusted Gift paths and replay. Exact storage, completion boundary and implementation mechanism belong to the Gift/Security owner; no pre-commit hook or commit-metadata workaround is approved here. Competition reads that fact and applies its half-open interval. No generic event bus, raw transaction Realtime, global Gift rewrite or security-closure replay is requested.

## S2 — Competition Staff authority, blocking Admin parity

Required capability names (proposed): can_view_competitions, can_manage_competitions, can_publish_competitions, can_review_competition_results.

Existing integration points: `staff_user_permissions`, `admin_role_permissions`, `v_staff_users`, two hardcoded `admin_update_staff_permissions` overloads and backend permission resolution. Preserve explicit per-user override precedence and established trusted admin handling. Do not grant all capabilities merely because someone is Staff.

The legacy `check_admin_permission` does not support these names or full modern per-user precedence. A UI-only addition cannot satisfy authority. Request an owner-reviewed additive contract; no parallel permission store or broad Staff bypass.

Required synthetic checks: unauthenticated/ordinary user/direct write denial; each capability independently; stale/revoked Staff; explicit false vs role default; no arbitrary target account spoof; review cannot grant; manage cannot publish unless separately allowed.

## S3 — grant adapter boundaries

- VIP: fresh metadata-only inspection (2026-10-06 14:38:17 UTC) confirms both activation functions add duration to the valid active expiry on upgrade, but assign the passed tier directly and have no Competition grant key. Under a unique award/profile lock, calculate the effective tier, use the existing authorized grant path, and commit its extension with the saved grant receipt atomically. Already-granted replay returns the original receipt without another extension; conflicting payloads are rejected. Preserve guard_profile_vip_authority; never spoof service-role context. No function replacement is authorized or performed.
- Coins: existing `on_reward_created` credits nonzero history deltas, while `add_reward` directly updates wallets. Choose one audited path; never credit both. Competition grant marker and economic write must commit atomically.
- Cosmetics: live virtual_items/revisions provide catalog, not ownership/equipment. A compatible small entitlement extension is a Competition local design task after authority dependencies are accepted; no existing Gift or Bag redesign.
- Preserve all frozen A11/B04/A15/D03/D02/Fix D/A09/A10/pg_net/Storage/Full Fix B/C work.

## Resumption criteria

The user has already settled normal cutoff and stronger-VIP semantics. No new Product approval is needed for routine ranking/UI/rotation decisions in the Foundation Review.

The latest user instruction authorizes continued LOCAL Competition-owned foundation work while preserving these authority boundaries. That independent kernel is implemented in the [local checkpoint](LOCAL-IMPLEMENTATION-CHECKPOINT.md). Resume canonical source integration, public/admin APIs and reward execution only when the relevant owner-approved contracts are available, or the user explicitly revises the authority scope. This file does not authorize Cloud application or changes to Security-owned objects. No request was sent to another chat.

> Current LOCAL status (2026-10-12): [Gift acceptance-v1 was adopted and integrated locally](GIFT-ACCEPTANCE-V1-LOCAL-CHECKPOINT-2026-10-12.md). It uses accepted_at and waits for acceptance holders; it deliberately changes the earlier strict cutoff/no-drain semantics. The strict-contract sections below are historical, not a statement that v1 satisfies that older contract. Target-environment approval, Staff authority and reward execution remain separate gates. The next protected Staff changes are listed in [the local scope proposal](STAFF-AUTHORITY-LOCAL-INTEGRATION-SCOPE.md); none were implemented.

## October 12 design and measured limits

The [Gift/Security integration design](GIFT-SECURITY-INTEGRATION-DESIGN.md) adds fresh source/ACL reconciliation, exact proposed changes, a 24-case future acceptance matrix and six executed local counterexample probes. It identifies the legacy_id status:error receipt mismatch and a commit-metadata visibility gap. It does not approve or implement a new settlement authority, change the cutoff contract, or modify any Security-owned object.

## Native source qualification — 2026-10-12

[Direct source qualification](SETTLED-AT-SOURCE-DECISION-2026-10-12.md) now compares pg_xact_commit_timestamp with decoded WAL across actual response loss, retry and database crash recovery. Six behavioral cases passed, including an explicit cutoff counterexample: both sources preserve a timestamp written before an unfinished local synchronous commit. Enabling tracking cannot close S1/G0. The missing dependency is a proven durable successful-completion event from the runtime, not only a Gift column or dispatcher change. The accepted cutoff remains unchanged; protected source integration is blocked, and no Cloud or Gift/Security object was modified.

## Runtime feasibility review — 2026-10-12

[The bounded runtime review](RUNTIME-FEASIBILITY-REVIEW-2026-10-12.md) screened PostgreSQL prepared commit, Spanner commit timestamps, TigerBeetle transfer timestamps and Supabase transport capabilities using primary documentation/source. None qualified for the accepted physical successful-completion cutoff. No new prototype or runtime test was run, and no platform migration or protected change was selected. G0 remains blocked. A logical commit-decision alternative would require explicit Product review of both changed eligibility and finalization completeness; permission to continue does not amend those rules.

## Separately authorized logical acceptance experiment — 2026-10-12

The user authorized a local prototype after both changed semantics were explicitly proposed: pre-end logical acceptance can count despite post-end COMMIT, and finalization may wait for transactions in acceptance. [The executed alternative checkpoint](ACCEPTANCE-ALTERNATIVE-LOCAL-CHECKPOINT-2026-10-12.md) records 14 passing behavioral cases, actual fault/recovery evidence and measured effects on later Gifts. This authorization is for the experiment; it does not adopt the alternative or close S1/G0 under the current strict contract. No Gift/Security, Staff, reward, VIP, Cloud or application authority was modified. The report identifies the protected changes required before future integration.

# FAMO WEEKLY GIFT CHAMPIONSHIP — FOUNDATION REVIEW

> UI follow-up, 2026-10-06: `WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`. The independent User/Admin surfaces, Rooms integration and isolated browser evidence are now recorded in [UI / Admin Local Checkpoint](UI-ADMIN-LOCAL-CHECKPOINT.md). References below to unfinished UI describe the earlier foundation checkpoint. The three external authority gates remain unchanged.

2026-10-06 · LOCAL ONLY · Read-only reconciliation complete; independent Competition foundation now implemented and tested. Authority integration remains blocked.

بعد تأكيد استمرار التنفيذ المحلي، اتنفّذ الجزء المستقل من Competition: schema خاصة، lifecycle guards، ranking queries ببيانات اختبار، rotation، وإعدادات الجوائز وحجز grant identity. الاختبارات المحلية نجحت 16/16. ربط Gift/Staff authorities ومنح الجوائز والواجهات لسه غير مكتمل؛ وقفنا قبل تعديل أي authority مملوكة لـSecurity. مفيش Cloud migration أو تغيير اقتصادي حقيقي. التفاصيل: [LOCAL-IMPLEMENTATION-CHECKPOINT.md](LOCAL-IMPLEMENTATION-CHECKPOINT.md).

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

قرار المستخدم المؤكد والمحدّث: الهدية تُحسب فقط حسب وقت نجاح التسوية الموثوق settled_at في الفترة starts_at <= settled_at < ends_at. المعاملة التي تبدأ قبل النهاية وتنجح عندها أو بعدها لا تُحسب، والهدية نفسها تظل ناجحة طبيعيًا. لا انتظار أو drain للمعاملات المعلقة، ولا اعتماد على created_at بوقت بداية transaction. العقد التفصيلي: [GIFT-SETTLEMENT-TIMESTAMP-CONTRACT.md](GIFT-SETTLEMENT-TIMESTAMP-CONTRACT.md).

## Evidence and scope

- Dedicated worktree: `C:/Users/Yousef/.codex/worktrees/weekly-gift-championship/horizons-export-app`.
- Branch: `codex/weekly-gift-championship`.
- Base: `f14c7f26b0947bf588983ea7af1e42d5dd5ce25d`, identified as accepted Production frontend by `baseline/FAMO-MASTER-SECURITY-HANDOFF.md` at `99e14d706bd8d79156b77e7b754c1c314ae3d36d`. This is Git/handoff evidence; no fresh deployed-bundle comparison was performed.
- Original workspace had extensive unrelated changes. None were copied, staged or edited. No Security worktree was used for implementation. Security reference files were read with `git show` only.
- Live Supabase project: `wymywyrdahtahkfxxkkt`. Catalog reads on 2026-10-06; final capture 14:25:24 UTC / 16:25:24 Europe/Oslo. Database timezone UTC; PostgreSQL 17.6; ledger 148 / latest `20261006121710`; Gift catalog 31 total, 29 active. These are dated observations.
- Metadata evidence: [production-readonly-2026-10-06.json](evidence/production-readonly-2026-10-06.json). It includes schema columns, relevant function bodies/ACLs, triggers, constraints, indexes and cron metadata. No individual user/transaction rows, message contents, credentials or secrets were fetched. Queries were separate SELECTs, not one globally atomic snapshot.
- Evidence is source/catalog inspection, not a new Cloud gift-send test, economy proof, browser/device acceptance or comprehensive security audit. FULL A11 stays CLOSED; no reopening.
- Cutoff clarification: the user's explicit PRODUCT DECISION supersedes the initial pre-commit acceptance/drain interpretation in checkpoint 78dc49a. That clarification changed documentation only; the later independent local implementation is separately recorded in the checkpoint. The retained Production evidence is unchanged.
- Current Supabase function documentation was checked: [Database functions](https://supabase.com/docs/guides/database/functions). Use explicit function privileges and a fixed search_path for new privileged RPCs. Changelog markdown retrieval failed through the available web/shell paths; no claim that the changelog was fully checked.

## 1. Current reusable primitives

| Primitive | Verified current contract | Reuse boundary |
|---|---|---|
| Gift catalog | `public.gift_catalog`: bigint identity, active flags, names, icon, media, surface/VIP/exclusive/Bag flags | Reference an existing approved Gift; never mint a Gift or rewrite economics |
| Gift ingress | `public.send_gift_request` dispatches through private Room/Broadcast/PK/legacy helpers | Actor/request receipts and existing financial checks remain authoritative |
| Request idempotency | `famo_private.gift_requests` keyed by actor/request, stores operation/payload/result | Same-key retries return receipts; client request quantity alone is not leaderboard evidence |
| Wallet/audit | `wallets`, `reward_history`, `wallet_events`; `on_reward_created` updates balances from history delta columns | One approved grant path per award; do not both update wallet and insert nonzero history deltas |
| VIP | `profiles.is_vip/vip_number/vip_until`; tiers 1–4; guarded activation RPCs | Duration exists; lower-tier overwrite prevention and award idempotency are missing |
| Bag | `user_bag_items(user_id,gift_id,quantity)`, unique user/Gift; `virtual_bag_read()` own-user read | Consumable Gift units; not an ownership/equip table for Vehicles or Frames |
| Virtual catalog | Live `famo_private.virtual_items`, append-only `virtual_item_revisions`, curated `virtual_catalog_read()` | Reuse identities and pinned visual revisions; catalog does not grant ownership |
| Visual content | `DisplayLocation`, visual management, mobile image variants, `RoomsBannerCarousel` | Reuse current banner slot and existing assets |
| Admin/Staff | Admin route/layout, role defaults plus individual permission overrides | Backend check mandatory; UI flags are presentation |
| Scheduling | pg_cron jobs currently drive admin messages, Broadcast and PK | Add a separate SQL-only Competition worker later; no pg_net or existing job edits |
| Notifications | `notifications`; scheduled admin messages have a dispatcher | A completion notification must be durable/deduplicated; existing admin dispatcher is not a generic reward worker |

Current live virtual-catalog tables supersede the older 2026-09-29 note that called them local-only. No ownership, equipment, vehicle/accessory/frame/title entitlement table was identified in the bounded public/famo_private catalog inspection.

## 2. Missing primitives

No Competition/Championship tables were found in public/famo_private. Missing: durable cycles and rule revisions; approved weekly pool; a cross-surface accepted Gift-unit snapshot; deterministic server ranking; frozen results; competition award identity and attempts; safe VIP adapter; cosmetic entitlements; scoped Competition permissions; User/Admin UI and lifecycle worker.

A large Store, new Wallet, generalized Realtime bus, complex Gift mechanics or whole Inventory redesign is unnecessary. First extension should be the minimum Competition-owned records plus reviewed adapters into existing authorities.

## 3. Proposed schema — design only, NOT a migration

All authoritative Competition tables should be private, RLS enabled, with direct PUBLIC/anon/authenticated writes and reads revoked. Public access comes through narrow authenticated RPCs with curated projections. Internal worker helpers have no browser execution grants. Do not broaden existing schema/default privileges.

| Proposed relation | Minimum fields / constraints |
|---|---|
| `competition_series` | UUID, stable code, competition_type (V1 weekly_gift), title, timezone, weekly anchor, enabled, revision, future rule template; configuration must be complete before enable |
| `competition_gift_pool` | series_id + gift_id PK, enabled, rotation_order; FK to existing catalog, no cascade history deletion |
| `competitions` | UUID, series_id, cycle_key, title, banner references, starts_at/ends_at timestamptz, timezone snapshot, state, featured_gift_id, Gift presentation snapshot, rules revision, display_limit >=50, cancellation metadata; unique series/cycle_key, ends_at>starts_at |
| `competition_reward_tiers` | competition_id, mode sender/receiver, stable rule_id, rank_from/rank_to, versioned reward package; positive nonoverlapping ranges per mode |
| `competition_gift_entries` | competition_id, source_kind/source_id/unit ordinal, request/settlement correlation where available, Gift ID, sender/recipient stable identifiers, quantity>0, settled_at; UNIQUE competition/source identity; immutable once committed |
| `competition_results` | competition_id + mode + participant identity; unique mode/rank; final bigint score/rank, tie data, frozen tier/package, snapshot version; no live re-ranking after freeze |
| `competition_settlement_runs` | run UUID, competition_id, state, started/finished timestamps, cursor/counts, safe error code; serialize each Competition |
| `competition_reward_grants` | durable award key (competition, mode, user, rule, reward ordinal), rank/score/package snapshot, pending/granted/failed state, granted_at, grant references; unique award key independent of run UUID |
| `competition_settlement_attempts` | append-only attempt/run/award references, result and safe error; retry history retained |
| `competition_audit` | append-only actor/action/revision/time for edit, preview, schedule, cancel, archive and settlement actions |

No live source-row cascade FKs on immutable score/results snapshots: deleting a Post, Room or account must not silently change historical competition totals. Participant rendering must still respect current profile visibility/deletion and reveal no private profile data. Final privacy/retention composition needs Security review, not a change to A11.

Freeze economic configuration on schedule; changing the future series template cannot rewrite scheduled or historical rewards. Reject overlapping cycles for the same weekly series. JSON reward packages must have a strict versioned schema and closed types/fields; no client-supplied grant SQL.

## 4. Competition lifecycle

`draft -> scheduled -> active -> settlement_pending -> settled -> archived`.

- Draft: editable with optimistic revision checks, real Gift catalog selection, incomplete rewards clearly marked.
- Schedule/publish: permission + saved preview + complete rewards/assets/eligibility + start/end/timezone + accepted source adapter required. Snapshot Gift and rules. No empty or placeholder reward values can reach a real published championship.
- Worker: activates at server starts_at; scoring always checks authoritative interval and publication state. A late worker cannot make frontend time authoritative or lose already-valid accepted events.
- End: at server ends_at, close the inclusion interval and enter settlement_pending. Freeze rankings from canonical successful settlements with settled_at < ends_at; no pending-transaction drain, grace period or start-time reservation is required. A Gift that settles at/after end remains a normal successful Gift but is excluded from this cycle. Reward processing may take time independently of the fixed scoring cutoff.
- Settled: only after immutable results and every required grant are durably resolved. Partial grant failure leaves settlement pending with visible status.
- Archived: preserves results/rules; removes primary discovery prominence.
- Cancelled before start: stop future activation, retain config/audit; no rewards generated.
- Active or ended/unsettled cancellation: preserve scores and reasons, block grants pending an explicitly accepted policy. No automatic refund/compensation or history deletion.
- A settled championship cannot be destructively cancelled or re-ranked through the normal lifecycle.

## 5. Leaderboard authority and the blocking dependency

Current successful paid Room/Broadcast/PK quantity sends call one-unit settlement repeatedly. Ten units therefore produce ten canonical `sent_gifts` rows, not one transaction row. Counting those proven unit rows is valid for those paths; counting `gift_requests` is not.

But `sent_gifts` alone is incomplete:

| Path | Durable source today | Competition problem |
|---|---|---|
| Chat/Profile/legacy_id | `sent_gifts`, one row/unit | created_at defaults/uses now(), meaning transaction start; user deletion cascades |
| Paid Room | `sent_gifts` plus linked `live_room_gift_events` | Same unit appears twice; must not union both as two points |
| Broadcast/PK | `sent_gifts` plus private event/PK records | PK accepted_at is PK-specific, not universal; do not reuse Coin-based PK scores |
| Post | `post_gifts`, one row/unit; recipient comes from Post owner | No recipient snapshot, no sent_gift_id, Post deletion cascades |
| Bag | `live_room_gift_events`, quantity=1, no sent_gift_id written by use_bag_gift | No sent_gifts row; Room deletion can erase source; quantity must be preserved |
| Legacy text Gift | `gifts(gift_type, sender, receiver, coins_spent)` | Validated catalog ID is local to send function and is not persisted; later name/price matching is unsafe |

Do not reconstruct quantity from Coin cost, Gems, mutable catalog prices or untrusted request payloads. Do not infer that every historical null sent_gift_id row is a trusted Bag settlement.

Confirmed cutoff: `competition.starts_at <= settled_at AND settled_at < competition.ends_at`. settled_at means canonical server-authoritative successful settlement/commit acceptance, not transaction start or a provisional pre-commit write. A transaction started before end but successfully settled at/after end is excluded. A failed/rolled-back attempt has no canonical settlement timestamp and contributes no points. Successful retries return the original immutable settled_at. Sender and Receiver use the same stored value. No pending-transaction drain is required. Adjacent cycles cannot both include the same settled Gift.

The minimal durable contract must bind quantity, resolved Gift ID, sender, resolved recipient and stable source identity to one immutable settled_at at actual successful settlement/commit acceptance, including Post/Bag/legacy surfaces. The exact trusted implementation is a Gift/Security dependency, not an approved pre-commit timestamp trigger. A later poll/worker must not invent a timestamp or re-stamp a receipt. Persist the canonical timestamp even when no current competition includes the Gift, so audit/rebuild uses the same fact. See the dedicated timestamp contract for the no-drain acceptance cases.

**STOP:** adding a hook/trigger/wrapper to those existing economic ingress objects changes Security-owned authority. No such hook, source-table trigger, RPC replacement, privilege change or backfill was implemented. Exact owner handoff is in [SECURITY-DEPENDENCY-HANDOFF.md](SECURITY-DEPENDENCY-HANDOFF.md).

## 6. Sender scoring

Server groups canonically successful settled entries by sender and sums bigint quantity for the featured Gift and cycle interval. Failed/replayed transactions add zero new units. x10 then x5 yields 15; it is not 2. Every entry must originate from the approved settlement adapter.

Proposed simple deterministic order: score DESC, latest canonical settled_at contribution timestamp ASC, stable participant UUID ASC. With positive quantities, the timestamp is when that participant reached the final score. UUID resolves identical timestamps. Freeze the same rule for both live ranking and final results.

## 7. Receiver scoring

Same canonically successful settled entries, grouped by snapshotted recipient, SUM(quantity). Do not resolve a historical Post recipient from a mutable/deleted Post at leaderboard read time. Distinct Sender and Receiver rewards, rules and grants; one participant may legitimately qualify in both modes, with separate award identities.

Use all supported ordinary Gift surfaces under the product request; do not silently narrow V1 to Rooms to avoid missing data. Legacy attribution support or explicit exclusion must be resolved before publish.

## 8. Top-50 visibility contract

`leaderboard_display_limit` is separate from winner tiers. Default 50, minimum 50, bounded maximum (proposed 200). Return actual competitors up to the limit; do not invent users when fewer than 50 exist.

Initial Sender tiers cover ranks 1,2,3,4–10. Receiver tiers remain independently configurable, with no mandatory Coin reward. A rank beyond all configured tiers is not a winner.

Canonical RPC response: server_time, cycle/status/rule revision, mode, ordered rows, my_entry even outside the display limit, prize-boundary information and stale/data-availability state. Derive my identity from auth.uid(), never an arbitrary client user ID. Each row contains rank, score, curated identity, winning tier or null. Return only bounded public rows and the caller's own row, not the entire ranking or raw Gift records.

A score gap equal to the cutoff score does not guarantee entry because of ties. Show the exact rank/score and describe additional units needed under the tie rule without a guaranteed-win claim. Completed competitions read frozen results.

## 9. Reward model

Versioned package items: `coins(amount)`, `vip(tier,days)`, `vehicle(item_id,revision,...)`, `accessory(...)`, `profile_frame(...)`, `title_badge(...)`. No final amounts, VIP levels, item IDs, lifetimes or art were invented. Sender rank 1 includes configured Coins, Vehicle A, VIP 7 days and frame; other tiers use configured packages. Placeholders remain draft-only.

Catalog identity != owned entitlement != equipped state. Virtual catalog supports identity/art; Bag stores consumable Gifts. A vehicle-shaped Gift is not evidence of a driveable/equippable Vehicle reward.

Proposed compatible extension: a small item-entitlement table keyed by user/item/grant with pinned presentation revision and explicit configured expiry, plus own-inventory read. No trading, Store, new currency or whole Inventory framework. Meaningful use/equip integration for each enabled cosmetic family must be delivered with its grant adapter. Unsupported families block publication rather than pretend to be granted.

`add_reward` updates wallets itself and writes history with default zero delta columns; `on_reward_created` also updates wallets for nonzero history delta columns. An adapter must select one reviewed path, preserve auditable coin deltas and never perform both credits. No current reward API supplies Competition award idempotency.

## 10. VIP extension semantics

Fresh read-only verification at 2026-10-06 14:38:17 UTC confirmed activate_vip_plan, set_vip_status and guard_profile_vip_authority. They validate tiers 1–4 and add duration to a valid active expiry even during upgrade, but assign vip_number directly and have no Competition grant identity. Reusing the raw reward tier can downgrade a stronger winner; repeating the call can extend twice. [VIP contract and current evidence](VIP-REWARD-CONTRACT.md).

For same active tier: new expiry = max(current expiry, server now) + configured days; rank-1 default concept is 7 days. For absent/expired entitlement: activate configured tier for configured duration. Preserve a longer valid expiry when upgrading; lock entitlement/profile and award record in the same transaction. Never shorten or downgrade.

Confirmed user decision, 2026-10-06: if a winner already has a stronger active VIP tier, retain that stronger tier and extend its expiry by the configured prize days. For a valid active entitlement, effective tier = max(current tier, granted tier), and expiry = max(current expiry, server now) + reward duration. For an absent/expired entitlement, activate the granted tier from server now. Read and update the current state under a row lock in the same transaction as the unique grant marker. Concurrent upgrade and reward grants must not overwrite one another. No pending lower-level VIP reward may be created for a stronger active winner. Example: Level 4 through October 20 plus Level 2 for 7 days remains Level 4 through October 27. Equal-level rewards extend that level; higher-level rewards upgrade while carrying the existing active expiry forward under the verified current VIP contract.

Idempotency is per frozen reward identity, independent of settlement run. Serialize that award, return its saved receipt if already granted, then lock/read the current VIP state and atomically commit the extension plus success marker. Same-key conflicting reward parameters are rejected. Rollback commits neither, and a successful replay never re-invokes the extension. These are adapter requirements, not implemented/tested behavior.

Reuse the existing authorized VIP path with the effective tier; do not change the VIP guard, broaden is_admin, or spoof service-role claims. Any required change to accepted VIP/Profile authority remains an owner-review dependency.

## 11. Weekly Gift rotation

Server worker creates at most one cycle per (series, cycle_key), serialized by series. Resolve an Admin override first, validating that it is an existing active approved pool Gift. Otherwise use deterministic round-robin over enabled eligible pool entries, excluding the immediately previous Gift if at least one alternative exists. A single eligible Gift may repeat; no eligible Gift blocks the next cycle with a visible Admin reason.

Persist the selected ID and presentation snapshot at cycle creation; never recalculate a past cycle from the current pool. Pool changes affect future selection only. No client randomness, automatic Gift creation or historical rewriting.

Admin configures an explicit weekly anchor and IANA timezone; store the resolved UTC interval. Calendar-week scheduling must account for DST when a non-UTC zone is used. No final launch weekday/timezone/pool was invented. Cycles may be prepared ahead; automated publication requires complete validated reward templates.

## 12. Settlement / idempotency

1. Acquire a per-competition lock only to serialize ranking freeze/reward workers; verify server end and uncancelled state. No pending-Gift drain or source-finalization waiting barrier. Read the authoritative successfully settled source; a stale replica or delayed feed is not sufficient proof of complete rankings.
2. Freeze final rankings and reward packages exactly once from canonical successful settlements satisfying starts_at <= settled_at < ends_at. A transaction that succeeds after the cutoff cannot add a pre-deadline timestamp or reopen results.
3. Materialize one durable grant key per reward item. The key excludes settlement_run_id so a new retry run cannot duplicate awards.
4. Each grant executes its existing-authority adapter and success marker in the same DB transaction with appropriate row locks. If the transaction fails, both roll back.
5. Persist failed attempts separately after rollback; retries process only pending/failed items. A crash after commit reads the prior success and cannot grant again.
6. Mark settled only when required grants are resolved. Keep immutable results and append-only attempt history.
7. Notify from a deduplicated outcome record after commitment; notification failure never repeats an economic grant.

Worker is server-only. Review permission does not confer grant authority. If an external provider is ever introduced, this DB atomicity is insufficient by itself; require provider idempotency before enabling that adapter. V1 needs no such provider.

## 13. Admin architecture

Add `/admin/competitions` to the accepted AdminLayout/router. Use first-class editors, not hidden direct SQL: list/create/type/title/banner; draft revision editor; start/end/timezone; existing Gift selector; weekly pool/order/override; per-mode rank tiers and reward cards; display limit; preview rules/rewards; schedule; inspect live leaderboard; final ranks; runs/item grants/retries; cancellation reason; archive.

Server validates every command, stale revisions, lifecycle transitions, assets and reward adapter readiness. Use no editable score field and no arbitrary wallet grant form. Preview is based on the saved configuration and its revision. Report missing migrations/authority clearly and disable unavailable mutations.

Do not inherit the existing Rewards menu label as proof of a usable Competition admin module. Routing and server authority both need explicit implementation.

## 14. Staff permissions

Minimum proposed capabilities: `can_view_competitions`, `can_manage_competitions`, `can_publish_competitions`, `can_review_competition_results`. No auto-grant to all Staff. Role defaults + individual override behavior must match the existing approved architecture; explicit false remains a denial.

Current model: `admin_role_permissions`, `staff_user_permissions`, `v_staff_users`; AdminStaff calls hardcoded overloads of `admin_update_staff_permissions`. The old `check_admin_permission(text)` only recognizes seven legacy categories and does not resolve the full modern per-user model. Frontend context also enumerates keys.

Adding proper keys requires a coordinated extension to these protected sources/view/RPC, not just a frontend boolean. This is a Security-owned dependency; no independent parallel Staff system or broad is_staff_member fallback was introduced. Backend denial tests must include ordinary user, view-only, manage-only, publish-only, removed Staff and direct RPC/table access.

## 15. UI surfaces

Home Championships links to `/championships` once the actual hub exists. Current accepted source renders it as an honest preview. Hub groups active/upcoming/recently finished cycles; cards link to `/championships/:id`.

Page: featured Gift art, title, explicit period/status, server-synced countdown, Rules/Rewards sheet, Sender/Receiver tabs, Top 50 rows, own-rank card outside 50, visible prize zone and historical results. Mobile first, Arabic/English and RTL, accessible tabs/dialog/focus, reduced motion and clear empty/loading/error/stale states.

Fetch canonical RPC on entry and about every 30 seconds while visible; prevent overlapping requests, abort/ignore stale responses, refresh on resume, stop timers on unmount. Countdown advances from a server_time sample using a monotonic elapsed clock and resync; never activate/end/settle from browser time. Displayed zero triggers refresh, not a lifecycle mutation. No raw transaction subscription or new Realtime publication.

## 16. Rooms Lobby banner integration

Existing path: `RoomsLobby -> DisplayLocation(locationKey="rooms.lobby.banner") -> RoomsBannerCarousel -> VisualCard`. Current destination validation already supports internal paths.

Use that slot with a Competition promotion linking directly to the active cycle, resolved from canonical Competition discovery. Keep title/status/CTA as HTML so cropping cannot cut baked-in text, retain existing mobile image variant, place art inside conservative safe margins. Hide/refresh the active promotion when cancelled/ended and let a stale direct link show honest completed status. New cycles must update their resolved destination durably; do not keep an old static "active" link forever.

No carousel redesign, timing/CSS overhaul or new asset upload is needed for foundation. General cropping work is recorded separately in [PLATFORM-POLISH-BACKLOG.md](PLATFORM-POLISH-BACKLOG.md).

## 17. Security dependencies — implementation stop

- **S1, blocking:** canonical successful settlement/commit acceptance timestamp across trusted Gift ingress, resolved Gift/recipient identity, immutable settled_at and original timestamp on replay. The owner must prove correct end-boundary inclusion without draining pending transactions; inserting a provisional pre-commit timestamp alone does not satisfy this contract. Existing source rows are incomplete, duplicate across mirrors, or cascade away. Needs Gift/Security-owned companion.
- **S2, blocking Admin parity:** extend protected Staff permission sources/RPC/view with four narrow capabilities; verify server precedence and denial. Do not patch existing authorities in this workstream.
- **S3, reward adapter review:** narrow worker access to Wallet/history and guarded VIP state, without authority bypass or duplicate credit. Cosmetics require a compatible local entitlement extension, not use of the consumable Bag as cosmetic ownership.
- A11 public-profile visibility is consumed as-is; leaderboard display must not bypass `quality_can_read_profile` by reading raw profiles under a new definer.
- No changes to B04, A15/D03, D02, Fix D/A09/A10, pg_net/C2, Storage boundaries, frozen Full Fix B/C or Security successors. No Realtime publication changes.
- No new evidence here is a claim that A11 reopened or that an existing Security issue was remediated.

## 18. Product decisions genuinely required

Resolved: successful settlement-time cutoff with no pending-transaction drain, preserve/extend stronger active VIP, xN units, independent Sender/Receiver modes, display >=50, configurable winner tiers, generic rewards, local-only work.

Resolved by the explicit VIP Product decision: higher current level stays unchanged and extends; equal level extends; a higher reward upgrades using the current expiry composition without shortening. No pending lower-level prize; same-grant replay must not extend twice. Active/ended cancellation compensation remains deliberately undefined and grants are blocked in that branch until separately decided; that does not require inventing a normal-cycle reward rule.

Later Admin configuration, not a reason to invent values: exact Coins, vehicles/frames/titles/assets, VIP levels, Receiver tiers, launch timezone/anchor, approved Gift pool. Eligibility conditions must be explicit before publish; no new age, geography, staff/bot or spend exclusions are assumed. Catalog/ingress eligibility remains in force.

## 19. Integration plan and independent local foundation

A. Reconcile the reviewed settlement companion and Staff permission contract against fresh metadata. Pin exact function signatures/definitions and do not replay historical migrations.

B. Independent private tables, internal SQL helpers, constraints/audit and synthetic ranking fixtures are now implemented and locally tested. The candidate migration was created through the installed Supabase CLI after reviewing help. Public/Admin RPC integration remains blocked; no cloud push.

C. Implement lifecycle/rotation and transactionally safe settlement adapters; enable reward types only with real ownership/VIP/Wallet support and Admin preview.

D. Add User hub/page/own rank/Rules and Admin parity together, then wire Home and current Rooms banner slot. No fake leaderboard fallback.

E. Run real local PostgreSQL tests with synthetic accounts/Gifts: x10+x5=15 for both modes; duplicates/replays/rollback; each supported ingress; exact start/end timestamps; started-before/settled-after exclusion while preserving the Gift; no-drain finalization with a pending Gift; immutable replay timestamps; concurrent finalize/send; tie stability; 51+ ranks/own row; fewer-than-50 users; rank11 nonwinner; configurable winners; pool empty/single/override; immutable old cycles; cancellation states; VIP tier/expiry cases; duplicate/crash/retry grants; direct bypass and Staff permissions; deletion preserving anonymous totals; profile privacy.

F. Test responsive UI at narrow mobile/desktop, RTL, keyboard, reduced motion, hidden/resume polling, network failure, missing backend and stale countdown. Run scoped lint, canonical build and diff checks. Local tests do not imply Production or physical-device acceptance.

## 20. Recommended execution order and current delivery

1. Accept the owner-scoped successful-settlement timestamp and Staff companion contracts, using the now-confirmed cutoff and VIP decisions.
2. Prove canonical quantity/cutoff/durability in local PostgreSQL before exposing a competition.
3. Build Competition schema, permission-controlled Admin configuration and server lifecycle.
4. Prove rewards/idempotency and freeze results.
5. Build mobile User UI + Admin views, wire Home and Rooms promotion, verify the full local slice.
6. Produce isolated local implementation checkpoint and rollout plan for separate explicit Production approval.

Initial delivery was this review, read-only evidence and Security handoff. The accepted continuation now adds a private local Competition candidate migration and a PostgreSQL synthetic suite: 16/16 tests passed. See [local implementation checkpoint](LOCAL-IMPLEMENTATION-CHECKPOINT.md) for exact behavior, evidence and limits. Canonical source integration, finalization, economic adapters, Admin/Staff and User/Rooms UI remain incomplete; no frontend build/device acceptance is claimed.

The remaining integration is blocked by the explicit authority boundary in the user's prompt, not by the closed VIP Product contract or routine design choices. Do not work around it with client scoring, incomplete sent_gifts-only ranking, a privileged browser grant path, a parallel Staff architecture or a disguised source-table trigger.

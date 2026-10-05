# FAMO SECURITY — FIX B MESSAGE AUTHORITY A04/A06 + FRONTEND COMPANION

Local candidate, 2026-10-05. No deployment authorization is implied. Database and frontend are separate checkpoints. No Cloud/provider mutation, production messages, real Gifts, credentials, or tokens were used by this continuation.

## Decisions and database contract

**A04:** Direct Chat actor is `auth.uid()` and must be an exact thread participant. Column grants plus RLS and an invoker trigger restrict inserts and state updates. Sender/thread/body/attachment/shared-content/creation fields cannot be rewritten. First seen receipt belongs only to the recipient and receives server time; a recorded receipt cannot be reset/replaced. Each participant may set only their own hide flag; hiding is idempotent and cannot be reversed through this contract. Ordinary physical DELETE is denied. Current SELECT policies/grants (A03) are untouched. Existing shared-content idempotency and trusted Gift trigger are retained. Reserved Gift envelope markers cannot be manufactured by ordinary inserts. Arbitrary `🎁` text remains ordinary text.

**A06:** Direct ordinary table INSERT/UPDATE/DELETE is removed. `send_live_room_message(uuid,text,text,text)` derives actor from `auth.uid()`, requires current same-room trusted admission, enforces chat-disabled with only existing `is_room_mod_or_admin` semantics, and retains `{success,message_id}` / error results and text/image/voice payload support. `delete_live_room_message(bigint)` resolves the row's actual room and requires current admission plus existing moderation authority before soft deletion. No caller-supplied actor or moderation room. `clear_live_room_messages(uuid)` remains byte/ACL-identical to B-AUTH1. No admission, seat, media, PIN, owner-model or lifecycle redesign.

Separate migrations:

- `20261005043644_fix_b_message_authority_a04.sql`
- `20261005043646_fix_b_message_authority_a06.sql`

Both have transactional predecessor guards for current protected functions, definitions, owners, ACLs, search paths, relevant relation RLS/ACLs, columns, policies, constraints, triggers and indexes. Guards reject drift/replay. The scoped changes are two existing RPC definitions, one new private invoker trigger function, one new trigger, and message write grants/policies. No SELECT policy, index, Gift function, Storage policy or provider object is changed.

## Frontend compatibility

Production base: `cd8368e27c530935c8cd5440c4f4e272ef604b40`. The deployable frontend is not built from the composed database checkout.

| File | Bounded changes |
|---|---|
| `src/lib/messageAuthority.js` | Same-room/current-context invalidation, coalescing, authorized room/Gift readback, admission revalidation, narrow payload exclusions. |
| `src/pages/LiveRoomPage.jsx` | Wire invalidator to chat hints; fence leave/unmount; merge only filtered admin payload; retain unrelated ban/is_active/background handling. |
| `src/pages/ChatPage.jsx` | Remove body-prefix Gift classification; consume canonical server rows; ID dedupe/order; bounded post-settlement refresh; prevent modal callback from purchasing twice. |
| `src/components/ChatGiftModal.jsx` | Remove client Gift-envelope INSERT; disable unsupported optional note with explanation; presentation/callback delay cannot recast successful settlement as failure. |
| `src/lib/giftUIHelpers.js` | Remove shared helper's duplicate client Gift insertion; retain settlement success/wallet presentation. |

`chat_cleared` / `chat_toggled` are hints only. The last trusted state survives denied/failed refresh; stopped or stale callbacks cannot apply state. `admin_room_update` cannot replace canonical `id`, `owner_user_id`, `chat_disabled` or protected message/Gift presentation fields. Nested payload objects are not flattened into room identity or chat authority. Existing unrelated top-level handling is retained. Generic Broadcast security remains a separate deferred review.

No GiftPanel edit was necessary: the active Direct Chat flow uses ChatGiftModal. No unrelated UI/functional source is imported from Gift Stabilization Pass A.

## Gift provenance and history

The existing server trigger `create_gift_message_from_sent_gift()` writes a `SENT_GIFT_JSON:` body into `messages` after the trusted settlement path. It supplies Gift presentation data, but this table/body has no immutable server-owned discriminator or verifiable transaction linkage capable of distinguishing historically client-created envelopes. Prefix, emoji, message ID, or apparently structured JSON is not evidence of settlement.

Therefore all unverifiable historical envelopes, prefix-only rows, and equivalent new rows use ordinary-message rendering. Trusted server-created rows remain canonical persisted rows and render once, without an additional client envelope. This is deliberately not claimed as rich Gift provenance acceptance. No historical backfill, schema expansion, economic change or synthetic canonical message is introduced. The optional note is visibly unavailable because no accepted server field supports it.

## Realtime / older clients

Direct text uses the existing optimistic/canonical merge. Canonical IDs dedupe Realtime/refresh results; ordering, seen receipts and own-hide remain. Existing unread triggers are retained. Voice keeps the accepted admission-fenced room reader: INSERT is a notification, canonical history remains ordered, denied/stale reads cannot repopulate messages, and reconnect uses a fresh reader. Publication configuration and read authority are unchanged.

Older clients attempting to manufacture Gift envelopes or mutate protected message fields will be denied. They may also misrender historical envelopes or trust old Broadcast hints until reloaded. Thus frontend-first deployment and an explicit old-client/re-entry plan are required; this local candidate does not claim that open old browser tabs have been retired. Do not roll back to an unsafe frontend after database enforcement. Server authority remains enforced even for old clients.

## Verification and evidence boundary

- Cloud-shaped and full composed local fixtures: installed N1 preservation; N2 46; B-AUTH1 94; C-AUTH1R2 89; 69 final message authorization cases passed on Cloud-shaped fixture; composed fixture passed 68 cases before the final unread-only assertion.
- A04/A06 cover anonymous/null/outsider/member, spoofed sender/thread, column immutability, recipient seen, own-hide, no DELETE, Gift markers, shared request replay/conflict, canonical Gift trigger, Voice admission loss/re-entry, wrong room, disabled chat, owner/moderation/revoked role, attachments, direct-write denial, drift/replay guards and full unchanged function/security fingerprints.
- Frontend companion: 15 cases. N2 frontend cleanup/admission gate: 21 cases. Retained Phase 4 consumer suite: 23 cases; covers Voice reader Realtime and safe projection behavior.
- Browser fixture: 320px, 390px, 1366px passed, no page exceptions or horizontal overflow. Uses real MessageItem/send callback and authority/reader modules with a synthetic SDK; it is not a physical-device or end-to-end hosted Realtime claim.
- Gift/economy: 49 retained cases pass using a test-only UTF-8 child-stream adapter. Two unadapted attempts failed final text fingerprint comparison; captured evidence isolates `نجيب` becoming `��جيب` at a stdout chunk boundary. SQL and assertions were unchanged. The adapter calls `setEncoding('utf8')` on child streams; it does not change clocks, race windows, fixtures or economic logic. Diagnostic reruns also passed. Failures are retained, not relabeled PASS.
- Team scoring (including ordinary 1v1 financial/scoring/result regression) passed unchanged. Team Assembly/ordinary 1v1 regression passed unchanged.
- Scoped ESLint: zero errors, 18 existing hook warnings. Canonical frontend build passed using Git Bash as npm script shell; the existing optional missing `tools/generate-llms.js` falls through to Vite as designed. No package script was changed.
- Final diff/clean statuses and artifact SHA-256 are in the handoff manifest.

## Preservation / supersession

Installed N1, N2, B-AUTH1 and C-AUTH1R2 functions/ACLs remain exact; tests compare all pre-existing functions and unrelated relation security, allowing only the two named A06 RPCs. A03 reads, B-AUTH1 clear, mic provenance/seat contracts and N2 frontend cleanup gate remain unchanged. Full frozen Fix B remains prohibited from replay.

Owned here: A04 write authority, A06 message write authority, required bounded frontend compatibility.

Still future: A14 PIN attempt controls, A15 media/token/worker/provider lifecycle and legacy credential retirement. No Voice issuance reopening. No LiveKit, Storage, pg_net, C2, Fix C or Fix D work.

Local catalog has 21 rows and exact before/after value fingerprint; send_gift_secure/use_bag_gift definition/ACL preservation is asserted. Coin debit, Gems, Bag consumption, commission, XP and settlement history are unchanged. The retained Cloud snapshot records 21 Gifts and SHA-256 `db9e70fa5623f5e6d981bb303f77ae4ca92fa39046ab1b02442ab49a9b60e780`; this is dated predecessor evidence, not a new Cloud read. Do not equate synthetic local catalog values with fresh Production values.

## Future rollout gates — not executed

1. Obtain separate deployment approval and fresh Cloud ledger/dependency/economy/read/publication reconciliation. Retained predecessor ledger is `20261005041341`; frozen B/C must remain unapplied.
2. Deploy only the paired frontend checkpoint after source/artifact verification. Verify UI, asset parity and bounded old-client refresh/re-entry handling. No unrelated Edge deployment is needed.
3. Explicitly apply A04 alone, verify guards, grants/RLS/trigger and Direct Chat/Gift boundaries. Then apply A06 alone and verify actual admission/moderation/send behavior and unchanged clear/read contracts.
4. Reconcile ledger, canonical fingerprints, existing 21-Gift catalog, economy, Voice fail-closed state and untouched Storage/provider state after each step.
5. Stop on mismatch. No blind db push, historical repair, full Fix B replay, or restoring unsafe broad grants. A forward repair requires separate scope approval; frontend rollback to prefix/Broadcast-trusting behavior is not a safe security rollback.

Hosted Realtime transport, browser cache retirement, fresh Production guards and actual rollout acceptance remain deployment-stage checks. Local tests cannot certify them.

## Candidate status

A04 = LOCAL CANDIDATE READY

A06 = LOCAL CANDIDATE READY

FIX B MESSAGE AUTHORITY A04/A06 = LOCAL CANDIDATES READY FOR DEPLOYMENT REVIEW

STOP FOR REVIEW. No deployment or Git push.

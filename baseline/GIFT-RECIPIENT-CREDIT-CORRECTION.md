# Gift recipient credit correction — LOCAL ONLY

Status: GIFT ECONOMY CORRECTION = LOCAL CANDIDATE READY FOR CLOUD APPROVAL.
Parent: 723fb21dccf9a0856273b7bc8974083e11e0d479. Branch: codex/gift-recipient-credit.
Local checkpoint tag: famo-gift-recipient-credit-local-2026-09-29.
Cloud version: **none — not applied**. **NO BLIND db push.**

## Exact product change

Only two installed function bodies change:

| Function | Correction | Existing behavior preserved |
| --- | --- | --- |
| public.send_gift_secure(bigint,uuid,uuid) | After sender debit, credit authorized recipient wallet by positive authoritative catalog gems_awarded. | Coins cost, XP/level, sent_gifts, Gift message/unlock and agency commission, request receipt/replay. |
| public.use_bag_gift(uuid,bigint,uuid,uuid) | After consuming one owned unit, credit authorized recipient wallet by positive authoritative catalog gems_awarded. | Sender Coins unchanged, ownership row lock, one Room event and remaining quantity, receipt/replay. |

Both use existing public.ensure_wallet and an atomic wallet UPDATE inside the same transaction. The existing durable wrapper locks both wallets in user-ID order and serializes requests using the actor profile. It still rejects missing wallets before dispatch; the patch does not change that contract. UPDATE holds the recipient row lock. A failure in any downstream work or receipt insert rolls everything back.

The migration uses SHA-256 guards on CRLF-normalized pg_get_functiondef for both leaves, assert_gift_ingress, legacy_gift_request and ensure_wallet; exact original hashes are in the manifest. Normalization is only for cross-platform guard comparison. The original installed definitions are patched at unique, guarded anchors; other bytes/properties/ownership/grants remain in place. A wrong predecessor or repeat application fails closed.

No blanket sent_gifts credit trigger. Historical add_gems_on_gift/add_gems_to_recipient remain unattached. No RLS/grant changes, new RPC, frontend/backend change, catalog DML, price/asset change or historical migration edit.

Bag is acquisition/inventory, not another economy. bag_only restricts paid acquisition; an earned Bag unit retains catalog Gems. Bag does not gain a sent_gifts row or a new agency commission policy in this correction. Normal supported Room presentation/history remains on its existing event path.

## Verification

Fresh read-only Cloud checks on 2026-09-29 matched the accepted leaf/helper/settlement/commission hashes and attached trigger inventory. Current catalog count is 21; Red Beast ID 80 remains bag_only=true. Ordinary clients cannot invoke the two leaves or directly write wallets, stock, sent gifts or Room Gift events, including column-level writes.

**49 focused local PostgreSQL cases passed**, using disposable synthetic actors and the existing Broadcast authority schema harness:

- Both missing-credit predecessors reproduced first.
- Correct guarded migration; incorrect predecessor and repeat application rejected.
- Old Chat/Bag receipts replay without retroactive credit.
- Chat cost/XP/level, recipient +5, sent history, Gift message and 20% commission; durable replay unchanged.
- Bag one-unit consumption, zero Coins debit, +5 Gems, one Room event; durable replay unchanged.
- Chat message failure, Bag event failure and final receipt failures roll back all financial/history effects.
- Zero stock rejection; concurrent same request once for both paths; two different requests cannot spend one remaining Bag unit twice.
- Classic public full request, Voice Room paid, Profile, Post and legacy-ID controls credit +5, not +10; replay unchanged.
- Client Gems/quantity overrides ignored; forged sender/owner, self/missing recipients, missing/inactive catalog, bidirectional blocks, denied Room access, VIP/exclusive and insufficient Coins rejected.
- bag_only earned units retain value; zero catalog Gems stay zero; changed receipt payload conflicts.
- anon/authenticated cannot write wallets/stock or call leaves; anon cannot call receipt ingress.
- Every unrelated installed test function, function owner/ACL/config, table RLS/grants, policy and attached test trigger unchanged by migration.

Node syntax checks passed for both test modules; staged git diff --check passed. No frontend build is needed: frontend and backend source are unchanged.

Test boundary: synthetic local database execution, not a Production send or physical presentation test. The harness reuses existing full Classic/Broadcast authority setup and exact installed financial definition fixtures (SHA-256 checked). Chat message and agency commission triggers are exercised. Voice Room access is a documented membership/denial fixture; it does not claim a new end-to-end Voice Room admission audit. Room event records are verified; downstream mic/PK presentation is not recharacterized. The unchanged legacy text/name overload is outside this correction and is not represented as a working Gems settlement path.

## Historical evidence — no compensation

Five durable Direct Chat requests recorded 17,038 declared Gems in the accepted investigation. This is **not a compensation amount** and does not establish historical debt. No wallet, receipt, sent_gifts, Bag quantity or compensation row in Cloud has been modified. Historical reconciliation remains a separate decision.

## Provenance and cleanup

The historical dirty workspace and prior team-arena-preparation worktree (including its three Phase 1 provenance changes) are untouched. This checkpoint is isolated from that uncommitted documentation. No diagnostic output, credentials, sessions or Cloud account rows are included. The checked-in predecessors.json is definition-only regression source, not a production data dump.

Each test run dropped its uniquely named gift_credit_* database in finally, including failed harness setup attempts. Independent database inventory and local server shutdown are recorded in the manifest. No Cloud resources were created. No deployment, push, Cloud migration, Gift send or wallet mutation occurred. QA/Classic/Music/PK/Team/Friends Beta/Phase 1 configuration was not changed.

## Next approval, not performed

Only a separate explicit Cloud approval may authorize this new migration. Immediately before applying it, re-read the exact predecessor/ACL/trigger inventory and stop on drift, especially any added wallet-credit trigger. Apply only this new migration and record local-to-Cloud version/hashes; never repair or replay history. No frontend/backend deployment is required by this candidate. Historical compensation is excluded.

Reproduce locally with Node and an isolated PostgreSQL listener at 127.0.0.1:54337, user broadcast_test, setting PSQL_PATH to the existing psql binary, then run node tests/gift-recipient-credit/database.mjs. The runner creates and removes its own database. It never connects to Cloud.

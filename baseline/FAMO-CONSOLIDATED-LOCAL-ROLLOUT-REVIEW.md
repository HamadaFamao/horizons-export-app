# Consolidated local security rollout review — 2026-10-05

## Reviewable independent A11 compatibility stage
This is NOT full A11 closure. Only additive readers and their isolated presentation adapters are ready for coordinated deployment review. No deployment is authorized by this document.

DB source checkpoint: 73bcf73a908abc72fea766f12c1b3de91d7fb22b (retains earlier exact reader checkpoints). SQL hashes are in tests/a11-frontend-isolated/manifest.json.
1. 20261005132941_security_a11_self_reader_compatibility.sql: append three self-only columns, preserve original41 and authority.
2. 20261005141326_security_a11_admin_room_cards.sql: bounded authorized derived participant cards, no room action changes.
3. 20261005144858_security_a11_recipient_interaction_reader.sql: one derived recipient availability boolean, existing canonical visibility/connections and DND.

Frontend: codex/a11-frontend-isolated / a11-frontend-isolated-local-20261005. Exact Production source base12b4d97bc9d5d14ea04c596196da9509f8aecd80. Only A11 source deltas from dad4c41,b2f1b6a,1248898,73bcf73. B04 creation UI and D02 generation are explicitly excluded. Existing A12 and N2 code remains intact.
Fresh public getfamo.com served index-60ea4308.js, HTTP200, SHA f7f8a07a2807f01e9eeb83141f76c001fdaed652c70e069e718b8ecfff24ad61. Rebuilding unchanged base with retained browser-public inputs reproduced that hash exactly. Isolated candidate uses the same inputs; main index-8d75728d.js, all artifact hashes retained in the manifest. Never deploy the earlier no-input Vite builds.

## Verification
- Exact isolated-source checks40/40; actual mocked Home/public identity9/9; interaction/Gift/effect9/9.
- Compiled candidate /auth boot at320/390/1366: rendered Google sign-in, HTTP200, no page exceptions or horizontal overflow. External HTTP/WS blocked. No real account/session/provider access.
- A12 actual share handlers320/390/1366 and N2 cleanup390/1366 PASS locally.
- Underlying reader proofs: self15, cards41, interaction22; combined current-profile shape30/30. Exact40 profile columns/defaults,10 constraints,9 policies,7 triggers and nested visibility helpers. Supporting tables synthetic/minimal; NOT a full Production restoration or real Realtime acceptance.
- Scoped lint0 errors/69 warnings; direct build and validated-public-input build PASS; diff check PASS.
- Exact three migration predecessor guards PASS in a fresh READ ONLY Cloud transaction. An initial verification harness wrote CRLF into a literal function body and failed closed; exact Git-blob bytes passed. Candidate SQL/guards were not edited or weakened.
- Initial local auth harness incorrectly expected an input; actual AuthPage is Google-only. Corrected assertion to actual sign-in button, preserved nonblank/error/overflow checks and per-width evidence.

## Proposed bounded order — approval required
Fresh ledger/full preservation baseline -> exact self append -> verify old41/self authority -> exact cards -> verify denied/authorized matrix -> exact interaction -> verify one-boolean authority -> deploy ONLY isolated frontend -> served artifact/input parity -> bounded authenticated Home/Collection/comment/chat/AdminRooms compatibility -> stop.
Immediately stop on any drift, failed assertion or source/artifact mismatch. No broad privilege restoration as rollback. Additive readers may remain installed if frontend fails; before any future base enforcement the old frontend remains structurally compatible with these additive readers. Never apply unrelated pending migrations or deploy inherited Edge source.
Production authenticated/browser acceptance and actual Realtime invalidation remain post-approval gates. This review does not authorize profile base revocation or claim full A11 closure. No new Product decision is needed for this stage.

## D02-TRIVIA-AI
Completed local candidate3f578d33cffa9179ddd797f3cd4a3cd4d4c27ccd remains unchanged. Fresh preflight at73bcf73 confirms ledger140, VIP and all five guarded dependencies exact, namespace absent and deployed v29 source unchanged. Existing73 mocked/reduced-fixture cases remain accepted; no live provider request. D02 is a separate approval item and is NOT in this A11 frontend or the three DB migrations. Its operational gate must establish old-worker/in-flight retirement and current gateway behavior before claiming the provider-cost gap closed. Do not infer this from a DB-only deployment.

## Held boundaries and remaining work
A11 full base authority, full Production-schema preservation, remaining write/admin enforcement and real Realtime semantics remain open; Storage lookup/drain must be reconciled before that cutover. This package is preparation only, not full A11 closure.
B0474 synthetic local cases remain accepted; real Vault secret ownership/retention, full-schema/provider restore and Production conversion/drain remain gates. No real secret or PIN material used.
A15/D03 remain local design/provider-retirement acceptance; Voice issuance was not reopened. Fix D follows deletion-scoped attachment access; public URL/drain enforcement remains provider-blocked. D01/D02 wider review remains partial. Private-profile authority remains deferred. No frozen Fix B/C replay, C2, pg_net or unrelated scope.
Gift/economy/installed successors were not edited; live economic hashes are retained evidence, not newly asserted here. No Cloud mutation, deployment, provider action, real messages/Gifts/users, secret lifecycle or Git push occurred.

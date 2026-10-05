# FAMO SECURITY — N2 FRONTEND COMPATIBILITY ISOLATED PRODUCTION CANDIDATE

Local-only verification, 2026-10-05. No deployment, Cloud queries/mutations, migrations, provider access, Storage operations, pg_net changes or Git push.

## Proven Production baseline

- Source: `79b26b77611d507d436f3582171e8ecc5294d0fd`.
- Tree: `e75e98dbf5fd699dc9529f3ff955987169c618bb`.
- Recorded deployment: `dpl_D9Go5YoM7ip1Qh2s3nh9gM5otQvx`.
- Proof chain: retained Phase 4 deployment manifest binds the checkpoint to its release; fresh getfamo.com HTML still selects the recorded main asset; all six fresh served JS/CSS/SW hashes match that release; rebuilding the unchanged source with canonical public inputs reproduces all seven recorded JS/CSS/SW artifact hashes exactly. No assumed parent or cumulative N2 source tree is used.
- Production main: `/assets/index-17724d44.js`, 4,498,023 bytes, SHA-256 `8341e17f88895cc551df82d27b4edba47a92ccc444028c276f1bf5c5f5326cd2`.
- Fresh Vercel control-plane alias metadata was not fetched; source attribution is supported by recorded deployment provenance plus fresh served-byte and reproducible-build equivalence.

## Current Production behavior

Both baseline Voice pages directly call `release_stale_live_room_mic_seats` inside cleanup, and seat loading awaits that cleanup before querying seats. Neither has a gate. Source-wide search finds exactly these two cleanup call sites and no alternative helper. The deployed main bundle has the corresponding ungated call. LandingPage is retained source; current App routes LiveRoomPage, not a separate LandingPage route.

## Isolated product diff

Exactly 3 product files, 63 additions / 16 deletions:

- `src/lib/voiceSeatCleanup.js`: exact accepted 43-line N2 helper.
- `src/pages/LiveRoomPage.jsx`: 10 additions / 8 deletions.
- `src/pages/LandingPage.jsx`: 10 additions / 8 deletions.

Accepted N2: `e3976e8dd1631d9ce7e9f5eaaf1fd96678207193`, tag `voice-authority-n2-local-20261004`.

N2's later LiveRoomPage includes an unrelated GiftAsset import that Production does not contain. Only patch context was adapted; that import and all later Gift/Fix B/Fix C work are excluded. The admission/cleanup callbacks before porting are identical between Production and N2 parent. After porting, both callbacks equal accepted N2. Reversing the approved literal edits restores exact baseline page bytes; helper bytes and the original frontend/browser suites equal accepted N2 exactly.

## Hunk inventory and behavior mapping

Each page has seven zero-context hunks, recorded with exact line headers and source hashes in `tests/voice-authority-n2/isolation-manifest.json`:

| Hunk | Classification | Behavior |
|---|---|---|
| Import helper | Required import/wiring | Existing N2 helper only |
| Ref + context + effect teardown | Required import/wiring | Room/actor epoch, unmount invalidation |
| Replace direct cleanup RPC body | N2 cleanup-gate compatibility | No pre-admission cleanup; seat reads continue |
| Begin admission ticket | N2 cleanup-gate compatibility | Clear prior admission; reject stale tickets |
| Accept successful admission | N2 cleanup-gate compatibility | Immediate mutable enable, no render wait |
| Reject failed admission | N2 cleanup-gate compatibility | Fail closed |
| Invalidate on leave | N2 cleanup-gate compatibility | Late responses cannot restore cleanup |

Helper coalesces overlapping calls, suppresses repeated 42501 until successful new admission, and safely resolves transport errors. Database remains the authority. No admission semantics, mic behavior, token/provider/media contexts, unrelated timers, UI layout or security grants change.

## Verification

| Suite | Result |
|---|---|
| Original N2 frontend suite, unchanged | 21/21 PASS |
| Additional denial reset / unmount checks | 3/3 PASS |
| Retained Phase 3A complete consumers | 38/38 PASS |
| Retained Phase 4 consumers | 23/23 PASS |
| Exact source reversal / helper / callback equivalence | PASS |
| Local browser fixture | 320px / 390px / 1366px PASS |
| Scoped ESLint | 0 errors; 26 identical pre-existing warnings; 0 new diagnostics |
| Canonical `node baseline/build.mjs` | PASS |
| `git diff --check` | PASS |

The older Phase 3A harness initially lacked `seatCleanupGateRef`. A local adapter injects the actual helper into its VM fixture; every original assertion remains unchanged. No original regression test file is edited. Edge/token checks in that retained suite are mocked tests of the inherited source, not current Cloud token acceptance or authorization to redeploy Edge.

Browser results cover the accepted synthetic timing fixture: load/seat rendering, successful admission, leave/re-entry, 42501 suppression, zero page exceptions and no horizontal overflow at each width. The original 390/1366 suite is byte-identical to N2; a wrapper additionally runs 320. No real Voice room, login, media or physical device is involved. This is not full Production room UI or physical acceptance.

## Build parity and release inventory

Final candidate main: `/assets/index-a1a6c1be.js`, **4,499,011 bytes** (+988 bytes).
SHA-256: `873fd8320fa0473f298b676c6479cac8e5c898ac566bc4ccf550b26c8164a69d`.

| Artifact | Result |
|---|---|
| Main index-17724d44.js → index-a1a6c1be.js | Approved gate + wiring and bundler references |
| Lazy index-0f8725ae.js → index-8deab39e.js | Byte-equal after replacing only main asset filename |
| index.html | Byte-equal after replacing only main asset filename |
| sw.js | New precache revisions/references |
| index-fa3c2585.css | Unchanged hash |
| vision_bundle-f1a6bff6.js | Unchanged hash |
| registerSW.js / workbox-080c8b91.js | Unchanged hashes |
| Lockfile / build config / dependencies / other source | Unchanged |

Lazy SHA-256: `e918bebddc099e7cfdef3facf1df234379cb1a52f98b884e62aa25cee57d081e` (27,293 bytes).
SW SHA-256: `231144f7501da89f2389527e67d7cb6a11b937b2063cbbdf185a55d928db732d`.
CSS SHA-256: `fa3c2585e2f1163f707c3fcc71ab6ae01aa4f2bbc40d044b8269fbfdb6214fcc`.

No generated artifacts or local tooling are committed. Built JS excludes Admin Gifts harness, C2 synthetic namespace, local security test markers, B-AUTH1 markers, and unpublished Fix B media-context protocol markers. Exact tree comparison independently proves no other product source changed.

Windows reproduction: use exact Git blob bytes, particularly LF in both Voice pages. Git auto-CRLF changes multiline literal bytes and therefore bundle hashes. The canonical public-input build reproduced Production first, then built this candidate. The historical npm script also references an absent optional generator and POSIX `true`; use the existing `baseline/build.mjs`, not a changed package/build script. No repository-wide configuration was changed.

## Deployment package boundary

**N2 FRONTEND COMPATIBILITY ONLY.** Future approval must deploy the built frontend artifact from this checkpoint, preserving existing Vercel routing/social handlers and public build inputs. Do not deploy the cumulative N2 branch. Tests/reports are outside the Production source graph. No DB migration accompanies this frontend release; do not execute N1/N2/B-AUTH1/C-AUTH1R2, frozen B/C, Edge or any provider operation. Inherited historical SQL/Edge files are baseline history, not rollout instructions; in particular do not overwrite the fail-closed Cloud Edge with inherited source.

Required before future deployment: explicit human approval, fresh Production baseline/parity recheck, deploy only this frontend, verify served asset parity and gate before any separately approved authority migration. Existing browser clients require normal update/refresh consideration; this local proof does not demonstrate all clients have updated.

Rollback: before DB N2, frontend rollback to current Production is compatible. After DB N2, do not roll back to the old pre-admission cleanup caller; retain the gate and use a reviewed forward correction.

## Cleanup and retained evidence

Browser processes/ephemeral loopback fixture servers close in finally. Temporary admission/browser adapters remove themselves. No databases, Cloud accounts, rooms, tokens or provider resources were created. Disposable browser-driver installation is removed after verification. Candidate build and sanitized logs/hashes are retained outside product source in the task evidence directory. Temporary dependency junction is removed after verification; its target is untouched. Accepted N1/N2/B-AUTH1/C-AUTH1R2 worktrees remain unchanged.

Branch: `codex/n2-frontend-production`.
Local tag: `n2-frontend-production-local-20261005`.
Exact final commit and clean status are provided in the handoff; this document belongs to that commit.

N2 FRONTEND COMPATIBILITY = LOCAL CANDIDATE READY FOR DEPLOYMENT REVIEW

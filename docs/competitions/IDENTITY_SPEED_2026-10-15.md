# Championship identity speed — 2026-10-15

Scope: improve protected leaderboard photo startup on slow links. No database, backend authority, reward, lifecycle, purchase, or cron change.

## Implementation

`src/features/competitions/protected-identity-source.js` starts three protected media reads concurrently instead of two. The third podium photo no longer waits for another photo to finish. The service's fourth slot remains available to metadata. Queue cancellation, token-bound in-flight deduplication, no-store, no completed-blob cache, deadlines, retry rules, and server authorization remain unchanged.

## Measured evidence

These are local network simulations, not measured Production cellular latency. They exclude application download and use fixed modeled server delays (350ms metadata, 700ms photo). The exact scripts and raw observations are included.

Transport benchmark: six 32KiB payloads, shared downstream bandwidth, RTT 150ms/1.6Mbps or RTT 600ms/400Kbps; sender → receiver → sender; mean values in milliseconds:

| Profile | Names before/after | Three photos before/after | All six before/after |
|---|---:|---:|---:|
| Slow 4G | 538 / 520 | 3281 / 2147 | 4650 / 3755 |
| Slow 3G | 1013 / 1010 | 7734 / 5406 | 11068 / 9754 |

Actual React leaderboard in the in-app browser, valid 49KiB PNGs, shared 400Kbps/RTT 600ms, timings until DOM images decode:

| Case | Names | Podium photos | All six photos |
|---|---:|---:|---:|
| Baseline Sender | 1049 | 9765 | 14082 |
| Candidate Sender | 1042 | 7013 | 12923 |
| Candidate Receiver | 1042 | 7126 | 13015 |
| Back to Sender | 1054 | 6920 | 12805 |
| Immediate tab + account switch | 1042 | 8012 | 14280 |

The browser result improves podium photos by about 28%, with similar names latency. Larger pictures and slower connections still take time; this does not establish a universal load-time guarantee or Production p95. The last case intentionally interrupts pending requests.

## Isolation and privacy checks

17/17 focused Node tests passed: queue capacity/metadata headroom, queued cancellation, token isolation, in-flight sharing, no completed-blob reuse, stale bytes discarded,403 not retried, cancellation during retry, progressive scores/identity, invalid viewer rejected. Command:

`node --test tests/competitions/identity-media-queue.test.mjs tests/competitions/identity-media-inflight.test.mjs tests/competitions/identity-read-retry.test.mjs tests/competitions/progressive-leaderboard.test.mjs`

Browser fixture switching cleared old labels immediately, then rendered only the second fixture viewer's names. A denied fixture response removed all six photos and profile links and showed anonymous Competitor labels. This tests UI consumption of denial and cancellation; it is not a new real Supabase block/authorization test. No security contract was changed.

## Release

Prepared from exact current Production deployment `dpl_CouTxp5SXXB6Ko9H3XkzEKvMQ6QF`. Compared all source files: only protected-identity-source.js differs. All non-dist package files byte-identical to baseline; CSS identical. Built 179-file package, main `/assets/index-699a75b2.js`. Deployment guards compare the alias before upload and immediately before deployment creation. Receipts and served hashes reside in `evidence/identity-speed-2026-10-15/`.

Ruby Heart was not ended or cancelled; no gifts sent, rewards granted, or account data edited by this work. Purchases remain closed.

Deployment `dpl_7XB9tCBbxA5im8VZznYBzHq8GuK5` is READY and aliased to getfamo.com. Seven served URL/asset checks passed. The browser initially retained the previous Service Worker bundle; a reload loaded `/assets/index-699a75b2.js`.
Production browser verification: all six Sender names and photos decoded; switching to Receivers showed all six Receiver names and photos, using the new bundle. Ruby Heart remained Live now. This was an ordinary connection smoke test, not a throttled live benchmark.

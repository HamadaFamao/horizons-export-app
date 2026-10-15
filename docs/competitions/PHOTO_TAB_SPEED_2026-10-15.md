# Competition photo switching performance — 2026-10-15

Scope: continue the approved competition photo optimization. Ruby Heart remains active; no settlement, gift send, reward grant, purchase enablement, migration, or account mutation.

## Changes

- Preserve visited Sender/Receiver panels within the same page, cycle and adapter/session scope. No localStorage, disk, shared completed-Blob cache or cross-tab/account reuse.
- Inactive panels stop metadata polling and cancel unfinished/queued media. Switching back revalidates on the server. Previously displayed photos may remain visible only until their original metadata deadline (maximum 30 seconds from authorization start); switching does not extend it. Denial/error and account/token changes redact normally.
- Profile thumbnails now 128px/64-color PNG, fallback112px above16KiB, rather than192px/96-color with160px fallback. Private-upload normalization unchanged byte-for-byte. Bounded processing queue and every before/after Auth, database, privacy, block, deleted-account and image-reference check remain unchanged. No Supabase authority change.

## Local evidence

47 focused Node assertions pass: image normalization/size/input restrictions, REST read gates, retries, media queue/cancellation, in-flight-only deduplication, viewer isolation, delayed results, metadata expiry and progressive scoreboard.

Browser test uses real React leaderboard/avatar components and valid PNG images, synthetic users, shared400Kbps and600ms RTT, modeled1.6s metadata and2s media server latency. Measurements include DOM image decoding and exclude initial application download. They are not actual cellular or live-provider latency measurements.

| Action | Baseline all6 | Candidate all6 | Baseline top3 | Candidate top3 |
|---|---:|---:|---:|---:|
| Sender cold |12566ms|9972ms|7478ms|6112ms|
| Receiver cold |12602ms|10076ms|7429ms|6177ms|
| Return Sender, original lease valid |12498ms|26ms|7346ms|26ms|

Synthetic thumbnail26670→13521bytes (49% smaller than immediately preceding Production).
Five browser privacy checks pass: denied refresh removes retained names/images/links; account switch clears immediately; only new account projection appears; hidden original lease expires without refresh; expired image cannot resurface on return. See `evidence/tab-speed-2026-10-15/`.

Cold loads still take seconds. The protected service's repeated fresh authorization remains a material latency floor. No checks were bypassed to make this result look faster. Returning after expiry correctly requires a fresh read.

## Release

Candidate rebased on exact deployment dpl_8x2kqJ854XLudW2PRrsgn3ch8FVr, backend baseline bundle reproduced byte-for-byte. Six scoped frontend source files and one normalizer only. CSS/cron/other backend/authority/economy unchanged. Deployment and served-hash receipts are stored beside test evidence.

## Final verification

- 25/25 isolated local Supabase Auth/Storage/REST integration cases passed, including block/delete, privacy and image-reference changes during download, revoked sessions, and unauthorized callers. Combined with 47 focused Node tests and five browser privacy regressions.
- Production deployed READY: `dpl_DBCzvVib7hw6Vwhi67Hpot2nFiQC`; rollback: `dpl_8x2kqJ854XLudW2PRrsgn3ch8FVr`.
- Served and browser-loaded main verified: `/assets/index-0838d76d.js`, SHA-256 `d6c80f64e3d13faef81862bafe345f62658c00bf197376cce1b367f55d3ccfb3`. First reload retained the previous cached bundle; second reload loaded the verified release.
- Live Sender and Receiver tabs each showed six decoded 128px profile thumbnails. A return to Sender initially retained three of six; expired images correctly required fresh authorization. Final Sender check showed six decoded profile thumbnails again (plus six decorative frame images). This is not evidence that every live return is instantaneous.
- Screenshot: `evidence/tab-speed-2026-10-15/live-senders.png`. Live scores remained visible; no competition lifecycle or reward action was invoked.
- Slow-connection numbers above are controlled local simulation, not a measured cellular Production run. Cold protected reads remain a follow-up performance opportunity.

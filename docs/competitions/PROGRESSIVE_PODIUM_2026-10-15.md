# Progressive podium image delivery — 2026-10-15

Scope: first-three competitor photos only. No SQL, grants, privacy contract, purchases, Gift attribution, Ruby Heart lifecycle or award changes.

## Remaining delay

The preceding live service measurement was 689ms median for identity plus prepared previews. The controlled 400Kbps/600ms replay delivers identity names around 1.4s, then the complete 96px podium images near 2s. Thus the largest remaining overall floor is the protected identity pipeline plus network latency; this patch does not claim to eliminate that floor. It removes avoidable waiting for full image bytes after authorization. The synthetic 96px image is 3882 bytes, so three base64 images alone cost 15528 bytes / about311ms on the shared 400Kbps link. Live photo sizes and mobile networks differ.

## Implementation

The client negotiates identity-progressive+json. Old negotiation still returns the unchanged 96px frames. For the new variant the server derives a 48px quality40 preview AND the existing 96px quality50 image from the same normalized protected image. Both representations are computed before the unchanged final media fence; no bytes leave until all existing per-photo checks pass and the final identity projection permits the source. All three small frames precede refinements in the response. Metadata is not delayed waiting for image completion.

The bounded parser permits at most seven records and one refinement per authorized preview. Version, viewer, source, duplicates, early refinement, size and format checks remain fail closed. The original total response byte cap remains. No new cache, public image URL, role, credential or SQL operation.

The React avatar accepts refinement only for the same current context, still-live effect, and original image deadline. Refinement does not extend expiry. Account/token/tab changes detach prior work; denial redacts the preview reference. Object URLs are revoked on replacement/unmount/expiry.

Tradeoff: the additional tiny image adds bytes and processing; full-quality and lower-row completion can be slightly slower. The first visible image is lower-resolution temporarily, then returns to the previous 96px quality. Do not equate first-visible with fully refined timing.

## Verification

51 focused tests passed, including progressive frames under final metadata denial, media denial, wrong viewer, missing storage, malformed/oversized/duplicate/foreign or prematurely delivered upgrades, truncated refinement, legacy compatibility and unchanged media authorization fences. Native Auth/REST/Storage and browser results are recorded in evidence/progressive-podium-2026-10-15.

Browser comparison uses identical 689ms service timing for both variants with an assumed equal stage split, shared400Kbps and600ms response delay. It exercises real transport, stream parser, components and image decoding using synthetic images. It excludes app download and sign-in, and is not a real throttled phone measurement.

Release uses a verified exact current Production source overlay (three frontend modules and two backend modules); unrelated working-tree Gift SQL is excluded. Production alias drift stops publishing. No migration is needed.

The initial preview payload in the fixture is624 bytes per image (2496 base64 bytes for all three), compared with15528 base64 bytes for all three full images. Both bytes and width are measured, not guessed. Object URLs for previews superseded within a React batch are explicitly reclaimed as well as committed URLs. Native integration completed32/32 with progressive negotiation and the approved projection migration applied to disposable local databases.

## Final controlled result

After all builds/native runs completed, clean final browser comparison: baseline Sender1986ms / Receiver1968ms; progressive first-visible Sender1611ms / Receiver1581ms (about19–20% faster). Refinement to the unchanged96px image completed at2169/2155ms. All six photos completed3711/3683ms versus3554/3514ms before. Names remained1401–1416ms, confirming that the authorization/network floor was not removed. Return within the original lease was38ms versus56ms in this run; do not treat these tiny differences as a network optimization.

Seven fresh browser safety checks passed: five denial/account/expiry tests plus delayed-refinement account isolation and rejection after denied revalidation. One intermediate comparison was interrupted by HMR and is retained with that label, excluded from results. Another ran under build load and is likewise separated.

## Production release

Deployment dpl_HZ5HBdwDEkwpQqmHT11cjL2hzgVC is READY and getfamo.com points to it. Served main /assets/index-b0b63943.js has verified SHA256 f1975e81618de603e563ad6bb1320da54f534a3ebc26fda65eb332fee11e97f9. CSS remains unchanged. Unauthenticated identity access returns401; execution remains arn1. The installed service worker initially served the previous frontend on the first reload; a second reload loaded the exact new script, verified from the rendered document. This distinction matters when comparing existing PWA sessions. Rollback deployment is dpl_4bZ8X5oKgA9GGu7u9j4R6BG6pnSC.

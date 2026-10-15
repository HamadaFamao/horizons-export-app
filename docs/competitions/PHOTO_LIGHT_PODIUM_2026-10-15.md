# Podium delivery image size — 2026-10-15

Scope: smaller delivery representation for the three ranked previews already included in the authorized identity stream. Production storage, uploads, PNG digests, standalone images, scoring and rewards are unchanged.

## Change and Security review

Only two runtime files change: `normalize-avatar.mjs` accepts an internal podium preset (96px, WebP quality 50); `identity-transport.mjs` selects it exclusively for the existing top-three stream preparation. Default delivery remains up to 128px / quality 64. No browser parameter can select a new authority path.

Before/after provider and SQL checks still enclose image reading and normalization. The final metadata projection still reconciles every stream image. Original lease expiry, account isolation, bounded service/decoder queues, no-store headers, metadata stripping and invalid-source rejection remain unchanged. No DB migration, new permissions, Storage mutation or reward execution.

## Controlled slow browser comparison

Real React components, protected source/parser and image decoding; synthetic identities and image. Shared 400 Kbps, 600 ms HTTP latency. Both variants replay identical previously observed regional service medians (747 ms metadata, 312.5 ms media); the metadata-stage split is an assumption. App bundle/sign-in/navigation download is excluded. This is not a live mobile-network benchmark.

| Run | Path | Previous first 3 | Candidate first 3 |
|---|---|---:|---:|
| 1 | Sender opening | 2365 ms | 2103 ms |
| 1 | Receiver switch | 2294 ms | 2028 ms |
| 2 | Sender opening | 2908 ms | 2045 ms |
| 2 | Receiver switch | 2363 ms | 2028 ms |

Candidate names: 1465–1523 ms. Candidate return to an already authorized tab: 37–51 ms (only until its original lease expires). Baseline run 2 Sender is an outlier, so do not use it alone to inflate the improvement. Median across cold paths: 2364 → 2036.5 ms, about 14%.

The detailed synthetic fixture is 112px, and the old encoder correctly does not upscale it: old 6410 bytes → candidate 3882 bytes, about 39% smaller. An initial size exploration accidentally enlarged to 128px (7516 bytes); that is NOT the actual baseline used for the comparison. Remaining dominant time is authorized metadata arrival (~1.5 s in this replay), not browser decoding. This change does not promise sub-second first opening.

## Validation

87 focused tests passed, including image fences, denial, source replacement, wrong viewer, session/account isolation, retries, bounded queues, parser limits, original lease behavior, metadata stripping and default/source byte preservation. Browser privacy results and Production verification are stored alongside this report under `evidence/light-podium-2026-10-15/`.

## Release boundary

Backend-only overlay over `dpl_B3Xz1dN1Ni9L3wM4FNcqYVXDcxLN`; exact old API bundle reconstructed and verified. All frontend and other service bytes preserved, including identity region arn1. Alias guards before file upload and deployment creation. Purchases remain disabled; Ruby Heart is not ended, cancelled or settled.


Production result: `dpl_EGHPS1HBYoojo3t8juAmeYDpBPBA` READY and aliased to getfamo.com. Unauthenticated identity request returns 401. Both tabs showed all six photos; podium images are 96px, remaining rows 128px. Browser-loaded main script remains index-579fb1cc.js. Actual mobile-sized display circles measured about 48–53 CSS px; reviewed screenshots show legible faces/artwork. Sender scores remained 6/5/3/3/1/1, Receiver 8/6/2/1/1/1; cycle visibly Live now. No live throttled timing claim is made.

Five browser privacy checks passed: denied revalidation clears names/photos/links; account change clears old projection immediately; new account owns its projection; inactive original lease expires; expired photos do not resurface on return.

Fresh deployment runtime sample: 4 successful metadata requests (median 970ms) and 12 successful standalone media requests (median 395.5ms); no unexpected non-200 identity HTTP results in this sample. These service times are not end-to-end browser latency. Rapid refresh then tab switch returned all six photos with no unavailable state.

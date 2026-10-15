# Competition photo service locality — 2026-10-15

## Finding and implemented change

Production identity service executed in Vercel iad1 (Washington DC), while Supabase is eu-north-1 (Stockholm). Verified with project/deployment APIs and x-vercel-id execution segment: arn1::iad1. Runtime log `region: arn1` is ingress and was cross-checked rather than mistaken for function placement.

Sequential identity metadata authorization followed by protected photo authorization made service latency the largest measured part of the first-photo path: observed prior medians were 1550ms for identity HTTP (24 samples) and 1146ms for media HTTP (111 samples). By comparison, the three 6410-byte sample thumbnails take about 385ms at 400Kbps excluding latency. Service elapsed includes verification, database, storage and image processing; it is not a pure network RTT measurement.

The release changes **only** vercel.json -> functions -> api/competition-identity.mjs -> regions = [arn1]. No default project-region change. Frontend, all runtime code, other functions and cron configuration are byte-identical. No cache or permission changes, migration, account change, competition lifecycle action, purchase activation or reward grant.

Vercel accepted the per-function region override on the existing plan. Deployment dpl_G8uahSh6rjgPfabEAc1rkVu8AQZa is READY and aliased to getfamo.com. Its identity request confirms arn1::arn1 execution. An unauthenticated request still receives 401. Rollback: dpl_2pTs7zVq9wifpiQmZA9AV5kPRNxm.

## Measured live results

After placement, observed median identity HTTP = 747ms (5 samples), median media HTTP = 312.5ms (30 samples). These are descriptive samples, not a randomized experiment; traffic, cold starts and sample counts differ. The saved maximums retain cold/slow outliers. The sequential median service component fell from 2696ms to 1059.5ms, about 61%.

In one unthrottled live browser reload, personal podium images decoded by 2494ms and all six by 3332ms, including navigation and automation-observation overhead. Receiver verification also decoded all six, including the three podium photos. Current profile names appeared and Ruby Heart remained Live now. No live slow-cellular claim.

## Slow connection replay

Local browser test uses the same React UI, identical protected source in both variants, same WebP bytes, and unchanged transport/authorization implementation with synthetic identities. It replays the above observed service medians at the HTTP boundary, with shared 400Kbps transfer and 600ms RTT, includes actual browser image decode, and excludes application download. Provider calls are synthetic inside this replay, never Production authority. The measured medians are fixed inputs; this estimates the network-sensitive user improvement and does not replace a real mobile carrier test.

The three podium-photo counter explicitly selects `.champ-podium-entry .champ-avatar img`, excluding decorative frames. Original freshness deadlines, cancellation, token isolation and privacy regression checks remain in place.

## Verification and reproducibility

All prior package files were SHA-256 checked before packaging. A structural comparison proves that deleting the one regions property returns exactly the prior config; the package diff is vercel.json only. Alias drift guards ran before upload and deployment creation. Served JS/CSS hashes match the prior release. No new runtime code means the established authorization checks are byte-identical; the live authenticated/unauthenticated paths were verified after the placement change.

Preserve this single-function region override in future packages. Source preparation is server/competitions/regional-photo-release/prepare.mjs; all receipts and sanitized timing-only logs are under evidence/regional-photo-2026-10-15.

Official references checked:
- https://vercel.com/docs/functions/configuring-functions/region
- https://vercel.com/docs/regions
- https://vercel.com/docs/cli/logs
- https://supabase.com/changelog/cbc-tls-ciphers-deprecated (upcoming TLS cipher change; unchanged Node 24 runtime)

## First slow-network replay result

Sender podium: 4628ms before, 3024ms after. Receiver podium: 4632ms before, 2967ms after. All-six images: 7015ms to 4543ms and 6974ms to 4506ms. This is a controlled replay using the service samples above; it is not the old fixed-200/400ms synthetic benchmark and must not be mixed with that baseline. It suggests about 35% improvement to the podium under this slow-wire scenario. Runtime/service/code byte parity and authenticated live rendering were verified separately.

## Repeated replay and privacy result

The repeat confirmed Sender podium 4627ms to 3001ms, Receiver podium 4597ms to 2938ms; all-six completion 6984ms to 4510ms and 6940ms to 4464ms. Both runs use the exact same measured server-delay inputs. This checks replay repeatability, not additional independent Production samples.

All five local browser privacy regressions passed: denial clears names/links/photos, account switch clears immediately, only the new account's projection appears, the hidden panel expires at its original deadline, and expired photos do not resurface. Three diagnostic-sanitization tests also passed. These complement the unchanged runtime hashes and live authenticated rendering/unauthenticated denial; no real account was blocked or changed for testing.

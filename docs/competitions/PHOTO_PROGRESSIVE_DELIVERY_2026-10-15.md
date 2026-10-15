# Progressive podium photos — 2026-10-15

## Outcome and scope

The first three eligible profile photos can now arrive on the same protected HTTP response as identity metadata. Their preparation overlaps the existing second identity fence. Names are streamed as soon as final identity authorization completes; each photo is streamed after its own unchanged provider/SQL/Storage checks. The earlier full-response bundle experiment was rejected because it delayed names.

No SQL, role, permission, stored photo, catalog, purchase, scoring, Gift, VIP or reward state changes. Ruby Heart remains running; no gifts were sent and no prizes were granted on Production. The tests that create/end cycles or send gifts use disposable local fixtures only.

## Security contract

- Existing metadata checks remain: initial provider verification plus two fresh provider/SQL stages. Only an already-authorized intermediate result is used to prepare optional bytes. The final metadata projection must still allow the exact same photo URL and viewer before a preview is included.
- Every prepared photo uses the existing before/after provider and database fences, fixed Storage reader, digest/source validation and bounded WebP normalization. No auth result or image is cached across requests/accounts.
- An original member token calls the existing read-only `competition_public_read` for up to three rank hints. The hint grants no access. Images still require the private identity authority; missing hints use normal protected requests. Numeric and string ranks are supported.
- Each prepared image reserves existing service capacity. Metadata + three previews fill the existing four-operation limit. No additional role/credential or public media URL.
- Exact Accept negotiation; older JSON/PNG clients still work. `private, no-store`, CDN no-store and Authorization/Origin/Accept variation remain.
- Stream parser: at most four records, three previews, 16 KiB per image, 256 KiB total, bounded absolute request timeout, signature/type validation. Pending preview promises belong only to that response. Account/token/tab changes and the original 30-second UI lease still control disclosure. A stream may finish in the background within its original deadline; it cannot attach to another account.
- First-record failures now clean stream bookkeeping as well as successful streams. This final small cleanup was rebuilt and released over the first deployment; initial receipts are retained.

## Validation

- 82 focused Node tests passed. The final bookkeeping correction passed all 20 stream-specific tests again.
- 31 actual local Auth/REST/PostgreSQL/Storage checks passed, including block/logout during streamed download, deletion, replacement, worker revocation, private helpers and net exposure fail-closed behavior.
- 9 existing trial/public-RPC integration tests passed, including the added actual member-token podium read with string ranks. The older identity fixture uses its actual ranking SQL as the performance hint; it does not install the public trial RPC. Private disclosure checks use real Auth/REST/Storage there.
- Five browser regressions passed: denied revalidation removes retained names/photos/links; account change clears immediately; only new account projection displays; inactive original expiry clears; expired images cannot reappear.
- Exact-source Production build succeeded; no broad worktree deployment. Existing CSS, other APIs, cron and identity `arn1` placement are preserved.

## Slow-link browser evidence

Two repetitions, synthetic identities and identical image bytes. Shared 400 Kbps transport and 600 ms RTT, actual React/avatar/parser code and actual browser image decoding. Both variants replay the last measured regional service medians (identity 747 ms, photo 312.5 ms). The metadata time is modeled as 374/373 ms across its two preparation phases; that phase split is an assumption, not a measured Production span. Production samples are not independent/randomized. Timing starts with leaderboard acquisition and excludes app bundle download, route boot and sign-in.

| Mode/run | Previous three photos | Progressive three photos |
|---|---:|---:|
| Sender 1 | 3571 ms | 2419 ms |
| Receiver 1 | 2990 ms | 2333 ms |
| Sender 2 | 3157 ms | 2353 ms |
| Receiver 2 | 3288 ms | 2559 ms |

Median: 3222.5 -> 2386 ms (about 26% faster). Names remained around 1.4–1.5 seconds. Returning to the authorized retained panel took 30–56 ms, without extending its original lease. These are controlled local replay results, not live cellular timings.

See `evidence/bundled-photo-2026-10-15/` for test outputs, manifests, served-hash proof, browser results and deployment receipts. Initial live navigation observations are separate from throttled replay and include application startup/automation overhead.

## References

[Vercel streaming](https://vercel.com/docs/functions/streaming-functions), [Supabase TLS changelog](https://supabase.com/changelog/cbc-tls-ciphers-deprecated). Node 24 and the existing REST interfaces are retained.

## Final queue correction and live verification

One live Receiver switch exposed HTTP 429 while existing photo work filled the service. This was fixed before completion: metadata may wait up to four seconds in a queue of at most four requests; active work remains capped at four. Disconnects remove waiters and queue timeouts return retryable 503. Photo reservations and all security fences are unchanged. Queue exhaustion/disconnect/timeout tests were added; the final affected suite passed 46 checks (85 unique focused checks across the complete change). This is a backend-only follow-up over the verified frontend.

Final slow-link run: Sender 4420 -> 2402 ms; Receiver 3066 -> 2378 ms. The baseline Sender had overlapping initial work and is an outlier; the earlier two-run comparison is retained above rather than using that outlier to inflate the improvement. Final cold podium times are still about 2.4 seconds. Final names were 1513/1486 ms. Returning to the retained Sender panel took 52 ms.

Final READY deployment: `dpl_B3Xz1dN1Ni9L3wM4FNcqYVXDcxLN` on `getfamo.com`.
Main script: `/assets/index-579fb1cc.js`, SHA-256 `d9ebaa976b2cce8000b545b5fcb4638cbfbe09f69391b42536b11330bee2f925`.
Pre-change rollback: `dpl_G8uahSh6rjgPfabEAc1rkVu8AQZa`; intermediate receipts are preserved.

Live DOM verification loaded that exact script, showed three podium images and ultimately six images on both tabs, and showed Ruby Heart **Live now**. Sender observation 1727 ms and Receiver switch 1435 ms on the current unthrottled connection; these single observations include polling/automation overhead and exclude initial blocking inside the navigation tool, so are not controlled cellular benchmarks. Refresh + rapid tab switch also completed with six photos and no unavailable-details message. Screenshots: `podium-stream-senders.png` and `podium-stream-receivers.png` in the evidence directory. No lifecycle/reward action was taken.

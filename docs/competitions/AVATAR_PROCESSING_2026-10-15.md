# Avatar processing correction — 2026-10-15

User explicitly approved bounded processing queue, lighter thumbnails, local tests, then Production deployment. Ruby Heart lifecycle and grants remain excluded.

## Confirmed issue
Previous deployment diagnostic sample: 321 media HTTP requests, 20 HTTP503. Eighteen storage_read failures returned503 within45–228ms. The normalizer rejected the third simultaneous image although the client requested three podium photos. Remaining occasional Auth/RPC/network delays also exist; this change is not an instant-load guarantee.

## Change
Only runtime source: server/security/local-candidate/normalize-avatar.mjs. Two active transformations remain the limit. Profile thumbnails can wait FIFO, maximum4 waiting and3000ms. Excess/expired waits fail closed; slots are transferred directly and released on decoder errors. Private uploads keep their original byte limits and encoding options. Profile thumbnails use192px PNG/palette96/effort1/compression6, falling back to160px above32KiB. No completed image cache is introduced.

Provider checks, session/worker revocation, DB/RLS rules, no-store, source allowlist, metadata stripping and authorization before/after reading images are unchanged. SQL, storage objects, account data, purchases, cron and economy are unchanged.

## Validation
18 focused tests passed, including simultaneous3, bounded12-request overload, timeout cleanup, corrupt input, byte-identical private upload output, allowlist/MIME/size limits and every existing authorization gate.
25 integration cases passed against disposable actual Supabase Auth, PostgreSQL and Storage. Includes bilateral block/delete, revoked session/worker, replacement/block during download, private storage isolation and net-exposure fail-closed guard. Synthetic accounts only.
Representative512px synthetic source: old51185bytes, new26670bytes (48% less). An already-small128px source was unchanged in size; savings depend on the source. No universal48% claim.

Release package is cloned from dpl_7XB9tCBbxA5im8VZznYBzHq8GuK5. Rebuilding the old source with identical minified settings matches the deployed backend SHA256 exactly. All179 file hashes verified; only api/competition-identity.mjs changes. Frontend bundles and cleanup schedule03:17UTC are byte-identical. Alias guards run before upload and immediately before deployment creation.

Slow-network and live verification receipts will be recorded in evidence/avatar-delay-2026-10-15/.

Slow-link model (400Kbps shared, RTT600ms, fixed metadata1600ms/media2000ms server delays; same3-request concurrency, six valid synthetic PNGs): average podium9595→7385ms; all six16947→12478ms; names2256→2255ms over Sender→Receiver→Sender. This measures transported bytes, not DOM decode or live cellular performance; application download excluded.

## Production verification
Deployment dpl_8x2kqJ854XLudW2PRrsgn3ch8FVr is READY on getfamo.com. Seven served page/asset hash checks passed. Rollback deployment: dpl_7XB9tCBbxA5im8VZznYBzHq8GuK5.

Browser: six Sender and six Receiver names/photos rendered and decoded at192×192, proving the new normalizer is serving both tabs. Ruby Heart remained Live now. Screenshots and DOM observations are saved with the release evidence. This ordinary browser smoke test did not measure cellular end-to-end latency.

Initial post-release log sample:18 media requests, allHTTP200, zero503 or storage_read failures. Media service times1658–5472ms, mean2326ms. Only3 metadata requests in this sample. This small sample is not comparable traffic volume or a Production p95; occasional provider/network delays remain possible. No claim that every missing-photo cause is fixed.

No gifts sent, no competition ended or cancelled, no rewards granted, no database/Storage/account mutation, and no purchase enablement.

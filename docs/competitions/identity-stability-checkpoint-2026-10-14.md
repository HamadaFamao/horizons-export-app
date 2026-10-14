# Competition identity stability checkpoint — 2026-10-14

The timed automatic cleanup succeeded before the final release. The daily schedule is restored to 03:17 UTC, and the final identity stability bundle is live on getfamo.com. Ruby Heart remains active; no stop or reward operation was performed.

## Actual causes and changes
Successful identity reads could still produce a temporary unavailable state: UI freshness rejected every refreshing query, while a 30-second authorization was refreshed 30 seconds after completion rather than before its original request-start deadline. Avatar revision updates discarded still-authorized bytes immediately. An independent public leaderboard read also suffered a transient network fetch failure.

Refresh now begins 15 seconds before the original identity deadline. Names and already-authorized photos remain visible during same-account revalidation only within their existing deadlines. Fresh metadata alone cannot extend old photo bytes. Expiry, a definitive denied read, account/token/source change, hidden privacy decision or failed revalidation clears personal presentation; ignored-abort late responses cannot restore it.

Protected GETs and the read-only public Competition RPC have one bounded retry for network/502/503/504 failures, with 250ms backoff, one total timeout and the original token and owner. Denials are never retried. Scores remain independent from private presentation.

## Security scope
Before implementation, the diagnostic additions were described to the user. Server code now emits only whitelisted stage, outcome, duration, status, short code and cleanup counts. No raw errors, identity names, participant IDs, credentials or private URLs are logged. Existing host, CRON_SECRET, native worker Auth, registry/session, net rejection, Storage and commit-time privacy checks are preserved. No SQL migration, net ACL change, Staff grant, worker credential/lease change, VIP grant or Gift mutation was needed.

## Timed Cron proof and restored schedule
- Automatic request: 2026-10-14 19:19:59.126 UTC (21:19:59 Oslo), request hhcdz-1792005599126-6e7a29785682.
- Deployment dpl_J5YHt7NQFy5B7vz5Epd29xdhviv9, native deployment hostname, User-Agent vercel-cron/1.0, schedule 11 19 * * *, HTTP 200.
- Native cleanup diagnostic: claimed=1, removed=1, failed=0. The existing deleted tombstone was safely acknowledged; this does not establish deletion of a newly present object. The active private avatar remained intact.
- No manual Run was invoked after the separate 18:33 UTC test. Manual native Run evidence is not substituted for this timed execution.
- Final verification confirms one enabled Cron definition, /api/competition-identity-cleanup, 17 3 * * *, attached to the final deployment.
- On Hobby, execution can occur within the scheduled hour rather than at an exact minute: [Vercel Cron usage](https://vercel.com/docs/cron-jobs/usage-and-pricing). The configured schedule is nevertheless 03:17 UTC.

## Tests and live acceptance
87 fresh focused checks passed: 63 unit checks (58 identity/authority plus 5 public-read retry), 6 real React/browser presentation scenarios, and 18 real local Auth/REST/Storage scenarios. UI fixtures mocked presentation only; they did not invent Security authority. Full A11 REST and native Storage used separate disposable application databases. Both isolated builds passed.

Live final bundle index-accb19c1.js is loaded by the browser, and served HTML/Service Worker/assets match the frozen package hashes. In hayah's ordinary session, Sender rank 1, score 1, name and two decoded protected 256px Blob images remain visible during Refresh. Receiver score 1 remains opaque (Competitor, no private image), with zero prize positions, as required by that viewer's authorization. Receiver-owner positive live acceptance remains unavailable because that account was not accessible; local provider checks cover positive access.

Responsive final-page checks at 320, 390 and 1280 show no horizontal page overflow. Screenshots are saved in the task visualization directory. Sustained network outages remain capable of withholding personal details: lease expiry continues to fail closed.

## Exact release and preserved state
- Final Production deployment: dpl_B2QzdZR19ZXHL44CpdSM33aUfbFF.
- getfamo.com alias and READY state verified after build; initial BUILDING observation was followed by successful verification, without redeploying.
- Rollback deployment: dpl_GSxqaLxgUXftszr5E4yvNdivMr9R.
- Frozen source preserved 696 files from the prior approved package; six scoped Competition presentation/read files changed.
- Read-only SQL: Ruby Heart active, featured Gift 90, one accepted entry/quantity 1, trial_awards=0, trial_stops=0, one active private object, media states active=1/deleted=1.
- Existing finite worker leases still require operator renewal before their recorded November 13 expiry; this release does not extend authority.

Evidence is in [identity-stability-2026-10-14](evidence/identity-stability-2026-10-14/), particularly automatic-cron.json, final-verification.json, live-state.json and the test outputs. The source commit/tag is recorded in the accompanying final response.

# Identity projection performance — 2026-10-15

Status: diagnostic API deployed; optimized database function tested locally only, Production SQL approval pending.

## Evidence and cause

Deployment `dpl_4bZ8X5oKgA9GGu7u9j4R6BG6pnSC` adds only bounded numeric request-stage aggregates to the existing identity API. No token, name, UUID, source URL or exception message is logged. Exact prior API bundle and unchanged frontend bytes were verified. Current main remains `index-579fb1cc.js`, identity executes in arn1. This diagnostic release is not itself a performance improvement.

Ten successful live metadata/preview responses: median 831.5ms, range 783–1293ms. Per-request counters retain 12 provider checks, eight protected RPCs and eight independent net exposure probes for metadata plus three photos. Provider checks were generally 30–60ms each. Slowest protected RPC in typical requests was 381–453ms, predominantly REST request time rather than provider verification. Timings overlap and must not be added as wall-clock duration. Production JIT is off; it is not the cause. One initially observed unavailable UI state did not reproduce after reload; subsequent captured requests succeeded. Do not claim its cause was conclusively fixed.

`read_identities` previously references the lateral `profile_avatar_source` result twice while building JSON; PostgreSQL may inline that expression and repeat its privacy/source work. The candidate makes the visible identity rows a MATERIALIZED CTE so each source expression is evaluated once within each fresh SQL statement. The full result is rebuilt on the second independent request, and all existing viewer, board, disclosure, photo and post-read checks remain. This is not a result/authorization cache.

## Local result

Same ordinary synthetic viewer, one real local Gift-derived participant, native Auth/REST/Storage fixture, eight sequential requests per version:

- Old request times: 112, 109, 276, 195, 179, 119, 134, 130ms (median132).
- Candidate: 89, 96, 84, 86, 84, 86, 79, 82ms (median85).
- About36% lower median in this fixture. This is local request time, not browser time or a promised Production improvement. Baseline and candidate were sequential batches, so warm-up/noise can affect the exact percentage.
- Every response compared exactly equal; owner and ACL unchanged.
-32 native integration checks passed, including block both directions, deletion, photo privacy, replacement, worker revocation, actual logout during ordinary/streamed download, original private Storage and cleanup boundaries.
-45 focused diagnostic/pipeline checks passed, including concurrent-request metric isolation and sensitive-field rejection.

## Exact proposed Production change

`supabase/migrations/20261015194106_competition_identity_projection_once.sql`

Changes ONLY `famo_identity.read_identities(uuid,uuid,text)`. No table rows, indexes, profile/privacy settings, grants, roles, RPC capabilities, Storage buckets or objects, catalog, Coins/VIP, Gift scoring, lifecycle or rewards are changed.

Predecessor must match live-verified MD5 `41b6bb1a9a858c2dd421cf305d5b3b41`, owner postgres, existing exact ACL, STABLE SECURITY DEFINER and empty search_path. Transaction-local lock timeout3s and statement timeout15s. Postflight retains owner/ACL/function security attributes. Repeated application or predecessor/ACL drift must fail atomically.

The reviewed migration body is identical to the native-tested local candidate. Production activation requires the user's explicit approval for this Security-owned database function; earlier image-processing deployment approval does not by itself approve a new SQL migration.

## After approval

Re-read exact predecessor/hash and alias; apply only this named migration; verify owner/ACL/body and both live tabs. Compare current per-stage timings and replay the measured service path on the existing shared400Kbps/600ms browser harness. Do not advertise an end-to-end timing until measured. Ruby Heart remains active; purchases and award execution remain untouched.

References: Supabase [sessions](https://supabase.com/docs/guides/auth/sessions) and [getUser](https://supabase.com/docs/reference/javascript/auth-getuser). Existing live-session validation remains mandatory; no claims-cache substitute was introduced.

Migration safety test completed: exact predecessor accepted, repeat/body drift rejected atomically, ACL drift rejected without modifying the function (3/3). The pending approval is solely for this named SQL migration.

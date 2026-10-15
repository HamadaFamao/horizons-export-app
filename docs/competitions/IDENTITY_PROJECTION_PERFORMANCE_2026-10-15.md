# Identity projection performance — 2026-10-15

Status: exact named migration explicitly approved and applied to Production on 2026-10-15. Live verification passed; performance and browser evidence below.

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

## Exact approved Production change

`supabase/migrations/20261015194106_competition_identity_projection_once.sql`

Changes ONLY `famo_identity.read_identities(uuid,uuid,text)`. No table rows, indexes, profile/privacy settings, grants, roles, RPC capabilities, Storage buckets or objects, catalog, Coins/VIP, Gift scoring, lifecycle or rewards are changed.

Predecessor must match live-verified MD5 `41b6bb1a9a858c2dd421cf305d5b3b41`, owner postgres, existing exact ACL, STABLE SECURITY DEFINER and empty search_path. Transaction-local lock timeout3s and statement timeout15s. Postflight retains owner/ACL/function security attributes. Repeated application or predecessor/ACL drift must fail atomically.

The user explicitly approved this named Security migration. The deployed body was compared exactly with the candidate after LF normalization; no additional function or privilege was changed.

## Production activation and measurement

Preflight confirmed the exact predecessor, owner, ACL and stable current alias. Supabase apply_migration returned success. Postflight owner, ACL, STABLE SECURITY DEFINER and empty search_path are unchanged. board_users retains hash 48fbb0769fa88041bd69db6835e7f820. The new Production hash is 487d105e71a552905de2b2aaf9eadfb3. The earlier local hash 00861dd73bb881f9b8debdb6374549a5 used different line endings inside the function body; exact LF-normalized comparison passed. A new local test reproduces the Production hash and verifies that the prepared, unused rollback restores the exact predecessor and authority.

Post-only diagnostics start 2026-10-15T20:08:48Z, after successful activation. Thirteen successful identity/preview responses: median 689ms, range 629–1125ms, compared with the preceding ten-response median 831.5ms. Observed median reduction 142.5ms (17.1%). This is service response duration, not full navigation/photo display time. Separate sequential samples include network and warm-up variability; this is not an isolated randomized SQL benchmark. All captured HTTP completions were 200; eight protected RPCs/probes and twelve provider checks remain per metadata-plus-three-photo request.

Live browser verification: sender and receiver top-three photos decode at 96px, all six visible names and profile links present. Sender scores 6/5/3/3/1/1; Receiver scores 8/6/2/1/1/1. Ruby Heart remains Live now. Account settings, points, purchases, lifecycle and awards were not mutated. No frontend or API redeployment was necessary; the previously verified release remains active.

## Controlled slow-wire browser replay

Local-only fixture tests/competitions/identity-projection-preview uses the same current 96px transport, client parser and UI for both variants. It shares 400Kbps across image/metadata responses and delays response chunks by 600ms. Whole-service medians 831.5/689ms are replayed with equal stage splits as a modeling assumption, not directly measured stage latency. Separate photo calls retain the same 312.5ms delay in both variants. App download, login and real cellular variability are excluded. No live identities or images are copied into the fixture.

This measures browser rendering under a controlled model, not phone performance. See browser-comparison-run1.json and browser-comparison.json for independent repeats and browser-privacy.json for account/denial/expiry checks. The improvement is modest; do not claim instant avatars or that the remaining latency has been solved.

References: Supabase [sessions](https://supabase.com/docs/guides/auth/sessions) and [getUser](https://supabase.com/docs/reference/javascript/auth-getuser). Existing live-session validation remains mandatory; no claims-cache substitute was introduced.

Migration safety tests: 5/5, including exact deployed LF body and unused rollback. The previous 32 native privacy/Auth/Storage and 45 diagnostic/pipeline checks cover the unchanged authority path; they were not mislabeled as fresh live block/account-mutation tests.

Measured replay results (two runs): cold Sender/Receiver podium photos before 2109–2154ms; after 1969–1998ms. Visible names after 1406–1426ms versus 1558–1564ms before. Return to the previously loaded Sender tab was 26ms in all cases within its original unexpired lease; this is reuse, not a new network round trip. No lease extension or cross-account reuse was added.

Fresh controlled browser privacy regression: 5/5 passed (denied revalidation removes names/links/photos; account change clears immediately; only the new account projection displays; inactive original lease expires; expired photos do not resurface). This supplements the earlier native Auth/REST/Storage tests; no live user block/privacy/account settings were modified.

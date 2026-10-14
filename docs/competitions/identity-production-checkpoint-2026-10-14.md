# FAMO Competition identity — Production checkpoint, 2026-10-14

Identity service is deployed on getfamo.com. Live positive sender acceptance is verified; full live receiver-owner acceptance and uninterrupted availability are NOT claimed.

## Release and preserved baseline

- Deployment: dpl_GSxqaLxgUXftszr5E4yvNdivMr9R (READY).
- Loaded browser bundle: assets/index-42149b6a.js.
- Rollback deployment: dpl_13M6SSMdUapq4SPuwBTMbRhZ6NTg.
- Baseline Premium manifest SHA256: 145bf60b2f9a40923687ffc7b5714cdf3694009c21d973c2c2d75fc8729f9a00.
- Frozen source preserves 686 existing source files; 15 changes are recorded in frontend-isolation.json. Identity bridge injection is applied by prepare-frontend.mjs to the preserved release source, not to unrelated primary checkout changes.
- Served HTML, Service Worker, JS and CSS hashes match deployment-package.json. production-verification.json records exact alias and unauthenticated/foreign-origin denials.
- Tag target: competition-native-identity-2026-10-14. Git commit is reported separately after committing.

## Security changes actually applied

1. 20261014061620 competition_identity_rest_authority. Source SHA256 1d137e82e952ad98a96e4fdb8771b5407046f3c8a0af7c94f53bfb48bf29f66a.
2. 20261014073608 competition_identity_expose_rpc. Exact statements exported from migration ledger into the matching SQL file.
3. 20261014162553 competition_identity_storage_policy_role_boundary. Source is 20261014161909_competition_identity_storage_policy_role_boundary.sql, SHA256 31f61ccd386ce71f76aedb30044f13c5e38b4261c3be3b28434ab3baacea8218.

The supported path uses native Supabase Auth NOLOGIN workers through a dedicated Data API facade. net ACL is unchanged and net is not exposed. public schema access was preserved for existing roles before introducing the new worker. The new worker cannot use public or bypass RLS.

The facade override is pgrst.db_schemas=public,famo_identity_api on authenticator. This role override takes precedence over the Dashboard exposed-schema setting; any future schema-list change must preserve the facade and keep net/private schemas hidden.

Existing signup function bodies are unchanged. Two trigger conditions skip only freshly reserved worker UUIDs. Three worker purposes remain separate and have no human profile/wallet. Worker session, refresh-family, purpose, lease and commit checks remain enforced. Credentials are encrypted server environment only; no frontend worker secret or runtime service_role.

Private avatars use a private PNG bucket, normalization, durable idempotency receipts and permission checks before and after reading bytes. No public avatar copy or broad privacy opt-in was performed. The accepted profile-completeness function recognizes only successfully accepted private media.

Two legacy Storage INSERT policies were originally PUBLIC and evaluated unrelated restricted views for the new worker. Their expressions remain unchanged; only applicability was restricted to all existing roles except famo_media_worker. Real local Storage tests verified ordinary uploads still work and workers still cannot upload to posts.

## Verification and practical limits

| Evidence | Result |
| --- | --- |
| Real local Auth/REST identity scenarios | 18 passed |
| Real local native Auth/Storage scenarios | 13 passed |
| Real local legacy Storage policy boundary scenarios | 7 passed |
| Unit/transport/session/frontend checks | 48 passed |
| Final build | Passed, final-build.log |
| Live sender owner hayah (200151) | Name, private synthetic H photo in list and own-rank card; rank 1, quantity 1 |
| Live receiver from hayah session | Opaque Competitor, no photo, quantity 1, no receiver prize positions |
| Live receiver owner Mahmoud (200385) | NOT tested; user confirmed account unavailable |
| Local positive receiver identity/photo | Passed with isolated synthetic accounts and native providers |
| Browser widths | innerWidth 320/390/1280, scrollWidth 305/375/1265; no horizontal overflow |
| Live focused identity schema advisors | 0 ERROR, 0 WARN, 6 INFO for intentionally deny-all RLS tables |
| Overall pre-existing project advisors | 27 ERROR remain outside this identity release; no platform-wide clean claim |

Full A11 REST and native Storage scenarios use separate disposable application databases. They are not evidence that all three providers shared one complete A11 database.

Final browser captures under C:/Users/Yousef/.codex/visualizations/2026/10/06/01a11195-4042-7e22-a8aa-ba98228a52b7:
- identity-sender-final-320.jpg: both private blob images decoded at 256 pixels, correct sender name/score.
- identity-receiver-final-320.jpg: successful identity read with receiver kept opaque, no image.
- identity-receiver-final-desktop.jpg: receiver layout at 1280 width.
- identity-sender-final-390.jpg: layout capture; does NOT establish private photo presence.

During periodic reads, transient identity_service_unavailable and image fallback were observed; later reads recovered. The interface hides identity details on failure and preserves trusted ranks/scores. Increasing frontend bounded waits to metadata 10s/media 15s corrected the original short wait problem, but is not proof that upstream availability is fully resolved. The current server still performs every original Auth/SQL/commit/privacy check. Vercel CLI runtime diagnostics also failed with fetch failed; no unsupported network/security workaround was applied. This release must not be described as uninterrupted live identity delivery.

## Cleanup and operating lease

Manual authorized cleanup on the custom domain returned 200, claimed 1, removed 1, failed 0; the accepted active avatar was retained. The daily configuration is 03:17 UTC.

The actual scheduler uses the unique deployment host. Exact current-host authorization plus CRON_SECRET is tested locally. A direct request to the protected deployment host redirected to Vercel authentication, so a scheduled execution has NOT been observed/verified. No protection was disabled and no bypass credential was created.

Cleanup deliberately retains durable tombstones and can return deleted records again for idempotent deletion. An older bootstrap worker-check script assumes an empty cleanup claim; after real media use it fails that obsolete expectation. A rerun confirmed native worker login/net/public isolation before reaching that assertion. It must not be rerun as a read-only health probe: claim changes cleanup lease state. The historical initial successful result remains explicitly timestamped.

Worker authority expires 2026-11-13 07:35:21 UTC (08:35 Europe/Oslo). An operator must renew the approved finite leases before then; otherwise the service fails closed. No automatic unlimited renewal or reminder was created.

## Competition state preserved

At 2026-10-14 17:43:48 UTC:
- Ruby Heart cycle 0a0226f9-89a7-4c54-ae57-2302b4c82cd5 remains active.
- One accepted Gift, quantity 1; sender and receiver score remain 1.
- trial_awards=0, trial_stops=0.
- No end/cancel, new gift send, reward grant or scoring change was executed during identity acceptance.

## Retained history and rollback

Intermediate deployment/debug scripts remain historical artifacts. Only deploy-frontend-v8.mjs and the v8 package describe the final release; their existing-receipt guard prevents accidental replay. Earlier deploy scripts and verify-live-cleanup.mjs must not be treated as current runbooks.

Automatic review rejected deleting those historical scripts and altering the old cleanup test. The rejected command did not execute. Files and the original assertion were retained, and the actual nonempty cleanup result is documented rather than hidden.

Rollback restores the baseline Vercel deployment and revokes/withdraws these worker registry grants/sessions after exact drift preflight. Keep accepted media, idempotency receipts and tombstones. Do not drop net or restore broad old triggers/policies over later work.

Official guidance:
- [Supabase pg_net ACL limitation](https://supabase.com/docs/guides/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16)
- [Using custom schemas](https://supabase.com/docs/guides/api/using-custom-schemas)
- [PostgREST deterministic error retries](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b)

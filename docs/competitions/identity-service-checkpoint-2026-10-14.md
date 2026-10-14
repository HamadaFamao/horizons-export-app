# Competition identity service — isolated local checkpoint

Status: **LOCAL SERVICE CANDIDATE VERIFIED; HOSTED ACTIVATION PENDING**.

This implements the next step after `identity-rpc-checkpoint-2026-10-14.md`: a separate identity service and Storage candidate, not a deployment of the historical combined Rooms package. Production was inspected read-only. No migration, credentials, buckets, profile data, competition lifecycle, Gift send or reward grant was changed remotely in this turn.

## Delivered

- Minimal identity-only SQL package with owner visibility, current-session authorization, private avatar versioning/receipts, cleanup outbox and independent restricted logins. Predecessor drift and namespace/role collision abort installation.
- Hosted service composition using the pinned Supabase pooler CA and genuine provider token verification. No Admin or service-role credential reuse. SQL independently verifies sessions, bans and permission withdrawal through commit.
- Board-derived identity projection, same-origin protected image delivery and authorization rechecks after provider waits and after fetching image bytes. Staff cannot override target privacy.
- Owner privacy, image upload/replacement/removal endpoints; normalized PNG without metadata; exact idempotent receipt replay and conflicting-key rejection.
- Hosted Storage adapter for a short-lived scoped worker token, immutable content verification and no arbitrary bucket/host/key input. Separate restrictive policies stop legacy PUBLIC policies from exposing the new private bucket or broadening worker scope.
- Independent scheduler-only cleanup composition. Interrupted provider delete acknowledgements retain durable retry state; clients cannot request arbitrary cleanup.
- Bounded frontend media queue: Top 50 plus own avatar no longer burst all requests into the four-request service limit. Account cancellation drops queued work and a fresh account gets its own queue.

The only changed existing Security function is `famo_private.quality_complete(uuid)`, as explained before implementation. It accepts a successfully settled private image while retaining the name requirement, existing legacy image behavior, owner and ACL. Exact definition comparisons in the synthetic A11 fixture confirmed no other existing application, Gift, Staff, VIP or Competition function changed.

## Evidence and boundaries

| Validation | Result | Evidence |
| --- | --- | --- |
| Actual GoTrue v2.197.0, PostgreSQL, PostgREST and Storage integration | 16 checks passed | `evidence/hosted-identity-2026-10-14/results.json` |
| Exact hosted Storage policy, actual provider operations, forged/expired credentials, broad legacy policy and privilege revocation | 5 checks passed | `evidence/hosted-identity-2026-10-14/storage-results.json` |
| Existing restricted member connections and commit-time logout/ban/NOLOGIN/REVOKE regression | 9 checks passed | `evidence/member-connections-2026-10-13/sql/results.json` (rerun this turn) |
| Published identity, account/token isolation, metadata/image bounds, drafts and 51-image queue | 33 Node tests passed | `published-identity.test.mjs`, `identities.test.mjs`, `draft-continuity.test.mjs` |
| Local Supabase security advisors | No findings on `famo_identity` or `famo_member_api` | `evidence/hosted-identity-2026-10-14/local-security-advisors.json` |

**63 focused checks passed.** The integration fixture creates synthetic accounts through genuine signup/login/refresh/logout endpoints. One synthetic Gift went through the real local Gift RPC and created an accepted entry used by both leaderboard modes; points were not inserted manually. Test-only lifecycle setup prepares an owned fixture competition. Images are generated synthetic pixels. TLS URL mapping targets local services for these tests and is **not** hosted TLS/routing evidence.

Focused frontend ESLint, JavaScript syntax checks, migration materialization equality and `git diff --check` passed. The Vite build passed (3,245 modules; local bundle `index-65868618.js`). Nothing from this build was deployed.

The full local advisor output contains 11 ERROR and 106 WARN findings in the archived A11 fixture outside the new identity schemas. This is not a current Production advisor count. No unrelated remediation was attempted. A focused catalog check additionally verifies RLS on every new table, fixed function search paths and absence of anon/authenticated/service-role entrypoint grants.

No browser screenshot of the new service on Production is claimed: no route or identity factory was deployed. The current public board continues using the previously deployed source until explicit activation.

## Exact remaining activation dependency

The new service needs two independently provisioned restricted DB credentials and a server-only issuer/rotation path for Storage-verifiable `famo_media_worker` tokens. **The Production issuer does not exist in this prepared composition.** The service cannot safely invent it, mint tokens from an unapproved project signing secret, or fall back to service-role access. No credential is requested in chat.

After establishing that credential path, the remaining deployment sequence is: target preflight; explicit migrations and empty private bucket creation via Storage API; host routing/native Sharp packaging; owner privacy/photo controls; explicit public/Admin identity factory wiring; hosted smoke tests; scheduler activation. Existing users must opt into disclosure themselves; there is no public-avatar copy or silent visibility backfill.

The detailed contracts, endpoint map, rollback behavior and activation order are in `server/security/hosted-candidate/README.md`. Both SQL candidates remain outside `supabase/migrations` to prevent accidental application.

Ruby Heart remains outside this change. Its approved trial settings, score authority, Staff participation restrictions, Coins/VIP settlement and manual award decision were not modified.

> Superseded on 2026-10-14. Supabase explicitly does not support project-specific pg_net ACL changes. Do not apply the former schema-owner boundary or send its provider request. The supported candidate is now server/security/rest-candidate/README.md; historical evidence below is retained.

# Competition identity service candidate

Prepared and tested locally on 2026-10-14. No automatic deployment, Production migration, credential creation, existing-avatar migration, privacy opt-in, public route or scheduled cleanup is enabled by these files.

## Security changes

`20261014005821_competition_identity_hosted_candidate.sql` is the isolated application migration. It adds `famo_identity`, a minimal `famo_member_api`, and independent identity/cleanup logins. Both logins begin **NOLOGIN** and have one private entrypoint each, no table access, no client role membership, no role creation and no RLS bypass. It excludes the previous combined Rooms package, public read routes, Staff changes and profile-name writer.

The only replaced existing function is `famo_private.quality_complete(uuid)`: a name and a successfully accepted private image satisfy the image requirement; the previous legacy-image behavior remains. Owner and ACL stay unchanged. Installation requires the observed predecessor definition MD5 `841d2322fd57f28e9cee1e8fe323d879`, owner `postgres`, exact existing ACL and absent identity namespaces/roles. It fails atomically on drift. `installIsolatedIdentityCandidate` is intentionally restricted to a disposable loopback database. The generated migration must match the compiler output before local installation.

The HTTP service uses the original bearer token verified by the fixed Supabase Auth provider. The restricted SQL boundary independently verifies the current Auth session/refresh family, bans, deletion and commit-time credential revocation. Identity reads run again after the final provider verification so a privacy change during that network call is observed.

The service derives people from Top 50 plus the current user's own position. It cannot accept an arbitrary identity directory. Current privacy applies to finished rankings too. Missing consent denies disclosure to other users. Friends means reciprocal follows; mutual means a distinct eligible third friend of both. Staff has no identity privacy override. Existing `profileVisibility`, quality and blur controls remain requirements.

## Endpoints for an explicit future host composition

All endpoints are same-origin `https://getfamo.com`, bearer-only and private/no-store. Tokens never appear in media URLs. No frontend/public file route is created by this candidate.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/competitions/identity/competitions/:cycle/leaderboards/:mode/identities` | Current permitted names and protected media references |
| GET | `/competition-identity-media/:cycle/:mode/:user/:asset.png` | Authorized image bytes with a second authorization check after Storage read |
| GET / POST | `/api/competitions/identity/privacy` | Own visibility only; `audience`, `display` |
| GET / POST / DELETE | `/api/competitions/identity/avatar` | Own image head, normalized upload or versioned removal |
| GET | `/api/competitions/identity/avatar/image/:asset.png` | Own accepted image |

Uploads require a UUID `Idempotency-Key` and an `If-Match` revision (`"none"` initially). PNG/JPEG/WebP input is bounded to 2 MiB, decoded/re-encoded without EXIF into PNG up to 256 × 256 and 64 KiB. A successful upload receipt and image head are committed atomically after Storage acceptance. The same key preserves the receipt; conflicting reuse fails. A lost provider response can be retried without replacing the current image prematurely.

`createHostedIdentityService` composes verified Auth, the identity-only DB login and image store. It pins the existing Supabase pooler and CA, requires verified TLS and caps its pool at four. `createHostedIdentityCleanup` uses its own cleanup-only credential and a two-connection pool. Cleanup is scheduler-only, takes no client object key and has no HTTP control route. Claim/ack leases and repeated provider deletes survive interrupted acknowledgement. The caller must impose scheduler concurrency and close the pool during shutdown.

## Private Storage candidate and credential contract

`20261014010948_competition_identity_storage_policy_candidate.sql` must run atomically only after creating an **empty**, private `competition-private-avatars` bucket through the Storage API, configured for PNG and 65,536 bytes. It does not create/migrate bucket or object rows. It adds the NOLOGIN/NOBYPASSRLS `famo_media_worker` role with SELECT/INSERT/DELETE on objects, restricted to that bucket; UPDATE/upsert and bucket mutation are denied. Restrictive policies protect the new bucket even if an older PUBLIC client policy is broad, and also stop a broad PUBLIC policy from expanding the worker's bucket scope. Other bucket predicates retain their existing behavior. The SQL aborts if inherited authority would allow mutation outside this contract.

The native credential path is now implemented and locally verified. [NATIVE-MEDIA-AUTH.md](./NATIVE-MEDIA-AUTH.md) is authoritative for the new session-bearing token contract, reserved worker isolation and explicit activation order. The hosted factory uses real GoTrue password/refresh issuance with role famo_media_worker. No project signing key or runtime service-role credential. The old sessionless mode remains only for historical candidate regressions.

The current Production blocker is schema isolation, verified read-only: PUBLIC inherits USAGE on both public and provider-owned net. The existing postgres connection cannot revoke the net owner grant. The preserved-access boundary must run under the legitimate owner before new runtime roles exist. No Production mutation has occurred.

Official references checked while preparing this candidate:

- [Storage custom roles](https://supabase.com/docs/guides/storage/schema/custom-roles)
- [Storage schema: use the API for object operations](https://supabase.com/docs/guides/storage/schema/design)

## Remaining activation sequence

1. Follow the explicit four-migration order in NATIVE-MEDIA-AUTH.md, beginning with the provider-owned schema boundary. Recheck every predecessor and effective privilege. Do not apply the historical combined identity/Rooms package or sort candidates by filename.
2. Provision separate SCRAM credentials for identity and cleanup into the approved host secret store, enabling only those logins. Provision the reserved native Auth worker and its private credentials/rotation under the native contract. Revalidate effective role grants with `verifyMemberBoundary` after provisioning.
3. Compose the handler and private media route on the actual host; retain the original canonical path and headers. Include the pinned CA and Sharp native runtime in its deployment artifact. Disable request body parsing for binary uploads, or supply a bounded raw Buffer. No arbitrary proxy/rewritten URL is accepted.
4. Connect the owner privacy/photo controls and existing leaderboard `identitySourceFactory` explicitly. Do not silently opt existing users in, import public avatar URLs or backfill media. Profile name editing continues through its existing authority; this candidate deliberately does not add a name mutation endpoint.
5. Run real hosted owner/viewer, account-switch, privacy/block/deletion, expired/withdrawn session and media replace/retry tests before enabling the factory for users. Local HTTPS transport mapping is not evidence of hosted TLS or routing. Run the cleanup scheduler only after its dedicated credential is provisioned and smoke-tested.
6. Roll back visibility by removing the frontend factory/host route and revoking the two login credentials and Storage worker grants. Do not delete images/receipts or revert profile completeness while users still rely on private images. Preserve the durable cleanup outbox for later authorized recovery.

Ruby Heart scoring, lifecycle, Staff participation exclusion, Coins/VIP grants and the accepted settlement cutoff are outside this service candidate. They were not changed.

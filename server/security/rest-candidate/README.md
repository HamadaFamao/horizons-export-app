# Supported Competition identity service

The former direct SQL LOGIN / pg_net ACL proposal is retired. Supabase documents project-specific pg_net ACL changes as unsupported. This release keeps net unchanged and uses native Auth NOLOGIN workers over Data API.

## Exact authority changes
- Preserve public schema access for every existing role; remove PUBLIC usage before introducing new workers.
- Add private identity/media registry, private PNG storage policies, member/worker checks at transaction commit.
- Keep existing signup function bodies unchanged. Reserved fresh worker UUIDs skip the two profile creation triggers and cannot receive human profiles.
- Only quality_complete gains the accepted private-avatar completeness path.
- Expose famo_identity_api only, alongside existing public; never net or private schemas.
- Auth purposes identity, media and cleanup are immutable, separately credentialed and revocable.
- No runtime service-role key, SQL LOGIN, signed custom token, global Auth hook, public avatar import, participant opt-in, gift or reward mutation.
- Native sessions are checked against the current registry, Auth session and refresh family.
- Each Data API call first requires net profile rejection; misconfiguration fails closed.
- Conflicts use PT409, avoiding PostgREST transaction retries for deterministic revision conflicts.

## Provisioning and operation
Use the legitimate operator Auth Admin API only to provision three new reserved UUIDs and create the empty private bucket. Discard operator authority after provisioning. Store native credentials only in encrypted server environment variables. Registry grants have finite leases and must be deliberately renewed by an operator; revocation is immediate on subsequent checks.

The server endpoints preserve original human Auth verification, strict getfamo.com origin, no-store responses, bounded normalized images, durable idempotency receipts, and background cleanup. The frontend never handles worker credentials.

Rollback: restore the prior Vercel deployment, disable these registry rows and revoke their native sessions. Retain durable receipts and tombstones. Do not drop net, delete active media, or restore old Auth trigger definitions over unrelated drift.

## Evidence
18 local real Auth/REST/storage scenarios passed. Full A11 REST and native Storage run in separate disposable databases; this is not a claim that all three providers shared a full A11 database. Production acceptance remains separately recorded.

Official references:
- https://supabase.com/docs/guides/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16
- https://supabase.com/docs/guides/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c
- https://supabase.com/docs/guides/api/using-custom-schemas
- https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b

## Production checkpoint
Active deployment: dpl_GSxqaLxgUXftszr5E4yvNdivMr9R. See docs/competitions/identity-production-checkpoint-2026-10-14.md for exact live/local evidence, applied migrations, operating lease and limits.
Use final v8 package/deployment only as an archived release recipe. Prior deployment/debug scripts and the empty-cleanup bootstrap verifier are historical, not current runbooks. Do not replay bootstrap provisioning or migrations.
Positive sender identity/photo is live verified. Receiver-owner live acceptance is unavailable. Transient upstream errors were observed and recovered; uninterrupted availability and scheduled cleanup execution are not claimed.
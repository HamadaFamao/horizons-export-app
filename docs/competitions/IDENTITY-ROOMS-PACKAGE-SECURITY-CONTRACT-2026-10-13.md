FAMO — IDENTITY / PRIVATE MEDIA / ROOM PACKAGE — LOCAL SECURITY CONTRACT

The user authorized local continuation only. This package composes already-accepted identity, private-media, Quality Wizard, approved Gift activity, and room-event candidates after the exact complete Competition/Admin package and Management Session guard. It does not install into a cloud project or migrate existing media.

The Security change was disclosed before execution: the historical approved-Gift installer requires pre-acceptance Gift bodies, which are not the accepted gift_acceptance_v1 predecessor. The new compiled package instead requires the exact current catalog and proves all existing Gift, VIP, Staff, Admin, worker and Management definitions, ACLs and owners remain unchanged. The historical installer and all six source SQL files remain unchanged. No substring rewrite occurs at install time.

Only the existing famo_private.quality_complete(uuid) body changes, using the previously accepted private-avatar completeness rule. Its signature, owner and ACL remain exact. The initial famo_identity.my_avatar() created inside the package is then replaced with the already-accepted completeness-aware version in the same outer transaction. This is not a new VIP, cutoff, friendship, budget or room-visibility decision.

The six stages are identity; private object references and durable cleanup; profile completeness; owner-only Wizard image reader; approved Gift activity; approved room events. Room emoji IDs are frozen reference configuration. Catalog fingerprints exclude data, so the installer separately verifies the exact emoji set on both install and replay. It never imports user records, media bytes, or real balances.

The package requires the exact Management-after catalog 14eec477de636cb09b3df0c3a245b9a8 and finishes at 6b93dabb1a11793a5271f3a2b9764399. It runs as one transaction, rejects any other predecessor, and treats exact completed replay as a no-op. Do not regenerate hashes to accept unexpected drift. Install before provisioning runtime logins; login activation deliberately changes the catalog fingerprint.

Provider and runtime boundaries remain explicit:

- Application database: complete-manifest order, then Management Session, then this package. The archived A11 metadata and pinned real GoTrue Auth schema are prerequisites; this is not an empty-database bootstrap or Production migration.
- Storage: the existing policy belongs to a separate, empty, disposable Storage-provider database. The private bucket is competition-private-avatars; famo_media_worker has no BYPASSRLS and no client policy. Existing public buckets or real media require a separately reviewed migration. No such migration is authorized here.
- Realtime: the provider owns its schema. Only reviewed policies on realtime.messages may be composed; verify provider-created RLS instead of altering provider tables. INSERT-only notifications expose opaque IDs; canonical reads and source RLS enforce current session/admission. The existing local Realtime fixture uses a separately pinned Linux PostgreSQL environment. This Windows package has not been combined with that provider in this checkpoint; no combined WebSocket delivery claim is made.
- A tenant-wide private-only switch affects existing Family/Community/DM channels and needs a capability compatibility review. No tenant setting or publication was changed by this package.
- Admin and reward worker retain their existing independent restricted connections. Identity HTTP reads/writes and cleanup still use loopback competition_test pools with SET ROLE in the synthetic harness. Those are not isolated production credentials, even though the selected NOLOGIN roles and server requests are scoped.

The next concrete Security implementation is a dedicated identity HTTP login and a separate cleanup login, each with no table/Auth access, no role escalation, and only explicit private entry points. The HTTP entry must receive only a verified server principal, recheck live session/ban state, keep image bytes private, and preserve current account-switch/late-response protection. Cleanup must be lease/receipt based without user claims. Credential disablement, in-flight revocation, pool reuse, retry and Storage failure require local proofs before any release. Storage key issuance/rotation, provider binding, TLS/secrets, and hosting remain separate deployment work. This paragraph records a dependency, not an implemented authority.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

Official references reviewed on 2026-10-13: [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), and [Supabase breaking changes](https://supabase.com/changelog?types=breaking-change). The July Realtime schema restriction supports keeping provider ownership separate; no pinned runtime was upgraded in this task.

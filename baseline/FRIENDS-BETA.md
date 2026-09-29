# Classic Friends Beta — Gate 0/1

Implemented on codex/classic-friends-beta from f7899e846e67635e8444fced6aaa0ac1cf3b524e and deployed under explicit Production approval. Friends Beta enabled accounts = 0. Music remains QA-only. No physical Gate 2 or friend activation has been performed.

## Authority

Private server-owned broadcast_beta_accounts records explicit enable/revoke, actor, provenance and approval attribution; an append-only trigger audit retains every state change. No client/table/helper grants or self-enrollment API. New friends_beta broadcast scope is distinct from qa_test; historical QA rows retain their meaning. Existing broadcast_qa_allowed, PK predicates and broadcast_music_allowed are unchanged.

Classic entry, access, Preview/context, social/Guest/moderation and ordinary Gift ingress accept the separate Classic eligibility. Settlement, catalog, prices, wallets and Team scoring are untouched. Revocation prevents new credentials and actions, queues targeted removal and leaves only owner-scoped End/Leave/termination reads available. It does not permit continued participation. Existing worker ACK and context generations remain authoritative.

Frontend consumes authenticated server capabilities rather than profile-number lists. Unknown/transient checks fail closed with Retry; intentional Beta exclusion is a different message. Retirement-only UI releases local media and exposes only termination. Music and PK controls retain their distinct server authority.

## Local verification

- Disposable PostgreSQL: 71 Beta eligibility, creator/profile, concurrent create, block/ban, Private/Unlisted, Guest/moderation, chat, Preview/source generation, single membership/lease, ACK retirement, Away/provider-confirmed Return, kill-switch, revocation, termination, ACL/RLS and financial/idempotency/PK separation assertions.
- Existing Team/ordinary 1v1 financial suite passed with the new migration: recipient attribution, Coins/Gems/agency, replay/concurrency, financial/audit rollback, sealed helper permissions and terminal races.
- Capability identity/unknown-state and termination-without-token HTTP checks passed. Existing Team HTTP and shared ownership controller tests passed.
- Scoped ESLint, canonical Vite build and diff check passed. Production output excludes D0/mock entrypoints. Physical/browser media validation is deliberately deferred to Gate 2.

Run local Beta checks with PSQL_PATH pointing to an existing portable PostgreSQL client and a disposable loopback cluster on 54337:

    FRIENDS_BETA_TEST=1 node tests/team-scoring/database.mjs

Use FRIENDS_BETA_ONLY=1 for the focused Beta cases without repeating the accepted scoring suite. Every test database is dropped in finally. No Cloud account or real money is involved.

## Deployment preparation (historical)

Local migration: supabase/migrations/20260928160000_broadcast_friends_beta.sql. Cloud version: 20260928170701; see final verified deployment record below. Deployment must remain paired with the famo-live capability action and frontend, with zero Beta accounts enabled. Existing eight QA expiries/preferences and creation switches must remain unchanged.

After explicit Cloud approval: apply only this migration, record exact hash/version mapping, deploy famo-live and frontend, verify source parity and read-only QA/zero-Beta/resource state, then stop before Gate 2 or account activation. No commit/push is included.

NO BLIND db push. Historical local filenames differ from Cloud versions; apply only the reviewed new migration after disposable database/security tests pass. Record its Cloud mapping and hash before release.

PK Gate 2 remains CONDITIONAL. Four-Host Stage 2 remains UNVERIFIED. Stage C is inert; D0 is presentation-only.


## Cloud deployment — 2026-09-28

Explicit user approval applied only this reviewed migration to wymywyrdahtahkfxxkkt. Local 20260928160000 maps to Cloud 20260928170701. Original file SHA-256: 571ebcb1e1341e622713a0fccb416d688ddfc7dd230f8b8171ec43443c51b9a8. Applied ledger SHA-256: 2bf593cdf1097f929f53780f9f9d51783c00e9f5d7363909e4e350fba5963ec1. The difference is outer whitespace only; no historical ledger was changed. All 21 installed function bodies match exactly after LF/outer whitespace comparison.

famo-live v29 bundle SHA-256 d03a55b7b89f6c0954947add1bbd174862695fbd3aa2ddc9ec3494e9fa9cb6fe; all four deployed source files match reviewed local source. Custom getUser authentication and existing verify_jwt configuration preserved. PK v16, events v26 and token v17 unchanged.

Frontend deployment dpl_8LYpe9PA8iXj4NmEUMPUrGCAc3Uk is READY and aliased to getfamo.com. Main index-5cc65cfc.js SHA-256 f356261246a55b807c3b30f74aaf33751202335c3e883000dab35ab1903108e5; CSS index-43865149.css unchanged. Canonical dist and packaged static output match 123/123 files. Production HTTP matches 122/123 files, including HTML/JS/CSS/SW. The remaining legacy Revolving-heart Unicode filename returns SPA HTML: both old deployment dpl_FrRBZiCsEeo6VytdGFjGHBuYq937 and new deployment manifests omit this exact file and contain the same 49 emoji assets. This is a preserved pre-existing asset exception, not introduced or fixed by Beta. Existing social-preview and social-image functions remain packaged.

Fresh read-only checks: registry total/enabled/audit rows = 0; eight QA accounts and infinity expiries, preferences and creation switches identical to before. Ordinary non-QA capabilities are Classic=false/PK=false/Music=false. QA Classic remains eligible. Private Beta tables have RLS, zero client/service-role table grants and zero helper execution grants. QA/PK/Team/shared/Music function definitions unchanged. No broadcasts, active Preview leases, active contexts, pending media jobs, PK reservations, open exports/observers were introduced. No Gifts/balance changes, account activation or physical Gate 2.

Local Vercel packaging used canonical build command via ignored temporary config and child-process PATH normalization to resolve Windows-only tooling issues; product/Vercel project settings were not changed. Lockfile unchanged. Temporary downloaded environment file and local build config removed after verification; evidence preserved outside product source. No commit/push.

NO BLIND db push. Friends Beta Gate 0/1 deployed with 0 accounts enabled. STOP for Gate 2 approval.

## Product direction — 2026-09-29

Friends Beta Gate 2 CANCELLED. Enabled accounts remain 0; no enrollment or physical Gate 2 occurred. Normal Classic release now follows the separate local candidate in CLASSIC-PUBLIC-RELEASE.md. Historical deployment evidence above is preserved unchanged.

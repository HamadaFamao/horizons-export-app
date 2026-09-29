# Classic Live public-release candidate — LOCAL ONLY

Friends Beta Gate 2 is cancelled. No enrollment occurred. This checkpoint prepares normal authenticated Classic Live independently of PK, Team or Music. It is not a Cloud/public release.

## Reconciled starting point

Source base: 3a5ea430e1ad2cf0d2d83f73e6e257dfb4e6e7bc (accepted D2 lineage). Branch: codex/classic-public-release. The historical dirty workspace is not a source or write target.

Read-only Cloud reconciliation on 2026-09-29:
- famo-live v31: all four source files match the starting checkout byte-for-byte.
- getfamo.com main index-f15f60de.js SHA-256 0d3960182aeb470379e0ed05638b759e6ff1717deca0073d745ff236a71d3536; CSS index-f7741883.css SHA-256 f77418832191d7f390e8e5f92acd84cd30e3d0a7791109fec634ed93fd982c8c. Both independently fetched and confirmed.
- Eight existing QA accounts retain infinity expiries. Friends Beta enabled = 0. Open broadcasts = 0.
- creation_enabled, qa_creation_only and phase_b_qa_enabled are true. No switches changed.
- Current four replacement-target function bodies exactly match their canonical predecessor after LF comparison. The new migration checks their verified prosrc MD5s before any DDL and aborts on drift.
- Accepted D2 deployment evidence remains the authority for PK v20 / QA preparation flags. D2 local 20260929002512 maps to Cloud 20260929072317. This task did not redeploy or repeat Team media checks.

Current public blockers are intentional QA/Beta-only Classic eligibility, absence of the normal Classic scope, QA-only new-creation policy, and release-facing Beta copy/social scope selection. They are addressed locally below; Production remains restricted.

## Permanent authority

broadcast_normal_allowed checks a real authenticated account with an existing unblocked profile, no deleted auth account, no anonymous account and no current auth ban. It uses no account-number list, QA membership, Beta enrollment or PK eligibility. JWT identity still comes exclusively from server getUser; no new public RPC or client authority is introduced.

Hosting retains current Creator enrollment and quality_complete (nonblank display name and profile image), twelve creates per hour, title/privacy checks, current worker/webhook readiness, owner locking and idempotency. Viewers retain existing role-appropriate requirements; they are not forced to enroll as Creators. Browser Camera/Mic choice and permissions remain explicit and unchanged.

A new private config column classic_public_enabled defaults to false. Normal capability/admission requires this global flag. Normal new creation additionally requires creation_enabled=true and qa_creation_only=false. Neither migration nor this task activates any flag.

New ordinary broadcasts have qa_test=false and rollout_scope=classic. QA actors deliberately retain qa_test=true / qa scope: normal users cannot enter historical or new QA test Lives. Existing QA PK workflows therefore survive without making QA media public. A QA actor's Live is still a QA fixture, not a normal-public destination; changing that mode is outside this candidate. Historical Friends Beta remains independent and enabled accounts stay zero; when normal release is active, an ordinary non-QA creation uses classic rather than friends_beta.

broadcast_classic_allowed and broadcast_classic_scope generalize the already accepted Classic plumbing. The new scope uses current normal Host status plus current viewer authority, bilateral block/collaboration, channel/broadcast bans, and Public/Unlisted/explicit Private access. Unlisted remains excluded from open discovery. A profile photo/name is a hosting requirement, not a newly invented Viewer restriction.

## Preserved behavior and limits

Preview, Mini Player, Viewer Feed, Live Ended, Camera/Mic, reconnect, Sleeping/Away, Guest topology and context generation/retirement ACK implementation are unchanged. Prior physical acceptance is reused; local new-scope tests prove authority wiring, not video/FPS/device acceptance. No new physical tests, browsers, media or broadcasts were started.

Guest request does not create a seat; Host acceptance is still required. Moderator remains an explicit Host assignment. Normal eligibility grants neither role. Normal-host private access, chat, role assignment/revocation, Guest request/accept/leave are covered locally.

Gift ingress already consults Classic predicates; extending them enables only otherwise-authorized normal gifts. Catalog, prices, Coin debit, Gem award, commissions, settlement functions, request receipts/idempotency and Stage C code are untouched. Local fixtures verify 10 Coins / 5 Gems, single settlement/replay, invalid recipient and unjoined denial. Existing financial/agency/race/1v1 tests run with this migration installed. No real Gift or balance changed.

PK and Team authority still require broadcast_qa_allowed and QA original broadcasts. Normal actors fail direct PK/Team actions, not merely UI selection. Source/lease/quarantine/capacity invariants are unchanged. Stage C remains inert. Music continues to require its independent QA authority; normal grants publish only Camera/Mic, not the unrestricted Music source. Music public release is a separate decision.

## Switches, revocation and safe termination

creation_enabled=false blocks NEW creation but does not revoke existing authorized participation/recovery. Recovery of an existing owned broadcast precedes the creation switch, preventing a lost response from stranding it. End/Leave and existing provider jobs/ACKs remain usable.

classic_public_enabled=false is a stronger normal capability/admission rollback, not the gentle creation pause. It prevents normal admission, credentials and protected actions; existing exact owned End/member Leave/retirement reads and Preview retirement still work. Current account bans/blocks also deny normal activity. The unchanged reconciliation worker consults the current broadcast_allowed predicate and retires denied identities. This is targeted existing reconciliation with existing cadence/token boundaries, not an invented immediate project-wide revocation guarantee. Use creation_enabled=false for a non-stranding creation pause.

Local tests simulate only disposable provider ACK/state required by the existing contract. They do not claim real Cloud media cleanup/latency evidence for a new scope.

## Frontend cleanup

Three frontend source files only: neutral access/error copy, Classic component names and recognition of classic scope for existing social/Guest/Gift UI. No route/layout/colors/media-quality redesign. Capability identity fencing, failed-check Retry and retirement-only UI remain intact. No fixed QA account selector exists in these current entry paths.

Explicit engineering diagnostics remain hidden behind DEV or liveDiagnostics=1. Their bounded local collector excludes URLs, identities, payloads, tokens and text. QA-labelled Team controls remain separately QA-only. D0 remains excluded from the Production build.

No Edge code change is required: the existing v31 gateway already returns server-derived Classic capabilities, signs only revalidated grants and filters client input. This candidate requires SQL plus frontend, not an unnecessary backend redeployment.

## Verification and reproduction

Local migration: supabase/migrations/20260929075814_broadcast_classic_public_release.sql
LF SHA-256: 9243ae08e96412fdd4cadf51890d676ba575e9027aa88c6fa9f738a9aada5a05
Cloud version: NOT APPLIED.

Use the existing disposable loopback cluster at 127.0.0.1:54337 and PSQL_PATH pointing to the installed psql client. Tests create separate databases and DROP them in finally; no user credentials or Cloud connection:
- CLASSIC_PUBLIC_TEST=1 CLASSIC_PUBLIC_ONLY=1 node tests/team-scoring/database.mjs
- CLASSIC_PUBLIC_TEST=1 CLASSIC_PUBLIC_REGRESSION_ONLY=1 node tests/team-scoring/database.mjs
- node tests/classic-public/http.mjs
- node tests/friends-beta/frontend-http.mjs
- node node_modules/eslint/bin/eslint.js src/pages/BroadcastDirectory.jsx src/pages/BroadcastPage.jsx src/lib/broadcast.js tests/classic-public/*.mjs tests/team-scoring/database.mjs
- node baseline/build.mjs
- git diff --check

PowerShell requires setting these named environment variables separately. The harness matches the current deployed nonblank hosting-profile predicate. It verifies migration drift rejection, default-off policy, normal create/view/roles/Preview/Gifts, QA exclusion, PK/Music denial, ban/deleted/anonymous/missing profile, rollback/creation kill and owner cleanup. Fingerprints taken directly before/after migration establish every other installed function definition/ACL and all table RLS/grants unchanged. Financial test clock/delay seams are disposable test-only functions, not part of runtime source.

Final results: 91/91 normal Classic checks PASS; migration drift guard and function/ACL/RLS preservation PASS; normal HTTP and existing capability/retirement HTTP checks PASS; installed financial/agency/1v1 regression PASS with the candidate migration. Every disposable test database was removed; the temporary local PostgreSQL cluster was stopped. Final Cloud read-only counts: open broadcasts=0, non-idle contexts=0, open Preview leases=0, pending media jobs=0, Beta enabled=0. No Cloud fixture was created.

Scoped ESLint has zero errors and four inherited React hook warnings in untouched Feed/media hooks; no speculative hook rewrite is included. Canonical Vite/PWA build passes, CSS hash is unchanged, and D0 mock page/entrypoint is absent. No byte parity with current deployed JS is claimed: the local candidate intentionally changes three frontend sources. Actual output hashes are in the candidate manifest.

No session credentials, browser profiles, diagnostics/evidence outputs, dist or node_modules are included in the explicit checkpoint set. Source/backend parity applies to the deployed starting point, not a claim that this local candidate is deployed.

## Exact future Cloud release steps — require separate explicit approval

1. Re-read current four migration precondition bodies/config/QA/Beta state. Abort before mutation on material drift. Confirm fresh current candidate checksum against the manifest.
2. Apply ONLY 20260929075814_broadcast_classic_public_release.sql explicitly to wymywyrdahtahkfxxkkt, in its transaction, with public flag remaining false. Record exact resulting Cloud version/ledger hash and all five installed function bodies. Do not apply/reconcile/rename historical migrations.
3. Deploy only the reviewed paired frontend to getfamo.com; verify artifact/source parity including SW. Existing famo-live v31 source needs no modification or redeploy.
4. Verify existing QA expiries/preferences, QA/PK/Team/Music authority and Beta enabled=0 unchanged; no broadcasts/leases/jobs/reservations/shared resources introduced.
5. Only under explicit approval for PUBLIC CLASSIC ACTIVATION, transactionally set classic_public_enabled=true and qa_creation_only=false for singleton=true. Preserve creation_enabled's intended value, phase_b_qa_enabled, QA registry/preferences, PK/Team/Music flags. No allowlist enrollment. This is a separate activation decision; do not confuse migration completion with release.
6. Perform bounded release-specific ordinary-account capability/privacy/role/credential checks. Reuse accepted physical matrices rather than reopening them. A normal-account deployed journey remains unverified until this future task. No real Gift/balance mutation without separate permission.
7. If a creation pause is needed, set creation_enabled=false; verify existing End/Leave/ACK cleanup. For stronger normal admission rollback use classic_public_enabled=false and targeted reconciliation, preserving owned termination. Do not drop scopes/rows or perform project-wide cleanup.

NO BLIND db push. Historical source filenames and Cloud versions differ; already applied migrations must not be reapplied. No history repair is included.

Candidate is ready for separate Cloud deployment/activation approval subject to fresh precondition verification. Public release has NOT occurred and new-scope physical/deployed ordinary-account acceptance is not claimed.

TEAM PK = FROZEN / QA ONLY
FOUR-HOST STAGE 2 = DEFERRED / UNVERIFIED
FRIENDS BETA ENABLED ACCOUNTS = 0

STOP BEFORE CLOUD/PUBLIC RELEASE.

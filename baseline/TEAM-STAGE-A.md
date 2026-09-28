# Team PK Stage A — assembly only

Base: `26c1860db5bfe995e5d627c1c146c2a583657e52`.
Branch: `codex/team-stage-a-assembly`.

Exactly four distinct original Public Hosts occupy A1/A2/B1/B2. This release adds only invitations, assembly and authoritative broadcast/actor reservations. Its terminal successful boundary is `assembled` / awaiting Ready. No Ready, countdown, battle, Team media, shared-export activation, scoring, result or rematch entrypoint exists.

## Authority and concurrency

The existing six-account QA gate remains server authoritative. Team assembly additionally requires current account eligibility, original Public Live ownership, fresh connected Host/context, invitation preference, pairwise Famo access, Host-only stage and no conflicting reservation. Acceptance repeats these checks.

Roster revisions invalidate/reissue pending invitation identities without extending expiry. Invitations expire after 60 seconds; assembly expires after five minutes. Transactions serialize slot changes and actor/broadcast reservation conflicts. Existing durable command IDs make duplicate mutations idempotent. Cancellation releases only this session's reservations. Accepted Team reservations extend the existing server Guest-management restriction. New private table has RLS and no direct client grants; sealed helpers are not client executable.

## Deployment / source parity

- Cloud migration `20260928065700`, local `20260928064532_live_pk_team_assembly.sql`.
- Local SHA-256 `67ac96b6f3fb40f3b2ebf70785242ecb717aa0bc0de91f27c8c56cd256a97b1e`.
- Cloud ledger SHA-256 `900f91dd56ba44afb939049c74d3cd4cbde72472b86f31734d192ddc255409b1`; exact after LF and outer-whitespace normalization.
- `famo-live-pk v14`, bundle `de322c946f7df38b0d2091732551cf96e33cafb0054d7573d623f8d5c8904d76`; all six deployed source files match the branch after LF/outer-whitespace normalization. Only HTTP action-envelope source changed in the existing bundle.
- Vercel deployment `dpl_CXrY43QBW1aNemSr6bmztEGLNo6B`, aliased to getfamo.com under explicit user approval to deploy assets with the six-account server gate retained.
- Main `index-a3408ab0.js`, CSS `index-0474fc70.css`. Fresh live HTML/main JS/CSS/SW/registerSW match local dist byte-for-byte. Note10+ installed PWA loaded the current main asset after update/reload without clearing data.

## Verification and remaining gate

Scoped lint, syntax and canonical Vite/PWA build passed. Two HTTP/security-envelope tests and four existing shared-controller tests passed. Disposable PostgreSQL tests passed: four accepted slots, stale roster revision/UUID, concurrent slot claim, duplicate acceptance, competing sessions for one Host/broadcast, decline/expiry/replacement, block/ban/access changes, Guest-seat conflict/restrictions, sealed helper denial, RLS, cancellation/expiry cleanup, and ordinary 1v1 invite/decline regression. No local test exported media; original fixture Lives remained live in those database tests. Disposable databases were dropped and the local test server stopped.

Cloud read-only checks confirm the six QA accounts retain their original infinite expiry values, non-QA Team gate is false, and no active broadcasts, Team assemblies, PK reservations or open shared exports exist. The deployed assembly UI invitation/acceptance test is still PENDING: desktop inspection endpoint was unavailable at handoff. No Cloud media fixtures, temporary function or credentials were created for that pending physical test. No Stage A PASS, commit or tag is claimed yet.

The only Stage A-specific advisor finding is informational RLS-enabled/no-policy on the sealed private slots table; this is intentional deny-by-default. Unrelated pre-existing advisor findings are outside this release.

## Known bounded limitations

## Physical review 2026-09-28 — partial, not Stage A acceptance

The user started four distinct Public Lives as the required original Hosts: 200152, 110966, 200164 and 200150. Current deployed frontend identity was verified. Joe created an assembly and occupied A1. Hamada received a pending A2 invitation with initiator/slot context. Hosts 200164 and 200150 were correctly absent from discovery because their existing `accept_challenges` preference was false; neither preference was changed.

Opening the assembly panel while an invitation was pending obscured its separate Accept/Decline controls. The physical screenshot and unchanged pending state establish this UI defect; that first invitation expired without acceptance. Only the assembly frontend was corrected: one invitation presentation, inline inside an open dialog, no creation control while an invitation is pending, and scoped panel backgrounds/viewport fallback that override generic broadcast-section styles. SQL, authority and the backend were unchanged.

An initial correction build incorrectly invoked Vite without the canonical public build inputs. Deployment `dpl_6Tdt2BURVUg53Zh5APu4LFtfFQrp` caused the two reloaded phones to stay at the connection screen; their original Lives subsequently ended by host_timeout. This was a release/build error, not a forwarding or invitation authority failure. The prior accepted deployment was rolled back immediately on diagnosis. The correction was then rebuilt using `node baseline/build.mjs`, verified to contain the exact reviewed public connection inputs, and deployed/promoted as `dpl_FNKMYcsQEcCUgPujpZfrqFk6Ww91`. Main `index-26f03561.js`, CSS `index-4b8d89a7.css`; live HTML/main JS/CSS/SW are byte-identical to that canonical build.

A minimum physical correction check used two fresh owned Camera-off Lives with the explicit development-test title. Note10+ and S7 loaded the corrected assets. S7's open assembly panel showed exactly one unobscured A2 invitation, with opaque owned backgrounds. Accept succeeded through the normal UI: both devices and a fresh Cloud read showed A1/A2 accepted, roster revision 3. B1/B2 remained empty, and no Team media/Ready/countdown began. The assembly was cancelled and these Lives were ended through normal UI.

Final read-only verification: all six owned broadcasts terminal, both owned assemblies cancelled, zero reservations, admitted members, retained authoritative contexts, PK exports, PK observers, shared exports or pending original media jobs. All four inspected pages had zero attached audio/video media; both phones reported empty Active Camera Clients. Six QA expiry values remained infinity, unchanged. No temporary function, secret or credential file was created. The diagnostic Node processes and the two owned ADB forwards were closed. No commit/tag was created. Provider-room absence was not separately re-queried through a LiveKit API; the authoritative media jobs had completed.

Evidence is preserved outside product source under the task visualization directory, `stage-a-physical/`: UI chronology, original/fixed invitation screenshots, accepted roster screenshots and deployment parity downloads. Full four-Host ASSEMBLED flow, B2 decline/replacement, pending cancellation/stale physical acceptance, and physical Guest-conflict messaging remain unverified. This correction check is not TEAM PK STAGE A — QA ACCEPTED. Stop for user review; no Stage B.

Declined/expired slots retain their actor identity. The unique actor-per-session invariant can reject inviting that same actor into a different slot until its old slot is replaced. Do not interpret such rejection as a new access grant or silently broaden slot ownership.

FOUR-HOST STAGE 2 REMAINS UNVERIFIED. Stage 2A remains INCOMPLETE. PK 1v1 Gate 2 remains CONDITIONAL and public release remains blocked. No media-performance acceptance follows from this assembly work.

## QA rollout expansion and entry correction — 2026-09-28

The user explicitly approved expanding the QA allowlist from six to eight accounts, retaining all six existing entries and adding 200151 and 200163 with infinite expiry. Fresh server reads verified eight entries and QA/Stage A eligibility. Challenge-reception preferences, Creator roles, grants, policies and code on the server were not changed. The previous six-account references above describe their historical verification scope.

Physical inspection of account 200151 established that Home rendered Live as an unavailable details card before any Live request, despite successful server QA/setup authority. Five frontend rollout gates still used the old hard-coded lists, and Home had a historical 200169/200521 discrepancy. The explicitly approved correction centralizes presentation eligibility in `src/lib/liveQaPresentation.js` for 110966, 200150, 200151, 200152, 200154, 200163, 200164 and 200521; server authorization remains authoritative. No media, lifecycle, economy, Stage B or backend changes are included.

Scoped lint, exact eligible/ineligible ID assertions and `node baseline/build.mjs` passed. Deployment `dpl_wtWYnaYNqh8J2KJS5D9TBQBsErL5` was promoted to getfamo.com. Main asset `index-f510cd4c.js`; CSS remains `index-4b8d89a7.css`. Fresh HTML/main/CSS/SW/registerSW downloads match the canonical build byte-for-byte. Evidence/release files are outside product source under `live-qa-eight-account-release` in the task visualization directory. No broadcast or assembly was created for this entry correction. Full Stage A physical acceptance remains pending.

The existing 200151 browser session initially retained the old cached asset; a second reload loaded `index-f510cd4c.js` without clearing data. Home then exposed an actual `/live` link, and the normal Home card opened the QA Live directory. Opening the observed create link by direct navigation confirmed Pre-Live with no access error and an enabled Start Live button; Start was not clicked in that entry-only check. The automated in-page Go Live click did not navigate in that inspection session. Returning to the directory released the local preview: zero video/audio elements and zero attached live tracks. The subsequent Stage A run below successfully used the normal Go Live and Start controls for 200151 in external Chrome. Account 200163 uses the same tested presentation helper and has server eligibility, but its actual browser flow has not yet been physically verified.

## Final physical acceptance — 2026-09-28

TEAM PK STAGE A — QA ACCEPTED, assembly/invitations only. The four original Public test Lives were created through ordinary Famo UI with the explicit development-test title, Camera off and Mic on for initial admission, then Mic muted. Account 200151 used a separate visible Chrome window because the Codex in-app browser could not acquire its microphone. The two desktop identities used the same physical desktop microphone; this is an assembly/identity test, not four-independent-device media evidence.

Assembly `08e46cc1-6372-4ccb-b695-ef017fe5dfda`: A1 200152, A2 110966, B1 200164, B2 200151. The initiator was automatically accepted into A1. Each invited account displayed the correct slot/initiator and pending Accept/Decline controls. A2 and B1 accepted. B2 declined once; the initiator displayed the retained actor, `declined` state and an actionable Invite button. Reinviting that same B2 slot produced a fresh pending invitation, and final acceptance reached `assembled`, revision 9, with exactly four distinct actors and original broadcasts. No modification was required for the retained-actor limitation. All four pages displayed Assembled / awaiting Ready. Note10+ screenshots confirm readable slots, avatars, names, levels and viewer counts. No Ready button, countdown, Battle or Team media started. Fresh Cloud state showed zero exports/observers/shared exports for this assembly.

The initiator cancelled through the normal UI: `cancelled`, revision 10, reservations zero. The four owned Lives were ended via their ordinary End Live confirmation, all `host_ended`: `547bfae9-7d25-4a89-888a-b392e832cd38`, `781cf5b1-debb-4917-ad7d-16eb8e63d853`, `0b5f2a08-f8c6-459e-a956-6a42120d68a0`, `ab06b267-61fc-4858-8ac0-10c898bbf97d`. Independent final database reads confirmed no admitted members, retained contexts or pending media jobs. All four inspected pages had zero attached audio/video elements; Android Active Camera Clients were empty on both phones. The inspector exited and only the two owned ADB forwards were removed. No temporary function, secret or session file was created. Provider cleanup is corroborated by completed authoritative media jobs, not a separate direct LiveKit room-list query. Eight QA infinite expiries and the four participating actors' enabled challenge preferences remained unchanged during this run; the 200151 preference was enabled manually by the user before testing.

Evidence stays outside the product source: `stage-a-physical/ui-evidence.jsonl`, `stage-a-b2-pending.png`, `stage-a-b2-declined.png`, `stage-a-assembled-note.png`, `stage-a-assembled-b2.png`, and `stage-a-complete-final-verification.json`. Existing accepted security/concurrency/build tests were not repeated. Physical stale-invitation acceptance after cancellation and Guest-conflict wording were not newly exercised; their existing database/security evidence is retained, with no claim of new physical verification. No Stage B and no performance gate follows from this acceptance. FOUR-HOST STAGE 2 REMAINS UNVERIFIED.

## Migration-history safety

No blind `db push`. Historical local filenames and Cloud applied versions differ. Already-applied SQL must not be reapplied. See `manifests/migrations.json` and `manifests/MIGRATIONS.md`; reconcile full Cloud history, including the separately preserved diagnostic migration, before any automated migration workflow.

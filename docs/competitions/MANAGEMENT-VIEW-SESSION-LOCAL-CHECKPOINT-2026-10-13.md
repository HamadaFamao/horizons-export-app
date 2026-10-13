# FAMO WEEKLY GIFT CHAMPIONSHIP — MANAGEMENT READ SECURITY LOCAL CHECKPOINT

Date: 2026-10-13
Status: MANAGEMENT READ SESSION GUARD = LOCAL VERIFIED
Implementation/evidence commit: 090a19424e1780c21d3caa25cb09362f5bf534dd
Previous checkpoint: 803396866ef6116ba0df135e653ec6c26c801a93
Branch: codex/weekly-gift-continuation
Checkpoint tag: codex/competition-management-session-local-20261013

No Cloud/Production access, deployment, push, real-data migration or real-user rewards. All execution used owned local PostgreSQL and actual pinned GoTrue/PostgREST/Storage providers with synthetic accounts and economy.

## Confirmed risk and implemented fix

The local predecessor allowed an unexpired Admin JWT to read five user/email records after real provider logout. Soft-deleted Auth accounts also retained the user reader. Profile-blocked Staff could still read the Staff directory and Family management details. The independent baseline reproduction is retained.

The additive migration introduces one private, argument-free session predicate and applies it to three views:

- v_users_admin: current session/account eligibility plus the unchanged user-management capability guard.
- v_staff_users: current session/account eligibility plus the unchanged Staff/self rule.
- v_agencies_with_members_count: current session/account eligibility plus the unchanged Family owner/Staff rule and aggregate.

It checks the verifier-supplied subject/role/session/expiry, actual session ownership and lifetime, active refresh family, profile eligibility, Auth deletion/ban and application bans. It grants no new client table access or mutation authority. Existing columns, view ACLs/owners, all prior Gift/VIP/Staff/application/Auth function definitions and the accepted base package are preserved.

The Security scope was described before implementation and is recorded in [the contract](MANAGEMENT-VIEW-SESSION-SECURITY-CONTRACT-2026-10-13.md). This is statement-snapshot read authorization; it does not cancel an already-running read. Competition writes retain their separate commit-time fence.

VIP COMPETITION REWARD CONTRACT = CLOSED.
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

## Executed verification

**74 checks passed:**

| Suite | Passed | Actual scope |
| --- | ---: | --- |
| Management view Security | 19/19 | Real GoTrue/PostgREST; replay after local/global logout; refresh; permission withdrawal; profile/Auth/application ban; soft deletion; session expiry; wrong session ownership; metadata spoofing; client write/ACL denial; all ten flagged view contracts; migration drift/rollback/retry |
| Restricted Competition Admin | 41/41 | Fresh complete stack plus new guard; SCRAM restrictions; process restart/credential withdrawal; budgets; lifecycle/cutoff; durable Coins/VIP grants; independent worker approval/revocation; before-COMMIT revocation; browser regression |
| A11 private Quality Wizard | 14/14 | Full stack plus existing guarded identity/Storage/Quality candidates; actual private Storage; upload/replace/delete; refresh during upload; lost responses/idempotent retry; account/session changes; block during download; UI and authority preservation |

JavaScript syntax: 9 files passed. Staged whitespace validation passed. No frontend source/dependency change, so no new application build was required or claimed.

Browser evidence: Admin English/Arabic at 320/390/1280; Wizard at 320/390/1280 plus Arabic390. No horizontal overflow, page errors or external requests in the tested flows. Thirteen screenshots retained; five inspected visually. These are headless browser viewport results, not physical-device or load tests.

Representative evidence: [Admin Arabic320](evidence/management-session-2026-10-13/admin/screenshots/budget-ar-320.png), [Admin English1280](evidence/management-session-2026-10-13/admin/screenshots/budget-en-1280.png), [separate Sender/Receiver receipts320](evidence/management-session-2026-10-13/admin/screenshots/receipts-320.png), [Wizard320](evidence/management-session-2026-10-13/wizard/screenshots/wizard-320.png), [Wizard Arabic390](evidence/management-session-2026-10-13/wizard/screenshots/wizard-ar-390.png).

Owned Auth/REST/Storage containers stopped and test runtimes cleaned up. Evidence scan found no JWTs, refresh/access-token fields, passwords or private keys. Existing toolchain deprecation/browser-dataset warnings were left unchanged; no dependency update.

Initial test diagnostics are retained: the pinned PostgREST maps rejected writes to non-updatable views to HTTP500/SQLSTATE55000, and the room fixture must use its trusted local owner for departure setup. Final tests check the exact write rejection, absent mutation grants and unchanged rows. No Security guard was weakened to pass tests.

## Advisor review

The management change adds or removes no findings: **11 ERROR + 680 WARN**, before and after. Ten views account for eleven errors because v_users_admin also joins auth.users. All eleven have an explicit disposition in [triage.json](evidence/management-session-2026-10-13/triage.json).

Three management views were hardened. Seven other owner-context views retain their tested self/Quality, public Family badge, chat membership, post visibility/block or room-admission guards. They were not blindly converted to invoker views, given underlying private column grants or suppressed in the linter.

The larger Wizard composition reports **11 ERROR + 740 WARN**. Its extra 60 warnings are existing multiple_permissive_policies entries for famo_identity_gc and famo_identity_host, 30 each, introduced by composing the previous private-media candidates. See [composition delta](evidence/management-session-2026-10-13/wizard/advisor-composition-delta.json). This is a different schema composition from the base 680-WARN scan, not an extra effect of the new session predicate.

No global security clearance is claimed. Retained owner-context findings and broader legacy public discovery/profile privacy, unrelated Admin RPC/table access, and eventual target configuration still need explicit release review.

## Exact candidate and files

- SQL: server/security/local-candidate/20261013150252_management_view_session_local_candidate.sql.
- SHA-256: c271329f14fd818932d82d4e0722a289c81ee489d5f85932681c651c41d385b1. Committed Git bytes match the tested manifest.
- Installer/manifest: server/security/local-candidate/install-management-session.mjs and management-session-manifest.json.
- Catalog predecessor: 0df3cd4c69248b9a271ca55d62240eb3. Result: 14eec477de636cb09b3df0c3a245b9a8.
- New tests: tests/competitions/management-session.test.mjs, management-session-probe.mjs, management-session-triage.mjs, build-management-session.mjs.
- Composition hooks: tests/competitions/complete-admin.fixture.mjs, admin-release.mjs, view-security-fixture.mjs, quality-wizard-browser.mjs. Defaults remain unchanged; opt-in flags select the new local stack and separate evidence destinations.
- Byte preservation: .gitattributes, limited to this additive SQL candidate.
- Evidence: docs/competitions/evidence/management-session-2026-10-13/ including baseline, final results, raw advisors, diagnostics, browser/process outputs, screenshots and verification.json.

Apply the immutable complete package first, then this additive installer, before activating restricted credentials. The new migration has its own atomic transaction, exact predecessor/postcondition and SHA checks, full rollback on interruption and no-op exact retry. It remains outside supabase/migrations. It is not a Production installer and does not accept another target or rebaseline drift automatically.

[Rehearsal commands and installation order](MANAGEMENT-VIEW-SESSION-LOCAL-RUNBOOK-2026-10-13.md).

## Remaining path to release

Next independent local work: package the already-tested identity/private-image/room candidates against exact predecessors and review their runtime connection boundaries. These candidates were composed for the Wizard test but were not silently merged into the immutable Competition package.

Then reconcile the eventual authorized target's Auth/provider versions, owners/extensions and real-data constraints; configure hosting/TLS/secrets/JWKS rotation/monitoring; perform load, physical-device and rollback rehearsals; finalize any needed cosmetic reward adapters and the first actual Gift/week/timezone/reward/promotional-budget configuration. Staging and Production still require explicit authorization. No remote or real-data step was performed in this checkpoint.

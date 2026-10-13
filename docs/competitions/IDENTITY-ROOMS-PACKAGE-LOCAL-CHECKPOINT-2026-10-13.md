FAMO WEEKLY GIFT CHAMPIONSHIP — IDENTITY / MEDIA / ROOMS LOCAL PACKAGE CHECKPOINT

The six accepted identity, private-image, Quality Wizard, Gift activity and room-event candidates now form one exact, atomic local application package after the complete Competition/Admin stack and Management Session guard. Final verification passed 72/72 checks. No Production, Cloud migration, deployment, real reward, or real-media transfer occurred.

Code and evidence commit: `658475d8b047cc904c72588a20fd32c9a1a0345e`.
Branch: `codex/weekly-gift-continuation`.
Checkpoint tag: `codex/competition-identity-rooms-package-local-20261013` (report commit).
Predecessor: `49978b71da8cf63e390140ec1d5ebfd0ac7b3ba4`.

The package is `server/security/release-candidate/20261013152847_competition_identity_rooms_local_package.sql`, SHA-256 `7ca4ae8ba0b3cc6230b82610864fbcb4e297d3a51f9f1403b6c599417c27d25b`. Its exact catalog transition is `14eec477de636cb09b3df0c3a245b9a8` → `6b93dabb1a11793a5271f3a2b9764399`. The installer owns one transaction, rejects unexpected predecessors and validates both schema and frozen room-emoji reference data on replay. The accepted complete package and Management addon were not rewritten.

The old standalone Gift activity installer expected archived Gift bodies before gift_acceptance_v1. This was disclosed before implementation. The new composition installs the same activity SQL against the exact current stack, with 745 existing functions preserved byte-for-byte, including Gift, VIP, Staff, Admin, worker and Management functions, owners and ACLs. The only changed pre-existing body is the previously accepted private-avatar completeness rule in famo_private.quality_complete(uuid); its ACL and owner remain unchanged. No accepted reward/cutoff contract was reopened.

| Verification | Result | Evidence relative to this document |
| --- | --- | --- |
| Package/source pinning, order and deployment exclusion | 3/3 | evidence/identity-rooms-package-2026-10-13/source-validation.json |
| Fresh package, drift, interruption, lost commit reply, replay, Gift activity and room privacy | 13/13 | evidence/identity-rooms-package-2026-10-13/package-results.json |
| Restricted Admin, independent worker, budget, cutoff, reward receipts, revocation, Auth and browser | 42/42 | evidence/identity-rooms-package-2026-10-13/admin-confirmed/results.json |
| Actual GoTrue/Storage Wizard, upload/change/delete, refresh, retry, account isolation and ban | 14/14 | evidence/identity-rooms-package-2026-10-13/wizard-confirmed/results.json |

Seven Node syntax checks, one JSX parse, exact staged manifest-byte checks, and git diff --check also passed. The application code under src, accepted core SQL, and supabase migration path are unchanged; this checkpoint does not claim a new production bundle build. The browser ran actual existing components against local services.

Mobile/browser evidence: Admin at 320/390/1280 in English and Arabic; Wizard at 320/390/1280 plus Arabic 390. All measured layouts had no horizontal overflow. There are 13 screenshots from successful runs, with six visually inspected. Representative files: admin-confirmed/screenshots/budget-ar-320.png, receipts-390.png and receipts-1280.png; wizard-confirmed/screenshots/wizard-320.png, wizard-ar-390.png and wizard-1280.png. Paths are under evidence/identity-rooms-package-2026-10-13. Both successful browser suites recorded no page errors or external network requests.

Initial failures are retained under admin/, wizard/ and diagnostics/. A synthetic room seed initially lacked the existing required cover; the fixture was corrected without changing the guard. Initial browser runs waited for the SDK token change before the verified React session had finished rebinding. The test harness now waits for that verified UI lease; the timed Admin lifecycle scenario also refreshes its short-lived real GoTrue token before starting. Final full reruns passed. No production component, token verifier, permission rule, cutoff, or reward authority was weakened to fix these tests. Faults injected at SQL/client boundaries prove transactional rollback and retry, not OS power-loss recovery.

Security advisors: final 11 ERROR / 740 WARN, exactly matching the previous Management + Wizard/Identity/Media composition by advisor keys. No added or removed finding. Against the earlier core-only Admin composition, the existing two identity roles account for 60 additional multiple_permissive_policies warnings. Runtime operations caused no advisor drift. The 11 retained owner-context-view findings remain documented existing gates; this is not a claim that the whole database is clean. See evidence/identity-rooms-package-2026-10-13/advisor-delta.json.

Exact implementation/configuration files:

- `.gitattributes` (preserve byte-hashed package, manifests and frozen source/provider references).
- `server/security/release-candidate/20261013152847_competition_identity_rooms_local_package.sql`.
- `server/security/release-candidate/identity-rooms-manifest.json`.
- `server/security/release-candidate/identity-rooms-package.mjs`.
- `server/security/release-candidate/composition-plan.json`.
- `tests/competitions/build-identity-rooms-package.mjs`.
- `tests/competitions/identity-rooms-package.test.mjs`.
- `tests/competitions/verify-identity-rooms-package.mjs`.
- `tests/competitions/admin-release.mjs` and `admin-operations-browser.mjs`.
- `tests/competitions/quality-wizard-browser.mjs` and `quality-wizard-preview/main.jsx`.
- This checkpoint, `IDENTITY-ROOMS-PACKAGE-LOCAL-RUNBOOK-2026-10-13.md`, `IDENTITY-ROOMS-PACKAGE-SECURITY-CONTRACT-2026-10-13.md`, and `evidence/identity-rooms-package-2026-10-13/`.

Remaining release work is explicit. Identity HTTP and cleanup still use synthetic loopback competition_test pools with SET ROLE; dedicated restricted logins/private entry points, credential revocation and in-flight authority checks must be implemented next. Storage remains a separate empty local provider database; no real-media migration is prepared. Full compiled-package plus Realtime WebSocket rehearsal is still pending on an exact provider-compatible local target. The existing standalone Realtime evidence is historical and was not rerun here. Provider publication/private-only configuration, auxiliary-channel compatibility, hosted services/TLS/secrets, deployment target drift/preflight, load/retention, unavailable cosmetic reward authority, and final Production approval remain gates. All test-owned providers stopped; unrelated running Docker containers were left untouched. C: had approximately 31.74 GiB free at completion.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

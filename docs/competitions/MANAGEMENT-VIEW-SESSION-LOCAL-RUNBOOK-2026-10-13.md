# Management read-session guard — local rehearsal

Use only the existing owned local fixtures, never a Cloud URL. All users, images, Gifts, balances and budgets are synthetic. No service-role JWT or browser grant capability is introduced.

## Installation order

1. Restore the archived A11 metadata with the pinned real GoTrue provider schema.
2. Call installCompletePackage from server/competitions/release-candidate/complete-package.mjs. This preserves the previously accepted ordered two-file package.
3. Call installManagementSession from server/security/local-candidate/install-management-session.mjs. The additive SQL file and expected catalog are listed in management-session-manifest.json beside it.
4. Only after migration checks, activate the disposable restricted Admin/gateway credentials for tests. The existing activation step changes catalog fingerprints; retrying an installer after activation must fail closed rather than regenerate the baseline.
5. Identity/private-image/Quality candidates may then be composed using their existing guarded local installers. The Wizard regression exercises this composition; it does not convert those candidates into a production release package.

The SQL candidate was named by supabase migration new and moved outside supabase/migrations before execution. Both SQL-byte SHA-256 and catalog checks are mandatory. The new candidate is installed in its own transaction after the immutable base package. Failure leaves that accepted base intact and rolls back all three view changes and the helper. There is no claim that both separate installers share one transaction.

Exact SQL replay before additional schema/role changes is a no-op. The public view shapes are unchanged, so no UI/API contract migration is required. No source fields or user data are transformed.

## Commands

Set the existing local runtime paths COMPETITION_PG_BIN, COMPETITION_PLAYWRIGHT and COMPETITION_BROWSER, then execute from the Competition worktree:

~~~powershell
node tests/competitions/management-session.test.mjs
node tests/competitions/management-session-triage.mjs
$env:COMPETITION_MANAGEMENT_SESSION_GUARD='true'
$env:COMPETITION_ADMIN_EVIDENCE_DIR='docs/competitions/evidence/management-session-2026-10-13/admin'
node tests/competitions/admin-release.mjs
$env:COMPETITION_A11_FULL='true'
$env:COMPETITION_WIZARD_EVIDENCE_DIR='docs/competitions/evidence/management-session-2026-10-13/wizard'
node tests/competitions/quality-wizard-browser.mjs
~~~

The test flags only select composition of real local adapters; they do not fake an Auth success or grant Staff permissions in application code. Existing default fixture behavior remains available when the flags are omitted. Separate evidence directories preserve earlier checkpoints.

management-session-probe.mjs reproduces the earlier vulnerable local behavior without installing this additive candidate. build-management-session.mjs is the one-time reviewed manifest generator, not a runtime fallback or a way to accept drift. Do not run it to clear an unexplained mismatch.

## Expected negative responses

Revoked readers return no rows or an authorization error. Client INSERT probes on these non-updatable views can be rejected by PostgreSQL with SQLSTATE 55000, surfaced by the pinned PostgREST as HTTP 500, before the table ACL error is reached. The regression checks that exact rejection, separately verifies absent client mutation grants, and proves profile rows were not changed. It does not accept arbitrary 500 responses as proof of authorization.

The unchanged room-participant trigger rejects untrusted fixture writers. Synthetic departure setup uses the local fixture owner, matching the existing room-security tests; the trigger body and trusted admission contract remain untouched.

## Release boundaries

The eleven retained advisor errors still require explicit review on the eventual authorized target. This candidate addresses only three management view paths. Legacy public discovery/profile rules, unrelated Admin RPC/table accesses, externally exposed schemas, and physical-device/load behavior are not globally cleared by these tests.

Preserve the accepted gift_acceptance_v1 cutoff and VIP reward contracts. Preserve the Rooms Lobby crop/sizing final-polish item. Target infrastructure, private identity/room migration packaging, any needed cosmetic grant adapters, the first real competition configuration/budget and explicit staging/Production approval remain separate work.

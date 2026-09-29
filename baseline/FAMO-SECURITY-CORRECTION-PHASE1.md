# FAMO Security Correction Phase 1

**SECURITY CORRECTION PHASE 1 = LOCAL CANDIDATE READY FOR CLOUD APPROVAL**

Local only; Cloud remains unchanged. Parent commit: `cbfacf96538a52c9b2a5dd9838f276ca9e318f61`.
New migration: `supabase/migrations/20260929221423_security_phase1_admin_internal.sql`.
Cloud mapping: **NOT APPLIED**. **NO BLIND db push**. No frontend/Edge deployment required.

## Bounded decision

| Object | Before | Correction | Authorized after | Denied after | Dependency preserved | Tests | Expected Advisor effect |
|---|---|---|---|---|---|---|---|
| public.v_users_admin | Public owner-rights view exposing email and photo metadata | Private no-argument authorization helper; security-barrier guarded view; anon/PUBLIC revoked, authenticated SELECT only | Existing eligible user-management operators | Anonymous, ordinary users, staff without capability, null actor, banned/blocked operators | Same columns, email/name/profile search, counts, pagination, photo details; AdminUsers unchanged | Local authorization and contract matrix PASS | Anonymous auth exposure removed; owner-rights/auth-backed lint may remain for authenticated role despite enforced predicate |
| public._profiles_orphans_backup | Client CRUD; RLS off | Revoke PUBLIC/anon/authenticated; enable RLS with no client policy | postgres, service_role/trusted maintenance | Client SELECT/INSERT/UPDATE/DELETE | No installed product consumer found; rows retained | Both client roles × four operations denied; server insert/read retained | Its rls_disabled_in_public finding should disappear |
| public.trigger_debug_logs | Client CRUD; RLS off | Same server-only boundary | postgres, service_role/trusted maintenance | Client SELECT/INSERT/UPDATE/DELETE | No installed product consumer found; rows retained | Same PASS | Its rls_disabled_in_public finding should disappear |
| public.counters | Client CRUD; legacy invoker allocator | **DEFERRED; untouched** | Existing behavior unchanged | No new restriction claimed | Existing allocator, sequence and signup functions unchanged | Unchanged-object snapshot; concurrent current signup smoke and rollback PASS | Its warning remains |

**COUNTERS = DEFERRED — SAFE BOUNDED CORRECTION REQUIRES SEPARATE DESIGN.**

## Existing user-management authority

Evidence: AdminLayout uses `can_manage_users OR staffRole='manager' OR user.isadmin`; v_staff_users resolves `coalesce(individual permission, role permission, false)` for a non-null staff_role. ProtectedRoute requires a staff role or isadmin. AdminPermissionsContext has legacy isadmin fallback.

The new helper preserves that narrow effective management contract:
- legacy `isadmin=true` and manager remain authorized;
- other staff need the server-stored effective can_manage_users capability;
- explicit individual false overrides role true for non-manager staff;
- a role label alone is insufficient (current moderator role capability is true, finance/super_admin false);
- admin_role alone is not an additional user-management grant: the legacy check_admin_permission/is_admin helpers differ from the current Users navigation/read contract;
- a non-staff profile with an orphan individual capability does not bypass the existing admin route requirement.

Eligibility additionally fails closed for missing actor/profile/Auth row, profiles.is_blocked, unexpired Auth ban, or active user_bans (permanent/future). Expired bans do not block. No user-editable JWT metadata or client actor/role argument is consulted.

The helper is SECURITY DEFINER only because it must inspect authoritative permission/Auth/ban rows without relying on the caller's RLS visibility. It lives in existing non-exposed famo_private, has an empty search_path and fully qualified references, and denies by SQLSTATE 42501. PUBLIC and anon EXECUTE are revoked. Existing private-schema USAGE for authenticated/service_role is retained; no schema grants are changed.

The existing view remains owner-rights with security_barrier=true, preserving the exact projection rather than granting ordinary clients auth.users access. Authorization is an uncorrelated scalar predicate. Requests deliberately selecting no rows may return empty instead of an authorization error; no denied caller can obtain projection rows. The migration removes authenticated write grants on the non-updatable view.

Private photo URLs/captions/is_public metadata are deliberately retained **only for eligible user-management moderation**, matching the existing AdminUsers contract. No additional Auth or profile fields are introduced.

## Fresh predecessor/dependency evidence

Read-only Cloud metadata immediately before implementation matched the accepted investigation for owner, view definition, ACLs, RLS/force, columns, policies and triggers. The two internal tables had no matching installed public/famo_private function bodies, external view dependencies, foreign keys or custom rules; current src/Edge searches had no consumer. None-found is a bounded scan, not deletion authorization. Neither table or historical row is deleted.

Migration guards exact JSON metadata for the three changed objects: owner/kind, complete column types and ACLs, table ACLs, options, RLS/force, policies, triggers and view text. It also guards dependent function/view lists, absence of incoming/outgoing FKs/custom rules and absence of the new helper. Authority predecessors include v_staff_users definition, permission-table RLS/ACL/policies and exact protected-role/admin-permission function definitions/ACL/owners. Unexpected state or repeat application raises an exception before correction.

Function-list ordering uses COLLATE C for cross-platform determinism. Original function bodies, including CRLF, are preserved in the manifest. Tests restore exact bodies through JSON because psql normalizes text input line endings. No historical migration is edited or normalized.

The migration takes bounded locks and uses a 5-second lock_timeout; an unavailable lock fails rather than waiting indefinitely. No production lock/application was attempted.

## Counters: actual allocation evidence

Complete current source/installed-text/default/trigger trace found:
- public.next_profile_id() is invoker, inserts key profile_id at 200000 if absent, then performs atomic UPDATE value=value+1 RETURNING. Ordinary direct table rewrite is currently permitted.
- no src/Edge caller, installed function caller or column default invoking next_profile_id was found;
- profiles.profile_id currently defaults to nextval('profile_id_seq');
- Auth has two signup triggers: handle_new_user inserts a profile without explicit profile_id; on_auth_user_created generates a random numeric profile ID and inserts profile/wallet/reward records, with existing exception handling;
- neither signup trigger invokes next_profile_id.

Thus the evidence does not establish the intended legitimate caller/authority contract of the legacy counter allocator. Converting it to a new public definer allocator or revoking it as obsolete would make a new product/compatibility assumption. Phase 1 leaves counters, its RPC, the sequence and both signup triggers untouched. A separate design should decide whether this legacy API is retained internally or has an actual external consumer before narrowing it. This is not a newly corrected counter claim.

## Local verification

**61 focused PostgreSQL cases passed.** Disposable synthetic fixtures, no Production data/users or service key:
- ordinary roles cannot read admin data; null/spoofed metadata/filter requests denied;
- manager, capability-authorized staff and legacy isadmin allowed;
- individual permission false, finance/super_admin without capability, admin_role-only and non-staff capability-only denied;
- blocked/Auth-banned/permanently banned operator denied; expired ban allowed;
- email/name/profile-ID search, counts, pagination, private-photo moderation metadata retained;
- both ordinary roles denied all four operations on both internal tables; trusted server read/write retained;
- no direct auth.users grant;
- wrong view, table ACL, column ACL, RLS, policy, function/view/FK/rule dependency, permission authority and function predecessor rejected; second migration application rejected;
- unrelated fixture functions/ACL/RLS/triggers and Auth grants exactly unchanged;
- exact accepted Gift function hashes retained:
  - send_gift_secure: 1db40d557931a4ee1d4c25cbb1249d0b1a7c51560906bb42d6b9751f2e94add9
  - use_bag_gift: 1d6f99454f4812caf67df8cb527fee766fb08f9df405481943f30ed28b3382ab
- current signup fixture still produces profiles; simultaneous signup produces distinct IDs; a forced transaction failure leaves no profile row.

The signup tests exercise the captured Auth trigger bodies against a minimal synthetic schema, not real Auth HTTP login and not proof of every existing signup side effect. The counter allocator was not changed and no counter-correction concurrency claim is made.

Node syntax and staged git diff --check pass. No frontend build/lint is needed because no JS/React/CSS production source changes. The runnable Node test is syntax-checked. No physical test, full product acceptance, or Production Advisor recheck after deployment is claimed.

### Reproduction

Use existing PostgreSQL 17 binaries; initialize an isolated trust-auth cluster bound only to 127.0.0.1:54338 with postgres maintenance user. Set PSQL_PATH to psql.exe and run:

`node tests/security-phase1/database.mjs`

The test suite creates/removes its own database and uses only synthetic identities/example.invalid assets. The cluster must be disposable because it creates ordinary test roles. The suite resolves the canonical migration from supabase/migrations. Do not point this suite at Cloud. Local connection host/port are hardcoded and there is no Cloud URL/credential.

## Regression boundary

No product frontend/backend files changed. No edits to existing functions, including Gift recipient credit, counter allocator or signup. All explicitly excluded tables/views/RPCs remain untouched. Normal Profiles/Login, Gifts/Wallet/Bag/Agency, Chat, Posts/Home, Voice Rooms/Classic Live, Music/Filters, PK/Team, Friends Beta, QA, UI-1.1 and Virtual Goods receive no new code or authority. This is verified by scope and fixture object fingerprints, not by pretending a complete real-user product regression matrix ran.

## Expected Advisor delta (future deployment only)

RLS-disabled public table findings should reduce from 11 to 9 solely by the two internal tables. The counter and all other excluded findings remain.

v_users_admin loses anon access and gains server-enforced authorization; a static auth_users_exposed/security_definer_view rule may still flag the intentional authenticated admin projection. Do not weaken the boundary or change view mode just to remove a lint. Actual post-deployment lint counts must be measured only after separately approved deployment. **Production findings have not been corrected in this task.**

## Rollback / forward repair

No automatic rollback is executed. Exact old projection and grants/state are in tests/security-phase1/predecessors.json. The new helper did not replace an existing function. An authorized rollback would restore the captured view definition/options/ACL, drop only the new helper after detaching the view, and restore only the two internal tables' prior RLS/grants. Such a full rollback reopens confirmed exposure and requires explicit approval; it is not the preferred operational response.

Prefer forward repair while keeping anonymous access revoked: if an intended operator is denied, verify server capability/ban state and the accepted permission contract; do not grant every staff member access. If admin read fails, accept a temporary fail-closed admin outage rather than re-exposing email. No data/balance restoration, key rotation, broad cleanup or historical migration repair is needed.

## Cleanup and handoff

Disposable test databases removed, dedicated local PostgreSQL cluster stopped and its dedicated temporary directory removed. No Cloud resource was created. Reports/logs remain outside product source; tests contain synthetic fixtures, not exported users, sessions or secrets. Historical dirty workspace was not edited. No deploy, Cloud mutation, push, Gift Runtime R1 or Phase 2.

Local candidate only. Stop for review and separate Cloud approval.

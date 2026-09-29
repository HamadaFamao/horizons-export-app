# FAMO Security Correction Phase 2
**SECURITY CORRECTION PHASE 2 = LOCAL CANDIDATE READY FOR CLOUD APPROVAL**

Local only. Parent: `1439a6eb4ebf90acab79c5fda9f0329d06871906` (Phase 1).
Phase 1 Cloud mapping remains `20260929221423 -> 20260929222758`.
New migration: `20260929223945_security_phase2_financial_read_authority.sql`.
Cloud mapping: **NOT APPLIED**. **NO BLIND db push.**
No frontend/Edge changes or deployments. No Cloud financial operations.

## Object decisions
| Object | Existing authority | Intended authority | Correction | Dependencies preserved | Tests | Deferred? | Expected Advisor effect |
|---|---|---|---|---|---|---|---|
| get_wallet_activity(uuid) | Public arbitrary-ID SECURITY DEFINER read | Current authenticated user only; no invented admin override | Fail-closed non-null auth.uid/selector equality; revoke PUBLIC/anon; empty search_path; original UNION query unchanged | WalletActivityPage, same arguments/result columns/order/text | Self success, cross-user/null/anon/spoof/admin cross-user denied; original query exact | No | Anonymous definer execution removed; authenticated warning may remain |
| get_recharge_agent_balance(uuid) | Public arbitrary-ID primitive (topups only) | Trusted internal/maintenance primitive | Revoke PUBLIC/anon/authenticated; retain postgres/service_role; body exact | No direct current frontend caller; original calculation retained | Ordinary direct denied; trusted result retained | No | Client executable warnings removed |
| get_recharge_agent_available_balance(uuid) | Public arbitrary-ID primitive (topups minus transfers) | Trusted internal primitive | Same ACL-only correction | Current-user wrapper, admin_get_wallet_info, admin deduction, recharge transfer all postgres-owned definer callers | Current-user balance, authorized admin inspection, synthetic transfer/deduction parity | No | Client executable warnings removed |
| debug_recharge_agent_balance(uuid) | Public diagnostic arbitrary-ID financial read | Existing trusted diagnostic roles only | Revoke PUBLIC/anon/authenticated; no replacement | No installed nested/current source consumer found | Both ordinary roles denied | No | Client executable warnings removed |
| debug_agent_client_earnings(uuid) | Public arbitrary-owner diagnostic read | Internal primitive behind get_agent_client_earnings() | Revoke ordinary execution only; keep body and schema identity | **Not unused:** AgencyEarningsPage -> get_agent_client_earnings() -> debug(auth.uid()); owner comes from agencies.owner_user_id | Owner report preserved, cross-agency/member/unrelated denied through direct/internal boundary | No | Client executable warnings removed |
| v_agent_client_earnings | Client-readable owner-rights financial projection | Internal projection for existing self-bound agency readers | Revoke client table privileges; definition untouched | get_agent_client_balances/get_agent_gem_totals join current caller profile to agent_profile_id | Reports exact before/after; direct clients denied | No | Two targeted view warnings may disappear |
| v_agency_member_dashboard | Client-readable unscoped owner-rights projection | Trusted internal/maintenance only; no direct current product consumer | Revoke client privileges; preserve definition/aggregates | Underlying gifts/conversion history and membership math exact; current dashboard actually uses separate RPCs | Direct clients including cross-agency cannot read; definition exact | No | Targeted owner-rights view warning removed |
| agency_gift_events | Unscoped client SELECT; server economic history | Trusted writers/readers + existing owner-bound report wrapper | Revoke client grants; enable RLS; no client policy | debug owner report executes as postgres; event rows/calculations unchanged | Client read/write denial; report parity; historical fixture rows unchanged | No | RLS-disabled removed; intentional no-policy INFO added |
| gem_to_coin_conversions | Unscoped client SELECT | Authenticated self-history; trusted conversion/tally/report internals | Revoke broad grants; authenticated SELECT only; RLS self policy | Actual conversion function and agency tally trigger unchanged; no direct admin/agency row-history grant invented | Self-only, cross-user/anon denied; synthetic real conversion and cycle tally parity | No | RLS-disabled removed |
| withdrawal_history | Ordinary direct CRUD | Trusted archive/audit only | Revoke client privileges; RLS no client policy | Current agency history UI reads gem_withdrawal_requests, **not this archive** | CRUD denied; trusted synthetic audit writes work; request/balance unchanged | No | RLS-disabled removed; intentional no-policy INFO added |
| log_withdrawal_request_audit(bigint,text) | Public unguarded audit writer | Existing postgres/service_role internal authority | Revoke ordinary execution only; do not alter body/signature | No installed nested caller or current frontend/Edge consumer found; trusted maintenance invocation retained | Ordinary denied; trusted existing request archives; nonexistent ID creates no history | No | Client executable warnings removed |

## Authority and compatibility decisions
The public schema location of five arbitrary-ID functions does not make them a supported ordinary-client contract. Their existing postgres-owned SECURITY DEFINER wrappers continue invoking them with their existing authorization and selector rules. ACL revocation is the smallest compatible correction; moving/renaming them or introducing duplicate private helpers would add no needed boundary here.

Wallet history remains self-only. A UUID parameter never proves identity. Neither JWT user_metadata nor a client agency selector grants access.

The agency owner report derives ownership from agencies.owner_user_id and current wrapper auth.uid(). Referral financial readers derive their existing scope from the current user's profile and referral projection. Ordinary membership alone grants no access to other members' finances. No new owner/member/finance read API is invented for either internal view.

Admin recharge inspection retains **the already installed** admin_get_wallet_info rule: is_admin(auth.uid()) OR is_staff_member(). This is not a new can_manage_finance grant and is not a Phase 2 redesign of general staff policy. A finance role label alone does not gain access. Existing manager/admin/staff behavior is preserved; any separate reassessment of that older authority is out of scope.

Revoking a callee's client EXECUTE does not break a postgres-owned definer caller. Tests exercise that exact installed dependency chain, not a stubbed wrapper.

## Fresh reconciliation and guards
Read-only Cloud definitions matched the accepted investigation for all six target RPCs and all five target relations. Phase 1 helper and protected projections/ACL/RLS remain as deployed. Gift definitions match the accepted hashes below.

The new migration guards 25 exact installed function definitions/owners/ACLs; nine relations (targets plus Phase 1/counters) with view definitions, owners, ACLs, column types/ACLs/identity, RLS/force/options; relevant policies, triggers, incoming/outgoing foreign keys, dependent view definitions and custom rules. Function-text dependency scan includes new callers that reference any targeted name. Guard snapshot order uses COLLATE C and migration timezone UTC for stable timestamp literals. Lock timeout is bounded to five seconds. Repeat application fails closed.

The manifest is schema/source evidence only, without production row exports or credentials. Dependency scanning covers installed public/famo_private function text, catalog view dependencies, FKs/triggers and current src/Edge files. External scripts not represented in those sources cannot be exhaustively proven absent.

## Economy preservation
**Economy definitions changed = 0.**

Only get_wallet_activity changes language/body framing to add authorization and RETURN QUERY. Its original economic read UNION, descriptions, signs, ordering and calculations are byte-preserved inside the wrapper. Five other function changes are ACL-only. No conversion, settlement, commission, withdrawal processing, recharge mutation or Gift body is altered.

Accepted Gift SHA256:
- send_gift_secure: `1db40d557931a4ee1d4c25cbb1249d0b1a7c51560906bb42d6b9751f2e94add9`
- use_bag_gift: `1d6f99454f4812caf67df8cb527fee766fb08f9df405481943f30ed28b3382ab`

The disposable suite compares all guarded bodies except the new wallet authorization framing, preserves view projections/triggers/FKs/Phase 1 metadata, and compares actual synthetic conversion+cycle tally, trusted archive insertion, recharge transfer and admin deduction before/after. Baseline operations must independently succeed; matching errors are not counted as successful regressions. Read-only tests must leave seeded financial rows unchanged.

No production data, balances, conversions, rewards, Gifts, audit rows, requests, profiles, configuration, QA or Auth records are written. All 21 Production Gift definitions remain untouched.

## Local verification and limitations
Run `node tests/security-phase2/database.mjs` with PSQL_PATH pointing to an existing PostgreSQL 17 psql and a dedicated loopback-only cluster at 127.0.0.1:54338, maintenance role postgres. Runner creates a uniquely named database and drops it in finally.

Fixture reproduces exact guarded metadata/function bodies. Supporting tables use current column types but simplified nullable/default/constraint setup where not part of the guarded contract, with synthetic rows only. This is focused authorization/compatibility testing, not a full production data/economy replay. Exact installed Gift bodies are fingerprinted rather than sending real Gifts.

Current source consumers are unchanged, so no frontend build/UI redesign is needed. Node syntax, database suite and git diff checks are the scoped verification. Final test totals/hashes are in baseline/manifests/security-phase2.json.

## Expected Advisor delta (future deployment only)
Compared with Phase 1 post-deployment:
- rls_disabled_in_public: 9 -> 6 (three scoped tables).
- rls_enabled_no_policy: 100 -> 102 (intentional private event/archive tables).
- security_definer_view: 30 -> 28 expected after removing client access to the two projections.
- anon_security_definer_function_executable: 181 -> 175 expected.
- authenticated_security_definer_function_executable: 274 -> 269 expected.
- Phase 1 guarded v_users_admin static auth-backed warning may remain.
- No other warning is a correction target. Actual future counts must be re-read, not assumed.

## Rollback / forward repair
Transaction failure rolls back all Phase 2 changes. Before any future Cloud application rerun the exact predecessor guard and source hashes; STOP on drift. Apply only this migration explicitly and record its new Cloud version/hash; never repair or replay historical migrations and never run blind db push.

After a future successful deployment, prefer a reviewed forward repair preserving the closed client boundary. If a genuine consumer omission is found, establish its authoritative server scope and add only a guarded compatible contract; do not restore broad public/ordinary arbitrary-ID access as a quick rollback. Original definitions and ACLs are preserved in the predecessor manifest for forensic comparison, not as authority to reopen exposure.

## Preserved boundaries
COUNTERS = DEFERRED. Security Phase 1 and exact next_profile_id unchanged.
GIFT ECONOMY CORRECTION = PRESERVED. GIFT RUNTIME R1 = NOT STARTED.
No Phase 3/4, no product feature work, no Cloud deployment or push.
Disposable database/cluster must be removed before checkpoint closure; external execution logs stay outside product source.

Documentation consulted: Supabase RLS guide https://supabase.com/docs/guides/database/postgres/row-level-security . Changelog markdown fetch was unavailable; no CLI upgrade or installation was performed.

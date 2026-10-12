# Competition Staff authority — proposed LOCAL integration scope
Date: 2026-10-12

Original proposal status: DESIGN ONLY / NOT IMPLEMENTED / NO PRODUCTION APPROVAL.

> Update 2026-10-12: the independent SQL capability core is now a [verified LOCAL candidate](STAFF-AUTHORITY-LOCAL-CHECKPOINT-2026-10-12.md). The original setters remain unchanged; the candidate adds a distinct, guarded override setter. All new role defaults deny access. v_staff_users, Admin permission projection and the authorized host adapter remain unconnected, pending exact target metadata/authority review. This does not approve Production activation.



This records the precise next Security dependency after the verified local Gift acceptance-v1 candidate and versioned User/Admin presentation. No Staff object or client authority code was changed by this checkpoint. It is not a request sent to another engineer or chat.

## Source evidence and its limits

- Current checkout: src/contexts/AdminPermissionsContext.jsx, src/pages/admin/AdminLayout.jsx and the unavailable Competition adapter.
- Saved database definition/ACL evidence: docs/competitions/evidence/production-readonly-2026-10-06.json.
- Existing dependency: SECURITY-DEPENDENCY-HANDOFF.md, S2.
- This turn made no live database inspection. Archived metadata must be reconciled with the local Security baseline before implementation, and again with any target before separately approved rollout.

The Competition navigation entry currently has no Competition-specific permission key; its data adapter is unavailable. Adding a nav condition alone cannot authorize an API. The current generic client fallback and isAdmin flag cannot serve as Competition permission proof.

## Exact additive dependency to review before implementation

| Existing boundary | Required change |
| --- | --- |
| public.staff_user_permissions | Add the four Competition capability overrides using a nullable override model consistent with the required precedence. An explicit false must remain a denial; absent override falls back to the role policy. No backfill granting Staff broad access. |
| public.admin_role_permissions | Add corresponding explicit role defaults, denied until intentionally assigned under approved Staff authority. Do not infer grant capability from a role name. |
| public.v_staff_users | Project effective Competition capabilities using the approved resolver, preserving existing columns, visibility, owner, ACL and non-Competition behavior. |
| Both public.admin_update_staff_permissions overloads (7 and 16 boolean arguments in the saved snapshot) | Keep old callers compatible and preserve Competition fields when omitted. Provide a reviewed way to change the four overrides through the existing authorized Staff-management path; never allow self-elevation or arbitrary actor claims. Exact overload/signature addition must be reconciled first. |
| Server permission resolution | Add a narrowly scoped Competition resolver/guard using the current authenticated principal and approved trusted-admin handling. Preserve per-user override precedence. The legacy check_admin_permission helper does not already implement this contract. |
| AdminPermissionsContext / AdminLayout / Staff editor | Consume the approved effective flags for navigation and affordances; reset on principal change. No all-true client fallback for these new capabilities. These controls never replace server checks. |
| Competition host adapter | Authorize each workspace read and draft save; derive viewer identity; expose only permitted data; connect the already tested private repository. Keep publish/freeze/grant entrypoints absent until independently implemented and authorized. |

Proposed capabilities remain:
- can_view_competitions
- can_manage_competitions
- can_publish_competitions
- can_review_competition_results

These are still proposed names, not claimed existing capabilities. Review and manage do not imply publish or reward execution. A real server read must not return a fabricated can_edit_drafts decision.

## Local proof required for that future change

Use an isolated database and the actual existing Staff authority definitions. Test unauthenticated and ordinary-user denial; each capability independently; explicit false overriding role defaults; absent overrides; revoked/changed Staff permissions on the next command; spoofed actor/target claims; direct table/function access denial; unchanged legacy callers and unrelated Staff capabilities. Test draft aggregate rollback and conflicts through the guarded host.

Authority decisions must be evaluated by the real local guard. A mock evaluator with allow-all fixtures is not Security evidence. Browser fixtures remain presentation-only.

## Separate reward dependency

The v1 candidate freezes accepted_results. The original grants table references the original results table, so it cannot simply be pointed at v1 rows by changing a UI label. A reviewed durable mapping and unique grant identity must bind the frozen competition, mode, winner, tier and reward context before execution. Run IDs and retry counts must never define a new grant.

VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET

No wallet, entitlement or grant implementation is included. Atomic mutation/receipt, conflict rejection and the accepted higher-tier expiry contract remain mandatory for future work.

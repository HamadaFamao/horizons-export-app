# Family acceptance review — 11 September 2026

## Finding

This is a confirmed ownership/membership inconsistency, not simply a deployment or login problem.

At the start of this review, Production identified **Joe. (profile 200152)** as the owner of **Famo1**. His membership had `role = member` and `left_at = 2026-09-11T16:26:31.168226Z`. The Profile previously queried only active memberships through `v_user_agency`; that lookup returns no row for Joe. His legacy `is_agent` flag is false.

The issue was reproduced in Joe's real signed-in production browser: Profile offered **Request to Join** for Famo1 and omitted the HQ entrance. A database transaction using the authenticated role and Joe's subject, rolled back afterward, separately confirmed that ownership checks and the owner-only member query recognize him while active-membership lookups return nothing.

The old Admin control performs three separate requests: update ownership, upsert the new membership, demote the former owner. Membership RLS has no INSERT policy for this upsert. Local PostgreSQL reproduction confirms that the first request can succeed and the second fail, leaving the observed partial transfer. Historical request logs were not used to assert the exact sequence of the reported transfer. The legacy leave RPC also allows an owner to leave, providing another path to this inconsistent state.

## Changes prepared

- The Profile button and section say **Family**. User-facing Agency labels in navigation, chat labels, membership controls and translations were updated. Backend identifiers and existing routes remain compatible.
- Profile, the header, existing leader tools and the existing chat entry share current Family state. Actual ownership takes priority over membership. Cached Family fields and `is_agent` do not grant leadership. Departed members lose the entrance; former leaders who remain members retain ordinary Family access.
- Ownership and membership changes trigger a refresh through Realtime. Focus, network reconnection and a visible-tab 15-second fallback recover missed events. Account changes and stale responses cannot restore another account's Family state.
- `admin_transfer_family_leader` commits ownership, new-owner membership and former-owner demotion together. It rejects stale admin selections and membership in another Family. Repeating the same leader repairs membership without demoting that leader.
- The migration repairs existing partial transfers, including Joe's current state. It stops on conflicting membership instead of silently moving someone between Families. Rejoining follows the existing gems-at-join trigger; wallets, withdrawal preferences, carried-over gems and historical earnings are not reassigned.
- Existing leave/remove paths cannot detach the current leader. Direct browser ownership updates cannot bypass the transfer RPC. The existing authenticated Family directory and staff name/ban controls retain access.
- Permission review found that self-profile updates include `staff_role` and `isadmin`. A narrow trigger protects these authority fields while retaining ordinary profile edits and authorized Manager/Admin changes. The new transfer RPC follows the existing Manager-only control.
- Local development OAuth now returns to the local application. The production callback remains `https://getfamo.com/auth/callback`.

The approved HQ and Studio components, artwork, CSS and motion were not changed. No new room functionality was added.

## Verification

| Check | Result |
| --- | --- |
| Production database ownership, active membership, profile flag, account/session metadata and RLS | Inspected live |
| Joe's current production Profile | Original failure reproduced |
| Actual Google sign-in as Joe in the corrected local application | Passed |
| Local Profile: Family button, Famo1, Family Leader, HQ link; no join prompt or leader leave button | Passed |
| Enter HQ as Joe and reload at mobile width | Passed |
| Final production bundle locally: Profile → HQ → Studio → HQ; same Famo1 identity | Passed |
| Final new Google login as Joe (200152), Profile Family button, HQ and Studio, reload of both rooms | Passed on 11 September |
| New Google login as Hamada (110966), then Profile reload: ordinary Family member, no invite/accept/remove or leader dashboard | Passed on 11 September |
| Former leader authenticated database checks: no owned Family, zero private member rows, removal returns `not_owner` | Passed; transaction rolled back |
| JavaScript regression suite | 112 tests passed |
| Isolated PostgreSQL migration/permission checks | 11 checks passed |
| Source ESLint | Passed |
| Vite production build and PWA generation | Passed |
| Whitespace/diff check | Passed |

The PostgreSQL checks execute the exact migration against an isolated PGlite database with the relevant live table constraints, RLS policies and membership trigger behavior reproduced using fictional users. They cover the original upsert failure, repair, new membership, same-leader retry, stale ownership, conflicting membership, unauthorized access, self-promotion protection, direct-write protection, leader leave/removal, rollback after a late failure and publication membership. This is not a full clone of production, a concurrent load test or a live Realtime delivery test.

Browser review uses Joe's actual authenticated session and live Family records with the corrected frontend. No JWT was fabricated or copied into the browser. A fresh ownership transfer between real people was not performed for testing. Live Realtime delivery after a committed transfer remains a release smoke check; the event/focus/fallback behavior is covered by local regression tests.

### Evidence

- [Desktop Family entry](../.vercel/family-uat/evidence/joe-family-desktop.png)
- [Desktop Headquarters](../.vercel/family-uat/evidence/joe-hq-desktop.png)
- [Mobile Headquarters](../.vercel/family-uat/evidence/joe-hq-mobile.png)
- [Mobile Profile button](../.vercel/family-uat/evidence/joe-profile-mobile.png)
- [Mobile Family entry](../.vercel/family-uat/evidence/joe-family-mobile.png)
- [Build log](../.vercel/family-uat/build.log)
- [Regression log](../.vercel/family-uat/regression.log)
- [Database checks](../.vercel/family-uat/database-checks.log)

## Deployment report

Deployed successfully on 11 September 2026 after explicit database approval. See [the Production release report](family-uat-production-release.md) for the deployment ID, implementation commit, final Production browser checks, database repair, test results and remaining real-device acceptance.

The initial automatic approval rejection was resolved by explicit user approval before any production migration was applied.

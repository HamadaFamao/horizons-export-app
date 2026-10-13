# Championship Staff eligibility — local Security scope

Product confirmation: Staff accounts administer settings through their assigned capabilities. Competitive testing uses separate ordinary accounts. The user selected account 200152 for view/manage only. Read-only Production inspection confirmed an unblocked manager with effective Admin authority. No real account permissions have been changed.

## Authority dependency

The existing Staff candidate supplies private role history and the non-Level eligibility policy. Its file is 20261013181020_staff_fairness_candidate.sql, SHA-256 86d8d1d53bcebeb3af6c3eeb53ef79e53c785cb247367cad0043778e6877cc7c. Championship consumes the unchanged gift_competitive_eligible(sender, receiver, accepted_at) and non_level_competitive_eligible(recipient, event_at) contracts. It neither installs the Staff package nor writes appointment history. The checked-in test fixture is an exact code excerpt; it contains no real accounts or imported history.

## Competition-only changes disclosed before implementation

- Fail closed when the canonical Staff helper bodies, owners, configuration or active history trigger are absent or changed. Administration can be prepared independently; no missing-source fallback declares a competitor eligible.
- Filter accepted Gift quantities for both Sender and Receiver before ranking. A Gift involving an ineligible contributor cannot raise the other contributor's score. Gift settlement, wallet value and XP are unchanged.
- Freeze takes ordered profile locks so a role transition cannot race final ranking. Existing accepted timestamps, half-open cutoff, frozen identities and replay behavior remain unchanged.
- A receipt trigger rechecks recipient eligibility under a profile lock inside the same economic transaction. Rejection rolls back the award and its receipt. Replaying an existing success still returns its immutable receipt without another award.
- Scheduled/active transitions require the policy dependency. The existing weekly launch pause stays in place. No first cycle is created or activated by this work.
- Private helper execute rights remain unavailable to client roles. No service-role spoofing, Staff capability bootstrap, public grant endpoint or change to VIP semantics.

## Deployment status

LOCAL CANDIDATE. Read-only inspection now confirms the canonical Staff package is deployed independently, with matching helper bodies and the enabled history trigger. This bridge is not authorization to deploy that package or to activate a competition. The independently hosted Championship transports, target migration and paused frontend release still need their final acceptance. No Production mutation was made.

VIP COMPETITION REWARD CONTRACT = CLOSED
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

## Six-view merge disclosed before implementation

The latest deployed Staff filters overlapped the older local privacy rewrite of v_live_rooms_rank_1h/24h and v_room_top_senders/receivers_24h/alltime. staff-room-view-integration.sql preserves both contracts. Two private-schema SECURITY DEFINER predicates accept only an existing event ID or room ID, require a valid current session and accepted room access, and return a boolean using the unchanged canonical Staff policy. Clients receive no Staff-history table/schema access and cannot supply user identities or timestamps. All six views retain security_invoker/security_barrier. Eight local real-Auth tests passed; this SQL has not been applied to Production.

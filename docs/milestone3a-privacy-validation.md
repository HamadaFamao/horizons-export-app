# Milestone 3A — Privacy validation status

## Result

**NOT a completed multi-account security validation.** The new privacy controls remain local drafts in this frontend build. No production database, RLS, RPC, authorization or wallet changes were made. Task 3B has not begun. Real test-account sessions were requested and have not been supplied for this review.

A successful draft save is not an authorization result. None of the new audience/display settings below can currently be certified as enforced across accounts.

## Verified code paths

- `src/components/profile/ProfilePrivacySettings.jsx`: inactive mode reads/writes `famo:privacy-draft:<user>` in localStorage. No backend privacy write in this mode.
- `src/components/profile/PostPrivacySettings.jsx`: inactive mode reads/writes `famo:post-privacy-draft:<user>:<post>` only. Current post permissions are not changed.
- `src/lib/socialIdentity.js`: `VITE_PROFILE_PRIVACY_ENFORCED` gates profile privacy; `VITE_SOCIAL_IDENTITY_API_ENABLED` gates relationship contracts. Neither is enabled by the local deployment environment reviewed.
- `src/lib/postPrivacy.js`: `VITE_POST_PRIVACY_ENFORCED` gates post settings; the RPC response must confirm enforcement/version/settings before success. This gate remains off.
- `src/pages/UserProfilePage.jsx`: inactive social mode uses the existing profile view and photo queries; it does not consume another user's local draft.
- `src/components/PostCard.jsx`: existing comment/repost/save handlers continue unchanged. Post visibility's legacy control is separate from the new Interaction privacy draft.
- `src/components/PostGiftPanel.jsx`: sending calls `send_post_gift`; a local Gifts draft is not an argument or shared permission. Hiding historical sender data is not a send restriction.

## Complete option inventory

Audience choices: Everyone / Friends only / Shared friends / Nobody. Shared friends means accepted friend relationships in common, not mutual following.
Display choices: Show section / Hide completely; Show only total only where supported.

| Area | Current frontend setting | Current validation result |
|---|---|---|
| Profile visibility | profile | Draft only; cross-account protection not active |
| Posts | posts | Draft only; legacy visibility behavior not certified by this review |
| Photos | photos | Draft only; existing data path unchanged |
| Gallery | photos + gallery presentation | No separate gallery permission; photos draft is inactive |
| Videos | videos | Draft only |
| Friends | friends | Draft only; new relationship list is an inactive placeholder |
| Followers | followers | Draft only; inactive placeholder |
| Following | following | Draft only; inactive placeholder |
| Mutual Friends | accepted shared-friend contract | Future RPC; no real multi-account relation validation performed |
| Family | family | Draft only; existing family functionality preserved |
| Agency | agency | Draft only; existing agency functionality preserved |
| Online Status | online | Draft only; legacy presence behavior not certified |
| Last Seen | last_seen | Draft only |
| VIP | vip | Draft only; no VIP business logic changes |
| Level | level | Draft only |
| Saved posts | saved | Draft only; default audience Nobody is not proof of server enforcement |
| Liked posts | liked | Draft only; default audience Nobody is not proof of server enforcement |
| Achievements | achievements | Draft only |
| Comment history | comments on profile | Draft only; controls history presentation, not permission to comment |
| Gift history | gifts on profile | Draft only; controls history presentation, not permission to send |
| Post visibility | visibility in Interaction privacy | Draft only; separate from legacy post visibility |
| Comment permission | comments in Interaction privacy | Draft only; denial must be enforced before insert |
| Gift permission | gifts in Interaction privacy | Draft only; denial must precede any coin debit, gift/XP/gem award or notification |
| Sharing permission | sharing in Interaction privacy | Draft only; existing repost handler unchanged |
| Saving permission | saving in Interaction privacy | Draft only; existing save handler unchanged |

## Tests actually performed

- All supported audience/display combinations for all 18 profile settings survive draft normalization; every setting appears exactly once in the grouped UI.
- Existing contract tests reject incomplete or unconfirmed enforcement responses; inactive relationship mode does not invoke future RPCs.
- 53 regression tests pass, including media actions dispatched to the active post using existing handlers, confirmation-only gift/repost entry, and existing gift eligibility restrictions.
- ESLint src and changed tests: zero errors. Repository-wide generated/unrelated errors from previous review are not claimed fixed.
- Production build succeeds.
- Browser fixture at 360px: groups initially collapsed; toolbar initially hidden, tap reveals five actions; Comment dismisses viewer and opens the existing sheet.
- Tests above use local fixtures/mocks. They are not substitutes for real-account authorization tests.

## Pending real-account matrix

Use dedicated accounts: owner A; accepted friend B; unrelated C; D who shares an accepted friend with A but is not A's friend; follower-only E; blocked account F; anonymous visitor. Account IDs alone are insufficient without authenticated test sessions. Never share passwords/tokens in chat.

For EACH section and audience, verify UI, direct data response, deep links, refresh, another device/session, count-only disclosure and complete hiding. For images/video, verify direct Storage access as well. For Comments/Gifts/Sharing/Saving, test rejected writes directly as well as disabled UI; rejected gifts must leave balances, gifts, XP/gems and notifications unchanged.

Do not mark a setting passed because it disappears from one screen. These checks are pending authorized backend enforcement and available test accounts. No launch/security approval is implied.

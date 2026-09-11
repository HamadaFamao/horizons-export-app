# Family Identity Polish

Implemented locally on 2026-09-11. Included in the subsequent Family UX Review; see `family-ux-review-release.md` for current commit and deployment status.

## Changes

- The canonical Family Leader appears first in both Members cards and the leader's My Members table, with a crown, a warm Family Leader badge, and a subtle background. Other members keep their existing relative order. Legacy membership roles never decide the visual leader.
- A shared home-icon badge displays the current Family name on the owner's profile and visited member profiles. Leaders also receive the Family Leader badge. The Family badge is static; future Headquarters navigation has not been added.
- Member cards and the My Members table now describe belonging as `Member of Famo1`. Withdrawal-specific labels use `Through Famo1`; their underlying values and financial behavior are unchanged.
- The badges support Arabic labels and bidirectional Family names.

Own-profile identity uses the existing AuthContext Family state. Visited profiles use a read-only lookup through the existing `v_user_agency` view and `agencies` table, filtered to an active, unbanned Family. Failed or absent lookups omit the badge. When the privacy-aware social profile API is enabled, only membership identity returned by that API is displayed.

No backend, database, permissions, authentication, HQ/Studio design, or Family Chat changes were made for this milestone. Unrelated work already in the checkout was preserved.

## Verification

| Check | Result |
| --- | --- |
| Vite production/PWA build | Passed; 26 precache entries |
| ESLint (`src` and the new regression test, `--quiet`) | Exit 0 |
| Regression suite (`node --test tools/test-*.mjs`) | 118 passed, 0 failed |
| `git diff --check` | Passed |
| Browser console during identity review | No captured errors |

Six added tests cover canonical leader ordering, stable ordinary-member order, absent leaders, visited-profile identity, stale membership roles, inactive/banned/absent memberships, and lookup failures.

The real local production build was checked using Joe's existing authenticated session. The reviewed JavaScript asset was `index-76a2c526.js`, with stylesheet `index-ccf1f24e.css`.

Observed in the browser:

- Joe (200152) has the Famo1 and Family Leader badges on his own profile.
- Joe is first in both member lists. All nine other members show `Member of Famo1` and have no leader badge.
- Hamada's visited profile (110966) displays Famo1 without a leader badge.
- `Via Agent` is absent from the rendered profile/Family page.
- Profile and member cards render correctly at 1280 × 720 and 390 × 844. The mobile document width stayed within the viewport.
- The local service worker initially served the previous bundle; normal reload activated the newly built assets. Subsequent profile navigation retained the new identity display.

These checks validate local desktop and responsive browser rendering, not a new production release or a physical-device UAT.

## Local evidence

Evidence is stored in `.vercel/family-identity-review/`:

- `leader-profile-desktop.png` and `leader-profile-mobile.png`
- `members-desktop.png` and `members-mobile.png`
- `member-profile-desktop.png` and `member-profile-mobile.png`
- `build.log`, `eslint.log`, and `regression.log`

## Files in this milestone

- `src/components/family/FamilyBadge.jsx`
- `src/components/family/family-identity.css`
- `src/lib/familyIdentity.js`
- `src/components/AgencyMembersSection.jsx`
- `src/components/AgentDashboard.jsx`
- `src/pages/ProfilePage.jsx`
- `src/pages/UserProfilePage.jsx`
- `tools/test-family-identity.mjs`
- This report

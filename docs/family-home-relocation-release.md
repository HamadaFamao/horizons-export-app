# Family home relocation

The personal Profile now has one Family entrance: its named Family Badge. The separate Family button and the entire bottom Family section are removed. The badge has a restrained static warm glow, a keyboard focus outline and a 44px minimum touch target.

Family Headquarters hosts the existing Family Information, Members, Earnings, Withdrawals and Settings accordions. `FamilyHome` composes the existing `FamilyManagement` and `AgencySection` components inside the approved Headquarters shell. No membership, moderator, chat, finance, authentication or permission logic was rebuilt. No database migration, policy change or backend deployment is required.

The Members room opens the existing Members accordion. Family Chat and Studio retain their existing destinations. Legacy `?space=family-management`, `/profile#owner-agency-tools` and `/agency/dashboard` entries redirect inside Headquarters. Existing browse/join controls now live at the Headquarters entrance for nonmembers; the Home Families destination reaches that entrance.

## Verification

- Build: passed, Vite/PWA, 26 precache entries.
- ESLint: passed, source and updated Headquarters regression script.
- Regression tests: 123 passed, 0 failed.
- Joe's real authenticated local preview: exactly one linked Famo1 badge on Profile, no Family button and no management sections on Profile.
- Badge -> Headquarters: all five existing management sections available. Members room opens the existing Members list; Joe is first with Leader badge, existing Moderator is identified, role controls remain present.
- Settings and Earnings panels reuse their current data. Opening one accordion closes the previous one. Existing earnings report renders nine member cards.
- Mobile width 390px: document and scroll width both 375px, no horizontal page overflow.
- No real messages, role changes, withdrawals or membership changes were submitted during these checks.

## Release evidence

Logs and Desktop/Mobile captures: `.vercel/family-home-release/`.
Build assets: `index-ecb1d12c.js`, `index-59d74aee.css`.
All 97 staged static files match the build's SHA-256 manifest.

The checkout retains pre-existing unrelated work already present in the preceding Production release. This release preserves that baseline; the Family commit includes only this relocation's changes. It is not a clean-commit-only build.

Deployment identifiers and final Production verification will be recorded below after publishing.

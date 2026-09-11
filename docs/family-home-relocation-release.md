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

## Production deployment

- Implementation commit: `149d1e6dd54e0cf42ac871f864eca1dc4796035e`.
- Deployment: `dpl_J2ZqKLTXeEM26xC7VSxykZPqufbE`, `READY`, target `production`.
- Public alias: https://getfamo.com.
- Immutable deployment: https://famo-ookoetmyt-famomediaproduction-1558s-projects.vercel.app.
- Inspector: https://vercel.com/famomediaproduction-1558s-projects/famo/J2ZqKLTXeEM26xC7VSxykZPqufbE.
- Asset verification at 2026-09-11 22:00 UTC: deployed HTML, JavaScript, CSS and service-worker files exactly match the staged SHA-256 hashes. Profile, HQ, Chat, Studio and legacy management/dashboard URLs return the current application with HTTP 200.
- Authenticated Production verification as Joe: one linked Famo1 badge, zero extra Family buttons and zero management accordions on Profile. The badge opens Headquarters, where the existing management sections and Members destination work.
- A normal refresh preserves the expanded Members destination. Family Chat still opens with the Leader's controls; Family Studio and its return to HQ work. Final Production browser error log: empty.
- Existing browser tabs activate the new build after normal refresh. No authentication storage or service-worker cache was manually cleared.

# Family profile null-state regression

The visited-profile page evaluated Family identity before its loading guard. With both the profile and lookup initially null, `familyIdentity?.userId === profile?.id` compared two undefined values as equal, then read `familyIdentity.family`. A signed-in visitor therefore hit `Cannot read properties of null (reading 'family')` before the profile request completed.

The identity selector now requires a real profile ID, handles absent lookup results explicitly, and accepts only the lookup belonging to the displayed profile. Own-profile identity still comes from the existing authenticated Family source; a null Family after departure cannot fall back to a stale cached badge. Privacy-aware profile responses remain authoritative. The member-list name and owner reads are also null-safe.

Leader and member badges open the existing Headquarters when the viewer belongs to that same Family. An unrelated Family's public badge does not redirect to the viewer's different Headquarters. Leader badges still follow canonical ownership. No components were moved, no styling was changed, and no database, authentication, permission or policy changes were made.

## Verification before deployment

- Reproduced the exact reported TypeError with a regression test rendering the real `UserProfilePage` before the fix. The test passes after the fix.
- Regression suite: **130 passed, 0 failed**. New coverage includes initial null state, absent IDs, missing Family/cache, leader/member/moderator badges, a stale lookup from another profile, leaving a Family, and privacy-aware responses without membership.
- The render tests isolate asynchronous hook inputs and unrelated child components; they do not simulate a real account deletion or membership mutation.
- ESLint: passed for all `src` and both changed regression scripts, zero errors.
- Build: passed, Vite/PWA, 2,983 modules, 26 precache entries.
- JavaScript: `index-537fff91.js`. CSS remains `index-59d74aee.css`, identical to the preceding release.
- Real authenticated local preview as Joe: Hamada's ordinary member profile renders with Famo1 and no Leader badge; Joe renders with both badges; laila renders without a Family Leader badge. Badge navigation opens HQ and Studio.
- Desktop 1280x800 and mobile 390x844 checked. Member profile refresh succeeds; mobile document width and scroll width both 375px.
- Fresh Google login as Hamada completes on Production because the existing auth redirect returns there. Fresh-session checks against the fixed build are completed after deployment; no redirect configuration was changed.
- No-Family and post-departure states were verified with automated page-render and canonical Family tests, without changing live membership.

## Release provenance

Evidence, build and screenshots: `.vercel/family-profile-fix-release/`.
As with the preceding release, the build preserves pre-existing unrelated checkout changes already present in that Production baseline. The implementation commit contains only this regression fix and its tests/report; it is not a clean-commit-only build.

## Production deployment

Pending publication and live verification.

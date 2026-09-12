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

- Implementation commit: `604c87c64a36e85b0ebaba8f0d3ff7fa2bdb3b1b`.
- Deployment: `dpl_E3oKwsfMnzbEn3bUX3j5Q1KPfGYs`, **READY**, target **production**.
- Public alias: https://getfamo.com.
- Immutable deployment: https://famo-qeuwnfhk0-famomediaproduction-1558s-projects.vercel.app.
- Inspector: https://vercel.com/famomediaproduction-1558s-projects/famo/E3oKwsfMnzbEn3bUX3j5Q1KPfGYs.
- The first publish attempt returned `Not authorized`. CLI identity, team and project access were verified, and retrying with the explicit existing team scope succeeded. No access settings were changed.
- All 97 staged static files match the build manifest. At 2026-09-12 01:51:56 UTC, public HTML, JavaScript, CSS and service-worker files matched the staged SHA-256 hashes. Eight profile/HQ/room/legacy routes returned HTTP 200 with the current bundle.
- Authenticated Production as Hamada: own Profile has Famo1 and no Leader badge; Headquarters shows member controls without leader Earnings/Withdrawals sections. Members shows Joe first as Leader, laila as Moderator, and no leader role-management controls for Hamada.
- Opening Famo Tota from Members renders normally, displays the Family Badge, and has no Leader badge. Desktop and mobile refresh preserve this behavior. The badge opens HQ, and Studio opens successfully for this member session.
- Joe's visited profile shows the Leader badge. A subsequent full logout/Google login as Joe, followed by direct navigation to Hamada and a refresh, succeeds on `index-537fff91.js`. Joe's own Profile renders both badges afterward.
- Browser error logs for the Production checks are empty. A normal refresh activates the release for an existing service-worker-controlled tab; no session storage or service-worker cache was cleared manually.
- Production screenshots: `production-member-desktop.png`, `production-member-mobile.png`, `production-leader-desktop.png` in the evidence directory. Mobile document/scroll widths both 375px at a 390x844 viewport. Browser viewport override was reset afterward.
- Live membership changes were not performed. No-Family and after-leaving verification is automated, not a real-device UAT claim.

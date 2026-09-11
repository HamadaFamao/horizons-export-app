# Family Headquarters — Phase 1

Family HQ gives each existing Family a welcoming entrance inside Famo. Open **Profile → Family & Agency → Family Headquarters**, or `/profile?space=family-hq` while signed in.

The entrance uses a warm sage and cream palette, the real Family name, a locally drawn living-space illustration, and eight future spaces: Family Chat, Meeting Room, Shared Files, Announcements, Events, Shared Notes, Members and Family Activity. All spaces are clearly marked “Coming soon” and are noninteractive semantic articles. The only HQ navigation is back to the profile and down to its spaces.

## Integration and boundaries

- The existing protected Profile route and its existing profile/membership loading flow supply the Family identity. No new endpoint, query, database object, provisioned HQ record, permission or backend change.
- A Family ID (`family_id`, with existing `agency_id` compatibility) gives the Family its entrance automatically. No separate creation or setup action. A name alone and staff/admin flags do not qualify.
- No Family identity is accepted from query parameters. Direct navigation without a Family shows a neutral return-to-profile state and no rooms. This is presentation scoping, not a new security/authorization system.
- Leaders, members and the official Famo Team use the exact same component and route. Team members must belong to their actual Family; no special administrative HQ or automatic staff membership is created.
- Existing Family membership, agency tools and chat remain in their existing places. HQ's future chat and meeting entrances do not open them.
- English and Arabic/RTL, focus on arrival, keyboard-visible link focus, reduced-motion support, responsive desktop and mobile layout.

## Validation

- Production Vite/PWA build completed. Final deployment evidence is recorded separately after publication.
- ESLint across `src` and the HQ test/preview files passed with no errors. An unrestricted root lint also scans ignored historical `.vercel` release bundles; it was not used as the source-code acceptance check.
- All 93 Node regression tests passed, including eight HQ tests for Family identity, nonmembers, identical leader/team/member presentation, URL isolation, safe text rendering, eight noninteractive rooms, Arabic and integration boundaries.
- Local browser checks: 1366px desktop, 390px mobile, 320px narrow mobile, long Family name, Arabic/RTL, room-anchor navigation, entry navigation, nonmember fallback and empty error log.
- Mobile heading adjusted after checking actual text overflow at 320px. Rechecked both document and title width.
- Preview-only fixture names never enter the Production bundle. Run `node tools/preview-family-headquarters.mjs` for isolated local review; it does not load production credentials or contact the backend.

## Release evidence

`.vercel/family-hq-release/DEPLOYMENT-REPORT.md` contains the release commit, Vercel deployment, Production verification, screenshot list and rollback target. Screenshots use browser viewport emulation; physical Android/iOS review remains separate.

Earlier unrelated working-tree changes are preserved and excluded from this feature commit. The static frontend is built from the validated working tree, consistent with preceding releases; it is not represented as a clean-commit-only build.

No first room or later milestone is implemented. The entrance is ready for design review.

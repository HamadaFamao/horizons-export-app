# Task #2 frontend production release

Deployed and smoke-tested on 2026-09-08. Presentation-only release; no database,
RLS, API, subscription, or Edge Function changes.

- Project: `famo` / `prj_Ee0QjuQ8xSneGASHsYutIJGchDqD`
- Production alias: https://getfamo.com
- Final deployment: `dpl_FVVXfM7nu5R25y8tssw1AwuzyGa5`
- Deployment URL: https://famo-gqvbmxxw7-famomediaproduction-1558s-projects.vercel.app
- JS: `index-e85a5e3f.js`
- CSS: `index-149f25a8.css`

## Deployment method

The existing output directory could not be renamed because Windows returned
EPERM. An initial invocation redeployed its previous static assets; it did not
publish the new profile. The final release instead used a fresh isolated staging
directory, `.vercel/task2-release-final`, linked to the same Vercel project.
All 97 static files were compared byte-for-byte with `dist` before invoking
`vercel deploy --prebuilt --prod --yes`. Existing filesystem-first SPA fallback
was preserved. No source-side backend or migration was deployed.

The approved working tree includes the already-deployed Task #1 frontend fixes.
Those files were preserved in the built frontend and remain outside Task #2 git
commits. Deploying a clean checkout of Task #2 HEAD alone would omit those
uncommitted Task #1 files; reconcile that baseline before switching deployment
to a git-driven pipeline.

## Verification

HTTP 200 and exact byte/SHA-256 matches against local dist were verified for:

| File | SHA-256 |
| --- | --- |
| index.html | bd73cf080eec0d1812b1bda7e3e3ef02d7d63640b3f4ec8e4748a559ac6f14d3 |
| index-e85a5e3f.js | 6372d1f9c5767638ca87197d7731285cb5d7e6d72c13674a8ceefa073128854e |
| index-149f25a8.css | 149f25a863212ba8d2fa008431078915ebb8f9453b2669a686783d144725cdb3 |
| sw.js | 28c2fe4800e5dad73434fe0397e1b262f2a9a0bc0e3cdc7f7ff1e9573b6c31af |
| registerSW.js | 9742073ef7fc795e7673d98f272992843298426a0ffd8cb3507784df5143608b |

`/profile`, `/rooms`, `/user/110966`, and `/messages/system` serve the final bundle.
The authenticated browser initially used its prior Service Worker cache; after
worker update and reload, the DOM script URL confirmed `index-e85a5e3f.js`.

Real-account smoke checks passed:

- Profile loads, avatar and two existing photos decode.
- Posts, Photos, Saved, Liked, Achievements tab navigation.
- Family dialog, agency chat entry, member/agent tools remain available.
- Conversion dialog opens and was cancelled without submitting.
- Edit Profile and Settings routes open; no edits were saved.
- At 320px and 390px the large Coins value fits one line and all tabs fit.
- At 1280px the desktop two-column layout remains intact; no document overflow.
- No captured console errors after final load.

The first real-account mobile check exposed a large Coins value wrapping mid-number.
Only mobile numeric font sizing was adjusted, rebuilt, and redeployed. The final
JavaScript bytes are unchanged from the first Task #2 release; CSS changed.

Smoke testing did not execute payments, conversions, uploads, moderation actions,
or send messages. Distinct real Diamond subscriptions remain intentionally
indistinguishable from Platinum under the existing business mapping.

## Rollback

To restore the state before Task #2, promote the known-good Vercel deployment
`dpl_FuVenrBb9vqcjPGm5bsbA9t1DtaQ`. No database rollback is needed. Clients may
need to reload after the Service Worker updates.

## Agency responsive follow-up

Deployment: dpl_GzdNSYB7h8BGxZ944Ew9X2yoeGmP. JS index-758834e9.js; CSS
index-f84ec3e8.css. HTML, JS, CSS and sw.js match local dist byte-for-byte.
The implicit dialog grid track expanded to the intrinsic width of Agency content.
Scoped min-width constraints and mobile wrapping now contain that content, with
wide tables scrolling inside their own wrappers. No query or handler changes.
Production measurements: at 320px Family dialog client/scroll width is 264/264
(previous scroll width 576), earnings report 288/288; at 390px Family is 334/334;
at 1280px Family is 879/879. Build and scoped ESLint passed.
The direct /agency/dashboard route did not render Agency content in this session,
so standalone-route content could not be visually verified. Its business logic
was not modified. The verified surface is Family & Agency inside Profile and
its full earnings report. Roll back this follow-up to dpl_FVVXfM7nu5R25y8tssw1AwuzyGa5
if needed; no database rollback.

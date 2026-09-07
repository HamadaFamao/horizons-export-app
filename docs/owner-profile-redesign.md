# Task #2 — Owner Profile redesign

## Scope

Owner Profile adopts the rose/fuchsia cover, soft cards, badges and tab styling of UserProfilePage. The visitor page, database, RLS, financial RPCs and agency components are unchanged.

The header includes avatar/edit control, name/username, ID copy, existing Level/VIP/staff badges, status from the existing last-seen helper, country, gender, bio and interests. Settings, Wallet Activity, recharge and conversion remain accessible. Family badge opens the existing membership, agency dashboard and join tools in a scrollable dialog.

OwnerProfileStats isolates wallet presentation. ProfileCollection extracts the existing SavedPostsPage implementation for reuse inside Saved/Liked tabs; the `/saved` route keeps its original layout and query behavior. Embedded collections use AuthContext instead of independently refreshing the session. Collections mount on first visit; Posts stays mounted to retain drafts. Videos pause on tab changes. Photo management controls remain visible on touch screens and keyboard focus.

Achievements deliberately shows the same coming-soon state as the reference page; no achievements backend was invented.

## Verification

- Production Vite build and scoped ESLint pass.
- Source comparison confirms all eight existing Owner Profile action handlers are unchanged.
- Shared collection fetching, mapping and pagination match the previous SavedPostsPage implementation.
- Main application runs on `http://127.0.0.1:3000/profile`; authenticated integration verification requires a local sign-in. Credentials were not copied from Production or requested in chat.
- Isolated UI fixture: `node tools/preview-owner-profile.mjs`, then `http://127.0.0.1:3001/` (VIP/agent) or `?basic` (no family/VIP/agent, fewer than 1000 gems). This substitutes database/auth and nested wall/agency widgets; it does not test real financial transactions, uploads, post actions or agency operations.
- Browser fixture checks pass at widths 320, 390, 768 and 1440: no document overflow, two-column mobile/tablet stats and four-column desktop stats.
- Verified five tabs, keyboard navigation, draft retention, Saved/Liked empty states, photo controls, joined-family and join/browse dialogs, conversion dialog and disabled conversion under the minimum balance.

## Authenticated acceptance checklist

1. Open `/profile` on phone/tablet/desktop. Compare balances, level, VIP expiry and family identity with existing data.
2. Verify Edit Profile, Settings, copy ID, Coins/recharge, Wallet Activity and Recharge Agent navigation.
3. Start a Post draft, switch tabs and return; draft must remain. Check existing posting and pagination.
4. Upload an approved test photo, set it as avatar, and delete only that test photo. Verify error handling against the pre-existing behavior.
5. Verify Saved/Liked data and post actions in Profile and the original `/saved?tab=saved` and `/saved?tab=liked` routes.
6. Open Family for agent, joined-member and unjoined accounts; verify the original tools/permission boundaries.
7. Confirm conversion dialog rate and minimum. Any real balance-changing transaction must be performed deliberately with an authorized test account.

No Production deployment is part of this Task #2 change. Task #1 changes are excluded from the Profile commit.

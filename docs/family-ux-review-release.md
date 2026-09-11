# Family UX Review

Published to Production on 2026-09-11 after explicit approval of the exact database permission scope. Both the Family UX migration and frontend release are live at https://getfamo.com.

Implementation commit: `331d576a5539b7eee24bce034b414d690807807e` on `codex/family-ux-review`.

## Delivered behavior

- The Family Leader can appoint and remove Family Moderators from Members. The existing limit of five active Moderators is retained. The Leader appears first; Leader and Moderator badges appear in Members and chat.
- Family Chat supports replies, member mention suggestions with keyboard selection, member profile links, and deletion by the sender, Leader or Moderator. Deleted messages lose their stored content and attachment reference and show a tombstone in replies.
- Only the Leader can choose Everyone can chat or Moderators Only. Everyone in the Family can read in restricted mode; the Leader and Moderators can send. Changes refresh through Realtime with a visible-tab polling/focus fallback.
- The Profile Family button and the Messages Family entry lead to Headquarters. Chat is a room inside HQ; old chat URLs redirect to the current Family's room. HQ links to a compact Family management page.
- Family information, members, earnings, withdrawals and settings are collapsible, with one section open at a time. HQ remains immediately available. Referrals and all-tier details expand separately.
- Payout cards show current/next tiers, required gems, progress and rewards. Full Earnings Report uses responsive member cards with balances, commission, withdrawable amounts, status, cycle, totals and optional breakdowns.

The approved Family identity, HQ artwork and Studio atmosphere are preserved. No meeting or other future-room feature is added. Financial calculations and server payout rules are unchanged; the tier RPC now receives the cycle just fetched instead of stale React state.

## Validation

| Check | Result |
| --- | --- |
| Vite/PWA build | Passed; 26 precache entries |
| ESLint: source and new scripts | Passed; exit 0 |
| JavaScript regression tests | 123 passed, 0 failed |
| Isolated PostgreSQL migration tests | 18 passed, 0 failed |
| Browser role assignment/removal | Passed with synthetic records |
| Browser reply, mention keyboard selection and send | Passed with synthetic records |
| Browser deletion updates quoted parent | Passed with synthetic records |
| Restricted member cannot send; Moderator can send/delete but cannot change mode | Passed with synthetic records |
| Mobile report | Cards inspected at 390 × 844; no page overflow |

Database tests exercise the exact migration in isolated PGlite: canonical roles, appointment/revocation, active-member requirements, role limits, mode enforcement including legacy SECURITY DEFINER sends, same-Family replies/mentions, own/Moderator/Leader deletion, immutable message identity, outsiders and anonymous callers, membership departure/rejoin, ownership transfer, inactive Families, and chat creation.

Synthetic UI tests use `tools/preview-family-ux.mjs`. They do not contact Production or send messages to real people. Subsequent authenticated checks used Joe's real session, the staged build and the deployed site. Physical-device acceptance remains separate from browser viewport checks.

## Database deployment scope

Exact file: `supabase/migrations/20260911203859_family_ux_roles_chat.sql`.

The current candidate retains every existing RLS policy and table grant, adds restrictive current-Family predicates for chat/messages, and reuses existing moderator, reply and mention storage. One boolean column records chat mode. Authenticated RPCs enforce leader-only role/mode changes, and triggers validate message authorship, moderation, reply/mention scope and membership departure. Private helper functions use a fixed search path. Moderator roster reads are limited to Family members.

The migration changes persistent access-control behavior. Old referral-based paths cannot read or write a Family chat without current membership. No ownership, wallet, payout, storage-bucket or unrelated-table migration is included. Existing moderator records are preserved; only active members receive moderator powers.

Automatic approval review initially rejected the migration. The user then explicitly approved the exact narrowed migration and its Production permission scope. The same Supabase migration tool applied that reviewed file successfully; no alternate execution path bypassed the rejection. The migration is recorded remotely as `20260911212412_family_ux_roles_chat`; the reviewed local source remains `20260911203859_family_ux_roles_chat.sql`. These identify the same applied change and must be reconciled before a future bulk CLI migration push.

## Evidence and build provenance

Logs and screenshots are under `.vercel/family-ux-release/`. `database-before.json` captures pre-change policies, relevant function definitions and grants. The candidate build uses `index-19279d42.js` and `index-1daaa7b7.css`.

The checkout contains pre-existing uncommitted work already included in earlier production builds. This release preserves that baseline. The Family commit stages only Family changes, including only the Family hunks in shared App/Messages files. A fresh isolated Vercel output folder is ready at `.vercel/family-ux-release/site`; all 97 static files match the build hash manifest. It is not a clean-commit-only build.

## Deployment completion

- Vercel deployment: `dpl_83taVFi1WvxhgRbZeewjm8sNeoCn`, target `production`, status `READY`.
- Production alias: https://getfamo.com.
- Immutable deployment: https://famo-5ofai0puq-famomediaproduction-1558s-projects.vercel.app.
- Inspector: https://vercel.com/famomediaproduction-1558s-projects/famo/83taVFi1WvxhgRbZeewjm8sNeoCn.
- Production HTML, main JavaScript, CSS, registration script and service worker all matched the tested SHA-256 hashes. HQ, Chat, Studio, management and legacy Chat entry routes returned HTTP 200 with the current build.
- Live database verification: Joe (200152) resolves to Leader; previous Leader Hamada (110966) resolves to Member and `can_moderate=false`. Authenticated-role SQL checks are transaction-local simulations, separate from real browser sign-in checks. Existing active Moderator records remain intact.
- Live browser verification: Joe sees the Family button, opens HQ, Studio and the compact management page; Members show Joe first with the Leader badge, the existing Moderator badge and appropriate role controls. Chat renders real history with role badges and reply/delete controls. A normal refresh retains Chat access.
- Fresh Production login: signed Joe out through the app, completed normal Google sign-in for his existing account, then opened Profile -> Family -> Headquarters -> Chat. The Leader's mode controls and 26 reply controls were present immediately. Another normal refresh preserved Chat access and Leader controls; the final Production browser error log was empty.
- Production mobile report: nine member cards, correct live totals, no page overflow at 390 x 844. Production desktop/mobile screenshots are saved alongside the fixture screenshots.
- Existing PWA tabs picked up the new build after normal reloads. No browser storage, authentication tokens or service workers were manually cleared.

## Security-advisor review

RLS remains enabled on chat, message and moderator tables. New/replaced functions use fixed search paths and deny anonymous execution. The advisor flags the six authenticated SECURITY DEFINER RPCs; authenticated access is intentional, and their bodies enforce current Family membership, canonical ownership or message-author/moderator checks. Private trigger functions are not callable by client roles.

The project still has unrelated advisor findings, including `v_users_admin` exposure and older public tables without RLS. This release does not certify the entire project's security or alter those unrelated objects. See [exposed Auth users guidance](https://supabase.com/docs/guides/database/database-linter?lint=0002_auth_users_exposed), [RLS guidance](https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public) and [SECURITY DEFINER function guidance](https://supabase.com/docs/guides/database/postgres/row-level-security#use-security-definer-functions). Full findings are preserved in `security-advisors-after.json`.

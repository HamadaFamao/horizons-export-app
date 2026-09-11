# Family UX Review

Implementation is ready. Production publishing is pending explicit database-scope approval after automatic approval review rejected the migration. No Family UX migration or frontend release has been published yet.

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

Synthetic UI tests use `tools/preview-family-ux.mjs`. They do not contact Production or send messages to real people. Live authenticated verification will follow database deployment. Physical-device acceptance remains separate from browser viewport checks.

## Database deployment scope

Exact file: `supabase/migrations/20260911203859_family_ux_roles_chat.sql`.

The current candidate retains every existing RLS policy and table grant, adds restrictive current-Family predicates for chat/messages, and reuses existing moderator, reply and mention storage. One boolean column records chat mode. Authenticated RPCs enforce leader-only role/mode changes, and triggers validate message authorship, moderation, reply/mention scope and membership departure. Private helper functions use a fixed search path. Moderator roster reads are limited to Family members.

The migration changes persistent access-control behavior. Old referral-based paths cannot read or write a Family chat without current membership. No ownership, wallet, payout, storage-bucket or unrelated-table migration is included. Existing moderator records are preserved; only active members receive moderator powers.

Automatic approval review rejected the first candidate (which replaced old policies/grants) and the narrowed additive candidate. The narrower candidate passed all 18 database tests. Explicit user approval of the exact Production permission scope was requested; no alternate tool or execution path was used to bypass the rejection.

## Evidence and build provenance

Logs and screenshots are under `.vercel/family-ux-release/`. `database-before.json` captures pre-change policies, relevant function definitions and grants. The candidate build uses `index-19279d42.js` and `index-1daaa7b7.css`.

The checkout contains pre-existing uncommitted work already included in earlier production builds. This release preserves that baseline. The Family commit will stage only Family changes, including only the Family hunks in shared App/Messages files. The static deployment will use a fresh isolated Vercel output folder and a file hash manifest; it will not be described as a clean-commit-only build.

## Deployment completion

Pending: approved migration application, live RPC/role verification, security-advisor review, final local authenticated navigation, Vercel Production deployment and asset/route verification. Keep this report updated with the actual deployment and commit identifiers.

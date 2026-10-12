# Weekly Gift Championship — local continuation, 2026-10-12

Continues checkpoint `a18f56e9a10f65ef3d9aa0b8ef45ed7ec0d2925c` on `codex/weekly-gift-continuation`.

`WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY`

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

## Gmail review

Read-only Gmail review on October 12 found the original sent architecture question and two directly relevant acknowledgements:

| Date | Message | What it establishes |
|---|---|---|
| October 6 | [Original commit-time/cutoff question](https://mail.google.com/mail/u/?authuser=famo.media.production%40gmail.com#all/1a111fe8a92c3dc5) | Requests a supported durable successful-commit timestamp and completeness boundary. It explicitly excludes transaction-start, in-transaction wall clock, client and consumer-receive times. |
| October 6 | [SU-496979 acknowledgement](https://mail.google.com/mail/u/?authuser=famo.media.production%40gmail.com#all/1a1120348c83c090) | Automated receipt; no technical answer. |
| October 8 | [SU-500190 follow-up acknowledgement](https://mail.google.com/mail/u/?authuser=famo.media.production%40gmail.com#all/1a11d83ca2251a86) | Receipt of the follow-up; no technical answer. |

The targeted searches found no substantive Competition cutoff reply as of this review. A related [October 7 Edge Function cutover reply](https://mail.google.com/mail/u/?authuser=famo.media.production%40gmail.com#all/1a117f064bd1da44) concerns old isolates and deployment propagation; it does not establish Gift commit-time authority. No email content was treated as authorization to change Security-owned functions. No replies, account-link actions or mailbox mutations were performed.

## Implemented

- **Admin leaderboard parity:** a read-only View leaderboard panel for non-draft cycles, with Sender/Receiver tabs, bounded Top 50, independent prize positions, current caller's own row when supplied, configured per-mode rewards, pending/final/history states, and preserved archived cancellation.
- **Shared read presentation:** User and Admin use the same CompetitionLeaderboard component and existing getLeaderboard adapter method. Final winners still require a final response plus an uncancelled settled/archived cycle. A closed cycle with a provisional response explicitly remains provisional.
- **Refresh and stale feedback:** UTC time from the adapter's server sample, a bounded manual refresh button, retained last successful data with an explicit failure notice, retry, and requested-mode consistency checking. Refreshing never grants/finalizes results.
- **Draft lifetime:** editor state lives only within its available adapter workspace. Replacing the adapter unmounts old draft state; an old save completion cannot populate the replacement editor. During a save, cycle/new-draft navigation and duplicate submissions are blocked.
- **Test-only fault injection:** delayed saves/reads, failed refresh, mismatched mode and dataset replacement exist only in the isolated preview. These are data/race simulations, not Staff or Auth implementations.

No schema, Gift settlement, Staff authority, VIP, wallet, grant execution, or shared Rooms carousel changes were made. The application still defaults to the unavailable adapter. Backend integration requires owner-approved authority.

## Verification

- 14/14 model/adapter tests passed.
- 14/14 existing browser scenarios and 14 layout checks passed.
- 12/12 continuation browser scenarios and 4 additional Admin-result layout checks passed.
- Total browser evidence: **26 scenarios, 18 layout checks**, at 320 / 390 / 1280 and 320px Arabic RTL. No detected document/control horizontal overflow, runtime exception or external request.
- Changed Competition modules passed ESLint.
- Vite/PWA build result is recorded in [validation summary](evidence/ui-2026-10-12/validation-summary.json).
- Foundation SQL and retained read-only Production evidence remain unchanged as Git content. A new checkout can normalize CRLF/LF, so raw working-file hashes are not compared across checkouts.

Results and screenshots:

- [Existing scenarios](evidence/ui-2026-10-12/regression/browser-results.json)
- [Continuation scenarios](evidence/ui-2026-10-12/continuation/browser-results.json)
- [Admin final, desktop](evidence/ui-2026-10-12/continuation/screenshots/admin-final-1280.png)
- [Admin results 320px](evidence/ui-2026-10-12/continuation/screenshots/admin-results-320.png)
- [Admin results 390px](evidence/ui-2026-10-12/continuation/screenshots/admin-results-390.png)
- [Admin results RTL 320px](evidence/ui-2026-10-12/continuation/screenshots/admin-results-rtl-320.png)
- [Stale refresh feedback](evidence/ui-2026-10-12/continuation/screenshots/stale-rankings-1280.png)

These are rendered shared components in an isolated synthetic shell. Authenticated application sessions, physical devices and real economy execution have not been accepted by these tests. Fixed sample dates intentionally remain in October 6 fixture time.

## External gates and checkpoint

Canonical trusted settled_at/source completeness, approved Staff Competition permissions, and approved server reward execution remain external dependencies. The accepted VIP reward contract is unchanged and the grant adapter is still absent. No Cloud mutation, deployment, push or real reward execution occurred.

The former attached checkout was no longer on disk. The saved checkpoint was verified and a fresh isolated managed worktree was created at:

`C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app`

Local tag: `codex/competition-admin-results-local-20261012`.
Exact changed files and Git-content hashes: [manifest](evidence/ui-2026-10-12/checkpoint-files.json).

Preview: `http://127.0.0.1:4178/admin/competitions`.
See [test instructions](../../tests/competitions/README.md).

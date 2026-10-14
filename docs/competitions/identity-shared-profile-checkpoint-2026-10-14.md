# Shared profile identity — Production checkpoint, 2026-10-14

## Result and accepted contract
The Championship uses the current ordinary profile name and photo; there is no separate Competition visibility opt-in or photo requirement in the user surface. Approved names and avatars open `/user/<canonical UUID>`. Hidden, blocked, deleted, expired or otherwise unauthorized identities have no link. The existing profile, photo privacy, Quality, Auth, worker and origin guards remain authoritative.

The user explicitly approved applying `competition_shared_profile_identity` to FAMO Production. Migration `20261014201718` was applied successfully from local source `supabase/migrations/20261014200037_competition_shared_profile_identity.sql`. It replaces three functions and adds two private owner-only helpers. No account preferences, photos, scoring rows, economic balances, Gift settlement authority, RLS, worker leases or net ACLs were changed.

## Cause and correction
Competition-specific visibility and private-photo requirements hid ordinary profile identities from other viewers. Names and photos also lacked navigation. The fix uses ordinary profile authority, derives canonical profile routes in the client, and removes the separate identity settings from the Championship page. Public profile-photos objects are read only from the pinned project/bucket without credentials, redirects or copies, normalized to bounded PNG and reauthorized before delivery. Existing private avatars remain a fallback when no ordinary profile image exists.

A live 2,352,412-byte PNG exceeded the original private-upload limit. The final read-only profile source limit is 5 MiB; the private upload limit stays 2 MiB. PNG output is at most 64 KiB and 256px, with a 224px fallback if needed. Existing images and buckets were not migrated or altered.

## Release
Final Vercel deployment: `dpl_9kUeT8q6jWSoTDRt4SBycjAiE3JC`.
URL: https://famo-6htu1jwu1-famomediaproduction-1558s-projects.vercel.app
Production alias: https://getfamo.com/championships/weekly-gift
Actual browser-loaded main: `index-1757dc15.js`. Served asset/HTML/Service Worker hashes and alias were verified. The last release changed only the identity API bundle relative to the preceding shared-profile release; frontend and cleanup bytes were preserved.

Cron remains enabled at `17 3 * * *` for `/api/competition-identity-cleanup`. This release verifies its configuration, not a new timed invocation. The previous stability checkpoint contains the actual automatic invocation evidence. Cleanup without its secret returned 403, identity without a session 401 and foreign origin 403.

## Verification and limits
- Initial focused unit run: 30 passed. Final focused unit run: 10 passed, including three overlapping profile-link tests. These are not 40 unique tests.
- Nine local React/browser checks passed: safe name/avatar link, keyboard access, redaction, expiry, account switching, Sender/Receiver and exact widths 320 / 390 / 1280. These presentation fixtures do not assert real profile authorization.
- Twenty-five native local Auth/REST/Storage checks passed, including the seven new shared-profile scenarios: two ordinary viewer sessions, genuine Storage delivery, persisted privacy/blur, bilateral blocks, deletion, replacement/block during image download, unsafe source/private bucket rejection, worker/session withdrawal and private helper ACLs. Full A11 REST and native Storage use separate disposable databases; this is not a full A11 single-database claim.
- Live browser, viewed as hayah: all three Sender and all three Receiver names and protected photo images loaded. Actual links opened Lina (200163) from Senders and Hamada (110966) from Receivers, showing each real profile and photo. A transient profile fetch/network fallback recovered using the normal connection retry, without clearing sign-in. This does not establish uninterrupted network availability.
- Live responsive DOM checks found no horizontal overflow at CSS widths 320 / 390 / 1280. Browser native dimensions were compensated for the existing 110% zoom. Exact-size local screenshots provide the complete responsive visual evidence; some native side-panel captures clip the physical viewport and are not treated as full visual proofs.
- Live verification used the available hayah session, not both account-owner sessions. Two-viewer authority equality was tested locally. No login was fabricated and no private browser tokens were extracted.
- Production advisor findings for the changed functions: none. Existing broader advisor findings remain; this is not a global security-clean claim.

## Ranking facts and protected cycle
Cycle `0a0226f9-89a7-4c54-ae57-2302b4c82cd5` remains active, Ruby Heart (Gift 90). Last read-only checkpoint: nine scoring entries, zero trial stops and zero trial awards.

| FAMO ID | Sent quantity | Received quantity |
|---|---:|---:|
| 110966 | 2 | 6 |
| 200163 | 6 | 2 |

Sender and Receiver count different directions; own-rank is specific to the signed-in account. Shared ranked facts must agree for the same cycle/mode. Scoring remains server-authoritative and unchanged. No competition was ended/cancelled, no Gift was sent by this fix, and no Coins/VIP were granted.

## Exact source, evidence and rollback
Source hashes: `evidence/identity-profile-2026-10-14/source-manifest.json`. Native, unit, browser, cloud database and release receipts are in that same directory. Live screenshots are under `C:/Users/Yousef/.codex/visualizations/2026/10/06/01a11195-4042-7e22-a8aa-ba98228a52b7/` named `ruby-shared-senders-final.jpg`, `ruby-shared-receivers-final.jpg`, `ruby-shared-profile-opened.jpg` and `ruby-shared-hamada-profile.jpg`.

Rollback is prepared, not executed. API-only rollback to `dpl_6bXdn1hLAF8XnvVMd81LqzJdtXQK` preserves the new SQL contract but restores the 2 MiB read limitation. For a full contract rollback, first restore the three exact original function bodies using `evidence/identity-profile-2026-10-14/rollback.sql`, then restore baseline `dpl_B2QzdZR19ZXHL44CpdSM33aUfbFF`. The two new helpers stay denied and unexposed. Recheck current drift before any rollback. Historical provisioning/debug scripts must not be replayed.
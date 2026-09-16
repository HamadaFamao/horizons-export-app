# Isolated Sharing regression release — 2026-09-16

Phase A remains approved and closed. No economic functions, wallet grants, RLS policies, existing triggers, or financial history are changed by this release. Broadcast Core is not started.

## Verified root cause

The old Chat send handler successfully inserted a message, then called `.catch()` directly on `supabase.rpc('add_post_share', ...)`. The installed supabase-js 2.30.0 returns a thenable Postgrest builder without `.catch()`. The resulting synchronous TypeError occurred before clearing the composer, producing a false failure toast after persistence. That optional RPC is also absent from the deployed function inventory. The obsolete secondary call has been removed.

Production Post 60 had two different rows, 1929 and 1930, 1.616 seconds apart. This proves persisted duplication, not just duplicate rendering. The records do not establish whether the second physical gesture was a retry or double tap. Neither historical row is deleted or rewritten.

## Changes

- A synchronous in-flight guard prevents repeated submissions before React rerenders.
- Shared sends use a stable UUID and an identity-only `{version:1,kind,id}` attachment. A pending request survives reload in the same browser session when sessionStorage is available; same-page retries also work when storage is unavailable.
- The server serializes concurrent requests and enforces a unique sender/request pair. A retry returns the existing message; reusing the key with different content is rejected.
- Lost responses are reconciled by request ID. Unconfirmed delivery explicitly offers a safe retry; UI/typing feedback after persistence cannot produce a false send-failure toast.
- HTTP and Realtime delivery merge by message ID. Existing plain, voice, emoji and Gift rendering remain available.
- Native cards render existing generated Famo share envelopes as well as new attachments. No media is uploaded/copied into Messages. Video uses the canonical poster when present; otherwise a paused frame from the original video. Photo uses its canonical image.
- Post/room metadata is resolved for the current viewer. Private/unavailable content shows a neutral placeholder without caption, creator or media. Canonical PostPage rechecks the same audience predicate on opening. Reposts cannot disclose a restricted original.
- Podcast/profile cards remain identity-only and open their existing access-checked destinations. Sharing does not create an invitation, friendship or access grant. Future Live requires registering its own authorized resolver/renderer; this release does not implement Live.
- The approved Share Sheet, keyboard behavior, Copy Link and External Share code are unchanged.

## Database change

Migration: `supabase/migrations/20260916022052_shared_content_messages.sql`.

- `messages.shared_content` nullable jsonb; `messages.client_request_id` nullable UUID.
- Partial unique index `messages_sender_request_unique` on sender/request ID.
- `guard_shared_message` trigger with private validation/immutability function. It preserves seen/delete-for-me updates, existing thread membership, block/DND and chat-unlock boundaries.
- `send_shared_content_message(uuid,uuid,jsonb,text)`: authenticated invoker RPC. The public search path is needed by the existing unread trigger; no existing trigger was rewritten.
- `get_shared_content(text,text)`: read-only scoped resolver plus private post audience predicate. Public posts retain anonymous access. Restricted metadata is not returned to unauthorized viewers.
- No existing table policies, grants or old function definitions are changed. No Storage bucket or Edge Function deployment is needed.

The migration was applied transactionally with its migration-history entry. Before/after catalog fingerprints confirmed unchanged old functions/ACLs, policies, table ACL/RLS, old triggers, and the two historical duplicate rows. This does **not** close the explicitly deferred broader posts/post_saves RLS or v_users_admin findings.

## Validation

- 20 Sharing/keyboard/delivery regression tests, including reproduction with the actual installed Supabase builder, retry journal, unavailable sessionStorage, lost response confirmation, denial, and Realtime/HTTP deduplication.
- 30 database checks against the captured schema plus the approved 32 Phase A migrations: real RLS/trigger compatibility, recipient access, public/private/followers/friends/block/inactive/repost cases, replay, immutable request identity, plain-message compatibility and retained wallet write denial.
- Native PostgreSQL concurrent connections: 6 assertions, one message and one insert-trigger execution, replay after commit.
- Production rollback-only assertions: existing share replay, uniqueness, request immutability, public/private preview, unrelated actor read/send denial and anonymous send denial. No financial transaction manufactured.
- Isolated frontend Build passed. Full isolated `src` ESLint: zero errors, 105 existing warnings; new helper/card files have zero warnings.
- Local browser connected to Production, two existing signed-in accounts: video send, canonical opening, reopen, native card, 320px/390px overflow review; Photo sent with double tap produced one visible message and arrived in the already-open recipient chat via Realtime without refresh. The old Production frontend correctly rendered the canonical text fallback. Final Production frontend smoke results are recorded below after deployment.

Evidence files (local, not committed with personal data): `.vercel/shared-content-release/`, `.vercel/sharing-db-test.log`, `.vercel/sharing-concurrency.log`, `.vercel/sharing-unit-test.log`.

## Release and safe recovery

The frontend is built from `.vercel/phase-a-release/source`, overlaying only five Sharing files. The unrelated dirty checkout is excluded. Production assets are checked against the isolated build SHA-256 manifest after deployment.

Prefer a forward fix. Keep the additive columns, unique index, immutable identities and message history. Never restore pre-Phase-A economic grants/functions.

If the frontend must be rolled back, the previous safe Phase A deployment is `dpl_AyRH21ydzrvi7bfVRSrHn9DwYvGf` (`famo-bl7cdt503-famomediaproduction-1558s-projects.vercel.app`). Its old renderer can read the canonical text fallback, but its old share-send UI still contains the original false-error bug: this is a degraded emergency fallback, not a functional resolution.

For a critical new RPC issue, the recovery SQL under `supabase/rollbacks/shared-content-messages.sql` disables new shared sends while preserving saved messages and previews. Deploy an isolated safe frontend/forward fix before restoring the RPC grant. Do not drop the new columns, delete messages, or run a destructive DOWN migration after users have sent attachments.

Real Android Chrome/PWA verification remains with the user. Desktop viewport emulation does not prove software-keyboard behavior or native OS external-share behavior.

## Production release evidence

- Vercel deployment: `dpl_CEac5t3BRRZMMPmYtgp7snW528BK`, READY/Production, aliased to `https://getfamo.com`.
- Immutable deployment URL: `https://famo-qru5hedp6-famomediaproduction-1558s-projects.vercel.app`.
- Runtime bundle: `index-2a7904da.js`; secondary bundle `index-6d0a708a.js`; stylesheet `index-acebd954.css`.
- All six checked artifacts (both JS entries, CSS, index, manifest and Service Worker) returned HTTP 200 and matched the isolated SHA-256 manifest.
- Normal reload of an already-controlled old tab initially served the old cached bundle. After the Service Worker updated, another normal reload loaded `index-2a7904da.js`. No cache deletion, logout or restored permission was used. Existing tabs may need reopen/reload after the update.
- Existing signed-in accounts verified receipt of video row 1934 and photo row 1935 (double tap) without manual refresh. The new frontend displayed native cards with loaded images/video frame, creator identity, no primary raw URL and no send-error toast. Reopening the conversation preserved the messages.
- A fresh send from the deployed frontend created row 1936 for Post 60, one row with request ID `66cbba9b-a9e2-48f9-aa85-0d4c21d95386`. The other signed-in account received the native video card via Realtime without refresh. The older rows 1929/1930 remain historical records.
- Canonical post opening passed; 320px/390px card layout had no horizontal page overflow. Real Android verification remains outstanding.
- Copy Link/External Share implementation and canonical-link tests are unchanged/passing. The automated in-app browser denied clipboard write during the extra Copy Link smoke attempt and showed the existing friendly error. Native clipboard/OS-share success must be checked on the user's real device; it is not claimed as verified by this run.
- No financial transaction, Phase A rollback, or Broadcast Core work was performed.

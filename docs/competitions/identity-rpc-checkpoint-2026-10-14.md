# Competition identity consumer and Ruby Heart checkpoint

## Production operations completed

The user approved cancelling Big Heart without awards and starting Ruby Heart from zero with the same sender-only rewards. Operations used the signed-in Staff Admin UI, not SQL writes or impersonated authority.

- Big Heart `8247b345-df00-4f04-95fd-7b62ee255197`: cancelled, revision 4, decision `cancel`, one historic accepted Gift preserved, zero winners/grants/Coins granted.
- Ruby Heart `0a0226f9-89a7-4c54-ae57-2302b4c82cd5`: active trial, Gift 90, starts `2026-10-14T00:41:33.606506Z`, ends `2026-10-18T22:00:00Z`. Default settings revision 2. Weekly automatic launch remains paused.
- Sender rewards: 1 = 10,000 Coins + VIP 4; 2 = 8,000 + VIP 3; 3 = 5,000 + VIP 2; 4–10 = 3,000 + VIP 1 each. All VIP durations are 7 days. Budget = 44,000 Coins. Receiver reward tiers empty.
- Initially zero accepted entries. A subsequent Ruby Heart send (not performed by this agent) appeared during verification: `sent_gifts/8278`, quantity 1, accepted `2026-10-14T00:45:02.540610Z`. It belongs to the new cycle, not the cancelled cycle. Zero trial awards at verification.
- Browser: the current public alias selects Ruby Heart, artwork and countdown appear; Sender/Receiver tabs work and Receiver shows ranking-only with zero prize positions.

Evidence lives in `C:/Users/Yousef/.codex/visualizations/2026/10/06/01a11195-4042-7e22-a8aa-ba98228a52b7/`: `ruby-heart-live-activation-20261014.json`, `ruby-heart-admin-active-20261014.png`, `ruby-heart-public-active-20261014.png`, and `ruby-heart-live-score-20261014.json`.

## Local consumer changes (not deployed)

- Published public RPC and Admin settings RPC now accept the same explicit, viewer-bound identity adapter already used by local reads. The ranking RPC still owns rank, quantity, finality and reward-tier selection.
- Public and Admin bridges rebuild the source for the current token/account. A stale denial from the previous public adapter cannot invalidate the new owner. Existing Admin permission verification and draft continuity remain authoritative.
- `protected-identity-source.js` supports an explicit same-origin HTTPS endpoint and the existing loopback-only local route. It sends a bearer header with no cookies, cache or redirects; no token in an image URL. The server derives identities from the board, not client-supplied profile IDs.
- Protected images only use the canonical cycle/mode/user/asset PNG route; streaming is limited to 64 KiB, metadata to 256 KiB, with MIME/signature/length checks and cancellation. Session denials invalidate only the owning adapter.
- Default Production wiring remains without an identity source. No raw `profiles` or public avatar fallback was added. The existing opaque presentation remains when authority is unavailable.
- The real local Security preview now forwards its reviewed factory to the Admin bridge too.

Validation: 31/31 Node tests passed (published transport, identity projection, draft/session continuity). Scenarios cover both modes, rank > 50, exact large quantity strings, hidden/deleted decisions, foreign viewers, stale replies, token rotation, 401/403, image bounds and invalid paths. These are transport/model fixtures, not new evidence of Production Auth/RLS authorization. Focused ESLint and `git diff --check` passed. Vite build passed (3,245 modules). No frontend deployment or Security migration was performed in this turn.

## Exact remaining Security dependency

Read-only Production inspection found no `famo_identity` schema or `competition-private-avatars` bucket. Existing `profile-photos` is public. `get_profile_preview_by_profile_id` / `famo_private.profile_photo_viewer` can return that public URL, which does not implement the accepted private-media contract. A public URL is not made private by hiding it in a leaderboard component.

Before the new source can be enabled on Production:

1. Prepare an isolated identity migration against current Production definitions, using the reviewed local identity/private-storage contract. Preserve accepted Gift, Staff, VIP and reward authorities. Do not apply `20261013152847_competition_identity_rooms_local_package.sql` wholesale: it includes room changes and a Quality function change outside this consumer patch.
2. Provide a real restricted `famo_identity_login` host connection with verified TLS and the accepted member API entrypoint (`20261013155447_competition_member_connections.sql` / `member-boundary.mjs`). It must retain provider-verified sessions, ban/deletion and mutual-follow visibility checks. No service-role spoofing, client role override, or Admin identity bypass.
3. Add the hosted HTTP route `/api/competitions/identity/competitions/:cycle/leaderboards/:mode/identities` and `/competition-identity-media/:cycle/:mode/:user/:asset.png`. Adapt the reviewed `member-http.mjs` / `member-service.mjs` logic for an approved host; their existing loopback restrictions must not simply be deleted. Read media only after authorization, recheck before delivery, and preserve no-store headers and bounded responses.
4. Provision the dedicated private bucket and restricted object-store/cleanup service. The current local bucket SQL intentionally requires an empty disposable database and is not a Production migration. No existing profile media has been copied, converted or exposed by this work.
5. Preserve owner-controlled visibility and private-photo upload/versioning. Under the accepted contract, missing identity policy denies disclosure to other users. Existing profiles cannot be silently opted in or their public photos backfilled. The owner configuration/private upload surface needs to be deployed with the source before these users can appear by name/photo to others.
6. Re-run real hosted session, block/deletion, media replacement, withdrawal/retry and token-switch checks before explicitly supplying `identitySourceFactory` in the Production bridges.

This is the concrete dependency preventing live names/photos; the consumer patch does not pretend that the missing server authority exists. No permission or privacy changes are required for cancelling/starting the already-authorized trial.

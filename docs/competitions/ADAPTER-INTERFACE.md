# Competition UI adapter boundary

LOCAL presentation interface, 2026-10-06. This is not a new accepted Gift, Staff or grant authority contract. It defines the data the User/Admin components consume so an approved implementation can replace the unavailable adapter.

## Runtime selection

The application uses `unavailableCompetitionAdapter` through `CompetitionProvider`. It returns `available: false` for reads and rejects draft saves. There is no environment/query/localStorage switch to a mock in the application, and no Supabase import in the Competition feature.

The synthetic implementation lives under `tests/competitions/mock-adapter.mjs`, imported only by a separate development preview entry. That preview mounts real shared UI components, not the application Auth/Staff providers. It neither pretends to authenticate a user nor verifies Staff permission. It is a component preview, not an authentication test.

Replace the adapter instance when the authenticated principal or its approved authority context changes. Query state is scoped to the loader/adapter instance; results from an obsolete loader are ignored and not rendered for its replacement. Revalidate authorization on every real server command; a UI capability flag is only an affordance.

## Read methods

All read methods accept an optional `{signal}` and return a trusted UTC ISO `server_time` sample. Polling is bounded to 30 seconds while visible, stops on unmount, ignores stale responses, and resumes on visibility. Countdown adds monotonic elapsed time to this sample; browser wall-clock time cannot start/end/finalize a competition.

| Method | Read projection |
|---|---|
| `listCompetitions({signal})` | `{available, server_time, competitions}`; public discoverable cycles only, no drafts |
| `getCompetition(id,{signal})` | `{available, server_time, competition, reward_catalog}`; null competition means not found |
| `getLeaderboard(id,mode,{signal})` | `{available, server_time, mode, final, rows, my_entry}`; bounded rows and the authorized caller's own entry |
| `getDraftWorkspace({signal})` | `{available, server_time, can_edit_drafts, competitions, gift_pool, gift_catalog, reward_catalog}`; real access and field projection require approved Staff authority |

A cycle uses the accepted foundation fields: id, type, title, state, revision, start/end/timezone, featured Gift ID/snapshot, banner JSON, eligibility text and leaderboard display limit, plus a projection of its `reward_tiers`. `cancellation_reason` survives archive: archived cancelled cycles never announce winners.

A leaderboard row contains user_id, approved public display_name, rank and settled-unit score. It contains no raw Gift ledger, frontend event-derived score or unrestricted profile data. The future server implementation derives caller identity itself: the User UI passes no arbitrary user ID for `my_entry`. Honor existing profile visibility/deletion rules. Final markers follow the versioned rules below. Historical unversioned cycles require both a final response and settled/archived uncancelled state.

Reward catalog presentation resolves item ID plus pinned revision into approved names/artwork. It does not create cosmetic ownership. Missing artwork renders a labelled type placeholder. VIP/Coins display comes from the configured package, never a new grant.

## Draft save aggregate

`saveDraft(draft,{expectedRevision,expectedPool}) => {draft}`

This is an interface for UI preparation, not a proposed permission bypass. The real implementation must route through approved Staff authority and validate the complete aggregate server-side, then atomically save permitted changes or reject conflicts.

The aggregate maps to existing foundation objects: cycle fields, reward_tiers, and the series gift_pool. The UI's `gift_override_id` is a command hint for the existing override/featured-Gift selection, not a new database column. The durable result is the cycle's featured_gift_id and Gift snapshot. Clearing a new override leaves the selected draft Gift unchanged; automatic pool rotation belongs to cycle creation in the existing local core. No new schema is required by these forms.

`expectedRevision` guards the cycle revision; `expectedPool` carries the pool the editor loaded so an approved adapter can reject stale pool edits under the existing series lock. It is not a new series revision column.

Client checks improve form feedback but grant no authority. Empty reward packages are permitted in a draft. Positive configured values, rank ranges and existing catalog identity/revision must be independently checked at the server boundary. Admin preview uses the currently edited draft and marks unsaved changes.

The local mock stores synthetic edits in page memory only; reload resets them. It supports revision/pool conflict feedback and immutable historical Gift snapshots as UI scenarios. Those tests do not prove real database atomicity, Staff authorization, authenticated profile privacy or successful economic idempotency.

## Deliberately absent methods

No publish, schedule, grant, retry-settlement, cancel-compensation, VIP activation or wallet mutation method exists in this UI adapter. No corresponding fake action is exposed. Lifecycle views and final result examples are read-only synthetic records.

External gates remain:

1. Target-environment approval and authorized host integration for the locally verified Gift acceptance-v1 candidate. It deliberately differs from the historical strict settled_at/no-drain contract; see the versioned rules below.
2. Approved Competition Staff permission integration.
3. Approved server-side reward execution with atomic mutation and durable receipt.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

## October 12 local continuation

User and Admin now share the same read-only leaderboard component. No adapter method or authority contract was added. A mismatched response mode is rejected; failed refreshes keep the last successful response with explicit stale feedback. The displayed update time is the returned server_time sample, not a client settlement clock. A settled/archived lifecycle alone cannot turn a non-final response into winners.

Admin editor state unmounts when its loader/adapter workspace changes or becomes unavailable. A completed save from an obsolete editor is ignored, and cycle/new-draft navigation is disabled during a save. This is client state isolation only; the future approved adapter must still authorize every read/write and provide server-side transaction/concurrency guarantees. Dataset replacement in the test harness is not an authentication or permission test.

See [continuation evidence](CONTINUATION-2026-10-12.md).

## Internal repository continuation

As of the [October 12 backend checkpoint](BACKEND-LOCAL-CHECKPOINT-2026-10-12.md), the existing foundation has a locally tested internal PostgreSQL repository under `server/competitions`. It implements atomic editing of an existing draft aggregate, weekly draft creation via the existing core, private workspace reads and raw ranking reads. It changes no schema or authority contract.

It is not installed into `CompetitionProvider`: the browser adapter and the in-memory preview are unchanged. It returns no Staff capability decision. The future approved host must authorize requests, validate catalog references, derive caller identity and apply public profile projection. New draft creation requires the existing weekly anchor; translating form state into that server command remains part of the host adapter. No HTTP endpoint, publish/grant action or real settlement was added.

## Acceptance-v1 presentation — 2026-10-12

The [Gift/Security local integration checkpoint](GIFT-ACCEPTANCE-V1-LOCAL-CHECKPOINT-2026-10-12.md) is the current **local** contract decision. It uses `gift_acceptance_v1`, not a renamed `settled_at`. Pre-end acceptance can qualify after a later successful COMMIT; finalization waits for acceptance holders. Historical strict-contract reports remain evidence for that earlier contract, not proof that the alternative satisfies it.

An approved host must project `contract_version: "gift_acceptance_v1"` on every accepted cycle in Hub, detail and Admin workspace. Project the same read-only series policy on the workspace for new-draft rule previews. This is read-model metadata from the registered acceptance window/series policy, not a new cycle column or a client-selectable rule. The server must disregard/reject client attempts to choose or change the contract.

The v1 board retains the core read interface and additionally supplies the existing candidate fields `contract_version`, `state`, `final`, `closed_at`, `rewards_granted: false`. A matching v1 board with `final: true` and a valid closure timestamp may be final while its cycle remains `settlement_pending`. Both boards are frozen atomically by the candidate; neither presentation component freezes them. Winner markers mean final placement, never reward delivery.

The shared User/Admin component rejects unsupported/mismatched contracts, wrong modes, inconsistent closure data and unsupported v1 grant claims. A lifecycle/board state mismatch waits for a matching read. Active/draft/scheduled/cancelled cycles never get final winner markers. A failed refresh may retain the last valid board with explicit stale feedback; switching mode or adapter cannot reuse the old board.

Cycles without a contract version keep the historical strict settlement rules and settled/archived final-marker behavior. Unknown versions show unavailable scoring rules and no final rankings. The UI does no timestamp eligibility calculation; `Date.parse` is used only for display/integrity checks, not microsecond cutoff authority.

New synthetic scenarios are isolated in `tests/competitions/acceptance-preview-adapter.mjs`, selectable only in the dev-only test entry with `?contract=acceptance-v1`. No app adapter, Auth provider, public endpoint, schema, Staff permission, Gift function or grant adapter is connected or changed here.

The local authenticated read checkpoint now supplies request authorization, a same-statement cycle/tier/board snapshot, server-derived own rank, and lossless integer/timestamp transport. Approved public-profile projection and a target-authorized host remain external gates. The internal loopback candidate's `viewerId` parameter is never exposed as client-selected identity.

## Authenticated published reads — local candidate, 2026-10-12

The HTTP host opts in with `enablePublishedReads: true`; the default is false. The separate test entry supplies an explicit same-origin loopback endpoint to `CompetitionReadSession`. The deployed App still uses the unavailable adapter and has no URL/environment/localStorage switch.

Read routes under `/__competition_local/api`:

- GET `/competitions`: up to 200 latest registered v1 non-draft cycles in the configured series, with an explicit truncation flag.
- GET `/competitions/:id`: allowlisted cycle plus empty reward catalog; absent, draft and out-of-series cycles return null.
- GET `/competitions/:id/leaderboards/sender|receiver`: bounded ranking plus the verified caller's own entry, which may be outside the visible rows. Draft, cancelled and out-of-series boards return 404.

All require a real verified local session. The existing session bridge checks ownership, expiry and active refresh family at transaction entry and again before COMMIT. Reads additionally reject missing profiles, profile blocks, Auth bans and active user bans. These are candidate host read restrictions, not newly granted Staff permissions. No anonymous contract or target deployment authority is implied.

Each data projection is one SQL statement under READ COMMITTED in a read-only transaction. Its cycle, tiers, board, closure evidence and server time share a PostgreSQL snapshot; the final session recheck can observe a logout committed during that read. This is not a claim of serialized revocation through response delivery. The UI uses the board's matching cycle snapshot when lifecycle changes between separate detail and board requests.

Rank, score and featured Gift ID are decimal strings. PostgreSQL serializes acceptance/closure timestamps directly into JSON, retaining microseconds. The UI formats score strings with BigInt and never decides cutoff eligibility. Participant names and avatars are deliberately absent; existing anonymous competitor placeholders remain until a profile visibility/deletion contract is approved. No raw Gift source IDs, XIDs, wallet fields, private catalog fields, email or Staff fields enter the read DTO.

On token/account/endpoint changes, prior queries detach immediately. A 401/403 clears the read adapter and personal ranking; a network failure can retain the last valid board with a stale notice. No cache survives account switching. Reads never publish, freeze, grant rewards or call the VIP adapter.

Validation and exact provenance: [published read checkpoint](PUBLISHED-READS-LOCAL-CHECKPOINT-2026-10-12.md).

# Phase B — Cloud verification gate (2026-09-16)

Result: PASSED for the approved backend Cloud scope. Phase B Frontend was NOT deployed. Android/PWA acceptance is NOT claimed. No Gifts, new creator tools, financial changes, LiveKit credential changes or webhook-authentication changes.

## Deployed backend

- Approved local migration: `supabase/migrations/20260916175316_broadcast_social_stage_foundation.sql`, including the explicitly approved QA gate.
- Supabase applied version: `20260916191045`, name `broadcast_social_stage_foundation`. This is the same migration content; MCP assigned the remote timestamp. Do not reapply the local filename with an unscoped `db push`. Release manifest records the content hash and version mapping.
- `famo-live`: v3, JWT verification remains enabled.
- `famo-live-events`: v6, existing signed webhook / worker-secret authentication unchanged.
- Downloaded deployed files confirm identical `core.mjs` and `runtime.ts` in both bundles, matching the tested local files. Webhook entrypoint content is unchanged. The actions bundle now also retains the RPC error code for diagnostics, as the events bundle already did; no configuration values changed.
- Before cutover: creation disabled, zero open broadcasts, zero pending cleanup. No real session was interrupted.

## QA isolation

`phase_b_qa_enabled` defaults false. `qa_test` is a server-owned Broadcast marker, not client input. The private, RLS-protected `broadcast_qa_accounts` table has expiring memberships and no client/service-role direct grants. Only privileged fixture provisioning populated it. It grants no Host, Moderator, Guest, Joined or private-session access.

Non-allowlisted users were denied direct ID reads, Join, Chat, Guest requests, role changes and Realtime signal rows, and could not discover public QA broadcasts. An ordinary authenticated caller could not impersonate another actor through the trusted gateway. A QA account without Private access was still denied. Moderator authority did not carry between broadcasts. Non-QA broadcasts retain Core actions; Phase B actions fail closed on them.

Only isolated QA broadcasts were provisioned server-side while normal creation stayed disabled. There is no public QA creation bypass or privileged test endpoint.

## Actual Cloud results

Three successful runs: 33 + 12 + 11 checks, 46 distinct assertions (56 including repeated setup/isolation checks).

| Area | Evidence |
| --- | --- |
| Preview | Real Host audio subscribed; actual synthetic video frames decoded through Cloud. SFU rejected Preview microphone publication. Chat, Guest requests and protected moderation/stage actions denied. |
| Joined / counts | Explicit Join enables Chat. Duplicate Join plus reconnect and simultaneous Join/replacement-connection each retained one observed account, with disjoint Watching/Joined counts. |
| Chat | Actual Supabase Realtime invalidation received; duplicate concurrent request produced one message; reconnect recovered missed history; Chat continued during Host recovery. |
| Guest | Host/Moderator accept, decline/re-request, authorized publish, removal and fresh Viewer access verified. Viewer-supplied role/grant fields did not mint a publisher. |
| Moderator | Chat mute/unmute/delete, Kick, explicit Ban, Guest acceptance/removal and microphone permission restrictions worked. End, Moderator assignment, access changes and Stage operations were rejected. |
| Microphone | Forced mute revoked a still-valid old token. Fresh Guest permission allowed CAMERA only; actual SFU microphone publication failed. Restoring permission did not start capture; explicit Guest publication succeeded. Concurrent publish/mute also left the mic blocked and old token rejected. |
| Stage / recovery | Connected Host delegated Stage. Host disconnect racing delegation cleared it. A delegated Moderator remained Guest with Moderator flag, not Host, and accepted a publishing Guest during grace. Host recovered the same Broadcast/owner without restoring delegation. |
| Timeout | Real 90-second recovery deadline expired; database-only observation confirmed autonomous termination and Cron cleanup, without ownership transfer or manual clock edits. |
| Revocation | Still-valid publisher credentials failed to reconnect after mic restriction and after Guest removal. Removal preserved fresh Viewer access; Ban independently denied access. |
| Concurrency | Preview-to-Joined/reconnect, duplicate Chat, Guest accept/remove, microphone publish/mute, and Host disconnect/Stage delegation were exercised against Cloud. |
| Visibility | Public QA hidden from outsider; Unlisted absent from Discover but accessible to permitted QA via direct ID; Private still required explicit access. |

Main Stage visual fallback/Guest tile rendering was reviewed locally earlier. Cloud verifies the authoritative role/stage state; this is not an Android UI result. Host disconnect is detected through provider observation/webhook delivery, not a zero-latency guarantee.

The first run stopped on a test-only JWT representation assertion: LiveKit SDK serializes source enum `1` as `"camera"`. Local SDK reproduction confirmed that mismatch. No Production permission or implementation changed; the assertion was corrected and the complete run repeated successfully. Its QA resources were cleaned before retrying.

## Regression boundary

- 50 local JS Broadcast/Podcast/invitation regressions passed; 14 local database scenario groups passed with the QA gate.
- Actual Cloud authenticated login, Creator enrollment, protected gateway rejection, media/recovery/end and Realtime were exercised.
- Nine non-Live Edge Functions retained their pre-cutover versions and bundle hashes, including creator-collaboration, family-meeting, livekit-token and Phase A tools.
- No full real-account Rooms/Family/economy UI acceptance is claimed. No financial transaction was manufactured for these tests. No frontend build was deployed.

## Final safety state (verified from Production)

- `creation_enabled=false`.
- `phase_b_qa_enabled=false`; QA allowlist: **0**.
- Open broadcasts: **0**; pending cleanup: **0**.
- Connected QA presence: **0**; admitted QA members: **0**; active QA Moderators: **0**; pending QA Guest requests: **0**.
- All temporary QA profiles blocked; no usable QA account remains enabled in the gate.
- **90** social audit records retained, together with ended QA history and required references. No historical data was deleted to conceal a failure.
- Cron remains scheduled every 10 seconds. Its existing `broadcast_tick()` intentionally skips Edge calls when creation is disabled and no sessions/jobs remain; an old idle heartbeat is expected in this final state. During QA the real requests returned 200 and cleanup was acknowledged from successful provider operations.
- Test harnesses are local tools only, contain no stored tokens/secrets, and are no longer running. No new test endpoint was deployed.

## Evidence and recovery

Successful evidence directories:

- `.vercel/broadcast-social-cloud-1789586268620`
- `.vercel/broadcast-social-cloud-1789586517544`
- `.vercel/broadcast-social-cloud-1789586711218`

Release hash/version manifest and pre-cutover function sources are under `.vercel/broadcast-social-review/`. These local artifacts are not frontend assets.

Keep creation and QA disabled until Test Frontend approval. For rollback: keep creation disabled, end all sessions and drain revocations with the Phase B worker first; only then use `supabase/rollbacks/broadcast-social-stage.sql` and the saved Core bundles. Preserve QA isolation/history; never restore unsafe grants or old publishing credentials.

PHASE B CLOUD GATE: **PASSED**.

Known backend security blocker before a controlled Phase B Test Frontend: **NO**. Test access still requires explicitly enabling the QA gate for approved accounts and explicitly marked QA broadcasts; no general Phase B activation is authorized. Real Android/PWA UX, including the temporary Guest disconnect on microphone restriction, remains for the user's device review.

STOP: no Frontend deployment, no commit, no Gifts or additional Live phase.

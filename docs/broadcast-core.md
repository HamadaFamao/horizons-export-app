# Famo Live — Broadcast Core

## Scope and implementation plan

Local implementation only until the readiness report is reviewed. Sharing is closed; Phase A protections remain unchanged. No Production migration/deployment, load test, recording, gifts, Guests or Broadcast Core successor phase is authorized by this work.

Reuse the existing `famo_private.creator_profiles`, Creator enrollment, block helper and Quality Gate. Keep Broadcast records separate from Podcast/Family/Voice Rooms. Add a service-only gateway, a separate authenticated Edge entry, signed LiveKit webhook, and autonomous Cron reconciliation. Browser-supplied roles/counts/status are never authoritative.

New private RLS tables: broadcasts, broadcast_access, broadcast_members, broadcast_presence, broadcast_media_jobs, broadcast_config. New service-only RPCs: broadcast_gateway and broadcast_worker_gateway. No existing table/index/constraint changes. An additional scheduler migration uses pg_cron + pg_net and a Vault-held worker credential; no secrets in migrations. Creation disabled by default until deployment prerequisites pass.

States: preparing -> live -> reconnecting -> live/ended. Start requires an explicit host request plus LiveKit-confirmed host media. Unexpected host absence starts one 90-second deadline. Admission rejects recovery at/after that deadline; Cron expires without an open browser. Jobs revoke all issued identities and delete the media room; failures remain pending for retry. State never resurrects.

Viewer identity is per account/broadcast, separate from future guest role; LiveKit's duplicate-identity replacement and authoritative roster snapshots deduplicate viewers. Count/peak/unique reflect server-observed active media connections, never page loads. Reconciliation includes signed-webhook triggers and a periodic worker to repair missed events. Snapshot leases prevent out-of-order writes. Counts are sampled, with timestamp/freshness exposed.

Public: authenticated live directory and admission. Private: explicit host-managed viewer allowlist using the existing user picker (not a new invitation system). Unlisted: absent from directory; authenticated UUID direct route grants Viewer only. Recheck block/access on token issue and reconciliation. Reserved Guest role has no admission/publishing implementation.

Frontend: `/live` authenticated test directory/recovery, `/live/:broadcastId` workspace. Creator Studio Live links to this entry. Separate API, state hook, media controller/hook, and video component. No Home button. Camera/microphone remain off until explicit user action. Reuse LiveKit client patterns without editing existing transport hooks.

## Risks and verification gates

- Existing `livekit-token` validates UUID Voice Room access; its non-UUID room namespace cannot authorize `famo-live-*`. Podcast/Family derive their own room prefixes. Verify these contracts remain unchanged.
- Token revocation requires the existing LiveKit Cloud setup; do not silently fall back to self-hosted semantics. End must revoke identities, including already-disconnected users, before reporting media cleanup complete. Short token lifetime alone is insufficient.
- Webhook delivery is not guaranteed: periodic server reconciliation is mandatory, independent of browser polling. Cron/worker/Vault configuration is a deployment prerequisite, not a UI workaround.
- 90 seconds begins when trusted LiveKit observation detects host absence. Network detection has provider latency. Admission deadline is strict; cleanup scheduling has bounded normal tick latency, and provider outages are reported instead of fabricated success.
- No capacity claim for 100 viewers until an approved load test. Capture reconciliation freshness, counts, job attempts/errors and connection state for later measurement.
- Physical Android/PWA camera, autoplay, switching and network recovery remain user acceptance; desktop/fake media are not substitutes.

## Verification / deployment readiness

**2026-09-16: locally implemented, awaiting deployment review.** No Production migration, Edge deployment, frontend deployment or commit was performed. Real-device acceptance is NOT complete.

The frontend was built from the last approved Sharing release snapshot, with only the ten files listed in `.vercel/broadcast-core-review/scope.json` added/patched. This avoids shipping unrelated existing working-tree changes. Build output is `.vercel/broadcast-core-review/build`. New frontend source files match the built snapshot byte-for-byte. The two existing files (`App.jsx`, `CreatorStudioPage.jsx`) have only the Broadcast imports/routes and Live entry added to that baseline. Do not deploy the entire dirty checkout.

### Changes and authorization

| Object | Purpose / access |
| --- | --- |
| `famo_private.broadcast_config` | Operator creation switch and worker/webhook health. Browser cannot write. |
| `broadcasts` | Lifecycle, stable host identity, idempotent create key, recovery deadline, observed counters and future optional metadata. |
| `broadcast_access` | Private viewer allowlist; host-authorized mutations through Edge only. |
| `broadcast_members` | Server-derived Host/Viewer and immutable media identity per admission; Guest reserved but not issuable. |
| `broadcast_presence` | One observed viewer per account/broadcast, preserving first/last observation. |
| `broadcast_media_jobs` | Durable revocation/deletion retries. History remains after completion. |

All six tables have RLS enabled and no browser policies/grants. Only the trusted service can reach them. No existing RLS policy, trigger, financial RPC, room index, Podcast or Family lifecycle is changed.

New explicit indexes: `broadcast_one_open_host`, `broadcast_public_live`, `broadcast_work_due`, `broadcast_one_end_job`, `broadcast_pending_jobs`, plus table primary/unique constraint indexes. All are on new tables; no existing index rebuild.

Private functions: `broadcast_allowed`, `broadcast_end`, `broadcast_expire`, `broadcast_state`, `broadcast_api`, `broadcast_worker`, and scheduler `broadcast_tick`. The API and worker are service-only `SECURITY DEFINER` functions with empty search path. Public `broadcast_gateway` and `broadcast_worker_gateway` are invoker wrappers with PUBLIC/anon/authenticated execution revoked. Existing Creator/quality/block helpers remain unmodified; do not grant the service new rights to shared Creator tables just to make an invoker function work.

`famo-live` validates the bearer token with Supabase Auth, rejects anonymous accounts, derives the actor from the verified JWT and allowlists request fields/actions. It never accepts client roles, room identities, counts or state. Host enrollment is checked on creation and token issuance; trusted reconciliation ends a broadcast if its host is blocked or no longer a Creator. Viewers receive subscribe-only grants; camera/microphone/data/metadata publishing are denied. Host sources are camera/microphone only, never screen sharing. Keys/service credentials stay in Edge secrets.

`famo-live-events` accepts only a verified raw-body LiveKit signature or the separate server worker secret. Webhook events trigger a fresh provider roster query; an event's claimed count/status is not itself trusted. Failed provider observations preserve the last count; cleanup failures remain queued. Reconciliation leases and a three-second observation coalescing window protect against duplicate/out-of-order polling; signed events and explicit Start can request a fresh observation. No browser can invoke that worker path.

### Local evidence

| Check | Final result | Boundary |
| --- | --- | --- |
| Production-style isolated Vite/PWA build | PASS | No deployment. Existing large-bundle warning remains. |
| Isolated frontend ESLint | 0 errors / 105 existing warnings across 434 files | New Broadcast files have no warnings. |
| New backend/test JavaScript lint | PASS | Node-aware scoped lint config. |
| Both Edge entrypoints Deno type check | PASS | Pinned SDK imports; no remote invocation. |
| Unit/regression | 97 passed / 0 failed | Broadcast, API auth, media, Podcast, Family, Sharing and existing Rooms token contract. |
| Broadcast SQL/security | 21 scenarios passed | PGlite with existing Creator Collaboration foundation and private service gateway permissions. |
| Existing Collaboration SQL regression | 12 scenarios passed | Local fixture only; no live accounts. |
| Native PostgreSQL concurrency/scheduler/rollback | 8 passed | Separate loopback PostgreSQL, concurrent create/End/Join/expiry, repeated safe rollback. Scheduler HTTP and registration are inert adapters, NOT real pg_net delivery. |
| LiveKit SFU integration | 6 passed | Real local WebRTC host/viewer, synthetic audio, denied viewer publish, same-room host return, DeleteRoom disconnect, actual SDK signed/tampered webhook checks. |
| Browser UI fixture | PASS at 320px, 390px, 1280px | Actual pages with simulated Auth/API/media. No horizontal overflow; device buttons, Go Live gate, End confirmation and summary reviewed. Not a real-account E2E or Android test. |

Local SFU denial evidence includes its `no permission to publish track` log and zero viewer tracks. The Node SDK reports the forbidden publication as a timeout; the application never offers that operation to a viewer. This is not treated as a successful publish. Local reconnect test creates a new SDK Room object for the same room/identity, matching the frontend recovery path.

Evidence logs are under `.vercel/broadcast-*.log`, `.vercel/broadcast-sfu-results.json`, `.vercel/broadcast-native-results.json`, and `.vercel/broadcast-core-review/`. These are local artifacts, not release assets.

### Deployment order — NOT executed

1. Review/apply only `20260916053051_broadcast_core_foundation.sql`. Creation starts disabled. Do not bulk-push unrelated pending migrations from this checkout.
2. Deploy `famo-live` with JWT verification enabled; deploy `famo-live-events` with gateway JWT verification disabled **only for this signed-webhook endpoint**. Its own signature/worker-secret checks remain mandatory. Keep existing `livekit-token`, Podcast and Family functions unchanged.
3. Reuse existing `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_URL` secrets. The implementation explicitly requires the existing LiveKit Cloud deployment for revocation semantics. Generate `LIVE_BROADCAST_WORKER_SECRET` server-side; store the same value in Vault `broadcast_worker_secret`. Vault `broadcast_worker_url` is `https://wymywyrdahtahkfxxkkt.supabase.co/functions/v1/famo-live-events`. Never put secrets into SQL files, git, frontend variables or logs.
4. Add the new signed webhook URL to LiveKit without replacing existing webhook destinations. Verify a genuine Cloud-signed callback reaches it. A controlled provider test room can verify callback delivery before enabling user creation; do not fabricate production viewer metrics or broadcast rows.
5. Apply only `20260916053053_broadcast_core_scheduler.sql`. It adds pg_net if absent, keeps existing pg_cron, and adds one ten-second cron job. Verify Vault access, cron execution and real HTTP results. Run a trusted worker health probe before enabling creation. The normal periodic ping remains active while enabled, including when no broadcasts are open.
6. Verify service gateway access, ordinary-user denial, wrong-signature/worker-secret denial, healthy cleanup, and **LiveKit Cloud revocation for both connected and disconnected identities / refreshed tokens**. Verify End/late-token rejection and the full browser-independent 90-second deadline. These Cloud/cron round trips have not been performed locally.
7. Enable creation only after those gates pass: `update famo_private.broadcast_config set creation_enabled=true where singleton;`. Deploy the reviewed isolated frontend and verify a Reload loads the new assets. No Home changes.
8. Execute the two-account Android/Installed-PWA checklist below before closing Broadcast Core. If revocation, private access or autonomous cleanup fails, leave creation disabled and forward-fix; do not weaken grants.

No storage bucket, payment configuration, wallet migration or content upload is required. Future cover/category/language/country fields are reserved nullable metadata; this phase does not infer or expose new profile fields.

### Real-device acceptance after approved deployment

1. Device A: open Creator Studio → Live, create Public broadcast, connect. Camera/mic must remain off until enabled. Test denied permission, then allow; camera On/Off, mic On/Off and front/back switch. Press Go Live; it must become Live only after server media confirmation.
2. Device B: signed-in viewer opens `/live` or authorized direct link, joins, receives host video/audio. If autoplay is blocked, Enable sound must work. No camera/mic capture prompt or publisher controls. Check actual grant through the security probe, not UI alone.
3. Leave/rejoin B and open a second tab with the same viewer account: count must represent one connected account, not tabs/reconnect events. Allow reconciliation latency. A missed transient visit is not promised to be counted; metrics are explicitly observed/sample-based.
4. Interrupt A's Wi-Fi; check Reconnecting, audience message, and return within 90 seconds to the SAME broadcast. Exercise Android Back, route return and background/foreground. Camera/mic re-enabling after a fresh connection remains an explicit user action.
5. Repeat but exceed the grace period, with both browsers closed if possible. Cron must end the broadcast without browser activity. Old credentials cannot restore it; ended summary remains accessible and cleanup jobs finish.
6. End explicitly with confirmation; B sees ended state and media stops. Check duration/start/end/observed peak/unique. Retry End without duplicate jobs or lost history.
7. Private: B's copied link is denied until A authorizes B; revoke while connected and verify media removal. Existing block restrictions must apply. Unlisted: valid authenticated link works but directory excludes it. Anonymous access is denied in all modes.
8. Disable creation: new broadcast creation is unavailable, existing recovery and End still work. Verify existing Podcast/Family/Voice Room entry, existing Sharing and authentication before enabling broadly.

### Kill switch / safe recovery

Creation-only switch: `update famo_private.broadcast_config set creation_enabled=false where singleton;`. It does not discard/recreate active broadcasts, interrupt recovery or weaken security. New creations also fail closed if worker health is stale.

Full operational rollback is `supabase/rollbacks/broadcast-core.sql`: disable creation and atomically end open broadcasts, preserving all records and queuing media cleanup. Keep the Edge worker, secrets and cron running until every pending cleanup job has succeeded and provider rooms are absent. Only then remove the entry/revert the isolated frontend and optionally unschedule `famo-broadcast-core`. Retain tables/history for investigation; no destructive DOWN and no restoration of old unsafe permissions. In a provider outage, report pending cleanup and keep retrying rather than declaring rollback complete.

### Known limits / readiness verdict

- Local implementation and the listed checks are complete. Production is unchanged. Commit/deployment require review.
- Cloud token revocation (including LiveKit refreshed tokens) and actual Cron → pg_net → Edge → LiveKit round trips remain deployment security gates, not locally proven facts.
- Real Android/PWA camera/video/audio, permission, camera-switching, background and network acceptance remains required. Local WebRTC synthetic audio and responsive fixtures are not substitutes.
- Counts are deduplicated observed active connections. Browser state normally polls every five seconds; server repair ticks every ten seconds, with provider/network latency. Peak/unique may miss visits entirely between observations; they are not billed/audited analytics. Duration is lifecycle elapsed time including grace, not recorded media duration.
- The 100-viewer target is NOT load-tested or claimed. Before scaling, measure SFU bitrate/CPU, Edge request rate/latency, worker duration/freshness, DB lock latency and cleanup backlog. Concurrent broadcast fleet limits also need measurement.
- No new guests, recording, replay, Gifts, PK, recommendations, Creator Tools or next Live phase is included.

Provider contract reference: [LiveKit participant removal and explicit revocation cutoff](https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/#remove-participant). The explicit cutoff is intentional: default removal has a token-time buffer. This reference explains the design; it is not evidence that Cloud deployment verification has run.

The temporary loopback SFU and Broadcast-only PostgreSQL server were stopped after testing; database files/logs remain available. The local visual fixture on port 31567 uses simulated data only. It cannot validate a real broadcast or physical-device media permissions.

## Cloud verification attempt — 2026-09-16

The user approved real Cloud verification followed by conditional activation/deployment. Automatic approval review rejected the initial Foundation migration: it interpreted that authorization as requiring Cloud revocation and Cron→Edge evidence before persistent Production schema/RPC changes. No alternative execution path was used.

Read-only checks after rejection confirmed `famo_private.broadcast_config` and `public.broadcast_gateway(uuid,text,jsonb)` are absent. Neither `famo-live` nor `famo-live-events` is deployed. No Cloud test ran, no feature gate was activated, and no release commit/deployment was created. This is an authorization/preparation blocker, not a failed Cloud security test.

Required clarification: explicitly permit installing the two reviewed additive migrations, the two Edge functions and their Vault/Cron/webhook configuration with `creation_enabled=false`, solely to run the actual Cloud verification. Frontend deployment and creation activation remain conditional on successful security gates. Existing functions/grants must remain unchanged; their preflight definition/ACL aggregate hash is `8ed273d4117bf14e6478ce1b1368fca5` (public/famo_private functions excluding broadcast-prefixed functions).

## Infrastructure Verification Deployment — stopped gate, 2026-09-16

The subsequent explicit infrastructure-only approval superseded the previous preparation blocker. The approved backend was installed with creation disabled throughout; no frontend deployment or activation occurred.

| Installed object | Production state |
| --- | --- |
| Foundation migration | `20260916070447_broadcast_core_foundation` (same reviewed SQL as local `20260916053051`) |
| Scheduler migration | `20260916071356_broadcast_core_scheduler` (same reviewed SQL as local `20260916053053`) |
| `famo-live` | version 2, gateway JWT verification enabled |
| `famo-live-events` | version 2, custom worker/signature authentication; gateway JWT verification disabled as designed |
| Vault | `broadcast_worker_secret`, `broadcast_worker_url` installed; values never recorded in this document |
| Cron | `famo-broadcast-core`, every 10 seconds |
| Feature gate | **`creation_enabled=false`** |
| LiveKit webhook | Not configured: Cloud dashboard requires account sign-in. No existing callbacks changed. |

### Actual Cloud result: STOPPED / NOT PASSED

Four prerequisite checks passed: disabled creation before test; existing Creator enrollment; ordinary Creator create rejected with `broadcast_disabled`; ordinary client denied access to the trusted-actor RPC.

Actual Cron executions succeeded, and pg_net reached the deployed Edge function. However, four recorded HTTP responses (2026-09-16 07:21:40–07:22:10 UTC) were **503**, body `{"error":"broadcast_event_failed"}`. `worker_seen_at` remained null. The script stopped at this gate; it did not continue to token issuance/media/revocation, visibility or recovery tests. Successful Cron SQL execution is **not** accepted as successful Cron→Edge reconciliation.

Read-only diagnosis after stopping: the existing service-only worker RPC returned HTTP 200 for `heartbeat`; a deliberately invalid worker credential was rejected with HTTP 401 by the Edge endpoint. The precise exception behind the worker's 503 is not yet established: the deployed catch currently emits only the generic `broadcast_event_retry` log. Do not attribute this to token revocation, private authorization, or a particular provider error without evidence.

Next repair plan, awaiting review: obtain the relevant Edge execution logs; if insufficient, add sanitized internal stage/error diagnostics (never credentials), isolate whether failure occurs in credential handling, worker RPC, reconciliation or health acknowledgement, fix the identified defect without widening grants, then repeat the real Cron→Edge gate. Only afterward resume the remaining Cloud token/termination/visibility/recovery and authenticated webhook/dedup checks. Creation remains disabled throughout. Dashboard sign-in is still needed for the genuine LiveKit callback setup.

### Cleanup / compatibility evidence

- QA run `1e80efba-da74-47e7-94e2-94c868d0a4f2` used two new controlled accounts and one operator-created unlisted infrastructure fixture, never the ordinary creation route. No public create bypass or test RPC was added.
- Fixture `11cd809c-ec16-49c0-b465-3b55d64531c3` ended as `host_ended`. Its media cleanup job completed; no open broadcasts and no pending cleanup remain. No media participant had been connected before the stop. History was preserved and QA accounts blocked after the run.
- `creation_enabled=false`, `worker_seen_at=null`, `webhook_seen_at=null` verified afterward. With no active/queued work and creation disabled, cron returns without calling the Edge worker.
- Existing public/famo_private function definitions and ACL aggregate hash remains exactly `8ed273d4117bf14e6478ce1b1368fca5`.
- Existing Edge source hashes for `livekit-token`, `family-meeting`, `creator-collaboration` and `admin-account-migration` are unchanged. Their version numbers incremented when the approved project-wide secret was installed; this does not represent source changes.
- This is source/authorization compatibility evidence plus successful Creator enrollment, **not** a claim that every existing product flow was re-tested on real devices.
- No frontend release, final commit, Android acceptance, 100-viewer test, feature activation or next Live phase occurred.

Local evidence: `.vercel/broadcast-cloud-run.log`, `.vercel/broadcast-cloud/failure.json`, `.vercel/broadcast-cloud/fixtures.json`. The local temporary worker-secret file was removed after setup/testing; the operational secret remains in Edge secrets and Vault.

## Worker 503 repair and partial Cloud gate — 2026-09-16

Current verdict: **NOT READY FOR FRONTEND DEPLOYMENT. Creation remains disabled.**

### Confirmed root cause and narrow repair

The actual service-role PostgREST request to `broadcast_worker_gateway('healthy',{})` returned HTTP 400, SQLSTATE `21000`, `UPDATE requires a WHERE clause`. `heartbeat` and `jobs` returned 200. A direct authenticated worker invocation returned the original HTTP 503. A raw SQL call succeeded, demonstrating why SQL-only rehearsal missed the PostgREST safe-update request context. Cron had reached the Edge; neither Vault resolution nor invalid worker-secret acceptance was the cause.

`famo_private.broadcast_worker` updated the singleton config row without a WHERE clause in both `healthy` and `webhook`. The repair adds `where singleton=true` to those two statements only. No grant, RLS, authentication, lifecycle, product rule or Phase A function was changed.

- Local migration: `20260916074038_broadcast_worker_singleton_updates.sql`.
- Applied Production migration: `20260916074320_broadcast_worker_singleton_updates`.
- `famo-live-events` redeployed with structured diagnostics: generated request correlation ID, stage and allowlisted error code only. No request bodies, credentials, tokens or personal fields are logged. Runtime preserves Postgres error code for the internal logger.
- Direct Edge after repair: HTTP 200, `{checked:0,failed:0,pending:0}`; actual worker health persisted successfully.
- Actual Cron responses subsequently returned `{checked:1,failed:0,pending:0}` during isolated QA sessions, followed by zero pending work. Worker timestamp advanced independently of direct invocation. This verifies execution, not HTTP status alone.

### Actual LiveKit Cloud evidence

Cloud media origin returned by the deployed Edge: `wss://famoapp-5d96xq43.livekit.cloud`.

Run `8123af74-3a8c-4437-8491-d13673e117ed`: **17 checks passed**, including disabled creation, denied browser gateway, existing Creator enrollment, actual Cron execution, Host synthetic audio publishing, Viewer subscription, forged-role rejection, actual Viewer publish rejection, observed viewer count, disconnect creating a 90-second recovery window, recovery of the same broadcast identity, and rejection of unexpired Host/Viewer tokens after End. End also rejects fresh join credentials.

Evidence: `.vercel/broadcast-cloud-1789544985094/` (`results.json`, `fixtures.json`, `media-origin.json`). The original results note was inherited from the earlier harness; the recorded passing checks establish recovery completion. The harness note is now corrected for future runs. Prior post-fix run `.vercel/broadcast-cloud-1789544740423/` passed 15 checks before recovery was added.

The QA fixture was **Unlisted**, not a public broadcast. No normal creation bypass or test RPC was introduced. All QA broadcasts ended; final query: `creation_enabled=false`, `worker_seen_at=2026-09-16 07:52:09.897331+00`, `webhook_seen_at=null`, zero open broadcasts and zero pending cleanup. QA accounts were blocked, not deleted. No money or personal media was used.

These checks prove same-ID recovery within the window, not an Android background/reconnection test. Full Cloud Private allow/revoke and Public visibility matrix, genuine webhook delivery/deduplication and recovery timeout via Cloud cleanup still need completion before final gate approval. No 100-viewer load test was performed.

### Webhook blocker and exact operator step

The logged-in dashboard shows project `SinglesDate Voice` (`p_1aahsscg2rq`) with URL `singlesdate-voice-axhc4zy4.livekit.cloud`, which differs from the actual deployed Broadcast origin. No callback was saved to that project. The project selector did not provide a usable path to the matching Famo project during this session.

The operator must open/sign in to the LiveKit project whose **Project URL is `famoapp-5d96xq43.livekit.cloud`**, then Settings → Webhooks → Create new webhook:

- Name: `Famo Broadcast Core`.
- URL: `https://wymywyrdahtahkfxxkkt.supabase.co/functions/v1/famo-live-events`.
- Signing API key: the existing key matching the deployed Edge `LIVEKIT_API_KEY`; do not generate/rotate keys, change other callbacks, or paste secrets into chat. If uncertain, open the correct project and leave signing-key verification to the next assisted step.

Actual callback signature/dedup evidence remains pending until that setup. A deliberately forged webhook was rejected without changing `webhook_seen_at` or broadcast state (existing generic HTTP 503 with correlation ID, not a successful acknowledgement). That negative probe is not a substitute for an authentic Cloud callback. Do not enable creation, deploy frontend, or weaken authentication while this is pending.

### Regression and safe recovery

- Deno type check of deployed event entrypoint passed.
- 19 core/HTTP regression tests passed.
- 21 local DB scenarios passed after applying the new migration; explicit assertions confirm both singleton predicates and unchanged worker ACLs.
- Scoped ESLint for diagnostic/Cloud/DB test tools: zero errors or warnings.
- Existing non-Broadcast public/famo_private function definition+ACL digest still `8ed273d4117bf14e6478ce1b1368fca5`; no Phase A changes. This is preservation evidence, not an end-to-end retest of every existing feature.
- No frontend build/release was needed or performed; no activation or release commit.

Recovery: keep `creation_enabled=false`; retain the two WHERE predicates and the existing cleanup/end paths. If diagnostic code must be rolled back, redeploy the previously reviewed event handler while retaining the database fix. Reverting those predicates would recreate the known worker/webhook failure and is not the recommended operational rollback. No security grants or safe-update protections should be relaxed. The broader preserved-data rollback remains `supabase/rollbacks/broadcast-core.sql`.

## Genuine webhook and Cloud boundary verification — 2026-09-16 afternoon

The user created `Famo Broadcast Core` on the approved **Famoapp** project (`p_2c799c4m0ma`), signed by the existing matching key. No credential changes, provider project transfers, application migrations, Edge deployments or frontend deployments were performed in this verification turn.

### Passed evidence

- `.vercel/broadcast-cloud-1789572650556/results.json`: **18 actual Cloud checks**, complete. A real QA Host connection/published track caused `webhook_seen_at` to advance through signature validation. This occurred before the dashboard test event was sent. Host publish, Viewer subscribe and publish rejection, same-ID recovery, unexpired-token rejection after End and the disabled creation gate passed again with webhooks configured.
- `.vercel/broadcast-cloud-1789572858000/results.json`: **14 actual Cloud boundary checks**, complete. Private copied-link denial, hidden discovery, allowed viewer subscribe-only grant, actual removal on revoke, rejection of the still-valid revoked token, rejection of fresh join, autonomous recovery timeout, real cleanup acknowledgement, repeat End preserving exactly one end job and terminal timestamp, and forged-webhook rejection passed.
- The timeout test used read-only DB observations during the real 90-second deadline; no client API polling, manual tick or artificial deadline update drove expiration. Fixture `8d956edf-1c99-43c4-8d59-5d97243a4119` ended with `host_timeout`; fixture `574acb15-f242-4fe3-9f71-e4d2fbe8aa27` ended with `host_ended`. Each has one end cleanup job and one unique viewer, all jobs complete.
- Production rollback-only SQL verified Public preparing hidden, Public fresh-live discoverability, Public viewer role, Unlisted exclusion and direct viewer entry. Nothing public was committed or broadcast. An initial test fixture omitted `observed_at` and was correctly excluded by the 30-second freshness predicate; the corrected fixture passed and was rolled back. This was a fixture error, not a changed production rule.
- **19 core/HTTP regression tests passed**, scoped test-tool ESLint passed. Existing non-Broadcast function/ACL digest remains `8ed273d4117bf14e6478ce1b1368fca5`.

### Remaining evidence gap — exact signed-event replay

The full Cloud Gate is **NOT YET PASSED**. Actual signed provider callbacks work, and forged signatures fail closed. However, the exact same valid signed webhook payload has not been replayed concurrently/sequentially through the deployed endpoint. Repeated End and repeated roster observations are not described as a substitute for that specific test.

The existing implementation uses authoritative SFU reconciliation, leases, unique presence rows and a unique end-job constraint; it does not discard events by a persisted provider event-ID ledger. Duplicate-event safety is therefore state-convergence/idempotency, not a claim that each provider event executes only once.

LiveKit's visible dashboard exposes **Send a test event / Edit webhook / Delete webhook**, but no replay of a selected original delivery and no raw signed request export. The official test-event action was exercised; it is not proof of identical-event replay. Existing key actions expose Generate Token / Revoke key, not retrieval of the secret. No key was generated, revealed, rotated or revoked, no secret was copied into chat, and no new signing/test endpoint or authentication bypass was added to manufacture a passing result.

To close the remaining gate, use an approved controlled replay harness that can submit the identical valid signed QA event twice to the deployed endpoint and compare lifecycle, presence and cleanup records, plus tamper its body to prove signature binding. Keep this limited to QA fixtures and do not expose or change the production signing credentials. Until that evidence exists, do not activate creation or deploy the Test Frontend.

Final observed config: `creation_enabled=false`, `worker_seen_at=2026-09-16 15:36:11.723937+00`, `webhook_seen_at=2026-09-16 15:34:38.294551+00`, zero open broadcasts, zero pending cleanup. QA profiles blocked after tests; historical QA evidence retained. No Android/PWA or load-test claim is made.

## Final exact-delivery replay gate — 2026-09-16

This result supersedes the pending exact-replay gate above. **CLOUD GATE: PASSED for the defined Broadcast Core infrastructure scope.** No frontend deployment or Live activation was performed.

- Actual signed LiveKit QA deliveries: `participant_joined`, `participant_left`, `room_finished`. Each original raw payload and Authorization value was replayed unchanged twice sequentially and three times concurrently through the existing authenticated endpoint. All 15 replays succeeded; 17 replay assertions passed.
- Evidence: `.vercel/broadcast-cloud-1789573804048/`, run `a25a70cc-163e-4328-bd52-543b4af62f4a`, broadcast `24b7c739-51df-455c-ba15-ba8ae4d246de`. Sanitized before/after database snapshots and independent SQL snapshots are retained there.
- Database effects: one unique viewer/presence record, connected count 1 after join and 0 after leave, one terminal broadcast record, unchanged terminal timestamp, exactly one completed end cleanup job, zero pending jobs. Replays produced no additional domain effects. This proves idempotent effects through reconciliation, not a persisted event-ID execution-once ledger; operational heartbeat metadata may advance.
- Distinct original deliveries had different IDs/payload hashes and were not discarded: leave changed the connected count from 1 to 0. Changing the payload while retaining its original signature was rejected for all three events, with no domain-state changes.
- Temporary probe was restricted to this QA broadcast/viewer with expiry, after normal signature verification. Raw payload/signature existed only in memory, never in persisted evidence. No public test/signing endpoint, authentication bypass, new grant or relaxed policy was added.
- Cleanup verified: temporary runtime modules/import removed; deployed `famo-live-events` v5 bundle SHA256 `4271ac42600dc680b0b57fe7065e99d27780bad0b172f56bd9d5a359605ec103` exactly matches the pre-harness runtime. Local entrypoint matches its original backup. Temporary private bucket and objects count zero. Non-runtime test source and sanitized evidence remain for audit.
- Final live query: `creation_enabled=false`, zero open broadcasts, zero pending cleanup. QA accounts blocked; historical QA rows retained.

Together with the preceding genuine callback, Cron, permission, revocation, terminal-token and recovery checks, no known Cloud Gate blocker remains before an approved Test Frontend deployment. Android/PWA behavior still requires the user's real-device verification; 100-viewer capacity remains unmeasured. Neither is claimed as tested here. Stop for approval; no additional Live phase is authorized by this report.

## Approved Test Frontend release — 2026-09-16

- Production deployment: `dpl_CZMdMTKcx7ztHyzgBmEtghK468fy`, READY, https://famo-91xukovl1-famomediaproduction-1558s-projects.vercel.app, aliased to https://getfamo.com.
- Rebuilt the unchanged isolated reviewed source; all 119 build files match the original reviewed build byte-for-byte. 28 Broadcast core/HTTP/media tests passed. Reviewed isolated ESLint: zero errors / 105 existing warnings.
- Production HTML, main JS, CSS, manifest and SW match local SHA256. `/live`, `/live/:broadcastId`, `/creator?studio=live` serve that build. Evidence: `.vercel/broadcast-core-review/production-assets.json`.
- Existing browser initially used the old SW bundle. The next normal Reload loaded `index-a06bba51.js`; authenticated Live directory loaded its empty backend lists without errors, and Creator Studio's Open Famo Live navigated correctly. No cache purge or authorization workaround.
- Explicitly approved creation switch enabled using the documented operator SQL. Live verification: creation_enabled=true; Cron worker_seen_at advanced to 2026-09-16 16:08:45.768597+00 (0.83 seconds old at query); zero open broadcasts and zero pending cleanup.
- No new broadcast, media connection or monetary operation was created in this release smoke test. No LiveKit credentials/Webhook, existing Edge code, Phase A or other product logic changed.
- Immediate creation-only kill switch remains `update famo_private.broadcast_config set creation_enabled=false where singleton;`. Preserve worker/cron/end/recovery. Frontend rollback target if required: prior deployment `dpl_9LbUVkSHJ8spvJRuSeon2A1vpqpv`; disable new creation first and do not interrupt existing cleanup.
- Host: `/creator?studio=live` → Open Famo Live → title/visibility → Prepare Live → Connect → enable camera/microphone → Go Live. Viewer signs in and opens `/live` for Public sessions or authorized `/live/:broadcastId` direct link. Private viewers must first be allowed by host.
- Android/PWA acceptance is explicitly left to the user. No additional Live phase started.

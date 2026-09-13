# Family Studio — Collaboration release

Released 13 September 2026. **Production deployed; recording remains blocked and disabled. This is a partial delivery of the five-part milestone.** The existing Meeting Room design is retained.

## Release

- Implementation commit: `b31705bfa5e746a93807767f0d8bc64e71b46d94`.
- Production: https://getfamo.com
- Deployment: `dpl_99ic1PhGR1QkRGn1GthUXCeg2cN6` — Vercel **Ready**, target **production**.
- Immutable deployment: https://famo-cd9p3qbaz-famomediaproduction-1558s-projects.vercel.app
- Deployed at approximately 01:03 UTC; asset verification completed at 01:04:20 UTC.
- Main JavaScript: `assets/index-5ec692c4.js`.
- Styles: `assets/index-b2fa4b5a.css`.
- Lazy background-processing chunk: `assets/index-e828b283.js`.
- Alias inspection confirmed `getfamo.com` points to this deployment.

## Delivered behavior

| Requirement | Result |
| --- | --- |
| Leader shares own screen | Separate **Share My Screen** action; server reserves the single presenter slot before browser capture. |
| Leader invites a member | Separate **Invite Member to Share** action; recipient accepts or declines. |
| Member requests sharing | Member can request/cancel; host approves/declines. Approval creates an invitation, and the member must still accept browser capture. A request never issues publishing permission. |
| One presenter | Existing dedicated screen connection, revocation, presenter switch, disconnect cleanup, and host stop behavior retained. |
| Moderator meeting controls | Canonical Moderators can host only when the Leader is absent from the authoritative LiveKit roster. Controls are revoked when the Leader returns. Moderators cannot mute/remove the Leader or gain Family management/preparation rights. |
| Virtual backgrounds | Blur, Office, Studio and Family Room. Processing is local to the device; models, WASM and images are served from Famo. No Premium backgrounds. |
| Shared files | Private uploads during a joined active meeting; files automatically appear under the same ended meeting in Archive. |
| Recording | **Unavailable in Production.** Schema, tested draft orchestration and signature-checked callback preparation exist, but recording storage/provider integration is not deployed or enabled. |

The background processor starts and produces three processed frames before camera publication, avoiding the processor's initial raw frame. If preparation fails, the camera stays off and a friendly error appears. Unsupported devices receive a clear message. Camera cleanup also covers leaving during asynchronous processor initialization.

Files are limited to 25 MiB each and 100 per meeting. Storage is private: only the reserved uploader can insert the exact object, and regular clients cannot directly read/update/delete objects. Download authorization rechecks canonical Family membership and removal status, then issues a 60-second attachment URL. Upload metadata can recover from a successfully stored object if the client closes before finalization. Archive reuses the existing meeting ID and loads expanded items on demand.

## Recording blocker and safe deployment boundary

No approved recording bucket/provider was configured. Automatic approval review rejected deployment of the S3/Egress integration because it could transmit S3 credentials to LiveKit without an approved storage destination and credential-sharing authorization.

The rejected integration was removed from the deployed entry point. Deployed `family-meeting-assets` contains only `index.ts` and `core.mjs`; it does not import or bundle the draft recording provider/controller. Authorized availability reads return `available: false`, and recording mutations return `recording_not_configured`. No Egress job was started, no S3 credentials were set or sent, and no recording output has been verified.

To complete recording, obtain the user's storage provider, bucket and region, plus explicit approval to give LiveKit credentials restricted to that recording bucket. Configure secrets through a secure channel, connect the prepared integration, and run real composite voice/video/screen recording, stop/end, signed callback and private playback/download acceptance tests. Do not use a broad Supabase service-role/S3 credential as a substitute for bucket-scoped access.

Draft `family-meeting-assets/providers.ts` and `recording.mjs` are committed for review/future completion, but are outside the live assets function bundle. The deployed signed callback remains unused until recording is configured. SQL/unit tests of recording lifecycle logic are not evidence that recording works in Production.

## Backend deployment

Project: `wymywyrdahtahkfxxkkt`.

| Component | Deployed version | Authentication |
| --- | --- | --- |
| Migration | `20260913002829_family_meeting_collaboration` | Service-only gateways; canonical Family authorization |
| `family-meeting` | v6, ACTIVE | JWT + current membership + server LiveKit roster |
| `family-meeting-assets` | v1, ACTIVE | JWT + current membership; recording disabled |
| `family-meeting-recording-hook` | v1, ACTIVE | LiveKit signature/body-digest verification; unsigned requests rejected |

Edge checksums:

```text
family-meeting: 81dbe9dea17a2f60d1669ff74b7658c8fdf0872bc5c0117b12185a7ec87df450
family-meeting-assets: 261f0df01937404e977661a0f00c7537c9a381c3266fdf71dcfbe2b73a2465a9
family-meeting-recording-hook: 1542c6d23afe004639351e0a50d7a9631301bbd64e16b565cf6ca45b713f7d87
```

The hook intentionally uses custom LiveKit signature verification instead of Supabase JWT validation. Browser clients cannot invoke the service-only recording status mutation RPC.

Supabase advisor comparison found no new error/warning and unchanged performance findings. Two new INFO findings report RLS-enabled private tables with no direct-client policy; that is intentional because access goes through service-only gateways. See [Supabase's RLS-without-policy explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

## Verification

| Check | Result and scope |
| --- | --- |
| Production build | **PASS**, 41.88 seconds. Isolated Vite build, PWA generation successful. |
| ESLint | **PASS**, exit 0, zero errors; all `src` plus changed tests/verification helpers and JavaScript gateways. This is the scoped gate, not a claim that every unrelated file in the repository was linted. |
| Automated regression suite | **214 passed, 0 failed**, `node --test tools/test-*.mjs`. |
| Database regression | **14 passed, 0 failed**, actual collaboration migration executed in PGlite with authentication and Storage policy fixtures. |
| Existing live meeting regression | **67 passed**, against deployed Supabase/Auth and LiveKit Cloud with synthetic non-silent audio, video and screen tracks. |
| New collaboration live assertions | **27 passed**: Moderator authority transitions, requests/approval, private upload/download, archive continuity, fresh login, departure denial, unavailable recording and unsigned callback rejection. |
| Browser preview | Leader/member/Moderator flows; four backgrounds processed successfully; Office background visually verified behind a synthetic person; English desktop and 390px mobile plus 320px Arabic layouts without horizontal overflow. |
| Deployed bytes/routes | **17 critical assets matched SHA-256**, including background assets and service worker; **10 routes** returned the tested entry bundle. |
| Production browser | Joe's existing session, Famo1 badge, Studio, waiting Meeting Room, Archive and Archive refresh verified. No real meeting was started or modified. |

The new live harness initially exited 1 after its 27 successful assertions because an existing Leader-only cleanup trigger prevented service-role removal of fixture Moderator/Family rows. Cleanup was then performed separately using the fixture Leader context and exact fixture IDs. A final read confirmed **zero remaining fixture Families, profiles, Auth users and file objects**. The harness now emits a bounded cleanup SQL file and documents the required operator cleanup step; the revised cleanup helper was not rerun. No permission policy was weakened to clean fixtures.

The 67-check existing live run completed its own cleanup successfully. Together the live runs provide **94 passing feature assertions**, with the cleanup exception above documented separately.

The first browser load used cached `index-0d83298c.js`; after one reload the DOM's actual script URL became `index-5ec692c4.js` and the existing session remained valid. Subsequent Archive refresh retained access. The Production tab had no captured console errors during this smoke test. Existing multiple-Supabase-client and general storage-bucket warnings were visible both before and after the update; meeting-file Storage itself passed direct live checks.

**Not verified on physical devices:** native screen-picker consent/cancellation on each browser, physical microphone/camera capture, mobile device background support/performance, or a multi-human call. Browser camera input and live RTC media were synthetic. Real-device UAT remains appropriate. Recording transport/output is explicitly unverified and disabled.

## Evidence and reproducibility

Local evidence is under `.vercel/family-collaboration-release/`:

- `build.txt`, `eslint.txt`, `regressions.txt`, `db-test.txt`.
- `live-base.txt`, `live-collaboration.txt` (includes the cleanup failure explained above).
- `deployment.txt`, `deployment-inspect.txt`, `production-verification.json`, `asset-manifest.json`.
- `desktop-preview.png`, `mobile-member-preview.png`, `mobile-arabic-320.png`, `mobile-files-320.png`, `production-room.png`.
- `baseline.patch`, `source-before/`, `source-comparison.json`.

The isolated release preserves the pre-existing working-tree baseline. Source comparison found 370 unchanged source files, 9 changed Family files, 7 added Family files and no removals. The implementation commit contains only this task's 45 files; unrelated existing edits were left unstaged. Consequently, the implementation commit alone is not a claim that all pre-existing deployed workspace changes were already committed. The asset manifest identifies the exact shipped output.

The prior frontend deployment is `dpl_5FQF6dn8FvWMXwzFserwSLyHhsGE`. If rollback is needed, restore that frontend alias first; do not destructively remove the private files/recordings schema or user content. Existing meeting flow passed against the updated backend.

## Implementation references

- [LiveKit video processors](https://github.com/livekit/track-processors-js/blob/main/processor-docs/video-processors.md)
- [LiveKit Egress outputs](https://docs.livekit.io/transport/media/ingress-egress/egress/outputs/)
- [LiveKit Egress API](https://docs.livekit.io/reference/other/egress/api/)
- [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication)

`@livekit/track-processors` is pinned to 0.8.0. MediaPipe 0.10.14 WASM and the pinned selfie segmentation model are self-hosted with license/attribution files under `public/meeting-backgrounds/`.

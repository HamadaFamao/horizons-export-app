# Phase B Test Frontend release

Release scope: the approved Phase B frontend, with no new features. The Production backend Cloud Gate evidence is recorded in `broadcast-phase-b-cloud-gate.md`.

The isolated source snapshot overlays only the 12 files in `.vercel/broadcast-social-review/scope.json` onto the deployed Broadcast Core source. All 119 rebuilt output files match the previously reviewed `moderator-build` output by SHA256. Unrelated working-tree changes are excluded.

Release verification: Vite/PWA build passed; 29 Core/HTTP/Media regression tests passed; scoped frontend ESLint passed. These are release checks, not Android/PWA acceptance. The previous Cloud Gate remains the backend authorization evidence.

Before release: creation disabled, Phase B QA disabled, allowlist empty, open broadcasts zero, pending cleanup zero. Real-device QA accounts must be explicitly designated before populating the expiring allowlist. QA membership does not grant roles or bypass broadcast visibility. Normal creation does not automatically mark a broadcast as QA; the designated test broadcast must be explicitly marked by trusted provisioning.

Recovery: disable new creation using the existing `broadcast_config.creation_enabled` switch without disabling End, recovery, Cron or cleanup. Stop new QA testing through `phase_b_qa_enabled` when test sessions are safely ended. For frontend rollback, restore the previous Core deployment `dpl_CZMdMTKcx7ztHyzgBmEtghK468fy`; never restore unsafe grants or change LiveKit credentials. Backend rollback is a separate drained-session operation described in `supabase/rollbacks/broadcast-social-stage.sql`.

No Android result is claimed. No Gifts, Music, Filters, PK or subsequent Live phase is included.

## Production result

- Deployment: `dpl_DRkNJ4GJ32xa7ZYMjQENo2sUccn9`, READY, https://famo-mrex3tjk2-famomediaproduction-1558s-projects.vercel.app, alias https://getfamo.com.
- Production HTML, main JS, CSS, manifest and Service Worker match the release build by SHA256. `/live`, `/live/:broadcastId` and `/creator?studio=live` return the current build. A normal browser reload loaded `index-2f1f9af6.js`; the signed-in Live directory displayed existing ended broadcasts from the backend without errors. No session was created by this smoke test.
- `creation_enabled=true`; worker heartbeat fresh (less than one second old at final query). `phase_b_qa_enabled=false`, allowlist empty: real-device account IDs are still required before enabling controlled Phase B access. Normal creation remains Broadcast Core, not QA provisioning.
- Open broadcasts zero; pending cleanup zero. No test sessions left running.
- Host entry: https://getfamo.com/creator?studio=live then Open Famo Live. Viewer entry for a designated QA broadcast: `/live/<broadcastId>`, using an explicitly allowlisted account and the normal visibility rules. No QA broadcast link is provisioned yet.
- Remaining activation dependency: user supplies Host and other device Famo IDs. Do not infer approval for accounts or reuse blocked disposable Cloud fixtures.

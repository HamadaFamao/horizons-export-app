# First-open competition photo performance — 2026-10-15

Scope: reduce first-open protected photo latency. No migration, account mutation, Gift send, competition lifecycle action, reward grant, purchase activation, worker grant or credential change.

## Security implementation

The prior transport invoked the generic two-stage member read twice, before and after the image read: six fresh member-provider verifications, four DB authorization calls and four net-exposure probes per image. The new image-specific reader binds one verified principal to the entire request, joins a fresh provider check and DB authorization before Storage, buffers and validates/normalizes the image, then joins fresh provider and DB authorization after Storage. It compares the principal and image identity/reference/digest before releasing bytes. This uses three provider verifications, two DB authorization calls and two net probes. All decisions are fresh; no authorization or image cache is introduced.

Policy, SQL functions, session/refresh-family fences, worker registry, net rejection, URL restrictions, normalizer bounds, origin restriction, no-store responses and the client's original 30-second metadata expiry are unchanged. Upload/delete/privacy mutations and metadata reads keep the existing member-call path. The optional optimized transport hook is wired only in the hosted REST service; the prior hosted service retains its old path.

Changed runtime source:
- server/security/rest-candidate/rest-client.mjs
- server/security/rest-candidate/hosted-service.mjs
- server/security/hosted-candidate/identity-transport.mjs

## Validation

38 focused Node tests passed, including initial/pre/post Auth denial, principal mismatch, DB denial, hidden/deleted/changed image identity, held late responses, concurrent-account isolation, retries without cached authorization, queue cancellation, bounds and existing read/mutation behavior.

Browser comparison uses the actual transport, old member caller and new image reader with synthetic authority dependencies (200ms Auth, 400ms DB, 100ms Storage), identical PNG bytes and React UI. The wire is shared 400Kbps with 600ms RTT. Timings include image decode but exclude application download. They are not Production cellular measurements or simulated authority used in Production.

| First open | Previous all six | New all six | Previous podium | New podium |
|---|---:|---:|---:|---:|
| Senders |11.301s|7.809s|6.653s|4.801s|
| Receivers |10.025s|7.866s|5.903s|4.840s|

Returning to a valid visited panel remains 30–35ms in the fixture. Five browser privacy regressions pass: denial clears retained identities/links/images, account switching clears immediately, only the new account projection is displayed, inactive original expiry is enforced, and expired photos cannot resurface.

Cold loading still takes seconds under these constraints. No instant-load claim. The comparison uses the immediately preceding release, not an older larger-image baseline.

## Release preflight

Prior Production: dpl_DBCzvVib7hw6Vwhi67Hpot2nFiQC. Its backend bundle reproduced byte-for-byte using the prior three source files. Exact prior package copied; only api/competition-identity.mjs differs. Frontend, cron, other APIs and configuration are byte-identical. Guard checks Production alias before upload and before creation; receipts live in evidence/cold-speed-2026-10-15.

Supabase changelog and getUser documentation checked. The forthcoming CBC/TLS deprecation does not change this Node 24 HTTPS flow. No new Supabase API is introduced.
- https://supabase.com/docs/reference/javascript/auth-getuser
- https://supabase.com/changelog/cbc-tls-ciphers-deprecated

## Completed local checks and package

28/28 isolated real Auth/REST/Storage checks passed. Additional races explicitly cover profile privacy withdrawal, worker-registry withdrawal and actual provider logout during the buffered image read; each rejects image delivery. A new legitimate login can read again. Five UI privacy checks and 38 focused Node tests also pass.

Production candidate: dpl_FJrnVAigzMkkYjM6MZuhpZQKXdrY. Rollback: dpl_DBCzvVib7hw6Vwhi67Hpot2nFiQC. Final readiness and live evidence are recorded separately after verification.

## Verified Production result

Deployment dpl_FJrnVAigzMkkYjM6MZuhpZQKXdrY was READY on getfamo.com at 2026-10-15T16:27:07Z. Served JS/CSS hashes match the unchanged frontend. The five route checks confirm served application shells, not authenticated Admin behavior.

The live browser decoded all six Sender photos and all six Receiver photos, with real profile names visible. Ruby Heart remained Live now. Screenshots and DOM observations are included alongside the release receipts. One unthrottled Sender reload observation reached six decoded images in 8.809 seconds, including navigation and automation observation overhead; this is not a controlled before/after measurement and is not a cellular result. Receiver completion was verified without a valid timing measurement.

Only the identity API bundle changed in the release. No competition lifecycle, prize, purchase, account, worker-grant or schema action was performed. The slow-wire comparison is local/synthetic; device/mobile carrier performance remains dependent on actual network and provider response times.

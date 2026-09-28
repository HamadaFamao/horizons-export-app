# Team PK Stage B — QA pre-media checkpoint

Base: Stage A `e05bf13ccc5f54c29fa77fd990fa80758222a94c`.
Branch: `codex/team-stage-b-pre-media`.

## Product boundary

QA-only discovery (Friends, Find Rivals, server Random Match), explicit self
Ready for four independent authoritative Host identities, 60/180/300-second
configuration, and a server-authoritative three-second countdown. The terminal
Stage B boundary is `media_pending`: no Team publication/forwarding/export,
observer admission, Battle, scoring, Gifts, Arena, result or rematch.
Existing eight-account QA access and preferences remain unchanged.

Ready binds the authenticated actor, original broadcast, slot, roster/config
revision, current authoritative Host SID/identity and context generation.
Internal service-only provider observations expire after five seconds.
Client-supplied authority/probe and Random result overrides are rejected.
Source/access/roster/config changes invalidate readiness; ended or denied
sources cancel, transitional sources return to Waiting. Commands retain durable
request-ID idempotency. Stage 1A ownership/capacity primitives are unchanged.

## Deployed provenance

- `famo-live-pk` v15, bundle SHA-256
  `c3edbc3079c510b3744d1d6d5fc338830e66b4f974767f744d2145aac0afce8a`.
  Seven deployed source files matched the scoped local release; later fresh
  read confirmed the same version/hash. Existing authenticated gateway and
  `verify_jwt:false` custom authentication behavior are preserved.
- Frontend deployment `dpl_BM2GFqjcizoQYGvcfxSntnwbWMTj`, promoted to
  `getfamo.com`; feature admission remains server-gated to QA, not public.
  Main `assets/index-b7c59c7e.js`, CSS `assets/index-3c48237f.css`.
  HTML/main/CSS/service-worker/registerSW matched local canonical build bytes.
  All four physical pages reported the expected main asset.
- Local `20260928095719_live_pk_team_pre_media.sql` maps to applied Cloud
  `20260928100824`.
- Local `20260928101736_live_pk_team_observation_order.sql` maps to applied Cloud
  `20260928102014`.
  Both SQL comparisons are exact after LF/outer-whitespace normalization;
  manifests retain their SHA-256 hashes and applied-version mapping.

**No blind `db push`:** historical local/Cloud versions differ. Already-applied
migrations must not be reapplied, renamed or repaired automatically.

## Verification

Scoped HTTP/backend tests, frontend lint, isolated database/security/concurrency
suite and canonical `node baseline/build.mjs` passed. Database cases include
eligibility, friends, exclusions, Random idempotency/anti-repeat, stale/cross-actor
Ready rejection, config reset, four-Ready concurrency, countdown/reload,
disconnect/end/access invalidation, TTL, Guest conflict, grants/RLS, and ordinary
1v1 regression. No new grants or RLS relaxation were introduced.

Physical sessions used Joe 200152 (Note10+ PWA), Hamada 110966 (S7), Lala 200164
and hayah 200151 (desktop pages). Cameras stayed off. Two desktop identities
do not constitute two independent physical publishers.

- First assembly `d11cb95a-aff2-4cdc-b6b4-ff1565664c5d`: discovery UI and server
  Random selection were verified, invitation/acceptance reached four Hosts.
  Concurrent poll completion order exposed a source-observation error before
  Ready acceptance. This attempt was cancelled and cleaned, not counted as a
  Ready/countdown pass.
- Correction: an older observation is ignored, never overwrites current
  authority. A separate read error clears after a successful poll. Original
  migration remains preserved; stale Ready still rejects. Local regression
  covers older observation arriving after a newer SID.
- Final assembly `524f3554-305a-4a58-b35b-b02051b3c83e`: normal invitation UI,
  expired reinvitation and four accepts; each account pressed its own Ready.
  Note displayed three Ready and Lala Waiting before the fourth acknowledgement.
  All four Ready contracts were then retained with distinct actors/broadcasts
  and provider SIDs/context generations.
- Fresh server read confirmed `media_pending`, one countdown identity
  `d14a5c95-786b-4fde-9d33-10ddb8595a79`, deadline
  `2026-09-28T10:27:48.37991Z`, `starts_at=null`, `ends_at=null`.
  Note visibly displayed Media pending and all four Ready. The quick screenshot
  taken immediately after the final click preceded the async reply: individual
  3/2/1 digits were not captured in this recording. Countdown authority and
  completion were verified; do not describe the screenshot as digit-by-digit
  physical proof.

## Cleanup and limitations

Both owned assemblies cancelled; all eight broadcasts from the two runs ended
through normal Host UI. Final four end jobs acknowledged completion with null
errors; reservations, active fixture contexts and pending cleanup zero. No
Team export was created. Existing shared tables contain only CLOSED historical
exports/observers and terminal operations, not active resources. All four pages
have zero attached media video/audio elements; both Android camera clients zero.
Owned inspector connections, ADB forwards and local database process are stopped
after verification. No temporary Edge Function, secret, credential/session file
or diagnostic runtime source was introduced. Evidence is preserved externally.
QA eight-account allowlist/`infinity` expiries and creation-only boundary remain
unchanged. Checkpointing does not perform another deployment or database change.

Evidence directory (excluded from product Git source):
`C:/Users/Yousef/.codex/visualizations/2026/09/07/01a07d09-4ad9-7621-a920-dbf2627d7ff5/stage-b-physical`.

**FOUR-HOST STAGE 2 REMAINS UNVERIFIED.** Stage 2A remains incomplete. No Team
media performance PASS, public enablement or next-stage implementation is implied.
PK 1v1 Gate 2 CONDITIONAL / public blocked is unchanged.

# Unified PK Lobby — QA review checkpoint, 2026-09-28

Base: `d54b101e8eb8999d20bee8df3deafef64bb12d26`. Branch: `codex/pk-unified-lobby`. Physical user review accepted; local checkpoint closure authorized. No remote push or additional deployment.

One visible PK entry opens Friends / Find Rivals / server-selected Random Match. A normal initial invitation atomically becomes a two-Host pre-media lobby on acceptance. Either original Host can expand it and invite further members. Accepted membership is distinct from editable two-plus-two team assignment; only an explicit transition establishes the existing Stage B Ready contract. Four Ready and authoritative countdown stop at `media_pending`.

Start 1v1 changes the same session back to the accepted 1v1 setup authority; no parallel engine or new settlement path. Historical 1v1 and Stage A/B rows remain supported. Team media, scoring, Gifts, Arena and result/rematch are not enabled.

## Source / deployed evidence

- Frontend: `dpl_FrRBZiCsEeo6VytdGFjGHBuYq937`, aliased to getfamo.com, existing eight-account server QA boundary.
- Main asset: `assets/index-91857fb3.js`, SHA-256 `3820eb1baac95dbd36bd8746dd8e9ae5fde51cb3ccfa37f6b3d84cf6cd7cad3c`.
- CSS: `assets/index-43865149.css`, SHA-256 `438651493bfae9c7aa5e6d66a9b61ffd7d700490e5d7b7fca9b25f2eda98a102`.
- Remote index, main JS, CSS, service worker and registration script byte parity verified. All four physical sessions loaded the new main asset.
- `famo-live-pk v16`, bundle SHA-256 `eb7973df3d7c81dd4e3d5463a57cc3750325be2a216e217610a2835bca3e1403`; all seven deployed backend source files match local source after LF normalization. Only HTTP command routing changed from the previous backend release.
- Local migration `20260928114711_live_pk_unified_lobby.sql` maps to applied Cloud version `20260928115851`. SQL exact after LF/outer-whitespace normalization. Private helper execution remains denied to anon/authenticated/service_role; no RLS relaxation or new grant.

## Verification boundaries

Scoped lint/build, HTTP tests, disposable database security/concurrency/Stage B and unified-lobby cases passed. Existing shared ownership/quarantine/capacity tests passed unchanged. Database tests prove same-session 1v1 handoff and replay, competing invitations, stale assignment/Ready rejection, decline/reinvite, leave four to three, expiry/access loss, and media_pending containment.

Physical deployed flow used Joe 200152 (Note10+), Hamada 110966 (S7), hayah 200151 and Lala 200164 (desktop). Cameras remained off. Normal UI verified initial invitation/acceptance, two-member lobby without automatic Ready/media, invitation from the other initial Host, decline visible at initiator, reinvite/acceptance, four distinct actors/broadcasts, two different 2+2 mappings with configuration revision advancing from 1 to 3, explicit Ready entry, each actor's Ready and authoritative countdown ending at media_pending. All four UIs showed the QA hard boundary; starts_at/ends_at remained null. No Team exports/observers, media ownership operations or Gift scores were created.

First invitation expired before acceptance during inspection delay; preserved as expiry evidence, not successful acceptance. Countdown authority was verified; the evidence does not claim screenshots of every 3/2/1 numeral. Start 1v1 handoff was verified in database tests, not by an additional physical Battle matrix.

The lobby and four owned broadcasts were ended via normal UI. Fresh database reads confirmed cancelled PK sessions, all four broadcasts host_ended, idle contexts, zero reservations, and all four provider cleanup jobs completed without error. All four inspected pages had zero attached audio/video media; both Android camera client lists were empty. QA allowlist/expiries and invitation preferences were not changed. No temporary Cloud function or secret was created. Diagnostic evidence stays outside product source.

**FOUR-HOST STAGE 2 REMAINS UNVERIFIED.** PK 1v1 Gate 2 remains CONDITIONAL; public PK release remains blocked. Physical user review accepted. No further Team phase is authorized by this checkpoint.

## Migration safety

Source parity does not make blind `db push` safe. Historical local filenames and Cloud versions differ. This migration is already applied under its Cloud version: do not reapply or rename it; reconcile history explicitly before a future automated migration workflow. See `manifests/migrations.json` and `manifests/MIGRATIONS.md`.

# FAMO — trusted Room events local checkpoint

Status: LOCAL ROOM EVENT MIGRATION VERIFIED — no Production rollout. Local branch: `codex/weekly-gift-continuation`.
Baseline: `3f95f766c519bdb457b8c0fb9dd89aea3a7c2df7`.
No Cloud mutations, deployment, real users, paid sends or real rewards.

## Changes explained before implementation

See [Security change notice](ROOM-EVENTS-SECURITY-CHANGE-NOTICE-2026-10-13.md). The new SQL stays under `server/security/local-candidate/`, outside deployable migrations. Installation requires the synthetic loopback fixture.

The public notification row contains only an opaque ID and server timestamp. Private provenance identifies a committed source mutation. Existing session and room admission checks protect each notification and each subsequent canonical read. Only INSERT notifications enter the publication; deletes never stream old row contents. Client Broadcast payloads cannot create room state.

## Event mapping

| Existing Room behavior | New authority |
| --- | --- |
| Chat / clear / host chat settings | committed messages and canonical room fields |
| Gift / counters / leaderboard invalidation | canonical Gift event IDs and existing trusted readback |
| Lock / title / cover / background / lifecycle | accepted public room fields; no PIN/hash transport |
| Admission / kick / room ban | existing admission and ban decisions; immediate server read denial, periodic UI retirement |
| Participants / presence / mic seats / requests / mute / role / follow | committed source tables under current admission |
| PK state and score | existing PK session and participant records |
| Spin animation / result | selected winner seat, start time and finished session from the server |
| Race moves / dice / result | persisted player position/roll and finished session |
| Ludo moves / turn / team result | persisted session/players; existing per-player prize retained |
| Trivia question / score / correct-wrong counts | existing question RPC, accepted player/session rows, new admitted-only aggregate reader |
| Music state | narrowly scoped server command with existing owner/mod authority and a song belonging to the room |
| Room / Ludo emoji | catalog-validated command; server actor/seat/targets, rate limit, durable replay receipt |

Slot and Crack retain their personal trusted RPC result displays. No new public/global announcement authority is invented; Crack has no authoritative room binding in its current record. Their existing settlement functions are unchanged.

## Application integration

The actual LiveRoomPage, RoomChat reader and Spin/Race/Ludo/Trivia listeners use the local adapter. In-process semantic callbacks may retain the name “broadcast” for component compatibility; the adapter never publishes those legacy client state payloads over Realtime. Ignored hints remain non-throwing even without a registered adapter, so a notification failure cannot turn an accepted Gift into a failed purchase in the UI.

The adapter is unavailable by default. A transport-capability registry selects the supported subscriptions; it grants no permission and never substitutes a fake channel. A separate loopback development entry installs it using the real local authenticated Supabase client. Replacing that installer with an approved production transport is an explicit future gate.

The session/admission boundary unmounts Room state and stops local media/listeners after admission or session loss. It discards stale reads on token/session changes and account switch. Server checks enforce denial independently of a cooperative browser; UI retirement does not erase data previously delivered.

Trivia semantic listeners are owned by the game view and retired with it. Canonical result IDs prevent duplicate callback announcements; Ludo team prizes retain the server-recorded per-player value. Mobile composer uses a full row at small widths. Lobby banner sizing/cropping remains outside scope.

## Evidence scope

- Actual isolated PostgreSQL, GoTrue, PostgREST and Realtime with synthetic users and wallets.
- Full A11 database composition and prior view/Identity/Gift candidates; all 669 existing function definitions preserved.
- Actual LiveRoomPage/AuthProvider/MiniRoomProvider in Chromium, with external HTTP origins blocked.
- Adapter race tests use a client double only for presentation ordering, never as Security evidence.
- Chat/Gift companion regressions preserved; obsolete assertions requiring Legacy Broadcast updated for the new transport.

Evidence and screenshots: [directory](evidence/room-events-2026-10-13/).

| Verification | Local result |
| --- | --- |
| Real provider suite | 11/11, including full browser and local advisors |
| Adapter/presentation races | 8/8 |
| Chat/Gift companion regressions | 15/15 |
| Preserved existing client RPC calls | 91, unchanged normalized AST arguments |
| Preserved server function definitions | 669 |
| Local advisor delta | No new finding; 11 ERROR / 590 WARN remain |
| Browser widths | 320 / 390 / 1280; no horizontal overflow |

Browser evidence records uncaught page exceptions separately from expected provider denials and unavailable media. Revocation/logout cleanup requests may receive 403/401. The fixture blocks external fonts and does not provision SFU. Those denials are not treated as successful operations.

Reproduce with Node: `tests/competitions/approved-room-events.mjs`, `room-events-adapter.mjs`, `room-events-validation.mjs`, and `tests/message-authority/frontend.mjs`. The integration runner requires the documented local PostgreSQL tools, Docker, Playwright and Edge paths through `COMPETITION_PG_BIN`, `COMPETITION_PLAYWRIGHT`, and `COMPETITION_BROWSER`. Build using `node node_modules/vite/bin/vite.js build`.

The final file inventory and workspace SHA-256 hashes are in `evidence/room-events-2026-10-13/manifest.json`. Checkpoint tag: `codex/room-events-local-20261013`.

## Remaining gates and limits

- No production installer/publication/tenant change is enabled.
- Live SFU audio, music streaming and remote SFU eviction are not provisioned in this fixture. The local Edge endpoint returns 503; no live media claim.
- Auxiliary Family/Community/DM Realtime channels remain separate existing transports. The explicit approved-only transport capability stops unsupported public joins locally; Family focus/poll reconciliation and existing canonical reads remain. This resolved a measured retry storm: three denied public joins delayed legitimate joins beyond the SDK timeout. Auxiliary live notifications are labeled unavailable in the local entry. Their authority migration and full behavior need a separate checkpoint before enabling private-only mode for the whole application.
- Tests exercise complete Spin settlement and real Trivia answer/replay, but do not play every Race/Ludo/PK flow to financial completion. All existing client RPC arguments and server function definitions are checked for preservation.
- Private media Storage/provider tests are not rerun by this Room checkpoint; those files remain unchanged.
- Notification/receipt retention, high-volume pagination, reconnect behavior after the five-minute/200-event window and load capacity require an operational pass before rollout.
- Existing advisor findings outside this candidate are reported as residual findings, not cleared by this work.
- VIP COMPETITION REWARD CONTRACT = CLOSED; VIP GRANT ADAPTER = NOT IMPLEMENTED YET.
- ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM.

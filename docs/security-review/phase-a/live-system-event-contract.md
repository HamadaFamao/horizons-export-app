# Phase A boundary: Live authorization and System Global Events

This is the approved prerequisite **contract**, not an enabled Broadcast service.
No new Live tokens, streaming routes, event worker or trusted global-event producer
has been deployed. Do not interpret browser banners/broadcasts as financial proof.

## Distinct channels

| Channel | Authority | Current Phase A result |
|---|---|---|
| Community Global Message | authenticated, paid user intent | Local transactional RPC enforces 100 Coins, 100 characters, 5 minutes, room access, sender and idempotency. Existing frontend now calls it. |
| System Global Event | committed server domain event | Producer/outbox/worker not implemented. Existing client-generated global large-gift display remains cosmetic/untrusted. |
| Existing Room PK score | committed qualifying gift ledger | Local SQL derives and applies a qualifying gift once to the correct active PK session; browser score claims cannot award authoritative points. |

No System Global Event may grant Coins, Gems, XP, prizes, commissions or entitlements.
Every financial effect must already have committed in its existing trusted transaction.
Community paid announcements must never be presented as verified System events.

## Required future System event envelope and lifecycle

Server creates an outbox record in the same transaction as its authoritative source:
stable event ID, allowlisted event type, source type/ID, source version, occurrence
time, sanitized display payload and audience scope. A unique source/type/version
key prevents duplicate publication; a transport retry reuses the event ID.

Clients have no INSERT/UPDATE/DELETE grant on this source/outbox or authoritative
state. Never accept a browser field saying `system`, `winner`, `verified`, gift
amount or role as proof. The publisher fetches committed source data, enforces
audience access, and uses server-held credentials. Exclude private-room names,
participants and payloads from unauthorized global audiences.

Delivery is at-least-once with visible-event deduplication by stable event ID, not
an unsupported exactly-once transport claim. Store attempt/error/retry state and
retain source/audit history. A failed worker does not replay economic settlement.
Rebuild presentation from authoritative records only, never from a client broadcast.

## Future Live token contract (Broadcast Core prerequisite)

The token issuer authenticates with the trusted Auth API and derives identity from
that user. It loads current session lifecycle, access, blocks, removal state and
role assignment on the backend. Never accept a caller-supplied user ID or role.
Bind the token to one exact Live room/session, not a wildcard or Voice Room alias.

| Caller | Access / grant |
|---|---|
| Public viewer | authenticated allowed account, active public session; subscribe only |
| Private viewer | current server-authorized membership/invitation; knowing URL is insufficient |
| Unlisted viewer | direct link may locate session but grants no publishing role; enforce blocks/lifecycle |
| Host | server session owner; approved publishing tracks only |
| Guest | accepted server seat assignment, capacity checked inside one transaction |
| Moderator | explicitly delegated controls only; does not become Host or publisher automatically |
| Removed/banned/ended session | reject entry and renewal; revoke existing participant tracks/session |

Audience credentials must disable microphone/camera publication and arbitrary data
publication. Chat, gifts, moderation and other application actions retain their
own authorized APIs; a transport token never replaces those permissions.
Guest capacity is four, excluding Host. Concurrent approvals must serialize seat
allocation. A stale invitation or token may not reinstate a revoked seat.
Short TTL alone is insufficient revocation: disconnect/remove tracks through the
trusted media control API and reject renewals using current membership/version.

Existing `livekit-token` is a Voice Rooms endpoint that legitimately issues Room
publishing rights after `room_voice_access`. It must not issue credentials for a
future Live audience/session namespace. Preserve existing Voice/Family/Podcast
behavior; build and test this namespace boundary before enabling Broadcast Core.

## Executable acceptance required when these runtime paths exist

These tests are specifications, not passing runtime results:

1. Fabricated browser System event is rejected; no trusted event or economic row.
2. Worker retry of one committed source yields one visible event; no repeated money.
3. Private event data cannot leak via global subscriptions, replay or deep links.
4. Viewer tries forged Host/Guest/moderator identity: no publishing credentials.
5. Voice token endpoint cannot authorize Live namespace; mismatched room denied.
6. Concurrent fifth Guest assignment fails without oversubscribing four seats.
7. Removed user cannot publish with old token, reconnect or renew.
8. Ended session and revoked invitation deny join; link sharing does not elevate.
9. Authorized Room/Podcast/Family media flows retain their existing capabilities.

Until the producer/token implementations and these runtime tests exist, report them
as **contract prepared, runtime deferred to its milestone**, not secure/deployed.
This boundary does not authorize starting Broadcast Core automatically.

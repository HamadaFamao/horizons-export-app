# Room events — local Security change notice
Scope authorized by user: replace remaining room client Broadcast with trusted sources; test full Room page, admission revocation and bans. No Cloud, deployment or real data.

Before implementation:
- Add private provenance and public opaque INSERT notifications from committed room state changes. No client publish privilege. Notifications never carry PINs, answers, names, avatars or deleted row contents.
- Add request-time authenticated session + existing room admission checks. Restrictive SELECT gates on room event/state tables and session-child tables preserve existing policies. Existing Gift, admission, PK and game economy function definitions remain unchanged.
- Add narrowly scoped, idempotent presentation commands for music and emoji. Actor comes from auth.uid; music requires existing room management authority and a song in this room; emoji accepts installed catalog IDs, derives seat/targets, and is rate limited. These commands cannot set gifts, scores, winners, locks, roles or admission.
- Local-only adapter translates trusted invalidations to canonical reads; old semantic send calls cannot publish state. Room/game listeners use this adapter. Default is unavailable until an explicit local installer registers it.
- Mount the real Room page under session/admission supervision. On lost admission or failed session validation: stop listeners, unmount room state/media, discard delayed responses. Initial PIN/join flow still uses the existing trusted admission RPC.
- Actual local GoTrue/PostgREST/Realtime tests, opaque INSERT-only publication. No reliance on cached Broadcast authorization to enforce revocation.
- Media/SFU service is a separate boundary: full DOM/browser tests do not prove live audio transport or server SFU disconnect; report this explicitly.

Private command receipts/events require a separate retention/operational approval before rollout. No historical backfill.

Additional read-only scope identified during game review: expose admitted-only Trivia correct/wrong aggregate counts from committed answers. Do not expose chosen options or answer keys, and do not modify answer/scoring/payout functions.

Local transport compatibility clarification (no Security permission expansion): in the explicitly registered approved-only client, skip unsupported Family/Community/DM public Realtime joins. Keep existing reads and Family reconciliation. These auxiliary live transports are unavailable until independently migrated. Rejected public joins previously delayed legitimate private joins on the same connection.

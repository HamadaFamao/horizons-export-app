# Bounded QA Team2v2 shared registration correction

## Scope and authority

Only registration is corrected. Existing Team sessions share `live_pk_sessions`
with 1v1; the previous registration guard rejected both. Normal four-source
registration now requires an actual server-owned QA `team2v2` session at
`media_pending`. Nonexistent sessions and 1v1 remain rejected. This does not
activate Team media, Battle, scoring, Gifts or a public entrypoint.

The service-only registration envelope adds required `configRevision` alongside
the existing current `rosterRevision`, `pkId` and broadcast array. These are
comparison claims, never authority. Broadcast order is the existing authoritative
slot order A1/A2/B1/B2; side assignment is read separately from `team_side`.
Client-supplied mode, actors, slots or Team authority are rejected.

The sealed helper checks current session state, expiry, countdown completion,
roster/config revision, four distinct accepted actors and original broadcasts,
two Hosts on each side, fresh provider-attested Host SID, admitted Host identity,
active context generation, Ready identity contract, reservations, Host-only
stage, QA eligibility and pairwise normal access. Source observations retain
the existing five-second freshness requirement. Stage B advances the session
revision once when countdown finishes: Ready revision must equal the current
media_pending revision minus one; its config revision must equal the current
config revision. Missing/stale/conflicting authority fails closed.

Team ordering lock is acquired before the existing shared lock; original
authority rows use the existing Team validation lock ordering. A registration
snapshot is persisted in the nullable `pk_shared_exports.team_authority` column.
No ownership is derived from a client-provided roster. No existing lifecycle,
Ready or countdown function is changed.

Only the registration guard, lock ordering for registration and export insert
are changed in `pk_shared_control`. The migration asserts that the complete
non-registration suffix is byte-identical. Durable source operations, epochs,
UNKNOWN/DISPATCHED quarantine, exact retirement ACKs, six observer reservations,
four-Host/two-Viewer cap and one-open-export constraints remain unchanged.
The explicit operator-only three-source diagnostic remains supported with its
existing authority requirements; it is not a Team product session.

New helper has no PUBLIC/anon/authenticated/service_role EXECUTE grant. Existing
gateway owner, ACL, security-definer and empty search path are preserved. No RLS,
table grants, QA accounts, preferences, economic or media-quality changes.

## Local verification

`node tests/shared-control/database.mjs` passed against the primitive baseline.
The same suite passed against the exact applied three-source diagnostic SQL,
using `SHARED_DIAGNOSTIC_MIGRATION` pointing to preserved historical SQL outside
product source. Test databases are disposable loopback PostgreSQL only.

Coverage: valid authoritative registration/frozen snapshot; 1v1 rejection;
forged mode/authority/actor/slot; stale or missing roster/config revisions;
mismatched/duplicate/fewer/more sources; cancelled/expired/not-ready sessions;
stale source/context or missing Ready/reservation; QA loss/pairwise block;
eight concurrent registrations admit one; cancellation fencing; sealed helper;
operator-only diagnostic unchanged; ordinary 1v1 invitation/decline regression.
All existing Stage 1A operation/capacity/concurrency cases passed unchanged in
meaning; fixture registration now uses actual local authoritative Team state.

Eight scoped controller/HTTP/source-attestation tests passed. Existing Team
pre-media/Unified Lobby database suite passed, including ordinary 1v1. Node
syntax and scoped `git diff --check` passed. No frontend build/deployment was
required because frontend and Edge runtime source were not changed by this task.

## Cloud mapping and parity

- Local: `20260928184145_live_pk_team_shared_registration.sql`.
- Cloud: `20260928185101`, `live_pk_team_shared_registration`.
- Local and Cloud ledger SHA-256:
  `250d81a86e6a8a09909a624ad3ba546cd435d062bfe073cd80607ff2b33cd43e`.
- Ledger SQL is exact. Installed gateway definition equals the reviewed prior
  definition with only the three approved registration replacements; helper
  body equals executable local SQL exactly.
- Of 85 pre-existing broadcast/PK/shared function fingerprints, only
  `pk_shared_control(text,jsonb)` changed; all 84 others and gateway ACL unchanged.
  One sealed private helper added. No Edge/frontend redeployment.
- Cloud verification exercised the actual gateway: historical 1v1, terminal
  Team and nonexistent Team rejected with the exact expected errors. No scope
  or broadcast created. There was no valid live media_pending Team in Cloud,
  so successful positive registration was proven locally and by installed-source
  parity, not misreported as a live Cloud positive/physical media test.
- Eight QA accounts, infinity expiries, preferences, creation switches and PK
  config unchanged; Friends Beta enabled count remains zero. Existing authority
  function fingerprints establish unchanged Beta/PK/Music isolation.

**NO BLIND `db push`:** historical local and Cloud versions differ. This new
migration was applied explicitly once; do not reapply/rename historical files
or repair history automatically.

## Cleanup and stop

No Cloud fixture broadcast, Team assembly, provider room, observer, source
operation, function, secret or session file was created. Fresh counters:
open broadcasts 0; previews 0; PK reservations 0; nonterminal Teams 0;
shared exports 0; observers 0; pending source operations 0; pending media jobs 0.
Local disposable databases dropped and the test PostgreSQL instance stopped.
No cameras/microphones or inspection connections started.

One unrelated pre-existing active context remains for account 200154, generation
24, last updated 2026-09-28 17:29:31 UTC, attached to a broadcast ended at
17:51:12 UTC. It predates this correction and was not changed or broadly cleaned.
Do not equate zero correction-owned resources with zero contexts project-wide.

Registration correction is ready for a separately approved physical gate.
**FOUR-HOST STAGE 2 STILL UNVERIFIED.** No automatic resume, commit/push or next
phase. Existing deployed Friends Beta/Phase 1/D0/1v1/Team A/B/C state preserved.

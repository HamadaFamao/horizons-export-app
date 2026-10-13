# Competition Admin operations — Security notice (before implementation)

LOCAL ONLY, synthetic data. No Cloud migrations, deployment, real users or reward mutations.

User-authorized scope: approve each competition's promotional Coins budget before publication, wire lifecycle and receipt state to authenticated Admin, test permissions and retry.

Changes to implement:
- Add private famo_competition_ops immutable budget approvals keyed by competition + saved draft revision, frozen context, publication receipts and actor operation audit.
- Only replace the scheduled and settled transition gates of famo_competitions.guard_cycle after an exact predecessor check. Publication requires approved current config, sufficient total configured Coins liability, ready reward adapters, eligible Gift and a future start. Completion requires frozen results and every expected reward receipt, including detecting missing reservations.
- Preserve existing Gift acceptance, Staff resolver, Auth/session bridge, VIP guard/activation, wallet and reward functions and their ACLs. Reuse the private NOLOGIN host role; add no client table/function grants or role capability.
- Budget approval and reward execution require actual Admin + can_review_competition_results + view. Publish/start require publish + view; freeze/finish/archive require review + view. Every request verifies signed local GoTrue JWT and live session, before and after the transaction. Revocation rechecks are not a lock serializing revocation through COMMIT.
- New HTTP routes enabled only by explicit enableOperations on the loopback handler. Production/default adapters remain disconnected.
- Browser can request an operation on an ID/revision; it cannot choose actor, timestamps, winner, grant context, reward amount or effective VIP tier. Reward context is loaded from the immutable reservation.
- Approval is immutable per saved revision. Saving invalidates it even if only text changed. Conflicting approval reuse fails; save a new revision for a new approval. Publication installs the existing immutable execution budget and acceptance window atomically. No mint on approval/publication.
- Only Coins and VIP may publish locally. Cosmetic authorities stay unavailable.
- Admin status exposes mode/rank/configured reward/receipt time and total spend, not recipient identities or entitlement expiry. Real lifecycle transitions are manual local operations; no background scheduler or Production executor is enabled.
- Keep accepted gift_acceptance_v1 timing/finalization contract and its advisory lock order. No changes to Gift/Security acceptance hooks.

Sources consulted: [PostgreSQL row and advisory locking](https://www.postgresql.org/docs/17/explicit-locking.html), [Supabase function security](https://supabase.com/docs/guides/database/functions).

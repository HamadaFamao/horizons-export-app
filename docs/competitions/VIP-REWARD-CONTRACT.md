# VIP Competition reward contract

2026-10-06. Accepted Product contract.

2026-10-13 implementation update: [local VIP reward candidate verified](REWARD-EXECUTION-LOCAL-CHECKPOINT-2026-10-13.md). Production adapter remains unconnected. The original implementation status below is historical; Product behavior is unchanged.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

Continue independent LOCAL Competition implementation. Do not reopen this decision unless new evidence proves the existing VIP contract cannot implement it safely.

## Product behavior

| State when the unique grant is applied | Result |
|---|---|
| Active current level is higher than reward | Keep current higher level; add the reward duration to its existing expiry |
| Active current level equals reward | Keep that level; add the reward duration to its existing expiry |
| Active current level is lower than reward | Upgrade to reward level using the existing VIP expiry composition; preserve remaining entitlement time |
| No entitlement / expired valid entitlement | Activate the configured reward level and duration under the existing VIP model |
| Same grant retried | Return its original receipt; do not change VIP again |

Never downgrade, shorten an existing entitlement, or create a pending lower-level VIP reward.

Product example: active Level 4 through October 20 plus Level 2 for 7 days results in Level 4 through October 27. These are illustrative dates, not changes to a real account.

## Current expiry contract — verified read-only

At 2026-10-06 14:38:17 UTC / 16:38:17 Europe/Oslo, a metadata-only Production SELECT inspected:

- `public.activate_vip_plan(uuid,integer,integer)`
- `public.set_vip_status(uuid,integer,interval)`
- `public.guard_profile_vip_authority()`

Definitions match the earlier saved function hashes. [Fresh evidence](evidence/vip-contract-readonly-2026-10-06.json) contains function definitions/ACLs only; no function was called and no user entitlement was read or changed.

For a valid active entitlement, both existing grant functions preserve the future expiry and add the granted duration. Therefore the current upgrade composition carries the remaining active time forward:

```text
effective_level = max(current_active_level, reward_level)
new_expiry = current_active_expiry + reward_duration
```

Read the current entitlement after acquiring the profile lock, not from the leaderboard snapshot or an earlier frontend read. Preserve the existing duration arithmetic; do not invent a monetary conversion, prorating, a second expiry timeline or a lower-tier queue. The current activate_vip_plan uses its server-side now() fallback only for absent/expired active status, not to reset the future expiry of an active entitlement.

The functions currently assign vip_number directly and accept no Competition grant key, so calling them with the raw lower reward tier could downgrade the winner and repeating a call could extend twice. An approved server-side adapter can calculate the effective tier and reuse the existing authorized activation path without changing its guard.

The verified upgrade-expiry composition above concerns valid active entitlements. This Product decision does not redefine disabled or inconsistent VIP states, and this documentation update makes no changes to their handling.

## Exactly-once logical grant

Use a durable award key based on frozen Competition ID, leaderboard mode, recipient, reward rule and reward ordinal. Exclude settlement-run ID, current VIP tier and retry count from the identity.

1. Validate the server-only grant authority and immutable reward package.
2. Serialize the unique award record. If it is already granted, return its saved receipt without invoking the VIP mutation.
3. For the same key with a conflicting user/tier/duration/package, reject the conflict; do not interpret it as a fresh grant.
4. Lock the current profile entitlement and compute the effective tier from current state. Concurrent legitimate upgrades/grants must not be overwritten by a stale read.
5. Apply the expiry extension through the existing authorized VIP path and write the grant success/receipt in the same database transaction.
6. Commit both, or roll back both. A failure before commit leaves no granted marker or extra VIP days. A retry after a successful commit returns the original result, even if later independent grants changed current VIP.
7. Keep an auditable receipt with original reward tier/duration, effective granted tier, prior/resulting expiry, grant identity, granted_at and settlement-run attribution. Attempts remain distinct from the unique economic grant.

Ordinary queued/retry states before first successful processing are operational states only. Never queue a lower-level VIP prize because the winner has a stronger active level. Review permission alone must not authorize granting; preserve guard_profile_vip_authority and never spoof service-role claims.

## Required local verification — specified, not run

- Level 4 ending October 20 + Level 2/7 days => Level 4 ending October 27.
- Level 2 ending October 20 + Level 2/7 days => Level 2 ending October 27.
- Level 2 ending October 20 + Level 4/7 days => Level 4 ending October 27 under the current active-entitlement contract.
- Longer existing valid expiry is never shortened.
- Replay, concurrent same-key retries and retry after lost response add the duration only once.
- Failure/rollback between VIP mutation and grant receipt leaves neither committed.
- Distinct legitimate reward keys each extend once.
- A concurrent purchase/upgrade is preserved; effective tier is read under lock.
- Same key with changed tier/duration/recipient is rejected.
- No pending lower-tier reward is created for a stronger active winner.
- Direct client grant attempts remain denied.

## Scope and dependency

No VIP Product ambiguity remains for normal active entitlements. Existing Gift settled_at and Staff authority dependencies remain as documented in the [handoff](SECURITY-DEPENDENCY-HANDOFF.md); this decision does not authorize changing Security-owned objects or deploying.

The local Competition foundation now reserves a unique pending grant identity from frozen reward context and rejects conflicting reuse. It neither calls a VIP function nor marks a reward granted. This is reservation idempotency only: VIP mutation/receipt atomicity, concurrent entitlement changes and expiry behavior remain unimplemented and untested until the actual authorized adapter passes the cases above. No existing VIP object or Production entitlement was changed. See [local implementation checkpoint](LOCAL-IMPLEMENTATION-CHECKPOINT.md).

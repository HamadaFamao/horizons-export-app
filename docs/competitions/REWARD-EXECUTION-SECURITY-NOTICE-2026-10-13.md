# Competition reward execution — LOCAL Security change notice
Date: 2026-10-13
Base: b78a7ef94b0ab39125199d797fddbd39a1e4fdf8

The user authorized starting the proposed local reward implementation package. This candidate stays outside deployment migrations, HTTP routes, Admin buttons and application composition. No real data or Production connection is used.

## Changes described before implementation

- Add private reward reservations and immutable successful receipts for gift_acceptance_v1. Read closed acceptance_windows, accepted_results and frozen reward_tiers; never copy accepted_at into legacy strict-settled_at results.
- Durable identity: competition + board + recipient + frozen rule + reward ordinal. Attempts and token refresh never create another award.
- Add a restricted NOLOGIN/NOINHERIT/NOBYPASSRLS server role with EXECUTE on the new entry functions only. No browser/service_role grants, wallet/profile table privileges or JWT role spoofing.
- Require a verified Auth session, live refresh family, eligible actual Admin and explicit Competition review capability. Review capability alone does not authorize grants. This is a local authenticated server composition, not an approved autonomous worker.
- VIP: lock the current profile, compute max(active current tier, reward tier), call unchanged public.activate_vip_plan and append the receipt in the same transaction. Recheck authority after lock waits and before COMMIT. Preserve guard_profile_vip_authority, activation functions, ACLs and Staff resolver.
- Preserve existing VIP calendar-day/transaction timestamp arithmetic and database timezone. Canonical reward context formats closed_at explicitly in UTC; it does not alter VIP arithmetic.
- Replays return the original receipt. Conflicting expected context, deleted/missing recipients or inconsistent entitlement fail closed. No lower-tier pending entitlement.
- No Publish/Grant endpoint, scheduler, completed settlement marker or Production readiness claim is added. Tests use synthetic accounts and restored actual authority.

## Coins Product decision, received during implementation

The user selected: system promotional Coins with an approved budget per competition.

The implementation therefore adds an immutable local budget approval covering the configured maximum Coins liability, serializes debits against that budget, calls the existing public.ensure_wallet/public.add_reward, and writes an explicit competition_reward wallet event and durable receipt atomically. It neither deducts from an invented treasury nor labels the award as an administrative manual top-up. No existing Wallet function, ACL, RLS, conversion rate or Gift price is changed.

Budget/grant operations require the same trusted private host and eligible verified Admin; client and review-only actors cannot use them. The local settlement package approves budgets for frozen fixture cycles. Production publication must separately require approved budget before activation; this package provides no publication path.

## Unimplemented authority

Vehicle, Accessory, Profile Frame and Title/Badge have no canonical ownership/grant source in the archived full catalog inspected here. Their reservations remain explicitly authority_unavailable; no synthetic inventory or success receipt is created.

## Composition and evidence boundaries

- Archived A11 metadata is not a fresh Production audit.
- The full A11 fixture contains one legitimate Staff FK omitted by the old partial fixture. The new fixture checks exactly that additional FK and compares ACLs as sets, retaining all actual constraints/permissions.
- Existing A11/view hardening is applied unchanged in the final composition. Reward installation checks exact predecessor VIP/Wallet function definitions, owners and ACLs, and compares all pre-existing public/famo_private function and relation authority before/after.
- Historical accepted Product contracts remain unchanged. This new local candidate advances the former "VIP adapter not implemented yet" checkpoint; no Production adapter is connected.

## References

[Supabase functions and privileges](https://supabase.com/docs/guides/database/functions), [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html), and [Supabase changelog](https://supabase.com/changelog) were reviewed. Current HTTP TLS changes do not affect this local direct-PostgreSQL experiment.

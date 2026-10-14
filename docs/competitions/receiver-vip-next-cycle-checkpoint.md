# Receiver VIP next-cycle draft — 2026-10-14

Saved through the authenticated Championships & Rewards Admin UI as the existing Staff account. No Security, schema, application deployment, or permission changes.

## Saved draft
- ID: e71aa720-98de-4709-a20d-394ac1366733; state: draft; revision: 3.
- Title: Weekly Gift Championship · 19 Oct 2026.
- Schedule: 19–26 October 2026, Monday 00:00 Europe/Oslo; UTC 18 Oct 22:00 through 25 Oct 23:00 (DST transition, 169 hours).
- Receiver: rank 1 VIP 4; rank 2 VIP 3; rank 3 VIP 2; ranks 4–10 VIP 1. Every grant is seven days. No Receiver Coins.
- Sender tiers preserved: 10,000 / 8,000 / 5,000 / 3,000 Coins, VIP levels 4 / 3 / 2 / 1 for seven days. Maximum Sender Coins: 44,000. Saving does not approve or reserve this budget.
- Receiver coins_budget: 0 in the local specification describes only Receiver rewards, not the whole competition.
- Display limit remains 50; each side has ten prize positions.
- Featured Gift is Big Heart (id 2), selected by the existing rotation. Gift pool and override were not changed.
- Rules notes updated to describe the configured Sender and Receiver rewards.
- Weekly defaults remain revision 2, launch_enabled false; no template changes.
- Reloaded the Admin page and verified persisted revision 3 plus both reward previews. Screenshot: evidence/receiver-vip-2026-10-14/admin-saved-preview.png.

## Current Production Ruby Heart trial
Read-only verification after saving: active cycle 0a0226f9-89a7-4c54-ae57-2302b4c82cd5 remains revision 3, gift 90, ten accepted entries, zero stop records and zero award records. Its four Sender tiers and absence of Receiver tiers are unchanged. No stop, cancel, publish, start or grant was invoked for Production.

## Local verification
Command: node tests/competitions/receiver-vip-next-cycle.mjs
Result: 9/9 passed, exit 0. See evidence/receiver-vip-2026-10-14/results.json.
Uses disposable PostgreSQL, real local GoTrue/PostgREST and synthetic accounts. Applies existing A11 composition and trial adapters. The fixture uses Star gift id 2; it verifies gift-agnostic scoring and rewards, not Production Ruby Heart artwork. The local Quality gate configuration is disabled for synthetic Gift participation; this does not claim Quality Wizard verification.

Checks cover saved exact tiers, ordinary-user denial, stale revision conflict, access-token refresh, permission withdrawal, isolation from the current cycle/defaults, eleven ranked receivers but ten winners, atomic rollback on inconsistent entitlement, concurrent retry/idempotency, no Receiver Coins, higher/equal VIP extension and upgrades preserving remaining time. Only disposable local cycles were stopped and granted to exercise those paths.

## Scope and evidence
No product source or Security contract change was necessary. The Production write was only next-cycle draft creation and editing through the existing Staff-authorized UI. Read-only SQL independently verified persisted configuration. No real reward execution was used as evidence.

The floating Install help button overlapped Save at the existing narrow browser width; keyboard activation completed the same visible Save action. The native date control required keyboard input for its React value to update during automation. Neither issue required a product change for this task.

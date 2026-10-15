# Cosmetic Realtime: two-session local checkpoint

Base: 4a42745. Date: 2026-10-15. No cloud writes, deployment, real grants, purchases, or Ruby Heart lifecycle changes.

## Result

Two independent local GoTrue sessions used actual ProfilePage, UserProfilePage, ChatPage, LiveRoomPage and Inventory/Bag UI. Realtime ran from the existing pinned official Docker image against disposable logical-replication PostgreSQL and real PostgREST. The browser sessions used separate per-tab sessionStorage/Auth storage keys, with actual AuthProvider and page providers.

The baseline cosmetic reader was polling only. This checkpoint adds an opt-in LOCAL candidate for server-generated invalidation and keeps the 5-second disclosure lease and periodic authoritative fallback. Production does not install this adapter.

## Security changes explained before implementation

- public.cosmetic_invalidations: one owner-readable row containing only viewer_id and a random revision. RLS requires the authenticated owner and a live session. No user, anon or service_role write permission.
- famo_private.cosmetic_watchers: private, expiring subscriptions registered only after the unchanged cosmetic_appearance_read validates the context; target visibility and actual thread/room participation are checked. No client table access.
- New cosmetic_appearance_watch wrapper delegates to the original appearance RPC and renews authorized watches for 15 seconds. It returns the original DTO; socket payloads never authorize or contain cosmetic details.
- Internal triggers invalidate active readers after loadout/award changes, blocks, selected profile changes, room admission/bans/status changes. Privacy changes retire the affected watches, so hidden/blocked targets cannot continue leaking activity hints. Expired watches are cleaned during reads. Readmission/unblocking needs a fresh authorized read; fallback polling handles it.
- Only signal INSERT/UPDATE and the already-approved room events were added to the disposable publication. Private channel join policy binds the cosmetic topic to auth.uid() and session_ok(). No DELETE publication. Internal trigger execution is revoked from client roles.
- No existing grant, equip, Gift, Coins/VIP, Staff or disclosure function body was changed. This is a tested local candidate, not a Production migration or Production approval.

## Important fix from actual browser testing

The initial shared application socket did not deliver cosmetic events reliably in the actual pages while unrelated legacy public channels repeatedly retried rejected joins. A concurrent Node observer received the same database event, proving the server/RLS path worked. Early shared-socket failures remain in browser JSON and are not counted as successful Realtime UI checks.

The final adapter uses a dedicated official RealtimeClient for each Auth generation, carrying the actual session JWT. It does not admit rejected channels or replace Security responses. A new token/account retires the old transport; stale callbacks are ignored. The room boundary also rechecks approved_room_access on an invalidation, while keeping its normal timer.

## Verified evidence

Final isolated browser observations:

1. Initial visitor showed Aurora's frame and badge. Equipping the frame in Aurora's actual Bag reached Ocean's profile view: CDC counter 1, correct Sovereign frame.
2. Removing the badge reached Ocean: counter 2, badge removed and frame retained. Re-equipping advanced counter 3.
3. Removing Aurora's chat bubble reached Ocean's actual ChatPage: counter 4, only Ocean's bubble remained. Re-equipping restored Aurora's bubble.
4. Blocking reached the connected viewer: counter 6, zero frames/badges/bubbles. Unblocking resumed authorized reads.
5. A synthetic message sent from Aurora appeared in Ocean's actual room with the Sovereign frame, Star Keeper badge and Rose Whisper bubble.
6. Revoking Ocean's room admission reached its personal socket: counter 7, room denied state, zero decorations, no composer.
7. Refreshing Ocean's token and navigating to its allowed private chat left the new transport SUBSCRIBED with correct counterpart frame and both users' bubbles.

There was no paid private-chat unlock: stored synthetic direct messages were viewed. The room text send used the actual input. Fixture block/admission controls changed only the named synthetic rows. Voice/SFU was not provisioned and is not claimed tested. No physical-device or Production evidence is claimed.

## Automated verification

- 9 actual provider/session tests: independent Auth, equip/unequip CDC, block and no subsequent hidden-target hints, room revocation, transaction rollback, unauthorized/anonymous topics and REST/write boundaries, token rotation, actual WebSocket termination and automatic reconnect, old JWT after sign-out.
- 3 transport lifecycle unit checks: duplicate auth/no churn, fresh connection per token, stale/wrong-viewer callback rejection, switch/logout/disposal. These are unit transport mocks only; they are not Security proof.
- 8 appearance + 7 inventory + 11 design/catalog regression checks passed. Purchases remain closed.
- Total focused checks: 38 passed, plus direct ACL/RLS checks for anon/authenticated/service_role.
- Final actual Vite build passed (3264 modules). Asset hashes are recorded as local build hashes, not deployment evidence.
- Assertions over saved final browser DOM observations passed. Socket counters are actual CDC callback counts, not polling counters or fabricated progress.

The reconnect test originally used administrative disconnect(), which does not model an unexpected network loss. The corrected test terminates the owned test WebSocket and verifies the client's actual automatic reconnect. No sleep/timing workaround was introduced into application authorization.

## Reproduce / boundaries

Set COSMETIC_REALTIME=1 and run node tests/competitions/cosmetic-actual-pages-server.mjs. The pinned local containers start; the process prints the loopback origin and database port. Run node tests/competitions/cosmetic-realtime-sessions.mjs <origin> <dbPort> before signing in browser sessions (the test logs out its synthetic users). Open two local tabs and use different local sign-in buttons. Browser fixture controls are origin-checked and scoped to its synthetic users. Stop the owned fixture with stop on stdin or its loopback stop endpoint. No Production .env is loaded.

Candidate SQL is server/security/local-candidate/cosmetic-realtime-invalidation.sql. Formal migration/rollout, production-scale watch retention/load review, and any broader legacy-channel migration remain separate work. No Production cosmetics/Realtime grant is implied by this local checkpoint.

Official references consulted: [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes), [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization), [self-hosted configuration](https://supabase.com/docs/guides/self-hosting/realtime/config). Changelog Markdown fetch was unavailable; no dependencies or images were upgraded.

Evidence: [provider tests](evidence/cosmetic-realtime-2026-10-15/provider-checks.json), [browser observations](evidence/cosmetic-realtime-2026-10-15/cosmetic-realtime-browser.json), [ACL checks](evidence/cosmetic-realtime-2026-10-15/acl-checks.json), [chat](evidence/cosmetic-realtime-2026-10-15/cosmetic-realtime-chat-final.png), [CDC diagnostics](evidence/cosmetic-realtime-2026-10-15/cosmetic-realtime-chat-diagnostics.png), [revoked room](evidence/cosmetic-realtime-2026-10-15/cosmetic-realtime-room-revoked.png).

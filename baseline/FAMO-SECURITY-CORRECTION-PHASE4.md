# Famo Security Correction Phase 4

**LOCAL CANDIDATE — Cloud approval required. No deployment or Production mutation.**

Parent: `22bda150cd10a0b159b4c6fb0c26f599c246fa92` (accepted Phase 3B lineage). Branch: `codex/security-phase4`. The historical dirty checkout was not edited.

Migration: `20260930061631_security_phase4_content_authority.sql`. Cloud mapping: **NONE / NOT APPLIED**. **NO BLIND `db push`**. No historical migration is edited.

## Authority decisions

The three follow-up Product decisions are incorporated, not reopened:

- Normal Posts: installed `famo_private.shared_post_visible(bigint)` plus its installed bilateral `connections_allowed` semantics. The canonical helper body is unchanged.
- Saves: private, self-owned bookmarks; retaining a bookmark never grants content access.
- Voice Room chat: current `room_admission_access`, including its existing owner behavior. Discovery, moderator status and stale presence alone grant no chat history.
- AdminUsers moderation: existing `require_user_management_access` authorizes only explicit selected-user active-post inspection, creation and soft-hide. It does not change ordinary social reads.
- Public profile presentation remains available; self financial/account fields and raw authority fields are separated.

## Decision table

| Object | Installed exposure | Local correction | Compatibility / remaining boundary |
|---|---|---|---|
| `posts` | RLS disabled; broad client ACL; dormant staff INSERT exception | Canonical SELECT RLS, author-only mutation RLS, explicit writable columns and source/type/soft-hide guards | Active/public/audience/block/repost rules use the same installed helper; no generic staff exception |
| `post_saves` | RLS disabled; SELECT policy previously `true` | Self SELECT/DELETE; self + eligible post INSERT; no UPDATE | Inaccessible bookmarks persist until explicitly unsaved; historical saves never grant content |
| Definer Posts readers | Some omitted bilateral block/original-chain checks | `get_user_posts`, `get_home_feed`, `get_saved_posts`, `get_liked_posts`, `v_posts_with_stats` all gate canonical eligibility | Preserve response fields, ordering and pagination; repair grouping/ambiguous-column errors necessary to exercise those contracts |
| AdminUsers Posts | Client direct reads/hide; API failure fallback to direct INSERT; old nullable role check and UUID result variable | Guarded inspect/create/hide RPCs; old `admin_create_post` becomes guarded compatibility wrapper | Selected user is the object, never the authority; bigint result; actor-owned upload namespace; no arbitrary patch/hard delete |
| `v_user_profile_with_wallet` | Other users could receive Coins/Gems/account fields with presentation | Keep exact old column shape for self only; SELECT-only authenticated client access | AuthContext, AppHeader and own ProfilePage retain their self contract |
| `v_user_profile_public` | No separate current projection | Explicit presentation-only view, same profile-quality read gate | Other-user ProfilePage, Voice Room card and participant hydration use it; Level/XP/VIP retained |
| `v_live_room_messages` / base SELECT | Definer view and overlapping permissive policies allowed preadmission/deleted reads | Replace all five SELECT policies with admitted + undeleted read; view explicitly gates the same authority | Existing mutations, chat lock, moderation RPCs, Gifts and broadcasts unchanged |

## Posts authority and lifecycle matrix

| Actor/state | Read | Create/update | Delete |
|---|---|---|---|
| Anonymous | Only active public original chain; no fabricated block actor | No client mutation | Denied |
| Ordinary authenticated | Active chain; self/public/current followers/current mutual friends; bilateral block and suspended-profile rule | Own ordinary post creation; eligible repost with matching original actor and type; own caption/media/visibility/pin; own true-to-false soft-hide | Own eligible row only |
| Other-user known ID / saved / liked / shared reference | No extra authority | Cannot reassign author, set counters/timestamps/identity, forge event type, restore hidden state or edit another actor | Cannot cause another actor's cascades |
| Staff using normal Famo | Same social predicate as everyone else | No direct other-user write privilege | No other-user hard delete |
| Authorized AdminUsers workflow | Selected user's active posts only through inspection RPC, including restricted audience | Create for selected user; hide exact post only after target ownership match | No hard delete RPC |
| Trusted server/maintenance | Existing trusted access retained | Existing trusted operations retained | Existing lifecycle retained |

The canonical helper rejects missing/inactive originals, blocked relationships, cycles and chains beyond its existing ten-node bound. It is not rewritten. `is_public` remains an additional feed selection flag, not a substitute for `visibility` authorization. The author can create/edit their own intended content; generated identity, owner, counters, timestamps and repost identity are not client-updateable. Hidden rows remain absent from normal reads; no restore operation is introduced.

`increment_post_view*` now requires a current authenticated eligible viewer, and the cooldown form binds its supplied actor to `auth.uid()`. Its existing cooldown and arithmetic remain unchanged. New/changed privileged readers explicitly place trusted `public` before `pg_temp`; fresh schema guards prove clients cannot create objects in that schema. New privileged functions use an empty search path and qualified references.

### Saves matrix

| Operation | Authority |
|---|---|
| List save rows | `user_id = auth.uid()` only, even for staff |
| Save directly or through toggle | Current actor + canonical content eligibility |
| Unsave | Own row, including an inaccessible historical bookmark |
| Update/reassign another save | Denied |
| Read saved content | Canonical Posts predicate still applies independently |
| Display aggregate save count | Narrow `get_post_save_counts` returns eligible post ID/count only; no saver identities |

Home's former embedded Saves count would become a self count under RLS. Its paired consumer uses the safe aggregate RPC to retain the existing displayed total without exposing private save rows. Profile/Saved collection direct reads continue through RLS; RPC collection readers also apply the canonical predicate. The comment table receives a restrictive parent-read gate because its text is a direct content dependency. Like/share/report/Gift settlement behavior is not redesigned.

### AdminUsers contract

`admin_inspect_user_posts(uuid)` returns only id, type, caption, media URL, created time, view count and visibility. `admin_create_user_post(...)` accepts only bounded content inputs (including the existing video poster); `admin_hide_user_post(uuid,bigint)` accepts no field patch. All derive actor authority from the exact Phase 1 helper, including authoritative capability overrides, blocked account, Auth ban and active user-ban checks. Anonymous execution is revoked. The old nullable `NOT IN` check and UUID post-result defect are removed through the guarded compatibility wrapper.

The panel's ordinary View Post navigation still obeys normal social eligibility; privileged inspection is the explicit panel contract, not a general route exception. Existing notification triggers remain intact. No existing Posts moderation audit writer was present in this workflow; no new generalized audit system is invented.

### Delete/cascade inventory

Installed hard-delete FKs cascade Posts deletion to comments, likes, saves, shares, reports, views and post_gifts. `posts.repost_of` uses `ON DELETE SET NULL`. These definitions are guarded and unchanged. Tests exercise all seven cascades and the repost SET NULL, while proving unauthorized delete cannot invoke them and synthetic wallet balances do not change. This preserves existing lifecycle, including a remaining repost's existing copied fields after original deletion; no tombstone redesign is introduced.

Notifications have logical entity IDs rather than a Posts FK; existing historical notifications are not deleted by this migration. No Posts DELETE trigger performs Storage cleanup. Soft-hide remains a row-state transition and does not delete media objects. No Production content, media or history is cleaned up.

## Profile / wallet classification

The exact field-by-field classification and six consumer contracts are in `tests/security-phase4/profile-fields.json`.

| Class | Fields / treatment |
|---|---|
| Public identity and intended demographics | id, profile_id, name, gender, age, from, bio, interests, avatar_url, occupation, lookingfor, living_in, country, marital_status, from_country_code, living_in_country_code, living_in_code, from_code, marital |
| Public status presentation | plan, verified, last_seen, is_active_at, last_seen_at, vip_number, is_vip, vip_until, level, xp |
| Self financial | coins, gems; no held-balance or wallet-ID column existed in the old view |
| Self/account metadata | settings, referral_code, referred_by, search_tsv, created_at, updated_at, is_blocked, is_agent |
| Self authority; public display derived separately | isadmin, staff_role withheld from social projection; two small display enums preserve the distinct existing Profile and Voice Room badge mappings |

`public_badge` reproduces Profile's Manager/Admin/Mod mapping and its isadmin fallback. `room_badge` reproduces the Room card's previous staff-display mapping, including its generic Mod treatment, without exporting the raw staff value. Neither is an authorization input. Own AuthContext retains the old self-only authority fields for its existing UI; server authorization remains authoritative.

The active agency owner consumer calls guarded `get_agency_members_breakdown`; the public consumer uses `get_agency_members_public`. Both remain unchanged. Unused legacy invoker `get_agency_members_list(uuid,uuid)` trusted a caller-supplied viewer against the combined view: client EXECUTE is retired, with no replacement broad wallet grant or copied economic calculation. No active call site uses it (the remaining component comment is historical).

## Voice Room chat and Realtime

| State | Database / view / INSERT delivery |
|---|---|
| Public/locked room discovered, guessed ID, stale legacy row or stale presence | No chat authority |
| Staff/moderator without trusted admission | No history or content payload exception |
| Current trusted participant | Undeleted room history; first 200 ordered by created_at; sender name/avatar and attachment preserved |
| Owner | Exact existing `room_admission_access` owner semantics retained |
| Leave, participant retirement or ban | Database read and existing INSERT subscription delivery retire immediately on authoritative state |
| Cross-room filter or deleted row | No protected payload |

Only messages among these targets are in the installed `supabase_realtime` publication. Posts/Saves are not published. The exact installed subscription filter validation and `realtime.apply_rls` are tested locally, including selected columns, INSERT, UPDATE, and FULL replica identity. RLS strips DELETE old_record to the primary key; it is not a protected history payload. The application subscribes only to INSERT and never renders raw callback payloads. No claim is made that RLS suppresses every provider-level DELETE bookkeeping ID or invalidates a socket itself.

The dedicated client reader starts only for the matching admitted actor/room, checks current server admission before and after history reads, refreshes after INSERT, retains the 5-second polling fallback, and fences in-flight results on teardown. Leave retires it immediately. A failed/revoked admission or read closes its channel and clears protected messages; re-entry is required to restart a retired reader. Server revocation stops new delivery immediately; clearing an already rendered local history occurs on the next bounded admission check. No previously delivered message can be retroactively undisclosed.

General room broadcasts, message sending/moderation RPCs and chat-lock behavior are unchanged. No room/LiveKit connection, four-device run or Production websocket test was used.

## External sharing

`get_shared_content`, social-preview and social-image implementations are unchanged. Anonymous public/active original-chain resolution is tested in PostgreSQL; the existing preview handler is tested with synthetic responses for private, inactive, unavailable, mismatched-ID and wrong-kind content, and safe generic fallback. No browser token/cookie or privileged key is used by the preview test. Private text/media/author data is not returned merely to create a preview.

## Verification and provenance

See `tests/security-phase4/manifest.json` for final hashes and counts; predecessor files contain metadata/definitions only, not Production user rows or secrets.

- Twelve exact predecessor groups cover accepted prior security/economy, content tables, readers, projections, full message metadata, schema/sequence ACL, RLS/force/column grants, indexes, constraints, triggers, publications and dependencies. Drift and reapply fail closed; migration timeouts: lock 5s, statement 30s.
- Disposable PostgreSQL 17 synthetic tests; actual installed Realtime authorization code, not a mocked SQL policy evaluator.
- Accepted Phase 3B and Phase 3A regression matrices replayed after the candidate. Prior tests remain unedited; adapters account only for the explicit reviewed deltas. Prior consumer tests retained.
- Final results: Phase 4 database 135 PASS; Phase 4 consumers 23 PASS; retained Phase 3B 305 PASS; retained Phase 3A 240 PASS; Phase 3A consumers 38 PASS. Scoped ESLint: 0 errors, 18 warnings. Canonical `node baseline/build.mjs` PASS (existing chunk-size warning); `git diff --check` PASS.
- Fresh read-only Cloud predecessor checks matched; Cloud remains at the predecessor state. Local PASS is not a deployed or physical acceptance claim.
- Gift recipient-credit definitions, formulas, existing catalogue availability/identity/prices, financial history and deferred counter authority are not changed. No real Gift/wallet operation occurred.

## Expected Advisor delta (not an acceptance shortcut)

| Finding | Current Cloud | Expected if this candidate is later applied |
|---|---:|---|
| rls_disabled_in_public | 3 | 1: counters remains deferred |
| policy_exists_rls_disabled | 2 | 0 for Posts/Saves |
| auth_users_exposed | 1 | Unchanged static finding; accepted Phase 1 authority is preserved |
| security_definer_view | 28 | May increase by one for the explicitly gated public projection; old gated views remain definer-backed |
| Function execution/search-path findings | Existing snapshot recorded | New bounded functions / old RPC ACL retirement may affect counts; review exact output after an approved rollout |
| Other warnings | Recorded baseline | No unrelated lint-clearing work |

Advisor output is a current read-only baseline, not an after-deployment result. Reference: https://supabase.com/docs/guides/database/database-linter

## Coordinated rollout and recovery plan — NOT executed

1. Obtain explicit Cloud/frontend approval for this exact checkpoint. Re-run every predecessor hash and source/artifact guard; stop on any mismatch. Do not repair historical migrations.
2. Apply only this named migration atomically through the approved migration mechanism; record the resulting local-to-Cloud mapping and hashes. Never use blind db push.
3. Deploy the paired frontend from the same checkpoint. Old social-profile/AdminUsers consumers can fail closed between database cutover and frontend update; coordinate the transition rather than widening grants for old clients. No Edge change is required.
4. Re-establish old Voice Room chat subscriptions/client state through normal re-entry/reload. Read-only verification must separately confirm installed ACL/RLS/definitions, current authority and actual frontend artifact parity. Physical media is not required by this candidate.
5. If migration fails, its transaction rolls back. After commit, prefer a narrowly approved forward repair. Do not restore broad RLS-disabled/grant/view exposure as an emergency rollback. A frontend rollback alone is not a compatible security rollback; keep affected panels fail closed until paired source is restored. Exact predecessor metadata exists for review, not an authorization to reapply it.

## Stop boundary

No Cloud mutation, deployment, real users/Posts/Saves/messages, financial transactions, provider resources or Git push. Local test databases/processes are cleaned; generated build output and logs remain outside tracked product files. Only local checkpoint/tag creation is authorized here.

**COUNTERS = DEFERRED**
**PIN STORAGE HARDENING = DEFERRED**
**ECONOMY DEFINITIONS = UNCHANGED**
**SECURITY CLOSURE AUDIT = NOT STARTED**
**GIFT RUNTIME R1 = NOT STARTED**

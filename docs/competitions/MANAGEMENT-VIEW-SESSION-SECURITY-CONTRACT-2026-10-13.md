# Management view session guard — LOCAL Security change

Scope authorized in this conversation: continue local Competition/Admin security work, explain Security changes before applying, use synthetic users, and do not touch Production. The exact three-view change was described before the candidate was executed.

## Confirmed predecessor behavior

On the complete local A11 + Competition/Admin stack at commit 803396866ef6116ba0df135e653ec6c26c801a93, real GoTrue logout left an unexpired access token able to read five synthetic user/email records through v_users_admin. A soft-deleted Auth account also retained that read. A profile-blocked Staff account still read three Staff records and Family management details. See evidence/management-session-2026-10-13/baseline-probe.json. These are local reproductions, not findings verified against Production.

## Additive change

- Add famo_private.management_session_active(), a private, argument-free, read-only predicate. It reads verifier-supplied claims; it cannot select another actor from client input or mutate Auth.
- Require consistent authenticated subject, non-anonymous identity, numeric unexpired token expiry, canonical session ID, an existing session belonging to that actor, unexpired session not_after, an active refresh-token family, an existing profile, and no account deletion or current Auth/profile/application ban.
- Add that predicate to v_users_admin, v_staff_users, and v_agencies_with_members_count. Keep the original user-management capability, Staff/self rule, and Family owner/Staff rule respectively. Preserve every column, existing view grant and owner, and security barriers.
- Retain all existing Gift, VIP, Staff resolver, budget, reward, worker and restricted Admin function definitions and ACLs. No new grant capability, public RPC, table grant, role, or client authority.

The predicate is a SECURITY DEFINER lookup because clients must not read auth.sessions, auth.users, refresh tokens or protected profile fields directly. It has an empty search_path, qualified relation names, no caller-supplied IDs, and no PUBLIC/anon execution grant. It lives outside the exposed public schema. Its boolean result only describes the calling session. Existing authenticated/service_role execute eligibility does not override the required authenticated actor/session or the original view capability checks.

## Revocation semantics

These reads authorize against the SQL statement snapshot and statement_timestamp(). A new statement after committed logout, account ban/deletion or permission withdrawal must return no protected rows (or an authorization error). This does not cancel already-running reads or erase information already delivered to a browser. Competition mutations retain the separate restricted Admin commit-time revocation fence.

Refresh retains access while the same session remains active; rotating an access token does not revoke that session's previous still-unexpired token. Local logout revokes only that session; global logout revokes all sessions affected by GoTrue. New sign-in still requires current permissions. Inactive/expired application bans do not create a permanent denial.

## Migration and rollback boundary

Run the immutable complete Competition/Admin package first, then install-management-session.mjs, before restricted credential activation and before additional schema slices. The additive manifest requires exact catalog fingerprint 0df3cd4c69248b9a271ca55d62240eb3 and validates the SQL SHA-256 and final catalog. Installation is one transaction, drift fails before writes, interrupted installation rolls back, and exact retry returns a no-op. Files remain outside supabase/migrations; nothing is registered against Cloud.

The complete package itself remains byte-for-byte unchanged. This additive candidate is not an empty-database migration or a Production installer. A rollback after deployment must be separately reviewed: restoring the earlier three definitions would reopen the demonstrated reads. Locally, dispose of the owned synthetic fixture instead.

## Remaining advisor interpretation

The ten owner-context views still produce eleven static errors, including the auth.users join warning. Do not suppress them or claim a zero-error security audit. Required owner-context projections remain for compatibility, private column redaction and existing aggregate/policy dependencies. This change closes specific revoked-session/account reads; it does not replace the legacy public discovery/profile privacy contract or every historical Admin RPC/table access path.

The seven unchanged flagged views retain their existing contracts: self-only wallet profile, Quality-filtered public profile/discovery, public active Family badge, membership-gated Family chat map, visible-post statistics, and admitted-room messages. Regression tests cover these paths. Broader legacy public discovery/block/deletion semantics remain separate review work; the Competition identity/private-avatar service has its own guarded contract.

## Authoritative references checked

- [Supabase sessions](https://supabase.com/docs/guides/auth/sessions): session_id checks against auth.sessions for sensitive operations.
- [Supabase sign-out](https://supabase.com/docs/guides/auth/signout): issued access tokens remain valid until their expiry.
- [Supabase advisors](https://supabase.com/docs/guides/observability/advisors): findings must be assessed against the intended access model.
- [RLS reference](https://supabase.com/docs/guides/database/postgres/row-level-security): default owner-context views and the security_invoker option.
- [Changelog](https://supabase.com/changelog?types=breaking-change): reviewed; no provider or library upgrade is part of this local candidate. Tests retain the existing pinned CLI/provider images.

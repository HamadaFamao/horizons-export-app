
# Paused Championship Admin release — 2026-10-13

User authorization: publish the Championship settings page; distribute access through the existing Staff Rewards permission, presented as **Championships & Rewards**. Leave the first cycle paused for the owner to configure.

The service exposes one authenticated Supabase/PostgREST RPC, public.competition_admin_settings(text,jsonb). It accepts only permissions, workspace, defaults, drafts and save. Staff membership plus the effective existing can_manage_rewards override/role default controls view/edit. Account 200152 already has effective Rewards access through its manager role; no new account grants or parallel capability flags are needed.

Security changes are limited to new private Championship foundation/settings objects, the authenticated settings RPC and the approved Accessory catalog-family constraint. Live auth.sessions, auth.users, refresh_tokens, profile blocks and bans are checked server-side. A deferred commit check locks permission/ban and identity/session sources and rechecks authorization before committing. Client data cannot choose actor/session or publish/grant authority. No service-role key or new database-login secret is introduced.

The former separate Competition capability bootstrap and hosted-login candidates remain local archived candidates. They are not part of this release. Existing Staff setter, Gift settlement, wallet, VIP, Rooms, identity and Staff fairness function bodies remain unchanged. This deployment is deliberately an incremental settings release; it does not install the broader experimental Gift/Room/worker stack. A later activation release must reconcile with this installed foundation rather than replay old complete-stack migrations.

Contract records:
- VIP COMPETITION REWARD CONTRACT = CLOSED
- ROOMs LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM
- gift_acceptance_v1 remains the accepted future scoring contract.
- Weekly calendar: Monday 00:00 Europe/Oslo to the next Monday, including DST.
- launch_enabled=false; no launch setter, worker, budget approval or reward execution endpoint.
- Initial configuration and Gift pool are empty. No competition cycle is created by deployment.

Frontend release is composed from the exact published Staff source dpl_HQVGiEFERbT4Nx2RNMPQNvaKpJWf, whose 137 built artifact hashes matched before modification. Only src/App.jsx, AdminLayout and AdminStaff are patched outside the Competition feature directory. /admin/rewards redirects to /admin/competitions. The hub has a separate Weekly Gift card and supports future competition cards.

Validation: 14 checks passed using real local GoTrue HS256 sessions, PostgREST and a disposable PostgreSQL target metadata overlay; 696 existing shared function definitions/owners/grants stayed identical. Checks include the actual Staff page grant, ordinary-user denial, override vs role inheritance, revocation before commit, refresh/logout/block, lost-response retry, conflicting retry, Oslo DST/rotation, Admin state continuity and account isolation. Arabic/English layouts at 320/390/1280 have no horizontal overflow or out-of-bounds fields. Browser screenshots use synthetic accounts.

The new RPC translates serialization/conflict failures to PT409. Raising 40001 directly through PostgREST caused repeated retries until session expiry in the initial experiment. The corrected request returns one conflict response without mutating the saved revision.
Reference: https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b

Migration: supabase/migrations/20261013195134_competition_admin_rewards_paused.sql (CLI-generated name).
Compiler and source hashes: server/competitions/paused-release/manifest.json.
Source builder: server/competitions/paused-release/build-frontend.mjs.
Evidence: docs/competitions/evidence/paused-settings-2026-10-13.

Rollback: restore the verified previous Vercel deployment. Keep saved configuration private; revoke authenticated EXECUTE on public.competition_admin_settings(text,jsonb) if the settings service must be disabled. Do not drop saved configuration or replay full-stack migrations.

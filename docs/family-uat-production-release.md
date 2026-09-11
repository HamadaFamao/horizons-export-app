# Family acceptance fixes — Production release

**Deployed successfully on 11 September 2026. Ready for real-device acceptance.**

- Production: https://getfamo.com
- Implementation commit: `844fd4e02a82f4b10e3aea34e523c1aac9019061`.
- Vercel deployment: `dpl_9XfbrVbA5hQxwP7YGWAg9kxRi9rS`.
- Immutable deployment URL: https://famo-ax2kxfe3l-famomediaproduction-1558s-projects.vercel.app
- Vercel status: **Ready**, Production target, `getfamo.com` alias verified.
- Release folder: `.vercel/family-uat-release/`.

## Results

| Verification | Result |
| --- | --- |
| Vite build and PWA generation | PASS: 2,974 modules, 26 precache entries |
| ESLint, application source and new test scripts | PASS: exit 0 |
| JavaScript regression suite | PASS: 112 passed, 0 failed |
| Isolated PostgreSQL/PGlite migration checks | PASS: 11 passed, 0 failed |
| Deployed HTML, JS, CSS, logo and PWA assets | PASS: eight files match the reviewed SHA-256 values |
| Profile, HQ, Studio, Messages, Home and auth callback routes | PASS: six routes return 200 and the correct app entry |
| Production fresh Google login as Joe, profile 200152 | PASS |
| Profile button says exactly Family | PASS |
| Joe sees Famo1 and Family Leader | PASS |
| Profile → HQ → Studio → HQ | PASS on Production |
| Reload Studio and Headquarters after fresh login | PASS on Production |
| Former leader Hamada, profile 110966 | Ordinary Family member; no leader dashboard, invitations, join decisions or member-removal controls |
| Browser errors during final Production journey | None in the captured error log |

The first navigation in an already-open browser loaded its previous PWA shell. A subsequent normal reload loaded `index-46dea87e.js` and the Family label. If a device still shows the old label, reload or close and reopen Famo to finish the existing PWA update.

## Database release

Applied only `supabase/migrations/20260911172037_family_leader_transfer.sql`, following the user's explicit approval of its database/access-control scope. Supabase MCP recorded this deployment under migration version `20260911194451`, name `family_leader_transfer`. These identify the same applied migration; do not run the local file again or bulk-push unrelated pending migrations.

File SHA-256: `F13CA0C7709E41BCB2839B39D3E4AB3927A3D19A36371EBC22EEF8E5FA3F4A52`.

Live verification confirms Joe is both the canonical Famo1 owner and an active membership owner (`left_at = null`). Ownership lookup, active-Family lookup and the legacy membership view return the same Family ID. Famo 2 remains consistent. Hamada retains ordinary membership; his owner lookup returns none, private member breakdown returns no rows, and the member-removal RPC returns `not_owner`.

The atomic transfer RPC, both guards and the two Realtime publication entries exist. Direct authenticated ownership updates and anonymous transfer execution are denied. The Manager same-leader RPC path passed a live transaction test that was rolled back; no real person's ownership was transferred for testing.

Post-release advisors no longer flag disabled RLS on agencies. The new authenticated SECURITY DEFINER RPC is intentionally callable through the API and checks the caller's protected Manager role internally; anonymous execution is revoked. Its advisor warning was reviewed against these checks and the permission tests. [Supabase advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable). Existing unrelated project-wide advisor findings remain outside this release.

## Scope and provenance

The approved HQ/Studio design, artwork and motion are unchanged. No new room functionality was built. No unrelated migrations, Edge Functions, Storage settings or financial-data migration were deployed.

The static release was built from the reviewed workspace, which contains pre-existing uncommitted work. It is not claimed to be a clean-commit-only build. The Family implementation commit excludes that unrelated work; the mixed MessagesPage file was staged only for its Family changes. The release folder preserves the reviewed worktree patch/status and a SHA-256 manifest for all deployed static files.

Published assets: `index-46dea87e.js` and `index-9141fbd1.css`. The JS SHA-256 is `b5498a13ef2d74cf23b505f5fe15366a14f92d04260442e939812b39ce5758d0`.

## Evidence and remaining acceptance

The release folder contains `deployment.log`, `vercel-inspect.log`, `production-verification.json`, database release/role checks, `security-after-scope.json`, build/regression/database-test logs, and Production screenshots `production-hq.png`, `production-hq-mobile.png`, `production-studio-mobile.png`. The narrow Production browser reported width 427px, with client and scroll widths both 412px: no horizontal overflow. This is browser verification, not a physical-device test.

The user will now perform real-device UAT on Production. A new committed ownership transfer between real people was deliberately not performed for testing; transfer/rollback/demotion and event/fallback behavior are covered by the isolated tests. End-to-end Realtime delivery during a new committed transfer remains unverified.

If a frontend rollback is required, retain the repaired ownership and database protections. Do not re-enable direct owner writes or remove authority guards. The older Admin transfer control is incompatible with the restricted write path; keep it unavailable until a compatible frontend is restored.

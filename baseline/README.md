# Famo Canonical Source Baseline — 2026-09-27

SOURCE BASELINE COMPLETE. Local-only baseline; no deployment is authorized.

## Reproduce frontend

Use Node 24.14.1 / npm 11.11.0 and the committed package-lock.json. From repository root:

    npm ci --ignore-scripts --no-audit --no-fund
    node baseline/build.mjs

The builder uses only reviewed browser-public compile inputs in baseline/public-build-inputs.json (Supabase anon-role public key, public endpoints). No .env, session, privileged key or browser profile belongs in this repository.

The original package build wrapper references an absent optional generate-llms.js; product source is unchanged. This recipe invokes its actual Vite production build phase directly. Recorded clean build: all 123 output files byte-identical to the saved deployed release; live HTML/main JS/CSS/SW/manifest also match. Installed dependencies and dist are excluded from Git. Backend source parity is established, not a fresh provider bundle/deployment claim.

## Database safety

**Do not run blind db push.** All 106 applied migrations have proven provenance, but 35 local filenames differ from Cloud history. Already-applied migrations must not be reapplied. Historical version mapping requires reviewed reconciliation before an automated db push workflow. No historical filenames or Cloud records were changed. Read manifests/MIGRATIONS.md and SHARED-CONTENT-PROVENANCE.md. No fresh-database replay was performed.

## Scope

The product manifest is the exact reviewed source allowlist. Superseded Broadcast Entry and unpublished Visual Area variants, diagnostic runners, browser profiles, sessions, caches and bulk evidence are excluded and preserved separately in the original workspace. See manifests/superseded.json and unpublished.json. The deployed versions of files with historical variants remain canonical.

Guest invitations/requests/acceptance are already server-restricted during paired/setup/countdown/battle/final10 (paired=setup, final10=battle); invited but unaccepted is not the same state. Existing Host-only PK gating and authorization remain unchanged. Later Guest-control UI polish is not implemented.

PK Gate 2 remains CONDITIONAL; public release remains blocked. No Phase 2, Team PK or UI changes are included.

## Git and release boundary

This commit/tag is local only. The preparation worktree uses a rejecting pre-push hook and disabled push URL. Do not bypass these controls. A future remote push requires separate user approval and deployment/CI review. No deployment workflows are included; Vercel runtime config is preserved as source, not invoked.

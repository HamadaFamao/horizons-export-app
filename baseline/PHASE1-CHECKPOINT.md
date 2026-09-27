# Accepted Phase 1 checkpoint — 2026-09-27

User accepted Viewer Feed, Mini Player, silent Home Preview and Live ended. The retained broadcast needs no duplicate Home Preview; a different eligible Live may use the single silent Preview. All accepted Phase 1 source is listed by path and SHA-256 in manifests/PHASE1-PRODUCT.json.

Deployment already verified: dpl_Lwemteg33mFzr4Yrh1hBCTFWTrZ4, main index-895be767.js, CSS index-6bba43ad.css; famo-live v28. Closure rebuilt all 123 static assets byte-identically to the deployed package and freshly checked live HTML/main JS/CSS/SW. Fresh backend source matches after CRLF/trailing-whitespace normalization. No deployment or database/QA mutation was performed for this checkpoint.

## Migration mapping — DO NOT RUN BLIND db push

| Local source | Cloud applied version | Comparison |
| --- | --- | --- |
| 20260927155738_broadcast_retained_viewer_silent_preview.sql | 20260927161151 | Exact SQL after LF/outer whitespace normalization |
| 20260927185845_broadcast_viewer_context_resume.sql | 20260927190626 | Exact SQL after LF/outer whitespace normalization |

These extend the historical mapping in manifests/MIGRATIONS.md. Already-applied migrations must not be reapplied. Reconcile version history before any future automated db push. Historical filenames and Cloud ledger remain unchanged.

## Boundaries

Six-account QA only; public release remains blocked. PK Gate 2 remains CONDITIONAL. No Team PK, Phase 2, or global visual polish is included. Local commit/tag only; no remote push.

Diagnostics, database test clusters, results, traces, session files and browser profiles remain outside product source. Existing dist/dependencies and Supabase CLI cache are ignored. Evidence is preserved separately under the Codex visualization directory (phase1-viewer-resume and phase1-checkpoint), and the historical dirty workspace is untouched.

Reproduction uses the canonical README recipe and unchanged lockfile. See the explicit Phase 1 manifest for the complete reviewed product-file list. No physical acceptance matrix was repeated for closure.

Closure source checks: build and diff checks passed; scoped ESLint returned zero errors and five hook-dependency warnings in useLiveViewerFeed.js/BroadcastPage.jsx. These are recorded without changing accepted behavior during closure.

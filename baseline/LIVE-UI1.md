# UI-1 — Live shell and Host presentation (local checkpoint)

Status: LOCAL IMPLEMENTATION VERIFIED; not deployed and not physically accepted.
Base: 55a081bb904dddbdad1ddf92da0c361019fe46dc. Branch: codex/live-ui1-host-shell.

## Changes
- Extracted the existing top identity/navigation into LiveShellHeader; compact avatar/name, LIVE clock, connection marker and Studio entry. Narrow mobile rules preserve branding and readable clock; desktop preserves the existing bounded video/conversation layout.
- live-shell.css groups existing device controls, de-emphasizes the already QA-authorized PK entry and gives shared tools a consistent header/body, safe-area bottom sheet and bounded desktop panel. No video dimensions/object-fit/composition algorithm changed.
- Filters now use BroadcastToolsSheet and the same primary panel state as other tools in preparation and Live. Existing runtime registry, choices, previews, intensity/reset and processing are unchanged.
- Composer/nav are visually suspended behind primary tools; emoji popup closes when another tool opens. Chat state/subscriptions and draft are retained.
- Studio groups Camera & Audio, Presentation, Audience & People, Channel. Stage Composer retains all six layouts, both modes, rail position and seat actions.
- Requests precede discovery. In this Live uses authoritative audience snapshots and existing paginated audience action, regardless of friendship; pending requests/invites, Host and occupied seats are excluded from duplicate discovery. Invite people retains existing friend/search UI. No automatic seat placement.

## Existing server contract / safe boundary
broadcast_audience returns admitted joined connected viewers filtered by broadcast_allowed and collaboration_allowed (20260920183246). guest_invite in the current canonical API requires Host/moderator, Guest-enabled channel, seat capacity, connected Host, collaboration/access authority and rate limits. PK/context wrappers remain unchanged. No friendship predicate exists in guest_invite.
The list is discovery, not a durable eligibility grant: source state may change between display and click. The existing guest_invite/accept path revalidates and displays existing errors. No server gap requires a migration. Existing audience pagination (100) is reused; no private table access or new client authority.

## Verification
- Scoped ESLint: zero errors.
- Canonical node baseline/build.mjs: PASS.
- git diff --check: PASS.
- node --test tests/live-ui1/discovery.mjs tests/video-filters/compatibility.mjs tests/classic-public/http.mjs: 18 PASS.
- Isolated browser rendering of production Header/Stage/StudioTools/Filters/StageComposer/StageDiscovery/ToolsSheet at 320, 360, 390, 768 and 1366 px: 20 panel geometry/open/Escape-close checks PASS; non-friend invitation emits only existing guest_invite with exact viewer ID.
- Browser harness substitutes network APIs and uses mock camera-off state; all external requests blocked. Screenshots are presentation evidence only, not live-stream, real device keyboard or physical acceptance. Chat dock in that harness is representative; its runtime is not claimed end-to-end verified. Broken placeholder artwork in screenshots is a harness asset restriction, not camera evidence.
- No changes to Supabase functions/migrations, media pipeline, BroadcastStage, Filter compatibility, Live Ended, Viewer Feed/Mini, PK/Team source, authority, Music or economy.

## Preservation and closure
Earlier Music deployment mapping and deferred Filters investigation/tests are preserved in this checkpoint; they do not add runtime Filter support.
Music local 20260929090707 -> Cloud 20260929093626 already applied previously. NO BLIND db push; never reapply.
S7 android8-chrome101-readback remains excluded; Farah Android10/Chrome153 UNVERIFIED and deferred until bounded functional device access.
External UI harness/screens/results remain outside runtime and Git; local verification server stopped after review. No Cloud mutation, deployment, QA changes, real Gifts, media tests, push or UI-2.
Next approval: physical/local visual review, then explicit frontend deployment approval for the exact UI-1 checkpoint. No backend deployment or migration required.

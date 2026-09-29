# Live UI-1.1 - local visual candidate

Baseline: `b22228f08fa7704c1a6bc8a17a24a7ea2843cd3c` (accepted deployed UI-1).
Status: LOCAL VISUAL CANDIDATE. NOT DEPLOYED. Final visual review requested.

## Presentation scope

- One compact composer dock: Global / Guests / Share / More above Emoji / message / Gift / Send.
- Global remains the existing paid action (100 Coins, existing cooldown); Welcome remains in the chat stream. No messaging code path or RPC changed.
- More reuses Studio controls according to the current role. Camera, microphone, flip, Audio, Filters and Stage callbacks are unchanged. Pre-live/legacy navigation retains access to More.
- The existing QA PK entry is rendered into More with a React portal. TeamPkAssembly stays mounted; its polling, state, invitation and authority contracts remain intact. Opening the existing lobby closes More.
- Viewer Follow/Save reuse the original boolean callbacks and busy state, with icon-only accessible controls in the identity header.
- Emoji opens above its composer; Escape dismisses the tray. Gift entry has a distinct restrained gold treatment.
- Composition CSS reserves conversation space in multi-person layouts, including desktop Bottom Rail. Stage participants remain the same keyed components; ownership, delegation, order and media are unchanged.
- Desktop has a bounded contextual side panel only when requested; closed tools do not reserve a right rail.

## Verification

- `node --test tests/live-ui1/discovery.mjs tests/live-ui1/interaction.mjs`: 10/10 passed.
- Scoped ESLint on the eight changed JSX files: zero errors; six existing BroadcastPage hook dependency warnings retained (no lifecycle dependency changes in this task).
- `node baseline/build.mjs`: passed with canonical public build inputs.
- `git diff --check`: passed.
- Local browser harness: 13 interaction/bounds assertions, no page errors. Includes actual Follow/Save clicks, role-specific More, draft retention, Emoji dismissal, existing PK entry portal/lobby handoff, and sheet bounds.
- 90 geometry cases: five widths (320/360/390/768/1366), six accepted composition modes, 1/2/4 guests; no measured guest overlap with header, conversation or composer.
- 17 requested screenshots: 12 mobile (390px) and 5 desktop (1366px). Harness uses actual presentation components, local illustrative stills and existing emoji artwork. Network authority is mocked and mutations blocked. This is not physical-device, live media or server authorization acceptance.

Review harness and evidence are kept outside product source in the task visualization directory `ui11-review`. They are not included in this checkpoint or Production build. The final local review server is stopped after capture.

## Unchanged boundaries

No backend, SQL, migration, Cloud flag, API, authorization, lifecycle, Guest acceptance, Stage authority, media/filter processing, Follow/Save data, Global settlement, Music, Gifts/economy, Mini/Preview, Friends Beta or PK/Team contract changes.
Classic Live remains public under its existing deployed authority. Music and filter compatibility remain as previously deployed. Team PK remains frozen / QA only; Four-Host Stage 2 remains deferred / unverified. No UI-2 work.

Historical migration mappings and the NO BLIND db push warning remain in force. This task does not apply or reconcile migrations.

## Final visual polish checkpoint

- Tightened the existing shared bottom interaction zone and clarified the Global Message label, retaining a compact accessible label at 320px.
- Added a subtle Host welcome chip in the existing chat flow; message lifecycle is unchanged. Refined chat text, avatars, spacing, and composer controls without adding a permanent chat panel.
- Rebalanced Studio tool density and reduced the PK entry's visual emphasis. Follow/Save behavior and accessible names are unchanged.
- Reorganized only the Global Message editor presentation to show the existing 100-Coin cost and 100-character count clearly; send, clear, template, cooldown, authority, and economy callbacks remain unchanged.
- Refined one Guest tile's mobile proportion and prevented measured Desktop conversation overlap with a Guest in duo/grid layouts.
- Final local review produced exactly six requested screenshots outside product source under `ui11-final-polish`; responsive collision checks covered 30 role/layout/width combinations at 320/360/390/768/1366px with no horizontal overflow or tested overlap, and no page errors. This is mock-only evidence, not physical acceptance.
- Final scoped tests: 11/11 passed. Scoped ESLint passed. `node baseline/build.mjs` passed. `git diff --check` passed.
- No backend, SQL, Cloud, deployment, device, media, Gift, authority, or lifecycle changes. This checkpoint remains local and awaits final visual approval.

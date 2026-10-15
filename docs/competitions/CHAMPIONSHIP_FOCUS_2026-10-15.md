# Championship compact leaderboard release — 2026-10-15

Deployed the compact detail page and read-only identity latency improvement over Production baseline ef96a21 (cosmetic release). Ruby Heart remains Live; no round ending, grants, purchases, database migrations or economy changes were performed.

## User-visible changes

- Removed the story/ONE GIFT intro, timestamp toolbar and verbose leaderboard heading.
- Moved How it works into the smaller Gift banner. Countdown, full title and Gift image remain visible.
- Shortened Sender/Receiver tabs; replaced the wide own-rank banner with Your place in the championship and compact controls.
- Kept row-level prize markers, Top 50 versus configured winners, privacy loading/error states and accessible descriptions.

## Identity implementation

The REST member caller previously serialized three provider checks and two database reads. Each read now joins its independent provider check and database read, with both stages still sequential relative to each other. It waits for all results, rejects failures or changed principals, discards the first read, and returns only the second read. Every check remains; mutation pre-commit ordering, SQL/RLS, worker scope, net exposure probe, no-store behavior and media before/after checks are unchanged.

The Security implementation change was explained in commentary before implementation. No authority migration was required.

## Validation

64 focused checks passed: design render 11; progressive leaderboard/profile links/read retry/media inflight 18; read pipeline 10; actual isolated GoTrue/Postgres/Storage identity-profile REST integration 25. Production build passed.

The native integration suite covers privacy/block/delete, logout/refresh, worker withdrawal, image replacement and read races, shared-profile source, and exposed-net rejection. Its current result is identity-auth-results.json.

The pipeline timing diagnostic is synthetic; it is not a measured Production speedup percentage. Live browser verification confirms names/photos resolve in both tabs, but cold-start and slower-network latency was not benchmarked.

## Production browser evidence

Loaded script verified: /assets/index-71e640ab.js. The first reload retained the previous browser-cached script; a fresh navigation loaded the new bundle. No browser storage or session was cleared.

At 390x844, Sender banner height was 171.85px and first podium card started at y317.85, ending y624.75. Names and all 12 rendered leaderboard images (avatars plus artwork) loaded. Screenshot shows podium plus ranks 4-6 without prior scrolling.

At 320x700, Receiver banner height was 166.85px; first podium card y312.85 to596.85. Names for all six competitors resolved; all nine rendered images loaded. No horizontal overflow. The unranked signed-in session correctly shows a dash for its own rank. Synthetic local own ranks 57/7 were separately checked.

At 1280x900, banner height205.4px, first podium card y358.4 to739.5, no horizontal overflow. Browser viewport reset after verification. Screenshot includes rank4 and the start of rank5.

Snapshots are in evidence/championship-focus-2026-10-15. The existing global floating Install help button remains visible.

## Release and rollback

Deployment: dpl_CouTxp5SXXB6Ko9H3XkzEKvMQ6QF (READY), alias getfamo.com.
Rollback: dpl_33XrPr4SjtsSaQPMksysKpyvReNU.
Main SHA256: 6dbbc299464e6595519dbf64e28e1c398a57a339f332dc6fa6984dbfb0f22d26.
CSS: /assets/index-89b2a6fb.css, SHA256 89b2a6fb73a1c313ad8ae86780936b3c0ea83cf965ef5f066cbd308609964f63.

The release manifest records 179 exact package files. Alias guards ran before upload and creation. All other API/config/package files were preserved; only competition-identity API was rebundled. Cleanup cron remains 17 3 * * *. Served route/asset checks passed; route HTTP200 alone is not proof of signed-in Admin workflows.

Tag: championship-focus-production-2026-10-15.

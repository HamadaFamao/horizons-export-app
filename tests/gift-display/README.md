# Gift display Production-isolated verification

Base: 662cfdaf225c2adbc0c4b1eee1faf41c15d62ffa.
Approved presentation source: cfcc5994d3b5335c2691cee1a2aa1b3fdc00e881.
The eight runtime files are byte-identical to the accepted display source. No manufacturing history, catalog entries, assets, Admin, SQL, Storage or provider changes are composed.

Run `node tests/gift-display/test.mjs` for confirmed-event and queue regressions. Set `FAMO_GIFT_REVIEW` to a local evidence directory, then run `node tests/gift-display/preservation.mjs` for current-Production preservation comparisons.

Browser fixture: set `FAMO_GIFT_FIXTURES` to a read-only QA asset root containing the existing `production/gifts` test media and `tests/gift-display/fixtures/lion` copies. Set `FAMO_GIFT_FORMATS` to the companion format-fixture directory (`still.jpg`, `still.webp`, `motion.webm`, `motion.json`, `motion.lottie`). Run `node tests/gift-display/serve.mjs`, open http://127.0.0.1:4318 and run checks at 320x568, 390x844 and 1366x900. These QA assets are outside the candidate source and deployment package.

The fixture uses the library ESM entry for lottie-react. Its browser UMD export requires bundler-specific default normalization; the previous esbuild fixture selected an object instead of the component. Production Vite handles that interop separately. No renderer change was made to fix the harness.

`room-queue.jsx` contains the exact Room lane JSX; preservation.mjs asserts source parity. Browser tests use simulated layouts and actual media/renderer, not authenticated Production transactions. Hidden-document and reduced-motion tests simulate the relevant browser signals. Physical device, live paid sends and production multi-client delivery are not claimed.

Build only with `node baseline/build.mjs`. Exact Git LF bytes matter for hash reproduction. The unchanged base reproduced all 123 reference artifacts. The final deployment package is built output plus unchanged Production social-preview/image handlers and routing; tests and fixture assets are not included. No deployment is authorized by this checkpoint.

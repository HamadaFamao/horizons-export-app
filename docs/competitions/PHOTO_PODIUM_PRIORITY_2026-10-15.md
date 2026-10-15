# Podium photo delivery priority — 2026-10-15

Focus: the first three competition photos on first open. No competition lifecycle, rewards, purchases, schema, account, credential or permission mutation.

## Change

The existing three-request media limit started lower-ranked images as each slot became free. Podium media now carries explicit priority through the component/adapter/source. Lower rows wait until every active podium media read has completed or failed. Metadata requests stay independent. Cancellation, per-token in-flight ownership and the original 30-second display expiry remain unchanged. No media or permission cache is added.

The source negotiates `Accept: image/webp, image/png`. The transport converts validated normalized PNG to a bounded 128px WebP for negotiated competition media only. The PNG digest check for stored private avatars still happens before conversion, and fresh provider/database authorization still happens after conversion before any bytes leave the server. Owner uploads and stored PNG/digests are unchanged. Older clients continue receiving PNG; newer clients accept either format and check magic/MIME/size. Responses remain private/no-store and now vary on Accept too. Unsupported negotiation uses PNG.

The sample photo fell from 13,521 bytes to 6,410 bytes (53% reduction). No permission check or SQL contract was removed.

## Verification

34 focused Node checks passed: podium wave scheduling, no starvation after a denied podium image, queued cancellation, independent metadata access, WebP bounds/metadata removal, PNG compatibility, MIME/magic rejection, post-read privacy denial, token/account isolation, retry behavior and source limits.

Five browser regressions passed for retained-image denial, account switch clearing, new-account-only projection, hidden-panel original expiry, and no expired image reuse.

Controlled browser comparison uses actual React/protected source/server transport with synthetic Auth 200ms, DB 400ms and Storage 100ms, shared 400Kbps wire and 600ms RTT. Both variants use the immediately preceding optimized authorization pipeline. The only differences are the client priority and negotiated WebP representation. Timings include image decode and exclude application download. These are local controlled measurements, not measurements on the user's cellular connection.

First run: Sender podium 4.762s to 4.141s, Receiver podium 5.270s to 4.113s. All six images 7.814s to 6.557s and 8.274s to 6.467s respectively. Additional run and live verification are stored beside this report under evidence/podium-speed-2026-10-15.

## Release boundary

Baseline getfamo.com deployment: dpl_FJrnVAigzMkkYjM6MZuhpZQKXdrY. Frontend is built on the exact previous production source with only three changed competition files. The previous backend bundle reproduces exactly using the prior two backend files. Only the identity API bundle and frontend assets may differ; cron and other API/configuration bytes are retained. Deployment guards fail on alias drift.

Runtime files:
- src/features/competitions/protected-identity-source.js
- src/features/competitions/CompetitorAvatar.jsx
- src/features/competitions/CompetitionViews.jsx
- server/security/local-candidate/normalize-avatar.mjs
- server/security/hosted-candidate/identity-transport.mjs

## Repeated measurements and final local checks

Three runs completed. Median podium: Sender 4.762s → 4.382s; Receiver 4.857s → 4.113s. Median all six: Sender 7.814s → 6.728s; Receiver 8.274s → 6.484s. Candidate podium range was 4.078–4.641s. Variation is retained in all three raw results; no claim of instant loading or an 8-to-4 second like-for-like podium improvement.

28/28 isolated actual Auth/REST/Storage tests passed with negotiated WebP, including bilateral blocks, deletion, image replacement, privacy withdrawal, worker withdrawal and actual logout during read. The additional 25 routing/identity/retry tests passed. Two historical assertions were corrected from two to the already-established three-request limit; no concurrency limit was increased by this release. Total focused Node checks: 59. Production build passed.

## Production verification

Deployment dpl_2pTs7zVq9wifpiQmZA9AV5kPRNxm reached READY on getfamo.com at 2026-10-15T17:58:07Z. Main script: /assets/index-74f42eac.js, SHA-256 4fd2e00465bcd6fc7b2bf970645369384029ff1a5a14730a85fc12c201cd059f. The browser initially retained the previous service-worker bundle; a subsequent reload loaded the verified new script. All six Sender images then decoded, including all three podium photos. Live observations are functional checks, not a controlled cellular timing measurement. Rollback remains dpl_FJrnVAigzMkkYjM6MZuhpZQKXdrY.

Live Receiver verification also passed: all six personal photos decoded, including the three podium avatars; current names and Live now status were visible. The loaded browser script matched the new release. Decorative frame images are excluded from the final podium-photo DOM counter.

Final counter-specific verification used `.champ-podium-entry .champ-avatar img` so decorative frames cannot count. The fourth run confirmed Sender podium 4.746s to 4.094s and Receiver podium 4.803s to 4.139s. Four-run median: Sender podium 4.754s to 4.2615s, Receiver podium 4.830s to 4.126s; all-six medians 7.845s to 6.6425s and 8.099s to 6.4955s. Raw measurements retained.

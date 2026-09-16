# External Sharing release

Historical release: subsequent Android testing rejected its visual previews. See [the actual-image/poster follow-up](external-sharing-posters-release.md) for current evidence, changes and acceptance status. The original report below is retained as release history.

## Scope and cause
Internal native cards and Phase A are unchanged. External Share previously sent `shareText` (which contains the URL) plus the URL separately. All canonical post requests were rewritten to the same static index.html, whose Open Graph tags were generic; its `/og-image.png` fallback was absent from the public assets.

## Implementation
- `externalSharePayload` sends concise non-sensitive text and exactly one canonical URL. Copy Link uses that same clean URL. No Share Sheet presentation or keyboard changes.
- Canonical `/post/:id` goes to a read-only Vercel Node function. It injects Open Graph, Twitter card, title, description and canonical tags into the exact Vite HTML shipped in that deployment. The same response is served to browsers and crawlers; application body and access routes remain unchanged.
- Uses existing `get_shared_content` with an anonymous key only. Never forwards cookies/session tokens and rejects service-role configuration. No migration, new grant, privileged credential or Phase A change.
- Public photo uses its original image. Video uses its existing thumbnail if valid. HEAD checks only the project's public Storage objects, without redirects, signed URLs, arbitrary hosts or downloading video. Bad/missing/oversized/nonimage assets use `/branding/logo-primary.png` (verified PNG 1024x1024). Current public videos #60 and #66 have no stored thumbnail: branded fallback is expected, not an actual frame. No video copy, poster generation or backfill was performed.
- Dimensions are included for the known fallback only; real images declare verified MIME type but no invented dimensions. Public title includes creator and content type plus caption when present.
- Hidden/private/friends/followers/inactive/missing/invalid/error paths return identical generic metadata, without author/caption/media. Existing resolver also checks repost originals. Server/CDN responses are no-store and reauthorize each request. External apps may retain their own previously fetched previews; Famo cannot retract those caches.
- Shared renderer and public-only resolver boundary can support future content kinds. Rooms, Podcast and Live rich metadata are not enabled by this release.
- Does not close broader deferred posts/Storage privacy work or change existing table/RLS access.

## Packaging and recovery
Release source: `.vercel/external-sharing-release/source`, isolated from the approved internal-sharing release (`3da38c00c67db2c2704fb2796223343dd2c16db5`). Only seven explicit implementation/test/config files overlaid; unrelated dirty checkout excluded.

Build with Vite, then package with:

`node tools/stage-external-sharing.mjs SOURCE BUILD SITE`

The packager emits static files plus `.vercel/output/functions/api/social-preview.func` using Node 22 and the same built index.html. Only public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are packaged; no service credential. Standard Vercel configuration also routes canonical posts to the function and includes the built shell.

No schema rollback is needed. Roll back only Vercel to the prior approved internal-sharing deployment `dpl_CEac5t3BRRZMMPmYtgp7snW528BK` / `https://famo-qru5hedp6-famomediaproduction-1558s-projects.vercel.app`, preserving all Phase A database protection. This restores generic external previews and the former duplicated external payload, but retains approved internal cards. Reload/reopen stale tabs after deployment or rollback; the existing Service Worker may require a subsequent reload once updated.

## Verification before deployment
- 36 Node regression/unit tests passed (16 external-sharing cases, 20 existing sharing/viewport/delivery cases).
- 30 local database checks passed after 32 Phase A migrations, including active private/friends/followers visibility, repost protection and internal-delivery regression.
- Six packaged HTTP integration cases passed against the existing anonymous Production resolver: public video #60, public photo #56, private/inactive #9, inactive #65, HEAD, rejected POST. No Production data modified.
- Vite/PWA build passed. Full isolated src ESLint: 0 errors, 105 pre-existing warnings. Server/package scripts passed Node syntax checks.
- Physical Android WhatsApp/Messenger testing is NOT possible from the desktop tools. Crawler HTTP probes and native payload unit tests are not equivalent to acceptance in those apps.

## Device acceptance
After reload/reopen, share public video #60 (or #66) to WhatsApp and Messenger: URL once, creator/video title, branded fallback because these rows lack posters. A video with a valid stored thumbnail should use that image. Share photo #56: actual photo. Share a restricted post: generic Famo only. Copy Link: clean `/post/:id`. Open each link: canonical post and existing access restrictions. Apps control whether/when a preview is displayed and may retain old URL previews.

## Release state
Production deployed successfully on 2026-09-16:
- Deployment: dpl_Gm728tCF1WPsmRHGfwXvZayNb57E (READY / production)
- Deployment URL: https://famo-cq2ua7hxt-famomediaproduction-1558s-projects.vercel.app
- Production alias: https://getfamo.com
- Main bundle: assets/index-f6ba7109.js; secondary: assets/index-92eea55f.js; CSS unchanged: assets/index-acebd954.css.
- Six artifacts (index HTML, both JS chunks, CSS, manifest, SW) SHA-256 matched the isolated build.
- 15 public HTTP crawler/browser probes passed: WhatsApp-style, facebookexternalhit and browser User-Agent, each across public video #60, photo #56, restricted/inactive #9, inactive #65 and nonexistent ID. Verified specific metadata, canonical URL, photo asset and generic non-leaking restricted response. These are HTTP simulations, NOT actual WhatsApp/Messenger acceptance.
- Three additional checks passed: valid fallback PNG response/type, canonical HEAD, rejected POST (405).
- Production signed-in browser: video #60 opens with creator identity; photo #56 opens; restricted/inactive #9 remains unavailable; approved Share Sheet/recipient list opens unchanged. Stale existing tab initially used 2a7904da; one additional normal Reload after SW update loaded f6ba7109.
- Browser Copy Link attempt was denied by the embedded browser Clipboard permission and correctly showed the existing friendly error. Canonical payload is verified by tests; actual Clipboard write remains for Android acceptance. Did not alter permissions, simulate a successful native share, or send an external message.
- Native Android WhatsApp/Messenger preview rendering, duplicate-URL presentation and successful Copy Link remain USER DEVICE REVIEW PENDING. No Android hardware is available through the tools.
- Production evidence: .vercel/external-sharing-release/production-verification.json; local integration: handler-checks.json; release scope: scope.json. These are local operational artifacts, not credentials in the commit.

Implementation and deployment are complete; Sharing final device acceptance remains open. Broadcast Core was not started.

## Platform references
- https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share
- https://ogp.me/
- https://vercel.com/docs/build-output-api/primitives
- https://supabase.com/docs/guides/api/securing-your-api

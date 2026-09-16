# External sharing: actual photo and video posters

## Acceptance state

This supersedes the image-preview acceptance assumptions in `external-sharing-release.md`. The previous release failed real Android review. This release is prepared for another physical Android WhatsApp/Messenger review; simulated crawler success does not establish provider rendering success.

## Evidence and root causes

- Confirmed: public video posts 60 and 66 had `thumbnail_url = null`. The shared uploader uploaded the video and inserted the post without generating a frame. No poster existed in their Storage folders. The previous metadata therefore used the Famo logo, not either video's content.
- Photo control 56 already returned a real public JPEG (161,289 bytes), HTTP 200, without authentication, a signed URL or redirect. We did not reproduce a general Storage authorization failure. Production returned the same initial metadata to browser, Facebook and WhatsApp-style User-Agents.
- Confirmed compatibility weaknesses: real images lacked OG dimensions; OG image tags began approximately 7 KB into HTML after inline scripts; original Storage responses carried `X-Robots-Tag: none`. These were corrected, but they are NOT conclusive evidence of the reason Meta omitted the photo. Provider cache/rendering decisions remain unobserved until real-device review. Vercel request logs did not identify an actual provider scrape with enough detail to prove rejection.

## Narrow implementation

1. Public video uploads through the existing shared `PostUploader` generate one JPEG from the selected local video, before any upload. Maximum 1200x630 / 250 KiB, contain-fit to preserve vertical content. The existing `posts` bucket stores it under the owner's `posters/` path; existing `posts.thumbnail_url` stores its URL. An unreadable frame or failed poster upload stops publishing, explains the error, and preserves the editable draft. No recording/transcoding service, UI redesign, new engine or new bucket.
2. Existing videos 60 and 66 received explicitly selected real frames. Post 60: football celebration, 60,698 bytes. Post 66: clear portrait at three seconds, 24,612 bytes; the dark one-second candidate was rejected. Both JPEGs are 1200x630. No video replacement or duplicate video upload.
3. Metadata uses verified binary image type/dimensions and appears immediately after UTF-8 in the initial HTML. Canonical URL and external sharing payload remain unchanged. No JavaScript execution is required.
4. `/share-image/post/:id/:sourceFingerprint` serves the actual image bytes from Famo's origin. It calls the existing resolver anonymously on EVERY request, accepts only this project's public Storage paths, disallows redirects, bounds downloads to 8 MiB and validates image bytes. It forwards neither user credentials nor Storage's crawler/cache headers. Both HTML and image handlers are no-store. No service-role credential is deployed.
5. Missing/private/locked/inactive/error cases remain generic Famo metadata and image. A previously public gateway URL is reauthorized and falls back after the post becomes private. Existing resolver checks, including protected repost originals, remain authoritative.

## Exact data/Storage scope

No schema migration, RPC, RLS, grant, trigger, financial value or Phase A change. Existing Storage permissions are unchanged.

Only these two `posts.thumbnail_url` fields were populated, conditional on public/active state, matching source and an absent thumbnail:

- 60: `a2ac8364-af05-415b-91a0-71cf9d9c4bed/posters/60-13c9f43b62b8e73abce4.jpg`
- 66: `9b0ad8f5-e457-464c-aa98-3640747af485/posters/66-3b66ab14565f74af5d2d.jpg`

Both paths are in the existing `posts` bucket. Source URL, owner, visibility and active state were verified unchanged. Re-running the backfill skipped both existing posters. Source/poster SHA-256, before-state and applied timestamps are retained under `.vercel/external-sharing-reinvestigation/posters/{60,66}.json`.

`tools/backfill-public-video-posters.mjs` requires explicit IDs; it prepares by default and writes only with `--apply` plus an existing trusted operator credential. It refuses invalid credentials, private posts, existing posters and concurrent source/visibility edits. Immutable, content-hashed uploads and conditional attachment make retries safe. No key is written to the audit or source. Other historical videos are not silently backfilled.

## Privacy and limitations

- This does not implement the deferred general Storage/privacy migration. Existing public Storage objects and previously cached public previews cannot be revoked by HTML metadata. We did not make a formerly private asset public.
- Private/friends/followers uploads retain their existing behavior and do not create a public poster here. Changing an older private video to public later may require explicit poster backfill.
- New videos need browser-decodable media. Browser frame extraction was exercised on both real source files locally; physical Android/iOS upload behavior is not claimed tested. A failed extraction leaves the draft unpublished instead of silently publishing without a poster.
- Failed attachment after original-media upload can retain an orphan object, as the existing upload flow already permits. No unrelated Storage cleanup/deletion was added.
- The gateway adds a small anonymous resolver/image request per preview. Metadata reads a bounded image prefix; it never downloads video. Browser image/video feed loading is unchanged.
- The gateway does not promise inline video playback in Messenger/WhatsApp. It provides a real representative image plus the public post link.

## Verification

- 53 unit/regression cases passed: 16 metadata/payload cases, 7 binary-image/gateway/frame cases, 10 shared-uploader cases, 20 existing sharing/viewport/message-delivery cases.
- 30 local database regression checks passed after the existing 32 Phase A migrations and sharing fixture. No new migration.
- 23 packaged HTTP integration checks passed against anonymous Production public data: browser/Facebook/WhatsApp-style requests, posts 56/60/66/9, slash/query normalization, image bytes/dimensions/hash, generic protected image, HEAD and rejected POST.
- Actual browser decoded both selected local videos: #60 produced 63,349-byte JPEG; #66 produced 30,020-byte JPEG; both 1200x630. This fixture uploaded/published nothing.
- Isolated Vite/PWA Build passed. Full isolated frontend ESLint: 0 errors, 105 pre-existing warnings. Scoped server/tools ESLint passed.
- Eleven scoped code/test/config files matched the isolated release source. All unrelated dirty workspace changes were excluded. Approved Native Cards, Messages, Realtime, internal sharing, request IDs and double-tap protections were not edited.

## Release and Production checks

Release source: `.vercel/external-sharing-posters-release/source`, copied from the previously deployed external-sharing source with eleven explicit overlays. Packaging uses `tools/stage-external-sharing.mjs`; Vercel functions run Node 22 with only anonymous configuration. Production verification details are appended after deployment below.

Deployed 2026-09-16:
- Production: https://getfamo.com
- Deployment: `dpl_9LbUVkSHJ8spvJRuSeon2A1vpqpv` (READY, production).
- URL: https://famo-mox3uzsp0-famomediaproduction-1558s-projects.vercel.app
- All 23 HTTP checks passed again on the Production alias. Actual photo 56: JPEG 500x500 / 161,289 bytes. Videos 60/66: JPEG 1200x630 / 60,698 and 24,612 bytes. Every gateway response matched its original stored image SHA-256. OG image tags now begin at offsets 558–574; no Storage `X-Robots-Tag` is relayed.
- Six Production artifacts matched the isolated build SHA-256: HTML, manifest, SW, main `index-44fd3cce.js`, secondary `index-c65cdcb8.js`, unchanged `index-acebd954.css`.
- The already-open browser initially loaded the previous SW-controlled `index-f6ba7109.js`. A second normal Reload loaded `index-44fd3cce.js`; no cache purge or permission workaround. Crawlers use fresh HTTP, not the browser's SW.
- Production browser opened videos 60/66 with their creator identity and photo 56 with its real image; restricted/inactive post 9 remained unavailable. The approved Share Sheet opened and loaded the existing friend recipients; no message was sent and no native Android share success is claimed.
- Evidence: `production-verification.json`, `production-assets.json`, `deployment.log`, `packaged-verification.json` in the isolated release directory. Real Android acceptance remains OPEN.

Changed files (only these are included in the release commit):
- `api/social-image.mjs`
- `server/socialImage.mjs`
- `server/socialPreview.mjs`
- `src/components/PostUploader.jsx`
- `src/lib/videoPoster.js`
- `tools/backfill-public-video-posters.mjs`
- `tools/stage-external-sharing.mjs`
- `tools/test-external-sharing.mjs`
- `tools/test-public-video-poster.mjs`
- `tools/test-social-image.mjs`
- `vercel.json`
- This report and the supersession note in `docs/external-sharing-release.md`.

## Android acceptance and cache refresh

1. Reload/reopen Famo so the current build is active. Share **each** of `/post/56`, `/post/60`, `/post/66` separately through Share externally into a new WhatsApp and Messenger message. Also test pasting the canonical URL alone to distinguish native share text from provider scraping. Wait for preview generation before sending.
2. Photo 56 must show its actual photo. Videos 60/66 must show the selected real frame, not the logo or an empty card. Open links and confirm the correct post. Test a protected post: generic Famo only.
3. Old sent messages may retain old previews. In Meta's Sharing Debugger, inspect the exact canonical URL and use **Scrape Again** if available. A successful debugger scrape is still not WhatsApp acceptance. No universal WhatsApp cache-purge API is claimed. Use a fresh message, not forwarding the old failed card. Image fingerprints changed automatically; no fake query-string version was added to user links.
4. If a fresh WhatsApp URL has no preview, record app/version, whether URL-only differs from Share externally, and whether its Disable link previews setting is enabled. This is a diagnostic question, not an assumption about the user's settings.

## Safe rollback

Promote the preceding known deployment `dpl_Gm728tCF1WPsmRHGfwXvZayNb57E` (`https://famo-cq2ua7hxt-famomediaproduction-1558s-projects.vercel.app`) using the normal Vercel rollback process. No database/RLS rollback is required. This removes the new gateway/generator; earlier metadata may still use the saved posters directly from Storage. Do not restore vulnerable Phase A permissions.

The two correct saved posters can safely remain. If a data rollback is specifically required, clear only this release's exact thumbnail URLs and matching original video URLs; never overwrite a later replacement. Run the following in one trusted transaction after inspecting affected rows. Keep image objects and manifests for investigation rather than deleting them:

```sql
begin;
update public.posts set thumbnail_url = null
where id = 60
  and media_url = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/posts/a2ac8364-af05-415b-91a0-71cf9d9c4bed/1789510599789.mp4'
  and thumbnail_url = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/posts/a2ac8364-af05-415b-91a0-71cf9d9c4bed/posters/60-13c9f43b62b8e73abce4.jpg';
update public.posts set thumbnail_url = null
where id = 66
  and media_url = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/posts/9b0ad8f5-e457-464c-aa98-3640747af485/1789521714486.mp4'
  and thumbnail_url = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/posts/9b0ad8f5-e457-464c-aa98-3640747af485/posters/66-3b66ab14565f74af5d2d.jpg';
commit;
```

The recovery SQL is documented, NOT executed. No unrelated feature or Broadcast Core work was started.

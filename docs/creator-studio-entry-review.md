# Creator Studio — Phase 1 local review

Status: architecture approved by the user; shared publishing engine retained.
Quick Voice is approved as Coming Soon and does not block this milestone.
This approval does not initiate deployment or the next visual iteration.

## Entry flow

- Home's Creator Studio card is now an active link to `/creator`.
- Home's plus button is New Post and opens `/new-post`, never the studio launcher.
- Creator Studio opens a Story workspace immediately, with ten top navigation links.
- Each studio has its own deep link, photography, context and in-page composer instance.
- Drafts survive switching studios while the page stays mounted. Hidden video previews
  pause. Drafts are not promised to survive navigation away, reload, or browser closure.
- `/create` and all existing Story World query links remain available as inspiration.
  A secondary link connects Creative Worlds and Creator Studio.

## Existing engines and explicit limits

PostUploader remains the publishing engine. The only change to it is an optional
`initialType` prop; existing callers still default to photo. No insert, upload,
permissions, visibility, callback or admin-publishing logic was changed.

Quick publishing supports the existing text/photo/video formats. No voice-post
publishing engine was found. Chat voice recording is a separate feature, not a
compatible post publisher. The user approved a Coming Soon state in New Post;
voice publishing is outside this milestone.

Studios reuse the post publisher rather than introducing specialized editors.
Podcast currently shares video conversations. Live explicitly offers recorded
highlights and does not claim to start a broadcast. No fake recording, editing,
campaign or publishing engine is presented as functional.

## Verification

- 35 regression tests passed: creator entry, PostUploader, Creative Worlds/Story
  journeys and Home experience.
- Scoped ESLint passed on touched source/config files.
- Vite/PWA production build performed locally; no deployment.
- Real logged-in browser: Home card opens Creator directly; plus opens New Post;
  Story draft survives Podcast round trip; no post was submitted.
- Desktop and mobile 390/320px inspected; document had no horizontal overflow.
- Arabic rendering and unknown studio fallback covered by render tests.
- Ten local WebP assets, each below 140 KB; only visited studios mount images.
  New creator photos are excluded from eager PWA precaching and use the existing
  runtime image cache on demand. No broader caching policy was changed.

## Review checklist

1. Open Home, select Creator Studio: a workspace appears without introduction steps.
2. Switch all studios and use Back/Forward. Check photo, heading and selected link.
3. Type an unsent Story draft, switch studios, return: draft remains.
4. Home plus: opens New Post with existing text/photo/video controls.
5. Explore the worlds: existing inspiration journey still works.
6. Review Arabic and phone/tablet layout. Quick Voice is visibly Coming Soon.

## Next iteration (not started)

Studio identity, photography, larger workspace, icons, and overall UX polish.
Keep the approved shared publishing engine and entry architecture.

## Photography

Downloaded as compressed local WebP from Unsplash; license reference:
https://unsplash.com/license
These are illustrative stock photographs, not Famo member content or activity.

| Studio | Unsplash image source |
| --- | --- |
| Podcast | https://images.unsplash.com/photo-1668605335608-0b74662e45e2 |
| Story | https://images.unsplash.com/photo-1455390582262-044cdead277a |
| Gaming | https://images.unsplash.com/photo-1542751371-adc38448a05e |
| Music | https://images.unsplash.com/photo-1511379938547-c1f69419868d |
| Live | https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f |
| Cooking | https://images.unsplash.com/photo-1556911220-bff31c812dba |
| Travel | https://images.unsplash.com/photo-1488646953014-85cb44e25828 |
| Daily Life | https://images.unsplash.com/photo-1511988617509-a57c8a288659 |
| Funny Moments | https://images.unsplash.com/photo-1529156069898-49953e39b3ac |
| Competitions | https://images.unsplash.com/photo-1461896836934-ffe607ba8211 |

# Platform Completion / Final Polish

## Rooms Lobby banner sizing and cropping

Recorded 2026-10-06 from the Competition product request and current source.

`src/components/visual/DisplayLocation.jsx` uses `RoomsBannerCarousel` for `rooms.lobby.banner`. Cards use `min-height: clamp(180px,28vw,340px)`; images use `object-fit: cover`. One artwork composition cannot guarantee all baked-in content survives every viewport crop.

For the future Competition banner, keep essential title/status/CTA as HTML, keep art inside safe margins, and provide the existing mobile image variant. Verify narrow mobile, RTL, zoom, long labels and reduced motion. Integrate the Competition promotion into the current carousel only.

The general dimension/cropping redesign belongs to the later Platform Completion pass. No carousel CSS or shared banner behavior changed here. This is source-level evidence, not a new browser/device verification.

## Local UI checkpoint update

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

The new Competition card is now integrated through the existing slideshow. Essential title/Gift/CTA text stays in HTML with generous internal margins. The isolated browser tests verify at least 20px text clearance at 320, 390 and 1280 pixels and light title contrast. See [UI evidence](UI-ADMIN-LOCAL-CHECKPOINT.md). The shared carousel component and its CSS remain unchanged; this does not close the global cropping issue or replace physical-device acceptance.

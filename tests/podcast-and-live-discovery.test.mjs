import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const migrationSql = fs.readFileSync(
  new URL('../supabase/migrations/20261210020000_discover_rich_live_metadata.sql', import.meta.url),
  'utf8'
);
const podcastStudioSrc = fs.readFileSync(
  new URL('../src/components/broadcast/PodcastStudio.jsx', import.meta.url),
  'utf8'
);
const podcastCssSrc = fs.readFileSync(
  new URL('../src/components/broadcast/live-podcast-redesign.css', import.meta.url),
  'utf8'
);
const broadcastMediaSrc = fs.readFileSync(
  new URL('../src/lib/broadcastMedia.js', import.meta.url),
  'utf8'
);
const broadcastPageSrc = fs.readFileSync(
  new URL('../src/pages/BroadcastPage.jsx', import.meta.url),
  'utf8'
);
const homePageSrc = fs.readFileSync(
  new URL('../src/pages/HomePage.jsx', import.meta.url),
  'utf8'
);
const homeLivePreviewsSrc = fs.readFileSync(
  new URL('../src/components/broadcast/HomeLivePreviews.jsx', import.meta.url),
  'utf8'
);
const livePreviewCardSrc = fs.readFileSync(
  new URL('../src/components/broadcast/LivePreviewCard.jsx', import.meta.url),
  'utf8'
);
const livePreviewCssSrc = fs.readFileSync(
  new URL('../src/components/broadcast/live-preview.css', import.meta.url),
  'utf8'
);
const broadcastDirectorySrc = fs.readFileSync(
  new URL('../src/pages/BroadcastDirectory.jsx', import.meta.url),
  'utf8'
);

test('discover migration enriches broadcasts with category, studio_mode, guest_count, pk_mode while preserving sent_gift_id', () => {
  assert.match(migrationSql, /'category',coalesce\(nullif\(bb\.category,''\),cc\.category\)/);
  assert.match(migrationSql, /'channel_id',bb\.channel_id/);
  assert.match(migrationSql, /'studio_mode',coalesce\(bb\.stage_presentation->>'mode','classic'\)/);
  assert.match(migrationSql, /'guest_count'/);
  assert.match(migrationSql, /'pk_mode'/);
  assert.match(migrationSql, /e\.sent_gift_id/);
});

test('PodcastStudio supports Host + up to 5 guests (6 total), presets, lockable seats, and active speakers', () => {
  assert.match(podcastStudioSrc, /PODCAST_MAX_GUESTS\s*=\s*5/);
  assert.match(podcastStudioSrc, /guests:\s*1,\s*total:\s*2/);
  assert.match(podcastStudioSrc, /guests:\s*3,\s*total:\s*4/);
  assert.match(podcastStudioSrc, /guests:\s*5,\s*total:\s*6/);
  assert.match(podcastStudioSrc, /onConfigureSeats/);
  assert.match(podcastStudioSrc, /onToggleSeatLock/);
  assert.match(podcastStudioSrc, /media\?\.activeSpeakers/);
  assert.match(podcastCssSrc, /\.podcast-stage-grid\[data-slots="5"\][\s\S]*\.podcast-stage-grid\[data-slots="6"\]/);
  assert.match(broadcastPageSrc, /onConfigureSeats=\{maxGuestSeats=>void act\('stage_seats_configure',\{maxGuestSeats\}\)\}/);
  assert.match(broadcastPageSrc, /podcast\?5:8/);
});

test('broadcastMedia emits activeSpeakers on ActiveSpeakersChanged and caps remote camera quality when 3+ remote cameras exist', () => {
  assert.match(broadcastMediaSrc, /emit\(\{activeSpeakers:\(speakers\|\|\[\]\)\.map\(s=>s\.identity\)\.filter\(Boolean\)\}\)/);
  assert.match(broadcastMediaSrc, /if\(remoteCams\.length>=3\)\{for\(const pub of remoteCams\)pub\.setVideoQuality\?\.\(0\);\}/);
});

test('HomePage interleaves HomeLivePreviews inside feed slots and HomeLivePreviews hides cleanly when empty', () => {
  assert.match(homePageSrc, /slot\?\.kind\s*===\s*'live_now'[\s\S]*?<HomeLivePreviews/);
  assert.match(homeLivePreviewsSrc, /if\s*\(!items\.length\)\s*return null;/);
  assert.match(homeLivePreviewsSrc, /to="\/live"/);
  assert.match(homeLivePreviewsSrc, /variant="strip"/);
});

test('LivePreviewCard uses LOW preview video quality, renders mode/PK/guest badges, and /live keeps 2-column mobile grid with top Following/Saved tabs', () => {
  assert.match(livePreviewCardSrc, /setVideoQuality\?\.\(0\)/);
  assert.match(livePreviewCardSrc, /live-mode-badge/);
  assert.match(livePreviewCardSrc, /live-guests-chip/);
  assert.doesNotMatch(livePreviewCssSrc, /\.live-discovery-grid:has\(\.live-preview-card\)\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(broadcastDirectorySrc, /live-dir-view-tabs/);
  assert.match(broadcastDirectorySrc, /ChannelCollections mode=\{viewTab\}/);
});

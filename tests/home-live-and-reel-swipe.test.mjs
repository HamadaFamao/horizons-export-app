import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { buildReelTimeline, isPlayableVideoPost } = await import('../src/lib/reelTimeline.js');

const postsServiceSrc = fs.readFileSync(
  new URL('../src/lib/postsService.js', import.meta.url),
  'utf8'
);
const reelsFeedSrc = fs.readFileSync(
  new URL('../src/components/posts/ReelsFeed.jsx', import.meta.url),
  'utf8'
);
const reelLiveSlideSrc = fs.readFileSync(
  new URL('../src/components/posts/ReelLiveSlide.jsx', import.meta.url),
  'utf8'
);
const homePageSrc = fs.readFileSync(
  new URL('../src/pages/HomePage.jsx', import.meta.url),
  'utf8'
);
const homeExperienceSrc = fs.readFileSync(
  new URL('../src/lib/homeExperience.js', import.meta.url),
  'utf8'
);
const broadcastDirectorySrc = fs.readFileSync(
  new URL('../src/pages/BroadcastDirectory.jsx', import.meta.url),
  'utf8'
);
const livePreviewCardSrc = fs.readFileSync(
  new URL('../src/components/broadcast/LivePreviewCard.jsx', import.meta.url),
  'utf8'
);

test('buildReelTimeline keeps only video posts and interleaves active live broadcasts cleanly', () => {
  const mixedPosts = [
    { id: 1, type: 'video', media_url: 'https://cdn.example/v1.mp4' },
    { id: 2, type: 'photo', media_url: 'https://cdn.example/p1.jpg' },
    { id: 3, type: 'text', media_url: null },
    { id: 4, type: 'video', media_url: 'https://cdn.example/v2.mp4' },
    { id: 5, type: 'video', media_url: 'https://cdn.example/v3.mp4' },
    { id: 6, type: 'video', media_url: 'https://cdn.example/v4.mp4' },
    { id: 7, type: 'video', media_url: 'https://cdn.example/v5.mp4' },
    { id: 8, type: 'video', media_url: 'https://cdn.example/v6.mp4' },
    { id: 9, type: 'video', media_url: 'https://cdn.example/v7.mp4' },
  ];
  const lives = [
    { id: 'live-a', title: 'Live A' },
    { id: 'live-b', title: 'Live B' },
  ];

  assert.equal(isPlayableVideoPost(mixedPosts[0]), true);
  assert.equal(isPlayableVideoPost(mixedPosts[1]), false);
  assert.equal(isPlayableVideoPost(mixedPosts[2]), false);

  const timeline = buildReelTimeline(mixedPosts, lives, { firstAfter: 2, interval: 4 });
  assert.equal(
    timeline.filter((e) => e.kind === 'post').every((e) => e.post.type === 'video'),
    true
  );
  assert.deepEqual(
    timeline.map((e) => e.key),
    [
      'post:1',
      'post:4',
      'post:5',
      'live:live-a',
      'post:6',
      'post:7',
      'post:8',
      'post:9',
      'live:live-b',
    ]
  );

  const videosOnly = buildReelTimeline(mixedPosts, [], { includeLive: true });
  assert.equal(videosOnly.length, 7);
  assert.equal(videosOnly.some((e) => e.kind === 'live'), false);
});

test('postsService uses p_feed_kind video overload and strict video filter on video reels', () => {
  assert.match(postsServiceSrc, /p_feed_kind:\s*'video'/);
  assert.match(postsServiceSrc, /p\.type\s*===\s*'video'/);
});

test('ReelsFeed renders ReelLiveSlide with LOW preview quality and active-only cleanup', () => {
  assert.match(reelsFeedSrc, /buildReelTimeline/);
  assert.match(reelsFeedSrc, /ReelLiveSlide/);
  assert.match(reelLiveSlideSrc, /if\s*\(!active\s*\|\|\s*ended\s*\|\|\s*!item\?\.id\)/);
  assert.match(reelLiveSlideSrc, /setVideoQuality\?\.\(0\)/);
});

test('HomePage removes HomeEntrance and Discover Podcasts button, places quick-create buttons above composer, and interleaves HomeLivePreviews', () => {
  assert.doesNotMatch(homePageSrc, /<HomeEntrance\b/);
  assert.doesNotMatch(homePageSrc, /to="\/discover\/podcasts"/);
  const createRowPos = homePageSrc.indexOf('home-quick-create-row');
  const composerPos = homePageSrc.indexOf('<div className="home-composer">');
  assert.ok(createRowPos > 0 && composerPos > createRowPos, 'Quick create buttons must sit directly above home-composer');
  assert.match(homeExperienceSrc, /kind:\s*'live_now'/);
  assert.match(homePageSrc, /slot\?\.kind\s*===\s*'live_now'/);
});

test('BroadcastDirectory removes intro hero block, moves Following/Saved tabs to top, and keeps preview sound toggle off copy text', () => {
  assert.doesNotMatch(broadcastDirectorySrc, /t\('s3\.directory\.bePartOfMoment'\)/);
  assert.match(broadcastDirectorySrc, /live-dir-view-tabs/);
  assert.match(broadcastDirectorySrc, /viewTab==='following'/);
  assert.match(broadcastDirectorySrc, /viewTab==='saved'/);
  assert.match(livePreviewCardSrc, /live-discovery-art-wrap/);
});

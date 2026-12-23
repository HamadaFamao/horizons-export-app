import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('FAMO-000043: index.html, i18n.js, PostCaption.jsx, and index.css block auto-translate corruption and load Arabic fonts', () => {
  const indexHtml = readText('index.html');
  const i18nJs = readText('src/i18n.js');
  const postCaption = readText('src/components/PostCaption.jsx');
  const indexCss = readText('src/index.css');

  assert.match(indexHtml, /<html lang="en" translate="no" class="notranslate">/);
  assert.match(indexHtml, /<meta name="google" content="notranslate" \/>/);
  assert.match(indexHtml, /famo_lang_explicit_v1/);
  assert.match(indexHtml, /root\.setAttribute\('translate', 'no'\)/);

  assert.match(i18nJs, /document\.documentElement\.translate = false/);
  assert.match(i18nJs, /document\.documentElement\.setAttribute\('translate', 'no'\)/);
  assert.match(i18nJs, /document\.documentElement\.classList\.add\('notranslate'\)/);
  assert.match(i18nJs, /document\.body\.classList\.add\('notranslate'\)/);

  assert.match(postCaption, /dir="auto"/);
  assert.match(postCaption, /translate="no"/);
  assert.match(postCaption, /className="notranslate"/);

  assert.match(indexCss, /'Inter', 'Tajawal', 'Cairo'/);
});

test('FAMO-000039: PostOwnerManageDialog provides privacy, album move, and 2-step delete across ReelsFeed, ProfileStoryVideos, PostCard, and LongVideoPlayerModal', () => {
  const dialog = readText('src/components/posts/PostOwnerManageDialog.jsx');
  const reelsFeed = readText('src/components/posts/ReelsFeed.jsx');
  const storyGrid = readText('src/components/profile/ProfileStoryVideos.jsx');
  const postCard = readText('src/components/PostCard.jsx');
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');

  assert.match(dialog, /data-testid="post-owner-manage-dialog"/);
  assert.match(dialog, /data-testid="owner-manage-privacy-tab"/);
  assert.match(dialog, /data-testid="owner-manage-album-tab"/);
  assert.match(dialog, /data-testid="owner-manage-delete-tab"/);
  assert.match(dialog, /data-testid="owner-manage-confirm-delete-btn"/);
  assert.match(dialog, /updateMyPost\(/);
  assert.match(dialog, /managePostSeries\('list_mine'\)/);
  assert.match(dialog, /managePostSeries\('add_post'/);
  assert.match(dialog, /managePostSeries\('remove_post'/);
  assert.match(dialog, /managePostSeries\('create'/);
  assert.match(dialog, /deleteMyPost\(/);
  assert.match(dialog, /famo-post-updated/);
  assert.match(dialog, /famo-post-deleted/);

  assert.match(reelsFeed, /data-testid="reels-owner-settings-btn"/);
  assert.match(reelsFeed, /<PostOwnerManageDialog/);
  assert.match(reelsFeed, /ownerManagePost/);

  assert.match(storyGrid, /data-testid="profile-moment-owner-settings-btn"/);
  assert.match(storyGrid, /<PostOwnerManageDialog/);
  assert.match(storyGrid, /addEventListener\('famo-post-deleted'/);
  assert.match(storyGrid, /addEventListener\('famo-post-updated'/);

  assert.match(postCard, /data-testid="post-card-move-album-btn"/);
  assert.match(postCard, /<PostOwnerManageDialog/);

  assert.match(longModal, /data-testid="long-video-owner-manage-btn"/);
  assert.match(longModal, /<PostOwnerManageDialog/);
});

test('FAMO-000041: LongVideoPlayerModal fixes stuck play overlay, adds autoplay next countdown, and wires full-series playback & album ordering', () => {
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  const seriesBar = readText('src/components/posts/PostSeriesBar.jsx');
  const albums = readText('src/components/profile/ProfileEpisodeAlbums.jsx');

  // Stuck center play button & touch race fix
  assert.match(longModal, /playingRef\.current = playing/);
  assert.match(longModal, /lastPointerTypeRef/);
  assert.match(longModal, /onPlaying=\{\(\) => \{/);
  assert.match(longModal, /\}, \[activePost\?\.id\]\);/);
  assert.doesNotMatch(longModal, /onTouchStart=\{revealControls\}/);
  assert.match(longModal, /const handleStageVideoClick = \(\) => \{\s*togglePlay\(\);\s*\};/);
  assert.match(longModal, /!playing && !endedPrompt && autoplayCountdown === null/);

  // Autoplay toggle & countdown
  assert.match(longModal, /famo_long_video_autoplay_v1/);
  assert.match(longModal, /data-testid="long-video-autoplay-toggle"/);
  assert.match(longModal, /data-testid="long-video-cancel-autoplay-btn"/);
  assert.match(longModal, /setAutoplayCountdown\(autoplayNext \? 3 : null\)/);

  // Connected episodes / full series support
  assert.match(longModal, /handleSelectSeriesPostId/);
  assert.match(longModal, /handlePlayFullSeries/);
  assert.match(longModal, /onSeriesUpdated=/);
  assert.match(longModal, /onPlayAllSeries=\{handlePlayFullSeries\}/);
  assert.match(longModal, /seriesRefreshTick/);
  assert.match(longModal, /autoPlaySeriesOnOpen/);

  assert.match(seriesBar, /data-testid="series-play-all-btn"/);
  assert.match(seriesBar, /onPlayAllSeries/);

  assert.match(albums, /data-testid="album-episode-move-up"/);
  assert.match(albums, /data-testid="album-episode-move-down"/);
  assert.match(albums, /managePostSeries\('reorder'/);
  assert.match(albums, /autoPlaySeriesOnOpen/);
});

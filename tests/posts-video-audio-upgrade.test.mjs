import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SHORT_MOMENT_MAX_SECONDS,
  LONG_VIDEO_MAX_SECONDS,
  LONG_VIDEO_MAX_BYTES,
  isLongFormVideo,
  isShortReelVideo,
  formatEpisodeDuration,
  buildLongVideoPlaylist,
  getAdjacentLongVideos,
  resolveLongVideoNavigation,
} from '../src/lib/videoFormatHelpers.js';
import {
  MAX_PUBLIC_CLIP_SECONDS,
  encodeAudioBufferToWav,
} from '../src/lib/audioClipTools.js';
import {
  extractCaptionHashtags,
  splitCaptionSummary,
  isPostHiddenByPreferences,
  filterHiddenLongVideos,
} from '../src/lib/contentPreferences.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('videoFormatHelpers distinguish Moments (<=60s) from Long-Form Videos/Episodes (500MB / 30min) and format durations', () => {
  assert.equal(SHORT_MOMENT_MAX_SECONDS, 60);
  assert.equal(LONG_VIDEO_MAX_SECONDS, 1800);
  assert.equal(LONG_VIDEO_MAX_BYTES, 500 * 1024 * 1024);

  // Non-video or short moments are never long-form
  assert.equal(isLongFormVideo(null), false);
  assert.equal(isLongFormVideo({ type: 'image', duration_seconds: 120 }), false);
  assert.equal(isLongFormVideo({ type: 'video', content_kind: 'moment', duration_seconds: 59 }), false);
  assert.equal(isLongFormVideo({ type: 'video', content_kind: 'moment', duration_seconds: 90 }), false);
  assert.equal(isLongFormVideo({ type: 'video', content_kind: 'story', duration_seconds: 75 }), false);
  assert.equal(isLongFormVideo({ type: 'video', duration_seconds: 60 }), false);

  // Trimmed below threshold stays short
  assert.equal(
    isLongFormVideo({ type: 'video', duration_seconds: 180, trim_start_sec: 10, trim_end_sec: 55 }),
    false
  );

  // Long video (> 60s) or explicit content_kind = 'long_video' is long-form
  assert.equal(isLongFormVideo({ type: 'video', content_kind: 'long_video', duration_seconds: 40 }), true);
  assert.equal(isLongFormVideo({ type: 'video', duration_seconds: 61 }), true);
  assert.equal(
    isLongFormVideo({ type: 'video', duration_seconds: 900, trim_start_sec: 0, trim_end_sec: 300 }),
    true
  );

  // Duration formatting
  assert.equal(formatEpisodeDuration(0), '0:00');
  assert.equal(formatEpisodeDuration(45), '0:45');
  assert.equal(formatEpisodeDuration(725), '12:05');
  assert.equal(formatEpisodeDuration(3723), '1:02:03');
});

test('buildLongVideoPlaylist enforces strict episode separation (no short fallback) and prioritizes series episodes', () => {
  const active = { id: 101, type: 'video', content_kind: 'long_video', duration_seconds: 240, media_url: 'https://cdn.example/101.mp4' };
  const ep2 = { id: 102, type: 'video', content_kind: 'long_video', duration_seconds: 310, media_url: 'https://cdn.example/102.mp4' };
  const ep3 = { id: 103, type: 'video', duration_seconds: 120, media_url: 'https://cdn.example/103.mp4' };
  const moment = { id: 104, type: 'video', content_kind: 'moment', duration_seconds: 30, media_url: 'https://cdn.example/104.mp4' };
  const stdVideo = { id: 105, type: 'video', duration_seconds: 40, media_url: 'https://cdn.example/105.mp4' };

  assert.equal(isShortReelVideo(moment), true);
  assert.equal(isShortReelVideo(stdVideo), true);
  assert.equal(isShortReelVideo(active), false);
  assert.equal(isShortReelVideo(ep3), false);

  const queue = buildLongVideoPlaylist(active, [active, ep2, moment], [ep2, ep3]);
  assert.deepEqual(queue.map((x) => x.id), [101, 102, 103]);

  // Strict separation: short standard videos or moments never mix into long-video queue
  const strictOnlyQueue = buildLongVideoPlaylist(active, [moment], [stdVideo]);
  assert.deepEqual(strictOnlyQueue.map((x) => x.id), [101]);

  // Same-album episodes prioritize after-active then before-active before general suggestions
  const ep0 = { id: 100, type: 'video', content_kind: 'long_video', duration_seconds: 180, media_url: 'https://cdn.example/100.mp4' };
  const seriesQueue = buildLongVideoPlaylist(active, [ep3], [], [ep0, active, ep2]);
  assert.deepEqual(seriesQueue.map((x) => x.id), [101, 102, 100, 103]);

  const adjMid = getAdjacentLongVideos(queue, 102);
  assert.equal(adjMid.currentIndex, 1);
  assert.equal(adjMid.prevPost?.id, 101);
  assert.equal(adjMid.nextPost?.id, 103);
  assert.deepEqual(adjMid.suggestedPosts.map((x) => x.id), [103, 101]);

  const adjFirst = getAdjacentLongVideos(queue, 101);
  assert.equal(adjFirst.prevPost, null);
  assert.equal(adjFirst.nextPost?.id, 102);
});

test('audioClipTools enforces 30s public clip limit and encodes valid 16-bit PCM RIFF/WAVE buffers', () => {
  assert.equal(MAX_PUBLIC_CLIP_SECONDS, 30);

  const length = 16;
  const numChannels = 2;
  const sampleRate = 22050;
  const fakeBuffer = {
    numberOfChannels: numChannels,
    sampleRate,
    length,
    getChannelData: (ch) => {
      const arr = new Float32Array(length);
      for (let i = 0; i < length; i += 1) {
        arr[i] = ch === 0 ? 1.5 : -1.5; // test [-1, 1] clamping
      }
      return arr;
    },
  };

  const wav = encodeAudioBufferToWav(fakeBuffer);
  assert.equal(wav.byteLength, 44 + length * numChannels * 2);

  const view = new DataView(wav);
  const tag = (offset) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WAVE');
  assert.equal(tag(12), 'fmt ');
  assert.equal(tag(36), 'data');
  assert.equal(view.getUint16(20, true), 1); // PCM format
  assert.equal(view.getUint16(22, true), numChannels);
  assert.equal(view.getUint32(24, true), sampleRate);
  assert.equal(view.getUint16(34, true), 16);
  // Clamped sample assertions at offset 44 (ch 0 = +1.0 => 32767, ch 1 = -1.0 => -32768)
  assert.equal(view.getInt16(44, true), 0x7fff);
  assert.equal(view.getInt16(46, true), -0x8000);
});

test('migration upgrades posts bucket to 500MB, enforces music copyright triggers, and registers quote audio RPC', () => {
  const sql = readText('supabase/migrations/20261215040000_posts_music_policy_and_audio_quote.sql');
  assert.match(sql, /file_size_limit = 524288000/);
  assert.match(sql, /524288000 THEN RETURN 'video_too_large'/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS original_creator_id uuid NULL/);
  assert.match(sql, /CREATE TRIGGER trg_sync_audio_track_usage_count/);
  assert.match(sql, /CREATE TRIGGER trg_guard_post_audio_track_policy/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.register_quoted_post_audio\(/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.register_quoted_post_audio\(bigint, text, text, integer\) TO authenticated/);
});

test('profile video viewer unification & dedicated reposts tab are wired in UserWall, ProfilePage, and UserProfilePage', () => {
  const userWall = readText('src/components/UserWall.jsx');
  const profilePage = readText('src/pages/ProfilePage.jsx');
  const userProfilePage = readText('src/pages/UserProfilePage.jsx');

  assert.match(userWall, /import ReelsFeed from '@\/components\/posts\/ReelsFeed'/);
  assert.match(userWall, /import LongVideoPlayerModal from '@\/components\/posts\/LongVideoPlayerModal'/);
  assert.match(userWall, /repostMode = 'original'/);
  assert.match(userWall, /repostMode === 'reposts'/);

  assert.match(profilePage, /repostMode="original"/);
  assert.match(profilePage, /repostMode="reposts"/);

  assert.match(userProfilePage, /repostMode="original"/);
  assert.match(userProfilePage, /repostMode="reposts"/);
  assert.match(userProfilePage, /isOwner=\{isOwnProfile\}/);
});

test('500MB TUS long video upload, FAMO watermark, download, and audio quoting are wired across uploaders & players', () => {
  const studioSvc = readText('src/lib/studioService.js');
  const postCard = readText('src/components/PostCard.jsx');
  const reelsFeed = readText('src/components/posts/ReelsFeed.jsx');
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  const homePage = readText('src/pages/HomePage.jsx');
  const userWall = readText('src/components/UserWall.jsx');
  const watermark = readText('src/components/posts/FamoVideoWatermark.jsx');
  const quoteModal = readText('src/components/posts/QuoteAudioModal.jsx');

  assert.match(studioSvc, /export const MAX_STANDARD_VIDEO_BYTES = 500 \* 1024 \* 1024/);
  assert.match(studioSvc, /\/storage\/v1\/upload\/resumable/);
  assert.match(studioSvc, /'Tus-Resumable': '1\.0\.0'/);

  assert.match(watermark, /export default function FamoVideoWatermark/);
  assert.match(longModal, /FamoVideoWatermark/);
  assert.match(longModal, /downloadVideoWithFamoWatermark/);
  assert.match(longModal, /QuoteAudioModal/);
  assert.match(longModal, /data-testid="long-video-quote-audio-btn"/);
  assert.match(longModal, /data-testid="long-video-prev-btn"/);
  assert.match(longModal, /data-testid="long-video-next-btn"/);
  assert.match(longModal, /data-testid="long-video-minimize-btn"/);
  assert.match(longModal, /data-testid="long-video-exit-fullscreen-btn"/);
  assert.match(longModal, /data-testid="long-video-actions-bar"/);
  assert.match(longModal, /data-testid="long-video-like-btn"/);
  assert.match(longModal, /data-testid="long-video-comments-section"/);
  assert.match(longModal, /data-testid="long-video-comment-input"/);
  assert.match(longModal, /data-testid="long-video-suggested-list"/);
  assert.match(homePage, /playlist=\{posts\.filter\(isLongFormVideo\)\}/);
  assert.match(userWall, /playlist=\{videoPosts\.filter\(isLongFormVideo\)\}/);
  assert.match(quoteModal, /registerQuotedPostAudio/);

  // Quote Sound must be hidden outside fullscreen (PostCard feed/profile) and kept inside fullscreen players
  assert.match(postCard, /data-testid="long-video-badge"/);
  assert.match(postCard, /FamoVideoWatermark/);
  assert.doesNotMatch(postCard, /data-testid="post-quote-audio-btn"/);
  assert.doesNotMatch(postCard, /onUseSound=/);
  assert.match(postCard, /data-testid="post-download-video-btn"/);

  assert.match(reelsFeed, /FamoVideoWatermark/);
  assert.match(reelsFeed, /data-testid="reels-quote-audio-btn"/);
  assert.match(reelsFeed, /data-testid="reels-download-btn"/);
  assert.match(reelsFeed, /<QuoteAudioModal/);
  assert.match(reelsFeed, /contentKind:\s*'short_video'/);
  assert.match(reelsFeed, /isLongFormVideo/);

  assert.match(longModal, /visualViewport/);
  assert.match(longModal, /contentKind:\s*'long_video'/);
  assert.match(longModal, /getSeriesDetail/);
  assert.match(longModal, /readPlayback/);
});

test('episodes SQL migration, wide 16:9 editor + cover/album picker, Home Episodes tab, and Profile Albums tab are wired', () => {
  const sql = readText('supabase/migrations/20261215060000_long_video_episodes_and_albums.sql');
  const uploader = readText('src/components/PostUploader.jsx');
  const homePage = readText('src/pages/HomePage.jsx');
  const albumsComp = readText('src/components/profile/ProfileEpisodeAlbums.jsx');
  const profilePage = readText('src/pages/ProfilePage.jsx');
  const userProfilePage = readText('src/pages/UserProfilePage.jsx');

  assert.match(sql, /content_kind = 'long_video'/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_post\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_ranked_feed_posts\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_user_episode_albums\(/);

  assert.match(uploader, /data-testid="video-format-selector"/);
  assert.match(uploader, /data-testid="episode-cover-picker"/);
  assert.match(uploader, /data-testid="episode-series-picker"/);
  assert.match(uploader, /'long_video'/);

  assert.match(homePage, /id:\s*'episodes'/);
  assert.match(homePage, /data-testid="home-episodes-feed"/);

  assert.match(albumsComp, /data-testid="profile-episode-albums"/);
  assert.match(albumsComp, /getUserEpisodeAlbums/);
  assert.match(profilePage, /<ProfileEpisodeAlbums/);
  assert.match(userProfilePage, /<ProfileEpisodeAlbums/);
});

test('30s music copyright policy, personal Voice-Room-only tracks, and Admin Audio Library route/nav are wired', () => {
  const audioClient = readText('src/lib/audioLibraryClient.js');
  const musicMgr = readText('src/components/audio/MusicLibraryManager.jsx');
  const adminAudio = readText('src/pages/admin/AdminAudioLibrary.jsx');
  const appJsx = readText('src/App.jsx');
  const adminLayout = readText('src/pages/admin/AdminLayout.jsx');

  assert.match(audioClient, /export const MAX_SHORT_CLIP_SECONDS = 30/);
  assert.match(audioClient, /export async function registerQuotedPostAudio\(/);
  assert.match(audioClient, /export async function adminReviewAudioTrack\(/);

  assert.match(musicMgr, /data-testid="audio-clip-trimmer"/);
  assert.match(musicMgr, /data-testid="audio-ownership-proof-panel"/);
  assert.match(adminAudio, /adminReviewAudioTrack/);
  assert.match(appJsx, /path="audio-library"/);
  assert.match(adminLayout, /href: 'audio-library'/);
});

test('16:9 camera edge-to-edge fill, orientation response, format preservation, and mobile preview touch-pan-y scrolling work cleanly', () => {
  const bgPicker = readText('src/components/studio/VirtualBackgroundPicker.jsx');
  const recorder = readText('src/components/studio/MusicRecorder.jsx');
  const preview = readText('src/components/studio/StudioPreview.jsx');
  const uploader = readText('src/components/PostUploader.jsx');

  assert.match(bgPicker, /options\.fit === 'cover'/);
  assert.match(bgPicker, /coverScale \* zoom/);
  assert.match(bgPicker, /Math\.max\(1,/);
  assert.doesNotMatch(bgPicker, /containScale \* 1\.38/);
  assert.doesNotMatch(bgPicker, /blur\(20px\) brightness\(0\.45\)/);

  assert.match(recorder, /fit:\s*'cover'/);
  assert.match(recorder, /orientationchange/);
  assert.match(recorder, /applyConstraints/);
  assert.match(recorder, /recordedAspectRatio:\s*aspectRatio/);

  assert.match(uploader, /defaultAspectRatio=\{effectiveStudioAspect\}/);
  assert.doesNotMatch(uploader, /<MusicRecorder[\s\S]*defaultAspectRatio="9:16"/);
  assert.match(uploader, /resetEnhancements\(\{\s*keepFormat:\s*true\s*\}\)/);
  assert.match(uploader, /\{effectiveStudioAspect\} HD/);

  assert.match(preview, /touch-pan-y/);
});

test('camera opens uncropped 4:3 FOV without over-zooming and provides hardware/digital Zoom In & Out controls', () => {
  const session = readText('src/lib/audioStudio/cameraSession.mjs');
  const bgPicker = readText('src/components/studio/VirtualBackgroundPicker.jsx');
  const recorder = readText('src/components/studio/MusicRecorder.jsx');

  assert.match(session, /height:\{ideal:960\}/);
  assert.match(bgPicker, /Number\(options\.zoom\)/);

  assert.match(recorder, /getCapabilities/);
  assert.match(recorder, /applyCameraZoom/);
  assert.match(recorder, /Math\.max\(1,\s*next\s*\//);
  assert.match(recorder, /kind:\s*'camera_zoom'/);
  assert.match(recorder, /data-testid="camera-zoom-controls"/);
  assert.match(recorder, /data-testid="camera-zoom-slider"/);
  assert.match(recorder, /data-testid="camera-zoom-in-btn"/);
  assert.match(recorder, /data-testid="camera-zoom-out-btn"/);
});

test('wide long-video player collapses comments into an expandable accordion card by default', () => {
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  assert.match(longModal, /const \[commentsExpanded,\s*setCommentsExpanded\]\s*=\s*useState\(false\)/);
  assert.match(longModal, /data-testid="long-video-comments-accordion-btn"/);
  assert.match(longModal, /data-testid="long-video-comments-close-btn"/);
  assert.match(longModal, /aria-expanded=\{commentsExpanded\}/);
  assert.match(longModal, /\{commentsExpanded && \(/);
});

test('competition leader avatars clip inside champ-leader-avatar-frame without badge clipping', () => {
  const card = readText('src/features/competitions/InteractiveCompetitionCard.jsx');
  const css = readText('src/features/competitions/championship-carousel.css');

  assert.match(card, /<div className="champ-leader-avatar-ring">\s*<span className="champ-leader-avatar-frame">/);
  assert.match(css, /\.champ-leader-avatar-ring\s*\{[\s\S]*?aspect-ratio:\s*1 \/ 1;[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.match(css, /\.champ-leader-avatar-frame\s*\{[\s\S]*?overflow:\s*hidden;/);
});

test('long video player prevents stuck/overlapping audio and supports light-default plus dark theme', () => {
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  const quoteModal = readText('src/components/posts/QuoteAudioModal.jsx');
  const userWall = readText('src/components/UserWall.jsx');
  const postCard = readText('src/components/PostCard.jsx');
  const epAlbums = readText('src/components/profile/ProfileEpisodeAlbums.jsx');

  assert.match(longModal, /role="dialog"/);
  assert.match(longModal, /aria-modal="true"/);
  assert.match(longModal, /teardownVideoElement/);
  assert.match(longModal, /playTokenRef/);
  assert.match(longModal, /stopAllPostPlayback/);
  assert.match(longModal, /claimPlayback/);
  assert.match(longModal, /visibilitychange/);
  assert.match(longModal, /bg-\[#faf9f6\]\/98\s+dark:bg-slate-950\/95/);
  assert.doesNotMatch(longModal, /<video[\s\S]*?\bautoPlay\b/);

  assert.match(quoteModal, /videoPreviewRef\.current[\s\S]*?removeAttribute\('src'\)/);
  assert.match(userWall, /previewBlocked=\{/);
  assert.match(userWall, /stopAllPostPlayback\(\)/);
  assert.match(postCard, /stopAllPostPlayback\(\)/);
  assert.match(epAlbums, /stopAllPostPlayback\(\)/);
});

test('contentPreferences extracts hashtags, splits expandable captions, and filters hidden posts/topics/creators', () => {
  assert.deepEqual(
    extractCaptionHashtags('حلقة جديدة #فامو #بودكاست #فامو #FamoLive'),
    ['#فامو', '#بودكاست', '#famolive']
  );

  const summary = splitCaptionSummary('عنوان الحلقة الأولى\nتفاصيل مهمة عن الفيديو\n#بودكاست #فامو');
  assert.equal(summary.firstLine, 'عنوان الحلقة الأولى');
  assert.equal(summary.restText, 'تفاصيل مهمة عن الفيديو\n#بودكاست #فامو');
  assert.deepEqual(summary.hashtags, ['#بودكاست', '#فامو']);
  assert.equal(summary.hasExpandable, true);

  const singleShort = splitCaptionSummary('عنوان قصير');
  assert.equal(singleShort.firstLine, 'عنوان قصير');
  assert.equal(singleShort.hasExpandable, false);

  const prefs = {
    hiddenPostIds: ['p1'],
    mutedTopics: ['#سبام'],
    mutedCreatorIds: ['c9'],
  };
  assert.equal(isPostHiddenByPreferences({ id: 'p1', user_id: 'c1', caption: 'عادي' }, prefs), true);
  assert.equal(isPostHiddenByPreferences({ id: 'p2', user_id: 'c2', caption: 'محتوى #سبام هنا' }, prefs), true);
  assert.equal(isPostHiddenByPreferences({ id: 'p3', user_id: 'c9', caption: 'عادي' }, prefs), true);
  assert.equal(isPostHiddenByPreferences({ id: 'p4', user_id: 'c4', caption: 'حلقة مفيدة #فامو' }, prefs), false);

  const filtered = filterHiddenLongVideos(
    [
      { id: 'p1', user_id: 'c1', caption: 'a' },
      { id: 'p4', user_id: 'c4', caption: 'b' },
    ],
    prefs
  );
  assert.deepEqual(filtered.map((x) => x.id), ['p4']);
});

test('long video player fixes self-pause on resume, integrates translucent HUD, collapses description, and wires options/report/not-interested dialog', () => {
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  const homePage = readText('src/pages/HomePage.jsx');

  // Critical fix: releasePlayback & stopAllPostPlayback MUST execute BEFORE capturing token & setting userPausedRef = false
  const effectIdx = longModal.indexOf('// Controlled single-element playback');
  const toggleIdx = longModal.indexOf('const togglePlay = () =>');
  assert.ok(effectIdx > 0 && toggleIdx > effectIdx);
  const effectBlock = longModal.slice(effectIdx, effectIdx + 900);
  const toggleBlock = longModal.slice(toggleIdx, toggleIdx + 900);

  assert.ok(
    effectBlock.indexOf('releasePlayback(LONG_VIDEO_PLAYBACK_OWNER)') <
      effectBlock.indexOf('stopAllPostPlayback()')
  );
  assert.ok(
    effectBlock.indexOf('stopAllPostPlayback()') <
      effectBlock.indexOf('const token = ++playTokenRef.current')
  );
  assert.ok(
    toggleBlock.indexOf('releasePlayback(LONG_VIDEO_PLAYBACK_OWNER)') <
      toggleBlock.indexOf('stopAllPostPlayback()')
  );
  assert.ok(
    toggleBlock.indexOf('stopAllPostPlayback()') <
      toggleBlock.indexOf('const token = ++playTokenRef.current')
  );

  // Integrated transparent HUD inside video stage (old standalone Cinema Controls Bar removed)
  assert.doesNotMatch(longModal, /\{\/\* Cinema Controls Bar \*\/\}/);
  assert.match(longModal, /data-testid="long-video-overlay-controls"/);
  assert.match(longModal, /data-testid="long-video-play-btn"/);

  // Collapsible description + hashtags & closed Options Dialog + Not Interested 2 choices + ReportPostDialog
  assert.match(longModal, /data-testid="long-video-description-toggle"/);
  assert.match(longModal, /data-testid="long-video-description-panel"/);
  assert.match(longModal, /data-testid="long-video-description-close-btn"/);
  assert.match(longModal, /data-testid="long-video-share-btn"/);
  assert.match(longModal, /data-testid="long-video-more-menu-btn"/);
  assert.match(longModal, /data-testid="long-video-options-dialog"/);
  assert.match(longModal, /data-testid="long-video-quote-audio-btn"/);
  assert.match(longModal, /data-testid="long-video-download-btn"/);
  assert.match(longModal, /data-testid="long-video-not-interested-btn"/);
  assert.match(longModal, /data-testid="long-video-report-btn"/);
  assert.match(longModal, /data-testid="long-video-not-interested-prompt"/);
  assert.match(longModal, /data-testid="not-interested-hide-type-btn"/);
  assert.match(longModal, /data-testid="not-interested-hide-only-btn"/);
  assert.match(longModal, /<ReportPostDialog/);

  // HomePage Episodes feed respects hidden content preferences
  assert.match(homePage, /filterHiddenLongVideos\(posts,\s*contentPrefs\)/);
});

test('resolveLongVideoNavigation picks fresh videos forward and walks back sequentially through watch history', () => {
  const A = { id: 'a', type: 'video' };
  const B = { id: 'b', type: 'video' };
  const C = { id: 'c', type: 'video' };
  const D = { id: 'd', type: 'video' };
  const pool = [A, B, C, D];

  // 1. Start at A -> no previous, Next is B
  const step1 = resolveLongVideoNavigation({ pool, historyStack: [A], historyCursor: 0 });
  assert.equal(step1.prevPost, null);
  assert.equal(step1.nextPost?.id, 'b');
  assert.equal(step1.unwatchedCount, 3);

  // 2. Step Next to B -> Prev is A, Next MUST be C (never ping-pong back to A)
  const step2 = resolveLongVideoNavigation({ pool, historyStack: [A, B], historyCursor: 1 });
  assert.equal(step2.prevPost?.id, 'a');
  assert.equal(step2.nextPost?.id, 'c');
  assert.equal(step2.unwatchedCount, 2);

  // 3. Step Next to C -> Prev is B, Next is D
  const step3 = resolveLongVideoNavigation({ pool, historyStack: [A, B, C], historyCursor: 2 });
  assert.equal(step3.prevPost?.id, 'b');
  assert.equal(step3.nextPost?.id, 'd');

  // 4. Step Next to D -> Prev is C, cycles to earliest visited (A) only after all unique videos visited
  const step4 = resolveLongVideoNavigation({ pool, historyStack: [A, B, C, D], historyCursor: 3 });
  assert.equal(step4.prevPost?.id, 'c');
  assert.equal(step4.nextPost?.id, 'a');
  assert.equal(step4.unwatchedCount, 0);

  // 5. Step Back cleanly from D -> C -> B -> A, while Next follows forward history
  const backToC = resolveLongVideoNavigation({ pool, historyStack: [A, B, C, D], historyCursor: 2 });
  assert.equal(backToC.activePost?.id, 'c');
  assert.equal(backToC.prevPost?.id, 'b');
  assert.equal(backToC.nextPost?.id, 'd');

  const backToB = resolveLongVideoNavigation({ pool, historyStack: [A, B, C, D], historyCursor: 1 });
  assert.equal(backToB.activePost?.id, 'b');
  assert.equal(backToB.prevPost?.id, 'a');
  assert.equal(backToB.nextPost?.id, 'c');

  const backToA = resolveLongVideoNavigation({ pool, historyStack: [A, B, C, D], historyCursor: 0 });
  assert.equal(backToA.activePost?.id, 'a');
  assert.equal(backToA.prevPost, null);
  assert.equal(backToA.nextPost?.id, 'b');
});

test('LongVideoPlayerModal wires historyStack, goPrev, goNext, and both opposite navigation arrows', () => {
  const longModal = readText('src/components/posts/LongVideoPlayerModal.jsx');
  assert.match(longModal, /resolveLongVideoNavigation/);
  assert.match(longModal, /historyStack/);
  assert.match(longModal, /historyCursor/);
  assert.match(longModal, /const goPrev = useCallback/);
  assert.match(longModal, /const goNext = useCallback/);
  assert.match(longModal, /data-testid="long-video-prev-btn"/);
  assert.match(longModal, /data-testid="long-video-next-btn"/);
  assert.match(longModal, /onClick=\{\(e\) => \{\s*e\.stopPropagation\(\);\s*if \(prevPost\) goPrev\(\);/);
  assert.match(longModal, /onClick=\{\(e\) => \{\s*e\.stopPropagation\(\);\s*if \(nextPost\) goNext\(\);/);
});

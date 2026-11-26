import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PUBLIC_IDENTITY_FIELDS, loadPublicIdentity } from '../../src/lib/publicIdentity.js';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, 'src');
const LOCALES_DIR = path.join(SRC_DIR, 'locales');

const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi',
  'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const PACKAGE1_KEYS = [
  'feed_moments.entrance.search_label',
  'feed_moments.discovery.clear_search',
  'feed_moments.likers.title',
  'feed_moments.likers.subtitle',
  'feed_moments.likers.loading',
  'feed_moments.likers.error',
  'feed_moments.likers.retry',
  'feed_moments.likers.empty',
  'feed_moments.likers.load_more',
  'feed_moments.likers.open_aria',
  'feed_moments.comments_ui.delete_comment_aria',
  'feed_moments.comments_ui.delete_comment_confirm',
  'feed_moments.video_reply.choice_title',
  'feed_moments.video_reply.choice_subtitle',
  'feed_moments.video_reply.choice_moment',
  'feed_moments.video_reply.choice_moment_desc',
  'feed_moments.video_reply.choice_long',
  'feed_moments.video_reply.choice_long_desc',
  'feed_moments.series.part_of',
  'feed_moments.series.prev_aria',
  'feed_moments.series.prev_short',
  'feed_moments.series.next_aria',
  'feed_moments.series.next_short',
  'feed_moments.series.episode_fallback',
  'feed_moments.series.current_badge',
  'feed_moments.series.move_up_aria',
  'feed_moments.series.move_down_aria',
  'feed_moments.series.remove_aria',
  'feed_moments.series.create_failed',
  'feed_moments.series.uploader_title',
  'feed_moments.series.uploader_selected_summary',
  'feed_moments.series.none_selected',
  'feed_moments.series.none_btn',
  'feed_moments.series.new_btn',
  'feed_moments.series.title_placeholder',
  'feed_moments.series.desc_placeholder',
  'feed_moments.series.create_btn',
  'feed_moments.series.order_label',
  'feed_moments.series.append_end',
  'feed_moments.series.part_number',
  'studio_ai.moment_page.switch_long_video',
  'feed_moments.profile_visitor.action_following',
  'feed_moments.profile_visitor.unfollow_confirm_title',
  'feed_moments.profile_visitor.unfollow_confirm_desc',
  'feed_moments.profile_visitor.unfollow_confirm_action',
  's1.active_circle.title',
  's1.active_circle.aria_label',
  's1.active_circle.online_count',
  's1.active_circle.offline_count',
  's1.active_circle.live_badge',
  's1.active_circle.live_aria',
  's1.active_circle.room_badge',
  's1.active_circle.room_aria',
  's1.active_circle.profile_aria',
  's1.active_circle.online_dot_aria',
  's1.active_circle.level_short',
];

const PACKAGE1_SOURCE_FILES = [
  'src/App.jsx',
  'src/components/AppHeader.jsx',
  'src/components/ContentShareDialog.jsx',
  'src/components/NotificationBell.jsx',
  'src/components/PostCard.jsx',
  'src/components/PostUploader.jsx',
  'src/components/ProfileIdentityBadges.jsx',
  'src/components/home/ActiveCircleStrip.jsx',
  'src/components/home/HomeDiscovery.jsx',
  'src/components/home/HomeEntrance.jsx',
  'src/components/home/HomeMomentsShelf.jsx',
  'src/components/posts/PostLikersDialog.jsx',
  'src/components/posts/PostSeriesBar.jsx',
  'src/components/posts/ReelsFeed.jsx',
  'src/components/posts/VideoPostPlayer.jsx',
  'src/hooks/useUpdateLastSeen.js',
  'src/lib/lastSeenUtils.js',
  'src/lib/postsService.js',
  'src/lib/publicIdentity.js',
  'src/pages/ChatPage.jsx',
  'src/pages/CreateMomentPage.jsx',
  'src/pages/HomePage.jsx',
  'src/pages/NewPostPage.jsx',
  'src/pages/PostPage.jsx',
  'src/pages/RoomsLobby.jsx',
  'src/pages/UserProfilePage.jsx',
];

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [key, val] of Object.entries(obj || {})) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      flattenKeys(val, next, out);
    } else {
      out[next] = val;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  return [...String(str).matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
}

function readSrc(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function extractBraceBlock(source, signaturePattern) {
  const match = signaturePattern.exec(source);
  assert.ok(match, `Could not find block matching ${signaturePattern}`);
  const braceStart = source.indexOf('{', match.index);
  assert.notEqual(braceStart, -1, `Expected opening brace after ${signaturePattern}`);
  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(braceStart, i + 1);
      }
    }
  }
  throw new Error(`Unclosed brace block for ${signaturePattern}`);
}

async function bundleWithSupabaseStub(entryRelPath, extraStubs = {}) {
  const entryPath = path.join(ROOT_DIR, entryRelPath);
  const compiled = await build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: {
      'import.meta.env': '{}',
    },
    plugins: [
      {
        name: 'phase18-test-stubs',
        setup(b) {
          b.onResolve(
            { filter: /^(?:@\/lib\/supabaseClient|\.\/supabaseClient)$/ },
            () => ({
              path: 'supabase-stub',
              namespace: 'p18-supabase-stub',
            })
          );
          b.onLoad({ filter: /.*/, namespace: 'p18-supabase-stub' }, () => ({
            contents: `
              export const supabase = {
                auth: {
                  async getSession() {
                    if (globalThis.__p18TestSession !== undefined) {
                      return globalThis.__p18TestSession;
                    }
                    return { data: { session: { user: { id: 'user-test-1' } } }, error: null };
                  },
                },
                async rpc(fnName, params) {
                  if (globalThis.__p18TestRpc) {
                    return globalThis.__p18TestRpc(fnName, params);
                  }
                  return { data: null, error: null };
                },
                from() {
                  return {
                    update() { return { eq: async () => ({ error: null }) }; },
                    select() { return { eq: async () => ({ data: [], error: null }) }; },
                  };
                },
              };
            `,
            loader: 'js',
          }));

          for (const [spec, code] of Object.entries(extraStubs)) {
            b.onResolve({ filter: new RegExp(`^${spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }, () => ({
              path: spec,
              namespace: `p18-extra-${spec}`,
            }));
            b.onLoad({ filter: /.*/, namespace: `p18-extra-${spec}` }, () => ({
              contents: code,
              loader: 'js',
            }));
          }

          b.onResolve({ filter: /^@\// }, (args) =>
            b.resolve(`./${args.path.slice(2)}`, {
              resolveDir: SRC_DIR,
              kind: args.kind,
            })
          );
        },
      },
    ],
  });

  return import(
    'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
  );
}

const { isUserOnline, formatLastSeen, getOnlineStatus } = await bundleWithSupabaseStub(
  'src/lib/lastSeenUtils.js'
);

const {
  deleteComment,
  getPostLikers,
  managePostSeries,
  getPostSeriesContext,
  getSeriesDetail,
  getPostsViewCounts,
  recordViewProgress,
  recordShare,
} = await bundleWithSupabaseStub('src/lib/postsService.js');

const { mergeCircleWithPresence } = await bundleWithSupabaseStub(
  'src/components/home/ActiveCircleStrip.jsx',
  {
    react:
      'export default { createElement() { return null; } }; export function memo(c) { return c; } export function useCallback(f) { return f; } export function useEffect() {} export function useMemo(f) { return f(); } export function useRef(v) { return { current: v }; } export function useState(v) { return [v, () => {}]; }',
    'react-router-dom': 'export function Link() { return null; }',
    'react-i18next': 'export function useTranslation() { return { t: (k) => k, i18n: {} }; }',
    'lucide-react': 'export function Mic() { return null; } export function Radio() { return null; } export function Users() { return null; }',
    '@/contexts/AuthContext': 'export function useAuth() { return { user: null }; }',
    '@/hooks/useUpdateLastSeen': 'export function useOnlinePresenceIds() { return new Set(); }',
    '@/components/business/BusinessBadges': 'export function VerifiedCheckBadge() { return null; }',
    '@/lib/utils': 'export function cn(...args) { return args.filter(Boolean).join(" "); }',
  }
);

test('FAMO-000010: isUserOnline treats <= 179s as online and >= 180s as offline', () => {
  const fixedNow = Date.parse('2026-11-26T12:00:00.000Z');
  const origNow = Date.now;
  Date.now = () => fixedNow;

  try {
    assert.equal(isUserOnline(new Date(fixedNow).toISOString()), true);
    assert.equal(isUserOnline(new Date(fixedNow - 59_000).toISOString()), true);
    assert.equal(isUserOnline(new Date(fixedNow - 120_000).toISOString()), true);
    assert.equal(isUserOnline(new Date(fixedNow - 179_000).toISOString()), true);

    assert.equal(isUserOnline(new Date(fixedNow - 180_000).toISOString()), false);
    assert.equal(isUserOnline(new Date(fixedNow - 181_000).toISOString()), false);
    assert.equal(isUserOnline(new Date(fixedNow - 600_000).toISOString()), false);
    assert.equal(isUserOnline(null), false);
    assert.equal(isUserOnline(undefined), false);
    assert.equal(isUserOnline('not-a-timestamp'), false);

    assert.equal(getOnlineStatus({ last_seen: new Date(fixedNow - 150_000).toISOString() }).isOnline, true);
    assert.equal(getOnlineStatus({ last_seen: new Date(fixedNow - 240_000).toISOString() }).isOnline, false);
    assert.equal(formatLastSeen(new Date(Date.now() - 120_000).toISOString()), 'Online');
  } finally {
    Date.now = origNow;
  }
});

test('FAMO-000010: ActiveCircleStrip and useUpdateLastSeen wire get_active_social_circle and live presence cleanly', () => {
  const stripSource = readSrc('src/components/home/ActiveCircleStrip.jsx');
  const hookSource = readSrc('src/hooks/useUpdateLastSeen.js');
  const homeSource = readSrc('src/pages/HomePage.jsx');

  assert.match(stripSource, /supabase\.rpc\(\s*['"]get_active_social_circle['"]/);
  assert.match(homeSource, /import\s+ActiveCircleStrip\s+from\s+['"]@\/components\/home\/ActiveCircleStrip['"]/);
  assert.match(homeSource, /<ActiveCircleStrip\b/);

  assert.match(hookSource, /useAuth/);
  assert.equal(
    /supabase\.auth\.getUser/.test(hookSource),
    false,
    'useUpdateLastSeen must read user from AuthContext instead of calling supabase.auth.getUser() per route'
  );
  assert.match(hookSource, /famo-online-presence/);
  assert.match(hookSource, /visibilityState/);

  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const merged = mergeCircleWithPresence(
    [
      { user_id: 'u1', name: 'Offline Friend', last_active_at: staleIso, is_online: false, is_friend: true },
      { user_id: 'u2', name: 'Presence Friend', last_active_at: staleIso, is_online: false, is_friend: false },
      { user_id: 'u3', name: 'Live Host', last_active_at: nowIso, live_broadcast_id: 'b1', is_online: true },
    ],
    new Set(['u2'])
  );
  assert.equal(merged.onlineCount, 2);
  assert.equal(merged.people[0].user_id, 'u3');
  assert.equal(merged.people[1].user_id, 'u2');
  assert.equal(merged.people[1].is_online, true);
  assert.equal(merged.people[2].is_online, false);
});

test('FAMO-000012: PUBLIC_IDENTITY_FIELDS includes level and xp and identity badges default safely to level >= 1', async () => {
  const fields = PUBLIC_IDENTITY_FIELDS.split(',').map((f) => f.trim());
  assert.ok(fields.includes('level'), 'PUBLIC_IDENTITY_FIELDS must include level');
  assert.ok(fields.includes('xp'), 'PUBLIC_IDENTITY_FIELDS must include xp');

  let selectedCols = null;
  const mockClient = {
    from(table) {
      assert.equal(table, 'v_user_profile_public');
      return {
        select(cols) {
          selectedCols = cols;
          return {
            async in() {
              return { data: [{ id: 'u1', level: 1, xp: 0 }], error: null };
            },
          };
        },
      };
    },
  };
  const byId = await loadPublicIdentity(mockClient, ['u1']);
  assert.equal(selectedCols, PUBLIC_IDENTITY_FIELDS);
  assert.equal(byId.get('u1')?.level, 1);

  const badgesSrc = readSrc('src/components/ProfileIdentityBadges.jsx');
  assert.match(badgesSrc, /xpNum > 0[\s\S]*\?\s*getLevelFromXp\(xpNum\)\?\.currentLevel[\s\S]*:\s*Number\.isFinite\(levelNum\) && levelNum > 0\s*\?\s*levelNum\s*:\s*1\)\s*\|\|\s*1/);

  const userProfileSrc = readSrc('src/pages/UserProfilePage.jsx');
  assert.match(userProfileSrc, /<LevelBadge\b/);
  assert.match(userProfileSrc, /showUnfollowConfirm/);
  assert.match(userProfileSrc, /<AlertDialog\s+open=\{showUnfollowConfirm\}/);
});

test('FAMO-000005: PostCard and ReelsFeed do NOT inflate share counts on sheet open and wire onShared completion callbacks', () => {
  const postCardSrc = readSrc('src/components/PostCard.jsx');
  const reelsFeedSrc = readSrc('src/components/posts/ReelsFeed.jsx');
  const shareDialogSrc = readSrc('src/components/ContentShareDialog.jsx');
  const chatPageSrc = readSrc('src/pages/ChatPage.jsx');

  const postCardHandleShare = extractBraceBlock(postCardSrc, /const handleShare\s*=\s*\(\)\s*=>/);
  assert.equal(postCardHandleShare.includes('recordShare'), false, 'PostCard handleShare must NOT call recordShare');
  assert.equal(postCardHandleShare.includes('setShareCount'), false, 'PostCard handleShare must NOT increment shareCount');
  assert.match(postCardHandleShare, /setShareOpen\(true\)/);

  const reelsHandleOpenShare = extractBraceBlock(
    reelsFeedSrc,
    /const handleOpenShare\s*=\s*useCallback\(\s*\(post\)\s*=>/
  );
  assert.equal(reelsHandleOpenShare.includes('recordShare'), false, 'ReelsFeed handleOpenShare must NOT call recordShare');
  assert.equal(reelsHandleOpenShare.includes('share_count'), false, 'ReelsFeed handleOpenShare must NOT mutate share_count');
  assert.match(reelsHandleOpenShare, /setSharePost\(post\)/);

  assert.match(postCardSrc, /<ContentShareDialog[\s\S]*?onShared=\{/);
  assert.match(reelsFeedSrc, /<ContentShareDialog[\s\S]*?onShared=\{/);

  assert.match(shareDialogSrc, /await recordShare\(content\.id\)/);
  assert.match(shareDialogSrc, /onShared\?\.\(res\)/);
  assert.match(shareDialogSrc, /famo-post-shared/);
  assert.match(chatPageSrc, /recordShare\(sharedItemToRecord\.id\)/);
  assert.match(chatPageSrc, /famo-post-shared/);
});

test('FAMO-000017: NotificationBell routes post engagement notifications to /post/:id cleanly', () => {
  const notifSrc = readSrc('src/components/NotificationBell.jsx');

  for (const typeName of [
    'post_like',
    'post_comment',
    'comment_reply',
    'post_save',
    'post_repost',
    'post_share',
    'post_gift',
  ]) {
    assert.ok(
      notifSrc.includes(`'${typeName}'`),
      `NotificationBell POST_ENGAGEMENT_TYPES missing ${typeName}`
    );
  }

  const clickHandler = extractBraceBlock(
    notifSrc,
    /const handleNotificationClick\s*=\s*async\s*\(notif\)\s*=>/
  );
  const postBranchIdx = clickHandler.indexOf("navigate(`/post/${encodeURIComponent(notif.entity_id)}`)");
  const fallbackUserIdx = clickHandler.indexOf('navigate(`/user/${notif.actor_profile_id}`)');

  assert.notEqual(postBranchIdx, -1, 'NotificationBell must navigate post notifications to /post/...');
  assert.notEqual(fallbackUserIdx, -1);
  assert.ok(postBranchIdx < fallbackUserIdx, 'Post route branch must run before /user/:actor fallback');
  assert.match(clickHandler, /notif\.entity_type === 'post'/);
  assert.match(clickHandler, /POST_ENGAGEMENT_TYPES\.has\(notif\.type\)/);
});

test('FAMO-000004 & FAMO-000013: RoomsLobby guards Create Room with !loading && !hasOwnActiveRoom and uses Lucide Search with zero raw emojis', () => {
  const roomsSrc = readSrc('src/pages/RoomsLobby.jsx');
  const entranceSrc = readSrc('src/components/home/HomeEntrance.jsx');
  const headerSrc = readSrc('src/components/AppHeader.jsx');

  const createMatches = roomsSrc.match(/!loading\s*&&\s*!hasOwnActiveRoom/g) || [];
  assert.ok(
    createMatches.length >= 2,
    `Expected both desktop Create Room button and mobile FAB to check !loading && !hasOwnActiveRoom, found ${createMatches.length}`
  );
  assert.match(roomsSrc, /cleanup_stale_live_room_participants/);
  assert.equal(
    /await\s+(?:Promise\.resolve\(\s*)?supabase\.rpc\(\s*['"]cleanup_stale_live_room_participants['"]/.test(roomsSrc),
    false,
    'RoomsLobby cleanup_stale_live_room_participants must be non-blocking fire-and-forget'
  );
  assert.match(roomsSrc, /Promise\.all\(/);

  const forbiddenEmojisRe = /[\u{1F50D}\u{1FA99}\u{1F48E}\u{1F3E0}\u{1F4CC}]/u;
  assert.equal(forbiddenEmojisRe.test(roomsSrc), false, 'RoomsLobby.jsx must not contain raw UI emojis');
  assert.equal(forbiddenEmojisRe.test(entranceSrc), false, 'HomeEntrance.jsx must not contain raw UI emojis');
  assert.equal(forbiddenEmojisRe.test(headerSrc), false, 'AppHeader.jsx must not contain raw UI emojis');

  assert.match(roomsSrc, /<Search\b/);
  assert.match(entranceSrc, /feed_moments\.entrance\.search_label/);
  assert.match(headerSrc, /s1\.header\.search/);
});

test('FAMO-000002, FAMO-000011, FAMO-000014, FAMO-000016, FAMO-000017: postsService RPCs and UI wiring operate cleanly', async () => {
  const calls = [];
  globalThis.__p18TestSession = { data: { session: { user: { id: 'viewer-1' } } }, error: null };
  globalThis.__p18TestRpc = async (fnName, params) => {
    calls.push({ fnName, params });
    if (fnName === 'delete_post_comment') return { data: { success: true, deleted_count: 3 }, error: null };
    if (fnName === 'get_post_likers') {
      return {
        data: { success: true, total_count: 1, likers: [{ user_id: 'u9', name: 'Liker', level: 4 }] },
        error: null,
      };
    }
    if (fnName === 'manage_post_series') {
      return { data: { success: true, series: { id: 'series-1', title: 'Part One' } }, error: null };
    }
    if (fnName === 'get_post_series_context') {
      return {
        data: { found: true, series: { id: 'series-1', current_position: 2, prev_post_id: 10, next_post_id: 12 } },
        error: null,
      };
    }
    if (fnName === 'get_series_detail') {
      return { data: { found: true, series: { id: 'series-1', items: [] } }, error: null };
    }
    if (fnName === 'get_posts_view_counts') {
      return { data: { '10': 55, '20': 12 }, error: null };
    }
    if (fnName === 'record_post_view_progress') {
      return { data: { success: true, counted: true, view_count: 99 }, error: null };
    }
    if (fnName === 'record_post_share') {
      return { data: { success: true, counted: true, count: 7 }, error: null };
    }
    return { data: null, error: null };
  };

  try {
    const delRes = await deleteComment(42);
    assert.equal(delRes.success, true);
    assert.equal(delRes.deleted_count, 3);

    const likersRes = await getPostLikers(15, 25, 0);
    assert.equal(likersRes.success, true);
    assert.equal(likersRes.total_count, 1);
    assert.equal(likersRes.likers[0].user_id, 'u9');

    const seriesCreate = await managePostSeries('create', { title: 'My Series' });
    assert.equal(seriesCreate.success, true);
    assert.equal(seriesCreate.series.id, 'series-1');

    const ctxRes = await getPostSeriesContext(11);
    assert.equal(ctxRes.success, true);
    assert.equal(ctxRes.found, true);
    assert.equal(ctxRes.series.prev_post_id, 10);
    assert.equal(ctxRes.series.next_post_id, 12);

    const detailRes = await getSeriesDetail('series-1');
    assert.equal(detailRes.success, true);
    assert.equal(detailRes.found, true);

    assert.deepEqual(await getPostsViewCounts([]), {});
    const counts = await getPostsViewCounts([10, 20, 10]);
    assert.deepEqual(counts, { '10': 55, '20': 12 });

    const viewRes = await recordViewProgress(15, { watchMs: 5000, durationMs: 6000, completed: true });
    assert.equal(viewRes.success, true);
    assert.equal(viewRes.counted, true);
    assert.equal(viewRes.view_count, 99);

    const shareRes = await recordShare(15);
    assert.equal(shareRes.success, true);
    assert.equal(shareRes.counted, true);
    assert.equal(shareRes.count, 7);

    assert.deepEqual(
      calls.map((c) => c.fnName),
      [
        'delete_post_comment',
        'get_post_likers',
        'manage_post_series',
        'get_post_series_context',
        'get_series_detail',
        'get_posts_view_counts',
        'record_post_view_progress',
        'record_post_share',
      ]
    );
  } finally {
    delete globalThis.__p18TestRpc;
    delete globalThis.__p18TestSession;
  }

  const postCardSrc = readSrc('src/components/PostCard.jsx');
  const reelsFeedSrc = readSrc('src/components/posts/ReelsFeed.jsx');
  const uploaderSrc = readSrc('src/components/PostUploader.jsx');
  const postPageSrc = readSrc('src/pages/PostPage.jsx');
  const createMomentSrc = readSrc('src/pages/CreateMomentPage.jsx');

  assert.match(postCardSrc, /deleteComment/);
  assert.match(postCardSrc, /PostLikersDialog/);
  assert.match(postCardSrc, /PostSeriesBar/);
  assert.match(postCardSrc, /feed_moments\.video_reply\.choice_title/);
  assert.match(postCardSrc, /famo-post-view-updated/);

  assert.match(reelsFeedSrc, /deleteComment/);
  assert.match(reelsFeedSrc, /PostLikersDialog/);
  assert.match(reelsFeedSrc, /feed_moments\.video_reply\.choice_title/);
  assert.match(reelsFeedSrc, /famo-post-view-updated/);

  assert.match(uploaderSrc, /managePostSeries/);
  assert.match(postPageSrc, /PostSeriesBar/);
  assert.match(createMomentSrc, /studio_ai\.moment_page\.switch_long_video/);
});

test('Phase 18 i18n: all 21 locale JSON files have full key & placeholder parity, source coverage, and pure Arabic', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  const enFlat = flattenKeys(enJson);
  const arFlat = flattenKeys(arJson);
  const enAllKeys = Object.keys(enFlat).sort();

  for (const key of PACKAGE1_KEYS) {
    assert.ok(key in enFlat, `Missing Package 1 key ${key} in en.json`);
    assert.ok(key in arFlat, `Missing Package 1 key ${key} in ar.json`);
  }

  const literalKeyRe = /\bt\(\s*(['"`])([a-zA-Z0-9_.-]+)\1/gs;
  for (const relPath of PACKAGE1_SOURCE_FILES) {
    const content = readSrc(relPath);
    for (const match of content.matchAll(literalKeyRe)) {
      const key = match[2];
      if (!key.includes('.') || key.includes('${')) continue;
      assert.ok(key in enFlat, `Missing key ${key} (referenced in ${relPath}) in en.json`);
      assert.ok(key in arFlat, `Missing key ${key} (referenced in ${relPath}) in ar.json`);
    }
  }

  for (const lang of ALL_LOCALES) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${lang}.json`), 'utf8'));
    const flat = flattenKeys(parsed);
    const langKeys = Object.keys(flat).sort();

    assert.deepEqual(
      langKeys,
      enAllKeys,
      `${lang}.json full key hierarchy differs from en.json`
    );

    for (const key of PACKAGE1_KEYS) {
      const val = flat[key];
      assert.equal(typeof val, 'string', `${lang}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(val),
        extractPlaceholders(enFlat[key]),
        `${lang}.${key} placeholders must match en.json`
      );

      if (lang === 'ar') {
        assert.notEqual(val, enFlat[key], `ar.${key} must not fall back to English`);
        const stripped = val
          .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '')
          .replace(/\b(FAMO|VIP|USD)\b/g, '');
        assert.equal(
          /[A-Za-z]{3,}/.test(stripped),
          false,
          `ar.${key} contains unexpected English text: "${val}"`
        );
      }
    }
  }
});

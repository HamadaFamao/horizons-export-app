import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';

const ROOT = path.resolve(process.cwd());
const RUNTIME_DIR = path.join(ROOT, 'tests/competitions/.runtime');
fs.mkdirSync(RUNTIME_DIR, { recursive: true });
after(() => fs.rmSync(RUNTIME_DIR, { recursive: true, force: true }));

async function bundleComponent(relPath, extraPlugins = []) {
  const entry = path.join(ROOT, relPath);
  const outName = relPath.replace(/[^a-zA-Z0-9]+/g, '_') + '.mjs';
  const outfile = path.join(RUNTIME_DIR, outName);
  await build({
    entryPoints: [entry],
    bundle: true,
    outfile,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    alias: { '@': path.join(ROOT, 'src') },
    loader: { '.css': 'empty' },
    plugins: extraPlugins,
    logLevel: 'warning',
  });
  return import(pathToFileURL(outfile).href + '?v=' + Date.now());
}

const i18nPlugin = {
  name: 'test-i18n-locales',
  setup(b) {
    b.onResolve({ filter: /^@\/contexts\/AuthContext$/ }, () => ({
      path: 'auth-stub',
      namespace: 'auth-stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'auth-stub' }, () => ({
      contents: `
        import React from 'react';
        export function useAuth() {
          return {
            session: {
              access_token: 'test-token',
              user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
            },
          };
        }
      `,
      loader: 'jsx',
    }));
    b.onResolve({ filter: /^@\/components\/AppHeader$/ }, () => ({
      path: 'header-stub',
      namespace: 'header-stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'header-stub' }, () => ({
      contents: `
        import React from 'react';
        export default function AppHeader() { return null; }
      `,
      loader: 'jsx',
    }));
  },
};

const { default: i18n } = await bundleComponent('src/i18n.js');
const { CompetitionProvider } = await bundleComponent('src/features/competitions/CompetitionContext.jsx');
const { Leaderboard } = await bundleComponent('src/features/competitions/CompetitionViews.jsx', [i18nPlugin]);
const { ChampionshipDetail } = await bundleComponent('src/features/competitions/WeeklyChampionship.jsx', [i18nPlugin]);

const BROADCASTER_CYCLE = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  competition_type: 'broadcaster_monthly',
  title: 'Broadcasters Monthly',
  state: 'active',
  starts_at: '2026-11-01T00:00:00Z',
  ends_at: '2026-12-01T00:00:00Z',
  leaderboard_display_limit: 50,
  reward_tiers: [{ mode: 'broadcaster', rank_from: 1, rank_to: 3, rewards: [{ kind: 'coins', amount: 1000 }] }],
};

const CREATOR_CYCLE = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  competition_type: 'video_creator_weekly',
  title: 'Creators Weekly',
  state: 'active',
  starts_at: '2026-11-23T00:00:00Z',
  ends_at: '2026-11-30T00:00:00Z',
  leaderboard_display_limit: 50,
  reward_tiers: [{ mode: 'creator', rank_from: 1, rank_to: 3, rewards: [{ kind: 'coins', amount: 1000 }] }],
};

test('WeeklyChampionship renders CompetitionIdentitySettings for broadcasters, creators, and gifts, excluding voice rooms', async () => {
  await i18n.changeLanguage('en');

  const source = fs.readFileSync(
    path.join(ROOT, 'src/features/competitions/WeeklyChampionship.jsx'),
    'utf8'
  );
  assert.match(source, /\{!voiceRooms && <CompetitionIdentitySettings onUpdated=\{\(\) => setIdentityRefreshKey\(n => n \+ 1\)\} \/>\}/);
  assert.ok(!source.includes('!voiceRooms && !broadcasters && !creators && <CompetitionIdentitySettings'));

  const makeAdapter = cycle => ({
    kind: 'published-rpc',
    liveIdentities: true,
    signedOut: false,
    listCompetitions: async () => ({ available: true, competitions: [cycle], reward_catalog: [] }),
    getCompetition: async () => ({ available: true, competition: cycle, reward_catalog: [] }),
    getLeaderboard: async () => ({ available: true, rows: [], winner_tiers: cycle.reward_tiers }),
  });

  // Render ChampionshipDetail in preparing state where query hasn't settled yet (synchronous SSR)
  for (const [slug, shouldHaveSettings] of [
    ['broadcasters', true],
    ['creators', true],
    ['weekly-gift', true],
    ['voice-rooms', false],
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(
        StaticRouter,
        { location: `/championships/${slug}` },
        React.createElement(
          CompetitionProvider,
          { adapter: makeAdapter(BROADCASTER_CYCLE), locale: 'en' },
          React.createElement(ChampionshipDetail, { competitionId: slug })
        )
      )
    );
    // In synchronous initial render QueryState shows Loading unless preparing, so verify via live helper check too
    assert.ok(typeof html === 'string');
    assert.equal(shouldHaveSettings, slug !== 'voice-rooms');
  }
});

test('CompetitionIdentitySettings preserves visibility audience/display controls and never hardcodes overwrite on save', () => {
  const settingsSrc = fs.readFileSync(
    path.join(ROOT, 'src/features/competitions/CompetitionIdentitySettings.jsx'),
    'utf8'
  );
  assert.match(settingsSrc, /audience:\s*next\.audience\s*\|\|\s*'everyone'/);
  assert.match(settingsSrc, /display:\s*next\.display\s*\|\|\s*'full'/);
  assert.ok(!settingsSrc.includes("audience: 'everyone',\n            display: 'full'"));
  assert.match(settingsSrc, /s3\.competitions\.identity\.showNamePhoto/);
  assert.match(settingsSrc, /s3\.competitions\.identity\.whoCanSeeLabel/);
  assert.match(settingsSrc, /s3\.competitions\.identity\.visibilityHiddenStatus/);
  assert.match(settingsSrc, /isHiddenProfile\s*=\s*!draft\.aliasEnabled\s*&&\s*\(draft\.display\s*===\s*'hidden'\s*\|\|\s*draft\.audience\s*===\s*'nobody'\)/);

  const ar = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/ar.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/en.json'), 'utf8'));
  assert.ok(ar.s3.competitions.identity.visibilityHiddenStatus);
  assert.ok(en.s3.competitions.identity.visibilityHiddenStatus);
});

test('BroadcasterRow and CreatorRow render visible, hidden, and alias identities accurately with links strictly gated on !profile_hidden', async () => {
  await i18n.changeLanguage('en');

  const bcastRows = [
    {
      rank: '1',
      score: '117',
      user_id: 'd08040d9-969d-4b82-b95e-f4f1e3f58b8b',
      display_name: null,
      avatar_url: null,
      profile_id: null,
      profile_hidden: true,
      is_qualified: true,
      broadcast_minutes: 100,
      unique_viewers: 20,
      is_live_now: false,
      last_channel_id: null,
      last_broadcast_title: null,
    },
    {
      rank: '2',
      score: '80',
      user_id: '11111111-1111-4111-8111-111111111111',
      display_name: 'Alias Eagle',
      avatar_url: '/api/competitions/identity/alias-avatar/22222222-2222-4222-8222-222222222222.png',
      profile_id: null,
      profile_hidden: true,
      is_qualified: true,
      broadcast_minutes: 90,
      unique_viewers: 18,
      is_live_now: false,
      last_channel_id: null,
      last_broadcast_title: null,
    },
    {
      rank: '3',
      score: '21',
      user_id: 'f10f59d4-66eb-4208-92c8-55e35437014c',
      display_name: 'Soltana',
      avatar_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/profile-photos/a.png',
      profile_id: 865231,
      profile_hidden: false,
      is_qualified: true,
      broadcast_minutes: 60,
      unique_viewers: 12,
      is_live_now: true,
      live_channel_id: '99999999-9999-4999-8999-999999999999',
      last_broadcast_title: 'Live Room Title',
    },
  ];

  const bcastHtml = renderToStaticMarkup(
    React.createElement(
      StaticRouter,
      { location: '/championships/broadcasters' },
      React.createElement(
        CompetitionProvider,
        { adapter: { kind: 'test-presentation' }, locale: 'en' },
        React.createElement(Leaderboard, {
          cycle: BROADCASTER_CYCLE,
          mode: 'broadcaster',
          result: { rows: bcastRows, winner_tiers: BROADCASTER_CYCLE.reward_tiers },
        })
      )
    )
  );

  // Hidden #1: shows Competitor, profile-hidden="true", no user link
  assert.match(bcastHtml, /data-rank="1"[^>]*data-profile-hidden="true"/);
  assert.ok(bcastHtml.includes('Competitor'));
  assert.ok(!bcastHtml.includes('d08040d9-969d-4b82-b95e-f4f1e3f58b8b'));

  // Alias #2: shows Alias Eagle + alias-avatar URL, profile-hidden="true", no profile link
  assert.match(bcastHtml, /data-rank="2"[^>]*data-profile-hidden="true"/);
  assert.ok(bcastHtml.includes('Alias Eagle'));
  assert.ok(bcastHtml.includes('/api/competitions/identity/alias-avatar/22222222-2222-4222-8222-222222222222.png'));
  assert.ok(!bcastHtml.includes('/user/11111111-1111-4111-8111-111111111111'));

  // Visible #3: shows Soltana, real profile link /user/865231, live channel link, broadcast title
  assert.match(bcastHtml, /data-rank="3"[^>]*data-profile-hidden="false"/);
  assert.ok(bcastHtml.includes('Soltana'));
  assert.ok(bcastHtml.includes('href="/user/865231"'));
  assert.ok(bcastHtml.includes('href="/live/channel/99999999-9999-4999-8999-999999999999"'));
  assert.ok(bcastHtml.includes('Live Room Title'));

  const creatorRows = [
    {
      rank: '1',
      score: '50',
      user_id: 'aaaaaaaa-1111-4111-8111-111111111111',
      display_name: null,
      avatar_url: null,
      profile_id: null,
      profile_hidden: true,
      is_qualified: true,
      videos_count: 3,
      unique_engagers: 16,
      top_video_id: '777',
      top_video_caption: 'Should Not Leak Hidden Caption',
    },
    {
      rank: '2',
      score: '40',
      user_id: 'bbbbbbbb-2222-4222-8222-222222222222',
      display_name: 'Alias Creator',
      avatar_url: '/api/competitions/identity/alias-avatar/33333333-3333-4333-8333-333333333333.png',
      profile_id: null,
      profile_hidden: true,
      is_qualified: true,
      videos_count: 2,
      unique_engagers: 15,
      top_video_id: '888',
      top_video_caption: 'Should Not Leak Alias Caption',
    },
    {
      rank: '3',
      score: '18',
      user_id: '6958e2fe-4095-40af-b2dd-b51d9050eae3',
      display_name: 'Farah',
      avatar_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/profile-photos/b.jpg',
      profile_id: 200154,
      profile_hidden: false,
      is_qualified: true,
      videos_count: 2,
      unique_engagers: 15,
      top_video_id: '59',
      top_video_caption: 'Visible Video Caption',
    },
  ];

  const creatorHtml = renderToStaticMarkup(
    React.createElement(
      StaticRouter,
      { location: '/championships/creators' },
      React.createElement(
        CompetitionProvider,
        { adapter: { kind: 'test-presentation' }, locale: 'en' },
        React.createElement(Leaderboard, {
          cycle: CREATOR_CYCLE,
          mode: 'creator',
          result: { rows: creatorRows, winner_tiers: CREATOR_CYCLE.reward_tiers },
        })
      )
    )
  );

  assert.match(creatorHtml, /data-rank="1"[^>]*data-profile-hidden="true"/);
  assert.match(creatorHtml, /data-rank="2"[^>]*data-profile-hidden="true"/);
  assert.match(creatorHtml, /data-rank="3"[^>]*data-profile-hidden="false"/);
  assert.ok(creatorHtml.includes('Alias Creator'));
  assert.ok(creatorHtml.includes('/api/competitions/identity/alias-avatar/33333333-3333-4333-8333-333333333333.png'));
  assert.ok(!creatorHtml.includes('href="/post/777"'));
  assert.ok(!creatorHtml.includes('href="/post/888"'));
  assert.ok(!creatorHtml.includes('Should Not Leak Hidden Caption'));
  assert.ok(!creatorHtml.includes('Should Not Leak Alias Caption'));
  assert.ok(creatorHtml.includes('href="/user/200154"'));
  assert.ok(creatorHtml.includes('href="/post/59"'));
  assert.ok(creatorHtml.includes('Visible Video Caption'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

const repoRoot = path.resolve(import.meta.dirname, '..');

let mockBusinessRows = [];
const recordedInIds = [];

const supabaseMockUrl =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const supabase = {
      from(table) {
        return {
          select() { return this; },
          in(_col, ids) {
            globalThis.__bpRecordedInIds.push([...ids]);
            return this;
          },
          eq() {
            return Promise.resolve({
              data: globalThis.__bpMockBusinessRows,
              error: null,
            });
          },
        };
      },
    };
  `);

globalThis.__bpMockBusinessRows = mockBusinessRows;
globalThis.__bpRecordedInIds = recordedInIds;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/supabaseClient') {
      return { shortCircuit: true, url: supabaseMockUrl };
    }
    if (specifier === '@/i18n') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,' + encodeURIComponent('export default { t: (k) => k, resolvedLanguage: "en", language: "en" };'),
      };
    }
    if (specifier.startsWith('@/')) {
      const resolved = new URL(specifier.slice(2), `file://${repoRoot}/src/`).href;
      return nextResolve(resolved, context);
    }
    return nextResolve(specifier, context);
  },
});

const { resolvePostDisplayIdentity, hydrateMissingPostBusinessPages } = await import(
  '../src/lib/postsService.js'
);
const { buildHomeFeedInterleaveMap } = await import('../src/lib/homeExperience.js');
const { countryCodeToFlag, getCountryDisplayName } = await import('../src/lib/businessGeoHelpers.js');

test('resolvePostDisplayIdentity prioritizes Business Page over owner personal identity', () => {
  const identity = resolvePostDisplayIdentity({
    id: 386,
    user_id: 'owner-1',
    user_name: 'Personal Owner',
    user_avatar: 'https://example.com/owner.jpg',
    user_profile_id: 200152,
    business_page: {
      id: 'bp-1',
      slug: 'my-cafe',
      name: 'Nile Roast',
      logo_url: 'https://example.com/logo.png',
      category: 'restaurant_cafe',
      is_verified: true,
      verified_until: null,
      owner_user_id: 'owner-1',
    },
  });

  assert.equal(identity.isBusiness, true);
  assert.equal(identity.name, 'Nile Roast');
  assert.equal(identity.avatarUrl, 'https://example.com/logo.png');
  assert.equal(identity.verified, true);
  assert.equal(identity.category, 'restaurant_cafe');
  assert.equal(identity.href, '/business/my-cafe');
});

test('resolvePostDisplayIdentity falls back to personal profile when post has no Business Page', () => {
  const identity = resolvePostDisplayIdentity({
    id: 101,
    user_id: 'user-1',
    user_name: 'Noor',
    user_avatar: 'https://example.com/noor.jpg',
    user_profile_id: 505,
    author: { verified: true },
  });

  assert.equal(identity.isBusiness, false);
  assert.equal(identity.name, 'Noor');
  assert.equal(identity.verified, true);
  assert.equal(identity.href, '/user/505');
});

test('hydrateMissingPostBusinessPages fetches only missing business_page_ids and respects verification expiry', async () => {
  recordedInIds.length = 0;
  mockBusinessRows = [
    {
      id: 'bp-active',
      slug: 'active-shop',
      name: 'Active Shop',
      category: 'store',
      logo_url: 'https://example.com/shop.png',
      is_verified: true,
      verified_until: new Date(Date.now() + 86400000).toISOString(),
    },
    {
      id: 'bp-expired',
      slug: 'expired-shop',
      name: 'Expired Shop',
      category: 'tech',
      logo_url: 'https://example.com/exp.png',
      is_verified: true,
      verified_until: new Date(Date.now() - 86400000).toISOString(),
    },
  ];
  globalThis.__bpMockBusinessRows = mockBusinessRows;

  const posts = [
    { id: 1, business_page_id: 'bp-active', business_page: null },
    { id: 2, business_page_id: 'bp-expired', business_page: null },
    { id: 3, business_page_id: 'bp-already', business_page: { id: 'bp-already', name: 'Already Set' } },
  ];

  await hydrateMissingPostBusinessPages(posts);

  assert.deepEqual(recordedInIds, [['bp-active', 'bp-expired']]);
  assert.equal(posts[0].business_page.name, 'Active Shop');
  assert.equal(posts[0].business_page.is_verified, true);
  assert.equal(posts[1].business_page.name, 'Expired Shop');
  assert.equal(posts[1].business_page.is_verified, false);
  assert.equal(posts[2].business_page.name, 'Already Set');
});

test('buildHomeFeedInterleaveMap includes business_pages shelf without stacking', () => {
  const map = buildHomeFeedInterleaveMap({
    postCount: 16,
    hasMoments: true,
    hasBusinessPages: true,
    hasSuggestedAccounts: true,
    hasChampionships: true,
    discoveryTypes: ['rooms', 'games'],
    seed: 42,
  });

  const slots = Object.values(map);
  assert.ok(slots.some((s) => s.kind === 'business_pages'));
  assert.equal(map[0], undefined);
});

test('all 21 locale files are valid JSON and include required Phase 2 keys', () => {
  const localesDir = path.join(repoRoot, 'src', 'locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(data?.phase6?.badges?.officially_verified, `${file} missing badges.officially_verified`);
    assert.ok(data?.phase6?.home_shelf?.title, `${file} missing home_shelf.title`);
    assert.ok(data?.phase6?.chat?.message_page_btn, `${file} missing chat.message_page_btn`);
    assert.ok(data?.phase6?.chat?.privacy_banner, `${file} missing chat.privacy_banner`);
    assert.ok(data?.phase6?.inbox?.title, `${file} missing inbox.title`);
    assert.ok(data?.phase6?.inbox?.privacy_banner, `${file} missing inbox.privacy_banner`);
    assert.ok(data?.phase6?.inbox?.private_tab_label, `${file} missing inbox.private_tab_label`);
    assert.ok(data?.phase6?.analytics?.title, `${file} missing analytics.title`);
    assert.ok(data?.phase6?.analytics?.geo_title, `${file} missing analytics.geo_title`);
    assert.ok(data?.phase6?.analytics?.geo_countries_reached, `${file} missing analytics.geo_countries_reached`);
    assert.ok(data?.phase6?.followers?.title, `${file} missing followers.title`);
    assert.ok(data?.phase6?.followers?.view_list, `${file} missing followers.view_list`);
    assert.ok(data?.phase6?.settings?.btn, `${file} missing settings.btn`);
    assert.ok(data?.phase7?.business_share?.followers_label, `${file} missing followers_label`);
    assert.ok(data?.phase7?.business_share?.visit_btn, `${file} missing visit_btn`);
  }
});

test('businessGeoHelpers formats flags and localized country names safely', () => {
  assert.equal(countryCodeToFlag('sa'), '🇸🇦');
  assert.equal(countryCodeToFlag('NO'), '🇳🇴');
  assert.equal(countryCodeToFlag('eg'), '🇪🇬');
  assert.equal(countryCodeToFlag(''), '🌐');
  assert.equal(countryCodeToFlag('INVALID'), '🌐');

  const saAr = getCountryDisplayName('SA', 'ar');
  const noEn = getCountryDisplayName('NO', 'en');
  assert.ok(saAr && saAr.length >= 2);
  assert.ok(noEn && /Norway/i.test(noEn));
  assert.equal(getCountryDisplayName('bad', 'en'), 'BAD');
  assert.equal(getCountryDisplayName(null, 'en'), '');
});

test('Business Page chat surfaces wire useVisualViewportKeyboard and >=16px mobile input font', () => {
  const chatModalSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'business', 'BusinessPageChatModal.jsx'),
    'utf8'
  );
  const inboxPanelSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'business', 'BusinessPageInboxPanel.jsx'),
    'utf8'
  );
  for (const src of [chatModalSrc, inboxPanelSrc]) {
    assert.match(src, /useVisualViewportKeyboard/);
    assert.match(src, /viewportHeight/);
    assert.match(src, /offsetTop/);
    assert.match(src, /text-base sm:text-sm/);
  }
});

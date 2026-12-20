import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasRealAvatar, isPlaceholderAvatarUrl, TEMP_PROFILE_CARTOON_URL } from '../src/lib/avatarPolicy.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('Suggested badges and strip use calm sky/indigo colors instead of red/rose', () => {
  const circle = read('src/components/home/ActiveCircleStrip.jsx');
  assert.match(circle, /bg-sky-50 px-1\.5 py-0\.5 text-\[9px\] font-bold text-sky-700/);
  assert.doesNotMatch(circle, /bg-rose-50 px-1\.5 py-0\.5 text-\[9px\] font-bold text-rose-700/);

  const strip = read('src/components/home/SuggestedAccountsStrip.jsx');
  assert.doesNotMatch(strip, /rose-/);
  assert.match(strip, /border-sky-100\/90/);
  assert.match(strip, /text-sky-700 border border-sky-200\/80/);
});

test('hasRealAvatar and discovery queries exclude placeholder/default avatars', () => {
  assert.equal(isPlaceholderAvatarUrl(TEMP_PROFILE_CARTOON_URL), true);
  assert.equal(isPlaceholderAvatarUrl('https://cdn.example.com/default-avatar.png'), true);
  assert.equal(isPlaceholderAvatarUrl('https://api.dicebear.com/7.x/avataaars/svg?seed=x'), true);
  assert.equal(isPlaceholderAvatarUrl('https://cdn.example.com/users/real-photo.jpg'), false);

  assert.equal(hasRealAvatar({ avatar_url: TEMP_PROFILE_CARTOON_URL, avatar_is_placeholder: false }), false);
  assert.equal(hasRealAvatar({ avatar_url: 'https://cdn.example.com/real.jpg', avatar_is_placeholder: true }), false);
  assert.equal(hasRealAvatar({ avatar_url: 'https://cdn.example.com/real.jpg', avatar_is_placeholder: false }), true);

  const circle = read('src/components/home/ActiveCircleStrip.jsx');
  assert.match(circle, /hasRealAvatar\(person\)/);

  const strip = read('src/components/home/SuggestedAccountsStrip.jsx');
  assert.match(strip, /hasRealAvatar\(item\)/);

  const homeApi = read('src/lib/homeApi.js');
  assert.match(homeApi, /filter\(\(person\) => hasRealAvatar\(person\)\)/);

  const migration = read('supabase/migrations/20261220213000_filter_placeholder_avatars_from_discovery.sql');
  assert.match(migration, /CREATE OR REPLACE FUNCTION famo_private\.has_real_avatar/);
  assert.match(migration, /public\.get_active_social_circle/);
  assert.match(migration, /public\.get_suggested_accounts_to_follow/);
  assert.match(migration, /public\.get_recommended_famo_people/);
  assert.match(migration, /public\.search_profiles_rpc/);
});

test('MessagesPage consolidates DND and dm_privacy inside one Chat Settings dialog', () => {
  const msgs = read('src/pages/MessagesPage.jsx');
  assert.match(msgs, /data-testid="messages-settings-btn"/);
  assert.match(msgs, /data-testid="messages-settings-dialog"/);
  assert.match(msgs, /data-testid="messages-settings-dnd-toggle"/);
  assert.match(msgs, /data-testid="messages-settings-privacy-everyone"/);
  assert.match(msgs, /data-testid="messages-settings-privacy-friends"/);
  assert.match(msgs, /toggleDND/);
  assert.match(msgs, /setMyDmPrivacy/);
});

test('Admin Dating & Famo Crush is separated onto dedicated /admin/dating page', () => {
  const dating = read('src/pages/admin/AdminDatingPage.jsx');
  assert.match(dating, /<AdminCrushEconomyPanel \/>/);
  assert.match(dating, /<AdminCrushReportsPanel/);
  assert.match(dating, /<AdminCrushProfileModal/);
  assert.match(dating, /useState\('economy_moderation'\)/);

  const app = read('src/App.jsx');
  assert.match(app, /path="dating"/);
  assert.match(app, /AdminDatingPage/);

  const layout = read('src/pages/admin/AdminLayout.jsx');
  assert.match(layout, /href:\s*'dating'/);
  assert.match(layout, /التعارف والمواعدة/);

  const seed = read('src/pages/admin/AdminSeed.jsx');
  assert.doesNotMatch(seed, /AdminCrushReportsPanel/);
  assert.match(seed, /to="\/admin\/dating"/);

  const games = read('src/pages/admin/AdminGamesPage.jsx');
  assert.doesNotMatch(games, /<AdminCrushEconomyPanel/);
  assert.match(games, /to="\/admin\/dating"/);
});

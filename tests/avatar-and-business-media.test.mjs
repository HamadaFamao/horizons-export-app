import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_BUSINESS_LOGO_URL,
  TEMP_PROFILE_CARTOON_URL,
  isPlaceholderAvatarUrl,
  profileNeedsRealAvatar,
  resolveBusinessLogoUrl,
} from '../src/lib/avatarPolicy.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('avatarPolicy identifies placeholder and missing profile avatars', () => {
  assert.equal(isPlaceholderAvatarUrl(null), true);
  assert.equal(isPlaceholderAvatarUrl(''), true);
  assert.equal(isPlaceholderAvatarUrl('   '), true);
  assert.equal(isPlaceholderAvatarUrl(TEMP_PROFILE_CARTOON_URL), true);
  assert.equal(isPlaceholderAvatarUrl('/default-avatar.svg'), true);
  assert.equal(isPlaceholderAvatarUrl('https://getfamo.com/defaults/temp-profile-cartoon.svg?v=1'), true);
  assert.equal(isPlaceholderAvatarUrl('https://example.supabase.co/storage/v1/object/public/profile-photos/u1/real.jpg'), false);

  assert.equal(profileNeedsRealAvatar(null), false);
  assert.equal(profileNeedsRealAvatar({ avatar_url: null }), true);
  assert.equal(profileNeedsRealAvatar({ avatar_url: TEMP_PROFILE_CARTOON_URL }), true);
  assert.equal(profileNeedsRealAvatar({ avatar_url: 'https://cdn.example.com/p.jpg', avatar_is_placeholder: true }), true);
  assert.equal(profileNeedsRealAvatar({ avatar_url: 'https://cdn.example.com/p.jpg', avatar_is_placeholder: false }), false);
});

test('resolveBusinessLogoUrl never falls back to personal avatar URLs', () => {
  assert.equal(resolveBusinessLogoUrl(null), DEFAULT_BUSINESS_LOGO_URL);
  assert.equal(resolveBusinessLogoUrl(''), DEFAULT_BUSINESS_LOGO_URL);
  assert.equal(resolveBusinessLogoUrl('   '), DEFAULT_BUSINESS_LOGO_URL);
  assert.equal(
    resolveBusinessLogoUrl('https://cdn.example.com/biz-logo.png'),
    'https://cdn.example.com/biz-logo.png'
  );
});

test('default SVG assets exist on disk', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'public/defaults/temp-profile-cartoon.svg')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/defaults/business-space-logo.svg')), true);
});

test('business posts and feeds never fall back to publisher personal avatar', () => {
  const postCard = read('src/components/PostCard.jsx');
  assert.match(postCard, /resolveBusinessLogoUrl\(post\.business_page\.logo_url\)/);
  assert.doesNotMatch(postCard, /post\.business_page\.logo_url\s*\|\|\s*author\?\.avatar_url/);

  const feedSection = read('src/components/business/BusinessPageFeedSection.jsx');
  assert.match(feedSection, /detail\?\.logo_url\s*\|\|\s*p\.business_page\?\.logo_url\s*\|\|\s*DEFAULT_BUSINESS_LOGO_URL/);
  assert.doesNotMatch(feedSection, /p\.business_page\?\.logo_url\s*\|\|\s*p\.user_avatar/);

  const digitalStore = read('src/components/business/SpaceDigitalStoreSection.jsx');
  assert.doesNotMatch(digitalStore, /affiliated_agency\.logo_url\s*\|\|\s*page\.affiliated_agency\.owner_avatar_url/);
});

test('BusinessPagesHub requires logo + cover on creation and exposes QR card to owners & visitors', () => {
  const hub = read('src/pages/BusinessPagesHub.jsx');
  assert.match(hub, /!form\.id && !String\(form\.logo_url \|\| ''\)\.trim\(\)/);
  assert.match(hub, /!form\.id && !String\(form\.cover_url \|\| ''\)\.trim\(\)/);
  assert.match(hub, /business-qr-btn-owner/);
  assert.match(hub, /business-qr-btn-visitor/);
  assert.match(hub, /<SpaceQrCardModal/);
});

test('SpaceQrCardModal exports full branded PNG card and supports sharing', () => {
  const modal = read('src/components/business/SpaceQrCardModal.jsx');
  assert.match(modal, /renderFullQrCardBlob/);
  assert.match(modal, /navigator\.share/);
  assert.match(modal, /qr-card\.png/);
  assert.match(modal, /max-h-\[90dvh\] overflow-y-auto/);
});

test('MandatoryAvatarGate is mounted globally in App.jsx and DB migration protects sole avatar', () => {
  const app = read('src/App.jsx');
  assert.match(app, /MandatoryAvatarGate/);

  const migration = read('supabase/migrations/20261220203000_avatar_enforcement_and_business_media.sql');
  assert.match(migration, /avatar_is_placeholder/);
  assert.match(migration, /cannot_delete_sole_profile_photo/);
  assert.match(migration, /business_logo_required/);
  assert.match(migration, /business_cover_required/);
});

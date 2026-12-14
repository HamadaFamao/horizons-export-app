import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildContextReferralOptions,
  buildUserReferralUrl,
  calculateReferralCommissionGems,
} from '../src/lib/userReferralUtils.js';
import { formatCrushPresence } from '../src/lib/crushPresence.js';
import {
  externalSharePayload,
  sharePath,
  shareText,
} from '../src/lib/contentShare.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('user referral URL builder, context path preservation & 5% Gems commission calculator work accurately', () => {
  assert.equal(
    buildUserReferralUrl('https://getfamo.com/', 'fmabc123'),
    'https://getfamo.com/?ref=FMABC123'
  );
  assert.equal(
    buildUserReferralUrl('https://getfamo.com/', 'fmabc123', '/crush'),
    'https://getfamo.com/crush?ref=FMABC123'
  );
  assert.equal(
    buildUserReferralUrl('https://getfamo.com/', 'fmabc123', '/crush?card=123e4567-e89b-12d3-a456-426614174000'),
    'https://getfamo.com/crush?card=123e4567-e89b-12d3-a456-426614174000&ref=FMABC123'
  );
  assert.equal(
    buildUserReferralUrl('https://getfamo.com', 'fmabc123', '/user/7788'),
    'https://getfamo.com/user/7788?ref=FMABC123'
  );
  assert.equal(
    buildUserReferralUrl('https://getfamo.com', '', '/crush'),
    'https://getfamo.com/crush'
  );

  const opts = buildContextReferralOptions({
    currentPath: '/user/7788',
    profileId: '7788',
    crushCardId: 'abc-123',
    isAr: true,
  });
  assert.equal(opts[0].path, '/user/7788');
  assert.ok(opts.some((o) => o.path === '/crush?card=abc-123'));
  assert.ok(opts.some((o) => o.path === '/'));

  // 5% Gems commission on recharged coins (e.g. 100 coins -> 5 gems)
  assert.equal(calculateReferralCommissionGems(100, 5), 5);
  assert.equal(calculateReferralCommissionGems(1000, 5), 50);
  assert.equal(calculateReferralCommissionGems(55, 5), 2);
  assert.equal(calculateReferralCommissionGems(0, 5), 0);
  assert.equal(calculateReferralCommissionGems(-100, 5), 0);
  assert.equal(calculateReferralCommissionGems(200, 10), 20);
});

test('contentShare supports Famo Pulse (/crush) with optional referral code without breaking existing kinds', () => {
  assert.equal(sharePath({ kind: 'crush', id: 'famo-crush' }), '/crush');
  assert.equal(
    sharePath({ kind: 'crush', id: 'famo-crush', refCode: 'fm99aa' }),
    '/crush?ref=FM99AA'
  );
  const sampleCardUuid = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(
    sharePath({ kind: 'crush', id: sampleCardUuid, cardId: sampleCardUuid }),
    `/crush?card=${sampleCardUuid}`
  );
  assert.equal(
    sharePath({ kind: 'crush', id: sampleCardUuid, cardId: sampleCardUuid, refCode: 'fm99aa' }),
    `/crush?card=${sampleCardUuid}&ref=FM99AA`
  );
  assert.equal(
    externalSharePayload({ kind: 'crush', id: 'famo-crush', refCode: 'FM99AA' }, 'https://getfamo.com')?.url,
    'https://getfamo.com/crush?ref=FM99AA'
  );
  assert.equal(
    externalSharePayload({ kind: 'crush', id: sampleCardUuid, cardId: sampleCardUuid, title: 'Noor · نبض فامو' }, 'https://getfamo.com')?.text,
    'Noor · نبض فامو'
  );
  assert.ok(shareText({ kind: 'crush', id: 'famo-crush' }, 'https://getfamo.com')?.includes('/crush'));

  // Preserve existing validations
  assert.equal(sharePath({ kind: 'post', id: '42' }), '/post/42');
  assert.equal(sharePath({ kind: 'room', id: '123e4567-e89b-12d3-a456-426614174000' }), '/rooms/123e4567-e89b-12d3-a456-426614174000');
  assert.equal(sharePath({ kind: 'live', id: 'not-a-uuid' }), null);
});

test('SQL migration enforces 3 free messages once, readable replies, true mutual likes, my_likes, and 5% Gems referral payout', () => {
  const sql = readText(
    'supabase/migrations/20261214020000_famo_crush_enhancements_and_user_referrals.sql'
  );

  // 3 welcome messages + readable replies
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS welcome_messages_remaining integer NOT NULL DEFAULT 3'));
  assert.ok(sql.includes("'welcome_messages_remaining', v_w_msg"));
  assert.ok(sql.includes('SET welcome_messages_remaining = GREATEST(0, welcome_messages_remaining - 1)'));
  assert.ok(sql.includes('v_has_sent_in_thread boolean'));
  assert.ok(sql.includes('v_can_read := (v_can_chat OR v_has_sent_in_thread)'));

  // True mutual match only (no demo synthetic auto-match on one-sided like)
  const swipeStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.dating_swipe_card');
  const swipeEnd = sql.indexOf('CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes', swipeStart);
  assert.ok(swipeStart > 0 && swipeEnd > swipeStart);
  const swipeSql = sql.slice(swipeStart, swipeEnd);
  assert.ok(!swipeSql.includes('IF v_target.is_demo THEN'));
  assert.ok(swipeSql.includes('FROM famo_private.dating_swipes rev'));

  // my_likes list in inbox RPC
  assert.ok(sql.includes("'my_likes', v_my_likes"));

  // Admin-gated permanent user referral paying Gems into wallets & wallet_events
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.user_referral_settings'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.user_referrals'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.user_referral_earnings'));
  assert.ok(sql.includes('public.admin_set_user_referral_access'));
  assert.ok(sql.includes('public.admin_get_user_referral_summary'));
  assert.ok(sql.includes('public.register_user_referral'));
  assert.ok(sql.includes('public.get_my_user_referral_hub'));
  assert.ok(sql.includes('SET gems = COALESCE(gems, 0) + v_commission_gems'));
  assert.ok(sql.includes("'user_referral_commission'"));
});

test('Famo Pulse UI wires Share, Preview Browse, Admin-gated Referral Panel, Blue->Red Like, No match modal, and 3 free messages', () => {
  const crushPage = readText('src/pages/FamoCrushPage.jsx');
  assert.ok(crushPage.includes('data-testid="crush-share-btn"'));
  assert.ok(crushPage.includes('data-testid="crush-referral-btn"'));
  assert.ok(crushPage.includes('referralHub?.enabled'));
  assert.ok(crushPage.includes('data-testid="crush-preview-grid"'));
  assert.ok(crushPage.includes('data-testid="crush-shared-card-modal"'));
  assert.ok(crushPage.includes('cardId: shareTarget?.player_id || state?.card?.player_id || null'));
  assert.ok(
    crushPage.indexOf('const isAr =') >= 0 &&
      crushPage.indexOf('const isAr =') < crushPage.indexOf('[sharedCardParam, isAr]')
  );
  assert.ok(crushPage.includes('ContentShareDialog'));
  assert.ok(crushPage.includes('UserReferralPanel'));

  const myCardSettings = readText('src/features/crush/CrushMyCardSettings.jsx');
  assert.ok(myCardSettings.includes('data-testid="crush-share-my-card-btn"'));

  const discover = readText('src/features/crush/CrushDiscoverDeck.jsx');
  assert.ok(!discover.includes('matchPopup'));
  assert.ok(discover.includes('from-blue-500 to-sky-600'));
  assert.ok(discover.includes('from-rose-500 to-red-600'));
  assert.ok(discover.includes('if (res?.matched === true)'));

  const browse = readText('src/features/crush/CrushBrowseResults.jsx');
  assert.ok(!browse.includes('matchPopup'));
  assert.ok(browse.includes('bg-blue-50 text-blue-600'));
  assert.ok(browse.includes('bg-rose-600 text-white'));

  const matchesChat = readText('src/features/crush/CrushMatchesAndChat.jsx');
  assert.ok(matchesChat.includes('data-testid="crush-inbox-tab-my-likes"'));
  assert.ok(matchesChat.includes('data-testid="crush-my-likes-list"'));
  assert.ok(matchesChat.includes('data-testid="crush-free-messages-banner"'));
  assert.ok(matchesChat.includes('welcomeMessagesRemaining'));

  const adminUsers = readText('src/pages/admin/AdminUsers.jsx');
  assert.ok(adminUsers.includes('adminGetUserReferralSummary'));
  assert.ok(adminUsers.includes('adminListUserReferrals'));
  assert.ok(adminUsers.includes('adminSetUserReferralAccess'));
  assert.ok(adminUsers.includes('data-testid="admin-users-referrals-tab"'));
  assert.ok(adminUsers.includes('data-testid="admin-row-referral-btn"'));
  assert.ok(adminUsers.includes('id="user_referral_toggle"'));

  const profilePage = readText('src/pages/ProfilePage.jsx');
  assert.ok(profilePage.includes('data-testid="profile-referral-btn"'));
  assert.ok(profilePage.includes('UserReferralPanel'));

  const sql2 = readText(
    'supabase/migrations/20261214030000_crush_shared_card_and_admin_referral_directory.sql'
  );
  assert.ok(sql2.includes('public.dating_get_shared_card'));
  assert.ok(sql2.includes('public.admin_list_user_referrals'));

  const appJsx = readText('src/App.jsx');
  assert.ok(appJsx.includes('register_user_referral'));
});

test('crushPresence formats online and last seen accurately & migration 20261214040000 + UI support presence and context referrals', () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);

  const forcedOnlineAr = formatCrushPresence({ isOnline: true, lastActiveAt: null, isAr: true, nowMs: now });
  assert.deepEqual(forcedOnlineAr, { online: true, label: 'نشط الآن', shortLabel: 'أونلاين' });

  const recentOnlineEn = formatCrushPresence({
    isOnline: false,
    lastActiveAt: new Date(now - 5 * 60 * 1000).toISOString(),
    isAr: false,
    nowMs: now,
  });
  assert.equal(recentOnlineEn?.online, true);
  assert.equal(recentOnlineEn?.label, 'Active now');

  const hoursAgoAr = formatCrushPresence({
    isOnline: false,
    lastActiveAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    isAr: true,
    nowMs: now,
  });
  assert.equal(hoursAgoAr?.online, false);
  assert.equal(hoursAgoAr?.label, 'آخر ظهور منذ 3 س');

  assert.equal(formatCrushPresence({ isOnline: false, lastActiveAt: null, isAr: true, nowMs: now }), null);

  const sql4 = readText(
    'supabase/migrations/20261214040000_crush_presence_and_admin_demo_online.sql'
  );
  assert.ok(sql4.includes('ADD COLUMN IF NOT EXISTS admin_force_online boolean NOT NULL DEFAULT false'));
  assert.ok(sql4.includes('famo_private.dating_is_profile_online'));
  assert.ok(sql4.includes("p_action = 'toggle_online'"));
  assert.ok(sql4.includes("p_action = 'set_demos_online'"));
  assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.dating_discover_cards'));
  assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.dating_search_cards'));
  assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.dating_get_shared_card'));
  assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.dating_get_messages'));
  assert.ok(sql4.includes('CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes'));

  const refPanel = readText('src/features/crush/UserReferralPanel.jsx');
  assert.ok(refPanel.includes('data-testid="referral-destination-pills"'));
  assert.ok(refPanel.includes('defaultPath = null'));
  assert.ok(refPanel.includes('buildUserReferralUrl(origin, hub.referral_code, selectedPath)'));

  const profilePage = readText('src/pages/ProfilePage.jsx');
  assert.ok(profilePage.includes('buildContextReferralOptions'));
  assert.ok(profilePage.includes('defaultPath={profile?.profile_id ? `/user/${profile.profile_id}` : \'/\'}'));

  const crushPage = readText('src/pages/FamoCrushPage.jsx');
  assert.ok(crushPage.includes('buildContextReferralOptions'));
  assert.ok(crushPage.includes('data-testid="crush-shared-presence-pill"'));

  const discover = readText('src/features/crush/CrushDiscoverDeck.jsx');
  assert.ok(discover.includes('data-testid="crush-discover-presence-pill"'));

  const browse = readText('src/features/crush/CrushBrowseResults.jsx');
  assert.ok(browse.includes('data-testid="crush-browse-presence-pill"'));

  const chat = readText('src/features/crush/CrushMatchesAndChat.jsx');
  assert.ok(chat.includes('data-testid="crush-chat-presence-pill"'));

  const adminSeed = readText('src/pages/admin/AdminSeed.jsx');
  assert.ok(adminSeed.includes('data-testid="admin-demos-online-summary"'));
  assert.ok(adminSeed.includes('data-testid="admin-demos-online-count-input"'));
  assert.ok(adminSeed.includes('data-testid="admin-demos-apply-online-btn"'));
  assert.ok(adminSeed.includes('data-testid="admin-demos-all-offline-btn"'));
  assert.ok(adminSeed.includes('data-testid="admin-crush-toggle-online-btn"'));

  const sql5 = readText(
    'supabase/migrations/20261214050000_fix_admin_demo_offline_and_count.sql'
  );
  assert.ok(sql5.includes("'online_demo_players'"));
  assert.ok(sql5.includes('v_requested_count'));
  assert.ok(sql5.includes('ORDER BY random()'));
  assert.ok(sql5.includes('LEAST('));
  assert.ok(sql5.includes('NOT famo_private.dating_is_profile_online'));

  const adminModal = readText('src/features/crush/AdminCrushProfileModal.jsx');
  assert.ok(adminModal.includes('data-testid="admin-crush-modal-force-online"'));
  assert.ok(adminModal.includes('admin_force_online: Boolean(adminForceOnline)'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

const repoRoot = path.resolve(import.meta.dirname, '..');

const supabaseMockUrl =
  'data:text/javascript,' +
  encodeURIComponent(`
    export const supabase = {
      rpc: async () => ({ data: null, error: null }),
      from: () => ({ select: () => ({ order: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
      functions: { invoke: async () => ({ data: { ok: false }, error: null }) },
    };
  `);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient.js' || specifier === '@/lib/supabaseClient') {
      return { shortCircuit: true, url: supabaseMockUrl };
    }
    if (specifier.startsWith('@/')) {
      const resolved = new URL(specifier.slice(2), `file://${repoRoot}/src/`).href;
      return nextResolve(resolved, context);
    }
    return nextResolve(specifier, context);
  },
});

const { validatePayoutSplitDetails } = await import('../src/lib/payoutMethodsService.js');
const {
  estimateGemsUsdCents,
  estimateSplitCentsList,
  gemsForUsdAmount,
  minGemsForMinimumPayout,
} = await import('../src/lib/withdrawalPricing.js');

test('validatePayoutSplitDetails validates all 5 payout methods cleanly', () => {
  // 1. Recharge Agent
  assert.equal(validatePayoutSplitDetails('recharge_agent', {}, { agentId: '' }).valid, false);
  assert.equal(validatePayoutSplitDetails('recharge_agent', {}, { agentId: '12' }).valid, true);

  // 2. PayPal
  assert.equal(
    validatePayoutSplitDetails('paypal', { paypal_email: 'invalid-email' }).valid,
    false
  );
  assert.equal(
    validatePayoutSplitDetails('paypal', {
      paypal_email: 'creator@getfamo.com',
      confirm_email: 'other@getfamo.com',
    }).valid,
    false
  );
  const ppOk = validatePayoutSplitDetails('paypal', {
    paypal_email: ' Creator@GetFamo.com ',
    confirm_email: 'creator@getfamo.com',
  });
  assert.equal(ppOk.valid, true);
  assert.equal(ppOk.normalized.paypal_email, 'creator@getfamo.com');

  // 3. Bank Transfer (IBAN / SWIFT / Wise)
  assert.equal(
    validatePayoutSplitDetails('bank_transfer', {
      full_name: 'Ahmed Ali',
      country: 'SA',
      bank_name: 'Al Rajhi Bank',
      iban_or_account: '123',
    }).valid,
    false
  );
  assert.equal(
    validatePayoutSplitDetails('bank_transfer', {
      full_name: 'Ahmed Ali',
      country: 'Saudi Arabia',
      bank_name: 'Al Rajhi Bank',
      iban_or_account: 'SA4420000001234567891234',
      swift_optional: 'rjhisa11',
    }).normalized.swift_optional,
    'RJHISA11'
  );

  // 4. Crypto (USDT TRC-20 & BEP-20)
  assert.equal(
    validatePayoutSplitDetails('crypto', { network: 'TRC-20', wallet_address: '0x123' }).valid,
    false
  );
  assert.equal(
    validatePayoutSplitDetails('crypto', {
      network: 'TRC-20',
      wallet_address: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    }).valid,
    true
  );
  assert.equal(
    validatePayoutSplitDetails('crypto', {
      network: 'BEP-20',
      wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    }).valid,
    true
  );

  // 5. Local Wallet (Egypt InstaPay / Vodafone Cash, Saudi STC Pay)
  assert.equal(
    validatePayoutSplitDetails('local_wallet', {
      country_code: 'EG',
      provider_code: 'instapay',
      account_holder_name: 'Y',
      wallet_identifier: '010',
    }).valid,
    false
  );
  assert.equal(
    validatePayoutSplitDetails('local_wallet', {
      country_code: 'EG',
      provider_code: 'instapay',
      provider_label: 'InstaPay',
      account_holder_name: 'Yousef Mohamed',
      wallet_identifier: 'yousef@instapay',
    }).valid,
    true
  );
  assert.equal(
    validatePayoutSplitDetails('local_wallet', {
      country_code: 'SA',
      provider_code: 'stc_pay',
      provider_label: 'STC Pay',
      account_holder_name: 'Fahad AlOtaibi',
      wallet_identifier: '0551234567',
    }).valid,
    true
  );
});

test('Phase 4 migration implements Crush subscriptions, free browse/likes, locked chat, and payout Show/Hide', () => {
  const sqlSrc = fs.readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261202080000_phase4_crush_subscriptions_and_payout_methods.sql'),
    'utf8'
  );
  assert.match(sqlSrc, /sub_1m_coins.*30000/);
  assert.match(sqlSrc, /sub_3m_coins.*75000/);
  assert.match(sqlSrc, /sub_6m_coins.*135000/);
  assert.match(sqlSrc, /sub_12m_coins.*240000/);
  assert.match(sqlSrc, /rewind_coins.*150/);
  assert.match(sqlSrc, /super_like_coins.*300/);
  assert.match(sqlSrc, /boost_coins.*1200/);
  assert.match(sqlSrc, /dating_subscribe/);
  assert.match(sqlSrc, /dating_toggle_favorite/);
  assert.match(sqlSrc, /dating_open_chat_thread/);
  assert.match(sqlSrc, /dating_favorites/);
  assert.match(sqlSrc, /messages_locked/);
  assert.match(sqlSrc, /subscription_required/);
  assert.match(sqlSrc, /payout_methods_config/);
  assert.match(sqlSrc, /is_visible/);
  assert.match(sqlSrc, /user_saved_payout_methods/);
  assert.match(sqlSrc, /payout_method_unavailable/);
});

test('Phase 4 frontend & Edge Function implement Crush redesign, locked chat, and withdrawal controls', () => {
  const crushPage = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'FamoCrushPage.jsx'), 'utf8');
  assert.match(crushPage, /searchParams\.get\('tab'\)\)\s*\?\s*searchParams\.get\('tab'\)\s*:\s*'browse'/);
  assert.match(crushPage, /CrushSubscriptionModal/);

  const browseSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushBrowseResults.jsx'), 'utf8');
  assert.match(browseSrc, /grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5/);
  assert.match(browseSrc, /toggleCrushFavorite/);
  assert.match(browseSrc, /openCrushChatThread/);
  assert.match(browseSrc, /makeBrowseSeed/);

  const chatSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushMatchesAndChat.jsx'), 'utf8');
  assert.match(chatSrc, /canReadAndSend/);
  assert.match(chatSrc, /blur-xs/);
  assert.match(chatSrc, /onOpenSubscriptionModal/);

  const wdModalSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'agency', 'WithdrawalModal.jsx'), 'utf8');
  assert.match(wdModalSrc, /fetchPayoutMethodsConfig/);
  assert.match(wdModalSrc, /fetchSavedPayoutMethods/);
  assert.match(wdModalSrc, /validatePayoutSplitDetails/);
  assert.match(wdModalSrc, /local_wallet/);

  const panelSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'admin', 'PayoutMethodsAdminPanel.jsx'), 'utf8');
  assert.match(panelSrc, /adminUpdatePayoutMethodConfig/);
  assert.match(panelSrc, /is_visible/);

  const payoutFn = fs.readFileSync(path.join(repoRoot, 'supabase', 'functions', 'paypal-payout', 'index.ts'), 'utf8');
  assert.match(payoutFn, /direct_payout_batch_id/);
  assert.match(payoutFn, /paypal_payouts_not_enabled/);
});

test('Phase 4.1 removes VIP bypass from Famo Crush, removes manual Shuffle, adds confirmation modals, and exposes Payout Methods in Gems Wallet', () => {
  const noVipSql = fs.readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261202090000_phase41_crush_no_vip_bypass.sql'),
    'utf8'
  );
  assert.doesNotMatch(noVipSql, /v_vip_tier\s*>=/);
  assert.doesNotMatch(noVipSql, /v_vip_tier\s*</);
  assert.doesNotMatch(noVipSql, /resolve_active_vip_tier\(v_uid\)\s*>=/);
  assert.match(noVipSql, /v_is_unlimited boolean := v_is_staff;/);
  assert.match(noVipSql, /'can_see_likes_clear',\s*v_can_chat/);

  const crushPage = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'FamoCrushPage.jsx'), 'utf8');
  assert.doesNotMatch(crushPage, /vipTier/);

  const browseSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushBrowseResults.jsx'), 'utf8');
  assert.doesNotMatch(browseSrc, /\bShuffle\b/);
  assert.doesNotMatch(browseSrc, /تبديل الترتيب/);
  assert.match(browseSrc, /visibilitychange/);
  assert.match(browseSrc, /confirmAction/);

  const subModalSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushSubscriptionModal.jsx'), 'utf8');
  assert.match(subModalSrc, /pendingConfirm/);
  assert.match(subModalSrc, /setPendingConfirm/);

  const deckSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushDiscoverDeck.jsx'), 'utf8');
  assert.doesNotMatch(deckSrc, /vipTier/);
  assert.match(deckSrc, /confirmAction/);
  assert.match(deckSrc, /onOpenSubscriptionModal/);

  const matchesSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushMatchesAndChat.jsx'), 'utf8');
  assert.doesNotMatch(matchesSrc, /navigate\('\/plans'\)/);

  const walletSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'WalletPage.jsx'), 'utf8');
  assert.match(walletSrc, /WithdrawalModal/);
  assert.match(walletSrc, /fetchPayoutMethodsConfig/);
  assert.match(walletSrc, /convertGemsToCoins/);
  assert.match(walletSrc, /withdrawModalOpen/);
});

test('Phase 4.2 adds Crush Realtime signals, nav badges + mute toggle, single-tap mobile send, Messages rename, and direct Profile quick-badges with Withdrawal', () => {
  const rtSql = fs.readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261202100000_phase42_crush_realtime_and_notifications.sql'),
    'utf8'
  );
  assert.match(rtSql, /crush_message_signals/);
  assert.match(rtSql, /supabase_realtime/);
  assert.match(rtSql, /dating_get_unread_summary/);
  assert.match(rtSql, /dating_set_notifications_enabled/);
  assert.match(rtSql, /notifications_enabled/);

  const arJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src', 'locales', 'ar.json'), 'utf8'));
  const enJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src', 'locales', 'en.json'), 'utf8'));
  assert.equal(arJson.crush.tabs.matches, 'الرسائل');
  assert.equal(enJson.crush.tabs.matches, 'Messages');

  const hookSrc = fs.readFileSync(path.join(repoRoot, 'src', 'hooks', 'useCrushUnread.js'), 'utf8');
  assert.match(hookSrc, /crush_message_signals/);
  assert.match(hookSrc, /crushBadge/);

  const navSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'MobileBottomNav.jsx'), 'utf8');
  assert.match(navSrc, /useCrushUnread/);
  assert.match(navSrc, /badge:\s*crushBadge/);

  const hdrSrc = fs.readFileSync(path.join(repoRoot, 'src', 'components', 'AppHeader.jsx'), 'utf8');
  assert.match(hdrSrc, /useCrushUnread/);
  assert.match(hdrSrc, /badge:\s*crushBadge/);

  const crushPageSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'FamoCrushPage.jsx'), 'utf8');
  assert.match(crushPageSrc, /setCrushNotificationsEnabled/);
  assert.match(crushPageSrc, /handleToggleNotifications/);

  const chatSrc = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'crush', 'CrushMatchesAndChat.jsx'), 'utf8');
  assert.match(chatSrc, /crush_message_signals/);
  assert.match(chatSrc, /onTouchStart/);
  assert.match(chatSrc, /onTouchEnd/);
  assert.match(chatSrc, /sendingRef/);

  const profileSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'ProfilePage.jsx'), 'utf8');
  assert.doesNotMatch(profileSrc, /details_and_tools/);
  assert.doesNotMatch(profileSrc, /OwnerProfileLinks/);
  assert.match(profileSrc, /activeQuickSection/);
  assert.match(profileSrc, /WithdrawalModal/);
  assert.match(profileSrc, /setIsBagModalOpen/);
  assert.match(profileSrc, /onWithdraw/);
});

test('Phase 4.3 supports partial Gems/USD conversion, mobile keyboard avoidance, balanced Gems buttons, and responsive Inventory Bag', () => {
  const familyQuote = { withdrawable_gems: 810080, usd_cents: 40504 };
  assert.equal(estimateGemsUsdCents(familyQuote, 4000), 200);
  assert.equal(gemsForUsdAmount(familyQuote, '150'), 300000);
  assert.equal(minGemsForMinimumPayout(familyQuote, 100), 200000);
  assert.deepEqual(estimateSplitCentsList(familyQuote, [4000, 10000]), [200, 500]);

  const userQuote = { withdrawable_gems: 150000, usd_cents: 10000 };
  assert.equal(estimateGemsUsdCents(userQuote, 150000), 10000);
  assert.equal(minGemsForMinimumPayout(userQuote, 100), 150000);

  const partialSql = fs.readFileSync(
    path.join(repoRoot, 'supabase', 'migrations', '20261202110000_phase43_partial_usd_withdrawal_support.sql'),
    'utf8'
  );
  assert.match(partialSql, /v_total_gems > v_withdrawable/);
  assert.match(partialSql, /minimum_payout_100_usd/);
  assert.match(partialSql, /r\.gems_requested > v_withdrawable/);

  const statsSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'profile', 'OwnerProfileStats.jsx'),
    'utf8'
  );
  assert.match(statsSrc, /bg-indigo-600/);
  assert.match(statsSrc, /bg-emerald-600/);

  const wdSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'agency', 'WithdrawalModal.jsx'),
    'utf8'
  );
  assert.match(wdSrc, /useVisualViewportKeyboard/);
  assert.match(wdSrc, /useKeepFocusedInputVisible/);
  assert.match(wdSrc, /estimateGemsUsdCents/);
  assert.match(wdSrc, /gemsForUsdAmount/);

  const invSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'features', 'inventory', 'ProfileInventory.jsx'),
    'utf8'
  );
  assert.match(invSrc, /embedded = false/);

  const invCss = fs.readFileSync(
    path.join(repoRoot, 'src', 'features', 'inventory', 'inventory.css'),
    'utf8'
  );
  assert.match(invCss, /repeat\(2,minmax\(0,1fr\)\)/);
});

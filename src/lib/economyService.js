import { supabase } from '@/lib/supabaseClient';

export function emitWalletUpdated() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('famo-wallet-updated'));
  window.dispatchEvent(new Event('famo-cosmetics-changed'));
}

export async function fetchEconomyConfig() {
  const { data, error } = await supabase
    .from('economy_platform_config')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  return data || {
    coins_per_usd: 1000,
    gems_to_coins_per_1000: 600,
    min_gems_conversion: 1000,
    coin_gift_fee_percent: 5,
    paypal_enabled: false,
    paypal_mode: 'live',
    paypal_client_id: '',
    paypal_currency: 'USD',
    stripe_enabled: false,
    stripe_mode: 'live',
    stripe_publishable_key: '',
    stripe_currency: 'USD',
    stripe_vipps_nok_enabled: true,
    stripe_nok_per_usd: 10.8,
    vipps_enabled: false,
    vipps_mode: 'test',
    vipps_currency: 'NOK',
    vipps_nok_per_usd: 10.8,
    vipps_allowed_countries: ['NO'],
    paypal_allowed_countries: ['ALL'],
    stripe_allowed_countries: ['ALL'],
    gateway_country_match_mode: 'ip_or_profile',
  };
}

export async function fetchCoinPackages(includeInactive = false) {
  let query = supabase
    .from('coin_packages')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('price_usd', { ascending: true });
  if (!includeInactive) {
    query = query.eq('is_active', true);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function fetchVipPlanCatalog(includeInactive = false) {
  let query = supabase
    .from('vip_plan_catalog')
    .select('*')
    .order('sort_order', { ascending: true });
  if (!includeInactive) {
    query = query.eq('is_active', true);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function fetchStoreCatalogItems(includeInactive = false) {
  let query = supabase
    .from('store_catalog_items')
    .select('*')
    .order('sort_order', { ascending: true });
  if (!includeInactive) {
    query = query.eq('is_active', true);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function lookupRecipientByProfileId(profileId) {
  const numericId = Number(String(profileId || '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(numericId) || numericId <= 0) {
    return { found: false };
  }
  const { data, error } = await supabase.rpc('lookup_recipient_by_profile_id', {
    p_profile_id: numericId,
  });
  if (error) throw error;
  return data || { found: false };
}

export async function listPublicRechargeAgents(countryCode = null) {
  const { data, error } = await supabase.rpc('list_public_recharge_agents', {
    p_country_code: countryCode || null,
  });
  if (error) throw error;
  return data || [];
}

export async function convertGemsToCoins(gemsAmount) {
  const { data, error } = await supabase.rpc('convert_gems_to_coins', {
    p_gems_to_convert: Number(gemsAmount),
  });
  if (error) throw error;
  if (!data?.success) {
    throw new Error(data?.error || 'Conversion failed');
  }
  emitWalletUpdated();
  return data;
}

export async function giftWalletCoins({ recipientProfileId, coins, message }) {
  const { data, error } = await supabase.rpc('gift_wallet_coins_to_user', {
    p_recipient_profile_id: Number(recipientProfileId),
    p_coins: Number(coins),
    p_message: message || null,
  });
  if (error) throw error;
  emitWalletUpdated();
  return data;
}

export async function purchaseOrGiftVipWithCoins({
  planKey,
  recipientProfileId = null,
  message = null,
  expectedCoins = null,
}) {
  const { data, error } = await supabase.rpc('purchase_or_gift_vip_with_coins', {
    p_plan_key: planKey,
    p_recipient_profile_id: recipientProfileId ? Number(recipientProfileId) : null,
    p_message: message || null,
    p_expected_coins: expectedCoins != null ? Number(expectedCoins) : null,
  });
  if (error) throw error;
  emitWalletUpdated();
  return data;
}

export async function fetchMyVipVouchers() {
  const { data, error } = await supabase.rpc('get_my_vip_vouchers');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function activateMyVipVoucher(voucherId) {
  if (!voucherId) {
    throw new Error('Missing VIP voucher ID');
  }
  const { data, error } = await supabase.rpc('activate_my_vip_voucher', {
    p_voucher_id: voucherId,
  });
  if (error) throw error;
  if (data?.ok) {
    emitWalletUpdated();
  }
  return data;
}

export async function purchaseOrGiftStoreCosmetic({
  itemCode,
  recipientProfileId = null,
  message = null,
  expectedCoins = null,
  durationDays = null,
  equipNow = false,
}) {
  const { data, error } = await supabase.rpc('purchase_or_gift_store_cosmetic', {
    p_item_code: itemCode,
    p_recipient_profile_id: recipientProfileId ? Number(recipientProfileId) : null,
    p_message: message || null,
    p_expected_coins: expectedCoins != null ? Number(expectedCoins) : null,
    p_duration_days: durationDays != null && Number(durationDays) > 0 ? Number(durationDays) : null,
    p_equip_now: Boolean(equipNow),
  });
  if (error) throw error;
  emitWalletUpdated();
  return data;
}

export async function equipStoreAwardNow(slot, awardId) {
  if (!slot || !awardId) {
    throw new Error('Missing cosmetic slot or award ID');
  }
  const readRes = await supabase.rpc('cosmetic_inventory_read');
  if (readRes.error) throw readRes.error;
  const revision = readRes.data?.revision ?? 0;

  let equipRes = await supabase.rpc('cosmetic_inventory_equip', {
    p_slot: slot,
    p_award: awardId,
    p_expected_revision: String(revision),
  });

  if (equipRes.error?.code === 'PT409' || equipRes.error?.message?.includes('cosmetic_loadout_conflict')) {
    const retryRead = await supabase.rpc('cosmetic_inventory_read');
    if (retryRead.error) throw retryRead.error;
    equipRes = await supabase.rpc('cosmetic_inventory_equip', {
      p_slot: slot,
      p_award: awardId,
      p_expected_revision: String(retryRead.data?.revision ?? 0),
    });
  }

  if (equipRes.error) throw equipRes.error;
  emitWalletUpdated();
  return equipRes.data;
}

export async function fetchWalletActivityList(userId) {
  if (!userId) return [];
  const { data, error } = await supabase.rpc('get_wallet_activity', {
    p_user_id: userId,
  });
  if (error) throw error;
  return data || [];
}

// ============================================================================
// PayPal Checkout Edge Function Wrappers
// ============================================================================
async function invokePayPalFunction(payload) {
  const { data, error } = await supabase.functions.invoke('paypal-checkout', {
    body: payload,
  });
  if (error) {
    const contextMsg = error?.context?.message || error?.message || 'PayPal service error';
    throw new Error(contextMsg);
  }
  if (data && data.ok === false) {
    throw new Error(data.detail || data.error || 'PayPal request failed');
  }
  return data;
}

let sdkLoadPromise = null;
let loadedSdkSrc = '';

export function loadPayPalSdkScript(clientId, currency = 'USD') {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !clientId) {
      reject(new Error('PayPal Client ID is missing'));
      return;
    }

    const expectedSrc = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
      clientId
    )}&currency=${encodeURIComponent(currency)}&intent=capture&enable-funding=card`;

    if (window.paypal?.Buttons && loadedSdkSrc === expectedSrc) {
      resolve(window.paypal);
      return;
    }

    if (sdkLoadPromise && loadedSdkSrc === expectedSrc) {
      sdkLoadPromise.then(resolve).catch(reject);
      return;
    }

    const existing = document.getElementById('famo-paypal-sdk');
    if (existing && existing.getAttribute('src') === expectedSrc && window.paypal?.Buttons) {
      loadedSdkSrc = expectedSrc;
      resolve(window.paypal);
      return;
    }

    if (existing && existing.getAttribute('src') !== expectedSrc) {
      existing.remove();
      try {
        delete window.paypal;
      } catch {
        window.paypal = undefined;
      }
    }

    loadedSdkSrc = expectedSrc;
    sdkLoadPromise = new Promise((res, rej) => {
      const script = existing && existing.getAttribute('src') === expectedSrc ? existing : document.createElement('script');
      if (!script.id) {
        script.id = 'famo-paypal-sdk';
        script.src = expectedSrc;
        script.async = true;
        document.head.appendChild(script);
      }
      script.onload = () => {
        if (window.paypal?.Buttons) {
          res(window.paypal);
        } else {
          sdkLoadPromise = null;
          rej(new Error('PayPal SDK loaded without Buttons API'));
        }
      };
      script.onerror = () => {
        sdkLoadPromise = null;
        rej(new Error('Failed to load PayPal Checkout SDK'));
      };
    });

    sdkLoadPromise.then(resolve).catch(reject);
  });
}

export async function getFastPayPalPublicConfig() {
  try {
    const cfg = await fetchEconomyConfig();
    const mode = String(cfg?.paypal_mode || 'live').toLowerCase() === 'sandbox' ? 'sandbox' : 'live';
    const clientId = String(
      mode === 'sandbox' ? cfg?.paypal_sandbox_client_id || '' : cfg?.paypal_client_id || ''
    ).trim();
    const enabled = Boolean(cfg?.paypal_enabled && clientId);
    if (enabled) {
      return {
        ok: true,
        enabled: true,
        mode,
        clientId,
        currency: String(cfg?.paypal_currency || 'USD').toUpperCase(),
      };
    }
  } catch {
    /* fallback to Edge Function */
  }
  return getPayPalPublicConfig();
}

export async function preloadPayPalSdk() {
  try {
    const cfg = await getFastPayPalPublicConfig();
    if (cfg?.enabled && cfg?.clientId) {
      await loadPayPalSdkScript(cfg.clientId, cfg.currency);
    }
  } catch {
    /* silent background preload */
  }
}

export async function getPayPalPublicConfig() {
  return invokePayPalFunction({ action: 'get-config' });
}

export async function testPayPalConnection() {
  return invokePayPalFunction({ action: 'test-connection' });
}

export async function searchGiftRecipients(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const { data, error } = await supabase.rpc('search_gift_recipients', {
    p_query: q,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminSearchUsersLookup(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const { data, error } = await supabase.rpc('admin_search_users_lookup', {
    p_query: q,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function createPayPalOrder({
  orderKind,
  itemKey,
  recipientProfileId = null,
  giftMessage = '',
  returnUrl = '',
  cancelUrl = '',
  customCoins = null,
  customUsd = null,
  storeDurationDays = undefined,
}) {
  const payload = {
    action: 'create-order',
    orderKind,
    itemKey: String(itemKey),
    recipientProfileId: recipientProfileId ? Number(recipientProfileId) : null,
    giftMessage: giftMessage || '',
    returnUrl: returnUrl || '',
    cancelUrl: cancelUrl || '',
  };
  if (customCoins != null) payload.customCoins = Number(customCoins);
  if (customUsd != null) payload.customUsd = Number(customUsd);
  if (storeDurationDays !== undefined) {
    payload.storeDurationDays =
      storeDurationDays != null && Number(storeDurationDays) > 0 ? Number(storeDurationDays) : null;
  }
  return invokePayPalFunction(payload);
}

export async function capturePayPalOrder(orderId) {
  const res = await invokePayPalFunction({
    action: 'capture-order',
    orderId,
  });
  emitWalletUpdated();
  return res;
}

export async function reconcilePayPalOrder(orderId) {
  const res = await invokePayPalFunction({
    action: 'reconcile-order',
    orderId,
  });
  emitWalletUpdated();
  return res;
}

// ============================================================================
// Stripe Checkout Edge Function Wrappers (Cards / Apple Pay / Google Pay / Vipps)
// ============================================================================
async function invokeStripeFunction(payload) {
  const { data, error } = await supabase.functions.invoke('stripe-checkout', {
    body: payload,
  });
  if (error) {
    const contextMsg = error?.context?.message || error?.message || 'Stripe service error';
    throw new Error(contextMsg);
  }
  if (data && data.ok === false) {
    throw new Error(data.detail || data.error || 'Stripe request failed');
  }
  return data;
}

export async function getStripePublicConfig() {
  try {
    const cfg = await fetchEconomyConfig();
    const mode = String(cfg?.stripe_mode || 'live').toLowerCase() === 'test' ? 'test' : 'live';
    const publishableKey = String(
      mode === 'test' ? cfg?.stripe_test_publishable_key || '' : cfg?.stripe_publishable_key || ''
    ).trim();
    if (cfg && cfg.stripe_enabled === false) {
      return {
        ok: true,
        enabled: false,
        mode,
        publishableKey: '',
        currency: String(cfg?.stripe_currency || 'USD').toUpperCase(),
        vippsNokEnabled: false,
        nokPerUsd: Math.max(1, Number(cfg?.stripe_nok_per_usd || 10.8)),
      };
    }
    if (cfg?.stripe_enabled && publishableKey) {
      return {
        ok: true,
        enabled: true,
        mode,
        publishableKey,
        currency: String(cfg?.stripe_currency || 'USD').toUpperCase(),
        vippsNokEnabled: cfg?.stripe_vipps_nok_enabled !== false,
        nokPerUsd: Math.max(1, Number(cfg?.stripe_nok_per_usd || 10.8)),
      };
    }
  } catch {
    /* fallback to Edge Function */
  }
  return invokeStripeFunction({ action: 'get-config' });
}

export async function createStripeCheckoutSession({
  orderKind,
  itemKey,
  checkoutChannel = 'standard',
  recipientProfileId = null,
  giftMessage = '',
  returnUrl = '',
  cancelUrl = '',
  customCoins = null,
  customUsd = null,
  storeDurationDays = undefined,
}) {
  const payload = {
    action: 'create-session',
    orderKind,
    itemKey: String(itemKey),
    checkoutChannel,
    recipientProfileId: recipientProfileId ? Number(recipientProfileId) : null,
    giftMessage: giftMessage || '',
    returnUrl: returnUrl || '',
    cancelUrl: cancelUrl || '',
  };
  if (customCoins != null) payload.customCoins = Number(customCoins);
  if (customUsd != null) payload.customUsd = Number(customUsd);
  if (storeDurationDays !== undefined) {
    payload.storeDurationDays =
      storeDurationDays != null && Number(storeDurationDays) > 0 ? Number(storeDurationDays) : null;
  }
  return invokeStripeFunction(payload);
}

export async function verifyStripeCheckoutSession(sessionId) {
  const res = await invokeStripeFunction({
    action: 'verify-session',
    sessionId,
  });
  emitWalletUpdated();
  return res;
}

export async function testStripeConnection() {
  return invokeStripeFunction({ action: 'test-connection' });
}

export async function adminSaveStripeGatewaySettings(payload) {
  const { data, error } = await supabase.rpc('admin_save_stripe_gateway_settings', {
    p_stripe_enabled: Boolean(payload.stripe_enabled),
    p_stripe_mode: payload.stripe_mode || 'live',
    p_stripe_currency: payload.stripe_currency || 'USD',
    p_stripe_vipps_nok_enabled: payload.stripe_vipps_nok_enabled !== false,
    p_stripe_nok_per_usd: Number(payload.stripe_nok_per_usd || 10.8),
    p_stripe_publishable_key:
      payload.stripe_publishable_key !== undefined ? payload.stripe_publishable_key : null,
    p_stripe_secret_key: payload.stripe_secret_key || null,
    p_stripe_webhook_secret: payload.stripe_webhook_secret || null,
    p_stripe_test_publishable_key:
      payload.stripe_test_publishable_key !== undefined ? payload.stripe_test_publishable_key : null,
    p_stripe_test_secret_key: payload.stripe_test_secret_key || null,
    p_stripe_test_webhook_secret: payload.stripe_test_webhook_secret || null,
  });
  if (error) throw error;
  return data;
}

// ============================================================================
// Vipps MobilePay Direct (ePayment API v1) Edge Function Wrappers
// ============================================================================
async function invokeVippsFunction(payload) {
  const { data, error } = await supabase.functions.invoke('vipps-checkout', {
    body: payload,
  });
  if (error) {
    const contextMsg = error?.context?.message || error?.message || 'Vipps service error';
    throw new Error(contextMsg);
  }
  if (data && data.ok === false) {
    throw new Error(data.detail || data.error || 'Vipps request failed');
  }
  return data;
}

export async function getVippsPublicConfig() {
  try {
    const cfg = await fetchEconomyConfig();
    const mode = String(cfg?.vipps_mode || 'test').toLowerCase() === 'live' ? 'live' : 'test';
    const currency = String(cfg?.vipps_currency || 'NOK').toUpperCase();
    const nokPerUsd = Math.max(1, Number(cfg?.vipps_nok_per_usd || 10.8));
    const allowedCountries = Array.isArray(cfg?.vipps_allowed_countries)
      ? cfg.vipps_allowed_countries
      : ['NO'];
    const countryMatchMode =
      String(cfg?.gateway_country_match_mode || 'ip_or_profile').toLowerCase() === 'ip_only'
        ? 'ip_only'
        : 'ip_or_profile';
    if (cfg && cfg.vipps_enabled === false) {
      return {
        ok: true,
        enabled: false,
        mode,
        currency,
        nokPerUsd,
        allowedCountries,
        countryMatchMode,
      };
    }
  } catch {
    /* fallback to Edge Function */
  }
  return invokeVippsFunction({ action: 'get-config' });
}

export async function createVippsCheckoutPayment({
  orderKind,
  itemKey,
  recipientProfileId = null,
  giftMessage = '',
  returnUrl = '',
  customCoins = null,
  customUsd = null,
  storeDurationDays = undefined,
}) {
  const payload = {
    action: 'create-payment',
    orderKind,
    itemKey: String(itemKey),
    recipientProfileId: recipientProfileId ? Number(recipientProfileId) : null,
    giftMessage: giftMessage || '',
    returnUrl: returnUrl || '',
  };
  if (customCoins != null) payload.customCoins = Number(customCoins);
  if (customUsd != null) payload.customUsd = Number(customUsd);
  if (storeDurationDays !== undefined) {
    payload.storeDurationDays =
      storeDurationDays != null && Number(storeDurationDays) > 0 ? Number(storeDurationDays) : null;
  }
  return invokeVippsFunction(payload);
}

export async function verifyVippsCheckoutPayment(reference) {
  const res = await invokeVippsFunction({
    action: 'verify-payment',
    reference,
  });
  if (res?.status === 'completed' || res?.fulfillment?.ok) {
    emitWalletUpdated();
  }
  return res;
}

export async function testVippsConnection() {
  return invokeVippsFunction({ action: 'test-connection' });
}

export async function adminSaveVippsGatewaySettings(payload) {
  const { data, error } = await supabase.rpc('admin_save_vipps_gateway_settings', {
    p_vipps_enabled: Boolean(payload.vipps_enabled),
    p_vipps_mode: payload.vipps_mode || 'test',
    p_vipps_currency: payload.vipps_currency || 'NOK',
    p_vipps_nok_per_usd: Number(payload.vipps_nok_per_usd || 10.8),
    p_vipps_msn: payload.vipps_msn !== undefined ? payload.vipps_msn : null,
    p_vipps_client_id: payload.vipps_client_id !== undefined ? payload.vipps_client_id : null,
    p_vipps_client_secret: payload.vipps_client_secret || null,
    p_vipps_subscription_key: payload.vipps_subscription_key || null,
    p_vipps_webhook_secret: payload.vipps_webhook_secret || null,
    p_vipps_test_msn: payload.vipps_test_msn !== undefined ? payload.vipps_test_msn : null,
    p_vipps_test_client_id:
      payload.vipps_test_client_id !== undefined ? payload.vipps_test_client_id : null,
    p_vipps_test_client_secret: payload.vipps_test_client_secret || null,
    p_vipps_test_subscription_key: payload.vipps_test_subscription_key || null,
    p_vipps_test_webhook_secret: payload.vipps_test_webhook_secret || null,
  });
  if (error) throw error;
  return data;
}

export async function adminSaveGatewayCountryRules(payload) {
  const toPgTextArray = (val, fallback) => {
    const arr = Array.isArray(val)
      ? val
      : String(val || '')
          .split(/[\s,;]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
    return arr.length > 0 ? arr : fallback;
  };
  const { data, error } = await supabase.rpc('admin_save_gateway_country_rules', {
    p_vipps_allowed_countries: toPgTextArray(payload?.vipps_allowed_countries, ['NO']),
    p_paypal_allowed_countries: toPgTextArray(payload?.paypal_allowed_countries, ['ALL']),
    p_stripe_allowed_countries: toPgTextArray(payload?.stripe_allowed_countries, ['ALL']),
    p_country_match_mode: payload?.gateway_country_match_mode || 'ip_or_profile',
  });
  if (error) throw error;
  return data;
}

// ============================================================================
// Admin Economy, VIP Directory & Gateway RPCs
// ============================================================================
export async function adminGetEconomyGatewaySettings() {
  const { data, error } = await supabase.rpc('admin_get_economy_gateway_settings');
  if (error) throw error;
  return data;
}

export async function adminSaveEconomyGatewaySettings(payload) {
  const { data, error } = await supabase.rpc('admin_save_economy_gateway_settings', {
    p_gems_to_coins_per_1000: Number(payload.gems_to_coins_per_1000),
    p_min_gems_conversion: Number(payload.min_gems_conversion),
    p_coin_gift_fee_percent: Number(payload.coin_gift_fee_percent),
    p_paypal_enabled: Boolean(payload.paypal_enabled),
    p_paypal_mode: payload.paypal_mode || 'live',
    p_paypal_client_id: payload.paypal_client_id || '',
    p_paypal_client_secret: payload.paypal_client_secret || null,
    p_allow_coin_vip_purchase: payload.allow_coin_vip_purchase !== false,
    p_allow_coin_store_purchase: payload.allow_coin_store_purchase !== false,
    p_paypal_sandbox_client_id:
      payload.paypal_sandbox_client_id !== undefined ? payload.paypal_sandbox_client_id : null,
    p_paypal_sandbox_client_secret: payload.paypal_sandbox_client_secret || null,
  });
  if (error) throw error;
  return data;
}

export async function adminUpsertCoinPackage(pkg) {
  const { data, error } = await supabase.rpc('admin_upsert_coin_package', {
    p_pack_key: pkg.pack_key,
    p_name_en: pkg.name_en,
    p_price_usd: Number(pkg.price_usd),
    p_base_coins: Number(pkg.base_coins),
    p_bonus_coins: Number(pkg.bonus_coins || 0),
    p_badge_text: pkg.badge_text || null,
    p_is_popular: Boolean(pkg.is_popular),
    p_is_active: Boolean(pkg.is_active),
    p_sort_order: Number(pkg.sort_order || 10),
  });
  if (error) throw error;
  return data;
}

export async function adminUpdateVipPlan({ plan_key, price_usd, price_coins, is_active = true }) {
  const { data, error } = await supabase.rpc('admin_update_vip_plan', {
    p_plan_key: plan_key,
    p_price_usd: Number(price_usd),
    p_price_coins: Number(price_coins),
    p_is_active: Boolean(is_active),
  });
  if (error) throw error;
  return data;
}

export async function adminListVipSubscribers(search = '') {
  const { data, error } = await supabase.rpc('admin_list_vip_subscribers', {
    p_search: search || null,
  });
  if (error) throw error;
  return data || [];
}

export async function adminManageVipSubscription({ targetUserId, action, tier = 3, days = 30 }) {
  const { data, error } = await supabase.rpc('admin_manage_vip_subscription', {
    p_target_user_id: targetUserId,
    p_action: action,
    p_tier: Number(tier || 3),
    p_days: Number(days || 30),
  });
  if (error) throw error;
  return data;
}

export async function adminListPaymentOrders(options = 100) {
  const opts = typeof options === 'number' ? { limit: options } : options || {};
  const { data, error } = await supabase.rpc('admin_list_payment_orders', {
    p_limit: Number(opts.limit || 100),
    p_search: opts.search ? String(opts.search).trim() : null,
    p_provider: opts.provider && opts.provider !== 'all' ? String(opts.provider).trim() : null,
    p_status: opts.status && opts.status !== 'all' ? String(opts.status).trim() : null,
    p_user_id: opts.userId || null,
  });
  if (error) throw error;
  return data || [];
}

export async function adminGetUserFinancialAudit(targetUserId, limit = 100) {
  if (!targetUserId) {
    throw new Error('Target user ID is required');
  }
  const { data, error } = await supabase.rpc('admin_get_user_financial_audit', {
    p_target_user_id: targetUserId,
    p_limit: Number(limit || 100),
  });
  if (error) throw error;
  return data;
}

export async function adminUpsertStoreCatalogItem(item) {
  const defaultDurationDays =
    item.default_duration_days != null && Number(item.default_duration_days) > 0
      ? Number(item.default_duration_days)
      : null;
  const durationOptions = Array.isArray(item.duration_options) ? item.duration_options : [];
  const isSeasonal = Boolean(item.is_seasonal);
  const { data, error } = await supabase.rpc('admin_upsert_store_catalog_item', {
    p_item_code: item.item_code,
    p_subtype: item.subtype,
    p_name_en: item.name_en,
    p_name_ar: item.name_ar || null,
    p_image_url: item.image_url || null,
    p_acquisition_mode: item.acquisition_mode || 'coins',
    p_price_coins:
      item.acquisition_mode === 'coins' && item.price_coins != null
        ? Number(item.price_coins)
        : null,
    p_price_usd:
      item.acquisition_mode === 'coins' && item.price_usd != null
        ? Number(item.price_usd)
        : null,
    p_min_vip_tier:
      item.acquisition_mode === 'vip' ? Number(item.min_vip_tier || 2) : null,
    p_tone: item.tone || 'gold',
    p_style_meta: item.style_meta || {},
    p_is_active: item.is_active !== false,
    p_sort_order: Number(item.sort_order || 0),
    p_default_duration_days: defaultDurationDays,
    p_duration_options: item.acquisition_mode === 'coins' ? durationOptions : [],
    p_is_seasonal: isSeasonal,
    p_season_label_en: item.season_label_en ? String(item.season_label_en).trim() || null : null,
    p_season_label_ar: item.season_label_ar ? String(item.season_label_ar).trim() || null : null,
    p_season_starts_at: item.season_starts_at || null,
    p_season_ends_at: item.season_ends_at || null,
    p_season_manual_active: Boolean(isSeasonal && item.season_manual_active),
    p_pin_priority: Number(item.pin_priority || 0),
  });
  if (error) throw error;
  emitWalletUpdated();
  return data;
}

export async function adminGrantOrRevokeStoreCosmetic({
  targetUserId,
  itemCode,
  action = 'grant',
  days = null,
  reason = null,
}) {
  const { data, error } = await supabase.rpc('admin_grant_or_revoke_store_cosmetic', {
    p_target_user_id: targetUserId,
    p_item_code: itemCode,
    p_action: action,
    p_days: days != null && Number(days) > 0 ? Number(days) : null,
    p_reason: reason || null,
  });
  if (error) throw error;
  return data;
}

export async function adminListStoreCosmeticGrants(search = '', limit = 60) {
  const { data, error } = await supabase.rpc('admin_list_store_cosmetic_grants', {
    p_search: search || null,
    p_limit: Number(limit || 60),
  });
  if (error) throw error;
  return data || [];
}

export async function adminGrantGiftToUserBag({
  targetUserId,
  giftId,
  quantity = 1,
  reason = null,
  durationDays = null,
}) {
  const { data, error } = await supabase.rpc('admin_grant_gift_to_user_bag', {
    p_target_user_id: targetUserId,
    p_gift_id: Number(giftId),
    p_quantity: Number(quantity || 1),
    p_reason: reason || null,
    p_duration_days: durationDays != null && Number(durationDays) > 0 ? Number(durationDays) : null,
  });
  if (error) throw error;
  return data;
}

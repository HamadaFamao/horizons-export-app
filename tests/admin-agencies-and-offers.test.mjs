import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { internalSharePath } from '../src/lib/contentShare.js';

const ROOT = path.resolve(process.cwd());

const rawRegistrySrc = fs
  .readFileSync(path.join(ROOT, 'src/lib/agencyPoliciesRegistry.js'), 'utf8')
  .replace("import { supabase } from '@/lib/supabaseClient';", 'const supabase = null;');
const {
  PARTNER_OFFER_TYPES,
  PARTNER_OFFER_TYPE_LIST,
  getPartnerPolicySpec,
  buildOfferInviteMessage,
} = await import(`data:text/javascript;base64,${Buffer.from(rawRegistrySrc, 'utf8').toString('base64')}`);

const SAMPLE_CONFIG = {
  coins_per_usd: 1000,
  min_withdrawal_usd: 100,
  leader_commission_rate: 0.2,
  leader_gem_usd_rate: 0.0005,
  dual_track_agencies: {
    creator_referral_rate_pct: 5,
    creator_referral_window_days: 90,
    ad_agency_commission_pct: 8,
    ad_agency_new_client_referral_rate_pct: 5,
    ad_agency_new_client_window_days: 90,
  },
  influencer_sponsorships: {
    platform_fee_pct: 15,
    min_budget_coins: 5000,
    max_agency_split_pct: 50,
  },
  regional_divisions: {
    default_family_ad_rate_pct: 3,
    default_recharge_volume_rate_pct: 1.5,
  },
  ad_pricing: {
    daily_rates_coins: {
      promoted_post: 1500,
      promoted_room_live: 2500,
      banner: 3000,
      carousel_shelf: 4000,
    },
    geo_multipliers: { single_country: 1, multi_country: 1.4, global: 1.8 },
  },
  recharge_agent_bulk_tiers: [
    { min_usd: 1000, max_usd: 4999, base_coins: 1000000, bonus_coins: 100000, bonus_percent: 10 },
    { min_usd: 20000, max_usd: null, base_coins: 20000000, bonus_coins: 5000000, bonus_percent: 25 },
  ],
};

const SAMPLE_TIERS = [
  { min_gems: 0, max_gems: 9999, payout_usd: 0, is_active: true },
  { min_gems: 10000, max_gems: 14999, payout_usd: 5, is_active: true },
  { min_gems: 1000000, max_gems: null, payout_usd: 700, is_active: true },
];

test('all 5 partner types produce complete localized policy specs (ar & en)', () => {
  assert.equal(PARTNER_OFFER_TYPE_LIST.length, 5);
  for (const typeKey of PARTNER_OFFER_TYPE_LIST) {
    for (const locale of ['ar', 'en']) {
      const spec = getPartnerPolicySpec(typeKey, {
        locale,
        liveConfig: SAMPLE_CONFIG,
        payoutTiers: SAMPLE_TIERS,
      });
      assert.ok(spec.label && spec.label.length > 5, `${typeKey} ${locale} missing label`);
      assert.ok(spec.summary && spec.summary.length > 20, `${typeKey} ${locale} missing summary`);
      assert.ok(spec.commissionHighlights.length >= 3, `${typeKey} ${locale} highlights`);
      assert.ok(spec.responsibilities.length >= 3, `${typeKey} ${locale} responsibilities`);
      assert.ok(spec.termsAndConditions.length >= 3, `${typeKey} ${locale} terms`);
      assert.ok(spec.prohibitedActions.length >= 4, `${typeKey} ${locale} compliance`);
      assert.ok(spec.requiredDocuments.some((d) => d.required), `${typeKey} ${locale} required doc`);
    }
  }
});

test('custom term overrides reflect inside policy highlights and invite messages', () => {
  const adSpec = getPartnerPolicySpec(PARTNER_OFFER_TYPES.AD_AGENCY, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
    customTerms: { custom_ad_commission_pct: 12 },
  });
  const adHighlight = adSpec.commissionHighlights[0];
  assert.equal(adHighlight.value, '12%');
  assert.equal(adHighlight.isCustom, true);

  const divSpec = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
    customTerms: { family_ad_rate_pct: 4.5, recharge_volume_rate_pct: 2 },
  });
  assert.equal(divSpec.commissionHighlights[0].value, '4.5%');
  assert.equal(divSpec.commissionHighlights[1].value, '2%');

  const url = 'https://getfamo.com/partner-offer/0123456789abcdef0123456789abcdef';
  const msgBoth = buildOfferInviteMessage({
    partnerType: PARTNER_OFFER_TYPES.HYBRID,
    inviteUrl: url,
    locale: 'both',
    liveConfig: SAMPLE_CONFIG,
    recipientName: 'Yousef',
  });
  assert.ok(msgBoth.includes(url));
  assert.ok(msgBoth.includes('مرحباً Yousef'));
  assert.ok(msgBoth.includes('Hello Yousef'));
});

test('internalSharePath makes /partner-offer/<hex> links clickable in chats', () => {
  const token = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
  assert.equal(
    internalSharePath(`https://getfamo.com/partner-offer/${token}`, 'https://getfamo.com'),
    `/partner-offer/${token}`
  );
  assert.equal(
    internalSharePath('https://evil.example/partner-offer/' + token, 'https://getfamo.com'),
    null
  );
  assert.equal(
    internalSharePath('https://getfamo.com/partner-offer/not-a-valid-token!', 'https://getfamo.com'),
    null
  );
});

test('AdminAgencies, PartnerOfferPage, SystemChatPage, App & migration contracts hold', () => {
  const adminAgencies = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAgencies.jsx'), 'utf8');
  assert.match(adminAgencies, /staffRole === 'super_admin'/, 'isManager must include super_admin');
  assert.match(adminAgencies, /user\?\.isadmin/, 'isManager must include user?.isadmin');
  assert.match(adminAgencies, /AGENCY_TRACKS\.AD_AGENCY/, 'Create Ad Agency button must pre-select ad_agency');
  assert.match(adminAgencies, /adminMergeAgencies/, 'AdminAgencies must invoke adminMergeAgencies');
  assert.match(adminAgencies, /p_cycle_month:\s*cycleMonth/, 'open_agency_cycle_for must pass explicit p_cycle_month');
  assert.match(adminAgencies, /AdminPartnerOffersPanel/, 'AdminAgencies must mount AdminPartnerOffersPanel');
  assert.match(adminAgencies, /value="offers"/, 'AdminAgencies must include offers tab');

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /path="\/partner-offer\/:token"/, 'App.jsx must mount /partner-offer/:token route');

  const sysChat = fs.readFileSync(path.join(ROOT, 'src/pages/SystemChatPage.jsx'), 'utf8');
  assert.match(sysChat, /SharedMessageText/, 'SystemChatPage must render clickable links via SharedMessageText');

  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226020000_admin_agencies_merge_and_partner_offers.sql'),
    'utf8'
  );
  for (const fn of [
    'admin_create_recharge_agent',
    'admin_transfer_family_leader',
    'admin_merge_agencies',
    'admin_create_partner_offer',
    'get_partner_offer_by_token',
    'submit_partner_offer_application',
    'admin_list_partner_offers',
    'admin_review_partner_offer',
  ]) {
    assert.ok(sql.includes(`FUNCTION public.${fn}`), `Migration missing RPC ${fn}`);
  }
  assert.ok(sql.includes('public.delegated_promo_cards'), 'Merge must use real delegated_promo_cards table');
  assert.ok(sql.includes('public.partner_onboarding_offers'), 'Migration must create partner_onboarding_offers');
});

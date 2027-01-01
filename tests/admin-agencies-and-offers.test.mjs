import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { internalSharePath } from '../src/lib/contentShare.js';
import {
  computeRechargeAgentWholesaleCompensation,
  computeDivisionTransferValuation,
  getPayoutMethodLabel,
  getWithdrawalStatusLabel,
} from '../src/lib/rechargeAgentCompensation.js';
import {
  applyCountryDialCodeToPhone,
  getDialCodeForCountry,
} from '../src/lib/countryDialCodes.js';
import {
  PRESENTATION_LIST,
  PRESENTATION_SLUGS,
  buildStandalonePresentationHtml,
  getPresentationSpec,
} from '../src/lib/partnerPresentationsRegistry.js';

const ROOT = path.resolve(process.cwd());

const rawRegistrySrc = fs
  .readFileSync(path.join(ROOT, 'src/lib/agencyPoliciesRegistry.js'), 'utf8')
  .replace("import { supabase } from '@/lib/supabaseClient';", 'const supabase = null;');
const {
  PARTNER_OFFER_TYPES,
  PARTNER_OFFER_TYPE_LIST,
  getPartnerPolicySpec,
  buildOfferInviteMessage,
  computeDepositGatewayBreakdown,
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

test('creator agency policy & withdrawal overhaul satisfies all 7 requirements', () => {
  const arSpec = getPartnerPolicySpec(PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
    payoutTiers: SAMPLE_TIERS,
  });
  const enSpec = getPartnerPolicySpec(PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
    payoutTiers: SAMPLE_TIERS,
  });

  // 1. Direct self-withdrawal & no flat $100 minimum highlight
  assert.ok(!JSON.stringify(arSpec.commissionHighlights).includes('$100'), 'Must remove flat $100 minimum');
  assert.ok(!JSON.stringify(enSpec.commissionHighlights).includes('$100'), 'Must remove flat $100 minimum (en)');
  assert.ok(arSpec.termsAndConditions.some((t) => t.includes('بدون وساطة مدير العائلة')));
  assert.ok(arSpec.termsAndConditions.some((t) => t.includes('حسب وسيلة السحب')));

  // 2. First week of month (days 1-7) & 1 request per cycle
  assert.ok(arSpec.termsAndConditions.some((t) => t.includes('من يوم 1 إلى يوم 7') && t.includes('طلب سحب واحد')));
  assert.ok(enSpec.termsAndConditions.some((t) => t.includes('days 1 to 7') && t.includes('1 withdrawal request')));

  // 3. Fixed gem tiers (2 columns, single value, NOT min-max range)
  assert.equal(arSpec.tables[0].columns.length, 2);
  assert.equal(arSpec.tables[0].rows[0][0], '10,000 جوهرة');
  assert.equal(arSpec.tables[0].rows[0][1], '$5.00');
  assert.equal(enSpec.tables[0].columns.length, 2);
  assert.equal(enSpec.tables[0].rows[0][0], '10,000 Gems');

  // 4. User picks desired fixed tier & keeps remaining gems
  assert.ok(arSpec.termsAndConditions.some((t) => t.includes('يحتفظ بباقي الجواهر')));
  assert.ok(enSpec.termsAndConditions.some((t) => t.includes('keep all remaining gems')));

  // 5. Recharge Agent wording (no ambiguous "عبر الوكيل")
  assert.ok(arSpec.termsAndConditions.some((t) => t.includes('وكيل الشحن')));
  assert.ok(!JSON.stringify(arSpec.termsAndConditions).includes('عبر الوكيل أو ذاتياً'));

  // 6. Legal age by country law in compliance/prohibited section
  assert.ok(arSpec.prohibitedActions.some((p) => p.includes('السن القانوني') && p.includes('18')));
  assert.ok(enSpec.prohibitedActions.some((p) => p.toLowerCase().includes('legal age') && p.includes('18+')));

  // 7. ID back / selfie mandatory for ALL partner types
  for (const typeKey of PARTNER_OFFER_TYPE_LIST) {
    const sp = getPartnerPolicySpec(typeKey, { locale: 'ar', liveConfig: SAMPLE_CONFIG });
    const front = sp.requiredDocuments.find((d) => d.key === 'id_front');
    const selfie = sp.requiredDocuments.find((d) => d.key === 'id_selfie');
    assert.equal(front?.required, true, `${typeKey} id_front must be required`);
    assert.equal(selfie?.required, true, `${typeKey} id_selfie must be required`);
  }

  // UI & SQL contract checks
  const offerPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(offerPage, /id_selfie/, 'PartnerOfferPage must validate id_selfie');
  const walletPage = fs.readFileSync(path.join(ROOT, 'src/pages/WalletPage.jsx'), 'utf8');
  assert.match(walletPage, /useWithdrawalCycleStatus/, 'WalletPage must gate button on cycle status');
  assert.match(walletPage, /WithdrawalWindowNotice/, 'WalletPage must show days 1-7 notice');
  const modal = fs.readFileSync(path.join(ROOT, 'src/components/agency/WithdrawalModal.jsx'), 'utf8');
  assert.match(modal, /handleSelectFixedTier/, 'WithdrawalModal must expose fixed gem tier selector');
  assert.match(modal, /already_submitted_this_cycle/, 'WithdrawalModal must handle 1-request-per-cycle error');
  const adminW = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminWithdrawals.jsx'), 'utf8');
  assert.match(adminW, /admin_toggle_global_withdrawal_cycle/, 'AdminWithdrawals must toggle global cycle');

  const sql2 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226030000_creator_withdrawal_policy_and_kyc.sql'),
    'utf8'
  );
  assert.ok(sql2.includes('get_withdrawal_cycle_status'));
  assert.ok(sql2.includes('admin_toggle_global_withdrawal_cycle'));
  assert.ok(sql2.includes('already_submitted_this_cycle'));
  assert.ok(sql2.includes('id_front_and_selfie_required'));
  assert.ok(!sql2.includes("minimum_payout_100_usd"), 'Hardcoded $100 floor must be removed');
});

test('advertising agency policy clarifies platform-paid commission, pricing freedom, BiDi safety & geo multipliers', () => {
  const arAd = getPartnerPolicySpec(PARTNER_OFFER_TYPES.AD_AGENCY, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
  });
  const enAd = getPartnerPolicySpec(PARTNER_OFFER_TYPES.AD_AGENCY, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
  });

  // 1. Platform-paid commission & creative/influencer pricing freedom
  assert.ok(arAd.commissionHighlights[0].detail.includes('فامو نفسها'));
  assert.equal(arAd.commissionHighlights[2].value, 'حرية كاملة');
  assert.equal(enAd.commissionHighlights[2].value, 'Full Freedom');
  assert.ok(arAd.termsAndConditions.some((t) => t.includes('المصمم') && t.includes('المنتجات الرقمية') && t.includes('المساحات')));
  assert.ok(arAd.termsAndConditions.some((t) => t.includes('مشاهير') && t.includes('المذيع')));

  // 2. No BiDi-prone Coins = $1 highlight card value
  assert.ok(!arAd.commissionHighlights.some((h) => String(h.value).includes('Coins = $1')));
  assert.ok(arAd.tables[0].title.includes('1,000 عملة = 1 دولار'));
  assert.ok(enAd.tables[0].title.includes('1,000 Coins = $1 USD'));

  // 3. Clear 4-column geo-targeting table with computed daily example
  const geoTableAr = arAd.tables[1];
  assert.equal(geoTableAr.columns.length, 4);
  assert.equal(geoTableAr.rows[0][1], '1.0x');
  assert.ok(geoTableAr.rows[0][3].includes('1,500'));
  assert.equal(geoTableAr.rows[1][1], '1.4x');
  assert.ok(geoTableAr.rows[1][3].includes('2,100'));
  assert.equal(geoTableAr.rows[2][1], '1.8x');
  assert.ok(geoTableAr.rows[2][3].includes('2,700'));

  const policyDoc = fs.readFileSync(path.join(ROOT, 'src/components/partner/PartnerPolicyDocument.jsx'), 'utf8');
  assert.match(policyDoc, /<bdi>/, 'PartnerPolicyDocument must isolate highlight values with <bdi>');
});

test('hybrid agency policy clearly explains escrow sponsorship split with worked example', () => {
  const arHyb = getPartnerPolicySpec(PARTNER_OFFER_TYPES.HYBRID, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
  });
  const enHyb = getPartnerPolicySpec(PARTNER_OFFER_TYPES.HYBRID, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
  });

  assert.equal(arHyb.commissionHighlights[2].value, 'حتى 50% من الصافي');
  assert.ok(arHyb.commissionHighlights[2].detail.includes('85%'));
  assert.ok(arHyb.commissionHighlights[2].detail.includes('5,000'));
  assert.ok(arHyb.termsAndConditions.some((t) => t.includes('10,000') && t.includes('1,500') && t.includes('8,500') && t.includes('1,700') && t.includes('6,800')));

  assert.equal(enHyb.commissionHighlights[2].value, 'Up to 50% of Net');
  assert.ok(enHyb.commissionHighlights[2].detail.includes('85%'));
  assert.ok(enHyb.termsAndConditions.some((t) => t.includes('10,000') && t.includes('1,500') && t.includes('8,500') && t.includes('1,700') && t.includes('6,800')));
});

test('recharge agent refund exception and mobile-safe policy document layout', () => {
  const arRech = getPartnerPolicySpec(PARTNER_OFFER_TYPES.RECHARGE_AGENT, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
  });
  const enRech = getPartnerPolicySpec(PARTNER_OFFER_TYPES.RECHARGE_AGENT, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
  });

  assert.ok(
    arRech.termsAndConditions.some((t) => t.includes('حالات استثنائية') && t.includes('إغلاق الوكالة') && t.includes('إيقافها'))
  );
  assert.ok(
    enRech.termsAndConditions.some((t) => t.includes('exceptional cases') && t.includes('agency closure') && t.includes('suspension'))
  );
  assert.equal(arRech.commissionHighlights[1].value, '1,000 عملة = 1 دولار');
  assert.ok(arRech.tables[0].rows[0][0].includes('$1,000'));

  const policyDoc = fs.readFileSync(path.join(ROOT, 'src/components/partner/PartnerPolicyDocument.jsx'), 'utf8');
  assert.ok(policyDoc.includes('min-w-0'));
  assert.ok(policyDoc.includes('break-words'));
  assert.ok(policyDoc.includes('sm:hidden'));
  assert.ok(policyDoc.includes('hidden sm:block print:block'));

  const adminPanel = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.ok(adminPanel.includes('w-[calc(100vw-1rem)]'));
  assert.ok(adminPanel.includes('overflow-x-hidden'));
});

test('regional division policy and migration include programmed per-competition win bonuses', () => {
  const arDiv = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
  });
  const enDiv = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
  });

  assert.equal(arDiv.commissionHighlights[2].value, '5% – 15%');
  assert.equal(enDiv.commissionHighlights[2].value, '5% – 15%');
  assert.equal(arDiv.tables.length, 2, 'Regional division brochure must include competition schedule table');
  const compTable = arDiv.tables[1];
  assert.equal(compTable.rows.length, 6, 'Must list all 6 individual competition/event bonuses');
  const pcts = compTable.rows.map((r) => r[1]);
  assert.deepEqual(pcts, ['15%', '12%', '10%', '8%', '8%', '5%']);
  assert.ok(arDiv.termsAndConditions.some((t) => t.includes('دون أي خصم من جائزة الفائز')));
  assert.ok(enDiv.termsAndConditions.some((t) => t.includes('zero deduction from the winner')));

  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226040000_regional_division_competition_bonuses.sql'),
    'utf8'
  );
  assert.ok(sql.includes('resolve_user_regional_division'));
  assert.ok(sql.includes('trg_division_bonus_on_wallet_competition_reward'));
  assert.ok(sql.includes('trg_division_bonus_on_championship_honor'));
  assert.ok(sql.includes('admin_award_division_competition_bonus'));
});

test('regional division brochure clarifies Top-3, full podium bonus & direct Coin transfer/sale', () => {
  const arDiv = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, {
    locale: 'ar',
    liveConfig: SAMPLE_CONFIG,
  });
  const enDiv = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, {
    locale: 'en',
    liveConfig: SAMPLE_CONFIG,
  });

  // 1. Per-winner Top-3 clarification (does not require all 3 ranks from same division)
  assert.ok(
    arDiv.termsAndConditions.some((t) => t.includes('لا يُشترط أن تكون المراكز الثلاثة كلها من نفس الإدارة'))
  );
  assert.ok(
    enDiv.termsAndConditions.some((t) => t.includes('all 3 ranks do NOT need to belong to the same division'))
  );

  // 2. Fixed podium bonus paid in full on top of percentage (not multiplied) + worked example
  assert.ok(
    arDiv.termsAndConditions.some((t) => t.includes('تُصرف كاملة فوق النسبة المئوية') && t.includes('20,000') && t.includes('2,400') && t.includes('2,000') && t.includes('4,400'))
  );
  assert.ok(
    enDiv.termsAndConditions.some((t) => t.includes('NOT multiplied') && t.includes('20,000') && t.includes('2,400') && t.includes('2,000') && t.includes('4,400'))
  );

  // 3. Direct Coin sale / transfer right (0% fee) to recharge agent or user wallet
  assert.equal(arDiv.commissionHighlights[3].value, '0% رسوم');
  assert.equal(enDiv.commissionHighlights[3].value, '0% Fee');
  assert.ok(arDiv.summary.includes('وكيل شحن') && arDiv.summary.includes('مستخدم'));
  assert.ok(enDiv.summary.includes('Recharge Agent') && enDiv.summary.includes('user’s wallet'));

  // 4. Service helper & migration contracts
  const svc = fs.readFileSync(path.join(ROOT, 'src/lib/regionalDivisionService.js'), 'utf8');
  assert.match(svc, /export async function regionalDirectorTransferCoins/);

  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226050000_regional_director_coin_transfers.sql'),
    'utf8'
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.regional_division_coin_transfers'));
  assert.ok(sql.includes('FUNCTION public.regional_director_transfer_coins'));
  assert.ok(sql.includes('INSERT INTO public.recharge_agent_topups'));
  assert.ok(sql.includes("'system_notice'"));
  assert.ok(sql.includes('director_wallet_coins'));
});

test('family redesign fixes member gems, adds ledger, achievements, meeting chat & mobile keyboard fix', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226060000_family_redesign_ledger_achievements_meeting_chat.sql'),
    'utf8'
  );
  for (const name of [
    'family_meeting_messages',
    'family_meeting_hands',
    'send_family_meeting_message',
    'list_family_meeting_messages',
    'toggle_family_meeting_hand',
    'family_meeting_unmute_member',
    'get_family_member_gems_ledger',
    'get_family_hub_insights',
  ]) {
    assert.ok(sql.includes(name), `Migration missing ${name}`);
  }
  assert.ok(!sql.includes('r.payout_details'), 'Ledger RPC must NEVER expose payout_details');

  const members = fs.readFileSync(path.join(ROOT, 'src/components/AgencyMembersSection.jsx'), 'utf8');
  assert.match(members, /member\.total_gems\s*\?\?\s*member\.gems/, 'Leader must see member total_gems');
  assert.ok(!members.includes('($100+)'), 'Stale $100+ badge must be removed');
  assert.match(members, /onOpenLedger/, 'Members section must link to Wallet Ledger');

  const mgmt = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyManagement.jsx'), 'utf8');
  assert.match(mgmt, /value=\{activeTab\}/, 'FamilyManagement must use horizontal Tabs');
  assert.match(mgmt, /achievements/, 'FamilyManagement must include achievements tab');
  assert.match(mgmt, /MemberGemsLedgerDialog/, 'FamilyManagement must mount MemberGemsLedgerDialog');

  const meeting = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyMeetingRoom.jsx'), 'utf8');
  assert.match(meeting, /MeetingLiveChat/, 'Meeting room must mount MeetingLiveChat');
  assert.match(meeting, /handleMuteAll/, 'Meeting room must support Mute All');
  assert.match(meeting, /handleUnmute/, 'Meeting room must support Unmute');
  assert.match(meeting, /request_stage/, 'Meeting room must support Raise Hand / Request Stage');
  assert.match(meeting, /formatDuration/, 'Meeting room must display live duration timer');

  const chatPage = fs.readFileSync(path.join(ROOT, 'src/pages/AgencyChatPage.jsx'), 'utf8');
  assert.match(chatPage, /visualViewport/, 'AgencyChatPage must track visualViewport');
  assert.match(chatPage, /100dvh/, 'AgencyChatPage must use 100dvh fallback');
  assert.match(chatPage, /fullHeight/, 'AgencyChatPage must pass fullHeight to AgencyChatSection');

  const chatSection = fs.readFileSync(path.join(ROOT, 'src/components/AgencyChatSection.jsx'), 'utf8');
  assert.match(chatSection, /URL\.revokeObjectURL/, 'AgencyChatSection must clean up voiceBlob object URL');
});

test('family v2 fixes chat RLS, adds moderators panel, unified wallet, 48h recordings, inline chat & minimize', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226070000_family_chat_rls_unified_wallet_and_meeting_v2.sql'),
    'utf8'
  );
  for (const name of [
    'sync_my_leader_commission_to_wallet',
    'get_my_gems_wallet_ledger',
    'get_family_recording_quota',
    'purchase_family_recording_hour',
    'save_family_meeting_recording',
    'add_family_meeting_attachment',
    'upsert_family_meeting_summary',
    'family_meeting_presence_sync',
    'send_family_meeting_invite_blast',
  ]) {
    assert.ok(sql.includes(name), `Migration v2 missing ${name}`);
  }
  assert.ok(sql.includes('DROP POLICY IF EXISTS "select_agency_messages"'), 'Must drop broken RLS policy referencing profiles');
  assert.ok(sql.includes('family-meeting-recordings'), 'Must create 48h recordings bucket');

  const members = fs.readFileSync(path.join(ROOT, 'src/components/AgencyMembersSection.jsx'), 'utf8');
  assert.match(members, /moderatorsList/, 'AgencyMembersSection must show dedicated Moderators list');
  const rolesIdx = members.indexOf('const roles = useFamilyChatContext');
  assert.ok(rolesIdx > 0, 'roles hook must exist');
  assert.ok(rolesIdx < members.indexOf('const orderedMembers = useMemo'), 'roles must be declared before orderedMembers (avoid TDZ crash)');
  assert.ok(rolesIdx < members.indexOf('const moderatorsList = useMemo'), 'roles must be declared before moderatorsList (avoid TDZ crash)');

  const dash = fs.readFileSync(path.join(ROOT, 'src/components/AgentDashboard.jsx'), 'utf8');
  assert.match(dash, /syncMyLeaderCommissionToWallet/, 'AgentDashboard must sync commission to unified wallet');
  assert.match(dash, /<WithdrawalModal/, 'AgentDashboard must use unified WithdrawalModal');
  assert.match(dash, /isOpen=\{showWithdrawModal\}/, 'WithdrawalModal must receive isOpen prop');

  const room = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyMeetingRoom.jsx'), 'utf8');
  assert.match(room, /visualViewport/, 'Meeting room must track visualViewport');
  assert.match(room, /<MeetingLiveChat/, 'Meeting room must render inline MeetingLiveChat');
  assert.match(room, /onMinimize/, 'Meeting room must support minimize');
  assert.match(room, /handleShareInvite/, 'Meeting room must support direct invite share');
  assert.match(room, /approve_stage/, 'Meeting room must allow leader Accept on hand raise');
  assert.match(room, /handleStepDownToListen/, 'Meeting room must allow stepping down to Listen without disappearing');

  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(app, /FamilyMeetingProvider/, 'App.jsx must mount FamilyMeetingProvider');
  assert.match(app, /PersistentFamilyMeetingHost/, 'App.jsx must mount PersistentFamilyMeetingHost');
});

test('family v3 fixes mobile chat overlay, real gift ledger sources, and voice-room instant stage', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226080000_family_real_gift_ledger_and_instant_stage.sql'),
    'utf8'
  );
  for (const name of [
    'public.sent_gifts',
    'public.live_room_gift_events',
    'sent_gift_id IS NULL',
    'public.post_gifts',
    'po.user_id',
    'public.gem_to_coin_conversions',
    'public.gift_catalog',
    'stage_approved',
  ]) {
    assert.ok(sql.includes(name), `Migration v3 missing ${name}`);
  }

  const layout = fs.readFileSync(path.join(ROOT, 'src/components/WebsiteLayout.jsx'), 'utf8');
  assert.match(layout, /family-chat/, 'WebsiteLayout must hide bottom nav on family-chat');
  assert.match(layout, /family-meeting/, 'WebsiteLayout must hide bottom nav on family-meeting');

  const chatPage = fs.readFileSync(path.join(ROOT, 'src/pages/AgencyChatPage.jsx'), 'utf8');
  assert.match(chatPage, /z-\[70\]/, 'AgencyChatPage must render above bottom nav and PWA install button');

  const liveChat = fs.readFileSync(path.join(ROOT, 'src/components/family/MeetingLiveChat.jsx'), 'utf8');
  assert.ok(!liveChat.includes('min-h-[300px]'), 'MeetingLiveChat must not force min-h-[300px]');
  assert.match(liveChat, /flex-1 min-h-0 h-full/, 'MeetingLiveChat must flex-shrink cleanly inside meeting room');

  const host = fs.readFileSync(path.join(ROOT, 'src/components/family/PersistentFamilyMeetingHost.jsx'), 'utf8');
  assert.match(host, /z-\[70\]/, 'PersistentFamilyMeetingHost full view must use z-[70]');
  assert.match(host, /z-\[75\]/, 'PersistentFamilyMeetingHost mini bar must use z-[75]');

  const room = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyMeetingRoom.jsx'), 'utf8');
  assert.match(room, /z-\[70\]/, 'FamilyMeetingRoom must use z-[70]');
  assert.match(room, /myStageApproved/, 'FamilyMeetingRoom must auto-join on stage_approved');
  assert.match(room, /autoJoiningRef/, 'FamilyMeetingRoom must guard auto-join against duplicate calls');
  assert.ok(!room.includes("data?.role === 'moderator' && leader"), 'Leader Start Meeting must not require moderator role');
});

test('family v4 fixes android keyboard overlay, image lightbox, inline meeting attachments, fast join, stuck mini bar & wallet ledger', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261226090000_meeting_chat_attachments.sql'),
    'utf8'
  );
  assert.ok(sql.includes('attachment_url'), 'Migration v4 must add attachment_url column');
  assert.ok(sql.includes('attachment_is_image'), 'Migration v4 must add attachment_is_image column');
  assert.ok(sql.includes('INSERT INTO public.family_meeting_messages'), 'add_family_meeting_attachment must auto-post into family_meeting_messages');

  const vkHook = fs.readFileSync(path.join(ROOT, 'src/hooks/useMobileKeyboardViewport.js'), 'utf8');
  assert.match(vkHook, /virtualKeyboard/, 'Hook must use VirtualKeyboard API for Android Chrome overlays-content');
  assert.match(vkHook, /keyboard-inset-height/, 'Hook must use env(keyboard-inset-height) fallback');
  assert.match(vkHook, /visualViewport/, 'Hook must also support iOS visualViewport shrink');

  const chatPage = fs.readFileSync(path.join(ROOT, 'src/pages/AgencyChatPage.jsx'), 'utf8');
  assert.match(chatPage, /useMobileKeyboardViewport/, 'AgencyChatPage must use useMobileKeyboardViewport');

  const chatSection = fs.readFileSync(path.join(ROOT, 'src/components/AgencyChatSection.jsx'), 'utf8');
  assert.match(chatSection, /lightboxImage/, 'AgencyChatSection must support full-screen image lightbox');
  assert.match(chatSection, /lightboxZoomed/, 'AgencyChatSection lightbox must support zoom toggle');

  const liveChat = fs.readFileSync(path.join(ROOT, 'src/components/family/MeetingLiveChat.jsx'), 'utf8');
  assert.match(liveChat, /addFamilyMeetingAttachment/, 'MeetingLiveChat must support inline image/file uploads');
  assert.match(liveChat, /lightboxImage/, 'MeetingLiveChat must support full-screen image lightbox');

  const useMeeting = fs.readFileSync(path.join(ROOT, 'src/hooks/useFamilyMeeting.js'), 'utf8');
  assert.match(useMeeting, /getMeetingId/, 'useFamilyMeeting must skip redundant read when meeting ID is known');

  const media = fs.readFileSync(path.join(ROOT, 'src/lib/familyMeetingMedia.js'), 'utf8');
  assert.match(media, /void device\('microphone',\s*true\)/, 'Mic enable must not block stage connect completion');

  const ctx = fs.readFileSync(path.join(ROOT, 'src/contexts/FamilyMeetingContext.jsx'), 'utf8');
  assert.match(ctx, /suppressOpenUntilRef/, 'FamilyMeetingContext must suppress immediate reopen after closeMeeting');

  const profilePage = fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.jsx'), 'utf8');
  assert.ok(!profilePage.includes('queueMicrotask(() => meetingSessionCtx.openMeeting'), 'ProfilePage must not call openMeeting in render microtask');

  const room = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyMeetingRoom.jsx'), 'utf8');
  assert.match(room, /useMobileKeyboardViewport/, 'FamilyMeetingRoom must use useMobileKeyboardViewport');
  assert.match(room, /joiningSeat/, 'FamilyMeetingRoom must show optimistic connecting seat feedback');
  assert.match(room, /onMeetingEnded/, 'FamilyMeetingRoom must auto-close minimized bar when meeting ends');
  assert.match(room, /if \(action === 'end'\)/, 'Ending meeting must invoke onBack to close session');

  const wallet = fs.readFileSync(path.join(ROOT, 'src/pages/WalletPage.jsx'), 'utf8');
  assert.match(wallet, /<MemberGemsLedgerDialog/, 'WalletPage must mount MemberGemsLedgerDialog');
  assert.match(wallet, /selfMode=\{true\}/, 'WalletPage must open MemberGemsLedgerDialog in selfMode');
  assert.match(wallet, /activeTab === 'convert' \|\| activeTab === 'activity'/, 'WalletPage must load Gems ledger on both convert and activity tabs');
});

test('admin_toggle_global_withdrawal_cycle includes WHERE clause for pg-safeupdate', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227000000_fix_withdrawal_cycle_toggle_where_clause.sql'),
    'utf8'
  );
  assert.match(sql, /admin_toggle_global_withdrawal_cycle/);
  assert.match(sql, /WHERE id = v_cfg_id/, 'UPDATE on phase6_platform_config must include WHERE id = v_cfg_id');
  assert.match(sql, /ON CONFLICT \(id\) DO UPDATE/, 'Must handle empty config table safely');
});

test('unified wallet withdrawals fix leader 0 balance, existingRequest.id crash, beige cycle button & agent forward', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227010000_unified_wallet_withdrawals_and_agent_forward.sql'),
    'utf8'
  );
  assert.ok(sql.includes('sync_my_leader_commission_to_wallet'), 'Preview & create must settle leader commission');
  assert.ok(sql.includes("can_manage_withdrawals"), 'admin_approve_cycle_withdrawal must authorize managers');
  assert.ok(sql.includes('withdrawal_assigned_agent'), 'Approval must notify assigned Recharge Agent');
  assert.ok(sql.includes('r.payout_usd * s.gems_amount'), 'Agent assigned splits must use proportional r.payout_usd');

  const modal = fs.readFileSync(path.join(ROOT, 'src/components/agency/WithdrawalModal.jsx'), 'utf8');
  assert.equal(
    (modal.match(/existingRequest\?\.id/g) || []).length,
    2,
    'Both existingRequest?.id guards must exist in WithdrawalModal'
  );
  assert.equal(
    (modal.match(/existingRequest\.id/g) || []).length,
    2,
    'existingRequest.id may only appear inside its guarded ternary branch'
  );

  const profile = fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.jsx'), 'utf8');
  assert.match(profile, /gemsRequested/, 'ProfilePage must deduct submitted gems immediately in UI');
  assert.match(profile, /famo-wallet-updated/, 'ProfilePage must listen for wallet updates');

  const adminW = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminWithdrawals.jsx'), 'utf8');
  assert.ok(!adminW.includes("globalCycle?.global_is_open ? 'destructive'"), 'Open cycle button must not be red destructive');
  assert.match(adminW, /#f6efe2/, 'Open cycle button must use warm light beige');
  assert.match(adminW, /Approve & Forward to Agent/, 'Admin must show explicit Approve & Forward to Agent button');
});

test('recharge agent manifests, system messages, red badges, notification routing & proof sync', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227020000_agent_dispatch_manifest_messages_and_proof_sync.sql'),
    'utf8'
  );
  for (const name of [
    'recharge_agent_dispatch_manifests',
    '_deliver_withdrawal_system_message',
    'admin_dispatch_agent_withdrawal_manifest',
    'get_my_recharge_agent_manifests',
    "agent_paid_status = 'submitted'",
    'withdrawal_proof_submitted',
    "can_manage_withdrawals",
  ]) {
    assert.ok(sql.includes(name), `Migration missing ${name}`);
  }

  const bell = fs.readFileSync(path.join(ROOT, 'src/components/NotificationBell.jsx'), 'utf8');
  assert.match(bell, /withdrawal_assigned_agent[\s\S]*?\/recharge-agent\/withdrawals/);
  assert.match(bell, /withdrawal_proof_submitted[\s\S]*?\/admin\/withdrawals\?tab=batches/);
  assert.match(bell, /bg-red-600/, 'NotificationBell badge must use red');

  const share = fs.readFileSync(path.join(ROOT, 'src/lib/contentShare.js'), 'utf8');
  assert.match(share, /\/recharge-agent\/withdrawals/);

  const adminLayout = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayout, /proof_submitted/, 'AdminLayout must count proof_submitted splits');
  assert.ok(!adminLayout.includes("bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full"), 'Withdrawals badge must be red, not amber');

  const profile = fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.jsx'), 'utf8');
  assert.match(profile, /agentPendingPayoutsCount/, 'ProfilePage must show red count badge on Recharge Agent button');

  const agentPanel = fs.readFileSync(path.join(ROOT, 'src/pages/RechargeAgentPanel.jsx'), 'utf8');
  assert.match(agentPanel, /bg-red-600/, 'RechargeAgentPanel must use red pulsing badge & alert card');

  const adminW = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminWithdrawals.jsx'), 'utf8');
  assert.match(adminW, /admin_dispatch_agent_withdrawal_manifest/, 'AdminWithdrawals must support consolidated manifest dispatch');
  assert.match(adminW, /fetchPendingSplits\(\)/, 'AdminWithdrawals must load pending splits on mount');

  const agentW = fs.readFileSync(path.join(ROOT, 'src/pages/recharge-agent/AgentWithdrawals.jsx'), 'utf8');
  assert.match(agentW, /get_my_recharge_agent_manifests/, 'AgentWithdrawals must display consolidated manifests');
});

test('wholesale agent compensation, regional division metadata, single-agent lock, pro filters & full localization', () => {
  // 1. Exact JS wholesale compensation math matches SQL compute_recharge_agent_wholesale_compensation
  const cases = [
    { usd: 0, base: 0, pct: 5, bonus: 0, total: 0 },
    { usd: 70, base: 70000, pct: 5, bonus: 3500, total: 73500 },
    { usd: 700, base: 700000, pct: 5, bonus: 35000, total: 735000 },
    { usd: 1000, base: 1000000, pct: 10, bonus: 100000, total: 1100000 },
    { usd: 5000, base: 5000000, pct: 15, bonus: 750000, total: 5750000 },
    { usd: 10000, base: 10000000, pct: 20, bonus: 2000000, total: 12000000 },
    { usd: 20000, base: 20000000, pct: 25, bonus: 5000000, total: 25000000 },
  ];
  for (const c of cases) {
    const res = computeRechargeAgentWholesaleCompensation(c.usd);
    assert.equal(res.coinsPerUsd, 1000);
    assert.equal(res.baseCoins, c.base, `usd=${c.usd} baseCoins`);
    assert.equal(res.bonusPct, c.pct, `usd=${c.usd} bonusPct`);
    assert.equal(res.bonusCoins, c.bonus, `usd=${c.usd} bonusCoins`);
    assert.equal(res.totalCoins, c.total, `usd=${c.usd} totalCoins`);
  }

  assert.equal(getPayoutMethodLabel('recharge_agent', true), 'وكيل الشحن');
  assert.equal(getPayoutMethodLabel('recharge_agent', false), 'Recharge Agent');
  assert.equal(getWithdrawalStatusLabel('pending', true), 'معلّق');
  assert.equal(getWithdrawalStatusLabel('pending', false), 'Pending');

  // 2. SQL migration contract: wholesale helper everywhere, zero get_usd_per_coin_from_packages calls
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227030000_wholesale_agent_compensation_and_division_metadata.sql'),
    'utf8'
  );
  assert.ok(sql.includes('FUNCTION public.compute_recharge_agent_wholesale_compensation'));
  assert.ok(sql.includes('FUNCTION public.admin_dispatch_agent_withdrawal_manifest'));
  assert.ok(sql.includes('FUNCTION public.admin_approve_cycle_withdrawal'));
  assert.ok(sql.includes('FUNCTION public.admin_finalize_recharge_agent_batch'));
  assert.ok(sql.includes('FUNCTION public.admin_list_withdrawal_filter_metadata'));
  assert.ok(!sql.includes('get_usd_per_coin_from_packages'), 'All 3 RPCs must stop calling get_usd_per_coin_from_packages');
  assert.ok(sql.includes('recharge_agent_division_id'));
  assert.ok(sql.includes('recharge_agent_division_name'));
  assert.ok(sql.includes('agent_division_id'));
  assert.ok(sql.includes('agent_division_name'));

  // 3. AdminWithdrawals: i18n, single-agent checkbox lock, pro filters, ID/division, Finalize compensation strip
  const adminW = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminWithdrawals.jsx'), 'utf8');
  assert.match(adminW, /computeRechargeAgentWholesaleCompensation/);
  assert.match(adminW, /admin_list_withdrawal_filter_metadata/);
  assert.match(adminW, /const \[methodFilter, setMethodFilter\]/);
  assert.match(adminW, /const \[agentFilter, setAgentFilter\]/);
  assert.match(adminW, /const \[divisionFilter, setDivisionFilter\]/);
  assert.match(adminW, /lockedAgentInfo/);
  assert.match(adminW, /disabled=\{isLockedOut\}/);
  assert.match(adminW, /displayComp = computeRechargeAgentWholesaleCompensation/);
  assert.match(adminW, /agent_division_name/);
  assert.match(adminW, /recharge_agent_division_name/);
  assert.match(adminW, /const isAr = String\(locale\)\.toLowerCase\(\)\.startsWith\('ar'\)/);
  assert.match(adminW, /dir=\{i18n\.dir\(\)\}/);

  // 4. AgentWithdrawals: wholesale Coin compensation per split, summary banner & manifests
  const agentW = fs.readFileSync(path.join(ROOT, 'src/pages/recharge-agent/AgentWithdrawals.jsx'), 'utf8');
  assert.match(agentW, /computeRechargeAgentWholesaleCompensation/);
  assert.match(agentW, /activeSummary/);
  assert.match(agentW, /تعويض العملات/);
});

test('recharge agent detailed activity ledger and availability confirmation dialog', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227040000_detailed_recharge_agent_activity_ledger.sql'),
    'utf8'
  );
  for (const col of [
    'sub_type',
    'client_name',
    'client_profile_id',
    'client_avatar_url',
    'batch_id',
    'request_ids',
    'payout_usd',
    'bonus_pct',
    'total_gems',
    'payout_compensation',
    'direct_topup',
    'commission',
    'client_transfer',
    'escrow_release',
  ]) {
    assert.ok(sql.includes(col), `Migration missing ${col}`);
  }

  const activity = fs.readFileSync(
    path.join(ROOT, 'src/pages/recharge-agent/RechargeAgentActivityPage.jsx'),
    'utf8'
  );
  assert.match(activity, /FILTER_TABS/);
  assert.match(activity, /payout_compensation/);
  assert.match(activity, /direct_topup/);
  assert.match(activity, /commission/);
  assert.match(activity, /client_avatar_url/);
  assert.match(activity, /client_name/);
  assert.match(activity, /request_ids/);
  assert.match(activity, /payout_usd/);

  const panel = fs.readFileSync(path.join(ROOT, 'src/pages/RechargeAgentPanel.jsx'), 'utf8');
  assert.match(panel, /pendingStatusChange/);
  assert.match(panel, /handleConfirmAvailabilityChange/);
  assert.ok(
    !panel.includes('onClick={() => handleToggleAvailability(opt.id)}'),
    'Availability buttons must require confirmation dialog instead of toggling immediately'
  );
  assert.match(panel, /client_avatar_url/);
  assert.match(panel, /client_name/);
});

test('admin coins detailed wallet ledger tab covers agent, user coins, and gems wallets', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227050000_admin_detailed_wallet_ledger.sql'),
    'utf8'
  );
  assert.ok(sql.includes('FUNCTION public.admin_get_detailed_wallet_ledger'));
  assert.ok(sql.includes("'agent_ledger'"));
  assert.ok(sql.includes("'coins_ledger'"));
  assert.ok(sql.includes("'gems_ledger'"));
  assert.ok(sql.includes('famo_private.build_gems_ledger_payload'));
  assert.ok(!sql.includes('r.payout_details'), 'Admin wallet ledger must not leak payout_details');

  const adminCoins = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminCoins.jsx'), 'utf8');
  assert.match(adminCoins, /AdminWalletLedgerTab/);
  assert.match(adminCoins, /key:\s*'ledger'/);
  assert.match(adminCoins, /dir=\{i18n\.dir\(\)\}/);
  assert.match(adminCoins, /const isAr = String\(locale\)\.toLowerCase\(\)\.startsWith\('ar'\)/);

  const ledgerTab = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminWalletLedgerTab.jsx'), 'utf8');
  assert.match(ledgerTab, /admin_get_detailed_wallet_ledger/);
  assert.match(ledgerTab, /admin_list_withdrawal_filter_metadata/);
  assert.match(ledgerTab, /AdminUserLookupField/);
  assert.match(ledgerTab, /walletTab === 'agent'/);
  assert.match(ledgerTab, /walletTab === 'coins'/);
  assert.match(ledgerTab, /walletTab === 'gems'/);
  assert.match(ledgerTab, /setAgentFilter/);
  assert.match(ledgerTab, /setCoinsFilter/);
  assert.match(ledgerTab, /setGemsFilter/);
});

test('ad agency studio upgrades: cancel invite, media post, pure ad KPIs, live preview & notification routing', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261227060000_ad_agency_cancel_invite_and_media_post.sql'),
    'utf8'
  );
  assert.ok(sql.includes('FUNCTION public.ad_agency_cancel_delegation_invite'));
  assert.ok(sql.includes("status = 'revoked'"));
  assert.ok(sql.includes('DROP FUNCTION IF EXISTS public.agency_publish_business_page_post(uuid, uuid, text, text)'));
  assert.ok(sql.includes('p_media_url text DEFAULT NULL'));
  assert.ok(sql.includes("THEN 'image' ELSE 'text'"));

  const dual = fs.readFileSync(path.join(ROOT, 'src/lib/dualTrackAgency.js'), 'utf8');
  assert.match(dual, /export async function adAgencyCancelDelegationInvite/);
  assert.match(dual, /p_media_url:/);

  const mgmt = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyManagement.jsx'), 'utf8');
  assert.match(mgmt, /isPureAdPreview \? 'ad_studio' : 'members'/);
  assert.match(mgmt, /promoCardsAvailableTotal/);
  assert.match(mgmt, /paidCommissionsTotal/);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /get_profile_preview_by_profile_id/);
  assert.match(studio, /adAgencyCancelDelegationInvite/);
  assert.match(studio, /postMediaUrl/);
  assert.match(studio, /promotedPostUrl/);
  assert.match(studio, /renderStatusLabel/);
  assert.match(studio, /card\.cta_target/);

  const bell = fs.readFileSync(path.join(ROOT, 'src/components/NotificationBell.jsx'), 'utf8');
  assert.match(bell, /ad_delegation_invite[\s\S]*?\/ads\?tab=delegations/);
  assert.match(bell, /sponsorship_brief[\s\S]*?\/ads\?tab=sponsorships/);
  assert.match(bell, /promo_card_funded[\s\S]*?#family-section-ad_studio/);

  // Ensure every icon referenced in NOTIFICATION_ICONS is imported from lucide-react
  const lucideImportMatch = bell.match(/import\s*\{([\s\S]*?)\}\s*from\s*'lucide-react'/);
  assert.ok(lucideImportMatch, 'NotificationBell must import from lucide-react');
  const importedIcons = new Set(
    lucideImportMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
  );
  const iconsBlockMatch = bell.match(/const NOTIFICATION_ICONS\s*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(iconsBlockMatch, 'NOTIFICATION_ICONS block must exist');
  for (const m of iconsBlockMatch[1].matchAll(/icon:\s*([A-Za-z0-9_]+)/g)) {
    assert.ok(importedIcons.has(m[1]), `NotificationBell icon ${m[1]} must be imported from lucide-react`);
  }
});

test('ad agency multi-role team, unique names, Ads Agent badge, Full-Service rename, Agency Chat & inline delegation card', () => {
  const badge = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyBadge.jsx'), 'utf8');
  assert.match(badge, /وكيل إعلاني/);
  assert.match(badge, /Ads Agent/);
  assert.match(badge, /مدير وكالة شاملة/);
  assert.match(badge, /Full-Service Agent/);

  const registry = fs.readFileSync(path.join(ROOT, 'src/lib/agencyPoliciesRegistry.js'), 'utf8');
  assert.ok(registry.includes('وكالة شاملة'), 'agencyPoliciesRegistry must use وكالة شاملة');
  assert.ok(!registry.includes('وكالة هجينة'), 'agencyPoliciesRegistry must not contain وكالة هجينة');

  const hq = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyHeadquarters.jsx'), 'utf8');
  assert.match(hq, /Agency Chat/);
  assert.match(hq, /شات الوكالة/);
  assert.match(hq, /وكيل إعلاني/);

  const sysChat = fs.readFileSync(path.join(ROOT, 'src/pages/SystemChatPage.jsx'), 'utf8');
  assert.match(sysChat, /InlineDelegationActionCard/);

  const teamPanel = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyTeamPanel.jsx'), 'utf8');
  assert.match(teamPanel, /sendAdAgencyTeamInvite/);
  assert.match(teamPanel, /listAdAgencyTeam/);

  const invitesBox = fs.readFileSync(path.join(ROOT, 'src/components/family/AdTeamInvitesAndCollaborations.jsx'), 'utf8');
  assert.match(invitesBox, /listMyAdTeamMembershipsAndInvites/);
  assert.match(invitesBox, /agencyIdOverride/);

  const familyHome = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyHome.jsx'), 'utf8');
  assert.match(familyHome, /AdTeamInvitesAndCollaborations/);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /buildReferralShareUrl/);
  assert.match(studio, /رابط الإحالة الثابت للوكالة/);
  assert.match(studio, /agencyIdOverride/);

  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261228010000_ad_agency_team_unique_names_and_delegation_cards.sql'),
    'utf8'
  );
  assert.ok(mig.includes('ux_agencies_unique_active_name'));
  assert.ok(mig.includes('Zentth plus'));
  assert.ok(mig.includes('ad_agency_team_members'));
  assert.ok(mig.includes('ad_agency_team_invites'));
  assert.ok(mig.includes('is_ad_agency_operator'));
  assert.ok(mig.includes("status = 'cancelled'"));
});

test('ad agency refinements: Zenith plus, role-scoped invites/commissions, creator applications, delegation directory & store approval alerts', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261229010000_ad_agency_refinements_applications_and_alerts.sql'),
    'utf8'
  );
  assert.ok(mig.includes("SET name = 'Zenith plus'"));
  assert.ok(mig.includes('famo_private.is_ad_agency_manager'));
  assert.ok(mig.includes('ad_agency_creator_applications'));
  assert.ok(mig.includes('client_authorize_ad_agency'));
  assert.ok(mig.includes('get_my_agency_pending_counts'));
  assert.ok(mig.includes("'digital_seller_request'"));

  const applyPage = fs.readFileSync(path.join(ROOT, 'src/pages/AdAgencyApplyPage.jsx'), 'utf8');
  assert.match(applyPage, /has_creative_space/);
  assert.match(applyPage, /has_digital_store/);
  assert.match(applyPage, /space_approval_status/);
  assert.match(applyPage, /has_previous_sales/);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /isManager/);
  assert.match(studio, /isLeader/);
  assert.match(studio, /buildAdAgencyApplyUrl/);
  assert.match(studio, /listAdAgencyCreatorApplications/);
  assert.match(studio, /reviewAdAgencyCreatorApplication/);
  assert.match(studio, /طلبات اعتماد تفعيل المتجر الرقمي/);

  const portfolio = fs.readFileSync(path.join(ROOT, 'src/components/business/SpaceCreatorPortfolioApproval.jsx'), 'utf8');
  assert.match(portfolio, /إرسال طلب اعتماد تفعيل المتجر الرقمي/);
  assert.match(portfolio, /listMyAdTeamMembershipsAndInvites/);

  const badge = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyBadge.jsx'), 'utf8');
  assert.match(badge, /pendingCount > 0/);

  const clientPanel = fs.readFileSync(path.join(ROOT, 'src/components/business/ClientDelegationsPanel.jsx'), 'utf8');
  assert.match(clientPanel, /listAdvertisingAgenciesForCreators/);
  assert.match(clientPanel, /clientAuthorizeAdAgency/);

  for (const rel of [
    'src/components/PostCard.jsx',
    'src/components/room/RoomModals.jsx',
    'src/components/broadcast/ClassicStudioTools.jsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /ShieldCheck/, `${rel} must import ShieldCheck`);
    assert.match(src, /\/ads\?tab=delegations&/, `${rel} must link to /ads?tab=delegations`);
  }
});

test('ad agency service packages & dedicated offers page contracts hold', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230010000_ad_agency_service_packages_and_offers_page.sql'),
    'utf8'
  );
  for (const marker of [
    'ad_agency_service_packages',
    'get_ad_agency_public_offers',
    'list_my_ad_agency_packages',
    'upsert_ad_agency_package',
    'delete_ad_agency_package',
    'update_ad_agency_offers_profile',
    "'/ad-agency/offers/'",
    '5b8220b9-d317-436c-8e27-b28f58cb3310',
    'باقة إطلاق وإدارة الحملات الإعلانية',
    'باقة رعاية المشاهير والمذيعين (Escrow)',
  ]) {
    assert.ok(mig.includes(marker), `Migration missing ${marker}`);
  }

  assert.equal(
    internalSharePath('https://getfamo.com/ad-agency/offers/078461', 'https://getfamo.com'),
    '/ad-agency/offers/078461'
  );
  assert.equal(
    internalSharePath('https://evil.example/ad-agency/offers/078461', 'https://getfamo.com'),
    null
  );

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /path="\/ad-agency\/offers\/:agencyCode"/);

  const offersPage = fs.readFileSync(path.join(ROOT, 'src/pages/AdAgencyOffersPage.jsx'), 'utf8');
  assert.match(offersPage, /getAdAgencyPublicOffers/);
  assert.match(offersPage, /submitAdAgencyClientRequest/);
  assert.match(offersPage, /affiliated_spaces/);

  const builder = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyOffersBuilder.jsx'), 'utf8');
  assert.match(builder, /listMyAdAgencyPackages/);
  assert.match(builder, /upsertAdAgencyPackage/);
  assert.match(builder, /deleteAdAgencyPackage/);
  assert.match(builder, /updateAdAgencyOffersProfile/);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /AdAgencyOffersBuilder/);
  assert.match(studio, /id:\s*'offers'/);

  const clientPanel = fs.readFileSync(path.join(ROOT, 'src/components/business/ClientDelegationsPanel.jsx'), 'utf8');
  assert.match(clientPanel, /import \{ Link \} from 'react-router-dom'/);
  assert.match(clientPanel, /ExternalLink/);
  assert.match(clientPanel, /\/ad-agency\/offers\//);

  for (const rel of [
    'src/pages/BusinessPagesHub.jsx',
    'src/components/business/SpaceCreatorPortfolioApproval.jsx',
    'src/components/business/SpaceDigitalStoreSection.jsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /\/ad-agency\/offers\//, `${rel} fallback must point to /ad-agency/offers/`);
  }
});

test('celebrity video-ad collaborations, offers tabs/scroll fixes & important invitations inbox', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230020000_celebrity_ad_collabs_and_important_inbox.sql'),
    'utf8'
  );
  for (const marker of [
    'creator_celebrity_ad_profiles',
    'ad_agency_celebrity_collaborations',
    'compute_creator_celebrity_metrics',
    'get_my_celebrity_ad_eligibility',
    'upsert_my_celebrity_ad_profile',
    'list_discoverable_celebrity_creators',
    'send_ad_agency_celebrity_invite',
    'respond_ad_agency_celebrity_invite',
    'update_ad_agency_celebrity_terms',
    'cancel_ad_agency_celebrity_invite',
    'list_ad_agency_celebrity_collaborations',
    'get_my_important_inbox_summary',
    'list_my_important_invitations',
    'mark_my_important_notifications_read',
    'celebrity_creators',
    'ad_celebrity_collab_invite',
    'ad_celebrity_terms_updated',
    '10000',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20261230020000 missing ${marker}`);
  }

  assert.equal(
    internalSharePath('https://getfamo.com/messages/invitations', 'https://getfamo.com'),
    '/messages/invitations'
  );

  const hub = fs.readFileSync(path.join(ROOT, 'src/pages/BusinessPagesHub.jsx'), 'utf8');
  assert.match(hub, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'auto' \}\)/);

  const offers = fs.readFileSync(path.join(ROOT, 'src/pages/AdAgencyOffersPage.jsx'), 'utf8');
  assert.match(offers, /offers-tab-packages/);
  assert.match(offers, /offers-tab-spaces/);
  assert.match(offers, /offers-tab-celebrities/);
  assert.match(offers, /hero-stat-packages-btn/);
  assert.match(offers, /hero-stat-spaces-btn/);
  assert.match(offers, /hero-stat-celebrities-btn/);
  assert.match(offers, /celebrity_creators/);
  assert.ok(!offers.includes('Handshake'), 'Must not import unavailable Handshake icon');

  const inviteCard = fs.readFileSync(path.join(ROOT, 'src/components/family/CelebrityAdCollabInviteCard.jsx'), 'utf8');
  assert.match(inviteCard, /consent_video_ad_requests/);
  assert.match(inviteCard, /show_in_agency_roster/);
  assert.match(inviteCard, /min_ad_price_coins/);
  assert.match(inviteCard, /حرية كاملة لصانع المحتوى/);

  const eligPanel = fs.readFileSync(path.join(ROOT, 'src/components/family/CelebrityAdEligibilityPanel.jsx'), 'utf8');
  assert.match(eligPanel, /getMyCelebrityAdEligibility/);
  assert.match(eligPanel, /upsertMyCelebrityAdProfile/);
  assert.match(eligPanel, /updateAdAgencyCelebrityTerms/);

  const agencyCeleb = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyCelebritiesPanel.jsx'), 'utf8');
  assert.match(agencyCeleb, /sendAdAgencyCelebrityInvite/);
  assert.match(agencyCeleb, /listDiscoverableCelebrityCreators/);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /AdAgencyCelebritiesPanel/);
  assert.match(studio, /id:\s*'celebrities'/);

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /path="\/messages\/invitations"/);

  const msgsPage = fs.readFileSync(path.join(ROOT, 'src/pages/MessagesPage.jsx'), 'utf8');
  assert.match(msgsPage, /ImportantInboxEntry/);

  const impPage = fs.readFileSync(path.join(ROOT, 'src/pages/ImportantInvitationsPage.jsx'), 'utf8');
  assert.match(impPage, /listMyImportantInvitations/);
  assert.match(impPage, /CelebrityAdCollabInviteCard/);

  const fixMig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230030000_fix_celebrity_notif_entity_id_bigint.sql'),
    'utf8'
  );
  assert.ok(!fixMig.includes('v_row.id::text'), 'Fix migration must not cast uuid to text for bigint entity_id');
  assert.ok(fixMig.includes('send_ad_agency_celebrity_invite'));
  assert.ok(fixMig.includes('respond_ad_agency_celebrity_invite'));
  assert.ok(fixMig.includes('update_ad_agency_celebrity_terms'));
});

test('english-first notifications, 3-tab offers page, split celebrity partners & client requests panel', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230040000_client_requests_english_notifs_and_celebrity_alerts.sql'),
    'utf8'
  );
  for (const marker of [
    'ad_agency_client_requests',
    'submit_ad_agency_client_request',
    'list_ad_agency_client_requests',
    'update_ad_agency_client_request_status',
    'ad_client_request',
    'ad_celebrity_selected',
    'ad_client_request_updated',
    'client_requests',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20261230040000 missing ${marker}`);
  }

  // Automated guard: ZERO hardcoded Arabic characters inside any INSERT INTO public.notifications block
  const insertBlocks = mig.match(/INSERT INTO public\.notifications[\s\S]*?;/gi) || [];
  assert.ok(insertBlocks.length >= 5, 'Expected notification insert blocks');
  for (const blk of insertBlocks) {
    assert.ok(!/[\u0600-\u06FF]/.test(blk), `Notification INSERT must be canonical English, found Arabic in:\n${blk}`);
  }

  const offers = fs.readFileSync(path.join(ROOT, 'src/pages/AdAgencyOffersPage.jsx'), 'utf8');
  assert.match(offers, /offers-tab-packages/);
  assert.match(offers, /offers-tab-spaces/);
  assert.match(offers, /offers-tab-celebrities/);
  assert.match(offers, /hero-stat-celebrities-btn/);
  assert.match(offers, /submitAdAgencyClientRequest/);

  const celebs = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyCelebritiesPanel.jsx'), 'utf8');
  assert.match(celebs, /approved-celebrity-partners-section/);
  assert.match(celebs, /pending-celebrity-invites-section/);
  assert.match(celebs, /getOrCreateThread/);

  const reqPanel = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyClientRequestsPanel.jsx'), 'utf8');
  assert.match(reqPanel, /listAdAgencyClientRequests/);
  assert.match(reqPanel, /updateAdAgencyClientRequestStatus/);
  assert.match(reqPanel, /getOrCreateThread/);
  assert.match(reqPanel, /\/business\//);

  const studio = fs.readFileSync(path.join(ROOT, 'src/components/family/AdAgencyStudioPanel.jsx'), 'utf8');
  assert.match(studio, /AdAgencyClientRequestsPanel/);
  assert.match(studio, /id:\s*'requests'/);

  const impPage = fs.readFileSync(path.join(ROOT, 'src/pages/ImportantInvitationsPage.jsx'), 'utf8');
  assert.match(impPage, /localizeNotificationRow/);
  const impEntry = fs.readFileSync(path.join(ROOT, 'src/components/ImportantInboxEntry.jsx'), 'utf8');
  assert.match(impEntry, /localizeNotificationRow/);

  const famMgmt = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyManagement.jsx'), 'utf8');
  assert.match(famMgmt, /ad_studio-requests/);
});

test('regional division portal fix, Region 1 assignments, director badge, award bonus modal & 2-step transfer', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230050000_regional_division_portal_fix_and_enhancements.sql'),
    'utf8'
  );
  assert.ok(!mig.includes('AS caller_role'), 'Must not include stray caller_role column into %rowtype');
  for (const marker of [
    'get_my_regional_division_portal',
    'get_user_regional_division_badge',
    'competition_bonus_coins',
    'volume_commission_coins',
    'dbbf0dc7-2654-429a-985c-04d129d0cd11',
    '5b8220b9-d317-436c-8e27-b28f58cb3310',
    '8677ab47-2858-4627-b8a1-a8e3bde9fc74',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20261230050000 missing ${marker}`);
  }
  const insertBlocks = mig.match(/INSERT INTO public\.notifications[\s\S]*?;/gi) || [];
  for (const blk of insertBlocks) {
    assert.ok(!/[\u0600-\u06FF]/.test(blk), `Notification INSERT must be English-only:\n${blk}`);
  }

  assert.equal(
    internalSharePath('https://getfamo.com/partner/division', 'https://getfamo.com'),
    '/partner/division'
  );

  const badge = fs.readFileSync(path.join(ROOT, 'src/components/RegionalDirectorBadge.jsx'), 'utf8');
  assert.match(badge, /regional-director-badge/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.jsx'), 'utf8'), /RegionalDirectorBadge/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/pages/UserProfilePage.jsx'), 'utf8'), /getUserRegionalDivisionBadge/);

  const adminDiv = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminRegionalDivisionsPanel.jsx'), 'utf8');
  assert.match(adminDiv, /adminAwardDivisionCompetitionBonus/);
  assert.match(adminDiv, /award-division-bonus-btn/);
  assert.match(adminDiv, /division-empty-warning/);
  assert.match(adminDiv, /Full-Service/);

  const portal = fs.readFileSync(path.join(ROOT, 'src/pages/partner/RegionalDivisionPortal.jsx'), 'utf8');
  assert.match(portal, /Full-Service/);
  assert.ok(!portal.includes("defaultValue: 'Hybrid'"), 'Portal must not keep Hybrid label');
  assert.match(portal, /getOrCreateThread/);
  assert.match(portal, /competition_bonus_coins/);
  assert.match(portal, /activeTab === 'team'/);
  assert.match(portal, /confirmTransferOpen/);
});

test('regional division full operations upgrade (6 features): separated wallet, wholesale pricing, recruitment, proof review, 12-staff cap, cashouts & 5-60m moderation', () => {
  // 1. Wholesale vs Retail valuation helper
  const retail50k = computeDivisionTransferValuation(50000, 'user');
  assert.equal(retail50k.pricingMode, 'retail');
  assert.equal(retail50k.appliedBonusPct, 0);
  assert.equal(retail50k.estimatedUsd, 50);

  const ws50k = computeDivisionTransferValuation(50000, 'recharge_agent');
  assert.equal(ws50k.pricingMode, 'wholesale');
  assert.equal(ws50k.appliedBonusPct, 5);
  assert.equal(ws50k.estimatedUsd, 47.62);

  const ws2m = computeDivisionTransferValuation(2000000, 'recharge_agent');
  assert.equal(ws2m.appliedBonusPct, 10);
  assert.equal(ws2m.estimatedUsd, 1818.18);

  const ws8m = computeDivisionTransferValuation(8000000, 'recharge_agent');
  assert.equal(ws8m.appliedBonusPct, 15);

  const ws15m = computeDivisionTransferValuation(15000000, 'recharge_agent');
  assert.equal(ws15m.appliedBonusPct, 20);

  const ws30m = computeDivisionTransferValuation(30000000, 'recharge_agent');
  assert.equal(ws30m.appliedBonusPct, 25);

  // 2. Migration contracts + zero Arabic in SQL notifications
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261230060000_regional_division_full_operations_upgrade.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20261230060000 must be 100% English-only');
  for (const marker of [
    'earnings_coins_balance',
    'earnings_coins_on_hold',
    'source_division_id',
    'regional_division_create_partner_offer',
    'regional_review_status',
    'regional_division_list_agent_withdrawal_splits',
    'regional_division_review_withdrawal_split',
    'regional_director_upsert_staff',
    'regional_director_remove_staff',
    'max_staff_limit_reached',
    'regional_division_cash_withdrawals',
    'regional_director_request_cash_withdrawal',
    'admin_review_regional_cash_withdrawal',
    'regional_moderation_actions',
    'regional_division_issue_temp_ban',
    'duration_must_be_5_to_60_minutes',
    'admin_review_regional_moderation_action',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20261230060000 missing ${marker}`);
  }

  // 3. UI & Admin wiring checks
  const portal = fs.readFileSync(path.join(ROOT, 'src/pages/partner/RegionalDivisionPortal.jsx'), 'utf8');
  assert.match(portal, /DivisionRecruitPartnersTab/);
  assert.match(portal, /DivisionWithdrawalReviewTab/);
  assert.match(portal, /DivisionTeamManagerTab/);
  assert.match(portal, /DivisionModerationTab/);
  assert.match(portal, /computeDivisionTransferValuation/);
  assert.match(portal, /regionalDirectorRequestCashWithdrawal/);
  assert.match(portal, /division_wallet_coins/);
  assert.match(portal, /director_personal_gems/);

  const adminOffers = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.match(adminOffers, /source_division/);

  const adminWithdrawals = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminWithdrawals.jsx'), 'utf8');
  assert.match(adminWithdrawals, /AdminRegionalCashWithdrawalsPanel/);
  assert.match(adminWithdrawals, /regional_review_status/);

  const adminReports = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminReports.jsx'), 'utf8');
  assert.match(adminReports, /AdminRegionalEscalationsPanel/);

  const adminDiv = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminRegionalDivisionsPanel.jsx'), 'utf8');
  assert.match(adminDiv, /earnings_coins_balance/);
});

test('regional director profile edit button RTL/mobile fix & portal avatars/logos/division-first agent picker', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/components/profile/owner-profile.css'), 'utf8');
  assert.match(css, /padding-inline-end:\s*300px/);
  assert.match(css, /inset-inline-end:\s*32px/);
  assert.match(css, /inset-inline-end:\s*12px/);
  assert.match(css, /white-space:\s*nowrap/);
  assert.ok(!css.includes('right: 32px; max-width: 390px'), 'Physical right: 32px overlap must be removed');
  assert.ok(!css.includes('grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr)'), 'Oversized mobile grid must be replaced');

  const portal = fs.readFileSync(path.join(ROOT, 'src/pages/partner/RegionalDivisionPortal.jsx'), 'utf8');
  assert.match(portal, /ag\.logo_url/);
  assert.match(portal, /ag\.owner\.avatar_url/);
  assert.match(portal, /tr\.target_avatar_url/);
  assert.match(portal, /lookupResult\.avatar_url/);
  assert.match(portal, /myDivisionAgents/);
  assert.match(portal, /otherAgents/);
  assert.match(portal, /Your Division Recharge Agents/);
  assert.match(portal, /rechargeAgents=\{rechargeAgents\}/);

  const proofs = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionWithdrawalReviewTab.jsx'), 'utf8');
  assert.match(proofs, /agentAvatarById/);
  assert.match(proofs, /beneficiary_avatar_url/);

  const team = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionTeamManagerTab.jsx'), 'utf8');
  assert.match(team, /foundUser\.avatar_url/);

  const recruit = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(recruit, /foundCandidate\.avatar_url/);
  assert.match(recruit, /v_user_profile_public/);
});

test('regional division portal mobile-first redesign: separate modals, closed agent dropdown, 2x2 KPIs, color-coded nav & toggled history', () => {
  const portal = fs.readFileSync(path.join(ROOT, 'src/pages/partner/RegionalDivisionPortal.jsx'), 'utf8');
  assert.match(portal, /transferModalOpen/);
  assert.match(portal, /cashoutModalOpen/);
  assert.match(portal, /agentDropdownOpen/);
  assert.match(portal, /useState\(false\).*\/\/|const \[agentDropdownOpen, setAgentDropdownOpen\] = useState\(false\)/);
  assert.match(portal, /grid-cols-2 lg:grid-cols-4/);
  assert.match(portal, /SECTION_THEMES/);
  assert.match(portal, /transfersHistoryTab/);
  assert.match(portal, /md:hidden/);

  const recruit = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(recruit, /createOpen/);
  assert.match(recruit, /<Dialog open=\{createOpen\}/);

  const team = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionTeamManagerTab.jsx'), 'utf8');
  assert.match(team, /addOpen/);
  assert.match(team, /<Dialog open=\{addOpen\}/);

  const mod = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionModerationTab.jsx'), 'utf8');
  assert.match(mod, /viewMode/);
  assert.match(mod, /setViewMode\('history'\)/);
});

test('partner offer RPCs qualify extensions.gen_random_bytes and support recruiter preview', () => {
  const mig = fs.readFileSync(
    path.join(
      ROOT,
      'supabase/migrations/20270101020000_fix_partner_offer_gen_random_bytes_and_recruiter_preview.sql'
    ),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20270101020000 must stay English-only');
  assert.match(mig, /ALTER TABLE public\.partner_onboarding_offers[\s\S]*?encode\(extensions\.gen_random_bytes\(18\), 'hex'\)/);
  assert.match(mig, /FUNCTION public\.regional_division_create_partner_offer[\s\S]*?search_path TO 'public', 'famo_private', 'extensions', 'pg_temp'/);
  assert.match(mig, /FUNCTION public\.admin_create_partner_offer[\s\S]*?search_path TO 'public', 'extensions', 'pg_temp'/);
  const unqualified = mig.match(/(?<!extensions\.)gen_random_bytes\(/g) || [];
  assert.equal(unqualified.length, 0, 'Every gen_random_bytes call in migration must be qualified with extensions.');
  assert.match(mig, /v_is_recruiter_preview/);
  assert.match(mig, /'source_division', v_source_division/);

  const page = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(page, /is_recruiter_preview: isRecruiterPreview/);
  assert.match(page, /source_division: sourceDivision/);
  assert.match(page, /!isRecruiterPreview/);
  assert.match(page, /Recruiter Preview/);

  const adminOffers = fs.readFileSync(path.join(ROOT, 'src/components/admin/PartnerOfferReviewDialog.jsx'), 'utf8');
  assert.match(adminOffers, /agency_name_already_exists/);
  assert.match(adminOffers, /owner_already_in_family/);
  assert.match(adminOffers, /rejection_reason_required/);
  assert.match(adminOffers, /already_approved/);
});

test('direct-only partner invites, 21-language form, #ID field, auto dial codes, live FAMO camera & HQ Admin surfacing', () => {
  // 1. Country dial codes helper
  assert.equal(getDialCodeForCountry('SA'), '+966');
  assert.equal(getDialCodeForCountry('NO'), '+47');
  assert.equal(getDialCodeForCountry('EG'), '+20');
  assert.equal(getDialCodeForCountry('AE'), '+971');
  assert.equal(getDialCodeForCountry('US'), '+1');
  assert.equal(applyCountryDialCodeToPhone('', 'EG', 'SA'), '+20 ');
  assert.equal(applyCountryDialCodeToPhone('+966 551234567', 'EG', 'SA'), '+20 551234567');
  assert.equal(applyCountryDialCodeToPhone('+47 91234567', 'AE', 'NO'), '+971 91234567');
  assert.equal(applyCountryDialCodeToPhone('0551234567', 'SA', ''), '+966 551234567');

  // 2. Migration contracts + zero Arabic in SQL
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101030000_direct_only_partner_offers_and_live_camera_kyc.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20270101030000 must be English-only');
  assert.match(mig, /recipient_profile_id_required/);
  assert.match(mig, /recipient_required/);
  assert.match(mig, /open_links_disabled/);
  assert.match(mig, /live_camera_selfie_required/);
  assert.match(mig, /famo_live_camera/);
  assert.match(mig, /applicant_profile_id/);

  // 3. All 21 locales contain valid partnerOffer translations
  const localesDir = path.join(ROOT, 'src/locales');
  const localeFiles = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(localeFiles.length, 21, 'Expected all 21 locale files');
  for (const file of localeFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(parsed.partnerOffer?.formTitle, `${file} missing partnerOffer.formTitle`);
    assert.ok(parsed.partnerOffer?.openFamoCamera, `${file} missing partnerOffer.openFamoCamera`);
    assert.ok(parsed.partnerOffer?.accountIdLabel, `${file} missing partnerOffer.accountIdLabel`);
  }

  // 4. PartnerOfferPage uses 21-language LanguageSwitcher, #ID display, auto dial code, live camera only for id_selfie
  const page = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(page, /<LanguageSwitcher/);
  assert.ok(!page.includes('const [docLang, setDocLang]'), 'Binary docLang toggle must be removed');
  assert.match(page, /resolvedAccountProfileId/);
  assert.match(page, /applyCountryDialCodeToPhone/);
  assert.match(page, /getUserMedia/);
  assert.match(page, /famo_live_camera/);
  assert.match(page, /slot\.key !== 'id_selfie'/);

  // 5. Open Link mode removed from both DivisionRecruitPartnersTab & AdminPartnerOffersPanel
  const recruit = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.ok(!recruit.includes('value="open"'), 'DivisionRecruitPartnersTab must remove open-link mode');
  assert.ok(!recruit.includes("useState('open')"), 'DivisionRecruitPartnersTab must not default to open mode');

  const adminOffers = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.ok(!adminOffers.includes('open_link_mode'), 'AdminPartnerOffersPanel must remove open_link_mode');
  assert.match(adminOffers, /PartnerOfferReviewDialog/);
  assert.match(adminOffers, /onOffersCountChangeRef/);
  assert.match(adminOffers, /o\.status !== 'submitted'/);

  // 6. HQ Admin surfacing + Notification routing + SystemChat auto-scroll + ImportantInvitations newest-first
  const adminAgencies = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAgencies.jsx'), 'utf8');
  assert.match(adminAgencies, /submittedPartnerOffers/);
  assert.match(adminAgencies, /fetchSubmittedPartnerOffers/);
  assert.match(adminAgencies, /reviewingPartnerOffer/);
  assert.match(adminAgencies, /PartnerOfferReviewDialog/);
  assert.match(adminAgencies, /Review & Approve/);

  const reviewDialog = fs.readFileSync(path.join(ROOT, 'src/components/admin/PartnerOfferReviewDialog.jsx'), 'utf8');
  assert.match(reviewDialog, /famo_live_camera/);
  assert.match(reviewDialog, /applicant_profile_id/);

  const adminLayout = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayout, /pendingAgencyAppsCount/);
  assert.match(adminLayout, /partner_onboarding_offers/);
  assert.match(adminLayout, /famo-admin-agencies-badge-refresh/);
  assert.match(adminLayout, /totalMobileAlertsCount/);

  const bell = fs.readFileSync(path.join(ROOT, 'src/components/NotificationBell.jsx'), 'utf8');
  assert.match(bell, /partner_offer_submitted/);
  assert.match(bell, /\/admin\/agencies\?tab=requests/);
  assert.match(bell, /partner_offer_reviewed/);

  const sysChat = fs.readFileSync(path.join(ROOT, 'src/pages/SystemChatPage.jsx'), 'utf8');
  assert.match(sysChat, /bottomAnchorRef/);
  assert.match(sysChat, /didInitialBottomScrollRef/);
  assert.match(sysChat, /loadingOlderRef/);

  const impPage = fs.readFileSync(path.join(ROOT, 'src/pages/ImportantInvitationsPage.jsx'), 'utf8');
  assert.match(impPage, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'auto' \}\)/);
  assert.match(impPage, /sortNewest/);
  assert.match(impPage, /\/admin\/agencies\?tab=requests/);
});

test('partner upgrade & merge request flow: no KYC re-upload, entity-specific fields, in-place activation', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101050000_partner_upgrade_merge_requests.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20270101050000 must stay English-only');
  for (const marker of [
    'offer_mode',
    'existing_partner_snapshot',
    'get_partner_existing_entities',
    'lookup_partner_upgrade_profile',
    'expected_members_required',
    'payment_methods_required',
    'partner_belongs_to_another_division',
    'recipient_not_existing_partner',
    'partner_already_has_capability',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20270101050000 missing ${marker}`);
  }

  // All 21 locales include upgrade/merge keys
  const localesDir = path.join(ROOT, 'src/locales');
  const localeFiles = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(localeFiles.length, 21);
  for (const file of localeFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(parsed.partnerOffer?.upgradeBadge, `${file} missing upgradeBadge`);
    assert.ok(parsed.partnerOffer?.kycPreVerifiedBadge, `${file} missing kycPreVerifiedBadge`);
    assert.ok(parsed.partnerOffer?.expectedFirstMonthMembersLabel, `${file} missing expectedFirstMonthMembersLabel`);
    assert.ok(parsed.partnerOffer?.adPaymentMethodsLabel, `${file} missing adPaymentMethodsLabel`);
    assert.ok(parsed.partnerOffer?.rechargePaymentMethodsLabel, `${file} missing rechargePaymentMethodsLabel`);
  }

  const page = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(page, /isUpgradeMode/);
  assert.match(page, /expected_first_month_members/);
  assert.match(page, /ad_payment_methods/);
  assert.match(page, /payment_methods_supported/);
  assert.match(page, /kycPreVerifiedBadge/);

  const recruit = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(recruit, /lookupPartnerUpgradeProfile/);
  assert.match(recruit, /offer_mode:\s*offerMode/);

  const adminOffers = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.match(adminOffers, /lookupPartnerUpgradeProfile/);
  assert.match(adminOffers, /launchRequest/);
  assert.match(adminOffers, /onLaunchRequestHandledRef/);
  assert.match(adminOffers, /lastHandledNonceRef/);
  assert.match(adminOffers, /offer_mode:\s*sendForm\.offer_mode/);
  assert.ok(!adminOffers.includes('openUpgradeRequest'), 'Legacy openUpgradeRequest counter must be removed');
  assert.ok(!adminOffers.includes('openSendRequest'), 'Legacy openSendRequest counter must be removed');

  const adminAgencies = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAgencies.jsx'), 'utf8');
  assert.match(adminAgencies, /offerLaunchRequest/);
  assert.match(adminAgencies, /launchPartnerOfferModal/);
  assert.match(adminAgencies, /Send Creation Offer Form/);
  assert.match(adminAgencies, /Send Upgrade \/ Merge Request/);
  assert.match(adminAgencies, /No KYC re-upload/);

  const reviewDialog = fs.readFileSync(path.join(ROOT, 'src/components/admin/PartnerOfferReviewDialog.jsx'), 'utf8');
  assert.match(reviewDialog, /existing_partner_snapshot/);
  assert.match(reviewDialog, /expected_first_month_members/);
  assert.match(reviewDialog, /ad_payment_methods/);
});

test('HQ Admin creation offer avoids dual-counter race & embeds direct prefilled upgrade inside agency settings', () => {
  const adminOffers = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.match(adminOffers, /New Partner Creation Form \(#ID\)/);
  assert.match(adminOffers, /Upgrade \/ Merge Request \(#ID\)/);
  assert.match(adminOffers, /lastHandledNonceRef\.current/);
  assert.match(adminOffers, /prefillUser/);
  assert.match(adminOffers, /canSubmitOffer/);
  assert.match(adminOffers, /Send Creation Offer Now/);
  assert.match(adminOffers, /Send Upgrade \/ Merge Form Now/);
  assert.ok(!adminOffers.includes('useEffect(() => {\n    if (openSendRequest > 0)'));
  assert.ok(!adminOffers.includes('useEffect(() => {\n    if (openUpgradeRequest > 0)'));

  const adminAgencies = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAgencies.jsx'), 'utf8');
  assert.match(adminAgencies, /select\('id, name, profile_id, avatar_url, verified'\)/);
  assert.match(adminAgencies, /onLaunchRequestHandled=\{\(\) => setOfferLaunchRequest\(null\)\}/);
  assert.match(adminAgencies, /Send Upgrade \/ Merge Request \(Add Family \/ Ad Agency\)/);
  assert.match(adminAgencies, /PARTNER_OFFER_TYPES\.RECHARGE_AGENT/);
  assert.match(adminAgencies, /managingAgency\.owner\?\.profile_id/);
  assert.match(adminAgencies, /editAgent\.user_id \|\| editAgent\.owner_user_id/);
});

test('regional division portal includes agency/agent settings modal with direct prefilled upgrade request', () => {
  const portal = fs.readFileSync(path.join(ROOT, 'src/pages/partner/RegionalDivisionPortal.jsx'), 'utf8');
  assert.match(portal, /\bSettings\b/);
  assert.match(portal, /settingsPartner/);
  assert.match(portal, /recruitLaunchRequest/);
  assert.match(portal, /launchDirectUpgrade/);
  assert.match(portal, /setSettingsPartner\(\{ kind: 'agency', item: ag \}\)/);
  assert.match(portal, /setSettingsPartner\(\{ kind: 'recharge_agent', item: ag \}\)/);
  assert.match(portal, /Send Upgrade \/ Merge Request Directly/);
  assert.match(portal, /launchRequest=\{recruitLaunchRequest\}/);
  assert.match(portal, /onLaunchRequestHandled=\{\(\) => setRecruitLaunchRequest\(null\)\}/);

  const recruit = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(recruit, /launchRequest = null/);
  assert.match(recruit, /onLaunchRequestHandled = null/);
  assert.match(recruit, /lastHandledNonceRef/);
  assert.match(recruit, /runUpgradeLookup/);
});

test('full-service agency dashboard isolates each agency capability into separate top-level tabs', () => {
  const mgmt = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyManagement.jsx'), 'utf8');
  assert.match(mgmt, /activeWorkspace/);
  assert.match(mgmt, /showWorkspaceSwitcher/);
  assert.match(mgmt, /handleWorkspaceChange/);
  assert.match(mgmt, /isViewingAdWorkspace/);
  assert.match(mgmt, /isViewingRechargeWorkspace/);
  assert.match(mgmt, /Creator Family/);
  assert.match(mgmt, /Advertising Agency/);
  assert.match(mgmt, /Recharge Agency/);
  assert.match(mgmt, /<RechargeAgentPanel embedded \/>/);
  // Ensure Creator Family and Ad Agency team panels are mutually exclusive inside the members tab
  assert.match(
    mgmt,
    /isViewingAdWorkspace \?\s*\(\s*<AdAgencyTeamPanel[\s\S]*?\)\s*:\s*\(\s*<AgencyMembersSection/
  );

  const recharge = fs.readFileSync(path.join(ROOT, 'src/pages/RechargeAgentPanel.jsx'), 'utf8');
  assert.match(recharge, /export default function RechargeAgentPanel\(\{ embedded = false \} = \{\}\)/);

  const profile = fs.readFileSync(path.join(ROOT, 'src/pages/ProfilePage.jsx'), 'utf8');
  assert.match(profile, /<FamilyHome[\s\S]*?isRechargeAgent=\{isRechargeAgent\}[\s\S]*?agentPendingPayoutsCount=\{agentPendingPayoutsCount\}/);

  const home = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyHome.jsx'), 'utf8');
  assert.match(home, /<FamilyManagement[\s\S]*?isRechargeAgent=\{isRechargeAgent\}[\s\S]*?agentPendingPayoutsCount=\{agentPendingPayoutsCount\}/);
  assert.match(home, /showCelebrityProgram/);
  assert.match(home, /useState\(false\)/);
  assert.match(home, /hideCollaborationsList=\{Boolean\(family\)\}/);
  assert.match(home, /collabRefreshKey=\{collabRefreshKey\}/);

  const collabCard = fs.readFileSync(path.join(ROOT, 'src/components/family/AdTeamInvitesAndCollaborations.jsx'), 'utf8');
  assert.match(collabCard, /hideCollaborationsList = false/);
  assert.match(collabCard, /onChanged = null/);

  assert.match(mgmt, /externalAdCollabs/);
  assert.match(mgmt, /listMyAdTeamMembershipsAndInvites/);
  assert.match(mgmt, /id: `collab:\$\{m\.agency_id\}`/);
  assert.match(mgmt, /agencyIdOverride=\{activeCollab\.agency_id\}/);
  assert.ok(!mgmt.includes('CelebrityAdEligibilityPanel'), 'CelebrityAdEligibilityPanel must not be duplicated in Settings');

  const hqLib = fs.readFileSync(path.join(ROOT, 'src/lib/familyHeadquarters.js'), 'utf8');
  assert.match(hqLib, /isLeader:\s*Boolean\(profile\?\.is_family_leader\)/);
});

test('optional refundable partner security deposits: net fee gross-up, all 5 partner types, gateways, auto-activation & waiver', () => {
  // 1. Exact fee gross-up math so net arrives in full
  const sCard = computeDepositGatewayBreakdown(500, 'stripe_card');
  assert.equal(sCard.netUsd, 500);
  assert.ok(sCard.feeUsd > 0 && sCard.grossUsd === Number((500 + sCard.feeUsd).toFixed(2)));
  assert.ok(sCard.grossUsd * (1 - 0.034) - 0.3 >= 499.99);

  const pp = computeDepositGatewayBreakdown(500, 'paypal');
  assert.ok(pp.grossUsd > sCard.grossUsd, 'PayPal gross-up must cover higher fee rate');
  assert.ok(pp.grossUsd * (1 - 0.044) - 0.3 >= 499.99);

  const vipps = computeDepositGatewayBreakdown(500, 'vipps');
  assert.ok(vipps.grossUsd * (1 - 0.025) - 0.25 >= 499.99);

  const bank = computeDepositGatewayBreakdown(500, 'bank_transfer');
  assert.equal(bank.feeUsd, 0);
  assert.equal(bank.grossUsd, 500);

  // 2. Migration contracts + zero Arabic in SQL
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101060000_partner_security_deposits.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20270101060000 must stay English-only');
  for (const marker of [
    'partner_security_deposits',
    'awaiting_deposit',
    'partner_deposit',
    'provision_partner_offer_entity',
    'service_fulfill_partner_deposit_order',
    'submit_partner_deposit_bank_proof',
    'admin_manage_partner_deposit',
    'admin_list_partner_deposits',
    'get_my_partner_security_deposits',
    'waive_and_activate',
    'confirm_bank_payment',
    'mark_refunded',
    'mark_forfeited',
    'refundable_liability',
  ]) {
    assert.ok(mig.includes(marker), `Migration 20270101060000 missing ${marker}`);
  }

  // 3. All 3 payment Edge Functions support partner_deposit fulfillment
  for (const fn of ['stripe-checkout', 'paypal-checkout', 'vipps-checkout']) {
    const src = fs.readFileSync(path.join(ROOT, `supabase/functions/${fn}/index.ts`), 'utf8');
    assert.match(src, /partner_deposit/, `${fn} must support partner_deposit`);
    assert.match(src, /service_fulfill_partner_deposit_order/, `${fn} must call service_fulfill_partner_deposit_order`);
  }

  // 4. All 21 locales contain deposit keys
  const localesDir = path.join(ROOT, 'src/locales');
  const localeFiles = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(localeFiles.length, 21);
  for (const file of localeFiles) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(parsed.partnerOffer?.depositBannerTitle, `${file} missing depositBannerTitle`);
    assert.ok(parsed.partnerOffer?.depositHeldPill, `${file} missing depositHeldPill`);
  }

  // 5. Admin & Partner UI contracts
  const reviewDialog = fs.readFileSync(path.join(ROOT, 'src/components/admin/PartnerOfferReviewDialog.jsx'), 'utf8');
  assert.match(reviewDialog, /requireDeposit/);
  assert.match(reviewDialog, /waive_and_activate/);
  assert.match(reviewDialog, /confirm_bank_payment/);

  const depositsPanel = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminSecurityDepositsPanel.jsx'), 'utf8');
  assert.match(depositsPanel, /adminListPartnerDeposits/);
  assert.match(depositsPanel, /adminManagePartnerDeposit/);
  assert.match(depositsPanel, /mark_refunded/);
  assert.match(depositsPanel, /mark_forfeited/);

  const adminAgencies = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminAgencies.jsx'), 'utf8');
  assert.match(adminAgencies, /AdminSecurityDepositsPanel/);
  assert.match(adminAgencies, /awaitingDepositOffers/);
  assert.match(adminAgencies, /deposits/);

  const adminLayout = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayout, /partner_security_deposits/);

  const offerPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(offerPage, /computeDepositGatewayBreakdown/);
  assert.match(offerPage, /deposit_gateway/);
  assert.match(offerPage, /submitPartnerDepositBankProof/);
  assert.match(offerPage, /refreshFamily/);
  assert.match(offerPage, /getFastPayPalPublicConfig/);
  assert.match(offerPage, /depositNoGatewayAvailable/);
  assert.match(offerPage, /to="\/admin\/plans"/);

  const mgmt = fs.readFileSync(path.join(ROOT, 'src/components/family/FamilyManagement.jsx'), 'utf8');
  assert.match(mgmt, /getMyPartnerSecurityDeposits/);
  const recharge = fs.readFileSync(path.join(ROOT, 'src/pages/RechargeAgentPanel.jsx'), 'utf8');
  assert.match(recharge, /getMyPartnerSecurityDeposits/);
});

test('final partner policy sync: live camera selfie, deposit clause, upgrade notice & awaiting_deposit UI', () => {
  for (const typeKey of PARTNER_OFFER_TYPE_LIST) {
    const arSpec = getPartnerPolicySpec(typeKey, { locale: 'ar', liveConfig: SAMPLE_CONFIG, payoutTiers: SAMPLE_TIERS });
    const enSpec = getPartnerPolicySpec(typeKey, { locale: 'en', liveConfig: SAMPLE_CONFIG, payoutTiers: SAMPLE_TIERS });

    // Live FAMO camera selfie requirement accurately stated
    const arSelfie = arSpec.requiredDocuments.find((d) => d.key === 'id_selfie');
    const enSelfie = enSpec.requiredDocuments.find((d) => d.key === 'id_selfie');
    assert.ok(arSelfie?.label.includes('كاميرا فامو'), `${typeKey} AR selfie must mention FAMO live camera`);
    assert.ok(enSelfie?.label.includes('FAMO Live Camera'), `${typeKey} EN selfie must mention FAMO Live Camera`);

    // Optional refundable security deposit clause on ALL 5 partner types
    assert.ok(
      arSpec.termsAndConditions.some((t) => t.includes('التأمين المالي المسترد')),
      `${typeKey} AR terms must include security deposit clause`
    );
    assert.ok(
      enSpec.termsAndConditions.some((t) => t.includes('Optional Refundable Security Deposit')),
      `${typeKey} EN terms must include security deposit clause`
    );
  }

  // Latest synced platform features
  const arFam = getPartnerPolicySpec(PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT, { locale: 'ar', liveConfig: SAMPLE_CONFIG, payoutTiers: SAMPLE_TIERS });
  assert.ok(arFam.responsibilities.some((r) => r.includes('48 ساعة')));
  const enAd = getPartnerPolicySpec(PARTNER_OFFER_TYPES.AD_AGENCY, { locale: 'en', liveConfig: SAMPLE_CONFIG });
  assert.ok(enAd.responsibilities.some((r) => r.includes('/ad-agency/offers')));
  assert.ok(enAd.responsibilities.some((r) => r.includes('Live Broadcasts')));
  const enRech = getPartnerPolicySpec(PARTNER_OFFER_TYPES.RECHARGE_AGENT, { locale: 'en', liveConfig: SAMPLE_CONFIG });
  assert.ok(enRech.termsAndConditions.some((t) => t.includes('1,000 Coins/$1 + 5%')));
  const enDiv = getPartnerPolicySpec(PARTNER_OFFER_TYPES.REGIONAL_DIVISION, { locale: 'en', liveConfig: SAMPLE_CONFIG });
  assert.ok(enDiv.responsibilities.some((r) => r.includes('12 assistants')));
  assert.ok(enDiv.responsibilities.some((r) => r.includes('5–60 min')));

  // Default invite message locale is canonical English
  const defaultMsg = buildOfferInviteMessage({
    partnerType: PARTNER_OFFER_TYPES.AD_AGENCY,
    inviteUrl: 'https://getfamo.com/partner-offer/0123456789abcdef',
    liveConfig: SAMPLE_CONFIG,
  });
  assert.ok(defaultMsg.includes('FAMO Administration is pleased to send you'));

  // PartnerPolicyDocument upgrade mode skips KYC checklist
  const policyDoc = fs.readFileSync(path.join(ROOT, 'src/components/partner/PartnerPolicyDocument.jsx'), 'utf8');
  assert.match(policyDoc, /offerMode = 'new'/);
  assert.match(policyDoc, /No ID or Live Selfie Re-Upload Required/);
  const offerPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerOfferPage.jsx'), 'utf8');
  assert.match(offerPage, /offerMode=\{offer\.offer_mode\}/);

  // AdminPartnerOffersPanel & DivisionRecruitPartnersTab support awaiting_deposit + isolated token links
  const adminPanel = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.match(adminPanel, /awaiting_deposit/);
  assert.match(adminPanel, /getMyAuthorizedPresentationLinks/);
  assert.match(adminPanel, /adminRotatePresentationToken/);
  const recruitTab = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(recruitTab, /awaiting_deposit/);
  assert.match(recruitTab, /getMyAuthorizedPresentationLinks/);
  const refPanel = fs.readFileSync(path.join(ROOT, 'src/components/family/AgencyReferralPanel.jsx'), 'utf8');
  assert.match(refPanel, /getMyAuthorizedPresentationLinks/);
});

test('6 isolated confidential partner presentations: 21-language i18n, unguessable tokens, zero cross-deck leakage & RLS', () => {
  assert.equal(PRESENTATION_LIST.length, 6);
  for (const slug of PRESENTATION_LIST) {
    for (const locale of ['en', 'ar']) {
      const spec = getPresentationSpec(slug, { locale, liveConfig: SAMPLE_CONFIG, payoutTiers: SAMPLE_TIERS });
      assert.equal(spec.slug, slug);
      assert.ok(spec.title && spec.subtitle && spec.heroTagline);
      assert.equal(spec.heroStats.length, 4, `${slug} ${locale} heroStats`);
      assert.ok(spec.valuePillars.length >= 4, `${slug} ${locale} valuePillars`);
      assert.ok(spec.earningPrograms.length >= 3, `${slug} ${locale} earningPrograms`);
      assert.ok(spec.rateTables.length >= 1, `${slug} ${locale} rateTables`);
      assert.ok(spec.platformTools.length >= 4, `${slug} ${locale} platformTools`);
      assert.equal(spec.onboardingSteps.length, 4, `${slug} ${locale} onboardingSteps`);
      assert.ok(spec.termsHighlights.length >= 3, `${slug} ${locale} termsHighlights`);
      assert.ok(spec.safeguards.length >= 2, `${slug} ${locale} safeguards`);

      const html = buildStandalonePresentationHtml(spec, {
        locale,
        shareUrl: `https://getfamo.com/deck/0123456789abcdef0123456789abcdef?lang=${locale}`,
      });
      assert.ok(html.startsWith('<!DOCTYPE html>'));
      assert.ok(html.includes(`dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`));
      assert.ok(html.includes('name="viewport"'));
      assert.ok(!/<link[^>]+rel="stylesheet"/i.test(html), 'Downloaded HTML must be 100% self-contained without external stylesheets');
      assert.ok(html.includes(spec.title.replace(/&/g, '&amp;')));
    }
  }

  // Digital creator deck accurately states 80%-90% keep rate
  const dcEn = getPresentationSpec(PRESENTATION_SLUGS.DIGITAL_CREATOR, { locale: 'en', liveConfig: SAMPLE_CONFIG });
  assert.ok(JSON.stringify(dcEn).includes('80%–90%'));
  assert.ok(JSON.stringify(dcEn).includes('90%'));

  // Public unguarded /deck/:token route + Admin-gated hub/slug preview in App.jsx
  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /<Route path="\/deck\/:token" element=\{<PartnerPresentationPage \/>\} \/>/);
  assert.match(appJsx, /<Route path="\/presentations" element=\{<PartnerPresentationsHubPage \/>\} \/>/);
  assert.match(appJsx, /<Route path="\/presentations\/:slug" element=\{<PartnerPresentationPage \/>\} \/>/);

  // PartnerPresentationPage uses 21-language LanguageSwitcher, isolates token view, no "All Decks" link for non-admins
  const presPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerPresentationPage.jsx'), 'utf8');
  assert.match(presPage, /<LanguageSwitcher/);
  assert.match(presPage, /getPartnerPresentationByToken/);
  assert.ok(!presPage.includes('All Decks'), 'Non-admin presentation view must never show an All Decks link');
  assert.match(presPage, /if \(!isAdmin \|\| !PRESENTATION_LIST\.includes\(routeSlug\)\)/);

  // Hub strictly Admin-only
  const hubPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerPresentationsHubPage.jsx'), 'utf8');
  assert.match(hubPage, /if \(!isAdmin\)/);
  assert.match(hubPage, /adminRotatePresentationToken/);
  assert.match(hubPage, /<LanguageSwitcher/);

  // internalSharePath accepts /deck/<hex> with any 21-language ?lang= code
  assert.equal(
    internalSharePath('https://getfamo.com/deck/0123456789abcdef0123456789abcdef?lang=fr', 'https://getfamo.com'),
    '/deck/0123456789abcdef0123456789abcdef?lang=fr'
  );
  assert.equal(
    internalSharePath('https://getfamo.com/deck/0123456789abcdef0123456789abcdef?lang=nb', 'https://getfamo.com'),
    '/deck/0123456789abcdef0123456789abcdef?lang=nb'
  );
  assert.equal(
    internalSharePath('https://evil.example/deck/0123456789abcdef0123456789abcdef', 'https://getfamo.com'),
    null
  );

  // SQL migrations are English-only and enforce strict isolation
  const mig7 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101070000_public_payout_tiers_read.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig7), 'Migration 20270101070000 must be English-only');

  const mig8 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101080000_isolated_partner_presentation_links.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig8), 'Migration 20270101080000 must be English-only');
  assert.ok(mig8.includes('partner_presentation_links'));
  assert.ok(mig8.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(mig8.includes('extensions.gen_random_bytes'));
  assert.ok(mig8.includes('get_partner_presentation_by_token'));
  assert.ok(mig8.includes('get_my_authorized_presentation_links'));
  assert.ok(mig8.includes('admin_rotate_presentation_token'));
  assert.ok(mig8.includes('admin_toggle_presentation_link'));
  assert.ok(!/CREATE POLICY "Anon can view presentation links"/.test(mig8));

  const mig9 = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101090000_fix_presentation_links_admin_check.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig9), 'Migration 20270101090000 must be English-only');
  assert.ok(mig9.includes('public.is_admin(v_uid)'));
  assert.ok(mig9.includes('p.isadmin'));
  assert.ok(!mig9.includes('FROM public.profiles\n   WHERE id = v_uid'));

  // Frontend admin checks must use user?.isadmin (never non-existent user?.role)
  for (const rel of [
    'src/pages/PartnerPresentationsHubPage.jsx',
    'src/pages/PartnerPresentationPage.jsx',
    'src/pages/PartnerOfferPage.jsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /user\?\.isadmin === true/, `${rel} must check user?.isadmin === true`);
    assert.ok(!src.includes("user?.role || '').toLowerCase() === 'admin'"), `${rel} must not check user?.role`);
  }
  assert.ok(hubPage.includes('Dedicated Invitation Link Required'));
  assert.ok(!hubPage.includes('Confidential Private Link Required'));
  assert.match(hubPage, /<Link to=\{openHref\}>/);
  assert.match(hubPage, /\/deck\/\$\{item\.access_token\}\?lang=\$\{activeLang\}/);
  assert.match(presPage, /lastAppliedParamLangRef/);
  assert.match(presPage, /\[paramLang, i18n\]/);
  assert.ok(!presPage.includes('hidden md:inline-flex items-center rounded-full border border-violet-200'));

  // Social preview / Open Graph metadata & standalone layout contracts
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.ok(
    vercelCfg.routes.some(
      (r) => r.src === '/deck/([a-fA-F0-9]{16,64})/?' && r.dest === '/api/social-preview?deckToken=$1'
    ),
    'vercel.json must route /deck/<token> to /api/social-preview'
  );
  const socialSrv = fs.readFileSync(path.join(ROOT, 'server/socialPreview.mjs'), 'utf8');
  assert.match(socialSrv, /export function deckTokenFromRequest/);
  assert.match(socialSrv, /export async function resolveDeckPreview/);
  assert.match(socialSrv, /public: false/);
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(!idxHtml.includes('<meta property="og:url" content="https://getfamo.com" />'));
  const avatarGate = fs.readFileSync(path.join(ROOT, 'src/components/auth/MandatoryAvatarGate.jsx'), 'utf8');
  assert.match(avatarGate, /'\/deck'/);
  assert.match(avatarGate, /'\/presentations'/);
  assert.equal(
    internalSharePath('https://www.getfamo.com/deck/0123456789abcdef0123456789abcdef', 'https://getfamo.com'),
    '/deck/0123456789abcdef0123456789abcdef'
  );
});

test('all 21 locale JSON files contain complete translated partnerPresentations trees', () => {
  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);
  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
  const enTitle = en.partnerPresentations?.decks?.['creator-family-manager']?.title;
  assert.ok(enTitle);
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(parsed.partnerPresentations?.ui?.whyPartner, `${file} missing partnerPresentations.ui.whyPartner`);
    for (const slug of PRESENTATION_LIST) {
      assert.ok(parsed.partnerPresentations?.decks?.[slug]?.title, `${file} missing deck ${slug}`);
    }
    if (['ar.json', 'fr.json', 'de.json', 'tr.json', 'es.json'].includes(file)) {
      assert.notEqual(
        parsed.partnerPresentations.decks['creator-family-manager'].title,
        enTitle,
        `${file} should be genuinely translated, not identical to EN`
      );
    }
  }
});

test('content-creators deck removes DeepAR and LivePreparation syncs Earnings, Agency delegation & Celebrity panel', () => {
  const registrySrc = fs.readFileSync(path.join(ROOT, 'src/lib/partnerPresentationsRegistry.js'), 'utf8');
  assert.ok(!/deepar/i.test(registrySrc), 'partnerPresentationsRegistry.js must not mention DeepAR');

  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(
      !/deepar/i.test(JSON.stringify(parsed.partnerPresentations || {})),
      `${file} partnerPresentations must not mention DeepAR`
    );
  }

  const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
  const ar = JSON.parse(fs.readFileSync(path.join(localesDir, 'ar.json'), 'utf8'));
  assert.match(en.partnerPresentations.decks['content-creators'].tools[2], /Live Broadcast start screen/i);
  assert.match(ar.partnerPresentations.decks['content-creators'].tools[2], /واجهة بدء البث المباشر/);
  assert.equal(en.partnerPresentations.decks['content-creators'].stats[0], 'Gems / 1,000 Video Views');
  assert.equal(ar.partnerPresentations.decks['content-creators'].stats[0], 'جوهرة لكل 1,000 مشاهدة فيديو');

  const livePrep = fs.readFileSync(path.join(ROOT, 'src/components/broadcast/LivePreparation.jsx'), 'utf8');
  assert.match(livePrep, /import CelebrityAdEligibilityPanel from '@\/components\/family\/CelebrityAdEligibilityPanel'/);
  assert.match(livePrep, /<CelebrityAdEligibilityPanel compact\s*\/>/);
  assert.match(livePrep, /showCelebrityProgram/);
  assert.match(livePrep, /live-prep-celebrity-toggle/);
  assert.match(livePrep, /live-prep-delegate-agency/);
  assert.match(livePrep, /to="\/ads\?tab=delegations"/);
  assert.match(livePrep, /en:'Earnings & Store'/);

  const css = fs.readFileSync(path.join(ROOT, 'src/components/broadcast/invisible-studio.css'), 'utf8');
  assert.match(css, /\.studio-setup-chips\{[^}]*flex-wrap:wrap/);
  assert.match(css, /button\[data-prep-studio="earnings"\]/);
  const exclMatches = css.match(/\.live-prep-celebrity-wrap \*/g) || [];
  assert.equal(exclMatches.length, 3, 'invisible-studio.css must exclude .live-prep-celebrity-wrap * in all 3 generic sheet button overrides');
});

test('executive all-presentations hub (/decks/:hubToken): RLS isolation, OG preview, 21 locales & portal surfacing', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101100000_executive_presentation_hub_link.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(mig), 'Migration 20270101100000 must be English-only');
  assert.ok(mig.includes("'executive-hub'"));
  assert.ok(mig.includes("slug <> 'executive-hub'"));
  assert.ok(mig.includes('get_partner_presentation_hub_by_token'));
  assert.ok(mig.includes("'hub_link'"));
  assert.ok(mig.includes("WHEN v_row.slug = 'executive-hub' THEN 'decks/' ELSE 'deck/'"));

  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.ok(
    vercelCfg.routes.some(
      (r) => r.src === '/decks/([a-fA-F0-9]{16,64})/?' && r.dest === '/api/social-preview?hubToken=$1'
    ),
    'vercel.json must route /decks/<token> to /api/social-preview?hubToken=$1'
  );

  const socialSrv = fs.readFileSync(path.join(ROOT, 'server/socialPreview.mjs'), 'utf8');
  assert.match(socialSrv, /export function hubTokenFromRequest/);
  assert.match(socialSrv, /export async function resolveHubPreview/);
  assert.match(socialSrv, /get_partner_presentation_hub_by_token/);

  const socialApi = fs.readFileSync(path.join(ROOT, 'api/social-preview.mjs'), 'utf8');
  assert.match(socialApi, /hubTokenFromRequest/);
  assert.match(socialApi, /resolveHubPreview/);

  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(appJsx, /path="\/decks\/:hubToken"/);
  assert.match(appJsx, /location\.pathname\.startsWith\('\/decks\/'\)/);

  const avatarGate = fs.readFileSync(path.join(ROOT, 'src/components/auth/MandatoryAvatarGate.jsx'), 'utf8');
  assert.match(avatarGate, /'\/decks'/);

  assert.equal(
    internalSharePath('https://getfamo.com/decks/0123456789abcdef0123456789abcdef?lang=ar', 'https://getfamo.com'),
    '/decks/0123456789abcdef0123456789abcdef?lang=ar'
  );
  assert.equal(
    internalSharePath('https://www.getfamo.com/decks/0123456789abcdef0123456789abcdef', 'https://getfamo.com'),
    '/decks/0123456789abcdef0123456789abcdef'
  );

  const hubPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerPresentationsHubPage.jsx'), 'utf8');
  assert.match(hubPage, /useParams\(\)/);
  assert.match(hubPage, /getPartnerPresentationHubByToken/);
  assert.match(hubPage, /data-testid="executive-hub-share-card"/);
  assert.match(hubPage, /buildPresentationDeckUrl\(accessToken, activeLang\)/);
  assert.match(hubPage, /buildPresentationHubUrl/);

  const presPage = fs.readFileSync(path.join(ROOT, 'src/pages/PartnerPresentationPage.jsx'), 'utf8');
  assert.match(presPage, /searchParams\.get\('hub'\)/);
  assert.match(presPage, /\/decks\/\$\{hubToken\}\?lang=\$\{activeLang\}/);
  assert.match(presPage, /isAdmin \|\| hubToken/);
  assert.ok(!presPage.includes('buildPresentationDeckUrl(resolvedToken, activeLang, hubToken)'));

  const adminPanel = fs.readFileSync(path.join(ROOT, 'src/components/admin/AdminPartnerOffersPanel.jsx'), 'utf8');
  assert.match(adminPanel, /admin-executive-hub-banner/);
  assert.match(adminPanel, /buildPresentationHubUrl/);

  const divTab = fs.readFileSync(path.join(ROOT, 'src/components/partner/DivisionRecruitPartnersTab.jsx'), 'utf8');
  assert.match(divTab, /division-executive-hub-banner/);
  assert.match(divTab, /buildPresentationHubUrl/);

  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 21);
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(parsed.partnerPresentations?.ui?.executiveHubTitle, `${file} missing executiveHubTitle`);
    assert.ok(parsed.partnerPresentations?.ui?.copyHubLink, `${file} missing copyHubLink`);
  }
});

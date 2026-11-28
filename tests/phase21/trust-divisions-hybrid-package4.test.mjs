import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const MIGRATION_PATH = 'supabase/migrations/20261128020000_phase21_trust_divisions_hybrid_package4.sql';

const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const UI_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

const PHASE21_ALL_JS_FILES = [
  'src/App.jsx',
  'src/components/AgencyMembersSection.jsx',
  'src/components/AgencySection.jsx',
  'src/components/AgentDashboard.jsx',
  'src/components/CoinPacksSection.jsx',
  'src/components/admin/AdminDualTrackPanel.jsx',
  'src/components/admin/AdminRegionalDivisionsPanel.jsx',
  'src/components/agency/WithdrawalModal.jsx',
  'src/components/family/AdAgencyStudioPanel.jsx',
  'src/components/family/CreateFamilyRequestModal.jsx',
  'src/components/family/CreatorSponsorshipsPanel.jsx',
  'src/components/family/FamilyFinance.jsx',
  'src/components/family/FamilyHeadquarters.jsx',
  'src/components/family/FamilyManagement.jsx',
  'src/components/home/HomeDiscovery.jsx',
  'src/components/recharge/RechargeEscrowAgentsPanel.jsx',
  'src/components/recharge/RechargeEscrowModal.jsx',
  'src/components/rooms/VoiceRoomPromoMissionPill.jsx',
  'src/features/crush/CrushBrowseResults.jsx',
  'src/features/crush/CrushDiscoverDeck.jsx',
  'src/features/crush/CrushMatchesAndChat.jsx',
  'src/features/crush/CrushMyCardSettings.jsx',
  'src/lib/crushApi.js',
  'src/lib/currentFamily.js',
  'src/lib/dualTrackAgency.js',
  'src/lib/rechargeEscrowService.js',
  'src/lib/regionalDivisionService.js',
  'src/pages/AdsCenterPage.jsx',
  'src/pages/FamoCrushPage.jsx',
  'src/pages/GlobalSearchPage.jsx',
  'src/pages/LiveRoomPage.jsx',
  'src/pages/PlansPage.jsx',
  'src/pages/ProfilePage.jsx',
  'src/pages/RechargeAgentPanel.jsx',
  'src/pages/WalletPage.jsx',
  'src/pages/admin/AdminAgencies.jsx',
  'src/pages/admin/AdminWithdrawals.jsx',
  'src/pages/partner/RegionalDivisionPortal.jsx',
];

const PHASE21_EMOJI_FREE_FILES = [
  'src/App.jsx',
  'src/components/AgencyMembersSection.jsx',
  'src/components/AgencySection.jsx',
  'src/components/AgentDashboard.jsx',
  'src/components/CoinPacksSection.jsx',
  'src/components/admin/AdminDualTrackPanel.jsx',
  'src/components/admin/AdminRegionalDivisionsPanel.jsx',
  'src/components/family/AdAgencyStudioPanel.jsx',
  'src/components/family/CreateFamilyRequestModal.jsx',
  'src/components/family/CreatorSponsorshipsPanel.jsx',
  'src/components/family/FamilyFinance.jsx',
  'src/components/family/FamilyHeadquarters.jsx',
  'src/components/family/FamilyManagement.jsx',
  'src/components/home/HomeDiscovery.jsx',
  'src/components/recharge/RechargeEscrowAgentsPanel.jsx',
  'src/components/recharge/RechargeEscrowModal.jsx',
  'src/components/rooms/VoiceRoomPromoMissionPill.jsx',
  'src/features/crush/CrushBrowseResults.jsx',
  'src/features/crush/CrushDiscoverDeck.jsx',
  'src/features/crush/CrushMyCardSettings.jsx',
  'src/lib/crushApi.js',
  'src/lib/currentFamily.js',
  'src/lib/dualTrackAgency.js',
  'src/lib/rechargeEscrowService.js',
  'src/lib/regionalDivisionService.js',
  'src/pages/AdsCenterPage.jsx',
  'src/pages/FamoCrushPage.jsx',
  'src/pages/GlobalSearchPage.jsx',
  'src/pages/PlansPage.jsx',
  'src/pages/RechargeAgentPanel.jsx',
  'src/pages/WalletPage.jsx',
  'src/pages/partner/RegionalDivisionPortal.jsx',
];

function read(relPath) {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

function readJson(relPath) {
  return JSON.parse(read(relPath));
}

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenKeys(v, key, out);
    } else {
      out[key] = v;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const matches = String(str).match(/\{\{[a-zA-Z0-9_]+\}\}/g) || [];
  return [...new Set(matches)].sort();
}

function extractSqlFunctionBody(sql, fnName) {
  const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRe = new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+${escaped}\\s*\\(`, 'i');
  const match = startRe.exec(sql);
  assert.ok(match, `Expected SQL function "${fnName}" in migration`);
  const tail = sql.slice(match.index);
  const endMatch = /\n(?:\$function\$|\$\$);\s*(?:\r?\n|$)/.exec(tail);
  assert.ok(endMatch, `Expected closing delimiter for SQL function "${fnName}"`);
  return tail.slice(0, endMatch.index + endMatch[0].length);
}

const bundleCache = new Map();

async function bundleService(relPath) {
  if (bundleCache.has(relPath)) return bundleCache.get(relPath);
  const entry = path.resolve(ROOT, relPath);
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    define: {
      'import.meta.env': JSON.stringify({ VITE_SUPABASE_URL: 'https://stub.supabase.co' }),
    },
    plugins: [
      {
        name: 'phase21-node-test-stubs',
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/(supabaseClient|supabase|customSupabaseClient)$/ }, () => ({
            path: 'supabase-stub',
            namespace: 'p21-stub',
          }));
          b.onResolve({ filter: /^@\/i18n$/ }, () => ({
            path: 'i18n-stub',
            namespace: 'p21-stub',
          }));
          b.onResolve({ filter: /^@\// }, (args) => ({
            path: path.resolve(ROOT, 'src', args.path.slice(2)),
          }));
          b.onLoad({ filter: /^supabase-stub$/, namespace: 'p21-stub' }, () => ({
            contents: `
              export const supabase = {
                rpc: async () => ({ data: null, error: null }),
                from: () => ({
                  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
                }),
                storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
              };
            `,
            loader: 'js',
          }));
          b.onLoad({ filter: /^i18n-stub$/, namespace: 'p21-stub' }, () => ({
            contents: `export default { t: (k, o) => (typeof o === 'string' ? o : o?.defaultValue || k) };`,
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = result.outputFiles[0].text;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  bundleCache.set(relPath, mod);
  return mod;
}

const migrationSql = read(MIGRATION_PATH);

describe('Pillar 1: Privacy-Safe Recharge Agent Cap Preview', () => {
  test('computeSafeOrderCapPreview masks exact balances and snaps safely', async () => {
    const svc = await bundleService('src/lib/rechargeEscrowService.js');
    assert.deepEqual(
      svc.SAFE_ORDER_CAP_TIERS,
      [250000, 100000, 50000, 25000, 10000, 5000, 2000, 1000],
    );
    assert.equal(svc.ESCROW_COINS_PER_USD, 1000);
    assert.equal(svc.ESCROW_HOLD_MINUTES, 20);
    assert.equal(svc.ESCROW_MIN_COINS, 1000);

    // Out-of-stock below 1,000 Coins
    assert.equal(svc.computeSafeOrderCapPreview(0), 0);
    assert.equal(svc.computeSafeOrderCapPreview(999), 0);
    assert.equal(svc.computeSafeOrderCapPreview(-50), 0);

    // Never leaks exact balance; drops down to largest safe stepped tier
    assert.equal(svc.computeSafeOrderCapPreview(1000), 1000);
    assert.equal(svc.computeSafeOrderCapPreview(2500), 2000);
    assert.equal(svc.computeSafeOrderCapPreview(17450), 10000);
    assert.equal(svc.computeSafeOrderCapPreview(42000, 25000), 25000);
    assert.equal(svc.computeSafeOrderCapPreview(42000, 50000), 25000);
    assert.equal(svc.computeSafeOrderCapPreview(500000), 250000);
    assert.equal(svc.computeSafeOrderCapPreview(500000, 400000), 250000);
  });

  test('SQL compute_safe_recharge_order_cap & public agent listing never leak raw Coin balance', () => {
    const safeCapBody = extractSqlFunctionBody(migrationSql, 'famo_private.compute_safe_recharge_order_cap');
    assert.match(safeCapBody, /1000/);
    assert.match(safeCapBody, /250000/);

    const listBody = extractSqlFunctionBody(migrationSql, 'public.list_public_recharge_agents');
    assert.match(listBody, /compute_safe_recharge_order_cap/);
    assert.match(listBody, /AS\s+max_order_coins/i);
    assert.doesNotMatch(listBody, /AS\s+available_coins\b/i);
  });
});

describe('Pillar 2: Escrow Hold Timer & Mobile Push Alert Behavior', () => {
  test('triggerAgentMobileNotification and countdown helpers handle headless & granted states', async () => {
    const svc = await bundleService('src/lib/rechargeEscrowService.js');

    // Headless environment safety (globalThis.window / Notification undefined)
    assert.equal(svc.triggerAgentMobileNotification('Test', 'Body', true), false);
    assert.equal(svc.triggerAgentMobileNotification('Test', 'Body', false), false);

    // Mocked window.Notification permission='granted' and permission='denied'
    const originalWindow = globalThis.window;
    const calls = [];
    class MockNotification {
      static permission = 'granted';

      constructor(title, opts) {
        calls.push({ title, opts });
      }
    }
    globalThis.window = { Notification: MockNotification };
    try {
      assert.equal(svc.triggerAgentMobileNotification('Disabled Alert', 'Body', false), false);
      assert.equal(calls.length, 0);

      assert.equal(svc.triggerAgentMobileNotification('New Escrow #AB12', '20-min lock', true), true);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].title, 'New Escrow #AB12');
      assert.equal(calls[0].opts.body, '20-min lock');

      MockNotification.permission = 'denied';
      assert.equal(svc.triggerAgentMobileNotification('Blocked Alert', 'Body', true), false);
      assert.equal(calls.length, 1);
    } finally {
      if (originalWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = originalWindow;
      }
    }

    assert.equal(svc.formatEscrowCountdown(0), '00:00');
    assert.equal(svc.formatEscrowCountdown(-12), '00:00');
    assert.equal(svc.formatEscrowCountdown(65), '01:05');
    assert.equal(svc.formatEscrowCountdown(1200), '20:00');
    assert.equal(svc.getSecondsUntil(new Date(Date.now() - 5000).toISOString()), 0);
    assert.ok(svc.getSecondsUntil(new Date(Date.now() + 90000).toISOString()) >= 85);
  });

  test('SQL recharge_agent_set_availability & buyer_create_recharge_escrow_order enforce push flag & 20-min hold', () => {
    for (const status of [
      'held', 'payment_submitted', 'released', 'cancelled',
      'expired', 'disputed', 'resolved_buyer', 'resolved_agent',
    ]) {
      assert.ok(migrationSql.includes(`'${status}'`), `Missing escrow order status '${status}'`);
    }

    const availBody = extractSqlFunctionBody(migrationSql, 'public.recharge_agent_set_availability');
    assert.match(availBody, /push_alerts_enabled\s*=\s*\(\s*v_status\s*=\s*'active_now'\s*\)/i);

    const createBody = extractSqlFunctionBody(migrationSql, 'public.buyer_create_recharge_escrow_order');
    assert.match(createBody, /interval\s+'20 minutes'/i);

    const adminWithdrawals = read('src/pages/admin/AdminWithdrawals.jsx');
    assert.match(adminWithdrawals, /ESCROW_FILTERS/);
    assert.match(adminWithdrawals, /adminListRechargeEscrowOrders|admin_list_recharge_escrow_orders/);
  });
});

describe('Pillar 3: Independent Member Withdrawals & Leader-Only Commission', () => {
  test('SQL retires agent custody for family members while preserving leader commission', () => {
    const setMethodBody = extractSqlFunctionBody(migrationSql, 'public.set_my_family_withdrawal_method');
    assert.match(setMethodBody, /'agent'/);
    assert.match(setMethodBody, /family_leader_withdrawal_retired/);

    const quoteBody = extractSqlFunctionBody(migrationSql, 'famo_withdrawal_pricing.source_quote');
    assert.match(quoteBody, /'delegated_members_gems'\s*,\s*0/i);
    assert.match(quoteBody, /'delegated_members'\s*,\s*'\[\]'::jsonb/i);
    assert.match(quoteBody, /0\.0005/);
  });

  test('AgencyMembersSection & WithdrawalModal enforce direct/recharge_agent and leader-only breakdown', () => {
    const membersSection = read('src/components/AgencyMembersSection.jsx');
    assert.match(membersSection, /'direct'/);
    assert.match(membersSection, /'recharge_agent'/);
    assert.match(membersSection, /phase21\.withdrawals\.independent_notice/);
    assert.doesNotMatch(membersSection, /value\s*===\s*'agent'|setMethod\(['"]agent['"]\)/);

    const withdrawalModal = read('src/components/agency/WithdrawalModal.jsx');
    assert.match(withdrawalModal, /phase21\.withdrawals\.leader_breakdown_title/);
    assert.match(withdrawalModal, /delegated_members/);
  });
});

describe('Pillar 4: Regional Division Commission Math & Portal Isolation', () => {
  test('computeDivisionCommissionPreview computes exact floored rates and clamps bounds', async () => {
    const svc = await bundleService('src/lib/regionalDivisionService.js');

    assert.equal(svc.computeDivisionCommissionPreview(100000, 3), 3000);
    assert.equal(svc.computeDivisionCommissionPreview(100000, 1.5), 1500);
    assert.equal(svc.computeDivisionCommissionPreview(33, 3), 0);
    assert.equal(svc.computeDivisionCommissionPreview(1000, -5), 0);
    assert.equal(svc.computeDivisionCommissionPreview(1000, 99), 150);
    assert.equal(svc.computeDivisionCommissionPreview(-5000, 3), 0);
    assert.equal(svc.computeDivisionCommissionPreview('invalid', 3), 0);
  });

  test('/partner/division portal is isolated from /admin routes and admin division RPCs', () => {
    const appSrc = read('src/App.jsx');
    assert.match(appSrc, /path="\/partner\/division"/);
    assert.match(appSrc, /<RegionalDivisionPortal\s*\/>/);

    const portalSrc = read('src/pages/partner/RegionalDivisionPortal.jsx');
    assert.match(portalSrc, /getMyRegionalDivisionPortal/);
    assert.doesNotMatch(portalSrc, /\/admin|adminListRegionalDivisions|adminUpsertRegionalDivision|adminReverseDivisionEarning/);

    const creditBody = extractSqlFunctionBody(migrationSql, 'famo_private.credit_regional_division_commission');
    assert.match(creditBody, /regional_divisions/);
    const portalBody = extractSqlFunctionBody(migrationSql, 'public.get_my_regional_division_portal');
    assert.match(portalBody, /regional_division_staff|director_profile_id/i);
  });
});

describe('Pillar 5: Hybrid Agency Helpers & Variable-Price Influencer Sponsorships', () => {
  test('track helpers and computeSponsorshipBreakdown uphold 15% fee & conservation invariant', async () => {
    const dual = await bundleService('src/lib/dualTrackAgency.js');

    assert.equal(dual.AGENCY_TRACKS.CREATOR_MANAGEMENT, 'creator_management');
    assert.equal(dual.AGENCY_TRACKS.AD_AGENCY, 'ad_agency');
    assert.equal(dual.AGENCY_TRACKS.HYBRID, 'hybrid');

    assert.equal(dual.normalizeAgencyTrack('HYBRID'), 'hybrid');
    assert.equal(dual.normalizeAgencyTrack('ad_agency'), 'ad_agency');
    assert.equal(dual.normalizeAgencyTrack('creator_management'), 'creator_management');

    assert.equal(dual.hasCreatorTrack('creator_management'), true);
    assert.equal(dual.hasCreatorTrack('hybrid'), true);
    assert.equal(dual.hasCreatorTrack('ad_agency'), false);

    assert.equal(dual.hasAdAgencyTrack('ad_agency'), true);
    assert.equal(dual.hasAdAgencyTrack('hybrid'), true);
    assert.equal(dual.hasAdAgencyTrack('creator_management'), false);

    for (const budget of [5000, 10000, 12345, 100000]) {
      for (const split of [0, 10, 25, 50]) {
        const res = dual.computeSponsorshipBreakdown(budget, 15, split);
        assert.equal(res.budgetCoins, budget);
        assert.equal(res.platformFeePct, 15);
        assert.equal(
          res.platformFeeCoins + res.agencyCoins + res.creatorCoins,
          budget,
          `Conservation violated for budget=${budget}, split=${split}`,
        );
        if (split === 0) assert.equal(res.agencyCoins, 0);
        if (split === 50) assert.ok(res.agencyCoins <= Math.floor(res.netPool * 0.5));
      }
    }

    // Clamp agency split above 50%
    const clamped = dual.computeSponsorshipBreakdown(10000, 15, 80);
    assert.equal(clamped.agencySplitPct, 50);
    assert.equal(clamped.platformFeeCoins + clamped.agencyCoins + clamped.creatorCoins, 10000);
  });

  test('CreatorSponsorshipsPanel & SQL enforce variable pricing and explicit creator consent', () => {
    const panelSrc = read('src/components/family/CreatorSponsorshipsPanel.jsx');
    assert.match(panelSrc, /computeSponsorshipBreakdown/);
    assert.match(panelSrc, /phase21\.sponsorships\.honorRankPricingHint/);
    assert.match(panelSrc, /phase21\.sponsorships\.consentPrompt/);
    assert.match(panelSrc, /phase21\.sponsorships\.acceptTermsBtn/);
    assert.match(panelSrc, /handleCreatorRespond\(b\.id,\s*'accept'\)/);
    assert.match(panelSrc, /handleCreatorRespond\(b\.id,\s*'decline'\)/);

    assert.match(migrationSql, /'creator_management'\s*,\s*'ad_agency'\s*,\s*'hybrid'/);
    assert.match(migrationSql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.creator_sponsorship_briefs/i);
  });
});

describe('Pillar 6: Voice-Room Promo Missions Upfront Budget & Safe Room Placement', () => {
  test('SQL & AdsCenterPage enforce zero-inflation (reward + hostBonus) * maxClaims budget', () => {
    const createMissionBody = extractSqlFunctionBody(migrationSql, 'public.advertiser_create_voice_room_mission');
    assert.match(createMissionBody, /v_budget\s*:=\s*\(v_reward\s*\+\s*v_host\)\s*\*\s*v_max/);
    assert.match(createMissionBody, /coins\s*=\s*coins\s*-\s*v_budget/);

    const adsSrc = read('src/pages/AdsCenterPage.jsx');
    assert.match(adsSrc, /missionBudgetCoins\s*=\s*\(missionRewardNum\s*\+\s*missionHostNum\)\s*\*\s*missionMaxNum/);
  });

  test('VoiceRoomPromoMissionPill enforces 30s watch & mounts clear of room-side-actions and room-gift-repeat-pill', () => {
    const pillSrc = read('src/components/rooms/VoiceRoomPromoMissionPill.jsx');
    assert.match(pillSrc, /MIN_WATCH_SECONDS\s*=\s*30/);
    assert.match(pillSrc, /phase21\.missions\.sponsoredBadge/);
    assert.match(pillSrc, /listActiveVoiceRoomMissions/);
    assert.match(pillSrc, /claimVoiceRoomPromoMission/);

    const liveRoomSrc = read('src/pages/LiveRoomPage.jsx');
    assert.match(liveRoomSrc, /<VoiceRoomPromoMissionPill/);
    assert.match(liveRoomSrc, /shrink-0 px-2 sm:px-3 pt-1\.5 flex items-center justify-start z-20 empty:hidden/);
    assert.match(liveRoomSrc, /data-testid="room-side-actions"/);
    assert.doesNotMatch(liveRoomSrc, /data-testid="room-side-actions"[\s\S]{0,600}<VoiceRoomPromoMissionPill/);

    const roomChatSrc = read('src/components/room/RoomChat.jsx');
    assert.match(roomChatSrc, /data-testid="room-gift-repeat-pill"/);
    assert.doesNotMatch(roomChatSrc, /VoiceRoomPromoMissionPill/);
  });
});

describe('Pillar 7: FAMO-000008 & FAMO-000009 Feature Completeness', () => {
  test('GlobalSearchPage & HomeDiscovery /search integration', () => {
    const appSrc = read('src/App.jsx');
    assert.match(appSrc, /<Route path="\/search" element=\{<GlobalSearchPage \/>\} \/>/);

    const homeSrc = read('src/components/home/HomeDiscovery.jsx');
    assert.match(homeSrc, /\/search/);
    assert.match(homeSrc, /phase21\.search\.view_full_page/);

    const searchSrc = read('src/pages/GlobalSearchPage.jsx');
    assert.match(searchSrc, /phase21\.search\.page_title/);
  });

  test('Famo Crush Browse 4th tab, zero-stall Deck, Privacy card, Two-step Main Profile Share & PlansPage 3 tabs', async () => {
    const crushPage = read('src/pages/FamoCrushPage.jsx');
    assert.match(crushPage, /VALID_TABS\s*=\s*new Set\(\['discover',\s*'browse',\s*'matches',\s*'card'\]\)/);
    assert.match(crushPage, /grid-cols-4/);
    assert.match(crushPage, /<CrushBrowseResults/);

    const deckSrc = read('src/features/crush/CrushDiscoverDeck.jsx');
    assert.match(deckSrc, /recycledPassed/);
    assert.match(deckSrc, /res\?\.recycled_passed/);
    assert.match(deckSrc, /prefetchMoreCards/);
    assert.match(deckSrc, /exclude_ids:\s*excludeIds/);

    const cardSettingsSrc = read('src/features/crush/CrushMyCardSettings.jsx');
    assert.match(cardSettingsSrc, /phase21\.crush\.settings\.privacy_status_title/);
    assert.match(cardSettingsSrc, /phase21\.crush\.settings\.isolated_deck_title/);
    assert.match(cardSettingsSrc, /phase21\.crush\.settings\.extra_locked_label/);
    assert.match(cardSettingsSrc, /phase21\.crush\.settings\.extra_visible_label/);

    const crushApi = await bundleService('src/lib/crushApi.js');
    assert.equal(crushApi.parseCrushProfileShareBody('plain chat message'), null);
    assert.equal(crushApi.parseCrushProfileShareBody('{bad json'), null);
    assert.equal(crushApi.parseCrushProfileShareBody(JSON.stringify({ name: 'NoId' })), null);
    assert.deepEqual(
      crushApi.parseCrushProfileShareBody(
        JSON.stringify({
          profile_id: 10042,
          name: 'Nora',
          avatar_url: 'https://cdn.example.com/a.jpg',
          verified: true,
        }),
      ),
      {
        profile_id: 10042,
        name: 'Nora',
        avatar_url: 'https://cdn.example.com/a.jpg',
        verified: true,
      },
    );

    const chatSrc = read('src/features/crush/CrushMatchesAndChat.jsx');
    assert.match(chatSrc, /phase21\.crush\.chat\.share_modal_step_badge/);
    assert.match(chatSrc, /shareCrushMainProfile/);
    assert.match(chatSrc, /parseCrushProfileShareBody/);

    const plansSrc = read('src/pages/PlansPage.jsx');
    assert.match(plansSrc, /VALID_TABS\s*=\s*new Set\(\['subscriptions',\s*'coins',\s*'agents'\]\)/);
    assert.match(plansSrc, /onOpenAgentsTab=\{\(\)\s*=>\s*handleTabChange\('agents'\)\}/);
    assert.match(plansSrc, /<RechargeEscrowAgentsPanel/);

    const coinPacksSrc = read('src/components/CoinPacksSection.jsx');
    assert.match(coinPacksSrc, /onOpenAgentsTab/);
    assert.match(coinPacksSrc, /phase21\.coins\.open_agents_tab_btn/);
  });
});

describe('Pillar 8: Automated 21-Locale Parity, Pure Arabic & Zero UI Emojis', () => {
  test('All 21 locale JSON files share exact 100% key and {{placeholder}} parity', () => {
    const localeDir = path.resolve(ROOT, 'src/locales');
    const files = fs.readdirSync(localeDir).filter((f) => f.endsWith('.json')).sort();
    assert.deepEqual(
      files,
      ALL_LOCALES.map((loc) => `${loc}.json`),
    );

    const enFlat = flattenKeys(readJson('src/locales/en.json'));
    const enKeys = Object.keys(enFlat).sort();
    const enPhase21Keys = enKeys.filter((k) => k.startsWith('phase21.'));
    assert.ok(enPhase21Keys.length >= 600, `Expected >=600 phase21 keys, got ${enPhase21Keys.length}`);

    for (const loc of ALL_LOCALES) {
      const flat = flattenKeys(readJson(`src/locales/${loc}.json`));
      const keys = Object.keys(flat).sort();
      assert.equal(keys.length, enKeys.length, `Total key count mismatch in ${loc}.json`);
      assert.deepEqual(keys, enKeys, `Key mismatch in ${loc}.json`);

      for (const k of enKeys) {
        const val = flat[k];
        assert.equal(typeof val, 'string', `Expected string at ${loc}.${k}`);
        assert.ok(val.trim().length > 0, `Empty translation at ${loc}.${k}`);
        assert.deepEqual(
          extractPlaceholders(val),
          extractPlaceholders(enFlat[k]),
          `Placeholder mismatch in ${loc}.json for ${k}`,
        );
      }
    }

    // Verify every static t('...') key in all 38 Phase 21 JS/JSX files exists across all 21 locales
    for (const relPath of PHASE21_ALL_JS_FILES) {
      const src = read(relPath);
      for (const match of src.matchAll(/\bt\(\s*(['"])([a-zA-Z0-9_.-]+)\1/g)) {
        const key = match[2];
        assert.ok(key in enFlat, `Unresolved t('${key}') in ${relPath}`);
      }
    }
  });

  test('ar.json phase21.* uses pure Modern Standard Arabic with zero Latin letters outside placeholders', () => {
    const arFlat = flattenKeys(readJson('src/locales/ar.json'));
    const p21Entries = Object.entries(arFlat).filter(([k]) => k.startsWith('phase21.'));
    assert.ok(p21Entries.length >= 600);

    for (const [key, val] of p21Entries) {
      const withoutPlaceholders = String(val).replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '');
      assert.equal(
        /[A-Za-z]/.test(withoutPlaceholders),
        false,
        `Unexpected Latin text in ar.json at ${key}: "${val}"`,
      );
    }
  });

  test('Phase 21 new & clean JSX/JS files contain zero raw Unicode UI emojis', () => {
    for (const relPath of PHASE21_EMOJI_FREE_FILES) {
      const src = read(relPath);
      const match = src.match(UI_EMOJI_RE);
      assert.equal(
        match,
        null,
        `Unexpected Unicode UI emoji ${match ? match[0] : ''} found in ${relPath}`,
      );
    }
  });
});

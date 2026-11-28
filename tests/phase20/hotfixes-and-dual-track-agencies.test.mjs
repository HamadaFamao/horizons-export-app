import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, 'src');
const LOCALES_DIR = path.join(SRC_DIR, 'locales');

const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi',
  'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const NEW_JSX_COMPONENTS = [
  'src/components/family/AgencyReferralPanel.jsx',
  'src/components/family/AdAgencyStudioPanel.jsx',
  'src/components/business/DelegationInviteModal.jsx',
  'src/components/business/ClientDelegationsPanel.jsx',
  'src/components/admin/AdminDualTrackPanel.jsx',
];

const PHASE20_SOURCE_FILES = [
  ...NEW_JSX_COMPONENTS,
  'src/components/family/FamilyHeadquarters.jsx',
  'src/components/family/FamilyManagement.jsx',
  'src/components/family/CreateFamilyRequestModal.jsx',
  'src/components/AgencySection.jsx',
  'src/pages/AdsCenterPage.jsx',
  'src/pages/BusinessPagesHub.jsx',
  'src/pages/admin/AdminAgencies.jsx',
  'src/pages/admin/AdminPhase6Hub.jsx',
  'src/lib/dualTrackAgency.js',
  'src/lib/phase6Service.js',
  'src/lib/currentFamily.js',
  'src/lib/familyHeadquarters.js',
  'src/App.jsx',
];

const UI_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]/gu;

function readSrc(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [key, val] of Object.entries(obj || {})) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      flattenKeys(val, next, out);
    } else {
      out[next] = val;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  return [...String(str).matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
}

function extractSqlFunctionBody(sqlSource, fnHeaderPattern) {
  const match = fnHeaderPattern.exec(sqlSource);
  assert.ok(match, `Could not find SQL function matching ${fnHeaderPattern}`);
  const startToken = '$function$';
  const bodyStart = sqlSource.indexOf(startToken, match.index);
  assert.notEqual(bodyStart, -1, `Could not find opening ${startToken}`);
  const bodyEnd = sqlSource.indexOf(startToken, bodyStart + startToken.length);
  assert.notEqual(bodyEnd, -1, `Could not find closing ${startToken}`);
  return sqlSource.slice(bodyStart + startToken.length, bodyEnd);
}

function extractBraceBlock(source, signaturePattern) {
  const match = signaturePattern.exec(source);
  assert.ok(match, `Could not find block matching ${signaturePattern}`);
  const braceStart = source.indexOf('{', match.index);
  assert.notEqual(braceStart, -1, `Expected opening brace after ${signaturePattern}`);
  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(braceStart, i + 1);
      }
    }
  }
  throw new Error(`Unclosed brace block for ${signaturePattern}`);
}

async function bundleWithSupabaseStub(entryRelPath) {
  const entryPath = path.join(ROOT_DIR, entryRelPath);
  const compiled = await build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: { 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'phase20-test-stubs',
        setup(b) {
          b.onResolve({ filter: /^(?:@\/lib\/supabaseClient|\.\/supabaseClient)$/ }, () => ({
            path: 'supabase-stub',
            namespace: 'p20-supabase-stub',
          }));
          b.onLoad({ filter: /.*/, namespace: 'p20-supabase-stub' }, () => ({
            contents: `
              export const supabase = {
                async rpc(fnName, params) {
                  if (globalThis.__p20TestRpc) {
                    return globalThis.__p20TestRpc(fnName, params);
                  }
                  return { data: { success: true }, error: null };
                },
              };
            `,
            loader: 'js',
          }));
          b.onResolve({ filter: /^@\// }, (args) =>
            b.resolve(`./${args.path.slice(2)}`, {
              resolveDir: SRC_DIR,
              kind: args.kind,
            })
          );
        },
      },
    ],
  });

  return import(
    `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`
  );
}

const dualTrack = await bundleWithSupabaseStub('src/lib/dualTrackAgency.js');

test('Hotfix 1 Contract: PostCard, ReelsFeed & SQL migration enforce strict author/post-owner comment delete without staff bypass', () => {
  const postCard = readSrc('src/components/PostCard.jsx');
  const postCardFnBlock = extractBraceBlock(postCard, /const\s+canDeleteCommentItem\s*=\s*useCallback\(/);
  assert.match(postCardFnBlock, /item\.user_id\s*\|\|\s*item\.author\?\.id/);
  assert.match(postCardFnBlock, /post\?\.user_id\s*\|\|\s*post\?\.author\?\.id/);
  assert.match(postCardFnBlock, /String\(itemUserId\)\s*===\s*String\(currentUserId\)/);
  assert.match(postCardFnBlock, /String\(postOwnerId\)\s*===\s*String\(currentUserId\)/);
  assert.equal(/isStaff|item\.canDelete|c\.canDelete|r\.canDelete/.test(postCard), false);

  const reelsFeed = readSrc('src/components/posts/ReelsFeed.jsx');
  const rootMatch = reelsFeed.match(/const\s+canDeleteRoot\s*=\s*Boolean\(([\s\S]*?)\);/);
  assert.ok(rootMatch, 'ReelsFeed.jsx must define canDeleteRoot');
  assert.match(rootMatch[1], /String\(rootUserId\)\s*===\s*String\(user\.id\)/);
  assert.match(rootMatch[1], /isCommentPostOwner/);

  const replyMatch = reelsFeed.match(/const\s+canDeleteReply\s*=\s*Boolean\(([\s\S]*?)\);/);
  assert.ok(replyMatch, 'ReelsFeed.jsx must define canDeleteReply');
  assert.match(replyMatch[1], /String\(replyUserId\)\s*===\s*String\(user\.id\)/);
  assert.match(replyMatch[1], /isCommentPostOwner/);
  assert.equal(/isStaff|item\.canDelete|c\.canDelete|r\.canDelete/.test(reelsFeed), false);

  const sql = readSrc('supabase/migrations/20261126090000_phase20_hotfixes_and_dual_track_agencies.sql');
  const commentJsonBody = extractSqlFunctionBody(sql, /CREATE OR REPLACE FUNCTION famo_private\.p4_comment_json\(/);
  assert.match(commentJsonBody, /'can_delete',\s*\(c\.user_id = p_viewer OR p_post_owner = p_viewer\)/);
  assert.equal(/\bOR\s+p_staff\b/i.test(commentJsonBody), false, 'p4_comment_json must not allow p_staff bypass');

  const deleteCommentBody = extractSqlFunctionBody(sql, /CREATE OR REPLACE FUNCTION public\.delete_post_comment\(/);
  assert.match(deleteCommentBody, /IF NOT \(v_c\.user_id = v_uid OR v_owner = v_uid\) THEN/);
  assert.equal(/\b(?:OR\s+v_staff|v_staff)\b/i.test(deleteCommentBody), false, 'delete_post_comment must not allow v_staff bypass');
});

test('Hotfix 2 Contract: LiveRoomPage side actions clearance and RoomChat gift repeat pill placement prevent overlap', () => {
  const liveRoom = readSrc('src/pages/LiveRoomPage.jsx');
  const sideActionsMatch = liveRoom.match(/data-testid="room-side-actions"\s+className="([^"]+)"/);
  assert.ok(sideActionsMatch, 'LiveRoomPage.jsx must render data-testid="room-side-actions"');
  assert.ok(
    sideActionsMatch[1].includes('bottom-[calc(env(safe-area-inset-bottom,0px)+8.75rem)]'),
    `Expected room-side-actions bottom clearance class, got: ${sideActionsMatch[1]}`
  );

  const roomChat = readSrc('src/components/room/RoomChat.jsx');
  const pillMatches = [
    ...roomChat.matchAll(/data-testid="room-gift-repeat-pill"\s+className=(?:\{`[\s\S]*?`\}|"[^"]+")/g),
  ];
  assert.equal(pillMatches.length, 2, 'RoomChat.jsx must render exactly 2 room-gift-repeat-pill containers');
  for (const m of pillMatches) {
    assert.match(m[0], /\bend-0\b/, 'room-gift-repeat-pill must align to end-0');
    assert.match(m[0], /\bz-\[45\]/, 'room-gift-repeat-pill must use z-[45]');
    assert.equal(
      /left-1\/2|-translate-x-1\/2/.test(m[0]),
      false,
      `room-gift-repeat-pill must not use centered left-1/2 / -translate-x-1/2: ${m[0]}`
    );
  }
});

test('dualTrackAgency.js: pure helpers & RPC wrapper validation behave accurately', async () => {
  const {
    AGENCY_TRACKS,
    DEFAULT_DUAL_TRACK_CONFIG,
    normalizeAgencyTrack,
    clampRatePct,
    clampWindowDays,
    computeCommissionCoins,
    computePromoCardAvailable,
    buildReferralShareUrl,
    buildDelegationShareUrl,
    adAgencyCreateDelegationInvite,
    getDelegationInvitePreview,
    adminUpdateAgencyTrack,
  } = dualTrack;

  assert.deepEqual(AGENCY_TRACKS, {
    CREATOR_MANAGEMENT: 'creator_management',
    AD_AGENCY: 'ad_agency',
    HYBRID: 'hybrid',
  });

  assert.deepEqual(DEFAULT_DUAL_TRACK_CONFIG, {
    creator_referral_rate_pct: 5,
    creator_referral_window_days: 90,
    ad_agency_commission_pct: 8,
    ad_agency_new_client_referral_rate_pct: 5,
    ad_agency_new_client_window_days: 90,
    promo_card_presets_coins: [5000, 15000, 30000, 50000, 100000],
  });

  assert.equal(normalizeAgencyTrack('ad_agency'), 'ad_agency');
  assert.equal(normalizeAgencyTrack(' AD_AGENCY '), 'ad_agency');
  assert.equal(normalizeAgencyTrack('creator_management'), 'creator_management');
  assert.equal(normalizeAgencyTrack(''), 'creator_management');
  assert.equal(normalizeAgencyTrack(null), 'creator_management');
  assert.equal(normalizeAgencyTrack(undefined), 'creator_management');
  assert.equal(normalizeAgencyTrack('unknown'), 'creator_management');

  assert.equal(clampRatePct(-5), 0);
  assert.equal(clampRatePct(0), 0);
  assert.equal(clampRatePct(8.5), 8.5);
  assert.equal(clampRatePct(25), 15);
  assert.equal(clampRatePct(12, 10), 10);
  assert.equal(clampRatePct('invalid'), 0);
  assert.equal(clampRatePct(undefined), 0);

  assert.equal(clampWindowDays(10), 30);
  assert.equal(clampWindowDays(30), 30);
  assert.equal(clampWindowDays(45.6), 46);
  assert.equal(clampWindowDays(90), 90);
  assert.equal(clampWindowDays(180), 90);
  assert.equal(clampWindowDays('bad'), 90);
  assert.equal(clampWindowDays(undefined), 90);

  assert.equal(computeCommissionCoins(10000, 5), 500);
  assert.equal(computeCommissionCoins(10000, 8), 800);
  assert.equal(computeCommissionCoins(999, 5), 49);
  assert.equal(computeCommissionCoins(-500, 5), 0);
  assert.equal(computeCommissionCoins(10000, 30), 1500);

  assert.equal(
    computePromoCardAvailable({
      total_coins: 50000,
      spent_coins: 12000,
      reserved_coins: 8000,
      refunded_coins: 5000,
    }),
    25000
  );
  assert.equal(
    computePromoCardAvailable({
      total_coins: 1000,
      spent_coins: 900,
      reserved_coins: 500,
      refunded_coins: 0,
    }),
    0
  );
  assert.equal(computePromoCardAvailable(null), 0);
  assert.equal(computePromoCardAvailable({ total_coins: 'not-a-number' }), 0);

  assert.equal(buildReferralShareUrl('https://getfamo.com/', 'FAMO77'), 'https://getfamo.com/?ref=FAMO77');
  assert.equal(buildReferralShareUrl('https://getfamo.com///', 'A B'), 'https://getfamo.com/?ref=A%20B');
  assert.equal(buildReferralShareUrl('https://getfamo.com', '   '), '');

  assert.equal(
    buildDelegationShareUrl('https://getfamo.com/', 'tok-123'),
    'https://getfamo.com/ads?tab=delegations&delegate=tok-123'
  );
  assert.equal(
    buildDelegationShareUrl('https://getfamo.com', 'tok-123', 'REF99'),
    'https://getfamo.com/ads?tab=delegations&delegate=tok-123&ref=REF99'
  );
  assert.equal(buildDelegationShareUrl('https://getfamo.com', ''), '');

  await assert.rejects(
    () => adAgencyCreateDelegationInvite({ clientProfileId: -3 }),
    (err) => err.code === 'invalid_client_profile_id'
  );
  await assert.rejects(
    () => getDelegationInvitePreview('   '),
    (err) => err.code === 'invalid_token'
  );

  let capturedRpc = null;
  globalThis.__p20TestRpc = async (fnName, params) => {
    capturedRpc = { fnName, params };
    return { data: { success: true, agency_type: params.p_agency_type }, error: null };
  };
  try {
    await adminUpdateAgencyTrack({
      agencyId: 'ag-1',
      agencyType: 'AD_AGENCY',
      referralEnabled: false,
      customReferralRatePct: 22,
      customAdCommissionPct: '',
    });
    assert.deepEqual(capturedRpc, {
      fnName: 'admin_update_agency_track',
      params: {
        p_agency_id: 'ag-1',
        p_agency_type: 'ad_agency',
        p_referral_enabled: false,
        p_custom_referral_rate_pct: 15,
        p_custom_ad_commission_pct: null,
      },
    });
  } finally {
    delete globalThis.__p20TestRpc;
  }
});

test('Wiring & Emoji Guard: zero raw Unicode emojis in new JSX components and all dual-track integrations wired cleanly', () => {
  for (const relPath of NEW_JSX_COMPONENTS) {
    const content = readSrc(relPath);
    const matches = content.match(UI_EMOJI_RE);
    assert.equal(
      matches,
      null,
      `${relPath} must contain zero raw Unicode UI emojis, found: ${JSON.stringify(matches)}`
    );
  }

  const adsCenter = readSrc('src/pages/AdsCenterPage.jsx');
  assert.match(adsCenter, /import\s+ClientDelegationsPanel\s+from\s+['"]@\/components\/business\/ClientDelegationsPanel['"]/);
  assert.match(adsCenter, /import\s+DelegationInviteModal\s+from\s+['"]@\/components\/business\/DelegationInviteModal['"]/);
  assert.match(adsCenter, /<ClientDelegationsPanel\b/);
  assert.match(adsCenter, /<DelegationInviteModal\b/);
  assert.match(adsCenter, /s4\.dualTrack\.tabAgenciesAndCards/);
  assert.match(adsCenter, /s4\.dualTrack\.launchedByAgencyViaCard/);
  assert.match(adsCenter, /delegate/);

  const businessHub = readSrc('src/pages/BusinessPagesHub.jsx');
  assert.match(businessHub, /\/ads\?tab=delegations&page=/);
  assert.match(businessHub, /s4\.dualTrack\.delegateToAgencyCta/);

  const adminAgencies = readSrc('src/pages/admin/AdminAgencies.jsx');
  assert.match(adminAgencies, /import\s+AdminDualTrackPanel\s+from\s+['"]@\/components\/admin\/AdminDualTrackPanel['"]/);
  assert.match(adminAgencies, /['"]dual_track['"]/);
  assert.match(adminAgencies, /<AdminDualTrackPanel\b/);
  assert.match(adminAgencies, /p_agency_type/);
  assert.match(adminAgencies, /adminUpdateAgencyTrack/);
  assert.match(adminAgencies, /renderTrackBadge/);

  const adminPhase6 = readSrc('src/pages/admin/AdminPhase6Hub.jsx');
  assert.match(adminPhase6, /camp\.delegated_agency/);
  assert.match(adminPhase6, /camp\.promo_card_code/);
  assert.match(adminPhase6, /camp\.estimated_commission_coins/);
  assert.match(adminPhase6, /camp\.agency_commission_coins/);
  assert.match(adminPhase6, /s4\.dualTrack\.admin\.delegatedCampaignCallout/);

  const createModal = readSrc('src/components/family/CreateFamilyRequestModal.jsx');
  assert.match(createModal, /AGENCY_TRACKS/);
  assert.match(createModal, /agencyType/);
  assert.match(createModal, /s4\.dualTrack\.createModal\.selectTrackLabel/);

  const agencySection = readSrc('src/components/AgencySection.jsx');
  assert.match(agencySection, /normalizeAgencyTrack/);
  assert.match(agencySection, /agency_type/);
  assert.match(agencySection, /trackFilter/);
  assert.match(agencySection, /s4\.dualTrack\.directory\.filterAll/);

  const familyMgmt = readSrc('src/components/family/FamilyManagement.jsx');
  assert.match(familyMgmt, /import\s+AgencyReferralPanel\s+from\s+['"]\.\/AgencyReferralPanel['"]/);
  assert.match(familyMgmt, /import\s+AdAgencyStudioPanel\s+from\s+['"]\.\/AdAgencyStudioPanel['"]/);
  assert.match(familyMgmt, /normalizeAgencyTrack/);
  assert.match(familyMgmt, /<AgencyReferralPanel\b/);
  assert.match(familyMgmt, /<AdAgencyStudioPanel\b/);

  const familyHq = readSrc('src/components/family/FamilyHeadquarters.jsx');
  assert.match(familyHq, /normalizeAgencyTrack/);
  assert.match(familyHq, /s4\.dualTrack\.tracks\.adAgencyTitle/);
  assert.match(familyHq, /s4\.dualTrack\.tracks\.creatorManagementTitle/);
  assert.match(familyHq, /s4\.dualTrack\.hq\.openClientStudio/);
  assert.match(familyHq, /s4\.dualTrack\.hq\.openGrowthHub/);

  const appJsx = readSrc('src/App.jsx');
  assert.match(appJsx, /pending_delegation_token/);
  assert.match(appJsx, /\/ads\?tab=delegations&delegate=/);

  const phase6Svc = readSrc('src/lib/phase6Service.js');
  assert.match(phase6Svc, /p_agency_type/);
});

test('Phase 20 i18n: all 21 locale JSON files share exact key & placeholder parity, cover all s4.dualTrack.* keys, and use pure Arabic', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  const enFlat = flattenKeys(enJson);
  const arFlat = flattenKeys(arJson);
  const enAllKeys = Object.keys(enFlat).sort();

  const referencedDualTrackKeys = new Set();
  const keyLiteralRe = /\b(?:i18n\.)?t\(\s*(['"`])(s4\.dualTrack\.[a-zA-Z0-9_.-]+)\1/g;
  for (const relPath of PHASE20_SOURCE_FILES) {
    const content = readSrc(relPath);
    for (const m of content.matchAll(keyLiteralRe)) {
      referencedDualTrackKeys.add(m[2]);
    }
  }

  assert.ok(
    referencedDualTrackKeys.size >= 380,
    `Expected >= 380 referenced s4.dualTrack keys, found ${referencedDualTrackKeys.size}`
  );

  const enDualTrackFlat = flattenKeys(enJson?.s4?.dualTrack || {}, 's4.dualTrack');
  const enDualTrackKeys = Object.keys(enDualTrackFlat).sort();
  assert.equal(enDualTrackKeys.length, referencedDualTrackKeys.size);

  for (const key of referencedDualTrackKeys) {
    assert.ok(key in enFlat, `Missing ${key} in en.json`);
    assert.ok(key in arFlat, `Missing ${key} in ar.json`);
  }

  for (const lang of ALL_LOCALES) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${lang}.json`), 'utf8'));
    const flat = flattenKeys(parsed);
    const langKeys = Object.keys(flat).sort();
    assert.deepEqual(langKeys, enAllKeys, `${lang}.json key hierarchy must match en.json`);

    const dualTrackFlat = flattenKeys(parsed?.s4?.dualTrack || {}, 's4.dualTrack');
    const dualTrackKeys = Object.keys(dualTrackFlat).sort();
    assert.deepEqual(
      dualTrackKeys,
      enDualTrackKeys,
      `${lang}.json s4.dualTrack keys must match en.json`
    );

    let identicalCount = 0;
    for (const key of enDualTrackKeys) {
      const val = dualTrackFlat[key];
      assert.equal(typeof val, 'string', `${lang}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(val),
        extractPlaceholders(enDualTrackFlat[key]),
        `${lang}.${key} placeholders must match en.json`
      );

      if (val === enDualTrackFlat[key]) {
        identicalCount += 1;
      }

      if (lang === 'ar') {
        assert.notEqual(val, enDualTrackFlat[key], `ar.${key} must not fall back to English`);
        const stripped = val.replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '');
        assert.equal(
          /[A-Za-z]/.test(stripped),
          false,
          `ar.${key} must be pure Arabic without Latin characters: "${val}"`
        );
      }
    }

    if (lang !== 'en' && lang !== 'ar') {
      assert.ok(
        identicalCount < 25,
        `${lang}.json has too many untranslated English values under s4.dualTrack (${identicalCount})`
      );
    }
  }
});

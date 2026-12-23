import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VIP_XP_BONUS_PCT, getVipXpBonusPct, getVipInfo } from '../src/utils/vip.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('VIP XP bonus SQL migration enforces 0..50 cap and upgrades sync_wallet_level_from_xp trigger', () => {
  const sql = readText('supabase/migrations/20261224003000_vip_xp_bonus_and_catalog_spec.sql');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS xp_bonus_pct integer NOT NULL DEFAULT 0/);
  assert.match(sql, /CHECK \(xp_bonus_pct >= 0 AND xp_bonus_pct <= 50\)/);
  assert.match(sql, /WHEN tier_number >= 5 THEN 50/);
  assert.match(sql, /WHEN tier_number = 4 THEN 35/);
  assert.match(sql, /WHEN tier_number = 3 THEN 25/);
  assert.match(sql, /WHEN tier_number = 2 THEN 15/);
  assert.match(sql, /WHEN tier_number = 1 THEN 10/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.vip_xp_bonus_pct\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION famo_private\.sync_wallet_level_from_xp\(/);
  assert.match(sql, /famo\.skip_vip_xp_bonus/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(v_bonus_pct, 0\), 0\), 50\)/);
});

test('vip.js exposes accurate VIP XP bonuses capped at 50%', () => {
  assert.deepEqual(VIP_XP_BONUS_PCT, {
    0: 0,
    1: 10,
    2: 15,
    3: 25,
    4: 35,
    5: 50,
  });
  assert.equal(getVipXpBonusPct(0), 0);
  assert.equal(getVipXpBonusPct(1), 10);
  assert.equal(getVipXpBonusPct(2), 15);
  assert.equal(getVipXpBonusPct(3), 25);
  assert.equal(getVipXpBonusPct(4), 35);
  assert.equal(getVipXpBonusPct(5), 50);
  assert.equal(getVipXpBonusPct(99), 50);

  const future = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
  assert.equal(getVipInfo({ is_vip: true, vip_number: 5, vip_until: future }).xpBonusPct, 50);
  assert.equal(getVipInfo({ is_vip: false, vip_number: 0, vip_until: null }).xpBonusPct, 0);
});

test('PlansPage and AdminPlans display real VIP XP bonuses cleanly', () => {
  const plansPage = readText('src/pages/PlansPage.jsx');
  const adminPlans = readText('src/pages/admin/AdminPlans.jsx');

  assert.match(plansPage, /getVipXpBonusPct/);
  assert.match(plansPage, /data-testid="vip-xp-bonus-pill"/);
  assert.match(plansPage, /xp_bonus_pct: 50/);
  assert.match(plansPage, /data-testid="vip-coin-activate-btn"/);
  const priceBoxStart = plansPage.indexOf('{/* Price Box */}');
  const priceBoxEnd = plansPage.indexOf('isSelfWithActiveVip && (', priceBoxStart);
  assert.ok(priceBoxStart > 0 && priceBoxEnd > priceBoxStart);
  const priceBoxSlice = plansPage.slice(priceBoxStart, priceBoxEnd);
  assert.doesNotMatch(priceBoxSlice, /price_coins/);
  const coinBtnStart = plansPage.indexOf('data-testid="vip-coin-activate-btn"');
  const coinBtnEnd = plansPage.indexOf('</Button>', coinBtnStart);
  assert.ok(coinBtnStart > 0 && coinBtnEnd > coinBtnStart);
  const coinBtnSlice = plansPage.slice(coinBtnStart, coinBtnEnd);
  assert.match(coinBtnSlice, /tier\.row\.price_coins/);
  assert.match(adminPlans, /XP Bonus/);
  assert.match(adminPlans, /getVipXpBonusPct/);
});

test('all 21 locale files have clean updated VIP specs without outdated chat-paywall, +100% XP, or gift-discount claims', () => {
  const localesDir = path.join(ROOT, 'src/locales');
  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(files.length, 21);

  const forbidden = [
    '+100%',
    'discount on gift',
    'خصم 10%',
    'خصم 20%',
    'فتح الدردشة',
    'Open chat with all connections',
    'Unlimited messaging',
    'رسائل غير محدودة',
    'Incognito',
    'الوضع المتخفي',
    '1 free message daily',
    'رسالة مجانية واحدة',
  ];

  for (const file of files) {
    const json = JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'));
    assert.ok(json.phase7?.plans?.perks?.xp_bonus, `${file} missing phase7.plans.perks.xp_bonus`);
    const blob = JSON.stringify({
      tiers: json.s4?.economy?.plans?.tiers,
      perks: json.phase7?.plans?.perks,
    });
    for (const bad of forbidden) {
      assert.equal(blob.includes(bad), false, `${file} still contains outdated VIP text: "${bad}"`);
    }
    assert.ok(blob.includes('+50%'), `${file} must reference the new +50% XP cap`);
  }
});

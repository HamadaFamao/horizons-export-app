import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

let mockLang = 'ar';
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/i18n') {
      return { shortCircuit: true, url: 'famo-test://mock-i18n-boost-gifts' };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'famo-test://mock-i18n-boost-gifts') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `export default {
          get language() { return ${JSON.stringify(mockLang)}; },
          get resolvedLanguage() { return ${JSON.stringify(mockLang)}; },
          t: (k) => k,
        };`,
      };
    }
    return nextLoad(url, context);
  },
});

const { roomGiftErrorMessage } = await import('../src/lib/roomGiftErrors.js');

const migrationSql = fs.readFileSync(
  new URL('../supabase/migrations/20261209060000_pk_boost_guard_bag_exclusive_and_penalty.sql', import.meta.url),
  'utf8'
);
const liveGiftBoxSrc = fs.readFileSync(
  new URL('../src/components/broadcast/LiveGiftBox.jsx', import.meta.url),
  'utf8'
);
const giftPanelSrc = fs.readFileSync(
  new URL('../src/components/room/GiftPanel.jsx', import.meta.url),
  'utf8'
);
const teamPkArenaSrc = fs.readFileSync(
  new URL('../src/components/broadcast/TeamPkArena.jsx', import.meta.url),
  'utf8'
);
const livePkArenaSrc = fs.readFileSync(
  new URL('../src/components/broadcast/LivePkArena.jsx', import.meta.url),
  'utf8'
);

test('migration allows active 2x boost column updates while preserving battle immutability', () => {
  assert.match(migrationSql, /boost_a_until','boost_a_step','boost_b_until','boost_b_step/);
  assert.match(migrationSql, /old\.state='active' and new\.state='active' and old\.result is null and new\.result is null/);
  assert.match(migrationSql, /coalesce\(new\.boost_a_step,0\)>=coalesce\(old\.boost_a_step,0\)/);
  assert.match(migrationSql, /coalesce\(new\.boost_b_step,0\)>=coalesce\(old\.boost_b_step,0\)/);
});

test('migration unlocks Exclusive gifts for all senders while valid, and adds free Bag settlement for Broadcast & PK', () => {
  assert.doesNotMatch(migrationSql, /exclusive_user_id IS DISTINCT FROM p_sender/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION famo_private\.settle_stage_bag_gift/);
  assert.match(migrationSql, /p_use_bag/);
  assert.match(migrationSql, /settle_stage_bag_gift\(recipient/);
  assert.match(migrationSql, /pk_teammate_gift_blocked/);
});

test('LiveGiftBox and GiftPanel allow Bag gifts in Broadcast & PK and show active Exclusive gifts to any user', () => {
  assert.doesNotMatch(liveGiftBoxSrc, /bag_voice_only/);
  assert.match(liveGiftBoxSrc, /p_use_bag:\s*true/);
  assert.doesNotMatch(giftPanelSrc, /String\(g\.exclusive_user_id\)\s*===\s*String\(user\?\.id\)/);
  assert.doesNotMatch(giftPanelSrc, /!!deliveryAdapter\s*&&\s*selectedGift\.is_bag_gift/);
});

test('TeamPkArena and LivePkArena reset dismissed state per round/battle and expose Penalty setup across all rounds', () => {
  assert.match(teamPkArenaSrc, /const renderPenaltySetup=buttonLabel=>/);
  // renderPenaltySetup must be rendered inside BOTH the non-gathering result path AND the gathering result overlay
  const setupCalls = teamPkArenaSrc.match(/renderPenaltySetup\(/g) || [];
  assert.equal(setupCalls.length, 2);
  assert.match(teamPkArenaSrc, /battleId:currentBattleId/);
  assert.match(teamPkArenaSrc, /pkPenalty\?\.battle_id\|\|!currentBattleId\|\|pkPenalty\.battle_id===currentBattleId/);
  assert.match(teamPkArenaSrc, /React\.cloneElement\(gatheringControls,\{extraButton:reopenResultBtn\}\)/);
  assert.match(livePkArenaSrc, /setDismissed\(null\);setPenaltyTitle\(''\)/);
  assert.match(livePkArenaSrc, /shouldShowPkResult\(s\)&&dismissed===s\.id&&!penaltyVisible/);
});

test('roomGiftErrorMessage maps bag errors cleanly without Voice-Room-only wording', () => {
  const tr = (k) => k;
  const reqMsg = roomGiftErrorMessage({ message: 'gift_requires_bag_item' }, tr);
  assert.match(reqMsg, /الحقيبة/);
  assert.doesNotMatch(reqMsg, /الغرف الصوتية فقط/);
  const expMsg = roomGiftErrorMessage({ message: 'bag_gift_expired' }, tr);
  assert.match(expMsg, /انتهت صلاحية/);
});

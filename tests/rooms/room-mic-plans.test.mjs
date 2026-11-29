import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_MIC_COUNT_OPTIONS,
  FREE_MIC_COUNT_OPTIONS,
  ROOM_MIC_PLANS,
  getEffectiveRoomMicPlan,
  normalizeAllowedMicCount,
  roomMicPlanRequest,
  subscribeRoomMicPlan,
} from '../../src/lib/roomMicPlans.js';
import {
  getCachedStageGiftCatalog,
  invalidateStageGiftCatalogCache,
  loadStageGiftCatalog,
} from '../../src/lib/stageGiftCatalog.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('roomMicPlans enforces free 2/4/6 seats, removes 8/10, and prices 9 & 12 monthly/yearly tiers with 25% annual discount', () => {
  assert.deepEqual(FREE_MIC_COUNT_OPTIONS, [2, 4, 6]);
  assert.deepEqual(ALLOWED_MIC_COUNT_OPTIONS, [2, 4, 6, 9, 12]);
  assert.equal(ALLOWED_MIC_COUNT_OPTIONS.includes(8), false);
  assert.equal(ALLOWED_MIC_COUNT_OPTIONS.includes(10), false);

  assert.equal(ROOM_MIC_PLANS[9].monthlyCoins, 20000);
  assert.equal(ROOM_MIC_PLANS[9].yearlyCoins, 180000);
  assert.equal(ROOM_MIC_PLANS[9].yearlyDiscountPct, 25);

  assert.equal(ROOM_MIC_PLANS[12].monthlyCoins, 30000);
  assert.equal(ROOM_MIC_PLANS[12].yearlyCoins, 270000);
  assert.equal(ROOM_MIC_PLANS[12].yearlyDiscountPct, 25);

  assert.equal(normalizeAllowedMicCount(8), 6);
  assert.equal(normalizeAllowedMicCount(10), 6);
  assert.equal(normalizeAllowedMicCount(9), 9);
  assert.equal(normalizeAllowedMicCount(12), 12);
});

test('getEffectiveRoomMicPlan unlocks paid tiers only while unexpired', () => {
  const nowMs = Date.parse('2026-11-29T12:00:00Z');
  const futureIso = '2026-12-29T12:00:00Z';
  const pastIso = '2026-11-28T12:00:00Z';

  const freePlan = getEffectiveRoomMicPlan({ mic_plan_seats: 6, mic_plan_expires_at: null }, nowMs);
  assert.equal(freePlan.isPaidActive, false);
  assert.equal(freePlan.planSeats, 6);
  assert.equal(freePlan.unlockedSeats(6), true);
  assert.equal(freePlan.unlockedSeats(9), false);
  assert.equal(freePlan.unlockedSeats(12), false);

  const plan9 = getEffectiveRoomMicPlan({ mic_plan_seats: 9, mic_plan_expires_at: futureIso }, nowMs);
  assert.equal(plan9.isPaidActive, true);
  assert.equal(plan9.planSeats, 9);
  assert.equal(plan9.unlockedSeats(9), true);
  assert.equal(plan9.unlockedSeats(12), false);

  const plan12 = getEffectiveRoomMicPlan({ mic_plan_seats: 12, mic_plan_expires_at: futureIso }, nowMs);
  assert.equal(plan12.isPaidActive, true);
  assert.equal(plan12.planSeats, 12);
  assert.equal(plan12.unlockedSeats(9), true);
  assert.equal(plan12.unlockedSeats(12), true);

  const expired = getEffectiveRoomMicPlan({ mic_plan_seats: 12, mic_plan_expires_at: pastIso }, nowMs);
  assert.equal(expired.isPaidActive, false);
  assert.equal(expired.planSeats, 6);
  assert.equal(expired.unlockedSeats(9), false);
  assert.equal(expired.unlockedSeats(12), false);
});

test('subscribeRoomMicPlan reuses request_id across retryable errors and confirms on success', async () => {
  const calls = [];
  let attempt = 0;
  const mockClient = {
    async rpc(fnName, params) {
      calls.push({ fnName, params });
      attempt += 1;
      if (attempt === 1) {
        return { data: null, error: new Error('network timeout') };
      }
      return {
        data: {
          success: true,
          replayed: false,
          coins_spent: 180000,
          mic_plan_seats: 9,
          max_mics: 9,
          mic_plan_expires_at: '2027-11-29T12:00:00Z',
        },
        error: null,
      };
    },
  };

  await assert.rejects(
    () =>
      subscribeRoomMicPlan(mockClient, {
        roomId: 'room-1',
        seats: 9,
        billingCycle: 'yearly',
        actorId: 'user-1',
      }),
    /network timeout/
  );

  const res = await subscribeRoomMicPlan(mockClient, {
    roomId: 'room-1',
    seats: 9,
    billingCycle: 'yearly',
    actorId: 'user-1',
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].fnName, 'subscribe_room_mic_plan_secure');
  assert.equal(calls[0].params.p_request_id, calls[1].params.p_request_id);
  assert.equal(res.max_mics, 9);

  const freshReq = await roomMicPlanRequest('user-1', 'room-1', 9, 'yearly');
  assert.notEqual(freshReq.id, calls[0].params.p_request_id);
  freshReq.confirm();
});

test('stageGiftCatalog caches for 60s and deduplicates concurrent reads per client', async () => {
  let queryCount = 0;
  const rows = [{ id: 1, code: 'ROSE', is_room_gift_enabled: true, is_active: true }];
  const client = {
    from(table) {
      assert.equal(table, 'gift_catalog');
      queryCount += 1;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        or() {
          return this;
        },
        async order() {
          await new Promise((r) => setTimeout(r, 15));
          return { data: rows, error: null };
        },
      };
    },
  };

  invalidateStageGiftCatalogCache(client);
  assert.equal(getCachedStageGiftCatalog(client), null);

  const [r1, r2] = await Promise.all([
    loadStageGiftCatalog(client),
    loadStageGiftCatalog(client),
  ]);
  assert.equal(queryCount, 1);
  assert.deepEqual(r1.data, rows);
  assert.deepEqual(r2.data, rows);
  assert.deepEqual(getCachedStageGiftCatalog(client), rows);

  const r3 = await loadStageGiftCatalog(client);
  assert.equal(queryCount, 1);
  assert.deepEqual(r3.data, rows);

  await loadStageGiftCatalog(client, { force: true });
  assert.equal(queryCount, 2);
});

test('source contracts verify seat options, GiftPanel image-first footer preview, HomeLivePreviews lazy load, and lazy en/ar locales', () => {
  const createModal = fs.readFileSync(path.join(ROOT_DIR, 'src/components/CreateRoomModal.jsx'), 'utf8');
  assert.ok(createModal.includes('FREE_MIC_COUNT_OPTIONS'));
  assert.equal(createModal.includes('[2, 4, 6, 8, 10, 12]'), false);

  const roomModals = fs.readFileSync(path.join(ROOT_DIR, 'src/components/room/RoomModals.jsx'), 'utf8');
  assert.ok(roomModals.includes('ALLOWED_MIC_COUNT_OPTIONS'));
  assert.equal(roomModals.includes('[2, 4, 6, 8, 9, 10, 12]'), false);

  const giftPanel = fs.readFileSync(path.join(ROOT_DIR, 'src/components/room/GiftPanel.jsx'), 'utf8');
  assert.ok(giftPanel.includes('url={selectedGift.icon_url || selectedGift.animation_asset_url}'));

  const homeLive = fs.readFileSync(path.join(ROOT_DIR, 'src/components/broadcast/HomeLivePreviews.jsx'), 'utf8');
  assert.ok(homeLive.includes("lazy(() => import('./LivePreviewCard'))"));

  const i18nSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n.js'), 'utf8');
  assert.equal(i18nSrc.includes("import arLocale from './locales/ar.json'"), false);
  assert.equal(i18nSrc.includes("import enLocale from './locales/en.json'"), false);
  assert.ok(i18nSrc.includes("ar: () => import('./locales/ar.json')"));
  assert.ok(i18nSrc.includes("en: () => import('./locales/en.json')"));
});

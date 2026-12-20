import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COIN_DROP_ASSETS,
  MIN_COIN_DROP_AMOUNT,
  formatDropCountdown,
  getCoinDropRemainingSeconds,
  getCoinDropTierMeta,
  isCoinDropActive,
  resolveCoinDropTier,
} from '../src/lib/coinDropUtils.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('resolveCoinDropTier maps the 3 tiers accurately', () => {
  assert.equal(MIN_COIN_DROP_AMOUNT, 1000);
  assert.equal(resolveCoinDropTier(1000), 'chest');
  assert.equal(resolveCoinDropTier(4999), 'chest');
  assert.equal(resolveCoinDropTier(5000), 'plane');
  assert.equal(resolveCoinDropTier(24999), 'plane');
  assert.equal(resolveCoinDropTier(25000), 'eagle');
  assert.equal(resolveCoinDropTier(100000), 'eagle');

  assert.equal(getCoinDropTierMeta('chest', true).assetUrl, COIN_DROP_ASSETS.chest);
  assert.equal(getCoinDropTierMeta('plane', false).assetUrl, COIN_DROP_ASSETS.plane);
  assert.equal(getCoinDropTierMeta('eagle', true).assetUrl, COIN_DROP_ASSETS.eagle);
});

test('isCoinDropActive and countdown helpers handle active/expired/completed drops', () => {
  const now = Date.parse('2026-12-20T20:00:00Z');
  const activeDrop = {
    status: 'active',
    remaining_coins: 500,
    claimed_count: 2,
    max_claims: 10,
    expires_at: '2026-12-20T20:00:45Z',
  };
  assert.equal(isCoinDropActive(activeDrop, now), true);
  assert.equal(getCoinDropRemainingSeconds(activeDrop, now), 45);
  assert.equal(formatDropCountdown(45), '00:45');

  assert.equal(isCoinDropActive({ ...activeDrop, expires_at: '2026-12-20T19:59:59Z' }, now), false);
  assert.equal(isCoinDropActive({ ...activeDrop, remaining_coins: 0 }, now), false);
  assert.equal(isCoinDropActive({ ...activeDrop, claimed_count: 10 }, now), false);
  assert.equal(isCoinDropActive({ ...activeDrop, status: 'expired' }, now), false);
});

test('All 4 Coin Drop SVG assets exist on disk', () => {
  for (const rel of [
    'public/gifts/coin-drop/mr-famo-chest.svg',
    'public/gifts/coin-drop/golden-plane.svg',
    'public/gifts/coin-drop/golden-eagle.svg',
    'public/gifts/coin-drop/famo-coin.svg',
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Missing asset: ${rel}`);
  }
});

test('Coin Drop DB migration enforces coins (not gems), 1 claim per user, sender blocked, and 60s refund row', () => {
  const sql = read('supabase/migrations/20261220233000_interactive_coin_drop_system.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.coin_drops/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.coin_drop_claims/);
  assert.match(sql, /UNIQUE \(drop_id, user_id\)/);
  assert.match(sql, /sender_cannot_claim/);
  assert.match(sql, /now\(\) \+ interval '60 seconds'/);
  assert.match(sql, /is_refund/);
  assert.match(sql, /SET coins = coins \+ v_amount/);
  assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.coin_drops/);
  assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.coin_drop_claims/);
});

test('Coin Drop is wired into GiftPanel, LiveGiftBox, Voice Rooms, and Live Broadcasts', () => {
  assert.match(read('src/components/room/GiftPanel.jsx'), /CoinDropComposer/);
  assert.match(read('src/components/broadcast/LiveGiftBox.jsx'), /coinDropContext=/);
  assert.match(read('src/pages/LiveRoomPage.jsx'), /useCoinDrops/);
  assert.match(read('src/pages/LiveRoomPage.jsx'), /<CoinDropOverlay/);
  assert.match(read('src/components/room/RoomChat.jsx'), /<CoinDropStickyBar/);
  assert.match(read('src/components/room/RoomChat.jsx'), /<CoinDropHistoryCard/);
  assert.match(read('src/pages/BroadcastPage.jsx'), /useCoinDrops/);
  assert.match(read('src/pages/BroadcastPage.jsx'), /<CoinDropOverlay/);
  assert.match(read('src/components/broadcast/ClassicLiveChat.jsx'), /<CoinDropStickyBar/);
  assert.match(read('src/components/broadcast/ClassicLiveChat.jsx'), /<CoinDropHistoryCard/);
});

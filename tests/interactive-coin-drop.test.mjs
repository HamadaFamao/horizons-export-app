import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  COIN_DROP_ASSETS,
  COIN_DROP_GLOBAL_BANNER_MIN_COINS,
  MIN_COIN_DROP_AMOUNT,
  buildCoinDropGiftPresentation,
  buildCoinDropGlobalBannerPayload,
  computeServerClockOffsetMs,
  filterSessionSettledCoinDrops,
  formatDropCountdown,
  getCoinDropRemainingSeconds,
  getCoinDropTierMeta,
  isCoinDropActive,
  isCoinDropClaimableByUser,
  mergeRoomChatTimeline,
  resolveActiveRainDrop,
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

test('computeServerClockOffsetMs eliminates client clock skew for late joiners', () => {
  const serverNow = '2026-12-20T20:00:10Z';
  const serverNowMs = Date.parse(serverNow);
  const drop = {
    status: 'active',
    remaining_coins: 1000,
    claimed_count: 0,
    max_claims: 5,
    expires_at: '2026-12-20T20:00:55Z',
  };

  // Device clock 2 minutes AHEAD would falsely mark drop expired without offset
  const fastClientNow = serverNowMs + 120_000;
  assert.equal(isCoinDropActive(drop, fastClientNow), false);
  const fastOffset = computeServerClockOffsetMs(serverNow, fastClientNow);
  assert.equal(fastOffset, -120_000);
  assert.equal(isCoinDropActive(drop, fastClientNow + fastOffset), true);
  assert.equal(getCoinDropRemainingSeconds(drop, fastClientNow + fastOffset), 45);

  // Device clock 2 minutes BEHIND is also corrected
  const slowClientNow = serverNowMs - 120_000;
  const slowOffset = computeServerClockOffsetMs(serverNow, slowClientNow);
  assert.equal(slowOffset, 120_000);
  assert.equal(getCoinDropRemainingSeconds(drop, slowClientNow + slowOffset), 45);
});

test('resolveActiveRainDrop keeps coins raining across multiple concurrent active drops', () => {
  const now = Date.parse('2026-12-20T20:00:00Z');
  const drop1 = {
    id: 'd1',
    sender_id: 'sender-a',
    status: 'active',
    remaining_coins: 800,
    claimed_count: 1,
    max_claims: 5,
    expires_at: '2026-12-20T20:00:35Z',
  };
  const drop2 = {
    id: 'd2',
    sender_id: 'sender-b',
    status: 'active',
    remaining_coins: 5000,
    claimed_count: 0,
    max_claims: 10,
    expires_at: '2026-12-20T20:00:58Z',
  };

  assert.equal(isCoinDropClaimableByUser(drop1, 'sender-a', now), false);
  assert.equal(isCoinDropClaimableByUser(drop1, 'viewer-1', now), true);

  // Prefers focused drop when claimable
  assert.equal(resolveActiveRainDrop([drop1, drop2], 'd2', 'viewer-1', now)?.id, 'd2');

  // If drop1 is already claimed or hidden, keeps raining drop2!
  const drop1Claimed = { ...drop1, my_claim_coins: 200, my_claim_is_refund: false };
  assert.equal(resolveActiveRainDrop([drop1Claimed, drop2], 'd1', 'viewer-1', now)?.id, 'd2');
  assert.equal(
    resolveActiveRainDrop([drop1, drop2], 'd1', 'viewer-1', now, new Set(['d1']))?.id,
    'd2'
  );

  // Sender of drop1 still receives rain from drop2
  assert.equal(resolveActiveRainDrop([drop1, drop2], 'd1', 'sender-a', now)?.id, 'd2');
});

test('mergeRoomChatTimeline sorts completed Coin Drop cards chronologically so new messages scroll them up', () => {
  const msgs = [
    { id: 'm1', created_at: '2026-12-20T20:00:00Z', content: 'hi' },
    { id: 'm2', created_at: '2026-12-20T20:01:30Z', content: 'after drop' },
    { id: 'm3', created_at: '2026-12-20T20:02:00Z', content: 'newer message' },
  ];
  const drops = [
    {
      id: 'drop-1',
      created_at: '2026-12-20T20:00:10Z',
      completed_at: '2026-12-20T20:01:00Z',
    },
  ];
  const timeline = mergeRoomChatTimeline(msgs, drops);
  assert.deepEqual(
    timeline.map((e) => e.key),
    ['msg:m1', 'coin-drop:drop-1', 'msg:m2', 'msg:m3']
  );

  // Works when messages array is empty
  const dropsOnly = mergeRoomChatTimeline([], drops);
  assert.equal(dropsOnly.length, 1);
  assert.equal(dropsOnly[0].kind, 'coin_drop');
});

test('filterSessionSettledCoinDrops hides historical drops from new joiners and keeps session/cleared-after drops', () => {
  const joinAt = Date.parse('2026-12-20T20:05:00Z');
  const now = Date.parse('2026-12-20T20:07:00Z');

  const oldCompleted = {
    id: 'old-1',
    status: 'completed',
    remaining_coins: 0,
    claimed_count: 5,
    max_claims: 5,
    created_at: '2026-12-20T19:50:00Z',
    expires_at: '2026-12-20T19:51:00Z',
    completed_at: '2026-12-20T19:50:40Z',
  };
  const oldExpired = {
    id: 'old-2',
    status: 'expired',
    remaining_coins: 0,
    claimed_count: 1,
    max_claims: 5,
    created_at: '2026-12-20T20:03:00Z',
    expires_at: '2026-12-20T20:04:00Z',
    completed_at: '2026-12-20T20:04:00Z',
  };
  const activeAtJoinFinishedLater = {
    id: 'mid-1',
    status: 'completed',
    remaining_coins: 0,
    claimed_count: 5,
    max_claims: 5,
    created_at: '2026-12-20T20:04:30Z',
    expires_at: '2026-12-20T20:05:30Z',
    completed_at: '2026-12-20T20:05:20Z',
  };
  const createdAndFinishedDuringSession = {
    id: 'new-1',
    status: 'completed',
    remaining_coins: 0,
    claimed_count: 3,
    max_claims: 3,
    created_at: '2026-12-20T20:06:00Z',
    expires_at: '2026-12-20T20:07:00Z',
    completed_at: '2026-12-20T20:06:40Z',
  };
  const stillActive = {
    id: 'act-1',
    status: 'active',
    remaining_coins: 500,
    claimed_count: 1,
    max_claims: 5,
    created_at: '2026-12-20T20:06:50Z',
    expires_at: '2026-12-20T20:07:50Z',
    completed_at: null,
  };

  const all = [oldCompleted, oldExpired, activeAtJoinFinishedLater, createdAndFinishedDuringSession, stillActive];

  // Before sessionFloorMs is initialized, return [] to prevent flashing historical cards
  assert.deepEqual(filterSessionSettledCoinDrops(all, now, null), []);
  assert.deepEqual(filterSessionSettledCoinDrops(all, now, 0), []);

  // New joiner sees only drops that settled >= joinAt (never historical, never still-active)
  assert.deepEqual(
    filterSessionSettledCoinDrops(all, now, joinAt).map((d) => d.id),
    ['mid-1', 'new-1']
  );

  // After clearing chat at 20:06:00Z, only drops settled >= clearAt remain
  const clearAt = Date.parse('2026-12-20T20:06:00Z');
  assert.deepEqual(
    filterSessionSettledCoinDrops(all, now, clearAt).map((d) => d.id),
    ['new-1']
  );
});

test('getCoinDropTierMeta and buildCoinDropGiftPresentation apply custom admin configs with fallback', () => {
  const customConfigs = {
    plane: {
      tier: 'plane',
      name_en: 'Royal Jet',
      name_ar: 'الطائرة الملكية',
      icon_url: 'https://cdn.example.com/jet.png',
      coin_icon_url: 'https://cdn.example.com/custom-coin.png',
      animation_asset_url: 'https://cdn.example.com/jet-rgb-alpha.mp4',
      animation_asset_type: 'video/mp4',
      animation_duration_ms: 7000,
      blend_mode: 'normal',
      alpha_layout: 'sbs_rgb_alpha',
      sound_key: 'https://cdn.example.com/jet.mp3',
      coin_count: 28,
    },
  };

  const meta = getCoinDropTierMeta('plane', true, customConfigs);
  assert.equal(meta.label, 'الطائرة الملكية');
  assert.equal(meta.assetUrl, 'https://cdn.example.com/jet.png');
  assert.equal(meta.coinIconUrl, 'https://cdn.example.com/custom-coin.png');
  assert.equal(meta.hasCustomAnimation, true);
  assert.equal(meta.coinCount, 28);
  assert.equal(meta.alphaLayout, 'sbs_rgb_alpha');

  const giftSpec = buildCoinDropGiftPresentation(meta, { id: 'drop-x' });
  assert.equal(giftSpec.animation_asset_url, 'https://cdn.example.com/jet-rgb-alpha.mp4');
  assert.equal(giftSpec.animation_asset_type, 'video/mp4');
  assert.equal(giftSpec.metadata.presentation.alpha_layout, 'sbs_rgb_alpha');
  assert.equal(giftSpec.metadata.presentation.blend_mode, 'normal');
  assert.equal(giftSpec.metadata.sound_url, 'https://cdn.example.com/jet.mp3');

  // Fallback for untouched tier
  const chestMeta = getCoinDropTierMeta('chest', true, customConfigs);
  assert.equal(chestMeta.assetUrl, COIN_DROP_ASSETS.chest);
  assert.equal(chestMeta.coinIconUrl, COIN_DROP_ASSETS.coin);
  assert.equal(chestMeta.hasCustomAnimation, false);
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

test('Coin Drop DB migrations enforce coins, 1 claim/user, sender block, 60s refund, tier configs, and server_now', () => {
  const sql1 = read('supabase/migrations/20261220233000_interactive_coin_drop_system.sql');
  assert.match(sql1, /CREATE TABLE IF NOT EXISTS public\.coin_drops/);
  assert.match(sql1, /CREATE TABLE IF NOT EXISTS public\.coin_drop_claims/);
  assert.match(sql1, /UNIQUE \(drop_id, user_id\)/);
  assert.match(sql1, /sender_cannot_claim/);
  assert.match(sql1, /now\(\) \+ interval '60 seconds'/);
  assert.match(sql1, /is_refund/);
  assert.match(sql1, /SET coins = coins \+ v_amount/);
  assert.match(sql1, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.coin_drops/);
  assert.match(sql1, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.coin_drop_claims/);

  const sql2 = read('supabase/migrations/20261221003000_coin_drop_tier_configs_and_server_now.sql');
  assert.match(sql2, /CREATE TABLE IF NOT EXISTS public\.coin_drop_tier_configs/);
  assert.match(sql2, /admin_upsert_coin_drop_tier_config/);
  assert.match(sql2, /'server_now', now\(\)/);
});

test('Coin Drop uses unified top rotating ticker (no chat sticky bar), chronological chat cards, and Admin tab', () => {
  assert.match(read('src/components/room/GiftPanel.jsx'), /CoinDropComposer/);
  assert.match(read('src/components/broadcast/LiveGiftBox.jsx'), /coinDropContext=/);
  assert.match(read('src/pages/LiveRoomPage.jsx'), /useCoinDrops/);
  assert.match(read('src/pages/LiveRoomPage.jsx'), /<CoinDropOverlay/);
  assert.doesNotMatch(read('src/components/room/RoomChat.jsx'), /<CoinDropStickyBar/);
  assert.match(read('src/components/room/RoomChat.jsx'), /mergeRoomChatTimeline/);
  assert.match(read('src/components/room/RoomChat.jsx'), /<CoinDropHistoryCard/);
  assert.match(read('src/pages/BroadcastPage.jsx'), /useCoinDrops/);
  assert.match(read('src/pages/BroadcastPage.jsx'), /<CoinDropOverlay/);
  assert.doesNotMatch(read('src/components/broadcast/ClassicLiveChat.jsx'), /<CoinDropStickyBar/);
  assert.match(read('src/components/broadcast/ClassicLiveChat.jsx'), /<CoinDropHistoryCard/);
  assert.match(read('src/components/gifts/CoinDropOverlay.jsx'), /coin-drop-top-ticker/);
  assert.match(read('src/components/gifts/CoinDropOverlay.jsx'), /coin-drop-ticker-pager/);
  assert.match(read('src/pages/AdminGiftsPage.jsx'), /AdminCoinDropTiersPanel/);
  assert.match(read('src/pages/AdminGiftsPage.jsx'), /key: 'coin_drop'/);
});

test('buildCoinDropGlobalBannerPayload triggers global ticker strictly for 5,000+ coin drops', () => {
  assert.equal(COIN_DROP_GLOBAL_BANNER_MIN_COINS, 5000);
  const baseDrop = {
    id: 'cd-1',
    surface: 'room',
    context_id: 'room-123',
    sender_id: 'user-1',
    sender_name: 'Hamada',
    sender_avatar_url: 'https://cdn.example.com/a.jpg',
    tier: 'chest',
    total_coins: 4999,
  };

  assert.equal(buildCoinDropGlobalBannerPayload({ drop: { ...baseDrop, total_coins: 1000 } }), null);
  assert.equal(buildCoinDropGlobalBannerPayload({ drop: baseDrop }), null);

  const customConfigs = {
    plane: {
      tier: 'plane',
      name_en: 'Royal Jet',
      name_ar: 'الطائرة الملكية',
      icon_url: 'https://cdn.example.com/jet.png',
    },
  };
  const roomBanner = buildCoinDropGlobalBannerPayload({
    drop: { ...baseDrop, tier: 'plane', total_coins: 5000 },
    tierConfigs: customConfigs,
    isAr: true,
    ts: 123456,
  });
  assert.equal(roomBanner.event_id, 'coin_drop:cd-1');
  assert.equal(roomBanner.banner_kind, 'coin_drop');
  assert.equal(roomBanner.room_id, 'room-123');
  assert.equal(roomBanner.broadcast_id, undefined);
  assert.equal(roomBanner.coins_spent, 5000);
  assert.equal(roomBanner.is_global, true);
  assert.equal(roomBanner.is_to_all, true);
  assert.equal(roomBanner.show_in_global_ticker, true);
  assert.equal(roomBanner.gift_icon, 'https://cdn.example.com/jet.png');
  assert.match(roomBanner.gift_name, /الطائرة الملكية/);
  assert.equal(roomBanner.ts, 123456);

  const liveBanner = buildCoinDropGlobalBannerPayload({
    drop: { ...baseDrop, id: 'cd-2', surface: 'broadcast', context_id: 'bc-999', tier: 'eagle', total_coins: 25000 },
    isAr: false,
  });
  assert.equal(liveBanner.room_id, null);
  assert.equal(liveBanner.broadcast_id, 'bc-999');
  assert.equal(liveBanner.coins_spent, 25000);
  assert.equal(liveBanner.gift_icon, COIN_DROP_ASSETS.eagle);
  assert.equal(liveBanner.receiver_name, 'Everyone');

  assert.match(read('src/pages/LiveRoomPage.jsx'), /publishCoinDropGlobalBanner/);
  assert.match(read('src/components/broadcast/LiveGiftBox.jsx'), /publishCoinDropGlobalBanner/);
  assert.match(read('src/components/broadcast/LiveActivityBar.jsx'), /famo:coin-drop-global-banner/);
});

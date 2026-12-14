import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getLevelStats } from '../src/utils/levels.js';
import { formatCompactTapCount, calculateTapEngagementPoints } from '../src/lib/roomTapCount.js';
import { createVoiceReconnect } from '../src/lib/voiceReconnect.mjs';
import {
  isInteractiveTapTarget,
  isWithinTapMoveThreshold,
  shouldTriggerScreenEngagementTap,
} from '../src/lib/screenTapEngagement.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('getLevelStats matches SQL calculate_level_from_xp thresholds and backfilled wallets', () => {
  assert.equal(getLevelStats(0).level, 1);
  assert.equal(getLevelStats(4999).level, 1);
  assert.equal(getLevelStats(5000).level, 2);
  assert.equal(getLevelStats(229709).level, 17);
  assert.equal(getLevelStats(437598).level, 22);
  assert.equal(getLevelStats(604419).level, 24);
  assert.equal(getLevelStats(5420907).level, 59);
});

test('cross-room/broadcast giant gifts show global banner only without fullscreen animations', () => {
  const liveRoom = readText('src/pages/LiveRoomPage.jsx');
  const globalEffectStart = liveRoom.indexOf('const receiveGlobalGift = ({ payload }) => {');
  const globalEffectEnd = liveRoom.indexOf('const fetchRoomFollowState = async () => {', globalEffectStart);
  assert.ok(globalEffectStart > 0 && globalEffectEnd > globalEffectStart);
  const globalEffectSlice = liveRoom.slice(globalEffectStart, globalEffectEnd);
  assert.ok(globalEffectSlice.includes('enqueueLargeGiftBanner(fromGlobalBannerBroadcastPayload(payload))'));
  assert.ok(!globalEffectSlice.includes('enqueueStageItemSafe'));

  const activityBar = readText('src/components/broadcast/LiveActivityBar.jsx');
  assert.ok(activityBar.includes('if (!activity || announcement || activity.gift) return;'));
  assert.ok(activityBar.includes('const presentationGift = gift || null;'));
  assert.ok(!activityBar.includes('global?.animation_url ? { ...global'));
});

test('bag gifts fetch catalog cost and gems_awarded for display value (+💎, no coin icon) and XP', () => {
  const giftPanel = readText('src/components/room/GiftPanel.jsx');
  assert.ok(giftPanel.includes("'id, code, cost, gems_awarded, sound_key,"));
  assert.ok(giftPanel.includes('display_value:'));
  assert.ok(giftPanel.includes('Number(item.gems_awarded || 0) ||'));
  assert.ok(giftPanel.includes('+💎 {Number(gift.display_value).toLocaleString(locale)}'));
  assert.ok(!giftPanel.includes('bagVoiceRoomsOnly'));

  const bagCardStart = giftPanel.indexOf('{gift.is_bag_gift ? (');
  const bagCardEnd = giftPanel.indexOf(') : (', bagCardStart);
  const bagCardBlock = giftPanel.slice(bagCardStart, bagCardEnd);
  assert.ok(!bagCardBlock.includes('🪙'));

  const slotGame = readText('src/components/room/SlotGame.jsx');
  const crackGame = readText('src/components/room/CrackGame.jsx');
  assert.ok(slotGame.includes('+💎'));
  assert.ok(crackGame.includes('+💎'));

  const bagXpMigration = readText(
    'supabase/migrations/20261213020000_bag_gift_xp_from_gems_awarded.sql'
  );
  assert.ok(bagXpMigration.includes('GREATEST(COALESCE(v_gift.cost, 0), v_gems_awarded)'));
  assert.ok(bagXpMigration.includes('GREATEST(COALESCE(v_gift.cost, 0), COALESCE(v_gift.gems_awarded, 0))'));
});

test('voice room floating heart matches live broadcast scoring (1pt 1st tap, +1 per 100 taps) & host/mod breakdown modal', () => {
  assert.equal(formatCompactTapCount(0), '0');
  assert.equal(formatCompactTapCount(42), '42');
  assert.equal(formatCompactTapCount(1250), '1.3K');
  assert.equal(formatCompactTapCount(2500000), '2.5M');

  assert.equal(calculateTapEngagementPoints(0), 0);
  assert.equal(calculateTapEngagementPoints(1), 1);
  assert.equal(calculateTapEngagementPoints(2), 1);
  assert.equal(calculateTapEngagementPoints(100), 1);
  assert.equal(calculateTapEngagementPoints(101), 2);
  assert.equal(calculateTapEngagementPoints(200), 2);
  assert.equal(calculateTapEngagementPoints(201), 3);

  const header = readText('src/components/room/RoomHeader.jsx');
  const actionIdx = header.indexOf('data-testid="room-engagement-heart-btn"');
  const audioIdx = header.indexOf('<GiftAudioControlPill compact pauseBackdropBlur={pauseBackdropBlur} />');
  assert.ok(actionIdx > 0 && audioIdx > actionIdx, 'Heart button sits beside GiftAudioControlPill in header');
  assert.ok(header.includes('viewRoomEngagement'));

  const liveRoom = readText('src/pages/LiveRoomPage.jsx');
  assert.ok(liveRoom.includes('record_live_room_taps'));
  assert.ok(liveRoom.includes('get_live_room_engagement_summary'));
  assert.ok(liveRoom.includes('RoomEngagementModal'));
  assert.ok(liveRoom.includes('canModerateRoomRef.current = isRoomHostOrMod;'));
  assert.ok(liveRoom.includes('isRoomEngagementManager={isRoomHostOrMod}'));
  assert.ok(liveRoom.includes('calculateTapEngagementPoints(nextTaps)'));
  assert.ok(!liveRoom.includes('setRoomLikeCount((prev) => prev + 1)'));
  assert.ok(liveRoom.includes('room_heart_tap'));
  assert.ok(liveRoom.includes('<RoomFloatingHearts ref={roomHeartsRef} />'));

  const modal = readText('src/components/room/RoomEngagementModal.jsx');
  assert.ok(modal.includes('get_live_room_engagement_summary'));
  assert.ok(modal.includes('data-testid="room-engagement-modal"'));
  assert.ok(modal.includes('data-testid="room-engagement-sources"'));

  const roomsLobby = readText('src/pages/RoomsLobby.jsx');
  assert.ok(roomsLobby.includes('get_rooms_daily_engagement_scores'));
  assert.ok(roomsLobby.includes('daily_engagement_points'));
  assert.ok(roomsLobby.includes('data-testid="room-lobby-engagement-pill"'));

  const broadcastPage = readText('src/pages/BroadcastPage.jsx');
  assert.ok(broadcastPage.includes('isBroadcastEngagementMod'));
  assert.ok(broadcastPage.includes("panel==='engagement'&&isBroadcastEngagementMod"));

  const liveEngPanel = readText('src/components/broadcast/LiveEngagementPanel.jsx');
  assert.ok(liveEngPanel.includes('daily_host_points'));
  assert.ok(liveEngPanel.includes('data-testid="live-engagement-sources"'));
  assert.ok(liveEngPanel.includes('global_msg_coins'));

  const broadcastDir = readText('src/pages/BroadcastDirectory.jsx');
  assert.ok(broadcastDir.includes('daily_engagement_points'));

  const previewCard = readText('src/components/broadcast/LivePreviewCard.jsx');
  assert.ok(previewCard.includes('data-testid="live-preview-engagement-pill"'));

  const migration = readText(
    'supabase/migrations/20261214010000_unified_engagement_voice_and_broadcast.sql'
  );
  assert.ok(migration.includes('famo_daily_cycle_date'));
  assert.ok(migration.includes('compute_room_daily_engagement'));
  assert.ok(migration.includes('get_rooms_daily_engagement_scores'));
  assert.ok(migration.includes('compute_broadcast_session_engagement'));
  assert.ok(migration.includes('compute_host_daily_broadcast_engagement'));
  assert.ok(migration.includes('FLOOR(COALESCE(v_game_coins, 0) / 50.0)'));
  assert.ok(migration.includes('1 + ((v_new_taps - 1) / 100)'));
  assert.ok(migration.includes('famo_competitions.room_activity_ranking'));
  assert.ok(migration.includes('famo_competitions.broadcaster_activity_ranking'));

  const ar = JSON.parse(readText('src/locales/ar.json'));
  const en = JSON.parse(readText('src/locales/en.json'));
  assert.ok(ar.s2?.roomCore?.tapHeart && ar.s2?.roomCore?.tapHeartTitle && ar.s2?.roomCore?.viewRoomEngagement);
  assert.ok(en.s2?.roomCore?.tapHeart && en.s2?.roomCore?.tapHeartTitle && en.s2?.roomCore?.viewRoomEngagement);
});

test('voice room session continuity avoids 120s token expiry, 90s idle kicks, and 3-attempt reconnect ceiling', () => {
  const tokenFn = readText('supabase/functions/livekit-token/index.ts');
  assert.ok(tokenFn.includes('context.nbf + 86400'));
  assert.ok(!tokenFn.includes('context.nbf + 120'));

  const livekitJs = readText('src/lib/livekit.js');
  assert.ok(livekitJs.includes('reconnectGraceMs = 25000'));
  assert.ok(livekitJs.includes('Math.max(30000,'));
  assert.ok(livekitJs.includes('visibilitychange'));

  const migration = readText(
    'supabase/migrations/20261213010000_level_xp_voice_engagement_and_session_continuity.sql'
  );
  assert.ok(migration.includes('sync_wallet_level_from_xp'));
  assert.ok(migration.includes('record_live_room_taps'));
  assert.ok(migration.includes('p_idle_seconds integer DEFAULT 1800'));

  let active = true;
  let retries = 0;
  let nextDelay = null;
  const fakeTimers = new Map();
  let timerSeq = 0;
  const reconnect = createVoiceReconnect({
    retry: () => { retries += 1; },
    isActive: () => active,
    setTimer: (fn, delay) => {
      nextDelay = delay;
      const id = ++timerSeq;
      fakeTimers.set(id, fn);
      return id;
    },
    clearTimer: (id) => fakeTimers.delete(id),
  });

  for (const expectedDelay of [1500, 4000, 10000, 20000, 20000]) {
    assert.equal(reconnect.schedule(), true);
    assert.equal(nextDelay, expectedDelay);
    const entries = [...fakeTimers.entries()];
    fakeTimers.clear();
    entries[0][1]();
  }
  assert.equal(retries, 5);
  reconnect.dispose();
});

test('screen tap engagement helper accepts clean stage taps, blocks controls/swipes, and wires Voice Rooms + Broadcasts', () => {
  const stageTarget = {
    closest: (sel) => (sel.includes('.broadcast-stage') ? stageTarget : null),
  };
  const buttonTarget = {
    closest: (sel) => (sel.includes('button') ? buttonTarget : null),
  };
  const topbarTarget = {
    closest: (sel) => (sel.includes('.live-unified-topbar') ? topbarTarget : null),
  };
  const optOutTarget = {
    closest: (sel) => (sel.includes('[data-no-screen-tap]') ? optOutTarget : null),
  };

  assert.equal(isInteractiveTapTarget(stageTarget), false);
  assert.equal(isInteractiveTapTarget(buttonTarget), true);
  assert.equal(isInteractiveTapTarget(topbarTarget), true);
  assert.equal(isInteractiveTapTarget(optOutTarget), true);
  assert.equal(isInteractiveTapTarget(null), true);

  assert.equal(isWithinTapMoveThreshold({ x: 100, y: 200 }, { x: 108, y: 206 }), true);
  assert.equal(isWithinTapMoveThreshold({ x: 100, y: 200 }, { x: 120, y: 200 }), false);

  assert.equal(
    shouldTriggerScreenEngagementTap({
      target: stageTarget,
      startPoint: { x: 160, y: 300 },
      endPoint: { x: 162, y: 303 },
      selectedText: '',
    }),
    true
  );
  assert.equal(
    shouldTriggerScreenEngagementTap({
      target: buttonTarget,
      startPoint: { x: 160, y: 300 },
      endPoint: { x: 160, y: 300 },
    }),
    false
  );
  assert.equal(
    shouldTriggerScreenEngagementTap({
      target: stageTarget,
      startPoint: { x: 160, y: 300 },
      endPoint: { x: 160, y: 340 },
    }),
    false
  );
  assert.equal(
    shouldTriggerScreenEngagementTap({
      target: stageTarget,
      startPoint: { x: 160, y: 300 },
      endPoint: { x: 160, y: 300 },
      selectedText: 'selected message',
    }),
    false
  );

  const liveRoom = readText('src/pages/LiveRoomPage.jsx');
  assert.ok(liveRoom.includes('shouldTriggerScreenEngagementTap'));
  assert.ok(liveRoom.includes('data-testid="room-screen-tap-surface"'));
  assert.ok(liveRoom.includes('onPointerDown={handleRoomStagePointerDown}'));
  assert.ok(liveRoom.includes('onClick={handleRoomStageClick}'));
  const roomStageClickStart = liveRoom.indexOf('const handleRoomStageClick = useCallback(');
  const roomStageClickEnd = liveRoom.indexOf('  );', roomStageClickStart);
  assert.ok(roomStageClickStart > 0 && roomStageClickEnd > roomStageClickStart);
  const roomStageClickSlice = liveRoom.slice(roomStageClickStart, roomStageClickEnd);
  assert.ok(roomStageClickSlice.includes('handleRoomHeartTap()'));

  const broadcastPage = readText('src/pages/BroadcastPage.jsx');
  assert.ok(broadcastPage.includes('shouldTriggerScreenEngagementTap'));
  assert.ok(broadcastPage.includes('onPointerDown={handleBroadcastScreenPointerDown}'));
  assert.ok(broadcastPage.includes('onClick={handleBroadcastScreenClick}'));
  assert.ok(broadcastPage.includes("heartsRef.current?.triggerLike?.(e.clientX)"));
  assert.ok(!broadcastPage.includes('!chromeHidden&&joined'));
  assert.ok(broadcastPage.includes('!chromeHidden&&!preLive&&!ended'));

  const broadcastStage = readText('src/components/broadcast/BroadcastStage.jsx');
  assert.ok(!broadcastStage.includes('tapNow - lastTapRef.current < 320'));
  assert.ok(!broadcastStage.includes('handleStageClickCapture'));

  const podcastStudio = readText('src/components/broadcast/PodcastStudio.jsx');
  assert.ok(!podcastStudio.includes('now - lastTapRef.current < 320'));
  assert.ok(!podcastStudio.includes('handleStageClickCapture'));

  const hearts = readText('src/components/broadcast/LiveFloatingHearts.jsx');
  assert.ok(hearts.includes('calculateTapEngagementPoints'));
  assert.ok(hearts.includes('onOptimisticPointDelta'));
});

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { RoomEmojiAsset } from '@/components/room/RoomChat';
import { calculateTapEngagementPoints } from '@/lib/roomTapCount';
import {
  FamoFloatingEmojiContent,
  pickRandomFamoTapItem,
} from '@/components/room/FamoFloatingReactionsLane';

export function formatEngagementCount(value) {
  const n = Number(value || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.max(0, Math.floor(n)));
}

const LiveFloatingHearts = forwardRef(function LiveFloatingHearts(
  {
    broadcastId,
    serverLikeCount = 0,
    isHost = false,
    canLike = true,
    ended = false,
    onPointsChange,
    onOptimisticPointDelta,
  },
  ref
) {
  const [hearts, setHearts] = useState([]);

  const pendingBatchRef = useRef(0);
  const myBroadcastTapsRef = useRef(0);
  const flushTimerRef = useRef(null);
  const prevServerCountRef = useRef(Number(serverLikeCount || 0));
  const idSeqRef = useRef(0);

  useEffect(() => {
    myBroadcastTapsRef.current = 0;
  }, [broadcastId]);

  const spawnHearts = useCallback((count = 1) => {
    const safeCount = Math.max(1, Math.min(4, count));
    const now = Date.now();
    const created = [];
    for (let i = 0; i < safeCount; i += 1) {
      idSeqRef.current += 1;
      const laneOffsetPx = Math.round(4 + Math.random() * 20);
      created.push({
        id: `h-${now}-${idSeqRef.current}`,
        item: pickRandomFamoTapItem(),
        offsetPx: laneOffsetPx,
        driftPx: Math.round(Math.random() * 18 - 9),
        delayMs: i * 55,
      });
    }
    setHearts((prev) => [...prev.slice(-14), ...created].slice(-18));
  }, []);

  useEffect(() => {
    if (!hearts.length) return undefined;
    const timer = setTimeout(() => {
      setHearts((prev) => prev.slice(Math.max(0, prev.length - 12)));
      if (hearts.length <= 12) {
        setHearts([]);
      }
    }, 2450);
    return () => clearTimeout(timer);
  }, [hearts]);

  useEffect(() => {
    const next = Number(serverLikeCount || 0);
    const prev = prevServerCountRef.current;
    if (next > prev) {
      const diff = next - prev;
      spawnHearts(Math.min(6, diff));
    }
    prevServerCountRef.current = next;
  }, [serverLikeCount, spawnHearts]);

  const flushBatch = useCallback(async () => {
    flushTimerRef.current = null;
    const batchCount = Math.min(25, pendingBatchRef.current);
    pendingBatchRef.current = Math.max(0, pendingBatchRef.current - batchCount);
    if (batchCount <= 0 || !broadcastId || ended || isHost) return;
    try {
      const { data } = await supabase.rpc('record_broadcast_engagement_taps', {
        p_broadcast_id: broadcastId,
        p_delta: batchCount,
      });
      if (data?.success && typeof data.total_points === 'number') {
        if (typeof data.user_taps === 'number' && !data.ignored_host) {
          myBroadcastTapsRef.current = Math.max(myBroadcastTapsRef.current, Number(data.user_taps));
        }
        onPointsChange?.(Number(data.total_points), {
          userTaps: Number(data.user_taps || 0),
          userPoints: Number(data.user_points || 0),
        });
      }
    } catch {
      /* ignore transient tap recording errors */
    }
    if (pendingBatchRef.current > 0 && !flushTimerRef.current) {
      flushTimerRef.current = setTimeout(flushBatch, 550);
    }
  }, [broadcastId, ended, isHost, onPointsChange]);

  useEffect(
    () => () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    },
    []
  );

  const handleTapLike = useCallback(
    () => {
      // Host taps never count toward engagement
      if (ended || isHost || !canLike) return;
      spawnHearts(1);
      const prevTaps = myBroadcastTapsRef.current;
      const nextTaps = prevTaps + 1;
      myBroadcastTapsRef.current = nextTaps;
      const pointDelta =
        calculateTapEngagementPoints(nextTaps) - calculateTapEngagementPoints(prevTaps);
      if (pointDelta > 0) {
        prevServerCountRef.current += pointDelta;
        onOptimisticPointDelta?.(pointDelta);
      }
      pendingBatchRef.current += 1;
      if (pendingBatchRef.current >= 10) {
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        void flushBatch();
      } else if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(flushBatch, 550);
      }
    },
    [ended, isHost, canLike, spawnHearts, flushBatch, onOptimisticPointDelta]
  );

  useImperativeHandle(
    ref,
    () => ({
      triggerLike: () => handleTapLike(),
    }),
    [handleTapLike]
  );

  return (
    <div className="live-hearts-layer" aria-hidden="true">
      {hearts.map((h) => (
        <span
          key={h.id}
          className="live-floating-heart"
          style={{
            insetInlineStart: `${h.offsetPx}px`,
            '--hx': `${h.driftPx}px`,
            animationDelay: `${h.delayMs}ms`,
          }}
        >
          <FamoFloatingEmojiContent item={h.item} size={44} EmojiAsset={RoomEmojiAsset} />
        </span>
      ))}
    </div>
  );
});

export default LiveFloatingHearts;

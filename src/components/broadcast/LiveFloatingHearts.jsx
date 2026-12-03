import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { broadcast } from '@/lib/broadcast';

const HEART_GLYPHS = ['❤️', '💖', '🩷', '💜', '🧡', '✨'];

function formatLikeCount(value) {
  const n = Number(value || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.max(0, Math.floor(n)));
}

const LiveFloatingHearts = forwardRef(function LiveFloatingHearts(
  { broadcastId, serverLikeCount = 0, canLike = true, ended = false },
  ref
) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  const [hearts, setHearts] = useState([]);
  const [optimisticDelta, setOptimisticDelta] = useState(0);

  const pendingBatchRef = useRef(0);
  const flushTimerRef = useRef(null);
  const prevServerCountRef = useRef(Number(serverLikeCount || 0));
  const idSeqRef = useRef(0);

  const spawnHearts = useCallback((count = 1, clientX = null) => {
    const safeCount = Math.max(1, Math.min(12, count));
    const now = Date.now();
    const created = [];
    for (let i = 0; i < safeCount; i += 1) {
      idSeqRef.current += 1;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
      const defaultLeft = vw - 52 + (Math.random() * 28 - 14);
      const leftPx =
        clientX !== null && Number.isFinite(clientX)
          ? Math.max(24, Math.min(vw - 24, clientX + (Math.random() * 34 - 17)))
          : Math.max(24, Math.min(vw - 24, defaultLeft));
      created.push({
        id: `h-${now}-${idSeqRef.current}`,
        glyph: HEART_GLYPHS[Math.floor(Math.random() * HEART_GLYPHS.length)],
        leftPx,
        driftPx: Math.round(Math.random() * 64 - 32),
        delayMs: i * 55,
      });
    }
    setHearts((prev) => [...prev.slice(-28), ...created]);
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
      setOptimisticDelta((d) => Math.max(0, d - diff));
      spawnHearts(Math.min(8, diff));
    }
    prevServerCountRef.current = next;
  }, [serverLikeCount, spawnHearts]);

  const flushBatch = useCallback(async () => {
    flushTimerRef.current = null;
    const batchCount = Math.min(25, pendingBatchRef.current);
    pendingBatchRef.current = Math.max(0, pendingBatchRef.current - batchCount);
    if (batchCount <= 0 || !broadcastId || ended) return;
    try {
      await broadcast('like_burst', { broadcastId, count: batchCount });
    } catch {
      /* ignore transient burst errors */
    }
    if (pendingBatchRef.current > 0 && !flushTimerRef.current) {
      flushTimerRef.current = setTimeout(flushBatch, 700);
    }
  }, [broadcastId, ended]);

  useEffect(
    () => () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    },
    []
  );

  const handleTapLike = useCallback(
    (clientX = null) => {
      if (ended || !canLike) return;
      spawnHearts(1, clientX);
      setOptimisticDelta((d) => d + 1);
      pendingBatchRef.current += 1;
      if (pendingBatchRef.current >= 10) {
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        void flushBatch();
      } else if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(flushBatch, 700);
      }
    },
    [ended, canLike, spawnHearts, flushBatch]
  );

  useImperativeHandle(
    ref,
    () => ({
      triggerLike: (clientX) => handleTapLike(clientX),
    }),
    [handleTapLike]
  );

  const totalLikes = Number(serverLikeCount || 0) + optimisticDelta;

  return (
    <>
      <div className="live-hearts-layer" aria-hidden="true">
        {hearts.map((h) => (
          <span
            key={h.id}
            className="live-floating-heart"
            style={{
              left: `${h.leftPx}px`,
              '--hx': `${h.driftPx}px`,
              animationDelay: `${h.delayMs}ms`,
            }}
          >
            {h.glyph}
          </span>
        ))}
      </div>

      {canLike && !ended && (
        <button
          type="button"
          className="live-heart-fab"
          aria-label={isAr ? 'إعجاب بالبث' : 'Like broadcast'}
          onClick={() => handleTapLike(null)}
        >
          <Heart size={18} />
          <span>{formatLikeCount(totalLikes)}</span>
        </button>
      )}
    </>
  );
});

export default LiveFloatingHearts;

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { RoomEmojiAsset } from '@/components/room/RoomChat';
import {
  FamoFloatingEmojiContent,
  pickRandomFamoTapItem,
} from '@/components/room/FamoFloatingReactionsLane';
export { formatCompactTapCount } from '@/lib/roomTapCount';

const ROOM_HEART_STYLE = `
.room-hearts-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 30;
  overflow: hidden;
}
.room-floating-heart {
  position: absolute;
  bottom: calc(92px + env(safe-area-inset-bottom, 0px));
  font-size: 26px;
  line-height: 1;
  user-select: none;
  will-change: transform, opacity;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.35));
  animation: famo-room-float-heart 2.35s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes famo-room-float-heart {
  0% {
    opacity: 0;
    transform: translate3d(0, 12px, 0) scale(0.55) rotate(-8deg);
  }
  16% {
    opacity: 1;
    transform: translate3d(calc(var(--rhx, 0px) * 0.25), -38px, 0) scale(1.12) rotate(6deg);
  }
  58% {
    opacity: 0.92;
    transform: translate3d(calc(var(--rhx, 0px) * 0.78), -165px, 0) scale(1) rotate(-6deg);
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--rhx, 0px), -285px, 0) scale(0.75) rotate(10deg);
  }
}
`;

const RoomFloatingHearts = forwardRef(function RoomFloatingHearts(_props, ref) {
  const [hearts, setHearts] = useState([]);
  const idSeqRef = useRef(0);

  const spawn = useCallback((count = 1) => {
    const safeCount = Math.max(1, Math.min(6, Number(count || 1)));
    const now = Date.now();
    const created = [];
    for (let i = 0; i < safeCount; i += 1) {
      idSeqRef.current += 1;
      created.push({
        id: `rh-${now}-${idSeqRef.current}`,
        item: pickRandomFamoTapItem(),
        offsetPx: Math.round(12 + Math.random() * 26),
        driftPx: Math.round(Math.random() * 24 - 12),
        delayMs: i * 55,
      });
    }
    setHearts((prev) => [...prev.slice(-14), ...created].slice(-18));
  }, []);

  useEffect(() => {
    if (!hearts.length) return undefined;
    const timer = setTimeout(() => {
      setHearts([]);
    }, 2500);
    return () => clearTimeout(timer);
  }, [hearts]);

  useImperativeHandle(
    ref,
    () => ({
      spawn,
    }),
    [spawn]
  );

  return (
    <div className="room-hearts-layer" aria-hidden="true">
      <style>{ROOM_HEART_STYLE}</style>
      {hearts.map((h) => (
        <span
          key={h.id}
          className="room-floating-heart"
          style={{
            insetInlineEnd: `${h.offsetPx}px`,
            '--rhx': `${h.driftPx}px`,
            animationDelay: `${h.delayMs}ms`,
          }}
        >
          <FamoFloatingEmojiContent item={h.item} size={42} EmojiAsset={RoomEmojiAsset} />
        </span>
      ))}
    </div>
  );
});

export default RoomFloatingHearts;

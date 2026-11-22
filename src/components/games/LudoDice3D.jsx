import React, { useEffect, useRef, useState } from 'react';

const FACE_DOTS = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 22],
    [72, 22],
    [28, 50],
    [72, 50],
    [28, 78],
    [72, 78],
  ],
};

const FACE_ORIENTATIONS = {
  1: { rx: 0, ry: 0 },
  2: { rx: 0, ry: -90 },
  3: { rx: -90, ry: 0 },
  4: { rx: 90, ry: 0 },
  5: { rx: 0, ry: 90 },
  6: { rx: 0, ry: 180 },
};

const DICE_CSS_ID = 'famo-ludo-dice-3d-keyframes';
const DICE_CSS_TEXT = `
@keyframes ludoDice3dTumble {
  0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1.04); }
  50% { transform: rotateX(180deg) rotateY(270deg) rotateZ(90deg) scale(1.08); }
  100% { transform: rotateX(360deg) rotateY(540deg) rotateZ(180deg) scale(1.04); }
}
@keyframes ludoDice3dReady {
  0%, 100% { transform: rotateX(-5deg) rotateY(6deg) scale(1.04); }
  50% { transform: rotateX(2deg) rotateY(-3deg) scale(0.99); }
}
`;

function ensureDiceKeyframes() {
  if (typeof document === 'undefined' || !document.head) return;
  try {
    if (document.head.querySelector(`#${DICE_CSS_ID}`)) return;
    const styleEl = document.createElement('style');
    styleEl.id = DICE_CSS_ID;
    styleEl.textContent = DICE_CSS_TEXT;
    document.head.appendChild(styleEl);
  } catch {
    // non-fatal if head injection unavailable
  }
}

export default function LudoDice3D({
  value = 5,
  rolling = false,
  rollKey = 0,
  color = '#ef4444',
  canRoll = false,
  isActiveTurn = false,
  needsPiecePick = false,
  size = 'sm',
  onClick,
  ariaLabel = 'Roll dice',
  testId,
}) {
  const numericVal = Number(value);
  const safeFace = Number.isFinite(numericVal) ? Math.min(6, Math.max(1, Math.round(numericVal))) : 5;

  const [spinCount, setSpinCount] = useState(0);
  const prevRollKeyRef = useRef(rollKey);
  const prevRollingRef = useRef(rolling);

  useEffect(() => {
    ensureDiceKeyframes();
  }, []);

  useEffect(() => {
    const keyChanged = rollKey !== prevRollKeyRef.current;
    const stoppedRolling = prevRollingRef.current && !rolling;
    prevRollKeyRef.current = rollKey;
    prevRollingRef.current = rolling;

    if ((keyChanged && rollKey !== 0 && rollKey !== '0') || stoppedRolling) {
      setSpinCount((c) => c + 1);
    }
  }, [rollKey, rolling]);

  const isMd = size === 'md';
  const cubePx = isMd ? 30 : 26;
  const halfPx = cubePx / 2;
  const pipPx = isMd ? 5 : 4.2;

  const faceTransforms = {
    1: `rotateY(0deg) translateZ(${halfPx}px)`,
    6: `rotateY(180deg) translateZ(${halfPx}px)`,
    2: `rotateY(90deg) translateZ(${halfPx}px)`,
    5: `rotateY(-90deg) translateZ(${halfPx}px)`,
    3: `rotateX(90deg) translateZ(${halfPx}px)`,
    4: `rotateX(-90deg) translateZ(${halfPx}px)`,
  };

  const target = FACE_ORIENTATIONS[safeFace] || FACE_ORIENTATIONS[5];
  const turnTurns = spinCount * 360;
  const cubeTransform = `rotateX(-13deg) rotateY(15deg) rotateX(${target.rx + turnTurns}deg) rotateY(${target.ry + turnTurns}deg)`;

  const traySizeClass = isMd ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';

  const outerMotionStyle = rolling
    ? {
        display: 'block',
        width: `${cubePx}px`,
        height: `${cubePx}px`,
        transformStyle: 'preserve-3d',
        animation: 'ludoDice3dTumble 420ms linear infinite',
      }
    : canRoll
      ? {
          display: 'block',
          width: `${cubePx}px`,
          height: `${cubePx}px`,
          transformStyle: 'preserve-3d',
          animation: 'ludoDice3dReady 1.25s ease-in-out infinite',
        }
      : {
          display: 'block',
          width: `${cubePx}px`,
          height: `${cubePx}px`,
          transformStyle: 'preserve-3d',
        };

  return (
    <button
      type="button"
      data-testid={testId}
      data-dice-value={safeFace}
      disabled={!canRoll}
      onClick={canRoll && typeof onClick === 'function' ? onClick : undefined}
      aria-label={ariaLabel}
      className={`relative shrink-0 ${traySizeClass} flex items-center justify-center border transition ${
        canRoll
          ? 'cursor-pointer ring-2 ring-amber-300 bg-slate-900/95 hover:scale-105 active:scale-95 shadow-[0_0_16px_rgba(251,191,36,0.42)]'
          : needsPiecePick
            ? 'cursor-default ring-2 ring-emerald-400/75 bg-slate-900/90 opacity-95'
            : isActiveTurn
              ? 'cursor-default bg-slate-900/90 opacity-95'
              : 'cursor-default bg-slate-950/80 opacity-75'
      }`}
      style={{
        perspective: '220px',
        isolation: 'isolate',
        borderColor: canRoll ? '#fbbf24' : isActiveTurn ? color : 'rgba(255,255,255,0.18)',
        boxShadow: canRoll
          ? `0 4px 14px ${color}66, inset 0 2px 5px rgba(0,0,0,0.65)`
          : isActiveTurn
            ? `0 2px 10px ${color}40, inset 0 2px 4px rgba(0,0,0,0.6)`
            : 'inset 0 2px 4px rgba(0,0,0,0.55)',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'block',
          width: `${cubePx}px`,
          height: `${cubePx}px`,
          perspective: '220px',
          perspectiveOrigin: '50% 50%',
        }}
      >
        <span style={outerMotionStyle}>
          <span
            data-testid="ludo-dice-3d-cube"
          style={{
            position: 'relative',
            display: 'block',
            width: `${cubePx}px`,
            height: `${cubePx}px`,
            transformStyle: 'preserve-3d',
            transform: cubeTransform,
            transition: 'transform 440ms cubic-bezier(0.22, 1.28, 0.36, 1)',
          }}
        >
          {[1, 2, 3, 4, 5, 6].map((faceNum) => {
            const dots = FACE_DOTS[faceNum];
            const isSix = faceNum === 6;
            const isOne = faceNum === 1;
            return (
              <div
                key={faceNum}
                data-dice-face={String(faceNum)}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: `${cubePx}px`,
                  height: `${cubePx}px`,
                  borderRadius: '4px',
                  border: '1.5px solid #cbd5e1',
                  background: 'linear-gradient(145deg, #ffffff 0%, #f1f5f9 64%, #cbd5e1 100%)',
                  boxShadow:
                    'inset 0 1px 1.5px rgba(255,255,255,0.95), inset 0 -1.5px 2px rgba(15,23,42,0.16)',
                  backfaceVisibility: 'hidden',
                  transform: faceTransforms[faceNum],
                }}
              >
                {dots.map(([dx, dy], idx) => (
                  <span
                    key={idx}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: `${dx}%`,
                      top: `${dy}%`,
                      width: `${isOne ? pipPx * 1.32 : pipPx}px`,
                      height: `${isOne ? pipPx * 1.32 : pipPx}px`,
                      borderRadius: '9999px',
                      transform: 'translate(-50%, -50%)',
                      backgroundColor: isSix ? '#dc2626' : isOne ? color || '#0f172a' : '#0f172a',
                      boxShadow:
                        'inset 0 1.2px 1.8px rgba(0,0,0,0.48), 0 0.5px 0 rgba(255,255,255,0.85)',
                    }}
                  />
                ))}
              </div>
            );
          })}
        </span>
      </span>
      </span>

      {canRoll ? (
        <span
          aria-hidden="true"
          className="absolute -top-1 -end-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-slate-950 animate-pulse"
        />
      ) : null}
    </button>
  );
}

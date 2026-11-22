import React, { useEffect, useMemo, useRef, useState } from 'react';
import SlotSymbolSvg from '@/components/games/SlotSymbolSvg';
import {
  SLOT_SYMBOL_KEYS,
  createDecorativeSlotGrid,
  normalizeSlotSymbol,
} from '@/lib/slotPolicy';

const FALLBACK_KEYS = ['cherry', 'lemon', 'grape', 'star', 'bell', 'diamond', 'trophy'];

const SLOT_REEL_KEYFRAMES = `
@keyframes slotReelLoop {
  0% { transform: translate3d(0, -50%, 0); }
  100% { transform: translate3d(0, 0, 0); }
}
@keyframes slotReelDecel {
  0% { transform: translate3d(0, var(--slot-decel-from, -75%), 0); }
  100% { transform: translate3d(0, 0, 0); }
}
`;

const MARQUEE_INDICES = Array.from({ length: 12 }, (_, i) => i);

function buildFallbackGrid() {
  if (typeof createDecorativeSlotGrid === 'function') {
    const g = createDecorativeSlotGrid();
    if (Array.isArray(g) && g.length === 4) return g;
  }
  return [
    ['cherry', 'lemon', 'grape', 'star'],
    ['bell', 'diamond', 'trophy', 'cherry'],
    ['star', 'cherry', 'lemon', 'bell'],
    ['grape', 'bell', 'star', 'diamond'],
  ];
}

function normalizeGrid(rawGrid) {
  const base = buildFallbackGrid();
  const safeNorm = (val, fallback) => {
    if (typeof normalizeSlotSymbol === 'function') {
      return normalizeSlotSymbol(val ?? fallback);
    }
    return val || fallback || 'star';
  };
  return [0, 1, 2, 3].map((r) =>
    [0, 1, 2, 3].map((c) => {
      const cell = Array.isArray(rawGrid) && Array.isArray(rawGrid[r]) ? rawGrid[r][c] : undefined;
      return safeNorm(cell, base[r][c]);
    })
  );
}

export function getSlotReelMotion(turbo = false, anticipation = false) {
  if (turbo) {
    return {
      delays: [640, 900, 1160, anticipation ? 1780 : 1460],
      passThroughCounts: [12, 18, 24, anticipation ? 38 : 31],
      loopDurationMs: 200,
    };
  }
  return {
    delays: [1400, 1950, 2500, anticipation ? 3850 : 3150],
    passThroughCounts: [18, 27, 36, anticipation ? 58 : 46],
    loopDurationMs: 320,
  };
}

function getPassThroughSymbols(spinId, col, count) {
  const pool =
    Array.isArray(SLOT_SYMBOL_KEYS) && SLOT_SYMBOL_KEYS.length > 0
      ? SLOT_SYMBOL_KEYS
      : FALLBACK_KEYS;
  const strip = [];
  let prevSym = null;
  for (let idx = 0; idx < count; idx += 1) {
    let pick = Math.abs(spinId * 31 + col * 17 + idx * 13 + 7) % pool.length;
    if (pool.length > 1 && pool[pick] === prevSym) {
      pick = (pick + 1) % pool.length;
    }
    const sym = pool[pick];
    strip.push(sym);
    prevSym = sym;
  }
  return strip;
}

export default function SlotReelGrid({
  grid,
  prevGrid = null,
  winningLines = [],
  phase = 'idle',
  spinId = 0,
  turbo = false,
  instantReveal = false,
  onColumnStop,
  onAllStopped,
}) {
  const normGrid = useMemo(() => normalizeGrid(grid), [grid]);
  const lastStableGridRef = useRef(normGrid);
  const normPrevGrid = useMemo(
    () => (prevGrid ? normalizeGrid(prevGrid) : lastStableGridRef.current),
    [prevGrid]
  );

  useEffect(() => {
    if (phase === 'idle' || phase === 'settled') {
      lastStableGridRef.current = normGrid;
    }
  }, [phase, normGrid]);

  const anticipation = useMemo(() => {
    return [0, 1, 2, 3].some(
      (r) => normGrid[r][0] === normGrid[r][1] && normGrid[r][1] === normGrid[r][2]
    );
  }, [normGrid]);

  const [stoppedCols, setStoppedCols] = useState([false, false, false, false]);
  const turboBool = Boolean(turbo);
  const [latchedSpin, setLatchedSpin] = useState(() => ({
    spinId,
    phase,
    turbo: turboBool,
  }));

  // Latch turbo per spinId on entering decelerating so CSS duration/strip match timers even if toggled mid-spin
  let activeTurbo = latchedSpin.turbo;
  if (phase === 'decelerating') {
    if (latchedSpin.phase !== 'decelerating' || latchedSpin.spinId !== spinId) {
      activeTurbo = turboBool;
      setLatchedSpin({ spinId, phase, turbo: turboBool });
    }
  } else if (
    latchedSpin.phase !== phase ||
    latchedSpin.spinId !== spinId ||
    latchedSpin.turbo !== turboBool
  ) {
    activeTurbo = turboBool;
    setLatchedSpin({ spinId, phase, turbo: turboBool });
  }

  const timersRef = useRef([]);
  const completedSpinRef = useRef(null);
  const onColumnStopRef = useRef(onColumnStop);
  const onAllStoppedRef = useRef(onAllStopped);

  useEffect(() => {
    onColumnStopRef.current = onColumnStop;
    onAllStoppedRef.current = onAllStopped;
  }, [onColumnStop, onAllStopped]);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    clearAllTimers();

    if (phase === 'idle' || phase === 'pending') {
      completedSpinRef.current = null;
      setStoppedCols((prev) => (prev.every((v) => !v) ? prev : [false, false, false, false]));
      return undefined;
    }

    if (phase === 'settled') {
      completedSpinRef.current = null;
      setStoppedCols((prev) => (prev.every(Boolean) ? prev : [true, true, true, true]));
      return undefined;
    }

    if (phase !== 'decelerating') {
      return undefined;
    }

    if (completedSpinRef.current === spinId) {
      return undefined;
    }

    if (instantReveal) {
      completedSpinRef.current = spinId;
      setStoppedCols([true, true, true, true]);
      for (let col = 0; col < 4; col += 1) {
        onColumnStopRef.current?.(col, { anticipation });
      }
      onAllStoppedRef.current?.();
      return undefined;
    }

    setStoppedCols([false, false, false, false]);
    const { delays } = getSlotReelMotion(activeTurbo, anticipation);

    timersRef.current = delays.map((delayMs, col) =>
      setTimeout(() => {
        setStoppedCols((prev) => {
          const next = [...prev];
          next[col] = true;
          return next;
        });
        onColumnStopRef.current?.(col, { anticipation });
        if (col === 3) {
          completedSpinRef.current = spinId;
          onAllStoppedRef.current?.();
        }
      }, delayMs)
    );

    return () => {
      clearAllTimers();
    };
  }, [phase, spinId, instantReveal, anticipation, activeTurbo]);

  useEffect(() => () => clearAllTimers(), []);

  const normWinningLines = useMemo(() => {
    if (!Array.isArray(winningLines)) return [];
    return winningLines
      .map((line, idx) => {
        const cells = Array.isArray(line?.cells) ? line.cells : [];
        const lineIndex =
          line?.line_index !== undefined && line?.line_index !== null
            ? Number(line.line_index)
            : Number(cells[0]?.[0] ?? idx);
        return {
          ...line,
          line_index: Number.isFinite(lineIndex) ? lineIndex : idx,
          cells,
        };
      })
      .filter((line) => line.cells.length > 0);
  }, [winningLines]);

  const isSettled = phase === 'settled';
  const hasWinningLines = isSettled && normWinningLines.length > 0;

  const { winCellSet, winRowSet } = useMemo(() => {
    const cSet = new Set();
    const rSet = new Set();
    if (!hasWinningLines) return { winCellSet: cSet, winRowSet: rSet };
    normWinningLines.forEach((line) => {
      rSet.add(line.line_index);
      line.cells.forEach(([r, c]) => {
        cSet.add(`${r}-${c}`);
        rSet.add(Number(r));
      });
    });
    return { winCellSet: cSet, winRowSet: rSet };
  }, [hasWinningLines, normWinningLines]);

  const getColumnState = (col) => {
    if (phase === 'idle') return 'idle';
    if (phase === 'settled') return 'stopped';
    if (phase === 'pending') return 'spinning';
    if (stoppedCols[col]) return 'stopped';
    if (col === 3 && anticipation) return 'anticipation';
    return 'spinning';
  };

  const activeMotion = useMemo(
    () => getSlotReelMotion(activeTurbo, anticipation),
    [activeTurbo, anticipation]
  );

  const isAnySpinning = phase === 'pending' || phase === 'decelerating';

  return (
    <div
      data-testid="slot-reel-grid"
      data-rows="4"
      data-cols="4"
      dir="ltr"
      className="relative rounded-2xl p-2 bg-gradient-to-b from-amber-500/30 via-rose-950/60 to-amber-900/35 border border-amber-400/50 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] select-none"
    >
      <style>{SLOT_REEL_KEYFRAMES}</style>

      {/* Top casino marquee bulbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none flex items-center justify-between px-4 pb-1.5"
      >
        {MARQUEE_INDICES.map((idx) => (
          <span
            key={`top-${idx}`}
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              hasWinningLines
                ? idx % 2 === 0
                  ? 'bg-amber-300 animate-pulse'
                  : 'bg-rose-400 animate-pulse'
                : isAnySpinning
                  ? idx % 2 === 0
                    ? 'bg-amber-200 animate-pulse'
                    : 'bg-amber-400/60'
                  : idx % 2 === 0
                    ? 'bg-amber-300/80'
                    : 'bg-amber-100/35'
            }`}
          />
        ))}
      </div>

      {/* Main 4x4 reel viewport with side payline pips */}
      <div className="flex items-stretch gap-1">
        {/* Left row payline pips (1..4) */}
        <div
          aria-hidden="true"
          className="pointer-events-none w-4 flex flex-col justify-around py-1 shrink-0"
        >
          {[0, 1, 2, 3].map((row) => {
            const activeRow = winRowSet.has(row);
            return (
              <span
                key={`pip-l-${row}`}
                className={`w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center border transition-colors ${
                  activeRow
                    ? 'bg-amber-400 text-slate-950 border-amber-200 ring-2 ring-amber-300/70'
                    : 'bg-slate-900/85 text-white/45 border-white/10'
                }`}
              >
                {row + 1}
              </span>
            );
          })}
        </div>

        {/* 4 Independent Reel Columns */}
        <div className="relative flex-1 grid grid-cols-4 gap-1 sm:gap-1.5 rounded-xl bg-slate-950/95 p-1.5 border border-amber-400/35 overflow-hidden">
          {/* Cylinder top/bottom curvature shading */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-black/75 via-black/30 to-transparent z-10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/75 via-black/30 to-transparent z-10"
          />

          {[0, 1, 2, 3].map((col) => {
            const colState = getColumnState(col);
            const isAnticipating = colState === 'anticipation';
            const showStaticCells =
              phase === 'idle' ||
              phase === 'settled' ||
              (phase === 'decelerating' && stoppedCols[col]);

            const finalCol = [0, 1, 2, 3].map((r) => normGrid[r][col]);
            const prevCol = [0, 1, 2, 3].map((r) => normPrevGrid[r][col]);
            const passCount = activeMotion.passThroughCounts[col];
            const decelDurationMs = activeMotion.delays[col];

            const loopStrip = [...prevCol, ...prevCol.slice().reverse()];
            const decelStrip = [
              ...finalCol,
              ...getPassThroughSymbols(spinId, col, passCount),
              ...prevCol,
            ];
            const decelFromPct = -((decelStrip.length - 4) / decelStrip.length) * 100;

            return (
              <div
                key={col}
                data-testid={`slot-reel-col-${col}`}
                data-state={colState}
                className={`relative h-[184px] sm:h-[224px] rounded-xl overflow-hidden border transition-colors ${
                  isAnticipating
                    ? 'border-amber-300 ring-2 ring-amber-400/90 bg-amber-500/15 animate-pulse'
                    : 'border-amber-300/15 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900'
                }`}
              >
                {showStaticCells ? (
                  <div className="h-full flex flex-col">
                    {[0, 1, 2, 3].map((row) => {
                      const sym = normGrid[row][col];
                      const isWinCell = isSettled && winCellSet.has(`${row}-${col}`);
                      const isDimCell = hasWinningLines && !isWinCell;

                      return (
                        <div
                          key={row}
                          data-testid={`slot-cell-${row}-${col}`}
                          data-symbol={sym}
                          data-winning={isWinCell ? 'true' : 'false'}
                          className={`relative h-[46px] sm:h-[56px] w-full flex items-center justify-center rounded-lg transition-all duration-200 ${
                            isWinCell
                              ? 'scale-105 ring-2 ring-amber-300/80 bg-amber-400/15 z-10'
                              : isDimCell
                                ? 'opacity-45'
                                : ''
                          }`}
                        >
                          <SlotSymbolSvg
                            symbol={sym}
                            className="w-8 h-8 sm:w-10 sm:h-10"
                            winning={isWinCell}
                            dimmed={isDimCell}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : phase === 'pending' ? (
                  <div
                    key={`loop-${spinId}-${col}`}
                    className="w-full h-[200%] flex flex-col will-change-transform"
                    style={{
                      animationName: 'slotReelLoop',
                      animationDuration: `${activeMotion.loopDurationMs}ms`,
                      animationTimingFunction: 'linear',
                      animationIterationCount: 'infinite',
                    }}
                  >
                    {loopStrip.map((sym, idx) => (
                      <div
                        key={idx}
                        className="h-[46px] sm:h-[56px] w-full shrink-0 flex items-center justify-center opacity-90"
                      >
                        <SlotSymbolSvg symbol={sym} className="w-8 h-8 sm:w-10 sm:h-10" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    key={`decel-${spinId}-${col}`}
                    data-pass-through={passCount}
                    data-duration-ms={decelDurationMs}
                    className="w-full flex flex-col will-change-transform"
                    style={{
                      height: `${(decelStrip.length / 4) * 100}%`,
                      '--slot-decel-from': `${decelFromPct}%`,
                      animationName: 'slotReelDecel',
                      animationDuration: `${decelDurationMs}ms`,
                      animationTimingFunction: 'cubic-bezier(0.22, 0.68, 0.26, 1.02)',
                      animationFillMode: 'forwards',
                    }}
                  >
                    {decelStrip.map((sym, idx) => (
                      <div
                        key={idx}
                        className="h-[46px] sm:h-[56px] w-full shrink-0 flex items-center justify-center"
                      >
                        <SlotSymbolSvg symbol={sym} className="w-8 h-8 sm:w-10 sm:h-10" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Overlaid SVG golden paylines when settled with winning lines */}
          {hasWinningLines ? (
            <svg
              viewBox="0 0 400 400"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full z-20"
            >
              {normWinningLines.map((line, idx) => {
                const pts = line.cells.map(([r, c]) => [
                  (Number(c) + 0.5) * 100,
                  (Number(r) + 0.5) * 100,
                ]);
                if (pts.length < 2) return null;
                const pointsAttr = pts.map(([x, y]) => `${x},${y}`).join(' ');
                const first = pts[0];
                const last = pts[pts.length - 1];

                return (
                  <g
                    key={`payline-${line.line_index}-${idx}`}
                    data-testid={`slot-payline-${line.line_index}`}
                  >
                    <polyline
                      points={pointsAttr}
                      fill="none"
                      stroke="rgba(251, 191, 36, 0.42)"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={pointsAttr}
                      fill="none"
                      stroke="#fef08a"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx={first[0]}
                      cy={first[1]}
                      r="6"
                      fill="#fef08a"
                      stroke="#b45309"
                      strokeWidth="2.5"
                    />
                    <circle
                      cx={last[0]}
                      cy={last[1]}
                      r="6"
                      fill="#fef08a"
                      stroke="#b45309"
                      strokeWidth="2.5"
                    />
                  </g>
                );
              })}
            </svg>
          ) : null}
        </div>

        {/* Right row payline pips (1..4) */}
        <div
          aria-hidden="true"
          className="pointer-events-none w-4 flex flex-col justify-around py-1 shrink-0"
        >
          {[0, 1, 2, 3].map((row) => {
            const activeRow = winRowSet.has(row);
            return (
              <span
                key={`pip-r-${row}`}
                className={`w-3.5 h-3.5 rounded-full text-[8px] font-black flex items-center justify-center border transition-colors ${
                  activeRow
                    ? 'bg-amber-400 text-slate-950 border-amber-200 ring-2 ring-amber-300/70'
                    : 'bg-slate-900/85 text-white/45 border-white/10'
                }`}
              >
                {row + 1}
              </span>
            );
          })}
        </div>
      </div>

      {/* Bottom casino marquee bulbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none flex items-center justify-between px-4 pt-1.5"
      >
        {MARQUEE_INDICES.map((idx) => (
          <span
            key={`bot-${idx}`}
            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
              hasWinningLines
                ? idx % 2 === 1
                  ? 'bg-amber-300 animate-pulse'
                  : 'bg-rose-400 animate-pulse'
                : isAnySpinning
                  ? idx % 2 === 1
                    ? 'bg-amber-200 animate-pulse'
                    : 'bg-amber-400/60'
                  : idx % 2 === 1
                    ? 'bg-amber-300/80'
                    : 'bg-amber-100/35'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

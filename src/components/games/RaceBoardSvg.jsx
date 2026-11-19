import React, { useId } from 'react';

export const RACE_LADDERS = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67 };
export const RACE_SNAKES = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73 };

const TILE_PALETTE = ['#e11d48', '#2563eb', '#059669', '#d97706'];
const BOARD_SIZE = 400;
const COLS = 10;
const ROWS = 10;
const CELL = BOARD_SIZE / COLS;
const TURN_ARC_RADIUS = 16.8;
const TURN_ARC_CIRCUMFERENCE = 2 * Math.PI * TURN_ARC_RADIUS;

export function getRaceCellCenter(cellNum, size = BOARD_SIZE) {
  const cell = size / COLS;
  const clamped = Math.max(1, Math.min(100, Number(cellNum) || 1));
  const idx = clamped - 1;
  const row = Math.floor(idx / COLS);
  const col = row % 2 === 0 ? idx % COLS : COLS - 1 - (idx % COLS);
  const displayRow = ROWS - 1 - row;
  return {
    x: col * cell + cell / 2,
    y: displayRow * cell + cell / 2,
  };
}

export function getLadderPathPoints(fromCell, toCell, steps = 10) {
  const fromPos = getRaceCellCenter(fromCell, BOARD_SIZE);
  const toPos = getRaceCellCenter(toCell, BOARD_SIZE);
  const count = Math.max(2, Math.floor(Number(steps) || 10));
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    points.push({
      x: Number((fromPos.x + (toPos.x - fromPos.x) * t).toFixed(2)),
      y: Number((fromPos.y + (toPos.y - fromPos.y) * t).toFixed(2)),
    });
  }
  return points;
}

export function getSnakePathPoints(fromCell, toCell, steps = 14) {
  const fromPos = getRaceCellCenter(fromCell, BOARD_SIZE);
  const toPos = getRaceCellCenter(toCell, BOARD_SIZE);
  const midX = (fromPos.x + toPos.x) / 2;
  const midY = (fromPos.y + toPos.y) / 2;
  const cp1x = midX + (toPos.y - fromPos.y) * 0.25;
  const cp1y = midY - (toPos.x - fromPos.x) * 0.25;
  const count = Math.max(2, Math.floor(Number(steps) || 14));
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const inv = 1 - t;
    points.push({
      x: Number((inv * inv * fromPos.x + 2 * inv * t * cp1x + t * t * toPos.x).toFixed(2)),
      y: Number((inv * inv * fromPos.y + 2 * inv * t * cp1y + t * t * toPos.y).toFixed(2)),
    });
  }
  return points;
}

function getShortTokenName(rawName) {
  const trimmed = String(rawName || 'Player').trim();
  const firstWord = trimmed.split(/\s+/)[0] || trimmed || 'Player';
  return firstWord.length > 8 ? `${firstWord.slice(0, 7)}…` : firstWord;
}

const StaticRaceBoardLayer = React.memo(function StaticRaceBoardLayer() {
  const cells = Array.from({ length: 100 }, (_, k) => {
    const num = k + 1;
    const idx = num - 1;
    const row = Math.floor(idx / COLS);
    const col = row % 2 === 0 ? idx % COLS : COLS - 1 - (idx % COLS);
    const displayRow = ROWS - 1 - row;
    const x = col * CELL;
    const y = displayRow * CELL;
    let bgColor = TILE_PALETTE[(row + col) % TILE_PALETTE.length];
    if (num === 100) bgColor = '#ca8a04';
    if (num === 1) bgColor = '#047857';

    return (
      <g key={num}>
        <rect x={x} y={y} width={CELL} height={CELL} fill={bgColor} />
        <rect
          x={x + 1.2}
          y={y + 1.2}
          width={CELL - 2.4}
          height={CELL * 0.4}
          rx="2.5"
          fill="rgba(255,255,255,0.16)"
        />
        <line
          x1={x}
          y1={y + CELL}
          x2={x}
          y2={y}
          stroke="rgba(255,255,255,0.32)"
          strokeWidth="1.2"
        />
        <line
          x1={x}
          y1={y}
          x2={x + CELL}
          y2={y}
          stroke="rgba(255,255,255,0.34)"
          strokeWidth="1.2"
        />
        <line
          x1={x + CELL}
          y1={y}
          x2={x + CELL}
          y2={y + CELL}
          stroke="rgba(15,23,42,0.34)"
          strokeWidth="1.2"
        />
        <line
          x1={x + CELL}
          y1={y + CELL}
          x2={x}
          y2={y + CELL}
          stroke="rgba(15,23,42,0.34)"
          strokeWidth="1.2"
        />
        {num === 100 ? (
          <rect
            x={x + 2}
            y={y + 2}
            width={CELL - 4}
            height={CELL - 4}
            rx="4"
            fill="none"
            stroke="#fef08a"
            strokeWidth="1.6"
          />
        ) : null}
        <text
          x={x + 3.2}
          y={y + 10.2}
          textAnchor="start"
          fill="#ffffff"
          stroke="rgba(15,23,42,0.9)"
          strokeWidth="2.2"
          style={{
            paintOrder: 'stroke',
            fontWeight: 800,
            fontSize: 9.8,
          }}
        >
          {num}
        </text>
        {num === 100 ? (
          <g transform={`translate(${x + CELL / 2} ${y + CELL / 2 + 4})`}>
            <path
              d="M -9 6 L -10.5 -4 L -4.5 1 L 0 -7 L 4.5 1 L 10.5 -4 L 9 6 Z"
              fill="#fde047"
              stroke="#78350f"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <rect x="-9" y="6" width="18" height="3.2" rx="1.2" fill="#fef08a" stroke="#78350f" strokeWidth="1" />
            <circle cx="0" cy="-7" r="1.5" fill="#e11d48" />
            <circle cx="-10.5" cy="-4" r="1.3" fill="#2563eb" />
            <circle cx="10.5" cy="-4" r="1.3" fill="#059669" />
          </g>
        ) : num === 1 ? (
          <g transform={`translate(${x + CELL / 2} ${y + CELL / 2 + 4})`}>
            <line x1="-6" y1="8.5" x2="-6" y2="-8.5" stroke="#fef08a" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="-6" cy="-9" r="1.7" fill="#fde047" />
            <path
              d="M -5 -8 L 8.5 -4.5 L 6.5 -0.5 L 9 3.5 L -5 1 Z"
              fill="#f43f5e"
              stroke="#ffffff"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <rect x="-4" y="-6.2" width="3.5" height="2.6" fill="#ffffff" opacity="0.85" />
            <rect x="0.5" y="-3.2" width="3.5" height="2.6" fill="#ffffff" opacity="0.85" />
          </g>
        ) : null}
      </g>
    );
  });

  const ladders = Object.entries(RACE_LADDERS).map(([from, to]) => {
    const fromPos = getRaceCellCenter(Number(from));
    const toPos = getRaceCellCenter(Number(to));
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const length = Math.sqrt(dx * dx + dy * dy);
    const halfWidth = CELL * 0.175;
    const rungSpacing = CELL * 0.35;
    const rungCount = Math.max(1, Math.floor(length / rungSpacing));

    return (
      <g
        key={`ladder-${from}`}
        transform={`translate(${fromPos.x.toFixed(2)} ${fromPos.y.toFixed(2)}) rotate(${angle.toFixed(2)})`}
      >
        <line
          x1="0"
          y1={-halfWidth}
          x2={length.toFixed(2)}
          y2={-halfWidth}
          stroke="rgba(15,23,42,0.58)"
          strokeWidth="6.4"
          strokeLinecap="round"
        />
        <line
          x1="0"
          y1={halfWidth}
          x2={length.toFixed(2)}
          y2={halfWidth}
          stroke="rgba(15,23,42,0.58)"
          strokeWidth="6.4"
          strokeLinecap="round"
        />
        {Array.from({ length: rungCount }, (_, j) => {
          const rx = ((j + 1) * length) / (rungCount + 1);
          return (
            <g key={j}>
              <line
                x1={rx.toFixed(2)}
                y1={-halfWidth}
                x2={rx.toFixed(2)}
                y2={halfWidth}
                stroke="rgba(15,23,42,0.56)"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
              <line
                x1={rx.toFixed(2)}
                y1={-halfWidth}
                x2={rx.toFixed(2)}
                y2={halfWidth}
                stroke="#f59e0b"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
              <line
                x1={rx.toFixed(2)}
                y1={(-halfWidth + 1.2).toFixed(2)}
                x2={rx.toFixed(2)}
                y2={(halfWidth - 1.2).toFixed(2)}
                stroke="#fef08a"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </g>
          );
        })}
        <line
          x1="0"
          y1={-halfWidth}
          x2={length.toFixed(2)}
          y2={-halfWidth}
          stroke="#f59e0b"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1="0"
          y1={halfWidth}
          x2={length.toFixed(2)}
          y2={halfWidth}
          stroke="#f59e0b"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1="1"
          y1={-halfWidth - 0.5}
          x2={Math.max(1, length - 1).toFixed(2)}
          y2={-halfWidth - 0.5}
          stroke="#fef9c3"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <line
          x1="1"
          y1={halfWidth - 0.5}
          x2={Math.max(1, length - 1).toFixed(2)}
          y2={halfWidth - 0.5}
          stroke="#fef9c3"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </g>
    );
  });

  const snakes = Object.entries(RACE_SNAKES).map(([from, to]) => {
    const fromPos = getRaceCellCenter(Number(from));
    const toPos = getRaceCellCenter(Number(to));
    const midX = (fromPos.x + toPos.x) / 2;
    const midY = (fromPos.y + toPos.y) / 2;
    const cp1x = midX + (toPos.y - fromPos.y) * 0.25;
    const cp1y = midY - (toPos.x - fromPos.x) * 0.25;
    const pathD = `M ${fromPos.x.toFixed(2)} ${fromPos.y.toFixed(2)} Q ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${toPos.x.toFixed(2)} ${toPos.y.toFixed(2)}`;

    return (
      <g key={`snake-${from}`}>
        <path
          d={pathD}
          fill="none"
          stroke="#064e3b"
          strokeWidth="10.8"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#10b981"
          strokeWidth="8.2"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#047857"
          strokeWidth="5.6"
          strokeDasharray="4.4 6.2"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#6ee7b7"
          strokeWidth="2.1"
          strokeDasharray="2.2 8.4"
          strokeLinecap="round"
          opacity="0.78"
        />
        <circle
          cx={toPos.x.toFixed(2)}
          cy={toPos.y.toFixed(2)}
          r="2.6"
          fill="#047857"
          stroke="#064e3b"
          strokeWidth="1"
        />
        <ellipse
          cx={fromPos.x.toFixed(2)}
          cy={fromPos.y.toFixed(2)}
          rx="8"
          ry="9.6"
          fill="#10b981"
          stroke="#064e3b"
          strokeWidth="1.6"
        />
        <ellipse
          cx={fromPos.x.toFixed(2)}
          cy={(fromPos.y - 3.2).toFixed(2)}
          rx="4.6"
          ry="2.8"
          fill="#34d399"
          opacity="0.65"
        />
        <circle cx={(fromPos.x - 2.8).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="2.4" fill="#fef08a" />
        <circle cx={(fromPos.x + 2.8).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="2.4" fill="#fef08a" />
        <circle cx={(fromPos.x - 2.8).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="1.2" fill="#0f172a" />
        <circle cx={(fromPos.x + 2.8).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="1.2" fill="#0f172a" />
        <circle cx={(fromPos.x - 3.3).toFixed(2)} cy={(fromPos.y - 2.8).toFixed(2)} r="0.5" fill="#ffffff" />
        <circle cx={(fromPos.x + 2.3).toFixed(2)} cy={(fromPos.y - 2.8).toFixed(2)} r="0.5" fill="#ffffff" />
        <path
          d={`M ${fromPos.x.toFixed(2)} ${(fromPos.y + 6).toFixed(2)} L ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} M ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} L ${(fromPos.x - 3.2).toFixed(2)} ${(fromPos.y + 16.4).toFixed(2)} M ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} L ${(fromPos.x + 3.2).toFixed(2)} ${(fromPos.y + 16.4).toFixed(2)}`}
          fill="none"
          stroke="#ef4444"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    );
  });

  return (
    <g data-testid="race-static-board-layer">
      {cells}
      {ladders}
      {snakes}
    </g>
  );
});

export default function RaceBoardSvg({
  players = [],
  animatingPositions = {},
  animatingCoords = {},
  currentTurnUserId = null,
  isPlaying = false,
  animatingPlayerId = null,
  turnRemainingSec = null,
  turnDurationSec = 15,
  compact = false,
}) {
  const rawSvgId = useId();
  const svgIdPrefix = rawSvgId.replace(/[^a-zA-Z0-9_-]/g, '');

  const resolvedPlayers = (Array.isArray(players) ? players : []).map((p, idx) => {
    const rawPos =
      animatingPositions && animatingPositions[p.user_id] !== undefined
        ? animatingPositions[p.user_id]
        : p.position;
    const displayPos = Math.max(1, Math.min(100, Number(rawPos) || 1));
    return { p, idx, displayPos };
  });

  const sortedForPaint = [...resolvedPlayers].sort((a, b) => {
    const aActive =
      String(a.p.user_id) === String(animatingPlayerId) ||
      (isPlaying && String(a.p.user_id) === String(currentTurnUserId));
    const bActive =
      String(b.p.user_id) === String(animatingPlayerId) ||
      (isPlaying && String(b.p.user_id) === String(currentTurnUserId));
    if (aActive === bActive) return a.idx - b.idx;
    return aActive ? 1 : -1;
  });

  return (
    <svg
      data-testid="race-board-svg"
      viewBox="0 0 400 400"
      className="block w-full aspect-square rounded-xl select-none bg-slate-950"
    >
      <defs>
        {resolvedPlayers.map(({ p, idx }) => (
          <clipPath key={p.id || p.user_id || idx} id={`${svgIdPrefix}-tok-${idx}`}>
            <circle cx="0" cy="0" r="11.5" />
          </clipPath>
        ))}
      </defs>

      <StaticRaceBoardLayer />

      {sortedForPaint.map(({ p, idx, displayPos }) => {
        const seatKey = p.seat_number || idx + 1;
        const customCoord = animatingCoords?.[p.user_id];
        const hasPathCoord =
          customCoord &&
          Number.isFinite(Number(customCoord.x)) &&
          Number.isFinite(Number(customCoord.y));

        let cx;
        let cy;
        if (hasPathCoord) {
          cx = Number(customCoord.x);
          cy = Number(customCoord.y);
        } else {
          const center = getRaceCellCenter(displayPos);
          const sameCell = resolvedPlayers.filter((item) => {
            const c = animatingCoords?.[item.p.user_id];
            const itemHasPath = c && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.y));
            return !itemHasPath && item.displayPos === displayPos;
          });
          const pidx = sameCell.findIndex((item) => item.p.user_id === p.user_id);
          let offsetX = 0;
          let offsetY = 0;
          if (sameCell.length > 1 && pidx >= 0) {
            const angle = (pidx / sameCell.length) * Math.PI * 2 - Math.PI / 2;
            const ringR = sameCell.length === 2 ? 8.5 : 10;
            offsetX = Math.cos(angle) * ringR;
            offsetY = Math.sin(angle) * ringR;
          }
          cx = center.x + offsetX;
          cy = center.y + offsetY;
        }

        const isResigned = Boolean(p.left_at);
        const isAnimating = String(animatingPlayerId) === String(p.user_id);
        const isCurrentTurn =
          Boolean(isPlaying) &&
          String(currentTurnUserId) === String(p.user_id);
        const initial = String(p.name || 'U').trim().slice(0, 1).toUpperCase() || 'U';
        const shortName = getShortTokenName(p.name);
        const pillWidth = Math.max(26, shortName.length * 4.7 + 8);
        const badgeY = cy > 366 ? -22 : 20;
        const badgeX = cx < 26 ? 8 : cx > 374 ? -8 : 0;

        const showTimerArc =
          Boolean(isCurrentTurn && !isResigned && !compact) &&
          turnRemainingSec !== null &&
          Number.isFinite(Number(turnRemainingSec));
        const safeDuration = Math.max(1, Number(turnDurationSec) || 15);
        const ratio = showTimerArc
          ? Math.max(0, Math.min(1, Number(turnRemainingSec) / safeDuration))
          : 0;
        const dashOffset = TURN_ARC_CIRCUMFERENCE * (1 - ratio);

        return (
          <g
            key={p.id || p.user_id || idx}
            data-testid={`race-token-${seatKey}`}
            style={{
              transform: `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`,
              transition: hasPathCoord ? 'transform 70ms linear' : 'transform 220ms ease-out',
            }}
            opacity={isResigned ? 0.45 : 1}
          >
            {showTimerArc ? (
              <g>
                <circle
                  cx="0"
                  cy="0"
                  r={TURN_ARC_RADIUS}
                  fill="none"
                  stroke="rgba(15,23,42,0.72)"
                  strokeWidth="3.2"
                />
                <circle
                  cx="0"
                  cy="0"
                  r={TURN_ARC_RADIUS}
                  fill="none"
                  stroke={Number(turnRemainingSec) <= 4 ? '#f43f5e' : '#22d3ee'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={TURN_ARC_CIRCUMFERENCE.toFixed(2)}
                  strokeDashoffset={dashOffset.toFixed(2)}
                  transform="rotate(-90)"
                />
              </g>
            ) : (isCurrentTurn || isAnimating) && !isResigned ? (
              <circle
                cx="0"
                cy="0"
                r="16"
                fill="none"
                stroke={p.color || '#fbbf24'}
                strokeWidth="2.4"
              />
            ) : null}

            <circle
              cx="0"
              cy="0"
              r="14"
              fill={isResigned ? '#ef4444' : p.color || '#ffffff'}
            />
            <circle cx="0" cy="0" r="12.2" fill="#ffffff" />
            <circle cx="0" cy="0" r="11.5" fill={p.color || '#1e293b'} />
            <text
              x="0"
              y="0.5"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              style={{ fontWeight: 900, fontSize: 10.5 }}
            >
              {initial}
            </text>
            {p.avatar_url ? (
              <image
                data-testid={`race-token-avatar-${seatKey}`}
                href={p.avatar_url}
                x="-11.5"
                y="-11.5"
                width="23"
                height="23"
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${svgIdPrefix}-tok-${idx})`}
              />
            ) : null}

            <g
              data-testid={`race-token-name-${seatKey}`}
              transform={`translate(${badgeX} ${badgeY})`}
            >
              <rect
                x={(-pillWidth / 2).toFixed(1)}
                y="-5.8"
                width={pillWidth.toFixed(1)}
                height="11.6"
                rx="4.6"
                fill="rgba(15,23,42,0.88)"
                stroke={p.color || '#e2e8f0'}
                strokeWidth="0.9"
              />
              <text
                x="0"
                y="0.3"
                textAnchor="middle"
                dominantBaseline="central"
                fill="#ffffff"
                style={{ fontWeight: 800, fontSize: 7.4 }}
              >
                {shortName}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

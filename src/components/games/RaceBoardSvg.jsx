import React, { useId } from 'react';

export const RACE_LADDERS = { 4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67 };
export const RACE_SNAKES = { 17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73 };

const TILE_PALETTE = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'];
const BOARD_SIZE = 400;
const COLS = 10;
const ROWS = 10;
const CELL = BOARD_SIZE / COLS;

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
    if (num === 100) bgColor = '#eab308';
    if (num === 1) bgColor = '#00c853';

    return (
      <g key={num}>
        <rect x={x} y={y} width={CELL} height={CELL} fill={bgColor} />
        <line
          x1={x}
          y1={y + CELL}
          x2={x}
          y2={y}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.2"
        />
        <line
          x1={x}
          y1={y}
          x2={x + CELL}
          y2={y}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.2"
        />
        <line
          x1={x + CELL}
          y1={y}
          x2={x + CELL}
          y2={y + CELL}
          stroke="rgba(0,0,0,0.22)"
          strokeWidth="1.2"
        />
        <line
          x1={x + CELL}
          y1={y + CELL}
          x2={x}
          y2={y + CELL}
          stroke="rgba(0,0,0,0.22)"
          strokeWidth="1.2"
        />
        <text
          x={x + 3.2}
          y={y + 10.5}
          textAnchor="start"
          fill="#ffffff"
          stroke="rgba(15,23,42,0.88)"
          strokeWidth="2.2"
          style={{
            paintOrder: 'stroke',
            fontWeight: 800,
            fontSize: 10.2,
          }}
        >
          {num}
        </text>
        {num === 100 ? (
          <text
            x={x + CELL / 2}
            y={y + CELL / 2 + 4}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ fontSize: 16 }}
          >
            🏆
          </text>
        ) : num === 1 ? (
          <text
            x={x + CELL / 2}
            y={y + CELL / 2 + 4}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ fontSize: 15 }}
          >
            🚀
          </text>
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
          stroke="rgba(15,23,42,0.52)"
          strokeWidth="6.2"
          strokeLinecap="round"
        />
        <line
          x1="0"
          y1={halfWidth}
          x2={length.toFixed(2)}
          y2={halfWidth}
          stroke="rgba(15,23,42,0.52)"
          strokeWidth="6.2"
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
                stroke="rgba(15,23,42,0.52)"
                strokeWidth="4.6"
                strokeLinecap="round"
              />
              <line
                x1={rx.toFixed(2)}
                y1={-halfWidth}
                x2={rx.toFixed(2)}
                y2={halfWidth}
                stroke="#fde047"
                strokeWidth="3.1"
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
          stroke="#fde047"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <line
          x1="0"
          y1={halfWidth}
          x2={length.toFixed(2)}
          y2={halfWidth}
          stroke="#fde047"
          strokeWidth="4.2"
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
          strokeWidth="10.2"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#10b981"
          strokeWidth="7.8"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="#047857"
          strokeWidth="5.2"
          strokeDasharray="4.8 7.2"
          strokeLinecap="round"
        />
        <ellipse
          cx={fromPos.x.toFixed(2)}
          cy={fromPos.y.toFixed(2)}
          rx="7.8"
          ry="9.6"
          fill="#10b981"
          stroke="#064e3b"
          strokeWidth="1.6"
        />
        <circle cx={(fromPos.x - 2.6).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="2.3" fill="#ffffff" />
        <circle cx={(fromPos.x + 2.6).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="2.3" fill="#ffffff" />
        <circle cx={(fromPos.x - 2.6).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="1.15" fill="#0f172a" />
        <circle cx={(fromPos.x + 2.6).toFixed(2)} cy={(fromPos.y - 2.2).toFixed(2)} r="1.15" fill="#0f172a" />
        <path
          d={`M ${fromPos.x.toFixed(2)} ${(fromPos.y + 5.8).toFixed(2)} L ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} M ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} L ${(fromPos.x - 3.4).toFixed(2)} ${(fromPos.y + 16.5).toFixed(2)} M ${fromPos.x.toFixed(2)} ${(fromPos.y + 13).toFixed(2)} L ${(fromPos.x + 3.4).toFixed(2)} ${(fromPos.y + 16.5).toFixed(2)}`}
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
  currentTurnUserId = null,
  isPlaying = false,
  animatingPlayerId = null,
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

  return (
    <svg
      data-testid="race-board-svg"
      viewBox="0 0 400 400"
      className="block w-full aspect-square rounded-xl select-none bg-slate-950"
    >
      <defs>
        {resolvedPlayers.map(({ p, idx }) => (
          <clipPath key={p.id || p.user_id || idx} id={`${svgIdPrefix}-tok-${idx}`}>
            <circle cx="0" cy="0" r="10.5" />
          </clipPath>
        ))}
      </defs>

      <StaticRaceBoardLayer />

      {resolvedPlayers.map(({ p, idx, displayPos }) => {
        const center = getRaceCellCenter(displayPos);
        const sameCell = resolvedPlayers.filter((item) => item.displayPos === displayPos);
        const pidx = sameCell.findIndex((item) => item.p.user_id === p.user_id);
        let offsetX = 0;
        let offsetY = 0;
        if (sameCell.length > 1) {
          const angle = (pidx / sameCell.length) * Math.PI * 2 - Math.PI / 2;
          const ringR = 9;
          offsetX = Math.cos(angle) * ringR;
          offsetY = Math.sin(angle) * ringR;
        }
        const cx = center.x + offsetX;
        const cy = center.y + offsetY;
        const isResigned = Boolean(p.left_at);
        const isAnimating = String(animatingPlayerId) === String(p.user_id);
        const isCurrentTurn =
          Boolean(isPlaying) &&
          String(currentTurnUserId) === String(p.user_id);
        const initial = String(p.name || 'U').trim().slice(0, 1).toUpperCase() || 'U';

        return (
          <g
            key={p.id || p.user_id || idx}
            data-testid={`race-token-${p.seat_number || idx + 1}`}
            style={{
              transform: `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`,
              transition: 'transform 220ms ease-out',
            }}
            opacity={isResigned ? 0.45 : 1}
          >
            {(isCurrentTurn || isAnimating) && !isResigned ? (
              <circle
                cx="0"
                cy="0"
                r="15.5"
                fill="none"
                stroke={p.color || '#fbbf24'}
                strokeWidth="2.4"
              />
            ) : null}
            <circle
              cx="0"
              cy="0"
              r="13"
              fill={isResigned ? '#ef4444' : p.color || '#ffffff'}
            />
            <circle cx="0" cy="0" r="11.4" fill="#ffffff" />
            <circle cx="0" cy="0" r="10.5" fill={p.color || '#1e293b'} />
            <text
              x="0"
              y="0.5"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              style={{ fontWeight: 900, fontSize: 10 }}
            >
              {initial}
            </text>
            {p.avatar_url ? (
              <image
                data-testid={`race-token-avatar-${p.seat_number || idx + 1}`}
                href={p.avatar_url}
                x="-10.5"
                y="-10.5"
                width="21"
                height="21"
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${svgIdPrefix}-tok-${idx})`}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

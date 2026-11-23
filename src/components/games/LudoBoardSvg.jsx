import React, { useId, useMemo } from 'react';
import {
  LUDO_BOARD_SIZE,
  LUDO_CELL_SIZE,
  LUDO_PERSONAL_TARGET,
  LUDO_RETIRED_POS,
  PLAYER_COLORS,
  PLAYER_DARK_COLORS,
  TRACK_CELLS,
  SAFE_SQUARES,
  START_POSITIONS,
  HOME_ENTRY_ARROW_CELLS,
  HOME_COLUMNS,
  HOME_BASES,
  getPieceStackOffset,
  normalizeColorIndex,
  getPlayerColorIndex,
  getRelativeVisualSeat,
  getEffectiveTeam,
  getControlledPlayer,
  getPieceBoardCoords,
  evaluateMoveHints,
} from '@/components/room/ludoUtils';

const HOME_RECTS = [
  { r: 9, c: 0, w: 6, h: 6 }, // 0: bottom-left
  { r: 9, c: 9, w: 6, h: 6 }, // 1: bottom-right
  { r: 0, c: 9, w: 6, h: 6 }, // 2: top-right
  { r: 0, c: 0, w: 6, h: 6 }, // 3: top-left
];

const HOME_PALETTE = [
  { grad1: '#f43f5e', grad2: '#b91c1c', ring: '#ef4444', soft: '#fecdd3', lane1: '#fb7185', lane2: '#dc2626' }, // Red
  { grad1: '#60a5fa', grad2: '#1d4ed8', ring: '#3b82f6', soft: '#bfdbfe', lane1: '#60a5fa', lane2: '#2563eb' }, // Blue
  { grad1: '#fbbf24', grad2: '#b45309', ring: '#f59e0b', soft: '#fde68a', lane1: '#fbbf24', lane2: '#d97706' }, // Amber
  { grad1: '#34d399', grad2: '#15803d', ring: '#22c55e', soft: '#bbf7d0', lane1: '#4ade80', lane2: '#16a34a' }, // Green
];

const ARROW_DIRS = ['up', 'left', 'down', 'right'];

const VICTORY_TRIANGLES = [
  '240,360 360,360 300,300', // 0: bottom
  '360,240 360,360 300,300', // 1: right
  '240,240 360,240 300,300', // 2: top
  '240,240 240,360 300,300', // 3: left
];

const TEAM_CORNER_POS = [
  { x: 24, y: 576 }, // 0: bottom-left
  { x: 576, y: 576 }, // 1: bottom-right
  { x: 576, y: 24 }, // 2: top-right
  { x: 24, y: 24 }, // 3: top-left
];

function getArrowPath(cx, cy, dir) {
  const s = 5.4;
  const l = 13.5;
  if (dir === 'up') {
    return `M ${cx} ${cy - l} L ${cx - s * 2} ${cy} L ${cx - s} ${cy} L ${cx - s} ${cy + l} L ${cx + s} ${cy + l} L ${cx + s} ${cy} L ${cx + s * 2} ${cy} Z`;
  }
  if (dir === 'down') {
    return `M ${cx} ${cy + l} L ${cx - s * 2} ${cy} L ${cx - s} ${cy} L ${cx - s} ${cy - l} L ${cx + s} ${cy - l} L ${cx + s} ${cy} L ${cx + s * 2} ${cy} Z`;
  }
  if (dir === 'left') {
    return `M ${cx - l} ${cy} L ${cx} ${cy - s * 2} L ${cx} ${cy - s} L ${cx + l} ${cy - s} L ${cx + l} ${cy + s} L ${cx} ${cy + s} L ${cx} ${cy + s * 2} Z`;
  }
  return `M ${cx + l} ${cy} L ${cx} ${cy - s * 2} L ${cx} ${cy - s} L ${cx - l} ${cy - s} L ${cx - l} ${cy + s} L ${cx} ${cy + s} L ${cx} ${cy + s * 2} Z`;
}

function getStarPath(cx, cy, outerR = 11.5, innerR = 4.9) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

function getStarburstPath(outerR = 34, innerR = 14, spikes = 8) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    pts.push(`${(Math.cos(angle) * r).toFixed(1)},${(Math.sin(angle) * r).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

export const PIECE_SHAPE_NAMES = ['crown', 'shield', 'sun', 'diamond'];

export const TOKEN_RICH_PALETTE = [
  {
    highlight: '#dc2626',
    mid: '#b91c1c',
    deep: '#7f1d1d',
    ink: '#2b0505',
    rim: '#fecaca',
    accent: '#fde047',
    accentStroke: '#450a0a',
  },
  {
    highlight: '#2563eb',
    mid: '#1d4ed8',
    deep: '#172554',
    ink: '#06102b',
    rim: '#bfdbfe',
    accent: '#ffffff',
    accentStroke: '#172554',
  },
  {
    highlight: '#d97706',
    mid: '#b45309',
    deep: '#78350f',
    ink: '#290f02',
    rim: '#fde68a',
    accent: '#fef08a',
    accentStroke: '#451a03',
  },
  {
    highlight: '#16a34a',
    mid: '#15803d',
    deep: '#14532d',
    ink: '#02200e',
    rim: '#bbf7d0',
    accent: '#ecfdf5',
    accentStroke: '#052e16',
  },
];

const TARGET_BRACKET_PATH =
  'M -15 -7.5 L -15 -15 L -7.5 -15 M 7.5 -15 L 15 -15 L 15 -7.5 M 15 7.5 L 15 15 L 7.5 15 M -7.5 15 L -15 15 L -15 7.5';

function getSculptedTokenPath(cIdx) {
  if (cIdx === 0) {
    // 0: Royal Crown Pawn
    return 'M -13.2 11.2 C -13.2 14.2 13.2 14.2 13.2 11.2 L 11.2 6.2 L 14.2 -5.5 L 6.6 -0.8 L 0 -14.2 L -6.6 -0.8 L -14.2 -5.5 L -11.2 6.2 Z';
  }
  if (cIdx === 1) {
    // 1: Hexagonal Royal Shield
    return 'M 0 -15.2 L 13.8 -9.2 L 12.2 3.2 C 10.8 9.8 5.0 13.8 0 16.0 C -5.0 13.8 -10.8 9.8 -12.2 3.2 L -13.8 -9.2 Z';
  }
  if (cIdx === 2) {
    // 2: 8-Point Scalloped Sunburst Medallion
    return getStarburstPath(15.8, 10.8, 8);
  }
  // 3: Faceted Emerald Diamond Gem
  return 'M 0 -16.4 L 13.2 0 L 0 16.4 L -13.2 0 Z';
}

function SculptedTokenGraphic({ cIdx = 0, bodyFill, compact = false }) {
  const idx = normalizeColorIndex(cIdx);
  const pal = TOKEN_RICH_PALETTE[idx] || TOKEN_RICH_PALETTE[0];
  const shapeD = getSculptedTokenPath(idx);

  return (
    <>
      <path d={shapeD} fill="none" stroke={pal.ink} strokeWidth="6.0" strokeLinejoin="round" />
      <path d={shapeD} fill={bodyFill} stroke={pal.rim} strokeWidth="1.35" strokeLinejoin="round" />
      {idx === 0 ? (
        <>
          <path
            d="M -9.2 7.2 Q 0 9.4 9.2 7.2 L 8.2 10.3 Q 0 12.2 -8.2 10.3 Z"
            fill={pal.accent}
            stroke={pal.accentStroke}
            strokeWidth="0.8"
          />
          {!compact ? (
            <path
              d="M 0 -4.2 L 3.1 0.2 L 0 4.5 L -3.1 0.2 Z"
              fill={pal.accent}
              stroke={pal.accentStroke}
              strokeWidth="0.7"
            />
          ) : null}
          <circle cx="-13.2" cy="-5.2" r="1.4" fill={pal.accent} />
          <circle cx="0" cy="-13.4" r="1.6" fill={pal.accent} />
          <circle cx="13.2" cy="-5.2" r="1.4" fill={pal.accent} />
        </>
      ) : idx === 1 ? (
        <>
          <path
            d="M 0 -13.0 L 11.4 -8.0 L 10.4 -2.2 L -10.4 -2.2 L -11.4 -8.0 Z"
            fill="rgba(15,23,42,0.18)"
          />
          <path
            d={getStarPath(0, 1.2, compact ? 4.8 : 5.2, compact ? 2.1 : 2.3)}
            fill={pal.accent}
            stroke={pal.accentStroke}
            strokeWidth="0.8"
          />
        </>
      ) : idx === 2 ? (
        <>
          <circle cx="0" cy="0" r={compact ? 5.2 : 5.6} fill={pal.accentStroke} stroke={pal.rim} strokeWidth="1.2" />
          <path d={getStarPath(0, 0, compact ? 3.5 : 3.9, compact ? 1.6 : 1.8)} fill={pal.accent} />
        </>
      ) : (
        <>
          <path d="M 0 -13.6 L -10.2 0 L 0 -1 Z" fill="rgba(255,255,255,0.12)" />
          <path d="M 0 -13.6 L 10.2 0 L 0 -1 Z" fill="rgba(2,6,23,0.18)" />
          <path
            d={getStarPath(0, 0, compact ? 4.2 : 4.6, compact ? 1.8 : 2.0)}
            fill={pal.accent}
            stroke={pal.accentStroke}
            strokeWidth="0.75"
          />
        </>
      )}
    </>
  );
}

export function LudoPieceGlyph({ colorIdx = 0, size = 14, className = '' }) {
  const idx = normalizeColorIndex(colorIdx);
  const pal = TOKEN_RICH_PALETTE[idx] || TOKEN_RICH_PALETTE[0];
  return (
    <svg
      viewBox="-20 -20 40 40"
      width={size}
      height={size}
      data-piece-shape={PIECE_SHAPE_NAMES[idx]}
      className={`inline-block shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      <SculptedTokenGraphic cIdx={idx} bodyFill={pal.mid} compact />
    </svg>
  );
}

function renderHintBadge(hints) {
  if (!hints) return null;

  if (hints.finishes) {
    return (
      <g transform="translate(12, -12)">
        <circle cx="0" cy="0" r="8.2" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.6" />
        <path
          d="M -4.2 3 L -5 -2.2 L -1.8 0.4 L 0 -3.6 L 1.8 0.4 L 5 -2.2 L 4.2 3 Z"
          fill="#fde047"
          stroke="#92400e"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (hints.canBump) {
    return (
      <g transform="translate(12, -12)">
        <circle cx="0" cy="0" r="8.2" fill="#e11d48" stroke="#ffffff" strokeWidth="1.4" />
        <circle cx="0" cy="0" r="3.4" fill="none" stroke="#fef08a" strokeWidth="1.2" />
        <line x1="-5.2" y1="0" x2="-2.2" y2="0" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="2.2" y1="0" x2="5.2" y2="0" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="0" y1="-5.2" x2="0" y2="-2.2" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="0" y1="2.2" x2="0" y2="5.2" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
      </g>
    );
  }

  if (hints.wrapsLocked) {
    return (
      <g transform="translate(12, -12)">
        <circle cx="0" cy="0" r="8.2" fill="#b45309" stroke="#fde68a" strokeWidth="1.4" />
        <path
          d="M -3.6 -0.8 A 3.8 3.8 0 1 1 -1.2 3.5"
          fill="none"
          stroke="#fef9c3"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <polygon points="-4.6,-2.4 -1.6,-1.6 -3.8,0.8" fill="#fef9c3" />
      </g>
    );
  }

  if (hints.landsSafe) {
    return (
      <g transform="translate(12, -12)">
        <circle cx="0" cy="0" r="8.2" fill="#059669" stroke="#ecfdf5" strokeWidth="1.4" />
        <path d={getStarPath(0, 0.3, 4.6, 2.1)} fill="#fef08a" />
      </g>
    );
  }

  if (hints.entersHome) {
    return (
      <g transform="translate(12, -12)">
        <circle cx="0" cy="0" r="8.2" fill="#0284c7" stroke="#e0f2fe" strokeWidth="1.4" />
        <path
          d="M -3.5 1.5 L 0 -2.6 L 3.5 1.5 M 0 -2.2 L 0 3.6"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  return null;
}

export default function LudoBoardSvg({
  players = [],
  viewerUserId = null,
  maxPlayers = 4,
  teamMode = false,
  gameVariant = 'classic',
  currentTurnUserId = null,
  controlledUserId = null,
  isPlaying = false,
  movablePieces = [],
  selectedPiece = null,
  lastRoll = null,
  animatingCoords = {},
  bumpEffect = null,
  unlockEffect = null,
  sixFlash = false,
  compact = false,
  onPieceClick = null,
}) {
  const rawId = useId();
  const svgId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const visiblePlayers = useMemo(() => {
    const list = Array.isArray(players) ? players : [];
    return list.filter((p) => p && !p.refunded_at && (teamMode || !p.left_at));
  }, [players, teamMode]);

  const effectiveMax = useMemo(() => {
    const m = Number(maxPlayers);
    if (Number.isFinite(m) && m >= 2 && m <= 4) return m;
    return 4;
  }, [maxPlayers]);

  const viewerCornerOffset = useMemo(() => {
    if (!viewerUserId) return 0;
    const viewer = visiblePlayers.find((p) => String(p.user_id) === String(viewerUserId));
    return viewer ? getPlayerColorIndex(viewer, effectiveMax) : 0;
  }, [visiblePlayers, viewerUserId, effectiveMax]);

  // Map each visual quadrant (0..3) to its occupying player & canonical color index
  const visualSeatMap = useMemo(() => {
    const byVisual = new Map();
    for (const p of visiblePlayers) {
      const vIdx = getRelativeVisualSeat(p, visiblePlayers, viewerUserId, effectiveMax);
      byVisual.set(vIdx, p);
    }
    return byVisual;
  }, [visiblePlayers, viewerUserId, effectiveMax]);

  const visualColors = useMemo(() => {
    return [0, 1, 2, 3].map((vIdx) => {
      const occupant = visualSeatMap.get(vIdx);
      if (occupant) return getPlayerColorIndex(occupant, effectiveMax);
      return normalizeColorIndex(vIdx + viewerCornerOffset);
    });
  }, [visualSeatMap, effectiveMax, viewerCornerOffset]);

  // Resolve whose pieces are currently controllable (handles 2v2 Teammate Help)
  const effectiveControlledPlayer = useMemo(() => {
    if (controlledUserId) {
      const explicit = visiblePlayers.find((p) => String(p.user_id) === String(controlledUserId));
      if (explicit) return explicit;
    }
    if (currentTurnUserId) {
      const turnPlayer = visiblePlayers.find((p) => String(p.user_id) === String(currentTurnUserId));
      if (turnPlayer) {
        return getControlledPlayer(turnPlayer, visiblePlayers, {
          game_variant: gameVariant,
          team_mode: teamMode,
          max_players: effectiveMax,
        });
      }
    }
    if (viewerUserId) {
      return visiblePlayers.find((p) => String(p.user_id) === String(viewerUserId)) || null;
    }
    return visiblePlayers[0] || null;
  }, [controlledUserId, currentTurnUserId, viewerUserId, visiblePlayers, gameVariant, teamMode, effectiveMax]);

  const activeTurnVisualIndices = useMemo(() => {
    const set = new Set();
    if (!isPlaying) return set;
    for (const [vIdx, p] of visualSeatMap.entries()) {
      const uid = String(p.user_id);
      if (
        (currentTurnUserId && uid === String(currentTurnUserId)) ||
        (effectiveControlledPlayer && uid === String(effectiveControlledPlayer.user_id))
      ) {
        set.add(vIdx);
      }
    }
    return set;
  }, [isPlaying, visualSeatMap, currentTurnUserId, effectiveControlledPlayer]);

  // Flash Mode locked home lanes
  const lockedLanes = useMemo(() => {
    const set = new Set();
    if (gameVariant !== 'flash') return set;

    if (visiblePlayers.length === 0) {
      if (compact) {
        set.add(0);
        set.add(1);
        set.add(2);
        set.add(3);
      }
      return set;
    }

    for (const [vIdx, p] of visualSeatMap.entries()) {
      if (p.left_at || p.refunded_at) continue;
      const finishedCount = Number(p.pieces_finished || 0);
      if (!p.has_captured && finishedCount < LUDO_PERSONAL_TARGET.flash) {
        set.add(vIdx);
      }
    }
    return set;
  }, [gameVariant, visiblePlayers.length, visualSeatMap, compact]);

  // Resolve unlock celebration geometry index (accepts { geometryIdx }, { userId }, or { colorIdx })
  const unlockGeometryIdx = useMemo(() => {
    if (!unlockEffect) return null;
    if (Number.isInteger(unlockEffect.geometryIdx)) {
      return normalizeColorIndex(unlockEffect.geometryIdx);
    }
    if (unlockEffect.userId) {
      const p = visiblePlayers.find((pl) => String(pl.user_id) === String(unlockEffect.userId));
      if (p) return getRelativeVisualSeat(p, visiblePlayers, viewerUserId, effectiveMax);
    }
    if (Number.isInteger(unlockEffect.colorIdx)) {
      const targetColor = normalizeColorIndex(unlockEffect.colorIdx);
      const foundIdx = visualColors.indexOf(targetColor);
      if (foundIdx !== -1) return foundIdx;
    }
    return null;
  }, [unlockEffect, visiblePlayers, viewerUserId, effectiveMax, visualColors]);

  // Destination preview markers with tactical hints
  const movePreviews = useMemo(() => {
    const rollNum = Number(lastRoll || 0);
    if (
      !isPlaying ||
      !effectiveControlledPlayer ||
      !Array.isArray(movablePieces) ||
      movablePieces.length === 0 ||
      rollNum < 1 ||
      rollNum > 6
    ) {
      return [];
    }

    const sessionCtx = {
      game_variant: gameVariant,
      team_mode: teamMode,
      max_players: effectiveMax,
    };

    const byTargetCell = new Map();
    for (const pieceNum of movablePieces) {
      const hints = evaluateMoveHints(
        effectiveControlledPlayer,
        pieceNum,
        rollNum,
        visiblePlayers,
        sessionCtx
      );
      if (hints.nextPos === null) continue;

      const pieceKey = `piece${pieceNum}`;
      const coords = getPieceBoardCoords(
        { ...effectiveControlledPlayer, [pieceKey]: hints.nextPos },
        pieceNum - 1,
        visiblePlayers,
        viewerUserId,
        effectiveMax
      );
      if (!coords || coords.isRetired) continue;

      const cellKey = `${Math.round(coords.x)}_${Math.round(coords.y)}`;
      const priority =
        (hints.finishes ? 50 : 0) +
        (hints.canBump ? 40 : 0) +
        (hints.wrapsLocked ? 30 : 0) +
        (hints.landsSafe ? 20 : 0) +
        (hints.entersHome ? 10 : 0);

      const existing = byTargetCell.get(cellKey);
      if (!existing || priority > existing.priority) {
        byTargetCell.set(cellKey, {
          pieceNum,
          x: coords.x,
          y: coords.y,
          colorIdx: coords.colorIdx,
          hints,
          priority,
        });
      }
    }

    return Array.from(byTargetCell.values());
  }, [
    isPlaying,
    effectiveControlledPlayer,
    movablePieces,
    lastRoll,
    gameVariant,
    teamMode,
    effectiveMax,
    visiblePlayers,
    viewerUserId,
  ]);

  // Build renderable pieces with stacking offsets & paint order
  const renderedPieces = useMemo(() => {
    const rawItems = [];
    for (const player of visiblePlayers) {
      const pieces = [player.piece1, player.piece2, player.piece3, player.piece4];
      for (let pieceIdx = 0; pieceIdx < 4; pieceIdx += 1) {
        const pos = pieces[pieceIdx];
        if (pos === LUDO_RETIRED_POS || Number(pos) === LUDO_RETIRED_POS) continue;
        const coords = getPieceBoardCoords(
          player,
          pieceIdx,
          visiblePlayers,
          viewerUserId,
          effectiveMax
        );
        if (!coords || coords.isRetired) continue;

        const pieceNum = pieceIdx + 1;
        const animKeyDash = `${player.user_id}-${pieceNum}`;
        const animKeyColon = `${player.user_id}:${pieceNum}`;
        const customAnim = animatingCoords?.[animKeyDash] || animatingCoords?.[animKeyColon] || null;
        const isAnimating = Boolean(
          customAnim &&
            Number.isFinite(Number(customAnim.x)) &&
            Number.isFinite(Number(customAnim.y))
        );

        const isControlledOwner =
          Boolean(effectiveControlledPlayer) &&
          String(player.user_id) === String(effectiveControlledPlayer.user_id);
        const isMovable =
          Boolean(isPlaying) &&
          isControlledOwner &&
          Array.isArray(movablePieces) &&
          movablePieces.includes(pieceNum);
        const isSelected = isMovable && Number(selectedPiece) === pieceNum;
        const isTurnOwner =
          Boolean(isPlaying) &&
          (String(player.user_id) === String(currentTurnUserId) || isControlledOwner);

        rawItems.push({
          key: `${player.user_id}-${pieceNum}`,
          player,
          pieceIdx,
          pieceNum,
          coords,
          customAnim,
          isAnimating,
          isMovable,
          isSelected,
          isTurnOwner,
        });
      }
    }

    // Group non-animating track/lane pieces sharing the same cell
    const cellGroups = new Map();
    for (const item of rawItems) {
      if (item.isAnimating || item.coords.zone === 'base' || item.coords.zone === 'finished') {
        item.stackIndex = 0;
        item.stackSize = 1;
        item.showStackBadge = false;
        continue;
      }
      const key = `${Math.round(item.coords.x)}_${Math.round(item.coords.y)}`;
      if (!cellGroups.has(key)) cellGroups.set(key, []);
      cellGroups.get(key).push(item);
    }

    for (const group of cellGroups.values()) {
      // Put movable / turn pieces on top of stack so they are easy to see & tap
      group.sort((a, b) => {
        const aPri = (a.isSelected ? 4 : 0) + (a.isMovable ? 2 : 0) + (a.isTurnOwner ? 1 : 0);
        const bPri = (b.isSelected ? 4 : 0) + (b.isMovable ? 2 : 0) + (b.isTurnOwner ? 1 : 0);
        return aPri - bPri;
      });
      const total = group.length;
      group.forEach((item, idx) => {
        item.stackIndex = idx;
        item.stackSize = total;
        item.showStackBadge = total > 1 && idx === total - 1;
      });
    }

    // Final paint order: base/static -> turn pieces -> movable -> selected -> animating on top
    rawItems.sort((a, b) => {
      const score = (x) =>
        (x.isAnimating ? 100 : 0) +
        (x.isSelected ? 40 : 0) +
        (x.isMovable ? 25 : 0) +
        (x.isTurnOwner ? 10 : 0) +
        (x.coords.isFinished ? -5 : 0);
      return score(a) - score(b);
    });

    return rawItems;
  }, [
    visiblePlayers,
    viewerUserId,
    effectiveMax,
    animatingCoords,
    effectiveControlledPlayer,
    isPlaying,
    movablePieces,
    selectedPiece,
    currentTurnUserId,
  ]);

  const startIndexByTrackCell = useMemo(() => {
    const map = new Map();
    START_POSITIONS.forEach((trackIdx, vIdx) => {
      map.set(trackIdx, vIdx);
    });
    return map;
  }, []);

  const arrowCellKeySet = useMemo(
    () => new Set(HOME_ENTRY_ARROW_CELLS.map(([r, c]) => `${r}_${c}`)),
    []
  );

  return (
    <svg
      data-testid="ludo-board-svg"
      viewBox={`0 0 ${LUDO_BOARD_SIZE} ${LUDO_BOARD_SIZE}`}
      className="block w-full h-full aspect-square rounded-2xl select-none"
      role="img"
      aria-label="Ludo game board"
    >
      <style>{`
        @keyframes ludoBoardPulseOpacity {
          0%, 100% { opacity: 0.38; }
          50% { opacity: 0.96; }
        }
        @keyframes ludoBoardMarkerPulse {
          0%, 100% { transform: scale(0.92); opacity: 0.72; }
          50% { transform: scale(1.1); opacity: 1; }
        }
        @keyframes ludoBoardBurstRing {
          0% { transform: scale(0.28); opacity: 1; }
          70% { transform: scale(1.22); opacity: 0.85; }
          100% { transform: scale(1.58); opacity: 0; }
        }
        @keyframes ludoBoardSixFlash {
          0%, 100% { opacity: 0.42; }
          50% { opacity: 1; }
        }
      `}</style>

      <defs>
        <radialGradient id={`${svgId}-bg`} cx="50%" cy="50%" r="68%">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0b1120" />
        </radialGradient>

        <linearGradient id={`${svgId}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>

        {HOME_PALETTE.map((pal, idx) => (
          <React.Fragment key={idx}>
            <linearGradient id={`${svgId}-home-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={pal.grad1} />
              <stop offset="100%" stopColor={pal.grad2} />
            </linearGradient>
            <linearGradient id={`${svgId}-lane-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={pal.lane1} />
              <stop offset="100%" stopColor={pal.lane2} />
            </linearGradient>
            <radialGradient id={`${svgId}-piece-${idx}`} cx="34%" cy="26%" r="74%">
              <stop offset="0%" stopColor={TOKEN_RICH_PALETTE[idx].highlight} />
              <stop offset="52%" stopColor={TOKEN_RICH_PALETTE[idx].mid} />
              <stop offset="100%" stopColor={TOKEN_RICH_PALETTE[idx].deep} />
            </radialGradient>
          </React.Fragment>
        ))}

        {/* Diagonal lock stripes for Flash locked home lanes */}
        <pattern
          id={`${svgId}-lock-stripes`}
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="10" height="10" fill="rgba(15,23,42,0.34)" />
          <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(251,191,36,0.34)" strokeWidth="4" />
        </pattern>
      </defs>

      {/* Luxury royal slate background */}
      <rect
        x="0"
        y="0"
        width={LUDO_BOARD_SIZE}
        height={LUDO_BOARD_SIZE}
        rx="16"
        fill={`url(#${svgId}-bg)`}
      />

      {/* 4 Corner Home Bases */}
      {HOME_RECTS.map((rect, vIdx) => {
        const cIdx = visualColors[vIdx];
        const x = rect.c * LUDO_CELL_SIZE;
        const y = rect.r * LUDO_CELL_SIZE;
        const w = rect.w * LUDO_CELL_SIZE;
        const h = rect.h * LUDO_CELL_SIZE;
        const cx = x + w / 2;
        const cy = y + h / 2;
        const isActiveHome = activeTurnVisualIndices.has(vIdx);
        const occupant = visualSeatMap.get(vIdx);
        const teamLetter = teamMode && occupant ? getEffectiveTeam(occupant) : null;
        const teamBadgePos = TEAM_CORNER_POS[vIdx];

        return (
          <g key={`home-${vIdx}`}>
            {/* Outer corner color slab */}
            <rect
              x={x + 2}
              y={y + 2}
              width={w - 4}
              height={h - 4}
              rx="14"
              fill={`url(#${svgId}-home-${cIdx})`}
              opacity={isPlaying && !isActiveHome ? 0.84 : 1}
              stroke="rgba(15,23,42,0.55)"
              strokeWidth="2"
            />
            {/* Top metallic gloss sheen */}
            <rect
              x={x + 6}
              y={y + 6}
              width={w - 12}
              height={h * 0.28}
              rx="10"
              fill="rgba(255,255,255,0.14)"
            />
            {/* Inner luminous pearl-ivory yard sanctuary for razor-sharp sculpted token contrast */}
            <rect
              x={x + 22}
              y={y + 22}
              width={w - 44}
              height={h - 44}
              rx="18"
              fill="#f8fafc"
              stroke={PLAYER_DARK_COLORS[cIdx]}
              strokeWidth="2.6"
            />
            {/* Decorative inner emblem ring */}
            <circle
              cx={cx}
              cy={cy}
              r="76"
              fill={PLAYER_COLORS[cIdx]}
              fillOpacity="0.08"
              stroke={PLAYER_COLORS[cIdx]}
              strokeOpacity="0.24"
              strokeWidth="1.5"
            />

            {/* 4 piece home-base pedestals aligned with HOME_BASES[vIdx] */}
            {HOME_BASES[vIdx].map(([bRow, bCol], slotIdx) => {
              const bx = bCol * LUDO_CELL_SIZE;
              const by = bRow * LUDO_CELL_SIZE;
              return (
                <g key={slotIdx}>
                  <circle
                    cx={bx}
                    cy={by}
                    r="21"
                    fill={PLAYER_COLORS[cIdx]}
                    fillOpacity="0.18"
                    stroke={PLAYER_COLORS[cIdx]}
                    strokeWidth="2"
                    strokeOpacity="0.65"
                  />
                  <circle
                    cx={bx}
                    cy={by}
                    r="14.5"
                    fill="#ffffff"
                    fillOpacity="0.72"
                    stroke={PLAYER_DARK_COLORS[cIdx]}
                    strokeWidth="1"
                    strokeOpacity="0.35"
                  />
                </g>
              );
            })}

            {/* Active turn subtle border pulse (GPU-safe opacity only) */}
            {isActiveHome ? (
              <rect
                x={x + 6}
                y={y + 6}
                width={w - 12}
                height={h - 12}
                rx="13"
                fill="none"
                stroke="#fef08a"
                strokeWidth="4.5"
                style={{ animation: 'ludoBoardPulseOpacity 1.3s ease-in-out infinite' }}
              />
            ) : null}

            {/* Team 2v2 Corner Badge */}
            {teamLetter ? (
              <g transform={`translate(${teamBadgePos.x}, ${teamBadgePos.y})`}>
                <circle
                  cx="0"
                  cy="0"
                  r="12"
                  fill={teamLetter === 'A' ? '#0891b2' : '#7c3aed'}
                  stroke="#ffffff"
                  strokeWidth="1.8"
                />
                <text
                  x="0"
                  y="0.6"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#ffffff"
                  style={{ fontWeight: 900, fontSize: 11 }}
                >
                  {teamLetter}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* 52 Outer Track Cells */}
      {TRACK_CELLS.map(([row, col], trackIdx) => {
        const x = col * LUDO_CELL_SIZE;
        const y = row * LUDO_CELL_SIZE;
        const cx = x + LUDO_CELL_SIZE / 2;
        const cy = y + LUDO_CELL_SIZE / 2;
        const startVIdx = startIndexByTrackCell.get(trackIdx);
        const isStart = startVIdx !== undefined;
        const isSafe = SAFE_SQUARES.includes(trackIdx);
        const startColorIdx = isStart ? visualColors[startVIdx] : null;

        return (
          <g key={`track-${trackIdx}`}>
            <rect
              x={x + 1}
              y={y + 1}
              width={LUDO_CELL_SIZE - 2}
              height={LUDO_CELL_SIZE - 2}
              rx="4"
              fill={
                isStart
                  ? `url(#${svgId}-lane-${startColorIdx})`
                  : isSafe
                    ? '#e2e8f0'
                    : '#f8fafc'
              }
              stroke="rgba(15,23,42,0.22)"
              strokeWidth="1.1"
            />
            {/* Subtle top bevel gloss */}
            <rect
              x={x + 2.5}
              y={y + 2.5}
              width={LUDO_CELL_SIZE - 5}
              height="9"
              rx="2.5"
              fill={isStart ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.72)'}
            />

            {/* Pure-vector start star on starting squares */}
            {isStart ? (
              <path
                d={getStarPath(cx, cy, 10.5, 4.6)}
                fill="#ffffff"
                fillOpacity="0.92"
                stroke={PLAYER_DARK_COLORS[startColorIdx]}
                strokeWidth="1"
              />
            ) : isSafe ? (
              /* Pure-vector golden safe star */
              <g>
                <circle cx={cx} cy={cy} r="13.5" fill="rgba(251,191,36,0.16)" />
                <path
                  d={getStarPath(cx, cy, 11.5, 5)}
                  fill={`url(#${svgId}-gold)`}
                  stroke="#92400e"
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
                <circle cx={cx - 1.5} cy={cy - 2} r="1.6" fill="#fef9c3" opacity="0.85" />
              </g>
            ) : null}
          </g>
        );
      })}

      {/* 4 Home Columns (with Flash Mode Locked Home Lane Seal & Unlock Celebration) */}
      {HOME_COLUMNS.map((cells, vIdx) => {
        const cIdx = visualColors[vIdx];
        const isLocked = lockedLanes.has(vIdx);
        const [firstRow, firstCol] = cells[0];
        const lockCx = firstCol * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2;
        const lockCy = firstRow * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2;

        return (
          <g key={`lane-${vIdx}`}>
            {cells.map(([row, col], cellIdx) => {
              if (arrowCellKeySet.has(`${row}_${col}`)) return null;
              const x = col * LUDO_CELL_SIZE;
              const y = row * LUDO_CELL_SIZE;
              return (
                <g key={`lane-${vIdx}-${cellIdx}`}>
                  <rect
                    x={x + 1}
                    y={y + 1}
                    width={LUDO_CELL_SIZE - 2}
                    height={LUDO_CELL_SIZE - 2}
                    rx="4"
                    fill={`url(#${svgId}-lane-${cIdx})`}
                    fillOpacity={isLocked ? 0.52 : 0.88}
                    stroke={PLAYER_DARK_COLORS[cIdx]}
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                  />
                  <rect
                    x={x + 2.5}
                    y={y + 2.5}
                    width={LUDO_CELL_SIZE - 5}
                    height="9"
                    rx="2.5"
                    fill="rgba(255,255,255,0.22)"
                  />
                  {isLocked ? (
                    <rect
                      x={x + 1.5}
                      y={y + 1.5}
                      width={LUDO_CELL_SIZE - 3}
                      height={LUDO_CELL_SIZE - 3}
                      rx="3.5"
                      fill={`url(#${svgId}-lock-stripes)`}
                      stroke="rgba(251,191,36,0.45)"
                      strokeWidth="1"
                    />
                  ) : null}
                </g>
              );
            })}

            {/* Pure-vector golden padlock emblem over first home-column cell when Flash locked */}
            {isLocked ? (
              <g
                data-testid={`ludo-lane-lock-${vIdx}`}
                transform={`translate(${lockCx}, ${lockCy})`}
              >
                <circle
                  cx="0"
                  cy="0"
                  r="15.5"
                  fill="#0f172a"
                  fillOpacity="0.9"
                  stroke={`url(#${svgId}-gold)`}
                  strokeWidth="2.2"
                />
                {/* Shackle */}
                <path
                  d="M -4.8 -1.8 V -5.4 A 4.8 4.8 0 0 1 4.8 -5.4 V -1.8"
                  fill="none"
                  stroke="#fde047"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                {/* Padlock body */}
                <rect
                  x="-7.5"
                  y="-1.8"
                  width="15"
                  height="11.2"
                  rx="2.6"
                  fill={`url(#${svgId}-gold)`}
                  stroke="#78350f"
                  strokeWidth="1"
                />
                {/* Keyhole */}
                <circle cx="0" cy="2.6" r="1.7" fill="#0f172a" />
                <rect x="-0.85" y="3.5" width="1.7" height="3.2" rx="0.6" fill="#0f172a" />
              </g>
            ) : null}

            {/* Expanding golden unlock celebration ring when Flash capture-gate unlocks */}
            {unlockGeometryIdx === vIdx ? (
              <g
                key={`unlock-${unlockEffect?.key || vIdx}`}
                data-testid={`ludo-lane-unlock-${vIdx}`}
                transform={`translate(${lockCx}, ${lockCy})`}
                className="pointer-events-none"
              >
                <g style={{ animation: 'ludoBoardBurstRing 820ms ease-out forwards' }}>
                  <circle
                    cx="0"
                    cy="0"
                    r="24"
                    fill="rgba(251,191,36,0.22)"
                    stroke="#fde047"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="34"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="2.2"
                    strokeDasharray="6 5"
                  />
                  <path
                    d={getStarburstPath(30, 14, 8)}
                    fill="#fef08a"
                    fillOpacity="0.55"
                    stroke="#f59e0b"
                    strokeWidth="1.2"
                  />
                </g>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* Glowing Home Entry Arrows (outer track entry markers) */}
      {HOME_ENTRY_ARROW_CELLS.map(([row, col], vIdx) => {
        const cIdx = visualColors[vIdx];
        const cx = col * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2;
        const cy = row * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2;
        const arrowD = getArrowPath(cx, cy, ARROW_DIRS[vIdx]);
        const isLocked = lockedLanes.has(vIdx);

        return (
          <g key={`arrow-${vIdx}`} opacity={isLocked ? 0.5 : 1}>
            {/* Soft vector outer halo */}
            <path
              d={arrowD}
              fill="none"
              stroke={PLAYER_COLORS[cIdx]}
              strokeOpacity="0.32"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            <path
              d={arrowD}
              fill={PLAYER_COLORS[cIdx]}
              stroke="#ffffff"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </g>
        );
      })}

      {/* Center 4-Color Victory Sanctuary */}
      <g>
        <rect
          x="240"
          y="240"
          width="120"
          height="120"
          fill="#0f172a"
          stroke={`url(#${svgId}-gold)`}
          strokeWidth="2.4"
        />
        {VICTORY_TRIANGLES.map((points, vIdx) => {
          const cIdx = visualColors[vIdx];
          return (
            <polygon
              key={`tri-${vIdx}`}
              points={points}
              fill={`url(#${svgId}-home-${cIdx})`}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.3"
            />
          );
        })}
        {/* Central Golden Crown Emblem */}
        <circle
          cx="300"
          cy="300"
          r="21"
          fill="#0f172a"
          stroke={`url(#${svgId}-gold)`}
          strokeWidth="2.8"
        />
        <circle
          cx="300"
          cy="300"
          r="17"
          fill="none"
          stroke="rgba(254,240,138,0.4)"
          strokeWidth="1"
        />
        <path
          d="M 289.5 305.5 L 287.6 295.4 L 294.2 299.8 L 300 291.6 L 305.8 299.8 L 312.4 295.4 L 310.5 305.5 Z"
          fill={`url(#${svgId}-gold)`}
          stroke="#fef9c3"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <rect x="289.5" y="305.5" width="21" height="3.2" rx="1.4" fill="#fef08a" />
        <circle cx="300" cy="291.2" r="1.8" fill="#fef9c3" />
      </g>

      {/* 3D Distinct Sculpted Pieces Layer */}
      {renderedPieces.map((item) => {
        const {
          key,
          player,
          pieceNum,
          coords,
          customAnim,
          isAnimating,
          isMovable,
          isSelected,
          isTurnOwner,
          stackIndex,
          stackSize,
          showStackBadge,
        } = item;

        const cIdx = coords.colorIdx;
        const [offX, offY] =
          !isAnimating && stackSize > 1 ? getPieceStackOffset(stackIndex) : [0, 0];
        const px = isAnimating ? Number(customAnim.x) : coords.x + offX;
        const py = isAnimating ? Number(customAnim.y) : coords.y + offY;
        const hopY = isAnimating ? Math.max(0, Number(customAnim.hopY || 0)) : 0;

        const scaleFactor = coords.isFinished ? 0.66 : !isAnimating && stackSize > 1 ? 0.86 : 1;
        const movableLiftY = isMovable && !isAnimating ? -3 : 0;
        const tokenRadius = 15.2 * scaleFactor;
        const isResigned = Boolean(player.left_at);
        const shapeName = PIECE_SHAPE_NAMES[cIdx] || 'crown';

        const interactiveProps =
          isMovable && typeof onPieceClick === 'function'
            ? {
                role: 'button',
                tabIndex: 0,
                'aria-label': `Move piece ${pieceNum}`,
                style: {
                  transform: `translate(${px.toFixed(1)}px, ${(py - hopY + movableLiftY).toFixed(1)}px)`,
                  transition: isAnimating ? 'none' : 'transform 140ms ease-out',
                  cursor: 'pointer',
                },
                onClick: (e) => {
                  e.stopPropagation();
                  onPieceClick(pieceNum);
                },
                onKeyDown: (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    onPieceClick(pieceNum);
                  }
                },
              }
            : {
                style: {
                  transform: `translate(${px.toFixed(1)}px, ${(py - hopY).toFixed(1)}px)`,
                  transition: isAnimating ? 'none' : 'transform 140ms ease-out',
                },
              };

        return (
          <g
            key={key}
            data-testid={`ludo-piece-${player.user_id}-${pieceNum}`}
            data-piece-shape={shapeName}
            data-movable={isMovable ? 'true' : 'false'}
            opacity={isResigned ? 0.55 : 1}
            {...interactiveProps}
          >
            {/* Generous touch target when movable */}
            {isMovable ? <circle cx="0" cy="-2" r="22" fill="transparent" /> : null}

            {/* Ground contact shadow ellipse */}
            <ellipse
              cx="0"
              cy={(12.5 * scaleFactor + hopY * 0.65 - movableLiftY * 0.6).toFixed(1)}
              rx={(13.2 * scaleFactor * (hopY > 1 ? 0.85 : 1.04)).toFixed(1)}
              ry={(5.2 * scaleFactor * (hopY > 1 ? 0.34 : 0.48)).toFixed(1)}
              fill="rgba(2,6,23,0.62)"
            />

            {/* Crisp hollow pedestal ring for movable / selected pieces (zero pastel tint) */}
            {isMovable || isSelected ? (
              <g style={{ animation: 'ludoBoardMarkerPulse 1s ease-in-out infinite' }}>
                <circle
                  cx="0"
                  cy="0"
                  r={(tokenRadius + 6.4).toFixed(1)}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="5.0"
                />
                <circle
                  cx="0"
                  cy="0"
                  r={(tokenRadius + 6.4).toFixed(1)}
                  fill="none"
                  stroke={isSelected ? '#ffffff' : '#facc15'}
                  strokeWidth="2.6"
                />
              </g>
            ) : isTurnOwner && !coords.isFinished ? (
              <circle
                cx="0"
                cy="0"
                r={(tokenRadius + 4.2).toFixed(1)}
                fill="none"
                stroke={TOKEN_RICH_PALETTE[cIdx]?.rim || '#fef08a'}
                strokeOpacity="0.72"
                strokeWidth="1.6"
              />
            ) : null}

            {/* Distinct Sculpted 3D Vector Token Shape */}
            <g transform={scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined}>
              <SculptedTokenGraphic
                cIdx={cIdx}
                bodyFill={`url(#${svgId}-piece-${cIdx})`}
                compact={compact || coords.isFinished}
              />
            </g>

            {/* Stack count badge (×2 / ×3 / ×4) */}
            {showStackBadge ? (
              <g transform={`translate(${(tokenRadius - 1).toFixed(1)}, ${(-tokenRadius + 1).toFixed(1)})`}>
                <rect
                  x="-9.5"
                  y="-7"
                  width="19"
                  height="14"
                  rx="6"
                  fill="#0f172a"
                  stroke="#fef08a"
                  strokeWidth="1.3"
                />
                <text
                  x="0"
                  y="0.5"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#fef08a"
                  style={{ fontWeight: 900, fontSize: 8.8 }}
                >
                  ×{stackSize}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* Smart Move Preview & Tactical Hints Layer (hollow 4-corner reticle + downward chevron, distinct from sculpted pieces) */}
      {movePreviews.map((preview) => {
        const isBumpTarget = Boolean(preview.hints?.canBump);
        const bracketColor = isBumpTarget ? '#e11d48' : '#38bdf8';
        return (
          <g
            key={`preview-${preview.pieceNum}`}
            data-testid={`ludo-move-preview-${preview.pieceNum}`}
            data-preview-kind="target-reticle"
            transform={`translate(${preview.x.toFixed(1)}, ${preview.y.toFixed(1)})`}
            role="button"
            tabIndex={0}
            aria-label={`Move piece ${preview.pieceNum} to target`}
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              onPieceClick?.(preview.pieceNum);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onPieceClick?.(preview.pieceNum);
              }
            }}
          >
            {/* Generous invisible hit circle for easy mobile taps */}
            <circle cx="0" cy="0" r="22" fill="transparent" />
            <g style={{ animation: 'ludoBoardMarkerPulse 1.1s ease-in-out infinite' }}>
              <path
                d={TARGET_BRACKET_PATH}
                fill="none"
                stroke="#0f172a"
                strokeWidth="4.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={TARGET_BRACKET_PATH}
                fill="none"
                stroke={bracketColor}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {isBumpTarget ? (
                <circle
                  cx="0"
                  cy="0"
                  r="18.5"
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth="2.4"
                  strokeDasharray="4.5 3"
                />
              ) : (
                <>
                  <circle
                    cx="0"
                    cy="0"
                    r="7.4"
                    fill="#0f172a"
                    stroke="#fde047"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M -3.8 -1.8 L 0 2.6 L 3.8 -1.8"
                    fill="none"
                    stroke="#fde047"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
            </g>
            {renderHintBadge(preview.hints)}
          </g>
        );
      })}

      {/* Bump Explosion Overlay (pure-vector starburst + shockwave rings, zero emoji) */}
      {bumpEffect &&
      Number.isFinite(Number(bumpEffect.x)) &&
      Number.isFinite(Number(bumpEffect.y)) ? (
        <g
          key={`bump-${bumpEffect.key || `${bumpEffect.x}_${bumpEffect.y}`}`}
          data-testid="ludo-bump-effect"
          transform={`translate(${Number(bumpEffect.x).toFixed(1)}, ${Number(bumpEffect.y).toFixed(1)})`}
          className="pointer-events-none"
        >
          <g style={{ animation: 'ludoBoardBurstRing 540ms ease-out forwards' }}>
            <circle
              cx="0"
              cy="0"
              r="34"
              fill="none"
              stroke={bumpEffect.color || '#f43f5e'}
              strokeWidth="4"
            />
            <circle
              cx="0"
              cy="0"
              r="24"
              fill="rgba(251,191,36,0.28)"
              stroke="#fde047"
              strokeWidth="2.6"
            />
            <path
              d={getStarburstPath(32, 13, 8)}
              fill="#fbbf24"
              fillOpacity="0.88"
              stroke={bumpEffect.color || '#ef4444'}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <circle cx="0" cy="0" r="8.5" fill="#ffffff" />
          </g>
        </g>
      ) : null}

      {/* Crisp metallic gold outer board bezel */}
      <rect
        x="1.5"
        y="1.5"
        width={LUDO_BOARD_SIZE - 3}
        height={LUDO_BOARD_SIZE - 3}
        rx="15"
        fill="none"
        stroke={sixFlash ? '#fde047' : `url(#${svgId}-gold)`}
        strokeWidth={sixFlash ? '5.5' : '3'}
        strokeOpacity={sixFlash ? '0.95' : '0.68'}
        style={sixFlash ? { animation: 'ludoBoardSixFlash 320ms ease-in-out infinite' } : undefined}
        className="pointer-events-none"
      />
    </svg>
  );
}

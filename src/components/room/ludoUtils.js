// Shared Ludo rules, constants, and board geometry helpers (Classic + Flash + 2v2 Teammate Help)

export const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#f1f5f9"/><circle cx="64" cy="52" r="22" fill="#cbd5e1"/><path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/></svg>`);

export const MAX_PLAYERS_OPTIONS = [2, 3, 4];
export const ENTRY_COST_OPTIONS = [0, 100, 200, 500, 1000, 5000, 10000];

export const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#f59e0b', '#22c55e'];
export const PLAYER_LIGHT_COLORS = ['#fca5a5', '#93c5fd', '#fcd34d', '#86efac'];
export const PLAYER_DARK_COLORS = ['#991b1b', '#1e40af', '#b45309', '#15803d'];

export const LUDO_BOARD_SIZE = 600;
export const LUDO_CELL_SIZE = 40;

export const LUDO_PERSONAL_TARGET = { classic: 4, flash: 2 };
export const LUDO_TEAM_TARGET = { classic: 8, flash: 4 };
export const LUDO_RETIRED_POS = -2;

export const TRACK_CELLS = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0], [6, 0],
];

export const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];
export const START_POSITIONS = [39, 26, 13, 0];
export const HOME_ENTRY_LOGICAL_INDEX = 50;

export const HOME_ENTRY_ARROW_CELLS = [
  [14, 7],
  [7, 14],
  [0, 7],
  [7, 0],
];

export const HOME_COLUMNS = [
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
];

export const HOME_BASES = [
  [[10.6, 1.9], [10.6, 4.1], [12.8, 1.9], [12.8, 4.1]],
  [[10.6, 10.9], [10.6, 13.1], [12.8, 10.9], [12.8, 13.1]],
  [[1.9, 10.9], [1.9, 13.1], [4.1, 10.9], [4.1, 13.1]],
  [[1.9, 1.9], [1.9, 4.1], [4.1, 1.9], [4.1, 4.1]],
];

export const FINISHED_TRIANGLE_SLOTS = [
  [[8.35, 7.2], [8.35, 7.8], [8.7, 7.35], [8.7, 7.65]],
  [[7.2, 8.35], [7.8, 8.35], [7.35, 8.7], [7.65, 8.7]],
  [[6.65, 7.2], [6.65, 7.8], [6.3, 7.35], [6.3, 7.65]],
  [[7.2, 6.65], [7.8, 6.65], [7.35, 6.3], [7.65, 6.3]],
];

export const PIECE_STACK_OFFSETS = [
  [0, 0],
  [-8, -8],
  [8, -8],
  [-8, 8],
  [8, 8],
];

export function getPieceStackOffset(index) {
  if (PIECE_STACK_OFFSETS[index]) return PIECE_STACK_OFFSETS[index];
  const overflowIndex = index - PIECE_STACK_OFFSETS.length;
  const angle = (overflowIndex / 6) * Math.PI * 2;
  const radius = 11 + Math.floor(overflowIndex / 6) * 4;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

export const VISUAL_SEAT_LAYOUTS = {
  2: [0, 2],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
};

export function normalizeColorIndex(idx) {
  const n = Number(idx);
  if (!Number.isFinite(n)) return 0;
  return ((n % 4) + 4) % 4;
}

function normalizeSeatNumber(player) {
  let seat = Number(player?.seat_number || 1);
  if (!Number.isFinite(seat) || seat < 1) seat = 1;
  if (seat > 100) seat -= 100;
  return seat;
}

export function inferMaxPlayers(playersList, explicitMaxPlayers = null) {
  if (explicitMaxPlayers !== null && explicitMaxPlayers !== undefined) {
    const n = Array.isArray(explicitMaxPlayers)
      ? explicitMaxPlayers.length
      : Number(explicitMaxPlayers);
    if (Number.isFinite(n) && n >= 2 && n <= 4) return n;
  }
  const list = Array.isArray(playersList) ? playersList : [];
  if (!list.length) return 4;
  let maxSeat = list.length;
  for (const p of list) {
    const s = normalizeSeatNumber(p);
    if (s > maxSeat) maxSeat = s;
  }
  if (maxSeat <= 2) return 2;
  if (maxSeat === 3) return 3;
  return 4;
}

/**
 * Resolves the board geometry player count for both waiting lobbies and live matches.
 * When 2 non-team players are waiting in seats 1..2 of a 3- or 4-seat room, renders them
 * diagonally opposite (Red bottom-left vs Yellow top-right) matching what happens on Start.
 */
export function getEffectiveBoardMaxPlayers(session, playersList = []) {
  const sessionMax = Number(session?.max_players || 4);
  const safeMax = Number.isFinite(sessionMax) && sessionMax >= 2 && sessionMax <= 4 ? sessionMax : 4;
  if (Boolean(session?.team_mode) && safeMax === 4) return 4;
  const list = Array.isArray(playersList) ? playersList : [];
  const active = list.filter((p) => p && !p.refunded_at && !p.left_at);
  if (
    session?.status === 'waiting' &&
    active.length === 2 &&
    safeMax > 2 &&
    active.every((p) => normalizeSeatNumber(p) <= 2)
  ) {
    return 2;
  }
  return safeMax;
}

function getFinishedPieceCount(player) {
  if (!player) return 0;
  if (typeof player.pieces_finished === 'number' && Number.isFinite(player.pieces_finished)) {
    return player.pieces_finished;
  }
  return [player.piece1, player.piece2, player.piece3, player.piece4].filter(
    (pos) => Number(pos) === 57
  ).length;
}

/**
 * Maps a player's absolute seat_number to their canonical board color/corner index (0..3).
 * 2p: seats 1,2 -> [0, 2] (opposite corners)
 * 3p: seats 1,2,3 -> [0, 1, 2]
 * 4p: seats 1,2,3,4 -> [0, 1, 2, 3]
 */
export function getPlayerColorIndex(player, maxPlayers = 4) {
  if (!player) return 0;
  const seat = normalizeSeatNumber(player);
  const effectiveMax = inferMaxPlayers(
    Array.isArray(maxPlayers) ? maxPlayers : [],
    Array.isArray(maxPlayers) ? null : maxPlayers
  );
  const layout = VISUAL_SEAT_LAYOUTS[effectiveMax] || VISUAL_SEAT_LAYOUTS[4];
  const seatIdx = Math.max(0, seat - 1);
  const mapped = layout[seatIdx] !== undefined ? layout[seatIdx] : seatIdx;
  return normalizeColorIndex(mapped);
}

/**
 * Rigidly rotates the 4-corner board so the viewer always sits at bottom-left (visualIdx = 0),
 * preserving exact 52-square track alignment across 2p, 3p, 4p, and mid-game resignations.
 */
export function getRelativeVisualSeat(player, playersList = [], viewerUserId = null, maxPlayers = null) {
  if (!player) return 0;
  const list = Array.isArray(playersList) ? playersList : [];
  const effectiveMax = inferMaxPlayers(list, maxPlayers);
  const playerCorner = getPlayerColorIndex(player, effectiveMax);

  const viewerPlayer = viewerUserId
    ? list.find((p) => String(p?.user_id) === String(viewerUserId))
    : null;
  const viewerCorner = viewerPlayer ? getPlayerColorIndex(viewerPlayer, effectiveMax) : 0;

  return normalizeColorIndex(playerCorner - viewerCorner);
}

/**
 * Returns team key 'A' or 'B' for 2v2 mode (seats 1,3 -> 'A'; seats 2,4 -> 'B').
 */
export function getEffectiveTeam(player) {
  if (!player) return null;
  if (player.team_key === 'A' || player.team_key === 'B') return player.team_key;
  const seat = normalizeSeatNumber(player);
  return seat === 1 || seat === 3 ? 'A' : 'B';
}

/**
 * In 2v2 team_mode, once turnPlayer reaches their personal finish target (4 Classic / 2 Flash),
 * they roll and control their active teammate's remaining pieces.
 */
export function getControlledPlayer(turnPlayer, playersList = [], session = null) {
  if (!turnPlayer) return null;
  const variant = session?.game_variant === 'flash' ? 'flash' : 'classic';
  const personalTarget = LUDO_PERSONAL_TARGET[variant] ?? 4;
  const isTeam =
    Boolean(session?.team_mode) &&
    Number(session?.max_players ?? 4) === 4;

  if (!isTeam) return turnPlayer;
  if (getFinishedPieceCount(turnPlayer) < personalTarget) return turnPlayer;

  const myTeam = getEffectiveTeam(turnPlayer);
  const list = Array.isArray(playersList) ? playersList : [];
  const activeTeammate = list.find(
    (p) =>
      p &&
      String(p.user_id) !== String(turnPlayer.user_id) &&
      !p.refunded_at &&
      !p.left_at &&
      getEffectiveTeam(p) === myTeam &&
      getFinishedPieceCount(p) < personalTarget
  );

  return activeTeammate || turnPlayer;
}

/**
 * Computes the next logical position for a piece given a roll (1..6), variant, and capture-gate state.
 * - Retired (-2) and finished (57) pieces cannot move -> null.
 * - Base (-1) exits to 0 only on roll === 6.
 * - Flash with hasCaptured === false wraps 0..51 around the 52-cell outer loop: (pos + roll) % 52.
 * - Classic or Flash with hasCaptured === true:
 *   - 0..50 enters home lane (52..57) when pos + roll > 50 (overshoot > 57 -> null).
 *   - 51 continues loop cleanly: (51 + roll) % 52.
 *   - 52..56 advances inside home lane up to exact 57 (overshoot -> null).
 */
export function getLudoNextPos(pos, roll, { variant = 'classic', hasCaptured = false } = {}) {
  const p = Number(pos);
  const r = Number(roll);
  if (!Number.isFinite(p) || !Number.isFinite(r) || r < 1 || r > 6) return null;

  if (p === 57 || p === LUDO_RETIRED_POS) return null;
  if (p === -1) return r === 6 ? 0 : null;

  const isFlashLocked = variant === 'flash' && !hasCaptured;
  if (isFlashLocked) {
    if (p >= 0 && p <= 51) return (p + r) % 52;
    return null;
  }

  if (p >= 0 && p <= HOME_ENTRY_LOGICAL_INDEX) {
    const target = p + r;
    if (target <= HOME_ENTRY_LOGICAL_INDEX) return target;
    const dest = 51 + (target - HOME_ENTRY_LOGICAL_INDEX);
    return dest <= 57 ? dest : null;
  }

  if (p === 51) {
    return (51 + r) % 52;
  }

  if (p >= 52 && p <= 56) {
    const dest = p + r;
    return dest <= 57 ? dest : null;
  }

  return null;
}

/**
 * Returns 1-based piece numbers [1..4] that have a legal move for the given roll.
 */
export function getLudoMovablePieces(player, roll, options = {}) {
  if (!player) return [];
  const variant = options?.variant === 'flash' ? 'flash' : 'classic';
  const hasCaptured =
    options?.hasCaptured !== undefined
      ? Boolean(options.hasCaptured)
      : Boolean(player.has_captured);

  const pieces = [player.piece1, player.piece2, player.piece3, player.piece4];
  const movable = [];
  for (let i = 0; i < 4; i += 1) {
    const pos = pieces[i];
    if (pos === 57 || pos === LUDO_RETIRED_POS) continue;
    const nextPos = getLudoNextPos(pos, roll, { variant, hasCaptured });
    if (nextPos !== null) movable.push(i + 1);
  }
  return movable;
}

/**
 * Returns step-by-step intermediate logical positions (excluding fromPos, ending at toPos)
 * for hop-by-hop piece animation across base exit, Flash locked outer wrap, and home-lane entry.
 */
export function getLudoStepPath(
  fromPos,
  toPos,
  roll,
  { variant = 'classic', hasCaptured = false } = {}
) {
  const start = Number(fromPos);
  const r = Number(roll);
  const resolvedTo =
    toPos !== null && toPos !== undefined && Number.isFinite(Number(toPos))
      ? Number(toPos)
      : getLudoNextPos(start, r, { variant, hasCaptured });

  if (!Number.isFinite(start) || resolvedTo === null || !Number.isFinite(resolvedTo)) {
    return [];
  }

  if (start === -1) {
    return [resolvedTo];
  }

  // Staying on outer track (0..51 -> 0..51), including Flash locked wrap 50 -> 51 -> 0 -> 1
  if (start >= 0 && start <= 51 && resolvedTo >= 0 && resolvedTo <= 51) {
    const outerDist = ((resolvedTo - start) % 52 + 52) % 52;
    const stepCount =
      Number.isFinite(r) && r >= 1 && r <= 6 && (start + r) % 52 === resolvedTo
        ? r
        : outerDist;
    if (stepCount >= 1 && stepCount <= 6) {
      const steps = [];
      for (let s = 1; s <= stepCount; s += 1) {
        steps.push((start + s) % 52);
      }
      return steps;
    }
    return [resolvedTo];
  }

  // Entering home lane from outer track (0..50 -> 52..57), skipping logical 51
  if (start >= 0 && start <= HOME_ENTRY_LOGICAL_INDEX && resolvedTo >= 52 && resolvedTo <= 57) {
    const steps = [];
    for (let p = start + 1; p <= HOME_ENTRY_LOGICAL_INDEX; p += 1) {
      steps.push(p);
    }
    for (let p = 52; p <= resolvedTo; p += 1) {
      steps.push(p);
    }
    return steps;
  }

  // Advancing inside home lane (52..56 -> 53..57)
  if (start >= 52 && start <= 56 && resolvedTo > start && resolvedTo <= 57) {
    const steps = [];
    for (let p = start + 1; p <= resolvedTo; p += 1) {
      steps.push(p);
    }
    return steps;
  }

  return [resolvedTo];
}

/**
 * Converts a player's piece (0-based pieceIndex 0..3) into 0..600 SVG viewBox coordinates.
 * IMPORTANT: pos = 51 always renders on TRACK_CELLS[(51 + START_POSITIONS[geometryIdx]) % 52]
 * so Flash locked lap-wrap renders seamlessly without redirecting into the home lane.
 */
export function getPieceBoardCoords(
  player,
  pieceIndex,
  playersList = [],
  viewerUserId = null,
  maxPlayers = null
) {
  if (!player) return null;
  const idx = Number(pieceIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx > 3) return null;

  const pieces = [player.piece1, player.piece2, player.piece3, player.piece4];
  const rawPos = pieces[idx];
  if (rawPos === null || rawPos === undefined) return null;
  const pos = Number(rawPos);
  if (!Number.isFinite(pos)) return null;

  const list = Array.isArray(playersList) ? playersList : [];
  const effectiveMax = inferMaxPlayers(list, maxPlayers);
  const geometryIdx = normalizeColorIndex(
    getRelativeVisualSeat(player, list, viewerUserId, effectiveMax)
  );
  const colorIdx = normalizeColorIndex(getPlayerColorIndex(player, effectiveMax));

  if (pos === LUDO_RETIRED_POS) {
    return {
      x: -100,
      y: -100,
      row: -1,
      col: -1,
      zone: 'retired',
      colorIdx,
      geometryIdx,
      isFinished: false,
      isRetired: true,
    };
  }

  if (pos === 57) {
    const finishedIndices = [];
    for (let i = 0; i < 4; i += 1) {
      if (Number(pieces[i]) === 57) finishedIndices.push(i);
    }
    const slotIdx = Math.max(0, finishedIndices.indexOf(idx));
    const slots = FINISHED_TRIANGLE_SLOTS[geometryIdx] || [[7.5, 7.5]];
    const [row, col] = slots[Math.min(slotIdx, slots.length - 1)] || [7.5, 7.5];
    return {
      x: col * LUDO_CELL_SIZE,
      y: row * LUDO_CELL_SIZE,
      row,
      col,
      zone: 'finished',
      colorIdx,
      geometryIdx,
      isFinished: true,
      isRetired: false,
    };
  }

  if (pos === -1) {
    const homeBase = HOME_BASES[geometryIdx];
    if (!homeBase || !homeBase[idx]) return null;
    const [row, col] = homeBase[idx];
    return {
      x: col * LUDO_CELL_SIZE,
      y: row * LUDO_CELL_SIZE,
      row,
      col,
      zone: 'base',
      colorIdx,
      geometryIdx,
      isFinished: false,
      isRetired: false,
    };
  }

  if (pos >= 0 && pos <= 51) {
    const trackIndex = (pos + START_POSITIONS[geometryIdx]) % 52;
    const cell = TRACK_CELLS[trackIndex];
    if (!cell) return null;
    const [row, col] = cell;
    return {
      x: col * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2,
      y: row * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2,
      row,
      col,
      zone: 'outer-track',
      colorIdx,
      geometryIdx,
      isFinished: false,
      isRetired: false,
    };
  }

  if (pos >= 52 && pos <= 56) {
    const laneIdx = pos - 52;
    const lane = HOME_COLUMNS[geometryIdx];
    if (!lane || !lane[laneIdx]) return null;
    const [row, col] = lane[laneIdx];
    return {
      x: col * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2,
      y: row * LUDO_CELL_SIZE + LUDO_CELL_SIZE / 2,
      row,
      col,
      zone: 'home-lane',
      colorIdx,
      geometryIdx,
      isFinished: false,
      isRetired: false,
    };
  }

  return null;
}

/**
 * Evaluates tactical hints for moving pieceNum (1..4) of controlledPlayer by roll.
 * Returns { nextPos, canBump, landsSafe, entersHome, finishes, wrapsLocked }.
 */
export function evaluateMoveHints(controlledPlayer, pieceNum, roll, allPlayers = [], session = null) {
  const empty = {
    nextPos: null,
    canBump: false,
    landsSafe: false,
    entersHome: false,
    finishes: false,
    wrapsLocked: false,
  };
  if (!controlledPlayer) return empty;

  const pieceIndex = Number(pieceNum) - 1;
  if (!Number.isInteger(pieceIndex) || pieceIndex < 0 || pieceIndex > 3) return empty;

  const variant = session?.game_variant === 'flash' ? 'flash' : 'classic';
  const hasCaptured = Boolean(controlledPlayer.has_captured);
  const teamMode = Boolean(session?.team_mode) && Number(session?.max_players ?? 4) === 4;
  const list = Array.isArray(allPlayers) ? allPlayers : [];
  const effectiveMax = inferMaxPlayers(list, session?.max_players ?? null);

  const pieces = [
    controlledPlayer.piece1,
    controlledPlayer.piece2,
    controlledPlayer.piece3,
    controlledPlayer.piece4,
  ];
  const curPos = Number(pieces[pieceIndex]);
  const r = Number(roll);
  const nextPos = getLudoNextPos(curPos, r, { variant, hasCaptured });
  if (nextPos === null) return empty;

  const finishes = nextPos === 57;
  const entersHome = curPos <= HOME_ENTRY_LOGICAL_INDEX && nextPos >= 52 && nextPos <= 57;
  const wrapsLocked =
    variant === 'flash' &&
    !hasCaptured &&
    curPos >= 0 &&
    curPos <= HOME_ENTRY_LOGICAL_INDEX &&
    curPos + r > HOME_ENTRY_LOGICAL_INDEX;

  let landsSafe = false;
  let canBump = false;

  if (nextPos >= 0 && nextPos <= 51) {
    const moverColorIdx = getPlayerColorIndex(controlledPlayer, effectiveMax);
    const targetAbsTrack = (nextPos + START_POSITIONS[moverColorIdx]) % 52;
    landsSafe = SAFE_SQUARES.includes(targetAbsTrack);

    if (!landsSafe) {
      const moverTeam = getEffectiveTeam(controlledPlayer);
      for (const other of list) {
        if (!other || other.refunded_at) continue;
        if (!teamMode && other.left_at) continue;
        if (String(other.user_id) === String(controlledPlayer.user_id)) continue;
        if (teamMode && getEffectiveTeam(other) === moverTeam) continue;

        const otherColorIdx = getPlayerColorIndex(other, effectiveMax);
        const otherPieces = [other.piece1, other.piece2, other.piece3, other.piece4];
        let oppStack = 0;
        for (const opRaw of otherPieces) {
          const op = Number(opRaw);
          if (op >= 0 && op <= 51) {
            const absTrack = (op + START_POSITIONS[otherColorIdx]) % 52;
            if (absTrack === targetAbsTrack) oppStack += 1;
          }
        }
        // Single opponent piece on an unsafe square can be bumped (stacks >= 2 are protected)
        if (oppStack === 1) {
          canBump = true;
          break;
        }
      }
    }
  }

  return {
    nextPos,
    canBump,
    landsSafe,
    entersHome,
    finishes,
    wrapsLocked,
  };
}

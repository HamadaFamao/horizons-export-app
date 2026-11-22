import { resolveSlotGiftName } from './slotPolicy.js';
import { resolveCrackGiftName } from './crackPolicy.js';

const VALID_IMAGE_URL_RE = /^(https?:\/\/|\/|data:image\/)/i;

function interpolateTemplate(template, vars = {}) {
  if (typeof template !== 'string') return '';
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
  );
}

function safeT(t, key, options = {}) {
  if (typeof t === 'function') {
    return t(key, options);
  }
  if (typeof options.defaultValue === 'string') {
    return interpolateTemplate(options.defaultValue, options);
  }
  return key;
}

function validateGiftIconUrl(icon) {
  return typeof icon === 'string' && VALID_IMAGE_URL_RE.test(icon.trim())
    ? icon.trim()
    : null;
}

function stripLegacyGiftEmoji(value) {
  return typeof value === 'string' ? value.replace(/🎁\s*/gu, '').trim() : '';
}

function resolveCoinAndGiftRewardText({
  t,
  banner,
  coinsWon,
  giftIconUrl,
  explicitGameType,
  legacyPrefixRe,
  resolveGiftName,
}) {
  const giftCode = banner?.giftCode ?? banner?.gift_code ?? null;
  const rawGiftName = banner?.giftName ?? banner?.gift_name ?? null;
  const trimmedGiftName = typeof rawGiftName === 'string' ? rawGiftName.trim() : '';
  const candidateGiftName =
    explicitGameType && trimmedGiftName && !legacyPrefixRe.test(trimmedGiftName)
      ? trimmedGiftName
      : null;
  const localizedGift = stripLegacyGiftEmoji(
    giftCode || candidateGiftName ? resolveGiftName(t, giftCode, candidateGiftName) : ''
  );

  if (coinsWon > 0 && localizedGift) {
    return `🪙 ${coinsWon.toLocaleString()} + ${localizedGift}`;
  }
  if (localizedGift) {
    return giftIconUrl ? localizedGift : `💎 ${localizedGift}`;
  }
  if (coinsWon > 0) {
    return `🪙 ${coinsWon.toLocaleString()}`;
  }
  return stripLegacyGiftEmoji(
    banner?.winRewardText ?? banner?.win_reward_text ?? banner?.receiverName ?? banner?.receiver_name ?? ''
  );
}

function formatTeamNamesList(names, language) {
  const clean = names.filter((name) => typeof name === 'string' && name.trim().length > 0);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function') {
      const formatter = new Intl.ListFormat(language || undefined, {
        style: 'long',
        type: 'conjunction',
      });
      return formatter.format(clean);
    }
  } catch {
    // Fallback below for unsupported locale tags
  }
  return clean.join(', ');
}

function inferLegacyGameType(banner) {
  const teamNames = banner?.teamWinnerNames ?? banner?.team_winner_names;
  if (Array.isArray(teamNames) && teamNames.length > 0) {
    return 'ludo_team';
  }
  const giftLabel = String(banner?.giftName || banner?.gift_name || '').trim();
  if (!giftLabel) return '';
  if (/🎰|\bslot\b/i.test(giftLabel)) return 'slot';
  if (/🎡|\bspin\b/i.test(giftLabel)) return 'spin';
  if (/🎲|\brace\b/i.test(giftLabel)) return 'race';
  if (/🎯|\bludo\b/i.test(giftLabel)) return 'ludo';
  if (/🧠|\btrivia\b|\bquiz\b/i.test(giftLabel)) return 'trivia';
  if (/🥚|\bcrack\b|🥇|⚪|🟫/u.test(giftLabel)) return 'crack';
  return '';
}

export function isGameWinBanner(banner) {
  if (!banner || typeof banner !== 'object') return false;

  const bannerKind = banner.bannerKind || banner.banner_kind;
  if (bannerKind === 'game_win') return true;

  const gameType = banner.gameType || banner.game_type;
  if (typeof gameType === 'string' && gameType.trim().length > 0) return true;

  const teamWinnerNames = banner.teamWinnerNames || banner.team_winner_names;
  if (Array.isArray(teamWinnerNames) && teamWinnerNames.length > 0) return true;

  if (bannerKind === 'gift') return false;

  const receiverAvatar = banner.receiverAvatar ?? banner.receiver_avatar;
  const isToAll = Boolean(banner.isToAll ?? banner.is_to_all);
  const receiverName = banner.receiverName ?? banner.receiver_name;

  return Boolean(
    !receiverAvatar &&
      !isToAll &&
      typeof receiverName === 'string' &&
      /^(?:🪙|🎁)/u.test(receiverName.trim())
  );
}

export function resolveGameBannerParts(t, banner, language) {
  const explicitGameType = String(banner?.gameType || banner?.game_type || '').trim();
  const gameType = explicitGameType || inferLegacyGameType(banner);

  const rawTeamNames = Array.isArray(banner?.teamWinnerNames)
    ? banner.teamWinnerNames
    : Array.isArray(banner?.team_winner_names)
      ? banner.team_winner_names
      : [];
  const teamWinnerNames = rawTeamNames
    .filter((name) => typeof name === 'string' && name.trim().length > 0)
    .slice(0, 2);

  const rawTeamAvatars = Array.isArray(banner?.teamWinnerAvatars)
    ? banner.teamWinnerAvatars
    : Array.isArray(banner?.team_winner_avatars)
      ? banner.team_winner_avatars
      : [];

  const isTeamMode = gameType === 'ludo_team' || teamWinnerNames.length > 0;
  const teamWinnerAvatars = isTeamMode
    ? teamWinnerNames.length > 0
      ? teamWinnerNames.map((_, idx) => rawTeamAvatars[idx] || null)
      : rawTeamAvatars.filter(Boolean).slice(0, 2)
    : [];
  const isTeamAvatars = Boolean(isTeamMode && teamWinnerAvatars.length > 0);

  const giftIconUrl = validateGiftIconUrl(banner?.giftIcon ?? banner?.gift_icon);

  let subjectName = '';
  if (isTeamMode) {
    const team =
      banner?.teamWinner ??
      banner?.team_winner ??
      banner?.winnerTeam ??
      banner?.winner_team ??
      '';
    const names =
      formatTeamNamesList(teamWinnerNames, language) ||
      safeT(t, 's2.liveRoom.teamFallback', { defaultValue: 'Team' });
    if (team) {
      subjectName = safeT(t, 's2.liveRoom.ludoTeamBannerSubject', {
        team,
        names,
        defaultValue: `Team ${team} (${names})`,
      });
    } else if (teamWinnerNames.length > 0) {
      subjectName = names;
    } else {
      subjectName =
        banner?.senderName ||
        banner?.sender_name ||
        safeT(t, 's2.liveRoom.teamFallback', { defaultValue: 'Team' });
    }
  } else {
    subjectName =
      banner?.senderName ||
      banner?.sender_name ||
      safeT(t, 's2.liveRoom.playerFallback', { defaultValue: 'Player' });
  }

  const coinsWon = Math.max(0, Number(banner?.coinsWon ?? banner?.coins_won ?? 0) || 0);
  let rewardText = '';

  if (gameType === 'ludo_team') {
    const perPlayer = Math.max(
      0,
      Number(banner?.perPlayerPrize ?? banner?.per_player_prize ?? coinsWon) || 0
    );
    if (perPlayer > 0) {
      const amount = perPlayer.toLocaleString();
      rewardText = safeT(t, 's2.liveRoom.eachWonAmount', {
        amount,
        defaultValue: `🪙 ${amount} each`,
      });
    } else {
      rewardText = stripLegacyGiftEmoji(
        banner?.winRewardText ?? banner?.win_reward_text ?? banner?.receiverName ?? banner?.receiver_name ?? ''
      );
    }
  } else if (gameType === 'slot') {
    rewardText = resolveCoinAndGiftRewardText({
      t,
      banner,
      coinsWon,
      giftIconUrl,
      explicitGameType,
      legacyPrefixRe: /^🎰/u,
      resolveGiftName: resolveSlotGiftName,
    });
  } else if (gameType === 'crack') {
    rewardText = resolveCoinAndGiftRewardText({
      t,
      banner,
      coinsWon,
      giftIconUrl,
      explicitGameType,
      legacyPrefixRe: /^(?:🥚|🥇|⚪|🟫)/u,
      resolveGiftName: resolveCrackGiftName,
    });
  } else if (coinsWon > 0) {
    rewardText = `🪙 ${coinsWon.toLocaleString()}`;
  } else {
    rewardText = stripLegacyGiftEmoji(
      banner?.winRewardText ?? banner?.win_reward_text ?? banner?.receiverName ?? banner?.receiver_name ?? ''
    );
  }

  let gameLabel = '';
  switch (gameType) {
    case 'slot':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerSlots', { defaultValue: '🎰 Lucky Slots' });
      break;
    case 'spin':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerSpin', { defaultValue: '🎡 Spin Wheel' });
      break;
    case 'race':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerRace', { defaultValue: '🎲 Snakes & Ladders' });
      break;
    case 'ludo':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerLudo', { defaultValue: '🎯 Ludo' });
      break;
    case 'ludo_team':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerLudo2v2', { defaultValue: '🎯 Ludo 2v2' });
      break;
    case 'trivia':
      gameLabel = safeT(t, 's2.liveRoom.gameBannerTrivia', { defaultValue: '🧠 Dash Quiz' });
      break;
    case 'crack': {
      const eggGroup = banner?.eggGroup ?? banner?.egg_group ?? '';
      const eggOrder = banner?.eggOrder ?? banner?.egg_order;
      if (eggOrder !== undefined && eggOrder !== null && eggOrder !== '') {
        const emoji = eggGroup === 'gold' ? '🥇' : eggGroup === 'silver' ? '⚪' : '🟫';
        gameLabel = safeT(t, 's2.liveRoom.crackEggBanner', {
          emoji,
          order: eggOrder,
          defaultValue: `${emoji} Crack! Egg #${eggOrder}`,
        });
      } else {
        const hasBagGiftCode = Boolean(banner?.giftCode ?? banner?.gift_code);
        gameLabel =
          banner?.gameLabel ||
          banner?.game_label ||
          (!hasBagGiftCode ? banner?.giftName || banner?.gift_name : null) ||
          '🥚 Crack!';
      }
      break;
    }
    default:
      gameLabel =
        banner?.gameLabel ||
        banner?.game_label ||
        banner?.giftName ||
        banner?.gift_name ||
        '';
      break;
  }

  return {
    gameType,
    subjectName,
    isTeamAvatars,
    teamWinnerNames,
    teamWinnerAvatars,
    rewardText,
    giftIconUrl,
    gameLabel,
  };
}

export function buildGameWinBanner({
  gameType,
  senderName,
  senderAvatar = null,
  coinsWon = 0,
  giftCode = null,
  giftName = null,
  giftIcon = null,
  teamWinner = null,
  teamWinnerNames = null,
  teamWinnerAvatars = null,
  perPlayerPrize = null,
  eggGroup = null,
  eggOrder = null,
  roomId = null,
  isGlobal = false,
  eventId = null,
  t,
  language,
} = {}) {
  const ts = Date.now();
  const cleanTeamNames = Array.isArray(teamWinnerNames)
    ? teamWinnerNames.filter((name) => typeof name === 'string' && name.trim().length > 0)
    : null;
  const cleanTeamAvatars = Array.isArray(teamWinnerAvatars) ? teamWinnerAvatars : null;
  const resolvedEventId =
    eventId ||
    `${gameType || 'game'}:${roomId || 'room'}:${ts}:${Math.random().toString(36).slice(2, 8)}`;

  const baseBanner = {
    eventId: resolvedEventId,
    bannerKind: 'game_win',
    gameType: gameType || '',
    roomId: roomId ?? null,
    senderName: senderName || '',
    senderAvatar: senderAvatar || null,
    receiverAvatar: null,
    coinsWon: Math.max(0, Number(coinsWon || 0) || 0),
    giftCode: giftCode || null,
    giftName: giftName || null,
    giftIcon: validateGiftIconUrl(giftIcon),
    teamWinner: teamWinner || null,
    teamWinnerNames: cleanTeamNames && cleanTeamNames.length > 0 ? cleanTeamNames : null,
    teamWinnerAvatars: cleanTeamAvatars && cleanTeamAvatars.length > 0 ? cleanTeamAvatars : null,
    perPlayerPrize:
      perPlayerPrize !== undefined && perPlayerPrize !== null
        ? Math.max(0, Number(perPlayerPrize || 0) || 0)
        : null,
    eggGroup: eggGroup || null,
    eggOrder: eggOrder !== undefined && eggOrder !== null ? eggOrder : null,
    isToAll: false,
    isGlobal: Boolean(isGlobal),
    ts,
  };

  const parts = resolveGameBannerParts(t, baseBanner, language);

  return {
    ...baseBanner,
    winRewardText: parts.rewardText,
    gameLabel: parts.gameLabel,
    receiverName: parts.rewardText,
  };
}

export function toGlobalBannerBroadcastPayload(banner) {
  if (!banner || typeof banner !== 'object') return null;
  const isGameWin = isGameWinBanner(banner);
  const ts = banner.ts || Date.now();

  return {
    event_id: banner.eventId ?? banner.event_id ?? undefined,
    id: banner.id ?? undefined,
    room_id: banner.roomId ?? banner.room_id ?? null,
    broadcast_id: banner.broadcastId ?? banner.broadcast_id ?? undefined,
    banner_kind: banner.bannerKind ?? banner.banner_kind ?? (isGameWin ? 'game_win' : 'gift'),
    game_type: banner.gameType ?? banner.game_type ?? null,
    sender_id: banner.senderId ?? banner.sender_id ?? undefined,
    sender_name: banner.senderName ?? banner.sender_name ?? '',
    sender_avatar: banner.senderAvatar ?? banner.sender_avatar ?? null,
    receiver_id: banner.receiverId ?? banner.receiver_id ?? undefined,
    receiver_name: banner.receiverName ?? banner.receiver_name ?? '',
    receiver_avatar: banner.receiverAvatar ?? banner.receiver_avatar ?? null,
    gift_id: banner.giftId ?? banner.gift_id ?? undefined,
    gift_code: banner.giftCode ?? banner.gift_code ?? null,
    gift_name: banner.giftName ?? banner.gift_name ?? null,
    gift_icon: banner.giftIcon ?? banner.gift_icon ?? null,
    animation_url: banner.animationUrl ?? banner.animation_url ?? null,
    animation_duration_ms:
      banner.animationDurationMs ?? banner.animation_duration_ms ?? undefined,
    coins_spent: banner.coinsSpent ?? banner.coins_spent ?? undefined,
    quantity: banner.quantity ?? undefined,
    metadata: banner.metadata ?? undefined,
    show_in_global_ticker:
      banner.showInGlobalTicker ?? banner.show_in_global_ticker ?? undefined,
    coins_won:
      banner.coinsWon !== undefined || banner.coins_won !== undefined
        ? Math.max(0, Number(banner.coinsWon ?? banner.coins_won ?? 0) || 0)
        : undefined,
    team_winner: banner.teamWinner ?? banner.team_winner ?? null,
    team_winner_names: banner.teamWinnerNames ?? banner.team_winner_names ?? null,
    team_winner_avatars: banner.teamWinnerAvatars ?? banner.team_winner_avatars ?? null,
    per_player_prize:
      banner.perPlayerPrize !== undefined && banner.perPlayerPrize !== null
        ? Number(banner.perPlayerPrize)
        : banner.per_player_prize !== undefined && banner.per_player_prize !== null
          ? Number(banner.per_player_prize)
          : null,
    egg_group: banner.eggGroup ?? banner.egg_group ?? null,
    egg_order: banner.eggOrder ?? banner.egg_order ?? null,
    win_reward_text: banner.winRewardText ?? banner.win_reward_text ?? null,
    game_label: banner.gameLabel ?? banner.game_label ?? null,
    is_to_all: Boolean(banner.isToAll ?? banner.is_to_all),
    is_global: Boolean(banner.isGlobal ?? banner.is_global),
    ts,
  };
}

export function fromGlobalBannerBroadcastPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const isGameWin = isGameWinBanner(payload);

  return {
    eventId: payload.eventId ?? payload.event_id ?? undefined,
    id: payload.id ?? undefined,
    roomId: payload.roomId ?? payload.room_id ?? null,
    broadcastId: payload.broadcastId ?? payload.broadcast_id ?? undefined,
    bannerKind: payload.bannerKind ?? payload.banner_kind ?? (isGameWin ? 'game_win' : 'gift'),
    gameType: payload.gameType ?? payload.game_type ?? null,
    senderId: payload.senderId ?? payload.sender_id ?? undefined,
    senderName: payload.senderName ?? payload.sender_name ?? '',
    senderAvatar: payload.senderAvatar ?? payload.sender_avatar ?? null,
    receiverId: payload.receiverId ?? payload.receiver_id ?? undefined,
    receiverName: payload.receiverName ?? payload.receiver_name ?? '',
    receiverAvatar: payload.receiverAvatar ?? payload.receiver_avatar ?? null,
    giftId: payload.giftId ?? payload.gift_id ?? undefined,
    giftCode: payload.giftCode ?? payload.gift_code ?? null,
    giftName: payload.giftName ?? payload.gift_name ?? null,
    giftIcon: payload.giftIcon ?? payload.gift_icon ?? null,
    animationUrl: payload.animationUrl ?? payload.animation_url ?? null,
    animationDurationMs:
      payload.animationDurationMs ?? payload.animation_duration_ms ?? undefined,
    coinsSpent: payload.coinsSpent ?? payload.coins_spent ?? undefined,
    quantity: payload.quantity ?? undefined,
    metadata: payload.metadata ?? undefined,
    showInGlobalTicker:
      payload.showInGlobalTicker ?? payload.show_in_global_ticker ?? undefined,
    coinsWon:
      payload.coinsWon !== undefined || payload.coins_won !== undefined
        ? Math.max(0, Number(payload.coinsWon ?? payload.coins_won ?? 0) || 0)
        : undefined,
    teamWinner: payload.teamWinner ?? payload.team_winner ?? null,
    teamWinnerNames: payload.teamWinnerNames ?? payload.team_winner_names ?? null,
    teamWinnerAvatars: payload.teamWinnerAvatars ?? payload.team_winner_avatars ?? null,
    perPlayerPrize:
      payload.perPlayerPrize !== undefined && payload.perPlayerPrize !== null
        ? Number(payload.perPlayerPrize)
        : payload.per_player_prize !== undefined && payload.per_player_prize !== null
          ? Number(payload.per_player_prize)
          : null,
    eggGroup: payload.eggGroup ?? payload.egg_group ?? null,
    eggOrder: payload.eggOrder ?? payload.egg_order ?? null,
    winRewardText: payload.winRewardText ?? payload.win_reward_text ?? null,
    gameLabel: payload.gameLabel ?? payload.game_label ?? null,
    isToAll: Boolean(payload.isToAll ?? payload.is_to_all),
    isGlobal: Boolean(payload.isGlobal ?? payload.is_global),
    ts: payload.ts ?? undefined,
  };
}

export function formatBannerJumpMessage(t, banner, language) {
  if (isGameWinBanner(banner)) {
    const parts = resolveGameBannerParts(t, banner, language);
    const reward = parts.rewardText || '';
    const gameName = parts.gameLabel || '';
    return safeT(t, 's2.liveRoom.wonGameBanner', {
      reward,
      gameName,
      defaultValue: `Won ${reward} in ${gameName}`,
    });
  }

  const defaultGift = safeT(t, 's2.liveRoom.defaultGift', { defaultValue: 'Gift' });
  const giftName = banner?.giftName || banner?.gift_name || defaultGift;
  return safeT(t, 's2.liveRoom.sentGiftBanner', {
    giftName,
    defaultValue: `Sent ${giftName}`,
  });
}

export const COMBO_WINDOW_MS = 4500;
export const GROUP_COALESCE_WINDOW_MS = 1800;
export const MAX_STAGE_QUEUE = 20;
export const STAGE_STALE_TTL_MS = 45000;
export const TIER_PRIORITY = Object.freeze({
  royal: 4,
  vehicle: 3,
  large: 2,
  medium: 1,
  small: 0,
});

export const CHAT_MERGE_WINDOW_MS = 10000;

function uniqueIds(values) {
  const seen = new Set();
  const out = [];
  for (const val of values) {
    if (val === null || val === undefined || val === '') continue;
    const key = String(val);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  }
  return out;
}

function isGiftOverlayEnabled(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.show_in_room_overlay === false) return false;
  if (item.payload && typeof item.payload === 'object' && item.payload.show_in_room_overlay === false) {
    return false;
  }
  return true;
}

function isGroupRecipientMode(mode) {
  return mode === 'all' || mode === 'mic';
}

function normalizeRecipientMode(mode, isToAll = false) {
  if (mode !== null && mode !== undefined && String(mode).trim() !== '') {
    return String(mode).trim().toLowerCase();
  }
  return isToAll ? 'all' : null;
}

/**
 * Resolve the visual/playback tier for a room gift.
 */
export function resolveStageGiftTier(gift = {}) {
  const g = gift && typeof gift === 'object' ? gift : {};
  const displaySize = String(g.display_size || '').trim().toLowerCase();
  const effectLevel = String(g.effect_level || '').trim().toLowerCase();
  const animType = String(g.animation_type || '').trim().toLowerCase();
  const cost = Number(g.cost || g.gift_cost || 0) || 0;

  if (
    displaySize === 'fullscreen' ||
    effectLevel === 'global' ||
    animType === 'fullscreen' ||
    cost >= 8000
  ) {
    return 'royal';
  }
  if (displaySize === 'large' || effectLevel === 'large' || cost >= 1000) {
    return 'large';
  }
  if (displaySize === 'medium' || effectLevel === 'medium' || cost >= 150) {
    return 'medium';
  }
  return 'small';
}

/**
 * Resolve queue priority for a stage item ('gift' or 'vehicle').
 */
export function resolveStagePriority(kind, item) {
  if (kind === 'vehicle') return 3;
  const g =
    item &&
    typeof item === 'object' &&
    item.payload &&
    item.display_size === undefined &&
    item.effect_level === undefined &&
    item.animation_type === undefined &&
    item.cost === undefined &&
    item.gift_cost === undefined
      ? item.payload
      : item;
  return TIER_PRIORITY[resolveStageGiftTier(g)] ?? 0;
}

/**
 * Build deterministic combo grouping key for gifts.
 */
export function buildGiftComboKey({
  senderId,
  giftId,
  recipientMode,
  receiverId,
  batchId,
} = {}) {
  const mode = normalizeRecipientMode(recipientMode);
  if (mode === 'all' || mode === 'mic') {
    return `${senderId}:${giftId}:group:${mode}`;
  }
  if (receiverId !== null && receiverId !== undefined && String(receiverId) !== '') {
    return `${senderId}:${giftId}:single:${receiverId}`;
  }
  if (batchId) {
    return `${senderId}:${giftId}:batch:${batchId}`;
  }
  return `${senderId}:${giftId}:single:room`;
}

/**
 * Create empty stage playback state.
 */
export function createInitialStageState() {
  return { active: null, queue: [] };
}

function getStageItemFields(rawItem, fallbackNowMs) {
  const payload = rawItem?.payload && typeof rawItem.payload === 'object' ? rawItem.payload : {};
  const kind = rawItem?.kind || 'gift';
  const senderId = rawItem?.senderId ?? payload.sender_id ?? null;
  const giftId = rawItem?.giftId ?? payload.gift_id ?? null;
  const recipientMode = normalizeRecipientMode(
    rawItem?.recipientMode ?? payload.recipient_mode,
    Boolean(payload.is_to_all)
  );
  const receiverId = rawItem?.receiverId ?? payload.receiver_id ?? null;
  const batchId = rawItem?.batchId ?? payload.batch_id ?? payload.batchId ?? null;
  const comboKey =
    rawItem?.comboKey ||
    (kind === 'gift'
      ? buildGiftComboKey({ senderId, giftId, recipientMode, receiverId, batchId })
      : String(rawItem?.id ?? ''));
  const createdAt = Number.isFinite(Number(rawItem?.createdAt))
    ? Number(rawItem.createdAt)
    : fallbackNowMs;
  const recipientIds = uniqueIds([
    ...(Array.isArray(rawItem?.recipientIds) ? rawItem.recipientIds : []),
    ...(Array.isArray(payload.recipient_ids) ? payload.recipient_ids : []),
    receiverId,
  ]);
  const priority = Number.isFinite(Number(rawItem?.priority))
    ? Number(rawItem.priority)
    : resolveStagePriority(kind, rawItem);
  const quantity = Math.max(1, Number(rawItem?.quantity ?? payload.quantity ?? 1) || 1);
  const coinsSpent = Number(rawItem?.coinsSpent ?? payload.coins_spent ?? payload.total_coins ?? 0) || 0;

  return {
    ...rawItem,
    kind,
    priority,
    comboKey,
    senderId,
    giftId,
    recipientMode,
    receiverId,
    batchId,
    recipientIds,
    quantity,
    coinsSpent,
    createdAt,
    payload: rawItem?.payload ?? payload,
  };
}

function canCoalesceStageGift(existingRaw, incoming, nowMs) {
  if (!existingRaw || existingRaw.kind !== 'gift' || incoming.kind !== 'gift') return false;
  if (!isGiftOverlayEnabled(existingRaw) || !isGiftOverlayEnabled(incoming)) return false;

  const existing = getStageItemFields(existingRaw, nowMs);
  const sameBatch = Boolean(
    incoming.batchId &&
      existing.batchId &&
      String(incoming.batchId) === String(existing.batchId)
  );
  const sameComboKey = Boolean(incoming.comboKey && existing.comboKey && incoming.comboKey === existing.comboKey);

  // (a) Same comboKey within COMBO_WINDOW_MS of last activity or matching batchId.
  const lastActivityAt = Number(existingRaw?.lastEventAt ?? existing.createdAt);
  if (sameComboKey && (sameBatch || nowMs - lastActivityAt <= COMBO_WINDOW_MS)) {
    return true;
  }

  const sameSenderAndGift =
    incoming.senderId != null &&
    existing.senderId != null &&
    String(incoming.senderId) === String(existing.senderId) &&
    incoming.giftId != null &&
    existing.giftId != null &&
    String(incoming.giftId) === String(existing.giftId);

  if (!sameSenderAndGift) return false;
  if (sameBatch) return true;

  // (b) Group/multi-recipient burst within GROUP_COALESCE_WINDOW_MS.
  const withinGroupWindow = nowMs - existing.createdAt <= GROUP_COALESCE_WINDOW_MS;
  if (!withinGroupWindow) return false;

  if (isGroupRecipientMode(existing.recipientMode) || isGroupRecipientMode(incoming.recipientMode)) {
    return true;
  }

  // Distinct explicit batches should stay independent unless part of a raw multi-recipient burst.
  const hasConflictingBatches = Boolean(
    incoming.batchId &&
      existing.batchId &&
      String(incoming.batchId) !== String(existing.batchId)
  );
  if (hasConflictingBatches) return false;

  if (incoming.receiverId != null) {
    const incomingReceiver = String(incoming.receiverId);
    const hasDifferentExistingReceiver =
      (existing.receiverId != null && String(existing.receiverId) !== incomingReceiver) ||
      existing.recipientIds.some((id) => String(id) !== incomingReceiver);
    if (hasDifferentExistingReceiver) return true;
  }

  return false;
}

function mergeCoalescedStageGift(existingRaw, incoming, nowMs) {
  const existing = getStageItemFields(existingRaw, nowMs);
  const mergedRecipientIds = uniqueIds([
    ...existing.recipientIds,
    ...incoming.recipientIds,
    incoming.receiverId,
  ]);
  const addedQty = Math.max(1, Number(incoming.quantity || 1) || 1);
  const addedCoins = Number(incoming.coinsSpent || 0) || 0;
  const nextQuantity = existing.quantity + addedQty;
  const nextCoins = existing.coinsSpent + addedCoins;
  const existingPayload =
    existingRaw.payload && typeof existingRaw.payload === 'object' ? existingRaw.payload : {};
  const incomingPayload =
    incoming.payload && typeof incoming.payload === 'object' ? incoming.payload : {};
  const nextRecipientCount = Math.max(
    mergedRecipientIds.length,
    Number(existingRaw.recipientCount || 0),
    Number(incoming.recipientCount || 0),
    Number(existingPayload.recipient_count || 0),
    Number(incomingPayload.recipient_count || 0),
    mergedRecipientIds.length || 1
  );

  return {
    ...existingRaw,
    recipientMode: isGroupRecipientMode(existing.recipientMode)
      ? existing.recipientMode
      : incoming.recipientMode || existing.recipientMode,
    recipientIds: mergedRecipientIds,
    quantity: nextQuantity,
    coinsSpent: nextCoins,
    lastEventAt: nowMs,
    payload: {
      ...existingPayload,
      quantity: nextQuantity,
      coins_spent: (Number(existingPayload.coins_spent ?? existing.coinsSpent) || 0) + addedCoins,
      total_coins:
        (Number(existingPayload.total_coins ?? existingPayload.coins_spent ?? existing.coinsSpent) || 0) +
        addedCoins,
      recipient_ids: mergedRecipientIds,
      recipient_count: nextRecipientCount,
    },
  };
}

function insertPriorityQueue(queue, newItem) {
  const list = Array.isArray(queue) ? [...queue] : [];
  const newPriority = Number.isFinite(Number(newItem.priority)) ? Number(newItem.priority) : 0;

  let insertAt = list.length;
  for (let i = 0; i < list.length; i += 1) {
    const curPriority = Number.isFinite(Number(list[i]?.priority)) ? Number(list[i].priority) : 0;
    if (newPriority > curPriority) {
      insertAt = i;
      break;
    }
  }
  list.splice(insertAt, 0, newItem);

  while (list.length > MAX_STAGE_QUEUE) {
    let minPriority = Infinity;
    for (const entry of list) {
      const p = Number.isFinite(Number(entry?.priority)) ? Number(entry.priority) : 0;
      if (p < minPriority) minPriority = p;
    }
    const oldestLowestIdx = list.findIndex((entry) => {
      const p = Number.isFinite(Number(entry?.priority)) ? Number(entry.priority) : 0;
      return p === minPriority;
    });
    list.splice(oldestLowestIdx >= 0 ? oldestLowestIdx : list.length - 1, 1);
  }

  return list;
}

/**
 * Enqueue a gift or vehicle stage item with priority ordering and Q3 gift coalescing.
 */
export function enqueueStageItem(state, item, nowMs = Date.now()) {
  const current = state && typeof state === 'object' ? state : createInitialStageState();
  const active = current.active || null;
  const queue = Array.isArray(current.queue) ? current.queue : [];

  if (!item || typeof item !== 'object') {
    return { state: { active, queue }, coalesced: false };
  }

  const normalized = getStageItemFields(item, nowMs);

  if (normalized.kind === 'gift') {
    if (active && canCoalesceStageGift(active, normalized, nowMs)) {
      return {
        state: {
          active: mergeCoalescedStageGift(active, normalized, nowMs),
          queue,
        },
        coalesced: true,
      };
    }

    const matchIdx = queue.findIndex((entry) => canCoalesceStageGift(entry, normalized, nowMs));
    if (matchIdx >= 0) {
      return {
        state: {
          active,
          queue: queue.map((entry, idx) =>
            idx === matchIdx ? mergeCoalescedStageGift(entry, normalized, nowMs) : entry
          ),
        },
        coalesced: true,
      };
    }
  }

  if (normalized.kind === 'vehicle') {
    const incomingPayload = normalized.payload && typeof normalized.payload === 'object' ? normalized.payload : {};
    const incomingUid = incomingPayload.user_id ?? normalized.senderId ?? null;
    const incomingVehicleKey =
      incomingPayload.item_code || incomingPayload.video_url || incomingPayload.image_url || normalized.id || null;
    if (incomingUid != null && incomingVehicleKey) {
      const sameQueuedVehicle = queue.some((entry) => {
        if (!entry || entry.kind !== 'vehicle') return false;
        const ep = entry.payload && typeof entry.payload === 'object' ? entry.payload : {};
        const entryUid = ep.user_id ?? entry.senderId ?? null;
        const entryVehicleKey = ep.item_code || ep.video_url || ep.image_url || entry.id || null;
        return String(entryUid) === String(incomingUid) && String(entryVehicleKey) === String(incomingVehicleKey);
      });
      if (sameQueuedVehicle) {
        return {
          state: { active, queue },
          coalesced: true,
        };
      }
    }
  }

  if (!active) {
    return {
      state: { active: normalized, queue },
      coalesced: false,
    };
  }

  return {
    state: {
      active,
      queue: insertPriorityQueue(queue, normalized),
    },
    coalesced: false,
  };
}

/**
 * Advance the stage queue safely when the active item finishes.
 */
export function advanceStageQueue(state, finishedId = null, nowMs = null) {
  if (!state || typeof state !== 'object') {
    return createInitialStageState();
  }
  const queue = Array.isArray(state.queue) ? state.queue : [];
  const hasFinishedId = finishedId !== null && finishedId !== undefined && finishedId !== '';

  if (hasFinishedId) {
    if (!state.active || String(state.active.id) !== String(finishedId)) {
      return state;
    }
  }

  const freshQueue = Number.isFinite(nowMs)
    ? queue.filter((entry) => {
        if (!entry) return false;
        const entryTs = Number(entry.lastEventAt ?? entry.createdAt ?? nowMs);
        return !Number.isFinite(entryTs) || nowMs - entryTs <= STAGE_STALE_TTL_MS;
      })
    : queue;

  if (freshQueue.length === 0) {
    return { active: null, queue: [] };
  }

  const [nextActive, ...restQueue] = freshQueue;
  return {
    active: nextActive || null,
    queue: restQueue,
  };
}

function normalizeComboIncoming(incoming, nowMs) {
  const senderId = incoming.senderId ?? incoming.sender_id ?? null;
  const giftId = incoming.giftId ?? incoming.gift_id ?? null;
  const receiverId = incoming.receiverId ?? incoming.receiver_id ?? null;
  const recipientMode = normalizeRecipientMode(
    incoming.recipientMode ?? incoming.recipient_mode,
    Boolean(incoming.isToAll ?? incoming.is_to_all)
  );
  const batchId = incoming.batchId ?? incoming.batch_id ?? null;
  const comboKey =
    incoming.comboKey ||
    incoming.combo_key ||
    buildGiftComboKey({ senderId, giftId, recipientMode, receiverId, batchId });
  const qty = Math.max(1, Number(incoming.quantity ?? 1) || 1);
  const unitCost = Number(incoming.cost ?? incoming.gift_cost ?? 0) || 0;
  const coins =
    Number(
      incoming.totalCoins ??
        incoming.total_coins ??
        incoming.coinsSpent ??
        incoming.coins_spent ??
        unitCost * qty
    ) || 0;
  const recipientIds = uniqueIds([
    ...(Array.isArray(incoming.recipientIds) ? incoming.recipientIds : []),
    ...(Array.isArray(incoming.recipient_ids) ? incoming.recipient_ids : []),
    receiverId,
  ]);
  const eventIds = uniqueIds([
    ...(Array.isArray(incoming.eventIds) ? incoming.eventIds : []),
    ...(Array.isArray(incoming.event_ids) ? incoming.event_ids : []),
    incoming.eventId ?? incoming.event_id,
  ]);

  return {
    id: incoming.id || `${comboKey}:${nowMs}`,
    comboKey,
    senderId,
    senderName: incoming.senderName ?? incoming.sender_name ?? '',
    senderAvatar: incoming.senderAvatar ?? incoming.sender_avatar ?? null,
    receiverId,
    receiverName: incoming.receiverName ?? incoming.receiver_name ?? '',
    recipientMode: recipientMode || 'single',
    recipientIds,
    recipientCount: Math.max(
      recipientIds.length,
      Number(incoming.recipientCount ?? incoming.recipient_count ?? 0) || 0,
      1
    ),
    giftId,
    giftName: incoming.giftName ?? incoming.gift_name ?? '',
    giftIcon: incoming.giftIcon ?? incoming.gift_icon ?? incoming.icon_url ?? null,
    tier: incoming.tier || resolveStageGiftTier(incoming),
    batchId,
    quantity: qty,
    totalCoins: coins,
    eventIds,
  };
}

function findMatchingComboIndex(combos, norm, nowMs) {
  for (let i = combos.length - 1; i >= 0; i -= 1) {
    const c = combos[i];
    if (!c) continue;
    const sameSenderAndGift =
      norm.senderId != null &&
      c.senderId != null &&
      String(norm.senderId) === String(c.senderId) &&
      norm.giftId != null &&
      c.giftId != null &&
      String(norm.giftId) === String(c.giftId);

    if (c.comboKey && norm.comboKey && c.comboKey === norm.comboKey) {
      return i;
    }

    if (
      sameSenderAndGift &&
      norm.batchId &&
      c.batchId &&
      String(norm.batchId) === String(c.batchId)
    ) {
      return i;
    }

    if (!sameSenderAndGift) continue;

    const lastAt = Number(c.lastEventAt ?? c.createdAt ?? nowMs);
    if (isGroupRecipientMode(c.recipientMode) && nowMs - lastAt <= GROUP_COALESCE_WINDOW_MS) {
      return i;
    }

    const bothSingleRecipient =
      !isGroupRecipientMode(c.recipientMode) &&
      !isGroupRecipientMode(norm.recipientMode) &&
      (c.recipientIds?.length || 1) <= 1 &&
      norm.recipientIds.length <= 1;

    if (
      bothSingleRecipient &&
      norm.receiverId != null &&
      c.receiverId != null &&
      String(norm.receiverId) === String(c.receiverId) &&
      nowMs - lastAt <= COMBO_WINDOW_MS
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Maintain up to 2 live combo banners, aggregating streaks within COMBO_WINDOW_MS.
 */
export function upsertComboBanner(combos = [], incoming, nowMs = Date.now()) {
  const activeCombos = (Array.isArray(combos) ? combos : []).filter(
    (c) => c && Number(c.expiresAt) > nowMs
  );

  if (!incoming || typeof incoming !== 'object') {
    return activeCombos.slice(-2);
  }

  const norm = normalizeComboIncoming(incoming, nowMs);

  // Guard against duplicate delivery of an already-counted event_id.
  if (norm.eventIds.length > 0) {
    const alreadyCounted = activeCombos.some((c) => {
      const existingIds = new Set((c.eventIds || []).map(String));
      return norm.eventIds.every((eid) => existingIds.has(String(eid)));
    });
    if (alreadyCounted) {
      return activeCombos.slice(-2);
    }
  }

  const matchIdx = findMatchingComboIndex(activeCombos, norm, nowMs);
  if (matchIdx >= 0) {
    const existing = activeCombos[matchIdx];
    const mergedRecipientIds = uniqueIds([
      ...(existing.recipientIds || []),
      ...norm.recipientIds,
    ]);
    const mergedEventIds = uniqueIds([...(existing.eventIds || []), ...norm.eventIds]);
    const updated = {
      ...existing,
      senderName: norm.senderName || existing.senderName,
      senderAvatar: norm.senderAvatar || existing.senderAvatar,
      receiverName: norm.receiverName || existing.receiverName,
      recipientMode: isGroupRecipientMode(existing.recipientMode)
        ? existing.recipientMode
        : norm.recipientMode || existing.recipientMode,
      recipientIds: mergedRecipientIds,
      recipientCount: Math.max(
        mergedRecipientIds.length,
        Number(existing.recipientCount || 0),
        norm.recipientCount
      ),
      giftName: norm.giftName || existing.giftName,
      giftIcon: norm.giftIcon || existing.giftIcon,
      tier: norm.tier || existing.tier,
      quantity: (Number(existing.quantity) || 0) + norm.quantity,
      totalCoins: (Number(existing.totalCoins) || 0) + norm.totalCoins,
      pulseCount: (Number(existing.pulseCount) || 1) + 1,
      lastEventAt: nowMs,
      expiresAt: nowMs + COMBO_WINDOW_MS,
      eventIds: mergedEventIds,
    };
    const withoutMatched = activeCombos.filter((_, idx) => idx !== matchIdx);
    return [...withoutMatched, updated].slice(-2);
  }

  const created = {
    id: norm.id,
    comboKey: norm.comboKey,
    senderId: norm.senderId,
    senderName: norm.senderName,
    senderAvatar: norm.senderAvatar,
    receiverId: norm.receiverId,
    receiverName: norm.receiverName,
    recipientMode: norm.recipientMode,
    recipientIds: norm.recipientIds,
    recipientCount: norm.recipientCount,
    giftId: norm.giftId,
    giftName: norm.giftName,
    giftIcon: norm.giftIcon,
    tier: norm.tier,
    batchId: norm.batchId,
    quantity: norm.quantity,
    totalCoins: norm.totalCoins,
    pulseCount: 1,
    createdAt: nowMs,
    lastEventAt: nowMs,
    expiresAt: nowMs + COMBO_WINDOW_MS,
    eventIds: norm.eventIds,
  };

  return [...activeCombos, created].slice(-2);
}

function isGiftChatMessage(msg) {
  if (!msg || typeof msg !== 'object') return false;
  return (
    msg.type === 'gift_notification' ||
    msg.type === 'gift' ||
    msg.content_type === 'gift'
  );
}

function resolveChatMessageTimestamp(msg, fallbackNowMs) {
  if (Number.isFinite(Number(msg?._lastMergedAt))) {
    return Number(msg._lastMergedAt);
  }
  if (Number.isFinite(Number(msg?.ts))) {
    return Number(msg.ts);
  }
  if (msg?.created_at) {
    const parsed = Date.parse(msg.created_at);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackNowMs;
}

function resolveChatComboKey(msg) {
  if (msg?.comboKey) return msg.comboKey;
  if (msg?.combo_key) return msg.combo_key;
  const senderId = msg?.sender_id ?? msg?.senderId ?? '';
  const giftId = msg?.gift_id ?? msg?.giftId ?? msg?.gift_name ?? '';
  const recipientMode = normalizeRecipientMode(
    msg?.recipient_mode ?? msg?.recipientMode,
    Boolean(msg?.is_to_all ?? msg?.isToAll)
  );
  const receiverId = msg?.receiver_id ?? msg?.receiverId ?? '';
  const batchId = msg?.batch_id ?? msg?.batchId ?? null;
  return buildGiftComboKey({ senderId, giftId, recipientMode, receiverId, batchId });
}

/**
 * Deduplicate gift events by event_id/id and coalesce batch/rapid gift chat rows in-place.
 */
export function mergeAggregatedGiftChatMessage(messages = [], incoming, nowMs = Date.now()) {
  const list = Array.isArray(messages) ? messages : [];
  if (!incoming || typeof incoming !== 'object') return list;

  if (incoming.type && !isGiftChatMessage(incoming)) {
    if (incoming.id !== null && incoming.id !== undefined && list.some((m) => m && m.id === incoming.id)) {
      return list;
    }
    return [...list, incoming];
  }

  const incomingIsVisibleNotif = incoming.type === 'gift_notification';
  const incomingEventId = incoming.event_id ?? incoming.eventId ?? null;
  const incomingEventIds = uniqueIds([
    ...(Array.isArray(incoming.event_ids) ? incoming.event_ids : []),
    ...(Array.isArray(incoming.eventIds) ? incoming.eventIds : []),
    incomingEventId,
  ]);

  // Exact id / event_id deduplication.
  for (const existing of list) {
    if (!existing) continue;
    if (incomingIsVisibleNotif && existing.type !== 'gift_notification') continue;
    if (incoming.id !== null && incoming.id !== undefined && existing.id === incoming.id) {
      return list;
    }
    const existingIds = new Set(
      uniqueIds([
        ...(Array.isArray(existing.event_ids) ? existing.event_ids : []),
        ...(Array.isArray(existing.eventIds) ? existing.eventIds : []),
        existing.event_id ?? existing.eventId,
      ]).map(String)
    );
    if (incomingEventId !== null && incomingEventId !== undefined && existingIds.has(String(incomingEventId))) {
      return list;
    }
    if (
      incomingEventIds.length > 0 &&
      incomingEventIds.every((eid) => existingIds.has(String(eid)))
    ) {
      return list;
    }
  }

  const incomingBatchId = incoming.batch_id ?? incoming.batchId ?? null;
  const incomingComboKey = resolveChatComboKey(incoming);
  const incomingQty = Math.max(1, Number(incoming.quantity || 1) || 1);
  const incomingCoins =
    Number(incoming.total_coins ?? incoming.totalCoins ?? incoming.coins_spent ?? incoming.coinsSpent ?? 0) || 0;
  const incomingSenderId = incoming.sender_id ?? incoming.senderId ?? null;
  const incomingGiftId = incoming.gift_id ?? incoming.giftId ?? null;
  const incomingReceiverId = incoming.receiver_id ?? incoming.receiverId ?? null;
  const incomingMode =
    normalizeRecipientMode(
      incoming.recipient_mode ?? incoming.recipientMode,
      Boolean(incoming.is_to_all ?? incoming.isToAll)
    ) || 'specific';
  const incomingRecipientIds = uniqueIds([
    ...(Array.isArray(incoming.recipient_ids) ? incoming.recipient_ids : []),
    ...(Array.isArray(incoming.recipientIds) ? incoming.recipientIds : []),
    incomingReceiverId,
  ]);

  let matchIdx = -1;
  let matchIsEchoRace = false;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const existing = list[i];
    if (!isGiftChatMessage(existing)) continue;
    if (incomingIsVisibleNotif && existing.type !== 'gift_notification') continue;

    const existingBatchId = existing.batch_id ?? existing.batchId ?? null;
    const isDistinctBatch = Boolean(
      existingBatchId &&
        incomingBatchId &&
        String(existingBatchId) !== String(incomingBatchId)
    );
    const existingEventIds = uniqueIds([
      ...(Array.isArray(existing.event_ids) ? existing.event_ids : []),
      ...(Array.isArray(existing.eventIds) ? existing.eventIds : []),
      existing.event_id ?? existing.eventId,
    ]);
    const hasMissingEventIds = existingEventIds.length === 0 || incomingEventIds.length === 0;
    const existingQty = Math.max(1, Number(existing.quantity || 1) || 1);
    const existingTs = resolveChatMessageTimestamp(existing, nowMs);
    const elapsedMs = Math.abs(nowMs - existingTs);

    if (incomingBatchId && existingBatchId && String(incomingBatchId) === String(existingBatchId)) {
      matchIdx = i;
      matchIsEchoRace = hasMissingEventIds && existingQty === incomingQty;
      break;
    }

    const existingComboKey = resolveChatComboKey(existing);
    if (
      existingComboKey &&
      incomingComboKey &&
      existingComboKey === incomingComboKey &&
      elapsedMs <= CHAT_MERGE_WINDOW_MS
    ) {
      matchIdx = i;
      matchIsEchoRace =
        !isDistinctBatch &&
        hasMissingEventIds &&
        existingQty === incomingQty &&
        elapsedMs <= 1500;
      break;
    }

    const existingMode =
      normalizeRecipientMode(
        existing.recipient_mode ?? existing.recipientMode,
        Boolean(existing.is_to_all ?? existing.isToAll)
      ) || 'specific';
    const isGroupMode = incomingMode === 'mic' || incomingMode === 'all';
    const sameIdentity =
      incomingSenderId != null &&
      (existing.sender_id ?? existing.senderId) != null &&
      String(incomingSenderId) === String(existing.sender_id ?? existing.senderId) &&
      incomingGiftId != null &&
      (existing.gift_id ?? existing.giftId) != null &&
      String(incomingGiftId) === String(existing.gift_id ?? existing.giftId) &&
      incomingMode === existingMode &&
      (isGroupMode ||
        String(incomingReceiverId ?? '') === String(existing.receiver_id ?? existing.receiverId ?? ''));

    if (
      sameIdentity &&
      hasMissingEventIds &&
      !isDistinctBatch &&
      existingQty === incomingQty &&
      elapsedMs <= 1500
    ) {
      matchIdx = i;
      matchIsEchoRace = true;
      break;
    }

    if (
      sameIdentity &&
      (!hasMissingEventIds || isDistinctBatch) &&
      elapsedMs <= CHAT_MERGE_WINDOW_MS
    ) {
      matchIdx = i;
      matchIsEchoRace = false;
      break;
    }
  }

  if (matchIdx >= 0) {
    const existing = list[matchIdx];
    const mergedRecipients = uniqueIds([
      ...(Array.isArray(existing.recipient_ids) ? existing.recipient_ids : []),
      ...(Array.isArray(existing.recipientIds) ? existing.recipientIds : []),
      existing.receiver_id ?? existing.receiverId,
      ...incomingRecipientIds,
    ]);
    const mergedEvents = uniqueIds([
      ...(Array.isArray(existing.event_ids) ? existing.event_ids : []),
      ...(Array.isArray(existing.eventIds) ? existing.eventIds : []),
      existing.event_id ?? existing.eventId,
      ...incomingEventIds,
    ]);
    const existingQty = Math.max(1, Number(existing.quantity || 1) || 1);
    const existingCoins =
      Number(existing.total_coins ?? existing.totalCoins ?? existing.coins_spent ?? 0) || 0;
    const nextQty = matchIsEchoRace ? existingQty : existingQty + incomingQty;
    const nextCoins = matchIsEchoRace
      ? existingCoins || incomingCoins
      : existingCoins + incomingCoins;
    const nextRecipientCount = Math.max(
      mergedRecipients.length,
      Number(existing.recipient_count ?? existing.recipientCount ?? 0) || 0,
      Number(incoming.recipient_count ?? incoming.recipientCount ?? 0) || 0,
      1
    );

    const updated = {
      ...existing,
      quantity: nextQty,
      total_coins: nextCoins,
      coins_spent: nextCoins,
      recipient_ids: mergedRecipients,
      recipient_count: nextRecipientCount,
      event_id: existing.event_id || existing.eventId || incomingEventId || undefined,
      event_ids: mergedEvents,
      batch_id: existing.batch_id || existing.batchId || incomingBatchId || undefined,
      comboKey: existing.comboKey || incomingComboKey,
      is_to_all: Boolean(
        existing.is_to_all ||
          incoming.is_to_all ||
          existing.recipient_mode === 'all' ||
          incoming.recipient_mode === 'all'
      ),
      recipient_mode:
        existing.recipient_mode ||
        existing.recipientMode ||
        incoming.recipient_mode ||
        incoming.recipientMode ||
        undefined,
      _comboPulse: (Number(existing._comboPulse) || 1) + (matchIsEchoRace ? 0 : 1),
      _lastMergedAt: nowMs,
    };

    return list.map((msg, idx) => (idx === matchIdx ? updated : msg));
  }

  const normalizedIncoming = {
    ...incoming,
    quantity: incomingQty,
    total_coins: incomingCoins,
    recipient_ids: incomingRecipientIds,
    recipient_count: Math.max(
      incomingRecipientIds.length,
      Number(incoming.recipient_count ?? incoming.recipientCount ?? 0) || 0,
      1
    ),
    event_ids: incomingEventIds,
    comboKey: incomingComboKey,
    _lastMergedAt: nowMs,
  };

  return [...list, normalizedIncoming];
}

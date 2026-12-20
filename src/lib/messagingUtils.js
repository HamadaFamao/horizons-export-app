import i18n from '@/i18n';
import { supabase } from './supabaseClient';
import { loadPublicIdentity } from './publicIdentity';

/**
 * Check mutual block status between two users (`public.blocks`: `blocker`, `blocked`)
 */
export const checkBlockStatus = async (currentUserId, otherUserId) => {
  if (!currentUserId || !otherUserId || currentUserId === otherUserId) {
    return { isBlocked: false, blockedByMe: false, blockedByOther: false };
  }

  try {
    const { data, error } = await supabase
      .from('blocks')
      .select('blocker, blocked')
      .or(
        `and(blocker.eq.${currentUserId},blocked.eq.${otherUserId}),and(blocker.eq.${otherUserId},blocked.eq.${currentUserId})`
      );

    if (error || !Array.isArray(data)) {
      return { isBlocked: false, blockedByMe: false, blockedByOther: false };
    }

    const blockedByMe = data.some(
      (row) => row.blocker === currentUserId && row.blocked === otherUserId
    );
    const blockedByOther = data.some(
      (row) => row.blocker === otherUserId && row.blocked === currentUserId
    );

    return {
      isBlocked: blockedByMe || blockedByOther,
      blockedByMe,
      blockedByOther,
    };
  } catch (err) {
    console.error('Error checking block status:', err);
    return { isBlocked: false, blockedByMe: false, blockedByOther: false };
  }
};

/**
 * Normalize a raw thread row (from `get_user_threads_with_details` RPC or bounded fallback)
 * so both `MessagesPage` and `InboxPage` receive the exact expected shape.
 */
export const normalizeThreadRow = (raw, currentUserId = null) => {
  if (!raw || typeof raw !== 'object') return null;

  const threadId = raw.id || raw.thread_id || null;
  if (!threadId) return null;

  const nestedProfile =
    raw.other_user ||
    raw.participant ||
    raw.otherUserProfile ||
    raw.other_participant ||
    null;

  const nestedLastMsg =
    raw.last_message && typeof raw.last_message === 'object'
      ? raw.last_message
      : null;

  const otherUserId =
    nestedProfile?.id ||
    raw.other_user_id ||
    raw.otherUserId ||
    (currentUserId && raw.user_a && raw.user_b
      ? raw.user_a === currentUserId
        ? raw.user_b
        : raw.user_a
      : null);

  const otherUserProfile = {
    id: otherUserId,
    profile_id: nestedProfile?.profile_id ?? raw.other_user_profile_id ?? null,
    name: nestedProfile?.name ?? raw.other_user_name ?? null,
    age: nestedProfile?.age ?? raw.other_user_age ?? null,
    gender: nestedProfile?.gender ?? raw.other_user_gender ?? null,
    avatar_url: nestedProfile?.avatar_url ?? raw.other_user_avatar_url ?? null,
    verified: Boolean(nestedProfile?.verified ?? raw.other_user_verified ?? false),
    is_vip: Boolean(nestedProfile?.is_vip ?? raw.other_user_is_vip ?? false),
    vip_until: nestedProfile?.vip_until ?? raw.other_user_vip_until ?? null,
    plan: nestedProfile?.plan ?? raw.other_user_plan ?? null,
    living_in: nestedProfile?.living_in ?? raw.other_user_living_in ?? null,
    country: nestedProfile?.country ?? raw.other_user_country ?? null,
    last_seen: nestedProfile?.last_seen ?? raw.other_user_last_seen ?? null,
  };

  const rawBody =
    nestedLastMsg?.content ??
    nestedLastMsg?.body ??
    (typeof raw.last_message === 'string' ? raw.last_message : null) ??
    raw.last_message_body ??
    raw.last_message_content ??
    raw.lastMessage ??
    '';

  const cleanBody = typeof rawBody === 'string' ? rawBody : '';

  const lastMessageTime =
    nestedLastMsg?.created_at ??
    raw.last_message_created_at ??
    raw.lastMessageTime ??
    raw.updated_at ??
    raw.created_at ??
    null;

  const lastMessageSenderId =
    nestedLastMsg?.sender_id ??
    raw.last_message_sender_id ??
    raw.lastMessageSenderId ??
    null;

  const unreadCount = Number(raw.unread_count ?? raw.unreadCount ?? 0) || 0;
  const blockedByMe = Boolean(raw.blocked_by_me ?? raw.blockedByMe ?? false);
  const blockedByOther = Boolean(raw.blocked_by_other ?? raw.blockedByOther ?? false);
  const isBlocked = Boolean(
    raw.is_blocked ?? raw.isBlocked ?? (blockedByMe || blockedByOther)
  );

  return {
    id: threadId,
    thread_id: threadId,
    otherUserId,
    other_user_id: otherUserId,
    other_user: otherUserProfile,
    otherUserProfile,
    other_user_profile_id: otherUserProfile.profile_id,
    other_user_name: otherUserProfile.name,
    other_user_avatar_url: otherUserProfile.avatar_url,
    lastMessage: cleanBody || i18n.t('s2.libs.noMessagesYet'),
    last_message_body: cleanBody,
    lastMessageTime,
    last_message_created_at: lastMessageTime,
    lastMessageSenderId,
    unreadCount,
    unread_count: unreadCount,
    isBlocked,
    is_blocked: isBlocked,
    blockedByMe,
    blockedByOther,
    openUntil: raw.open_until ?? raw.openUntil ?? null,
    requestStatus: raw.request_status ?? raw.requestStatus ?? 'accepted',
    requestedBy: raw.requested_by ?? raw.requestedBy ?? null,
  };
};

/**
 * Get or create a thread between two users
 */
export const getOrCreateThread = async (currentUserId, otherUserId) => {
  if (!currentUserId || !otherUserId) {
    throw new Error('Both user IDs are required');
  }

  try {
    const { data: existingThread } = await supabase
      .from('threads')
      .select('id')
      .or(
        `and(user_a.eq.${currentUserId},user_b.eq.${otherUserId}),and(user_a.eq.${otherUserId},user_b.eq.${currentUserId})`
      )
      .limit(1)
      .maybeSingle();

    if (existingThread?.id) {
      return existingThread.id;
    }

    const { data: newThread, error: insertError } = await supabase
      .from('threads')
      .insert({
        user_a: currentUserId,
        user_b: otherUserId,
      })
      .select('id')
      .single();

    if (insertError) throw insertError;
    return newThread.id;
  } catch (error) {
    console.error('Error getting/creating thread:', error);
    throw error;
  }
};

/**
 * Bounded batch fallback for fetching user threads (uses `loadPublicIdentity` -> `v_user_profile_public` only)
 */
const fetchUserThreadsFallback = async (userId, limit = 50, offset = 0) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const { data: threads, error: threadsError } = await supabase
    .from('threads')
    .select(
      `
      id,
      user_a,
      user_b,
      created_at,
      open_until,
      request_status,
      requested_by,
      messages (
        id,
        body,
        created_at,
        sender_id,
        deleted_for_user_a,
        deleted_for_user_b
      )
    `
    )
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order('created_at', { ascending: false })
    .order('created_at', { foreignTable: 'messages', ascending: false })
    .limit(1, { foreignTable: 'messages' })
    .range(safeOffset, safeOffset + safeLimit - 1);

  if (threadsError) throw threadsError;
  if (!Array.isArray(threads) || threads.length === 0) {
    return [];
  }

  const threadIds = threads.map((t) => t.id).filter(Boolean);
  const otherUserIds = [
    ...new Set(
      threads
        .map((t) => (t.user_a === userId ? t.user_b : t.user_a))
        .filter(Boolean)
    ),
  ];

  const [identityMap, unreadRes, blocksRes] = await Promise.all([
    otherUserIds.length > 0
      ? loadPublicIdentity(supabase, otherUserIds).catch(() => new Map())
      : Promise.resolve(new Map()),
    threadIds.length > 0
      ? supabase
          .from('unread_messages')
          .select('thread_id, unread_count')
          .eq('user_id', userId)
          .in('thread_id', threadIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('blocks')
      .select('blocker, blocked')
      .or(`blocker.eq.${userId},blocked.eq.${userId}`),
  ]);

  const unreadMap = new Map(
    (unreadRes.data || []).map((u) => [u.thread_id, Number(u.unread_count) || 0])
  );

  const blockedByMeSet = new Set();
  const blockedByOtherSet = new Set();
  (blocksRes.data || []).forEach((b) => {
    if (b.blocker === userId && b.blocked) blockedByMeSet.add(b.blocked);
    if (b.blocked === userId && b.blocker) blockedByOtherSet.add(b.blocker);
  });

  const normalized = threads
    .map((thread) => {
      const isUserA = thread.user_a === userId;
      const otherUserId = isUserA ? thread.user_b : thread.user_a;
      const deleteFlag = isUserA ? 'deleted_for_user_a' : 'deleted_for_user_b';
      const visibleMessages = (thread.messages || []).filter((m) => !m[deleteFlag]);
      const latestMsg = visibleMessages[0] || null;
      const blockedByMe = Boolean(otherUserId && blockedByMeSet.has(otherUserId));
      const blockedByOther = Boolean(otherUserId && blockedByOtherSet.has(otherUserId));

      return normalizeThreadRow(
        {
          id: thread.id,
          created_at: thread.created_at,
          open_until: thread.open_until,
          request_status: thread.request_status || 'accepted',
          requested_by: thread.requested_by || null,
          other_user_id: otherUserId,
          other_user: identityMap.get(otherUserId) || { id: otherUserId },
          last_message: latestMsg
            ? {
                content: latestMsg.body,
                created_at: latestMsg.created_at,
                sender_id: latestMsg.sender_id,
              }
            : null,
          unread_count: unreadMap.get(thread.id) || 0,
          blocked_by_me: blockedByMe,
          blocked_by_other: blockedByOther,
          is_blocked: blockedByMe || blockedByOther,
        },
        userId
      );
    })
    .filter(Boolean);

  return normalized.sort((a, b) => {
    const timeA = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
    const timeB = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
    return timeB - timeA;
  });
};

/**
 * Fetch paginated threads for current user via single-query RPC `get_user_threads_with_details`.
 */
export const fetchUserThreads = async (userId, { limit = 50, offset = 0 } = {}) => {
  if (!userId) {
    throw new Error('User ID is required');
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'get_user_threads_with_details',
      {
        p_limit: safeLimit,
        p_offset: safeOffset,
      }
    );

    if (!rpcError && rpcData != null) {
      const rawRows = Array.isArray(rpcData)
        ? rpcData
        : Array.isArray(rpcData?.threads)
          ? rpcData.threads
          : Array.isArray(rpcData?.items)
            ? rpcData.items
            : null;

      if (Array.isArray(rawRows)) {
        return rawRows
          .map((row) => normalizeThreadRow(row, userId))
          .filter(Boolean)
          .sort((a, b) => {
            const timeA = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
            const timeB = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
            return timeB - timeA;
          });
      }
    }

    return await fetchUserThreadsFallback(userId, safeLimit, safeOffset);
  } catch (error) {
    console.error('Error fetching threads:', error);
    throw error;
  }
};

/**
 * Fetch recent messages for a thread (bounded to prevent full-history memory spikes)
 */
export const fetchThreadMessages = async (threadId, limit = 100) => {
  if (!threadId) {
    throw new Error('Thread ID is required');
  }

  try {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const { data: messages, error } = await supabase
      .from('messages')
      .select('id, thread_id, sender_id, content:body, created_at, seen_at')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) throw error;
    return (messages || []).slice().reverse();
  } catch (error) {
    console.error('Error fetching messages:', error);
    throw error;
  }
};

/**
 * Send a message
 */
export const sendMessage = async (threadId, senderId, content) => {
  if (!threadId || !senderId || !content?.trim()) {
    throw new Error('Thread ID, sender ID, and content are required');
  }

  try {
    const { data: message, error } = await supabase
      .from('messages')
      .insert({
        thread_id: threadId,
        sender_id: senderId,
        body: content.trim(),
      })
      .select('id, thread_id, sender_id, content:body, created_at, seen_at')
      .single();

    if (error) throw error;
    return message;
  } catch (error) {
    console.error('Error sending message:', error);
    throw error;
  }
};

/**
 * Subscribe to real-time messages for a thread
 */
export const subscribeToThreadMessages = (threadId, callback) => {
  if (!threadId) {
    console.error('Thread ID is required for subscription');
    return () => {};
  }

  const channel = supabase
    .channel(`messages:${threadId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `thread_id=eq.${threadId}`,
      },
      (payload) => {
        const newMessage = {
          ...payload.new,
          content: payload.new.body,
        };
        callback(newMessage);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

/**
 * Format relative time for message timestamps (21 languages)
 */
export const formatMessageTime = (dateString, langOrIsAr = null) => {
  if (!dateString) return '';

  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';

  const lng =
    typeof langOrIsAr === 'string' && langOrIsAr.trim()
      ? langOrIsAr.trim()
      : langOrIsAr === true
        ? 'ar'
        : i18n.resolvedLanguage || i18n.language || 'en';

  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return i18n.t('s2.libs.timeNow', { lng });
  if (diffMins < 60) return i18n.t('s2.libs.timeMinutesAgo', { count: diffMins, lng });
  if (diffHours < 24) return i18n.t('s2.libs.timeHoursAgo', { count: diffHours, lng });
  if (diffDays < 7) return i18n.t('s2.libs.timeDaysAgo', { count: diffDays, lng });

  return date.toLocaleDateString(lng);
};

/**
 * Mark messages as read for a thread
 */
export const markThreadAsRead = async (userId, threadId) => {
  if (!userId || !threadId) return;

  try {
    await supabase
      .from('unread_messages')
      .update({ unread_count: 0 })
      .eq('user_id', userId)
      .eq('thread_id', threadId);
  } catch (error) {
    console.error('Error marking thread as read:', error);
  }
};

/**
 * Get unread count for a specific thread
 */
export const getThreadUnreadCount = async (userId, threadId) => {
  if (!userId || !threadId) return 0;

  try {
    const { data, error } = await supabase
      .from('unread_messages')
      .select('unread_count')
      .eq('user_id', userId)
      .eq('thread_id', threadId)
      .maybeSingle();

    if (error || !data) return 0;
    return data.unread_count || 0;
  } catch (error) {
    console.error('Error getting unread count:', error);
    return 0;
  }
};

/**
 * Get total unread count across all threads
 */
export const getTotalUnreadCount = async (userId) => {
  if (!userId) return 0;

  try {
    const { data, error } = await supabase
      .from('unread_messages')
      .select('unread_count')
      .eq('user_id', userId);

    if (error || !data) return 0;
    return data.reduce((sum, item) => sum + (item.unread_count || 0), 0);
  } catch (error) {
    console.error('Error getting total unread count:', error);
    return 0;
  }
};

/**
 * Subscribe to unread message changes for a user
 */
export const subscribeToUnreadMessages = (userId, callback) => {
  if (!userId) return () => {};

  const channel = supabase
    .channel(`unread:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'unread_messages',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        callback(payload);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

/**
 * Subscribe to new messages for a user's unread notifications
 */
export const subscribeToNewMessages = (userId, callback) => {
  if (!userId) return () => {};

  const channel = supabase
    .channel(`messages:unread:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'unread_messages',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (callback) callback(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

// ============================================================================
// DM Privacy & Message Requests (FAMO-000037 — independent from DND)
// ============================================================================
export const getMyDmPrivacy = async () => {
  const { data, error } = await supabase.rpc('get_my_dm_privacy');
  if (error) throw error;
  return {
    dm_privacy: data?.dm_privacy === 'friends' ? 'friends' : 'everyone',
    do_not_disturb: Boolean(data?.do_not_disturb),
  };
};

export const setMyDmPrivacy = async (dmPrivacy) => {
  const clean = dmPrivacy === 'friends' ? 'friends' : 'everyone';
  const { data, error } = await supabase.rpc('set_my_dm_privacy', {
    p_dm_privacy: clean,
  });
  if (error) throw error;
  return data;
};

export const getThreadDmState = async (threadId) => {
  if (!threadId) return null;
  const { data, error } = await supabase.rpc('get_thread_dm_state', {
    p_thread_id: threadId,
  });
  if (error) throw error;
  return data || null;
};

export const respondToDmRequest = async (threadId, action) => {
  const cleanAction = action === 'accept' ? 'accept' : 'reject';
  const { data, error } = await supabase.rpc('respond_to_dm_request', {
    p_thread_id: threadId,
    p_action: cleanAction,
  });
  if (error) throw error;
  return data;
};

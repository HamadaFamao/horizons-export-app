import LiveSocialActions from './LiveSocialActions';
import useRoomEmojiInteraction from '@/hooks/useRoomEmojiInteraction';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, Smile, X, MoreHorizontal, Gift, Pin, Clock, HelpCircle } from 'lucide-react';
import { ROOM_EMOJIS } from '@/lib/roomEmojis';
import { RoomEmojiAsset, RoomEmojiEffects } from '@/components/room/RoomChat';
import { broadcast, broadcastMessage } from '@/lib/broadcast';
import { supabase } from '@/lib/supabaseClient';
import { watchCollaborationSignals } from '@/lib/collaborationRealtime';
import { coalescedRefresh } from '@/lib/coalescedRefresh';
import { recordBroadcastDiagnostic } from '@/lib/broadcastDiagnostics';
import useShareViewport from '@/hooks/useShareViewport';
import useParticipantIdentities from '@/hooks/useParticipantIdentities';
import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import { GiftAsset } from '@/components/room/GiftPanel';
import { CosmeticAvatar, CosmeticBadge, bubbleStyle } from '@/features/inventory/CosmeticAppearance';
import { createAppearanceReader, createAppearanceRequest } from '@/features/inventory/appearance';
import { useAuth } from '@/contexts/AuthContext';
import { CoinDropHistoryCard } from '@/components/gifts/CoinDropChatUI';
import { parseSafeTimestampMs } from '@/lib/coinDropService';

export default function ClassicLiveChat({
  toolOpen = false,
  mediaControls,
  id,
  canWrite,
  onJoin,
  ended,
  muted,
  moderator,
  onModerate,
  actionBusy,
  draft = '',
  onDraft,
  onSelect,
  people = [],
  giftEvents = [],
  expanded,
  onOpen,
  onClose,
  onGift,
  onGlobalMessage,
  onMusic,
  musicPlaying = false,
  onGuests,
  onShare,
  onMore,
  pendingGuests,
  mentionTarget,
  onMentionConsumed,
  onViewport,
  pinnedMessage = null,
  slowModeSeconds = 0,
  qaEnabled = false,
  onOpenQa,
  settledCoinDrops = [],
  coinDropTierConfigs = null,
  onOpenCoinDropDetails,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const { user } = useAuth();
  const [appearanceMap, setAppearanceMap] = useState({});
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState(draft);
  const [reply, setReply] = useState(null);
  const [mentions, setMentions] = useState([]);
  const [emoji, setEmoji] = useState(false);
  const [effects, setEffects] = useState([]);
  const [welcome, setWelcome] = useState('');
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [effectiveSlowMode, setEffectiveSlowMode] = useState(Number(slowModeSeconds || 0));

  useEffect(() => {
    setEffectiveSlowMode(Number(slowModeSeconds || 0));
  }, [slowModeSeconds]);

  useEffect(() => {
    if (!cooldownUntil || moderator) {
      setCooldownLeft(0);
      return undefined;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownLeft(rem);
      if (rem <= 0) setCooldownUntil(0);
    };
    tick();
    const timer = setInterval(tick, 400);
    return () => clearInterval(timer);
  }, [cooldownUntil, moderator]);

  useEffect(() => {
    if (toolOpen) setEmoji(false);
  }, [toolOpen]);
  useEffect(() => {
    if (!emoji) return;
    const close = (e) => {
      if (e.key === 'Escape') setEmoji(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [emoji]);

  const chatBoundary = useRef(null);
  const seenEffects = useRef(new Set());
  const identityFor = useParticipantIdentities([
    ...messages.map((m) => ({ id: m.sender_id, name: m.name, avatar_url: m.avatar_url })),
    ...giftEvents.flatMap((g) => [
      { id: g.sender_id, name: g.sender_name },
      { id: g.recipient_id, name: g.recipient_name },
    ]),
  ]);
  const socialGifts = giftEvents.filter(
    (g) => chatBoundary.current && Date.parse(g.created_at) >= Date.parse(chatBoundary.current)
  );
  const giftMessage = (g) => (
    <li key={'gift:' + g.id} className="classic-chat-gift" aria-label={t('s3.classicChat.giftDeliveredAria')}>
      <img src={identityFor({ id: g.sender_id })?.avatar_url || '/default-avatar.svg'} alt="" />
      <strong>{g.sender_name}</strong>
      <GiftAsset url={g.icon_url || g.animation_url} alt={g.gift_name} className="classic-chat-gift-art" />
      <span>{g.gift_name} →</span>
      <img src={identityFor({ id: g.recipient_id })?.avatar_url || '/default-avatar.svg'} alt="" />
      <strong>{g.recipient_name}</strong>
    </li>
  );
  useEffect(() => {
    if (!effects.length) return;
    const timer = setTimeout(
      () => setEffects((v) => v.filter((e) => Date.now() - e.at < 2800)),
      Math.max(0, 2800 - (Date.now() - effects[0].at))
    );
    return () => clearTimeout(timer);
  }, [effects]);

  const pendingFocus = useRef(false);
  const input = useRef(null);
  const stream = useRef(null);
  const active = useRef(true);
  const locked = useRef(false);
  const request = useRef(crypto.randomUUID());
  const ticket = useRef(0);
  const anchored = useRef(true);
  const draftText = useRef(text);
  draftText.current = text;
  const newestMessageId = messages.at(-1)?.id;
  const newestGiftId = socialGifts.at(-1)?.id;
  const newestSettledCoinDropId = Array.isArray(settledCoinDrops)
    ? settledCoinDrops[0]?.id || settledCoinDrops.at(-1)?.id
    : null;
  useEffect(() => {
    if (stream.current && anchored.current) stream.current.scrollTop = stream.current.scrollHeight;
  }, [newestMessageId, newestGiftId, newestSettledCoinDropId]);

  const viewport = useShareViewport(!expanded, input);
  useEffect(() => {
    onViewport?.(viewport);
    recordBroadcastDiagnostic('viewport', viewport.typing ? 'keyboard_visible' : 'keyboard_hidden', 0, {
      ...viewport.metrics,
      standalone: window.matchMedia('(display-mode: standalone)').matches,
    });
  }, [viewport, onViewport]);

  useEffect(() => {
    if (!mentionTarget) return;
    const next = draftText.current + '@' + mentionTarget.name + ' ';
    setText(next);
    onDraft?.(next);
    setMentions((v) => [...v.filter((x) => x.user_id !== mentionTarget.user_id), mentionTarget].slice(-5));
    request.current = crypto.randomUUID();
    input.current?.focus({ preventScroll: true });
    onMentionConsumed?.();
  }, [mentionTarget, onMentionConsumed, onDraft]);

  useEffect(() => {
    if (!expanded && canWrite && pendingFocus.current) {
      input.current?.focus({ preventScroll: true });
      pendingFocus.current = false;
    }
  }, [expanded, canWrite, reply]);

  const invalidate = useCallback(() => {
    ticket.current++;
  }, []);
  const edit = (value) => {
    setText(value);
    onDraft?.(value);
    request.current = crypto.randomUUID();
  };

  const refresh = useCallback(async () => {
    const n = ++ticket.current;
    try {
      const r = await broadcast('chat_read', { broadcastId: id });
      if (active.current && n === ticket.current) {
        const sameBoundary = chatBoundary.current === r.joinedAt;
        chatBoundary.current = r.joinedAt;
        if (typeof r.slowModeSeconds === 'number') {
          setEffectiveSlowMode(r.slowModeSeconds);
        }
        setMessages((previous) => {
          const merged = new Map((sameBoundary ? previous : []).map((m) => [m.id, m]));
          for (const m of r.messages || []) merged.set(m.id, m);
          return [...merged.values()].sort((a, b) => a.id - b.id).slice(-200);
        });
        setWelcome(r.welcome || '');
        const fresh = (r.emojiEvents || []).filter((e) => !seenEffects.current.has(e.id));
        for (const e of fresh) seenEffects.current.add(e.id);
        if (seenEffects.current.size > 200) seenEffects.current = new Set([...seenEffects.current].slice(-100));
        if (fresh.length) {
          const nowTs = Date.now();
          optimisticSent.current = optimisticSent.current.filter((item) => item.expiresAt > nowTs);
          const toRender = [];
          for (const e of fresh) {
            const matchIdx = optimisticSent.current.findIndex((item) => item.emoji === e.emoji);
            if (matchIdx !== -1) {
              optimisticSent.current.splice(matchIdx, 1);
              continue;
            }
            const asset = ROOM_EMOJIS.find((a) => a.id === e.emoji);
            if (asset?.src) {
              const hash = typeof e.id === 'number' ? e.id : String(e.id).length;
              toRender.push({ ...asset, id: e.id, at: nowTs, sway: ((hash % 5) - 2) * 10 });
            }
          }
          if (toRender.length) {
            setEffects((v) => [...v, ...toRender].slice(-20));
          }
        }
        setError('');
      }
    } catch (e) {
      if (active.current) setError(broadcastMessage(e));
    }
  }, [id]);

  useEffect(() => {
    active.current = true;
    const reads = coalescedRefresh(refresh);
    const wake = () => {
      if (!document.hidden && !ended) void reads.refresh();
    };
    void reads.refresh();
    const stop = ended
      ? () => {}
      : watchCollaborationSignals(supabase, id, wake, () => {}, {
          table: 'broadcast_signals',
          key: 'broadcast_id',
          channelSuffix: 'chat',
        });
    const timer = ended ? null : setInterval(wake, 10000);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      active.current = false;
      invalidate();
      reads.stop();
      stop();
      clearInterval(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [id, ended, refresh, invalidate]);

  const outgoing = text;
  const emojiQueue = useRef([]);
  const emojiDrain = useRef(false);
  const emojiEpoch = useRef(0);
  const emojiAllowed = useRef(false);
  emojiAllowed.current = canWrite && !ended;
  useEffect(() => {
    const clear = () => {
      ++emojiEpoch.current;
      for (const item of emojiQueue.current.splice(0)) item.resolve(false);
    };
    const hide = () => {
      if (document.hidden) clear();
    };
    if (ended) clear();
    document.addEventListener('visibilitychange', hide);
    return () => {
      clear();
      document.removeEventListener('visibilitychange', hide);
    };
  }, [id, ended]);

  const optimisticSent = useRef([]);
  const deliverEmoji = async (asset) => {
    if (!emojiAllowed.current || document.hidden || emojiQueue.current.length >= 8) return false;
    const requestId = crypto.randomUUID();
    if (asset?.src) {
      const sway = Math.round((Math.random() - 0.5) * 42);
      optimisticSent.current.push({ emoji: asset.id, expiresAt: Date.now() + 4500 });
      setEffects((v) => [...v, { ...asset, id: `opt-${requestId}`, at: Date.now(), sway }].slice(-20));
    }
    return new Promise((resolve) => {
      emojiQueue.current.push({ asset, epoch: emojiEpoch.current, requestId, resolve });
      void drainEmojis();
    });
  };
  const drainEmojis = async () => {
    if (emojiDrain.current) return;
    emojiDrain.current = true;
    try {
      while (emojiQueue.current.length) {
        const item = emojiQueue.current.shift();
        if (!active.current || !emojiAllowed.current || document.hidden || item.epoch !== emojiEpoch.current) {
          item.resolve(false);
          continue;
        }
        try {
          await broadcast('emoji_send', { broadcastId: id, emoji: item.asset.id, requestId: item.requestId });
          item.resolve(true);
          if (active.current && item.epoch === emojiEpoch.current) void refresh();
        } catch (e) {
          const msg = String(e?.message || e || '');
          const isRateLimit = msg.includes('broadcast_rate_limit');
          if (!isRateLimit && active.current && item.epoch === emojiEpoch.current) {
            setError(broadcastMessage(e));
          }
          item.resolve(false);
        }
        await new Promise((resolve) => setTimeout(resolve, 260));
      }
    } finally {
      emojiDrain.current = false;
    }
  };
  const repeat = useRoomEmojiInteraction(deliverEmoji, 5000);
  const sendEmoji = repeat.sendEmoji;
  const lastEmoji = repeat.visible ? repeat.lastEmoji : null;
  const handlePickEmoji = (asset) => {
    sendEmoji(asset);
    setEmoji(false);
  };

  const send = async (e) => {
    e.preventDefault();
    if (locked.current || !canWrite || !outgoing.trim() || (!moderator && cooldownLeft > 0)) return;
    locked.current = true;
    setBusy(true);
    try {
      await broadcast('chat_send', {
        broadcastId: id,
        text: outgoing,
        requestId: request.current,
        replyTo: reply?.id,
        mentions: mentions.filter((p) => text.includes('@' + p.name)).map((p) => p.user_id),
      });
      if (active.current) {
        edit('');
        setReply(null);
        setMentions([]);
        anchored.current = true;
        if (!moderator && effectiveSlowMode > 0) {
          setCooldownUntil(Date.now() + effectiveSlowMode * 1000);
        }
        await refresh();
      }
    } catch (e) {
      if (active.current) setError(broadcastMessage(e));
    } finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  };

  const react = async (m, value) => {
    if (locked.current || !canWrite) return;
    locked.current = true;
    setBusy(true);
    try {
      await broadcast('chat_react', {
        broadcastId: id,
        messageId: m.id,
        emoji: m.reactions?.find((r) => r.emoji === value)?.mine ? null : value,
      });
      await refresh();
      setMenu(null);
    } catch (e) {
      setError(broadcastMessage(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const chooseReply = (m) => {
    pendingFocus.current = true;
    setReply(m);
    request.current = crypto.randomUUID();
    setMenu(null);
    onClose?.();
    input.current?.focus({ preventScroll: true });
  };
  const query = text.match(/(?:^|\s)@([^\s@]*)$/u)?.[1];
  const suggestions =
    query === undefined
      ? []
      : people
          .filter(
            (p, i, a) =>
              a.findIndex((x) => x.user_id === p.user_id) === i &&
              p.name?.toLocaleLowerCase().includes(query.toLocaleLowerCase())
          )
          .slice(0, 5);
  const mention = (p) => {
    edit(text.replace(/@[^\s@]*$/u, '@' + p.name + ' '));
    setMentions((v) => [...v.filter((x) => x.user_id !== p.user_id), p].slice(-5));
    input.current?.focus({ preventScroll: true });
  };
  const identity = (m) =>
    onSelect?.(
      people.find((p) => p.user_id === m.sender_id) || {
        user_id: m.sender_id,
        name: m.name,
        avatar_url: m.avatar_url,
      }
    );
  const body = (value) =>
    String(value || '')
      .split(/(\[emoji:[a-z_]+\])/g)
      .map((part, i) => {
        const asset = ROOM_EMOJIS.find((e) => '[emoji:' + e.id + ']' === part);
        return asset ? (
          <RoomEmojiAsset key={i} src={asset.src} alt={asset.label} className="classic-room-emoji" loop={false} />
        ) : (
          part
        );
      });
  const messageTargetsKey = [...new Set([...messages.map((m) => m.sender_id), ...people.map((p) => p.user_id)].filter(Boolean))]
    .sort()
    .join(',');
  useEffect(() => {
    if (!user?.id || !id || !messageTargetsKey) return;
    const targets = messageTargetsKey.split(',').slice(0, 50);
    const reader = createAppearanceReader({
      read: createAppearanceRequest(supabase, { viewerId: user.id, surface: 'broadcast', contextId: id, targets }),
      onChange: setAppearanceMap,
    });
    void reader.update();
    return () => reader.dispose();
  }, [user?.id, id, messageTargetsKey]);

  const message = (m) => {
    const senderAppearance = appearanceMap[m.sender_id];
    const isPinned = pinnedMessage?.id === m.id;
    return (
      <li key={m.id} className="classic-chat-message">
        <button
          className="classic-chat-person"
          aria-label={t('s3.classicChat.viewPersonAria', { name: m.name })}
          onClick={() => identity(m)}
        >
          <CosmeticAvatar compact appearance={senderAppearance}>
            <img src={m.avatar_url || '/default-avatar.svg'} alt="" />
          </CosmeticAvatar>
          <strong>{m.name}</strong>
          <CosmeticBadge appearance={senderAppearance} />
        </button>
        <ProfileIdentityBadges profile={identityFor({ id: m.sender_id })} />
        {people.some((p) => p.user_id === m.sender_id && p.moderator) && (
          <small className="classic-chat-mod">{t('s3.classicChat.modBadge')}</small>
        )}
        {m.reply && (
          <blockquote>
            {m.reply.name}: {m.reply.body}
          </blockquote>
        )}
        <p dir="auto" {...bubbleStyle(senderAppearance)}>
          {m.deleted_at ? t('s3.classicChat.messageRemoved') : body(m.body)}
        </p>
        {!m.deleted_at && (
          <>
            <div className="classic-reactions">
              {m.reactions?.map((r) => (
                <button
                  key={r.emoji}
                  aria-pressed={r.mine}
                  disabled={!canWrite || busy}
                  onClick={() => react(m, r.emoji)}
                >
                  {r.emoji} {r.count}
                </button>
              ))}
            </div>
            <button
              className="classic-message-actions"
              aria-label={t('s3.classicChat.messageActionsAria', { name: m.name })}
              onClick={() => setMenu(menu === m.id ? null : m.id)}
            >
              <MoreHorizontal size={16} />
            </button>
            {menu === m.id && (
              <div className="classic-message-menu">
                {canWrite && (
                  <>
                    <button onClick={() => chooseReply(m)}>{t('s3.classicChat.reply')}</button>
                    {['👍', '❤️', '👎'].map((r) => (
                      <button
                        key={r}
                        disabled={busy}
                        aria-label={t('s3.classicChat.reactAria', { emoji: r })}
                        onClick={() => react(m, r)}
                      >
                        {r}
                      </button>
                    ))}
                  </>
                )}
                {moderator && (
                  <>
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        await onModerate('chat_pin', { messageId: isPinned ? null : m.id });
                        setMenu(null);
                      }}
                    >
                      {isPinned ? (isAr ? 'إلغاء التثبيت' : 'Unpin') : isAr ? '📌 تثبيت' : '📌 Pin'}
                    </button>
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        await onModerate('chat_delete', { messageId: m.id });
                        await refresh();
                        setMenu(null);
                      }}
                    >
                      {t('s3.classicChat.remove')}
                    </button>
                  </>
                )}
                <button aria-label={t('s3.classicChat.closeMessageActions')} onClick={() => setMenu(null)}>
                  <X size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <>
      <RoomEmojiEffects effects={effects} className="live-room-reactions" />
      <div
        className="classic-chat-stream classic-chat-region"
        style={viewport.style}
        data-keyboard={viewport.typing || undefined}
      >
        <div className="classic-chat-activity" aria-live="polite" />
        {pinnedMessage && (
          <div className="classic-pinned-msg" role="status">
            <div className="classic-pinned-msg-body">
              <Pin size={13} className="mt-0.5 shrink-0 text-amber-300" />
              <span dir="auto">
                <strong>{pinnedMessage.name}: </strong>
                {pinnedMessage.body}
              </span>
            </div>
            {moderator && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void onModerate?.('chat_pin', { messageId: null })}
                aria-label={isAr ? 'إلغاء تثبيت الرسالة' : 'Unpin message'}
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}
        <section
          ref={stream}
          className="classic-chat-messages"
          onScroll={(e) => {
            const el = e.currentTarget;
            anchored.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
          style={viewport.style}
          data-keyboard={viewport.typing || undefined}
          aria-label={t('s3.classicChat.recentMessagesAria')}
        >
          <p className="classic-chat-welcome" dir="auto">
            {welcome}
          </p>
          <ol aria-live="polite">
            {[
              ...messages.map((m) => ({
                at: parseSafeTimestampMs(m.created_at) ?? 0,
                key: 'message:' + m.id,
                node: message(m),
              })),
              ...socialGifts.map((g) => ({
                at: parseSafeTimestampMs(g.created_at) ?? 0,
                key: 'gift:' + g.id,
                node: giftMessage(g),
              })),
              ...(Array.isArray(settledCoinDrops)
                ? settledCoinDrops.map((drop) => ({
                    at: parseSafeTimestampMs(drop.completed_at || drop.expires_at || drop.created_at) ?? 0,
                    key: 'coin_drop:' + drop.id,
                    node: (
                      <li key={'coin_drop:' + drop.id}>
                        <CoinDropHistoryCard
                          drop={drop}
                          tierConfigs={coinDropTierConfigs}
                          onOpenDetails={onOpenCoinDropDetails}
                        />
                      </li>
                    ),
                  }))
                : []),
            ]
              .sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
              .map((e) => e.node)}
          </ol>
        </section>
      </div>
      {!ended && !expanded && (
        <div className="live-inline-chat classic-chat-composer" data-keyboard={viewport.typing || undefined} style={viewport.style}>
          {!toolOpen && !viewport.typing && mediaControls}
          {error && (
            <p role="alert">
              {error} <button onClick={refresh}>{t('s3.classicChat.retryChat')}</button>
            </p>
          )}
          {effectiveSlowMode > 0 && (
            <div className="classic-slow-mode-badge">
              <Clock size={11} />
              <span>
                {isAr
                  ? `الوضع البطيء: ${effectiveSlowMode} ث`
                  : `Slow mode: ${effectiveSlowMode}s`}
                {cooldownLeft > 0 && !moderator ? ` · ${cooldownLeft}s` : ''}
              </span>
            </div>
          )}
          {reply && (
            <div className="classic-reply-draft">
              {t('s3.classicChat.replyingTo', { name: reply.name, preview: reply.body.slice(0, 80) })}
              <button
                aria-label={t('s3.classicChat.cancelReply')}
                onClick={() => {
                  setReply(null);
                  request.current = crypto.randomUUID();
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {!!suggestions.length && (
            <div className="classic-mention-options" aria-label={t('s3.classicChat.mentionParticipantAria')}>
              {suggestions.map((p) => (
                <button key={p.user_id} onClick={() => mention(p)}>
                  <img src={p.avatar_url || '/default-avatar.svg'} alt="" />
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {emoji && (
            <div className="classic-emoji-picker">
              <div className="classic-emoji-picker-heading">
                <span>{t('s3.classicChat.emoji')}</span>
                <button type="button" aria-label={t('s3.classicChat.closeEmojiPicker')} onClick={() => setEmoji(false)}>
                  <X size={18} />
                </button>
              </div>
              <div className="classic-emoji-options" aria-label={t('s3.classicChat.chooseEmojiAria')}>
                {ROOM_EMOJIS.map((e) => (
                  <button key={e.id} aria-label={e.label} onClick={() => handlePickEmoji(e)}>
                    <RoomEmojiAsset src={e.src} alt={e.label} autoplay={false} className="classic-room-emoji" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <LiveSocialActions
            onGlobalMessage={onGlobalMessage}
            globalDisabled={!canWrite || busy}
            onMusic={onMusic}
            musicPlaying={musicPlaying}
            onGuests={onGuests}
            pendingGuests={pendingGuests}
            onShare={onShare}
            onMore={onMore}
          />
          <form onSubmit={send}>
            <div className="classic-emoji-anchor">
              {!emoji && lastEmoji && (
                <button
                  type="button"
                  className={`classic-emoji-floating-repeat${repeat.isAutoRepeating ? ' is-repeating' : ''}`}
                  disabled={!canWrite}
                  onClick={(e) => {
                    e.stopPropagation();
                    repeat.handleRepeatClick();
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    repeat.startRepeat();
                  }}
                  onPointerUp={repeat.stopRepeat}
                  onPointerCancel={repeat.stopRepeat}
                  onLostPointerCapture={repeat.stopRepeat}
                  aria-label={t('s3.classicChat.repeatEmojiAria')}
                  data-testid="broadcast-emoji-repeat-btn"
                >
                  <RoomEmojiAsset src={lastEmoji.src} alt={lastEmoji.label} autoplay={false} className="classic-room-emoji" />
                  <span className="classic-emoji-repeat-badge">↺</span>
                </button>
              )}
              <button
                type="button"
                className="live-emoji-entry"
                aria-label={t('s3.classicChat.emoji')}
                disabled={!canWrite || busy}
                aria-expanded={emoji}
                onClick={() => setEmoji((v) => !v)}
              >
                <Smile size={20} />
              </button>
            </div>
            {canWrite ? (
              <input
                ref={input}
                aria-label={t('s3.classicChat.liveMessageAria')}
                placeholder={
                  cooldownLeft > 0 && !moderator
                    ? isAr
                      ? `انتظر ${cooldownLeft} ث…`
                      : `Wait ${cooldownLeft}s…`
                    : t('s3.classicChat.typeMessage')
                }
                maxLength={500}
                disabled={busy}
                value={text}
                onChange={(e) => edit(e.target.value)}
              />
            ) : (
              <button
                className="classic-chat-join"
                type="button"
                disabled={muted || actionBusy}
                onClick={() => {
                  pendingFocus.current = true;
                  onJoin();
                }}
              >
                {muted ? t('s3.classicChat.chatMuted') : t('s3.classicChat.typeMessage')}
              </button>
            )}
            {qaEnabled && onOpenQa && (
              <button
                type="button"
                className="live-emoji-entry"
                aria-label={isAr ? 'الأسئلة المباشرة' : 'Open Q&A'}
                onClick={onOpenQa}
              >
                <HelpCircle size={18} />
              </button>
            )}
            {onGift && (
              <button
                type="button"
                className="live-gift-entry"
                aria-label={t('s3.classicChat.sendGiftAria')}
                disabled={!canWrite || busy}
                onClick={onGift}
              >
                <Gift size={20} />
              </button>
            )}
            <button
              className="live-send-entry"
              aria-label={busy ? t('s3.classicChat.sendingMessageAria') : t('s3.classicChat.sendMessageAria')}
              disabled={!canWrite || busy || !outgoing.trim() || (!moderator && cooldownLeft > 0)}
            >
              <Send size={20} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}

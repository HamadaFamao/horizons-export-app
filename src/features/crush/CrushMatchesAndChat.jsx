import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Ban,
  Check,
  Coins,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Heart,
  HeartHandshake,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  Send,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { supabase } from '@/lib/supabaseClient';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';
import {
  blockOrReportCrushPlayer,
  emitCrushUnreadChanged,
  getCrushMessages,
  listCrushMatchesAndLikes,
  parseCrushProfileShareBody,
  requestCrushAiReply,
  sendCrushMessage,
  setCrushPersonPhotoPermission,
  shareCrushMainProfile,
  swipeCrushCard,
  unlockCrushFeature,
} from '@/lib/crushApi';
import { QUICK_EMOJIS, SAFE_FALLBACK_PHOTO } from './crushConstants';
import { formatCrushPresence } from '@/lib/crushPresence';
import { containsPhoneOrLink } from '@/lib/crushMessageModeration';

// Two-stage human-paced AI turn coordinator per match_id:
// 1) "Reading" delay before showing typing indicator (burst messages coalesce)
// 2) Typing indicator while server completes proportional typing & commits reply
const pendingAiStages = new Map();

function cancelPendingAiStage(matchId) {
  const existing = pendingAiStages.get(matchId);
  if (!existing) return;
  if (existing.readTimer) clearTimeout(existing.readTimer);
  existing.cancelled = true;
  pendingAiStages.delete(matchId);
}

function resolvePrimaryPhotoUrl(photoBundle) {
  const photos = Array.isArray(photoBundle?.photos) ? photoBundle.photos : [];
  const firstVisible = photos.find((p) => !p.is_locked && p.url);
  return firstVisible?.url || null;
}

export default function CrushMatchesAndChat({
  selectedMatchId,
  onSelectMatchId,
  entitlements,
  onEntitlementsUpdate,
  onCountersRefresh,
  onOpenSubscriptionModal,
}) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { fetchWalletData } = useCoins();

  const inputRef = useRef(null);
  const sendingRef = useRef(false);

  const callbacksRef = useRef({
    onEntitlementsUpdate,
    onCountersRefresh,
    onSelectMatchId,
    t,
  });
  callbacksRef.current = {
    onEntitlementsUpdate,
    onCountersRefresh,
    onSelectMatchId,
    t,
  };

  const [loading, setLoading] = useState(true);
  const [matches, setMatches] = useState([]);
  const [likesYou, setLikesYou] = useState([]);
  const [myLikes, setMyLikes] = useState([]);
  const [inboxTab, setInboxTab] = useState('matches'); // 'matches' | 'likes_you' | 'my_likes'
  const [busyLikeId, setBusyLikeId] = useState(null);
  const [previewLikeItem, setPreviewLikeItem] = useState(null);

  const [threadLoading, setThreadLoading] = useState(false);
  const [threadData, setThreadData] = useState(null);
  const [draftMsg, setDraftMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [aiTyping, setAiTyping] = useState(false);
  const [updatingPerm, setUpdatingPerm] = useState(false);

  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareConsentChecked, setShareConsentChecked] = useState(false);
  const [sharingMainProfile, setSharingMainProfile] = useState(false);
  const [safetyAction, setSafetyAction] = useState(null);
  const [reportReason, setReportReason] = useState('inappropriate');
  const [reportDetails, setReportDetails] = useState('');
  const [busySafety, setBusySafety] = useState(false);

  const {
    isMobileViewport,
    isKeyboardOpen,
    isTextInputFocused,
    viewportHeight,
    offsetTop,
    keyboardHeight,
  } = useVisualViewportKeyboard();
  const keyboardActive = isMobileViewport && isKeyboardOpen && isTextInputFocused;

  const messagesEndRef = useRef(null);
  const messagesFeedRef = useRef(null);
  const safetyScrollRef = useRef(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useKeepFocusedInputVisible(safetyScrollRef, { enabled: Boolean(safetyAction) });

  const loadedMatchIdRef = useRef(null);
  const activeMatchRef = useRef(selectedMatchId);
  activeMatchRef.current = selectedMatchId;
  const matchesListRef = useRef([]);
  matchesListRef.current = matches;
  const langRef = useRef(i18n.language || 'en');
  langRef.current = i18n.language || 'en';
  const loadThreadRef = useRef(null);

  const isUnlimited = Boolean(entitlements?.is_unlimited);
  const canReadAndSend = Boolean(
    entitlements?.can_read_and_send_messages ||
      entitlements?.has_active_subscription ||
      isUnlimited
  );
  const walletCoins = Number(entitlements?.wallet_coins ?? 0);
  const prices = entitlements?.prices || {
    thread_unlock_coins: 750,
    message_pack_coins: 500,
    message_pack_amount: 30,
  };

  const loadInbox = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await listCrushMatchesAndLikes();
      if (res) {
        setMatches(Array.isArray(res.matches) ? res.matches : []);
        setLikesYou(Array.isArray(res.likes_you) ? res.likes_you : []);
        setMyLikes(Array.isArray(res.my_likes) ? res.my_likes : []);
        if (res.entitlements) {
          callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
        }
      }
    } catch (err) {
      if (!silent) {
        toast({
          title: callbacksRef.current.t('common.error'),
          description: err.message,
          variant: 'destructive',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox({ silent: false });
  }, [loadInbox]);

  const scheduleHumanAiTurn = useCallback(
    (targetMatchId, { isWelcome = false } = {}) => {
      if (!targetMatchId) return;

      if (isWelcome && pendingAiStages.has(targetMatchId)) {
        return;
      }

      cancelPendingAiStage(targetMatchId);
      if (mountedRef.current && activeMatchRef.current === targetMatchId) {
        setAiTyping(false);
      }

      const readDelayMs = isWelcome
        ? 2000 + Math.floor(Math.random() * 2200)
        : 3400 + Math.floor(Math.random() * 4800);

      const stage = { cancelled: false, typing: false, readTimer: null };
      pendingAiStages.set(targetMatchId, stage);

      stage.readTimer = setTimeout(async () => {
        if (stage.cancelled) return;
        stage.typing = true;
        if (mountedRef.current && activeMatchRef.current === targetMatchId) {
          setAiTyping(true);
        }

        try {
          const aiRes = await requestCrushAiReply(targetMatchId, langRef.current || 'ar');
          if (stage.cancelled || aiRes?.superseded) return;

          if (mountedRef.current && activeMatchRef.current === targetMatchId) {
            await loadThreadRef.current?.(targetMatchId, { background: true });
          }
          if (mountedRef.current && aiRes?.replied) {
            await loadInbox({ silent: true });
            callbacksRef.current.onCountersRefresh?.();
          }
        } catch {
          // Silently ignore background AI failures
        } finally {
          if (pendingAiStages.get(targetMatchId) === stage) {
            pendingAiStages.delete(targetMatchId);
          }
          if (
            !stage.cancelled &&
            mountedRef.current &&
            activeMatchRef.current === targetMatchId &&
            !pendingAiStages.has(targetMatchId)
          ) {
            setAiTyping(false);
          }
        }
      }, readDelayMs);
    },
    [loadInbox]
  );

  const loadThread = useCallback(
    async (matchId, { background = false } = {}) => {
      if (!matchId) {
        loadedMatchIdRef.current = null;
        setThreadData(null);
        setThreadLoading(false);
        return;
      }

      const switchingMatch = loadedMatchIdRef.current !== matchId;
      if (!background && switchingMatch) {
        setThreadLoading(true);
      }

      try {
        const res = await getCrushMessages(matchId);
        if (res && res.success !== false && res.peer) {
          loadedMatchIdRef.current = matchId;
          setThreadData(res);
          if (res.entitlements) {
            callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
          }
          const hadUnread = matchesListRef.current.some(
            (m) => m.match_id === matchId && Number(m.unread_count || 0) > 0
          );
          if (hadUnread) {
            setMatches((prev) =>
              prev.map((m) => (m.match_id === matchId ? { ...m, unread_count: 0 } : m))
            );
            callbacksRef.current.onCountersRefresh?.();
            emitCrushUnreadChanged();
          }
          if (
            res.peer?.ai_reply_enabled &&
            (!Array.isArray(res.messages) || res.messages.length === 0)
          ) {
            scheduleHumanAiTurn(matchId, { isWelcome: true });
          }
        }
      } catch (err) {
        if (!background) {
          toast({
            title: callbacksRef.current.t('common.error'),
            description: err.message,
            variant: 'destructive',
          });
        }
      } finally {
        setThreadLoading(false);
      }
    },
    [scheduleHumanAiTurn]
  );
  loadThreadRef.current = loadThread;

  useEffect(() => {
    if (!user?.id) return undefined;

    const refreshLive = (signalMatchId = null) => {
      void loadInbox({ silent: true });
      callbacksRef.current.onCountersRefresh?.();
      emitCrushUnreadChanged();
      if (
        activeMatchRef.current &&
        (!signalMatchId || signalMatchId === activeMatchRef.current)
      ) {
        void loadThreadRef.current?.(activeMatchRef.current, { background: true });
      }
    };

    const channel = supabase
      .channel(`crush_chat_live_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'crush_message_signals',
          filter: `recipient_user_id=eq.${user.id}`,
        },
        (payload) => {
          refreshLive(payload?.new?.match_id || null);
        }
      )
      .subscribe();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshLive(null);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadInbox({ silent: true });
        if (activeMatchRef.current) {
          void loadThreadRef.current?.(activeMatchRef.current, { background: true });
        }
      }
    }, 15000);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadInbox]);

  useEffect(() => {
    setAiTyping(Boolean(selectedMatchId && pendingAiStages.get(selectedMatchId)?.typing));
    if (selectedMatchId) {
      loadThread(selectedMatchId, { background: false });
    } else {
      loadedMatchIdRef.current = null;
      setThreadData(null);
      setThreadLoading(false);
    }
  }, [selectedMatchId, loadThread]);

  const msgCount = threadData?.messages?.length || 0;
  useEffect(() => {
    if (!selectedMatchId) return;
    const syncBottom = () => {
      const feed = messagesFeedRef.current;
      if (feed) {
        feed.scrollTop = feed.scrollHeight;
      }
    };
    syncBottom();
    const t1 = setTimeout(syncBottom, 90);
    const t2 = setTimeout(syncBottom, 260);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [
    selectedMatchId,
    msgCount,
    aiTyping,
    viewportHeight,
    keyboardHeight,
    isKeyboardOpen,
    isTextInputFocused,
  ]);

  const handleLikeBack = async (playerId, direction) => {
    if (busyLikeId) return;
    setBusyLikeId(playerId);
    try {
      const res = await swipeCrushCard(playerId, direction);
      if (res?.success === false) {
        throw new Error(res.error || 'swipe_failed');
      }
      if (res?.entitlements) callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
      setPreviewLikeItem(null);
      toast({
        title: res?.matched ? t('crush.match_modal.title') : t('common.done'),
      });
      await loadInbox({ silent: true });
      callbacksRef.current.onCountersRefresh?.();
      if (res?.matched && res?.match_id) {
        callbacksRef.current.onSelectMatchId?.(res.match_id);
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleSendMessage = async (e, overrideText = null, kind = 'text') => {
    e?.preventDefault();
    const text = (overrideText ?? draftMsg).trim();
    const targetMatchId = selectedMatchId;
    if (!text || !targetMatchId || sendingRef.current || sending) return;

    if (!canReadAndSend && containsPhoneOrLink(text)) {
      toast({
        title: isAr ? 'غير مسموح في الرسائل المجانية' : 'Not allowed in free messages',
        description: isAr
          ? 'في الرسائل المجانية لنبض فامو يُمنع إرسال أرقام الهاتف أو الروابط. يمكنك الترقية لفتح التواصل الكامل.'
          : 'Phone numbers and links are blocked in free Crush messages. Upgrade for full messaging.',
        variant: 'destructive',
      });
      return;
    }

    sendingRef.current = true;
    setSending(true);
    try {
      const res = await sendCrushMessage(targetMatchId, text, kind);
      if (res?.success === false) {
        if (res.error === 'subscription_required' || res.error === 'message_quota_reached') {
          if (res.entitlements) callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
          onOpenSubscriptionModal?.();
          return;
        }
        if (res.error === 'free_message_contact_blocked') {
          toast({
            title: isAr ? 'غير مسموح في الرسائل المجانية' : 'Not allowed in free messages',
            description: isAr
              ? 'يُمنع إرسال أرقام الهاتف أو الروابط أو حسابات التواصل الخارجي في الرسائل المجانية.'
              : 'Phone numbers, links, and external contact handles are blocked in free messages.',
            variant: 'destructive',
          });
          return;
        }
        if (res.error === 'message_contains_banned_word') {
          toast({
            title: isAr ? 'رسالة تحتوي على كلمات محظورة' : 'Message contains restricted words',
            description: isAr
              ? 'يرجى تعديل نص الرسالة وإزالة أي ألفاظ غير لائقة أو مخالفة لسياسة فامو.'
              : 'Please revise your message to remove restricted or abusive words.',
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'send_failed');
      }

      if (!overrideText) setDraftMsg('');
      if (res && res.peer) {
        setThreadData(res);
      }
      if (res?.entitlements) {
        callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
      }

      const latest = Array.isArray(res?.messages) ? res.messages[res.messages.length - 1] : null;
      setMatches((prev) =>
        prev.map((m) =>
          m.match_id === targetMatchId
            ? {
                ...m,
                last_message: latest
                  ? { body: latest.body, is_mine: latest.is_mine, created_at: latest.created_at }
                  : m.last_message,
              }
            : m
        )
      );
      callbacksRef.current.onCountersRefresh?.();
      emitCrushUnreadChanged();

      if (res?.needs_ai_reply) {
        scheduleHumanAiTurn(targetMatchId, { isWelcome: false });
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleUnlockChatFeature = async (feature) => {
    if (unlocking) return;
    setUnlocking(true);
    try {
      const res = await unlockCrushFeature(
        feature,
        feature === 'thread_chat' ? selectedMatchId : null
      );
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', { coins: res.required_coins || 50 }),
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'unlock_failed');
      }
      if (res?.entitlements) callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({ title: t('crush.toasts.feature_unlocked') });
      setQuotaModalOpen(false);
      if (selectedMatchId) {
        await loadThread(selectedMatchId, { background: true });
      }
      await loadInbox({ silent: true });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUnlocking(false);
    }
  };

  const handleChangePhotoPermission = async (accessState) => {
    const peerId = threadData?.peer?.player_id;
    if (!peerId || updatingPerm) return;
    setUpdatingPerm(true);
    try {
      const res = await setCrushPersonPhotoPermission(peerId, accessState);
      if (res?.success === false) throw new Error(res.error || 'permission_failed');

      setThreadData((prev) =>
        prev ? { ...prev, my_photo_access_for_peer: accessState } : prev
      );
      setMatches((prev) =>
        prev.map((m) =>
          m.match_id === selectedMatchId ? { ...m, my_photo_access_for_peer: accessState } : m
        )
      );
      toast({ title: t(`crush.photo_privacy.toast_${accessState}`) });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUpdatingPerm(false);
    }
  };

  const handleConfirmSafety = async () => {
    if (!safetyAction || busySafety) return;
    setBusySafety(true);
    try {
      const res = await blockOrReportCrushPlayer(
        safetyAction.targetId,
        safetyAction.action,
        safetyAction.action.includes('report') ? reportReason : '',
        safetyAction.action.includes('report') ? reportDetails.trim() : ''
      );
      if (res?.success === false) throw new Error(res.error || 'safety_action_failed');
      toast({ title: t('crush.safety.action_done') });
      setSafetyAction(null);
      setReportDetails('');
      setProfileSheetOpen(false);
      loadedMatchIdRef.current = null;
      callbacksRef.current.onSelectMatchId?.(null);
      await loadInbox({ silent: true });
      callbacksRef.current.onCountersRefresh?.();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusySafety(false);
    }
  };

  const handleOpenShareModal = () => {
    setShareConsentChecked(false);
    setShareModalOpen(true);
  };

  const handleConfirmShareMainProfile = async () => {
    if (!selectedMatchId || !shareConsentChecked || sharingMainProfile) return;
    setSharingMainProfile(true);
    try {
      const res = await shareCrushMainProfile(selectedMatchId, true);
      if (res?.success === false) {
        throw new Error(res.error || 'share_profile_failed');
      }
      if (res && res.peer) {
        setThreadData(res);
      }
      if (res?.entitlements) {
        callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
      }
      const latest = Array.isArray(res?.messages) ? res.messages[res.messages.length - 1] : null;
      setMatches((prev) =>
        prev.map((m) =>
          m.match_id === selectedMatchId
            ? {
                ...m,
                last_message: latest
                  ? {
                      body: latest.body,
                      kind: latest.kind,
                      is_mine: latest.is_mine,
                      created_at: latest.created_at,
                    }
                  : m.last_message,
              }
            : m
        )
      );
      setShareModalOpen(false);
      setShareConsentChecked(false);
      toast({
        title: t('phase21.crush.chat.share_profile_success', {
          defaultValue: 'Main FAMO profile shared in chat',
        }),
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setSharingMainProfile(false);
    }
  };

  const activePeer = threadData?.peer || null;
  const activePeerAvatar = activePeer ? resolvePrimaryPhotoUrl(activePeer.photo_bundle) : null;
  const myAccessState = threadData?.my_photo_access_for_peer || 'default';
  const isThreadOpenUnlimited = Boolean(threadData?.thread_unlocked) || isUnlimited;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      {/* Compact Likes You Horizontal Strip (Hidden on mobile when chatting so chat fills screen) */}
      {likesYou.length > 0 && (
        <section
          className={`shrink-0 rounded-2xl border border-rose-100 bg-white px-3 py-2 shadow-xs ${
            selectedMatchId ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="h-3.5 w-3.5 text-rose-600 shrink-0" />
              <h3 className="text-xs font-bold text-gray-900 truncate">
                {t('crush.matches.likes_you_title', { count: likesYou.length })}
              </h3>
            </div>
            {!entitlements?.can_see_likes_clear && (
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenSubscriptionModal?.()}
                className="h-6 rounded-full bg-gradient-to-r from-amber-500 to-rose-600 px-2.5 text-[10px] text-white gap-1 shrink-0"
              >
                <Crown className="h-3 w-3" />
                {isAr ? 'اشترك لكشف المعجبين' : 'Subscribe to Reveal'}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {likesYou.map((item) => (
              <div
                key={item.player_id}
                className="shrink-0 flex items-center gap-2 rounded-2xl border border-rose-100 bg-rose-50/40 p-1.5 pe-2"
              >
                <button
                  type="button"
                  onClick={() =>
                    item.blurred ? onOpenSubscriptionModal?.() : setPreviewLikeItem(item)
                  }
                  className="flex items-center gap-2 text-start"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-slate-900">
                    {item.blurred || !item.photo_url ? (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-900 to-purple-900 text-amber-300">
                        <Lock className="h-3.5 w-3.5" />
                      </div>
                    ) : (
                      <img
                        src={item.photo_url}
                        alt={item.display_name}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                        }}
                      />
                    )}
                    {item.direction === 'super_like' && (
                      <span className="absolute -bottom-0.5 -end-0.5 rounded-full bg-sky-500 px-1 text-[8px] font-bold text-white">
                        ★
                      </span>
                    )}
                  </div>
                  <div className="max-w-[90px]">
                    <p className="truncate text-xs font-bold text-gray-900">
                      {item.display_name}
                    </p>
                    <p className="text-[10px] text-gray-500">{item.age}</p>
                  </div>
                </button>

                {!item.blurred ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyLikeId === item.player_id}
                      onClick={() => handleLikeBack(item.player_id, 'pass')}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
                      aria-label={t('crush.discover.pass_btn')}
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busyLikeId === item.player_id}
                      onClick={() => handleLikeBack(item.player_id, 'like')}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-700"
                      aria-label={t('crush.discover.like_btn')}
                    >
                      {busyLikeId === item.player_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Heart className="h-3 w-3 fill-white" />
                      )}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenSubscriptionModal?.()}
                    className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                  >
                    {isAr ? 'اشتراك' : 'Subscribe'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Viewport-Fitted Matches List & Isolated Thread Split Container */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-2.5">
        {/* Match & Likes Sidebar List */}
        <div
          className={`min-h-0 flex flex-col overflow-hidden rounded-2xl border border-rose-100 bg-white p-2.5 shadow-sm ${
            selectedMatchId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="shrink-0 flex items-center justify-between px-1 pb-2 border-b border-rose-50 gap-1">
            <h3 className="text-xs font-bold text-gray-900 truncate">
              {isAr ? 'الإعجابات والتطابقات' : 'Likes & Matches'}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 shrink-0">
              <ShieldCheck className="h-3 w-3" />
              {t('crush.chat.isolated_badge')}
            </span>
          </div>

          <div
            className="shrink-0 grid grid-cols-3 gap-1 rounded-xl bg-rose-50/70 p-1 mt-2"
            data-testid="crush-inbox-tabs"
          >
            <button
              type="button"
              onClick={() => setInboxTab('matches')}
              className={`rounded-lg px-1.5 py-1 text-[11px] font-bold transition truncate ${
                inboxTab === 'matches'
                  ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-white'
              }`}
            >
              {isAr ? `التطابقات (${matches.length})` : `Matches (${matches.length})`}
            </button>
            <button
              type="button"
              onClick={() => setInboxTab('likes_you')}
              className={`rounded-lg px-1.5 py-1 text-[11px] font-bold transition truncate ${
                inboxTab === 'likes_you'
                  ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-white'
              }`}
            >
              {isAr ? `أعجبوا بك (${likesYou.length})` : `Liked You (${likesYou.length})`}
            </button>
            <button
              type="button"
              data-testid="crush-inbox-tab-my-likes"
              onClick={() => setInboxTab('my_likes')}
              className={`rounded-lg px-1.5 py-1 text-[11px] font-bold transition truncate ${
                inboxTab === 'my_likes'
                  ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-white'
              }`}
            >
              {isAr ? `إعجاباتك (${myLikes.length})` : `My Likes (${myLikes.length})`}
            </button>
          </div>

          {loading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
            </div>
          ) : inboxTab === 'my_likes' ? (
            myLikes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 text-center space-y-1.5">
                <Heart className="h-9 w-9 text-rose-300" />
                <p className="text-sm font-semibold text-gray-800">
                  {isAr ? 'لم تسجّل إعجابات بعد' : 'No sent likes yet'}
                </p>
                <p className="text-xs text-gray-500">
                  {isAr
                    ? 'أي حساب تعجب به في اكتشف أو تصفح سيظهر هنا.'
                    : 'Any profile you like in Discover or Browse appears here.'}
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto mt-1.5 space-y-1" data-testid="crush-my-likes-list">
                {myLikes.map((item) => (
                  <div
                    key={item.player_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-100/80 bg-rose-50/25 p-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-rose-100">
                        <img
                          src={item.photo_url || SAFE_FALLBACK_PHOTO}
                          alt={item.display_name}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-gray-900">
                          {item.display_name}, {item.age}
                        </p>
                        <div className="flex items-center gap-1 text-[10px] text-gray-500">
                          <CountryDisplay code={item.country_code} />
                          {item.city && <span className="truncate">· {item.city}</span>}
                        </div>
                      </div>
                    </div>

                    {item.is_matched && item.match_id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setInboxTab('matches');
                          onSelectMatchId?.(item.match_id);
                        }}
                        className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-200"
                      >
                        {isAr ? 'تطابق · محادثة' : 'Matched · Chat'}
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                        {isAr ? 'تم الإعجاب' : 'Liked'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : inboxTab === 'likes_you' ? (
            likesYou.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 text-center space-y-1.5">
                <Sparkles className="h-9 w-9 text-rose-300" />
                <p className="text-sm font-semibold text-gray-800">
                  {isAr ? 'لا توجد إعجابات واردة حالياً' : 'No incoming likes yet'}
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto mt-1.5 space-y-1.5">
                {likesYou.map((item) => (
                  <div
                    key={item.player_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/40 p-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        item.blurred ? onOpenSubscriptionModal?.() : setPreviewLikeItem(item)
                      }
                      className="flex items-center gap-2 text-start min-w-0"
                    >
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-slate-900">
                        {item.blurred || !item.photo_url ? (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-900 to-purple-900 text-amber-300">
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        ) : (
                          <img
                            src={item.photo_url}
                            alt={item.display_name}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                            }}
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-gray-900">
                          {item.display_name}
                        </p>
                        <p className="text-[10px] text-gray-500">{item.age}</p>
                      </div>
                    </button>

                    {!item.blurred ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busyLikeId === item.player_id}
                          onClick={() => handleLikeBack(item.player_id, 'pass')}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
                          aria-label={t('crush.discover.pass_btn')}
                        >
                          <X className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={busyLikeId === item.player_id}
                          onClick={() => handleLikeBack(item.player_id, 'like')}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-700"
                          aria-label={t('crush.discover.like_btn')}
                        >
                          {busyLikeId === item.player_id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Heart className="h-3 w-3 fill-white" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenSubscriptionModal?.()}
                        className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-200 shrink-0"
                      >
                        {isAr ? 'اشتراك' : 'Subscribe'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : matches.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 text-center space-y-1.5">
              <HeartHandshake className="h-9 w-9 text-rose-300" />
              <p className="text-sm font-semibold text-gray-800">
                {t('crush.matches.empty_title')}
              </p>
              <p className="text-xs text-gray-500">{t('crush.matches.empty_desc')}</p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto mt-1.5 space-y-1">
              {matches.map((m) => {
                const peer = m.peer || {};
                const avatar = resolvePrimaryPhotoUrl(peer.photo_bundle);
                const active = selectedMatchId === m.match_id;
                return (
                  <button
                    key={m.match_id}
                    type="button"
                    onClick={() => onSelectMatchId?.(m.match_id)}
                    className={`w-full flex items-center gap-2.5 rounded-xl p-2 text-start transition ${
                      active
                        ? 'bg-rose-50 border border-rose-200'
                        : 'hover:bg-gray-50 border border-transparent'
                    }`}
                  >
                    <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-rose-100">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={peer.display_name}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                          }}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-slate-800 text-white">
                          <Lock className="h-4 w-4 text-rose-300" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold text-gray-900">
                          {peer.display_name}, {peer.age}
                        </span>
                        {m.unread_count > 0 && (
                          <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {m.unread_count}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-gray-500 flex items-center gap-1">
                        {Boolean(m.last_message?.is_locked || (m.is_message_locked && m.last_message && !m.last_message.is_mine)) && (
                          <Lock className="h-3 w-3 text-amber-500 shrink-0" />
                        )}
                        <span className="truncate">
                          {m.last_message?.kind === 'profile_share' ||
                          parseCrushProfileShareBody(m.last_message?.body)
                            ? t('phase21.crush.chat.shared_profile_preview', {
                                defaultValue: 'Shared main FAMO profile',
                              })
                            : m.last_message?.body || t('crush.chat.say_hi_preview')}
                        </span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Chat Thread */}
        <div
          className={`min-h-0 flex flex-col overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm ${
            selectedMatchId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedMatchId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-2 text-gray-500">
              <HeartHandshake className="h-11 w-11 text-rose-200" />
              <p className="text-sm font-semibold text-gray-700">
                {t('crush.chat.select_match_title')}
              </p>
              <p className="text-xs max-w-xs">{t('crush.chat.no_attachments_notice')}</p>
            </div>
          ) : threadLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
            </div>
          ) : activePeer ? (
            <>
              {/* Compact Thread Header + Per-Person Photo Permission */}
              <div className="shrink-0 border-b border-rose-100 bg-rose-50/40 px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMatchId?.(null)}
                      className="lg:hidden rounded-full p-1 text-gray-600 hover:bg-white shrink-0"
                      aria-label={t('common.back')}
                    >
                      {isRtl ? (
                        <ArrowRight className="h-4 w-4" />
                      ) : (
                        <ArrowLeft className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setProfileSheetOpen(true)}
                      className="flex items-center gap-2 text-start min-w-0 group"
                    >
                      <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-rose-200 bg-slate-800">
                        {activePeerAvatar ? (
                          <img
                            src={activePeerAvatar}
                            alt={activePeer.display_name}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                            }}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-rose-300">
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs sm:text-sm font-bold text-gray-900 group-hover:text-rose-600">
                          {activePeer.display_name}, {activePeer.age}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                          {(() => {
                            const presence = formatCrushPresence({
                              isOnline: activePeer.is_online,
                              lastActiveAt: activePeer.last_active_at,
                              isAr,
                            });
                            if (!presence) return null;
                            return (
                              <span
                                data-testid="crush-chat-presence-pill"
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  presence.online ? 'text-emerald-600' : 'text-slate-500'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    presence.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                                  }`}
                                />
                                {presence.label}
                              </span>
                            );
                          })()}
                          <CountryDisplay code={activePeer.country_code} />
                          {activePeer.city && <span>· {activePeer.city}</span>}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleOpenShareModal}
                      className="h-7 rounded-full px-2.5 text-[11px] border-cyan-200 text-cyan-700 hover:bg-cyan-50 dark:border-cyan-800 dark:text-cyan-300 dark:hover:bg-cyan-950/40 gap-1"
                      title={t('phase21.crush.chat.share_profile_btn', {
                        defaultValue: 'Share Main FAMO Profile',
                      })}
                    >
                      <Share2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {t('phase21.crush.chat.share_profile_short', {
                          defaultValue: 'Share Main FAMO Profile',
                        })}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setProfileSheetOpen(true)}
                      className="h-7 rounded-full px-2.5 text-[11px] border-rose-200 text-rose-700 hover:bg-rose-50"
                    >
                      {t('crush.chat.view_card_btn')}
                    </Button>
                    <button
                      type="button"
                      onClick={() =>
                        setSafetyAction({
                          action: 'report_and_block',
                          targetId: activePeer.player_id,
                          name: activePeer.display_name,
                        })
                      }
                      className="rounded-full p-1.5 text-gray-400 hover:bg-rose-100 hover:text-rose-700"
                      title={t('crush.safety.report_block_btn')}
                    >
                      <Shield className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Compact Per-Person Photo Permission Bar */}
                {!keyboardActive && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-white px-2.5 py-1.5 border border-rose-100">
                    <div className="flex items-center gap-1 text-[11px] font-medium text-gray-700">
                      {myAccessState === 'hide' ? (
                        <EyeOff className="h-3.5 w-3.5 text-rose-600" />
                      ) : myAccessState === 'allow' ? (
                        <Eye className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-gray-500" />
                      )}
                      <span className="truncate">{t('crush.photo_privacy.per_person_label')}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[
                        { key: 'allow', label: t('crush.photo_privacy.state_allow') },
                        { key: 'default', label: t('crush.photo_privacy.state_default') },
                        { key: 'hide', label: t('crush.photo_privacy.state_hide') },
                      ].map((opt) => {
                        const active = myAccessState === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            disabled={updatingPerm}
                            onClick={() => handleChangePhotoPermission(opt.key)}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                              active
                                ? opt.key === 'hide'
                                  ? 'bg-rose-600 text-white'
                                  : opt.key === 'allow'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-gray-800 text-white'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Subscription / Chat Access Notice Banner */}
              {!keyboardActive && (
                <div
                  className={`shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px] border-b ${
                    canReadAndSend
                      ? 'bg-emerald-50/70 text-emerald-800 border-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/40'
                      : 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900/50'
                  }`}
                >
                  {canReadAndSend ? (
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Unlock className="h-3 w-3" />
                      {isAr
                        ? 'اشتراك نبض فامو مفعّل — قراءة وإرسال غير محدود'
                        : 'Famo Crush Subscription Active — Unlimited Chat'}
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 font-bold">
                        <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                        {isAr
                          ? 'الرسائل الواردة مقفلة — يظهر أولها فقط حتى الاشتراك'
                          : 'Incoming messages locked — preview only until subscribed'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenSubscriptionModal?.()}
                        className="rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-2xs hover:opacity-95"
                      >
                        {isAr ? 'اشترك الآن' : 'Subscribe'}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Scrollable Messages Feed */}
              <div
                ref={messagesFeedRef}
                className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 bg-gradient-to-b from-white to-rose-50/20"
              >
                {!keyboardActive && (
                  <div className="mx-auto max-w-sm rounded-xl bg-rose-50/80 px-2.5 py-1.5 text-center text-[10px] text-rose-700 border border-rose-100">
                    {t('crush.chat.no_attachments_notice')}
                  </div>
                )}

                {(threadData.messages || []).map((msg) => {
                  const sharedProfile =
                    msg.kind === 'profile_share' ? parseCrushProfileShareBody(msg.body) : null;

                  if (msg.kind === 'profile_share') {
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${msg.is_mine ? 'justify-end' : 'justify-start'}`}
                      >
                        {sharedProfile ? (
                          <div className="max-w-[85%] sm:max-w-xs rounded-2xl border border-cyan-200 bg-white p-3 text-slate-900 shadow-sm dark:border-cyan-800/70 dark:bg-slate-900 dark:text-slate-100 space-y-2.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-cyan-700 dark:text-cyan-400">
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {t('phase21.crush.chat.profile_share_card_label', {
                                  defaultValue: 'Verified Main FAMO Profile',
                                })}
                              </span>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <img
                                src={sharedProfile.avatar_url || '/default-avatar.svg'}
                                alt={sharedProfile.name || ''}
                                className="h-11 w-11 shrink-0 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                                onError={(e) => {
                                  if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                                    e.currentTarget.src = '/default-avatar.svg';
                                  }
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                                    {sharedProfile.name ||
                                      t('feed_moments.common.famo_member', {
                                        defaultValue: 'Famo Member',
                                      })}
                                  </p>
                                  {sharedProfile.verified && (
                                    <BadgeCheck
                                      className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400"
                                      aria-label={t('phase21.crush.chat.verified_badge', {
                                        defaultValue: 'Verified',
                                      })}
                                    />
                                  )}
                                </div>
                                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                  #{sharedProfile.profile_id}
                                </p>
                              </div>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              onClick={() => navigate(`/user/${sharedProfile.profile_id}`)}
                              className="w-full rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 text-xs font-bold text-white hover:opacity-95 gap-1.5"
                            >
                              <span>
                                {t('phase21.crush.chat.view_main_profile_btn', {
                                  defaultValue: 'Open FAMO Profile',
                                })}
                              </span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        ) : (
                          <div className="max-w-[78%] rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {t('phase21.crush.chat.shared_profile_preview', {
                              defaultValue: 'Shared main FAMO profile',
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const isLockedMsg = Boolean(msg.is_locked);
                  if (isLockedMsg) {
                    return (
                      <div key={msg.id} className="flex justify-start">
                        <button
                          type="button"
                          onClick={() => onOpenSubscriptionModal?.()}
                          className="max-w-[82%] rounded-2xl rounded-bs-sm border border-amber-200 bg-amber-50/90 px-3 py-2 text-start shadow-2xs hover:bg-amber-100/80 transition space-y-1.5"
                        >
                          {msg.preview_snippet && (
                            <p className="text-xs font-semibold text-slate-700">
                              {msg.preview_snippet}
                            </p>
                          )}
                          <div className="flex items-center gap-2 rounded-xl bg-white/80 px-2.5 py-1.5 border border-amber-200/70">
                            <span className="select-none blur-xs text-xs text-slate-400">
                              ••••••••••••••••••••••••
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-800 shrink-0">
                              <Lock className="h-3 w-3" />
                              {isAr ? 'اشترك لقراءة الرسالة' : 'Subscribe to read'}
                            </span>
                          </div>
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`flex ${msg.is_mine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3 py-1.5 text-sm shadow-2xs ${
                          msg.is_mine
                            ? 'bg-gradient-to-br from-rose-500 to-pink-600 text-white rounded-be-sm'
                            : 'bg-gray-100 text-gray-900 rounded-bs-sm'
                        }`}
                      >
                        {msg.kind === 'icebreaker' && (
                          <span className="mb-0.5 block text-[10px] font-bold uppercase opacity-75">
                            ✨ {t('crush.fields.icebreaker_label')}
                          </span>
                        )}
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.body}</p>
                      </div>
                    </div>
                  );
                })}

                {aiTyping && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-2xl rounded-bs-sm bg-gray-100 px-3 py-2 text-xs text-gray-600 shadow-2xs">
                      <span>{t('crush.chat.ai_typing', { name: activePeer.display_name })}</span>
                      <span className="inline-flex items-center gap-0.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-bounce" />
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-bounce [animation-delay:120ms]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-bounce [animation-delay:240ms]" />
                      </span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Pinned Text + Emoji Composer OR Subscribe CTA */}
              {(() => {
                const welcomeMessagesRemaining = Number(
                  threadData?.welcome_messages_remaining ??
                    entitlements?.welcome_messages_remaining ??
                    0
                );
                const canSendInThread = Boolean(
                  canReadAndSend ||
                    threadData?.can_send_message ||
                    welcomeMessagesRemaining > 0
                );
                if (!canSendInThread) {
                  return (
                    <div className="shrink-0 border-t border-amber-200 bg-gradient-to-r from-amber-50 to-rose-50 p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Lock className="h-4 w-4 text-rose-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {isAr ? 'اشترك لقراءة الرسائل كاملة والرد بحرية' : 'Subscribe to read & reply freely'}
                          </p>
                          <p className="text-[11px] text-slate-600 truncate">
                            {isAr ? 'باقات شهرية وموفرة (1 / 3 / 6 / 12 شهر)' : 'Monthly & multi-month savings plans (1/3/6/12m)'}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => onOpenSubscriptionModal?.()}
                        className="rounded-full bg-gradient-to-r from-rose-500 to-amber-500 text-xs font-extrabold text-white gap-1.5 shadow-sm shrink-0"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        {isAr ? 'تفعيل الاشتراك الآن' : 'Subscribe Now'}
                      </Button>
                    </div>
                  );
                }
                return (
                <div className="shrink-0 border-t border-rose-100 bg-white p-2.5 space-y-1.5">
                  {!canReadAndSend && welcomeMessagesRemaining > 0 && (
                    <div
                      data-testid="crush-free-messages-banner"
                      className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                    >
                      <span>
                        {isAr
                          ? `🎁 متبقي ${welcomeMessagesRemaining} من 3 رسائل مجانية — يمكنك قراءة الرد على رسائلك`
                          : `🎁 ${welcomeMessagesRemaining} of 3 free messages left — replies stay readable`}
                      </span>
                    </div>
                  )}
                  {!keyboardActive && (
                    <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setDraftMsg((prev) => `${prev}${em}`)}
                          className="rounded-full bg-rose-50 px-2 py-0.5 text-sm hover:bg-rose-100 transition shrink-0"
                        >
                          {em}
                        </button>
                      ))}
                      {activePeer.icebreaker_question && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) =>
                            handleSendMessage(
                              e,
                              `${activePeer.icebreaker_question} 😊`,
                              'icebreaker'
                            )
                          }
                          className="ms-auto shrink-0 rounded-full border border-rose-200 bg-rose-50/70 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                        >
                          ✨ {t('crush.chat.send_icebreaker')}
                        </button>
                      )}
                    </div>
                  )}

                  <form onSubmit={(e) => handleSendMessage(e)} className="flex items-center gap-2">
                    <input
                      ref={inputRef}
                      type="text"
                      enterKeyHint="send"
                      maxLength={1000}
                      value={draftMsg}
                      onChange={(e) => setDraftMsg(e.target.value)}
                      placeholder={t('crush.chat.input_placeholder')}
                      className="flex-1 rounded-full border border-gray-200 bg-gray-50 px-3.5 py-2 text-base sm:text-sm focus:border-rose-400 focus:bg-white focus:outline-none"
                    />
                    <Button
                      type="submit"
                      disabled={!draftMsg.trim() || sending}
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => {
                        if (draftMsg.trim() && !sendingRef.current) {
                          e.preventDefault();
                        }
                      }}
                      onTouchEnd={(e) => {
                        if (draftMsg.trim() && !sendingRef.current) {
                          e.preventDefault();
                          void handleSendMessage(e);
                        }
                      }}
                      className="h-9 w-9 shrink-0 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 p-0 text-white"
                      aria-label={t('common.send')}
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                  {!canReadAndSend && (
                    <p
                      data-testid="crush-free-contact-hint"
                      className="mt-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 text-center"
                    >
                      {isAr
                        ? 'في الرسائل المجانية يُمنع إرسال أرقام الهاتف أو الروابط.'
                        : 'Free messages do not allow phone numbers or external links.'}
                    </p>
                  )}
                </div>
                );
              })()}
            </>
          ) : null}
        </div>
      </div>

      {/* Likes You Quick Preview Modal */}
      {previewLikeItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="relative h-72 bg-slate-900">
              <img
                src={previewLikeItem.photo_url || SAFE_FALLBACK_PHOTO}
                alt={previewLikeItem.display_name}
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                }}
              />
              <button
                type="button"
                onClick={() => setPreviewLikeItem(null)}
                className="absolute end-3 top-3 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 text-white">
                <h3 className="text-lg font-extrabold">
                  {previewLikeItem.display_name}, {previewLikeItem.age}
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-white/90">
                  <CountryDisplay code={previewLikeItem.country_code} />
                  {previewLikeItem.city && <span>· {previewLikeItem.city}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-center gap-4 p-4">
              <Button
                type="button"
                variant="outline"
                disabled={busyLikeId === previewLikeItem.player_id}
                onClick={() => handleLikeBack(previewLikeItem.player_id, 'pass')}
                className="flex-1 rounded-full gap-1.5"
              >
                <X className="h-4 w-4" />
                {t('crush.discover.pass_btn')}
              </Button>
              <Button
                type="button"
                disabled={busyLikeId === previewLikeItem.player_id}
                onClick={() => handleLikeBack(previewLikeItem.player_id, 'like')}
                className="flex-1 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white gap-1.5"
              >
                <Heart className="h-4 w-4 fill-white" />
                {t('crush.discover.like_btn')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Peer Profile & Album Inspection Sheet */}
      {profileSheetOpen && activePeer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-gray-900">
                {activePeer.display_name}, {activePeer.age}
              </h3>
              <button
                type="button"
                onClick={() => setProfileSheetOpen(false)}
                className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-gray-600">
                {activePeer.photo_bundle?.photos_hidden
                  ? t('crush.photo_privacy.peer_hid_from_you')
                  : t('crush.photo_privacy.peer_album_label', {
                      visible: activePeer.photo_bundle?.visible_count || 0,
                      total: activePeer.photo_bundle?.total_count || 0,
                    })}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(activePeer.photo_bundle?.photos || []).map((ph, i) => (
                  <div
                    key={ph.id || i}
                    className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-slate-900"
                  >
                    {ph.is_locked || !ph.url ? (
                      <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-white">
                        <Lock className="h-5 w-5 text-rose-300 mb-1" />
                        <span className="text-[10px] text-white/75">
                          {t('crush.photo_privacy.locked_short')}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={ph.url}
                        alt={activePeer.display_name}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-rose-50/50 p-3.5 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
                {(() => {
                  const presence = formatCrushPresence({
                    isOnline: activePeer.is_online,
                    lastActiveAt: activePeer.last_active_at,
                    isAr,
                  });
                  if (!presence) return null;
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                        presence.online
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          presence.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                        }`}
                      />
                      {presence.label}
                    </span>
                  );
                })()}
                <CountryDisplay code={activePeer.country_code} />
                {activePeer.city && <span>· {activePeer.city}</span>}
                <span>· {t(`crush.marital.${activePeer.marital_status || 'single'}`)}</span>
                <span>· {t(`crush.goals.${activePeer.looking_for || 'serious'}`)}</span>
              </div>
              {activePeer.bio && <p className="text-gray-800">{activePeer.bio}</p>}
              {activePeer.icebreaker_question && activePeer.icebreaker_answer && (
                <div className="rounded-xl bg-white p-2.5 border border-rose-100">
                  <p className="text-[11px] font-bold text-rose-600">
                    {activePeer.icebreaker_question}
                  </p>
                  <p className="text-xs text-gray-800 mt-0.5">{activePeer.icebreaker_answer}</p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-rose-100 p-3.5 space-y-2">
              <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-rose-600" />
                {t('crush.photo_privacy.your_setting_for_peer', {
                  name: activePeer.display_name,
                })}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'allow', icon: Eye, label: t('crush.photo_privacy.state_allow') },
                  { key: 'default', icon: Lock, label: t('crush.photo_privacy.state_default') },
                  { key: 'hide', icon: EyeOff, label: t('crush.photo_privacy.state_hide') },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = myAccessState === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={updatingPerm}
                      onClick={() => handleChangePhotoPermission(opt.key)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-semibold transition ${
                        active
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{opt.label}</span>
                      {active && <Check className="h-3 w-3 text-rose-600" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setSafetyAction({
                    action: 'unmatch',
                    targetId: activePeer.player_id,
                    name: activePeer.display_name,
                  })
                }
                className="flex-1 rounded-full border-gray-200 text-gray-700"
              >
                {t('crush.safety.unmatch_btn')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setSafetyAction({
                    action: 'block',
                    targetId: activePeer.player_id,
                    name: activePeer.display_name,
                  })
                }
                className="flex-1 rounded-full border-rose-200 text-rose-700 hover:bg-rose-50 gap-1"
              >
                <Ban className="h-4 w-4" />
                {t('crush.safety.block_btn')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() =>
                  setSafetyAction({
                    action: 'report_and_block',
                    targetId: activePeer.player_id,
                    name: activePeer.display_name,
                  })
                }
                className="flex-1 rounded-full gap-1"
              >
                <Flag className="h-4 w-4" />
                {t('crush.safety.report_btn')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Message Quota & Thread Unlock Modal */}
      {quotaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-gray-900">
                  {t('crush.chat.unlock_modal_title')}
                </h3>
                <p className="text-xs text-gray-500">
                  {t('crush.unlock.your_balance', { coins: walletCoins })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuotaModalOpen(false)}
                className="rounded-full p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {!threadData?.thread_unlocked && selectedMatchId && (
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => handleUnlockChatFeature('thread_chat')}
                  className="w-full flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-start hover:bg-rose-100/70 transition"
                >
                  <div>
                    <p className="text-sm font-bold text-gray-900">
                      {t('crush.chat.option_thread_title')}
                    </p>
                    <p className="text-xs text-gray-600">{t('crush.chat.option_thread_desc')}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                    {prices.thread_unlock_coins || 50}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={unlocking}
                onClick={() => handleUnlockChatFeature('message_pack')}
                className="w-full flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-start hover:bg-amber-100/70 transition"
              >
                <div>
                  <p className="text-sm font-bold text-gray-900">
                    {t('crush.chat.option_pack_title', {
                      amount: prices.message_pack_amount || 30,
                    })}
                  </p>
                  <p className="text-xs text-gray-600">{t('crush.chat.option_pack_desc')}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white">
                  {prices.message_pack_coins || 35}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQuotaModalOpen(false);
                  onOpenSubscriptionModal?.();
                }}
                className="w-full flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-start hover:bg-rose-100 transition"
              >
                <div>
                  <p className="text-sm font-bold text-rose-950 flex items-center gap-1.5">
                    <Crown className="h-4 w-4 text-rose-600" />
                    {isAr ? 'اشتراك نبض فامو (قراءة وإرسال الرسائل)' : 'Famo Crush Subscription'}
                  </p>
                  <p className="text-xs text-rose-800">
                    {isAr
                      ? 'اشتراك خاص بنبض فامو لفتح جميع الرسائل الواردة والدردشة بلا حدود.'
                      : 'Standalone Famo Crush subscription to read and send unlimited messages.'}
                  </p>
                </div>
                <InfinityIcon className="h-5 w-5 text-rose-600 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard-Safe Safety & Report Confirm Modal */}
      {safetyAction && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs"
            onClick={() => {
              if (!busySafety) {
                setSafetyAction(null);
                setReportDetails('');
              }
            }}
          />
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            style={
              isMobileViewport
                ? {
                    top: `${offsetTop}px`,
                    height: `${viewportHeight}px`,
                    maxHeight: 'calc(100dvh - env(keyboard-inset-height, 0px))',
                  }
                : undefined
            }
            className={`fixed inset-x-0 z-50 md:inset-0 flex ${
              isMobileViewport && (isKeyboardOpen || isTextInputFocused)
                ? 'items-start'
                : 'items-center'
            } justify-center p-2 sm:p-4 pointer-events-none`}
          >
            <div
              ref={safetyScrollRef}
              className={`pointer-events-auto w-full max-w-md max-h-full sm:max-h-[88dvh] overflow-y-auto rounded-3xl border border-rose-100 bg-white p-4 sm:p-5 shadow-2xl space-y-4 ${
                isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-32' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-rose-600 shrink-0" />
                  <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                    {t('crush.safety.confirm_title')}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={busySafety}
                  onClick={() => {
                    setSafetyAction(null);
                    setReportDetails('');
                  }}
                  className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-gray-700">
                <p>{t('crush.safety.confirm_desc', { name: safetyAction.name })}</p>
                {safetyAction.action.includes('report') && (
                  <div className="space-y-2.5">
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm"
                    >
                      <option value="inappropriate">{t('crush.safety.reason_inappropriate')}</option>
                      <option value="fake">{t('crush.safety.reason_fake')}</option>
                      <option value="harassment">{t('crush.safety.reason_harassment')}</option>
                      <option value="spam">{t('crush.safety.reason_spam')}</option>
                    </select>
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder={t('crush.safety.report_details_placeholder')}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busySafety}
                  onClick={() => {
                    setSafetyAction(null);
                    setReportDetails('');
                  }}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busySafety}
                  onClick={handleConfirmSafety}
                  className="gap-1.5"
                >
                  {busySafety && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('common.confirm')}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Two-Step Explicit Confirmation Dialog for Sharing Main FAMO Profile */}
      {shareModalOpen && activePeer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-md rounded-3xl border border-cyan-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    {t('phase21.crush.chat.share_modal_title', {
                      defaultValue: 'Share Your Main FAMO Profile?',
                    })}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('phase21.crush.chat.share_modal_step_badge', {
                      defaultValue: 'Two-step privacy confirmation',
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={sharingMainProfile}
                onClick={() => {
                  setShareModalOpen(false);
                  setShareConsentChecked(false);
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 space-y-1.5">
              <p className="font-bold">
                {t('phase21.crush.chat.share_warning_title', {
                  defaultValue: 'What this reveals to your match:',
                })}
              </p>
              <p className="leading-relaxed">
                {t('phase21.crush.chat.share_warning_desc', {
                  name: activePeer.display_name,
                  defaultValue:
                    'Revealing your main FAMO profile sends your main Name, verified status, avatar, and a clickable link to /user/<ID> inside this chat thread.',
                })}
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-100">
              <input
                type="checkbox"
                checked={shareConsentChecked}
                onChange={(e) => setShareConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-600"
              />
              <span className="font-semibold leading-relaxed">
                {t('phase21.crush.chat.share_consent_checkbox', {
                  defaultValue: 'I confirm I want to reveal my main FAMO profile to this match',
                })}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={sharingMainProfile}
                onClick={() => {
                  setShareModalOpen(false);
                  setShareConsentChecked(false);
                }}
                className="rounded-full"
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                disabled={!shareConsentChecked || sharingMainProfile}
                onClick={handleConfirmShareMainProfile}
                className="rounded-full bg-gradient-to-r from-cyan-600 to-teal-600 font-bold text-white gap-1.5"
              >
                {sharingMainProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                {t('phase21.crush.chat.share_confirm_btn', {
                  defaultValue: 'Yes, Share My Main Profile',
                })}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

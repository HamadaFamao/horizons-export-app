import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flag,
  Heart,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  HeartHandshake,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useCoins } from '@/contexts/CoinsContext';
import {
  blockOrReportCrushPlayer,
  getCrushMessages,
  listCrushMatchesAndLikes,
  sendCrushMessage,
  setCrushPersonPhotoPermission,
  swipeCrushCard,
  unlockCrushFeature,
} from '@/lib/crushApi';
import { QUICK_EMOJIS, SAFE_FALLBACK_PHOTO } from './crushConstants';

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
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { fetchWalletData } = useCoins();

  const [loading, setLoading] = useState(true);
  const [matches, setMatches] = useState([]);
  const [likesYou, setLikesYou] = useState([]);
  const [busyLikeId, setBusyLikeId] = useState(null);

  // Active thread state
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadData, setThreadData] = useState(null);
  const [draftMsg, setDraftMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingPerm, setUpdatingPerm] = useState(false);

  // Modals / Drawers
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [safetyAction, setSafetyAction] = useState(null); // { action, targetId, name }
  const [reportReason, setReportReason] = useState('inappropriate');
  const [busySafety, setBusySafety] = useState(false);

  const messagesEndRef = useRef(null);

  const isUnlimited = Boolean(entitlements?.is_unlimited);
  const messagesRemaining = Number(entitlements?.messages_remaining ?? 0);
  const messagesLimit = Number(entitlements?.daily_messages_limit ?? 3);
  const walletCoins = Number(entitlements?.wallet_coins ?? 0);
  const prices = entitlements?.prices || {
    thread_unlock_coins: 40,
    message_pack_coins: 50,
    message_pack_amount: 25,
  };

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCrushMatchesAndLikes();
      setMatches(Array.isArray(res?.matches) ? res.matches : []);
      setLikesYou(Array.isArray(res?.likes_you) ? res.likes_you : []);
      if (res?.entitlements) {
        onEntitlementsUpdate?.(res.entitlements);
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [onEntitlementsUpdate, t]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const loadThread = useCallback(
    async (matchId) => {
      if (!matchId) {
        setThreadData(null);
        return;
      }
      setThreadLoading(true);
      try {
        const res = await getCrushMessages(matchId);
        setThreadData(res);
        if (res?.entitlements) {
          onEntitlementsUpdate?.(res.entitlements);
        }
        // Clear unread badge on local match item
        setMatches((prev) =>
          prev.map((m) => (m.match_id === matchId ? { ...m, unread_count: 0 } : m))
        );
        onCountersRefresh?.();
      } catch (err) {
        toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
      } finally {
        setThreadLoading(false);
      }
    },
    [onCountersRefresh, onEntitlementsUpdate, t]
  );

  useEffect(() => {
    if (selectedMatchId) {
      loadThread(selectedMatchId);
    } else {
      setThreadData(null);
    }
  }, [selectedMatchId, loadThread]);

  useEffect(() => {
    if (threadData?.messages?.length) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [threadData?.messages?.length]);

  const handleLikeBack = async (playerId, direction) => {
    if (busyLikeId) return;
    setBusyLikeId(playerId);
    try {
      const res = await swipeCrushCard(playerId, direction);
      if (res?.success === false) {
        throw new Error(res.error || 'swipe_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      toast({
        title: res?.matched ? t('crush.match_modal.title') : t('common.done'),
      });
      await loadInbox();
      onCountersRefresh?.();
      if (res?.matched && res?.match_id) {
        onSelectMatchId?.(res.match_id);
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
    if (!text || !selectedMatchId || sending) return;

    setSending(true);
    try {
      const res = await sendCrushMessage(selectedMatchId, text, kind);
      if (res?.success === false) {
        if (res.error === 'message_quota_reached') {
          if (res.entitlements) onEntitlementsUpdate?.(res.entitlements);
          setQuotaModalOpen(true);
          return;
        }
        throw new Error(res.error || 'send_failed');
      }

      if (!overrideText) setDraftMsg('');
      setThreadData(res);
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);

      // Update match list preview
      const latest = Array.isArray(res?.messages) ? res.messages[res.messages.length - 1] : null;
      setMatches((prev) =>
        prev.map((m) =>
          m.match_id === selectedMatchId
            ? {
                ...m,
                last_message: latest
                  ? { body: latest.body, is_mine: latest.is_mine, created_at: latest.created_at }
                  : m.last_message,
              }
            : m
        )
      );
      onCountersRefresh?.();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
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
            description: t('crush.errors.need_coins_hint', { coins: res.required_coins || 40 }),
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'unlock_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({ title: t('crush.toasts.feature_unlocked') });
      setQuotaModalOpen(false);
      if (selectedMatchId) {
        await loadThread(selectedMatchId);
      }
      await loadInbox();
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
        ''
      );
      if (res?.success === false) throw new Error(res.error || 'safety_action_failed');
      toast({ title: t('crush.safety.action_done') });
      setSafetyAction(null);
      setProfileSheetOpen(false);
      onSelectMatchId?.(null);
      await loadInbox();
      onCountersRefresh?.();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusySafety(false);
    }
  };

  const activePeer = threadData?.peer || null;
  const activePeerAvatar = activePeer ? resolvePrimaryPhotoUrl(activePeer.photo_bundle) : null;
  const myAccessState = threadData?.my_photo_access_for_peer || 'default';
  const isThreadOpenUnlimited = Boolean(threadData?.thread_unlocked) || isUnlimited;

  return (
    <div className="space-y-5">
      {/* Likes You Teaser / Clear Section */}
      {likesYou.length > 0 && (
        <section className="rounded-3xl border border-rose-100 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  {t('crush.matches.likes_you_title', { count: likesYou.length })}
                </h3>
                <p className="text-xs text-gray-500">
                  {entitlements?.can_see_likes_clear
                    ? t('crush.matches.likes_you_clear_hint')
                    : t('crush.matches.likes_you_vip_hint')}
                </p>
              </div>
            </div>
            {!entitlements?.can_see_likes_clear && (
              <Button
                type="button"
                size="sm"
                onClick={() => navigate('/plans')}
                className="rounded-full bg-gradient-to-r from-amber-500 to-rose-600 text-white text-xs gap-1"
              >
                <Crown className="h-3.5 w-3.5" />
                {t('crush.vip.unlock_likes_vip')}
              </Button>
            )}
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1">
            {likesYou.map((item) => (
              <div
                key={item.player_id}
                className="w-36 shrink-0 overflow-hidden rounded-2xl border border-rose-100 bg-rose-50/40"
              >
                <div className="relative h-40 w-full bg-gray-900">
                  {item.blurred || !item.photo_url ? (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-rose-900 via-purple-900 to-slate-900 text-white p-2 text-center">
                      <Lock className="h-5 w-5 text-amber-300 mb-1" />
                      <span className="text-[11px] font-semibold">{item.display_name}</span>
                      <span className="text-[10px] text-white/75">{item.age}</span>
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
                    <span className="absolute top-2 start-2 rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                      ★
                    </span>
                  )}
                </div>

                <div className="p-2 space-y-1.5">
                  <p className="truncate text-xs font-bold text-gray-900">
                    {item.display_name} · {item.age}
                  </p>
                  {!item.blurred ? (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={busyLikeId === item.player_id}
                        onClick={() => handleLikeBack(item.player_id, 'pass')}
                        className="flex-1 rounded-lg border border-gray-200 bg-white py-1 text-gray-500 hover:bg-gray-50 flex items-center justify-center"
                        aria-label={t('crush.discover.pass_btn')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyLikeId === item.player_id}
                        onClick={() => handleLikeBack(item.player_id, 'like')}
                        className="flex-1 rounded-lg bg-rose-600 py-1 text-white hover:bg-rose-700 flex items-center justify-center"
                        aria-label={t('crush.discover.like_btn')}
                      >
                        {busyLikeId === item.player_id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Heart className="h-3.5 w-3.5 fill-white" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('/plans')}
                      className="w-full rounded-lg bg-amber-100 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
                    >
                      VIP
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Matches List & Isolated Thread Split Container */}
      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
        {/* Match Sidebar List */}
        <div
          className={`rounded-3xl border border-rose-100 bg-white p-3 shadow-sm ${
            selectedMatchId ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center justify-between px-2 pb-2.5 border-b border-rose-50">
            <h3 className="text-sm font-bold text-gray-900">
              {t('crush.matches.list_title', { count: matches.length })}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('crush.chat.isolated_badge')}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
            </div>
          ) : matches.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <HeartHandshake className="mx-auto h-10 w-10 text-rose-300" />
              <p className="text-sm font-semibold text-gray-800">
                {t('crush.matches.empty_title')}
              </p>
              <p className="text-xs text-gray-500">{t('crush.matches.empty_desc')}</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1.5 max-h-[540px] overflow-y-auto">
              {matches.map((m) => {
                const peer = m.peer || {};
                const avatar = resolvePrimaryPhotoUrl(peer.photo_bundle);
                const active = selectedMatchId === m.match_id;
                return (
                  <button
                    key={m.match_id}
                    type="button"
                    onClick={() => onSelectMatchId?.(m.match_id)}
                    className={`w-full flex items-center gap-3 rounded-2xl p-2.5 text-start transition ${
                      active
                        ? 'bg-rose-50 border border-rose-200'
                        : 'hover:bg-gray-50 border border-transparent'
                    }`}
                  >
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-rose-100">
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
                        <span className="truncate text-sm font-bold text-gray-900">
                          {peer.display_name}, {peer.age}
                        </span>
                        {m.unread_count > 0 && (
                          <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {m.unread_count}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-gray-500">
                        {m.last_message?.body || t('crush.chat.say_hi_preview')}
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
          className={`flex flex-col overflow-hidden rounded-3xl border border-rose-100 bg-white shadow-sm min-h-[540px] max-h-[680px] ${
            selectedMatchId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedMatchId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-2 text-gray-500">
              <HeartHandshake className="h-12 w-12 text-rose-200" />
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
              {/* Thread Header */}
              <div className="border-b border-rose-100 bg-rose-50/40 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMatchId?.(null)}
                      className="lg:hidden rounded-full p-1.5 text-gray-600 hover:bg-white"
                      aria-label={t('common.back')}
                    >
                      {isRtl ? (
                        <ArrowRight className="h-5 w-5" />
                      ) : (
                        <ArrowLeft className="h-5 w-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setProfileSheetOpen(true)}
                      className="flex items-center gap-2.5 text-start min-w-0 group"
                    >
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-rose-200 bg-slate-800">
                        {activePeerAvatar ? (
                          <img
                            src={activePeerAvatar}
                            alt={activePeer.display_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-rose-300">
                            <Lock className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-gray-900 group-hover:text-rose-600">
                          {activePeer.display_name}, {activePeer.age}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                          <CountryDisplay code={activePeer.country_code} />
                          {activePeer.city && <span>· {activePeer.city}</span>}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setProfileSheetOpen(true)}
                      className="rounded-full text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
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
                      className="rounded-full p-2 text-gray-400 hover:bg-rose-100 hover:text-rose-700"
                      title={t('crush.safety.report_block_btn')}
                    >
                      <Shield className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Per-Person Photo Permission Bar (Specifically for THIS person only) */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 border border-rose-100">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-gray-700">
                    {myAccessState === 'hide' ? (
                      <EyeOff className="h-3.5 w-3.5 text-rose-600" />
                    ) : myAccessState === 'allow' ? (
                      <Eye className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-gray-500" />
                    )}
                    <span>{t('crush.photo_privacy.per_person_label')}</span>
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
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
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
              </div>

              {/* Message Quota Notice Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 px-4 py-1.5 text-[11px] text-gray-600 border-b border-gray-100">
                <span>
                  {isThreadOpenUnlimited ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <Unlock className="h-3 w-3" />
                      {isUnlimited
                        ? t('crush.chat.vip_unlimited_active')
                        : t('crush.chat.thread_unlocked_active')}
                    </span>
                  ) : (
                    t('crush.chat.quota_remaining', {
                      remaining: messagesRemaining,
                      limit: messagesLimit,
                    })
                  )}
                </span>

                {!isThreadOpenUnlimited && (
                  <button
                    type="button"
                    onClick={() => setQuotaModalOpen(true)}
                    className="font-semibold text-rose-600 hover:underline flex items-center gap-1"
                  >
                    <Coins className="h-3 w-3" />
                    {t('crush.chat.unlock_thread_link', {
                      coins: prices.thread_unlock_coins || 40,
                    })}
                  </button>
                )}
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-gradient-to-b from-white to-rose-50/20">
                <div className="mx-auto max-w-sm rounded-2xl bg-rose-50/80 px-3 py-2 text-center text-[11px] text-rose-700 border border-rose-100">
                  {t('crush.chat.no_attachments_notice')}
                </div>

                {(threadData.messages || []).map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.is_mine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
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
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Text + Emoji Composer (Strictly NO photo upload per privacy design) */}
              <div className="border-t border-rose-100 bg-white p-3 space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraftMsg((prev) => `${prev}${em}`)}
                      className="rounded-full bg-rose-50 px-2.5 py-1 text-sm hover:bg-rose-100 transition shrink-0"
                    >
                      {em}
                    </button>
                  ))}
                  {activePeer.icebreaker_question && (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleSendMessage(
                          e,
                          `${activePeer.icebreaker_question} 😊`,
                          'icebreaker'
                        )
                      }
                      className="ms-auto shrink-0 rounded-full border border-rose-200 bg-rose-50/70 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      ✨ {t('crush.chat.send_icebreaker')}
                    </button>
                  )}
                </div>

                <form onSubmit={(e) => handleSendMessage(e)} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={1000}
                    value={draftMsg}
                    onChange={(e) => setDraftMsg(e.target.value)}
                    placeholder={t('crush.chat.input_placeholder')}
                    className="flex-1 rounded-full border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm focus:border-rose-400 focus:bg-white focus:outline-none"
                  />
                  <Button
                    type="submit"
                    disabled={!draftMsg.trim() || sending}
                    className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 p-0 text-white"
                    aria-label={t('common.send')}
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </form>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Peer Profile & Album Inspection Sheet */}
      {profileSheetOpen && activePeer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl space-y-4">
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

            {/* Photos visible to me according to THEIR permission setting for me */}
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
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Peer details */}
            <div className="space-y-2 rounded-2xl bg-rose-50/50 p-3.5 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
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

            {/* Your Per-Person Photo Visibility Toggle for this peer */}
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

            {/* Safety controls */}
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
                    {prices.thread_unlock_coins || 40}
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
                      amount: prices.message_pack_amount || 25,
                    })}
                  </p>
                  <p className="text-xs text-gray-600">{t('crush.chat.option_pack_desc')}</p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white">
                  {prices.message_pack_coins || 50}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setQuotaModalOpen(false);
                  navigate('/plans');
                }}
                className="w-full flex items-center justify-between rounded-2xl border border-purple-200 bg-purple-50 p-3.5 text-start hover:bg-purple-100 transition"
              >
                <div>
                  <p className="text-sm font-bold text-purple-950 flex items-center gap-1.5">
                    <Crown className="h-4 w-4 text-purple-600" />
                    {t('crush.chat.option_vip_title')}
                  </p>
                  <p className="text-xs text-purple-800">{t('crush.vip.upgrade_banner')}</p>
                </div>
                <InfinityIcon className="h-5 w-5 text-purple-600 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safety Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(safetyAction)}
        onOpenChange={(open) => !open && setSafetyAction(null)}
        title={t('crush.safety.confirm_title')}
        description={
          safetyAction ? (
            <div className="space-y-3">
              <p>{t('crush.safety.confirm_desc', { name: safetyAction.name })}</p>
              {safetyAction.action.includes('report') && (
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="inappropriate">{t('crush.safety.reason_inappropriate')}</option>
                  <option value="fake">{t('crush.safety.reason_fake')}</option>
                  <option value="harassment">{t('crush.safety.reason_harassment')}</option>
                  <option value="spam">{t('crush.safety.reason_spam')}</option>
                </select>
              )}
            </div>
          ) : null
        }
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        variant="destructive"
        loading={busySafety}
        onConfirm={handleConfirmSafety}
      />
    </div>
  );
}

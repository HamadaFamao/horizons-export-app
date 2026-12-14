import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  BellOff,
  Crown,
  Flame,
  Heart,
  Home,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import {
  emitCrushUnreadChanged,
  fetchCrushPreviewShowcase,
  getCrushState,
  getSharedCrushCard,
  openCrushChatThread,
  prepareCrushOnboarding,
  setCrushNotificationsEnabled,
  swipeCrushCard,
} from '@/lib/crushApi';
import { buildContextReferralOptions, getMyUserReferralHub } from '@/lib/userReferralApi';
import { formatCrushPresence } from '@/lib/crushPresence';
import ContentShareDialog from '@/components/ContentShareDialog';
import CountryDisplay from '@/components/CountryDisplay';
import UserReferralPanel from '@/features/crush/UserReferralPanel';
import { SAFE_FALLBACK_PHOTO } from '@/features/crush/crushConstants';
import CrushOnboarding from '@/features/crush/CrushOnboarding';
import CrushDiscoverDeck from '@/features/crush/CrushDiscoverDeck';
import CrushBrowseResults from '@/features/crush/CrushBrowseResults';
import CrushMatchesAndChat from '@/features/crush/CrushMatchesAndChat';
import CrushMyCardSettings from '@/features/crush/CrushMyCardSettings';
import CrushSubscriptionModal from '@/features/crush/CrushSubscriptionModal';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';

const VALID_TABS = new Set(['discover', 'browse', 'matches', 'card']);

export default function FamoCrushPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'browse';
  const initialMatch = searchParams.get('match') || null;

  const [loading, setLoading] = useState(true);
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState(initialMatch ? 'matches' : initialTab);
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatch);
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [togglingNotifications, setTogglingNotifications] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [referralModalOpen, setReferralModalOpen] = useState(false);
  const [referralHub, setReferralHub] = useState(null);
  const [referralLoading, setReferralLoading] = useState(false);
  const [previewCards, setPreviewCards] = useState([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [nonEnrolledView, setNonEnrolledView] = useState('preview'); // 'preview' | 'onboarding'
  const [sharedCardData, setSharedCardData] = useState(null);
  const [sharedCardLoading, setSharedCardLoading] = useState(false);
  const [sharedCardBusy, setSharedCardBusy] = useState(false);
  const sharedCardParam = searchParams.get('card') || '';

  const mainScrollRef = useRef(null);
  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  const keyboardActive = isMobileViewport && isKeyboardOpen && isTextInputFocused;
  useKeepFocusedInputVisible(mainScrollRef, {
    enabled: !state?.enrolled || activeTab === 'card' || activeTab === 'browse',
  });

  const tRef = useRef(t);
  tRef.current = t;

  const searchParamsRef = useRef(searchParams);
  searchParamsRef.current = searchParams;

  const loadState = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await getCrushState();
      if (res && !res.enrolled && !res.onboarding?.player_id) {
        const onboarding = await prepareCrushOnboarding();
        res.onboarding = onboarding;
      }
      if (res) {
        setState(res);
      }
    } catch (err) {
      if (!silent) {
        toast({
          title: tRef.current('common.error'),
          description: err.message,
          variant: 'destructive',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const refreshSilent = useCallback(async () => {
    try {
      const res = await getCrushState();
      if (!res) return;
      setState((prev) => {
        if (!prev) return res;
        return {
          ...prev,
          enrolled: res.enrolled ?? prev.enrolled,
          card: res.card || prev.card,
          entitlements: res.entitlements || prev.entitlements,
          counters: res.counters || prev.counters,
        };
      });
      emitCrushUnreadChanged();
    } catch {
      // Background refresh error should never clear active UI state
    }
  }, []);

  const loadReferralHub = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setReferralLoading(true);
    try {
      const hub = await getMyUserReferralHub();
      if (hub?.success) {
        setReferralHub(hub);
      }
    } catch {
      // Referral hub stays hidden when disabled or unavailable
    } finally {
      if (!silent) setReferralLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState({ silent: false });
    void loadReferralHub({ silent: true });
  }, [loadState, loadReferralHub]);

  useEffect(() => {
    if (loading || state?.enrolled) return undefined;
    let active = true;
    setPreviewLoading(true);
    void fetchCrushPreviewShowcase(16)
      .then((rows) => {
        if (active) setPreviewCards(rows);
      })
      .catch(() => {
        if (active) setPreviewCards([]);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loading, state?.enrolled]);

  useEffect(() => {
    if (!sharedCardParam) {
      setSharedCardData(null);
      return undefined;
    }
    let active = true;
    setSharedCardLoading(true);
    void getSharedCrushCard(sharedCardParam)
      .then((res) => {
        if (!active) return;
        if (res?.success && res.card) {
          setSharedCardData(res.card);
        } else {
          setSharedCardData(null);
          toast({
            title: isAr ? 'البطاقة غير متاحة حالياً' : 'Card unavailable',
            variant: 'destructive',
          });
        }
      })
      .catch(() => {
        if (active) setSharedCardData(null);
      })
      .finally(() => {
        if (active) setSharedCardLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sharedCardParam, isAr]);

  const closeSharedCardModal = useCallback(() => {
    setSharedCardData(null);
    const nextParams = new URLSearchParams(searchParamsRef.current);
    nextParams.delete('card');
    setSearchParams(nextParams, { replace: true });
  }, [setSearchParams]);

  const openShareForCard = useCallback((card = null) => {
    setShareTarget(card);
    setShareOpen(true);
  }, []);

  const handleTabChange = useCallback(
    (nextTab) => {
      setActiveTab(nextTab);
      const nextParams = new URLSearchParams(searchParamsRef.current);
      nextParams.set('tab', nextTab);
      if (nextTab !== 'matches') nextParams.delete('match');
      setSearchParams(nextParams, { replace: true });
    },
    [setSearchParams]
  );

  const handleSelectMatch = useCallback(
    (matchId) => {
      setSelectedMatchId(matchId);
      const nextParams = new URLSearchParams(searchParamsRef.current);
      if (matchId) {
        nextParams.set('tab', 'matches');
        nextParams.set('match', matchId);
      } else {
        nextParams.delete('match');
      }
      setSearchParams(nextParams, { replace: true });
    },
    [setSearchParams]
  );

  const handleOpenMatchFromDiscover = useCallback(
    (matchId) => {
      handleSelectMatch(matchId);
      setActiveTab('matches');
    },
    [handleSelectMatch]
  );

  const handleOpenMyCardTab = useCallback(() => {
    handleTabChange('card');
  }, [handleTabChange]);

  const handleEntitlementsUpdate = useCallback((nextEntitlements) => {
    if (!nextEntitlements) return;
    setState((prev) => (prev ? { ...prev, entitlements: nextEntitlements } : prev));
  }, []);

  const notificationsEnabled = state?.card?.notifications_enabled !== false;

  const handleToggleNotifications = useCallback(
    async (nextEnabled) => {
      if (togglingNotifications || !state?.enrolled) return;
      setTogglingNotifications(true);
      try {
        await setCrushNotificationsEnabled(nextEnabled);
        setState((prev) =>
          prev?.card
            ? { ...prev, card: { ...prev.card, notifications_enabled: Boolean(nextEnabled) } }
            : prev
        );
        toast({
          title: nextEnabled
            ? isAr
              ? 'تم تفعيل إشعارات رسائل نبض فامو'
              : 'Famo Crush notifications enabled'
            : isAr
              ? 'تم إيقاف إشعارات رسائل نبض فامو'
              : 'Famo Crush notifications muted',
        });
      } catch (err) {
        toast({
          title: tRef.current('common.error'),
          description: err.message,
          variant: 'destructive',
        });
      } finally {
        setTogglingNotifications(false);
      }
    },
    [togglingNotifications, state?.enrolled, isAr]
  );

  const entitlements = state?.entitlements || {};
  const counters = state?.counters || {};
  const unreadAndLikes =
    Number(counters.unread_messages || 0) + Number(counters.likes_received || 0);
  const isUnlimited = Boolean(entitlements.is_unlimited);

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-gradient-to-b from-rose-50/70 via-white to-white dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="text-center space-y-3">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-rose-500" />
          <p className="text-sm font-medium text-gray-500 dark:text-slate-400">{t('crush.discover.loading')}</p>
        </div>
      </div>
    );
  }

  const hasSub = Boolean(entitlements?.has_active_subscription);

  const tabs = [
    {
      key: 'browse',
      icon: Search,
      label: t('phase21.crush.tabs.browse', { defaultValue: 'Browse All' }),
      badge: 0,
    },
    {
      key: 'discover',
      icon: Flame,
      label: t('crush.tabs.discover'),
      badge: 0,
    },
    {
      key: 'matches',
      icon: MessageCircle,
      label: t('crush.tabs.matches'),
      badge: unreadAndLikes,
    },
    {
      key: 'card',
      icon: UserCircle2,
      label: t('crush.tabs.my_card'),
      badge: 0,
    },
  ];

  const isViewportLocked =
    Boolean(state?.enrolled) && (activeTab === 'discover' || activeTab === 'matches');

  return (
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
      className={`fixed inset-x-0 z-30 md:static md:z-auto md:h-[100dvh] overflow-hidden flex flex-col bg-gradient-to-b from-rose-50/80 via-white to-amber-50/30 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 ${
        keyboardActive ? 'pb-0' : 'pb-16 md:pb-0'
      }`}
    >
      <div className="mx-auto w-full max-w-5xl flex-1 min-h-0 flex flex-col px-2.5 sm:px-4 pt-2 pb-1.5">
        {/* Compact Single-Bar Brand + Tabs + VIP Header */}
        <header
          className={`shrink-0 rounded-2xl border border-rose-100 bg-white/95 px-2.5 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900/95 ${
            keyboardActive && ((activeTab === 'matches' && selectedMatchId) || viewportHeight < 460)
              ? 'hidden'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate('/')}
                aria-label={t('nav.home', 'Home')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-rose-100 bg-rose-50/70 text-rose-600 hover:bg-rose-100 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-slate-700 transition"
              >
                <Home className="h-4 w-4" />
              </button>

              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 via-pink-500 to-amber-500 text-white shadow-sm">
                <Flame className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex items-center gap-1.5">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-gray-900 dark:text-slate-100 whitespace-nowrap">
                  {t('crush.brand_name')}
                </h1>
                <span
                  title={t('crush.privacy_badge')}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0"
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span className="hidden xl:inline">{t('crush.privacy_badge')}</span>
                </span>
              </div>
            </div>

            {/* Inline Desktop Navigation Tabs */}
            {state?.enrolled && (
              <nav
                aria-label={t('crush.brand_name')}
                className="hidden md:flex items-center gap-1 rounded-xl border border-rose-100 bg-rose-50/50 p-1 shrink-0 dark:border-slate-800 dark:bg-slate-800/70"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleTabChange(tab.key)}
                      className={`relative flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                        active
                          ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                          : 'text-gray-600 hover:bg-white hover:text-rose-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-rose-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                      {tab.badge > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                            active ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {tab.badge > 99 ? '99+' : tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Share + Admin-Gated Referral + Notifications Toggle + Subscription Status Badge */}
            <div className="flex items-center gap-1.5 shrink-0">
              {referralHub?.enabled && (
                <button
                  type="button"
                  data-testid="crush-referral-btn"
                  onClick={() => {
                    setReferralModalOpen(true);
                    void loadReferralHub({ silent: false });
                  }}
                  aria-label={isAr ? 'رابط الإحالة والأرباح' : 'Referral Link & Rewards'}
                  title={isAr ? 'رابط الإحالة والأرباح' : 'Referral Link & Rewards'}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 transition shrink-0 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{isAr ? 'إحالاتي' : 'Referrals'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="crush-share-btn"
                onClick={() => openShareForCard(state?.card || null)}
                aria-label={
                  state?.card?.player_id
                    ? isAr
                      ? 'مشاركة صفحتي في نبض فامو'
                      : 'Share my Famo Pulse card'
                    : isAr
                      ? 'مشاركة نبض فامو'
                      : 'Share Famo Pulse'
                }
                title={
                  state?.card?.player_id
                    ? isAr
                      ? 'مشاركة صفحتي في نبض فامو'
                      : 'Share my Famo Pulse card'
                    : isAr
                      ? 'مشاركة نبض فامو'
                      : 'Share Famo Pulse'
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-300"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>

              {state?.enrolled && (
                <button
                  type="button"
                  disabled={togglingNotifications}
                  onClick={() => handleToggleNotifications(!notificationsEnabled)}
                  aria-label={
                    notificationsEnabled
                      ? isAr ? 'إيقاف إشعارات نبض فامو' : 'Mute Famo Crush notifications'
                      : isAr ? 'تفعيل إشعارات نبض فامو' : 'Enable Famo Crush notifications'
                  }
                  title={
                    notificationsEnabled
                      ? isAr ? 'إيقاف إشعارات الرسائل' : 'Mute message notifications'
                      : isAr ? 'تفعيل إشعارات الرسائل' : 'Enable message notifications'
                  }
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition shrink-0 ${
                    notificationsEnabled
                      ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {notificationsEnabled ? (
                    <Bell className="h-3.5 w-3.5" />
                  ) : (
                    <BellOff className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSubscriptionModalOpen(true)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
                  isUnlimited
                    ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 text-white'
                    : hasSub
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60'
                      : 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-xs hover:opacity-95'
                }`}
              >
                {isUnlimited || hasSub ? (
                  <Crown className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  {isUnlimited
                    ? t('crush.vip.unlimited_short')
                    : hasSub
                      ? isAr ? 'مشترك ✓' : 'Subscribed ✓'
                      : isAr ? 'اشتراك نبض فامو' : 'Subscribe'}
                </span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Tab Bar */}
          {state?.enrolled && !keyboardActive && (
            <nav
              aria-label={t('crush.brand_name')}
              className="md:hidden grid grid-cols-4 gap-1 rounded-xl border border-rose-100 bg-rose-50/50 p-1 mt-1.5 dark:border-slate-800 dark:bg-slate-800/70"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => handleTabChange(tab.key)}
                    className={`relative flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] sm:text-xs font-bold transition min-w-0 ${
                      active
                        ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                        : 'text-gray-600 hover:bg-white hover:text-rose-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-rose-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                    {tab.badge > 0 && (
                      <span
                        className={`rounded-full px-1 py-0.5 text-[9px] font-extrabold leading-none shrink-0 ${
                          active ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {/* Main Viewport Stage */}
        {!state?.enrolled ? (
          <div
            ref={mainScrollRef}
            className={`flex-1 min-h-0 overflow-y-auto pt-2.5 ${
              isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-44' : 'pb-12'
            }`}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-100 bg-white/95 p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-1 rounded-xl bg-rose-50/70 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    data-testid="crush-preview-browse-tab"
                    onClick={() => setNonEnrolledView('preview')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      nonEnrolledView === 'preview'
                        ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-rose-700 dark:text-slate-300'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{isAr ? 'تصفح نبض فامو' : 'Browse Famo Pulse'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="crush-preview-onboarding-tab"
                    onClick={() => setNonEnrolledView('onboarding')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      nonEnrolledView === 'onboarding'
                        ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-rose-700 dark:text-slate-300'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isAr ? 'إنشاء بطاقتي' : 'Create My Card'}</span>
                  </button>
                </div>

                {nonEnrolledView === 'preview' && (
                  <button
                    type="button"
                    onClick={() => setNonEnrolledView('onboarding')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
                  >
                    <Heart className="h-3.5 w-3.5 fill-white" />
                    <span>
                      {isAr
                        ? 'أنشئ بطاقتك واحصل على 3 رسائل مجانية'
                        : 'Create Card & Get 3 Free Messages'}
                    </span>
                  </button>
                )}
              </div>

              {nonEnrolledView === 'onboarding' ? (
                <CrushOnboarding
                  initialOnboarding={state?.onboarding}
                  onCompleted={(nextState) => {
                    setState(nextState);
                    handleTabChange('browse');
                  }}
                />
              ) : (
                <div className="space-y-3" data-testid="crush-preview-grid">
                  {previewLoading ? (
                    <div className="flex items-center justify-center py-14">
                      <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
                    </div>
                  ) : previewCards.length === 0 ? (
                    <div className="rounded-2xl border border-rose-100 bg-white p-8 text-center space-y-3 dark:border-slate-800 dark:bg-slate-900">
                      <Sparkles className="mx-auto h-10 w-10 text-rose-400" />
                      <p className="text-sm font-bold text-gray-800 dark:text-slate-100">
                        {isAr ? 'ابدأ بإنشاء بطاقتك للدخول إلى نبض فامو' : 'Create your card to explore Famo Pulse'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setNonEnrolledView('onboarding')}
                        className="rounded-full bg-gradient-to-r from-rose-500 to-pink-600 px-5 py-2 text-xs font-bold text-white"
                      >
                        {isAr ? 'إنشاء بطاقتي الآن' : 'Create My Card Now'}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                      {previewCards.map((card) => (
                        <article
                          key={card.player_id}
                          className="flex flex-col overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                          <button
                            type="button"
                            onClick={() => setNonEnrolledView('onboarding')}
                            className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900 text-start"
                          >
                            <img
                              src={card.primary_photo_url || SAFE_FALLBACK_PHOTO}
                              alt={card.display_name}
                              loading="lazy"
                              className="h-full w-full object-cover object-top"
                              onError={(e) => {
                                e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                              }}
                            />
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                            <div className="absolute inset-x-2 bottom-2 text-white">
                              <h3 className="truncate text-sm font-extrabold">
                                {card.display_name}, {card.age}
                              </h3>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-white/90 [&_span]:text-white/95">
                                <CountryDisplay code={card.country_code} />
                                {card.city && (
                                  <span className="inline-flex items-center gap-0.5 truncate max-w-[90px]">
                                    <MapPin className="h-2.5 w-2.5 shrink-0" />
                                    {card.city}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center justify-between gap-1.5 p-2">
                            <span className="truncate rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                              {t(`crush.goals.${card.looking_for || 'serious'}`)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setNonEnrolledView('onboarding')}
                              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-600 hover:bg-blue-100"
                            >
                              <Heart className="h-3 w-3" />
                              <span>{isAr ? 'تفاعل' : 'Interact'}</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            ref={isViewportLocked ? null : mainScrollRef}
            className={
              isViewportLocked
                ? 'flex-1 min-h-0 flex flex-col pt-1.5 overflow-hidden'
                : `flex-1 min-h-0 overflow-y-auto pt-2.5 ${
                    isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-44' : 'pb-12'
                  }`
            }
          >
            {activeTab === 'discover' && (
              <CrushDiscoverDeck
                myCard={state.card}
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onMatchCreated={refreshSilent}
                onOpenMatch={handleOpenMatchFromDiscover}
                onOpenMyCardTab={handleOpenMyCardTab}
                onOpenBrowseTab={() => handleTabChange('browse')}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
                onShareCard={openShareForCard}
              />
            )}

            {activeTab === 'browse' && (
              <CrushBrowseResults
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onMatchCreated={refreshSilent}
                onOpenMatch={handleOpenMatchFromDiscover}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
                onShareCard={openShareForCard}
              />
            )}

            {activeTab === 'matches' && (
              <CrushMatchesAndChat
                selectedMatchId={selectedMatchId}
                onSelectMatchId={handleSelectMatch}
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onCountersRefresh={refreshSilent}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
              />
            )}

            {activeTab === 'card' && (
              <CrushMyCardSettings
                card={state.card}
                notificationsEnabled={notificationsEnabled}
                onToggleNotifications={handleToggleNotifications}
                togglingNotifications={togglingNotifications}
                onShareMyCard={() => openShareForCard(state.card)}
                onStateUpdated={(nextState) => setState(nextState)}
                onWiped={() => {
                  setSelectedMatchId(null);
                  loadState({ silent: false });
                }}
              />
            )}
          </div>
        )}
      </div>

      {(sharedCardLoading || sharedCardData) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs"
          data-testid="crush-shared-card-modal"
        >
          <div className="w-full max-w-md max-h-[88dvh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-rose-100 px-4 py-3 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-gray-900 dark:text-slate-100 truncate">
                {sharedCardData
                  ? `${sharedCardData.display_name}, ${sharedCardData.age}`
                  : isAr
                    ? 'جاري فتح البطاقة...'
                    : 'Loading card...'}
              </h3>
              <div className="flex items-center gap-1">
                {sharedCardData && (
                  <button
                    type="button"
                    onClick={() => openShareForCard(sharedCardData)}
                    aria-label={isAr ? 'مشاركة البطاقة' : 'Share card'}
                    className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-slate-800"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeSharedCardModal}
                  aria-label={isAr ? 'إغلاق' : 'Close'}
                  className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {sharedCardLoading ? (
              <div className="flex items-center justify-center py-14">
                <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
              </div>
            ) : sharedCardData ? (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-slate-900">
                    <img
                      src={sharedCardData.photos?.[0]?.url || SAFE_FALLBACK_PHOTO}
                      alt={sharedCardData.display_name}
                      className="h-full w-full object-cover object-top"
                      onError={(e) => {
                        e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    {(() => {
                      const presence = formatCrushPresence({
                        isOnline: sharedCardData.is_online,
                        lastActiveAt: sharedCardData.last_active_at,
                        isAr,
                      });
                      if (!presence) return null;
                      return (
                        <span
                          data-testid="crush-shared-presence-pill"
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold ${
                            presence.online
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                              : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              presence.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                            }`}
                          />
                          {presence.label}
                        </span>
                      );
                    })()}
                    <CountryDisplay code={sharedCardData.country_code} />
                    {sharedCardData.city && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">
                        <MapPin className="h-3 w-3" />
                        {sharedCardData.city}
                      </span>
                    )}
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                      {t(`crush.goals.${sharedCardData.looking_for || 'serious'}`)}
                    </span>
                  </div>
                  {sharedCardData.bio && (
                    <p className="text-sm leading-relaxed text-gray-700 dark:text-slate-200">
                      {sharedCardData.bio}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 border-t border-rose-100 p-3 dark:border-slate-800">
                  {!state?.enrolled ? (
                    <button
                      type="button"
                      onClick={() => {
                        closeSharedCardModal();
                        setNonEnrolledView('onboarding');
                      }}
                      className="w-full rounded-full bg-gradient-to-r from-rose-500 to-pink-600 py-2.5 text-xs font-extrabold text-white"
                    >
                      {isAr
                        ? 'أنشئ بطاقتك للتفاعل وإرسال 3 رسائل مجانية'
                        : 'Create Your Card to Like & Send 3 Free Messages'}
                    </button>
                  ) : sharedCardData.is_self ? (
                    <button
                      type="button"
                      onClick={() => openShareForCard(sharedCardData)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 py-2.5 text-xs font-extrabold text-white"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>{isAr ? 'مشاركة بطاقتي' : 'Share My Card'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={sharedCardBusy}
                        onClick={async () => {
                          setSharedCardBusy(true);
                          try {
                            const res = await swipeCrushCard(sharedCardData.player_id, 'like');
                            if (res?.success === false) throw new Error(res.error || 'like_failed');
                            setSharedCardData((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    my_swipe_direction: 'like',
                                    is_matched: prev.is_matched || Boolean(res?.matched),
                                    match_id: res?.match_id || prev.match_id,
                                  }
                                : prev
                            );
                            if (res?.matched === true) {
                              toast({
                                title: isAr
                                  ? `✨ إعجاب متبادل مع ${sharedCardData.display_name}!`
                                  : `✨ Mutual match with ${sharedCardData.display_name}!`,
                              });
                              void refreshSilent();
                            }
                          } catch (err) {
                            toast({
                              title: t('common.error'),
                              description: err.message,
                              variant: 'destructive',
                            });
                          } finally {
                            setSharedCardBusy(false);
                          }
                        }}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-extrabold text-white transition ${
                          sharedCardData.my_swipe_direction === 'like' ||
                          sharedCardData.my_swipe_direction === 'super_like'
                            ? 'bg-gradient-to-r from-rose-500 to-red-600'
                            : 'bg-gradient-to-r from-blue-500 to-sky-600'
                        }`}
                      >
                        <Heart className="h-4 w-4 fill-white" />
                        <span>
                          {sharedCardData.my_swipe_direction === 'like' ||
                          sharedCardData.my_swipe_direction === 'super_like'
                            ? isAr
                              ? 'تم الإعجاب'
                              : 'Liked'
                            : isAr
                              ? 'إعجاب'
                              : 'Like'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={sharedCardBusy}
                        onClick={async () => {
                          setSharedCardBusy(true);
                          try {
                            const res = await openCrushChatThread(sharedCardData.player_id);
                            if (res?.success && res.match_id) {
                              closeSharedCardModal();
                              handleOpenMatchFromDiscover(res.match_id);
                            }
                          } catch (err) {
                            toast({
                              title: t('common.error'),
                              description: err.message,
                              variant: 'destructive',
                            });
                          } finally {
                            setSharedCardBusy(false);
                          }
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 py-2.5 text-xs font-extrabold text-white"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>{isAr ? 'مراسلة' : 'Message'}</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      <CrushSubscriptionModal
        open={subscriptionModalOpen}
        onClose={() => setSubscriptionModalOpen(false)}
        entitlements={state?.entitlements}
        onEntitlementsUpdate={handleEntitlementsUpdate}
        onSubscribed={refreshSilent}
      />

      <ContentShareDialog
        open={shareOpen}
        onOpenChange={(nextOpen) => {
          setShareOpen(nextOpen);
          if (!nextOpen) setShareTarget(null);
        }}
        content={{
          kind: 'crush',
          id: shareTarget?.player_id || state?.card?.player_id || 'famo-crush',
          cardId: shareTarget?.player_id || state?.card?.player_id || null,
          refCode: referralHub?.enabled ? referralHub.referral_code : null,
          title:
            shareTarget?.display_name || state?.card?.display_name
              ? `${shareTarget?.display_name || state?.card?.display_name} · ${isAr ? 'نبض فامو' : 'Famo Pulse'}`
              : undefined,
        }}
      />

      <UserReferralPanel
        open={referralModalOpen}
        onClose={() => setReferralModalOpen(false)}
        hub={referralHub}
        loading={referralLoading}
        onRefresh={() => void loadReferralHub({ silent: false })}
        defaultPath={state?.card?.player_id ? `/crush?card=${state.card.player_id}` : '/crush'}
        pathOptions={buildContextReferralOptions({
          currentPath: state?.card?.player_id ? `/crush?card=${state.card.player_id}` : '/crush',
          crushCardId: state?.card?.player_id || null,
          isAr,
        })}
      />
    </div>
  );
}

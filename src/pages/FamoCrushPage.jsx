import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Crown,
  Flame,
  HeartHandshake,
  Home,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  UserCircle2,
} from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import { getCrushState, prepareCrushOnboarding } from '@/lib/crushApi';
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
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'browse';
  const initialMatch = searchParams.get('match') || null;

  const [loading, setLoading] = useState(true);
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState(initialMatch ? 'matches' : initialTab);
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatch);
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);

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
    } catch {
      // Background refresh error should never clear active UI state
    }
  }, []);

  useEffect(() => {
    loadState({ silent: false });
  }, [loadState]);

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

  const entitlements = state?.entitlements || {};
  const counters = state?.counters || {};
  const unreadAndLikes =
    Number(counters.unread_messages || 0) + Number(counters.likes_received || 0);
  const vipTier = Number(entitlements.vip_tier || 0);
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

  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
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
      icon: HeartHandshake,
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

            {/* Subscription / VIP Status Badge */}
            <button
              type="button"
              onClick={() => setSubscriptionModalOpen(true)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
                isUnlimited
                  ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 text-white'
                  : hasSub
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60'
                    : vipTier > 0
                      ? 'bg-purple-100 text-purple-800 border border-purple-200 hover:bg-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800/60 dark:hover:bg-purple-900/60'
                      : 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-xs hover:opacity-95'
              }`}
            >
              {isUnlimited || hasSub || vipTier > 0 ? (
                <Crown className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {isUnlimited
                  ? t('crush.vip.unlimited_short')
                  : hasSub
                    ? isAr ? 'مشترك ✓' : 'Subscribed ✓'
                    : vipTier > 0
                      ? t('crush.vip.vip_badge', { tier: vipTier })
                      : isAr ? 'اشتراك نبض فامو' : 'Subscribe'}
              </span>
            </button>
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
            <CrushOnboarding
              initialOnboarding={state?.onboarding}
              onCompleted={(nextState) => {
                setState(nextState);
                handleTabChange('browse');
              }}
            />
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
              />
            )}

            {activeTab === 'browse' && (
              <CrushBrowseResults
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onMatchCreated={refreshSilent}
                onOpenMatch={handleOpenMatchFromDiscover}
                onOpenSubscriptionModal={() => setSubscriptionModalOpen(true)}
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

      <CrushSubscriptionModal
        open={subscriptionModalOpen}
        onClose={() => setSubscriptionModalOpen(false)}
        entitlements={state?.entitlements}
        onEntitlementsUpdate={handleEntitlementsUpdate}
        onSubscribed={refreshSilent}
      />
    </div>
  );
}

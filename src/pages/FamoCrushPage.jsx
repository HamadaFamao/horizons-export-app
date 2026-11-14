import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Crown,
  Flame,
  Loader2,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  UserCircle2,
} from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import { getCrushState, prepareCrushOnboarding } from '@/lib/crushApi';
import CrushOnboarding from '@/features/crush/CrushOnboarding';
import CrushDiscoverDeck from '@/features/crush/CrushDiscoverDeck';
import CrushMatchesAndChat from '@/features/crush/CrushMatchesAndChat';
import CrushMyCardSettings from '@/features/crush/CrushMyCardSettings';

const VALID_TABS = new Set(['discover', 'matches', 'card']);

export default function FamoCrushPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'discover';
  const initialMatch = searchParams.get('match') || null;

  const [loading, setLoading] = useState(true);
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState(initialMatch ? 'matches' : initialTab);
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatch);

  const loadState = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const res = await getCrushState();
        if (res && !res.enrolled && !res.onboarding?.player_id) {
          const onboarding = await prepareCrushOnboarding();
          res.onboarding = onboarding;
        }
        setState(res);
      } catch (err) {
        if (!silent) {
          toast({
            title: t('common.error'),
            description: err.message,
            variant: 'destructive',
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    loadState({ silent: false });
  }, [loadState]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    if (nextTab !== 'matches') nextParams.delete('match');
    setSearchParams(nextParams, { replace: true });
  };

  const handleSelectMatch = (matchId) => {
    setSelectedMatchId(matchId);
    const nextParams = new URLSearchParams(searchParams);
    if (matchId) {
      nextParams.set('tab', 'matches');
      nextParams.set('match', matchId);
    } else {
      nextParams.delete('match');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleEntitlementsUpdate = useCallback((nextEntitlements) => {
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
      <div className="flex min-h-[65vh] items-center justify-center bg-gradient-to-b from-rose-50/70 via-white to-white">
        <div className="text-center space-y-3">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-rose-500" />
          <p className="text-sm font-medium text-gray-500">{t('crush.discover.loading')}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-screen bg-gradient-to-b from-rose-50/80 via-white to-amber-50/30 pb-24 md:pb-12"
    >
      <div className="mx-auto max-w-4xl px-3 sm:px-6 pt-4 space-y-5">
        {/* Top Brand & Privacy Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-rose-100 bg-white/95 p-4 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 via-pink-500 to-amber-500 text-white shadow-md shadow-rose-500/25">
              <Flame className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gray-900">
                  {t('crush.brand_name')}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t('crush.privacy_badge')}
                </span>
              </div>
              {state?.enrolled && state?.card?.display_name && (
                <p className="text-xs text-gray-500 mt-0.5">
                  {state.card.display_name} · {state.card.age}
                </p>
              )}
            </div>
          </div>

          {/* VIP / Tier Status Badge */}
          <button
            type="button"
            onClick={() => navigate('/plans')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
              isUnlimited
                ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 text-white'
                : vipTier > 0
                  ? 'bg-purple-100 text-purple-800 border border-purple-200 hover:bg-purple-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
            }`}
          >
            {isUnlimited || vipTier > 0 ? (
              <Crown className="h-3.5 w-3.5" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {isUnlimited
                ? t('crush.vip.unlimited_short')
                : vipTier > 0
                  ? t('crush.vip.vip_badge', { tier: vipTier })
                  : t('crush.vip.free_badge')}
            </span>
          </button>
        </header>

        {!state?.enrolled ? (
          <CrushOnboarding
            initialOnboarding={state?.onboarding}
            onCompleted={(nextState) => {
              setState(nextState);
              handleTabChange('discover');
            }}
          />
        ) : (
          <>
            {/* Navigation Tabs */}
            <nav
              aria-label={t('crush.brand_name')}
              className="grid grid-cols-3 gap-2 rounded-2xl border border-rose-100 bg-white/90 p-1.5 shadow-sm"
            >
              {[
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
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => handleTabChange(tab.key)}
                    className={`relative flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                      active
                        ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-rose-50 hover:text-rose-700'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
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

            {/* Tab Views */}
            {activeTab === 'discover' && (
              <CrushDiscoverDeck
                myCard={state.card}
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onMatchCreated={() => loadState({ silent: true })}
                onOpenMatch={(matchId) => {
                  handleSelectMatch(matchId);
                  setActiveTab('matches');
                }}
                onOpenMyCardTab={() => handleTabChange('card')}
              />
            )}

            {activeTab === 'matches' && (
              <CrushMatchesAndChat
                selectedMatchId={selectedMatchId}
                onSelectMatchId={handleSelectMatch}
                entitlements={state.entitlements}
                onEntitlementsUpdate={handleEntitlementsUpdate}
                onCountersRefresh={() => loadState({ silent: true })}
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
          </>
        )}
      </div>
    </div>
  );
}

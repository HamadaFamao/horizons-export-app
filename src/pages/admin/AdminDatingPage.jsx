import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Bot,
  CheckCircle2,
  Crown,
  ExternalLink,
  Flag,
  Flame,
  Heart,
  Mail,
  MailWarning,
  MessageSquare,
  PauseCircle,
  Pencil,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';
import { adminManageCrushGame } from '@/lib/crushApi';
import CountryDisplay from '@/components/CountryDisplay';
import AdminCrushProfileModal from '@/features/crush/AdminCrushProfileModal';
import AdminCrushReportsPanel from '@/features/crush/AdminCrushReportsPanel';
import AdminCrushEconomyPanel from '@/features/crush/AdminCrushEconomyPanel';
import { SAFE_FALLBACK_PHOTO } from '@/features/crush/crushConstants';

export default function AdminDatingPage() {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');

  // Default directly to economy & banned words so dating_banned_words is immediately visible
  const [activeTab, setActiveTab] = useState('economy_moderation'); // 'economy_moderation' | 'reports' | 'cards'
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [accountEmailTab, setAccountEmailTab] = useState('without_email');
  const [cardFilter, setCardFilter] = useState('all');
  const [modalTarget, setModalTarget] = useState(null);
  const [demoOnlineCount, setDemoOnlineCount] = useState('5');

  const [stats, setStats] = useState({
    total_players: 0,
    male_players: 0,
    female_players: 0,
    demo_players: 0,
    online_demo_players: 0,
    real_players: 0,
    total_matches: 0,
    total_messages: 0,
    pending_reports: 0,
    accounts_with_email: 0,
    accounts_without_email: 0,
  });
  const [cards, setCards] = useState([]);
  const [reports, setReports] = useState([]);
  const [accountsWithEmail, setAccountsWithEmail] = useState([]);
  const [accountsWithoutEmail, setAccountsWithoutEmail] = useState([]);

  const loadDashboard = useCallback(
    async (query = '') => {
      setLoading(true);
      try {
        const res = await adminManageCrushGame('dashboard', { search: query.trim() });
        if (res?.stats) setStats(res.stats);
        setCards(Array.isArray(res?.cards) ? res.cards : []);
        setReports(Array.isArray(res?.reports) ? res.reports : []);
        setAccountsWithEmail(
          Array.isArray(res?.accounts_with_email)
            ? res.accounts_with_email
            : Array.isArray(res?.accounts)
              ? res.accounts.filter((a) => Boolean(a.email))
              : []
        );
        setAccountsWithoutEmail(
          Array.isArray(res?.accounts_without_email) ? res.accounts_without_email : []
        );
      } catch (err) {
        toast({
          title: t('common.error'),
          description: err.message,
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void loadDashboard('');
  }, [loadDashboard]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    void loadDashboard(searchQuery);
  };

  const handleSeedDemos = async () => {
    setBusyAction('seed_demos');
    try {
      const res = await adminManageCrushGame('seed_demos');
      toast({
        title: t('crush.admin.demos_seeded_title'),
        description: t('crush.admin.demos_seeded_desc', {
          total: res?.total_demos || 20,
          created: res?.created || 0,
        }),
      });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleResetSwipes = async () => {
    setBusyAction('reset_swipes');
    try {
      await adminManageCrushGame('reset_demo_swipes', { only_mine: 'false' });
      toast({ title: t('crush.admin.swipes_reset_done') });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleTogglePause = async (playerId) => {
    setBusyAction(`pause:${playerId}`);
    try {
      await adminManageCrushGame('toggle_pause', { player_id: playerId });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleAiReply = async (playerId) => {
    setBusyAction(`ai:${playerId}`);
    try {
      await adminManageCrushGame('toggle_ai_reply', { player_id: playerId });
      toast({ title: t('crush.admin.ai_reply_toggled') });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleOnline = async (playerId) => {
    setBusyAction(`online:${playerId}`);
    try {
      const res = await adminManageCrushGame('toggle_online', { player_id: playerId });
      const isNowOnline = Boolean(res?.is_online ?? res?.admin_force_online);
      toast({
        title: isNowOnline
          ? isAr
            ? 'تم تفعيل ظهور البطاقة (نشط الآن)'
            : 'Demo card set Online'
          : isAr
            ? 'تم إيقاف الظهور المباشر للبطاقة'
            : 'Demo card set Offline',
      });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleSetDemosOnline = async (online, customCount = null) => {
    setBusyAction(`bulk_online:${online ? customCount || 'custom' : 'off'}`);
    try {
      let payload;
      if (online) {
        if (customCount === 'all') {
          payload = { online: true };
        } else {
          const parsed = parseInt(customCount ?? demoOnlineCount, 10);
          const bounded = Math.max(
            1,
            Math.min(Math.max(1, Number(stats.demo_players || 999)), Number.isFinite(parsed) ? parsed : 1)
          );
          if (customCount != null) {
            setDemoOnlineCount(String(bounded));
          }
          payload = { online: true, count: bounded };
        }
      } else {
        payload = { online: false, count: 0 };
      }

      const res = await adminManageCrushGame('set_demos_online', payload);
      const activeCount = Number(res?.online_demo_count ?? res?.updated_count ?? 0);
      toast({
        title: online
          ? isAr
            ? `تم إظهار ${activeCount} حساب تجريبي نشط الآن`
            : `Set ${activeCount} demo cards Active Now`
          : isAr
            ? `تم إيقاف الظهور المباشر عن جميع الحسابات التجريبية (نشط الآن: ${activeCount})`
            : `Cleared Active Now on all demo cards (${activeCount} online)`,
      });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleBanCard = async (playerId) => {
    setBusyAction(`ban:${playerId}`);
    try {
      await adminManageCrushGame('toggle_ban_card', { player_id: playerId });
      toast({ title: t('crush.admin.card_ban_toggled') });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const handleRemoveCard = async (playerId) => {
    setBusyAction(`remove:${playerId}`);
    try {
      await adminManageCrushGame('remove_player', { player_id: playerId });
      toast({ title: t('crush.admin.card_removed') });
      await loadDashboard(searchQuery);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction('');
    }
  };

  const visibleAccounts =
    accountEmailTab === 'without_email' ? accountsWithoutEmail : accountsWithEmail;

  const filteredCards = cards.filter((c) => {
    if (cardFilter === 'real') return !c.is_demo;
    if (cardFilter === 'demo') return c.is_demo;
    return true;
  });

  const totalDemoCards = Number(stats.demo_players || 0);
  const onlineDemoCards = Number(
    stats.online_demo_players ??
      cards.filter((c) => (c.is_demo || !c.has_email) && (c.is_online || c.admin_force_online)).length
  );

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2 text-gray-900">
            <Heart className="h-7 w-7 text-rose-500" />
            <span>{isAr ? 'التعارف والمواعدة (نبض فامو)' : 'Dating & Famo Crush'}</span>
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            {isAr
              ? 'إدارة شاملة لإعدادات قسم التعارف، الكلمات المحظورة، الأسعار والاشتراكات، البلاغات، والبطاقات.'
              : 'Dedicated control center for Dating settings, banned words, pricing, reports, and player cards.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || Boolean(busyAction)}
            onClick={() => void loadDashboard(searchQuery)}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {t('crush.admin.refresh_btn')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={Boolean(busyAction)}
            onClick={handleResetSwipes}
            className="gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
          >
            <RotateCcw className="h-4 w-4" />
            {t('crush.admin.reset_swipes_btn')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={Boolean(busyAction)}
            onClick={() =>
              setModalTarget({
                userId: null,
                playerId: null,
                accountName: '',
                accountEmail: null,
                accountAvatarUrl: null,
                profileId: null,
                isDemo: true,
                isEnrolled: false,
              })
            }
            className="gap-1.5 border-purple-300 text-purple-800 hover:bg-purple-50"
          >
            <UserPlus className="h-4 w-4" />
            {t('crush.admin.create_standalone_demo_btn')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={Boolean(busyAction)}
            onClick={handleSeedDemos}
            className="gap-1.5 bg-gradient-to-r from-sky-600 to-indigo-600 text-white hover:from-sky-700 hover:to-indigo-700"
          >
            <Flame className="h-4 w-4" />
            {t('crush.admin.seed_demos_btn')}
          </Button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_players')}
            </CardTitle>
            <Users className="h-4 w-4 text-sky-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_players}</div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('crush.gender.male')}: {stats.male_players} · {t('crush.gender.female')}:{' '}
              {stats.female_players}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_real_vs_demo')}
            </CardTitle>
            <Bot className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.real_players}</div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('crush.admin.demos_label')}: {stats.demo_players}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_matches')}
            </CardTitle>
            <Heart className="h-4 w-4 text-rose-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_matches}</div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('crush.admin.pending_reports')}: {stats.pending_reports}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_messages')}
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-indigo-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_messages}</div>
          </CardContent>
        </Card>
      </div>

      {/* Dedicated Section Tabs */}
      <div
        data-testid="admin-dating-tabs"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        <button
          type="button"
          data-testid="admin-dating-tab-economy"
          onClick={() => setActiveTab('economy_moderation')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition ${
            activeTab === 'economy_moderation'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>
            {isAr
              ? 'الإعدادات والأسعار والكلمات المحظورة'
              : 'Settings, Pricing & Banned Words'}
          </span>
        </button>

        <button
          type="button"
          data-testid="admin-dating-tab-reports"
          onClick={() => setActiveTab('reports')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition ${
            activeTab === 'reports'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Flag className="h-4 w-4" />
          <span>{isAr ? 'البلاغات وإشراف المحادثات' : 'Reports & Moderation'}</span>
          {stats.pending_reports > 0 && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              {stats.pending_reports}
            </span>
          )}
        </button>

        <button
          type="button"
          data-testid="admin-dating-tab-cards"
          onClick={() => setActiveTab('cards')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition ${
            activeTab === 'cards'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>
            {isAr
              ? `البطاقات واللاعبون (${cards.length})`
              : `Cards & Players (${cards.length})`}
          </span>
        </button>
      </div>

      {/* TAB 1: Economy, Settings & dating_banned_words */}
      {activeTab === 'economy_moderation' && <AdminCrushEconomyPanel />}

      {/* TAB 2: Reports & Chat Moderation */}
      {activeTab === 'reports' && (
        <Card className={stats.pending_reports > 0 ? 'border-rose-200 shadow-sm' : undefined}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex flex-wrap items-center gap-2">
              <Flag className="h-4 w-4 text-rose-600" />
              <span>{t('crush.admin.reports_panel_title')}</span>
              {stats.pending_reports > 0 && (
                <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {t('crush.admin.pending_reports_chip', { count: stats.pending_reports })}
                </span>
              )}
            </CardTitle>
            <p className="text-xs text-gray-500 mt-0.5">{t('crush.admin.reports_panel_desc')}</p>
          </CardHeader>
          <CardContent>
            <AdminCrushReportsPanel
              reports={reports}
              loading={loading}
              onModerated={() => loadDashboard(searchQuery)}
            />
          </CardContent>
        </Card>
      )}

      {/* TAB 3: Player Enrollment & Game Cards Directory */}
      {activeTab === 'cards' && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="space-y-3">
              <div>
                <CardTitle className="text-base font-bold">
                  {t('crush.admin.enroll_panel_title')}
                </CardTitle>
                <p className="text-xs text-gray-500 mt-0.5">{t('crush.admin.enroll_panel_desc')}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAccountEmailTab('without_email')}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    accountEmailTab === 'without_email'
                      ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                      : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <MailWarning className="h-3.5 w-3.5" />
                  <span>
                    {t('crush.admin.tab_without_email', {
                      count: stats.accounts_without_email ?? accountsWithoutEmail.length,
                    })}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setAccountEmailTab('with_email')}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    accountEmailTab === 'with_email'
                      ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                      : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>
                    {t('crush.admin.tab_with_email', {
                      count: stats.accounts_with_email ?? accountsWithEmail.length,
                    })}
                  </span>
                </button>
              </div>

              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('crush.admin.search_placeholder')}
                    className="w-full rounded-xl border border-gray-200 ps-9 pe-3 py-2 text-base sm:text-sm focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary">
                  {t('crush.admin.search_btn')}
                </Button>
              </form>
            </CardHeader>

            <CardContent>
              <div className="divide-y divide-gray-100 max-h-[420px] overflow-y-auto">
                {visibleAccounts.length === 0 ? (
                  <div className="py-10 text-center text-sm text-gray-500">
                    {t('crush.country_no_results')}
                  </div>
                ) : (
                  visibleAccounts.map((acc) => {
                    const userSearchParam = encodeURIComponent(
                      acc.profile_id || acc.email || acc.name || ''
                    );
                    return (
                      <div
                        key={acc.user_id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={acc.avatar_url || '/creator-photos/story.webp'}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                            }}
                            className="h-10 w-10 rounded-full object-cover bg-gray-100 shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-sm text-gray-900 truncate">
                                {acc.name}
                              </span>
                              {acc.profile_id && (
                                <span className="text-xs text-gray-400">#{acc.profile_id}</span>
                              )}
                              {acc.email ? (
                                <span
                                  dir="ltr"
                                  className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-800 border border-sky-200"
                                >
                                  <Mail className="h-3 w-3 shrink-0" />
                                  {acc.email}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 border border-amber-200">
                                  <MailWarning className="h-3 w-3 shrink-0" />
                                  {t('crush.admin.no_email_badge')}
                                </span>
                              )}
                              {acc.is_vip && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  <Crown className="h-3 w-3" /> VIP {acc.vip_number || 1}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                              {acc.age ? <span>{acc.age}</span> : null}
                              {acc.country_code ? <CountryDisplay code={acc.country_code} /> : null}
                              {acc.is_enrolled && (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                                  <CheckCircle2 className="h-3 w-3" />
                                  {acc.game_display_name || t('crush.tabs.my_card')} ·{' '}
                                  {t(`crush.gender.${acc.game_gender || 'male'}`)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {acc.profile_id && (
                            <Link
                              to={`/user/${acc.profile_id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              <ExternalLink className="h-3 w-3" />
                              {t('crush.admin.open_famo_profile')}
                            </Link>
                          )}
                          {userSearchParam && (
                            <Link
                              to={`/admin/users?search=${userSearchParam}`}
                              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                            >
                              {t('crush.admin.open_in_users_admin')}
                            </Link>
                          )}
                          {!acc.email ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={acc.is_enrolled ? 'outline' : 'default'}
                              onClick={() =>
                                setModalTarget({
                                  userId: acc.user_id,
                                  playerId: acc.game_player_id || null,
                                  accountName: acc.name,
                                  accountEmail: null,
                                  accountAvatarUrl: acc.avatar_url || null,
                                  profileId: acc.profile_id,
                                  isDemo: true,
                                  isEnrolled: Boolean(acc.is_enrolled),
                                })
                              }
                              className={`h-8 text-xs rounded-full gap-1.5 ${
                                acc.is_enrolled
                                  ? 'border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                                  : 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white'
                              }`}
                            >
                              {acc.is_enrolled ? (
                                <>
                                  <Pencil className="h-3.5 w-3.5" />
                                  {t('crush.admin.edit_game_profile_btn')}
                                </>
                              ) : (
                                <>
                                  <UserPlus className="h-3.5 w-3.5" />
                                  {t('crush.admin.create_game_profile_btn')}
                                </>
                              )}
                            </Button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                              <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                              {t('crush.admin.real_user_supervision_only')}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base font-bold">
                  {t('crush.admin.cards_directory_title', { count: filteredCards.length })}
                </CardTitle>
                <span
                  data-testid="admin-demos-online-summary"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    onlineDemoCards > 0
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      onlineDemoCards > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                  {isAr
                    ? `أونلاين: ${onlineDemoCards} / ${totalDemoCards}`
                    : `Online: ${onlineDemoCards} / ${totalDemoCards}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-2 py-1">
                  <label
                    htmlFor="dating_demo_online_count_input"
                    className="text-[11px] font-bold text-slate-600 px-1"
                  >
                    {isAr ? 'عدد الأونلاين:' : 'Online count:'}
                  </label>
                  <input
                    id="dating_demo_online_count_input"
                    data-testid="admin-demos-online-count-input"
                    type="number"
                    min={1}
                    max={Math.max(1, totalDemoCards || 999)}
                    value={demoOnlineCount}
                    onChange={(e) => setDemoOnlineCount(e.target.value)}
                    disabled={Boolean(busyAction)}
                    className="h-7 w-16 rounded-full border border-slate-200 bg-white px-2 text-center text-xs font-bold text-slate-800 focus:border-emerald-400 focus:outline-none"
                  />
                  <div className="hidden sm:flex items-center gap-1">
                    {[3, 5, 10].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleSetDemosOnline(true, preset)}
                        className={`h-6 rounded-full px-2 text-[10px] font-bold transition ${
                          String(demoOnlineCount) === String(preset)
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-emerald-50'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleSetDemosOnline(true, 'all')}
                      className="h-6 rounded-full bg-white border border-slate-200 px-2 text-[10px] font-bold text-slate-700 hover:bg-emerald-50"
                    >
                      {isAr ? 'الكل' : 'All'}
                    </button>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="admin-demos-apply-online-btn"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleSetDemosOnline(true)}
                    className="h-7 rounded-full border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 gap-1.5"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{isAr ? 'إظهار أونلاين' : 'Set Online'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="admin-demos-all-offline-btn"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleSetDemosOnline(false, 0)}
                    className="h-7 rounded-full border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 gap-1.5"
                  >
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    <span>{isAr ? 'إخفاء أونلاين التجريبية' : 'Set Demos Offline'}</span>
                  </Button>
                </div>
                <div className="flex gap-1.5">
                  {['all', 'real', 'demo'].map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCardFilter(tab)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        cardFilter === tab
                          ? 'bg-gray-900 text-white'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {t(`crush.admin.filter_${tab}`)}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredCards.map((c) => {
                  const userSearchParam = encodeURIComponent(
                    c.account_profile_id || c.account_email || c.account_name || ''
                  );
                  const isCardOnline = Boolean(c.is_online || c.admin_force_online);
                  return (
                    <div
                      key={c.player_id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 bg-white ${
                        c.pending_report_count > 0 || c.is_banned
                          ? 'border-rose-200'
                          : 'border-gray-100'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={c.primary_photo_url || '/creator-photos/crush.webp'}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                            }}
                            className="h-12 w-12 rounded-xl object-cover shrink-0 bg-gray-100"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-sm text-gray-900 truncate">
                                {c.display_name}, {c.age}
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                  c.is_demo
                                    ? 'bg-purple-50 text-purple-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {c.is_demo ? t('crush.admin.badge_demo') : t('crush.admin.badge_real')}
                              </span>
                              {c.ai_reply_enabled && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                  <Bot className="h-2.5 w-2.5" />
                                  {t('crush.admin.ai_active_badge')}
                                </span>
                              )}
                              {isCardOnline && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  {isAr ? 'نشط الآن' : 'Active now'}
                                </span>
                              )}
                              {c.is_paused && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  {t('crush.admin.badge_paused')}
                                </span>
                              )}
                              {c.is_banned && (
                                <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  {t('crush.admin.badge_card_banned')}
                                </span>
                              )}
                              {c.pending_report_count > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                                  <Flag className="h-2.5 w-2.5" />
                                  {t('crush.admin.pending_reports_chip', {
                                    count: c.pending_report_count,
                                  })}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                              <span>{t(`crush.gender.${c.gender || 'male'}`)}</span>
                              <CountryDisplay code={c.country_code} />
                              <span>· {c.photo_count} 📷</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {(Boolean(c.is_demo) || !(c.has_email ?? Boolean(c.account_email))) && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={Boolean(busyAction)}
                                onClick={() =>
                                  setModalTarget({
                                    userId: c.user_id || null,
                                    playerId: c.player_id,
                                    accountName: c.account_name || c.display_name,
                                    accountEmail: c.account_email || null,
                                    accountAvatarUrl: c.account_avatar_url || null,
                                    profileId: c.account_profile_id || null,
                                    isDemo: Boolean(c.is_demo) || !(c.has_email ?? Boolean(c.account_email)),
                                    isEnrolled: true,
                                  })
                                }
                                className="h-7 rounded-full border-sky-200 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 gap-1"
                                title={t('crush.admin.edit_game_profile_btn')}
                              >
                                <Pencil className="h-3.5 w-3.5 text-sky-600" />
                                <span>{t('crush.admin.edit_game_profile_btn')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                data-testid="admin-crush-toggle-online-btn"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleToggleOnline(c.player_id)}
                                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold gap-1.5 ${
                                  isCardOnline
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    isCardOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                                  }`}
                                />
                                <span>
                                  {isCardOnline ? (isAr ? 'أونلاين' : 'Online') : isAr ? 'أوفلاين' : 'Offline'}
                                </span>
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleToggleAiReply(c.player_id)}
                                title={t('crush.admin.ai_reply_toggle_label')}
                              >
                                <Bot
                                  className={`h-4 w-4 ${
                                    c.ai_reply_enabled ? 'text-purple-600' : 'text-gray-400'
                                  }`}
                                />
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleTogglePause(c.player_id)}
                            title={
                              c.is_paused
                                ? t('crush.settings.resume_card')
                                : t('crush.settings.pause_card')
                            }
                          >
                            {c.is_paused ? (
                              <PlayCircle className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <PauseCircle className="h-4 w-4 text-amber-600" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleToggleBanCard(c.player_id)}
                            title={t('crush.admin.badge_card_banned')}
                          >
                            <Ban
                              className={`h-4 w-4 ${
                                c.is_banned ? 'text-rose-700' : 'text-gray-400'
                              }`}
                            />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRemoveCard(c.player_id)}
                            title={t('common.delete')}
                          >
                            <Trash2 className="h-4 w-4 text-rose-600" />
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={c.account_avatar_url || '/creator-photos/story.webp'}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                            }}
                            className="h-7 w-7 rounded-full object-cover bg-gray-100 border border-gray-200 shrink-0"
                          />
                          <div className="min-w-0 space-y-0.5">
                            {!c.user_id ? (
                              <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-2 py-0.5 text-[11px] font-bold text-purple-800 border border-purple-200">
                                <Bot className="h-3 w-3" />
                                {t('crush.admin.standalone_demo_card_badge')}
                              </span>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                                  <span className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 font-bold text-slate-700 border border-slate-200">
                                    <UserCheck className="h-2.5 w-2.5" />
                                    {t('crush.admin.original_account_badge')}
                                  </span>
                                  <span className="font-semibold text-gray-800 truncate">
                                    {c.account_name || '—'}
                                  </span>
                                  {c.account_profile_id && (
                                    <span className="text-gray-400 font-mono">
                                      #{c.account_profile_id}
                                    </span>
                                  )}
                                  {c.account_is_banned && (
                                    <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                      {t('crush.admin.famo_account_banned')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  {c.account_email ? (
                                    <span
                                      dir="ltr"
                                      className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 border border-sky-200 truncate max-w-[200px]"
                                    >
                                      {c.account_email}
                                    </span>
                                  ) : (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                      {t('crush.admin.no_email_badge')}
                                    </span>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          {c.account_profile_id && (
                            <Link
                              to={`/user/${c.account_profile_id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                              {t('crush.admin.open_famo_profile')}
                            </Link>
                          )}
                          {userSearchParam && (
                            <Link
                              to={`/admin/users?search=${userSearchParam}`}
                              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-50"
                            >
                              {t('crush.admin.open_in_users_admin')}
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {modalTarget && (
        <AdminCrushProfileModal
          target={modalTarget}
          onClose={() => setModalTarget(null)}
          onSaved={() => loadDashboard(searchQuery)}
        />
      )}
    </div>
  );
}

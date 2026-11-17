import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Bot,
  CheckCircle2,
  Crown,
  Database,
  ExternalLink,
  Flag,
  Flame,
  Heart,
  Loader2,
  LogOut,
  Mail,
  MailWarning,
  MessageSquare,
  Mic,
  PauseCircle,
  Pencil,
  PlayCircle,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { adminManageCrushGame } from '@/lib/crushApi';
import {
  evacuateDemoVisitors,
  fetchDemoVisitorConfig,
  updateDemoVisitorConfig,
} from '@/lib/demoVisitorsService';
import CountryDisplay from '@/components/CountryDisplay';
import AdminCrushProfileModal from '@/features/crush/AdminCrushProfileModal';
import AdminCrushReportsPanel from '@/features/crush/AdminCrushReportsPanel';
import { SAFE_FALLBACK_PHOTO } from '@/features/crush/crushConstants';

export default function AdminSeed() {
  const { t } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [accountEmailTab, setAccountEmailTab] = useState('without_email'); // 'without_email' | 'with_email'
  const [cardFilter, setCardFilter] = useState('all'); // 'all' | 'real' | 'demo'
  const [modalTarget, setModalTarget] = useState(null);

  const [stats, setStats] = useState({
    total_players: 0,
    male_players: 0,
    female_players: 0,
    demo_players: 0,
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

  const [demoLoading, setDemoLoading] = useState(true);
  const [demoSaving, setDemoSaving] = useState(false);
  const [demoEvacuating, setDemoEvacuating] = useState(false);
  const [demoConfig, setDemoConfig] = useState({
    enabled: false,
    apply_to_voice_rooms: true,
    apply_to_broadcasts: true,
    min_visitors_per_surface: 2,
    max_visitors_per_surface: 6,
    min_stay_seconds: 45,
    max_stay_seconds: 420,
    pool_count: 0,
    active_sessions_count: 0,
    updated_at: null,
  });

  const loadDemoConfig = useCallback(async () => {
    setDemoLoading(true);
    try {
      const cfg = await fetchDemoVisitorConfig();
      if (cfg && typeof cfg === 'object') {
        setDemoConfig((prev) => ({
          ...prev,
          ...cfg,
          enabled: Boolean(cfg.enabled),
          apply_to_voice_rooms: cfg.apply_to_voice_rooms !== false,
          apply_to_broadcasts: cfg.apply_to_broadcasts !== false,
          min_visitors_per_surface: Number(cfg.min_visitors_per_surface ?? 2),
          max_visitors_per_surface: Number(cfg.max_visitors_per_surface ?? 6),
          min_stay_seconds: Number(cfg.min_stay_seconds ?? 45),
          max_stay_seconds: Number(cfg.max_stay_seconds ?? 420),
          pool_count: Number(cfg.pool_count ?? 0),
          active_sessions_count: Number(cfg.active_sessions_count ?? 0),
        }));
      }
    } catch (err) {
      console.warn('[AdminSeed] fetchDemoVisitorConfig failed:', err);
    } finally {
      setDemoLoading(false);
    }
  }, []);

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
    loadDashboard('');
    loadDemoConfig();
  }, [loadDashboard, loadDemoConfig]);

  const handleSaveDemoConfig = async () => {
    const minVisitors = Math.max(0, Math.floor(Number(demoConfig.min_visitors_per_surface) || 0));
    const maxVisitors = Math.max(0, Math.floor(Number(demoConfig.max_visitors_per_surface) || 0));
    const minStay = Math.floor(Number(demoConfig.min_stay_seconds) || 0);
    const maxStay = Math.floor(Number(demoConfig.max_stay_seconds) || 0);

    if (maxVisitors < minVisitors) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoVisitors.validationMinMaxVisitors'),
        variant: 'destructive',
      });
      return;
    }
    if (minStay < 10 || maxStay < minStay) {
      toast({
        title: t('common.error'),
        description: t('s4.admin.demoVisitors.validationMinMaxStay'),
        variant: 'destructive',
      });
      return;
    }

    setDemoSaving(true);
    try {
      const updated = await updateDemoVisitorConfig({
        enabled: Boolean(demoConfig.enabled),
        apply_to_voice_rooms: Boolean(demoConfig.apply_to_voice_rooms),
        apply_to_broadcasts: Boolean(demoConfig.apply_to_broadcasts),
        min_visitors_per_surface: minVisitors,
        max_visitors_per_surface: maxVisitors,
        min_stay_seconds: minStay,
        max_stay_seconds: maxStay,
      });
      if (updated && typeof updated === 'object') {
        setDemoConfig((prev) => ({ ...prev, ...updated }));
      } else {
        await loadDemoConfig();
      }
      toast({ title: t('s4.admin.demoVisitors.savedToast') });
    } catch (err) {
      toast({
        title: t('common.error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setDemoSaving(false);
    }
  };

  const handleEvacuateDemoVisitors = async () => {
    setDemoEvacuating(true);
    try {
      const res = await evacuateDemoVisitors(null);
      const count = Number(res?.evacuated_count ?? res?.count ?? 0);
      toast({
        title: t('s4.admin.demoVisitors.evacuatedToast', { count }),
      });
      await loadDemoConfig();
    } catch (err) {
      toast({
        title: t('common.error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setDemoEvacuating(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadDashboard(searchQuery);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2 text-gray-900">
            <Flame className="h-7 w-7 text-rose-600" />
            <span>{t('crush.admin.title')}</span>
          </h1>
          <p className="text-sm text-gray-600 mt-1">{t('crush.admin.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading || demoLoading || Boolean(busyAction)}
            onClick={() => {
              loadDashboard(searchQuery);
              loadDemoConfig();
            }}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading || demoLoading ? 'animate-spin' : ''}`} />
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
                createStandaloneDemo: true,
                isDemo: true,
                isEnrolled: false,
              })
            }
            className="gap-1.5 border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
          >
            <UserPlus className="h-4 w-4" />
            {t('crush.admin.create_standalone_demo_btn')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={Boolean(busyAction)}
            onClick={handleSeedDemos}
            className="gap-1.5 bg-gradient-to-r from-rose-500 to-pink-600 text-white"
          >
            {busyAction === 'seed_demos' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            {t('crush.admin.seed_demos_btn')}
          </Button>
        </div>
      </div>

      {/* Live Game Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_players')}
            </CardTitle>
            <Users className="h-4 w-4 text-rose-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_players}</div>
            <p className="text-xs text-gray-500 mt-0.5">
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
            <UserPlus className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.real_players}</div>
            <p className="text-xs text-gray-500 mt-0.5">
              {t('crush.admin.demos_label')}: {stats.demo_players}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_matches')}
            </CardTitle>
            <Heart className="h-4 w-4 text-pink-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_matches}</div>
            <p className="text-xs text-gray-500 mt-0.5">
              {t('crush.admin.pending_reports')}: {stats.pending_reports}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1.5">
            <CardTitle className="text-xs font-medium text-gray-500">
              {t('crush.admin.stat_messages')}
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total_messages}</div>
          </CardContent>
        </Card>
      </div>

      {/* Demo Visitors Simulation Control (Voice Rooms & Live Broadcasts) */}
      <Card
        id="demo-visitors"
        className={demoConfig.enabled ? 'border-emerald-200 shadow-sm' : 'border-slate-200'}
      >
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex flex-wrap items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                <span>{t('s4.admin.demoVisitors.title')}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                    demoConfig.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {demoConfig.enabled
                    ? t('s4.admin.demoVisitors.statusActive')
                    : t('s4.admin.demoVisitors.statusOff')}
                </span>
              </CardTitle>
              <p className="text-xs text-gray-500 mt-1">{t('s4.admin.demoVisitors.subtitle')}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                <span className="text-slate-500">{t('s4.admin.demoVisitors.poolCountLabel')}: </span>
                <strong className="text-slate-900">{demoConfig.pool_count}</strong>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs">
                <span className="text-emerald-700">
                  {t('s4.admin.demoVisitors.activeSessionsLabel')}:{' '}
                </span>
                <strong className="text-emerald-900">{demoConfig.active_sessions_count}</strong>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {demoLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t('common.loading', { defaultValue: 'Loading...' })}</span>
            </div>
          ) : (
            <>
              {/* Master Toggle + Independent Surface Toggles */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer hover:bg-slate-50">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <Power
                        className={`h-4 w-4 ${
                          demoConfig.enabled ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      <span>{t('s4.admin.demoVisitors.masterSwitchLabel')}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {t('s4.admin.demoVisitors.masterSwitchHint')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(demoConfig.enabled)}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 accent-emerald-600 shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 cursor-pointer hover:bg-slate-50">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <Mic className="h-4 w-4 text-violet-600 shrink-0" />
                    <span>{t('s4.admin.demoVisitors.voiceRoomsSwitch')}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(demoConfig.apply_to_voice_rooms)}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        apply_to_voice_rooms: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-violet-600 shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 cursor-pointer hover:bg-slate-50">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <Radio className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>{t('s4.admin.demoVisitors.broadcastsSwitch')}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(demoConfig.apply_to_broadcasts)}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        apply_to_broadcasts: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-rose-600 shrink-0"
                  />
                </label>
              </div>

              {/* Numeric Limits */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 block">
                    {t('s4.admin.demoVisitors.minVisitorsLabel')}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={demoConfig.min_visitors_per_surface}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        min_visitors_per_surface: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 block">
                    {t('s4.admin.demoVisitors.maxVisitorsLabel')}
                  </span>
                  <Input
                    type="number"
                    min={0}
                    max={50}
                    value={demoConfig.max_visitors_per_surface}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        max_visitors_per_surface: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 block">
                    {t('s4.admin.demoVisitors.minStayLabel')}
                  </span>
                  <Input
                    type="number"
                    min={10}
                    max={3600}
                    value={demoConfig.min_stay_seconds}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        min_stay_seconds: e.target.value,
                      }))
                    }
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 block">
                    {t('s4.admin.demoVisitors.maxStayLabel')}
                  </span>
                  <Input
                    type="number"
                    min={10}
                    max={7200}
                    value={demoConfig.max_stay_seconds}
                    disabled={demoSaving || demoEvacuating}
                    onChange={(e) =>
                      setDemoConfig((prev) => ({
                        ...prev,
                        max_stay_seconds: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={demoSaving || demoEvacuating}
                  onClick={handleEvacuateDemoVisitors}
                  className="gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  {demoEvacuating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4" />
                  )}
                  {demoEvacuating
                    ? t('s4.admin.demoVisitors.evacuatingBtn')
                    : t('s4.admin.demoVisitors.evacuateBtn')}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={demoSaving || demoEvacuating}
                  onClick={handleSaveDemoConfig}
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {demoSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {demoSaving
                    ? t('s4.admin.demoVisitors.savingBtn')
                    : t('s4.admin.demoVisitors.saveBtn')}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Famo Crush Reports & Chat Moderation */}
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

      {/* Create Isolated Game Profiles — Split by Accounts With Email vs Without Email */}
      <Card>
        <CardHeader className="space-y-3">
          <div>
            <CardTitle className="text-base font-bold">
              {t('crush.admin.enroll_panel_title')}
            </CardTitle>
            <p className="text-xs text-gray-500 mt-0.5">{t('crush.admin.enroll_panel_desc')}</p>
          </div>

          {/* Dedicated Email Separation Tabs (Demo/No-Email First) */}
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
                className="w-full rounded-xl border border-gray-200 ps-9 pe-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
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
                              : 'bg-gradient-to-r from-rose-500 to-pink-600 text-white'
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

      {/* Active Game Cards Directory */}
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <CardTitle className="text-base font-bold">
            {t('crush.admin.cards_directory_title', { count: filteredCards.length })}
          </CardTitle>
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
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCards.map((c) => {
              const userSearchParam = encodeURIComponent(
                c.account_profile_id || c.account_email || c.account_name || ''
              );
              return (
                <div
                  key={c.player_id}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 bg-white ${
                    c.pending_report_count > 0 || c.is_banned
                      ? 'border-rose-200'
                      : 'border-gray-100'
                  }`}
                >
                  {/* Top Row: Game Card Persona + Controls */}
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

                  {/* Original Famo Account Supervision Strip (Always Visible for Real & User-Linked Cards) */}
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
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-2 py-0.5 font-bold text-purple-800 border border-purple-200">
                              <Bot className="h-3 w-3" />
                              {t('crush.admin.standalone_demo_card_badge')}
                            </span>
                          </div>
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

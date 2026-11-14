import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Crown,
  Database,
  Flame,
  Heart,
  Loader2,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';
import { adminManageCrushGame } from '@/lib/crushApi';
import CountryDisplay from '@/components/CountryDisplay';

export default function AdminSeed() {
  const { t } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [cardFilter, setCardFilter] = useState('all'); // 'all' | 'real' | 'demo'

  const [stats, setStats] = useState({
    total_players: 0,
    male_players: 0,
    female_players: 0,
    demo_players: 0,
    real_players: 0,
    total_matches: 0,
    total_messages: 0,
    pending_reports: 0,
  });
  const [cards, setCards] = useState([]);
  const [accounts, setAccounts] = useState([]);

  const loadDashboard = useCallback(
    async (query = '') => {
      setLoading(true);
      try {
        const res = await adminManageCrushGame('dashboard', { search: query.trim() });
        if (res?.stats) setStats(res.stats);
        setCards(Array.isArray(res?.cards) ? res.cards : []);
        setAccounts(Array.isArray(res?.accounts) ? res.accounts : []);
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
  }, [loadDashboard]);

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

  const handleEnrollUser = async (acc, genderOverride) => {
    const key = `enroll:${acc.user_id}:${genderOverride}`;
    setBusyAction(key);
    try {
      await adminManageCrushGame('enroll_user', {
        user_id: acc.user_id,
        gender: genderOverride,
      });
      toast({
        title: t('crush.admin.account_enrolled_title'),
        description: `${acc.name} (${t(`crush.gender.${genderOverride}`)})`,
      });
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
            disabled={loading || Boolean(busyAction)}
            onClick={() => loadDashboard(searchQuery)}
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

      {/* Enroll Existing / Test Famo Accounts into Famo Crush */}
      <Card>
        <CardHeader className="space-y-3">
          <div>
            <CardTitle className="text-base font-bold">
              {t('crush.admin.enroll_panel_title')}
            </CardTitle>
            <p className="text-xs text-gray-500 mt-0.5">{t('crush.admin.enroll_panel_desc')}</p>
          </div>
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('crush.admin.search_placeholder')}
                className="w-full rounded-xl border border-gray-200 ps-9 pe-3 py-2 text-sm focus:border-rose-400 focus:outline-none"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              {t('crush.admin.search_btn')}
            </Button>
          </form>
        </CardHeader>

        <CardContent>
          <div className="divide-y divide-gray-100 max-h-[380px] overflow-y-auto">
            {accounts.map((acc) => (
              <div
                key={acc.user_id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={acc.avatar_url || '/creator-photos/story.webp'}
                    alt=""
                    className="h-10 w-10 rounded-full object-cover bg-gray-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-sm text-gray-900 truncate">
                        {acc.name}
                      </span>
                      {acc.profile_id && (
                        <span className="text-xs text-gray-400">#{acc.profile_id}</span>
                      )}
                      {acc.is_vip && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          <Crown className="h-3 w-3" /> VIP {acc.vip_number || 1}
                        </span>
                      )}
                      {acc.is_enrolled && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          {t(`crush.gender.${acc.game_gender || 'male'}`)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      {acc.age ? <span>{acc.age}</span> : null}
                      {acc.country_code ? <CountryDisplay code={acc.country_code} /> : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={acc.is_enrolled && acc.game_gender === 'male' ? 'default' : 'outline'}
                    disabled={Boolean(busyAction)}
                    onClick={() => handleEnrollUser(acc, 'male')}
                    className="h-8 text-xs rounded-full"
                  >
                    {busyAction === `enroll:${acc.user_id}:male` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      t('crush.admin.activate_male')
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={acc.is_enrolled && acc.game_gender === 'female' ? 'default' : 'outline'}
                    disabled={Boolean(busyAction)}
                    onClick={() => handleEnrollUser(acc, 'female')}
                    className="h-8 text-xs rounded-full border-rose-200 text-rose-700 hover:bg-rose-50"
                  >
                    {busyAction === `enroll:${acc.user_id}:female` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      t('crush.admin.activate_female')
                    )}
                  </Button>
                </div>
              </div>
            ))}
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
            {filteredCards.map((c) => (
              <div
                key={c.player_id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 p-3 bg-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={c.primary_photo_url || '/creator-photos/crush.webp'}
                    alt=""
                    className="h-12 w-12 rounded-xl object-cover shrink-0 bg-gray-100"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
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
                      {c.is_paused && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {t('crush.admin.badge_paused')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                      <span>{t(`crush.gender.${c.gender || 'male'}`)}</span>
                      <CountryDisplay code={c.country_code} />
                      <span>· {c.photo_count} 📷</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleTogglePause(c.player_id)}
                    title={c.is_paused ? t('crush.settings.resume_card') : t('crush.settings.pause_card')}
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
                    onClick={() => handleRemoveCard(c.player_id)}
                    title={t('common.delete')}
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Coins,
  Globe,
  Layers,
  Loader2,
  Megaphone,
  Percent,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getMyRegionalDivisionPortal } from '@/lib/regionalDivisionService';

const AVAILABILITY_STYLES = {
  active_now:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  away_soon:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200',
  offline:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const EARNING_STATUS_STYLES = {
  paid:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300',
  reversed:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300',
};

export default function RegionalDivisionPortal() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [portalData, setPortalData] = useState(null);
  const [activeTab, setActiveTab] = useState('agencies');

  const loadPortal = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await getMyRegionalDivisionPortal();
      setPortalData(res || { has_access: false });
    } catch {
      setPortalData({ has_access: false });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPortal(false);
  }, [loadPortal]);

  const formatNumber = (val) => Number(val || 0).toLocaleString(locale);

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const renderRoleLabel = (role) => {
    const clean = String(role || 'coordinator').toLowerCase();
    if (clean === 'director') {
      return t('phase21.divisions.roleDirector', { defaultValue: 'Director' });
    }
    if (clean === 'viewer') {
      return t('phase21.divisions.roleViewer', { defaultValue: 'Viewer' });
    }
    return t('phase21.divisions.roleCoordinator', { defaultValue: 'Coordinator' });
  };

  const renderSpecialtyLabel = (tag) => {
    const clean = String(tag || 'general').toLowerCase();
    if (clean === 'live_broadcast') {
      return t('phase21.agencies.specialtyLiveBroadcast', { defaultValue: 'Live Broadcast' });
    }
    if (clean === 'voice_rooms') {
      return t('phase21.agencies.specialtyVoiceRooms', { defaultValue: 'Voice Rooms' });
    }
    if (clean === 'creators_ads') {
      return t('phase21.agencies.specialtyCreatorsAds', { defaultValue: 'Creators & Ads' });
    }
    return t('phase21.agencies.specialtyGeneral', { defaultValue: 'General' });
  };

  const renderAgencyTrackBadge = (agency) => {
    const rawType = String(agency?.agency_type || '').toLowerCase();
    const isHybrid =
      rawType === 'hybrid' ||
      (Boolean(agency?.supports_creator_management) && Boolean(agency?.supports_ad_agency));
    if (isHybrid) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700/80 dark:bg-purple-950/50 dark:text-purple-200"
        >
          <Layers className="w-3 h-3" />
          {t('phase21.divisions.trackHybrid', { defaultValue: 'Hybrid' })}
        </Badge>
      );
    }
    if (rawType === 'ad_agency' || agency?.supports_ad_agency) {
      return (
        <Badge
          variant="outline"
          className="text-[11px] gap-1 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/80 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <Megaphone className="w-3 h-3" />
          {t('phase21.divisions.trackAd', { defaultValue: 'Ad' })}
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="text-[11px] gap-1 border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700/80 dark:bg-indigo-950/50 dark:text-indigo-200"
      >
        <Users className="w-3 h-3" />
        {t('phase21.divisions.trackCreator', { defaultValue: 'Creator' })}
      </Badge>
    );
  };

  const renderAvailabilityLabel = (status) => {
    const clean = String(status || 'active_now').toLowerCase();
    if (clean === 'away_soon') {
      return t('phase21.divisions.availabilityAwaySoon', { defaultValue: 'Away Soon' });
    }
    if (clean === 'offline') {
      return t('phase21.divisions.availabilityOffline', { defaultValue: 'Offline' });
    }
    return t('phase21.divisions.availabilityActiveNow', { defaultValue: 'Active Now' });
  };

  const renderSourceKindLabel = (kind) => {
    const clean = String(kind || '').toLowerCase();
    if (clean === 'recharge_wholesale') {
      return t('phase21.divisions.sourceRechargeWholesale', {
        defaultValue: 'Recharge Wholesale',
      });
    }
    if (clean === 'influencer_sponsorship') {
      return t('phase21.divisions.sourceInfluencerSponsorship', {
        defaultValue: 'Influencer Sponsorship',
      });
    }
    const compLabels = {
      competition_daily: { ar: 'مكافأة بطولة يومية (5%)', en: 'Daily Championship Bonus (5%)' },
      competition_weekly: { ar: 'مكافأة بطولة أسبوعية (10%)', en: 'Weekly Championship Bonus (10%)' },
      competition_monthly: { ar: 'مكافأة بطولة شهرية (12%)', en: 'Monthly Championship Bonus (12%)' },
      competition_yearly_seasonal: { ar: 'مكافأة سنوية/موسمية (15%)', en: 'Yearly / Seasonal Bonus (15%)' },
      competition_pk_live: { ar: 'مكافأة تحدي PK / بث / غرف (8%)', en: 'PK / Live / Room Bonus (8%)' },
      competition_arcade_templates: { ar: 'مكافأة أركيد / قوالب فيديو (8%)', en: 'Arcade / Templates Bonus (8%)' },
    };
    if (compLabels[clean]) {
      const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
      return isAr ? compLabels[clean].ar : compLabels[clean].en;
    }
    return t('phase21.divisions.sourceFamilyAdVolume', {
      defaultValue: 'Family & Ad Volume',
    });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <AppHeader />
        <main className="mx-auto max-w-6xl px-4 py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('phase21.divisions.portalLoading', {
              defaultValue: 'Loading Regional Division Portal...',
            })}
          </p>
        </main>
      </div>
    );
  }

  if (!portalData?.has_access || !portalData?.division) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <AppHeader />
        <main className="mx-auto max-w-xl px-4 py-16">
          <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-8 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center dark:bg-amber-950/50 dark:border-amber-800/80 dark:text-amber-300">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {t('phase21.divisions.accessRequiredTitle', {
                    defaultValue: 'Regional Partner Access Required',
                  })}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t('phase21.divisions.accessRequiredDesc', {
                    defaultValue:
                      'Your account is not currently assigned as a Director or Coordinator of an active Regional Division.',
                  })}
                </p>
              </div>
              <div className="pt-2 flex justify-center">
                <Button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  {t('phase21.divisions.returnToProfile', {
                    defaultValue: 'Return to Profile',
                  })}
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const { division, kpis = {}, agencies = [], recharge_agents: rechargeAgents = [], earnings = [] } =
    portalData;
  const countries = Array.isArray(division.country_codes) ? division.country_codes : [];
  const director = division.director || null;

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16">
      <AppHeader />

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {/* Division Header */}
        <Card className="border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="h-1.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500" />
          <CardContent className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="gap-1 border-indigo-200 bg-indigo-50 text-indigo-800 font-bold dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {division.region_code || 'MENA'}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1 border-purple-200 bg-purple-50 text-purple-800 font-semibold dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {renderRoleLabel(portalData.my_role)}
                  </Badge>
                  {countries.map((cc) => (
                    <Badge
                      key={cc}
                      variant="outline"
                      className="text-[11px] font-mono border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {cc}
                    </Badge>
                  ))}
                </div>

                <div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {division.name}
                  </h1>
                  {division.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                      {division.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {director && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                      <Avatar className="w-6 h-6 border border-slate-200 dark:border-slate-700">
                        <AvatarImage src={director.avatar_url || ''} alt={director.name || 'Director'} />
                        <AvatarFallback className="text-[10px]">
                          {(director.name || 'D').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-slate-500 dark:text-slate-400">
                        {t('phase21.divisions.directorLabel', { defaultValue: 'Director' })}:
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {director.name || '—'}
                      </span>
                      <span className="font-mono text-slate-400" dir="ltr">
                        #{director.profile_id || '—'}
                      </span>
                    </div>
                  )}

                  <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-semibold">
                      {t('phase21.divisions.familyAdRatePill', {
                        defaultValue: 'Family & Ad Volume: {{rate}}%',
                        rate: division.family_ad_rate_pct ?? 3,
                      })}
                    </span>
                    <span className="text-emerald-400">•</span>
                    <span className="font-semibold">
                      {t('phase21.divisions.rechargeWholesaleRatePill', {
                        defaultValue: 'Recharge Wholesale: {{rate}}%',
                        rate: division.recharge_volume_rate_pct ?? 1.5,
                      })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/profile')}
                  className="gap-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  {t('phase21.divisions.backToProfile', { defaultValue: 'Profile' })}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => loadPortal(true)}
                  disabled={refreshing}
                  className="gap-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  {t('phase21.divisions.refreshBtn', { defaultValue: 'Refresh' })}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiAgencies', {
                    defaultValue: 'Assigned Families & Agencies',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.agencies_count)}
                </p>
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {t('phase21.divisions.kpiAgenciesSub', {
                    defaultValue: 'Active partner entities',
                  })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiAgents', {
                    defaultValue: 'Assigned Recharge Agents',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.recharge_agents_count)}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {t('phase21.divisions.kpiActiveAgentsNow', {
                    defaultValue: '{{count}} active now',
                    count: Number(kpis.active_agents_now || 0),
                  })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                <Store className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiBaseVolume', {
                    defaultValue: 'Qualified Base Volume Coins',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 mt-1">
                  {formatNumber(kpis.total_base_volume_coins)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('phase21.divisions.coinsUnit', { defaultValue: 'Coins' })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('phase21.divisions.kpiCommissionEarned', {
                    defaultValue: 'Division Commission Earned',
                  })}
                </p>
                <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-300 mt-1">
                  {formatNumber(kpis.total_earned_coins)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('phase21.divisions.coinsUnit', { defaultValue: 'Coins' })}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
                <Coins className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabbed Tables */}
        <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-slate-900 dark:text-slate-100">
              {t('phase21.divisions.workspaceTitle', {
                defaultValue: 'Regional Territory Operations',
              })}
            </CardTitle>
            <CardDescription className="text-xs dark:text-slate-400">
              {t('phase21.divisions.workspaceDesc', {
                defaultValue:
                  'Scoped view of families, agencies, verified recharge agents, and division commission settlements in your territory.',
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl mb-4">
                <TabsTrigger value="agencies" className="gap-1.5 text-xs">
                  <Building2 className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabAgencies', {
                    defaultValue: 'Families & Agencies',
                  })}{' '}
                  ({agencies.length})
                </TabsTrigger>
                <TabsTrigger value="agents" className="gap-1.5 text-xs">
                  <Store className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabAgents', {
                    defaultValue: 'Recharge Agents',
                  })}{' '}
                  ({rechargeAgents.length})
                </TabsTrigger>
                <TabsTrigger value="earnings" className="gap-1.5 text-xs">
                  <Coins className="w-3.5 h-3.5" />
                  {t('phase21.divisions.tabEarnings', {
                    defaultValue: 'Earnings Ledger',
                  })}{' '}
                  ({earnings.length})
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Families & Agencies */}
              <TabsContent value="agencies">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAgency', { defaultValue: 'Family / Agency' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colTrack', { defaultValue: 'Track' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colSpecialty', { defaultValue: 'Specialty' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colOwner', { defaultValue: 'Owner' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colMembers', { defaultValue: 'Members' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCountry', { defaultValue: 'Country' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {agencies.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyAgencies', {
                              defaultValue: 'No families or agencies assigned to this division yet.',
                            })}
                          </TableCell>
                        </TableRow>
                      ) : (
                        agencies.map((ag) => (
                          <TableRow key={ag.id} className="dark:border-slate-800">
                            <TableCell className="text-xs">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {ag.name || '—'}
                              </div>
                              {ag.agency_code && (
                                <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                  {ag.agency_code}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>{renderAgencyTrackBadge(ag)}</TableCell>
                            <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                              <Badge
                                variant="outline"
                                className="text-[11px] border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {renderSpecialtyLabel(ag.specialty_tag)}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {ag.owner?.name || '—'}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                #{ag.owner?.profile_id || '—'}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {formatNumber(ag.members_count)}
                            </TableCell>
                            <TableCell className="text-xs font-mono text-slate-600 dark:text-slate-300">
                              {ag.country_code || '—'}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  ag.is_active
                                    ? 'text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'text-[11px] border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                                }
                              >
                                {ag.is_active
                                  ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                                  : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* Tab 2: Recharge Agents (Privacy-safe: NO private wholesale wallet balance shown) */}
              <TabsContent value="agents">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAgent', { defaultValue: 'Recharge Agent' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCountry', { defaultValue: 'Country' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colAvailability', {
                            defaultValue: 'Live Availability',
                          })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colVerified', { defaultValue: 'Verification' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rechargeAgents.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={5}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyAgents', {
                              defaultValue: 'No recharge agents assigned to this division yet.',
                            })}
                          </TableCell>
                        </TableRow>
                      ) : (
                        rechargeAgents.map((ag) => {
                          const availKey = String(ag.availability_status || 'active_now').toLowerCase();
                          return (
                            <TableRow key={ag.id} className="dark:border-slate-800">
                              <TableCell className="text-xs">
                                <div className="flex items-center gap-2.5">
                                  <Avatar className="w-8 h-8 border border-slate-200 dark:border-slate-700 shrink-0">
                                    <AvatarImage src={ag.avatar_url || ''} alt={ag.name || 'Agent'} />
                                    <AvatarFallback className="text-xs">
                                      {(ag.name || 'A').slice(0, 1).toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                                      <span className="truncate">{ag.name || '—'}</span>
                                      <VerifiedCheckBadge verified={Boolean(ag.verified)} size="sm" />
                                    </div>
                                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                      #{ag.profile_id || '—'}
                                    </div>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs font-mono text-slate-700 dark:text-slate-300">
                                {ag.country_code || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={`text-[11px] ${AVAILABILITY_STYLES[availKey] || AVAILABILITY_STYLES.offline}`}
                                >
                                  {renderAvailabilityLabel(availKey)}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">
                                {ag.verified ? (
                                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {t('phase21.divisions.verifiedLabel', {
                                      defaultValue: 'Verified',
                                    })}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">
                                    {t('phase21.divisions.unverifiedLabel', {
                                      defaultValue: 'Standard',
                                    })}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={
                                    ag.is_active
                                      ? 'text-[11px] border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : 'text-[11px] border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }
                                >
                                  {ag.is_active
                                    ? t('phase21.divisions.statusActive', { defaultValue: 'Active' })
                                    : t('phase21.divisions.statusInactive', { defaultValue: 'Inactive' })}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>

              {/* Tab 3: Earnings Ledger */}
              <TabsContent value="earnings">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="dark:border-slate-800">
                        <TableHead className="text-start">
                          {t('phase21.divisions.colSource', { defaultValue: 'Source' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colEntity', { defaultValue: 'Entity' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colBaseCoins', { defaultValue: 'Base Coins' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colRate', { defaultValue: 'Rate %' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colCommission', { defaultValue: 'Commission' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colStatus', { defaultValue: 'Status' })}
                        </TableHead>
                        <TableHead className="text-start">
                          {t('phase21.divisions.colDate', { defaultValue: 'Date' })}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {earnings.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            {t('phase21.divisions.emptyEarnings', {
                              defaultValue: 'No commission earnings recorded yet.',
                            })}
                          </TableCell>
                        </TableRow>
                      ) : (
                        earnings.map((row) => (
                          <TableRow key={row.id} className="dark:border-slate-800">
                            <TableCell className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {renderSourceKindLabel(row.source_kind)}
                            </TableCell>
                            <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                              {row.agency_name || row.agent_name || '—'}
                            </TableCell>
                            <TableCell className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {formatNumber(row.base_coins)}
                            </TableCell>
                            <TableCell className="text-xs font-mono text-slate-700 dark:text-slate-300">
                              {row.rate_pct}%
                            </TableCell>
                            <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              +{formatNumber(row.commission_coins)}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="space-y-1">
                                <Badge
                                  variant="outline"
                                  className={`text-[11px] inline-flex items-center gap-1 ${
                                    EARNING_STATUS_STYLES[row.status] || EARNING_STATUS_STYLES.paid
                                  }`}
                                >
                                  {row.status === 'reversed' ? (
                                    <XCircle className="w-3 h-3" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3" />
                                  )}
                                  {row.status === 'reversed'
                                    ? t('phase21.divisions.statusReversed', {
                                        defaultValue: 'Reversed',
                                      })
                                    : t('phase21.divisions.statusPaid', { defaultValue: 'Paid' })}
                                </Badge>
                                {row.status === 'reversed' && row.reverse_reason && (
                                  <p className="text-[11px] text-rose-600 dark:text-rose-300 max-w-[180px] truncate">
                                    {row.reverse_reason}
                                  </p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                              {formatDate(row.created_at)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

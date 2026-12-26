import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, DollarSign, Users, Gift, RefreshCw, Wallet, Lock, CalendarClock } from 'lucide-react';
import WithdrawalRequestModal from '@/components/modals/WithdrawalRequestModal';
import { useWithdrawalCycleStatus, WithdrawalWindowNotice } from '@/hooks/useWithdrawalCycleStatus';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { GEM_USD_RATE } from '@/config/rates';
import { fetchUserWallet } from '@/lib/walletUtils';

export default function AgencyEarningsPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { user } = useAuth();
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { cycleStatus, refresh: refreshCycleStatus } = useWithdrawalCycleStatus();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [clientEarnings, setClientEarnings] = useState([]);
  const [withdrawalHistory, setWithdrawalHistory] = useState([]);
  const [gemTotal, setGemTotal] = useState({ total_client_gems: 0, agent_wallet_gems: 0, total_available_gems: 0 });
  const [heldGems, setHeldGems] = useState(0);

  const [activeCycle, setActiveCycle] = useState(null);
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data: summaryData } = await supabase.rpc('get_agent_dashboard_summary');
      if (summaryData && summaryData.length > 0) {
        setSummary(summaryData[0]);
      }

      const { data: clientsData } = await supabase.rpc('get_agent_client_earnings');
      setClientEarnings(clientsData || []);

      const { data: gemData } = await supabase.rpc('get_agent_gem_totals');
      if (gemData && gemData.length > 0) {
        setGemTotal(gemData[0]);
      }

      const { data: walletData } = await fetchUserWallet(user.id);
      if (walletData) {
        setHeldGems(walletData.gems_on_hold || 0);
      }

      const { data: cycleData, error: cycleError } = await supabase.rpc('get_current_agency_cycle', {
        p_user_id: user.id,
      });
      if (!cycleError && cycleData?.has_cycle) {
        setActiveCycle(cycleData);
      } else {
        setActiveCycle(null);
      }

      const { data: withdrawals } = await supabase
        .from('gem_withdrawal_requests')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      setWithdrawalHistory(withdrawals || []);

    } catch (error) {
      console.error('Error fetching family data:', error);
      toast({
        title: t('s4.agency.earningsPage.toasts.errorTitle'),
        description: t('s4.agency.earningsPage.toasts.loadError'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [user, toast, t]);

  useEffect(() => {
    if (user) {
      fetchData();
    }
  }, [user, fetchData]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'approved': return 'bg-blue-100 text-blue-800';
      case 'paid': return 'bg-green-100 text-green-800';
      case 'rejected': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const formatStatus = (status) => {
    if (!status) return '';
    return t(`s4.agency.earningsPage.statuses.${status}`, {
      defaultValue: status.replace('_', ' '),
    });
  };

  const formatMethod = (method) => {
    if (!method) return t('s4.agency.earningsPage.mixedManual');
    return t(`s4.agency.earningsPage.methods.${method}`, {
      defaultValue: method.replace('_', ' '),
    });
  };

  const calculateUsdEstimate = (gems) => {
    return (gems * GEM_USD_RATE).toFixed(2);
  };

  const displayAvailableGems = activeCycle
    ? activeCycle.remaining_gems
    : gemTotal?.total_available_gems || 0;

  if (loading) {
    return (
      <div dir={i18n.dir()} className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div dir={i18n.dir()} className="container max-w-6xl py-8 space-y-8 px-4 md:px-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {t('s4.agency.earningsPage.title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('s4.agency.earningsPage.subtitle')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={fetchData} className="gap-2">
            <RefreshCw className="w-4 h-4" /> {t('s4.agency.earningsPage.refresh')}
          </Button>
          <Button
            onClick={() => setIsWithdrawModalOpen(true)}
            className="gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60"
            disabled={displayAvailableGems <= 0 || !cycleStatus.can_submit_now}
          >
            <DollarSign className="w-4 h-4" /> {t('s4.agency.earningsPage.withdrawGems')}
          </Button>
        </div>
      </div>

      <WithdrawalWindowNotice cycleStatus={cycleStatus} isAr={isAr} />

      {activeCycle && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 flex items-start gap-3">
          <CalendarClock className="w-5 h-5 text-indigo-600 mt-0.5 shrink-0" />
          <div className="flex-1">
            <h3 className="font-semibold text-indigo-900">
              {t('s4.agency.earningsPage.cycleActiveTitle')}
            </h3>
            <p className="text-sm text-indigo-700 mt-1">
              {t('s4.agency.earningsPage.cycleActiveDesc', {
                month: new Date(activeCycle.cycle_month).toLocaleDateString(locale, {
                  month: 'long',
                  year: 'numeric',
                }),
                gems: Number(activeCycle.remaining_gems || 0).toLocaleString(locale),
              })}
            </p>
          </div>
          <Badge className="bg-indigo-100 text-indigo-700 border-indigo-200 shadow-none hover:bg-indigo-100">
            {t('s4.agency.earningsPage.cycleOpenBadge')}
          </Badge>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="bg-gradient-to-br from-indigo-50 to-white border-indigo-100">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-indigo-900">
              {t('s4.agency.earningsPage.totalClients')}
            </CardTitle>
            <Users className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-indigo-700">
              {(summary?.total_referrals || 0).toLocaleString(locale)}
            </div>
            <p className="text-xs text-indigo-600/80 mt-1">
              {t('s4.agency.earningsPage.activeReferralsDesc')}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-purple-50 to-white border-purple-100">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-purple-900">
              {t('s4.agency.earningsPage.lifetimeEarnings')}
            </CardTitle>
            <Gift className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-700">
              {(summary?.total_agent_gems || 0).toLocaleString(locale)}
            </div>
            <p className="text-xs text-purple-600/80 mt-1">
              {t('s4.agency.earningsPage.lifetimeEarningsDesc')}
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "bg-gradient-to-br border shadow-sm",
            activeCycle
              ? "from-indigo-50 to-white border-indigo-200"
              : "from-emerald-50 to-white border-emerald-100"
          )}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle
              className={cn(
                "text-sm font-medium",
                activeCycle ? "text-indigo-900" : "text-emerald-900"
              )}
            >
              {activeCycle
                ? t('s4.agency.earningsPage.withdrawableThisCycle')
                : t('s4.agency.earningsPage.availableBalance')}
            </CardTitle>
            {activeCycle
              ? <CalendarClock className="h-4 w-4 text-indigo-600" />
              : <Wallet className="h-4 w-4 text-emerald-600" />}
          </CardHeader>
          <CardContent>
            <div
              className={cn(
                "text-2xl font-bold",
                activeCycle ? "text-indigo-700" : "text-emerald-700"
              )}
            >
              {displayAvailableGems.toLocaleString(locale)}
            </div>
            <div className="flex flex-col gap-0.5 mt-1">
              <p
                className={cn(
                  "text-xs",
                  activeCycle ? "text-indigo-600/80" : "text-emerald-600/80"
                )}
              >
                {t('s4.agency.earningsPage.approxUsd', {
                  usd: calculateUsdEstimate(displayAvailableGems),
                })}
              </p>

              {activeCycle ? (
                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-gray-500">
                  <Wallet className="w-3 h-3" />
                  <span>
                    {t('s4.agency.earningsPage.liveWallet', {
                      gems: (gemTotal?.total_available_gems || 0).toLocaleString(locale),
                    })}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full w-fit">
                  <Lock className="w-3 h-3" />
                  <span>
                    {t('s4.agency.earningsPage.heldGems', {
                      gems: heldGems.toLocaleString(locale),
                    })}
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="clients" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 lg:w-[400px]">
          <TabsTrigger value="clients">{t('s4.agency.earningsPage.tabs.myClients')}</TabsTrigger>
          <TabsTrigger value="withdrawals">{t('s4.agency.earningsPage.tabs.withdrawalHistory')}</TabsTrigger>
        </TabsList>

        <TabsContent value="clients" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('s4.agency.earningsPage.clientPerformanceTitle')}</CardTitle>
              <CardDescription>
                {t('s4.agency.earningsPage.clientPerformanceDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {clientEarnings.length === 0 ? (
                <div className="text-center py-10 text-gray-500">
                  {t('s4.agency.earningsPage.noClientsFound')}
                </div>
              ) : (
                <div className="space-y-4">
                  {clientEarnings.map((client) => (
                    <div
                      key={client.client_id}
                      className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/5 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className="h-10 w-10 rounded-full bg-gray-100 overflow-hidden">
                          {client.client_avatar_url ? (
                            <img
                              src={client.client_avatar_url}
                              alt={client.client_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center bg-primary/10 text-primary font-bold">
                              {client.client_name?.substring(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-sm">{client.client_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {t('s4.agency.earningsPage.idLabel', { id: client.client_profile_id })}
                          </p>
                        </div>
                      </div>
                      <div className="text-end">
                        <p className="font-bold text-primary">
                          {t('s4.agency.earningsPage.gemsAmount', {
                            gems: Number(client.client_agent_gems || 0).toLocaleString(locale),
                          })}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t('s4.agency.earningsPage.lastActive', {
                            date: client.last_earning_at
                              ? new Date(client.last_earning_at).toLocaleDateString(locale, {
                                  month: 'short',
                                  day: 'numeric',
                                })
                              : t('s4.agency.earningsPage.never'),
                          })}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="withdrawals" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('s4.agency.earningsPage.withdrawalRequestsTitle')}</CardTitle>
              <CardDescription>
                {t('s4.agency.earningsPage.withdrawalRequestsDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {withdrawalHistory.length === 0 ? (
                <div className="text-center py-10 text-gray-500">
                  {t('s4.agency.earningsPage.noWithdrawalHistory')}
                </div>
              ) : (
                <div className="space-y-3">
                  {withdrawalHistory.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-lg border bg-card gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className={cn("capitalize", getStatusColor(req.status))}>
                            {formatStatus(req.status)}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {new Date(req.created_at).toLocaleString(locale, {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                          {req.cycle_id && (
                            <Badge variant="secondary" className="text-[10px] h-5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
                              {t('s4.agency.earningsPage.cycleBadge', {
                                month: req.cycle_month
                                  ? new Date(req.cycle_month).toLocaleDateString(locale, {
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : t('s4.agency.earningsPage.cycleFallback'),
                              })}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-bold text-lg">
                            {t('s4.agency.earningsPage.gemsRequestedLabel', {
                              gems: Number(req.gems_requested || 0).toLocaleString(locale),
                            })}
                          </span>
                          <span className="text-sm text-gray-500 font-medium">
                            {t('s4.agency.earningsPage.approxUsd', {
                              usd: calculateUsdEstimate(req.gems_requested),
                            })}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                          <span>
                            {t('s4.agency.earningsPage.methodLabel')}{' '}
                            <span className="font-medium capitalize">
                              {formatMethod(req.payout_method)}
                            </span>
                          </span>
                          {req.status === 'paid' && req.payout_usd && (
                            <span className="text-green-600 font-medium">
                              {t('s4.agency.earningsPage.paidUsd', { usd: req.payout_usd })}
                            </span>
                          )}
                        </div>
                        {req.admin_note && (
                          <p className="text-xs text-gray-500 bg-gray-50 p-2 rounded mt-1 border">
                            <span className="font-semibold">{t('s4.agency.earningsPage.noteLabel')}</span>{' '}
                            {req.admin_note}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <WithdrawalRequestModal
        isOpen={isWithdrawModalOpen}
        onClose={() => {
          setIsWithdrawModalOpen(false);
          fetchData();
        }}
        availableGems={displayAvailableGems}
        onSuccess={() => {
          fetchData();
          refreshCycleStatus();
        }}
        isCycleWithdrawal={!!activeCycle}
      />
    </div>
  );
}

import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import useWithdrawalSubmission from '@/hooks/useWithdrawalSubmission';
import { supabase } from '@/lib/supabaseClient';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, AlertTriangle, CheckCircle2, Wallet, Users, Calendar, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import useWithdrawalPricing from '@/hooks/useWithdrawalPricing';
import { quoteUsd } from '@/lib/withdrawalPricing';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default function AgencyMonthlyWithdrawal() {
  const { user } = useAuth();
  return <MonthlyWithdrawalForm key={user?.id || 'signed-out'} />;
}

function MonthlyWithdrawalForm() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const dir = i18n.dir();

  const submitWithdrawal = useWithdrawalSubmission();
  const pricing = useWithdrawalPricing();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState(null);
  const [snapshotRows, setSnapshotRows] = useState([]);
  const [rechargeAgents, setRechargeAgents] = useState([]);

  const usedCycleGems = 0;
  const availableCycleGems = Number(pricing.quote?.withdrawable_gems || 0);
  useEffect(() => {
    setAmount(pricing.status === 'ready' ? String(pricing.quote.withdrawable_gems) : '');
  }, [pricing.quote, pricing.status]);

  const [amount, setAmount] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data: cycleData, error: cycleError } = await supabase
        .from('agency_withdrawal_cycles')
        .select('*')
        .eq('agency_user_id', user.id)
        .eq('status', 'open')
        .order('cycle_month', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (cycleError) throw cycleError;
      setCycle(cycleData);

      if (!cycleData) {
        setAmount('');
        setSnapshotRows([]);
        setRechargeAgents([]);
        return;
      }

      const { data: snapshotData, error: snapshotError } = await supabase
        .from('agency_earnings_snapshots')
        .select('snapshot_json')
        .eq('agency_user_id', user.id)
        .order('cycle_month', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (snapshotError) throw snapshotError;

      if (snapshotData && snapshotData.snapshot_json?.by_user) {
        const rawRows = snapshotData.snapshot_json.by_user;
        const userIds = rawRows.map(r => r.user_id).filter(Boolean);

        if (userIds.length > 0) {
          const { data: profiles, error: profilesError } = await supabase
            .from('v_user_profile_public')
            .select('id, name, profile_id, avatar_url')
            .in('id', userIds);

          if (!profilesError && profiles) {
            const profilesMap = new Map(profiles.map(p => [p.id, p]));
            const enriched = rawRows.map(row => ({
              ...row,
              profile: profilesMap.get(row.user_id) || null
            }));
            setSnapshotRows(enriched);
          } else {
            setSnapshotRows(rawRows);
          }
        } else {
          setSnapshotRows(rawRows);
        }
      } else {
        setSnapshotRows([]);
      }

      const { data: agentsData, error: agentsError } = await supabase.rpc('get_active_recharge_agents_for_user');
      if (!agentsError) setRechargeAgents(agentsData || []);
      else setRechargeAgents([]);

    } catch (err) {
      console.error('Error fetching withdrawal data:', err);
      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.errorTitle'),
        description: t('s4.agency.monthlyWithdrawal.toasts.loadDataError'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!cycle || pricing.status !== 'ready') return;

    const gemsAmount = parseInt(amount, 10);
    if (isNaN(gemsAmount) || gemsAmount <= 0) {
      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.invalidAmountTitle'),
        description: t('s4.agency.monthlyWithdrawal.toasts.invalidAmountDesc'),
        variant: 'destructive',
      });
      return;
    }

    if (gemsAmount !== availableCycleGems) {
      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.insufficientBalanceTitle'),
        description: t('s4.agency.monthlyWithdrawal.toasts.insufficientBalanceDesc'),
        variant: 'destructive',
      });
      return;
    }

    if (!selectedAgentId) {
      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.agentRequiredTitle'),
        description: t('s4.agency.monthlyWithdrawal.toasts.agentRequiredDesc'),
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const noteText = t('s4.agency.monthlyWithdrawal.defaultNote');
      const splits = [{
        payout_method: 'recharge_agent',
        gems: gemsAmount,
        recharge_agent_id: parseInt(selectedAgentId, 10),
        note: noteText,
      }];

      const result = await submitWithdrawal({
        p_splits: splits,
        p_note: noteText,
      });
      if (!result) return;
      const { data, error } = result;

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.submittedTitle'),
        description: t('s4.agency.monthlyWithdrawal.toasts.submittedDesc', { id: data.request_id }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      await pricing.refresh();
      if (!result.isCurrent()) return;
      await fetchData();
      if (!result.isCurrent()) return;
      setSelectedAgentId('');

    } catch (err) {
      console.error('Withdrawal error:', err);
      toast({
        title: t('s4.agency.monthlyWithdrawal.toasts.requestFailedTitle'),
        description: err.message || t('s4.agency.monthlyWithdrawal.toasts.unexpectedError'),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedAgent = useMemo(
    () => rechargeAgents.find(a => String(a.id) === String(selectedAgentId)),
    [rechargeAgents, selectedAgentId]
  );

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-gray-50" dir={dir}>
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
          <p className="text-gray-500">{t('s4.agency.monthlyWithdrawal.loading')}</p>
        </div>
      </div>
    );
  }

  if (!cycle) {
    return (
      <div className="min-h-screen bg-gray-50 p-4 md:p-8" dir={dir}>
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex items-center gap-2 mb-6">
            <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
              <ArrowLeft className="w-5 h-5 me-2 rtl:rotate-180" /> {t('s4.agency.monthlyWithdrawal.back')}
            </Button>
            <h1 className="text-2xl font-bold text-gray-900">
              {t('s4.agency.monthlyWithdrawal.title')}
            </h1>
          </div>

          <Card className="border-t-4 border-t-yellow-500 shadow-sm">
            <CardHeader className="text-center pb-2">
              <div className="mx-auto w-12 h-12 bg-yellow-100 rounded-full flex items-center justify-center mb-4">
                <AlertTriangle className="w-6 h-6 text-yellow-600" />
              </div>
              <CardTitle className="text-xl">
                {t('s4.agency.monthlyWithdrawal.noCycleTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-center text-gray-600">
              <p>{t('s4.agency.monthlyWithdrawal.noCycleDesc1')}</p>
              <p className="mt-2 text-sm text-gray-500">
                {t('s4.agency.monthlyWithdrawal.noCycleDesc2')}
              </p>
            </CardContent>
            <CardFooter className="justify-center pt-2 pb-6">
              <Button onClick={() => navigate('/agency-earnings')}>
                {t('s4.agency.monthlyWithdrawal.goToFamilyDashboard')}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    );
  }

  const formattedDate = new Date(cycle.cycle_month).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });

  const isAvailableZero = (availableCycleGems || 0) <= 0;
  const locked = Number(cycle.locked_gems) || 0;

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8" dir={dir}>
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(-1)}
                className="px-0 me-2"
                aria-label={t('s4.agency.monthlyWithdrawal.back')}
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
              </Button>
              <h1 className="text-3xl font-bold text-gray-900">
                {t('s4.agency.monthlyWithdrawal.title')}
              </h1>
            </div>
            <p className="text-gray-500 ms-9">{t('s4.agency.monthlyWithdrawal.subtitle')}</p>
          </div>

          <Badge variant="outline" className="w-fit px-4 py-1.5 bg-green-50 text-green-700 border-green-200 gap-2 text-sm">
            <CheckCircle2 className="w-4 h-4" />
            {t('s4.agency.monthlyWithdrawal.cycleOpenBadge', { date: formattedDate })}
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-500">
                {t('s4.agency.monthlyWithdrawal.financialMonth')}
              </CardTitle>
              <Calendar className="h-4 w-4 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-gray-900">{formattedDate}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-500">
                {t('s4.agency.monthlyWithdrawal.totalLockedEarnings')}
              </CardTitle>
              <Users className="h-4 w-4 text-gray-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-indigo-600">{locked.toLocaleString(locale)}</div>
              <p className="text-xs text-gray-500 mt-1">{t('s4.agency.monthlyWithdrawal.gemUnit')}</p>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-green-50 to-white border-green-100">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-green-700">
                {t('s4.agency.monthlyWithdrawal.availableToWithdraw')}
              </CardTitle>
              <Wallet className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <p role="status">
                {pricing.status === 'review_required'
                  ? t('s4.agency.monthlyWithdrawal.pricingReviewRequired')
                  : pricing.status === 'ready'
                    ? t('s4.agency.monthlyWithdrawal.pricingTierInfo', {
                        usd: quoteUsd(pricing.quote.usd_cents),
                        carryover: Number(pricing.quote.carried_gems || 0).toLocaleString(locale),
                      })
                    : t('s4.agency.monthlyWithdrawal.pricingUnavailable')}
              </p>
              <Button variant="outline" onClick={pricing.refresh}>
                {t('s4.agency.monthlyWithdrawal.refreshPrice')}
              </Button>
              <div className="text-2xl font-bold text-green-700">
                {(availableCycleGems || 0).toLocaleString(locale)}
              </div>
              <p className="text-xs text-green-600/80 mt-1">
                {t('s4.agency.monthlyWithdrawal.remainingInCycleUnit')}
              </p>
              {!!usedCycleGems && (
                <p className="text-[11px] text-gray-500 mt-2">
                  {t('s4.agency.monthlyWithdrawal.usedFromCycle', {
                    gems: usedCycleGems.toLocaleString(locale),
                  })}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 order-2 lg:order-1">
            <Card className="border-t-4 border-t-primary shadow-sm h-full">
              <CardHeader>
                <CardTitle>{t('s4.agency.monthlyWithdrawal.formTitle')}</CardTitle>
                <CardDescription>
                  {t('s4.agency.monthlyWithdrawal.formDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isAvailableZero && (
                  <div className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-md p-3 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {t('s4.agency.monthlyWithdrawal.zeroAvailableWarning')}
                  </div>
                )}

                <div className="space-y-2">
                  <Label>{t('s4.agency.monthlyWithdrawal.withdrawalMethod')}</Label>
                  <Select disabled defaultValue="recharge_agent">
                    <SelectTrigger className="bg-gray-50">
                      <SelectValue placeholder={t('s4.agency.monthlyWithdrawal.selectMethodPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="recharge_agent">
                        {t('s4.agency.monthlyWithdrawal.rechargeAgentMethod')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>{t('s4.agency.monthlyWithdrawal.rechargeAgentLabel')}</Label>
                  <Select
                    value={selectedAgentId}
                    onValueChange={setSelectedAgentId}
                    disabled={submitting || isAvailableZero}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t('s4.agency.monthlyWithdrawal.selectAgentPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      {rechargeAgents.length > 0 ? (
                        rechargeAgents.map(agent => (
                          <SelectItem key={agent.id} value={String(agent.id)}>
                            <div className="flex items-center gap-2">
                              <Avatar className="h-6 w-6 border border-gray-100">
                                <AvatarImage src={agent.avatar_url} />
                                <AvatarFallback className="bg-gray-100 text-gray-500 text-[10px]">
                                  {agent.name?.slice(0, 1) || 'A'}
                                </AvatarFallback>
                              </Avatar>
                              <span className="font-medium">{agent.name}</span>
                              {agent.country_code && (
                                <span className="text-xs text-gray-400">({agent.country_code})</span>
                              )}
                            </div>
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="none" disabled>
                          {t('s4.agency.monthlyWithdrawal.noAgentsAvailable')}
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>

                  {selectedAgent && (
                    <div className="mt-2 p-2 rounded-md bg-gray-50 border flex items-center gap-2">
                      <Avatar className="h-8 w-8 border border-gray-100">
                        <AvatarImage src={selectedAgent.avatar_url} />
                        <AvatarFallback className="bg-gray-100 text-gray-500">
                          {selectedAgent.name?.slice(0, 1) || 'A'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="text-sm">
                        <div className="font-semibold text-gray-900">{selectedAgent.name}</div>
                        {selectedAgent.country_code && (
                          <div className="text-xs text-gray-500">{selectedAgent.country_code}</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>{t('s4.agency.monthlyWithdrawal.amountGemsLabel')}</Label>
                  <div className="relative">
                    <Input
                      type="number"
                      placeholder="0"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      max={availableCycleGems || 0}
                      disabled={submitting || isAvailableZero}
                      className="pl-12 font-bold text-lg"
                    />
                    <div className="absolute left-3 top-2.5 text-sm text-gray-500 font-medium">
                      {t('s4.agency.monthlyWithdrawal.gemBadge')}
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 text-end">
                    {t('s4.agency.monthlyWithdrawal.maxAmount', {
                      max: (availableCycleGems || 0).toLocaleString(locale),
                    })}
                  </p>
                </div>
              </CardContent>

              <CardFooter>
                <Button
                  className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold h-11"
                  onClick={handleSubmit}
                  disabled={
                    submitting ||
                    isAvailableZero ||
                    !amount ||
                    pricing.status !== 'ready' ||
                    parseInt(amount, 10) !== availableCycleGems ||
                    !selectedAgentId
                  }
                >
                  {submitting ? (
                    <>
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                      {t('s4.agency.monthlyWithdrawal.submitting')}
                    </>
                  ) : (
                    t('s4.agency.monthlyWithdrawal.confirmWithdrawal')
                  )}
                </Button>
              </CardFooter>
            </Card>
          </div>

          <div className="lg:col-span-2 order-1 lg:order-2">
            <Card className="h-full border-none shadow-none bg-transparent">
              <div className="flex items-center justify-between mb-4 px-1">
                <h2 className="text-xl font-bold text-gray-800">
                  {t('s4.agency.monthlyWithdrawal.earningsDetails')}
                </h2>
                <span className="text-sm text-gray-500 bg-white px-3 py-1 rounded-full border">
                  {t('s4.agency.monthlyWithdrawal.clientsCount', {
                    count: snapshotRows.length.toLocaleString(locale),
                  })}
                </span>
              </div>

              <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
                <Table>
                  <TableHeader className="bg-gray-50">
                    <TableRow>
                      <TableHead className="text-start">
                        {t('s4.agency.monthlyWithdrawal.tableClient')}
                      </TableHead>
                      <TableHead className="text-center">
                        {t('s4.agency.monthlyWithdrawal.tableId')}
                      </TableHead>
                      <TableHead className="text-end">
                        {t('s4.agency.monthlyWithdrawal.tableLockedEarnings')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshotRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="h-32 text-center text-gray-500">
                          {t('s4.agency.monthlyWithdrawal.noDataForMonth')}
                        </TableCell>
                      </TableRow>
                    ) : (
                      snapshotRows.map((row, index) => (
                        <TableRow key={index} className="hover:bg-gray-50/50">
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-9 w-9 border border-gray-100">
                                <AvatarImage src={row.profile?.avatar_url} />
                                <AvatarFallback className="bg-gray-100 text-gray-400">
                                  {row.profile?.name?.charAt(0) || 'U'}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-sm text-gray-900">
                                {row.profile?.name || t('s4.agency.monthlyWithdrawal.unknownUser')}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-center text-gray-500 font-mono text-xs">
                            {row.profile?.profile_id || row.user_id?.slice(0, 8)}
                          </TableCell>
                          <TableCell className="text-end font-bold text-gray-700 dir-ltr">
                            {row.locked_gems?.toLocaleString(locale)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

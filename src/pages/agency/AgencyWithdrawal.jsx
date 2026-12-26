import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, DollarSign, Wallet } from 'lucide-react';
import WithdrawalRequestModal from '@/components/modals/WithdrawalRequestModal';
import { useWithdrawalCycleStatus, WithdrawalWindowNotice } from '@/hooks/useWithdrawalCycleStatus';

export default function AgencyWithdrawal() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { user } = useAuth();
  const { toast } = useToast();
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { cycleStatus, refresh: refreshCycleStatus } = useWithdrawalCycleStatus();
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [requests, setRequests] = useState([]);

  const fetchWalletAndRequests = useCallback(async () => {
    try {
      setLoading(true);
      if (!user?.id) return;

      const { data: walletData, error: walletError } = await supabase
        .from('wallets')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (walletError && walletError.code !== 'PGRST116') throw walletError;
      setWallet(walletData);

      const { data: reqData, error: reqError } = await supabase
        .from('gem_withdrawal_requests')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (reqError) throw reqError;
      setRequests(reqData || []);

    } catch (err) {
      console.error('Error fetching data:', err);
      toast({
        title: t('s4.agency.withdrawalPage.toasts.errorTitle'),
        description: t('s4.agency.withdrawalPage.toasts.loadError'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [user?.id, toast, t]);

  useEffect(() => {
    fetchWalletAndRequests();
  }, [fetchWalletAndRequests]);

  const handleWithdrawClick = () => {
    if (!cycleStatus.can_submit_now) {
      toast({
        title: isAr
          ? 'طلب السحب غير متاح حالياً'
          : 'Withdrawal unavailable right now',
        description: isAr
          ? 'تُتاح طلبات سحب الأرباح من يوم 1 إلى يوم 7 من كل شهر (طلب سحب واحد لكل مستخدم) عند فتح الدورة من الإدارة.'
          : 'Withdrawal requests open from day 1 to day 7 each month (1 per user) when opened by Administration.',
        variant: 'destructive',
      });
      return;
    }
    if (!wallet || (wallet.gems || 0) <= 0) {
      toast({
        title: t('s4.agency.withdrawalPage.toasts.insufficientTitle'),
        description: t('s4.agency.withdrawalPage.toasts.insufficientDesc'),
        variant: 'destructive',
      });
      return;
    }
    setIsModalOpen(true);
  };

  const handleSuccess = () => {
    fetchWalletAndRequests();
    refreshCycleStatus();
    setIsModalOpen(false);
  };

  const formatMethod = (method) => {
    if (!method) return t('s4.agency.withdrawalPage.mixedManual');
    return t(`s4.agency.withdrawalPage.methods.${method}`, {
      defaultValue: method.replace('_', ' '),
    });
  };

  const formatStatus = (status) => {
    if (!status) return '';
    return t(`s4.agency.withdrawalPage.statuses.${status}`, {
      defaultValue: status.replace('_', ' '),
    });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
      </div>
    );
  }

  const availableGems = wallet?.gems || 0;

  return (
    <div dir={i18n.dir()} className="container mx-auto max-w-5xl py-8 px-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            {t('s4.agency.withdrawalPage.title')}
          </h1>
          <p className="text-gray-500 mt-1">
            {t('s4.agency.withdrawalPage.subtitle')}
          </p>
        </div>
        <Button
          onClick={handleWithdrawClick}
          disabled={!cycleStatus.can_submit_now}
          className="bg-purple-600 hover:bg-purple-700 disabled:opacity-60"
        >
          <DollarSign className="w-4 h-4 me-2" />
          {t('s4.agency.withdrawalPage.requestWithdrawal')}
        </Button>
      </div>

      <WithdrawalWindowNotice cycleStatus={cycleStatus} isAr={isAr} className="mb-6" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">
              {t('s4.agency.withdrawalPage.availableBalance')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-gray-900">
                {availableGems.toLocaleString(locale)}
              </span>
              <span className="text-sm font-medium text-purple-600">
                {t('s4.agency.withdrawalPage.gemsLabel')}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {t('s4.agency.withdrawalPage.readyToWithdraw')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">
              {t('s4.agency.withdrawalPage.pendingRequests')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-gray-900">
              {requests.filter(r => r.status === 'pending').length.toLocaleString(locale)}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {t('s4.agency.withdrawalPage.awaitingApproval')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">
              {t('s4.agency.withdrawalPage.totalWithdrawn')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-gray-900">
              {requests
                .filter(r => r.status === 'paid')
                .reduce((sum, r) => sum + r.gems_requested, 0)
                .toLocaleString(locale)}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {t('s4.agency.withdrawalPage.lifetimeGemsPaid')}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('s4.agency.withdrawalPage.requestHistory')}</CardTitle>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Wallet className="w-12 h-12 mx-auto mb-4 opacity-20" />
              <p>{t('s4.agency.withdrawalPage.noRequestsFound')}</p>
            </div>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm text-start text-gray-500">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                  <tr>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.id')}</th>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.date')}</th>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.amount')}</th>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.method')}</th>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.status')}</th>
                    <th className="px-6 py-3">{t('s4.agency.withdrawalPage.table.note')}</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => (
                    <tr key={req.id} className="bg-white border-b hover:bg-gray-50">
                      <td className="px-6 py-4 font-medium text-gray-900">#{req.id}</td>
                      <td className="px-6 py-4">{new Date(req.created_at).toLocaleDateString(locale)}</td>
                      <td className="px-6 py-4 font-bold">
                        {t('s4.agency.withdrawalPage.amountGems', {
                          gems: Number(req.gems_requested || 0).toLocaleString(locale),
                        })}
                      </td>
                      <td className="px-6 py-4 capitalize">{formatMethod(req.payout_method)}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-semibold ${
                            req.status === 'paid'
                              ? 'bg-green-100 text-green-800'
                              : req.status === 'rejected'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-yellow-100 text-yellow-800'
                          }`}
                        >
                          {formatStatus(req.status)}
                        </span>
                      </td>
                      <td className="px-6 py-4 truncate max-w-[200px]" title={req.admin_note}>
                        {req.admin_note || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <WithdrawalRequestModal
        isOpen={isModalOpen}
        onClose={setIsModalOpen}
        availableGems={availableGems}
        onSuccess={handleSuccess}
      />
    </div>
  );
}

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Coins, Search, CheckCircle2, AlertCircle, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import AdminWalletLedgerTab from '@/components/admin/AdminWalletLedgerTab';

const TABS = [
  {
    key: 'user',
    labelAr: '👤 محفظة مستخدم',
    labelEn: '👤 User Wallet',
    descAr: 'إضافة أو خصم عملات من محفظة مستخدم عادي',
    descEn: 'Add or deduct coins from a regular user wallet',
  },
  {
    key: 'agent',
    labelAr: '🔄 رصيد وكيل الشحن',
    labelEn: '🔄 Recharge Agent Balance',
    descAr: 'إضافة أو خصم عملات من رصيد مخزون وكيل الشحن',
    descEn: 'Add or deduct coins from a recharge agent inventory balance',
  },
  {
    key: 'ledger',
    labelAr: '📊 سجل المحافظ التفصيلي',
    labelEn: '📊 Detailed Wallet Ledger',
    descAr: 'الاطلاع على السجل المفصل لمحفظة وكيل الشحن أو محفظة عملات المستخدم أو محفظة الجواهر',
    descEn: 'Inspect detailed movement history for Recharge Agent, User Coins, and User Gems wallets',
  },
];

export default function AdminCoins() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('user');
  const [ledgerProfileId, setLedgerProfileId] = useState(null);
  const [profileId, setProfileId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [operation, setOperation] = useState('add'); // 'add' | 'deduct'
  const [submitting, setSubmitting] = useState(false);

  // Profile preview
  const [preview, setPreview] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const handleSearch = async (overridePid = null) => {
    const cleanPid = String(overridePid ?? profileId).trim();
    if (!cleanPid) return;
    setSearching(true);
    setPreview(null);
    setSearchError('');
    try {
      const { data, error } = await supabase.rpc('admin_get_wallet_info', {
        p_profile_id: Number(cleanPid),
      });

      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);

      setPreview(data);
    } catch (e) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  const handleOpenLedgerForCurrent = () => {
    const pid = String(profileId || '').trim();
    if (!pid) return;
    setLedgerProfileId(pid);
    setActiveTab('ledger');
  };

  const handleSubmit = async () => {
    if (!preview) {
      toast({
        title: isAr ? 'ابحث عن مستخدم أولاً' : 'Search for a user first',
        variant: 'destructive',
      });
      return;
    }
    if (!amount || Number(amount) <= 0) {
      toast({
        title: isAr ? 'أدخل مبلغاً صحيحاً' : 'Enter a valid amount',
        variant: 'destructive',
      });
      return;
    }

    const action = operation === 'add' ? (isAr ? 'إضافة' : 'Add') : (isAr ? 'خصم' : 'Deduct');
    const targetName = preview.agent_name || preview.name || (isAr ? 'هذا المستخدم' : 'this user');
    const confirmMsg = isAr
      ? `${action} ${Number(amount).toLocaleString('en-US')} عملة ${operation === 'add' ? 'إلى' : 'من'} ${targetName}؟`
      : `${action} ${Number(amount).toLocaleString('en-US')} coins ${operation === 'add' ? 'to' : 'from'} ${targetName}?`;

    if (!window.confirm(confirmMsg)) return;

    setSubmitting(true);
    try {
      let data, error;

      if (activeTab === 'user') {
        ({ data, error } = await supabase.rpc('admin_add_coins_to_user', {
          p_profile_id: Number(profileId.trim()),
          p_amount: Math.abs(Number(amount)) * (operation === 'deduct' ? -1 : 1),
          p_reason: reason.trim() || null,
        }));
      } else {
        if (operation === 'deduct') {
          ({ data, error } = await supabase.rpc('admin_deduct_coins_from_recharge_agent', {
            p_profile_id: Number(profileId.trim()),
            p_amount: Number(amount),
            p_reason: reason.trim() || null,
          }));
        } else {
          ({ data, error } = await supabase.rpc('admin_add_coins_to_recharge_agent', {
            p_profile_id: Number(profileId.trim()),
            p_amount: Number(amount),
            p_reason: reason.trim() || null,
          }));
        }
      }

      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);

      toast({
        title: isAr
          ? `✅ تم ${operation === 'add' ? 'إضافة' : 'خصم'} ${Number(amount).toLocaleString('en-US')} عملة بنجاح!`
          : `✅ ${Number(amount).toLocaleString('en-US')} coins ${operation === 'add' ? 'added to' : 'deducted from'} ${targetName}!`,
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      setAmount('');
      setReason('');
      setPreview(null);
      setProfileId('');
    } catch (e) {
      toast({ title: isAr ? 'خطأ' : 'Error', description: e.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const activeTabMeta = TABS.find((t) => t.key === activeTab);

  return (
    <div dir={i18n.dir()} className={cn('space-y-6', activeTab === 'ledger' ? 'max-w-5xl' : 'max-w-2xl')}>
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">
          {isAr ? 'إدارة العملات والمحافظ' : 'Coins Management'}
        </h1>
        <p className="text-muted-foreground mt-1">
          {isAr
            ? 'إضافة أو خصم العملات ومراجعة السجل التفصيلي لمحافظ المستخدمين ووكلاء الشحن'
            : 'Manually manage coins and inspect detailed User & Recharge Agent wallet ledgers'}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {TABS.map((tab) => (
          <Button
            key={tab.key}
            variant={activeTab === tab.key ? 'default' : 'ghost'}
            size="sm"
            onClick={() => {
              setActiveTab(tab.key);
              if (tab.key !== 'ledger') {
                setPreview(null);
                setProfileId('');
                setAmount('');
                setReason('');
                setSearchError('');
              }
            }}
          >
            {isAr ? tab.labelAr : tab.labelEn}
          </Button>
        ))}
      </div>

      <p className="text-sm text-gray-500">
        {isAr ? activeTabMeta?.descAr : activeTabMeta?.descEn}
      </p>

      {activeTab === 'ledger' ? (
        <AdminWalletLedgerTab initialProfileId={ledgerProfileId} />
      ) : (
        <div className="bg-white rounded-2xl border shadow-sm p-6 space-y-5">
          {/* Profile Name / #ID Search */}
          <div className="space-y-3">
            <AdminUserLookupField
              label={
                activeTab === 'user'
                  ? isAr
                    ? 'ابحث عن المستخدم بالاسم أو #ID'
                    : 'Find User by Name or #ID'
                  : isAr
                    ? 'ابحث عن وكيل الشحن بالاسم أو #ID'
                    : 'Find Recharge Agent by Name or #ID'
              }
              valueUser={null}
              showWallet
              disabled={submitting}
              onSelect={(u) => {
                if (u?.profile_id) {
                  const pid = String(u.profile_id);
                  setProfileId(pid);
                  handleSearch(pid);
                }
              }}
            />
            <div className="space-y-1.5">
              <Label>
                {activeTab === 'user'
                  ? isAr
                    ? 'أو أدخل معرّف المستخدم #ID مباشرة'
                    : 'Or Enter Profile #ID Directly'
                  : isAr
                    ? 'أو أدخل معرّف وكيل الشحن #ID مباشرة'
                    : 'Or Enter Recharge Agent Profile #ID'}
              </Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="e.g. 200150"
                  value={profileId}
                  onChange={(e) => {
                    setProfileId(e.target.value);
                    setPreview(null);
                    setSearchError('');
                  }}
                  disabled={submitting}
                />
                <Button
                  variant="outline"
                  onClick={() => handleSearch()}
                  disabled={searching || !profileId.trim()}
                >
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            {searchError && (
              <p className="text-sm text-red-500 flex items-center gap-1">
                <AlertCircle className="w-4 h-4" /> {searchError}
              </p>
            )}
          </div>

          {/* Preview */}
          {preview && (
            <div className="flex flex-wrap items-center gap-4 p-4 bg-indigo-50 border border-indigo-100 rounded-xl">
              <div className="flex-1 min-w-[200px]">
                <p className="font-bold text-gray-900">{preview.agent_name || preview.name || 'User'}</p>
                <p className="text-xs text-gray-500" dir="ltr">
                  #{profileId}
                  {preview.agent_country && ` • ${preview.agent_country}`}
                </p>
                <div className="flex gap-3 mt-1 flex-wrap" dir="ltr">
                  {activeTab === 'user' ? (
                    <>
                      <span className="text-xs text-amber-600 font-semibold">
                        🪙 {Number(preview.coins || 0).toLocaleString('en-US')} coins
                      </span>
                      <span className="text-xs text-emerald-600 font-semibold">
                        💎 {Number(preview.gems || 0).toLocaleString('en-US')} gems
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-amber-600 font-semibold">
                      🪙 {Number(preview.agent_balance || 0).toLocaleString('en-US')} recharge balance
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-100 gap-1.5"
                  onClick={handleOpenLedgerForCurrent}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  {isAr ? 'عرض السجل التفصيلي' : 'View Ledger'}
                </Button>
                <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
              </div>
            </div>
          )}

          {/* Operation */}
          <div className="space-y-2">
            <Label>{isAr ? 'نوع العملية' : 'Operation'}</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOperation('add')}
                className={cn(
                  'px-4 py-2 rounded-lg border text-sm font-medium transition',
                  operation === 'add'
                    ? 'bg-green-600 text-white border-green-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                )}
              >
                {isAr ? '➕ إضافة عملات' : '➕ Add Coins'}
              </button>
              <button
                type="button"
                onClick={() => setOperation('deduct')}
                className={cn(
                  'px-4 py-2 rounded-lg border text-sm font-medium transition',
                  operation === 'deduct'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                )}
              >
                {isAr ? '➖ خصم عملات' : '➖ Deduct Coins'}
              </button>
            </div>
          </div>

          {/* Amount */}
          <div className="space-y-2">
            <Label>{isAr ? 'الكمية (عملات)' : 'Amount (Coins)'}</Label>
            <Input
              type="number"
              placeholder="e.g. 1000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={submitting}
              min="1"
            />
            {amount && Number(amount) > 0 && (
              <p className="text-xs text-gray-500" dir="ltr">
                ≈ ${(Number(amount) * 0.001).toFixed(2)} USD ({isAr ? '1,000 عملة = 1$' : '1,000 Coins = $1'})
              </p>
            )}
          </div>

          {/* Reason */}
          <div className="space-y-2">
            <Label>
              {isAr ? 'السبب' : 'Reason'}{' '}
              <span className="text-gray-400 text-xs">{isAr ? '(اختياري)' : '(Optional)'}</span>
            </Label>
            <Textarea
              placeholder={isAr ? 'مثال: مكافأة مسابقة، تعويض...' : 'e.g. Competition reward, compensation...'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={submitting}
              className="min-h-[80px]"
            />
          </div>

          {/* Submit */}
          <Button
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white h-12"
            disabled={submitting || !preview || !amount || Number(amount) <= 0}
            onClick={handleSubmit}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 me-2 animate-spin" />
                {isAr ? 'جارٍ التنفيذ...' : 'Processing...'}
              </>
            ) : (
              <>
                <Coins className="w-4 h-4 me-2" />
                {operation === 'add' ? (isAr ? '➕ إضافة' : '➕ Add') : (isAr ? '➖ خصم' : '➖ Deduct')}{' '}
                {amount ? Number(amount).toLocaleString('en-US') : '0'} {isAr ? 'عملة' : 'Coins'}
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

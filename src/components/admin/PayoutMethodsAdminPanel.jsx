import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  Landmark,
  Loader2,
  Power,
  RefreshCw,
  Save,
  Smartphone,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import {
  adminUpdatePayoutMethodConfig,
  fetchPayoutMethodsConfig,
} from '@/lib/payoutMethodsService';

const METHOD_ICONS = {
  recharge_agent: UserCheck,
  paypal: Wallet,
  local_wallet: Smartphone,
  bank_transfer: Landmark,
  crypto: Globe2,
};

export default function PayoutMethodsAdminPanel() {
  const { i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [methods, setMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState('');

  const loadMethods = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchPayoutMethodsConfig(true);
      setMethods(list);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل وسائل السحب' : 'Failed to load payout methods',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, toast]);

  useEffect(() => {
    void loadMethods();
  }, [loadMethods]);

  const updateLocalField = (methodCode, field, val) => {
    setMethods((prev) =>
      prev.map((m) => (m.method_code === methodCode ? { ...m, [field]: val } : m))
    );
  };

  const handleToggleVisibility = async (method) => {
    const nextVisible = !Boolean(method.is_visible);
    setBusyCode(`vis:${method.method_code}`);
    try {
      await adminUpdatePayoutMethodConfig(method.method_code, {
        is_visible: nextVisible,
        is_enabled: nextVisible ? true : method.is_enabled,
      });
      setMethods((prev) =>
        prev.map((m) =>
          m.method_code === method.method_code
            ? { ...m, is_visible: nextVisible, is_enabled: nextVisible ? true : m.is_enabled }
            : m
        )
      );
      toast({
        title: nextVisible
          ? isAr ? `تم إظهار وسيلة السحب (${method.title_ar})` : `Shown (${method.title_en})`
          : isAr ? `تم إخفاء وسيلة السحب (${method.title_ar}) عن المستخدمين` : `Hidden (${method.title_en})`,
      });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyCode('');
    }
  };

  const handleToggleSubProvider = async (method, subCode) => {
    const subs = Array.isArray(method.sub_providers) ? method.sub_providers : [];
    const nextSubs = subs.map((sp) =>
      sp.code === subCode ? { ...sp, is_visible: sp.is_visible === false } : sp
    );
    setBusyCode(`sub:${subCode}`);
    try {
      await adminUpdatePayoutMethodConfig(method.method_code, { sub_providers: nextSubs });
      setMethods((prev) =>
        prev.map((m) =>
          m.method_code === method.method_code ? { ...m, sub_providers: nextSubs } : m
        )
      );
      toast({
        title: isAr ? 'تم تحديث حالة المحفظة المحلية' : 'Updated local wallet visibility',
      });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyCode('');
    }
  };

  const handleSaveMethodDetails = async (method) => {
    setBusyCode(`save:${method.method_code}`);
    try {
      await adminUpdatePayoutMethodConfig(method.method_code, {
        min_usd: Number(method.min_usd || 100),
        max_usd: Number(method.max_usd || 10000),
        fee_percent: Number(method.fee_percent || 0),
        fee_fixed_usd: Number(method.fee_fixed_usd || 0),
        processing_eta_ar: method.processing_eta_ar,
        processing_eta_en: method.processing_eta_en,
        is_enabled: Boolean(method.is_enabled),
      });
      toast({
        title: isAr ? `تم حفظ إعدادات (${method.title_ar})` : `Saved ${method.title_en}`,
      });
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setBusyCode('');
    }
  };

  return (
    <Card dir={isAr ? 'rtl' : 'ltr'} className="border-t-4 border-t-emerald-500 shadow-sm dark:bg-slate-900 dark:border-slate-800">
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {isAr ? 'إدارة وسائل سحب الأرباح (إظهار / إخفاء فوري)' : 'Payout Methods Management (Show / Hide Controls)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAr
                ? 'تحكم بظهور أو إخفاء أي وسيلة سحب أو محفظة محلية فورياً أمام الوكالات والمستخدمين عند الطوارئ أو الصيانة.'
                : 'Show or hide any global or local withdrawal method instantly during maintenance or emergencies.'}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={loadMethods} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${loading ? 'animate-spin' : ''}`} />
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
          </div>
        ) : (
          <div className="space-y-4">
            {methods.map((method) => {
              const Icon = METHOD_ICONS[method.method_code] || Wallet;
              const visible = Boolean(method.is_visible);
              const subs = Array.isArray(method.sub_providers) ? method.sub_providers : [];

              return (
                <div
                  key={method.method_code}
                  className={`rounded-2xl border p-4 space-y-3 transition ${
                    visible
                      ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60'
                      : 'border-rose-200 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/20'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          visible
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                            {isAr ? method.title_ar : method.title_en}
                          </h3>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              visible
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                            }`}
                          >
                            {visible ? <CheckCircle2 className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            {visible
                              ? isAr ? 'ظاهر في السحب' : 'Visible'
                              : isAr ? 'مخفي عن المستخدمين' : 'Hidden'}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {method.execution_mode === 'direct_api'
                              ? isAr ? 'ربط مباشر API' : 'Direct API'
                              : method.execution_mode === 'agent'
                                ? isAr ? 'عبر وكيل شحن' : 'Agent'
                                : isAr ? 'تنفيذ يدوي موثق' : 'Manual Payout'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {isAr ? method.subtitle_ar : method.subtitle_en}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyCode === `vis:${method.method_code}`}
                        onClick={() => handleToggleVisibility(method)}
                        className={`gap-1.5 font-bold ${
                          visible
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {busyCode === `vis:${method.method_code}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : visible ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        {visible
                          ? isAr ? 'إخفاء الوسيلة' : 'Hide Method'
                          : isAr ? 'إظهار الوسيلة' : 'Show Method'}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyCode === `save:${method.method_code}`}
                        onClick={() => handleSaveMethodDetails(method)}
                        className="gap-1.5"
                      >
                        {busyCode === `save:${method.method_code}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {isAr ? 'حفظ' : 'Save'}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                    <div>
                      <Label className="text-[11px] text-slate-500">{isAr ? 'الحد الأدنى ($)' : 'Min ($)'}</Label>
                      <Input
                        type="number"
                        value={method.min_usd}
                        onChange={(e) => updateLocalField(method.method_code, 'min_usd', e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">{isAr ? 'الحد الأقصى ($)' : 'Max ($)'}</Label>
                      <Input
                        type="number"
                        value={method.max_usd}
                        onChange={(e) => updateLocalField(method.method_code, 'max_usd', e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">{isAr ? 'رسوم (%)' : 'Fee (%)'}</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={method.fee_percent}
                        onChange={(e) => updateLocalField(method.method_code, 'fee_percent', e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">{isAr ? 'رسوم ثابتة ($)' : 'Fixed ($)'}</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={method.fee_fixed_usd}
                        onChange={(e) => updateLocalField(method.method_code, 'fee_fixed_usd', e.target.value)}
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">{isAr ? 'مدة التحويل' : 'ETA'}</Label>
                      <Input
                        value={isAr ? method.processing_eta_ar || '' : method.processing_eta_en || ''}
                        onChange={(e) =>
                          updateLocalField(
                            method.method_code,
                            isAr ? 'processing_eta_ar' : 'processing_eta_en',
                            e.target.value
                          )
                        }
                        className="h-8 text-xs mt-1"
                      />
                    </div>
                  </div>

                  {subs.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        {isAr ? 'إظهار / إخفاء المحافظ المحلية المدعومة:' : 'Local Providers Visibility:'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {subs.map((sp) => {
                          const spVisible = sp.is_visible !== false;
                          return (
                            <button
                              key={sp.code}
                              type="button"
                              disabled={busyCode === `sub:${sp.code}`}
                              onClick={() => handleToggleSubProvider(method, sp.code)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                spVisible
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 line-through hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                              }`}
                            >
                              <Power className="h-3 w-3 shrink-0" />
                              <span>{sp.country}: {isAr ? sp.name_ar : sp.name_en}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

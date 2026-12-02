import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crown, Loader2, RefreshCw, Save } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { adminUpdateCrushEconomy } from '@/lib/crushApi';

const DEFAULT_ECON = {
  sub_1m_coins: 30000,
  sub_3m_coins: 75000,
  sub_6m_coins: 135000,
  sub_12m_coins: 240000,
  rewind_coins: 150,
  super_like_coins: 300,
  boost_coins: 1200,
  welcome_free_super_likes: 1,
  welcome_free_rewinds: 2,
};

export default function AdminCrushEconomyPanel() {
  const { i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(DEFAULT_ECON);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('phase6_platform_config')
        .select('config')
        .eq('id', 1)
        .maybeSingle();
      if (error) throw error;
      const ce = data?.config?.crush_economy || {};
      setForm({
        sub_1m_coins: Number(ce.sub_1m_coins ?? 30000),
        sub_3m_coins: Number(ce.sub_3m_coins ?? 75000),
        sub_6m_coins: Number(ce.sub_6m_coins ?? 135000),
        sub_12m_coins: Number(ce.sub_12m_coins ?? 240000),
        rewind_coins: Number(ce.rewind_coins ?? 150),
        super_like_coins: Number(ce.super_like_coins ?? 300),
        boost_coins: Number(ce.boost_coins ?? 1200),
        welcome_free_super_likes: Number(ce.welcome_free_super_likes ?? 1),
        welcome_free_rewinds: Number(ce.welcome_free_rewinds ?? 2),
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل إعدادات نبض فامو' : 'Failed to load Crush settings',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, toast]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminUpdateCrushEconomy({
        sub_1m_coins: Math.max(1000, Math.trunc(Number(form.sub_1m_coins) || 30000)),
        sub_3m_coins: Math.max(1000, Math.trunc(Number(form.sub_3m_coins) || 75000)),
        sub_6m_coins: Math.max(1000, Math.trunc(Number(form.sub_6m_coins) || 135000)),
        sub_12m_coins: Math.max(1000, Math.trunc(Number(form.sub_12m_coins) || 240000)),
        rewind_coins: Math.max(1, Math.trunc(Number(form.rewind_coins) || 150)),
        super_like_coins: Math.max(1, Math.trunc(Number(form.super_like_coins) || 300)),
        boost_coins: Math.max(1, Math.trunc(Number(form.boost_coins) || 1200)),
        welcome_free_super_likes: Math.max(0, Math.trunc(Number(form.welcome_free_super_likes) || 0)),
        welcome_free_rewinds: Math.max(0, Math.trunc(Number(form.welcome_free_rewinds) || 0)),
      });
      if (res?.crush_economy) {
        setForm((prev) => ({ ...prev, ...res.crush_economy }));
      }
      toast({
        title: isAr ? 'تم حفظ أسعار واقتصاد نبض فامو بنجاح' : 'Famo Crush economy saved',
      });
    } catch (err) {
      toast({
        title: isAr ? 'فشل الحفظ' : 'Save failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    { key: 'sub_1m_coins', labelAr: 'اشتراك شهر (عملة)', labelEn: '1 Month Plan (Coins)' },
    { key: 'sub_3m_coins', labelAr: 'اشتراك 3 أشهر (عملة)', labelEn: '3 Months Plan (Coins)' },
    { key: 'sub_6m_coins', labelAr: 'اشتراك 6 أشهر (عملة)', labelEn: '6 Months Plan (Coins)' },
    { key: 'sub_12m_coins', labelAr: 'اشتراك 12 شهر (عملة)', labelEn: '12 Months Plan (Coins)' },
    { key: 'rewind_coins', labelAr: 'سعر تراجع التخطي (Rewind)', labelEn: 'Rewind Cost (Coins)' },
    { key: 'super_like_coins', labelAr: 'سعر سوبر لايك (Super Like)', labelEn: 'Super Like Cost (Coins)' },
    { key: 'boost_coins', labelAr: 'سعر تعزيز الظهور 24س (Boost)', labelEn: '24h Strip Boost (Coins)' },
    { key: 'welcome_free_super_likes', labelAr: 'سوبر لايك مجاني ترحيبي', labelEn: 'Welcome Free Super Likes' },
    { key: 'welcome_free_rewinds', labelAr: 'تراجع مجاني ترحيبي', labelEn: 'Welcome Free Rewinds' },
  ];

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      className="bg-white border border-rose-200 rounded-2xl p-5 shadow-sm space-y-4 dark:bg-slate-900 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
              {isAr ? 'إعدادات اقتصاد واشتراكات نبض فامو (FAMO-000008)' : 'Famo Crush Economy & Subscriptions Settings'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'التصفح والإعجاب مجاني؛ قراءة وإرسال الرسائل بالاشتراك (1/3/6/12 شهر)، بالإضافة لأسعار المزايا المدفوعة.'
                : 'Browsing & likes are free; messaging requires 1/3/6/12m subscription. Manage add-on & trial prices below.'}
            </p>
          </div>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={loadConfig} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${loading ? 'animate-spin' : ''}`} />
          {isAr ? 'تحديث' : 'Refresh'}
        </Button>
      </div>

      {loading ? (
        <div className="py-8 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {fields.map((f) => (
              <div key={f.key} className="space-y-1">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? f.labelAr : f.labelEn}
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={form[f.key]}
                  onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className="bg-slate-50 dark:bg-slate-950 dark:border-slate-700"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={saving}
              className="gap-1.5 bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isAr ? 'حفظ أسعار نبض فامو' : 'Save Crush Prices'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

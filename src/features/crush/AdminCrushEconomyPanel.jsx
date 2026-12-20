import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crown, Loader2, Plus, RefreshCw, Save, Search, ShieldAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import {
  adminAddDatingBannedWords,
  adminDeleteDatingBannedWord,
  adminListDatingBannedWords,
  adminUpdateCrushEconomy,
} from '@/lib/crushApi';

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
  const [bannedWords, setBannedWords] = useState([]);
  const [bannedSearch, setBannedSearch] = useState('');
  const [newBannedInput, setNewBannedInput] = useState('');
  const [newBannedCategory, setNewBannedCategory] = useState('general');
  const [busyBanned, setBusyBanned] = useState(false);

  const loadBannedWords = useCallback(async () => {
    try {
      const list = await adminListDatingBannedWords();
      setBannedWords(list);
    } catch {
      /* ignore silent load */
    }
  }, []);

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
    void loadBannedWords();
  }, [loadConfig, loadBannedWords]);

  const handleAddBannedWords = async () => {
    const raw = newBannedInput.trim();
    if (!raw || busyBanned) return;
    setBusyBanned(true);
    try {
      const res = await adminAddDatingBannedWords(raw, newBannedCategory);
      if (Array.isArray(res?.words)) setBannedWords(res.words);
      setNewBannedInput('');
      toast({
        title: isAr ? 'تمت إضافة الكلمات المحظورة' : 'Banned words added',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الإضافة' : 'Failed to add words',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyBanned(false);
    }
  };

  const handleDeleteBannedWord = async (id) => {
    if (!id || busyBanned) return;
    setBusyBanned(true);
    try {
      const res = await adminDeleteDatingBannedWord(id);
      if (Array.isArray(res?.words)) setBannedWords(res.words);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الحذف' : 'Failed to delete word',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyBanned(false);
    }
  };

  const filteredBannedWords = useMemo(() => {
    const q = bannedSearch.trim().toLowerCase();
    if (!q) return bannedWords;
    return bannedWords.filter((w) => String(w.word || '').toLowerCase().includes(q));
  }, [bannedWords, bannedSearch]);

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

      {/* Banned Words Management (FAMO-000038 — applies to ALL users) */}
      <div
        data-testid="admin-crush-banned-words-panel"
        className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {isAr
                  ? `قائمة الكلمات المحظورة (${bannedWords.length})`
                  : `Banned Words Filter (${bannedWords.length})`}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'تُطبق على جميع مستخدمي نبض فامو (مجاني ومشترك)، بينما منع الأرقام والروابط يُطبق تلقائياً على الرسائل المجانية.'
                  : 'Enforced for all Crush users (free & subscribed). Phone/link blocking applies automatically to free messages.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <Input
            className="sm:col-span-6 bg-slate-50 dark:bg-slate-950"
            value={newBannedInput}
            onChange={(e) => setNewBannedInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddBannedWords();
              }
            }}
            placeholder={
              isAr
                ? 'أضف كلمة أو عدة كلمات مفصولة بفاصلة...'
                : 'Add word(s) separated by comma...'
            }
          />
          <select
            value={newBannedCategory}
            onChange={(e) => setNewBannedCategory(e.target.value)}
            className="sm:col-span-3 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="general">{isAr ? 'عام' : 'General'}</option>
            <option value="harassment">{isAr ? 'إساءة / تحرش' : 'Harassment'}</option>
            <option value="explicit">{isAr ? 'محتوى غير لائق' : 'Explicit'}</option>
            <option value="scam">{isAr ? 'احتيال / نصب' : 'Scam'}</option>
            <option value="contact">{isAr ? 'بيانات تواصل' : 'Contact'}</option>
          </select>
          <Button
            type="button"
            disabled={busyBanned || !newBannedInput.trim()}
            onClick={handleAddBannedWords}
            className="sm:col-span-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            {isAr ? 'إضافة للقائمة' : 'Add'}
          </Button>
        </div>

        <div className="relative max-w-xs">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={bannedSearch}
            onChange={(e) => setBannedSearch(e.target.value)}
            placeholder={isAr ? 'ابحث في القائمة...' : 'Filter words...'}
            className="ps-8 h-8 text-xs bg-white dark:bg-slate-950"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200 dark:bg-slate-950 dark:border-slate-800">
          {filteredBannedWords.length === 0 ? (
            <span className="text-xs text-slate-400 p-1">
              {isAr ? 'لا توجد كلمات مطابقة' : 'No matching words'}
            </span>
          ) : (
            filteredBannedWords.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
              >
                <span>{item.word}</span>
                <button
                  type="button"
                  disabled={busyBanned}
                  onClick={() => handleDeleteBannedWord(item.id)}
                  className="text-slate-400 hover:text-rose-600"
                  aria-label="Remove word"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

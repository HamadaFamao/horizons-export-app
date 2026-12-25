import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Film,
  Flame,
  Loader2,
  Star,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import {
  adminListStudioTemplates,
  adminReviewStudioTemplate,
  adminUpdateStudioTemplate,
  getCurrentContestMonth,
  getMonthlyTemplateContestLeaderboard,
} from '@/lib/studioTemplates';

export default function AdminTemplatesPage() {
  const { i18n } = useTranslation();
  const isArabic = String(i18n.language || '').startsWith('ar');
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : isArabic;
  const { toast } = useToast();

  const [tab, setTab] = useState('pending'); // 'pending' | 'all' | 'contest'
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notes, setNotes] = useState({});

  const [contestMonth, setContestMonth] = useState(() => getCurrentContestMonth());
  const [contestEntries, setContestEntries] = useState([]);
  const [loadingContest, setLoadingContest] = useState(false);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const status = tab === 'pending' ? 'pending' : 'all';
      const res = await adminListStudioTemplates(status, 150);
      if (!res.success) throw new Error('forbidden');
      setItems(res.items || []);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر تحميل القوالب' : 'Could not load templates',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [tab, toast, isArabic]);

  const loadContest = useCallback(async () => {
    setLoadingContest(true);
    try {
      const res = await getMonthlyTemplateContestLeaderboard(contestMonth, 50);
      setContestEntries(res.entries || []);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر تحميل لوحة المسابقة' : 'Could not load contest leaderboard',
        description: err?.message,
      });
    } finally {
      setLoadingContest(false);
    }
  }, [contestMonth, toast, isArabic]);

  useEffect(() => {
    if (tab === 'contest') {
      void loadContest();
    } else {
      void loadTemplates();
    }
  }, [tab, loadTemplates, loadContest]);

  const handleReview = async (tpl, decision) => {
    setBusyId(tpl.id);
    try {
      const res = await adminReviewStudioTemplate(tpl.id, decision, notes[tpl.id] || '');
      if (!res?.success) throw new Error(res?.error || 'failed');
      toast({
        title:
          decision === 'approved'
            ? isArabic
              ? 'تمت الموافقة ونشر القالب للمجتمع ✅'
              : 'Template approved & published ✅'
            : isArabic
              ? 'تم رفض القالب'
              : 'Template rejected',
      });
      await loadTemplates();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'فشل تحديث حالة المراجعة' : 'Review action failed',
        description: err?.message,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (tpl, field) => {
    setBusyId(tpl.id);
    const nextVal = !tpl[field];
    try {
      const res = await adminUpdateStudioTemplate(tpl.id, { [field]: nextVal });
      if (!res?.success) throw new Error(res?.error || 'failed');
      setItems((prev) =>
        prev.map((row) => (row.id === tpl.id ? { ...row, [field]: nextVal } : row))
      );
      toast({
        title: isArabic ? 'تم تحديث إعدادات القالب' : 'Template settings updated',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر التحديث' : 'Update failed',
        description: err?.message,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-600 to-indigo-600 text-white shadow">
            <Film className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {isArabic ? 'قوالب الفيديو والمسابقة الشهرية' : 'Video Templates & Monthly Contest'}
            </h1>
            <p className="text-xs text-slate-500">
              {isArabic
                ? 'مراجعة قوالب المستخدمين، التحكم في مجانية/VIP القوالب، ومتابعة ترتيب مسابقة الشهر.'
                : 'Review user templates, toggle VIP/featured/active flags, and track monthly contest winners.'}
            </p>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { id: 'pending', label: isArabic ? 'قيد المراجعة' : 'Pending Review', icon: Clock },
          { id: 'all', label: isArabic ? 'كل القوالب (رسمية ومجتمعية)' : 'All Templates', icon: Film },
          { id: 'contest', label: isArabic ? 'مسابقة الشهر' : 'Monthly Contest', icon: Trophy },
        ].map((tItem) => {
          const Icon = tItem.icon;
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition',
                active
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* Pending / All */}
      {(tab === 'pending' || tab === 'all') && (
        <div className="space-y-3">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-purple-600" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
              {tab === 'pending'
                ? isArabic
                  ? 'لا توجد قوالب بانتظار المراجعة حالياً ✨'
                  : 'No templates waiting for review ✨'
                : isArabic
                  ? 'لا توجد قوالب.'
                  : 'No templates found.'}
            </div>
          ) : (
            <div className="grid gap-3">
              {items.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="h-16 w-12 shrink-0 rounded-xl shadow-inner"
                      style={{ background: tpl.preview_accent || tpl.recipe?.gradient }}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {isArabic ? tpl.title_ar || tpl.title : tpl.title}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold',
                            tpl.is_official
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-sky-100 text-sky-700'
                          )}
                        >
                          {tpl.is_official
                            ? isArabic
                              ? 'رسمي'
                              : 'Official'
                            : isArabic
                              ? 'مجتمع'
                              : 'Community'}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold',
                            tpl.moderation_status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : tpl.moderation_status === 'rejected'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                          )}
                        >
                          {tpl.moderation_status}
                        </span>
                        {tpl.is_vip_only && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                            <Crown className="h-2.5 w-2.5" />
                            VIP
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{tpl.category}</span>
                        <span>·</span>
                        <span>{tpl.aspect_ratio}</span>
                        <span>·</span>
                        <span>{tpl.duration_sec}s</span>
                        <span>·</span>
                        <span>{tpl.slot_count} slots</span>
                        <span>·</span>
                        <span>{tpl.contest_month}</span>
                        <span>·</span>
                        <span>
                          {tpl.usage_count} {isArabic ? 'استخدام' : 'uses'} / {tpl.unique_users_count}{' '}
                          {isArabic ? 'مستخدم' : 'users'}
                        </span>
                        {tpl.creator_name && (
                          <>
                            <span>·</span>
                            <span>{tpl.creator_name}</span>
                          </>
                        )}
                      </div>
                      {tpl.visibility === 'public' && tpl.moderation_status === 'pending' && (
                        <input
                          value={notes[tpl.id] || ''}
                          onChange={(e) =>
                            setNotes((prev) => ({ ...prev, [tpl.id]: e.target.value }))
                          }
                          placeholder={isArabic ? 'ملاحظة مراجعة (اختياري)...' : 'Review note (optional)...'}
                          className="mt-1 w-full max-w-md rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {tpl.visibility === 'public' && tpl.moderation_status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === tpl.id}
                          onClick={() => handleReview(tpl, 'approved')}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isArabic ? 'موافقة' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === tpl.id}
                          onClick={() => handleReview(tpl, 'rejected')}
                          className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {isArabic ? 'رفض' : 'Reject'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={busyId === tpl.id}
                      onClick={() => handleToggle(tpl, 'is_vip_only')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition',
                        tpl.is_vip_only
                          ? 'border-amber-400 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      )}
                      title={isArabic ? 'تبديل مجاني / VIP' : 'Toggle Free / VIP'}
                    >
                      <Crown className="h-3.5 w-3.5" />
                      {tpl.is_vip_only ? 'VIP' : isArabic ? 'مجاني' : 'Free'}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === tpl.id}
                      onClick={() => handleToggle(tpl, 'is_featured')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition',
                        tpl.is_featured
                          ? 'border-purple-400 bg-purple-50 text-purple-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      )}
                    >
                      <Star className="h-3.5 w-3.5" />
                      {isArabic ? 'مميز' : 'Featured'}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === tpl.id}
                      onClick={() => handleToggle(tpl, 'is_active')}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition',
                        tpl.is_active
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-slate-300 bg-slate-100 text-slate-500'
                      )}
                    >
                      {tpl.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {tpl.is_active ? (isArabic ? 'نشط' : 'Active') : isArabic ? 'مخفي' : 'Hidden'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Contest Leaderboard */}
      {tab === 'contest' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-700/40 dark:bg-amber-950/30">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-amber-900 dark:text-amber-200">
                <Trophy className="h-4 w-4 text-amber-500" />
                {isArabic ? 'ترتيب مسابقة قوالب الشهر' : 'Monthly Template Contest Leaderboard'}
              </h2>
              <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-200/80">
                {isArabic
                  ? 'يحسب فقط القوالب المجتمعية المعتمدة والمصممة في نفس الشهر (يستثني حسابات الإدارة والطاقم).'
                  : 'Counts only approved community templates created in the selected month (excludes staff/admin).'}
              </p>
            </div>
            <input
              type="month"
              value={contestMonth}
              onChange={(e) => setContestMonth(e.target.value || getCurrentContestMonth())}
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold dark:border-amber-700 dark:bg-slate-900"
            />
          </div>

          {loadingContest ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
            </div>
          ) : contestEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
              {isArabic
                ? `لا توجد قوالب متنافسة في شهر ${contestMonth}.`
                : `No competing templates for ${contestMonth}.`}
            </div>
          ) : (
            <div className="space-y-2">
              {contestEntries.map((entry) => (
                <div
                  key={entry.template_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-full text-xs font-black',
                        entry.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-900'
                            : entry.rank === 3
                              ? 'bg-orange-300 text-slate-950'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      )}
                    >
                      #{entry.rank}
                    </span>
                    <div>
                      <div className="text-sm font-bold">
                        {isArabic ? entry.title_ar || entry.title : entry.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {entry.creator_name || '—'} · {entry.contest_month}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-3 py-1 text-purple-700 dark:bg-purple-950/60 dark:text-purple-200">
                      <Users className="h-3.5 w-3.5" />
                      {entry.unique_users_count} {isArabic ? 'مستخدم فريد' : 'unique'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                      <Flame className="h-3.5 w-3.5" />
                      {entry.month_uses_count} {isArabic ? 'استخدام' : 'uses'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

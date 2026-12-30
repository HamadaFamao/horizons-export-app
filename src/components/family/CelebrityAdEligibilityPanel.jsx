import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Edit3,
  Film,
  Loader2,
  Lock,
  Radio,
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  getMyCelebrityAdEligibility,
  updateAdAgencyCelebrityTerms,
  upsertMyCelebrityAdProfile,
} from '@/lib/dualTrackAgency';
import CelebrityAdCollabInviteCard from './CelebrityAdCollabInviteCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

function ProgressMetric({ icon: Icon, label, current, target, suffix = '', isAr }) {
  const pct = Math.min(100, Math.round(((Number(current) || 0) / target) * 100));
  const met = (Number(current) || 0) >= target;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
          <Icon className={`h-4 w-4 ${met ? 'text-emerald-500' : 'text-amber-500'}`} />
          <span>{label}</span>
        </span>
        {met ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
        ) : (
          <span className="text-[11px] font-bold text-slate-500">{pct}%</span>
        )}
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${
            met ? 'bg-emerald-500' : 'bg-gradient-to-r from-amber-400 to-orange-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
        <span className="font-bold text-slate-900 dark:text-white">
          {Number(current || 0).toLocaleString('en-US')}
          {suffix}
        </span>
        <span>
          / {Number(target).toLocaleString('en-US')}
          {suffix}
          {isAr ? '' : ''}
        </span>
      </div>
    </div>
  );
}

export default function CelebrityAdEligibilityPanel({ compact = false }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [optedIn, setOptedIn] = useState(false);
  const [defMinPrice, setDefMinPrice] = useState('');
  const [defMinDur, setDefMinDur] = useState('');
  const [defMaxDur, setDefMaxDur] = useState('');
  const [bioNote, setBioNote] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [editingCollabId, setEditingCollabId] = useState('');
  const [editForm, setEditForm] = useState({
    show_in_agency_roster: true,
    min_ad_price_coins: '',
    min_ad_duration_seconds: '',
    max_ad_duration_seconds: '',
    terms_note: '',
  });
  const [busyCollabId, setBusyCollabId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getMyCelebrityAdEligibility();
      setData(res);
      const p = res?.profile;
      setOptedIn(Boolean(p?.is_opted_in));
      setDefMinPrice(p?.min_ad_price_coins != null ? String(p.min_ad_price_coins) : '');
      setDefMinDur(p?.min_ad_duration_seconds != null ? String(p.min_ad_duration_seconds) : '');
      setDefMaxDur(p?.max_ad_duration_seconds != null ? String(p.max_ad_duration_seconds) : '');
      setBioNote(p?.bio_note || '');
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      await upsertMyCelebrityAdProfile({
        is_opted_in: Boolean(optedIn),
        min_ad_price_coins: defMinPrice.trim() === '' ? '' : Number(defMinPrice),
        min_ad_duration_seconds: defMinDur.trim() === '' ? '' : Number(defMinDur),
        max_ad_duration_seconds: defMaxDur.trim() === '' ? '' : Number(defMaxDur),
        bio_note: bioNote.trim(),
      });
      toast({
        title: isAr ? 'تم حفظ إعدادات ترشيح المشاهير' : 'Celebrity nomination settings saved',
      });
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الحفظ' : 'Save failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const openEditTerms = (collab) => {
    setEditingCollabId(collab.id);
    setEditForm({
      show_in_agency_roster: Boolean(collab.show_in_agency_roster),
      min_ad_price_coins: collab.min_ad_price_coins != null ? String(collab.min_ad_price_coins) : '',
      min_ad_duration_seconds:
        collab.min_ad_duration_seconds != null ? String(collab.min_ad_duration_seconds) : '',
      max_ad_duration_seconds:
        collab.max_ad_duration_seconds != null ? String(collab.max_ad_duration_seconds) : '',
      terms_note: collab.terms_note || '',
    });
  };

  const handleSaveTerms = async (e) => {
    e.preventDefault();
    if (!editingCollabId || busyCollabId) return;
    setBusyCollabId(editingCollabId);
    try {
      const res = await updateAdAgencyCelebrityTerms(editingCollabId, editForm);
      toast({
        title: isAr ? 'تم تحديث الشروط بنجاح' : 'Terms updated',
        description: res?.notified_agency
          ? isAr
            ? 'تم إرسال إشعار تلقائي للوكيل بالتعديلات الجديدة.'
            : 'The agency lead was automatically notified of your changes.'
          : undefined,
      });
      setEditingCollabId('');
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحديث الشروط' : 'Could not update terms',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyCollabId('');
    }
  };

  const handleEndCollab = async (collab) => {
    const ok = window.confirm(
      isAr
        ? `هل تريد إنهاء تعاون إعلانات الفيديو مع وكالة "${collab.agency_name}"؟`
        : `End video-ad collaboration with "${collab.agency_name}"?`
    );
    if (!ok || busyCollabId) return;
    setBusyCollabId(collab.id);
    try {
      await updateAdAgencyCelebrityTerms(collab.id, { revoke: true });
      toast({
        title: isAr ? 'تم إنهاء التعاون وإشعار الوكيل' : 'Collaboration ended & agency notified',
      });
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إنهاء التعاون' : 'Could not end collaboration',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyCollabId('');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
        <span>{isAr ? 'جارٍ تحميل حالة برنامج المشاهير...' : 'Loading celebrity program status...'}</span>
      </div>
    );
  }

  if (!data) return null;

  const metrics = data.metrics || {};
  const thresholds = data.thresholds || {
    min_followers: 10000,
    min_live_hours: 100,
    min_video_watch_hours: 100,
  };
  const isEligible = Boolean(data.is_eligible);
  const collabs = Array.isArray(data.collaborations) ? data.collaborations : [];
  const pendingInvites = collabs.filter((c) => c.status === 'pending');
  const activeCollabs = collabs.filter((c) => c.status === 'active');

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="celebrity-ad-eligibility-panel"
      className="rounded-3xl border border-amber-200/80 bg-gradient-to-b from-amber-50/50 via-white to-white p-4 sm:p-5 space-y-4 dark:border-amber-500/30 dark:from-amber-950/20 dark:via-slate-950 dark:to-slate-950"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-500 shrink-0" />
            <span>
              {isAr
                ? 'برنامج ترشيح المشاهير لوكالات الإعلان'
                : 'Celebrity Ad Agency Nomination Program'}
            </span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isAr
              ? 'ميزة اختيارية لصناع المحتوى بعد تخطي 10,000 متابع + 100 ساعة بث مباشر + 100 ساعة مشاهدة للفيديوهات للظهور تلقائياً أمام وكالات الإعلان.'
              : 'Optional auto-nomination to advertising agencies once you reach 10,000 followers + 100 live hours + 100 video watch hours.'}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-extrabold ${
            isEligible
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {isEligible ? <Sparkles className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          <span>{isEligible ? (isAr ? 'مؤهّل للترشيح ✓' : 'Eligible ✓') : isAr ? 'قيد التأهيل' : 'In Progress'}</span>
        </span>
      </div>

      {/* 3 Progress Bars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <ProgressMetric
          icon={Users}
          label={isAr ? 'المتابعون' : 'Followers'}
          current={metrics.followers_count}
          target={thresholds.min_followers}
          isAr={isAr}
        />
        <ProgressMetric
          icon={Radio}
          label={isAr ? 'ساعات البث المباشر' : 'Live Broadcast Hours'}
          current={metrics.live_broadcast_hours}
          target={thresholds.min_live_hours}
          suffix="h"
          isAr={isAr}
        />
        <ProgressMetric
          icon={Film}
          label={isAr ? 'ساعات مشاهدة الفيديوهات' : 'Video Watch Hours'}
          current={metrics.video_watch_hours}
          target={thresholds.min_video_watch_hours}
          suffix="h"
          isAr={isAr}
        />
      </div>

      {/* Pending VIP Collaboration Invites */}
      {pendingInvites.length > 0 && (
        <div className="space-y-3 pt-1">
          <h4 className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
            {isAr
              ? `دعوات تعاون إعلانات الفيديو بانتظار قرارك (${pendingInvites.length})`
              : `Pending Video-Ad Collaboration Invites (${pendingInvites.length})`}
          </h4>
          <div className="space-y-3">
            {pendingInvites.map((inv) => (
              <CelebrityAdCollabInviteCard key={inv.id} invite={inv} onResponded={() => void loadData()} />
            ))}
          </div>
        </div>
      )}

      {/* Optional Auto-Nomination Form */}
      {(!compact || isEligible) && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-900/70"
        >
          <label
            className={`flex items-start gap-2.5 ${isEligible ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}
          >
            <input
              type="checkbox"
              disabled={!isEligible}
              checked={optedIn}
              onChange={(e) => setOptedIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <div>
              <div className="font-extrabold text-slate-900 dark:text-white">
                {isAr
                  ? 'تفعيل الترشيح الاختياري والظهور تلقائياً لوكالات الإعلان'
                  : 'Opt in to appear automatically to advertising agencies'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEligible
                  ? isAr
                    ? 'ستتمكن الوكالات المعتمدة من رؤية إحصائياتك وإرسال دعوات تعاون إعلانات فيديو إليك.'
                    : 'Certified agencies will see your stats and be able to send video-ad invitations.'
                  : isAr
                    ? 'يُفتح هذا الخيار تلقائياً فور تحقيق الشروط الثلاثة أعلاه.'
                    : 'Unlocks automatically once all 3 thresholds above are met.'}
              </p>
            </div>
          </label>

          {isEligible && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="font-bold text-[11px] block">
                    {isAr ? 'أقل سعر مقترح (عملة)' : 'Preferred Min Price (Coins)'}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={defMinPrice}
                    onChange={(e) => setDefMinPrice(e.target.value)}
                    placeholder="10000"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-[11px] block">
                    {isAr ? 'أقل مدة (ث)' : 'Min Duration (s)'}
                  </label>
                  <Input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={defMinDur}
                    onChange={(e) => setDefMinDur(e.target.value)}
                    placeholder="15"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-[11px] block">
                    {isAr ? 'أقصى مدة (ث)' : 'Max Duration (s)'}
                  </label>
                  <Input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={defMaxDur}
                    onChange={(e) => setDefMaxDur(e.target.value)}
                    placeholder="60"
                  />
                </div>
              </div>
              <Textarea
                rows={2}
                value={bioNote}
                onChange={(e) => setBioNote(e.target.value.slice(0, 400))}
                placeholder={
                  isAr
                    ? 'نبذة قصيرة للوكالات عن تخصص محتواك ونوع الإعلانات التي تفضّلها...'
                    : 'Short pitch for agencies about your audience and preferred ad formats...'
                }
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingProfile}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold"
                >
                  {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1" /> : <Save className="h-3.5 w-3.5 me-1" />}
                  <span>{isAr ? 'حفظ إعدادات الترشيح' : 'Save Preferences'}</span>
                </Button>
              </div>
            </>
          )}
        </form>
      )}

      {/* Active Agency Collaborations (Editable anytime with auto-notification) */}
      {activeCollabs.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">
            {isAr
              ? `وكالات الإعلان المتعاون معها (${activeCollabs.length})`
              : `Active Video-Ad Agency Collaborations (${activeCollabs.length})`}
          </h4>
          <div className="space-y-2.5">
            {activeCollabs.map((c) => {
              const isEditing = editingCollabId === c.id;
              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-emerald-200 bg-white p-3.5 space-y-2.5 text-xs dark:border-emerald-500/30 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                        {c.agency_name}
                        {c.agency_code ? (
                          <span className="ms-1.5 font-mono text-[11px] text-slate-400" dir="ltr">
                            #{c.agency_code}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1 text-[10px] font-bold">
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 dark:bg-emerald-500/20 dark:text-emerald-200">
                          {isAr ? 'يقبل طلبات الفيديو ✓' : 'Video Requests ON'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            c.show_in_agency_roster
                              ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {c.show_in_agency_roster
                            ? isAr ? 'ظاهر في لوحة المشاهير' : 'Visible on Roster'
                            : isAr ? 'مخفي عن العملاء' : 'Hidden from Roster'}
                        </span>
                        {c.min_ad_price_coins != null && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 dark:bg-amber-500/20 dark:text-amber-200">
                            <Coins className="h-3 w-3" /> {Number(c.min_ad_price_coins).toLocaleString('en-US')}+
                          </span>
                        )}
                        {(c.min_ad_duration_seconds != null || c.max_ad_duration_seconds != null) && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 text-sky-900 px-2 py-0.5 dark:bg-sky-500/20 dark:text-sky-200">
                            <Clock className="h-3 w-3" /> {c.min_ad_duration_seconds || '—'}–{c.max_ad_duration_seconds || '—'}s
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => (isEditing ? setEditingCollabId('') : openEditTerms(c))}
                      >
                        {isEditing ? <X className="h-3.5 w-3.5 me-1" /> : <Edit3 className="h-3.5 w-3.5 me-1" />}
                        <span>{isEditing ? (isAr ? 'إغلاق' : 'Close') : isAr ? 'تعديل الشروط' : 'Edit Terms'}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyCollabId === c.id}
                        className="h-7 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300"
                        onClick={() => handleEndCollab(c)}
                      >
                        <Trash2 className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'إنهاء' : 'End'}</span>
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={handleSaveTerms}
                      className="rounded-xl border border-amber-300/60 bg-amber-50/40 p-3 space-y-2.5 dark:bg-amber-950/20"
                    >
                      <p className="text-[11px] text-amber-900 dark:text-amber-200 font-semibold">
                        {isAr
                          ? 'عند حفظ أي تعديل في السعر أو المدة أو الظهور، سيتم إرسال إشعار تلقائي للوكيل.'
                          : 'Updating price, duration, or roster visibility automatically notifies the agency lead.'}
                      </p>
                      <label className="flex items-center gap-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.show_in_agency_roster}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, show_in_agency_roster: e.target.checked }))
                          }
                          className="accent-indigo-600"
                        />
                        <span>{isAr ? 'إظهار ملفي في لوحة المشاهير المرشحين للعملاء' : 'Show profile on agency roster'}</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          type="number"
                          min={0}
                          dir="ltr"
                          value={editForm.min_ad_price_coins}
                          onChange={(e) => setEditForm((f) => ({ ...f, min_ad_price_coins: e.target.value }))}
                          placeholder={isAr ? 'أقل سعر (عملة)' : 'Min Price'}
                        />
                        <Input
                          type="number"
                          min={1}
                          dir="ltr"
                          value={editForm.min_ad_duration_seconds}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, min_ad_duration_seconds: e.target.value }))
                          }
                          placeholder={isAr ? 'أقل مدة (ث)' : 'Min Sec'}
                        />
                        <Input
                          type="number"
                          min={1}
                          dir="ltr"
                          value={editForm.max_ad_duration_seconds}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, max_ad_duration_seconds: e.target.value }))
                          }
                          placeholder={isAr ? 'أقصى مدة (ث)' : 'Max Sec'}
                        />
                      </div>
                      <Textarea
                        rows={2}
                        value={editForm.terms_note}
                        onChange={(e) => setEditForm((f) => ({ ...f, terms_note: e.target.value.slice(0, 500) }))}
                        placeholder={isAr ? 'ملاحظة للوكيل...' : 'Note for agency...'}
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditingCollabId('')}>
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={busyCollabId === c.id}
                          className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold"
                        >
                          {busyCollabId === c.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1" />
                          ) : (
                            <Save className="h-3.5 w-3.5 me-1" />
                          )}
                          <span>{isAr ? 'حفظ وإشعار الوكيل' : 'Save & Notify Agency'}</span>
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Film,
  Loader2,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Star,
  XCircle,
} from 'lucide-react';
import { respondAdAgencyCelebrityInvite } from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';

export default function CelebrityAdCollabInviteCard({ invite, onResponded = null }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [modalOpen, setModalOpen] = useState(false);
  const [consentVideoAds, setConsentVideoAds] = useState(true);
  const [showInRoster, setShowInRoster] = useState(true);
  const [setMinTerms, setSetMinTerms] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [minDuration, setMinDuration] = useState('');
  const [maxDuration, setMaxDuration] = useState('');
  const [termsNote, setTermsNote] = useState('');
  const [busy, setBusy] = useState('');

  if (!invite) return null;

  const handleDecline = async () => {
    const ok = window.confirm(
      isAr
        ? `هل تريد رفض دعوة التعاون الإعلاني من وكالة "${invite.agency_name}"؟`
        : `Decline the video-ad collaboration invitation from "${invite.agency_name}"?`
    );
    if (!ok || busy) return;
    setBusy('decline');
    try {
      await respondAdAgencyCelebrityInvite(invite.id, 'decline');
      toast({
        title: isAr ? 'تم رفض الدعوة' : 'Invitation declined',
      });
      onResponded?.(invite.id, 'declined');
    } catch (err) {
      toast({
        title: isAr ? 'تعذر رفض الدعوة' : 'Could not decline invite',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy('');
    }
  };

  const handleAcceptSubmit = async (e) => {
    e.preventDefault();
    if (!consentVideoAds) {
      toast({
        title: isAr
          ? 'يرجى الموافقة على النقطة (أ) لتلقي طلبات الإعلانات الفيديو'
          : 'Please agree to point (A) to receive video-ad requests',
        variant: 'destructive',
      });
      return;
    }
    setBusy('accept');
    try {
      await respondAdAgencyCelebrityInvite(invite.id, 'accept', {
        consent_video_ad_requests: true,
        show_in_agency_roster: Boolean(showInRoster),
        min_ad_price_coins: setMinTerms && minPrice.trim() !== '' ? Number(minPrice) : '',
        min_ad_duration_seconds: setMinTerms && minDuration.trim() !== '' ? Number(minDuration) : '',
        max_ad_duration_seconds: setMinTerms && maxDuration.trim() !== '' ? Number(maxDuration) : '',
        terms_note: termsNote.trim(),
      });
      toast({
        title: isAr
          ? `تم قبول التعاون مع "${invite.agency_name}" بنجاح!`
          : `Accepted collaboration with "${invite.agency_name}"!`,
        description: isAr
          ? 'يمكنك تعديل شروطك أو الحد الأدنى للسعر والمدة في أي وقت وسيتم إشعار الوكيل تلقائياً.'
          : 'You can edit your terms, minimum price, or duration anytime and the agency will be notified.',
      });
      setModalOpen(false);
      onResponded?.(invite.id, 'active');
    } catch (err) {
      toast({
        title: isAr ? 'تعذر قبول الدعوة' : 'Could not accept invitation',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        data-testid="celebrity-ad-collab-invite-card"
        className="relative overflow-hidden rounded-3xl border border-amber-400/60 bg-gradient-to-br from-[#0b0d17] via-[#171230] to-[#0f172a] p-5 text-white shadow-xl"
      >
        {/* Decorative Glows */}
        <div className="pointer-events-none absolute -top-16 -end-16 h-44 w-44 rounded-full bg-amber-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -start-16 h-44 w-44 rounded-full bg-fuchsia-500/20 blur-3xl" />

        <div className="relative space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative h-14 w-14 rounded-2xl border-2 border-amber-400/70 bg-white/10 overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
                {invite.agency_logo_url ? (
                  <img
                    src={invite.agency_logo_url}
                    alt={invite.agency_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Film className="h-7 w-7 text-amber-300" />
                )}
                <span className="absolute -bottom-1 -end-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                  <Crown className="h-3 w-3" />
                </span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400/25 to-orange-500/25 border border-amber-300/50 px-2.5 py-0.5 text-[10px] font-black text-amber-200 tracking-wide">
                    <Sparkles className="h-3 w-3" />
                    <span>
                      {isAr ? 'دعوة تعاون VIP · إعلانات الفيديو' : 'VIP Invite · Video-Ad Collaboration'}
                    </span>
                  </span>
                  {invite.agency_code && (
                    <span
                      dir="ltr"
                      className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[10px] font-mono text-slate-200"
                    >
                      #{invite.agency_code}
                    </span>
                  )}
                </div>

                <h3 className="text-base sm:text-lg font-black text-white truncate">
                  {invite.agency_name}
                </h3>
                {invite.owner_name && (
                  <p className="text-[11px] text-slate-300">
                    {isAr ? 'بإدارة الوكيل:' : 'Led by:'} {invite.owner_name}
                  </p>
                )}
              </div>
            </div>

            <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-300/40 text-amber-300 shrink-0">
              <Award className="h-5 w-5" />
            </div>
          </div>

          <p className="text-xs sm:text-sm text-amber-100/95 leading-relaxed">
            {isAr
              ? 'تدعوك هذه الوكالة المعتمدة للتعاون في إنتاج إعلانات الفيديو للمعلنين والعلامات التجارية داخل فامو — مع حرية كاملة في قبول أو رفض أي عرض إعلاني.'
              : 'This certified agency invites you to collaborate on video-ad campaigns for brands on FAMO — with full freedom to accept or decline any individual offer.'}
          </p>

          {invite.invite_message && (
            <div className="rounded-2xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs text-slate-100 leading-relaxed">
              “{invite.invite_message}”
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-200">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{isAr ? 'اتفاق كامل بين الطرفين' : 'Mutual agreement per ad'}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/35 px-2.5 py-1 text-sky-200">
              <Star className="h-3.5 w-3.5" />
              <span>{isAr ? 'تسعير ومدة اختيارية قابلة للتعديل' : 'Editable price & duration'}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => setModalOpen(true)}
              className="flex-1 min-w-[170px] bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black shadow-lg"
            >
              <CheckCircle2 className="h-4 w-4 me-1.5" />
              <span>{isAr ? 'مراجعة وقبول الدعوة' : 'Review & Accept'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busy)}
              onClick={handleDecline}
              className="border-rose-400/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 font-bold"
            >
              {busy === 'decline' ? (
                <Loader2 className="h-4 w-4 animate-spin me-1" />
              ) : (
                <XCircle className="h-4 w-4 me-1" />
              )}
              <span>{isAr ? 'رفض' : 'Decline'}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* 3-Point Video-Ad Collaboration Agreement Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" dir={isAr ? 'rtl' : 'ltr'}>
          <DialogHeader>
            <DialogTitle className="font-black text-base flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-amber-500" />
              <span>
                {isAr
                  ? `اتفاقية تعاون إعلانات الفيديو مع ${invite.agency_name}`
                  : `Video-Ad Collaboration with ${invite.agency_name}`}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? 'حدّد خيارات الموافقة الخاصة بك قبل تفعيل التعاون.'
                : 'Choose your consent preferences before activating this collaboration.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAcceptSubmit} className="space-y-4 text-xs">
            {/* Creator Freedom Banner */}
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100 flex items-start gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-semibold">
                {isAr
                  ? 'حرية كاملة لصانع المحتوى: يمكنك قبول أو رفض أي عرض إعلاني تتلقاه من الوكالة، ولا يُنفّذ أي إعلان إلا باتفاق كامل بين الطرفين.'
                  : 'Full creator freedom: you can accept or decline any individual ad offer from the agency. No ad runs without mutual agreement.'}
              </p>
            </div>

            {/* Point A (Required) */}
            <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 cursor-pointer hover:border-amber-400 transition dark:border-slate-800 dark:bg-slate-900">
              <input
                type="checkbox"
                checked={consentVideoAds}
                onChange={(e) => setConsentVideoAds(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-500"
              />
              <div className="space-y-0.5">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  {isAr
                    ? '(أ) الموافقة على تلقي طلبات صناعة الفيديوهات الإعلانية (إلزامي)'
                    : '(A) Receive video-ad production requests (Required)'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'السماح للوكالة بإرسال عروض ومقترحات إعلانات الفيديو إليك للمراجعة والقرار.'
                    : 'Allows this agency to send you video-ad briefs for your review and approval.'}
                </p>
              </div>
            </label>

            {/* Point B (Optional) */}
            <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 cursor-pointer hover:border-indigo-400 transition dark:border-slate-800 dark:bg-slate-900">
              <input
                type="checkbox"
                checked={showInRoster}
                onChange={(e) => setShowInRoster(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-indigo-600"
              />
              <div className="space-y-0.5">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  {isAr
                    ? '(ب) الظهور في لوحة المشاهير المرشحين من الوكالة للعملاء (اختياري)'
                    : '(B) Appear in the agency’s Recommended Celebrities showcase (Optional)'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isAr
                    ? 'عند التفعيل يظهر ملفك الشخصي في قسم "الأعضاء والمبدعون" بصفحة عروض الوكالة ليتمكن العملاء من طلبك.'
                    : 'Shows your profile in the agency’s Members & Creators tab so clients can request video ads with you.'}
                </p>
              </div>
            </label>

            {/* Point C (Optional) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setMinTerms}
                  onChange={(e) => setSetMinTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-amber-500"
                />
                <div className="space-y-0.5">
                  <div className="font-extrabold text-slate-900 dark:text-white">
                    {isAr
                      ? '(ج) تحديد حد أدنى لسعر ومدة الإعلان (اختياري)'
                      : '(C) Set preferred minimum price & ad duration (Optional)'}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {isAr
                      ? 'يمكنك تعديل هذه القيم في أي وقت لاحقاً، وسيتم إرسال إشعار تلقائي للوكيل عند أي تعديل.'
                      : 'Editable anytime later — the agency lead is automatically notified whenever you update these values.'}
                  </p>
                </div>
              </label>

              {setMinTerms && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="space-y-1">
                    <label className="font-bold text-[11px] flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-amber-500" />
                      <span>{isAr ? 'أقل سعر (عملة)' : 'Min Price (Coins)'}</span>
                    </label>
                    <Input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={minPrice}
                      onChange={(e) => setMinPrice(e.target.value)}
                      placeholder="10000"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-[11px] flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-indigo-500" />
                      <span>{isAr ? 'أقل مدة (ثانية)' : 'Min Duration (s)'}</span>
                    </label>
                    <Input
                      type="number"
                      min={1}
                      dir="ltr"
                      value={minDuration}
                      onChange={(e) => setMinDuration(e.target.value)}
                      placeholder="15"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-[11px] flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-indigo-500" />
                      <span>{isAr ? 'أقصى مدة (ثانية)' : 'Max Duration (s)'}</span>
                    </label>
                    <Input
                      type="number"
                      min={1}
                      dir="ltr"
                      value={maxDuration}
                      onChange={(e) => setMaxDuration(e.target.value)}
                      placeholder="60"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="font-bold text-[11px] block">
                  {isAr ? 'ملاحظات إضافية للوكالة (اختياري)' : 'Additional notes (optional)'}
                </label>
                <Textarea
                  rows={2}
                  value={termsNote}
                  onChange={(e) => setTermsNote(e.target.value.slice(0, 500))}
                  placeholder={
                    isAr
                      ? 'مثلاً: لا أقبل إعلانات منتجات غير موثّقة، أو أفضّل التصوير العمودي...'
                      : 'e.g. Vertical format preferred, family-friendly brands only...'
                  }
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={busy === 'accept' || !consentVideoAds}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black"
              >
                {busy === 'accept' ? (
                  <Loader2 className="h-4 w-4 animate-spin me-1.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 me-1.5" />
                )}
                <span>{isAr ? 'تأكيد الموافقة وتفعيل التعاون' : 'Confirm & Activate'}</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  getAdAgencyApplicationInfo,
  submitAdAgencyCreatorApplication,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

const ROLES = [
  { id: 'creator_partner', ar: 'صانع محتوى / شريك مبدع', en: 'Content Creator / Partner' },
  { id: 'designer', ar: 'مصمم إعلانات ومنتجات رقمية', en: 'Ad & Digital Designer' },
  { id: 'campaign_manager', ar: 'مدير حملات إعلانية', en: 'Campaign Manager' },
  { id: 'account_manager', ar: 'مدير حسابات عملاء', en: 'Account Manager' },
];

export default function AdAgencyApplyPage() {
  const { agencyCode } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');
  const referredByProfileId = searchParams.get('by') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(null);

  const [desiredRole, setDesiredRole] = useState('creator_partner');
  const [hasCreativeSpace, setHasCreativeSpace] = useState(false);
  const [businessPageId, setBusinessPageId] = useState('');
  const [creativeSpaceName, setCreativeSpaceName] = useState('');
  const [hasDigitalStore, setHasDigitalStore] = useState(false);
  const [spaceApprovalStatus, setSpaceApprovalStatus] = useState('not_approved');
  const [otherAgencyName, setOtherAgencyName] = useState('');
  const [hasPreviousSales, setHasPreviousSales] = useState(false);
  const [previousSalesSummary, setPreviousSalesSummary] = useState('');
  const [portfolioNote, setPortfolioNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAdAgencyApplicationInfo(agencyCode)
      .then((res) => {
        if (!active) return;
        setInfo(res);
        const pages = Array.isArray(res?.my_pages) ? res.my_pages : [];
        if (pages.length > 0) {
          setHasCreativeSpace(true);
          const first = pages[0];
          setBusinessPageId(first.id);
          setCreativeSpaceName(first.name || '');
          const storeEnabled =
            Boolean(first?.enabled_modules?.digital_store) ||
            first?.digital_seller_status === 'approved' ||
            first?.digital_seller_status === 'pending';
          setHasDigitalStore(storeEnabled);
          if (first.digital_seller_status === 'approved') {
            if (first.digital_seller_channel === 'ad_agency') {
              setSpaceApprovalStatus('other_agency_approved');
              setOtherAgencyName(first.affiliated_agency_name || '');
            } else {
              setSpaceApprovalStatus('admin_approved');
            }
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.code === 'ad_agency_not_found'
            ? isAr
              ? 'لم يتم العثور على وكالة الإعلان بهذا الكود.'
              : 'No active advertising agency found for this code.'
            : err?.message || (isAr ? 'تعذر تحميل بيانات الوكالة.' : 'Could not load agency details.')
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [agencyCode, isAr]);

  const handleSelectPage = (pageId) => {
    setBusinessPageId(pageId);
    const found = (info?.my_pages || []).find((p) => p.id === pageId);
    if (found) {
      setCreativeSpaceName(found.name || '');
      const storeEnabled =
        Boolean(found?.enabled_modules?.digital_store) ||
        found?.digital_seller_status === 'approved' ||
        found?.digital_seller_status === 'pending';
      setHasDigitalStore(storeEnabled);
      if (found.digital_seller_status === 'approved') {
        if (found.digital_seller_channel === 'ad_agency') {
          setSpaceApprovalStatus('other_agency_approved');
          setOtherAgencyName(found.affiliated_agency_name || '');
        } else {
          setSpaceApprovalStatus('admin_approved');
        }
      } else {
        setSpaceApprovalStatus('not_approved');
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await submitAdAgencyCreatorApplication(agencyCode, {
        desired_role: desiredRole,
        has_creative_space: hasCreativeSpace,
        business_page_id: hasCreativeSpace && businessPageId ? businessPageId : null,
        creative_space_name: hasCreativeSpace ? creativeSpaceName.trim() || null : null,
        has_digital_store: hasCreativeSpace ? hasDigitalStore : false,
        space_approval_status: hasCreativeSpace ? spaceApprovalStatus : 'not_approved',
        other_agency_name:
          hasCreativeSpace && spaceApprovalStatus === 'other_agency_approved'
            ? otherAgencyName.trim() || null
            : null,
        has_previous_sales: hasCreativeSpace ? hasPreviousSales : false,
        previous_sales_summary:
          hasCreativeSpace && hasPreviousSales ? previousSalesSummary.trim() || null : null,
        portfolio_note: portfolioNote.trim() || null,
        referred_by_profile_id: referredByProfileId || null,
      });
      setSubmitted(true);
      toast({
        title: isAr ? 'تم إرسال طلب الانضمام بنجاح' : 'Application submitted',
        description: isAr
          ? 'سيصل إشعار فوري لمدير الوكالة والمشرفين لمراجعة طلبك.'
          : 'The agency owner and moderators have been notified to review your application.',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الطلب' : 'Submission failed',
        description:
          err?.code === 'application_already_pending'
            ? isAr
              ? 'لديك طلب انضمام قيد المراجعة لهذه الوكالة بالفعل.'
              : 'You already have a pending application for this agency.'
            : err?.code === 'already_in_ad_team'
            ? isAr
              ? 'أنت عضو بالفعل في فريق هذه الوكالة.'
              : 'You are already a member of this advertising team.'
            : err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const agency = info?.agency;
  const myPages = Array.isArray(info?.my_pages) ? info.my_pages : [];

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-[#f8f6f2] dark:bg-slate-950 py-6 px-3 sm:px-5">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{isAr ? 'رجوع' : 'Back'}</span>
          </button>
          <span className="text-xs font-bold text-stone-500">
            {isAr ? 'طلب انضمام مبدع لوكالة إعلانات' : 'Creator Application'}
          </span>
        </div>

        {loading ? (
          <div className="rounded-2xl border bg-white p-10 text-center dark:bg-slate-900 dark:border-slate-800">
            <Loader2 className="w-7 h-7 animate-spin text-amber-500 mx-auto" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700 space-y-3">
            <p>{error}</p>
            <Link to="/" className="underline font-bold">
              {isAr ? 'العودة للرئيسية' : 'Back Home'}
            </Link>
          </div>
        ) : (
          <div className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm space-y-5 dark:border-slate-800 dark:bg-slate-900">
            {/* Agency Header */}
            <div className="flex items-center gap-3.5 pb-4 border-b border-stone-100 dark:border-slate-800">
              <div className="h-14 w-14 rounded-2xl border border-amber-200 bg-amber-50 overflow-hidden flex items-center justify-center shrink-0">
                {agency?.logo_url ? (
                  <img src={agency.logo_url} alt={agency.name} className="h-full w-full object-cover" />
                ) : (
                  <Building2 className="w-6 h-6 text-amber-600" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="text-lg sm:text-xl font-extrabold text-stone-900 dark:text-white truncate">
                  {agency?.name}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span dir="ltr" className="font-mono rounded bg-stone-100 dark:bg-slate-800 px-2 py-0.5">
                    #{agency?.agency_code}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-semibold text-[11px]">
                    <Briefcase className="w-3 h-3" />
                    {isAr ? 'طلب انضمام لفريق الوكالة' : 'Agency Team Application'}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              {isAr
                ? 'ملاحظة: انضمامك لفريق وكالة الإعلانات لا يؤثر على عضويتك الحالية في أي عائلة مبدعين، ويمكنك العمل مع الوكالة دون مغادرة عائلتك.'
                : 'Note: Joining an Ad Agency team does not affect your current Creator Family membership—you keep your family unchanged.'}
            </div>

            {info?.is_owner ? (
              <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-center text-sm text-sky-900 font-semibold">
                {isAr ? 'أنت مالك هذه الوكالة بالفعل.' : 'You are the owner of this agency.'}
              </div>
            ) : info?.is_team_member ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm text-emerald-900 space-y-2">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="font-bold">
                  {isAr ? 'أنت عضو بالفعل في فريق هذه الوكالة!' : 'You are already a member of this advertising team!'}
                </p>
                <Link
                  to="/profile?space=family-hq"
                  className="inline-flex rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                >
                  {isAr ? 'الانتقال لمقر الوكالة' : 'Go to Agency HQ'}
                </Link>
              </div>
            ) : submitted || info?.pending_application ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center space-y-2.5">
                <Clock className="w-8 h-8 text-amber-600 mx-auto" />
                <h2 className="text-base font-extrabold text-amber-950">
                  {isAr ? 'طلبك قيد المراجعة الآن' : 'Your Application Is Pending Review'}
                </h2>
                <p className="text-xs text-amber-900/80">
                  {isAr
                    ? `تم إرسال طلبك إلى إدارة وكالة "${agency?.name}". سيصلك إشعار فوري فور اتخاذ القرار.`
                    : `Your application was sent to "${agency?.name}". You will receive a notification once reviewed.`}
                </p>
                <Button type="button" variant="outline" onClick={() => navigate('/profile?space=family-hq')}>
                  {isAr ? 'العودة إلى حسابي' : 'Back to My Hub'}
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                {/* Desired Role */}
                <div className="space-y-1.5">
                  <label className="font-bold text-stone-800 dark:text-slate-100 block">
                    {isAr ? 'ما الدور الذي ترغب بالعمل فيه؟ *' : 'Which role are you applying for? *'}
                  </label>
                  <select
                    value={desiredRole}
                    onChange={(e) => setDesiredRole(e.target.value)}
                    className="w-full h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                  >
                    {ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.ar : r.en}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Q1: Creative Space */}
                <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-fuchsia-500" />
                      {isAr ? 'هل لديك مساحة نشاط إبداعي على فامو؟' : 'Do you have a Creative Business Space on FAMO?'}
                    </span>
                    <div className="flex gap-1.5">
                      {[true, false].map((val) => (
                        <button
                          key={String(val)}
                          type="button"
                          onClick={() => setHasCreativeSpace(val)}
                          className={`rounded-lg border px-3 py-1 font-bold transition ${
                            hasCreativeSpace === val
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-stone-300 bg-white text-stone-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {val ? (isAr ? 'نعم' : 'Yes') : isAr ? 'لا' : 'No'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {hasCreativeSpace && (
                    <div className="space-y-3 pt-2 border-t border-stone-200 dark:border-slate-800">
                      {myPages.length > 0 ? (
                        <div className="space-y-1">
                          <label className="font-semibold text-stone-700 dark:text-slate-300 block">
                            {isAr ? 'اختر مساحتك:' : 'Select your space:'}
                          </label>
                          <select
                            value={businessPageId}
                            onChange={(e) => handleSelectPage(e.target.value)}
                            className="w-full h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="">{isAr ? '— أو اكتب اسم المساحة يدوياً —' : '— Or type name manually —'}</option>
                            {myPages.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}

                      {!businessPageId && (
                        <Input
                          value={creativeSpaceName}
                          onChange={(e) => setCreativeSpaceName(e.target.value)}
                          placeholder={isAr ? 'اسم مساحة النشاط الإبداعي' : 'Creative Space name'}
                          className="bg-white dark:bg-slate-900"
                        />
                      )}

                      {/* Q2: Digital Store */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-800 dark:text-slate-200">
                          {isAr ? 'هل تحتوي المساحة على متجر رقمي؟' : 'Does it include a Digital Store?'}
                        </span>
                        <div className="flex gap-1.5">
                          {[true, false].map((val) => (
                            <button
                              key={String(val)}
                              type="button"
                              onClick={() => setHasDigitalStore(val)}
                              className={`rounded-lg border px-3 py-1 font-bold transition ${
                                hasDigitalStore === val
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-stone-300 bg-white text-stone-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                              }`}
                            >
                              {val ? (isAr ? 'نعم' : 'Yes') : isAr ? 'لا' : 'No'}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Q3: Space Approval Status */}
                      <div className="space-y-1.5">
                        <label className="font-semibold text-stone-800 dark:text-slate-200 block">
                          {isAr ? 'حالة اعتماد المساحة حالياً:' : 'Current space approval status:'}
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {[
                            { id: 'admin_approved', ar: 'معتمدة من الإدارة', en: 'Approved by Admin' },
                            { id: 'other_agency_approved', ar: 'معتمدة من وكالة أخرى', en: 'Other Ad Agency' },
                            { id: 'not_approved', ar: 'غير معتمدة بعد', en: 'Not Approved Yet' },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSpaceApprovalStatus(opt.id)}
                              className={`rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                                spaceApprovalStatus === opt.id
                                  ? 'border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-500/20 dark:text-amber-100'
                                  : 'border-stone-200 bg-white text-stone-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {isAr ? opt.ar : opt.en}
                            </button>
                          ))}
                        </div>
                        {spaceApprovalStatus === 'other_agency_approved' && (
                          <Input
                            value={otherAgencyName}
                            onChange={(e) => setOtherAgencyName(e.target.value)}
                            placeholder={isAr ? 'اسم وكالة الإعلان الأخرى المعتمدة' : 'Name of the other advertising agency'}
                            className="bg-white dark:bg-slate-900 mt-1.5"
                          />
                        )}
                      </div>

                      {/* Q4: Previous Sales */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-stone-800 dark:text-slate-200">
                            {isAr ? 'هل حققت مبيعات سابقة؟' : 'Have you made previous sales?'}
                          </span>
                          <div className="flex gap-1.5">
                            {[true, false].map((val) => (
                              <button
                                key={String(val)}
                                type="button"
                                onClick={() => setHasPreviousSales(val)}
                                className={`rounded-lg border px-3 py-1 font-bold transition ${
                                  hasPreviousSales === val
                                    ? 'border-indigo-600 bg-indigo-600 text-white'
                                    : 'border-stone-300 bg-white text-stone-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                                }`}
                              >
                                {val ? (isAr ? 'نعم' : 'Yes') : isAr ? 'لا' : 'No'}
                              </button>
                            ))}
                          </div>
                        </div>
                        {hasPreviousSales && (
                          <Input
                            value={previousSalesSummary}
                            onChange={(e) => setPreviousSalesSummary(e.target.value)}
                            placeholder={
                              isAr
                                ? 'اذكر نبذة سريعة (مثلاً: 12 طلباً رقمياً / تصميم حملات)'
                                : 'Brief summary (e.g. 12 digital orders / ad campaigns)'
                            }
                            className="bg-white dark:bg-slate-900"
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Portfolio / Experience Note */}
                <div className="space-y-1.5">
                  <label className="font-bold text-stone-800 dark:text-slate-100 block">
                    {isAr ? 'نبذة عن خبرتك أو رابط نماذج أعمالك (اختياري)' : 'Experience summary or portfolio link (optional)'}
                  </label>
                  <Textarea
                    rows={3}
                    value={portfolioNote}
                    onChange={(e) => setPortfolioNote(e.target.value.slice(0, 600))}
                    placeholder={
                      isAr
                        ? 'اكتب تخصصك أو رابط أعمالك لسرعة قبول طلبك...'
                        : 'Share your specialty or portfolio link...'
                    }
                    className="bg-white dark:bg-slate-950"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 bg-gradient-to-r from-amber-500 to-orange-600 text-white font-extrabold text-sm"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                  ) : (
                    <Send className="w-4 h-4 me-2" />
                  )}
                  {isAr ? 'إرسال طلب الانضمام للوكالة' : 'Submit Application to Agency'}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Lock,
  Printer,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import CountrySelect from '@/components/CountrySelect';
import PartnerPolicyDocument from '@/components/partner/PartnerPolicyDocument';
import {
  PARTNER_OFFER_TYPES,
  createSignedOfferDocumentUrl,
  getPartnerOfferByToken,
  getPartnerPolicySpec,
  isArabicLocale,
  submitPartnerOfferApplication,
  uploadPartnerOfferDocument,
} from '@/lib/agencyPoliciesRegistry';

const OFFER_STATUS_STYLE = {
  sent: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800',
  viewed: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
  expired: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export default function PartnerOfferPage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { user, session, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const initialLang = isArabicLocale(i18n.resolvedLanguage || i18n.language) ? 'ar' : 'en';
  const [docLang, setDocLang] = useState(initialLang);
  const ar = docLang === 'ar';

  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState('');
  const [payload, setPayload] = useState(null);

  const [form, setForm] = useState({
    full_name: '',
    entity_name: '',
    country_code: 'SA',
    city: '',
    phone: '',
    email: '',
    portfolio_url: '',
    experience_years: '',
    network_size: '',
    payout_method: '',
    payment_methods_supported: '',
    region_code: '',
    specialty_tag: 'general',
    notes: '',
    terms_accepted: false,
  });
  const [documents, setDocuments] = useState([]);
  const [uploadingKey, setUploadingKey] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const authUserId = session?.user?.id || user?.id || null;

  const hydrateFromOffer = useCallback((data) => {
    const offer = data?.offer || {};
    const existing = offer.applicant_data && typeof offer.applicant_data === 'object' ? offer.applicant_data : {};
    setForm((prev) => ({
      ...prev,
      full_name: existing.full_name || data?.recipient_profile?.name || user?.name || '',
      entity_name: existing.entity_name || '',
      country_code: existing.country_code || 'SA',
      city: existing.city || '',
      phone: existing.phone || '',
      email: existing.email || session?.user?.email || '',
      portfolio_url: existing.portfolio_url || '',
      experience_years: existing.experience_years || '',
      network_size: existing.network_size || '',
      payout_method: existing.payout_method || '',
      payment_methods_supported: existing.payment_methods_supported || '',
      region_code: existing.region_code || offer.custom_terms?.region_code || '',
      specialty_tag:
        existing.specialty_tag ||
        offer.custom_terms?.specialty_tag ||
        (offer.partner_type === PARTNER_OFFER_TYPES.AD_AGENCY || offer.partner_type === PARTNER_OFFER_TYPES.HYBRID
          ? 'creators_ads'
          : 'general'),
      notes: existing.notes || '',
      terms_accepted: Boolean(existing.terms_accepted),
    }));
    setDocuments(Array.isArray(offer.document_paths) ? offer.document_paths : []);
    if (offer.offer_language === 'ar' || offer.offer_language === 'en') {
      setDocLang(offer.offer_language);
    }
  }, [session?.user?.email, user?.name]);

  const loadOffer = useCallback(async () => {
    if (!authUserId || !token) return;
    setLoading(true);
    setErrorCode('');
    try {
      const data = await getPartnerOfferByToken(token);
      setPayload(data);
      hydrateFromOffer(data);
    } catch (err) {
      setErrorCode(err?.message || 'offer_load_failed');
    } finally {
      setLoading(false);
    }
  }, [authUserId, token, hydrateFromOffer]);

  useEffect(() => {
    if (authLoading) return;
    if (!authUserId) {
      setLoading(false);
      return;
    }
    loadOffer();
  }, [authLoading, authUserId, loadOffer]);

  const handleFileUpload = async (docType, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !payload?.offer?.id || !authUserId) return;
    setUploadingKey(docType);
    try {
      const uploaded = await uploadPartnerOfferDocument({
        offerId: payload.offer.id,
        userId: authUserId,
        file,
        docType,
      });
      setDocuments((prev) => [...prev, uploaded]);
      toast({
        title: ar ? 'تم رفع المستند بنجاح' : 'Document uploaded',
        description: uploaded.file_name,
      });
    } catch (err) {
      toast({
        title: ar ? 'فشل رفع المستند' : 'Upload failed',
        description: err?.message || 'Error uploading file',
        variant: 'destructive',
      });
    } finally {
      setUploadingKey('');
    }
  };

  const handleRemoveDoc = (idx) => {
    setDocuments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePreviewDoc = async (doc) => {
    try {
      const url = await createSignedOfferDocumentUrl(doc.path);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({
        title: ar ? 'تعذر فتح الملف' : 'Could not open file',
        description: err?.message,
        variant: 'destructive',
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token || submitting) return;

    if (form.full_name.trim().length < 2) {
      toast({ title: ar ? 'الاسم الكامل مطلوب' : 'Full legal name is required', variant: 'destructive' });
      return;
    }
    if (form.entity_name.trim().length < 2) {
      toast({
        title: ar ? 'اسم الوكالة / الإدارة المقترح مطلوب' : 'Proposed Agency / Division name is required',
        variant: 'destructive',
      });
      return;
    }
    if (form.phone.trim().length < 5) {
      toast({ title: ar ? 'رقم الهاتف / الواتساب مطلوب' : 'Phone / WhatsApp is required', variant: 'destructive' });
      return;
    }
    const hasFront = documents.some((d) => String(d.doc_type || '').toLowerCase() === 'id_front');
    const hasSelfie = documents.some((d) => String(d.doc_type || '').toLowerCase() === 'id_selfie');
    if (!hasFront || !hasSelfie) {
      toast({
        title: ar
          ? 'يرجى رفع صورة الوجه الأمامي للهوية وصورة الوجه الخلفي أو سيلفي مع الهوية (كلاهما إلزامي)'
          : 'Please upload BOTH ID Front AND ID Back / Selfie with ID (both required).',
        variant: 'destructive',
      });
      return;
    }
    if (!form.terms_accepted) {
      toast({
        title: ar ? 'يجب الموافقة على الشروط والسياسات للمتابعة' : 'Please accept the policy terms to submit.',
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPartnerOfferApplication({
        token,
        applicantData: {
          ...form,
          full_name: form.full_name.trim(),
          entity_name: form.entity_name.trim(),
          city: form.city.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          portfolio_url: form.portfolio_url.trim(),
          payout_method: form.payout_method.trim(),
          payment_methods_supported: form.payment_methods_supported.trim(),
          region_code: form.region_code.trim().toUpperCase(),
          notes: form.notes.trim(),
          terms_accepted: true,
        },
        documentPaths: documents,
      });
      setPayload((prev) => (prev ? { ...prev, offer: res.offer } : prev));
      toast({
        title: ar ? 'تم إرسال طلبك بنجاح!' : 'Application submitted successfully!',
        description: ar
          ? 'سيتم مراجعة البيانات والمستندات من قِبل الإدارة والرد عليك قريباً.'
          : 'Administration will review your details and documents shortly.',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast({
        title: ar ? 'تعذر إرسال الطلب' : 'Submission failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || (authUserId && loading)) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!authUserId) {
    return (
      <div dir={ar ? 'rtl' : 'ltr'} className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg p-6 md:p-8 text-center space-y-4">
          <img
            src="/branding/famo-mark-approved-transparent.png"
            alt="FAMO"
            className="w-16 h-16 mx-auto rounded-2xl object-contain bg-indigo-50 dark:bg-indigo-950/60 p-2"
          />
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 rounded-full">
            <Lock className="w-3.5 h-3.5" />
            {ar ? 'دعوة شراكة خاصة' : 'Private Partner Invitation'}
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {ar ? 'سجّل الدخول لعرض السياسات وتعبئة الطلب' : 'Sign in to review policy & submit application'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {ar
              ? 'هذا العرض مرتبط بحسابك على منصة فامو لحماية مستندات التوثيق والبيانات.'
              : 'This offer requires signing in to your FAMO account to protect your verification documents.'}
          </p>
          <Button
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={() => navigate('/auth', { state: { from: location } })}
          >
            {ar ? 'تسجيل الدخول / إنشاء حساب' : 'Sign In / Continue'}
          </Button>
        </div>
      </div>
    );
  }

  if (errorCode || !payload?.offer) {
    const errorMsg =
      errorCode === 'offer_not_for_this_account'
        ? ar
          ? 'هذا الرابط مخصص لحساب آخر على فامو. تأكد من تسجيل الدخول بالحساب المستلم للرسالة.'
          : 'This offer link is bound to a different FAMO account. Please sign in with the invited account.'
        : ar
          ? 'لم يتم العثور على هذا العرض أو أن الرابط غير صالح.'
          : 'Offer not found or link is invalid.';
    return (
      <div dir={ar ? 'rtl' : 'ltr'} className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {ar ? 'تعذر فتح عرض الشراكة' : 'Unable to open partner offer'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{errorMsg}</p>
          <Button asChild variant="outline">
            <Link to="/">{ar ? 'العودة للرئيسية' : 'Back to Home'}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const {
    offer,
    live_config: liveConfig,
    payout_tiers: payoutTiers,
    is_admin_preview: isAdminPreview,
    is_recruiter_preview: isRecruiterPreview,
    source_division: sourceDivision,
  } = payload;
  const spec = getPartnerPolicySpec(offer.partner_type, {
    locale: docLang,
    liveConfig,
    payoutTiers,
    customTerms: offer.custom_terms,
  });
  const canEditForm = ['sent', 'viewed', 'rejected'].includes(offer.status) && !isRecruiterPreview;

  const statusLabels = {
    sent: ar ? 'جديد' : 'New',
    viewed: ar ? 'تمت المشاهدة' : 'Viewed',
    submitted: ar ? 'قيد مراجعة الإدارة' : 'Under Review',
    approved: ar ? 'معتمد ومفعّل' : 'Approved',
    rejected: ar ? 'مطلوب تعديلات' : 'Revision Requested',
    expired: ar ? 'منتهي الصلاحية' : 'Expired',
    cancelled: ar ? 'ملغى' : 'Cancelled',
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 py-4 sm:py-6 px-2.5 sm:px-4 md:px-6 print:bg-white print:p-0">
      <div className="w-full max-w-4xl min-w-0 mx-auto space-y-5 sm:space-y-6">
        {/* Top Action Toolbar (hidden when printing) */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={OFFER_STATUS_STYLE[offer.status] || ''}>
              {statusLabels[offer.status] || offer.status}
            </Badge>
            {isAdminPreview && (
              <Badge variant="outline" className="border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200">
                {ar ? 'معاينة الإدارة' : 'Admin Preview'}
              </Badge>
            )}
            {isRecruiterPreview && (
              <Badge variant="outline" className="border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                {ar ? 'معاينة الإدارة الإقليمية' : 'Recruiter Preview'}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDocLang(ar ? 'en' : 'ar')}
              className="gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              {ar ? 'English' : 'العربية'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              {ar ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}
            </Button>
          </div>
        </div>

        {/* Source Regional Division Banner */}
        {sourceDivision?.name && (
          <div className="print:hidden rounded-xl border border-indigo-200 bg-indigo-50/80 dark:border-indigo-800 dark:bg-indigo-950/40 px-4 py-3 flex items-start gap-2.5 text-sm">
            <Globe className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <p className="text-indigo-900 dark:text-indigo-200 leading-relaxed">
              {ar
                ? `دعوة مرشَّحة من الإدارة الإقليمية "${sourceDivision.name}" (${sourceDivision.region_code}) — عند اعتماد الطلب من الإدارة العليا سيُلتحق حسابك/وكالتك تلقائياً بهذه الإدارة.`
                : `Invited by Regional Division "${sourceDivision.name}" (${sourceDivision.region_code}) — upon HQ Admin approval your partnership will automatically link to this division.`}
            </p>
          </div>
        )}

        {/* Recruiter Preview Notice */}
        {isRecruiterPreview && (
          <div className="print:hidden rounded-xl border border-sky-200 bg-sky-50/80 dark:border-sky-800 dark:bg-sky-950/40 px-4 py-3 flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p className="text-sky-900 dark:text-sky-200 leading-relaxed">
              {ar
                ? 'أنت تعاين هذا الرابط بصفتك الإدارة الإقليمية المُرشِّحة. شارك الرابط مع المرشّح ليقوم بتعبئة البيانات ورفع المستندات وإرسال الطلب من حسابه الخاص على فامو.'
                : 'Share this link with your prospective partner so they can complete and submit the application from their own FAMO account.'}
            </p>
          </div>
        )}

        {/* Status Callout Banner */}
        {offer.status === 'submitted' && (
          <div className="print:hidden rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40 p-4 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-amber-900 dark:text-amber-200">
                {ar ? 'تم استلام طلبك بنجاح وهو الآن قيد المراجعة' : 'Application received and under review'}
              </p>
              <p className="text-amber-800 dark:text-amber-300">
                {ar
                  ? 'ستصلك رسالة وإشعار فوري بمجرد اعتماد المستندات وتفعيل حساب الشراكة.'
                  : 'You will receive a notification and message as soon as your documents are verified and your account is activated.'}
              </p>
            </div>
          </div>
        )}

        {offer.status === 'approved' && (
          <div className="print:hidden rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-bold text-emerald-900 dark:text-emerald-200">
                  {ar ? 'مبروك! تم اعتماد وتفعيل شراكتك رسمياً في فامو' : 'Congratulations! Your FAMO partnership is approved & active'}
                </p>
                {offer.admin_note && (
                  <p className="text-emerald-800 dark:text-emerald-300">{offer.admin_note}</p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              {offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT && (
                <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                  <Link to="/recharge-agent">{ar ? 'فتح لوحة وكيل الشحن' : 'Open Recharge Panel'}</Link>
                </Button>
              )}
              {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION && (
                <Button asChild size="sm" className="bg-sky-600 hover:bg-sky-700 text-white">
                  <Link to="/partner/division">{ar ? 'فتح البوابة الإقليمية' : 'Open Division Portal'}</Link>
                </Button>
              )}
              {['creator_management', 'ad_agency', 'hybrid'].includes(offer.partner_type) && (
                <Button asChild size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Link to="/agency-earnings">{ar ? 'فتح لوحة الوكالة' : 'Open Agency Dashboard'}</Link>
                </Button>
              )}
            </div>
          </div>
        )}

        {offer.status === 'rejected' && (
          <div className="print:hidden rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-rose-900 dark:text-rose-200">
                {ar ? 'مطلوب تحديث البيانات أو المستندات وإعادة الإرسال' : 'Updates requested before approval'}
              </p>
              {offer.admin_note && (
                <p className="text-rose-800 dark:text-rose-300">{offer.admin_note}</p>
              )}
            </div>
          </div>
        )}

        {/* Official Policy Brochure (printable!) */}
        <PartnerPolicyDocument
          partnerType={offer.partner_type}
          locale={docLang}
          liveConfig={liveConfig}
          payoutTiers={payoutTiers}
          customTerms={offer.custom_terms}
          offerTitle={offer.offer_title}
          recipientName={offer.recipient_name}
          expiresAt={offer.expires_at}
        />

        {/* Onboarding Application Form (hidden in print) */}
        <section className="print:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 md:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {ar ? 'نموذج بيانات الشريك ومستندات التوثيق' : 'Partner Application & Verification Form'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {canEditForm
                ? ar
                  ? 'يرجى تعبئة البيانات بدقة وإرفاق مستندات التوثيق ثم الضغط على إرسال للمراجعة.'
                  : 'Please complete the fields accurately, upload verification documents, and submit for admin review.'
                : ar
                  ? 'تم إغلاق التعديل على هذا النموذج بناءً على حالته الحالية.'
                  : 'Editing is locked based on the current application status.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>{ar ? 'الاسم القانوني الكامل (كما في الهوية) *' : 'Full Legal Name (as on ID) *'}</Label>
                <Input
                  value={form.full_name}
                  onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                  disabled={!canEditForm || submitting}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION
                    ? ar
                      ? 'اسم الإدارة الإقليمية المقترح *'
                      : 'Proposed Regional Division Name *'
                    : offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT
                      ? ar
                        ? 'الاسم التجاري لوكيل الشحن *'
                        : 'Recharge Agent Brand Name *'
                      : ar
                        ? 'اسم الوكالة / العائلة المقترح *'
                        : 'Proposed Agency / Family Name *'}
                </Label>
                <Input
                  value={form.entity_name}
                  onChange={(e) => setForm((p) => ({ ...p, entity_name: e.target.value }))}
                  disabled={!canEditForm || submitting}
                  required
                />
              </div>
              <div>
                <CountrySelect
                  label={ar ? 'الدولة *' : 'Country *'}
                  value={form.country_code}
                  onChange={(c) => setForm((p) => ({ ...p, country_code: c || 'SA' }))}
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'المدينة' : 'City'}</Label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'رقم الهاتف / واتساب للتواصل *' : 'Phone / WhatsApp *'}</Label>
                <Input
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+966 5X XXX XXXX"
                  disabled={!canEditForm || submitting}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'البريد الإلكتروني' : 'Contact Email'}</Label>
                <Input
                  dir="ltr"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'رابط حساب أو موقع أو سابقة أعمال' : 'Website / Social / Portfolio URL'}</Label>
                <Input
                  dir="ltr"
                  value={form.portfolio_url}
                  onChange={(e) => setForm((p) => ({ ...p, portfolio_url: e.target.value }))}
                  placeholder="https://..."
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'سنوات الخبرة في المجال' : 'Years of Experience'}</Label>
                <Input
                  value={form.experience_years}
                  onChange={(e) => setForm((p) => ({ ...p, experience_years: e.target.value }))}
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  {ar
                    ? 'حجم الفريق / المضيفين / العملاء المتوقع'
                    : 'Estimated Team / Hosts / Client Network Size'}
                </Label>
                <Input
                  value={form.network_size}
                  onChange={(e) => setForm((p) => ({ ...p, network_size: e.target.value }))}
                  disabled={!canEditForm || submitting}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'طريقة استلام العمولات / التسوية المفضلة' : 'Preferred Settlement / Payout Method'}</Label>
                <Input
                  value={form.payout_method}
                  onChange={(e) => setForm((p) => ({ ...p, payout_method: e.target.value }))}
                  placeholder={ar ? 'تحويل بنكي / PayPal / USDT ...' : 'Bank Transfer / PayPal / etc.'}
                  disabled={!canEditForm || submitting}
                />
              </div>
            </div>

            {offer.partner_type === PARTNER_OFFER_TYPES.RECHARGE_AGENT && (
              <div className="space-y-1.5">
                <Label>{ar ? 'وسائل الدفع المحلية التي يمكنك قبولها' : 'Local Payment Methods You Support'}</Label>
                <Input
                  value={form.payment_methods_supported}
                  onChange={(e) => setForm((p) => ({ ...p, payment_methods_supported: e.target.value }))}
                  placeholder={ar ? 'مثال: مدى، STC Pay، فودافون كاش، تحويل بنكي' : 'e.g., Bank Transfer, Local Wallets, Cash'}
                  disabled={!canEditForm || submitting}
                />
              </div>
            )}

            {offer.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION && (
              <div className="space-y-1.5">
                <Label>{ar ? 'رمز الإقليم / المنطقة المستهدفة' : 'Target Region Code'}</Label>
                <Input
                  dir="ltr"
                  value={form.region_code}
                  onChange={(e) => setForm((p) => ({ ...p, region_code: e.target.value }))}
                  placeholder="e.g. MENA, GCC, EU, NORDICS"
                  disabled={!canEditForm || submitting}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>{ar ? 'ملاحظات إضافية أو خطة العمل' : 'Additional Notes / Operating Plan'}</Label>
              <Textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                disabled={!canEditForm || submitting}
              />
            </div>

            {/* Verification Document Uploader */}
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/40">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {ar ? 'مستندات التوثيق (JPG / PNG / WebP / PDF — حتى 10MB)' : 'Verification Documents (JPG / PNG / WebP / PDF — max 10MB)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {ar
                    ? 'إلزامي: صورة الوجه الأمامي للهوية + صورة الوجه الخلفي للهوية أو سيلفي مع الهوية.'
                    : 'Required: Front side of ID/Passport AND Back side or Selfie holding ID.'}
                </p>
              </div>

              {canEditForm && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {spec.requiredDocuments.map((slot) => (
                    <label
                      key={slot.key}
                      className={`flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 cursor-pointer hover:border-indigo-400 transition ${
                        uploadingKey ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {slot.label}
                          {slot.required ? ' *' : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ar ? 'اضغط لاختيار ملف' : 'Click to upload'}
                        </div>
                      </div>
                      {uploadingKey === slot.key ? (
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
                      ) : (
                        <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        onChange={(e) => handleFileUpload(slot.key, e)}
                      />
                    </label>
                  ))}
                </div>
              )}

              {documents.length > 0 && (
                <div className="space-y-2 pt-2">
                  {documents.map((doc, idx) => (
                    <div
                      key={`${doc.path}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {doc.file_name || doc.doc_type}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => handlePreviewDoc(doc)}>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                        {canEditForm && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-rose-600"
                            onClick={() => handleRemoveDoc(idx)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Terms Acceptance */}
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <Checkbox
                checked={form.terms_accepted}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, terms_accepted: Boolean(checked) }))}
                disabled={!canEditForm || submitting}
                className="mt-0.5"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {ar
                  ? 'أقرّ بأنني قرأت كامل السياسات والشروط ونسب العمولات المذكورة أعلاه وأوافق عليها، كما أقرّ بصحة جميع البيانات والمستندات المرفقة.'
                  : 'I confirm that I have read and accept all policies, terms, and commission rates above, and certify that all submitted information and documents are accurate.'}
              </span>
            </label>

            {canEditForm && (
              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={submitting || Boolean(uploadingKey)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2 px-6"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {offer.status === 'rejected'
                    ? ar
                      ? 'إعادة إرسال الطلب للمراجعة'
                      : 'Resubmit Application'
                    : ar
                      ? 'إرسال الطلب والمستندات للإدارة'
                      : 'Submit Application & Documents'}
                </Button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}

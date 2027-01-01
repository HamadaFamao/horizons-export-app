import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Landmark,
  Layers,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { PartnerTypeBadge } from '@/components/partner/PartnerPolicyDocument';
import {
  adminManagePartnerDeposit,
  adminReviewPartnerOffer,
  createSignedOfferDocumentUrl,
  isArabicLocale,
} from '@/lib/agencyPoliciesRegistry';

const STATUS_BADGE = {
  sent: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800',
  viewed: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
  awaiting_deposit: 'bg-violet-50 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-700',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
  expired: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export default function PartnerOfferReviewDialog({
  offer = null,
  open = false,
  onClose = null,
  onReviewed = null,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const ar = isArabicLocale(locale);
  const { toast } = useToast();

  const [reviewNote, setReviewNote] = useState('');
  const [autoProvision, setAutoProvision] = useState(true);
  const [requireDeposit, setRequireDeposit] = useState(false);
  const [depositAmountUsd, setDepositAmountUsd] = useState('500');
  const [depositDueDays, setDepositDueDays] = useState('14');
  const [depositNote, setDepositNote] = useState('');
  const [depositBusy, setDepositBusy] = useState('');
  const [bankProofUrl, setBankProofUrl] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [signedDocUrls, setSignedDocUrls] = useState({});
  const [loadingDocUrls, setLoadingDocUrls] = useState(false);

  useEffect(() => {
    if (!open || !offer) {
      setSignedDocUrls({});
      setLoadingDocUrls(false);
      setBankProofUrl('');
      return;
    }
    let active = true;
    setReviewNote(offer.admin_note || '');
    setAutoProvision(true);
    setRequireDeposit(false);
    setDepositAmountUsd(
      offer.security_deposit?.net_deposit_usd != null
        ? String(offer.security_deposit.net_deposit_usd)
        : '500'
    );
    setDepositDueDays('14');
    setDepositNote('');
    setBankProofUrl('');
    if (offer.security_deposit?.bank_proof_path) {
      createSignedOfferDocumentUrl(offer.security_deposit.bank_proof_path)
        .then((u) => {
          if (active && u) setBankProofUrl(u);
        })
        .catch(() => {});
    }
    setSignedDocUrls({});
    const docs = Array.isArray(offer.document_paths) ? offer.document_paths : [];
    if (docs.length > 0) {
      setLoadingDocUrls(true);
      const map = {};
      Promise.all(
        docs.map(async (doc) => {
          try {
            const url = await createSignedOfferDocumentUrl(doc.path);
            if (url) map[doc.path] = url;
          } catch {
            // Keep document visible even if signed URL generation fails
          }
        })
      ).finally(() => {
        if (active) {
          setSignedDocUrls(map);
          setLoadingDocUrls(false);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [open, offer?.id]);

  const statusLabel = (s) => {
    const labels = ar
      ? {
          sent: 'تم الإرسال',
          viewed: 'تمت المشاهدة',
          submitted: 'مُقدَّم للمراجعة',
          awaiting_deposit: 'بانتظار سداد التأمين',
          approved: 'معتمد',
          rejected: 'مطلوب تعديل',
          expired: 'منتهي',
          cancelled: 'ملغى',
        }
      : {
          sent: 'Sent',
          viewed: 'Viewed',
          submitted: 'Submitted',
          awaiting_deposit: 'Awaiting Deposit',
          approved: 'Approved',
          rejected: 'Rejected',
          expired: 'Expired',
          cancelled: 'Cancelled',
        };
    return labels[s] || s;
  };

  const handleDepositAction = async (action) => {
    const dep = offer?.security_deposit;
    if (!dep?.id || depositBusy) return;
    const confirmMsg =
      action === 'waive_and_activate'
        ? ar
          ? `تأكيد إلغاء/إعفاء مبلغ التأمين (\$${Number(dep.net_deposit_usd).toFixed(2)}) وتفعيل "${dep.entity_name}" يدوياً الآن؟`
          : `Waive security deposit (\$${Number(dep.net_deposit_usd).toFixed(2)}) and activate "${dep.entity_name}" manually now?`
        : ar
          ? `تأكيد استلام التحويل البنكي لمبلغ التأمين (\$${Number(dep.net_deposit_usd).toFixed(2)}) وتفعيل "${dep.entity_name}" الآن؟`
          : `Confirm bank transfer receipt (\$${Number(dep.net_deposit_usd).toFixed(2)}) and activate "${dep.entity_name}" now?`;
    if (!window.confirm(confirmMsg)) return;
    setDepositBusy(action);
    try {
      const res = await adminManagePartnerDeposit({
        depositId: dep.id,
        action,
        note: reviewNote.trim() || undefined,
      });
      toast({
        title:
          action === 'waive_and_activate'
            ? ar
              ? 'تم إلغاء التأمين وتفعيل الوكالة يدوياً!'
              : 'Deposit waived & partnership activated!'
            : ar
              ? 'تم تأكيد التحويل البنكي وتفعيل الوكالة!'
              : 'Bank deposit confirmed & partnership activated!',
      });
      onClose?.();
      if (typeof onReviewed === 'function') {
        await onReviewed({ decision: 'approved', result: res?.provision_result || res });
      }
    } catch (err) {
      toast({
        title: ar ? 'تعذر تنفيذ إجراء التأمين' : 'Deposit action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDepositBusy('');
    }
  };

  const handleReviewDecision = async (decision) => {
    if (!offer || reviewing) return;
    if (decision === 'rejected' && !reviewNote.trim()) {
      toast({
        title: ar ? 'يرجى كتابة سبب الرفض أو التعديلات المطلوبة' : 'Rejection reason is required',
        variant: 'destructive',
      });
      return;
    }
    if (decision === 'approved' && requireDeposit) {
      const amt = Number(depositAmountUsd);
      if (!Number.isFinite(amt) || amt < 10 || amt > 50000) {
        toast({
          title: ar ? 'مبلغ التأمين يجب أن يكون بين \$10 و \$50,000' : 'Deposit amount must be between $10 and $50,000',
          variant: 'destructive',
        });
        return;
      }
    }
    setReviewing(true);
    try {
      const res = await adminReviewPartnerOffer({
        offerId: offer.id,
        decision,
        adminNote: reviewNote.trim(),
        autoProvision,
        requireDeposit: decision === 'approved' && requireDeposit,
        depositAmountUsd: decision === 'approved' && requireDeposit ? Number(depositAmountUsd) : null,
        depositDueDays: Number(depositDueDays) || 14,
        depositNote: depositNote.trim(),
      });
      toast({
        title:
          decision === 'approved'
            ? res?.awaiting_deposit
              ? ar
                ? 'تم الاعتماد المبدئي وإرسال طلب سداد التأمين للوكيل!'
                : 'Preliminarily approved — security deposit request sent!'
              : ar
                ? res.provisioned_entity_id
                  ? 'تم الاعتماد وتفعيل الحساب/الكيان تلقائياً!'
                  : 'تم اعتماد الطلب بنجاح'
                : res.provisioned_entity_id
                  ? 'Approved & entity provisioned!'
                  : 'Application approved'
            : decision === 'rejected'
              ? ar
                ? 'تم طلب تعديلات وإبلاغ مقدم الطلب'
                : 'Revision requested and applicant notified'
              : ar
                ? 'تم إلغاء العرض'
                : 'Offer cancelled',
      });
      onClose?.();
      if (typeof onReviewed === 'function') {
        await onReviewed({ decision, result: res });
      }
    } catch (err) {
      const code = String(err?.message || '').trim();
      const friendlyMessages = {
        invalid_deposit_amount: ar
          ? 'مبلغ التأمين يجب أن يكون بين \$10 و \$50,000.'
          : 'Deposit amount must be between $10 and $50,000.',
        agency_name_already_exists: ar
          ? 'يوجد بالفعل وكالة نشطة بنفس هذا الاسم. غيّر الاسم أو عطّل خيار التفعيل التلقائي للتعامل معها يدوياً.'
          : 'An active agency already exists with this name. Rename it or disable auto-provisioning to handle manually.',
        owner_already_in_family: ar
          ? 'مقدّم الطلب منضم بالفعل إلى عائلة/وكالة أخرى حالياً. يجب خروجه منها أولاً أو تعطيل التفعيل التلقائي.'
          : 'This applicant is currently a member of another active family/agency. They must leave first or disable auto-provisioning.',
        rejection_reason_required: ar
          ? 'يرجى كتابة سبب الرفض أو التعديلات المطلوبة.'
          : 'Rejection reason is required.',
        already_approved: ar
          ? 'تم اعتماد هذا الطلب مسبقاً.'
          : 'This application has already been approved.',
        live_camera_selfie_required: ar
          ? 'يجب التقاط صورة السيلفي مع الهوية عبر كاميرا فامو المباشرة.'
          : 'A live selfie captured via the FAMO camera is required.',
        recipient_required: ar
          ? 'الدعوة المباشرة لحساب مستخدم (#ID) إلزامية.'
          : 'A direct FAMO recipient user (#ID) is required.',
        recipient_not_existing_partner: ar
          ? 'هذا المستخدم لا يملك شراكة قائمة حالياً. استخدم دعوة شريك جديد بدلاً من ذلك.'
          : 'This user has no active existing partnership. Send a New Partner offer instead.',
        partner_already_has_capability: ar
          ? 'الشريك يملك هذا النشاط بالفعل.'
          : 'This partner already has the requested capability.',
        partner_belongs_to_another_division: ar
          ? 'هذا الشريك تابع لإدارة إقليمية أخرى.'
          : 'This partner belongs to a different Regional Division.',
        expected_members_required: ar
          ? 'عدد الأعضاء المتوقع في الشهر الأول مطلوب.'
          : 'Expected Month-1 members count is required.',
        payment_methods_required: ar
          ? 'وسائل الدفع لإرسال واستقبال العمليات مطلوبة.'
          : 'Payment methods for sending & receiving payments are required.',
      };
      toast({
        title: ar ? 'فشل تنفيذ القرار' : 'Review action failed',
        description: friendlyMessages[code] || err?.message,
        variant: 'destructive',
      });
    } finally {
      setReviewing(false);
    }
  };

  return (
    <Dialog open={Boolean(open && offer)} onOpenChange={(o) => !o && !reviewing && onClose?.()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>
              {offer?.offer_mode === 'upgrade'
                ? ar
                  ? 'مراجعة طلب ترقية / دمج شراكة'
                  : 'Review Partner Upgrade / Merge Request'
                : ar
                  ? 'مراجعة عرض وطلب الشراكة'
                  : 'Review Partner Offer & Application'}
            </span>
            {offer?.offer_mode === 'upgrade' && (
              <Badge
                variant="outline"
                className="border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200 gap-1"
              >
                <Layers className="w-3 h-3" />
                {ar ? 'ترقية / دمج' : 'Upgrade / Merge'}
              </Badge>
            )}
            {offer && (
              <Badge variant="outline" className={STATUS_BADGE[offer.status] || ''}>
                {statusLabel(offer.status)}
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        {offer && (
          <div className="space-y-5 py-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
              <div className="space-y-0.5">
                <div className="font-bold">
                  {offer.recipient_profile?.name || offer.recipient_name || (ar ? 'دعوة شراكة' : 'Partner Offer')}
                </div>
                <div className="text-xs text-slate-500" dir="ltr">
                  #{offer.applicant_data?.applicant_profile_id || offer.recipient_profile?.profile_id || offer.recipient_profile_id || '—'}
                </div>
              </div>
              <PartnerTypeBadge partnerType={offer.partner_type} locale={locale} />
            </div>

            {offer.offer_mode === 'upgrade' && (
              <div className="rounded-lg border border-purple-200 bg-purple-50/80 dark:border-purple-800 dark:bg-purple-950/40 px-3 py-2.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-purple-900 dark:text-purple-100 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-purple-600" />
                    {ar ? 'طلب ترقية / دمج على كيان قائم' : 'Upgrade / Merge on Existing Partner'}
                  </span>
                  <Badge
                    variant="outline"
                    className="border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200 text-[10px]"
                  >
                    <ShieldCheck className="w-3 h-3 me-1" />
                    {ar ? 'هوية موثقة مسبقاً' : 'KYC Pre-Verified'}
                  </Badge>
                </div>
                {offer.existing_partner_snapshot?.agency?.name && (
                  <div className="text-purple-800 dark:text-purple-200">
                    {ar ? 'الوكالة الحالية:' : 'Current Agency:'}{' '}
                    <strong>{offer.existing_partner_snapshot.agency.name}</strong> (
                    #{offer.existing_partner_snapshot.agency.agency_code} · {offer.existing_partner_snapshot.agency.agency_type})
                  </div>
                )}
                {offer.existing_partner_snapshot?.recharge_agent?.name && (
                  <div className="text-emerald-800 dark:text-emerald-300">
                    {ar ? 'وكيل الشحن الحالي:' : 'Current Recharge Agent:'}{' '}
                    <strong>{offer.existing_partner_snapshot.recharge_agent.name}</strong>
                  </div>
                )}
              </div>
            )}

            {offer.source_division?.name && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-xs text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200 flex items-center gap-2">
                <Globe className="w-4 h-4 shrink-0 text-indigo-600" />
                <span>
                  {ar
                    ? `مرشَّح بواسطة الإدارة الإقليمية "${offer.source_division.name}" (${offer.source_division.region_code}). عند الاعتماد سيُلتحق الكيان تلقائياً بهذه الإدارة.`
                    : `Recruited by Regional Division "${offer.source_division.name}" (${offer.source_division.region_code}). Approving will automatically link this partner to that division.`}
                </span>
              </div>
            )}

            {/* Applicant Submitted Data */}
            {offer.applicant_data && Object.keys(offer.applicant_data).length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs">
                {[
                  [
                    ar ? 'رقم حساب فامو (#ID)' : 'FAMO Account #ID',
                    offer.applicant_data.applicant_profile_id ||
                      offer.recipient_profile?.profile_id ||
                      offer.recipient_profile_id,
                  ],
                  [ar ? 'الاسم القانوني' : 'Full Legal Name', offer.applicant_data.full_name],
                  [ar ? 'الاسم المقترح للكيان' : 'Proposed Entity Name', offer.applicant_data.entity_name],
                  [ar ? 'الدولة' : 'Country', offer.applicant_data.country_code],
                  [ar ? 'المدينة' : 'City', offer.applicant_data.city],
                  [ar ? 'الهاتف / واتساب' : 'Phone / WhatsApp', offer.applicant_data.phone],
                  [ar ? 'البريد الإلكتروني' : 'Email', offer.applicant_data.email],
                  [ar ? 'سنوات الخبرة' : 'Experience', offer.applicant_data.experience_years],
                  [ar ? 'حجم الشبكة/الفريق' : 'Network Size', offer.applicant_data.network_size],
                  [ar ? 'طريقة التسوية' : 'Payout Method', offer.applicant_data.payout_method],
                  [ar ? 'وسائل الدفع' : 'Payment Methods', offer.applicant_data.payment_methods_supported],
                  [ar ? 'رمز الإقليم' : 'Region Code', offer.applicant_data.region_code],
                  [ar ? 'الرابط/سابقة الأعمال' : 'Portfolio URL', offer.applicant_data.portfolio_url],
                  [ar ? 'عدد الأعضاء المتوقع (الشهر الأول)' : 'Expected Month-1 Members', offer.applicant_data.expected_first_month_members],
                  [ar ? 'عدد المضيفين النشطين المتوقع' : 'Expected Active Hosts', offer.applicant_data.expected_active_hosts],
                  [ar ? 'التخصص الأساسي' : 'Primary Specialty', offer.applicant_data.specialty_tag],
                  [ar ? 'وسائل دفع الإعلانات (إرسال/استقبال)' : 'Ad Payment Methods (Send/Receive)', offer.applicant_data.ad_payment_methods],
                  [ar ? 'الخدمات الإعلانية المقدّمة' : 'Ad Services Offered', offer.applicant_data.ad_services_offered],
                  [ar ? 'الحملات الشهرية المتوقعة' : 'Expected Monthly Campaigns', offer.applicant_data.expected_monthly_campaigns],
                  [ar ? 'حجم التداول الشهري المتوقع (USD)' : 'Expected Monthly Volume (USD)', offer.applicant_data.expected_monthly_volume_usd],
                  [ar ? 'ساعات العمل والتواجد' : 'Working Hours', offer.applicant_data.working_hours],
                ]
                  .filter(([, val]) => Boolean(val))
                  .map(([label, val], idx) => (
                    <div key={idx}>
                      <div className="text-slate-500 dark:text-slate-400">{label}</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {String(val)}
                      </div>
                    </div>
                  ))}
                {offer.applicant_data.notes && (
                  <div className="sm:col-span-2 pt-2 border-t dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">
                      {ar ? 'ملاحظات المتقدم' : 'Applicant Notes'}
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {offer.applicant_data.notes}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500">
                <Clock className="w-4 h-4 mx-auto mb-1" />
                {ar ? 'لم يقم المستلم بتعبئة النموذج وإرساله بعد.' : 'Recipient has not submitted the form yet.'}
              </div>
            )}

            {/* Uploaded KYC / Verification Documents */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {ar ? 'مستندات التوثيق المرفقة' : 'Attached Verification Documents'}
              </h3>
              {loadingDocUrls ? (
                <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              ) : !Array.isArray(offer.document_paths) || offer.document_paths.length === 0 ? (
                <p className="text-xs text-slate-500">{ar ? 'لا توجد مستندات مرفوعة.' : 'No documents uploaded.'}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {offer.document_paths.map((doc, idx) => {
                    const signedUrl = signedDocUrls[doc.path];
                    const isImg = String(doc.mime_type || '').startsWith('image/');
                    return (
                      <div
                        key={`${doc.path}-${idx}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 bg-slate-50/50 dark:bg-slate-950/40"
                      >
                        {signedUrl && isImg && (
                          <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                            <img
                              src={signedUrl}
                              alt={doc.file_name || doc.doc_type}
                              className="w-full h-36 object-cover rounded-lg border dark:border-slate-800"
                            />
                          </a>
                        )}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate font-medium">{doc.file_name || doc.doc_type}</span>
                            {String(doc.captured_via || '').toLowerCase() === 'famo_live_camera' && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 shrink-0"
                              >
                                <ShieldCheck className="w-3 h-3 me-1" />
                                {ar ? 'كاميرا فامو' : 'FAMO Live Camera'}
                              </Badge>
                            )}
                          </div>
                          {signedUrl && (
                            <Button asChild variant="outline" size="sm" className="h-7 px-2 shrink-0 gap-1">
                              <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="w-3 h-3" />
                                {ar ? 'فتح' : 'Open'}
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Security Deposit Card (when awaiting_deposit or deposit exists) */}
            {offer.security_deposit && (
              <div className="rounded-xl border border-violet-300 bg-violet-50/70 dark:border-violet-800 dark:bg-violet-950/35 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-violet-950 dark:text-violet-100 flex items-center gap-1.5">
                    <Landmark className="w-4 h-4 text-violet-600" />
                    {ar ? 'طلب التأمين المالي المسترد' : 'Refundable Security Deposit'}
                  </div>
                  <Badge variant="outline" className="text-[10px] border-violet-400 bg-white/80 dark:bg-slate-900">
                    {offer.security_deposit.status} · <span dir="ltr">{offer.security_deposit.reference_code}</span>
                  </Badge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div>
                    <div className="text-slate-500">{ar ? 'صافي التأمين' : 'Net Deposit'}</div>
                    <div className="font-extrabold text-sm text-violet-900 dark:text-violet-100" dir="ltr">
                      ${Number(offer.security_deposit.net_deposit_usd || 0).toFixed(2)} USD
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{ar ? 'المهلة' : 'Due Date'}</div>
                    <div className="font-semibold">
                      {offer.security_deposit.due_at
                        ? new Date(offer.security_deposit.due_at).toLocaleDateString()
                        : '—'}
                    </div>
                  </div>
                  {offer.security_deposit.bank_transfer_reference && (
                    <div>
                      <div className="text-slate-500">{ar ? 'مرجع التحويل' : 'Bank Ref'}</div>
                      <div className="font-mono font-semibold" dir="ltr">
                        {offer.security_deposit.bank_transfer_reference}
                      </div>
                    </div>
                  )}
                </div>
                {bankProofUrl && (
                  <a
                    href={bankProofUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-semibold hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {ar ? 'معاينة إيصال التحويل البنكي' : 'View Bank Transfer Receipt'}
                  </a>
                )}
                {['awaiting_payment', 'proof_submitted'].includes(offer.security_deposit.status) && (
                  <div className="space-y-2 pt-2 border-t border-violet-200 dark:border-violet-800">
                    <Textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder={
                        ar
                          ? 'سبب الإعفاء / ملاحظة تأكيد التحويل البنكي (اختياري)...'
                          : 'Waiver reason / bank confirmation note (optional)...'
                      }
                      className="bg-white dark:bg-slate-950"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(depositBusy)}
                        onClick={() => handleDepositAction('confirm_bank_payment')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      >
                        {depositBusy === 'confirm_bank_payment' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {ar ? 'تأكيد التحويل وتفعيل الوكالة' : 'Confirm Bank Payment & Activate'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(depositBusy)}
                        onClick={() => handleDepositAction('waive_and_activate')}
                        className="border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 gap-1.5"
                      >
                        {depositBusy === 'waive_and_activate' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        {ar ? 'إلغاء التأمين والتفعيل يدوياً' : 'Waive Deposit & Activate Manually'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Admin Review Controls */}
            {['submitted', 'sent', 'viewed', 'rejected'].includes(offer.status) && (
              <div className="space-y-3 pt-3 border-t dark:border-slate-800">
                <div className="space-y-1.5">
                  <Label>
                    {ar
                      ? 'ملاحظة الإدارة (إلزامية عند الرفض / طلب التعديل)'
                      : 'Admin Review Note (required to reject)'}
                  </Label>
                  <Textarea
                    rows={2}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    disabled={reviewing}
                  />
                </div>
                {offer.status === 'submitted' && offer.recipient_user_id && (
                  <>
                    {/* Optional Refundable Security Deposit (available for ALL 5 partner types) */}
                    <div className="rounded-xl border border-violet-200 bg-violet-50/40 dark:border-violet-800/80 dark:bg-violet-950/25 p-3 space-y-3">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <div className="space-y-0.5">
                          <span className="text-xs font-bold text-violet-950 dark:text-violet-100 flex items-center gap-1.5">
                            <Landmark className="w-3.5 h-3.5 text-violet-600" />
                            {ar
                              ? 'طلب تأمين مالي مسترد قبل التفعيل (اختياري)'
                              : 'Require Refundable Security Deposit Before Activation (Optional)'}
                          </span>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            {ar
                              ? 'عند التفعيل يُعتمد الطلب مبدئياً ويُرسل للوكيل رابط سداد التأمين، وتتفعّل الوكالة تلقائياً فور الدفع.'
                              : 'Marks the application preliminarily approved and sends a deposit payment request. Auto-activates upon payment.'}
                          </p>
                        </div>
                        <Switch
                          checked={requireDeposit}
                          onCheckedChange={setRequireDeposit}
                          disabled={reviewing}
                        />
                      </label>

                      {requireDeposit && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-violet-200/80 dark:border-violet-800">
                          <div className="space-y-1">
                            <Label className="text-xs">
                              {ar ? 'صافي مبلغ التأمين (USD) *' : 'Net Deposit Amount (USD) *'}
                            </Label>
                            <Input
                              type="number"
                              min={10}
                              max={50000}
                              step="1"
                              dir="ltr"
                              value={depositAmountUsd}
                              onChange={(e) => setDepositAmountUsd(e.target.value)}
                              placeholder="500"
                              className="bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">
                              {ar ? 'مهلة السداد (أيام)' : 'Payment Deadline (days)'}
                            </Label>
                            <Input
                              type="number"
                              min={1}
                              max={90}
                              dir="ltr"
                              value={depositDueDays}
                              onChange={(e) => setDepositDueDays(e.target.value)}
                              className="bg-white dark:bg-slate-950"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <Label className="text-xs">
                              {ar ? 'ملاحظة أو شرط إضافي للتأمين (اختياري)' : 'Deposit Terms / Note (optional)'}
                            </Label>
                            <Input
                              value={depositNote}
                              onChange={(e) => setDepositNote(e.target.value)}
                              placeholder={
                                ar
                                  ? 'مثال: يُحفظ في الحساب البنكي المخصص ويُسترد عند إنهاء الشراكة...'
                                  : 'e.g. Held in dedicated reserve account; refundable upon closure...'
                              }
                              className="bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {!requireDeposit && (
                      <label className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/30 px-3 py-2 cursor-pointer">
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          {ar
                            ? 'إنشاء وتفعيل الوكالة / وكيل الشحن / الإدارة الإقليمية تلقائياً عند الاعتماد'
                            : 'Auto-create & activate the Agency / Recharge Agent / Regional Division on approval'}
                        </span>
                        <Switch checked={autoProvision} onCheckedChange={setAutoProvision} disabled={reviewing} />
                      </label>
                    )}
                  </>
                )}
              </div>
            )}

            {offer.provisioned_entity_id && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                {ar ? 'تم التفعيل تلقائياً:' : 'Auto-provisioned:'} {offer.provisioned_entity_type} (
                <span dir="ltr">{offer.provisioned_entity_id}</span>)
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => window.open(`/partner-offer/${offer?.token}`, '_blank')}
            className="gap-1.5 me-auto"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {ar ? 'فتح صفحة العرض' : 'Open Offer Page'}
          </Button>
          {offer && ['sent', 'viewed', 'submitted', 'rejected'].includes(offer.status) && (
            <>
              <Button
                type="button"
                variant="ghost"
                disabled={reviewing}
                onClick={() => handleReviewDecision('cancelled')}
              >
                {ar ? 'إلغاء العرض' : 'Cancel Offer'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={reviewing}
                onClick={() => handleReviewDecision('rejected')}
                className="gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                {ar ? 'طلب تعديل / رفض' : 'Reject / Revise'}
              </Button>
              <Button
                type="button"
                disabled={reviewing}
                onClick={() => handleReviewDecision('approved')}
                className={
                  requireDeposit
                    ? 'bg-violet-600 hover:bg-violet-700 text-white gap-1.5'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5'
                }
              >
                {reviewing ? <Loader2 className="w-4 h-4 animate-spin" /> : requireDeposit ? <Landmark className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                {requireDeposit
                  ? ar
                    ? `اعتماد وطلب تأمين (\$${depositAmountUsd || 0})`
                    : `Approve & Request Deposit ($${depositAmountUsd || 0})`
                  : ar
                    ? 'اعتماد وتفعيل'
                    : 'Approve & Activate'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

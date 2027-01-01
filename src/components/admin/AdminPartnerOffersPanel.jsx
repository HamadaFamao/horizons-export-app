import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Layers,
  Loader2,
  Megaphone,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  Users,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';
import PartnerPolicyDocument, { PartnerTypeBadge } from '@/components/partner/PartnerPolicyDocument';
import {
  PARTNER_OFFER_TYPES,
  PARTNER_OFFER_TYPE_LIST,
  adminCreatePartnerOffer,
  adminListPartnerOffers,
  adminReviewPartnerOffer,
  buildOfferInviteMessage,
  createSignedOfferDocumentUrl,
  getPartnerPolicySpec,
  isArabicLocale,
} from '@/lib/agencyPoliciesRegistry';

const STATUS_BADGE = {
  sent: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800',
  viewed: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
  expired: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const TYPE_ICON = {
  [PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT]: Users,
  [PARTNER_OFFER_TYPES.AD_AGENCY]: Megaphone,
  [PARTNER_OFFER_TYPES.HYBRID]: Layers,
  [PARTNER_OFFER_TYPES.RECHARGE_AGENT]: Store,
  [PARTNER_OFFER_TYPES.REGIONAL_DIVISION]: Globe,
};

export default function AdminPartnerOffersPanel({
  refreshSignal = 0,
  openSendRequest = 0,
  initialReviewOfferId = null,
  onInitialReviewHandled = null,
  onOffersCountChange = null,
  onEntityProvisioned = null,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const ar = isArabicLocale(locale);
  const { toast } = useToast();

  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const [liveConfig, setLiveConfig] = useState({});
  const [payoutTiers, setPayoutTiers] = useState([]);

  // Policy Preview Modal
  const [previewType, setPreviewType] = useState(null);
  const [previewLang, setPreviewLang] = useState(ar ? 'ar' : 'en');

  // Send Offer Modal
  const [sendOpen, setSendOpen] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [sending, setSending] = useState(false);
  const [recipientUser, setRecipientUser] = useState(null);
  const [sendForm, setSendForm] = useState({
    partner_type: PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
    offer_language: 'en',
    offer_title: '',
    expires_days: '30',
    send_dm: true,
    custom_referral_rate_pct: '',
    custom_ad_commission_pct: '',
    family_ad_rate_pct: '',
    recharge_volume_rate_pct: '',
    region_code: '',
    country_codes_text: '',
    note: '',
  });

  // Review Offer Modal
  const [reviewOffer, setReviewOffer] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [autoProvision, setAutoProvision] = useState(true);
  const [reviewing, setReviewing] = useState(false);
  const [signedDocUrls, setSignedDocUrls] = useState({});
  const [loadingDocUrls, setLoadingDocUrls] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const [{ data: cfgRow }, { data: tiers }] = await Promise.all([
        supabase.from('phase6_platform_config').select('config').limit(1).maybeSingle(),
        supabase.from('agency_payout_tiers').select('*').eq('is_active', true).order('min_gems', { ascending: true }),
      ]);
      setLiveConfig(cfgRow?.config || {});
      setPayoutTiers(Array.isArray(tiers) ? tiers : []);
    } catch (err) {
      console.warn('Failed to load live partner config:', err);
    }
  }, []);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await adminListPartnerOffers({ status: 'all', partnerType: 'all' });
      setOffers(rows);
      if (typeof onOffersCountChange === 'function') {
        const submittedCount = rows.filter((r) => r.status === 'submitted').length;
        onOffersCountChange(submittedCount, rows.length);
      }
    } catch (err) {
      toast({
        title: ar ? 'تعذر تحميل العروض والطلبات' : 'Failed to load partner offers',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [ar, onOffersCountChange, toast]);

  useEffect(() => {
    loadConfig();
    loadOffers();
  }, [loadConfig, loadOffers, refreshSignal]);

  useEffect(() => {
    if (openSendRequest > 0) {
      openSendModal(PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT);
    }
  }, [openSendRequest]);

  useEffect(() => {
    if (!initialReviewOfferId || loading || offers.length === 0) return;
    const match = offers.find((o) => o.id === initialReviewOfferId);
    if (match) {
      openReviewModal(match);
      if (typeof onInitialReviewHandled === 'function') {
        onInitialReviewHandled();
      }
    }
  }, [initialReviewOfferId, loading, offers, onInitialReviewHandled]);

  const openSendModal = (partnerType) => {
    setSendResult(null);
    setRecipientUser(null);
    setSendForm({
      partner_type: partnerType || PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
      offer_language: 'en',
      offer_title: '',
      expires_days: '30',
      send_dm: true,
      custom_referral_rate_pct: '',
      custom_ad_commission_pct: '',
      family_ad_rate_pct: '',
      recharge_volume_rate_pct: '',
      region_code: '',
      country_codes_text: '',
      note: '',
    });
    setSendOpen(true);
  };

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: ar ? 'تم نسخ الرابط' : 'Link copied' });
    } catch {
      toast({ title: ar ? 'انسخ الرابط يدوياً' : 'Copy manually', description: text });
    }
  };

  const handleSendOffer = async (e) => {
    e.preventDefault();
    if (sending) return;
    if (!recipientUser?.id && !recipientUser?.profile_id) {
      toast({
        title: ar ? 'اختر حساب المستخدم المستلم (#ID)' : 'Select a recipient FAMO user (#ID)',
        variant: 'destructive',
      });
      return;
    }

    const customTerms = {};
    if (sendForm.custom_referral_rate_pct.trim() !== '') {
      customTerms.custom_referral_rate_pct = Number(sendForm.custom_referral_rate_pct);
    }
    if (sendForm.custom_ad_commission_pct.trim() !== '') {
      customTerms.custom_ad_commission_pct = Number(sendForm.custom_ad_commission_pct);
    }
    if (sendForm.family_ad_rate_pct.trim() !== '') {
      customTerms.family_ad_rate_pct = Number(sendForm.family_ad_rate_pct);
    }
    if (sendForm.recharge_volume_rate_pct.trim() !== '') {
      customTerms.recharge_volume_rate_pct = Number(sendForm.recharge_volume_rate_pct);
    }
    if (sendForm.region_code.trim()) {
      customTerms.region_code = sendForm.region_code.trim().toUpperCase();
    }
    if (sendForm.country_codes_text.trim()) {
      customTerms.country_codes = sendForm.country_codes_text
        .split(/[,\s]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
    }
    if (sendForm.note.trim()) {
      customTerms.note = sendForm.note.trim();
    }

    const expiresDays = Math.min(Math.max(Number(sendForm.expires_days) || 30, 1), 180);

    // Pre-build localized message body with placeholder token replaced on server (or let server append URL)
    const previewMsg = buildOfferInviteMessage({
      partnerType: sendForm.partner_type,
      offerTitle: sendForm.offer_title.trim() || undefined,
      inviteUrl: '',
      locale: sendForm.offer_language,
      liveConfig,
      customTerms,
      recipientName: recipientUser?.name || '',
      expiresDays,
    }).trim();

    setSending(true);
    try {
      const res = await adminCreatePartnerOffer({
        partner_type: sendForm.partner_type,
        recipient_user_id: recipientUser?.id || null,
        recipient_profile_id: recipientUser?.profile_id || null,
        offer_title: sendForm.offer_title.trim() || null,
        offer_language: sendForm.offer_language,
        custom_terms: customTerms,
        expires_days: expiresDays,
        send_dm: Boolean(sendForm.send_dm),
        dm_body: previewMsg,
      });
      setSendResult(res);
      toast({
        title: ar ? 'تم إنشاء وإرسال العرض بنجاح' : 'Partner offer created & sent',
        description:
          res.dm_sent && res.system_message_sent
            ? ar
              ? 'تم التسليم في الرسائل الخاصة + رسائل فامو الرسمية + الإشعارات.'
              : 'Delivered via private DM, FAMO System Inbox & Notification.'
            : res.system_message_sent
              ? ar
                ? 'تم التسليم في رسائل فامو الرسمية والإشعارات (الرابط جاهز للنسخ).'
                : 'Delivered via FAMO System Inbox & Notification (link ready to copy).'
              : ar
                ? 'تم إنشاء الرابط الخاص بنجاح.'
                : 'Private invite link generated.',
      });
      await loadOffers();
    } catch (err) {
      toast({
        title: ar ? 'تعذر إنشاء العرض' : 'Failed to create offer',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  const openReviewModal = async (offer) => {
    setReviewOffer(offer);
    setReviewNote(offer?.admin_note || '');
    setAutoProvision(true);
    setSignedDocUrls({});
    const docs = Array.isArray(offer?.document_paths) ? offer.document_paths : [];
    if (docs.length > 0) {
      setLoadingDocUrls(true);
      const map = {};
      await Promise.all(
        docs.map(async (doc) => {
          try {
            const url = await createSignedOfferDocumentUrl(doc.path);
            if (url) map[doc.path] = url;
          } catch {
            // Keep document visible even if preview URL fails
          }
        })
      );
      setSignedDocUrls(map);
      setLoadingDocUrls(false);
    }
  };

  const handleReviewDecision = async (decision) => {
    if (!reviewOffer || reviewing) return;
    if (decision === 'rejected' && !reviewNote.trim()) {
      toast({
        title: ar ? 'يرجى كتابة سبب الرفض أو التعديلات المطلوبة' : 'Rejection reason is required',
        variant: 'destructive',
      });
      return;
    }
    setReviewing(true);
    try {
      const res = await adminReviewPartnerOffer({
        offerId: reviewOffer.id,
        decision,
        adminNote: reviewNote.trim(),
        autoProvision,
      });
      toast({
        title:
          decision === 'approved'
            ? ar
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
      setReviewOffer(null);
      await loadOffers();
      if (decision === 'approved' && typeof onEntityProvisioned === 'function') {
        onEntityProvisioned(res);
      }
    } catch (err) {
      const code = String(err?.message || '').trim();
      const friendlyMessages = {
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

  const filteredOffers = useMemo(() => {
    return offers.filter((o) => {
      if (statusFilter === 'open' && !['sent', 'viewed'].includes(o.status)) return false;
      if (statusFilter !== 'all' && statusFilter !== 'open' && o.status !== statusFilter) return false;
      if (typeFilter !== 'all' && o.partner_type !== typeFilter) return false;
      return true;
    });
  }, [offers, statusFilter, typeFilter]);

  const counts = useMemo(
    () => ({
      all: offers.length,
      submitted: offers.filter((o) => o.status === 'submitted').length,
      open: offers.filter((o) => ['sent', 'viewed'].includes(o.status)).length,
      approved: offers.filter((o) => o.status === 'approved').length,
      rejected: offers.filter((o) => o.status === 'rejected').length,
    }),
    [offers]
  );

  const statusLabel = (s) => {
    const labels = ar
      ? {
          sent: 'تم الإرسال',
          viewed: 'تمت المشاهدة',
          submitted: 'مُقدَّم للمراجعة',
          approved: 'معتمد',
          rejected: 'مطلوب تعديل',
          expired: 'منتهي',
          cancelled: 'ملغى',
        }
      : {
          sent: 'Sent',
          viewed: 'Viewed',
          submitted: 'Submitted',
          approved: 'Approved',
          rejected: 'Rejected',
          expired: 'Expired',
          cancelled: 'Cancelled',
        };
    return labels[s] || s;
  };

  return (
    <div className="space-y-6">
      {/* Section A: Policy Templates for All 5 Intermediary Types */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {ar
                ? 'نماذج السياسات والعروض الرسمية (جميع أنواع الوكالات والإدارات)'
                : 'Official Policy Brochures & Offer Forms (All 5 Partner Types)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ar
                ? 'استعرض أو اطبع سياسة كل نوع بنسب العمولات الحية، أو أرسلها مباشرة للوكيل المرتقب في رسالة خاصة لتعبئة البيانات ورفع مستندات التوثيق.'
                : 'Preview/print each partner type policy with live commission rates, or send an interactive application & KYC form straight to a prospective partner via private message.'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { loadConfig(); loadOffers(); }} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            {ar ? 'تحديث' : 'Refresh'}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {PARTNER_OFFER_TYPE_LIST.map((typeKey) => {
            const spec = getPartnerPolicySpec(typeKey, {
              locale,
              liveConfig,
              payoutTiers,
            });
            const Icon = TYPE_ICON[typeKey] || FileText;
            return (
              <div
                key={typeKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">
                          {spec.label}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{spec.badge}</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {spec.commissionHighlights.slice(0, 2).map((h, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 px-2.5 py-1.5"
                      >
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{h.label}</div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{h.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1 gap-1.5"
                    onClick={() => {
                      setPreviewLang(ar ? 'ar' : 'en');
                      setPreviewType(typeKey);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {ar ? 'عرض وطباعة' : 'View / Print'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                    onClick={() => openSendModal(typeKey)}
                  >
                    <Send className="w-3.5 h-3.5" />
                    {ar ? 'إرسال عرض' : 'Send Offer'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section B: Sent Offers & Submitted Applications Queue */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `${ar ? 'الكل' : 'All'} (${counts.all})` },
              { id: 'submitted', label: `${ar ? 'طلبات للمراجعة' : 'Submitted'} (${counts.submitted})` },
              { id: 'open', label: `${ar ? 'مرسل / مشاهد' : 'Sent / Viewed'} (${counts.open})` },
              { id: 'approved', label: `${ar ? 'معتمد' : 'Approved'} (${counts.approved})` },
              { id: 'rejected', label: `${ar ? 'مطلوب تعديل' : 'Rejected'} (${counts.rejected})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                  statusFilter === pill.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : pill.id === 'submitted' && counts.submitted > 0
                      ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[210px] dark:bg-slate-900 dark:border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
              <SelectItem value="all">{ar ? 'جميع الأنواع' : 'All Partner Types'}</SelectItem>
              {PARTNER_OFFER_TYPE_LIST.map((tk) => (
                <SelectItem key={tk} value={tk}>
                  {getPartnerPolicySpec(tk, { locale }).shortLabel}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="dark:border-slate-800">
                <TableHead className="text-start">{ar ? 'المستلم' : 'Recipient'}</TableHead>
                <TableHead className="text-start">{ar ? 'نوع الشراكة' : 'Partner Type'}</TableHead>
                <TableHead className="text-start">{ar ? 'الاسم المقترح' : 'Proposed Entity'}</TableHead>
                <TableHead className="text-start">{ar ? 'الحالة' : 'Status'}</TableHead>
                <TableHead className="text-start">{ar ? 'المستندات' : 'Docs'}</TableHead>
                <TableHead className="text-start">{ar ? 'التاريخ' : 'Updated'}</TableHead>
                <TableHead className="text-start">{ar ? 'إجراءات' : 'Actions'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8">
                    <Loader2 className="mx-auto animate-spin text-indigo-600" />
                  </TableCell>
                </TableRow>
              ) : filteredOffers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-sm text-slate-500 dark:text-slate-400">
                    {ar ? 'لا توجد عروض أو طلبات في هذا التصنيف بعد.' : 'No partner offers or applications yet.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredOffers.map((offer) => {
                  const docsCount = Array.isArray(offer.document_paths) ? offer.document_paths.length : 0;
                  const entityName = offer.applicant_data?.entity_name || '—';
                  return (
                    <TableRow key={offer.id} className="dark:border-slate-800">
                      <TableCell>
                        {offer.recipient_profile || offer.recipient_name ? (
                          <div className="text-xs">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {offer.recipient_profile?.name || offer.recipient_name}
                            </div>
                            <div className="text-slate-400" dir="ltr">
                              #{offer.recipient_profile?.profile_id || offer.recipient_profile_id || '—'}
                            </div>
                          </div>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {ar ? 'رابط مفتوح' : 'Open Link'}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <PartnerTypeBadge partnerType={offer.partner_type} locale={locale} short />
                          {offer.source_division?.name && (
                            <Badge
                              variant="outline"
                              className="text-[10px] border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 block w-fit"
                            >
                              {ar ? 'ترشيح:' : 'Recruited by:'} {offer.source_division.name}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {entityName}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={STATUS_BADGE[offer.status] || ''}>
                          {statusLabel(offer.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {docsCount}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                        {offer.submitted_at
                          ? new Date(offer.submitted_at).toLocaleDateString()
                          : new Date(offer.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopy(offer.invite_url || `https://getfamo.com/partner-offer/${offer.token}`)}
                            title={ar ? 'نسخ رابط العرض' : 'Copy offer link'}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant={offer.status === 'submitted' ? 'default' : 'outline'}
                            size="sm"
                            className={offer.status === 'submitted' ? 'bg-amber-600 hover:bg-amber-700 text-white gap-1' : 'gap-1'}
                            onClick={() => openReviewModal(offer)}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {offer.status === 'submitted'
                              ? ar
                                ? 'مراجعة'
                                : 'Review'
                              : ar
                                ? 'التفاصيل'
                                : 'Inspect'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Policy Preview / Print Dialog */}
      <Dialog open={Boolean(previewType)} onOpenChange={(o) => !o && setPreviewType(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-3 sm:p-6 block dark:bg-slate-950 dark:border-slate-800">
          <DialogHeader className="print:hidden min-w-0 mb-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pe-7 min-w-0">
              <DialogTitle className="min-w-0 break-words">
                {ar ? 'معاينة وطباعة وثيقة السياسات' : 'Policy Brochure Preview & Print'}
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewLang((l) => (l === 'ar' ? 'en' : 'ar'))}
                >
                  {previewLang === 'ar' ? 'English' : 'العربية'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {ar ? 'طباعة / PDF' : 'Print / PDF'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  onClick={() => {
                    const tk = previewType;
                    setPreviewType(null);
                    openSendModal(tk);
                  }}
                >
                  <Send className="w-3.5 h-3.5" />
                  {ar ? 'إرسال هذا العرض' : 'Send This Offer'}
                </Button>
              </div>
            </div>
          </DialogHeader>
          {previewType && (
            <PartnerPolicyDocument
              partnerType={previewType}
              locale={previewLang}
              liveConfig={liveConfig}
              payoutTiers={payoutTiers}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Send Offer Modal */}
      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>
              {ar ? 'إرسال عرض سياسات ونموذج توثيق' : 'Send Partner Policy Offer & KYC Form'}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {ar
                ? 'سيتم إنشاء رابط خاص شامل الشروط ونسب العمولات وإرساله للمستلم عبر رسالة خاصة ورسائل فامو الرسمية.'
                : 'Generates a private policy & application link and delivers it via DM + FAMO System Inbox.'}
            </DialogDescription>
          </DialogHeader>

          {sendResult ? (
            <div className="space-y-4 py-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-5 h-5" />
                  {ar ? 'تم إنشاء وإرسال العرض بنجاح!' : 'Offer Created & Delivered!'}
                </div>
                <div className="text-xs text-emerald-900 dark:text-emerald-300 space-y-1">
                  <div>
                    {ar ? 'رسالة خاصة (DM):' : 'Private DM:'}{' '}
                    <strong>{sendResult.dm_sent ? (ar ? 'تم الإرسال' : 'Sent') : ar ? 'الرابط متاح للنسخ' : 'Link only'}</strong>
                  </div>
                  <div>
                    {ar ? 'رسائل فامو الرسمية:' : 'FAMO System Inbox:'}{' '}
                    <strong>{sendResult.system_message_sent ? (ar ? 'تم الإرسال' : 'Sent') : '—'}</strong>
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>{ar ? 'الرابط الخاص بالعرض والنموذج' : 'Private Offer Link'}</Label>
                <div className="flex gap-2">
                  <Input dir="ltr" readOnly value={sendResult.invite_url || ''} className="text-xs" />
                  <Button type="button" onClick={() => handleCopy(sendResult.invite_url)}>
                    <Copy className="w-4 h-4 me-1" />
                    {ar ? 'نسخ' : 'Copy'}
                  </Button>
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => window.open(`/partner-offer/${sendResult.offer?.token}`, '_blank')}
                  className="gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" />
                  {ar ? 'معاينة الصفحة' : 'Preview Page'}
                </Button>
                <Button type="button" onClick={() => setSendOpen(false)}>
                  {ar ? 'تم' : 'Done'}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSendOffer} className="space-y-4 py-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{ar ? 'نوع الوكالة / الإدارة' : 'Partner Type'}</Label>
                  <Select
                    value={sendForm.partner_type}
                    onValueChange={(v) => setSendForm((p) => ({ ...p, partner_type: v }))}
                  >
                    <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                      {PARTNER_OFFER_TYPE_LIST.map((tk) => (
                        <SelectItem key={tk} value={tk}>
                          {getPartnerPolicySpec(tk, { locale }).label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>{ar ? 'لغة العرض' : 'Offer Language'}</Label>
                  <Select
                    value={sendForm.offer_language}
                    onValueChange={(v) => setSendForm((p) => ({ ...p, offer_language: v }))}
                  >
                    <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                      <SelectItem value="ar">العربية (Arabic)</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                      <SelectItem value="both">{ar ? 'ثنائي اللغة (عربي + إنجليزي)' : 'Bilingual (AR + EN)'}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-3">
                <AdminUserLookupField
                  label={ar ? 'الوكيل المرتقب (الاسم أو #ID) *' : 'Prospective Partner (Name or #ID) *'}
                  valueUser={recipientUser}
                  disabled={sending}
                  onSelect={(u) => setRecipientUser(u)}
                />
                <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/40 dark:border-indigo-900 dark:bg-indigo-950/30 px-3 py-2">
                  <span className="text-xs font-medium text-indigo-900 dark:text-indigo-200">
                    {ar
                      ? 'إرسال العرض والرابط تلقائياً في رسالة خاصة + رسائل فامو الرسمية'
                      : 'Automatically send via private DM + FAMO System Inbox'}
                  </span>
                  <Switch
                    checked={sendForm.send_dm}
                    onCheckedChange={(v) => setSendForm((p) => ({ ...p, send_dm: v }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{ar ? 'عنوان مخصص للعرض (اختياري)' : 'Custom Offer Title (optional)'}</Label>
                  <Input
                    value={sendForm.offer_title}
                    onChange={(e) => setSendForm((p) => ({ ...p, offer_title: e.target.value }))}
                    disabled={sending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{ar ? 'صلاحية الرابط (بالأيام)' : 'Expires in (days)'}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    value={sendForm.expires_days}
                    onChange={(e) => setSendForm((p) => ({ ...p, expires_days: e.target.value }))}
                    disabled={sending}
                  />
                </div>
              </div>

              {/* Optional Custom Commission Overrides by Partner Type */}
              {['creator_management', 'hybrid'].includes(sendForm.partner_type) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {ar
                      ? 'عمولة إحالة مخصصة % (0–15، اتركه فارغاً للنسبة الافتراضية)'
                      : 'Custom Referral Rate % (0–15, blank = default)'}
                  </Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={15}
                    value={sendForm.custom_referral_rate_pct}
                    onChange={(e) => setSendForm((p) => ({ ...p, custom_referral_rate_pct: e.target.value }))}
                    placeholder={ar ? 'النسبة الافتراضية للمنصة' : 'Platform default'}
                  />
                </div>
              )}

              {['ad_agency', 'hybrid'].includes(sendForm.partner_type) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {ar
                      ? 'عمولة إعلانات مخصصة % (0–15، اتركه فارغاً للنسبة الافتراضية)'
                      : 'Custom Ad Commission % (0–15, blank = default)'}
                  </Label>
                  <Input
                    type="number"
                    step="0.5"
                    min={0}
                    max={15}
                    value={sendForm.custom_ad_commission_pct}
                    onChange={(e) => setSendForm((p) => ({ ...p, custom_ad_commission_pct: e.target.value }))}
                    placeholder={ar ? 'النسبة الافتراضية للمنصة' : 'Platform default'}
                  />
                </div>
              )}

              {sendForm.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">{ar ? 'نسبة الوكالات/الإعلانات %' : 'Family & Ad Override %'}</Label>
                    <Input
                      type="number"
                      step="0.5"
                      min={0}
                      max={15}
                      value={sendForm.family_ad_rate_pct}
                      onChange={(e) => setSendForm((p) => ({ ...p, family_ad_rate_pct: e.target.value }))}
                      placeholder={ar ? 'افتراضي 3%' : 'Default 3%'}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">{ar ? 'نسبة حجم الشحن %' : 'Recharge Volume Override %'}</Label>
                    <Input
                      type="number"
                      step="0.5"
                      min={0}
                      max={10}
                      value={sendForm.recharge_volume_rate_pct}
                      onChange={(e) => setSendForm((p) => ({ ...p, recharge_volume_rate_pct: e.target.value }))}
                      placeholder={ar ? 'افتراضي 1.5%' : 'Default 1.5%'}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">{ar ? 'رمز الإقليم (مثل GCC / MENA)' : 'Region Code'}</Label>
                    <Input
                      dir="ltr"
                      value={sendForm.region_code}
                      onChange={(e) => setSendForm((p) => ({ ...p, region_code: e.target.value }))}
                      placeholder="GCC"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">{ar ? 'رموز الدول (مفصولة بفاصلة)' : 'Country Codes (comma separated)'}</Label>
                    <Input
                      dir="ltr"
                      value={sendForm.country_codes_text}
                      onChange={(e) => setSendForm((p) => ({ ...p, country_codes_text: e.target.value }))}
                      placeholder="SA, AE, KW"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>{ar ? 'شروط أو ملاحظة خاصة تظهر داخل العرض (اختياري)' : 'Special Terms / Admin Note (optional)'}</Label>
                <Textarea
                  rows={3}
                  value={sendForm.note}
                  onChange={(e) => setSendForm((p) => ({ ...p, note: e.target.value }))}
                  disabled={sending}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setSendOpen(false)} disabled={sending}>
                  {ar ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" disabled={sending} className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {ar ? 'إرسال العرض الآن' : 'Send Offer Now'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Review Submitted Application Modal */}
      <Dialog open={Boolean(reviewOffer)} onOpenChange={(o) => !o && setReviewOffer(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{ar ? 'مراجعة عرض وطلب الشراكة' : 'Review Partner Offer & Application'}</span>
              {reviewOffer && (
                <Badge variant="outline" className={STATUS_BADGE[reviewOffer.status] || ''}>
                  {statusLabel(reviewOffer.status)}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {reviewOffer && (
            <div className="space-y-5 py-1 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                <div className="space-y-0.5">
                  <div className="font-bold">
                    {reviewOffer.recipient_profile?.name || reviewOffer.recipient_name || (ar ? 'رابط مفتوح' : 'Open Link')}
                  </div>
                  <div className="text-xs text-slate-500" dir="ltr">
                    #{reviewOffer.recipient_profile?.profile_id || reviewOffer.recipient_profile_id || '—'}
                  </div>
                </div>
                <PartnerTypeBadge partnerType={reviewOffer.partner_type} locale={locale} />
              </div>

              {reviewOffer.source_division?.name && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-xs text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200 flex items-center gap-2">
                  <Globe className="w-4 h-4 shrink-0 text-indigo-600" />
                  <span>
                    {ar
                      ? `مرشَّح بواسطة الإدارة الإقليمية "${reviewOffer.source_division.name}" (${reviewOffer.source_division.region_code}). عند الاعتماد سيُلتحق الكيان تلقائياً بهذه الإدارة.`
                      : `Recruited by Regional Division "${reviewOffer.source_division.name}" (${reviewOffer.source_division.region_code}). Approving will automatically link this partner to that division.`}
                  </span>
                </div>
              )}

              {/* Applicant Submitted Data */}
              {reviewOffer.applicant_data && Object.keys(reviewOffer.applicant_data).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs">
                  {[
                    [ar ? 'رقم حساب فامو (#ID)' : 'FAMO Account #ID', reviewOffer.applicant_data.applicant_profile_id || reviewOffer.recipient_profile?.profile_id || reviewOffer.recipient_profile_id],
                    [ar ? 'الاسم القانوني' : 'Full Legal Name', reviewOffer.applicant_data.full_name],
                    [ar ? 'الاسم المقترح للكيان' : 'Proposed Entity Name', reviewOffer.applicant_data.entity_name],
                    [ar ? 'الدولة' : 'Country', reviewOffer.applicant_data.country_code],
                    [ar ? 'المدينة' : 'City', reviewOffer.applicant_data.city],
                    [ar ? 'الهاتف / واتساب' : 'Phone / WhatsApp', reviewOffer.applicant_data.phone],
                    [ar ? 'البريد الإلكتروني' : 'Email', reviewOffer.applicant_data.email],
                    [ar ? 'سنوات الخبرة' : 'Experience', reviewOffer.applicant_data.experience_years],
                    [ar ? 'حجم الشبكة/الفريق' : 'Network Size', reviewOffer.applicant_data.network_size],
                    [ar ? 'طريقة التسوية' : 'Payout Method', reviewOffer.applicant_data.payout_method],
                    [ar ? 'وسائل الدفع' : 'Payment Methods', reviewOffer.applicant_data.payment_methods_supported],
                    [ar ? 'رمز الإقليم' : 'Region Code', reviewOffer.applicant_data.region_code],
                    [ar ? 'الرابط/سابقة الأعمال' : 'Portfolio URL', reviewOffer.applicant_data.portfolio_url],
                  ]
                    .filter(([, val]) => Boolean(val))
                    .map(([label, val], idx) => (
                      <div key={idx}>
                        <div className="text-slate-500 dark:text-slate-400">{label}</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">{String(val)}</div>
                      </div>
                    ))}
                  {reviewOffer.applicant_data.notes && (
                    <div className="sm:col-span-2 pt-2 border-t dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400">{ar ? 'ملاحظات المتقدم' : 'Applicant Notes'}</div>
                      <div className="font-medium text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                        {reviewOffer.applicant_data.notes}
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
                ) : !Array.isArray(reviewOffer.document_paths) || reviewOffer.document_paths.length === 0 ? (
                  <p className="text-xs text-slate-500">{ar ? 'لا توجد مستندات مرفوعة.' : 'No documents uploaded.'}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {reviewOffer.document_paths.map((doc, idx) => {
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

              {/* Admin Review Controls */}
              {['submitted', 'sent', 'viewed', 'rejected'].includes(reviewOffer.status) && (
                <div className="space-y-3 pt-3 border-t dark:border-slate-800">
                  <div className="space-y-1.5">
                    <Label>{ar ? 'ملاحظة الإدارة (إلزامية عند الرفض / طلب التعديل)' : 'Admin Review Note (required to reject)'}</Label>
                    <Textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      disabled={reviewing}
                    />
                  </div>
                  {reviewOffer.status === 'submitted' && reviewOffer.recipient_user_id && (
                    <label className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/30 px-3 py-2 cursor-pointer">
                      <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        {ar
                          ? 'إنشاء وتفعيل الوكالة / وكيل الشحن / الإدارة الإقليمية تلقائياً عند الاعتماد'
                          : 'Auto-create & activate the Agency / Recharge Agent / Regional Division on approval'}
                      </span>
                      <Switch checked={autoProvision} onCheckedChange={setAutoProvision} disabled={reviewing} />
                    </label>
                  )}
                </div>
              )}

              {reviewOffer.provisioned_entity_id && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                  {ar ? 'تم التفعيل تلقائياً:' : 'Auto-provisioned:'} {reviewOffer.provisioned_entity_type} (
                  <span dir="ltr">{reviewOffer.provisioned_entity_id}</span>)
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => window.open(`/partner-offer/${reviewOffer?.token}`, '_blank')}
              className="gap-1.5 me-auto"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {ar ? 'فتح صفحة العرض' : 'Open Offer Page'}
            </Button>
            {reviewOffer && ['sent', 'viewed', 'submitted', 'rejected'].includes(reviewOffer.status) && (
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
                  className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                >
                  {reviewing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {ar ? 'اعتماد وتفعيل' : 'Approve & Activate'}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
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
import PartnerOfferReviewDialog from '@/components/admin/PartnerOfferReviewDialog';
import PartnerPolicyDocument, { PartnerTypeBadge } from '@/components/partner/PartnerPolicyDocument';
import {
  PARTNER_OFFER_TYPES,
  PARTNER_OFFER_TYPE_LIST,
  adminCreatePartnerOffer,
  adminListPartnerOffers,
  buildOfferInviteMessage,
  getPartnerPolicySpec,
  isArabicLocale,
  lookupPartnerUpgradeProfile,
} from '@/lib/agencyPoliciesRegistry';
import {
  getPresentationSummaryCard,
} from '@/lib/partnerPresentationsRegistry';
import {
  adminRotatePresentationToken,
  buildPresentationDeckUrl,
  buildPresentationHubUrl,
  getMyAuthorizedPresentationLinks,
} from '@/lib/partnerPresentationsClient';

const STATUS_BADGE = {
  sent: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800',
  viewed: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800',
  submitted: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
  awaiting_deposit: 'bg-violet-50 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-700',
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
  launchRequest = null,
  onLaunchRequestHandled = null,
  onOffersCountChange = null,
  onEntityProvisioned = null,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const ar = isArabicLocale(locale);
  const { toast } = useToast();

  // Keep parent callbacks in refs so inline arrows NEVER trigger reload loops / UI flicker
  const onOffersCountChangeRef = useRef(onOffersCountChange);
  onOffersCountChangeRef.current = onOffersCountChange;
  const onEntityProvisionedRef = useRef(onEntityProvisioned);
  onEntityProvisionedRef.current = onEntityProvisioned;
  const onLaunchRequestHandledRef = useRef(onLaunchRequestHandled);
  onLaunchRequestHandledRef.current = onLaunchRequestHandled;
  const lastHandledNonceRef = useRef(null);

  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const [liveConfig, setLiveConfig] = useState({});
  const [payoutTiers, setPayoutTiers] = useState([]);
  const [deckLinks, setDeckLinks] = useState([]);
  const [hubLink, setHubLink] = useState(null);
  const [rotatingDeckSlug, setRotatingDeckSlug] = useState(null);

  // Policy Preview Modal
  const [previewType, setPreviewType] = useState(null);
  const [previewLang, setPreviewLang] = useState(ar ? 'ar' : 'en');

  // Send Offer Modal
  const [sendOpen, setSendOpen] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [sending, setSending] = useState(false);
  const [recipientUser, setRecipientUser] = useState(null);
  const [upgradeEntities, setUpgradeEntities] = useState(null);
  const [upgradeLookupLoading, setUpgradeLookupLoading] = useState(false);
  const [upgradeLookupError, setUpgradeLookupError] = useState('');
  const [sendForm, setSendForm] = useState({
    offer_mode: 'new',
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

  // Review Offer Modal (inspecting non-submitted offers only)
  const [reviewOffer, setReviewOffer] = useState(null);

  const loadConfig = useCallback(async () => {
    try {
      const [{ data: cfgRow }, { data: tiers }, deckRes] = await Promise.all([
        supabase.from('phase6_platform_config').select('config').limit(1).maybeSingle(),
        supabase.from('agency_payout_tiers').select('*').eq('is_active', true).order('min_gems', { ascending: true }),
        getMyAuthorizedPresentationLinks().catch(() => ({ links: [] })),
      ]);
      setLiveConfig(cfgRow?.config || {});
      setPayoutTiers(Array.isArray(tiers) ? tiers : []);
      setDeckLinks(Array.isArray(deckRes?.links) ? deckRes.links : []);
      setHubLink(deckRes?.hubLink || null);
    } catch (err) {
      console.warn('Failed to load live partner config:', err);
    }
  }, []);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await adminListPartnerOffers({ status: 'all', partnerType: 'all' });
      setOffers(rows);
      if (typeof onOffersCountChangeRef.current === 'function') {
        const submittedCount = rows.filter((r) => r.status === 'submitted').length;
        onOffersCountChangeRef.current(submittedCount, rows.length);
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
  }, [ar, toast]);

  useEffect(() => {
    loadConfig();
    loadOffers();
  }, [loadConfig, loadOffers, refreshSignal]);

  const openSendModal = useCallback((partnerType, mode = 'new', prefillUser = null) => {
    const normalizedMode = mode === 'upgrade' ? 'upgrade' : 'new';
    const fallbackType =
      normalizedMode === 'upgrade'
        ? PARTNER_OFFER_TYPES.AD_AGENCY
        : PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT;
    const resolvedType =
      normalizedMode === 'upgrade' && partnerType === PARTNER_OFFER_TYPES.REGIONAL_DIVISION
        ? PARTNER_OFFER_TYPES.AD_AGENCY
        : partnerType || fallbackType;
    setSendResult(null);
    setRecipientUser(prefillUser || null);
    setUpgradeEntities(null);
    setUpgradeLookupError('');
    setSendForm({
      offer_mode: normalizedMode,
      partner_type: resolvedType,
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
  }, []);

  useEffect(() => {
    if (launchRequest?.nonce && launchRequest.nonce !== lastHandledNonceRef.current) {
      lastHandledNonceRef.current = launchRequest.nonce;
      openSendModal(
        launchRequest.partnerType,
        launchRequest.mode || 'new',
        launchRequest.prefillUser || null
      );
      onLaunchRequestHandledRef.current?.();
    }
  }, [launchRequest, openSendModal]);

  useEffect(() => {
    if (!sendOpen || sendForm.offer_mode !== 'upgrade' || !recipientUser?.profile_id) {
      setUpgradeEntities(null);
      setUpgradeLookupError('');
      return;
    }
    let active = true;
    setUpgradeLookupLoading(true);
    setUpgradeLookupError('');
    lookupPartnerUpgradeProfile(recipientUser.profile_id)
      .then((res) => {
        if (!active) return;
        setUpgradeEntities(res.existing_entities);
        if (res.user?.id) {
          setRecipientUser((prev) =>
            prev && !prev.id
              ? {
                  ...prev,
                  id: res.user.id,
                  avatar_url: prev.avatar_url || res.user.avatar_url || null,
                  verified: Boolean(prev.verified || res.user.verified),
                }
              : prev
          );
        }
        const avail = Array.isArray(res.existing_entities?.available_upgrade_types)
          ? res.existing_entities.available_upgrade_types
          : [];
        if (avail.length > 0) {
          setSendForm((p) => (avail.includes(p.partner_type) ? p : { ...p, partner_type: avail[0] }));
        }
        if (!res.existing_entities?.has_any_partner) {
          setUpgradeLookupError(
            ar
              ? 'هذا المستخدم ليس شريكاً قائماً. اختر "شريك جديد".'
              : 'This user has no active partnership. Switch to New Partner.'
          );
        } else if (avail.length === 0) {
          setUpgradeLookupError(
            ar
              ? 'هذا الشريك يملك جميع الصلاحيات المتاحة بالفعل.'
              : 'This partner already has all available capabilities.'
          );
        }
      })
      .catch((err) => {
        if (active) setUpgradeLookupError(err?.message || 'Lookup failed');
      })
      .finally(() => {
        if (active) setUpgradeLookupLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sendOpen, sendForm.offer_mode, recipientUser?.profile_id, ar]);

  const canSubmitUpgrade =
    sendForm.offer_mode !== 'upgrade' ||
    (!upgradeLookupLoading &&
      Boolean(upgradeEntities?.has_any_partner) &&
      Array.isArray(upgradeEntities?.available_upgrade_types) &&
      upgradeEntities.available_upgrade_types.includes(sendForm.partner_type));

  const canSubmitOffer =
    Boolean(recipientUser?.id || recipientUser?.profile_id) && canSubmitUpgrade;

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
      offerMode: sendForm.offer_mode,
    }).trim();

    setSending(true);
    try {
      const res = await adminCreatePartnerOffer({
        partner_type: sendForm.partner_type,
        offer_mode: sendForm.offer_mode,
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

  const openReviewModal = (offer) => {
    setReviewOffer(offer);
  };

  // Submitted establishment applications belong exclusively in the "Establishment Requests" tab
  const visibleOffers = useMemo(
    () => offers.filter((o) => o.status !== 'submitted'),
    [offers]
  );

  const filteredOffers = useMemo(() => {
    return visibleOffers.filter((o) => {
      if (statusFilter === 'open' && !['sent', 'viewed'].includes(o.status)) return false;
      if (statusFilter !== 'all' && statusFilter !== 'open' && o.status !== statusFilter) return false;
      if (typeFilter !== 'all' && o.partner_type !== typeFilter) return false;
      return true;
    });
  }, [visibleOffers, statusFilter, typeFilter]);

  const counts = useMemo(
    () => ({
      all: visibleOffers.length,
      open: visibleOffers.filter((o) => ['sent', 'viewed'].includes(o.status)).length,
      awaiting_deposit: visibleOffers.filter((o) => o.status === 'awaiting_deposit').length,
      approved: visibleOffers.filter((o) => o.status === 'approved').length,
      rejected: visibleOffers.filter((o) => o.status === 'rejected').length,
    }),
    [visibleOffers]
  );

  const statusLabel = (s) => {
    const labels = ar
      ? {
          sent: 'تم الإرسال',
          viewed: 'تمت المشاهدة',
          submitted: 'مُقدَّم للمراجعة',
          awaiting_deposit: 'بانتظار التأمين',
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => openSendModal(PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT, 'new')}
              className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {ar ? 'إرسال طلب إنشاء وكالة (#ID)' : 'New Partner Creation Form (#ID)'}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openSendModal(PARTNER_OFFER_TYPES.AD_AGENCY, 'upgrade')}
              className="bg-purple-600 hover:bg-purple-700 text-white gap-1.5"
            >
              <Layers className="w-3.5 h-3.5" />
              {ar ? 'إرسال طلب ترقية / دمج (#ID)' : 'Upgrade / Merge Request (#ID)'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { loadConfig(); loadOffers(); }} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              {ar ? 'تحديث' : 'Refresh'}
            </Button>
          </div>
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

      {/* Section A2: Confidential Isolated Partner Presentations */}
      <section className="rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 via-white to-sky-50/50 dark:border-indigo-900/70 dark:from-indigo-950/30 dark:via-slate-900 dark:to-sky-950/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {ar
                ? 'العروض التقديمية المخصصة لكل فئة (6 روابط منفصلة — 21 لغة)'
                : 'Dedicated Partner Presentations (6 Separate Links — 21 Languages)'}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {ar
                ? 'لكل فئة رابط مباشر ومستقل ضمن التنظيم الإداري، بحيث يطّلع كل شريك على عرضه الخاص فقط. يمكنك تدوير الرابط لإبطال القديم.'
                : 'Each partner tier has its own separate link for clean administrative organization. Rotate anytime to invalidate a previous link.'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.open('/presentations', '_blank', 'noopener,noreferrer')}
            className="gap-1.5 text-xs border-indigo-300 text-indigo-700 dark:border-indigo-700 dark:text-indigo-200"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {ar ? 'معرض الإدارة' : 'Admin Hub'}
          </Button>
        </div>

        {hubLink?.access_token && (
          <div
            data-testid="admin-executive-hub-banner"
            className="rounded-lg border border-indigo-300/80 bg-indigo-50/90 dark:border-indigo-700/70 dark:bg-indigo-950/45 p-3 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-100">
                {ar
                  ? 'رابط صفحة العروض المجمّعة (للمدير الإقليمي والإدارة العليا)'
                  : 'Executive All-Presentations Hub Link (Regional Directors & HQ)'}
              </div>
              <div className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 truncate" dir="ltr">
                /decks/{hubLink.access_token.slice(0, 10)}…
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => window.open(buildPresentationHubUrl(hubLink.access_token, ar ? 'ar' : 'en'), '_blank', 'noopener,noreferrer')}
                className="h-7 px-2 text-[11px] gap-1 bg-white dark:bg-slate-900"
              >
                <ExternalLink className="w-3 h-3" />
                {ar ? 'فتح' : 'Open'}
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-[11px] gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                onClick={async () => {
                  const hubUrl = buildPresentationHubUrl(hubLink.access_token, ar ? 'ar' : 'en');
                  try {
                    await navigator.clipboard.writeText(hubUrl);
                  } catch {
                    // fallback toast shows link
                  }
                  toast({
                    title: ar ? 'تم نسخ رابط العروض المجمّعة' : 'Executive Hub link copied',
                    description: hubUrl,
                  });
                }}
              >
                <Copy className="w-3 h-3" />
                {ar ? 'نسخ رابط العروض المجمّعة' : 'Copy Hub Link'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rotatingDeckSlug === 'executive-hub'}
                onClick={async () => {
                  setRotatingDeckSlug('executive-hub');
                  try {
                    const updated = await adminRotatePresentationToken('executive-hub');
                    setHubLink((prev) => ({ ...(prev || {}), ...updated }));
                    toast({
                      title: ar ? 'تم تدوير رابط المعرض المجمّع' : 'Executive Hub link rotated',
                      description: ar ? 'الرابط القديم لم يعد صالحاً.' : 'The previous hub link is now invalid.',
                    });
                  } catch (err) {
                    toast({
                      title: ar ? 'تعذر تدوير الرابط' : 'Failed to rotate hub link',
                      description: err?.message,
                      variant: 'destructive',
                    });
                  } finally {
                    setRotatingDeckSlug(null);
                  }
                }}
                className="h-7 px-2 text-[11px] gap-1 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 bg-white dark:bg-slate-900"
              >
                <RefreshCw className={`w-3 h-3 ${rotatingDeckSlug === 'executive-hub' ? 'animate-spin' : ''}`} />
                {ar ? 'تدوير' : 'Rotate'}
              </Button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {deckLinks.map((item) => {
            const card = getPresentationSummaryCard(item.slug, { locale, liveConfig, payoutTiers });
            const deckUrl = buildPresentationDeckUrl(item.access_token, ar ? 'ar' : 'en');
            return (
              <div
                key={item.slug}
                className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 p-3 flex flex-col gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    {card.title}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                    /deck/{item.access_token?.slice(0, 10)}…
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(deckUrl, '_blank', 'noopener,noreferrer')}
                    className="h-7 px-2 text-[11px] gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {ar ? 'فتح' : 'Open'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy(buildPresentationDeckUrl(item.access_token))}
                    className="h-7 px-2 text-[11px] gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    {ar ? 'نسخ الرابط' : 'Copy Link'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={rotatingDeckSlug === item.slug}
                    onClick={async () => {
                      setRotatingDeckSlug(item.slug);
                      try {
                        const updated = await adminRotatePresentationToken(item.slug);
                        setDeckLinks((prev) =>
                          prev.map((row) => (row.slug === item.slug ? { ...row, ...updated } : row))
                        );
                        toast({
                          title: ar ? 'تم تدوير الرابط السري بنجاح' : 'Private link rotated',
                          description: ar
                            ? 'الرابط القديم لم يعد صالحاً.'
                            : 'The previous link has been invalidated.',
                        });
                      } catch (err) {
                        toast({
                          title: ar ? 'تعذر تدوير الرابط' : 'Failed to rotate link',
                          description: err?.message,
                          variant: 'destructive',
                        });
                      } finally {
                        setRotatingDeckSlug(null);
                      }
                    }}
                    className="h-7 px-2 text-[11px] gap-1 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
                    title={ar ? 'إنشاء رابط جديد وإبطال القديم' : 'Generate new token & invalidate old link'}
                  >
                    <RefreshCw className={`w-3 h-3 ${rotatingDeckSlug === item.slug ? 'animate-spin' : ''}`} />
                    {ar ? 'تدوير' : 'Rotate'}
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
              { id: 'open', label: `${ar ? 'مرسل / مشاهد' : 'Sent / Viewed'} (${counts.open})` },
              { id: 'awaiting_deposit', label: `${ar ? 'بانتظار التأمين' : 'Awaiting Deposit'} (${counts.awaiting_deposit})` },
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
                          <div className="flex flex-wrap items-center gap-1">
                            <PartnerTypeBadge partnerType={offer.partner_type} locale={locale} short />
                            {offer.offer_mode === 'upgrade' && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200 gap-1"
                              >
                                <Layers className="w-3 h-3" />
                                {ar ? 'ترقية/دمج' : 'Upgrade / Merge'}
                              </Badge>
                            )}
                          </div>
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
              {sendForm.offer_mode === 'upgrade'
                ? ar
                  ? 'إرسال طلب ترقية / دمج لشريك قائم'
                  : 'Send Partner Upgrade / Merge Request'
                : ar
                  ? 'إرسال نموذج إنشاء وكالة / شريك جديد'
                  : 'Send Partner Creation & KYC Form'}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {sendForm.offer_mode === 'upgrade'
                ? ar
                  ? 'بدون إعادة رفع الهوية أو السيلفي — يُكمل الشريك تفاصيل النشاط المضاف فقط ويُفعَّل في نفس الكيان بعد الاعتماد.'
                  : 'No ID or selfie re-upload required — the partner completes only the added capability details for in-place activation.'
                : ar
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
              {/* 2-mode toggle: New Partner vs Upgrade / Merge Existing Partner */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setUpgradeLookupError('');
                    setSendForm((p) => ({ ...p, offer_mode: 'new' }));
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    sendForm.offer_mode !== 'upgrade'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white/70 dark:text-slate-300'
                  }`}
                >
                  {ar ? 'شريك جديد (توثيق كامل)' : 'New Partner (Full KYC)'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSendForm((p) => ({
                      ...p,
                      offer_mode: 'upgrade',
                      partner_type:
                        p.partner_type === PARTNER_OFFER_TYPES.REGIONAL_DIVISION
                          ? PARTNER_OFFER_TYPES.AD_AGENCY
                          : p.partner_type,
                    }))
                  }
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    sendForm.offer_mode === 'upgrade'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white/70 dark:text-slate-300'
                  }`}
                >
                  {ar ? 'ترقية / دمج (بدون توثيق)' : 'Upgrade / Merge (No KYC)'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{sendForm.offer_mode === 'upgrade' ? (ar ? 'النشاط المضاف / المدمج' : 'Capability to Add / Merge') : (ar ? 'نوع الوكالة / الإدارة' : 'Partner Type')}</Label>
                  <Select
                    value={sendForm.partner_type}
                    onValueChange={(v) => setSendForm((p) => ({ ...p, partner_type: v }))}
                  >
                    <SelectTrigger className="dark:bg-slate-950 dark:border-slate-700">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                      {(sendForm.offer_mode === 'upgrade' && Array.isArray(upgradeEntities?.available_upgrade_types) && upgradeEntities.available_upgrade_types.length > 0
                        ? PARTNER_OFFER_TYPE_LIST.filter((tk) => upgradeEntities.available_upgrade_types.includes(tk))
                        : PARTNER_OFFER_TYPE_LIST.filter((tk) => sendForm.offer_mode !== 'upgrade' || tk !== PARTNER_OFFER_TYPES.REGIONAL_DIVISION)
                      ).map((tk) => (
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
                {sendForm.offer_mode === 'upgrade' && upgradeLookupLoading && (
                  <div className="text-xs text-purple-600 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {ar ? 'جارٍ فحص الكيانات القائمة...' : 'Checking existing partner entities...'}
                  </div>
                )}
                {sendForm.offer_mode === 'upgrade' && upgradeLookupError && (
                  <p className="text-xs text-rose-600">{upgradeLookupError}</p>
                )}
                {sendForm.offer_mode === 'upgrade' && upgradeEntities?.has_any_partner && (
                  <div className="rounded-lg border border-purple-200 bg-purple-50/70 dark:border-purple-800 dark:bg-purple-950/30 p-3 text-xs space-y-1">
                    <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {ar ? 'الهوية موثقة مسبقاً — لا حاجة لإعادة رفع المستندات' : 'Identity pre-verified — no KYC re-upload required'}
                    </div>
                    {upgradeEntities.agency && (
                      <div>
                        {ar ? 'الوكالة الحالية:' : 'Current Agency:'} <strong>{upgradeEntities.agency.name}</strong> ({upgradeEntities.agency.agency_type})
                      </div>
                    )}
                    {upgradeEntities.recharge_agent && (
                      <div>
                        {ar ? 'وكيل الشحن الحالي:' : 'Current Recharge Agent:'} <strong>{upgradeEntities.recharge_agent.name}</strong>
                      </div>
                    )}
                  </div>
                )}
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
                <Button
                  type="submit"
                  disabled={sending || !canSubmitOffer}
                  className={
                    sendForm.offer_mode === 'upgrade'
                      ? 'bg-purple-600 hover:bg-purple-700 text-white gap-1.5'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5'
                  }
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : sendForm.offer_mode === 'upgrade' ? (
                    <Layers className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {sendForm.offer_mode === 'upgrade'
                    ? ar
                      ? 'إرسال طلب الترقية / الدمج الآن'
                      : 'Send Upgrade / Merge Form Now'
                    : ar
                      ? 'إرسال نموذج الإنشاء الآن'
                      : 'Send Creation Offer Now'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <PartnerOfferReviewDialog
        offer={reviewOffer}
        open={Boolean(reviewOffer)}
        onClose={() => setReviewOffer(null)}
        onReviewed={async ({ decision, result }) => {
          await loadOffers();
          window.dispatchEvent(new CustomEvent('famo-admin-agencies-badge-refresh'));
          if (decision === 'approved' && typeof onEntityProvisionedRef.current === 'function') {
            onEntityProvisionedRef.current(result);
          }
        }}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Link2,
  Loader2,
  Plus,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { supabase } from '@/lib/supabaseClient';
import { lookupPartnerUpgradeProfile } from '@/lib/agencyPoliciesRegistry';
import {
  getPresentationSummaryCard,
} from '@/lib/partnerPresentationsRegistry';
import {
  buildPresentationDeckUrl,
  buildPresentationHubUrl,
  getMyAuthorizedPresentationLinks,
} from '@/lib/partnerPresentationsClient';
import { regionalDivisionCreatePartnerOffer } from '@/lib/regionalDivisionService';

const PARTNER_OPTIONS = [
  { value: 'creator_management', en: 'Creator Family Agency', ar: 'وكالة مبدعين (عائلة)' },
  { value: 'ad_agency', en: 'Certified Ad Agency', ar: 'وكالة إعلانات معتمدة' },
  { value: 'hybrid', en: 'Full-Service Agency', ar: 'وكالة شاملة' },
  { value: 'recharge_agent', en: 'Certified Recharge Agent', ar: 'وكيل شحن معتمد' },
];

const STATUS_BADGE = {
  sent: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  viewed: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200',
  submitted: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  awaiting_deposit: 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
  expired: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function DivisionRecruitPartnersTab({
  offers = [],
  divisionName = '',
  isAr = false,
  canRecruit = false,
  onCreated,
  launchRequest = null,
  onLaunchRequestHandled = null,
}) {
  const { toast } = useToast();
  const onLaunchRequestHandledRef = useRef(onLaunchRequestHandled);
  onLaunchRequestHandledRef.current = onLaunchRequestHandled;
  const lastHandledNonceRef = useRef(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [offerMode, setOfferMode] = useState('new'); // 'new' | 'upgrade'
  const [partnerType, setPartnerType] = useState('creator_management');
  const [recipientProfileId, setRecipientProfileId] = useState('');
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [lastLink, setLastLink] = useState('');
  const [showPresentations, setShowPresentations] = useState(false);
  const [authorizedDecks, setAuthorizedDecks] = useState([]);
  const [hubLink, setHubLink] = useState(null);

  useEffect(() => {
    let active = true;
    getMyAuthorizedPresentationLinks()
      .then((res) => {
        if (!active) return;
        setAuthorizedDecks(Array.isArray(res?.links) ? res.links : []);
        setHubLink(res?.hubLink || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [foundCandidate, setFoundCandidate] = useState(null);
  const [existingEntities, setExistingEntities] = useState(null);
  const [lookupError, setLookupError] = useState('');

  const openModal = (mode = 'new') => {
    setOfferMode(mode);
    setPartnerType('creator_management');
    setRecipientProfileId('');
    setFoundCandidate(null);
    setExistingEntities(null);
    setLookupError('');
    setNote('');
    setCreateOpen(true);
  };

  const runUpgradeLookup = useCallback(
    async (pid, preferredType = null) => {
      setLookupLoading(true);
      setLookupError('');
      setExistingEntities(null);
      try {
        const res = await lookupPartnerUpgradeProfile(pid);
        setFoundCandidate(res.user);
        setExistingEntities(res.existing_entities);
        const avail = Array.isArray(res.existing_entities?.available_upgrade_types)
          ? res.existing_entities.available_upgrade_types
          : [];
        if (avail.length > 0) {
          setPartnerType(preferredType && avail.includes(preferredType) ? preferredType : avail[0]);
        }
        if (!res.existing_entities?.has_any_partner) {
          setLookupError(
            isAr
              ? 'هذا المستخدم لا يملك شراكة قائمة حالياً. استخدم دعوة شريك جديد.'
              : 'This user has no active partnership yet. Use New Partner Invite instead.'
          );
        } else if (avail.length === 0) {
          setLookupError(
            isAr
              ? 'هذا الشريك يملك جميع الصلاحيات المتاحة بالفعل.'
              : 'This partner already has all available capabilities.'
          );
        }
      } catch (err) {
        setLookupError(
          err?.message === 'profile_not_found'
            ? isAr
              ? 'لم يتم العثور على مستخدم بهذا الرقم'
              : 'No user found with that #ID'
            : isAr
              ? 'تعذر البحث عن المرشح'
              : 'Failed to look up candidate'
        );
      } finally {
        setLookupLoading(false);
      }
    },
    [isAr]
  );

  useEffect(() => {
    if (launchRequest?.nonce && launchRequest.nonce !== lastHandledNonceRef.current) {
      lastHandledNonceRef.current = launchRequest.nonce;
      const mode = launchRequest.mode === 'upgrade' ? 'upgrade' : 'new';
      const cleanPid = String(launchRequest.prefillProfileId || '').replace(/[^0-9]/g, '');
      setOfferMode(mode);
      setPartnerType(launchRequest.partnerType || 'creator_management');
      setRecipientProfileId(cleanPid);
      setFoundCandidate(launchRequest.prefillCandidate || null);
      setExistingEntities(null);
      setLookupError('');
      setNote('');
      setCreateOpen(true);
      onLaunchRequestHandledRef.current?.();
      if (mode === 'upgrade' && cleanPid) {
        void runUpgradeLookup(Number(cleanPid), launchRequest.partnerType || null);
      }
    }
  }, [launchRequest, runUpgradeLookup]);

  const handleLookupCandidate = async () => {
    const pid = Number(String(recipientProfileId || '').replace(/[^0-9]/g, ''));
    if (!Number.isInteger(pid) || pid <= 0) {
      setFoundCandidate(null);
      setExistingEntities(null);
      setLookupError(isAr ? 'أدخل رقم معرّف (#ID) صحيح' : 'Enter a valid numeric #ID');
      return;
    }
    if (offerMode === 'upgrade') {
      setFoundCandidate(null);
      await runUpgradeLookup(pid);
      return;
    }
    setLookupLoading(true);
    setLookupError('');
    setFoundCandidate(null);
    setExistingEntities(null);
    try {
      const { data, error } = await supabase
        .from('v_user_profile_public')
        .select('id, profile_id, name, avatar_url, verified')
        .eq('profile_id', pid)
        .maybeSingle();
      if (error || !data) {
        setLookupError(isAr ? 'لم يتم العثور على مستخدم بهذا الرقم' : 'No user found with that #ID');
      } else {
        setFoundCandidate(data);
      }
    } catch {
      setLookupError(isAr ? 'تعذر البحث عن المرشح' : 'Failed to look up candidate');
    } finally {
      setLookupLoading(false);
    }
  };

  const availableUpgradeTypes =
    offerMode === 'upgrade' && Array.isArray(existingEntities?.available_upgrade_types)
      ? existingEntities.available_upgrade_types
      : null;

  const selectablePartnerOptions =
    availableUpgradeTypes
      ? PARTNER_OPTIONS.filter((o) => availableUpgradeTypes.includes(o.value))
      : PARTNER_OPTIONS;

  const canSubmitUpgrade =
    offerMode !== 'upgrade' ||
    (Boolean(existingEntities?.has_any_partner) &&
      Array.isArray(existingEntities?.available_upgrade_types) &&
      existingEntities.available_upgrade_types.length > 0 &&
      existingEntities.available_upgrade_types.includes(partnerType));

  const typeLabel = (val) => {
    const found = PARTNER_OPTIONS.find((o) => o.value === val);
    return found ? (isAr ? found.ar : found.en) : val;
  };

  const statusLabel = (st) => {
    const map = {
      sent: isAr ? 'مُرسل' : 'Sent',
      viewed: isAr ? 'تم الفتح' : 'Viewed',
      submitted: isAr ? 'بانتظار الإدارة' : 'Pending HQ',
      awaiting_deposit: isAr ? 'بانتظار التأمين' : 'Awaiting Deposit',
      approved: isAr ? 'معتمد ومربوط' : 'Approved',
      rejected: isAr ? 'مطلوب تعديل' : 'Revision',
      expired: isAr ? 'منتهي' : 'Expired',
      cancelled: isAr ? 'ملغى' : 'Cancelled',
    };
    return map[st] || st;
  };

  const handleCopy = async (url) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: isAr ? 'تم نسخ الرابط' : 'Link copied to clipboard' });
    } catch {
      toast({ title: isAr ? 'تعذر النسخ التلقائي' : 'Copy failed', description: url });
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!canRecruit || creating) return;
    const cleanProfileId = String(recipientProfileId || '').replace(/[^0-9]/g, '');
    if (!cleanProfileId) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل رقم معرّف المستخدم (#ID)' : 'Recipient #ID is required',
      });
      return;
    }

    setCreating(true);
    try {
      const res = await regionalDivisionCreatePartnerOffer({
        partner_type: partnerType,
        offer_mode: offerMode,
        recipient_profile_id: cleanProfileId,
        offer_language: 'en',
        expires_days: 30,
        send_dm: true,
        note: note.trim() || null,
      });
      setLastLink(res?.invite_url || '');
      toast({
        title:
          offerMode === 'upgrade'
            ? isAr
              ? 'تم إرسال طلب الترقية / الدمج بنجاح'
              : 'Upgrade / Merge invitation sent'
            : isAr
              ? 'تم إرسال الدعوة المباشرة بنجاح'
              : 'Direct invitation sent',
        description:
          offerMode === 'upgrade'
            ? isAr
              ? 'لا حاجة لإعادة رفع مستندات الهوية؛ سيُكمل الشريك تفاصيل النشاط المضاف فقط.'
              : 'No KYC re-upload required; partner only provides new operational details.'
            : isAr
              ? 'تم إرسال رابط الدعوة والسياسات مباشرة للمستخدم في رسائله وإشعاراته.'
              : 'Invitation sent directly to the user via System Inbox, DM, and notification.',
      });
      setRecipientProfileId('');
      setFoundCandidate(null);
      setExistingEntities(null);
      setLookupError('');
      setNote('');
      setCreateOpen(false);
      await onCreated?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر إنشاء الرابط' : 'Failed to create recruitment link',
        description: err?.message,
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/70 p-3 dark:border-violet-800/70 dark:bg-violet-950/30">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-violet-600 text-white shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-violet-950 dark:text-violet-100 truncate">
              {isAr ? 'استقطاب الوكالات ووكلاء الشحن' : 'Partner Recruitment'}
            </div>
            <div className="text-[11px] text-violet-700/80 dark:text-violet-300 truncate">
              {isAr ? `${offers.length} دعوات مسجّلة` : `${offers.length} invitations sent`}
            </div>
          </div>
        </div>

        {canRecruit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => openModal('upgrade')}
              className="h-9 bg-purple-600 hover:bg-purple-700 text-white font-bold gap-1.5 rounded-xl shadow-sm"
            >
              <Layers className="w-4 h-4" />
              {isAr ? 'ترقية / دمج (#ID)' : 'Upgrade / Merge (#ID)'}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openModal('new')}
              className="h-9 bg-violet-600 hover:bg-violet-700 text-white font-bold gap-1.5 rounded-xl shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {isAr ? 'دعوة شريك جديد (#ID)' : 'Invite Partner (#ID)'}
            </Button>
          </div>
        )}
      </div>

      {/* Compact Collapsible Public Presentations Bar */}
      <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 dark:border-sky-800/70 dark:bg-sky-950/25 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPresentations((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-sky-900 dark:text-sky-100"
        >
          <span>
            {isAr
              ? 'العروض التقديمية العامة للاستقطاب (بدون تسجيل دخول)'
              : 'Public Recruitment Presentations (No Login Required)'}
          </span>
          <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
            {showPresentations ? (isAr ? 'إخفاء' : 'Hide') : isAr ? 'عرض الروابط' : 'Show Links'}
          </span>
        </button>
        {showPresentations && (
          <div className="px-3 pb-3 space-y-2">
            {hubLink?.access_token && (
              <div
                data-testid="division-executive-hub-banner"
                className="rounded-lg border border-indigo-300/80 bg-indigo-50/90 dark:border-indigo-700/70 dark:bg-indigo-950/45 p-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-[11px] font-extrabold text-indigo-950 dark:text-indigo-100">
                  {isAr
                    ? 'صفحة العروض المجمّعة (للمدير الإقليمي والإدارة العليا)'
                    : 'Executive All-Presentations Hub'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleCopy(buildPresentationHubUrl(hubLink.access_token, isAr ? 'ar' : 'en'))}
                    className="h-7 px-2 text-[10px] gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    <Copy className="w-3 h-3" />
                    {isAr ? 'نسخ رابط الكل' : 'Copy Hub'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      window.open(
                        buildPresentationHubUrl(hubLink.access_token, isAr ? 'ar' : 'en'),
                        '_blank',
                        'noopener,noreferrer'
                      )
                    }
                    className="h-7 px-2 bg-white dark:bg-slate-900"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {authorizedDecks.map((item) => {
              const card = getPresentationSummaryCard(item.slug, { locale: isAr ? 'ar' : 'en' });
              const link = buildPresentationDeckUrl(item.access_token, isAr ? 'ar' : 'en');
              return (
                <div
                  key={item.slug}
                  className="rounded-lg border border-sky-200/70 bg-white dark:border-slate-800 dark:bg-slate-950 p-2.5 flex items-center justify-between gap-2"
                >
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                    {card.title}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy(buildPresentationDeckUrl(item.access_token))}
                      className="h-7 px-2 text-[10px] gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {isAr ? 'نسخ' : 'Copy'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(link, '_blank', 'noopener,noreferrer')}
                      className="h-7 px-2"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        )}
      </div>

      {/* Latest link banner */}
      {lastLink && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200">
          <Link2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span className="font-mono truncate flex-1" dir="ltr">
            {lastLink}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => handleCopy(lastLink)}
            className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] gap-1 shrink-0"
          >
            <Copy className="w-3 h-3" />
            {isAr ? 'نسخ' : 'Copy'}
          </Button>
        </div>
      )}

      {/* Empty state */}
      {offers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-violet-300 dark:border-violet-800/70 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {isAr
            ? 'لم يتم إنشاء أي روابط استقطاب من هذه الإدارة بعد.'
            : 'No recruitment links created by this division yet.'}
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-2 md:hidden">
            {offers.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {o.entity_name || o.recipient_name || (isAr ? 'رابط مفتوح' : 'Open Link')}
                    </div>
                    <div className="text-[11px] text-violet-700 dark:text-violet-300 font-medium flex flex-wrap items-center gap-1">
                      <span>{typeLabel(o.partner_type)}</span>
                      {o.offer_mode === 'upgrade' && (
                        <Badge variant="outline" className="text-[9px] border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/60 dark:text-purple-200 px-1 py-0">
                          {isAr ? 'ترقية/دمج' : 'Upgrade'}
                        </Badge>
                      )}
                      {o.recipient_profile_id ? <span>• #{o.recipient_profile_id}</span> : null}
                    </div>
                  </div>
                  <Badge variant="outline" className={`text-[10px] shrink-0 ${STATUS_BADGE[o.status] || ''}`}>
                    {o.status === 'approved' && <CheckCircle2 className="w-3 h-3 me-1" />}
                    {statusLabel(o.status)}
                  </Badge>
                </div>
                {o.admin_note && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{o.admin_note}</p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400">
                    {o.created_at ? new Date(o.created_at).toLocaleDateString() : '—'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy(o.invite_url)}
                      className="h-7 px-2.5 text-[11px] border-violet-300 text-violet-700 gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {isAr ? 'نسخ' : 'Copy'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(o.invite_url, '_blank', 'noopener,noreferrer')}
                      className="h-7 px-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="dark:border-slate-800">
                  <TableHead className="text-start">{isAr ? 'نوع الشريك' : 'Partner Type'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'المرشح / الكيان' : 'Candidate / Entity'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'الرابط' : 'Link'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'التاريخ' : 'Created'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {offers.map((o) => (
                  <TableRow key={o.id} className="dark:border-slate-800">
                    <TableCell className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {typeLabel(o.partner_type)}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {o.entity_name || o.recipient_name || (isAr ? 'رابط مفتوح' : 'Open Link')}
                      </div>
                      {o.recipient_profile_id && (
                        <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                          #{o.recipient_profile_id}
                        </div>
                      )}
                      {o.admin_note && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[240px] truncate">
                          {o.admin_note}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[11px] inline-flex items-center gap-1 ${STATUS_BADGE[o.status] || ''}`}
                      >
                        {o.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                        {statusLabel(o.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleCopy(o.invite_url)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          {isAr ? 'نسخ' : 'Copy'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => window.open(o.invite_url, '_blank', 'noopener,noreferrer')}
                          className="h-7 px-2"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                      {o.created_at ? new Date(o.created_at).toLocaleDateString() : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {/* Dedicated Modal for Creating Recruitment Links */}
      <Dialog open={createOpen} onOpenChange={(o) => !creating && setCreateOpen(o)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {offerMode === 'upgrade' ? (
                <Layers className="w-5 h-5 text-purple-600" />
              ) : (
                <UserPlus className="w-5 h-5 text-violet-600" />
              )}
              {offerMode === 'upgrade'
                ? isAr
                  ? 'طلب ترقية / دمج شريك قائم (#ID)'
                  : 'Send Upgrade / Merge Request (#ID)'
                : isAr
                  ? 'إرسال دعوة شراكة مباشرة (#ID)'
                  : 'Send Direct Partner Invitation (#ID)'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {offerMode === 'upgrade'
                ? isAr
                  ? 'لإضافة نشاط أو دمج وكالة لعائلة/وكيل شحن قائم بدون إعادة رفع مستندات الهوية.'
                  : 'Add or merge a capability for an existing verified partner without re-uploading ID documents.'
                : isAr
                  ? `تُرسل الدعوة مباشرة إلى حساب المستخدم المحدّد، وبعد تعبئة البيانات وتصوير السيلفي بكاميرا فامو يصل الطلب للإدارة العليا وفور الاعتماد يُربط بإدارة "${divisionName}".`
                  : `Sent directly to the targeted FAMO user account. Applications go to HQ Admin for approval and auto-link to "${divisionName}".`}
            </DialogDescription>
          </DialogHeader>

          {/* 2-mode toggle: New vs Upgrade/Merge */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setOfferMode('new');
                setExistingEntities(null);
                setLookupError('');
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                offerMode === 'new'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/70 dark:text-slate-300'
              }`}
            >
              {isAr ? 'شريك جديد' : 'New Partner'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOfferMode('upgrade');
                setFoundCandidate(null);
                setExistingEntities(null);
                setLookupError('');
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                offerMode === 'upgrade'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white/70 dark:text-slate-300'
              }`}
            >
              {isAr ? 'ترقية / دمج قائم' : 'Upgrade / Merge'}
            </button>
          </div>

          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'رقم معرّف المرشح (#ID) *' : 'Candidate Profile #ID *'}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  required
                  value={recipientProfileId}
                  onChange={(e) => {
                    setRecipientProfileId(e.target.value.replace(/[^0-9]/g, ''));
                    setFoundCandidate(null);
                    setExistingEntities(null);
                    setLookupError('');
                  }}
                  placeholder="200151"
                  className="h-10 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={lookupLoading}
                  onClick={handleLookupCandidate}
                  className="h-10 gap-1 shrink-0"
                >
                  {lookupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  {isAr ? 'بحث' : 'Lookup'}
                </Button>
              </div>
              {lookupError && <p className="text-[11px] text-rose-600">{lookupError}</p>}
              {foundCandidate && (
                <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs space-y-2 dark:border-emerald-800 dark:bg-emerald-950/40">
                  <div className="flex items-center gap-2">
                    <Avatar className="w-8 h-8 border border-emerald-300 shrink-0">
                      <AvatarImage src={foundCandidate.avatar_url || ''} alt={foundCandidate.name || ''} />
                      <AvatarFallback className="text-[10px]">
                        {(foundCandidate.name || 'U').slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                        <span className="truncate">{foundCandidate.name}</span>
                        <VerifiedCheckBadge verified={Boolean(foundCandidate.verified)} size="sm" />
                      </div>
                      <div className="font-mono text-[11px] text-slate-500" dir="ltr">
                        #{foundCandidate.profile_id}
                      </div>
                    </div>
                  </div>
                  {offerMode === 'upgrade' && existingEntities?.has_any_partner && (
                    <div className="border-t border-emerald-200 dark:border-emerald-800 pt-1.5 space-y-1 text-[11px]">
                      <div className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {isAr ? 'لا حاجة لإعادة رفع مستندات الهوية' : 'No KYC re-upload required'}
                      </div>
                      {existingEntities.agency && (
                        <div>
                          {isAr ? 'الوكالة الحالية:' : 'Agency:'} <strong>{existingEntities.agency.name}</strong> ({existingEntities.agency.agency_type})
                        </div>
                      )}
                      {existingEntities.recharge_agent && (
                        <div>
                          {isAr ? 'وكيل الشحن الحالي:' : 'Recharge Agent:'} <strong>{existingEntities.recharge_agent.name}</strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {offerMode === 'upgrade'
                  ? isAr
                    ? 'النشاط المطلوب إضافته / دمجه'
                    : 'Capability to Add / Merge'
                  : isAr
                    ? 'نوع الشريك المطلوب'
                    : 'Partner Type'}
              </Label>
              <select
                value={partnerType}
                onChange={(e) => setPartnerType(e.target.value)}
                disabled={selectablePartnerOptions.length === 0}
                className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {selectablePartnerOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isAr ? opt.ar : opt.en}
                    {offerMode === 'upgrade' && existingEntities?.agency && ['creator_management', 'ad_agency'].includes(opt.value)
                      ? isAr
                        ? ' ← ترقية إلى وكالة شاملة'
                        : ' → Upgrades to Full-Service'
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isAr ? 'ملاحظة للإدارة العليا (اختياري)' : 'Note for HQ Admin (optional)'}
              </Label>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  isAr
                    ? 'نبذة مختصرة عن المرشح أو الدولة...'
                    : 'Short context about the candidate...'
                }
                className="text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" disabled={creating} onClick={() => setCreateOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={creating || !canSubmitUpgrade}
                className={
                  offerMode === 'upgrade'
                    ? 'bg-purple-600 hover:bg-purple-700 text-white font-bold gap-1.5'
                    : 'bg-violet-600 hover:bg-violet-700 text-white font-bold gap-1.5'
                }
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {offerMode === 'upgrade'
                  ? isAr
                    ? 'إرسال طلب الترقية / الدمج'
                    : 'Send Upgrade Invite'
                  : isAr
                    ? 'إنشاء وإرسال الدعوة'
                    : 'Send Invite'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Check,
  ArrowRightLeft,
  BadgeCheck,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Edit3,
  EyeOff,
  Globe,
  Gem,
  Layers,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  GEMS_PER_USD_WITHDRAWAL,
  cancelBusinessPageTransferInvite,
  createBusinessPageTransferInvite,
  listBusinessPageModerators,
  listMyBusinessPageTransfers,
  ownerDeleteBusinessPage,
  ownerSetBusinessPageActive,
  ownerSetBusinessPagePrivacy,
  removeBusinessPageModerator,
  searchBusinessSpaceUsers,
  updateBusinessPageModules,
  upsertBusinessPageModerator,
} from '@/lib/phase6Service';
import {
  BOOKING_DAY_DEFS,
  BOOKING_SLOT_DURATIONS,
  CUSTOMIZABLE_MODULE_LABEL_KEYS,
  DEFAULT_BOOKING_SCHEDULE,
  buildPrivateSpacePreviewUrl,
  getEffectiveModuleState,
  isApprovedDigitalSeller,
} from '@/lib/businessSpaceHelpers';
import SpaceQrCardModal from '@/components/business/SpaceQrCardModal';

const WEEK_DAYS = [
  { key: 'sat', labelAr: 'السبت', labelEn: 'Saturday' },
  { key: 'sun', labelAr: 'الأحد', labelEn: 'Sunday' },
  { key: 'mon', labelAr: 'الإثنين', labelEn: 'Monday' },
  { key: 'tue', labelAr: 'الثلاثاء', labelEn: 'Tuesday' },
  { key: 'wed', labelAr: 'الأربعاء', labelEn: 'Wednesday' },
  { key: 'thu', labelAr: 'الخميس', labelEn: 'Thursday' },
  { key: 'fri', labelAr: 'الجمعة', labelEn: 'Friday' },
];

const DEFAULT_WEEKLY_HOURS = Object.fromEntries(
  WEEK_DAYS.map((d) => [d.key, { closed: false, open: '09:00', close: '22:00' }])
);

const OPTIONAL_MODULE_DEFS = [
  { k: 'catalog', labelAr: 'الكتالوج / القائمة الشاملة', labelEn: 'Catalog / Menu' },
  { k: 'digital_store', labelAr: 'متجر المنتجات الرقمية (للمبدعين)', labelEn: 'Digital Products Store' },
  { k: 'booking', labelAr: 'نظام الحجوزات والمواعيد', labelEn: 'Bookings & Appointments' },
  { k: 'events', labelAr: 'قسم الفعاليات والعروض', labelEn: 'Events Schedule' },
  { k: 'coupons', labelAr: 'كوبونات وعروض المتابعين', labelEn: 'Follower Coupons' },
  { k: 'reviews', labelAr: 'التقييمات والمراجعات', labelEn: 'Reviews & Ratings' },
  { k: 'hours', labelAr: 'ساعات العمل (مفتوح الآن)', labelEn: 'Open/Closed Weekly Hours' },
];

/**
 * Space Settings modal housing Opt-in Modules, QR Card, Promotion, Delegation, Verification,
 * Moderators, Coins->Gems Ownership Transfer (with USD calculator), and Pause/Delete controls.
 */
export default function BusinessPageSettingsModal({
  open,
  onOpenChange,
  page,
  isOwner,
  canEdit,
  canManageTeam,
  onOpenEdit,
  onOpenKyc,
  onOpenDigitalApproval,
  onTeamChanged,
  onDeleted,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [moderators, setModerators] = useState([]);
  const [loadingMods, setLoadingMods] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedRole, setSelectedRole] = useState('moderator');
  const [perms, setPerms] = useState({
    canPublish: true,
    canReplyMessages: true,
    canViewAnalytics: true,
    canEditPage: false,
  });
  const [busyUserId, setBusyUserId] = useState(null);

  // Opt-In Modules state
  const [modules, setModules] = useState({});
  const [moduleLabels, setModuleLabels] = useState({});
  const [weeklyHours, setWeeklyHours] = useState(DEFAULT_WEEKLY_HOURS);
  const [bookingMode, setBookingMode] = useState('auto');
  const [bookingServicesText, setBookingServicesText] = useState('');
  const [bookingAvailabilityEnabled, setBookingAvailabilityEnabled] = useState(false);
  const [bookingSlotDuration, setBookingSlotDuration] = useState('60');
  const [bookingMaxPerSlot, setBookingMaxPerSlot] = useState('2');
  const [bookingMinLeadHours, setBookingMinLeadHours] = useState('1');
  const [bookingBlockedDatesText, setBookingBlockedDatesText] = useState('');
  const [bookingSchedule, setBookingSchedule] = useState(DEFAULT_BOOKING_SCHEDULE);
  const [savingModules, setSavingModules] = useState(false);
  const [confirmHideState, setConfirmHideState] = useState(null);

  // QR Card modal
  const [qrOpen, setQrOpen] = useState(false);

  // Owner-only Transfer Ownership state (Coins <-> USD 1:1 Gems)
  const [outgoingTransfers, setOutgoingTransfers] = useState([]);
  const [transferSearch, setTransferSearch] = useState('');
  const [transferResults, setTransferResults] = useState([]);
  const [transferSearching, setTransferSearching] = useState(false);
  const [transferRecipient, setTransferRecipient] = useState(null);
  const [transferPrice, setTransferPrice] = useState('0');
  const [transferUsd, setTransferUsd] = useState('0');
  const [transferNote, setTransferNote] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);

  // Owner-only Lifecycle (Pause / Permanent Delete) & Privacy state
  const [statusBusy, setStatusBusy] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadModerators = useCallback(async () => {
    if (!open || !page?.id) return;
    setLoadingMods(true);
    try {
      const list = await listBusinessPageModerators(page.id);
      setModerators(list);
    } catch {
      setModerators([]);
    } finally {
      setLoadingMods(false);
    }
  }, [open, page?.id]);

  const loadTransfers = useCallback(async () => {
    if (!open || !page?.id || !isOwner) {
      setOutgoingTransfers([]);
      return;
    }
    try {
      const rows = await listMyBusinessPageTransfers(page.id);
      setOutgoingTransfers(rows.filter((tr) => tr.status === 'pending'));
    } catch {
      setOutgoingTransfers([]);
    }
  }, [open, page?.id, isOwner]);

  useEffect(() => {
    if (open && page) {
      setModules(
        Object.fromEntries(
          OPTIONAL_MODULE_DEFS.map((m) => [m.k, Boolean(page.enabled_modules?.[m.k])])
        )
      );
      setModuleLabels(
        page.module_labels && typeof page.module_labels === 'object' ? { ...page.module_labels } : {}
      );
      setWeeklyHours({ ...DEFAULT_WEEKLY_HOURS, ...(page.weekly_hours || {}) });
      const bCfg = page.booking_config || {};
      setBookingMode(bCfg.mode || 'auto');
      setBookingServicesText(
        Array.isArray(bCfg.services) ? bCfg.services.join(', ') : ''
      );
      setBookingAvailabilityEnabled(Boolean(bCfg.availability_enabled));
      setBookingSlotDuration(String(bCfg.slot_duration_min || 60));
      setBookingMaxPerSlot(String(bCfg.max_per_slot || 2));
      setBookingMinLeadHours(String(bCfg.min_lead_hours ?? 1));
      setBookingBlockedDatesText(
        Array.isArray(bCfg.blocked_dates) ? bCfg.blocked_dates.join(', ') : ''
      );
      setBookingSchedule({
        ...DEFAULT_BOOKING_SCHEDULE,
        ...(bCfg.schedule && typeof bCfg.schedule === 'object' ? bCfg.schedule : {}),
      });
      void loadModerators();
      void loadTransfers();
    } else if (!open) {
      setSearchQuery('');
      setSearchResults([]);
      setTransferSearch('');
      setTransferResults([]);
      setTransferRecipient(null);
      setTransferPrice('0');
      setTransferUsd('0');
      setTransferNote('');
      setDeleteConfirmText('');
      setConfirmHideState(null);
    }
  }, [open, page, loadModerators, loadTransfers]);

  useEffect(() => {
    if (!open || !canManageTeam) return undefined;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return undefined;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await searchBusinessSpaceUsers(q, 12);
        if (active) {
          const existingIds = new Set([
            String(page?.owner_user_id || ''),
            ...moderators.map((m) => String(m.user_id)),
          ]);
          setSearchResults((rows || []).filter((r) => r?.id && !existingIds.has(String(r.id))));
        }
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, canManageTeam, searchQuery, page?.owner_user_id, moderators]);

  useEffect(() => {
    if (!open || !isOwner) return undefined;
    const q = transferSearch.trim();
    if (!q) {
      setTransferResults([]);
      return undefined;
    }
    let active = true;
    setTransferSearching(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await searchBusinessSpaceUsers(q, 12);
        if (active) {
          setTransferResults(
            (rows || []).filter((r) => r?.id && String(r.id) !== String(page?.owner_user_id || ''))
          );
        }
      } catch {
        if (active) setTransferResults([]);
      } finally {
        if (active) setTransferSearching(false);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, isOwner, transferSearch, page?.owner_user_id]);

  if (!page) return null;

  const commitModulesUpdate = async (nextModules, { addedNames = [], hiddenNames = [] } = {}) => {
    if (!canEdit || savingModules) return;
    setSavingModules(true);
    try {
      const parsedServices = bookingServicesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);
      const parsedBlockedDates = bookingBlockedDatesText
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
        .slice(0, 60);
      const cleanLabels = Object.fromEntries(
        Object.entries(moduleLabels || {})
          .map(([k, v]) => [k, String(v || '').trim().slice(0, 48)])
          .filter(([, v]) => Boolean(v))
      );
      const mergedModules = {
        ...(page.enabled_modules || {}),
        ...nextModules,
      };
      const nextBookingConfig = mergedModules.booking
        ? {
            mode: bookingMode,
            services: parsedServices,
            availability_enabled: Boolean(bookingAvailabilityEnabled),
            slot_duration_min: Math.max(15, Math.min(180, Number(bookingSlotDuration || 60))),
            max_per_slot: Math.max(1, Math.min(50, Number(bookingMaxPerSlot || 2))),
            min_lead_hours: Math.max(0, Math.min(72, Number(bookingMinLeadHours || 0))),
            blocked_dates: parsedBlockedDates,
            schedule: bookingSchedule,
          }
        : page.booking_config || { mode: 'auto', services: [] };
      await updateBusinessPageModules(page.id, {
        enabledModules: mergedModules,
        weeklyHours: mergedModules.hours ? weeklyHours : page.weekly_hours || null,
        bookingConfig: nextBookingConfig,
        moduleLabels: cleanLabels,
      });
      setModules(
        Object.fromEntries(
          OPTIONAL_MODULE_DEFS.map((m) => [m.k, Boolean(mergedModules[m.k])])
        )
      );

      if (hiddenNames.length > 0 && addedNames.length === 0) {
        toast({
          title: isAr ? 'تم إخفاء الوحدة بنجاح' : 'Module hidden successfully',
          description: hiddenNames.join('، '),
        });
      } else if (addedNames.length > 0 && hiddenNames.length === 0) {
        toast({
          title: isAr ? 'تمت إضافة الوحدة وتفعيلها بنجاح' : 'Module enabled successfully',
          description: addedNames.join('، '),
        });
      } else if (addedNames.length > 0 || hiddenNames.length > 0) {
        toast({
          title: isAr ? 'تم تحديث وحدات المساحة بنجاح' : 'Space modules updated',
          description: [...addedNames, ...hiddenNames].join('، '),
        });
      } else {
        toast({ title: isAr ? 'تم حفظ إعدادات الوحدات بنجاح' : 'Space modules saved' });
      }

      setConfirmHideState(null);
      await onTeamChanged?.();
      onOpenChange?.(false);
    } catch (err) {
      toast({ title: isAr ? 'تعذر حفظ الوحدات' : 'Save failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingModules(false);
    }
  };

  const handleSaveModules = async () => {
    if (!canEdit || savingModules) return;
    const prevMods = page.enabled_modules || {};
    const addedNames = [];
    const hiddenNames = [];
    OPTIONAL_MODULE_DEFS.forEach((m) => {
      const wasOn = Boolean(prevMods[m.k]);
      const nowOn = Boolean(modules[m.k]);
      const name = isAr ? m.labelAr : m.labelEn;
      if (!wasOn && nowOn) addedNames.push(name);
      if (wasOn && !nowOn) hiddenNames.push(name);
    });

    if (hiddenNames.length > 0) {
      setConfirmHideState({
        nextModules: { ...modules },
        addedNames,
        hiddenNames,
      });
      return;
    }

    await commitModulesUpdate({ ...modules }, { addedNames, hiddenNames: [] });
  };

  const handleRequestHideSingleModule = (mod) => {
    if (!canEdit || savingModules) return;
    setConfirmHideState({
      nextModules: { ...modules, [mod.k]: false },
      addedNames: [],
      hiddenNames: [isAr ? mod.labelAr : mod.labelEn],
    });
  };

  const handleCoinsChange = (val) => {
    setTransferPrice(val);
    const coins = Math.max(0, Number(val || 0));
    setTransferUsd(coins > 0 ? (coins / GEMS_PER_USD_WITHDRAWAL).toFixed(2).replace(/\.00$/, '') : '0');
  };

  const handleUsdChange = (val) => {
    setTransferUsd(val);
    const usd = Math.max(0, Number(val || 0));
    setTransferPrice(String(Math.round(usd * GEMS_PER_USD_WITHDRAWAL)));
  };

  const handleAssignModerator = async (person) => {
    if (!person?.id || busyUserId) return;
    setBusyUserId(person.id);
    try {
      await upsertBusinessPageModerator(page.id, {
        userId: person.id,
        role: selectedRole,
        canPublish: selectedRole === 'admin' ? true : perms.canPublish,
        canReplyMessages: selectedRole === 'admin' ? true : perms.canReplyMessages,
        canViewAnalytics: selectedRole === 'admin' ? true : perms.canViewAnalytics,
        canEditPage: selectedRole === 'admin' ? true : perms.canEditPage,
      });
      toast({
        title: t('phase6.settings.mod_added', { defaultValue: isAr ? 'تمت إضافة المشرف بنجاح' : 'Moderator assigned' }),
      });
      setSearchQuery('');
      setSearchResults([]);
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذر حفظ المشرف' : 'Failed to assign moderator' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleModPerm = async (mod, patch) => {
    if (!mod?.user_id || busyUserId) return;
    setBusyUserId(mod.user_id);
    try {
      await upsertBusinessPageModerator(page.id, {
        userId: mod.user_id,
        role: patch.role ?? mod.role,
        canPublish: patch.can_publish ?? mod.can_publish,
        canReplyMessages: patch.can_reply_messages ?? mod.can_reply_messages,
        canViewAnalytics: patch.can_view_analytics ?? mod.can_view_analytics,
        canEditPage: patch.can_edit_page ?? mod.can_edit_page,
      });
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذر تحديث الصلاحية' : 'Update failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemoveModerator = async (userId) => {
    if (!userId || busyUserId) return;
    setBusyUserId(userId);
    try {
      await removeBusinessPageModerator(page.id, userId);
      toast({
        title: t('phase6.settings.mod_removed', { defaultValue: isAr ? 'تمت إزالة المشرف' : 'Moderator removed' }),
      });
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذرت الإزالة' : 'Remove failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSendTransferInvite = async (e) => {
    e.preventDefault();
    if (!isOwner || !transferRecipient?.id || transferBusy) return;
    const price = Math.max(0, Math.floor(Number(transferPrice || 0)));
    if (!Number.isFinite(price)) return;
    setTransferBusy(true);
    try {
      await createBusinessPageTransferInvite({
        pageId: page.id,
        toUserId: transferRecipient.id,
        priceCoins: price,
        note: transferNote,
      });
      toast({
        title: isAr ? 'تم إرسال دعوة نقل الملكية بنجاح' : 'Ownership transfer invite sent',
        description: isAr
          ? `سيظهر للعميل إشعار بدفع ${price.toLocaleString()} كوينز وتصلك ${price.toLocaleString()} جوهرة فور قبوله.`
          : `${transferRecipient.name} received an invite (${price.toLocaleString()} Coins → ${price.toLocaleString()} Gems to you).`,
      });
      setTransferRecipient(null);
      setTransferSearch('');
      setTransferResults([]);
      setTransferPrice('0');
      setTransferUsd('0');
      setTransferNote('');
      await loadTransfers();
    } catch (err) {
      const errCode = String(err?.message || '');
      toast({
        title:
          errCode === 'approved_creator_page_non_transferable'
            ? isAr
              ? 'لا يمكن بيع أو نقل ملكية صفحة المحتوى الإبداعي المعتمدة'
              : 'Approved Creative Spaces cannot be sold or transferred'
            : isAr
            ? 'تعذر إرسال دعوة النقل'
            : 'Could not send invite',
        description:
          errCode === 'approved_creator_page_non_transferable'
            ? isAr
              ? 'صفحة الصانع المعتمدة مرتبطة بهويتك؛ يمكنك إنشاء مساحات جديدة للعملاء ونقل ملكيتها أو عرضها في متجرك الرقمي.'
              : 'Your approved creator Space is locked to your account. Design separate client Spaces to transfer or showcase them in your Digital Store.'
            : err?.message,
        variant: 'destructive',
      });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleCancelTransfer = async (transferId) => {
    if (!transferId || transferBusy) return;
    setTransferBusy(true);
    try {
      await cancelBusinessPageTransferInvite(transferId);
      toast({ title: isAr ? 'تم إلغاء دعوة نقل الملكية' : 'Transfer invite cancelled' });
      await loadTransfers();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إلغاء الدعوة' : 'Cancel failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleToggleActive = async () => {
    if (!isOwner || statusBusy) return;
    setStatusBusy(true);
    const nextActive = !Boolean(page.is_active);
    try {
      await ownerSetBusinessPageActive(page.id, nextActive);
      toast({
        title: nextActive
          ? isAr ? 'تمت إعادة تفعيل المساحة بنجاح' : 'Space reactivated'
          : isAr ? 'تم إيقاف المساحة مؤقتاً' : 'Space paused temporarily',
      });
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحديث حالة المساحة' : 'Status update failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setStatusBusy(false);
    }
  };

  const privatePreviewUrl = buildPrivateSpacePreviewUrl(
    typeof window !== 'undefined' ? window.location.origin : '',
    page?.slug || page?.id,
    page?.private_access_token
  );

  const handleTogglePrivacy = async (nextUnlisted, regenerateToken = false) => {
    if (!isOwner || privacyBusy || !page?.id) return;
    setPrivacyBusy(true);
    try {
      await ownerSetBusinessPagePrivacy(page.id, nextUnlisted, regenerateToken);
      toast({
        title: regenerateToken
          ? isAr
            ? 'تم تجديد رابط المعاينة الخاص'
            : 'Private preview link rotated'
          : nextUnlisted
          ? isAr
            ? 'أصبحت المساحة خاصة بالرابط والدعوات فقط'
            : 'Space is now Private (Invite / Link Only)'
          : isAr
          ? 'تم نشر المساحة للعامة في الدليل'
          : 'Space published publicly in Directory',
      });
      await onTeamChanged?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحديث خصوصية المساحة' : 'Privacy update failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setPrivacyBusy(false);
    }
  };

  const confirmMatches =
    deleteConfirmText.trim().toLowerCase() === String(page.name || '').trim().toLowerCase();

  const handlePermanentDelete = async () => {
    if (!isOwner || !confirmMatches || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await ownerDeleteBusinessPage(page.id, deleteConfirmText);
      toast({
        title: isAr ? 'تم حذف المساحة نهائياً' : 'Space permanently deleted',
      });
      setDeleteDialogOpen(false);
      onOpenChange?.(false);
      onDeleted?.();
    } catch (err) {
      toast({
        title:
          err?.message === 'pending_transfer_exists'
            ? isAr ? 'ألغِ دعوة نقل الملكية المعلقة أولاً' : 'Cancel pending ownership transfer first'
            : isAr ? 'تعذر حذف المساحة' : 'Delete failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const pendingOutgoing = outgoingTransfers[0] || null;
  const parsedCoins = Math.max(0, Math.floor(Number(transferPrice || 0)));

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="max-w-xl w-[95vw] max-h-[88dvh] overflow-y-auto border border-slate-200 bg-white text-slate-900 p-4 sm:p-6 dark:border-white/15 dark:bg-[#0f111a] dark:text-white"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Settings className="w-5 h-5 text-amber-500" />
              <span>{t('phase6.settings.title', { defaultValue: isAr ? 'إعدادات وإدارة المساحة' : 'Space Settings & Team' })}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
              {t('phase6.settings.subtitle', {
                defaultValue: isAr
                  ? 'فعّل الوحدات التي تناسب نشاطك وأدر الترويج وفريق العمل ونقل الملكية.'
                  : 'Enable optional Space modules, QR card, promotion, moderators & ownership transfer.',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 text-xs">
            {/* Space Privacy / Unlisted Preview Link (Owner Only) */}
            {isOwner && (
              <div
                data-testid="space-privacy-card"
                className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5 dark:border-indigo-500/30 dark:bg-indigo-950/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                    {page.is_unlisted ? (
                      <Lock className="w-4 h-4 text-indigo-500" />
                    ) : (
                      <Globe className="w-4 h-4 text-emerald-500" />
                    )}
                    <span>
                      {page.is_unlisted
                        ? isAr
                          ? 'الخصوصية: مخفية (خاصة بالرابط والدعوات)'
                          : 'Privacy: Private (Invite & Link Only)'
                        : isAr
                        ? 'الخصوصية: منشورة للجميع'
                        : 'Privacy: Public in Directory'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={privacyBusy}
                    data-testid="space-privacy-toggle-btn"
                    onClick={() => handleTogglePrivacy(!page.is_unlisted, false)}
                    className={
                      page.is_unlisted
                        ? 'h-8 border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 font-bold dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                        : 'h-8 border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-100 font-bold dark:border-indigo-500/40 dark:bg-white/10 dark:text-indigo-200'
                    }
                  >
                    {privacyBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                    ) : page.is_unlisted ? (
                      <Globe className="w-3.5 h-3.5 me-1" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 me-1" />
                    )}
                    {page.is_unlisted
                      ? isAr
                        ? 'نشر للعام'
                        : 'Make Public'
                      : isAr
                      ? 'إخفاء المساحة (رابط خاص)'
                      : 'Make Private (Unlisted)'}
                  </Button>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-white/70">
                  {isAr
                    ? 'عند إخفاء المساحة لن تظهر في البحث أو الدليل العام؛ ويمكن للعميل معاينتها عبر الرابط الخاص أو قبول دعوة نقل الملكية قبل نشرها.'
                    : 'When private, your Space is hidden from public search & directory. Share the private link with your client or send a transfer invite before publishing.'}
                </p>

                {page.is_unlisted && privatePreviewUrl && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Input
                        readOnly
                        dir="ltr"
                        value={privatePreviewUrl}
                        onClick={(e) => e.currentTarget.select()}
                        className="h-8 text-[11px] bg-white border-indigo-200 text-slate-800 dark:bg-black/30 dark:border-indigo-500/30 dark:text-white"
                      />
                      <Button
                        type="button"
                        size="sm"
                        data-testid="space-copy-private-link-btn"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(privatePreviewUrl);
                            toast({
                              title: isAr ? 'تم نسخ رابط المعاينة الخاص' : 'Private preview link copied',
                            });
                          } catch {
                            toast({ title: isAr ? 'تعذر النسخ' : 'Copy failed', variant: 'destructive' });
                          }
                        }}
                        className="h-8 shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                      >
                        <Copy className="w-3.5 h-3.5 me-1" />
                        {isAr ? 'نسخ' : 'Copy'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={privacyBusy}
                        title={isAr ? 'توليد رابط جديد وإلغاء الرابط السابق' : 'Rotate private link'}
                        onClick={() => handleTogglePrivacy(true, true)}
                        className="h-8 shrink-0 border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-white/10 dark:text-indigo-200"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Promotion, Delegation, QR Card & Space Actions */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-white/10 dark:bg-white/[0.03]">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-amber-500" />
                <span>{t('phase6.settings.growth_heading', { defaultValue: isAr ? 'الترويج والوكالات والبطاقة' : 'Promotion, Agencies & QR Card' })}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    navigate(`/ads?page=${page.id}`);
                  }}
                  className="justify-start bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                >
                  <Megaphone className="w-4 h-4 me-2" />
                  {isAr ? 'ترويج المساحة' : 'Promote Space'}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setQrOpen(true)}
                  className="justify-start border-amber-400/50 bg-amber-50/70 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <QrCode className="w-4 h-4 me-2 text-amber-500" />
                  {isAr ? 'بطاقة QR للطاولات والطباعة' : 'Printable QR Card'}
                </Button>

                {isOwner && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      onOpenChange?.(false);
                      navigate(`/ads?tab=delegations&page=${page.id}`);
                    }}
                    className="justify-start border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                  >
                    <ShieldCheck className="w-4 h-4 me-2" />
                    {t('s4.dualTrack.delegateToAgencyCta', { defaultValue: isAr ? 'تفويض إلى وكالة إعلانات' : 'Delegate to Ad Agency' })}
                  </Button>
                )}

                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      onOpenChange?.(false);
                      onOpenEdit?.();
                    }}
                    className="justify-start border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/10 dark:text-white"
                  >
                    <Edit3 className="w-4 h-4 me-2" />
                    {isAr ? 'تعديل بيانات المساحة' : 'Edit Space Details'}
                  </Button>
                )}

                {isOwner && !page.is_permanent_verification && (
                  <Button
                    type="button"
                    onClick={() => {
                      onOpenChange?.(false);
                      onOpenKyc?.();
                    }}
                    className="justify-start bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                  >
                    <BadgeCheck className="w-4 h-4 me-2" />
                    {page.is_verified || page.can_renew_verification
                      ? isAr ? 'تجديد / تمديد التوثيق' : 'Renew / Extend Verification'
                      : isAr ? 'طلب التوثيق الرسمي' : 'Request Verification'}
                  </Button>
                )}
              </div>
            </div>

            {/* Opt-In Space Modules (Hidden from visitors unless enabled!) */}
            {canEdit && (
              <div className="rounded-2xl border border-sky-300/60 bg-sky-50/40 p-3.5 space-y-3 dark:border-sky-500/30 dark:bg-sky-950/15">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-sky-500" />
                    <span>{isAr ? 'وحدات المساحة الاختيارية' : 'Optional Space Modules'}</span>
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-white/65">
                    {isAr
                      ? 'لا يظهر للزوار أي قسم أو زر إلا بعد تفعيله هنا بما يناسب مجال مساحتك.'
                      : 'Only modules you turn ON appear to visitors — keep your Space clean and tailored.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {OPTIONAL_MODULE_DEFS.map((mod) => {
                    const checked = Boolean(modules[mod.k]);
                    const isSavedActive = Boolean(page.enabled_modules?.[mod.k]);
                    const effectiveState = getEffectiveModuleState(page, mod.k);
                    const digitalLocked = mod.k === 'digital_store' && !isApprovedDigitalSeller(page);
                    const hasPendingChange = checked !== isSavedActive;
                    return (
                      <div
                        key={mod.k}
                        className={`flex flex-col justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                          isSavedActive || checked
                            ? 'border-emerald-400/75 bg-white shadow-2xs dark:border-emerald-500/45 dark:bg-[#141724]'
                            : 'border-slate-200 bg-white/80 dark:border-white/10 dark:bg-[#141724]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className={`flex items-center gap-2 min-w-0 flex-1 ${digitalLocked ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={digitalLocked}
                              onChange={(e) =>
                                setModules((prev) => ({ ...prev, [mod.k]: e.target.checked }))
                              }
                              className="h-4 w-4 accent-emerald-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-white leading-snug">
                                {isAr ? mod.labelAr : mod.labelEn}
                              </div>
                              <span
                                data-testid={`module-status-badge-${mod.k}`}
                                className={`inline-flex items-center gap-1 text-[10px] font-bold mt-0.5 ${
                                  hasPendingChange
                                    ? 'text-amber-600 dark:text-amber-300'
                                    : isSavedActive
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : effectiveState === 'external_only'
                                        ? 'text-sky-600 dark:text-sky-400'
                                        : 'text-slate-400 dark:text-white/45'
                                }`}
                              >
                                {hasPendingChange ? (
                                  checked
                                    ? isAr ? '⏳ جاهز للتفعيل عند الحفظ' : '⏳ Pending enable'
                                    : isAr ? '⏳ سيتم الإخفاء عند الحفظ' : '⏳ Pending hide'
                                ) : isSavedActive ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>{isAr ? 'مفعّلة' : 'Enabled'}</span>
                                  </>
                                ) : effectiveState === 'external_only' ? (
                                  <>
                                    <Link2 className="w-3 h-3 shrink-0" />
                                    <span>{isAr ? 'رابط خارجي فقط' : 'External link only'}</span>
                                  </>
                                ) : (
                                  <span>{isAr ? 'غير مفعّلة' : 'Disabled'}</span>
                                )}
                              </span>
                            </div>
                          </label>

                          {isSavedActive && (
                            <button
                              type="button"
                              onClick={() => handleRequestHideSingleModule(mod)}
                              title={isAr ? 'إخفاء أو حذف الوحدة' : 'Hide or remove module'}
                              className="inline-flex items-center gap-1 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-950/30 dark:text-rose-300"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>{isAr ? 'إخفاء' : 'Hide'}</span>
                            </button>
                          )}
                        </div>

                        {digitalLocked && (
                          <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/70 px-2 py-1.5 flex items-center justify-between gap-2 text-[10px] dark:border-fuchsia-500/30 dark:bg-fuchsia-950/25">
                            <span className="inline-flex items-center gap-1 font-semibold text-fuchsia-800 dark:text-fuchsia-200">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>
                                {page.digital_seller_status === 'pending'
                                  ? isAr ? 'طلب الاعتماد قيد المراجعة' : 'Approval pending review'
                                  : isAr ? 'يتطلب اعتماد الإدارة أو وكالة إعلان' : 'Requires Admin / Agency approval'}
                              </span>
                            </span>
                            {typeof onOpenDigitalApproval === 'function' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenChange?.(false);
                                  onOpenDigitalApproval();
                                }}
                                className="rounded-md bg-fuchsia-600 px-2 py-0.5 font-bold text-white hover:bg-fuchsia-700 shrink-0"
                              >
                                {isAr ? 'المعرض والاعتماد' : 'Portfolio'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Custom Button & Tab Labels for All Modules & Links */}
                <div
                  data-testid="module-custom-labels-panel"
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 dark:border-white/10 dark:bg-[#141724]"
                >
                  <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-white">
                    <Tag className="w-3.5 h-3.5 text-sky-500" />
                    <span>{isAr ? 'تخصيص أسماء الأزرار والتبويبات (لجميع الأنشطة)' : 'Customize Button & Tab Labels'}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-white/60">
                    {isAr
                      ? 'اكتب أي اسم يناسب نشاطك لكل زر أو قسم (اتركه فارغاً للاسم التلقائي).'
                      : 'Set custom button names matching your business (leave blank for automatic defaults).'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CUSTOMIZABLE_MODULE_LABEL_KEYS.map((item) => (
                      <div key={item.key} className="space-y-0.5">
                        <label className="text-[10px] font-semibold text-slate-600 dark:text-white/75 block">
                          {isAr ? item.settingAr : item.settingEn}
                        </label>
                        <Input
                          maxLength={48}
                          value={moduleLabels[item.key] || ''}
                          onChange={(e) =>
                            setModuleLabels((prev) => ({ ...prev, [item.key]: e.target.value }))
                          }
                          placeholder={isAr ? item.placeholderAr : item.placeholderEn}
                          className="h-8 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {modules.booking && (
                  <div
                    data-testid="booking-availability-config"
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-3 dark:border-white/10 dark:bg-[#141724]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-white">
                        <CalendarCheck className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{isAr ? 'تخصيص نموذج الحجوزات والمواعيد المتاحة' : 'Booking Form & Available Slots'}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={bookingMode}
                        onChange={(e) => setBookingMode(e.target.value)}
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs dark:border-white/15 dark:bg-[#1a1e2e] dark:text-white"
                      >
                        <option value="auto">{isAr ? 'تلقائي حسب تصنيف المساحة' : 'Auto by Space Category'}</option>
                        <option value="table">{isAr ? 'حجز طاولة (مطعم / كافيه)' : 'Table Reservation'}</option>
                        <option value="appointment">{isAr ? 'حجز موعد / جلسة / خدمة' : 'Service Appointment'}</option>
                        <option value="visit">{isAr ? 'حجز زيارة / معاينة' : 'Visit / Consultation'}</option>
                      </select>
                      <Input
                        value={bookingServicesText}
                        onChange={(e) => setBookingServicesText(e.target.value)}
                        placeholder={isAr ? 'الخدمات مفصولة بفاصلة: قص، صبغة، استشارة...' : 'Services (comma-separated)...'}
                        className="h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                      />
                    </div>

                    <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-2 cursor-pointer dark:border-emerald-500/30 dark:bg-emerald-950/20">
                      <input
                        type="checkbox"
                        data-testid="booking-availability-toggle"
                        checked={bookingAvailabilityEnabled}
                        onChange={(e) => setBookingAvailabilityEnabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-600 shrink-0"
                      />
                      <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                        {isAr
                          ? 'تفعيل جدول المواعيد المتاحة (عرض الأوقات الفارغة فقط ومنع الحجز في الأيام المغلقة)'
                          : 'Enable Available Time Slots Schedule (enforce open days, slots & max capacity)'}
                      </span>
                    </label>

                    {bookingAvailabilityEnabled && (
                      <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-white/[0.02]">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-white/70 block mb-0.5">
                              {isAr ? 'مدة كل موعد (دقيقة)' : 'Slot Duration (min)'}
                            </label>
                            <select
                              value={bookingSlotDuration}
                              onChange={(e) => setBookingSlotDuration(e.target.value)}
                              className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#1a1e2e] dark:text-white"
                            >
                              {BOOKING_SLOT_DURATIONS.map((dur) => (
                                <option key={dur} value={String(dur)}>
                                  {dur} {isAr ? 'دقيقة' : 'min'}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-white/70 block mb-0.5">
                              {isAr ? 'أقصى حجوزات بنفس الوقت' : 'Max Bookings / Slot'}
                            </label>
                            <Input
                              type="number"
                              min={1}
                              max={50}
                              value={bookingMaxPerSlot}
                              onChange={(e) => setBookingMaxPerSlot(e.target.value)}
                              className="h-8 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-semibold text-slate-600 dark:text-white/70 block mb-0.5">
                              {isAr ? 'أقل مهلة قبل الحجز' : 'Min Advance Notice'}
                            </label>
                            <select
                              value={bookingMinLeadHours}
                              onChange={(e) => setBookingMinLeadHours(e.target.value)}
                              className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#1a1e2e] dark:text-white"
                            >
                              {[0, 1, 2, 4, 12, 24, 48].map((hr) => (
                                <option key={hr} value={String(hr)}>
                                  {hr === 0
                                    ? isAr ? 'فوري' : 'Immediate'
                                    : isAr ? `قبل ${hr} ساعة` : `${hr} hours before`}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 dark:text-white/70 block mb-0.5">
                            {isAr ? 'تواريخ الإجازات المغلقة (اختياري، مفصولة بفاصلة YYYY-MM-DD)' : 'Closed / Holiday Dates (YYYY-MM-DD, comma-separated)'}
                          </label>
                          <Input
                            value={bookingBlockedDatesText}
                            onChange={(e) => setBookingBlockedDatesText(e.target.value)}
                            dir="ltr"
                            placeholder="2026-12-25, 2026-12-31"
                            className="h-8 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
                          />
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-white/80">
                            {isAr ? 'أيام وساعات استقبال الحجوزات:' : 'Available Booking Days & Hours:'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setBookingSchedule({ ...DEFAULT_BOOKING_SCHEDULE, ...weeklyHours })}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-300"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{isAr ? 'نسخ من ساعات العمل' : 'Copy from Hours'}</span>
                          </button>
                        </div>

                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {BOOKING_DAY_DEFS.map((day) => {
                            const row = bookingSchedule[day.key] || { closed: false, open: '09:00', close: '21:00' };
                            return (
                              <div key={day.key} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <label className="inline-flex items-center gap-1.5 min-w-[85px] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!row.closed}
                                    onChange={(e) =>
                                      setBookingSchedule((prev) => ({
                                        ...prev,
                                        [day.key]: { ...row, closed: !e.target.checked },
                                      }))
                                    }
                                    className="accent-emerald-600"
                                  />
                                  <span className="font-semibold">{isAr ? day.labelAr : day.labelEn}</span>
                                </label>
                                {row.closed ? (
                                  <span className="text-rose-500 font-semibold">{isAr ? 'مغلق' : 'Closed'}</span>
                                ) : (
                                  <div className="flex items-center gap-1.5" dir="ltr">
                                    <input
                                      type="time"
                                      value={row.open || '09:00'}
                                      onChange={(e) =>
                                        setBookingSchedule((prev) => ({
                                          ...prev,
                                          [day.key]: { ...row, open: e.target.value },
                                        }))
                                      }
                                      className="h-7 rounded border border-slate-200 bg-white px-1.5 dark:border-white/15 dark:bg-[#1a1e2e]"
                                    />
                                    <span>–</span>
                                    <input
                                      type="time"
                                      value={row.close || '21:00'}
                                      onChange={(e) =>
                                        setBookingSchedule((prev) => ({
                                          ...prev,
                                          [day.key]: { ...row, close: e.target.value },
                                        }))
                                      }
                                      className="h-7 rounded border border-slate-200 bg-white px-1.5 dark:border-white/15 dark:bg-[#1a1e2e]"
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {modules.hours && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 dark:border-white/10 dark:bg-[#141724]">
                    <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-white">
                      <Clock className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{isAr ? 'جدول ساعات العمل الأسبوعي' : 'Weekly Opening Hours'}</span>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {WEEK_DAYS.map((day) => {
                        const row = weeklyHours[day.key] || { closed: false, open: '09:00', close: '22:00' };
                        return (
                          <div key={day.key} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <label className="inline-flex items-center gap-1.5 min-w-[85px] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!row.closed}
                                onChange={(e) =>
                                  setWeeklyHours((prev) => ({
                                    ...prev,
                                    [day.key]: { ...row, closed: !e.target.checked },
                                  }))
                                }
                                className="accent-emerald-600"
                              />
                              <span className="font-semibold">{isAr ? day.labelAr : day.labelEn}</span>
                            </label>
                            {row.closed ? (
                              <span className="text-rose-500 font-semibold">{isAr ? 'مغلق' : 'Closed'}</span>
                            ) : (
                              <div className="flex items-center gap-1.5" dir="ltr">
                                <input
                                  type="time"
                                  value={row.open || '09:00'}
                                  onChange={(e) =>
                                    setWeeklyHours((prev) => ({
                                      ...prev,
                                      [day.key]: { ...row, open: e.target.value },
                                    }))
                                  }
                                  className="h-7 rounded border border-slate-200 bg-slate-50 px-1.5 dark:border-white/15 dark:bg-[#1a1e2e]"
                                />
                                <span>–</span>
                                <input
                                  type="time"
                                  value={row.close || '22:00'}
                                  onChange={(e) =>
                                    setWeeklyHours((prev) => ({
                                      ...prev,
                                      [day.key]: { ...row, close: e.target.value },
                                    }))
                                  }
                                  className="h-7 rounded border border-slate-200 bg-slate-50 px-1.5 dark:border-white/15 dark:bg-[#1a1e2e]"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <Button
                  type="button"
                  disabled={savingModules}
                  onClick={handleSaveModules}
                  className="w-full bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs"
                >
                  {savingModules && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                  {isAr ? 'حفظ إعدادات الوحدات' : 'Save Space Modules'}
                </Button>
              </div>
            )}

            {/* Owner-only Ownership Transfer (Coins Paid -> 1:1 Gems Received + USD Calculator) */}
            {isOwner && (
              <div className="rounded-2xl border border-amber-300/70 bg-amber-50/40 p-3.5 space-y-3 dark:border-amber-400/25 dark:bg-amber-950/15">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ArrowRightLeft className="w-4 h-4 text-amber-500" />
                    <span>{isAr ? 'نقل ملكية المساحة إلى عميل' : 'Transfer Ownership to Client'}</span>
                  </h4>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    {isAr ? '1 كوين = 1 جوهرة · 0% عمولة' : '1 Coin = 1 Gem · 0% Fee'}
                  </span>
                </div>

                {isApprovedDigitalSeller(page) && !pendingOutgoing ? (
                  <div
                    data-testid="creator-transfer-locked-notice"
                    className="rounded-xl border border-indigo-300/80 bg-indigo-50/80 p-3 flex items-start gap-2.5 text-[11px] text-indigo-950 dark:border-indigo-500/35 dark:bg-indigo-950/30 dark:text-indigo-100"
                  >
                    <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <div className="font-bold">
                        {isAr
                          ? 'نقل الملكية والبيع غير متاح لصفحة المحتوى الإبداعي المعتمدة'
                          : 'Ownership Transfer Locked for Approved Creative Space'}
                      </div>
                      <p className="text-indigo-900/80 dark:text-indigo-200/80">
                        {isAr
                          ? 'بعد اعتماد هذه الصفحة من الإدارة أو وكالة الإعلان لا يمكن بيعها أو نقل ملكيتها لمستخدم آخر. يمكنك إنشاء مساحات جديدة خاصة بالعملاء ونقل ملكيتها أو عرضها مباشرة داخل المتجر الرقمي في صفحتك.'
                          : 'Once a Creative Space is approved by Admin or an Ad Agency, it is permanently bound to your creator identity. To deliver a Space to a client, create a dedicated Space for them and transfer it or showcase it in your Digital Store.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-slate-600 dark:text-white/65">
                      {isAr
                        ? 'يدفع العميل المقابل بعملات فامو (كوينز)، وتستلم نفس القيمة كجواهر صافية قابلة للسحب المباشر (كل 1,500 جوهرة = $1 سحب).'
                        : 'Client pays in Famo Coins, and you receive 100% as withdrawable Gems (1,500 Gems = $1 USD withdrawal).'}
                    </p>

                {pendingOutgoing ? (
                  <div className="rounded-xl border border-amber-300 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 dark:border-amber-400/30 dark:bg-[#141724]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={pendingOutgoing.to_profile?.avatar_url || '/default-avatar.svg'}
                        alt=""
                        className="h-9 w-9 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {isAr ? 'دعوة معلّقة إلى: ' : 'Pending invite to: '}
                          {pendingOutgoing.to_profile?.name}
                        </div>
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                          {pendingOutgoing.price_coins > 0
                            ? `${Number(pendingOutgoing.price_coins).toLocaleString()} ${isAr ? 'كوينز ← جواهر' : 'Coins → Gems'}`
                            : isAr ? 'نقل مجاني (0 عملة)' : 'Free transfer (0 Coins)'}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={transferBusy}
                      onClick={() => handleCancelTransfer(pendingOutgoing.id)}
                      className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 text-xs shrink-0"
                    >
                      <X className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'إلغاء الدعوة' : 'Cancel Invite'}
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSendTransferInvite} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#141724]">
                    {transferRecipient ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50/70 p-2 dark:border-emerald-500/35 dark:bg-emerald-950/25">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={transferRecipient.avatar_url || '/default-avatar.svg'}
                            alt=""
                            className="h-8 w-8 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{transferRecipient.name}</div>
                            <div className="text-[10px] text-slate-500">#{transferRecipient.profile_id}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTransferRecipient(null)}
                          className="text-slate-500 hover:text-rose-600 p-1"
                          aria-label={isAr ? 'تغيير العميل' : 'Change recipient'}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                          <Input
                            value={transferSearch}
                            onChange={(e) => setTransferSearch(e.target.value)}
                            placeholder={isAr ? 'ابحث باسم حساب العميل أو الرقم التعريفي...' : 'Search client name or ID...'}
                            className="ps-8 h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                          />
                        </div>
                        {transferSearching && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{isAr ? 'جارٍ البحث...' : 'Searching...'}</span>
                          </div>
                        )}
                        {!transferSearching && transferSearch.trim().length > 0 && transferResults.length === 0 && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
                            {isAr
                              ? 'لا توجد نتائج مطابقة لهذا الاسم أو الرقم التعريفي.'
                              : 'No matching account found for that name or ID.'}
                          </div>
                        )}
                        {transferResults.length > 0 && (
                          <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
                            {transferResults.slice(0, 5).map((person) => (
                              <button
                                key={person.id}
                                type="button"
                                onClick={() => setTransferRecipient(person)}
                                className="w-full p-2 flex items-center justify-between gap-2 text-start hover:bg-slate-50 dark:hover:bg-white/5"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <img
                                    src={person.avatar_url || '/default-avatar.svg'}
                                    alt=""
                                    className="h-7 w-7 rounded-full object-cover shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate font-semibold">{person.name}</div>
                                    <div className="text-[10px] text-slate-400">#{person.profile_id}</div>
                                  </div>
                                </div>
                                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                  {isAr ? 'اختيار' : 'Select'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700 dark:text-white/80 flex items-center gap-1">
                          <Gem className="w-3.5 h-3.5 text-fuchsia-500" />
                          <span>{isAr ? 'قيمة السحب المطلوبة (USD $)' : 'Net Cash-Out Target (USD $)'}</span>
                        </span>
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          max="30000"
                          value={transferUsd}
                          onChange={(e) => handleUsdChange(e.target.value)}
                          dir="ltr"
                          className="h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-semibold text-slate-700 dark:text-white/80 flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-amber-500" />
                          <span>{isAr ? 'يظهر للعميل بالكوينز (= الجواهر)' : 'Price in Coins (= Gems)'}</span>
                        </span>
                        <Input
                          type="number"
                          min="0"
                          max="50000000"
                          value={transferPrice}
                          onChange={(e) => handleCoinsChange(e.target.value)}
                          dir="ltr"
                          className="h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                        />
                      </label>
                    </div>

                    {parsedCoins > 0 && (
                      <div className="rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/25 px-3 py-2 text-[11px] font-bold text-fuchsia-900 dark:text-fuchsia-200">
                        {isAr
                          ? `يدفع العميل ${parsedCoins.toLocaleString()} كوينز ← تصلك ${parsedCoins.toLocaleString()} جوهرة صافية (قيمة سحب ≈ $${(parsedCoins / GEMS_PER_USD_WITHDRAWAL).toFixed(2)})`
                          : `Client pays ${parsedCoins.toLocaleString()} Coins → You receive ${parsedCoins.toLocaleString()} Gems (≈ $${(parsedCoins / GEMS_PER_USD_WITHDRAWAL).toFixed(2)} payout)`}
                      </div>
                    )}

                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-white/80">
                        {isAr ? 'ملاحظة للعميل (اختياري)' : 'Note to Client (optional)'}
                      </span>
                      <Input
                        value={transferNote}
                        maxLength={250}
                        onChange={(e) => setTransferNote(e.target.value)}
                        placeholder={isAr ? 'اتفاق تصميم المساحة...' : 'Agreement note...'}
                        className="h-9 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                      />
                    </label>

                    <Button
                      type="submit"
                      disabled={!transferRecipient?.id || transferBusy}
                      className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                    >
                      {transferBusy && <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />}
                      {isAr ? 'إرسال دعوة نقل الملكية' : 'Send Ownership Transfer Invite'}
                    </Button>
                  </form>
                )}
                  </>
                )}
              </div>
            )}

            {/* Moderators Management */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-500" />
                  <span>{t('phase6.settings.mods_heading', { defaultValue: isAr ? 'مشرفو المساحة وفريق العمل' : 'Space Moderators & Team' })}</span>
                </h4>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-white/80">
                  {moderators.length}
                </span>
              </div>

              {canManageTeam && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-white/10 dark:bg-[#141724]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={isAr ? 'ابحث باسم العضو لإضافته مشرفاً...' : 'Search member to assign...'}
                        className="ps-8 h-9 text-xs bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                      />
                    </div>
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value)}
                      className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#1a1e2e] dark:text-white"
                    >
                      <option value="moderator">{isAr ? 'مشرف (رد ونشر وإحصائيات)' : 'Moderator'}</option>
                      <option value="editor">{isAr ? 'محرر (نشر وتعديل محتوى)' : 'Editor'}</option>
                      <option value="admin">{isAr ? 'مدير كامل الصلاحيات' : 'Space Admin (Full)'}</option>
                    </select>
                  </div>

                  {selectedRole !== 'admin' && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-700 dark:text-white/80">
                      {[
                        { k: 'canPublish', label: isAr ? 'النشر باسم المساحة' : 'Publish' },
                        { k: 'canReplyMessages', label: isAr ? 'الرد على الرسائل' : 'Messages' },
                        { k: 'canViewAnalytics', label: isAr ? 'عرض الإحصائيات' : 'Analytics' },
                        { k: 'canEditPage', label: isAr ? 'تعديل بيانات المساحة' : 'Edit Space' },
                      ].map((opt) => (
                        <label key={opt.k} className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={perms[opt.k]}
                            onChange={(e) => setPerms((p) => ({ ...p, [opt.k]: e.target.checked }))}
                            className="accent-amber-500"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {searching && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-white/60">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isAr ? 'جارٍ البحث...' : 'Searching...'}</span>
                    </div>
                  )}

                  {!searching && searchQuery.trim().length > 0 && searchResults.length === 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
                      {isAr
                        ? 'لا توجد حسابات مطابقة لبحثك.'
                        : 'No matching accounts found.'}
                    </div>
                  )}

                  {searchResults.length > 0 && (
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
                      {searchResults.slice(0, 6).map((person) => (
                        <div key={person.id} className="p-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={person.avatar_url || '/default-avatar.svg'}
                              alt=""
                              className="h-7 w-7 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900 dark:text-white">{person.name}</div>
                              <div className="text-[10px] text-slate-400">#{person.profile_id}</div>
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyUserId === person.id}
                            onClick={() => handleAssignModerator(person)}
                            className="h-7 px-2.5 text-[11px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                          >
                            <UserPlus className="w-3 h-3 me-1" />
                            {isAr ? 'تعيين' : 'Assign'}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {loadingMods ? (
                <div className="py-4 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
                </div>
              ) : moderators.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-white/55 text-center py-3">
                  {t('phase6.settings.no_mods', {
                    defaultValue: isAr ? 'لم يتم تعيين مشرفين إضافيين لهذه المساحة بعد.' : 'No moderators assigned yet.',
                  })}
                </p>
              ) : (
                <div className="space-y-2">
                  {moderators.map((mod) => (
                    <div
                      key={mod.id}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2 dark:border-white/10 dark:bg-[#141724]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={mod.profile?.avatar_url || '/default-avatar.svg'}
                            alt=""
                            className="h-8 w-8 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-bold text-slate-900 dark:text-white">
                                {mod.profile?.name || 'Member'}
                              </span>
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                <Shield className="inline w-2.5 h-2.5 me-0.5" />
                                {mod.role}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">#{mod.profile?.profile_id}</div>
                          </div>
                        </div>

                        {canManageTeam && (
                          <button
                            type="button"
                            disabled={busyUserId === mod.user_id}
                            onClick={() => handleRemoveModerator(mod.user_id)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 transition"
                            title={isAr ? 'إزالة المشرف' : 'Remove moderator'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {canManageTeam && (
                        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 dark:border-white/5 text-[10px]">
                          {[
                            { k: 'can_publish', label: isAr ? 'النشر' : 'Publish' },
                            { k: 'can_reply_messages', label: isAr ? 'الرسائل' : 'Inbox' },
                            { k: 'can_view_analytics', label: isAr ? 'الإحصائيات' : 'Analytics' },
                            { k: 'can_edit_page', label: isAr ? 'التعديل' : 'Edit' },
                          ].map((perm) => (
                            <button
                              key={perm.k}
                              type="button"
                              disabled={busyUserId === mod.user_id || mod.role === 'admin'}
                              onClick={() => handleToggleModPerm(mod, { [perm.k]: !mod[perm.k] })}
                              className={`rounded-full px-2 py-0.5 font-semibold border transition ${
                                mod[perm.k] || mod.role === 'admin'
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                  : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-white/40'
                              }`}
                            >
                              {perm.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Exclusive Owner Lifecycle Controls: Pause / Reactivate & Permanent Delete */}
            {isOwner && (
              <div className="rounded-2xl border border-rose-300/70 bg-rose-50/40 p-3.5 space-y-3 dark:border-rose-500/30 dark:bg-rose-950/15">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    <span>{isAr ? 'إدارة حالة المساحة (صلاحية المالك فقط)' : 'Space Status & Ownership Controls'}</span>
                  </h4>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      page.is_active
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {page.is_active ? (isAr ? 'نشطة' : 'Active') : isAr ? 'متوقفة مؤقتاً' : 'Paused'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={statusBusy}
                    onClick={handleToggleActive}
                    className="flex-1 justify-start border-amber-400/60 bg-white text-amber-900 hover:bg-amber-50 dark:bg-white/10 dark:text-amber-200 dark:border-amber-400/40"
                  >
                    {statusBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : page.is_active ? (
                      <PauseCircle className="w-4 h-4 me-2 text-amber-600" />
                    ) : (
                      <PlayCircle className="w-4 h-4 me-2 text-emerald-500" />
                    )}
                    {page.is_active
                      ? isAr ? 'إيقاف المساحة مؤقتاً' : 'Pause Space Temporarily'
                      : isAr ? 'إعادة تفعيل المساحة' : 'Reactivate Space'}
                  </Button>

                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setDeleteConfirmText('');
                      setDeleteDialogOpen(true);
                    }}
                    className="flex-1 justify-start font-bold"
                  >
                    <Trash2 className="w-4 h-4 me-2" />
                    {isAr ? 'حذف المساحة نهائياً' : 'Delete Space Permanently'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <SpaceQrCardModal open={qrOpen} onOpenChange={setQrOpen} page={page} isAr={isAr} />

      {/* Hide / Remove Optional Module Confirmation Dialog */}
      <Dialog open={Boolean(confirmHideState)} onOpenChange={(v) => !v && setConfirmHideState(null)}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="max-w-md w-[94vw] bg-white border border-amber-300 text-slate-900 p-5 dark:bg-[#0f111a] dark:border-amber-500/40 dark:text-white"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-amber-700 dark:text-amber-300">
              <EyeOff className="w-5 h-5 shrink-0" />
              <span>{isAr ? 'تأكيد إخفاء الوحدة' : 'Confirm Hiding Module'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-white/70">
              {isAr
                ? 'سيتم إخفاء هذه الوحدة من مساحتك ولن تظهر للزوار (تظل بياناتها محفوظة إذا أعدت تفعيلها لاحقاً).'
                : 'This module will be hidden from your Space visitors (your saved data remains safe if you re-enable it later).'}
            </DialogDescription>
          </DialogHeader>

          {confirmHideState && (
            <div className="space-y-3 text-xs pt-1">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
                {confirmHideState.hiddenNames.join(' • ')}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmHideState(null)}
                  className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  {isAr ? 'تراجع' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={savingModules}
                  onClick={() =>
                    commitModulesUpdate(confirmHideState.nextModules, {
                      addedNames: confirmHideState.addedNames,
                      hiddenNames: confirmHideState.hiddenNames,
                    })
                  }
                  className="font-bold"
                >
                  {savingModules && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                  {isAr ? 'تأكيد الإخفاء' : 'Confirm Hide'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Strict Permanent Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="max-w-md w-[95vw] bg-white border border-rose-300 text-slate-900 p-5 dark:bg-[#0f111a] dark:border-rose-500/40 dark:text-white"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5" />
              <span>{isAr ? 'تأكيد الحذف النهائي للمساحة' : 'Confirm Permanent Deletion'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-white/70">
              {isAr
                ? `هذا الإجراء لا يمكن التراجع عنه وسيحذف المساحة "${page.name}" وبياناتها بالكامل. اكتب اسم المساحة بالضبط للتأكيد.`
                : `This action cannot be undone and permanently deletes "${page.name}". Type the exact Space name to confirm.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 font-mono font-bold text-rose-800 dark:bg-rose-950/35 dark:border-rose-500/35 dark:text-rose-200">
              {page.name}
            </div>
            <Input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={isAr ? 'اكتب اسم المساحة هنا للتأكيد...' : 'Type Space name here...'}
              className="bg-slate-50 border-slate-300 text-slate-900 dark:bg-white/5 dark:border-white/20 dark:text-white"
            />
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteDialogOpen(false)}
                className="border-slate-300 bg-white text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-white"
              >
                {isAr ? 'تراجع' : 'Cancel'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={!confirmMatches || deleteBusy}
                onClick={handlePermanentDelete}
                className="font-bold"
              >
                {deleteBusy && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {isAr ? 'حذف نهائياً الآن' : 'Confirm Permanent Delete'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Home,
  Image,
  Inbox,
  Info,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Newspaper,
  Package,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  QrCode,
  Search,
  Settings,
  Share2,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useIsDarkMode from '@/hooks/useIsDarkMode';
import {
  BUSINESS_CATEGORIES,
  getBusinessPageDetail,
  listBusinessPagePosts,
  listBusinessPageScheduleEvents,
  listBusinessPages,
  ownerSetBusinessPageActive,
  ownerSetBusinessPagePrivacy,
  recordBusinessPageEvent,
  saveBusinessPage,
  toggleFollowBusinessPage,
  uploadBusinessAsset,
} from '@/lib/phase6Service';
import { BusinessCategoryChip, CreatorTierBadge, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import BusinessPageFeedSection from '@/components/business/BusinessPageFeedSection';
import BusinessPageShareModal from '@/components/business/BusinessPageShareModal';
import BusinessPageChatModal from '@/components/business/BusinessPageChatModal';
import BusinessPageInboxPanel from '@/components/business/BusinessPageInboxPanel';
import BusinessPageAnalyticsPanel from '@/components/business/BusinessPageAnalyticsPanel';
import BusinessPageSettingsModal from '@/components/business/BusinessPageSettingsModal';
import SpaceQrCardModal from '@/components/business/SpaceQrCardModal';
import BusinessPageFollowersModal from '@/components/business/BusinessPageFollowersModal';
import SpaceEventsSection from '@/components/business/SpaceEventsSection';
import SpaceTransferInboxBanner from '@/components/business/SpaceTransferInboxBanner';
import SpaceCatalogSection, { getCatalogTabLabel } from '@/components/business/SpaceCatalogSection';
import SpaceBookingSection, { getBookingTabLabel } from '@/components/business/SpaceBookingSection';
import SpaceCouponsSection from '@/components/business/SpaceCouponsSection';
import SpaceReviewsSection from '@/components/business/SpaceReviewsSection';
import SpaceDigitalStoreSection from '@/components/business/SpaceDigitalStoreSection';
import SpaceCreatorPortfolioApproval from '@/components/business/SpaceCreatorPortfolioApproval';
import SpaceDigitalOffersBanner from '@/components/business/SpaceDigitalOffersBanner';
import SpaceFrontShowcaseStrip from '@/components/business/SpaceFrontShowcaseStrip';
import {
  buildPrivateSpacePreviewUrl,
  isApprovedDigitalSeller,
  resolveSpaceModuleLabel,
} from '@/lib/businessSpaceHelpers';
import KycVerificationModal from '@/components/verification/KycVerificationModal';
import CountrySelect from '@/components/CountrySelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { normalizePost, hydrateMissingPostAudio } from '@/lib/postsService';
import { DEFAULT_BUSINESS_LOGO_URL } from '@/lib/avatarPolicy';

function computeOpenNow(weeklyHours) {
  if (!weeklyHours || typeof weeklyHours !== 'object') return { known: false, isOpen: false };
  const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const now = new Date();
  const row = weeklyHours[keys[now.getDay()]];
  if (!row) return { known: false, isOpen: false };
  if (row.closed) return { known: true, isOpen: false };
  const parseMins = (val) => {
    const [h, m] = String(val || '').split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  };
  const openMins = parseMins(row.open);
  const closeMins = parseMins(row.close);
  if (openMins === null || closeMins === null) return { known: false, isOpen: false };
  const cur = now.getHours() * 60 + now.getMinutes();
  const isOpen = closeMins > openMins ? cur >= openMins && cur < closeMins : cur >= openMins || cur < closeMins;
  return { known: true, isOpen };
}

const EMPTY_FORM = {
  id: '',
  name: '',
  category: 'restaurant_cafe',
  tagline: '',
  bio: '',
  logo_url: '',
  cover_url: '',
  country_code: 'SA',
  city: '',
  address: '',
  working_hours: '',
  website_url: '',
  phone: '',
  email: '',
  menu_url: '',
  booking_url: '',
  directions_url: '',
  hide_directions: false,
  is_unlisted: false,
  cta_type: 'chat',
  cta_label: '',
  cta_value: '',
};

const CTA_OPTIONS = [
  { id: 'chat', labelAr: 'تواصل عبر محادثة الصفحة', labelEn: 'Page Direct Chat' },
  { id: 'website', labelAr: 'زيارة الموقع الإلكتروني', labelEn: 'Visit Website' },
  { id: 'store', labelAr: 'تصفح المتجر / الطلب', labelEn: 'Browse Store / Order' },
  { id: 'phone', labelAr: 'اتصال هاتفي', labelEn: 'Call Phone' },
  { id: 'email', labelAr: 'مراسلة بريدية', labelEn: 'Send Email' },
];

export default function BusinessPagesHub() {
  const { slugOrId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDark = useIsDarkMode();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).startsWith('ar');

  const [tab, setTab] = useState('all'); // 'all' | 'following' | 'mine'
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCountry, setFilterCountry] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [pages, setPages] = useState([]);
  const [loadingList, setLoadingList] = useState(true);

  const [detail, setDetail] = useState(null);
  const [detailPosts, setDetailPosts] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState('posts'); // 'posts' | 'media' | 'catalog' | 'booking' | 'events' | 'coupons' | 'reviews' | 'about' | 'inbox' | 'analytics'
  const [showPageComposer, setShowPageComposer] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [kycOpen, setKycOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [followersModalOpen, setFollowersModalOpen] = useState(false);
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [visitorUnreadCount, setVisitorUnreadCount] = useState(0);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [resumingPaused, setResumingPaused] = useState(false);
  const [privateBlocked, setPrivateBlocked] = useState(false);
  const [privacyUpdating, setPrivacyUpdating] = useState(false);
  const [pendingDigitalProductId, setPendingDigitalProductId] = useState(null);

  const fetchPages = useCallback(async () => {
    if ((tab === 'mine' || tab === 'following') && !user?.id) {
      setPages([]);
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const rows = await listBusinessPages({
        ownerId: tab === 'mine' ? user?.id : null,
        followingOnly: tab === 'following',
        category: selectedCategory || null,
        search: searchQuery.trim() || null,
        countryCode: filterCountry || null,
        city: filterCity.trim() || null,
        limit: 60,
      });
      setPages(rows || []);
    } catch (err) {
      console.error('[BusinessPagesHub] list failed:', err);
      setPages([]);
    } finally {
      setLoadingList(false);
    }
  }, [tab, user?.id, selectedCategory, searchQuery, filterCountry, filterCity]);

  const accessTokenParam = searchParams.get('access') || null;

  const fetchDetail = useCallback(async () => {
    if (!slugOrId) {
      setPrivateBlocked(false);
      setDetail(null);
      setDetailPosts([]);
      setUpcomingEvents([]);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await getBusinessPageDetail(slugOrId, accessTokenParam);
      if (res?._privateBlocked) {
        setPrivateBlocked(true);
        setDetail(null);
        setDetailPosts([]);
        setUpcomingEvents([]);
        return;
      }
      setPrivateBlocked(false);
      setDetail(res);
      setUnreadInboxCount(Number(res?.unread_messages_count || 0));
      setVisitorUnreadCount(Number(res?.visitor_unread_count || 0));
      if (res?.id) {
        recordBusinessPageEvent(res.id, 'view');
        const [rawPosts, schedEvents] = await Promise.all([
          listBusinessPagePosts(res.id, 60).catch(() => []),
          listBusinessPageScheduleEvents(res.id, false).catch(() => []),
        ]);
        setUpcomingEvents(Array.isArray(schedEvents) ? schedEvents : []);
        const fallbackBp = {
          id: res.id,
          slug: res.slug,
          name: res.name,
          category: res.category,
          logo_url: res.logo_url,
          is_verified: res.is_verified,
          verified_until: res.verified_until,
          cta_type: res.cta_type,
          cta_label: res.cta_label,
          cta_value: res.cta_value,
          owner_user_id: res.owner_user_id,
        };
        const normalized = (Array.isArray(rawPosts) ? rawPosts : [])
          .map((raw) => {
            const norm = normalizePost(raw);
            if (!norm) return null;
            return {
              ...norm,
              content_kind: raw.content_kind ?? 'standard',
              expires_at: raw.expires_at ?? null,
              business_page_id: raw.business_page_id ?? res.id,
              business_page: raw.business_page ?? fallbackBp,
              promotion: raw.promotion ?? null,
            };
          })
          .filter(Boolean);
        await hydrateMissingPostAudio(normalized).catch(() => {});
        setDetailPosts(normalized);
      }
    } catch (err) {
      console.error('[BusinessPagesHub] detail failed:', err);
      setPrivateBlocked(false);
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, [slugOrId, accessTokenParam]);

  useEffect(() => {
    if (slugOrId) {
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        if (document.documentElement) document.documentElement.scrollTop = 0;
        if (document.body) document.body.scrollTop = 0;
      }
      const requestedTab = searchParams.get('tab');
      const allowedTabs = new Set([
        'posts',
        'media',
        'catalog',
        'digital_store',
        'booking',
        'events',
        'coupons',
        'reviews',
        'about',
        'inbox',
        'analytics',
      ]);
      setDetailTab(allowedTabs.has(requestedTab) ? requestedTab : 'posts');
      fetchDetail();
    } else {
      fetchPages();
    }
  }, [slugOrId, fetchDetail, fetchPages, searchParams]);

  useEffect(() => {
    if (!detail) return;
    const mods = detail.enabled_modules || {};
    const hasPortfolioOrCreative = Boolean(
      mods.digital_store ||
        detail.category === 'creative_content' ||
        (Array.isArray(detail.creator_portfolio) && detail.creator_portfolio.length > 0) ||
        detail.digital_seller_status === 'pending' ||
        detail.digital_seller_status === 'rejected'
    );
    if (
      (detailTab === 'catalog' && !mods.catalog) ||
      (detailTab === 'digital_store' && !hasPortfolioOrCreative) ||
      (detailTab === 'booking' && !mods.booking) ||
      (detailTab === 'coupons' && !mods.coupons) ||
      (detailTab === 'reviews' && !mods.reviews) ||
      (detailTab === 'events' && !mods.events)
    ) {
      setDetailTab('posts');
    }
  }, [detail, detailTab]);

  useEffect(() => {
    if (!slugOrId && searchParams.get('create') === '1' && user?.id) {
      setForm(EMPTY_FORM);
      setEditorOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
  }, [slugOrId, searchParams, setSearchParams, user?.id]);

  const openCreateModal = () => {
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    setForm(EMPTY_FORM);
    setEditorOpen(true);
  };

  const openEditModal = (page) => {
    setForm({
      id: page.id || '',
      name: page.name || '',
      category: page.category || 'restaurant_cafe',
      tagline: page.tagline || '',
      bio: page.bio || '',
      logo_url: page.logo_url || '',
      cover_url: page.cover_url || '',
      country_code: page.country_code || 'SA',
      city: page.city || '',
      address: page.address || '',
      working_hours: page.working_hours || '',
      website_url: page.website_url || '',
      phone: page.phone || '',
      email: page.email || '',
      menu_url: page.menu_url || '',
      booking_url: page.booking_url || '',
      directions_url: page.directions_url || '',
      hide_directions: Boolean(page.hide_directions),
      is_unlisted: Boolean(page.is_unlisted),
      cta_type: page.cta_type || 'chat',
      cta_label: page.cta_label || '',
      cta_value: page.cta_value || '',
    });
    setEditorOpen(true);
  };

  const handleAssetUpload = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    const isLogo = field === 'logo_url';
    if (isLogo) setUploadingLogo(true);
    else setUploadingCover(true);
    try {
      const { publicUrl } = await uploadBusinessAsset(user.id, file, isLogo ? 'logos' : 'covers');
      setForm((prev) => ({ ...prev, [field]: publicUrl }));
    } catch (err) {
      toast({ title: isAr ? 'فشل رفع الصورة' : 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      if (isLogo) setUploadingLogo(false);
      else setUploadingCover(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    if (form.name.trim().length < 2) {
      toast({ title: isAr ? 'يرجى إدخال اسم الصفحة التجارية' : 'Business name required', variant: 'destructive' });
      return;
    }
    if (!form.id && !String(form.logo_url || '').trim()) {
      toast({
        title: isAr ? 'شعار النشاط مطلوب' : 'Brand logo required',
        description: isAr
          ? 'يرجى رفع شعار لصفحة الأعمال قبل الإنشاء حتى لا تظهر المنشورات بدون هوية.'
          : 'Please upload a brand logo before creating your business page.',
        variant: 'destructive',
      });
      return;
    }
    if (!form.id && !String(form.cover_url || '').trim()) {
      toast({
        title: isAr ? 'صورة الغلاف مطلوبة' : 'Cover banner required',
        description: isAr
          ? 'يرجى رفع صورة غلاف لصفحة الأعمال لإكمال الإنشاء.'
          : 'Please upload a cover banner to finish creating your business page.',
        variant: 'destructive',
      });
      return;
    }
    setSavingForm(true);
    try {
      const res = await saveBusinessPage(form);
      toast({
        title: form.id
          ? isAr ? 'تم تحديث صفحة الأعمال' : 'Business page updated'
          : isAr ? 'تم إنشاء صفحة الأعمال بنجاح' : 'Business page created',
        description: isAr
          ? 'يمكنك الآن النشر وفتح الغرف باسم صفحتك أو إدارة المشرفين من الإعدادات.'
          : 'You can now publish posts/rooms under this page or manage moderators in Settings.',
      });
      setEditorOpen(false);
      if (res?.page?.slug && res.page.slug !== slugOrId) {
        navigate(`/business/${res.page.slug}`);
      } else if (slugOrId) {
        await fetchDetail();
      } else {
        await fetchPages();
      }
    } catch (err) {
      const code = String(err?.message || '');
      const friendlyDesc =
        code === 'business_logo_required'
          ? isAr ? 'يرجى رفع شعار النشاط أولاً.' : 'Please upload a brand logo first.'
          : code === 'business_cover_required'
            ? isAr ? 'يرجى رفع صورة الغلاف أولاً.' : 'Please upload a cover banner first.'
            : err?.message;
      toast({ title: isAr ? 'تعذر حفظ الصفحة' : 'Save failed', description: friendlyDesc, variant: 'destructive' });
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleFollow = async (page) => {
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    try {
      const res = await toggleFollowBusinessPage(page.id);
      if (detail && detail.id === page.id) {
        setDetail((prev) => ({ ...prev, is_following: res.following, followers_count: res.followers_count }));
      }
      setPages((prev) => {
        if (tab === 'following' && !res.following) {
          return prev.filter((p) => p.id !== page.id);
        }
        return prev.map((p) =>
          p.id === page.id ? { ...p, is_following: res.following, followers_count: res.followers_count } : p
        );
      });
    } catch (err) {
      toast({ title: isAr ? 'تعذر المتابعة' : 'Follow failed', description: err?.message, variant: 'destructive' });
    }
  };

  const handleOpenPageChat = (targetPage) => {
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    if (targetPage?.id) {
      recordBusinessPageEvent(targetPage.id, 'cta_click');
    }
    setVisitorUnreadCount(0);
    setChatOpen(true);
  };

  const handleCtaAction = (page) => {
    recordBusinessPageEvent(page.id, 'cta_click');
    const type = page.cta_type || 'chat';
    if (type === 'phone' && (page.cta_value || page.phone)) {
      window.location.href = `tel:${page.cta_value || page.phone}`;
      return;
    }
    if (type === 'email' && (page.cta_value || page.email)) {
      window.location.href = `mailto:${page.cta_value || page.email}`;
      return;
    }
    if ((type === 'website' || type === 'store') && (page.cta_value || page.website_url)) {
      const raw = page.cta_value || page.website_url;
      const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    handleOpenPageChat(page);
  };

  const handleCopyPageUrl = async (page) => {
    const url = `https://getfamo.com/business/${page.slug || page.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast({ title: t('s1.share.link_copied') });
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast({ title: t('s1.share.copy_failed'), variant: 'destructive' });
    }
  };

  const scrollOnFocus = (e) => {
    try {
      e.target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      /* ignore */
    }
  };

  const isOwner = Boolean(detail && (detail.is_owner || (user?.id && detail.owner_user_id === user.id)));
  const isManager = Boolean(detail && (isOwner || detail.is_manager));
  const perms = detail?.viewer_permissions || {};
  const canPublish = Boolean(isOwner || perms.can_publish);
  const canReplyMessages = Boolean(isOwner || perms.can_reply_messages);
  const canViewAnalytics = Boolean(isOwner || perms.can_view_analytics);
  const canEditPage = Boolean(isOwner || perms.can_edit_page);
  const canManageTeam = Boolean(isOwner || perms.can_manage_team);

  const pageUrl = detail ? `https://getfamo.com/business/${detail.slug || detail.id}` : '';
  const hasSecondaryCta = Boolean(
    detail &&
      detail.cta_type &&
      detail.cta_type !== 'chat' &&
      (detail.cta_value || detail.website_url || detail.phone || detail.email)
  );

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#faf9f6] text-slate-900 pb-24 dark:bg-[#08090f] dark:text-white"
    >
      <Helmet>
        <title>{detail?.name ? `${detail.name} | ${isAr ? 'مساحتك · فامو' : 'Your Space · Famo'}` : isAr ? 'مساحتك | فامو' : 'Your Space | Famo'}</title>
        {detail && <meta property="og:title" content={detail.name} />}
        {detail && (detail.tagline || detail.bio) && (
          <meta property="og:description" content={detail.tagline || detail.bio} />
        )}
        {detail && (detail.cover_url || detail.logo_url) && (
          <meta property="og:image" content={detail.cover_url || detail.logo_url} />
        )}
        {detail && (
          <meta
            property="og:url"
            content={`${typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com'}/business/${detail.slug || detail.id}`}
          />
        )}
      </Helmet>

      {/* Directory Header */}
      {!slugOrId && (
        <div className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur-xl dark:border-white/10 dark:bg-[#08090f]/90">
          <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label={isAr ? 'رجوع' : 'Back'}
                className="p-2 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 transition shrink-0 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              >
                <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
              <Link
                to="/"
                aria-label={isAr ? 'الرئيسية' : 'Home'}
                className="p-2 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 transition shrink-0 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              >
                <Home className="w-4 h-4 sm:w-5 sm:h-5" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-extrabold flex items-center gap-1.5 text-slate-900 dark:text-white leading-tight">
                  <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
                  <span>{isAr ? 'مساحتك • Your Space' : 'Your Space'}</span>
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-white/60 line-clamp-1">
                  {isAr
                    ? 'مساحتك المستقلة للمطاعم والمتاجر والمبدعين مع فعاليات وحجوزات ونقل ملكية.'
                    : 'Your independent storefront for restaurants, brands & creators with events and analytics.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-slate-950 text-xs font-bold shadow-xs"
              >
                <Plus className="w-4 h-4 me-1" />
                {isAr ? 'إنشاء مساحة' : 'New Space'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* PUBLIC SPACE DETAIL VIEW */}
      {slugOrId ? (
        <div className="max-w-4xl mx-auto px-0 sm:px-4 space-y-4">
          {detail?.id && (
            <div className="px-3 sm:px-0 pt-3">
              <SpaceTransferInboxBanner
                pageId={detail.id}
                isAr={isAr}
                onResolved={fetchDetail}
              />
            </div>
          )}
          {detail && detail.is_active === false && isOwner && (
            <div className="mx-3 sm:mx-0 mt-3 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-amber-500/45 dark:bg-amber-950/35">
              <div className="flex items-center gap-2 text-amber-950 dark:text-amber-100 font-bold">
                <PauseCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {isAr
                    ? 'هذه المساحة متوقفة مؤقتاً ولا تظهر للزوار حالياً. أنت وحدك تملك صلاحية إعادة تفعيلها.'
                    : 'This Space is paused and hidden from visitors. Only you as the owner can reactivate it.'}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={resumingPaused}
                onClick={async () => {
                  setResumingPaused(true);
                  try {
                    await ownerSetBusinessPageActive(detail.id, true);
                    toast({ title: isAr ? 'تمت إعادة تفعيل المساحة' : 'Space reactivated' });
                    await fetchDetail();
                  } catch (err) {
                    toast({ title: isAr ? 'تعذر التفعيل' : 'Failed', description: err?.message, variant: 'destructive' });
                  } finally {
                    setResumingPaused(false);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                {resumingPaused ? <Loader2 className="w-3.5 h-3.5 animate-spin me-1" /> : <PlayCircle className="w-3.5 h-3.5 me-1" />}
                {isAr ? 'إعادة تفعيل المساحة' : 'Reactivate Space'}
              </Button>
            </div>
          )}
          {detail && detail.is_unlisted && (
            <div
              data-testid="space-unlisted-banner"
              className="mx-3 sm:mx-0 mt-3 rounded-2xl border border-indigo-300 bg-indigo-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs dark:border-indigo-500/40 dark:bg-indigo-950/35"
            >
              <div className="flex items-center gap-2 text-indigo-950 dark:text-indigo-100 font-bold">
                <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
                <span>
                  {isAr
                    ? 'مساحة خاصة (مخفية عن الدليل العام والبحث — متاحة عبر الرابط الخاص أو دعوة نقل الملكية فقط).'
                    : 'Private Unlisted Space (hidden from public directory & search — accessible via private link or transfer invite only).'}
                </span>
              </div>
              {isOwner && (
                <div className="flex flex-wrap items-center gap-2">
                  {detail.private_access_token && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const url = buildPrivateSpacePreviewUrl(
                          typeof window !== 'undefined' ? window.location.origin : '',
                          detail.slug || detail.id,
                          detail.private_access_token
                        );
                        try {
                          await navigator.clipboard.writeText(url);
                          toast({
                            title: isAr ? 'تم نسخ رابط المعاينة الخاص' : 'Private preview link copied',
                          });
                        } catch {
                          toast({ title: isAr ? 'تعذر النسخ' : 'Copy failed', variant: 'destructive' });
                        }
                      }}
                      className="h-8 border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-100 text-xs font-bold dark:border-indigo-500/40 dark:bg-white/10 dark:text-indigo-100"
                    >
                      <Copy className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'نسخ الرابط الخاص' : 'Copy Private Link'}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={privacyUpdating}
                    onClick={async () => {
                      setPrivacyUpdating(true);
                      try {
                        await ownerSetBusinessPagePrivacy(detail.id, false, false);
                        toast({
                          title: isAr ? 'تم نشر المساحة للعامة' : 'Space published publicly',
                        });
                        await fetchDetail();
                      } catch (err) {
                        toast({
                          title: isAr ? 'تعذر النشر العام' : 'Failed',
                          description: err?.message,
                          variant: 'destructive',
                        });
                      } finally {
                        setPrivacyUpdating(false);
                      }
                    }}
                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                  >
                    {privacyUpdating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 me-1" />
                    )}
                    {isAr ? 'نشر للعام' : 'Make Public'}
                  </Button>
                </div>
              )}
            </div>
          )}
          {loadingDetail ? (
            <div className="py-20 flex justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
            </div>
          ) : !detail ? (
            <div className="mx-4 mt-4 rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 dark:border-white/10 dark:bg-white/5">
              {privateBlocked ? (
                <Lock className="w-10 h-10 text-indigo-500 mx-auto" />
              ) : (
                <Store className="w-10 h-10 text-slate-400 dark:text-white/40 mx-auto" />
              )}
              <p className="text-sm text-slate-600 dark:text-white/75">
                {privateBlocked
                  ? isAr
                    ? 'هذه المساحة خاصة ومخفية؛ تحتاج إلى رابط المعاينة الخاص أو دعوة نقل ملكية لفتحها.'
                    : 'This Space is private & unlisted. You need a valid private preview link or transfer invite to access it.'
                  : isAr
                  ? 'تعذر العثور على صفحة الأعمال المطلوبة.'
                  : 'Business page not found.'}
              </p>
              <Button
                onClick={() => navigate('/business')}
                variant="outline"
                className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              >
                {isAr ? 'العودة إلى دليل الأعمال' : 'Back to Directory'}
              </Button>
            </div>
          ) : (
            <>
              {/* Hero Card */}
              <div className="sm:rounded-b-3xl overflow-hidden border-b sm:border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
                {detail.cover_url ? (
                  <div className="relative w-full overflow-hidden bg-slate-900 dark:bg-[#0a0c14]">
                    <img
                      src={detail.cover_url}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover blur-2xl scale-110 opacity-45"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/60" />
                    <img
                      src={detail.cover_url}
                      alt={detail.name}
                      className="relative z-10 block w-full h-auto max-h-[340px] sm:max-h-[400px] object-contain mx-auto"
                    />
                    <div className="absolute top-3 start-3 z-20 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate('/business')}
                        aria-label={isAr ? 'العودة إلى دليل الأعمال' : 'Back to Business Directory'}
                        className="inline-flex items-center gap-1.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span className="hidden sm:inline">{isAr ? 'الأعمال' : 'Directory'}</span>
                      </button>
                      <Link
                        to="/"
                        aria-label={isAr ? 'الرئيسية' : 'Home'}
                        className="inline-flex items-center justify-center rounded-full bg-black/60 hover:bg-black/80 border border-white/20 p-1.5 text-white backdrop-blur transition"
                      >
                        <Home className="w-4 h-4" />
                      </Link>
                    </div>
                    {canEditPage && (
                      <button
                        type="button"
                        onClick={() => openEditModal(detail)}
                        title={isAr ? 'تعديل الغلاف والشعار' : 'Edit cover & logo'}
                        className="absolute top-3 end-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur transition"
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-300" />
                        {isAr ? 'تغيير الغلاف' : 'Edit Cover'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="relative w-full h-36 sm:h-48 bg-gradient-to-r from-amber-500/20 via-orange-100 to-fuchsia-500/20 dark:from-amber-900/40 dark:via-slate-900 dark:to-fuchsia-900/40 overflow-hidden">
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
                    <div className="absolute top-3 start-3 z-20 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate('/business')}
                        aria-label={isAr ? 'العودة إلى دليل الأعمال' : 'Back to Business Directory'}
                        className="inline-flex items-center gap-1.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span className="hidden sm:inline">{isAr ? 'الأعمال' : 'Directory'}</span>
                      </button>
                      <Link
                        to="/"
                        aria-label={isAr ? 'الرئيسية' : 'Home'}
                        className="inline-flex items-center justify-center rounded-full bg-black/55 hover:bg-black/80 border border-white/20 p-1.5 text-white backdrop-blur transition"
                      >
                        <Home className="w-4 h-4" />
                      </Link>
                    </div>
                    {canEditPage && (
                      <button
                        type="button"
                        onClick={() => openEditModal(detail)}
                        title={isAr ? 'تعديل الغلاف والشعار' : 'Edit cover & logo'}
                        className="absolute top-3 end-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur transition"
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-300" />
                        {isAr ? 'تغيير الغلاف' : 'Edit Cover'}
                      </button>
                    )}
                  </div>
                )}

                <div className="px-4 sm:px-6 pt-4 pb-5 relative space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="flex items-end gap-3.5">
                      <div className="relative shrink-0">
                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-white bg-slate-100 overflow-hidden shadow-xl flex items-center justify-center dark:border-[#08090f] dark:bg-[#151825]">
                          <img
                            src={detail.logo_url || DEFAULT_BUSINESS_LOGO_URL}
                            alt={detail.name}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_BUSINESS_LOGO_URL;
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        {canEditPage && (
                          <button
                            type="button"
                            onClick={() => openEditModal(detail)}
                            title={isAr ? 'تعديل بيانات الصفحة' : 'Edit page details'}
                            className="absolute -bottom-1.5 -end-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 p-1.5 shadow-lg border border-white dark:border-[#08090f]"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="pb-1 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                            {detail.name}
                          </h2>
                          {/* Icon only — tooltip appears on hover/tap */}
                          <VerifiedCheckBadge verified={detail.is_verified} size="lg" />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <BusinessCategoryChip category={detail.category} />
                          {isApprovedDigitalSeller(detail) && (
                            <CreatorTierBadge salesCoinsTotal={detail.digital_sales_coins_total} />
                          )}
                          {isApprovedDigitalSeller(detail) && detail.affiliated_agency?.id && (
                            <Link
                              to={
                                detail.affiliated_agency.offers_path ||
                                `/ad-agency/offers/${encodeURIComponent(
                                  detail.affiliated_agency.agency_code || detail.affiliated_agency.id
                                )}`
                              }
                              data-testid="creator-affiliated-agency-badge"
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100 transition dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                            >
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span>
                                {isAr
                                  ? `وكالة الإعلان: ${detail.affiliated_agency.name} (عروض الوكالة)`
                                  : `Ad Agency: ${detail.affiliated_agency.name}`}
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </Link>
                          )}
                          {detail.viewer_role && detail.viewer_role !== 'owner' && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-200">
                              <Shield className="w-3 h-3" />
                              {detail.viewer_role}
                            </span>
                          )}
                          {!detail.is_verified && (
                            <span className="text-[10px] rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/55">
                              {isAr ? 'نشاط تجاري غير موثّق بالهوية بعد' : 'Unverified Activity'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Clean Primary Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {isManager ? (
                        <>
                          {canEditPage && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(detail)}
                              className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 font-semibold dark:border-amber-400/40 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                            >
                              <Edit3 className="w-3.5 h-3.5 me-1.5" />
                              {isAr ? 'تعديل الصفحة' : 'Edit Page'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setSettingsOpen(true)}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                          >
                            <Settings className="w-3.5 h-3.5 me-1.5" />
                            {t('phase6.settings.btn', { defaultValue: isAr ? 'الإعدادات' : 'Settings' })}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setQrOpen(true)}
                            data-testid="business-qr-btn-owner"
                            className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                          >
                            <QrCode className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'كارت QR' : 'QR Card'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShareTarget(detail)}
                            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 font-semibold dark:border-white/30 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                          >
                            <Share2 className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'نشر ومشاركة' : 'Share'}
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleToggleFollow(detail)}
                            variant={detail.is_following ? 'outline' : 'default'}
                            className={
                              detail.is_following
                                ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/30 dark:bg-white/10 dark:text-white dark:hover:bg-white/20'
                                : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-white/90 font-semibold'
                            }
                          >
                            {detail.is_following ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5 me-1.5" />
                                {isAr ? 'متابع' : 'Following'}
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5 me-1.5" />
                                {isAr ? 'متابعة الصفحة' : 'Follow'}
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleOpenPageChat(detail)}
                            className="bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold hover:opacity-95"
                          >
                            <MessageCircle className="w-3.5 h-3.5 me-1.5" />
                            <span>{t('phase6.chat.message_page_btn', { defaultValue: isAr ? 'مراسلة الصفحة' : 'Message Page' })}</span>
                            {visitorUnreadCount > 0 && (
                              <span className="ms-1.5 rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                                {visitorUnreadCount}
                              </span>
                            )}
                          </Button>
                          {hasSecondaryCta && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCtaAction(detail)}
                              className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                            >
                              <ExternalLink className="w-3.5 h-3.5 me-1.5" />
                              {detail.cta_label || (isAr ? 'زيارة' : 'Open')}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setQrOpen(true)}
                            data-testid="business-qr-btn-visitor"
                            className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                          >
                            <QrCode className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'كارت QR' : 'QR Card'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShareTarget(detail)}
                            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 font-semibold dark:border-white/30 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                          >
                            <Share2 className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'مشاركة' : 'Share'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {(detail.category === 'restaurant_cafe' ||
                    detail.category === 'creative_content' ||
                    detail.menu_url ||
                    detail.booking_url ||
                    (!detail.hide_directions && (detail.directions_url || detail.address || detail.city)) ||
                    detail.enabled_modules?.catalog ||
                    detail.enabled_modules?.digital_store ||
                    detail.enabled_modules?.booking) && (() => {
                    const mods = detail.enabled_modules || {};
                    const showCreatorBtn = Boolean(
                      mods.digital_store ||
                        detail.category === 'creative_content' ||
                        (Array.isArray(detail.creator_portfolio) && detail.creator_portfolio.length > 0)
                    );
                    const normalizeHref = (raw) =>
                      !raw ? null : /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
                    const menuHref = normalizeHref(detail.menu_url);
                    const bookingRaw = String(detail.booking_url || '').trim();
                    const bookingHref = bookingRaw
                      ? /^(tel:|mailto:|https?:\/\/)/i.test(bookingRaw)
                        ? bookingRaw
                        : /^\+?[0-9\s\-()]{6,}$/.test(bookingRaw)
                          ? `tel:${bookingRaw.replace(/\s+/g, '')}`
                          : `https://${bookingRaw}`
                      : detail.phone
                        ? `tel:${detail.phone}`
                        : null;
                    const mapsFallback =
                      !detail.hide_directions && (detail.address || detail.city)
                        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            [detail.name, detail.address, detail.city, detail.country_code]
                              .filter(Boolean)
                              .join(', ')
                          )}`
                        : null;
                    const directionsHref = detail.hide_directions
                      ? null
                      : normalizeHref(detail.directions_url) || mapsFallback;
                    const openExternal = (url) => {
                      if (!url) return;
                      recordBusinessPageEvent(detail.id, 'cta_click');
                      if (url.startsWith('tel:') || url.startsWith('mailto:')) {
                        window.location.href = url;
                      } else {
                        window.open(url, '_blank', 'noopener,noreferrer');
                      }
                    };
                    return (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {showCreatorBtn && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setDetailTab('digital_store')}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold shadow-xs"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 me-1.5" />
                            <span>{resolveSpaceModuleLabel(detail, 'digital_store', isAr)}</span>
                          </Button>
                        )}
                        {mods.catalog && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setDetailTab('catalog')}
                            className="bg-orange-500 hover:bg-orange-600 text-white font-bold shadow-xs"
                          >
                            {detail.category === 'restaurant_cafe' ? (
                              <Utensils className="w-3.5 h-3.5 me-1.5" />
                            ) : (
                              <Package className="w-3.5 h-3.5 me-1.5" />
                            )}
                            <span>{resolveSpaceModuleLabel(detail, 'catalog', isAr)}</span>
                          </Button>
                        )}
                        {menuHref ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={mods.catalog ? 'outline' : 'default'}
                            onClick={() => openExternal(menuHref)}
                            className={
                              mods.catalog
                                ? 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 font-bold dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-200'
                                : 'bg-orange-500 hover:bg-orange-600 text-white font-bold shadow-xs'
                            }
                          >
                            <Link2 className="w-3.5 h-3.5 me-1.5" />
                            <span>{resolveSpaceModuleLabel(detail, 'external_menu', isAr)}</span>
                          </Button>
                        ) : (
                          !mods.catalog &&
                          isManager &&
                          detail.category === 'restaurant_cafe' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(detail)}
                              className="border-dashed border-orange-300 text-orange-700 hover:bg-orange-50 dark:border-orange-500/40 dark:text-orange-300"
                            >
                              <Utensils className="w-3.5 h-3.5 me-1.5" />
                              <span>{isAr ? '+ أضف رابط القائمة' : '+ Add Menu Link'}</span>
                            </Button>
                          )
                        )}

                        {mods.booking ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setDetailTab('booking')}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs"
                          >
                            <CalendarCheck className="w-3.5 h-3.5 me-1.5" />
                            <span>{resolveSpaceModuleLabel(detail, 'booking', isAr)}</span>
                          </Button>
                        ) : bookingHref ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openExternal(bookingHref)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs"
                          >
                            <CalendarCheck className="w-3.5 h-3.5 me-1.5" />
                            <span>{resolveSpaceModuleLabel(detail, 'external_booking', isAr)}</span>
                          </Button>
                        ) : (
                          detail.category === 'restaurant_cafe' && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                isManager ? openEditModal(detail) : handleOpenPageChat(detail)
                              }
                              className={
                                isManager
                                  ? 'border border-dashed border-emerald-400 bg-transparent text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs'
                              }
                            >
                              <CalendarCheck className="w-3.5 h-3.5 me-1.5" />
                              <span>
                                {isManager
                                  ? isAr ? '+ أضف رابط الحجز' : '+ Add Booking Link'
                                  : resolveSpaceModuleLabel(detail, 'external_booking', isAr)}
                              </span>
                            </Button>
                          )
                        )}

                        {directionsHref && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openExternal(directionsHref)}
                            className="border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 font-bold dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
                          >
                            <Navigation className="w-3.5 h-3.5 me-1.5" />
                            <span>{resolveSpaceModuleLabel(detail, 'directions', isAr)}</span>
                          </Button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Nearest Upcoming Event Preview Strip */}
                  {upcomingEvents.length > 0 && (
                    <div className="rounded-2xl border border-amber-300/65 bg-amber-50/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs dark:border-amber-500/30 dark:bg-amber-950/25">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {upcomingEvents[0].image_url ? (
                          <div className="relative h-10 w-10 rounded-xl overflow-hidden border border-amber-300/70 shrink-0">
                            <img
                              src={upcomingEvents[0].image_url}
                              alt={upcomingEvents[0].title}
                              className="h-full w-full object-cover"
                            />
                            {upcomingEvents[0].video_url && (
                              <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                                <PlayCircle className="w-4 h-4 text-white" />
                              </span>
                            )}
                          </div>
                        ) : upcomingEvents[0].video_url ? (
                          <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                            <PlayCircle className="w-5 h-5 text-amber-700 dark:text-amber-300" />
                          </div>
                        ) : (
                          <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <span className="font-extrabold text-amber-950 dark:text-amber-100 truncate block">
                            {isAr ? 'الفعالية القادمة: ' : 'Next Event: '}
                            {upcomingEvents[0].title}
                          </span>
                          <span className="text-[11px] text-amber-700 dark:text-amber-300">
                            {new Date(upcomingEvents[0].starts_at).toLocaleString(locale, {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailTab('events')}
                        className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 transition shrink-0"
                      >
                        {isAr ? `عرض الفعاليات (${upcomingEvents.length})` : `Events (${upcomingEvents.length})`}
                      </button>
                    </div>
                  )}

                  {detail.tagline && (
                    <p className="text-sm font-semibold text-amber-700 dark:text-amber-200/90">
                      {detail.tagline}
                    </p>
                  )}
                  {detail.bio && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-white/75 leading-relaxed">
                      {detail.bio}
                    </p>
                  )}

                  {/* Quick Highlight Row */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-white/75">
                    {detail.enabled_modules?.hours && (() => {
                      const status = computeOpenNow(detail.weekly_hours);
                      if (!status.known) return null;
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold ${
                            status.isOpen
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${status.isOpen ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                          <span>{status.isOpen ? (isAr ? 'مفتوح الآن' : 'Open Now') : (isAr ? 'مغلق الآن' : 'Closed Now')}</span>
                        </span>
                      );
                    })()}
                    {detail.enabled_modules?.reviews && Number(detail.reviews_count || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setDetailTab('reviews')}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 font-bold text-amber-800 hover:bg-amber-100 transition dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        <span>{Number(detail.rating_avg || 0).toFixed(1)}</span>
                        <span className="text-[10px] opacity-80">({detail.reviews_count})</span>
                      </button>
                    )}
                    {(detail.city || detail.country_code) && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 dark:bg-white/[0.04] dark:border-white/10">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{[detail.city, detail.country_code].filter(Boolean).join(' • ')}</span>
                      </span>
                    )}
                    {detail.working_hours && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 dark:bg-white/[0.04] dark:border-white/10">
                        <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{detail.working_hours}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setFollowersModalOpen(true)}
                      aria-label={t('phase6.followers.view_list', {
                        defaultValue: isAr ? 'عرض قائمة المتابعين' : 'View followers list',
                      })}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 hover:border-amber-400 hover:bg-amber-50/70 transition cursor-pointer dark:bg-white/[0.04] dark:border-white/10 dark:hover:border-amber-400/50 dark:hover:bg-white/[0.08]"
                    >
                      <Users className="w-3.5 h-3.5 text-fuchsia-500 shrink-0" />
                      <span className="font-semibold text-slate-800 dark:text-white">
                        {Number(detail.followers_count || 0).toLocaleString(locale)} {isAr ? 'متابع' : 'Followers'}
                      </span>
                      <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        • {t('phase6.followers.view_list', { defaultValue: isAr ? 'عرض' : 'View' })}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Internal Navigation Tabs (strictly opt-in for optional modules) */}
                <div className="px-4 sm:px-6 border-t border-slate-200 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {(() => {
                    const mods = detail.enabled_modules || {};
                    const showCreatorPortfolioTab = Boolean(
                      mods.digital_store ||
                        detail.category === 'creative_content' ||
                        (Array.isArray(detail.creator_portfolio) && detail.creator_portfolio.length > 0) ||
                        detail.digital_seller_status === 'pending' ||
                        detail.digital_seller_status === 'rejected'
                    );
                    const tabs = [
                      { id: 'posts', label: isAr ? 'المنشورات' : 'Posts', Icon: Newspaper },
                      { id: 'media', label: isAr ? 'الصور والفيديو' : 'Media', Icon: Image },
                      ...(mods.catalog
                        ? [{ id: 'catalog', label: resolveSpaceModuleLabel(detail, 'catalog', isAr), Icon: Package }]
                        : []),
                      ...(showCreatorPortfolioTab
                        ? [{
                            id: 'digital_store',
                            label: resolveSpaceModuleLabel(detail, 'digital_store', isAr),
                            Icon: isApprovedDigitalSeller(detail) ? ShoppingBag : Sparkles,
                          }]
                        : []),
                      ...(mods.booking
                        ? [{ id: 'booking', label: resolveSpaceModuleLabel(detail, 'booking', isAr), Icon: CalendarCheck }]
                        : []),
                      ...(mods.events
                        ? [
                            {
                              id: 'events',
                              label: resolveSpaceModuleLabel(detail, 'events', isAr),
                              Icon: Calendar,
                              badge: upcomingEvents.length,
                            },
                          ]
                        : []),
                      ...(mods.coupons
                        ? [{ id: 'coupons', label: resolveSpaceModuleLabel(detail, 'coupons', isAr), Icon: Ticket }]
                        : []),
                      ...(mods.reviews
                        ? [
                            {
                              id: 'reviews',
                              label: resolveSpaceModuleLabel(detail, 'reviews', isAr),
                              Icon: Star,
                              badge: Number(detail.reviews_count || 0),
                            },
                          ]
                        : []),
                      { id: 'about', label: isAr ? 'عن المساحة' : 'About', Icon: Info },
                    ];
                    return tabs.map(({ id, label, Icon, badge }) => {
                      const active = detailTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDetailTab(id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                            active
                              ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-2xs'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white/75 dark:hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{label}</span>
                          {badge > 0 && (
                            <span className="rounded-full bg-orange-500 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    });
                  })()}

                  {(canReplyMessages || canViewAnalytics) && (
                    <span className="h-5 w-px bg-slate-200 dark:bg-white/15 mx-1 shrink-0" aria-hidden="true" />
                  )}

                  {[
                    ...(canReplyMessages
                      ? [
                          {
                            id: 'inbox',
                            label: t('phase6.inbox.private_tab_label', {
                              defaultValue: isAr ? 'رسائل العملاء' : 'Customer Inbox',
                            }),
                            Icon: Inbox,
                            badge: unreadInboxCount,
                          },
                        ]
                      : []),
                    ...(canViewAnalytics
                      ? [{ id: 'analytics', label: isAr ? 'الإحصائيات' : 'Analytics', Icon: BarChart3 }]
                      : []),
                  ].map(({ id, label, Icon, badge }) => {
                    const active = detailTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setDetailTab(id)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                          active
                            ? 'border-emerald-500 bg-emerald-500 text-white shadow-2xs dark:bg-emerald-500 dark:text-slate-950'
                            : 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/80 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20'
                        }`}
                      >
                        <Lock className="w-3 h-3 shrink-0 opacity-85" />
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                        {badge > 0 && (
                          <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Tab Content */}
              <div className="px-3 sm:px-0">
                {detailTab === 'posts' && (
                  <div className="space-y-4">
                    {(detail.category === 'creative_content' ||
                      (Array.isArray(detail.creator_portfolio) && detail.creator_portfolio.length > 0) ||
                      detail.digital_seller_status === 'pending' ||
                      detail.digital_seller_status === 'rejected') && (
                      <div data-testid="front-creator-portfolio-wrap">
                        <SpaceCreatorPortfolioApproval
                          page={detail}
                          canManage={canEditPage}
                          isAr={isAr}
                          onUpdated={fetchDetail}
                        />
                      </div>
                    )}
                    <SpaceFrontShowcaseStrip
                      page={detail}
                      isAr={isAr}
                      onOpenTab={setDetailTab}
                      onOpenDigitalProduct={(prod) => {
                        setPendingDigitalProductId(prod.id);
                        setDetailTab('digital_store');
                      }}
                    />
                    <BusinessPageFeedSection
                      detail={detail}
                      detailPosts={detailPosts}
                      canPublish={canPublish}
                      showPageComposer={showPageComposer}
                      setShowPageComposer={setShowPageComposer}
                      onPostCreated={() => {
                        setShowPageComposer(false);
                        fetchDetail();
                      }}
                      isAr={isAr}
                    />
                  </div>
                )}

                {detailTab === 'media' && (
                  <BusinessPageFeedSection
                    detail={detail}
                    detailPosts={detailPosts}
                    mediaOnly
                    onPostCreated={fetchDetail}
                    isAr={isAr}
                  />
                )}

                {detailTab === 'catalog' && detail.enabled_modules?.catalog && (
                  <SpaceCatalogSection
                    page={detail}
                    canManage={canEditPage || canPublish}
                    isAr={isAr}
                    onPageUpdated={fetchDetail}
                  />
                )}

                {detailTab === 'digital_store' &&
                  (detail.enabled_modules?.digital_store ||
                    detail.category === 'creative_content' ||
                    (Array.isArray(detail.creator_portfolio) && detail.creator_portfolio.length > 0) ||
                    detail.digital_seller_status === 'pending' ||
                    detail.digital_seller_status === 'rejected') && (
                    <div className="space-y-4">
                      <SpaceCreatorPortfolioApproval
                        page={detail}
                        canManage={canEditPage}
                        isAr={isAr}
                        onUpdated={fetchDetail}
                      />
                      {isApprovedDigitalSeller(detail) && (detail.enabled_modules?.digital_store || canEditPage) && (
                        <SpaceDigitalStoreSection
                          page={detail}
                          isOwner={isOwner}
                          canManage={canEditPage}
                          isAr={isAr}
                          onSalesUpdated={fetchDetail}
                          initialShowcaseProductId={pendingDigitalProductId}
                          onShowcaseConsumed={() => setPendingDigitalProductId(null)}
                        />
                      )}
                    </div>
                  )}

                {detailTab === 'booking' && detail.enabled_modules?.booking && (
                  <SpaceBookingSection
                    page={detail}
                    canManage={canEditPage || canReplyMessages}
                    isAr={isAr}
                  />
                )}

                {detailTab === 'coupons' && detail.enabled_modules?.coupons && (
                  <SpaceCouponsSection
                    page={detail}
                    canManage={canEditPage || canPublish}
                    isAr={isAr}
                    onFollowToUnlock={() => handleToggleFollow(detail)}
                  />
                )}

                {detailTab === 'reviews' && detail.enabled_modules?.reviews && (
                  <SpaceReviewsSection
                    page={detail}
                    isOwner={isOwner}
                    canManage={canEditPage || canReplyMessages}
                    isAr={isAr}
                    onReviewsChanged={(patch) =>
                      setDetail((prev) => (prev ? { ...prev, ...patch } : prev))
                    }
                  />
                )}

                {detailTab === 'events' && detail.enabled_modules?.events && (
                  <SpaceEventsSection
                    pageId={detail.id}
                    canManage={canEditPage || canPublish}
                    isAr={isAr}
                    locale={locale}
                    onEventsLoaded={setUpcomingEvents}
                    onEventPublishedToFeed={fetchDetail}
                  />
                )}

                {detailTab === 'about' && (
                  <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs dark:border-white/10 dark:bg-[#10131e]">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Info className="w-4 h-4 text-amber-500" />
                      <span>{isAr ? 'معلومات التواصل والنشاط' : 'Contact & Business Information'}</span>
                    </h3>

                    {detail.bio && (
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-white/80">
                        {detail.bio}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {(detail.address || detail.city || detail.country_code) && (
                        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                          <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                          <span>{[detail.address, detail.city, detail.country_code].filter(Boolean).join(' • ')}</span>
                        </div>
                      )}
                      {detail.working_hours && (
                        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                          <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span>{detail.working_hours}</span>
                        </div>
                      )}
                      {detail.phone && (
                        <a
                          href={`tel:${detail.phone}`}
                          onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 hover:border-amber-400 transition dark:border-white/10 dark:bg-white/[0.04]"
                        >
                          <Phone className="w-4 h-4 text-sky-500 shrink-0" />
                          <span dir="ltr">{detail.phone}</span>
                        </a>
                      )}
                      {detail.email && (
                        <a
                          href={`mailto:${detail.email}`}
                          onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 hover:border-amber-400 transition dark:border-white/10 dark:bg-white/[0.04]"
                        >
                          <Mail className="w-4 h-4 text-amber-500 shrink-0" />
                          <span dir="ltr" className="truncate">{detail.email}</span>
                        </a>
                      )}
                      {detail.website_url && (
                        <a
                          href={/^https?:\/\//i.test(detail.website_url) ? detail.website_url : `https://${detail.website_url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 hover:border-amber-400 transition dark:border-white/10 dark:bg-white/[0.04]"
                        >
                          <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                          <span dir="ltr" className="truncate">{detail.website_url}</span>
                        </a>
                      )}
                    </div>

                    {/* Direct Copy Link Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                      <span className="text-xs text-slate-600 dark:text-white/70 truncate" dir="ltr">
                        {pageUrl}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopyPageUrl(detail)}
                        className="h-8 border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/10 dark:text-white"
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5 me-1 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 me-1" />}
                        {copiedLink ? (isAr ? 'تم النسخ' : 'Copied') : (isAr ? 'نسخ الرابط' : 'Copy Link')}
                      </Button>
                    </div>
                  </div>
                )}

                {detailTab === 'inbox' && canReplyMessages && (
                  <BusinessPageInboxPanel
                    page={detail}
                    onUnreadUpdated={setUnreadInboxCount}
                  />
                )}

                {detailTab === 'analytics' && canViewAnalytics && (
                  <BusinessPageAnalyticsPanel
                    pageId={detail.id}
                    onOpenFollowers={() => setFollowersModalOpen(true)}
                  />
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* YOUR SPACE DIRECTORY VIEW */
        <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
          <SpaceTransferInboxBanner isAr={isAr} onResolved={fetchPages} />
          <SpaceDigitalOffersBanner isAr={isAr} />
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                  tab === 'all'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white/70 dark:hover:text-white'
                }`}
              >
                {isAr ? 'استكشاف مساحتك' : 'Explore Spaces'}
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => setTab('following')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                    tab === 'following'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white/70 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {isAr ? 'المساحات المتابَعة' : 'Following'}
                </button>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() => setTab('mine')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                    tab === 'mine'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white/70 dark:hover:text-white'
                  }`}
                >
                  {isAr ? 'مساحاتي وإدارتي' : 'My & Managed Spaces'}
                </button>
              )}
            </div>

            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 dark:text-white/45 absolute top-1/2 -translate-y-1/2 start-3" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'ابحث باسم النشاط أو المدينة...' : 'Search business name or city...'}
                className="ps-9 bg-white border-slate-200 text-slate-900 text-xs h-9 dark:bg-white/5 dark:border-white/15 dark:text-white"
              />
            </div>
          </div>

          {/* Geo Filter (Country & City) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 min-w-[180px] sm:w-56">
              <div className="flex-1">
                <CountrySelect
                  value={filterCountry}
                  onChange={(code) => setFilterCountry(code || '')}
                  placeholder={isAr ? 'كل الدول' : 'All countries'}
                  dark={isDark}
                />
              </div>
              {filterCountry && (
                <button
                  type="button"
                  onClick={() => setFilterCountry('')}
                  aria-label={isAr ? 'مسح فلتر الدولة' : 'Clear country filter'}
                  className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 flex items-center justify-center dark:border-white/15 dark:bg-white/5 dark:text-white/60 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="relative w-full sm:w-52">
              <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-white/45 absolute top-1/2 -translate-y-1/2 start-3" />
              <Input
                value={filterCity}
                onChange={(e) => setFilterCity(e.target.value)}
                placeholder={isAr ? 'تصفية حسب المدينة...' : 'Filter by city...'}
                className="ps-8 pe-8 bg-white border-slate-200 text-slate-900 text-xs h-9 dark:bg-white/5 dark:border-white/15 dark:text-white"
              />
              {filterCity && (
                <button
                  type="button"
                  onClick={() => setFilterCity('')}
                  aria-label={isAr ? 'مسح المدينة' : 'Clear city'}
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 text-slate-400 hover:text-slate-700 dark:text-white/45 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Pills (clean hidden scrollbar) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setSelectedCategory('')}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs border transition ${
                !selectedCategory
                  ? 'border-slate-900 bg-slate-900 text-white font-semibold dark:border-white/50 dark:bg-white/15 dark:text-white'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/65'
              }`}
            >
              {isAr ? 'كل التصنيفات' : 'All Categories'}
            </button>
            {BUSINESS_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(selectedCategory === cat.id ? '' : cat.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs border transition ${
                  selectedCategory === cat.id
                    ? 'border-amber-500 bg-amber-500 text-slate-950 font-semibold dark:border-amber-400 dark:bg-amber-500/20 dark:text-amber-100'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/65'
                }`}
              >
                {isAr ? cat.labelAr : cat.labelEn}
              </button>
            ))}
          </div>

          {/* Directory Cards */}
          {loadingList ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            </div>
          ) : pages.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-xs dark:border-white/10 dark:bg-white/[0.03]">
              <Building2 className="w-10 h-10 text-amber-500/80 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {tab === 'mine'
                  ? isAr ? 'لم تقم بإنشاء أو إدارة أي صفحة أعمال بعد' : 'No managed business pages yet'
                  : tab === 'following'
                  ? isAr ? 'لا تتابع أي صفحة أعمال بعد' : 'You are not following any business pages yet'
                  : isAr ? 'لا توجد نتائج مطابقة' : 'No matching business pages'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-white/60 max-w-md mx-auto">
                {tab === 'following'
                  ? isAr
                    ? 'تصفح دليل الأعمال واضغط على «متابعة» لتظهر صفحاتك المفضلة هنا للوصول السريع.'
                    : 'Explore Business Pages and tap Follow to bookmark your favorite businesses here.'
                  : isAr
                  ? 'أنشئ صفحة أعمال خاصة بمتجرك أو مطعمك أو خدماتك دون التأثير على حسابك الشخصي.'
                  : 'Create an independent business page without modifying your personal profile.'}
              </p>
              {tab === 'following' ? (
                <Button
                  onClick={() => setTab('all')}
                  variant="outline"
                  className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
                >
                  {isAr ? 'استكشاف صفحات الأعمال' : 'Explore Business Pages'}
                </Button>
              ) : (
                user && (
                  <Button onClick={openCreateModal} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold">
                    <Plus className="w-4 h-4 me-1.5" />
                    {isAr ? 'أنشئ صفحتك الآن مجاناً' : 'Create Business Page'}
                  </Button>
                )
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {pages.map((page) => (
                <div
                  key={page.id}
                  onClick={() => navigate(`/business/${page.slug || page.id}`)}
                  className="group cursor-pointer rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-xs hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md transition flex flex-col dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-amber-400/40"
                >
                  <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 shrink-0" />

                  <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 text-center">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="min-w-0 flex items-center gap-1 truncate">
                        <BusinessCategoryChip category={page.category} compact />
                        {page.is_unlisted && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-indigo-300 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200">
                            <Lock className="w-2.5 h-2.5" />
                            {isAr ? 'خاص بالرابط' : 'Private'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShareTarget(page);
                        }}
                        title={isAr ? 'نشر ومشاركة الصفحة' : 'Publish & Share Page'}
                        aria-label={isAr ? 'نشر ومشاركة الصفحة' : 'Publish & Share Page'}
                        className="inline-flex shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 p-1.5 transition dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/15 dark:text-white/80 dark:hover:text-white"
                      >
                        <Share2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex flex-col items-center">
                      <div className="mb-2.5 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 shadow-xs overflow-hidden shrink-0 flex items-center justify-center transition group-hover:scale-[1.03] dark:border-white/15 dark:bg-[#161926]">
                        <img
                          src={page.logo_url || DEFAULT_BUSINESS_LOGO_URL}
                          alt={page.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_BUSINESS_LOGO_URL;
                          }}
                          className="w-full h-full rounded-xl object-cover"
                        />
                      </div>

                      <div className="flex items-center justify-center gap-1 max-w-full min-w-0">
                        <h3 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {page.name}
                        </h3>
                        <VerifiedCheckBadge verified={page.is_verified} size="sm" />
                      </div>

                      {isApprovedDigitalSeller(page) && (
                        <div className="mt-1 flex justify-center">
                          <CreatorTierBadge salesCoinsTotal={page.digital_sales_coins_total} compact />
                        </div>
                      )}

                      {(page.city || page.country_code) && (
                        <div className="mt-1 flex items-center justify-center gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-white/55 truncate max-w-full">
                          <MapPin className="w-3 h-3 shrink-0 text-rose-500/80" />
                          <span className="truncate">{[page.city, page.country_code].filter(Boolean).join(' • ')}</span>
                        </div>
                      )}

                      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-white/75 tabular-nums">
                        <Users className="w-3 h-3 text-amber-500" />
                        {Number(page.followers_count || 0).toLocaleString(locale)} {isAr ? 'متابع' : 'followers'}
                      </span>

                      {(page.tagline || page.bio) && (
                        <p className="mt-1.5 text-[11px] text-slate-600 dark:text-white/70 line-clamp-1">
                          {page.tagline || page.bio}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-center">
                      {page.owner_user_id === user?.id || page.is_manager ? (
                        <span className="w-full text-center text-[11px] rounded-full bg-slate-100 px-3 py-1.5 text-slate-700 font-bold dark:bg-white/10 dark:text-white/85">
                          {page.owner_user_id === user?.id
                            ? isAr ? 'صفحتك' : 'Your Page'
                            : isAr ? 'مشرف' : 'Managed'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFollow(page);
                          }}
                          className={`w-full inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold border transition ${
                            page.is_following
                              ? 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/15'
                              : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-200 dark:hover:bg-amber-500/30'
                          }`}
                        >
                          {page.is_following ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                          {page.is_following ? (isAr ? 'متابع' : 'Following') : (isAr ? 'متابعة' : 'Follow')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Business Page Modal (with Email & Address fields + Light/Dark Theme) */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-xl w-[95vw] max-h-[88dvh] overflow-y-auto bg-white border border-slate-200 text-slate-900 p-4 sm:p-6 dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Building2 className="w-5 h-5 text-amber-500" />
              {form.id
                ? isAr ? 'تعديل بيانات صفحة الأعمال' : 'Edit Business Page'
                : isAr ? 'إنشاء صفحة أعمال مستقلة جديدة' : 'Create Independent Business Page'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
              {isAr
                ? 'تصنيف النشاط التجاري مجاني لتعريف نوع مشروعك، ولا يمنح شارة التوثيق الرسمية التي تتطلب مراجعة الهوية وكاميرا فامو.'
                : 'Business Category classifies your activity independently of the KYC Verification Badge.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3 text-xs">
            {/* Cover & Logo Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`cursor-pointer rounded-xl border border-dashed p-3 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.06] ${
                  !form.id && !form.logo_url
                    ? 'border-amber-400 bg-amber-50/50 dark:border-amber-400/50 dark:bg-amber-500/5'
                    : 'border-slate-300 bg-slate-50 dark:border-white/20 dark:bg-white/[0.03]'
                }`}
              >
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('logo_url', e)} />
                {form.logo_url ? (
                  <img src={form.logo_url} alt="Logo" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0">
                    {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-amber-500" />}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {isAr ? 'شعار النشاط' : 'Brand Logo'}
                    {!form.id ? <span className="text-red-500 ms-1">*</span> : null}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-white/55 truncate">
                    {form.logo_url
                      ? isAr ? 'تم الرفع — اضغط للتغيير' : 'Uploaded — tap to change'
                      : !form.id
                        ? isAr ? 'مطلوب لإتمام الإنشاء' : 'Required to create'
                        : isAr ? 'اضغط لرفع صورة' : 'Upload logo'}
                  </div>
                </div>
              </label>

              <label
                className={`cursor-pointer rounded-xl border border-dashed p-3 flex items-center gap-3 hover:bg-slate-100 dark:hover:bg-white/[0.06] ${
                  !form.id && !form.cover_url
                    ? 'border-sky-400 bg-sky-50/50 dark:border-sky-400/50 dark:bg-sky-500/5'
                    : 'border-slate-300 bg-slate-50 dark:border-white/20 dark:bg-white/[0.03]'
                }`}
              >
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('cover_url', e)} />
                {form.cover_url ? (
                  <img src={form.cover_url} alt="Cover" className="w-14 h-11 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-14 h-11 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0">
                    {uploadingCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-sky-500" />}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {isAr ? 'صورة الغلاف' : 'Cover Banner'}
                    {!form.id ? <span className="text-red-500 ms-1">*</span> : null}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-white/55 truncate">
                    {form.cover_url
                      ? isAr ? 'تم الرفع — اضغط للتغيير' : 'Uploaded — tap to change'
                      : !form.id
                        ? isAr ? 'مطلوب لإتمام الإنشاء' : 'Required to create'
                        : isAr ? 'اضغط لرفع غلاف' : 'Upload cover'}
                  </div>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'اسم المشروع أو الشركة *' : 'Business Name *'}</label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'مثال: كافيه سمايلي' : 'e.g. Nile Roast Cafe'}
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'العلامة التجارية (نوع النشاط) *' : 'Business Category Tag *'}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                >
                  {BUSINESS_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isAr ? c.labelAr : c.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'شعار قصير للنشاط' : 'Tagline'}</label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                onFocus={scrollOnFocus}
                placeholder={isAr ? 'مثال: قهوة مختصة ومخبوزات طازجة يومياً' : 'Short tagline'}
                className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
              />
            </div>

            <div>
              <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'نبذة عن الصفحة والخدمات' : 'About Business'}</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                onFocus={scrollOnFocus}
                placeholder={isAr ? 'صف خدماتك ومنتجاتك لعملائك...' : 'Describe your products & services...'}
                className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-white/5 dark:text-white dark:focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <CountrySelect
                  dark={isDark}
                  label={isAr ? 'الدولة' : 'Country'}
                  value={form.country_code}
                  onChange={(c) => setForm((p) => ({ ...p, country_code: c || 'SA' }))}
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'المدينة' : 'City'}</label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'الرياض / القاهرة...' : 'City'}
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'ساعات العمل' : 'Working Hours'}</label>
                <Input
                  value={form.working_hours}
                  onChange={(e) => setForm((p) => ({ ...p, working_hours: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'يومياً 9 ص - 11 م' : 'Daily 9AM - 11PM'}
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'العنوان التفصيلي' : 'Street Address'}</label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'الحي، الشارع، رقم المبنى...' : 'Street, building...'}
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'البريد الإلكتروني الرسمي' : 'Business Email'}</label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="contact@business.com"
                  dir="ltr"
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'رقم الهاتف / واتساب' : 'Phone'}</label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="+9665..."
                  dir="ltr"
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'الموقع الإلكتروني' : 'Website'}</label>
                <Input
                  value={form.website_url}
                  onChange={(e) => setForm((p) => ({ ...p, website_url: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="https://..."
                  dir="ltr"
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'نوع زر الإجراء الثانوي' : 'Secondary CTA Type'}</label>
                <select
                  value={form.cta_type}
                  onChange={(e) => setForm((p) => ({ ...p, cta_type: e.target.value }))}
                  className="w-full h-10 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
                >
                  {CTA_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {isAr ? o.labelAr : o.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'نص الزر المخصص' : 'Custom CTA Label'}</label>
                <Input
                  value={form.cta_label}
                  onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'مثال: احجز طاولتك الآن' : 'e.g. Order Now'}
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
              <div>
                <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">{isAr ? 'رابط أو رقم الزر (اختياري)' : 'CTA Link / Value (Optional)'}</label>
                <Input
                  value={form.cta_value}
                  onChange={(e) => setForm((p) => ({ ...p, cta_value: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="https://... or +966..."
                  dir="ltr"
                  className="bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                />
              </div>
            </div>

            {/* Location & Google Maps Directions (Available to ALL Business Activities) */}
            <div
              data-testid="space-directions-section"
              className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-3 space-y-2.5 dark:border-sky-500/25 dark:bg-sky-950/15"
            >
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-sky-500" />
                <span>
                  {isAr
                    ? 'الموقع واتجاهات Google Maps (اختياري لجميع الأنشطة)'
                    : 'Google Maps Directions & Location (Optional for Any Activity)'}
                </span>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">
                    {isAr ? 'رابط الاتجاهات على خرائط جوجل (Google Maps)' : 'Google Maps / Directions URL'}
                  </label>
                  <Input
                    value={form.directions_url}
                    onChange={(e) => setForm((p) => ({ ...p, directions_url: e.target.value }))}
                    onFocus={scrollOnFocus}
                    placeholder={isAr ? 'اختياري (يتولّد تلقائياً من العنوان أو المدينة إن لم يُترك فارغاً)' : 'Optional (auto-generated from address/city)'}
                    dir="ltr"
                    className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                  />
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-white/80">
                  <input
                    type="checkbox"
                    checked={Boolean(form.hide_directions)}
                    onChange={(e) => setForm((p) => ({ ...p, hide_directions: e.target.checked }))}
                    className="accent-sky-600"
                  />
                  <span>
                    {isAr
                      ? 'إخفاء زر الاتجاهات (للأنشطة الرقمية والأونلاين فقط)'
                      : 'Hide Directions button (for online-only spaces)'}
                  </span>
                </label>
              </div>
            </div>

            {/* General External Quick Action Links (Optional for All Categories) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {isAr
                    ? 'روابط خارجية سريعة إضافية (اختياري لأي نشاط)'
                    : 'Optional External Links (Catalog / Booking)'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">
                    {isAr ? 'رابط خارجي للكتالوج أو المنيو' : 'External Catalog / Menu URL'}
                  </label>
                  <Input
                    value={form.menu_url}
                    onChange={(e) => setForm((p) => ({ ...p, menu_url: e.target.value }))}
                    onFocus={scrollOnFocus}
                    placeholder="https://.../menu"
                    dir="ltr"
                    className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-700 dark:text-white/80 font-medium block mb-1">
                    {isAr ? 'رابط أو رقم حجز خارجي' : 'External Booking URL / Phone'}
                  </label>
                  <Input
                    value={form.booking_url}
                    onChange={(e) => setForm((p) => ({ ...p, booking_url: e.target.value }))}
                    onFocus={scrollOnFocus}
                    placeholder="https://.../book or +47..."
                    dir="ltr"
                    className="bg-white border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Space Privacy / Unlisted Mode */}
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3 dark:border-indigo-500/25 dark:bg-indigo-950/15">
              <label className="inline-flex items-start gap-2.5 cursor-pointer text-[11px] text-slate-800 dark:text-white/85">
                <input
                  type="checkbox"
                  data-testid="space-editor-unlisted-checkbox"
                  checked={Boolean(form.is_unlisted)}
                  onChange={(e) => setForm((p) => ({ ...p, is_unlisted: e.target.checked }))}
                  className="accent-indigo-600 mt-0.5"
                />
                <span>
                  <strong className="flex items-center gap-1 text-xs text-slate-900 dark:text-white">
                    <Lock className="w-3.5 h-3.5 text-indigo-500" />
                    {isAr
                      ? 'إخفاء المساحة (خاصة بالرابط والدعوات فقط)'
                      : 'Private Space (Unlisted — Invite & Preview Link Only)'}
                  </strong>
                  <span className="block text-[11px] text-slate-500 dark:text-white/60 mt-0.5">
                    {isAr
                      ? 'مثالي للمصمم عند تجهيز المساحة للعميل وعرضها عبر الرابط الخاص أو إرسال دعوة نقل الملكية قبل نشرها للجمهور.'
                      : 'Ideal when designing a draft Space for a client to preview via private link or transfer invite before publishing.'}
                  </span>
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/25 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={savingForm || uploadingLogo || uploadingCover}
                className="bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold"
              >
                {savingForm ? <Loader2 className="w-4 h-4 animate-spin me-1.5" /> : null}
                {form.id ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : isAr ? 'إنشاء المساحة' : 'Create Space'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Space Settings & Moderators Modal */}
      {detail && (
        <BusinessPageSettingsModal
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          page={detail}
          isOwner={isOwner}
          canEdit={canEditPage}
          canManageTeam={canManageTeam}
          onOpenEdit={() => openEditModal(detail)}
          onOpenKyc={() => setKycOpen(true)}
          onOpenDigitalApproval={() => {
            setSettingsOpen(false);
            setDetailTab('digital_store');
          }}
          onTeamChanged={fetchDetail}
          onDeleted={() => {
            setDetail(null);
            navigate('/business');
            void fetchPages();
          }}
        />
      )}

      {/* Business Page Followers List Modal */}
      {detail && (
        <BusinessPageFollowersModal
          open={followersModalOpen}
          onOpenChange={setFollowersModalOpen}
          page={detail}
        />
      )}

      {/* Visitor <-> Business Page Direct Chat Modal */}
      {detail && (
        <BusinessPageChatModal
          open={chatOpen}
          onOpenChange={(nextOpen) => {
            setChatOpen(nextOpen);
            if (!nextOpen) setVisitorUnreadCount(0);
          }}
          page={detail}
        />
      )}

      {/* KYC Verification Modal for Business Page */}
      {detail && (
        <KycVerificationModal
          open={kycOpen}
          onClose={() => setKycOpen(false)}
          targetType="business_page"
          businessPage={detail}
          onSubmitted={fetchDetail}
        />
      )}

      {/* Printable & Shareable Space QR Card Modal (Owners & Visitors) */}
      {detail && (
        <SpaceQrCardModal
          open={qrOpen}
          onOpenChange={setQrOpen}
          page={detail}
          isAr={isAr}
        />
      )}

      {/* Business Page Internal Feed/Chat & External Share Modal */}
      {shareTarget && (
        <BusinessPageShareModal
          open={Boolean(shareTarget)}
          onOpenChange={(open) => {
            if (!open) setShareTarget(null);
          }}
          page={shareTarget}
          onPublished={() => {
            if (slugOrId) fetchDetail();
          }}
        />
      )}
    </div>
  );
}

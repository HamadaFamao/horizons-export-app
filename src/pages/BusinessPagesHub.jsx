import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Building2,
  Camera,
  Clock,
  Edit3,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Store,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  BUSINESS_CATEGORIES,
  getBusinessPageDetail,
  listBusinessPagePosts,
  listBusinessPages,
  recordBusinessPageEvent,
  saveBusinessPage,
  toggleFollowBusinessPage,
  uploadBusinessAsset,
} from '@/lib/phase6Service';
import { BusinessCategoryChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import BusinessPageFeedSection from '@/components/business/BusinessPageFeedSection';
import BusinessPageShareModal from '@/components/business/BusinessPageShareModal';
import KycVerificationModal from '@/components/verification/KycVerificationModal';
import CountrySelect from '@/components/CountrySelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { normalizePost, hydrateMissingPostAudio } from '@/lib/postsService';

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
  cta_type: 'chat',
  cta_label: '',
  cta_value: '',
};

const CTA_OPTIONS = [
  { id: 'chat', labelAr: 'تواصل عبر رسائل فامو', labelEn: 'Chat on Famo' },
  { id: 'website', labelAr: 'زيارة الموقع الإلكتروني', labelEn: 'Visit Website' },
  { id: 'store', labelAr: 'تصفح المتجر / الطلب', labelEn: 'Browse Store / Order' },
  { id: 'phone', labelAr: 'اتصال هاتفي', labelEn: 'Call Phone' },
  { id: 'email', labelAr: 'مراسلة بريدية', labelEn: 'Send Email' },
];

export default function BusinessPagesHub() {
  const { slugOrId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [tab, setTab] = useState('all'); // 'all' | 'following' | 'mine'
  const [selectedCategory, setSelectedCategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pages, setPages] = useState([]);
  const [loadingList, setLoadingList] = useState(true);

  const [detail, setDetail] = useState(null);
  const [detailPosts, setDetailPosts] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showPageComposer, setShowPageComposer] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [kycOpen, setKycOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);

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
        limit: 60,
      });
      setPages(rows || []);
    } catch (err) {
      console.error('[BusinessPagesHub] list failed:', err);
      setPages([]);
    } finally {
      setLoadingList(false);
    }
  }, [tab, user?.id, selectedCategory, searchQuery]);

  const fetchDetail = useCallback(async () => {
    if (!slugOrId) {
      setDetail(null);
      setDetailPosts([]);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await getBusinessPageDetail(slugOrId);
      setDetail(res);
      if (res?.id) {
        recordBusinessPageEvent(res.id, 'view');
        const rawPosts = await listBusinessPagePosts(res.id, 36).catch(() => []);
        const normalized = (Array.isArray(rawPosts) ? rawPosts : [])
          .map((raw) => {
            const norm = normalizePost(raw);
            if (!norm) return null;
            return {
              ...norm,
              content_kind: raw.content_kind ?? 'standard',
              expires_at: raw.expires_at ?? null,
              business_page_id: raw.business_page_id ?? res.id,
              business_page: raw.business_page ?? null,
              promotion: raw.promotion ?? null,
            };
          })
          .filter(Boolean);
        await hydrateMissingPostAudio(normalized).catch(() => {});
        setDetailPosts(normalized);
      }
    } catch (err) {
      console.error('[BusinessPagesHub] detail failed:', err);
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, [slugOrId]);

  useEffect(() => {
    if (slugOrId) {
      fetchDetail();
    } else {
      fetchPages();
    }
  }, [slugOrId, fetchDetail, fetchPages]);

  const openCreateModal = () => {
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
      navigate('/login');
      return;
    }
    if (form.name.trim().length < 2) {
      toast({ title: isAr ? 'يرجى إدخال اسم الصفحة التجارية' : 'Business name required', variant: 'destructive' });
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
          ? 'يمكنك الآن النشر وفتح الغرف باسم صفحتك أو التقديم لشارة التوثيق الرسمية.'
          : 'You can now publish posts/rooms under this page or request official KYC verification.',
      });
      setEditorOpen(false);
      if (res?.page?.slug) {
        navigate(`/business/${res.page.slug}`);
      } else {
        fetchPages();
      }
    } catch (err) {
      toast({ title: isAr ? 'تعذر حفظ الصفحة' : 'Save failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleFollow = async (page) => {
    if (!user?.id) {
      navigate('/login');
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
    if (page.owner_user_id) {
      navigate(`/chat/${page.owner_user_id}`);
    }
  };

  const scrollOnFocus = (e) => {
    try {
      e.target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      /* ignore */
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-screen bg-[#08090f] text-white pb-24">
      <Helmet>
        <title>{detail?.name ? `${detail.name} | Famo Business` : isAr ? 'صفحات الأعمال والشركات | فامو' : 'Famo Business Pages'}</title>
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

      {/* Top Bar (Directory View only — Detail View uses full-bleed Cover Banner right at top edge) */}
      {!slugOrId && (
        <div className="sticky top-0 z-30 border-b border-white/10 bg-[#08090f]/90 backdrop-blur-xl">
          <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold truncate flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-amber-400 shrink-0" />
                  {isAr ? 'مركز صفحات الأعمال والشركات' : 'Famo Business Pages'}
                </h1>
                <p className="text-[11px] text-white/60 truncate">
                  {isAr
                    ? 'أنشئ واجهة احترافية لمشروعك دون تعديل حسابك الشخصي مع الفصل الكامل بين نوع النشاط والتوثيق الرسمي.'
                    : 'Independent business storefronts with separate category badges and official KYC verification.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {user && (
                <Button
                  type="button"
                  onClick={openCreateModal}
                  className="bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-white text-xs sm:text-sm font-semibold"
                >
                  <Plus className="w-4 h-4 me-1" />
                  {isAr ? 'إنشاء صفحة أعمال' : 'New Page'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PUBLIC BUSINESS PAGE DETAIL VIEW */}
      {slugOrId ? (
        <div className="max-w-4xl mx-auto px-0 sm:px-4 space-y-5">
          {loadingDetail ? (
            <div className="py-20 flex justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            </div>
          ) : !detail ? (
            <div className="mx-4 mt-4 rounded-2xl border border-white/10 bg-white/5 p-8 text-center space-y-3">
              <Store className="w-10 h-10 text-white/40 mx-auto" />
              <p className="text-sm text-white/75">{isAr ? 'تعذر العثور على صفحة الأعمال المطلوبة.' : 'Business page not found.'}</p>
              <Button onClick={() => navigate('/business')} variant="outline" className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                {isAr ? 'العودة إلى دليل الأعمال' : 'Back to Directory'}
              </Button>
            </div>
          ) : (
            <>
              {/* Hero Card: uncropped full-visibility cover banner */}
              <div className="sm:rounded-b-3xl overflow-hidden border-b sm:border border-white/10 bg-white/[0.03]">
                {detail.cover_url ? (
                  <div className="relative w-full overflow-hidden bg-[#0a0c14]">
                    <img
                      src={detail.cover_url}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover blur-2xl scale-110 opacity-45"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-[#08090f]/75" />
                    <img
                      src={detail.cover_url}
                      alt={detail.name}
                      className="relative z-10 block w-full h-auto max-h-[360px] sm:max-h-[420px] object-contain mx-auto"
                    />
                    <button
                      type="button"
                      onClick={() => navigate('/business')}
                      aria-label={isAr ? 'العودة إلى دليل الأعمال' : 'Back to Business Directory'}
                      className="absolute top-3 start-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">{isAr ? 'الأعمال' : 'Directory'}</span>
                    </button>
                    {(detail.is_owner || (user?.id && detail.owner_user_id === user.id)) && (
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
                  <div className="relative w-full h-36 sm:h-48 bg-gradient-to-r from-amber-900/40 via-slate-900 to-fuchsia-900/40 overflow-hidden">
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090f] via-[#08090f]/15 to-transparent" />
                    <button
                      type="button"
                      onClick={() => navigate('/business')}
                      aria-label={isAr ? 'العودة إلى دليل الأعمال' : 'Back to Business Directory'}
                      className="absolute top-3 start-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">{isAr ? 'الأعمال' : 'Directory'}</span>
                    </button>
                    {(detail.is_owner || (user?.id && detail.owner_user_id === user.id)) && (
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
                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-[#08090f] bg-[#151825] overflow-hidden shadow-xl flex items-center justify-center">
                          {detail.logo_url ? (
                            <img src={detail.logo_url} alt={detail.name} className="w-full h-full object-cover" />
                          ) : (
                            <Building2 className="w-9 h-9 text-amber-400" />
                          )}
                        </div>
                        {(detail.is_owner || (user?.id && detail.owner_user_id === user.id)) && (
                          <button
                            type="button"
                            onClick={() => openEditModal(detail)}
                            title={isAr ? 'تعديل بيانات الصفحة' : 'Edit page details'}
                            className="absolute -bottom-1.5 -end-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-black p-1.5 shadow-lg border border-[#08090f]"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="pb-1 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-xl sm:text-2xl font-bold text-white">{detail.name}</h2>
                          <VerifiedCheckBadge verified={detail.is_verified} size="lg" />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <BusinessCategoryChip category={detail.category} />
                          {detail.is_verified && detail.verified_until && (
                            <span className="text-[10px] rounded-full border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-sky-200">
                              {isAr ? 'ساري حتى' : 'Valid until'} {new Date(detail.verified_until).toLocaleDateString()}
                            </span>
                          )}
                          {!detail.is_verified && (
                            <span className="text-[10px] rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-white/55">
                              {isAr ? 'نشاط تجاري غير موثّق بالهوية بعد' : 'Unverified Activity'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(detail.is_owner || (user?.id && detail.owner_user_id === user.id)) ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(detail)}
                            className="border-amber-400/40 bg-white/10 text-white hover:bg-white/20 hover:text-white font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'تعديل الصفحة' : 'Edit Page'}
                          </Button>
                          {!detail.is_permanent_verification && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => setKycOpen(true)}
                              className={
                                detail.is_verified || detail.can_renew_verification
                                  ? 'border border-sky-400/45 bg-sky-500/20 hover:bg-sky-500/30 text-sky-100 font-semibold'
                                  : 'bg-sky-500 hover:bg-sky-600 text-white font-semibold'
                              }
                            >
                              <BadgeCheck className="w-3.5 h-3.5 me-1.5" />
                              {detail.is_verified || detail.can_renew_verification
                                ? isAr ? 'تجديد / تمديد التوثيق' : 'Renew / Extend'
                                : isAr ? 'طلب التوثيق الرسمي' : 'Verify Page'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => navigate(`/ads?page=${detail.id}`)}
                            className="bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                          >
                            <Megaphone className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'ترويج الصفحة' : 'Promote'}
                          </Button>
                          {detail.owner_user_id === user?.id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/ads?tab=delegations&page=${detail.id}`)}
                              className="border-emerald-400/45 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 hover:text-white font-semibold"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 me-1.5" />
                              {t('s4.dualTrack.delegateToAgencyCta', { defaultValue: 'Delegate to Ad Agency' })}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShareTarget(detail)}
                            className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white font-semibold"
                          >
                            <Share2 className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'نشر ومشاركة' : 'Share Page'}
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
                                ? 'border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white'
                                : 'bg-white text-black hover:bg-white/90 font-semibold'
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
                            onClick={() => handleCtaAction(detail)}
                            className="bg-gradient-to-r from-amber-500 to-orange-500 text-white font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5 me-1.5" />
                            {detail.cta_label || (isAr ? 'تواصل أو اطلب الآن' : 'Contact / Open')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShareTarget(detail)}
                            className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white font-semibold"
                          >
                            <Share2 className="w-3.5 h-3.5 me-1.5" />
                            {isAr ? 'نشر ومشاركة' : 'Share'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {detail.tagline && <p className="text-sm font-medium text-amber-200/90">{detail.tagline}</p>}
                  {detail.bio && <p className="text-xs sm:text-sm text-white/75 leading-relaxed">{detail.bio}</p>}

                  {/* Details Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 text-xs text-white/75">
                    {(detail.city || detail.country_code || detail.address) && (
                      <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                        <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="truncate">
                          {[detail.address, detail.city, detail.country_code].filter(Boolean).join(' • ')}
                        </span>
                      </div>
                    )}
                    {detail.working_hours && (
                      <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                        <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="truncate">{detail.working_hours}</span>
                      </div>
                    )}
                    {detail.phone && (
                      <a
                        href={`tel:${detail.phone}`}
                        onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                        className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 hover:bg-white/[0.08]"
                      >
                        <Phone className="w-4 h-4 text-sky-400 shrink-0" />
                        <span className="truncate" dir="ltr">{detail.phone}</span>
                      </a>
                    )}
                    {detail.website_url && (
                      <a
                        href={/^https?:\/\//i.test(detail.website_url) ? detail.website_url : `https://${detail.website_url}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                        className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 hover:bg-white/[0.08]"
                      >
                        <Globe className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span className="truncate" dir="ltr">{detail.website_url}</span>
                      </a>
                    )}
                    {detail.email && (
                      <a
                        href={`mailto:${detail.email}`}
                        onClick={() => recordBusinessPageEvent(detail.id, 'cta_click')}
                        className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 hover:bg-white/[0.08]"
                      >
                        <Mail className="w-4 h-4 text-amber-300 shrink-0" />
                        <span className="truncate" dir="ltr">{detail.email}</span>
                      </a>
                    )}
                    <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                      <Users className="w-4 h-4 text-fuchsia-400 shrink-0" />
                      <span>
                        {Number(detail.followers_count || 0).toLocaleString()} {isAr ? 'متابع' : 'Followers'}
                      </span>
                    </div>
                  </div>

                  {/* Owner Analytics Bar */}
                  {(detail.is_owner || (user?.id && detail.owner_user_id === user.id)) && (
                    <div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 p-3 grid grid-cols-3 gap-3 text-center">
                      <div>
                        <div className="text-lg font-bold text-white">{Number(detail.views_count || 0).toLocaleString()}</div>
                        <div className="text-[11px] text-white/60 flex items-center justify-center gap-1">
                          <BarChart3 className="w-3 h-3 text-amber-300" />
                          {isAr ? 'مشاهدات الصفحة' : 'Page Views'}
                        </div>
                      </div>
                      <div>
                        <div className="text-lg font-bold text-white">{Number(detail.clicks_count || 0).toLocaleString()}</div>
                        <div className="text-[11px] text-white/60">{isAr ? 'نقرات الإجراء' : 'CTA Clicks'}</div>
                      </div>
                      <div>
                        <div className="text-lg font-bold text-white">{Number(detail.followers_count || 0).toLocaleString()}</div>
                        <div className="text-[11px] text-white/60">{isAr ? 'المتابعون' : 'Followers'}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Page Feed & Moments Shelf + 1-Click Fullscreen Viewer */}
              <div className="px-4 sm:px-0">
                <BusinessPageFeedSection
                  detail={detail}
                  detailPosts={detailPosts}
                  isOwner={Boolean(detail.is_owner || (user?.id && detail.owner_user_id === user.id))}
                  showPageComposer={showPageComposer}
                  setShowPageComposer={setShowPageComposer}
                  onPostCreated={() => {
                    setShowPageComposer(false);
                    fetchDetail();
                  }}
                  isAr={isAr}
                />
              </div>
            </>
          )}
        </div>
      ) : (
        /* BUSINESS PAGES DIRECTORY VIEW */
        <div className="max-w-5xl mx-auto px-4 pt-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                  tab === 'all' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                {isAr ? 'جميع صفحات الأعمال' : 'Explore Directory'}
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => setTab('following')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                    tab === 'following' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {isAr ? 'الصفحات المتابَعة' : 'Following'}
                </button>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() => setTab('mine')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                    tab === 'mine' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/10 bg-white/5 text-white/70 hover:text-white'
                  }`}
                >
                  {isAr ? 'صفحاتي التجارية' : 'My Business Pages'}
                </button>
              )}
            </div>

            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-white/45 absolute top-1/2 -translate-y-1/2 start-3" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'ابحث باسم النشاط أو المدينة...' : 'Search business name or city...'}
                className="ps-9 bg-white/5 border-white/15 text-white text-xs h-9"
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs border transition ${
                !selectedCategory
                  ? 'border-white/50 bg-white/15 text-white font-semibold'
                  : 'border-white/10 bg-white/5 text-white/65'
              }`}
            >
              {isAr ? 'كل التصنيفات' : 'All Categories'}
            </button>
            {BUSINESS_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(selectedCategory === cat.id ? '' : cat.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs border transition ${
                  selectedCategory === cat.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100 font-semibold'
                    : 'border-white/10 bg-white/5 text-white/65'
                }`}
              >
                {isAr ? cat.labelAr : cat.labelEn}
              </button>
            ))}
          </div>

          {/* Directory Cards */}
          {loadingList ? (
            <div className="py-16 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
            </div>
          ) : pages.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center space-y-3">
              <Building2 className="w-10 h-10 text-amber-300/70 mx-auto" />
              <h3 className="text-sm font-bold text-white">
                {tab === 'mine'
                  ? isAr ? 'لم تقم بإنشاء أي صفحة أعمال بعد' : 'You have no business pages yet'
                  : tab === 'following'
                  ? isAr ? 'لا تتابع أي صفحة أعمال بعد' : 'You are not following any business pages yet'
                  : isAr ? 'لا توجد نتائج مطابقة' : 'No matching business pages'}
              </h3>
              <p className="text-xs text-white/60 max-w-md mx-auto">
                {tab === 'following'
                  ? isAr
                    ? 'تصفح دليل الأعمال واضغط على «متابعة الصفحة» لتظهر صفحاتك المفضلة هنا للوصول السريع.'
                    : 'Explore Business Pages and tap Follow to bookmark your favorite businesses here.'
                  : isAr
                  ? 'أنشئ صفحة أعمال خاصة بمتجرك أو مطعمك أو خدماتك دون التأثير على حسابك الشخصي، وانشر في الفيد العام وافتح غرف بث باسم نشاطك.'
                  : 'Create an independent business page without modifying your personal profile.'}
              </p>
              {tab === 'following' ? (
                <Button onClick={() => setTab('all')} variant="outline" className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                  {isAr ? 'استكشاف صفحات الأعمال' : 'Explore Business Pages'}
                </Button>
              ) : (
                user && (
                  <Button onClick={openCreateModal} className="bg-amber-500 hover:bg-amber-600 text-black font-semibold">
                    <Plus className="w-4 h-4 me-1.5" />
                    {isAr ? 'أنشئ صفحتك الآن مجاناً' : 'Create Business Page'}
                  </Button>
                )
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pages.map((page) => (
                <div
                  key={page.id}
                  onClick={() => navigate(`/business/${page.slug || page.id}`)}
                  className="cursor-pointer rounded-3xl overflow-hidden border border-white/10 bg-white/[0.03] hover:border-amber-400/40 transition flex flex-col"
                >
                  <div className="h-28 bg-gradient-to-r from-amber-900/35 via-slate-900 to-indigo-900/35 relative">
                    {page.cover_url && (
                      <img src={page.cover_url} alt={page.name} className="w-full h-full object-cover" />
                    )}
                    <div className="absolute top-2.5 start-2.5">
                      <BusinessCategoryChip category={page.category} compact />
                    </div>
                  </div>
                  <div className="p-4 -mt-7 relative space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="flex items-end justify-between gap-2">
                      <div className="flex items-end gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-2xl border-2 border-[#08090f] bg-[#161926] overflow-hidden shrink-0 flex items-center justify-center">
                          {page.logo_url ? (
                            <img src={page.logo_url} alt={page.name} className="w-full h-full object-cover" />
                          ) : (
                            <Building2 className="w-6 h-6 text-amber-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="font-bold text-sm text-white truncate">{page.name}</h3>
                            <VerifiedCheckBadge verified={page.is_verified} size="sm" />
                          </div>
                          {(page.city || page.country_code) && (
                            <div className="text-[11px] text-white/55 truncate">
                              {[page.city, page.country_code].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] text-white/60 shrink-0">
                        {Number(page.followers_count || 0).toLocaleString()} {isAr ? 'متابع' : 'followers'}
                      </span>
                    </div>

                    {(page.tagline || page.bio) && (
                      <p className="text-xs text-white/70 line-clamp-2">{page.tagline || page.bio}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-amber-300 font-medium flex items-center gap-1 truncate">
                        <MessageCircle className="w-3 h-3 shrink-0" />
                        {page.cta_label || (isAr ? 'عرض الصفحة والتفاصيل' : 'Open Business Page')}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShareTarget(page);
                          }}
                          title={isAr ? 'نشر ومشاركة الصفحة' : 'Publish & Share Page'}
                          aria-label={isAr ? 'نشر ومشاركة الصفحة' : 'Publish & Share Page'}
                          className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 hover:bg-white/15 text-white/80 hover:text-white p-1.5 transition"
                        >
                          <Share2 className="w-3 h-3" />
                        </button>
                        {page.owner_user_id === user?.id ? (
                          <span className="text-[10px] rounded-full bg-white/10 px-2 py-0.5 text-white/80 shrink-0">
                            {isAr ? 'صفحتك' : 'Your Page'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleFollow(page);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition shrink-0 ${
                              page.is_following
                                ? 'border-white/25 bg-white/10 text-white hover:bg-white/15'
                                : 'border-amber-400/35 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                            }`}
                          >
                            {page.is_following ? <UserCheck className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
                            {page.is_following ? (isAr ? 'متابع' : 'Following') : (isAr ? 'متابعة' : 'Follow')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Business Page Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-xl w-[95vw] max-h-[88dvh] overflow-y-auto bg-[#0f111a] border border-white/15 text-white p-4 sm:p-6"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Building2 className="w-5 h-5 text-amber-400" />
              {form.id
                ? isAr ? 'تعديل بيانات صفحة الأعمال' : 'Edit Business Page'
                : isAr ? 'إنشاء صفحة أعمال مستقلة جديدة' : 'Create Independent Business Page'}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/65">
              {isAr
                ? 'تصنيف النشاط التجاري مجاني لتعريف نوع مشروعك، ولا يمنح شارة التوثيق الرسمية التي تتطلب مراجعة الهوية وكاميرا فامو.'
                : 'Business Category classifies your activity independently of the KYC Verification Badge.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3 text-xs">
            {/* Cover & Logo Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-3 flex items-center gap-3 hover:bg-white/[0.06]">
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('logo_url', e)} />
                {form.logo_url ? (
                  <img src={form.logo_url} alt="Logo" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                    {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-amber-300" />}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-white">{isAr ? 'شعار النشاط' : 'Brand Logo'}</div>
                  <div className="text-[11px] text-white/55 truncate">{isAr ? 'اضغط لرفع صورة' : 'Upload logo'}</div>
                </div>
              </label>

              <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-3 flex items-center gap-3 hover:bg-white/[0.06]">
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleAssetUpload('cover_url', e)} />
                {form.cover_url ? (
                  <img src={form.cover_url} alt="Cover" className="w-14 h-11 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-14 h-11 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                    {uploadingCover ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-sky-300" />}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-white">{isAr ? 'صورة الغلاف' : 'Cover Banner'}</div>
                  <div className="text-[11px] text-white/55 truncate">{isAr ? 'اضغط لرفع غلاف' : 'Upload cover'}</div>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'اسم المشروع أو الشركة *' : 'Business Name *'}</label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'مثال: كافيه سمايلي' : 'e.g. Nile Roast Cafe'}
                  className="bg-white/5 border-white/15 text-white"
                  required
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'العلامة التجارية (نوع النشاط) *' : 'Business Category Tag *'}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
              <label className="text-white/80 font-medium block mb-1">{isAr ? 'شعار قصير للنشاط' : 'Tagline'}</label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                onFocus={scrollOnFocus}
                placeholder={isAr ? 'مثال: قهوة مختصة ومخبوزات طازجة يومياً' : 'Short tagline'}
                className="bg-white/5 border-white/15 text-white"
              />
            </div>

            <div>
              <label className="text-white/80 font-medium block mb-1">{isAr ? 'نبذة عن الصفحة والخدمات' : 'About Business'}</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                onFocus={scrollOnFocus}
                placeholder={isAr ? 'صف خدماتك ومنتجاتك لعملائك...' : 'Describe your products & services...'}
                className="w-full rounded-md border border-white/15 bg-white/5 p-2.5 text-xs text-white outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <CountrySelect
                  dark
                  label={isAr ? 'الدولة' : 'Country'}
                  value={form.country_code}
                  onChange={(c) => setForm((p) => ({ ...p, country_code: c || 'SA' }))}
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'المدينة' : 'City'}</label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'الرياض / القاهرة...' : 'City'}
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'ساعات العمل' : 'Working Hours'}</label>
                <Input
                  value={form.working_hours}
                  onChange={(e) => setForm((p) => ({ ...p, working_hours: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'يومياً 9 ص - 11 م' : 'Daily 9AM - 11PM'}
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'رقم الهاتف / واتساب' : 'Phone'}</label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="+9665..."
                  dir="ltr"
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'الموقع الإلكتروني' : 'Website'}</label>
                <Input
                  value={form.website_url}
                  onChange={(e) => setForm((p) => ({ ...p, website_url: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="https://..."
                  dir="ltr"
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'نوع زر الإجراء الرئيسي' : 'Primary CTA Button'}</label>
                <select
                  value={form.cta_type}
                  onChange={(e) => setForm((p) => ({ ...p, cta_type: e.target.value }))}
                  className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-2 text-xs text-white"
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
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'نص الزر المخصص' : 'Custom CTA Label'}</label>
                <Input
                  value={form.cta_label}
                  onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'مثال: احجز طاولتك الآن' : 'e.g. Order Now'}
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'رابط أو رقم الزر (اختياري)' : 'CTA Link / Value (Optional)'}</label>
                <Input
                  value={form.cta_value}
                  onChange={(e) => setForm((p) => ({ ...p, cta_value: e.target.value }))}
                  onFocus={scrollOnFocus}
                  placeholder="https://... or +966..."
                  dir="ltr"
                  className="bg-white/5 border-white/15 text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)} className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white">
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                disabled={savingForm || uploadingLogo || uploadingCover}
                className="bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold"
              >
                {savingForm ? <Loader2 className="w-4 h-4 animate-spin me-1.5" /> : null}
                {form.id ? (isAr ? 'حفظ التعديلات' : 'Save Changes') : isAr ? 'إنشاء الصفحة' : 'Create Page'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildAdAgencyOffersUrl,
  deleteAdAgencyPackage,
  listMyAdAgencyPackages,
  updateAdAgencyOffersProfile,
  upsertAdAgencyPackage,
} from '@/lib/dualTrackAgency';
import { PACKAGE_CATEGORY_META } from '@/pages/AdAgencyOffersPage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';

const EMPTY_FORM = () => ({
  id: '',
  title: '',
  category: 'campaign_management',
  tagline: '',
  description: '',
  featuresText: '',
  price_coins: '',
  price_label: '',
  delivery_time: '',
  is_featured: false,
  is_active: true,
  sort_order: 0,
});

const getStarterTemplates = (isAr) =>
  isAr
    ? [
        {
          title: 'باقة إطلاق وإدارة الحملات الإعلانية',
          category: 'campaign_management',
          tagline: 'استهداف ذكي وتقارير أداء واضحة طوال مدة الحملة',
          description:
            'ندير حملتك الإعلانية بالكامل من اختيار الصيغة الإعلانية والاستهداف الجغرافي وحتى متابعة النتائج وتحسين الوصول — عبر كرت ترويج آمن (Promo Card).',
          features: [
            'اختيار الصيغة الأنسب (منشور، غرفة صوتية/بث، بانر، كاروسيل)',
            'ضبط الاستهداف الجغرافي والجمهور داخل فامو',
            'تمويل محمي عبر Promo Card مملوك للعميل',
            'تقرير أداء واضح للمشاهدات والنقرات',
          ],
          price_coins: '15000',
          price_label: 'تبدأ من 15,000 عملة',
          delivery_time: '24 - 48 ساعة للتجهيز',
          is_featured: true,
        },
        {
          title: 'باقة التصميم الإبداعي والمحتوى الإعلاني',
          category: 'creative_design',
          tagline: 'تصاميم جذابة جاهزة للحملات ومساحات الأعمال',
          description:
            'تصميم بانرات وهوية بصرية وبطاقات كاروسيل احترافية لحسابك أو حملاتك، بسعر واضح يُحدَّد حسب حجم الطلب.',
          features: [
            'تصميم بانرات وكاروسيل متوافق مع فامو',
            'صياغة نصوص إعلانية تزيد التفاعل',
            'تعديلات مرنة حتى الاعتماد النهائي',
          ],
          price_coins: '',
          price_label: 'سعر مخصّص حسب الطلب',
          delivery_time: '2 - 4 أيام عمل',
          is_featured: false,
        },
        {
          title: 'باقة تأسيس مساحة الأعمال والمتجر الرقمي',
          category: 'business_space_setup',
          tagline: 'حوّل فكرتك إلى مساحة أعمال معتمدة جاهزة للبيع',
          description:
            'تنظيم مساحة الأعمال ومعرض الأعمال وتجهيز واعتماد المتجر الرقمي وإطلاق أول منتجاتك الرقمية.',
          features: [
            'تنسيق مساحة الأعمال والوصف التسويقي',
            'تنظيم معرض الأعمال (Portfolio)',
            'دعم اعتماد تفعيل المتجر الرقمي عبر الوكالة',
          ],
          price_coins: '',
          price_label: 'سعر مخصّص حسب حجم المساحة',
          delivery_time: '3 - 5 أيام عمل',
          is_featured: false,
        },
        {
          title: 'باقة رعاية المشاهير والمذيعين (Escrow)',
          category: 'influencer_collab',
          tagline: 'تعاون آمن مع المبدعين ومذيعي الغرف والبث',
          description:
            'ننسق تعاونك مع المشاهير والمذيعين بعقد رعاية محمي بنظام الضمان المالي (Escrow) حتى تسليم العمل واعتماده.',
          features: [
            'ترشيح المبدعين الأنسب لنشاطك',
            'حجز الميزانية بأمان بنظام Escrow',
            'رسوم منصة شفافة 15% فقط',
          ],
          price_coins: '5000',
          price_label: 'تبدأ من 5,000 عملة',
          delivery_time: 'حسب الاتفاق',
          is_featured: true,
        },
      ]
    : [
        {
          title: 'Campaign Launch & Management',
          category: 'campaign_management',
          tagline: 'Smart targeting & clear reporting from day one',
          description:
            'End-to-end campaign setup, geo-targeting, and optimization funded safely via client-owned Promo Cards.',
          features: [
            'Best format selection (Post, Live/Room, Banner, Carousel)',
            'Country & audience targeting inside FAMO',
            'Protected funding via client Promo Card',
            'Clear reach & clicks performance summary',
          ],
          price_coins: '15000',
          price_label: 'From 15,000 Coins',
          delivery_time: '24 - 48h setup',
          is_featured: true,
        },
        {
          title: 'Creative Design & Ad Content',
          category: 'creative_design',
          tagline: 'Scroll-stopping visuals built for FAMO feeds',
          description:
            'Custom banners, carousel creatives, and ad copy tailored to your brand with transparent custom pricing.',
          features: [
            'FAMO-ready banners & carousel cards',
            'Persuasive ad copywriting',
            'Flexible revisions before final delivery',
          ],
          price_coins: '',
          price_label: 'Custom Quote',
          delivery_time: '2 - 4 business days',
          is_featured: false,
        },
        {
          title: 'Business Space & Digital Store Setup',
          category: 'business_space_setup',
          tagline: 'Launch an approved creative space ready to sell',
          description:
            'Full setup of your business space, creative portfolio, digital store approval support, and starter listings.',
          features: [
            'Space layout & marketing description',
            'Creative portfolio organization',
            'Digital store activation review support',
          ],
          price_coins: '',
          price_label: 'Custom Quote',
          delivery_time: '3 - 5 business days',
          is_featured: false,
        },
        {
          title: 'Influencer & Host Sponsorship (Escrow)',
          category: 'influencer_collab',
          tagline: 'Protected deals with top FAMO creators & hosts',
          description:
            'We pair your brand with matching creators using Escrow protection — released only after deliverable approval.',
          features: [
            'Curated creator & host matching',
            'Escrow-protected campaign budget',
            'Transparent 15% platform fee',
          ],
          price_coins: '5000',
          price_label: 'From 5,000 Coins',
          delivery_time: 'As agreed',
          is_featured: true,
        },
      ];

export default function AdAgencyOffersBuilder({ agencyId, agencyCode }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [packages, setPackages] = useState([]);
  const [resolvedCode, setResolvedCode] = useState(agencyCode || '');
  const [headline, setHeadline] = useState('');
  const [intro, setIntro] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copied, setCopied] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM());
  const [savingPkg, setSavingPkg] = useState(false);
  const [busyPkgId, setBusyPkgId] = useState('');

  const loadData = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    try {
      const res = await listMyAdAgencyPackages(agencyId);
      setPackages(Array.isArray(res?.packages) ? res.packages : []);
      if (res?.agency) {
        setHeadline(res.agency.offers_headline || '');
        setIntro(res.agency.offers_intro || '');
        setResolvedCode(res.agency.agency_code || agencyCode || agencyId);
      }
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل الباقات' : 'Could not load packages',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [agencyId, agencyCode, isAr]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const publicUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
    return buildAdAgencyOffersUrl(origin, resolvedCode || agencyId);
  }, [resolvedCode, agencyId]);

  const publicPath = useMemo(() => {
    const key = String(resolvedCode || agencyId || '').trim();
    return key ? `/ad-agency/offers/${encodeURIComponent(key)}` : '/ads?tab=delegations';
  }, [resolvedCode, agencyId]);

  const handleCopy = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast({ title: isAr ? 'تم نسخ رابط صفحة العروض' : 'Offers page link copied' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: isAr ? 'تعذر النسخ التلقائي' : 'Could not copy automatically',
        variant: 'destructive',
      });
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!agencyId || savingProfile) return;
    setSavingProfile(true);
    try {
      await updateAdAgencyOffersProfile(agencyId, headline, intro);
      toast({
        title: isAr ? 'تم حفظ واجهة عروض الوكالة' : 'Agency offers header saved',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الحفظ' : 'Save failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const openNewForm = (template = null) => {
    if (template) {
      setForm({
        id: '',
        title: template.title || '',
        category: template.category || 'general',
        tagline: template.tagline || '',
        description: template.description || '',
        featuresText: Array.isArray(template.features) ? template.features.join('\n') : '',
        price_coins: template.price_coins != null ? String(template.price_coins) : '',
        price_label: template.price_label || '',
        delivery_time: template.delivery_time || '',
        is_featured: Boolean(template.is_featured),
        is_active: true,
        sort_order: packages.length + 1,
      });
    } else {
      setForm({ ...EMPTY_FORM(), sort_order: packages.length + 1 });
    }
    setFormOpen(true);
  };

  const openEditForm = (pkg) => {
    setForm({
      id: pkg.id,
      title: pkg.title || '',
      category: pkg.category || 'general',
      tagline: pkg.tagline || '',
      description: pkg.description || '',
      featuresText: Array.isArray(pkg.features) ? pkg.features.join('\n') : '',
      price_coins: pkg.price_coins != null ? String(pkg.price_coins) : '',
      price_label: pkg.price_label || '',
      delivery_time: pkg.delivery_time || '',
      is_featured: Boolean(pkg.is_featured),
      is_active: pkg.is_active !== false,
      sort_order: Number(pkg.sort_order || 0),
    });
    setFormOpen(true);
  };

  const handleSavePackage = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || savingPkg) return;
    setSavingPkg(true);
    try {
      const features = form.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      await upsertAdAgencyPackage(agencyId, {
        id: form.id || undefined,
        title: form.title.trim(),
        category: form.category,
        tagline: form.tagline.trim(),
        description: form.description.trim(),
        features,
        price_coins: form.price_coins.trim() === '' ? '' : Number(form.price_coins),
        price_label: form.price_label.trim(),
        delivery_time: form.delivery_time.trim(),
        is_featured: Boolean(form.is_featured),
        is_active: Boolean(form.is_active),
        sort_order: Number(form.sort_order || 0),
      });

      toast({
        title: form.id
          ? isAr ? 'تم تحديث الباقة بنجاح' : 'Package updated'
          : isAr ? 'تم إنشاء الباقة ونشرها' : 'Package created',
      });
      setFormOpen(false);
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر حفظ الباقة' : 'Could not save package',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingPkg(false);
    }
  };

  const handleToggleField = async (pkg, field) => {
    if (busyPkgId) return;
    setBusyPkgId(pkg.id);
    try {
      await upsertAdAgencyPackage(agencyId, {
        id: pkg.id,
        title: pkg.title,
        category: pkg.category,
        tagline: pkg.tagline || '',
        description: pkg.description || '',
        features: Array.isArray(pkg.features) ? pkg.features : [],
        price_coins: pkg.price_coins == null ? '' : pkg.price_coins,
        price_label: pkg.price_label || '',
        delivery_time: pkg.delivery_time || '',
        is_featured: field === 'is_featured' ? !pkg.is_featured : Boolean(pkg.is_featured),
        is_active: field === 'is_active' ? !pkg.is_active : pkg.is_active !== false,
        sort_order: Number(pkg.sort_order || 0),
      });
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر التحديث' : 'Update failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyPkgId('');
    }
  };

  const handleDelete = async (pkg) => {
    const ok = window.confirm(
      isAr
        ? `هل أنت متأكد من حذف باقة "${pkg.title}"؟`
        : `Delete package "${pkg.title}"?`
    );
    if (!ok || busyPkgId) return;
    setBusyPkgId(pkg.id);
    try {
      await deleteAdAgencyPackage(pkg.id);
      toast({ title: isAr ? 'تم حذف الباقة' : 'Package deleted' });
      await loadData();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر الحذف' : 'Delete failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyPkgId('');
    }
  };

  const starterTemplates = useMemo(() => getStarterTemplates(isAr), [isAr]);
  const waHref = publicUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `${isAr ? 'اطّلع على باقات وعروض وكالتنا الإعلانية على فامو:' : 'Explore our ad agency packages on FAMO:'} ${publicUrl}`
      )}`
    : '';

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
        <span>{isAr ? 'جارٍ تحميل باقات الوكالة...' : 'Loading agency packages...'}</span>
      </div>
    );
  }

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-4">
      {/* Public Offers Page Link Card */}
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-indigo-50/70 p-4 dark:border-amber-500/30 dark:from-amber-950/25 dark:via-slate-950 dark:to-indigo-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
            <span>{isAr ? 'رابط صفحة عروض وباقات الوكالة للعملاء' : 'Public Agency Offers Page Link'}</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            {isAr
              ? 'هذا هو الرابط الذي يظهر لزوار مساحات المبدعين التابعين لوكالتك، ويمكنك مشاركته مباشرة مع أي عميل.'
              : 'Shown when visitors click "Agency Offers" on your affiliated creators’ spaces. Share it directly with prospects.'}
          </p>
          <div
            dir="ltr"
            className="truncate rounded-lg border border-amber-200/80 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:border-amber-500/30 dark:bg-slate-900 dark:text-amber-200"
          >
            {publicUrl}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 me-1 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 me-1" />}
            <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
          </Button>
          <Button asChild type="button" size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
            <Link to={publicPath}>
              <ExternalLink className="h-3.5 w-3.5 me-1" />
              <span>{isAr ? 'معاينة الصفحة' : 'Preview'}</span>
            </Link>
          </Button>
          {waHref && (
            <Button asChild type="button" size="sm" variant="outline" className="border-emerald-300 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300">
              <a href={waHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-3.5 w-3.5 me-1" />
                <span>WhatsApp</span>
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Editable Headline & Intro */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              {isAr ? 'التعريف التسويقي للوكالة (يظهر أعلى صفحة العروض)' : 'Offers Page Headline & Intro'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'اشرح للعميل ببساطة فكرة وكالتك وما تقدمه من خدمات ومزايا.'
                : 'Explain clearly what your agency offers and how clients benefit.'}
            </p>
          </div>
          <Button type="submit" size="sm" disabled={savingProfile} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 font-bold shrink-0">
            {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1" /> : <Save className="h-3.5 w-3.5 me-1" />}
            <span>{isAr ? 'حفظ' : 'Save'}</span>
          </Button>
        </div>
        <div className="space-y-2 text-xs">
          <Input
            value={headline}
            onChange={(e) => setHeadline(e.target.value.slice(0, 160))}
            placeholder={
              isAr
                ? 'عنوان رئيسي جذاب (مثال: حلول تسويق وإعلان متكاملة لنمو علامتك على فامو)'
                : 'Catchy headline (e.g. Complete marketing & ad solutions on FAMO)'
            }
          />
          <Textarea
            rows={3}
            value={intro}
            onChange={(e) => setIntro(e.target.value.slice(0, 1000))}
            placeholder={
              isAr
                ? 'نبذة تعريفية تشرح للعميل خدمات الوكالة وطريقة الحماية عبر كروت الترويج وEscrow...'
                : 'Brief intro explaining your services and Promo Card / Escrow protection...'
            }
          />
        </div>
      </form>

      {/* Starter Templates + Create New Button */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-amber-500" />
              <span>
                {isAr ? `باقاتي وعروضي (${packages.length})` : `My Packages & Offers (${packages.length})`}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? 'أنشئ باقة مخصّصة أو اضغط على أحد القوالب الجاهزة بالأسفل لتعبئة النموذج فوراً.'
                : 'Create a custom package or pick a quick starter template below.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={loadData}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openNewForm(null)}
              className="bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:from-amber-400 hover:to-orange-400 font-extrabold"
            >
              <Plus className="h-3.5 w-3.5 me-1" />
              <span>{isAr ? 'باقة جديدة' : 'New Package'}</span>
            </Button>
          </div>
        </div>

        {/* 1-click starter template chips */}
        <div className="flex flex-wrap gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 self-center me-1">
            {isAr ? 'قوالب سريعة:' : 'Quick templates:'}
          </span>
          {starterTemplates.map((tpl, i) => (
            <button
              key={i}
              type="button"
              onClick={() => openNewForm(tpl)}
              className="rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100 transition dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
            >
              + {tpl.title}
            </button>
          ))}
        </div>

        {/* Package Create/Edit Form */}
        {formOpen && (
          <form
            onSubmit={handleSavePackage}
            className="rounded-2xl border-2 border-amber-400/70 bg-amber-50/40 p-4 space-y-3 text-xs dark:bg-amber-950/20"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-sm text-slate-900 dark:text-white">
                {form.id
                  ? isAr ? 'تعديل الباقة' : 'Edit Package'
                  : isAr ? 'إنشاء باقة عرض جديدة' : 'Create New Package'}
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-bold block">{isAr ? 'اسم الباقة *' : 'Package Title *'}</label>
                <Input
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value.slice(0, 120) }))}
                  placeholder={isAr ? 'مثال: باقة إطلاق الحملة الذهبية' : 'e.g. Gold Campaign Launch'}
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold block">{isAr ? 'التصنيف' : 'Category'}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {Object.entries(PACKAGE_CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {isAr ? meta.ar : meta.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold block">{isAr ? 'عنوان فرعي مختصر (سطر واحد)' : 'Short Tagline'}</label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value.slice(0, 180) }))}
                placeholder={isAr ? 'وصف جذاب يوضح قيمة الباقة للعميل' : 'One-line value proposition'}
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold block">{isAr ? 'شرح مبسّط للباقة' : 'Simple Description'}</label>
              <Textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value.slice(0, 1200) }))}
                placeholder={isAr ? 'اشرح ببساطة ماذا سيحصل عليه العميل وكيف يتم التنفيذ...' : 'Describe clearly what is included...'}
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold block">
                {isAr ? 'المزايا المشمولة (اكتب كل ميزة في سطر مستقل — حتى 12 ميزة)' : 'Included Features (one per line, up to 12)'}
              </label>
              <Textarea
                rows={4}
                value={form.featuresText}
                onChange={(e) => setForm((f) => ({ ...f, featuresText: e.target.value }))}
                placeholder={
                  isAr
                    ? 'تصميم 3 بانرات إعلانية\nإدارة الحملة لمدة 7 أيام\nتقرير أداء تفصيلي'
                    : '3 custom ad banners\n7-day campaign management\nDetailed performance report'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="font-bold block">{isAr ? 'السعر بالعملات (اختياري)' : 'Price in Coins (optional)'}</label>
                <Input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.price_coins}
                  onChange={(e) => setForm((f) => ({ ...f, price_coins: e.target.value }))}
                  placeholder="15000"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold block">{isAr ? 'نص السعر الظاهر' : 'Display Price Label'}</label>
                <Input
                  value={form.price_label}
                  onChange={(e) => setForm((f) => ({ ...f, price_label: e.target.value.slice(0, 80) }))}
                  placeholder={isAr ? 'تبدأ من 15,000 عملة / سعر مخصّص' : 'From 15,000 Coins / Custom'}
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold block">{isAr ? 'مدة التسليم' : 'Delivery Time'}</label>
                <Input
                  value={form.delivery_time}
                  onChange={(e) => setForm((f) => ({ ...f, delivery_time: e.target.value.slice(0, 80) }))}
                  placeholder={isAr ? '24 - 48 ساعة' : '24 - 48 hours'}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm((f) => ({ ...f, is_featured: e.target.checked }))}
                  />
                  <span>{isAr ? 'باقة مميزة (الأكثر طلباً)' : 'Featured'}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  />
                  <span>{isAr ? 'منشورة للعملاء' : 'Published'}</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setFormOpen(false)}>
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={savingPkg} className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold">
                  {savingPkg ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1" /> : <Save className="h-3.5 w-3.5 me-1" />}
                  <span>{form.id ? (isAr ? 'حفظ التعديلات' : 'Update') : isAr ? 'حفظ ونشر الباقة' : 'Publish Package'}</span>
                </Button>
              </div>
            </div>
          </form>
        )}

        {/* Packages List */}
        {packages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
            {isAr
              ? 'لا توجد باقات بعد. اضغط "باقة جديدة" أو اختر أحد القوالب السريعة بالأعلى.'
              : 'No packages yet. Click "New Package" or select a quick template above.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {packages.map((pkg) => {
              const meta = PACKAGE_CATEGORY_META[pkg.category] || PACKAGE_CATEGORY_META.general;
              const CatIcon = meta.icon;
              const feats = Array.isArray(pkg.features) ? pkg.features : [];
              const busy = busyPkgId === pkg.id;
              return (
                <div
                  key={pkg.id}
                  className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                    pkg.is_active === false
                      ? 'border-slate-200 bg-slate-50 opacity-75 dark:border-slate-800 dark:bg-slate-900/60'
                      : pkg.is_featured
                        ? 'border-amber-300 bg-amber-50/40 dark:border-amber-500/40 dark:bg-amber-950/15'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                          <CatIcon className="h-3 w-3" />
                          <span>{isAr ? meta.ar : meta.en}</span>
                        </span>
                        {pkg.is_featured && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950">
                            <Star className="h-2.5 w-2.5 fill-slate-950" />
                            <span>{isAr ? 'مميزة' : 'Featured'}</span>
                          </span>
                        )}
                        {pkg.is_active === false && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {isAr ? 'مخفية' : 'Paused'}
                          </span>
                        )}
                      </div>
                      <h4 className="font-black text-sm text-slate-900 dark:text-white">{pkg.title}</h4>
                      {pkg.tagline && <p className="text-[11px] text-indigo-700 dark:text-indigo-300">{pkg.tagline}</p>}
                    </div>
                  </div>

                  {feats.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {feats.slice(0, 3).map((f, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span className="line-clamp-1">{f}</span>
                        </li>
                      ))}
                      {feats.length > 3 && (
                        <li className="text-[10px] text-slate-400">
                          +{feats.length - 3} {isAr ? 'مزايا إضافية' : 'more features'}
                        </li>
                      )}
                    </ul>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      <Coins className="h-3.5 w-3.5" />
                      <span>
                        {pkg.price_label ||
                          (pkg.price_coins
                            ? `${Number(pkg.price_coins).toLocaleString('en-US')} Coins`
                            : isAr ? 'سعر مخصّص' : 'Custom')}
                      </span>
                      {pkg.delivery_time && (
                        <span className="inline-flex items-center gap-0.5 text-slate-500 font-normal">
                          · <Clock className="h-3 w-3" /> {pkg.delivery_time}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busy}
                        title={isAr ? 'تعديل' : 'Edit'}
                        onClick={() => openEditForm(pkg)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busy}
                        title={isAr ? 'تمييز الباقة' : 'Toggle Featured'}
                        onClick={() => handleToggleField(pkg, 'is_featured')}
                      >
                        <Star className={`h-3.5 w-3.5 ${pkg.is_featured ? 'fill-amber-500 text-amber-500' : ''}`} />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={busy}
                        title={pkg.is_active === false ? (isAr ? 'نشر الباقة' : 'Publish') : isAr ? 'إخفاء مؤقت' : 'Pause'}
                        onClick={() => handleToggleField(pkg, 'is_active')}
                      >
                        {pkg.is_active === false ? <Eye className="h-3.5 w-3.5 text-emerald-600" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        disabled={busy}
                        title={isAr ? 'حذف' : 'Delete'}
                        onClick={() => handleDelete(pkg)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

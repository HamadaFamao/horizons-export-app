import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Loader2,
  Lock,
  Maximize2,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import {
  listAdvertisingAgenciesForCreators,
  saveBusinessPageCreatorPortfolio,
  submitDigitalSellerApprovalRequest,
  uploadBusinessEventMedia,
} from '@/lib/phase6Service';
import { listMyAdTeamMembershipsAndInvites } from '@/lib/dualTrackAgency';
import { isApprovedDigitalSeller } from '@/lib/businessSpaceHelpers';

export default function SpaceCreatorPortfolioApproval({
  page,
  canManage = false,
  isAr = false,
  onUpdated,
}) {
  const { user, family } = useAuth();
  const [myAgencyIds, setMyAgencyIds] = useState(() => new Set());
  const [portfolio, setPortfolio] = useState(() =>
    Array.isArray(page?.creator_portfolio) ? page.creator_portfolio : []
  );
  const [sampleTitle, setSampleTitle] = useState('');
  const [sampleDesc, setSampleDesc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [lightboxItem, setLightboxItem] = useState(null);

  const [channel, setChannel] = useState(page?.digital_seller_channel || 'admin');
  const [agencies, setAgencies] = useState([]);
  const [agencySearch, setAgencySearch] = useState('');
  const [loadingAgencies, setLoadingAgencies] = useState(false);
  const [selectedAgencyId, setSelectedAgencyId] = useState(page?.affiliated_agency_id || '');
  const [requestNote, setRequestNote] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);

  useEffect(() => {
    setPortfolio(Array.isArray(page?.creator_portfolio) ? page.creator_portfolio : []);
    setChannel(page?.digital_seller_channel || 'admin');
    setSelectedAgencyId(page?.affiliated_agency_id || '');
  }, [page?.creator_portfolio, page?.digital_seller_channel, page?.affiliated_agency_id]);

  const approved = isApprovedDigitalSeller(page);
  const status = page?.digital_seller_status || 'none';
  const affiliatedAgency = page?.affiliated_agency || null;

  const loadAgencies = useCallback(async (q = '') => {
    setLoadingAgencies(true);
    try {
      const rows = await listAdvertisingAgenciesForCreators(q);
      setAgencies(rows);
    } catch {
      setAgencies([]);
    } finally {
      setLoadingAgencies(false);
    }
  }, []);

  useEffect(() => {
    if (!canManage || channel !== 'ad_agency') return;
    const timer = setTimeout(() => {
      void loadAgencies(agencySearch);
    }, 220);
    return () => clearTimeout(timer);
  }, [canManage, channel, agencySearch, loadAgencies]);

  const handleUploadSample = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id || !page?.id) return;
    setUploading(true);
    try {
      const uploaded = await uploadBusinessEventMedia(user.id, file);
      const nextItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url: uploaded.publicUrl,
        media_type: uploaded.mediaType === 'video' ? 'video' : 'image',
        title: sampleTitle.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 80),
        description: sampleDesc.trim() || '',
      };
      const nextList = [...portfolio, nextItem].slice(0, 12);
      setSavingPortfolio(true);
      await saveBusinessPageCreatorPortfolio(page.id, nextList);
      setPortfolio(nextList);
      setSampleTitle('');
      setSampleDesc('');
      toast({ title: isAr ? 'تمت إضافة نموذج العمل إلى المعرض' : 'Portfolio sample added' });
      onUpdated?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر رفع نموذج العمل' : 'Portfolio upload failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
      setSavingPortfolio(false);
    }
  };

  const handleRemoveSample = async (id) => {
    if (!canManage || !page?.id || savingPortfolio) return;
    const nextList = portfolio.filter((item) => item.id !== id);
    setSavingPortfolio(true);
    try {
      await saveBusinessPageCreatorPortfolio(page.id, nextList);
      setPortfolio(nextList);
      toast({ title: isAr ? 'تمت إزالة النموذج' : 'Sample removed' });
      onUpdated?.();
    } catch (err) {
      toast({ title: isAr ? 'تعذر الحذف' : 'Remove failed', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingPortfolio(false);
    }
  };

  useEffect(() => {
    let active = true;
    const base = new Set();
    if (family?.id) base.add(family.id);
    if (!canManage) {
      setMyAgencyIds(base);
      return undefined;
    }
    listMyAdTeamMembershipsAndInvites()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.memberships) ? res.memberships : [];
        list.forEach((m) => {
          if (m?.agency_id) base.add(m.agency_id);
        });
        setMyAgencyIds(new Set(base));
      })
      .catch(() => {
        if (active) setMyAgencyIds(base);
      });
    return () => {
      active = false;
    };
  }, [canManage, family?.id]);

  const isAlreadyMemberOfSelected = Boolean(selectedAgencyId && myAgencyIds.has(selectedAgencyId));

  const handleSubmitApproval = async (e) => {
    e.preventDefault();
    if (!canManage || !page?.id || submittingRequest) return;
    if (portfolio.length === 0) {
      toast({
        title: isAr ? 'أضف نموذجاً واحداً من أعمالك أولاً' : 'Add at least 1 portfolio sample first',
        variant: 'destructive',
      });
      return;
    }
    if (channel === 'ad_agency' && !selectedAgencyId) {
      toast({
        title: isAr ? 'اختر وكالة الإعلان التي ترغب بالانضمام إليها' : 'Select an advertising agency first',
        variant: 'destructive',
      });
      return;
    }
    setSubmittingRequest(true);
    try {
      await submitDigitalSellerApprovalRequest(page.id, {
        channel,
        agencyId: channel === 'ad_agency' ? selectedAgencyId : null,
        note: requestNote,
      });
      toast({
        title:
          channel === 'ad_agency'
            ? isAr
              ? 'تم إرسال طلب اعتماد تفعيل المتجر الرقمي للوكالة'
              : 'Digital Store approval request sent to Ad Agency'
            : isAr
            ? 'تم إرسال طلب الاعتماد إلى إدارة فامو'
            : 'Approval request sent to Famo Admin',
        description:
          channel === 'ad_agency'
            ? isAr
              ? 'فور اعتماد الوكالة لمعرض أعمالك سيتم تفعيل متجرك الرقمي وربط شارة الوكالة بصفحتك.'
              : 'Digital Store unlocks immediately once the agency approves your portfolio.'
            : isAr
            ? 'سيراجع فريق الإدارة معرض أعمالك ويتم تفعيل البيع الرقمي بعد الموافقة.'
            : 'Admin team will review your portfolio shortly.',
      });
      setRequestNote('');
      onUpdated?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الطلب' : 'Request failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSubmittingRequest(false);
    }
  };

  if (!canManage && portfolio.length === 0 && !affiliatedAgency) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Creator Portfolio Gallery */}
      {(canManage || portfolio.length > 0) && (
        <section
          data-testid="creator-portfolio-section"
          className="rounded-3xl border border-fuchsia-200/80 bg-white p-4 sm:p-5 space-y-3.5 shadow-xs dark:border-fuchsia-500/25 dark:bg-[#10131e]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-fuchsia-500" />
                <span>{isAr ? 'معرض الأعمال والنماذج الإبداعية' : 'Creative Portfolio Showcase'}</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-white/60">
                {isAr
                  ? 'نماذج حقيقية من أعمال الصانع لعرض جودة التنفيذ أمام العملاء والإدارة ووكالات الإعلان.'
                  : 'Verified work samples showcasing style and production quality to clients, admins & agencies.'}
              </p>
            </div>
            {approved && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <BadgeCheck className="w-3.5 h-3.5" />
                {isAr ? 'صانع معتمد للبيع الرقمي' : 'Approved Digital Creator'}
              </span>
            )}
          </div>

          {affiliatedAgency && (
            <Link
              to={
                affiliatedAgency.offers_path ||
                `/ad-agency/offers/${encodeURIComponent(
                  affiliatedAgency.agency_code || affiliatedAgency.id
                )}`
              }
              data-testid="portfolio-affiliated-agency-card"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-300/75 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/70 px-3.5 py-2.5 text-xs hover:border-indigo-400 transition dark:border-indigo-500/35 dark:from-indigo-950/30 dark:via-[#121625] dark:to-sky-950/20"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl border border-indigo-200 bg-white overflow-hidden flex items-center justify-center shrink-0 dark:border-white/15 dark:bg-slate-900">
                  {affiliatedAgency.logo_url ? (
                    <img src={affiliatedAgency.logo_url} alt={affiliatedAgency.name} className="h-full w-full object-cover" />
                  ) : (
                    <Building2 className="w-4 h-4 text-indigo-600" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-extrabold text-indigo-950 dark:text-indigo-200 truncate">
                    {isAr ? `عضو وكالة الإعلان: ${affiliatedAgency.name}` : `Ad Agency Member: ${affiliatedAgency.name}`}
                  </div>
                  <div className="text-[10px] text-indigo-700/80 dark:text-indigo-300/80">
                    {isAr ? 'اضغط لعرض عروض وباقات الوكالة المعتمدة' : 'Open Ad Agency packages & offers'}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white shrink-0">
                <span>{isAr ? 'باقات الوكالة' : 'Agency Offers'}</span>
                <ExternalLink className="w-3 h-3" />
              </span>
            </Link>
          )}

          {canManage && portfolio.length < 12 && (
            <div className="rounded-2xl border border-dashed border-fuchsia-300 bg-fuchsia-50/40 p-3 space-y-2 text-xs dark:border-fuchsia-500/35 dark:bg-fuchsia-950/15">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  maxLength={100}
                  value={sampleTitle}
                  onChange={(e) => setSampleTitle(e.target.value)}
                  placeholder={isAr ? 'عنوان النموذج (مثال: فيديو إعلاني لمطعم)' : 'Sample title (e.g. Brand Reel)'}
                  className="h-8 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
                />
                <Input
                  maxLength={250}
                  value={sampleDesc}
                  onChange={(e) => setSampleDesc(e.target.value)}
                  placeholder={isAr ? 'وصف مختصر للعمل (اختياري)' : 'Brief note (optional)'}
                  className="h-8 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 px-3 py-1.5 text-xs font-bold text-white transition">
                <input
                  type="file"
                  accept="image/*,video/*"
                  className="sr-only"
                  onChange={handleUploadSample}
                />
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'رفع صورة أو فيديو للمعرض' : 'Upload Photo or Video Sample'}</span>
              </label>
            </div>
          )}

          {portfolio.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-white/55">
              {isAr
                ? 'أضف نماذج من أعمالك الإبداعية (صور أو فيديو) ليشاهدها العملاء وتتمكن من طلب اعتماد البيع الرقمي.'
                : 'Upload your work samples (images or videos) to showcase your skills and request Digital Store approval.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {portfolio.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="group relative rounded-2xl border border-slate-200 bg-slate-900 overflow-hidden dark:border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxItem(item)}
                    className="block w-full aspect-[4/3] relative text-start"
                  >
                    {item.media_type === 'video' ? (
                      <video
                        src={item.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img
                        src={item.url}
                        alt={item.title || ''}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-2 text-white">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-bold">
                          {item.title || (isAr ? `عمل #${idx + 1}` : `Work #${idx + 1}`)}
                        </span>
                        {item.media_type === 'video' ? (
                          <Film className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        ) : (
                          <Maximize2 className="w-3 h-3 text-white/80 shrink-0" />
                        )}
                      </div>
                    </div>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      disabled={savingPortfolio}
                      onClick={() => void handleRemoveSample(item.id)}
                      aria-label={isAr ? 'حذف النموذج' : 'Remove sample'}
                      className="absolute top-1.5 end-1.5 rounded-full bg-rose-600/90 p-1 text-white hover:bg-rose-700"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Dual-Channel Digital Seller Approval Request Card (Managers Only When Not Yet Approved) */}
      {canManage && !approved && (
        <section
          data-testid="creator-approval-panel"
          className="rounded-3xl border border-amber-300/75 bg-gradient-to-br from-amber-50/75 via-white to-fuchsia-50/50 p-4 sm:p-5 space-y-3.5 text-xs shadow-xs dark:border-amber-400/30 dark:from-[#17131a] dark:via-[#10131e] dark:to-[#191224]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-amber-500" />
                <span>{isAr ? 'تفعيل المتجر الرقمي وشارة صانع المحتوى المعتمد' : 'Activate Digital Sales & Creator Badge'}</span>
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-white/65">
                {isAr
                  ? 'حمايةً لجودة المنصة، يتاح بيع المنتجات الرقمية بعد عرض نماذج أعمالك واعتمادها من الإدارة أو وكالة إعلان معتمدة.'
                  : 'Digital Product Sales unlocks after submitting portfolio samples for review by Famo Admin or an Ad Agency.'}
              </p>
            </div>

            {status === 'pending' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                <Clock className="w-3.5 h-3.5" />
                {isAr ? 'طلبك قيد المراجعة' : 'Pending Review'}
              </span>
            )}
            {status === 'rejected' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/40 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                <XCircle className="w-3.5 h-3.5" />
                {isAr ? 'تم رفض الطلب — حدّث معرضك وأعد الإرسال' : 'Declined — Update & Resubmit'}
              </span>
            )}
          </div>

          {page?.digital_seller_note && status === 'rejected' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
              <strong>{isAr ? 'ملاحظة المراجع:' : 'Reviewer Note:'}</strong> {page.digital_seller_note}
            </div>
          )}

          {status === 'pending' ? (
            <div className="rounded-2xl border border-amber-200 bg-white/80 p-3 text-slate-700 dark:border-white/10 dark:bg-black/25 dark:text-white/80">
              {page?.digital_seller_channel === 'ad_agency'
                ? isAr
                  ? `تم إرسال طلب اعتماد وتفعيل المتجر الرقمي إلى وكالة الإعلان${affiliatedAgency?.name ? ` (${affiliatedAgency.name})` : ''}. فور موافقة الوكالة سيتم تفعيل المتجر الرقمي تلقائياً.`
                  : `Your Digital Store approval request has been sent to the Ad Agency${affiliatedAgency?.name ? ` (${affiliatedAgency.name})` : ''}. Your store will activate once approved.`
                : isAr
                  ? 'تم إرسال طلب الاعتماد إلى إدارة فامو بنجاح، وسيتم إشعارك فور الموافقة.'
                  : 'Your approval request is with Famo Administration. You will be notified once reviewed.'}
            </div>
          ) : (
            <form onSubmit={handleSubmitApproval} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('admin')}
                  className={`rounded-2xl border p-3 text-start transition ${
                    channel === 'admin'
                      ? 'border-amber-500 bg-amber-50/90 text-slate-900 dark:border-amber-400 dark:bg-amber-500/15 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/70'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                    <span>{isAr ? 'صانع مستقل — اعتماد الإدارة' : 'Independent — Famo Admin'}</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-1">
                    {isAr
                      ? 'اعمل بشكل مستقل مباشرة مع إدارة فامو بعد مراجعة معرض أعمالك.'
                      : 'Operate independently directly after Famo Administration reviews your portfolio.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setChannel('ad_agency')}
                  className={`rounded-2xl border p-3 text-start transition ${
                    channel === 'ad_agency'
                      ? 'border-indigo-500 bg-indigo-50/90 text-slate-900 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-white/70'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <Briefcase className="w-4 h-4 text-indigo-500" />
                    <span>{isAr ? 'اعتماد المتجر الرقمي عبر وكالة إعلان' : 'Approve Digital Store via Ad Agency'}</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-1">
                    {isAr
                      ? 'تفعيل فوري عند اعتماد الوكالة لمعرضك + ربط شارة باقات الوكالة + إمكانية البيع للوكالة وعملائها.'
                      : 'Agency approval activates Digital Store + adds clickable Agency Badge + direct agency client deals.'}
                  </p>
                </button>
              </div>

              {channel === 'ad_agency' && (
                <div className="rounded-2xl border border-indigo-200 bg-white p-3 space-y-2 dark:border-indigo-500/30 dark:bg-[#141724]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                    <Input
                      value={agencySearch}
                      onChange={(e) => setAgencySearch(e.target.value)}
                      placeholder={isAr ? 'ابحث باسم وكالة الإعلان أو الكود...' : 'Search ad agency name or code...'}
                      className="ps-8 h-8 text-xs bg-slate-50 border-slate-200 dark:bg-white/5 dark:border-white/15"
                    />
                  </div>
                  {loadingAgencies ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 py-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                      <span>{isAr ? 'جارٍ تحميل وكالات الإعلان...' : 'Loading ad agencies...'}</span>
                    </div>
                  ) : agencies.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-white/60">
                      {isAr
                        ? 'لا توجد وكالات إعلان مفعّلة مطابقة حالياً — يمكنك التقديم مباشرة إلى إدارة فامو.'
                        : 'No matching advertising agencies found — you can submit directly to Famo Admin.'}
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
                      {agencies.map((ag) => {
                        const selected = selectedAgencyId === ag.id;
                        return (
                          <button
                            key={ag.id}
                            type="button"
                            onClick={() => setSelectedAgencyId(ag.id)}
                            className={`w-full p-2 flex items-center justify-between gap-2 text-start transition ${
                              selected ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-slate-50 dark:hover:bg-white/5'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="h-7 w-7 rounded-lg bg-indigo-100 overflow-hidden flex items-center justify-center shrink-0">
                                {ag.logo_url ? (
                                  <img src={ag.logo_url} alt="" className="h-full w-full object-cover" />
                                ) : (
                                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold truncate flex items-center gap-1.5">
                                  <span>{ag.name}</span>
                                  {myAgencyIds.has(ag.id) && (
                                    <span className="inline-flex rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[9px] font-bold shrink-0">
                                      {isAr ? 'عضو بالفعل' : 'Member'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">
                                  #{ag.agency_code} {ag.tagline ? `· ${ag.tagline}` : ''}
                                </div>
                              </div>
                            </div>
                            {selected && <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <Input
                value={requestNote}
                maxLength={400}
                onChange={(e) => setRequestNote(e.target.value)}
                placeholder={isAr ? 'ملاحظة أو نبذة عن تخصصك للجهة المراجعة (اختياري)...' : 'Note about your creative work (optional)...'}
                className="h-9 text-xs bg-white border-slate-200 dark:bg-white/5 dark:border-white/15"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-white/60">
                  {isAr
                    ? `النماذج المرفوعة في معرضك: ${portfolio.length} / 1+ مطلوب`
                    : `Portfolio samples uploaded: ${portfolio.length} (min 1 required)`}
                </span>
                <Button
                  type="submit"
                  data-testid="submit-digital-approval-btn"
                  disabled={submittingRequest || portfolio.length === 0 || (channel === 'ad_agency' && !selectedAgencyId)}
                  className="bg-gradient-to-r from-amber-500 to-fuchsia-600 text-white font-extrabold text-xs"
                >
                  {submittingRequest ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                  ) : (
                    <Send className="w-3.5 h-3.5 me-1.5" />
                  )}
                  <span>
                    {channel === 'ad_agency'
                      ? isAlreadyMemberOfSelected
                        ? isAr
                          ? 'إرسال طلب اعتماد تفعيل المتجر الرقمي'
                          : 'Request Digital Store Activation'
                        : isAr
                        ? 'إرسال طلب اعتماد المتجر الرقمي للوكالة'
                        : 'Send Store Approval Request to Agency'
                      : isAr
                      ? 'إرسال طلب اعتماد للإدارة'
                      : 'Submit to Famo Admin'}
                  </span>
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Lightbox Modal for Portfolio Samples */}
      <Dialog open={Boolean(lightboxItem)} onOpenChange={(v) => !v && setLightboxItem(null)}>
        <DialogContent className="max-w-2xl w-[95vw] border border-slate-200 bg-white text-slate-900 p-4 dark:border-white/15 dark:bg-[#0f111a] dark:text-white">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold truncate">
              {lightboxItem?.title || (isAr ? 'نموذج من معرض الأعمال' : 'Portfolio Sample')}
            </DialogTitle>
          </DialogHeader>
          {lightboxItem && (
            <div className="space-y-2.5">
              {lightboxItem.media_type === 'video' ? (
                <video
                  src={lightboxItem.url}
                  controls
                  autoPlay
                  playsInline
                  className="w-full max-h-[70dvh] rounded-xl bg-black"
                />
              ) : (
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.title || ''}
                  className="w-full max-h-[70dvh] object-contain rounded-xl bg-slate-950"
                />
              )}
              {lightboxItem.description && (
                <p className="text-xs text-slate-600 dark:text-white/75">{lightboxItem.description}</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

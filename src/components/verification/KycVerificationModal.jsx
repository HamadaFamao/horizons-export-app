import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Coins,
  FileCheck2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { supabase } from '@/lib/supabaseClient';
import {
  DOCUMENT_TYPES,
  getMyKycAndFamilyRequests,
  getPhase6Config,
  renewVerificationSubscription,
  submitKycVerificationRequest,
  uploadKycPrivateFile,
} from '@/lib/phase6Service';
import CountrySelect from '@/components/CountrySelect';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';

const PLAN_SPECS = [
  { id: '1m', months: 1, defaultDiscount: 0, labelAr: 'شهر واحد', labelEn: '1 Month' },
  { id: '1y', months: 12, defaultDiscount: 25, popular: true, labelAr: 'سنة واحدة', labelEn: '1 Year' },
  { id: '2y', months: 24, defaultDiscount: 35, labelAr: 'سنتان', labelEn: '2 Years' },
  { id: '3y', months: 36, defaultDiscount: 45, bestValue: true, labelAr: '3 سنوات', labelEn: '3 Years' },
];

export default function KycVerificationModal({
  open,
  onClose,
  targetType = 'user',
  businessPage = null,
  onSubmitted,
}) {
  const { user, refreshUserProfile } = useAuth();
  const { balance, fetchWalletData } = useCoins();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [step, setStep] = useState(1);
  const [selectedPlanId, setSelectedPlanId] = useState('1y');
  const [config, setConfig] = useState(null);
  const [existingReqs, setExistingReqs] = useState([]);
  const [userVerifInfo, setUserVerifInfo] = useState(null);
  const [liveCoins, setLiveCoins] = useState(balance || 0);
  const [forceNewKyc, setForceNewKyc] = useState(false);

  const [fullLegalName, setFullLegalName] = useState('');
  const [documentType, setDocumentType] = useState('national_id');
  const [documentCountry, setDocumentCountry] = useState('SA');

  const [docFrontFile, setDocFrontFile] = useState(null);
  const [docFrontPreview, setDocFrontPreview] = useState('');
  const [docBackFile, setDocBackFile] = useState(null);

  // Strict live camera state for selfie holding ID (zero file upload permitted)
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [selfieBlob, setSelfieBlob] = useState(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState('');
  const [captureMeta, setCaptureMeta] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let active = true;
    setStep(1);
    setForceNewKyc(false);
    setSelectedPlanId('1y');
    setCameraError('');
    setLiveCoins(balance || 0);

    Promise.all([
      getPhase6Config().catch(() => null),
      getMyKycAndFamilyRequests().catch(() => ({ kyc_requests: [] })),
      user?.id
        ? supabase.from('wallets').select('coins').eq('user_id', user.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]).then(([cfg, reqs, wal]) => {
      if (!active) return;
      if (cfg) setConfig(cfg);
      setExistingReqs(Array.isArray(reqs?.kyc_requests) ? reqs.kyc_requests : []);
      setUserVerifInfo(reqs?.user_verification || null);
      if (wal?.data?.coins != null) setLiveCoins(Number(wal.data.coins));
    });

    return () => {
      active = false;
      stopCamera();
    };
  }, [open, user?.id, balance, stopCamera]);

  useEffect(() => {
    return () => {
      if (docFrontPreview) URL.revokeObjectURL(docFrontPreview);
      if (selfiePreviewUrl) URL.revokeObjectURL(selfiePreviewUrl);
      stopCamera();
    };
  }, [docFrontPreview, selfiePreviewUrl, stopCamera]);

  const startLiveCamera = async () => {
    setCameraError('');
    stopCamera();
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError(
        isAr
          ? 'المتصفح أو الجهاز لا يدعم فتح الكاميرا المباشرة. يرجى استخدام متصفح حديث مع صلاحية الكاميرا.'
          : 'This browser does not support live camera capture.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      console.warn('[KYC Camera] Permission/device error:', err);
      setCameraError(
        isAr
          ? 'تعذر تشغيل كاميرا فامو المباشرة. يرجى السماح بصلاحية الكاميرا والمحاولة مرة أخرى.'
          : 'Could not start Famo live camera. Please grant camera permission and retry.'
      );
    }
  };

  const captureSelfieFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (selfiePreviewUrl) URL.revokeObjectURL(selfiePreviewUrl);
        setSelfieBlob(blob);
        setSelfiePreviewUrl(URL.createObjectURL(blob));
        setCaptureMeta({
          captured_via: 'famo_live_camera',
          facing_mode: 'user',
          width: canvas.width,
          height: canvas.height,
          captured_at: new Date().toISOString(),
        });
        stopCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const plans = useMemo(() => {
    const kycPlans = config?.kyc_plans || {};
    const discounts = kycPlans.discounts_pct || {};
    const monthlyBase =
      targetType === 'business_page'
        ? Number(kycPlans.business_monthly_coins ?? 1500)
        : Number(kycPlans.personal_monthly_coins ?? 500);

    return PLAN_SPECS.map((spec) => {
      const discountPct = Math.max(
        0,
        Math.min(90, Number(discounts[spec.id] ?? spec.defaultDiscount))
      );
      const fullPriceCoins = monthlyBase * spec.months;
      const feeCoins = Math.max(0, Math.round((fullPriceCoins * (100 - discountPct)) / 100));
      const effectiveMonthly = Math.round(feeCoins / spec.months);
      return {
        ...spec,
        discountPct,
        fullPriceCoins,
        feeCoins,
        effectiveMonthly,
      };
    });
  }, [config, targetType]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[1] || plans[0],
    [plans, selectedPlanId]
  );

  const requiredFee = activePlan?.feeCoins ?? (targetType === 'business_page' ? 13500 : 4500);

  const matchingReqs = useMemo(() => {
    return existingReqs.filter((r) =>
      targetType === 'business_page'
        ? r.target_type === 'business_page' && r.business_page_id === businessPage?.id
        : r.target_type === 'user'
    );
  }, [existingReqs, targetType, businessPage?.id]);

  const pendingReq = matchingReqs.find((r) => r.status === 'pending');
  const latestRejectedReq = matchingReqs.find((r) => r.status === 'rejected');
  const hasApprovedReq = matchingReqs.some((r) => r.status === 'approved');

  const isPermanentBadge =
    targetType === 'business_page'
      ? Boolean(businessPage?.is_verified && !businessPage?.verified_until)
      : Boolean(userVerifInfo?.is_permanent ?? (user?.verified && !user?.verified_until));

  const currentVerifiedUntil =
    targetType === 'business_page' ? businessPage?.verified_until : userVerifInfo?.verified_until || user?.verified_until;

  const isCurrentlyActive =
    targetType === 'business_page'
      ? Boolean(businessPage?.is_verified)
      : Boolean(userVerifInfo?.verified ?? user?.verified);

  const canRenewInstantly =
    !forceNewKyc &&
    !isPermanentBadge &&
    (targetType === 'business_page'
      ? Boolean(businessPage?.can_renew_verification || businessPage?.is_verified || businessPage?.verified_until || hasApprovedReq)
      : Boolean(userVerifInfo?.can_renew_without_kyc || user?.verified || user?.verified_until || hasApprovedReq));

  const scrollOnFocus = (e) => {
    try {
      e.target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      /* ignore */
    }
  };

  const handleFrontChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (docFrontPreview) URL.revokeObjectURL(docFrontPreview);
    setDocFrontFile(file);
    setDocFrontPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : '');
  };

  const handleInstantRenew = async () => {
    if (!user?.id) return;
    if (liveCoins < requiredFee) {
      toast({
        title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient Coins',
        description: isAr
          ? `المطلوب ${requiredFee.toLocaleString()} عملة (رصيدك ${liveCoins.toLocaleString()})`
          : `Required ${requiredFee.toLocaleString()} Coins (balance ${liveCoins.toLocaleString()})`,
        variant: 'destructive',
      });
      return;
    }
    setSubmitting(true);
    try {
      const res = await renewVerificationSubscription({
        targetType,
        businessPageId: targetType === 'business_page' ? businessPage?.id : null,
        planId: selectedPlanId,
      });
      const untilLabel = res?.verified_until ? new Date(res.verified_until).toLocaleDateString() : '';
      toast({
        title: isAr ? 'تم تجديد شارة التوثيق بنجاح' : 'Verification Subscription Extended',
        description: isAr
          ? `الشارة نشطة الآن لمدة ${res?.duration_months || activePlan.months} شهر${untilLabel ? ` (حتى ${untilLabel})` : ''}.`
          : `Official badge active for ${res?.duration_months || activePlan.months} months${untilLabel ? ` (until ${untilLabel})` : ''}.`,
      });
      await Promise.all([fetchWalletData?.(), refreshUserProfile?.(user.id)]);
      onSubmitted?.(res);
      onClose?.();
    } catch (err) {
      if (err?.code === 'initial_kyc_required') {
        setForceNewKyc(true);
        toast({
          title: isAr ? 'يلزم إتمام التوثيق بالهوية أولاً' : 'Initial KYC Verification Required',
          description: isAr
            ? 'يرجى رفع الوثيقة والتقاط صورة الكاميرا المباشرة.'
            : 'Please complete the initial ID + live camera check.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: isAr ? 'تعذر تجديد الاشتراك' : 'Renewal Failed',
          description: err?.message || 'Verification renewal failed',
          variant: 'destructive',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!user?.id) return;
    if (fullLegalName.trim().length < 2) {
      toast({
        title: isAr ? 'الاسم القانوني مطلوب' : 'Legal name required',
        variant: 'destructive',
      });
      setStep(1);
      return;
    }
    if (!docFrontFile) {
      toast({
        title: isAr ? 'يرجى رفع صورة الوثيقة الرسمية' : 'Please upload official ID front image',
        variant: 'destructive',
      });
      setStep(1);
      return;
    }
    if (!selfieBlob || captureMeta?.captured_via !== 'famo_live_camera') {
      toast({
        title: isAr ? 'يلزم التقاط صورة السيلفي مع الهوية عبر كاميرا فامو' : 'Live camera selfie with ID is required',
        variant: 'destructive',
      });
      setStep(2);
      return;
    }
    if (liveCoins < requiredFee) {
      toast({
        title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient Coins',
        description: isAr
          ? `المطلوب ${requiredFee.toLocaleString()} عملة (رصيدك ${liveCoins.toLocaleString()})`
          : `Required ${requiredFee.toLocaleString()} Coins (balance ${liveCoins.toLocaleString()})`,
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const frontRes = await uploadKycPrivateFile(user.id, docFrontFile, 'doc-front');
      const backRes = docBackFile
        ? await uploadKycPrivateFile(user.id, docBackFile, 'doc-back')
        : null;
      const selfieRes = await uploadKycPrivateFile(user.id, selfieBlob, 'live-selfie');

      const res = await submitKycVerificationRequest({
        target_type: targetType,
        business_page_id: targetType === 'business_page' ? businessPage?.id : null,
        plan_id: selectedPlanId,
        full_legal_name: fullLegalName.trim(),
        document_type: documentType,
        document_country: documentCountry,
        document_front_path: frontRes.path,
        document_back_path: backRes?.path || null,
        live_selfie_with_id_path: selfieRes.path,
        capture_metadata: captureMeta,
      });

      toast({
        title: isAr ? 'تم إرسال طلب التوثيق بنجاح' : 'Verification Request Submitted',
        description: isAr
          ? `تم حجز ${(res.fee_coins || requiredFee).toLocaleString()} عملة لباقة ${isAr ? activePlan.labelAr : activePlan.labelEn}، وتُسترد 100% تلقائياً في حال الرفض.`
          : `${(res.fee_coins || requiredFee).toLocaleString()} Coins held in escrow for the ${activePlan.labelEn} plan and auto-refunded 100% if rejected.`,
      });
      await Promise.all([fetchWalletData?.(), refreshUserProfile?.(user.id)]);
      onSubmitted?.(res);
      onClose?.();
    } catch (err) {
      const msg =
        err?.code === 'insufficient_coins'
          ? isAr
            ? `الرصيد غير كافٍ: تحتاج ${err.requiredCoins || requiredFee} عملة`
            : `Insufficient coins: need ${err.requiredCoins || requiredFee}`
          : err?.code === 'live_camera_capture_required'
          ? isAr
            ? 'يجب التقاط السيلفي عبر كاميرا فامو المباشرة'
            : 'Must capture selfie via live camera'
          : err?.message || 'Verification submit failed';
      toast({ title: isAr ? 'تعذر إرسال الطلب' : 'Submission Failed', description: msg, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const renderPlanSelector = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-white/90">
          {isAr ? 'اختر مدة اشتراك التوثيق (وفر حتى 45%)' : 'Choose Verification Plan (Save up to 45%)'}
        </span>
        <span className="text-[11px] text-white/60">
          {isAr ? 'رصيدك:' : 'Balance:'}{' '}
          <strong className={liveCoins >= requiredFee ? 'text-emerald-300' : 'text-rose-300'}>
            {liveCoins.toLocaleString()}
          </strong>
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {plans.map((plan) => {
          const active = selectedPlanId === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlanId(plan.id)}
              className={`relative rounded-2xl border p-2.5 text-start transition flex flex-col justify-between gap-1 ${
                active
                  ? 'border-sky-400 bg-sky-500/20 shadow-md shadow-sky-900/30'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-white">
                  {isAr ? plan.labelAr : plan.labelEn}
                </span>
                {plan.discountPct > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                      plan.bestValue
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
                        : 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                    }`}
                  >
                    -{plan.discountPct}%
                  </span>
                )}
              </div>
              <div className="space-y-0.5 pt-1">
                <div className="text-sm font-extrabold text-amber-300 flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5 shrink-0" />
                  {plan.feeCoins.toLocaleString()}
                </div>
                {plan.discountPct > 0 ? (
                  <div className="text-[10px] text-white/55">
                    <span className="line-through me-1">{plan.fullPriceCoins.toLocaleString()}</span>
                    <span>
                      ({plan.effectiveMonthly.toLocaleString()}/{isAr ? 'ش' : 'mo'})
                    </span>
                  </div>
                ) : (
                  <div className="text-[10px] text-white/50">
                    {isAr ? 'اشتراك شهري' : 'Standard monthly'}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { stopCamera(); onClose?.(); } }}>
      <DialogContent
        dir={isAr ? 'rtl' : 'ltr'}
        className="max-w-lg w-[95vw] max-h-[90dvh] overflow-y-auto bg-[#0f111a] border border-white/15 text-white p-4 sm:p-6 space-y-3"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-white">
            <BadgeCheck className="w-5 h-5 text-sky-400" />
            {targetType === 'business_page'
              ? isAr
                ? `توثيق صفحة الأعمال: ${businessPage?.name || ''}`
                : `Verify Business Page: ${businessPage?.name || ''}`
              : isAr
              ? 'الاشتراك في شارة التوثيق الرسمية'
              : 'Official Verification Subscription'}
          </DialogTitle>
          <DialogDescription className="text-xs text-white/65">
            {isAr
              ? 'العلامة التجارية تحدد النشاط مجاناً، أما شارة التوثيق الرسمية فهي اشتراك شهري أو سنوي يمنحك المصداقية الكاملة مع خصم تصاعدي للمدد الأطول.'
              : 'Earn official verification via live-camera ID verification with monthly or discounted multi-year subscription plans.'}
          </DialogDescription>
        </DialogHeader>

        {isPermanentBadge ? (
          <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 p-5 text-center space-y-2">
            <BadgeCheck className="w-10 h-10 text-sky-400 mx-auto" />
            <h4 className="font-bold text-white">
              {isAr ? 'التوثيق الرسمي الدائم مفعّل' : 'Permanent Official Verification Active'}
            </h4>
            <p className="text-xs text-white/75">
              {isAr
                ? 'شارة التوثيق الرسمية مفعّلة بشكل دائم على هذا الحساب ولا تتطلب تجديداً.'
                : 'Your official verification badge is permanently active and requires no renewal.'}
            </p>
          </div>
        ) : canRenewInstantly ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-bold text-sky-200">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sky-300" />
                  {isCurrentlyActive
                    ? isAr ? 'التوثيق الرسمي نشط — يمكنك التمديد الفوري' : 'Verification Active — Extend Duration'
                    : isAr ? 'انتهت صلاحية الاشتراك — تجديد فوري بضغطة واحدة' : 'Subscription Expired — 1-Click Renewal'}
                </span>
              </div>
              {currentVerifiedUntil && (
                <p className="text-[11px] text-white/80">
                  {isCurrentlyActive
                    ? isAr ? 'ساري حالياً حتى:' : 'Active until:'
                    : isAr ? 'انتهى بتاريخ:' : 'Expired on:'}{' '}
                  <strong className="text-white">{new Date(currentVerifiedUntil).toLocaleDateString()}</strong>
                  {isCurrentlyActive && (
                    <span className="text-emerald-300 ms-1.5">
                      {isAr ? '(تُضاف المدة الجديدة على المتبقي)' : '(new months stack onto remaining time)'}
                    </span>
                  )}
                </p>
              )}
            </div>

            {renderPlanSelector()}

            <Button
              type="button"
              disabled={submitting || liveCoins < requiredFee}
              onClick={handleInstantRenew}
              className="w-full bg-gradient-to-r from-sky-500 to-indigo-500 hover:opacity-95 text-white font-bold"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin me-2" />
                  {isAr ? 'جاري تفعيل التمديد...' : 'Processing Extension...'}
                </>
              ) : liveCoins < requiredFee ? (
                isAr
                  ? `الرصيد غير كافٍ (${liveCoins.toLocaleString()} / ${requiredFee.toLocaleString()} عملة)`
                  : `Insufficient Coins (${liveCoins}/${requiredFee})`
              ) : isAr ? (
                `تفعيل التمديد الفوري (${activePlan.labelAr}) مقابل ${requiredFee.toLocaleString()} عملة`
              ) : (
                `Activate Instant Renewal (${activePlan.labelEn}) for ${requiredFee.toLocaleString()} Coins`
              )}
            </Button>

            {pendingReq && (
              <p className="text-[11px] text-amber-200 text-center">
                {isAr ? 'يوجد أيضاً طلب مراجعة وثائق قيد الانتظار.' : 'A KYC document request is also pending review.'}
              </p>
            )}
          </div>
        ) : pendingReq ? (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-2 text-center">
            <FileCheck2 className="w-8 h-8 text-amber-300 mx-auto" />
            <h4 className="font-bold text-amber-100">
              {isAr ? 'طلب التوثيق قيد المراجعة حالياً' : 'Verification Request Pending Review'}
            </h4>
            <p className="text-xs text-white/75">
              {isAr
                ? `تم استلام وثائقك وصورة الكاميرا وحجز ${Number(pendingReq.fee_coins || 0).toLocaleString()} عملة بنجاح. سيتم إشعارك فور انتهاء المراجعة.`
                : `Your documents and live-camera selfie (${Number(pendingReq.fee_coins || 0).toLocaleString()} Coins escrowed) are queued for admin review.`}
            </p>
          </div>
        ) : (
          <>
            {renderPlanSelector()}

            <div className="rounded-2xl border border-sky-400/20 bg-sky-500/10 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between font-semibold text-sky-200">
                <span className="flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-300" />
                  {isAr ? 'إجمالي الاشتراك المحجوز مؤقتاً' : 'Selected Plan Escrow'}
                </span>
                <span className="text-amber-300 font-bold">
                  {requiredFee.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                </span>
              </div>
              <p className="text-[11px] text-white/75 leading-relaxed">
                {isAr
                  ? 'تُحجز العملات أثناء مراجعة فريق الإدارة وتُسترد 100% تلقائياً إلى محفظتك فوراً إذا رُفض الطلب.'
                  : 'Coins are held safely during admin review and refunded 100% automatically if rejected.'}
              </p>
            </div>

            {latestRejectedReq && (
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-100 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    {isAr ? 'تم رفض الطلب السابق واسترداد العملات كاملة' : 'Previous request rejected (Coins refunded 100%)'}
                  </div>
                  {latestRejectedReq.admin_note && (
                    <div className="text-rose-200/80 mt-0.5">{latestRejectedReq.admin_note}</div>
                  )}
                </div>
              </div>
            )}

            {/* Step Tabs */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-medium">
              {[
                { id: 1, label: isAr ? '1. بيانات والوثيقة' : '1. ID Document' },
                { id: 2, label: isAr ? '2. كاميرا فامو المباشرة' : '2. Live Selfie' },
                { id: 3, label: isAr ? '3. مراجعة وإرسال' : '3. Review & Pay' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id === 2) setStep(2);
                    else if (s.id === 1) { stopCamera(); setStep(1); }
                    else if (docFrontFile && selfieBlob) { stopCamera(); setStep(3); }
                  }}
                  className={`rounded-xl py-2 px-2 border text-center transition ${
                    step === s.id
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-white/60'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-white/80 block mb-1">
                    {isAr ? 'الاسم القانوني المطابق للوثيقة' : 'Full Legal Name on Document'}
                  </label>
                  <Input
                    value={fullLegalName}
                    onChange={(e) => setFullLegalName(e.target.value)}
                    onFocus={scrollOnFocus}
                    placeholder={isAr ? 'مثال: أحمد محمد عبد الله' : 'Full legal name'}
                    className="bg-white/5 border-white/15 text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-white/80 block mb-1">
                      {isAr ? 'نوع الوثيقة' : 'Document Type'}
                    </label>
                    <select
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
                      className="w-full h-10 rounded-md border border-white/15 bg-[#171a26] px-3 text-xs text-white"
                    >
                      {DOCUMENT_TYPES.map((dt) => (
                        <option key={dt.id} value={dt.id}>
                          {isAr ? dt.labelAr : dt.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <CountrySelect
                      dark
                      label={isAr ? 'دولة الإصدار' : 'Issuing Country'}
                      value={documentCountry}
                      onChange={(c) => setDocumentCountry(c || 'SA')}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="cursor-pointer rounded-xl border border-dashed border-sky-400/40 bg-white/[0.03] p-3 text-center hover:bg-white/[0.06] transition block">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={handleFrontChange}
                    />
                    <Upload className="w-5 h-5 text-sky-300 mx-auto mb-1" />
                    <div className="text-xs font-semibold text-white">
                      {isAr ? 'الوجه الأمامي للوثيقة *' : 'Document Front *'}
                    </div>
                    <div className="text-[11px] text-white/60 truncate mt-0.5">
                      {docFrontFile ? docFrontFile.name : isAr ? 'اضغط لاختيار صورة أو PDF' : 'Select image or PDF'}
                    </div>
                  </label>

                  <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-3 text-center hover:bg-white/[0.06] transition block">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => setDocBackFile(e.target.files?.[0] || null)}
                    />
                    <Upload className="w-5 h-5 text-white/60 mx-auto mb-1" />
                    <div className="text-xs font-semibold text-white/90">
                      {isAr ? 'الوجه الخلفي (اختياري)' : 'Back Side (Optional)'}
                    </div>
                    <div className="text-[11px] text-white/60 truncate mt-0.5">
                      {docBackFile ? docBackFile.name : isAr ? 'للهوية ذات الوجهين' : 'If applicable'}
                    </div>
                  </label>
                </div>

                {docFrontPreview && (
                  <img
                    src={docFrontPreview}
                    alt="Document front preview"
                    className="w-full max-h-36 object-contain rounded-xl border border-white/10 bg-black/40"
                  />
                )}

                <Button
                  type="button"
                  disabled={!docFrontFile || fullLegalName.trim().length < 2}
                  onClick={() => {
                    setStep(2);
                    startLiveCamera();
                  }}
                  className="w-full bg-sky-500 hover:bg-sky-600 text-white"
                >
                  {isAr ? 'التالي: التقاط صورة بكاميرا فامو' : 'Next: Live Camera Selfie with ID'}
                </Button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-2.5 text-xs text-emerald-100 flex items-start gap-2">
                  <Camera className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'يلزم التقاط صورة مباشرة عبر كاميرا فامو يظهر فيها وجهك بوضوح وأنت تحمل نفس وثيقة الهوية المرفوعة (لا يُسمح برفع صورة جاهزة من المعرض).'
                      : 'Capture a live photo via Famo camera clearly showing your face holding your submitted ID. Gallery upload is disabled.'}
                  </span>
                </div>

                {selfiePreviewUrl ? (
                  <div className="space-y-2">
                    <img
                      src={selfiePreviewUrl}
                      alt="Captured live selfie with ID"
                      className="w-full aspect-video object-cover rounded-2xl border-2 border-emerald-400/60 bg-black"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSelfieBlob(null);
                          setSelfiePreviewUrl('');
                          setCaptureMeta(null);
                          startLiveCamera();
                        }}
                        className="flex-1 border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                      >
                        <RefreshCw className="w-4 h-4 me-1.5" />
                        {isAr ? 'إعادة الالتقاط' : 'Retake'}
                      </Button>
                      <Button
                        type="button"
                        onClick={() => setStep(3)}
                        className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white"
                      >
                        <CheckCircle2 className="w-4 h-4 me-1.5" />
                        {isAr ? 'اعتماد الصورة' : 'Use Photo'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative rounded-2xl overflow-hidden bg-black border border-white/15 aspect-video flex items-center justify-center">
                      {cameraActive ? (
                        <>
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-full object-cover scale-x-[-1]"
                          />
                          <div className="pointer-events-none absolute inset-3 rounded-xl border-2 border-dashed border-sky-400/60 flex items-end justify-center pb-2">
                            <span className="rounded-full bg-black/70 px-3 py-1 text-[10px] text-white">
                              {isAr ? 'أظهر وجهك + البطاقة داخل الإطار' : 'Keep face + ID inside frame'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="p-4 text-center space-y-2">
                          <Camera className="w-10 h-10 text-white/40 mx-auto" />
                          {cameraError ? (
                            <p className="text-xs text-rose-300">{cameraError}</p>
                          ) : (
                            <p className="text-xs text-white/65">
                              {isAr ? 'اضغط لتشغيل كاميرا فامو المباشرة' : 'Click to activate live camera'}
                            </p>
                          )}
                          <Button
                            type="button"
                            onClick={startLiveCamera}
                            className="bg-sky-500 hover:bg-sky-600 text-white"
                          >
                            <Camera className="w-4 h-4 me-1.5" />
                            {isAr ? 'فتح كاميرا فامو' : 'Open Famo Camera'}
                          </Button>
                        </div>
                      )}
                    </div>

                    {cameraActive && (
                      <Button
                        type="button"
                        onClick={captureSelfieFrame}
                        className="w-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white font-bold"
                      >
                        <Camera className="w-4 h-4 me-2" />
                        {isAr ? 'التقاط الصورة المباشرة الآن' : 'Capture Live Selfie Now'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-white/60">{isAr ? 'الاسم القانوني:' : 'Legal Name:'}</span>
                    <span className="font-semibold text-white">{fullLegalName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/60">{isAr ? 'الباقة المختارة:' : 'Selected Plan:'}</span>
                    <span className="font-semibold text-sky-300">
                      {isAr ? activePlan.labelAr : activePlan.labelEn}
                      {activePlan.discountPct > 0 ? ` (-${activePlan.discountPct}%)` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/60">{isAr ? 'نوع الوثيقة:' : 'Document:'}</span>
                    <span>
                      {DOCUMENT_TYPES.find((d) => d.id === documentType)?.[isAr ? 'labelAr' : 'labelEn']} ({documentCountry})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/60">{isAr ? 'صورة الكاميرا المباشرة:' : 'Live Selfie:'}</span>
                    <span className="text-emerald-300 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {isAr ? 'تم الالتقاط بكاميرا فامو' : 'Captured via Famo Camera'}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2">
                    <span className="text-white/60">{isAr ? 'المبلغ المحجوز مؤقتاً:' : 'Escrow Fee:'}</span>
                    <span className="text-amber-300 font-bold">
                      {requiredFee.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  disabled={submitting || liveCoins < requiredFee}
                  onClick={handleSubmit}
                  className="w-full bg-gradient-to-r from-sky-500 to-indigo-500 hover:opacity-95 text-white font-bold"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                      {isAr ? 'جاري رفع الوثائق وتأكيد الطلب...' : 'Uploading & Submitting...'}
                    </>
                  ) : liveCoins < requiredFee ? (
                    isAr
                      ? `الرصيد غير كافٍ (${liveCoins.toLocaleString()} / ${requiredFee.toLocaleString()} عملة)`
                      : `Insufficient Coins (${liveCoins}/${requiredFee})`
                  ) : isAr ? (
                    `إرسال طلب التوثيق وحجز ${requiredFee.toLocaleString()} عملة`
                  ) : (
                    `Submit & Escrow ${requiredFee.toLocaleString()} Coins`
                  )}
                </Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

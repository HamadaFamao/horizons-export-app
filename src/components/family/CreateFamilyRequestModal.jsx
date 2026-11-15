import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Building2, Camera, Coins, Loader2, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { supabase } from '@/lib/supabaseClient';
import { getAllCountries } from '@/lib/countries';
import {
  getMyKycAndFamilyRequests,
  getPhase6Config,
  submitFamilyCreationRequest,
  uploadBusinessAsset,
} from '@/lib/phase6Service';
import KycVerificationModal from '@/components/verification/KycVerificationModal';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';

export default function CreateFamilyRequestModal({ open, onClose, isVerified = false, onSubmitted }) {
  const { user, refreshUserProfile } = useAuth();
  const { balance, fetchWalletData } = useCoins();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'ar').startsWith('ar');

  const [config, setConfig] = useState(null);
  const [countries, setCountries] = useState([]);
  const [countryFilter, setCountryFilter] = useState('');
  const [existingReqs, setExistingReqs] = useState([]);
  const [liveCoins, setLiveCoins] = useState(balance || 0);
  const [verifiedNow, setVerifiedNow] = useState(Boolean(isVerified));
  const [kycOpen, setKycOpen] = useState(false);

  const [proposedName, setProposedName] = useState('');
  const [description, setDescription] = useState('');
  const [countryCode, setCountryCode] = useState('SA');
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setVerifiedNow(Boolean(isVerified));
  }, [isVerified]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLiveCoins(balance || 0);
    Promise.all([
      getPhase6Config().catch(() => null),
      getAllCountries().catch(() => []),
      getMyKycAndFamilyRequests().catch(() => ({ family_requests: [] })),
      user?.id ? supabase.from('wallets').select('coins').eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
      user?.id ? supabase.from('profiles').select('verified').eq('id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    ]).then(([cfg, cts, reqs, wal, prof]) => {
      if (!active) return;
      if (cfg) setConfig(cfg);
      if (Array.isArray(cts)) setCountries(cts);
      setExistingReqs(Array.isArray(reqs?.family_requests) ? reqs.family_requests : []);
      if (wal?.data?.coins != null) setLiveCoins(Number(wal.data.coins));
      if (prof?.data?.verified != null) setVerifiedNow(Boolean(prof.data.verified));
    });
    return () => {
      active = false;
    };
  }, [open, user?.id, balance]);

  const feeCoins = Number(config?.kyc_fees?.family_creation_coins ?? 5000);
  const pendingReq = existingReqs.find((r) => r.status === 'pending');

  const filteredCountries = useMemo(() => {
    const q = countryFilter.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.nameAr.toLowerCase().includes(q) || c.code.toLowerCase().startsWith(q)
    );
  }, [countries, countryFilter]);

  const scrollOnFocus = (e) => {
    try {
      e.target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      /* ignore */
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    setUploadingLogo(true);
    try {
      const res = await uploadBusinessAsset(user.id, file, 'family-logos');
      setLogoUrl(res.publicUrl);
    } catch (err) {
      toast({ title: isAr ? 'تعذر رفع الشعار' : 'Logo upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!verifiedNow) {
      setKycOpen(true);
      return;
    }
    if (proposedName.trim().length < 2) {
      toast({ title: isAr ? 'يرجى إدخال اسم العائلة المقترح' : 'Family name required', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitFamilyCreationRequest({
        proposedName: proposedName.trim(),
        description: description.trim(),
        countryCode,
        logoUrl,
      });
      toast({
        title: isAr ? 'تم إرسال طلب إنشاء العائلة' : 'Family Creation Request Submitted',
        description: isAr
          ? `تم حجز ${Number(res.fee_coins || feeCoins).toLocaleString()} عملة مؤقتاً للمراجعة، وتُسترد 100% تلقائياً عند الرفض.`
          : `${res.fee_coins || feeCoins} Coins held in escrow and refunded 100% if rejected.`,
      });
      await Promise.all([fetchWalletData?.(), refreshUserProfile?.()]);
      onSubmitted?.(res);
      onClose?.();
    } catch (err) {
      const msg =
        err?.code === 'kyc_verification_required'
          ? isAr ? 'يلزم توثيق حسابك رسمياً أولاً قبل إنشاء عائلة.' : 'Official KYC verification required first.'
          : err?.code === 'insufficient_coins'
          ? isAr ? `الرصيد غير كافٍ: تحتاج ${err.requiredCoins || feeCoins} عملة` : `Insufficient coins`
          : err?.message || 'Request failed';
      toast({ title: isAr ? 'تعذر تقديم الطلب' : 'Request failed', description: msg, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!v) onClose?.(); }}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-lg w-[95vw] max-h-[88dvh] overflow-y-auto bg-[#0f111a] border border-white/15 text-white p-4 sm:p-6"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Users className="w-5 h-5 text-fuchsia-400" />
              {isAr ? 'تقديم طلب إنشاء عائلة جديدة' : 'Apply to Create a New Family'}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/65">
              {isAr
                ? 'يتطلب إنشاء عائلة أن يكون حسابك موثّقاً بشارة التوثيق الرسمية، مع حجز رسوم العملات التي تُسترد 100% عند الرفض.'
                : 'Creating a family requires an officially KYC-verified profile and Coin escrow (100% refunded if rejected).'}
            </DialogDescription>
          </DialogHeader>

          {!verifiedNow ? (
            <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4 space-y-3 text-center">
              <BadgeCheck className="w-9 h-9 text-sky-400 mx-auto" />
              <div className="text-sm font-bold text-white">
                {isAr ? 'حسابك غير موثّق رسمياً بعد' : 'Official KYC Verification Required'}
              </div>
              <p className="text-xs text-white/75 leading-relaxed">
                {isAr
                  ? 'اشترطنا توثيق الهوية وكاميرا فامو المباشرة لحماية قادة وأعضاء العائلات. وثّق حسابك أولاً ثم عد لتقديم طلب العائلة.'
                  : 'Complete live-camera KYC verification first to unlock Family creation.'}
              </p>
              <Button type="button" onClick={() => setKycOpen(true)} className="bg-sky-500 hover:bg-sky-600 text-white font-semibold">
                <ShieldCheck className="w-4 h-4 me-1.5" />
                {isAr ? 'توثيق الحساب الآن بكاميرا فامو' : 'Verify Account Now'}
              </Button>
            </div>
          ) : pendingReq ? (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-2 text-center">
              <Building2 className="w-8 h-8 text-amber-300 mx-auto" />
              <div className="text-sm font-bold text-amber-100">
                {isAr ? `طلب إنشاء عائلة "${pendingReq.proposed_name}" قيد المراجعة` : `Request "${pendingReq.proposed_name}" Pending`}
              </div>
              <p className="text-xs text-white/70">
                {isAr
                  ? 'سيتم إشعارك فور اعتماد الإدارة، أو رد العملات كاملة في حال الرفض.'
                  : 'Admins will review your application shortly.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="rounded-xl border border-fuchsia-400/25 bg-fuchsia-500/10 p-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-fuchsia-100">
                  <Coins className="w-4 h-4 text-amber-300" />
                  <span>{isAr ? 'رسوم طلب الإنشاء (مستردة عند الرفض):' : 'Escrow Fee (100% refundable):'}</span>
                </div>
                <strong className="text-amber-300">
                  {feeCoins.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                </strong>
              </div>

              <label className="cursor-pointer rounded-xl border border-dashed border-white/20 bg-white/[0.03] p-3 flex items-center gap-3">
                <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                {logoUrl ? (
                  <img src={logoUrl} alt="Family logo" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white/5 flex items-center justify-center shrink-0">
                    {uploadingLogo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-fuchsia-300" />}
                  </div>
                )}
                <div>
                  <div className="font-semibold text-white">{isAr ? 'شعار العائلة (اختياري)' : 'Family Emblem (Optional)'}</div>
                  <div className="text-[11px] text-white/55">{isAr ? 'اضغط لاختيار صورة' : 'Upload image'}</div>
                </div>
              </label>

              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'الاسم المقترح للعائلة *' : 'Proposed Family Name *'}</label>
                <Input
                  value={proposedName}
                  onChange={(e) => setProposedName(e.target.value)}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'مثال: عائلة النجوم الملكية' : 'Family name'}
                  className="bg-white/5 border-white/15 text-white"
                  required
                />
              </div>

              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'نبذة عن خطة العائلة والنشاط' : 'Family Description & Plan'}</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'اكتب رؤية العائلة والغرف والفعاليات التي ستديرها...' : 'Describe your family plan...'}
                  className="w-full rounded-md border border-white/15 bg-white/5 p-2.5 text-xs text-white outline-none focus:border-fuchsia-400"
                />
              </div>

              <div>
                <label className="text-white/80 font-medium block mb-1">{isAr ? 'الدولة الأساسية' : 'Primary Country'}</label>
                <Input
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value)}
                  onFocus={scrollOnFocus}
                  placeholder={isAr ? 'ابحث باسم الدولة...' : 'Search country...'}
                  className="bg-white/5 border-white/15 text-white h-8 mb-1 text-xs"
                />
                <select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-full h-9 rounded-md border border-white/15 bg-[#171a26] px-2 text-xs text-white"
                >
                  {filteredCountries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flagEmoji} {isAr && c.nameAr ? c.nameAr : c.name}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                type="submit"
                disabled={submitting || uploadingLogo || liveCoins < feeCoins}
                className="w-full bg-gradient-to-r from-fuchsia-500 to-purple-600 text-white font-bold"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin me-1.5" /> : null}
                {liveCoins < feeCoins
                  ? isAr
                    ? `الرصيد غير كافٍ (${liveCoins.toLocaleString()} / ${feeCoins.toLocaleString()} عملة)`
                    : `Insufficient Coins (${liveCoins}/${feeCoins})`
                  : isAr
                  ? `إرسال طلب العائلة وحجز ${feeCoins.toLocaleString()} عملة`
                  : `Submit & Escrow ${feeCoins.toLocaleString()} Coins`}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <KycVerificationModal
        open={kycOpen}
        onClose={() => setKycOpen(false)}
        targetType="user"
        onSubmitted={() => {
          setKycOpen(false);
        }}
      />
    </>
  );
}

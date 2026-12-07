import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  BadgeCheck,
  CheckCircle2,
  Coins,
  Eye,
  Gem,
  Gift,
  HelpCircle,
  Loader2,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  PDF_WITHDRAWAL_TABLE,
  claimCreatorVideoViewRewards,
  getCreatorMonetizationStatus,
} from '@/lib/phase6Service';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';

function MetricBar({ label, current, target, suffix = '' }) {
  const numCur = Number(current || 0);
  const numTgt = Math.max(1, Number(target || 1));
  const pct = Math.min(100, Math.round((numCur / numTgt) * 100));
  const done = numCur >= numTgt;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-white/75">{label}</span>
        <span className={done ? 'font-bold text-emerald-300' : 'text-white/80'}>
          {numCur.toLocaleString()} / {numTgt.toLocaleString()} {suffix}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all ${
            done ? 'bg-gradient-to-r from-emerald-400 to-cyan-400' : 'bg-gradient-to-r from-fuchsia-500 to-amber-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function CreatorMonetizationPanel({ compact = false, onClaimed }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await getCreatorMonetizationStatus(user.id);
      setStatus(data);
    } catch (err) {
      console.warn('[CreatorMonetizationPanel] load error:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleClaim = async () => {
    setClaiming(true);
    try {
      const res = await claimCreatorVideoViewRewards();
      toast({
        title: isAr ? 'تم تحصيل جواهر المشاهدات بنجاح' : 'Video View Gems Claimed',
        description: isAr
          ? `أُضيف ${Number(res.awarded_gems || 0).toLocaleString()} جوهرة إلى رصيدك عن ${Number(res.claimed_views || 0).toLocaleString()} مشاهدة مؤهلة.`
          : `Added ${res.awarded_gems} Gems for ${res.claimed_views} qualified views.`,
      });
      await loadStatus();
      onClaimed?.(res);
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحصيل الجواهر' : 'Claim Failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setClaiming(false);
    }
  };

  if (!user?.id) return null;

  if (loading && !status) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#11131f] p-6 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
      </div>
    );
  }

  const m = status?.metrics || {};
  const tiers = status?.thresholds?.creator_tiers || status?.thresholds || {};
  const t1 = tiers.tier1_post_gifts || { min_followers: 500, min_video_views: 1000, min_room_level: 5 };
  const t2 = tiers.tier2_view_rewards || { min_followers: 1000, min_video_views: 5000, min_broadcast_hours: 0, min_room_level: 0, gems_per_1000_views: 200 };
  const t3 = tiers.tier3_profile_gifts || { min_followers: 10000, min_video_views: 0, min_broadcast_hours: 300, min_room_level: 0, require_verified: false };
  const vr = status?.view_rewards || {};

  const nextTarget = !status?.tier1_unlocked ? t1 : !status?.tier2_unlocked ? t2 : t3;

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      className="rounded-3xl border border-fuchsia-500/20 bg-gradient-to-br from-[#131524] via-[#10131e] to-[#171224] p-4 sm:p-5 text-white space-y-4 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            {isAr ? 'برنامج ربح صانعي المحتوى والهدايا (3 مراحل)' : 'Creator Monetization & Gift-Box Tiers'}
          </h3>
          <p className="text-[11px] text-white/65 mt-0.5">
            {isAr
              ? 'صناديق هدايا الفيديوهات والبروفايل وعوائد المشاهدات المؤهلة تتفتح تلقائياً عند استيفاء الشروط.'
              : 'Post Gift Box, View Rewards, and Profile Gift Box unlock automatically across 3 tiers.'}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setScheduleOpen(true)}
          className="border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 hover:text-amber-100 text-xs"
        >
          <HelpCircle className="w-3.5 h-3.5 me-1.5" />
          {isAr ? 'جدول أسعار المكافآت والسحب' : 'Reward & Payout Table'}
        </Button>
      </div>

      {/* 3-Stage Unlock Pills */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
        <div
          className={`rounded-2xl border p-3 space-y-1.5 ${
            status?.tier1_unlocked ? 'border-emerald-400/40 bg-emerald-500/10' : 'border-white/10 bg-white/[0.03]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-rose-400" />
              {isAr ? 'المرحلة 1: هدايا المنشورات' : 'Tier 1: Post Gift Box'}
            </span>
            {status?.tier1_unlocked ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <Lock className="w-4 h-4 text-white/40" />
            )}
          </div>
          <p className="text-[11px] text-white/65">
            {Number(t1.min_followers ?? 500).toLocaleString()} {isAr ? 'متابع' : 'followers'} • {Number(t1.min_video_views ?? 1000).toLocaleString()}{' '}
            {isAr ? 'مشاهدة' : 'views'} • {isAr ? `غرفة صوتية Lv.${Number(t1.min_room_level ?? 5)}` : `Voice Room Lv.${Number(t1.min_room_level ?? 5)}`}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-3 space-y-1.5 ${
            status?.tier2_unlocked ? 'border-cyan-400/40 bg-cyan-500/10' : 'border-white/10 bg-white/[0.03]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-cyan-400" />
              {isAr ? 'المرحلة 2: أرباح المشاهدات' : 'Tier 2: View Rewards'}
            </span>
            {status?.tier2_unlocked ? (
              <CheckCircle2 className="w-4 h-4 text-cyan-300" />
            ) : (
              <Lock className="w-4 h-4 text-white/40" />
            )}
          </div>
          <p className="text-[11px] text-white/65">
            {Number(t2.min_followers ?? 1000).toLocaleString()} {isAr ? 'متابع' : 'followers'} • {Number(t2.min_video_views ?? 5000).toLocaleString()}{' '}
            {isAr ? 'مشاهدة' : 'views'}
          </p>
          <p className="text-[10.5px] text-cyan-300/90 font-semibold">
            {Number(t2.gems_per_1000_views || 200)} {isAr ? 'جوهرة / 1,000 مشاهدة مؤهلة' : 'Gems / 1,000 qualified views'}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-3 space-y-1.5 ${
            status?.tier3_unlocked ? 'border-amber-400/45 bg-amber-500/15' : 'border-white/10 bg-white/[0.03]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-300" />
              {isAr ? 'المرحلة 3: هدايا البروفايل' : 'Tier 3: Profile Gift Box'}
            </span>
            {status?.tier3_unlocked ? (
              <CheckCircle2 className="w-4 h-4 text-amber-300" />
            ) : (
              <Lock className="w-4 h-4 text-white/40" />
            )}
          </div>
          <p className="text-[11px] text-white/65">
            {Number(t3.min_followers ?? 10000).toLocaleString()} {isAr ? 'متابع' : 'followers'} • {Number(t3.min_broadcast_hours ?? 300).toLocaleString()}{' '}
            {isAr ? 'ساعة بث' : 'hrs live'}
            {t3.require_verified === true ? (isAr ? ' • توثيق رسمي' : ' • KYC Verified') : ''}
          </p>
        </div>
      </div>

      {/* Live Metrics Progress towards current stage */}
      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-black/25 p-3.5">
          <MetricBar label={isAr ? 'المتابعون' : 'Followers'} current={m.followers_count} target={nextTarget.min_followers || 500} />
          <MetricBar label={isAr ? 'مشاهدات الفيديو' : 'Video Views'} current={m.video_views_count} target={nextTarget.min_video_views || t2.min_video_views || 5000} />
          <MetricBar label={isAr ? 'ساعات البث المباشر' : 'Live Broadcast Hours'} current={m.broadcast_hours} target={Math.max(1, nextTarget.min_broadcast_hours || t3.min_broadcast_hours || 300)} suffix={isAr ? 'س' : 'h'} />
          <MetricBar label={isAr ? 'أعلى مستوى غرفة صوتية' : 'Voice Room Level'} current={m.max_room_level} target={nextTarget.min_room_level || t1.min_room_level || 5} />
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className={`w-3.5 h-3.5 ${m.clean_standing ? 'text-emerald-400' : 'text-rose-400'}`} />
              {m.clean_standing
                ? isAr ? 'حالة الحساب: سجل نظيف بدون قيود' : 'Account Standing: Clean'
                : isAr ? 'توجد قيود نشطة على الحساب' : 'Account Restricted'}
            </span>
            <span className="flex items-center gap-1.5">
              <BadgeCheck className={`w-3.5 h-3.5 ${m.is_verified ? 'text-sky-400' : 'text-white/40'}`} />
              {m.is_verified
                ? isAr ? 'التوثيق الرسمي: مكتمل' : 'KYC Verified: Yes'
                : t3.require_verified === true
                  ? isAr ? 'التوثيق الرسمي: مطلوب للمرحلة 3' : 'KYC Verified: Required for Tier 3'
                  : isAr ? 'التوثيق الرسمي: يعزز موثوقية الحساب' : 'KYC Verified: Optional badge'}
            </span>
          </div>
        </div>
      )}

      {/* Claimable Qualified Video Views Reward Bar */}
      <div className="rounded-2xl border border-cyan-400/25 bg-cyan-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-cyan-100 flex items-center gap-1.5">
            <Gem className="w-4 h-4 text-cyan-300" />
            {isAr
              ? `مشاهدات مؤهلة غير محصّلة: ${Number(vr.unclaimed_qualified_views || 0).toLocaleString()} مشاهدة`
              : `Unclaimed Qualified Views: ${Number(vr.unclaimed_qualified_views || 0).toLocaleString()}`}
          </div>
          <div className="text-[11px] text-white/70">
            {status?.tier2_unlocked
              ? isAr
                ? `متاح للتحصيل الآن: ${Number(vr.claimable_gems || 0).toLocaleString()} جوهرة (${vr.claimable_batches_1000 || 0} باقة × 1,000 مشاهدة)`
                : `Ready to claim: ${Number(vr.claimable_gems || 0).toLocaleString()} Gems`
              : isAr
              ? `افتح المرحلة 2 (${Number(t2.min_followers ?? 1000).toLocaleString()} متابع + ${Number(t2.min_video_views ?? 5000).toLocaleString()} مشاهدة) لبدء سحب الجواهر عن كل 1,000 مشاهدة مؤهلة.`
              : `Unlock Tier 2 (${Number(t2.min_followers ?? 1000).toLocaleString()} followers + ${Number(t2.min_video_views ?? 5000).toLocaleString()} views) to claim Gems per 1,000 qualified views.`}
          </div>
        </div>

        <Button
          type="button"
          disabled={claiming || !status?.tier2_unlocked || Number(vr.claimable_gems || 0) <= 0}
          onClick={handleClaim}
          className="bg-gradient-to-r from-cyan-500 to-teal-500 text-black font-bold text-xs shrink-0"
        >
          {claiming ? <Loader2 className="w-4 h-4 animate-spin me-1.5" /> : <Gem className="w-4 h-4 me-1.5" />}
          {isAr
            ? `تحصيل ${Number(vr.claimable_gems || 0).toLocaleString()} جوهرة`
            : `Claim ${Number(vr.claimable_gems || 0).toLocaleString()} Gems`}
        </Button>
      </div>

      {/* Reference Payout Table Dialog (PDF Aligned) */}
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          className="max-w-lg w-[95vw] max-h-[88dvh] overflow-y-auto bg-[#0f111a] border border-white/15 text-white p-5"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Coins className="w-5 h-5 text-amber-400" />
              {isAr ? 'الجدول المرجعي للمكافآت والعملات وسحب الجواهر' : 'Famo Reference Rewards & Withdrawal Schedule'}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/65">
              {isAr
                ? 'كل 1,000 عملة = 1 دولار أمريكي. الحد الأدنى للسحب الخارجي الموحد هو 100$ (150,000 جوهرة فردياً أو عبر تجميع عمولة القائد + الأعضاء المفوضين).'
                : 'Unified $100.00 external minimum payout across individuals and delegated family groups.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 space-y-1">
              <div className="font-bold text-amber-300">{isAr ? 'نسب تحويل الهدايا:' : 'Gift Conversion Rules:'}</div>
              <p className="text-white/80">• {isAr ? 'الهدايا العادية: 1 عملة = 1 جوهرة (100%)' : 'Regular Gifts: 1 Coin = 1 Gem'}</p>
              <p className="text-white/80">• {isAr ? 'هدايا الحظ: 10% من قيمة الهدية تتحول لجواهر' : 'Lucky Gifts: 10% Gems award'}</p>
              <p className="text-white/80">
                • {isAr ? 'عمولة قائد العائلة: +20% فوق ربح العضو، تُسعّر عند 0.0005$ لكل جوهرة، مع حد سحب موحد 100$.' : 'Family Leader: +20% bonus ($0.0005/gem), pooled toward $100 minimum.'}
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="w-full text-center text-xs">
                <thead className="bg-white/10 text-amber-200 font-bold">
                  <tr>
                    <th className="py-2 px-2">{isAr ? 'شريحة الجواهر' : 'Gems Tier'}</th>
                    <th className="py-2 px-2">{isAr ? 'قيمة السحب ($)' : 'Payout USD'}</th>
                    <th className="py-2 px-2">{isAr ? 'أو تبديل لعملات' : 'Coins Swap'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {PDF_WITHDRAWAL_TABLE.map((row) => (
                    <tr
                      key={row.label}
                      className={row.isMinimumThreshold ? 'bg-emerald-500/15 font-bold text-emerald-200' : 'text-white/80'}
                    >
                      <td className="py-2 px-2">
                        {row.gems.toLocaleString()} {isAr ? 'جوهرة' : ''}
                      </td>
                      <td className="py-2 px-2">
                        ${row.usd}
                        {row.isMinimumThreshold && (
                          <span className="ms-1 text-[10px] rounded bg-emerald-500/30 px-1.5 py-0.5">
                            {isAr ? 'الحد الأدنى' : 'Min'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2">{row.coinsValue.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => navigate('/recharge-agent')} className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white text-xs">
                <Users className="w-3.5 h-3.5 me-1.5" />
                {isAr ? 'خصومات وكلاء الشحن' : 'Recharge Agent Discounts'}
              </Button>
              <Button type="button" onClick={() => setScheduleOpen(false)} className="bg-amber-500 text-black font-bold text-xs">
                {isAr ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
